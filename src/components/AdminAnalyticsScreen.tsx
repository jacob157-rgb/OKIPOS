import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Award,
  BarChart3,
  ClipboardCheck,
  Clock,
  Cloud,
  CloudOff,
  Coins,
  HandCoins,
  Lock,
  Package,
  Receipt,
  RefreshCw,
  ShieldCheck,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import {
  AppConfig,
  ConsignmentNote,
  Product,
  StockOpnameLog,
  SupplierPurchaseLog,
  Transaction,
  UserSession,
} from '../types/pos';
import { SyncStatusInfo } from '../utils/sheetsSync';
import {
  calcConsignmentTotals,
  formatRupiah,
  formatRupiahSpaced,
} from '../utils/posUtils';
import { AdminPinModal } from './AdminPinModal';

interface AdminAnalyticsScreenProps {
  session: UserSession;
  config: AppConfig;
  products: Product[];
  transactions: Transaction[];
  consignments: ConsignmentNote[];
  supplierLogs: SupplierPurchaseLog[];
  stockOpnameLogs: StockOpnameLog[];
  syncStatus: SyncStatusInfo;
  onSyncNow: () => void;
  onShowReceipt: (trx: Transaction) => void;
}

function parseIndoDateMs(raw: string): number | null {
  const m = String(raw || '')
    .trim()
    .match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2}))?/);
  if (m) {
    const dd = Number(m[1]);
    const mm = Number(m[2]) - 1;
    const yyyy = Number(m[3]);
    const hh = Number(m[4] || 0);
    const mi = Number(m[5] || 0);
    const d = new Date(yyyy, mm, dd, hh, mi);
    if (!Number.isNaN(d.getTime())) return d.getTime();
  }
  const fallback = Date.parse(raw);
  return Number.isNaN(fallback) ? null : fallback;
}

