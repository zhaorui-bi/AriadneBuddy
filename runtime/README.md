# AriadneBuddy runtime

Version: `0.1.0-beta.1`

`runtime/` contains the Ariadne-native agent runtime and scientific workbench.

It provides:

- persistent atomic sessions, per-turn cancellation, and a provider-neutral event stream;
- SSE streaming adapters for OpenAI Chat Completions, OpenAI Responses, and Anthropic Messages (with automatic JSON fallback and multi-turn tool-call serialization);
- bounded file, search, and shell tools;
- standard MCP client and server support (including enabled plugin MCP servers);
- `ariadne.plugin.json` plugin management and built-in/plugin Markdown skill discovery;
- the Research Desk, Campaigns, Discovery Programs, Capabilities, and Chat Web surfaces;
- the deterministic Ariadne science controller, jobs, provenance, and Python adapter;
- autonomous discovery campaigns with startup recovery, gate controls, optional model-assisted synthesis (`synthesisMode`), and Markdown/JSON reports;
- CLI, REPL slash commands, and Electron entry points used by the repository root.

## Commands

| Command | Behavior |
| --- | --- |
| `ariadnebuddy tui [options]` | native persistent terminal workbench (`--session`, `--model`, `--workdir`, `--permission`, `--home`) |
| `ariadnebuddy run "<prompt>"` | one-shot session; streams one response and exits (`--session`, `--quiet`, `--json`) |
| `ariadnebuddy chat [options]` | lightweight persistent REPL with `/help`, `/sessions`, `/use`, `/model`, `/tools`, `/skills`, `/clear` |
| `ariadnebuddy web [options]` | native local Web server and Ariadne-owned UI |
| `ariadnebuddy campaign <action>` | create, list, inspect, start, pause, approve gates, cancel, and read reports for discovery campaigns |
| `ariadnebuddy research <action>` | model-free research task control |
| `ariadnebuddy doctor [options]` | installation, backend, and provider checks |
| `ariadnebuddy onboard [options]` | provider, backend, MCP, and skill setup |
| `ariadnebuddy tools [--json]` | MCP tool catalog |
| `ariadnebuddy config show [--json]` | effective configuration |
| `ariadnebuddy reset [--yes]` | printed deletion plan; requires `--yes` |

## Development

From the repository root:

```bash
npm ci
npm run build
npm test
npm run typecheck
npm run lint
npm run smoke:web
npm run smoke:research
npm run smoke:campaign
npm run smoke:mcp
```

`npm run build:runtime` builds `runtime/dist`. `npm run build:web` synchronizes
`runtime/theme` into `runtime/web`. Do not edit generated `runtime/dist` files.

## Layout

| Path | Purpose |
| --- | --- |
| `src/harness.ts` | sessions, tool loop, events, skill/MCP attachment, atomic persistence |
| `src/model.ts` | SSE streaming HTTP adapters for OpenAI Chat/Responses & Anthropic |
| `src/config.ts` | TOML configuration, atomic writes, and diagnostics |
| `src/tools.ts` | bounded built-in workspace file, search, and shell tools |
| `src/server.ts` | native Fastify server, bearer authentication, session/campaign/meta APIs |
| `src/research-web.ts` | Research Desk routes |
| `src/plugins.ts` | Ariadne plugin manager and enabled plugin skills/MCP discovery |
| `src/skills.ts` | deduplicated Markdown skill discovery |
| `src/mcp/` | MCP server and client |
| `src/ariadne/` | scientific tools, jobs, provenance, controller |
| `src/campaigns/` | autonomous campaign store, runner, reports, and CLI commands |
| `backend/` | Python science adapter |
| `plugins/` | bundled Ariadne plugins |
| `skills/` | built-in Ariadne skills |
| `theme/` | shared appearance and branded workspaces |
| `web/` | Ariadne-owned Chat shell and static assets |
| `test/` | runtime, campaign, CLI, and scientific tests |
| `scripts/` | build, contract, and smoke checks |

## Environment

- `ARIADNE_HOME` (default `~/.ariadne`)
- `ARIADNE_WORKDIR`
- `ARIADNE_JOBS_DIR`
- `ARIADNE_REPO`
- `ARIADNE_COMMAND`
- `ARIADNE_PYTHON`
- `ARIADNE_AFPK_PYTHON`
- `ARIADNE_AFPK_FINDER_REPO`
- `ARIADNE_AFPK_FINDER_BIN`
- `ARIADNE_ESM_MODEL`
- `ARIADNE_ESM_DEVICE`
- `ARIADNE_CEESS_THRESHOLD`
- `ARIADNE_TOP_K`

The runtime does not enable remote telemetry or require an account login.
