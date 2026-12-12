import React from 'react';
import { CheckCircle2, QrCode, Volume2, X } from 'lucide-react';
import { formatRupiahSpaced } from '../utils/posUtils';

interface QrisGopayDialogProps {
  totalAmount: number;
  subtitle: string;
  storeName: string;
  onConfirmPaid: () => void;
  onCancel: () => void;
}

export const QrisGopayDialog: React.FC<QrisGopayDialogProps> = ({
  totalAmount,
  subtitle,
  storeName,
  onConfirmPaid,
  onCancel,
}) => {
  return (
    <div
      onClick={onCancel}
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-3xl w-full max-w-md shadow-2xl border border-slate-200 overflow-hidden"
      >
        {/* Header */}
        <div className="bg-gradient-to-r from-sky-700 to-cyan-600 text-white px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-white/15 flex items-center justify-center">
              <QrCode className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-extrabold tracking-tight">
                Konfirmasi Pembayaran QRIS
              </h3>
              <p className="text-sky-100 text-xs">{subtitle}</p>
            </div>
          </div>
          <button
            onClick={onCancel}
            className="p-2 rounded-xl hover:bg-white/15 text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-4">
          <div className="p-5 rounded-2xl bg-slate-50 border-2 border-sky-200 text-center">
            <p className="text-[11px] font-bold uppercase tracking-widest text-sky-700 mb-1">
              Total Bayar QRIS · {storeName}
            </p>
            <div className="text-4xl font-black text-slate-950 tracking-tight tabular-nums">
              {formatRupiahSpaced(totalAmount)}
            </div>
          </div>

          <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0">
              <Volume2 className="w-4 h-4" />
            </div>
            <p className="text-xs text-slate-700 leading-relaxed">
              Pastikan pelanggan sudah scan QRIS toko dan{' '}
              <strong>pembayaran masuk / terdengar di spiker</strong> sebelum
              menekan tombol konfirmasi di bawah.
            </p>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center gap-3">
          <button
            onClick={onCancel}
            className="px-5 py-3.5 rounded-2xl border border-slate-300 bg-white hover:bg-slate-100 font-bold text-slate-700 text-sm cursor-pointer"
          >
            Batal
          </button>
          <button
            onClick={onConfirmPaid}
            className="flex-1 py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 active:scale-[0.99] text-white font-extrabold text-sm flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/25 transition cursor-pointer"
          >
            <CheckCircle2 className="w-5 h-5" />
            Konfirmasi Lunas &amp; Cetak Struk
          </button>
        </div>
      </div>
    </div>
  );
};
