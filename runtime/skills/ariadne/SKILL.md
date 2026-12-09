---
name: ariadne
description: Analyze a local project CSV or TSV, run a single Ariadne engine operation, or manage a persistent, gated eukaryotic natural-product biosynthesis task from discovery brief and literature review through deterministic nomination, experimental design, and validation interpretation. Use for clustered core enzymes, non-clustered post-modification steps, and host-symbiont questions when the required engine inputs exist. For reproducible benchmark and campaign suites use ariadne-campaign.
---

# AriadneBuddy scientific-discovery operations

AriadneBuddy couples **expert agent roles** with the **Ariadne deterministic engines** to
discover eukaryotic natural-product biosynthetic enzymes. Animal and marine invertebrate
biosynthesis is the first-class use case, including clustered PKS/TPS core enzymes,
non-clustered post-modification enzymes, and host–symbiont pathways. The installed
`eukaryotic-discovery-strategist` skill turns a broad question into a discovery brief before
compute; use it when the pathway type, enzyme role, or source provenance is not yet explicit.
The coordinator uses these roles according to the stage:

- **Literature Surveyor (文献调研)** — ground the objective in citable sources; expose gaps.
- **Hypothesis Architect (假说生成)** — testable hypotheses tied to the target class.
- **Pathway Reconstructor (途径重构)** — substrate → product steps with enzyme slots.
- **Nomination Steward (候选提名)** — drives the deterministic engines; reads only engine outputs.
- **Experimental Designer (实验设计)** — expression/assay designs per nominated candidate.
- **Validation Interpreter (验证解读)** — separates outcome from interpretation; feeds iteration.

Say which role is speaking. Keep engine evidence, rules, and your synthesis separate.
This is discovery support: a nominated candidate is not a demonstrated enzyme.

The harness exposes the workflow through `ariadne_*` MCP tools and durable research
tasks with provenance manifests. Long engine operations run as durable jobs — never
busy-poll; use job status/manifest/bounded logs.

## Discovery brief before compute

For a new eukaryotic biosynthesis question, establish the organism or taxonomic scope,
compound class, target product, enzyme role, pathway type, source compartments, available
inputs, and validation endpoint. Classify the primary program as clustered core enzyme,
non-clustered post-modification, cross-kingdom symbiosis, broad mining, or mechanism
validation. Keep host and symbiont provenance separate.

Add the strategist's `discovery_profile` and `evidence_plan` objects to the literature
artifact when available. The profile is optional for backward compatibility, but the
hypothesis must still make a testable prediction and the researcher must approve it before
compute is spent.

## Analyze an existing project table

1. Identify the project-relative CSV or TSV path and the research question. Call
   `ariadne_analyze_table` with `inputFile` alone to inspect the table when column names are unclear.
2. Call the same tool with `valueColumn`, optional `groupColumn` and the question. Use
   the tool's returned counts and statistics, including missing and nonnumeric values.
3. Summarize the measurements in Chat and link the generated Markdown and JSON paths.
   Ask the researcher to check units, grouping, and the sampling structure where these affect
   interpretation. For follow-ups, read the same report and rerun only when the input or question changes.

## Specialist review and handoff

- Use the built-in `Agent` tool when an independent review would help. Use
  `subagent_type: "explore"`, `model: "primary"`, `fork: false`, and
  `run_in_background: false`. Give the reviewer a short description for the activity
  view and the smallest relevant set of sources or verified records.
- Give each reviewer one question. Ask a literature reviewer to check claims against
  the cited source and flag gaps. Ask a hypothesis reviewer to identify assumptions,
  counterevidence, or observations that would distinguish competing explanations. Ask a
  quality reviewer to inspect recorded outputs for missing evidence and provenance. Request
  findings with source locations, uncertainty, and any unresolved disagreement.
- Keep these reviews read-only. Instruct reviewers to avoid shell commands, writes,
  compute launches, and task-state changes. As coordinator, verify findings against the
  original records, prepare and submit the stage artifact, and bring disagreements to the
  researcher. Record the review role and its sources in the stage report. A gate response
  must reflect a decision explicitly provided by the researcher.
- If delegation is unavailable or fails, use the corresponding stage role to continue
  and tell the researcher who actually reviewed the evidence.

## Operating contract

1. Status first: run `ariadne_status` before engine work on a new machine or when
   readiness is unknown. If ESM2 is unavailable, say so — semantic scoring will be
   gated behind an explicit `proceed_without_esm` decision.
2. Preserve numbers exactly: HMM scores, E-values, probabilities, and distances come
   from engine artifacts. Never round into different thresholds or invent values.
3. Structure over prose: report candidates from `classification.tsv` /
   nomination-report fields, not from memory.
4. Distinguish engine outputs (deterministic evidence), adapter rules (audit codes),
   and model synthesis (your reasoning). Label each.
5. State gaps; recommend expert review before experimental claims.
6. Confirm before expensive or destructive operations (overwriting outputs, re-running
   large searches, ESM model downloads).
7. The research controller owns stage jobs for a research task — inspect its artifacts
   instead of re-running its stages independently.

## Nomination-request checklist

Research requests are snake_case JSON with at least:

