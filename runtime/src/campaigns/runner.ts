import { mkdirSync } from 'node:fs';
import path from 'node:path';

import {
  advanceResearchTask,
  cancelResearchTask,
  createResearchTask,
  getResearchDeskTask,
  getResearchTask,
  readResearchDeskArtifact,
  respondResearchTask,
  type ResearchAttention,
  type ResearchContext,
  type ResearchTask,
} from '../ariadne/research';
import { readConfig, resolveModel } from '../config';
import { atomicWriteJson } from '../fs-utils';
import { resolveAvailableSkills } from '../harness';
import { completeModel } from '../model';
import {
  addCampaignDecision,
  campaignArtifactsDir,
  campaignDirectory,
  createCampaign,
  fingerprintFile,
  listCampaigns,
  loadCampaign,
  saveCampaign,
  setCampaignCandidates,
} from './store';
import { generateCampaignReport } from './report';
import {
  CAMPAIGN_STAGES,
  type CampaignArtifact,
  type CampaignCandidate,
  type CampaignEvent,
  type CampaignRecord,
  type CampaignStage,
  type CampaignStageRecord,
} from './types';

const STAGE_DELAY_MS = 750;
const MAX_NO_PROGRESS = 4;
const MODEL_SYNTHESIS_TIMEOUT_MS = 45_000;

export interface CampaignOpenGate {
  readonly attentionId: string;
  readonly kind: string;
  readonly stage: string;
  readonly message: string;
  readonly allowedActions: readonly string[];
}

export interface CampaignGateResponse {
  readonly action: 'approve' | 'revise' | 'proceed_without_esm';
  readonly reason?: string;
  readonly resume?: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function mergeArtifacts(existing: readonly CampaignArtifact[], additions: readonly CampaignArtifact[]): CampaignArtifact[] {
  const seen = new Set(existing.map((item) => `${item.path}\0${item.sha256}`));
  const merged = [...existing];
  for (const item of additions) {
    const key = `${item.path}\0${item.sha256}`;
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(item);
  }
  return merged;
}

function appendUniqueEvents(
  existing: readonly CampaignEvent[],
  incoming: readonly { readonly at: string; readonly type: string; readonly stage: CampaignStage; readonly detail: string }[],
): CampaignEvent[] {
  const seen = new Set(existing.map((item) => `${item.at}\0${item.type}\0${item.detail}`));
  const merged = [...existing];
  let sequence = existing.at(-1)?.sequence ?? 0;
  for (const item of incoming) {
    const key = `${item.at}\0${item.type}\0${item.detail}`;
    if (seen.has(key)) continue;
    seen.add(key);
    sequence += 1;
    merged.push({ sequence, at: item.at, type: item.type, stage: item.stage, detail: item.detail });
  }
  return merged;
}

function extractJsonObject(text: string): Record<string, unknown> | undefined {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text);
  const candidate = (fenced?.[1] ?? text).trim();
  const tryParse = (raw: string): Record<string, unknown> | undefined => {
    try {
      const parsed: unknown = JSON.parse(raw);
      return isRecord(parsed) ? parsed : undefined;
    } catch { return undefined; }
  };
  const direct = tryParse(candidate);
  if (direct !== undefined) return direct;
  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return tryParse(candidate.slice(firstBrace, lastBrace + 1));
  }
  return undefined;
}

