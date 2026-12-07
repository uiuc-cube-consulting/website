# 02 · Pipeline / CRM

A pipeline board in the member portal at `/portal/pipeline`, built over the **same Google
Sheet the outreach bot already writes to**. It closes the loop between acquisition (the bot)
and delivery (the club): leadership gets one view of every prospect from cold lead to
testimonial, with funnel metrics, instead of the bot's work disappearing into a Sheet at the
hot-lead hand-off.

Started as the read path (phase 1). The inbound intake on-ramp from SPEC.md
phase 2 is now built; see "Inbound from the contact form" below.

```
02-pipeline-crm/
  README.md            ← you are here
  SPEC.md              scope, data model, stack decisions, task breakdown, metrics
  INTEGRATION.md       every file this touches outside the folder + how to remove it
  lib/
    pipeline.ts        PURE: stages, Lead type, metrics, access helper, demo data,
                       leadKey (safe to import from client components)
    inbound.ts         PURE: contact-form validation, card row/update, board email
    source.ts          SERVER-ONLY: Google Sheets reader (service-account → API-key → demo)
  components/
    PipelineBoard.tsx  client board: metrics + filters + Kanban (fetches /api/pipeline)
    PipelineMetrics.tsx funnel, reply/win rate, time-to-LOI, win-rate-by-source
    LeadCard.tsx       one lead card
  app/
    portal/pipeline/page.tsx   the members-only page (auth-gated)
    api/pipeline/route.ts      auth-gated feed (exec-board only, via session.user.role)
```

## Inbound from the contact form

`/contact` posts to `POST /api/contact` (public). Each submission:

- is validated (allowlisted fields, length caps, the `company_website` honeypot
  from the apply form; a honeypot hit gets a quiet 200 and nothing is saved);
- becomes a `pipeline_leads` card with `source = 'inbound'`, `stage =
  'prospect'`, the message in `notes`, and the optional answers (what they
  need, timeline) in `custom`. It's keyed with the same `leadKey` rule as the
  sheet sync, so someone who writes twice, or a lead outreach already
  reached, gets the message appended to their existing card. Stage, owner and
  source are left alone;
- is emailed to the board right away (`CONTACT_NOTIFY_EMAIL`, else the club
  address), with Reply-To set to the sender and a link to the board.

If Supabase isn't configured or the save fails, the email still goes and the
visitor sees success. Only when both fail do they get an error with the club
address. Inbound cards carry the violet "inbound" badge, appear in the source
filter, and count in win-rate-by-source. No new SQL is needed. Formspree is no
longer used: the route covers its job, and a second path would only split
where inquiries land.

## Run it

```bash
npm run dev
# sign in, then open http://localhost:3000/portal/pipeline
```

With no Sheet configured it shows **demo data**. To read the live Sheet, set
`PIPELINE_SHEET_ID` (+ `GOOGLE_SERVICE_ACCOUNT_JSON`, recommended for PII) in `.env.local`.
See INTEGRATION.md for the Sheet column contract and the bot-side changes that stamp stages.
