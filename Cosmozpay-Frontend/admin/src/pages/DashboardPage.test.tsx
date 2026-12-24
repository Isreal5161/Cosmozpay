import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as dashboard from '../services/adminDashboard';
import DashboardPage from './DashboardPage';

vi.mock('../services/adminDashboard', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/adminDashboard')>();
  return { ...actual, fetchAdminDashboard: vi.fn() };
});

const fetchAdminDashboard = vi.mocked(dashboard.fetchAdminDashboard);

function dashboardData() {
  const metrics = {
    total_users: 14,
    active_users_today: 4,
    new_registrations_today: 2,
    total_transactions: 31,
    pending_transactions: 3,
    failed_transactions: 1,
  };
  const period_comparison = Object.fromEntries(
    Object.keys(metrics).map((key) => [key, {
      current: 1,
      previous: 1,
      change: 0,
      current_period: { start: '2026-01-01', end: '2026-01-02' },
      previous_period: { start: '2025-12-31', end: '2026-01-01' },
    }]),
  );
  return {
    metrics: { ...metrics, period_comparison },
    wallet_balances: [],
    transaction_volume: [],
    financial_metrics: {
      revenue: null,
      profit: null,
      revenue_unavailable_reason: 'Verified revenue data is not available.',
      profit_unavailable_reason: 'Verified cost evidence is not available.',
    },
    analytics: { daily: [], weekly: [], monthly: [] },
    category_breakdown: [],
  };
}

describe('Dashboard page', () => {
  beforeEach(() => fetchAdminDashboard.mockReset());
  afterEach(() => cleanup());

  it('renders live metrics and explains unavailable financial values without substituting numbers', async () => {
    fetchAdminDashboard.mockResolvedValue(dashboardData());
    render(<DashboardPage />);

    expect(await screen.findByText('14')).toBeTruthy();
    expect(screen.getAllByText('Unavailable')).toHaveLength(2);
    expect(screen.getByText('Verified revenue data is not available.')).toBeTruthy();
    expect(screen.getByText('Verified cost evidence is not available.')).toBeTruthy();
    expect(screen.getByText('No wallet balances are available.')).toBeTruthy();
  });

  it('shows a clear load error and retries the dashboard request', async () => {
    fetchAdminDashboard
      .mockRejectedValueOnce(new Error('Dashboard service unavailable'))
      .mockResolvedValueOnce(dashboardData());
    render(<DashboardPage />);

    expect((await screen.findByRole('alert')).textContent).toContain(
      'Dashboard data could not be loaded. Refresh and try again.',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(fetchAdminDashboard).toHaveBeenCalledTimes(2));
    expect(await screen.findByText('14')).toBeTruthy();
  });
});
