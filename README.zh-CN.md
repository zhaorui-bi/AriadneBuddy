<h1 align="center">
  <img src="./build/icon.png" width="58" height="58" alt="">
  <br>
  AriadneBuddy
</h1>

<p align="center">面向真核生物天然产物生物合成发现的多智能体科研工作台，保留从发现简报到候选证据的完整记录。</p>

<p align="center">
  <a href="#研究框架">研究框架</a> &nbsp;·&nbsp;
  <a href="#工作台与运行时">工作台</a> &nbsp;·&nbsp;
  <a href="#研究案例">研究案例</a> &nbsp;·&nbsp;
  <a href="#复现">复现</a> &nbsp;·&nbsp;
  <a href="#引用">引用</a> &nbsp;·&nbsp;
  <a href="./README.md">English</a>
</p>

<p align="center"><sub>0.1.0-beta.1 &nbsp;·&nbsp; <a href="./LICENSE">MIT 许可</a></sub></p>

## <img src="./docs/images/icons/discovery.svg" width="22" height="22" alt="" align="top">概览

AriadneBuddy 将发现简报、文献调研、序列—结构双通道筛选、计算提名和实验验证串成一条可审计的流程。动物与海洋无脊椎动物是首要落地场景，覆盖成簇 PKS/TPS 核心酶、非簇后修饰酶和宿主—共生体途径。Chat、自主研究计划与命令行共用同一套 Ariadne 原生运行时和确定性引擎，研究者在关键门禁审核证据，根据实验结果决定修订假说，或结题并完成交接。 [科学工作流](./docs/zh-CN/DOMAIN_WORKFLOW.md) · [研究发现计划](./docs/zh-CN/DISCOVERY_PROGRAMS.md)

