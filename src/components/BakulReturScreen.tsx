import React, { useEffect, useMemo, useState } from 'react';
import {
  Banknote,
  Barcode,
  CheckCircle2,
  ClipboardList,
  HandCoins,
  Minus,
  Plus,
  Printer,
  QrCode,
  RotateCcw,
} from 'lucide-react';
import { AppConfig, ConsignmentNote, Product, UserSession } from '../types/pos';
import {
  buildConsignmentSettlementReceipt58mm,
  calcConsignmentTotals,
  formatRupiah,
  formatRupiahSpaced,
} from '../utils/posUtils';
import { QrisGopayDialog } from './QrisGopayDialog';
import { createHidScannerController } from '../utils/hidScanner';

interface BakulReturScreenProps {
  session: UserSession;
  config: AppConfig;
  products?: Product[];
  consignments: ConsignmentNote[];
  onReturItem: (idTitipan: string, sku: string, delta: number) => void;
  onSettleConsignment: (
    idTitipan: string,
    method: 'CASH' | 'QRIS'
  ) => ConsignmentNote | undefined;
  onShowCustomReceipt: (title: string, receiptText: string) => void;
  onToast: (msg: string, tone?: 'success' | 'info' | 'warning') => void;
  onBarcodeScanned?: (code: string) => void;
}

