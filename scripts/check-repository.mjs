#!/usr/bin/env node

import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const errors = [];
const readJson = (relativePath) => JSON.parse(readFileSync(path.join(root, relativePath), 'utf8'));
const rootPackage = readJson('package.json');
const packageLock = readJson('package-lock.json');
const runtimePackage = readJson('runtime/package.json');
const check = (condition, message) => { if (!condition) errors.push(message); };

check(rootPackage.private === true, 'root package must remain private');
check(rootPackage.name === 'ariadne-buddy', `unexpected root package name: ${rootPackage.name}`);
check(runtimePackage.name === 'ariadne-buddy-runtime', `unexpected runtime package name: ${runtimePackage.name}`);
check(/^\d+\.\d+\.\d+-beta\.\d+$/.test(rootPackage.version ?? ''), `invalid beta version: ${String(rootPackage.version)}`);
check(rootPackage.engines?.node === '>=24.15.0', 'Node.js engine floor changed unexpectedly');
check(rootPackage.version === runtimePackage.version, `version mismatch: root=${rootPackage.version}, runtime=${runtimePackage.version}`);
check(rootPackage.version === packageLock.version, `package-lock version mismatch: ${packageLock.version}`);
check(rootPackage.version === packageLock.packages?.['']?.version, 'package-lock root entry version mismatch');

const citation = readFileSync(path.join(root, 'CITATION.cff'), 'utf8');
const citationVersion = /^version:\s*['"]?([^'"\s]+)['"]?$/m.exec(citation)?.[1];
const citationDate = /^date-released:\s*['"]?([^'"\s]+)['"]?$/m.exec(citation)?.[1];
check(citationVersion === rootPackage.version, `citation version mismatch: ${String(citationVersion)}`);
const changelog = readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8');
check(changelog.includes(`## [${rootPackage.version}] - ${String(citationDate)}`), 'CHANGELOG release heading must match version and citation date');
for (const relativePath of ['README.md', 'README.zh-CN.md', 'runtime/README.md']) {
  check(readFileSync(path.join(root, relativePath), 'utf8').includes(rootPackage.version), `${relativePath} does not identify version ${rootPackage.version}`);
}
const adapter = readFileSync(path.join(root, 'runtime/backend/ariadne_cli.py'), 'utf8');
const adapterVersion = /^ADAPTER_VERSION\s*=\s*["']([^"']+)["']$/m.exec(adapter)?.[1];
check(adapterVersion === rootPackage.version, `adapter version mismatch: ${String(adapterVersion)}`);

const requiredFiles = [
  'CHANGELOG.md', 'CITATION.cff', 'CONTRIBUTING.md', 'LICENSE', 'README.md', 'README.zh-CN.md', 'SECURITY.md',
  'licenses/Ariadne-MIT.txt', 'licenses/THIRD_PARTY_NOTICES.md', 'licenses/SBOM.spdx.json',
  'build/logo.png', 'build/logo.svg', 'build/icon.ico', 'scripts/check-adapter.mjs',
  'runtime/backend/ariadne_cli.py', 'runtime/test-python/test_ariadne_cli.py',
  'runtime/scripts/check-theme-contract.mjs', 'runtime/scripts/check-desk-contract.mjs',
  'runtime/web/index.html', 'runtime/web/app.js', 'runtime/web/styles.css',
  'docs/RELEASE.md', 'docs/SCIENTIFIC_WORKFLOWS.md', 'docs/DISCOVERY_PROGRAMS.md', 'docs/RUNTIME_MIGRATION.md',
  'docs/DESIGN.md', 'docs/zh-CN/DESIGN.md', 'docs/KEYBOARD.md', 'docs/GLOSSARY.md', 'docs/zh-CN/GLOSSARY.md', 'docs/EXAMPLES.md',
  'docs/images/loop.svg', 'docs/logo.svg', 'scripts/make_readme_logo.py',
];
for (const relativePath of requiredFiles) check(existsSync(path.join(root, relativePath)), `required file missing: ${relativePath}`);

const ignoreRules = new Set(readFileSync(path.join(root, '.gitignore'), 'utf8').split(/\r?\n/).map((line) => line.trim()).filter(Boolean));
for (const rule of ['/.ariadne/', '/ariadne-data/', '**/ariadne-jobs/', '/mcp.json', '/server.token', '/.tmp/']) {
  check(ignoreRules.has(rule), `.gitignore must exclude runtime path: ${rule}`);
}

const markdownFiles = [
  'README.md', 'README.zh-CN.md', 'CHANGELOG.md', 'CONTRIBUTING.md', 'SECURITY.md',
  ...markdownFilesUnder('docs'), 'runtime/README.md', ...markdownFilesUnder('runtime/skills'),
  ...markdownFilesUnder('runtime/plugins'), 'runtime/theme/RESEARCH.md',
].sort();
for (const relativePath of markdownFiles) validateMarkdown(relativePath);

