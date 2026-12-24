import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { spawn } from 'node:child_process';

import fastify, { type FastifyInstance } from 'fastify';
import fastifyStatic from '@fastify/static';

import { readConfig } from './config';
import { atomicWriteJson } from './fs-utils';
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
import { ensureAriadneMcpJson } from './mcp/register';
import { McpConnection } from './mcp/client';
import { builtinPluginsDir, defaultWebAssetsDir, packageVersion, resolveAriadneHome, resolveUserPath } from './paths';
import { installPlugin, listPlugins, pluginContents, setPluginEnabled } from './plugins';
import { researchWebRoutes } from './research-web';
import { CampaignRunner } from './campaigns/runner';
import { listCampaigns, loadCampaign } from './campaigns/store';

export interface WebOptions {
  readonly host?: string;
  readonly port?: number;
  readonly noOpen?: boolean;
  readonly homeDir?: string;
}

const REPLY_STYLE_GUIDE = `You are the AriadneBuddy coordinator for eukaryotic natural-product biosynthesis discovery.
Animal and marine invertebrate pathways are the first-class use case. Guide work from an auditable discovery brief through literature, hypothesis, pathway reconstruction, deterministic nomination, experimental design, validation, and iteration.
Use tools for evidence. Never invent scores, paths, sources, or conclusions. Keep host and symbiont provenance separate. Do not treat a nominated candidate as a demonstrated enzyme.
For broad questions, establish organism, compound class, target product, enzyme role, pathway type, source compartments, inputs, and validation endpoint. Use the eukaryotic-discovery-strategist skill when available.
For durable research, use the ariadne skill and research controller. Hypotheses and shortlists require explicit researcher approval. Record experimental measurements separately from interpretation.`;

interface WorkspaceRecord {
  readonly id: string;
  readonly name: string;
  readonly path: string;
}

export async function runWeb(options: WebOptions): Promise<void> {
  const homeDir = resolveUserPath(options.homeDir ?? resolveAriadneHome());
  const host = validateHost(options.host ?? '127.0.0.1');
  const port = validatePort(options.port ?? 58_627);
  const webAssetsDir = resolveUserPath(process.env['ARIADNE_WEB_ASSETS_DIR'] ?? defaultWebAssetsDir());
  if (!existsSync(path.join(webAssetsDir, 'index.html'))) throw new Error(`Web UI assets not found at ${webAssetsDir}. Run npm run build:web.`);
  mkdirSync(homeDir, { recursive: true, mode: 0o700 });
  ensureAriadneMcpJson(homeDir);
  const harness = createAriadneHarness(homeDir);
  await ensureAriadneSkillDirs(harness);
  const token = randomBytes(32).toString('base64url');
  const app = fastify({ logger: false, bodyLimit: 2_000_000 });
  await app.register(fastifyStatic, { root: webAssetsDir, prefix: '/', index: ['index.html'] });
  registerAuth(app, token);
  registerMeta(app, homeDir);
  registerResearch(app, harness, homeDir, webAssetsDir);
  registerChat(app, harness, homeDir);
  registerCapabilities(app, homeDir);
  const workDir = resolveUserPath(process.env['ARIADNE_WORKDIR'] ?? process.cwd());
  const jobsRoot = resolveUserPath(process.env['ARIADNE_JOBS_DIR'] ?? path.join(workDir, 'ariadne-jobs'));
  const campaignRunner = new CampaignRunner({ homeDir, jobsRoot, env: process.env }, homeDir);
  campaignRunner.recover();
  registerCampaigns(app, campaignRunner, homeDir);
  const address = await app.listen({ host, port });
  const actualPort = typeof address === 'string' ? Number(new URL(address).port) : port;
  const url = `http://${host.includes(':') ? `[${host}]` : host}:${String(actualPort)}/#token=${encodeURIComponent(token)}`;
  process.stdout.write(`AriadneBuddy server ready ${packageVersion()}\n\n  Local: ${url}\n  Home:  ${homeDir}\n  Stop:  Ctrl+C\n\n`);
  if (options.noOpen !== true) openUrl(url);
  let shuttingDown = false;
  const shutdown = (signal: NodeJS.Signals): void => {
    if (shuttingDown) return;
    shuttingDown = true;
    void app.close().finally(async () => { await harness.close(); process.exit(signal === 'SIGINT' ? 130 : 143); });
  };
  process.once('SIGINT', () => shutdown('SIGINT'));
  process.once('SIGTERM', () => shutdown('SIGTERM'));
}

function registerAuth(app: FastifyInstance, token: string): void {
  app.addHook('onRequest', async (request, reply) => {
    if (!request.url.startsWith('/api/')) return;
    if (request.headers.authorization === `Bearer ${token}`) return;
    await reply.code(401).send({ error: 'Unauthorized' });
  });
}

