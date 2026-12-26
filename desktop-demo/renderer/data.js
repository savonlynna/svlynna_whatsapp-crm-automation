// Sample data for demo mode. A fictional business: "Lumen Dental Studio",
// a two-chair clinic that takes bookings and price questions on WhatsApp.

window.DEMO = {
  business: "Lumen Dental Studio",

  kpis: {
    newLeads: 38,
    avgFirstReply: "1m 52s",
    autoHandled: 0.64,
    pipelineValue: 18450,
  },

  // Leads by AI score over the last 7 days (for the overview bar).
  scoreMix: { hot: 9, warm: 17, cold: 12 },

  contacts: [
    { id: "c1", name: "Maya Lindqvist", phone: "+46 70 123 4567", company: null, tags: ["lead-hot", "intent-booking"] },
    { id: "c2", name: "Daniel Okafor", phone: "+44 7700 900123", company: "Okafor Logistics", tags: ["lead-warm", "intent-pricing"] },
    { id: "c3", name: "Ana Ribeiro", phone: "+351 912 345 678", company: null, tags: ["lead-warm", "web-form"] },
    { id: "c4", name: "Tomás Herrera", phone: "+34 612 345 678", company: null, tags: ["intent-complaint"] },
    { id: "c5", name: "Priya Nair", phone: "+91 98765 43210", company: "Nair & Co", tags: ["lead-cold"] },
  ],

  conversations: [
    {
      id: "v1", contactId: "c1", status: "open", unread: 2, time: "09:41",
      messages: [
        { dir: "in", text: "Hi! Do you have any slot for teeth whitening this Saturday?", time: "09:40" },
        { dir: "in", text: "Morning would be best 🙏", time: "09:41" },
      ],
      ai: {
        intent: "booking", lead_score: "hot", language: "English", needs_human: true,
        summary: "Wants teeth whitening this Saturday morning; ready to book.",
        suggested_reply: "Hi Maya! Let me check Saturday morning for you — a teammate will confirm the exact time in a few minutes.",
      },
    },
    {
      id: "v2", contactId: "c2", status: "pending", unread: 0, time: "Yesterday",
      messages: [
        { dir: "in", text: "Do you offer company dental plans? We have 40 staff.", time: "16:02" },
        { dir: "out", text: "Hi Daniel, yes we do! I'll send our corporate plan overview shortly.", time: "16:03", by: "AI" },
        { dir: "out", text: "Here's the overview (PDF). Happy to set up a call.", time: "16:20", by: "Sara" },
      ],
      ai: {
        intent: "pricing", lead_score: "warm", language: "English", needs_human: false,
        summary: "Asking about a corporate plan for 40 employees.",
        suggested_reply: "Hi Daniel, just checking whether the corporate plan overview was helpful — would a 15-minute call this week work?",
      },
    },
    {
      id: "v3", contactId: "c4", status: "open", unread: 1, time: "08:15",
      messages: [
        { dir: "in", text: "My crown fell off two days after the appointment. Not happy.", time: "08:15" },
      ],
      ai: {
        intent: "complaint", lead_score: "cold", language: "English", needs_human: true,
        summary: "Crown detached two days after treatment; customer is upset.",
        suggested_reply: "I'm sorry to hear that, Tomás. I've flagged this to our clinic lead, who will call you this morning to arrange a fix.",
      },
    },
    {
      id: "v4", contactId: "c3", status: "open", unread: 0, time: "Mon",
      messages: [
        { dir: "out", text: "Hi Ana! Thanks for your enquiry on our website. How can we help?", time: "11:00", by: "Template" },
        { dir: "in", text: "Olá! Quanto custa uma limpeza?", time: "11:07" },
      ],
      ai: {
        intent: "pricing", lead_score: "warm", language: "Portuguese", needs_human: false,
        summary: "Asking the price of a dental cleaning (in Portuguese).",
        suggested_reply: "Olá Ana! Uma colega vai confirmar o preço da limpeza em breve. Prefere marcar para esta semana?",
      },
    },
  ],

  pipeline: [
    { stage: "New", deals: [
      { id: "d1", title: "Teeth whitening", contactId: "c1", value: 450 },
      { id: "d2", title: "Cleaning", contactId: "c3", value: 90 },
    ] },
    { stage: "Qualified", deals: [
      { id: "d3", title: "Corporate plan · 40 staff", contactId: "c2", value: 14400 },
    ] },
    { stage: "Proposal sent", deals: [
      { id: "d4", title: "Invisalign consult", contactId: "c5", value: 3200 },
    ] },
    { stage: "Won", deals: [
      { id: "d5", title: "Check-up + X-ray", contactId: "c4", value: 310 },
    ] },
  ],

  activity: [
    { time: "09:41", text: "Maya Lindqvist scored hot by AI. Sales alerted on Slack." },
    { time: "09:12", text: "Smart follow-up sent to 3 quiet conversations." },
    { time: "08:15", text: "Complaint from Tomás Herrera handed to a person." },
    { time: "08:00", text: "Daily sales digest emailed to the manager." },
    { time: "Mon", text: "Ana Ribeiro joined from the website form. Welcome template sent." },
  ],

  // Test leads for the automation run. `ai` is the recorded Claude output
  // used in demo mode: hand-written sample output in the exact shape Claude
  // returns for the same prompt. Switch to live mode to get real responses.
  testLeads: [
    {
      id: "t1", label: "Ready to book",
      contact: { name: "Jonas Berg", phone: "+46 73 555 0101", company: null, tags: [] },
      text: "Hej! Can I book a check-up for next Tuesday afternoon? Need it before my trip.",
      ai: {
        intent: "booking", lead_score: "hot", language: "English", needs_human: true,
        summary: "Wants a check-up next Tuesday afternoon before travelling.",
        suggested_reply: "Hi Jonas! Happy to help — a teammate will confirm a Tuesday afternoon slot for you shortly.",
      },
    },
    {
      id: "t2", label: "Price question",
      contact: { name: "Lucía Gómez", phone: "+34 655 010 202", company: null, tags: ["web-form"] },
      text: "Hola, ¿cuánto cuesta un blanqueamiento dental?",
      ai: {
        intent: "pricing", lead_score: "warm", language: "Spanish", needs_human: false,
        summary: "Asks the price of teeth whitening (in Spanish).",
        suggested_reply: "¡Hola Lucía! Un compañero te confirmará el precio del blanqueamiento en breve. ¿Te interesa reservar una cita?",
      },
    },
    {
      id: "t3", label: "Angry customer",
      contact: { name: "Mark Ellis", phone: "+44 7700 900456", company: null, tags: [] },
      text: "I was charged twice for my last visit. I want a refund today.",
      ai: {
        intent: "complaint", lead_score: "cold", language: "English", needs_human: true,
        summary: "Reports a double charge and requests a refund today.",
        suggested_reply: "I'm sorry about the double charge, Mark. I've passed this to our billing lead, who will contact you today.",
      },
    },
  ],
};
