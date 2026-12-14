import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Banknote,
  Barcode,
  CheckCircle2,
  HandCoins,
  History,
  Minus,
  Plus,
  Printer,
  QrCode,
  Search,
  ShieldCheck,
  ShoppingCart,
  Store,
  Tag,
  Trash2,
  User,
  Users,
  X,
} from 'lucide-react';
import {
  AppConfig,
  BuyerType,
  CartItem,
  PaymentMethod,
  Product,
  Transaction,
  UserSession,
} from '../types/pos';
import {
  formatRupiah,
  formatRupiahSpaced,
  getFullEncryptedSku,
  validateRetailDiscounts,
} from '../utils/posUtils';
import { AdminPinModal } from './AdminPinModal';
import { QrisGopayDialog } from './QrisGopayDialog';
import { createHidScannerController } from '../utils/hidScanner';

interface PosTabletScreenProps {
  session: UserSession;
  config: AppConfig;
  products: Product[];
  categories: string[];
  bakuls: string[];
  transactions: Transaction[];
  onAddBakul: (name: string) => void;
  onCompleteTransaction: (payload: {
    buyerType: BuyerType;
    namaBakul: string;
    paymentMethod: PaymentMethod;
    cart: CartItem[];
    billDiscount: number;
    cashReceived?: number;
    dpAmount?: number;
    adminOverride: boolean;
  }) => Transaction;
  onShowReceipt: (trx: Transaction) => void;
  onToast: (msg: string, tone?: 'success' | 'info' | 'warning') => void;
  onBarcodeScanned?: (code: string) => void;
  externalScanEvent?: { code: string; seq: number } | null;
  hidPaused?: boolean;
}

