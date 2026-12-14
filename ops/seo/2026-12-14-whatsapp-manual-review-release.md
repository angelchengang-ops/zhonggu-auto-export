# CRM WhatsApp manual confirmation and contact launch · 2026-12-14

The owner approved production once validation passed. The release does not migrate, repair or confirm customer data.

- Development branch `crm/whatsapp-manual-review-20261214`, [PR 50](https://github.com/angelchengang-ops/zhonggu-auto-export/pull/50), revision `79f69c51fa1eb7d35b74f353f87ff8078123878a`, base and rollback target `c4260e6cc55fc91f78d4e9ee748460444577c40d`.
- CRM list and detail now separate missing, pending and manually confirmed numbers. A user must enter or check the actual international destination and explicitly attest to prior communication. Only an administrator or the currently assigned salesperson can confirm or revoke. A profile change to a new number drops the old exception. The source number, audit trail, and exact destination are retained. This mechanism does not check WhatsApp registration or ownership.
- The CRM contact action no longer pre-opens a blank tab or waits on aggregate statistics. It resolves the record by ID, rechecks access, then opens the WhatsApp link or invokes the mail client. A blocked popup offers a user-clickable link. No synthetic contacts were sent to third parties.
- [Sales checks](https://github.com/angelchengang-ops/zhonggu-auto-export/actions/runs/49199182975) and [PostgreSQL integration](https://github.com/angelchengang-ops/zhonggu-auto-export/actions/runs/49199182931). Local Windows Edge replayed synthetic browser requests against the real handler and in-memory fixture through confirmation, reload, open contact with a stubbed window, and revocation. Eleven focused Node tests passed. The remote browser test simulates allowed, delayed, blocked and denied launches at 390 and 1280 px with admin and sales roles.
- No public content, price, route, shared phone rules, customer assignments, real submissions, contact attempts or outbound notifications were part of the release. No physical handset or actual WhatsApp client was tested. Existing open pages require a refresh.

## Results

Both workflows and the Netlify preview for PR 50 passed. The clean build and 160 tests passed. Site checks covered 174 HTML files, 144 sitemap addresses and 338 browser checks on 169 public pages. Production merge `b467080ecf230fffa19e50e27bd9cccf395d1e50` at 10:34:35 UTC+8 matched all seven tested files.

At 10:36 UTC+8 the production sales view on zhongguauto.com/admin/inquiries.html showed a disabled pending-number action and the confirmation control for an assigned inquiry in desktop Chrome. The dialog fit the window, prefilled the number and left the attestation unchecked. Cancelling returned to the pending state. No confirmation or contact action was submitted. Normal access logging may apply.

To roll back, revert the release through the same checks, preserving CRM records and manual history. Review manually confirmed exceptions before rolling back as earlier versions do not recognize that state.
