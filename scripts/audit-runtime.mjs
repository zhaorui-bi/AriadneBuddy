#!/usr/bin/env node

import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const result = spawnSync('npm', ['audit', '--json'], {
  cwd: root,
  encoding: 'utf8',
  maxBuffer: 32 * 1024 * 1024,
  stdio: ['ignore', 'pipe', 'pipe'],
});
if (result.error !== undefined) {
  process.stderr.write(`runtime dependency audit: could not start npm: ${result.error.message}\n`);
  process.exit(1);
}
let report;
try { report = JSON.parse(result.stdout); }
catch {
  process.stderr.write(`runtime dependency audit: npm returned an unreadable report: ${result.stderr.trim() || result.stdout.trim()}\n`);
  process.exit(1);
}
const vulnerabilities = report.vulnerabilities ?? {};
const entries = Object.values(vulnerabilities);
if (entries.length > 0) {
  process.stderr.write(`runtime dependency audit: ${String(entries.length)} vulnerable packages found\n`);
  for (const entry of entries) {
    process.stderr.write(`${entry.severity}: ${entry.name} — ${entry.title ?? 'vulnerability'}\n`);
    for (const via of entry.via ?? []) {
      if (typeof via === 'string') process.stderr.write(`  ${via}\n`);
      else if (via.title !== undefined) process.stderr.write(`  ${via.title}\n`);
    }
  }
  process.exit(1);
}
process.stdout.write('runtime dependency audit: ok\n');
