import { beforeEach, describe, expect, it, vi } from 'vitest';
import { requestAdminApi } from './adminAuth';
import {
  activateProvider,
  createProvider,
  createProviderCostObservation,
  attestSogoPartnerApproval,
  deactivateProvider,
  fetchDiscoveries,
  fetchProviderComparison,
  fetchProviderSetup,
  initializeProviderIdentities,
  mapDiscovery,
  rejectDiscovery,
  testProviderConnection,
} from './adminProviderOperations';

vi.mock('./adminAuth', () => ({ requestAdminApi: vi.fn() }));
const request = vi.mocked(requestAdminApi);

const provider = {
  id: 'provider-1',
  code: 'orbit',
  name: 'Orbit',
  category: 'telecom',
  status: 'configured',
  is_active: true,
  environment: 'sandbox',
  supported_categories: ['airtime', 'data'],
  catalogue_categories: ['data'],
  connection_test_supported: true,
  health_status: null,
  last_checked_at: null,
  last_successful_check_at: null,
  last_failed_check_at: null,
  last_catalogue_sync_at: null,
  last_catalogue_sync_status: null,
  runtime_configuration_ready: false,
  production_endpoint_validated: false,
  production_readiness_ready: false,
  catalogue_retrieval_ready: false,
  activation_supported: false,
  partner_approval_required: false,
  sandbox_fallback_blocked: false,
  unsupported_integration: false,
  missing_configuration: ['Runtime endpoint'],
  configuration_notes: ['Sandbox credentials are managed outside this page.'],
};

const serviceIntegration = {
  code: 'flutterwave',
  name: 'Flutterwave',
  area: 'Payments',
  implementation_status: 'implemented',
  configuration_ready: true,
  missing_configuration: [],
  capabilities: ['Payment initialization and verification'],
  unavailable_capabilities: [],
  connection_test_supported: true,
  configuration_notes: ['Configuration presence does not verify authentication.'],
};

const discovery = {
  id: 'discovery-1',
  provider_id: 'provider-1',
  provider_code: 'orbit',
  provider_name: 'Orbit',
  family_id: 'family-1',
  family_code: 'data',
  provider_package_identifier: 'pkg-1',
  provider_package_name: '1 GB',
  provider_service_identifier: null,
  provider_network_identifier: 'mtn',
  service_mode: 'fixed_package',
  network_identifier: 'mtn',
  currency: 'NGN',
  denomination: '1GB',
  validity_days: 30,
  card_country: null,
  card_format: null,
  source_metadata: {},
  is_available: true,
  status: 'pending',
  mapped_product_id: null,
  first_seen_at: '2026-01-01T00:00:00Z',
  last_seen_at: '2026-01-02T00:00:00Z',
};

const comparison = {
  product: {
    id: 'product-1', code: 'data-1gb', name: '1 GB Data', currency: 'NGN',
    selling_price: { amount: '500', currency: 'NGN', pricing_method: 'fixed_amount', effective_from: '2026-01-01T00:00:00Z' },
  },
  providers: [{
    provider_id: 'provider-1', provider_code: 'orbit', provider_name: 'Orbit',
    variant_id: 'variant-1', provider_product_identifier: 'pkg-1',
    provider_catalogue_value: '450', provider_catalogue_currency: 'NGN', is_available: true,
    cost: {
      amount: '400', currency: 'NGN', evidence_class: 'ADMIN_CONFIGURED',
      source_reference: 'rate-card-7', effective_from: '2026-01-01T00:00:00Z',
      observed_at: '2026-01-02T00:00:00Z', expires_at: null,
    },
    margin: { amount: '100', currency: 'NGN', classification: 'ESTIMATED' },
  }],
};

