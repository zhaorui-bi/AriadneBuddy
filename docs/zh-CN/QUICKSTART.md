# 快速上手

[English](../QUICKSTART.md) | 简体中文

本页是一条从空机器到已审核研究任务的首次使用路径。每个命令都可通过
`./bin/ariadnebuddy <command> --help` 查看完整说明。

## 1. 环境要求

- Node.js ≥ 24.15 与 npm 12。
- Python 3.10+，以及配置好环境的 [ariadne-tps](https://github.com/zhaorui-bi/Ariadne)
  检出目录。依赖包括 `pyhmmer`、`pyrodigal`、`scikit-learn`、`openpyxl`、`numpy`。
- 可选 ESM2 依赖：`pip install ariadne-tps[esm]`。
- 一个对话模型提供方。有 API Key 即可，无需登录。预置提供方为 `zai` 和
  `deepseek`；任意 OpenAI/Anthropic 兼容端点可按 `custom` 配置。

科学引擎始终是外部的：AriadneBuddy 桥接 Ariadne 检出目录，不内置其 Python
引擎或数据集。

## 2. 安装与构建

```bash
git clone https://github.com/zhaorui-bi/AriadneBuddy.git
cd AriadneBuddy
npm ci
npm run build
```

`npm run build` 构建 Ariadne 原生运行时并同步 Web 资源，不需要 pnpm workspace
或任何上游智能体引擎。

## 3. 初始化

```bash
export ZAI_API_KEY="..."
./bin/ariadnebuddy onboard --yes --home ~/.ariadne \
  --ariadne-repo /path/to/Ariadne \
  --provider zai --api-key-env ZAI_API_KEY
```

初始化会检查主目录、配置模型提供方、探测 Ariadne 后端、注册 `ariadne` MCP
服务和内置技能。POSIX 系统上主目录权限为 `0700`。

`--import-from DIR` 只复制另一个 Ariadne 主目录中的 `config.toml`、`mcp.json`
和 `ariadne.json`，不导入其他智能体产品的数据。

### 模型提供方

推荐使用环境变量保存密钥：

```bash
./bin/ariadnebuddy onboard --provider deepseek --api-key-env DEEPSEEK_API_KEY
./bin/ariadnebuddy onboard --provider zai --api-key-env ZAI_API_KEY
./bin/ariadnebuddy onboard --provider custom --base-url https://host/v1 \
  --model my-model --api-key-env LAB_API_KEY --provider-type openai
```

`--provider-type` 接受 `anthropic`、`openai` 和 `openai_responses`。
`--api-key KEY` 会把密钥写入 `config.toml`，建议使用 `--api-key-env VAR`。

### 科学后端

```bash
./bin/ariadnebuddy onboard --ariadne-repo /path/to/Ariadne
./bin/ariadnebuddy onboard --ariadne-command '["uv","run","ariadne"]'
```

解释器按 `ARIADNE_PYTHON`、检出目录中的 `.venv`/`venv`、`PATH` 中的
`python3`/`python` 顺序解析。

## 4. 验证

```bash
./bin/ariadnebuddy doctor --probe --probe-model
./bin/ariadnebuddy tools
```

`doctor` 检查 Node、主目录、工作目录、作业存储、模型配置、提供方传输、后端、
MCP、Web 资源、技能和目录权限。`--probe-model` 会执行一次提供方往返；
`--json` 输出机器可读报告。

## 5. 启动

```bash
./bin/ariadnebuddy web
npm start
./bin/ariadnebuddy tui
```

- `web`：启动原生本地 Web 工作台并打开浏览器（支持流式 Markdown/表格渲染、可折叠工具卡、停止生成、持久化会话重命名/删除、侧边栏研究任务及中/英与浅/深色切换）。
- `npm start`：打开 Electron 桌面版。
- `tui`、`chat` 或直接运行 `./bin/ariadnebuddy`：打开原生持久终端工作台（支持 `--session ID` 续接历史会话，输入 `/help` 可查看 `/sessions`、`/use`、`/model`、`/tools`、`/skills`、`/clear` 等命令）。

Web 启动地址包含 bearer token，请勿分享。`--port 0` 选择空闲端口，
`--no-open` 不自动打开浏览器。

## 6. 研究发现计划与能力

在网页或桌面版侧栏：

1. 打开 **研究发现计划**，选择成簇核心酶、非簇后修饰、跨界共生、普查挖掘或机制验证。
2. 点击 **在对话中使用** 将研究提示词插入 Chat。
3. 打开 **能力**，浏览、安装或启停随应用提供的插件。
4. 在 **MCP** 页添加并测试本地 stdio 服务或 HTTP/SSE 服务。

插件清单格式为 `ariadne.plugin.json`。随附的 Eukaryotic Discovery 插件会在计算前
生成结构化发现简报与证据计划。

## 7. 自主研究计划（Campaigns）

在网页或桌面版侧栏打开 **研究计划**，或直接通过命令行控制。填写生物体、化合物类别、
酶角色、途径类型、FASTA/HMM/参照路径、阶段产物模式（`synthesisMode`：`auto` 为模型增强
+ schema 校验回退，`deterministic` 为纯确定性模板）以及作业数和墙钟时间预算。运行器
会依次推进文献、假说、途径、确定性筛选、审计、实验设计和可导出的 Markdown/JSON 报告，
并在需要人工审核的门禁处暂停等待批准。

可直接改写[珊瑚 CeeSs 示例](../../examples/cases/campaign-ceess.json)并通过命令行启动：

```bash
./bin/ariadnebuddy campaign create --input examples/cases/campaign-ceess.json --start
./bin/ariadnebuddy campaign list
./bin/ariadnebuddy campaign approve --id campaign_0123456789abcdef01234567
./bin/ariadnebuddy campaign report --id campaign_0123456789abcdef01234567
```

或运行确定性的端到端 fixture 检查：

```bash
npm run smoke:campaign
```

## 8. Research Desk

可以从 Chat 创建任务，也可以在 Research Desk 点击 **新建发现任务**。通用任务支持
已有提名请求 JSON，或引导填写目标类别、蛋白 FASTA、查询 HMM 和参照目录。
**新建 AFPK 任务** 打开软体动物三模型 KS 筛选。

记录台展示研究目标、发现简报、作业、产物、轨迹、审计和人工门禁。**运行与文件记录**
中包含计算、产物、轨迹三个页签。决策需要填写理由和当前任务版本。

## 9. 无模型研究控制

```bash
./bin/ariadnebuddy research create  --input request.json
./bin/ariadnebuddy research status  --id research_0123456789abcdef01234567
./bin/ariadnebuddy research list
./bin/ariadnebuddy research advance --id research_0123456789abcdef01234567
./bin/ariadnebuddy research respond --input respond.json
./bin/ariadnebuddy research cancel  --input cancel.json
```

`create` 冻结任务；`advance` 推进一个阶段；`respond` 回应未决事项；`cancel`
填写理由并关闭任务。所有动作与对应 MCP 工具共用同一 schema。

## 10. 重置

```bash
./bin/ariadnebuddy reset --home ~/.ariadne
./bin/ariadnebuddy reset --home ~/.ariadne --yes
```

重置会先打印删除计划，未加 `--yes` 时不会删除。它删除 AriadneBuddy 主目录；除非
设置 `--keep-jobs`，否则同时删除研究作业存储。不会触碰其他智能体产品的数据。

## 退出码

| 退出码 | 含义 |
| --- | --- |
| 0 | 命令完成 |
| 1 | 参数被拒绝、必需检查失败或初始化未完成 |
| 130 | `run` 或 `chat` 中被 Ctrl+C 中断 |

## 相关文档

- [常见问题](FAQ.md) · [故障排查](TROUBLESHOOTING.md) · [术语表](GLOSSARY.md)
- [研究任务](../RESEARCH_TASKS.md) · [科学工作流](DOMAIN_WORKFLOW.md)
- [架构说明](../ARCHITECTURE.md) · [运行时迁移](../RUNTIME_MIGRATION.md)
