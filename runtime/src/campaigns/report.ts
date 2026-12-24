import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, realpathSync, statSync } from 'node:fs';
import path from 'node:path';

import type { ResearchTask } from '../ariadne/research';
import { readResearchDeskArtifact } from '../ariadne/research';
import { atomicWriteJson, atomicWriteText } from '../fs-utils';
import { packageVersion } from '../paths';
import { campaignArtifactsDir, fingerprintFile } from './store';
import type { CampaignArtifact, CampaignRecord } from './types';

export interface CampaignReport {
  readonly schemaVersion: 1;
  readonly kind: 'ariadne.campaign-report';
  readonly campaignId: string;
  readonly title: string;
  readonly generatedAt: string;
  readonly project: CampaignRecord['project'];
  readonly status: CampaignRecord['status'];
  readonly researchTaskId?: string;
  readonly budget: CampaignRecord['budget'];
  readonly stages: CampaignRecord['stages'];
  readonly decisions: CampaignRecord['decisions'];
  readonly candidates: CampaignRecord['candidates'];
  readonly experimentDesigns: readonly unknown[];
  readonly inputFingerprints: readonly { readonly path: string; readonly kind: 'file' | 'directory'; readonly sha256?: string; readonly status: 'hashed' | 'missing' | 'rejected' }[];
  readonly software: { readonly ariadneBuddy: string; readonly backend?: string; readonly backendSource?: string; readonly esmAvailable?: boolean };
  readonly cost: { readonly jobsUsed: number; readonly maxJobs: number; readonly wallMinutes: number; readonly monetaryCost: null; readonly note: string };
  readonly negativeFindings: readonly string[];
  readonly methodsDraft: string;
  readonly limitations: readonly string[];
  readonly artifacts: readonly { readonly label: string; readonly path: string; readonly sha256: string }[];
}

