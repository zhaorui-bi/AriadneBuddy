import { isIP } from 'node:net';

import { readConfig, updateConfig, type AriadneConfig, type ModelConfig, type ProviderConfig, type ProviderType } from './config';

export interface ProviderPresetModel {
  readonly alias: string;
  readonly model: string;
  readonly displayName: string;
  readonly maxContextSize: number;
  readonly maxOutputSize?: number;
  readonly capabilities?: readonly string[];
}

export interface ProviderPreset {
  readonly id: string;
  readonly label: string;
  readonly hint: string;
  readonly providerName: string;
  readonly provider: Omit<ProviderConfig, 'api_key' | 'api_key_env'>;
  readonly models: readonly ProviderPresetModel[];
  readonly defaultAlias: string;
}

export const PROVIDER_PRESETS: readonly ProviderPreset[] = [
  {
    id: 'zai',
    label: 'Z.AI Coding Plan (zcode)',
    hint: 'api.z.ai coding plan, GLM models, OpenAI-compatible',
    providerName: 'zai-coding-api',
    provider: { type: 'openai', base_url: 'https://api.z.ai/api/coding/paas/v4' },
    models: [
      { alias: 'zai/glm-4.6', model: 'glm-4.6', displayName: 'GLM 4.6 (Z.AI)', maxContextSize: 204800, maxOutputSize: 131072, capabilities: ['thinking', 'tool_use'] },
      { alias: 'zai/glm-4.5-air', model: 'glm-4.5-air', displayName: 'GLM 4.5 Air (Z.AI)', maxContextSize: 131072, maxOutputSize: 98304, capabilities: ['thinking', 'tool_use'] },
    ],
    defaultAlias: 'zai/glm-4.6',
  },
  {
    id: 'deepseek',
    label: 'DeepSeek',
    hint: 'api.deepseek.com, OpenAI-compatible',
    providerName: 'deepseek-api',
    provider: { type: 'openai', base_url: 'https://api.deepseek.com' },
    models: [
      { alias: 'deepseek/deepseek-chat', model: 'deepseek-chat', displayName: 'DeepSeek Chat', maxContextSize: 131072, maxOutputSize: 8192, capabilities: ['tool_use'] },
      { alias: 'deepseek/deepseek-reasoner', model: 'deepseek-reasoner', displayName: 'DeepSeek Reasoner', maxContextSize: 131072, maxOutputSize: 65536, capabilities: ['thinking', 'tool_use'] },
    ],
    defaultAlias: 'deepseek/deepseek-chat',
  },
];

export interface ApiProviderOptions {
  readonly presetId?: string;
  readonly providerName?: string;
  readonly providerType?: ProviderType;
  readonly baseUrl?: string;
  readonly apiKey?: string;
  readonly apiKeyEnv?: string;
  readonly model?: string;
  readonly setDefault?: boolean;
}

export interface AppliedProvider {
  readonly providerName: string;
  readonly defaultAlias?: string;
  readonly aliases: readonly string[];
}

export function resolvePreset(id: string): ProviderPreset | undefined {
  return PROVIDER_PRESETS.find((preset) => preset.id === id);
}

