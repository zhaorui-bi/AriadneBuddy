import { constants } from 'node:fs';
import { accessSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { spawn } from 'node:child_process';

import { z } from 'zod';

import type { ToolSchema } from './model';

export type PermissionMode = 'auto' | 'manual' | 'yolo';

export interface ToolContext {
  readonly workDir: string;
  readonly permission: PermissionMode;
  readonly signal?: AbortSignal;
  readonly onOutput?: (text: string) => void;
}

export interface ToolDefinition {
  readonly name: string;
  readonly description: string;
  readonly inputSchema: z.ZodType;
  readonly destructive: boolean;
  readonly execute: (args: Record<string, unknown>, context: ToolContext) => Promise<string> | string;
}

const MAX_FILE_BYTES = 2_000_000;
const MAX_OUTPUT_CHARS = 30_000;
const MAX_BUFFER_CHARS = MAX_OUTPUT_CHARS + 4_096;

function resolveInside(workDir: string, value: string): string {
  const canonicalWorkDir = realpathSync(workDir);
  const file = value.trim();
  const absolute = path.resolve(canonicalWorkDir, file);
  const relative = path.relative(canonicalWorkDir, absolute);
  if (file === '' || path.isAbsolute(file) || file.startsWith('~') || relative === '' || relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
    throw new Error('Select a file inside the current workspace using a relative path.');
  }
  const stat = lstatSync(absolute);
  if (!stat.isFile() || stat.isSymbolicLink() || realpathSync(absolute) !== absolute) {
    throw new Error('Select a regular workspace file without symbolic links.');
  }
  return absolute;
}

function resolveWritableInside(workDir: string, value: string): string {
  const canonicalWorkDir = realpathSync(workDir);
  const file = value.trim();
  const absolute = path.resolve(canonicalWorkDir, file);
  const relative = path.relative(canonicalWorkDir, absolute);
  if (file === '' || path.isAbsolute(file) || file.startsWith('~') || relative === '' || relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
    throw new Error('Write inside the current workspace using a relative path.');
  }
  if (existsSync(absolute)) {
    const stat = lstatSync(absolute);
    if (stat.isSymbolicLink() || stat.isDirectory() || realpathSync(absolute) !== absolute) {
      throw new Error('Cannot overwrite a directory or symbolic link.');
    }
  }
  let parent = path.dirname(absolute);
  for (;;) {
    if (existsSync(parent)) {
      const stat = lstatSync(parent);
      if (stat.isSymbolicLink() || !stat.isDirectory() || realpathSync(parent) !== parent) {
        throw new Error('Workspace path contains a symbolic link or non-directory ancestor.');
      }
    }
    if (parent === canonicalWorkDir) break;
    const next = path.dirname(parent);
    if (next === parent) break;
    parent = next;
  }
  return absolute;
}

function bounded(text: string): string {
  return text.length <= MAX_OUTPUT_CHARS ? text : `${text.slice(0, MAX_OUTPUT_CHARS)}\n… output truncated`;
}

function globToRegExp(pattern: string): RegExp {
  const normalized = pattern.replaceAll('\\', '/').replace(/^\.\//, '');
  let source = '^';
  for (let index = 0; index < normalized.length; index += 1) {
    const char = normalized[index]!;
    if (char === '*') {
      if (normalized[index + 1] === '*') {
        source += '.*';
        index += 1;
      } else source += '[^/]*';
    } else if (char === '?') source += '[^/]';
    else source += char.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`${source}$`);
}

function walk(workDir: string, directory = workDir, depth = 0): string[] {
  if (depth > 8) return [];
  const files: string[] = [];
  let entries;
  try { entries = readdirSync(directory, { withFileTypes: true }); } catch { return files; }
  for (const entry of entries) {
    if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === 'dist' || entry.name === 'coverage') continue;
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...walk(workDir, absolute, depth + 1));
    else if (entry.isFile()) files.push(path.relative(workDir, absolute).split(path.sep).join('/'));
    if (files.length >= 2_000) return files;
  }
  return files;
}

function resolveShell(command: string): { readonly bin: string; readonly args: readonly string[] } {
  if (process.platform === 'win32') {
    return { bin: process.env['ComSpec'] ?? 'cmd.exe', args: ['/d', '/s', '/c', command] };
  }
  const bashPath = existsSync('/bin/bash') ? '/bin/bash' : '/bin/sh';
  return { bin: bashPath, args: bashPath.endsWith('bash') ? ['-lc', command] : ['-c', command] };
}

