import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync } from 'node:fs';
import path from 'node:path';

import { configDiagnostics, readConfig, updateConfig, type AriadneConfig, type ConfigDiagnostics } from './config';
import { atomicWriteJson } from './fs-utils';
import { completeModel, type ModelMessage, type ToolCall, type ToolSchema } from './model';
import { McpConnection } from './mcp/client';
import { builtinPluginsDir, skillsDir } from './paths';
import { enabledPluginMcpServers, enabledPluginSkills } from './plugins';
import { discoverSkills, loadSkill, type Skill } from './skills';
import { BUILTIN_TOOLS, toolSchemas, type PermissionMode, type ToolContext } from './tools';

export { resolveAriadneHome } from './paths';

export const RESEARCH_SPECIALIST_GUIDANCE = `For a research task, use an independent read-only review when it helps check literature claims, test a hypothesis against cited evidence, or inspect recorded outputs. Give the reviewer one question and the smallest relevant source set. The coordinator verifies findings against original records, submits stage artifacts, and acts only on explicit researcher decisions.`;

export type SessionEvent =
  | { readonly type: 'turn.started'; readonly turnId: number }
  | { readonly type: 'assistant.delta'; readonly turnId: number; readonly delta: string }
  | { readonly type: 'thinking.delta'; readonly turnId: number; readonly delta: string }
  | { readonly type: 'tool.call.started'; readonly name: string }
  | { readonly type: 'tool.call.completed'; readonly name: string; readonly isError: boolean; readonly output?: string }
  | { readonly type: 'turn.ended'; readonly turnId: number; readonly reason: string }
  | { readonly type: 'error'; readonly code: string; readonly message: string };

export interface SessionOptions {
  readonly workDir: string;
  readonly model: string;
  readonly permission?: PermissionMode;
  readonly systemPrompt?: string;
}

export interface SessionSummary {
  readonly id: string;
  readonly title: string;
  readonly workDir: string;
  readonly model: string;
  readonly messageCount: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface McpServerConfig {
  readonly name: string;
  readonly transport: 'stdio';
  readonly command: string;
  readonly args: readonly string[];
  readonly env: Readonly<Record<string, string>>;
}

interface StoredSession {
  readonly id: string;
  readonly title: string;
  readonly workDir: string;
  readonly model: string;
  readonly permission: PermissionMode;
  readonly systemPrompt?: string;
  readonly messages: readonly ModelMessage[];
  readonly createdAt: string;
  readonly updatedAt: string;
}

const DEFAULT_SESSION_TITLE = 'New research session';
const SESSION_ID_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9_-]{7,127}$/;
const MAX_PLUGIN_SKILLS_CHARS = 32_000;
const MAX_TOOL_EVENT_PREVIEW = 4_000;

const DEFAULT_SYSTEM_PROMPT = `You are AriadneBuddy, an intelligent workbench for eukaryotic natural-product biosynthesis discovery.
Use tools when they provide evidence. Never invent tool results, file paths, scores, or scientific conclusions.
Keep host and symbiont provenance separate, distinguish computational nomination from experimental validation, and ask for human approval at scientific gates.`;

export function isValidSessionId(id: string): boolean {
  return SESSION_ID_PATTERN.test(id);
}

function safeSkillsDir(): string | undefined {
  try { return skillsDir(); } catch { return undefined; }
}

function safeBuiltinPluginsDir(): string | undefined {
  try { return builtinPluginsDir(); } catch { return undefined; }
}

export function resolveAvailableSkills(homeDir: string): Skill[] {
  const config = readConfig(homeDir);
  const directories: string[] = [];
  const builtin = safeSkillsDir();
  if (builtin !== undefined) directories.push(builtin);
  for (const extra of config.extra_skill_dirs ?? []) directories.push(extra);
  const localSkills = path.join(homeDir, 'skills');
  if (existsSync(localSkills)) directories.push(localSkills);
  const legacySibling = path.join(homeDir, '..', 'skills');
  if (existsSync(legacySibling)) directories.push(legacySibling);

  const combined = discoverSkills(directories);
  const seen = new Set(combined.map((skill) => skill.name));
  const pluginsRoot = safeBuiltinPluginsDir();
  if (pluginsRoot !== undefined) {
    for (const skill of enabledPluginSkills(homeDir, pluginsRoot)) {
      if (seen.has(skill.name)) continue;
      seen.add(skill.name);
      combined.push(skill);
    }
  }
  return combined;
}

