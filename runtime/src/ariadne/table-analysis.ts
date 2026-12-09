import { createHash, randomUUID } from 'node:crypto';
import {
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readSync,
  realpathSync,
  renameSync,
  rmSync,
} from 'node:fs';
import path from 'node:path';

import { z } from 'zod';

import { atomicWriteJson, atomicWriteText } from '../fs-utils';

const MAX_BYTES = 8 * 1024 * 1024;
const MAX_ROWS = 100_000;
const MAX_COLUMNS = 128;
const MAX_GROUPS = 100;
const MAX_LABEL_LENGTH = 256;
const DECIMAL = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;

const columnName = z.string().trim().min(1).max(MAX_LABEL_LENGTH);
export const tableAnalysisInput = z.strictObject({
  inputFile: z.string().trim().min(1).max(4096).describe('CSV or TSV file path relative to the current project.'),
  valueColumn: columnName.optional().describe('Column of numeric measurements. Leave out to inspect the table before analysis.'),
  groupColumn: columnName.optional().describe('Optional column of group labels for the numeric summary.'),
  question: z.string().trim().min(1).max(2_000).optional().describe('Research objective to retain in the analysis report.'),
});

type TableAnalysisInput = z.infer<typeof tableAnalysisInput>;
type TableFormat = 'csv' | 'tsv';

interface MeasuredRows {
  values: number[];
  missing: number;
  invalid: number;
}

const LIMITATIONS = [
  'Each statistic describes the numeric values in the supplied rows. Consider the sampling unit and study design before drawing inferences.',
  'The reader skips empty lines between records and trims surrounding whitespace from column and group names.',
  'Empty cells are counted as missing. Other values that fail finite decimal parsing are counted as invalid.',
  'Statistics use valid numeric cells only. Empty group labels are reported together as a separate group.',
  'Sample SD uses the n − 1 denominator. An em dash indicates an unavailable statistic, including a sample SD outside the finite numeric range.',
] as const;

export function runTableAnalysis(input: TableAnalysisInput, workDir: string) {
  const root = realpathSync(workDir);
  if (!lstatSync(root).isDirectory()) throw new Error('The current project must be a directory.');
  if (input.groupColumn !== undefined && input.valueColumn === undefined) {
    throw new Error('Choose a numeric value column to summarize by group.');
  }

  const file = projectFile(root, input.inputFile);
  const extension = path.extname(file).toLowerCase();
  if (extension !== '.csv' && extension !== '.tsv') throw new Error('Choose a .csv or .tsv project file.');
  const format = extension === '.csv' ? 'csv' : 'tsv';
  const bytes = readTableFile(file);
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new Error('The table must be encoded as UTF-8.');
  }
  if (text.includes('\0')) throw new Error('The table contains a null byte.');

  let columns: string[] = [];
  let rowCount = 0;
  let valueIndex = -1;
  let groupIndex = -1;
  const overall: MeasuredRows = newMeasurements();
  const groups = new Map<string | null, MeasuredRows>();

  visitTableRows(text, format, (row, recordNumber) => {
    if (recordNumber === 1) {
      columns = row.map((column) => column.trim());
      if (columns.some((column) => column.length === 0 || column.length > MAX_LABEL_LENGTH)) {
        throw new Error(`Use nonempty column names with at most ${MAX_LABEL_LENGTH} characters.`);
      }
      if (new Set(columns).size !== columns.length) throw new Error('Use unique column names.');
      if (input.valueColumn !== undefined) valueIndex = columnIndex(columns, input.valueColumn);
      if (input.groupColumn !== undefined) groupIndex = columnIndex(columns, input.groupColumn);
      return;
    }

    if (row.length !== columns.length) {
      throw new Error(`Record ${recordNumber} has ${row.length} columns. Expected ${columns.length}.`);
    }
    rowCount += 1;
    if (valueIndex < 0) return;

    const raw = row[valueIndex]!.trim();
    const value = DECIMAL.test(raw) ? Number(raw) : Number.NaN;
    addMeasurement(overall, raw, value);
    if (groupIndex >= 0) {
      const label = row[groupIndex]!.trim() || null;
      if (label !== null && label.length > MAX_LABEL_LENGTH) {
        throw new Error(`Group labels must have at most ${MAX_LABEL_LENGTH} characters.`);
      }
      let group = groups.get(label);
      if (group === undefined) {
        if (groups.size >= MAX_GROUPS) throw new Error(`Group count exceeds ${MAX_GROUPS}. Choose a categorical column.`);
        group = newMeasurements();
        groups.set(label, group);
      }
      addMeasurement(group, raw, value);
    }
  });

  if (columns.length === 0) throw new Error('The table needs a header row.');
  const source = {
    path: path.relative(root, file),
    sha256: createHash('sha256').update(bytes).digest('hex'),
    bytes: bytes.byteLength,
    format,
  };
  const table = { source, columns, rowCount };
  if (input.valueColumn === undefined) return { mode: 'inspect' as const, ...table };

  return publishReport(root, {
    mode: 'analysis' as const,
    schemaVersion: 1,
    ...table,
    settings: { valueColumn: input.valueColumn, groupColumn: input.groupColumn, question: input.question },
    overall: summarize(overall),
    groups: [...groups.entries()].map(([group, measurements]) => ({ group, ...summarize(measurements) })),
    limitations: LIMITATIONS,
  });
}

