import { useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useAdminAuth } from '../auth/AdminAuthContext';
import AdminFeedback, { presentAdminError, type AdminErrorPresentation } from '../components/AdminFeedback';
import Modal from '../components/Modal';
import AdminPageHeader from '../components/AdminPageHeader';
import {
  createPrice,
  createProduct,
  fetchFamilies,
  fetchPrices,
  fetchProducts,
  fetchSyncCapabilities,
  fetchSyncRuns,
  fetchVariants,
  revisePrice,
  triggerSync,
  updateProduct,
  type AdminPage,
  type CustomerProduct,
  type ProductFamily,
  type ProviderVariant,
  type SellingPrice,
  type SyncCapability,
  type SyncRun,
} from '../services/adminCatalogue';
import {
  fetchDiscoveries,
  fetchProviderComparison,
  fetchProviderSetup,
  mapDiscovery,
  type ProviderComparison,
  type ProviderSetupResponse,
  type CatalogueDiscovery,
} from '../services/adminProviderOperations';

const API_PAGE_SIZE = 100;
const DEFAULT_NETWORKS = [
  { id: 'mtn', label: 'MTN' },
  { id: 'airtel', label: 'Airtel' },
  { id: 'glo', label: 'Glo' },
  { id: '9mobile', label: '9mobile' },
] as const;

const PROVIDER_LABELS: Record<string, string> = {
  aidapay: 'AidaPay',
  clubconnect: 'ClubKonnect',
  sogo: 'Sogo',
  vtugate: 'VTUGate',
  vtung: 'VTU.ng',
};

const CATEGORIES = [
  { id: 'airtime', label: 'Airtime', familyKeys: ['airtime'] },
  { id: 'data', label: 'Data', familyKeys: ['data'] },
  { id: 'electricity', label: 'Electricity', familyKeys: ['electricity'] },
  { id: 'tv', label: 'TV', familyKeys: ['tv', 'tvsubscription', 'tvandcable'] },
  { id: 'education', label: 'Education', familyKeys: ['education'] },
  { id: 'gift_cards', label: 'Gift Cards', familyKeys: ['giftcards', 'giftcard'] },
  { id: 'others', label: 'Others', familyKeys: [] },
] as const;

type CategoryId = (typeof CATEGORIES)[number]['id'];

interface CatalogueData {
  allFamilies: ProductFamily[];
  families: ProductFamily[];
  products: CustomerProduct[];
  variants: ProviderVariant[];
  prices: SellingPrice[];
  capabilities: SyncCapability[];
  discoveries: CatalogueDiscovery[];
  providerSetup: ProviderSetupResponse | null;
}

interface PriceDraft {
  currency: string;
  amount: string;
  effective_from: string;
  effective_until: string;
  evidence_note: string;
}

const EMPTY_CATALOGUE: CatalogueData = {
  allFamilies: [],
  families: [],
  products: [],
  variants: [],
  prices: [],
  capabilities: [],
  discoveries: [],
  providerSetup: null,
};

function normalizeCode(value: string): string {
  return value.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
}

function familyMatchesCategory(family: ProductFamily, categoryId: CategoryId): boolean {
  const category = CATEGORIES.find((item) => item.id === categoryId);
  if (!category) return false;
  if (categoryId === 'others') {
    return !CATEGORIES
      .filter((item) => item.id !== 'others')
      .some((item) => item.familyKeys.some((key) => {
        const familyValues = [normalizeCode(family.code), normalizeCode(family.name)];
        return familyValues.some((value) => value === key || value.startsWith(key));
      }));
  }
  const familyValues = [normalizeCode(family.code), normalizeCode(family.name)];
  return familyValues.some((value) => category.familyKeys.some((key) => value === key || value.startsWith(key)));
}

function familyCodeMatchesCategory(familyCode: string, categoryId: CategoryId): boolean {
  const category = CATEGORIES.find((item) => item.id === categoryId);
  if (!category) return false;
  const normalized = normalizeCode(familyCode);
  if (categoryId === 'others') {
    return !CATEGORIES
      .filter((item) => item.id !== 'others')
      .some((item) => item.familyKeys.some((key) => normalized === key || normalized.startsWith(key)));
  }
  return category.familyKeys.some((key) => normalized === key || normalized.startsWith(key));
}

function normalizeNetwork(value: string | null | undefined): string | null {
  if (!value) return null;
  const normalized = normalizeCode(value);
  if (normalized.startsWith('mtn')) return 'mtn';
  if (normalized.startsWith('airtel')) return 'airtel';
  if (normalized.startsWith('glo')) return 'glo';
  if (normalized.startsWith('9mobile') || normalized.startsWith('etisalat')) return '9mobile';
  return null;
}

async function fetchAllPages<T>(
  loadPage: (page: number, pageSize: number) => Promise<AdminPage<T>>,
): Promise<T[]> {
  const firstPage = await loadPage(1, API_PAGE_SIZE);
  const items = [...firstPage.items];
  for (let page = 2; page <= firstPage.total_pages; page += 1) {
    const nextPage = await loadPage(page, API_PAGE_SIZE);
    items.push(...nextPage.items);
  }
  return items;
}

async function loadCategoryData(categoryId: CategoryId): Promise<CatalogueData> {
  const [allFamilies, capabilities, discoveryPage, providerSetup] = await Promise.all([
    fetchAllPages((page, page_size) => fetchFamilies({ page, page_size })),
    fetchSyncCapabilities(),
    fetchAllPages((page, page_size) => fetchDiscoveries({ page, page_size })),
    fetchProviderSetup(),
  ]);
  const discoveries = discoveryPage as CatalogueDiscovery[];
  const families = allFamilies.filter((family) => familyMatchesCategory(family, categoryId));
  const familyData = await Promise.all(families.map(async (family) => {
    const [products, variants, prices] = await Promise.all([
      fetchAllPages((page, page_size) => fetchProducts({ page, page_size, family_id: family.id })),
      fetchAllPages((page, page_size) => fetchVariants({ page, page_size, family_id: family.id })),
      fetchAllPages((page, page_size) => fetchPrices({ page, page_size, family_id: family.id })),
    ]);
    return { products, variants, prices };
  }));
  return {
    allFamilies,
    families,
    products: familyData.flatMap((data) => data.products),
    variants: familyData.flatMap((data) => data.variants),
    prices: familyData.flatMap((data) => data.prices),
    capabilities,
    discoveries,
    providerSetup,
  };
}

function canManage(role: string | undefined): boolean {
  return ['admin', 'super_admin'].includes((role ?? '').trim().toLowerCase().replace(/[\s-]/g, '_'));
}

