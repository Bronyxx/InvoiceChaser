import {
  createContext,
  useContext,
  useMemo,
  useState,
  useCallback,
  useEffect,
} from "react";
import { seedInvoices } from "../data/invoices.js";
import { fetchInvoices, fetchInvoice, syncInvoice } from "../api/invoices.js";
import { todayISO } from "../utils/format.js";

const USE_MOCK = import.meta.env.VITE_USE_MOCK === "true";

const InvoiceContext = createContext(null);

// paid -> "paid"; unpaid and past due -> "overdue"; otherwise "pending".
// Invoices without a due date (Stripe auto-charge) are never overdue.
export function effectiveStatus(invoice) {
  if (invoice.status === "paid") return "paid";
  return invoice.dueDate && invoice.dueDate < todayISO() ? "overdue" : "pending";
}

export function InvoiceProvider({ children }) {
  const [invoices, setInvoices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setInvoices(USE_MOCK ? seedInvoices : await fetchInvoices());
    } catch (err) {
      setError(err.message || "Could not load invoices");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Ask the backend to re-sync one invoice from Stripe, then refresh it here.
  const syncOne = useCallback(async (id) => {
    if (USE_MOCK) {
      setInvoices((list) =>
        list.map((inv) => (inv.id === id ? { ...inv, status: "paid" } : inv))
      );
      return;
    }
    await syncInvoice(id);
    const fresh = await fetchInvoice(id);
    setInvoices((list) => list.map((inv) => (inv.id === fresh.id ? fresh : inv)));
  }, []);

  const value = useMemo(
    () => ({ invoices, loading, error, reload: load, syncOne }),
    [invoices, loading, error, load, syncOne]
  );

  return (
    <InvoiceContext.Provider value={value}>{children}</InvoiceContext.Provider>
  );
}

export function useInvoices() {
  const ctx = useContext(InvoiceContext);
  if (!ctx) throw new Error("useInvoices must be used inside InvoiceProvider");
  return ctx;
}
