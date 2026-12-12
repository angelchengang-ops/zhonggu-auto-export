# Russian and Spanish inquiry forms · 2026-12-12

Release branch: `fix/form-locales-1212`. Production baseline and rollback target: `1f3dfe89`. Netlify builds the generated HTML and content-versioned assets from the checked-in sources.

The two languages now have form headings, labels, phone and budget examples, stock-request text for the standard vehicle template, submission feedback, confirmation-page copy and accessible menu labels. Switching languages preserves edited drafts and selected calling codes.

Local build and 155 tests passed. The site integrity check covered 144 unique sitemap URLs and returned zero issues. The PR gate runs the built public forms at 390px and 1280px, including language switching, reload and a newly opened tab for the manual Coolray and both Yueyi 03 trims. Deployment and browser check results are recorded on the PR. This is a public UI change; tests operate on fixtures and create no production inquiries.
