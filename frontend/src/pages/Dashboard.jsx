import { useMemo } from "react";
import { Link } from "react-router-dom";
import { useInvoices, effectiveStatus } from "../context/InvoiceContext.jsx";
import StatCard from "../components/StatCard.jsx";
import StatusBadge from "../components/StatusBadge.jsx";
import BillingChart from "../components/BillingChart.jsx";
import LoadState from "../components/LoadState.jsx";
import { currency, shortDate } from "../utils/format.js";

export default function Dashboard() {
  const { invoices, loading, error, reload } = useInvoices();

  // Totals assume a single currency, taken from the first invoice.
  const code = invoices[0]?.currency ?? "INR";

  const stats = useMemo(() => {
    let billed = 0, collected = 0, pending = 0, overdue = 0;
    let pendingCount = 0, overdueCount = 0;
    for (const inv of invoices) {
      billed += inv.amount;
      const s = effectiveStatus(inv);
      if (s === "paid") collected += inv.amount;
      else if (s === "overdue") { overdue += inv.amount; overdueCount++; }
      else { pending += inv.amount; pendingCount++; }
    }
    return { billed, collected, pending, overdue, pendingCount, overdueCount };
  }, [invoices]);

  const upcoming = useMemo(
    () =>
      invoices
        .filter((i) => effectiveStatus(i) !== "paid")
        .sort((a, b) => (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999"))
        .slice(0, 5),
    [invoices]
  );

  return (
    <>
      <header className="page-header">
        <div>
          <h1>Dashboard</h1>
          <p className="muted">A quick look at billing and collections.</p>
        </div>
      </header>

      <LoadState loading={loading} error={error} onRetry={reload} hasData={invoices.length > 0} />

      {invoices.length > 0 && (
        <>
          <section className="grid stats">
            <StatCard label="Total billed" value={currency(stats.billed, code)} hint={`${invoices.length} invoices`} />
            <StatCard label="Collected" value={currency(stats.collected, code)} tone="good" />
            <StatCard
              label="Pending"
              value={currency(stats.pending, code)}
              hint={`${stats.pendingCount} not yet due`}
              tone="warn"
            />
            <StatCard
              label="Overdue"
              value={currency(stats.overdue, code)}
              hint={`${stats.overdueCount} past due date`}
              tone="bad"
            />
          </section>

          <section className="grid two-col">
            <div className="card">
              <h2>Billed vs collected</h2>
              <BillingChart invoices={invoices} code={code} />
            </div>

            <div className="card">
              <div className="card-head">
                <h2>Next to collect</h2>
                <Link to="/invoices/pending" className="link">View all</Link>
              </div>
              {upcoming.length === 0 ? (
                <p className="muted">Everything is paid.</p>
              ) : (
                <ul className="list">
                  {upcoming.map((inv) => (
                    <li key={inv.id}>
                      <div>
                        <div className="strong">{inv.client}</div>
                        <div className="muted small">
                          {inv.number} · due {shortDate(inv.dueDate)}
                        </div>
                      </div>
                      <div className="right">
                        <div className="strong">{currency(inv.amount, inv.currency)}</div>
                        <StatusBadge status={effectiveStatus(inv)} />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        </>
      )}
    </>
  );
}
