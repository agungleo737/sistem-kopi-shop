import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Notice from '../components/Notice.jsx';
import PromoPanel from '../components/PromoPanel.jsx';
import { useAuth } from '../context/useAuth';
import api from '../lib/api';
import {
  IconCup,
  IconReceipt,
  IconTag,
  IconBag,
  IconWallet,
  IconQr,
  IconPrinter,
  IconSearch,
  IconBook,
  IconLock,
  IconAlert,
  IconLayers,
  ProductIllustration,
} from '../components/Icons';
import { getProductImage } from '../lib/productImages';
import { getStoreLogo, getStoreName } from '../lib/branding';
import receiptLogo from '../assets/hitamputih.png';
import { getMenuCategories } from '../lib/menuCategories';
import { menuOffer, productHasSize, productHasSugar } from '../lib/productHasSize.js';
import { apiErrorMessage, calculateInventory, ingredientAmount, normalizeQuantity } from '../lib/inventory.js';
import { calculateCheckout, cartAdditionLimit, cartQuantityLimits, receiptCharges, refreshCartItems, validCashPayment } from '../lib/cashier.js';
import { paymentLabel } from '../lib/orders.js';
import { loadPosData } from '../lib/posData.js';
import { watchDrawer } from '../lib/drawers.js';
import { formatStoreTime } from '../lib/storeTime.js';
import QuantityInput from '../components/QuantityInput.jsx';

const SUGAR_LEVELS = [
  { value: '100%', name: 'Normal' },
  { value: '75%', name: 'Less' },
  { value: '50%', name: 'Half' },
  { value: '25%', name: 'Light' },
  { value: '0%', name: 'Tanpa gula' },
];

const getOrderableForProduct = (product, size = 'M') =>
  Number(size === 'L' ? product?.stock_l : product?.stock_m) || 0;

const applicableSizes = (product) => productHasSize(product) ? ['M', 'L'] : ['M'];
const availableSizes = (product) => applicableSizes(product).filter((size) => getOrderableForProduct(product, size) > 0);