function registerMeta(app: FastifyInstance, homeDir: string): void {
  app.get('/api/v1/meta', async () => {
    const config = readConfig(homeDir);
    const current = workspaces()[0]!;
    return {
      version: packageVersion(),
      workspace: current,
      defaultModel: config.default_model ?? null,
      models: Object.entries(config.models ?? {}).map(([alias, entry]) => ({
        alias,
        displayName: entry.display_name ?? alias,
        provider: entry.provider,
        model: entry.model,
      })),
    };
  });
}

function registerResearch(app: FastifyInstance, _harness: AriadneHarness, homeDir: string, assetsDir: string): void {
  const workDir = resolveUserPath(process.env['ARIADNE_WORKDIR'] ?? process.cwd());
  const jobsRoot = resolveUserPath(process.env['ARIADNE_JOBS_DIR'] ?? path.join(workDir, 'ariadne-jobs'));
  researchWebRoutes({ homeDir, jobsRoot, env: process.env }, assetsDir)(app);
}

function registerChat(app: FastifyInstance, harness: AriadneHarness, homeDir: string): void {
  app.get('/api/v1/sessions', async () => harness.listSessionSummaries());
  app.post('/api/v1/sessions', async (request, reply) => {
    const body = (request.body ?? {}) as { workDir?: string; model?: string; title?: string };
    try {
      const session = await createDefaultSession(harness, { workDir: body.workDir, model: body.model, systemPrompt: REPLY_STYLE_GUIDE });
      if (typeof body.title === 'string' && body.title.trim() !== '') session.rename(body.title);
      try { await attachAriadneTools(session, homeDir); } catch { /* Tools can be attached later. */ }
      return sessionView(session);
    } catch (error) {
      return reply.code(400).send({ error: error instanceof Error ? error.message : String(error) });
    }
  });
  app.get('/api/v1/sessions/:id', async (request, reply) => {
    const session = harness.getSession((request.params as { id: string }).id);
    if (session === undefined) return reply.code(404).send({ error: 'Session not found' });
    return { ...sessionView(session), messages: session.messages() };
  });
  app.patch('/api/v1/sessions/:id', async (request, reply) => {
    const session = harness.getSession((request.params as { id: string }).id);
    if (session === undefined) return reply.code(404).send({ error: 'Session not found' });
    const body = (request.body ?? {}) as { title?: string; model?: string };
    try {
      if (typeof body.title === 'string') session.rename(body.title);
      if (typeof body.model === 'string') session.setModel(body.model);
      return sessionView(session);
    } catch (error) {
      return reply.code(400).send({ error: error instanceof Error ? error.message : String(error) });
    }
  });
  app.delete('/api/v1/sessions/:id', async (request, reply) => {
    const deleted = await harness.deleteSession((request.params as { id: string }).id);
    if (!deleted) return reply.code(404).send({ error: 'Session not found' });
    return { ok: true };
  });
  app.post('/api/v1/sessions/:id/messages', async (request, reply) => {
    const session = harness.getSession((request.params as { id: string }).id);
    if (session === undefined) return reply.code(404).send({ error: 'Session not found' });
    if (session.isRunning()) return reply.code(409).send({ error: 'Session already has a turn in progress.' });
    const body = (request.body ?? {}) as { prompt?: string };
    if (typeof body.prompt !== 'string' || body.prompt.trim() === '') return reply.code(400).send({ error: 'Prompt is required' });
    try { await attachAriadneTools(session, homeDir); } catch { /* Built-in tools remain available. */ }
    reply.hijack();
    reply.raw.writeHead(200, {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache',
      connection: 'keep-alive',
      'x-accel-buffering': 'no',
    });
    let finished = false;
    const writeEvent = (payload: unknown): void => {
      if (!finished && !reply.raw.writableEnded) reply.raw.write(`data: ${JSON.stringify(payload)}\n\n`);
    };
    const onDisconnect = (): void => {
      if (!finished) void session.cancel();
    };
    request.raw.once('close', onDisconnect);
    const unsubscribe = session.onEvent((event: SessionEvent) => writeEvent(event));
    try {
      await session.promptWithSkills(body.prompt, [{ name: 'ariadne' }]);
      writeEvent({ type: 'done' });
    } catch (error) {
      writeEvent({ type: 'error', code: 'turn_failed', message: error instanceof Error ? error.message : String(error) });
    } finally {
      finished = true;
      request.raw.off('close', onDisconnect);
      unsubscribe();
      if (!reply.raw.writableEnded) reply.raw.end();
    }
  });
  app.post('/api/v1/sessions/:id/cancel', async (request, reply) => {
    const session = harness.getSession((request.params as { id: string }).id);
    if (session === undefined) return reply.code(404).send({ error: 'Session not found' });
    await session.cancel();
    return { ok: true };
  });
}

