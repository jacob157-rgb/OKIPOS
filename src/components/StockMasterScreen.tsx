import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Barcode,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  EyeOff,
  FolderKanban,
  History,
  Layers,
  Lock,
  Minus,
  PackagePlus,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import {
  AppConfig,
  ConsignmentNote,
  Product,
  ProductCategory,
  StockOpnameLog,
  SupplierPurchaseLog,
  Transaction,
  UserSession,
} from '../types/pos';
import {
  encryptBakulPrice,
  formatRupiah,
  generateAutoSkuFromName,
  getFullEncryptedSku,
} from '../utils/posUtils';
import { createHidScannerController } from '../utils/hidScanner';
import { MasterDataManager, MasterDataSection } from './MasterDataManager';

interface StockMasterScreenProps {
  session: UserSession;
  config: AppConfig;
  products: Product[];
  categories: string[];
  variants: string[];
  suppliers: string[];
  bakuls: string[];
  transactions: Transaction[];
  consignments: ConsignmentNote[];
  supplierLogs: SupplierPurchaseLog[];
  stockOpnameLogs: StockOpnameLog[];
  onRecordSupplierKulak: (payload: {
    sku: string;
    supplier: string;
    qtyMasuk: number;
    hargaKulak: number;
  }) => void;
  onSubmitStockOpname: (payload: {
    items: Array<{
      sku: string;
      stokFisik: number;
      catatan: string;
    }>;
  }) => void;
  onAddProduct: (product: Product) => void;
  onUpdateProduct: (product: Product) => void;
  onDeleteProduct: (sku: string) => void;
  onBulkDeleteProducts: (skus: string[]) => void;
  onBulkSetCategory: (skus: string[], category: string) => void;
  onAddCategory: (name: string) => void;
  onRenameCategory: (oldName: string, newName: string) => void;
  onDeleteCategory: (name: string, replacementCategory?: string) => void;
  onReorderCategories: (nextOrder: string[]) => void;
  onAddVariant: (name: string) => void;
  onRenameVariant: (oldName: string, newName: string) => void;
  onDeleteVariant: (name: string) => void;
  onAddSupplier: (name: string) => void;
  onRenameSupplier: (oldName: string, newName: string) => void;
  onDeleteSupplier: (name: string) => void;
  onAddBakul: (name: string) => void;
  onRenameBakul: (oldName: string, newName: string) => void;
  onDeleteBakul: (name: string) => void;
  onToast: (msg: string, tone?: 'success' | 'info' | 'warning') => void;
  onBarcodeScanned?: (code: string) => void;
}

const SWATCH_PRESETS = [
  '#E11D48',
  '#1E293B',
  '#E8D5C4',
  '#9CAF88',
  '#A47551',
  '#D8A7B1',
  '#1E3A5F',
  '#556B2F',
  '#4A3728',
];

