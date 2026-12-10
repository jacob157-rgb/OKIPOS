import React, { useState } from 'react';
import { Bluetooth, Check, Copy, Loader2, Printer, X } from 'lucide-react';
import { blePrinter, BlePrinterState } from '../utils/bluetoothPrinter';

interface ThermalReceiptModalProps {
  title: string;
  receiptText: string;
  printerName: string;
  bleState: BlePrinterState;
  onConnectBle: () => Promise<boolean>;
  onToast: (msg: string, tone?: 'success' | 'info' | 'warning') => void;
  onClose: () => void;
}

export const ThermalReceiptModal: React.FC<ThermalReceiptModalProps> = ({
  title,
  receiptText,
  printerName,
  bleState,
  onConnectBle,
  onToast,
  onClose,
}) => {
  const [printed, setPrinted] = useState(false);
  const [copied, setCopied] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const isSpp = bleState.transport === 'ANDROID_SPP';
  const activePrinterLabel = bleState.connected
    ? `${bleState.deviceName || printerName} (${isSpp ? 'SPP' : 'BLE'})`
    : `${printerName} (Belum terhubung)`;

  const handlePrint = async () => {
    setErrorMsg(null);
    try {
      if (!bleState.connected) {
        const ok = await onConnectBle();
        if (!ok) return;
      }
      await blePrinter.printReceiptText(receiptText, title);
      setPrinted(true);
      onToast(
        `Struk 57mm berhasil dicetak ke ${blePrinter.getState().deviceName}!`,
        'success'
      );
      setTimeout(() => setPrinted(false), 2600);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorMsg(msg);
      onToast(`Gagal cetak: ${msg}`, 'warning');
    }
  };

  const handleCopy = () => {
    navigator.clipboard?.writeText(receiptText);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-slate-100 rounded-3xl w-full max-w-lg shadow-2xl border border-slate-300 overflow-hidden flex flex-col max-h-[92vh]"
      >
        {/* Header */}
        <div className="bg-white px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 className="font-bold text-slate-900">{title}</h3>
            <p className="text-xs text-slate-500 flex items-center gap-1.5 mt-0.5">
              <span
                className={`w-2 h-2 rounded-full ${
                  bleState.connected ? 'bg-emerald-500' : 'bg-amber-500'
                }`}
              />
              {bleState.protocol === 'TSPL_CONTINUOUS_57MM'
                ? 'TSPL Continuous 57mm (GAP 0,0)'
                : 'ESC/POS 57/58mm (32 kar/baris)'}{' '}
              · {activePrinterLabel}
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl hover:bg-slate-100 text-slate-500 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Thermal Paper Strip */}
        <div className="p-5 overflow-y-auto flex flex-col items-center gap-3">
          {errorMsg && (
            <div className="w-full rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700 font-semibold">
              Gagal cetak: {errorMsg}
            </div>
          )}
          <div className="thermal-paper rounded-lg border border-stone-200 px-5 py-6 w-fit">
            <div className="text-[10px] uppercase tracking-widest text-stone-400 text-center mb-3 font-semibold">
              ── Preview Kertas Thermal 57mm ──
            </div>
            <pre className="font-mono-receipt text-[13px] leading-[1.45] text-slate-900 whitespace-pre select-all">
              {receiptText}
            </pre>
            <div className="mt-4 pt-3 border-t border-dashed border-stone-300 text-center text-[10px] text-stone-400">
              {bleState.protocol === 'TSPL_CONTINUOUS_57MM'
                ? 'TSPL Continuous GAP 0,0'
                : 'ESC/POS Feed (4 lines) & Cut'}
            </div>
          </div>
        </div>

        {/* Footer actions */}
        <div className="bg-white px-6 py-4 border-t border-slate-200 flex items-center gap-3">
          <button
            onClick={handleCopy}
            className="px-4 py-3 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 font-semibold text-sm flex items-center gap-2 cursor-pointer"
          >
            {copied ? (
              <Check className="w-4 h-4 text-emerald-600" />
            ) : (
              <Copy className="w-4 h-4" />
            )}
            {copied ? 'Disalin' : 'Salin'}
          </button>
          <button
            onClick={handlePrint}
            disabled={bleState.printing || bleState.connecting}
            className={`flex-1 py-3 rounded-xl font-bold text-sm flex items-center justify-center gap-2 transition cursor-pointer ${
              printed
                ? 'bg-emerald-600 text-white'
                : bleState.connected
                ? 'bg-rose-700 hover:bg-rose-800 text-white shadow-sm'
                : 'bg-sky-600 hover:bg-sky-700 text-white shadow-sm'
            } disabled:opacity-60`}
          >
            {bleState.printing || bleState.connecting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                {bleState.connecting ? 'Menghubungkan BT...' : 'Mencetak 57mm...'}
              </>
            ) : printed ? (
              <>
                <Check className="w-4 h-4" />
                Tercetak di Printer 57mm!
              </>
            ) : bleState.connected ? (
              <>
                <Printer className="w-4 h-4" />
                Cetak Struk 57mm ({isSpp ? 'SPP' : 'BLE'})
              </>
            ) : (
              <>
                <Bluetooth className="w-4 h-4" />
                Hubungkan {isSpp ? 'SPP' : 'BLE'} &amp; Cetak
              </>
            )}
          </button>
          <button
            onClick={onClose}
            className="px-5 py-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold text-sm cursor-pointer"
          >
            Selesai
          </button>
        </div>
      </div>
    </div>
  );
};
