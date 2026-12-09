import { createServer } from 'node:http';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import { readConfig, writeConfig } from '../src/config';
import { AriadneHarness } from '../src/harness';

const cleanups: (() => void)[] = [];
afterEach(() => { for (const cleanup of cleanups.splice(0)) cleanup(); });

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

  it('runs a tool-call turn and persists the session', async () => {
    const home = mkdtempSync(path.join(tmpdir(), 'ariadne-native-'));
    const work = mkdtempSync(path.join(tmpdir(), 'ariadne-work-'));
    cleanups.push(() => rmSync(home, { recursive: true, force: true }), () => rmSync(work, { recursive: true, force: true }));
    mkdirSync(path.join(home, 'skills'), { recursive: true });
    writeFileSync(path.join(work, 'evidence.txt'), 'verified fixture evidence\n');
    let calls = 0;
    let secondPayload: { messages: { role: string; content: string }[] } | undefined;
    const server = createServer(async (request, response) => {
      if (request.method !== 'POST' || request.url !== '/v1/chat/completions') {
        response.writeHead(404).end();
        return;
      }
      let body = '';
      for await (const chunk of request) body += chunk.toString();
      const payload = JSON.parse(body) as { messages: { role: string; content: string }[] };
      calls += 1;
      response.writeHead(200, { 'content-type': 'application/json' });
      if (calls === 1) {
        response.end(JSON.stringify({
          choices: [{ message: { content: '', tool_calls: [{ id: 'call_1', type: 'function', function: { name: 'read_file', arguments: JSON.stringify({ path: 'evidence.txt' }) } }] }, finish_reason: 'tool_calls' }],
        }));
        return;
      }
      secondPayload = payload;
      response.end(JSON.stringify({ choices: [{ message: { content: 'The fixture evidence was read.' }, finish_reason: 'stop' }] }));
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    cleanups.push(() => new Promise<void>((resolve) => server.close(() => resolve())));
    const address = server.address();
    if (address === null || typeof address === 'string') throw new Error('fixture server did not bind');
    writeConfig(home, {
      default_model: 'fixture/model',
      providers: { fixture: { type: 'openai', base_url: `http://127.0.0.1:${String(address.port)}/v1` } },
      models: { 'fixture/model': { provider: 'fixture', model: 'model', capabilities: ['tool_use'] } },
    });
    const harness = new AriadneHarness(home);
    cleanups.push(() => harness.close());
    const session = harness.createSession({ workDir: work, model: 'fixture/model', permission: 'auto' });
    await session.promptWithSkills('Read the evidence file.');
    expect(calls).toBe(2);
    expect(secondPayload?.messages.some((entry) => entry.role === 'tool' && entry.content.includes('verified fixture evidence'))).toBe(true);
    expect(session.messages().at(-1)?.content).toBe('The fixture evidence was read.');
    const stored = JSON.parse(readFileSync(path.join(home, 'sessions', `${session.id}.json`), 'utf8')) as { messages: unknown[] };
    expect(stored.messages.length).toBeGreaterThanOrEqual(4);
  }, 15_000);
});