function sessionView(session: AriadneSession) {
  return session.summary();
}

function registerCapabilities(app: FastifyInstance, homeDir: string): void {
  const bundledRoot = builtinPluginsDir();
  app.get('/api/v1/plugins', async () => ({ plugins: listPlugins(homeDir, bundledRoot).filter((plugin) => plugin.installed) }));
  app.get('/api/v1/plugins/marketplace', async () => ({ entries: listPlugins(homeDir, bundledRoot).filter((plugin) => !plugin.installed).map((plugin) => ({ ...plugin, installed: false, keywords: [] })) }));
  app.get('/api/v1/plugins/:id/contents', async (request, reply) => {
    try { return pluginContents(homeDir, (request.params as { id: string }).id, bundledRoot); }
    catch (error) { return reply.code(404).send({ error: error instanceof Error ? error.message : String(error) }); }
  });
  app.post('/api/v1/plugins', async (request, reply) => {
    const body = request.body as { source?: string };
    if (body.source === undefined) return reply.code(400).send({ error: 'Plugin source is required' });
    try { return installPlugin(homeDir, resolveUserPath(body.source)); }
    catch (error) { return reply.code(400).send({ error: error instanceof Error ? error.message : String(error) }); }
  });
  app.post('/api/v1/plugins/:id/enable', async (request, reply) => {
    try { return setPluginEnabled(homeDir, (request.params as { id: string }).id, true, bundledRoot); }
    catch (error) { return reply.code(404).send({ error: error instanceof Error ? error.message : String(error) }); }
  });
  app.post('/api/v1/plugins/:id/disable', async (request, reply) => {
    try { return setPluginEnabled(homeDir, (request.params as { id: string }).id, false, bundledRoot); }
    catch (error) { return reply.code(404).send({ error: error instanceof Error ? error.message : String(error) }); }
  });

  app.get('/api/v1/workspaces', async () => ({ items: workspaces() }));
  app.get('/api/v1/workspaces/:id/skills', async (request, reply) => {
    const workspace = workspaces().find((entry) => entry.id === (request.params as { id: string }).id);
    if (workspace === undefined) return reply.code(404).send({ error: 'Workspace not found' });
    return {
      skills: resolveAvailableSkills(homeDir).map((skill) => ({
        name: skill.name,
        description: skill.description,
        source: skill.source.includes(`${path.sep}plugins${path.sep}`) ? 'plugin' : 'builtin',
        scopes: ['web'],
      })),
    };
  });

  app.get('/api/v2/mcp/servers', async () => mcpServers(homeDir));
  app.post('/api/v2/mcp/servers', async (request, reply) => {
    const server = request.body as { name?: string; transport?: string; command?: string; args?: string[]; env?: Record<string, string>; url?: string };
    if (server.name === undefined || server.transport === undefined) return reply.code(400).send({ error: 'MCP name and transport are required' });
    const file = path.join(homeDir, 'mcp.json');
    const current = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) as { mcpServers?: Record<string, unknown> } : {};
    const config = server.transport === 'stdio'
      ? { transport: 'stdio', command: server.command, args: server.args ?? [], env: server.env ?? {} }
      : { transport: server.transport, url: server.url };
    current.mcpServers = { ...current.mcpServers, [server.name]: config };
    atomicWriteJson(file, current);
    return { ok: true };
  });
  app.post('/api/v2/mcp/servers:test', async (request) => {
    const body = request.body as { name?: string; server?: { name?: string; transport?: string; command?: string; args?: string[]; env?: Record<string, string>; url?: string } };
    const server = body.server ?? mcpServers(homeDir).find((entry) => entry.name === body.name)?.config;
    if (server?.transport !== 'stdio' || server.command === undefined) return { success: false };
    let connection: McpConnection | undefined;
    try {
      connection = new McpConnection(body.server?.name ?? body.name ?? 'mcp-test', server.command, server.args ?? [], server.env ?? {});
      await connection.connect();
      return { success: true };
    } catch { return { success: false }; }
    finally { await connection?.close(); }
  });
}

