const test = require("node:test");
const assert = require("node:assert/strict");
const { normalizeLead, toCsv } = require("../netlify/functions/crm-store");

test("manual WhatsApp phone and username survive storage independently", () => {
  for (const [input, phone, username] of [
    [{ whatsappUsername: "Buyer123" }, "", "@Buyer123"],
    [{ whatsapp: "123", rawWhatsapp: "@Buyer123" }, "", "@Buyer123"],
    [{ whatsapp: "+12025550101", whatsappUsername: "@Buyer123" }, "12025550101", "@Buyer123"],
    [{ whatsapp: "+12025550101" }, "12025550101", ""]
  ]) {
    const lead = normalizeLead({ source: "manual", ...input });
    const stored = normalizeLead(lead);
    assert.equal(stored.whatsapp, phone);
    assert.equal(stored.whatsappUsername, username);
    assert.equal(stored.replyChannel, "whatsapp");
    if (username) assert.ok(toCsv([stored]).includes(username));
  }
  assert.equal(normalizeLead({ email: "test@example.com" }).replyChannel, "email");
});
