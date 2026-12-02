import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { useAdminAuth } from '../auth/AdminAuthContext';
import ProductsPage from './ProductsPage';
import * as catalogue from '../services/adminCatalogue';

vi.mock('../auth/AdminAuthContext', () => ({ useAdminAuth: vi.fn() }));
vi.mock('../services/adminCatalogue', () => ({
  createFamily: vi.fn(),
  createPrice: vi.fn(),
  createProduct: vi.fn(),
  deactivatePrice: vi.fn(),
  fetchCurrentPrice: vi.fn(),
  fetchFamilies: vi.fn(),
  fetchPrices: vi.fn(),
  fetchProducts: vi.fn(),
  fetchSyncCapabilities: vi.fn(),
  fetchSyncRun: vi.fn(),
  fetchSyncRuns: vi.fn(),
  fetchVariants: vi.fn(),
  revisePrice: vi.fn(),
  triggerSync: vi.fn(),
  updateFamily: vi.fn(),
  updateProduct: vi.fn(),
  updateVariantAvailability: vi.fn(),
}));

const adminAuth = vi.mocked(useAdminAuth);
const fetchFamilies = vi.mocked(catalogue.fetchFamilies);
const fetchProducts = vi.mocked(catalogue.fetchProducts);
const fetchPrices = vi.mocked(catalogue.fetchPrices);
const fetchSyncCapabilities = vi.mocked(catalogue.fetchSyncCapabilities);
const fetchSyncRuns = vi.mocked(catalogue.fetchSyncRuns);
const createPrice = vi.mocked(catalogue.createPrice);
const deactivatePrice = vi.mocked(catalogue.deactivatePrice);
const updateProduct = vi.mocked(catalogue.updateProduct);
const triggerSync = vi.mocked(catalogue.triggerSync);
const fetchCurrentPrice = vi.mocked(catalogue.fetchCurrentPrice);
const updateFamily = vi.mocked(catalogue.updateFamily);
const updateVariantAvailability = vi.mocked(catalogue.updateVariantAvailability);

const family: catalogue.ProductFamily = {
  id: 'family-1',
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
  id: 'product-1',
  family_id: family.id,
  family_code: family.code,
  family_name: family.name,
  code: 'airtime-100',
  name: 'Airtime 100',
  description: 'One hundred units',
  currency: 'NGN',
  service_mode: 'fixed_package',
  is_active: true,
  sort_order: 1,
  network_identifier: 'mtn',
  denomination: '100',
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
  evidence_note: null,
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
  provider_name: 'Aidapay',
  provider_package_identifier: 'airtime-100-mtn',
  provider_package_name: 'MTN Airtime 100',
  provider_service_identifier: null,
  provider_network_identifier: 'mtn',
  source_metadata: { display_name: 'MTN Airtime' },
  is_available: true,
  priority: 1,
  last_synced_at: '2026-01-01T00:00:00Z',
  sync_status: 'succeeded',
  sync_error: null,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
};

const syncRun: catalogue.SyncRun = {
  id: 'run-1',
  provider_id: 'provider-1',
  provider_code: 'aidapay',
  provider_name: 'Aidapay',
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
};

const capabilities: catalogue.SyncCapability[] = [
  {
    provider_code: 'aidapay',
    family_code: 'data',
    supported: true,
    implementation_status: 'verified implementation',
    live_api_verified: false,
    reason: null,
  },
  {
    provider_code: 'vtung',
    family_code: 'data',
    supported: false,
    implementation_status: 'excluded',
    live_api_verified: false,
    reason: 'Adapter catalogue operations are not implemented.',
  },
];

