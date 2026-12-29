import { requestAdminApi } from './adminAuth';

export type ProviderEnvironment = 'sandbox' | 'production';

export interface ProviderSetup {
  id: string | null;
  code: string;
  name: string;
  category: string | null;
  status: string;
  is_active: boolean;
  environment: ProviderEnvironment | null;
  supported_categories: string[];
  catalogue_categories: string[];
  connection_test_supported: boolean;
  health_status: string | null;
  connection_evidence_current?: boolean;
  last_checked_at: string | null;
  last_successful_check_at: string | null;
  last_failed_check_at: string | null;
  last_catalogue_sync_at: string | null;
  last_catalogue_sync_status: string | null;
  runtime_configuration_ready: boolean;
  production_endpoint_validated: boolean;
  production_readiness_ready: boolean;
  catalogue_retrieval_ready: boolean;
  catalogue_sync_eligible?: boolean;
  activation_supported: boolean;
  partner_approval_required: boolean;
  sogo_partner_approval_attested?: boolean;
  sogo_partner_approval_attested_at?: string | null;
  sandbox_fallback_blocked: boolean;
  unsupported_integration: boolean;
  missing_configuration: string[];
  configuration_notes: string[];
}

export interface ServiceIntegrationSetup {
  code: string;
  name: string;
  area: string;
  implementation_status: 'implemented' | 'partial' | 'unavailable';
  configuration_ready: boolean;
  catalogue_retrieval_supported?: boolean;
  missing_configuration: string[];
  capabilities: string[];
  unavailable_capabilities: string[];
  connection_test_supported: boolean;
  configuration_notes: string[];
}

export interface ProviderSetupResponse {
  providers: ProviderSetup[];
  service_integrations: ServiceIntegrationSetup[];
}

export interface ProviderConnectionResult {
  provider_id: string;
  provider_code: string;
  status: 'verified';
  verified_at: string;
  check_type: string;
}

export interface ProviderIdentity {
  id: string;
  code: string;
  name: string;
}

type ProviderCostEvidenceClass =
  | 'VERIFIED_ACTUAL'
  | 'VERIFIED_CONTRACTUAL'
  | 'ADMIN_CONFIGURED'
  | 'UNAVAILABLE';
type ProviderMarginClassification = 'VERIFIED' | 'ESTIMATED' | 'UNAVAILABLE';

export interface CatalogueDiscovery {
  id: string;
  provider_id: string;
  provider_code: string;
  provider_name: string;
  family_id: string;
  family_code: string;
  provider_package_identifier: string;
  provider_package_name: string | null;
  provider_service_identifier: string | null;
  provider_network_identifier: string | null;
  service_mode: 'fixed_package' | 'amount_based' | 'rate_based';
  network_identifier: string | null;
  currency: string | null;
  denomination: string | null;
  validity_days: number | null;
  card_country: string | null;
  card_format: string | null;
  source_metadata: Record<string, unknown>;
  is_available: boolean;
  status: string;
  mapped_product_id: string | null;
  first_seen_at: string;
  last_seen_at: string;
}

export interface DiscoveryPage {
  items: CatalogueDiscovery[];
  page: number;
  page_size: number;
  total: number;
  total_pages: number;
}

export interface ProviderComparison {
  product: {
    id: string;
    code: string;
    name: string;
    currency: string | null;
    selling_price: {
      amount: string;
      currency: string;
      pricing_method: string;
      effective_from: string;
    } | null;
  };
  providers: Array<{
    provider_id: string;
    provider_code: string;
    provider_name: string;
    variant_id: string;
    provider_product_identifier: string;
    provider_catalogue_value: string | null;
    provider_catalogue_currency: string | null;
    is_available: boolean;
    cost: {
      amount: string | null;
      currency: string;
      evidence_class: ProviderCostEvidenceClass;
      source_reference: string | null;
      effective_from: string;
      observed_at: string;
      expires_at: string | null;
    } | null;
    margin: {
      amount: string | null;
      currency: string | null;
      classification: ProviderMarginClassification;
    };
  }>;
}

export interface NewProductMapping {
  family_id: string;
  code: string;
  name: string;
  currency?: string;
  service_mode: 'fixed_package' | 'amount_based' | 'rate_based';
  network_identifier?: string;
  denomination?: string;
  validity_days?: number;
  card_country?: string;
  card_format?: string;
}

