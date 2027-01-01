import { useMemo } from "react";
import { currency } from "../utils/format.js";

// Billed vs collected for the last 6 months, grouped by invoice issue month.
export default function BillingChart({ invoices, code = "INR" }) {
  const months = useMemo(() => {
    const now = new Date();
    const buckets = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      buckets.push({
        key: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`,
        label: d.toLocaleDateString("en-IN", { month: "short" }),
        billed: 0,
        collected: 0,
      });
    }
    for (const inv of invoices) {
      if (!inv.issueDate) continue;
      const b = buckets.find((m) => m.key === inv.issueDate.slice(0, 7));
      if (!b) continue;
      b.billed += inv.amount;
      if (inv.status === "paid") b.collected += inv.amount;
    }
    return buckets;
  }, [invoices]);

  const max = Math.max(1, ...months.map((m) => m.billed));

  return (
    <div>
      <div className="chart">
        {months.map((m) => (
          <div className="chart-col" key={m.key}>
            <div className="chart-bars">
              <div
                className="bar bar-billed"
                style={{ height: `${(m.billed / max) * 100}%` }}
                title={`Billed ${currency(m.billed, code)}`}
              />
              <div
                className="bar bar-collected"
                style={{ height: `${(m.collected / max) * 100}%` }}
                title={`Collected ${currency(m.collected, code)}`}
              />
            </div>
            <div className="chart-label">{m.label}</div>
          </div>
        ))}
      </div>
      <div className="legend">
        <span><i className="dot dot-billed" /> Billed</span>
        <span><i className="dot dot-collected" /> Collected</span>
      </div>
    </div>
  );
}
