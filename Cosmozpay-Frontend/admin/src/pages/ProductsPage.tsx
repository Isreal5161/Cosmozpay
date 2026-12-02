import { useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useAdminAuth } from '../auth/AdminAuthContext';
import Modal from '../components/Modal';
import {
  createFamily,
  createPrice,
  createProduct,
  deactivatePrice,
  fetchCurrentPrice,
  fetchFamilies,
  fetchPrices,
  fetchProducts,
  fetchSyncCapabilities,
  fetchSyncRun,
  fetchSyncRuns,
  fetchVariants,
  revisePrice,
  triggerSync,
  updateFamily,
  updateProduct,
  updateVariantAvailability,
  type AdminPage,
  type CustomerProduct,
  type ProductFamily,
  type ProviderVariant,
  type PricingMethod,
  type SellingPrice,
  type SellingPriceCreate,
  type ServiceMode,
  type SyncCapability,
  type SyncRun,
} from '../services/adminCatalogue';

const PAGE_SIZE = 20;
const ALL_OPTIONS_PAGE_SIZE = 100;
type CatalogueTab = 'products' | 'families' | 'variants' | 'sync' | 'prices';
type ActiveFilter = '' | 'true' | 'false';

interface FamilyDraft {
  code: string;
  name: string;
  description: string;
  sort_order: string;
  is_active: boolean;
}

interface ProductDraft {
  family_id: string;
  code: string;
  name: string;
  description: string;
  currency: string;
  service_mode: ServiceMode;
  is_active: boolean;
  sort_order: string;
  network_identifier: string;
  denomination: string;
  validity_days: string;
  validity_unit: string;
  meter_type: string;
  service_identifier: string;
  card_country: string;
  card_format: string;
  display_metadata: string;
}

interface PriceDraft {
  product_id: string;
  currency: string;
  pricing_method: PricingMethod;
  amount: string;
  effective_from: string;
  effective_until: string;
  evidence_note: string;
}

type PriceEditor = { mode: 'create' } | { mode: 'revise'; price: SellingPrice };

const emptyFamilyDraft = (): FamilyDraft => ({
  code: '',
  name: '',
  description: '',
  sort_order: '0',
  is_active: true,
});

const emptyProductDraft = (): ProductDraft => ({
  family_id: '',
  code: '',
  name: '',
  description: '',
  currency: '',
  service_mode: 'fixed_package',
  is_active: true,
  sort_order: '0',
  network_identifier: '',
  denomination: '',
  validity_days: '',
  validity_unit: '',
  meter_type: '',
  service_identifier: '',
  card_country: '',
  card_format: '',
  display_metadata: '',
});

function localDateTimeInput(date: Date): string {
  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return localDate.toISOString().slice(0, 16);
}

function activeValue(value: ActiveFilter): boolean | undefined {
  if (value === '') return undefined;
  return value === 'true';
}

function formatDate(value: string | null): string {
  if (!value) return 'Not available';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Not available' : date.toLocaleString();
}

function priceValue(price: SellingPrice): string {
  switch (price.pricing_method) {
    case 'fixed_amount':
      return `${price.currency} ${price.fixed_amount ?? '—'}`;
    case 'fixed_fee':
      return `${price.currency} ${price.fixed_fee ?? '—'} fee`;
    case 'percentage_markup':
      return `${price.percentage ?? '—'}%`;
    case 'giftcard_rate':
      return `Rate ${price.rate ?? '—'}`;
  }
}

function parseInteger(value: string, label: string): number | null {
  if (!value.trim()) return null;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 0) throw new Error(`${label} must be a non-negative whole number.`);
  return parsed;
}

function mutationRole(role: string | undefined): boolean {
  return ['admin', 'super_admin'].includes((role ?? '').trim().toLowerCase().replace(/ /g, '_'));
}

