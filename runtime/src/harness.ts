import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { configDiagnostics, readConfig, updateConfig, type AriadneConfig, type ConfigDiagnostics } from './config';
import { completeModel, type ModelMessage, type ToolCall, type ToolSchema } from './model';
import { McpConnection } from './mcp/client';
import { discoverSkills, loadSkill, type Skill } from './skills';
import { BUILTIN_TOOLS, toolSchemas, type PermissionMode, type ToolContext } from './tools';

export { resolveAriadneHome } from './paths';

export const RESEARCH_SPECIALIST_GUIDANCE = `For a research task, use an independent read-only review when it helps check literature claims, test a hypothesis against cited evidence, or inspect recorded outputs. Give the reviewer one question and the smallest relevant source set. The coordinator verifies findings against original records, submits stage artifacts, and acts only on explicit researcher decisions.`;

export type SessionEvent =
  | { readonly type: 'turn.started'; readonly turnId: number }
  | { readonly type: 'assistant.delta'; readonly turnId: number; readonly delta: string }
  | { readonly type: 'thinking.delta'; readonly turnId: number; readonly delta: string }
  | { readonly type: 'tool.call.started'; readonly name: string }
  | { readonly type: 'tool.call.completed'; readonly name: string; readonly isError: boolean }
  | { readonly type: 'turn.ended'; readonly turnId: number; readonly reason: string }
  | { readonly type: 'error'; readonly code: string; readonly message: string };

export interface SessionOptions {
  readonly workDir: string;
  readonly model: string;
  readonly permission?: PermissionMode;
  readonly systemPrompt?: string;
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

const DEFAULT_SYSTEM_PROMPT = `You are AriadneBuddy, an intelligent workbench for eukaryotic natural-product biosynthesis discovery.
Use tools when they provide evidence. Never invent tool results, file paths, scores, or scientific conclusions.
Keep host and symbiont provenance separate, distinguish computational nomination from experimental validation, and ask for human approval at scientific gates.`;

export class AriadneSession {
  readonly id: string;
  readonly workDir: string;
  readonly model: string;
  readonly permission: PermissionMode;
  readonly createdAt: string;
  updatedAt: string;
  title: string;
  #homeDir: string;
  #systemPrompt: string;
  #messages: ModelMessage[] = [];
  #listeners = new Set<(event: SessionEvent) => void>();
  #mcp = new Map<string, McpConnection>();
  #cancelled = false;
  #turnId = 0;