export const AdminAnalyticsScreen: React.FC<AdminAnalyticsScreenProps> = ({
  session,
  config,
  products,
  transactions,
  consignments,
  supplierLogs,
  stockOpnameLogs,
  syncStatus,
  onSyncNow,
  onShowReceipt,
}) => {
  const [temporarilyUnlocked, setTemporarilyUnlocked] = useState(false);
  const [showPinModal, setShowPinModal] = useState(false);
  const [ledgerTab, setLedgerTab] = useState<'transaksi' | 'kulak' | 'opname'>(
    'transaksi'
  );

  const hasAccess = session.role === 'admin' || temporarilyUnlocked;

  const stats = useMemo(() => {
    let omzetEceran = 0;
    let omzetBakulLunas = 0;
    let totalLabaBersih = 0;
    let totalHppTerjual = 0;

    const productSales: Record<
      string,
      { sku: string; name: string; qty: number; revenue: number; profit: number }
    > = {};
    const lastSaleMsBySku: Record<string, number> = {};

    for (const trx of transactions) {
      const trxMs = parseIndoDateMs(trx.waktu) ?? trx.timestampMs;
      if (trx.metodeBayar === 'TITIP_BAKUL') continue;
      if (trx.tipePembeli === 'ECERAN') {
        omzetEceran += trx.totalAkhir;
      } else {
        omzetBakulLunas += trx.totalAkhir;
      }
      totalLabaBersih += trx.labaBersih;
      totalHppTerjual += trx.totalHpp;

      for (const d of trx.details) {
        const skuKey = d.sku.trim().toUpperCase();
        if (trxMs && (!lastSaleMsBySku[skuKey] || trxMs > lastSaleMsBySku[skuKey])) {
          lastSaleMsBySku[skuKey] = trxMs;
        }
        if (!productSales[skuKey]) {
          productSales[skuKey] = {
            sku: skuKey,
            name: d.namaBaju,
            qty: 0,
            revenue: 0,
            profit: 0,
          };
        }
        productSales[skuKey].qty += d.qty;
        productSales[skuKey].revenue += d.subtotalItem;
        productSales[skuKey].profit += d.labaItem;
      }
    }

    let totalPiutangBakul = 0;
    for (const c of consignments) {
      const t = calcConsignmentTotals(c);
      if (c.status === 'AKTIF') {
        totalPiutangBakul += t.sisaTagihan;
      } else {
        omzetBakulLunas += t.totalLakuValue;
        totalLabaBersih += t.labaLaku;
        const settledMs = parseIndoDateMs(c.settledAt || c.tanggalAmbil);
        for (const item of c.items) {
          const qtyLaku = Math.max(0, item.qtyAmbil - item.qtyRetur);
          if (qtyLaku <= 0) continue;
          const skuKey = item.sku.trim().toUpperCase();
          totalHppTerjual += qtyLaku * item.hargaKulak;
          if (
            settledMs &&
            (!lastSaleMsBySku[skuKey] || settledMs > lastSaleMsBySku[skuKey])
          ) {
            lastSaleMsBySku[skuKey] = settledMs;
          }
          if (!productSales[skuKey]) {
            productSales[skuKey] = {
              sku: skuKey,
              name: item.namaBaju,
              qty: 0,
              revenue: 0,
              profit: 0,
            };
          }
          productSales[skuKey].qty += qtyLaku;
          productSales[skuKey].revenue += qtyLaku * item.hargaBakul;
          productSales[skuKey].profit +=
            qtyLaku * (item.hargaBakul - item.hargaKulak);
        }
      }
    }

    // Total Keseluruhan Modal Masuk (Kulak Supplier)
    let totalModalMasuk = 0;
    let totalQtyKulakMasuk = 0;
    for (const log of supplierLogs) {
      totalModalMasuk += Number(log.totalModal) || 0;
      totalQtyKulakMasuk += Number(log.qtyMasuk) || 0;
    }

    // Nilai Aset Modal Stok Tersedia Saat Ini
    let totalModalStokTersedia = 0;
    let totalStokPcs = 0;
    for (const p of products) {
      const s = Math.max(0, Number(p.stock) || 0);
      totalStokPcs += s;
      totalModalStokTersedia += s * (Number(p.hargaKulak) || 0);
    }

    // Total Dampak Selisih Opname
    const totalNilaiSelisihOpname = stockOpnameLogs.reduce(
      (sum, o) => sum + (Number(o.nilaiSelisih) || 0),
      0
    );

    const nowMs = Date.now();
    const slowMoving = products
      .map((p) => {
        const skuKey = p.sku.trim().toUpperCase();
        const lastMs = lastSaleMsBySku[skuKey];
        const computedDays = lastMs
          ? Math.max(0, Math.floor((nowMs - lastMs) / (1000 * 60 * 60 * 24)))
          : p.daysSinceLastSale;
        return { ...p, computedDays, neverSold: !lastMs && p.daysSinceLastSale === 0 };
      })
      .filter((p) => p.stock > 0 && (p.computedDays >= 3 || p.neverSold))
      .sort((a, b) => {
        if (a.neverSold !== b.neverSold) return a.neverSold ? -1 : 1;
        return b.computedDays - a.computedDays || b.stock * b.hargaKulak - a.stock * a.hargaKulak;
      })
      .slice(0, 5);

    const salesArr = Object.values(productSales);
    const topByQty = [...salesArr].sort((a, b) => b.qty - a.qty).slice(0, 5);
    const topByRevenue = [...salesArr]
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5);

    return {
      omzetEceran,
      omzetBakulLunas,
      totalPiutangBakul,
      totalLabaBersih,
      totalHppTerjual,
      totalModalMasuk,
      totalQtyKulakMasuk,
      totalModalStokTersedia,
      totalStokPcs,
      totalNilaiSelisihOpname,
      topByQty,
      topByRevenue,
      slowMoving,
    };
  }, [transactions, consignments, products, supplierLogs, stockOpnameLogs]);

  if (!hasAccess) {
    return (
      <div className="h-full bg-[#F7F5F2] flex items-center justify-center p-8">
        <div className="bg-white rounded-3xl border border-slate-200 shadow-lg max-w-md w-full p-8 text-center">
          <div className="w-16 h-16 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center mx-auto mb-4">
            <Lock className="w-8 h-8" />
          </div>
          <h2 className="text-xl font-extrabold text-slate-900">
            Dashboard Statistik &amp; Laba Bersih
          </h2>
          <p className="text-sm text-slate-500 mt-2 leading-relaxed">
            Halaman ini menampilkan <strong>Harga Kulak (HPP)</strong>,{' '}
            <strong>Total Modal Masuk</strong>, dan{' '}
            <strong>Laba Bersih Toko</strong> sehingga diproteksi khusus untuk{' '}
            <strong>Admin</strong>.
          </p>
          <button
            onClick={() => setShowPinModal(true)}
            className="mt-6 w-full py-3.5 rounded-2xl bg-amber-600 hover:bg-amber-700 text-white font-extrabold text-sm flex items-center justify-center gap-2 shadow-sm cursor-pointer"
          >
            <ShieldCheck className="w-4 h-4" />
            Buka dengan PIN Admin
          </button>
        </div>

        {showPinModal && (
          <AdminPinModal
            title="Akses Dashboard Admin"
            description="Masukkan PIN Admin untuk melihat laporan omzet, modal masuk, piutang konsinyasi, dan laba bersih toko."
            adminPin={config.adminPin}
            onSuccess={() => {
              setTemporarilyUnlocked(true);
              setShowPinModal(false);
            }}
            onClose={() => setShowPinModal(false)}
          />
        )}
      </div>
    );
  }

  const maxQty = Math.max(1, ...stats.topByQty.map((x) => x.qty));
  const maxRev = Math.max(1, ...stats.topByRevenue.map((x) => x.revenue));

  return (
    <div className="h-full overflow-y-auto bg-[#F7F5F2] p-6 space-y-5">
      {/* Header + Live Sync Indicator */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900">
            Dashboard Analitik &amp; Profit — Admin
          </h2>
          <p className="text-xs text-slate-500">
            Diperbarui langsung secara real-time setiap transaksi, kulak masuk,
            retur, stok opname &amp; sinkronisasi Google Sheets
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={onSyncNow}
            disabled={syncStatus.syncing}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
              syncStatus.connected
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100'
                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
            title="Tarik data terbaru dari Google Sheets sekarang"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${syncStatus.syncing ? 'animate-spin' : ''}`}
            />
            {syncStatus.syncing
              ? 'Memperbarui Live...'
              : syncStatus.lastSyncedAt
              ? `Live Sync · ${syncStatus.lastSyncedAt}`
              : 'Refresh Live'}
          </button>
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-amber-100 text-amber-900 text-xs font-bold">
            <ShieldCheck className="w-4 h-4" />
            Mode Admin Aktif
          </div>
        </div>
      </div>

      {/* 6 Financial & Capital KPI Cards (3x2 Grid for Tablet Landscape) */}
      <div className="grid grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500 mb-2">
            <span>Omzet Eceran</span>
            <Coins className="w-4 h-4 text-rose-600" />
          </div>
          <div className="text-2xl font-black text-slate-900 tabular-nums">
            {formatRupiahSpaced(stats.omzetEceran)}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            Penjualan End Customer (Lunas)
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500 mb-2">
            <span>Omzet Bakul Lunas</span>
            <BarChart3 className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="text-2xl font-black text-indigo-950 tabular-nums">
            {formatRupiahSpaced(stats.omzetBakulLunas)}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            Tunai/QRIS + Konsinyasi Lunas
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-amber-200 p-4 shadow-xs bg-amber-50/40">
          <div className="flex items-center justify-between text-xs font-bold text-amber-800 mb-2">
            <span>Piutang Titipan Bakul</span>
            <HandCoins className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-2xl font-black text-amber-950 tabular-nums">
            {formatRupiahSpaced(stats.totalPiutangBakul)}
          </div>
          <div className="text-[11px] text-amber-700 mt-1">
            {consignments.filter((c) => c.status === 'AKTIF').length} nota
            konsinyasi aktif
          </div>
        </div>

        {/* NEW: Total Keseluruhan Modal yang Masuk */}
        <div className="bg-gradient-to-br from-sky-700 to-blue-800 text-white rounded-2xl p-4 shadow-md">
          <div className="flex items-center justify-between text-xs font-bold text-sky-100 mb-2">
            <span>Total Keseluruhan Modal Masuk</span>
            <Wallet className="w-4 h-4 text-sky-200" />
          </div>
          <div className="text-2xl font-black tabular-nums">
            {formatRupiahSpaced(stats.totalModalMasuk)}
          </div>
          <div className="text-[11px] text-sky-100/90 mt-1">
            {supplierLogs.length} catatan kulak · {stats.totalQtyKulakMasuk} pcs
            barang masuk
          </div>
        </div>

        {/* NEW: Nilai Aset Modal Stok Tersedia */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500 mb-2">
            <span>Modal Stok Tersedia (Aset)</span>
            <Package className="w-4 h-4 text-slate-600" />
          </div>
          <div className="text-2xl font-black text-slate-900 tabular-nums">
            {formatRupiahSpaced(stats.totalModalStokTersedia)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {stats.totalStokPcs} pcs di toko · HPP Terjual{' '}
            <strong className="text-slate-700">
              {formatRupiah(stats.totalHppTerjual)}
            </strong>
          </div>
        </div>

        <div className="bg-gradient-to-br from-emerald-700 to-teal-700 text-white rounded-2xl p-4 shadow-md">
          <div className="flex items-center justify-between text-xs font-bold text-emerald-100 mb-2">
            <span>Laba Bersih (Net Profit)</span>
            <TrendingUp className="w-4 h-4 text-emerald-200" />
          </div>
          <div className="text-2xl font-black tabular-nums">
            {formatRupiahSpaced(stats.totalLabaBersih)}
          </div>
          <div className="text-[11px] text-emerald-100/85 mt-1">
            Harga Jual Terjadi − Harga Kulak (HPP)
          </div>
        </div>
      </div>

      {/* 3 Analytical Panels */}
      <div className="grid grid-cols-3 gap-4">
        {/* Top Selling by Qty */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
          <div className="flex items-center gap-2 mb-4">
            <Award className="w-4 h-4 text-rose-600" />
            <h3 className="text-sm font-extrabold text-slate-900">
              Produk Paling Laku (Top Qty)
            </h3>
          </div>
          {stats.topByQty.length === 0 ? (
            <p className="text-xs text-slate-400">Belum ada penjualan lunas.</p>
          ) : (
            <div className="space-y-3">
              {stats.topByQty.map((item, idx) => (
                <div key={item.sku} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-800 truncate pr-2">
                      {idx + 1}. {item.name}
                    </span>
                    <span className="font-extrabold text-rose-700 shrink-0">
                      {item.qty} pcs
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-rose-600"
                      style={{ width: `${(item.qty / maxQty) * 100}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Top Revenue & Profit */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
          <div className="flex items-center gap-2 mb-4">
            <TrendingUp className="w-4 h-4 text-emerald-600" />
            <h3 className="text-sm font-extrabold text-slate-900">
              Omzet &amp; Profit Tertinggi
            </h3>
          </div>
          {stats.topByRevenue.length === 0 ? (
            <p className="text-xs text-slate-400">Belum ada penjualan lunas.</p>
          ) : (
            <div className="space-y-3">
              {stats.topByRevenue.map((item) => (
                <div key={item.sku} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-800 truncate pr-2">
                      {item.name}
                    </span>
                    <span className="font-extrabold text-slate-900 tabular-nums shrink-0">
                      {formatRupiah(item.revenue)}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="flex-1 h-2 rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-emerald-600"
                        style={{ width: `${(item.revenue / maxRev) * 100}%` }}
                      />
                    </div>
                    <span className="text-[10px] font-bold text-emerald-700 shrink-0 tabular-nums">
                      +{formatRupiah(item.profit)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Slow Moving Stock */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
          <div className="flex items-center gap-2 mb-4">
            <Clock className="w-4 h-4 text-amber-600" />
            <h3 className="text-sm font-extrabold text-slate-900">
              Stok Mengendap (Slow Moving)
            </h3>
          </div>
          {stats.slowMoving.length === 0 ? (
            <p className="text-xs text-slate-400">
              Semua produk aktif terjual baru-baru ini.
            </p>
          ) : (
            <div className="space-y-2.5">
              {stats.slowMoving.map((p) => (
                <div
                  key={p.sku}
                  className="p-2.5 rounded-xl bg-amber-50/60 border border-amber-200/70 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-slate-900 truncate">
                      {p.name}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {p.sku} · Sisa {p.stock} pcs · Modal{' '}
                      {formatRupiah(p.stock * p.hargaKulak)}
                    </div>
                  </div>
                  <span className="px-2 py-1 rounded-lg bg-amber-200/80 text-amber-950 font-extrabold text-[10px] shrink-0 flex items-center gap-1">
                    <AlertCircle className="w-3 h-3" />
                    {p.neverSold ? 'Blm laku' : `${p.computedDays} hr`}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Live Multi-Tab Ledger: Transaksi / Modal Masuk (Kulak) / Stok Opname */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-1.5 p-1 rounded-xl bg-slate-100 text-xs font-bold">
            <button
              onClick={() => setLedgerTab('transaksi')}
              className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 cursor-pointer transition ${
                ledgerTab === 'transaksi'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              <Receipt className="w-3.5 h-3.5" />
              Transaksi ({transactions.length})
            </button>
            <button
              onClick={() => setLedgerTab('kulak')}
              className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 cursor-pointer transition ${
                ledgerTab === 'kulak'
                  ? 'bg-white text-sky-900 shadow-xs'
                  : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              <Wallet className="w-3.5 h-3.5" />
              Modal Masuk / Kulak ({supplierLogs.length})
            </button>
            <button
              onClick={() => setLedgerTab('opname')}
              className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 cursor-pointer transition ${
                ledgerTab === 'opname'
                  ? 'bg-white text-emerald-900 shadow-xs'
                  : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              <ClipboardCheck className="w-3.5 h-3.5" />
              Stok Opname ({stockOpnameLogs.length})
            </button>
          </div>
          <span className="text-xs text-slate-400">
            {ledgerTab === 'transaksi'
              ? 'Klik nota untuk melihat struk 58mm'
              : ledgerTab === 'kulak'
              ? `Total Modal Masuk: ${formatRupiahSpaced(stats.totalModalMasuk)}`
              : `Total Dampak Opname: ${
                  stats.totalNilaiSelisihOpname >= 0 ? '+' : ''
                }${formatRupiah(stats.totalNilaiSelisihOpname)}`}
          </span>
        </div>

        {ledgerTab === 'transaksi' && (
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-4 font-bold">No_Nota</th>
                <th className="py-2.5 px-3 font-bold">Waktu</th>
                <th className="py-2.5 px-3 font-bold">Tipe / Bakul</th>
                <th className="py-2.5 px-3 font-bold">Metode</th>
                <th className="py-2.5 px-3 font-bold text-right">Total_Akhir</th>
                <th className="py-2.5 px-3 font-bold text-right">Total_HPP</th>
                <th className="py-2.5 px-3 font-bold text-right">Laba_Bersih</th>
                <th className="py-2.5 px-4 font-bold text-center">
                  Sheets Sync
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {transactions.map((trx) => (
                <tr
                  key={trx.noNota}
                  onClick={() => onShowReceipt(trx)}
                  className="hover:bg-rose-50/40 cursor-pointer"
                >
                  <td className="py-2.5 px-4 font-mono font-bold text-rose-700">
                    {trx.noNota}
                  </td>
                  <td className="py-2.5 px-3 text-slate-500">{trx.waktu}</td>
                  <td className="py-2.5 px-3">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold mr-1.5 ${
                        trx.tipePembeli === 'ECERAN'
                          ? 'bg-rose-100 text-rose-800'
                          : 'bg-indigo-100 text-indigo-800'
                      }`}
                    >
                      {trx.tipePembeli}
                    </span>
                    {trx.tipePembeli === 'BAKUL' && (
                      <span className="text-slate-700 font-semibold">
                        {trx.namaBakul}
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 px-3 font-semibold text-slate-700">
                    {trx.metodeBayar}
                  </td>
                  <td className="py-2.5 px-3 text-right font-extrabold text-slate-900 tabular-nums">
                    {formatRupiah(trx.totalAkhir)}
                  </td>
                  <td className="py-2.5 px-3 text-right text-slate-600 tabular-nums">
                    {formatRupiah(trx.totalHpp)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-extrabold text-emerald-700 tabular-nums">
                    +{formatRupiah(trx.labaBersih)}
                  </td>
                  <td className="py-2.5 px-4 text-center">
                    {trx.isSynced ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-bold text-[10px]">
                        <Cloud className="w-3 h-3" /> Synced
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold text-[10px]">
                        <CloudOff className="w-3 h-3" /> Offline Queue
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {ledgerTab === 'kulak' && (
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-4 font-bold">ID_Kulak</th>
                <th className="py-2.5 px-3 font-bold">Tanggal</th>
                <th className="py-2.5 px-3 font-bold">Supplier</th>
                <th className="py-2.5 px-3 font-bold">Produk</th>
                <th className="py-2.5 px-3 font-bold text-center">Qty Masuk</th>
                <th className="py-2.5 px-3 font-bold text-right">Harga Kulak</th>
                <th className="py-2.5 px-4 font-bold text-right">Total Modal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {supplierLogs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400">
                    Belum ada catatan kulak barang masuk.
                  </td>
                </tr>
              ) : (
                supplierLogs.map((log) => (
                  <tr key={log.idKulak} className="hover:bg-sky-50/40">
                    <td className="py-2.5 px-4 font-mono font-bold text-sky-700">
                      {log.idKulak}
                    </td>
                    <td className="py-2.5 px-3 text-slate-500">{log.tanggal}</td>
                    <td className="py-2.5 px-3 font-semibold text-slate-800">
                      {log.supplier}
                    </td>
                    <td className="py-2.5 px-3">
                      <span className="font-mono font-bold mr-1.5">
                        {log.sku}
                      </span>
                      {log.namaBaju}
                    </td>
                    <td className="py-2.5 px-3 text-center font-extrabold text-emerald-700">
                      +{log.qtyMasuk}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums text-slate-600">
                      {formatRupiah(log.hargaKulak)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-extrabold text-sky-900 tabular-nums">
                      {formatRupiah(log.totalModal)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        )}

        {ledgerTab === 'opname' && (
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-4 font-bold">ID_Opname</th>
                <th className="py-2.5 px-3 font-bold">Tanggal</th>
                <th className="py-2.5 px-3 font-bold">Petugas</th>
                <th className="py-2.5 px-3 font-bold">Produk</th>
                <th className="py-2.5 px-3 font-bold text-center">
                  Sistem → Fisik
                </th>
                <th className="py-2.5 px-3 font-bold text-center">Selisih</th>
                <th className="py-2.5 px-3 font-bold text-right">
                  Nilai Selisih
                </th>
                <th className="py-2.5 px-4 font-bold">Catatan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {stockOpnameLogs.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-400">
                    Belum ada riwayat stok opname. Buka tab Master Stok → Stok
                    Opname untuk memulai audit stok fisik.
                  </td>
                </tr>
              ) : (
                stockOpnameLogs.map((o) => (
                  <tr key={o.idOpname} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-mono font-bold text-slate-700">
                      {o.idOpname}
                    </td>
                    <td className="py-2.5 px-3 text-slate-500">{o.tanggal}</td>
                    <td className="py-2.5 px-3 font-semibold text-slate-700">
                      {o.petugas}
                    </td>
                    <td className="py-2.5 px-3">
                      <span className="font-mono font-bold mr-1.5">
                        {o.sku}
                      </span>
                      {o.namaBaju}
                    </td>
                    <td className="py-2.5 px-3 text-center font-mono tabular-nums text-slate-700">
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
        )}
      </div>
    </div>
  );
};
