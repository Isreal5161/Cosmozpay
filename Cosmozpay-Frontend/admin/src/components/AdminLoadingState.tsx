interface AdminLoadingStateProps {
  label: string;
}

function AdminLoadingState({ label }: AdminLoadingStateProps) {
  return (
    <div className="admin-loading-state" role="status" aria-live="polite">
      <span className="admin-loading-indicator" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

export default AdminLoadingState;
