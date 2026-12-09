import { createInterface } from 'node:readline';
import path from 'node:path';
import process from 'node:process';

import { ASCII_LOGO } from './banner';
import { CliArgumentError, parseCliInvocation, type HarnessLaunchOptions } from './cli-args';
import { runDoctor, formatDoctorReport, runConfigShow } from './doctor';
import { attachAriadneTools, createAriadneHarness, createDefaultSession, ensureAriadneSkillDirs, type AriadneHarness, type AriadneSession, type SessionEvent } from './harness';
import { runOnboard, runReset } from './onboard';
import { defaultWebAssetsDir, findPackageRoot, packageVersion, resolveAriadneHome, resolveUserPath, skillsDir } from './paths';
import { runResearchCommand } from './ariadne/research-tools';
import { runWeb } from './server';
import { runToolsList } from './toolsCmd';

interface RunLaunchOptions extends HarnessLaunchOptions {
  readonly quiet?: boolean;
  readonly json?: boolean;
}

interface TurnEnvelope {
  readonly status: 'completed' | 'failed';
  readonly text: string;
  readonly error?: string;
}

const USAGE = `AriadneBuddy — an intelligent workbench for eukaryotic natural-product biosynthesis discovery

Usage:
  ariadnebuddy                      launch the terminal workbench
  ariadnebuddy run "<prompt>"       run one prompt and exit
  ariadnebuddy chat                 persistent terminal chat
  ariadnebuddy tui                  terminal workbench (same as chat)
  ariadnebuddy web [options]        start the local Web workbench
  ariadnebuddy doctor [options]     check the installation
  ariadnebuddy onboard [options]    configure a model provider and backend
  ariadnebuddy tools [--json]       list Ariadne tools
  ariadnebuddy research <action>    control durable research tasks
  ariadnebuddy config show [--json] show effective configuration
  ariadnebuddy reset [--yes]        remove the AriadneBuddy home
  ariadnebuddy info                 show paths and version
  ariadnebuddy version              print the version
`;

let activeHarness: AriadneHarness | undefined;

function registerSigintHandler(): void {
  process.once('SIGINT', () => {
    void (async () => {
      await activeHarness?.close().catch(() => undefined);
      process.exit(130);
    })();
  });
}

async function openHarness(options: HarnessLaunchOptions = {}): Promise<{ harness: AriadneHarness; session: AriadneSession }> {
  registerSigintHandler();
  const homeDir = options.homeDir === undefined ? resolveAriadneHome() : resolveUserPath(options.homeDir);
  const harness = createAriadneHarness(homeDir);
  activeHarness = harness;
  process.stderr.write(ASCII_LOGO);
  await ensureAriadneSkillDirs(harness);
  const session = await createDefaultSession(harness, options);
  try { await attachAriadneTools(session, homeDir); }
  catch (error) { process.stderr.write(`warning: could not attach Ariadne MCP tools: ${String(error)}\n`); }
  return { harness, session };
}

async function promptTurnToEnd(session: AriadneSession, prompt: string, output: { quiet?: boolean; json?: boolean } = {}): Promise<TurnEnvelope> {
  let text = '';
  let failure: string | undefined;
  const unsubscribe = session.onEvent((event: SessionEvent) => {
    if (event.type === 'assistant.delta') {
      text += event.delta;
      if (output.json !== true) process.stdout.write(event.delta);
    } else if (event.type === 'tool.call.started') {
      process.stderr.write(`[tool] ${event.name}\n`);
    } else if (event.type === 'error') {
      failure = `${event.code}: ${event.message}`;
    }
  });
  try {
    await session.promptWithSkills(prompt, [{ name: 'ariadne' }]);
    if (output.json === true) process.stdout.write(`${JSON.stringify({ status: failure === undefined ? 'completed' : 'failed', text, ...(failure === undefined ? {} : { error: failure }) })}\n`);
    return { status: failure === undefined ? 'completed' : 'failed', text, ...(failure === undefined ? {} : { error: failure }) };
  } finally {
    unsubscribe();
    if (output.quiet === true && output.json !== true) process.stderr.write('\n');
  }
}

async function runOnce(prompt: string, options: RunLaunchOptions): Promise<void> {
  const { harness, session } = await openHarness(options);
  try {
    process.stderr.write(`session: ${session.id}\n`);
    await promptTurnToEnd(session, prompt, options);
  } finally {
    await closeHarness(harness);
  }
}