function dedupeArtifacts(items: readonly CampaignArtifact[]): CampaignArtifact[] {
  const seen = new Set<string>();
  const result: CampaignArtifact[] = [];
  for (const item of items) {
    const key = `${item.path}\0${item.sha256}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(item);
  }
  return result;
}

export function generateCampaignReport(homeDir: string, record: CampaignRecord, researchTask?: ResearchTask): CampaignRecord {
  const experimentDesigns = researchTask === undefined ? [] : extractExperimentDesigns(homeDir, researchTask);
  const artifacts = dedupeArtifacts(record.stages.flatMap((stage) => stage.artifacts));
  const rawWorkDir = researchTask?.mandate.workDir ?? process.cwd();
  const workDir = existsSync(rawWorkDir) ? realpathSync(rawWorkDir) : path.resolve(rawWorkDir);
  const inputFingerprints = [
    ...record.project.inputProteins.map((file) => fingerprintInput(workDir, file)),
    fingerprintInput(workDir, record.project.queryHmm),
    fingerprintInput(workDir, record.project.referenceDir),
  ];
  const startedAt = record.budget.startedAt === undefined ? Date.parse(record.createdAt) : Date.parse(record.budget.startedAt);
  const wallMinutes = Number.isFinite(startedAt) ? Math.max(0, Math.round((Date.now() - startedAt) / 60_000)) : 0;
  const negativeFindings = extractLiteratureGaps(homeDir, researchTask);
  const completedAt = new Date().toISOString();
  const completedStages = record.stages.map((stage) => stage.stage === 'report'
    ? { ...stage, status: 'completed' as const, finishedAt: completedAt, summary: 'Run report generated.' }
    : stage);
  const report: CampaignReport = {
    schemaVersion: 1,
    kind: 'ariadne.campaign-report',
    campaignId: record.id,
    title: record.title,
    generatedAt: completedAt,
    project: record.project,
    status: 'completed',
    researchTaskId: record.researchTaskId,
    budget: record.budget,
    stages: completedStages,
    decisions: record.decisions,
    candidates: record.candidates,
    experimentDesigns,
    inputFingerprints,
    software: {
      ariadneBuddy: packageVersion(),
      backend: researchTask?.mandate.backend?.version,
      backendSource: researchTask?.mandate.backend?.source,
      esmAvailable: researchTask?.mandate.backend?.esmAvailable,
    },
    cost: {
      jobsUsed: record.budget.usedJobs,
      maxJobs: record.budget.maxJobs,
      wallMinutes,
      monetaryCost: null,
      note: 'Model-provider monetary cost is not tracked by this runtime; job and wall-clock budgets are enforced.',
    },
    negativeFindings,
    methodsDraft: `We screened ${record.project.inputProteins.join(', ')} from ${record.project.organism} for ${record.project.enzymeRole} candidates associated with ${record.project.compoundClass}. Candidates were retrieved with the declared HMM, filtered, and assessed with available sequence-semantic and feature-space structure evidence before audit and experimental-design generation.`,
    limitations: [
      'Candidates are computational nominations, not demonstrated enzymes.',
      'HMM, semantic, and structure scores are screening evidence, not activity measurements.',
      'Host and symbiont provenance remains separate unless experimental evidence supports collaboration.',
      'No experimental validation record was fabricated by this campaign.',
    ],
    artifacts,
  };
  const directory = campaignArtifactsDir(homeDir, record.id);
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const jsonPath = path.join(directory, 'run-report.json');
  const markdownPath = path.join(directory, 'run-report.md');
  atomicWriteJson(jsonPath, report);
  atomicWriteText(markdownPath, renderMarkdown(report), { mode: 0o600 });
  return {
    ...record,
    status: 'completed',
    stage: 'report',
    stages: completedStages.map((stage) => stage.stage === 'report'
      ? {
        ...stage,
        artifacts: dedupeArtifacts([
          ...stage.artifacts,
          { label: 'Run report JSON', path: jsonPath, sha256: fingerprintFile(jsonPath) },
          { label: 'Run report Markdown', path: markdownPath, sha256: fingerprintFile(markdownPath) },
        ]),
      }
      : stage),
    report: { jsonPath, markdownPath },
    error: undefined,
  };
}

function extractExperimentDesigns(homeDir: string, task: ResearchTask): readonly unknown[] {
  const artifact = task.stageArtifacts.findLast((entry) => entry.stage === 'experiment');
  if (artifact === undefined) return [];
  try {
    const artifactId = `stage-${String(artifact.iteration)}-${artifact.stage}-${artifact.sha256.slice(0, 16)}`;
    const result = readResearchDeskArtifact(
      { homeDir, jobsRoot: task.mandate.jobsRoot, env: { ...process.env, ARIADNE_HOME: homeDir, ARIADNE_WORKDIR: task.mandate.workDir } },
      task.id,
      artifactId,
    );
    const designs = result?.content['designs'];
    return Array.isArray(designs) ? designs : [];
  } catch { return []; }
}

function fingerprintInput(workDir: string, value: string): { readonly path: string; readonly kind: 'file' | 'directory'; readonly sha256?: string; readonly status: 'hashed' | 'missing' | 'rejected' } {
  const absolute = path.resolve(workDir, value);
  try {
    if (realpathSync(absolute) !== absolute) return { path: value, kind: 'file', status: 'rejected' };
    const metadata = statSync(absolute);
    if (metadata.isDirectory()) return { path: value, kind: 'directory', sha256: fingerprintDirectory(absolute), status: 'hashed' };
    if (metadata.isFile()) return { path: value, kind: 'file', sha256: fingerprintFile(absolute), status: 'hashed' };
    return { path: value, kind: 'file', status: 'rejected' };
  } catch { return { path: value, kind: 'file', status: 'missing' }; }
}

function fingerprintDirectory(directory: string): string {
  const hash = createHash('sha256');
  const visit = (current: string, prefix = ''): void => {
    const entries = readdirSync(current, { withFileTypes: true }).toSorted((left, right) => left.name.localeCompare(right.name));
    for (const entry of entries) {
      const absolute = path.join(current, entry.name);
      const relative = prefix === '' ? entry.name : `${prefix}/${entry.name}`;
      if (entry.isSymbolicLink()) throw new Error(`Symbolic link in reference directory: ${relative}`);
      if (entry.isDirectory()) visit(absolute, relative);
      else if (entry.isFile()) {
        hash.update(relative);
        hash.update('\0');
        hash.update(fingerprintFile(absolute));
        hash.update('\n');
      }
    }
  };
  visit(directory);
  return hash.digest('hex');
}

function extractLiteratureGaps(homeDir: string, task: ResearchTask | undefined): readonly string[] {
  if (task === undefined) return [];
  const artifact = task.stageArtifacts.find((entry) => entry.stage === 'literature');
  if (artifact === undefined) return [];
  try {
    const artifactId = `stage-${String(artifact.iteration)}-${artifact.stage}-${artifact.sha256.slice(0, 16)}`;
    const result = readResearchDeskArtifact(
      { homeDir, jobsRoot: task.mandate.jobsRoot, env: { ...process.env, ARIADNE_HOME: homeDir, ARIADNE_WORKDIR: task.mandate.workDir } },
      task.id,
      artifactId,
    );
    const gaps = result?.content['gaps'];
    return Array.isArray(gaps) ? gaps.filter((gap): gap is string => typeof gap === 'string') : [];
  } catch { return []; }
}

function renderMarkdown(report: CampaignReport): string {
  const lines = [
    `# ${report.title} — Campaign report`, '',
    `- Campaign: \`${report.campaignId}\``,
    `- Research task: \`${report.researchTaskId ?? 'not created'}\``,
    `- Status: ${report.status}`,
    `- Generated: ${report.generatedAt}`, '',
    '## Project brief', '',
    `- Organism: ${report.project.organism}`,
    `- Compound class: ${report.project.compoundClass}`,
    `- Enzyme role: ${report.project.enzymeRole}`,
    `- Pathway type: ${report.project.pathwayType}`,
    `- Source compartments: ${report.project.sourceCompartments.join(', ')}`, '',
    '## Input fingerprints', '',
  ];
  for (const input of report.inputFingerprints) lines.push(`- ${input.path} (${input.kind}): ${input.status}${input.sha256 === undefined ? '' : ` — ${input.sha256}`}`);
  lines.push(
    '', '## Software and cost', '',
    `- AriadneBuddy: ${report.software.ariadneBuddy}`,
    `- Backend: ${report.software.backend ?? report.software.backendSource ?? 'not recorded'}`,
    `- ESM available: ${report.software.esmAvailable === undefined ? 'unknown' : String(report.software.esmAvailable)}`,
    `- Jobs: ${report.cost.jobsUsed}/${report.cost.maxJobs}`,
    `- Wall time: ${String(report.cost.wallMinutes)} minutes`,
    `- Monetary cost: ${report.cost.note}`, '',
    '## Negative or unresolved findings', '',
  );
  if (report.negativeFindings.length === 0) lines.push('No explicit literature gaps were recorded.');
  for (const finding of report.negativeFindings) lines.push(`- ${finding}`);
  lines.push(
    '', '## Methods draft', '', report.methodsDraft, '',
    '## Stage timeline', '',
  );
  for (const stage of report.stages) {
    lines.push(`- **${stage.stage}**: ${stage.status}${stage.summary === undefined ? '' : ` — ${stage.summary}`}`);
  }
  lines.push('', '## Decisions', '');
  if (report.decisions.length === 0) lines.push('No decisions recorded.');
  for (const decision of report.decisions) lines.push(`- [${decision.kind}] ${decision.stage}: ${decision.summary} — ${decision.rationale}`);
  lines.push('', '## Candidates', '');
  if (report.candidates.length === 0) lines.push('No candidates were nominated.');
  for (const candidate of report.candidates) {
    lines.push(`### ${String(candidate.rank)}. ${candidate.sequenceId}`);
    if (candidate.score !== undefined) lines.push(`- Score: ${String(candidate.score)}`);
    if (candidate.classification !== undefined) lines.push(`- Classification: ${candidate.classification}`);
    lines.push(`- Evidence: ${candidate.evidence.join('; ') || 'none recorded'}`);
    lines.push(`- Limitations: ${candidate.limitations.join('; ') || 'none recorded'}`);
  }
  lines.push('', '## Experimental designs', '');
  if (report.experimentDesigns.length === 0) lines.push('No experimental designs were generated.');
  for (const design of report.experimentDesigns) lines.push(`\`\`\`json\n${JSON.stringify(design, null, 2)}\n\`\`\``);
  lines.push('', '## Limitations', '');
  for (const limitation of report.limitations) lines.push(`- ${limitation}`);
  lines.push('', '## Artifacts', '');
  for (const artifact of report.artifacts) lines.push(`- ${artifact.label}: \`${artifact.path}\` (${artifact.sha256})`);
  return `${lines.join('\n')}\n`;
}
