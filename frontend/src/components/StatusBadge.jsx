const LABELS = { paid: "Paid", pending: "Pending", overdue: "Overdue" };

export default function StatusBadge({ status }) {
  return <span className={`badge badge-${status}`}>{LABELS[status]}</span>;
}
