import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAdminAuth } from '../auth/AdminAuthContext';
import * as costs from '../services/adminProviderCosts';
import ProviderCostsPage from './ProviderCostsPage';

vi.mock('../auth/AdminAuthContext', () => ({ useAdminAuth: vi.fn() }));
vi.mock('../services/adminProviderCosts', () => ({
  createProviderCostConfiguration: vi.fn(),
  deactivateProviderCostConfiguration: vi.fn(),
  fetchAwaitingProviderCosts: vi.fn(),
  fetchConfigurationTransactions: vi.fn(),
  fetchProviderCostConfigurations: vi.fn(),
  fetchProviderCostHistory: vi.fn(),
  fetchProviderCostProviders: vi.fn(),
  fetchProviderCostSnapshots: vi.fn(),
  updateProviderCostConfiguration: vi.fn(),
}));

const auth = vi.mocked(useAdminAuth);
const fetchProviders = vi.mocked(costs.fetchProviderCostProviders);
const fetchConfigurations = vi.mocked(costs.fetchProviderCostConfigurations);
const fetchSnapshots = vi.mocked(costs.fetchProviderCostSnapshots);
const fetchAwaiting = vi.mocked(costs.fetchAwaitingProviderCosts);

function page<T>(items: T[]): costs.ProviderCostPage<T> {
  return { items, page: 1, page_size: 20, total: items.length, total_pages: items.length ? 1 : 0 };
}

function snapshot(id: string, sourceClass: string): costs.ProviderCostSnapshot {
  return {
    transaction_id: id,
    reference: `ref-${id}`,
    provider_identifier: 'AidaPay',
    provider_reference: null,
    service_type: 'airtime',
    network_identifier: 'mtn',
    product_identifier: null,
    selling_amount: '100',
    currency: 'NGN',
    cost_amount: sourceClass === 'UNAVAILABLE' ? null : '90',
    gross_margin: sourceClass === 'UNAVAILABLE' ? null : '10',
    source_class: sourceClass,
    reason: null,
    configuration_id: null,
    created_at: '2026-01-01T00:00:00Z',
  };
}

describe('Provider acquisition cost presentation', () => {
  beforeEach(() => {
    auth.mockReturnValue({
      admin: { id: 'admin-1', role: 'admin', status: 'active', is_active: true },
      isAuthenticated: true,
      isInitializing: false,
      login: vi.fn(async () => false),
      verifyMfa: vi.fn(async () => undefined),
      logout: vi.fn(async () => undefined),
      refreshSession: vi.fn(async () => undefined),
    });
    fetchProviders.mockReset().mockResolvedValue([]);
    fetchConfigurations.mockReset().mockResolvedValue(page([]));
    fetchSnapshots.mockReset().mockResolvedValue(page([
      snapshot('actual', 'VERIFIED_ACTUAL'),
      snapshot('contract', 'VERIFIED_CONTRACTUAL'),
      snapshot('estimate', 'ADMIN_CONFIGURED'),
      snapshot('unavailable', 'UNAVAILABLE'),
    ]));
    fetchAwaiting.mockReset().mockResolvedValue(page([]));
  });

  afterEach(() => cleanup());

  it('distinguishes verified evidence, admin estimates, and unavailable costs', async () => {
    render(<ProviderCostsPage />);

    expect(await screen.findByText('Verified actual')).toBeTruthy();
    expect(screen.getAllByText('Verified contractual').length).toBeGreaterThan(1);
    expect(screen.getByText('Admin-configured estimate · not verified')).toBeTruthy();
    expect(screen.getAllByText('Unavailable').length).toBeGreaterThan(0);
    expect(screen.getByText(/Separate admin-entered estimates/)).toBeTruthy();
  });
});
