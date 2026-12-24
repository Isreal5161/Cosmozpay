import { useCallback, useEffect, useState } from 'react';
import { useAdminAuth } from '../auth/AdminAuthContext';
import AdminFeedback, { presentAdminError, type AdminErrorPresentation } from '../components/AdminFeedback';
import AdminLoadingState from '../components/AdminLoadingState';
import AdminPageHeader from '../components/AdminPageHeader';
import Modal from '../components/Modal';
import {
  fetchAdminFraud,
  reviewFraudSignal,
  type AdminFraudData,
  type FraudFilters,
  type FraudReviewAction,
  type FraudSignal,
} from '../services/adminFraud';

const initialFilters: FraudFilters = { page: 1, page_size: 20, search: '', status: '', risk_level: '', event_type: '' };

function actionsFor(signal: FraudSignal): FraudReviewAction[] {
  const state = signal.investigation?.state ?? 'open';
  if (state === 'open') return ['review', 'dismiss', 'escalate'];
  if (state === 'in_review') return ['dismiss', 'escalate', 'resolve'];
  if (state === 'escalated') return ['review', 'dismiss', 'resolve'];
  return [];
}

function riskBadgeClass(riskLevel: string): string {
  const level = riskLevel.toLowerCase();
  return `fraud-risk-badge is-${['low', 'medium', 'high', 'critical'].includes(level) ? level : 'unknown'}`;
}

