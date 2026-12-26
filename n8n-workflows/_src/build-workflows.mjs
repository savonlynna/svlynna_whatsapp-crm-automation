// Generates the importable n8n workflow JSON files in ../ from readable JS.
// Run: node n8n-workflows/_src/build-workflows.mjs
//
// Writing workflows as code keeps the embedded JavaScript (Code nodes) and
// the Claude prompts readable and diff-able, instead of escaped JSON strings.

import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const OUT = join(dirname(fileURLToPath(import.meta.url)), "..");

// ---------------------------------------------------------------------------
// Shared building blocks
// ---------------------------------------------------------------------------

const CLAUDE_MODEL = "claude-haiku-5-5";
const ANTHROPIC_VERSION = "2026-10-21";

let idSeq = 0;
const nid = () => `00000000-0000-4000-8000-${String(++idSeq).padStart(12, "0")}`;

function node(name, type, typeVersion, position, parameters, extra = {}) {
  return { id: nid(), name, type, typeVersion, position, parameters, ...extra };
}

/** HTTP Request node that calls the wacrm public API with a header-auth credential. */
function wacrm(name, position, method, path, body) {
  const p = {
    method,
    url: `={{ $env.WACRM_BASE_URL }}/api/v1${path}`,
    authentication: "genericCredentialType",
    genericAuthType: "httpHeaderAuth",
    options: {},
  };
  if (body) {
    p.sendBody = true;
    p.specifyBody = "json";
    p.jsonBody = body;
  }
  return node(name, "n8n-nodes-base.httpRequest", 4.2, position, p, {
    credentials: { httpHeaderAuth: { id: "", name: "wacrm API key" } },
  });
}

/**
 * HTTP Request node that calls the Claude Messages API and asks for JSON that
 * matches `schema` (structured outputs), so downstream nodes never parse prose.
 */
function claude(name, position, system, userExpr, schema, maxTokens = 1024) {
  const body =
    "={{ JSON.stringify({\n" +
    `  model: '${CLAUDE_MODEL}',\n` +
    `  max_tokens: ${maxTokens},\n` +
    "  output_config: { effort: 'low', format: { type: 'json_schema', schema: " +
    JSON.stringify(schema) +
    " } },\n" +
    `  system: ${JSON.stringify(system)},\n` +
    `  messages: [{ role: 'user', content: ${userExpr} }]\n` +
    "}) }}";
  return node(
    name,
    "n8n-nodes-base.httpRequest",
    4.2,
    position,
    {
      method: "POST",
      url: "https://api.anthropic.com/v1/messages",
      authentication: "genericCredentialType",
      genericAuthType: "httpHeaderAuth",
      sendHeaders: true,
      headerParameters: {
        parameters: [
          { name: "anthropic-version", value: ANTHROPIC_VERSION },
          { name: "content-type", value: "application/json" },
        ],
      },
      sendBody: true,
      specifyBody: "json",
      jsonBody: body,
      options: { timeout: 60000 },
    },
    { credentials: { httpHeaderAuth: { id: "", name: "Anthropic API key (x-api-key)" } } },
  );
}

/** Code node that turns a Claude response into the parsed JSON object. */
function parseClaude(name, position, mergeFrom) {
  return node(name, "n8n-nodes-base.code", 2, position, {
    mode: "runOnceForEachItem",
    jsCode: `// Claude returns structured output as the text of the first text block.
const res = $json;
if (res.stop_reason === 'refusal') {
  throw new Error('Claude declined this request: ' + JSON.stringify(res.stop_details));
}
const text = (res.content || []).find(b => b.type === 'text')?.text;
if (!text) throw new Error('No text block in Claude response');
const ai = JSON.parse(text);
return { json: { ...$('${mergeFrom}').item.json, ai } };`,
  });
}

function ifNode(name, position, leftExpr, op, rightValue) {
  const operator =
    op === "true"
      ? { type: "boolean", operation: "true", singleValue: true }
      : { type: "string", operation: op };
  return node(name, "n8n-nodes-base.if", 2.2, position, {
    conditions: {
      options: { caseSensitive: true, typeValidation: "loose", version: 2 },
      combinator: "and",
      conditions: [
        { id: nid(), leftValue: leftExpr, rightValue: rightValue ?? "", operator },
      ],
    },
    options: {},
  });
}

