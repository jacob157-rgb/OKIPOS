import React, { useMemo, useState } from 'react';
import { Check, Minus, Plus, Printer, QrCode, Search } from 'lucide-react';
import { AppConfig, Product } from '../types/pos';
import { formatRupiah, getFullEncryptedSku } from '../utils/posUtils';
import { blePrinter } from '../utils/bluetoothPrinter';

interface BatchLabelPrintScreenProps {
  config: AppConfig;
  products: Product[];
  onOpenDebug?: () => void;
  onToast: (msg: string, tone?: 'success' | 'info' | 'warning') => void;
}

export const BatchLabelPrintScreen: React.FC<BatchLabelPrintScreenProps> = ({
  config,
  products,
  onToast,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [batchCounts, setBatchCounts] = useState<Record<string, number>>({
    KD01: 6,
    KL02: 4,
  });
  const [printing, setPrinting] = useState(false);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.variant.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
    );
  }, [products, searchQuery]);

  const setQty = (sku: string, qty: number) => {
    setBatchCounts((prev) => {
      const next = { ...prev };
      if (qty <= 0) delete next[sku];
      else next[sku] = qty;
      return next;
    });
  };

  const totalLabelsToPrint = useMemo(
    () => Object.values(batchCounts).reduce((a, b) => a + b, 0),
    [batchCounts]
  );

  const handleBatchPrint = async () => {
    const entries = Object.entries(batchCounts).filter(([, qty]) => qty > 0);
    if (entries.length === 0) {
      onToast('Pilih minimal 1 produk & jumlah label untuk dicetak.', 'warning');
      return;
    }

    setPrinting(true);
    try {
      let btState = blePrinter.getState();
      if (!btState.connected) {
        btState = await blePrinter.connect();
      }
      let totalPrinted = 0;
      for (const [sku, qty] of entries) {
        const prod = products.find((p) => p.sku === sku);
        if (!prod) continue;
        await blePrinter.printLabelSticker({
          sku: prod.sku,
          title: prod.name,
          variant: prod.variant,
          storeName: config.labelBrand,
          encryptedCode: getFullEncryptedSku(prod, config.bakulCode),
          priceText: formatRupiah(prod.hargaEceran, true),
          qty,
        });
        totalPrinted += qty;
      }
      onToast(
        `Berhasil mencetak ${totalPrinted} stiker QR (${btState.labelWidthMm}×${btState.labelHeightMm}mm) ke ${btState.deviceName}!`,
        'success'
      );
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : 'Gagal mencetak label QR',
        'warning'
      );
    } finally {
      setPrinting(false);
    }
  };

  return (
    <div className="h-full flex flex-col overflow-hidden bg-[#F7F5F2]">
      {/* Top Header & Search Bar */}
      <div className="px-6 py-4 bg-white border-b border-slate-200 flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-rose-50 text-rose-700 flex items-center justify-center">
            <QrCode className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-extrabold text-slate-900">
              Cetak Massal Label Stiker QR 30×20mm
            </h2>
            <p className="text-xs text-slate-500">
              Pilih produk &amp; jumlah stiker yang ingin dicetak ke printer label
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="relative w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari SKU, nama baju, varian..."
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-100 border border-slate-200 text-xs focus:bg-white focus:border-rose-500 focus:outline-none"
            />
          </div>

          <div className="text-right px-3 py-1.5 rounded-xl bg-rose-50 border border-rose-200/80">
            <div className="text-[10px] font-bold uppercase text-rose-700/80">
              Antrean Cetak
            </div>
            <div className="text-sm font-black text-rose-800 tabular-nums">
              {totalLabelsToPrint} stiker
            </div>
          </div>
        </div>
      </div>

      {/* Product Batch Queue Grid */}
      <div className="flex-1 overflow-y-auto p-5">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {filteredProducts.map((p) => {
            const count = batchCounts[p.sku] || 0;
            return (
              <div
                key={p.sku}
                className={`p-3.5 rounded-2xl border flex items-center justify-between gap-3 transition bg-white ${
                  count > 0
                    ? 'border-rose-500 ring-1 ring-rose-500/20 shadow-xs'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span
                      className="w-3 h-3 rounded-full border border-black/15 shrink-0"
                      style={{ backgroundColor: p.swatchColor }}
                    />
                    <span className="font-mono text-xs font-extrabold px-2 py-0.5 rounded bg-slate-900 text-white">
                      {p.sku}
                    </span>
                    <span className="font-bold text-sm text-slate-900 truncate">
                      {p.name}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 mt-1">
                    {p.category} · {p.variant} · Stok {p.stock} ·{' '}
                    <strong className="text-slate-900">
                      {formatRupiah(p.hargaEceran)}
                    </strong>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    onClick={() => setQty(p.sku, p.stock)}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-[11px] font-bold text-slate-700 cursor-pointer"
                    title="Set jumlah stiker sesuai stok"
                  >
                    =Stok
                  </button>
                  <button
                    onClick={() => setQty(p.sku, Math.max(0, count - 1))}
                    className="w-8 h-8 rounded-lg border border-slate-200 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span className="w-8 text-center text-sm font-extrabold tabular-nums">
                    {count}
                  </span>
                  <button
                    onClick={() => setQty(p.sku, count + 1)}
                    className="w-8 h-8 rounded-lg bg-rose-100 hover:bg-rose-200 text-rose-800 flex items-center justify-center cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Bottom Sticky Action Footer */}
      <div className="px-6 py-4 border-t border-slate-200 bg-white flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2">
          <button
            onClick={() => setBatchCounts({})}
            className="px-4 py-3 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
          >
            Reset Antrean
          </button>
          <button
            onClick={() => {
              const all: Record<string, number> = {};
              products.forEach((p) => {
                if (p.stock > 0) all[p.sku] = p.stock;
              });
              setBatchCounts(all);
            }}
            className="px-4 py-3 rounded-xl border border-slate-300 bg-slate-50 text-xs font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            Semua = Stok
          </button>
        </div>

        <button
          onClick={handleBatchPrint}
          disabled={printing || totalLabelsToPrint === 0}
          className="px-8 py-3.5 rounded-2xl bg-rose-700 hover:bg-rose-800 disabled:bg-slate-200 disabled:text-slate-400 text-white font-extrabold text-sm flex items-center justify-center gap-2 shadow-md shadow-rose-700/20 cursor-pointer"
        >
          {printing ? (
            <>
              <Check className="w-4 h-4" />
              Mencetak Stiker QR 30×20mm...
            </>
          ) : (
            <>
              <Printer className="w-4 h-4" />
              Cetak Batch ({totalLabelsToPrint} Stiker 30×20mm)
            </>
          )}
        </button>
      </div>
    </div>
  );
};