function projectFile(root: string, relativePath: string): string {
  if (path.isAbsolute(relativePath) || path.win32.isAbsolute(relativePath) || relativePath.startsWith('~') ||
    /^[a-z][a-z0-9+.-]*:/i.test(relativePath)) {
    throw new Error('Choose a local file using a path relative to the current project.');
  }
  const file = path.resolve(root, relativePath);
  const relative = path.relative(root, file);
  if (relative === '' || relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
    throw new Error('Choose a file inside the current project.');
  }
  return file;
}

function readTableFile(file: string): Buffer {
  const before = lstatSync(file, { bigint: true, throwIfNoEntry: false });
  if (before === undefined) throw new Error('The project table was not found.');
  if (!before.isFile() || realpathSync(file) !== file) throw new Error('Choose a regular project file without symbolic links.');
  const fd = openSync(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const stat = fstatSync(fd, { bigint: true });
    if (!stat.isFile() || stat.dev !== before.dev || stat.ino !== before.ino) {
      throw new Error('The project file changed while it was opening. Retry when it is stable.');
    }
    if (stat.size > MAX_BYTES) throw new Error('The project table exceeds the 8 MiB size limit.');
    const buffer = Buffer.alloc(MAX_BYTES + 1);
    let length = 0;
    while (length < buffer.length) {
      const count = readSync(fd, buffer, length, buffer.length - length, null);
      if (count === 0) break;
      length += count;
    }
    if (length > MAX_BYTES) throw new Error('The project table exceeds the 8 MiB size limit.');
    const after = fstatSync(fd, { bigint: true });
    if (BigInt(length) !== stat.size || after.size !== stat.size ||
      after.mtimeNs !== stat.mtimeNs || after.ctimeNs !== stat.ctimeNs) {
      throw new Error('The project table changed while it was reading. Retry when it is stable.');
    }
    return buffer.subarray(0, length);
  } finally {
    closeSync(fd);
  }
}

function columnIndex(columns: readonly string[], name: string): number {
  const index = columns.indexOf(name);
  if (index < 0) throw new Error(`The selected column ${JSON.stringify(name)} is absent from the table header.`);
  return index;
}

function visitTableRows(text: string, format: TableFormat, visit: (row: string[], recordNumber: number) => void): void {
  const delimiter = format === 'csv' ? ',' : '\t';
  const boundary = format === 'csv' ? /[",\r\n]/g : /["\t\r\n]/g;
  let row: string[] = [];
  let recordNumber = 0;
  let offset = 0;

  while (offset < text.length || row.length > 0) {
    const start = offset;
    const quoted = text[start] === '"';
    if (quoted) {
      offset = endOfQuotedField(text, start, recordNumber + 1);
      row.push(text.slice(start + 1, offset - 1).replaceAll('""', '"'));
    } else {
      boundary.lastIndex = offset;
      offset = boundary.exec(text)?.index ?? text.length;
      row.push(text.slice(start, offset));
    }
    if (row.length > MAX_COLUMNS) throw new Error(`Table exceeds ${MAX_COLUMNS} columns.`);
    const separator = text[offset];
    if (separator === delimiter) {
      offset++;
      continue;
    }
    if (separator !== '\r' && separator !== '\n' && separator !== undefined) {
      throw new Error(`Unexpected text or quote in record ${recordNumber + 1}.`);
    }
    if (row.length > 1 || start !== offset) {
      recordNumber++;
      if (recordNumber > MAX_ROWS + 1) throw new Error(`Table exceeds ${MAX_ROWS} data rows.`);
      visit(row, recordNumber);
    }
    row = [];
    offset += separator === '\r' && text[offset + 1] === '\n' ? 2 : 1;
  }
}

function endOfQuotedField(text: string, start: number, recordNumber: number): number {
  let quote = text.indexOf('"', start + 1);
  while (quote !== -1 && text[quote + 1] === '"') {
    quote = text.indexOf('"', quote + 2);
  }
  if (quote === -1) throw new Error(`Unclosed quoted field in record ${recordNumber}.`);
  return quote + 1;
}

function newMeasurements(): MeasuredRows {
  return { values: [], missing: 0, invalid: 0 };
}

