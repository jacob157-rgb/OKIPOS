import React, { useEffect, useState } from 'react';
import {
  Barcode,
  Bluetooth,
  Bug,
  Check,
  ChevronDown,
  ChevronRight,
  Link2,
  Printer,
  RefreshCw,
  Tag,
  Trash2,
  Unplug,
  X,
} from 'lucide-react';
import { AppConfig, Product } from '../types/pos';
import { getFullEncryptedSku } from '../utils/posUtils';
import {
  blePrinter,
  BlePrinterState,
  clearDebugLogs,
  DebugLogEntry,
  getDebugLogs,
  subscribeDebugLogs,
} from '../utils/bluetoothPrinter';

interface HardwareDebugDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  storeName: string;
  labelBrand: string;
  bakulCode: AppConfig['bakulCode'];
  bleState: BlePrinterState;
  lastScannedCode: string | null;
  products: Product[];
  onBindBarcodeToProduct: (sku: string, barcode: string) => void;
  onSimulateScan: (code: string) => void;
  onToast: (msg: string, tone?: 'success' | 'info' | 'warning') => void;
}

export const HardwareDebugDrawer: React.FC<HardwareDebugDrawerProps> = ({
  isOpen,
  onClose,
  storeName,
  labelBrand,
  bakulCode,
  bleState,
  lastScannedCode,
  products,
  onBindBarcodeToProduct,
  onSimulateScan,
  onToast,
}) => {
  const [logs, setLogs] = useState<DebugLogEntry[]>(() => getDebugLogs());
  const [showLabelSettings, setShowLabelSettings] = useState(false);
  const [showReceiptSettings, setShowReceiptSettings] = useState(false);
  const [selectedBindSku, setSelectedBindSku] = useState<string>(
    products[0]?.sku || 'KD01'
  );
  const [manualScanInput, setManualScanInput] = useState('');

  useEffect(() => {
    setLogs(getDebugLogs());
    return subscribeDebugLogs((entry) => {
      setLogs((prev) => [...prev.slice(-149), entry]);
    });
  }, []);

  useEffect(() => {
    if (isOpen && bleState.transport === 'ANDROID_SPP') {
      blePrinter.refreshPairedSppDevices();
    }
  }, [isOpen, bleState.transport]);

  if (!isOpen) return null;

  const isSpp = bleState.transport === 'ANDROID_SPP';

  const handleConnectAuto = async () => {
    try {
      const st = await blePrinter.connect();
      onToast(
        `Terhubung (${isSpp ? 'Classic SPP' : 'BLE'}): ${st.deviceName}`,
        'success'
      );
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : 'Gagal menghubungkan printer',
        'warning'
      );
    }
  };

  const handleConnectSppDevice = async (mac: string) => {
    try {
      const st = await blePrinter.connectSpp(mac);
      onToast(`Terhubung SPP ke ${st.deviceName}!`, 'success');
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : 'Gagal konek SPP',
        'warning'
      );
    }
  };

  const handleTestLabel30x20 = async () => {
    try {
      if (!bleState.connected) {
        await blePrinter.connect();
      }
      const sampleCode = getFullEncryptedSku(
        { sku: 'KD01', hargaBakul: 65000 },
        bakulCode
      );
      await blePrinter.printLabelSticker({
        sku: 'KD01',
        title: 'Kardigan Rajut Crop',
        variant: 'M · Cream',
        storeName: labelBrand,
        encryptedCode: sampleCode,
        priceText: 'Rp85.000',
        qty: 1,
        layoutOverride: 'BOUTIQUE_SPLIT',
      });
      onToast(
        `Test Label QR ${bleState.labelWidthMm}×${bleState.labelHeightMm}mm terkirim!`,
        'success'
      );
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : 'Gagal cetak label',
        'warning'
      );
    }
  };

  const handleTestPrintReceipt = async () => {
    try {
      if (!bleState.connected) {
        await blePrinter.connect();
      }
      await blePrinter.printCalibrationTest(storeName);
      onToast('Test Print Struk 57mm terkirim!', 'success');
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : 'Gagal test print 57mm',
        'warning'
      );
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[55] bg-slate-950/60 backdrop-blur-xs flex justify-end"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl bg-slate-950 text-slate-100 h-full shadow-2xl border-l border-slate-800 flex flex-col"
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between bg-slate-900">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-amber-500/20 text-amber-300 flex items-center justify-center">
              <Bug className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-white">
                Hardware Debug &amp; Kalibrasi — {isSpp ? 'Android SPP' : 'Web BLE'}
              </h3>
              <p className="text-[11px] text-slate-400">
                Tap area gelap di luar panel untuk menutup
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl hover:bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* 1. PRINTER CONNECTION */}
          <div className="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Bluetooth className="w-4 h-4 text-sky-400" />
                <span className="text-xs font-extrabold uppercase tracking-wider text-slate-200">
                  1. Koneksi Printer ({isSpp ? 'Classic BT SPP' : 'Web BLE'})
                </span>
              </div>
              <span
                className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full ${
                  bleState.connected
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'bg-red-500/20 text-red-300'
                }`}
              >
                {bleState.connected
                  ? `CONNECTED · ${bleState.deviceName}`
                  : 'DISCONNECTED'}
              </span>
            </div>

            {isSpp && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase text-slate-400">
                    Perangkat Bluetooth Ter-Pair ({bleState.pairedSppDevices.length})
                  </span>
                  <button
                    onClick={() => blePrinter.refreshPairedSppDevices()}
                    className="text-[11px] text-sky-400 hover:text-sky-300 font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" /> Refresh
                  </button>
                </div>

                {bleState.pairedSppDevices.length === 0 ? (
                  <button
                    onClick={handleConnectAuto}
                    className="w-full py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-extrabold cursor-pointer"
                  >
                    Izinkan Bluetooth &amp; Muat Perangkat
                  </button>
                ) : (
                  bleState.pairedSppDevices.map((dev) => {
                    const isActive =
                      bleState.connected && bleState.deviceId === dev.address;
                    return (
                      <div
                        key={dev.address}
                        className={`flex items-center justify-between p-2.5 rounded-xl border ${
                          isActive
                            ? 'bg-emerald-950/50 border-emerald-700'
                            : 'bg-slate-950 border-slate-800'
                        }`}
                      >
                        <div>
                          <div className="text-xs font-extrabold text-white">
                            {dev.name}
                          </div>
                          <div className="text-[10px] font-mono text-slate-400">
                            MAC: {dev.address}
                          </div>
                        </div>
                        {isActive ? (
                          <button
                            onClick={() => blePrinter.disconnect()}
                            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 flex items-center gap-1 cursor-pointer"
                          >
                            <Unplug className="w-3.5 h-3.5" /> Putuskan
                          </button>
                        ) : (
                          <button
                            onClick={() => handleConnectSppDevice(dev.address)}
                            disabled={bleState.connecting}
                            className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-xs font-extrabold text-white cursor-pointer"
                          >
                            {bleState.connecting ? 'Konek...' : 'Konek SPP'}
                          </button>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            )}

            {!isSpp && !bleState.connected && (
              <button
                onClick={handleConnectAuto}
                disabled={bleState.connecting || !bleState.supported}
                className="w-full py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white text-xs font-extrabold flex items-center justify-center gap-2 cursor-pointer"
              >
                <Bluetooth className="w-4 h-4" />
                {bleState.connecting ? 'Menghubungkan...' : 'Hubungkan Printer BLE'}
              </button>
            )}

            {bleState.lastError && (
              <div className="p-2.5 rounded-xl bg-red-950/60 border border-red-800/80 text-[11px] text-red-200 font-mono break-words">
                ERR: {bleState.lastError}
              </div>
            )}
          </div>

          {/* 2. PENGATURAN LABEL 2D QR 30×20mm (COLLAPSED / HIDDEN BY DEFAULT — SAVED ✓) */}
          <div className="rounded-2xl bg-slate-900 border border-slate-800 overflow-hidden">
            <button
              onClick={() => setShowLabelSettings((v) => !v)}
              className="w-full px-4 py-3 flex items-center justify-between text-left hover:bg-slate-800/60 transition cursor-pointer"
            >
              <div className="flex items-center gap-2 flex-wrap">
                {showLabelSettings ? (
                  <ChevronDown className="w-4 h-4 text-slate-400" />
                ) : (
                  <ChevronRight className="w-4 h-4 text-slate-400" />
                )}
                <Tag className="w-3.5 h-3.5 text-rose-400" />
                <span className="text-xs font-bold text-slate-300">
                  Pengaturan Label 30×20mm
                </span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300">
                  Tersimpan ✓ ({bleState.labelWidthMm}×{bleState.labelHeightMm}mm · Gap {bleState.labelGapMm}mm)
                </span>
              </div>
              <span className="text-[10px] text-slate-400 shrink-0">
                {showLabelSettings ? 'Sembunyikan' : 'Tampilkan'}
              </span>
            </button>

            {showLabelSettings && (
              <div className="px-4 pb-4 pt-3 border-t border-slate-800 space-y-3">
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="text-[10px] font-bold text-slate-400 block mb-1">
                      Ukuran Stiker
                    </label>
                    <select
                      value={`${bleState.labelWidthMm}x${bleState.labelHeightMm}`}
                      onChange={(e) => {
                        const [w, h] = e.target.value.split('x').map(Number);
                        blePrinter.setTransferConfig({
                          labelWidthMm: w,
                          labelHeightMm: h,
                        });
                      }}
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-xs font-mono"
                    >
                      <option value="30x20">30 × 20 mm (Default)</option>
                      <option value="33x15">33 × 15 mm</option>
                      <option value="40x30">40 × 30 mm</option>
                      <option value="50x30">50 × 30 mm</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-slate-400 block mb-1">
                      Gap Stiker
                    </label>
                    <select
                      value={bleState.labelGapMm}
                      onChange={(e) =>
                        blePrinter.setTransferConfig({
                          labelGapMm: Number(e.target.value),
                        })
                      }
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-xs font-mono"
                    >
                      <option value={2}>2 mm (Stiker Gap)</option>
                      <option value={3}>3 mm (Gap Lebar)</option>
                      <option value={0}>0 mm (Uji Continuous)</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-slate-400 block mb-1">
                      Ketebalan
                    </label>
                    <select
                      value={bleState.labelDensity}
                      onChange={(e) =>
                        blePrinter.setTransferConfig({
                          labelDensity: Number(e.target.value),
                        })
                      }
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-xs font-mono"
                    >
                      <option value={7}>7 (Tipis)</option>
                      <option value={10}>10 (Pas)</option>
                      <option value={12}>12 (Tebal)</option>
                      <option value={15}>15 (Maks)</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-slate-400 block mb-1">
                      Geser Kiri/Kanan (X)
                    </label>
                    <select
                      value={bleState.labelOffsetX}
                      onChange={(e) =>
                        blePrinter.setTransferConfig({
                          labelOffsetX: Number(e.target.value),
                        })
                      }
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-xs font-mono"
                    >
                      <option value={-24}>-24 dots (Kiri)</option>
                      <option value={-16}>-16 dots</option>
                      <option value={-8}>-8 dots</option>
                      <option value={0}>0 (Tengah)</option>
                      <option value={8}>+8 dots</option>
                      <option value={16}>+16 dots</option>
                      <option value={24}>+24 dots (Kanan)</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-slate-400 block mb-1">
                      Geser Atas/Bawah (Y)
                    </label>
                    <select
                      value={bleState.labelOffsetY}
                      onChange={(e) =>
                        blePrinter.setTransferConfig({
                          labelOffsetY: Number(e.target.value),
                        })
                      }
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-xs font-mono"
                    >
                      <option value={-16}>-16 dots (Naik)</option>
                      <option value={-8}>-8 dots</option>
                      <option value={0}>0 (Default)</option>
                      <option value={8}>+8 dots</option>
                      <option value={16}>+16 dots (Turun)</option>
                      <option value={24}>+24 dots</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-slate-400 block mb-1">
                      Arah Cetak
                    </label>
                    <select
                      value={bleState.labelDirection}
                      onChange={(e) =>
                        blePrinter.setTransferConfig({
                          labelDirection: Number(e.target.value) as 0 | 1,
                        })
                      }
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-xs font-mono"
                    >
                      <option value={1}>Normal (1)</option>
                      <option value={0}>Terbalik (0)</option>
                    </select>
                  </div>
                </div>

                <button
                  onClick={handleTestLabel30x20}
                  disabled={bleState.printing || bleState.connecting}
                  className="w-full py-2.5 px-3 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer shadow-md"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Test Print 1 Label 30×20mm
                </button>
              </div>
            )}
          </div>

          {/* 3. PENGATURAN STRUK 57mm (COLLAPSED / HIDDEN BY DEFAULT — SAVED ✓) */}
          <div className="rounded-2xl bg-slate-900 border border-slate-800 overflow-hidden">
            <button
              onClick={() => setShowReceiptSettings((v) => !v)}
              className="w-full px-4 py-3 flex items-center justify-between text-left hover:bg-slate-800/60 transition cursor-pointer"
            >
              <div className="flex items-center gap-2">
                {showReceiptSettings ? (
                  <ChevronDown className="w-4 h-4 text-slate-400" />
                ) : (
                  <ChevronRight className="w-4 h-4 text-slate-400" />
                )}
                <span className="text-xs font-bold text-slate-300">
                  Pengaturan Struk 57mm
                </span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300">
                  Tersimpan ✓ ({bleState.tsplTopMarginMm}mm / {bleState.tsplBottomFeedMm}mm)
                </span>
              </div>
              <span className="text-[10px] text-slate-400">
                {showReceiptSettings ? 'Sembunyikan' : 'Tampilkan'}
              </span>
            </button>

            {showReceiptSettings && (
              <div className="px-4 pb-4 pt-2 border-t border-slate-800 space-y-3">
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="text-[10px] font-bold text-slate-400 block mb-1">
                      Gap Atas (mm)
                    </label>
                    <select
                      value={bleState.tsplTopMarginMm}
                      onChange={(e) =>
                        blePrinter.setTransferConfig({
                          tsplTopMarginMm: Number(e.target.value),
                        })
                      }
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-xs font-mono"
                    >
                      <option value={0}>0 mm</option>
                      <option value={5}>5 mm</option>
                      <option value={8}>8 mm</option>
                      <option value={10}>10 mm</option>
                      <option value={12}>12 mm</option>
                      <option value={15}>15 mm</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-slate-400 block mb-1">
                      Spasi Bawah (mm)
                    </label>
                    <select
                      value={bleState.tsplBottomFeedMm}
                      onChange={(e) =>
                        blePrinter.setTransferConfig({
                          tsplBottomFeedMm: Number(e.target.value),
                        })
                      }
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-xs font-mono"
                    >
                      <option value={-12}>-12 mm</option>
                      <option value={-10}>-10 mm</option>
                      <option value={-8}>-8 mm</option>
                      <option value={-6}>-6 mm</option>
                      <option value={0}>0 mm</option>
                      <option value={2}>+2 mm</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-slate-400 block mb-1">
                      Margin X (dots)
                    </label>
                    <select
                      value={bleState.tsplXOffsetDots}
                      onChange={(e) =>
                        blePrinter.setTransferConfig({
                          tsplXOffsetDots: Number(e.target.value),
                        })
                      }
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-xs font-mono"
                    >
                      <option value={0}>0</option>
                      <option value={16}>16</option>
                      <option value={24}>24</option>
                      <option value={36}>36 (Tengah)</option>
                      <option value={48}>48</option>
                    </select>
                  </div>
                </div>
                <button
                  onClick={handleTestPrintReceipt}
                  disabled={bleState.printing}
                  className="w-full py-2 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Test Print Struk 57mm
                </button>
              </div>
            )}
          </div>

          {/* 4. HID BARCODE SCANNER LIVE TEST & BIND */}
          <div className="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Barcode className="w-4 h-4 text-emerald-400" />
                <span className="text-xs font-extrabold uppercase tracking-wider text-slate-200">
                  2. Barcode Scanner (Bluetooth HID)
                </span>
              </div>
              <span className="text-[10px] font-bold text-emerald-300 bg-emerald-500/15 px-2 py-0.5 rounded-full">
                AKTIF
              </span>
            </div>

            <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between">
              <div>
                <div className="text-[10px] uppercase text-slate-400 font-bold">
                  Barcode Terakhir Terbaca
                </div>
                <div className="font-mono text-base font-black text-emerald-300 mt-0.5">
                  {lastScannedCode || '— Tembak label 30×20mm utk uji —'}
                </div>
              </div>
              {lastScannedCode && (
                <button
                  onClick={() => onSimulateScan(lastScannedCode)}
                  className="px-2.5 py-1.5 rounded-lg bg-emerald-600/25 hover:bg-emerald-600/40 text-emerald-200 text-[11px] font-bold cursor-pointer"
                >
                  Uji Ulang
                </button>
              )}
            </div>

            {lastScannedCode && (
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-2">
                <div className="text-[11px] font-bold text-amber-200 flex items-center gap-1.5">
                  <Link2 className="w-3.5 h-3.5" />
                  Kaitkan barcode "{lastScannedCode}" ke produk:
                </div>
                <div className="flex gap-2">
                  <select
                    value={selectedBindSku}
                    onChange={(e) => setSelectedBindSku(e.target.value)}
                    className="flex-1 bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-100"
                  >
                    {products.map((p) => (
                      <option key={p.sku} value={p.sku}>
                        {p.sku} — {p.name}
                        {p.barcode ? ` [BC: ${p.barcode}]` : ''}
                      </option>
                    ))}
                  </select>
                  <button
                    onClick={() => {
                      onBindBarcodeToProduct(selectedBindSku, lastScannedCode);
                      onToast(
                        `Barcode "${lastScannedCode}" dikaitkan ke ${selectedBindSku}!`,
                        'success'
                      );
                    }}
                    className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold flex items-center gap-1 cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" /> Kaitkan
                  </button>
                </div>
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!manualScanInput.trim()) return;
                onSimulateScan(manualScanInput.trim());
                setManualScanInput('');
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={manualScanInput}
                onChange={(e) => setManualScanInput(e.target.value)}
                placeholder="Atau ketik / tembak kode di sini..."
                className="flex-1 bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs font-mono text-white focus:border-emerald-500 focus:outline-none"
              />
              <button
                type="submit"
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 cursor-pointer"
              >
                Kirim
              </button>
            </form>
          </div>

          {/* 5. LIVE TELEMETRY LOGS */}
          <div className="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <RefreshCw className="w-3.5 h-3.5 text-amber-400" />
                <span className="text-xs font-extrabold uppercase tracking-wider text-slate-200">
                  3. Live Event Log ({logs.length})
                </span>
              </div>
              <button
                onClick={() => {
                  clearDebugLogs();
                  setLogs([]);
                }}
                className="text-[11px] text-slate-400 hover:text-white flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="w-3 h-3" /> Bersihkan
              </button>
            </div>

            <div className="bg-slate-950 border border-slate-800 rounded-xl p-2.5 max-h-52 overflow-y-auto font-mono text-[11px] space-y-1.5">
              {logs.length === 0 ? (
                <div className="text-slate-500 text-center py-4">
                  Belum ada log.
                </div>
              ) : (
                [...logs].reverse().map((l) => (
                  <div
                    key={l.id}
                    className="leading-snug border-b border-slate-900 pb-1"
                  >
                    <span className="text-slate-500">{l.ts}</span>{' '}
                    <span
                      className={`font-bold ${
                        l.category === 'ERR'
                          ? 'text-red-400'
                          : l.category === 'PRINT'
                          ? 'text-emerald-400'
                          : l.category === 'SPP'
                          ? 'text-indigo-300'
                          : l.category === 'BLE'
                          ? 'text-sky-400'
                          : l.category === 'HID'
                          ? 'text-amber-300'
                          : 'text-slate-300'
                      }`}
                    >
                      [{l.category}]
                    </span>{' '}
                    <span className="text-slate-200">{l.message}</span>
                    {l.data !== undefined && (
                      <div className="text-[10px] text-slate-400 break-all pl-4 mt-0.5">
                        {JSON.stringify(l.data)}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
