import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import process from 'node:process';

declare const __ARIADNE_VERSION__: string | undefined;

let cachedPackageRoot: string | undefined;
let cachedPackageVersion: string | undefined;

export function resolveUserPath(value: string): string {
  const trimmed = value.trim();
  if (trimmed === '~') return homedir();
  if (trimmed.startsWith('~/') || trimmed.startsWith('~\\')) return path.resolve(homedir(), trimmed.slice(2));
  return path.resolve(trimmed);
}

export function resolveAriadneHome(env: NodeJS.ProcessEnv = process.env): string {
  const explicit = env['ARIADNE_HOME']?.trim();
  return explicit === undefined || explicit === '' ? path.join(homedir(), '.ariadne') : resolveUserPath(explicit);
}

export function findPackageRoot(): string {
  if (cachedPackageRoot !== undefined) return cachedPackageRoot;
  let dir = import.meta.dirname;
  for (;;) {
    const manifest = path.join(dir, 'package.json');
    if (existsSync(manifest)) {
      try {
        const pkg = JSON.parse(readFileSync(manifest, 'utf8')) as { name?: string };
        if (pkg.name === 'ariadne-buddy-runtime' || pkg.name === 'ariadne-buddy') {
          cachedPackageRoot = dir;
          return dir;
        }
      } catch { /* Keep walking. */ }
    }
    if (existsSync(path.join(dir, 'dist', 'mcp-server.mjs')) && existsSync(path.join(dir, 'skills'))) {
      cachedPackageRoot = dir;
      return dir;
    }
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  throw new Error('could not locate the AriadneBuddy runtime package root');
}

export function packageVersion(): string {
  if (cachedPackageVersion !== undefined) return cachedPackageVersion;
  try {
    const manifest = JSON.parse(readFileSync(path.join(findPackageRoot(), 'package.json'), 'utf8')) as { version: string };
    cachedPackageVersion = manifest.version;
  } catch {
    cachedPackageVersion = typeof __ARIADNE_VERSION__ === 'string' ? __ARIADNE_VERSION__ : '0.0.0-unknown';
  }
  return cachedPackageVersion;
}

export function monorepoRoot(): string {
  return path.resolve(findPackageRoot(), '..');
}

export function defaultWebAssetsDir(): string {
  return path.join(findPackageRoot(), 'web');
}

export function skillsDir(): string {
  return path.join(findPackageRoot(), 'skills');
}

export function builtinPluginsDir(): string {
  return path.join(findPackageRoot(), 'plugins');
}
