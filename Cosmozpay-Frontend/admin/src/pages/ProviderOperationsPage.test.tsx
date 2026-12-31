import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { useAdminAuth } from '../auth/AdminAuthContext';
import * as catalogue from '../services/adminCatalogue';
import * as operations from '../services/adminProviderOperations';
import ProviderOperationsPage from './ProviderOperationsPage';

vi.mock('../auth/AdminAuthContext', () => ({ useAdminAuth: vi.fn() }));
vi.mock('../services/adminCatalogue', () => ({
  fetchFamilies: vi.fn(),
  fetchProducts: vi.fn(),
  triggerSync: vi.fn(),
}));
vi.mock('../services/adminProviderOperations', () => ({
  activateProvider: vi.fn(),
  createProvider: vi.fn(),
  configureProviderEnvironment: vi.fn(),
  createProviderCostObservation: vi.fn(),
  deactivateProvider: vi.fn(),
  attestSogoPartnerApproval: vi.fn(),
  fetchDiscoveries: vi.fn(),
  fetchProviderComparison: vi.fn(),
  fetchProviderSetup: vi.fn(),
  initializeProviderIdentities: vi.fn(),
  mapDiscovery: vi.fn(),
  rejectDiscovery: vi.fn(),
  testProviderConnection: vi.fn(),
}));

const auth = vi.mocked(useAdminAuth);
const fetchFamilies = vi.mocked(catalogue.fetchFamilies);
const fetchProducts = vi.mocked(catalogue.fetchProducts);
const triggerSync = vi.mocked(catalogue.triggerSync);
const createProvider = vi.mocked(operations.createProvider);
const configureProviderEnvironment = vi.mocked(operations.configureProviderEnvironment);
const attestSogoPartnerApproval = vi.mocked(operations.attestSogoPartnerApproval);
const activateProvider = vi.mocked(operations.activateProvider);
const deactivateProvider = vi.mocked(operations.deactivateProvider);
const fetchProviderSetup = vi.mocked(operations.fetchProviderSetup);
const initializeProviderIdentities = vi.mocked(operations.initializeProviderIdentities);
const fetchDiscoveries = vi.mocked(operations.fetchDiscoveries);
const mapDiscovery = vi.mocked(operations.mapDiscovery);
const createProviderCostObservation = vi.mocked(operations.createProviderCostObservation);
const fetchProviderComparison = vi.mocked(operations.fetchProviderComparison);
const testProviderConnection = vi.mocked(operations.testProviderConnection);