**Ariadne** 是 AriadneBuddy 调用的科学计算平台，已用于发表的珊瑚 cembrene 合酶研究。 [Ariadne 引擎](https://github.com/zhaorui-bi/Ariadne) · [Wang 等，*Journal of Natural Products*（2026）](https://doi.org/10.1021/acs.jnatprod.6c00686)

## <img src="./docs/images/icons/ring.svg" width="22" height="22" alt="" align="top">研究框架

<p align="center">
  <a href="./docs/images/ariadnebuddy-framework.png"><img src="./docs/images/ariadnebuddy-framework.png" alt="AriadneBuddy 三面板研究框架。面板 a 展示研究输入经 Web、桌面端或 CLI/TUI 接入 Ariadne 原生流式运行时，并由 Plugins 打包 Skills 与 MCP 服务；面板 b 展示自主与门禁控制的计算研究流程，依次经过知识合成、门禁审核、确定性引擎与提名审计；面板 c 展示候选审阅、研究者主导实验、验证评估与经核验的交接及 Markdown/JSON 运行报告，包含经批准的迭代回环与底部证据溯源栏。" width="900"></a>
</p>

**图 1.** Ariadne 原生工作台、自主/门禁计算研究与研究者主导验证组成可审计闭环。虚线箭头表示经研究者批准后返回知识与假说阶段。产品路线从可审计批量挖掘推进到序列—结构双通道筛选，再到计算与实验协同的发现闭环。

| 层级 | 在流程中的作用 | 保留的证据 |
| --- | --- | --- |
| **原生运行时与能力层** | 驱动跨协议 SSE 流式多轮工具会话（OpenAI Chat/Responses 与 Anthropic Messages）、持久化会话，以及可打包 Skills 与 MCP 服务的 Plugins。 | 会话记录、工具调用轨迹与启用的技能/MCP 溯源 |
| **知识合成** | 构建发现简报、调研文献、提出可检验假说并重构途径（支持配置模型时结合 Skills 生成并经 schema 与候选 ID 严格校验，或无痛回退确定性模板）。 | 文献来源、发现简报、证据计划、假说与阶段产物 |
| **确定性引擎** | 执行 HMM 检索、ESM2 语义打分、特征空间结构检索、本地 CSV/TSV 统计分析（`ariadne_analyze_table`）及候选提名审计。 | 得分、排序候选名单、统计报告与 SHA-256 作业清单 |
| **研究者审核与研究计划** | 审核候选名单、在门禁批准或修订、记录实验验证数据，并导出可复现的 Markdown/JSON 运行报告。 | 门禁决策、验证记录与运行报告 |

## <img src="./docs/images/icons/visualize.svg" width="22" height="22" alt="" align="top">工作台与运行时

桌面端、本地 Web 和命令行共用同一 Ariadne 原生运行时与研究控制器：

- **Web 与 Electron 桌面工作台**：支持流式 Markdown/表格/代码块复制渲染、可折叠思考与工具结果卡片、随时停止生成、模型切换、持久化会话重命名/删除、侧边栏研究任务与 AFPK 入口，以及中/英语言与浅/深色切换。
- **自主研究计划（Campaigns）**：支持有预算边界的多阶段自动运行（`项目输入 → 文献 → 假说 → 途径 → 挖掘 → 过滤 → 提名 → 审计 → 实验设计 → 报告`），具备服务重启恢复、可视化门禁审批、可选模型辅助合成（`synthesisMode`）、直达 Research Desk 及一键导出 Markdown/JSON 报告。 [Campaign Runner](./docs/CAMPAIGN_RUNNER.md)
- **命令行与终端 REPL**：`ariadnebuddy` / `tui` / `chat` 支持 `--session` 续接会话、斜杠命令（`/sessions`、`/use`、`/model`、`/tools`、`/skills`、`/clear`）及轮次级 Ctrl+C 取消，并提供无模型的 `research` 与 `campaign` 子命令。 [架构说明](./docs/ARCHITECTURE.md) · [研究任务生命周期](./docs/RESEARCH_TASKS.md)

## <img src="./docs/images/icons/flask.svg" width="22" height="22" alt="" align="top">研究案例

| 案例 | 可查看的内容 |
| --- | --- |
| **珊瑚 cembrene 合酶** | CeeSs 候选提名请求、自主研究计划配置与 Ariadne 引擎输入。 [案例配置](./examples/cases/ceess-coral-transcriptome.json) · [研究计划简报](./examples/cases/campaign-ceess.json) |
| **软体动物 AFPK 筛查** | 用三个 HMM 模型重新分析已发表的 KS 结构域，可对照原版 AFPK-finder 的结果，再由研究者审核候选。 [案例说明](./examples/cases/AFPK_MOLLUSC.md) |

## <img src="./docs/images/icons/install.svg" width="22" height="22" alt="" align="top">复现

从源码构建需要 Node.js 24.15 或更高版本，以及已配置 Python 环境的 [Ariadne 检出目录](https://github.com/zhaorui-bi/Ariadne)。下例使用 Z.AI，运行前请在本地 Shell 中设置 `ZAI_API_KEY`；同样支持 DeepSeek、Anthropic、OpenAI Responses 及自定义端点。ESM2 打分需安装可选的 ESM 依赖。 [依赖与其他模型提供商](./docs/zh-CN/QUICKSTART.md)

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

运行 `npm start` 打开桌面版，`./bin/ariadnebuddy`（或 `tui`）打开终端工作台，或使用 `./bin/ariadnebuddy campaign create --input examples/cases/campaign-ceess.json --start` 从命令行启动自主研究计划。 [快速上手](./docs/zh-CN/QUICKSTART.md)

**免模型演示。** 在 Ariadne 检出目录备好教程输入后，可运行实际计算并检查候选证据。演示会为实验验证保留一条占位记录。

```bash
ARIADNE_REPO=/path/to/Ariadne node runtime/scripts/run-real-engine-demo.mjs
```

`npm run smoke:research` 与 `npm run smoke:campaign` 使用测试适配器分别验证研究控制器与自主研究计划运行器。 [示例与产物格式](./docs/EXAMPLES.md) · [验证命令](./CONTRIBUTING.md)

## <img src="./docs/images/icons/book.svg" width="22" height="22" alt="" align="top">文档

- [快速上手](./docs/zh-CN/QUICKSTART.md) · [科学工作流](./docs/zh-CN/DOMAIN_WORKFLOW.md) · [研究发现计划](./docs/zh-CN/DISCOVERY_PROGRAMS.md) · [Campaign Runner](./docs/CAMPAIGN_RUNNER.md) · [研究任务](./docs/RESEARCH_TASKS.md)
- [架构说明](./docs/ARCHITECTURE.md) · [视觉设计](./docs/zh-CN/DESIGN.md) · [键盘操作](./docs/KEYBOARD.md) · [常见问题](./docs/zh-CN/FAQ.md)
- [故障排查](./docs/zh-CN/TROUBLESHOOTING.md) · [变更日志](./CHANGELOG.md) · [问题反馈](https://github.com/zhaorui-bi/AriadneBuddy/issues) · [安全报告](./SECURITY.md)

## <img src="./docs/images/icons/paper.svg" width="22" height="22" alt="" align="top">引用

使用 AriadneBuddy 时，可通过 [软件引用记录](./CITATION.cff) 引用本项目。引用 Ariadne 引擎或已发表的科学结果时，请同时引用对应论文。

> Wang, Y., Yu, M., Jiang, Z. et al. Identification of Cembrene Synthases Uncovers Polyphyletic Origins of 14-Membered Carbocyclic Cembranoids Biosynthesis in Corals. *Journal of Natural Products* (2026). [10.1021/acs.jnatprod.6c00686](https://doi.org/10.1021/acs.jnatprod.6c00686)

<details>
<summary>Ariadne 论文的 BibTeX</summary>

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

为便于复现，请记录 AriadneBuddy 版本、Ariadne 修订号、参考数据快照、HMM 模型库和 ESM 模型。

---

AriadneBuddy 采用 [MIT 许可](./LICENSE)，运行在 [`runtime/`](./runtime/README.md) 中的 Ariadne 原生智能体运行时上。
