import { useCallback, useEffect, useState } from 'react';
import AdminFeedback, { presentAdminError } from '../components/AdminFeedback';
import AdminLoadingState from '../components/AdminLoadingState';
import AdminPageHeader from '../components/AdminPageHeader';
import {
  fetchAdminDashboard,
  parseDashboardData,
  type AnalyticsBucket,
  type AnalyticsPeriod,
  type DashboardMetricName,
  type DashboardDataView,
} from '../services/adminDashboard';

const METRICS: Array<{ label: string; key: DashboardMetricName }> = [
  { label: 'Total users', key: 'total_users' },
  { label: 'Active users today', key: 'active_users_today' },
  { label: 'New registrations today', key: 'new_registrations_today' },
  { label: 'Total transactions', key: 'total_transactions' },
  { label: 'Pending transactions', key: 'pending_transactions' },
  { label: 'Failed transactions', key: 'failed_transactions' },
];

function formatCount(value: number | undefined): string {
  return value === undefined ? 'Unavailable' : value.toLocaleString();
}

function formatAmount(currency: string, amount: string): string {
  return `${currency} ${amount}`;
}

function formatTrend(data: DashboardDataView | null, metric: DashboardMetricName) {
  const comparison = data?.metrics?.period_comparison?.[metric];
  if (
    !comparison
    || comparison.change === null
    || comparison.current_period === null
    || comparison.previous_period === null
  ) {
    const reason = comparison?.unavailable_reason?.trim();
    return {
      label: reason ? presentAdminError(reason, 'No comparable period is available.').message : 'No comparable period is available.',
      tone: 'unavailable',
    };
  }

  const change = comparison.change;
  const direction = change > 0 ? '↑' : change < 0 ? '↓' : '→';
  const amount = change > 0 ? `+${change.toLocaleString()}` : change.toLocaleString();
  return {
    label: `Trend ${direction} ${amount}`,
    tone: change > 0 ? 'up' : change < 0 ? 'down' : 'flat',
  };
}

function renderVolume(volumes: Array<{ currency: string; amount: string }>): string {
  return volumes.length
    ? volumes.map((volume) => formatAmount(volume.currency, volume.amount)).join(', ')
    : 'No transaction volume recorded';
}

