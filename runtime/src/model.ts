import type { AriadneConfig, ProviderConfig } from './config';
import { resolveModel } from './config';

export interface ToolCall {
  readonly id: string;
  readonly name: string;
  readonly arguments: Readonly<Record<string, unknown>>;
}

export interface ToolSchema {
  readonly name: string;
  readonly description: string;
  readonly parameters: Readonly<Record<string, unknown>>;
}

export interface ModelMessage {
  readonly role: 'system' | 'user' | 'assistant' | 'tool';
  readonly content: string;
  readonly tool_call_id?: string;
  readonly tool_calls?: readonly ToolCall[];
}

export interface ModelResult {
  readonly content: string;
  readonly toolCalls: readonly ToolCall[];
  readonly finishReason: string;
  readonly usage?: Readonly<Record<string, number>>;
}

interface ResolvedProvider {
  readonly alias: string;
  readonly model: string;
  readonly provider: ProviderConfig;
  readonly apiKey?: string;
}

function resolveProvider(config: AriadneConfig, alias = config.default_model): ResolvedProvider | undefined {
  const resolved = resolveModel(config, alias);
  if (resolved === undefined) return undefined;
  const apiKey = resolved.provider.api_key ?? (resolved.provider.api_key_env === undefined ? undefined : process.env[resolved.provider.api_key_env]);
  return { alias: resolved.alias, model: resolved.model.model, provider: resolved.provider, apiKey };
}

function jsonValue(value: unknown): unknown {
  if (value === null || typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return value;
  if (Array.isArray(value)) return value.map(jsonValue);
  if (typeof value === 'object') return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([key, item]) => [key, jsonValue(item)]));
  return JSON.stringify(value) ?? 'undefined';
}

function parseArguments(value: unknown): Record<string, unknown> {
  if (typeof value === 'string') {
    try {
      const parsed: unknown = JSON.parse(value);
      return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed) ? parsed as Record<string, unknown> : {};
    } catch { return {}; }
  }
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

async function readError(response: Response): Promise<string> {
  const text = await response.text().catch(() => '');
  return text.slice(0, 2_000) || `HTTP ${String(response.status)}`;
}

export async function completeModel(
  config: AriadneConfig,
  messages: readonly ModelMessage[],
  tools: readonly ToolSchema[],
  alias = config.default_model,
): Promise<ModelResult> {
  const resolved = resolveProvider(config, alias);
  if (resolved === undefined) throw new Error(`model ${String(alias)} is not configured`);
  if (resolved.provider.type === 'anthropic') return completeAnthropic(resolved, messages, tools);
  if (resolved.provider.type === 'openai_responses') return completeResponses(resolved, messages, tools);
  return completeOpenAi(resolved, messages, tools);
}

