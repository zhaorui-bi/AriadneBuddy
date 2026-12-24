# Campaign Runner MVP

## Product goal

AriadneBuddy campaigns are autonomous, auditable discovery runs. A researcher supplies a project brief and bounded budget; the runner plans stages, executes deterministic tools, records decisions, recovers from eligible failures, and produces a run report.

The first milestone is a coral CeeSs campaign:

```text
project intake
→ literature brief
→ hypothesis
→ pathway
→ HMM discovery
→ filtering
→ sequence/structure nomination
→ audit
→ experimental design
→ run report
```

The campaign stops before experimental validation because no experimental record exists yet.

## Core objects

### Campaign project

```json
{
  "name": "Coral CeeSs discovery",
  "organism": "Antillogorgia elisabethae",
  "taxonomicScope": "animal host; potential algal symbionts",
  "compoundClass": "cembrene-class diterpenes",
  "targetProduct": "cembrene A",
  "enzymeRole": "terpene synthase",
  "pathwayType": "clustered",
  "sourceCompartments": ["host"],
  "inputProteins": ["input/all_tps.fasta"],
  "queryHmm": "input/query.hmm",
  "referenceDir": "input/references",
  "sources": [{"title": "Wang et al. 2026", "doi": "10.1021/acs.jnatprod.6c00686"}],
  "validationEndpoint": "heterologous expression and product confirmation",
  "budget": {"maxJobs": 6, "maxWallMinutes": 60}
}
```

### Campaign record

```json
{
  "schemaVersion": 1,
  "kind": "ariadne.campaign",
  "id": "campaign_...",
  "title": "Coral CeeSs discovery",
  "status": "running",
  "stage": "discovery",
  "stages": [],
  "decisions": [],
  "candidates": [],
  "budget": {"maxJobs": 6, "usedJobs": 2, "maxWallMinutes": 60},
  "researchTaskId": "research_...",
  "report": {"jsonPath": "...", "markdownPath": "..."},
  "createdAt": "...",
  "updatedAt": "..."
}
```

## Stage contract

| Stage | Owner | Output |
| --- | --- | --- |
| intake | runner | validated project brief, discovery profile, evidence plan |
| literature | agent/template | sources, findings, gaps |
| hypothesis | agent/template | testable prediction tied to target class |
| pathway | agent/template | substrate/product steps and enzyme slots |
| discovery | deterministic engine | candidate FASTA and hit table |
| filtering | deterministic engine | QC and deduplicated FASTA |
| nomination | deterministic engine | ranked candidates with sequence/structure evidence |
| audit | deterministic engine | claim-evidence ledger |
| experiment | agent/template | candidate-specific expression and assay designs |
| report | runner | Markdown + JSON run report |

## Decision record

Every automatic or human decision stores:

- stage and timestamp;
- decision kind (`automatic`, `human`, `system`);
- summary and rationale;
- evidence references;
- resulting action.

Automatic approval is allowed only when the project sets `autoApprove: true`. Audit failures and budget exhaustion always block.

## Runner behavior

1. Create a durable research task from the project brief.
2. Advance stage by stage; never busy-poll.
3. Submit knowledge artifacts from the brief and declared sources (`synthesisMode: "auto"` uses the configured model + skills with strict schema and candidate-ID grounding and falls back to deterministic synthesis when no model is configured or validation fails; `synthesisMode: "deterministic"` skips model calls).
4. Approve hypothesis and shortlist gates only under the campaign's automatic-approval policy, or pause for explicit researcher approval (`POST /api/v1/campaigns/:id/gate` or `ariadnebuddy campaign approve`).
5. Waive ESM only when the project explicitly allows it or the researcher approves the waiver; record every decision.
6. Stop on audit failure, budget exhaustion, unknown job state, or missing input.
7. Persist state atomically after every transition and recover interrupted `running` campaigns to `waiting` on server startup so work can resume cleanly.
8. Generate a deterministic Markdown + JSON report after experimental design is frozen.

## API

- `POST /api/v1/campaigns` — create and optionally start.
- `GET /api/v1/campaigns` — list campaigns.
- `GET /api/v1/campaigns/:id` — campaign detail including any open review gate (`openGate`).
- `POST /api/v1/campaigns/:id/start` — start or resume.
- `POST /api/v1/campaigns/:id/pause` — pause after the current safe boundary.
- `POST /api/v1/campaigns/:id/gate` (and `/approve`) — submit a researcher gate decision (`approve`, `revise`, or `proceed_without_esm`) and optionally resume.
- `POST /api/v1/campaigns/:id/cancel` — cancel and stop assigned work.
- `GET /api/v1/campaigns/:id/report` — report metadata and content.

## CLI

```bash
ariadnebuddy campaign list [--json]
ariadnebuddy campaign create --input brief.json [--start] [--json]
ariadnebuddy campaign status --id <campaign_id> [--json]
ariadnebuddy campaign start --id <campaign_id> [--json]
ariadnebuddy campaign pause --id <campaign_id> [--json]
ariadnebuddy campaign approve --id <campaign_id> [--action approve|revise|proceed_without_esm] [--reason "..."]
ariadnebuddy campaign cancel --id <campaign_id> [--reason "..."]
ariadnebuddy campaign report --id <campaign_id> [--json]
```

## Report contents

- project brief and input fingerprints;
- campaign and research task identity;
- stage timeline and decisions;
- candidate ranking and evidence;
- negative or unresolved findings;
- experimental designs;
- budget use and elapsed time;
- limitations and required next steps;
- machine-readable manifest.

## Example

A ready-to-adapt project brief is available at
[`examples/cases/campaign-ceess.json`](../examples/cases/campaign-ceess.json).
It targets coral CeeSs discovery and explicitly enables automatic gate approval
and the ESM waiver.

Run the deterministic fixture campaign:

```bash
npm run smoke:campaign
```

The smoke creates a temporary project, executes the full campaign through a
fixture Ariadne backend, and verifies the generated Markdown/JSON report. It
does not use a remote model or claim scientific validation.

## MVP boundaries

- No experimental validation is fabricated.
- No remote model call is required for the fixture campaign.
- Candidate ranking comes from deterministic engine output.
- The runner reuses the existing research controller rather than duplicating scientific logic.
