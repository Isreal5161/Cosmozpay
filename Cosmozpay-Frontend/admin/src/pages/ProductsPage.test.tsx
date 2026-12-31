import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { useAdminAuth } from '../auth/AdminAuthContext';
import ProductsPage from './ProductsPage';
import * as catalogue from '../services/adminCatalogue';
import * as operations from '../services/adminProviderOperations';

vi.mock('../auth/AdminAuthContext', () => ({ useAdminAuth: vi.fn() }));
vi.mock('../services/adminCatalogue', () => ({
  createPrice: vi.fn(),
  createProduct: vi.fn(),
  fetchFamilies: vi.fn(),
  fetchPrices: vi.fn(),
  fetchProducts: vi.fn(),
  fetchSyncCapabilities: vi.fn(),
  fetchSyncRuns: vi.fn(),
  fetchVariants: vi.fn(),
  revisePrice: vi.fn(),
  triggerSync: vi.fn(),
  updateProduct: vi.fn(),
}));
vi.mock('../services/adminProviderOperations', () => ({
  fetchDiscoveries: vi.fn(),
  fetchProviderComparison: vi.fn(),
  fetchProviderSetup: vi.fn(),
  mapDiscovery: vi.fn(),
}));

const adminAuth = vi.mocked(useAdminAuth);
const fetchFamilies = vi.mocked(catalogue.fetchFamilies);
const fetchPrices = vi.mocked(catalogue.fetchPrices);
const fetchProducts = vi.mocked(catalogue.fetchProducts);
const fetchSyncCapabilities = vi.mocked(catalogue.fetchSyncCapabilities);
const fetchSyncRuns = vi.mocked(catalogue.fetchSyncRuns);
const fetchVariants = vi.mocked(catalogue.fetchVariants);
const createPrice = vi.mocked(catalogue.createPrice);
const createProduct = vi.mocked(catalogue.createProduct);
const revisePrice = vi.mocked(catalogue.revisePrice);
const triggerSync = vi.mocked(catalogue.triggerSync);
const updateProduct = vi.mocked(catalogue.updateProduct);
const fetchProviderComparison = vi.mocked(operations.fetchProviderComparison);
const fetchDiscoveries = vi.mocked(operations.fetchDiscoveries);
const fetchProviderSetup = vi.mocked(operations.fetchProviderSetup);
const mapDiscovery = vi.mocked(operations.mapDiscovery);

const family: catalogue.ProductFamily = {
  id: 'family-airtime',
  code: 'airtime',
  name: 'Airtime',
  description: 'Mobile airtime',
  is_active: true,
  sort_order: 1,
  product_count: 1,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
};

const product: catalogue.CustomerProduct = {
  id: 'product-airtime-100',
  family_id: family.id,
  family_code: family.code,
  family_name: family.name,
  code: 'airtime-100',
  name: 'MTN 100',
  description: 'Customer airtime product',
  currency: 'NGN',
  service_mode: 'fixed_package',
  is_active: true,
  sort_order: 1,
  network_identifier: 'MTN',
  denomination: '100',
  validity_days: null,
  validity_unit: null,
  meter_type: null,
  service_identifier: null,
  card_country: null,
  card_format: null,
  display_metadata: null,
  provider_variant_count: 1,
  selling_price_count: 1,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
};

const sellingPrice: catalogue.SellingPrice = {
  id: 'price-1',
  product_id: product.id,
  product_code: product.code,
  product_name: product.name,
  family_id: family.id,
  family_code: family.code,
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
  evidence_note: 'Approved customer price',
  created_by: 'admin-1',
  updated_by: 'admin-1',
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
};

const variant: catalogue.ProviderVariant = {
  id: 'variant-1',
  product_id: product.id,
  product_code: product.code,
  product_name: product.name,
  family_id: family.id,
  family_code: family.code,
  provider_id: 'provider-1',
  provider_code: 'aidapay',
  provider_name: 'AidaPay',
  provider_package_identifier: 'airtime-mtn-100',
  provider_package_name: 'MTN 100',
  provider_service_identifier: null,
  provider_network_identifier: 'mtn',
  source_metadata: { apiKey: 'must-not-be-rendered' },
  is_available: true,
  priority: 1,
  last_synced_at: '2026-01-01T00:00:00Z',
  sync_status: 'succeeded',
  sync_error: null,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
};

