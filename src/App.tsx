import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  Bluetooth,
  Bug,
  Cloud,
  CloudOff,
  Download,
  LogOut,
  Package,
  RotateCcw,
  Settings,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Tag,
  UserCheck,
} from 'lucide-react';
import {
  AppConfig,
  BuyerType,
  CartItem,
  ConsignmentNote,
  NavTab,
  PaymentMethod,
  Product,
  StockOpnameLog,
  SupplierPurchaseLog,
  Transaction,
  TransactionDetail,
  UserSession,
} from './types/pos';
import {
  BAKUL_LIST,
  INITIAL_CATEGORIES,
  INITIAL_CONFIG,
  INITIAL_CONSIGNMENTS,
  INITIAL_PRODUCTS,
  INITIAL_SUPPLIERS,
  INITIAL_SUPPLIER_LOGS,
  INITIAL_TRANSACTIONS,
  INITIAL_VARIANTS,
} from './data/seedData';
import {
  buildThermalReceipt58mm,
  formatIndonesianDateTime,
  generateNotaNumber,
} from './utils/posUtils';
import { PinLoginScreen } from './components/PinLoginScreen';
import { PosTabletScreen } from './components/PosTabletScreen';
import { BakulReturScreen } from './components/BakulReturScreen';
import { StockMasterScreen } from './components/StockMasterScreen';
import { BatchLabelPrintScreen } from './components/BatchLabelPrintScreen';
import { AdminAnalyticsScreen } from './components/AdminAnalyticsScreen';
import { SettingsScreen } from './components/SettingsScreen';
import { ThermalReceiptModal } from './components/ThermalReceiptModal';
import { HardwareDebugDrawer } from './components/HardwareDebugDrawer';
import { AppUpdateModal } from './components/AppUpdateModal';
import {
  AppReleaseInfo,
  checkGitHubRelease,
  NativeUpdateProgressEvent,
} from './utils/appUpdater';
import {
  blePrinter,
  BlePrinterState,
  emitDebugLog,
  subscribeDebugLogs,
} from './utils/bluetoothPrinter';
import { createHidScannerController } from './utils/hidScanner';
import {
  bootstrapEmptySheet,
  createSyncOp,
  flushSheetLogs,
  getOrCreateDeviceId,
  loadSyncQueue,
  mergePendingOpsOnSnapshot,
  pullFromSheets,
  pushOpsToSheets,
  queueSheetLog,
  saveSyncQueue,
  SheetSnapshot,
  SyncOperation,
  SyncOpType,
  SyncStatusInfo,
} from './utils/sheetsSync';

const BARCODE_BINDINGS_STORAGE_KEY = 'okipos_barcode_bindings_v1';
const BAKUL_CODE_STORAGE_KEY = 'okipos_bakul_code_cfg_v1';
const SYNC_CFG_STORAGE_KEY = 'okipos_sheets_sync_cfg_v1';
const PINS_STORAGE_KEY = 'okipos_pins_v1';
const STORE_PROFILE_STORAGE_KEY = 'okipos_store_profile_v1';
const CACHE_STORAGE_KEY = 'okipos_local_snapshot_v1';

interface CachedAppState {
  products?: Product[];
  categories?: string[];
  variants?: string[];
  suppliers?: string[];
  bakuls?: string[];
  transactions?: Transaction[];
  consignments?: ConsignmentNote[];
  supplierLogs?: SupplierPurchaseLog[];
  stockOpnameLogs?: StockOpnameLog[];
}

