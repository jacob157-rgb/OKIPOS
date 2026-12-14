import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Check,
  FolderKanban,
  Lock,
  Package,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Store,
  Tag,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  ConsignmentNote,
  Product,
  SupplierPurchaseLog,
  Transaction,
} from '../types/pos';
import { formatRupiah } from '../utils/posUtils';

export type MasterDataSection = 'categories' | 'variants' | 'suppliers' | 'bakuls';

interface MasterDataManagerProps {
  isAdmin: boolean;
  initialSection?: MasterDataSection;
  products: Product[];
  categories: string[];
  variants: string[];
  suppliers: string[];
  bakuls: string[];
  transactions: Transaction[];
  consignments: ConsignmentNote[];
  supplierLogs: SupplierPurchaseLog[];
  onAddCategory: (name: string) => void;
  onRenameCategory: (oldName: string, newName: string) => void;
  onDeleteCategory: (name: string, replacementCategory?: string) => void;
  onReorderCategories: (nextOrder: string[]) => void;
  onBulkSetCategory: (skus: string[], category: string) => void;
  onAddVariant: (name: string) => void;
  onRenameVariant: (oldName: string, newName: string) => void;
  onDeleteVariant: (name: string) => void;
  onAddSupplier: (name: string) => void;
  onRenameSupplier: (oldName: string, newName: string) => void;
  onDeleteSupplier: (name: string) => void;
  onAddBakul: (name: string) => void;
  onRenameBakul: (oldName: string, newName: string) => void;
  onDeleteBakul: (name: string) => void;
}

const CATEGORY_SUGGESTIONS = [
  'Gamis',
  'Hijab',
  'Kemeja',
  'Kaos',
  'Jaket / Sweater',
  'Dress',
  'Aksesoris',
  'Baju Anak',
];

const VARIANT_SIZE_PREFIXES = [
  'All · ',
  'S · ',
  'M · ',
  'L · ',
  'XL · ',
  'XXL · ',
];

