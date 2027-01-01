import { useMemo, useState } from "react";
import { useInvoices, effectiveStatus } from "../context/InvoiceContext.jsx";
import StatusBadge from "../components/StatusBadge.jsx";
import LoadState from "../components/LoadState.jsx";
import { currency, shortDate, todayISO, daysBetween } from "../utils/format.js";

const FILTERS = [
  { id: "all", label: "All unpaid" },
  { id: "pending", label: "Pending" },
  { id: "overdue", label: "Overdue" },
];

const SORTS = {
  due: (a, b) => (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999"),
  amount: (a, b) => b.amount - a.amount,
  client: (a, b) => a.client.localeCompare(b.client),
};

export default function PendingInvoices() {
  const { invoices, loading, error, reload, syncOne } = useInvoices();
  const [filter, setFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("due");
  const [syncing, setSyncing] = useState(null); // id of the row being synced
  const [syncError, setSyncError] = useState(null);

  const unpaid = useMemo(
    () => invoices.filter((i) => effectiveStatus(i) !== "paid"),
    [invoices]
  );

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return unpaid
      .filter((i) => filter === "all" || effectiveStatus(i) === filter)
      .filter(
        (i) =>
          !q ||
          i.client.toLowerCase().includes(q) ||
          String(i.number).toLowerCase().includes(q)
      )
      .sort(SORTS[sort]);
  }, [unpaid, filter, query, sort]);

  const code = rows[0]?.currency ?? "INR";
  const total = rows.reduce((sum, i) => sum + i.amount, 0);
  const counts = {
    all: unpaid.length,
    pending: unpaid.filter((i) => effectiveStatus(i) === "pending").length,
    overdue: unpaid.filter((i) => effectiveStatus(i) === "overdue").length,
  };

  async function handleSync(id) {
    setSyncing(id);
    setSyncError(null);
    try {
      await syncOne(id);
    } catch (err) {
      setSyncError(err.message || "Sync failed");
    } finally {
      setSyncing(null);
    }
  }

  return (
    <>
      <header className="page-header">
        <div>
          <h1>Invoices Pending</h1>
          <p className="muted">Everything that still needs to be paid.</p>
        </div>
        <button className="btn" onClick={reload} disabled={loading}>
          {loading ? "Refreshing..." : "Refresh"}
        </button>
      </header>

      <LoadState loading={loading} error={error} onRetry={reload} hasData={invoices.length > 0} />

      {syncError && <div className="alert alert-error">{syncError}</div>}

      {(invoices.length > 0 || (!loading && !error)) && (
        <div className="card">
          <div className="toolbar">
            <div className="chips">
              {FILTERS.map((f) => (
                <button
                  key={f.id}
                  className={`chip ${filter === f.id ? "chip-active" : ""}`}
                  onClick={() => setFilter(f.id)}
                >
                  {f.label} <span className="chip-count">{counts[f.id]}</span>
                </button>
              ))}
            </div>
            <div className="controls">
              <input
                type="search"
                placeholder="Search client or invoice no."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              <select value={sort} onChange={(e) => setSort(e.target.value)}>
                <option value="due">Sort: Due date</option>
                <option value="amount">Sort: Amount</option>
                <option value="client">Sort: Client</option>
              </select>
            </div>
          </div>

          {rows.length === 0 ? (
            <div className="empty">
              {unpaid.length === 0
                ? "No pending invoices. Everything is paid."
                : "No invoices match your filters."}
            </div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Invoice</th>
                    <th>Client</th>
                    <th>Issued</th>
                    <th>Due</th>
                    <th>Status</th>
                    <th className="num">Amount</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((inv) => {
                    const status = effectiveStatus(inv);
                    let note = "";
                    if (inv.dueDate) {
                      const diff = daysBetween(todayISO(), inv.dueDate);
                      note =
                        status === "overdue"
                          ? `${Math.abs(diff)}d late`
                          : diff === 0
                          ? "due today"
                          : `in ${diff}d`;
                    }
                    return (
                      <tr key={inv.id}>
                        <td className="strong">{inv.number}</td>
                        <td>{inv.client}</td>
                        <td>{shortDate(inv.issueDate)}</td>
                        <td>
                          {shortDate(inv.dueDate)}
                          {note && <div className="muted small">{note}</div>}
                        </td>
                        <td><StatusBadge status={status} /></td>
                        <td className="num strong">{currency(inv.amount, inv.currency)}</td>
                        <td className="right">
                          <button
                            className="btn"
                            onClick={() => handleSync(inv.id)}
                            disabled={syncing === inv.id}
                            title="Re-fetch this invoice from Stripe"
                          >
                            {syncing === inv.id ? "Syncing..." : "Sync"}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          <div className="table-foot">
            <span className="muted">{rows.length} invoice{rows.length === 1 ? "" : "s"} shown</span>
            <span className="strong">Total: {currency(total, code)}</span>
          </div>
        </div>
      )}
    </>
  );
}