function providerLabel(providerName: string | null, providerCode?: string | null): string {
  const identifier = (providerCode ?? providerName ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
  return PROVIDER_LABELS[identifier] ?? providerName?.trim() ?? providerCode?.trim() ?? 'Provider identity unavailable';
}

function syncStatusLabel(status: string): string {
  return status.toLowerCase().replace(/_/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function formatDate(value: string | null): string {
  if (!value) return 'Not recorded';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Not recorded' : date.toLocaleString();
}

function localDateTimeInput(date: Date): string {
  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return localDate.toISOString().slice(0, 16);
}

function variantsForProduct(product: CustomerProduct, variants: ProviderVariant[]): ProviderVariant[] {
  return variants.filter((variant) => variant.product_id === product.id);
}

function pricesForProduct(product: CustomerProduct, prices: SellingPrice[]): SellingPrice[] {
  return prices.filter((price) => price.product_id === product.id);
}

function currentPrices(prices: SellingPrice[]): SellingPrice[] {
  return prices
    .filter((price) => price.is_active && price.effective_status === 'current')
    .sort((left, right) => left.currency.localeCompare(right.currency));
}

function getCapability(
  variant: ProviderVariant,
  capabilities: SyncCapability[],
): SyncCapability | undefined {
  return capabilities.find((capability) =>
    capability.provider_code.toLowerCase() === variant.provider_code.toLowerCase()
      && capability.family_code.toLowerCase() === variant.family_code.toLowerCase(),
  );
}

function isUsableMapping(variant: ProviderVariant, capabilities: SyncCapability[]): boolean {
  return variant.is_available
    && variant.sync_status.toLowerCase() === 'succeeded'
    && getCapability(variant, capabilities)?.supported === true;
}

function networkForProduct(product: CustomerProduct, variants: ProviderVariant[]): string | null {
  const productNetwork = normalizeNetwork(product.network_identifier);
  if (productNetwork) return productNetwork;
  for (const variant of variantsForProduct(product, variants)) {
    const mappedNetwork = normalizeNetwork(variant.provider_network_identifier);
    if (mappedNetwork) return mappedNetwork;
  }
  return null;
}

function productMatchesNetwork(product: CustomerProduct, variants: ProviderVariant[], network: string): boolean {
  return product.network_identifier === network
    || networkForProduct(product, variants) === network
    || variantsForProduct(product, variants).some(
      (variant) => normalizeNetwork(variant.provider_network_identifier) === network,
    );
}

function priceLabel(price: SellingPrice): string {
  if (price.pricing_method === 'fixed_amount') {
    return `${price.currency} ${price.fixed_amount ?? '—'}`;
  }
  if (price.pricing_method === 'fixed_fee') {
    return `${price.currency} ${price.fixed_fee ?? '—'} fixed fee`;
  }
  if (price.pricing_method === 'percentage_markup') {
    return `${price.percentage ?? '—'}% markup`;
  }
  return `${price.rate ?? '—'} rate`;
}

function productPriceLabel(product: CustomerProduct, prices: SellingPrice[]): string {
  const activePrices = currentPrices(pricesForProduct(product, prices));
  if (activePrices.length === 0) return 'Not configured';
  return activePrices.map(priceLabel).join(' · ');
}

function productAvailability(
  product: CustomerProduct,
  variants: ProviderVariant[],
  prices: SellingPrice[],
  capabilities: SyncCapability[],
): { available: boolean; reason: string } {
  if (!product.is_active) return { available: false, reason: 'Product is disabled' };

  const productVariants = variantsForProduct(product, variants);
  if (!productVariants.some((variant) => isUsableMapping(variant, capabilities))) {
    return {
      available: false,
      reason: productVariants.length > 0
        ? 'No available mapping from a supported provider'
        : 'No provider mapping',
    };
  }

  if (product.service_mode === 'rate_based') {
    return { available: false, reason: 'This pricing mode is not supported for customer sales' };
  }

  if (
    product.service_mode === 'fixed_package'
    && !currentPrices(pricesForProduct(product, prices)).some((price) => price.pricing_method === 'fixed_amount')
  ) {
    return { available: false, reason: 'No current fixed customer price' };
  }

  return { available: true, reason: 'Provider mapping and customer configuration are active' };
}

function productProviderLabel(product: CustomerProduct, variants: ProviderVariant[]): string {
  const names = Array.from(new Set(
    variantsForProduct(product, variants).map((variant) => variant.provider_name),
  ));
  return names.length > 0 ? names.join(', ') : 'No provider mapping';
}

function formatNaira(amount: string | null | undefined, currency = 'NGN'): string {
  if (!amount) return 'Not supplied';
  const numeric = Number(amount);
  if (!Number.isFinite(numeric)) return 'Not supplied';
  if (currency.trim().toUpperCase() === 'NGN') {
    const absolute = Math.abs(numeric).toLocaleString('en-NG', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    return `${numeric < 0 ? '-' : ''}₦${absolute}`;
  }
  return `${currency.trim().toUpperCase()} ${numeric.toLocaleString('en-NG', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function providerPriceForVariant(variant: ProviderVariant): { amount: string; currency: string } | null {
  const amount = variant.source_metadata.provider_reported_catalogue_price
    ?? variant.source_metadata.provider_reported_catalogue_price_original;
  const currency = variant.source_metadata.provider_reported_currency;
  if ((typeof amount !== 'string' && typeof amount !== 'number') || (typeof amount === 'string' && !amount.trim())) return null;
  if (!Number.isFinite(Number(amount))) return null;
  return {
    amount: String(amount),
    currency: typeof currency === 'string' && currency.trim() ? currency.trim().toUpperCase() : 'NGN',
  };
}

function providerPriceForProduct(
  product: CustomerProduct,
  variants: ProviderVariant[],
  comparison: ProviderComparison | null,
): { amount: string; currency: string } | null {
  const compared = comparison?.providers.find((provider) =>
    provider.provider_catalogue_value !== null
    && Number.isFinite(Number(provider.provider_catalogue_value)),
  );
  if (compared?.provider_catalogue_value) {
    return {
      amount: compared.provider_catalogue_value,
      currency: compared.provider_catalogue_currency?.trim().toUpperCase() ?? product.currency ?? 'NGN',
    };
  }
  for (const variant of variantsForProduct(product, variants)) {
    const price = providerPriceForVariant(variant);
    if (price) return price;
  }
  return null;
}

function verifiedAcquisitionCost(
  comparison: ProviderComparison | null,
): { amount: string; currency: string; evidenceClass: string } | null {
  const cost = comparison?.providers
    .map((provider) => provider.cost)
    .find((item) =>
      item !== null
      && item.amount !== null
      && (item.evidence_class === 'VERIFIED_ACTUAL' || item.evidence_class === 'VERIFIED_CONTRACTUAL'),
    );
  if (!cost?.amount) return null;
  return {
    amount: cost.amount,
    currency: cost.currency,
    evidenceClass: cost.evidence_class,
  };
}

function configuredCost(
  comparison: ProviderComparison | null,
): { amount: string; currency: string } | null {
  const cost = comparison?.providers
    .map((provider) => provider.cost)
    .find((item) =>
      item !== null
      && item.amount !== null
      && item.evidence_class === 'ADMIN_CONFIGURED',
    );
  if (!cost?.amount) return null;
  return { amount: cost.amount, currency: cost.currency };
}

function ProductsPage() {
  const { admin } = useAdminAuth();
  const canMutate = canManage(admin?.role);
  const [categoryId, setCategoryId] = useState<CategoryId>('airtime');
  const [networkFilter, setNetworkFilter] = useState('all');
  const [providerFilter, setProviderFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [drawerTab, setDrawerTab] = useState<'basic' | 'pricing' | 'settings'>('settings');
  const [providerComparisons, setProviderComparisons] = useState<Record<string, ProviderComparison>>({});
  const [comparisonLoading, setComparisonLoading] = useState(false);
  const [comparisonError, setComparisonError] = useState<string | null>(null);
  const [data, setData] = useState<CatalogueData>(EMPTY_CATALOGUE);
  const [loading, setLoading] = useState(true);
  const [reload, setReload] = useState(0);
  const [error, setError] = useState<AdminErrorPresentation | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyProduct, setBusyProduct] = useState<string | null>(null);
  const [pendingDisableProduct, setPendingDisableProduct] = useState<CustomerProduct | null>(null);
  const [detailsProduct, setDetailsProduct] = useState<CustomerProduct | null>(null);
  const [priceProduct, setPriceProduct] = useState<CustomerProduct | null>(null);
  const [priceDraft, setPriceDraft] = useState<PriceDraft>({
    currency: '',
    amount: '',
    effective_from: localDateTimeInput(new Date()),
    effective_until: '',
    evidence_note: '',
  });
  const [priceSaving, setPriceSaving] = useState(false);
  const [priceError, setPriceError] = useState<string | null>(null);
  const [setupDiscovery, setSetupDiscovery] = useState<CatalogueDiscovery | null>(null);
  const [setupName, setSetupName] = useState('');
  const [setupSellingPrice, setSetupSellingPrice] = useState('');
  const [setupAvailable, setSetupAvailable] = useState(true);
  const [setupSaving, setSetupSaving] = useState(false);
  const [setupError, setSetupError] = useState<string | null>(null);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [syncRuns, setSyncRuns] = useState<SyncRun[]>([]);
  const [syncLoading, setSyncLoading] = useState(false);
  const [syncError, setSyncError] = useState<AdminErrorPresentation | null>(null);
  const [syncMutationError, setSyncMutationError] = useState<AdminErrorPresentation | null>(null);
  const [syncSelection, setSyncSelection] = useState('');
  const [syncNetwork, setSyncNetwork] = useState('');
  const [syncSaving, setSyncSaving] = useState(false);

  const category = CATEGORIES.find((item) => item.id === categoryId) ?? CATEGORIES[0];

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    loadCategoryData(categoryId).then((result) => {
      if (active) {
        setData(result);
        setProviderFilter('all');
      }
    }).catch((cause: unknown) => {
      if (active) {
        setData(EMPTY_CATALOGUE);
        setError(presentAdminError(cause, 'Products could not be loaded. Refresh and try again.'));
      }
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [categoryId, reload]);

  const categoryFamilyCodes = useMemo(() => (
    data.families.length > 0
      ? data.families.map((family) => family.code.toLowerCase())
      : [category.id]
  ), [category.id, data.families]);

  const syncOptions = useMemo(
    () => data.capabilities.filter((capability) =>
      capability.supported
      && (
        categoryFamilyCodes.some((code) => normalizeCode(code) === normalizeCode(capability.family_code))
        || familyCodeMatchesCategory(capability.family_code, categoryId)
      ),
    ),
    [categoryFamilyCodes, categoryId, data.capabilities],
  );

  useEffect(() => {
    if (syncOptions.length === 0) {
      setSyncSelection('');
      return;
    }
    if (!syncOptions.some((option) => `${option.provider_code}:${option.family_code}` === syncSelection)) {
      setSyncSelection(`${syncOptions[0].provider_code}:${syncOptions[0].family_code}`);
    }
  }, [syncOptions, syncSelection]);

  const selectedSyncCapability = syncOptions.find(
    (option) => `${option.provider_code}:${option.family_code}` === syncSelection,
  );

  useEffect(() => {
    if (!advancedOpen) return undefined;
    let active = true;
    setSyncLoading(true);
    setSyncError(null);
    if (data.families.length === 0) {
      setSyncRuns([]);
      setSyncLoading(false);
      return () => { active = false; };
    }
    Promise.all(data.families.map((family) => fetchSyncRuns({
      page: 1,
      page_size: 10,
      family_id: family.id,
    }))).then((pages) => {
      if (active) {
        setSyncRuns(pages.flatMap((page) => page.items).sort(
          (left, right) => right.started_at.localeCompare(left.started_at),
        ));
      }
    }).catch((cause: unknown) => {
      if (active) {
        setSyncRuns([]);
        setSyncError(presentAdminError(cause, 'Synchronization history could not be loaded. Refresh and try again.'));
      }
    }).finally(() => {
      if (active) setSyncLoading(false);
    });
    return () => { active = false; };
  }, [advancedOpen, data.families, reload]);

  const visibleProducts = useMemo(() => {
    let result = data.products;
    const query = searchQuery.trim().toLowerCase();
    if (query) {
      result = result.filter((product) => {
        const network = networkForProduct(product, data.variants);
        const provider = productProviderLabel(product, data.variants);
        return [product.name, product.code, product.denomination, network, provider]
          .filter((value): value is string => Boolean(value))
          .some((value) => value.toLowerCase().includes(query));
      });
    }
    if (categoryId === 'airtime' || categoryId === 'data') {
      if (networkFilter !== 'all') {
        result = result.filter((product) => productMatchesNetwork(product, data.variants, networkFilter));
      }
    }
    if (providerFilter !== 'all') {
      result = result.filter((product) =>
        variantsForProduct(product, data.variants).some((variant) => variant.provider_name === providerFilter),
      );
    }
    return result;
  }, [categoryId, data.products, data.variants, networkFilter, providerFilter, searchQuery]);

  const providerOptions = useMemo(() => Array.from(new Set([
    ...data.variants.map((variant) => variant.provider_name).filter(Boolean),
    ...data.discoveries.map((discovery) => discovery.provider_name).filter(Boolean),
  ])).sort((left, right) => left.localeCompare(right)), [data.variants, data.discoveries]);

  const visibleDiscoveries = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return data.discoveries
      .filter((discovery) => discovery.status !== 'rejected')
      .filter((discovery) => {
        if (discovery.mapped_product_id) return false;
        if (!familyCodeMatchesCategory(discovery.family_code, categoryId)) return false;
        if (providerFilter !== 'all' && discovery.provider_name !== providerFilter) return false;
        if (categoryId === 'airtime' || categoryId === 'data') {
          if (networkFilter !== 'all') {
            const network = normalizeNetwork(discovery.network_identifier ?? discovery.provider_network_identifier);
            if (network !== networkFilter) return false;
          }
        }
        if (!query) return true;
        return [discovery.provider_package_name, discovery.provider_package_identifier, discovery.provider_name, discovery.network_identifier]
          .filter((value): value is string => Boolean(value))
          .some((value) => value.toLowerCase().includes(query));
      });
  }, [categoryId, data.discoveries, networkFilter, providerFilter, searchQuery]);

  useEffect(() => {
    let active = true;
    if (visibleProducts.length === 0) {
      setProviderComparisons({});
      setComparisonLoading(false);
      return () => { active = false; };
    }
    setComparisonLoading(true);
    Promise.allSettled(
      visibleProducts.map((product) => fetchProviderComparison(product.id)),
    ).then((results) => {
      if (!active) return;
      const next: Record<string, ProviderComparison> = {};
      results.forEach((result, index) => {
        if (result.status === 'fulfilled') next[visibleProducts[index].id] = result.value;
      });
      setProviderComparisons(next);
    }).finally(() => {
      if (active) setComparisonLoading(false);
    });
    return () => { active = false; };
  }, [visibleProducts]);

  const currentPriceForDraft = useMemo(() => {
    if (!priceProduct || !priceDraft.currency) return undefined;
    return currentPrices(pricesForProduct(priceProduct, data.prices)).find(
      (price) => price.currency === priceDraft.currency,
    );
  }, [data.prices, priceDraft.currency, priceProduct]);

  const priceCurrencies = useMemo(() => {
    if (!priceProduct) return [];
    return Array.from(new Set([
      ...pricesForProduct(priceProduct, data.prices).map((price) => price.currency),
      ...(priceProduct.currency ? [priceProduct.currency] : []),
    ])).sort((left, right) => left.localeCompare(right));
  }, [data.prices, priceProduct]);

  const selectCategory = (nextCategory: CategoryId) => {
    setCategoryId(nextCategory);
    setNetworkFilter('all');
    setProviderFilter('all');
    setSearchQuery('');
    setNotice(null);
    setSyncError(null);
    setSyncMutationError(null);
    setSyncNetwork('');
    setAdvancedOpen(false);
    setDetailsProduct(null);
  };

  const retry = () => setReload((current) => current + 1);

  const openDiscoverySetup = (discovery: CatalogueDiscovery) => {
    setSetupDiscovery(discovery);
    setSetupName(discovery.provider_package_name ?? discovery.provider_package_identifier);
    setSetupSellingPrice('');
    setSetupAvailable(true);
    setSetupError(null);
  };

  const saveDiscoverySetup = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canMutate || !setupDiscovery || setupSaving) return;
    const amount = setupSellingPrice.trim();
    if (!amount || !Number.isFinite(Number(amount)) || Number(amount) <= 0) {
      setSetupError('Enter a valid positive customer selling price.');
      return;
    }
    setSetupSaving(true);
    setSetupError(null);
    setNotice(null);
    try {
      const family = data.families.find((item) => item.id === setupDiscovery.family_id);
      if (!family) throw new Error('The product category could not be resolved.');

      const matchingProduct = data.products.find((product) =>
        normalizeCode(product.name) === normalizeCode(setupName)
        || (
          product.network_identifier
          && normalizeNetwork(product.network_identifier) === normalizeNetwork(
            setupDiscovery.network_identifier ?? setupDiscovery.provider_network_identifier,
          )
          && product.denomination === setupDiscovery.denomination
        ),
      );

      let product: CustomerProduct;
      if (matchingProduct) {
        product = matchingProduct;
      } else {
        const code = [
          setupDiscovery.family_code,
          setupDiscovery.network_identifier ?? setupDiscovery.provider_network_identifier,
          setupDiscovery.provider_package_identifier,
        ].filter(Boolean).join('-').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 80);
        product = await createProduct({
          family_id: family.id,
          code,
          name: setupName.trim(),
          currency: setupDiscovery.currency ?? 'NGN',
          service_mode: setupDiscovery.service_mode,
          is_active: setupAvailable,
          network_identifier: setupDiscovery.network_identifier ?? setupDiscovery.provider_network_identifier,
          denomination: setupDiscovery.denomination,
          validity_days: setupDiscovery.validity_days,
          card_country: setupDiscovery.card_country,
          card_format: setupDiscovery.card_format,
          service_identifier: setupDiscovery.provider_service_identifier,
        });
      }

      await mapDiscovery(setupDiscovery.id, { product_id: product.id });

      if (setupAvailable && !product.is_active) {
        await updateProduct(product.id, { is_active: true });
        product = { ...product, is_active: true };
      }

      const payload = {
        currency: setupDiscovery.currency ?? product.currency ?? 'NGN',
        pricing_method: 'fixed_amount' as const,
        fixed_amount: amount,
        fixed_fee: null,
        percentage: null,
        rate: null,
        effective_from: new Date().toISOString(),
        effective_until: null,
        evidence_note: 'Configured from synchronized provider discovery.',
      };
      await createPrice({ ...payload, product_id: product.id });

      setSetupDiscovery(null);
      setNotice(`${product.name} was saved and ${setupAvailable ? 'made available to customers' : 'saved without customer availability'}.`);
      retry();
    } catch (cause: unknown) {
      setSetupError(presentAdminError(
        cause,
        'The discovered product could not be set up completely.',
      ).message);
    } finally {
      setSetupSaving(false);
    }
  };

  const editPrice = (product: CustomerProduct) => {
    const applicablePrices = currentPrices(pricesForProduct(product, data.prices));
    const currency = applicablePrices[0]?.currency ?? product.currency ?? '';
    if (!currency) {
      setNotice(`A currency must be configured for ${product.name} before a customer price can be added.`);
      return;
    }
    const currentPrice = applicablePrices.find((price) => price.currency === currency);
    setPriceError(null);
    setPriceDraft({
      currency,
      amount: currentPrice?.pricing_method === 'fixed_amount' ? currentPrice.fixed_amount ?? '' : '',
      effective_from: localDateTimeInput(new Date()),
      effective_until: '',
      evidence_note: currentPrice?.evidence_note ?? '',
    });
    setPriceProduct(product);
    setDrawerTab('settings');
    setComparisonError(null);
    setComparisonLoading(true);
    void fetchProviderComparison(product.id)
      .then((comparison) => {
        setProviderComparisons((current) => ({ ...current, [product.id]: comparison }));
      })
      .catch((cause: unknown) => {
        setComparisonError(presentAdminError(
          cause,
          'Provider catalogue and cost information could not be loaded.',
        ).message);
      })
      .finally(() => setComparisonLoading(false));
  };

  const changePriceCurrency = (currency: string) => {
    if (!priceProduct) return;
    const price = currentPrices(pricesForProduct(priceProduct, data.prices)).find(
      (item) => item.currency === currency,
    );
    setPriceDraft((draft) => ({
      ...draft,
      currency,
      amount: price?.pricing_method === 'fixed_amount' ? price.fixed_amount ?? '' : '',
      evidence_note: price?.evidence_note ?? '',
    }));
  };

  const savePrice = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canMutate || !priceProduct || priceSaving) return;
    setPriceError(null);
    setNotice(null);
    const amount = priceDraft.amount.trim();
    if (!priceDraft.currency || !amount || !Number.isFinite(Number(amount)) || Number(amount) <= 0) {
      setPriceError('Enter a valid positive customer selling price.');
      return;
    }
    const effectiveFrom = new Date(priceDraft.effective_from);
    const effectiveUntil = priceDraft.effective_until ? new Date(priceDraft.effective_until) : null;
    if (
      Number.isNaN(effectiveFrom.getTime())
      || (effectiveUntil && Number.isNaN(effectiveUntil.getTime()))
      || (effectiveUntil && effectiveUntil <= effectiveFrom)
    ) {
      setPriceError('Enter a valid effective period. The end date must be later than the start date.');
      return;
    }

    setPriceSaving(true);
    try {
      const payload = {
        currency: priceDraft.currency,
        pricing_method: 'fixed_amount' as const,
        fixed_amount: amount,
        fixed_fee: null,
        percentage: null,
        rate: null,
        effective_from: effectiveFrom.toISOString(),
        effective_until: effectiveUntil?.toISOString() ?? null,
        evidence_note: priceDraft.evidence_note.trim() || null,
      };
      if (currentPriceForDraft) {
        await revisePrice(currentPriceForDraft.id, payload);
      } else {
        await createPrice({ ...payload, product_id: priceProduct.id });
      }
      setPriceProduct(null);
      setNotice(`Customer selling price saved for ${priceProduct.name}. Previous price history is retained.`);
      retry();
    } catch (cause: unknown) {
      setPriceError(presentAdminError(cause, 'Customer selling price could not be saved. Review the values and try again.').message);
    } finally {
      setPriceSaving(false);
    }
  };

  const toggleProduct = async (product: CustomerProduct) => {
    if (!canMutate || busyProduct) return;
    setError(null);
    setNotice(null);
    setBusyProduct(product.id);
    try {
      await updateProduct(product.id, { is_active: !product.is_active });
      setNotice(`${product.name} ${product.is_active ? 'disabled' : 'enabled'}.`);
      retry();
    } catch (cause: unknown) {
      setError(presentAdminError(cause, 'Product availability could not be changed. Refresh and try again.'));
    } finally {
      setBusyProduct(null);
    }
  };

  const syncProviderCatalogue = async () => {
    if (!canMutate || syncSaving || !selectedSyncCapability) return;
    setSyncSaving(true);
    setSyncMutationError(null);
    setNotice(null);
    try {
      const run = await triggerSync({
        provider_code: selectedSyncCapability.provider_code,
        family_code: selectedSyncCapability.family_code,
        network: categoryId === 'data' ? syncNetwork.trim() || null : null,
      });
      if (run.status !== 'succeeded') {
        setSyncMutationError(presentAdminError(
          run.error_summary,
          `Catalogue synchronization ended with status: ${syncStatusLabel(run.status)}.`,
        ));
        return;
      }
      setNotice(
        `Catalogue synchronized. ${run.added_count} discoveries added, ${run.updated_count} updated.`,
      );
      retry();
    } catch (cause: unknown) {
      setSyncMutationError(presentAdminError(
        cause,
        'Provider catalogue synchronization could not be started.',
      ));
    } finally {
      setSyncSaving(false);
    }
  };

  const runSync = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (
      !canMutate
      || !selectedSyncCapability
      || !selectedSyncCapability.runtime_configuration_ready
      || syncSaving
    ) return;
    setError(null);
    setNotice(null);
    setSyncMutationError(null);
    setSyncSaving(true);
    try {
      const run = await triggerSync({
        provider_code: selectedSyncCapability.provider_code,
        family_code: selectedSyncCapability.family_code,
        network: categoryId === 'data' ? syncNetwork.trim() || null : null,
      });
      if (run.status === 'succeeded') {
        setSyncMutationError(null);
        setNotice(
          `Catalogue discovery completed. ${run.added_count} discoveries added, ${run.updated_count} updated, ${run.deactivated_count} deactivated.`,
        );
      } else {
        setNotice(null);
        setSyncMutationError(presentAdminError(
          run.error_summary,
          `Catalogue synchronization ended with status: ${syncStatusLabel(run.status)}.`,
        ));
      }
      retry();
    } catch (cause: unknown) {
      setSyncMutationError(presentAdminError(cause, 'Catalogue synchronization could not be started. Review provider setup and try again.'));
    } finally {
      setSyncSaving(false);
    }
  };

  const categoryCount = (categoryIdToCount: CategoryId) => data.allFamilies
    .filter((family) => familyMatchesCategory(family, categoryIdToCount))
    .reduce((count, family) => count + family.product_count, 0);

  return (
    <div className="products-page">
      <AdminPageHeader
        eyebrow="Catalogue"
        title="Product Catalogue"
        description="Manage products, view provider prices and set your selling price"
        actions={<>
          {!canMutate && <span className="products-readonly">Read-only access</span>}
          <button type="button" className="products-button" onClick={retry} disabled={loading}>Refresh</button>
        </>}
      />

      <section className="products-workspace-summary" aria-label="Provider catalogue availability">
        <div>
          <span>Provider availability</span>
          <strong>
            {data.providerSetup
              ? `${data.providerSetup.providers.filter((provider) => provider.is_active).length} active / ${data.providerSetup.providers.length}`
              : 'Loading'}
          </strong>
        </div>
        <div>
          <span>Last catalogue update</span>
          <strong>
            {data.providerSetup
              ? formatDate(data.providerSetup.providers
                .map((provider) => provider.last_catalogue_sync_at)
                .filter((value): value is string => Boolean(value))
                .sort()
                .slice(-1)[0] ?? null)
              : 'Loading'}
          </strong>
        </div>
        <button
          type="button"
          className="products-button products-primary"
          disabled={!canMutate || syncSaving || !selectedSyncCapability?.runtime_configuration_ready}
          onClick={() => void syncProviderCatalogue()}
        >
          {syncSaving ? 'Synchronizing…' : 'Sync provider catalogue'}
        </button>
      </section>

      {notice && <AdminFeedback kind="success" message={notice} />}
      {error && (
        <AdminFeedback
          kind="error"
          title="Catalogue could not be loaded"
          message={error.message}
          diagnostic={canMutate ? error.diagnostic : undefined}
          onRetry={retry}
          retryLabel="Refresh"
        />
      )}

      <nav className="products-categories" aria-label="Product categories">
        {CATEGORIES.map((item) => (
          <button
            type="button"
            key={item.id}
            className={`products-category${categoryId === item.id ? ' is-selected' : ''}`}
            aria-pressed={categoryId === item.id}
            aria-label={`Products category ${item.label}`}
            onClick={() => selectCategory(item.id)}
          >
            <span className="products-category-name">{item.label}</span>
            <span className="products-category-count">
              {loading ? 'Loading…' : `${categoryCount(item.id)} products`}
            </span>
          </button>
        ))}
      </nav>

      <section className="panel products-panel" aria-busy={loading}>
        <div className="products-panel-heading">
          <div>
            <h2 className="section-title">{category.label}</h2>
            <p>Customer selling prices and availability come from the Admin catalogue APIs.</p>
          </div>
          <div className="products-table-actions">
            <label className="products-search">
              <span>Search</span>
              <input
                type="search"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder="Search products or providers"
              />
            </label>
            <button type="button" className="products-button" onClick={retry} disabled={loading}>
              Refresh
            </button>
          </div>
        </div>

        {(categoryId === 'airtime' || categoryId === 'data') && (
          <div className="products-network-filter" role="group" aria-label={`${category.label} networks`}>
            <button
              type="button"
              className={networkFilter === 'all' ? 'is-selected' : ''}
              aria-pressed={networkFilter === 'all'}
              onClick={() => setNetworkFilter('all')}
            >
              All networks
            </button>
            {DEFAULT_NETWORKS.map((network) => (
              <button
                type="button"
                key={network.id}
                className={networkFilter === network.id ? 'is-selected' : ''}
                aria-pressed={networkFilter === network.id}
                onClick={() => setNetworkFilter(network.id)}
              >
                {network.label}
              </button>
            ))}
          </div>
        )}

        {providerOptions.length > 0 && (
          <label className="products-provider-filter">
            <span>Provider</span>
            <select
              aria-label="Filter by provider"
              value={providerFilter}
              onChange={(event) => setProviderFilter(event.target.value)}
            >
              <option value="all">All providers</option>
              {providerOptions.map((provider) => <option key={provider} value={provider}>{provider}</option>)}
            </select>
          </label>
        )}

        {loading ? (
          <div className="products-state" role="status">Loading products…</div>
        ) : error ? (
          <div className="products-state">Products could not be loaded. Use Retry to try again.</div>
        ) : visibleProducts.length === 0 && visibleDiscoveries.length === 0 ? (
          <div className="products-empty">
            <strong>
              {categoryId === 'airtime' || categoryId === 'data'
                ? `No ${category.label.toLowerCase()} products mapped for ${networkFilter === 'all'
                  ? 'these networks'
                  : DEFAULT_NETWORKS.find((network) => network.id === networkFilter)?.label}.`
                : `No ${category.label.toLowerCase()} products are configured yet.`}
            </strong>
            <p>
              The category and network remain visible. Products appear here only after they exist in the
              customer catalogue; no sample plans or prices are added by this page.
            </p>
          </div>
        ) : (
          <div className="products-table-wrap">
            <table className="table products-table">
              <thead>
                <tr>
                  <th>Product</th>
                  <th>Provider</th>
                  <th>Provider Price</th>
                  <th>Your Price</th>
                  <th>Status</th>
                  <th><span className="products-sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {visibleDiscoveries.map((discovery) => {
                  const providerPrice = (
                    typeof discovery.source_metadata.provider_reported_catalogue_price === 'string'
                    || typeof discovery.source_metadata.provider_reported_catalogue_price === 'number'
                  )
                    ? String(discovery.source_metadata.provider_reported_catalogue_price)
                    : null;
                  const currency = typeof discovery.source_metadata.provider_reported_currency === 'string'
                    ? discovery.source_metadata.provider_reported_currency
                    : discovery.currency ?? 'NGN';
                  const network = normalizeNetwork(discovery.network_identifier ?? discovery.provider_network_identifier);
                  return (
                    <tr key={`discovery-${discovery.id}`}>
                      <td>
                        <strong>{discovery.provider_package_name ?? discovery.provider_package_identifier}</strong>
                        <small>
                          {network ? `${DEFAULT_NETWORKS.find((item) => item.id === network)?.label ?? network} · ` : ''}
                          {discovery.denomination ?? discovery.family_code}
                        </small>
                      </td>
                      <td>{discovery.provider_name}<small>{discovery.provider_code}</small></td>
                      <td>{providerPrice ? formatNaira(providerPrice, currency) : 'Not returned'}</td>
                      <td>Not set</td>
                      <td>
                        <span className="products-status is-unavailable">Available from provider</span>
                        {!discovery.is_available && <small>Provider product unavailable</small>}
                      </td>
                      <td className="products-actions">
                        <button
                          type="button"
                          className="products-button products-primary"
                          onClick={() => openDiscoverySetup(discovery)}
                        >
                          Set up
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {visibleProducts.map((product) => {
                  const productVariants = variantsForProduct(product, data.variants);
                  const availability = productAvailability(
                    product,
                    data.variants,
                    data.prices,
                    data.capabilities,
                  );
                  const network = networkForProduct(product, data.variants);
                  const providerPrice = providerPriceForProduct(
                    product,
                    data.variants,
                    providerComparisons[product.id] ?? null,
                  );
                  const sellingPrice = currentPrices(pricesForProduct(product, data.prices))[0];
                  const status = !product.is_active
                    ? 'Disabled'
                    : !availability.available
                      ? 'Unavailable'
                      : 'Active';
                  return (
                    <tr key={product.id}>
                      <td>
                        <strong>{product.name}</strong>
                        <small>
                          {network ? `${DEFAULT_NETWORKS.find((item) => item.id === network)?.label ?? network} · ` : ''}
                          {product.denomination ?? product.family_name}
                        </small>
                      </td>
                      <td>
                        {productProviderLabel(product, data.variants)}
                        {productVariants.length > 0 && <small>{productVariants[0].provider_code}</small>}
                      </td>
                      <td>{providerPrice ? formatNaira(providerPrice.amount, providerPrice.currency) : 'Not returned'}</td>
                      <td>{sellingPrice ? formatNaira(sellingPrice.fixed_amount, sellingPrice.currency) : 'Not set'}</td>
                      <td>
                        <span className={`products-status ${
                          status === 'Active'
                            ? 'is-enabled'
                            : 'is-disabled'
                        }`}>
                          {status}
                        </span>
                        {status !== 'Active' && <small>{availability.reason}</small>}
                      </td>
                      <td className="products-actions">
                        <button
                          type="button"
                          className="products-button"
                          onClick={() => setDetailsProduct(product)}
                        >
                          Details
                        </button>
                        {canMutate && (
                          <>
                            <button
                              type="button"
                              className="products-button products-primary"
                              onClick={() => editPrice(product)}
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              className="products-button"
                              disabled={busyProduct !== null}
                              aria-label={`${product.is_active ? 'Disable' : 'Enable'} ${product.name}`}
                              onClick={() => {
                                if (product.is_active) setPendingDisableProduct(product);
                                else void toggleProduct(product);
                              }}
                            >
                              {busyProduct === product.id
                                ? 'Saving…'
                                : product.is_active
                                  ? 'Disable'
                                  : 'Enable'}
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <button
          type="button"
          className="products-advanced-toggle"
          aria-expanded={advancedOpen}
          onClick={() => setAdvancedOpen((open) => !open)}
        >
          {advancedOpen ? 'Hide provider details and sync' : 'Provider details and synchronization'}
        </button>

        {advancedOpen && (
          <section className="products-advanced" aria-label="Provider details and synchronization">
            <div className="products-advanced-heading">
              <div>
                <h3>Provider details</h3>
                <p>
                  Sync captures provider discoveries for Admin review. They do not become customer products
                  or purchasable mappings until an administrator explicitly maps them in Provider Operations.
                </p>
              </div>
              <Link to="/provider-costs">View provider-cost evidence</Link>
            </div>

            <div className="products-capabilities">
              {data.capabilities
                .filter((capability) => familyCodeMatchesCategory(capability.family_code, categoryId))
                .map((capability) => (
                  <div className="products-capability" key={`${capability.provider_code}:${capability.family_code}`}>
                    <strong>{providerLabel(null, capability.provider_code)}</strong>
                    <small>{capability.provider_code}</small>
                    <span className={`products-status ${capability.supported ? 'is-available' : 'is-unavailable'}`}>
                      {capability.supported ? 'Supported' : 'Unsupported'}
                    </span>
                    <small>Adapter: {capability.implementation_status}</small>
                    <small>Live API verification: {capability.live_api_verified ? 'Verified' : 'Not verified'}</small>
                    <small>
                      Runtime configuration: {capability.runtime_configuration_ready ? 'Ready' : 'Missing requirements'}
                    </small>
                    {capability.missing_configuration.length > 0 && (
                      <small>Required: {capability.missing_configuration.join(', ')}</small>
                    )}
                    {capability.reason && <small>{capability.reason}</small>}
                  </div>
                ))}
              {data.capabilities.filter(
                (capability) => familyCodeMatchesCategory(capability.family_code, categoryId),
              ).length === 0 && <p>No provider capability information is available for this category.</p>}
            </div>

            {canMutate && syncOptions.length > 0 && (
              <form className="products-sync-form" onSubmit={(event) => void runSync(event)}>
                <label>
                  <span>Provider sync</span>
                  <select
                    aria-label="Provider sync capability"
                    value={syncSelection}
                    onChange={(event) => setSyncSelection(event.target.value)}
                  >
                    {syncOptions.map((option) => (
                      <option
                        key={`${option.provider_code}:${option.family_code}`}
                        value={`${option.provider_code}:${option.family_code}`}
                      >
                        {providerLabel(null, option.provider_code)} · {option.family_code}
                      </option>
                    ))}
                  </select>
                </label>
                {categoryId === 'data' && (
                  <label>
                    <span>Network (optional)</span>
                    <select value={syncNetwork} onChange={(event) => setSyncNetwork(event.target.value)}>
                      <option value="">All supported networks</option>
                      {DEFAULT_NETWORKS.map((network) => (
                        <option key={network.id} value={network.label}>{network.label}</option>
                      ))}
                    </select>
                  </label>
                )}
                {selectedSyncCapability && !selectedSyncCapability.runtime_configuration_ready && (
                  <p className="products-error-inline" role="status">
                    Sync is blocked before any provider request. Configure {selectedSyncCapability.missing_configuration.join(', ') || 'the required runtime settings'} through the approved runtime secret configuration, then refresh.
                  </p>
                )}
                <button
                  type="submit"
                  className="products-button products-primary"
                  disabled={syncSaving || !selectedSyncCapability?.runtime_configuration_ready}
                >
                  {syncSaving ? 'Synchronizing…' : 'Run provider sync'}
                </button>
              </form>
            )}

            {syncError && <AdminFeedback
              kind="error"
              message={syncError.message}
              diagnostic={canMutate ? syncError.diagnostic : undefined}
              onRetry={retry}
              retryLabel="Refresh history"
            />}
            {syncMutationError && <AdminFeedback
              kind="error"
              message={syncMutationError.message}
              diagnostic={canMutate ? syncMutationError.diagnostic : undefined}
            />}
            <div className="products-sync-history">
              <h3>Recent synchronization</h3>
              {syncLoading ? (
                <p role="status">Loading synchronization history…</p>
              ) : syncRuns.length === 0 ? (
                <p>No synchronization history is available for this category.</p>
              ) : (
                <div className="products-table-wrap">
                  <table className="table products-table">
                    <thead>
                      <tr><th>Provider</th><th>Status</th><th>Started</th><th>Added / updated / deactivated</th><th>Details</th></tr>
                    </thead>
                    <tbody>
                      {syncRuns.map((run) => (
                        <tr key={run.id}>
                          <td>
                            <strong>{providerLabel(run.provider_name, run.provider_code)}</strong>
                            <small>{run.provider_code ?? 'Provider record not linked'}</small>
                          </td>
                          <td>
                            <span className={`products-status ${run.status === 'succeeded' ? 'is-available' : 'is-unavailable'}`}>
                              {syncStatusLabel(run.status)}
                            </span>
                          </td>
                          <td>{formatDate(run.started_at)}</td>
                          <td>{run.added_count} / {run.updated_count} / {run.deactivated_count}</td>
                          <td>
                            {run.error_summary ? (
                              <>
                                {presentAdminError(run.error_summary, 'Synchronization reported an error. Review provider setup and try again.').message}
                                {canMutate && presentAdminError(run.error_summary, 'Synchronization reported an error.').diagnostic && (
                                  <details className="products-diagnostic">
                                    <summary>Diagnostic details</summary>
                                    <code>{presentAdminError(run.error_summary, 'Synchronization reported an error.').diagnostic}</code>
                                  </details>
                                )}
                              </>
                            ) : 'No error reported'}
                            {run.failure_code && <small>Failure type: {syncStatusLabel(run.failure_code)}</small>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>
        )}
      </section>

      <Modal
        open={detailsProduct !== null}
        title={detailsProduct ? `Product details · ${detailsProduct.name}` : 'Product details'}
        onClose={() => setDetailsProduct(null)}
      >
        {detailsProduct && (
          <div className="products-detail">
            <dl className="products-detail-grid">
              <div><dt>Category</dt><dd>{detailsProduct.family_name}</dd></div>
              <div><dt>Service type</dt><dd>{detailsProduct.service_mode.replace(/_/g, ' ')}</dd></div>
              <div><dt>Currency</dt><dd>{detailsProduct.currency ?? 'Not configured'}</dd></div>
              <div><dt>Product status</dt><dd>{detailsProduct.is_active ? 'Enabled' : 'Disabled'}</dd></div>
              {detailsProduct.network_identifier && (
                <div><dt>Network</dt><dd>{detailsProduct.network_identifier}</dd></div>
              )}
              {detailsProduct.denomination && (
                <div><dt>Denomination</dt><dd>{detailsProduct.denomination}</dd></div>
              )}
              {detailsProduct.validity_days !== null && (
                <div><dt>Validity</dt><dd>{detailsProduct.validity_days} {detailsProduct.validity_unit ?? 'days'}</dd></div>
              )}
              {detailsProduct.service_identifier && (
                <div><dt>Service identifier</dt><dd>{detailsProduct.service_identifier}</dd></div>
              )}
              {detailsProduct.description && (
                <div className="products-detail-wide"><dt>Description</dt><dd>{detailsProduct.description}</dd></div>
              )}
            </dl>

            <h3>Provider mappings</h3>
            {variantsForProduct(detailsProduct, data.variants).length === 0 ? (
              <p>No provider mapping is linked to this customer product.</p>
            ) : (
              <div className="products-table-wrap">
                <table className="table products-table">
                  <thead>
                    <tr><th>Provider</th><th>Package</th><th>Mapping status</th><th>Availability</th><th>Last sync</th></tr>
                  </thead>
                  <tbody>
                    {variantsForProduct(detailsProduct, data.variants).map((variant) => {
                      const capability = getCapability(variant, data.capabilities);
                      const usable = isUsableMapping(variant, data.capabilities);
                      return (
                        <tr key={variant.id}>
                          <td>{variant.provider_name}<small>{variant.provider_code}</small></td>
                          <td>{variant.provider_package_name ?? variant.provider_package_identifier}</td>
                          <td>
                            {variant.sync_status}
                            {capability && (
                              <small>
                                {capability.supported ? 'Supported adapter' : 'Unsupported adapter'}
                                · live API {capability.live_api_verified ? 'verified' : 'not verified'}
                              </small>
                            )}
                          </td>
                          <td>
                            <span className={`products-status ${usable ? 'is-available' : 'is-unavailable'}`}>
                              {usable ? 'Usable mapping' : 'Not available'}
                            </span>
                            {variant.sync_error && (
                              <>
                                <small>{presentAdminError(
                                  variant.sync_error,
                                  'Provider synchronization reported an error. Review provider setup and synchronization history.',
                                ).message}</small>
                                {canMutate && presentAdminError(
                                  variant.sync_error,
                                  'Provider synchronization reported an error.',
                                ).diagnostic && (
                                  <details className="products-diagnostic">
                                    <summary>Diagnostic details</summary>
                                    <code>{presentAdminError(
                                      variant.sync_error,
                                      'Provider synchronization reported an error.',
                                    ).diagnostic}</code>
                                  </details>
                                )}
                              </>
                            )}
                          </td>
                          <td>{formatDate(variant.last_synced_at)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            <h3>Customer price history</h3>
            {pricesForProduct(detailsProduct, data.prices).length === 0 ? (
              <p>No customer selling price is configured.</p>
            ) : (
              <ul className="products-price-history">
                {pricesForProduct(detailsProduct, data.prices)
                  .slice()
                  .sort((left, right) => right.effective_from.localeCompare(left.effective_from))
                  .map((price) => (
                    <li key={price.id}>
                      <strong>{priceLabel(price)}</strong>
                      <span>{price.effective_status} · revision {price.revision}</span>
                      <small>
                        {formatDate(price.effective_from)} – {formatDate(price.effective_until)}
                        {price.evidence_note ? ` · ${price.evidence_note}` : ''}
                      </small>
                    </li>
                  ))}
              </ul>
            )}
            <p className="products-detail-note">
              Provider acquisition costs are separate from customer selling prices and remain available
              in the authorized <Link to="/provider-costs">provider-cost records</Link>.
            </p>
          </div>
        )}
      </Modal>

      <Modal
        open={setupDiscovery !== null}
        title={setupDiscovery ? `Set up product · ${setupDiscovery.provider_package_name ?? setupDiscovery.provider_package_identifier}` : 'Set up product'}
        closeDisabled={setupSaving}
        onClose={() => { setSetupDiscovery(null); setSetupError(null); }}
        className="products-edit-drawer"
      >
        {setupDiscovery && (
          <form className="products-edit-drawer-content" onSubmit={(event) => void saveDiscoverySetup(event)}>
            {setupError && <div className="products-error" role="alert">{setupError}</div>}
            <section className="products-edit-section">
              <h3>Product information</h3>
              <dl className="products-detail-grid">
                <div><dt>Provider</dt><dd>{setupDiscovery.provider_name}</dd></div>
                <div><dt>Category</dt><dd>{setupDiscovery.family_code}</dd></div>
                <div><dt>Network/service</dt><dd>{setupDiscovery.network_identifier ?? setupDiscovery.provider_network_identifier ?? 'Not assigned'}</dd></div>
                <div><dt>Provider product ID</dt><dd>{setupDiscovery.provider_package_identifier}</dd></div>
              </dl>
              <label>
                <span>Customer-facing product name</span>
                <input
                  value={setupName}
                  onChange={(event) => setSetupName(event.target.value)}
                  maxLength={120}
                  required
                />
              </label>
            </section>

            <section className="products-edit-section">
              <h3>Provider price</h3>
              <p className="products-info">Provider-returned prices are read-only and are not acquisition cost evidence.</p>
              {(typeof setupDiscovery.source_metadata.provider_reported_catalogue_price === 'string'
                || typeof setupDiscovery.source_metadata.provider_reported_catalogue_price === 'number')
                ? (
                  <div className="products-cost-summary">
                    <span>Provider price</span>
                    <strong>
                      {formatNaira(
                        String(setupDiscovery.source_metadata.provider_reported_catalogue_price),
                        typeof setupDiscovery.source_metadata.provider_reported_currency === 'string'
                          ? setupDiscovery.source_metadata.provider_reported_currency
                          : setupDiscovery.currency ?? 'NGN',
                      )}
                    </strong>
                  </div>
                )
                : <p className="products-info">The provider did not return a usable price for this product.</p>}
            </section>

            <section className="products-edit-section">
              <h3>CosmozPay selling price</h3>
              <label>
                <span>Customer selling price (₦)</span>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={setupSellingPrice}
                  onChange={(event) => setSetupSellingPrice(event.target.value)}
                  required
                />
              </label>
              {setupSellingPrice && (() => {
                const providerValue = setupDiscovery.source_metadata.provider_reported_catalogue_price;
                const providerAmount = (
                  typeof providerValue === 'string'
                  || typeof providerValue === 'number'
                ) ? Number(providerValue) : null;
                const sellingAmount = Number(setupSellingPrice);
                if (providerAmount !== null && Number.isFinite(providerAmount) && Number.isFinite(sellingAmount)) {
                  return (
                    <div className="products-margin-summary">
                      <span>Difference from provider price</span>
                      <strong>{formatNaira((sellingAmount - providerAmount).toFixed(2), 'NGN')}</strong>
                    </div>
                  );
                }
                return null;
              })()}
              <label className="products-toggle-row">
                <span>Make available to customers</span>
                <input
                  type="checkbox"
                  checked={setupAvailable}
                  onChange={(event) => setSetupAvailable(event.target.checked)}
                />
              </label>
            </section>

            <div className="products-form-actions">
              <button type="button" className="products-button" disabled={setupSaving} onClick={() => setSetupDiscovery(null)}>
                Cancel
              </button>
              <button type="submit" className="products-button products-primary" disabled={setupSaving}>
                {setupSaving ? 'Saving…' : 'Save and make available'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      <Modal
        open={pendingDisableProduct !== null}
        title="Disable customer availability?"
        closeDisabled={busyProduct !== null}
        onClose={() => setPendingDisableProduct(null)}
      >
        {pendingDisableProduct && (
          <div className="products-confirmation">
            <p>
              <strong>{pendingDisableProduct.name}</strong> will no longer be selectable by customers.
              Its provider mapping, configured selling price, and history will remain unchanged.
            </p>
            <div className="products-form-actions">
              <button
                type="button"
                className="products-button"
                disabled={busyProduct !== null}
                onClick={() => setPendingDisableProduct(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="products-button products-danger"
                disabled={busyProduct !== null}
                onClick={() => {
                  const product = pendingDisableProduct;
                  setPendingDisableProduct(null);
                  void toggleProduct(product);
                }}
              >
                Disable product
              </button>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={priceProduct !== null}
        title={priceProduct ? `Edit product · ${priceProduct.name}` : 'Edit product'}
        closeDisabled={priceSaving}
        onClose={() => { setPriceProduct(null); setPriceError(null); }}
        className="products-edit-drawer"
      >
        {priceProduct && (
          (() => {
            const comparison = providerComparisons[priceProduct.id] ?? null;
            const productVariants = variantsForProduct(priceProduct, data.variants);
            const providerPrice = providerPriceForProduct(priceProduct, data.variants, comparison);
            const verifiedCost = verifiedAcquisitionCost(comparison);
            const configured = configuredCost(comparison);
            const sellingAmount = Number(priceDraft.amount);
            const marginBase = verifiedCost ?? providerPrice;
            const difference = Number.isFinite(sellingAmount) && sellingAmount > 0 && marginBase
              ? sellingAmount - Number(marginBase.amount)
              : null;
            const marginLabel = verifiedCost
              ? 'Gross margin against verified acquisition cost'
              : 'Difference from provider price';
            return (
              <div className="products-edit-drawer-content">
                <div className="products-edit-tabs" role="tablist" aria-label="Product edit sections">
                  {([
                    ['basic', 'Basic Info'],
                    ['pricing', 'Provider Pricing'],
                    ['settings', 'Settings'],
                  ] as const).map(([tab, label]) => (
                    <button
                      type="button"
                      role="tab"
                      aria-selected={drawerTab === tab}
                      className={drawerTab === tab ? 'is-selected' : ''}
                      key={tab}
                      onClick={() => setDrawerTab(tab)}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {drawerTab === 'basic' && (
                  <section className="products-edit-section" role="tabpanel">
                    <dl className="products-detail-grid">
                      <div><dt>Product name</dt><dd>{priceProduct.name}</dd></div>
                      <div><dt>Category</dt><dd>{priceProduct.family_name}</dd></div>
                      <div><dt>Network/service</dt><dd>{networkForProduct(priceProduct, data.variants) ?? priceProduct.service_identifier ?? 'Not assigned'}</dd></div>
                      <div><dt>Provider</dt><dd>{productProviderLabel(priceProduct, data.variants)}</dd></div>
                      <div><dt>Existing mapping</dt><dd>{productVariants.length ? productVariants.map((variant) => variant.provider_package_name ?? variant.provider_package_identifier).join(', ') : 'No mapping'}</dd></div>
                      <div><dt>Product status</dt><dd>{priceProduct.is_active ? 'Enabled' : 'Disabled'}</dd></div>
                    </dl>
                  </section>
                )}

                {drawerTab === 'pricing' && (
                  <section className="products-edit-section" role="tabpanel">
                    <p className="products-info">Prices are fetched automatically from the selected provider.</p>
                    {comparisonLoading && <p className="products-info">Loading provider and acquisition-cost details…</p>}
                    {comparisonError && <div className="products-error" role="alert">{comparisonError}</div>}
                    {productVariants.length === 0 ? (
                      <p>No provider mapping is linked to this product.</p>
                    ) : (
                      productVariants.map((variant) => {
                        const variantPrice = providerPriceForVariant(variant);
                        return (
                          <dl className="products-detail-grid" key={variant.id}>
                            <div><dt>Provider name</dt><dd>{variant.provider_name}</dd></div>
                            <div><dt>Provider status</dt><dd>{variant.is_available && variant.sync_status === 'succeeded' ? 'Available' : 'Unavailable'}</dd></div>
                            <div><dt>Service/network</dt><dd>{variant.provider_network_identifier ?? variant.provider_service_identifier ?? 'Not assigned'}</dd></div>
                            <div><dt>Provider Price</dt><dd>{variantPrice ? formatNaira(variantPrice.amount, variantPrice.currency) : 'Not returned'}</dd></div>
                          </dl>
                        );
                      })
                    )}
                    {verifiedCost && (
                      <div className="products-cost-summary">
                        <span>Verified acquisition cost</span>
                        <strong>{formatNaira(verifiedCost.amount, verifiedCost.currency)}</strong>
                        <small>{verifiedCost.evidenceClass === 'VERIFIED_ACTUAL' ? 'Verified actual cost' : 'Verified contractual cost'}</small>
                      </div>
                    )}
                    {!verifiedCost && configured && (
                      <div className="products-cost-summary">
                        <span>Configured acquisition cost</span>
                        <strong>{formatNaira(configured.amount, configured.currency)}</strong>
                        <small>Administrator-configured evidence, not independently verified provider cost</small>
                      </div>
                    )}
                    {!verifiedCost && !configured && (
                      <p className="products-info">No verified acquisition cost is available. No profit or margin is calculated.</p>
                    )}
                  </section>
                )}

                {drawerTab === 'settings' && (
                  <form className="products-price-form" onSubmit={(event) => void savePrice(event)}>
                    {priceError && <div className="products-error" role="alert">{priceError}</div>}
                    <p className="products-info">
                      This saves a fixed customer selling price through the catalogue API. Previous revisions,
                      effective dates, and audit records are retained by the backend.
                    </p>
                    {comparisonLoading && <p className="products-info">Loading provider price…</p>}
                    {providerPrice && (
                      <div className="products-cost-summary">
                        <span>Provider Price</span>
                        <strong>{formatNaira(providerPrice.amount, providerPrice.currency)}</strong>
                        <small>Provider-reported catalogue value, not acquisition cost</small>
                      </div>
                    )}
                    {verifiedCost ? (
                      <div className="products-cost-summary">
                        <span>Verified acquisition cost</span>
                        <strong>{formatNaira(verifiedCost.amount, verifiedCost.currency)}</strong>
                      </div>
                    ) : configured ? (
                      <div className="products-cost-summary">
                        <span>Configured acquisition cost</span>
                        <strong>{formatNaira(configured.amount, configured.currency)}</strong>
                        <small>Not independently verified</small>
                      </div>
                    ) : (
                      <p className="products-info">No verified acquisition cost is available. Margin cannot be calculated.</p>
                    )}
                    {priceCurrencies.length > 1 ? (
                      <label>
                        <span>Currency</span>
                        <select value={priceDraft.currency} onChange={(event) => changePriceCurrency(event.target.value)}>
                          {priceCurrencies.map((currency) => <option key={currency} value={currency}>{currency}</option>)}
                        </select>
                      </label>
                    ) : (
                      <label>
                        <span>Currency</span>
                        <input value={priceDraft.currency} readOnly aria-readonly="true" />
                      </label>
                    )}
                    {currentPriceForDraft && currentPriceForDraft.pricing_method !== 'fixed_amount' && (
                      <p className="products-info">
                        The current record uses {currentPriceForDraft.pricing_method.replace(/_/g, ' ')}.
                        Saving creates an explicit fixed-amount revision.
                      </p>
                    )}
                    <label>
                      <span>CosmozPay Selling Price (₦)</span>
                      <input
                        type="number"
                        min="0.01"
                        step="0.01"
                        value={priceDraft.amount}
                        onChange={(event) => setPriceDraft({ ...priceDraft, amount: event.target.value })}
                        required
                      />
                    </label>
                    {difference !== null && (
                      <div className="products-margin-summary">
                        <span>{verifiedCost ? marginLabel : 'Difference from provider price'}</span>
                        <strong>{formatNaira(difference.toFixed(2), marginBase?.currency ?? priceDraft.currency)}</strong>
                      </div>
                    )}
                    <div className="products-price-dates">
                      <label>
                        <span>Effective from</span>
                        <input
                          type="datetime-local"
                          value={priceDraft.effective_from}
                          onChange={(event) => setPriceDraft({ ...priceDraft, effective_from: event.target.value })}
                          required
                        />
                      </label>
                      <label>
                        <span>Effective until (optional)</span>
                        <input
                          type="datetime-local"
                          value={priceDraft.effective_until}
                          onChange={(event) => setPriceDraft({ ...priceDraft, effective_until: event.target.value })}
                        />
                      </label>
                    </div>
                    <label>
                      <span>Administrative note (optional)</span>
                      <textarea
                        value={priceDraft.evidence_note}
                        onChange={(event) => setPriceDraft({ ...priceDraft, evidence_note: event.target.value })}
                        maxLength={2000}
                      />
                    </label>
                    <div className="products-form-actions">
                      <button type="button" className="products-button" onClick={() => setPriceProduct(null)} disabled={priceSaving}>
                        Cancel
                      </button>
                      <button type="submit" className="products-button products-primary" disabled={priceSaving}>
                        {priceSaving ? 'Saving…' : currentPriceForDraft ? 'Save Selling Price' : 'Save Selling Price'}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            );
          })()
        )}
      </Modal>
    </div>
  );
}

export default ProductsPage;
