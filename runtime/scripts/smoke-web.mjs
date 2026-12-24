#!/usr/bin/env node

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cliPath = path.join(packageRoot, 'dist', 'cli.mjs');
const temporaryRoot = await mkdtemp(path.join(os.tmpdir(), 'ariadne-native-web-'));
const homeDir = path.join(temporaryRoot, 'home');
const workDir = path.join(temporaryRoot, 'work');
await Promise.all([mkdir(homeDir, { recursive: true }), mkdir(workDir, { recursive: true })]);

const fixture = createServer(async (request, response) => {
  if (request.method !== 'POST' || request.url !== '/v1/chat/completions') {
    response.writeHead(404).end();
    return;
  }
  for await (const _chunk of request) { /* Drain the request. */ }
  response.writeHead(200, { 'content-type': 'application/json' });
  response.end(JSON.stringify({ choices: [{ message: { content: 'Native runtime fixture response.' }, finish_reason: 'stop' }] }));
});
await new Promise((resolve) => fixture.listen(0, '127.0.0.1', resolve));
const fixtureAddress = fixture.address();
if (fixtureAddress === null || typeof fixtureAddress === 'string') throw new Error('fixture provider did not bind');
await writeFile(path.join(homeDir, 'config.toml'), `default_model = "fixture/model"\n\n[providers.fixture]\ntype = "openai"\nbase_url = "http://127.0.0.1:${String(fixtureAddress.port)}/v1"\n\n[models."fixture/model"]\nprovider = "fixture"\nmodel = "model"\ncapabilities = ["tool_use"]\n`);
await writeFile(path.join(workDir, 'request.json'), JSON.stringify({
  target_class: 'fixture TPS', input_proteins: ['proteins.faa'], query_hmm: 'query.hmm', reference_dir: 'references',
}));

