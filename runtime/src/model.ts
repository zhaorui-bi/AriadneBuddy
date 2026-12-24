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
  readonly thinking?: string;
  readonly toolCalls: readonly ToolCall[];
  readonly finishReason: string;
  readonly usage?: Readonly<Record<string, number>>;
}

export interface CompleteModelOptions {
  readonly signal?: AbortSignal;
  readonly onDelta?: (delta: string) => void;
  readonly onThinkingDelta?: (delta: string) => void;
  readonly stream?: boolean;
  readonly timeoutMs?: number;
}

interface ResolvedProvider {
  readonly alias: string;
  readonly model: string;
  readonly maxOutputSize?: number;
  readonly provider: ProviderConfig;
  readonly apiKey?: string;
}

interface SseEvent {
  readonly event?: string;
  readonly data: string;
}

function resolveProvider(config: AriadneConfig, alias = config.default_model): ResolvedProvider | undefined {
  const resolved = resolveModel(config, alias);
  if (resolved === undefined) return undefined;
  const apiKey = resolved.provider.api_key ?? (resolved.provider.api_key_env === undefined ? undefined : process.env[resolved.provider.api_key_env]);
  return {
    alias: resolved.alias,
    model: resolved.model.model,
    maxOutputSize: resolved.model.max_output_size,
    provider: resolved.provider,
    apiKey,
  };
}

function jsonValue(value: unknown): unknown {
  if (value === null || typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return value;
  if (Array.isArray(value)) return value.map(jsonValue);
  if (typeof value === 'object') return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([key, item]) => [key, jsonValue(item)]));
  return JSON.stringify(value) ?? 'undefined';
}

function parseArguments(value: unknown): Record<string, unknown> {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed === '') return {};
    try {
      const parsed: unknown = JSON.parse(trimmed);
      return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed) ? parsed as Record<string, unknown> : {};
    } catch { return {}; }
  }
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function buildSignal(options: CompleteModelOptions): AbortSignal {
  const timeout = AbortSignal.timeout(options.timeoutMs ?? 120_000);
  return options.signal === undefined ? timeout : AbortSignal.any([timeout, options.signal]);
}

function shouldStream(options: CompleteModelOptions): boolean {
  return options.stream ?? (options.onDelta !== undefined || options.onThinkingDelta !== undefined);
}

function isEventStream(response: Response): boolean {
  const contentType = response.headers.get('content-type')?.toLowerCase() ?? '';
  return contentType.includes('text/event-stream');
}

function normalizeBaseUrl(base: string): string {
  return base.replace(/\/+$/, '');
}

async function readError(response: Response): Promise<string> {
  const text = await response.text().catch(() => '');
  return text.slice(0, 2_000) || `HTTP ${String(response.status)}`;
}

async function* parseSseEvents(body: ReadableStream<Uint8Array>): AsyncGenerator<SseEvent> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let eventName: string | undefined;
  let dataLines: string[] = [];

  const flush = (): SseEvent | undefined => {
    if (dataLines.length === 0) {
      eventName = undefined;
      return undefined;
    }
    const item: SseEvent = { event: eventName, data: dataLines.join('\n') };
    eventName = undefined;
    dataLines = [];
    return item;
  };

  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        if (line === '') {
          const item = flush();
          if (item !== undefined) yield item;
        } else if (line.startsWith('event:')) {
          eventName = line.slice(6).trim();
        } else if (line.startsWith('data:')) {
          dataLines.push(line.slice(5).trimStart());
        }
      }
    }
    buffer += decoder.decode();
    for (const line of buffer.split(/\r?\n/)) {
      if (line === '') {
        const item = flush();
        if (item !== undefined) yield item;
      } else if (line.startsWith('event:')) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trimStart());
      }
    }
    const last = flush();
    if (last !== undefined) yield last;
  } finally {
    reader.releaseLock();
  }
}

export async function completeModel(
  config: AriadneConfig,
  messages: readonly ModelMessage[],
  tools: readonly ToolSchema[],
  alias = config.default_model,
  options: CompleteModelOptions = {},
): Promise<ModelResult> {
  const resolved = resolveProvider(config, alias);
  if (resolved === undefined) throw new Error(`model ${String(alias)} is not configured`);
  if (resolved.provider.type === 'anthropic') return completeAnthropic(resolved, messages, tools, options);
  if (resolved.provider.type === 'openai_responses') return completeResponses(resolved, messages, tools, options);
  return completeOpenAi(resolved, messages, tools, options);
}

