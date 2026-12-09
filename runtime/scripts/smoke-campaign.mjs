#!/usr/bin/env node

import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { CampaignRunner } from '../src/campaigns/runner.ts';
import { loadCampaign } from '../src/campaigns/store.ts';

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const root = mkdtempSync(path.join(tmpdir(), 'ariadne-campaign-smoke-'));
const home = path.join(root, 'home');
const work = path.join(root, 'work');
mkdirSync(home, { recursive: true });
mkdirSync(path.join(work, 'references'), { recursive: true });
writeFileSync(path.join(work, 'proteins.faa'), '>candidate_1\nMKV\n>candidate_2\nMKVL\n');
writeFileSync(path.join(work, 'query.hmm'), 'HMMER3/f [campaign-smoke]\n');
writeFileSync(path.join(work, 'references', 'coral.afa'), '>coral_1\nMKV\n');
const backend = path.join(packageRoot, 'scripts', 'fixtures', 'campaign-backend.mjs');
const ctx = {
  homeDir: home,
  jobsRoot: path.join(root, 'jobs'),
  env: { ARIADNE_HOME: home, ARIADNE_WORKDIR: work, ARIADNE_COMMAND: JSON.stringify([process.execPath, backend]) },
};

try {
  const runner = new CampaignRunner(ctx, home);
  const campaign = runner.create({
    name: 'Coral CeeSs campaign smoke',
    organism: 'Antillogorgia elisabethae',
    compoundClass: 'cembrene-class diterpenes',
    targetProduct: 'cembrene A',
    enzymeRole: 'terpene synthase',
    pathwayType: 'clustered',
    sourceCompartments: ['host'],
    inputProteins: ['proteins.faa'],
    queryHmm: 'query.hmm',
    referenceDir: 'references',
    sources: [{ title: 'Wang et al. 2026', doi: '10.1021/acs.jnatprod.6c00686' }],
    validationEndpoint: 'heterologous expression and product confirmation',
    autoApprove: true,
    allowEsmWaiver: true,
    budget: { maxJobs: 6, maxWallMinutes: 10 },
  });
  runner.start(campaign.id);
  let current = loadCampaign(home, campaign.id);
  const deadline = Date.now() + 30_000;
  while (current?.status === 'running' && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 100));
    current = loadCampaign(home, campaign.id);
  }
  assert.equal(current?.status, 'completed', current?.error);
  assert.equal(current?.candidates.length, 2);
  assert.ok(current?.report?.markdownPath);
  const markdown = readFileSync(current.report.markdownPath, 'utf8');
  assert.match(markdown, /Input fingerprints/);
  assert.match(markdown, /Methods draft/);
  assert.match(markdown, /candidate_1/);
  process.stdout.write(`Campaign smoke: ${current.id} completed with ${String(current.candidates.length)} candidates and a run report.\n`);
} finally {
  rmSync(root, { recursive: true, force: true });
}
