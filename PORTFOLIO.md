# Portfolio: AI WhatsApp CRM with n8n automations

A portfolio build by svlynna. It is a working demo, not client work: the
contacts and conversations in the demo are sample data.

## Upwork portfolio entry (ready to paste)

**Project title**
AI WhatsApp CRM: lead scoring, instant replies and n8n automations

**Your role**
Solo developer: automation design, AI integration, desktop demo

**Project description**
I turned an open-source WhatsApp CRM (a shared inbox, contacts and sales pipeline) into an AI sales assistant. Every incoming message is scored hot, warm or cold, tagged by intent and summarised. Simple questions get an instant reply in the customer's language, and hot leads and complaints go to a person on Slack and in a Google Sheet. Four n8n workflows add web-form follow-up, nudges and a morning digest. A portfolio demo for Windows runs offline on sample data.

**Skills**
n8n · CRM Automation · Chatbot Development · AI Automation · Business Process Automation

**Media to upload, in this order**

| # | File | Caption |
|---|---|---|
| 1 | `screenshots/2-automation-run.png` | A test lead travelling through the n8n workflow |
| 2 | `screenshots/3-inbox-ai.png` | Shared inbox with the AI's score, intent and summary |
| 3 | `screenshots/1-overview.png` | The overview dashboard |
| 4 | `screenshots/4-pipeline.png` | Sales pipeline |
| 5 | `screenshots/5-daily-digest-workflow-running.png` | The morning digest workflow running |

**Links**
- Code: https://github.com/savonlynna/svlynna_whatsapp-crm-automation
- Windows demo: https://github.com/savonlynna/svlynna_whatsapp-crm-automation/releases/latest

## Case study

### The problem

Small businesses that sell on WhatsApp lose leads in a busy shared phone.
Nobody knows which chats are hot, simple questions wait hours for an answer,
and complaints get buried under price enquiries.

### What I built

I started from [wacrm](https://github.com/ArnasDon/wacrm), an open-source
WhatsApp CRM with a shared inbox, contacts and a pipeline. I added an AI and
automation layer on top:

- **Lead qualification.** Claude scores every message hot, warm or cold, tags
  the intent (booking, pricing, support or complaint) and writes a one-line
  summary on the contact.
- **Instant replies** to simple questions, in the customer's language. The AI is
  told never to quote prices or dates; it hands complaints, refunds and unclear
  cases to a person.
- **Four n8n workflows:**
  1. the message router: score, reply, tag, alert on Slack, log to a sheet
  2. website form to a WhatsApp welcome message within seconds
  3. one polite follow-up after 24–72 hours of silence, never two
  4. a morning digest email for the manager, with three things to do today
- **A Windows desktop demo** with:
  - a dashboard
  - the AI inbox
  - a kanban pipeline
  - an animated view of a lead moving through the n8n flow

### How it works

```
WhatsApp → wacrm (inbox, contacts, pipeline)
             │ signed webhook
             ▼
            n8n → Claude (score + reply as structured JSON)
             │
   tag contact · instant reply · Slack alert · Google Sheet row
```

Claude answers in a fixed JSON schema (structured outputs), so n8n never has
to parse free text. The routing decisions are made in code, not by the model.

### Built to be trusted

- Every message the CRM sends to n8n carries a signature (HMAC-SHA256),
  and n8n rejects requests that are
  more than 5 minutes old, so a captured request can't be replayed.
- API keys are scoped to the minimum permissions.
- In the demo app, the Claude key is encrypted with Windows' secure storage
  and never reaches the window.

### What's real and what's sample

- **Sample:** the contacts, conversations and numbers in the demo.
- **Real:**
  - the workflows, the classification schema and the code
  - live mode in the desktop app, which sends test messages to Claude with
    your own key

### What I verified

- 11 automated tests run the n8n workflows' code against sample messages.
- The packaged Windows app was run end to end; its screenshots come from
  that build.
- Not yet run: the CRM on a real WhatsApp number (that needs a Meta
  WhatsApp Business account), live Slack and Sheets accounts, and live
  Claude replies.

### Tech stack

- **CRM:** Next.js, Supabase (Postgres and Auth), WhatsApp Cloud API
- **Automation:** n8n
- **AI:** the Claude API (`claude-haiku-5-5`) with structured outputs
- **Desktop demo:** Electron and plain JavaScript

### Credits

The CRM is [wacrm](https://github.com/ArnasDon/wacrm) by Arnas Donauskas (MIT).
The automation pack, the AI design and the desktop demo are my additions, also
under MIT.

## For proposals

> I built an AI layer for a WhatsApp CRM. It scores every lead, answers simple
> questions instantly in the customer's language, and routes hot leads and
> complaints to Slack and a Google Sheet through n8n. Try the offline Windows demo, with no account or key needed:
> https://github.com/savonlynna/svlynna_whatsapp-crm-automation/releases/latest
> (code: https://github.com/savonlynna/svlynna_whatsapp-crm-automation). I'd
> set up the same flow on your WhatsApp number and tools.
