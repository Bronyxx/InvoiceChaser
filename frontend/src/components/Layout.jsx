import { NavLink, Outlet } from "react-router-dom";
import { useInvoices, effectiveStatus } from "../context/InvoiceContext.jsx";
import { useState } from "react";

export default function Layout() {
  const { invoices } = useInvoices();
  const unpaidCount = invoices.filter((i) => effectiveStatus(i) !== "paid").length;
  const [width, setWidth] = useState(240);

const startDrag = (e) => {
  e.preventDefault();
  e.currentTarget.setPointerCapture(e.pointerId);
};

const drag = (e) => {
  if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
  setWidth(Math.min(420, Math.max(180, e.clientX)));
};

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark">IM</span>
          <span>Invoice Manager</span>
        </div>
        <nav className="nav">
          <NavLink to="/" end className="nav-link">
            Dashboard
          </NavLink>
          <NavLink to="/invoices/pending" className="nav-link">
            Invoices Pending
            {unpaidCount > 0 && <span className="nav-count">{unpaidCount}</span>}
          </NavLink>
        </nav>
      </aside>
      <div className="resizer" onPointerDown={startDrag} onPointerMove={drag} />
      <main className="content">
        <Outlet />
      </main>
    </div>
  );
}