function loadCachedState(): CachedAppState {
  try {
    const raw = localStorage.getItem(CACHE_STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as CachedAppState;
  } catch {
    return {};
  }
}

function loadInitialConfig(): AppConfig {
  let cfg = { ...INITIAL_CONFIG };
  try {
    const rawCode = localStorage.getItem(BAKUL_CODE_STORAGE_KEY);
    if (rawCode) {
      const saved = JSON.parse(rawCode) as AppConfig['bakulCode'];
      cfg = {
        ...cfg,
        bakulCode: { ...cfg.bakulCode, ...saved },
      };
    }
  } catch {
    // ignore
  }
  try {
    const rawSync = localStorage.getItem(SYNC_CFG_STORAGE_KEY);
    if (rawSync) {
      const savedSync = JSON.parse(rawSync) as {
        syncWebAppUrl?: string;
        syncToken?: string;
        spreadsheetId?: string;
      };
      cfg = {
        ...cfg,
        syncWebAppUrl: savedSync.syncWebAppUrl?.trim() || cfg.syncWebAppUrl,
        syncToken: savedSync.syncToken?.trim() || cfg.syncToken,
        spreadsheetId: savedSync.spreadsheetId?.trim() || cfg.spreadsheetId,
      };
    }
  } catch {
    // ignore
  }
  try {
    const rawPins = localStorage.getItem(PINS_STORAGE_KEY);
    if (rawPins) {
      const savedPins = JSON.parse(rawPins) as {
        adminPin?: string;
        kasirPin?: string;
      };
      if (savedPins.adminPin && /^\d{4}$/.test(savedPins.adminPin)) {
        cfg.adminPin = savedPins.adminPin;
      }
      if (savedPins.kasirPin && /^\d{4}$/.test(savedPins.kasirPin)) {
        cfg.kasirPin = savedPins.kasirPin;
      }
    }
  } catch {
    // ignore
  }
  try {
    const rawProfile = localStorage.getItem(STORE_PROFILE_STORAGE_KEY);
    if (rawProfile) {
      const savedProfile = JSON.parse(rawProfile) as {
        storeName?: string;
        storeAddress?: string;
        labelBrand?: string;
      };
      if (savedProfile.storeName?.trim()) {
        cfg.storeName = savedProfile.storeName.trim();
      }
      if (savedProfile.storeAddress !== undefined) {
        cfg.storeAddress = savedProfile.storeAddress.trim();
      }
      if (savedProfile.labelBrand !== undefined) {
        cfg.labelBrand = savedProfile.labelBrand.trim();
      }
    }
  } catch {
    // ignore
  }
  return cfg;
}

function loadInitialProductsWithBindings(): Product[] {
  const cached = loadCachedState();
  const base =
    Array.isArray(cached.products) && cached.products.length > 0
      ? cached.products
      : INITIAL_PRODUCTS;
  try {
    const raw = localStorage.getItem(BARCODE_BINDINGS_STORAGE_KEY);
    if (!raw) return base;
    const map = JSON.parse(raw) as Record<string, string>;
    return base.map((p) => (map[p.sku] ? { ...p, barcode: map[p.sku] } : p));
  } catch {
    return base;
  }
}

export function App() {
  const [debugOpen, setDebugOpen] = useState(false);
  const [bleState, setBleState] = useState<BlePrinterState>(() =>
    blePrinter.getState()
  );
  const [lastScannedCode, setLastScannedCode] = useState<string | null>(null);
  const [externalScanEvent, setExternalScanEvent] = useState<{
    code: string;
    seq: number;
  } | null>(null);

  const [session, setSession] = useState<UserSession | null>(null);
  const [activeTab, setActiveTab] = useState<NavTab>('pos');

  const [config, setConfig] = useState<AppConfig>(loadInitialConfig);

  useEffect(() => {
    try {
      localStorage.setItem(
        BAKUL_CODE_STORAGE_KEY,
        JSON.stringify(config.bakulCode)
      );
    } catch {
      // ignore
    }
  }, [config.bakulCode]);

  useEffect(() => {
    try {
      localStorage.setItem(
        SYNC_CFG_STORAGE_KEY,
        JSON.stringify({
          syncWebAppUrl: config.syncWebAppUrl,
          syncToken: config.syncToken,
          spreadsheetId: config.spreadsheetId,
        })
      );
    } catch {
      // ignore
    }
  }, [config.syncWebAppUrl, config.syncToken, config.spreadsheetId]);

  useEffect(() => {
    try {
      localStorage.setItem(
        PINS_STORAGE_KEY,
        JSON.stringify({
          adminPin: config.adminPin,
          kasirPin: config.kasirPin,
        })
      );
    } catch {
      // ignore
    }
  }, [config.adminPin, config.kasirPin]);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORE_PROFILE_STORAGE_KEY,
        JSON.stringify({
          storeName: config.storeName,
          storeAddress: config.storeAddress,
          labelBrand: config.labelBrand,
        })
      );
    } catch {
      // ignore
    }
    if (config.storeName.trim()) {
      document.title = `${config.storeName.trim()} — OKIPOS`;
    }
  }, [config.storeName, config.storeAddress, config.labelBrand]);

  const initialCache = useRef<CachedAppState>(loadCachedState());
  const [products, setProducts] = useState<Product[]>(
    loadInitialProductsWithBindings
  );
  const [categories, setCategories] = useState<string[]>(() => {
    const base =
      Array.isArray(initialCache.current.categories) &&
      initialCache.current.categories.length > 0
        ? [...initialCache.current.categories]
        : [...INITIAL_CATEGORIES];
    const cachedProds = initialCache.current.products || [];
    for (const p of cachedProds) {
      const c = p.category?.trim();
      if (c && !base.some((x) => x.toLowerCase() === c.toLowerCase())) {
        base.push(c);
      }
    }
    return base;
  });
  const [variants, setVariants] = useState<string[]>(() =>
    Array.isArray(initialCache.current.variants) &&
    initialCache.current.variants.length > 0
      ? initialCache.current.variants
      : INITIAL_VARIANTS
  );
  const [suppliers, setSuppliers] = useState<string[]>(() =>
    Array.isArray(initialCache.current.suppliers) &&
    initialCache.current.suppliers.length > 0
      ? initialCache.current.suppliers
      : INITIAL_SUPPLIERS
  );
  const [bakuls, setBakuls] = useState<string[]>(() =>
    Array.isArray(initialCache.current.bakuls) &&
    initialCache.current.bakuls.length > 0
      ? initialCache.current.bakuls
      : BAKUL_LIST
  );
  const [transactions, setTransactions] = useState<Transaction[]>(() =>
    Array.isArray(initialCache.current.transactions)
      ? initialCache.current.transactions
      : INITIAL_TRANSACTIONS
  );
  const [consignments, setConsignments] = useState<ConsignmentNote[]>(() =>
    Array.isArray(initialCache.current.consignments)
      ? initialCache.current.consignments
      : INITIAL_CONSIGNMENTS
  );
  const [supplierLogs, setSupplierLogs] = useState<SupplierPurchaseLog[]>(() =>
    Array.isArray(initialCache.current.supplierLogs)
      ? initialCache.current.supplierLogs
      : INITIAL_SUPPLIER_LOGS
  );
  const [stockOpnameLogs, setStockOpnameLogs] = useState<StockOpnameLog[]>(() =>
    Array.isArray(initialCache.current.stockOpnameLogs)
      ? initialCache.current.stockOpnameLogs
      : []
  );

  // Live synchronous refs to prevent React 19 state updater batching from dropping sync ops on rapid taps (e.g. Retur +/-)
  const productsRef = useRef<Product[]>(products);
  productsRef.current = products;
  const consignmentsRef = useRef<ConsignmentNote[]>(consignments);
  consignmentsRef.current = consignments;
  const stockOpnameLogsRef = useRef<StockOpnameLog[]>(stockOpnameLogs);
  stockOpnameLogsRef.current = stockOpnameLogs;

  // Persistent 2-way Google Sheets sync queue & status
  const [syncQueue, setSyncQueue] = useState<SyncOperation[]>(loadSyncQueue);
  const syncQueueRef = useRef<SyncOperation[]>(syncQueue);
  syncQueueRef.current = syncQueue;
  const syncInFlightRef = useRef(false);
  const flushTimerRef = useRef<number | null>(null);

  const [syncStatus, setSyncStatus] = useState<SyncStatusInfo>(() => ({
    syncing: false,
    lastSyncedAt: null,
    lastError: null,
    deviceId: getOrCreateDeviceId(),
    connected: false,
  }));

  // Persist local cache so reload/offline keeps latest snapshot & master data
  useEffect(() => {
    try {
      const cache: CachedAppState = {
        products,
        categories,
        variants,
        suppliers,
        bakuls,
        transactions,
        consignments,
        supplierLogs,
        stockOpnameLogs,
      };
      localStorage.setItem(CACHE_STORAGE_KEY, JSON.stringify(cache));
    } catch {
      // ignore quota errors
    }
  }, [
    products,
    categories,
    variants,
    suppliers,
    bakuls,
    transactions,
    consignments,
    supplierLogs,
    stockOpnameLogs,
  ]);

  const [receiptPreview, setReceiptPreview] = useState<{
    title: string;
    text: string;
  } | null>(null);

  // GitHub Releases Auto-Update state
  const [releaseInfo, setReleaseInfo] = useState<AppReleaseInfo | null>(null);
  const [updateModalOpen, setUpdateModalOpen] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateProgress, setUpdateProgress] = useState<NativeUpdateProgressEvent>({
    status: 'idle',
    progress: 0,
    downloadedBytes: 0,
    totalBytes: 0,
    message: '',
  });

  const [toast, setToast] = useState<{
    message: string;
    tone: 'success' | 'info' | 'warning';
  } | null>(null);

  const showToast = useCallback(
    (
      message: string,
      tone: 'success' | 'info' | 'warning' = 'success'
    ) => {
      setToast({ message, tone });
      setTimeout(() => {
        setToast((prev) => (prev?.message === message ? null : prev));
      }, 3200);
    },
    []
  );

  // Subscribe to BLE printer live state + report tablet diagnostics to PC debug log
  useEffect(() => {
    emitDebugLog('SYS', 'Tablet POS app mounted', {
      runtime: blePrinter.getState().transport,
      viewport: `${window.innerWidth}x${window.innerHeight}`,
      dpr: window.devicePixelRatio,
      secureContext: window.isSecureContext,
      webBluetooth: 'bluetooth' in navigator,
      ua: navigator.userAgent,
    });

    const onError = (e: ErrorEvent) => {
      emitDebugLog('ERR', `Window error: ${e.message}`, {
        file: e.filename,
        line: e.lineno,
      });
    };
    const onRejection = (e: PromiseRejectionEvent) => {
      emitDebugLog('ERR', `Unhandled rejection: ${String(e.reason)}`);
    };

    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onRejection);

    const unsubBle = blePrinter.subscribe((st) => {
      setBleState(st);
      setConfig((prev) => ({
        ...prev,
        devices: {
          ...prev.devices,
          receiptPrinter: {
            ...prev.devices.receiptPrinter,
            connected: st.connected,
            name: st.deviceName || prev.devices.receiptPrinter.name,
            macAddress:
              st.selectedCharUuid ||
              (st.connected ? st.deviceId : 'Belum terhubung (Klik Hubungkan BLE)'),
          },
        },
      }));
    });

    return () => {
      unsubBle();
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onRejection);
    };
  }, []);

  // Capture HID scans even when on Login screen, Settings, or Debug Drawer so hardware test works anywhere
  useEffect(() => {
    const isHandledByActiveScreen =
      session !== null &&
      (activeTab === 'pos' || activeTab === 'retur' || activeTab === 'stock') &&
      !debugOpen;
    if (isHandledByActiveScreen) return;

    const controller = createHidScannerController({
      shouldIgnoreTarget: (target) =>
        Boolean(
          target &&
            (target.tagName === 'INPUT' ||
              target.tagName === 'TEXTAREA' ||
              target.tagName === 'SELECT')
        ),
      onScan: (ev) => {
        const code = ev.code.trim().toUpperCase();
        setLastScannedCode(code);
        showToast(`HID Scanner terbaca: ${code}`, 'info');
      },
    });
    controller.attach();
    return () => controller.detach();
  }, [session, activeTab, debugOpen]);

  const handleConnectBle = async (): Promise<boolean> => {
    try {
      const st = await blePrinter.connect();
      showToast(
        `Printer BLE terhubung: ${st.deviceName || 'Thermal 57mm'}`,
        'success'
      );
      return true;
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Gagal menghubungkan printer BLE',
        'warning'
      );
      return false;
    }
  };

  const handleDisconnectBle = () => {
    blePrinter.disconnect();
    showToast('Printer BLE diputuskan', 'info');
  };

  const handleTestPrintBle = async () => {
    try {
      if (!bleState.connected) {
        const ok = await handleConnectBle();
        if (!ok) return;
      }
      await blePrinter.printCalibrationTest(config.storeName);
      showToast('Test Print 57mm terkirim ke printer!', 'success');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Gagal test print 57mm',
        'warning'
      );
    }
  };

  const applyAuthoritativeSnapshot = useCallback(
    (snapshot: SheetSnapshot, remainingOps: SyncOperation[]) => {
      const merged = mergePendingOpsOnSnapshot(snapshot, remainingOps);
      // Only replace local products if sheet already has rows (don't wipe seed before bootstrap)
      if (merged.products.length > 0) {
        productsRef.current = merged.products;
        setProducts(merged.products);
      }
      if (Array.isArray(merged.categories) && merged.categories.length > 0) {
        const nextCats = [...merged.categories];
        for (const prod of merged.products) {
          const c = prod.category?.trim();
          if (c && !nextCats.some((x) => x.toLowerCase() === c.toLowerCase())) {
            nextCats.push(c);
          }
        }
        setCategories(nextCats);
      } else if (merged.products.length > 0) {
        setCategories((prev) => {
          const next = [...prev];
          for (const prod of merged.products) {
            const c = prod.category?.trim();
            if (c && !next.some((x) => x.toLowerCase() === c.toLowerCase())) {
              next.push(c);
            }
          }
          return next;
        });
      }
      if (merged.variants.length > 0) {
        setVariants(merged.variants);
      }
      if (merged.suppliers.length > 0) {
        setSuppliers(merged.suppliers);
      }
      if (merged.bakuls.length > 0) {
        setBakuls(merged.bakuls);
      }
      if (
        merged.products.length > 0 ||
        merged.transactions.length > 0 ||
        merged.supplierLogs.length > 0 ||
        (merged.stockOpnameLogs && merged.stockOpnameLogs.length > 0)
      ) {
        setTransactions(merged.transactions);
        consignmentsRef.current = merged.consignments;
        setConsignments(merged.consignments);
        setSupplierLogs(merged.supplierLogs);
        if (Array.isArray(merged.stockOpnameLogs)) {
          stockOpnameLogsRef.current = merged.stockOpnameLogs;
          setStockOpnameLogs(merged.stockOpnameLogs);
        }
      }
      if (merged.pins && (merged.pins.adminPin || merged.pins.kasirPin)) {
        setConfig((prev) => ({
          ...prev,
          adminPin: merged.pins?.adminPin || prev.adminPin,
          kasirPin: merged.pins?.kasirPin || prev.kasirPin,
        }));
      }
      const nextSpreadsheetId = merged.spreadsheetId?.trim();
      const nextStoreName =
        merged.storeProfile?.storeName?.trim() || merged.sheetName?.trim();
      if (
        nextSpreadsheetId ||
        nextStoreName ||
        merged.storeProfile?.storeAddress !== undefined ||
        merged.storeProfile?.labelBrand !== undefined
      ) {
        setConfig((prev) => ({
          ...prev,
          spreadsheetId: nextSpreadsheetId || prev.spreadsheetId,
          storeName: nextStoreName || prev.storeName,
          storeAddress:
            merged.storeProfile?.storeAddress !== undefined
              ? merged.storeProfile.storeAddress
              : prev.storeAddress,
          labelBrand:
            merged.storeProfile?.labelBrand !== undefined
              ? merged.storeProfile.labelBrand
              : prev.labelBrand,
        }));
      }
    },
    []
  );

  const runTwoWaySync = useCallback(
    async (opts?: { manual?: boolean }) => {
      const webAppUrl = config.syncWebAppUrl.trim();
      if (!webAppUrl || !config.isOnline) {
        if (opts?.manual) {
          showToast(
            !config.isOnline
              ? 'Mode Offline aktif — antrean akan dikirim saat Online.'
              : 'Isi URL Web App Apps Script di tab Perangkat terlebih dulu.',
            'warning'
          );
        }
        return;
      }
      if (syncInFlightRef.current) return;
      syncInFlightRef.current = true;
      setSyncStatus((prev) => ({ ...prev, syncing: true }));

      try {
        const currentOps = [...syncQueueRef.current];
        if (currentOps.length > 0) {
          const res = await pushOpsToSheets(
            webAppUrl,
            config.syncToken,
            currentOps
          );
          if (!res.ok) {
            throw new Error(res.error || 'Gagal push ke Google Sheets');
          }
          const doneIds = new Set<string>([
            ...(res.appliedOps || []),
            ...(res.skippedOps || []),
          ]);
          const nextQueue = syncQueueRef.current.filter(
            (op) => !doneIds.has(op.opId)
          );
          syncQueueRef.current = nextQueue;
          setSyncQueue(nextQueue);
          saveSyncQueue(nextQueue);

          if (res.snapshot) {
            applyAuthoritativeSnapshot(res.snapshot, nextQueue);
          }
          const nowStr = new Date().toLocaleTimeString('id-ID', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          });
          setSyncStatus((prev) => ({
            ...prev,
            syncing: false,
            lastSyncedAt: nowStr,
            lastError: null,
            connected: true,
          }));
          if (opts?.manual) {
            showToast(
              `Sync 2-arah sukses (${currentOps.length} perubahan terkirim & data terbaru ditarik)!`,
              'success'
            );
          }
        } else {
          const res = await pullFromSheets(webAppUrl, config.syncToken);
          if (!res.ok) {
            throw new Error(res.error || 'Gagal tarik data dari Google Sheets');
          }
          if (res.snapshot) {
            applyAuthoritativeSnapshot(res.snapshot, syncQueueRef.current);
          }
          const nowStr = new Date().toLocaleTimeString('id-ID', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          });
          setSyncStatus((prev) => ({
            ...prev,
            syncing: false,
            lastSyncedAt: nowStr,
            lastError: null,
            connected: true,
          }));
          if (opts?.manual) {
            showToast(
              res.snapshot && res.snapshot.products.length === 0
                ? 'Terhubung! Sheet masih kosong — klik "Isi Sheet Awal" di tab Perangkat.'
                : 'Data terbaru dari Google Sheets berhasil ditarik!',
              'success'
            );
          }
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        emitDebugLog('ERR', `Sheets 2-way sync error: ${msg}`);
        setSyncStatus((prev) => ({
          ...prev,
          syncing: false,
          lastError: msg,
          connected: false,
        }));
        if (opts?.manual) {
          showToast(`Sync gagal: ${msg}`, 'warning');
        }
      } finally {
        syncInFlightRef.current = false;
        // If new local ops (e.g. rapid Retur +/- clicks) were queued while this sync was in flight,
        // flush them immediately instead of waiting for the next 8-second poll!
        if (
          syncQueueRef.current.length > 0 &&
          config.isOnline &&
          config.syncWebAppUrl.trim()
        ) {
          if (flushTimerRef.current) window.clearTimeout(flushTimerRef.current);
          flushTimerRef.current = window.setTimeout(() => {
            void runTwoWaySync();
          }, 220);
        }
      }
    },
    [
      config.syncWebAppUrl,
      config.syncToken,
      config.isOnline,
      applyAuthoritativeSnapshot,
      showToast,
    ]
  );

  const enqueueSyncOp = useCallback(
    (type: SyncOpType, summary: string, payload: Record<string, unknown>) => {
      const op = createSyncOp(type, summary, payload);
      const next = [...syncQueueRef.current, op];
      syncQueueRef.current = next;
      setSyncQueue(next);
      saveSyncQueue(next);

      if (config.syncWebAppUrl.trim() && config.isOnline) {
        if (flushTimerRef.current) window.clearTimeout(flushTimerRef.current);
        flushTimerRef.current = window.setTimeout(() => {
          void runTwoWaySync();
        }, 300);
      }
    },
    [config.syncWebAppUrl, config.isOnline, runTwoWaySync]
  );

  // Live 2-way polling every 8 seconds + instant pull when switching back to tablet
  useEffect(() => {
    if (!config.syncWebAppUrl.trim() || !config.isOnline) return;
    void runTwoWaySync();
    const timer = window.setInterval(() => {
      void runTwoWaySync();
    }, 8000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        void runTwoWaySync();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [config.syncWebAppUrl, config.isOnline, runTwoWaySync]);

  // Instant live pull when switching to Analytics, Retur, or Stock tab so dashboard stays directly updated
  useEffect(() => {
    if (!session || !config.syncWebAppUrl.trim() || !config.isOnline) return;
    if (activeTab === 'analytics' || activeTab === 'retur' || activeTab === 'stock') {
      void runTwoWaySync();
    }
  }, [activeTab, session, config.syncWebAppUrl, config.isOnline, runTwoWaySync]);

  // Forward important hardware/app/error logs to Google Sheets tab "System_Log" in batches
  useEffect(() => {
    const webAppUrl = config.syncWebAppUrl.trim();
    const token = config.syncToken;
    let quickFlushTimer: number | null = null;

    const unsubLogs = subscribeDebugLogs((entry) => {
      // Skip noisy periodic polling/raw chunk logs to keep System_Log clean & readable
      if (
        entry.message.startsWith('Pushing ') ||
        entry.message.includes('RX hex') ||
        entry.message.includes('Paired Android Bluetooth devices')
      ) {
        return;
      }
      const level =
        entry.category === 'ERR'
          ? 'ERROR'
          : entry.message.toLowerCase().includes('gagal') ||
            entry.message.toLowerCase().includes('error')
          ? 'WARN'
          : 'INFO';
      queueSheetLog(level, entry.category, entry.message, entry.data);

      // Flush errors quickly (2s) so troubleshooting info arrives right away
      if (level === 'ERROR' && webAppUrl && config.isOnline) {
        if (quickFlushTimer) window.clearTimeout(quickFlushTimer);
        quickFlushTimer = window.setTimeout(() => {
          void flushSheetLogs(webAppUrl, token);
        }, 2000);
      }
    });

    const flushInterval = window.setInterval(() => {
      if (webAppUrl && config.isOnline) {
        void flushSheetLogs(webAppUrl, token);
      }
    }, 15000);

    return () => {
      unsubLogs();
      window.clearInterval(flushInterval);
      if (quickFlushTimer) window.clearTimeout(quickFlushTimer);
    };
  }, [config.syncWebAppUrl, config.syncToken, config.isOnline]);

  const handleBootstrapSheet = async () => {
    const webAppUrl = config.syncWebAppUrl.trim();
    if (!webAppUrl) {
      showToast('Isi URL Web App Apps Script dulu di atas!', 'warning');
      return;
    }
    setSyncStatus((prev) => ({ ...prev, syncing: true }));
    try {
      const res = await bootstrapEmptySheet(webAppUrl, config.syncToken, {
        products,
        categories,
        variants,
        suppliers,
        bakuls,
      });
      if (!res.ok) {
        throw new Error(res.error || 'Gagal isi Sheet awal');
      }
      if (res.snapshot) {
        applyAuthoritativeSnapshot(res.snapshot, syncQueueRef.current);
      }
      const nowStr = new Date().toLocaleTimeString('id-ID', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
      setSyncStatus((prev) => ({
        ...prev,
        syncing: false,
        lastSyncedAt: nowStr,
        lastError: null,
        connected: true,
      }));
      showToast(
        'Spreadsheet berhasil diisi data master awal & aktif sinkron 2-arah!',
        'success'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setSyncStatus((prev) => ({
        ...prev,
        syncing: false,
        lastError: msg,
        connected: false,
      }));
      showToast(`Bootstrap gagal: ${msg}`, 'warning');
    }
  };

  const handleBindBarcodeToProduct = (sku: string, barcode: string) => {
    const clean = barcode.trim().toUpperCase();
    const targetProd = productsRef.current.find((p) => p.sku === sku);
    if (!targetProd) return;
    const updatedProduct: Product = { ...targetProd, barcode: clean };
    const nextProducts = productsRef.current.map((p) =>
      p.sku === sku ? updatedProduct : p
    );
    productsRef.current = nextProducts;
    setProducts(nextProducts);
    try {
      const map: Record<string, string> = {};
      nextProducts.forEach((p) => {
        if (p.barcode) map[p.sku] = p.barcode;
      });
      localStorage.setItem(BARCODE_BINDINGS_STORAGE_KEY, JSON.stringify(map));
    } catch {
      // ignore storage errors
    }
    enqueueSyncOp(
      'UPSERT_PRODUCT',
      `Bind barcode ${sku}`,
      updatedProduct as unknown as Record<string, unknown>
    );
    emitDebugLog('HID', `Bound physical barcode "${clean}" -> SKU ${sku}`);
  };

  // Complete a POS sale (Eceran or Bakul Lunas or Bakul Titip/Konsinyasi)
  const handleCompleteTransaction = (payload: {
    buyerType: BuyerType;
    namaBakul: string;
    paymentMethod: PaymentMethod;
    cart: CartItem[];
    billDiscount: number;
    cashReceived?: number;
    dpAmount?: number;
    adminOverride: boolean;
  }): Transaction => {
    const deviceTag = syncStatus.deviceId.replace(/^TAB-/, '').slice(0, 2);
    const noNota = `${generateNotaNumber(transactions.length)}-${deviceTag}`;
    const waktu = formatIndonesianDateTime();

    const subtotal = payload.cart.reduce((sum, c) => {
      const unit =
        payload.buyerType === 'ECERAN'
          ? c.product.hargaEceran
          : c.product.hargaBakul;
      return sum + unit * c.qty;
    }, 0);

    const itemDiscTotal =
      payload.buyerType === 'ECERAN'
        ? payload.cart.reduce((sum, c) => sum + c.itemDiscountPerUnit * c.qty, 0)
        : 0;
    const totalPotongNota =
      payload.buyerType === 'ECERAN' ? itemDiscTotal + payload.billDiscount : 0;
    const totalAkhir = Math.max(0, subtotal - totalPotongNota);

    const details: TransactionDetail[] = payload.cart.map((c) => {
      const unitBase =
        payload.buyerType === 'ECERAN'
          ? c.product.hargaEceran
          : c.product.hargaBakul;
      const unitAfterItem =
        payload.buyerType === 'ECERAN'
          ? Math.max(0, unitBase - c.itemDiscountPerUnit)
          : unitBase;
      const subtotalItem = unitAfterItem * c.qty;
      const hppItem = c.product.hargaKulak * c.qty;
      return {
        noNota,
        sku: c.product.sku,
        namaBaju: c.product.name,
        variant: c.product.variant,
        qty: c.qty,
        hargaTerjadi: unitAfterItem,
        subtotalItem,
        hppItem,
        labaItem: subtotalItem - hppItem,
      };
    });

    const totalHpp = details.reduce((s, d) => s + d.hppItem, 0);
    const labaBersih = totalAkhir - totalHpp;

    const newTrx: Transaction = {
      noNota,
      waktu,
      timestampMs: Date.now(),
      kasir: session?.name || 'Kasir',
      tipePembeli: payload.buyerType,
      namaBakul: payload.namaBakul,
      metodeBayar: payload.paymentMethod,
      subtotal,
      potongNota: totalPotongNota,
      totalAkhir,
      totalHpp,
      labaBersih,
      cashReceived: payload.cashReceived,
      changeAmount:
        payload.paymentMethod === 'CASH' && payload.cashReceived !== undefined
          ? Math.max(0, payload.cashReceived - totalAkhir)
          : undefined,
      adminOverride: payload.adminOverride,
      isSynced: config.isOnline,
      details,
    };

    // 1. Deduct stock from Master_Produk
    setProducts((prev) =>
      prev.map((p) => {
        const sold = payload.cart.find((c) => c.product.sku === p.sku);
        if (!sold) return p;
        return {
          ...p,
          stock: Math.max(0, p.stock - sold.qty),
          daysSinceLastSale: 0,
        };
      })
    );

    // 2. Append Transaction
    setTransactions((prev) => [newTrx, ...prev]);

    // 3. If TITIP_BAKUL, create active Consignment Note
    let createdConsignment: ConsignmentNote | undefined;
    if (payload.paymentMethod === 'TITIP_BAKUL') {
      const idTitipan = `KNS-${new Date()
        .toISOString()
        .slice(2, 10)
        .replace(/-/g, '')}-${String(consignments.length + 1).padStart(
        2,
        '0'
      )}-${deviceTag}`;
      const newNote: ConsignmentNote = {
        idTitipan,
        noNotaAsal: noNota,
        tanggalAmbil: waktu,
        namaBakul: payload.namaBakul,
        dpAmount: payload.dpAmount || 0,
        status: 'AKTIF',
        items: payload.cart.map((c) => ({
          sku: c.product.sku,
          namaBaju: c.product.name,
          variant: c.product.variant,
          qtyAmbil: c.qty,
          qtyRetur: 0,
          hargaBakul: c.product.hargaBakul,
          hargaKulak: c.product.hargaKulak,
        })),
      };
      createdConsignment = newNote;
      setConsignments((prev) => [newNote, ...prev]);
      showToast(
        `Titipan ${idTitipan} tercatat di Konsinyasi Bakul & stok dikurangi!`,
        'success'
      );
    } else {
      showToast(
        config.syncWebAppUrl.trim() && config.isOnline
          ? `Transaksi ${noNota} lunas & dikirim ke Google Sheets!`
          : `Transaksi ${noNota} tersimpan lokal (antre sync)`,
        config.isOnline ? 'success' : 'info'
      );
    }

    // 4. Queue atomic SALE op (server subtracts -qty under LockService)
    enqueueSyncOp('SALE', `Nota ${noNota} (${payload.buyerType})`, {
      transaction: newTrx,
      consignment: createdConsignment,
    });

    return newTrx;
  };

  // Retur Bakul: compute delta synchronously via ref so React 19 batching NEVER drops sync ops!
  const handleReturItem = (idTitipan: string, sku: string, delta: number) => {
    const targetId = idTitipan.trim().toUpperCase();
    const targetSku = sku.trim().toUpperCase();
    const prevNote = consignmentsRef.current.find(
      (n) => n.idTitipan.trim().toUpperCase() === targetId
    );
    if (!prevNote || prevNote.status !== 'AKTIF') return;

    const targetItem = prevNote.items.find(
      (i) => i.sku.trim().toUpperCase() === targetSku
    );
    if (!targetItem) return;

    const nextRetur = Math.min(
      targetItem.qtyAmbil,
      Math.max(0, targetItem.qtyRetur + delta)
    );
    const actualDelta = nextRetur - targetItem.qtyRetur;
    if (actualDelta === 0) return;

    const preDeltaNoteSnapshot: ConsignmentNote = {
      ...prevNote,
      items: prevNote.items.map((i) => ({ ...i })),
    };

    const nextConsignments = consignmentsRef.current.map((note) => {
      if (note.idTitipan.trim().toUpperCase() !== targetId) return note;
      return {
        ...note,
        items: note.items.map((item) =>
          item.sku.trim().toUpperCase() === targetSku
            ? { ...item, qtyRetur: nextRetur }
            : item
        ),
      };
    });
    consignmentsRef.current = nextConsignments;
    setConsignments(nextConsignments);

    const nextProducts = productsRef.current.map((p) =>
      p.sku.trim().toUpperCase() === targetSku
        ? { ...p, stock: Math.max(0, p.stock + actualDelta) }
        : p
    );
    productsRef.current = nextProducts;
    setProducts(nextProducts);

    enqueueSyncOp(
      'RETUR_ITEM',
      `Retur ${targetSku} (${actualDelta > 0 ? '+' : ''}${actualDelta})`,
      {
        idTitipan: prevNote.idTitipan,
        sku: targetItem.sku,
        delta: actualDelta,
        noteSnapshot: preDeltaNoteSnapshot,
      }
    );
  };

  const handleSettleConsignment = (
    idTitipan: string,
    method: 'CASH' | 'QRIS'
  ): ConsignmentNote | undefined => {
    const settledAt = formatIndonesianDateTime();
    const targetId = idTitipan.trim().toUpperCase();
    const existing = consignmentsRef.current.find(
      (n) => n.idTitipan.trim().toUpperCase() === targetId
    );
    if (!existing) return undefined;
    const updated: ConsignmentNote = {
      ...existing,
      status: 'LUNAS',
      settledMethod: method,
      settledAt,
    };
    const nextConsignments = consignmentsRef.current.map((note) =>
      note.idTitipan.trim().toUpperCase() === targetId ? updated : note
    );
    consignmentsRef.current = nextConsignments;
    setConsignments(nextConsignments);
    enqueueSyncOp('SETTLE_CONSIGNMENT', `Pelunasan ${existing.idTitipan} (${method})`, {
      idTitipan: existing.idTitipan,
      method,
      settledAt,
    });
    showToast(`Konsinyasi ${existing.idTitipan} berhasil DILUNASI via ${method}!`, 'success');
    return updated;
  };

  const handleSubmitStockOpname = (payload: {
    items: Array<{ sku: string; stokFisik: number; catatan: string }>;
  }) => {
    if (payload.items.length === 0) return;
    const deviceTag = syncStatus.deviceId.replace(/^TAB-/, '').slice(0, 2);
    const dateStamp = new Date().toISOString().slice(2, 10).replace(/-/g, '');
    const tanggal = formatIndonesianDateTime();
    const petugas = session?.name || 'Admin';
    const baseSeq = stockOpnameLogsRef.current.length;

    const entries: StockOpnameLog[] = [];
    const deltaMap = new Map<string, number>();

    payload.items.forEach((item, idx) => {
      const prod = productsRef.current.find(
        (p) => p.sku.trim().toUpperCase() === item.sku.trim().toUpperCase()
      );
      if (!prod) return;
      const stokSistem = prod.stock;
      const stokFisik = Math.max(0, Number(item.stokFisik) || 0);
      const selisih = stokFisik - stokSistem;
      const nilaiSelisih = selisih * prod.hargaKulak;
      const rand = Math.random().toString(36).slice(2, 5).toUpperCase();
      entries.push({
        idOpname: `OPN-${dateStamp}-${String(baseSeq + idx + 1).padStart(
          2,
          '0'
        )}-${deviceTag}${rand}`,
        tanggal,
        petugas,
        sku: prod.sku,
        namaBaju: prod.name,
        variant: prod.variant,
        stokSistem,
        stokFisik,
        selisih,
        nilaiSelisih,
        catatan: item.catatan || 'Stok opname',
      });
      if (selisih !== 0) {
        deltaMap.set(prod.sku.trim().toUpperCase(), selisih);
      }
    });

    if (entries.length === 0) return;

    const nextProducts = productsRef.current.map((p) => {
      const d = deltaMap.get(p.sku.trim().toUpperCase());
      if (d === undefined) return p;
      return { ...p, stock: Math.max(0, p.stock + d) };
    });
    productsRef.current = nextProducts;
    setProducts(nextProducts);

    const nextLogs = [...entries, ...stockOpnameLogsRef.current];
    stockOpnameLogsRef.current = nextLogs;
    setStockOpnameLogs(nextLogs);

    enqueueSyncOp('STOCK_OPNAME', `Stok Opname ${entries.length} SKU`, {
      entries,
    });
    const adjustedCount = entries.filter((e) => e.selisih !== 0).length;
    queueSheetLog(
      'INFO',
      'OPNAME',
      `Stok Opname disimpan (${entries.length} SKU diperiksa, ${adjustedCount} SKU disesuaikan)`
    );
    showToast(
      `Stok Opname tersimpan (${entries.length} SKU diperiksa, ${adjustedCount} disesuaikan) & disinkronkan!`,
      'success'
    );
  };

  const handleRecordSupplierKulak = (payload: {
    sku: string;
    supplier: string;
    qtyMasuk: number;
    hargaKulak: number;
  }) => {
    const prod = products.find((p) => p.sku === payload.sku);
    if (!prod) return;

    const deviceTag = syncStatus.deviceId.replace(/^TAB-/, '').slice(0, 2);
    const newLog: SupplierPurchaseLog = {
      idKulak: `KLK-${new Date()
        .toISOString()
        .slice(2, 10)
        .replace(/-/g, '')}-${String(supplierLogs.length + 1).padStart(
        2,
        '0'
      )}-${deviceTag}`,
      tanggal: formatIndonesianDateTime(),
      supplier: payload.supplier,
      sku: payload.sku,
      namaBaju: prod.name,
      qtyMasuk: payload.qtyMasuk,
      hargaKulak: payload.hargaKulak,
      totalModal: payload.qtyMasuk * payload.hargaKulak,
    };

    setSupplierLogs((prev) => [newLog, ...prev]);
    setProducts((prev) =>
      prev.map((p) =>
        p.sku === payload.sku
          ? {
              ...p,
              stock: p.stock + payload.qtyMasuk,
              hargaKulak: payload.hargaKulak,
            }
          : p
      )
    );
    enqueueSyncOp(
      'KULAK',
      `Kulak +${payload.qtyMasuk} ${payload.sku}`,
      newLog as unknown as Record<string, unknown>
    );
    showToast(
      `Kulak +${payload.qtyMasuk} pcs ${prod.name} masuk → Stok bertambah!`,
      'success'
    );
  };

  const handleAddProduct = (product: Product) => {
    setProducts((prev) => {
      const next = [product, ...prev];
      productsRef.current = next;
      return next;
    });
    const cleanCat = product.category.trim();
    if (cleanCat) {
      setCategories((prev) =>
        prev.some((c) => c.toLowerCase() === cleanCat.toLowerCase())
          ? prev
          : [...prev, cleanCat]
      );
    }
    enqueueSyncOp(
      'UPSERT_PRODUCT',
      `Produk baru ${product.sku}`,
      product as unknown as Record<string, unknown>
    );
    showToast(`Produk ${product.sku} — ${product.name} ditambahkan!`, 'success');
  };

  const handleUpdateProduct = (product: Product) => {
    setProducts((prev) => {
      const next = prev.map((p) =>
        p.sku === product.sku
          ? {
              ...p,
              name: product.name,
              category: product.category,
              variant: product.variant,
              hargaKulak: product.hargaKulak,
              hargaBakul: product.hargaBakul,
              hargaEceran: product.hargaEceran,
              swatchColor: product.swatchColor,
              barcode: product.barcode !== undefined ? product.barcode : p.barcode,
            }
          : p
      );
      productsRef.current = next;
      return next;
    });
    const cleanCat = product.category.trim();
    if (cleanCat) {
      setCategories((prev) =>
        prev.some((c) => c.toLowerCase() === cleanCat.toLowerCase())
          ? prev
          : [...prev, cleanCat]
      );
    }
    enqueueSyncOp(
      'UPSERT_PRODUCT',
      `Edit produk ${product.sku}`,
      product as unknown as Record<string, unknown>
    );
    showToast(`Perubahan ${product.sku} disimpan & disinkronkan!`, 'success');
  };

  const handleDeleteProduct = (sku: string) => {
    const cleanSku = sku.trim().toUpperCase();
    const target = productsRef.current.find((p) => p.sku.toUpperCase() === cleanSku);
    if (!target) return;
    const nextProducts = productsRef.current.filter(
      (p) => p.sku.toUpperCase() !== cleanSku
    );
    productsRef.current = nextProducts;
    setProducts(nextProducts);
    try {
      const map: Record<string, string> = {};
      nextProducts.forEach((p) => {
        if (p.barcode) map[p.sku] = p.barcode;
      });
      localStorage.setItem(BARCODE_BINDINGS_STORAGE_KEY, JSON.stringify(map));
    } catch {
      // ignore
    }
    enqueueSyncOp('DELETE_PRODUCT', `Hapus produk ${target.sku}`, {
      sku: target.sku,
    });
    showToast(`Produk ${target.sku} — ${target.name} dihapus!`, 'info');
  };

  const handleBulkDeleteProducts = (skus: string[]) => {
    const skuSet = new Set(skus.map((s) => s.trim().toUpperCase()));
    if (skuSet.size === 0) return;
    const targets = productsRef.current.filter((p) =>
      skuSet.has(p.sku.toUpperCase())
    );
    if (targets.length === 0) return;
    const nextProducts = productsRef.current.filter(
      (p) => !skuSet.has(p.sku.toUpperCase())
    );
    productsRef.current = nextProducts;
    setProducts(nextProducts);
    for (const t of targets) {
      enqueueSyncOp('DELETE_PRODUCT', `Hapus produk ${t.sku}`, { sku: t.sku });
    }
    showToast(`${targets.length} produk berhasil dihapus!`, 'info');
  };

  const handleBulkSetCategory = (skus: string[], category: string) => {
    const cleanCat = category.trim();
    const skuSet = new Set(skus.map((s) => s.trim().toUpperCase()));
    if (!cleanCat || skuSet.size === 0) return;

    const nextProducts = productsRef.current.map((p) =>
      skuSet.has(p.sku.toUpperCase()) ? { ...p, category: cleanCat } : p
    );
    productsRef.current = nextProducts;
    setProducts(nextProducts);
    setCategories((prev) =>
      prev.some((c) => c.toLowerCase() === cleanCat.toLowerCase())
        ? prev
        : [...prev, cleanCat]
    );
    enqueueSyncOp(
      'BULK_SET_CATEGORY',
      `Pindah ${skuSet.size} produk ke kategori ${cleanCat}`,
      { skus: Array.from(skuSet), category: cleanCat }
    );
    showToast(
      `${skuSet.size} produk dipindahkan ke kategori "${cleanCat}"!`,
      'success'
    );
  };

  const handleAddCategory = (name: string) => {
    const clean = name.trim();
    if (!clean) return;
    if (categories.some((c) => c.toLowerCase() === clean.toLowerCase())) {
      showToast(`Kategori "${clean}" sudah ada!`, 'warning');
      return;
    }
    setCategories((prev) =>
      prev.some((c) => c.toLowerCase() === clean.toLowerCase())
        ? prev
        : [...prev, clean]
    );
    enqueueSyncOp('ADD_CATEGORY', `Kategori ${clean}`, { name: clean });
    showToast(`Kategori "${clean}" ditambahkan!`, 'success');
  };

  const handleRenameCategory = (oldName: string, newName: string) => {
    const cleanOld = oldName.trim();
    const cleanNew = newName.trim();
    if (!cleanOld || !cleanNew || cleanOld === cleanNew) return;
    const isDuplicate = categories.some(
      (c) =>
        c.toLowerCase() === cleanNew.toLowerCase() &&
        c.toLowerCase() !== cleanOld.toLowerCase()
    );
    if (isDuplicate) {
      showToast(`Kategori "${cleanNew}" sudah ada!`, 'warning');
      return;
    }
    setCategories((prev) =>
      prev.map((c) => (c.toLowerCase() === cleanOld.toLowerCase() ? cleanNew : c))
    );
    const affectedCount = productsRef.current.filter(
      (p) => p.category.toLowerCase() === cleanOld.toLowerCase()
    ).length;
    if (affectedCount > 0) {
      const nextProducts = productsRef.current.map((p) =>
        p.category.toLowerCase() === cleanOld.toLowerCase()
          ? { ...p, category: cleanNew }
          : p
      );
      productsRef.current = nextProducts;
      setProducts(nextProducts);
    }
    enqueueSyncOp('RENAME_CATEGORY', `Ubah kategori ${cleanOld} → ${cleanNew}`, {
      oldName: cleanOld,
      newName: cleanNew,
    });
    showToast(
      affectedCount > 0
        ? `Kategori "${cleanOld}" diubah ke "${cleanNew}" (${affectedCount} produk ikut diperbarui)!`
        : `Kategori "${cleanOld}" diubah ke "${cleanNew}"!`,
      'success'
    );
  };

  const handleDeleteCategory = (name: string, replacementCategory?: string) => {
    const clean = name.trim();
    const cleanReplacement = replacementCategory?.trim() || '';
    if (!clean) return;
    setCategories((prev) => {
      const filtered = prev.filter((c) => c.toLowerCase() !== clean.toLowerCase());
      if (
        cleanReplacement &&
        !filtered.some((c) => c.toLowerCase() === cleanReplacement.toLowerCase())
      ) {
        filtered.push(cleanReplacement);
      }
      return filtered;
    });
    let movedCount = 0;
    if (cleanReplacement) {
      const nextProducts = productsRef.current.map((p) => {
        if (p.category.toLowerCase() === clean.toLowerCase()) {
          movedCount++;
          return { ...p, category: cleanReplacement };
        }
        return p;
      });
      if (movedCount > 0) {
        productsRef.current = nextProducts;
        setProducts(nextProducts);
      }
    }
    enqueueSyncOp('DELETE_CATEGORY', `Hapus kategori ${clean}`, {
      name: clean,
      replacementCategory: cleanReplacement || undefined,
    });
    showToast(
      movedCount > 0
        ? `Kategori "${clean}" dihapus & ${movedCount} produk dipindah ke "${cleanReplacement}"!`
        : `Kategori "${clean}" dihapus!`,
      'info'
    );
  };

  const handleReorderCategories = (nextOrder: string[]) => {
    if (nextOrder.length === 0) return;
    setCategories(nextOrder);
    enqueueSyncOp('REORDER_CATEGORIES', `Urutkan ${nextOrder.length} kategori`, {
      categories: nextOrder,
    });
  };

  const handleAddVariant = (name: string) => {
    const clean = name.trim();
    if (!clean) return;
    if (variants.some((v) => v.toLowerCase() === clean.toLowerCase())) {
      showToast(`Varian "${clean}" sudah ada!`, 'warning');
      return;
    }
    setVariants((prev) => [...prev, clean]);
    enqueueSyncOp('ADD_VARIANT', `Varian ${clean}`, { name: clean });
    showToast(`Varian "${clean}" ditambahkan ke Master Data!`, 'success');
  };

  const handleRenameVariant = (oldName: string, newName: string) => {
    const cleanOld = oldName.trim();
    const cleanNew = newName.trim();
    if (!cleanOld || !cleanNew || cleanOld === cleanNew) return;
    const isDuplicate = variants.some(
      (v) =>
        v.toLowerCase() === cleanNew.toLowerCase() &&
        v.toLowerCase() !== cleanOld.toLowerCase()
    );
    if (isDuplicate) {
      showToast(`Varian "${cleanNew}" sudah ada!`, 'warning');
      return;
    }
    setVariants((prev) =>
      prev.map((v) => (v.toLowerCase() === cleanOld.toLowerCase() ? cleanNew : v))
    );
    const affectedCount = productsRef.current.filter(
      (p) => p.variant.toLowerCase() === cleanOld.toLowerCase()
    ).length;
    if (affectedCount > 0) {
      const nextProducts = productsRef.current.map((p) =>
        p.variant.toLowerCase() === cleanOld.toLowerCase()
          ? { ...p, variant: cleanNew }
          : p
      );
      productsRef.current = nextProducts;
      setProducts(nextProducts);
    }
    enqueueSyncOp('RENAME_VARIANT', `Ubah varian ${cleanOld} → ${cleanNew}`, {
      oldName: cleanOld,
      newName: cleanNew,
    });
    showToast(
      affectedCount > 0
        ? `Varian diubah ke "${cleanNew}" (${affectedCount} produk diperbarui)!`
        : `Varian diubah ke "${cleanNew}"!`,
      'success'
    );
  };

  const handleDeleteVariant = (name: string) => {
    const clean = name.trim();
    if (!clean) return;
    setVariants((prev) => prev.filter((v) => v.toLowerCase() !== clean.toLowerCase()));
    enqueueSyncOp('DELETE_VARIANT', `Hapus varian ${clean}`, { name: clean });
    showToast(`Varian "${clean}" dihapus dari Master Data!`, 'info');
  };

  const handleAddSupplier = (name: string) => {
    const clean = name.trim();
    if (!clean) return;
    if (suppliers.some((s) => s.toLowerCase() === clean.toLowerCase())) {
      showToast(`Supplier "${clean}" sudah ada!`, 'warning');
      return;
    }
    setSuppliers((prev) => [...prev, clean]);
    enqueueSyncOp('ADD_SUPPLIER', `Supplier ${clean}`, { name: clean });
    showToast(`Supplier "${clean}" ditambahkan ke Master Data!`, 'success');
  };

  const handleRenameSupplier = (oldName: string, newName: string) => {
    const cleanOld = oldName.trim();
    const cleanNew = newName.trim();
    if (!cleanOld || !cleanNew || cleanOld === cleanNew) return;
    const isDuplicate = suppliers.some(
      (s) =>
        s.toLowerCase() === cleanNew.toLowerCase() &&
        s.toLowerCase() !== cleanOld.toLowerCase()
    );
    if (isDuplicate) {
      showToast(`Supplier "${cleanNew}" sudah ada!`, 'warning');
      return;
    }
    setSuppliers((prev) =>
      prev.map((s) => (s.toLowerCase() === cleanOld.toLowerCase() ? cleanNew : s))
    );
    enqueueSyncOp('RENAME_SUPPLIER', `Ubah supplier ${cleanOld} → ${cleanNew}`, {
      oldName: cleanOld,
      newName: cleanNew,
    });
    showToast(`Supplier diubah ke "${cleanNew}"!`, 'success');
  };

  const handleDeleteSupplier = (name: string) => {
    const clean = name.trim();
    if (!clean) return;
    setSuppliers((prev) => prev.filter((s) => s.toLowerCase() !== clean.toLowerCase()));
    enqueueSyncOp('DELETE_SUPPLIER', `Hapus supplier ${clean}`, { name: clean });
    showToast(`Supplier "${clean}" dihapus dari Master Data!`, 'info');
  };

  const handleAddBakul = (name: string) => {
    const clean = name.trim();
    if (!clean) return;
    if (bakuls.some((b) => b.toLowerCase() === clean.toLowerCase())) {
      showToast(`Bakul "${clean}" sudah ada!`, 'warning');
      return;
    }
    setBakuls((prev) => [...prev, clean]);
    enqueueSyncOp('ADD_BAKUL', `Bakul ${clean}`, { name: clean });
    showToast(`Bakul "${clean}" ditambahkan ke Master Data!`, 'success');
  };

  const handleRenameBakul = (oldName: string, newName: string) => {
    const cleanOld = oldName.trim();
    const cleanNew = newName.trim();
    if (!cleanOld || !cleanNew || cleanOld === cleanNew) return;
    const isDuplicate = bakuls.some(
      (b) =>
        b.toLowerCase() === cleanNew.toLowerCase() &&
        b.toLowerCase() !== cleanOld.toLowerCase()
    );
    if (isDuplicate) {
      showToast(`Bakul "${cleanNew}" sudah ada!`, 'warning');
      return;
    }
    setBakuls((prev) =>
      prev.map((b) => (b.toLowerCase() === cleanOld.toLowerCase() ? cleanNew : b))
    );
    enqueueSyncOp('RENAME_BAKUL', `Ubah bakul ${cleanOld} → ${cleanNew}`, {
      oldName: cleanOld,
      newName: cleanNew,
    });
    showToast(`Bakul diubah ke "${cleanNew}"!`, 'success');
  };

  const handleDeleteBakul = (name: string) => {
    const clean = name.trim();
    if (!clean) return;
    setBakuls((prev) => prev.filter((b) => b.toLowerCase() !== clean.toLowerCase()));
    enqueueSyncOp('DELETE_BAKUL', `Hapus bakul ${clean}`, { name: clean });
    showToast(`Bakul "${clean}" dihapus dari Master Data!`, 'info');
  };

  const handleUpdateStoreProfile = (payload: {
    storeName: string;
    storeAddress: string;
    labelBrand: string;
  }) => {
    const storeName = payload.storeName.trim() || config.storeName;
    const storeAddress = payload.storeAddress.trim();
    const labelBrand = payload.labelBrand.trim();

    setConfig((prev) => ({
      ...prev,
      storeName,
      storeAddress,
      labelBrand,
    }));
    enqueueSyncOp('UPDATE_STORE_PROFILE', `Update profil toko (${storeName})`, {
      storeName,
      storeAddress,
      labelBrand,
    });
    queueSheetLog('INFO', 'CONFIG', `Profil toko diubah: ${storeName} | Brand: ${labelBrand || '(kosong)'}`);
    showToast('Profil toko & brand label barcode berhasil disimpan & disinkronkan!', 'success');
  };

  const handleChangePins = (payload: {
    targetRole: 'admin' | 'kasir';
    newPin: string;
  }) => {
    const clean = payload.newPin.trim();
    if (!/^\d{4}$/.test(clean)) return;
    setConfig((prev) => ({
      ...prev,
      adminPin: payload.targetRole === 'admin' ? clean : prev.adminPin,
      kasirPin: payload.targetRole === 'kasir' ? clean : prev.kasirPin,
    }));
    enqueueSyncOp(
      'UPDATE_PINS',
      `Ubah PIN ${payload.targetRole === 'admin' ? 'Admin' : 'Kasir'}`,
      payload.targetRole === 'admin' ? { adminPin: clean } : { kasirPin: clean }
    );
    queueSheetLog(
      'INFO',
      'AUTH',
      `PIN ${payload.targetRole === 'admin' ? 'Admin' : 'Kasir'} diperbarui oleh ${session?.name || 'User'}`
    );
    showToast(
      `PIN ${payload.targetRole === 'admin' ? 'Admin' : 'Kasir'} berhasil diperbarui & disinkronkan!`,
      'success'
    );
  };

    const handleSyncNow = () => {
    if (!config.syncWebAppUrl.trim()) {
      setActiveTab('settings');
      showToast('Paste URL Web App Apps Script di tab Perangkat untuk aktifkan Sync 2-Arah', 'info');
      return;
    }
    void runTwoWaySync({ manual: true });
  };

  const handleCheckUpdate = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (checkingUpdate) return;
      setCheckingUpdate(true);
      try {
        const res = await checkGitHubRelease();
        if (!res.ok) {
          if (!opts?.silent) {
            showToast(`Gagal cek update: ${res.error}`, 'warning');
          }
          return;
        }
        if (res.release) {
          setReleaseInfo(res.release);
          if (res.release.hasUpdate) {
            setUpdateModalOpen(true);
            showToast(
              `Update OKIPOS v${res.release.latestVersion} tersedia di GitHub!`,
              'info'
            );
          } else if (!opts?.silent) {
            showToast(
              `OKIPOS v${res.release.currentVersion} sudah versi terbaru!`,
              'success'
            );
          }
        }
      } finally {
        setCheckingUpdate(false);
      }
    },
    [checkingUpdate, showToast]
  );

  // Listen for native Android APK download progress events + auto-check GitHub releases on startup & every 30 min
  useEffect(() => {
    window.__onAppUpdateEvent = (ev) => {
      setUpdateProgress(ev);
      if (ev.status === 'error') {
        showToast(ev.message, 'warning');
      } else if (ev.status === 'need_permission') {
        showToast('Izinkan pasang aplikasi dari OKIPOS, lalu tekan Pasang Sekarang', 'info');
      }
    };
    const startupTimer = window.setTimeout(() => {
      void handleCheckUpdate({ silent: true });
    }, 2500);
    const interval = window.setInterval(() => {
      void handleCheckUpdate({ silent: true });
    }, 30 * 60 * 1000);
    return () => {
      window.clearTimeout(startupTimer);
      window.clearInterval(interval);
      delete window.__onAppUpdateEvent;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openReceiptForTrx = (trx: Transaction) => {
    const text = buildThermalReceipt58mm(
      trx,
      config.storeName,
      config.storeAddress
    );
    setReceiptPreview({
      title: `Struk Thermal 58mm — ${trx.noNota}`,
      text,
    });
  };

  const activeConsignmentCount = consignments.filter(
    (c) => c.status === 'AKTIF'
  ).length;
  const pendingOpsCount = syncQueue.length;

  const navItems: {
    id: NavTab;
    label: string;
    icon: React.FC<{ className?: string }>;
    badge?: number;
  }[] = [
    { id: 'pos', label: 'Kasir POS', icon: ShoppingCart },
    {
      id: 'retur',
      label: 'Retur Bakul',
      icon: RotateCcw,
      badge: activeConsignmentCount,
    },
    { id: 'stock', label: 'Master Stok', icon: Package },
    { id: 'labels', label: 'Label 30×20', icon: Tag },
    { id: 'analytics', label: 'Analitik', icon: BarChart3 },
    { id: 'settings', label: 'Perangkat', icon: Settings },
  ];

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col bg-[#F7F5F2]">
      {/* Main Tablet Viewport Container */}
      <div className="flex flex-col overflow-hidden bg-[#F7F5F2] w-full h-full">
        {!session ? (
          <div className="flex-1 overflow-hidden relative">
            <div className="absolute top-4 right-4 z-30 flex items-center gap-2">
              <button
                onClick={() => setDebugOpen(true)}
                className="px-3 py-1.5 rounded-xl bg-amber-100 hover:bg-amber-200 border border-amber-300 text-xs font-extrabold text-amber-950 shadow-sm flex items-center gap-1.5 cursor-pointer"
              >
                <Bug className="w-3.5 h-3.5" /> Debug BLE &amp; Scanner
              </button>
            </div>
            <PinLoginScreen
              config={config}
              onLogin={(s) => {
                setSession(s);
                queueSheetLog('INFO', 'AUTH', `Login sebagai ${s.name}`);
              }}
            />
          </div>
        ) : (
          <div className="flex-1 flex overflow-hidden">
            {/* LEFT TABLET NAVIGATION RAIL */}
            <aside className="w-[92px] bg-slate-950 text-slate-300 flex flex-col items-center py-4 justify-between shrink-0 border-r border-slate-800">
              <div className="flex flex-col items-center w-full gap-4">
                {/* Store Monogram */}
                <div
                  className="w-12 h-12 rounded-2xl bg-gradient-to-br from-rose-600 to-rose-800 text-white flex items-center justify-center shadow-lg shadow-rose-900/40"
                  title={config.storeName}
                >
                  <ShoppingBag className="w-6 h-6" />
                </div>

                {/* Nav Buttons */}
                <nav className="flex flex-col gap-1.5 w-full px-2">
                  {navItems.map((item) => {
                    const Icon = item.icon;
                    const active = activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        onClick={() => setActiveTab(item.id)}
                        className={`relative flex flex-col items-center justify-center py-2.5 px-1 rounded-2xl text-[10px] font-bold transition cursor-pointer ${
                          active
                            ? 'bg-rose-700 text-white shadow-md shadow-rose-900/50'
                            : 'text-slate-400 hover:bg-slate-800/80 hover:text-white'
                        }`}
                      >
                        <Icon className="w-5 h-5 mb-1" />
                        <span className="leading-tight text-center">
                          {item.label}
                        </span>
                        {item.badge !== undefined && item.badge > 0 && (
                          <span className="absolute top-1.5 right-1.5 min-w-4 h-4 px-1 rounded-full bg-amber-400 text-slate-950 text-[9px] font-black flex items-center justify-center">
                            {item.badge}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </nav>
              </div>

              {/* Bottom Logout / Switch Account */}
              <div className="w-full px-2 space-y-2">
                <button
                  onClick={() => {
                    setSession(null);
                    setActiveTab('pos');
                  }}
                  className="w-full flex flex-col items-center justify-center py-2.5 rounded-2xl bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-rose-300 text-[10px] font-bold transition cursor-pointer"
                  title="Ganti Akun / Kunci Layar"
                >
                  <LogOut className="w-4 h-4 mb-1" />
                  Ganti PIN
                </button>
              </div>
            </aside>

            {/* MAIN CONTENT AREA */}
            <div className="flex-1 flex flex-col overflow-hidden">
              {/* Top Hardware & Session Status Bar */}
              <header className="h-13 bg-white border-b border-slate-200 px-5 flex items-center justify-between shrink-0">
                <div className="flex items-center gap-3">
                  <span className="font-extrabold text-sm text-slate-900 tracking-tight">
                    {config.storeName}
                  </span>
                  <span className="text-slate-300">|</span>
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold ${
                      session.role === 'admin'
                        ? 'bg-amber-100 text-amber-900'
                        : 'bg-rose-50 text-rose-800'
                    }`}
                  >
                    {session.role === 'admin' ? (
                      <ShieldCheck className="w-3.5 h-3.5" />
                    ) : (
                      <UserCheck className="w-3.5 h-3.5" />
                    )}
                    {session.name}
                  </span>
                </div>

                {/* Right Status Pills */}
                <div className="flex items-center gap-2 text-[11px]">
                  {releaseInfo?.hasUpdate && (
                    <button
                      onClick={() => setUpdateModalOpen(true)}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-extrabold transition cursor-pointer shadow-sm animate-pulse"
                      title={`Update tersedia: OKIPOS v${releaseInfo.latestVersion}`}
                    >
                      <Download className="w-3.5 h-3.5" />
                      Update v{releaseInfo.latestVersion}
                    </button>
                  )}
                  {/* Triple Bluetooth Live Status */}
                  <button
                    onClick={() =>
                      bleState.connected ? setActiveTab('settings') : handleConnectBle()
                    }
                    className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200/80 text-slate-700 font-semibold transition cursor-pointer"
                    title="Status Bluetooth Live — Klik untuk Hubungkan Printer BLE 57mm"
                  >
                    <Bluetooth className="w-3.5 h-3.5 text-sky-600" />
                    <span className="flex items-center gap-1">
                      <span
                        className={`w-2 h-2 rounded-full ${
                          config.devices.scanner.connected
                            ? 'bg-emerald-500'
                            : 'bg-red-500'
                        }`}
                      />
                      HID
                    </span>
                    <span className="flex items-center gap-1">
                      <span
                        className={`w-2 h-2 rounded-full ${
                          bleState.connected ? 'bg-emerald-500' : 'bg-red-500'
                        }`}
                      />
                      {bleState.connected
                        ? bleState.deviceName.slice(0, 12)
                        : bleState.transport === 'ANDROID_SPP'
                        ? '57mm SPP'
                        : '57mm BLE'}
                    </span>
                  </button>

                  {/* Hardware Debug Drawer Trigger */}
                  <button
                    onClick={() => setDebugOpen(true)}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-950 font-extrabold transition cursor-pointer"
                    title="Panel Live Debug Printer BLE & Barcode Scanner HID"
                  >
                    <Bug className="w-3.5 h-3.5" />
                    Debug HW
                  </button>

                  {/* Sheets Sync Pill */}
                  <button
                    onClick={handleSyncNow}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-bold transition cursor-pointer ${
                      !config.isOnline
                        ? 'bg-amber-100 text-amber-900'
                        : !config.syncWebAppUrl.trim()
                        ? 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        : syncStatus.lastError
                        ? 'bg-red-50 text-red-700'
                        : pendingOpsCount > 0 || syncStatus.syncing
                        ? 'bg-sky-100 text-sky-800'
                        : 'bg-emerald-50 text-emerald-700'
                    }`}
                    title={
                      syncStatus.lastError
                        ? `Error Sync: ${syncStatus.lastError}`
                        : `Device ${syncStatus.deviceId} — Klik untuk Sync 2-Arah sekarang`
                    }
                  >
                    {config.isOnline ? (
                      <Cloud className="w-3.5 h-3.5" />
                    ) : (
                      <CloudOff className="w-3.5 h-3.5" />
                    )}
                    {!config.isOnline
                      ? `Offline (${pendingOpsCount} antre)`
                      : !config.syncWebAppUrl.trim()
                      ? 'Hubungkan Sheets'
                      : syncStatus.syncing
                      ? 'Syncing...'
                      : pendingOpsCount > 0
                      ? `Sync ${pendingOpsCount} Antre`
                      : syncStatus.lastSyncedAt
                      ? `Sheets ✓ ${syncStatus.lastSyncedAt}`
                      : 'Sheets 2-Arah'}
                  </button>
                </div>
              </header>

              {/* Active Screen */}
              <main className="flex-1 overflow-hidden">
                {activeTab === 'pos' && (
                  <PosTabletScreen
                    session={session}
                    config={config}
                    products={products}
                    categories={categories}
                    bakuls={bakuls}
                    transactions={transactions}
                    onAddBakul={handleAddBakul}
                    onCompleteTransaction={handleCompleteTransaction}
                    onShowReceipt={openReceiptForTrx}
                    onToast={showToast}
                    onBarcodeScanned={setLastScannedCode}
                    externalScanEvent={externalScanEvent}
                    hidPaused={debugOpen}
                  />
                )}
                {activeTab === 'retur' && (
                  <BakulReturScreen
                    session={session}
                    config={config}
                    products={products}
                    consignments={consignments}
                    onReturItem={handleReturItem}
                    onSettleConsignment={handleSettleConsignment}
                    onShowCustomReceipt={(title, text) =>
                      setReceiptPreview({ title, text })
                    }
                    onToast={showToast}
                    onBarcodeScanned={setLastScannedCode}
                  />
                )}
                {activeTab === 'stock' && (
                  <StockMasterScreen
                    session={session}
                    config={config}
                    products={products}
                    categories={categories}
                    variants={variants}
                    suppliers={suppliers}
                    bakuls={bakuls}
                    transactions={transactions}
                    consignments={consignments}
                    supplierLogs={supplierLogs}
                    stockOpnameLogs={stockOpnameLogs}
                    onRecordSupplierKulak={handleRecordSupplierKulak}
                    onSubmitStockOpname={handleSubmitStockOpname}
                    onAddProduct={handleAddProduct}
                    onUpdateProduct={handleUpdateProduct}
                    onDeleteProduct={handleDeleteProduct}
                    onBulkDeleteProducts={handleBulkDeleteProducts}
                    onBulkSetCategory={handleBulkSetCategory}
                    onAddCategory={handleAddCategory}
                    onRenameCategory={handleRenameCategory}
                    onDeleteCategory={handleDeleteCategory}
                    onReorderCategories={handleReorderCategories}
                    onAddVariant={handleAddVariant}
                    onRenameVariant={handleRenameVariant}
                    onDeleteVariant={handleDeleteVariant}
                    onAddSupplier={handleAddSupplier}
                    onRenameSupplier={handleRenameSupplier}
                    onDeleteSupplier={handleDeleteSupplier}
                    onAddBakul={handleAddBakul}
                    onRenameBakul={handleRenameBakul}
                    onDeleteBakul={handleDeleteBakul}
                    onToast={showToast}
                    onBarcodeScanned={setLastScannedCode}
                  />
                )}
                {activeTab === 'labels' && (
                  <BatchLabelPrintScreen
                    config={config}
                    products={products}
                    onOpenDebug={() => setDebugOpen(true)}
                    onToast={showToast}
                  />
                )}
                {activeTab === 'analytics' && (
                  <AdminAnalyticsScreen
                    session={session}
                    config={config}
                    products={products}
                    transactions={transactions}
                    consignments={consignments}
                    supplierLogs={supplierLogs}
                    stockOpnameLogs={stockOpnameLogs}
                    syncStatus={syncStatus}
                    onSyncNow={handleSyncNow}
                    onShowReceipt={openReceiptForTrx}
                  />
                )}
                {activeTab === 'settings' && (
                  <SettingsScreen
                    session={session}
                    config={config}
                    products={products}
                    categories={categories}
                    variants={variants}
                    suppliers={suppliers}
                    bakuls={bakuls}
                    transactions={transactions}
                    consignments={consignments}
                    supplierLogs={supplierLogs}
                    stockOpnameLogs={stockOpnameLogs}
                    bleState={bleState}
                    lastScannedCode={lastScannedCode}
                    syncStatus={syncStatus}
                    pendingOpsCount={pendingOpsCount}
                    releaseInfo={releaseInfo}
                    checkingUpdate={checkingUpdate}
                    onCheckUpdate={() => void handleCheckUpdate({ silent: false })}
                    onOpenUpdateModal={() => setUpdateModalOpen(true)}
                    onConnectBle={handleConnectBle}
                    onDisconnectBle={handleDisconnectBle}
                    onTestPrintBle={handleTestPrintBle}
                    onOpenDebug={() => setDebugOpen(true)}
                    onUpdateConfig={setConfig}
                    onUpdateStoreProfile={handleUpdateStoreProfile}
                    onChangePins={handleChangePins}
                    onSyncNow={handleSyncNow}
                    onBootstrapSheet={handleBootstrapSheet}
                    onToast={showToast}
                  />
                )}
              </main>
            </div>
          </div>
        )}
      </div>

      {/* GitHub Releases Auto-Update Modal */}
      {updateModalOpen && releaseInfo && (
        <AppUpdateModal
          release={releaseInfo}
          progress={updateProgress}
          onClose={() => setUpdateModalOpen(false)}
        />
      )}

      {/* Receipt Preview Modal */}
      {receiptPreview && (
        <ThermalReceiptModal
          title={receiptPreview.title}
          receiptText={receiptPreview.text}
          printerName={config.devices.receiptPrinter.name}
          bleState={bleState}
          onConnectBle={handleConnectBle}
          onToast={showToast}
          onClose={() => setReceiptPreview(null)}
        />
      )}

      {/* Live Hardware Debug Drawer */}
      <HardwareDebugDrawer
        isOpen={debugOpen}
        onClose={() => setDebugOpen(false)}
        storeName={config.storeName}
        labelBrand={config.labelBrand}
        bakulCode={config.bakulCode}
        bleState={bleState}
        lastScannedCode={lastScannedCode}
        products={products}
        onBindBarcodeToProduct={handleBindBarcodeToProduct}
        onSimulateScan={(code) => {
          setLastScannedCode(code.trim().toUpperCase());
          if (session && activeTab === 'pos') {
            setExternalScanEvent({ code: code.trim().toUpperCase(), seq: Date.now() });
          } else {
            showToast(`Simulasi scan terbaca: ${code.trim().toUpperCase()}`, 'info');
          }
        }}
        onToast={showToast}
      />

      {/* Global Toast */}
      {toast && (
        <div
          className={`fixed bottom-5 left-1/2 -translate-x-1/2 z-[60] px-5 py-3 rounded-2xl shadow-xl font-bold text-xs flex items-center gap-2 border ${
            toast.tone === 'warning'
              ? 'bg-amber-950 text-amber-100 border-amber-700'
              : toast.tone === 'info'
              ? 'bg-slate-900 text-white border-slate-700'
              : 'bg-emerald-900 text-emerald-50 border-emerald-700'
          }`}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
}

export default App;
