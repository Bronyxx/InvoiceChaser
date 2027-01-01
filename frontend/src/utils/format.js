const formatters = new Map();

export const currency = (n, code = "INR") => {
  if (!formatters.has(code)) {
    formatters.set(
      code,
      new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency: code,
        maximumFractionDigits: 0,
      })
    );
  }
  return formatters.get(code).format(n);
};

export const shortDate = (iso) =>
  iso
    ? new Date(iso + "T00:00:00").toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      })
    : "None";

export const todayISO = () => new Date().toISOString().slice(0, 10);

export const daysBetween = (fromISO, toISO) =>
  Math.round(
    (new Date(toISO + "T00:00:00") - new Date(fromISO + "T00:00:00")) / 86400000
  );