async function completeOpenAi(
  resolved: ResolvedProvider,
  messages: readonly ModelMessage[],
  tools: readonly ToolSchema[],
  options: CompleteModelOptions,
): Promise<ModelResult> {
  const rawBase = resolved.provider.base_url;
  if (rawBase === undefined) throw new Error(`provider ${resolved.alias} has no base_url`);
  const base = normalizeBaseUrl(rawBase);
  const streaming = shouldStream(options);
  const response = await fetch(`${base}/chat/completions`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${resolved.apiKey ?? ''}`,
      'content-type': 'application/json',
      accept: streaming ? 'text/event-stream, application/json' : 'application/json',
    },
    body: JSON.stringify({
      model: resolved.model,
      messages: messages.map((message) => ({
        role: message.role,
        content: message.content,
        ...(message.tool_call_id === undefined ? {} : { tool_call_id: message.tool_call_id }),
        ...(message.tool_calls === undefined ? {} : {
          tool_calls: message.tool_calls.map((call) => ({
            id: call.id,
            type: 'function',
            function: { name: call.name, arguments: JSON.stringify(call.arguments) },
          })),
        }),
      })),
      ...(tools.length === 0 ? {} : {
        tools: tools.map((tool) => ({
          type: 'function',
          function: { name: tool.name, description: tool.description, parameters: tool.parameters },
        })),
      }),
      ...(streaming ? { stream: true } : {}),
    }),
    signal: buildSignal(options),
  });
  if (!response.ok) throw new Error(`model request failed: ${await readError(response)}`);
  if (isEventStream(response) && response.body !== null) {
    return parseOpenAiStream(response.body, options);
  }
  const payload = await response.json() as {
    choices?: {
      message?: {
        content?: unknown;
        reasoning_content?: unknown;
        reasoning?: unknown;
        tool_calls?: { id?: string; function?: { name?: string; arguments?: unknown } }[];
      };
      finish_reason?: string;
    }[];
    usage?: Record<string, number>;
  };
  const choice = payload.choices?.[0];
  const calls = (choice?.message?.tool_calls ?? []).map((call, index) => ({
    id: call.id ?? `call_${String(index)}`,
    name: call.function?.name ?? '',
    arguments: parseArguments(call.function?.arguments),
  })).filter((call) => call.name !== '');
  const content = typeof choice?.message?.content === 'string' ? choice.message.content : '';
  const thinking = typeof choice?.message?.reasoning_content === 'string'
    ? choice.message.reasoning_content
    : typeof choice?.message?.reasoning === 'string' ? choice.message.reasoning : '';
  if (thinking !== '') options.onThinkingDelta?.(thinking);
  if (content !== '') options.onDelta?.(content);
  return {
    content,
    ...(thinking === '' ? {} : { thinking }),
    toolCalls: calls,
    finishReason: choice?.finish_reason ?? (calls.length > 0 ? 'tool_calls' : 'stop'),
    usage: payload.usage,
  };
}

async function parseOpenAiStream(body: ReadableStream<Uint8Array>, options: CompleteModelOptions): Promise<ModelResult> {
  let content = '';
  let thinking = '';
  let finishReason: string | undefined;
  let usage: Record<string, number> | undefined;
  const toolCalls = new Map<number, { id: string; name: string; argumentsText: string }>();

  for await (const event of parseSseEvents(body)) {
    if (event.data === '[DONE]') break;
    let chunk: {
      choices?: {
        delta?: {
          content?: unknown;
          reasoning_content?: unknown;
          reasoning?: unknown;
          tool_calls?: { index?: number; id?: string; function?: { name?: string; arguments?: string } }[];
        };
        finish_reason?: string | null;
      }[];
      usage?: Record<string, number>;
      error?: { message?: string };
    };
    try { chunk = JSON.parse(event.data) as typeof chunk; } catch { continue; }
    if (chunk.error?.message !== undefined) throw new Error(`model stream failed: ${chunk.error.message}`);
    if (chunk.usage !== undefined) usage = chunk.usage;
    const choice = chunk.choices?.[0];
    if (choice === undefined) continue;
    if (typeof choice.finish_reason === 'string') finishReason = choice.finish_reason;
    const delta = choice.delta;
    if (delta === undefined) continue;
    const thinkingDelta = typeof delta.reasoning_content === 'string'
      ? delta.reasoning_content
      : typeof delta.reasoning === 'string' ? delta.reasoning : '';
    if (thinkingDelta !== '') {
      thinking += thinkingDelta;
      options.onThinkingDelta?.(thinkingDelta);
    }
    if (typeof delta.content === 'string' && delta.content !== '') {
      content += delta.content;
      options.onDelta?.(delta.content);
    }
    for (const tc of delta.tool_calls ?? []) {
      const idx = tc.index ?? toolCalls.size;
      const existing = toolCalls.get(idx) ?? { id: `call_${String(idx)}`, name: '', argumentsText: '' };
      if (typeof tc.id === 'string' && tc.id !== '') existing.id = tc.id;
      if (typeof tc.function?.name === 'string') existing.name += tc.function.name;
      if (typeof tc.function?.arguments === 'string') existing.argumentsText += tc.function.arguments;
      toolCalls.set(idx, existing);
    }
  }

  const calls: ToolCall[] = [...toolCalls.entries()]
    .toSorted(([a], [b]) => a - b)
    .map(([, entry]) => ({ id: entry.id, name: entry.name, arguments: parseArguments(entry.argumentsText) }))
    .filter((call) => call.name !== '');
  return {
    content,
    ...(thinking === '' ? {} : { thinking }),
    toolCalls: calls,
    finishReason: finishReason ?? (calls.length > 0 ? 'tool_calls' : 'stop'),
    usage,
  };
}

function serializeResponsesInput(messages: readonly ModelMessage[]): { instructions?: string; input: Record<string, unknown>[] } {
  const instructions = messages
    .filter((message) => message.role === 'system' && message.content !== '')
    .map((message) => message.content)
    .join('\n\n');
  const input: Record<string, unknown>[] = [];
  for (const message of messages) {
    if (message.role === 'system') continue;
    if (message.role === 'user') {
      input.push({
        type: 'message',
        role: 'user',
        content: [{ type: 'input_text', text: message.content }],
      });
    } else if (message.role === 'assistant') {
      if (message.content !== '') {
        input.push({
          type: 'message',
          role: 'assistant',
          content: [{ type: 'output_text', text: message.content }],
        });
      }
      for (const call of message.tool_calls ?? []) {
        input.push({
          type: 'function_call',
          call_id: call.id,
          name: call.name,
          arguments: JSON.stringify(call.arguments),
        });
      }
    } else if (message.role === 'tool') {
      input.push({
        type: 'function_call_output',
        call_id: message.tool_call_id ?? '',
        output: message.content,
      });
    }
  }
  return { instructions: instructions === '' ? undefined : instructions, input };
}

async function completeResponses(
  resolved: ResolvedProvider,
  messages: readonly ModelMessage[],
  tools: readonly ToolSchema[],
  options: CompleteModelOptions,
): Promise<ModelResult> {
  const rawBase = resolved.provider.base_url;
  if (rawBase === undefined) throw new Error(`provider ${resolved.alias} has no base_url`);
  const base = normalizeBaseUrl(rawBase);
  const streaming = shouldStream(options);
  const { instructions, input } = serializeResponsesInput(messages);
  const response = await fetch(`${base}/responses`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${resolved.apiKey ?? ''}`,
      'content-type': 'application/json',
      accept: streaming ? 'text/event-stream, application/json' : 'application/json',
    },
    body: JSON.stringify({
      model: resolved.model,
      ...(instructions === undefined ? {} : { instructions }),
      input,
      ...(tools.length === 0 ? {} : {
        tools: tools.map((tool) => ({ type: 'function', name: tool.name, description: tool.description, parameters: tool.parameters })),
      }),
      ...(streaming ? { stream: true } : {}),
    }),
    signal: buildSignal(options),
  });
  if (!response.ok) throw new Error(`model request failed: ${await readError(response)}`);
  if (isEventStream(response) && response.body !== null) {
    return parseResponsesStream(response.body, options);
  }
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
  if (content !== '') options.onDelta?.(content);
  return { content, toolCalls: calls, finishReason: calls.length > 0 ? 'tool_calls' : 'stop', usage: payload.usage };
}