async function completeOpenAi(resolved: ResolvedProvider, messages: readonly ModelMessage[], tools: readonly ToolSchema[]): Promise<ModelResult> {
  const base = resolved.provider.base_url;
  if (base === undefined) throw new Error(`provider ${resolved.alias} has no base_url`);
  const response = await fetch(`${base}/chat/completions`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${resolved.apiKey ?? ''}`,
      'content-type': 'application/json',
      accept: 'application/json',
    },
    body: JSON.stringify({
      model: resolved.model,
      messages: messages.map((message) => ({
        role: message.role,
        content: message.content,
        ...(message.tool_call_id === undefined ? {} : { tool_call_id: message.tool_call_id }),
        ...(message.tool_calls === undefined ? {} : { tool_calls: message.tool_calls.map((call) => ({ id: call.id, type: 'function', function: { name: call.name, arguments: JSON.stringify(call.arguments) } })) }),
      })),
      ...(tools.length === 0 ? {} : { tools: tools.map((tool) => ({ type: 'function', function: { name: tool.name, description: tool.description, parameters: tool.parameters } })) }),
    }),
    signal: AbortSignal.timeout(120_000),
  });
  if (!response.ok) throw new Error(`model request failed: ${await readError(response)}`);
  const payload = await response.json() as {
    choices?: { message?: { content?: unknown; tool_calls?: { id?: string; function?: { name?: string; arguments?: unknown } }[] }; finish_reason?: string }[];
    usage?: Record<string, number>;
  };
  const choice = payload.choices?.[0];
  const calls = (choice?.message?.tool_calls ?? []).map((call, index) => ({
    id: call.id ?? `call_${String(index)}`,
    name: call.function?.name ?? '',
    arguments: parseArguments(call.function?.arguments),
  })).filter((call) => call.name !== '');
  return {
    content: typeof choice?.message?.content === 'string' ? choice.message.content : '',
    toolCalls: calls,
    finishReason: choice?.finish_reason ?? (calls.length > 0 ? 'tool_calls' : 'stop'),
    usage: payload.usage,
  };
}

async function completeResponses(resolved: ResolvedProvider, messages: readonly ModelMessage[], tools: readonly ToolSchema[]): Promise<ModelResult> {
  const base = resolved.provider.base_url;
  if (base === undefined) throw new Error(`provider ${resolved.alias} has no base_url`);
  const input = messages.map((message) => ({
    role: message.role,
    content: [{ type: message.role === 'assistant' ? 'output_text' : 'input_text', text: message.content }],
  }));
  const response = await fetch(`${base}/responses`, {
    method: 'POST',
    headers: { authorization: `Bearer ${resolved.apiKey ?? ''}`, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({
      model: resolved.model,
      input,
      ...(tools.length === 0 ? {} : { tools: tools.map((tool) => ({ type: 'function', name: tool.name, description: tool.description, parameters: tool.parameters })) }),
    }),
    signal: AbortSignal.timeout(120_000),
  });
  if (!response.ok) throw new Error(`model request failed: ${await readError(response)}`);
  const payload = await response.json() as {
    output_text?: string;
    output?: { type?: string; content?: { type?: string; text?: string }[]; name?: string; call_id?: string; arguments?: string }[];
    usage?: Record<string, number>;
  };
  const calls: ToolCall[] = [];
  let content = payload.output_text ?? '';
  for (const item of payload.output ?? []) {
    if (item.type === 'function_call' && item.name !== undefined) {
      calls.push({ id: item.call_id ?? `call_${String(calls.length)}`, name: item.name, arguments: parseArguments(item.arguments) });
    }
    if (item.type === 'message' && content === '') {
      content = (item.content ?? []).map((entry) => entry.text ?? '').join('');
    }
  }
  return { content, toolCalls: calls, finishReason: calls.length > 0 ? 'tool_calls' : 'stop', usage: payload.usage };
}

async function completeAnthropic(resolved: ResolvedProvider, messages: readonly ModelMessage[], tools: readonly ToolSchema[]): Promise<ModelResult> {
  const base = resolved.provider.base_url ?? 'https://api.anthropic.com';
  const system = messages.filter((message) => message.role === 'system').map((message) => message.content).join('\n\n');
  const conversation = messages.filter((message) => message.role !== 'system').map((message) => ({
    role: message.role === 'tool' ? 'user' : message.role,
    content: message.role === 'tool'
      ? [{ type: 'tool_result', tool_use_id: message.tool_call_id, content: message.content }]
      : message.content,
  }));
  const response = await fetch(`${base}/v1/messages`, {
    method: 'POST',
    headers: { 'x-api-key': resolved.apiKey ?? '', 'anthropic-version': '2023-06-01', 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({
      model: resolved.model,
      system,
      messages: conversation,
      max_tokens: 8192,
      ...(tools.length === 0 ? {} : { tools: tools.map((tool) => ({ name: tool.name, description: tool.description, input_schema: tool.parameters })) }),
    }),
    signal: AbortSignal.timeout(120_000),
  });
  if (!response.ok) throw new Error(`model request failed: ${await readError(response)}`);
  const payload = await response.json() as {
    content?: { type?: string; text?: string; id?: string; name?: string; input?: unknown }[];
    stop_reason?: string;
    usage?: Record<string, number>;
  };
  const calls: ToolCall[] = [];
  let content = '';
  for (const item of payload.content ?? []) {
    if (item.type === 'text') content += item.text ?? '';
    if (item.type === 'tool_use' && item.name !== undefined) calls.push({ id: item.id ?? `call_${String(calls.length)}`, name: item.name, arguments: parseArguments(item.input) });
  }
  return { content, toolCalls: calls, finishReason: payload.stop_reason ?? (calls.length > 0 ? 'tool_use' : 'end_turn'), usage: payload.usage };
}

export function modelMessageJson(message: ModelMessage): unknown {
  return jsonValue(message);
}
