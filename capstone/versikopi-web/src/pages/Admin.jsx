import { useCallback, useState, useEffect, useRef } from 'react';
import Notice from '../components/Notice.jsx';
import PromoPanel from '../components/PromoPanel.jsx';
import { useAuth } from '../context/useAuth';
import api from '../lib/api';
import { watchDrawer } from '../lib/drawers.js';
import { formatStoreTime, orderPeriod, storeDate } from '../lib/storeTime.js';
import { paymentLabel } from '../lib/orders.js';
import { loadPosData } from '../lib/posData.js';
import { productStockUpdate, recipeRows, topSellingMenus, orderCsv } from '../lib/admin.js';
import {
  IconChart,
  IconCup,
  IconBox,
  IconSettings,
  IconWallet,
  IconReceipt,
  IconBook,
  IconTag,
  IconSearch,
  IconLock,
  IconAlert,
  IconLayers,
} from '../components/Icons';
import { getProductImage } from '../lib/productImages';
import receiptLogo from '../assets/hitamputih.png';
import { getStoreLogo, getStoreName } from '../lib/branding';
import { getMenuCategories } from '../lib/menuCategories';
import { productHasSize } from '../lib/productHasSize.js';
import { findDuplicateName, hasDuplicateNames, apiErrorMessage } from '../lib/inventory.js';

const GRADIENTS = [
  { label: 'Karamel Lembut', value: '#D8B493,#A67C58' },
  { label: 'Moka Hangat', value: '#C4A484,#8A684C' },
  { label: 'Matcha Sage', value: '#B7C6A5,#7A9068' },
  { label: 'Rose Berry', value: '#E2A3A3,#B46A74' },
  { label: 'Madu Gandum', value: '#E4BE8E,#B8864B' },
  { label: 'Susu Cokelat', value: '#D2B49C,#98765C' },
];

const CATEGORIES = ['Signature', 'Coffee', 'Non-Coffee', 'Pastry', 'Snack', 'Bundling'];
const RECIPE_UNITS = ['ml', 'gr', 'shot', 'pump', 'pcs', 'sdm', 'sdt'];
const isFoodCategory = (cat) => ['snack', 'pastry', 'makanan', 'food'].includes((cat || '').trim().toLowerCase());