async function parseResponsesStream(body: ReadableStream<Uint8Array>, options: CompleteModelOptions): Promise<ModelResult> {
  let content = '';
  let thinking = '';
  let usage: Record<string, number> | undefined;
  const callsByKey = new Map<string, { order: number; id: string; name: string; argumentsText: string }>();
  let orderCounter = 0;

  for await (const event of parseSseEvents(body)) {
    if (event.data === '[DONE]') break;
    let payload: {
      type?: string;
      delta?: string;
      arguments?: string;
      item_id?: string;
      output_index?: number;
      call_id?: string;
      name?: string;
      item?: { id?: string; type?: string; call_id?: string; name?: string; arguments?: string };
      response?: {
        usage?: Record<string, number>;
        error?: { message?: string };
        output?: { type?: string; content?: { type?: string; text?: string }[]; name?: string; call_id?: string; arguments?: string }[];
      };
      error?: { message?: string };
    };
    try { payload = JSON.parse(event.data) as typeof payload; } catch { continue; }
    const type = payload.type ?? event.event ?? '';
    if (type === 'error' || type === 'response.failed') {
      throw new Error(`model stream failed: ${payload.error?.message ?? payload.response?.error?.message ?? 'unknown responses error'}`);
    }
    if (type === 'response.output_text.delta' && typeof payload.delta === 'string' && payload.delta !== '') {
      content += payload.delta;
      options.onDelta?.(payload.delta);
    } else if ((type === 'response.reasoning_summary_text.delta' || type === 'response.reasoning_text.delta') && typeof payload.delta === 'string' && payload.delta !== '') {
      thinking += payload.delta;
      options.onThinkingDelta?.(payload.delta);
    } else if (type === 'response.output_item.added' && payload.item?.type === 'function_call') {
      const key = payload.item.id ?? String(payload.output_index ?? orderCounter);
      callsByKey.set(key, {
        order: payload.output_index ?? orderCounter++,
        id: payload.item.call_id ?? `call_${String(callsByKey.size)}`,
        name: payload.item.name ?? '',
        argumentsText: payload.item.arguments ?? '',
      });
    } else if (type === 'response.function_call_arguments.delta' && typeof payload.delta === 'string') {
      const key = payload.item_id ?? String(payload.output_index ?? 0);
      const entry = callsByKey.get(key) ?? {
        order: payload.output_index ?? orderCounter++,
        id: payload.call_id ?? `call_${String(callsByKey.size)}`,
        name: payload.name ?? '',
        argumentsText: '',
      };
      entry.argumentsText += payload.delta;
      callsByKey.set(key, entry);
    } else if (type === 'response.function_call_arguments.done') {
      const key = payload.item_id ?? String(payload.output_index ?? 0);
      const entry = callsByKey.get(key);
      if (entry !== undefined && typeof payload.arguments === 'string') {
        entry.argumentsText = payload.arguments;
      }
    } else if (type === 'response.output_item.done' && payload.item?.type === 'function_call') {
      const key = payload.item.id ?? String(payload.output_index ?? orderCounter);
      const existing = callsByKey.get(key);
      callsByKey.set(key, {
        order: existing?.order ?? payload.output_index ?? orderCounter++,
        id: payload.item.call_id ?? existing?.id ?? `call_${String(callsByKey.size)}`,
        name: payload.item.name ?? existing?.name ?? '',
        argumentsText: payload.item.arguments ?? existing?.argumentsText ?? '',
      });
    } else if (type === 'response.completed') {
      if (payload.response?.usage !== undefined) usage = payload.response.usage;
      if (callsByKey.size === 0 && payload.response?.output !== undefined) {
        for (const item of payload.response.output) {
          if (item.type === 'function_call' && item.name !== undefined) {
            const key = item.call_id ?? String(orderCounter);
            callsByKey.set(key, {
              order: orderCounter++,
              id: item.call_id ?? `call_${String(callsByKey.size)}`,
              name: item.name,
              argumentsText: item.arguments ?? '',
            });
          }
          if (item.type === 'message' && content === '') {
            const fallback = (item.content ?? []).map((entry) => entry.text ?? '').join('');
            if (fallback !== '') {
              content = fallback;
              options.onDelta?.(fallback);
            }
          }
        }
      }
    }
  }

  const calls: ToolCall[] = [...callsByKey.values()]
    .toSorted((a, b) => a.order - b.order)
    .map((entry) => ({ id: entry.id, name: entry.name, arguments: parseArguments(entry.argumentsText) }))
    .filter((call) => call.name !== '');
  return {
    content,
    ...(thinking === '' ? {} : { thinking }),
    toolCalls: calls,
    finishReason: calls.length > 0 ? 'tool_calls' : 'stop',
    usage,
  };
}