function DashboardPage() {
  const [data, setData] = useState<DashboardDataView | null>(null);
  const [issues, setIssues] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ message: string; diagnostic?: string } | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    setData(null);
    setIssues([]);
    try {
      const parsed = parseDashboardData(await fetchAdminDashboard());
      setData(parsed.data);
      setIssues(parsed.issues);
    } catch (requestError) {
      setError(presentAdminError(requestError, 'Dashboard data could not be loaded. Refresh and try again.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const renderAnalytics = (period: AnalyticsPeriod, title: string) => {
    const rows = data?.analytics?.[period];
    return (
      <section className="panel dashboard-panel" key={period}>
        <h2 className="section-title">{title}</h2>
        <div className="admin-table-scroll">
          <table className="table">
            <thead>
              <tr><th>Period</th><th>Registrations</th><th>Transactions</th><th>Volume by currency</th></tr>
            </thead>
            <tbody>
              {rows?.length ? rows.map((row: AnalyticsBucket) => (
                <tr key={row.bucket}>
                  <td>{row.bucket}</td>
                  <td>{formatCount(row.registrations)}</td>
                  <td>{formatCount(row.transactions)}</td>
                  <td>{renderVolume(row.transaction_volume)}</td>
                </tr>
              )) : (
                <tr>
                  <td colSpan={4} className="admin-table-empty">
                    {rows ? 'No analytics available for this period.' : 'Analytics data unavailable.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    );
  };

  return (
    <main className="admin-page dashboard-page">
      <AdminPageHeader
        title="Dashboard"
        description="Operational overview from the connected Admin reporting API."
        actions={(
          <button type="button" onClick={() => void loadDashboard()} disabled={loading}>
            {loading ? 'Refreshing…' : 'Refresh'}
          </button>
        )}
      />

      {error && (
        <AdminFeedback
          kind="error"
          title="Dashboard data could not be loaded"
          message={error.message}
          diagnostic={error.diagnostic}
          onRetry={() => void loadDashboard()}
        />
      )}
      {loading && <AdminLoadingState label="Loading dashboard data…" />}
      {!loading && !error && issues.length > 0 && (
        <AdminFeedback
          kind="info"
          title="Some dashboard data is incomplete"
          message="Values that could not be verified are shown as unavailable."
          diagnostic={issues.join(' ')}
        />
      )}

      {!loading && !error && data && (
        <>
          <section className="dashboard-metrics" aria-label="Key metrics">
            {METRICS.map(({ label, key }) => {
              const trend = formatTrend(data, key);
              return (
                <article className="panel-card dashboard-metric" key={key}>
                  <p className="panel-title">{label}</p>
                  <p className="panel-value">{formatCount(data.metrics?.[key])}</p>
                  <span className={`dashboard-trend is-${trend.tone}`}>{trend.label}</span>
                </article>
              );
            })}
          </section>

          <section className="panel dashboard-panel">
            <h2 className="section-title">Wallet balances</h2>
            <div className="admin-table-scroll">
              <table className="table">
                <thead><tr><th>Currency</th><th>Ledger balance</th><th>Available balance</th><th>Locked balance</th></tr></thead>
                <tbody>
                  {data.wallet_balances?.length ? data.wallet_balances.map((wallet, index) => (
                    <tr key={`${wallet.currency}-${index}`}>
                      <td>{wallet.currency}</td>
                      <td>{formatAmount(wallet.currency, wallet.ledger_balance)}</td>
                      <td>{formatAmount(wallet.currency, wallet.available_balance)}</td>
                      <td>{formatAmount(wallet.currency, wallet.locked_balance)}</td>
                    </tr>
                  )) : <tr><td colSpan={4} className="admin-table-empty">No wallet balances are available.</td></tr>}
                </tbody>
              </table>
            </div>
          </section>

          <section className="panel dashboard-panel">
            <h2 className="section-title">Transaction volume by currency</h2>
            <div className="admin-table-scroll">
              <table className="table">
                <thead><tr><th>Currency</th><th>Transaction volume</th></tr></thead>
                <tbody>
                  {data.transaction_volume?.length ? data.transaction_volume.map((volume, index) => (
                    <tr key={`${volume.currency}-${index}`}>
                      <td>{volume.currency}</td>
                      <td>{formatAmount(volume.currency, volume.amount)}</td>
                    </tr>
                  )) : <tr><td colSpan={2} className="admin-table-empty">No transaction volume is available.</td></tr>}
                </tbody>
              </table>
            </div>
          </section>

          <section className="panel dashboard-panel">
            <h2 className="section-title">Financial metrics</h2>
            <div className="dashboard-financial-grid">
              {(['revenue', 'profit'] as const).map((metric) => (
                <article className="panel-card dashboard-financial-card" key={metric}>
                  <p className="panel-title">{metric === 'revenue' ? 'Revenue' : 'Profit'}</p>
                  <p className="panel-value">Unavailable</p>
                  <p>
                    {data.financial_metrics?.[`${metric}_unavailable_reason`] ?? 'No verified value was supplied by the reporting API.'}
                  </p>
                </article>
              ))}
            </div>
          </section>

          <section className="panel dashboard-panel">
            <h2 className="section-title">Category and provider transaction volume</h2>
            <div className="admin-table-scroll">
              <table className="table">
                <thead><tr><th>Category</th><th>Provider</th><th>Currency</th><th>Transactions</th><th>Volume</th></tr></thead>
                <tbody>
                  {data.category_breakdown?.length ? data.category_breakdown.map((item, index) => (
                    <tr key={`${item.category}-${item.provider ?? 'all'}-${item.currency}-${index}`}>
                      <td>{item.category}</td>
                      <td>{item.provider ?? '—'}</td>
                      <td>{item.currency}</td>
                      <td>{formatCount(item.transaction_count)}</td>
                      <td>{formatAmount(item.currency, item.transaction_volume)}</td>
                    </tr>
                  )) : <tr><td colSpan={5} className="admin-table-empty">No category volume is available.</td></tr>}
                </tbody>
              </table>
            </div>
          </section>

          {renderAnalytics('daily', 'Daily analytics')}
          {renderAnalytics('weekly', 'Weekly analytics')}
          {renderAnalytics('monthly', 'Monthly analytics')}
        </>
      )}
    </main>
  );
}

export default DashboardPage;