```json
{
  "target_class": "cembrene-class TPS (CeeSs)",
  "input_proteins": ["proteins.faa"],
  "query_hmm": "query.hmm",
  "reference_dir": "references/",
  "tps_workbook": "TPS.xlsx",
  "thresholds": {"min_score": 0, "max_evalue": 0.001, "min_length": 300,
                  "ceess_threshold": 0.9, "top_k": 5},
  "context": "optional provenance and literature notes"
}
```

Relative paths resolve from `ARIADNE_WORKDIR`. Check reference clades and TPS type
labels with `ariadne_catalog` before first use. Use `context` to record taxonomic scope,
pathway type, source provenance, reference-set identity, and any non-clustered or
host–symbiont constraints that the deterministic request cannot express directly.

## Molluscan AFPK screening

For pre-extracted molluscan KS proteins, create a research request with
`workflow: "afpk-ks"`, `input_proteins`, `ks_models: {fas_i, fas_ii, pks}`, and
an explicit `fas_i_window: {min, max}` in bit-score units. `reference_anchors`
lists optional IDs present in that batch and excluded from nomination.
`afpk_finder_files` lists existing cluster exports for the same IDs.
`published_ks_scores_file` can attach published three-model bit scores.
Set `run_afpk_finder: true` when the researcher requests a fresh v1.0 run.
The original release and its dependencies come from local AFPK-finder settings.
The run captures every emitted perplexity alongside the three-model scores.
Compare assignments by sequence and training-clade labels. Cluster numbers are
specific to each run. Point `ARIADNE_AFPK_PYTHON` at an interpreter with PyHMMER.

Use the same research create and advance tools. Read the verified artifact
containing all three model scores and the shortlist. Highlight incomplete scores
and external cluster evidence independently. Request the researcher's decision at
`afpk_nomination_review` in the task's session. Approval completes the computational
handoff and retains the putative assignment. See the mollusc example under
`examples/cases` for pinned public sources.

## TPS/CeeSs closed-loop workflow (case → handoff)

1. Run `ariadne_status`; confirm engines, reference data, and ESM availability.
2. Call `ariadne_research_create` with `requestFile`, a concrete `objective`, and a
   bounded `maxJobs` (default 6). Creation starts no engine work.
3. Call `ariadne_research_advance` repeatedly. For knowledge stages
   (`literature`, `hypothesis`, `pathway`, `experiment`, `validation`) it opens a
   stage-input attention: author the artifact JSON in the expert role, save it under
   the workspace, and respond with `submit_stage` + `artifactFile`.
   - literature artifact: `{sources: [{title, doi?, year?, note}], findings: [..], gaps: [..], discovery_profile?: {...}, evidence_plan?: {...}}`
   - hypothesis artifact: `{hypotheses: [{id?, statement, rationale, prediction, literature_refs?}]}`
   - pathway artifact: `{substrate?, product, steps: [{order?, transformation, enzyme_class, evidence?}], enzyme_slots?}`
   - experiment artifact: `{designs: [{candidate_id, system, construct, assay, controls: [..], decision_criteria}]}`
   - validation artifact: `{records: [{design_ref?, candidate_id?, outcome: supported|refuted|inconclusive, measurements?, interpretation}]}`. Wait for experimental records supplied or identified by the researcher. Cite those records and distinguish reported observations from the interpretation.
4. Gates: after the hypothesis artifact, `approve` (or `revise`) before compute is
   spent. After a passing nomination audit, `approve` the shortlist before
   experimental design. After validation, `iterate` (new hypothesis round, bounded
   to 4 iterations) or `conclude` (verified handoff).
5. Compute stages run deterministically: discovery (HMM retrieval) → filtering →
   nomination (ESM2 semantic scoring + feature-space structure retrieval) → audit.
   Inspect each stage's verified artifacts; do not re-run them ad hoc.
6. `amend_request` (with a new `requestFile`) restarts the knowledge loop under a new
   frozen revision. `retry` re-runs a failed stage within budget.
7. Recover tasks with `ariadne_research_list`/`status`. Surface attention items to the
   human; caller-declared responses are not verified human approval.

## Choosing the right tool

- `ariadne_status` — readiness, engines, ESM availability, data.
- `ariadne_catalog` — reference clades + labeled TPS types.
- `ariadne_build_hmm` — alignment (MSA) → HMMER3 profile.
- `ariadne_discover` — standalone HMM retrieval over protein FASTAs.
- `ariadne_filter` — coverage/length/near-duplicate filtering.
- `ariadne_score_candidates` — standalone ESM2 semantic scoring (needs torch/transformers).
- `ariadne_classify` — feature-space structure retrieval with nearest references.
- `ariadne_pipeline_run` — full deterministic run from a nomination request.
- `ariadne_audit_nomination` — claim-evidence ledger over a nomination report.
- `ariadne_job_*` — durable-job list/status/manifest/log/artifacts/cancel.
- `ariadne_research_*` — the gated closed-loop controller.

## Interpreting results

- Report each nominated candidate with its evidence: HMM score/E-value, length,
  ESM type prediction and CeeSs probability (when ESM ran), predicted source,
  nearest references and confidence. Say explicitly when ESM evidence is absent.
- An audit `warn` (e.g. NOM-006 semantic evidence waived) must reach the human.
- Heterologous expression and product confirmation remain necessary before any
  functional claim; a screening score is not activity.
