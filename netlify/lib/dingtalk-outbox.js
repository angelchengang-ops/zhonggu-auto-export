const { assignmentPhone } = require("./assignment-phone");
const { createHash } = require("node:crypto");
const ding = require("./dingtalk-inquiry");
const { recordDelivery } = require("./dingtalk-inbox");

const minute = 60_000;
const backoff = [5, 15, 60, 240];
const terminal = new Set(["delivered", "failed", "uncertain"]);

async function openStore(event) {
  return require("./employees").directory(event || {}, "zhonggu-dingtalk-outbox");
}

function createOutbox(store, transport = ding, now = Date.now, resolveReminder) {
  const get = name => store.getWithMetadata(name, { type: "json" });
  const save = (name, current, value) => {
    if (!current.etag) throw new Error("Missing notification record version");
    return store.setJSON(name, value, { onlyIfMatch: current.etag });
  };
  function finish(job, state, reason) {
    const archive = state === "delivered" && job.archiveDelivery
      ? { lead: job.lead, acceptedAt: job.acceptedAt }
      : null;
    return { state, reason, attempts: job.attempts, taskId: job.taskId ?? null, finishedAt: now(), ...(archive && { archive }) };
  }
  function failedAttempt(job, reason) {
    if (job.attempts > backoff.length) return finish(job, "failed", reason);
    return { ...job, state: "queued", reason, taskId: null, due: now() + backoff[job.attempts - 1] * minute };
  }

  async function clearPending(key, job) {
    if (job.archive) await recordDelivery(store, key, job.archive);
    await store.delete("pending/" + key);
  }

  async function process(key, fresh) {
    const name = "jobs/" + key;
    const current = fresh ?? await get(name);
    if (!current) return;
    const job = current.data;
    if (terminal.has(job.state)) {
      await clearPending(key, job);
      return;
    }
    if (job.due > now()) return;

    let next;
    let expected = current;
    if (job.state === "sending") {
      next = finish(job, "uncertain", "send interrupted");
    } else if (job.state === "accepted") {
      if (now() - job.acceptedAt >= 23 * 60 * minute) {
        next = finish(job, "uncertain", "delivery receipt expired");
      } else {
        let result = "pending";
        try {
          result = await transport.deliveryResult(await transport.getAccessToken(), job.taskId, job.assignment?.recipient || job.reminderTarget);
        } catch { /* Leave the accepted attempt intact until it can be checked. */ }
        if (result === "delivered") next = finish(job, "delivered", result);
        else if (result === "failed") next = failedAttempt(job, result);
        else if (result === "invalid") next = finish(job, "failed", result);
        else if (result === "unconfirmed") next = finish(job, "uncertain", result);
        else next = { ...job, due: now() + 5 * minute };
      }
    } else if (job.state === "queued") {
      const sending = { ...job, state: "sending", attempts: job.attempts + 1, due: now() + 2 * minute };
      const claim = await save(name, current, sending);
      if (!claim.modified || !claim.etag) return;
      expected = claim;

      let token;
      try {
        token = await transport.getAccessToken();
      } catch {
        console.warn("[inquiries] DingTalk token unavailable", { id: String(sending.lead.id || "").slice(0, 100), attempt: sending.attempts });
        next = failedAttempt(sending, "authentication");
      }
      if (token) {
        let sendingRequest=false, archiveFailed=false;
        try {
          const binding=sending.assignment;
          const reminder=sending.reminder && await resolveReminder(key);
          const current = !binding || await require("./crm-assignment").isCurrent(sending.lead.id,binding);
          const beforeSend=async card=>{
            try {
              await require("./dingtalk-history").record(store,key,sending.attempts,now(),card,
                reminder?.recipientName || binding?.recipientName || (binding||reminder?"接收员工":"管理员"),
                reminder?"跟进通知":binding?"客户分配":"新询盘");
            } catch (error) {
              archiveFailed=true;
              throw error;
            }
          };
          sendingRequest=true;
          const outcome = sending.reminder ? (reminder ? await transport.notifyReminder(reminder,token,beforeSend) : {obsolete:true}) :
            !current ? {obsolete:true} : binding ? await transport.notifyAssignment(sending.lead,token,key,binding.recipient,binding.origin,beforeSend) : await transport.notifyInquiry(sending.lead, token, key, beforeSend);
          next = outcome.obsolete ? finish(sending,"failed","assignment changed") : outcome.rejected
            ? failedAttempt(sending, "rejected")
            : { ...sending, ...(reminder && {reminderTarget:reminder.target}), state: "accepted", taskId: outcome.taskId, acceptedAt: now(), due: now() + minute };
        } catch {
          // No external request has been made on an archive failure. Unknown send results must never be retried.
          next = archiveFailed ? failedAttempt(sending,"history") :
            sending.reminder && !sendingRequest ? failedAttempt(sending,"recheck") :
            finish(sending, "uncertain", "no send receipt");
        }
      }
    }
    if (!next) return;
    const write = await save(name, expected, next);
    if (!write.modified) return;
    if (next.state === "accepted") console.info("[inquiries] DingTalk accepted", { taskId: next.taskId });
    if (terminal.has(next.state)) {
      if (next.state !== "delivered") console.warn("[inquiries] DingTalk outbox stopped", { key, status: next.state, reason: next.reason, taskId: next.taskId });
      await clearPending(key, next);
    }
  }

  async function enqueue(lead, assignment, {defer = false} = {}) {
    const phone = assignment && assignmentPhone(lead);
    const identity = assignment ? ["assignment",lead.id,assignment.version] : lead.submissionId
      ? [lead.submissionId, lead.whatsapp, lead.email, lead.replyChannel, lead.name]
      : [lead.id];
    const key = createHash("sha256").update(JSON.stringify(identity)).digest("hex");
    const name = "jobs/" + key;
    // Write the index first so an interrupted invocation cannot leave an unindexed job.
    const pending = { createdAt: now() };
    const job = {
      state: "queued", attempts: 0, due: now(), archiveDelivery: !assignment, ...(assignment && {assignment}), lead: assignment ? {id:lead.id, country:lead.country,vehicle:lead.vehicle, needsCountryCode: Boolean(phone && !phone.direct)} : {
        id: lead.id, name: String(lead.name || "").slice(0, 100), country: String(lead.country || "").slice(0, 80),
        vehicle: String(lead.vehicle || "").slice(0, 150), message: String(lead.message || "").slice(0, 500),
        whatsapp: lead.whatsapp, email: lead.email, replyChannel: lead.replyChannel,
        ...(lead.sourceChannel === "sales_self_entry" ? {sourceChannel:lead.sourceChannel,assignedTo:lead.assignedTo} : {}),
        ...(lead.whatsappUsername?{whatsappUsername:lead.whatsappUsername}:{}),
        ...(lead.whatsappReview==="pending"?{whatsappReview:"pending",rawWhatsapp:lead.rawWhatsapp,countryCode:lead.countryCode}:{}),
        ...(lead.sourceEntry === "car_sourcing" ? {
          sourceEntry: lead.sourceEntry, listingUrl: lead.listingUrl, destinationPort: lead.destinationPort
        } : {})
      }
    };
    // Both prerequisites must exist before the worker can claim the job.
    await Promise.all([
      store.setJSON("pending/" + key, pending, { onlyIfNew:true }),
      assignment && store.setJSON("assignments/"+key,{leadId:lead.id,...assignment},{onlyIfNew:true})
    ]);
    const written = await store.setJSON(name, job, { onlyIfNew: true });
    if (assignment && defer) return {ref:key, created:written.modified};
    await process(key, written.modified && written.etag ? { data: job, etag: written.etag } : undefined);
    return key;
  }

  async function enqueueReminder(key) {
    if(!resolveReminder || !/^[a-f0-9]{64}$/.test(key))throw new Error("Invalid task queue");
    if(await get("jobs/"+key))return false;
    await store.setJSON("pending/"+key,{createdAt:now()},{onlyIfNew:true});
    const write=await store.setJSON("jobs/"+key,{lead:{id:key},reminder:true,
      state:"queued",attempts:0,due:now()},{onlyIfNew:true});
    return write.modified;
  }

  async function sweep() {
    const deadline = now() + 17_000;
    let checked = 0;
    let errors = 0;
    for await (const page of store.list({ prefix: "pending/", paginate: true })) {
      for (let start = 0; start < page.blobs.length && now() < deadline; start += 4) {
        const results = await Promise.allSettled(page.blobs.slice(start, start + 4).map(async ({ key }) => {
          const id = key.slice("pending/".length);
          const current = await get("jobs/" + id);
          if (current) return process(id, current);
          const marker = await get(key);
          if (marker && now() - marker.data.createdAt >= 24 * 60 * minute && !await get("jobs/" + id)) await store.delete(key);
        }));
        checked += results.length;
        errors += results.filter(result => result.status === "rejected").length;
      }
      if (now() >= deadline) break;
    }
    return { checked, errors };
  }

  return { enqueue, enqueueReminder, sweep, process };
}

async function queueInquiry(lead, event) {
  return createOutbox(await openStore(event)).enqueue(lead);
}

async function openAssignmentStore(event = {}) {
  const host = new URL(event.rawUrl || "https://zhongguauto.com").hostname;
  const match = /^deploy-preview-(\d+)--zhonggu-auto-export\.netlify\.app$/.exec(host);
  const name = "zhonggu-assignment-notices" + (match ? "-preview-"+match[1] : "");
  return require("./employees").directory(event,name);
}
async function runOutbox(event) {
  const [owner,staff]=await Promise.all([openStore(event),openAssignmentStore(event)]);
  const [a,b]=await Promise.all([createOutbox(owner).sweep(),createOutbox(staff).sweep()]);
  return {checked:a.checked+b.checked,errors:a.errors+b.errors};
}

module.exports = { createOutbox, openStore, openAssignmentStore, queueInquiry, runOutbox };