const parseOrderItems = (rawItems) => {
  if (Array.isArray(rawItems)) return rawItems;
  if (typeof rawItems === 'string') {
    try {
      const parsed = JSON.parse(rawItems);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
};

export default function Kasir() {
  const { user, logout } = useAuth();
  const [activeTab, setActiveTab] = useState('menu');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);

  useEffect(() => watchDrawer('sidebar', setSidebarOpen), []);
  useEffect(() => watchDrawer('cart', setCartOpen), []);

  const [products, setProducts] = useState([]);
  const [ingredients, setIngredients] = useState([]);
  const [recipes, setRecipes] = useState([]);
  const [promos, setPromos] = useState([]);
  const [orders, setOrders] = useState([]);
  const [settings, setSettings] = useState({});
  const [loading, setLoading] = useState(true);
  const [loadErrors, setLoadErrors] = useState([]);
  const [checkoutReady, setCheckoutReady] = useState(false);
  const requestId = useRef(0);
  const [notice, setNotice] = useState(null);
  const [showAlertDetails, setShowAlertDetails] = useState(false);

  // filter menu kasir
  const [menuType, setMenuType] = useState('satuan');
  const [category, setCategory] = useState('Semua');
  const [search, setSearch] = useState('');

  // filter riwayat pesanan
  const [historySearch, setHistorySearch] = useState('');
  const [historyMethod, setHistoryMethod] = useState('all');

  // filter resep
  const [recipeSearch, setRecipeSearch] = useState('');
  const [recipeCategory, setRecipeCategory] = useState('Semua');

  // state keranjang
  const [cart, setCart] = useState([]);
  const [justAddedId, setJustAddedId] = useState(null);
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [selectedSize, setSelectedSize] = useState('M');
  const [selectedSugar, setSelectedSugar] = useState('100%');
  const [productQty, setProductQty] = useState(1);
  const [productNote, setProductNote] = useState('');

  // state pembayaran
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [cashReceived, setCashReceived] = useState('');
  const [promoCodeInput, setPromoCodeInput] = useState('');
  const [promoError, setPromoError] = useState('');
  const [selectedPromoCode, setSelectedPromoCode] = useState(null);
  const [successOrder, setSuccessOrder] = useState(null);
  const [selectedReceipt, setSelectedReceipt] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [checkoutError, setCheckoutError] = useState('');

  const showNotice = (text, type = 'success') => setNotice({ text, type });

  const refreshData = useCallback(async () => {
    const request = ++requestId.current;
    const data = await loadPosData(api);
    if (request !== requestId.current) return;
    if (data.products) {
      setProducts(data.products);
      setCart((items) => refreshCartItems(items, data.products));
    }
    if (data.ingredients) setIngredients(data.ingredients);
    if (data.recipes) setRecipes(data.recipes);
    if (data.promos) {
      setPromos(data.promos);
      setSelectedPromoCode((code) => data.promos.some((promo) => promo.active && promo.code === code) ? code : null);
    }
    if (data.settings) setSettings(data.settings);
    if (data.orders) setOrders(data.orders);
    setLoadErrors(data.errors);
    setCheckoutReady(Boolean(data.products && data.ingredients && data.settings));
    setLoading(false);
  }, []);

  const reloadData = () => {
    setLoading(true);
    return refreshData();
  };

  useEffect(() => {
    let mounted = true;
    queueMicrotask(() => {
      if (mounted) refreshData();
    });
    return () => {
      mounted = false;
      requestId.current += 1;
    };
  }, [refreshData]);

  // Semua ukuran dan paket memakai stok bahan bersama, tanpa cadangan porsi.
  const { liveProducts, liveIngredients } = useMemo(
    () => calculateInventory(products, ingredients, cart),
    [products, ingredients, cart]
  );

  // pisah menu satuan dan paketan
  const satuanProducts = liveProducts.filter((p) => p.item_type !== 'paketan');
  const paketanProducts = liveProducts.filter((p) => p.item_type === 'paketan');

  const activeTypeProducts = menuType === 'paketan' ? paketanProducts : satuanProducts;
  const categories = getMenuCategories(liveProducts);

  // peringatan dan kunci stok
  const lockedProducts = liveProducts.filter((p) => availableSizes(p).length === 0);
  const warningProducts = liveProducts.filter(
    (p) =>
      !lockedProducts.some((lp) => lp.id === p.id) &&
      p.is_warning
  );
  const alertIngredients = liveIngredients.filter((ing) => ing.is_locked || ing.is_warning);

  // filter menu kasir
  const filteredProducts = activeTypeProducts.filter((p) => {
    const matchCat = menuType === 'paketan' || category === 'Semua' || p.category === category;
    const q = search.trim().toLowerCase();
    const matchBundle =
      Array.isArray(p.bundle_items) &&
      p.bundle_items.some((b) => (b.name || '').toLowerCase().includes(q));
    const matchSearch =
      !q ||
      p.name.toLowerCase().includes(q) ||
      (p.description || '').toLowerCase().includes(q) ||
      (p.category || '').toLowerCase().includes(q) ||
      p.recipe_summary?.some((row) => (row.name || '').toLowerCase().includes(q)) ||
      matchBundle;
    return matchCat && matchSearch;
  });

  // filter riwayat transaksi
  const filteredOrders = orders.filter((o) => {
    const matchMethod = historyMethod === 'all' || o.payment_method === historyMethod;
    const q = historySearch.trim().toLowerCase();
    if (!q) return matchMethod;
    const orderItems = parseOrderItems(o.items);
    const matchCode = (o.code || '').toLowerCase().includes(q);
    const matchCashier = (o.cashier_name || '').toLowerCase().includes(q);
    const matchItem = orderItems.some((it) => (it.name || '').toLowerCase().includes(q));
    return matchMethod && (matchCode || matchCashier || matchItem);
  });

  // filter resep
  const recipedProducts = liveProducts.filter((prod) =>
    prod.item_type !== 'perporsi' && recipes.some((r) => Number(r.product_id) === Number(prod.id))
  );
  const filteredRecipeProducts = recipedProducts.filter((prod) => {
    const matchCat = recipeCategory === 'Semua' || prod.category === recipeCategory;
    const q = recipeSearch.trim().toLowerCase();
    if (!q) return matchCat;
    const rec = recipes.find((r) => Number(r.product_id) === Number(prod.id));
    const matchName = prod.name.toLowerCase().includes(q);
    const matchIng = rec?.ingredients?.some((ing) => (ing.name || '').toLowerCase().includes(q));
    const matchSteps = (rec?.steps || '').toLowerCase().includes(q);
    return matchCat && (matchName || matchIng || matchSteps);
  });

  const triggerAddedFeedback = (prodId) => {
    setJustAddedId(prodId);
    setTimeout(() => {
      setJustAddedId((prev) => (prev === prodId ? null : prev));
    }, 850);
  };

  const openProductModal = (prod) => {
    const [size] = availableSizes(prod);
    if (!size) return;

    setSelectedProduct(prod);
    setSelectedSize(size);
    setSelectedSugar(productHasSugar(prod, liveProducts) ? '100%' : null);
    setProductQty(1);
    setProductNote('');
  };

  const addToCartFromModal = () => {
    if (!selectedProduct) return;
    const liveProd = liveProducts.find((p) => p.id === selectedProduct.id);
    const availableToAdd = getOrderableForProduct(liveProd, selectedSize);
    if (availableToAdd <= 0) {
      setSelectedProduct(null);
      return;
    }

    const hasSugar = productHasSugar(liveProd, liveProducts);
    const finalSugar = hasSugar ? (selectedSugar || '100%') : null;
    const cleanNote = productNote.replace(/<\/?[^>]+(>|$)/g, '').trim();
    const unitPrice = Number(selectedSize === 'M' ? liveProd.price_m : liveProd.price_l);
    const cartItemId = `${selectedProduct.id}-${selectedSize}-${finalSugar || 'none'}-${cleanNote}`;
    const existingIndex = cart.findIndex((item) => item.cartItemId === cartItemId);
    const limit = cartAdditionLimit(cart, cartItemId, availableToAdd);
    const qtyToAdd = normalizeQuantity(productQty, limit);
    if (qtyToAdd < 1) return;
    if (existingIndex > -1) {
      const updated = [...cart];
      updated[existingIndex] = { ...updated[existingIndex], qty: updated[existingIndex].qty + qtyToAdd };
      setCart(updated);
    } else {
      setCart([
        ...cart,
        {
          cartItemId,
          id: selectedProduct.id,
          name: selectedProduct.name,
          category: selectedProduct.category,
          item_type: selectedProduct.item_type || 'satuan',
          bundle_items: selectedProduct.bundle_items || [],
          gradient: selectedProduct.gradient,
          size: selectedSize,
          sugar: finalSugar,
          note: cleanNote,
          unit_price: unitPrice,
          qty: qtyToAdd,
        },
      ]);
    }
    triggerAddedFeedback(selectedProduct.id);
    setSelectedProduct(null);
  };

  const qtyLimits = useMemo(() => cartQuantityLimits(cart, products, ingredients), [cart, products, ingredients]);
  const insufficientStock = cart.some((item) => item.qty > qtyLimits.get(item.cartItemId));
  const checkoutDisabled = loading || !checkoutReady || insufficientStock;

  const { subtotal, appliedPromo, discount, taxPercent, servicePercent, tax, service, total } = calculateCheckout(
    cart, settings, promos.find((promo) => promo.code === selectedPromoCode)
  );
  const paymentReady = paymentMethod !== 'cash' || validCashPayment(cashReceived, total);

  const clearCart = () => {
    setCart([]);
    setSelectedPromoCode(null);
    setPromoError('');
    setPromoCodeInput('');
    setCashReceived('');
  };

  const setCartQty = (cartItemId, desired, delta = null) => {
    const target = cart.find((item) => item.cartItemId === cartItemId);
    if (!target) return;
    const next = delta === -1 && target.qty <= 1 ? 0
      : normalizeQuantity(delta === null ? desired : target.qty + delta, qtyLimits.get(cartItemId));
    const updated = cart.flatMap((item) => item.cartItemId !== cartItemId ? [item] : next > 0 ? [{ ...item, qty: next }] : []);
    if (!updated.length) {
      clearCart();
      return;
    }
    if (appliedPromo && !calculateCheckout(updated, settings, appliedPromo).appliedPromo) {
      setSelectedPromoCode(null);
      setPromoError('Promo dilepas karena subtotal di bawah minimum belanja.');
    }
    setCart(updated);
  };
  const updateCartQty = (cartItemId, delta) => setCartQty(cartItemId, null, delta);

  const handleApplyPromo = (directCode = null) => {
    setPromoError('');
    const code = (typeof directCode === 'string' ? directCode : promoCodeInput).trim().toUpperCase();
    if (!code) return;
    const promo = promos.find((p) => p.code.toUpperCase() === code && p.active);
    if (!promo) {
      setPromoError('Kode promo tidak ditemukan atau sedang nonaktif.');
      return;
    }
    if (subtotal < Number(promo.min_subtotal)) {
      setPromoError(`Min. belanja Rp ${Number(promo.min_subtotal).toLocaleString('id-ID')}`);
      return;
    }
    setSelectedPromoCode(promo.code);
    setPromoCodeInput('');
  };

  const handleProcessOrder = async () => {
    if (cart.length === 0 || isSubmitting || checkoutDisabled) return;
    setCheckoutError('');

    if (!paymentReady) {
      setCheckoutError('Periksa nominal uang tunai yang diterima.');
      return;
    }

    setIsSubmitting(true);
    try {
      const payload = {
        items: cart.map((c) => ({
          id: c.id,
          qty: c.qty,
          size: productHasSize(c) ? c.size : 'M',
          sugar: productHasSugar(c, liveProducts) ? c.sugar : null,
          note: c.note,
        })),
        promo_code: appliedPromo ? appliedPromo.code : null,
        payment_method: paymentMethod,
        expected_total: total,
        cash_received: paymentMethod === 'cash' ? Number(cashReceived) : total,
      };

      const { data } = await api.post('/orders', payload);

      if (data.success) {
        const finishedOrder = {
          code: data.order_code,
          cashier_name: user?.name || 'Kasir Versi Kopi',
          items: data.items || cart,
          subtotal: data.subtotal ?? subtotal,
          discount: data.discount ?? discount,
          tax: data.tax ?? tax,
          service: data.service ?? service,
          total: data.total ?? total,
          payment_method: paymentMethod,
          cash_received: data.cash_received ?? (paymentMethod === 'cash' ? Number(cashReceived) : total),
          change_amount: data.change_amount ?? (paymentMethod === 'cash' ? Number(cashReceived) - total : 0),
          created_at: data.created_at || new Date().toISOString(),
        };
        setSuccessOrder(finishedOrder);
        clearCart();
        setIsCheckoutOpen(false);
        reloadData();
      }
    } catch (err) {
      setCheckoutError(apiErrorMessage(err, 'Gagal memproses transaksi. Silakan coba lagi.'));
      if (err.response?.data?.errors?.expected_total) setCashReceived('');
      if (err.response?.status === 422) reloadData();
    } finally {
      setIsSubmitting(false);
    }
  };

  const activeReceipt = successOrder || selectedReceipt;
  useEffect(() => {
    if (!activeReceipt) return;
    document.body.classList.add('printing');
    return () => document.body.classList.remove('printing');
  }, [activeReceipt]);

  const activeReceiptItems = activeReceipt ? parseOrderItems(activeReceipt.items) : [];
  const selectedLiveProduct = selectedProduct
    ? liveProducts.find((p) => p.id === selectedProduct.id)
    : null;
  const selectedProductRecipe = selectedLiveProduct && selectedLiveProduct.item_type !== 'perporsi'
    ? recipes.find((r) => Number(r.product_id) === Number(selectedLiveProduct.id))
    : null;
  const getModalMaxAdd = (product, size) => {
    if (!product) return 0;
    const sugar = productHasSugar(product, liveProducts) ? (selectedSugar || '100%') : 'none';
    const note = productNote.replace(/<\/?[^>]+(>|$)/g, '').trim();
    const cartItemId = `${product.id}-${size}-${sugar}-${note}`;
    return cartAdditionLimit(cart, cartItemId, getOrderableForProduct(product, size));
  };
  const selectedProductMaxAdd = getModalMaxAdd(selectedLiveProduct, selectedSize);
  const selectedQuantity = normalizeQuantity(productQty, selectedProductMaxAdd);

  const selectedProductHasSugar = productHasSugar(selectedLiveProduct, liveProducts);
  const selectedProductHasSize = productHasSize(selectedLiveProduct);
  const totalCartItems = cart.reduce((a, b) => a + b.qty, 0);

  return (<>
    <div className="app">
      {/* scrim sidebar mobile */}
      <div
        className={`sidebar-scrim ${sidebarOpen ? 'show' : ''}`}
        onClick={() => setSidebarOpen(false)}
      />

      {/* sidebar kasir */}
      <aside id="cashier-sidebar" className={`sidebar ${sidebarOpen ? 'open' : ''}`}>
        <div className="sidebar-brand">
          <div className="logo-ring small">
            <img src={getStoreLogo(settings.logo_version)} alt="" />
          </div>
          <div className="sidebar-brand-text">
            <strong>{getStoreName(settings.store_name)}</strong>
            <small>Sistem kasir</small>
          </div>
          <button
            type="button"
            className="sidebar-close"
            aria-label="Tutup menu"
            onClick={() => setSidebarOpen(false)}
          >
            ×
          </button>
        </div>

        <nav className="nav">
          <button
            type="button"
            className={`nav-item ${activeTab === 'menu' ? 'active' : ''}`}
            onClick={() => {
              setActiveTab('menu');
              setSidebarOpen(false);
            }}
          >
            <span className="nav-icon">
              <IconCup size={18} />
            </span>
            <span>Menu kasir</span>
            {(lockedProducts.length > 0 || warningProducts.length > 0) && (
              <span className="nav-badge">{lockedProducts.length + warningProducts.length}</span>
            )}
          </button>
          <button
            type="button"
            className={`nav-item ${activeTab === 'history' ? 'active' : ''}`}
            onClick={() => {
              setActiveTab('history');
              setSidebarOpen(false);
            }}
          >
            <span className="nav-icon">
              <IconReceipt size={18} />
            </span>
            <span>Riwayat pesanan</span>
          </button>
          <button
            type="button"
            className={`nav-item ${activeTab === 'promos' ? 'active' : ''}`}
            onClick={() => {
              setActiveTab('promos');
              setSidebarOpen(false);
            }}
          >
            <span className="nav-icon">
              <IconTag size={18} />
            </span>
            <span>Promo toko</span>
            <span className="nav-badge">{promos.filter((p) => p.active).length}</span>
          </button>
          <button
            type="button"
            className={`nav-item ${activeTab === 'recipes' ? 'active' : ''}`}
            onClick={() => {
              setActiveTab('recipes');
              setSidebarOpen(false);
            }}
          >
            <span className="nav-icon">
              <IconBook size={18} />
            </span>
            <span>Panduan resep</span>
          </button>
        </nav>

        <div className="sidebar-foot">
          <button className="btn btn-ghost btn-block btn-sm" onClick={logout}>
            Keluar
          </button>
        </div>
      </aside>

      {/* konten utama */}
      <main className="app-main">
        <header className="topbar">
          <button
            type="button"
            className="hamburger"
            aria-label="Buka navigasi"
            aria-controls="cashier-sidebar"
            aria-expanded={sidebarOpen}
            onClick={() => setSidebarOpen(true)}
          >
            <span />
            <span />
            <span />
          </button>
          <div className="topbar-title">
            <h1>
              {activeTab === 'menu'
                ? 'Kasir dan pemesanan'
                : activeTab === 'history'
                ? 'Riwayat transaksi'
                : activeTab === 'promos'
                ? 'Promo toko'
                : 'Resep dan takaran'}
            </h1>
          </div>
        </header>

        <Notice notice={notice} onDismiss={setNotice} />

        <div className="view">
          {loadErrors.length > 0 && (
            <div className="login-error show" role="alert">
              Gagal memperbarui {loadErrors.join(', ')}.{' '}
              <button type="button" className="btn btn-secondary btn-sm" disabled={loading} onClick={reloadData}>
                Coba lagi
              </button>
            </div>
          )}
          {/* menu kasir dan keranjang */}
          {activeTab === 'menu' && (
            <div className="cashier-layout">
              <div className="pos-catalog-col">
                {/* info peringatan stok */}
                {(lockedProducts.length > 0 || warningProducts.length > 0 || alertIngredients.length > 0) && (
                  <div className="pos-alert-bar">
                    <div className="pos-alert-summary">
                      <span className="pos-alert-badge-icon">
                        <IconAlert size={16} />
                      </span>
                      <div className="pos-alert-text">
                        <strong>Stok gudang</strong>
                        {alertIngredients.length > 0 && (
                          <span className="pos-alert-chip warning">{alertIngredients.length} bahan menipis atau habis</span>
                        )}
                        {lockedProducts.length > 0 && (
                          <span className="pos-alert-chip locked">
                            <IconLock size={12} /> {lockedProducts.length} menu terkunci
                          </span>
                        )}
                        {warningProducts.length > 0 && (
                          <span className="pos-alert-chip warning">
                            {warningProducts.length} menu menipis (≤20%)
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        className="pos-alert-toggle"
                        onClick={() => setShowAlertDetails((v) => !v)}
                      >
                        {showAlertDetails ? 'Sembunyikan rincian' : 'Lihat rincian bahan'}
                      </button>
                    </div>

                    {showAlertDetails && (
                      <div className="pos-alert-drawer">
                        {alertIngredients.length > 0 && (
                          <div className="pos-alert-section">
                            <small>Bahan menipis atau habis</small>
                            <div className="pos-alert-pill-list">
                              {alertIngredients.map((ingredient) => (
                                <span key={ingredient.name} className={`pos-mini-alert ${ingredient.is_locked ? 'locked' : 'warning'}`}>
                                  <strong>{ingredient.name}</strong> ({ingredient.current_stock} {ingredient.unit} • {ingredient.stock_percent}%)
                                </span>
                              ))}
                            </div>
                          </div>
                        )}
                        {lockedProducts.length > 0 && (
                          <div className="pos-alert-section">
                            <small>Bahan tidak cukup untuk satu porsi</small>
                            <div className="pos-alert-pill-list">
                              {lockedProducts.map((p) => (
                                <span key={p.id} className="pos-mini-alert locked">
                                  <strong>{p.name}</strong> ({p.stock} porsi • {p.stock_percent}%)
                                  {p.limiting_reason ? ` — ${p.limiting_reason}` : ''}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}
                        {warningProducts.length > 0 && (
                          <div className="pos-alert-section">
                            <small>Stok tersisa 20% atau kurang</small>
                            <div className="pos-alert-pill-list">
                              {warningProducts.map((p) => (
                                <span key={p.id} className="pos-mini-alert warning">
                                  <strong>{p.name}</strong> ({getOrderableForProduct(p, menuOffer(p).size)} {p.item_type === 'perporsi' ? 'pcs' : 'porsi'} • {p.stock_percent}%)
                                  {p.limiting_reason ? ` — ${p.limiting_reason}` : ''}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* filter jenis menu dan pencarian */}
                <div className="pos-command-bar">
                  <div className="pos-command-top">
                    <div className="pos-segmented" role="tablist" aria-label="Jenis menu">
                      <button
                        type="button"
                        role="tab"
                        aria-selected={menuType === 'satuan'}
                        className={`pos-seg-btn ${menuType === 'satuan' ? 'active' : ''}`}
                        onClick={() => setMenuType('satuan')}
                      >
                        <IconCup size={16} />
                        <span>Menu satuan</span>
                        <em className="pos-seg-count">{satuanProducts.length}</em>
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={menuType === 'paketan'}
                        className={`pos-seg-btn ${menuType === 'paketan' ? 'active' : ''}`}
                        onClick={() => setMenuType('paketan')}
                      >
                        <IconLayers size={16} />
                        <span>Menu paketan</span>
                        <em className="pos-seg-count">{paketanProducts.length}</em>
                      </button>
                    </div>

                    <div className="pos-search-wrap">
                      <IconSearch size={16} />
                      <input
                        type="text"
                        placeholder={
                          menuType === 'paketan'
                            ? 'Cari paket atau isinya'
                            : 'Cari kopi, matcha, pastry, atau bahan'
                        }
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                      />
                      {search && (
                        <button type="button" className="search-clear" aria-label="Hapus pencarian" onClick={() => setSearch('')}>
                          ×
                        </button>
                      )}
                    </div>
                  </div>

                  {menuType === 'satuan' && (
                    <div className="pos-cat-strip">
                      {categories.map((cat) => (
                        <button
                          key={cat}
                          type="button"
                          className={`pos-cat-pill ${category === cat ? 'active' : ''}`}
                          onClick={() => setCategory(cat)}
                        >
                          {cat === 'Semua' ? 'Semua kategori' : cat}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* daftar kartu menu */}
                {loading ? (
                  <div className="loading-state">
                    <div className="spinner"></div>
                    <p>Memuat katalog menu</p>
                  </div>
                ) : filteredProducts.length === 0 ? (
                  <div className="card card-pad">
                    <div className="empty">
                      <strong>Menu tidak ditemukan</strong>
                      <p>
                        Tidak ada {menuType === 'paketan' ? 'menu paketan' : 'menu satuan'} yang cocok dengan kata
                        kunci "{search}".
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="pos-menu-grid">
                    {filteredProducts.map((p) => {
                      const [g1, g2] = p.gradient ? p.gradient.split(',') : ['#D8B493', '#A67C58'];
                      const qtyInCart = cart
                        .filter((item) => item.id === p.id)
                        .reduce((sum, item) => sum + item.qty, 0);
                      const isAdded = justAddedId === p.id;
                      const offer = menuOffer(p);
                      const stockPct = Number(p.stock_percent ?? 100);
                      const remainingOrderable = Math.max(...applicableSizes(p).map((size) => getOrderableForProduct(p, size)));
                      const isLockedProduct = remainingOrderable < 1;
                      const isWarningProduct =
                        !isLockedProduct && p.is_warning;
                      const isButtonLocked = isLockedProduct;

                      return (
                        <article
                          key={p.id}
                          className={`pos-card ${isLockedProduct ? 'is-locked' : ''} ${
                            isWarningProduct ? 'is-warning' : ''
                          } ${qtyInCart > 0 ? 'in-cart' : ''}`}
                          onClick={() => {
                            if (!isButtonLocked) openProductModal(p);
                          }}
                        >
                          {/* header kartu */}
                          <div
                            className="pos-card-stage"
                            style={{ background: `linear-gradient(135deg, ${g1}, ${g2})` }}
                          >
                            <div className="pos-stage-top">
                              <span className="pos-stage-cat">
                                {p.item_type === 'paketan' ? 'Bundling' : p.category}
                              </span>
                              <span
                                className={`pos-stage-stock ${
                                  isLockedProduct ? 'locked' : isWarningProduct ? 'warning' : 'safe'
                                }`}
                              >
                                <i className="pos-stock-ind" />
                                {isLockedProduct
                                  ? `Terkunci • 0 ${p.item_type === 'perporsi' ? 'pcs' : 'porsi'} (${stockPct}%)`
                                  : `${remainingOrderable} ${p.item_type === 'perporsi' ? 'pcs' : 'porsi'} • ${stockPct}%`}
                              </span>
                            </div>

                            <div className="pos-stage-photo-wrap">
                              <img
                                src={getProductImage(p)}
                                alt={p.name}
                                className="pos-stage-photo"
                                loading="lazy"
                              />
                            </div>

                            {qtyInCart > 0 && (
                              <span className="pos-stage-cart-pill">{qtyInCart}× di pesanan</span>
                            )}
                          </div>

                          {/* isi kartu menu */}
                          <div className="pos-card-body">
                            <h3 className="pos-card-title">{p.name}</h3>
                            <p className="pos-card-desc">{p.description}</p>

                            {/* info paket atau resep */}
                            {p.item_type === 'paketan' &&
                            Array.isArray(p.bundle_items) &&
                            p.bundle_items.length > 0 ? (
                              <div className="pos-bundle-box">
                                {p.bundle_items.map((bi, idx) => (
                                  <span key={idx} className="pos-bundle-tag">
                                    <strong>{bi.qty}×</strong> {bi.name}
                                  </span>
                                ))}
                              </div>
                            ) : (
                              Array.isArray(p.recipe_summary) &&
                              p.recipe_summary.length > 0 && (
                                <div className="pos-recipe-line">
                                  {p.recipe_summary.slice(0, 3).map((ing, idx) => (
                                    <span key={idx}>
                                      {ingredientAmount(ing, offer.size)}
                                      {ing.unit} {ing.name.replace(' Pasteurisasi', '').replace(' Organik', '')}
                                    </span>
                                  ))}
                                </div>
                              )
                            )}

                            {/* bar stok bahan */}
                            <div className="pos-meter-wrap">
                              <div className="pos-meter-labels">
                                <span>
                                  {p.item_type === 'perporsi' ? 'Stok per pcs' : p.limiting_reason
                                    ? `Bahan: ${p.limiting_reason}`
                                    : 'Stok bahan baku'}
                                </span>
                                <strong>{stockPct}%</strong>
                              </div>
                              <div className="pos-meter-track">
                                <div
                                  className={`pos-meter-fill ${
                                    isLockedProduct ? 'locked' : isWarningProduct ? 'warning' : 'safe'
                                  }`}
                                  style={{ width: `${Math.min(100, Math.max(4, stockPct))}%` }}
                                />
                              </div>
                            </div>

                            {/* harga dan tombol tambah */}
                            <div className="pos-card-foot">
                              <div className="pos-price-block">
                                <small>
                                  {p.item_type === 'paketan'
                                    ? 'Harga paket'
                                    : !productHasSize(p)
                                    ? 'Harga per Pcs'
                                    : offer.size === 'L' ? 'Large (L)' : 'Regular (M)'}
                                </small>
                                <strong>Rp {offer.price.toLocaleString('id-ID')}</strong>
                              </div>

                              <button
                                type="button"
                                className={`add-btn ${isAdded ? 'is-added' : ''} ${
                                  isButtonLocked ? 'is-locked-btn' : ''
                                }`}
                                disabled={isButtonLocked}
                                title={
                                  isLockedProduct
                                    ? p.item_type === 'perporsi' ? 'Stok pcs habis' : 'Stok tidak cukup untuk 1 porsi pada ukuran yang tersedia'
                                    : `Tambah ${p.name}`
                                }
                                aria-label={`Tambah ${p.name}`}
                              >
                                {isButtonLocked ? (
                                  <IconLock size={15} />
                                ) : isAdded ? (
                                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor">
                                    <polyline points="20 6 9 17 4 12" />
                                  </svg>
                                ) : (
                                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor">
                                    <line x1="12" y1="5" x2="12" y2="19" />
                                    <line x1="5" y1="12" x2="19" y2="12" />
                                  </svg>
                                )}
                              </button>
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* scrim keranjang tablet/hp */}
              <div
                className={`cart-scrim ${cartOpen ? 'open' : ''}`}
                onClick={() => setCartOpen(false)}
              />

              {/* keranjang pesanan */}
              <aside id="cashier-cart" className={`cart-panel ${cartOpen ? 'open' : ''}`}>
                <div className="cart-head">
                  <h3>Ringkasan pesanan</h3>
                  <span className="cart-count">{totalCartItems} item</span>
                  {cart.length > 0 && (
                    <button
                      type="button"
                      className="cart-clear"
                      onClick={clearCart}
                    >
                      Bersihkan
                    </button>
                  )}
                  <button
                    type="button"
                    className="cart-close-mobile"
                    aria-label="Tutup keranjang"
                    onClick={() => setCartOpen(false)}
                  >
                    ×
                  </button>
                </div>

                <div className="cart-items">
                  {cart.length === 0 ? (
                    <div className="cart-empty">
                      <span className="empty-icon">
                        <IconBag size={28} />
                      </span>
                      <strong>Belum ada pesanan</strong>
                      <p>Pilih menu atau paket untuk mulai mencatat pesanan.</p>
                    </div>
                  ) : (
                    cart.map((item) => {
                      const maxQty = qtyLimits.get(item.cartItemId);
                      const canIncrement = item.qty < maxQty;

                      return (
                        <div key={item.cartItemId} className="cart-item">
                          <div className="ci-image">
                            <ProductIllustration
                              category={item.item_type === 'paketan' ? 'Paketan' : item.category}
                              size={18}
                            />
                          </div>
                          <div className="ci-info">
                            <div className="ci-name">
                              {item.name}
                              {item.item_type === 'paketan' && <span className="ci-type-badge">Paket</span>}
                            </div>
                            <div className="ci-meta">
                              {[
                                productHasSize(item) ? `Ukuran ${item.size}` : null,
                                item.sugar ? `Gula ${item.sugar}` : null,
                                item.note || null,
                              ]
                                .filter(Boolean)
                                .join(' • ') || (item.item_type === 'paketan' ? 'Paket' : 'Per pcs')}
                            </div>
                            {item.qty > maxQty && (
                              <small style={{ color: 'var(--red)' }}>
                                {maxQty ? `Stok tersisa ${maxQty}. Kurangi jumlah.` : 'Menu tidak tersedia. Hapus dengan tombol minus.'}
                              </small>
                            )}
                            <div className="ci-bottom">
                              <span className="ci-price">
                                Rp {(item.unit_price * item.qty).toLocaleString('id-ID')}
                              </span>
                              <div className="qty-control" style={{ marginLeft: 'auto' }}>
                                <button
                                  type="button"
                                  className="qty-btn"
                                  aria-label={`Kurangi jumlah ${item.name} ${item.size}`}
                                  onClick={() => updateCartQty(item.cartItemId, -1)}
                                >
                                  −
                                </button>
                                <QuantityInput
                                  key={`${item.qty}-${maxQty}`}
                                  value={item.qty}
                                  max={maxQty}
                                  label={`Jumlah ${item.name} ${item.size}`}
                                  onCommit={(qty) => setCartQty(item.cartItemId, qty)}
                                />
                                <button
                                  type="button"
                                  className="qty-btn"
                                  aria-label={`Tambah jumlah ${item.name} ${item.size}`}
                                  disabled={!canIncrement}
                                  title={!canIncrement ? 'Mencapai stok tersedia atau batas 500 item' : 'Tambah jumlah'}
                                  onClick={() => updateCartQty(item.cartItemId, 1)}
                                >
                                  +
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                {cart.length > 0 && (
                  <div className="cart-summary">
                    <div className="promo-box">
                      {appliedPromo ? (
                        <div className="promo-applied">
                          <span>
                            Promo <strong>{appliedPromo.code}</strong> (-Rp {discount.toLocaleString('id-ID')})
                          </span>
                          <button type="button" onClick={() => setSelectedPromoCode(null)}>
                            Hapus
                          </button>
                        </div>
                      ) : (
                        <>
                          <div className="promo-row">
                            <input
                              type="text"
                              placeholder="Kode promo"
                              value={promoCodeInput}
                              onChange={(e) => {
                                setPromoCodeInput(e.target.value);
                                setPromoError('');
                              }}
                            />
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => handleApplyPromo()}
                            >
                              Terapkan
                            </button>
                          </div>
                          {promoError && (
                            <div className="promo-hint" style={{ color: 'var(--red)' }}>
                              {promoError}
                            </div>
                          )}
                        </>
                      )}
                    </div>

                    <div className="summary-row">
                      <span>Subtotal</span>
                      <span>Rp {subtotal.toLocaleString('id-ID')}</span>
                    </div>
                    {discount > 0 && (
                      <div className="summary-row discount">
                        <span>Potongan promo</span>
                        <span>-Rp {discount.toLocaleString('id-ID')}</span>
                      </div>
                    )}
                    {tax > 0 && (
                      <div className="summary-row">
                        <span>Pajak ({taxPercent}%)</span>
                        <span>Rp {tax.toLocaleString('id-ID')}</span>
                      </div>
                    )}
                    {service > 0 && (
                      <div className="summary-row">
                        <span>Layanan ({servicePercent}%)</span>
                        <span>Rp {service.toLocaleString('id-ID')}</span>
                      </div>
                    )}
                    <div className="summary-row total">
                      <span>Total tagihan</span>
                      <span>Rp {total.toLocaleString('id-ID')}</span>
                    </div>

                    <button
                      type="button"
                      className="checkout-btn"
                      disabled={checkoutDisabled}
                      onClick={() => {
                        setCheckoutError('');
                        setCartOpen(false);
                        setIsCheckoutOpen(true);
                      }}
                    >
                      <span>Lanjut pembayaran</span>
                      <span className="btn-cart-total">Rp {total.toLocaleString('id-ID')}</span>
                    </button>
                  </div>
                )}
              </aside>

              {/* tombol keranjang mengambang untuk ipad/hp */}
              <button
                type="button"
                className="floating-cart"
                aria-controls="cashier-cart"
                aria-expanded={cartOpen}
                onClick={() => setCartOpen(true)}
              >
                <IconBag size={17} />
                <span>Pesanan</span>
                <span className="fc-badge">{totalCartItems}</span>
                {total > 0 && (
                  <span className="fc-total">Rp {total.toLocaleString('id-ID')}</span>
                )}
              </button>
            </div>
          )}

          {/* riwayat transaksi */}
          {activeTab === 'history' && (
            <div>
              <div className="section-head">
                <div>

                  <p>Cari pesanan berdasarkan nomor struk, nama menu yang dipesan, atau metode pembayaran.</p>
                </div>
              </div>

              <div className="filter-bar">
                <div className="search-box">
                  <IconSearch size={16} />
                  <input
                    type="text"
                    placeholder="Cari nomor pesanan, menu, atau kasir"
                    value={historySearch}
                    onChange={(e) => setHistorySearch(e.target.value)}
                  />
                  {historySearch && (
                    <button type="button" className="search-clear" aria-label="Hapus pencarian" onClick={() => setHistorySearch('')}>
                      ×
                    </button>
                  )}
                </div>
                <div className="chips">
                  {[
                    { id: 'all', label: 'Semua metode' },
                    { id: 'cash', label: 'Tunai' },
                    { id: 'qris', label: 'QRIS' },
                  ].map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      className={`chip ${historyMethod === m.id ? 'active' : ''}`}
                      onClick={() => setHistoryMethod(m.id)}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
                <div className="filter-summary">
                  Menampilkan <strong>{filteredOrders.length}</strong> dari {orders.length} transaksi
                </div>
              </div>

              {filteredOrders.length === 0 ? (
                <div className="card card-pad">
                  <div className="empty">
                    <div className="empty-icon">
                      <IconReceipt size={30} />
                    </div>
                    <strong>Transaksi tidak ditemukan</strong>
                    <p>Tidak ada riwayat pesanan yang sesuai dengan pencarian Anda.</p>
                  </div>
                </div>
              ) : (
                <div className="order-list">
                  {filteredOrders.map((o) => {
                    const orderItems = parseOrderItems(o.items);
                    return (
                      <div key={o.id} className="order-card">
                        <div className="order-card-head">
                          <span className="order-code">{o.code}</span>
                          <span className="order-time">{formatStoreTime(o.created_at)} WIB</span>
                          {o.status === 'void' && <span className="stock-status-tag locked">Dibatalkan</span>}
                          <span className={`method-chip ${o.payment_method === 'cash' ? 'method-cash' : 'method-qris'}`}>
                            {paymentLabel(o.payment_method)}
                          </span>
                          <div className="order-total">
                            Rp {Number(o.total).toLocaleString('id-ID')}
                          </div>
                        </div>
                        {orderItems.length > 0 && (
                          <div className="order-card-body">
                            <div className="order-items-preview">
                              {orderItems.map((it, idx) => (
                                <span key={idx} className="order-item-pill">
                                  {it.name} <span>×{it.qty}</span>
                                </span>
                              ))}
                            </div>
                          </div>
                        )}
                        <div className="order-card-foot">
                          <span className="order-cashier">Kasir: {o.cashier_name}</span>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            style={{ marginLeft: 'auto' }}
                            onClick={() => setSelectedReceipt(o)}
                          >
                            <IconPrinter size={15} />
                            <span>Lihat struk</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          <PromoPanel
            visible={activeTab === 'promos'}
            promos={promos}
            onNotice={showNotice}
            onReload={reloadData}
            onApply={cart.length ? (code) => {
              handleApplyPromo(code);
              setActiveTab('menu');
            } : undefined}
          />

          {/* panduan resep */}
          {activeTab === 'recipes' && (
            <div>
              <div className="section-head">
              </div>

              <div className="filter-bar">
                <div className="search-box">
                  <IconSearch size={16} />
                  <input
                    type="text"
                    placeholder="Cari nama menu atau bahan"
                    value={recipeSearch}
                    onChange={(e) => setRecipeSearch(e.target.value)}
                  />
                  {recipeSearch && (
                    <button type="button" className="search-clear" aria-label="Hapus pencarian" onClick={() => setRecipeSearch('')}>
                      ×
                    </button>
                  )}
                </div>
                <div className="chips">
                  {categories.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      className={`chip ${recipeCategory === cat ? 'active' : ''}`}
                      onClick={() => setRecipeCategory(cat)}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>

              {filteredRecipeProducts.length === 0 ? (
                <div className="card card-pad">
                  <div className="empty">
                    <strong>Resep tidak ditemukan</strong>
                    <p>Tidak ada panduan resep yang cocok dengan pencarian Anda.</p>
                  </div>
                </div>
              ) : (
                <div className="recipe-grid">
                  {filteredRecipeProducts.map((prod) => {
                    const recipe = recipes.find((r) => Number(r.product_id) === Number(prod.id));
                    if (!recipe) return null;
                    return (
                      <div key={prod.id} className="card recipe-card">
                        <div className="recipe-card-head">
                          <div
                            className="thumb thumb-photo"
                            style={{
                              background: `linear-gradient(135deg, ${prod.gradient || '#D8B493,#A67C58'})`,
                            }}
                          >
                            <img src={getProductImage(prod)} alt={prod.name} className="thumb-img" loading="lazy" />
                          </div>
                          <div className="recipe-head-info">
                            <span className="product-cat">{prod.category}</span>
                            <h3>{prod.name}</h3>
                          </div>
                          <span className="recipe-time-pill">{recipe.prep_time}</span>
                        </div>
                        <div className="recipe-card-body">
                          <div className="recipe-ing-table-wrap" tabIndex={0} role="region" aria-label={`Takaran bahan ${prod.name}`}>
                            <table className="recipe-ing-table">
                              <thead>
                                <tr>
                                  <th scope="col">Bahan baku</th>
                                  <th scope="col">Regular (M)</th>
                                  <th scope="col">Large (L)</th>
                                </tr>
                              </thead>
                              <tbody>
                                {recipe.ingredients.map((ing, i) => (
                                  <tr key={i}>
                                    <td>{ing.name}</td>
                                    <td>
                                      <strong>{ing.amount_m}</strong> {ing.unit}
                                    </td>
                                    <td>
                                      <strong>{ingredientAmount(ing, 'L')}</strong> {ing.unit}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                          {recipe.steps && (
                            <div className="recipe-steps-box">
                              <span className="recipe-box-label">Langkah penyajian</span>
                              <p>{recipe.steps}</p>
                            </div>
                          )}
                          {recipe.barista_note && (
                            <div className="recipe-note-box">
                              <strong>Catatan barista:</strong> {recipe.barista_note}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </main>

      {/* modal varian menu */}
      {selectedLiveProduct && (
        <div className="modal-backdrop" onClick={() => setSelectedProduct(null)}>
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <div>
                <h3>Detail pesanan {selectedLiveProduct.item_type === 'paketan' ? 'Paketan' : 'Menu'}</h3>
                <p>
                  {selectedProductHasSize
                    ? 'Sesuaikan ukuran, tingkat kemanisan, dan catatan khusus'
                    : selectedProductHasSugar
                    ? 'Sesuaikan tingkat kemanisan, jumlah, dan catatan khusus'
                    : selectedLiveProduct.item_type === 'perporsi'
                    ? 'Sesuaikan jumlah pcs dan catatan khusus pesanan'
                    : 'Sesuaikan porsi dan catatan khusus pesanan'}
                </p>
              </div>
              <button type="button" className="modal-close" aria-label="Tutup" onClick={() => setSelectedProduct(null)}>
                ×
              </button>
            </div>
            <div className="modal-body">
              <div className="pm-hero">
                <div
                  className="pm-visual pm-visual-photo"
                  style={{
                    background: `linear-gradient(135deg, ${
                      selectedLiveProduct.gradient ? selectedLiveProduct.gradient.split(',')[0] : '#D8B493'
                    }, ${selectedLiveProduct.gradient ? selectedLiveProduct.gradient.split(',')[1] : '#A67C58'})`,
                  }}
                >
                  <img
                    src={getProductImage(selectedLiveProduct)}
                    alt={selectedLiveProduct.name}
                    className="pm-photo-img"
                  />
                </div>
                <div>
                  <h4 className="pm-title">{selectedLiveProduct.name}</h4>
                  <p className="pm-desc">{selectedLiveProduct.description}</p>
                  <div className="pm-stock-info">
                    {selectedProductHasSize
                      ? `Stok ukuran ${selectedSize}`
                      : selectedLiveProduct.item_type === 'perporsi'
                      ? 'Stok tersedia'
                      : 'Stok porsi'}:{' '}
                    <strong>
                      {getOrderableForProduct(selectedLiveProduct, selectedSize)}{' '}
                      {selectedLiveProduct.item_type === 'perporsi' ? 'pcs' : 'porsi'} ({selectedLiveProduct.stock_percent ?? 100}%)
                    </strong> • Dapat dipesan maks.{' '}
                    <strong>
                      {selectedProductMaxAdd} {selectedLiveProduct.item_type === 'perporsi' ? 'pcs' : 'porsi'}
                    </strong> lagi
                  </div>
                </div>
              </div>

              {selectedLiveProduct.item_type === 'paketan' &&
                Array.isArray(selectedLiveProduct.bundle_items) &&
                selectedLiveProduct.bundle_items.length > 0 && (
                  <div className="option-group">
                    <div className="option-label">Komponen isi paketan</div>
                    <div className="order-items-preview">
                      {selectedLiveProduct.bundle_items.map((bi, idx) => (
                        <span key={idx} className="order-item-pill">
                          <strong>{bi.qty}×</strong> {bi.name}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

              {selectedProductHasSize ? (
                <div className="option-group">
                  <div className="option-label">Ukuran cup</div>
                  <div className="size-grid">
                    <button
                      type="button"
                      className={`size-option ${selectedSize === 'M' ? 'active' : ''}`}
                      disabled={getOrderableForProduct(selectedLiveProduct, 'M') < 1}
                      onClick={() => {
                        setSelectedSize('M');
                        setProductQty(normalizeQuantity(productQty, getModalMaxAdd(selectedLiveProduct, 'M')));
                      }}
                    >
                      <span className="size-letter">M</span>
                      <span className="size-text">
                        <strong>Regular (M)</strong>
                        <small>Rp {Number(selectedLiveProduct.price_m).toLocaleString('id-ID')}</small>
                      </span>
                    </button>
                    <button
                      type="button"
                      className={`size-option ${selectedSize === 'L' ? 'active' : ''}`}
                      disabled={getOrderableForProduct(selectedLiveProduct, 'L') < 1}
                      onClick={() => {
                        setSelectedSize('L');
                        setProductQty(normalizeQuantity(productQty, getModalMaxAdd(selectedLiveProduct, 'L')));
                      }}
                    >
                      <span className="size-letter">L</span>
                      <span className="size-text">
                        <strong>Large (L)</strong>
                        <small>Rp {Number(selectedLiveProduct.price_l).toLocaleString('id-ID')}</small>
                      </span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="option-group">
                  <div className="option-label">
                    {selectedLiveProduct.item_type === 'paketan' ? 'Harga paket' : 'Harga per Pcs'}
                  </div>
                  <div className="pm-price" style={{ marginTop: 0 }}>
                    Rp {Number(selectedLiveProduct.price_m).toLocaleString('id-ID')}
                  </div>
                </div>
              )}

              {selectedProductRecipe && (
                <div className="option-group">
                  <div className="option-label">
                    Pemakaian bahan baku gudang (
                    {selectedProductHasSize ? (selectedSize === 'M' ? 'Regular M' : 'Large L') : 'Standar'} × {selectedQuantity})
                  </div>
                  <div className="order-items-preview">
                    {selectedProductRecipe.ingredients.map((ing, i) => (
                      <span key={i} className="order-item-pill">
                        {ing.name}:{' '}
                        <strong>
                          {ingredientAmount(ing, selectedSize, selectedQuantity)}{' '}
                          {ing.unit}
                        </strong>
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {selectedProductHasSugar && (
                <div className="option-group">
                  <div className="option-label">Takaran gula</div>
                  <div className="sugar-grid">
                    {SUGAR_LEVELS.map((sug) => (
                      <button
                        key={sug.value}
                        type="button"
                        className={`sugar-option ${selectedSugar === sug.value ? 'active' : ''}`}
                        onClick={() => setSelectedSugar(sug.value)}
                      >
                        <span className="sugar-value">{sug.value}</span>
                        <span className="sugar-name">{sug.name}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="qty-and-note">
                <div>
                  <div className="option-label">Jumlah</div>
                  <div className="qty-large">
                    <button
                      type="button"
                      aria-label="Kurangi jumlah pesanan"
                      disabled={selectedQuantity <= 1}
                      onClick={() => setProductQty(normalizeQuantity(selectedQuantity - 1, selectedProductMaxAdd))}
                    >
                      −
                    </button>
                    <QuantityInput
                      key={`${selectedSize}-${selectedQuantity}-${selectedProductMaxAdd}`}
                      value={selectedQuantity}
                      max={selectedProductMaxAdd}
                      label="Jumlah pesanan"
                      onCommit={setProductQty}
                    />
                    <button
                      type="button"
                      aria-label="Tambah jumlah pesanan"
                      disabled={selectedQuantity >= selectedProductMaxAdd}
                      onClick={() => setProductQty(normalizeQuantity(selectedQuantity + 1, selectedProductMaxAdd))}
                    >
                      +
                    </button>
                  </div>
                </div>
                <div className="note-field">
                  <div className="option-label">Catatan pesanan</div>
                  <input
                    type="text"
                    maxLength={120}
                    placeholder={
                      selectedProductHasSugar
                        ? 'Contoh: Less ice, pisah es'
                        : 'Contoh: Saus pedas, tanpa bawang'
                    }
                    value={productNote}
                    onChange={(e) => setProductNote(e.target.value)}
                  />
                </div>
              </div>
            </div>
            <div className="modal-actions">
              <button type="button" className="btn btn-secondary" onClick={() => setSelectedProduct(null)}>
                Batal
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={selectedProductMaxAdd <= 0}
                onClick={addToCartFromModal}
              >
                Tambah ke pesanan
              </button>
            </div>
          </div>
        </div>
      )}

      {/* modal pembayaran */}
      {isCheckoutOpen && (
        <div className="modal-backdrop" onClick={() => !isSubmitting && setIsCheckoutOpen(false)}>
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <div>
                <h3>Pembayaran</h3>
                <p>Total tagihan Rp {total.toLocaleString('id-ID')}</p>
              </div>
              <button type="button" className="modal-close" aria-label="Tutup" disabled={isSubmitting} onClick={() => setIsCheckoutOpen(false)}>
                ×
              </button>
            </div>
            <div className="modal-body">
              {checkoutError && (
                <div className="login-error show" style={{ marginBottom: '16px' }}>
                  {checkoutError}
                </div>
              )}

              <div className="pay-methods">
                <button
                  type="button"
                  className={`pay-method ${paymentMethod === 'cash' ? 'active' : ''}`}
                  disabled={isSubmitting}
                  onClick={() => setPaymentMethod('cash')}
                >
                  <span className="pay-icon">
                    <IconWallet size={18} />
                  </span>
                  <div>
                    <span className="pay-name">Tunai</span>
                    <span className="pay-desc">Pembayaran uang tunai di kasir</span>
                  </div>
                </button>
                <button
                  type="button"
                  className={`pay-method ${paymentMethod === 'qris' ? 'active' : ''}`}
                  disabled={isSubmitting}
                  onClick={() => setPaymentMethod('qris')}
                >
                  <span className="pay-icon">
                    <IconQr size={18} />
                  </span>
                  <div>
                    <span className="pay-name">QRIS</span>
                    <span className="pay-desc">Scan kode QR dompet digital / m-banking</span>
                  </div>
                </button>
              </div>

              {paymentMethod === 'cash' ? (
                <div className="cash-section">
                  <div className="option-label">Nominal uang diterima (Rp)</div>
                  <input
                    type="number"
                    min="0"
                    max="100000000"
                    step="1"
                    disabled={isSubmitting}
                    className="input"
                    placeholder="Masukkan nominal uang pelanggan"
                    value={cashReceived}
                    onChange={(e) => setCashReceived(e.target.value)}
                  />
                  <div className="quick-cash">
                    {[total, ...[50000, 100000].filter((amt) => amt > total)].map((amt) => (
                      <button key={amt} type="button" disabled={isSubmitting} onClick={() => setCashReceived(String(amt))}>
                        {amt === total ? 'Uang pas' : `Rp ${amt.toLocaleString('id-ID')}`}
                      </button>
                    ))}
                  </div>

                  {cashReceived && !paymentReady && (
                    <div className="change-box warn">
                      <strong>{Number(cashReceived) < total
                        ? 'Uang tunai belum mencukupi.'
                        : 'Masukkan rupiah bulat hingga Rp 100.000.000.'}</strong>
                    </div>
                  )}
                  {paymentReady && (
                    <div className="change-box">
                      <span>Uang kembalian</span>
                      <strong>Rp {(Number(cashReceived) - total).toLocaleString('id-ID')}</strong>
                    </div>
                  )}
                </div>
              ) : (
                <div className="qris-box">
                  <span className="qris-label">{settings.qris_merchant || getStoreName(settings.store_name)}</span>
                  <div className="qris-amount">Rp {total.toLocaleString('id-ID')}</div>
                  <strong>Gunakan QRIS resmi toko.</strong>
                  <span>Pastikan dana sudah masuk di aplikasi merchant sebelum mengonfirmasi pembayaran.</span>
                </div>
              )}
            </div>
            <div className="modal-actions">
              <button type="button" className="btn btn-secondary" disabled={isSubmitting} onClick={() => setIsCheckoutOpen(false)}>
                Batal
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={isSubmitting || checkoutDisabled || !paymentReady}
                onClick={handleProcessOrder}
              >
                {isSubmitting ? 'Memproses' : 'Konfirmasi pembayaran'}
              </button>
            </div>
          </div>
        </div>
      )}

    </div>

    {/* modal struk */}
    {activeReceipt && (
        <div className="modal-backdrop">
          <div className="modal-sheet modal-sm">
            <div className="modal-head no-print">
              <div>
                <h3>Struk transaksi</h3>
                <p>{activeReceipt.status === 'void' ? 'Transaksi dibatalkan' : 'Bukti pembayaran'}</p>
              </div>
              <button
                type="button"
                className="modal-close" aria-label="Tutup struk"
                onClick={() => {
                  setSuccessOrder(null);
                  setSelectedReceipt(null);
                }}
              >
                ×
              </button>
            </div>
            <div className="modal-body">
              <div className="receipt">
                <div className="receipt-center">
                  <img src={settings.logo_version ? getStoreLogo(settings.logo_version) : receiptLogo} alt="" className="receipt-logo" />
                  <h4>{getStoreName(settings.store_name)}</h4>
                  <div className="rc-sub">{settings.tagline}</div>
                  <div className="rc-sub">{settings.address}</div>
                  {settings.phone && <div className="rc-sub">Telp: {settings.phone}</div>}
                  {activeReceipt.status === 'void' && <strong>Transaksi dibatalkan</strong>}
                </div>
                <div className="dashed"></div>
                <div className="receipt-row">
                  <span>No. Pesanan</span>
                  <span className="r">{activeReceipt.code}</span>
                </div>
                <div className="receipt-row">
                  <span>Waktu</span>
                  <span className="r">{activeReceipt.created_at ? formatStoreTime(activeReceipt.created_at) + ' WIB' : '-'}</span>
                </div>
                <div className="receipt-row">
                  <span>Kasir</span>
                  <span className="r">{activeReceipt.cashier_name || user?.name || 'Kasir'}</span>
                </div>
                <div className="receipt-row">
                  <span>Metode</span>
                  <span className="r">{paymentLabel(activeReceipt.payment_method)}</span>
                </div>

                {activeReceiptItems.length > 0 && (
                  <>
                    <div className="dashed"></div>
                    {activeReceiptItems.map((it, idx) => (
                      <div key={idx} className="receipt-item">
                        <div className="receipt-row">
                          <span className="receipt-item-name">
                            {it.name}
                            {productHasSize(it) ? ` (${it.size || 'M'})` : ''} ×{it.qty}
                          </span>
                          <span className="r">
                            Rp {(Number(it.unit_price || 0) * Number(it.qty || 1)).toLocaleString('id-ID')}
                          </span>
                        </div>
                        {(it.sugar || it.note) && (
                          <div className="receipt-item-meta">
                            {[it.sugar ? `Gula ${it.sugar}` : null, it.note || null].filter(Boolean).join(' • ')}
                          </div>
                        )}
                      </div>
                    ))}
                  </>
                )}

                <div className="dashed"></div>
                {receiptCharges(activeReceipt).map(([label, amount]) => (
                  <div className="receipt-row" key={label}>
                    <span>{label}</span>
                    <span className="r">{amount < 0 ? '-' : ''}Rp {Math.abs(amount).toLocaleString('id-ID')}</span>
                  </div>
                ))}
                <div className="receipt-row receipt-total">
                  <span>Total</span>
                  <span className="r">Rp {Number(activeReceipt.total).toLocaleString('id-ID')}</span>
                </div>
                {activeReceipt.payment_method === 'cash' && Number(activeReceipt.cash_received) > 0 && (
                  <>
                    <div className="receipt-row">
                      <span>Tunai</span>
                      <span className="r">Rp {Number(activeReceipt.cash_received).toLocaleString('id-ID')}</span>
                    </div>
                    <div className="receipt-row">
                      <span>Kembali</span>
                      <span className="r">Rp {Number(activeReceipt.change_amount || 0).toLocaleString('id-ID')}</span>
                    </div>
                  </>
                )}
                <div className="dashed"></div>
                <div className="receipt-foot">
                  {settings.receipt_footer || 'Terima kasih telah berkunjung'}
                </div>
              </div>
            </div>
            <div className="modal-actions no-print">
              <button type="button" className="btn btn-primary" onClick={() => window.print()}>
                <IconPrinter size={16} />
                <span>Cetak struk</span>
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setSuccessOrder(null);
                  setSelectedReceipt(null);
                }}
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
    )}
  </>);
}
