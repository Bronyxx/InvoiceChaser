export type Tone = "polite" | "firm" | "final";

export interface ReminderContext {
  customerName: string;
  orgName: string;
  invoiceNumber: string | null;
  amount: string;      // already formatted, e.g. "$1,200.00"
  dueDate: string;     // e.g. "10 Nov 2026"
  daysOverdue: number;
  payUrl: string | null;
}

export function renderReminder(tone: Tone, c: ReminderContext): { subject: string; body: string } {
  const ref = c.invoiceNumber ? `invoice ${c.invoiceNumber}` : "your invoice";
  const link = c.payUrl ? `\nView and pay it here: ${c.payUrl}\n` : "";

  switch (tone) {
    case "polite":
      return {
        subject: `Reminder: ${ref} was due on ${c.dueDate}`,
        body:
          `Hi ${c.customerName},\n\nA friendly reminder that ${ref} for ${c.amount}, due on ${c.dueDate}, is still unpaid.\n${link}\n` +
          `If you have already paid, please ignore this note.\n\nThanks,\n${c.orgName}`,
      };
    case "firm":
      return {
        subject: `${ref} is now ${c.daysOverdue} days overdue`,
        body:
          `Hello ${c.customerName},\n\nWe have not received payment for ${ref} (${c.amount}), which was due on ${c.dueDate} and is now ${c.daysOverdue} days overdue.\n${link}\n` +
          `Please arrange payment as soon as possible, or reply to let us know if there is a problem.\n\nRegards,\n${c.orgName}`,
      };
    case "final":
      return {
        subject: `Final notice: ${ref} is ${c.daysOverdue} days overdue`,
        body:
          `Hello ${c.customerName},\n\nThis is a final notice for ${ref} (${c.amount}), due on ${c.dueDate} and now ${c.daysOverdue} days overdue.\n${link}\n` +
          `Please pay immediately, or contact us today so we can resolve this before taking further action.\n\nRegards,\n${c.orgName}`,
      };
  }
}