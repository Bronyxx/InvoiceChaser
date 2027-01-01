// Mock data. Dates are generated relative to today so the demo always
// shows a realistic mix of paid, pending and overdue invoices.
const DAY = 86400000;
const offset = (days) =>
  new Date(Date.now() + days * DAY).toISOString().slice(0, 10);

// [number, client, amount, issuedDaysAgo, dueInDays (relative to today), status]
const rows = [
  ["INV-1001", "Acme Traders", 48500, -170, -150, "paid"],
  ["INV-1002", "Bluewave Logistics", 125000, -160, -140, "paid"],
  ["INV-1003", "Cedar Health", 72000, -150, -130, "paid"],
  ["INV-1004", "Delta Foods", 31000, -135, -115, "paid"],
  ["INV-1005", "Everest Infra", 210000, -120, -100, "paid"],
  ["INV-1006", "Fathom Labs", 56000, -110, -90, "paid"],
  ["INV-1007", "Greenleaf Retail", 94000, -95, -75, "paid"],
  ["INV-1008", "Harbor Textiles", 38500, -85, -65, "pending"],
  ["INV-1009", "Indus Software", 160000, -75, -55, "paid"],
  ["INV-1010", "Juniper Media", 27000, -62, -42, "paid"],
  ["INV-1011", "Kerala Spice Co", 83000, -50, -30, "pending"],
  ["INV-1012", "Lumen Energy", 145000, -44, -24, "pending"],
  ["INV-1013", "Meridian Bank", 305000, -40, -10, "paid"],
  ["INV-1014", "Nimbus Cloud", 68000, -35, -5, "pending"],
  ["INV-1015", "Orbit Motors", 52000, -28, 2, "pending"],
  ["INV-1016", "Pioneer Pharma", 118000, -20, 10, "pending"],
  ["INV-1017", "Quartz Interiors", 41000, -14, 16, "pending"],
  ["INV-1018", "Riverside School", 22500, -9, 21, "pending"],
  ["INV-1019", "Solace Hotels", 189000, -5, 25, "pending"],
  ["INV-1020", "Tidal Marine", 76000, -2, 28, "paid"],
];

export const seedInvoices = rows.map(
  ([number, client, amount, issued, due, status], i) => ({
    id: i + 1,
    number,
    client,
    amount,
    issueDate: offset(issued),
    dueDate: offset(due),
    status, // "paid" | "pending" (overdue is derived from dueDate)
  })
);
