// svlynna WhatsApp CRM Automation — desktop demo (Electron main process)
//
// Demo mode (default): everything runs offline on sample data.
// Live mode: the user pastes their own Anthropic API key in Settings; it is
// encrypted with the OS keychain (safeStorage) and only ever used here, in
// the main process — the renderer never sees the key.

const { app, BrowserWindow, ipcMain, safeStorage, shell } = require("electron");
const path = require("node:path");
const fs = require("node:fs");
const Anthropic = require("@anthropic-ai/sdk");

const MODEL = "claude-haiku-5-5";
const KEY_FILE = () => path.join(app.getPath("userData"), "anthropic-key.bin");

// Same schema and instructions as n8n workflow 01, so the demo behaves like
// the production automation.
const QUALIFY_SCHEMA = {
  type: "object",
  properties: {
    intent: { type: "string", enum: ["pricing", "booking", "support", "complaint", "spam", "other"] },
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

function readKey() {
  try {
    const buf = fs.readFileSync(KEY_FILE());
    return safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(buf) : null;
  } catch {
    return null;
  }
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 1040,
    minHeight: 680,
    backgroundColor: "#EEF1EC",
    title: "svlynna · WhatsApp CRM Automation (demo)",
    icon: path.join(__dirname, "renderer", "assets", "icon.png"),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  });
  win.loadFile(path.join(__dirname, "renderer", "index.html"));

  // External links open in the user's browser, never inside the app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("https://")) shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (e) => e.preventDefault());

  // SVLYNNA_SCREENSHOTS=<dir> captures every screen (used for README and
  // Upwork catalog images), then quits. Not used in normal runs.
  const shotDir = process.env.SVLYNNA_SCREENSHOTS;
  if (shotDir) win.webContents.once("did-finish-load", () => captureAll(win, shotDir));
}

async function captureAll(win, dir) {
  fs.mkdirSync(dir, { recursive: true });
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const js = (code) => win.webContents.executeJavaScript(code);
  const shot = async (name) => {
    await wait(400);
    fs.writeFileSync(path.join(dir, name + ".png"), (await win.webContents.capturePage()).toPNG());
  };
  const untilIdle = async () => {
    await wait(300);
    while (await js(`!!document.querySelector('#runner-controls .btn:disabled')`)) await wait(250);
  };
  const nav = (v) => js(`document.querySelector('.nav[data-view="${v}"]').click()`);
  await wait(800);
  await shot("1-overview");
  await nav("automations");
  await js(`document.querySelector('.btn.lead').click()`);
  await js(`[...document.querySelectorAll('#runner-controls .btn')].pop().click()`);
  await untilIdle();
  await shot("2-automation-run");
  await nav("inbox");
  await shot("3-inbox-ai");
  await nav("pipeline");
  await shot("4-pipeline");
  await nav("automations");
  await js(`const s=document.querySelector('#wf-select'); s.value=s.options[3].value; s.dispatchEvent(new Event('change'))`);
  await js(`[...document.querySelectorAll('#runner-controls .btn')].pop().click()`);
  await wait(3000);
  await shot("5-daily-digest-workflow-running");
  await untilIdle();
  await nav("settings");
  await shot("6-settings");
  app.quit();
}

ipcMain.handle("key:status", () => ({ hasKey: !!readKey(), canEncrypt: safeStorage.isEncryptionAvailable() }));

ipcMain.handle("key:save", (_e, key) => {
  if (typeof key !== "string" || !key.trim()) throw new Error("Paste an API key first.");
  if (!safeStorage.isEncryptionAvailable()) throw new Error("This computer has no secure key storage, so live mode is unavailable.");
  fs.writeFileSync(KEY_FILE(), safeStorage.encryptString(key.trim()));
  return true;
});

ipcMain.handle("key:clear", () => {
  fs.rmSync(KEY_FILE(), { force: true });
  return true;
});

ipcMain.handle("ai:qualify", async (_e, { name, company, tags, text }) => {
  const apiKey = readKey();
  if (!apiKey) throw new Error("No API key saved. Add one in Settings or switch back to demo mode.");
  const client = new Anthropic({ apiKey, timeout: 60_000 });

  const user =
    `Customer: ${name || "unknown"}${company ? ` (${company})` : ""}\n` +
    `Existing tags: ${(tags || []).join(", ") || "none"}\n` +
    `Message: ${text}`;

  try {
    const res = await client.messages.create({
      model: MODEL,
      max_tokens: 1024,
      output_config: { effort: "low", format: { type: "json_schema", schema: QUALIFY_SCHEMA } },
      system: QUALIFY_SYSTEM,
      messages: [{ role: "user", content: user }],
    });
    if (res.stop_reason === "refusal") throw new Error("Claude declined to qualify this message.");
    const block = res.content.find((b) => b.type === "text");
    if (!block) throw new Error("Claude returned no text.");
    return { ai: JSON.parse(block.text), usage: res.usage, model: res.model };
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) throw new Error("The saved API key was rejected. Check it in Settings.");
    if (err instanceof Anthropic.RateLimitError) throw new Error("Rate limited by the Claude API. Try again in a minute.");
    if (err instanceof Anthropic.APIConnectionError) throw new Error("Could not reach the Claude API. Check your internet connection.");
    if (err instanceof Anthropic.APIError) throw new Error(`Claude API error ${err.status}: ${err.message}`);
    throw err;
  }
});

app.whenReady().then(createWindow);
app.on("window-all-closed", () => app.quit());
