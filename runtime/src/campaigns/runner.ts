import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import {
  advanceResearchTask,
  cancelResearchTask,
  createResearchTask,
  getResearchDeskTask,
  getResearchTask,
  readResearchDeskArtifact,
  respondResearchTask,
  type ResearchContext,
  type ResearchTask,
} from '../ariadne/research';
import {
  addCampaignDecision,
  campaignArtifactsDir,
  createCampaign,
  campaignDirectory,
  fingerprintFile,
  loadCampaign,
  saveCampaign,
  setCampaignCandidates,
} from './store';
import { generateCampaignReport } from './report';
import {
  CAMPAIGN_STAGES,
  type CampaignCandidate,
  type CampaignRecord,
  type CampaignStage,
  type CampaignStageRecord,
} from './types';

const STAGE_DELAY_MS = 750;
const MAX_NO_PROGRESS = 4;

export class CampaignRunner {
  readonly #ctx: ResearchContext;
  readonly #homeDir: string;
  readonly #active = new Set<string>();

  constructor(ctx: ResearchContext, homeDir: string) {
    this.#ctx = ctx;
    this.#homeDir = homeDir;
  }

  create(input: unknown): CampaignRecord {
    return createCampaign(this.#homeDir, input);
  }

  start(id: string): CampaignRecord {
    const record = loadCampaign(this.#homeDir, id);
    if (record === undefined) throw new Error(`Unknown campaign: ${id}`);
    if (this.#active.has(id)) return record;
    if (['completed', 'cancelled'].includes(record.status)) return record;
    const startedAt = record.budget.startedAt ?? new Date().toISOString();
    const running = saveCampaign(this.#homeDir, {
      ...record,
      status: 'running',
      pauseRequested: false,
      error: undefined,
      budget: { ...record.budget, startedAt },
    });
    this.#active.add(id);
    void this.#run(id).finally(() => this.#active.delete(id));
    return running;
  }

  pause(id: string): CampaignRecord {
    const record = loadCampaign(this.#homeDir, id);
    if (record === undefined) throw new Error(`Unknown campaign: ${id}`);
    return saveCampaign(this.#homeDir, { ...record, status: 'waiting', pauseRequested: true });
  }

  async cancel(id: string, reason: string): Promise<CampaignRecord> {
    const record = loadCampaign(this.#homeDir, id);
    if (record === undefined) throw new Error(`Unknown campaign: ${id}`);
    if (record.researchTaskId !== undefined) {
      const task = getResearchTask(this.#ctx, record.researchTaskId);
      if (task !== undefined && task.status !== 'cancelled' && task.status !== 'ready') {
        await cancelResearchTask(this.#ctx, { taskId: task.id, expectedVersion: task.version, reason });
      }
    }
    return saveCampaign(this.#homeDir, { ...record, status: 'cancelled', pauseRequested: false, error: reason });
  }

  async #run(id: string): Promise<void> {
    let record = loadCampaign(this.#homeDir, id);
    if (record === undefined) return;
    let noProgress = 0;
    try {
      if (record.researchTaskId === undefined) record = await this.#createResearchTask(record);
      while (true) {
        record = this.#reload(record);
        if (record.status === 'cancelled') return;
        if (record.pauseRequested === true) {
          record = saveCampaign(this.#homeDir, { ...record, status: 'waiting' });
          return;
        }
        if (this.#wallBudgetExceeded(record)) {
          record = this.#wait(record, 'Wall-clock budget exhausted. Resume after reviewing the campaign.');
          return;
        }
        const task = getResearchTask(this.#ctx, record.researchTaskId!);
        if (task === undefined) throw new Error('The campaign research task is missing.');
        record = this.#syncResearch(record, task);
        if (task.status === 'cancelled') {
          record = saveCampaign(this.#homeDir, { ...record, status: 'cancelled' });
          return;
        }
        if (task.stage === 'validation' || task.stage === 'handoff' || task.status === 'ready') {
          record = this.#complete(record, task);
          saveCampaign(this.#homeDir, record);
          return;
        }
        const beforeVersion = task.version;
        const beforeStage = task.stage;
        let next = await advanceResearchTask(this.#ctx, { taskId: task.id });
        record = this.#syncResearch(record, next);
        if (next.stage === 'validation' || next.stage === 'handoff' || next.status === 'ready') {
          record = this.#complete(record, next);
          saveCampaign(this.#homeDir, record);
          return;
        }
        if (next.version === beforeVersion && next.stage === beforeStage && next.status === 'running') {
          await delay(STAGE_DELAY_MS);
          continue;
        }
        const attention = next.attention.find((item) => item.status === 'open');
        if (attention !== undefined) {
          const handled = await this.#handleAttention(record, next, attention.kind);
          record = handled;
          if (record.status === 'waiting' || record.status === 'failed' || record.status === 'completed') {
            saveCampaign(this.#homeDir, record);
            return;
          }
        }
        if (next.version === beforeVersion && next.stage === beforeStage) {
          noProgress += 1;
          if (noProgress >= MAX_NO_PROGRESS) throw new Error('Campaign made no progress across repeated advances.');
        } else noProgress = 0;
      }
    } catch (error) {
      record = this.#reload(record);
      record = saveCampaign(this.#homeDir, {
        ...record,
        status: 'failed',
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  async #createResearchTask(record: CampaignRecord): Promise<CampaignRecord> {
    const directory = campaignDirectory(this.#homeDir, record.id);
    mkdirSync(directory, { recursive: true, mode: 0o700 });
    const requestFile = path.join(directory, 'request.json');
    const request = {
      target_class: `${record.project.enzymeRole} for ${record.project.compoundClass}`,
      input_proteins: record.project.inputProteins,
      query_hmm: record.project.queryHmm,
      reference_dir: record.project.referenceDir,
      thresholds: { min_score: 0, max_evalue: 0.001, min_length: 300, ceess_threshold: 0.9, top_k: 10 },
      context: JSON.stringify({
        organism: record.project.organism,
        taxonomic_scope: record.project.taxonomicScope,
        pathway_type: record.project.pathwayType,
        source_compartments: record.project.sourceCompartments,
        validation_endpoint: record.project.validationEndpoint,
      }),
    };
    writeFileSync(requestFile, `${JSON.stringify(request, null, 2)}\n`, { mode: 0o600 });
    const task = createResearchTask(this.#ctx, {
      requestId: `campaign-${record.id}`,
      objective: record.title,
      requestFile,
      topK: 10,
      maxJobs: record.budget.maxJobs,
    });
    return saveCampaign(this.#homeDir, {
      ...record,
      researchTaskId: task.id,
      stages: record.stages.map((stage) => stage.stage === 'intake'
        ? { ...stage, status: 'completed', finishedAt: new Date().toISOString(), summary: 'Project brief validated and research task created.', artifacts: [{ label: 'Nomination request', path: requestFile, sha256: fingerprintFile(requestFile) }] }
        : stage),
      events: [...record.events, { sequence: record.events.length + 1, at: new Date().toISOString(), type: 'research_task_created', stage: 'intake', detail: task.id }],
    });
  }

  async #handleAttention(record: CampaignRecord, task: ResearchTask, kind: string): Promise<CampaignRecord> {
    const attention = task.attention.find((item) => item.status === 'open' && item.kind === kind);
    if (attention === undefined) return record;
    if (kind === 'stage_input') {
      const artifact = this.#knowledgeArtifact(record, task.stage as CampaignStage);
      const file = path.join(campaignArtifactsDir(this.#homeDir, record.id), `${task.stage}-input.json`);
      writeFileSync(file, `${JSON.stringify(artifact, null, 2)}\n`, { mode: 0o600 });
      await respondResearchTask(this.#ctx, {
        taskId: task.id,
        attentionId: attention.id,
        expectedVersion: task.version,
        action: 'submit_stage',
        artifactFile: file,
        reason: `Campaign generated the ${task.stage} artifact from the frozen project brief.`,
      });
      return this.#syncResearch(record, getResearchTask(this.#ctx, task.id)!);
    }
    if (kind === 'stage_review') {
      if (record.project.autoApprove !== true) return this.#wait(record, 'Hypothesis review requires researcher approval.');
      await respondResearchTask(this.#ctx, {
        taskId: task.id, attentionId: attention.id, expectedVersion: task.version,
        action: 'approve', reason: 'Automatic approval enabled for this campaign; hypothesis is tied to the frozen project brief.',
      });
      return addCampaignDecision(this.#homeDir, this.#syncResearch(record, getResearchTask(this.#ctx, task.id)!), {
        stage: 'hypothesis', kind: 'automatic', summary: 'Approved hypothesis gate.',
        rationale: 'The campaign explicitly enabled automatic approval.', evidence: ['frozen project brief', 'hypothesis artifact'],
      });
    }
    if (kind === 'nomination_review') {
      if (record.project.autoApprove !== true) return this.#wait(record, 'Shortlist review requires researcher approval.');
      await respondResearchTask(this.#ctx, {
        taskId: task.id, attentionId: attention.id, expectedVersion: task.version,
        action: 'approve', reason: 'Automatic approval enabled for this campaign; nomination audit passed.',
      });
      return addCampaignDecision(this.#homeDir, this.#syncResearch(record, getResearchTask(this.#ctx, task.id)!), {
        stage: 'nomination', kind: 'automatic', summary: 'Approved nominated shortlist.',
        rationale: 'The campaign explicitly enabled automatic approval and the deterministic audit passed.', evidence: ['nomination report', 'audit report'],
      });
    }
    if (kind === 'esm_unavailable') {
      if (record.project.allowEsmWaiver !== true) return this.#wait(record, 'ESM2 is unavailable; choose whether to waive semantic scoring.');
      await respondResearchTask(this.#ctx, {
        taskId: task.id, attentionId: attention.id, expectedVersion: task.version,
        action: 'proceed_without_esm', reason: 'The campaign explicitly allowed an ESM waiver.',
      });
      return addCampaignDecision(this.#homeDir, this.#syncResearch(record, getResearchTask(this.#ctx, task.id)!), {
        stage: 'nomination', kind: 'automatic', summary: 'Waived ESM2 semantic scoring.',
        rationale: 'The campaign explicitly allowed the waiver; HMM and feature-space evidence remain.', evidence: ['backend identity', 'campaign intake'],
      });
    }
    if (kind === 'scientific_review' || kind === 'integrity' || kind === 'malformed_result') {
      return saveCampaign(this.#homeDir, { ...record, status: 'failed', error: attention.message });
    }
    if (kind === 'budget_exhausted') return saveCampaign(this.#homeDir, { ...record, status: 'failed', error: attention.message });
    if (kind === 'environment_readiness') return this.#wait(record, attention.message);
    if (kind === 'execution_failed' || kind === 'execution_cancelled') {
      if (task.assignments.length >= record.budget.maxJobs) return saveCampaign(this.#homeDir, { ...record, status: 'failed', error: 'Job budget exhausted after a failed computation.' });
      await respondResearchTask(this.#ctx, {
        taskId: task.id, attentionId: attention.id, expectedVersion: task.version,
        action: 'retry', reason: 'Campaign requested one bounded retry after a confirmed job failure.',
      });
      return this.#syncResearch(record, getResearchTask(this.#ctx, task.id)!);
    }
    return this.#wait(record, attention.message);
  }

  #knowledgeArtifact(record: CampaignRecord, stage: CampaignStage): Record<string, unknown> {
    if (stage === 'literature') {
      return {
        sources: record.project.sources?.length ? record.project.sources : [{
          title: 'Campaign project brief',
          note: 'Researcher-provided intake; no external literature source was supplied.',
        }],
        findings: [
          `${record.project.organism} is the declared biological source for ${record.project.compoundClass}.`,
          `${record.project.enzymeRole} is the target enzyme role; ${record.project.pathwayType} pathway context is declared.`,
        ],
        gaps: [
          'Low-similarity candidates and host-symbiont provenance require independent review.',
          'Computational nomination does not establish enzyme function or product formation.',
        ],
        discovery_profile: record.project.discoveryProfile,
        evidence_plan: record.project.evidencePlan,
      };
    }
    if (stage === 'hypothesis') {
      return {
        hypotheses: [{
          id: 'H1',
          statement: `The input protein set contains candidates consistent with ${record.project.enzymeRole} involved in ${record.project.compoundClass} biosynthesis in ${record.project.organism}.`,
          rationale: 'The campaign targets this enzyme class and source organism using the declared HMM and reference set.',
          prediction: 'Candidates will pass HMM thresholds and, when available, sequence-semantic and feature-space structure screening.',
          literature_refs: (record.project.sources ?? []).map((source) => source.doi ?? source.title),
        }],
      };
    }
    if (stage === 'pathway') {
      return {
        product: record.project.targetProduct ?? record.project.compoundClass,
        steps: [
          { order: 1, transformation: `Biosynthetic scaffold formation for ${record.project.compoundClass}`, enzyme_class: record.project.enzymeRole, evidence: 'Declared target class and enzyme role.' },
          { order: 2, transformation: 'Downstream modification if required by the target product', enzyme_class: 'post-modification enzyme', evidence: 'To be resolved from candidate and literature evidence.' },
        ],
        enzyme_slots: [record.project.enzymeRole],
      };
    }
    if (stage === 'experiment') {
      return {
        designs: record.candidates.slice(0, 10).map((candidate) => ({
          candidate_id: candidate.sequenceId,
          system: 'heterologous expression system to be selected by the researcher',
          construct: `${candidate.sequenceId} open reading frame in an expression vector`,
          assay: 'target product detection by GC-MS or LC-MS with an appropriate empty-vector control',
          controls: ['empty vector', 'known positive enzyme when available'],
          decision_criteria: 'target product signal above controls with a reproducible retention time or mass spectrum',
        })),
      };
    }
    return {};
  }

  #syncResearch(record: CampaignRecord, task: ResearchTask): CampaignRecord {
    const currentStage = this.#campaignStage(task.stage);
    const currentIndex = CAMPAIGN_STAGES.indexOf(currentStage);
    const stageArtifacts = new Map<CampaignStage, CampaignStageRecord['artifacts'][number][]>();
    for (const artifact of task.stageArtifacts) {
      const stage = artifact.stage as CampaignStage;
      stageArtifacts.set(stage, [...(stageArtifacts.get(stage) ?? []), { label: `${artifact.stage} artifact`, path: artifact.path, sha256: artifact.sha256 }]);
    }
    for (const assignment of task.assignments) {
      if (assignment.status !== 'succeeded' || !assignment.consumed || assignment.outputSha256 === undefined) continue;
      const stage = assignment.stage as CampaignStage;
      stageArtifacts.set(stage, [...(stageArtifacts.get(stage) ?? []), { label: `${assignment.stage} result`, path: assignment.output, sha256: assignment.outputSha256 }]);
    }
    const stages = record.stages.map((stage, index) => {
      if (index < currentIndex && stage.status === 'pending') return { ...stage, status: 'completed' as const, finishedAt: new Date().toISOString() };
      if (stage.stage === currentStage && stage.status === 'pending') return { ...stage, status: task.status === 'waiting' ? 'waiting' as const : 'running' as const, startedAt: stage.startedAt ?? new Date().toISOString() };
      return { ...stage, artifacts: [...stage.artifacts, ...(stageArtifacts.get(stage.stage) ?? [])] };
    });
    let next: CampaignRecord = {
      ...record,
      stage: currentStage,
      stages,
      budget: { ...record.budget, usedJobs: task.assignments.length },
      events: [...record.events, ...task.events.slice(-1).map((event) => ({
        sequence: record.events.length + 1, at: event.at, type: event.type, stage: currentStage, detail: event.detail,
      }))],
    };
    if (task.stage === 'nomination' || task.stage === 'audit' || task.stage === 'experiment') {
      next = setCampaignCandidates(this.#homeDir, next, this.#candidates(task));
    }
    return saveCampaign(this.#homeDir, next);
  }

  #candidates(task: ResearchTask): CampaignCandidate[] {
    const desk = getResearchDeskTask(this.#ctx, task.id);
    const artifact = desk?.artifacts.find((entry) => entry.kind === 'engine' && entry.stage === 'nomination');
    if (artifact === undefined) return [];
    try {
      const result = readResearchDeskArtifact(this.#ctx, task.id, artifact.id);
      const rows = result?.content['candidates'];
      if (!Array.isArray(rows)) return [];
      return rows.map((row, index) => {
        const candidate = typeof row === 'object' && row !== null ? row as Record<string, unknown> : {};
        const evidence: string[] = [];
        if (typeof candidate['hmm_score'] === 'number') evidence.push(`HMM score ${String(candidate['hmm_score'])}`);
        if (typeof candidate['hmm_evalue'] === 'number') evidence.push(`E-value ${String(candidate['hmm_evalue'])}`);
        if (typeof candidate['length'] === 'number') evidence.push(`length ${String(candidate['length'])}`);
        if (typeof candidate['nearest_reference'] === 'string') evidence.push(`nearest reference ${candidate['nearest_reference']}`);
        if (typeof candidate['nearest_distance'] === 'number') evidence.push(`distance ${String(candidate['nearest_distance'])}`);
        if (typeof candidate['ceess_probability'] === 'number') evidence.push(`CeeSs probability ${String(candidate['ceess_probability'])}`);
        return {
          rank: index + 1,
          sequenceId: typeof candidate['sequence_id'] === 'string' ? candidate['sequence_id'] : `candidate-${String(index + 1)}`,
          score: typeof candidate['hmm_score'] === 'number' ? candidate['hmm_score'] : undefined,
          classification: typeof candidate['predicted_source'] === 'string' ? candidate['predicted_source'] : undefined,
          evidence,
          limitations: ['Computational nomination only; heterologous expression and product confirmation are required.'],
        };
      }).toSorted((left, right) => (right.score ?? -Infinity) - (left.score ?? -Infinity)).map((candidate, index) => ({ ...candidate, rank: index + 1 }));
    } catch { return []; }
  }

  #complete(record: CampaignRecord, task: ResearchTask): CampaignRecord {
    const withCandidates = setCampaignCandidates(this.#homeDir, record, this.#candidates(task));
    const finalized: CampaignRecord = {
      ...withCandidates,
      stages: withCandidates.stages.map((stage) => stage.stage === 'report'
        ? stage
        : { ...stage, status: 'completed', finishedAt: stage.finishedAt ?? new Date().toISOString() }),
    };
    return generateCampaignReport(this.#homeDir, finalized, task);
  }

  #wait(record: CampaignRecord, message: string): CampaignRecord {
    return saveCampaign(this.#homeDir, { ...record, status: 'waiting', error: message });
  }

  #reload(record: CampaignRecord): CampaignRecord {
    return loadCampaign(this.#homeDir, record.id) ?? record;
  }

  #wallBudgetExceeded(record: CampaignRecord): boolean {
    if (record.budget.startedAt === undefined) return false;
    return Date.now() - Date.parse(record.budget.startedAt) > record.budget.maxWallMinutes * 60_000;
  }

  #campaignStage(stage: ResearchTask['stage']): CampaignStage {
    if (stage === 'readiness') return 'intake';
    if (stage === 'handoff' || stage === 'iteration') return 'report';
    return stage as CampaignStage;
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
