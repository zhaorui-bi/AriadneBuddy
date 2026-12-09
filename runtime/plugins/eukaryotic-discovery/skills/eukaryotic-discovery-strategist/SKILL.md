---
name: eukaryotic-discovery-strategist
description: Plan eukaryotic natural-product biosynthesis discovery when the question involves animal or other eukaryotic genomes, clustered or non-clustered pathways, core enzymes such as PKS or TPS, post-modification enzymes such as P450, glycosyltransferases, methyltransferases or acyltransferases, host-symbiont provenance, sequence-structure dual-channel screening, or turning a broad mining result into a testable mechanism. Use before launching Ariadne compute. Do not use for a routine single engine operation; use ariadne instead.
---

# Eukaryotic Discovery Strategist

Turn a broad natural-product question into an auditable discovery brief before any expensive screening. AriadneBuddy supports the full eukaryotic scope, with animal and marine invertebrate biosynthesis as the first-class use case.

## 1. Classify the research program

Choose one primary program and state why:

| Program | Use when | Main risk |
| --- | --- | --- |
| `clustered-core-enzyme` | The question targets a biosynthetic core enzyme such as PKS or TPS, usually within a cluster. | Calling a sequence match a demonstrated enzyme or product. |
| `nonclustered-post-modification` | The question targets a late pathway step or an enzyme that is not expected to cluster with the core gene. | Assuming genomic neighborhood proves a pathway link. |
| `cross-kingdom-symbiosis` | The host animal and a symbiont such as algae, bacteria, or fungi may contribute different steps. | Assigning a symbiont gene to the host or vice versa. |
| `broad-mining` | The goal is to establish what enzyme families exist across a taxonomic set. | Confusing discovery breadth with functional novelty. |
| `mechanism-validation` | Candidates already exist and the goal is gene–enzyme–reaction–product evidence. | Treating computational nomination as experimental validation. |

A project may combine programs. Keep the primary decision, secondary questions, and evidence needs separate.

## 2. Build the discovery brief

Collect only what is available; mark missing items as gaps instead of inventing them.

```json
{
  "discovery_profile": {
    "program": "nonclustered-post-modification",
    "organism": "Antillogorgia elisabethae",
    "taxonomic_scope": "animal host; potential algal symbionts",
    "compound_class": "pseudopterosin diterpene glycosides",
    "target_product": "pseudopterosin A",
    "enzyme_role": "post-modification glycosyltransferase",
    "pathway_type": "non-clustered",
    "source_compartments": ["host", "symbiont"],
    "available_inputs": ["host transcriptome", "symbiont genome"],
    "reference_evidence": [],
    "validation_endpoint": "heterologous expression and product confirmation"
  },
  "evidence_plan": {
    "sequence_semantics": ["family homology", "domain architecture", "phylogenetic placement"],
    "structure": ["fold conservation", "pocket or substrate-binding features"],
    "genomic_context": ["cluster membership only when supported"],
    "cross_kingdom": ["host-symbiont provenance", "expression context"],
    "experiments": ["expression system", "assay", "controls", "decision criteria"],
    "disconfirming_evidence": []
  }
}
```

Deposit this object in the literature artifact alongside `sources`, `findings`, and `gaps`. The Research Desk can display it when present.

## 3. Separate evidence channels

Never merge these into one unexplained score:

- **Sequence semantics:** HMM retrieval, protein-language-model similarity, domain architecture, and phylogenetic constraints.
- **Structure conservation:** fold similarity, pocket geometry, substrate-binding residues, and structural neighbors.
- **Genomic context:** cluster membership, neighborhood, and synteny. For non-clustered pathways, record that neighborhood evidence is absent or irrelevant.
- **Biological provenance:** host versus symbiont, tissue or condition, and whether the source assembly is contaminated or mixed.
- **Experimental evidence:** expression, enzyme assay, product detection, controls, and reproduced outcomes.

State which channels are available, which are missing, and which could change the shortlist.

## 4. Screen for novelty honestly

When the researcher cares about new enzymes or new products:

1. Compare against the declared reference set and record its version or fingerprint.
2. Distinguish a new sequence from a new function and from a new product.
3. Report negative and redundant findings, including “new enzyme, known product” cases.
4. Do not claim low similarity proves a new mechanism; it only prioritizes follow-up.

## 5. Route to the right workflow

- Use `ariadne` for the durable literature → hypothesis → pathway → compute → audit → experiment → validation loop.
- Use `ariadne-campaign` for reproducible comparisons across taxa, HMMs, thresholds, reference snapshots, or ESM models.
- Use `workflow: "afpk-ks"` only for the supported molluscan three-profile KS screen.
- Use the default TPS/CeeSs request only when its required HMM, reference, and target-class inputs are actually available.

Before compute, ensure the researcher has approved the hypothesis and the request declares the target class, input proteins, query HMM, reference directory, thresholds, and context.

## 6. Preserve scientific limits

- A nominated candidate is not a demonstrated enzyme.
- Host and symbiont sequences remain separately attributed until evidence supports a cross-kingdom step.
- Non-clustered pathways require multi-evidence integration; do not invent a biosynthetic gene cluster.
- Experimental designs must name the candidate, expression system, construct, assay, controls, and decision criteria.
- Validation records must distinguish reported measurements from interpretation and retain `supported`, `refuted`, or `inconclusive`.
