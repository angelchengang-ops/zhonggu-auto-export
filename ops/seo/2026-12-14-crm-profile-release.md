# CRM customer profile editing · 2026-12-14

## Release

- Branch `crm/customer-profile-edit-20261214`, [PR 49](https://github.com/angelchengang-ops/zhonggu-auto-export/pull/49), checked revision `2dd54060736ce952f374156bf56e5f2f9143f74e`.
- Production merge `2e6d5f2a051681c6dbcc40dbdd5c0ce31fa893a2` at 10:13:31 CST (UTC+8). All six files matched the checked revision. The prior production commit was `45297484371c4433ad3409bb0dcba401a6710a18`.
- The user authorized release after checks. CRM-only change. No migration, backfill, new public form, price, catalogue, SEO or routing edits.
- A new field-scoped action checks the employee, current assignment, record type and version in the conditional write. Contact changes also check duplicates. Original fields and revisions stay in the same CRM document. Only administrators receive the history. The activity log stores field names for this action. The list and detail refresh on save. DingTalk owner details now resolve edited records on read. Previously sent messages do not change.
- Existing pending phone numbers stay pending until explicitly corrected. No automatic country or number inference. Existing notes and ownership stay intact.

## Validation

- [Sales release checks](https://github.com/angelchengang-ops/zhonggu-auto-export/actions/runs/49196688592) and [PostgreSQL checks](https://github.com/angelchengang-ops/zhonggu-auto-export/actions/runs/49196688788) both passed, as did Netlify preview 49. Clean build, 159 tests, zero failures. Site integrity covered 174 HTML files and 144 distinct sitemap URLs without issues. Browser suite checked 169 public pages at 390 and 1280 px (338 checks). PostgreSQL CI validated storage, pagination and isolated dump/restore. The profile tests used a simulated database transport.
- Windows Edge tested the edit dialog with sales and admin identities in list and single-detail views, plus the restricted supervisor view. Five scenarios passed twice after fixing control sizing and a rapid reopen race. Local HTTP was unavailable in the sandbox. Offline browser requests were replayed through the actual handler and an in-memory fixture, with two saves and a reload. An unrelated notification dependency missing in the local copy was present and tested in clean CI.
- No live data edits, contact attempts, test inquiries, reassignments or notifications. No physical mobile device or live DingTalk send was used.

## Recovery

Revert the application merge through the normal release checks if needed. Preserve stored documents and revision history. Do not restore the whole database over subsequent customer activity.

## Production verification

Verified live by 10:15 UTC+8 on 2026-12-14 at https://zhongguauto.com/admin/inquiries.html using the existing desktop Chrome sales session. The first view still showed the prior release. A fresh page load showed the new edit action and the separate notes action. An assigned pending-number record opened with the original phone populated, pending notice, 11 customer fields and a calling-code selector with 245 region choices plus the default. The dialog fit without horizontal overflow. Cancel closed it with the pending status intact. No production save was attempted. A normal authenticated detail view can generate an access log.