const providerComparison: operations.ProviderComparison = {
  product: {
    id: product.id,
    code: product.code,
    name: product.name,
    currency: 'NGN',
    selling_price: {
      amount: '100.00',
      currency: 'NGN',
      pricing_method: 'fixed_amount',
      effective_from: '2026-01-01T00:00:00Z',
    },
  },
  providers: [{
    provider_id: 'provider-1',
    provider_code: 'aidapay',
    provider_name: 'AidaPay',
    variant_id: 'variant-1',
    provider_product_identifier: 'airtime-mtn-100',
    provider_catalogue_value: '450.00',
    provider_catalogue_currency: 'NGN',
    is_available: true,
    cost: null,
    margin: {
      amount: null,
      currency: 'NGN',
      classification: 'UNAVAILABLE',
    },
  }],
};

const discovery: operations.CatalogueDiscovery = {
  id: 'discovery-glo',
  provider_id: 'provider-1',
  provider_code: 'aidapay',
  provider_name: 'AidaPay',
  family_id: family.id,
  family_code: 'airtime',
  provider_package_identifier: 'glo-airtime',
  provider_package_name: 'Airtime Glo',
  provider_service_identifier: null,
  provider_network_identifier: 'glo',
  service_mode: 'fixed_package',
  network_identifier: 'glo',
  currency: 'NGN',
  denomination: '100',
  validity_days: null,
  card_country: null,
  card_format: null,
  source_metadata: {
    provider_reported_catalogue_price: '450.00',
    provider_reported_currency: 'NGN',
  },
  is_available: true,
  status: 'awaiting_review',
  mapped_product_id: null,
  first_seen_at: '2026-01-01T00:00:00Z',
  last_seen_at: '2026-01-01T00:00:00Z',
};

const providerSetup: operations.ProviderSetupResponse = {
  providers: [{
    id: 'provider-1',
    code: 'aidapay',
    name: 'AidaPay',
    category: 'VTU',
    status: 'active',
    is_active: true,
    environment: 'production',
    supported_categories: ['Airtime', 'Data'],
    catalogue_categories: ['airtime', 'data'],
    connection_test_supported: true,
    health_status: 'healthy',
    connection_evidence_current: true,
    last_checked_at: '2026-01-01T00:00:00Z',
    last_successful_check_at: '2026-01-01T00:00:00Z',
    last_failed_check_at: null,
    last_catalogue_sync_at: '2026-01-01T00:00:00Z',
    last_catalogue_sync_status: 'succeeded',
    runtime_configuration_ready: true,
    production_endpoint_validated: true,
    production_readiness_ready: true,
    catalogue_retrieval_ready: true,
    catalogue_sync_eligible: true,
    activation_supported: true,
    partner_approval_required: false,
    sandbox_fallback_blocked: true,
    unsupported_integration: false,
    missing_configuration: [],
    configuration_notes: [],
  }],
  service_integrations: [],
};

const syncRun: catalogue.SyncRun = {
  id: 'run-1',
  provider_id: 'provider-1',
  provider_code: 'aidapay',
  provider_name: 'AidaPay',
  product_family_id: family.id,
  product_family_code: family.code,
  product_family_name: family.name,
  trigger_source: 'admin',
  initiated_by: 'admin-1',
  status: 'succeeded',
  started_at: '2026-01-01T00:00:00Z',
  completed_at: '2026-01-01T00:01:00Z',
  added_count: 1,
  updated_count: 0,
  deactivated_count: 0,
  error_summary: null,
  failure_code: null,
};