export async function applyApiProvider(homeDir: string, options: ApiProviderOptions): Promise<AppliedProvider> {
  validateCredentials(options);
  if (options.presetId !== undefined && options.presetId !== 'custom') {
    const preset = resolvePreset(options.presetId);
    if (preset === undefined) throw new Error(`unknown provider preset: ${options.presetId}`);
    const models: Record<string, ModelConfig> = Object.fromEntries(preset.models.map((model) => [model.alias, {
      provider: preset.providerName,
      model: model.model,
      max_context_size: model.maxContextSize,
      max_output_size: model.maxOutputSize,
      display_name: model.displayName,
      capabilities: model.capabilities === undefined ? undefined : [...model.capabilities],
    }]));
    const requestedModel = options.model;
    const defaultAlias = requestedModel === undefined
      ? preset.defaultAlias
      : preset.models.find((candidate) => candidate.alias === requestedModel || candidate.model === requestedModel)?.alias;
    if (defaultAlias === undefined || models[defaultAlias] === undefined) {
      throw new Error(`model ${String(requestedModel)} is not part of preset ${preset.id}; choose ${preset.models.map((model) => model.alias).join(', ')}`);
    }
    const current = readConfig(homeDir);
    const next: AriadneConfig = {
      ...current,
      providers: { ...current.providers, [preset.providerName]: { ...preset.provider, api_key: options.apiKey, api_key_env: options.apiKeyEnv } },
      models: { ...current.models, ...models },
      default_provider: preset.providerName,
      default_model: options.setDefault === false ? current.default_model : defaultAlias,
    };
    updateConfig(homeDir, next);
    return { providerName: preset.providerName, defaultAlias: next.default_model, aliases: preset.models.map((model) => model.alias) };
  }

  const providerName = options.providerName?.trim() ?? 'custom-api';
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(providerName)) {
    throw new Error('custom provider name may only contain letters, numbers, dot, underscore and hyphen');
  }
  const baseUrl = validateProviderBaseUrl(options.baseUrl);
  const model = options.model?.trim();
  if (model === undefined || model === '') throw new Error('custom provider requires --model NAME');
  const providerType = options.providerType ?? 'openai';
  if (!PROVIDER_TYPE_VALUES.has(providerType)) throw new Error(`unsupported provider type: ${providerType}`);
  const alias = `${providerName}/${model}`;
  const current = readConfig(homeDir);
  const next: AriadneConfig = {
    ...current,
    providers: { ...current.providers, [providerName]: { type: providerType, base_url: baseUrl, api_key: options.apiKey, api_key_env: options.apiKeyEnv } },
    models: { ...current.models, [alias]: { provider: providerName, model, max_context_size: 131072, display_name: `${providerName} ${model}`, capabilities: ['tool_use'] } },
    default_provider: providerName,
    default_model: options.setDefault === false ? current.default_model : alias,
  };
  updateConfig(homeDir, next);
  return { providerName, defaultAlias: next.default_model, aliases: [alias] };
}

const PROVIDER_TYPE_VALUES = new Set<ProviderType>(['openai', 'openai_responses', 'anthropic']);

function validateCredentials(options: ApiProviderOptions): void {
  if (options.apiKey !== undefined && options.apiKeyEnv !== undefined) throw new Error('apiKey and apiKeyEnv cannot both be configured');
  if (options.apiKey !== undefined && options.apiKey.trim() === '') throw new Error('API key cannot be empty');
  if (options.apiKeyEnv !== undefined && !/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(options.apiKeyEnv)) throw new Error('invalid API key environment variable name');
  if (options.presetId !== undefined && options.presetId !== 'custom' && options.apiKey === undefined && options.apiKeyEnv === undefined) {
    throw new Error(`provider ${options.presetId} requires --api-key or --api-key-env`);
  }
}

export function validateProviderBaseUrl(value: string | undefined): string {
  if (value === undefined || value.trim() === '') throw new Error('custom provider requires --base-url');
  const trimmed = value.trim();
  let url: URL;
  try { url = new URL(trimmed); } catch { throw new Error('base URL must be an absolute HTTP or HTTPS URL'); }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error('base URL must use HTTP or HTTPS');
  if (url.username !== '' || url.password !== '') throw new Error('base URL must not contain credentials');
  if (url.protocol === 'http:' && !isLoopbackHost(url.hostname)) throw new Error('remote providers must use HTTPS; HTTP is allowed only for loopback hosts');
  return url.toString().replace(/\/+$/, '');
}

export function isLoopbackHost(host: string): boolean {
  const value = host.replace(/^\[|\]$/g, '').toLowerCase();
  return value === 'localhost'
    || value === '::1'
    || value === '0:0:0:0:0:0:0:1'
    || (isIP(value) === 4 && value.startsWith('127.'))
    || /^::ffff:127(?:\.\d{1,3}){3}$/.test(value);
}
