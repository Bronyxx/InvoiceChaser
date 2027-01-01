import { randomUUID } from "node:crypto";

export interface OutgoingEmail {
  to: string;
  from: string | null;
  subject: string;
  body: string;
}

// Dry run: logs the email instead of sending it. Swap this for SES, Postmark or Resend later.
export async function sendEmail(msg: OutgoingEmail): Promise<{ messageId: string; dryRun: boolean }> {
  console.log("---- DRY RUN EMAIL ----");
  console.log(`To:      ${msg.to}`);
  console.log(`From:    ${msg.from ?? "(no sender set)"}`);
  console.log(`Subject: ${msg.subject}`);
  console.log(`\n${msg.body}\n-----------------------`);
  return { messageId: `dryrun_${randomUUID()}`, dryRun: true };
}