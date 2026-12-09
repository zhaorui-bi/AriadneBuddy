#!/usr/bin/env node

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outputPath = path.join(root, 'licenses', 'SBOM.spdx.json');
const checkOnly = process.argv.includes('--check');
const rootPackage = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
const lock = JSON.parse(readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
const citation = readFileSync(path.join(root, 'CITATION.cff'), 'utf8');
const releaseDate = /^date-released:\s*["']?([^"'\s]+)["']?$/m.exec(citation)?.[1] ?? '1970-01-01';
const versionRef = `v${rootPackage.version}`;
const shipped = new Set([
  'node_modules/electron',
  'node_modules/@fontsource-variable/cormorant-garamond',
  'node_modules/@fontsource-variable/noto-serif-sc',
]);
const packages = [];

packages.push({
  SPDXID: 'SPDXRef-AriadneBuddy',
  name: rootPackage.name,
  versionInfo: rootPackage.version,
  downloadLocation: `${rootPackage.repository.url}#${versionRef}`,
  filesAnalyzed: false,
  primaryPackagePurpose: 'APPLICATION',
  licenseConcluded: rootPackage.license,
  licenseDeclared: rootPackage.license,
  copyrightText: 'NOASSERTION',
  supplier: `Person: ${authorName(rootPackage.author)}`,
  homepage: rootPackage.homepage,
  externalRefs: [purlRef(`pkg:github/zhaorui-bi/AriadneBuddy@${rootPackage.version}`)],
});

for (const [relativePath, entry] of Object.entries(lock.packages ?? {})) {
  if (!relativePath.startsWith('node_modules/')) continue;
  if (entry.dev === true && !shipped.has(relativePath)) continue;
  const manifestPath = path.join(root, relativePath, 'package.json');
  if (!existsSync(manifestPath)) continue;
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const name = String(manifest.name ?? relativePath);
  const version = String(manifest.version ?? entry.version ?? 'unknown');
  const identity = JSON.stringify([name, version, entry.resolved ?? '']);
  const digest = createHash('sha256').update(identity).digest('hex').slice(0, 16);
  packages.push({
    SPDXID: `SPDXRef-Package-${spdxToken(name)}-${spdxToken(version)}-${digest}`,
    name,
    versionInfo: version,
    downloadLocation: entry.resolved ?? 'NOASSERTION',
    filesAnalyzed: false,
    primaryPackagePurpose: 'LIBRARY',
    licenseConcluded: licenseText(manifest.license ?? manifest.licenses) || 'NOASSERTION',
    licenseDeclared: licenseText(manifest.license ?? manifest.licenses) || 'NOASSERTION',
    copyrightText: 'NOASSERTION',
    supplier: authorName(manifest.author) ? `Person: ${authorName(manifest.author)}` : 'NOASSERTION',
    homepage: homepage(manifest),
    externalRefs: [purlRef(npmPurl(name, version))],
  });
}

packages.push({
  SPDXID: 'SPDXRef-Upstream-Ariadne-0e39908',
  name: 'Ariadne',
  versionInfo: '0e39908',
  downloadLocation: 'https://github.com/zhaorui-bi/Ariadne/tree/0e3990817946f1786828fabbfa9ba4bc06af96e8',
  filesAnalyzed: false,
  primaryPackagePurpose: 'OTHER',
  licenseConcluded: 'MIT',
  licenseDeclared: 'MIT',
  copyrightText: 'Copyright (c) 2026 ElijahMoulton',
  supplier: 'Person: ElijahMoulton',
  homepage: 'https://github.com/zhaorui-bi/Ariadne',
  externalRefs: [purlRef('pkg:github/zhaorui-bi/Ariadne@0e39908')],
  comment: 'External backend compatibility target; Ariadne-derived brand assets are included, but the Ariadne Python source and datasets are not.',
});

packages.sort((left, right) => left.SPDXID.localeCompare(right.SPDXID));
const document = {
  spdxVersion: 'SPDX-2.3',
  dataLicense: 'CC0-1.0',
  SPDXID: 'SPDXRef-DOCUMENT',
  name: `AriadneBuddy ${rootPackage.version}`,
  documentNamespace: `https://github.com/zhaorui-bi/AriadneBuddy/releases/tag/${versionRef}/SBOM.spdx.json`,
  creationInfo: {
    created: `${releaseDate}T00:00:00Z`,
    creators: ['Organization: AriadneBuddy contributors', 'Tool: scripts/generate-sbom.mjs'],
    comment: 'Production dependency graph for the Ariadne-native runtime, Electron, self-hosted fonts, and Ariadne compatibility metadata.',
  },
  packages,
  relationships: [
    { spdxElementId: 'SPDXRef-DOCUMENT', relationshipType: 'DESCRIBES', relatedSpdxElement: 'SPDXRef-AriadneBuddy' },
    ...packages.filter((entry) => entry.SPDXID !== 'SPDXRef-AriadneBuddy').map((entry) => ({
      spdxElementId: 'SPDXRef-AriadneBuddy', relationshipType: 'CONTAINS', relatedSpdxElement: entry.SPDXID,
    })),
  ],
};
const content = `${JSON.stringify(document, null, 2)}\n`;
if (checkOnly) {
  if (!existsSync(outputPath) || readFileSync(outputPath, 'utf8') !== content) fail('SBOM.spdx.json is stale; run npm run licenses');
  process.stdout.write(`SPDX SBOM: current (${String(packages.length)} packages)\n`);
} else {
  mkdirSync(path.dirname(outputPath), { recursive: true });
  writeFileSync(outputPath, content, 'utf8');
  process.stdout.write(`SPDX SBOM: wrote licenses/SBOM.spdx.json (${String(packages.length)} packages)\n`);
}

function purlRef(locator) { return { referenceCategory: 'PACKAGE-MANAGER', referenceType: 'purl', referenceLocator: locator }; }
function npmPurl(name, version) {
  if (!name.startsWith('@')) return `pkg:npm/${name}@${version}`;
  const [scope, packageName] = name.split('/');
  return `pkg:npm/${encodeURIComponent(scope ?? '')}/${packageName}@${version}`;
}
function spdxToken(value) { return String(value).replaceAll(/[^A-Za-z0-9.-]/g, '-'); }
function licenseText(value) {
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return value.map(licenseText).filter(Boolean).join(' OR ');
  if (value !== null && typeof value === 'object') return String(value.type ?? value.name ?? '');
  return '';
}
function authorName(value) {
  if (typeof value === 'string') return value;
  if (value !== null && typeof value === 'object') return String(value.name ?? '');
  return '';
}
function homepage(manifest) { return String(manifest.homepage ?? manifest.repository?.url ?? '').replace(/^git\+/, '').replace(/\.git$/, ''); }
function fail(message) { process.stderr.write(`SPDX SBOM: ${message}\n`); process.exit(1); }
