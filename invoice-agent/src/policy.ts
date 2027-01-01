import { z } from "zod";
import { createHash } from "node:crypto";

const line = z
  .string()
  .trim()
  .min(1)
  .max(160)
  .regex(/^[^\p{C}\u2028\u2029]+$/u);
export const Invoice = z.object({
  org: line,
  id: line,
  ref: line,
  contact: line,
  email: z.email(),
  balance: z.string().regex(/^\d+(\.\d{1,6})?$/),
  currency: z.string().regex(/^[A-Z]{3}$/),
  due: z.iso.date(),
  reminded: z.iso.date().nullable(),
});
export type Bill = z.infer<typeof Invoice>;
export type Tone = "polite" | "firm" | "final";
const days = (today: string, date: string) =>
  (Date.parse(today) - Date.parse(date)) / 86400000;

export function decide(i: Bill, today: string) {
  z.iso.date().parse(today);
  if (!/[1-9]/.test(i.balance)) return "no balance";
  if (i.reminded && days(today, i.reminded) < 5) return "five-day cooldown";
  const age = days(today, i.due);
  if (age < 0) return "not due";
  const tone: Tone = age <= 7 ? "polite" : age <= 30 ? "firm" : "final";
  // "Due today" must expire tomorrow, even if the tone is still polite.
  const revision = createHash("sha256")
    .update(JSON.stringify([i, tone, age === 0]))
    .digest("hex");
  return { age, tone, revision };
}
export type Plan = Exclude<ReturnType<typeof decide>, string>;
