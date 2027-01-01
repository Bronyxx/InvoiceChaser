import { HumanMessage } from "langchain";
import { Annotation, StateGraph, START, END } from "@langchain/langgraph";
//import { ChatOpenAI } from "@langchain/openai";
import { ChatGroq } from "@langchain/groq";
import { z } from "zod";
import { decide, type Tone, type Bill, type Plan } from "./policy.js";

const requests: Record<Tone, string> = {
  polite: "Could you please let us know when we can expect payment?",
  firm: "Please prioritize this outstanding balance and confirm the expected payment date.",
  final:
    "Please review this outstanding balance with your accounts team and confirm a payment plan or the right contact for resolution.",
};
export type Writer = (tone: Tone) => Promise<string>;
export function openAIWriter(): Writer {
  if (!process.env.OPENAI_API_KEY) throw Error("Missing OPENAI_API_KEY");
  const model = new ChatGroq({ model: "openai/gpt-oss-120b", timeout: 15000, maxRetries: 1 }).withStructuredOutput(z.object({ request: z.string() }), {
    name: "write_request",
  });
  return async (tone) => {
    // No customer fields, invoice facts or free-form customer text go to the model.
    const result = await model.invoke([
      new HumanMessage(
        "Write a single concise, respectful English payment request for an invoice reminder. Tone: " +
          tone +
          ". Paraphrase this intent: " +
          requests[tone] +
          " No greetings, signoffs, amounts, names, dates, penalties, threats, links, or new obligations.",
      ),
    ]);
    return result.request;
  };
}
export type Draft = Plan & {
  recipient: string;
  subject: string;
  body: string;
  writer: string;
};
const State = Annotation.Root({
  bill: Annotation<Bill>(),
  today: Annotation<string>(),
  existing: Annotation<string | null>(),
  plan: Annotation<Plan>(),
  skip: Annotation<string>(),
  draft: Annotation<Draft>(),
});
export function createAgent(write?: Writer) {
  return new StateGraph(State)
    .addNode("evaluate", ({ bill, today, existing }) => {
      const plan = decide(bill, today);
      if (typeof plan === "string") return { skip: plan };
      if (plan.revision === existing) return { skip: "already drafted" };
      return { plan };
    })
    .addNode("compose", async ({ bill: i, plan }) => {
      let request =
        plan.age === 0
          ? "Could you please confirm that everything is in place for payment today?"
          : requests[plan.tone];
      let writer = "template";
      if (write) {
        try {
          const text = (await write(plan.tone)).trim();
          if (
            !/^[A-Za-z ,’'?-]{20,239}[.?]$/.test(text) ||
            /legal|penalt|interest|fee|suspend|lawsuit|collection|deadline|court|attorney|immediately|tomorrow|bank|wire|discount|final notice/i.test(
              text,
            )
          )
            throw Error("Review policy");
          request = text;
          writer = "model";
        } catch {
          writer = "fallback";
        }
      }
      const timing = plan.age === 0 ? "is due today" : "was due on " + i.due;
      const subject =
        (plan.age === 0
          ? "Due today"
          : plan.age <= 7
            ? "Friendly reminder"
            : "Payment follow-up") +
        " | Invoice " +
        i.ref;
      const body = [
        "Hello " + i.contact + ",",
        "Invoice " +
          i.ref +
          " " +
          timing +
          ". Our records show an outstanding balance of " +
          i.currency +
          " " +
          i.balance +
          ".",
        request,
        "If you have already paid, thank you. Please share the payment reference so we can update our records.",
        "Kind regards,\nAccounts team",
      ].join("\n\n");
      return { draft: { ...plan, recipient: i.email, subject, body, writer } };
    })
    .addEdge(START, "evaluate")
    .addConditionalEdges("evaluate", (s) => (s.skip ? END : "compose"), [
      "compose",
      END,
    ])
    .addEdge("compose", END)
    .compile();
}
