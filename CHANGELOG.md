# Changelog

All notable user-facing changes are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and semantic
versioning.

## [Unreleased]

### Added

- Autonomous discovery campaigns with project intake, staged execution, budget
  limits, decision records, candidate comparison, startup recovery, researcher gate
  controls (`POST /api/v1/campaigns/:id/gate` and `/approve`), optional
  model-assisted knowledge-stage synthesis with schema/candidate grounding and
  deterministic fallback (`synthesisMode`), and downloadable Markdown/JSON run reports.
- `ariadnebuddy campaign <list|create|status|start|pause|approve|cancel|report>` CLI
  subcommand for scripted and terminal campaign control.
- Real SSE streaming across OpenAI Chat Completions, OpenAI Responses, and Anthropic
  Messages (including thinking/reasoning deltas and per-turn abort/cancellation).
- Web workbench upgrades: pure-DOM Markdown/table/code-block rendering with copy
  actions, collapsible thinking and tool-call cards, Stop-generation button, model
  selector, persisted session rename/delete (`PATCH`/`DELETE /api/v1/sessions/:id`),
  `/api/v1/meta`, sidebar Research Tasks list with AFPK badges, `/?researchSession=`
  deep-link routing, and 中/EN locale plus light/dark scheme toggles.
- Terminal REPL slash commands (`/help`, `/sessions`, `/use`, `/new`, `/model`,
  `/tools`, `/skills`, `/clear`, `/exit`), `--session ID` resumption on `run`/`chat`/`tui`,
  and turn-scoped Ctrl+C cancellation.
- A classical parchment-and-aegean appearance layer shared by the chat shell, the
  Research Desk, the desktop splash, and the desktop About panel, built from four
  pigments and engraved ornament.
- A Research Desk frame with notice tones, illustrated empty states, sticky and
  print-ready tables, a keyboard and screen-reader contract, and in-desk creation of
  AFPK screening tasks.
- A desktop About panel, persisted window bounds, an engine log, and startup failure
  recovery.
- Theme and desk contract checks that run inside `npm run check:repo`.
- Documentation for the design language, the keyboard contract, the vocabulary, and
  worked artifact examples.
- `ariadnebuddy tui` as a first-class command, `ariadnebuddy reset` with a printed plan
  that removes nothing until `--yes`, and `ariadnebuddy config show` for the effective
  provider, model, backend, skill directories, and MCP registration.
- `ariadnebuddy doctor --probe-model` for provider connectivity, `--quiet` and `--json`
  on `run` for script-friendly output, and a global `--no-telemetry`.
- `POST /api/v1/ariadne/research` so a generic (non-AFPK) research task can be started
  from the Research Desk.

### Changed

- Replaced the vendored upstream agent runtime with an Ariadne-native runtime,
  Web shell, plugin format, provider adapters, and terminal REPL.
- The chat shell now carries a meander entablature, serif conversation typography, and
  a dedicated AFPK task group in the session list.
- Onboarding now reports numbered progress and fails with the exact corrective command
  when it finishes without a configured model provider; the backend command is validated
  before it is recorded.

### Fixed

- Multi-turn tool-call serialization for Anthropic Messages (`tool_use` blocks and
  merged `tool_result` turns) and OpenAI Responses (`instructions`, `function_call`,
  `function_call_output`).
- Built-in and enabled plugin skill/MCP discovery in `AriadneSession`, plugin source
  persistence in `setPluginEnabled`, cross-restart session listing, session ID path
  validation, atomic config/session writes, nested-directory `write_file`, and strict
  loopback IPv4 checks in `isLoopbackHost`.
- Campaign polling deduplication for stage artifacts and events, deterministic sorted
  directory fingerprinting, macOS canonical workspace path resolution, and extraction
  of `experimentDesigns` / `negativeFindings` into campaign run reports.
- `ariadnebuddy tui` forwarding of `--home`, `--model`, `--workdir`, `--permission`,
  and `--session`, plus stale `build:engine` remediation hints in `doctor`.

## [0.1.0-beta.1] - 2026-11-08

### Added

- AriadneBuddy: a multi-agent scientific-discovery workbench rebuilt on the
  OpenAqua-Harness template around the ariadne-tps deterministic engines
  (HMM retrieval, ESM2 semantic scoring, feature-space structure retrieval).
- Gated closed-loop research controller: literature → hypothesis → pathway →
  discovery → filtering → nomination → audit → experiment → validation →
  iteration → handoff, with human decision gates and ESM availability waivers.
- 21 MCP tools, durable jobs with provenance manifests, a deterministic
  nomination audit, branded Greek/Roman Web UI, skills, and desktop app.

[Unreleased]: https://github.com/zhaorui-bi/AriadneBuddy/compare/6acc5252aff11946f6be8eca23882662ba4e8cb8...main
[0.1.0-beta.1]: https://github.com/zhaorui-bi/AriadneBuddy/tree/6acc5252aff11946f6be8eca23882662ba4e8cb8