function page<T>(items: T[], pageNumber = 1): catalogue.AdminPage<T> {
  return { items, page: pageNumber, page_size: 20, total: items.length, total_pages: items.length ? 1 : 0 };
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

describe('Admin product catalogue page', () => {
  beforeEach(() => {
    adminAuth.mockReturnValue(authState());
    fetchFamilies.mockReset().mockResolvedValue(page([family]));
    fetchProducts.mockReset().mockResolvedValue(page([product]));
    fetchPrices.mockReset().mockResolvedValue(page([sellingPrice]));
    fetchSyncCapabilities.mockReset().mockResolvedValue(capabilities);
    fetchSyncRuns.mockReset().mockResolvedValue(page([syncRun]));
    vi.mocked(catalogue.fetchVariants).mockReset().mockResolvedValue(page([]));
    vi.mocked(catalogue.fetchSyncRun).mockReset().mockResolvedValue(syncRun);
    updateProduct.mockReset().mockResolvedValue(product);
    updateFamily.mockReset().mockResolvedValue(family);
    updateVariantAvailability.mockReset().mockResolvedValue(variant);
    createPrice.mockReset().mockResolvedValue(sellingPrice);
    deactivatePrice.mockReset().mockResolvedValue({ ...sellingPrice, is_active: false, effective_status: 'inactive' });
    triggerSync.mockReset().mockResolvedValue(syncRun);
    fetchCurrentPrice.mockReset().mockResolvedValue(sellingPrice);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('renders API-backed products without the old catalogue, provider-price, or banner mocks', async () => {
    renderPage();

    expect(await screen.findByText('airtime-100 · mtn')).toBeTruthy();
    expect(screen.getByText('Airtime 100')).toBeTruthy();
    expect(screen.queryByText('Home Banner Management')).toBeNull();
    expect(screen.queryByText('Backend price')).toBeNull();
    expect(fetchProducts).toHaveBeenCalledWith({
      page: 1,
      page_size: 20,
      family_id: undefined,
      is_active: undefined,
      search: undefined,
    });
  });

  it('submits product edits to the API and refreshes the displayed catalogue', async () => {
    renderPage();
    await screen.findByText('airtime-100 · mtn');
    fireEvent.click(screen.getByRole('button', { name: 'Details / edit' }));

    const dialog = screen.getByRole('dialog', { name: 'Edit Airtime 100' });
    fireEvent.change(within(dialog).getByLabelText('Name'), { target: { value: 'Airtime 100 Updated' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save product' }));

    await waitFor(() => expect(updateProduct).toHaveBeenCalledWith('product-1', expect.objectContaining({
      name: 'Airtime 100 Updated',
      family_id: 'family-1',
      is_active: true,
    })));
    await waitFor(() => expect(fetchProducts).toHaveBeenCalledTimes(2));
  }, 30000);

  it('preserves read access while hiding mutation controls for a read-only role', async () => {
    adminAuth.mockReturnValue(authState('auditor'));
    renderPage();

    expect(await screen.findByText('airtime-100 · mtn')).toBeTruthy();
    expect(screen.getByText('Read-only access')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Add product' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Details / edit' })).toBeNull();
    expect(fetchProducts).toHaveBeenCalled();
  });

  it('updates family activation through the Admin family API', async () => {
    renderPage();
    fireEvent.click(screen.getByRole('tab', { name: 'Families' }));
    await screen.findByText('Mobile airtime');
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));

    const dialog = screen.getByRole('dialog', { name: 'Edit Airtime' });
    fireEvent.click(within(dialog).getByLabelText('Family is active'));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save family' }));

    await waitFor(() => expect(updateFamily).toHaveBeenCalledWith('family-1', expect.objectContaining({
      name: 'Airtime',
      is_active: false,
    })));
  }, 30000);

  it('updates provider-variant availability without presenting catalogue metadata as verified cost', async () => {
    vi.mocked(catalogue.fetchVariants).mockResolvedValue(page([variant]));
    renderPage();
    fireEvent.click(screen.getByRole('tab', { name: 'Provider variants' }));

    expect(await screen.findByText('MTN Airtime 100')).toBeTruthy();
    expect(screen.getByText('Provider mappings indicate availability, not verified acquisition costs.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Mark unavailable' }));

    await waitFor(() => expect(updateVariantAvailability).toHaveBeenCalledWith('variant-1', false));
  }, 30000);

  it('offers only backend-supported synchronization choices and submits the selected capability', async () => {
    renderPage();
    fireEvent.click(screen.getByRole('tab', { name: 'Synchronization' }));

    expect(await screen.findByText('Adapter catalogue operations are not implemented.')).toBeTruthy();
    const capabilitySelect = screen.getByLabelText('Supported provider / family');
    expect(within(capabilitySelect).queryByRole('option', { name: 'vtung · data' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Run synchronization' }));

    await waitFor(() => expect(triggerSync).toHaveBeenCalledWith({
      provider_code: 'aidapay',
      family_code: 'data',
      network: null,
    }));
    expect(await screen.findByText('Catalogue synchronization finished with status: succeeded.')).toBeTruthy();
  }, 30000);

  it('creates a selling price through its dedicated API and keeps it separate from provider cost evidence', async () => {
    renderPage();
    fireEvent.click(screen.getByRole('tab', { name: 'Selling prices' }));
    await screen.findByRole('button', { name: 'Add selling price' });
    expect(screen.getByText(/Open-ended/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Add selling price' }));

    const dialog = screen.getByRole('dialog', { name: 'Add selling price' });
    fireEvent.change(within(dialog).getByLabelText('Product'), { target: { value: product.id } });
    fireEvent.change(within(dialog).getByLabelText('Amount'), { target: { value: '175.00' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create price' }));

    await waitFor(() => expect(createPrice).toHaveBeenCalledWith(expect.objectContaining({
      product_id: product.id,
      currency: 'NGN',
      pricing_method: 'fixed_amount',
      fixed_amount: '175.00',
      effective_until: null,
    })));
  });

  it('rejects invalid effective ranges before sending a selling-price mutation', async () => {
    renderPage();
    fireEvent.click(screen.getByRole('tab', { name: 'Selling prices' }));
    await screen.findByRole('button', { name: 'Add selling price' });
    fireEvent.click(screen.getByRole('button', { name: 'Add selling price' }));

    const dialog = screen.getByRole('dialog', { name: 'Add selling price' });
    fireEvent.change(within(dialog).getByLabelText('Product'), { target: { value: product.id } });
    fireEvent.change(within(dialog).getByLabelText('Amount'), { target: { value: '175.00' } });
    fireEvent.change(within(dialog).getByLabelText('Effective from'), { target: { value: '2026-06-01T00:00' } });
    fireEvent.change(within(dialog).getByLabelText('Effective until (optional)'), { target: { value: '2026-06-01T00:00' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create price' }));

    expect(await within(dialog).findByText('Effective until must be later than effective from.')).toBeTruthy();
    expect(createPrice).not.toHaveBeenCalled();
  }, 30000);

  it('deactivates an active selling price while retaining its history', async () => {
    vi.stubGlobal('confirm', vi.fn(() => true));
    renderPage();
    fireEvent.click(screen.getByRole('tab', { name: 'Selling prices' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Deactivate' }));

    await waitFor(() => expect(deactivatePrice).toHaveBeenCalledWith('price-1'));
    expect(await screen.findByText('Selling price deactivated; its historical record is preserved.')).toBeTruthy();
  }, 30000);

  it('loads the current applicable selling price using the product and currency', async () => {
    renderPage();
    await screen.findByText('airtime-100 · mtn');
    fireEvent.click(screen.getByRole('button', { name: 'Current price' }));

    const dialog = screen.getByRole('dialog', { name: 'Current price · Airtime 100' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Load current price' }));

    await waitFor(() => expect(fetchCurrentPrice).toHaveBeenCalledWith('product-1', 'NGN'));
    expect(await within(dialog).findByText('NGN 100.00')).toBeTruthy();
  });
});
