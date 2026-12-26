// Runs the JavaScript inside each workflow's Code nodes, taken straight from
// the exported JSON, against stubbed n8n globals. Catches logic bugs without
// needing a live wacrm instance.
// Run: node n8n-workflows/_src/test-code-nodes.mjs

import { readFileSync } from "node:fs";
import { createHmac } from "node:crypto";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const DIR = join(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor;

function codeOf(file, nodeName) {
  const wf = JSON.parse(readFileSync(join(DIR, file), "utf8"));
  const n = wf.nodes.find((x) => x.name === nodeName);
  assert.ok(n, `${nodeName} not found in ${file}`);
  return n.parameters.jsCode;
}

/** Execute a Code node body with n8n-like globals. */
async function runCode(code, { items = [], json, env = {}, binary = [] } = {}) {
  const ctx = {
    helpers: { getBinaryDataBuffer: async (i) => Buffer.from(binary[i], "utf8") },
  };
  const $input = { all: () => items.map((j) => ({ json: j })) };
  const fn = new AsyncFunction("$input", "$json", "$env", "require", "$", code);
  return fn.call(ctx, $input, json, env, require, () => ({ item: { json: {} } }));
}

let passed = 0;
async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log("  ok  ", name);
  } catch (e) {
    console.error("  FAIL", name, "\n       ", e.message);
    process.exitCode = 1;
  }
}

// ---- 01 Verify signature ---------------------------------------------------
const verify = codeOf("01-whatsapp-lead-qualification.json", "Verify signature");
const SECRET = "whsec_test";
const body = JSON.stringify({ id: "e1", event: "message.received", data: { text: "Hi" } });
const sign = (t, raw, secret = SECRET) => `t=${t},v1=${createHmac("sha256", secret).update(`${t}.${raw}`).digest("hex")}`;
const now = () => Math.floor(Date.now() / 1000);

await test("01 accepts a correctly signed, fresh webhook", async () => {
  const out = await runCode(verify, {
    items: [{ headers: { "x-wacrm-signature": sign(now(), body) } }],
    binary: [body],
    env: { WACRM_WEBHOOK_SECRET: SECRET },
  });
  assert.equal(out[0].json.event, "message.received");
});
await test("01 rejects a tampered body", async () => {
  await assert.rejects(
    runCode(verify, {
      items: [{ headers: { "x-wacrm-signature": sign(now(), body) } }],
      binary: [body.replace("Hi", "Hacked")],
      env: { WACRM_WEBHOOK_SECRET: SECRET },
    }),
    /Bad webhook signature/,
  );
});
await test("01 rejects the wrong secret", async () => {
  await assert.rejects(
    runCode(verify, {
      items: [{ headers: { "x-wacrm-signature": sign(now(), body, "other") } }],
      binary: [body],
      env: { WACRM_WEBHOOK_SECRET: SECRET },
    }),
    /Bad webhook signature/,
  );
});
await test("01 rejects a replayed (stale) webhook", async () => {
  const t = now() - 600;
  await assert.rejects(
    runCode(verify, {
      items: [{ headers: { "x-wacrm-signature": sign(t, body) } }],
      binary: [body],
      env: { WACRM_WEBHOOK_SECRET: SECRET },
    }),
    /Stale webhook/,
  );
});
await test("01 rejects a missing signature header", async () => {
  await assert.rejects(runCode(verify, { items: [{ headers: {} }], binary: [body], env: { WACRM_WEBHOOK_SECRET: SECRET } }), /Missing/);
});

// ---- 02 Normalize lead -----------------------------------------------------
const normalize = codeOf("02-web-form-to-whatsapp.json", "Normalize lead");
const norm = (b, env = {}) => runCode(normalize, { json: { body: b }, env }).then((r) => r.json);

await test("02 keeps a valid E.164 number", async () => {
  const r = await norm({ name: " Ana ", phone: "+351 912 345 678", interest: "Cleaning" });
  assert.equal(r.phone, "+351912345678");
  assert.equal(r.valid, true);
  assert.equal(r.name, "Ana");
  assert.equal(r.interest, "cleaning");
});
await test("02 converts 00-prefix to +", async () => {
  assert.equal((await norm({ phone: "0044 7700 900123" })).phone, "+447700900123");
});
await test("02 adds the default country code to a national number", async () => {
  assert.equal((await norm({ phone: "0912-345-678" }, { DEFAULT_COUNTRY_CODE: "+351" })).phone, "+351912345678");
});
await test("02 flags garbage as invalid", async () => {
  assert.equal((await norm({ phone: "call me" })).valid, false);
});

// ---- 03 Pick due follow-ups ------------------------------------------------
const pick = codeOf("03-smart-follow-up.json", "Pick due follow-ups");
const hoursAgo = (h) => new Date(Date.now() - h * 3600e3).toISOString();
await test("03 picks only 24–72h-quiet conversations not yet followed up", async () => {
  const conv = (id, h, tags = [], contact = true) => ({
    id, last_message_at: hoursAgo(h),
    contact: contact ? { phone: "+1555000" + id, name: "N" + id, tags: tags.map((name) => ({ name })) } : null,
  });
  const out = await runCode(pick, {
    items: [conv("1", 5), conv("2", 30), conv("3", 50, ["followed-up"]), conv("4", 80), conv("5", 40, [], false), conv("6", 70)],
  });
  assert.deepEqual(out.map((o) => o.json.conversation_id), ["2", "6"]);
});

// ---- 04 Compute KPIs -------------------------------------------------------
const kpis = codeOf("04-daily-ai-sales-digest.json", "Compute KPIs");
await test("04 computes KPIs from the two API responses", async () => {
  const out = await runCode(kpis, {
    items: [
      { data: [
        { created_at: hoursAgo(2), tags: [{ name: "lead-hot" }], referral_source: { source_type: "ad" } },
        { created_at: hoursAgo(5), tags: [{ name: "lead-hot" }, { name: "web-form" }], referral_source: null },
        { created_at: hoursAgo(50), tags: [{ name: "lead-cold" }] },
      ] },
      { data: [{ assigned_agent_id: null }, { assigned_agent_id: "a1" }, { assigned_agent_id: null }] },
    ],
  });
  assert.deepEqual(out[0].json.kpis, {
    new_contacts_24h: 2,
    from_click_to_whatsapp_ads: 1,
    open_conversations: 3,
    unassigned_open: 2,
    tags_24h: { "lead-hot": 2, "web-form": 1 },
  });
});

console.log(`\n${passed} passed${process.exitCode ? ", some FAILED" : ""}`);
