import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

import { atomicWriteJson } from '../fs-utils';
import {
  CAMPAIGN_STAGES,
  campaignProjectInput,
  type CampaignCandidate,
  type CampaignDecision,
  type CampaignProject,
  type CampaignRecord,
  type CampaignStage,
  type CampaignStageRecord,
} from './types';

const CAMPAIGN_ID = /^campaign_[a-f0-9]{24}$/;
const MAX_RECORD_BYTES = 4_000_000;

export function campaignDirectory(homeDir: string, id: string): string {
  if (!CAMPAIGN_ID.test(id)) throw new Error('Invalid campaign id.');
  return path.join(homeDir, 'campaigns', id);
}

export function campaignRecordPath(homeDir: string, id: string): string {
  return path.join(campaignDirectory(homeDir, id), 'campaign.json');
}

export function campaignArtifactsDir(homeDir: string, id: string): string {
  return path.join(campaignDirectory(homeDir, id), 'artifacts');
}

export function createCampaign(homeDir: string, input: unknown): CampaignRecord {
  const parsed = campaignProjectInput.parse(input);
  const id = `campaign_${randomUUID().replaceAll('-', '').slice(0, 24)}`;
  const now = new Date().toISOString();
  const project: CampaignProject = {
    ...parsed,
    discoveryProfile: {
      program: parsed.pathwayType === 'clustered' ? 'clustered-core-enzyme'
        : parsed.pathwayType === 'non-clustered' ? 'nonclustered-post-modification'
          : parsed.pathwayType === 'cross-kingdom' ? 'cross-kingdom-symbiosis' : 'broad-mining',
      organism: parsed.organism,
      taxonomic_scope: parsed.taxonomicScope,
      compound_class: parsed.compoundClass,
      target_product: parsed.targetProduct,
      enzyme_role: parsed.enzymeRole,
      pathway_type: parsed.pathwayType,
      source_compartments: parsed.sourceCompartments,
      available_inputs: parsed.inputProteins,
      reference_evidence: parsed.sources ?? [],
      validation_endpoint: parsed.validationEndpoint,
    },
    evidencePlan: {
      sequence_semantics: ['HMM retrieval', 'protein language model similarity when available'],
      structure: ['feature-space structure retrieval', 'pocket conservation when available'],
      genomic_context: parsed.pathwayType === 'clustered' ? ['cluster membership when supported'] : [],
      cross_kingdom: parsed.pathwayType === 'cross-kingdom' ? ['host-symbiont provenance', 'expression context'] : [],
      experiments: [parsed.validationEndpoint ?? 'heterologous expression and product confirmation'],
      disconfirming_evidence: ['no candidate above thresholds', 'audit failure', 'no product detection'],
    },
  };
  const record: CampaignRecord = {
    schemaVersion: 1,
    kind: 'ariadne.campaign',
    id,
    title: parsed.name,
    status: 'draft',
    stage: 'intake',
    project,
    stages: CAMPAIGN_STAGES.map((stage) => ({ stage, status: 'pending', artifacts: [] })),
    decisions: [],
    candidates: [],
    events: [{ sequence: 1, at: now, type: 'created', stage: 'intake', detail: 'Campaign created from project intake.' }],
    budget: { maxJobs: parsed.budget.maxJobs, usedJobs: 0, maxWallMinutes: parsed.budget.maxWallMinutes },
    createdAt: now,
    updatedAt: now,
  };
  saveCampaign(homeDir, record);
  return record;
}

export function loadCampaign(homeDir: string, id: string): CampaignRecord | undefined {
  const file = campaignRecordPath(homeDir, id);
  if (!existsSync(file)) return undefined;
  const stat = readFileSync(file);
  if (stat.length > MAX_RECORD_BYTES) throw new Error('Campaign record exceeds the size limit.');
  return JSON.parse(stat.toString('utf8')) as CampaignRecord;
}

export function listCampaigns(homeDir: string): CampaignRecord[] {
  const root = path.join(homeDir, 'campaigns');
  if (!existsSync(root)) return [];
  return readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && CAMPAIGN_ID.test(entry.name))
    .map((entry) => loadCampaign(homeDir, entry.name))
    .filter((record): record is CampaignRecord => record !== undefined)
    .toSorted((left, right) => right.updatedAt.localeCompare(left.updatedAt));
}

export function saveCampaign(homeDir: string, record: CampaignRecord): CampaignRecord {
  mkdirSync(campaignArtifactsDir(homeDir, record.id), { recursive: true, mode: 0o700 });
  const saved = { ...record, updatedAt: new Date().toISOString() };
  atomicWriteJson(campaignRecordPath(homeDir, record.id), saved);
  return saved;
}

export function updateCampaignStage(
  homeDir: string,
  record: CampaignRecord,
  stage: CampaignStage,
  update: Partial<CampaignStageRecord>,
): CampaignRecord {
  const stages = record.stages.map((entry) => entry.stage === stage ? { ...entry, ...update } : entry);
  return saveCampaign(homeDir, { ...record, stage, stages });
}

export function addCampaignDecision(
  homeDir: string,
  record: CampaignRecord,
  decision: Omit<CampaignDecision, 'id' | 'at'>,
): CampaignRecord {
  return saveCampaign(homeDir, {
    ...record,
    decisions: [...record.decisions, { ...decision, id: randomUUID(), at: new Date().toISOString() }],
  });
}

export function setCampaignCandidates(homeDir: string, record: CampaignRecord, candidates: readonly CampaignCandidate[]): CampaignRecord {
  return saveCampaign(homeDir, { ...record, candidates });
}

export function campaignEvent(record: CampaignRecord, type: string, stage: CampaignStage, detail: string) {
  return { sequence: (record.events?.at(-1)?.sequence ?? 0) + 1, at: new Date().toISOString(), type, stage, detail };
}

export function fingerprintFile(file: string): string {
  return createHash('sha256').update(readFileSync(file)).digest('hex');
}