export const PosTabletScreen: React.FC<PosTabletScreenProps> = ({
  session,
  config,
  products,
  categories,
  bakuls,
  transactions,
  onAddBakul,
  onCompleteTransaction,
  onShowReceipt,
  onToast,
  onBarcodeScanned,
  externalScanEvent,
  hidPaused = false,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<string>('Semua');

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

  useEffect(() => {
    if (
      selectedCategory !== 'Semua' &&
      !availableCategories.includes(selectedCategory)
    ) {
      setSelectedCategory('Semua');
    }
  }, [availableCategories, selectedCategory]);
  const [searchQuery, setSearchQuery] = useState('');
  const [buyerType, setBuyerType] = useState<BuyerType>('ECERAN');
  const [selectedBakul, setSelectedBakul] = useState<string>(
    bakuls[0] || 'Bakul Umum'
  );
  const [customBakul, setCustomBakul] = useState('');
  const [addingBakulInline, setAddingBakulInline] = useState(false);

  const [cart, setCart] = useState<CartItem[]>([]);
  const [billDiscount, setBillDiscount] = useState<number>(0);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('CASH');
  const [cashReceivedInput, setCashReceivedInput] = useState<string>('');
  const [dpInput, setDpInput] = useState<string>('0');

  const [adminOverrideGranted, setAdminOverrideGranted] = useState(false);
  const [showAdminPinModal, setShowAdminPinModal] = useState(false);
  const [showQrisDialog, setShowQrisDialog] = useState(false);
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [historySearch, setHistorySearch] = useState('');
  const [historyFilter, setHistoryFilter] = useState<'ALL' | 'ECERAN' | 'BAKUL'>('ALL');
  const [lastScannedSku, setLastScannedSku] = useState<string | null>(null);

  const addProductToCart = useCallback(
    (product: Product, viaScanner = false) => {
      if (product.stock <= 0) {
        onToast(`Stok ${product.name} habis!`, 'warning');
        return;
      }
      setCart((prev) => {
        const existing = prev.find((c) => c.product.sku === product.sku);
        if (existing) {
          if (existing.qty >= product.stock) {
            onToast(`Maksimal stok tersedia (${product.stock} pcs)`, 'warning');
            return prev;
          }
          return prev.map((c) =>
            c.product.sku === product.sku ? { ...c, qty: c.qty + 1 } : c
          );
        }
        return [...prev, { product, qty: 1, itemDiscountPerUnit: 0 }];
      });
      setAdminOverrideGranted(false);
      if (viaScanner) {
        setLastScannedSku(product.sku);
        onToast(`HID Scan: ${product.sku} — ${product.name}`, 'info');
        setTimeout(() => setLastScannedSku(null), 1500);
      }
    },
    [onToast]
  );

  const processScannedBarcode = useCallback(
    (rawCode: string) => {
      const scannedCode = rawCode.trim().toUpperCase();
      if (!scannedCode) return;
      onBarcodeScanned?.(scannedCode);

      const matched = products.find(
        (p) =>
          p.sku.toUpperCase() === scannedCode ||
          (p.barcode && p.barcode.toUpperCase() === scannedCode) ||
          getFullEncryptedSku(p, config.bakulCode).toUpperCase() ===
            scannedCode
      );
      if (matched) {
        addProductToCart(matched, true);
      } else {
        onToast(
          `Barcode "${scannedCode}" belum terdaftar — klik "Debug HW" utk kaitkan ke produk!`,
          'warning'
        );
      }
    },
    [products, config.bakulCode, addProductToCart, onBarcodeScanned, onToast]
  );

  const processScannedBarcodeRef = useRef(processScannedBarcode);
  useEffect(() => {
    processScannedBarcodeRef.current = processScannedBarcode;
  }, [processScannedBarcode]);

  // Global HID Barcode Scanner Listener (Android Chrome/WebView optimized)
  useEffect(() => {
    if (hidPaused) return;
    const controller = createHidScannerController({
      shouldIgnoreTarget: (target) => {
        if (showAdminPinModal || showQrisDialog) return true;
        return Boolean(
          target &&
            (target.tagName === 'INPUT' ||
              target.tagName === 'TEXTAREA' ||
              target.tagName === 'SELECT')
        );
      },
      onScan: (ev) => processScannedBarcodeRef.current(ev.code),
    });
    controller.attach();
    return () => controller.detach();
  }, [hidPaused, showAdminPinModal, showQrisDialog]);

  // Replay scan triggered from Debug Drawer (strictly once per unique seq to prevent render loops)
  const lastExternalSeqRef = useRef<number>(0);
  useEffect(() => {
    if (
      externalScanEvent?.code &&
      externalScanEvent.seq !== lastExternalSeqRef.current
    ) {
      lastExternalSeqRef.current = externalScanEvent.seq;
      processScannedBarcodeRef.current(externalScanEvent.code);
    }
  }, [externalScanEvent]);

  // Switch buyer type resets inappropriate payment method/discounts
  const handleBuyerTypeChange = (type: BuyerType) => {
    setBuyerType(type);
    setAdminOverrideGranted(false);
    if (type === 'ECERAN') {
      if (paymentMethod === 'TITIP_BAKUL') setPaymentMethod('CASH');
    } else {
      setBillDiscount(0);
      setCart((prev) => prev.map((c) => ({ ...c, itemDiscountPerUnit: 0 })));
    }
  };

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      const catMatch =
        selectedCategory === 'Semua' || p.category === selectedCategory;
      if (!catMatch) return false;
      if (!q) return true;
      const enc = getFullEncryptedSku(p, config.bakulCode).toLowerCase();
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.barcode && p.barcode.toLowerCase().includes(q)) ||
        p.variant.toLowerCase().includes(q) ||
        enc.includes(q)
      );
    });
  }, [products, selectedCategory, searchQuery, config.bakulCode]);

  const getUnitPrice = (p: Product) =>
    buyerType === 'ECERAN' ? p.hargaEceran : p.hargaBakul;

  const subtotalBeforeDiscount = useMemo(
    () => cart.reduce((sum, item) => sum + getUnitPrice(item.product) * item.qty, 0),
    [cart, buyerType]
  );

  const totalItemDiscounts = useMemo(
    () =>
      buyerType === 'ECERAN'
        ? cart.reduce((sum, item) => sum + item.itemDiscountPerUnit * item.qty, 0)
        : 0,
    [cart, buyerType]
  );

  const totalPotongNota =
    buyerType === 'ECERAN' ? totalItemDiscounts + billDiscount : 0;

  const totalAkhir = Math.max(0, subtotalBeforeDiscount - totalPotongNota);

  // PRD 3.2: Retail Potong Nota Validation
  const discountValidation = useMemo(() => {
    if (buyerType !== 'ECERAN') {
      return { valid: true, message: '', violations: [] };
    }
    return validateRetailDiscounts(cart, billDiscount);
  }, [buyerType, cart, billDiscount]);

  const isDiscountBlocked =
    buyerType === 'ECERAN' &&
    !discountValidation.valid &&
    !adminOverrideGranted;

  const cashReceivedNum = Number(cashReceivedInput.replace(/\D/g, '')) || 0;
  const dpNum = Number(dpInput.replace(/\D/g, '')) || 0;
  const changeAmount = Math.max(0, cashReceivedNum - totalAkhir);

  const activeBakulName =
    customBakul.trim().length > 0 ? customBakul.trim() : selectedBakul;

  const updateQty = (sku: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.product.sku !== sku) return item;
          const nextQty = item.qty + delta;
          if (nextQty > item.product.stock) {
            onToast(`Stok maksimum ${item.product.stock} pcs`, 'warning');
            return item;
          }
          return { ...item, qty: nextQty };
        })
        .filter((item) => item.qty > 0)
    );
    setAdminOverrideGranted(false);
  };

  const updateItemDiscount = (sku: string, disc: number) => {
    setCart((prev) =>
      prev.map((item) =>
        item.product.sku === sku
          ? { ...item, itemDiscountPerUnit: Math.max(0, disc) }
          : item
      )
    );
    setAdminOverrideGranted(false);
  };

  const finalizeCheckout = (overrideMethod?: PaymentMethod) => {
    const finalMethod = overrideMethod || paymentMethod;
    const trx = onCompleteTransaction({
      buyerType,
      namaBakul: buyerType === 'BAKUL' ? activeBakulName : '-',
      paymentMethod: finalMethod,
      cart,
      billDiscount,
      cashReceived:
        finalMethod === 'CASH'
          ? Math.max(cashReceivedNum, totalAkhir)
          : finalMethod === 'TITIP_BAKUL'
          ? dpNum
          : undefined,
      dpAmount: finalMethod === 'TITIP_BAKUL' ? dpNum : undefined,
      adminOverride: adminOverrideGranted,
    });

    setCart([]);
    setBillDiscount(0);
    setCashReceivedInput('');
    setDpInput('0');
    setAdminOverrideGranted(false);
    setShowQrisDialog(false);
    onShowReceipt(trx);
  };

  const handleCheckoutClick = () => {
    if (cart.length === 0) return;
    if (isDiscountBlocked) {
      setShowAdminPinModal(true);
      return;
    }
    if (paymentMethod === 'QRIS') {
      setShowQrisDialog(true);
      return;
    }
    if (paymentMethod === 'CASH' && cashReceivedNum > 0 && cashReceivedNum < totalAkhir) {
      onToast('Uang tunai diterima masih kurang dari Total Bayar!', 'warning');
      return;
    }
    finalizeCheckout();
  };

  return (
    <div className="h-full flex overflow-hidden">
      {/* LEFT 65%: PRODUCT CATALOG */}
      <div className="w-[64%] h-full flex flex-col border-r border-slate-200/90 bg-[#F7F5F2]">
        {/* Top Controls: Search + Simulated HID Scan Bar */}
        <div className="px-5 pt-4 pb-3 bg-white border-b border-slate-200/80 space-y-3">
          <div className="flex items-center gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari nama baju, SKU (KD01), kode seri, atau warna..."
                className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-100/80 border border-slate-200 text-sm focus:bg-white focus:border-rose-500 focus:outline-none transition"
              />
            </div>

            {/* Riwayat Transaksi & Cetak Ulang Struk (Tersedia untuk Kasir & Admin) */}
            <button
              onClick={() => setShowHistoryModal(true)}
              className="flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold shrink-0 transition cursor-pointer shadow-xs"
              title="Lihat Riwayat Transaksi & Print Ulang Struk"
            >
              <History className="w-4 h-4 text-amber-300" />
              <span>Riwayat</span>
              <span className="px-1.5 py-0.5 rounded-md bg-white/15 font-mono text-[10px]">
                {transactions.length}
              </span>
            </button>

            {/* Simulated HID Barcode Scanner Quick Trigger */}
            <div className="hidden 2xl:flex items-center gap-1.5 bg-slate-800 text-white px-3 py-2 rounded-xl text-xs shrink-0">
              <Barcode className="w-4 h-4 text-emerald-400" />
              {['KD01', 'KL02', 'ST05'].map((sku) => (
                <button
                  key={sku}
                  onClick={() => {
                    const prod = products.find((p) => p.sku === sku);
                    if (prod) addProductToCart(prod, true);
                  }}
                  className="px-2 py-0.5 rounded-md bg-white/15 hover:bg-emerald-500/80 font-mono text-[11px] font-bold transition cursor-pointer"
                  title={`Simulasi tembak barcode ${sku}`}
                >
                  {sku}
                </button>
              ))}
            </div>
          </div>

          {/* Category Filter Chips */}
          <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
            {['Semua', ...availableCategories].map((cat) => {
              const active = selectedCategory === cat;
              const count =
                cat === 'Semua'
                  ? products.length
                  : products.filter((p) => p.category === cat).length;
              return (
                <button
                  key={cat}
                  onClick={() => setSelectedCategory(cat)}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition cursor-pointer flex items-center gap-1.5 ${
                    active
                      ? 'bg-rose-700 text-white shadow-sm'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  <span>{cat}</span>
                  <span
                    className={`text-[10px] font-bold px-1.5 py-0.2 rounded-full ${
                      active
                        ? 'bg-white/20 text-white'
                        : 'bg-slate-200/80 text-slate-500'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Product Grid */}
        <div className="flex-1 overflow-y-auto p-4">
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
            {filteredProducts.map((product) => {
              const inCart = cart.find((c) => c.product.sku === product.sku);
              const encCode = getFullEncryptedSku(product, config.bakulCode);
              const activePrice = getUnitPrice(product);
              const isJustScanned = lastScannedSku === product.sku;

              return (
                <button
                  key={product.sku}
                  onClick={() => addProductToCart(product)}
                  disabled={product.stock <= 0}
                  className={`text-left rounded-2xl p-3.5 bg-white border transition-all relative flex flex-col justify-between group cursor-pointer active:scale-[0.98] ${
                    isJustScanned
                      ? 'border-emerald-500 ring-2 ring-emerald-400/50 bg-emerald-50/40'
                      : inCart
                      ? 'border-rose-500 ring-1 ring-rose-500/30 shadow-sm'
                      : 'border-slate-200/90 hover:border-rose-300 hover:shadow-md'
                  } ${product.stock <= 0 ? 'opacity-50 cursor-not-allowed' : ''}`}
                >
                  {/* Top Row: Swatch + SKU Code + Stock */}
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <div className="flex items-center gap-1.5">
                        <span
                          className="w-3.5 h-3.5 rounded-full border border-black/15 shrink-0"
                          style={{ backgroundColor: product.swatchColor }}
                        />
                        <span className="font-mono text-[11px] font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-700">
                          {encCode}
                        </span>
                      </div>
                      <span
                        className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                          product.stock <= 5
                            ? 'bg-red-100 text-red-700'
                            : product.stock <= 12
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-emerald-50 text-emerald-700'
                        }`}
                      >
                        Stok {product.stock}
                      </span>
                    </div>

                    <h4 className="font-bold text-slate-900 text-sm leading-snug line-clamp-2 group-hover:text-rose-800">
                      {product.name}
                    </h4>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      {product.category} · {product.variant}
                    </p>
                  </div>

                  {/* Bottom Price Row */}
                  <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-end justify-between">
                    <div>
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        {buyerType === 'ECERAN' ? 'Harga Eceran' : 'Harga Bakul'}
                      </div>
                      <div
                        className={`text-base font-extrabold tabular-nums ${
                          buyerType === 'ECERAN'
                            ? 'text-slate-900'
                            : 'text-indigo-700'
                        }`}
                      >
                        {formatRupiah(activePrice)}
                      </div>
                      {session.role === 'admin' && (
                        <div className="text-[10px] text-amber-700 font-medium">
                          Kulak: {formatRupiah(product.hargaKulak)}
                        </div>
                      )}
                    </div>

                    {inCart ? (
                      <span className="w-7 h-7 rounded-xl bg-rose-700 text-white text-xs font-extrabold flex items-center justify-center shadow-sm">
                        {inCart.qty}
                      </span>
                    ) : (
                      <span className="w-7 h-7 rounded-xl bg-slate-100 group-hover:bg-rose-100 text-slate-500 group-hover:text-rose-700 flex items-center justify-center transition">
                        <Plus className="w-4 h-4" />
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* RIGHT 35%: CART, BUYER TYPE, DISCOUNT GUARD & CHECKOUT */}
      <div className="w-[36%] h-full bg-white flex flex-col">
        {/* Buyer Type Selector */}
        <div className="p-3.5 border-b border-slate-200 space-y-2.5">
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100">
            <button
              onClick={() => handleBuyerTypeChange('ECERAN')}
              className={`py-2 px-2.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                buyerType === 'ECERAN'
                  ? 'bg-rose-700 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <User className="w-3.5 h-3.5" />
              End Customer (Eceran)
            </button>
            <button
              onClick={() => handleBuyerTypeChange('BAKUL')}
              className={`py-2 px-2.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                buyerType === 'BAKUL'
                  ? 'bg-indigo-700 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              Bakul / Reseller
            </button>
          </div>

          {buyerType === 'BAKUL' && (
            <div className="space-y-1.5">
              {addingBakulInline ? (
                <div className="flex items-center gap-1.5 bg-indigo-50/80 border border-indigo-300 rounded-xl px-2.5 py-1.5">
                  <input
                    type="text"
                    value={customBakul}
                    onChange={(e) => setCustomBakul(e.target.value)}
                    placeholder="Nama bakul baru..."
                    className="flex-1 bg-transparent text-xs font-bold text-indigo-950 focus:outline-none"
                    autoFocus
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const name = customBakul.trim();
                      if (name) {
                        onAddBakul(name);
                        setSelectedBakul(name);
                        setCustomBakul('');
                      }
                      setAddingBakulInline(false);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-[11px] font-bold cursor-pointer"
                  >
                    Simpan
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCustomBakul('');
                      setAddingBakulInline(false);
                    }}
                    className="px-2 py-1 rounded-lg bg-white text-slate-600 text-[11px] font-bold cursor-pointer"
                  >
                    Batal
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-2 bg-indigo-50/80 border border-indigo-200/80 rounded-xl px-3 py-2">
                  <Store className="w-4 h-4 text-indigo-600 shrink-0" />
                  <select
                    value={selectedBakul}
                    onChange={(e) => {
                      setSelectedBakul(e.target.value);
                      setCustomBakul('');
                    }}
                    className="flex-1 bg-transparent text-xs font-bold text-indigo-950 focus:outline-none cursor-pointer"
                  >
                    {!bakuls.includes(selectedBakul) && selectedBakul && (
                      <option value={selectedBakul}>{selectedBakul}</option>
                    )}
                    {bakuls.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => setAddingBakulInline(true)}
                    className="px-2 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[10px] font-extrabold shrink-0 cursor-pointer"
                    title="Tambah nama bakul baru"
                  >
                    + Bakul
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Cart Items List */}
        <div className="flex-1 overflow-y-auto px-3.5 py-2.5 space-y-2">
          {cart.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center px-6 text-slate-400">
              <div className="w-14 h-14 rounded-2xl bg-slate-100 flex items-center justify-center mb-3">
                <ShoppingCart className="w-7 h-7 text-slate-300" />
              </div>
              <p className="text-sm font-semibold text-slate-600">
                Keranjang masih kosong
              </p>
              <p className="text-xs text-slate-400 mt-1">
                Tap produk di katalog kiri atau tembak barcode dengan scanner
                Bluetooth HID.
              </p>
            </div>
          ) : (
            cart.map((item) => {
              const basePrice = getUnitPrice(item.product);
              const lineFinal = Math.max(
                0,
                (basePrice -
                  (buyerType === 'ECERAN' ? item.itemDiscountPerUnit : 0)) *
                  item.qty
              );
              const itemViolation = discountValidation.violations.find(
                (v) => v.sku === item.product.sku
              );

              return (
                <div
                  key={item.product.sku}
                  className={`rounded-xl p-2.5 border transition ${
                    itemViolation && !adminOverrideGranted
                      ? 'bg-red-50/80 border-red-300'
                      : 'bg-slate-50/80 border-slate-200/80'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 truncate">
                        {item.product.name}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {item.product.sku} · {formatRupiah(basePrice)}/pcs
                      </p>
                    </div>
                    <button
                      onClick={() => updateQty(item.product.sku, -item.qty)}
                      className="text-slate-400 hover:text-red-600 p-1 cursor-pointer"
                      title="Hapus item"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="mt-2 flex items-center justify-between gap-2">
                    {/* Qty stepper */}
                    <div className="flex items-center gap-1 bg-white rounded-lg border border-slate-200 p-0.5">
                      <button
                        onClick={() => updateQty(item.product.sku, -1)}
                        className="w-6 h-6 rounded-md hover:bg-slate-100 flex items-center justify-center text-slate-700 cursor-pointer"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="w-7 text-center text-xs font-extrabold tabular-nums">
                        {item.qty}
                      </span>
                      <button
                        onClick={() => updateQty(item.product.sku, 1)}
                        className="w-6 h-6 rounded-md hover:bg-slate-100 flex items-center justify-center text-slate-700 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {/* Per-item Potong Nota (Eceran only) */}
                    {buyerType === 'ECERAN' && (
                      <div className="flex items-center gap-1">
                        <Tag className="w-3 h-3 text-rose-500" />
                        <input
                          type="number"
                          min={0}
                          step={1000}
                          value={item.itemDiscountPerUnit || ''}
                          onChange={(e) =>
                            updateItemDiscount(
                              item.product.sku,
                              Number(e.target.value) || 0
                            )
                          }
                          placeholder="Pot/pcs"
                          className="w-20 px-2 py-1 rounded-lg border border-slate-200 bg-white text-[11px] font-semibold text-right focus:border-rose-500 focus:outline-none"
                        />
                      </div>
                    )}

                    <span className="text-xs font-extrabold text-slate-900 tabular-nums">
                      {formatRupiah(lineFinal)}
                    </span>
                  </div>

                  {itemViolation && !adminOverrideGranted && (
                    <div className="mt-1.5 text-[10px] font-semibold text-red-700 bg-red-100/80 px-2 py-1 rounded-md">
                      Harga akhir ({formatRupiah(itemViolation.effectiveUnitPrice)}
                      ) ≤ Harga Bakul ({formatRupiah(itemViolation.hargaBakul)})
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Checkout Footer */}
        <div className="border-t border-slate-200 bg-slate-50/90 p-3.5 space-y-2.5">
          {/* Potong Nota Total (Eceran Only) */}
          {buyerType === 'ECERAN' && cart.length > 0 && (
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-600">
                Potong Nota (Total)
              </span>
              <div className="flex items-center gap-1.5">
                <span className="text-xs text-slate-400">Rp</span>
                <input
                  type="number"
                  min={0}
                  step={5000}
                  value={billDiscount || ''}
                  onChange={(e) => {
                    setBillDiscount(Math.max(0, Number(e.target.value) || 0));
                    setAdminOverrideGranted(false);
                  }}
                  placeholder="0"
                  className="w-28 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold text-right focus:border-rose-500 focus:outline-none"
                />
              </div>
            </div>
          )}

          {/* Discount Protection Guard Banner (PRD 3.2) */}
          {isDiscountBlocked && (
            <div className="rounded-xl bg-red-50 border border-red-300 p-2.5 space-y-2">
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <p className="text-[11px] font-bold text-red-800 leading-snug">
                  {discountValidation.message}
                </p>
              </div>
              <button
                onClick={() => setShowAdminPinModal(true)}
                className="w-full py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                Override dengan PIN Admin
              </button>
            </div>
          )}

          {adminOverrideGranted && !discountValidation.valid && (
            <div className="rounded-xl bg-amber-50 border border-amber-300 px-3 py-1.5 flex items-center gap-2 text-[11px] font-bold text-amber-800">
              <ShieldCheck className="w-4 h-4 text-amber-600 shrink-0" />
              Otorisasi Override PIN Admin aktif untuk nota ini
            </div>
          )}

          {/* Subtotal / Total */}
          <div className="space-y-1 text-xs">
            <div className="flex justify-between text-slate-500">
              <span>Subtotal ({cart.reduce((s, i) => s + i.qty, 0)} pcs)</span>
              <span className="font-semibold tabular-nums">
                {formatRupiahSpaced(subtotalBeforeDiscount)}
              </span>
            </div>
            {totalPotongNota > 0 && (
              <div className="flex justify-between text-rose-600 font-semibold">
                <span>Potong Nota</span>
                <span className="tabular-nums">
                  -{formatRupiahSpaced(totalPotongNota)}
                </span>
              </div>
            )}
            <div className="flex justify-between items-baseline pt-1 border-t border-slate-200">
              <span className="font-bold text-slate-800 text-sm">
                TOTAL BAYAR
              </span>
              <span className="text-xl font-black text-slate-950 tabular-nums">
                {formatRupiahSpaced(totalAkhir)}
              </span>
            </div>
          </div>

          {/* Payment Method Pills */}
          <div
            className={`grid gap-1.5 ${
              buyerType === 'BAKUL' ? 'grid-cols-3' : 'grid-cols-2'
            }`}
          >
            <button
              onClick={() => setPaymentMethod('CASH')}
              className={`py-2 px-2 rounded-xl border text-[11px] font-bold flex items-center justify-center gap-1 transition cursor-pointer ${
                paymentMethod === 'CASH'
                  ? 'bg-emerald-600 border-emerald-600 text-white shadow-xs'
                  : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Banknote className="w-3.5 h-3.5" />
              Cash
            </button>
            <button
              onClick={() => setPaymentMethod('QRIS')}
              className={`py-2 px-2 rounded-xl border text-[11px] font-bold flex items-center justify-center gap-1 transition cursor-pointer ${
                paymentMethod === 'QRIS'
                  ? 'bg-sky-600 border-sky-600 text-white shadow-xs'
                  : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
              }`}
            >
              <QrCode className="w-3.5 h-3.5" />
              QRIS Spiker
            </button>
            {buyerType === 'BAKUL' && (
              <button
                onClick={() => setPaymentMethod('TITIP_BAKUL')}
                className={`py-2 px-2 rounded-xl border text-[11px] font-bold flex items-center justify-center gap-1 transition cursor-pointer ${
                  paymentMethod === 'TITIP_BAKUL'
                    ? 'bg-amber-600 border-amber-600 text-white shadow-xs'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <HandCoins className="w-3.5 h-3.5" />
                Titip/Utang
              </button>
            )}
          </div>

          {/* Cash Input / DP Input */}
          {paymentMethod === 'CASH' && cart.length > 0 && (
            <div className="bg-white rounded-xl border border-slate-200 p-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-slate-600">
                  Uang Diterima
                </span>
                <input
                  type="number"
                  value={cashReceivedInput}
                  onChange={(e) => setCashReceivedInput(e.target.value)}
                  placeholder={String(totalAkhir)}
                  className="w-32 px-2.5 py-1 rounded-lg border border-slate-300 text-xs font-bold text-right focus:border-emerald-500 focus:outline-none"
                />
              </div>
              <div className="flex items-center gap-1.5">
                {[totalAkhir, 100000, 200000, 500000].map((preset, i) => (
                  <button
                    key={i}
                    onClick={() => setCashReceivedInput(String(preset))}
                    className="flex-1 py-1 rounded-md bg-slate-100 hover:bg-emerald-50 hover:text-emerald-700 text-[10px] font-bold text-slate-600 cursor-pointer"
                  >
                    {i === 0 ? 'Pas' : `${preset / 1000}rb`}
                  </button>
                ))}
              </div>
              {cashReceivedNum >= totalAkhir && cashReceivedNum > 0 && (
                <div className="flex justify-between text-xs font-bold text-emerald-700 pt-1 border-t border-slate-100">
                  <span>Kembalian</span>
                  <span>{formatRupiahSpaced(changeAmount)}</span>
                </div>
              )}
            </div>
          )}

          {paymentMethod === 'TITIP_BAKUL' && cart.length > 0 && (
            <div className="bg-amber-50/80 rounded-xl border border-amber-200 p-2.5 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-amber-900">
                  DP Awal (Boleh Rp 0)
                </span>
                <input
                  type="number"
                  min={0}
                  step={50000}
                  value={dpInput}
                  onChange={(e) => setDpInput(e.target.value)}
                  className="w-32 px-2.5 py-1 rounded-lg border border-amber-300 bg-white text-xs font-bold text-right focus:outline-none"
                />
              </div>
              <div className="flex justify-between text-[11px] font-bold text-amber-800">
                <span>Sisa Tagihan Konsinyasi</span>
                <span>{formatRupiahSpaced(Math.max(0, totalAkhir - dpNum))}</span>
              </div>
            </div>
          )}

          {/* Primary Checkout CTA */}
          <button
            onClick={handleCheckoutClick}
            disabled={cart.length === 0}
            className={`w-full py-3.5 rounded-2xl font-extrabold text-sm flex items-center justify-center gap-2 transition shadow-md cursor-pointer ${
              cart.length === 0
                ? 'bg-slate-200 text-slate-400 shadow-none cursor-not-allowed'
                : isDiscountBlocked
                ? 'bg-red-600 hover:bg-red-700 text-white shadow-red-600/20'
                : paymentMethod === 'QRIS'
                ? 'bg-sky-600 hover:bg-sky-700 text-white shadow-sky-600/20'
                : paymentMethod === 'TITIP_BAKUL'
                ? 'bg-amber-600 hover:bg-amber-700 text-white shadow-amber-600/20'
                : 'bg-rose-700 hover:bg-rose-800 text-white shadow-rose-700/25'
            }`}
          >
            <CheckCircle2 className="w-4 h-4" />
            {isDiscountBlocked
              ? 'Diblokir — Butuh PIN Admin'
              : paymentMethod === 'QRIS'
              ? 'Tampilkan Layar QRIS GoPay Spiker'
              : paymentMethod === 'TITIP_BAKUL'
              ? 'Catat Titipan & Cetak Nota Konsinyasi'
              : 'Bayar Lunas & Cetak Struk 58mm'}
          </button>
        </div>
      </div>

      {/* Modals */}
      {showAdminPinModal && (
        <AdminPinModal
          title="Override Batas Potong Nota"
          description="Potongan harga eceran menyentuh atau di bawah Harga Bakul. Masukkan PIN Admin untuk meloloskan transaksi ini."
          adminPin={config.adminPin}
          onSuccess={() => {
            setAdminOverrideGranted(true);
            setShowAdminPinModal(false);
            onToast('Override PIN Admin disetujui!', 'info');
          }}
          onClose={() => setShowAdminPinModal(false)}
        />
      )}

      {showQrisDialog && (
        <QrisGopayDialog
          totalAmount={totalAkhir}
          subtitle={
            buyerType === 'BAKUL'
              ? `Pembayaran Bakul: ${activeBakulName}`
              : `Transaksi Eceran · ${cart.reduce((s, i) => s + i.qty, 0)} item`
          }
          storeName={config.storeName}
          onConfirmPaid={() => finalizeCheckout('QRIS')}
          onCancel={() => setShowQrisDialog(false)}
        />
      )}

      {/* Modal Riwayat Transaksi Kasir (Print Ulang Struk — Tanpa HPP/Laba) */}
      {showHistoryModal && (
        <div
          onClick={() => setShowHistoryModal(false)}
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-3xl w-full max-w-3xl max-h-[85vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden"
          >
            {/* Header */}
            <div className="px-6 py-4 bg-slate-950 text-white flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-rose-600/90 flex items-center justify-center">
                  <History className="w-5 h-5 text-white" />
                </div>
                <div>
                  <h3 className="font-extrabold text-base leading-tight">
                    Riwayat Transaksi &amp; Print Ulang Struk
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Pilih transaksi untuk melihat atau mencetak ulang struk 57mm
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowHistoryModal(false)}
                className="p-2 rounded-xl hover:bg-white/10 text-slate-300 cursor-pointer"
                title="Tutup"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Search & Filter Bar */}
            <div className="px-6 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center gap-2.5 shrink-0">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={historySearch}
                  onChange={(e) => setHistorySearch(e.target.value)}
                  placeholder="Cari No Nota, nama bakul, atau nama baju..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-white border border-slate-200 text-xs focus:border-rose-500 focus:outline-none"
                />
              </div>
              <div className="flex items-center gap-1.5">
                {(['ALL', 'ECERAN', 'BAKUL'] as const).map((f) => (
                  <button
                    key={f}
                    onClick={() => setHistoryFilter(f)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition ${
                      historyFilter === f
                        ? 'bg-rose-700 text-white'
                        : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {f === 'ALL' ? 'Semua' : f === 'ECERAN' ? 'Eceran' : 'Bakul'}
                  </button>
                ))}
              </div>
            </div>

            {/* Transaction List */}
            <div className="flex-1 overflow-y-auto p-5 space-y-2.5">
              {(() => {
                const q = historySearch.trim().toLowerCase();
                const list = transactions.filter((t) => {
                  if (historyFilter !== 'ALL' && t.tipePembeli !== historyFilter) {
                    return false;
                  }
                  if (!q) return true;
                  return (
                    t.noNota.toLowerCase().includes(q) ||
                    t.namaBakul.toLowerCase().includes(q) ||
                    t.waktu.toLowerCase().includes(q) ||
                    t.details.some(
                      (d) =>
                        d.namaBaju.toLowerCase().includes(q) ||
                        d.sku.toLowerCase().includes(q)
                    )
                  );
                });

                if (list.length === 0) {
                  return (
                    <div className="py-12 text-center text-slate-400 text-sm">
                      Belum ada riwayat transaksi yang cocok.
                    </div>
                  );
                }

                return list.map((trx) => {
                  const totalQty = trx.details.reduce((s, d) => s + d.qty, 0);
                  return (
                    <div
                      key={trx.noNota}
                      className="rounded-2xl border border-slate-200 bg-white hover:border-rose-300 p-4 flex items-center justify-between gap-4 transition"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2 mb-1">
                          <span className="font-mono font-extrabold text-xs text-slate-900">
                            {trx.noNota}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              trx.tipePembeli === 'BAKUL'
                                ? 'bg-indigo-100 text-indigo-800'
                                : 'bg-rose-100 text-rose-800'
                            }`}
                          >
                            {trx.tipePembeli === 'BAKUL'
                              ? `Bakul: ${trx.namaBakul}`
                              : 'Eceran'}
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px] font-bold">
                            {trx.metodeBayar === 'TITIP_BAKUL'
                              ? 'TITIP BAKUL'
                              : trx.metodeBayar}
                          </span>
                          <span className="text-[11px] text-slate-400 font-medium">
                            {trx.waktu}
                          </span>
                        </div>
                        <div className="text-xs text-slate-600 truncate">
                          {trx.details
                            .map((d) => `${d.qty}× ${d.namaBaju}`)
                            .join(', ') || `${totalQty} pcs`}
                        </div>
                        {trx.potongNota > 0 && (
                          <div className="text-[10px] text-amber-700 font-semibold mt-0.5">
                            Potong nota: -{formatRupiah(trx.potongNota)}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        <div className="text-right">
                          <div className="text-[10px] text-slate-400 font-semibold">
                            {totalQty} pcs
                          </div>
                          <div className="font-extrabold text-sm text-slate-900">
                            {formatRupiah(trx.totalAkhir)}
                          </div>
                        </div>
                        <button
                          onClick={() => {
                            setShowHistoryModal(false);
                            onShowReceipt(trx);
                          }}
                          className="px-3.5 py-2 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          Print Ulang
                        </button>
                      </div>
                    </div>
                  );
                });
              })()}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
