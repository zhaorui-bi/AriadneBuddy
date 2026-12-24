import { existsSync, lstatSync, readFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';

import type { ResearchContext } from '../ariadne/research';
import type { CampaignAction } from '../cli-args';
import { resolveUserPath } from '../paths';
import { CampaignRunner } from './runner';
import { listCampaigns, loadCampaign } from './store';
import type { CampaignRecord } from './types';

export interface CampaignCommandOptions {
  readonly action: CampaignAction;
  readonly inputFile?: string;
  readonly campaignId?: string;
  readonly start?: boolean;
  readonly gateAction?: 'approve' | 'revise' | 'proceed_without_esm';
  readonly reason?: string;
  readonly json: boolean;
}

export interface CampaignCommandResult {
  readonly text: string;
  readonly isError?: boolean;
}

const MAX_INPUT_BYTES = 128 * 1024;

function readJsonInput(file: string, env: NodeJS.ProcessEnv): Record<string, unknown> {
  const workDir = resolveUserPath(env['ARIADNE_WORKDIR'] ?? process.cwd());
  const resolved = file === '~' || file.startsWith('~/') || file.startsWith('~\\')
    ? resolveUserPath(file)
    : path.resolve(workDir, file);
  const stat = lstatSync(resolved);
  if (stat.isSymbolicLink() || !stat.isFile()) {
    throw new Error('Campaign --input must be a regular JSON file, not a symbolic link.');
  }
  if (stat.size > MAX_INPUT_BYTES) {
    throw new Error(`Campaign --input exceeds the ${String(MAX_INPUT_BYTES)} byte limit.`);
  }
  const parsed: unknown = JSON.parse(readFileSync(resolved, 'utf8'));
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error('Campaign --input must contain a JSON object.');
  }
  return parsed as Record<string, unknown>;
}

async function waitUntilSettled(homeDir: string, id: string): Promise<CampaignRecord> {
  for (;;) {
    const current = loadCampaign(homeDir, id);
    if (current === undefined) throw new Error(`Unknown campaign: ${id}`);
    if (current.status !== 'running') return current;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
}

function formatSummary(record: CampaignRecord, openGateMessage?: string): string {
  const lines = [
    `${record.id}  [${record.status}]  stage=${record.stage}  jobs=${String(record.budget.usedJobs)}/${String(record.budget.maxJobs)}  candidates=${String(record.candidates.length)}`,
    `Title: ${record.title}`,
    `Organism: ${record.project.organism} · ${record.project.compoundClass} · ${record.project.enzymeRole}`,
  ];
  if (record.researchTaskId !== undefined) lines.push(`Research task: ${record.researchTaskId}`);
  if (openGateMessage !== undefined) lines.push(`Open gate: ${openGateMessage}`);
  if (record.error !== undefined) lines.push(`Note: ${record.error}`);
  if (record.report !== undefined) lines.push(`Report: ${record.report.markdownPath}`);
  return lines.join('\n');
}

export async function runCampaignCommand(
  options: CampaignCommandOptions,
  ctx: ResearchContext,
  homeDir: string,
): Promise<CampaignCommandResult> {
  const runner = new CampaignRunner(ctx, homeDir);
  try {
    switch (options.action) {
      case 'list': {
        const campaigns = listCampaigns(homeDir);
        if (options.json) {
          return {
            text: JSON.stringify({
              campaigns: campaigns.map((campaign) => ({
                id: campaign.id,
                title: campaign.title,
                status: campaign.status,
                stage: campaign.stage,
                usedJobs: campaign.budget.usedJobs,
                maxJobs: campaign.budget.maxJobs,
                candidateCount: campaign.candidates.length,
                researchTaskId: campaign.researchTaskId,
                updatedAt: campaign.updatedAt,
              })),
            }, null, 2),
          };
        }
        if (campaigns.length === 0) return { text: 'No campaigns found.' };
        return {
          text: campaigns
            .map((campaign) => `${campaign.id}  [${campaign.status}]  stage=${campaign.stage}  jobs=${String(campaign.budget.usedJobs)}/${String(campaign.budget.maxJobs)}  candidates=${String(campaign.candidates.length)}  ${campaign.title}`)
            .join('\n'),
        };
      }
      case 'create': {
        if (options.inputFile === undefined) throw new Error('campaign create requires --input FILE');
        const project = readJsonInput(options.inputFile, ctx.env);
        let record = runner.create(project);
        if (options.start === true) {
          runner.start(record.id);
          record = await waitUntilSettled(homeDir, record.id);
        }
        const gate = runner.openGate(record);
        return {
          text: options.json ? JSON.stringify({ ...record, openGate: gate ?? null }, null, 2) : formatSummary(record, gate?.message),
        };
      }
      case 'status': {
        if (options.campaignId === undefined) throw new Error('campaign status requires --id ID');
        const record = loadCampaign(homeDir, options.campaignId);
        if (record === undefined) throw new Error(`Unknown campaign: ${options.campaignId}`);
        const gate = runner.openGate(record);
        return {
          text: options.json ? JSON.stringify({ ...record, openGate: gate ?? null }, null, 2) : formatSummary(record, gate?.message),
        };
      }
      case 'start': {
        if (options.campaignId === undefined) throw new Error('campaign start requires --id ID');
        runner.start(options.campaignId);
        const record = await waitUntilSettled(homeDir, options.campaignId);
        const gate = runner.openGate(record);
        return {
          text: options.json ? JSON.stringify({ ...record, openGate: gate ?? null }, null, 2) : formatSummary(record, gate?.message),
        };
      }
      case 'pause': {
        if (options.campaignId === undefined) throw new Error('campaign pause requires --id ID');
        const record = runner.pause(options.campaignId);
        return { text: options.json ? JSON.stringify(record, null, 2) : formatSummary(record) };
      }
      case 'approve': {
        if (options.campaignId === undefined) throw new Error('campaign approve requires --id ID');
        const gateAction = options.gateAction ?? 'approve';
        let record = await runner.respondGate(options.campaignId, {
          action: gateAction,
          reason: options.reason,
          resume: gateAction !== 'revise',
        });
        if (record.status === 'running') {
          record = await waitUntilSettled(homeDir, record.id);
        }
        const gate = runner.openGate(record);
        return {
          text: options.json ? JSON.stringify({ ...record, openGate: gate ?? null }, null, 2) : formatSummary(record, gate?.message),
        };
      }
      case 'cancel': {
        if (options.campaignId === undefined) throw new Error('campaign cancel requires --id ID');
        const record = await runner.cancel(options.campaignId, options.reason?.trim() || 'Cancelled via CLI.');
        return { text: options.json ? JSON.stringify(record, null, 2) : formatSummary(record) };
      }
      case 'report': {
        if (options.campaignId === undefined) throw new Error('campaign report requires --id ID');
        const record = loadCampaign(homeDir, options.campaignId);
        if (record === undefined) throw new Error(`Unknown campaign: ${options.campaignId}`);
        if (record.report === undefined || !existsSync(record.report.markdownPath) || !existsSync(record.report.jsonPath)) {
          throw new Error('Campaign report is not ready yet.');
        }
        if (options.json) {
          return { text: readFileSync(record.report.jsonPath, 'utf8').trimEnd() };
        }
        return { text: readFileSync(record.report.markdownPath, 'utf8').trimEnd() };
      }
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      isError: true,
      text: options.json ? JSON.stringify({ error: message }, null, 2) : `error: ${message}`,
    };
  }
}
