import { createServer } from 'node:http';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { writeConfig } from '../src/config';
import { CampaignRunner } from '../src/campaigns/runner';
import { loadCampaign, saveCampaign } from '../src/campaigns/store';
import type { CampaignRecord } from '../src/campaigns/types';

const FIXTURE = `
import fs from "node:fs";
import path from "node:path";
const args = process.argv.slice(2);
const command = args[0];
const value = (flag) => args[args.indexOf(flag) + 1];
const writeJson = (file, payload) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(payload, null, 2)); };
if (command === "health") console.log(JSON.stringify({ ok: true, ready_for_pipeline: true }));
else if (command === "identity") console.log(JSON.stringify({ adapter_version: "campaign-fixture", backend_revision: "fixture", python: "3.13", engines: { hmm: { available: true }, semantic: { available: false }, feature_space: { available: true } }, defaults: { top_k: 10 } }));
else if (args.includes("--version")) console.log("campaign-fixture 1.0.0");
else if (command === "discover") {
  const dir = value("--stage-dir"); fs.mkdirSync(dir, { recursive: true });
  const proteins = path.join(dir, "candidates.faa"); fs.writeFileSync(proteins, ">candidate_1\\nMKV\\n>candidate_2\\nMKVL\\n");
  writeJson(value("--output"), { ok: true, stage: "discovery", artifacts: { proteins }, summary: { candidate_count: 2, hit_rows: 2, thresholds: { min_score: 0, max_evalue: 0.001 } } });
} else if (command === "filter") {
  const dir = value("--stage-dir"); fs.mkdirSync(dir, { recursive: true });
  const filtered = path.join(dir, "filtered.faa"); fs.writeFileSync(filtered, ">candidate_1\\nMKV\\n>candidate_2\\nMKVL\\n");
  writeJson(value("--output"), { ok: true, stage: "filtering", artifacts: { filtered_fasta: filtered }, summary: { input_count: 2, kept: 2, removed: 0, thresholds: { min_coverage: 10, min_length: 300 } } });
} else if (command === "nominate") {
  const dir = value("--stage-dir"); fs.mkdirSync(dir, { recursive: true });
  writeJson(value("--output"), { ok: true, kind: "ariadne.nomination-report", schema_version: 1, esm_used: false, target_class: "TPS", thresholds: { min_score: 0, max_evalue: 0.001, min_length: 300, ceess_threshold: 0.9, top_k: 10 }, candidates: [
    { sequence_id: "candidate_1", hmm_score: 210.5, hmm_evalue: 1e-40, length: 320, predicted_source: "coral", confidence: 0.92, is_coral_like: "yes", nearest_reference: "coral_1", nearest_distance: 0.4 },
    { sequence_id: "candidate_2", hmm_score: 180.0, hmm_evalue: 1e-30, length: 310, predicted_source: "coral", confidence: 0.88, is_coral_like: "yes", nearest_reference: "coral_2", nearest_distance: 0.5 }
  ], summary: { evaluated: 2, nominated: 2, coral_like: 2, esm_used: false }, artifacts: { classification: path.join(dir, "classification.tsv") } });
} else if (command === "audit-nomination") {
  writeJson(value("--output"), { ok: true, kind: "ariadne.nomination-audit", schema_version: 1, status: "pass", report: value("--nomination-file"), summary: { candidates: 2, claims: 2, critical_issues: 0, warnings: 0 }, issues: [], claim_ledger: [{ candidate_id: "candidate_1", claims: [] }, { candidate_id: "candidate_2", claims: [] }] });
} else process.exit(2);
`;

function createWorkspaceFixture() {
  const root = mkdtempSync(path.join(tmpdir(), 'ariadne-campaign-'));
  const home = path.join(root, 'home');
  const work = path.join(root, 'work');
  mkdirSync(home, { recursive: true });
  mkdirSync(path.join(work, 'references'), { recursive: true });
  writeFileSync(path.join(work, 'proteins.faa'), '>candidate_1\nMKV\n');
  writeFileSync(path.join(work, 'query.hmm'), 'HMMER3/f [fixture]\n');
  writeFileSync(path.join(work, 'references', 'coral.afa'), '>coral_1\nMKV\n');
  const backend = path.join(root, 'backend.mjs');
  writeFileSync(backend, FIXTURE);
  const ctx = {
    homeDir: home,
    jobsRoot: path.join(root, 'jobs'),
    env: { ARIADNE_HOME: home, ARIADNE_WORKDIR: work, ARIADNE_COMMAND: JSON.stringify([process.execPath, backend]) },
  };
  return { root, home, work, ctx };
}

