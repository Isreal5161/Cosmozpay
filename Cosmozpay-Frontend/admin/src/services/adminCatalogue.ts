import { requestAdminApi } from './adminAuth';

export interface AdminPage<T> {
  items: T[];
  page: number;
  page_size: number;
  total: number;
  total_pages: number;
}

export interface ProductFamily {
  id: string;
  code: string;
  name: string;
  description: string | null;
  is_active: boolean;
  sort_order: number;
  product_count: number;
  created_at: string;
  updated_at: string;
}

export type ServiceMode = 'fixed_package' | 'amount_based' | 'rate_based';

export interface CustomerProduct {
  id: string;
  family_id: string;
  family_code: string;
  family_name: string;
  code: string;
  name: string;
  description: string | null;
  currency: string | null;
  service_mode: ServiceMode;
  is_active: boolean;
  sort_order: number;
  network_identifier: string | null;
  denomination: string | null;
  validity_days: number | null;
  validity_unit: string | null;
  meter_type: string | null;
  service_identifier: string | null;
  card_country: string | null;
  card_format: string | null;
  display_metadata: string | null;
  provider_variant_count: number;
  selling_price_count: number;
  created_at: string;
  updated_at: string;
}

export interface ProviderVariant {
  id: string;
  product_id: string;
  product_code: string;
  product_name: string;
  family_id: string;
  family_code: string;
  provider_id: string;
  provider_code: string;
  provider_name: string;
  provider_package_identifier: string;
  provider_package_name: string | null;
  provider_service_identifier: string | null;
  provider_network_identifier: string | null;
  source_metadata: Record<string, unknown>;
  is_available: boolean;
  priority: number;
  last_synced_at: string | null;
  sync_status: string;
  sync_error: string | null;
  created_at: string;
  updated_at: string;
}

export type PricingMethod = 'fixed_amount' | 'fixed_fee' | 'percentage_markup' | 'giftcard_rate';

export interface SellingPrice {
  id: string;
  product_id: string;
  product_code: string;
  product_name: string;
  family_id: string;
  family_code: string;
  currency: string;
  pricing_method: PricingMethod;
  fixed_amount: string | null;
  fixed_fee: string | null;
  percentage: string | null;
  rate: string | null;
  effective_from: string;
  effective_until: string | null;
  is_active: boolean;
  effective_status: 'current' | 'upcoming' | 'expired' | 'inactive';
  revision: number;
  evidence_note: string | null;
  created_by: string;
  updated_by: string;
  created_at: string;
  updated_at: string;
}

export interface SyncCapability {
  provider_code: string;
  family_code: string;
  supported: boolean;
  implementation_status: string;
  live_api_verified: boolean;
  reason: string | null;
  runtime_configuration_ready: boolean;
  missing_configuration: string[];
  configuration_notes: string[];
}

export interface SyncRun {
  id: string;
  provider_id: string | null;
  provider_code: string | null;
  provider_name: string | null;
  product_family_id: string | null;
  product_family_code: string | null;
  product_family_name: string | null;
  trigger_source: string;
  initiated_by: string | null;
  status: string;
  started_at: string;
  completed_at: string | null;
  added_count: number;
  updated_count: number;
  deactivated_count: number;
  error_summary: string | null;
  failure_code: string | null;
}

export interface ProductFamilyCreate {
  code: string;
  name: string;
  description?: string | null;
  sort_order?: number;
}

export type ProductFamilyUpdate = Partial<Omit<ProductFamilyCreate, 'code'>> & {
  is_active?: boolean;
};

export interface ProductCreate {
  family_id: string;
  code: string;
  name: string;
  description?: string | null;
  currency?: string | null;
  service_mode: ServiceMode;
  is_active?: boolean;
  sort_order?: number;
  network_identifier?: string | null;
  denomination?: string | null;
  validity_days?: number | null;
  validity_unit?: string | null;
  meter_type?: string | null;
  service_identifier?: string | null;
  card_country?: string | null;
  card_format?: string | null;
  display_metadata?: string | null;
}

export type ProductUpdate = Partial<Omit<ProductCreate, 'code'>>;

export interface SellingPriceCreate {
  product_id: string;
  currency: string;
  pricing_method: PricingMethod;
  fixed_amount?: string | null;
  fixed_fee?: string | null;
  percentage?: string | null;
  rate?: string | null;
  effective_from: string;
  effective_until?: string | null;
  evidence_note?: string | null;
}

export type SellingPriceRevision = Omit<SellingPriceCreate, 'product_id'>;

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

