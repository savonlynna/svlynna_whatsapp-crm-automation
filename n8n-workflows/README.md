# n8n automation pack for wacrm

Four importable [n8n](https://n8n.io) workflows that sit on top of the wacrm
[public API](../docs/public-api.md) and its signed outbound webhooks.

| File | Trigger | What it does |
|---|---|---|
| `01-whatsapp-lead-qualification.json` | wacrm webhook `message.received` | Verifies the HMAC signature, asks Claude to score the lead (hot / warm / cold), adds `lead-*` and `intent-*` tags to the contact, then either replies instantly or alerts sales on Slack and logs the lead to Google Sheets |
| `02-web-form-to-whatsapp.json` | Webhook from any website form | Normalizes the phone number to E.164, creates the contact with tags, sends the `welcome_lead` WhatsApp template, and returns a friendly JSON response to the form |
| `03-smart-follow-up.json` | Weekdays 10:00 | Finds `pending` conversations that have been quiet for 24–72 h, sends the `follow_up_gentle` template once, and tags the contact `followed-up` |
| `04-daily-ai-sales-digest.json` | Daily 08:00 | Pulls contacts and open conversations, computes KPIs in code, has Claude write a short manager briefing, and emails it |

The AI steps call the Claude Messages API (`claude-haiku-5-5`) with
**structured outputs**: Claude must return JSON that matches a schema, so
later nodes never have to parse free text. Numbers in the digest come from
code, not from the model.

## Setup

1. **Import**: in n8n, open *Workflows → Import from file* and pick each JSON file.
2. **Environment variables** (n8n server):

   ```bash
   WACRM_BASE_URL=https://crm.your-domain.com     # no trailing slash
   WACRM_WEBHOOK_SECRET=whsec_...                 # from POST /api/v1/webhooks
   DEFAULT_COUNTRY_CODE=+44                       # used by workflow 02
   NODE_FUNCTION_ALLOW_BUILTIN=crypto             # signature check in workflow 01
   N8N_BLOCK_ENV_ACCESS_IN_NODE=false             # n8n 2.x blocks $env by default
   ```

3. **Credentials** (*Credentials → New → Header Auth*):
   - `wacrm API key`: name `Authorization`, value `Bearer wacrm_live_...`.
     Create the key in wacrm under *Settings → API keys* with the scopes
     `contacts:read`, `contacts:write`, `conversations:read`, `messages:send`.
   - `Anthropic API key (x-api-key)`: name `x-api-key`, value: your Anthropic key.
   - Slack, Google Sheets and SMTP credentials for the alert, log and email nodes.
4. **Register the webhook in wacrm** (workflow 01). Use the n8n production URL of the *wacrm webhook* node:

   ```bash
   curl -X POST "$WACRM_BASE_URL/api/v1/webhooks" \
     -H "Authorization: Bearer wacrm_live_..." -H "Content-Type: application/json" \
     -d '{"url":"https://n8n.your-domain.com/webhook/wacrm-inbound","events":["message.received"]}'
   ```

   Copy the `secret` from the response into `WACRM_WEBHOOK_SECRET`. wacrm only shows it once.
5. **WhatsApp templates**: create and get Meta approval for `welcome_lead`
   (one body variable: the name) and `follow_up_gentle` (one body variable: the name).
6. Put your Google Sheet URL in *Log lead to Google Sheet* and your email addresses
   in *Email manager*. Then activate the workflows.

## Development

The JSON files are generated from readable source:

```bash
node n8n-workflows/_src/build-workflows.mjs     # regenerate the JSON
node n8n-workflows/_src/test-code-nodes.mjs     # test the Code-node logic
```

`test-code-nodes.mjs` runs the JavaScript from each Code node, taken from the
exported JSON, against stubbed n8n globals. It covers signature verification
(valid, tampered, wrong secret, replayed, missing), phone normalization,
follow-up selection and the KPI maths.

**Tested so far:** the 11 Code-node tests above pass, and all four files import
cleanly into n8n 2.50. They have not yet been run end to end against a live
wacrm instance with real WhatsApp traffic.