async function chatRepl(options: HarnessLaunchOptions = {}): Promise<void> {
  const { harness, session } = await openHarness(options);
  const rl = createInterface({ input: process.stdin, output: process.stdout, prompt: '> ', terminal: process.stdin.isTTY });
  try {
    process.stderr.write(`chat session: ${session.id} (workDir: ${session.workDir})\n`);
    rl.prompt();
    for await (const line of rl) {
      const input = line.trim();
      if (input === '') { rl.prompt(); continue; }
      if (input === 'quit' || input === 'exit') break;
      try { await promptTurnToEnd(session, input); }
      catch (error) { process.stderr.write(`turn failed: ${String(error)}\n`); }
      rl.prompt();
    }
  } finally {
    rl.close();
    await closeHarness(harness);
  }
}

async function closeHarness(harness: AriadneHarness): Promise<void> {
  await harness.close();
  if (activeHarness === harness) activeHarness = undefined;
}

async function main(argv: readonly string[]): Promise<void> {
  const invocation = parseCliInvocation(argv);
  switch (invocation.kind) {
    case 'run': await runOnce(invocation.prompt, invocation); return;
    case 'chat': await chatRepl(invocation); return;
    case 'tui': await chatRepl(); return;
    case 'web':
      await runWeb({ host: invocation.host, port: invocation.port, noOpen: invocation.noOpen, homeDir: invocation.homeDir });
      return;
    case 'doctor': {
      const report = await runDoctor({ probe: invocation.probe, probeModel: invocation.probeModel, homeDir: invocation.homeDir });
      process.stdout.write(`${invocation.json ? JSON.stringify(report, null, 2) : formatDoctorReport(report)}\n`);
      if (!report.healthy) process.exitCode = 1;
      return;
    }
    case 'onboard':
      await runOnboard({
        yes: invocation.yes, homeDir: invocation.homeDir, ariadneCommand: invocation.ariadneCommand,
        ariadneRepo: invocation.ariadneRepo, importFrom: invocation.importFrom, provider: invocation.provider,
        apiKey: invocation.apiKey, apiKeyEnv: invocation.apiKeyEnv, model: invocation.model,
        baseUrl: invocation.baseUrl, providerType: invocation.providerType,
      });
      return;
    case 'tools': runToolsList(invocation.json, invocation.homeDir); return;
    case 'research': {
      const env = invocation.homeDir === undefined ? process.env : { ...process.env, ARIADNE_HOME: invocation.homeDir };
      const homeDir = resolveAriadneHome(env);
      const workDir = resolveUserPath(env['ARIADNE_WORKDIR'] ?? process.cwd());
      const jobsRoot = resolveUserPath(env['ARIADNE_JOBS_DIR'] ?? path.join(workDir, 'ariadne-jobs'));
      const result = await runResearchCommand(invocation.action, {
        inputFile: invocation.inputFile, taskId: invocation.taskId, expectedVersion: invocation.expectedVersion,
      }, { homeDir, jobsRoot, env });
      for (const item of result.content) process.stdout.write(`${item.text}\n`);
      if (result.isError === true) process.exitCode = 1;
      return;
    }
    case 'info': {
      const env = invocation.homeDir === undefined ? process.env : { ...process.env, ARIADNE_HOME: invocation.homeDir };
      const homeDir = resolveAriadneHome(env);
      const workDir = resolveUserPath(env['ARIADNE_WORKDIR'] ?? process.cwd());
      process.stdout.write([
        `ariadne-buddy ${packageVersion()}`, `package: ${findPackageRoot()}`, `home: ${homeDir}`,
        `workdir: ${workDir}`, `jobs: ${resolveUserPath(env['ARIADNE_JOBS_DIR'] ?? path.join(workDir, 'ariadne-jobs'))}`,
        `skills: ${skillsDir()}`, `web-ui: ${defaultWebAssetsDir()}`, '',
      ].join('\n'));
      return;
    }
    case 'config': await runConfigShow(invocation.json, invocation.homeDir); return;
    case 'reset': await runReset(invocation); return;
    case 'version': process.stdout.write(`${packageVersion()}\n`); return;
    case 'help': process.stdout.write(USAGE); return;
  }
}

try {
  await main(process.argv.slice(2));
} catch (error) {
  process.stderr.write(`error: ${error instanceof Error ? error.message : String(error)}\n`);
  if (error instanceof CliArgumentError) process.stderr.write(`\n${USAGE}`);
  else if (process.env['ARIADNE_DEBUG'] === '1' && error instanceof Error && error.stack !== undefined) process.stderr.write(`${error.stack}\n`);
  process.exitCode = 1;
}
