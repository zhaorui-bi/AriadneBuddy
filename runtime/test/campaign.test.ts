import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { CampaignRunner } from '../src/campaigns/runner';
import { loadCampaign } from '../src/campaigns/store';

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

describe('Campaign Runner', () => {
  it('runs an autonomous CeeSs campaign to a report', async () => {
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
      let current = loadCampaign(home, campaign.id);
      const deadline = Date.now() + 30_000;
      while (current?.status === 'running' && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 100));
        current = loadCampaign(home, campaign.id);
      }
      expect(current?.status, current?.error).toBe('completed');
      expect(current?.candidates).toHaveLength(2);
      expect(current?.report?.markdownPath).toBeDefined();
      expect(readFileSync(current!.report!.markdownPath, 'utf8')).toContain('Campaign report');
      expect(current?.stages.find((stage) => stage.stage === 'experiment')?.status).toBe('completed');
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 40_000);
});
