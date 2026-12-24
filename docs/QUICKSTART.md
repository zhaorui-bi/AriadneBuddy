# Quick start

English | [简体中文](./zh-CN/QUICKSTART.md)

This page is a first-run path: from an empty machine to a reviewed research
task. Every command below is accepted by `./bin/ariadnebuddy <command> --help`.

## 1. Prerequisites

- Node.js ≥ 24.15 and npm 12.
- Python 3.10+ with an [ariadne-tps](https://github.com/zhaorui-bi/Ariadne)
  checkout and its environment (`pyhmmer`, `pyrodigal`, `scikit-learn`,
  `openpyxl`, `numpy`). A checkout-local `.venv` is detected automatically.
- Optional ESM2 dependencies: `pip install ariadne-tps[esm]`.
- A conversational model provider. An API key is enough; there is no login
  flow. Presets are `zai` and `deepseek`; any OpenAI/Anthropic-compatible
  endpoint can be configured as `custom`.

The scientific engines stay external: AriadneBuddy bridges a checkout and does
not vendor the Ariadne Python engine or datasets.

## 2. Install and build

```bash
git clone https://github.com/zhaorui-bi/AriadneBuddy.git
cd AriadneBuddy
npm ci
npm run build
```

`npm run build` builds the Ariadne-native runtime and synchronizes the Web assets.
No pnpm workspace or upstream agent engine is required.

## 3. Onboard

```bash
export ZAI_API_KEY="..."
./bin/ariadnebuddy onboard --yes --home ~/.ariadne \
  --ariadne-repo /path/to/Ariadne \
  --provider zai --api-key-env ZAI_API_KEY
```

Onboarding checks the home, configures the model provider, probes the Ariadne
backend, registers the `ariadne` MCP server, and registers built-in skills. The
home is created with `0700` permissions on POSIX systems.

`--import-from DIR` copies `config.toml`, `mcp.json`, and `ariadne.json` from
another Ariadne home. It does not import data from any other agent product.

### Model providers

Prefer environment-variable keys:

```bash
./bin/ariadnebuddy onboard --provider deepseek --api-key-env DEEPSEEK_API_KEY
./bin/ariadnebuddy onboard --provider zai --api-key-env ZAI_API_KEY
./bin/ariadnebuddy onboard --provider custom --base-url https://host/v1 \
  --model my-model --api-key-env LAB_API_KEY --provider-type openai
```

`--provider-type` accepts `anthropic`, `openai`, and `openai_responses`.
`--api-key KEY` stores the key in `config.toml`; prefer `--api-key-env VAR`.

### Backend

```bash
./bin/ariadnebuddy onboard --ariadne-repo /path/to/Ariadne
./bin/ariadnebuddy onboard --ariadne-command '["uv","run","ariadne"]'
```

The interpreter resolves from `ARIADNE_PYTHON`, a checkout-local `.venv` or
`venv`, then `python3`/`python` on `PATH`.

## 4. Verify

```bash
./bin/ariadnebuddy doctor --probe --probe-model
./bin/ariadnebuddy tools
```

`doctor` checks Node, home and work directories, job storage, model config,
provider transport, backend health, MCP entry, Web assets, skills, and private
permissions. `--probe-model` performs a provider round-trip. `--json` emits a
machine-readable report.

## 5. Launch

```bash
./bin/ariadnebuddy web
npm start
./bin/ariadnebuddy tui
```

- `web` starts the native local Web workbench and opens the browser (with
  streaming Markdown/table rendering, collapsible tool cards, Stop-generation
  controls, persisted session rename/delete, sidebar Research Tasks, and
  English/Chinese + light/dark switching).
- `npm start` opens the Electron desktop app.
- `tui`, `chat`, and the bare `ariadnebuddy` command open the native persistent
  terminal workbench (`--session ID` resumes a saved session; type `/help` for
  `/sessions`, `/use`, `/model`, `/tools`, `/skills`, and `/clear`).

The Web launch URL contains a bearer token. Keep it private. Use `--port 0` to
choose a free port and `--no-open` to avoid opening the browser.

## 6. Discovery programs and capabilities

In the Web or desktop sidebar:

1. Open **Discovery programs** and choose clustered core enzyme, non-clustered
   post-modification, cross-kingdom symbiosis, broad mining, or mechanism
   validation.
2. Click **Use in Chat** to insert the research prompt.
3. Open **Capabilities** to browse bundled plugins, install them, or manage
   enabled plugins.
4. Use **MCP** to add and test a local stdio server or an HTTP/SSE endpoint.

Plugins use `ariadne.plugin.json`. The bundled Eukaryotic Discovery plugin
creates structured discovery profiles and evidence plans before compute.

## 7. Autonomous discovery campaigns

Open **Campaigns** in the Web or desktop sidebar, or control campaigns directly
from the command line. Create a project brief with the organism, compound class,
enzyme role, pathway type, input FASTA/HMM/reference paths, `synthesisMode`
(`auto` for model + schema-checked fallback, or `deterministic`), and a hard
job/wall-clock budget. The runner advances through literature, hypothesis,
pathway, deterministic screening, audit, experimental design, and a downloadable
Markdown/JSON report, pausing at gates whenever manual approval is configured.

A ready-to-adapt coral CeeSs brief is available at
[`examples/cases/campaign-ceess.json`](../examples/cases/campaign-ceess.json).

```bash
./bin/ariadnebuddy campaign create --input examples/cases/campaign-ceess.json --start
./bin/ariadnebuddy campaign list
./bin/ariadnebuddy campaign approve --id campaign_0123456789abcdef01234567
./bin/ariadnebuddy campaign report --id campaign_0123456789abcdef01234567
```

Run the deterministic fixture end-to-end check with:

```bash
npm run smoke:campaign
```

## 8. Research Desk

Start a task from Chat or open **New discovery task** in the Research Desk. The
desk supports an existing nomination request JSON or guided target class,
protein FASTA, query HMM, and reference directory. **New AFPK task** opens the
molluscan three-profile KS screen.

The desk shows the objective, discovery profile, jobs, artifacts, trajectory,
audit, and human gates. Compute, Artifacts, and Trajectory tabs are available
from **Activity and files**. Decisions require a reason and the current task
version.

## 9. Model-free research control

```bash
./bin/ariadnebuddy research create  --input request.json
./bin/ariadnebuddy research status  --id research_0123456789abcdef01234567
./bin/ariadnebuddy research list
./bin/ariadnebuddy research advance --id research_0123456789abcdef01234567
./bin/ariadnebuddy research respond --input respond.json
./bin/ariadnebuddy research cancel  --input cancel.json
```

`create` freezes the mandate; `advance` moves one stage; `respond` answers an
open attention item; `cancel` closes the task with a reason. Every action uses
the same schema as the corresponding MCP tool.

## 10. Reset

```bash
./bin/ariadnebuddy reset --home ~/.ariadne
./bin/ariadnebuddy reset --home ~/.ariadne --yes
```

Reset prints the deletion plan and exits non-zero until `--yes` is supplied. It
removes the AriadneBuddy home and, unless `--keep-jobs` is set, the research job
storage. It does not touch any other agent product's data.

## Exit codes

| Code | Meaning |
| --- | --- |
| 0 | command completed |
| 1 | arguments rejected, required check failed, or setup incomplete |
| 130 | interrupted with Ctrl+C during `run` or `chat` |

## Related

- [FAQ](./FAQ.md) · [Troubleshooting](./TROUBLESHOOTING.md) · [Glossary](./GLOSSARY.md)
- [Research tasks](./RESEARCH_TASKS.md) · [Scientific workflow](./SCIENTIFIC_WORKFLOWS.md)
- [Architecture](./ARCHITECTURE.md) · [Runtime migration](./RUNTIME_MIGRATION.md)
