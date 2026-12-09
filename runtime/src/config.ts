import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { parse, stringify } from 'smol-toml';

export type ProviderType = 'openai' | 'openai_responses' | 'anthropic';

export interface ProviderConfig {
  readonly type: ProviderType;
  readonly base_url?: string;
  readonly api_key?: string;
  readonly api_key_env?: string;
}

export interface ModelConfig {
  readonly provider: string;
  readonly model: string;
  readonly max_context_size?: number;
  readonly max_output_size?: number;
  readonly display_name?: string;
  readonly capabilities?: readonly string[];
}

export interface AriadneConfig {
  readonly default_model?: string;
  readonly default_provider?: string;
  readonly providers?: Readonly<Record<string, ProviderConfig>>;
  readonly models?: Readonly<Record<string, ModelConfig>>;
  readonly extra_skill_dirs?: readonly string[];
}

export interface ConfigDiagnostics {
  readonly warnings: readonly string[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function normalizeConfig(value: unknown): AriadneConfig {
  if (!isRecord(value)) throw new Error('config.toml must contain a TOML table');
  const providers: Record<string, ProviderConfig> = {};
  if (value['providers'] !== undefined) {
    if (!isRecord(value['providers'])) throw new Error('providers must be a TOML table');
    for (const [name, entry] of Object.entries(value['providers'])) {
      if (!isRecord(entry)) throw new Error(`provider ${name} must be a TOML table`);
      const type = entry['type'];
      if (type !== 'openai' && type !== 'openai_responses' && type !== 'anthropic') {
        throw new Error(`provider ${name} has unsupported type ${String(type)}`);
      }
      providers[name] = {
        type,
        base_url: typeof entry['base_url'] === 'string' ? entry['base_url'] : undefined,
        api_key: typeof entry['api_key'] === 'string' ? entry['api_key'] : undefined,
        api_key_env: typeof entry['api_key_env'] === 'string' ? entry['api_key_env'] : undefined,
      };
    }
  }
  const models: Record<string, ModelConfig> = {};
  if (value['models'] !== undefined) {
    if (!isRecord(value['models'])) throw new Error('models must be a TOML table');
    for (const [alias, entry] of Object.entries(value['models'])) {
      if (!isRecord(entry)) throw new Error(`model ${alias} must be a TOML table`);
      if (typeof entry['provider'] !== 'string' || typeof entry['model'] !== 'string') {
        throw new Error(`model ${alias} must declare provider and model`);
      }
      models[alias] = {
        provider: entry['provider'],
        model: entry['model'],
        max_context_size: typeof entry['max_context_size'] === 'number' ? entry['max_context_size'] : undefined,
        max_output_size: typeof entry['max_output_size'] === 'number' ? entry['max_output_size'] : undefined,
        display_name: typeof entry['display_name'] === 'string' ? entry['display_name'] : undefined,
        capabilities: Array.isArray(entry['capabilities'])
          ? entry['capabilities'].filter((item): item is string => typeof item === 'string')
          : undefined,
      };
    }
  }
  return {
    default_model: typeof value['default_model'] === 'string' ? value['default_model'] : undefined,
    default_provider: typeof value['default_provider'] === 'string' ? value['default_provider'] : undefined,
    providers,
    models,
    extra_skill_dirs: Array.isArray(value['extra_skill_dirs'])
      ? value['extra_skill_dirs'].filter((item): item is string => typeof item === 'string')
      : undefined,
  };
}

export function readConfig(homeDir: string): AriadneConfig {
  const file = path.join(homeDir, 'config.toml');
  if (!existsSync(file)) return {};
  return normalizeConfig(parse(readFileSync(file, 'utf8')));
}

export function writeConfig(homeDir: string, config: AriadneConfig): void {
  mkdirSync(homeDir, { recursive: true, mode: 0o700 });
  const file = path.join(homeDir, 'config.toml');
  const temporary = `${file}.${String(process.pid)}.tmp`;
  const plain: Record<string, unknown> = {};
  if (config.default_model !== undefined) plain['default_model'] = config.default_model;
  if (config.default_provider !== undefined) plain['default_provider'] = config.default_provider;
  if (config.providers !== undefined) plain['providers'] = config.providers;
  if (config.models !== undefined) plain['models'] = config.models;
  if (config.extra_skill_dirs !== undefined) plain['extra_skill_dirs'] = config.extra_skill_dirs;
  writeFileSync(temporary, `${stringify(plain)}\n`, { mode: 0o600 });
  renameSync(temporary, file);
}

export function updateConfig(homeDir: string, update: Partial<AriadneConfig>): AriadneConfig {
  const current = readConfig(homeDir);
  const next: AriadneConfig = {
    ...current,
    ...update,
    providers: update.providers ?? current.providers,
    models: update.models ?? current.models,
    extra_skill_dirs: update.extra_skill_dirs ?? current.extra_skill_dirs,
  };
  writeConfig(homeDir, next);
  return next;
}

export function configDiagnostics(config: AriadneConfig): ConfigDiagnostics {
  const warnings: string[] = [];
  if (config.default_model !== undefined && config.models?.[config.default_model] === undefined) {
    warnings.push(`default_model ${config.default_model} has no matching models entry`);
  }
  for (const [alias, model] of Object.entries(config.models ?? {})) {
    if (config.providers?.[model.provider] === undefined) {
      warnings.push(`model ${alias} references missing provider ${model.provider}`);
    }
  }
  for (const [name, provider] of Object.entries(config.providers ?? {})) {
    if (provider.base_url === undefined && provider.type !== 'anthropic') {
      warnings.push(`provider ${name} has no base_url`);
    }
  }
  return { warnings };
}

export function resolveModel(config: AriadneConfig, alias = config.default_model): {
  readonly alias: string;
  readonly model: ModelConfig;
  readonly provider: ProviderConfig;
} | undefined {
  if (alias === undefined) return undefined;
  const model = config.models?.[alias];
  if (model === undefined) return undefined;
  const provider = config.providers?.[model.provider];
  if (provider === undefined) return undefined;
  return { alias, model, provider };
}

export function removeConfigFile(file: string): void {
  rmSync(file, { force: true });
}