function stringArray(value: Record<string, unknown>, key: string, message: string): string[] {
  if (!Array.isArray(value[key]) || value[key].some((item) => typeof item !== 'string')) {
    throw new Error(message);
  }
  return value[key];
}

function integer(value: Record<string, unknown>, key: string, message: string): number {
  if (typeof value[key] !== 'number' || !Number.isInteger(value[key])) throw new Error(message);
  return value[key];
}

function isServiceMode(value: string): value is ServiceMode {
  return value === 'fixed_package' || value === 'amount_based' || value === 'rate_based';
}

function isPricingMethod(value: string): value is PricingMethod {
  return value === 'fixed_amount'
    || value === 'fixed_fee'
    || value === 'percentage_markup'
    || value === 'giftcard_rate';
}

function isEffectiveStatus(value: string): value is SellingPrice['effective_status'] {
  return value === 'current' || value === 'upcoming' || value === 'expired' || value === 'inactive';
}

function parsePage<T>(value: unknown, parseItem: (item: unknown) => T): AdminPage<T> {
  const message = 'The server returned invalid catalogue pagination data.';
  const data = record(value, message);
  if (!Array.isArray(data.items)) throw new Error('The server returned invalid catalogue records.');
  return {
    items: data.items.map(parseItem),
    page: integer(data, 'page', message),
    page_size: integer(data, 'page_size', message),
    total: integer(data, 'total', message),
    total_pages: integer(data, 'total_pages', message),
  };
}

function parseFamily(value: unknown): ProductFamily {
  const message = 'The server returned invalid product-family data.';
  const data = record(value, message);
  return {
    id: string(data, 'id', message),
    code: string(data, 'code', message),
    name: string(data, 'name', message),
    description: nullableString(data, 'description', message),
    is_active: boolean(data, 'is_active', message),
    sort_order: integer(data, 'sort_order', message),
    product_count: integer(data, 'product_count', message),
    created_at: string(data, 'created_at', message),
    updated_at: string(data, 'updated_at', message),
  };
}

function parseProduct(value: unknown): CustomerProduct {
  const message = 'The server returned invalid customer-product data.';
  const data = record(value, message);
  const serviceMode = string(data, 'service_mode', message);
  if (!isServiceMode(serviceMode)) {
    throw new Error('The server returned an unsupported product service mode.');
  }
  const nullableInteger = (key: string) => {
    if (data[key] === null || data[key] === undefined) return null;
    return integer(data, key, message);
  };
  return {
    id: string(data, 'id', message),
    family_id: string(data, 'family_id', message),
    family_code: string(data, 'family_code', message),
    family_name: string(data, 'family_name', message),
    code: string(data, 'code', message),
    name: string(data, 'name', message),
    description: nullableString(data, 'description', message),
    currency: nullableString(data, 'currency', message),
    service_mode: serviceMode,
    is_active: boolean(data, 'is_active', message),
    sort_order: integer(data, 'sort_order', message),
    network_identifier: nullableString(data, 'network_identifier', message),
    denomination: nullableString(data, 'denomination', message),
    validity_days: nullableInteger('validity_days'),
    validity_unit: nullableString(data, 'validity_unit', message),
    meter_type: nullableString(data, 'meter_type', message),
    service_identifier: nullableString(data, 'service_identifier', message),
    card_country: nullableString(data, 'card_country', message),
    card_format: nullableString(data, 'card_format', message),
    display_metadata: nullableString(data, 'display_metadata', message),
    provider_variant_count: integer(data, 'provider_variant_count', message),
    selling_price_count: integer(data, 'selling_price_count', message),
    created_at: string(data, 'created_at', message),
    updated_at: string(data, 'updated_at', message),
  };
}

function parseVariant(value: unknown): ProviderVariant {
  const message = 'The server returned invalid provider-variant data.';
  const data = record(value, message);
  const metadata = data.source_metadata;
  if (!isRecord(metadata)) throw new Error(message);
  return {
    id: string(data, 'id', message),
    product_id: string(data, 'product_id', message),
    product_code: string(data, 'product_code', message),
    product_name: string(data, 'product_name', message),
    family_id: string(data, 'family_id', message),
    family_code: string(data, 'family_code', message),
    provider_id: string(data, 'provider_id', message),
    provider_code: string(data, 'provider_code', message),
    provider_name: string(data, 'provider_name', message),
    provider_package_identifier: string(data, 'provider_package_identifier', message),
    provider_package_name: nullableString(data, 'provider_package_name', message),
    provider_service_identifier: nullableString(data, 'provider_service_identifier', message),
    provider_network_identifier: nullableString(data, 'provider_network_identifier', message),
    source_metadata: metadata,
    is_available: boolean(data, 'is_available', message),
    priority: integer(data, 'priority', message),
    last_synced_at: nullableString(data, 'last_synced_at', message),
    sync_status: string(data, 'sync_status', message),
    sync_error: nullableString(data, 'sync_error', message),
    created_at: string(data, 'created_at', message),
    updated_at: string(data, 'updated_at', message),
  };
}

