import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import { readConfig, writeConfig } from '../src/config';
import { AriadneHarness, isValidSessionId, resolveAvailableSkills, restoreSession, type SessionEvent } from '../src/harness';
import { builtinPluginsDir } from '../src/paths';
import { installPlugin, listPlugins, setPluginEnabled } from '../src/plugins';
import { isLoopbackHost, validateProviderBaseUrl } from '../src/providers';
import { BUILTIN_TOOLS } from '../src/tools';

const cleanups: (() => void | Promise<void>)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

async function startFixtureServer(
  handler: (request: IncomingMessage, body: string, response: ServerResponse) => void,
): Promise<{ readonly port: number }> {
  const server = createServer(async (request, response) => {
    let body = '';
    for await (const chunk of request) body += chunk.toString();
    handler(request, body, response);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  cleanups.push(() => new Promise<void>((resolve) => server.close(() => resolve())));
  const address = server.address();
  if (address === null || typeof address === 'string') throw new Error('fixture server did not bind');
  return { port: address.port };
}

describe('Ariadne-native runtime', () => {
  it('round-trips provider configuration without an agent SDK', () => {
    const home = mkdtempSync(path.join(tmpdir(), 'ariadne-config-'));
    cleanups.push(() => rmSync(home, { recursive: true, force: true }));
    writeConfig(home, {
      default_model: 'fixture/model',
      providers: { fixture: { type: 'openai', base_url: 'http://127.0.0.1:1234/v1', api_key_env: 'FIXTURE_KEY' } },
      models: { 'fixture/model': { provider: 'fixture', model: 'model', capabilities: ['tool_use'] } },
      extra_skill_dirs: ['/tmp/skills'],
    });
    expect(readConfig(home)).toMatchObject({
      default_model: 'fixture/model',
      providers: { fixture: { type: 'openai', base_url: 'http://127.0.0.1:1234/v1', api_key_env: 'FIXTURE_KEY' } },
      models: { 'fixture/model': { provider: 'fixture', model: 'model' } },
      extra_skill_dirs: ['/tmp/skills'],
    });
  });

  it('rejects non-loopback HTTP provider URLs including public IPv4', () => {
    expect(isLoopbackHost('localhost')).toBe(true);
    expect(isLoopbackHost('127.0.0.1')).toBe(true);
    expect(isLoopbackHost('127.0.1.5')).toBe(true);
    expect(isLoopbackHost('::1')).toBe(true);
    expect(isLoopbackHost('[::1]')).toBe(true);
    expect(isLoopbackHost('8.8.8.8')).toBe(false);
    expect(isLoopbackHost('192.168.1.20')).toBe(false);
    expect(isLoopbackHost('example.com')).toBe(false);
    expect(() => validateProviderBaseUrl('http://8.8.8.8/v1')).toThrow(/HTTPS/);
    expect(() => validateProviderBaseUrl('http://192.168.1.10:8000/v1')).toThrow(/HTTPS/);
    expect(validateProviderBaseUrl('http://127.0.0.1:8080/v1/')).toBe('http://127.0.0.1:8080/v1');
    expect(validateProviderBaseUrl('https://api.example.com/v1/')).toBe('https://api.example.com/v1');
  });

  it('allows write_file to create files in new nested subdirectories', async () => {
    const work = mkdtempSync(path.join(tmpdir(), 'ariadne-tools-'));
    cleanups.push(() => rmSync(work, { recursive: true, force: true }));
    const writeTool = BUILTIN_TOOLS.find((tool) => tool.name === 'write_file')!;
    const output = await writeTool.execute(
      { path: 'nested/sub/note.txt', content: 'hello biosynthesis\n' },
      { workDir: work, permission: 'auto' },
    );
    expect(output).toContain('nested/sub/note.txt');
    expect(readFileSync(path.join(work, 'nested', 'sub', 'note.txt'), 'utf8')).toBe('hello biosynthesis\n');
  });

  it('discovers built-in skills and enabled plugin skills and preserves plugin state', () => {
    const home = mkdtempSync(path.join(tmpdir(), 'ariadne-plugins-'));
    cleanups.push(() => rmSync(home, { recursive: true, force: true }));
    const bundled = builtinPluginsDir();
    const initialSkills = resolveAvailableSkills(home);
    expect(initialSkills.some((skill) => skill.name === 'ariadne')).toBe(true);
    expect(initialSkills.some((skill) => skill.name === 'eukaryotic-discovery-strategist')).toBe(false);

    const enabled = setPluginEnabled(home, 'ariadne-eukaryotic-discovery', true, bundled);
    expect(enabled.installed).toBe(true);
    expect(enabled.enabled).toBe(true);
    expect(listPlugins(home, bundled).find((entry) => entry.id === 'ariadne-eukaryotic-discovery')?.enabled).toBe(true);

    const withPluginSkills = resolveAvailableSkills(home);
    expect(withPluginSkills.some((skill) => skill.name === 'eukaryotic-discovery-strategist')).toBe(true);

    const disabled = setPluginEnabled(home, 'ariadne-eukaryotic-discovery', false, bundled);
    expect(disabled.enabled).toBe(false);
    expect(resolveAvailableSkills(home).some((skill) => skill.name === 'eukaryotic-discovery-strategist')).toBe(false);

    const installed = installPlugin(home, path.join(bundled, 'evidence-review'));
    expect(installed.enabled).toBe(true);
    expect(resolveAvailableSkills(home).some((skill) => skill.name === 'ariadne-evidence-review')).toBe(true);
  });

  it('persists, restores, renames, deletes sessions and rejects unsafe IDs', () => {
    const home = mkdtempSync(path.join(tmpdir(), 'ariadne-sessions-'));
    const work = mkdtempSync(path.join(tmpdir(), 'ariadne-work-'));
    cleanups.push(() => rmSync(home, { recursive: true, force: true }), () => rmSync(work, { recursive: true, force: true }));

    expect(isValidSessionId('../config')).toBe(false);
    expect(isValidSessionId('foo/bar')).toBe(false);
    expect(restoreSession(home, '../config')).toBeUndefined();

    const harness1 = new AriadneHarness(home);
    const session = harness1.createSession({ workDir: work, model: 'fixture/model', permission: 'auto' });
    session.rename('Coral terpene synthase search');
    expect(harness1.listSessionSummaries()).toHaveLength(1);

    const harness2 = new AriadneHarness(home);
    const summaries = harness2.listSessionSummaries();
    expect(summaries).toHaveLength(1);
    expect(summaries[0]?.title).toBe('Coral terpene synthase search');
    expect(harness2.getSession(session.id)).toBe(harness2.getSession(session.id));
    expect(harness2.getSession('../config')).toBeUndefined();

    return harness2.deleteSession(session.id).then((deleted) => {
      expect(deleted).toBe(true);
      expect(harness2.listSessionSummaries()).toHaveLength(0);
    });
  });

  it('runs a tool-call turn over OpenAI SSE streaming and persists the session', async () => {
    const home = mkdtempSync(path.join(tmpdir(), 'ariadne-native-'));
    const work = mkdtempSync(path.join(tmpdir(), 'ariadne-work-'));
    cleanups.push(() => rmSync(home, { recursive: true, force: true }), () => rmSync(work, { recursive: true, force: true }));
    writeFileSync(path.join(work, 'evidence.txt'), 'verified fixture evidence\n');

    let calls = 0;
    let firstSystemPrompt = '';
    let secondPayload: { messages: { role: string; content: string }[] } | undefined;
    const { port } = await startFixtureServer((request, body, response) => {
      if (request.method !== 'POST' || request.url !== '/v1/chat/completions') {
        response.writeHead(404).end();
        return;
      }
      const payload = JSON.parse(body) as { messages: { role: string; content: string }[] };
      calls += 1;
      response.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8' });
      if (calls === 1) {
        firstSystemPrompt = payload.messages[0]?.content ?? '';
        response.write(`data: ${JSON.stringify({ choices: [{ delta: { reasoning_content: 'Checking file first.' } }] })}\n\n`);
        response.write(`data: ${JSON.stringify({ choices: [{ delta: { tool_calls: [{ index: 0, id: 'call_1', function: { name: 'read_file', arguments: '{"path":' } }] } }] })}\n\n`);
        response.write(`data: ${JSON.stringify({ choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: '"evidence.txt"}' } }] }, finish_reason: 'tool_calls' }] })}\n\n`);
        response.end('data: [DONE]\n\n');
        return;
      }
      secondPayload = payload;
      response.write(`data: ${JSON.stringify({ choices: [{ delta: { content: 'The fixture ' } }] })}\n\n`);
      response.write(`data: ${JSON.stringify({ choices: [{ delta: { content: 'evidence was read.' }, finish_reason: 'stop' }] })}\n\n`);
      response.end('data: [DONE]\n\n');
    });

    writeConfig(home, {
      default_model: 'fixture/model',
      providers: { fixture: { type: 'openai', base_url: `http://127.0.0.1:${String(port)}/v1` } },
      models: { 'fixture/model': { provider: 'fixture', model: 'model', capabilities: ['tool_use'] } },
    });
    const harness = new AriadneHarness(home);
    cleanups.push(() => harness.close());
    const session = harness.createSession({ workDir: work, model: 'fixture/model', permission: 'auto' });
    const events: SessionEvent[] = [];
    session.onEvent((event) => events.push(event));

    await session.promptWithSkills('Read the evidence file.', [{ name: 'ariadne' }]);
    expect(calls).toBe(2);
    expect(firstSystemPrompt).toContain('## Skill: ariadne');
    expect(secondPayload?.messages.some((entry) => entry.role === 'tool' && entry.content.includes('verified fixture evidence'))).toBe(true);
    expect(session.messages().at(-1)?.content).toBe('The fixture evidence was read.');
    expect(session.title).toBe('Read the evidence file.');
    expect(events.filter((event) => event.type === 'assistant.delta').map((event) => event.delta)).toEqual(['The fixture ', 'evidence was read.']);
    expect(events.some((event) => event.type === 'thinking.delta' && event.delta === 'Checking file first.')).toBe(true);
    const stored = JSON.parse(readFileSync(path.join(home, 'sessions', `${session.id}.json`), 'utf8')) as { messages: unknown[] };
    expect(stored.messages.length).toBeGreaterThanOrEqual(4);
  }, 15_000);

  it('serializes multi-tool Anthropic Messages turns properly and streams SSE', async () => {
    const home = mkdtempSync(path.join(tmpdir(), 'ariadne-anthropic-'));
    const work = mkdtempSync(path.join(tmpdir(), 'ariadne-work-'));
    cleanups.push(() => rmSync(home, { recursive: true, force: true }), () => rmSync(work, { recursive: true, force: true }));
    writeFileSync(path.join(work, 'a.txt'), 'alpha\n');
    writeFileSync(path.join(work, 'b.txt'), 'beta\n');

    let calls = 0;
    let secondPayload: { messages: { role: string; content: unknown }[] } | undefined;
    const { port } = await startFixtureServer((request, body, response) => {
      if (request.method !== 'POST' || request.url !== '/v1/messages') {
        response.writeHead(404).end();
        return;
      }
      const payload = JSON.parse(body) as { messages: { role: string; content: unknown }[] };
      calls += 1;
      response.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8' });
      if (calls === 1) {
        response.write(`event: content_block_start\ndata: ${JSON.stringify({ type: 'content_block_start', index: 0, content_block: { type: 'tool_use', id: 'tu_1', name: 'read_file' } })}\n\n`);
        response.write(`event: content_block_delta\ndata: ${JSON.stringify({ type: 'content_block_delta', index: 0, delta: { type: 'input_json_delta', partial_json: '{"path":"a.txt"}' } })}\n\n`);
        response.write(`event: content_block_start\ndata: ${JSON.stringify({ type: 'content_block_start', index: 1, content_block: { type: 'tool_use', id: 'tu_2', name: 'read_file' } })}\n\n`);
        response.write(`event: content_block_delta\ndata: ${JSON.stringify({ type: 'content_block_delta', index: 1, delta: { type: 'input_json_delta', partial_json: '{"path":"b.txt"}' } })}\n\n`);
        response.end(`event: message_delta\ndata: ${JSON.stringify({ type: 'message_delta', delta: { stop_reason: 'tool_use' } })}\n\n`);
        return;
      }
      secondPayload = payload;
      response.write(`event: content_block_start\ndata: ${JSON.stringify({ type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } })}\n\n`);
      response.write(`event: content_block_delta\ndata: ${JSON.stringify({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Read alpha and beta.' } })}\n\n`);
      response.end(`event: message_delta\ndata: ${JSON.stringify({ type: 'message_delta', delta: { stop_reason: 'end_turn' } })}\n\n`);
    });

    writeConfig(home, {
      default_model: 'claude/test',
      providers: { claude: { type: 'anthropic', base_url: `http://127.0.0.1:${String(port)}`, api_key: 'test-key' } },
      models: { 'claude/test': { provider: 'claude', model: 'claude-test', capabilities: ['tool_use'] } },
    });
    const harness = new AriadneHarness(home);
    cleanups.push(() => harness.close());
    const session = harness.createSession({ workDir: work, model: 'claude/test', permission: 'auto' });

    await session.promptWithSkills('Read both files.');
    expect(calls).toBe(2);
    expect(session.messages().at(-1)?.content).toBe('Read alpha and beta.');
    const assistantMsg = secondPayload?.messages[1];
    expect(assistantMsg?.role).toBe('assistant');
    expect(Array.isArray(assistantMsg?.content)).toBe(true);
    const assistantBlocks = (assistantMsg?.content ?? []) as { type: string; id?: string }[];
    expect(assistantBlocks.filter((block) => block.type === 'tool_use').map((block) => block.id)).toEqual(['tu_1', 'tu_2']);
    const toolResultMsg = secondPayload?.messages[2];
    expect(toolResultMsg?.role).toBe('user');
    expect(secondPayload?.messages).toHaveLength(3);
    const toolResultBlocks = (toolResultMsg?.content ?? []) as { type: string; tool_use_id?: string }[];
    expect(toolResultBlocks.map((block) => block.tool_use_id)).toEqual(['tu_1', 'tu_2']);
  }, 15_000);

  it('serializes OpenAI Responses function_call and function_call_output turns', async () => {
    const home = mkdtempSync(path.join(tmpdir(), 'ariadne-responses-'));
    const work = mkdtempSync(path.join(tmpdir(), 'ariadne-work-'));
    cleanups.push(() => rmSync(home, { recursive: true, force: true }), () => rmSync(work, { recursive: true, force: true }));
    writeFileSync(path.join(work, 'seq.faa'), '>seq1\nMKT\n');

    let calls = 0;
    let secondPayload: { instructions?: string; input?: { type?: string; call_id?: string; output?: string }[] } | undefined;
    const { port } = await startFixtureServer((request, body, response) => {
      if (request.method !== 'POST' || request.url !== '/v1/responses') {
        response.writeHead(404).end();
        return;
      }
      const payload = JSON.parse(body) as typeof secondPayload;
      calls += 1;
      response.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8' });
      if (calls === 1) {
        response.write(`data: ${JSON.stringify({ type: 'response.output_item.added', output_index: 0, item: { id: 'fc_1', type: 'function_call', call_id: 'call_resp_1', name: 'read_file', arguments: '' } })}\n\n`);
        response.write(`data: ${JSON.stringify({ type: 'response.function_call_arguments.delta', item_id: 'fc_1', delta: '{"path":"seq.faa"}' })}\n\n`);
        response.end(`data: ${JSON.stringify({ type: 'response.completed', response: {} })}\n\n`);
        return;
      }
      secondPayload = payload;
      response.write(`data: ${JSON.stringify({ type: 'response.output_text.delta', delta: 'Sequence seq1 loaded.' })}\n\n`);
      response.end(`data: ${JSON.stringify({ type: 'response.completed', response: {} })}\n\n`);
    });

    writeConfig(home, {
      default_model: 'resp/test',
      providers: { resp: { type: 'openai_responses', base_url: `http://127.0.0.1:${String(port)}/v1` } },
      models: { 'resp/test': { provider: 'resp', model: 'gpt-test', capabilities: ['tool_use'] } },
    });
    const harness = new AriadneHarness(home);
    cleanups.push(() => harness.close());
    const session = harness.createSession({ workDir: work, model: 'resp/test', permission: 'auto' });

    await session.promptWithSkills('Inspect seq.faa');
    expect(calls).toBe(2);
    expect(secondPayload?.instructions).toBeTruthy();
    expect(secondPayload?.input?.some((item) => item.type === 'function_call' && item.call_id === 'call_resp_1')).toBe(true);
    expect(secondPayload?.input?.some((item) => item.type === 'function_call_output' && item.call_id === 'call_resp_1' && item.output?.includes('>seq1'))).toBe(true);
    expect(session.messages().at(-1)?.content).toBe('Sequence seq1 loaded.');
  }, 15_000);

  it('cancels an active turn cleanly and allows subsequent turns on the same session', async () => {
    const home = mkdtempSync(path.join(tmpdir(), 'ariadne-cancel-'));
    const work = mkdtempSync(path.join(tmpdir(), 'ariadne-work-'));
    cleanups.push(() => rmSync(home, { recursive: true, force: true }), () => rmSync(work, { recursive: true, force: true }));

    let calls = 0;
    const { port } = await startFixtureServer((request, _body, response) => {
      if (request.method !== 'POST' || request.url !== '/v1/chat/completions') {
        response.writeHead(404).end();
        return;
      }
      calls += 1;
      if (calls === 1) {
        response.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8' });
        response.write(`data: ${JSON.stringify({ choices: [{ delta: { content: 'Partial ' } }] })}\n\n`);
        // Hold stream open until client aborts.
        request.once('close', () => { if (!response.writableEnded) response.end(); });
        return;
      }
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ choices: [{ message: { content: 'Recovered follow-up turn.' }, finish_reason: 'stop' }] }));
    });

    writeConfig(home, {
      default_model: 'fixture/model',
      providers: { fixture: { type: 'openai', base_url: `http://127.0.0.1:${String(port)}/v1` } },
      models: { 'fixture/model': { provider: 'fixture', model: 'model', capabilities: ['tool_use'] } },
    });
    const harness = new AriadneHarness(home);
    cleanups.push(() => harness.close());
    const session = harness.createSession({ workDir: work, model: 'fixture/model', permission: 'auto' });

    const endedReasons: string[] = [];
    session.onEvent((event) => {
      if (event.type === 'assistant.delta' && event.delta === 'Partial ') void session.cancel();
      if (event.type === 'turn.ended') endedReasons.push(event.reason);
    });

    await session.promptWithSkills('Long running turn');
    expect(endedReasons).toEqual(['cancelled']);
    expect(session.isRunning()).toBe(false);

    await session.promptWithSkills('Second turn after cancel');
    expect(endedReasons).toEqual(['cancelled', 'completed']);
    expect(session.messages().at(-1)?.content).toBe('Recovered follow-up turn.');
  }, 15_000);
});