function note(content, position, width = 420, height = 260) {
  return node("Note " + nid().slice(-4), "n8n-nodes-base.stickyNote", 1, position, {
    content,
    width,
    height,
  });
}

/** connections helper: links [[from, to, fromOutput=0, toInput=0], ...] */
function connect(pairs) {
  const c = {};
  for (const [from, to, out = 0, input = 0] of pairs) {
    c[from] ??= { main: [] };
    while (c[from].main.length <= out) c[from].main.push([]);
    c[from].main[out].push({ node: to, type: "main", index: input });
  }
  return c;
}

function workflow(file, name, nodes, pairs, tags) {
  const wf = {
    name,
    nodes,
    connections: connect(pairs),
    settings: { executionOrder: "v1" },
    pinData: {},
    tags: tags.map((t) => ({ name: t })),
    meta: { templateCredsSetupCompleted: false, author: "svlynna" },
  };
  writeFileSync(join(OUT, file), JSON.stringify(wf, null, 2) + "\n");
  console.log("wrote", file);
}

// ---------------------------------------------------------------------------
// 01 — Inbound WhatsApp lead → verify → AI qualify → tag → reply / escalate
// ---------------------------------------------------------------------------

const QUALIFY_SCHEMA = {
  type: "object",
  properties: {
    intent: {
      type: "string",
      enum: ["pricing", "booking", "support", "complaint", "spam", "other"],
    },
    lead_score: { type: "string", enum: ["hot", "warm", "cold"] },
    language: { type: "string" },
    summary: { type: "string" },
    needs_human: { type: "boolean" },
    suggested_reply: { type: "string" },
  },
  required: ["intent", "lead_score", "language", "summary", "needs_human", "suggested_reply"],
  additionalProperties: false,
};

const QUALIFY_SYSTEM = `You qualify inbound WhatsApp messages for a small business CRM.
Score the lead: "hot" = ready to buy or book now, "warm" = interested but exploring, "cold" = no buying intent.
Set needs_human to true for complaints, refunds, legal or medical questions, angry tone, or anything you are unsure about.
suggested_reply: a short, friendly WhatsApp reply (max 2 sentences) in the customer's language. Never invent prices, dates or policies; if those are needed, say a teammate will confirm shortly.`;