function normalizeAndValidateArtifact(
  stage: CampaignStage,
  raw: Record<string, unknown>,
  record: CampaignRecord,
): Record<string, unknown> | undefined {
  if (stage === 'literature') {
    const sources = Array.isArray(raw['sources']) && raw['sources'].length > 0 && raw['sources'].every(isRecord)
      ? raw['sources']
      : (record.project.sources?.length ? record.project.sources : undefined);
    const findings = Array.isArray(raw['findings'])
      ? raw['findings'].filter((entry): entry is string => typeof entry === 'string' && entry.trim() !== '')
      : [];
    const gaps = Array.isArray(raw['gaps'])
      ? raw['gaps'].filter((entry): entry is string => typeof entry === 'string' && entry.trim() !== '')
      : [];
    if (sources === undefined || findings.length === 0) return undefined;
    return {
      sources,
      findings,
      gaps,
      discovery_profile: record.project.discoveryProfile,
      evidence_plan: record.project.evidencePlan,
    };
  }
  if (stage === 'hypothesis') {
    if (!Array.isArray(raw['hypotheses']) || raw['hypotheses'].length === 0) return undefined;
    const hypotheses = raw['hypotheses'].filter((entry): entry is Record<string, unknown> => (
      isRecord(entry)
      && typeof entry['statement'] === 'string' && entry['statement'].trim() !== ''
      && typeof entry['prediction'] === 'string' && entry['prediction'].trim() !== ''
    ));
    if (hypotheses.length === 0) return undefined;
    return { hypotheses };
  }
  if (stage === 'pathway') {
    if (typeof raw['product'] !== 'string' || raw['product'].trim() === '') return undefined;
    if (!Array.isArray(raw['steps']) || raw['steps'].length === 0) return undefined;
    const steps = raw['steps'].filter((entry): entry is Record<string, unknown> => (
      isRecord(entry)
      && typeof entry['transformation'] === 'string' && entry['transformation'].trim() !== ''
      && typeof entry['enzyme_class'] === 'string' && entry['enzyme_class'].trim() !== ''
    ));
    if (steps.length === 0) return undefined;
    const enzymeSlots = Array.isArray(raw['enzyme_slots'])
      ? raw['enzyme_slots'].filter((entry): entry is string => typeof entry === 'string' && entry.trim() !== '')
      : [record.project.enzymeRole];
    return { product: raw['product'].trim(), steps, enzyme_slots: enzymeSlots.length > 0 ? enzymeSlots : [record.project.enzymeRole] };
  }
  if (stage === 'experiment') {
    if (!Array.isArray(raw['designs']) || raw['designs'].length === 0) return undefined;
    const validIds = new Set(record.candidates.map((candidate) => candidate.sequenceId));
    const designs = raw['designs'].filter((entry): entry is Record<string, unknown> => (
      isRecord(entry)
      && typeof entry['candidate_id'] === 'string' && entry['candidate_id'].trim() !== ''
      && (validIds.size === 0 || validIds.has(entry['candidate_id']))
      && typeof entry['assay'] === 'string' && entry['assay'].trim() !== ''
      && Array.isArray(entry['controls']) && entry['controls'].length > 0
    ));
    if (designs.length === 0) return undefined;
    return { designs };
  }
  return undefined;
}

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

  recover(): CampaignRecord[] {
    const recovered: CampaignRecord[] = [];
    for (const record of listCampaigns(this.#homeDir)) {
      if (record.status !== 'running' || this.#active.has(record.id)) continue;
      const now = new Date().toISOString();
      const updated = saveCampaign(this.#homeDir, {
        ...record,
        status: 'waiting',
        pauseRequested: false,
        error: 'Campaign was interrupted when the server stopped. Resume to continue from the last persisted checkpoint.',
        events: appendUniqueEvents(record.events, [{
          at: now,
          type: 'recovered',
          stage: record.stage,
          detail: 'Interrupted campaign transitioned to waiting on startup recovery.',
        }]),
      });
      recovered.push(updated);
    }
    return recovered;
  }

  openGate(record: CampaignRecord): CampaignOpenGate | undefined {
    if (record.researchTaskId === undefined) return undefined;
    const task = getResearchTask(this.#ctx, record.researchTaskId);
    const open = task?.attention.find((item) => item.status === 'open');
    if (open === undefined) return undefined;
    return {
      attentionId: open.id,
      kind: open.kind,
      stage: open.stage,
      message: open.message,
      allowedActions: open.allowedActions,
    };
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

  async respondGate(id: string, input: CampaignGateResponse): Promise<CampaignRecord> {
    const record = loadCampaign(this.#homeDir, id);
    if (record === undefined) throw new Error(`Unknown campaign: ${id}`);
    if (this.#active.has(id)) throw new Error('Campaign is currently running; pause or wait for a gate before responding.');
    if (record.researchTaskId === undefined) throw new Error('Campaign has no active research task.');
    const task = getResearchTask(this.#ctx, record.researchTaskId);
    if (task === undefined) throw new Error('The campaign research task is missing.');
    const open = task.attention.find((item) => item.status === 'open');
    if (open === undefined) throw new Error('No open review gate requires a decision.');
    if (!open.allowedActions.includes(input.action)) {
      throw new Error(`Action "${input.action}" is not allowed for open gate "${open.kind}". Allowed: ${open.allowedActions.join(', ')}.`);
    }
    const reason = input.reason?.trim() || `Researcher selected ${input.action} at ${open.stage} gate.`;
    await respondResearchTask(this.#ctx, {
      taskId: task.id,
      attentionId: open.id,
      expectedVersion: task.version,
      action: input.action,
      reason,
    });
    const refreshedTask = getResearchTask(this.#ctx, task.id)!;
    const synced = this.#syncResearch({ ...record, error: undefined }, refreshedTask);
    const decided = addCampaignDecision(this.#homeDir, synced, {
      stage: this.#campaignStage(open.stage),
      kind: 'human',
      summary: gateDecisionSummary(open, input.action),
      rationale: reason,
      evidence: [open.kind, `research_task:${task.id}`],
    });
    if (input.resume !== false && input.action !== 'revise') {
      return this.start(decided.id);
    }
    return decided;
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
        const next = await advanceResearchTask(this.#ctx, { taskId: task.id });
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
    atomicWriteJson(requestFile, request);
    const task = createResearchTask(this.#ctx, {
      requestId: `campaign-${record.id}`,
      objective: record.title,
      requestFile,
      topK: 10,
      maxJobs: record.budget.maxJobs,
    });
    const now = new Date().toISOString();
    return saveCampaign(this.#homeDir, {
      ...record,
      researchTaskId: task.id,
      stages: record.stages.map((stage) => stage.stage === 'intake'
        ? {
          ...stage,
          status: 'completed',
          startedAt: stage.startedAt ?? now,
          finishedAt: now,
          summary: 'Project brief validated and research task created.',
          artifacts: mergeArtifacts(stage.artifacts, [{ label: 'Nomination request', path: requestFile, sha256: fingerprintFile(requestFile) }]),
        }
        : stage),
      events: appendUniqueEvents(record.events, [{
        at: now,
        type: 'research_task_created',
        stage: 'intake',
        detail: task.id,
      }]),
    });
  }

  async #handleAttention(record: CampaignRecord, task: ResearchTask, kind: string): Promise<CampaignRecord> {
    const attention = task.attention.find((item) => item.status === 'open' && item.kind === kind);
    if (attention === undefined) return record;
    if (kind === 'stage_input') {
      const stage = task.stage as CampaignStage;
      const synthesized = await this.#synthesizeKnowledgeArtifact(record, stage);
      const file = path.join(campaignArtifactsDir(this.#homeDir, record.id), `${task.stage}-input.json`);
      atomicWriteJson(file, synthesized.artifact);
      await respondResearchTask(this.#ctx, {
        taskId: task.id,
        attentionId: attention.id,
        expectedVersion: task.version,
        action: 'submit_stage',
        artifactFile: file,
        reason: `Campaign generated the ${task.stage} artifact (${synthesized.mode}): ${synthesized.note}`,
      });
      let synced = this.#syncResearch(record, getResearchTask(this.#ctx, task.id)!);
      if (synthesized.mode !== 'deterministic') {
        synced = addCampaignDecision(this.#homeDir, synced, {
          stage,
          kind: 'system',
          summary: synthesized.mode === 'model-assisted'
            ? `Synthesized ${stage} artifact with configured model.`
            : `Fell back to deterministic ${stage} artifact.`,
          rationale: synthesized.note,
          evidence: ['frozen project brief', `${stage}-input.json`],
        });
      }
      return synced;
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

  async #synthesizeKnowledgeArtifact(
    record: CampaignRecord,
    stage: CampaignStage,
  ): Promise<{ readonly artifact: Record<string, unknown>; readonly mode: 'deterministic' | 'model-assisted' | 'deterministic-fallback'; readonly note: string }> {
    const baseline = this.#deterministicKnowledgeArtifact(record, stage);
    if (record.project.synthesisMode === 'deterministic') {
      return { artifact: baseline, mode: 'deterministic', note: 'Deterministic synthesis mode requested.' };
    }
    const config = readConfig(this.#homeDir);
    const resolved = resolveModel(config);
    if (resolved === undefined) {
      return { artifact: baseline, mode: 'deterministic', note: 'No model configured; generated from the frozen project brief.' };
    }
    const skillContext = resolveAvailableSkills(this.#homeDir)
      .filter((skill) => skill.name === 'ariadne-campaign' || skill.name === 'eukaryotic-discovery-strategist')
      .map((skill) => `## Skill: ${skill.name}\n${skill.content}`)
      .join('\n\n');
    const systemPrompt = [
      'You are the AriadneBuddy campaign synthesis specialist for eukaryotic natural-product biosynthesis discovery.',
      'Return ONLY one valid JSON object matching the exact schema requested. Do not wrap in commentary.',
      'Never invent enzyme scores, sequence IDs, citations, or experimental results. Keep host and symbiont provenance separate.',
      skillContext,
    ].filter(Boolean).join('\n\n');
    const userPrompt = this.#synthesisPrompt(record, stage);
    try {
      const result = await completeModel(
        config,
        [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        [],
        resolved.alias,
        { stream: false, timeoutMs: MODEL_SYNTHESIS_TIMEOUT_MS },
      );
      const parsed = extractJsonObject(result.content);
      if (parsed === undefined) {
        return { artifact: baseline, mode: 'deterministic-fallback', note: `Model ${resolved.alias} did not return valid JSON.` };
      }
      const validated = normalizeAndValidateArtifact(stage, parsed, record);
      if (validated === undefined) {
        return { artifact: baseline, mode: 'deterministic-fallback', note: `Model ${resolved.alias} output failed ${stage} schema or grounding checks.` };
      }
      return { artifact: validated, mode: 'model-assisted', note: `Synthesized with ${resolved.alias} and validated against the ${stage} schema.` };
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      return { artifact: baseline, mode: 'deterministic-fallback', note: `Model ${resolved.alias} call failed: ${detail.slice(0, 240)}` };
    }
  }

  #synthesisPrompt(record: CampaignRecord, stage: CampaignStage): string {
    const brief = JSON.stringify({
      title: record.title,
      organism: record.project.organism,
      taxonomicScope: record.project.taxonomicScope,
      compoundClass: record.project.compoundClass,
      targetProduct: record.project.targetProduct,
      enzymeRole: record.project.enzymeRole,
      pathwayType: record.project.pathwayType,
      sourceCompartments: record.project.sourceCompartments,
      sources: record.project.sources ?? [],
      validationEndpoint: record.project.validationEndpoint,
    }, null, 2);
    if (stage === 'literature') {
      return `Generate the "literature" stage JSON artifact for this frozen project brief:\n${brief}\n\nRequired JSON schema:\n{"sources": [{"title": string, "doi"?: string, "note"?: string}], "findings": [non-empty string...], "gaps": [string...]}\nUse only the provided sources (or a single project-brief note if none were provided). Never fabricate DOIs or papers.`;
    }
    if (stage === 'hypothesis') {
      return `Generate the "hypothesis" stage JSON artifact for this frozen project brief:\n${brief}\n\nRequired JSON schema:\n{"hypotheses": [{"id": "H1", "statement": string, "rationale": string, "prediction": string, "literature_refs": [string...]}]}`;
    }
    if (stage === 'pathway') {
      return `Generate the "pathway" stage JSON artifact for this frozen project brief:\n${brief}\n\nRequired JSON schema:\n{"product": string, "steps": [{"order": number, "transformation": string, "enzyme_class": string, "evidence": string}], "enzyme_slots": [string...]}`;
    }
    const candidates = JSON.stringify(record.candidates.slice(0, 10), null, 2);
    return `Generate the "experiment" stage JSON artifact for this frozen project brief and nominated candidates:\nBrief:\n${brief}\n\nNominated candidates (use ONLY these exact sequenceId values as candidate_id):\n${candidates}\n\nRequired JSON schema:\n{"designs": [{"candidate_id": string, "system": string, "construct": string, "assay": string, "controls": [non-empty string...], "decision_criteria": string}]}`;
  }

  #deterministicKnowledgeArtifact(record: CampaignRecord, stage: CampaignStage): Record<string, unknown> {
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
    const stageArtifacts = new Map<CampaignStage, CampaignArtifact[]>();
    for (const artifact of task.stageArtifacts) {
      const stage = artifact.stage as CampaignStage;
      stageArtifacts.set(stage, mergeArtifacts(stageArtifacts.get(stage) ?? [], [{ label: `${artifact.stage} artifact`, path: artifact.path, sha256: artifact.sha256 }]));
    }
    for (const assignment of task.assignments) {
      if (assignment.status !== 'succeeded' || !assignment.consumed || assignment.outputSha256 === undefined) continue;
      const stage = assignment.stage as CampaignStage;
      stageArtifacts.set(stage, mergeArtifacts(stageArtifacts.get(stage) ?? [], [{ label: `${assignment.stage} result`, path: assignment.output, sha256: assignment.outputSha256 }]));
    }
    const now = new Date().toISOString();
    const stages: CampaignStageRecord[] = record.stages.map((stage, index) => {
      const artifacts = mergeArtifacts(stage.artifacts, stageArtifacts.get(stage.stage) ?? []);
      if (index < currentIndex) {
        return {
          ...stage,
          status: stage.status === 'failed' || stage.status === 'skipped' ? stage.status : 'completed',
          startedAt: stage.startedAt ?? now,
          finishedAt: stage.finishedAt ?? now,
          artifacts,
        };
      }
      if (stage.stage === currentStage) {
        return {
          ...stage,
          status: task.status === 'waiting' ? 'waiting' : 'running',
          startedAt: stage.startedAt ?? now,
          artifacts,
        };
      }
      return { ...stage, artifacts };
    });
    const events = appendUniqueEvents(
      record.events,
      task.events.map((entry) => ({
        at: entry.at,
        type: entry.type,
        stage: this.#campaignStage(entry.stage),
        detail: entry.detail,
      })),
    );
    const candidates = (task.stage === 'nomination' || task.stage === 'audit' || task.stage === 'experiment' || task.stage === 'validation' || task.stage === 'handoff')
      ? this.#candidates(task)
      : record.candidates;
    return saveCampaign(this.#homeDir, {
      ...record,
      stage: currentStage,
      stages,
      candidates: candidates.length > 0 ? candidates : record.candidates,
      budget: { ...record.budget, usedJobs: task.assignments.length },
      events,
    });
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
        const candidate = isRecord(row) ? row : {};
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
    const candidates = this.#candidates(task);
    const withCandidates = candidates.length > 0
      ? setCampaignCandidates(this.#homeDir, record, candidates)
      : record;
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
    if (stage === 'handoff' || stage === 'iteration' || stage === 'validation') return 'report';
    return stage as CampaignStage;
  }
}

function gateDecisionSummary(open: ResearchAttention, action: CampaignGateResponse['action']): string {
  if (action === 'proceed_without_esm') return 'Waived ESM2 semantic scoring.';
  if (action === 'revise') return `Requested revision at ${open.stage} gate.`;
  if (open.kind === 'nomination_review') return 'Approved nominated shortlist.';
  if (open.kind === 'stage_review') return `Approved ${open.stage} gate.`;
  return `Approved ${open.kind}.`;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