export default function Admin() {
  const { logout } = useAuth();
  const [activeTab, setActiveTab] = useState('dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  useEffect(() => watchDrawer('sidebar', setSidebarOpen), []);

  const [products, setProducts] = useState([]);
  const [ingredients, setIngredients] = useState([]);
  const [promos, setPromos] = useState([]);
  const [recipes, setRecipes] = useState([]);
  const [orders, setOrders] = useState([]);
  const [users, setUsers] = useState([]);
  const [inventoryLogs, setInventoryLogs] = useState([]);

  // form akun kasir dan admin
  const [editingUserId, setEditingUserId] = useState(null);
  const [userFormName, setUserFormName] = useState('');
  const [userFormEmail, setUserFormEmail] = useState('');
  const [userFormPassword, setUserFormPassword] = useState('');
  const [userFormRole, setUserFormRole] = useState('kasir');
  const [savingUser, setSavingUser] = useState(false);
  const [settings, setSettings] = useState({});
  const [loading, setLoading] = useState(true);
  const [loadErrors, setLoadErrors] = useState([]);
  const requestId = useRef(0);
  const editingSettings = useRef(false);
  const catalogLoadError = loadErrors.includes('daftar menu');
  const [notice, setNotice] = useState(null);

  // filter pencarian admin
  const [dashOrderSearch, setDashOrderSearch] = useState('');
  const [reportPeriod, setReportPeriod] = useState('all');
  const [reportFrom, setReportFrom] = useState('');
  const [reportTo, setReportTo] = useState('');
  const [productSearch, setProductSearch] = useState('');
  const [productTypeFilter, setProductTypeFilter] = useState('all');
  const [productCategoryFilter, setProductCategoryFilter] = useState('Semua');
  const [productStockFilter, setProductStockFilter] = useState('all');
  const [recipeSearch, setRecipeSearch] = useState('');
  const [recipeStatusFilter, setRecipeStatusFilter] = useState('all');
  const [ingSearch, setIngSearch] = useState('');
  const [invLogSearch, setInventoryLogSearch] = useState('');
  const [invLogTypeFilter, setInvLogTypeFilter] = useState('all');

  // form menu
  const [isProductModalOpen, setIsProductModalOpen] = useState(false);
  const [originalProduct, setOriginalProduct] = useState(null);
  const editingProductId = originalProduct?.id ?? null;
  const [newProductItemType, setNewProductItemType] = useState('satuan');
  const [newProductName, setNewProductName] = useState('');
  const [newProductCategory, setNewProductCategory] = useState(CATEGORIES[0]);
  const [newProductPriceM, setNewProductPriceM] = useState(20000);
  const [newProductPriceL, setNewProductPriceL] = useState(25000);
  const [newProductStock, setNewProductStock] = useState('0');
  const [newProductDesc, setNewProductDesc] = useState('');
  const [newProductGradient, setNewProductGradient] = useState(GRADIENTS[0].value);
  const [savedProductPhoto, setSavedProductPhoto] = useState(null);
  const [productPhoto, setProductPhoto] = useState(null);
  const [productPhotoError, setProductPhotoError] = useState('');
  const productPhotoPreview = productPhoto?.url;

  useEffect(() => () => {
    if (productPhotoPreview) URL.revokeObjectURL(productPhotoPreview);
  }, [productPhotoPreview]);
  const [newProductBundleItems, setNewProductBundleItems] = useState([
    { product_id: '', name: '', qty: 1 },
  ]);
  const [savingProduct, setSavingProduct] = useState(false);

  // form resep
  const [isRecipeModalOpen, setIsRecipeModalOpen] = useState(false);
  const [recipeProductId, setRecipeProductId] = useState('');
  const [editingRecipeId, setEditingRecipeId] = useState(null);
  const [recipePrepTime, setRecipePrepTime] = useState('2 Menit');
  const [recipeIngredients, setRecipeIngredients] = useState([
    { name: '', amount_m: '', amount_l: '', unit: 'ml' },
  ]);
  const [recipeSteps, setRecipeSteps] = useState('');
  const [recipeNote, setRecipeNote] = useState('');
  const [savingRecipe, setSavingRecipe] = useState(false);

  // form stok bahan gudang & stok makanan per pcs
  const [restockTargetTab, setRestockTargetTab] = useState('food');
  const [restockFoodProductId, setRestockFoodProductId] = useState('');
  const [restockFoodMode, setRestockFoodMode] = useState('add');
  const [restockFoodQty, setRestockFoodQty] = useState('');
  const [restockFoodNote, setRestockFoodNote] = useState('');
  const [foodStockSearch, setFoodStockSearch] = useState('');
  const [savingFoodRestock, setSavingFoodRestock] = useState(false);

  const [restockActionMode, setRestockActionMode] = useState('add');
  const [restockIngName, setRestockIngName] = useState('');
  const [restockIngredientId, setRestockIngredientId] = useState('');
  const [restockIngAmount, setRestockIngAmount] = useState('');
  const [restockIngUnit, setRestockIngUnit] = useState('ml');
  const [restockIngNote, setRestockIngNote] = useState('');
  const [savingIngRestock, setSavingIngRestock] = useState(false);

  // form pengaturan toko
  const [settingsForm, setSettingsForm] = useState({
    store_name: 'Versi Kopi',
    tagline: '',
    phone: '',
    address: '',
    tax_percent: '0',
    service_percent: '0',
    qris_merchant: 'Versi Kopi',
    receipt_footer: '',
  });
  const [savingSettings, setSavingSettings] = useState(false);
  const settingsDisabled = savingSettings || loading || loadErrors.includes('pengaturan toko');
  const [logoDraft, setLogoDraft] = useState(null);
  const [removeLogo, setRemoveLogo] = useState(false);
  const logoInput = useRef(null);
  const previewUrl = logoDraft?.url;

  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  const savedLogo = getStoreLogo(settings.logo_version);
  const previewLogo = previewUrl || getStoreLogo(removeLogo ? null : settings.logo_version);

  const showNotice = (text, type = 'success') => setNotice({ text, type });

  const loadData = useCallback(async () => {
    const id = ++requestId.current;
    const data = await loadPosData(api, true);
    if (id !== requestId.current) return;
    setLoadErrors(data.errors);
    if (data.products) setProducts(data.products);
    if (data.ingredients) setIngredients(data.ingredients);
    if (data.promos) setPromos(data.promos);
    if (data.recipes) setRecipes(data.recipes);
    if (data.orders) setOrders(data.orders);
    if (data.users) setUsers(data.users);
    if (data.logs) setInventoryLogs(data.logs);
    if (data.settings && !editingSettings.current) {
      const store = data.settings;
      setSettings(store);
      setSettingsForm({
        store_name: store.store_name || 'Versi Kopi',
        tagline: store.tagline ?? '',
        phone: store.phone ?? '',
        address: store.address ?? '',
        tax_percent: String(store.tax_percent ?? '0'),
        service_percent: String(store.service_percent ?? '0'),
        qris_merchant: store.qris_merchant ?? '',
        receipt_footer: store.receipt_footer ?? '',
      });
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    let mounted = true;
    queueMicrotask(() => {
      if (mounted) loadData();
    });
    return () => {
      mounted = false;
      requestId.current += 1;
    };
  }, [loadData]);

  const periodOrders = orders.filter(orderPeriod(reportPeriod, reportFrom, reportTo));
  const paidOrders = periodOrders.filter((o) => (o.status || 'paid') !== 'void');
  const totalRevenue = paidOrders.reduce((sum, o) => sum + Number(o.total || 0), 0);
  const totalOrders = paidOrders.length;
  const cashOrders = paidOrders.filter((o) => o.payment_method === 'cash');
  const qrisOrders = paidOrders.filter((o) => o.payment_method === 'qris');
  const cashRevenue = cashOrders.reduce((sum, o) => sum + Number(o.total || 0), 0);
  const qrisRevenue = qrisOrders.reduce((sum, o) => sum + Number(o.total || 0), 0);

  const topMenus = topSellingMenus(paidOrders);
  const topMenuMaxQty = topMenus.length > 0 ? Math.max(1, topMenus[0].qty) : 1;
  const satuanProducts = products.filter((p) => p.item_type !== 'paketan' && p.id !== editingProductId);
  const foodStockProducts = products.filter(
    (p) => p.item_type === 'perporsi' || (p.item_type !== 'paketan' && isFoodCategory(p.category))
  );
  const filteredFoodStockProducts = foodStockProducts.filter((p) => {
    const q = foodStockSearch.trim().toLowerCase();
    return !q || (p.name || '').toLowerCase().includes(q) || (p.category || '').toLowerCase().includes(q);
  });
  const recipeProducts = products.filter(
    (p) => p.item_type !== 'perporsi' && p.item_type !== 'paketan' && !isFoodCategory(p.category)
  );
  const duplicateProduct = findDuplicateName(products, newProductName, editingProductId);
  const duplicateIngredient = !restockIngredientId && findDuplicateName(ingredients, restockIngName);
  const duplicateRecipeIngredients = hasDuplicateNames(recipeIngredients);
  const existingRecipe = recipes.find((r) => Number(r.product_id) === Number(recipeProductId));
  const duplicateRecipe = existingRecipe && Number(existingRecipe.id) !== Number(editingRecipeId);
  const activeProducts = products.filter((p) => Number(p.active) === 1);
  const inactiveProducts = products.filter((p) => Number(p.active) !== 1);

  const lockedProducts = products.filter(
    (p) => Number(p.active) === 1 && p.is_locked
  );
  const warningProducts = products.filter(
    (p) =>
      Number(p.active) === 1 &&
      !lockedProducts.some((lp) => lp.id === p.id) &&
      Number(p.stock_percent ?? 100) <= 20
  );
  const alertIngredients = ingredients.filter((ing) => ing.is_locked || ing.is_warning);

  // filter pesanan terbaru
  const filteredDashOrders = periodOrders.filter((o) => {
    const q = dashOrderSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      (o.code || '').toLowerCase().includes(q) ||
      (o.cashier_name || '').toLowerCase().includes(q) ||
      (o.payment_method || '').toLowerCase().includes(q) || paymentLabel(o.payment_method).toLowerCase().includes(q)
    );
  });

  // filter daftar menu
  const visibleProducts = productStockFilter === 'inactive' ? inactiveProducts : activeProducts;
  const filteredAdminProducts = visibleProducts.filter((p) => {
    const pType = p.item_type || 'satuan';
    const matchType = productTypeFilter === 'all' || (productTypeFilter === 'satuan' ? pType !== 'paketan' : pType === productTypeFilter);
    const matchCat = productTypeFilter === 'paketan' || productCategoryFilter === 'Semua' || p.category === productCategoryFilter;

    const isLocked = p.is_locked;
    const isWarn = !isLocked && Number(p.stock_percent ?? 100) <= 20;
    const matchStock =
      productStockFilter === 'all' || productStockFilter === 'inactive' ||
      (productStockFilter === 'locked' && isLocked) ||
      (productStockFilter === 'warning' && isWarn);

    const q = productSearch.trim().toLowerCase();
    const matchSearch =
      !q ||
      p.name.toLowerCase().includes(q) ||
      (p.description || '').toLowerCase().includes(q) ||
      (p.category || '').toLowerCase().includes(q);
    return matchType && matchCat && matchStock && matchSearch;
  });

  // filter resep
  const filteredRecipeProducts = recipeProducts.filter((prod) => {
    const rec = recipes.find((r) => Number(r.product_id) === Number(prod.id));
    if (recipeStatusFilter === 'configured' && !rec) return false;
    if (recipeStatusFilter === 'unconfigured' && rec) return false;

    const q = recipeSearch.trim().toLowerCase();
    if (!q) return true;
    const matchName = prod.name.toLowerCase().includes(q) || (prod.category || '').toLowerCase().includes(q);
    const matchIng = rec?.ingredients?.some((ing) => (ing.name || '').toLowerCase().includes(q));
    const matchSteps = (rec?.steps || '').toLowerCase().includes(q);
    return matchName || matchIng || matchSteps;
  });

  // filter bahan gudang
  const filteredIngredients = ingredients.filter((ing) => {
    const q = ingSearch.trim().toLowerCase();
    if (!q) return true;
    const matchName = (ing.name || '').toLowerCase().includes(q);
    const matchUsedBy = (ing.used_by || []).some((u) => (u.product_name || '').toLowerCase().includes(q));
    return matchName || matchUsedBy;
  });

  // filter riwayat stok
  const filteredInventoryLogs = inventoryLogs.filter((log) => {
    const matchType = invLogTypeFilter === 'all' || log.type === invLogTypeFilter;
    const q = invLogSearch.trim().toLowerCase();
    if (!q) return matchType;
    return (
      matchType &&
      ((log.product_name || '').toLowerCase().includes(q) ||
        (log.note || '').toLowerCase().includes(q) ||
        (log.reference || '').toLowerCase().includes(q) ||
        (log.actor_name || '').toLowerCase().includes(q))
    );
  });

  // kelola menu
  const openAddProductModal = (defaultType = 'satuan') => {
    setOriginalProduct(null);
    setNewProductItemType(defaultType);
    setNewProductName('');
    setNewProductStock('0');
    setNewProductCategory(defaultType === 'paketan' ? 'Bundling' : CATEGORIES[0]);
    setNewProductPriceM(defaultType === 'paketan' ? 20000 : 15000);
    setNewProductPriceL(defaultType === 'paketan' ? 23000 : 18000);
    setNewProductDesc('');
    setNewProductGradient(GRADIENTS[0].value);
    setSavedProductPhoto(null);
    setProductPhoto(null);
    setProductPhotoError('');
    const firstTwo = products.filter((product) => product.item_type !== 'paketan').slice(0, 2);
    setNewProductBundleItems(
      firstTwo.length > 0
        ? firstTwo.map((p) => ({ product_id: p.id, name: p.name, qty: 1 }))
        : [{ product_id: '', name: '', qty: 1 }]
    );
    setIsProductModalOpen(true);
  };

  const openEditProductModal = (prod) => {
    setOriginalProduct(prod);
    setNewProductItemType(
      prod.item_type !== 'paketan' && isFoodCategory(prod.category)
        ? 'perporsi'
        : prod.item_type || 'satuan'
    );
    setNewProductName(prod.name);
    setNewProductCategory(prod.category);
    setNewProductPriceM(prod.price_m);
    setNewProductPriceL(prod.price_l);
    setNewProductStock(String(prod.stock_m ?? prod.stock ?? 0));
    setNewProductDesc(prod.description || '');
    setNewProductGradient(prod.gradient || GRADIENTS[0].value);
    setSavedProductPhoto(getProductImage(prod));
    setProductPhoto(null);
    setProductPhotoError('');
    setNewProductBundleItems(
      Array.isArray(prod.bundle_items) && prod.bundle_items.length > 0
        ? prod.bundle_items.map((b) => ({
            product_id: b.product_id || '',
            name: b.name || '',
            qty: Number(b.qty || 1),
          }))
        : [{ product_id: satuanProducts[0]?.id || '', name: satuanProducts[0]?.name || '', qty: 1 }]
    );
    setIsProductModalOpen(true);
  };

  const updateBundleRow = (idx, field, val) => {
    setNewProductBundleItems((prev) =>
      prev.map((row, i) => {
        if (i !== idx) return row;
        if (field === 'product_id') {
          const found = satuanProducts.find((sp) => Number(sp.id) === Number(val));
          return {
            ...row,
            product_id: found ? found.id : '',
            name: found ? found.name : row.name,
          };
        }
        return { ...row, [field]: val };
      })
    );
  };

  const addBundleRow = () => {
    const first = satuanProducts[0];
    setNewProductBundleItems((prev) => [
      ...prev,
      { product_id: first?.id || '', name: first?.name || '', qty: 1 },
    ]);
  };

  const removeBundleRow = (idx) => {
    setNewProductBundleItems((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev));
  };

  const handleSaveProduct = async (e) => {
    e.preventDefault();
    if (duplicateProduct) return showNotice('Menu sudah ada. Gunakan nama menu lain atau ubah menu yang sudah ada.', 'error');
    if (newProductItemType === 'perporsi' && (!Number.isInteger(Number(newProductStock)) || Number(newProductStock) < 0 || newProductStock === '')) {
      return showNotice('Stok harus berupa jumlah pcs bulat minimal 0.', 'error');
    }
    if (newProductItemType === 'paketan' && newProductBundleItems.some((item) =>
      !satuanProducts.some((p) => Number(p.id) === Number(item.product_id)) || !Number.isInteger(Number(item.qty)) || Number(item.qty) < 1
    )) return showNotice('Pilih menu dan isi jumlah untuk setiap komponen paket.', 'error');
    if (originalProduct && newProductItemType !== 'satuan' && recipes.some((recipe) => Number(recipe.product_id) === Number(editingProductId)) &&
      !window.confirm('Perubahan jenis menu akan menghapus resep lama.')) return;
    setSavingProduct(true);

    const validBundleItems =
      newProductItemType === 'paketan'
        ? newProductBundleItems
            .filter((b) => b.product_id)
            .map((b) => ({
              product_id: Number(b.product_id),
              name: b.name,
              qty: Math.max(1, Number(b.qty || 1)),
            }))
        : [];

    const payload = {
      name: newProductName,
      category: newProductItemType === 'paketan' ? 'Bundling' : newProductCategory,
      item_type: newProductItemType,
      bundle_items: validBundleItems,
      ...productStockUpdate(originalProduct, newProductItemType, newProductStock),
      price_m: Number(newProductPriceM),
      price_l: productHasSize({ item_type: newProductItemType }, isFoodCategory(newProductCategory)) ? Number(newProductPriceL) : Number(newProductPriceM),
      description: newProductDesc,
      gradient: newProductGradient,
    };

    try {
      const endpoint = editingProductId ? `/products/${editingProductId}` : '/products';
      if (productPhoto) {
        const form = new FormData();
        const { bundle_items, ...fields } = payload;
        Object.entries(fields).forEach(([key, value]) => form.set(key, value));
        bundle_items.forEach((item, index) => {
          form.set(`bundle_items[${index}][product_id]`, item.product_id);
          form.set(`bundle_items[${index}][qty]`, item.qty);
        });
        if (editingProductId) form.set('_method', 'PUT');
        form.set('photo', productPhoto.file);
        await api.post(endpoint, form);
      } else if (editingProductId) {
        await api.put(endpoint, payload);
      } else {
        await api.post(endpoint, payload);
      }
      showNotice(editingProductId ? 'Data menu diperbarui.' : 'Menu baru ditambahkan.');
      setProductPhoto(null);
      setIsProductModalOpen(false);
      loadData();
    } catch (err) {
      if (err.response?.data?.errors?.photo) {
        setProductPhotoError('Gunakan PNG, JPG, atau WebP, maksimal 2 MB dan 2400 × 2400 piksel.');
      }
      const msg = apiErrorMessage(err, 'Gagal menyimpan data menu.');
      showNotice(msg, 'error');
    } finally {
      setSavingProduct(false);
    }
  };

  const closeProductModal = () => {
    if (savingProduct) return;
    setIsProductModalOpen(false);
    setProductPhoto(null);
  };

  const handleProductPhoto = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 2 * 1024 * 1024) {
      event.target.value = '';
      setProductPhoto(null);
      setProductPhotoError('Gunakan PNG, JPG, atau WebP, maksimal 2 MB.');
      return;
    }
    setProductPhotoError('');
    setProductPhoto({ file, url: URL.createObjectURL(file) });
  };

  const showMenuList = (status = 'all') => {
    setProductTypeFilter('all');
    setProductCategoryFilter('Semua');
    setProductSearch('');
    setProductStockFilter(status);
  };

  const handleProductStatus = async (prod) => {
    const active = Number(prod.active) !== 1;
    if (!active && !window.confirm(`Menu "${prod.name}" akan disembunyikan dari kasir.`)) return;
    try {
      const { data } = await api.patch(`/products/${prod.id}/status`, { active });
      setProducts((current) => current.map((p) => p.id === prod.id ? { ...p, active: Number(data.active) } : p));
      showNotice(`Menu ${prod.name} telah ${active ? 'diaktifkan' : 'dinonaktifkan'}.`);
      loadData();
    } catch {
      showNotice('Gagal mengubah status menu.', 'error');
    }
  };

  // kelola resep
  const openRecipeModalForProduct = (prodId) => {
    const targetId = Number(prodId || recipeProducts[0]?.id || 0);
    if (!recipeProducts.some((p) => Number(p.id) === targetId)) return showNotice('Pilih menu satuan yang menggunakan resep.', 'error');
    setRecipeProductId(targetId);

    const existing = recipes.find((r) => Number(r.product_id) === targetId);
    setEditingRecipeId(existing?.id ?? null);
    if (existing) {
      setRecipePrepTime(existing.prep_time || '2 Menit');
      setRecipeIngredients(
        existing.ingredients?.length > 0
          ? recipeRows(existing.ingredients)
          : [{ name: '', amount_m: '', amount_l: '', unit: 'ml' }]
      );
      setRecipeSteps(existing.steps || '');
      setRecipeNote(existing.barista_note || '');
    } else {
      setRecipePrepTime('2 Menit');
      setRecipeIngredients([
        { name: 'Espresso House Blend', amount_m: '30', amount_l: '45', unit: 'ml' },
        { name: 'Susu Segar Pasteurisasi', amount_m: '120', amount_l: '160', unit: 'ml' },
      ]);
      setRecipeSteps('');
      setRecipeNote('');
    }

    setIsRecipeModalOpen(true);
  };

  const handleSelectRecipeProductChange = (newProdId) => {
    const idNum = Number(newProdId);
    setRecipeProductId(idNum);
    const existing = recipes.find((r) => Number(r.product_id) === idNum);
    setEditingRecipeId(null);
    if (existing) {
      setRecipePrepTime(existing.prep_time || '2 Menit');
      setRecipeIngredients(
        existing.ingredients?.length > 0
          ? recipeRows(existing.ingredients)
          : [{ name: '', amount_m: '', amount_l: '', unit: 'ml' }]
      );
      setRecipeSteps(existing.steps || '');
      setRecipeNote(existing.barista_note || '');
    } else {
      setRecipePrepTime('2 Menit');
      setRecipeIngredients([{ name: '', amount_m: '', amount_l: '', unit: 'ml' }]);
      setRecipeSteps('');
      setRecipeNote('');
    }
  };

  const updateIngredientRow = (index, field, value) => {
    setRecipeIngredients((prev) =>
      prev.map((row, idx) => (idx === index ? { ...row, [field]: value } : row))
    );
  };

  const addIngredientRow = () => {
    setRecipeIngredients((prev) => [...prev, { name: '', amount_m: '', amount_l: '', unit: 'ml' }]);
  };

  const removeIngredientRow = (index) => {
    setRecipeIngredients((prev) => (prev.length > 1 ? prev.filter((_, idx) => idx !== index) : prev));
  };

  const handleSaveRecipe = async (e) => {
    e.preventDefault();
    if (duplicateRecipe) return showNotice('Resep sudah ada. Pilih Ubah resep untuk mengeditnya.', 'error');
    if (duplicateRecipeIngredients) return showNotice('Bahan sudah ada dalam resep. Gabungkan takaran pada satu baris.', 'error');
    if (!recipeProducts.some((p) => Number(p.id) === Number(recipeProductId))) return showNotice('Menu ini tidak menggunakan resep.', 'error');
    const validIngredients = recipeIngredients.filter(
      (i) => i.name.trim() && i.amount_m.toString().trim() && i.amount_l.toString().trim()
    );

    if (!recipeProductId || validIngredients.length === 0 || validIngredients.length !== recipeIngredients.length) {
      showNotice('Isi nama dan takaran M serta L di setiap baris bahan.', 'error');
      return;
    }

    setSavingRecipe(true);
    try {
      const { data } = await api.post('/recipes', {
        product_id: Number(recipeProductId),
        ...(editingRecipeId ? { recipe_id: editingRecipeId } : {}),
        prep_time: recipePrepTime,
        ingredients: recipeRows(validIngredients),
        steps: recipeSteps,
        barista_note: recipeNote,
      });
      showNotice(data.message || 'Resep disimpan.');
      setIsRecipeModalOpen(false);
      loadData();
    } catch (err) {
      const msg = apiErrorMessage(err, 'Gagal menyimpan resep.');
      showNotice(msg, 'error');
    } finally {
      setSavingRecipe(false);
    }
  };

  const handleDeleteRecipe = async (productId, productName) => {
    if (!window.confirm(`Resep "${productName}" akan dihapus.`)) return;
    try {
      await api.delete(`/recipes/${productId}`);
      showNotice(`Resep ${productName} dihapus.`);
      loadData();
    } catch {
      showNotice('Gagal menghapus resep.', 'error');
    }
  };

  // kelola stok bahan gudang
  const handleRestockIngredient = async (e) => {
    e?.preventDefault();
    if (duplicateIngredient) return showNotice('Bahan sudah ada. Pilih bahan yang tersedia untuk menambah stok.', 'error');
    if (!restockIngName.trim() || !restockIngAmount || Number(restockIngAmount) <= 0) {
      showNotice('Masukkan nama bahan dan jumlah stok (gr/ml) yang valid.', 'error');
      return;
    }
    setSavingIngRestock(true);
    try {
      const { data } = await api.post('/ingredients/restock', {
        ...(restockIngredientId ? { ingredient_id: Number(restockIngredientId) } : {}),
        name: restockIngName.trim(),
        amount: Number(restockIngAmount),
        unit: restockIngUnit,
        mode: restockActionMode,
        note:
          restockIngNote.trim() ||
          (restockActionMode === 'set'
            ? `Atur kapasitas bahan ${restockIngName}`
            : `Tambah stok bahan ${restockIngName} ke gudang`),
      });
      showNotice(data.message || `Stok bahan ${restockIngName} diperbarui.`);
      if (!restockIngredientId) setRestockIngName('');
      setRestockIngAmount('');
      setRestockIngNote('');
      loadData();
    } catch (err) {
      const msg = apiErrorMessage(err, 'Gagal memperbarui stok bahan baku gudang.');
      showNotice(msg, 'error');
    } finally {
      setSavingIngRestock(false);
    }
  };

  // kelola stok makanan per pcs
  const openFoodRestock = (product, mode = 'add') => {
    setActiveTab('restock');
    setRestockTargetTab('food');
    setRestockFoodMode(mode);
    setRestockFoodProductId(String(product.id));
    setRestockFoodQty(mode === 'set' ? String(product.max_stock ?? product.stock ?? 0) : '');
    setRestockFoodNote('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleRestockFood = async (e) => {
    e?.preventDefault();
    const target = foodStockProducts.find((p) => String(p.id) === String(restockFoodProductId));
    if (!target) {
      showNotice('Pilih menu makanan yang akan ditambah stoknya.', 'error');
      return;
    }
    const qty = Number(restockFoodQty);
    const minQty = restockFoodMode === 'set' ? 0 : 1;
    if (restockFoodQty === '' || !Number.isInteger(qty) || qty < minQty) {
      showNotice(
        restockFoodMode === 'set'
          ? 'Masukkan jumlah stok pcs bulat minimal 0.'
          : 'Masukkan jumlah tambahan stok pcs bulat minimal 1.',
        'error'
      );
      return;
    }
    setSavingFoodRestock(true);
    try {
      const { data } = await api.post(`/products/${target.id}/restock`, {
        qty,
        mode: restockFoodMode,
        note:
          restockFoodNote.trim() ||
          (restockFoodMode === 'set'
            ? `Atur kapasitas ${target.name} (${qty} pcs)`
            : `Tambah stok ${target.name} (+${qty} pcs)`),
      });
      showNotice(data.message || `Stok ${target.name} diperbarui.`);
      setRestockFoodQty('');
      setRestockFoodNote('');
      loadData();
    } catch (err) {
      showNotice(apiErrorMessage(err, 'Gagal memperbarui stok makanan (pcs).'), 'error');
    } finally {
      setSavingFoodRestock(false);
    }
  };

  // hapus bahan baku gudang
  const handleDeleteIngredient = async (ing) => {
    if (!window.confirm(`Bahan "${ing.name}" akan dihapus dari gudang.`)) return;
    try {
      const { data } = await api.delete(`/ingredients/${ing.id}`);
      if (String(ing.id) === restockIngredientId) {
        setRestockIngredientId('');
        setRestockIngName('');
        setRestockIngAmount('');
        setRestockIngNote('');
      }
      showNotice(data.message || 'Bahan baku dihapus.');
      loadData();
    } catch (err) {
      showNotice(apiErrorMessage(err, 'Gagal menghapus bahan baku.'), 'error');
    }
  };

  // hapus menu permanen
  const handleDeleteProduct = async (product) => {
    if (!window.confirm(`Menu "${product.name}" dan resepnya akan dihapus permanen.`)) return;
    try {
      const { data } = await api.delete(`/products/${product.id}`);
      showNotice(data.message || 'Menu dihapus.');
      loadData();
    } catch (err) {
      showNotice(apiErrorMessage(err, 'Gagal menghapus menu.'), 'error');
    }
  };

  // batalkan transaksi dan kembalikan stok
  const handleVoidOrder = async (order) => {
    if (!window.confirm(`Transaksi ${order.code} akan dibatalkan dan stok dikembalikan ke gudang.`)) return;
    try {
      const { data } = await api.post(`/orders/${order.id}/void`);
      showNotice(data.message || 'Transaksi dibatalkan.');
      loadData();
    } catch (err) {
      showNotice(apiErrorMessage(err, 'Gagal membatalkan transaksi.'), 'error');
    }
  };

  // export laporan transaksi ke csv
  const handleExportOrdersCsv = () => {
    if (filteredDashOrders.length === 0) {
      showNotice('Belum ada data transaksi untuk diekspor.', 'error');
      return;
    }
    const csv = orderCsv(filteredDashOrders);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `laporan-versikopi-${storeDate()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // kelola akun kasir dan admin
  const resetUserForm = () => {
    setEditingUserId(null);
    setUserFormName('');
    setUserFormEmail('');
    setUserFormPassword('');
    setUserFormRole('kasir');
  };

  const handleSaveUser = async (e) => {
    e.preventDefault();
    setSavingUser(true);
    try {
      const payload = {
        name: userFormName,
        email: userFormEmail,
        role: userFormRole,
        ...(userFormPassword ? { password: userFormPassword } : {}),
      };
      if (editingUserId) {
        const { data } = await api.put(`/users/${editingUserId}`, payload);
        showNotice(data.message || 'Akun diperbarui.');
      } else {
        const { data } = await api.post('/users', payload);
        showNotice(data.message || 'Akun ditambahkan.');
      }
      resetUserForm();
      loadData();
    } catch (err) {
      const firstErr = Object.values(err.response?.data?.errors || {})[0]?.[0];
      showNotice(firstErr || err.response?.data?.message || 'Gagal menyimpan akun.', 'error');
    } finally {
      setSavingUser(false);
    }
  };

  const handleDeleteUser = async (u) => {
    if (!window.confirm(`Akun ${u.name} (${u.email}) akan dihapus.`)) return;
    try {
      const { data } = await api.delete(`/users/${u.id}`);
      showNotice(data.message || 'Akun dihapus.');
      loadData();
    } catch (err) {
      showNotice(err.response?.data?.message || 'Gagal menghapus akun.', 'error');
    }
  };

  const handleSelectLogo = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 1024 * 1024) {
      e.target.value = '';
      setLogoDraft(null);
      showNotice('Pilih logo PNG, JPG, atau WebP dengan ukuran maksimal 1 MB.', 'error');
      return;
    }
    setRemoveLogo(false);
    setLogoDraft({ file, url: URL.createObjectURL(file) });
  };

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    if (settingsDisabled) return;
    setSavingSettings(true);
    try {
      const payload = {
        ...settingsForm,
        tax_percent: Number(settingsForm.tax_percent || 0),
        service_percent: Number(settingsForm.service_percent || 0),
        remove_logo: removeLogo,
      };
      let result;
      if (logoDraft) {
        const form = new FormData();
        form.set('_method', 'PUT');
        Object.entries(payload).forEach(([key, value]) => {
          form.set(key, key === 'remove_logo' ? '0' : value);
        });
        form.set('logo', logoDraft.file);
        result = await api.post('/settings', form);
      } else {
        result = await api.put('/settings', payload);
      }
      editingSettings.current = false;
      setSettings(result.data.settings);
      setLogoDraft(null);
      setRemoveLogo(false);
      if (logoInput.current) logoInput.current.value = '';
      showNotice('Pengaturan toko disimpan.');
    } catch (err) {
      const msg = err.response?.data?.errors?.logo
        ? 'Logo harus berupa PNG, JPG, atau WebP, maksimal 1 MB dan 1600 × 1600 piksel.'
        : err.response?.data?.message || 'Gagal menyimpan pengaturan toko.';
      showNotice(msg, 'error');
    } finally {
      setSavingSettings(false);
    }
  };

  // banner peringatan stok
  const renderStockAlertBanner = () => {
    if (lockedProducts.length === 0 && warningProducts.length === 0 && alertIngredients.length === 0) {
      return null;
    }
    return (
      <div className="stock-alert-panel">
        <div className="stock-alert-head">
          <span className="stock-alert-icon">
            <IconAlert size={18} />
          </span>
          <div>
            <strong>Peringatan stok</strong>
          </div>
          {activeTab !== 'restock' && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              style={{ marginLeft: 'auto' }}
              onClick={() => setActiveTab('restock')}
            >
              Isi ulang bahan
            </button>
          )}
        </div>

        <div className="stock-alert-groups">
          {alertIngredients.length > 0 && (
            <div className="stock-alert-group raw">
              <span className="stock-alert-label">Bahan yang perlu diisi ulang (gr / ml)</span>
              <div className="stock-alert-pills">
                {alertIngredients.map((ing) => (
                  <span
                    key={ing.id}
                    className={`stock-alert-pill ${ing.is_locked ? 'is-locked' : 'is-warning'}`}
                  >
                    <strong>{ing.name}</strong>: sisa {Number(ing.stock_amount).toLocaleString('id-ID')}{' '}
                    {ing.unit} ({ing.stock_percent}%)
                  </span>
                ))}
              </div>
            </div>
          )}

          {lockedProducts.length > 0 && (
            <div className="stock-alert-group locked">
              <span className="stock-alert-label">
                <IconLock size={13} /> Menu terkunci di Kasir (Tidak cukup 1 porsi)
              </span>
              <div className="stock-alert-pills">
                {lockedProducts.map((p) => (
                  <span key={p.id} className="stock-alert-pill is-locked">
                    <strong>{p.name}</strong> • Sisa {p.stock} {p.item_type === 'perporsi' ? 'pcs' : 'porsi'} ({p.stock_percent ?? 0}%)
                    {p.limiting_reason && <small> — {p.limiting_reason}</small>}
                  </span>
                ))}
              </div>
            </div>
          )}

          {warningProducts.length > 0 && (
            <div className="stock-alert-group warning">
              <span className="stock-alert-label">Menu dengan stok menipis (≤ 20%)</span>
              <div className="stock-alert-pills">
                {warningProducts.map((p) => (
                  <span key={p.id} className="stock-alert-pill is-warning">
                    <strong>{p.name}</strong> • Sisa {p.stock} {p.item_type === 'perporsi' ? 'pcs' : 'porsi'} ({p.stock_percent ?? 0}%)
                    {p.limiting_reason && <small> — {p.limiting_reason}</small>}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="app">
      {/* scrim sidebar mobile */}
      <div
        className={`sidebar-scrim ${sidebarOpen ? 'show' : ''}`}
        onClick={() => setSidebarOpen(false)}
      />

      {/* sidebar admin */}
      <aside id="admin-sidebar" className={`sidebar ${sidebarOpen ? 'open' : ''}`}>
        <div className="sidebar-brand">
          <div className="logo-ring small">
            <img src={savedLogo} alt="" />
          </div>
          <div className="sidebar-brand-text">
            <strong>{getStoreName(settings.store_name)}</strong>
            <small>Administrator</small>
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
            className={`nav-item ${activeTab === 'dashboard' ? 'active' : ''}`}
            onClick={() => {
              setActiveTab('dashboard');
              setSidebarOpen(false);
            }}
          >
            <span className="nav-icon">
              <IconChart size={18} />
            </span>
            <span>Ringkasan</span>
          </button>
          <button
            type="button"
            className={`nav-item ${activeTab === 'products' ? 'active' : ''}`}
            onClick={() => {
              setActiveTab('products');
              setSidebarOpen(false);
            }}
          >
            <span className="nav-icon">
              <IconCup size={18} />
            </span>
            <span>Kelola menu</span>
            <span className="nav-badge">{products.length}</span>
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
            <span className="nav-badge">{promos.length}</span>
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
            <span>Resep dan takaran</span>
            <span className="nav-badge">{recipes.length}</span>
          </button>
          <button
            type="button"
            className={`nav-item ${activeTab === 'restock' ? 'active' : ''}`}
            onClick={() => {
              setActiveTab('restock');
              setSidebarOpen(false);
            }}
          >
            <span className="nav-icon">
              <IconBox size={18} />
            </span>
            <span>Stok gudang</span>
            {(lockedProducts.length > 0 || warningProducts.length > 0 || alertIngredients.length > 0) && (
              <span className="nav-badge">{ingredients.length}</span>
            )}
          </button>
          <button
            type="button"
            className={`nav-item ${activeTab === 'users' ? 'active' : ''}`}
            onClick={() => {
              setActiveTab('users');
              setSidebarOpen(false);
            }}
          >
            <span className="nav-icon">
              <IconReceipt size={18} />
            </span>
            <span>Kelola akun</span>
            <span className="nav-badge">{users.length}</span>
          </button>
          <button
            type="button"
            className={`nav-item ${activeTab === 'settings' ? 'active' : ''}`}
            onClick={() => {
              setActiveTab('settings');
              setSidebarOpen(false);
            }}
          >
            <span className="nav-icon">
              <IconSettings size={18} />
            </span>
            <span>Pengaturan toko</span>
          </button>
        </nav>

        <div className="sidebar-foot">
          <button className="btn btn-ghost btn-block btn-sm" onClick={logout}>
            Keluar
          </button>
        </div>
      </aside>

      <main className="app-main">
        <header className="topbar">
          <button
            type="button"
            className="hamburger"
            aria-label="Buka navigasi"
            aria-expanded={sidebarOpen}
            aria-controls="admin-sidebar"
            onClick={() => setSidebarOpen(true)}
          >
            <span />
            <span />
            <span />
          </button>
          <div className="topbar-title">
            <h1>
              {activeTab === 'dashboard'
                ? 'Ringkasan penjualan'
                : activeTab === 'products'
                ? 'Kelola menu'
                : activeTab === 'promos'
                ? 'Promo toko'
                : activeTab === 'recipes'
                ? 'Resep dan takaran'
                : activeTab === 'restock'
                ? 'Stok bahan baku'
                : activeTab === 'users'
                ? 'Kelola akun'
                : 'Pengaturan toko'}
            </h1>
          </div>
        </header>

        <Notice notice={notice} onDismiss={setNotice} />

        <div className="view">
          {loadErrors.length > 0 && (
            <div className="card card-pad" role="alert">
              <p>Gagal memuat {loadErrors.join(', ')}. Data yang tampil bisa belum lengkap.</p>
              <button type="button" className="btn btn-secondary btn-sm" onClick={loadData}>Coba lagi</button>
            </div>
          )}
          {/* ringkasan operasional */}
          {activeTab === 'dashboard' && (
            <div>
              {renderStockAlertBanner()}

              {/* filter periode laporan */}
              <div className="filter-bar" style={{ marginBottom: '18px' }}>
                <div className="chips">
                  {[
                    { id: 'all', label: 'Semua waktu' },
                    { id: 'today', label: 'Hari ini' },
                    { id: '7d', label: '7 Hari terakhir' },
                    { id: 'month', label: 'Bulan ini' },
                    { id: 'custom', label: 'Pilih tanggal' },
                  ].map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      className={`chip ${reportPeriod === p.id ? 'active' : ''}`}
                      onClick={() => setReportPeriod(p.id)}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
                {reportPeriod === 'custom' && (
                  <div className="report-dates">
                    <input
                      type="date"
                      className="input"
                      aria-label="Tanggal mulai laporan"
                      max={reportTo || undefined}
                      value={reportFrom}
                      onChange={(e) => setReportFrom(e.target.value)}
                    />
                    <span style={{ fontSize: '12px', color: 'var(--muted)' }}>s/d</span>
                    <input
                      type="date"
                      className="input"
                      aria-label="Tanggal akhir laporan"
                      min={reportFrom || undefined}
                      value={reportTo}
                      onChange={(e) => setReportTo(e.target.value)}
                    />
                  </div>
                )}
              </div>

              <div className="stat-grid">
                <div className="stat-card">
                  <div className="stat-top">
                    <span className="stat-icon">
                      <IconWallet size={16} />
                    </span>
                    <span className="stat-label">Total omzet</span>
                  </div>
                  <div className="stat-value">Rp {totalRevenue.toLocaleString('id-ID')}</div>
                  <div className="stat-sub">Dari {totalOrders} transaksi lunas</div>
                </div>

                <div className="stat-card">
                  <div className="stat-top">
                    <span className="stat-icon">
                      <IconReceipt size={16} />
                    </span>
                    <span className="stat-label">Tunai</span>
                  </div>
                  <div className="stat-value">Rp {cashRevenue.toLocaleString('id-ID')}</div>
                  <div className="stat-sub">{cashOrders.length} transaksi tunai</div>
                </div>

                <div className="stat-card">
                  <div className="stat-top">
                    <span className="stat-icon">
                      <IconChart size={16} />
                    </span>
                    <span className="stat-label">QRIS</span>
                  </div>
                  <div className="stat-value">Rp {qrisRevenue.toLocaleString('id-ID')}</div>
                  <div className="stat-sub">{qrisOrders.length} transaksi QRIS</div>
                </div>

                <div className="stat-card">
                  <div className="stat-top">
                    <span className="stat-icon">
                      <IconAlert size={16} />
                    </span>
                    <span className="stat-label">Stok menipis atau habis</span>
                  </div>
                  <div className="stat-value">
                    {warningProducts.length} / {lockedProducts.length}
                  </div>
                  <div className="stat-sub">
                    {warningProducts.length} menipis (≤20%) • {lockedProducts.length} terkunci
                  </div>
                </div>
              </div>

              {/* rekap menu terlaris */}
              <div className="card" style={{ marginBottom: '20px' }}>
                <div className="card-head">
                  <div>
                    <h3>Menu terlaris</h3>
                    <p>Urutan menu dengan penjualan terbanyak pada periode terpilih</p>
                  </div>
                </div>
                <div className="card-pad">
                  {topMenus.length === 0 ? (
                    <div className="empty">
                      <strong>Belum ada penjualan</strong>
                      <p>Belum ada transaksi pada periode yang dipilih.</p>
                    </div>
                  ) : (
                    <div style={{ display: 'grid', gap: '12px' }}>
                      {topMenus.map((item, idx) => (
                        <div key={item.name} style={{ display: 'grid', gap: '6px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                              <span className={`badge ${idx === 0 ? 'badge-amber' : 'badge-brown'}`}>{idx + 1}</span>
                              <strong style={{ color: 'var(--coffee-900)', fontSize: '13.5px' }}>{item.name}</strong>
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', fontSize: '12.5px' }}>
                              <span style={{ color: 'var(--muted)' }}>
                                <strong>{item.qty}</strong> terjual
                              </span>
                              <strong style={{ color: 'var(--coffee-800)' }}>
                                Rp {item.revenue.toLocaleString('id-ID')}
                              </strong>
                            </div>
                          </div>
                          <div className="pos-meter-track" style={{ height: '6px' }}>
                            <div
                              className="pos-meter-fill safe"
                              style={{ width: `${Math.max(8, Math.round((item.qty / topMenuMaxQty) * 100))}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* transaksi terbaru */}
              <div className="card">
                <div className="card-head">
                  <div>
                    <h3>Transaksi terbaru</h3>
                    <p>Cari atau pantau catatan penjualan yang masuk ke sistem</p>
                  </div>
                  <div className="head-action admin-search-actions">
                    <div className="search-box">
                      <IconSearch size={16} />
                      <input
                        type="text"
                        placeholder="Cari nomor pesanan, kasir, atau metode pembayaran"
                        value={dashOrderSearch}
                        onChange={(e) => setDashOrderSearch(e.target.value)}
                      />
                      {dashOrderSearch && (
                        <button type="button" className="search-clear" aria-label="Hapus pencarian" onClick={() => setDashOrderSearch('')}>
                          ×
                        </button>
                      )}
                    </div>
                    <button type="button" className="btn btn-secondary btn-sm" disabled={loading || loadErrors.includes('transaksi')} onClick={handleExportOrdersCsv}>
                      Ekspor CSV
                    </button>
                  </div>
                </div>
                <div className="recent-orders">
                  {filteredDashOrders.length === 0 ? (
                    <div className="empty">
                      <strong>Transaksi tidak ditemukan</strong>
                      <p>Belum ada data transaksi yang cocok dengan pencarian.</p>
                    </div>
                  ) : (
                    filteredDashOrders.slice(0, 12).map((o) => {
                      const isVoid = (o.status || 'paid') === 'void';
                      return (
                        <div key={o.id} className="recent-order" style={isVoid ? { opacity: 0.6 } : undefined}>
                          <span className="ro-code">
                            {o.code} {isVoid && <span className="badge badge-red">Dibatalkan</span>}
                          </span>
                          <span className="ro-time">{formatStoreTime(o.created_at)}</span>
                          <span className={`method-chip ${o.payment_method === 'cash' ? 'method-cash' : 'method-qris'}`}>
                            {paymentLabel(o.payment_method)}
                          </span>
                          <span className="ro-total" style={isVoid ? { textDecoration: 'line-through' } : undefined}>
                            Rp {Number(o.total).toLocaleString('id-ID')}
                          </span>
                          {!isVoid && (
                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              onClick={() => handleVoidOrder(o)}
                            >
                              Batalkan
                            </button>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </div>
          )}

          {/* kelola menu satuan dan paketan */}
          {activeTab === 'products' && (
            <div>
              <div className="section-head">
                <div className="head-action" style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => openAddProductModal('paketan')}
                  >
                    Buat menu paketan
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => openAddProductModal('satuan')}
                  >
                    Tambah menu satuan
                  </button>
                </div>
              </div>

              {/* filter jenis menu */}
              <div className="pos-command-bar" style={{ marginBottom: '20px' }}>
                <div className="pos-command-top">
                  <div className="pos-segmented">
                    <button
                      type="button"
                      className={`pos-seg-btn ${productTypeFilter === 'all' ? 'active' : ''}`}
                      onClick={() => showMenuList()}
                    >
                      <span>Semua menu</span>
                      <em className="pos-seg-count">{visibleProducts.length}</em>
                    </button>
                    <button
                      type="button"
                      className={`pos-seg-btn ${productTypeFilter === 'satuan' ? 'active' : ''}`}
                      onClick={() => setProductTypeFilter('satuan')}
                    >
                      <IconCup size={15} />
                      <span>Menu satuan</span>
                      <em className="pos-seg-count">{visibleProducts.filter((p) => p.item_type !== 'paketan').length}</em>
                    </button>
                    <button
                      type="button"
                      className={`pos-seg-btn ${productTypeFilter === 'paketan' ? 'active' : ''}`}
                      onClick={() => setProductTypeFilter('paketan')}
                    >
                      <IconLayers size={15} />
                      <span>Menu paketan</span>
                      <em className="pos-seg-count">{visibleProducts.filter((p) => p.item_type === 'paketan').length}</em>
                    </button>
                  </div>

                  <div className="pos-search-wrap">
                    <IconSearch size={16} />
                    <input
                      type="text"
                      placeholder="Cari nama menu atau deskripsi"
                      value={productSearch}
                      onChange={(e) => setProductSearch(e.target.value)}
                    />
                    {productSearch && (
                      <button type="button" className="search-clear" aria-label="Hapus pencarian" onClick={() => setProductSearch('')}>
                        ×
                      </button>
                    )}
                  </div>
                </div>

                <div className="pos-cat-strip">
                  {productTypeFilter !== 'paketan' && getMenuCategories(products).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      className={`pos-cat-pill ${productCategoryFilter === cat ? 'active' : ''}`}
                      onClick={() => setProductCategoryFilter(cat)}
                    >
                      {cat === 'Semua' ? 'Semua kategori' : cat}
                    </button>
                  ))}
                  <button
                    type="button"
                    className={`pos-cat-pill ${productStockFilter === 'inactive' ? 'active' : ''}`}
                    aria-pressed={productStockFilter === 'inactive'}
                    onClick={() => showMenuList(productStockFilter === 'inactive' ? 'all' : 'inactive')}
                  >
                    Menu nonaktif ({inactiveProducts.length})
                  </button>
                  <button
                    type="button"
                    className={`pos-cat-pill ${productStockFilter === 'warning' ? 'active' : ''}`}
                    onClick={() => setProductStockFilter((prev) => (prev === 'warning' ? 'all' : 'warning'))}
                  >
                    Menipis ≤20% ({warningProducts.length})
                  </button>
                  <button
                    type="button"
                    className={`pos-cat-pill ${productStockFilter === 'locked' ? 'active' : ''}`}
                    onClick={() => setProductStockFilter((prev) => (prev === 'locked' ? 'all' : 'locked'))}
                  >
                    Terkunci: Tidak cukup 1 porsi ({lockedProducts.length})
                  </button>
                </div>
              </div>

              {loading ? (
                <p>Memuat daftar menu</p>
              ) : !catalogLoadError && filteredAdminProducts.length === 0 ? (
                <div className="card card-pad">
                  <div className="empty">
                    <strong>{productStockFilter === 'inactive' && inactiveProducts.length === 0 ? 'Tidak ada menu nonaktif' : 'Menu tidak ditemukan'}</strong>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => showMenuList()}>Lihat semua menu</button>
                  </div>
                </div>
              ) : (
                <div className="admin-menu-grid">
                  {filteredAdminProducts.map((p) => {
                    const hasRecipe = recipes.some((r) => Number(r.product_id) === Number(p.id));
                    const pct = Number(p.stock_percent ?? 100);
                    const isLocked = p.is_locked;
                    const isWarning = !isLocked && pct <= 20;

                    return (
                      <div
                        key={p.id}
                        className={`admin-menu-card ${isLocked ? 'is-locked' : isWarning ? 'is-warning' : ''}`}
                      >
                        <div className="admin-menu-head">
                          <div
                            className="thumb thumb-photo admin-menu-thumb-photo"
                            style={{
                              background: `linear-gradient(135deg, ${p.gradient || '#D8B493,#A67C58'})`,
                            }}
                          >
                            <img
                              src={getProductImage(p)}
                              alt={p.name}
                              className="thumb-img"
                              loading="lazy"
                            />
                          </div>
                          <div className="admin-menu-info">
                            <div className="admin-menu-badges">
                              <span
                                className={`badge ${p.item_type === 'paketan' ? 'badge-amber' : 'badge-brown'}`}
                              >
                                {p.item_type === 'paketan' ? 'Paketan' : `${p.item_type === 'perporsi' ? 'Per pcs' : 'Satuan'} • ${p.category}`}
                              </span>
                              <span
                                className={`badge ${
                                  Number(p.active) !== 1 ? '' : isLocked ? 'badge-red' : isWarning ? 'badge-amber' : 'badge-green'
                                }`}
                              >
                                {Number(p.active) !== 1 ? 'Nonaktif' : isLocked
                                  ? p.item_type === 'perporsi' ? 'Stok habis (0 pcs)' : 'Terkunci (Tidak cukup 1 porsi)'
                                  : isWarning
                                  ? 'Menipis (≤20%)'
                                  : p.item_type === 'perporsi' ? 'Stok tersedia' : 'Bahan tersedia'}
                              </span>
                            </div>
                            <h3 className="admin-menu-title">{p.name}</h3>
                            <p className="admin-menu-desc">{p.description}</p>
                          </div>
                        </div>

                        <div className="admin-menu-stats">
                          <div className="admin-menu-stat-box">
                            <small>
                              {p.item_type === 'paketan'
                                ? 'Harga paket'
                                : isFoodCategory(p.category) || p.item_type === 'perporsi'
                                ? 'Harga per Pcs'
                                : 'Harga (Regular M / Large L)'}
                            </small>
                            <strong>
                              Rp {Number(p.price_m).toLocaleString('id-ID')}
                              {productHasSize(p, isFoodCategory(p.category)) && (
                                <>
                                  {' '}
                                  <span>/ Rp {Number(p.price_l).toLocaleString('id-ID')}</span>
                                </>
                              )}
                            </strong>
                          </div>
                          <div className="admin-menu-stat-box">
                            <small>{p.item_type === 'perporsi' ? 'Stok makanan (pcs)' : 'Kapasitas porsi gudang'}</small>
                            <strong className={isLocked ? 'text-red' : isWarning ? 'text-amber' : 'text-green'}>
                              {productHasSize(p, isFoodCategory(p.category))
                                ? `Bisa dibuat: ${p.stock_m ?? p.stock} porsi M / ${p.stock_l ?? p.stock} porsi L (${pct}%)`
                                : p.item_type === 'perporsi'
                                ? `Tersedia: ${p.stock_m ?? p.stock} pcs (${pct}%)`
                                : `Tersedia: ${p.stock_m ?? p.stock} porsi (${pct}%)`}
                            </strong>
                          </div>
                        </div>

                        <div className="pos-meter-wrap" style={{ marginTop: 0 }}>
                          <div className="pos-meter-labels">
                            <span>{p.item_type === 'perporsi' ? 'Stok per pcs' : p.limiting_reason || 'Stok bahan baku'}</span>
                            <strong>{pct}%</strong>
                          </div>
                          <div className="pos-meter-track">
                            <div
                              className={`pos-meter-fill ${
                                isLocked ? 'locked' : isWarning ? 'warning' : 'safe'
                              }`}
                              style={{ width: `${Math.min(100, Math.max(4, pct))}%` }}
                            />
                          </div>
                        </div>

                        <div className="admin-menu-foot">
                          {p.item_type === 'paketan' ? (
                            <div className="bundle-items-list">
                              {(p.bundle_items || []).map((bi, i) => (
                                <span key={i} className="bundle-item-chip">
                                  {bi.qty}× {bi.name}
                                </span>
                              ))}
                            </div>
                          ) : p.item_type === 'perporsi' ? (
                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => openFoodRestock(p, 'add')}>Tambah stok</button>
                          ) : (
                            <button
                              type="button"
                              className={`btn btn-sm ${hasRecipe ? 'btn-soft' : 'btn-secondary'}`}
                              onClick={() => openRecipeModalForProduct(p.id)}
                            >
                              {hasRecipe ? 'Takaran gr/ml' : 'Buat resep'}
                            </button>
                          )}

                          <div className="admin-menu-actions">
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => openEditProductModal(p)}
                            >
                              Ubah
                            </button>
                            <button
                              type="button"
                              className="btn btn-soft btn-sm"
                              onClick={() => handleProductStatus(p)}
                            >
                              {Number(p.active) === 1 ? 'Nonaktifkan' : 'Aktifkan'}
                            </button>
                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              onClick={() => handleDeleteProduct(p)}
                            >
                              Hapus
                            </button>
                          </div>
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
            onReload={loadData}
          />

          {/* resep dan takaran */}
          {activeTab === 'recipes' && (
            <div>
              <div className="section-head">
                <div className="head-action">
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => {
                      const unreciped = recipeProducts.find(
                        (p) => !recipes.some((r) => Number(r.product_id) === Number(p.id))
                      );
                      if (unreciped) openRecipeModalForProduct(unreciped.id);
                      else showNotice('Resep sudah ada. Pilih Ubah resep untuk mengeditnya.', 'error');
                    }}
                  >
                    Tambah resep
                  </button>
                </div>
              </div>

              <div className="filter-bar">
                <div className="search-box">
                  <IconSearch size={16} />
                  <input
                    type="text"
                    placeholder="Cari nama menu, kategori, atau bahan baku"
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
                  {[
                    { id: 'all', label: `Semua menu (${recipeProducts.length})` },
                    { id: 'configured', label: `Sudah ada resep (${recipeProducts.filter((p) => recipes.some((r) => Number(r.product_id) === Number(p.id))).length})` },
                    { id: 'unconfigured', label: `Belum diatur (${recipeProducts.filter((p) => !recipes.some((r) => Number(r.product_id) === Number(p.id))).length})` },
                  ].map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      className={`chip ${recipeStatusFilter === f.id ? 'active' : ''}`}
                      onClick={() => setRecipeStatusFilter(f.id)}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              {filteredRecipeProducts.length === 0 ? (
                <div className="card card-pad">
                  <div className="empty">
                    <strong>Resep tidak ditemukan</strong>
                    <p>Tidak ada menu atau resep yang cocok dengan pencarian Anda.</p>
                  </div>
                </div>
              ) : (
                <div className="recipe-grid">
                  {filteredRecipeProducts.map((prod) => {
                    const recipe = recipes.find((r) => Number(r.product_id) === Number(prod.id));
                    return (
                      <div key={prod.id} className={`card recipe-card ${!recipe ? 'recipe-empty-card' : ''}`}>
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
                            <span className="product-cat">{prod.category} • Bisa dibuat: {prod.stock} porsi</span>
                            <h3>{prod.name}</h3>
                          </div>
                          {recipe ? (
                            <span className="recipe-time-pill">{recipe.prep_time}</span>
                          ) : (
                            <span className="badge badge-amber">Belum diatur</span>
                          )}
                        </div>

                        {recipe ? (
                          <div className="recipe-card-body">
                            <div className="recipe-ing-table-wrap" tabIndex={0} role="region" aria-label={`Takaran bahan ${prod.name}`}>
                              <table className="recipe-ing-table">
                                <thead>
                                  <tr>
                                    <th scope="col">Bahan baku gudang</th>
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
                                        <strong>{ing.amount_l ?? ing.amount_m}</strong> {ing.unit}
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
                        ) : (
                          <div className="recipe-card-empty">
                            <p>Belum ada takaran bahan baku dan instruksi pembuatan untuk menu ini.</p>
                          </div>
                        )}

                        <div className="recipe-card-foot">
                          <button
                            type="button"
                            className={`btn btn-sm ${recipe ? 'btn-secondary' : 'btn-primary'}`}
                            onClick={() => openRecipeModalForProduct(prod.id)}
                          >
                            {recipe ? 'Ubah resep' : 'Tambah resep'}
                          </button>
                          {recipe && (
                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              style={{ marginLeft: 'auto' }}
                              onClick={() => handleDeleteRecipe(prod.id, prod.name)}
                            >
                              Hapus
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* stok makanan per pcs & bahan baku gudang */}
          {activeTab === 'restock' && (
            <div>
              {renderStockAlertBanner()}

              <div className="pos-segmented" style={{ marginBottom: '20px' }}>
                <button
                  type="button"
                  className={`pos-seg-btn ${restockTargetTab === 'food' ? 'active' : ''}`}
                  onClick={() => setRestockTargetTab('food')}
                >
                  <span>Stok makanan (Per pcs)</span>
                  <em className="pos-seg-count">{foodStockProducts.length}</em>
                </button>
                <button
                  type="button"
                  className={`pos-seg-btn ${restockTargetTab === 'ingredients' ? 'active' : ''}`}
                  onClick={() => setRestockTargetTab('ingredients')}
                >
                  <span>Stok bahan baku (Minuman)</span>
                  <em className="pos-seg-count">{ingredients.length}</em>
                </button>
              </div>

              <div className="restock-layout">
                {restockTargetTab === 'food' ? (
                  <div className="card restock-form">
                    <div className="card-head">
                      <div>
                        <h3>Kelola stok makanan (Per pcs)</h3>
                        <p>Tambah stok pcs makanan tanpa resep</p>
                      </div>
                    </div>

                    <div className="card-pad">
                      <div className="chips" style={{ marginBottom: '18px' }}>
                        <button
                          type="button"
                          className={`chip ${restockFoodMode === 'add' ? 'active' : ''}`}
                          onClick={() => setRestockFoodMode('add')}
                        >
                          Tambah stok (pcs)
                        </button>
                        <button
                          type="button"
                          className={`chip ${restockFoodMode === 'set' ? 'active' : ''}`}
                          onClick={() => setRestockFoodMode('set')}
                        >
                          Atur kapasitas
                        </button>
                      </div>

                      <form onSubmit={handleRestockFood}>
                        <label className="field">
                          <span className="field-label">Menu makanan (Per pcs)</span>
                          <select
                            className="select"
                            required
                            value={restockFoodProductId}
                            onChange={(e) => {
                              setRestockFoodProductId(e.target.value);
                              if (restockFoodMode === 'set') {
                                const selected = foodStockProducts.find((p) => String(p.id) === e.target.value);
                                setRestockFoodQty(selected ? String(selected.max_stock ?? selected.stock ?? 0) : '');
                              }
                            }}
                          >
                            <option value="">Pilih menu makanan</option>
                            {foodStockProducts.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name} — {p.stock} pcs
                              </option>
                            ))}
                          </select>
                        </label>

                        <label className="field" style={{ marginTop: '16px' }}>
                          <span className="field-label">
                            {restockFoodMode === 'set' ? 'Kapasitas baru (pcs)' : 'Jumlah masuk (pcs)'}
                          </span>
                          <input
                            type="number"
                            min={restockFoodMode === 'set' ? '0' : '1'}
                            max="50000"
                            step="1"
                            required
                            className="input"
                            placeholder={restockFoodMode === 'set' ? 'Contoh: 50' : 'Contoh: 20'}
                            value={restockFoodQty}
                            onChange={(e) => setRestockFoodQty(e.target.value)}
                          />
                        </label>

                        <label className="field" style={{ marginTop: '16px' }}>
                          <span className="field-label">Catatan stok (Opsional)</span>
                          <input
                            type="text"
                            maxLength={200}
                            className="input"
                            placeholder="Contoh pengisian stok pagi"
                            value={restockFoodNote}
                            onChange={(e) => setRestockFoodNote(e.target.value)}
                          />
                        </label>

                        <button
                          type="submit"
                          disabled={savingFoodRestock || !restockFoodProductId}
                          className="btn btn-primary btn-block"
                          style={{ marginTop: '22px' }}
                        >
                          {savingFoodRestock
                            ? 'Menyimpan'
                            : restockFoodMode === 'set'
                            ? 'Simpan kapasitas (pcs)'
                            : 'Tambah stok makanan (pcs)'}
                        </button>
                      </form>
                    </div>
                  </div>
                ) : (
                  <div className="card restock-form">
                    <div className="card-head">
                      <div>
                        <h3>Kelola stok bahan baku</h3>
                        <p>Stok bahan baku minuman</p>
                      </div>
                    </div>

                    <div className="card-pad">
                      <div className="chips" style={{ marginBottom: '18px' }}>
                        <button
                          type="button"
                          className={`chip ${restockActionMode === 'add' ? 'active' : ''}`}
                          onClick={() => setRestockActionMode('add')}
                        >
                          Tambah stok
                        </button>
                        <button
                          type="button"
                          className={`chip ${restockActionMode === 'set' ? 'active' : ''}`}
                          onClick={() => setRestockActionMode('set')}
                        >
                          Atur kapasitas
                        </button>
                      </div>

                      <form onSubmit={handleRestockIngredient}>
                        <label className="field">
                          <span className="field-label">Bahan yang Akan dikelola</span>
                          <select className="select" value={restockIngredientId} onChange={(e) => {
                            const id = e.target.value;
                            const selected = ingredients.find((ing) => String(ing.id) === id);
                            setRestockIngredientId(id);
                            setRestockIngName(selected?.name || '');
                            setRestockIngUnit(selected?.unit || 'ml');
                            setRestockIngAmount('');
                          }}>
                            <option value="">Buat bahan baru</option>
                            {ingredients.map((ing) => <option key={ing.id} value={ing.id}>{ing.name} — {ing.stock_amount} {ing.unit}</option>)}
                          </select>
                        </label>
                        <label className="field" style={{ marginTop: '16px' }}>
                          <span className="field-label">{restockIngredientId ? 'Nama bahan terpilih' : 'Nama bahan baru'}</span>
                          <input
                            type="text"
                            required
                            readOnly={Boolean(restockIngredientId)}
                            className="input"
                            placeholder="Contoh: Espresso House Blend"
                            value={restockIngName}
                            onChange={(e) => setRestockIngName(e.target.value)}
                          />
                          {duplicateIngredient && <small role="alert" className="text-red">Bahan sudah ada. Pilih bahan yang tersedia untuk menambah stok.</small>}
                        </label>

                        <div className="form-grid" style={{ marginTop: '16px' }}>
                          <label className="field">
                            <span className="field-label">
                              {restockActionMode === 'set'
                                ? `Kapasitas baru (${restockIngUnit})`
                                : `Jumlah masuk (${restockIngUnit})`}
                            </span>
                            <input
                              type="number"
                              min="0.001"
                              max="1000000"
                              step="0.001"
                              required
                              className="input"
                              placeholder={restockActionMode === 'set' ? 'Contoh: 12' : 'Contoh: 500'}
                              value={restockIngAmount}
                              onChange={(e) => setRestockIngAmount(e.target.value)}
                            />
                          </label>

                          <label className="field">
                            <span className="field-label">Satuan takaran</span>
                            <select
                              className="select"
                              value={restockIngUnit}
                              disabled={Boolean(restockIngredientId)}
                              onChange={(e) => setRestockIngUnit(e.target.value)}
                            >
                              {RECIPE_UNITS.map((u) => (
                                <option key={u} value={u}>
                                  {u}
                                </option>
                              ))}
                            </select>
                          </label>
                        </div>

                        <label className="field" style={{ marginTop: '16px' }}>
                          <span className="field-label">Catatan gudang (Opsional)</span>
                          <input
                            type="text"
                            maxLength={200}
                            className="input"
                            placeholder="Contoh pengisian stok pagi"
                            value={restockIngNote}
                            onChange={(e) => setRestockIngNote(e.target.value)}
                          />
                        </label>

                        <button
                          type="submit"
                          disabled={savingIngRestock || Boolean(duplicateIngredient)}
                          className="btn btn-primary btn-block"
                          style={{ marginTop: '22px' }}
                        >
                          {savingIngRestock
                            ? 'Menyimpan'
                            : restockActionMode === 'set'
                            ? `Simpan kapasitas (${restockIngUnit})`
                            : `Tambah stok bahan (${restockIngUnit})`}
                        </button>
                      </form>
                    </div>
                  </div>
                )}

                <div style={{ display: 'grid', gap: '24px' }}>
                  {restockTargetTab === 'food' ? (
                    <div className="card">
                      <div className="card-head">
                        <div>
                          <h3>Daftar stok makanan (Per pcs)</h3>
                          <p>Stok langsung per pcs tanpa resep</p>
                        </div>
                        <div className="head-action admin-search-actions">
                          <div className="search-box">
                            <IconSearch size={16} />
                            <input
                              type="text"
                              placeholder="Cari nama makanan"
                              value={foodStockSearch}
                              onChange={(e) => setFoodStockSearch(e.target.value)}
                            />
                            {foodStockSearch && (
                              <button type="button" className="search-clear" aria-label="Hapus pencarian" onClick={() => setFoodStockSearch('')}>
                                ×
                              </button>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="card-pad">
                        {filteredFoodStockProducts.length === 0 ? (
                          <div className="empty">
                            <strong>Menu makanan tidak ditemukan</strong>
                          </div>
                        ) : (
                          <div className="ing-stock-grid">
                            {filteredFoodStockProducts.map((p) => {
                              const pct = Number(p.stock_percent ?? 100);
                              const isLocked = Number(p.stock) < 1;
                              const isWarning = !isLocked && pct <= 20;
                              return (
                                <div
                                  key={p.id}
                                  className={`ing-meter-card ${
                                    isLocked ? 'is-locked' : isWarning ? 'is-warning' : ''
                                  }`}
                                >
                                  <div className="ing-meter-top">
                                    <strong>{p.name}</strong>
                                    <span
                                      className={`badge ${
                                        isLocked ? 'badge-red' : isWarning ? 'badge-amber' : 'badge-green'
                                      }`}
                                    >
                                      {pct}%
                                    </span>
                                  </div>

                                  <div className="ing-meter-values">
                                    <span>
                                      Tersedia: <strong>{Number(p.stock).toLocaleString('id-ID')}</strong> pcs
                                    </span>
                                    <small>
                                      Kapasitas {Number(p.max_stock ?? p.stock).toLocaleString('id-ID')} pcs
                                    </small>
                                  </div>

                                  <div className="ing-progress-track">
                                    <div
                                      className={`ing-progress-fill ${
                                        isLocked ? 'locked' : isWarning ? 'warning' : ''
                                      }`}
                                      style={{ width: `${Math.min(100, Math.max(3, pct))}%` }}
                                    />
                                  </div>

                                  <div className="stock-actions">
                                    <button
                                      type="button"
                                      className="btn btn-soft btn-sm"
                                      onClick={() => openFoodRestock(p, 'add')}
                                    >
                                      Tambah stok
                                    </button>
                                    <button
                                      type="button"
                                      className="btn btn-secondary btn-sm"
                                      onClick={() => openFoodRestock(p, 'set')}
                                    >
                                      Atur kapasitas
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="card">
                      <div className="card-head">
                        <div>
                          <h3>Daftar stok bahan baku</h3>
                          <p>Stok bahan baku minuman</p>
                        </div>
                        <div className="head-action admin-search-actions">
                          <div className="search-box">
                            <IconSearch size={16} />
                            <input
                              type="text"
                              placeholder="Cari nama bahan"
                              value={ingSearch}
                              onChange={(e) => setIngSearch(e.target.value)}
                            />
                            {ingSearch && (
                              <button type="button" className="search-clear" aria-label="Hapus pencarian" onClick={() => setIngSearch('')}>
                                ×
                              </button>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="card-pad">
                        {filteredIngredients.length === 0 ? (
                          <div className="empty">
                            <strong>Bahan baku tidak ditemukan</strong>
                          </div>
                        ) : (
                          <div className="ing-stock-grid">
                            {filteredIngredients.map((ing) => (
                              <div
                                key={ing.id}
                                className={`ing-meter-card ${
                                  ing.is_locked ? 'is-locked' : ing.is_warning ? 'is-warning' : ''
                                }`}
                              >
                                <div className="ing-meter-top">
                                  <strong>{ing.name}</strong>
                                  <span
                                    className={`badge ${
                                      ing.is_locked
                                        ? 'badge-red'
                                        : ing.is_warning
                                        ? 'badge-amber'
                                        : 'badge-green'
                                    }`}
                                  >
                                    {ing.stock_percent}%
                                  </span>
                                </div>

                                <div className="ing-meter-values">
                                  <span>
                                    Tersedia: <strong>{Number(ing.stock_amount).toLocaleString('id-ID')}</strong>{' '}
                                    {ing.unit}
                                  </span>
                                  <small>
                                    Kapasitas {Number(ing.max_amount).toLocaleString('id-ID')} {ing.unit}
                                  </small>
                                </div>

                                <div className="ing-progress-track">
                                  <div
                                    className={`ing-progress-fill ${
                                      ing.is_locked ? 'locked' : ing.is_warning ? 'warning' : ''
                                    }`}
                                    style={{ width: `${Math.min(100, Math.max(3, ing.stock_percent))}%` }}
                                  />
                                </div>

                                <div className="stock-actions">
                                  <button
                                    type="button"
                                    className="btn btn-soft btn-sm"
                                    onClick={() => {
                                      setRestockActionMode('add');
                                      setRestockIngredientId(String(ing.id));
                                      setRestockIngName(ing.name);
                                      setRestockIngUnit(ing.unit);
                                      setRestockIngAmount('');
                                      setRestockIngNote('');
                                      window.scrollTo({ top: 0, behavior: 'smooth' });
                                    }}
                                  >
                                    Tambah stok ({ing.unit})
                                  </button>
                                  <button
                                    type="button"
                                    className="btn btn-secondary btn-sm"
                                    onClick={() => {
                                      setRestockActionMode('set');
                                      setRestockIngredientId(String(ing.id));
                                      setRestockIngName(ing.name);
                                      setRestockIngUnit(ing.unit);
                                      setRestockIngAmount(String(ing.max_amount));
                                      setRestockIngNote('');
                                      window.scrollTo({ top: 0, behavior: 'smooth' });
                                    }}
                                  >
                                    Atur kapasitas
                                  </button>
                                  <button
                                    type="button"
                                    className="btn btn-danger btn-sm"
                                    style={{ gridColumn: '1 / -1', justifyContent: 'center' }}
                                    onClick={() => handleDeleteIngredient(ing)}
                                  >
                                    Hapus bahan
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* riwayat mutasi stok */}
                  <div className="card">
                    <div className="card-head">
                      <div>
                        <h3>Riwayat perubahan stok</h3>
                        <p>Catatan penambahan stok pcs makanan, stok bahan baku, dan pemotongan otomatis dari transaksi kasir</p>
                      </div>
                      <div className="head-action admin-search-actions">
                        <div className="search-box">
                          <IconSearch size={16} />
                          <input
                            type="text"
                            placeholder="Cari bahan, menu, atau nomor pesanan"
                            value={invLogSearch}
                            onChange={(e) => setInventoryLogSearch(e.target.value)}
                          />
                          {invLogSearch && (
                            <button type="button" className="search-clear" aria-label="Hapus pencarian" onClick={() => setInventoryLogSearch('')}>
                              ×
                            </button>
                          )}
                        </div>
                        <div className="chips">
                          {[
                            { id: 'all', label: 'Semua' },
                            { id: 'in', label: 'Masuk' },
                            { id: 'out', label: 'Keluar' },
                          ].map((t) => (
                            <button
                              key={t.id}
                              type="button"
                              className={`chip ${invLogTypeFilter === t.id ? 'active' : ''}`}
                              onClick={() => setInvLogTypeFilter(t.id)}
                            >
                              {t.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                    <div className="card-pad">
                      {filteredInventoryLogs.length === 0 ? (
                        <div className="empty">
                          <strong>Catatan mutasi tidak ditemukan</strong>
                        </div>
                      ) : (
                        <div className="inv-list">
                          {filteredInventoryLogs.slice(0, 25).map((log) => (
                            <div key={log.id} className="inv-row">
                              <div className={`inv-icon ${log.type === 'in' ? 'in' : 'out'}`}>
                                {log.type === 'in' ? 'Masuk' : 'Keluar'}
                              </div>
                              <div className="inv-main">
                                <strong>{log.product_name}</strong>
                                <small>
                                  {log.note} • Oleh {log.actor_name || 'Sistem'} (Sisa akhir: {log.stock_after})
                                </small>
                              </div>
                              <div className={`inv-qty ${log.type === 'in' ? 'in' : 'out'}`}>
                                {log.type === 'in' ? `+${log.qty}` : `-${log.qty}`}
                              </div>
                              <div className="inv-time">
                                {formatStoreTime(log.created_at)}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* pengaturan toko */}
          {activeTab === 'settings' && (
            <div className="settings-grid">
              <form className="settings-card" onSubmit={handleSaveSettings} onChange={() => { editingSettings.current = true; }}>
                <div className="settings-section">
                  <h4>Identitas dan kontak usaha</h4>
                  <div className="settings-logo">
                    <img src={previewLogo} alt="Pratinjau logo toko" />
                    <div>
                      <label className="field">
                        <span className="field-label">Logo toko</span>
                        <input ref={logoInput} className="input" type="file" accept="image/png,image/jpeg,image/webp"
                          onChange={handleSelectLogo} disabled={settingsDisabled} aria-describedby="store-logo-help" />
                      </label>
                      <small id="store-logo-help">PNG, JPG, atau WebP. Maksimal 1 MB dan 1600 × 1600 piksel.</small>
                      {(logoDraft || settings.logo_version) && !removeLogo && (
                        <button type="button" className="btn btn-secondary btn-sm" disabled={settingsDisabled} onClick={() => {
                          setRemoveLogo(!logoDraft);
                          setLogoDraft(null);
                          if (logoInput.current) logoInput.current.value = '';
                        }}>
                          {logoDraft ? 'Batalkan pilihan' : 'Gunakan logo bawaan'}
                        </button>
                      )}
                      {removeLogo && (
                        <button type="button" className="btn btn-secondary btn-sm" disabled={settingsDisabled} onClick={() => setRemoveLogo(false)}>
                          Batalkan penghapusan
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="form-grid">
                    <label className="field">
                      <span className="field-label">Nama toko</span>
                      <input
                        className="input"
                        required
                        maxLength={100}
                        disabled={settingsDisabled}
                        value={settingsForm.store_name}
                        onChange={(e) => setSettingsForm({ ...settingsForm, store_name: e.target.value })}
                      />
                    </label>
                    <label className="field">
                      <span className="field-label">No. Telepon</span>
                      <input
                        className="input"
                        maxLength={40}
                        disabled={settingsDisabled}
                        value={settingsForm.phone}
                        onChange={(e) => setSettingsForm({ ...settingsForm, phone: e.target.value })}
                      />
                    </label>
                    <label className="field span-2">
                      <span className="field-label">Slogan</span>
                      <input
                        className="input"
                        maxLength={160}
                        disabled={settingsDisabled}
                        value={settingsForm.tagline}
                        onChange={(e) => setSettingsForm({ ...settingsForm, tagline: e.target.value })}
                      />
                    </label>
                    <label className="field span-2">
                      <span className="field-label">Alamat lengkap</span>
                      <input
                        className="input"
                        maxLength={255}
                        disabled={settingsDisabled}
                        value={settingsForm.address}
                        onChange={(e) => setSettingsForm({ ...settingsForm, address: e.target.value })}
                      />
                    </label>
                  </div>
                </div>

                <div className="settings-section">
                  <h4>Pajak, Layanan dan struk</h4>
                  <div className="form-grid">
                    <label className="field">
                      <span className="field-label">Pajak (%)</span>
                      <input
                        type="number"
                        min="0"
                        max="100"
                        step="any"
                        className="input"
                        disabled={settingsDisabled}
                        value={settingsForm.tax_percent}
                        onChange={(e) => setSettingsForm({ ...settingsForm, tax_percent: e.target.value })}
                      />
                    </label>
                    <label className="field">
                      <span className="field-label">Biaya layanan (%)</span>
                      <input
                        type="number"
                        min="0"
                        max="100"
                        step="any"
                        className="input"
                        disabled={settingsDisabled}
                        value={settingsForm.service_percent}
                        onChange={(e) => setSettingsForm({ ...settingsForm, service_percent: e.target.value })}
                      />
                    </label>
                    <label className="field span-2">
                      <span className="field-label">Nama merchant QRIS</span>
                      <input
                        className="input"
                        maxLength={100}
                        disabled={settingsDisabled}
                        value={settingsForm.qris_merchant}
                        onChange={(e) => setSettingsForm({ ...settingsForm, qris_merchant: e.target.value })}
                      />
                    </label>
                    <label className="field span-2">
                      <span className="field-label">Catatan kaki struk (Footer)</span>
                      <input
                        className="input"
                        maxLength={255}
                        disabled={settingsDisabled}
                        value={settingsForm.receipt_footer}
                        onChange={(e) => setSettingsForm({ ...settingsForm, receipt_footer: e.target.value })}
                      />
                    </label>
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '8px' }}>
                    <button type="submit" disabled={settingsDisabled} className="btn btn-primary">
                      {savingSettings ? 'Menyimpan' : 'Simpan pengaturan'}
                    </button>
                  </div>
                </div>
                <div className="settings-section">
                  <h4>Katalog produk</h4>
                  <div>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => setActiveTab('products')}>
                      Buka kelola produk
                    </button>
                  </div>
                </div>
              </form>

              <div className="settings-card">
                <div className="card-head">
                  <div>
                    <h3>Pratinjau struk cetak</h3>
                    <p>Tampilan struk berdasarkan pengaturan saat ini</p>
                  </div>
                </div>
                <div className="card-pad">
                  <div
                    className="receipt"
                    style={{
                      background: '#fcfaf7',
                      border: '1px dashed var(--line-strong)',
                      borderRadius: '14px',
                      padding: '20px',
                    }}
                  >
                    <div className="receipt-center">
                      <img src={receiptLogo} alt="" className="receipt-logo" />
                      <h4>{getStoreName(settingsForm.store_name)}</h4>
                      <div className="rc-sub">{settingsForm.tagline}</div>
                      <div className="rc-sub">{settingsForm.address}</div>
                      {settingsForm.phone && <div className="rc-sub">Telp: {settingsForm.phone}</div>}
                    </div>
                    <div className="dashed"></div>
                    <div className="receipt-row">
                      <span>Contoh pesanan</span>
                      <span className="r">KS-20261115-001</span>
                    </div>
                    <div className="receipt-row">
                      <span>Kopi Susu Gula Aren (M) ×1</span>
                      <span className="r">Rp 22.000</span>
                    </div>
                    <div className="dashed"></div>
                    <div className="receipt-row receipt-total">
                      <span>Total</span>
                      <span className="r">Rp 22.000</span>
                    </div>
                    <div className="dashed"></div>
                    <div className="receipt-foot">
                      {settingsForm.receipt_footer || 'Terima kasih telah berkunjung'}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* kelola akun kasir dan admin */}
          {activeTab === 'users' && (
            <div className="restock-layout">
              <div className="card restock-form">
                <div className="card-head">
                  <div>
                    <h3>{editingUserId ? 'Ubah akun' : 'Tambah akun baru'}</h3>
                    <p>Kelola akun login Kasir dan Admin</p>
                  </div>
                </div>
                <div className="card-pad">
                  <form onSubmit={handleSaveUser}>
                    <label className="field">
                      <span className="field-label">Nama lengkap</span>
                      <input
                        type="text"
                        required
                        maxLength={100}
                        className="input"
                        placeholder="Contoh: Kasir Shift Sore"
                        value={userFormName}
                        onChange={(e) => setUserFormName(e.target.value)}
                      />
                    </label>
                    <label className="field" style={{ marginTop: '14px' }}>
                      <span className="field-label">Email login</span>
                      <input
                        type="email"
                        required
                        maxLength={190}
                        className="input"
                        placeholder="kasir2@versikopi.test"
                        value={userFormEmail}
                        onChange={(e) => setUserFormEmail(e.target.value)}
                      />
                    </label>
                    <label className="field" style={{ marginTop: '14px' }}>
                      <span className="field-label">
                        {editingUserId ? 'Kata sandi baru (kosongkan jika tetap)' : 'Kata sandi (min. 6 karakter)'}
                      </span>
                      <input
                        type="password"
                        required={!editingUserId}
                        minLength={6}
                        className="input"
                        placeholder="Masukkan kata sandi"
                        value={userFormPassword}
                        onChange={(e) => setUserFormPassword(e.target.value)}
                      />
                    </label>
                    <label className="field" style={{ marginTop: '14px' }}>
                      <span className="field-label">Peran (Role)</span>
                      <select
                        className="select"
                        value={userFormRole}
                        onChange={(e) => setUserFormRole(e.target.value)}
                      >
                        <option value="kasir">Kasir</option>
                        <option value="admin">Admin</option>
                      </select>
                    </label>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', marginTop: '20px' }}>
                      <button type="submit" disabled={savingUser} className="btn btn-primary" style={{ flex: 1 }}>
                        {savingUser ? 'Menyimpan' : editingUserId ? 'Simpan perubahan' : 'Tambah akun'}
                      </button>
                      {editingUserId && (
                        <button type="button" className="btn btn-secondary" onClick={resetUserForm}>
                          Batal
                        </button>
                      )}
                    </div>
                  </form>
                </div>
              </div>

              <div className="card">
                <div className="card-head">
                  <div>
                    <h3>Daftar akun aktif</h3>
                    <p>{users.length} akun terdaftar di sistem</p>
                  </div>
                </div>
                <div className="recent-orders">
                  {users.length === 0 ? (
                    <div className="empty">
                      <strong>Belum ada akun</strong>
                    </div>
                  ) : (
                    users.map((u) => (
                      <div key={u.id} className="recent-order account-row">
                        <span className="ro-code">{u.name}</span>
                        <span className="ro-time">{u.email}</span>
                        <span className={`badge ${u.role === 'admin' ? 'badge-amber' : 'badge-green'}`}>
                          {u.role === 'admin' ? 'Admin' : 'Kasir'}
                        </span>
                        <div className="account-actions">
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => {
                              setEditingUserId(u.id);
                              setUserFormName(u.name || '');
                              setUserFormEmail(u.email || '');
                              setUserFormPassword('');
                              setUserFormRole(u.role || 'kasir');
                            }}
                          >
                            Ubah
                          </button>
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            onClick={() => handleDeleteUser(u)}
                          >
                            Hapus
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </main>

      {/* modal menu */}
      {isProductModalOpen && (
        <div className="modal-backdrop" onClick={closeProductModal}>
          <div className="modal-sheet modal-lg product-editor" role="dialog" aria-modal="true" aria-labelledby="product-editor-title" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <div>
                <h3 id="product-editor-title">{editingProductId ? 'Ubah data menu' : 'Tambah menu baru'}</h3>
              </div>
              <button type="button" className="modal-close" aria-label="Tutup" onClick={closeProductModal}>
                ×
              </button>
            </div>
            <form onSubmit={handleSaveProduct}>
              <div className="modal-body">
                <div className="form-grid">
                  <div className="field span-2">
                    <span className="field-label">Jenis menu di Kasir</span>
                    <div className="chips">
                      <button
                        type="button"
                        className={`chip ${newProductItemType === 'satuan' ? 'active' : ''}`}
                        onClick={() => {
                          setNewProductItemType('satuan');
                          if (newProductCategory === 'Bundling' || isFoodCategory(newProductCategory)) setNewProductCategory('Signature');
                        }}
                      >
                        Menu satuan
                      </button>
                      <button type="button" className={`chip ${newProductItemType === 'perporsi' ? 'active' : ''}`} onClick={() => {
                        setNewProductItemType('perporsi');
                        if (newProductCategory === 'Bundling') setNewProductCategory('Snack');
                      }}>Makanan per pcs (Tanpa resep)</button>
                      <button
                        type="button"
                        className={`chip ${newProductItemType === 'paketan' ? 'active' : ''}`}
                        onClick={() => {
                          setNewProductItemType('paketan');
                          setNewProductCategory('Bundling');
                        }}
                      >
                        Menu paketan (Bundling)
                      </button>
                    </div>
                  </div>

                  <label className="field">
                    <span className="field-label">Nama {newProductItemType === 'paketan' ? 'Paket' : 'Menu'}</span>
                    <input
                      className="input"
                      required
                      maxLength={120}
                      placeholder={
                        newProductItemType === 'paketan'
                          ? 'Contoh: Paket Pagi Produktif'
                          : 'Contoh: Caramel Macchiato'
                      }
                      value={newProductName}
                      onChange={(e) => setNewProductName(e.target.value)}
                    />
                    {duplicateProduct && <small role="alert" className="text-red">Menu sudah ada. Gunakan nama lain atau ubah menu yang sudah ada.</small>}
                  </label>

                  <label className="field">
                    <span className="field-label">Kategori</span>
                    <select
                      className="select"
                      disabled={newProductItemType === 'paketan'}
                      value={newProductCategory}
                      onChange={(e) => {
                        setNewProductCategory(e.target.value);
                        if (isFoodCategory(e.target.value) && newProductItemType !== 'paketan') setNewProductItemType('perporsi');
                      }}
                    >
                      {CATEGORIES.filter((cat) => (cat === 'Bundling') === (newProductItemType === 'paketan')).map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className={`field ${!productHasSize({ item_type: newProductItemType }, isFoodCategory(newProductCategory)) ? 'span-2' : ''}`}>
                    <span className="field-label">
                      {newProductItemType === 'paketan'
                        ? 'Harga paket (Rp)'
                        : isFoodCategory(newProductCategory) || newProductItemType === 'perporsi'
                        ? 'Harga per Pcs (Rp)'
                        : 'Harga regular / M (Rp)'}
                    </span>
                    <input
                      type="number"
                      min="0"
                      required
                      className="input"
                      value={newProductPriceM}
                      onChange={(e) => {
                        setNewProductPriceM(e.target.value);
                        if (!productHasSize({ item_type: newProductItemType }, isFoodCategory(newProductCategory))) {
                          setNewProductPriceL(e.target.value);
                        }
                      }}
                    />
                  </label>

                  {productHasSize({ item_type: newProductItemType }, isFoodCategory(newProductCategory)) && (
                    <label className="field">
                      <span className="field-label">Harga large / L (Rp)</span>
                      <input
                        type="number"
                        min="0"
                        required
                        className="input"
                        value={newProductPriceL}
                        onChange={(e) => setNewProductPriceL(e.target.value)}
                      />
                    </label>
                  )}

                  {newProductItemType === 'perporsi' && (
                    <label className="field span-2">
                      <span className="field-label">{editingProductId ? 'Atur stok tersedia (pcs)' : 'Stok awal (pcs)'}</span>
                      <input type="number" className="input" required min="0" max="100000" step="1" value={newProductStock} onChange={(e) => setNewProductStock(e.target.value)} />
                      <small>Jumlah stok per pcs bulat, satu harga, tanpa ukuran, gula, atau bahan resep. Simpan untuk menerapkan perubahan.</small>
                      {originalProduct && originalProduct.item_type !== 'perporsi' && <small role="status">Menu akan diubah menjadi satuan pcs saat disimpan. Resep lama tidak digunakan.</small>}
                    </label>
                  )}

                  {newProductItemType === 'paketan' && (
                    <div className="field span-2">
                      <div className="recipe-editor-head">
                        <span className="field-label">
                          Isi komponen menu paketan (stok bahan resep dan stok Per porsi)
                        </span>
                        <button type="button" className="btn btn-soft btn-sm" onClick={addBundleRow}>
                          Tambah item paket
                        </button>
                      </div>
                      <div className="recipe-ing-rows">
                        {newProductBundleItems.map((bi, idx) => (
                          <div key={idx} className="bundle-editor-row">
                            <select
                              className="select"
                              aria-label={`Menu dalam paket ${idx + 1}`}
                              required
                              value={bi.product_id || ''}
                              onChange={(e) => updateBundleRow(idx, 'product_id', e.target.value)}
                            >
                              <option value="">Pilih menu satuan</option>
                              {satuanProducts.map((sp) => (
                                <option key={sp.id} value={sp.id}>
                                  {sp.name} (Bisa dibuat: {sp.stock} porsi)
                                </option>
                              ))}
                            </select>
                            <input
                              type="number"
                              min="1"
                              max="50"
                              required
                              className="input"
                              placeholder="Jumlah"
                              aria-label={`Jumlah menu dalam paket ${idx + 1}`}
                              value={bi.qty}
                              onChange={(e) => updateBundleRow(idx, 'qty', e.target.value)}
                            />
                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              aria-label={`Hapus menu dari paket ${idx + 1}`}
                              disabled={newProductBundleItems.length <= 1}
                              onClick={() => removeBundleRow(idx)}
                            >
                              ×
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <label className="field span-2">
                    <span className="field-label">Deskripsi singkat</span>
                    <textarea
                      className="textarea"
                      maxLength={500}
                      placeholder="Tuliskan komposisi atau karakter rasa menu"
                      value={newProductDesc}
                      onChange={(e) => setNewProductDesc(e.target.value)}
                    />
                  </label>

                  <div className="field span-2">
                    <label className="field-label" htmlFor="product-photo">Foto produk</label>
                    <div className="product-photo-field">
                      {(productPhotoPreview || savedProductPhoto) && <img src={productPhotoPreview || savedProductPhoto} alt="Pratinjau foto produk" />}
                      <div className="product-photo-input">
                        <input id="product-photo" className="input" type="file" accept="image/png,image/jpeg,image/webp"
                          aria-describedby="product-photo-help" disabled={savingProduct} onChange={handleProductPhoto} />
                        <small id="product-photo-help">PNG, JPG, atau WebP. Maksimal 2 MB dan 2400 × 2400 piksel.</small>
                        {productPhotoError && <small role="alert" className="product-photo-error">{productPhotoError}</small>}
                      </div>
                    </div>
                  </div>

                  <div className="field span-2">
                    <span className="field-label">Nuansa warna kartu</span>
                    <div className="grad-swatches">
                      {GRADIENTS.map((g) => (
                        <button
                          key={g.value}
                          type="button"
                          title={g.label}
                          className={`grad-swatch ${newProductGradient === g.value ? 'active' : ''}`}
                          style={{ background: `linear-gradient(135deg, ${g.value})` }}
                          onClick={() => setNewProductGradient(g.value)}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              </div>
              <div className="modal-actions">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={closeProductModal}
                >
                  Batal
                </button>
                <button type="submit" disabled={savingProduct || Boolean(duplicateProduct)} className="btn btn-primary">
                  {savingProduct ? 'Menyimpan' : 'Simpan menu'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* modal resep */}
      {isRecipeModalOpen && (
        <div className="modal-backdrop" onClick={() => setIsRecipeModalOpen(false)}>
          <div className="modal-sheet modal-lg" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <div>
                <h3>Resep dan takaran</h3>
              </div>
              <button type="button" className="modal-close" aria-label="Tutup" onClick={() => setIsRecipeModalOpen(false)}>
                ×
              </button>
            </div>
            <form onSubmit={handleSaveRecipe}>
              <div className="modal-body">
                <div className="form-grid">
                  <label className="field">
                    <span className="field-label">Pilih menu</span>
                    <select
                      className="select"
                      value={recipeProductId}
                      onChange={(e) => handleSelectRecipeProductChange(e.target.value)}
                    >
                      {recipeProducts.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.category})
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="field">
                    <span className="field-label">Estimasi waktu seduh</span>
                    <input
                      type="text"
                      className="input"
                      maxLength={40}
                      placeholder="Contoh: 2 Menit"
                      value={recipePrepTime}
                      onChange={(e) => setRecipePrepTime(e.target.value)}
                    />
                  </label>
                </div>

                {duplicateRecipe && <div role="alert">
                  <p className="text-red">Resep sudah ada. Pilih Ubah resep untuk mengeditnya.</p>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => openRecipeModalForProduct(recipeProductId)}>Ubah resep ini</button>
                </div>}
                {duplicateRecipeIngredients && <p role="alert" className="text-red">Bahan sudah ada dalam resep. Gabungkan takaran pada satu baris.</p>}
                <div className="recipe-editor-section">
                  <div className="recipe-editor-head">
                    <span className="field-label">Daftar bahan baku gudang dan takaran per Cup (gr / ml)</span>
                    <button type="button" className="btn btn-soft btn-sm" onClick={addIngredientRow}>
                      Tambah bahan
                    </button>
                  </div>

                  <div className="recipe-ing-rows">
                    <div className="recipe-ing-header-row">
                      <span>Nama bahan baku gudang</span>
                      <span>Takaran M</span>
                      <span>Takaran L</span>
                      <span>Satuan</span>
                      <span></span>
                    </div>
                    {recipeIngredients.map((ing, idx) => (
                      <div key={idx} className="recipe-ing-row">
                        <input
                          type="text"
                          required
                          maxLength={100}
                          list="ing-stock-names"
                          aria-label={`Nama bahan ${idx + 1}`}
                          className="input"
                          placeholder="Contoh: Espresso House Blend"
                          value={ing.name}
                          onChange={(e) => updateIngredientRow(idx, 'name', e.target.value)}
                        />
                        <input
                          type="text"
                          required
                          maxLength={20}
                          className="input"
                          inputMode="decimal"
                          placeholder="M (30)"
                          aria-label={`Takaran M bahan ${idx + 1}`}
                          value={ing.amount_m}
                          onChange={(e) => updateIngredientRow(idx, 'amount_m', e.target.value)}
                        />
                        <input
                          type="text"
                          required
                          maxLength={20}
                          className="input"
                          inputMode="decimal"
                          placeholder="L (45)"
                          aria-label={`Takaran L bahan ${idx + 1}`}
                          value={ing.amount_l}
                          onChange={(e) => updateIngredientRow(idx, 'amount_l', e.target.value)}
                        />
                        <select
                          className="select"
                          aria-label={`Satuan bahan ${idx + 1}`}
                          value={ing.unit}
                          onChange={(e) => updateIngredientRow(idx, 'unit', e.target.value)}
                        >
                          {RECIPE_UNITS.map((u) => (
                            <option key={u} value={u}>
                              {u}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          aria-label={`Hapus bahan ${idx + 1}`}
                          disabled={recipeIngredients.length <= 1}
                          onClick={() => removeIngredientRow(idx)}
                          title="Hapus baris"
                        >
                          ×
                        </button>
                      </div>
                    ))}
                    <datalist id="ing-stock-names">
                      {ingredients.map((i) => (
                        <option key={i.id} value={i.name} />
                      ))}
                    </datalist>
                  </div>
                </div>

                <div className="form-grid" style={{ marginTop: '20px' }}>
                  <label className="field span-2">
                    <span className="field-label">Langkah pembuatan / SOP Barista</span>
                    <textarea
                      className="textarea"
                      maxLength={2000}
                      placeholder="1. Ekstrak kopi menjadi espresso&#10;2. Tambahkan es batu dan susu segar"
                      value={recipeSteps}
                      onChange={(e) => setRecipeSteps(e.target.value)}
                    />
                  </label>

                  <label className="field span-2">
                    <span className="field-label">Catatan barista (Opsional)</span>
                    <input
                      type="text"
                      maxLength={255}
                      className="input"
                      placeholder="Contoh: Gunakan double ristretto untuk ukuran Large"
                      value={recipeNote}
                      onChange={(e) => setRecipeNote(e.target.value)}
                    />
                  </label>
                </div>
              </div>
              <div className="modal-actions">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setIsRecipeModalOpen(false)}
                >
                  Batal
                </button>
                <button type="submit" disabled={savingRecipe || Boolean(duplicateRecipe) || duplicateRecipeIngredients} className="btn btn-primary">
                  {savingRecipe ? 'Menyimpan' : 'Simpan resep'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
