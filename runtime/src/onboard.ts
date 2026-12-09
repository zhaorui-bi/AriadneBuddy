import { chmodSync, cpSync, existsSync, lstatSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { createInterface, type Interface } from 'node:readline';

import { atomicWriteJson } from './fs-utils';
import { readConfig, type ProviderType } from './config';
import { ensureAriadneSkillDirs, createAriadneHarness, resolveAriadneHome } from './harness';
import { ensureAriadneMcpJson } from './mcp/register';
import { resolveUserPath, skillsDir } from './paths';
import { applyApiProvider, PROVIDER_PRESETS } from './providers';
import {
  backendPipelineReady, findOnPath, parseCommand, probeBackend,
  repoCommand, resolveAriadneBackend, summarizeBackendHealth, type AriadneBackend,
  type AriadneBackendFileConfig,
} from './ariadne/backend';

export interface OnboardOptions {
  readonly yes?: boolean;
  readonly homeDir?: string;
  readonly ariadneCommand?: string;
  readonly ariadneRepo?: string;
  readonly importFrom?: string;
  readonly provider?: string;
  readonly apiKey?: string;
  readonly apiKeyEnv?: string;
  readonly model?: string;
  readonly baseUrl?: string;
  readonly providerType?: ProviderType;
}

export interface ResetOptions {
  readonly homeDir?: string;
  readonly keepJobs?: boolean;
  readonly yes?: boolean;
}

interface BackendSelection {
  readonly backend: AriadneBackend;
  readonly config?: AriadneBackendFileConfig;
}

export async function runOnboard(options: OnboardOptions): Promise<void> {
  const interactive = options.yes !== true && process.stdin.isTTY;
  const rl = interactive ? createInterface({ input: process.stdin, output: process.stdout }) : undefined;
  const homeDir = resolveUserPath(options.homeDir ?? resolveAriadneHome());
  mkdirSync(homeDir, { recursive: true, mode: 0o700 });
  if (process.platform !== 'win32') chmodSync(homeDir, 0o700);
  try {
    process.stdout.write(`[1/4] home: ${homeDir}\n`);
    if (!existsSync(path.join(homeDir, 'config.toml')) && options.importFrom !== undefined) {
      importAriadneHome(resolveUserPath(options.importFrom), homeDir);
      process.stdout.write(`[2/4] imported Ariadne configuration from ${options.importFrom}\n`);
    } else {
      process.stdout.write('[2/4] existing configuration checked\n');
    }

    const configured = await setupModel(homeDir, options, rl);
    process.stdout.write('[3/4] Ariadne backend\n');
    await setupBackend(homeDir, options, rl);
    const mcpJson = ensureAriadneMcpJson(homeDir);
    const harness = createAriadneHarness(homeDir);
    try { await ensureAriadneSkillDirs(harness); } finally { await harness.close(); }
    process.stdout.write(`[4/4] MCP and skills registered (${mcpJson}; ${skillsDir()})\n`);
    restrictHome(homeDir);
    if (!configured) {
      process.stdout.write('\nNo default model is configured. Run, chat, and web have no model to call.\n');
      process.stdout.write('  ariadnebuddy onboard --provider deepseek --api-key-env DEEPSEEK_API_KEY\n');
      process.exitCode = 1;
    } else {
      process.stdout.write('\nDone. Next:\n  ariadnebuddy doctor --probe\n  ariadnebuddy web\n');
    }
  } finally {
    rl?.close();
  }
}

async function setupModel(homeDir: string, options: OnboardOptions, rl: Interface | undefined): Promise<boolean> {
  const existing = readConfig(homeDir).default_model;
  if (existing !== undefined && options.provider === undefined) {
    process.stdout.write(`default model: ${existing} (already configured)\n`);
    return true;
  }
  if (options.provider !== undefined) {
    await applyApiProvider(homeDir, {
      presetId: options.provider, providerType: options.providerType, baseUrl: options.baseUrl,
      apiKey: options.apiKey, apiKeyEnv: options.apiKeyEnv, model: options.model,
    });
    return readConfig(homeDir).default_model !== undefined;
  }
  if (rl === undefined) return false;
  const choice = await ask(rl, [
    'Choose a model provider:', ...PROVIDER_PRESETS.map((preset, index) => `  ${String(index + 1)}) ${preset.label} — ${preset.hint}`),
    `  ${String(PROVIDER_PRESETS.length + 1)}) custom OpenAI/Anthropic-compatible endpoint`,
    'choice', '',
  ].join('\n'), '1');
  const index = Number.parseInt(choice, 10);
  if (index >= 1 && index <= PROVIDER_PRESETS.length) {
    const preset = PROVIDER_PRESETS[index - 1]!;
    const apiKeyEnv = await ask(rl, 'API key environment variable', defaultEnvName(preset.id));
    await applyApiProvider(homeDir, { presetId: preset.id, apiKeyEnv });
    return true;
  }
  if (index === PROVIDER_PRESETS.length + 1) {
    const baseUrl = await ask(rl, 'base URL', '');
    const model = await ask(rl, 'model name', '');
    const providerType = await ask(rl, 'provider type (openai|openai_responses|anthropic)', 'openai') as ProviderType;
    const apiKeyEnv = await ask(rl, 'API key environment variable', 'CUSTOM_API_KEY');
    await applyApiProvider(homeDir, { presetId: 'custom', baseUrl, model, providerType, apiKeyEnv: apiKeyEnv.toLowerCase() === 'none' ? undefined : apiKeyEnv });
    return true;
  }
  return false;
}

async function setupBackend(homeDir: string, options: OnboardOptions, rl: Interface | undefined): Promise<void> {
  const selection = await pickBackend(homeDir, options, rl);
  if (selection === undefined) {
    process.stdout.write('Ariadne backend not found; research tools will report setup guidance.\n');
    return;
  }
  const probe = await probeBackend(selection.backend);
  const summary = summarizeBackendHealth(probe);
  if (probe.code !== 0 || backendPipelineReady(probe) === false) {
    process.stdout.write(`backend probe incomplete: ${summary}\n`);
    return;
  }
  if (selection.config !== undefined) atomicWriteJson(path.join(homeDir, 'ariadne.json'), selection.config);
  process.stdout.write(`backend ready: ${summary}\n`);
}

async function pickBackend(homeDir: string, options: OnboardOptions, rl: Interface | undefined): Promise<BackendSelection | undefined> {
  if (options.ariadneCommand !== undefined) {
    const command = parseCommand(options.ariadneCommand);
    if (command === undefined) throw new Error('--ariadne-command cannot be empty');
    assertExecutable(command[0] ?? '');
    return { backend: { command, source: 'cli flag' }, config: { command } };
  }
  if (options.ariadneRepo !== undefined) {
    const repo = resolveUserPath(options.ariadneRepo);
    const command = repoCommand(repo);
    if (command === undefined) throw new Error(`--ariadne-repo is not a usable Ariadne checkout: ${repo}`);
    assertExecutable(command[0] ?? '');
    return { backend: { command, source: `repo:${repo}` }, config: { repo } };
  }
  const existing = resolveAriadneBackend(process.env, homeDir);
  if (existing !== undefined) return { backend: existing };
  for (const candidate of [process.env['ARIADNE_REPO'], path.join(homedir(), 'Ariadne'), path.join(homedir(), 'Desktop', 'Ariadne')]) {
    if (candidate === undefined) continue;
    const repo = resolveUserPath(candidate);
    const command = repoCommand(repo);
    if (command === undefined) continue;
    const use = await ask(rl, `Use Ariadne checkout at ${repo}?`, 'y');
    if (use.toLowerCase().startsWith('y')) return { backend: { command, source: `repo:${repo}` }, config: { repo } };
  }
  return undefined;
}

function assertExecutable(command: string): void {
  if (findOnPath(command) === undefined) throw new Error(`executable not found: ${command}`);
}

function defaultEnvName(presetId: string): string {
  return `${presetId.toUpperCase().replaceAll(/[^A-Z0-9]/g, '_')}_API_KEY`;
}

async function ask(rl: Interface | undefined, question: string, fallback = ''): Promise<string> {
  if (rl === undefined) return fallback;
  return new Promise((resolve) => rl.question(`${question}${fallback === '' ? ': ' : ` [${fallback}]: `}`, (answer) => resolve(answer.trim() || fallback)));
}

function importAriadneHome(from: string, to: string): void {
  for (const entry of ['config.toml', 'mcp.json', 'ariadne.json']) {
    const source = path.join(from, entry);
    const destination = path.join(to, entry);
    if (!existsSync(source) || existsSync(destination) || !safeTree(source)) continue;
    cpSync(source, destination, { recursive: true, filter: (file) => !lstatSync(file).isSymbolicLink() });
    restrictPath(destination);
  }
}

function safeTree(file: string): boolean {
  try {
    const metadata = lstatSync(file);
    return !metadata.isSymbolicLink() && (!metadata.isDirectory() || readdirSync(file).every((entry) => safeTree(path.join(file, entry))));
  } catch { return false; }
}

function restrictPath(file: string): void {
  if (process.platform === 'win32') return;
  const metadata = lstatSync(file);
  if (metadata.isDirectory()) {
    chmodSync(file, 0o700);
    for (const entry of readdirSync(file)) restrictPath(path.join(file, entry));
  } else chmodSync(file, 0o600);
}

function restrictHome(homeDir: string): void {
  for (const entry of ['config.toml', 'mcp.json', 'ariadne.json', 'plugins.json']) {
    const file = path.join(homeDir, entry);
    if (existsSync(file)) restrictPath(file);
  }
}

export async function runReset(options: ResetOptions): Promise<void> {
  const homeDir = resolveUserPath(options.homeDir ?? resolveAriadneHome());
  const workDir = resolveUserPath(process.env['ARIADNE_WORKDIR'] ?? process.cwd());
  const jobsDir = resolveUserPath(process.env['ARIADNE_JOBS_DIR'] ?? path.join(workDir, 'ariadne-jobs'));
  const removals = [homeDir, ...(options.keepJobs === true || jobsDir === homeDir ? [] : [jobsDir])].filter((entry) => existsSync(entry));
  process.stdout.write(['', 'AriadneBuddy reset', `  home: ${homeDir}`, ...removals.map((entry) => `  will remove: ${entry}`)].join('\n') + '\n');
  if (options.yes !== true) {
    process.stdout.write('\nnothing was removed — re-run with --yes to apply this plan.\n');
    process.exitCode = 1;
    return;
  }
  for (const entry of removals) rmSync(entry, { recursive: true, force: true });
  process.stdout.write('\nAriadneBuddy reset complete.\n');
}
