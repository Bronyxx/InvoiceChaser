# Invoice Chaser • PostgreSQL draft agent

Extract the ZIP into the InvoiceChaser project. The result should have
`InvoiceChaser/invoice-agent/package.json` beside the agent's own `src` and `sql` folders.
Keep the existing backend, Prisma schema and project-level .env as they are.
If you already copied the previous agent into your backend, this command runs only this new folder.
Keep any local edits. If the old copy causes backend build errors, move only the old agent files you added out of the backend source folder.

## First run in the VS Code terminal

Use Node 22 or 24 and start in the directory containing your app's package.json.
PostgreSQL must be running and your existing Prisma tables must already be present in the public schema.
The agent uses pg with your existing direct PostgreSQL DATABASE_URL from the parent .env.
Variables in your terminal take precedence, then invoice-agent/.env, then the parent .env.

```sh
cd invoice-agent
npm ci
npm run orgs
npm run preview
```

The agent automatically selects a single organization. For several organizations, copy the id from
`npm run orgs` and replace YOUR_ORG_ID in the following command.

```sh
npm run preview -- YOUR_ORG_ID
```

Use the same suffix with scan and review, or set CHASER_ORG_ID locally. An existing ORG_ID is also recognized.
Preview reads the live database and prints the recipient and email locally. Keep this terminal private.
No setup, email account or AI key is needed. The CLI never sends mail or adds Reminder jobs.

## Optional draft storage

After checking the preview and confirming the database, run these commands inside invoice-agent.

```sh
npm run setup
npm run scan
npm run review
```

Setup creates a separate chaser schema and chaser.drafts table if missing.
It requires appropriate create privileges. No migration of the Prisma models is required.
Scan saves one current proposal per organization and invoice and rechecks the source before saving.
Review only displays saved drafts whose invoice data and tone still match. Older rows can remain in
the table after payment, a new suppression or a hold. Use review to check eligibility. Treat draft
storage as customer data and restrict access accordingly.
The separate table keeps these proposals out of the app's pending mail queue.

## How eligibility works

- Read src/invoices.ts for the parameterized SQL joining Invoice, Customer and Organization. The database names match your supplied Prisma models. No map.sql or view is required.
- Read open invoices in pages of 100. Require a positive unpaid balance, a valid customer email, a due date, a matching organization and enabled reminders.
- Exclude paid or paused invoices, suppressed recipients, unhandled dispute and already_paid replies, existing pending jobs and sent jobs missing a send time.
- The balance is amountDue minus amountPaid in whole currency units. INR 500 minus INR 100 displays as INR 400. Other currencies are assumed to use the same whole-unit convention.
- Prisma timestamps are assumed to be UTC timestamp(3). Compare calendar dates in Organization.timezone. An invoice due today qualifies even before the due time.
- src/policy.ts sets polite for 0–7 days, firm for 8–30, final for 31 or more. A five-calendar-day cooldown uses the latest lastRemindedAt or sent reminder timestamp. Future invoices are skipped.
- src/agent.ts runs the LangGraph workflow. src/store.ts handles pagination, duplicate checks, saving and review. src/cli.ts loads the environment and connects to PostgreSQL.

## Optional OpenAI wording

By default the LangGraph agent uses local wording. To enable model-generated requests, set
CHASER_WRITER=openai and OPENAI_API_KEY in your local environment. OPENAI_MODEL is optional.
Run preview first. A model call may incur charges. The prompt uses the tone and generic request text.
Customer details and amounts are inserted locally. Invalid responses fall back to templates.
A switch of writer alone does not replace an existing matching draft.

## Troubleshooting

- If nothing appears, check the organization, database, status, due dates, pending jobs, pauses, suppressions and recent reminders. SQL exclusions are filtered before the terminal counts are calculated.
- A missing table during preview means the supplied Prisma schema and the selected database do not match. Check your connection and migration status. Setup only creates draft storage.
- An exit code of 2 means invalid customer or invoice data was skipped or scan used fallback wording. A connection or query failure exits with 1.
- Run `npm run build` for type checking and `npm test` for the isolated PGlite tests. The tests use fictional records only.
