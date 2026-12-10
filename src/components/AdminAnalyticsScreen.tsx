import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Award,
  BarChart3,
  Clock,
  Cloud,
  CloudOff,
  Coins,
  HandCoins,
  Lock,
  Receipt,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import {
  AppConfig,
  ConsignmentNote,
  Product,
  Transaction,
  UserSession,
} from '../types/pos';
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
  onShowReceipt: (trx: Transaction) => void;
}

export const AdminAnalyticsScreen: React.FC<AdminAnalyticsScreenProps> = ({
  session,
  config,
  products,
  transactions,
  consignments,
  onShowReceipt,
}) => {
  const [temporarilyUnlocked, setTemporarilyUnlocked] = useState(false);
  const [showPinModal, setShowPinModal] = useState(false);

  const hasAccess = session.role === 'admin' || temporarilyUnlocked;

  const stats = useMemo(() => {
    let omzetEceran = 0;
    let omzetBakulLunas = 0;
    let totalLabaBersih = 0;

    const productSales: Record<
      string,
      { sku: string; name: string; qty: number; revenue: number; profit: number }
    > = {};

    for (const trx of transactions) {
      if (trx.metodeBayar === 'TITIP_BAKUL') continue;
      if (trx.tipePembeli === 'ECERAN') {
        omzetEceran += trx.totalAkhir;
      } else {
        omzetBakulLunas += trx.totalAkhir;
      }
      totalLabaBersih += trx.labaBersih;

      for (const d of trx.details) {
        if (!productSales[d.sku]) {
          productSales[d.sku] = {
            sku: d.sku,
            name: d.namaBaju,
            qty: 0,
            revenue: 0,
            profit: 0,
          };
        }
        productSales[d.sku].qty += d.qty;
        productSales[d.sku].revenue += d.subtotalItem;
        productSales[d.sku].profit += d.labaItem;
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
        for (const item of c.items) {
          const qtyLaku = Math.max(0, item.qtyAmbil - item.qtyRetur);
          if (qtyLaku <= 0) continue;
          if (!productSales[item.sku]) {
            productSales[item.sku] = {
              sku: item.sku,
              name: item.namaBaju,
              qty: 0,
              revenue: 0,
              profit: 0,
            };
          }
          productSales[item.sku].qty += qtyLaku;
          productSales[item.sku].revenue += qtyLaku * item.hargaBakul;
          productSales[item.sku].profit +=
            qtyLaku * (item.hargaBakul - item.hargaKulak);
        }
      }
    }

    const salesArr = Object.values(productSales);
    const topByQty = [...salesArr].sort((a, b) => b.qty - a.qty).slice(0, 5);
    const topByRevenue = [...salesArr]
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5);
    const slowMoving = [...products]
      .filter((p) => p.daysSinceLastSale >= 3)
      .sort((a, b) => b.daysSinceLastSale - a.daysSinceLastSale)
      .slice(0, 5);

    return {
      omzetEceran,
      omzetBakulLunas,
      totalPiutangBakul,
      totalLabaBersih,
      topByQty,
      topByRevenue,
      slowMoving,
    };
  }, [transactions, consignments, products]);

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
            Halaman ini menampilkan <strong>Harga Kulak (HPP)</strong> dan{' '}
            <strong>Laba Bersih Toko</strong> sehingga diproteksi khusus untuk{' '}
            <strong>Administrator (Bu Oki)</strong>.
          </p>
          <button
            onClick={() => setShowPinModal(true)}
            className="mt-6 w-full py-3.5 rounded-2xl bg-amber-600 hover:bg-amber-700 text-white font-extrabold text-sm flex items-center justify-center gap-2 shadow-sm cursor-pointer"
          >
            <ShieldCheck className="w-4 h-4" />
            Buka dengan PIN Bu Oki (Demo: {config.adminPin})
          </button>
        </div>

        {showPinModal && (
          <AdminPinModal
            title="Akses Dashboard Admin"
            description="Masukkan PIN Bu Oki untuk melihat laporan omzet, piutang konsinyasi, dan laba bersih toko."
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
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900">
            Dashboard Analitik &amp; Profit — Bu Oki
          </h2>
          <p className="text-xs text-slate-500">
            Tersinkronisasi langsung dengan tab{' '}
            <span className="font-mono font-semibold">Dashboard_Statistik</span>{' '}
            Google Sheets
          </p>
        </div>
        <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-amber-100 text-amber-900 text-xs font-bold">
          <ShieldCheck className="w-4 h-4" />
          Mode Admin Aktif (HPP &amp; Net Profit Terbuka)
        </div>
      </div>

      {/* 4 Financial KPI Cards (PRD 3.6) */}
      <div className="grid grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500 mb-2">
            <span>Omzet Eceran</span>
            <Coins className="w-4 h-4 text-rose-600" />
          </div>
          <div className="text-2xl font-black text-slate-900 tabular-nums">
            {formatRupiahSpaced(stats.omzetEceran)}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            Penjualan End Customer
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

        <div className="bg-gradient-to-br from-emerald-700 to-teal-700 text-white rounded-2xl p-4 shadow-md">
          <div className="flex items-center justify-between text-xs font-bold text-emerald-100 mb-2">
            <span>Laba Bersih (Net Profit)</span>
            <TrendingUp className="w-4 h-4 text-emerald-200" />
          </div>
          <div className="text-2xl font-black tabular-nums">
            {formatRupiahSpaced(stats.totalLabaBersih)}
          </div>
          <div className="text-[11px] text-emerald-100/85 mt-1">
            Harga Jual Terjadi − Harga Kulak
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
        </div>

        {/* Top Revenue & Profit */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
          <div className="flex items-center gap-2 mb-4">
            <TrendingUp className="w-4 h-4 text-emerald-600" />
            <h3 className="text-sm font-extrabold text-slate-900">
              Omzet &amp; Profit Tertinggi
            </h3>
          </div>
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
        </div>

        {/* Slow Moving Stock */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
          <div className="flex items-center gap-2 mb-4">
            <Clock className="w-4 h-4 text-amber-600" />
            <h3 className="text-sm font-extrabold text-slate-900">
              Stok Mengendap (Slow Moving)
            </h3>
          </div>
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
                  {p.daysSinceLastSale} hr
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Recent Transactions Ledger */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Receipt className="w-4 h-4 text-slate-500" />
            <h3 className="text-sm font-extrabold text-slate-900">
              Riwayat Transaksi Terbaru (Sheet: Transaksi)
            </h3>
          </div>
          <span className="text-xs text-slate-400">
            Klik nota untuk melihat struk 58mm
          </span>
        </div>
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
              <th className="py-2.5 px-4 font-bold text-center">Sheets Sync</th>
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
      </div>
    </div>
  );
};
