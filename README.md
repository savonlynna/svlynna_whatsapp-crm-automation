# AI-powered WhatsApp CRM with n8n automations

A self-hosted WhatsApp CRM that reads every incoming message, scores the lead
with AI, replies instantly to simple questions and passes hot leads and
complaints to a person: on Slack, in a Google Sheet, and in a shared inbox.

**Try it without installing anything:** download the Windows demo from
[Releases](../../releases/latest) and double-click it. It runs offline on sample
data and needs no account or API key.

![A test lead travelling through the n8n workflow](screenshots/2-automation-run.png)

## What a business gets

- **One shared WhatsApp inbox** for the whole team, with contacts, tags and a
  sales pipeline (from [wacrm](https://github.com/ArnasDon/wacrm)).
- **AI lead qualification**: every message is scored *hot / warm / cold*, tagged
  by intent (booking, pricing, support, complaint) and summarized in one line.
- **Instant replies in the customer's language** for simple questions. The AI
  never invents prices or dates, and it hands complaints, refunds and unclear
  cases to a person.
- **Website form → WhatsApp in seconds**: new web leads get a welcome
  message while they are still on the site.
- **Smart follow-ups**: quiet conversations get one polite nudge after 24–72 h,
  never twice.
- **Morning digest**: the manager gets an email with yesterday's numbers and
  three things to do today.

## How it works

```
WhatsApp ──► wacrm (inbox, contacts, pipeline)
                 │ signed webhook
                 ▼
               n8n ──► Claude (score + reply as structured JSON)
                 │
     ┌───────────┼──────────────┬──────────────┐
     ▼           ▼              ▼              ▼
 tag contact  instant reply  Slack alert   Google Sheet
```

| Part | Tech |
|---|---|
| CRM | Next.js 16, Supabase (Postgres + Auth), WhatsApp Cloud API |
| Automations | n8n: 4 workflows in [`n8n-workflows/`](n8n-workflows/) |
| AI | Claude API (`claude-haiku-5-5`) with structured outputs |
| Desktop demo | Electron, vanilla JS: [`desktop-demo/`](desktop-demo/) |

Security details that matter in production:
- Webhooks are verified with HMAC-SHA256 and rejected if older than 5 minutes.
- API keys are scoped to the minimum permissions.
- In the demo app, the Claude key is encrypted with the OS keychain and never
  reaches the UI layer.

## Screens

| | |
|---|---|
| ![Overview](screenshots/1-overview.png) | ![Inbox with AI qualification](screenshots/3-inbox-ai.png) |
| ![Pipeline](screenshots/4-pipeline.png) | ![Daily digest workflow](screenshots/5-daily-digest-workflow-running.png) |

## Run it

**Desktop demo (Windows)**: download `svlynna-WhatsApp-CRM-Demo-1.0.0.exe` from
Releases. The exe is not code-signed, so Windows SmartScreen may ask you to
confirm: choose *More info → Run anyway*. Under *Settings* you can switch to
live mode with your own Anthropic API key so test messages go to Claude for real.

Run the demo from source:

```bash
cd desktop-demo
npm install
npx install-electron     # only if npm skipped Electron's download
npm start
```

**Full CRM**: follow the original setup guide in
[docs/upstream-README.md](docs/upstream-README.md) (Supabase project, Meta app,
`npm run dev`), then follow [n8n-workflows/README.md](n8n-workflows/README.md)
to connect the automations.

## Tests

```bash
node n8n-workflows/_src/test-code-nodes.mjs   # 11 tests for the workflow logic
npm test                                       # the CRM's own test suite (vitest)
```

## Credits and licence

The CRM itself is [**wacrm**](https://github.com/ArnasDon/wacrm) by Arnas
Donauskas, MIT licence. This project adds the n8n automation pack, the Claude
lead-qualification design, and the desktop demo. Both are MIT; see
[LICENSE](LICENSE).

---

Built by **svlynna**, freelance AI automation and software developer.
Need something like this for your business? [Hire me on Upwork](https://www.upwork.com/freelancers/svlynna).
