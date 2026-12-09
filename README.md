<h1 align="center">
  <img src="./build/icon.png" width="58" height="58" alt="">
  <br>
  AriadneBuddy
</h1>

<p align="center">A multi-agent intelligent workbench for eukaryotic natural-product biosynthesis discovery.</p>

<p align="center">
  <a href="#research-framework">Framework</a> &nbsp;·&nbsp;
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
  <a href="./docs/images/ariadnebuddy-framework.png"><img src="./docs/images/ariadnebuddy-framework.png" alt="AriadneBuddy framework with three panels. Research inputs enter Chat and a coordinator. Plugins can bundle Skills and MCP servers. Computational nomination leads to researcher review, experiments, and validation, with an approved feedback path or a verified handoff." width="900"></a>
</p>

**Figure 1.** Scientific coordination, deterministic computation, and human review in one auditable research loop. The dashed arrow marks researcher-approved iteration. The product roadmap moves from auditable batch mining to sequence–structure dual-channel screening and then to a computation–experiment discovery loop.

| Layer | Role in the workflow | Evidence retained |
| --- | --- | --- |
| **Expert roles** | Build discovery briefs, review literature, develop testable hypotheses, and reconstruct clustered, non-clustered, or cross-kingdom pathways. Plugins can bundle reusable Skills and MCP tool connections. | Cited sources, discovery profiles, evidence plans, hypotheses, and stage artifacts |
| **Deterministic engines** | Run HMM retrieval, ESM2 semantic scoring, and feature-space structure retrieval. Audit the evidence behind nominated candidates. | Scores, shortlist, and SHA-256 run manifests |
| **Table analysis** | Validate local CSV or TSV inputs with `ariadne_analyze_table`. | Descriptive statistics and reports |
| **Researcher review** | Review nominations, record experimental results, and decide whether to iterate or conclude. | Review decisions and validation records |

The same research controller serves the desktop app, local Web, and command line. **Campaigns** add an autonomous runner with project intake, staged execution, budget limits, decision records, candidate comparison, and a final run report. [Architecture](./docs/ARCHITECTURE.md) · [Research task lifecycle](./docs/RESEARCH_TASKS.md) · [Campaign Runner](./docs/CAMPAIGN_RUNNER.md)

## <img src="./docs/images/icons/flask.svg" width="22" height="22" alt="" align="top">Research cases

| Case | What you can inspect |
| --- | --- |
| **Coral cembrene synthases** | The CeeSs nomination request and its inputs to the Ariadne engines. [Case configuration](./examples/cases/ceess-coral-transcriptome.json) |
| **Molluscan AFPK screening** | A reanalysis of published KS domains using three HMM profiles, with an optional comparison to the original AFPK-finder and a shortlist for researcher review. [Case notes in Chinese](./examples/cases/AFPK_MOLLUSC.md) |

## <img src="./docs/images/icons/install.svg" width="22" height="22" alt="" align="top">Reproduce

For a source build, start with Node.js 24.15 or later and an [Ariadne checkout](https://github.com/zhaorui-bi/Ariadne) with its Python environment. The onboarding example uses Z.AI and expects `ZAI_API_KEY` in your local shell. ESM2 scoring requires the optional ESM dependencies. [Prerequisites and other providers](./docs/QUICKSTART.md)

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

Use `npm start` for the desktop app, or run `./bin/ariadnebuddy` for the terminal interface. [Quick start](./docs/QUICKSTART.md)

**Model-free demo.** With the Ariadne tutorial inputs in your engine checkout, run the real computation and inspect the candidate evidence. The demo records a placeholder for experimental validation.

```bash
ARIADNE_REPO=/path/to/Ariadne node runtime/scripts/run-real-engine-demo.mjs
```

`npm run smoke:research` exercises the controller with a stub adapter. [Examples and artifact formats](./docs/EXAMPLES.md) · [Verification commands](./CONTRIBUTING.md)

## <img src="./docs/images/icons/book.svg" width="22" height="22" alt="" align="top">Documentation

- [Research tasks](./docs/RESEARCH_TASKS.md) · [Scientific workflow](./docs/SCIENTIFIC_WORKFLOWS.md) · [Discovery programs](./docs/DISCOVERY_PROGRAMS.md) · [Campaign Runner](./docs/CAMPAIGN_RUNNER.md) · [Command-line setup](./docs/QUICKSTART.md)
- [Architecture](./docs/ARCHITECTURE.md) · [Visual design](./docs/DESIGN.md) · [Keyboard controls](./docs/KEYBOARD.md)
- [Troubleshooting](./docs/TROUBLESHOOTING.md) · [Issue tracker](https://github.com/zhaorui-bi/AriadneBuddy/issues) · [Security reporting](./SECURITY.md)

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