export const BakulReturScreen: React.FC<BakulReturScreenProps> = ({
  session,
  config,
  products = [],
  consignments,
  onReturItem,
  onSettleConsignment,
  onShowCustomReceipt,
  onToast,
  onBarcodeScanned,
}) => {
  const [filterStatus, setFilterStatus] = useState<'ALL' | 'AKTIF' | 'LUNAS'>(
    'AKTIF'
  );
  const [selectedId, setSelectedId] = useState<string>(
    consignments.find((c) => c.status === 'AKTIF')?.idTitipan ||
      consignments[0]?.idTitipan ||
      ''
  );
  const [showQrisSettle, setShowQrisSettle] = useState(false);

  const filteredNotes = useMemo(() => {
    if (filterStatus === 'ALL') return consignments;
    return consignments.filter((c) => c.status === filterStatus);
  }, [consignments, filterStatus]);

  const activeNote = useMemo(
    () =>
      consignments.find((c) => c.idTitipan === selectedId) ||
      filteredNotes[0] ||
      null,
    [consignments, selectedId, filteredNotes]
  );

  // Global HID Barcode Scanner Listener for Retur Bakul (Android Chrome optimized)
  useEffect(() => {
    const controller = createHidScannerController({
      shouldIgnoreTarget: (target) => {
        if (!activeNote || activeNote.status !== 'AKTIF' || showQrisSettle) {
          return true;
        }
        return Boolean(
          target &&
            (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')
        );
      },
      onScan: (ev) => {
        if (!activeNote || activeNote.status !== 'AKTIF') return;
        const fullCode = ev.code.trim().toUpperCase();
        onBarcodeScanned?.(fullCode);
        const skuPart = fullCode.split('-')[0];
        const boundProd = products.find(
          (p) => p.barcode && p.barcode.toUpperCase() === fullCode
        );
        const item = activeNote.items.find(
          (i) =>
            i.sku.toUpperCase() === skuPart ||
            (boundProd && i.sku.toUpperCase() === boundProd.sku.toUpperCase())
        );
        if (!item) {
          onToast(
            `SKU ${fullCode} tidak ada di nota titipan ${activeNote.idTitipan}`,
            'warning'
          );
          return;
        }
        if (item.qtyRetur >= item.qtyAmbil) {
          onToast(`Semua unit ${item.sku} sudah diretur`, 'warning');
          return;
        }
        onReturItem(activeNote.idTitipan, item.sku, 1);
        onToast(
          `Retur HID Scan: +1 ${item.namaBaju} kembali ke stok toko`,
          'success'
        );
      },
    });
    controller.attach();
    return () => controller.detach();
  }, [activeNote, products, showQrisSettle, onReturItem, onToast, onBarcodeScanned]);

  // Overall Summary KPIs
  const summary = useMemo(() => {
    let totalPiutangAktif = 0;
    let activeCount = 0;
    let pcsDiBakul = 0;
    for (const c of consignments) {
      if (c.status === 'AKTIF') {
        activeCount++;
        const t = calcConsignmentTotals(c);
        totalPiutangAktif += t.sisaTagihan;
        pcsDiBakul += t.qtyLakuTotal;
      }
    }
    return { totalPiutangAktif, activeCount, pcsDiBakul };
  }, [consignments]);

  const activeTotals = activeNote ? calcConsignmentTotals(activeNote) : null;

  const handleSettle = (method: 'CASH' | 'QRIS') => {
    if (!activeNote) return;
    const settled = onSettleConsignment(activeNote.idTitipan, method);
    setShowQrisSettle(false);
    if (settled) {
      const receipt = buildConsignmentSettlementReceipt58mm(
        settled,
        session.name,
        config.storeName,
        config.storeAddress
      );
      onShowCustomReceipt('Nota Retur & Pelunasan Bakul', receipt);
    }
  };

  return (
    <div className="h-full flex overflow-hidden bg-[#F7F5F2]">
      {/* LEFT 38%: LIST OF CONSIGNMENT NOTES */}
      <div className="w-[38%] h-full bg-white border-r border-slate-200 flex flex-col">
        <div className="p-4 border-b border-slate-200 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-extrabold text-slate-900">
                Buku Besar Konsinyasi &amp; Retur
              </h2>
              <p className="text-xs text-slate-500">
                Worksheet: <span className="font-mono">Konsinyasi_Bakul</span>
              </p>
            </div>
            <HandCoins className="w-5 h-5 text-amber-600" />
          </div>

          {/* Mini Summary Strip */}
          <div className="grid grid-cols-2 gap-2">
            <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200/80">
              <div className="text-[10px] font-bold uppercase text-amber-800">
                Total Piutang Aktif
              </div>
              <div className="text-sm font-black text-amber-950 tabular-nums mt-0.5">
                {formatRupiahSpaced(summary.totalPiutangAktif)}
              </div>
            </div>
            <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
              <div className="text-[10px] font-bold uppercase text-slate-500">
                Titipan Beredar
              </div>
              <div className="text-sm font-black text-slate-900 mt-0.5">
                {summary.activeCount} Nota · {summary.pcsDiBakul} pcs
              </div>
            </div>
          </div>

          {/* Filter Pills */}
          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100 text-xs font-bold">
            {(['AKTIF', 'LUNAS', 'ALL'] as const).map((st) => (
              <button
                key={st}
                onClick={() => setFilterStatus(st)}
                className={`py-1.5 rounded-lg transition cursor-pointer ${
                  filterStatus === st
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                {st === 'ALL' ? 'Semua' : st}
              </button>
            ))}
          </div>
        </div>

        {/* Notes List */}
        <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
          {filteredNotes.map((note) => {
            const t = calcConsignmentTotals(note);
            const selected = activeNote?.idTitipan === note.idTitipan;
            return (
              <button
                key={note.idTitipan}
                onClick={() => setSelectedId(note.idTitipan)}
                className={`w-full text-left p-3.5 rounded-2xl border transition cursor-pointer ${
                  selected
                    ? 'border-rose-600 bg-rose-50/50 ring-1 ring-rose-500/30 shadow-xs'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="font-bold text-sm text-slate-900 truncate">
                    {note.namaBakul}
                  </span>
                  <span
                    className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full ${
                      note.status === 'AKTIF'
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-emerald-100 text-emerald-700'
                    }`}
                  >
                    {note.status}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-500 mb-2">
                  <span className="font-mono">{note.idTitipan}</span>
                  <span>{note.tanggalAmbil}</span>
                </div>
                <div className="flex items-center justify-between text-xs pt-2 border-t border-slate-100">
                  <span className="text-slate-600">
                    Ambil {t.qtyAmbilTotal} · Retur {t.qtyReturTotal} ·{' '}
                    <strong className="text-slate-900">Laku {t.qtyLakuTotal}</strong>
                  </span>
                  <span className="font-extrabold text-rose-700 tabular-nums">
                    {formatRupiah(t.sisaTagihan)}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* RIGHT 62%: SELECTED CONSIGNMENT DETAIL & RETUR SCANNER */}
      <div className="w-[62%] h-full flex flex-col overflow-hidden">
        {!activeNote || !activeTotals ? (
          <div className="h-full flex flex-col items-center justify-center text-slate-400">
            <ClipboardList className="w-12 h-12 mb-3 text-slate-300" />
            <p className="font-semibold">Pilih nota titipan bakul di kiri</p>
          </div>
        ) : (
          <>
            {/* Top Detail Header */}
            <div className="px-6 py-4 bg-white border-b border-slate-200 flex items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-lg font-extrabold text-slate-900">
                    {activeNote.namaBakul}
                  </h3>
                  <span
                    className={`text-xs font-extrabold px-2.5 py-0.5 rounded-full ${
                      activeNote.status === 'AKTIF'
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-emerald-100 text-emerald-700'
                    }`}
                  >
                    {activeNote.status}
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  ID Titipan:{' '}
                  <span className="font-mono font-semibold text-slate-700">
                    {activeNote.idTitipan}
                  </span>{' '}
                  · Nota Asal:{' '}
                  <span className="font-mono">{activeNote.noNotaAsal}</span> ·
                  Ambil: {activeNote.tanggalAmbil}
                </p>
              </div>

              {activeNote.status === 'AKTIF' && (
                <div className="flex items-center gap-2 bg-slate-900 text-white px-3.5 py-2 rounded-xl text-xs">
                  <Barcode className="w-4 h-4 text-emerald-400" />
                  <span className="font-semibold">Scan Retur HID Aktif</span>
                </div>
              )}
            </div>

            {/* Items Table */}
            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
                <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-600">
                    Rincian Barang Titipan (Tap + Retur / Scan Barcode Baju Sisa)
                  </span>
                  <span className="text-[11px] text-emerald-700 font-semibold">
                    Retur otomatis menambah Stok Master Produk
                  </span>
                </div>

                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50/60 text-slate-500 border-b border-slate-100">
                    <tr>
                      <th className="py-2.5 px-4 font-bold">Produk &amp; SKU</th>
                      <th className="py-2.5 px-3 font-bold text-center">Ambil</th>
                      <th className="py-2.5 px-3 font-bold text-center">Retur</th>
                      <th className="py-2.5 px-3 font-bold text-center">Laku</th>
                      <th className="py-2.5 px-3 font-bold text-right">
                        Harga Bakul
                      </th>
                      <th className="py-2.5 px-4 font-bold text-right">
                        Tagihan Laku
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {activeNote.items.map((item) => {
                      const qtyLaku = Math.max(0, item.qtyAmbil - item.qtyRetur);
                      const lakuVal = qtyLaku * item.hargaBakul;
                      return (
                        <tr key={item.sku} className="hover:bg-slate-50/70">
                          <td className="py-3 px-4">
                            <div className="font-bold text-slate-900">
                              {item.namaBaju}
                            </div>
                            <div className="text-[11px] text-slate-500 font-mono">
                              {item.sku} · {item.variant}
                            </div>
                          </td>
                          <td className="py-3 px-3 text-center font-bold text-slate-700 tabular-nums">
                            {item.qtyAmbil}
                          </td>
                          <td className="py-3 px-3">
                            {activeNote.status === 'AKTIF' ? (
                              <div className="flex items-center justify-center gap-1.5">
                                <button
                                  onClick={() =>
                                    onReturItem(activeNote.idTitipan, item.sku, -1)
                                  }
                                  disabled={item.qtyRetur <= 0}
                                  className="w-7 h-7 rounded-lg border border-slate-200 hover:bg-slate-100 disabled:opacity-35 flex items-center justify-center cursor-pointer"
                                >
                                  <Minus className="w-3.5 h-3.5" />
                                </button>
                                <span className="w-7 text-center font-extrabold text-amber-700 tabular-nums">
                                  {item.qtyRetur}
                                </span>
                                <button
                                  onClick={() => {
                                    onReturItem(activeNote.idTitipan, item.sku, 1);
                                    onToast(
                                      `+1 Retur ${item.sku} → Stok Master Produk bertambah`,
                                      'info'
                                    );
                                  }}
                                  disabled={item.qtyRetur >= item.qtyAmbil}
                                  className="w-7 h-7 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-900 disabled:opacity-35 flex items-center justify-center cursor-pointer"
                                  title="Tambah retur 1 pcs"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ) : (
                              <div className="text-center font-bold text-amber-700">
                                {item.qtyRetur}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-3 text-center">
                            <span className="inline-block px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 font-extrabold tabular-nums">
                              {qtyLaku}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-right font-semibold text-slate-600 tabular-nums">
                            {formatRupiah(item.hargaBakul)}
                          </td>
                          <td className="py-3 px-4 text-right font-extrabold text-slate-900 tabular-nums">
                            {formatRupiah(lakuVal)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Automatic Formula Breakdown Card (PRD 3.3) */}
              <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-500 uppercase tracking-wider mb-3">
                  <RotateCcw className="w-4 h-4 text-rose-600" />
                  Kalkulasi Otomatis Sisa Tagihan Bakul
                </div>

                <div className="grid grid-cols-4 gap-3 mb-4">
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                    <div className="text-[11px] text-slate-500 font-semibold">
                      Total Ambil Awal
                    </div>
                    <div className="text-base font-extrabold text-slate-900 tabular-nums mt-0.5">
                      {formatRupiah(activeTotals.totalAmbil)}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200/80">
                    <div className="text-[11px] text-amber-800 font-semibold">
                      − Nilai Retur ({activeTotals.qtyReturTotal} pcs)
                    </div>
                    <div className="text-base font-extrabold text-amber-900 tabular-nums mt-0.5">
                      -{formatRupiah(activeTotals.totalRetur)}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-sky-50/70 border border-sky-200/80">
                    <div className="text-[11px] text-sky-800 font-semibold">
                      − DP Awal
                    </div>
                    <div className="text-base font-extrabold text-sky-900 tabular-nums mt-0.5">
                      -{formatRupiah(activeNote.dpAmount)}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-rose-700 text-white shadow-sm">
                    <div className="text-[11px] text-rose-100 font-semibold">
                      = SISA TAGIHAN
                    </div>
                    <div className="text-lg font-black tabular-nums mt-0.5">
                      {formatRupiah(activeTotals.sisaTagihan)}
                    </div>
                  </div>
                </div>

                {/* Settlement Actions */}
                {activeNote.status === 'AKTIF' ? (
                  <div className="flex items-center gap-3 pt-2 border-t border-slate-100">
                    <button
                      onClick={() => handleSettle('CASH')}
                      className="flex-1 py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-sm flex items-center justify-center gap-2 shadow-sm cursor-pointer"
                    >
                      <Banknote className="w-4 h-4" />
                      Lunasi Tunai ({formatRupiahSpaced(activeTotals.sisaTagihan)})
                    </button>
                    <button
                      onClick={() => setShowQrisSettle(true)}
                      className="flex-1 py-3.5 rounded-2xl bg-sky-600 hover:bg-sky-700 text-white font-extrabold text-sm flex items-center justify-center gap-2 shadow-sm cursor-pointer"
                    >
                      <QrCode className="w-4 h-4" />
                      Lunasi via QRIS GoPay Spiker
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                    <div className="flex items-center gap-2 text-emerald-700 text-sm font-bold">
                      <CheckCircle2 className="w-5 h-5" />
                      Nota sudah LUNAS via {activeNote.settledMethod || 'CASH'} (
                      {activeNote.settledAt || '-'})
                    </div>
                    <button
                      onClick={() => {
                        const txt = buildConsignmentSettlementReceipt58mm(
                          activeNote,
                          session.name,
                          config.storeName,
                          config.storeAddress
                        );
                        onShowCustomReceipt('Cetak Ulang Nota Pelunasan Bakul', txt);
                      }}
                      className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Printer className="w-4 h-4" />
                      Cetak Ulang Nota 58mm
                    </button>
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </div>

      {showQrisSettle && activeNote && activeTotals && (
        <QrisGopayDialog
          totalAmount={activeTotals.sisaTagihan}
          subtitle={`Pelunasan Konsinyasi: ${activeNote.namaBakul} (${activeNote.idTitipan})`}
          storeName={config.storeName}
          onConfirmPaid={() => handleSettle('QRIS')}
          onCancel={() => setShowQrisSettle(false)}
        />
      )}
    </div>
  );
};
