# Eukaryotic discovery programs

AriadneBuddy is an intelligent workbench for **eukaryotic natural-product biosynthesis discovery**. Animal and marine invertebrate pathways are the first-class use case, while the workflow also accommodates other eukaryotic hosts and their symbionts.

The product follows the laboratory roadmap encoded in the supplied research presentation:

1. **Auditable batch mining** — build reusable enzyme reference sets, retrieve candidates at scale, and preserve scores, inputs, and run fingerprints.
2. **Sequence–structure dual-channel screening** — combine sequence semantics with fold and pocket conservation without collapsing them into one unexplained score.
3. **Multi-agent discovery loop** — convert expert knowledge into literature, hypothesis, pathway, nomination, experiment, and validation artifacts with explicit human gates.

The goal is to shorten the path from a broad genomic question to a testable mechanism while keeping computation, interpretation, and experimental evidence separate.

## Research programs

| Program | Biological question | Preferred evidence |
| --- | --- | --- |
| `clustered-core-enzyme` | Which PKS, TPS, or related core enzymes synthesize the scaffold? | HMM retrieval, sequence semantics, domain architecture, phylogeny, cluster context when supported |
| `nonclustered-post-modification` | Which P450, GT, MT, AT, or other enzyme performs a late modification? | Multi-source sequence and structure evidence, expression context, precursor/product logic, targeted assays |
| `cross-kingdom-symbiosis` | Which steps come from the host and which from a symbiont? | Separately attributed assemblies, expression context, pathway complementarity, experimental validation |
| `broad-mining` | What enzyme families exist across a taxonomic set? | Reference-set fingerprints, reproducible thresholds, quality control, candidate inventory, negative results |
| `mechanism-validation` | What supports a gene–enzyme–reaction–product claim? | Candidate-specific expression, assays, controls, product confirmation, validation records |

`afpk-ks` remains the supported molluscan three-profile KS screening workflow. TPS/CeeSs remains a supported full-loop nomination workflow when its required HMM, reference, and target-class inputs are available.

## Discovery brief

The bundled **Eukaryotic Discovery** plugin provides the `eukaryotic-discovery-strategist` skill. It converts a broad question into a structured brief before compute.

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

The literature artifact accepts these objects as optional fields. The Research Desk displays them when present, while older tasks without a structured profile remain valid.

## Evidence discipline

- A nominated candidate is not a demonstrated enzyme.
- Host and symbiont sequences remain separately attributed until evidence supports a cross-kingdom step.
- Non-clustered pathways must not be represented as gene clusters without evidence.
- Sequence semantics, structure conservation, genomic context, and experimental evidence are reported separately.
- Negative results and “new enzyme, known product” findings are retained.
- Experimental designs name the candidate, expression system, construct, assay, controls, and decision criteria.
- Validation records distinguish measurements from interpretation and preserve `supported`, `refuted`, or `inconclusive`.

## Using the programs workspace

Open **Discovery programs** in the Web or desktop sidebar. Each program includes a research prompt that can be copied or inserted into Chat. The agent confirms missing inputs, prepares the discovery brief, and only then creates a durable research task.

The Research Desk also provides **New discovery task** for an existing nomination request JSON or guided target class, protein FASTA, query HMM, and reference directory. Task creation starts no engine work; the hypothesis gate still controls compute.

## Scientific scope

AriadneBuddy is discovery-support software. It does not establish clinical suitability, regulatory status, enzyme function, or natural-product formation without direct applicable evidence. The deterministic engines and the agent must remain auditable and replaceable.