type AnthropicContentBlock =
  | { readonly type: 'text'; readonly text: string }
  | { readonly type: 'tool_use'; readonly id: string; readonly name: string; readonly input: Readonly<Record<string, unknown>> }
  | { readonly type: 'tool_result'; readonly tool_use_id: string; readonly content: string };

interface AnthropicMessage {
  readonly role: 'user' | 'assistant';
  content: string | AnthropicContentBlock[];
}

function serializeAnthropicMessages(messages: readonly ModelMessage[]): { system: string; conversation: AnthropicMessage[] } {
  const system = messages.filter((message) => message.role === 'system').map((message) => message.content).join('\n\n');
  const conversation: AnthropicMessage[] = [];

  const appendUserBlocks = (blocks: readonly AnthropicContentBlock[]): void => {
    const previous = conversation.at(-1);
    if (previous !== undefined && previous.role === 'user') {
      const existing: AnthropicContentBlock[] = typeof previous.content === 'string'
        ? (previous.content === '' ? [] : [{ type: 'text', text: previous.content }])
        : previous.content;
      previous.content = [...existing, ...blocks];
    } else {
      conversation.push({ role: 'user', content: [...blocks] });
    }
  };

  for (const message of messages) {
    if (message.role === 'system') continue;
    if (message.role === 'tool') {
      appendUserBlocks([{
        type: 'tool_result',
        tool_use_id: message.tool_call_id ?? '',
        content: message.content,
      }]);
    } else if (message.role === 'user') {
      const previous = conversation.at(-1);
      if (previous !== undefined && previous.role === 'user') {
        appendUserBlocks([{ type: 'text', text: message.content }]);
      } else {
        conversation.push({ role: 'user', content: message.content });
      }
    } else if (message.role === 'assistant') {
      if (message.tool_calls !== undefined && message.tool_calls.length > 0) {
        const blocks: AnthropicContentBlock[] = [];
        if (message.content !== '') blocks.push({ type: 'text', text: message.content });
        for (const call of message.tool_calls) {
          blocks.push({ type: 'tool_use', id: call.id, name: call.name, input: call.arguments });
        }
        conversation.push({ role: 'assistant', content: blocks });
      } else {
        conversation.push({ role: 'assistant', content: message.content });
      }
    }
  }
  return { system, conversation };
}