const family: catalogue.ProductFamily = {
  id: 'family-1', code: 'data', name: 'Data', description: null, is_active: true,
  sort_order: 1, product_count: 1, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z',
};
const product: catalogue.CustomerProduct = {
  id: 'product-1', family_id: family.id, family_code: family.code, family_name: family.name,
  code: 'data-1gb', name: '1 GB Data', description: null, currency: 'NGN',
  service_mode: 'fixed_package', is_active: true, sort_order: 1, network_identifier: 'mtn',
  denomination: '1GB', validity_days: 30, validity_unit: 'days', meter_type: null,
  service_identifier: null, card_country: null, card_format: null, display_metadata: null,
  provider_variant_count: 1, selling_price_count: 1, created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
};
const providerId = 'provider-1';
const provider: operations.ProviderSetup = {
  id: providerId, code: 'orbit', name: 'Orbit', category: 'telecom', status: 'configured',
  is_active: true, environment: 'sandbox', supported_categories: ['data'],
  catalogue_categories: ['data'], connection_test_supported: false, health_status: null,
  last_checked_at: null, last_successful_check_at: null, last_failed_check_at: null,
  last_catalogue_sync_at: null, last_catalogue_sync_status: null,
  runtime_configuration_ready: false, missing_configuration: ['Runtime endpoint'],
  production_endpoint_validated: false,
  production_readiness_ready: false,
  catalogue_retrieval_ready: false,
  activation_supported: false,
  partner_approval_required: false,
  sandbox_fallback_blocked: true,
  unsupported_integration: false,
  configuration_notes: ['Set up secrets in the approved environment'],
};
const serviceIntegrations: operations.ServiceIntegrationSetup[] = [
  {
    code: 'flutterwave', name: 'Flutterwave', area: 'Payments', implementation_status: 'implemented',
    configuration_ready: true, missing_configuration: [], capabilities: ['Payment initialization and verification'],
    unavailable_capabilities: [], connection_test_supported: true,
    configuration_notes: ['Configuration presence does not verify authentication.'],
  },
  {
    code: 'termii', name: 'Termii', area: 'SMS', implementation_status: 'unavailable',
    configuration_ready: true, missing_configuration: [], capabilities: [],
    unavailable_capabilities: ['SMS delivery'], connection_test_supported: false,
    configuration_notes: ['No concrete provider adapter is wired into the backend.'],
  },
];
const discovery: operations.CatalogueDiscovery = {
  id: 'discovery-1', provider_id: providerId, provider_code: provider.code, provider_name: provider.name,
  family_id: family.id, family_code: family.code, provider_package_identifier: 'pkg-1',
  provider_package_name: '1 GB', provider_service_identifier: null, provider_network_identifier: 'mtn',
  service_mode: 'fixed_package', network_identifier: 'mtn', currency: 'NGN',
  denomination: '1GB', validity_days: 30, card_country: null, card_format: null,
  source_metadata: {}, is_available: true, status: 'pending', mapped_product_id: null,
  first_seen_at: '2026-01-01T00:00:00Z', last_seen_at: '2026-01-02T00:00:00Z',
};
const comparison: operations.ProviderComparison = {
  product: {
    id: product.id, code: product.code, name: product.name, currency: 'NGN',
    selling_price: { amount: '500', currency: 'NGN', pricing_method: 'fixed_amount', effective_from: '2026-01-01T00:00:00Z' },
  },
  providers: [{
    provider_id: providerId, provider_code: provider.code, provider_name: provider.name,
    variant_id: 'variant-1', provider_product_identifier: 'pkg-1',
    provider_catalogue_value: '450', provider_catalogue_currency: 'NGN', is_available: true,
    cost: { amount: '400', currency: 'NGN', evidence_class: 'ADMIN_CONFIGURED', source_reference: 'rate-card-7',
      effective_from: '2026-01-01T00:00:00Z', observed_at: '2026-01-02T00:00:00Z', expires_at: null },
    margin: { amount: '100', currency: 'NGN', classification: 'ESTIMATED' },
  }],
};

function page<T>(items: T[]) {
  return { items, page: 1, page_size: 100, total: items.length, total_pages: items.length ? 1 : 0 };
}
function setAuth(role = 'admin') {
  auth.mockReturnValue({
    admin: { id: 'admin-1', role, status: 'active', is_active: true },
    isAuthenticated: true, isInitializing: false,
    login: vi.fn(async () => false), verifyMfa: vi.fn(async () => undefined),
    logout: vi.fn(async () => undefined), refreshSession: vi.fn(async () => undefined),
  });
}
function renderPage() {
  return render(<MemoryRouter><ProviderOperationsPage /></MemoryRouter>);
}