export interface ProviderCostObservation {
  variant_id: string;
  amount: string;
  currency: string;
  evidence_class: 'ADMIN_CONFIGURED';
  source_reference: string;
  effective_from: string;
  effective_until?: string;
  expires_at?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function record(value: unknown, message: string): Record<string, unknown> {
  if (!isRecord(value)) throw new Error(message);
  return value;
}

function string(value: Record<string, unknown>, key: string, message: string): string {
  if (typeof value[key] !== 'string') throw new Error(message);
  return value[key];
}

function isProviderCostEvidenceClass(value: string): value is ProviderCostEvidenceClass {
  return value === 'VERIFIED_ACTUAL'
    || value === 'VERIFIED_CONTRACTUAL'
    || value === 'ADMIN_CONFIGURED'
    || value === 'UNAVAILABLE';
}

function isProviderMarginClassification(value: string): value is ProviderMarginClassification {
  return value === 'VERIFIED' || value === 'ESTIMATED' || value === 'UNAVAILABLE';
}

function nullableString(value: Record<string, unknown>, key: string, message: string): string | null {
  if (value[key] !== null && value[key] !== undefined && typeof value[key] !== 'string') {
    throw new Error(message);
  }
  return typeof value[key] === 'string' ? value[key] : null;
}

function boolean(value: Record<string, unknown>, key: string, message: string): boolean {
  if (typeof value[key] !== 'boolean') throw new Error(message);
  return value[key];
}

function optionalBoolean(value: Record<string, unknown>, key: string): boolean {
  return typeof value[key] === 'boolean' ? value[key] : false;
}

function integer(value: Record<string, unknown>, key: string, message: string): number {
  if (typeof value[key] !== 'number' || !Number.isInteger(value[key])) throw new Error(message);
  return value[key];
}

function stringArray(value: Record<string, unknown>, key: string, message: string): string[] {
  const items = value[key];
  if (!Array.isArray(items) || !items.every((item): item is string => typeof item === 'string')) {
    throw new Error(message);
  }
  return items;
}

function parseProvider(item: unknown): ProviderSetup {
  const message = 'The server returned invalid provider setup data.';
  const data = record(item, message);
  const environment = nullableString(data, 'environment', message);
  if (environment !== null && environment !== 'sandbox' && environment !== 'production') {
    throw new Error(message);
  }
  return {
    id: nullableString(data, 'id', message),
    code: string(data, 'code', message),
    name: string(data, 'name', message),
    category: nullableString(data, 'category', message),
    status: string(data, 'status', message),
    is_active: boolean(data, 'is_active', message),
    environment,
    supported_categories: stringArray(data, 'supported_categories', message),
    catalogue_categories: stringArray(data, 'catalogue_categories', message),
    connection_test_supported: boolean(data, 'connection_test_supported', message),
    health_status: nullableString(data, 'health_status', message),
    ...(data.connection_evidence_current !== undefined
      ? { connection_evidence_current: optionalBoolean(data, 'connection_evidence_current') }
      : {}),
    last_checked_at: nullableString(data, 'last_checked_at', message),
    last_successful_check_at: nullableString(data, 'last_successful_check_at', message),
    last_failed_check_at: nullableString(data, 'last_failed_check_at', message),
    last_catalogue_sync_at: nullableString(data, 'last_catalogue_sync_at', message),
    last_catalogue_sync_status: nullableString(data, 'last_catalogue_sync_status', message),
    runtime_configuration_ready: boolean(data, 'runtime_configuration_ready', message),
    production_endpoint_validated: optionalBoolean(data, 'production_endpoint_validated'),
    production_readiness_ready: optionalBoolean(data, 'production_readiness_ready'),
    catalogue_retrieval_ready: optionalBoolean(data, 'catalogue_retrieval_ready'),
    ...(data.catalogue_sync_eligible !== undefined
      ? { catalogue_sync_eligible: optionalBoolean(data, 'catalogue_sync_eligible') }
      : {}),
    activation_supported: optionalBoolean(data, 'activation_supported'),
    partner_approval_required: optionalBoolean(data, 'partner_approval_required'),
    ...(data.sogo_partner_approval_attested !== undefined
      ? { sogo_partner_approval_attested: optionalBoolean(data, 'sogo_partner_approval_attested') }
      : {}),
    ...(data.sogo_partner_approval_attested_at !== undefined
      ? { sogo_partner_approval_attested_at: nullableString(data, 'sogo_partner_approval_attested_at', message) }
      : {}),
    sandbox_fallback_blocked: optionalBoolean(data, 'sandbox_fallback_blocked'),
    unsupported_integration: optionalBoolean(data, 'unsupported_integration'),
    missing_configuration: stringArray(data, 'missing_configuration', message),
    configuration_notes: stringArray(data, 'configuration_notes', message),
  };
}

function parseServiceIntegration(item: unknown): ServiceIntegrationSetup {
  const message = 'The server returned invalid service integration data.';
  const data = record(item, message);
  const implementationStatus = string(data, 'implementation_status', message);
  if (implementationStatus !== 'implemented'
    && implementationStatus !== 'partial'
    && implementationStatus !== 'unavailable') throw new Error(message);
  return {
    code: string(data, 'code', message),
    name: string(data, 'name', message),
    area: string(data, 'area', message),
    implementation_status: implementationStatus,
    configuration_ready: boolean(data, 'configuration_ready', message),
    ...(data.catalogue_retrieval_supported !== undefined
      ? { catalogue_retrieval_supported: optionalBoolean(data, 'catalogue_retrieval_supported') }
      : {}),
    missing_configuration: stringArray(data, 'missing_configuration', message),
    capabilities: stringArray(data, 'capabilities', message),
    unavailable_capabilities: stringArray(data, 'unavailable_capabilities', message),
    connection_test_supported: boolean(data, 'connection_test_supported', message),
    configuration_notes: stringArray(data, 'configuration_notes', message),
  };
}

function parseDiscovery(item: unknown): CatalogueDiscovery {
  const message = 'The server returned invalid catalogue discovery data.';
  const data = record(item, message);
  if (!isRecord(data.source_metadata)) throw new Error(message);
  const validityDays = data.validity_days;
  if (validityDays !== null && validityDays !== undefined
    && (typeof validityDays !== 'number' || !Number.isInteger(validityDays))) throw new Error(message);
  const serviceMode = data.service_mode;
  if (serviceMode !== 'fixed_package' && serviceMode !== 'amount_based' && serviceMode !== 'rate_based') {
    throw new Error(message);
  }
  return {
    id: string(data, 'id', message),
    provider_id: string(data, 'provider_id', message),
    provider_code: string(data, 'provider_code', message),
    provider_name: string(data, 'provider_name', message),
    family_id: string(data, 'family_id', message),
    family_code: string(data, 'family_code', message),
    provider_package_identifier: string(data, 'provider_package_identifier', message),
    provider_package_name: nullableString(data, 'provider_package_name', message),
    provider_service_identifier: nullableString(data, 'provider_service_identifier', message),
    provider_network_identifier: nullableString(data, 'provider_network_identifier', message),
    service_mode: serviceMode,
    network_identifier: nullableString(data, 'network_identifier', message),
    currency: nullableString(data, 'currency', message),
    denomination: nullableString(data, 'denomination', message),
    validity_days: typeof validityDays === 'number' ? validityDays : null,
    card_country: nullableString(data, 'card_country', message),
    card_format: nullableString(data, 'card_format', message),
    source_metadata: data.source_metadata,
    is_available: boolean(data, 'is_available', message),
    status: string(data, 'status', message),
    mapped_product_id: nullableString(data, 'mapped_product_id', message),
    first_seen_at: string(data, 'first_seen_at', message),
    last_seen_at: string(data, 'last_seen_at', message),
  };
}

function parseDiscoveryPage(value: unknown): DiscoveryPage {
  const message = 'The server returned invalid catalogue discovery pagination data.';
  const data = record(value, message);
  if (!Array.isArray(data.items)) throw new Error('The server returned invalid catalogue discovery records.');
  return {
    items: data.items.map(parseDiscovery),
    page: integer(data, 'page', message),
    page_size: integer(data, 'page_size', message),
    total: integer(data, 'total', message),
    total_pages: integer(data, 'total_pages', message),
  };
}

function parseProviderIdentity(value: unknown): ProviderIdentity {
  const message = 'The server returned invalid provider identity data.';
  const data = record(value, message);
  return {
    id: string(data, 'id', message),
    code: string(data, 'code', message),
    name: string(data, 'name', message),
  };
}

function parseComparison(value: unknown): ProviderComparison {
  const message = 'The server returned invalid provider comparison data.';
  const data = record(value, message);
  const product = record(data.product, message);
  const sellingPrice = product.selling_price === null
    ? null
    : record(product.selling_price, message);
  if (!Array.isArray(data.providers)) throw new Error(message);
  const parsedProviders = data.providers.map((item) => {
    const provider = record(item, message);
    const cost = provider.cost === null
      ? null
      : record(provider.cost, message);
    const margin = record(provider.margin, message);
    const classification = string(margin, 'classification', message);
    if (!isProviderMarginClassification(classification)) {
      throw new Error('The server returned an unsupported margin classification.');
    }
    const evidenceClass = cost ? string(cost, 'evidence_class', message) : null;
    if (evidenceClass !== null && !isProviderCostEvidenceClass(evidenceClass)) {
      throw new Error('The server returned an unsupported cost evidence class.');
    }
    let parsedCost: ProviderComparison['providers'][number]['cost'] = null;
    if (cost && evidenceClass !== null && isProviderCostEvidenceClass(evidenceClass)) {
      parsedCost = {
        amount: nullableString(cost, 'amount', message),
        currency: string(cost, 'currency', message),
        evidence_class: evidenceClass,
        source_reference: nullableString(cost, 'source_reference', message),
        effective_from: string(cost, 'effective_from', message),
        observed_at: string(cost, 'observed_at', message),
        expires_at: nullableString(cost, 'expires_at', message),
      };
    }
    return {
      provider_id: string(provider, 'provider_id', message),
      provider_code: string(provider, 'provider_code', message),
      provider_name: string(provider, 'provider_name', message),
      variant_id: string(provider, 'variant_id', message),
      provider_product_identifier: string(provider, 'provider_product_identifier', message),
      provider_catalogue_value: nullableString(provider, 'provider_catalogue_value', message),
      provider_catalogue_currency: nullableString(provider, 'provider_catalogue_currency', message),
      is_available: boolean(provider, 'is_available', message),
      cost: parsedCost,
      margin: {
        amount: nullableString(margin, 'amount', message),
        currency: nullableString(margin, 'currency', message),
        classification,
      },
    };
  });
  return {
    product: {
      id: string(product, 'id', message),
      code: string(product, 'code', message),
      name: string(product, 'name', message),
      currency: nullableString(product, 'currency', message),
      selling_price: sellingPrice ? {
        amount: string(sellingPrice, 'amount', message),
        currency: string(sellingPrice, 'currency', message),
        pricing_method: string(sellingPrice, 'pricing_method', message),
        effective_from: string(sellingPrice, 'effective_from', message),
      } : null,
    },
    providers: parsedProviders,
  };
}

function queryString(filters: Record<string, string | number | undefined>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value !== undefined && value !== '') params.set(key, String(value));
  }
  return params.toString();
}

