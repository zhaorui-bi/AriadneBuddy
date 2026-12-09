---
name: literature-search-arxiv
description: Find public arXiv papers and verify titles, abstract, version, publication status, and identifiers for a focused literature question.
license: CC-BY-4.0
---

# arXiv Literature Search

1. Establish the subject, date range, and intended coverage. Resolve a supplied arXiv identifier directly. For a topic, build a focused query with title, abstract, author, or category filters as useful.
2. Use an available arXiv search tool, the [arXiv search interface](https://arxiv.org/search/), or the [metadata API](https://info.arxiv.org/help/api/user-manual.html). Start with five to ten records. For direct API requests, apply [arXiv's request limits](https://info.arxiv.org/help/api/tou.html) and use a single serial query stream.
3. Verify each included record against its arXiv page. Report the title, authors, submission date, versioned arXiv identifier when the version matters, and a link to the abstract. Keep any later journal reference or external DOI separate from the arXiv identifier. Label preprints and indicate which version you read.
4. Explain why each matched item is relevant and what material you inspected. Identify unavailable evidence, zero results, or incomplete coverage. Follow each paper's license if using its full text. Link the underlying records in the response.

Adapted from [Google DeepMind Science Skills, arXiv](https://github.com/google-deepmind/science-skills/tree/370f8f33e5bb27dffe8289ea9bdec436686613ce/skills/literature_search_arxiv), © 2026 Google LLC, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
