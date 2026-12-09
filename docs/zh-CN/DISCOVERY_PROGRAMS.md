# 真核生物研究发现计划

AriadneBuddy 的定位是**真核生物天然产物生物合成发现智能体**。动物与海洋无脊椎动物途径是首要落地场景，同时兼容其他真核生物宿主及其共生体。

产品路线对应研究汇报中提出的三阶段框架：

1. **可审计批量挖掘**：建立可复用的酶参照集，批量检索候选，并保留得分、输入和运行指纹。
2. **序列—结构双通道筛选**：联合序列语义与折叠、口袋保守性，但不把不同证据压成一个无法解释的分数。
3. **多智能体发现闭环**：把专家知识转化为文献、假说、途径、提名、实验和验证产物，并在关键节点设置人工决策。

目标是缩短从广泛基因组问题到可实验验证机制的路径，同时保持计算证据、模型解释和实验证据彼此分离。

## 研究计划

| 计划 | 生物学问题 | 首选证据 |
| --- | --- | --- |
| `clustered-core-enzyme` | 哪些 PKS、TPS 或相关核心酶负责骨架合成？ | HMM 检索、序列语义、结构域架构、系统发育、有依据时的基因簇上下文 |
| `nonclustered-post-modification` | 哪个 P450、GT、MT、AT 或其他酶完成后修饰？ | 多源序列与结构证据、表达背景、前体/产物逻辑、靶向酶活实验 |
| `cross-kingdom-symbiosis` | 哪些步骤来自宿主，哪些来自共生体？ | 分别标注的组装、表达背景、途径互补性、实验验证 |
| `broad-mining` | 特定类群中存在哪些酶家族？ | 参照集指纹、可复现阈值、质量控制、候选清单、阴性结果 |
| `mechanism-validation` | 什么证据支持基因—酶—反应—产物主张？ | 候选特异性表达、酶活实验、对照、产物确认、验证记录 |

`afpk-ks` 仍是支持的软体动物三模型 KS 筛选工作流。TPS/CeeSs 在具备所需 HMM、参照和目标类别输入时，仍是支持的完整提名闭环。

## 发现简报

随应用提供的 **Eukaryotic Discovery** 插件包含 `eukaryotic-discovery-strategist` 技能，在计算前把宽泛问题整理为结构化简报。

```json
{
  "discovery_profile": {
    "program": "nonclustered-post-modification",
    "organism": "Antillogorgia elisabethae",
    "taxonomic_scope": "动物宿主；潜在藻类共生体",
    "compound_class": "pseudopterosin 二萜糖苷",
    "target_product": "pseudopterosin A",
    "enzyme_role": "后修饰糖基转移酶",
    "pathway_type": "non-clustered",
    "source_compartments": ["host", "symbiont"],
    "available_inputs": ["宿主转录组", "共生体基因组"],
    "reference_evidence": [],
    "validation_endpoint": "异源表达与产物确认"
  },
  "evidence_plan": {
    "sequence_semantics": ["家族同源性", "结构域架构", "系统发育位置"],
    "structure": ["折叠保守性", "口袋或底物结合特征"],
    "genomic_context": ["仅有依据时记录基因簇成员关系"],
    "cross_kingdom": ["宿主—共生体来源", "表达背景"],
    "experiments": ["表达系统", "酶活实验", "对照", "决策标准"],
    "disconfirming_evidence": []
  }
}
```

文献产物接受这两个可选对象。存在时，Research Desk 会显示发现简报；没有结构化简报的旧任务仍然有效。

## 证据纪律

- 候选提名不等于酶功能已经验证。
- 宿主与共生体序列保持分别归属，直到证据支持跨界步骤。
- 非簇途径不能在无证据时表示为基因簇。
- 序列语义、结构保守性、基因组上下文和实验证据分开报告。
- 保留阴性结果与“新酶旧产物”等发现。
- 实验设计必须写明候选、表达系统、构建、酶活实验、对照和决策标准。
- 验证记录区分测量结果与解释，并保留 `supported`、`refuted` 或 `inconclusive`。

## 使用研究发现计划工作台

在网页或桌面版侧栏打开 **研究发现计划**。每个计划都提供可复制或插入对话的研究提示词。智能体先确认缺失输入、准备发现简报，然后再创建持久研究任务。

Research Desk 还提供 **新建发现任务**，可读取已有提名请求 JSON，或引导填写目标类别、蛋白 FASTA、查询 HMM 和参照目录。创建任务不会启动引擎作业；假说关卡仍控制计算支出。

## 科学范围

AriadneBuddy 是发现支持软件。没有直接、适用的证据时，不宣称临床适用性、监管状态、酶功能或天然产物形成。确定性引擎与智能体必须保持可审计、可替换。
