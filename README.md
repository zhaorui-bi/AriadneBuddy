<h1 align="center">
  <img src="./build/icon.png" width="58" height="58" alt="">
  <br>
  AriadneBuddy
</h1>

<p align="center">A multi-agent intelligent workbench for eukaryotic natural-product biosynthesis discovery.</p>

<p align="center">
  <a href="#research-framework">Framework</a> &nbsp;·&nbsp;
  <a href="#workbench--runtime">Workbench</a> &nbsp;·&nbsp;
  <a href="#research-cases">Research cases</a> &nbsp;·&nbsp;
  <a href="#reproduce">Reproduce</a> &nbsp;·&nbsp;
  <a href="#citation">Citation</a> &nbsp;·&nbsp;
  <a href="./README.zh-CN.md">中文</a>
</p>

<p align="center"><sub>0.1.0-beta.1 &nbsp;·&nbsp; <a href="./LICENSE">MIT license</a></sub></p>

## <img src="./docs/images/icons/discovery.svg" width="22" height="22" alt="" align="top">Overview

AriadneBuddy follows a eukaryotic biosynthesis question from an auditable discovery brief and literature review through sequence–structure screening, computational nomination, and researcher-led validation. Animal and marine invertebrate pathways are the first-class use case, including clustered PKS/TPS core enzymes, non-clustered post-modification enzymes, and host–symbiont pathways. Researchers review evidence at explicit checkpoints and decide whether results support a handoff or another investigation round. [Scientific workflow](./docs/SCIENTIFIC_WORKFLOWS.md) · [Discovery programs](./docs/DISCOVERY_PROGRAMS.md)

