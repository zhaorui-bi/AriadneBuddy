import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

import type { ToolSchema } from '../model';

export interface McpToolResult {
  readonly content: string;
  readonly isError: boolean;
}

export class McpConnection {
  readonly #client: Client;
  readonly #transport: StdioClientTransport;
  #tools: readonly ToolSchema[] = [];

  constructor(name: string, command: string, args: readonly string[], env: Record<string, string>) {
    this.#client = new Client({ name: 'ariadne-buddy', version: '0.1.0-beta.1' });
    this.#transport = new StdioClientTransport({ command, args: [...args], env, stderr: 'pipe' });
    this.#client.onerror = () => {};
  }

  async connect(): Promise<void> {
    await this.#client.connect(this.#transport);
    const result = await this.#client.listTools();
    this.#tools = result.tools.map((tool) => ({
      name: tool.name,
      description: tool.description ?? '',
      parameters: tool.inputSchema as Record<string, unknown>,
    }));
  }

  tools(): readonly ToolSchema[] {
    return this.#tools;
  }

  async callTool(name: string, args: Record<string, unknown>): Promise<McpToolResult> {
    const result = await this.#client.callTool({ name, arguments: args });
    const content = Array.isArray(result.content)
      ? result.content.map((item) => item.type === 'text' ? item.text : JSON.stringify(item)).join('\n')
      : JSON.stringify(result.content);
    return { content, isError: result.isError === true };
  }

  async close(): Promise<void> {
    await this.#client.close();
  }
}