export const MasterDataManager: React.FC<MasterDataManagerProps> = ({
  isAdmin,
  initialSection = 'categories',
  products,
  categories,
  variants,
  suppliers,
  bakuls,
  transactions,
  consignments,
  supplierLogs,
  onAddCategory,
  onRenameCategory,
  onDeleteCategory,
  onReorderCategories,
  onBulkSetCategory,
  onAddVariant,
  onRenameVariant,
  onDeleteVariant,
  onAddSupplier,
  onRenameSupplier,
  onDeleteSupplier,
  onAddBakul,
  onRenameBakul,
  onDeleteBakul,
}) => {
  const [section, setSection] = useState<MasterDataSection>(initialSection);
  const [newInput, setNewInput] = useState('');
  const [search, setSearch] = useState('');

  // Selected item in the active section (for right-side inspection / grouping)
  const [selectedItem, setSelectedItem] = useState<string>(categories[0] || '');

  // Inline editing state
  const [editingItem, setEditingItem] = useState<string | null>(null);
  const [editingValue, setEditingValue] = useState('');

  // Delete confirmation modal state
  const [deleteTarget, setDeleteTarget] = useState<{
    section: MasterDataSection;
    name: string;
    usageCount: number;
  } | null>(null);
  const [replacementCat, setReplacementCat] = useState('');

  // Category grouping: quick-assign products into selected category
  const [assignSearch, setAssignSearch] = useState('');
  const [assignMode, setAssignMode] = useState(false);
  const [selectedAssignSkus, setSelectedAssignSkus] = useState<string[]>([]);

  useEffect(() => {
    setSection(initialSection);
  }, [initialSection]);

  const activeList = useMemo(() => {
    if (section === 'categories') return categories;
    if (section === 'variants') return variants;
    if (section === 'suppliers') return suppliers;
    return bakuls;
  }, [section, categories, variants, suppliers, bakuls]);

  // Keep selectedItem valid when section or list changes
  useEffect(() => {
    if (!activeList.includes(selectedItem)) {
      setSelectedItem(activeList[0] || '');
    }
  }, [activeList, selectedItem]);

  // Reset inline edit & assign mode only when switching section or selected item
  useEffect(() => {
    setEditingItem(null);
    setAssignMode(false);
    setSelectedAssignSkus([]);
    setAssignSearch('');
  }, [section, selectedItem]);

  const filteredList = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return activeList;
    return activeList.filter((item) => item.toLowerCase().includes(q));
  }, [activeList, search]);

  // Precomputed usage counts for snappy display
  const categoryCountMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of products) {
      const k = p.category.toLowerCase();
      map.set(k, (map.get(k) || 0) + 1);
    }
    return map;
  }, [products]);

  const variantCountMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of products) {
      const k = p.variant.toLowerCase();
      map.set(k, (map.get(k) || 0) + 1);
    }
    return map;
  }, [products]);

  const supplierCountMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const l of supplierLogs) {
      const k = l.supplier.toLowerCase();
      map.set(k, (map.get(k) || 0) + 1);
    }
    return map;
  }, [supplierLogs]);

  const bakulCountMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const t of transactions) {
      if (t.tipePembeli === 'BAKUL' && t.namaBakul && t.namaBakul !== '-') {
        const k = t.namaBakul.toLowerCase();
        map.set(k, (map.get(k) || 0) + 1);
      }
    }
    for (const c of consignments) {
      if (c.namaBakul) {
        const k = c.namaBakul.toLowerCase();
        map.set(k, (map.get(k) || 0) + 1);
      }
    }
    return map;
  }, [transactions, consignments]);

  const getUsageInfo = (sec: MasterDataSection, name: string) => {
    const k = name.toLowerCase();
    if (sec === 'categories') {
      const count = categoryCountMap.get(k) || 0;
      return { count, label: `${count} produk` };
    }
    if (sec === 'variants') {
      const count = variantCountMap.get(k) || 0;
      return { count, label: `${count} produk` };
    }
    if (sec === 'suppliers') {
      const count = supplierCountMap.get(k) || 0;
      return { count, label: `${count} kulak` };
    }
    const count = bakulCountMap.get(k) || 0;
    return { count, label: `${count} aktivitas` };
  };

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newInput.trim();
    if (!clean) return;
    if (section === 'categories') onAddCategory(clean);
    else if (section === 'variants') onAddVariant(clean);
    else if (section === 'suppliers') onAddSupplier(clean);
    else onAddBakul(clean);
    setSelectedItem(clean);
    setNewInput('');
  };

  const startEditing = (name: string) => {
    setEditingItem(name);
    setEditingValue(name);
  };

  const commitEditing = () => {
    if (!editingItem) return;
    const clean = editingValue.trim();
    if (!clean || clean === editingItem) {
      setEditingItem(null);
      return;
    }
    if (section === 'categories') onRenameCategory(editingItem, clean);
    else if (section === 'variants') onRenameVariant(editingItem, clean);
    else if (section === 'suppliers') onRenameSupplier(editingItem, clean);
    else onRenameBakul(editingItem, clean);

    if (selectedItem === editingItem) {
      setSelectedItem(clean);
    }
    setEditingItem(null);
  };

  const openDeleteModal = (sec: MasterDataSection, name: string) => {
    const usage = getUsageInfo(sec, name);
    if (sec === 'categories') {
      const others = categories.filter(
        (c) => c.toLowerCase() !== name.toLowerCase()
      );
      setReplacementCat(others[0] || '');
    } else {
      setReplacementCat('');
    }
    setDeleteTarget({ section: sec, name, usageCount: usage.count });
  };

  const confirmDelete = () => {
    if (!deleteTarget) return;
    const { section: sec, name, usageCount } = deleteTarget;
    if (sec === 'categories') {
      if (usageCount > 0 && !replacementCat.trim()) return;
      onDeleteCategory(name, usageCount > 0 ? replacementCat.trim() : undefined);
    } else if (sec === 'variants') {
      onDeleteVariant(name);
    } else if (sec === 'suppliers') {
      onDeleteSupplier(name);
    } else {
      onDeleteBakul(name);
    }
    setDeleteTarget(null);
  };

  const moveCategory = (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= categories.length) return;
    const next = [...categories];
    const [moved] = next.splice(index, 1);
    next.splice(targetIdx, 0, moved);
    onReorderCategories(next);
  };

  // Right panel derived data
  const productsInSelectedCategory = useMemo(() => {
    if (section !== 'categories' || !selectedItem) return [];
    return products.filter(
      (p) => p.category.toLowerCase() === selectedItem.toLowerCase()
    );
  }, [section, selectedItem, products]);

  const productsOutsideSelectedCategory = useMemo(() => {
    if (section !== 'categories' || !selectedItem) return [];
    const q = assignSearch.trim().toLowerCase();
    return products.filter((p) => {
      if (p.category.toLowerCase() === selectedItem.toLowerCase()) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.variant.toLowerCase().includes(q)
      );
    });
  }, [section, selectedItem, products, assignSearch]);

  const productsWithSelectedVariant = useMemo(() => {
    if (section !== 'variants' || !selectedItem) return [];
    return products.filter(
      (p) => p.variant.toLowerCase() === selectedItem.toLowerCase()
    );
  }, [section, selectedItem, products]);

  const logsForSelectedSupplier = useMemo(() => {
    if (section !== 'suppliers' || !selectedItem) return [];
    return supplierLogs.filter(
      (l) => l.supplier.toLowerCase() === selectedItem.toLowerCase()
    );
  }, [section, selectedItem, supplierLogs]);

  const activityForSelectedBakul = useMemo(() => {
    if (section !== 'bakuls' || !selectedItem) {
      return { trxs: [] as Transaction[], cons: [] as ConsignmentNote[], omzet: 0 };
    }
    const trxs = transactions.filter(
      (t) =>
        t.tipePembeli === 'BAKUL' &&
        t.namaBakul.toLowerCase() === selectedItem.toLowerCase()
    );
    const cons = consignments.filter(
      (c) => c.namaBakul.toLowerCase() === selectedItem.toLowerCase()
    );
    const omzet = trxs.reduce((s, t) => s + t.totalAkhir, 0);
    return { trxs, cons, omzet };
  }, [section, selectedItem, transactions, consignments]);

  const availableCategorySuggestions = useMemo(
    () =>
      CATEGORY_SUGGESTIONS.filter(
        (s) => !categories.some((c) => c.toLowerCase() === s.toLowerCase())
      ),
    [categories]
  );

  const sectionMeta: Record<
    MasterDataSection,
    {
      title: string;
      shortTitle: string;
      sheetName: string;
      placeholder: string;
      count: number;
      accentBg: string;
      accentBorder: string;
      accentText: string;
      accentBtn: string;
      icon: React.FC<{ className?: string }>;
    }
  > = {
    categories: {
      title: 'Pengelompokan Kategori',
      shortTitle: 'Kategori',
      sheetName: 'Master_Kategori',
      placeholder: 'Tambah kategori baru (cth: Gamis, Hijab, Jaket)...',
      count: categories.length,
      accentBg: 'bg-amber-50',
      accentBorder: 'border-amber-300',
      accentText: 'text-amber-800',
      accentBtn: 'bg-amber-600 hover:bg-amber-700',
      icon: FolderKanban,
    },
    variants: {
      title: 'Master Varian (Ukuran & Warna)',
      shortTitle: 'Varian',
      sheetName: 'Master_Varian',
      placeholder: 'Tambah varian baru (cth: XL · Marun)...',
      count: variants.length,
      accentBg: 'bg-rose-50',
      accentBorder: 'border-rose-300',
      accentText: 'text-rose-800',
      accentBtn: 'bg-rose-700 hover:bg-rose-800',
      icon: Tag,
    },
    suppliers: {
      title: 'Master Supplier Kulak',
      shortTitle: 'Supplier',
      sheetName: 'Master_Supplier',
      placeholder: 'Tambah supplier baru (cth: Konveksi Solo Jaya)...',
      count: suppliers.length,
      accentBg: 'bg-emerald-50',
      accentBorder: 'border-emerald-300',
      accentText: 'text-emerald-800',
      accentBtn: 'bg-emerald-600 hover:bg-emerald-700',
      icon: Store,
    },
    bakuls: {
      title: 'Master Bakul / Reseller',
      shortTitle: 'Bakul',
      sheetName: 'Master_Bakul',
      placeholder: 'Tambah bakul baru (cth: Bu Ani - Pasar Gede)...',
      count: bakuls.length,
      accentBg: 'bg-indigo-50',
      accentBorder: 'border-indigo-300',
      accentText: 'text-indigo-800',
      accentBtn: 'bg-indigo-600 hover:bg-indigo-700',
      icon: Users,
    },
  };

  const activeMeta = sectionMeta[section];

  return (
    <div className="flex-1 flex flex-col overflow-hidden p-5 gap-4">
      {/* Top 4 Section Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 shrink-0">
        {(
          ['categories', 'variants', 'suppliers', 'bakuls'] as MasterDataSection[]
        ).map((key) => {
          const meta = sectionMeta[key];
          const Icon = meta.icon;
          const active = section === key;
          return (
            <button
              key={key}
              onClick={() => {
                setSection(key);
                setSearch('');
                setNewInput('');
              }}
              className={`text-left p-3.5 rounded-2xl border transition cursor-pointer flex items-center justify-between gap-3 ${
                active
                  ? `${meta.accentBg} ${meta.accentBorder} shadow-xs ring-1 ring-black/5`
                  : 'bg-white border-slate-200 hover:bg-slate-50'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                    active
                      ? 'bg-white shadow-xs ' + meta.accentText
                      : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-extrabold text-slate-900 truncate">
                    {meta.shortTitle}
                  </div>
                  <div className="text-[10px] font-mono text-slate-500 truncate">
                    {meta.sheetName}
                  </div>
                </div>
              </div>
              <span
                className={`px-2.5 py-1 rounded-xl text-xs font-black tabular-nums ${
                  active
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'bg-slate-100 text-slate-600'
                }`}
              >
                {meta.count}
              </span>
            </button>
          );
        })}
      </div>

      {!isAdmin && (
        <div className="px-4 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-semibold flex items-center gap-2 shrink-0">
          <Lock className="w-4 h-4 shrink-0 text-amber-600" />
          Mode Kasir: Anda hanya dapat melihat Master Data. Masuk sebagai Admin
          untuk menambah, mengedit, mengurutkan, atau menghapus data.
        </div>
      )}

      {/* Main 2-Column CRUD Workspace */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-4 overflow-hidden min-h-0">
        {/* LEFT PANEL: CRUD List */}
        <div className="lg:col-span-6 bg-white rounded-2xl border border-slate-200 shadow-xs flex flex-col overflow-hidden min-h-0">
          <div className="px-4 py-3.5 border-b border-slate-100 space-y-2.5 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  {activeMeta.title} ({activeList.length})
                </h3>
                <p className="text-[11px] text-slate-500">
                  {section === 'categories'
                    ? 'Urutan kategori di sini otomatis mengatur tab filter di Kasir POS & Master Stok.'
                    : section === 'variants'
                    ? 'Edit nama varian akan otomatis memperbarui produk yang memakainya.'
                    : section === 'suppliers'
                    ? 'Daftar supplier aktif untuk pencatatan barang kulak masuk.'
                    : 'Daftar bakul/reseller aktif untuk mode penjualan & titipan konsinyasi.'}
                </p>
              </div>
            </div>

            {/* Quick Add Form (Admin only) */}
            {isAdmin && (
              <div className="space-y-2">
                <form onSubmit={handleAddSubmit} className="flex gap-2">
                  <input
                    type="text"
                    value={newInput}
                    onChange={(e) => setNewInput(e.target.value)}
                    placeholder={activeMeta.placeholder}
                    className="flex-1 px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold focus:border-slate-900 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={!newInput.trim()}
                    className={`px-3.5 py-2 rounded-xl text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-45 shrink-0 ${activeMeta.accentBtn}`}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Tambah
                  </button>
                </form>

                {/* Quick Helpers */}
                {section === 'categories' &&
                  availableCategorySuggestions.length > 0 && (
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-[10px] font-bold text-slate-400 flex items-center gap-1">
                        <Sparkles className="w-3 h-3 text-amber-500" />
                        Cepat:
                      </span>
                      {availableCategorySuggestions.slice(0, 5).map((sug) => (
                        <button
                          key={sug}
                          type="button"
                          onClick={() => {
                            onAddCategory(sug);
                            setSelectedItem(sug);
                          }}
                          className="px-2 py-0.5 rounded-full bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 text-[10px] font-bold cursor-pointer transition"
                        >
                          + {sug}
                        </button>
                      ))}
                    </div>
                  )}

                {section === 'variants' && (
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[10px] font-bold text-slate-400">
                      Awalan ukuran:
                    </span>
                    {VARIANT_SIZE_PREFIXES.map((pref) => (
                      <button
                        key={pref}
                        type="button"
                        onClick={() => setNewInput(pref)}
                        className="px-2 py-0.5 rounded-full bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-800 text-[10px] font-bold cursor-pointer transition"
                      >
                        {pref.trim()}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Search Filter */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={`Cari di daftar ${activeMeta.shortTitle.toLowerCase()}...`}
                className="w-full pl-8 pr-7 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-xs focus:bg-white focus:border-slate-400 focus:outline-none"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Scrollable Item List */}
          <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
            {filteredList.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-400">
                Tidak ada data {activeMeta.shortTitle.toLowerCase()} yang cocok.
              </div>
            ) : (
              filteredList.map((item) => {
                const isSelected = selectedItem === item;
                const isEditing = editingItem === item;
                const usage = getUsageInfo(section, item);
                const fullIndex =
                  section === 'categories' ? categories.indexOf(item) : -1;

                return (
                  <div
                    key={item}
                    onClick={() => {
                      if (!isEditing) setSelectedItem(item);
                    }}
                    className={`px-3 py-2.5 rounded-xl border transition flex items-center justify-between gap-2 ${
                      isSelected
                        ? `${activeMeta.accentBg} ${activeMeta.accentBorder}`
                        : 'bg-slate-50/70 border-slate-200/80 hover:bg-slate-100/70'
                    } ${!isEditing ? 'cursor-pointer' : ''}`}
                  >
                    {isEditing ? (
                      <div
                        className="flex-1 flex items-center gap-1.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="text"
                          autoFocus
                          value={editingValue}
                          onChange={(e) => setEditingValue(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              commitEditing();
                            } else if (e.key === 'Escape') {
                              setEditingItem(null);
                            }
                          }}
                          className="flex-1 px-2.5 py-1.5 rounded-lg bg-white border border-slate-400 text-xs font-bold text-slate-900 focus:border-rose-600 focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={commitEditing}
                          className="p-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
                          title="Simpan (Enter)"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingItem(null)}
                          className="p-1.5 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-700 cursor-pointer"
                          title="Batal (Esc)"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <>
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-xs font-bold text-slate-900 truncate">
                            {item}
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-white border border-slate-200/90 text-[10px] font-bold text-slate-500 shrink-0 tabular-nums">
                            {usage.label}
                          </span>
                        </div>

                        {isAdmin && (
                          <div
                            className="flex items-center gap-1 shrink-0"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {section === 'categories' && !search && (
                              <>
                                <button
                                  type="button"
                                  disabled={fullIndex <= 0}
                                  onClick={() => moveCategory(fullIndex, -1)}
                                  className="p-1.5 rounded-lg bg-white hover:bg-slate-200 border border-slate-200 text-slate-600 disabled:opacity-30 cursor-pointer"
                                  title="Geser ke atas"
                                >
                                  <ArrowUp className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  disabled={
                                    fullIndex === -1 ||
                                    fullIndex >= categories.length - 1
                                  }
                                  onClick={() => moveCategory(fullIndex, 1)}
                                  className="p-1.5 rounded-lg bg-white hover:bg-slate-200 border border-slate-200 text-slate-600 disabled:opacity-30 cursor-pointer"
                                  title="Geser ke bawah"
                                >
                                  <ArrowDown className="w-3 h-3" />
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              onClick={() => startEditing(item)}
                              className="p-1.5 rounded-lg bg-white hover:bg-amber-100 border border-slate-200 text-slate-600 hover:text-amber-800 cursor-pointer"
                              title="Edit nama"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={
                                section === 'categories' &&
                                categories.length <= 1
                              }
                              onClick={() => openDeleteModal(section, item)}
                              className="p-1.5 rounded-lg bg-white hover:bg-red-100 border border-slate-200 text-slate-500 hover:text-red-700 disabled:opacity-30 cursor-pointer"
                              title={
                                section === 'categories' &&
                                categories.length <= 1
                                  ? 'Minimal harus ada 1 kategori'
                                  : 'Hapus'
                              }
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* RIGHT PANEL: Contextual Grouping & Inspector */}
        <div className="lg:col-span-6 bg-white rounded-2xl border border-slate-200 shadow-xs flex flex-col overflow-hidden min-h-0">
          {!selectedItem ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center p-8 text-slate-400">
              <Package className="w-10 h-10 mb-2 opacity-40" />
              <div className="text-xs font-bold text-slate-600">
                Pilih salah satu item di sebelah kiri
              </div>
              <p className="text-[11px] mt-1 max-w-xs">
                Anda dapat melihat produk terkait dan mengatur pengelompokan
                kategori secara langsung di sini.
              </p>
            </div>
          ) : section === 'categories' ? (
            /* CATEGORY GROUPING PANEL */
            <>
              <div className="px-4 py-3.5 border-b border-slate-100 flex items-center justify-between gap-2 shrink-0 bg-amber-50/40">
                <div className="min-w-0">
                  <div className="text-[10px] font-extrabold uppercase tracking-wider text-amber-700">
                    Pengelompokan Produk
                  </div>
                  <h4 className="text-sm font-black text-slate-900 truncate">
                    {selectedItem}{' '}
                    <span className="font-bold text-slate-500 text-xs">
                      ({productsInSelectedCategory.length} produk ·{' '}
                      {productsInSelectedCategory.reduce(
                        (s, p) => s + p.stock,
                        0
                      )}{' '}
                      pcs)
                    </span>
                  </h4>
                </div>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => {
                      setAssignMode((v) => !v);
                      setSelectedAssignSkus([]);
                      setAssignSearch('');
                    }}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0 transition ${
                      assignMode
                        ? 'bg-slate-900 text-white'
                        : 'bg-amber-600 hover:bg-amber-700 text-white'
                    }`}
                  >
                    {assignMode ? (
                      <>
                        <X className="w-3.5 h-3.5" /> Tutup Pilih Produk
                      </>
                    ) : (
                      <>
                        <Plus className="w-3.5 h-3.5" /> Masukkan Produk
                      </>
                    )}
                  </button>
                )}
              </div>

              {assignMode && isAdmin ? (
                /* PICK PRODUCTS FROM OTHER CATEGORIES TO MOVE INTO selectedItem */
                <div className="flex-1 flex flex-col overflow-hidden min-h-0">
                  <div className="p-3 border-b border-slate-100 space-y-2 shrink-0 bg-slate-50">
                    <div className="text-[11px] font-bold text-slate-700">
                      Centang produk dari kategori lain untuk dimasukkan ke{' '}
                      <span className="text-amber-800">"{selectedItem}"</span>:
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="relative flex-1">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={assignSearch}
                          onChange={(e) => setAssignSearch(e.target.value)}
                          placeholder="Cari SKU, nama baju, kategori asal..."
                          className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-white border border-slate-200 text-xs focus:border-amber-500 focus:outline-none"
                        />
                      </div>
                      <button
                        type="button"
                        disabled={selectedAssignSkus.length === 0}
                        onClick={() => {
                          onBulkSetCategory(selectedAssignSkus, selectedItem);
                          setSelectedAssignSkus([]);
                          setAssignMode(false);
                        }}
                        className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-xs font-extrabold flex items-center gap-1 cursor-pointer shrink-0"
                      >
                        <Check className="w-3.5 h-3.5" />
                        Pindahkan ({selectedAssignSkus.length})
                      </button>
                    </div>
                  </div>
                  <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
                    {productsOutsideSelectedCategory.length === 0 ? (
                      <div className="py-10 text-center text-xs text-slate-400">
                        Semua produk sudah berada di kategori "{selectedItem}"
                        atau tidak cocok dengan pencarian.
                      </div>
                    ) : (
                      productsOutsideSelectedCategory.map((p) => {
                        const checked = selectedAssignSkus.includes(p.sku);
                        return (
                          <div
                            key={p.sku}
                            onClick={() =>
                              setSelectedAssignSkus((prev) =>
                                prev.includes(p.sku)
                                  ? prev.filter((s) => s !== p.sku)
                                  : [...prev, p.sku]
                              )
                            }
                            className={`px-3 py-2 rounded-xl border flex items-center justify-between gap-2 cursor-pointer transition ${
                              checked
                                ? 'bg-emerald-50 border-emerald-400'
                                : 'bg-white border-slate-200 hover:bg-slate-50'
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => {}}
                                className="rounded border-slate-300 text-emerald-600"
                              />
                              <span
                                className="w-3 h-3 rounded-full border border-black/15 shrink-0"
                                style={{ backgroundColor: p.swatchColor }}
                              />
                              <div className="min-w-0">
                                <div className="text-xs font-bold text-slate-900 truncate">
                                  <span className="font-mono text-rose-700 mr-1.5">
                                    {p.sku}
                                  </span>
                                  {p.name}
                                </div>
                                <div className="text-[10px] text-slate-500">
                                  Kategori asal:{' '}
                                  <span className="font-bold text-slate-700">
                                    {p.category}
                                  </span>{' '}
                                  · {p.variant}
                                </div>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onBulkSetCategory([p.sku], selectedItem);
                              }}
                              className="px-2.5 py-1 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-900 text-[10px] font-extrabold flex items-center gap-1 shrink-0 cursor-pointer"
                            >
                              Pindah <ArrowRight className="w-3 h-3" />
                            </button>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              ) : (
                /* PRODUCTS CURRENTLY IN selectedItem */
                <div className="flex-1 overflow-y-auto p-3 space-y-2">
                  {productsInSelectedCategory.length === 0 ? (
                    <div className="py-12 text-center">
                      <FolderKanban className="w-9 h-9 text-slate-300 mx-auto mb-2" />
                      <div className="text-xs font-bold text-slate-600">
                        Belum ada produk di kategori "{selectedItem}"
                      </div>
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => setAssignMode(true)}
                          className="mt-3 px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Masukkan Produk ke Kategori Ini
                        </button>
                      )}
                    </div>
                  ) : (
                    productsInSelectedCategory.map((p) => (
                      <div
                        key={p.sku}
                        className="px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className="w-3 h-3 rounded-full border border-black/15 shrink-0"
                            style={{ backgroundColor: p.swatchColor }}
                          />
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-slate-900 truncate">
                              <span className="font-mono text-rose-700 mr-1.5">
                                {p.sku}
                              </span>
                              {p.name}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {p.variant} · Stok {p.stock} pcs · Ecer{' '}
                              {formatRupiah(p.hargaEceran)}
                            </div>
                          </div>
                        </div>

                        {isAdmin && categories.length > 1 && (
                          <select
                            value={p.category}
                            onChange={(e) =>
                              onBulkSetCategory([p.sku], e.target.value)
                            }
                            title="Pindah ke kategori lain"
                            className="px-2 py-1 rounded-lg bg-white border border-slate-300 text-[11px] font-bold text-slate-700 focus:border-amber-500 focus:outline-none cursor-pointer max-w-[135px]"
                          >
                            {categories.map((cat) => (
                              <option key={cat} value={cat}>
                                {cat}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                    ))
                  )}
                </div>
              )}
            </>
          ) : section === 'variants' ? (
            /* VARIANT INSPECTOR */
            <>
              <div className="px-4 py-3.5 border-b border-slate-100 bg-rose-50/40 shrink-0">
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-rose-700">
                  Produk Menggunakan Varian Ini
                </div>
                <h4 className="text-sm font-black text-slate-900">
                  {selectedItem} ({productsWithSelectedVariant.length} produk)
                </h4>
              </div>
              <div className="flex-1 overflow-y-auto p-3 space-y-2">
                {productsWithSelectedVariant.length === 0 ? (
                  <div className="py-12 text-center text-xs text-slate-400">
                    Belum ada produk yang menggunakan varian "{selectedItem}".
                    <div className="mt-1 text-[11px]">
                      Varian ini siap dipilih saat menambah/edit baju baru.
                    </div>
                  </div>
                ) : (
                  productsWithSelectedVariant.map((p) => (
                    <div
                      key={p.sku}
                      className="px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className="w-3 h-3 rounded-full border border-black/15 shrink-0"
                          style={{ backgroundColor: p.swatchColor }}
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-900 truncate">
                            <span className="font-mono text-rose-700 mr-1.5">
                              {p.sku}
                            </span>
                            {p.name}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {p.category} · Ecer {formatRupiah(p.hargaEceran)}
                          </div>
                        </div>
                      </div>
                      <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[11px] font-extrabold shrink-0">
                        {p.stock} pcs
                      </span>
                    </div>
                  ))
                )}
              </div>
            </>
          ) : section === 'suppliers' ? (
            /* SUPPLIER INSPECTOR */
            <>
              <div className="px-4 py-3.5 border-b border-slate-100 bg-emerald-50/40 shrink-0">
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-700">
                  Riwayat Kulak Supplier
                </div>
                <h4 className="text-sm font-black text-slate-900">
                  {selectedItem}
                </h4>
                <div className="text-[11px] text-slate-600 mt-0.5">
                  {logsForSelectedSupplier.length} catatan kulak · Total Modal{' '}
                  <strong className="text-emerald-800">
                    {formatRupiah(
                      logsForSelectedSupplier.reduce(
                        (s, l) => s + l.totalModal,
                        0
                      )
                    )}
                  </strong>
                </div>
              </div>
              <div className="flex-1 overflow-y-auto p-3 space-y-2">
                {logsForSelectedSupplier.length === 0 ? (
                  <div className="py-12 text-center text-xs text-slate-400">
                    Belum ada riwayat kulak untuk supplier "{selectedItem}".
                  </div>
                ) : (
                  logsForSelectedSupplier.map((log) => (
                    <div
                      key={log.idKulak}
                      className="px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 truncate">
                          <span className="font-mono text-emerald-700 mr-1.5">
                            {log.sku}
                          </span>
                          {log.namaBaju}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {log.tanggal} · +{log.qtyMasuk} pcs @{' '}
                          {formatRupiah(log.hargaKulak)}
                        </div>
                      </div>
                      <div className="text-xs font-extrabold text-slate-900 tabular-nums shrink-0">
                        {formatRupiah(log.totalModal)}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </>
          ) : (
            /* BAKUL INSPECTOR */
            <>
              <div className="px-4 py-3.5 border-b border-slate-100 bg-indigo-50/40 shrink-0">
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-indigo-700">
                  Ringkasan Bakul / Reseller
                </div>
                <h4 className="text-sm font-black text-slate-900">
                  {selectedItem}
                </h4>
                <div className="text-[11px] text-slate-600 mt-0.5">
                  {activityForSelectedBakul.trxs.length} transaksi ·{' '}
                  {
                    activityForSelectedBakul.cons.filter(
                      (c) => c.status === 'AKTIF'
                    ).length
                  }{' '}
                  titipan aktif · Total Belanja{' '}
                  <strong className="text-indigo-800">
                    {formatRupiah(activityForSelectedBakul.omzet)}
                  </strong>
                </div>
              </div>
              <div className="flex-1 overflow-y-auto p-3 space-y-2">
                {activityForSelectedBakul.cons.length === 0 &&
                activityForSelectedBakul.trxs.length === 0 ? (
                  <div className="py-12 text-center text-xs text-slate-400">
                    Belum ada transaksi atau titipan konsinyasi untuk bakul "
                    {selectedItem}".
                  </div>
                ) : (
                  <>
                    {activityForSelectedBakul.cons.map((c) => (
                      <div
                        key={c.idTitipan}
                        className="px-3 py-2.5 rounded-xl bg-indigo-50/50 border border-indigo-200/80 flex items-center justify-between gap-2"
                      >
                        <div>
                          <div className="text-xs font-bold text-slate-900">
                            Titipan{' '}
                            <span className="font-mono">{c.idTitipan}</span>
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {c.tanggalAmbil} · {c.items.length} jenis baju
                          </div>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                            c.status === 'AKTIF'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          {c.status}
                        </span>
                      </div>
                    ))}
                    {activityForSelectedBakul.trxs.map((t) => (
                      <div
                        key={t.noNota}
                        className="px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-2"
                      >
                        <div>
                          <div className="text-xs font-bold text-slate-900 font-mono">
                            {t.noNota}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {t.waktu} · {t.metodeBayar}
                          </div>
                        </div>
                        <div className="text-xs font-extrabold text-slate-900 tabular-nums">
                          {formatRupiah(t.totalAkhir)}
                        </div>
                      </div>
                    ))}
                  </>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Delete Confirmation Modal (with safe Category Reassignment!) */}
      {deleteTarget && (
        <div
          onClick={() => setDeleteTarget(null)}
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-3xl w-full max-w-md shadow-2xl overflow-hidden"
          >
            <div className="px-6 py-4 bg-red-50 border-b border-red-200 flex items-center justify-between">
              <div className="flex items-center gap-2 font-extrabold text-red-950 text-sm">
                <AlertTriangle className="w-5 h-5 text-red-600" />
                Hapus {sectionMeta[deleteTarget.section].shortTitle}?
              </div>
              <button
                onClick={() => setDeleteTarget(null)}
                className="p-1 rounded-lg hover:bg-red-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-4 text-xs">
              <p className="text-slate-700 leading-relaxed">
                Anda akan menghapus{' '}
                <strong className="text-slate-950">
                  "{deleteTarget.name}"
                </strong>{' '}
                dari{' '}
                <span className="font-mono font-bold">
                  {sectionMeta[deleteTarget.section].sheetName}
                </span>
                .
              </p>

              {deleteTarget.section === 'categories' &&
                deleteTarget.usageCount > 0 && (
                  <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 space-y-2.5">
                    <div className="font-bold text-amber-950">
                      Ada {deleteTarget.usageCount} produk di kategori ini!
                    </div>
                    <p className="text-[11px] text-amber-900">
                      Pilih kategori tujuan untuk memindahkan produk-produk
                      tersebut sebelum kategori dihapus:
                    </p>
                    <select
                      value={replacementCat}
                      onChange={(e) => setReplacementCat(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-white border border-amber-300 font-bold text-slate-900"
                    >
                      {categories
                        .filter(
                          (c) =>
                            c.toLowerCase() !== deleteTarget.name.toLowerCase()
                        )
                        .map((c) => (
                          <option key={c} value={c}>
                            Pindah ke: {c}
                          </option>
                        ))}
                    </select>
                  </div>
                )}

              {deleteTarget.section !== 'categories' &&
                deleteTarget.usageCount > 0 && (
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-[11px] text-slate-600">
                    Catatan: Data ini masih tercatat pada{' '}
                    <strong>{deleteTarget.usageCount}</strong> catatan produk /
                    transaksi. Menghapusnya hanya menghilangkan dari daftar
                    pilihan cepat dan tidak menghapus riwayat yang sudah ada.
                  </div>
                )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setDeleteTarget(null)}
                  className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={
                    deleteTarget.section === 'categories' &&
                    deleteTarget.usageCount > 0 &&
                    !replacementCat.trim()
                  }
                  onClick={confirmDelete}
                  className="px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-40 text-white font-extrabold flex items-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {deleteTarget.section === 'categories' &&
                  deleteTarget.usageCount > 0
                    ? 'Pindahkan & Hapus'
                    : 'Ya, Hapus'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