{
  idSeq = 100;
  const nodes = [
    note(
      "## 01 · WhatsApp lead qualification\n\nwacrm `message.received` webhook → verify HMAC signature → Claude scores the lead → tags are added to the contact in wacrm → simple questions get an instant reply, hot leads and sensitive messages go to the sales team (Slack + Google Sheet).\n\n**Env:** `WACRM_BASE_URL`, `WACRM_WEBHOOK_SECRET`, `NODE_FUNCTION_ALLOW_BUILTIN=crypto`",
      [-60, -320], 520, 240,
    ),
    node("wacrm webhook", "n8n-nodes-base.webhook", 2, [0, 0], {
      httpMethod: "POST",
      path: "wacrm-inbound",
      options: { rawBody: true },
    }, { webhookId: "a1b2c3d4-0001-4000-8000-000000000001" }),
    node("Verify signature", "n8n-nodes-base.code", 2, [220, 0], {
      mode: "runOnceForAllItems",
      jsCode: `// wacrm signs every delivery: X-Wacrm-Signature: t=<unix>,v1=<hex>
// v1 = HMAC-SHA256(secret, \`\${t}.\${rawBody}\`). Reject bad or stale (>5 min) calls.
const crypto = require('crypto');
const secret = $env.WACRM_WEBHOOK_SECRET;
const out = [];
for (let i = 0; i < $input.all().length; i++) {
  const item = $input.all()[i];
  const header = item.json.headers['x-wacrm-signature'] || '';
  const m = header.match(/t=(\\d+),v1=([0-9a-f]+)/);
  if (!m) throw new Error('Missing X-Wacrm-Signature');
  const [, t, v1] = m;
  if (Math.abs(Date.now() / 1000 - Number(t)) > 300) throw new Error('Stale webhook');
  const raw = (await this.helpers.getBinaryDataBuffer(i, 'data')).toString('utf8');
  const expected = crypto.createHmac('sha256', secret).update(\`\${t}.\${raw}\`).digest('hex');
  if (expected.length !== v1.length ||
      !crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(v1))) {
    throw new Error('Bad webhook signature');
  }
  out.push({ json: JSON.parse(raw) });
}
return out;`,
    }),
    ifNode("Text message?", [440, 0], "={{ $json.event === 'message.received' && $json.data.content_type === 'text' }}", "true"),
    wacrm("Get contact", [660, 0], "GET", "/contacts/{{ $json.data.contact_id }}"),
    node("Collect context", "n8n-nodes-base.set", 3.4, [880, 0], {
      assignments: {
        assignments: [
          { id: nid(), name: "contact", type: "object", value: "={{ $json.data }}" },
          { id: nid(), name: "text", type: "string", value: "={{ $('Text message?').item.json.data.text }}" },
          { id: nid(), name: "conversation_id", type: "string", value: "={{ $('Text message?').item.json.data.conversation_id }}" },
        ],
      },
      options: {},
    }),
    claude(
      "Claude · qualify lead",
      [1100, 0],
      QUALIFY_SYSTEM,
      "'Customer: ' + ($json.contact.name || 'unknown') + (($json.contact.company) ? ' (' + $json.contact.company + ')' : '') + '\\nExisting tags: ' + (($json.contact.tags || []).map(t => t.name).join(', ') || 'none') + '\\nMessage: ' + $json.text",
      QUALIFY_SCHEMA,
    ),
    parseClaude("Parse AI result", [1320, 0], "Collect context"),
    wacrm(
      "Tag contact in wacrm",
      [1540, 0],
      "POST",
      "/contacts",
      "={{ JSON.stringify({ phone: $json.contact.phone, tags: ['lead-' + $json.ai.lead_score, 'intent-' + $json.ai.intent] }) }}",
    ),
    ifNode("Needs a human?", [1760, 0], "={{ $('Parse AI result').item.json.ai.needs_human || $('Parse AI result').item.json.ai.lead_score === 'hot' }}", "true"),
    // true branch → escalate
    node("Alert sales on Slack", "n8n-nodes-base.slack", 2.3, [2000, -120], {
      select: "channel",
      channelId: { __rl: true, mode: "name", value: "#sales-leads" },
      text: "=:fire: *{{ $('Parse AI result').item.json.ai.lead_score.toUpperCase() }} lead* — {{ $('Parse AI result').item.json.contact.name || $('Parse AI result').item.json.contact.phone }}\n> {{ $('Parse AI result').item.json.text }}\n*Intent:* {{ $('Parse AI result').item.json.ai.intent }} · *Summary:* {{ $('Parse AI result').item.json.ai.summary }}\n*Suggested reply:* {{ $('Parse AI result').item.json.ai.suggested_reply }}",
      otherOptions: {},
    }, { credentials: { slackApi: { id: "", name: "Slack" } } }),
    node("Log lead to Google Sheet", "n8n-nodes-base.googleSheets", 4.5, [2220, -120], {
      operation: "append",
      documentId: { __rl: true, mode: "url", value: "https://docs.google.com/spreadsheets/d/REPLACE_WITH_YOUR_SHEET_ID" },
      sheetName: { __rl: true, mode: "name", value: "Leads" },
      columns: {
        mappingMode: "defineBelow",
        value: {
          received_at: "={{ $now.toISO() }}",
          name: "={{ $('Parse AI result').item.json.contact.name }}",
          phone: "={{ $('Parse AI result').item.json.contact.phone }}",
          score: "={{ $('Parse AI result').item.json.ai.lead_score }}",
          intent: "={{ $('Parse AI result').item.json.ai.intent }}",
          summary: "={{ $('Parse AI result').item.json.ai.summary }}",
        },
        matchingColumns: [],
        schema: [],
      },
      options: {},
    }, { credentials: { googleSheetsOAuth2Api: { id: "", name: "Google Sheets" } } }),
    // false branch → instant AI reply
    wacrm(
      "Send instant reply",
      [2000, 120],
      "POST",
      "/messages",
      "={{ JSON.stringify({ to: $('Parse AI result').item.json.contact.phone, type: 'text', text: $('Parse AI result').item.json.ai.suggested_reply }) }}",
    ),
  ];
  workflow(
    "01-whatsapp-lead-qualification.json",
    "svlynna · 01 WhatsApp lead qualification (AI)",
    nodes,
    [
      ["wacrm webhook", "Verify signature"],
      ["Verify signature", "Text message?"],
      ["Text message?", "Get contact"],
      ["Get contact", "Collect context"],
      ["Collect context", "Claude · qualify lead"],
      ["Claude · qualify lead", "Parse AI result"],
      ["Parse AI result", "Tag contact in wacrm"],
      ["Tag contact in wacrm", "Needs a human?"],
      ["Needs a human?", "Alert sales on Slack", 0],
      ["Alert sales on Slack", "Log lead to Google Sheet"],
      ["Needs a human?", "Send instant reply", 1],
    ],
    ["svlynna", "wacrm", "AI", "CRM"],
  );
}