async function waitForCampaign(home: string, id: string, timeoutMs = 30_000): Promise<CampaignRecord | undefined> {
  let current = loadCampaign(home, id);
  const deadline = Date.now() + timeoutMs;
  while (current?.status === 'running' && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 100));
    current = loadCampaign(home, id);
  }
  return current;
}

describe('Campaign Runner', () => {
  it('runs an autonomous CeeSs campaign to a deduplicated completed report', async () => {
    const { root, home, ctx } = createWorkspaceFixture();
    try {
      const runner = new CampaignRunner(ctx, home);
      const campaign = runner.create({
        name: 'Coral CeeSs fixture', organism: 'Antillogorgia elisabethae', compoundClass: 'cembrene-class diterpenes',
        targetProduct: 'cembrene A', enzymeRole: 'terpene synthase', pathwayType: 'clustered', sourceCompartments: ['host'],
        inputProteins: ['proteins.faa'], queryHmm: 'query.hmm', referenceDir: 'references',
        sources: [{ title: 'Fixture source' }], validationEndpoint: 'heterologous expression and product confirmation',
        autoApprove: true, allowEsmWaiver: true, budget: { maxJobs: 6, maxWallMinutes: 10 },
      });
      runner.start(campaign.id);
      const current = await waitForCampaign(home, campaign.id);
      expect(current?.status, current?.error).toBe('completed');
      expect(current?.candidates).toHaveLength(2);
      expect(current?.report?.markdownPath).toBeDefined();
      expect(readFileSync(current!.report!.markdownPath, 'utf8')).toContain('Campaign report');
      expect(current?.stages.find((stage) => stage.stage === 'experiment')?.status).toBe('completed');

      // Verify report status is 'completed' and input fingerprints are hashed (not rejected).
      const reportJson = JSON.parse(readFileSync(current!.report!.jsonPath, 'utf8')) as {
        status: string;
        inputFingerprints: { status: string }[];
        artifacts: { path: string; sha256: string }[];
      };
      expect(reportJson.status).toBe('completed');
      expect(reportJson.inputFingerprints.every((entry) => entry.status === 'hashed')).toBe(true);

      // Verify artifacts and events have zero duplicates across polling cycles.
      const artifactKeys = reportJson.artifacts.map((entry) => `${entry.path}\0${entry.sha256}`);
      expect(new Set(artifactKeys).size).toBe(artifactKeys.length);
      const eventKeys = (current?.events ?? []).map((entry) => `${entry.at}\0${entry.type}\0${entry.detail}`);
      expect(new Set(eventKeys).size).toBe(eventKeys.length);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 40_000);

  it('pauses on manual gates and completes after researcher gate approvals', async () => {
    const { root, home, ctx } = createWorkspaceFixture();
    try {
      const runner = new CampaignRunner(ctx, home);
      const campaign = runner.create({
        name: 'Gated campaign fixture', organism: 'Antillogorgia elisabethae', compoundClass: 'cembrene-class diterpenes',
        enzymeRole: 'terpene synthase', pathwayType: 'clustered', sourceCompartments: ['host'],
        inputProteins: ['proteins.faa'], queryHmm: 'query.hmm', referenceDir: 'references',
        autoApprove: false, allowEsmWaiver: false, synthesisMode: 'deterministic',
        budget: { maxJobs: 6, maxWallMinutes: 10 },
      });
      runner.start(campaign.id);
      let current = await waitForCampaign(home, campaign.id);
      expect(current?.status).toBe('waiting');
      expect(runner.openGate(current!)?.kind).toBe('stage_review');

      await runner.respondGate(campaign.id, { action: 'approve', reason: 'Hypothesis approved.' });
      current = await waitForCampaign(home, campaign.id);
      expect(current?.status).toBe('waiting');
      expect(runner.openGate(current!)?.kind).toBe('esm_unavailable');

      await runner.respondGate(campaign.id, { action: 'proceed_without_esm', reason: 'Proceed without ESM2.' });
      current = await waitForCampaign(home, campaign.id);
      expect(current?.status).toBe('waiting');
      expect(runner.openGate(current!)?.kind).toBe('nomination_review');

      await runner.respondGate(campaign.id, { action: 'approve', reason: 'Shortlist approved.' });
      current = await waitForCampaign(home, campaign.id);
      expect(current?.status, current?.error).toBe('completed');
      expect(current?.decisions.filter((decision) => decision.kind === 'human')).toHaveLength(3);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 40_000);

  it('recovers interrupted running campaigns on startup', () => {
    const { root, home, ctx } = createWorkspaceFixture();
    try {
      const runner = new CampaignRunner(ctx, home);
      const campaign = runner.create({
        name: 'Interrupted run', organism: 'coral', compoundClass: 'diterpenes', enzymeRole: 'TPS',
        pathwayType: 'clustered', sourceCompartments: ['host'], inputProteins: ['proteins.faa'],
        queryHmm: 'query.hmm', referenceDir: 'references', budget: { maxJobs: 4, maxWallMinutes: 10 },
      });
      saveCampaign(home, { ...campaign, status: 'running' });

      const freshRunner = new CampaignRunner(ctx, home);
      const recovered = freshRunner.recover();
      expect(recovered).toHaveLength(1);
      expect(recovered[0]?.status).toBe('waiting');
      expect(recovered[0]?.events.some((event) => event.type === 'recovered')).toBe(true);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('supports model-assisted stage synthesis and falls back cleanly on ungrounded output', async () => {
    const { root, home, ctx } = createWorkspaceFixture();
    const server = createServer(async (request, response) => {
      if (request.method !== 'POST' || request.url !== '/v1/chat/completions') {
        response.writeHead(404).end();
        return;
      }
      let body = '';
      for await (const chunk of request) body += chunk.toString();
      const payload = JSON.parse(body) as { messages: { role: string; content: string }[] };
      const prompt = payload.messages.at(-1)?.content ?? '';
      let content = '{}';
      if (prompt.includes('"literature"')) {
        content = JSON.stringify({
          sources: [{ title: 'Model-grounded source', note: 'From intake' }],
          findings: ['Model finding: gorgonian coral diterpene synthases show divergent motifs.'],
          gaps: ['Experimental cyclase product profile remains unverified.'],
        });
      } else if (prompt.includes('"hypothesis"')) {
        content = JSON.stringify({
          hypotheses: [{ id: 'H1', statement: 'Model hypothesis for coral CeeSs', rationale: 'HMM + fold', prediction: 'Top candidates match coral terpene synthases', literature_refs: ['Model-grounded source'] }],
        });
      } else if (prompt.includes('"pathway"')) {
        content = JSON.stringify({
          product: 'cembrene A',
          steps: [{ order: 1, transformation: 'GGPP cyclization to cembrene A', enzyme_class: 'terpene synthase', evidence: 'Model pathway synthesis' }],
          enzyme_slots: ['terpene synthase'],
        });
      } else if (prompt.includes('"experiment"')) {
        // Deliberately hallucinate an unknown candidate_id to verify grounding rejection + fallback.
        content = JSON.stringify({
          designs: [{ candidate_id: 'hallucinated_seq_999', system: 'E. coli', construct: 'pET', assay: 'GC-MS', controls: ['empty vector'], decision_criteria: 'peak' }],
        });
      }
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ choices: [{ message: { content }, finish_reason: 'stop' }] }));
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    if (address === null || typeof address === 'string') throw new Error('model fixture failed to bind');

    try {
      writeConfig(home, {
        default_model: 'fixture/model',
        providers: { fixture: { type: 'openai', base_url: `http://127.0.0.1:${String(address.port)}/v1` } },
        models: { 'fixture/model': { provider: 'fixture', model: 'model' } },
      });
      const runner = new CampaignRunner(ctx, home);
      const campaign = runner.create({
        name: 'Model-assisted campaign', organism: 'Antillogorgia elisabethae', compoundClass: 'cembrene-class diterpenes',
        targetProduct: 'cembrene A', enzymeRole: 'terpene synthase', pathwayType: 'clustered', sourceCompartments: ['host'],
        inputProteins: ['proteins.faa'], queryHmm: 'query.hmm', referenceDir: 'references',
        autoApprove: true, allowEsmWaiver: true, synthesisMode: 'auto', budget: { maxJobs: 6, maxWallMinutes: 10 },
      });
      runner.start(campaign.id);
      const current = await waitForCampaign(home, campaign.id);
      expect(current?.status, current?.error).toBe('completed');
      expect(current?.decisions.some((decision) => decision.stage === 'literature' && decision.summary.includes('configured model'))).toBe(true);
      expect(current?.decisions.some((decision) => decision.stage === 'experiment' && decision.summary.includes('Fell back'))).toBe(true);
      const reportJson = JSON.parse(readFileSync(current!.report!.jsonPath, 'utf8')) as { experimentDesigns: { candidate_id: string }[] };
      expect(reportJson.experimentDesigns.map((design) => design.candidate_id)).toEqual(['candidate_1', 'candidate_2']);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      rmSync(root, { recursive: true, force: true });
    }
  }, 40_000);
});
