import { createInterface } from 'node:readline';
import path from 'node:path';
import process from 'node:process';

import { ASCII_LOGO } from './banner';
import { runCampaignCommand } from './campaigns/cli';
import { CliArgumentError, parseCliInvocation, type HarnessLaunchOptions } from './cli-args';
import { runDoctor, formatDoctorReport, runConfigShow } from './doctor';
import {
  attachAriadneTools,
  createAriadneHarness,
  createDefaultSession,
  ensureAriadneSkillDirs,
  resolveAvailableSkills,
  type AriadneHarness,
  type AriadneSession,
  type SessionEvent,
} from './harness';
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
  readonly status: 'completed' | 'cancelled' | 'failed';
  readonly text: string;
  readonly error?: string;
}

const USAGE = `AriadneBuddy — an intelligent workbench for eukaryotic natural-product biosynthesis discovery

Usage:
  ariadnebuddy                       launch the terminal workbench
  ariadnebuddy run "<prompt>"        run one prompt and exit
  ariadnebuddy chat [options]        persistent terminal chat (--session ID to resume)
  ariadnebuddy tui [options]         terminal workbench (same options as chat)
  ariadnebuddy web [options]         start the local Web workbench
  ariadnebuddy campaign <action>     manage autonomous discovery campaigns
  ariadnebuddy research <action>     control durable research tasks
  ariadnebuddy doctor [options]      check the installation
  ariadnebuddy onboard [options]     configure a model provider and backend
  ariadnebuddy tools [--json]        list Ariadne tools
  ariadnebuddy config show [--json]  show effective configuration
  ariadnebuddy reset [--yes]         remove the AriadneBuddy home
  ariadnebuddy info                  show paths and version
  ariadnebuddy version               print the version
`;

const REPL_HELP = `Commands:
  /help            show this command list
  /sessions        list persisted sessions
  /use <id>        switch to a saved session
  /new             create a new session
  /model [alias]   show configured models or switch the active model
  /tools           list active built-in and MCP tools
  /skills          list available built-in and plugin skills
  /clear           clear messages in the current session
  /exit            exit the terminal workbench
`;

let activeHarness: AriadneHarness | undefined;
let activeSession: AriadneSession | undefined;
let sigintRegistered = false;

function registerSigintHandler(): void {
  if (sigintRegistered) return;
  sigintRegistered = true;
  process.on('SIGINT', () => {
    if (activeSession?.isRunning() === true) {
      process.stderr.write('\n[cancelling turn…]\n');
      void activeSession.cancel();
      return;
    }
    void (async () => {
      await activeHarness?.close().catch(() => undefined);
      process.exit(130);
    })();
  });
}

async function openHarness(options: HarnessLaunchOptions = {}): Promise<{ harness: AriadneHarness; session: AriadneSession; homeDir: string }> {
  registerSigintHandler();
  const homeDir = options.homeDir === undefined ? resolveAriadneHome() : resolveUserPath(options.homeDir);
  const harness = createAriadneHarness(homeDir);
  activeHarness = harness;
  process.stderr.write(ASCII_LOGO);
  await ensureAriadneSkillDirs(harness);
  let session: AriadneSession;
  if (options.sessionId !== undefined) {
    const restored = harness.getSession(options.sessionId);
    if (restored === undefined) throw new Error(`Unknown session: ${options.sessionId}`);
    if (options.model !== undefined) restored.setModel(options.model);
    session = restored;
  } else {
    session = await createDefaultSession(harness, options);
  }
  activeSession = session;
  try { await attachAriadneTools(session, homeDir); }
  catch (error) { process.stderr.write(`warning: could not attach Ariadne MCP tools: ${String(error)}\n`); }
  return { harness, session, homeDir };
}

async function promptTurnToEnd(session: AriadneSession, prompt: string, output: { quiet?: boolean; json?: boolean } = {}): Promise<TurnEnvelope> {
  let text = '';
  let failure: string | undefined;
  let cancelled = false;
  const unsubscribe = session.onEvent((event: SessionEvent) => {
    if (event.type === 'assistant.delta') {
      text += event.delta;
      if (output.json !== true) process.stdout.write(event.delta);
    } else if (event.type === 'tool.call.started') {
      if (output.quiet !== true && output.json !== true) process.stderr.write(`[tool] ${event.name}\n`);
    } else if (event.type === 'tool.call.completed' && event.isError) {
      if (output.quiet !== true && output.json !== true) process.stderr.write(`[tool:error] ${event.name}\n`);
    } else if (event.type === 'turn.ended' && event.reason === 'cancelled') {
      cancelled = true;
    } else if (event.type === 'error') {
      failure = `${event.code}: ${event.message}`;
    }
  });
  try {
    await session.promptWithSkills(prompt, [{ name: 'ariadne' }]);
    const status = failure !== undefined ? 'failed' : cancelled ? 'cancelled' : 'completed';
    if (output.json === true) {
      process.stdout.write(`${JSON.stringify({ status, text, ...(failure === undefined ? {} : { error: failure }) })}\n`);
    } else if (text !== '' && !text.endsWith('\n')) {
      process.stdout.write('\n');
    }
    return { status, text, ...(failure === undefined ? {} : { error: failure }) };
  } finally {
    unsubscribe();
  }
}

async function runOnce(prompt: string, options: RunLaunchOptions): Promise<void> {
  const { harness, session } = await openHarness(options);
  try {
    if (options.quiet !== true && options.json !== true) process.stderr.write(`session: ${session.id}\n`);
    const result = await promptTurnToEnd(session, prompt, options);
    if (result.status === 'cancelled') process.exitCode = 130;
  } finally {
    await closeHarness(harness);
  }
}