function deriveSessionTitle(prompt: string): string {
  const firstLine = prompt.trim().split(/\r?\n/, 1)[0]?.replace(/\s+/g, ' ').trim() ?? '';
  if (firstLine === '') return DEFAULT_SESSION_TITLE;
  return firstLine.length <= 64 ? firstLine : `${firstLine.slice(0, 61)}…`;
}

function isAbortError(error: unknown, signal: AbortSignal): boolean {
  if (signal.aborted) return true;
  return error instanceof Error && (error.name === 'AbortError' || error.message === 'Command cancelled.');
}

export class AriadneSession {
  readonly id: string;
  readonly workDir: string;
  model: string;
  readonly permission: PermissionMode;
  readonly createdAt: string;
  updatedAt: string;
  title: string;
  #homeDir: string;
  #systemPrompt: string;
  #messages: ModelMessage[] = [];
  #listeners = new Set<(event: SessionEvent) => void>();
  #mcp = new Map<string, McpConnection>();
  #activeTurnController: AbortController | undefined;
  #turnId = 0;

  constructor(homeDir: string, options: SessionOptions, restored?: StoredSession) {
    this.#homeDir = homeDir;
    this.id = restored?.id ?? randomUUID();
    this.title = restored?.title ?? DEFAULT_SESSION_TITLE;
    this.workDir = restored?.workDir ?? (existsSync(options.workDir) ? realpathSync(options.workDir) : path.resolve(options.workDir));
    this.model = restored?.model ?? options.model;
    this.permission = restored?.permission ?? options.permission ?? 'auto';
    this.#systemPrompt = restored?.systemPrompt ?? options.systemPrompt ?? DEFAULT_SYSTEM_PROMPT;
    this.#messages = [...(restored?.messages ?? [])];
    this.createdAt = restored?.createdAt ?? new Date().toISOString();
    this.updatedAt = restored?.updatedAt ?? this.createdAt;
  }

