# AriadneBuddy runtime

Version: `0.1.0-beta.1`

`runtime/` contains the Ariadne-native agent runtime and scientific workbench.

It provides:

- persistent sessions and a provider-neutral event stream;
- OpenAI-compatible, OpenAI Responses, and Anthropic Messages providers;
- bounded file, search, and shell tools;
- standard MCP client and server support;
- `ariadne.plugin.json` plugin management;
- Markdown skill discovery;
- the Research Desk, Discovery Programs, Capabilities, and Chat Web surfaces;
- the deterministic Ariadne science controller, jobs, provenance, and Python adapter;
- CLI and Electron entry points used by the repository root.

## Commands

| Command | Behavior |
| --- | --- |
| `ariadnebuddy tui` | native persistent terminal workbench |
| `ariadnebuddy run "<prompt>"` | one-shot session; streams one response and exits |
| `ariadnebuddy chat` | lightweight persistent REPL |
| `ariadnebuddy web` | native local Web server and Ariadne-owned UI |
| `ariadnebuddy doctor` | installation and configuration checks |
| `ariadnebuddy onboard` | provider, backend, MCP, and skill setup |
| `ariadnebuddy research <action>` | model-free research task control |
| `ariadnebuddy tools` | MCP tool catalog |
| `ariadnebuddy config show` | effective configuration |
| `ariadnebuddy reset` | printed deletion plan; requires `--yes` |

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
npm run smoke:mcp
```

`npm run build:runtime` builds `runtime/dist`. `npm run build:web` synchronizes
`runtime/theme` into `runtime/web`. Do not edit generated `runtime/dist` files.

## Layout

| Path | Purpose |
| --- | --- |
| `src/harness.ts` | sessions, tool loop, events, persistence |
| `src/model.ts` | HTTP model provider adapters |
| `src/config.ts` | TOML configuration and diagnostics |
| `src/tools.ts` | bounded built-in tools |
| `src/server.ts` | native Fastify server and authentication |
| `src/research-web.ts` | Research Desk routes |
| `src/plugins.ts` | Ariadne plugin manager |
| `src/skills.ts` | skill discovery |
| `src/mcp/` | MCP server and client |
| `src/ariadne/` | scientific tools, jobs, provenance, controller |
| `src/campaigns/` | autonomous campaign store, runner, and reports |
| `backend/` | Python science adapter |
| `plugins/` | bundled Ariadne plugins |
| `skills/` | built-in Ariadne skills |
| `theme/` | shared appearance and branded workspaces |
| `web/` | Ariadne-owned Chat shell and static assets |
| `test/` | runtime and scientific tests |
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