function registerCampaigns(app: FastifyInstance, runner: CampaignRunner, homeDir: string): void {
  const serializeDetail = (campaign: ReturnType<typeof loadCampaign>) => (
    campaign === undefined ? undefined : { ...campaign, openGate: runner.openGate(campaign) ?? null }
  );
  app.get('/api/v1/campaigns', async () => ({ campaigns: listCampaigns(homeDir).map((campaign) => ({
    id: campaign.id, title: campaign.title, status: campaign.status, stage: campaign.stage,
    updatedAt: campaign.updatedAt, usedJobs: campaign.budget.usedJobs, maxJobs: campaign.budget.maxJobs,
    candidateCount: campaign.candidates.length, researchTaskId: campaign.researchTaskId,
  })) }));
  app.post('/api/v1/campaigns', async (request, reply) => {
    const body = request.body as { project?: unknown; start?: boolean };
    if (body.project === undefined) return reply.code(400).send({ error: 'Campaign project is required' });
    try {
      const campaign = runner.create(body.project);
      return serializeDetail(body.start === true ? runner.start(campaign.id) : campaign);
    } catch (error) {
      return reply.code(400).send({ error: error instanceof Error ? error.message : String(error) });
    }
  });
  app.get('/api/v1/campaigns/:id', async (request, reply) => {
    const campaign = loadCampaign(homeDir, (request.params as { id: string }).id);
    return serializeDetail(campaign) ?? reply.code(404).send({ error: 'Campaign not found' });
  });
  app.post('/api/v1/campaigns/:id/start', async (request, reply) => {
    try { return serializeDetail(runner.start((request.params as { id: string }).id)); }
    catch (error) { return reply.code(400).send({ error: error instanceof Error ? error.message : String(error) }); }
  });
  app.post('/api/v1/campaigns/:id/pause', async (request, reply) => {
    try { return serializeDetail(runner.pause((request.params as { id: string }).id)); }
    catch (error) { return reply.code(400).send({ error: error instanceof Error ? error.message : String(error) }); }
  });
  app.post('/api/v1/campaigns/:id/gate', async (request, reply) => {
    const body = (request.body ?? {}) as { action?: string; reason?: string; resume?: boolean };
    if (body.action !== 'approve' && body.action !== 'revise' && body.action !== 'proceed_without_esm') {
      return reply.code(400).send({ error: 'action must be approve, revise, or proceed_without_esm' });
    }
    try {
      const updated = await runner.respondGate((request.params as { id: string }).id, {
        action: body.action,
        reason: body.reason,
        resume: body.resume,
      });
      return serializeDetail(updated);
    } catch (error) {
      return reply.code(400).send({ error: error instanceof Error ? error.message : String(error) });
    }
  });
  app.post('/api/v1/campaigns/:id/approve', async (request, reply) => {
    const body = (request.body ?? {}) as { reason?: string; resume?: boolean };
    try {
      const updated = await runner.respondGate((request.params as { id: string }).id, {
        action: 'approve',
        reason: body.reason,
        resume: body.resume,
      });
      return serializeDetail(updated);
    } catch (error) {
      return reply.code(400).send({ error: error instanceof Error ? error.message : String(error) });
    }
  });
  app.post('/api/v1/campaigns/:id/cancel', async (request, reply) => {
    const body = (request.body ?? {}) as { reason?: string };
    try { return serializeDetail(await runner.cancel((request.params as { id: string }).id, body.reason?.trim() || 'Cancelled by researcher.')); }
    catch (error) { return reply.code(400).send({ error: error instanceof Error ? error.message : String(error) }); }
  });
  app.get('/api/v1/campaigns/:id/report', async (request, reply) => {
    const campaign = loadCampaign(homeDir, (request.params as { id: string }).id);
    if (campaign?.report === undefined) return reply.code(404).send({ error: 'Campaign report is not ready' });
    return {
      json: JSON.parse(readFileSync(campaign.report.jsonPath, 'utf8')),
      markdown: readFileSync(campaign.report.markdownPath, 'utf8'),
    };
  });
}

function workspaces(): WorkspaceRecord[] {
  const workDir = resolveUserPath(process.env['ARIADNE_WORKDIR'] ?? process.cwd());
  return [{ id: 'current', name: path.basename(workDir) || 'Workspace', path: workDir }];
}

function mcpServers(homeDir: string): { name: string; source: string; config: { transport?: string; command?: string; args?: string[]; env?: Record<string, string>; url?: string } }[] {
  const file = path.join(homeDir, 'mcp.json');
  if (!existsSync(file)) return [];
  const parsed = JSON.parse(readFileSync(file, 'utf8')) as { mcpServers?: Record<string, { transport?: string; command?: string; args?: string[]; env?: Record<string, string>; url?: string }> };
  return Object.entries(parsed.mcpServers ?? {}).map(([name, config]) => ({ name, source: name === 'ariadne' ? 'global' : 'user', config }));
}

function validateHost(host: string): string {
  const trimmed = host.trim();
  if (trimmed === '' || /[\s/?#]/.test(trimmed)) throw new Error(`Invalid host: ${host}`);
  return trimmed;
}

function validatePort(port: number): number {
  if (!Number.isSafeInteger(port) || port < 0 || port > 65_535) throw new Error(`Invalid port: ${String(port)}`);
  return port;
}

function openUrl(url: string): void {
  const command = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'explorer' : 'xdg-open';
  const child = spawn(command, [url], { detached: true, stdio: 'ignore' });
  child.once('error', () => {});
  child.unref();
}