const capabilities: catalogue.SyncCapability[] = [
  {
    provider_code: 'aidapay',
    family_code: 'airtime',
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
    family_code: 'airtime',
    supported: false,
    implementation_status: 'excluded',
    live_api_verified: false,
    reason: 'Adapter catalogue operations are not implemented.',
    runtime_configuration_ready: false,
    missing_configuration: [],
    configuration_notes: [],
  },
  {
    provider_code: 'vtugate',
    family_code: 'airtime',
    supported: true,
    implementation_status: 'verified implementation',
    live_api_verified: false,
    reason: null,
    runtime_configuration_ready: true,
    missing_configuration: [],
    configuration_notes: [],
  },
  {
    provider_code: 'sogo',
    family_code: 'gift_cards',
    supported: true,
    implementation_status: 'verified implementation',
    live_api_verified: false,
    reason: null,
    runtime_configuration_ready: true,
    missing_configuration: [],
    configuration_notes: [],
  },
  {
    provider_code: 'clubconnect',
    family_code: 'data',
    supported: false,
    implementation_status: 'response contract deferred',
    live_api_verified: false,
    reason: 'ClubKonnect catalogue synchronization is deferred.',
    runtime_configuration_ready: false,
    missing_configuration: [],
    configuration_notes: [],
  },
];

function page<T>(items: T[], pageNumber = 1): catalogue.AdminPage<T> {
  return {
    items,
    page: pageNumber,
    page_size: 100,
    total: items.length,
    total_pages: items.length ? 1 : 0,
  };
}

function authState(role = 'admin'): ReturnType<typeof useAdminAuth> {
  return {
    admin: { id: 'admin-1', role, status: 'active', is_active: true },
    isAuthenticated: true,
    isInitializing: false,
    login: vi.fn(async () => false),
    verifyMfa: vi.fn(async () => undefined),
    logout: vi.fn(async () => undefined),
    refreshSession: vi.fn(async () => undefined),
  };
}

function renderPage() {
  return render(<MemoryRouter><ProductsPage /></MemoryRouter>);
}