The scientific foundation is **Ariadne**, the platform used in the published study of cembrene synthases in corals. [Ariadne engine](https://github.com/zhaorui-bi/Ariadne) · [Wang et al., *Journal of Natural Products* (2026)](https://doi.org/10.1021/acs.jnatprod.6c00686)

## <img src="./docs/images/icons/ring.svg" width="22" height="22" alt="" align="top">Research framework

<p align="center">
  <a href="./docs/images/ariadnebuddy-framework.png"><img src="./docs/images/ariadnebuddy-framework.png" alt="AriadneBuddy framework with three panels. Panel a shows research inputs entering Web, Desktop, or CLI/TUI interfaces backed by the Ariadne-native streaming runtime and capability plugins bundling Skills and MCP servers. Panel b shows autonomous and gated computational research from knowledge synthesis through gate review, deterministic engines, and nomination audit. Panel c shows candidate review, researcher-led experiments, validation review, and a verified handoff with Markdown and JSON run reports, plus a researcher-approved iteration loop and evidence provenance footer." width="900"></a>
</p>

**Figure 1.** Ariadne-native workbench, autonomous/gated computational research, and researcher-led validation in one auditable loop. The dashed arrow marks researcher-approved iteration. The product roadmap moves from auditable batch mining to sequence–structure dual-channel screening and then to a computation–experiment discovery loop.

| Layer | Role in the workflow | Evidence retained |
| --- | --- | --- |
| **Native runtime & capabilities** | Coordinates streaming multi-turn tool sessions (OpenAI Chat/Responses & Anthropic Messages), persistent sessions, and Plugins bundling reusable Skills and MCP servers. | Session transcripts, tool traces, and enabled skill/MCP provenance |
| **Knowledge synthesis** | Builds discovery briefs, reviews literature, develops testable hypotheses, and reconstructs clustered, non-clustered, or cross-kingdom pathways (model-assisted with schema/candidate grounding or deterministic fallback). | Cited sources, discovery profiles, evidence plans, hypotheses, and stage artifacts |
| **Deterministic engines** | Runs HMM retrieval, ESM2 semantic scoring, feature-space structure retrieval, local CSV/TSV validation (`ariadne_analyze_table`), and claim-evidence audits. | Scores, ranked shortlist, statistical reports, and SHA-256 run manifests |
| **Researcher review & campaigns** | Reviews nominations, approves or revises gates, records experimental measurements, and exports reproducible Markdown/JSON campaign reports. | Gate decisions, validation records, and run reports |

## <img src="./docs/images/icons/visualize.svg" width="22" height="22" alt="" align="top">Workbench & runtime

One Ariadne-native runtime and research controller serve every interface:

- **Web & Electron desktop workbench**: streaming Chat with Markdown/table/code rendering, collapsible thinking and tool cards, Stop-generation controls, model switching, persisted session management, Research Desk & AFPK sidebar navigation, and English/Chinese + light/dark switching.
- **Autonomous Campaigns**: bounded multi-stage runs (`intake → literature → hypothesis → pathway → discovery → filtering → nomination → audit → experiment → report`) with startup recovery, interactive gate approvals, optional model-assisted synthesis (`synthesisMode`), Research Desk handoff, and downloadable Markdown/JSON reports. [Campaign Runner](./docs/CAMPAIGN_RUNNER.md)
- **Terminal CLI & REPL**: `ariadnebuddy` / `tui` / `chat` with `--session` resumption, slash commands (`/sessions`, `/use`, `/model`, `/tools`, `/skills`, `/clear`), turn-scoped Ctrl+C cancellation, plus model-free `research` and `campaign` subcommands. [Architecture](./docs/ARCHITECTURE.md) · [Research task lifecycle](./docs/RESEARCH_TASKS.md)

## <img src="./docs/images/icons/flask.svg" width="22" height="22" alt="" align="top">Research cases

| Case | What you can inspect |
| --- | --- |
| **Coral cembrene synthases** | The CeeSs nomination request, autonomous campaign brief, and inputs to the Ariadne engines. [Case configuration](./examples/cases/ceess-coral-transcriptome.json) · [Campaign brief](./examples/cases/campaign-ceess.json) |
| **Molluscan AFPK screening** | A reanalysis of published KS domains using three HMM profiles, with an optional comparison to the original AFPK-finder and a shortlist for researcher review. [Case notes in Chinese](./examples/cases/AFPK_MOLLUSC.md) |

## <img src="./docs/images/icons/install.svg" width="22" height="22" alt="" align="top">Reproduce

For a source build, start with Node.js 24.15 or later and an [Ariadne checkout](https://github.com/zhaorui-bi/Ariadne) with its Python environment. The onboarding example uses Z.AI and expects `ZAI_API_KEY` in your local shell; DeepSeek, Anthropic, OpenAI Responses, and custom endpoints are also supported. ESM2 scoring requires the optional ESM dependencies. [Prerequisites and other providers](./docs/QUICKSTART.md)

```bash
git clone https://github.com/zhaorui-bi/AriadneBuddy.git
cd AriadneBuddy
npm ci
npm run setup
./bin/ariadnebuddy onboard --ariadne-repo /path/to/Ariadne \
  --provider zai --api-key-env ZAI_API_KEY
./bin/ariadnebuddy doctor --probe --probe-model
./bin/ariadnebuddy web
```

Use `npm start` for the desktop app, `./bin/ariadnebuddy` (or `tui`) for the terminal workbench, or `./bin/ariadnebuddy campaign create --input examples/cases/campaign-ceess.json --start` for autonomous CLI runs. [Quick start](./docs/QUICKSTART.md)

**Model-free demo.** With the Ariadne tutorial inputs in your engine checkout, run the real computation and inspect the candidate evidence. The demo records a placeholder for experimental validation.

```bash
ARIADNE_REPO=/path/to/Ariadne node runtime/scripts/run-real-engine-demo.mjs
```

`npm run smoke:research` and `npm run smoke:campaign` exercise the research controller and campaign runner with fixture adapters. [Examples and artifact formats](./docs/EXAMPLES.md) · [Verification commands](./CONTRIBUTING.md)

## <img src="./docs/images/icons/book.svg" width="22" height="22" alt="" align="top">Documentation

- [Quick start](./docs/QUICKSTART.md) · [Scientific workflow](./docs/SCIENTIFIC_WORKFLOWS.md) · [Discovery programs](./docs/DISCOVERY_PROGRAMS.md) · [Campaign Runner](./docs/CAMPAIGN_RUNNER.md) · [Research tasks](./docs/RESEARCH_TASKS.md)
- [Architecture](./docs/ARCHITECTURE.md) · [Visual design](./docs/DESIGN.md) · [Keyboard controls](./docs/KEYBOARD.md) · [FAQ](./docs/FAQ.md)
- [Troubleshooting](./docs/TROUBLESHOOTING.md) · [Changelog](./CHANGELOG.md) · [Issue tracker](https://github.com/zhaorui-bi/AriadneBuddy/issues) · [Security reporting](./SECURITY.md)

## <img src="./docs/images/icons/paper.svg" width="22" height="22" alt="" align="top">Citation

Cite AriadneBuddy through its [software citation record](./CITATION.cff) and cite the Ariadne paper when referring to the engine or its published findings.

> Wang, Y., Yu, M., Jiang, Z. et al. Identification of Cembrene Synthases Uncovers Polyphyletic Origins of 14-Membered Carbocyclic Cembranoids Biosynthesis in Corals. *Journal of Natural Products* (2026). [10.1021/acs.jnatprod.6c00686](https://doi.org/10.1021/acs.jnatprod.6c00686)

<details>
<summary>BibTeX for the Ariadne paper</summary>

```bibtex
@article{Wang2026Ariadne,
  author  = {Wang, Yinhao and Yu, Mengmeng and Jiang, Zhaorui and Zhou, Chengyu and Feng, Wei and Yu, Ke and Ju, Jianhua and Li, Feng},
  title   = {Identification of Cembrene Synthases Uncovers Polyphyletic Origins of 14-Membered Carbocyclic Cembranoids Biosynthesis in Corals},
  journal = {Journal of Natural Products},
  year    = {2026},
  doi     = {10.1021/acs.jnatprod.6c00686},
}
```

</details>

For reproducibility, report the AriadneBuddy version, Ariadne revision, reference-data snapshot, HMM libraries, and ESM model used.

---

AriadneBuddy is licensed under [MIT](./LICENSE) and runs on the Ariadne-native agent runtime in [`runtime/`](./runtime/README.md).
