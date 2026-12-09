---
name: nature-citation
description: Check references and map manuscript claims to supporting sources. Use when reviewing citations for a manuscript or searching for evidence within a requested journal family.
license: Apache-2.0
---

# Nature Citation

1. Extract the distinct claims needing support and assign short identifiers. Keep the user's journal, study design, date, and access requirements with the search.
2. Verify existing references using their DOI and publisher record when available. For new references, search with the available literature tools or [Crossref](https://www.crossref.org/documentation/retrieve-metadata/rest-api/). Use topic synonyms and validate the journal restriction after retrieval.
3. Confirm each candidate's title, authors, year, venue, and identifier against a primary record. Read the accessible abstract or text and record which part of the claim it supports. Use separate labels for direct support, limited support, context, and metadata-only candidates. Mark inaccessible evidence or uncertain bibliographic fields explicitly.
4. Give the author a claim-to-reference table with the proposed citation position, support category, source link, and any caveat. Format confirmed records for the user's reference manager when requested. Keep unverified candidates visible for review.

Adapted from [Nature Citation by Yuan1z0825](https://github.com/Yuan1z0825/nature-skills/tree/96a89bc7ef78e3bece9a50bb9ad08ddea4dc0e1e/skills/nature-citation).
