import React, { useState } from 'react';
import {
  CheckCircle2,
  QrCode,
  Volume2,
  Waves,
  X,
} from 'lucide-react';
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
  const [soundPlayed, setSoundPlayed] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);

  const simulateGopaySpiker = () => {
    setIsSpeaking(true);
    setSoundPlayed(true);

    // Play Web Speech API Indonesian notification if available in browser
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(
          `Pembayaran QRIS masuk sebesar ${totalAmount} rupiah`
        );
        utter.lang = 'id-ID';
        utter.rate = 1.0;
        utter.onend = () => setIsSpeaking(false);
        utter.onerror = () => setIsSpeaking(false);
        window.speechSynthesis.speak(utter);
      } catch {
        setTimeout(() => setIsSpeaking(false), 1800);
      }
    } else {
      setTimeout(() => setIsSpeaking(false), 1800);
    }
  };

  return (
    <div
      onClick={onCancel}
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-3xl w-full max-w-2xl shadow-2xl border border-slate-200 overflow-hidden"
      >
        {/* Header */}
        <div className="bg-gradient-to-r from-sky-700 to-cyan-600 text-white px-7 py-5 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-white/15 flex items-center justify-center">
              <QrCode className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-lg font-extrabold tracking-tight">
                Pembayaran QRIS — GoPay Spiker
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

        {/* Body - Landscape 2 columns */}
        <div className="p-7 grid grid-cols-12 gap-6 items-center">
          {/* Left: Extra Large Total + Soundbox Simulation */}
          <div className="col-span-7 space-y-5">
            <div className="p-5 rounded-2xl bg-slate-50 border-2 border-sky-200 text-center">
              <p className="text-xs font-bold uppercase tracking-widest text-sky-700 mb-1">
                Total Bayar (Cocokkan Dengan Suara Spiker)
              </p>
              <div className="text-4xl lg:text-5xl font-black text-slate-950 tracking-tight tabular-nums">
                {formatRupiahSpaced(totalAmount)}
              </div>
            </div>

            {/* Soundbox status indicator */}
            <div
              className={`p-4 rounded-2xl border flex items-center justify-between gap-3 transition ${
                soundPlayed
                  ? 'bg-emerald-50 border-emerald-300'
                  : 'bg-amber-50 border-amber-200'
              }`}
            >
              <div className="flex items-center gap-3">
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                    soundPlayed
                      ? 'bg-emerald-600 text-white'
                      : 'bg-amber-500 text-white'
                  } ${isSpeaking ? 'animate-pulse' : ''}`}
                >
                  {isSpeaking ? (
                    <Waves className="w-5 h-5" />
                  ) : (
                    <Volume2 className="w-5 h-5" />
                  )}
                </div>
                <div>
                  <p className="text-sm font-bold text-slate-900">
                    {isSpeaking
                      ? 'GoPay Spiker berbunyi...'
                      : soundPlayed
                      ? 'Notifikasi Suara Terdengar!'
                      : 'Menunggu Suara GoPay Spiker'}
                  </p>
                  <p className="text-xs text-slate-600">
                    {soundPlayed
                      ? `"Pembayaran masuk ${formatRupiahSpaced(totalAmount)}"`
                      : 'Minta pelanggan scan standee QRIS toko di meja kasir'}
                  </p>
                </div>
              </div>
              <button
                onClick={simulateGopaySpiker}
                className="px-3 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-xs font-bold text-sky-700 shadow-xs shrink-0 cursor-pointer"
              >
                🔊 Tes Suara
              </button>
            </div>
          </div>

          {/* Right: Visual Standee QRIS Card */}
          <div className="col-span-5">
            <div className="rounded-2xl border-2 border-slate-200 p-4 text-center bg-white shadow-sm">
              <div className="text-[11px] font-extrabold tracking-widest text-rose-700 mb-0.5">
                QRIS · GOPAY MERCHANT
              </div>
              <div className="text-xs font-semibold text-slate-700 mb-3">
                {storeName}
              </div>
              {/* Crisp Stylized QR SVG */}
              <div className="mx-auto w-36 h-36 bg-slate-900 p-2.5 rounded-xl grid grid-cols-7 grid-rows-7 gap-1">
                {Array.from({ length: 49 }).map((_, idx) => {
                  const row = Math.floor(idx / 7);
                  const col = idx % 7;
                  const isCorner =
                    (row < 2 && col < 2) ||
                    (row < 2 && col > 4) ||
                    (row > 4 && col < 2);
                  const isFilled =
                    isCorner || (idx * 17 + totalAmount) % 3 !== 0;
                  return (
                    <div
                      key={idx}
                      className={`rounded-[2px] ${
                        isFilled ? 'bg-white' : 'bg-slate-900'
                      }`}
                    />
                  );
                })}
              </div>
              <p className="text-[10px] text-slate-400 mt-2.5">
                NMID: ID1026001894421 · A01
              </p>
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-7 py-5 bg-slate-50 border-t border-slate-200 flex items-center gap-3">
          <button
            onClick={onCancel}
            className="px-6 py-4 rounded-2xl border border-slate-300 bg-white hover:bg-slate-100 font-bold text-slate-700 text-sm cursor-pointer"
          >
            Batal
          </button>
          <button
            onClick={onConfirmPaid}
            className="flex-1 py-4 rounded-2xl bg-emerald-600 hover:bg-emerald-700 active:scale-[0.99] text-white font-extrabold text-base flex items-center justify-center gap-2.5 shadow-lg shadow-emerald-600/25 transition cursor-pointer"
          >
            <CheckCircle2 className="w-5 h-5" />
            Konfirmasi Lunas &amp; Cetak Struk
          </button>
        </div>
      </div>
    </div>
  );
};