describe('Admin Products experience', () => {
  beforeEach(() => {
    adminAuth.mockReturnValue(authState());
    fetchFamilies.mockReset().mockResolvedValue(page([family]));
    fetchProducts.mockReset().mockResolvedValue(page([product]));
    fetchVariants.mockReset().mockResolvedValue(page([variant]));
    fetchPrices.mockReset().mockResolvedValue(page([sellingPrice]));
    fetchSyncCapabilities.mockReset().mockResolvedValue(capabilities);
    fetchSyncRuns.mockReset().mockResolvedValue(page([syncRun]));
    updateProduct.mockReset().mockResolvedValue(product);
    revisePrice.mockReset().mockResolvedValue(sellingPrice);
    createPrice.mockReset().mockResolvedValue(sellingPrice);
    triggerSync.mockReset().mockResolvedValue(syncRun);
    fetchProviderComparison.mockReset().mockResolvedValue(providerComparison);
    fetchDiscoveries.mockReset().mockResolvedValue(page([]));
    fetchProviderSetup.mockReset().mockResolvedValue(providerSetup);
    createProduct.mockReset().mockResolvedValue(product);
    mapDiscovery.mockReset().mockResolvedValue(undefined);
  });

  afterEach(() => cleanup());

  it('shows familiar default categories and real catalogue data in the primary price table', async () => {
    renderPage();

    for (const label of ['Airtime', 'Data', 'Electricity', 'TV', 'Education', 'Gift Cards', 'Others']) {
      expect(screen.getByRole('button', { name: `Products category ${label}` })).toBeTruthy();
    }

    expect(await screen.findByText('MTN 100')).toBeTruthy();
    expect(await screen.findByText('₦450.00')).toBeTruthy();
    expect(screen.getByText('₦100.00')).toBeTruthy();
    expect(screen.getByText('Active')).toBeTruthy();
    expect(screen.queryByRole('tab', { name: 'Families' })).toBeNull();
  });

  it.each([
    ['Airtime', 'airtime', 'Airtime'],
    ['Data', 'data', 'Data'],
    ['Electricity', 'electricity', 'Electricity'],
    ['TV', 'tv', 'TV and Cable'],
    ['Education', 'education', 'Education'],
    ['Gift Cards', 'gift_cards', 'Gift Cards'],
  ])('organizes actual %s family records under the familiar category', async (label, code, name) => {
    const categoryFamily = { ...family, id: `family-${code}`, code, name };
    const categoryProduct = {
      ...product,
      id: `product-${code}`,
      family_id: categoryFamily.id,
      family_code: code,
      family_name: name,
      code: `configured-${code}`,
      name: 'Configured product',
      network_identifier: null,
    };
    fetchFamilies.mockResolvedValue(page([categoryFamily]));
    fetchProducts.mockImplementation(async ({ family_id }) => (
      page(family_id === categoryFamily.id ? [categoryProduct] : [])
    ));
    fetchVariants.mockResolvedValue(page([]));
    fetchPrices.mockResolvedValue(page([]));

    renderPage();
    fireEvent.click(screen.getByRole('button', { name: `Products category ${label}` }));

    expect(await screen.findByText('Configured product')).toBeTruthy();
  });

  it('keeps all four Airtime and Data networks visible when there are no matching products', async () => {
    fetchProducts.mockResolvedValue(page([]));
    fetchVariants.mockResolvedValue(page([]));
    fetchPrices.mockResolvedValue(page([]));
    renderPage();

    await screen.findByText(/No airtime products mapped/);
    fireEvent.click(screen.getByRole('button', { name: 'Products category Data' }));

    await screen.findByText(/No data products mapped for these networks/);
    for (const network of ['MTN', 'Airtel', 'Glo', '9mobile']) {
      expect(screen.getByRole('button', { name: network })).toBeTruthy();
    }
  });

  it('filters actual Data plans by network without hiding the other network choices', async () => {
    const dataFamily = { ...family, id: 'family-data', code: 'data', name: 'Data' };
    const dataProduct = {
      ...product,
      id: 'product-data-mtn',
      family_id: dataFamily.id,
      family_code: dataFamily.code,
      family_name: dataFamily.name,
      code: 'mtn-1gb',
      name: 'MTN 1GB',
      network_identifier: 'MTN',
    };
    const dataVariant = {
      ...variant,
      id: 'variant-data-mtn',
      product_id: dataProduct.id,
      product_code: dataProduct.code,
      product_name: dataProduct.name,
      family_id: dataFamily.id,
      family_code: dataFamily.code,
      provider_network_identifier: 'mtn-data',
    };
    fetchFamilies.mockResolvedValue(page([dataFamily]));
    fetchProducts.mockResolvedValue(page([dataProduct]));
    fetchVariants.mockResolvedValue(page([dataVariant]));
    fetchPrices.mockResolvedValue(page([{ ...sellingPrice, product_id: dataProduct.id, product_code: dataProduct.code, product_name: dataProduct.name, family_id: dataFamily.id, family_code: dataFamily.code }]));

    renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'Products category Data' }));

    expect(await screen.findByText('MTN 1GB')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Airtel' }));
    await screen.findByText(/No data products mapped for Airtel/);
    for (const network of ['MTN', 'Airtel', 'Glo', '9mobile']) {
      expect(screen.getByRole('button', { name: network })).toBeTruthy();
    }
  });

  it('never labels a product available when its provider mapping is missing', async () => {
    fetchVariants.mockResolvedValue(page([]));
    renderPage();

    expect((await screen.findAllByText('No provider mapping')).length).toBeGreaterThan(0);
    expect(screen.getByText('Unavailable')).toBeTruthy();
    expect(screen.queryByText('Available')).toBeNull();
  });

  it('does not label a mapping from an unsupported provider as available', async () => {
    fetchVariants.mockResolvedValue(page([{
      ...variant,
      provider_code: 'vtung',
      is_available: true,
      sync_status: 'succeeded',
    }]));
    renderPage();

    expect(await screen.findByText('Unavailable')).toBeTruthy();
    expect(screen.getByText('No available mapping from a supported provider')).toBeTruthy();
  });

  it('saves customer price changes as backend revisions and keeps the configured currency', async () => {
    renderPage();
    await screen.findByText('MTN 100');
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));

    const dialog = screen.getByRole('dialog', { name: 'Edit product · MTN 100' });
    const amount = within(dialog).getByLabelText('CosmozPay Selling Price (₦)');
    fireEvent.change(amount, { target: { value: '125.00' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save Selling Price' }));

    await waitFor(() => expect(revisePrice).toHaveBeenCalledWith(
      sellingPrice.id,
      expect.objectContaining({
        currency: 'NGN',
        pricing_method: 'fixed_amount',
        fixed_amount: '125.00',
        effective_until: null,
      }),
    ));
    expect(await screen.findByText(/Customer selling price saved for MTN 100/)).toBeTruthy();
  });

  it('creates a price only from the product currency supplied by the catalogue', async () => {
    fetchPrices.mockResolvedValue(page([]));
    renderPage();
    await screen.findByText('MTN 100');
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));

    const dialog = screen.getByRole('dialog', { name: 'Edit product · MTN 100' });
    expect(within(dialog).getByDisplayValue('NGN')).toBeTruthy();
    fireEvent.change(within(dialog).getByLabelText('CosmozPay Selling Price (₦)'), { target: { value: '125.00' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save Selling Price' }));

    await waitFor(() => expect(createPrice).toHaveBeenCalledWith(
      expect.objectContaining({
        product_id: product.id,
        currency: 'NGN',
        pricing_method: 'fixed_amount',
        fixed_amount: '125.00',
      }),
    ));
  });

  it('loads discovered provider products when the customer catalogue is empty', async () => {
    fetchProducts.mockResolvedValue(page([]));
    fetchVariants.mockResolvedValue(page([]));
    fetchPrices.mockResolvedValue(page([]));
    fetchDiscoveries.mockResolvedValue(page([{
      ...discovery,
      source_metadata: {
        provider_reported_catalogue_price: 450,
        provider_reported_currency: 'NGN',
      },
    }]));
    renderPage();

    expect(await screen.findByText('Airtime Glo')).toBeTruthy();
    expect(screen.getByText('Available from provider')).toBeTruthy();
    expect(screen.getByText('₦450.00')).toBeTruthy();
  });

  it('sets up a discovered product through existing create, map and price operations', async () => {
    fetchProducts.mockResolvedValue(page([]));
    fetchVariants.mockResolvedValue(page([]));
    fetchPrices.mockResolvedValue(page([]));
    fetchDiscoveries.mockResolvedValue(page([discovery]));
    const discoveredProduct = {
      ...product,
      id: 'product-glo',
      code: 'glo-airtime',
      name: 'Airtime Glo',
      network_identifier: 'glo',
    };
    createProduct.mockResolvedValue(discoveredProduct);
    renderPage();

    expect((await screen.findAllByText('Airtime Glo')).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: 'Set up' }));
    const dialog = screen.getByRole('dialog', { name: 'Set up product · Airtime Glo' });
    fireEvent.change(within(dialog).getByLabelText('Customer selling price (₦)'), {
      target: { value: '500.00' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save and make available' }));

    await waitFor(() => expect(createProduct).toHaveBeenCalledWith(
      expect.objectContaining({
        family_id: family.id,
        name: 'Airtime Glo',
        currency: 'NGN',
        network_identifier: 'glo',
      }),
    ));
    expect(mapDiscovery).toHaveBeenCalledWith(discovery.id, { product_id: discoveredProduct.id });
    expect(createPrice).toHaveBeenCalledWith(
      expect.objectContaining({
        product_id: discoveredProduct.id,
        fixed_amount: '500.00',
      }),
    );
  });

  it('reuses an existing matching customer product instead of creating a duplicate', async () => {
    const existing = {
      ...product,
      id: 'product-glo-existing',
      code: 'glo-airtime',
      name: 'Airtime Glo',
      network_identifier: 'glo',
      denomination: '100',
    };
    fetchProducts.mockResolvedValue(page([existing]));
    fetchVariants.mockResolvedValue(page([]));
    fetchPrices.mockResolvedValue(page([]));
    fetchDiscoveries.mockResolvedValue(page([discovery]));
    renderPage();

    expect((await screen.findAllByText('Airtime Glo')).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: 'Set up' }));
    const dialog = screen.getByRole('dialog', { name: 'Set up product · Airtime Glo' });
    fireEvent.change(within(dialog).getByLabelText('Customer selling price (₦)'), {
      target: { value: '500.00' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save and make available' }));

    await waitFor(() => expect(mapDiscovery).toHaveBeenCalledWith(discovery.id, {
      product_id: existing.id,
    }));
    expect(createProduct).not.toHaveBeenCalled();
  });

  it('searches products and providers in the catalogue', async () => {
    renderPage();
    await screen.findByText('MTN 100');
    fireEvent.change(screen.getByPlaceholderText('Search products or providers'), {
      target: { value: 'AidaPay' },
    });
    expect((await screen.findAllByText('AidaPay')).length).toBeGreaterThan(0);
    fireEvent.change(screen.getByPlaceholderText('Search products or providers'), {
      target: { value: 'not-a-real-product' },
    });
    expect(await screen.findByText(/No airtime products mapped/)).toBeTruthy();
  });

  it('shows provider price and difference in the edit drawer without making provider price editable', async () => {
    renderPage();
    await screen.findByText('MTN 100');
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));

    const dialog = screen.getByRole('dialog', { name: 'Edit product · MTN 100' });
    expect(within(dialog).getByText('Provider-reported catalogue value, not acquisition cost')).toBeTruthy();
    expect(within(dialog).getByText('Difference from provider price')).toBeTruthy();

    const amount = within(dialog).getByLabelText('CosmozPay Selling Price (₦)');
    fireEvent.change(amount, { target: { value: '125.00' } });
    expect(within(dialog).getByText('-₦325.00')).toBeTruthy();

    fireEvent.click(within(dialog).getByRole('tab', { name: 'Provider Pricing' }));
    expect(within(dialog).getByText('Prices are fetched automatically from the selected provider.')).toBeTruthy();
  });

  it('displays verified acquisition cost as the gross-margin base', async () => {
    fetchProviderComparison.mockResolvedValue({
      ...providerComparison,
      providers: [{
        ...providerComparison.providers[0],
        cost: {
          amount: '400.00',
          currency: 'NGN',
          evidence_class: 'VERIFIED_CONTRACTUAL',
          source_reference: 'contract-1',
          effective_from: '2026-01-01T00:00:00Z',
          observed_at: '2026-01-02T00:00:00Z',
          expires_at: null,
        },
      }],
    });
    renderPage();
    await screen.findByText('MTN 100');
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));

    const dialog = screen.getByRole('dialog', { name: 'Edit product · MTN 100' });
    const amount = within(dialog).getByLabelText('CosmozPay Selling Price (₦)');
    fireEvent.change(amount, { target: { value: '500.00' } });
    expect(within(dialog).getByText('Gross margin against verified acquisition cost')).toBeTruthy();
    expect(within(dialog).getByText('₦100.00')).toBeTruthy();
  });

  it('requires confirmation before disabling customer availability', async () => {
    renderPage();
    await screen.findByText('MTN 100');
    fireEvent.click(screen.getByRole('button', { name: 'Disable MTN 100' }));

    expect(updateProduct).not.toHaveBeenCalled();
    const dialog = screen.getByRole('dialog', { name: 'Disable customer availability?' });
    expect(within(dialog).getByText(/provider mapping, configured selling price, and history will remain unchanged/)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Disable product' }));

    await waitFor(() => expect(updateProduct).toHaveBeenCalledWith(product.id, { is_active: false }));
    expect(await screen.findByText('MTN 100 disabled.')).toBeTruthy();
  });

  it('enables a disabled customer product through the Admin product API', async () => {
    fetchProducts.mockResolvedValue(page([{ ...product, is_active: false }]));
    renderPage();
    await screen.findByText('MTN 100');
    fireEvent.click(screen.getByRole('button', { name: 'Enable MTN 100' }));

    await waitFor(() => expect(updateProduct).toHaveBeenCalledWith(product.id, { is_active: true }));
  });

  it('keeps product/provider details available to read-only admins but hides mutations', async () => {
    adminAuth.mockReturnValue(authState('auditor'));
    renderPage();
    await screen.findByText('MTN 100');

    expect(screen.getByText('Read-only access')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Disable MTN 100' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Details' }));

    const dialog = screen.getByRole('dialog', { name: 'Product details · MTN 100' });
    expect(within(dialog).getByText('Provider mappings')).toBeTruthy();
    expect(within(dialog).getByRole('link', { name: 'provider-cost records' })).toBeTruthy();
    expect(within(dialog).queryByText('must-not-be-rendered')).toBeNull();
  });

  it('keeps provider sync secondary and offers only backend-supported capabilities', async () => {
    renderPage();
    await screen.findByText('MTN 100');
    fireEvent.click(screen.getByRole('button', { name: 'Provider details and synchronization' }));

    const capabilitySelect = await screen.findByLabelText('Provider sync capability');
    expect(within(capabilitySelect).getByRole('option', { name: 'AidaPay · airtime' })).toBeTruthy();
    expect(within(capabilitySelect).queryByRole('option', { name: 'vtung · airtime' })).toBeNull();
    expect(await screen.findByText('Adapter catalogue operations are not implemented.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Run provider sync' }));

    await waitFor(() => expect(triggerSync).toHaveBeenCalledWith({
      provider_code: 'aidapay',
      family_code: 'airtime',
      network: null,
    }));
  });

  it('blocks provider synchronization and explains missing runtime configuration', async () => {
    fetchSyncCapabilities.mockResolvedValue([
      {
        ...capabilities[0],
        runtime_configuration_ready: false,
        missing_configuration: ['AIDAPAY_API_KEY', 'AIDAPAY_BASE_URL'],
      },
    ]);
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'Provider details and synchronization' }));

    expect(await screen.findByText(/Sync is blocked before any provider request/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Run provider sync' }).hasAttribute('disabled')).toBe(true);
    expect(triggerSync).not.toHaveBeenCalled();
  });

  it('displays Sogo gift-card capability and ClubKonnect using their familiar names', async () => {
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'Products category Gift Cards' }));
    fireEvent.click(screen.getByRole('button', { name: 'Provider details and synchronization' }));

    expect(await screen.findByText('Sogo')).toBeTruthy();
    expect(screen.getByText('Adapter: verified implementation')).toBeTruthy();
    expect(screen.getByText('Live API verification: Not verified')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Products category Data' }));
    fireEvent.click(screen.getByRole('button', { name: 'Provider details and synchronization' }));
    expect(await screen.findByText('ClubKonnect')).toBeTruthy();
  });

  it('shows failed synchronization as an error with the provider identity and reason', async () => {
    const failedRun = {
      ...syncRun,
      provider_id: null,
      status: 'failed',
      error_summary: 'configured provider record was not found',
      added_count: 0,
    };
    fetchSyncRuns.mockResolvedValue(page([failedRun]));
    triggerSync.mockResolvedValue(failedRun);
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'Provider details and synchronization' }));

    expect((await screen.findAllByText('AidaPay')).length).toBeGreaterThan(0);
    expect(screen.getByText('Failed')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Run provider sync' }));

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('This provider has not been configured yet.');
    const diagnostics = screen.getAllByText('Diagnostic details');
    fireEvent.click(diagnostics[0]);
    expect(diagnostics[0].closest('details')?.open).toBe(true);
    expect(screen.queryByText(/Catalogue sync completed/)).toBeNull();
    expect(triggerSync).toHaveBeenCalledWith({
      provider_code: 'aidapay',
      family_code: 'airtime',
      network: null,
    });
  });

  it('shows API errors instead of substituting catalogue or price mocks', async () => {
    fetchProducts.mockRejectedValue(new Error('Catalogue service unavailable'));
    renderPage();

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Products could not be loaded. Refresh and try again.');
    expect(alert.textContent).toContain('Catalogue service unavailable');
    expect(screen.queryByText('MTN 100')).toBeNull();
    expect(screen.getAllByText(/Products could not be loaded/).length).toBeGreaterThan(0);
  });
});
