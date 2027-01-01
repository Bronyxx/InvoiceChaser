// Shows a loading or error message. Returns null when data is ready.
export default function LoadState({ loading, error, onRetry, hasData }) {
  if (error) {
    return (
      <div className="alert alert-error">
        <span>{error}</span>
        <button className="btn" onClick={onRetry}>Retry</button>
      </div>
    );
  }
  if (loading && !hasData) {
    return <div className="empty">Loading invoices...</div>;
  }
  return null;
}