export const BUILTIN_TOOLS: readonly ToolDefinition[] = [
  {
    name: 'read_file',
    description: 'Read a UTF-8 text file from the current workspace.',
    inputSchema: z.object({ path: z.string().min(1), start_line: z.number().int().positive().optional(), end_line: z.number().int().positive().optional() }).strict(),
    destructive: false,
    execute(args, context) {
      const file = resolveInside(context.workDir, String(args['path']));
      const size = lstatSync(file).size;
      if (size > MAX_FILE_BYTES) throw new Error('File exceeds the 2 MB read limit.');
      const lines = readFileSync(file, 'utf8').split(/\r?\n/);
      const start = Number(args['start_line'] ?? 1);
      const end = Number(args['end_line'] ?? lines.length);
      return bounded(lines.slice(start - 1, end).map((line, index) => `${String(start + index).padStart(6, ' ')}  ${line}`).join('\n'));
    },
  },
  {
    name: 'write_file',
    description: 'Write a UTF-8 text file inside the current workspace.',
    inputSchema: z.object({ path: z.string().min(1), content: z.string() }).strict(),
    destructive: true,
    execute(args, context) {
      if (context.permission === 'manual') throw new Error('Writes require automatic permission or explicit approval.');
      const file = resolveWritableInside(context.workDir, String(args['path']));
      mkdirSync(path.dirname(file), { recursive: true });
      writeFileSync(file, String(args['content']), { mode: 0o600 });
      return `wrote ${path.relative(realpathSync(context.workDir), file)}`;
    },
  },
  {
    name: 'edit_file',
    description: 'Replace one exact string in a workspace text file.',
    inputSchema: z.object({ path: z.string().min(1), search: z.string().min(1), replace: z.string() }).strict(),
    destructive: true,
    execute(args, context) {
      if (context.permission === 'manual') throw new Error('Edits require automatic permission or explicit approval.');
      const file = resolveInside(context.workDir, String(args['path']));
      const content = readFileSync(file, 'utf8');
      const search = String(args['search']);
      if (content.split(search).length !== 2) throw new Error('search text must match exactly once');
      writeFileSync(file, content.replace(search, String(args['replace'])), { mode: 0o600 });
      return `edited ${path.relative(realpathSync(context.workDir), file)}`;
    },
  },
  {
    name: 'glob',
    description: 'List workspace files matching a glob pattern.',
    inputSchema: z.object({ pattern: z.string().min(1) }).strict(),
    destructive: false,
    execute(args, context) {
      const matcher = globToRegExp(String(args['pattern']));
      return walk(context.workDir).filter((file) => matcher.test(file)).join('\n') || 'no matching files';
    },
  },
  {
    name: 'grep',
    description: 'Search workspace text files with a regular expression.',
    inputSchema: z.object({ pattern: z.string().min(1), glob: z.string().optional(), max_results: z.number().int().positive().max(200).optional() }).strict(),
    destructive: false,
    execute(args, context) {
      const expression = new RegExp(typeof args['pattern'] === 'string' ? args['pattern'] : '', 'i');
      const glob = typeof args['glob'] === 'string' ? globToRegExp(args['glob']) : undefined;
      const limit = Number(args['max_results'] ?? 100);
      const matches: string[] = [];
      for (const file of walk(context.workDir)) {
        if (glob !== undefined && !glob.test(file)) continue;
        let text: string;
        try { text = readFileSync(path.join(context.workDir, file), 'utf8'); } catch { continue; }
        if (text.includes('\u0000')) continue;
        const lines = text.split(/\r?\n/);
        for (let index = 0; index < lines.length; index += 1) {
          if (!expression.test(lines[index]!)) continue;
          matches.push(`${file}:${String(index + 1)}:${lines[index]!.slice(0, 500)}`);
          if (matches.length >= limit) return bounded(matches.join('\n'));
        }
      }
      return matches.join('\n') || 'no matches';
    },
  },
  {
    name: 'bash',
    description: 'Run a bounded shell command inside the current workspace.',
    inputSchema: z.object({ command: z.string().min(1), timeout_ms: z.number().int().positive().max(120_000).optional() }).strict(),
    destructive: true,
    execute(args, context) {
      if (context.permission === 'manual') throw new Error('Shell commands require automatic permission or explicit approval.');
      if (context.signal?.aborted) return Promise.reject(new Error('Command cancelled.'));
      const shell = resolveShell(String(args['command']));
      return new Promise<string>((resolve, reject) => {
        const child = spawn(shell.bin, [...shell.args], { cwd: context.workDir, stdio: ['ignore', 'pipe', 'pipe'] });
        let output = '';
        let truncated = false;
        let timedOut = false;
        let aborted = false;
        let killTimer: NodeJS.Timeout | undefined;
        const terminate = (): void => {
          child.kill('SIGTERM');
          killTimer = setTimeout(() => { child.kill('SIGKILL'); }, 2_000);
          killTimer.unref();
        };
        const timer = setTimeout(() => { timedOut = true; terminate(); }, Number(args['timeout_ms'] ?? 30_000));
        const onAbort = (): void => { aborted = true; terminate(); };
        context.signal?.addEventListener('abort', onAbort, { once: true });
        const append = (chunk: Buffer): void => {
          const text = chunk.toString();
          context.onOutput?.(text);
          if (output.length < MAX_BUFFER_CHARS) {
            output += text.slice(0, MAX_BUFFER_CHARS - output.length);
          } else {
            truncated = true;
          }
        };
        child.stdout.on('data', append);
        child.stderr.on('data', append);
        const cleanup = (): void => {
          clearTimeout(timer);
          if (killTimer !== undefined) clearTimeout(killTimer);
          context.signal?.removeEventListener('abort', onAbort);
        };
        child.once('error', (error) => { cleanup(); reject(error); });
        child.once('close', (code) => {
          cleanup();
          const finalOutput = truncated ? bounded(`${output} `) : bounded(output);
          if (aborted) reject(new Error('Command cancelled.'));
          else if (timedOut) reject(new Error(`command timed out: ${finalOutput}`));
          else if (code === 0) resolve(finalOutput || 'command completed');
          else reject(new Error(`command exited ${String(code)}: ${finalOutput}`));
        });
      });
    },
  },
];

export function toolSchemas(tools: readonly ToolDefinition[]): readonly ToolSchema[] {
  return tools.map((tool) => ({ name: tool.name, description: tool.description, parameters: z.toJSONSchema(tool.inputSchema) as Record<string, unknown> }));
}

export function assertWritableWorkspace(workDir: string): void {
  accessSync(workDir, constants.R_OK | constants.W_OK);
}