function addMeasurement(measurements: MeasuredRows, raw: string, value: number): void {
  if (raw === '') measurements.missing++;
  else if (!Number.isFinite(value)) measurements.invalid++;
  else measurements.values.push(value);
}

function summarize(measurements: MeasuredRows) {
  const { values, missing, invalid } = measurements;
  const validCount = values.length;
  const rowCount = validCount + missing + invalid;
  values.sort((a, b) => a - b);
  const min = values[0] ?? null;
  const max = values.at(-1) ?? null;
  let mean: number | null = null;
  let median: number | null = null;
  let sampleSd: number | null = null;
  if (min !== null && max !== null) {
    const low = values[Math.floor((validCount - 1) / 2)]!;
    const high = values[Math.floor(validCount / 2)]!;
    median = low === high ? low : low / 2 + high / 2;
    const scale = Math.max(Math.abs(min), Math.abs(max)) || 1;
    let scaledMean = 0;
    let scaledSquares = 0;
    for (const [index, value] of values.entries()) {
      const scaled = value / scale;
      const difference = scaled - scaledMean;
      scaledMean += difference / (index + 1);
      scaledSquares += difference * (scaled - scaledMean);
    }
    mean = Math.max(min, Math.min(max, scaledMean * scale));
    if (validCount > 1) {
      const deviation = Math.sqrt(Math.max(0, scaledSquares) / (validCount - 1)) * scale;
      if (Number.isFinite(deviation)) sampleSd = deviation;
    }
  }
  return { rowCount, validCount, missingCount: missing, invalidCount: invalid, mean, median, sampleSd, min, max };
}

type ReportData = {
  readonly source: { readonly path: string; readonly sha256: string };
  readonly settings: { readonly valueColumn: string; readonly groupColumn?: string; readonly question?: string };
  readonly overall: ReturnType<typeof summarize>;
  readonly groups: readonly ({ readonly group: string | null } & ReturnType<typeof summarize>)[];
  readonly limitations: readonly string[];
};

function publishReport<T extends ReportData>(root: string, report: T) {
  const outputParent = path.join(root, 'analysis');
  try {
    mkdirSync(outputParent, { mode: 0o700 });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
  }
  if (!lstatSync(outputParent).isDirectory() || realpathSync(outputParent) !== outputParent) {
    throw new Error('The project analysis output path must be a regular directory without symbolic links.');
  }

  const stage = mkdtempSync(path.join(outputParent, '.ariadne-stage-'));
  const directory = path.join(outputParent, `ariadne-${randomUUID()}`);
  const artifacts = {
    markdown: path.relative(root, path.join(directory, 'report.md')),
    json: path.relative(root, path.join(directory, 'report.json')),
  };
  const result = { ...report, artifacts };
  try {
    atomicWriteText(path.join(stage, 'report.md'), renderReport(result));
    atomicWriteJson(path.join(stage, 'report.json'), result);
    renameSync(stage, directory);
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
  return result;
}

function renderReport(report: ReportData): string {
  const row = (label: string, summary: ReturnType<typeof summarize>) => {
    const format = (value: number | null) => value === null ? '—' : String(Number(value.toPrecision(8)));
    const { rowCount, validCount, missingCount, invalidCount, mean, median, sampleSd, min, max } = summary;
    return `| ${markdownText(label)} | ${rowCount} | ${validCount} | ${missingCount} | ${invalidCount} | ${format(mean)} | ${format(median)} | ${format(sampleSd)} | ${format(min)} | ${format(max)} |`;
  };
  return [
    '# Table analysis',
    '',
    ...(report.settings.question === undefined ? [] : [markdownText(report.settings.question), '']),
    `- Source file ${markdownText(report.source.path)}`,
    `- Source SHA-256 \`${report.source.sha256}\``,
    `- Numeric column ${markdownText(report.settings.valueColumn)}`,
    ...(report.settings.groupColumn === undefined ? [] : [`- Group column ${markdownText(report.settings.groupColumn)}`]),
    '',
    '| Scope | Rows | Valid | Missing | Invalid | Mean | Median | Sample SD | Min | Max |',
    '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
    row('All rows', report.overall),
    ...report.groups.map((group) => row(group.group ?? '(missing label)', group)),
    '',
    '## Interpretation',
    '',
    ...report.limitations.map((limitation) => `- ${limitation}`),
    '- Review the source, units, and missing values before using these summaries in a scientific claim.',
    '',
  ].join('\n');
}

function markdownText(value: string): string {
  return value.replaceAll(/\s+/g, ' ')
    .replaceAll(/[\\\u0060*_[\]{}()#+.!|~-]/g, '\\$&')
    // oxlint-disable-next-line no-control-regex -- HTML escaping must remove control characters.
    .replaceAll(/[&<>"'\u0000-\u001F\u007F]/g, (character) => `&#${character.codePointAt(0)};`);
}