describe('Admin provider operations API client', () => {
  beforeEach(() => request.mockReset());

  it('parses readiness and provider identities without exposing credentials', async () => {
    request.mockResolvedValueOnce({ items: [provider], service_integrations: [serviceIntegration] });
    expect(await fetchProviderSetup()).toEqual({
      providers: [provider],
      service_integrations: [serviceIntegration],
    });
    request.mockResolvedValueOnce({ id: provider.id, code: provider.code, name: provider.name, api_key: 'ignored' });
    expect(await createProvider({ code: 'orbit', name: 'Orbit', category: 'telecom' })).toEqual({
      id: provider.id, code: provider.code, name: provider.name,
    });
    expect(request).toHaveBeenLastCalledWith('/admin/providers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: 'orbit', name: 'Orbit', category: 'telecom' }),
    });
  });

  it('initializes provider identities idempotently and parses real connection-test results', async () => {
    request.mockResolvedValueOnce({
      created: [{ id: provider.id, code: provider.code, name: provider.name }],
      existing: [],
    });
    expect(await initializeProviderIdentities()).toEqual({
      created: [{ id: provider.id, code: provider.code, name: provider.name }],
      existing: [],
    });
    expect(request).toHaveBeenLastCalledWith('/admin/providers/initialize', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });

    request.mockResolvedValueOnce({
      provider_id: provider.id,
      provider_code: provider.code,
      status: 'verified',
      verified_at: '2026-01-01T00:00:00Z',
      check_type: 'smtp_starttls_noop',
    });
    expect(await testProviderConnection(provider.id)).toEqual({
      provider_id: provider.id,
      provider_code: provider.code,
      status: 'verified',
      verified_at: '2026-01-01T00:00:00Z',
      check_type: 'smtp_starttls_noop',
    });
    expect(request).toHaveBeenLastCalledWith(`/admin/providers/${provider.id}/test-connection`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
  });

  it('sends Sogo approval evidence through the audited administrator attestation action', async () => {
    request.mockResolvedValueOnce({ data: provider });

    await attestSogoPartnerApproval(provider.id, 'approval-record-123');

    expect(request).toHaveBeenCalledWith(`/admin/providers/${provider.id}/configure`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'attest_sogo_partner_approval',
        config: { evidence_reference: 'approval-record-123' },
      }),
    });
  });

  it('calls the dedicated provider activation endpoint', async () => {
    request.mockResolvedValueOnce({ data: { ...provider, status: 'active', is_active: true } });

    const result = await activateProvider(provider.id);

    expect(result.status).toBe('active');
    expect(result.is_active).toBe(true);
    expect(request).toHaveBeenCalledWith(`/admin/providers/${provider.id}/activate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
  });

  it('rejects an activation response that does not confirm both active fields', async () => {
    request.mockResolvedValueOnce({ data: { ...provider, status: 'inactive', is_active: false } });

    await expect(activateProvider(provider.id)).rejects.toThrow(
      'The server did not confirm the provider as active.',
    );
  });

  it('calls the dedicated provider deactivation endpoint', async () => {
    request.mockResolvedValueOnce({ data: { ...provider, status: 'inactive', is_active: false } });

    const result = await deactivateProvider(provider.id);

    expect(result.status).toBe('inactive');
    expect(result.is_active).toBe(false);
    expect(request).toHaveBeenCalledWith(`/admin/providers/${provider.id}/deactivate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
  });

  it('preserves unregistered providers with nullable identity fields', async () => {
    const unregistered = {
      ...provider,
      id: null,
      category: null,
      environment: null,
      status: 'not_configured',
      is_active: false,
    };
    request.mockResolvedValueOnce({ items: [unregistered], service_integrations: [] });
    expect(await fetchProviderSetup()).toEqual({
      providers: [unregistered],
      service_integrations: [],
    });
  });

  it('uses discovery filters and rejects malformed readiness or discovery contracts', async () => {
    request.mockResolvedValueOnce({ items: [discovery], page: 1, page_size: 20, total: 1, total_pages: 1 });
    const result = await fetchDiscoveries({ page: 1, page_size: 20, status: 'pending', provider_id: 'p 1' });
    expect(request).toHaveBeenCalledWith(
      '/admin/catalogue/discoveries?page=1&page_size=20&status=pending&provider_id=p+1',
    );
    expect(result.items[0].provider_package_identifier).toBe('pkg-1');
    expect(result.items[0].card_country).toBeNull();
    expect(result.items[0].card_format).toBeNull();

    request.mockResolvedValueOnce({
      items: [{
        ...discovery,
        family_code: 'gift_cards',
        service_mode: 'rate_based',
        card_country: 'US',
        card_format: 'ecode',
      }],
      page: 1,
      page_size: 20,
      total: 1,
      total_pages: 1,
    });
    const giftCards = await fetchDiscoveries({ page: 1, page_size: 20 });
    expect(giftCards.items[0].service_mode).toBe('rate_based');
    expect(giftCards.items[0].card_country).toBe('US');
    expect(giftCards.items[0].card_format).toBe('ecode');

    request.mockResolvedValueOnce({ items: [{ ...provider, runtime_configuration_ready: 'yes' }] });
    await expect(fetchProviderSetup()).rejects.toThrow('The server returned invalid provider setup data.');
    request.mockResolvedValueOnce({ items: [{ ...provider, environment: 'staging' }] });
    await expect(fetchProviderSetup()).rejects.toThrow('The server returned invalid provider setup data.');
    request.mockResolvedValueOnce({ items: [provider], service_integrations: [{ ...serviceIntegration, implementation_status: 'active' }] });
    await expect(fetchProviderSetup()).rejects.toThrow('The server returned invalid service integration data.');
    request.mockResolvedValueOnce({ items: [], page: 1, page_size: '20', total: 0, total_pages: 0 });
    await expect(fetchDiscoveries({ page: 1, page_size: 20 })).rejects.toThrow(
      'The server returned invalid catalogue discovery pagination data.',
    );
  });

  it('posts existing/new mappings and rejects with a reason', async () => {
    request.mockResolvedValue(undefined);
    await mapDiscovery('discovery/1', { product_id: 'product-1' });
    expect(request).toHaveBeenLastCalledWith('/admin/catalogue/discoveries/discovery%2F1/map', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ product_id: 'product-1' }),
    });
    await mapDiscovery('discovery-1', {
      new_product: {
        family_id: 'family-1', code: 'data-1gb', name: '1 GB', service_mode: 'fixed_package',
        card_country: 'US', card_format: 'ecode',
      },
    });
    expect(request).toHaveBeenLastCalledWith('/admin/catalogue/discoveries/discovery-1/map', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        new_product: {
          family_id: 'family-1', code: 'data-1gb', name: '1 GB', service_mode: 'fixed_package',
          card_country: 'US', card_format: 'ecode',
        },
      }),
    });
    await rejectDiscovery('discovery-1', 'Not offered in this market');
    expect(request).toHaveBeenLastCalledWith('/admin/catalogue/discoveries/discovery-1/reject', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: 'Not offered in this market' }),
    });
  });

  it('parses comparison evidence and restricts recorded evidence class to admin-configured', async () => {
    request.mockResolvedValueOnce(comparison);
    expect(await fetchProviderComparison('product/1')).toEqual(comparison);
    expect(request).toHaveBeenCalledWith('/admin/catalogue/products/product%2F1/provider-comparison');
    const unavailableComparison = {
      ...comparison,
      providers: [{
        ...comparison.providers[0],
        cost: {
          ...comparison.providers[0].cost,
          amount: null,
          evidence_class: 'UNAVAILABLE',
          source_reference: null,
        },
        margin: { amount: null, currency: null, classification: 'UNAVAILABLE' },
      }],
    };
    request.mockResolvedValueOnce(unavailableComparison);
    expect(await fetchProviderComparison('product-1')).toEqual(unavailableComparison);
    request.mockResolvedValue(undefined);
    await createProviderCostObservation('product-1', {
      variant_id: 'variant-1',
      amount: '400',
      currency: 'NGN',
      evidence_class: 'ADMIN_CONFIGURED',
      source_reference: 'rate-card-7',
      effective_from: '2026-01-01T00:00:00Z',
    });
    expect(request).toHaveBeenLastCalledWith('/admin/catalogue/products/product-1/provider-cost-observations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        variant_id: 'variant-1',
        amount: '400',
        currency: 'NGN',
        evidence_class: 'ADMIN_CONFIGURED',
        source_reference: 'rate-card-7',
        effective_from: '2026-01-01T00:00:00Z',
      }),
    });
    request.mockResolvedValueOnce({ ...comparison, providers: [{ ...comparison.providers[0], margin: { amount: '1', currency: 'NGN', classification: 'SPECULATIVE' } }] });
    await expect(fetchProviderComparison('product-1')).rejects.toThrow('The server returned an unsupported margin classification.');
    request.mockResolvedValueOnce({
      ...comparison,
      providers: [{
        ...comparison.providers[0],
        cost: { ...comparison.providers[0].cost, evidence_class: 'SPECULATIVE' },
      }],
    });
    await expect(fetchProviderComparison('product-1')).rejects.toThrow('The server returned an unsupported cost evidence class.');
  });
});