function parseSellingPrice(value: unknown): SellingPrice {
  const message = 'The server returned invalid selling-price data.';
  const data = record(value, message);
  const method = string(data, 'pricing_method', message);
  if (!isPricingMethod(method)) {
    throw new Error('The server returned an unsupported selling-price method.');
  }
  const effectiveStatus = string(data, 'effective_status', message);
  if (!isEffectiveStatus(effectiveStatus)) {
    throw new Error('The server returned an unsupported selling-price status.');
  }
  return {
    id: string(data, 'id', message),
    product_id: string(data, 'product_id', message),
    product_code: string(data, 'product_code', message),
    product_name: string(data, 'product_name', message),
    family_id: string(data, 'family_id', message),
    family_code: string(data, 'family_code', message),
    currency: string(data, 'currency', message),
    pricing_method: method,
    fixed_amount: nullableString(data, 'fixed_amount', message),
    fixed_fee: nullableString(data, 'fixed_fee', message),
    percentage: nullableString(data, 'percentage', message),
    rate: nullableString(data, 'rate', message),
    effective_from: string(data, 'effective_from', message),
    effective_until: nullableString(data, 'effective_until', message),
    is_active: boolean(data, 'is_active', message),
    effective_status: effectiveStatus,
    revision: integer(data, 'revision', message),
    evidence_note: nullableString(data, 'evidence_note', message),
    created_by: string(data, 'created_by', message),
    updated_by: string(data, 'updated_by', message),
    created_at: string(data, 'created_at', message),
    updated_at: string(data, 'updated_at', message),
  };
}

function parseCapability(value: unknown): SyncCapability {
  const message = 'The server returned invalid synchronization capability data.';
  const data = record(value, message);
  return {
    provider_code: string(data, 'provider_code', message),
    family_code: string(data, 'family_code', message),
    supported: boolean(data, 'supported', message),
    implementation_status: string(data, 'implementation_status', message),
    live_api_verified: boolean(data, 'live_api_verified', message),
    reason: nullableString(data, 'reason', message),
    runtime_configuration_ready: boolean(data, 'runtime_configuration_ready', message),
    missing_configuration: stringArray(data, 'missing_configuration', message),
    configuration_notes: stringArray(data, 'configuration_notes', message),
  };
}

function parseSyncRun(value: unknown): SyncRun {
  const message = 'The server returned invalid synchronization-run data.';
  const data = record(value, message);
  return {
    id: string(data, 'id', message),
    provider_id: nullableString(data, 'provider_id', message),
    provider_code: nullableString(data, 'provider_code', message),
    provider_name: nullableString(data, 'provider_name', message),
    product_family_id: nullableString(data, 'product_family_id', message),
    product_family_code: nullableString(data, 'product_family_code', message),
    product_family_name: nullableString(data, 'product_family_name', message),
    trigger_source: string(data, 'trigger_source', message),
    initiated_by: nullableString(data, 'initiated_by', message),
    status: string(data, 'status', message),
    started_at: string(data, 'started_at', message),
    completed_at: nullableString(data, 'completed_at', message),
    added_count: integer(data, 'added_count', message),
    updated_count: integer(data, 'updated_count', message),
    deactivated_count: integer(data, 'deactivated_count', message),
    error_summary: nullableString(data, 'error_summary', message),
    failure_code: nullableString(data, 'failure_code', message),
  };
}

function queryString(filters: Record<string, string | number | boolean | undefined>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value !== undefined && value !== '') params.set(key, String(value));
  }
  return params.toString();
}

function recordList<T>(value: unknown, parseItem: (item: unknown) => T, message: string): T[] {
  if (!Array.isArray(value)) throw new Error(message);
  return value.map(parseItem);
}

async function sendJson(path: string, method: 'POST' | 'PATCH', payload?: unknown): Promise<unknown> {
  return requestAdminApi(path, {
    method,
    headers: payload === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: payload === undefined ? undefined : JSON.stringify(payload),
  });
}

