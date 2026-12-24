import { z } from 'zod';

export const CAMPAIGN_STAGES = [
  'intake', 'literature', 'hypothesis', 'pathway', 'discovery',
  'filtering', 'nomination', 'audit', 'experiment', 'report',
] as const;
export type CampaignStage = (typeof CAMPAIGN_STAGES)[number];
export type CampaignStatus = 'draft' | 'running' | 'waiting' | 'completed' | 'failed' | 'cancelled';
export type CampaignStageStatus = 'pending' | 'running' | 'completed' | 'failed' | 'waiting' | 'skipped';

export const campaignProjectInput = z.strictObject({
  name: z.string().trim().min(1).max(200),
  organism: z.string().trim().min(1).max(500),
  taxonomicScope: z.string().trim().max(1_000).optional(),
  compoundClass: z.string().trim().min(1).max(500),
  targetProduct: z.string().trim().max(500).optional(),
  enzymeRole: z.string().trim().min(1).max(500),
  pathwayType: z.enum(['clustered', 'non-clustered', 'cross-kingdom', 'unknown']),
  sourceCompartments: z.array(z.string().trim().min(1).max(100)).min(1).max(12),
  inputProteins: z.array(z.string().trim().min(1).max(8_192)).min(1).max(64),
  queryHmm: z.string().trim().min(1).max(8_192),
  referenceDir: z.string().trim().min(1).max(8_192),
  sources: z.array(z.strictObject({
    title: z.string().trim().min(1).max(1_000),
    doi: z.string().trim().max(300).optional(),
    note: z.string().trim().max(4_000).optional(),
  })).max(100).optional(),
  validationEndpoint: z.string().trim().max(1_000).optional(),
  autoApprove: z.boolean().optional(),
  allowEsmWaiver: z.boolean().optional(),
  synthesisMode: z.enum(['auto', 'deterministic']).optional(),
  budget: z.strictObject({
    maxJobs: z.number().int().min(1).max(16),
    maxWallMinutes: z.number().int().min(1).max(1_440),
  }),
});

export type CampaignProjectInput = z.infer<typeof campaignProjectInput>;

export interface CampaignProject extends CampaignProjectInput {
  readonly discoveryProfile: Record<string, unknown>;
  readonly evidencePlan: Record<string, unknown>;
}

export interface CampaignArtifact {
  readonly label: string;
  readonly path: string;
  readonly sha256: string;
}

export interface CampaignStageRecord {
  readonly stage: CampaignStage;
  readonly status: CampaignStageStatus;
  readonly startedAt?: string;
  readonly finishedAt?: string;
  readonly summary?: string;
  readonly artifacts: readonly CampaignArtifact[];
  readonly error?: string;
}

export interface CampaignDecision {
  readonly id: string;
  readonly at: string;
  readonly stage: CampaignStage;
  readonly kind: 'automatic' | 'human' | 'system';
  readonly summary: string;
  readonly rationale: string;
  readonly evidence: readonly string[];
}

export interface CampaignCandidate {
  readonly rank: number;
  readonly sequenceId: string;
  readonly score?: number;
  readonly classification?: string;
  readonly evidence: readonly string[];
  readonly limitations: readonly string[];
}

export interface CampaignReportRefs {
  readonly jsonPath: string;
  readonly markdownPath: string;
}

export interface CampaignEvent {
  readonly sequence: number;
  readonly at: string;
  readonly type: string;
  readonly stage: CampaignStage;
  readonly detail: string;
}

export interface CampaignRecord {
  readonly schemaVersion: 1;
  readonly kind: 'ariadne.campaign';
  readonly id: string;
  readonly title: string;
  readonly status: CampaignStatus;
  readonly stage: CampaignStage;
  readonly project: CampaignProject;
  readonly stages: readonly CampaignStageRecord[];
  readonly decisions: readonly CampaignDecision[];
  readonly candidates: readonly CampaignCandidate[];
  readonly events: readonly CampaignEvent[];
  readonly budget: {
    readonly maxJobs: number;
    readonly usedJobs: number;
    readonly maxWallMinutes: number;
    readonly startedAt?: string;
  };
  readonly researchTaskId?: string;
  readonly report?: CampaignReportRefs;
  readonly pauseRequested?: boolean;
  readonly error?: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}