async function completeAnthropic(
  resolved: ResolvedProvider,
  messages: readonly ModelMessage[],
  tools: readonly ToolSchema[],
  options: CompleteModelOptions,
): Promise<ModelResult> {
  const base = normalizeBaseUrl(resolved.provider.base_url ?? 'https://api.anthropic.com');
  const endpoint = base.endsWith('/v1') ? `${base}/messages` : `${base}/v1/messages`;
  const streaming = shouldStream(options);
  const { system, conversation } = serializeAnthropicMessages(messages);
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'x-api-key': resolved.apiKey ?? '',
      'anthropic-version': '2023-06-01',
      'content-type': 'application/json',
      accept: streaming ? 'text/event-stream, application/json' : 'application/json',
    },
    body: JSON.stringify({
      model: resolved.model,
      ...(system === '' ? {} : { system }),
      messages: conversation,
      max_tokens: resolved.maxOutputSize ?? 8192,
      ...(tools.length === 0 ? {} : {
        tools: tools.map((tool) => ({ name: tool.name, description: tool.description, input_schema: tool.parameters })),
      }),
      ...(streaming ? { stream: true } : {}),
    }),
    signal: buildSignal(options),
  });
  if (!response.ok) throw new Error(`model request failed: ${await readError(response)}`);
  if (isEventStream(response) && response.body !== null) {
    return parseAnthropicStream(response.body, options);
  }
  const payload = await response.json() as {
    content?: { type?: string; text?: string; thinking?: string; id?: string; name?: string; input?: unknown }[];
    stop_reason?: string;
    usage?: Record<string, number>;
  };
  const calls: ToolCall[] = [];
  let content = '';
  let thinking = '';
  for (const item of payload.content ?? []) {
    if (item.type === 'text') content += item.text ?? '';
    if (item.type === 'thinking') thinking += item.thinking ?? '';
    if (item.type === 'tool_use' && item.name !== undefined) {
      calls.push({ id: item.id ?? `call_${String(calls.length)}`, name: item.name, arguments: parseArguments(item.input) });
    }
  }
  if (thinking !== '') options.onThinkingDelta?.(thinking);
  if (content !== '') options.onDelta?.(content);
  return {
    content,
    ...(thinking === '' ? {} : { thinking }),
    toolCalls: calls,
    finishReason: payload.stop_reason ?? (calls.length > 0 ? 'tool_use' : 'end_turn'),
    usage: payload.usage,
  };
}

