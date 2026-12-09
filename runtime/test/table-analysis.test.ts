import { existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { runTableAnalysis } from '../src/ariadne/table-analysis';

let project: string;

beforeEach(() => {
  project = mkdtempSync(path.join(tmpdir(), 'ariadne-table-'));
});

afterEach(() => {
  rmSync(project, { recursive: true, force: true });
});

describe('local table analysis', () => {
  it('handles quoted CSV, separates exclusions, and saves reproducible reports', () => {
    const input = 'group,reading,note\r\n"set,A",10,"one\ntwo"\r\n"set,A",12,\r\n"set,A",,\r\n,invalid,\r\n';
    writeFileSync(path.join(project, 'measurements.csv'), input);

    const inspection = runTableAnalysis({ inputFile: 'measurements.csv' }, project);
    expect(inspection).toMatchObject({ mode: 'inspect', columns: ['group', 'reading', 'note'], rowCount: 4 });
    expect(existsSync(path.join(project, 'analysis'))).toBe(false);

    const settings = { inputFile: 'measurements.csv', valueColumn: 'reading', groupColumn: 'group' };
    const result = runTableAnalysis(settings, project);
    if (result.mode !== 'analysis') throw new Error('Expected a saved analysis');
    expect(result.overall).toMatchObject({ rowCount: 4, validCount: 2, missingCount: 1, invalidCount: 1, mean: 11, median: 11 });
    expect(result.overall.sampleSd).toBeCloseTo(Math.SQRT2);
    expect(result.groups).toEqual(expect.arrayContaining([
      expect.objectContaining({ group: 'set,A', rowCount: 3 }),
      expect.objectContaining({ group: null, rowCount: 1, validCount: 0, sampleSd: null }),
    ]));
    const record = JSON.parse(readFileSync(path.join(project, result.artifacts.json), 'utf8'));
    expect(record.source).toEqual(inspection.source);
    expect(readFileSync(path.join(project, result.artifacts.markdown), 'utf8')).toContain(inspection.source.sha256);
    expect(readFileSync(path.join(project, settings.inputFile), 'utf8')).toBe(input);
    const repeated = runTableAnalysis(settings, project);
    if (repeated.mode !== 'analysis') throw new Error('Expected a second saved analysis');
    expect(repeated.artifacts.json).not.toBe(result.artifacts.json);
  });

  it('recognizes UTF-8 TSV with BOM and preserves a trailing empty value', () => {
    writeFileSync(path.join(project, 'measurements.tsv'), '\uFEFFgroup\treading\na\t0\nb\t');
    const result = runTableAnalysis({ inputFile: 'measurements.tsv', valueColumn: 'reading' }, project);
    if (result.mode !== 'analysis') throw new Error('Expected a saved analysis');
    expect(result.overall).toMatchObject({ validCount: 1, missingCount: 1, mean: 0, median: 0, sampleSd: null });
    expect(result.groups).toEqual([]);
  });

  it('rejects malformed tables and prevents reads and writes through symlinks', () => {
    writeFileSync(path.join(project, 'bad.csv'), 'group,reading\na,"unfinished\n');
    expect(() => runTableAnalysis({ inputFile: 'bad.csv', valueColumn: 'reading' }, project)).toThrow();
    expect(() => runTableAnalysis({ inputFile: '../outside.csv' }, project)).toThrow();
    expect(existsSync(path.join(project, 'analysis'))).toBe(false);

    writeFileSync(path.join(project, 'good.csv'), 'reading\n1\n');
    symlinkSync(path.join(project, 'good.csv'), path.join(project, 'linked.csv'));
    expect(() => runTableAnalysis({ inputFile: 'linked.csv' }, project)).toThrow();
    symlinkSync(project, path.join(project, 'analysis'));
    expect(() => runTableAnalysis({ inputFile: 'good.csv', valueColumn: 'reading' }, project)).toThrow();
  });
});
