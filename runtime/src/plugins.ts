import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { discoverSkills, type Skill } from './skills';

export interface PluginMcpServer {
  readonly name: string;
  readonly transport: 'stdio' | 'http' | 'sse';
  readonly command?: string;
  readonly args?: readonly string[];
  readonly url?: string;
  readonly cwd?: string;
  readonly env?: Readonly<Record<string, string>>;
}

export interface PluginManifest {
  readonly name: string;
  readonly version: string;
  readonly description: string;
  readonly skills?: readonly string[];
  readonly mcpServers?: Readonly<Record<string, PluginMcpServer>>;
  readonly commands?: readonly string[];
  readonly interface?: { readonly displayName?: string };
}

export interface PluginRecord {
  readonly id: string;
  readonly version: string;
  readonly description: string;
  readonly displayName: string;
  readonly source: string;
  readonly originalSource?: string;
  readonly enabled: boolean;
  readonly state: 'ok' | 'error';
  readonly skillCount: number;
  readonly mcpServerCount: number;
  readonly enabledMcpServerCount: number;
  readonly commandCount: number;
  readonly hookCount: number;
  readonly installed: boolean;
  readonly updateAvailable?: boolean;
  readonly tier?: string;
}

interface PluginStateFile {
  readonly plugins?: Readonly<Record<string, { readonly enabled?: boolean; readonly source?: string }>>;
}

function readJson(file: string): unknown {
  return JSON.parse(readFileSync(file, 'utf8')) as unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function readPluginManifest(directory: string): PluginManifest {
  const file = path.join(directory, 'ariadne.plugin.json');
  if (!existsSync(file)) throw new Error('Plugin manifest ariadne.plugin.json is missing.');
  const value = readJson(file);
  if (!isRecord(value) || typeof value['name'] !== 'string' || typeof value['version'] !== 'string' || typeof value['description'] !== 'string') {
    throw new Error('Plugin manifest must declare name, version, and description.');
  }
  return value as unknown as PluginManifest;
}

function stateFile(homeDir: string): string {
  return path.join(homeDir, 'plugins.json');
}

function readState(homeDir: string): PluginStateFile {
  const file = stateFile(homeDir);
  if (!existsSync(file)) return {};
  const value = readJson(file);
  return isRecord(value) ? value as PluginStateFile : {};
}

function writeState(homeDir: string, state: PluginStateFile): void {
  mkdirSync(homeDir, { recursive: true, mode: 0o700 });
  writeFileSync(stateFile(homeDir), `${JSON.stringify(state, null, 2)}\n`, { mode: 0o600 });
}

export function pluginSkills(directory: string, manifest: PluginManifest): Skill[] {
  const roots = manifest.skills?.length === 1 && manifest.skills?.[0] === './skills'
    ? [path.join(directory, 'skills')]
    : (manifest.skills ?? []).map((entry) => path.resolve(directory, entry));
  return discoverSkills(roots);
}

export function listPlugins(homeDir: string, bundledRoot: string): PluginRecord[] {
  const state = readState(homeDir).plugins ?? {};
  const records = new Map<string, PluginRecord>();
  for (const [id, entry] of Object.entries(state)) {
    const source = entry.source ?? path.join(homeDir, 'plugins', id);
    if (!existsSync(source)) continue;
    try {
      const manifest = readPluginManifest(source);
      const skills = pluginSkills(source, manifest);
      records.set(id, {
        id, version: manifest.version, description: manifest.description,
        displayName: manifest.interface?.displayName ?? manifest.name,
        source, originalSource: entry.source, enabled: entry.enabled !== false, state: 'ok',
        skillCount: skills.length, mcpServerCount: Object.keys(manifest.mcpServers ?? {}).length,
        enabledMcpServerCount: entry.enabled === false ? 0 : Object.keys(manifest.mcpServers ?? {}).length,
        commandCount: manifest.commands?.length ?? 0, hookCount: 0, installed: true,
      });
    } catch {
      records.set(id, {
        id, version: 'unknown', description: 'Plugin could not be loaded.', displayName: id,
        source, enabled: entry.enabled !== false, state: 'error', skillCount: 0, mcpServerCount: 0,
        enabledMcpServerCount: 0, commandCount: 0, hookCount: 0, installed: true,
      });
    }
  }
  if (existsSync(bundledRoot)) {
    for (const entry of readdirSync(bundledRoot, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const source = path.join(bundledRoot, entry.name);
      try {
        const manifest = readPluginManifest(source);
        if (records.has(manifest.name)) continue;
        const skills = pluginSkills(source, manifest);
        records.set(manifest.name, {
          id: manifest.name, version: manifest.version, description: manifest.description,
          displayName: manifest.interface?.displayName ?? manifest.name, source, enabled: false, state: 'ok',
          skillCount: skills.length, mcpServerCount: Object.keys(manifest.mcpServers ?? {}).length,
          enabledMcpServerCount: 0, commandCount: manifest.commands?.length ?? 0, hookCount: 0,
          installed: false, tier: 'official',
        });
      } catch { /* Ignore invalid bundled entries. */ }
    }
  }
  return [...records.values()];
}

export function installPlugin(homeDir: string, source: string): PluginRecord {
  const absolute = path.resolve(source);
  const manifest = readPluginManifest(absolute);
  const destination = path.join(homeDir, 'plugins', manifest.name);
  mkdirSync(path.dirname(destination), { recursive: true, mode: 0o700 });
  rmSync(destination, { recursive: true, force: true });
  cpSync(absolute, destination, { recursive: true });
  const state = readState(homeDir);
  writeState(homeDir, { ...state, plugins: { ...state.plugins, [manifest.name]: { enabled: true, source: absolute } } });
  return listPlugins(homeDir, path.join(homeDir, 'bundled-plugins')).find((entry) => entry.id === manifest.name)!;
}

export function setPluginEnabled(homeDir: string, id: string, enabled: boolean, bundledRoot: string): PluginRecord {
  const state = readState(homeDir);
  const current = listPlugins(homeDir, bundledRoot).find((entry) => entry.id === id);
  if (current === undefined) throw new Error(`Plugin ${id} is not available.`);
  writeState(homeDir, { ...state, plugins: { ...state.plugins, [id]: { enabled, source: current.installed ? current.source : undefined } } });
  return listPlugins(homeDir, bundledRoot).find((entry) => entry.id === id)!;
}

export function pluginContents(homeDir: string, id: string, bundledRoot: string): {
  readonly id: string;
  readonly skills: readonly { readonly name: string; readonly description: string }[];
  readonly mcpServers: readonly PluginMcpServer[];
} {
  const record = listPlugins(homeDir, bundledRoot).find((entry) => entry.id === id);
  if (record === undefined) throw new Error(`Plugin ${id} is not available.`);
  const manifest = readPluginManifest(record.source);
  return {
    id,
    skills: pluginSkills(record.source, manifest).map((skill) => ({ name: skill.name, description: skill.description })),
    mcpServers: Object.entries(manifest.mcpServers ?? {}).map(([name, server]) => ({ ...server, name })),
  };
}
