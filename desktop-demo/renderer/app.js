/* svlynna WhatsApp CRM demo — renderer logic (vanilla JS, no build step). */
(() => {
  "use strict";

  const D = window.DEMO;
  const WF = window.WORKFLOWS || {};
  const $ = (s, el = document) => el.querySelector(s);
  const h = (tag, attrs = {}, ...kids) => {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === "class") el.className = v;
      else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
      else if (v !== false && v != null) el.setAttribute(k, v === true ? "" : v);
    }
    for (const k of kids.flat()) if (k != null) el.append(k.nodeType ? k : String(k));
    return el;
  };
  const svg = (tag, attrs = {}) => {
    const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    return el;
  };
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const sleep = (ms) => new Promise((r) => setTimeout(r, reduceMotion ? 0 : ms));
  const money = (n) => "€" + n.toLocaleString("en-US");
  const SCORE_COLOR = { hot: "var(--hot)", warm: "var(--warm)", cold: "var(--cold)" };
  const contactById = (id) => D.contacts.find((c) => c.id === id);

  const state = { mode: "demo", view: "overview", convId: D.conversations[0].id, wf: null, running: false, leadId: D.testLeads[0].id };

  function toast(msg) {
    const t = $("#toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => t.classList.remove("show"), 2800);
  }

  // ------------------------------------------------------------------ nav
  function show(view) {
    state.view = view;
    document.querySelectorAll(".view").forEach((v) => (v.hidden = v.id !== "view-" + view));
    document.querySelectorAll(".nav").forEach((b) =>
      b.dataset.view === view ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current"));
    ({ overview: renderOverview, inbox: renderInbox, pipeline: renderPipeline, automations: renderAutomations, settings: renderSettings })[view]();
    $("#app").focus();
  }
  document.querySelectorAll(".nav").forEach((b) => b.addEventListener("click", () => show(b.dataset.view)));

  function updateBadge() {
    const n = D.conversations.reduce((a, c) => a + c.unread, 0);
    $("#unread-badge").textContent = n || "";
  }

  // ------------------------------------------------------------- overview
  function renderOverview() {
    $("#biz-name").textContent = D.business;
    const k = D.kpis;
    $("#kpis").replaceChildren(
      ...[
        ["New leads this week", k.newLeads],
        ["Average first reply", k.avgFirstReply],
        ["Handled without a person", Math.round(k.autoHandled * 100) + "%"],
        ["Open pipeline", money(D.pipeline.filter((s) => s.stage !== "Won").flatMap((s) => s.deals).reduce((a, d) => a + d.value, 0))],
      ].map(([dt, dd]) => h("div", {}, h("dt", {}, dt), h("dd", {}, dd))),
    );
    const total = Object.values(D.scoreMix).reduce((a, b) => a + b, 0);
    $("#scorebar").replaceChildren(
      ...Object.entries(D.scoreMix).map(([s, n]) =>
        h("span", { style: `width:${(n / total) * 100}%;background:${SCORE_COLOR[s]}`, title: `${s}: ${n}` })),
    );
    $("#score-legend").replaceChildren(
      ...Object.entries(D.scoreMix).map(([s, n]) =>
        h("li", {}, h("span", { class: "dot", style: `background:${SCORE_COLOR[s]}` }), `${s[0].toUpperCase() + s.slice(1)}: ${n}`)),
    );
    $("#activity").replaceChildren(...D.activity.map((a) => h("li", {}, h("time", {}, a.time), h("span", {}, a.text))));
  }

  // ---------------------------------------------------------------- inbox
  function renderInbox() {
    const list = $("#conv-list");
    list.replaceChildren(
      ...D.conversations.map((c) => {
        const ct = contactById(c.contactId);
        const last = c.messages[c.messages.length - 1];
        return h("button", {
          class: "conv", role: "option", "aria-selected": String(c.id === state.convId),
          onclick: () => { state.convId = c.id; c.unread = 0; updateBadge(); renderInbox(); },
        },
        h("b", {}, ct.name), h("time", {}, c.time),
        h("p", {}, last.text),
        c.unread ? h("span", { class: "unread" }, c.unread) : null);
      }),
    );
    const conv = D.conversations.find((c) => c.id === state.convId);
    const ct = contactById(conv.contactId);

    const input = h("input", { placeholder: "Write a reply", "aria-label": "Reply" });
    const send = () => {
      if (!input.value.trim()) return;
      conv.messages.push({ dir: "out", text: input.value.trim(), time: "now", by: "You" });
      renderInbox();
    };
    input.addEventListener("keydown", (e) => e.key === "Enter" && send());
    $("#thread").replaceChildren(
      h("div", { class: "thread-head" }, h("b", {}, ct.name), " ", h("small", {}, `${ct.phone}${ct.company ? " · " + ct.company : ""}`)),
      h("div", { class: "bubbles" },
        ...conv.messages.map((m) => h("div", { class: "bubble " + m.dir }, m.text, h("small", {}, (m.by ? m.by + ", " : "") + m.time)))),
      h("div", { class: "composer" }, input, h("button", { class: "btn", onclick: send }, "Send")),
    );
    const bub = $(".bubbles");
    bub.scrollTop = bub.scrollHeight;

    const ai = conv.ai;
    $("#ai-panel").replaceChildren(
      h("h2", {}, "AI qualification"),
      h("div", { class: "score" }, h("span", { class: "dot", style: `width:14px;height:14px;background:${SCORE_COLOR[ai.lead_score]}` }), ai.lead_score[0].toUpperCase() + ai.lead_score.slice(1) + " lead"),
      h("dl", { class: "facts" },
        h("dt", {}, "Intent"), h("dd", {}, ai.intent),
        h("dt", {}, "Language"), h("dd", {}, ai.language),
        h("dt", {}, "Tags"), h("dd", {}, ct.tags.join(", ") || "none"),
        h("dt", {}, "Summary"), h("dd", {}, ai.summary)),
      ai.needs_human ? h("p", { class: "handoff" }, "Handed to a person. The AI will not auto-reply in this chat.") : null,
      h("h2", {}, "Suggested reply"),
      h("p", { class: "suggest" }, ai.suggested_reply),
      h("button", { class: "btn", onclick: () => { input.value = ai.suggested_reply; input.focus(); } }, "Use this reply"),
    );
  }

  // ------------------------------------------------------------- pipeline
  function renderPipeline() {
    let dragId = null;
    $("#board").replaceChildren(
      ...D.pipeline.map((stage) => {
        const total = stage.deals.reduce((a, d) => a + d.value, 0);
        const col = h("section", { class: "col", "aria-label": stage.stage },
          h("div", { class: "col-head" }, h("b", {}, stage.stage), h("span", {}, `${money(total)} (${stage.deals.length})`)),
          h("div", { class: "deals" },
            ...stage.deals.map((d) => {
              const ct = contactById(d.contactId);
              return h("article", {
                class: "deal" + (d.fresh ? " new-deal" : ""), draggable: "true", tabindex: "0",
                ondragstart: (e) => { dragId = d.id; e.dataTransfer.effectAllowed = "move"; },
                onkeydown: (e) => { // keyboard: ←/→ moves between stages
                  if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
                  const i = D.pipeline.indexOf(stage) + (e.key === "ArrowRight" ? 1 : -1);
                  if (i < 0 || i >= D.pipeline.length) return;
                  moveDeal(d.id, D.pipeline[i]);
                },
              }, h("span", { class: "val" }, money(d.value)), h("b", {}, d.title), h("small", {}, ct.name));
            })),
        );
        col.addEventListener("dragover", (e) => { e.preventDefault(); col.classList.add("drop"); });
        col.addEventListener("dragleave", () => col.classList.remove("drop"));
        col.addEventListener("drop", (e) => { e.preventDefault(); if (dragId) moveDeal(dragId, stage); });
        return col;
      }),
    );
    function moveDeal(id, target) {
      for (const s of D.pipeline) {
        const i = s.deals.findIndex((d) => d.id === id);
        if (i >= 0) {
          const [deal] = s.deals.splice(i, 1);
          deal.fresh = false;
          target.deals.push(deal);
          if (s !== target) toast(`Moved “${deal.title}” to ${target.stage}`);
        }
      }
      renderPipeline();
    }
  }

  // ---------------------------------------------------------- automations
  const NODE_W = 176, NODE_H = 58, PAD = 40;
  const KIND = (t) => ({
    "n8n-nodes-base.webhook": "Webhook", "n8n-nodes-base.code": "Code", "n8n-nodes-base.if": "If",
    "n8n-nodes-base.httpRequest": "HTTP request", "n8n-nodes-base.set": "Set fields", "n8n-nodes-base.slack": "Slack",
    "n8n-nodes-base.googleSheets": "Google Sheets", "n8n-nodes-base.respondToWebhook": "Respond",
    "n8n-nodes-base.scheduleTrigger": "Schedule", "n8n-nodes-base.splitOut": "Split out",
    "n8n-nodes-base.merge": "Merge", "n8n-nodes-base.emailSend": "Email",
  })[t] || t.split(".").pop();

  function renderAutomations() {
    const sel = $("#wf-select");
    if (!sel.options.length) {
      for (const f of Object.keys(WF)) sel.append(h("option", { value: f }, WF[f].name.replace(/^svlynna · /, "")));
      sel.addEventListener("change", () => { if (!state.running) { state.wf = sel.value; drawWorkflow(); } else sel.value = state.wf; });
    }
    state.wf ??= Object.keys(WF)[0];
    sel.value = state.wf;
    drawWorkflow();
  }

  let graph = null; // { nodes: Map(name → {el, x, y, node}), edges: [{from,to,out,el}] }

  function drawWorkflow() {
    const wf = WF[state.wf];
    const stickies = wf.nodes.filter((n) => n.type === "n8n-nodes-base.stickyNote");
    $("#wf-desc").textContent = stickies.map((s) => s.parameters.content.replace(/^##\s*[^\n]*\n+/, "").replace(/\*\*|`/g, "")).join("\n").split("\nEnv:")[0];
    const nodes = wf.nodes.filter((n) => n.type !== "n8n-nodes-base.stickyNote");
    const xs = nodes.map((n) => n.position[0]), ys = nodes.map((n) => n.position[1]);
    const minX = Math.min(...xs), minY = Math.min(...ys);
    const W = Math.max(...xs) - minX + NODE_W + PAD * 2, H = Math.max(...ys) - minY + NODE_H + PAD * 2;
    const c = $("#wf-canvas");
    c.setAttribute("viewBox", `0 0 ${W} ${H}`);
    c.setAttribute("width", Math.max(W, 900));
    c.setAttribute("height", H);
    c.replaceChildren();
    graph = { nodes: new Map(), edges: [] };
    for (const n of nodes) graph.nodes.set(n.name, { node: n, x: n.position[0] - minX + PAD, y: n.position[1] - minY + PAD });

    const edgeLayer = svg("g"), nodeLayer = svg("g");
    c.append(edgeLayer, nodeLayer);
    for (const [from, conn] of Object.entries(wf.connections)) {
      conn.main.forEach((links, out) => links.forEach((l) => {
        const a = graph.nodes.get(from), b = graph.nodes.get(l.node);
        if (!a || !b) return;
        const x1 = a.x + NODE_W, y1 = a.y + NODE_H / 2, x2 = b.x, y2 = b.y + NODE_H / 2, mx = (x1 + x2) / 2;
        const el = svg("path", { class: "wf-edge", d: `M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}` });
        edgeLayer.append(el);
        graph.edges.push({ from, to: l.node, out, el });
        if (a.node.type === "n8n-nodes-base.if") {
          const t = svg("text", { x: x1 + 8, y: y1 + (out === 0 ? -8 : 16), class: "kind", "font-size": 11, fill: "#4E5F5C" });
          t.textContent = out === 0 ? "yes" : "no";
          edgeLayer.append(t);
        }
      }));
    }
    for (const [name, g] of graph.nodes) {
      const grp = svg("g", { class: "wf-node", transform: `translate(${g.x},${g.y})` });
      const title = svg("title"); title.textContent = `${name} (${g.node.type})`;
      const kind = svg("text", { x: 12, y: 20, class: "kind" }); kind.textContent = KIND(g.node.type);
      const label = svg("text", { x: 12, y: 41 }); label.textContent = name.length > 22 ? name.slice(0, 21) + "…" : name;
      grp.append(title, svg("rect", { width: NODE_W, height: NODE_H, rx: 10 }), kind, label);
      nodeLayer.append(grp);
      g.el = grp;
    }
    graph.token = svg("circle", { r: 9, class: "token", visibility: "hidden" });
    c.append(graph.token);
    renderRunner();
    $("#runlog").replaceChildren();
  }

  function renderRunner() {
    const box = $("#runner-controls");
    const isLead = state.wf.startsWith("01");
    const runBtn = h("button", { class: "btn", onclick: () => run(), disabled: state.running }, isLead ? "Send test message" : "Run simulation");
    if (!isLead) {
      box.replaceChildren(h("p", { class: "hint" }, "Runs this workflow on sample CRM data and shows what each step does."), runBtn);
      return;
    }
    const custom = h("textarea", { id: "custom-msg", placeholder: "Or type your own customer message (live mode)", disabled: state.mode !== "live" });
    box.replaceChildren(
      h("p", { class: "hint" }, "Pick a test lead. It arrives as a WhatsApp message and runs through the workflow above."),
      ...D.testLeads.map((t) => h("button", {
        class: "btn lead", "aria-pressed": String(t.id === state.leadId),
        onclick: () => { state.leadId = t.id; renderRunner(); },
      }, h("b", {}, t.label), h("br"), h("small", {}, `“${t.text}”`))),
      custom,
      runBtn,
    );
  }

  function log(text, detail, cls) {
    $("#runlog").append(h("li", { class: cls || "" }, h("div", {}, text, detail ? h("code", {}, typeof detail === "string" ? detail : JSON.stringify(detail, null, 2)) : null)));
    const box = $("#runlog");
    box.scrollTop = box.scrollHeight;
  }

  async function travel(from, to) {
    const e = graph.edges.find((x) => x.from === from && x.to === to);
    if (!e) return;
    const len = e.el.getTotalLength(), tok = graph.token;
    tok.setAttribute("visibility", "visible");
    const dur = reduceMotion ? 0 : 420, t0 = performance.now();
    await new Promise((res) => {
      const step = (now) => {
        const p = dur ? Math.min(1, (now - t0) / dur) : 1;
        const pt = e.el.getPointAtLength(p * len);
        tok.setAttribute("cx", pt.x); tok.setAttribute("cy", pt.y);
        const wrap = $(".canvas-wrap"); // keep the moving lead in view on wide workflows
        wrap.scrollLeft = Math.max(0, pt.x - wrap.clientWidth / 2);
        p < 1 ? requestAnimationFrame(step) : res();
      };
      requestAnimationFrame(step);
    });
    e.el.classList.add("done");
  }

  function mark(name, cls) {
    const g = graph.nodes.get(name);
    if (!g) return;
    g.el.classList.remove("active", "done");
    g.el.classList.add(cls);
  }

  async function visit(prev, name, text, detail, wait = 500) {
    if (prev) await travel(prev, name);
    mark(name, "active");
    await sleep(wait);
    log(text, detail);
    mark(name, "done");
    return name;
  }

  async function run() {
    if (state.running) return;
    state.running = true;
    drawWorkflow();
    try {
      if (state.wf.startsWith("01")) await runLeadFlow();
      else await runGeneric();
    } catch (err) {
      log("Run stopped: " + err.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, ""), null, "err");
    } finally {
      state.running = false;
      graph.token.setAttribute("visibility", "hidden");
      renderRunner();
    }
  }

  async function runLeadFlow() {
    const lead = D.testLeads.find((t) => t.id === state.leadId);
    const customText = state.mode === "live" ? $("#custom-msg")?.value.trim() : "";
    const text = customText || lead.text;
    const contact = { ...lead.contact };
    const event = {
      id: crypto.randomUUID(), event: "message.received", occurred_at: new Date().toISOString(),
      data: { conversation_id: "conv_demo", contact_id: "ct_demo", content_type: "text", text },
    };
    let p = await visit(null, "wacrm webhook", "WhatsApp message received from wacrm", event);
    p = await visit(p, "Verify signature", "HMAC signature checked, delivery is fresh (< 5 min)", "X-Wacrm-Signature: t=…,v1=… ✓");
    p = await visit(p, "Text message?", "It is a text message, so continue");
    p = await visit(p, "Get contact", "Loaded the contact from the CRM", { name: contact.name, phone: contact.phone, tags: contact.tags });
    p = await visit(p, "Collect context", "Prepared name, tags and message for the AI");

    let ai, meta;
    await travel(p, "Claude · qualify lead");
    mark("Claude · qualify lead", "active");
    if (state.mode === "live") {
      log("Asking Claude (claude-haiku-5-5)…");
      const r = await window.svlynna.qualify({ name: contact.name, company: contact.company, tags: contact.tags, text });
      ai = r.ai; meta = `live · ${r.model} · ${r.usage.input_tokens} in / ${r.usage.output_tokens} out tokens`;
    } else {
      await sleep(900);
      ai = lead.ai; meta = "demo mode · sample answer";
    }
    mark("Claude · qualify lead", "done");
    log(`Claude scored this a ${ai.lead_score} lead (${meta})`, ai);
    p = "Claude · qualify lead";

    p = await visit(p, "Parse AI result", "Checked the structured output");
    const tags = ["lead-" + ai.lead_score, "intent-" + ai.intent];
    p = await visit(p, "Tag contact in wacrm", "Added tags to the contact", `POST /api/v1/contacts  tags: ${tags.join(", ")}`);
    const escalate = ai.needs_human || ai.lead_score === "hot";
    p = await visit(p, "Needs a human?", escalate ? "Yes: hot lead or sensitive message, so route to the team" : "No: safe to answer automatically");

    const skipped = escalate ? ["Send instant reply"] : ["Alert sales on Slack", "Log lead to Google Sheet"];
    skipped.forEach((n) => graph.nodes.get(n)?.el.classList.add("skipped"));
    if (escalate) {
      p = await visit(p, "Alert sales on Slack", "Posted to #sales-leads", `🔥 ${ai.lead_score.toUpperCase()} lead: ${contact.name}\n${ai.summary}`);
      await visit(p, "Log lead to Google Sheet", "Appended a row to the Leads sheet", { name: contact.name, score: ai.lead_score, intent: ai.intent });
    } else {
      await visit(p, "Send instant reply", "Replied on WhatsApp in the customer's language", ai.suggested_reply);
    }

    // Reflect the run in the rest of the app.
    const cid = "c" + Date.now();
    D.contacts.push({ id: cid, ...contact, tags: [...new Set([...contact.tags, ...tags])] });
    const msgs = [{ dir: "in", text, time: "now" }];
    if (!escalate) msgs.push({ dir: "out", text: ai.suggested_reply, time: "now", by: "AI" });
    D.conversations.unshift({ id: "v" + Date.now(), contactId: cid, status: "open", unread: escalate ? 1 : 0, time: "now", messages: msgs, ai });
    state.convId = D.conversations[0].id;
    if (ai.lead_score !== "cold") {
      D.pipeline[0].deals.unshift({ id: "d" + Date.now(), title: ai.intent === "booking" ? "Booking request" : "New enquiry", contactId: cid, value: ai.lead_score === "hot" ? 350 : 120, fresh: true });
    }
    D.activity.unshift({ time: "now", text: `${contact.name} scored ${ai.lead_score} by AI. ${escalate ? "Team alerted." : "Answered automatically."}` });
    D.scoreMix[ai.lead_score]++;
    D.kpis.newLeads++;
    updateBadge();
    log("Done. The lead is now in the Inbox" + (ai.lead_score !== "cold" ? " and the Pipeline." : "."));
    toast("Lead added to the Inbox");
  }

  // Simple sample narration for workflows 02–04, keyed by node name.
  const NARRATION = {
    "Form webhook": ["Website form submitted", { name: "Ana Ribeiro", phone: "912 345 678", interest: "Cleaning" }],
    "Normalize lead": ["Phone normalized to E.164", "+351912345678"],
    "Valid phone?": ["Phone is valid"],
    "Create contact": ["Contact created in wacrm", "tags: web-form, interest-cleaning"],
    "Send welcome template": ["WhatsApp template welcome_lead sent", "“Hi Ana! Thanks for your enquiry…”"],
    "Respond OK": ["Website shows: Thanks! We just sent you a WhatsApp message."],
    "Weekdays 10:00": ["Schedule fired: Monday 10:00"],
    "List pending conversations": ["Fetched 14 pending conversations"],
    "Split conversations": ["One item per conversation"],
    "Pick due follow-ups": ["3 are 24–72 h quiet and not yet followed up", ["Daniel Okafor", "Priya Nair", "Ana Ribeiro"]],
    "Send follow-up template": ["Template follow_up_gentle sent to 3 contacts"],
    "Tag followed-up": ["Tagged followed-up so nobody is chased twice"],
    "Every day 08:00": ["Schedule fired: 08:00"],
    "New contacts": ["Loaded contacts created in the last 24 h"],
    "Open conversations": ["Loaded open conversations"],
    "Merge": ["Combined both lists"],
    "Compute KPIs": ["Numbers computed in code (not by the AI)", { new_contacts_24h: 7, from_click_to_whatsapp_ads: 3, open_conversations: 11, unassigned_open: 2 }],
    "Claude · write digest": ["Claude wrote the briefing (demo sample)", { headline: "7 new leads, 3 from ads; 2 chats unassigned", actions_today: ["Assign the 2 open chats", "Call Daniel about the corporate plan", "Boost the whitening ad"] }],
    "Parse digest": ["Checked the structured output"],
    "Build email": ["Built the HTML email"],
    "Email manager": ["Emailed manager@example.com"],
  };

  async function runGeneric() {
    const wf = WF[state.wf];
    const targets = new Set(Object.values(wf.connections).flatMap((c) => c.main.flat().map((l) => l.node)));
    const starts = [...graph.nodes.keys()].filter((n) => !targets.has(n));
    const seen = new Set();
    const queue = starts.map((s) => [null, s]);
    while (queue.length) {
      const [prev, name] = queue.shift();
      if (seen.has(name)) { if (prev) await travel(prev, name); continue; }
      seen.add(name);
      const [text, detail] = NARRATION[name] || [name + " ran"];
      await visit(prev, name, text, detail, 450);
      const outs = wf.connections[name]?.main || [];
      (outs[0] || []).forEach((l) => queue.push([name, l.node])); // follow the happy path
      outs.slice(1).flat().forEach((l) => graph.nodes.get(l.node)?.el.classList.add("skipped"));
    }
    log("Done. Sample run finished.");
  }

  // ------------------------------------------------------------- settings
  async function renderSettings() {
    const st = await window.svlynna.keyStatus();
    $("#key-status").textContent = st.hasKey ? "A key is saved." : st.canEncrypt ? "No key saved." : "Secure key storage is unavailable on this computer.";
    document.querySelectorAll('input[name="mode"]').forEach((r) => (r.checked = r.value === state.mode));
  }
  document.querySelectorAll('input[name="mode"]').forEach((r) => r.addEventListener("change", async () => {
    if (r.value === "live" && !(await window.svlynna.keyStatus()).hasKey) {
      $("#key-status").textContent = "Save an API key first, then switch to Live.";
      document.querySelector('input[value="demo"]').checked = true;
      return;
    }
    setMode(r.value);
  }));
  function setMode(m) {
    state.mode = m;
    const pill = $("#mode-pill");
    pill.textContent = m === "live" ? "Live mode: Claude API" : "Demo mode: sample data";
    pill.classList.toggle("live", m === "live");
    toast(m === "live" ? "Live mode on. Test messages go to Claude." : "Demo mode on.");
  }
  $("#key-save").addEventListener("click", async () => {
    try {
      await window.svlynna.saveKey($("#key-input").value);
      $("#key-input").value = "";
      $("#key-status").textContent = "Key saved. You can switch to Live now.";
    } catch (e) { $("#key-status").textContent = e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, ""); }
  });
  $("#key-clear").addEventListener("click", async () => {
    await window.svlynna.clearKey();
    if (state.mode === "live") setMode("demo");
    renderSettings();
  });

  // ----------------------------------------------------------------- boot
  $("#mode-pill").textContent = "Demo mode: sample data";
  updateBadge();
  show("overview");
})();