const skillsRoot = path.join(root, 'runtime/skills');
const skillNames = [];
for (const entry of readdirSync(skillsRoot, { withFileTypes: true })) {
  if (!entry.isDirectory()) continue;
  const relativePath = path.join('runtime/skills', entry.name, 'SKILL.md');
  const absolutePath = path.join(root, relativePath);
  if (!existsSync(absolutePath)) continue;
  const text = readFileSync(absolutePath, 'utf8');
  const frontmatter = /^---\n([\s\S]*?)\n---\n/.exec(text)?.[1];
  const name = /^name:\s*(.+)$/m.exec(frontmatter ?? '')?.[1]?.trim();
  const description = /^description:\s*(.+)$/m.exec(frontmatter ?? '')?.[1]?.trim();
  check(name !== undefined && name !== '', `${relativePath}: missing skill name`);
  check(description !== undefined && description !== '', `${relativePath}: missing skill description`);
  if (name !== undefined) skillNames.push(name);
}
check(skillNames.includes('ariadne'), 'ariadne skill is missing');
check(skillNames.includes('ariadne-campaign'), 'ariadne-campaign skill is missing');
check(new Set(skillNames).size === skillNames.length, 'skill names must be unique');

for (const resource of rootPackage.build?.extraResources ?? []) {
  check(existsSync(path.join(root, resource.from)), `packaged resource source missing: ${resource.from}`);
}
for (const file of ['cli.mjs', 'mcp-server.mjs', 'job-runner.mjs']) {
  check(existsSync(path.join(root, 'runtime/dist', file)), `built runtime file missing: ${file}; run npm run build:runtime`);
}
for (const destination of [
  'licenses/ARIADNE_BUDDY_LICENSE', 'licenses/ARIADNE_UPSTREAM_LICENSE', 'licenses/THIRD_PARTY_NOTICES.md',
  'licenses/SBOM.spdx.json', 'licenses/ELECTRON_LICENSE', 'licenses/ELECTRON_THIRD_PARTY_NOTICES.html',
]) {
  check((rootPackage.build?.extraResources ?? []).some((resource) => resource.to === destination), `packaged license resource missing: ${destination}`);
}

const generatedMark = path.join(root, 'runtime/web/ariadne-logo.svg');
if (existsSync(generatedMark)) check(sha256(generatedMark) === sha256(path.join(root, 'build/logo.svg')), 'generated Web mark differs from build/logo.svg');

validateTrackedFiles();
if (errors.length > 0) {
  for (const error of errors) process.stderr.write(`repository check: ${error}\n`);
  process.exit(1);
}
process.stdout.write(`repository check: ok (${String(skillNames.length)} skills, ${String(markdownFiles.length)} Markdown files, native runtime only)\n`);

function markdownFilesUnder(relativeDirectory) {
  const found = [];
  const visit = (directory) => {
    for (const entry of readdirSync(path.join(root, directory), { withFileTypes: true })) {
      const relativePath = path.join(directory, entry.name);
      if (entry.isDirectory()) visit(relativePath);
      else if (entry.isFile() && entry.name.endsWith('.md')) found.push(relativePath);
    }
  };
  visit(relativeDirectory);
  return found;
}

function validateMarkdown(relativePath) {
  const absolutePath = path.join(root, relativePath);
  const text = readFileSync(absolutePath, 'utf8');
  check(text.split('```').length % 2 === 1, `${relativePath}: unbalanced code fences`);
  for (const match of text.matchAll(/\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
    const target = match[1] ?? '';
    if (target.startsWith('#') || target.startsWith('mailto:') || /^[a-z][a-z0-9+.-]*:\/\//i.test(target)) continue;
    const withoutFragment = (target.split('#', 1)[0] ?? '').split('?', 1)[0] ?? '';
    if (withoutFragment === '') continue;
    let decoded;
    try { decoded = decodeURIComponent(withoutFragment); } catch { errors.push(`${relativePath}: invalid URL encoding in ${target}`); continue; }
    check(existsSync(path.resolve(path.dirname(absolutePath), decoded)), `${relativePath}: broken local link ${target}`);
  }
}

function validateTrackedFiles() {
  const result = spawnSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (result.status !== 0) { errors.push('could not list tracked files'); return; }
  const runtimeDirectory = /(^|\/)(?:\.ariadne|ariadne-data|ariadne-jobs)(?:\/|$)/;
  for (const tracked of result.stdout.split('\0').filter(Boolean)) {
    if (!existsSync(path.join(root, tracked))) continue;
    check(!tracked.startsWith('engine/'), `obsolete vendored engine file is still tracked: ${tracked}`);
    check(!runtimeDirectory.test(tracked), `runtime data must not be tracked: ${tracked}`);
  }
}

function sha256(file) {
  return createHash('sha256').update(readFileSync(file)).digest('hex');
}
