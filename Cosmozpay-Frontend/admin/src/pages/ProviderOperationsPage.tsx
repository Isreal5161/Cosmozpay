import { useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useAdminAuth } from '../auth/AdminAuthContext';
import AdminFeedback, { presentAdminError, type AdminErrorPresentation } from '../components/AdminFeedback';
import {
  fetchFamilies,
  fetchProducts,
  triggerSync,
  type AdminPage,
  type CustomerProduct,
  type ProductFamily,
} from '../services/adminCatalogue';
import {
  activateProvider,
  createProvider,
  configureProviderEnvironment,
  createProviderCostObservation,
  deactivateProvider,
  attestSogoPartnerApproval,
  fetchDiscoveries,
  fetchProviderComparison,
  fetchProviderSetup,
  initializeProviderIdentities,
  mapDiscovery,
  rejectDiscovery,
  testProviderConnection,
  type CatalogueDiscovery,
  type DiscoveryPage,
  type ProviderComparison,
  type ProviderSetup,
  type ProviderSetupResponse,
  type ServiceIntegrationSetup,
  type ProviderEnvironment,
} from '../services/adminProviderOperations';

const PAGE_SIZE = 20;
const SERVICE_MODES = [
  ['fixed_package', 'Fixed package'],
  ['amount_based', 'Amount based'],
  ['rate_based', 'Rate based'],
] as const;
type ServiceMode = (typeof SERVICE_MODES)[number][0];

function isServiceMode(value: string): value is ServiceMode {
  return SERVICE_MODES.some(([mode]) => mode === value);
}

async function fetchAllPages<T>(
  loadPage: (page: number) => Promise<AdminPage<T>>,
): Promise<T[]> {
  const firstPage = await loadPage(1);
  const items = [...firstPage.items];
  const nextPages = await Promise.all(
    Array.from({ length: Math.max(0, firstPage.total_pages - 1) }, (_, index) => loadPage(index + 2)),
  );
  nextPages.forEach((page) => items.push(...page.items));
  return items;
}

function canManage(role: string | undefined): boolean {
  return ['admin', 'super_admin'].includes((role ?? '').trim().toLowerCase().replace(/[\s-]/g, '_'));
}