describe('Admin Provider Operations experience', () => {
  beforeEach(() => {
    setAuth();
    fetchProviderSetup.mockReset().mockResolvedValue({ providers: [provider], service_integrations: serviceIntegrations });
    fetchDiscoveries.mockReset().mockResolvedValue({ ...page([discovery]), total_pages: 1 });
    fetchFamilies.mockReset().mockResolvedValue(page([family]));
    fetchProducts.mockReset().mockResolvedValue(page([product]));
    createProvider.mockReset().mockResolvedValue({ id: providerId, code: provider.code, name: provider.name });
    configureProviderEnvironment.mockReset().mockResolvedValue(provider);
    attestSogoPartnerApproval.mockReset().mockResolvedValue(provider);
    activateProvider.mockReset().mockResolvedValue({ ...provider, status: 'active', is_active: true });
    deactivateProvider.mockReset().mockResolvedValue({ ...provider, is_active: false, status: 'inactive' });
    initializeProviderIdentities.mockReset().mockResolvedValue({ created: [], existing: [] });
    testProviderConnection.mockReset().mockResolvedValue({
      provider_id: providerId,
      provider_code: provider.code,
      status: 'verified',
      verified_at: '2026-01-01T00:00:00Z',
      check_type: 'non_transactional_authentication_and_api_access',
    });
    triggerSync.mockReset().mockResolvedValue({
      id: 'sync-1',
      provider_id: providerId,
      provider_code: provider.code,
      provider_name: provider.name,
      product_family_id: 'family-1',
      product_family_code: 'airtime',
      product_family_name: 'Airtime',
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
    });
    mapDiscovery.mockReset().mockResolvedValue(undefined);
    fetchProviderComparison.mockReset().mockResolvedValue(comparison);
    createProviderCostObservation.mockReset().mockResolvedValue(undefined);
  });
  afterEach(() => cleanup());

  it('shows readiness and missing requirements without requesting or rendering credentials', async () => {
    renderPage();
    expect(await screen.findByText('Setup needed')).toBeTruthy();
    expect(screen.getByText('Runtime endpoint')).toBeTruthy();
    expect(screen.getByText('Set up secrets in the approved environment')).toBeTruthy();
    expect(screen.getAllByText(/does not verify authentication/)).toHaveLength(2);
    expect(screen.getByText('Configuration')).toBeTruthy();
    expect(screen.getByText('Production readiness')).toBeTruthy();
    expect(screen.getByText('Catalogue sync eligibility')).toBeTruthy();
    expect(screen.getByText('Declared catalogue families')).toBeTruthy();
    expect(screen.getByText('Catalogue retrieval readiness')).toBeTruthy();
    expect(screen.queryByLabelText(/password|token|secret|api key/i)).toBeNull();
  });

  it('records Sogo partner approval only with an explicit evidence reference', async () => {
    const sogo: operations.ProviderSetup = {
      ...provider,
      code: 'sogo',
      name: 'Sogo',
      supported_categories: ['gift_cards'],
      partner_approval_required: true,
      sogo_partner_approval_attested: false,
    };
    fetchProviderSetup.mockResolvedValue({ providers: [sogo], service_integrations: serviceIntegrations });
    renderPage();

    fireEvent.change(await screen.findByLabelText('Sogo approval evidence reference'), {
      target: { value: 'approval-record-123' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Record administrator attestation' }));

    await waitFor(() => expect(attestSogoPartnerApproval).toHaveBeenCalledWith(
      providerId,
      'approval-record-123',
    ));
  });

  it('distinguishes configured integrations from implemented adapters and does not claim connection checks', async () => {
    renderPage();
    expect(await screen.findByText('Payment & platform integrations')).toBeTruthy();
    expect(screen.getByText('Configuration present · unverified')).toBeTruthy();
    expect(screen.getByText('Adapter unavailable')).toBeTruthy();
    expect(screen.getByText('No concrete backend adapter')).toBeTruthy();
    expect(screen.getByText('Test this integration from its provider setup card')).toBeTruthy();
    expect(screen.getByText('Not tested · no safe read-only check implemented')).toBeTruthy();
  });

  it('initializes missing provider identities without activating them', async () => {
    initializeProviderIdentities.mockResolvedValueOnce({
      created: [{ id: providerId, code: provider.code, name: provider.name }],
      existing: [],
    });
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Initialize known providers' }));
    await waitFor(() => expect(initializeProviderIdentities).toHaveBeenCalledOnce());
    expect(await screen.findByText(/1 provider identities initialized; 0 already existed/)).toBeTruthy();
  });

  it('tests connections only when runtime configuration and a safe probe are available', async () => {
    fetchProviderSetup.mockResolvedValueOnce({
      providers: [{
        ...provider,
        connection_test_supported: true,
        runtime_configuration_ready: true,
      }],
      service_integrations: serviceIntegrations,
    });
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Test connection' }));
    await waitFor(() => expect(testProviderConnection).toHaveBeenCalledWith(providerId));
    expect(await screen.findByText(/non-transactional connection check verified/)).toBeTruthy();
  });

  it('requires confirmation and activates an eligible inactive provider', async () => {
    const eligible = {
      ...provider,
      code: 'aidapay',
      name: 'AidaPay',
      status: 'inactive',
      is_active: false,
      environment: 'production' as const,
      runtime_configuration_ready: true,
      production_readiness_ready: true,
      connection_evidence_current: true,
      activation_supported: true,
      unsupported_integration: false,
    };
    const active = { ...eligible, status: 'active', is_active: true };
    fetchProviderSetup
      .mockResolvedValueOnce({ providers: [eligible], service_integrations: serviceIntegrations })
      .mockResolvedValueOnce({ providers: [active], service_integrations: serviceIntegrations });
    activateProvider.mockResolvedValueOnce(active);
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderPage();

    fireEvent.click(await screen.findByRole('button', { name: 'Activate' }));

    await waitFor(() => expect(activateProvider).toHaveBeenCalledWith(providerId));
    expect(await screen.findByText('Active · Active')).toBeTruthy();
    expect(await screen.findByText('AidaPay activated successfully.')).toBeTruthy();
  });

  it('does not report success when activation is not confirmed by the backend response', async () => {
    const eligible = {
      ...provider,
      code: 'aidapay',
      name: 'AidaPay',
      status: 'inactive',
      is_active: false,
      environment: 'production' as const,
      runtime_configuration_ready: true,
      production_readiness_ready: true,
      connection_evidence_current: true,
      activation_supported: true,
      unsupported_integration: false,
    };
    fetchProviderSetup.mockResolvedValueOnce({ providers: [eligible], service_integrations: serviceIntegrations });
    activateProvider.mockResolvedValueOnce(eligible);
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderPage();

    fireEvent.click(await screen.findByRole('button', { name: 'Activate' }));

    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.queryByText('AidaPay activated successfully.')).toBeNull();
    expect(screen.getByText('Inactive · Inactive')).toBeTruthy();
    expect(fetchProviderSetup).toHaveBeenCalledTimes(1);
  });

  it('shows the refreshed inactive state instead of claiming activation succeeded', async () => {
    const eligible = {
      ...provider,
      code: 'aidapay',
      name: 'AidaPay',
      status: 'inactive',
      is_active: false,
      environment: 'production' as const,
      runtime_configuration_ready: true,
      production_readiness_ready: true,
      connection_evidence_current: true,
      activation_supported: true,
      unsupported_integration: false,
    };
    fetchProviderSetup
      .mockResolvedValueOnce({ providers: [eligible], service_integrations: serviceIntegrations })
      .mockResolvedValueOnce({ providers: [eligible], service_integrations: serviceIntegrations });
    activateProvider.mockResolvedValueOnce({ ...eligible, status: 'active', is_active: true });
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderPage();

    fireEvent.click(await screen.findByRole('button', { name: 'Activate' }));

    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.queryByText('AidaPay activated successfully.')).toBeNull();
    expect(screen.getByText('Inactive · Inactive')).toBeTruthy();
  });

  it('retains backend-confirmed activation state and reports a failed provider-list refresh', async () => {
    const eligible = {
      ...provider,
      code: 'aidapay',
      name: 'AidaPay',
      status: 'inactive',
      is_active: false,
      environment: 'production' as const,
      runtime_configuration_ready: true,
      production_readiness_ready: true,
      connection_evidence_current: true,
      activation_supported: true,
      unsupported_integration: false,
    };
    fetchProviderSetup
      .mockResolvedValueOnce({ providers: [eligible], service_integrations: serviceIntegrations })
      .mockRejectedValueOnce(new Error('provider list refresh unavailable'));
    activateProvider.mockResolvedValueOnce({ ...eligible, status: 'active', is_active: true });
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderPage();

    fireEvent.click(await screen.findByRole('button', { name: 'Activate' }));

    expect((await screen.findByRole('alert')).textContent).toContain(
      'Activation was confirmed by the backend, but the provider list could not be refreshed.',
    );
    expect(screen.getByText('Active · Active')).toBeTruthy();
    expect(screen.queryByText('AidaPay activated successfully.')).toBeNull();
  });

  it('ignores an older provider-list response after a newer activation refresh', async () => {
    const eligible = {
      ...provider,
      code: 'aidapay',
      name: 'AidaPay',
      status: 'inactive',
      is_active: false,
      environment: 'production' as const,
      runtime_configuration_ready: true,
      production_readiness_ready: true,
      connection_evidence_current: true,
      activation_supported: true,
      unsupported_integration: false,
    };
    const active = { ...eligible, status: 'active', is_active: true };
    let releaseStaleSetup: ((setup: operations.ProviderSetupResponse) => void) | undefined;
    let completeActivation: ((setup: operations.ProviderSetup) => void) | undefined;
    fetchProviderSetup
      .mockResolvedValueOnce({ providers: [eligible], service_integrations: serviceIntegrations })
      .mockImplementationOnce(() => new Promise((resolve) => { releaseStaleSetup = resolve; }))
      .mockResolvedValueOnce({ providers: [active], service_integrations: serviceIntegrations });
    activateProvider.mockImplementationOnce(
      () => new Promise((resolve) => { completeActivation = resolve; }),
    );
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderPage();

    fireEvent.click(await screen.findByRole('button', { name: 'Activate' }));
    await waitFor(() => expect(activateProvider).toHaveBeenCalledWith(providerId));
    fireEvent.click(screen.getByRole('button', { name: 'Initialize known providers' }));
    await waitFor(() => expect(fetchProviderSetup).toHaveBeenCalledTimes(2));

    completeActivation?.(active);
    expect(await screen.findByText('AidaPay activated successfully.')).toBeTruthy();
    releaseStaleSetup?.({ providers: [eligible], service_integrations: serviceIntegrations });

    await waitFor(() => expect(screen.getByText('Active · Active')).toBeTruthy());
  });

  it('shows a disabled activate control and blocker for a provider that is not ready', async () => {
    fetchProviderSetup.mockResolvedValueOnce({
      providers: [{
        ...provider,
        code: 'vtugate',
        name: 'VTUGate',
        status: 'inactive',
        is_active: false,
        environment: 'production',
        runtime_configuration_ready: false,
        production_readiness_ready: false,
        connection_evidence_current: false,
        activation_supported: true,
        missing_configuration: ['VTUGATE_API_KEY'],
      }],
      service_integrations: serviceIntegrations,
    });
    renderPage();

    expect((await screen.findByRole('button', { name: 'Activate' }) as HTMLButtonElement).disabled).toBe(true);
    expect(await screen.findByText(/Runtime configuration is incomplete: VTUGATE_API_KEY/)).toBeTruthy();
  });

  it('requires confirmation and deactivates an active provider', async () => {
    const active = {
      ...provider,
      code: 'aidapay',
      name: 'AidaPay',
      status: 'active',
      is_active: true,
      environment: 'production' as const,
      activation_supported: true,
    };
    const inactive = { ...active, status: 'inactive', is_active: false };
    fetchProviderSetup
      .mockResolvedValueOnce({ providers: [active], service_integrations: serviceIntegrations })
      .mockResolvedValueOnce({ providers: [inactive], service_integrations: serviceIntegrations });
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderPage();

    fireEvent.click(await screen.findByRole('button', { name: 'Deactivate' }));

    await waitFor(() => expect(deactivateProvider).toHaveBeenCalledWith(providerId));
    expect(await screen.findByText('AidaPay deactivated successfully.')).toBeTruthy();
  });

  it('prevents duplicate activation submissions while an activation is loading', async () => {
    const eligible = {
      ...provider,
      code: 'vtugate',
      name: 'VTUGate',
      status: 'inactive',
      is_active: false,
      environment: 'production' as const,
      runtime_configuration_ready: true,
      production_readiness_ready: true,
      connection_evidence_current: true,
      activation_supported: true,
      unsupported_integration: false,
    };
    fetchProviderSetup.mockResolvedValueOnce({ providers: [eligible], service_integrations: serviceIntegrations });
    activateProvider.mockImplementationOnce(() => new Promise(() => undefined));
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderPage();

    const button = await screen.findByRole('button', { name: 'Activate' });
    fireEvent.click(button);

    await waitFor(() => {
      expect((screen.getByRole('button', { name: 'Activating…' }) as HTMLButtonElement).disabled).toBe(true);
    });
  });

  it('presents known provider setup failures clearly and retains safe diagnostics separately', async () => {
    fetchProviderSetup.mockRejectedValue(new Error('configured provider record was not found'));
    renderPage();

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('This provider has not been configured yet.');
    const diagnostic = screen.getByText('Diagnostic details');
    expect(diagnostic.closest('details')?.open).toBe(false);
    fireEvent.click(diagnostic);
    expect(diagnostic.closest('details')?.open).toBe(true);
    expect(alert.textContent).toContain('configured provider record was not found');
  });

  it('renders unregistered provider setup without inventing identity fields', async () => {
    fetchProviderSetup.mockResolvedValue({
      providers: [{
        ...provider,
        id: null,
        category: null,
        environment: null,
        status: 'not_configured',
        is_active: false,
      }],
      service_integrations: serviceIntegrations,
    });
    renderPage();
    expect(await screen.findByText('orbit · Category not assigned')).toBeTruthy();
    expect(screen.getByText('Not set')).toBeTruthy();
    expect(screen.getByText('Setup needed')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Discovery review/ }));
    expect(screen.getByLabelText('Provider').querySelectorAll('option')).toHaveLength(1);
  });

  it('creates a provider identity without asking for credentials', async () => {
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Add provider' }));
    const environment = screen.getByLabelText('Environment') as HTMLSelectElement;
    expect(environment.value).toBe('production');
    expect(within(environment).getByRole('option', { name: 'Production' })).toBeTruthy();
    fireEvent.change(environment, { target: { value: 'production' } });
    fireEvent.change(screen.getByLabelText('Provider code'), { target: { value: 'orbit-next' } });
    fireEvent.change(screen.getByLabelText('Provider name'), { target: { value: 'Orbit Next' } });
    fireEvent.change(screen.getByLabelText('Category'), { target: { value: 'telecom' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create provider' }));
    await waitFor(() => expect(createProvider).toHaveBeenCalledWith({
      code: 'orbit-next',
      name: 'Orbit Next',
      category: 'telecom',
      environment: 'production',
    }));
    expect(screen.queryByLabelText(/password|token|secret|api key/i)).toBeNull();
  });

  it('maps a discovery to an existing product in its family', async () => {
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: /Discovery review/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Map' }));
    const productSelect = await screen.findByLabelText('Customer product');
    fireEvent.change(productSelect, { target: { value: product.id } });
    fireEvent.click(screen.getByRole('button', { name: 'Save mapping' }));
    await waitFor(() => expect(mapDiscovery).toHaveBeenCalledWith(discovery.id, { product_id: product.id }));
    expect(await screen.findByRole('status')).toBeTruthy();
  });

  it('rejects zero validity days before submitting a new product mapping', async () => {
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: /Discovery review/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Map' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Create product' }));
    fireEvent.change(screen.getByLabelText('Product code'), { target: { value: 'invalid-validity-product' } });
    fireEvent.change(screen.getByLabelText('Validity days'), { target: { value: '0' } });
    fireEvent.submit(screen.getByRole('button', { name: 'Save mapping' }).closest('form')!);

    expect((await screen.findByRole('alert')).textContent).toContain(
      'Validity days must be a positive whole number.',
    );
    expect(mapDiscovery).not.toHaveBeenCalled();
  });

  it('displays and carries gift-card country and format into a new product mapping', async () => {
    const giftCardDiscovery: operations.CatalogueDiscovery = {
      ...discovery,
      family_code: 'gift_cards',
      service_mode: 'rate_based',
      provider_package_identifier: 'gift-us-ecode',
      provider_package_name: 'Example card',
      provider_network_identifier: null,
      network_identifier: null,
      currency: null,
      denomination: null,
      validity_days: null,
      card_country: 'US',
      card_format: 'ecode',
    };
    fetchDiscoveries.mockResolvedValue({ ...page([giftCardDiscovery]), total_pages: 1 });
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: /Discovery review/ }));
    expect(await screen.findByText('Country: US · Format: ecode')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Map' }));
    fireEvent.click(screen.getByRole('button', { name: 'Create product' }));
    expect((screen.getByLabelText('Service mode') as HTMLSelectElement).value).toBe('rate_based');
    expect((screen.getByLabelText('Card country') as HTMLInputElement).value).toBe('US');
    expect((screen.getByLabelText('Card format') as HTMLInputElement).value).toBe('ecode');
    fireEvent.change(screen.getByLabelText('Product code'), { target: { value: 'gift-card-us-ecode' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save mapping' }));

    await waitFor(() => expect(mapDiscovery).toHaveBeenCalledWith(
      giftCardDiscovery.id,
      {
        new_product: expect.objectContaining({
          service_mode: 'rate_based',
          card_country: 'US',
          card_format: 'ecode',
        }),
      },
    ));
  });

  it('creates only admin-configured cost evidence and explains catalogue and margin distinctions', async () => {
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: /Cost comparison/ }));
    fireEvent.change(screen.getByLabelText('Customer product'), { target: { value: product.id } });
    expect(await screen.findByText(/Estimated · not verified/)).toBeTruthy();
    expect(screen.getByText(/Catalogue values are provider-listed prices, not provider costs/)).toBeTruthy();
    expect(screen.getByText(/This form records admin-configured estimates only/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Add cost evidence' }));
    const form = screen.getByText(/Evidence class:/).closest('form');
    if (!form) throw new Error('Evidence form not found');
    fireEvent.change(within(form).getByLabelText('Cost amount'), { target: { value: '390' } });
    fireEvent.change(within(form).getByLabelText('Evidence source reference'), { target: { value: 'signed-rate-card' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Save admin-configured evidence' }));
    await waitFor(() => expect(createProviderCostObservation).toHaveBeenCalledWith(
      product.id,
      expect.objectContaining({ variant_id: 'variant-1', amount: '390', evidence_class: 'ADMIN_CONFIGURED', source_reference: 'signed-rate-card' }),
    ));
    expect(fetchProviderComparison).toHaveBeenCalledTimes(2);
  });

  it('shows nullable legacy cost evidence as unavailable and never as verified', async () => {
    fetchProviderComparison.mockResolvedValue({
      ...comparison,
      providers: [{
        ...comparison.providers[0],
        cost: {
          ...comparison.providers[0].cost!,
          amount: null,
          evidence_class: 'UNAVAILABLE',
          source_reference: null,
        },
        margin: { amount: null, currency: null, classification: 'UNAVAILABLE' },
      }],
    });
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: /Cost comparison/ }));
    fireEvent.change(screen.getByLabelText('Customer product'), { target: { value: product.id } });
    const costLabel = await screen.findByText('Provider cost evidence');
    expect(costLabel.parentElement?.querySelector('strong')?.textContent).toBe('Unavailable');
    expect(screen.getByText('Unavailable · No source reference')).toBeTruthy();
    expect(screen.getByText('Not provided')).toBeTruthy();
    expect(screen.queryByText(/VERIFIED_ACTUAL|VERIFIED_CONTRACTUAL/)).toBeNull();
  });

  it('hides provider mutations from read-only roles', async () => {
    setAuth('auditor');
    renderPage();
    expect(await screen.findByText('Read-only access')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Add provider' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Initialize known providers' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Discovery review/ }));
    expect(await screen.findByText('pkg-1')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Map' })).toBeNull();
  });
});