async function parseAnthropicStream(body: ReadableStream<Uint8Array>, options: CompleteModelOptions): Promise<ModelResult> {
  let content = '';
  let thinking = '';
  let stopReason: string | undefined;
  let usage: Record<string, number> | undefined;
  const blocks = new Map<number, { type: string; id?: string; name?: string; inputJson: string; initialInput?: unknown }>();

  for await (const event of parseSseEvents(body)) {
    let payload: {
      type?: string;
      index?: number;
      content_block?: { type?: string; text?: string; thinking?: string; id?: string; name?: string; input?: unknown };
      delta?: { type?: string; text?: string; thinking?: string; partial_json?: string; stop_reason?: string };
      message?: { usage?: Record<string, number> };
      usage?: Record<string, number>;
      error?: { message?: string };
    };
    try { payload = JSON.parse(event.data) as typeof payload; } catch { continue; }
    const type = payload.type ?? event.event ?? '';
    if (type === 'error') {
      throw new Error(`model stream failed: ${payload.error?.message ?? 'unknown anthropic error'}`);
    }
    if (type === 'message_start' && payload.message?.usage !== undefined) {
      usage = { ...payload.message.usage };
    } else if (type === 'content_block_start' && payload.index !== undefined && payload.content_block !== undefined) {
      const block = payload.content_block;
      blocks.set(payload.index, {
        type: block.type ?? 'text',
        id: block.id,
        name: block.name,
        inputJson: '',
        initialInput: block.input,
      });
      if (block.type === 'text' && typeof block.text === 'string' && block.text !== '') {
        content += block.text;
        options.onDelta?.(block.text);
      } else if (block.type === 'thinking' && typeof block.thinking === 'string' && block.thinking !== '') {
        thinking += block.thinking;
        options.onThinkingDelta?.(block.thinking);
      }
    } else if (type === 'content_block_delta' && payload.delta !== undefined) {
      const delta = payload.delta;
      if (delta.type === 'text_delta' && typeof delta.text === 'string' && delta.text !== '') {
        content += delta.text;
        options.onDelta?.(delta.text);
      } else if (delta.type === 'thinking_delta' && typeof delta.thinking === 'string' && delta.thinking !== '') {
        thinking += delta.thinking;
        options.onThinkingDelta?.(delta.thinking);
      } else if (delta.type === 'input_json_delta' && typeof delta.partial_json === 'string' && payload.index !== undefined) {
        const active = blocks.get(payload.index);
        if (active !== undefined) active.inputJson += delta.partial_json;
      }
    } else if (type === 'message_delta') {
      if (typeof payload.delta?.stop_reason === 'string') stopReason = payload.delta.stop_reason;
      if (payload.usage !== undefined) usage = { ...usage, ...payload.usage };
    }
  }

  const calls: ToolCall[] = [...blocks.entries()]
    .toSorted(([a], [b]) => a - b)
    .filter(([, block]) => block.type === 'tool_use' && block.name !== undefined)
    .map(([, block], index) => ({
      id: block.id ?? `call_${String(index)}`,
      name: block.name!,
      arguments: block.inputJson.trim() !== '' ? parseArguments(block.inputJson) : parseArguments(block.initialInput),
    }));

  return {
    content,
    ...(thinking === '' ? {} : { thinking }),
    toolCalls: calls,
    finishReason: stopReason ?? (calls.length > 0 ? 'tool_use' : 'end_turn'),
    usage,
  };
}

export function modelMessageJson(message: ModelMessage): unknown {
  return jsonValue(message);
}
