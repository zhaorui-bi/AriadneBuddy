# Architecture

AriadneBuddy combines four layers:

1. **Product layer** (repository root) — the Electron desktop shell
   (`main.js`), the `bin/ariadnebuddy` launcher, brand assets, packaging, and
   release tooling.
2. **Ariadne-native runtime** (`runtime/`) — sessions, model providers, tools,
   MCP, plugins, skills, the local Web server, and the scientific research
   controller.
3. **Deterministic science layer** (`runtime/backend/ariadne_cli.py`) — a
   versioned JSON adapter over an external
   [ariadne-tps](https://github.com/zhaorui-bi/Ariadne) checkout: HMM retrieval,
   ESM2 semantic scoring, and feature-space structure retrieval. Scientific
   numbers come from this layer as engine artifacts, never from the
   conversational model.
4. **Interaction layer** — CLI, persistent terminal REPL, Ariadne-owned Web UI,
   and Electron desktop, all sharing the same runtime and research controller.

## System overview

```mermaid
flowchart LR
  Inputs["Research inputs (FASTA · HMM · CSV · Briefs)"] --> UI["Web · Electron Desktop · CLI / TUI"]
  UI --> Runtime["Ariadne-native runtime (SSE streaming · Sessions · Tools)"]
  Runtime --> Caps["Capabilities (Plugins -> Skills & MCP)"]
  Runtime --> Campaign["Campaign Runner (Budgets · Gates · Recovery · Reports)"]
  Runtime --> Controller["Research Controller (Gated 11-stage state machine)"]
  Campaign --> Controller
  Controller --> Engines["Deterministic Ariadne engines (HMM · ESM2 · Structure · Audit)"]
  Controller --> Desk["Research Desk & human gates"]
  Engines --> Desk
```

## Runtime layout

```text
runtime/
├── src/cli.ts                 command dispatch and terminal entry points
├── src/cli-args.ts            per-command flags and research actions
├── src/config.ts              TOML configuration and diagnostics
├── src/harness.ts             sessions, event stream, tool loop, persistence
├── src/model.ts               OpenAI/Anthropic HTTP provider adapters
├── src/tools.ts               bounded file, search, and shell tools
├── src/providers.ts           provider presets and transport validation
├── src/server.ts              native Fastify server and bearer authentication
├── src/research-web.ts        Research Desk HTTP routes
├── src/plugins.ts             ariadne.plugin.json plugin manager
├── src/skills.ts              Markdown skill discovery
├── src/mcp/                   standard MCP server and client
├── src/ariadne/               scientific tools, jobs, provenance, controller
├── src/campaigns/             autonomous campaign store, runner, and reports
├── backend/                   Python adapter and AFPK workflow
├── plugins/                   bundled Ariadne plugins
├── skills/                    built-in Ariadne skills
├── theme/                     shared appearance and branded workspaces
├── web/                       Ariadne-owned Chat shell and static assets
├── test/                      runtime and scientific controller tests
└── scripts/                   build, contract, and smoke checks
```

The runtime has no dependency on an external agent SDK. Model providers are
called over HTTP, MCP uses the standard Model Context Protocol SDK, and plugin
manifests use `ariadne.plugin.json`.

## Command line

`runtime/dist/cli.mjs` is the only CLI entry point. `bin/ariadnebuddy` resolves a
suitable Node executable and runs it.

| Command | Behavior |
| --- | --- |
| *(none)* / `tui` | native persistent terminal workbench |
| `run "<prompt>"` | one-shot session; streams one response and exits |
| `chat` | lightweight persistent REPL |
| `web` | starts the native local Web server |
| `doctor` | checks runtime, provider, backend, MCP, Web assets, and permissions |
| `onboard` | configures home, provider, backend, MCP, and skills |
| `research <action>` | model-free control of durable research tasks |
| `campaign <action>` | create, run, pause, approve gates, cancel, and inspect reports for discovery campaigns |
| `reset` | prints a deletion plan; removes nothing until `--yes` |
| `config show` | prints effective configuration |
| `tools` | lists the Ariadne MCP tool catalog |
| `info` / `version` | prints paths or version |

`run`, `chat`, and `tui` accept `--home`, `--model`, `--workdir`, `--permission
auto|manual|yolo`, and `--session ID`. `run` also accepts `--quiet` and `--json`.
`web` accepts `--port`, `--host`, `--no-open`, and `--home`.

Exit codes: `0` completed, `1` rejected arguments or failed required checks,
`130` interrupted during `run`/`chat`.

## Sessions and model providers

A session persists ordered messages, tool calls, tool results, model alias,
work directory, permission mode, and timestamps under the private Ariadne home.
The runtime emits `turn.started`, `assistant.delta`, `tool.call.started`,
`tool.call.completed`, `turn.ended`, and `error` events for CLI and Web consumers.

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

Supported provider protocols are OpenAI-compatible Chat Completions, OpenAI
Responses, and Anthropic Messages. API keys are read from environment variables
or stored in the private config file; they never enter research manifests.

## Tools and MCP

Built-in tools provide bounded workspace file reads/writes/edits, glob, grep,
and shell execution. Write and shell tools are denied in manual permission mode.
MCP uses the standard SDK over stdio for the built-in Ariadne server and configured
local servers.

`ariadnebuddy tools` lists the MCP schemas and annotations:

| Group | Tools |
| --- | --- |
| table analysis | `ariadne_analyze_table` |
| engines (9) | `ariadne_status`, `ariadne_catalog`, `ariadne_build_hmm`, `ariadne_discover`, `ariadne_filter`, `ariadne_score_candidates`, `ariadne_classify`, `ariadne_pipeline_run`, `ariadne_audit_nomination` |
| durable jobs (6) | `ariadne_job_list`, `ariadne_job_status`, `ariadne_job_manifest`, `ariadne_job_log`, `ariadne_job_artifacts`, `ariadne_job_cancel` |
| research controller (6) | `ariadne_research_create`, `ariadne_research_status`, `ariadne_research_list`, `ariadne_research_advance`, `ariadne_research_respond`, `ariadne_research_cancel` |

## Research controller and jobs

`src/ariadne/research.ts` is the gated closed-loop state machine: readiness →
literature → hypothesis → pathway → discovery → filtering → nomination → audit →
experiment → validation → iteration → handoff. Knowledge stages are JSON
artifacts frozen with SHA-256 fingerprints. Compute stages launch deterministic
engine jobs. Every decision increments the task version; stale decisions are
rejected with `409`. Iteration is bounded to four rounds.

Job runners are detached processes. Jobs survive session exit and carry
`run-manifest.json` fingerprints for requests, inputs, scientific configuration,
and outputs. The controller re-verifies those fingerprints before consuming a
stage result.

## Campaign runner

`src/campaigns/` adds an autonomous campaign layer above the research controller.
A campaign stores a project brief, stage timeline, decisions, candidates, budget,
and report references under the private Ariadne home. The runner reuses the
research controller for scientific stages, deduplicates stage artifacts and
events across polling cycles, supports optional model-assisted knowledge-stage
synthesis with strict schema/candidate grounding and deterministic fallback
(`synthesisMode`), recovers interrupted `running` campaigns on server startup,
records automatic or human decisions, enforces job and wall-clock budgets, and
stops before experimental validation when no experimental record exists. The Web
Campaigns workspace, `/api/v1/campaigns` routes (including `/gate` and `/approve`),
and `ariadnebuddy campaign` CLI expose intake, start, pause, gate approval,
cancel, status, candidates, and downloadable Markdown/JSON reports.

## Web and desktop

`src/server.ts` starts a native Fastify server, serves `runtime/web`, and
registers Research Desk, Campaigns, Capabilities, `/api/v1/meta`, and session
CRUD (`GET`/`POST`/`PATCH`/`DELETE /api/v1/sessions`) routes. The default bind
is `127.0.0.1:58627`; the launch URL carries a bearer token. API routes require
that token, and active chat streams cancel automatically on client disconnect.

The Web shell is Ariadne-owned and contains Chat (with pure-DOM Markdown/table
rendering, collapsible thinking and tool cards, Stop-generation controls, model
selection, sidebar Research Tasks, `/?researchSession=` deep-linking, and
English/Chinese + light/dark switching), Campaigns, Discovery Programs,
Capabilities, and the Research Desk. `runtime/scripts/build-web.mjs`
synchronizes theme assets into `runtime/web`; generated files are not edited by
hand.

`main.js` owns the Electron window, persists window state, launches the native
runtime, and provides startup recovery, logs, tray controls, and the About panel.
The desktop package includes `runtime/dist`, `runtime/skills`, `runtime/plugins`,
`runtime/backend`, and `runtime/web`.

## Plugins and skills

Plugins use `ariadne.plugin.json` and may declare skills, MCP servers, commands,
and display metadata. Installed plugins live under the private Ariadne home.
Built-in plugins live in `runtime/plugins`. Skills remain Markdown files with
YAML frontmatter and are discovered and deduplicated across built-in directories,
`extra_skill_dirs`, and enabled plugins; enabled plugin stdio MCP servers are
attached to sessions alongside `mcp.json`.

## Security boundaries

- Loopback bind and bearer-token API authentication by default.
- Remote model providers must use HTTPS; HTTP is restricted strictly to loopback
  hosts (`localhost`, `127.0.0.0/8`, `::1`).
- Strict session, task, and campaign ID validation prevents path traversal.
- Private `0700` home and `0600` config/session files on POSIX systems.
- Symbolic links rejected for research inputs and artifact reads.
- Atomic writes (`fsync` + rename) for configuration, sessions, plugin state,
  research tasks, and campaign records.
- Bounded file, output, process, and job execution.
- No remote telemetry or upstream account system.
- Third-party notices and SBOM are generated from the npm dependency graph.

## Validation

`npm run check` runs syntax checks, lint, typecheck, unit tests, Python adapter
tests, desktop startup, packaging, MCP smoke, research smoke, campaign smoke,
Web smoke, license checks, and repository/theme/desk contracts.
