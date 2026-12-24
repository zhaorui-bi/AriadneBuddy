import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { CliArgumentError, parseCliInvocation } from '../src/cli-args';
import { runCampaignCommand } from '../src/campaigns/cli';

describe('CLI argument parsing and campaign commands', () => {
  it('forwards launch options to tui and chat including --session', () => {
    expect(parseCliInvocation(['tui', '--home', '/tmp/h', '--model', 'zai/glm-4.6', '--workdir', '/tmp/w', '--permission', 'manual', '--session', 'sess_12345678'])).toEqual({
      kind: 'tui',
      homeDir: '/tmp/h',
      model: 'zai/glm-4.6',
      workDir: '/tmp/w',
      permission: 'manual',
      sessionId: 'sess_12345678',
    });
    expect(parseCliInvocation(['run', '--session', 'sess_12345678', '--json', 'Analyze', 'hits'])).toMatchObject({
      kind: 'run',
      sessionId: 'sess_12345678',
      json: true,
      prompt: 'Analyze hits',
    });
  });

  it('parses campaign subcommands and rejects invalid flags', () => {
    expect(parseCliInvocation(['campaign', 'list', '--json'])).toMatchObject({ kind: 'campaign', action: 'list', json: true });
    expect(parseCliInvocation(['campaign', 'create', '--input', 'brief.json', '--start'])).toMatchObject({
      kind: 'campaign', action: 'create', inputFile: 'brief.json', start: true, json: false,
    });
    expect(parseCliInvocation(['campaign', 'approve', '--id', 'campaign_0123456789abcdef01234567', '--action', 'proceed_without_esm', '--reason', 'No GPU'])).toMatchObject({
      kind: 'campaign',
      action: 'approve',
      campaignId: 'campaign_0123456789abcdef01234567',
      gateAction: 'proceed_without_esm',
      reason: 'No GPU',
    });
    expect(() => parseCliInvocation(['campaign', 'create'])).toThrow(CliArgumentError);
    expect(() => parseCliInvocation(['campaign', 'status'])).toThrow(CliArgumentError);
    expect(() => parseCliInvocation(['campaign', 'cancel', '--id', 'abc', '--action', 'approve'])).toThrow(CliArgumentError);
  });

  it('executes campaign CLI lifecycle commands (create, list, status, cancel)', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'ariadne-cli-campaign-'));
    const home = path.join(root, 'home');
    const work = path.join(root, 'work');
    mkdirSync(home, { recursive: true });
    mkdirSync(work, { recursive: true });
    const briefPath = path.join(work, 'brief.json');
    writeFileSync(briefPath, JSON.stringify({
      name: 'CLI campaign test',
      organism: 'coral',
      compoundClass: 'diterpenes',
      enzymeRole: 'TPS',
      pathwayType: 'clustered',
      sourceCompartments: ['host'],
      inputProteins: ['proteins.faa'],
      queryHmm: 'query.hmm',
      referenceDir: 'references',
      budget: { maxJobs: 4, maxWallMinutes: 15 },
    }));
    const ctx = { homeDir: home, jobsRoot: path.join(root, 'jobs'), env: { ...process.env, ARIADNE_HOME: home, ARIADNE_WORKDIR: work } };
    try {
      const created = await runCampaignCommand({ action: 'create', inputFile: 'brief.json', json: true }, ctx, home);
      expect(created.isError).toBeUndefined();
      const createdJson = JSON.parse(created.text) as { id: string; status: string };
      expect(createdJson.status).toBe('draft');

      const listed = await runCampaignCommand({ action: 'list', json: true }, ctx, home);
      const listJson = JSON.parse(listed.text) as { campaigns: { id: string }[] };
      expect(listJson.campaigns.map((item) => item.id)).toContain(createdJson.id);

      const status = await runCampaignCommand({ action: 'status', campaignId: createdJson.id, json: false }, ctx, home);
      expect(status.text).toContain('CLI campaign test');

      const cancelled = await runCampaignCommand({ action: 'cancel', campaignId: createdJson.id, reason: 'Done testing', json: true }, ctx, home);
      expect((JSON.parse(cancelled.text) as { status: string }).status).toBe('cancelled');
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