export async function fetchFamilies(filters: {
  page: number;
  page_size: number;
  is_active?: boolean;
}): Promise<AdminPage<ProductFamily>> {
  return parsePage(
    await requestAdminApi(`/admin/catalogue/families?${queryString(filters)}`),
    parseFamily,
  );
}

export async function createFamily(payload: ProductFamilyCreate): Promise<ProductFamily> {
  return parseFamily(await sendJson('/admin/catalogue/families', 'POST', payload));
}

export async function updateFamily(id: string, payload: ProductFamilyUpdate): Promise<ProductFamily> {
  return parseFamily(await sendJson(`/admin/catalogue/families/${encodeURIComponent(id)}`, 'PATCH', payload));
}

export async function fetchProducts(filters: {
  page: number;
  page_size: number;
  family_id?: string;
  is_active?: boolean;
  currency?: string;
  search?: string;
}): Promise<AdminPage<CustomerProduct>> {
  return parsePage(
    await requestAdminApi(`/admin/catalogue/products?${queryString(filters)}`),
    parseProduct,
  );
}

export async function createProduct(payload: ProductCreate): Promise<CustomerProduct> {
  return parseProduct(await sendJson('/admin/catalogue/products', 'POST', payload));
}

export async function updateProduct(id: string, payload: ProductUpdate): Promise<CustomerProduct> {
  return parseProduct(await sendJson(`/admin/catalogue/products/${encodeURIComponent(id)}`, 'PATCH', payload));
}

export async function fetchVariants(filters: {
  page: number;
  page_size: number;
  family_id?: string;
  product_id?: string;
  provider_id?: string;
  is_available?: boolean;
}): Promise<AdminPage<ProviderVariant>> {
  return parsePage(
    await requestAdminApi(`/admin/catalogue/variants?${queryString(filters)}`),
    parseVariant,
  );
}

export async function updateVariantAvailability(id: string, is_available: boolean): Promise<ProviderVariant> {
  return parseVariant(await sendJson(
    `/admin/catalogue/variants/${encodeURIComponent(id)}/availability`,
    'PATCH',
    { is_available },
  ));
}

export async function fetchSyncCapabilities(): Promise<SyncCapability[]> {
  return recordList(
    await requestAdminApi('/admin/catalogue/sync/capabilities'),
    parseCapability,
    'The server returned invalid synchronization capabilities.',
  );
}

export async function triggerSync(payload: {
  provider_code: string;
  family_code: string;
  network?: string | null;
}): Promise<SyncRun> {
  return parseSyncRun(await sendJson('/admin/catalogue/sync', 'POST', payload));
}

export async function fetchSyncRuns(filters: {
  page: number;
  page_size: number;
  provider_id?: string;
  family_id?: string;
  status?: string;
}): Promise<AdminPage<SyncRun>> {
  return parsePage(
    await requestAdminApi(`/admin/catalogue/sync-runs?${queryString(filters)}`),
    parseSyncRun,
  );
}

export async function fetchSyncRun(id: string): Promise<SyncRun> {
  return parseSyncRun(await requestAdminApi(`/admin/catalogue/sync-runs/${encodeURIComponent(id)}`));
}

export async function fetchPrices(filters: {
  page: number;
  page_size: number;
  product_id?: string;
  family_id?: string;
  currency?: string;
  effective_status?: SellingPrice['effective_status'];
}): Promise<AdminPage<SellingPrice>> {
  return parsePage(
    await requestAdminApi(`/admin/catalogue/prices?${queryString(filters)}`),
    parseSellingPrice,
  );
}

export async function fetchCurrentPrice(productId: string, currency: string): Promise<SellingPrice> {
  const params = queryString({ currency });
  return parseSellingPrice(await requestAdminApi(
    `/admin/catalogue/products/${encodeURIComponent(productId)}/prices/current?${params}`,
  ));
}

export async function createPrice(payload: SellingPriceCreate): Promise<SellingPrice> {
  return parseSellingPrice(await sendJson('/admin/catalogue/prices', 'POST', payload));
}

export async function revisePrice(id: string, payload: SellingPriceRevision): Promise<SellingPrice> {
  return parseSellingPrice(await sendJson(
    `/admin/catalogue/prices/${encodeURIComponent(id)}/revise`,
    'POST',
    payload,
  ));
}

export async function deactivatePrice(id: string): Promise<SellingPrice> {
  return parseSellingPrice(await sendJson(`/admin/catalogue/prices/${encodeURIComponent(id)}/deactivate`, 'POST'));
}