  onEvent(listener: (event: SessionEvent) => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  #emit(event: SessionEvent): void {
    for (const listener of this.#listeners) listener(event);
  }

  hasMcpServer(name: string): boolean {
    return this.#mcp.has(name);
  }

  async addMcpServer(config: McpServerConfig): Promise<void> {
    if (this.#mcp.has(config.name)) return;
    const connection = new McpConnection(config.name, config.command, config.args, { ...config.env });
    await connection.connect();
    this.#mcp.set(config.name, connection);
  }

  rename(title: string): void {
    const trimmed = title.trim().slice(0, 200);
    if (trimmed === '') throw new Error('Session title cannot be empty.');
    this.title = trimmed;
    this.updatedAt = new Date().toISOString();
    this.#persist();
  }

  setModel(alias: string): void {
    const trimmed = alias.trim();
    if (trimmed === '') throw new Error('Model alias cannot be empty.');
    this.model = trimmed;
    this.updatedAt = new Date().toISOString();
    this.#persist();
  }

  clearMessages(): void {
    if (this.#activeTurnController !== undefined) throw new Error('Cannot clear session while a turn is active.');
    this.#messages = [];
    this.updatedAt = new Date().toISOString();
    this.#persist();
  }

  isRunning(): boolean {
    return this.#activeTurnController !== undefined;
  }

  tools(): readonly ToolSchema[] {
    return this.#tools();
  }

  async promptWithSkills(prompt: string, skills: readonly { readonly name: string }[] = []): Promise<void> {
    if (this.#activeTurnController !== undefined) {
      throw new Error('A turn is already in progress for this session.');
    }
    const controller = new AbortController();
    this.#activeTurnController = controller;

    const catalog = resolveAvailableSkills(this.#homeDir);
    const active: Skill[] = [];
    const included = new Set<string>();
    for (const entry of skills) {
      const skill = loadSkill(catalog, entry.name);
      if (skill !== undefined && !included.has(skill.name)) {
        included.add(skill.name);
        active.push(skill);
      }
    }
    const pluginsRoot = safeBuiltinPluginsDir();
    if (pluginsRoot !== undefined) {
      let budget = MAX_PLUGIN_SKILLS_CHARS;
      for (const skill of enabledPluginSkills(this.#homeDir, pluginsRoot)) {
        if (included.has(skill.name)) continue;
        if (skill.content.length > budget) continue;
        budget -= skill.content.length;
        included.add(skill.name);
        active.push(skill);
      }
    }
    const system = [
      this.#systemPrompt,
      ...active.map((skill) => `\n## Skill: ${skill.name}\n${skill.content}`),
    ].join('\n');

    if (this.title === DEFAULT_SESSION_TITLE && this.#messages.length === 0) {
      this.title = deriveSessionTitle(prompt);
    }
    this.#messages.push({ role: 'user', content: prompt });
    this.updatedAt = new Date().toISOString();
    this.#persist();

    this.#turnId += 1;
    const turnId = this.#turnId;
    this.#emit({ type: 'turn.started', turnId });
    try {
      await this.#runTurn(turnId, system, controller.signal);
      this.#emit({ type: 'turn.ended', turnId, reason: 'completed' });
    } catch (error) {
      if (isAbortError(error, controller.signal)) {
        this.#emit({ type: 'turn.ended', turnId, reason: 'cancelled' });
        return;
      }
      const message = error instanceof Error ? error.message : String(error);
      this.#emit({ type: 'error', code: 'turn_failed', message });
      this.#emit({ type: 'turn.ended', turnId, reason: 'failed' });
      throw error;
    } finally {
      this.#activeTurnController = undefined;
      this.updatedAt = new Date().toISOString();
      this.#persist();
    }
  }

  async #runTurn(turnId: number, system: string, signal: AbortSignal): Promise<void> {
    const tools = this.#tools();
    const context: ToolContext = { workDir: this.workDir, permission: this.permission, signal };
    for (let step = 0; step < 16; step += 1) {
      if (signal.aborted) return;
      let streamedText = '';
      try {
        const result = await completeModel(
          readConfig(this.#homeDir),
          [{ role: 'system', content: system }, ...this.#messages],
          tools,
          this.model,
          {
            signal,
            onDelta: (delta) => {
              streamedText += delta;
              this.#emit({ type: 'assistant.delta', turnId, delta });
            },
            onThinkingDelta: (delta) => {
              this.#emit({ type: 'thinking.delta', turnId, delta });
            },
          },
        );
        const assistant: ModelMessage = {
          role: 'assistant',
          content: result.content,
          ...(result.toolCalls.length === 0 ? {} : { tool_calls: result.toolCalls }),
        };
        this.#messages.push(assistant);
        this.updatedAt = new Date().toISOString();
        this.#persist();
        if (result.toolCalls.length === 0) return;
        for (const call of result.toolCalls) {
          if (signal.aborted) return;
          const output = await this.#callTool(call, context);
          this.#messages.push({ role: 'tool', tool_call_id: call.id, content: output });
          this.updatedAt = new Date().toISOString();
          this.#persist();
        }
      } catch (error) {
        if (isAbortError(error, signal) && streamedText !== '') {
          this.#messages.push({ role: 'assistant', content: streamedText });
        }
        throw error;
      }
    }
    throw new Error('Tool-call iteration limit reached.');
  }

  #tools(): readonly ToolSchema[] {
    return [...toolSchemas(BUILTIN_TOOLS), ...[...this.#mcp.values()].flatMap((connection) => connection.tools())];
  }

  async #callTool(call: ToolCall, context: ToolContext): Promise<string> {
    this.#emit({ type: 'tool.call.started', name: call.name });
    try {
      const builtin = BUILTIN_TOOLS.find((tool) => tool.name === call.name);
      if (builtin !== undefined) {
        const args = builtin.inputSchema.parse(call.arguments) as Record<string, unknown>;
        const output = await builtin.execute(args, context);
        this.#emit({ type: 'tool.call.completed', name: call.name, isError: false, output: output.slice(0, MAX_TOOL_EVENT_PREVIEW) });
        return output;
      }
      for (const connection of this.#mcp.values()) {
        if (!connection.tools().some((tool) => tool.name === call.name)) continue;
        const result = await connection.callTool(call.name, call.arguments);
        this.#emit({ type: 'tool.call.completed', name: call.name, isError: result.isError, output: result.content.slice(0, MAX_TOOL_EVENT_PREVIEW) });
        return result.content;
      }
      throw new Error(`Unknown tool: ${call.name}`);
    } catch (error) {
      if (context.signal?.aborted) throw error;
      const output = `Tool error: ${error instanceof Error ? error.message : String(error)}`;
      this.#emit({ type: 'tool.call.completed', name: call.name, isError: true, output: output.slice(0, MAX_TOOL_EVENT_PREVIEW) });
      return output;
    }
  }

  async cancel(): Promise<void> {
    this.#activeTurnController?.abort(new Error('Session turn cancelled.'));
  }

  messages(): readonly ModelMessage[] {
    return this.#messages;
  }

  summary(): SessionSummary {
    return {
      id: this.id,
      title: this.title,
      workDir: this.workDir,
      model: this.model,
      messageCount: this.#messages.length,
      createdAt: this.createdAt,
      updatedAt: this.updatedAt,
    };
  }

  #persist(): void {
    const directory = path.join(this.#homeDir, 'sessions');
    mkdirSync(directory, { recursive: true, mode: 0o700 });
    const stored: StoredSession = {
      id: this.id, title: this.title, workDir: this.workDir, model: this.model, permission: this.permission,
      systemPrompt: this.#systemPrompt, messages: this.#messages, createdAt: this.createdAt, updatedAt: this.updatedAt,
    };
    atomicWriteJson(path.join(directory, `${this.id}.json`), stored);
  }

  async close(): Promise<void> {
    this.#activeTurnController?.abort(new Error('Session closed.'));
    await Promise.all([...this.#mcp.values()].map((connection) => connection.close()));
    this.#mcp.clear();
  }
}

export class AriadneHarness {
  readonly homeDir: string;
  #sessions = new Map<string, AriadneSession>();

  constructor(homeDir: string) {
    this.homeDir = homeDir;
  }

  async getConfig(): Promise<AriadneConfig> {
    return readConfig(this.homeDir);
  }

  async setConfig(update: Partial<AriadneConfig>): Promise<void> {
    updateConfig(this.homeDir, update);
  }

  async getConfigDiagnostics(): Promise<ConfigDiagnostics> {
    return configDiagnostics(await this.getConfig());
  }

  createSession(options: SessionOptions): AriadneSession {
    const session = new AriadneSession(this.homeDir, options);
    this.#sessions.set(session.id, session);
    return session;
  }

  getSession(id: string): AriadneSession | undefined {
    if (!isValidSessionId(id)) return undefined;
    const live = this.#sessions.get(id);
    if (live !== undefined) return live;
    const restored = restoreSession(this.homeDir, id);
    if (restored !== undefined) this.#sessions.set(restored.id, restored);
    return restored;
  }

  listSessions(): AriadneSession[] {
    const directory = path.join(this.homeDir, 'sessions');
    if (existsSync(directory)) {
      for (const entry of readdirSync(directory, { withFileTypes: true })) {
        if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
        const id = entry.name.slice(0, -5);
        if (!isValidSessionId(id) || this.#sessions.has(id)) continue;
        const restored = restoreSession(this.homeDir, id);
        if (restored !== undefined) this.#sessions.set(restored.id, restored);
      }
    }
    return [...this.#sessions.values()].toSorted((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  listSessionSummaries(): SessionSummary[] {
    return this.listSessions().map((session) => session.summary());
  }

  async deleteSession(id: string): Promise<boolean> {
    if (!isValidSessionId(id)) return false;
    const live = this.#sessions.get(id);
    if (live !== undefined) {
      await live.close();
      this.#sessions.delete(id);
    }
    const file = path.join(this.homeDir, 'sessions', `${id}.json`);
    if (!existsSync(file)) return live !== undefined;
    rmSync(file, { force: true });
    return true;
  }

  async close(): Promise<void> {
    await Promise.all([...this.#sessions.values()].map((session) => session.close()));
    this.#sessions.clear();
  }
}

export function createAriadneHarness(homeDir: string): AriadneHarness {
  return new AriadneHarness(homeDir);
}

export async function attachAriadneTools(session: AriadneSession, homeDir: string): Promise<void> {
  const file = path.join(homeDir, 'mcp.json');
  const configs: McpServerConfig[] = [];
  if (existsSync(file)) {
    const parsed = JSON.parse(readFileSync(file, 'utf8')) as {
      mcpServers?: Record<string, { transport?: string; command?: string; args?: string[]; env?: Record<string, string> }>;
    };
    for (const [name, server] of Object.entries(parsed.mcpServers ?? {})) {
      if (server.transport !== 'stdio' || server.command === undefined) continue;
      configs.push({ name, transport: 'stdio', command: server.command, args: server.args ?? [], env: server.env ?? {} });
    }
  }
  const pluginsRoot = safeBuiltinPluginsDir();
  if (pluginsRoot !== undefined) {
    for (const server of enabledPluginMcpServers(homeDir, pluginsRoot)) {
      if (server.transport !== 'stdio' || server.command === undefined) continue;
      configs.push({
        name: server.name,
        transport: 'stdio',
        command: server.command,
        args: server.args ?? [],
        env: server.env ?? {},
      });
    }
  }
  let firstError: unknown;
  for (const config of configs) {
    if (session.hasMcpServer(config.name)) continue;
    try {
      await session.addMcpServer(config);
    } catch (error) {
      firstError ??= error;
    }
  }
  if (firstError !== undefined && configs.every((config) => !session.hasMcpServer(config.name))) {
    throw firstError;
  }
}

export async function createDefaultSession(
  harness: AriadneHarness,
  overrides: { readonly model?: string; readonly workDir?: string; readonly permission?: PermissionMode; readonly systemPrompt?: string } = {},
): Promise<AriadneSession> {
  const config = await harness.getConfig();
  const model = overrides.model ?? config.default_model;
  if (model === undefined) throw new Error('No model configured. Run `ariadnebuddy onboard` or set default_model in config.toml.');
  return harness.createSession({
    workDir: overrides.workDir ?? process.cwd(),
    model,
    permission: overrides.permission ?? 'auto',
    systemPrompt: overrides.systemPrompt,
  });
}

export async function ensureAriadneSkillDirs(harness: AriadneHarness): Promise<void> {
  const config = await harness.getConfig();
  const directory = safeSkillsDir() ?? path.resolve(import.meta.dirname, '..', 'skills');
  const current = config.extra_skill_dirs ?? [];
  if (current.includes(directory)) return;
  await harness.setConfig({ extra_skill_dirs: [...current, directory] });
}

export function restoreSession(homeDir: string, id: string): AriadneSession | undefined {
  if (!isValidSessionId(id)) return undefined;
  const file = path.join(homeDir, 'sessions', `${id}.json`);
  if (!existsSync(file)) return undefined;
  try {
    const stored = JSON.parse(readFileSync(file, 'utf8')) as StoredSession;
    if (stored.id !== id) return undefined;
    return new AriadneSession(
      homeDir,
      { workDir: stored.workDir, model: stored.model, permission: stored.permission, systemPrompt: stored.systemPrompt },
      stored,
    );
  } catch { return undefined; }
}
