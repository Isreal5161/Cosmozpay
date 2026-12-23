import { beforeEach, describe, expect, it, vi } from 'vitest';
import { requestAdminApi } from './adminAuth';
import {
  createPrice,
  fetchProducts,
  fetchSyncCapabilities,
  triggerSync,
  updateVariantAvailability,
  type SellingPrice,
} from './adminCatalogue';

vi.mock('./adminAuth', () => ({ requestAdminApi: vi.fn() }));

const request = vi.mocked(requestAdminApi);

const price: SellingPrice = {
  id: 'price-1',
  product_id: 'product-1',
  product_code: 'airtime-100',
  product_name: 'Airtime 100',
  family_id: 'family-1',
  family_code: 'airtime',
  currency: 'NGN',
  pricing_method: 'fixed_amount',
  fixed_amount: '100.00',
  fixed_fee: null,
  percentage: null,
  rate: null,
  effective_from: '2026-01-01T00:00:00Z',
  effective_until: null,
  is_active: true,
  effective_status: 'current',
  revision: 1,
  evidence_note: null,
  created_by: 'admin-1',
  updated_by: 'admin-1',
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
};

describe('Admin catalogue API client', () => {
  beforeEach(() => request.mockReset());

  it('sends product filters to the real catalogue endpoint and parses the page contract', async () => {
    const product = {
      id: 'product-1',
      family_id: 'family-1',
      family_code: 'airtime',
      family_name: 'Airtime',
      code: 'airtime-100',
      name: 'Airtime 100',
      description: null,
      currency: 'NGN',
      service_mode: 'fixed_package',
      is_active: true,
      sort_order: 1,
      network_identifier: null,
      denomination: null,
      validity_days: null,
      validity_unit: null,
      meter_type: null,
      service_identifier: null,
      card_country: null,
      card_format: null,
      display_metadata: null,
      provider_variant_count: 2,
      selling_price_count: 1,
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
    };
    request.mockResolvedValue({
      items: [product],
      page: 2,
      page_size: 20,
      total: 21,
      total_pages: 2,
    });

    const result = await fetchProducts({
      page: 2,
      page_size: 20,
      family_id: 'family-1',
      is_active: false,
      search: 'airtime 100',
    });

    expect(request).toHaveBeenCalledWith(
      '/admin/catalogue/products?page=2&page_size=20&family_id=family-1&is_active=false&search=airtime+100',
    );
    expect(result.items[0].code).toBe('airtime-100');
    expect(result.total_pages).toBe(2);
  });

  it('rejects malformed response data rather than treating it as an empty catalogue', async () => {
    request.mockResolvedValue({ items: [], page: 1, page_size: '20', total: 0, total_pages: 0 });

    await expect(fetchProducts({ page: 1, page_size: 20 })).rejects.toThrow(
      'The server returned invalid catalogue pagination data.',
    );
  });

  it('preserves the synchronization support flags and reasons returned by the backend', async () => {
    request.mockResolvedValue([
      {
        provider_code: 'aidapay',
        family_code: 'data',
        supported: true,
        implementation_status: 'verified implementation',
        live_api_verified: false,
        reason: null,
        runtime_configuration_ready: true,
        missing_configuration: [],
        configuration_notes: [],
      },
      {
        provider_code: 'vtung',
        family_code: 'data',
        supported: false,
        implementation_status: 'excluded',
        live_api_verified: false,
        reason: 'Adapter catalogue operations are not implemented.',
        runtime_configuration_ready: false,
        missing_configuration: ['VTUNG_API_KEY'],
        configuration_notes: ['Set the provider key in the runtime environment.'],
      },
    ]);

    const result = await fetchSyncCapabilities();

    expect(result.map(({ supported }) => supported)).toEqual([true, false]);
    expect(result[1].runtime_configuration_ready).toBe(false);
    expect(result[1].missing_configuration).toEqual(['VTUNG_API_KEY']);
    expect(request).toHaveBeenCalledWith('/admin/catalogue/sync/capabilities');
  });

  it('rejects malformed runtime configuration readiness data', async () => {
    request.mockResolvedValue([
      {
        provider_code: 'aidapay',
        family_code: 'data',
        supported: true,
        implementation_status: 'verified implementation',
        live_api_verified: false,
        reason: null,
        runtime_configuration_ready: 'yes',
        missing_configuration: [],
        configuration_notes: [],
      },
    ]);

    await expect(fetchSyncCapabilities()).rejects.toThrow(
      'The server returned invalid synchronization capability data.',
    );
  });

  it('posts synchronization to the synchronous Admin endpoint and parses the completed run', async () => {
    request.mockResolvedValue({
      id: 'run-1',
      provider_id: 'provider-1',
      provider_code: 'aidapay',
      provider_name: 'Aidapay',
      product_family_id: 'family-1',
      product_family_code: 'data',
      product_family_name: 'Data',
      trigger_source: 'admin',
      initiated_by: 'admin-1',
      status: 'succeeded',
      started_at: '2026-01-01T00:00:00Z',
      completed_at: '2026-01-01T00:01:00Z',
      added_count: 2,
      updated_count: 1,
      deactivated_count: 0,
      error_summary: null,
      failure_code: null,
    });

    const run = await triggerSync({
      provider_code: 'aidapay',
      family_code: 'data',
      network: 'mtn',
    });

    expect(request).toHaveBeenCalledWith('/admin/catalogue/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider_code: 'aidapay', family_code: 'data', network: 'mtn' }),
    });
    expect(run.status).toBe('succeeded');
    expect(run.deactivated_count).toBe(0);
    expect(run.failure_code).toBeNull();
  });

  it('changes provider-variant availability using the dedicated PATCH endpoint', async () => {
    request.mockResolvedValue({
      id: 'variant-1',
      product_id: 'product-1',
      product_code: 'airtime-100',
      product_name: 'Airtime 100',
      family_id: 'family-1',
      family_code: 'airtime',
      provider_id: 'provider-1',
      provider_code: 'aidapay',
      provider_name: 'Aidapay',
      provider_package_identifier: 'airtime-100-mtn',
      provider_package_name: 'MTN Airtime 100',
      provider_service_identifier: null,
      provider_network_identifier: 'mtn',
      source_metadata: {},
      is_available: false,
      priority: 1,
      last_synced_at: null,
      sync_status: 'succeeded',
      sync_error: null,
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
    });

    const variant = await updateVariantAvailability('variant-1', false);

    expect(request).toHaveBeenCalledWith('/admin/catalogue/variants/variant-1/availability', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ is_available: false }),
    });
    expect(variant.is_available).toBe(false);
  });

  it('posts customer selling prices through the dedicated selling-price endpoint', async () => {
    request.mockResolvedValue(price);

    const result = await createPrice({
      product_id: 'product-1',
      currency: 'NGN',
      pricing_method: 'fixed_amount',
      fixed_amount: '100.00',
      effective_from: '2026-01-01T00:00:00Z',
      effective_until: null,
      evidence_note: 'Admin-approved retail price',
    });

    expect(request).toHaveBeenCalledWith('/admin/catalogue/prices', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        product_id: 'product-1',
        currency: 'NGN',
        pricing_method: 'fixed_amount',
        fixed_amount: '100.00',
        effective_from: '2026-01-01T00:00:00Z',
        effective_until: null,
        evidence_note: 'Admin-approved retail price',
      }),
    });
    expect(result.pricing_method).toBe('fixed_amount');
    expect(result.fixed_amount).toBe('100.00');
  });
});