function sendJson(path: string, payload: unknown): Promise<unknown> {
  return requestAdminApi(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export async function fetchProviderSetup(): Promise<ProviderSetupResponse> {
  const data = record(await requestAdminApi('/admin/providers/setup'), 'The server returned invalid provider setup data.');
  if (!Array.isArray(data.items)
    || (data.service_integrations !== undefined && !Array.isArray(data.service_integrations))) {
    throw new Error('The server returned invalid provider setup data.');
  }
  return {
    providers: data.items.map(parseProvider),
    service_integrations: (data.service_integrations ?? []).map(parseServiceIntegration),
  };
}

export async function createProvider(payload: {
  code: string;
  name: string;
  category: string;
  description?: string;
  environment?: ProviderEnvironment;
}): Promise<ProviderIdentity> {
  return parseProviderIdentity(await sendJson('/admin/providers', payload));
}

export async function configureProviderEnvironment(
  providerId: string,
  environment: ProviderEnvironment,
): Promise<ProviderSetup> {
  const response = record(await sendJson(
    `/admin/providers/${encodeURIComponent(providerId)}/configure`,
    { action: 'update', config: { environment } },
  ), 'The server returned invalid provider configuration data.');
  if (!response.data || typeof response.data !== 'object') {
    throw new Error('The server returned invalid provider configuration data.');
  }
  return parseProvider(response.data);
}

export async function attestSogoPartnerApproval(
  providerId: string,
  evidenceReference: string,
): Promise<ProviderSetup> {
  const response = record(await sendJson(
    `/admin/providers/${encodeURIComponent(providerId)}/configure`,
    {
      action: 'attest_sogo_partner_approval',
      config: { evidence_reference: evidenceReference },
    },
  ), 'The server returned invalid provider approval data.');
  if (!response.data || typeof response.data !== 'object') {
    throw new Error('The server returned invalid provider approval data.');
  }
  return parseProvider(response.data);
}

export async function activateProvider(providerId: string): Promise<ProviderSetup> {
  const response = record(await sendJson(
    `/admin/providers/${encodeURIComponent(providerId)}/activate`,
    {},
  ), 'The server returned invalid provider activation data.');
  if (!response.data || typeof response.data !== 'object') {
    throw new Error('The server returned invalid provider activation data.');
  }
  const provider = parseProvider(response.data);
  if (!provider.is_active || provider.status.trim().toLowerCase() !== 'active') {
    throw new Error('The server did not confirm the provider as active.');
  }
  return provider;
}

export async function deactivateProvider(providerId: string): Promise<ProviderSetup> {
  const response = record(await sendJson(
    `/admin/providers/${encodeURIComponent(providerId)}/deactivate`,
    {},
  ), 'The server returned invalid provider deactivation data.');
  if (!response.data || typeof response.data !== 'object') {
    throw new Error('The server returned invalid provider deactivation data.');
  }
  const provider = parseProvider(response.data);
  if (provider.is_active || provider.status.trim().toLowerCase() !== 'inactive') {
    throw new Error('The server did not confirm the provider as inactive.');
  }
  return provider;
}

export async function initializeProviderIdentities(): Promise<{
  created: ProviderIdentity[];
  existing: ProviderIdentity[];
}> {
  const data = record(await sendJson('/admin/providers/initialize', {}), 'The server returned invalid provider initialization data.');
  if (!Array.isArray(data.created) || !Array.isArray(data.existing)) {
    throw new Error('The server returned invalid provider initialization data.');
  }
  return {
    created: data.created.map(parseProviderIdentity),
    existing: data.existing.map(parseProviderIdentity),
  };
}

export async function testProviderConnection(providerId: string): Promise<ProviderConnectionResult> {
  const data = record(
    await sendJson(`/admin/providers/${encodeURIComponent(providerId)}/test-connection`, {}),
    'The server returned invalid provider connection-test data.',
  );
  const status = string(data, 'status', 'The server returned invalid provider connection-test data.');
  if (status !== 'verified') throw new Error('The server returned an unsupported provider connection-test status.');
  return {
    provider_id: string(data, 'provider_id', 'The server returned invalid provider connection-test data.'),
    provider_code: string(data, 'provider_code', 'The server returned invalid provider connection-test data.'),
    status,
    verified_at: string(data, 'verified_at', 'The server returned invalid provider connection-test data.'),
    check_type: string(data, 'check_type', 'The server returned invalid provider connection-test data.'),
  };
}

export async function fetchDiscoveries(filters: {
  page: number;
  page_size: number;
  status?: string;
  provider_id?: string;
  family_id?: string;
}): Promise<DiscoveryPage> {
  return parseDiscoveryPage(await requestAdminApi(
    `/admin/catalogue/discoveries?${queryString(filters)}`,
  ));
}

export async function mapDiscovery(
  id: string,
  payload: { product_id: string } | { new_product: NewProductMapping },
): Promise<void> {
  await sendJson(`/admin/catalogue/discoveries/${encodeURIComponent(id)}/map`, payload);
}

export async function rejectDiscovery(id: string, reason: string): Promise<void> {
  await sendJson(`/admin/catalogue/discoveries/${encodeURIComponent(id)}/reject`, { reason });
}

export async function fetchProviderComparison(productId: string): Promise<ProviderComparison> {
  return parseComparison(await requestAdminApi(
    `/admin/catalogue/products/${encodeURIComponent(productId)}/provider-comparison`,
  ));
}

export async function createProviderCostObservation(
  productId: string,
  payload: ProviderCostObservation,
): Promise<void> {
  await sendJson(
    `/admin/catalogue/products/${encodeURIComponent(productId)}/provider-cost-observations`,
    payload,
  );
}