// ---------------------------------------------------------------------------
// 02 — Website form → create contact → WhatsApp welcome template
// ---------------------------------------------------------------------------
{
  idSeq = 200;
  const nodes = [
    note(
      "## 02 · Website form → WhatsApp\n\nAny site form (Webflow, WordPress, Typeform, custom) POSTs `name, phone, email, company, interest` here. The contact is created in wacrm with tags, then gets an approved WhatsApp template within seconds.\n\nPhone must be E.164 (`+14155550123`); the Normalize step fixes common formats.",
      [-60, -300], 480, 220,
    ),
    node("Form webhook", "n8n-nodes-base.webhook", 2, [0, 0], {
      httpMethod: "POST",
      path: "web-form-lead",
      responseMode: "responseNode",
      options: {},
    }, { webhookId: "a1b2c3d4-0002-4000-8000-000000000002" }),
    node("Normalize lead", "n8n-nodes-base.code", 2, [220, 0], {
      mode: "runOnceForEachItem",
      jsCode: `// Accept JSON or form-encoded bodies and normalize the phone to E.164.
const b = $json.body || {};
let phone = String(b.phone || '').replace(/[^\\d+]/g, '');
if (phone.startsWith('00')) phone = '+' + phone.slice(2);
const defaultCc = $env.DEFAULT_COUNTRY_CODE || '+1';
if (!phone.startsWith('+')) phone = defaultCc + phone.replace(/^0/, '');
const valid = /^\\+\\d{8,15}$/.test(phone);
return { json: {
  valid,
  name: String(b.name || '').trim(),
  email: String(b.email || '').trim() || null,
  company: String(b.company || '').trim() || null,
  interest: String(b.interest || 'general').trim().toLowerCase(),
  phone,
} };`,
    }),
    ifNode("Valid phone?", [440, 0], "={{ $json.valid }}", "true"),
    wacrm(
      "Create contact",
      [660, -100],
      "POST",
      "/contacts",
      "={{ JSON.stringify({ phone: $json.phone, name: $json.name, email: $json.email, company: $json.company, tags: ['web-form', 'interest-' + $json.interest] }) }}",
    ),
    wacrm(
      "Send welcome template",
      [880, -100],
      "POST",
      "/messages",
      "={{ JSON.stringify({ to: $('Normalize lead').item.json.phone, type: 'template', template: { name: 'welcome_lead', language: 'en_US', params: [$('Normalize lead').item.json.name || 'there'] } }) }}",
    ),
    node("Respond OK", "n8n-nodes-base.respondToWebhook", 1.1, [1100, -100], {
      respondWith: "json",
      responseBody: "={{ { ok: true, message: 'Thanks! We just sent you a WhatsApp message.' } }}",
      options: {},
    }),
    node("Respond invalid", "n8n-nodes-base.respondToWebhook", 1.1, [660, 120], {
      respondWith: "json",
      responseBody: "={{ { ok: false, message: 'Please enter a valid mobile number with country code.' } }}",
      options: { responseCode: 422 },
    }),
  ];
  workflow(
    "02-web-form-to-whatsapp.json",
    "svlynna · 02 Website form → WhatsApp welcome",
    nodes,
    [
      ["Form webhook", "Normalize lead"],
      ["Normalize lead", "Valid phone?"],
      ["Valid phone?", "Create contact", 0],
      ["Create contact", "Send welcome template"],
      ["Send welcome template", "Respond OK"],
      ["Valid phone?", "Respond invalid", 1],
    ],
    ["svlynna", "wacrm", "lead-capture"],
  );
}