function formatDate(value: string | null | undefined): string {
  if (!value) return 'Not recorded';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

function datetimeInputValue(date: Date): string {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function humanize(value: string): string {
  return value.toLowerCase().replace(/_/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function providerActivationBlocker(provider: ProviderSetup): string | null {
  if (provider.unsupported_integration) {
    return 'This provider integration is unsupported or incomplete.';
  }
  if (!provider.activation_supported) {
    return 'This provider does not implement an activatable backend operation.';
  }
  if (provider.environment !== 'production') {
    return 'The provider must be configured for the production environment.';
  }
  if (!provider.runtime_configuration_ready) {
    return provider.missing_configuration.length
      ? `Runtime configuration is incomplete: ${provider.missing_configuration.join(', ')}.`
      : 'Runtime configuration is incomplete.';
  }
  if (!provider.connection_evidence_current) {
    return 'A successful, current connection check is required.';
  }
  if (!provider.production_readiness_ready) {
    return 'Production readiness requirements are not currently satisfied.';
  }
  return null;
}

function ProviderOperationsPage() {
  const { admin } = useAdminAuth();
  const canEdit = canManage(admin?.role);
  const [section, setSection] = useState<'providers' | 'discoveries' | 'comparison'>('providers');
  const [providers, setProviders] = useState<ProviderSetup[]>([]);
  const [serviceIntegrations, setServiceIntegrations] = useState<ServiceIntegrationSetup[]>([]);
  const [discoveryPage, setDiscoveryPage] = useState<DiscoveryPage | null>(null);
  const [families, setFamilies] = useState<ProductFamily[]>([]);
  const [products, setProducts] = useState<CustomerProduct[]>([]);
  const [mappingOptionsLoading, setMappingOptionsLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('');
  const [providerFilter, setProviderFilter] = useState('');
  const [familyFilter, setFamilyFilter] = useState('');
  const [discoveryPageNumber, setDiscoveryPageNumber] = useState(1);
  const [providerFormOpen, setProviderFormOpen] = useState(false);
  const [initializingProviders, setInitializingProviders] = useState(false);
  const [testingProvider, setTestingProvider] = useState<string | null>(null);
  const [syncingProvider, setSyncingProvider] = useState<string | null>(null);
  const [changingProvider, setChangingProvider] = useState<string | null>(null);
  const [sogoApprovalReference, setSogoApprovalReference] = useState('');
  const [providerDraft, setProviderDraft] = useState<{
    code: string;
    name: string;
    category: string;
    description: string;
    environment: ProviderEnvironment;
  }>({
    code: '', name: '', category: '', description: '', environment: 'production',
  });
  const [selectedDiscovery, setSelectedDiscovery] = useState<CatalogueDiscovery | null>(null);
  const [mappingMode, setMappingMode] = useState<'existing' | 'new'>('existing');
  const [productId, setProductId] = useState('');
  const [newProduct, setNewProduct] = useState<{
    code: string;
    name: string;
    currency: string;
    service_mode: ServiceMode;
    network_identifier: string;
    denomination: string;
    validity_days: string;
    card_country: string;
    card_format: string;
  }>({
    code: '', name: '', currency: '', service_mode: 'fixed_package',
    network_identifier: '', denomination: '', validity_days: '', card_country: '', card_format: '',
  });
  const [rejecting, setRejecting] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [selectedProductId, setSelectedProductId] = useState('');
  const [comparison, setComparison] = useState<ProviderComparison | null>(null);
  const [costProviderId, setCostProviderId] = useState<string | null>(null);
  const [costDraft, setCostDraft] = useState({
    amount: '', currency: 'NGN', source_reference: '', effective_from: datetimeInputValue(new Date()),
    effective_until: '', expires_at: '',
  });
  const [setupLoading, setSetupLoading] = useState(true);
  const [discoveryLoading, setDiscoveryLoading] = useState(true);
  const [comparisonLoading, setComparisonLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<AdminErrorPresentation | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const comparisonRequest = useRef(0);
  const providerSetupRequest = useRef(0);

  useEffect(() => {
    const requestId = ++providerSetupRequest.current;
    setError(null);
    fetchProviderSetup().then((setup) => {
      if (requestId !== providerSetupRequest.current) return;
      setProviders(setup.providers);
      setServiceIntegrations(setup.service_integrations);
    }).catch((cause: unknown) => {
      if (requestId === providerSetupRequest.current) {
        setError(presentAdminError(cause, 'Provider setup could not be loaded. Refresh and try again.'));
      }
    }).finally(() => {
      if (requestId === providerSetupRequest.current) setSetupLoading(false);
    });
    return () => {
      if (requestId === providerSetupRequest.current) providerSetupRequest.current += 1;
    };
  }, [reload]);

  useEffect(() => {
    let active = true;
    setDiscoveryLoading(true);
    setError(null);
    fetchDiscoveries({
      page: discoveryPageNumber,
      page_size: PAGE_SIZE,
      status: statusFilter || undefined,
      provider_id: providerFilter || undefined,
      family_id: familyFilter || undefined,
    }).then((discoveries) => {
      if (active) setDiscoveryPage(discoveries);
    }).catch((cause: unknown) => {
      if (active) setError(presentAdminError(cause, 'Catalogue discoveries could not be loaded. Refresh and try again.'));
    }).finally(() => {
      if (active) setDiscoveryLoading(false);
    });
    return () => { active = false; };
  }, [reload, discoveryPageNumber, statusFilter, providerFilter, familyFilter]);

  useEffect(() => {
    let active = true;
    setMappingOptionsLoading(true);
    Promise.all([
      fetchAllPages<ProductFamily>((page) => fetchFamilies({ page, page_size: 100 })),
      fetchAllPages<CustomerProduct>((page) => fetchProducts({ page, page_size: 100 })),
    ]).then(([familyRows, productRows]) => {
      if (!active) return;
      setFamilies(familyRows);
      setProducts(productRows);
    }).catch((cause: unknown) => {
      if (active) setError(presentAdminError(cause, 'Product mapping options could not be loaded. Refresh and try again.'));
    }).finally(() => {
      if (active) setMappingOptionsLoading(false);
    });
    return () => { active = false; };
  }, []);

  const familyProducts = useMemo(
    () => products.filter((product) => product.family_id === selectedDiscovery?.family_id),
    [products, selectedDiscovery],
  );
  const selectedProduct = products.find((product) => product.id === selectedProductId);

  async function refreshProviderSetup(): Promise<ProviderSetupResponse> {
    const requestId = ++providerSetupRequest.current;
    const setup = await fetchProviderSetup();
    if (requestId !== providerSetupRequest.current) {
      throw new Error('Provider setup changed while the latest status was being verified. Refresh and try again.');
    }
    setProviders(setup.providers);
    setServiceIntegrations(setup.service_integrations);
    return setup;
  }

  async function submitProvider(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      const payload = {
        code: providerDraft.code.trim(),
        name: providerDraft.name.trim(),
        category: providerDraft.category.trim(),
        ...(providerDraft.description.trim() ? { description: providerDraft.description.trim() } : {}),
        environment: providerDraft.environment,
      };
      const created = await createProvider(payload);
      setMessage(`Provider ${created.name} (${created.code}) created. No credentials were submitted.`);
      setProviderDraft({ code: '', name: '', category: '', description: '', environment: 'production' });
      setProviderFormOpen(false);
      setReload((value) => value + 1);
    } catch (cause) {
      setError(presentAdminError(cause, 'Provider could not be created. Review the details and try again.'));
    } finally {
      setSaving(false);
    }
  }

  async function initializeProviders() {
    setInitializingProviders(true);
    setError(null);
    setMessage(null);
    try {
      const result = await initializeProviderIdentities();
      setMessage(
        `${result.created.length} provider identities initialized; ${result.existing.length} already existed. All newly initialized providers remain inactive.`,
      );
      setReload((value) => value + 1);
    } catch (cause) {
      setError(presentAdminError(cause, 'Provider identities could not be initialized. Refresh and try again.'));
    } finally {
      setInitializingProviders(false);
    }
  }

  async function syncProviderCatalogue(provider: ProviderSetup) {
    if (!provider.id || syncingProvider) return;
    if (!provider.is_active || !provider.catalogue_sync_eligible || provider.catalogue_categories.length === 0) {
      setError(presentAdminError(
        { detail: 'Provider catalogue synchronization is not eligible.' },
        `${provider.name} catalogue synchronization is not currently eligible.`,
      ));
      return;
    }
    setSyncingProvider(provider.code);
    setError(null);
    setMessage(null);
    try {
      const runs = [];
      for (const familyCode of provider.catalogue_categories) {
        const run = await triggerSync({
          provider_code: provider.code,
          family_code: familyCode,
        });
        runs.push(run);
      }
      const failed = runs.find((run) => run.status !== 'succeeded');
      if (failed) {
        setError(presentAdminError(
          failed.error_summary,
          `${provider.name} catalogue synchronization did not complete successfully.`,
        ));
      } else {
        setMessage(`${provider.name} catalogue synchronized successfully. Products are refreshable in the Product Catalogue.`);
      }
      setReload((value) => value + 1);
    } catch (cause) {
      setError(presentAdminError(cause, `${provider.name} catalogue synchronization could not be started.`));
    } finally {
      setSyncingProvider(null);
    }
  }

  async function testConnection(provider: ProviderSetup) {
    if (!provider.id || testingProvider) return;
    setTestingProvider(provider.code);
    setError(null);
    setMessage(null);
    try {
      const result = await testProviderConnection(provider.id);
      setMessage(`${provider.name} non-transactional connection check verified at ${formatDate(result.verified_at)}.`);
      setReload((value) => value + 1);
    } catch (cause) {
      setError(presentAdminError(cause, `${provider.name} connection test failed. Review the backend configuration and provider permissions.`));
      setReload((value) => value + 1);
    } finally {
      setTestingProvider(null);
    }
  }

  async function recordSogoApproval(provider: ProviderSetup) {
    if (!provider.id || !sogoApprovalReference.trim() || saving) return;
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      await attestSogoPartnerApproval(provider.id, sogoApprovalReference.trim());
      setSogoApprovalReference('');
      setMessage('Administrator attestation recorded. CosMozPay has not independently verified the Sogo evidence reference.');
      setReload((value) => value + 1);
    } catch (cause) {
      setError(presentAdminError(cause, 'Sogo partner approval could not be recorded.'));
    } finally {
      setSaving(false);
    }
  }

  async function updateEnvironment(provider: ProviderSetup, environment: ProviderEnvironment) {
    if (!provider.id || testingProvider) return;
    setError(null);
    setMessage(null);
    try {
      await configureProviderEnvironment(provider.id, environment);
      setMessage(`${provider.name} environment updated to ${humanize(environment)}. Previous connection evidence was invalidated.`);
      setReload((value) => value + 1);
    } catch (cause) {
      setError(presentAdminError(cause, `${provider.name} environment could not be updated.`));
    }
  }

  async function activate(provider: ProviderSetup) {
    if (!provider.id || changingProvider) return;
    const blocker = providerActivationBlocker(provider);
    if (blocker) {
      setError(presentAdminError({ detail: blocker }, `${provider.name} cannot be activated.`));
      return;
    }
    if (!window.confirm(`Activate ${provider.name}? The provider will become eligible for operations.`)) return;
    setChangingProvider(provider.code);
    setError(null);
    setMessage(null);
    try {
      const activated = await activateProvider(provider.id);
      if (activated.id !== provider.id || !activated.is_active || activated.status.trim().toLowerCase() !== 'active') {
        throw new Error('The activation response did not confirm this provider as active.');
      }
      setProviders((current) => current.map((item) => item.id === provider.id ? activated : item));
      let setup: ProviderSetupResponse;
      try {
        setup = await refreshProviderSetup();
      } catch (cause) {
        setError(presentAdminError(
          cause,
          'Activation was confirmed by the backend, but the provider list could not be refreshed. The displayed status reflects the activation response.',
        ));
        return;
      }
      const refreshed = setup.providers.find((item) => item.id === provider.id);
      if (!refreshed || !refreshed.is_active || refreshed.status.trim().toLowerCase() !== 'active') {
        setError(presentAdminError(
          new Error('The refreshed provider record did not confirm the active state.'),
          `${provider.name} was not shown as activated because the refreshed provider status does not confirm activation.`,
        ));
        return;
      }
      setMessage(`${provider.name} activated successfully.`);
    } catch (cause) {
      setError(presentAdminError(cause, `${provider.name} could not be activated.`));
    } finally {
      setChangingProvider(null);
    }
  }

  async function deactivate(provider: ProviderSetup) {
    if (!provider.id || changingProvider) return;
    if (!window.confirm(`Deactivate ${provider.name}? The provider will be removed from active provider operations.`)) return;
    setChangingProvider(provider.code);
    setError(null);
    setMessage(null);
    try {
      const deactivated = await deactivateProvider(provider.id);
      if (deactivated.id !== provider.id || deactivated.is_active || deactivated.status.trim().toLowerCase() !== 'inactive') {
        throw new Error('The deactivation response did not confirm this provider as inactive.');
      }
      setProviders((current) => current.map((item) => item.id === provider.id ? deactivated : item));
      let setup: ProviderSetupResponse;
      try {
        setup = await refreshProviderSetup();
      } catch (cause) {
        setError(presentAdminError(
          cause,
          'Deactivation was confirmed by the backend, but the provider list could not be refreshed. The displayed status reflects the deactivation response.',
        ));
        return;
      }
      const refreshed = setup.providers.find((item) => item.id === provider.id);
      if (!refreshed || refreshed.is_active || refreshed.status.trim().toLowerCase() !== 'inactive') {
        setError(presentAdminError(
          new Error('The refreshed provider record did not confirm the inactive state.'),
          `${provider.name} was not shown as deactivated because the refreshed provider status does not confirm deactivation.`,
        ));
        return;
      }
      setMessage(`${provider.name} deactivated successfully.`);
    } catch (cause) {
      setError(presentAdminError(cause, `${provider.name} could not be deactivated.`));
    } finally {
      setChangingProvider(null);
    }
  }

  function startMapping(discovery: CatalogueDiscovery) {
    setSelectedDiscovery(discovery);
    setMappingMode('existing');
    setProductId('');
    setNewProduct({
      code: '', name: discovery.provider_package_name ?? discovery.provider_package_identifier,
      currency: discovery.currency ?? '', service_mode: discovery.service_mode,
      network_identifier: discovery.network_identifier ?? '', denomination: discovery.denomination ?? '',
      validity_days: discovery.validity_days === null ? '' : String(discovery.validity_days),
      card_country: discovery.card_country ?? '', card_format: discovery.card_format ?? '',
    });
    setMessage(null);
  }

  async function submitMapping(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedDiscovery) return;
    setSaving(true);
    setError(null);
    try {
      if (mappingMode === 'existing') {
        if (!productId) throw new Error('Choose a customer product to map this discovery.');
        await mapDiscovery(selectedDiscovery.id, { product_id: productId });
      } else {
        if (!newProduct.code.trim() || !newProduct.name.trim()) {
          throw new Error('Enter a product code and name.');
        }
        const validityDays = newProduct.validity_days.trim() ? Number(newProduct.validity_days) : undefined;
        if (validityDays !== undefined && (!Number.isInteger(validityDays) || validityDays < 1)) {
          throw new Error('Validity days must be a positive whole number.');
        }
        const optional = (value: string) => value.trim() || undefined;
        await mapDiscovery(selectedDiscovery.id, {
          new_product: {
            family_id: selectedDiscovery.family_id,
            code: newProduct.code.trim(),
            name: newProduct.name.trim(),
            currency: optional(newProduct.currency)?.toUpperCase(),
            service_mode: newProduct.service_mode,
            network_identifier: optional(newProduct.network_identifier),
            denomination: optional(newProduct.denomination),
            validity_days: validityDays,
            card_country: optional(newProduct.card_country),
            card_format: optional(newProduct.card_format),
          },
        });
      }
      setMessage(`Discovery ${selectedDiscovery.provider_package_identifier} mapped successfully.`);
      setSelectedDiscovery(null);
      setReload((value) => value + 1);
    } catch (cause) {
      setError(presentAdminError(cause, 'The discovery could not be mapped. Review the selection and try again.'));
    } finally {
      setSaving(false);
    }
  }

  async function submitReject(event: FormEvent<HTMLFormElement>, discovery: CatalogueDiscovery) {
    event.preventDefault();
    if (!rejectReason.trim()) {
      setError({ message: 'Enter a reason before rejecting a discovery.' });
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await rejectDiscovery(discovery.id, rejectReason.trim());
      setMessage(`Discovery ${discovery.provider_package_identifier} rejected.`);
      setRejecting(null);
      setRejectReason('');
      setReload((value) => value + 1);
    } catch (cause) {
      setError(presentAdminError(cause, 'The discovery could not be rejected. Review the reason and try again.'));
    } finally {
      setSaving(false);
    }
  }

  async function loadComparison(nextProductId: string) {
    comparisonRequest.current += 1;
    const requestId = comparisonRequest.current;
    setSelectedProductId(nextProductId);
    setComparison(null);
    setCostProviderId(null);
    setError(null);
    if (!nextProductId) {
      setComparisonLoading(false);
      return;
    }
    try {
      setComparisonLoading(true);
      const result = await fetchProviderComparison(nextProductId);
      if (requestId === comparisonRequest.current) setComparison(result);
    } catch (cause) {
      if (requestId === comparisonRequest.current) {
        setError(presentAdminError(cause, 'Provider comparison could not be loaded. Refresh and try again.'));
      }
    } finally {
      if (requestId === comparisonRequest.current) setComparisonLoading(false);
    }
  }

  async function submitObservation(event: FormEvent<HTMLFormElement>, variantId: string) {
    event.preventDefault();
    if (!selectedProductId || !costDraft.amount.trim() || !costDraft.source_reference.trim()) {
      setError({ message: 'Enter a cost amount and evidence source reference.' });
      return;
    }
    const amount = Number(costDraft.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      setError({ message: 'Provider cost must be a positive amount.' });
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await createProviderCostObservation(selectedProductId, {
        variant_id: variantId,
        amount: costDraft.amount.trim(),
        currency: costDraft.currency.trim().toUpperCase(),
        evidence_class: 'ADMIN_CONFIGURED',
        source_reference: costDraft.source_reference.trim(),
        effective_from: new Date(costDraft.effective_from).toISOString(),
        ...(costDraft.effective_until ? { effective_until: new Date(costDraft.effective_until).toISOString() } : {}),
        ...(costDraft.expires_at ? { expires_at: new Date(costDraft.expires_at).toISOString() } : {}),
      });
      setMessage('Admin-configured provider cost observation saved.');
      setCostProviderId(null);
      setCostDraft({
        amount: '', currency: 'NGN', source_reference: '', effective_from: datetimeInputValue(new Date()),
        effective_until: '', expires_at: '',
      });
      setComparison(await fetchProviderComparison(selectedProductId));
    } catch (cause) {
      setError(presentAdminError(cause, 'The admin-configured cost could not be saved. Review the values and try again.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="provider-operations">
      <header className="provider-operations-heading">
        <div>
          <p className="provider-operations-eyebrow">CATALOGUE &amp; SOURCING</p>
          <h1 className="page-heading">Provider Operations</h1>
          <p className="provider-operations-intro">
            Configure provider readiness, review discovered packages, and compare product-level cost evidence.
          </p>
        </div>
        {!canEdit && <span className="provider-operations-readonly">Read-only access</span>}
        <button className="provider-operations-secondary" type="button" onClick={() => setReload((value) => value + 1)}>
          Refresh data
        </button>
      </header>

      {error && <AdminFeedback
        kind="error"
        title="Provider operation needs attention"
        message={error.message}
        diagnostic={canEdit ? error.diagnostic : undefined}
      />}
      {message && <AdminFeedback kind="success" message={message} />}

      <nav className="provider-operations-tabs" aria-label="Provider operations sections">
        <button type="button" className={section === 'providers' ? 'selected' : ''} onClick={() => setSection('providers')}>
          <span>01</span> Provider setup
        </button>
        <button type="button" className={section === 'discoveries' ? 'selected' : ''} onClick={() => setSection('discoveries')}>
          <span>02</span> Discovery review
        </button>
        <button type="button" className={section === 'comparison' ? 'selected' : ''} onClick={() => setSection('comparison')}>
          <span>03</span> Cost comparison
        </button>
      </nav>

      {section === 'providers' && (
        <section aria-labelledby="provider-setup-title">
          <div className="provider-operations-section-heading">
            <div>
              <h2 id="provider-setup-title" className="section-title">Provider setup &amp; readiness</h2>
              <p>Review service and catalogue capabilities, deployment-managed configuration, real connection checks, and recent synchronization.</p>
            </div>
            {canEdit && <div className="provider-operations-actions">
              <button className="provider-operations-secondary" type="button" disabled={initializingProviders} onClick={() => void initializeProviders()}>
                {initializingProviders ? 'Initializing…' : 'Initialize known providers'}
              </button>
              <button className="provider-operations-primary" type="button" onClick={() => setProviderFormOpen((open) => !open)}>
                {providerFormOpen ? 'Close form' : 'Add provider'}
              </button>
            </div>}
          </div>
          {providerFormOpen && canEdit && (
            <form className="provider-operations-panel provider-operations-form" onSubmit={(event) => void submitProvider(event)}>
              <h3>Create provider identity</h3>
              <p>Provider identities are separate from runtime credentials. API credentials and endpoints are deployment-managed; they are never stored or returned by this Admin interface.</p>
              <div className="provider-operations-form-grid">
                <label>Provider code<input required value={providerDraft.code} onChange={(event) => setProviderDraft({ ...providerDraft, code: event.target.value })} /></label>
                <label>Provider name<input required value={providerDraft.name} onChange={(event) => setProviderDraft({ ...providerDraft, name: event.target.value })} /></label>
                <label>Category<input required value={providerDraft.category} onChange={(event) => setProviderDraft({ ...providerDraft, category: event.target.value })} /></label>
                <label>Environment
                  <select value={providerDraft.environment} onChange={(event) => {
                    const environment = event.target.value;
                    if (environment === 'sandbox' || environment === 'production') {
                      setProviderDraft({ ...providerDraft, environment });
                    }
                  }}>
                    <option value="production">Production</option>
                  </select>
                </label>
                <label className="provider-operations-wide">Description<input value={providerDraft.description} onChange={(event) => setProviderDraft({ ...providerDraft, description: event.target.value })} /></label>
              </div>
              <div className="provider-operations-actions">
                <button className="provider-operations-primary" disabled={saving} type="submit">{saving ? 'Creating…' : 'Create provider'}</button>
              </div>
            </form>
          )}
          {setupLoading && <p aria-live="polite">Loading provider readiness…</p>}
          {!setupLoading && providers.length === 0 && <div className="provider-operations-empty">No provider setup records were returned.</div>}
          <div className="provider-operations-provider-grid">
            {providers.map((provider) => (
              <article className="provider-operations-panel provider-readiness-card" key={provider.code}>
                <div className="provider-readiness-card-top">
                  <div><h3>{provider.name}</h3><span>{provider.code} · {provider.category ?? 'Category not assigned'}</span></div>
                  <span className={`provider-operations-badge ${provider.production_readiness_ready ? 'ready' : 'needs-attention'}`}>
                    {provider.unsupported_integration
                      ? 'Unsupported / incomplete'
                      : provider.production_readiness_ready
                        ? 'Production ready'
                        : provider.runtime_configuration_ready
                          ? 'Configuration present · not production ready'
                          : 'Setup needed'}
                  </span>
                </div>
                <dl>
                  <div><dt>Environment</dt><dd>
                    {canEdit && provider.id ? (
                      <select
                        aria-label={`Environment for ${provider.name}`}
                        value={provider.environment ?? 'production'}
                        onChange={(event) => {
                          const environment = event.target.value;
                          if (environment === 'sandbox' || environment === 'production') {
                            void updateEnvironment(provider, environment);
                          }
                        }}
                      >
                        <option value="sandbox">Sandbox</option>
                        <option value="production">Production</option>
                      </select>
                    ) : provider.environment ? humanize(provider.environment) : 'Not set'}
                  </dd></div>
                  <div><dt>Provider status</dt><dd>{humanize(provider.status)} · {provider.is_active ? 'Active' : 'Inactive'}</dd></div>
                  <div><dt>Service categories</dt><dd>{provider.supported_categories.length ? provider.supported_categories.join(', ') : 'No product-service categories'}</dd></div>
                  <div><dt>Configuration</dt><dd>{provider.runtime_configuration_ready ? 'Valid for the selected provider environment' : 'Blocked / incomplete'}</dd></div>
                  <div><dt>Connection status</dt><dd>{provider.connection_test_supported
                    ? provider.health_status === 'healthy'
                      ? provider.connection_evidence_current ? 'Verified · current' : 'Verified · stale'
                      : provider.health_status === 'unhealthy' ? 'Failed' : 'Not tested'
                    : 'No verified safe test available'}</dd></div>
                  <div><dt>Production readiness</dt><dd>{provider.production_readiness_ready ? 'Ready' : 'Blocked'}</dd></div>
                  <div><dt>Declared catalogue families</dt><dd>{provider.catalogue_categories.length
                    ? provider.catalogue_categories.join(', ')
                    : 'None · no verified retrieval contract'}</dd></div>
                  <div><dt>Catalogue retrieval readiness</dt><dd>{provider.catalogue_retrieval_ready ? 'Ready' : 'Blocked'}</dd></div>
                  <div><dt>Catalogue sync eligibility</dt><dd>{provider.catalogue_sync_eligible ? 'Eligible' : 'Blocked'}</dd></div>
                  <div><dt>Last connection check</dt><dd>{formatDate(provider.last_checked_at)}</dd></div>
                  <div><dt>Last successful check</dt><dd>{formatDate(provider.last_successful_check_at)}</dd></div>
                  <div><dt>Last failed check</dt><dd>{formatDate(provider.last_failed_check_at)}</dd></div>
                  <div><dt>Last catalogue sync</dt><dd>{provider.last_catalogue_sync_at
                    ? `${formatDate(provider.last_catalogue_sync_at)} · ${humanize(provider.last_catalogue_sync_status ?? 'unknown')}`
                    : 'Not recorded'}</dd></div>
                </dl>
                <p className="provider-readiness-clarification">
                  Configuration readiness does not verify authentication. Connection checks use non-transactional provider operations and never return account balances.
                </p>
                {provider.code.toLowerCase() === 'sogo' && provider.partner_approval_required && (
                  <div className="provider-readiness-notes">
                    <strong>Administrator attestation of Sogo partner approval</strong>
                    <p>{provider.sogo_partner_approval_attested
                      ? `Attested at ${formatDate(provider.sogo_partner_approval_attested_at)}. The evidence reference is not independently verified by CosMozPay.`
                      : 'Required; no administrator attestation is recorded'}</p>
                    {canEdit && !provider.sogo_partner_approval_attested && (
                      <>
                        <label>
                          External approval evidence reference
                          <input
                            value={sogoApprovalReference}
                            onChange={(event) => setSogoApprovalReference(event.target.value)}
                            aria-label="Sogo approval evidence reference"
                          />
                        </label>
                        <p>Record only after independently verifying Sogo partner approval using external evidence. This records your administrator attestation and an audit entry; CosMozPay does not validate the reference with Sogo.</p>
                        <button
                          className="provider-operations-secondary"
                          type="button"
                          disabled={!provider.id || !sogoApprovalReference.trim() || saving}
                          onClick={() => void recordSogoApproval(provider)}
                        >
                          {saving ? 'Recording…' : 'Record administrator attestation'}
                        </button>
                      </>
                    )}
                  </div>
                )}
                {canEdit && provider.connection_test_supported && (
                  <div className="provider-operations-actions">
                    <button
                      className="provider-operations-secondary"
                      type="button"
                      disabled={!provider.id || !provider.runtime_configuration_ready || testingProvider !== null}
                      onClick={() => void testConnection(provider)}
                    >
                      {testingProvider === provider.code ? 'Testing…' : 'Test connection'}
                    </button>
                    {!provider.runtime_configuration_ready && <small>Configure the required backend environment variables before testing.</small>}
                  </div>
                )}
                {canEdit && provider.catalogue_categories.length > 0 && (
                  <div className="provider-operations-actions">
                    <button
                      className="provider-operations-secondary"
                      type="button"
                      disabled={!provider.is_active || !provider.catalogue_sync_eligible || syncingProvider !== null}
                      onClick={() => void syncProviderCatalogue(provider)}
                    >
                      {syncingProvider === provider.code ? 'Synchronizing…' : 'Sync catalogue'}
                    </button>
                    {(!provider.is_active || !provider.catalogue_sync_eligible) && (
                      <small>Catalogue synchronization requires an active, eligible production provider.</small>
                    )}
                  </div>
                )}
                {canEdit && provider.activation_supported && (
                  <div className="provider-operations-actions">
                    {provider.is_active ? (
                      <button
                        className="provider-operations-secondary"
                        type="button"
                        disabled={!provider.id || changingProvider !== null}
                        onClick={() => void deactivate(provider)}
                      >
                        {changingProvider === provider.code ? 'Deactivating…' : 'Deactivate'}
                      </button>
                    ) : (
                      <>
                        <button
                          className="provider-operations-primary"
                          type="button"
                          disabled={!provider.id || changingProvider !== null || providerActivationBlocker(provider) !== null}
                          onClick={() => void activate(provider)}
                        >
                          {changingProvider === provider.code ? 'Activating…' : 'Activate'}
                        </button>
                        {providerActivationBlocker(provider) && (
                          <small>{providerActivationBlocker(provider)}</small>
                        )}
                      </>
                    )}
                  </div>
                )}
                {canEdit && !provider.activation_supported && (
                  <div className="provider-operations-actions">
                    <button className="provider-operations-secondary" type="button" disabled>
                      Activate unavailable
                    </button>
                    <small>Activation is unavailable until the provider integration implements an activatable operation.</small>
                  </div>
                )}
                {provider.missing_configuration.length > 0 && (
                  <div className="provider-readiness-notes"><strong>Missing configuration</strong><ul>{provider.missing_configuration.map((item) => <li key={item}>{item}</li>)}</ul></div>
                )}
                {provider.configuration_notes.length > 0 && (
                  <div className="provider-readiness-notes"><strong>Notes</strong><ul>{provider.configuration_notes.map((item, index) => <li key={`${provider.code}-note-${index}`}>{item}</li>)}</ul></div>
                )}
              </article>
            ))}
          </div>
          <div className="provider-operations-section-heading">
            <div>
              <h2 className="section-title">Payment &amp; platform integrations</h2>
              <p>
                This is a configuration and implementation inventory only. It does not contact these services or verify credentials.
              </p>
            </div>
          </div>
          {serviceIntegrations.length === 0
            ? <div className="provider-operations-empty">No additional service integrations were reported.</div>
            : <div className="provider-operations-provider-grid">
              {serviceIntegrations.map((integration) => {
                const implemented = integration.implementation_status === 'implemented';
                const statusLabel = !implemented
                  ? 'Adapter unavailable'
                  : integration.configuration_ready
                    ? 'Configuration present · unverified'
                    : 'Configuration needed';
                return (
                  <article className="provider-operations-panel provider-readiness-card" key={integration.code}>
                    <div className="provider-readiness-card-top">
                      <div><h3>{integration.name}</h3><span>{integration.area} · {integration.code}</span></div>
                      <span className={`provider-operations-badge ${implemented && integration.configuration_ready ? 'ready' : 'needs-attention'}`}>
                        {statusLabel}
                      </span>
                    </div>
                    <dl>
                      <div><dt>Implementation</dt><dd>{implemented ? 'Available in backend' : 'No concrete backend adapter'}</dd></div>
                      <div><dt>Capabilities</dt><dd>{integration.capabilities.length ? integration.capabilities.join(', ') : 'No provider operations implemented'}</dd></div>
                      <div><dt>Catalogue retrieval</dt><dd>{integration.catalogue_retrieval_supported ? 'Supported' : 'Not supported'}</dd></div>
                      {integration.unavailable_capabilities.length > 0 && (
                        <div><dt>Unavailable</dt><dd>{integration.unavailable_capabilities.join(', ')}</dd></div>
                      )}
                      <div><dt>Connection status</dt><dd>{integration.connection_test_supported
                        ? 'Test this integration from its provider setup card'
                        : 'Not tested · no safe read-only check implemented'}</dd></div>
                    </dl>
                    {integration.missing_configuration.length > 0 && (
                      <div className="provider-readiness-notes"><strong>Missing configuration</strong><ul>
                        {integration.missing_configuration.map((item) => <li key={item}>{item}</li>)}
                      </ul></div>
                    )}
                    {integration.configuration_notes.length > 0 && (
                      <div className="provider-readiness-notes"><strong>Notes</strong><ul>
                        {integration.configuration_notes.map((item, index) => <li key={`${integration.code}-note-${index}`}>{item}</li>)}
                      </ul></div>
                    )}
                  </article>
                );
              })}
            </div>}
        </section>
      )}

      {section === 'discoveries' && (
        <section aria-labelledby="discovery-review-title">
          <div className="provider-operations-section-heading">
            <div><h2 id="discovery-review-title" className="section-title">Catalogue discovery review</h2>
              <p>Map a provider package to a customer product or reject it with an audit reason.</p></div>
          </div>
          <div className="provider-operations-filters">
            <label>Status<input value={statusFilter} placeholder="All statuses" onChange={(event) => { setStatusFilter(event.target.value); setDiscoveryPageNumber(1); }} /></label>
            <label>Provider<select value={providerFilter} onChange={(event) => { setProviderFilter(event.target.value); setDiscoveryPageNumber(1); }}>
              <option value="">All providers</option>{providers.map((provider) => provider.id
                ? <option key={provider.id} value={provider.id}>{provider.name}</option>
                : null)}
            </select></label>
            <label>Product family<select value={familyFilter} onChange={(event) => { setFamilyFilter(event.target.value); setDiscoveryPageNumber(1); }}>
              <option value="">All families</option>{families.map((family) => <option key={family.id} value={family.id}>{family.name}</option>)}
            </select></label>
          </div>
          {discoveryLoading && <p aria-live="polite">Loading catalogue discoveries…</p>}
          {!discoveryLoading && discoveryPage?.items.length === 0 && <div className="provider-operations-empty">No discoveries match these filters.</div>}
          {!discoveryLoading && discoveryPage && discoveryPage.items.length > 0 && (
            <div className="provider-operations-table-scroll">
              <table className="provider-operations-table">
                <thead><tr><th>Discovered package</th><th>Provider / family</th><th>Service details</th><th>Status</th><th>Seen</th><th>Review</th></tr></thead>
                <tbody>{discoveryPage.items.map((discovery) => (
                  <tr key={discovery.id}>
                    <td><strong>{discovery.provider_package_name || discovery.provider_package_identifier}</strong><small>{discovery.provider_package_identifier}</small></td>
                    <td>{discovery.provider_name}<small>{discovery.provider_code} · {discovery.family_code}</small></td>
                    <td>
                      {[discovery.network_identifier, discovery.denomination, discovery.currency].filter(Boolean).join(' · ') || 'No service details'}
                      {discovery.family_code === 'gift_cards' && (
                        <small>
                          {[discovery.card_country && `Country: ${discovery.card_country}`, discovery.card_format && `Format: ${discovery.card_format}`]
                            .filter(Boolean).join(' · ') || 'Gift-card country and format not supplied'}
                        </small>
                      )}
                      <small>{discovery.is_available ? 'Available at provider' : 'Unavailable at provider'}</small>
                    </td>
                    <td><span className="provider-operations-badge">{humanize(discovery.status)}</span>{discovery.mapped_product_id && <small>Mapped to customer product</small>}</td>
                    <td><small>First {formatDate(discovery.first_seen_at)}</small><small>Last {formatDate(discovery.last_seen_at)}</small></td>
                    <td><div className="provider-operations-actions">
                      {canEdit && <button className="provider-operations-secondary" type="button" onClick={() => startMapping(discovery)}>Map</button>}
                      {canEdit && <button className="provider-operations-text-button" type="button" onClick={() => { setRejecting(rejecting === discovery.id ? null : discovery.id); setRejectReason(''); }}>Reject</button>}
                    </div></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
          {discoveryPage && discoveryPage.total_pages > 1 && <div className="provider-operations-pagination">
            <button type="button" disabled={discoveryPageNumber <= 1 || discoveryLoading} onClick={() => setDiscoveryPageNumber((page) => page - 1)}>Previous</button>
            <span>Page {discoveryPage.page} of {discoveryPage.total_pages} · {discoveryPage.total} discoveries</span>
            <button type="button" disabled={discoveryPageNumber >= discoveryPage.total_pages || discoveryLoading} onClick={() => setDiscoveryPageNumber((page) => page + 1)}>Next</button>
          </div>}
          {selectedDiscovery && canEdit && (
            <form className="provider-operations-panel provider-operations-form" onSubmit={(event) => void submitMapping(event)}>
              <div className="provider-operations-form-heading"><div><h3>Map “{selectedDiscovery.provider_package_identifier}”</h3><p>
                Family: {selectedDiscovery.family_code}
                {selectedDiscovery.family_code === 'gift_cards'
                  ? ` · Country: ${selectedDiscovery.card_country ?? 'Not supplied'} · Format: ${selectedDiscovery.card_format ?? 'Not supplied'}`
                  : ''}
              </p></div>
                <button type="button" className="provider-operations-text-button" onClick={() => setSelectedDiscovery(null)}>Close</button></div>
              <div className="provider-operations-mode" role="group" aria-label="Mapping type">
                <button type="button" className={mappingMode === 'existing' ? 'selected' : ''} onClick={() => setMappingMode('existing')}>Existing product</button>
                <button type="button" className={mappingMode === 'new' ? 'selected' : ''} onClick={() => setMappingMode('new')}>Create product</button>
              </div>
              {mappingMode === 'existing' ? (
                <label>Customer product<select required value={productId} onChange={(event) => setProductId(event.target.value)}>
                  <option value="">{mappingOptionsLoading ? 'Loading customer products…' : `Choose a product in ${selectedDiscovery.family_code}`}</option>
                  {familyProducts.map((product) => <option key={product.id} value={product.id}>{product.code} · {product.name}</option>)}
                </select></label>
              ) : (
                <div className="provider-operations-form-grid">
                  <label>Product code<input required value={newProduct.code} onChange={(event) => setNewProduct({ ...newProduct, code: event.target.value })} /></label>
                  <label>Product name<input required value={newProduct.name} onChange={(event) => setNewProduct({ ...newProduct, name: event.target.value })} /></label>
                  <label>Currency<input value={newProduct.currency} onChange={(event) => setNewProduct({ ...newProduct, currency: event.target.value })} /></label>
                  <label>Service mode<select value={newProduct.service_mode} onChange={(event) => {
                    const serviceMode = event.target.value;
                    if (isServiceMode(serviceMode)) {
                      setNewProduct({ ...newProduct, service_mode: serviceMode });
                    }
                  }}>{SERVICE_MODES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
                  <label>Network identifier<input value={newProduct.network_identifier} onChange={(event) => setNewProduct({ ...newProduct, network_identifier: event.target.value })} /></label>
                  <label>Denomination<input value={newProduct.denomination} onChange={(event) => setNewProduct({ ...newProduct, denomination: event.target.value })} /></label>
                  <label>Validity days<input type="number" min="1" step="1" value={newProduct.validity_days} onChange={(event) => setNewProduct({ ...newProduct, validity_days: event.target.value })} /></label>
                  <label>Card country<input value={newProduct.card_country} onChange={(event) => setNewProduct({ ...newProduct, card_country: event.target.value })} /></label>
                  <label>Card format<input value={newProduct.card_format} onChange={(event) => setNewProduct({ ...newProduct, card_format: event.target.value })} /></label>
                </div>
              )}
              <div className="provider-operations-actions"><button className="provider-operations-primary" disabled={saving} type="submit">{saving ? 'Saving…' : 'Save mapping'}</button></div>
            </form>
          )}
          {rejecting && canEdit && <form className="provider-operations-panel provider-operations-form" onSubmit={(event) => {
            const discovery = discoveryPage?.items.find((item) => item.id === rejecting);
            if (discovery) void submitReject(event, discovery);
          }}>
            <h3>Reject discovery</h3><label>Reason<textarea required value={rejectReason} onChange={(event) => setRejectReason(event.target.value)} /></label>
            <div className="provider-operations-actions"><button className="provider-operations-secondary" disabled={saving} type="submit">Confirm rejection</button><button type="button" className="provider-operations-text-button" onClick={() => setRejecting(null)}>Cancel</button></div>
          </form>}
        </section>
      )}

      {section === 'comparison' && (
        <section aria-labelledby="provider-comparison-title">
          <div className="provider-operations-section-heading">
            <div><h2 id="provider-comparison-title" className="section-title">Product provider comparison</h2>
              <p>Compare provider cost observations against customer selling price and review returned evidence.</p></div>
          </div>
          <label className="provider-operations-product-select">Customer product<select value={selectedProductId} onChange={(event) => void loadComparison(event.target.value)}>
            <option value="">Choose a product</option>{products.map((product) => <option key={product.id} value={product.id}>{product.code} · {product.name}</option>)}
          </select></label>
          <div className="provider-operations-warning" role="note">
            Catalogue values are provider-listed prices, not provider costs. This form records admin-configured estimates only. Verified actual or contractual evidence is shown only when returned by the backend evidence workflow; this form cannot create those classifications.
          </div>
          {comparisonLoading && selectedProductId && <p aria-live="polite">Loading provider comparison…</p>}
          {comparison && <div className="provider-operations-panel comparison-summary">
            <div><span>Product</span><strong>{comparison.product.name}</strong><small>{comparison.product.code}</small></div>
            <div><span>Customer selling price</span><strong>{comparison.product.selling_price
              ? `${comparison.product.selling_price.currency} ${comparison.product.selling_price.amount}`
              : 'No selling price on file'}</strong>
              {comparison.product.selling_price && <small>Effective {formatDate(comparison.product.selling_price.effective_from)} · {comparison.product.selling_price.pricing_method}</small>}</div>
          </div>}
          {comparison && comparison.providers.length === 0 && <div className="provider-operations-empty">No provider variants are associated with this product.</div>}
          {comparison && comparison.providers.map((provider) => (
            <article className="provider-operations-panel comparison-provider" key={provider.variant_id}>
              <div className="comparison-provider-heading">
                <div><h3>{provider.provider_name}</h3><span>{provider.provider_code} · {provider.provider_product_identifier}</span></div>
                <span className={`provider-operations-badge ${provider.is_available ? 'ready' : 'needs-attention'}`}>{provider.is_available ? 'Available' : 'Unavailable'}</span>
              </div>
              <div className="comparison-metrics">
                <div><span>Provider catalogue value</span><strong>{provider.provider_catalogue_value === null ? 'Not supplied' : `${provider.provider_catalogue_currency ?? ''} ${provider.provider_catalogue_value}`}</strong><small>Not a cost quote</small></div>
                <div><span>Provider cost evidence</span><strong>{provider.cost
                  ? provider.cost.amount === null ? 'Unavailable' : `${provider.cost.currency} ${provider.cost.amount}`
                  : 'No cost evidence'}</strong><small>{provider.cost
                    ? `${humanize(provider.cost.evidence_class)} · ${provider.cost.source_reference ?? 'No source reference'}`
                    : 'Configure an admin observation to record cost'}</small></div>
                <div>
                  <span>Margin</span>
                  <strong>{provider.margin.amount === null ? 'Unavailable' : `${provider.margin.currency ?? ''} ${provider.margin.amount}`}</strong>
                  <small className={`margin-${provider.margin.classification.toLowerCase()}`}>
                    {provider.margin.classification === 'ESTIMATED' ? 'Estimated · not verified' : humanize(provider.margin.classification)}
                  </small>
                </div>
              </div>
              <div className="provider-evidence-history">
                <h4>Evidence history returned for this variant</h4>
                {provider.cost ? <dl>
                  <div><dt>Observed</dt><dd>{formatDate(provider.cost.observed_at)}</dd></div>
                  <div><dt>Effective from</dt><dd>{formatDate(provider.cost.effective_from)}</dd></div>
                  <div><dt>Expires</dt><dd>{formatDate(provider.cost.expires_at)}</dd></div>
                  <div><dt>Source reference</dt><dd>{provider.cost.source_reference ?? 'Not provided'}</dd></div>
                </dl> : <p>No evidence record was returned for this provider variant.</p>}
              </div>
              {canEdit && <div className="provider-operations-actions">
                <button className="provider-operations-secondary" type="button" onClick={() => {
                  setCostProviderId(costProviderId === provider.variant_id ? null : provider.variant_id);
                  setCostDraft({ ...costDraft, currency: comparison.product.currency ?? 'NGN' });
                }}>{costProviderId === provider.variant_id ? 'Close evidence form' : 'Add cost evidence'}</button>
              </div>}
              {costProviderId === provider.variant_id && canEdit && <form className="provider-evidence-form" onSubmit={(event) => void submitObservation(event, provider.variant_id)}>
                <p>Evidence class: <strong>ADMIN_CONFIGURED</strong>. Attach an auditable source reference; no other evidence class is accepted.</p>
                <div className="provider-operations-form-grid">
                  <label>Cost amount<input type="number" min="0.0001" step="any" required value={costDraft.amount} onChange={(event) => setCostDraft({ ...costDraft, amount: event.target.value })} /></label>
                  <label>Currency<input required maxLength={3} value={costDraft.currency} onChange={(event) => setCostDraft({ ...costDraft, currency: event.target.value })} /></label>
                  <label className="provider-operations-wide">Evidence source reference<input required value={costDraft.source_reference} onChange={(event) => setCostDraft({ ...costDraft, source_reference: event.target.value })} /></label>
                  <label>Effective from<input type="datetime-local" required value={costDraft.effective_from} onChange={(event) => setCostDraft({ ...costDraft, effective_from: event.target.value })} /></label>
                  <label>Effective until (optional)<input type="datetime-local" value={costDraft.effective_until} onChange={(event) => setCostDraft({ ...costDraft, effective_until: event.target.value })} /></label>
                  <label>Expires at (optional)<input type="datetime-local" value={costDraft.expires_at} onChange={(event) => setCostDraft({ ...costDraft, expires_at: event.target.value })} /></label>
                </div>
                <button className="provider-operations-primary" disabled={saving} type="submit">{saving ? 'Saving…' : 'Save admin-configured evidence'}</button>
              </form>}
            </article>
          ))}
          {selectedProduct && !comparison && !comparisonLoading && <div className="provider-operations-empty">Comparison data is not available yet.</div>}
        </section>
      )}
    </div>
  );
}

export default ProviderOperationsPage;
