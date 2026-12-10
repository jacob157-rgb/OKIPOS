import React, { useMemo, useState } from 'react';
import {
  EyeOff,
  Layers,
  Lock,
  PackagePlus,
  Pencil,
  Plus,
  Search,
  Store,
  Tag,
  Truck,
  Users,
  X,
} from 'lucide-react';
import {
  AppConfig,
  Product,
  ProductCategory,
  SupplierPurchaseLog,
  UserSession,
} from '../types/pos';
import { PRODUCT_CATEGORIES } from '../data/seedData';
import {
  encryptBakulPrice,
  formatRupiah,
  generateAutoSkuFromName,
  getFullEncryptedSku,
} from '../utils/posUtils';

interface StockMasterScreenProps {
  session: UserSession;
  config: AppConfig;
  products: Product[];
  variants: string[];
  suppliers: string[];
  bakuls: string[];
  supplierLogs: SupplierPurchaseLog[];
  onRecordSupplierKulak: (payload: {
    sku: string;
    supplier: string;
    qtyMasuk: number;
    hargaKulak: number;
  }) => void;
  onAddProduct: (product: Product) => void;
  onUpdateProduct: (product: Product) => void;
  onAddVariant: (name: string) => void;
  onAddSupplier: (name: string) => void;
  onAddBakul: (name: string) => void;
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
  variants,
  suppliers,
  bakuls,
  supplierLogs,
  onRecordSupplierKulak,
  onAddProduct,
  onUpdateProduct,
  onAddVariant,
  onAddSupplier,
  onAddBakul,
}) => {
  const [subTab, setSubTab] = useState<'master' | 'kulak' | 'refdata'>('master');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'Semua' | ProductCategory>(
    'Semua'
  );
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
  const [kulakQty, setKulakQty] = useState(12);
  const [kulakPrice, setKulakPrice] = useState(products[0]?.hargaKulak || 50000);

  // Add / Edit Product form state
  const [newName, setNewName] = useState('');
  const [newCategory, setNewCategory] = useState<ProductCategory>('Atasan');
  const [newVariant, setNewVariant] = useState(variants[0] || 'All · Cream');
  const [newInlineVariant, setNewInlineVariant] = useState('');
  const [showInlineVariant, setShowInlineVariant] = useState(false);
  const [newStock, setNewStock] = useState(15);
  const [newKulak, setNewKulak] = useState(45000);
  const [newBakul, setNewBakul] = useState(58000);
  const [newEceran, setNewEceran] = useState(75000);
  const [newSwatch, setNewSwatch] = useState(SWATCH_PRESETS[0]);

  // Master Data create inputs
  const [variantInput, setVariantInput] = useState('');
  const [supplierInput, setSupplierInput] = useState('');
  const [bakulInput, setBakulInput] = useState('');

  const isAdmin = session.role === 'admin';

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
    setNewCategory('Atasan');
    setNewVariant(variants[0] || 'All · Cream');
    setShowInlineVariant(false);
    setNewInlineVariant('');
    setNewStock(15);
    setNewKulak(45000);
    setNewBakul(58000);
    setNewEceran(75000);
    setNewSwatch(SWATCH_PRESETS[products.length % SWATCH_PRESETS.length]);
    setShowProductModal(true);
  };

  const openEditProductModal = (prod: Product) => {
    setEditingSku(prod.sku);
    setNewName(prod.name);
    setNewCategory(prod.category);
    setNewVariant(prod.variant);
    setShowInlineVariant(false);
    setNewInlineVariant('');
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

    let finalVariant = newVariant.trim() || 'All Size';
    if (showInlineVariant && newInlineVariant.trim()) {
      finalVariant = newInlineVariant.trim();
      onAddVariant(finalVariant);
      setNewVariant(finalVariant);
    }

    const existing = editingSku
      ? products.find((p) => p.sku === editingSku)
      : undefined;

    const payload: Product = {
      sku: effectiveSku,
      barcode: existing?.barcode,
      name: newName.trim(),
      category: newCategory,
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
              onClick={() => setSubTab('refdata')}
              className={`px-3.5 py-2 rounded-lg transition cursor-pointer flex items-center gap-1.5 ${
                subTab === 'refdata'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-500'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              Master Data ({variants.length + suppliers.length + bakuls.length})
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
                  setKulakPrice(products[0]?.hargaKulak || 50000);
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
          <div className="flex items-center gap-3">
            <div className="relative w-80">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari SKU, nama baju, varian..."
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-white border border-slate-200 text-xs focus:border-rose-500 focus:outline-none"
              />
            </div>
            <div className="flex items-center gap-1.5 overflow-x-auto">
              {(['Semua', ...PRODUCT_CATEGORIES] as const).map((cat) => (
                <button
                  key={cat}
                  onClick={() => setCategoryFilter(cat)}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer ${
                    categoryFilter === cat
                      ? 'bg-slate-900 text-white'
                      : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {/* Master_Produk Table */}
          <div className="flex-1 bg-white rounded-2xl border border-slate-200 overflow-auto shadow-xs">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200 sticky top-0 z-10">
                <tr>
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
                {filteredProducts.map((p) => (
                  <tr key={p.sku} className="hover:bg-slate-50/80">
                    <td className="py-3 px-4 font-mono font-bold text-slate-800">
                      {p.sku}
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
                    <td className="py-3 px-3 text-slate-600">{p.category}</td>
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
                        <button
                          onClick={() => openEditProductModal(p)}
                          className="p-1.5 rounded-lg bg-slate-100 hover:bg-rose-100 text-slate-600 hover:text-rose-700 cursor-pointer"
                          title="Edit nama, varian, atau harga (2-arah ke Google Sheets)"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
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
                Log Kulak Supplier Khusus Admin Bu Oki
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

      {/* 3RD SUB-TAB: MASTER DATA (CREATE VARIAN, SUPPLIER, BAKUL — SYNCED 2-WAY!) */}
      {subTab === 'refdata' && (
        <div className="flex-1 overflow-y-auto p-5">
          <div className="grid grid-cols-3 gap-4 h-full">
            {/* 1. Master Varian */}
            <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col shadow-xs overflow-hidden">
              <div className="flex items-center gap-2 mb-3">
                <Tag className="w-4 h-4 text-rose-600" />
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900">
                    Master Varian ({variants.length})
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Worksheet: <span className="font-mono">Master_Varian</span>
                  </p>
                </div>
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!variantInput.trim()) return;
                  onAddVariant(variantInput.trim());
                  setVariantInput('');
                }}
                className="flex gap-1.5 mb-3"
              >
                <input
                  type="text"
                  value={variantInput}
                  onChange={(e) => setVariantInput(e.target.value)}
                  placeholder="cth: XL · Marun"
                  className="flex-1 px-3 py-2 rounded-xl border border-slate-300 text-xs focus:border-rose-500 focus:outline-none"
                />
                <button
                  type="submit"
                  className="px-3 py-2 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Tambah
                </button>
              </form>
              <div className="flex-1 overflow-y-auto space-y-1.5 pr-1">
                {variants.map((v) => (
                  <div
                    key={v}
                    className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200/80 text-xs font-semibold text-slate-800"
                  >
                    {v}
                  </div>
                ))}
              </div>
            </div>

            {/* 2. Master Supplier */}
            <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col shadow-xs overflow-hidden">
              <div className="flex items-center gap-2 mb-3">
                <Store className="w-4 h-4 text-emerald-600" />
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900">
                    Master Supplier ({suppliers.length})
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Worksheet: <span className="font-mono">Master_Supplier</span>
                  </p>
                </div>
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!supplierInput.trim()) return;
                  onAddSupplier(supplierInput.trim());
                  setSupplierInput('');
                }}
                className="flex gap-1.5 mb-3"
              >
                <input
                  type="text"
                  value={supplierInput}
                  onChange={(e) => setSupplierInput(e.target.value)}
                  placeholder="cth: Konveksi Solo Jaya"
                  className="flex-1 px-3 py-2 rounded-xl border border-slate-300 text-xs focus:border-emerald-500 focus:outline-none"
                />
                <button
                  type="submit"
                  className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Tambah
                </button>
              </form>
              <div className="flex-1 overflow-y-auto space-y-1.5 pr-1">
                {suppliers.map((s) => (
                  <div
                    key={s}
                    className="px-3 py-2 rounded-xl bg-emerald-50/50 border border-emerald-200/70 text-xs font-semibold text-slate-800"
                  >
                    {s}
                  </div>
                ))}
              </div>
            </div>

            {/* 3. Master Bakul / Reseller */}
            <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col shadow-xs overflow-hidden">
              <div className="flex items-center gap-2 mb-3">
                <Users className="w-4 h-4 text-indigo-600" />
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900">
                    Master Bakul ({bakuls.length})
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Worksheet: <span className="font-mono">Master_Bakul</span>
                  </p>
                </div>
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!bakulInput.trim()) return;
                  onAddBakul(bakulInput.trim());
                  setBakulInput('');
                }}
                className="flex gap-1.5 mb-3"
              >
                <input
                  type="text"
                  value={bakulInput}
                  onChange={(e) => setBakulInput(e.target.value)}
                  placeholder="cth: Bu Ani (Pasar Gede)"
                  className="flex-1 px-3 py-2 rounded-xl border border-slate-300 text-xs focus:border-indigo-500 focus:outline-none"
                />
                <button
                  type="submit"
                  className="px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Tambah
                </button>
              </form>
              <div className="flex-1 overflow-y-auto space-y-1.5 pr-1">
                {bakuls.map((b) => (
                  <div
                    key={b}
                    className="px-3 py-2 rounded-xl bg-indigo-50/50 border border-indigo-200/70 text-xs font-semibold text-slate-800"
                  >
                    {b}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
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
                    const found = products.find((p) => p.sku === sku);
                    if (found) setKulakPrice(found.hargaKulak);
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
                    type="number"
                    min={1}
                    value={kulakQty}
                    onChange={(e) => setKulakQty(Number(e.target.value) || 0)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 font-bold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Harga Kulak / pcs
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={1000}
                    value={kulakPrice}
                    onChange={(e) => setKulakPrice(Number(e.target.value) || 0)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 font-bold"
                  />
                </div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex justify-between font-bold text-sm">
                <span>Total Modal</span>
                <span>{formatRupiah(kulakQty * kulakPrice)}</span>
              </div>
              <button
                type="submit"
                className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm cursor-pointer"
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
                  <label className="block font-bold text-slate-700 mb-1">
                    Kategori
                  </label>
                  <select
                    value={newCategory}
                    onChange={(e) =>
                      setNewCategory(e.target.value as ProductCategory)
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 font-semibold"
                  >
                    {PRODUCT_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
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
                    type="number"
                    min={0}
                    disabled={Boolean(editingSku)}
                    value={newStock}
                    onChange={(e) => setNewStock(Number(e.target.value) || 0)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 font-bold disabled:bg-slate-100 disabled:text-slate-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-amber-800 mb-1">
                    Harga Kulak (HPP)
                  </label>
                  <input
                    type="number"
                    step={1000}
                    value={newKulak}
                    onChange={(e) => setNewKulak(Number(e.target.value) || 0)}
                    className="w-full px-3 py-2 rounded-xl border border-amber-300 font-bold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-indigo-800 mb-1">
                    Harga Bakul
                  </label>
                  <input
                    type="number"
                    step={1000}
                    value={newBakul}
                    onChange={(e) => setNewBakul(Number(e.target.value) || 0)}
                    className="w-full px-3 py-2 rounded-xl border border-indigo-300 font-bold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-rose-800 mb-1">
                    Harga Eceran
                  </label>
                  <input
                    type="number"
                    step={1000}
                    value={newEceran}
                    onChange={(e) => setNewEceran(Number(e.target.value) || 0)}
                    className="w-full px-3 py-2 rounded-xl border border-rose-300 font-bold"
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
    </div>
  );
};