// ---------------------------------------------------------------------------
// 03 — Daily follow-up for pending conversations (no reply in 24–72h)
// ---------------------------------------------------------------------------
{
  idSeq = 300;
  const nodes = [
    note(
      "## 03 · Smart follow-up\n\nEvery weekday 10:00: find `pending` conversations, keep the ones where the customer's last message is 24–72 h old (still inside WhatsApp's re-engagement window for templates), and send the `follow_up_gentle` template once. Contacts get a `followed-up` tag so nobody is chased twice.",
      [-60, -300], 500, 220,
    ),
    node("Weekdays 10:00", "n8n-nodes-base.scheduleTrigger", 1.2, [0, 0], {
      rule: { interval: [{ field: "cronExpression", expression: "0 10 * * 1-5" }] },
    }),
    wacrm("List pending conversations", [220, 0], "GET", "/conversations?status=pending&limit=100"),
    node("Split conversations", "n8n-nodes-base.splitOut", 1, [440, 0], {
      fieldToSplitOut: "data",
      options: {},
    }),
    node("Pick due follow-ups", "n8n-nodes-base.code", 2, [660, 0], {
      mode: "runOnceForAllItems",
      jsCode: `// Keep conversations whose last activity is 24–72h old and not yet followed up.
const now = Date.now();
const H = 3600 * 1000;
return $input.all().filter(({ json: c }) => {
  if (!c.contact?.phone) return false;
  const last = new Date(c.last_message_at || c.updated_at).getTime();
  const age = now - last;
  const tags = (c.contact?.tags || []).map(t => t.name);
  return age >= 24 * H && age <= 72 * H && !tags.includes('followed-up');
}).map(({ json: c }) => ({ json: {
  phone: c.contact.phone,
  name: c.contact.name || 'there',
  conversation_id: c.id,
} }));`,
    }),
    wacrm(
      "Send follow-up template",
      [880, 0],
      "POST",
      "/messages",
      "={{ JSON.stringify({ to: $json.phone, type: 'template', template: { name: 'follow_up_gentle', language: 'en_US', params: [$json.name] } }) }}",
    ),
    wacrm(
      "Tag followed-up",
      [1100, 0],
      "POST",
      "/contacts",
      "={{ JSON.stringify({ phone: $('Pick due follow-ups').item.json.phone, tags: ['followed-up'] }) }}",
    ),
  ];
  workflow(
    "03-smart-follow-up.json",
    "svlynna · 03 Smart follow-up (24–72h)",
    nodes,
    [
      ["Weekdays 10:00", "List pending conversations"],
      ["List pending conversations", "Split conversations"],
      ["Split conversations", "Pick due follow-ups"],
      ["Pick due follow-ups", "Send follow-up template"],
      ["Send follow-up template", "Tag followed-up"],
    ],
    ["svlynna", "wacrm", "follow-up"],
  );
}