async function handleSlashCommand(
  input: string,
  state: { harness: AriadneHarness; session: AriadneSession; homeDir: string; options: HarnessLaunchOptions },
): Promise<'continue' | 'exit'> {
  const [command, ...rest] = input.split(/\s+/);
  const arg = rest.join(' ').trim();
  switch (command) {
    case '/help':
      process.stdout.write(REPL_HELP);
      return 'continue';
    case '/exit':
    case '/quit':
      return 'exit';
    case '/sessions': {
      const summaries = state.harness.listSessionSummaries();
      if (summaries.length === 0) process.stdout.write('No saved sessions.\n');
      for (const summary of summaries.slice(0, 20)) {
        const marker = summary.id === state.session.id ? '*' : ' ';
        process.stdout.write(`${marker} ${summary.id}  (${String(summary.messageCount)} msgs, ${summary.model})  ${summary.title}\n`);
      }
      return 'continue';
    }
    case '/use': {
      if (arg === '') { process.stderr.write('usage: /use <session-id>\n'); return 'continue'; }
      const target = state.harness.getSession(arg);
      if (target === undefined) { process.stderr.write(`session not found: ${arg}\n`); return 'continue'; }
      try { await attachAriadneTools(target, state.homeDir); } catch { /* Built-in tools remain available. */ }
      state.session = target;
      activeSession = target;
      process.stderr.write(`switched to session: ${target.id} (${target.title})\n`);
      return 'continue';
    }
    case '/new': {
      const created = await createDefaultSession(state.harness, {
        workDir: state.options.workDir,
        model: state.session.model,
        permission: state.options.permission,
      });
      try { await attachAriadneTools(created, state.homeDir); } catch { /* Built-in tools remain available. */ }
      state.session = created;
      activeSession = created;
      process.stderr.write(`new session: ${created.id}\n`);
      return 'continue';
    }
    case '/model': {
      const config = await state.harness.getConfig();
      const aliases = Object.keys(config.models ?? {});
      if (arg === '') {
        process.stdout.write(`current: ${state.session.model}\n`);
        if (aliases.length > 0) process.stdout.write(`available: ${aliases.join(', ')}\n`);
        return 'continue';
      }
      if (aliases.length > 0 && !aliases.includes(arg)) {
        process.stderr.write(`unknown model alias "${arg}". available: ${aliases.join(', ')}\n`);
        return 'continue';
      }
      state.session.setModel(arg);
      process.stderr.write(`model set to ${state.session.model}\n`);
      return 'continue';
    }
    case '/tools': {
      for (const tool of state.session.tools()) {
        process.stdout.write(`- ${tool.name}: ${tool.description.slice(0, 100)}\n`);
      }
      return 'continue';
    }
    case '/skills': {
      const skills = resolveAvailableSkills(state.homeDir);
      if (skills.length === 0) process.stdout.write('No skills discovered.\n');
      for (const skill of skills) {
        process.stdout.write(`- ${skill.name}: ${skill.description}\n`);
      }
      return 'continue';
    }
    case '/clear':
      state.session.clearMessages();
      process.stderr.write('cleared messages in current session.\n');
      return 'continue';
    default:
      process.stderr.write(`unknown command: ${command} (type /help for available commands)\n`);
      return 'continue';
  }
}

async function chatRepl(options: HarnessLaunchOptions = {}): Promise<void> {
  const { harness, session, homeDir } = await openHarness(options);
  const state = { harness, session, homeDir, options };
  const rl = createInterface({ input: process.stdin, output: process.stdout, prompt: '> ', terminal: process.stdin.isTTY });
  try {
    process.stderr.write(`chat session: ${state.session.id} (model: ${state.session.model}, workDir: ${state.session.workDir})\nType /help for commands.\n`);
    rl.prompt();
    for await (const line of rl) {
      const input = line.trim();
      if (input === '') { rl.prompt(); continue; }
      if (input === 'quit' || input === 'exit') break;
      if (input.startsWith('/')) {
        const outcome = await handleSlashCommand(input, state);
        if (outcome === 'exit') break;
        rl.prompt();
        continue;
      }
      try { await promptTurnToEnd(state.session, input); }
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
  if (activeHarness === harness) {
    activeHarness = undefined;
    activeSession = undefined;
  }
}

async function main(argv: readonly string[]): Promise<void> {
  const invocation = parseCliInvocation(argv);
  switch (invocation.kind) {
    case 'run': await runOnce(invocation.prompt, invocation); return;
    case 'chat': await chatRepl(invocation); return;
    case 'tui': await chatRepl(invocation); return;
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
    case 'campaign': {
      const env = invocation.homeDir === undefined ? process.env : { ...process.env, ARIADNE_HOME: invocation.homeDir };
      const homeDir = resolveAriadneHome(env);
      const workDir = resolveUserPath(env['ARIADNE_WORKDIR'] ?? process.cwd());
      const jobsRoot = resolveUserPath(env['ARIADNE_JOBS_DIR'] ?? path.join(workDir, 'ariadne-jobs'));
      const result = await runCampaignCommand({
        action: invocation.action,
        inputFile: invocation.inputFile,
        campaignId: invocation.campaignId,
        start: invocation.start,
        gateAction: invocation.gateAction,
        reason: invocation.reason,
        json: invocation.json,
      }, { homeDir, jobsRoot, env }, homeDir);
      process.stdout.write(`${result.text}\n`);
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