export const StockMasterScreen: React.FC<StockMasterScreenProps> = ({
  session,
  config,
  products,
  categories,
  variants,
  suppliers,
  bakuls,
  transactions,
  consignments,
  supplierLogs,
  stockOpnameLogs,
  onRecordSupplierKulak,
  onSubmitStockOpname,
  onAddProduct,
  onUpdateProduct,
  onDeleteProduct,
  onBulkDeleteProducts,
  onBulkSetCategory,
  onAddCategory,
  onRenameCategory,
  onDeleteCategory,
  onReorderCategories,
  onAddVariant,
  onRenameVariant,
  onDeleteVariant,
  onAddSupplier,
  onRenameSupplier,
  onDeleteSupplier,
  onAddBakul,
  onRenameBakul,
  onDeleteBakul,
  onToast,
  onBarcodeScanned,
}) => {
  const [subTab, setSubTab] = useState<'master' | 'kulak' | 'opname' | 'refdata'>(
    'master'
  );
  const [refDataInitialSection, setRefDataInitialSection] =
    useState<MasterDataSection>('categories');
  const [opnameView, setOpnameView] = useState<'input' | 'history'>('input');
  const [opnameDraft, setOpnameDraft] = useState<Record<string, number>>({});
  const [opnameNotes, setOpnameNotes] = useState<Record<string, string>>({});
  const [opnameGlobalNote, setOpnameGlobalNote] = useState('Stok opname rutin');
  const [opnameOnlyDiff, setOpnameOnlyDiff] = useState(false);
  const [opnameSearch, setOpnameSearch] = useState('');
  const [lastOpnameScanSku, setLastOpnameScanSku] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('Semua');
  const [selectedSkus, setSelectedSkus] = useState<string[]>([]);
  const [bulkTargetCategory, setBulkTargetCategory] = useState<string>(
    categories[0] || 'Atasan'
  );
  const [productDeleteTarget, setProductDeleteTarget] = useState<
    | { mode: 'single'; product: Product }
    | { mode: 'bulk'; skus: string[] }
    | null
  >(null);
  const [showKulakModal, setShowKulakModal] = useState(false);
  const [showProductModal, setShowProductModal] = useState(false);
  const [editingSku, setEditingSku] = useState<string | null>(null);

  // Kulak form state
  const [kulakSku, setKulakSku] = useState(products[0]?.sku || '');
  const [kulakSupplier, setKulakSupplier] = useState(
    suppliers[0] || 'Konveksi Tanah Abang Jaya'
  );
  const [newInlineSupplier, setNewInlineSupplier] = useState('');
  const [showInlineSupplier, setShowInlineSupplier] = useState(false);
  const [kulakQty, setKulakQty] = useState(0);
  const [kulakPrice, setKulakPrice] = useState(0);

  // Add / Edit Product form state
  const [newName, setNewName] = useState('');
  const [newCategory, setNewCategory] = useState<ProductCategory>(
    categories[0] || 'Atasan'
  );
  const [newInlineCategory, setNewInlineCategory] = useState('');
  const [showInlineCategory, setShowInlineCategory] = useState(false);
  const [newVariant, setNewVariant] = useState(variants[0] || 'All · Cream');
  const [newInlineVariant, setNewInlineVariant] = useState('');
  const [showInlineVariant, setShowInlineVariant] = useState(false);
  const [newBarcode, setNewBarcode] = useState('');
  const [newStock, setNewStock] = useState(0);
  const [newKulak, setNewKulak] = useState(0);
  const [newBakul, setNewBakul] = useState(0);
  const [newEceran, setNewEceran] = useState(0);
  const [newSwatch, setNewSwatch] = useState(SWATCH_PRESETS[0]);

  const isAdmin = session.role === 'admin';

  // Ensure available categories include all master categories + any category found on products
  const availableCategories = useMemo(() => {
    const list = [...categories];
    for (const p of products) {
      const c = p.category?.trim();
      if (c && !list.some((x) => x.toLowerCase() === c.toLowerCase())) {
        list.push(c);
      }
    }
    return list;
  }, [categories, products]);

  // Keep category filter & bulk target valid when categories change
  useEffect(() => {
    if (
      categoryFilter !== 'Semua' &&
      !availableCategories.includes(categoryFilter)
    ) {
      setCategoryFilter('Semua');
    }
    if (
      availableCategories.length > 0 &&
      !availableCategories.includes(bulkTargetCategory)
    ) {
      setBulkTargetCategory(availableCategories[0]);
    }
  }, [availableCategories, categoryFilter, bulkTargetCategory]);

  // Clean up selectedSkus if any selected product was deleted
  useEffect(() => {
    const validSet = new Set(products.map((p) => p.sku));
    setSelectedSkus((prev) => {
      const filtered = prev.filter((s) => validSet.has(s));
      return filtered.length === prev.length ? prev : filtered;
    });
  }, [products]);

  // HID Scanner support for Stok Opname: scanning a product QR/barcode increments its physical count (+1)
  useEffect(() => {
    if (!isAdmin || subTab !== 'opname' || opnameView !== 'input') return;
    const controller = createHidScannerController({
      shouldIgnoreTarget: (target) =>
        Boolean(
          target &&
            (target.tagName === 'INPUT' ||
              target.tagName === 'TEXTAREA' ||
              target.tagName === 'SELECT')
        ),
      onScan: (ev) => {
        const fullCode = ev.code.trim().toUpperCase();
        onBarcodeScanned?.(fullCode);
        const skuPart = fullCode.split('-')[0];
        const found = products.find(
          (p) =>
            p.sku.toUpperCase() === skuPart ||
            p.sku.toUpperCase() === fullCode ||
            (p.barcode && p.barcode.toUpperCase() === fullCode)
        );
        if (!found) {
          onToast(`Barcode ${fullCode} tidak ditemukan di Master Produk`, 'warning');
          return;
        }
        setOpnameDraft((prev) => {
          const nextCount = (prev[found.sku] ?? 0) + 1;
          return { ...prev, [found.sku]: nextCount };
        });
        setLastOpnameScanSku(found.sku);
        onToast(`Scan Opname +1: ${found.sku} — ${found.name}`, 'success');
      },
    });
    controller.attach();
    return () => controller.detach();
  }, [isAdmin, subTab, opnameView, products, onBarcodeScanned, onToast]);

  const opnameSummary = useMemo(() => {
    let checkedCount = 0;
    let diffItemCount = 0;
    let totalSelisihQty = 0;
    let totalNilaiSelisih = 0;
    for (const p of products) {
      if (opnameDraft[p.sku] === undefined) continue;
      checkedCount++;
      const fisik = opnameDraft[p.sku];
      const selisih = fisik - p.stock;
      if (selisih !== 0) {
        diffItemCount++;
        totalSelisihQty += selisih;
        totalNilaiSelisih += selisih * p.hargaKulak;
      }
    }
    return { checkedCount, diffItemCount, totalSelisihQty, totalNilaiSelisih };
  }, [products, opnameDraft]);

  const opnameProducts = useMemo(() => {
    const q = opnameSearch.trim().toLowerCase();
    return products.filter((p) => {
      if (opnameOnlyDiff) {
        const fisik = opnameDraft[p.sku];
        if (fisik === undefined || fisik === p.stock) return false;
      }
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.variant.toLowerCase().includes(q)
      );
    });
  }, [products, opnameSearch, opnameOnlyDiff, opnameDraft]);

  const handleSaveStockOpname = () => {
    const itemsToSave = products
      .filter((p) => opnameDraft[p.sku] !== undefined)
      .map((p) => ({
        sku: p.sku,
        stokFisik: Math.max(0, Number(opnameDraft[p.sku]) || 0),
        catatan: (opnameNotes[p.sku] || opnameGlobalNote || 'Stok opname').trim(),
      }));
    if (itemsToSave.length === 0) {
      onToast(
        'Belum ada produk yang dihitung. Isi jumlah Stok Fisik atau scan barcode dulu.',
        'warning'
      );
      return;
    }
    onSubmitStockOpname({ items: itemsToSave });
    setOpnameDraft({});
    setOpnameNotes({});
    setLastOpnameScanSku(null);
  };

  // Auto-generated SKU from Product Name (only when adding new product)
  const effectiveSku = useMemo(() => {
    if (editingSku) return editingSku;
    return generateAutoSkuFromName(newName, products);
  }, [editingSku, newName, products]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (categoryFilter !== 'Semua' && p.category !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.variant.toLowerCase().includes(q)
      );
    });
  }, [products, search, categoryFilter]);

  const openCreateProductModal = () => {
    setEditingSku(null);
    setNewName('');
    setNewCategory(
      categoryFilter !== 'Semua'
        ? categoryFilter
        : availableCategories[0] || 'Atasan'
    );
    setShowInlineCategory(false);
    setNewInlineCategory('');
    setNewVariant(variants[0] || 'All · Cream');
    setShowInlineVariant(false);
    setNewInlineVariant('');
    setNewBarcode('');
    setNewStock(0);
    setNewKulak(0);
    setNewBakul(0);
    setNewEceran(0);
    setNewSwatch(SWATCH_PRESETS[products.length % SWATCH_PRESETS.length]);
    setShowProductModal(true);
  };

  const openDuplicateProductModal = (prod: Product) => {
    setEditingSku(null);
    setNewName(prod.name);
    setNewCategory(prod.category);
    setShowInlineCategory(false);
    setNewInlineCategory('');
    setNewVariant(prod.variant);
    setShowInlineVariant(false);
    setNewInlineVariant('');
    setNewBarcode('');
    setNewStock(0);
    setNewKulak(prod.hargaKulak);
    setNewBakul(prod.hargaBakul);
    setNewEceran(prod.hargaEceran);
    setNewSwatch(prod.swatchColor || SWATCH_PRESETS[0]);
    setShowProductModal(true);
  };

  const openEditProductModal = (prod: Product) => {
    setEditingSku(prod.sku);
    setNewName(prod.name);
    setNewCategory(prod.category);
    setShowInlineCategory(false);
    setNewInlineCategory('');
    setNewVariant(prod.variant);
    setShowInlineVariant(false);
    setNewInlineVariant('');
    setNewBarcode(prod.barcode || '');
    setNewStock(prod.stock);
    setNewKulak(prod.hargaKulak);
    setNewBakul(prod.hargaBakul);
    setNewEceran(prod.hargaEceran);
    setNewSwatch(prod.swatchColor || SWATCH_PRESETS[0]);
    setShowProductModal(true);
  };

  const handleKulakSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!kulakSku || kulakQty <= 0) return;
    let finalSupplier = kulakSupplier.trim();
    if (showInlineSupplier && newInlineSupplier.trim()) {
      finalSupplier = newInlineSupplier.trim();
      onAddSupplier(finalSupplier);
      setKulakSupplier(finalSupplier);
      setNewInlineSupplier('');
      setShowInlineSupplier(false);
    }
    onRecordSupplierKulak({
      sku: kulakSku,
      supplier: finalSupplier || 'Supplier Umum',
      qtyMasuk: kulakQty,
      hargaKulak: kulakPrice,
    });
    setShowKulakModal(false);
  };

  const handleProductSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;

    let finalCategory = newCategory.trim() || availableCategories[0] || 'Atasan';
    if (showInlineCategory && newInlineCategory.trim()) {
      finalCategory = newInlineCategory.trim();
      onAddCategory(finalCategory);
      setNewCategory(finalCategory);
    }

    let finalVariant = newVariant.trim() || 'All Size';
    if (showInlineVariant && newInlineVariant.trim()) {
      finalVariant = newInlineVariant.trim();
      onAddVariant(finalVariant);
      setNewVariant(finalVariant);
    }

    const existing = editingSku
      ? products.find((p) => p.sku === editingSku)
      : undefined;

    const cleanBarcode = newBarcode.trim().toUpperCase();
    const payload: Product = {
      sku: effectiveSku,
      barcode: cleanBarcode || undefined,
      name: newName.trim(),
      category: finalCategory,
      variant: finalVariant,
      stock: existing ? existing.stock : Math.max(0, newStock),
      hargaKulak: Math.max(0, newKulak),
      hargaBakul: Math.max(0, newBakul),
      hargaEceran: Math.max(0, newEceran),
      daysSinceLastSale: existing?.daysSinceLastSale ?? 0,
      swatchColor: newSwatch,
    };

    if (editingSku) {
      onUpdateProduct(payload);
    } else {
      onAddProduct(payload);
    }
    setShowProductModal(false);
  };

  const allFilteredSelected =
    filteredProducts.length > 0 &&
    filteredProducts.every((p) => selectedSkus.includes(p.sku));

  const toggleSelectAllFiltered = () => {
    if (allFilteredSelected) {
      const filteredSet = new Set(filteredProducts.map((p) => p.sku));
      setSelectedSkus((prev) => prev.filter((s) => !filteredSet.has(s)));
    } else {
      const merged = new Set([
        ...selectedSkus,
        ...filteredProducts.map((p) => p.sku),
      ]);
      setSelectedSkus(Array.from(merged));
    }
  };

  const toggleSelectSku = (sku: string) => {
    setSelectedSkus((prev) =>
      prev.includes(sku) ? prev.filter((s) => s !== sku) : [...prev, sku]
    );
  };

  return (
    <div className="h-full flex flex-col bg-[#F7F5F2] overflow-hidden">
      {/* Top Toolbar */}
      <div className="px-6 py-4 bg-white border-b border-slate-200 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="flex p-1 rounded-xl bg-slate-100 text-xs font-bold">
            <button
              onClick={() => setSubTab('master')}
              className={`px-3.5 py-2 rounded-lg transition cursor-pointer ${
                subTab === 'master'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-500'
              }`}
            >
              Master_Produk ({products.length})
            </button>
            <button
              onClick={() => setSubTab('kulak')}
              className={`px-3.5 py-2 rounded-lg transition cursor-pointer ${
                subTab === 'kulak'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-500'
              }`}
            >
              Kulak_Supplier ({supplierLogs.length})
            </button>
            <button
              onClick={() => setSubTab('opname')}
              className={`px-3.5 py-2 rounded-lg transition cursor-pointer flex items-center gap-1.5 ${
                subTab === 'opname'
                  ? 'bg-white text-emerald-800 shadow-xs'
                  : 'text-slate-500'
              }`}
            >
              <ClipboardCheck className="w-3.5 h-3.5" />
              Stok Opname
              {opnameSummary.checkedCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-black">
                  {opnameSummary.checkedCount}
                </span>
              )}
            </button>
            <button
              onClick={() => setSubTab('refdata')}
              className={`px-3.5 py-2 rounded-lg transition cursor-pointer flex items-center gap-1.5 ${
                subTab === 'refdata'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-500'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              Master Data (
              {categories.length +
                variants.length +
                suppliers.length +
                bakuls.length}
              )
            </button>
          </div>

          {!isAdmin && (
            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold">
              <EyeOff className="w-3.5 h-3.5" />
              Mode Kasir: Kolom Harga Kulak (HPP) disembunyikan
            </div>
          )}
        </div>

        <div className="flex items-center gap-2.5">
          {isAdmin && (
            <>
              <button
                onClick={() => {
                  setKulakSku(products[0]?.sku || '');
                  setKulakQty(0);
                  setKulakPrice(0);
                  setKulakSupplier(suppliers[0] || '');
                  setShowInlineSupplier(false);
                  setShowKulakModal(true);
                }}
                className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs cursor-pointer"
              >
                <Truck className="w-4 h-4" />
                Catat Kulak Masuk
              </button>
              <button
                onClick={openCreateProductModal}
                className="px-4 py-2.5 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Tambah Baju Baru
              </button>
            </>
          )}
        </div>
      </div>

      {/* Content */}
      {subTab === 'master' && (
        <div className="flex-1 flex flex-col overflow-hidden p-5 gap-4">
          {/* Search + Category */}
          <div className="flex items-center gap-3 flex-wrap">
            <div className="relative w-72">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari SKU, nama baju, varian..."
                className="w-full pl-9 pr-7 py-2 rounded-xl bg-white border border-slate-200 text-xs focus:border-rose-500 focus:outline-none"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <div className="flex-1 flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {['Semua', ...availableCategories].map((cat) => {
                const count =
                  cat === 'Semua'
                    ? products.length
                    : products.filter((p) => p.category === cat).length;
                const active = categoryFilter === cat;
                return (
                  <button
                    key={cat}
                    onClick={() => setCategoryFilter(cat)}
                    className={`px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer whitespace-nowrap flex items-center gap-1.5 transition ${
                      active
                        ? 'bg-slate-900 text-white'
                        : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <span>{cat}</span>
                    <span
                      className={`text-[10px] font-bold px-1.5 rounded-full ${
                        active
                          ? 'bg-white/20 text-white'
                          : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    setRefDataInitialSection('categories');
                    setSubTab('refdata');
                  }}
                  className="px-3 py-1.5 rounded-full text-xs font-bold bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-900 whitespace-nowrap flex items-center gap-1 cursor-pointer transition"
                  title="Tambah, edit, urutkan, atau hapus kategori produk"
                >
                  <FolderKanban className="w-3.5 h-3.5" />
                  Kelola Kategori
                </button>
              )}
            </div>
          </div>

          {/* Bulk Action Bar (when Admin selects 1+ products) */}
          {isAdmin && selectedSkus.length > 0 && (
            <div className="px-4 py-2.5 rounded-2xl bg-slate-900 text-white flex items-center justify-between gap-3 flex-wrap shadow-md">
              <div className="flex items-center gap-2 text-xs font-bold">
                <span className="px-2 py-0.5 rounded-lg bg-rose-600 text-white font-black">
                  {selectedSkus.length}
                </span>
                <span>produk dipilih</span>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <div className="flex items-center gap-1.5 bg-white/10 rounded-xl px-2.5 py-1">
                  <span className="text-[11px] text-slate-300 font-semibold">
                    Pindah kategori:
                  </span>
                  <select
                    value={bulkTargetCategory}
                    onChange={(e) => setBulkTargetCategory(e.target.value)}
                    className="bg-slate-800 text-white text-xs font-bold px-2 py-1 rounded-lg border border-slate-700 focus:outline-none"
                  >
                    {availableCategories.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => {
                      onBulkSetCategory(selectedSkus, bulkTargetCategory);
                      setSelectedSkus([]);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold cursor-pointer"
                  >
                    Terapkan
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    setProductDeleteTarget({ mode: 'bulk', skus: selectedSkus })
                  }
                  className="px-3 py-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Hapus ({selectedSkus.length})
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedSkus([])}
                  className="px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-slate-200 text-xs font-bold cursor-pointer"
                >
                  Batal
                </button>
              </div>
            </div>
          )}

          {/* Master_Produk Table */}
          <div className="flex-1 bg-white rounded-2xl border border-slate-200 overflow-auto shadow-xs">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200 sticky top-0 z-10">
                <tr>
                  {isAdmin && (
                    <th className="py-3 pl-4 pr-1 w-9">
                      <input
                        type="checkbox"
                        checked={allFilteredSelected}
                        onChange={toggleSelectAllFiltered}
                        title="Pilih semua produk yang tampil"
                        className="rounded border-slate-300 text-rose-600 cursor-pointer"
                      />
                    </th>
                  )}
                  <th className="py-3 px-4 font-bold">Kode_SKU</th>
                  <th className="py-3 px-4 font-bold">Nama_Baju &amp; Varian</th>
                  <th className="py-3 px-3 font-bold">Kategori</th>
                  <th className="py-3 px-3 font-bold text-center">
                    Stok_Tersedia
                  </th>
                  <th className="py-3 px-3 font-bold text-right">
                    Harga_Kulak
                  </th>
                  <th className="py-3 px-3 font-bold text-right">
                    Harga_Bakul
                  </th>
                  <th className="py-3 px-3 font-bold text-right">
                    Harga_Eceran
                  </th>
                  <th className="py-3 px-4 font-bold text-right">
                    Kode_Seri
                  </th>
                  {isAdmin && (
                    <th className="py-3 px-3 font-bold text-center">Aksi</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredProducts.length === 0 ? (
                  <tr>
                    <td
                      colSpan={isAdmin ? 10 : 8}
                      className="py-12 text-center text-slate-400"
                    >
                      Tidak ada produk yang cocok dengan filter pencarian.
                    </td>
                  </tr>
                ) : (
                  filteredProducts.map((p) => {
                    const isChecked = selectedSkus.includes(p.sku);
                    return (
                      <tr
                        key={p.sku}
                        className={`transition ${
                          isChecked ? 'bg-rose-50/60' : 'hover:bg-slate-50/80'
                        }`}
                      >
                        {isAdmin && (
                          <td className="py-3 pl-4 pr-1">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() => toggleSelectSku(p.sku)}
                              className="rounded border-slate-300 text-rose-600 cursor-pointer"
                            />
                          </td>
                        )}
                        <td className="py-3 px-4 font-mono font-bold text-slate-800">
                          <div>{p.sku}</div>
                          {p.barcode && (
                            <div className="text-[10px] font-normal text-slate-400">
                              {p.barcode}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2">
                            <span
                              className="w-3 h-3 rounded-full border border-black/15 shrink-0"
                              style={{ backgroundColor: p.swatchColor }}
                            />
                            <div>
                              <div className="font-bold text-slate-900">
                                {p.name}
                              </div>
                              <div className="text-[11px] text-slate-500">
                                {p.variant}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-3 text-slate-600">
                          {isAdmin ? (
                            <select
                              value={p.category}
                              onChange={(e) =>
                                onBulkSetCategory([p.sku], e.target.value)
                              }
                              title="Ubah kategori produk langsung"
                              className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-amber-50 border border-transparent hover:border-amber-300 text-[11px] font-bold text-slate-700 cursor-pointer focus:border-amber-500 focus:bg-white focus:outline-none max-w-[140px]"
                            >
                              {availableCategories.map((c) => (
                                <option key={c} value={c}>
                                  {c}
                                </option>
                              ))}
                            </select>
                          ) : (
                            p.category
                          )}
                        </td>
                        <td className="py-3 px-3 text-center">
                          <span
                            className={`px-2.5 py-0.5 rounded-full font-extrabold tabular-nums ${
                              p.stock <= 10
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-emerald-50 text-emerald-700'
                            }`}
                          >
                            {p.stock} pcs
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums">
                          {isAdmin ? (
                            <span className="font-bold text-amber-800">
                              {formatRupiah(p.hargaKulak)}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-slate-400 italic">
                              <Lock className="w-3 h-3" /> Tersembunyi
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right font-bold text-indigo-700 tabular-nums">
                          {formatRupiah(p.hargaBakul)}
                        </td>
                        <td className="py-3 px-3 text-right font-extrabold text-slate-900 tabular-nums">
                          {formatRupiah(p.hargaEceran)}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <span className="font-mono font-extrabold px-2 py-1 rounded-lg bg-slate-900 text-amber-300 text-[11px]">
                            {getFullEncryptedSku(p, config.bakulCode)}
                          </span>
                        </td>
                        {isAdmin && (
                          <td className="py-3 px-3 text-center">
                            <div className="inline-flex items-center gap-1">
                              <button
                                onClick={() => openEditProductModal(p)}
                                className="p-1.5 rounded-lg bg-slate-100 hover:bg-amber-100 text-slate-600 hover:text-amber-800 cursor-pointer"
                                title="Edit produk"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => openDuplicateProductModal(p)}
                                className="p-1.5 rounded-lg bg-slate-100 hover:bg-sky-100 text-slate-600 hover:text-sky-800 cursor-pointer"
                                title="Duplikat sebagai varian/warna baru"
                              >
                                <Copy className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() =>
                                  setProductDeleteTarget({
                                    mode: 'single',
                                    product: p,
                                  })
                                }
                                className="p-1.5 rounded-lg bg-slate-100 hover:bg-red-100 text-slate-500 hover:text-red-700 cursor-pointer"
                                title="Hapus produk"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'kulak' && (
        <div className="flex-1 p-5 overflow-auto">
          {!isAdmin ? (
            <div className="h-full bg-white rounded-2xl border border-slate-200 flex flex-col items-center justify-center text-center p-8">
              <Lock className="w-10 h-10 text-amber-500 mb-3" />
              <h3 className="font-bold text-slate-900">
                Log Kulak Supplier Khusus Admin
              </h3>
              <p className="text-xs text-slate-500 mt-1 max-w-sm">
                Data harga modal kulak dan total modal supplier disembunyikan
                dari akun Kasir sesuai kebijakan akses toko.
              </p>
            </div>
          ) : (
            <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-4 font-bold">ID_Kulak</th>
                    <th className="py-3 px-4 font-bold">Tanggal</th>
                    <th className="py-3 px-4 font-bold">Supplier</th>
                    <th className="py-3 px-4 font-bold">Produk</th>
                    <th className="py-3 px-3 font-bold text-center">
                      Qty_Masuk
                    </th>
                    <th className="py-3 px-3 font-bold text-right">
                      Harga_Kulak
                    </th>
                    <th className="py-3 px-4 font-bold text-right">
                      Total_Modal
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {supplierLogs.map((log) => (
                    <tr key={log.idKulak} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-mono font-bold text-slate-700">
                        {log.idKulak}
                      </td>
                      <td className="py-3 px-4 text-slate-500">{log.tanggal}</td>
                      <td className="py-3 px-4 font-semibold text-slate-800">
                        {log.supplier}
                      </td>
                      <td className="py-3 px-4">
                        <span className="font-mono font-bold mr-1.5">
                          {log.sku}
                        </span>
                        {log.namaBaju}
                      </td>
                      <td className="py-3 px-3 text-center font-extrabold text-emerald-700">
                        +{log.qtyMasuk}
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums">
                        {formatRupiah(log.hargaKulak)}
                      </td>
                      <td className="py-3 px-4 text-right font-extrabold text-slate-900 tabular-nums">
                        {formatRupiah(log.totalModal)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* STOK OPNAME SUB-TAB (ADMIN AUDIT STOK FISIK + SCAN HID + 2-WAY SYNC) */}
      {subTab === 'opname' && (
        <div className="flex-1 flex flex-col overflow-hidden p-5 gap-4">
          {!isAdmin ? (
            <div className="h-full bg-white rounded-2xl border border-slate-200 flex flex-col items-center justify-center text-center p-8">
              <Lock className="w-10 h-10 text-amber-500 mb-3" />
              <h3 className="font-bold text-slate-900">
                Stok Opname Khusus Admin
              </h3>
              <p className="text-xs text-slate-500 mt-1 max-w-sm">
                Penyesuaian stok fisik &amp; audit selisih nilai modal hanya
                dapat dilakukan menggunakan akun Admin.
              </p>
            </div>
          ) : (
            <>
              {/* Top Opname Bar */}
              <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-3">
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <div className="flex items-center gap-2">
                    <div className="flex p-1 rounded-xl bg-slate-100 text-xs font-bold">
                      <button
                        onClick={() => setOpnameView('input')}
                        className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 cursor-pointer transition ${
                          opnameView === 'input'
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-500'
                        }`}
                      >
                        <ClipboardCheck className="w-3.5 h-3.5 text-emerald-600" />
                        Hitung Opname Baru
                      </button>
                      <button
                        onClick={() => setOpnameView('history')}
                        className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 cursor-pointer transition ${
                          opnameView === 'history'
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-500'
                        }`}
                      >
                        <History className="w-3.5 h-3.5 text-slate-600" />
                        Riwayat Opname ({stockOpnameLogs.length})
                      </button>
                    </div>

                    {opnameView === 'input' && (
                      <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 text-white text-[11px] font-bold">
                        <Barcode className="w-3.5 h-3.5 text-emerald-400" />
                        Scan HID = +1 Fisik
                      </div>
                    )}
                  </div>

                  {opnameView === 'input' && (
                    <div className="flex items-center gap-2 flex-wrap">
                      <div className="px-3 py-1.5 rounded-xl bg-slate-100 text-xs font-bold text-slate-700">
                        Dihitung:{' '}
                        <span className="text-slate-950">
                          {opnameSummary.checkedCount} SKU
                        </span>
                      </div>
                      <div
                        className={`px-3 py-1.5 rounded-xl text-xs font-extrabold ${
                          opnameSummary.totalSelisihQty > 0
                            ? 'bg-emerald-100 text-emerald-800'
                            : opnameSummary.totalSelisihQty < 0
                            ? 'bg-red-100 text-red-800'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        Selisih:{' '}
                        {opnameSummary.totalSelisihQty > 0 ? '+' : ''}
                        {opnameSummary.totalSelisihQty} pcs (
                        {opnameSummary.totalNilaiSelisih > 0 ? '+' : ''}
                        {formatRupiah(opnameSummary.totalNilaiSelisih)})
                      </div>
                      {opnameSummary.checkedCount > 0 && (
                        <button
                          onClick={() => {
                            setOpnameDraft({});
                            setOpnameNotes({});
                            setLastOpnameScanSku(null);
                          }}
                          className="px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          Reset
                        </button>
                      )}
                      <button
                        onClick={handleSaveStockOpname}
                        disabled={opnameSummary.checkedCount === 0}
                        className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 text-white text-xs font-extrabold flex items-center gap-1.5 shadow-xs cursor-pointer"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        Simpan Stok Opname ({opnameSummary.checkedCount} SKU)
                      </button>
                    </div>
                  )}
                </div>

                {opnameView === 'input' && (
                  <div className="flex items-center gap-3 flex-wrap pt-2 border-t border-slate-100">
                    <div className="relative w-72">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={opnameSearch}
                        onChange={(e) => setOpnameSearch(e.target.value)}
                        placeholder="Cari SKU, nama baju, varian..."
                        className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs focus:border-emerald-500 focus:bg-white focus:outline-none"
                      />
                    </div>
                    <input
                      type="text"
                      value={opnameGlobalNote}
                      onChange={(e) => setOpnameGlobalNote(e.target.value)}
                      placeholder="Catatan umum opname (cth: Opname mingguan)"
                      className="flex-1 min-w-[200px] px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs focus:border-emerald-500 focus:bg-white focus:outline-none"
                    />
                    <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={opnameOnlyDiff}
                        onChange={(e) => setOpnameOnlyDiff(e.target.checked)}
                        className="rounded border-slate-300 text-emerald-600"
                      />
                      Hanya yg berselisih ({opnameSummary.diffItemCount})
                    </label>
                  </div>
                )}
              </div>

              {opnameView === 'input' ? (
                <div className="flex-1 bg-white rounded-2xl border border-slate-200 overflow-auto shadow-xs">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-slate-500 border-b border-slate-200 sticky top-0 z-10">
                      <tr>
                        <th className="py-3 px-4 font-bold">SKU &amp; Produk</th>
                        <th className="py-3 px-3 font-bold text-center">
                          Stok Sistem
                        </th>
                        <th className="py-3 px-3 font-bold text-center">
                          Stok Fisik (Hasil Hitung)
                        </th>
                        <th className="py-3 px-3 font-bold text-center">
                          Selisih
                        </th>
                        <th className="py-3 px-3 font-bold text-right">
                          Dampak Modal
                        </th>
                        <th className="py-3 px-4 font-bold">
                          Catatan Item (Opsional)
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {opnameProducts.map((p) => {
                        const hasInput = opnameDraft[p.sku] !== undefined;
                        const fisikVal = hasInput ? opnameDraft[p.sku] : p.stock;
                        const selisih = hasInput ? fisikVal - p.stock : 0;
                        const nilaiSelisih = selisih * p.hargaKulak;
                        const isLastScanned = lastOpnameScanSku === p.sku;

                        return (
                          <tr
                            key={p.sku}
                            className={`transition ${
                              isLastScanned
                                ? 'bg-emerald-50/80'
                                : hasInput && selisih !== 0
                                ? 'bg-amber-50/50'
                                : hasInput
                                ? 'bg-slate-50/60'
                                : 'hover:bg-slate-50/80'
                            }`}
                          >
                            <td className="py-2.5 px-4">
                              <div className="flex items-center gap-2">
                                <span
                                  className="w-3 h-3 rounded-full border border-black/15 shrink-0"
                                  style={{ backgroundColor: p.swatchColor }}
                                />
                                <div>
                                  <div className="font-bold text-slate-900">
                                    <span className="font-mono text-rose-700 mr-1.5">
                                      {p.sku}
                                    </span>
                                    {p.name}
                                  </div>
                                  <div className="text-[11px] text-slate-500">
                                    {p.variant} · HPP {formatRupiah(p.hargaKulak)}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td className="py-2.5 px-3 text-center font-extrabold text-slate-700 tabular-nums">
                              {p.stock} pcs
                            </td>
                            <td className="py-2.5 px-3">
                              <div className="flex items-center justify-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setOpnameDraft((prev) => ({
                                      ...prev,
                                      [p.sku]: Math.max(
                                        0,
                                        (prev[p.sku] ?? p.stock) - 1
                                      ),
                                    }))
                                  }
                                  className="w-7 h-7 rounded-lg border border-slate-200 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
                                >
                                  <Minus className="w-3.5 h-3.5" />
                                </button>
                                <input
                                  type="number"
                                  min={0}
                                  value={hasInput ? opnameDraft[p.sku] : ''}
                                  placeholder={String(p.stock)}
                                  onChange={(e) => {
                                    const raw = e.target.value;
                                    if (raw === '') {
                                      setOpnameDraft((prev) => {
                                        const next = { ...prev };
                                        delete next[p.sku];
                                        return next;
                                      });
                                      return;
                                    }
                                    setOpnameDraft((prev) => ({
                                      ...prev,
                                      [p.sku]: Math.max(0, Number(raw) || 0),
                                    }));
                                  }}
                                  className={`w-16 text-center py-1 rounded-lg border font-extrabold tabular-nums focus:outline-none ${
                                    hasInput
                                      ? 'border-emerald-500 bg-white text-slate-950'
                                      : 'border-slate-200 bg-slate-50 text-slate-500'
                                  }`}
                                />
                                <button
                                  type="button"
                                  onClick={() =>
                                    setOpnameDraft((prev) => ({
                                      ...prev,
                                      [p.sku]: (prev[p.sku] ?? p.stock) + 1,
                                    }))
                                  }
                                  className="w-7 h-7 rounded-lg bg-emerald-100 hover:bg-emerald-200 text-emerald-900 flex items-center justify-center cursor-pointer"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setOpnameDraft((prev) => ({
                                      ...prev,
                                      [p.sku]: p.stock,
                                    }))
                                  }
                                  title="Tandai cocok dengan stok sistem"
                                  className="px-2 h-7 rounded-lg bg-slate-100 hover:bg-emerald-100 text-slate-600 hover:text-emerald-800 text-[10px] font-bold flex items-center gap-0.5 cursor-pointer"
                                >
                                  <Check className="w-3 h-3" /> Cocok
                                </button>
                              </div>
                            </td>
                            <td className="py-2.5 px-3 text-center">
                              {!hasInput ? (
                                <span className="text-[11px] text-slate-400">
                                  Belum diisi
                                </span>
                              ) : selisih === 0 ? (
                                <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-extrabold text-[10px]">
                                  0 (Cocok)
                                </span>
                              ) : (
                                <span
                                  className={`px-2 py-0.5 rounded-full font-extrabold text-[10px] ${
                                    selisih > 0
                                      ? 'bg-sky-100 text-sky-800'
                                      : 'bg-red-100 text-red-800'
                                  }`}
                                >
                                  {selisih > 0 ? `+${selisih}` : selisih} pcs
                                </span>
                              )}
                            </td>
                            <td
                              className={`py-2.5 px-3 text-right font-extrabold tabular-nums ${
                                nilaiSelisih > 0
                                  ? 'text-sky-700'
                                  : nilaiSelisih < 0
                                  ? 'text-red-700'
                                  : 'text-slate-400'
                              }`}
                            >
                              {hasInput && selisih !== 0
                                ? `${nilaiSelisih > 0 ? '+' : ''}${formatRupiah(
                                    nilaiSelisih
                                  )}`
                                : '-'}
                            </td>
                            <td className="py-2.5 px-4">
                              <input
                                type="text"
                                value={opnameNotes[p.sku] || ''}
                                onChange={(e) =>
                                  setOpnameNotes((prev) => ({
                                    ...prev,
                                    [p.sku]: e.target.value,
                                  }))
                                }
                                placeholder="cth: selip rak / reject"
                                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-[11px] focus:border-emerald-500 focus:outline-none"
                              />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="flex-1 bg-white rounded-2xl border border-slate-200 overflow-auto shadow-xs">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-slate-500 border-b border-slate-200 sticky top-0 z-10">
                      <tr>
                        <th className="py-3 px-4 font-bold">ID_Opname</th>
                        <th className="py-3 px-3 font-bold">Tanggal</th>
                        <th className="py-3 px-3 font-bold">Petugas</th>
                        <th className="py-3 px-3 font-bold">Produk</th>
                        <th className="py-3 px-3 font-bold text-center">
                          Sistem → Fisik
                        </th>
                        <th className="py-3 px-3 font-bold text-center">
                          Selisih
                        </th>
                        <th className="py-3 px-3 font-bold text-right">
                          Nilai Selisih
                        </th>
                        <th className="py-3 px-4 font-bold">Catatan</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {stockOpnameLogs.length === 0 ? (
                        <tr>
                          <td
                            colSpan={8}
                            className="py-10 text-center text-slate-400"
                          >
                            Belum ada riwayat stok opname.
                          </td>
                        </tr>
                      ) : (
                        stockOpnameLogs.map((o) => (
                          <tr key={o.idOpname} className="hover:bg-slate-50">
                            <td className="py-2.5 px-4 font-mono font-bold text-slate-700">
                              {o.idOpname}
                            </td>
                            <td className="py-2.5 px-3 text-slate-500">
                              {o.tanggal}
                            </td>
                            <td className="py-2.5 px-3 font-semibold text-slate-700">
                              {o.petugas}
                            </td>
                            <td className="py-2.5 px-3">
                              <span className="font-mono font-bold mr-1.5">
                                {o.sku}
                              </span>
                              {o.namaBaju}
                            </td>
                            <td className="py-2.5 px-3 text-center font-mono tabular-nums">
                              {o.stokSistem} → <strong>{o.stokFisik}</strong>
                            </td>
                            <td className="py-2.5 px-3 text-center">
                              <span
                                className={`px-2 py-0.5 rounded-full font-extrabold text-[10px] ${
                                  o.selisih > 0
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : o.selisih < 0
                                    ? 'bg-red-100 text-red-800'
                                    : 'bg-slate-100 text-slate-600'
                                }`}
                              >
                                {o.selisih > 0 ? `+${o.selisih}` : o.selisih}
                              </span>
                            </td>
                            <td
                              className={`py-2.5 px-3 text-right font-extrabold tabular-nums ${
                                o.nilaiSelisih > 0
                                  ? 'text-emerald-700'
                                  : o.nilaiSelisih < 0
                                  ? 'text-red-700'
                                  : 'text-slate-500'
                              }`}
                            >
                              {o.nilaiSelisih > 0 ? '+' : ''}
                              {formatRupiah(o.nilaiSelisih)}
                            </td>
                            <td className="py-2.5 px-4 text-slate-600">
                              {o.catatan || '-'}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* 4TH SUB-TAB: MASTER DATA (FULL CRUD KATEGORI, VARIAN, SUPPLIER, BAKUL — SYNCED 2-WAY!) */}
      {subTab === 'refdata' && (
        <MasterDataManager
          isAdmin={isAdmin}
          initialSection={refDataInitialSection}
          products={products}
          categories={availableCategories}
          variants={variants}
          suppliers={suppliers}
          bakuls={bakuls}
          transactions={transactions}
          consignments={consignments}
          supplierLogs={supplierLogs}
          onAddCategory={onAddCategory}
          onRenameCategory={onRenameCategory}
          onDeleteCategory={onDeleteCategory}
          onReorderCategories={onReorderCategories}
          onBulkSetCategory={onBulkSetCategory}
          onAddVariant={onAddVariant}
          onRenameVariant={onRenameVariant}
          onDeleteVariant={onDeleteVariant}
          onAddSupplier={onAddSupplier}
          onRenameSupplier={onRenameSupplier}
          onDeleteSupplier={onDeleteSupplier}
          onAddBakul={onAddBakul}
          onRenameBakul={onRenameBakul}
          onDeleteBakul={onDeleteBakul}
        />
      )}

      {/* Modal: Record Kulak Supplier */}
      {showKulakModal && (
        <div
          onClick={() => setShowKulakModal(false)}
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-3xl w-full max-w-md shadow-2xl overflow-hidden"
          >
            <div className="px-6 py-4 bg-emerald-50 border-b border-emerald-200 flex items-center justify-between">
              <div className="flex items-center gap-2 font-bold text-emerald-950">
                <PackagePlus className="w-5 h-5 text-emerald-600" />
                Catat Barang Masuk (Kulak_Supplier)
              </div>
              <button
                onClick={() => setShowKulakModal(false)}
                className="p-1 rounded-lg hover:bg-emerald-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleKulakSubmit} className="p-6 space-y-4 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Pilih Produk
                </label>
                <select
                  value={kulakSku}
                  onChange={(e) => {
                    const sku = e.target.value;
                    setKulakSku(sku);
                    setKulakPrice(0);
                  }}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 font-semibold"
                >
                  {products.map((p) => (
                    <option key={p.sku} value={p.sku}>
                      {p.sku} — {p.name} (Stok: {p.stock})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-bold text-slate-700">
                    Nama Supplier
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowInlineSupplier((v) => !v)}
                    className="text-[11px] font-bold text-emerald-700 hover:underline cursor-pointer"
                  >
                    {showInlineSupplier ? 'Pilih dari daftar' : '+ Supplier Baru'}
                  </button>
                </div>
                {showInlineSupplier ? (
                  <input
                    type="text"
                    value={newInlineSupplier}
                    onChange={(e) => setNewInlineSupplier(e.target.value)}
                    placeholder="Ketik nama supplier baru..."
                    className="w-full px-3 py-2.5 rounded-xl border border-emerald-400 bg-emerald-50/30 font-semibold focus:outline-none"
                    required
                  />
                ) : (
                  <select
                    value={kulakSupplier}
                    onChange={(e) => setKulakSupplier(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 font-semibold"
                  >
                    {suppliers.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Qty Masuk (pcs)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={kulakQty === 0 ? '' : String(kulakQty)}
                    placeholder="0"
                    onChange={(e) => {
                      const digits = e.target.value.replace(/\D/g, '');
                      setKulakQty(digits ? Number(digits) : 0);
                    }}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 font-bold tabular-nums focus:border-emerald-500 focus:outline-none"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-bold text-slate-700">
                      Harga Kulak / pcs
                    </label>
                    {(() => {
                      const selectedProd = products.find(
                        (p) => p.sku === kulakSku
                      );
                      if (!selectedProd || selectedProd.hargaKulak <= 0)
                        return null;
                      return (
                        <button
                          type="button"
                          onClick={() => setKulakPrice(selectedProd.hargaKulak)}
                          className="text-[10px] font-bold text-emerald-700 hover:underline cursor-pointer"
                          title="Pakai harga kulak terakhir"
                        >
                          Lama: {formatRupiah(selectedProd.hargaKulak)}
                        </button>
                      );
                    })()}
                  </div>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={kulakPrice === 0 ? '' : String(kulakPrice)}
                    placeholder="0"
                    onChange={(e) => {
                      const digits = e.target.value.replace(/\D/g, '');
                      setKulakPrice(digits ? Number(digits) : 0);
                    }}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 font-bold tabular-nums focus:border-emerald-500 focus:outline-none"
                  />
                </div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex justify-between font-bold text-sm">
                <span>Total Modal</span>
                <span>{formatRupiah(kulakQty * kulakPrice)}</span>
              </div>
              <button
                type="submit"
                disabled={!kulakSku || kulakQty <= 0}
                className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 text-white font-bold text-sm cursor-pointer"
              >
                Simpan &amp; Tambah Stok Otomatis
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Add or Edit Product (Auto-SKU from Product Name!) */}
      {showProductModal && (
        <div
          onClick={() => setShowProductModal(false)}
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-3xl w-full max-w-lg shadow-2xl overflow-hidden"
          >
            <div className="px-6 py-4 bg-rose-50 border-b border-rose-200 flex items-center justify-between">
              <div className="font-bold text-rose-950">
                {editingSku
                  ? `Edit Produk (${editingSku})`
                  : 'Tambah Model Baju Baru (SKU Otomatis)'}
              </div>
              <button
                onClick={() => setShowProductModal(false)}
                className="p-1 rounded-lg hover:bg-rose-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form
              onSubmit={handleProductSubmit}
              className="p-6 space-y-3.5 text-xs"
            >
              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label className="block font-bold text-slate-700 mb-1">
                    Nama Baju
                  </label>
                  <input
                    type="text"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="cth: Gamis Crinkle Premium"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 font-semibold focus:border-rose-500 focus:outline-none"
                    required
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    SKU {editingSku ? '(Tetap)' : '(Auto)'}
                  </label>
                  <div className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-100 font-mono font-black text-slate-900 text-center">
                    {effectiveSku}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-bold text-slate-700">Kategori</label>
                    <button
                      type="button"
                      onClick={() => setShowInlineCategory((v) => !v)}
                      className="text-[10px] font-bold text-amber-700 hover:underline cursor-pointer"
                    >
                      {showInlineCategory ? 'Pilih' : '+ Baru'}
                    </button>
                  </div>
                  {showInlineCategory ? (
                    <input
                      type="text"
                      value={newInlineCategory}
                      onChange={(e) => setNewInlineCategory(e.target.value)}
                      placeholder="cth: Gamis"
                      className="w-full px-2.5 py-2 rounded-xl border border-amber-400 bg-amber-50/40 font-semibold focus:outline-none"
                      required
                    />
                  ) : (
                    <select
                      value={newCategory}
                      onChange={(e) => setNewCategory(e.target.value)}
                      className="w-full px-2.5 py-2 rounded-xl border border-slate-300 font-semibold"
                    >
                      {!availableCategories.includes(newCategory) &&
                        newCategory && (
                          <option value={newCategory}>{newCategory}</option>
                        )}
                      {availableCategories.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-bold text-slate-700">Varian</label>
                    <button
                      type="button"
                      onClick={() => setShowInlineVariant((v) => !v)}
                      className="text-[10px] font-bold text-rose-700 hover:underline cursor-pointer"
                    >
                      {showInlineVariant ? 'Pilih' : '+ Baru'}
                    </button>
                  </div>
                  {showInlineVariant ? (
                    <input
                      type="text"
                      value={newInlineVariant}
                      onChange={(e) => setNewInlineVariant(e.target.value)}
                      placeholder="cth: L · Lilac"
                      className="w-full px-2.5 py-2 rounded-xl border border-rose-400 bg-rose-50/30 font-semibold"
                      required
                    />
                  ) : (
                    <select
                      value={newVariant}
                      onChange={(e) => setNewVariant(e.target.value)}
                      className="w-full px-2.5 py-2 rounded-xl border border-slate-300 font-semibold"
                    >
                      {!variants.includes(newVariant) && newVariant && (
                        <option value={newVariant}>{newVariant}</option>
                      )}
                      {variants.map((v) => (
                        <option key={v} value={v}>
                          {v}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {editingSku ? 'Stok Saat Ini' : 'Stok Awal'}
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    disabled={Boolean(editingSku)}
                    value={
                      editingSku
                        ? String(newStock)
                        : newStock === 0
                        ? ''
                        : String(newStock)
                    }
                    placeholder="0"
                    onChange={(e) => {
                      const digits = e.target.value.replace(/\D/g, '');
                      setNewStock(digits ? Number(digits) : 0);
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 font-bold tabular-nums disabled:bg-slate-100 disabled:text-slate-500 focus:border-rose-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-amber-800 mb-1">
                    Harga Kulak (HPP)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={newKulak === 0 ? '' : String(newKulak)}
                    placeholder="0"
                    onChange={(e) => {
                      const digits = e.target.value.replace(/\D/g, '');
                      setNewKulak(digits ? Number(digits) : 0);
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-amber-300 font-bold tabular-nums focus:border-amber-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-bold text-indigo-800 mb-1">
                    Harga Bakul
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={newBakul === 0 ? '' : String(newBakul)}
                    placeholder="0"
                    onChange={(e) => {
                      const digits = e.target.value.replace(/\D/g, '');
                      setNewBakul(digits ? Number(digits) : 0);
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-indigo-300 font-bold tabular-nums focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-bold text-rose-800 mb-1">
                    Harga Eceran
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={newEceran === 0 ? '' : String(newEceran)}
                    placeholder="0"
                    onChange={(e) => {
                      const digits = e.target.value.replace(/\D/g, '');
                      setNewEceran(digits ? Number(digits) : 0);
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-rose-300 font-bold tabular-nums focus:border-rose-500 focus:outline-none"
                  />
                </div>
              </div>

              {/* Live Profit Margin Indicator + Optional External Barcode */}
              <div className="grid grid-cols-2 gap-3 items-center">
                <div
                  className={`px-3 py-2 rounded-xl border text-[11px] flex flex-col gap-0.5 ${
                    (newBakul > 0 || newEceran > 0) &&
                    (newEceran <= newBakul || newBakul < newKulak)
                      ? 'bg-red-50 border-red-200 text-red-800'
                      : 'bg-emerald-50/60 border-emerald-200 text-emerald-900'
                  }`}
                >
                  <div className="flex justify-between font-bold">
                    <span>Laba Bakul:</span>
                    <span className="tabular-nums">
                      {formatRupiah(newBakul - newKulak)}
                    </span>
                  </div>
                  <div className="flex justify-between font-bold">
                    <span>Laba Eceran:</span>
                    <span className="tabular-nums">
                      {formatRupiah(newEceran - newKulak)}
                    </span>
                  </div>
                  {(newBakul > 0 || newEceran > 0) && newEceran <= newBakul && (
                    <div className="text-[10px] font-extrabold text-red-700 mt-0.5">
                      Peringatan: Harga Eceran ≤ Harga Bakul!
                    </div>
                  )}
                </div>
                <div>
                  <label className="block font-bold text-slate-600 mb-1 text-[11px]">
                    Barcode Pabrik (Opsional)
                  </label>
                  <input
                    type="text"
                    value={newBarcode}
                    onChange={(e) => setNewBarcode(e.target.value)}
                    placeholder="EAN-13 / Code128..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-mono text-xs focus:bg-white focus:border-slate-400 focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] font-bold text-slate-500 mr-1">
                    Warna:
                  </span>
                  {SWATCH_PRESETS.map((hex) => (
                    <button
                      type="button"
                      key={hex}
                      onClick={() => setNewSwatch(hex)}
                      className={`w-5 h-5 rounded-full border cursor-pointer ${
                        newSwatch === hex
                          ? 'ring-2 ring-rose-600 ring-offset-1 border-white'
                          : 'border-black/20'
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
                <span className="font-mono font-extrabold text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-lg text-[11px]">
                  {effectiveSku}-
                  {encryptBakulPrice(newBakul, config.bakulCode, effectiveSku)}
                </span>
              </div>

              <button
                type="submit"
                className="w-full py-3 rounded-xl bg-rose-700 hover:bg-rose-800 text-white font-bold text-sm cursor-pointer"
              >
                {editingSku
                  ? 'Simpan Perubahan (Sync 2-Arah)'
                  : 'Simpan Produk & Sync ke Sheets'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Confirm Delete Single or Bulk Products */}
      {productDeleteTarget && (
        <div
          onClick={() => setProductDeleteTarget(null)}
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-3xl w-full max-w-md shadow-2xl overflow-hidden"
          >
            <div className="px-6 py-4 bg-red-50 border-b border-red-200 flex items-center justify-between">
              <div className="flex items-center gap-2 font-extrabold text-red-950 text-sm">
                <AlertTriangle className="w-5 h-5 text-red-600" />
                {productDeleteTarget.mode === 'single'
                  ? 'Hapus Produk dari Master?'
                  : `Hapus ${productDeleteTarget.skus.length} Produk Terpilih?`}
              </div>
              <button
                onClick={() => setProductDeleteTarget(null)}
                className="p-1 rounded-lg hover:bg-red-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-4 text-xs">
              {productDeleteTarget.mode === 'single' ? (
                <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-1">
                  <div className="font-extrabold text-slate-900 text-sm">
                    <span className="font-mono text-rose-700 mr-1.5">
                      {productDeleteTarget.product.sku}
                    </span>
                    {productDeleteTarget.product.name}
                  </div>
                  <div className="text-slate-600">
                    {productDeleteTarget.product.category} ·{' '}
                    {productDeleteTarget.product.variant} · Sisa stok:{' '}
                    <strong>{productDeleteTarget.product.stock} pcs</strong>
                  </div>
                </div>
              ) : (
                <p className="text-slate-700 leading-relaxed">
                  Anda akan menghapus{' '}
                  <strong>{productDeleteTarget.skus.length} produk</strong>{' '}
                  sekaligus dari <span className="font-mono">Master_Produk</span>{' '}
                  dan menyinkronkan penghapusan ke Google Sheets.
                </p>
              )}
              <p className="text-[11px] text-slate-500">
                Riwayat transaksi &amp; konsinyasi sebelumnya tetap aman dan
                tidak terhapus.
              </p>
              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setProductDeleteTarget(null)}
                  className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (productDeleteTarget.mode === 'single') {
                      onDeleteProduct(productDeleteTarget.product.sku);
                    } else {
                      onBulkDeleteProducts(productDeleteTarget.skus);
                      setSelectedSkus([]);
                    }
                    setProductDeleteTarget(null);
                  }}
                  className="px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white font-extrabold flex items-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Ya, Hapus Permanen
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