  constructor(homeDir: string, options: SessionOptions, restored?: StoredSession) {
    this.#homeDir = homeDir;
    this.id = restored?.id ?? randomUUID();
    this.title = restored?.title ?? 'New research session';
    this.workDir = restored?.workDir ?? realpathSync(options.workDir);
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

  async addMcpServer(config: McpServerConfig): Promise<void> {
    const connection = new McpConnection(config.name, config.command, config.args, { ...config.env });
    await connection.connect();
    this.#mcp.set(config.name, connection);
  }

  async promptWithSkills(prompt: string, skills: readonly { readonly name: string }[] = []): Promise<void> {
    if (this.#cancelled) throw new Error('Session was cancelled.');
    const catalog = discoverSkills([path.join(this.#homeDir, '..', 'skills')]);
    const active = skills.map((entry) => loadSkill(catalog, entry.name)).filter((skill): skill is Skill => skill !== undefined);
    const system = [this.#systemPrompt, ...active.map((skill) => `\n## Skill: ${skill.name}\n${skill.content}`)].join('\n');
    this.#messages.push({ role: 'user', content: prompt });
    this.updatedAt = new Date().toISOString();
    this.#persist();
    this.#turnId += 1;
    const turnId = this.#turnId;
    this.#emit({ type: 'turn.started', turnId });
    try {
      await this.#runTurn(turnId, system);
      this.#emit({ type: 'turn.ended', turnId, reason: 'completed' });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.#emit({ type: 'error', code: 'turn_failed', message });
      this.#emit({ type: 'turn.ended', turnId, reason: 'failed' });
      throw error;
    } finally {
      this.#persist();
    }
  }

  async #runTurn(turnId: number, system: string): Promise<void> {
    const tools = this.#tools();
    const context: ToolContext = { workDir: this.workDir, permission: this.permission };
    for (let step = 0; step < 16; step += 1) {
      if (this.#cancelled) throw new Error('Session was cancelled.');
      const result = await completeModel(readConfig(this.#homeDir), [{ role: 'system', content: system }, ...this.#messages], tools, this.model);
      if (result.content !== '') this.#emit({ type: 'assistant.delta', turnId, delta: result.content });
      const assistant: ModelMessage = { role: 'assistant', content: result.content, ...(result.toolCalls.length === 0 ? {} : { tool_calls: result.toolCalls }) };
      this.#messages.push(assistant);
      if (result.toolCalls.length === 0) return;
      for (const call of result.toolCalls) {
        const output = await this.#callTool(call, context);
        this.#messages.push({ role: 'tool', tool_call_id: call.id, content: output });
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
        this.#emit({ type: 'tool.call.completed', name: call.name, isError: false });
        return output;
      }
      for (const connection of this.#mcp.values()) {
        if (!connection.tools().some((tool) => tool.name === call.name)) continue;
        const result = await connection.callTool(call.name, call.arguments);
        this.#emit({ type: 'tool.call.completed', name: call.name, isError: result.isError });
        return result.content;
      }
      throw new Error(`Unknown tool: ${call.name}`);
    } catch (error) {
      this.#emit({ type: 'tool.call.completed', name: call.name, isError: true });
      return `Tool error: ${error instanceof Error ? error.message : String(error)}`;
    }
  }

  async cancel(): Promise<void> {
    this.#cancelled = true;
  }

  messages(): readonly ModelMessage[] {
    return this.#messages;
  }

  #persist(): void {
    const directory = path.join(this.#homeDir, 'sessions');
    mkdirSync(directory, { recursive: true, mode: 0o700 });
    const stored: StoredSession = {
      id: this.id, title: this.title, workDir: this.workDir, model: this.model, permission: this.permission,
      systemPrompt: this.#systemPrompt, messages: this.#messages, createdAt: this.createdAt, updatedAt: this.updatedAt,
    };
    writeFileSync(path.join(directory, `${this.id}.json`), `${JSON.stringify(stored, null, 2)}\n`, { mode: 0o600 });
  }

  async close(): Promise<void> {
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
    return this.#sessions.get(id);
  }

  listSessions(): AriadneSession[] {
    return [...this.#sessions.values()];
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
  if (!existsSync(file)) return;
  const parsed = JSON.parse(readFileSync(file, 'utf8')) as { mcpServers?: Record<string, { transport?: string; command?: string; args?: string[]; env?: Record<string, string> }> };
  for (const [name, server] of Object.entries(parsed.mcpServers ?? {})) {
    if (server.transport !== 'stdio' || server.command === undefined) continue;
    await session.addMcpServer({ name, transport: 'stdio', command: server.command, args: server.args ?? [], env: server.env ?? {} });
  }
}

export async function createDefaultSession(harness: AriadneHarness, overrides: { readonly model?: string; readonly workDir?: string; readonly permission?: PermissionMode; readonly systemPrompt?: string } = {}): Promise<AriadneSession> {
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
  const directory = path.resolve(import.meta.dirname, '..', 'skills');
  const current = config.extra_skill_dirs ?? [];
  if (current.includes(directory)) return;
  await harness.setConfig({ extra_skill_dirs: [...current, directory] });
}

export function restoreSession(homeDir: string, id: string): AriadneSession | undefined {
  const file = path.join(homeDir, 'sessions', `${id}.json`);
  if (!existsSync(file)) return undefined;
  try {
    const stored = JSON.parse(readFileSync(file, 'utf8')) as StoredSession;
    return new AriadneSession(homeDir, { workDir: stored.workDir, model: stored.model, permission: stored.permission, systemPrompt: stored.systemPrompt }, stored);
  } catch { return undefined; }
}