function FraudPage() {
  const { admin } = useAdminAuth();
  const role = (admin?.role ?? '').trim().toLowerCase().replace(/ /g, '_');
  const canReview = role === 'admin' || role === 'super_admin';
  const [data, setData] = useState<AdminFraudData | null>(null);
  const [filters, setFilters] = useState<FraudFilters>(initialFilters);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<AdminErrorPresentation | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [pendingSignal, setPendingSignal] = useState<string | null>(null);
  const [reviewConfirmation, setReviewConfirmation] = useState<{ signal: FraudSignal; action: FraudReviewAction } | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    fetchAdminFraud(filters)
      .then((result) => {
        if (active) setData(result);
      })
      .catch((requestError: unknown) => {
        if (active) setError(presentAdminError(requestError, 'Fraud signals could not be loaded. Refresh and try again.'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [filters, refreshKey]);

  const refresh = useCallback(() => setRefreshKey((key) => key + 1), []);

  function updateFilter<K extends keyof FraudFilters>(key: K, value: FraudFilters[K]) {
    setFilters((current) => ({ ...current, [key]: value, page: 1 }));
  }

  async function handleReview(signal: FraudSignal, action: FraudReviewAction) {
    if (pendingSignal || reviewConfirmation) return;
    setReviewConfirmation({ signal, action });
  }

  async function confirmReview() {
    if (!reviewConfirmation || pendingSignal) return;
    const { signal, action } = reviewConfirmation;
    setPendingSignal(signal.signal_id);
    setError(null);
    try {
      const result = await reviewFraudSignal({ signal_id: signal.signal_id, action });
      setData((current) => current && ({
        ...current,
        items: current.items.map((item) => item.signal_id === result.signal_id
          ? { ...item, investigation: result.investigation }
          : item),
      }));
      setReviewConfirmation(null);
    } catch (requestError) {
      setError(presentAdminError(requestError, 'The investigation decision could not be saved. Try again.'));
    } finally {
      setPendingSignal(null);
    }
  }

  return (
    <main className="admin-page fraud-page">
      <AdminPageHeader
        title="Fraud & Risk Management"
        description="Review suspicious indicators. A signal is not a confirmed fraud finding."
        actions={<button type="button" onClick={refresh} disabled={loading}>Refresh</button>}
      />

      <section className="panel" aria-label="Fraud filters">
        <div className="fraud-filters">
          <label>
            Search
            <input aria-label="Search signals" value={filters.search} onChange={(event) => updateFilter('search', event.target.value)} />
          </label>
          <label>
            Evidence status
            <input aria-label="Filter by status" value={filters.status} onChange={(event) => updateFilter('status', event.target.value)} />
          </label>
          <label>
            Risk level
            <select aria-label="Filter by risk level" value={filters.risk_level} onChange={(event) => updateFilter('risk_level', event.target.value as FraudFilters['risk_level'])}>
              <option value="">All levels</option>
              <option value="LOW">Low</option>
              <option value="MEDIUM">Medium</option>
              <option value="HIGH">High</option>
              <option value="CRITICAL">Critical</option>
            </select>
          </label>
          <label>
            Event type
            <input aria-label="Filter by event type" value={filters.event_type} onChange={(event) => updateFilter('event_type', event.target.value)} />
          </label>
        </div>
      </section>

      {error && (
        <AdminFeedback
          kind="error"
          title="Fraud operation needs attention"
          message={error.message}
          diagnostic={error.diagnostic}
          onRetry={refresh}
        />
      )}
      {loading && <AdminLoadingState label="Loading fraud signals…" />}

      {data && (
        <>
          <section className="dashboard-metrics" aria-label="Fraud summary">
            <div className="panel-card"><p className="panel-title">Filtered Alerts</p><p className="panel-value">{data.summary.total_alerts}</p></div>
            <div className="panel-card"><p className="panel-title">Suspicious Transactions</p><p className="panel-value">{data.summary.suspicious_transactions}</p></div>
            <div className="panel-card"><p className="panel-title">Accounts with Failed Logins</p><p className="panel-value">{data.summary.accounts_with_failed_logins}</p></div>
            <div className="panel-card"><p className="panel-title">Account Security Signals</p><p className="panel-value">{data.summary.account_security_signals}</p></div>
            <div className="panel-card"><p className="panel-title">High-risk Accounts</p><p className="panel-value">{data.summary.high_risk_accounts}</p></div>
          </section>

          <section className="panel">
            <h2 className="section-title">Risk Distribution (filtered results)</h2>
            <div className="fraud-risk-list">
              {Object.entries(data.summary.risk_flags).map(([level, count]) => (
                <span key={level} className={riskBadgeClass(level)}>{level}: {count}</span>
              ))}
            </div>
          </section>

          <section className="panel">
            <h2 className="section-title">Investigation Signals</h2>
            <div className="admin-table-scroll">
              <table className="table">
                <thead>
                  <tr><th>Signal</th><th>User</th><th>Status</th><th>Risk</th><th>Evidence</th><th>Time</th><th>Investigation</th><th>Actions</th></tr>
                </thead>
                <tbody>
                  {data.items.map((signal) => {
                    const actions = canReview ? actionsFor(signal) : [];
                    return (
                      <tr key={signal.signal_id}>
                        <td>{signal.signal_type === 'transaction' ? signal.txn_id : 'Account security signal'}</td>
                        <td>{signal.user}</td>
                        <td>{signal.status}</td>
                        <td><span className={riskBadgeClass(signal.risk_level)}>{signal.risk_level} ({signal.risk_score})</span></td>
                        <td>
                          <div>{signal.risk_reasons.join(' ')}</div>
                          {signal.amount && <div>Amount: {signal.amount}</div>}
                          {signal.failed_attempts !== null && <div>Failed attempts: {signal.failed_attempts}</div>}
                        </td>
                        <td>
                          <div>{signal.date_label === 'transaction_created' ? 'Transaction created' : 'Account record updated'}</div>
                          <small>{signal.date ? new Date(signal.date).toLocaleString() : '—'}</small>
                        </td>
                        <td>
                          {signal.investigation ? (
                            <>
                              <div>{signal.investigation.state}</div>
                              <small>Reviewed by {signal.investigation.reviewed_by_admin_id}</small>
                            </>
                          ) : 'Open'}
                        </td>
                        <td>
                          {actions.length ? actions.map((action) => (
                            <button
                              key={action}
                              type="button"
                              disabled={pendingSignal !== null}
                              onClick={() => void handleReview(signal, action)}
                              aria-label={`${action} ${signal.signal_id}`}
                            >
                              {pendingSignal === signal.signal_id ? 'Saving…' : action}
                            </button>
                          )) : canReview ? 'No further actions' : 'Read-only access'}
                        </td>
                      </tr>
                    );
                  })}
                  {!data.items.length && !loading && <tr><td colSpan={8}>No matching suspicious signals found.</td></tr>}
                </tbody>
              </table>
            </div>
            <div className="fraud-pagination">
              <span>Page {data.page} of {data.total_pages} ({data.total} signals)</span>
              <div className="fraud-pagination-actions">
                <button type="button" onClick={() => setFilters((current) => ({ ...current, page: Math.max(1, current.page - 1) }))} disabled={loading || data.page <= 1}>Previous</button>
                <button type="button" onClick={() => setFilters((current) => ({ ...current, page: current.page + 1 }))} disabled={loading || data.page >= data.total_pages}>Next</button>
              </div>
            </div>
          </section>

          <section className="panel">
            <h2 className="section-title">Device Activity</h2>
            <div className="admin-table-scroll">
              <table className="table">
                <thead><tr><th>User</th><th>Device</th><th>State</th><th>IP on this device record</th><th>Last seen / first seen</th></tr></thead>
                <tbody>
                  {data.device_history.map((row) => (
                    <tr key={row.id}><td>{row.user}</td><td>{row.device}</td><td>{row.status}</td><td>{row.ip_address ?? '—'}</td><td>{new Date(row.time).toLocaleString()}</td></tr>
                  ))}
                  {!data.device_history.length && <tr><td colSpan={5}>No device activity recorded.</td></tr>}
                </tbody>
              </table>
            </div>
          </section>

          <section className="panel">
            <h2 className="section-title">IP Activity</h2>
            <div className="admin-table-scroll">
              <table className="table">
                <thead><tr><th>User</th><th>IP address</th><th>Last seen / first seen</th></tr></thead>
                <tbody>
                  {data.ip_history.map((row) => (
                    <tr key={row.id}><td>{row.user}</td><td>{row.ip ?? '—'}</td><td>{new Date(row.time).toLocaleString()}</td></tr>
                  ))}
                  {!data.ip_history.length && <tr><td colSpan={3}>No IP activity recorded.</td></tr>}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
      <Modal
        open={reviewConfirmation !== null}
        title="Confirm investigation action"
        closeDisabled={pendingSignal !== null}
        onClose={() => setReviewConfirmation(null)}
      >
        {reviewConfirmation && (
          <div className="admin-confirmation">
            <p>
              Confirm <strong>{reviewConfirmation.action.replace(/_/g, ' ')}</strong> for signal
              <strong> {reviewConfirmation.signal.signal_id}</strong>? This records an investigation decision;
              it does not change the underlying transaction or account.
            </p>
            <div className="admin-confirmation-actions">
              <button type="button" disabled={pendingSignal !== null} onClick={() => setReviewConfirmation(null)}>
                Cancel
              </button>
              <button type="button" className="admin-button-primary" disabled={pendingSignal !== null} onClick={() => void confirmReview()}>
                {pendingSignal ? 'Saving…' : 'Confirm action'}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </main>
  );
}

export default FraudPage;
