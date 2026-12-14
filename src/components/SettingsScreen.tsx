import React, { useEffect, useState } from 'react';
import {
  Barcode,
  Bluetooth,
  Bug,
  CheckCircle2,
  Database,
  Download,
  ExternalLink,
  KeyRound,
  Printer,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Store,
  Tag,
  UploadCloud,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { BlePrinterState } from '../utils/bluetoothPrinter';
import { SyncStatusInfo } from '../utils/sheetsSync';
import {
  AppReleaseInfo,
  getCurrentAppVersion,
  GITHUB_REPO,
  GITHUB_REPO_URL,
} from '../utils/appUpdater';
import {
  AppConfig,
  ConsignmentNote,
  Product,
  StockOpnameLog,
  SupplierPurchaseLog,
  Transaction,
  UserSession,
} from '../types/pos';

interface SettingsScreenProps {
  session: UserSession;
  config: AppConfig;
  products: Product[];
  categories: string[];
  variants: string[];
  suppliers: string[];
  bakuls: string[];
  transactions: Transaction[];
  consignments: ConsignmentNote[];
  supplierLogs: SupplierPurchaseLog[];
  stockOpnameLogs: StockOpnameLog[];
  bleState: BlePrinterState;
  lastScannedCode: string | null;
  syncStatus: SyncStatusInfo;
  pendingOpsCount: number;
  releaseInfo: AppReleaseInfo | null;
  checkingUpdate: boolean;
  onCheckUpdate: () => void;
  onOpenUpdateModal: () => void;
  onConnectBle: () => Promise<boolean>;
  onDisconnectBle: () => void;
  onTestPrintBle: () => Promise<void>;
  onOpenDebug: () => void;
  onUpdateConfig: (updater: (prev: AppConfig) => AppConfig) => void;
  onUpdateStoreProfile: (payload: {
    storeName: string;
    storeAddress: string;
    labelBrand: string;
  }) => void;
  onChangePins: (payload: { targetRole: 'admin' | 'kasir'; newPin: string }) => void;
  onSyncNow: () => void;
  onBootstrapSheet: () => void;
  onToast: (msg: string, tone?: 'success' | 'info' | 'warning') => void;
}

const SHEET_TABS = [
  'Master_Produk',
  'Master_Kategori',
  'Master_Varian',
  'Master_Supplier',
  'Master_Bakul',
  'Kulak_Supplier',
  'Stok_Opname',
  'Transaksi',
  'Konsinyasi_Bakul',
  'System_Log',
] as const;

export const SettingsScreen: React.FC<SettingsScreenProps> = ({
  session,
  config,
  products,
  categories,
  variants,
  suppliers,
  bakuls,
  transactions,
  consignments,
  supplierLogs,
  stockOpnameLogs,
  bleState,
  lastScannedCode,
  syncStatus,
  pendingOpsCount,
  releaseInfo,
  checkingUpdate,
  onCheckUpdate,
  onOpenUpdateModal,
  onConnectBle,
  onDisconnectBle,
  onTestPrintBle,
  onOpenDebug,
  onUpdateConfig,
  onUpdateStoreProfile,
  onChangePins,
  onSyncNow,
  onBootstrapSheet,
  onToast,
}) => {
  const [activeSheet, setActiveSheet] =
    useState<(typeof SHEET_TABS)[number]>('Master_Produk');
  const [storeNameInput, setStoreNameInput] = useState(config.storeName);
  const [storeAddressInput, setStoreAddressInput] = useState(config.storeAddress);
  const [labelBrandInput, setLabelBrandInput] = useState(config.labelBrand);

  useEffect(() => {
    setStoreNameInput(config.storeName);
    setStoreAddressInput(config.storeAddress);
    setLabelBrandInput(config.labelBrand);
  }, [config.storeName, config.storeAddress, config.labelBrand]);
  const [pinTarget, setPinTarget] = useState<'admin' | 'kasir'>(
    session.role === 'admin' ? 'admin' : 'kasir'
  );
  const [currentPinInput, setCurrentPinInput] = useState('');
  const [newPinInput, setNewPinInput] = useState('');
  const [confirmPinInput, setConfirmPinInput] = useState('');
  const [pinError, setPinError] = useState('');

  const handleSubmitChangePin = (e: React.FormEvent) => {
    e.preventDefault();
    setPinError('');

    const effectiveTarget = session.role === 'admin' ? pinTarget : 'kasir';
    const requiredCurrentPin =
      session.role === 'admin' ? config.adminPin : config.kasirPin;

    if (currentPinInput.trim() !== requiredCurrentPin) {
      setPinError(
        session.role === 'admin'
          ? 'PIN Admin saat ini tidak cocok!'
          : 'PIN Kasir saat ini tidak cocok!'
      );
      return;
    }
    if (!/^\d{4}$/.test(newPinInput.trim())) {
      setPinError('PIN baru harus tepat 4 digit angka (0-9).');
      return;
    }
    if (newPinInput.trim() !== confirmPinInput.trim()) {
      setPinError('Konfirmasi PIN baru tidak sama!');
      return;
    }

    onChangePins({ targetRole: effectiveTarget, newPin: newPinInput.trim() });
    setCurrentPinInput('');
    setNewPinInput('');
    setConfirmPinInput('');
  };

  const unsyncedCount = pendingOpsCount;

  const toggleDevice = (key: 'scanner' | 'receiptPrinter' | 'labelPrinter') => {
    onUpdateConfig((prev) => ({
      ...prev,
      devices: {
        ...prev.devices,
        [key]: {
          ...prev.devices[key],
          connected: !prev.devices[key].connected,
        },
      },
    }));
  };

  return (
    <div className="h-full overflow-y-auto bg-[#F7F5F2] p-6 space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900">
            Pengaturan Perangkat Bluetooth &amp; Google Sheets
          </h2>
          <p className="text-xs text-slate-500">
            Dual/Triple Concurrent Bluetooth Manager + Offline-First Sync Engine
          </p>
        </div>

        {/* Network Offline-First Simulator */}
        <button
          onClick={() => {
            const nextOnline = !config.isOnline;
            onUpdateConfig((prev) => ({ ...prev, isOnline: nextOnline }));
            onToast(
              nextOnline
                ? 'Koneksi Internet Pulih — Siap Sync ke Google Sheets'
                : 'Mode Offline Aktif — Transaksi disimpan ke SQLite Lokal',
              nextOnline ? 'success' : 'warning'
            );
          }}
          className={`px-4 py-2.5 rounded-xl font-bold text-xs flex items-center gap-2 border transition cursor-pointer ${
            config.isOnline
              ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
              : 'bg-amber-100 border-amber-300 text-amber-900'
          }`}
        >
          {config.isOnline ? (
            <>
              <Wifi className="w-4 h-4" /> Internet Online (Klik utk Uji Offline)
            </>
          ) : (
            <>
              <WifiOff className="w-4 h-4" /> Mode Offline (Klik utk Onlinekan)
            </>
          )}
        </button>
      </div>

      {/* 1. TRIPLE CONCURRENT BLUETOOTH MANAGER (PRD 5.1 & 6.3 Rule #3) */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Bluetooth className="w-5 h-5 text-sky-600" />
            <h3 className="text-sm font-extrabold text-slate-900">
              Profil Koneksi Triple Bluetooth Aktif Bersamaan (Live Hardware)
            </h3>
          </div>
          <button
            onClick={onOpenDebug}
            className="px-3 py-1.5 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-900 text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
          >
            <Bug className="w-3.5 h-3.5" />
            Buka Panel Debug BLE &amp; HID
          </button>
        </div>

        <div className="grid grid-cols-3 gap-4">
          {(
            [
              {
                key: 'scanner' as const,
                icon: Barcode,
                title: '1. Barcode Scanner (BT HID)',
                prefKey: 'hid_scanner_profile',
                testLabel: 'Buka Uji HID',
              },
              {
                key: 'receiptPrinter' as const,
                icon: Printer,
                title:
                  bleState.transport === 'ANDROID_SPP'
                    ? '2. Printer Thermal 57mm (Android SPP)'
                    : '2. Printer Struk 57mm (BLE ESC/POS)',
                prefKey:
                  bleState.transport === 'ANDROID_SPP'
                    ? 'spp_rfcomm_mac'
                    : 'ble_write_char',
                testLabel: 'Test Print 57mm',
              },
              {
                key: 'labelPrinter' as const,
                icon: Tag,
                title: '3. Printer Label 30×20mm (TSPL)',
                prefKey: 'printer_label_30x20_mac',
                testLabel: 'Test Print Label',
              },
            ] as const
          ).map(({ key, icon: Icon, title, prefKey, testLabel }) => {
            const dev = config.devices[key];
            const isReceipt = key === 'receiptPrinter';
            const isScanner = key === 'scanner';
            const isConnected = isReceipt ? bleState.connected : dev.connected;
            const displayName = isReceipt
              ? bleState.deviceName || dev.name
              : dev.name;
            const displayMeta = isReceipt
              ? bleState.selectedCharUuid ||
                (bleState.transport === 'ANDROID_SPP'
                  ? 'Klik Hubungkan SPP → EP420-7825'
                  : 'Klik Hubungkan BLE → Pilih EP420-7825')
              : isScanner && lastScannedCode
              ? `Terakhir scan: ${lastScannedCode}`
              : dev.macAddress;

            return (
              <div
                key={key}
                className={`p-4 rounded-2xl border transition ${
                  isConnected
                    ? 'border-emerald-200 bg-emerald-50/30'
                    : 'border-slate-200 bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <Icon className="w-4 h-4 text-slate-700" />
                    <span className="text-xs font-extrabold text-slate-900">
                      {title}
                    </span>
                  </div>
                  <span
                    className={`w-2.5 h-2.5 rounded-full ${
                      isConnected ? 'bg-emerald-500' : 'bg-red-500'
                    }`}
                  />
                </div>
                <div className="text-xs font-bold text-slate-800">
                  {displayName}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  {dev.paperSpec}
                </div>
                <div className="mt-2 text-[10px] font-mono bg-white border border-slate-200 rounded-lg px-2 py-1 text-slate-600 truncate">
                  {prefKey}: <strong>{displayMeta}</strong>
                </div>

                <div className="mt-3 flex gap-2">
                  <button
                    onClick={() => {
                      if (isReceipt) {
                        if (bleState.connected) onDisconnectBle();
                        else onConnectBle();
                      } else {
                        toggleDevice(key);
                      }
                    }}
                    disabled={isReceipt && bleState.connecting}
                    className={`flex-1 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer ${
                      isConnected
                        ? 'bg-slate-200 hover:bg-slate-300 text-slate-800'
                        : 'bg-sky-600 hover:bg-sky-700 text-white'
                    }`}
                  >
                    {isReceipt
                      ? bleState.connecting
                        ? 'Menghubungkan...'
                        : bleState.connected
                        ? bleState.transport === 'ANDROID_SPP'
                          ? 'Putuskan SPP'
                          : 'Putuskan BLE'
                        : bleState.transport === 'ANDROID_SPP'
                        ? 'Hubungkan SPP'
                        : 'Hubungkan BLE'
                      : isConnected
                      ? 'Putuskan'
                      : 'Hubungkan'}
                  </button>
                  <button
                    onClick={() => {
                      if (isReceipt) {
                        onTestPrintBle();
                      } else if (isScanner) {
                        onOpenDebug();
                      } else {
                        onToast(
                          isConnected
                            ? `${testLabel} sukses dikirim ke ${dev.name}!`
                            : `Gagal: ${dev.name} belum terhubung`,
                          isConnected ? 'success' : 'warning'
                        );
                      }
                    }}
                    disabled={isReceipt && bleState.printing}
                    className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-[11px] font-bold text-slate-700 cursor-pointer"
                  >
                    {isReceipt && bleState.printing ? 'Mencetak...' : testLabel}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 2. GOOGLE SHEETS 2-WAY ATOMIC SYNC ENGINE */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-2.5">
            <Database className="w-5 h-5 text-emerald-600" />
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                Sinkronisasi 2-Arah Google Sheets (Multi-Tablet Atomic Lock)
                {syncStatus.connected && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-extrabold">
                    <CheckCircle2 className="w-3 h-3" /> Auto-Sync 8 dtk
                  </span>
                )}
              </h3>
              <p className="text-xs text-slate-500">
                ID Sheet:{' '}
                {config.spreadsheetId ? (
                  <a
                    href={`https://docs.google.com/spreadsheets/d/${config.spreadsheetId}/edit`}
                    target="_blank"
                    rel="noreferrer"
                    className="font-mono text-emerald-700 hover:underline inline-flex items-center gap-1"
                  >
                    {config.spreadsheetId}
                    <ExternalLink className="w-3 h-3" />
                  </a>
                ) : (
                  <span className="font-mono text-slate-400">
                    Otomatis terisi setelah Sync
                  </span>
                )}{' '}
                · Device: <span className="font-mono font-bold text-slate-700">{syncStatus.deviceId}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <div className="text-right">
              <div className="text-[10px] font-bold uppercase text-slate-400">
                Antrean Offline · Sync Terakhir
              </div>
              <div
                className={`text-xs font-black ${
                  unsyncedCount > 0 ? 'text-amber-600' : 'text-emerald-700'
                }`}
              >
                {unsyncedCount} antre · {syncStatus.lastSyncedAt || 'Belum sync'}
              </div>
            </div>
            <button
              onClick={onBootstrapSheet}
              disabled={syncStatus.syncing || !config.syncWebAppUrl.trim()}
              className="px-3.5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-45 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              title="Isi header & data awal ke Spreadsheet jika Sheet masih kosong"
            >
              <UploadCloud className="w-4 h-4" />
              Isi Sheet Awal
            </button>
            <button
              onClick={onSyncNow}
              disabled={syncStatus.syncing}
              className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${syncStatus.syncing ? 'animate-spin' : ''}`} />
              {syncStatus.syncing ? 'Menyinkronkan...' : 'Sync 2-Arah'}
            </button>
          </div>
        </div>

        {/* Apps Script Web App URL + Token Configuration */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
          <div className="md:col-span-2">
            <label className="block text-[11px] font-bold text-slate-700 mb-1">
              URL Google Apps Script Web App (Dipasang di Tab Admin &amp; Tab Kasir)
            </label>
            <input
              type="url"
              value={config.syncWebAppUrl}
              onChange={(e) =>
                onUpdateConfig((prev) => ({
                  ...prev,
                  syncWebAppUrl: e.target.value,
                }))
              }
              placeholder="https://script.google.com/macros/s/AKfycb.../exec"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white font-mono text-xs text-slate-800 focus:border-emerald-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1">
              Sync Token (Keamanan)
            </label>
            <input
              type="text"
              value={config.syncToken}
              onChange={(e) =>
                onUpdateConfig((prev) => ({
                  ...prev,
                  syncToken: e.target.value,
                }))
              }
              className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white font-mono text-xs font-bold text-slate-800 focus:border-emerald-500 focus:outline-none"
            />
          </div>
        </div>

        {syncStatus.lastError && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-semibold">
            Sync Error: {syncStatus.lastError}
          </div>
        )}

        {/* Worksheet Tabs Preview */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {SHEET_TABS.map((tab) => (
            <button
              key={tab}
              onClick={() => setActiveSheet(tab)}
              className={`px-3 py-1.5 rounded-lg font-mono text-xs font-bold whitespace-nowrap cursor-pointer ${
                activeSheet === tab
                  ? 'bg-emerald-700 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs font-mono text-slate-700 overflow-x-auto">
          {activeSheet === 'Master_Produk' && (
            <div>
              <div className="font-bold text-emerald-800 mb-1">
                Kode_SKU | Nama_Baju | Kategori | Varian | Stok_Tersedia | Harga_Kulak | Harga_Bakul | Harga_Eceran | Barcode | Swatch | Updated_At
              </div>
              <div className="text-slate-500">
                Total live: {products.length} SKU · Stok memakai atomic delta (+/-) agar aman jika Tab Admin &amp; Tab Kasir akses bersamaan.
              </div>
            </div>
          )}
          {activeSheet === 'Master_Kategori' && (
            <div>
              <div className="font-bold text-emerald-800 mb-1">Nama_Kategori | Updated_At</div>
              <div className="text-slate-500">Total live: {categories.length} kategori ({categories.join(', ')})</div>
            </div>
          )}
          {activeSheet === 'Master_Varian' && (
            <div>
              <div className="font-bold text-emerald-800 mb-1">Nama_Varian | Updated_At</div>
              <div className="text-slate-500">Total live: {variants.length} varian ({variants.slice(0, 5).join(', ')}...)</div>
            </div>
          )}
          {activeSheet === 'Master_Supplier' && (
            <div>
              <div className="font-bold text-emerald-800 mb-1">Nama_Supplier | Updated_At</div>
              <div className="text-slate-500">Total live: {suppliers.length} supplier ({suppliers.join(', ')})</div>
            </div>
          )}
          {activeSheet === 'Master_Bakul' && (
            <div>
              <div className="font-bold text-emerald-800 mb-1">Nama_Bakul | Updated_At</div>
              <div className="text-slate-500">Total live: {bakuls.length} bakul ({bakuls.join(', ')})</div>
            </div>
          )}
          {activeSheet === 'Kulak_Supplier' && (
            <div>
              <div className="font-bold text-emerald-800 mb-1">
                ID_Kulak | Tanggal | Supplier | Kode_SKU | Nama_Baju | Qty_Masuk | Harga_Kulak | Total_Modal
              </div>
              <div className="text-slate-500">Total log barang masuk: {supplierLogs.length} catatan</div>
            </div>
          )}
          {activeSheet === 'Stok_Opname' && (
            <div>
              <div className="font-bold text-emerald-800 mb-1">
                ID_Opname | Tanggal | Petugas | Kode_SKU | Nama_Baju | Varian | Stok_Sistem | Stok_Fisik | Selisih | Nilai_Selisih | Catatan
              </div>
              <div className="text-slate-500">Total log stok opname: {stockOpnameLogs.length} catatan</div>
            </div>
          )}
          {activeSheet === 'Transaksi' && (
            <div>
              <div className="font-bold text-emerald-800 mb-1">
                No_Nota | Waktu | Kasir | Tipe_Pembeli | Nama_Bakul | Metode_Bayar | Subtotal | Potong_Nota | Total_Akhir | Total_HPP | Laba_Bersih
              </div>
              <div className="text-slate-500">Total nota tercatat: {transactions.length} transaksi</div>
            </div>
          )}
          {activeSheet === 'Konsinyasi_Bakul' && (
            <div>
              <div className="font-bold text-emerald-800 mb-1">
                ID_Titipan | No_Nota_Asal | Tanggal_Ambil | Nama_Bakul | DP_Amount | Status | Items_JSON
              </div>
              <div className="text-slate-500">
                Total nota titipan: {consignments.length} nota ({consignments.filter((c) => c.status === 'AKTIF').length} aktif)
              </div>
            </div>
          )}
          {activeSheet === 'System_Log' && (
            <div>
              <div className="font-bold text-emerald-800 mb-1">
                Waktu | Device_ID | Level | Kategori | Pesan | Detail_JSON
              </div>
              <div className="text-slate-500">
                Mencatat otomatis error aplikasi, koneksi printer Bluetooth SPP, sync 2-arah, login, &amp; update untuk troubleshooting (auto-prune di atas 2.000 baris).
              </div>
            </div>
          )}
        </div>
      </div>

      {/* IDENTITAS TOKO & BRAND LABEL BARCODE (CUSTOMIZABLE) */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-rose-100 text-rose-700 flex items-center justify-center">
              <Store className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-extrabold text-slate-900 text-sm">
                Identitas Toko &amp; Brand di Label Barcode
              </h2>
              <p className="text-xs text-slate-500">
                Nama Toko otomatis mengikuti <strong>nama file Google Spreadsheet</strong> (ganti nama Sheet langsung merubah nama toko di semua tablet, dan sebaliknya).
              </p>
            </div>
          </div>
          {session.role !== 'admin' && (
            <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-500 text-[11px] font-bold">
              Khusus Admin
            </span>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (session.role !== 'admin') return;
            if (!storeNameInput.trim()) {
              onToast('Nama toko tidak boleh kosong!', 'warning');
              return;
            }
            onUpdateStoreProfile({
              storeName: storeNameInput,
              storeAddress: storeAddressInput,
              labelBrand: labelBrandInput,
            });
          }}
          className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end bg-slate-50 border border-slate-200 rounded-xl p-3.5"
        >
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">
              Nama Toko (Sinkron dgn Nama Sheet)
            </label>
            <input
              type="text"
              disabled={session.role !== 'admin'}
              value={storeNameInput}
              onChange={(e) => setStoreNameInput(e.target.value)}
              placeholder="cth: Toko Baju Okinara"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-bold text-slate-800 focus:border-rose-500 focus:outline-none disabled:bg-slate-100 disabled:text-slate-500"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">
              Alamat Toko (Login &amp; Struk 57mm)
            </label>
            <input
              type="text"
              disabled={session.role !== 'admin'}
              value={storeAddressInput}
              onChange={(e) => setStoreAddressInput(e.target.value)}
              placeholder="cth: Jatibarang"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 focus:border-rose-500 focus:outline-none disabled:bg-slate-100 disabled:text-slate-500"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">
              Brand di Label Barcode 30×20mm
            </label>
            <input
              type="text"
              disabled={session.role !== 'admin'}
              value={labelBrandInput}
              onChange={(e) => setLabelBrandInput(e.target.value)}
              placeholder="Kosongkan jika tanpa brand"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white font-mono text-xs font-extrabold uppercase text-slate-800 focus:border-rose-500 focus:outline-none disabled:bg-slate-100 disabled:text-slate-500"
            />
          </div>
          <button
            type="submit"
            disabled={session.role !== 'admin'}
            className="h-[36px] px-4 rounded-xl bg-rose-700 hover:bg-rose-800 disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
          >
            <CheckCircle2 className="w-4 h-4" />
            Simpan Profil
          </button>
        </form>
      </div>

      {/* KEAMANAN & GANTI PIN (ADMIN & KASIR) */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-amber-100 text-amber-800 flex items-center justify-center">
              <KeyRound className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-extrabold text-slate-900 text-sm">
                Keamanan &amp; Ganti PIN Login
              </h2>
              <p className="text-xs text-slate-500">
                {session.role === 'admin'
                  ? 'Admin dapat mengganti PIN Admin maupun mereset PIN Kasir (otomatis sinkron ke semua tablet).'
                  : 'Anda dapat mengganti PIN Kasir Anda sendiri di sini.'}
              </p>
            </div>
          </div>

          {session.role === 'admin' && (
            <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 border border-slate-200">
              <button
                type="button"
                onClick={() => {
                  setPinTarget('admin');
                  setPinError('');
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition ${
                  pinTarget === 'admin'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                PIN Admin
              </button>
              <button
                type="button"
                onClick={() => {
                  setPinTarget('kasir');
                  setPinError('');
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition ${
                  pinTarget === 'kasir'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                PIN Kasir
              </button>
            </div>
          )}
        </div>

        <form
          onSubmit={handleSubmitChangePin}
          className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end bg-slate-50 border border-slate-200 rounded-xl p-3.5"
        >
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">
              {session.role === 'admin'
                ? 'PIN Admin Saat Ini'
                : 'PIN Kasir Saat Ini'}
            </label>
            <input
              type="password"
              inputMode="numeric"
              maxLength={4}
              value={currentPinInput}
              onChange={(e) => {
                setCurrentPinInput(e.target.value.replace(/\D/g, '').slice(0, 4));
                setPinError('');
              }}
              placeholder="••••"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white font-mono text-sm tracking-[0.35em] font-bold text-center focus:border-amber-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">
              PIN {session.role === 'admin' && pinTarget === 'admin' ? 'Admin' : 'Kasir'} Baru (4 digit)
            </label>
            <input
              type="password"
              inputMode="numeric"
              maxLength={4}
              value={newPinInput}
              onChange={(e) => {
                setNewPinInput(e.target.value.replace(/\D/g, '').slice(0, 4));
                setPinError('');
              }}
              placeholder="••••"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white font-mono text-sm tracking-[0.35em] font-bold text-center focus:border-rose-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">
              Ulangi PIN Baru
            </label>
            <input
              type="password"
              inputMode="numeric"
              maxLength={4}
              value={confirmPinInput}
              onChange={(e) => {
                setConfirmPinInput(e.target.value.replace(/\D/g, '').slice(0, 4));
                setPinError('');
              }}
              placeholder="••••"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white font-mono text-sm tracking-[0.35em] font-bold text-center focus:border-rose-500 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            className="h-[38px] px-4 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
          >
            <ShieldCheck className="w-4 h-4" />
            Simpan PIN Baru
          </button>
        </form>

        {pinError && (
          <div className="text-xs font-bold text-red-600 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
            {pinError}
          </div>
        )}
      </div>

      {/* AUTO-UPDATE GITHUB RELEASES CARD */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-rose-600 to-rose-800 text-white flex items-center justify-center shadow-sm">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="font-extrabold text-slate-900 text-sm">
                Auto-Update Aplikasi (GitHub Releases)
              </h2>
              <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-mono text-[10px] font-bold">
                v{getCurrentAppVersion()}
              </span>
              {releaseInfo?.hasUpdate && (
                <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 font-mono text-[10px] font-extrabold">
                  Baru: v{releaseInfo.latestVersion}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Cek otomatis tiap kali ada rilis baru di{' '}
              <a
                href={`${GITHUB_REPO_URL}/releases`}
                target="_blank"
                rel="noreferrer"
                className="font-mono font-bold text-rose-700 hover:underline inline-flex items-center gap-0.5"
              >
                {GITHUB_REPO} <ExternalLink className="w-3 h-3" />
              </a>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {releaseInfo?.hasUpdate && (
            <button
              onClick={onOpenUpdateModal}
              className="px-4 py-2 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-sm"
            >
              <Download className="w-3.5 h-3.5" /> Update ke v{releaseInfo.latestVersion}
            </button>
          )}
          <button
            onClick={onCheckUpdate}
            disabled={checkingUpdate}
            className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${checkingUpdate ? 'animate-spin' : ''}`} />
            {checkingUpdate ? 'Mengecek...' : 'Cek Update'}
          </button>
        </div>
      </div>
    </div>
  );
};