const env = {
  ...process.env,
  ARIADNE_HOME: homeDir,
  ARIADNE_WORKDIR: workDir,
  ARIADNE_JOBS_DIR: path.join(temporaryRoot, 'jobs'),
  ARIADNE_WEB_ASSETS_DIR: path.join(packageRoot, 'web'),
};
const child = spawn(process.execPath, [cliPath, 'web', '--no-open', '--host', '127.0.0.1', '--port', '0', '--home', homeDir], {
  cwd: workDir, env, stdio: ['ignore', 'pipe', 'pipe'],
});
let output = '';
child.stdout.on('data', (chunk) => { output += chunk.toString(); });
child.stderr.on('data', (chunk) => { output += chunk.toString(); });
let origin;
let token;
try {
  const deadline = Date.now() + 30_000;
  let local;
  while (Date.now() < deadline) {
    const match = /Local:\s+(http:\/\/\S+)/.exec(output);
    if (match) { local = new URL(match[1]); break; }
    if (child.exitCode !== null) throw new Error(`web server exited before readiness: ${output.slice(-4_000)}`);
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  if (local === undefined) throw new Error('web server did not become ready');
  origin = local.origin;
  token = decodeURIComponent(local.hash.slice('#token='.length));
  assert.ok(token);

  const index = await fetch(`${origin}/`);
  assert.equal(index.status, 200);
  assert.match(await index.text(), /<title>AriadneBuddy<\/title>/);
  assert.equal((await fetch(`${origin}/programs.html`)).status, 200);
  assert.equal((await fetch(`${origin}/campaigns.html`)).status, 200);
  assert.equal((await fetch(`${origin}/capabilities.html`)).status, 200);
  assert.equal((await fetch(`${origin}/research/session`)).status, 200);
  assert.equal((await fetch(`${origin}/api/v1/sessions`)).status, 401);

  const headers = { authorization: `Bearer ${token}` };
  const request = async (route, init = {}) => {
    const reqHeaders = init.body === undefined
      ? { ...headers, ...init.headers }
      : { ...headers, 'content-type': 'application/json', ...init.headers };
    const response = await fetch(`${origin}${route}`, { ...init, headers: reqHeaders });
    const payload = await response.json().catch(() => null);
    assert.equal(response.status, 200, JSON.stringify(payload));
    return payload;
  };

  const meta = await request('/api/v1/meta');
  assert.equal(meta.defaultModel, 'fixture/model');
  assert.ok(meta.models.some((entry) => entry.alias === 'fixture/model'));

  const catalog = await request('/api/v1/plugins/marketplace');
  assert.ok(catalog.entries.some((entry) => entry.id === 'ariadne-eukaryotic-discovery'));
  const contents = await request('/api/v1/plugins/ariadne-eukaryotic-discovery/contents');
  assert.deepEqual(contents.skills.map((skill) => skill.name), ['eukaryotic-discovery-strategist']);
  const installed = await request('/api/v1/plugins', {
    method: 'POST', body: JSON.stringify({ source: path.join(packageRoot, 'plugins', 'eukaryotic-discovery') }),
  });
  assert.equal(installed.id, 'ariadne-eukaryotic-discovery');
  assert.equal(installed.enabled, true);
  const disabled = await request('/api/v1/plugins/ariadne-eukaryotic-discovery/disable', { method: 'POST', body: '{}' });
  assert.equal(disabled.enabled, false);
  const enabled = await request('/api/v1/plugins/ariadne-eukaryotic-discovery/enable', { method: 'POST', body: '{}' });
  assert.equal(enabled.enabled, true);

  const campaign = await request('/api/v1/campaigns', {
    method: 'POST',
    body: JSON.stringify({
      project: {
        name: 'Web campaign fixture', organism: 'coral', compoundClass: 'diterpenes', enzymeRole: 'TPS',
        pathwayType: 'clustered', sourceCompartments: ['host'], inputProteins: ['proteins.faa'],
        queryHmm: 'query.hmm', referenceDir: 'references', autoApprove: true,
        budget: { maxJobs: 2, maxWallMinutes: 5 },
      },
      start: false,
    }),
  });
  assert.equal(campaign.status, 'draft');
  assert.equal(campaign.stage, 'intake');
  const campaignDetail = await request(`/api/v1/campaigns/${campaign.id}`);
  assert.equal(campaignDetail.title, 'Web campaign fixture');
  assert.equal(campaignDetail.openGate, null);
  await request(`/api/v1/campaigns/${campaign.id}/cancel`, { method: 'POST', body: JSON.stringify({ reason: 'Clean up Web campaign fixture' }) });

  const session = await request('/api/v1/sessions', { method: 'POST', body: '{}' });
  const renamed = await request(`/api/v1/sessions/${session.id}`, {
    method: 'PATCH', body: JSON.stringify({ title: 'Renamed fixture session' }),
  });
  assert.equal(renamed.title, 'Renamed fixture session');
  const sessions = await request('/api/v1/sessions');
  assert.ok(sessions.some((entry) => entry.id === session.id && entry.title === 'Renamed fixture session'));
  const stream = await fetch(`${origin}/api/v1/sessions/${session.id}/messages`, {
    method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify({ prompt: 'Reply with the fixture response.' }),
  });
  assert.equal(stream.status, 200);
  const text = await stream.text();
  assert.match(text, /Native runtime fixture response\./);
  await request(`/api/v1/sessions/${session.id}`, { method: 'DELETE' });
  const afterDelete = await request('/api/v1/sessions');
  assert.equal(afterDelete.some((entry) => entry.id === session.id), false);

  const created = await request('/api/v1/ariadne/research', {
    method: 'POST', body: JSON.stringify({ requestId: 'native-web-smoke', objective: 'Verify native Desk task creation', requestFile: 'request.json', maxJobs: 1 }),
  });
  assert.equal(created.stage, 'readiness');
  await request(`/api/v1/ariadne/research/${created.id}/cancel`, {
    method: 'POST', body: JSON.stringify({ expectedVersion: created.version, reason: 'Clean up native Web fixture' }),
  });
  process.stdout.write('Native Web smoke: assets, auth, programs, plugins, Chat streaming, and Research Desk verified\n');
} finally {
  child.kill('SIGTERM');
  await new Promise((resolve) => fixture.close(resolve));
  await rm(temporaryRoot, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}
