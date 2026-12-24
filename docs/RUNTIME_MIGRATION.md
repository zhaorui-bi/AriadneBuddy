# Ariadne-native runtime

## Goal

AriadneBuddy runs on an Ariadne-owned runtime while preserving the scientific
controller, tools, provenance, Web experience, desktop shell, and terminal entry
points.

A clean checkout must install, build, test, and launch using only the root npm
dependency graph and the `runtime/` source tree.

## Layout

```text
runtime/
├── src/
│   ├── cli.ts
│   ├── config.ts
│   ├── harness.ts
│   ├── model.ts
│   ├── providers.ts
│   ├── server.ts
│   ├── plugins.ts
│   ├── skills.ts
│   ├── tools.ts
│   ├── mcp/
│   └── ariadne/
├── backend/
├── skills/
├── plugins/
├── theme/
├── web/
├── test/
└── scripts/
```

The root Electron shell and `bin/ariadnebuddy` launcher point to `runtime/`.
There is no vendored agent monorepo or generated upstream Web bundle.

## Runtime contracts

### Session

A session stores its id, title, work directory, model alias, permission mode,
ordered messages, tool calls, tool results, and timestamps. The event stream is
provider-neutral: `turn.started`, `assistant.delta`, `tool.call.started`,
`tool.call.completed`, `turn.ended`, and `error`.

### Model providers

Provider adapters are HTTP-only:

- OpenAI-compatible Chat Completions;
- OpenAI Responses;
- Anthropic Messages;
- configurable local OpenAI-compatible endpoints.

Configuration remains TOML-compatible:

```toml
default_model = "provider/model"

[providers.provider]
type = "openai"
base_url = "https://example.com/v1"
api_key_env = "EXAMPLE_API_KEY"

[models."provider/model"]
provider = "provider"
model = "model"
max_context_size = 131072
capabilities = ["tool_use"]
```

### Tools and MCP

Built-in tools provide bounded file read/write/edit, glob, grep, and shell
execution. MCP uses the standard Model Context Protocol SDK and stdio transport.
The existing `ariadne` MCP server remains unchanged at the protocol level.

### Plugins and skills

Plugins use `ariadne.plugin.json` and may declare skills, MCP servers, commands,
and metadata. Skill discovery remains Markdown plus YAML frontmatter.

### Web and terminal

The Ariadne-owned Web shell contains Chat, Campaigns, Discovery Programs,
Capabilities, and the Research Desk. The terminal command opens a native
persistent REPL with the same session runtime, `--session` resumption, and slash
commands.

## Validation matrix

- `npm ci && npm run build`
- `npm test`
- `npm run typecheck`
- `npm run lint`
- `npm run test:adapter`
- `npm run smoke:mcp`
- `npm run smoke:research`
- `npm run smoke:campaign`
- `npm run smoke:web`
- `npm run test:desktop-startup`
- `npm run test:packaging`
- `npm run check:licenses`
- `npm run check:repo`

## Compatibility policy

- Existing `config.toml`, `mcp.json`, research tasks, jobs, and artifacts remain
  readable.
- Existing user data under `ariadne-data/` is preserved.
- Scientific outputs and gate semantics do not change during runtime work.
- No remote telemetry or account system is enabled.
