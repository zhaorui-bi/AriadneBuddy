---
name: literature-search-openalex
description: Look up scholarly works and DOI metadata, resolve author or institution identities, and find peer-reviewed articles or preprints through OpenAlex.
license: CC-BY-4.0
---

# OpenAlex Literature Search

1. Record the research question, date bounds, and any requested filters. Use a supplied DOI to resolve a work directly. For an author, source, or institution filter, resolve its entity first and record which candidate matched. If several candidates remain plausible, show the ambiguity.
2. Use an enabled OpenAlex connector, the [OpenAlex website](https://openalex.org/), or the [OpenAlex API](https://help.openalex.org/api). Begin with a small set of results and fetch only the metadata needed for inclusion and attribution. Follow the service's current rate and access limits. If a connector needs credentials, use its configured credential storage.
3. Verify relevant results against the DOI or publisher page when possible. Record the canonical title, date, venue, work type, authors, DOI or OpenAlex identifier, and a source link. Treat indexed citations as time-dependent metrics and include the retrieval date when reporting them. Use abstracts or available texts to assess relevance.
4. State the search date, filters, and coverage. Present a source-linked shortlist and mark any record that could only be checked at the metadata level. Use the source's license when incorporating full text.

Adapted from [Google DeepMind Science Skills, OpenAlex](https://github.com/google-deepmind/science-skills/tree/370f8f33e5bb27dffe8289ea9bdec436686613ce/skills/literature_search_openalex), © 2026 Google LLC, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