// ---------------------------------------------------------------------------
// 04 — Daily AI sales digest by email
// ---------------------------------------------------------------------------
const DIGEST_SCHEMA = {
  type: "object",
  properties: {
    headline: { type: "string" },
    highlights: { type: "array", items: { type: "string" } },
    risks: { type: "array", items: { type: "string" } },
    actions_today: { type: "array", items: { type: "string" } },
  },
  required: ["headline", "highlights", "risks", "actions_today"],
  additionalProperties: false,
};
{
  idSeq = 400;
  const nodes = [
    note(
      "## 04 · Daily AI sales digest\n\nEvery morning: pull yesterday's new contacts and open conversations from wacrm, compute the numbers in code, let Claude write a short manager briefing (highlights, risks, 3 actions), and email it.",
      [-60, -280], 480, 200,
    ),
    node("Every day 08:00", "n8n-nodes-base.scheduleTrigger", 1.2, [0, 0], {
      rule: { interval: [{ field: "cronExpression", expression: "0 8 * * *" }] },
    }),
    wacrm("New contacts", [220, -80], "GET", "/contacts?limit=100"),
    wacrm("Open conversations", [220, 80], "GET", "/conversations?status=open&limit=100"),
    node("Merge", "n8n-nodes-base.merge", 3, [440, 0], { mode: "append" }),
    node("Compute KPIs", "n8n-nodes-base.code", 2, [660, 0], {
      mode: "runOnceForAllItems",
      jsCode: `// Numbers are computed here, not by the model, so the digest can't hallucinate them.
const [contactsRes, convRes] = $input.all().map(i => i.json);
const since = Date.now() - 24 * 3600 * 1000;
const contacts = (contactsRes?.data || []).filter(c => new Date(c.created_at).getTime() >= since);
const open = convRes?.data || [];
const byTag = {};
for (const c of contacts) for (const t of c.tags || []) byTag[t.name] = (byTag[t.name] || 0) + 1;
const fromAds = contacts.filter(c => c.referral_source?.source_type === 'ad').length;
return [{ json: { kpis: {
  new_contacts_24h: contacts.length,
  from_click_to_whatsapp_ads: fromAds,
  open_conversations: open.length,
  unassigned_open: open.filter(c => !c.assigned_agent_id).length,
  tags_24h: byTag,
} } }];`,
    }),
    claude(
      "Claude · write digest",
      [880, 0],
      "You write a short morning briefing for a sales manager from CRM KPIs. Use only the numbers given. Max 3 items per list, each under 20 words.",
      "'KPIs (last 24h): ' + JSON.stringify($json.kpis)",
      DIGEST_SCHEMA,
    ),
    parseClaude("Parse digest", [1100, 0], "Compute KPIs"),
    node("Build email", "n8n-nodes-base.code", 2, [1320, 0], {
      mode: "runOnceForEachItem",
      jsCode: `const { ai, kpis } = $json;
const li = a => a.map(x => \`<li>\${x}</li>\`).join('');
const html = \`<h2>\${ai.headline}</h2>
<table cellpadding="6" style="border-collapse:collapse;font-family:sans-serif">
<tr><td>New contacts (24h)</td><td><b>\${kpis.new_contacts_24h}</b></td></tr>
<tr><td>From WhatsApp ads</td><td>\${kpis.from_click_to_whatsapp_ads}</td></tr>
<tr><td>Open conversations</td><td>\${kpis.open_conversations}</td></tr>
<tr><td>Unassigned</td><td>\${kpis.unassigned_open}</td></tr></table>
<h3>Highlights</h3><ul>\${li(ai.highlights)}</ul>
<h3>Risks</h3><ul>\${li(ai.risks)}</ul>
<h3>Do today</h3><ol>\${li(ai.actions_today)}</ol>\`;
return { json: { subject: 'CRM daily digest: ' + ai.headline, html } };`,
    }),
    node("Email manager", "n8n-nodes-base.emailSend", 2.1, [1540, 0], {
      fromEmail: "crm-bot@example.com",
      toEmail: "manager@example.com",
      subject: "={{ $json.subject }}",
      emailFormat: "html",
      html: "={{ $json.html }}",
      options: {},
    }, { credentials: { smtp: { id: "", name: "SMTP" } } }),
  ];
  workflow(
    "04-daily-ai-sales-digest.json",
    "svlynna · 04 Daily AI sales digest",
    nodes,
    [
      ["Every day 08:00", "New contacts"],
      ["Every day 08:00", "Open conversations"],
      ["New contacts", "Merge"],
      ["Open conversations", "Merge", 0, 1],
      ["Merge", "Compute KPIs"],
      ["Compute KPIs", "Claude · write digest"],
      ["Claude · write digest", "Parse digest"],
      ["Parse digest", "Build email"],
      ["Build email", "Email manager"],
    ],
    ["svlynna", "wacrm", "AI", "reporting"],
  );
}