function ProductsPage() {
  const { admin } = useAdminAuth();
  const canMutate = mutationRole(admin?.role);
  const [tab, setTab] = useState<CatalogueTab>('products');
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyVariant, setBusyVariant] = useState<string | null>(null);
  const [lookingUpPrice, setLookingUpPrice] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [familyPage, setFamilyPage] = useState<AdminPage<ProductFamily> | null>(null);
  const [productPage, setProductPage] = useState<AdminPage<CustomerProduct> | null>(null);
  const [variantPage, setVariantPage] = useState<AdminPage<ProviderVariant> | null>(null);
  const [pricePage, setPricePage] = useState<AdminPage<SellingPrice> | null>(null);
  const [syncCapabilities, setSyncCapabilities] = useState<SyncCapability[]>([]);
  const [syncPage, setSyncPage] = useState<AdminPage<SyncRun> | null>(null);
  const [selectedSyncRun, setSelectedSyncRun] = useState<SyncRun | null>(null);

  const [productSearchInput, setProductSearchInput] = useState('');
  const [productSearch, setProductSearch] = useState('');
  const [productFamilyFilter, setProductFamilyFilter] = useState('');
  const [productActiveFilter, setProductActiveFilter] = useState<ActiveFilter>('');
  const [familyActiveFilter, setFamilyActiveFilter] = useState<ActiveFilter>('');
  const [variantFamilyFilter, setVariantFamilyFilter] = useState('');
  const [variantProductFilter, setVariantProductFilter] = useState('');
  const [variantProviderFilter, setVariantProviderFilter] = useState('');
  const [variantAvailabilityFilter, setVariantAvailabilityFilter] = useState<ActiveFilter>('');
  const [syncStatusFilter, setSyncStatusFilter] = useState('');
  const [syncProviderFilter, setSyncProviderFilter] = useState('');
  const [syncFamilyFilter, setSyncFamilyFilter] = useState('');
  const [priceProductFilter, setPriceProductFilter] = useState('');
  const [priceFamilyFilter, setPriceFamilyFilter] = useState('');
  const [priceCurrencyFilter, setPriceCurrencyFilter] = useState('');
  const [priceStatusFilter, setPriceStatusFilter] = useState('');

  const [familyEditor, setFamilyEditor] = useState<ProductFamily | null | false>(false);
  const [familyDraft, setFamilyDraft] = useState<FamilyDraft>(emptyFamilyDraft);
  const [productEditor, setProductEditor] = useState<CustomerProduct | null | false>(false);
  const [productDraft, setProductDraft] = useState<ProductDraft>(emptyProductDraft);
  const [priceEditor, setPriceEditor] = useState<PriceEditor | null>(null);
  const [priceDraft, setPriceDraft] = useState<PriceDraft>({
    product_id: '',
    currency: 'NGN',
    pricing_method: 'fixed_amount',
    amount: '',
    effective_from: localDateTimeInput(new Date()),
    effective_until: '',
    evidence_note: '',
  });
  const [currentPriceProduct, setCurrentPriceProduct] = useState<CustomerProduct | null>(null);
  const [currentPriceCurrency, setCurrentPriceCurrency] = useState('NGN');
  const [currentPrice, setCurrentPrice] = useState<SellingPrice | null>(null);

  const [syncSelection, setSyncSelection] = useState('');
  const [syncNetwork, setSyncNetwork] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    const load = async () => {
      try {
        if (tab === 'products') {
          const [products, families] = await Promise.all([
            fetchProducts({
              page,
              page_size: PAGE_SIZE,
              family_id: productFamilyFilter || undefined,
              is_active: activeValue(productActiveFilter),
              search: productSearch || undefined,
            }),
            fetchFamilies({ page: 1, page_size: ALL_OPTIONS_PAGE_SIZE }),
          ]);
          if (active) {
            setProductPage(products);
            setFamilyPage(families);
          }
        } else if (tab === 'families') {
          const families = await fetchFamilies({
            page,
            page_size: PAGE_SIZE,
            is_active: activeValue(familyActiveFilter),
          });
          if (active) setFamilyPage(families);
        } else if (tab === 'variants') {
          const [variants, families, products] = await Promise.all([
            fetchVariants({
              page,
              page_size: PAGE_SIZE,
              family_id: variantFamilyFilter || undefined,
              product_id: variantProductFilter || undefined,
              provider_id: variantProviderFilter.trim() || undefined,
              is_available: activeValue(variantAvailabilityFilter),
            }),
            fetchFamilies({ page: 1, page_size: ALL_OPTIONS_PAGE_SIZE }),
            fetchProducts({ page: 1, page_size: ALL_OPTIONS_PAGE_SIZE }),
          ]);
          if (active) {
            setVariantPage(variants);
            setFamilyPage(families);
            setProductPage(products);
          }
        } else if (tab === 'sync') {
          const [capabilities, runs, families] = await Promise.all([
            fetchSyncCapabilities(),
            fetchSyncRuns({
              page,
              page_size: PAGE_SIZE,
              status: syncStatusFilter || undefined,
              provider_id: syncProviderFilter.trim() || undefined,
              family_id: syncFamilyFilter || undefined,
            }),
            fetchFamilies({ page: 1, page_size: ALL_OPTIONS_PAGE_SIZE }),
          ]);
          if (active) {
            setSyncCapabilities(capabilities);
            setSyncPage(runs);
            setFamilyPage(families);
          }
        } else {
          const [prices, families, products] = await Promise.all([
            fetchPrices({
              page,
              page_size: PAGE_SIZE,
              product_id: priceProductFilter || undefined,
              family_id: priceFamilyFilter || undefined,
              currency: priceCurrencyFilter.trim().toUpperCase() || undefined,
              effective_status: priceStatusFilter
                ? priceStatusFilter as SellingPrice['effective_status']
                : undefined,
            }),
            fetchFamilies({ page: 1, page_size: ALL_OPTIONS_PAGE_SIZE }),
            fetchProducts({ page: 1, page_size: ALL_OPTIONS_PAGE_SIZE }),
          ]);
          if (active) {
            setPricePage(prices);
            setFamilyPage(families);
            setProductPage(products);
          }
        }
      } catch (cause: unknown) {
        if (active) setError(cause instanceof Error ? cause.message : 'Unable to load catalogue data.');
      } finally {
        if (active) setLoading(false);
      }
    };

    void load();
    return () => { active = false; };
  }, [
    tab,
    page,
    reload,
    productSearch,
    productFamilyFilter,
    productActiveFilter,
    familyActiveFilter,
    variantFamilyFilter,
    variantProductFilter,
    variantProviderFilter,
    variantAvailabilityFilter,
    syncStatusFilter,
    syncProviderFilter,
    syncFamilyFilter,
    priceProductFilter,
    priceFamilyFilter,
    priceCurrencyFilter,
    priceStatusFilter,
  ]);

  const supportedCapabilities = useMemo(
    () => syncCapabilities.filter((capability) => capability.supported),
    [syncCapabilities],
  );
  const selectedCapability = supportedCapabilities.find(
    (capability) => `${capability.provider_code}:${capability.family_code}` === syncSelection,
  );

  useEffect(() => {
    if (supportedCapabilities.length === 0) {
      setSyncSelection('');
      return;
    }
    if (!supportedCapabilities.some(
      (capability) => `${capability.provider_code}:${capability.family_code}` === syncSelection,
    )) {
      const first = supportedCapabilities[0];
      setSyncSelection(`${first.provider_code}:${first.family_code}`);
    }
  }, [supportedCapabilities, syncSelection]);

  const pageInfo: AdminPage<unknown> | null = (() => {
    if (tab === 'products') return productPage;
    if (tab === 'families') return familyPage;
    if (tab === 'variants') return variantPage;
    if (tab === 'prices') return pricePage;
    return syncPage;
  })();

  const retry = () => setReload((current) => current + 1);
  const changeTab = (next: CatalogueTab) => {
    setTab(next);
    setPage(1);
    setError(null);
    setNotice(null);
  };

  const openFamilyEditor = (family?: ProductFamily) => {
    setError(null);
    setFamilyEditor(family ?? null);
    setFamilyDraft(family ? {
      code: family.code,
      name: family.name,
      description: family.description ?? '',
      sort_order: String(family.sort_order),
      is_active: family.is_active,
    } : emptyFamilyDraft());
  };

  const saveFamily = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canMutate || saving || familyEditor === false) return;
    setError(null);
    setSaving(true);
    try {
      const sortOrder = parseInteger(familyDraft.sort_order, 'Sort order');
      if (sortOrder === null) throw new Error('Sort order is required.');
      if (familyEditor) {
        await updateFamily(familyEditor.id, {
          name: familyDraft.name.trim(),
          description: familyDraft.description.trim() || null,
          sort_order: sortOrder,
          is_active: familyDraft.is_active,
        });
      } else {
        await createFamily({
          code: familyDraft.code.trim().toLowerCase(),
          name: familyDraft.name.trim(),
          description: familyDraft.description.trim() || null,
          sort_order: sortOrder,
        });
      }
      setFamilyEditor(false);
      setNotice(familyEditor ? 'Product family updated.' : 'Product family created.');
      retry();
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : 'Unable to save the product family.');
    } finally {
      setSaving(false);
    }
  };

  const openProductEditor = (product?: CustomerProduct) => {
    setError(null);
    setProductEditor(product ?? null);
    setProductDraft(product ? {
      family_id: product.family_id,
      code: product.code,
      name: product.name,
      description: product.description ?? '',
      currency: product.currency ?? '',
      service_mode: product.service_mode,
      is_active: product.is_active,
      sort_order: String(product.sort_order),
      network_identifier: product.network_identifier ?? '',
      denomination: product.denomination ?? '',
      validity_days: product.validity_days === null ? '' : String(product.validity_days),
      validity_unit: product.validity_unit ?? '',
      meter_type: product.meter_type ?? '',
      service_identifier: product.service_identifier ?? '',
      card_country: product.card_country ?? '',
      card_format: product.card_format ?? '',
      display_metadata: product.display_metadata ?? '',
    } : emptyProductDraft());
  };

  const saveProduct = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canMutate || saving || productEditor === false) return;
    setError(null);
    setSaving(true);
    try {
      const sortOrder = parseInteger(productDraft.sort_order, 'Sort order');
      const validityDays = parseInteger(productDraft.validity_days, 'Validity days');
      if (!productDraft.family_id) throw new Error('Select a product family.');
      if (sortOrder === null) throw new Error('Sort order is required.');
      if (validityDays !== null && validityDays < 1) throw new Error('Validity days must be greater than zero.');
      const payload = {
        family_id: productDraft.family_id,
        name: productDraft.name.trim(),
        description: productDraft.description.trim() || null,
        currency: productDraft.currency.trim().toUpperCase() || null,
        service_mode: productDraft.service_mode,
        is_active: productDraft.is_active,
        sort_order: sortOrder,
        network_identifier: productDraft.network_identifier.trim() || null,
        denomination: productDraft.denomination.trim() || null,
        validity_days: validityDays,
        validity_unit: productDraft.validity_unit.trim() || null,
        meter_type: productDraft.meter_type.trim() || null,
        service_identifier: productDraft.service_identifier.trim() || null,
        card_country: productDraft.card_country.trim() || null,
        card_format: productDraft.card_format.trim() || null,
        display_metadata: productDraft.display_metadata.trim() || null,
      };
      if (productEditor) {
        await updateProduct(productEditor.id, payload);
      } else {
        await createProduct({ ...payload, code: productDraft.code.trim() });
      }
      setProductEditor(false);
      setNotice(productEditor ? 'Customer product updated.' : 'Customer product created.');
      retry();
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : 'Unable to save the customer product.');
    } finally {
      setSaving(false);
    }
  };

  const openPriceEditor = (editor: PriceEditor, productId = '') => {
    setError(null);
    setPriceEditor(editor);
    const price = editor.mode === 'revise' ? editor.price : null;
    const pricingMethod = price?.pricing_method ?? 'fixed_amount';
    const amount = price
      ? pricingMethod === 'fixed_amount'
        ? price.fixed_amount
        : pricingMethod === 'fixed_fee'
          ? price.fixed_fee
          : pricingMethod === 'percentage_markup'
            ? price.percentage
            : price.rate
      : '';
    setPriceDraft({
      product_id: price?.product_id ?? productId,
      currency: price?.currency ?? 'NGN',
      pricing_method: pricingMethod,
      amount: amount ?? '',
      effective_from: localDateTimeInput(new Date()),
      effective_until: '',
      evidence_note: price?.evidence_note ?? '',
    });
  };

  const savePrice = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canMutate || saving || priceEditor === null) return;
    setError(null);
    setSaving(true);
    try {
      if (!priceDraft.currency.trim() || !priceDraft.amount.trim() || !priceDraft.effective_from) {
        throw new Error('Complete the currency, price and effective-from fields.');
      }
      const effectiveFrom = new Date(priceDraft.effective_from);
      const effectiveUntil = priceDraft.effective_until ? new Date(priceDraft.effective_until) : null;
      if (Number.isNaN(effectiveFrom.getTime()) || (effectiveUntil && Number.isNaN(effectiveUntil.getTime()))) {
        throw new Error('Enter valid effective dates.');
      }
      if (effectiveUntil && effectiveUntil <= effectiveFrom) {
        throw new Error('Effective until must be later than effective from.');
      }
      const common: Omit<SellingPriceCreate, 'product_id'> = {
        currency: priceDraft.currency.trim().toUpperCase(),
        pricing_method: priceDraft.pricing_method,
        fixed_amount: priceDraft.pricing_method === 'fixed_amount' ? priceDraft.amount.trim() : null,
        fixed_fee: priceDraft.pricing_method === 'fixed_fee' ? priceDraft.amount.trim() : null,
        percentage: priceDraft.pricing_method === 'percentage_markup' ? priceDraft.amount.trim() : null,
        rate: priceDraft.pricing_method === 'giftcard_rate' ? priceDraft.amount.trim() : null,
        effective_from: effectiveFrom.toISOString(),
        effective_until: effectiveUntil?.toISOString() ?? null,
        evidence_note: priceDraft.evidence_note.trim() || null,
      };
      if (priceEditor.mode === 'revise') {
        await revisePrice(priceEditor.price.id, common);
      } else {
        if (!priceDraft.product_id) throw new Error('Select a customer product.');
        await createPrice({ ...common, product_id: priceDraft.product_id });
      }
      const message = priceEditor.mode === 'revise' ? 'Selling-price revision created.' : 'Selling price created.';
      setPriceEditor(null);
      setNotice(message);
      retry();
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : 'Unable to save the selling price.');
    } finally {
      setSaving(false);
    }
  };

  const lookupCurrentPrice = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!currentPriceProduct || lookingUpPrice) return;
    setError(null);
    setLookingUpPrice(true);
    setCurrentPrice(null);
    try {
      setCurrentPrice(await fetchCurrentPrice(currentPriceProduct.id, currentPriceCurrency.trim().toUpperCase()));
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : 'Unable to load the current selling price.');
    } finally {
      setLookingUpPrice(false);
    }
  };

  const toggleVariant = async (variant: ProviderVariant) => {
    if (!canMutate || busyVariant) return;
    setError(null);
    setBusyVariant(variant.id);
    try {
      await updateVariantAvailability(variant.id, !variant.is_available);
      setNotice(`Provider variant ${variant.is_available ? 'unavailable' : 'available'}.`);
      retry();
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : 'Unable to update provider-variant availability.');
    } finally {
      setBusyVariant(null);
    }
  };

  const runSync = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canMutate || saving || !selectedCapability) return;
    setError(null);
    setSaving(true);
    try {
      const run = await triggerSync({
        provider_code: selectedCapability.provider_code,
        family_code: selectedCapability.family_code,
        network: syncNetwork.trim() || null,
      });
      setSelectedSyncRun(run);
      setNotice(`Catalogue synchronization finished with status: ${run.status}.`);
      retry();
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : 'Catalogue synchronization failed.');
    } finally {
      setSaving(false);
    }
  };

  const openSyncRun = async (runId: string) => {
    setError(null);
    try {
      setSelectedSyncRun(await fetchSyncRun(runId));
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : 'Unable to load synchronization-run details.');
    }
  };

  const deactivateSellingPrice = async (price: SellingPrice) => {
    if (!canMutate || !price.is_active || saving) return;
    if (!window.confirm(`Deactivate the ${price.currency} selling price for ${price.product_name}?`)) return;
    setError(null);
    setSaving(true);
    try {
      await deactivatePrice(price.id);
      setNotice('Selling price deactivated; its historical record is preserved.');
      retry();
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : 'Unable to deactivate this selling price.');
    } finally {
      setSaving(false);
    }
  };

  const families = familyPage?.items ?? [];
  const products = productPage?.items ?? [];
  const tabs: Array<{ key: CatalogueTab; label: string }> = [
    { key: 'products', label: 'Products' },
    { key: 'families', label: 'Families' },
    { key: 'variants', label: 'Provider variants' },
    { key: 'sync', label: 'Synchronization' },
    { key: 'prices', label: 'Selling prices' },
  ];

  return (
    <div className="catalogue-page">
      <header className="catalogue-heading">
        <div>
          <h1 className="page-heading">Product catalogue</h1>
          <p>Manage customer products, provider mappings, catalogue synchronization and selling prices. Acquisition-cost evidence remains separate.</p>
        </div>
        {!canMutate && <span className="catalogue-readonly">Read-only access</span>}
      </header>

      <div className="catalogue-tabs" role="tablist" aria-label="Catalogue sections">
        {tabs.map((item) => (
          <button
            key={item.key}
            type="button"
            role="tab"
            aria-selected={tab === item.key}
            onClick={() => changeTab(item.key)}
          >
            {item.label}
          </button>
        ))}
      </div>

      <section className="panel catalogue-panel">
        <div className="catalogue-panel-heading">
          <div>
            <h2 className="section-title">{tabs.find((item) => item.key === tab)?.label}</h2>
            {tab === 'products' && <p>Product records and customer-facing configuration.</p>}
            {tab === 'families' && <p>Product families organize the customer catalogue.</p>}
            {tab === 'variants' && <p>Provider mappings indicate availability, not verified acquisition costs.</p>}
            {tab === 'sync' && <p>Only backend-advertised capabilities can be started. Runs complete synchronously.</p>}
            {tab === 'prices' && (
              <p>
                Customer selling prices are separate from provider acquisition costs.{' '}
                <Link to="/provider-costs">View provider-cost evidence</Link>.
              </p>
            )}
          </div>
          <button type="button" className="catalogue-button" onClick={retry} disabled={loading}>
            Refresh
          </button>
        </div>

        {notice && <div className="catalogue-notice" role="status">{notice}</div>}
        {error && (
          <div className="catalogue-error" role="alert">
            <span>{error}</span>
            <button type="button" className="catalogue-button" onClick={retry}>Retry</button>
          </div>
        )}
        {loading ? (
          <div className="catalogue-state" role="status">Loading catalogue data…</div>
        ) : (
          <>
            {tab === 'products' && (
              <>
                <form className="catalogue-filters" onSubmit={(event) => {
                  event.preventDefault();
                  setProductSearch(productSearchInput.trim());
                  setPage(1);
                }}>
                  <label>
                    <span>Search products</span>
                    <input
                      type="search"
                      value={productSearchInput}
                      onChange={(event) => setProductSearchInput(event.target.value)}
                      placeholder="Name, code or network"
                    />
                  </label>
                  <label>
                    <span>Family</span>
                    <select value={productFamilyFilter} onChange={(event) => { setProductFamilyFilter(event.target.value); setPage(1); }}>
                      <option value="">All families</option>
                      {families.map((family) => <option key={family.id} value={family.id}>{family.name}</option>)}
                    </select>
                  </label>
                  <label>
                    <span>Status</span>
                    <select value={productActiveFilter} onChange={(event) => { setProductActiveFilter(event.target.value as ActiveFilter); setPage(1); }}>
                      <option value="">All statuses</option>
                      <option value="true">Active</option>
                      <option value="false">Inactive</option>
                    </select>
                  </label>
                  <button type="submit" className="catalogue-button">Search</button>
                  {canMutate && <button type="button" className="catalogue-button catalogue-primary" onClick={() => openProductEditor()}>Add product</button>}
                </form>

                {products.length === 0 ? (
                  <div className="catalogue-state">No customer products match these filters.</div>
                ) : (
                  <div className="catalogue-table-wrap">
                    <table className="table catalogue-table">
                      <thead>
                        <tr><th>Product</th><th>Family</th><th>Mode</th><th>Currency</th><th>Variants</th><th>Prices</th><th>Status</th><th>Actions</th></tr>
                      </thead>
                      <tbody>
                        {products.map((product) => (
                          <tr key={product.id}>
                            <td><strong>{product.name}</strong><small>{product.code}{product.network_identifier ? ` · ${product.network_identifier}` : ''}</small></td>
                            <td>{product.family_name}</td>
                            <td>{product.service_mode.replace(/_/g, ' ')}</td>
                            <td>{product.currency ?? 'Multiple'}</td>
                            <td>{product.provider_variant_count}</td>
                            <td>{product.selling_price_count}</td>
                            <td><span className={`catalogue-status ${product.is_active ? 'is-active' : 'is-inactive'}`}>{product.is_active ? 'Active' : 'Inactive'}</span></td>
                            <td className="catalogue-actions">
                              {canMutate && <button type="button" className="catalogue-button" onClick={() => openProductEditor(product)}>Details / edit</button>}
                              <button type="button" className="catalogue-button" onClick={() => {
                                setError(null);
                                setCurrentPriceProduct(product);
                                setCurrentPriceCurrency(product.currency ?? 'NGN');
                                setCurrentPrice(null);
                              }}>Current price</button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            )}

            {tab === 'families' && (
              <>
                <div className="catalogue-filters">
                  <label>
                    <span>Status</span>
                    <select value={familyActiveFilter} onChange={(event) => { setFamilyActiveFilter(event.target.value as ActiveFilter); setPage(1); }}>
                      <option value="">All statuses</option>
                      <option value="true">Active</option>
                      <option value="false">Inactive</option>
                    </select>
                  </label>
                  {canMutate && <button type="button" className="catalogue-button catalogue-primary" onClick={() => openFamilyEditor()}>Add family</button>}
                </div>
                {(familyPage?.items.length ?? 0) === 0 ? (
                  <div className="catalogue-state">No product families found.</div>
                ) : (
                  <div className="catalogue-table-wrap">
                    <table className="table catalogue-table">
                      <thead><tr><th>Family</th><th>Description</th><th>Products</th><th>Order</th><th>Status</th><th>Actions</th></tr></thead>
                      <tbody>
                        {familyPage?.items.map((family) => (
                          <tr key={family.id}>
                            <td><strong>{family.name}</strong><small>{family.code}</small></td>
                            <td>{family.description || '—'}</td>
                            <td>{family.product_count}</td>
                            <td>{family.sort_order}</td>
                            <td><span className={`catalogue-status ${family.is_active ? 'is-active' : 'is-inactive'}`}>{family.is_active ? 'Active' : 'Inactive'}</span></td>
                            <td>{canMutate && <button type="button" className="catalogue-button" onClick={() => openFamilyEditor(family)}>Edit</button>}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            )}

            {tab === 'variants' && (
              <>
                <div className="catalogue-filters">
                  <label>
                    <span>Family</span>
                    <select value={variantFamilyFilter} onChange={(event) => { setVariantFamilyFilter(event.target.value); setPage(1); }}>
                      <option value="">All families</option>
                      {families.map((family) => <option key={family.id} value={family.id}>{family.name}</option>)}
                    </select>
                  </label>
                  <label>
                    <span>Product</span>
                    <select value={variantProductFilter} onChange={(event) => { setVariantProductFilter(event.target.value); setPage(1); }}>
                      <option value="">All products</option>
                      {products.map((product) => <option key={product.id} value={product.id}>{product.code} — {product.name}</option>)}
                    </select>
                  </label>
                  <label>
                    <span>Provider ID</span>
                    <input value={variantProviderFilter} onChange={(event) => { setVariantProviderFilter(event.target.value); setPage(1); }} placeholder="Provider UUID" />
                  </label>
                  <label>
                    <span>Availability</span>
                    <select value={variantAvailabilityFilter} onChange={(event) => { setVariantAvailabilityFilter(event.target.value as ActiveFilter); setPage(1); }}>
                      <option value="">All</option><option value="true">Available</option><option value="false">Unavailable</option>
                    </select>
                  </label>
                </div>
                {(variantPage?.items.length ?? 0) === 0 ? (
                  <div className="catalogue-state">No provider variants match these filters.</div>
                ) : (
                  <div className="catalogue-table-wrap">
                    <table className="table catalogue-table">
                      <thead><tr><th>Product</th><th>Provider</th><th>Package</th><th>Sync</th><th>Availability</th><th>Details</th><th>Actions</th></tr></thead>
                      <tbody>
                        {variantPage?.items.map((variant) => (
                          <tr key={variant.id}>
                            <td><strong>{variant.product_name}</strong><small>{variant.product_code} · {variant.family_code}</small></td>
                            <td><strong>{variant.provider_name}</strong><small>{variant.provider_code}</small></td>
                            <td>{variant.provider_package_name || variant.provider_package_identifier}</td>
                            <td>{variant.sync_status}<small>{formatDate(variant.last_synced_at)}</small></td>
                            <td><span className={`catalogue-status ${variant.is_available ? 'is-active' : 'is-inactive'}`}>{variant.is_available ? 'Available' : 'Unavailable'}</span></td>
                            <td>
                              <details className="catalogue-details">
                                <summary>View sanitized metadata (not cost evidence)</summary>
                                <pre>{JSON.stringify(variant.source_metadata, null, 2)}</pre>
                              </details>
                            </td>
                            <td>{canMutate && (
                              <button
                                type="button"
                                className="catalogue-button"
                                disabled={busyVariant !== null}
                                onClick={() => void toggleVariant(variant)}
                              >
                                {busyVariant === variant.id ? 'Saving…' : variant.is_available ? 'Mark unavailable' : 'Mark available'}
                              </button>
                            )}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            )}

            {tab === 'sync' && (
              <>
                <div className="catalogue-capability-intro">
                  <h3>Synchronization capability</h3>
                  <p>Unsupported provider and family combinations remain unavailable; catalogue discovery is not treated as verified acquisition-cost evidence.</p>
                </div>
                {canMutate && (
                  <form className="catalogue-sync-form" onSubmit={(event) => void runSync(event)}>
                    <label>
                      <span>Supported provider / family</span>
                      <select value={syncSelection} onChange={(event) => setSyncSelection(event.target.value)} required>
                        {supportedCapabilities.map((capability) => {
                          const key = `${capability.provider_code}:${capability.family_code}`;
                          return <option key={key} value={key}>{capability.provider_code} · {capability.family_code}</option>;
                        })}
                      </select>
                    </label>
                    <label>
                      <span>Network (optional)</span>
                      <input value={syncNetwork} onChange={(event) => setSyncNetwork(event.target.value)} maxLength={120} />
                    </label>
                    <button type="submit" className="catalogue-button catalogue-primary" disabled={saving || !selectedCapability}>
                      {saving ? 'Synchronizing…' : 'Run synchronization'}
                    </button>
                  </form>
                )}
                <div className="catalogue-table-wrap">
                  <table className="table catalogue-table">
                    <thead><tr><th>Provider</th><th>Family</th><th>Capability</th><th>Implementation</th><th>Live API verified</th><th>Reason</th></tr></thead>
                    <tbody>
                      {syncCapabilities.map((capability) => (
                        <tr key={`${capability.provider_code}:${capability.family_code}`}>
                          <td>{capability.provider_code}</td>
                          <td>{capability.family_code}</td>
                          <td><span className={`catalogue-status ${capability.supported ? 'is-active' : 'is-inactive'}`}>{capability.supported ? 'Supported' : 'Unsupported'}</span></td>
                          <td>{capability.implementation_status}</td>
                          <td>{capability.live_api_verified ? 'Yes' : 'No'}</td>
                          <td>{capability.reason ?? '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="catalogue-subsection">
                  <h3>Synchronization history</h3>
                  <div className="catalogue-filters">
                    <label>
                      <span>Run status</span>
                      <select value={syncStatusFilter} onChange={(event) => { setSyncStatusFilter(event.target.value); setPage(1); }}>
                        <option value="">All statuses</option>
                        <option value="running">Running</option>
                        <option value="succeeded">Succeeded</option>
                        <option value="succeeded_with_errors">Succeeded with errors</option>
                        <option value="failed">Failed</option>
                      </select>
                    </label>
                    <label>
                      <span>Provider ID</span>
                      <input value={syncProviderFilter} onChange={(event) => { setSyncProviderFilter(event.target.value); setPage(1); }} placeholder="Provider UUID" />
                    </label>
                    <label>
                      <span>Family</span>
                      <select value={syncFamilyFilter} onChange={(event) => { setSyncFamilyFilter(event.target.value); setPage(1); }}>
                        <option value="">All families</option>
                        {families.map((family) => <option key={family.id} value={family.id}>{family.name}</option>)}
                      </select>
                    </label>
                  </div>
                  {(syncPage?.items.length ?? 0) === 0 ? (
                    <div className="catalogue-state">No synchronization runs found.</div>
                  ) : (
                    <div className="catalogue-table-wrap">
                      <table className="table catalogue-table">
                        <thead><tr><th>Started</th><th>Provider</th><th>Family</th><th>Status</th><th>Added / updated / deactivated</th><th>Details</th></tr></thead>
                        <tbody>
                          {syncPage?.items.map((run) => (
                            <tr key={run.id}>
                              <td>{formatDate(run.started_at)}</td>
                              <td>{run.provider_name ?? run.provider_code ?? 'Unknown'}</td>
                              <td>{run.product_family_name ?? run.product_family_code ?? 'Unknown'}</td>
                              <td>{run.status}</td>
                              <td>{run.added_count} / {run.updated_count} / {run.deactivated_count}</td>
                              <td><button type="button" className="catalogue-button" onClick={() => void openSyncRun(run.id)}>View details</button></td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                  {selectedSyncRun && (
                    <div className="catalogue-detail-card" aria-live="polite">
                      <div><strong>Run {selectedSyncRun.id}</strong><button type="button" className="catalogue-button" onClick={() => setSelectedSyncRun(null)}>Close</button></div>
                      <p>Status: {selectedSyncRun.status} · Started: {formatDate(selectedSyncRun.started_at)} · Completed: {formatDate(selectedSyncRun.completed_at)}</p>
                      <p>Added: {selectedSyncRun.added_count} · Updated: {selectedSyncRun.updated_count} · Deactivated: {selectedSyncRun.deactivated_count}</p>
                      {selectedSyncRun.error_summary && <p role="alert">{selectedSyncRun.error_summary}</p>}
                    </div>
                  )}
                </div>
              </>
            )}

            {tab === 'prices' && (
              <>
                <div className="catalogue-filters">
                  <label>
                    <span>Product</span>
                    <select value={priceProductFilter} onChange={(event) => { setPriceProductFilter(event.target.value); setPage(1); }}>
                      <option value="">All products</option>
                      {products.map((product) => <option key={product.id} value={product.id}>{product.code} — {product.name}</option>)}
                    </select>
                  </label>
                  <label>
                    <span>Family</span>
                    <select value={priceFamilyFilter} onChange={(event) => { setPriceFamilyFilter(event.target.value); setPage(1); }}>
                      <option value="">All families</option>
                      {families.map((family) => <option key={family.id} value={family.id}>{family.name}</option>)}
                    </select>
                  </label>
                  <label>
                    <span>Currency</span>
                    <input value={priceCurrencyFilter} onChange={(event) => { setPriceCurrencyFilter(event.target.value); setPage(1); }} maxLength={3} placeholder="NGN" />
                  </label>
                  <label>
                    <span>Effective status</span>
                    <select value={priceStatusFilter} onChange={(event) => { setPriceStatusFilter(event.target.value); setPage(1); }}>
                      <option value="">All statuses</option>
                      <option value="current">Current</option>
                      <option value="upcoming">Upcoming</option>
                      <option value="expired">Expired</option>
                      <option value="inactive">Inactive</option>
                    </select>
                  </label>
                  {canMutate && <button type="button" className="catalogue-button catalogue-primary" onClick={() => openPriceEditor({ mode: 'create' })}>Add selling price</button>}
                </div>
                {(pricePage?.items.length ?? 0) === 0 ? (
                  <div className="catalogue-state">No selling-price records match these filters.</div>
                ) : (
                  <div className="catalogue-table-wrap">
                    <table className="table catalogue-table">
                      <thead><tr><th>Product</th><th>Price</th><th>Method</th><th>Effective range</th><th>Status</th><th>Revision</th><th>Actions</th></tr></thead>
                      <tbody>
                        {pricePage?.items.map((price) => (
                          <tr key={price.id}>
                            <td><strong>{price.product_name}</strong><small>{price.product_code} · {price.family_code}</small></td>
                            <td>{priceValue(price)}</td>
                            <td>{price.pricing_method.replace(/_/g, ' ')}</td>
                            <td>{formatDate(price.effective_from)} – {price.effective_until ? formatDate(price.effective_until) : 'Open-ended'}</td>
                            <td><span className={`catalogue-status ${price.effective_status === 'current' ? 'is-active' : 'is-inactive'}`}>{price.effective_status}</span></td>
                            <td>#{price.revision}</td>
                            <td className="catalogue-actions">
                              {canMutate && price.is_active && <button type="button" className="catalogue-button" onClick={() => openPriceEditor({ mode: 'revise', price })}>Revise</button>}
                              {canMutate && price.is_active && <button type="button" className="catalogue-button" disabled={saving} onClick={() => void deactivateSellingPrice(price)}>{saving ? 'Saving…' : 'Deactivate'}</button>}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            )}

            {pageInfo && pageInfo.total_pages > 1 && (
              <div className="catalogue-pagination" aria-label="Catalogue pagination">
                <span>Page {pageInfo.page} of {pageInfo.total_pages} · {pageInfo.total} records</span>
                <div>
                  <button type="button" className="catalogue-button" disabled={pageInfo.page <= 1} onClick={() => setPage((current) => Math.max(1, current - 1))}>Previous</button>
                  <button type="button" className="catalogue-button" disabled={pageInfo.page >= pageInfo.total_pages} onClick={() => setPage((current) => current + 1)}>Next</button>
                </div>
              </div>
            )}
          </>
        )}
      </section>

      <Modal
        open={familyEditor !== false}
        title={familyEditor ? `Edit ${familyEditor.name}` : 'Add product family'}
        closeDisabled={saving}
        onClose={() => setFamilyEditor(false)}
      >
        <form className="catalogue-form" onSubmit={(event) => void saveFamily(event)}>
          {error && <div className="catalogue-error" role="alert">{error}</div>}
          {familyEditor === null && (
            <label><span>Code</span><input value={familyDraft.code} onChange={(event) => setFamilyDraft({ ...familyDraft, code: event.target.value })} required maxLength={50} pattern="[a-z0-9][a-z0-9_-]*" /></label>
          )}
          <label><span>Name</span><input value={familyDraft.name} onChange={(event) => setFamilyDraft({ ...familyDraft, name: event.target.value })} required maxLength={150} /></label>
          <label><span>Description</span><textarea value={familyDraft.description} onChange={(event) => setFamilyDraft({ ...familyDraft, description: event.target.value })} maxLength={2000} /></label>
          <label><span>Sort order</span><input type="number" min="0" step="1" value={familyDraft.sort_order} onChange={(event) => setFamilyDraft({ ...familyDraft, sort_order: event.target.value })} required /></label>
          {familyEditor && <label className="catalogue-checkbox"><input type="checkbox" checked={familyDraft.is_active} onChange={(event) => setFamilyDraft({ ...familyDraft, is_active: event.target.checked })} /><span>Family is active</span></label>}
          <div className="catalogue-form-actions">
            <button type="button" className="catalogue-button" onClick={() => setFamilyEditor(false)} disabled={saving}>Cancel</button>
            <button type="submit" className="catalogue-button catalogue-primary" disabled={saving}>{saving ? 'Saving…' : 'Save family'}</button>
          </div>
        </form>
      </Modal>

      <Modal
        open={productEditor !== false}
        title={productEditor ? `Edit ${productEditor.name}` : 'Add customer product'}
        closeDisabled={saving}
        onClose={() => setProductEditor(false)}
      >
        <form className="catalogue-form" onSubmit={(event) => void saveProduct(event)}>
          {error && <div className="catalogue-error" role="alert">{error}</div>}
          <label><span>Family</span><select value={productDraft.family_id} onChange={(event) => setProductDraft({ ...productDraft, family_id: event.target.value })} required><option value="">Select a family</option>{families.filter((family) => family.is_active || productDraft.family_id === family.id).map((family) => <option key={family.id} value={family.id}>{family.name}</option>)}</select></label>
          {!productEditor && <label><span>Product code</span><input value={productDraft.code} onChange={(event) => setProductDraft({ ...productDraft, code: event.target.value })} required maxLength={100} /></label>}
          {productEditor && <label><span>Product code</span><input value={productDraft.code} disabled /></label>}
          <label><span>Name</span><input value={productDraft.name} onChange={(event) => setProductDraft({ ...productDraft, name: event.target.value })} required maxLength={255} /></label>
          <label><span>Description</span><textarea value={productDraft.description} onChange={(event) => setProductDraft({ ...productDraft, description: event.target.value })} maxLength={2000} /></label>
          <div className="catalogue-form-grid">
            <label><span>Service mode</span><select value={productDraft.service_mode} onChange={(event) => setProductDraft({ ...productDraft, service_mode: event.target.value as ServiceMode })}><option value="fixed_package">Fixed package</option><option value="amount_based">Amount based</option><option value="rate_based">Rate based</option></select></label>
            <label><span>Currency (optional)</span><input value={productDraft.currency} onChange={(event) => setProductDraft({ ...productDraft, currency: event.target.value.toUpperCase() })} maxLength={3} pattern="[A-Za-z]{3}" /></label>
            <label><span>Network</span><input value={productDraft.network_identifier} onChange={(event) => setProductDraft({ ...productDraft, network_identifier: event.target.value })} maxLength={120} /></label>
            <label><span>Denomination</span><input type="number" min="0" step="any" value={productDraft.denomination} onChange={(event) => setProductDraft({ ...productDraft, denomination: event.target.value })} /></label>
            <label><span>Sort order</span><input type="number" min="0" step="1" value={productDraft.sort_order} onChange={(event) => setProductDraft({ ...productDraft, sort_order: event.target.value })} required /></label>
          </div>
          <details className="catalogue-advanced">
            <summary>Additional product attributes</summary>
            <div className="catalogue-form-grid">
              <label><span>Validity days</span><input type="number" min="1" step="1" value={productDraft.validity_days} onChange={(event) => setProductDraft({ ...productDraft, validity_days: event.target.value })} /></label>
              <label><span>Validity unit</span><input value={productDraft.validity_unit} onChange={(event) => setProductDraft({ ...productDraft, validity_unit: event.target.value })} maxLength={30} /></label>
              <label><span>Meter type</span><input value={productDraft.meter_type} onChange={(event) => setProductDraft({ ...productDraft, meter_type: event.target.value })} maxLength={50} /></label>
              <label><span>Service identifier</span><input value={productDraft.service_identifier} onChange={(event) => setProductDraft({ ...productDraft, service_identifier: event.target.value })} maxLength={180} /></label>
              <label><span>Card country</span><input value={productDraft.card_country} onChange={(event) => setProductDraft({ ...productDraft, card_country: event.target.value })} maxLength={100} /></label>
              <label><span>Card format</span><input value={productDraft.card_format} onChange={(event) => setProductDraft({ ...productDraft, card_format: event.target.value })} maxLength={50} /></label>
              <label className="catalogue-full-width"><span>Display metadata</span><textarea value={productDraft.display_metadata} onChange={(event) => setProductDraft({ ...productDraft, display_metadata: event.target.value })} maxLength={4000} /></label>
            </div>
          </details>
          <label className="catalogue-checkbox"><input type="checkbox" checked={productDraft.is_active} onChange={(event) => setProductDraft({ ...productDraft, is_active: event.target.checked })} /><span>Product is active</span></label>
          <div className="catalogue-form-actions">
            <button type="button" className="catalogue-button" onClick={() => setProductEditor(false)} disabled={saving}>Cancel</button>
            <button type="submit" className="catalogue-button catalogue-primary" disabled={saving}>{saving ? 'Saving…' : 'Save product'}</button>
          </div>
        </form>
      </Modal>

      <Modal
        open={priceEditor !== null}
        title={priceEditor?.mode === 'revise' ? `Revise ${priceEditor.price.product_name}` : 'Add selling price'}
        closeDisabled={saving}
        onClose={() => setPriceEditor(null)}
      >
        <form className="catalogue-form" onSubmit={(event) => void savePrice(event)}>
          {error && <div className="catalogue-error" role="alert">{error}</div>}
          {priceEditor?.mode === 'create' && (
            <label><span>Product</span><select value={priceDraft.product_id} onChange={(event) => setPriceDraft({ ...priceDraft, product_id: event.target.value })} required><option value="">Select a product</option>{products.map((product) => <option key={product.id} value={product.id}>{product.code} — {product.name}</option>)}</select></label>
          )}
          <div className="catalogue-form-grid">
            <label><span>Currency</span><input value={priceDraft.currency} onChange={(event) => setPriceDraft({ ...priceDraft, currency: event.target.value.toUpperCase() })} required minLength={3} maxLength={3} pattern="[A-Za-z]{3}" /></label>
            <label><span>Pricing method</span><select value={priceDraft.pricing_method} onChange={(event) => setPriceDraft({ ...priceDraft, pricing_method: event.target.value as PricingMethod })}><option value="fixed_amount">Fixed amount</option><option value="fixed_fee">Fixed fee</option><option value="percentage_markup">Percentage markup</option><option value="giftcard_rate">Gift-card rate</option></select></label>
            <label><span>{priceDraft.pricing_method === 'percentage_markup' ? 'Percentage' : priceDraft.pricing_method === 'giftcard_rate' ? 'Rate' : 'Amount'}</span><input type="number" min="0" max={priceDraft.pricing_method === 'percentage_markup' ? 100 : undefined} step="any" value={priceDraft.amount} onChange={(event) => setPriceDraft({ ...priceDraft, amount: event.target.value })} required /></label>
            <label><span>Effective from</span><input type="datetime-local" value={priceDraft.effective_from} onChange={(event) => setPriceDraft({ ...priceDraft, effective_from: event.target.value })} required /></label>
            <label><span>Effective until (optional)</span><input type="datetime-local" value={priceDraft.effective_until} onChange={(event) => setPriceDraft({ ...priceDraft, effective_until: event.target.value })} /></label>
          </div>
          <label><span>Evidence note (optional)</span><textarea value={priceDraft.evidence_note} onChange={(event) => setPriceDraft({ ...priceDraft, evidence_note: event.target.value })} maxLength={2000} /></label>
          <p className="catalogue-help">Leaving the end date empty creates an open-ended range. Existing price history is retained when revising.</p>
          <div className="catalogue-form-actions">
            <button type="button" className="catalogue-button" onClick={() => setPriceEditor(null)} disabled={saving}>Cancel</button>
            <button type="submit" className="catalogue-button catalogue-primary" disabled={saving}>{saving ? 'Saving…' : priceEditor?.mode === 'revise' ? 'Create revision' : 'Create price'}</button>
          </div>
        </form>
      </Modal>

      <Modal
        open={currentPriceProduct !== null}
        title={currentPriceProduct ? `Current price · ${currentPriceProduct.name}` : 'Current selling price'}
        onClose={() => { setCurrentPriceProduct(null); setCurrentPrice(null); }}
      >
        {currentPriceProduct && (
          <div className="catalogue-form">
            {error && <div className="catalogue-error" role="alert">{error}</div>}
            <form className="catalogue-current-price" onSubmit={(event) => void lookupCurrentPrice(event)}>
              <label><span>Currency</span><input value={currentPriceCurrency} onChange={(event) => setCurrentPriceCurrency(event.target.value.toUpperCase())} minLength={3} maxLength={3} pattern="[A-Za-z]{3}" required /></label>
              <button type="submit" className="catalogue-button catalogue-primary" disabled={lookingUpPrice}>{lookingUpPrice ? 'Loading…' : 'Load current price'}</button>
            </form>
            {currentPrice && (
              <div className="catalogue-detail-card" role="status">
                <strong>{priceValue(currentPrice)}</strong>
                <p>{currentPrice.pricing_method.replace(/_/g, ' ')} · revision #{currentPrice.revision}</p>
                <p>Effective {formatDate(currentPrice.effective_from)} – {currentPrice.effective_until ? formatDate(currentPrice.effective_until) : 'Open-ended'}</p>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}

export default ProductsPage;
