// Unified Thermal Printer Driver:
// 1. Native Android APK Classic Bluetooth SPP (RFCOMM 00001101) via window.AndroidSpp
// 2. Fallback Web Bluetooth (BLE GATT) when running in desktop/mobile Chrome
// Supports TSPL Continuous 57mm (GAP 0,0), TSPL 30x20 2D QR Labels (2 layouts), and ESC/POS 57/58mm.
import QRCode from 'qrcode';

export interface DebugLogEntry {
  id: number;
  ts: string;
  category: 'BLE' | 'SPP' | 'PRINT' | 'HID' | 'SYS' | 'ERR';
  message: string;
  data?: unknown;
}

type LogListener = (entry: DebugLogEntry) => void;

let logSeq = 1;
const logHistory: DebugLogEntry[] = [];
const logListeners = new Set<LogListener>();

export function getDebugLogs(): DebugLogEntry[] {
  return [...logHistory];
}

export function clearDebugLogs(): void {
  logHistory.length = 0;
}

export function subscribeDebugLogs(listener: LogListener): () => void {
  logListeners.add(listener);
  return () => {
    logListeners.delete(listener);
  };
}

export interface AndroidPairedDevice {
  name: string;
  address: string;
  type?: number;
  majorClass?: number;
}

interface AndroidSppNativeBridge {
  isAvailable(): boolean;
  hasPermission(): boolean;
  requestPermission(): void;
  getStatus(): string;
  listPairedDevices(): string;
  connect(macAddress: string): void;
  disconnect(): void;
  writeBase64(base64Data: string, jobId: string): void;
}

function getAndroidSpp(): AndroidSppNativeBridge | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { AndroidSpp?: AndroidSppNativeBridge };
  if (w.AndroidSpp && typeof w.AndroidSpp.isAvailable === 'function' && w.AndroidSpp.isAvailable()) {
    return w.AndroidSpp;
  }
  return null;
}

export function isAndroidApkRuntime(): boolean {
  return getAndroidSpp() !== null;
}

export function emitDebugLog(
  category: DebugLogEntry['category'],
  message: string,
  data?: unknown
): void {
  const entry: DebugLogEntry = {
    id: logSeq++,
    ts: new Date().toLocaleTimeString('id-ID', {
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }),
    category,
    message,
    data,
  };
  logHistory.push(entry);
  if (logHistory.length > 200) logHistory.shift();
  logListeners.forEach((fn) => fn(entry));

  // Send telemetry to Vite dev server on PC via adb reverse (silently ignored when offline)
  const logUrl = isAndroidApkRuntime()
    ? 'http://localhost:5173/__debug_log'
    : '/__debug_log';
  try {
    fetch(logUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ts: new Date().toISOString(),
        category,
        message,
        data,
      }),
      keepalive: true,
    }).catch(() => {});
  } catch {
    // ignore
  }
}

export const KNOWN_PRINTER_SERVICE_UUIDS: string[] = [
  '000018f0-0000-1000-8000-00805f9b34fb',
  'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
  '49535343-fe7d-4ae5-8fa9-9fafd205e455',
  '0000ff00-0000-1000-8000-00805f9b34fb',
  '0000ffe0-0000-1000-8000-00805f9b34fb',
  '0000fff0-0000-1000-8000-00805f9b34fb',
  '0000ae30-0000-1000-8000-00805f9b34fb',
  '0000af30-0000-1000-8000-00805f9b34fb',
  '6e400001-b5a3-f393-e0a9-e50e24dcca9e',
  'bef8d6c9-9c21-4c9e-b632-bd58c1009f9f',
  '0000fee7-0000-1000-8000-00805f9b34fb',
  '0000fee0-0000-1000-8000-00805f9b34fb',
  '0000fde0-0000-1000-8000-00805f9b34fb',
  '0000ff10-0000-1000-8000-00805f9b34fb',
  '0000ffe5-0000-1000-8000-00805f9b34fb',
  '00001800-0000-1000-8000-00805f9b34fb',
  '00001801-0000-1000-8000-00805f9b34fb',
  '0000180a-0000-1000-8000-00805f9b34fb',
];

const PREFERRED_WRITE_CHAR_UUIDS = [
  '00002af1-0000-1000-8000-00805f9b34fb',
  'bef8d6c9-9c21-4c9e-b632-bd58c1009f9f',
  '49535343-8841-43f4-a8d4-ecbe34729bb3',
  '6e400002-b5a3-f393-e0a9-e50e24dcca9e',
  '0000ff02-0000-1000-8000-00805f9b34fb',
  '0000ffe1-0000-1000-8000-00805f9b34fb',
  '0000fff2-0000-1000-8000-00805f9b34fb',
  '0000ae01-0000-1000-8000-00805f9b34fb',
];

const STANDARD_SKIP_SERVICES = new Set([
  '00001800-0000-1000-8000-00805f9b34fb',
  '00001801-0000-1000-8000-00805f9b34fb',
  '0000180a-0000-1000-8000-00805f9b34fb',
]);

interface WebBtCharacteristic {
  uuid: string;
  properties: {
    write: boolean;
    writeWithoutResponse: boolean;
    read: boolean;
    notify: boolean;
  };
  value?: DataView;
  readValue?: () => Promise<DataView>;
  startNotifications?: () => Promise<WebBtCharacteristic>;
  addEventListener?: (type: string, listener: (ev: Event) => void) => void;
  writeValueWithoutResponse?: (value: BufferSource) => Promise<void>;
  writeValueWithResponse?: (value: BufferSource) => Promise<void>;
  writeValue?: (value: BufferSource) => Promise<void>;
}

interface WebBtService {
  uuid: string;
  getCharacteristics(): Promise<WebBtCharacteristic[]>;
}

interface WebBtGattServer {
  connected: boolean;
  connect(): Promise<WebBtGattServer>;
  disconnect(): void;
  getPrimaryServices(): Promise<WebBtService[]>;
}

interface WebBtDevice {
  id: string;
  name?: string;
  gatt?: WebBtGattServer;
  addEventListener(type: string, listener: () => void): void;
  removeEventListener(type: string, listener: () => void): void;
}

interface WebNavigatorBluetooth {
  requestDevice(options: {
    acceptAllDevices?: boolean;
    optionalServices?: string[];
  }): Promise<WebBtDevice>;
}

export interface DiscoveredCharacteristicInfo {
  serviceUuid: string;
  charUuid: string;
  write: boolean;
  writeWithoutResponse: boolean;
  notify: boolean;
  read: boolean;
}

export type PrinterProtocol = 'TSPL_CONTINUOUS_57MM' | 'ESC_POS_57MM';
export type PrinterTransport = 'ANDROID_SPP' | 'WEB_BLE';
export type LabelLayoutStyle = 'BOUTIQUE_SPLIT' | 'CENTER_CLASSIC';

export interface BlePrinterState {
  transport: PrinterTransport;
  supported: boolean;
  secureContext: boolean;
  connected: boolean;
  connecting: boolean;
  printing: boolean;
  deviceName: string;
  deviceId: string; // MAC address for ANDROID_SPP, BLE id for WEB_BLE
  selectedServiceUuid: string;
  selectedCharUuid: string;
  writableChars: DiscoveredCharacteristicInfo[];
  pairedSppDevices: AndroidPairedDevice[];
  protocol: PrinterProtocol;
  tsplPaperWidthMm: number;
  tsplXOffsetDots: number;
  tsplTopMarginMm: number;
  tsplBottomFeedMm: number;
  tsplTearMode: 'TEAR_ON_OFFSET' | 'TEAR_OFF_EXACT';
  tsplDirection: 0 | 1;
  tsplDensity: number;
  // 30x20mm Barcode Label calibration (persisted)
  labelLayout: LabelLayoutStyle;
  labelWidthMm: number;
  labelHeightMm: number;
  labelGapMm: number;
  labelOffsetX: number;
  labelOffsetY: number;
  labelDirection: 0 | 1;
  labelDensity: number;
  chunkSize: number;
  chunkDelayMs: number;
  preferWithoutResponse: boolean;
  lastError: string | null;
}

type StateListener = (state: BlePrinterState) => void;

const LAST_SPP_MAC_KEY = 'okipos_last_spp_mac_v1';
const PRINTER_PREFS_KEY = 'okipos_printer_prefs_v1';

function loadSavedPrinterPrefs(): Partial<BlePrinterState> {
  try {
    const raw = localStorage.getItem(PRINTER_PREFS_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Partial<BlePrinterState>;
  } catch {
    return {};
  }
}

class UnifiedThermalPrinterManager {
  private device: WebBtDevice | null = null;
  private server: WebBtGattServer | null = null;
  private charMap = new Map<string, WebBtCharacteristic>();
  private stateListeners = new Set<StateListener>();

  // Pending promises for Android SPP async callbacks
  private pendingConnectResolve: ((st: BlePrinterState) => void) | null = null;
  private pendingConnectReject: ((err: Error) => void) | null = null;
  private pendingWrites = new Map<
    string,
    { resolve: () => void; reject: (err: Error) => void }
  >();
  private jobCounter = 1;

  private state: BlePrinterState;

  constructor() {
    const isApk = isAndroidApkRuntime();
    const savedPrefs = typeof window !== 'undefined' ? loadSavedPrinterPrefs() : {};
    this.state = {
      transport: isApk ? 'ANDROID_SPP' : 'WEB_BLE',
      supported:
        isApk ||
        (typeof navigator !== 'undefined' &&
          'bluetooth' in navigator &&
          Boolean((navigator as unknown as { bluetooth?: WebNavigatorBluetooth }).bluetooth)),
      secureContext: typeof window !== 'undefined' ? window.isSecureContext : false,
      connected: false,
      connecting: false,
      printing: false,
      deviceName: '',
      deviceId: '',
      selectedServiceUuid: '',
      selectedCharUuid: '',
      writableChars: [],
      pairedSppDevices: [],
      protocol: savedPrefs.protocol ?? 'TSPL_CONTINUOUS_57MM',
      tsplPaperWidthMm: savedPrefs.tsplPaperWidthMm ?? 57,
      tsplXOffsetDots: savedPrefs.tsplXOffsetDots ?? 36,
      tsplTopMarginMm: savedPrefs.tsplTopMarginMm ?? 12, // Winning 12mm top margin on EP420
      tsplBottomFeedMm: savedPrefs.tsplBottomFeedMm ?? -10, // Winning -10mm backup tail on EP420
      tsplTearMode: savedPrefs.tsplTearMode ?? 'TEAR_OFF_EXACT',
      tsplDirection: savedPrefs.tsplDirection ?? 1,
      tsplDensity: savedPrefs.tsplDensity ?? 10,
      labelLayout: savedPrefs.labelLayout ?? 'BOUTIQUE_SPLIT',
      labelWidthMm: savedPrefs.labelWidthMm ?? 30,
      labelHeightMm: savedPrefs.labelHeightMm ?? 20,
      labelGapMm: savedPrefs.labelGapMm ?? 2,
      labelOffsetX: savedPrefs.labelOffsetX ?? 0,
      labelOffsetY: savedPrefs.labelOffsetY ?? 0,
      labelDirection: savedPrefs.labelDirection ?? 1,
      labelDensity: savedPrefs.labelDensity ?? 10,
      chunkSize: 20,
      chunkDelayMs: 30,
      preferWithoutResponse: true,
      lastError: null,
    };

    if (typeof window !== 'undefined') {
      this.registerAndroidSppCallback();
      if (isApk) {
        this.refreshPairedSppDevices();
      }
    }
  }

  private registerAndroidSppCallback(): void {
    const w = window as unknown as {
      __onAndroidSppEvent?: (ev: Record<string, unknown>) => void;
    };
    w.__onAndroidSppEvent = (ev) => {
      const type = String(ev.type || '');
      if (type === 'connected') {
        const name = String(ev.name || 'BT Printer');
        const address = String(ev.address || '');
        const isLabelClass = /EP420|RP420|XP-?420|XP-?365|GP-?420|TSPL|LABEL/i.test(name);
        const autoProtocol: PrinterProtocol = isLabelClass
          ? 'TSPL_CONTINUOUS_57MM'
          : 'ESC_POS_57MM';
        try {
          localStorage.setItem(LAST_SPP_MAC_KEY, address);
        } catch {
          // ignore
        }
        this.updateState({
          transport: 'ANDROID_SPP',
          connecting: false,
          connected: true,
          deviceName: name,
          deviceId: address,
          selectedServiceUuid: '00001101-0000-1000-8000-00805f9b34fb',
          selectedCharUuid: `SPP RFCOMM (${address})`,
          protocol: autoProtocol,
          lastError: null,
        });
        emitDebugLog('SPP', `Classic BT SPP CONNECTED: ${name} (${address})`, {
          autoProtocol,
        });
        const res = this.pendingConnectResolve;
        this.pendingConnectResolve = null;
        this.pendingConnectReject = null;
        res?.(this.getState());
      } else if (type === 'disconnected') {
        emitDebugLog('SPP', `Classic BT SPP disconnected (${this.state.deviceName})`);
        this.updateState({ connected: false, connecting: false });
      } else if (type === 'write_ok') {
        const jobId = String(ev.jobId || '');
        const p = this.pendingWrites.get(jobId);
        if (p) {
          this.pendingWrites.delete(jobId);
          p.resolve();
        }
      } else if (type === 'write_err') {
        const jobId = String(ev.jobId || '');
        const errMsg = String(ev.error || 'SPP write failed');
        const p = this.pendingWrites.get(jobId);
        if (p) {
          this.pendingWrites.delete(jobId);
          p.reject(new Error(errMsg));
        }
      } else if (type === 'rx') {
        emitDebugLog('SPP', `RX SPP: HEX(${ev.hex}) ASCII("${ev.ascii}")`, ev);
      } else if (type === 'permission') {
        const granted = Boolean(ev.granted);
        emitDebugLog('SPP', `Bluetooth permission result: ${granted}`);
        if (granted) {
          this.refreshPairedSppDevices();
        }
      } else if (type === 'error') {
        const errMsg = String(ev.error || 'SPP error');
        const action = String(ev.action || '');
        emitDebugLog('ERR', `Android SPP error [${action}]: ${errMsg}`);
        this.updateState({ connecting: false, lastError: errMsg });
        if (action === 'connect') {
          const rej = this.pendingConnectReject;
          this.pendingConnectResolve = null;
          this.pendingConnectReject = null;
          rej?.(new Error(errMsg));
        }
      }
    };
  }

  refreshPairedSppDevices(): AndroidPairedDevice[] {
    const spp = getAndroidSpp();
    if (!spp) return [];
    try {
      if (!spp.hasPermission()) {
        spp.requestPermission();
        return [];
      }
      const raw = spp.listPairedDevices();
      const list = JSON.parse(raw) as AndroidPairedDevice[];
      this.updateState({ pairedSppDevices: list });
      emitDebugLog('SPP', `Paired Android Bluetooth devices (${list.length})`, list);
      return list;
    } catch (e) {
      emitDebugLog('ERR', `Failed to list paired SPP devices: ${String(e)}`);
      return [];
    }
  }

  getState(): BlePrinterState {
    return { ...this.state };
  }

  subscribe(listener: StateListener): () => void {
    this.stateListeners.add(listener);
    listener(this.getState());
    return () => {
      this.stateListeners.delete(listener);
    };
  }

  private updateState(patch: Partial<BlePrinterState>): void {
    this.state = { ...this.state, ...patch };
    const snap = this.getState();
    this.stateListeners.forEach((fn) => fn(snap));
  }

  setTransferConfig(opts: {
    protocol?: PrinterProtocol;
    tsplPaperWidthMm?: number;
    tsplXOffsetDots?: number;
    tsplTopMarginMm?: number;
    tsplBottomFeedMm?: number;
    tsplTearMode?: 'TEAR_ON_OFFSET' | 'TEAR_OFF_EXACT';
    tsplDirection?: 0 | 1;
    tsplDensity?: number;
    labelLayout?: LabelLayoutStyle;
    labelWidthMm?: number;
    labelHeightMm?: number;
    labelGapMm?: number;
    labelOffsetX?: number;
    labelOffsetY?: number;
    labelDirection?: 0 | 1;
    labelDensity?: number;
    chunkSize?: number;
    chunkDelayMs?: number;
    preferWithoutResponse?: boolean;
  }): void {
    this.updateState(opts);
    try {
      localStorage.setItem(
        PRINTER_PREFS_KEY,
        JSON.stringify({
          protocol: this.state.protocol,
          tsplPaperWidthMm: this.state.tsplPaperWidthMm,
          tsplXOffsetDots: this.state.tsplXOffsetDots,
          tsplTopMarginMm: this.state.tsplTopMarginMm,
          tsplBottomFeedMm: this.state.tsplBottomFeedMm,
          tsplTearMode: this.state.tsplTearMode,
          tsplDirection: this.state.tsplDirection,
          tsplDensity: this.state.tsplDensity,
          labelLayout: this.state.labelLayout,
          labelWidthMm: this.state.labelWidthMm,
          labelHeightMm: this.state.labelHeightMm,
          labelGapMm: this.state.labelGapMm,
          labelOffsetX: this.state.labelOffsetX,
          labelOffsetY: this.state.labelOffsetY,
          labelDirection: this.state.labelDirection,
          labelDensity: this.state.labelDensity,
        })
      );
    } catch {
      // ignore
    }
    emitDebugLog(this.state.transport === 'ANDROID_SPP' ? 'SPP' : 'BLE', 'Printer config updated', opts);
  }

  selectWritableCharacteristic(charUuid: string): void {
    const info = this.state.writableChars.find((c) => c.charUuid === charUuid);
    if (!info) return;
    this.updateState({
      selectedServiceUuid: info.serviceUuid,
      selectedCharUuid: info.charUuid,
    });
    emitDebugLog('BLE', `Switched write characteristic to ${charUuid}`, info);
  }

  private onBleDisconnected = () => {
    emitDebugLog('BLE', `Printer disconnected: ${this.state.deviceName || 'unknown'}`);
    this.updateState({ connected: false });
  };

  async connectSpp(macAddress: string): Promise<BlePrinterState> {
    const spp = getAndroidSpp();
    if (!spp) {
      throw new Error('Bridge Android SPP hanya tersedia di aplikasi APK Android.');
    }
    if (!spp.hasPermission()) {
      spp.requestPermission();
      throw new Error('Izinkan akses Bluetooth / Perangkat Terdekat dulu, lalu coba lagi.');
    }

    this.updateState({ connecting: true, lastError: null });
    emitDebugLog('SPP', `Connecting Classic BT SPP RFCOMM to ${macAddress}...`);

    return new Promise<BlePrinterState>((resolve, reject) => {
      const timeout = setTimeout(() => {
        if (this.pendingConnectReject) {
          this.pendingConnectResolve = null;
          this.pendingConnectReject = null;
          const msg = `Timeout koneksi SPP ke ${macAddress}. Pastikan printer nyala & dekat.`;
          this.updateState({ connecting: false, lastError: msg });
          reject(new Error(msg));
        }
      }, 15000);

      this.pendingConnectResolve = (st) => {
        clearTimeout(timeout);
        resolve(st);
      };
      this.pendingConnectReject = (err) => {
        clearTimeout(timeout);
        reject(err);
      };

      spp.connect(macAddress);
    });
  }

  async connect(): Promise<BlePrinterState> {
    // 1. Inside Native Android APK -> Classic Bluetooth SPP!
    if (isAndroidApkRuntime()) {
      const paired = this.refreshPairedSppDevices();
      if (paired.length === 0) {
        throw new Error(
          'Tidak ada perangkat Bluetooth ter-pair (atau izin Bluetooth belum disetujui). Pastikan EP420-7825 sudah ter-pair di Pengaturan Bluetooth tablet.'
        );
      }

      let savedMac = '';
      try {
        savedMac = localStorage.getItem(LAST_SPP_MAC_KEY) || '';
      } catch {
        // ignore
      }

      const target =
        paired.find((d) => d.address === savedMac) ||
        paired.find((d) => /EP420|RP420|XP|RPP|PRINT|POS|MPT|MTP|GP|VSC/i.test(d.name)) ||
        paired.find((d) => d.majorClass === 1536) || // BluetoothClass.Device.Major.IMAGING (Printers = 0x0600 = 1536)
        paired.find((d) => !/scanner|hid|keyboard|mouse/i.test(d.name)) ||
        paired[0];

      return this.connectSpp(target.address);
    }

    // 2. Fallback Web Bluetooth BLE in Chrome browser
    const bt = (navigator as unknown as { bluetooth?: WebNavigatorBluetooth }).bluetooth;
    if (!bt) {
      const msg =
        'Web Bluetooth tidak tersedia di browser ini. Gunakan aplikasi APK OKIPOS untuk Classic Bluetooth SPP.';
      this.updateState({ lastError: msg });
      emitDebugLog('ERR', msg);
      throw new Error(msg);
    }

    this.updateState({ connecting: true, lastError: null });
    emitDebugLog('BLE', 'Opening Web Bluetooth device picker...');

    try {
      const device = await bt.requestDevice({
        acceptAllDevices: true,
        optionalServices: KNOWN_PRINTER_SERVICE_UUIDS,
      });

      if (this.device) {
        this.device.removeEventListener('gattserverdisconnected', this.onBleDisconnected);
      }

      this.device = device;
      device.addEventListener('gattserverdisconnected', this.onBleDisconnected);
      await this.connectGattAndDiscover(device);
      return this.getState();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.updateState({ connecting: false, connected: false, lastError: msg });
      emitDebugLog('ERR', `BLE connect failed: ${msg}`);
      throw err;
    }
  }

  private async connectGattAndDiscover(device: WebBtDevice): Promise<void> {
    if (!device.gatt) {
      throw new Error('Perangkat ini tidak mendukung GATT BLE.');
    }

    const server = await device.gatt.connect();
    this.server = server;

    const services = await server.getPrimaryServices();
    const writableChars: DiscoveredCharacteristicInfo[] = [];
    this.charMap.clear();

    for (const svc of services) {
      try {
        const chars = await svc.getCharacteristics();
        for (const ch of chars) {
          const info: DiscoveredCharacteristicInfo = {
            serviceUuid: svc.uuid,
            charUuid: ch.uuid,
            write: Boolean(ch.properties.write),
            writeWithoutResponse: Boolean(ch.properties.writeWithoutResponse),
            notify: Boolean(ch.properties.notify),
            read: Boolean(ch.properties.read),
          };
          if (
            (info.write || info.writeWithoutResponse) &&
            !STANDARD_SKIP_SERVICES.has(svc.uuid.toLowerCase())
          ) {
            writableChars.push(info);
            this.charMap.set(ch.uuid, ch);
          }
        }
      } catch {
        // skip
      }
    }

    if (writableChars.length === 0) {
      throw new Error('Tidak ditemukan writable characteristic BLE.');
    }

    let chosen: DiscoveredCharacteristicInfo | undefined;
    for (const pref of PREFERRED_WRITE_CHAR_UUIDS) {
      const hit = writableChars.find((c) => c.charUuid.toLowerCase() === pref);
      if (hit) {
        chosen = hit;
        break;
      }
    }
    if (!chosen) {
      chosen = writableChars.find((c) => c.writeWithoutResponse) || writableChars[0];
    }

    const devName = device.name || 'BLE Thermal Printer';
    const isLabelClass = /EP420|RP420|XP-?420|XP-?365|GP-?420|TSPL|LABEL/i.test(devName);

    this.updateState({
      transport: 'WEB_BLE',
      connecting: false,
      connected: true,
      deviceName: devName,
      deviceId: device.id,
      selectedServiceUuid: chosen.serviceUuid,
      selectedCharUuid: chosen.charUuid,
      writableChars,
      protocol: isLabelClass ? 'TSPL_CONTINUOUS_57MM' : 'ESC_POS_57MM',
      lastError: null,
    });
  }

  disconnect(): void {
    const spp = getAndroidSpp();
    if (spp && this.state.transport === 'ANDROID_SPP') {
      spp.disconnect();
    }
    if (this.server && this.server.connected) {
      this.server.disconnect();
    }
    this.updateState({ connected: false });
  }

  async sendRawBytes(bytes: Uint8Array, label = 'PRINT'): Promise<void> {
    if (this.state.printing) {
      throw new Error('Printer sedang mencetak, tunggu sebentar...');
    }
    this.updateState({ printing: true, lastError: null });
    const startMs = performance.now();

    try {
      // PATH 1: Native Android Classic Bluetooth SPP
      const spp = getAndroidSpp();
      if (spp && this.state.transport === 'ANDROID_SPP') {
        if (!this.state.connected) {
          throw new Error('Printer SPP belum terhubung. Klik "Hubungkan Printer" dulu.');
        }
        const jobId = `spp_${this.jobCounter++}`;
        const b64 = bytesToBase64(bytes);
        emitDebugLog('PRINT', `[SPP] Sending ${label}: ${bytes.length} bytes`, {
          device: this.state.deviceName,
          address: this.state.deviceId,
          jobId,
        });

        await new Promise<void>((resolve, reject) => {
          const timer = setTimeout(() => {
            if (this.pendingWrites.has(jobId)) {
              this.pendingWrites.delete(jobId);
              reject(new Error('Timeout kirim data ke printer SPP'));
            }
          }, 15000);

          this.pendingWrites.set(jobId, {
            resolve: () => {
              clearTimeout(timer);
              resolve();
            },
            reject: (err) => {
              clearTimeout(timer);
              reject(err);
            },
          });

          spp.writeBase64(b64, jobId);
        });

        const elapsed = Math.round(performance.now() - startMs);
        emitDebugLog('PRINT', `[SPP] Print SUCCESS (${label}) in ${elapsed}ms`, {
          bytes: bytes.length,
        });
        return;
      }

      // PATH 2: Fallback Web Bluetooth BLE
      if (!this.device) {
        throw new Error('Printer Bluetooth belum dihubungkan.');
      }
      if (!this.server?.connected) {
        await this.connectGattAndDiscover(this.device);
      }
      const ch = this.charMap.get(this.state.selectedCharUuid);
      if (!ch) {
        throw new Error('Characteristic BLE tidak ditemukan.');
      }
      const chunkSize = Math.max(16, Math.min(512, this.state.chunkSize));
      const delayMs = Math.max(0, Math.min(200, this.state.chunkDelayMs));

      for (let offset = 0; offset < bytes.length; offset += chunkSize) {
        const chunk = bytes.slice(offset, offset + chunkSize);
        if (
          this.state.preferWithoutResponse &&
          ch.properties.writeWithoutResponse &&
          ch.writeValueWithoutResponse
        ) {
          await ch.writeValueWithoutResponse(chunk);
        } else if (ch.writeValueWithResponse) {
          await ch.writeValueWithResponse(chunk);
        } else if (ch.writeValue) {
          await ch.writeValue(chunk);
        }
        if (delayMs > 0 && offset + chunkSize < bytes.length) {
          await new Promise((r) => setTimeout(r, delayMs));
        }
      }
      const elapsed = Math.round(performance.now() - startMs);
      emitDebugLog('PRINT', `[BLE] Print SUCCESS (${label}) in ${elapsed}ms`, {
        bytes: bytes.length,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.updateState({ lastError: msg });
      emitDebugLog('ERR', `Print FAILED (${label}): ${msg}`);
      throw err;
    } finally {
      this.updateState({ printing: false });
    }
  }

  async printReceiptText(receiptText: string, label = 'Struk 57mm'): Promise<void> {
    const bytes = buildReceiptBytesForCurrentProtocol(receiptText);
    const modeTag =
      this.state.protocol === 'TSPL_CONTINUOUS_57MM' ? 'TSPL GAP 0,0' : 'ESC/POS';
    await this.sendRawBytes(bytes, `${label} [${modeTag}]`);
  }

  async printTsplRaw(tsplScript: string, label = 'TSPL Label'): Promise<void> {
    const normalized = tsplScript.replace(/\r?\n/g, '\r\n') + '\r\n';
    await this.sendRawBytes(encodeAsciiBytes(normalized), label);
  }

  async printLabelSticker(payload: {
    sku: string;
    title: string;
    variant?: string;
    storeName?: string;
    encryptedCode: string;
    priceText: string;
    qty?: number;
    layoutOverride?: LabelLayoutStyle;
  }): Promise<void> {
    const st = this.state;
    const layout = payload.layoutOverride ?? st.labelLayout;
    const bytes = encodeTsplQrLabelBitmap({
      ...payload,
      layout,
      qty: payload.qty ?? 1,
      widthMm: st.labelWidthMm,
      heightMm: st.labelHeightMm,
      gapMm: st.labelGapMm,
      offsetX: st.labelOffsetX,
      offsetY: st.labelOffsetY,
      direction: st.labelDirection,
      density: st.labelDensity,
    });
    await this.sendRawBytes(
      bytes,
      `Label QR ${st.labelWidthMm}x${st.labelHeightMm}mm [${layout}] ${payload.sku} x${payload.qty ?? 1}`
    );
  }

  async printCalibrationTest(storeName: string): Promise<void> {
    const text = buildCalibrationReceiptText(storeName);
    await this.printReceiptText(text, 'Test Kalibrasi 57mm');
  }

  async runDiagnosticProbe(
    kind:
      | 'STATUS_QUERY'
      | 'TSPL_RESET_RESUME'
      | 'TSPL_SELFTEST'
      | 'TSPL_MINIMAL_CONT'
      | 'TSPL_BAR_TEST'
      | 'ESCPOS_MINIMAL'
      | 'RONGTA_SILENCE_BEEP'
  ): Promise<void> {
    switch (kind) {
      case 'STATUS_QUERY': {
        await this.sendRawBytes(
          new Uint8Array([0x1b, 0x21, 0x3f]),
          'Probe: TSPL Status (ESC ! ?)'
        );
        return;
      }
      case 'TSPL_RESET_RESUME': {
        await this.sendRawBytes(
          new Uint8Array([0x1b, 0x21, 0x2e, 0x1b, 0x21, 0x4f]),
          'Probe: TSPL Cancel+Resume'
        );
        return;
      }
      case 'TSPL_SELFTEST': {
        await this.sendRawBytes(
          encodeAsciiBytes('SELFTEST\r\n'),
          'Probe: TSPL SELFTEST'
        );
        return;
      }
      case 'TSPL_MINIMAL_CONT': {
        const script = [
          'SIZE 57 mm, 35 mm',
          'GAP 0,0',
          'DIRECTION 1',
          'CLS',
          'TEXT 20,20,"3",0,1,1,"TEST TSPL 57mm"',
          'TEXT 20,60,"2",0,1,1,"GAP 0,0 CONTINUOUS OK"',
          'PRINT 1,1',
          '',
        ].join('\r\n');
        await this.sendRawBytes(encodeAsciiBytes(script), 'Probe: TSPL Mini GAP 0,0');
        return;
      }
      case 'TSPL_BAR_TEST': {
        // Pure graphic bar + barcode (zero font dependency!)
        const script = [
          'SIZE 57 mm, 30 mm',
          'GAP 0,0',
          'DIRECTION 1',
          'CLS',
          'BAR 20,20,380,20',
          'BARCODE 20,60,"128",60,1,0,2,2,"KD01"',
          'PRINT 1,1',
          '',
        ].join('\r\n');
        await this.sendRawBytes(encodeAsciiBytes(script), 'Probe: TSPL BAR+Barcode');
        return;
      }
      case 'ESCPOS_MINIMAL': {
        const prefix = [0x1b, 0x40];
        const body = Array.from(
          encodeAsciiBytes('TOKO BAJU OKINARA\r\nTEST ESC/POS SIMPLE OK\r\n\r\n\r\n\r\n')
        );
        await this.sendRawBytes(
          new Uint8Array([...prefix, ...body]),
          'Probe: ESC/POS Simple'
        );
        return;
      }
      case 'RONGTA_SILENCE_BEEP': {
        // 1. Standard TSPL disable cutter/peel/tear/gap
        const tsplCfg = [
          'GAP 0 mm,0 mm',
          'BLINE 0 mm,0 mm',
          'SET CUTTER OFF',
          'SET PEEL OFF',
          'SET TEAR OFF',
          'SET REPRINT OFF',
          '',
        ].join('\r\n');
        await this.sendRawBytes(encodeAsciiBytes(tsplCfg), 'Config: TSPL Continuous No-Cutter');
        await new Promise((r) => setTimeout(r, 150));
        // 2. Rongta/Xprinter buzzer/alarm OFF command
        await this.sendRawBytes(
          new Uint8Array([0x1f, 0x1b, 0x1f, 0xe0, 0x13, 0x14, 0x00, 0x04, 0x02, 0x03]),
          'Config: Rongta Alarm/Buzzer OFF'
        );
        return;
      }
    }
  }
}

function center32(text: string): string {
  const clean = text.slice(0, 32);
  const pad = Math.max(0, Math.floor((32 - clean.length) / 2));
  return ' '.repeat(pad) + clean;
}

export function sanitizeForEscPos(text: string): string {
  return text
    .replace(/[·•]/g, '|')
    .replace(/[—–−]/g, '-')
    .replace(/×/g, 'x')
    .replace(/→/g, '->')
    .replace(/≤/g, '<=')
    .replace(/≥/g, '>=')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[^\x09\x0A\x0D\x20-\x7E]/g, '?');
}

function encodeAsciiBytes(text: string): Uint8Array {
  const clean = sanitizeForEscPos(text);
  const out = new Uint8Array(clean.length);
  for (let i = 0; i < clean.length; i++) {
    out[i] = clean.charCodeAt(i) & 0x7f;
  }
  return out;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

/**
 * Encode 32-char/line receipt into TSPL2 Continuous Paper Mode (GAP 0,0) for Rongta/EPPOS EP420.
 * 203 DPI = 8 dots/mm. 57mm = 456 dots wide.
 * TSPL Font "2" (12x20) -> 32 chars = 384 dots (48mm), centered with 24-dot margin.
 */
export function encodeTsplContinuousReceipt57mm(
  receiptText: string,
  options?: {
    paperWidthMm?: number;
    xOffsetDots?: number;
    direction?: 0 | 1;
    density?: number;
  }
): string {
  const paperWidthMm = options?.paperWidthMm ?? 57;
  const xOffset = options?.xOffsetDots ?? 24;
  const direction = options?.direction ?? 1;
  const density = options?.density ?? 10;

  const lines = receiptText.split(/\r?\n/);
  const textCommands: string[] = [];
  let y = 16;

  lines.forEach((rawLine, idx) => {
    const clean = sanitizeForEscPos(rawLine).replace(/"/g, "'");
    const isStoreTitle = idx === 0;
    const isTotalLine =
      clean.startsWith('TOTAL BAYAR') || clean.startsWith('SISA TAGIHAN');

    if (isStoreTitle || isTotalLine) {
      textCommands.push(`TEXT ${xOffset},${y},"2",0,1,2,"${clean}"`);
      y += 46;
    } else {
      textCommands.push(`TEXT ${xOffset},${y},"2",0,1,1,"${clean}"`);
      y += 28;
    }
  });

  const totalHeightDots = y + 96;
  const heightMm = Math.max(30, Math.ceil(totalHeightDots / 8));

  const header = [
    `SIZE ${paperWidthMm} mm, ${heightMm} mm`,
    'GAP 0,0',
    `DIRECTION ${direction}`,
    `DENSITY ${density}`,
    'CLS',
  ];

  return [...header, ...textCommands, 'PRINT 1,1', ''].join('\r\n');
}

export function encodeEscPosReceipt57mm(
  receiptText: string,
  options?: { feedLines?: number; cutPaper?: boolean }
): Uint8Array {
  const feedLines = options?.feedLines ?? 4;
  const cutPaper = options?.cutPaper ?? true;

  const chunks: number[] = [];
  const pushBytes = (...b: number[]) => chunks.push(...b);
  const pushText = (str: string) => {
    const clean = sanitizeForEscPos(str);
    for (let i = 0; i < clean.length; i++) {
      chunks.push(clean.charCodeAt(i) & 0x7f);
    }
  };

  pushBytes(0x1b, 0x40);
  pushBytes(0x1b, 0x74, 0x00);
  pushBytes(0x1b, 0x4d, 0x00);
  pushBytes(0x1b, 0x61, 0x00);

  const lines = receiptText.split(/\r?\n/);
  lines.forEach((line, idx) => {
    const isStoreTitle = idx === 0;
    const isTotalLine =
      line.startsWith('TOTAL BAYAR') || line.startsWith('SISA TAGIHAN');

    if (isStoreTitle || isTotalLine) {
      pushBytes(0x1b, 0x45, 0x01);
      pushText(line);
      pushText('\r\n');
      pushBytes(0x1b, 0x45, 0x00);
    } else {
      pushText(line);
      pushText('\r\n');
    }
  });

  pushBytes(0x1b, 0x64, Math.max(1, Math.min(10, feedLines)));

  if (cutPaper) {
    pushBytes(0x1d, 0x56, 0x42, 0x00);
  }

  return new Uint8Array(chunks);
}

/**
 * Render a 32-char/line thermal receipt onto an offscreen HTML5 Canvas (384px = 48mm @ 203 DPI)
 * and pack into a TSPL2 binary `BITMAP` command with `GAP 0,0` (Continuous Paper Mode).
 *
 * Why BITMAP instead of TSPL `TEXT`?
 * Rongta/EPPOS EP-420B printers reliably render TSPL graphics (`BAR`, `BARCODE`, `BITMAP`)
 * without depending on internal ROM ASCII fonts (which are often missing/disabled on EP-420B).
 *
 * TSPL2 BITMAP bit polarity: 0 = BLACK (burn), 1 = WHITE (blank).
 */
export function encodeTsplBitmapReceipt57mm(
  receiptText: string,
  options?: {
    paperWidthMm?: number;
    xOffsetDots?: number;
    topMarginMm?: number;
    bottomFeedMm?: number;
    tearMode?: 'TEAR_ON_OFFSET' | 'TEAR_OFF_EXACT';
    direction?: 0 | 1;
    density?: number;
  }
): Uint8Array {
  const paperWidthMm = options?.paperWidthMm ?? 57;
  const xOffset = options?.xOffsetDots ?? 36;
  const topMarginMm = options?.topMarginMm ?? 10;
  const bottomFeedMm = options?.bottomFeedMm ?? -6;
  const tearMode = options?.tearMode ?? 'TEAR_ON_OFFSET';
  const direction = options?.direction ?? 1;
  const density = options?.density ?? 10;

  const widthDots = 384; // 48mm printable width @ 203 DPI (48 bytes per row)
  const widthBytes = widthDots / 8; // 48
  const lines = receiptText.split(/\r?\n/);

  // Create offscreen canvas
  const canvas = document.createElement('canvas');
  canvas.width = widthDots;
  const measureCtx = canvas.getContext('2d');
  if (!measureCtx) {
    // Ultra-safe fallback to TSPL ASCII if canvas unavailable
    return encodeAsciiBytes(encodeTsplContinuousReceipt57mm(receiptText, options));
  }

  // Calibrate monospace font size so 32 characters fit cleanly inside 376px
  let normalFontSize = 20;
  const fontFamily = '"JetBrains Mono", "Roboto Mono", "Courier New", monospace';
  while (normalFontSize > 13) {
    measureCtx.font = `700 ${normalFontSize}px ${fontFamily}`;
    if (measureCtx.measureText('0'.repeat(32)).width <= widthDots - 6) {
      break;
    }
    normalFontSize -= 0.5;
  }
  const boldFontSize = Math.round(normalFontSize + 2);
  const normalLineH = Math.round(normalFontSize * 1.48);
  const boldLineH = Math.round(boldFontSize * 1.6);

  // Calculate total bitmap height
  let totalHeightPx = 8; // compact top padding
  lines.forEach((rawLine, idx) => {
    const isStrong =
      idx === 0 ||
      rawLine.startsWith('TOTAL BAYAR') ||
      rawLine.startsWith('SISA TAGIHAN');
    totalHeightPx += isStrong ? boldLineH : normalLineH;
  });
  totalHeightPx += 8; // compact bottom padding

  canvas.height = totalHeightPx;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, widthDots, totalHeightPx);
  ctx.fillStyle = '#000000';
  ctx.textBaseline = 'top';

  let curY = 8;
  lines.forEach((rawLine, idx) => {
    const line = rawLine;
    const isStoreTitle = idx === 0;
    const isTotalLine =
      line.startsWith('TOTAL BAYAR') || line.startsWith('SISA TAGIHAN');
    const isDivider = /^-{10,}$/.test(line.trim());

    if (isDivider) {
      // Crisp dashed divider line
      ctx.save();
      ctx.strokeStyle = '#000000';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      const midY = curY + Math.floor(normalLineH / 2);
      ctx.beginPath();
      ctx.moveTo(4, midY);
      ctx.lineTo(widthDots - 4, midY);
      ctx.stroke();
      ctx.restore();
      curY += normalLineH;
    } else if (isStoreTitle) {
      ctx.font = `900 ${boldFontSize + 2}px ${fontFamily}`;
      ctx.textAlign = 'center';
      ctx.fillText(line.trim(), widthDots / 2, curY + 2, widthDots - 8);
      ctx.textAlign = 'left';
      curY += boldLineH;
    } else if (isTotalLine) {
      ctx.font = `900 ${boldFontSize}px ${fontFamily}`;
      ctx.fillText(line, 3, curY + 2, widthDots - 6);
      curY += boldLineH;
    } else {
      ctx.font = `700 ${normalFontSize}px ${fontFamily}`;
      ctx.fillText(line, 3, curY + 2, widthDots - 6);
      curY += normalLineH;
    }
  });

  // Pack RGBA image data into TSPL 1-bit monochrome bitmap (0 = black, 1 = white)
  const imgData = ctx.getImageData(0, 0, widthDots, totalHeightPx).data;
  const bitmapBytes = new Uint8Array(widthBytes * totalHeightPx);
  bitmapBytes.fill(0xff); // all white

  for (let y = 0; y < totalHeightPx; y++) {
    const rowOffset = y * widthBytes;
    const pixelRowStart = y * widthDots * 4;
    for (let x = 0; x < widthDots; x++) {
      const pIdx = pixelRowStart + x * 4;
      const r = imgData[pIdx];
      const g = imgData[pIdx + 1];
      const b = imgData[pIdx + 2];
      const lum = (r * 299 + g * 587 + b * 114) / 1000;
      if (lum < 185) {
        // Dark pixel -> clear bit (0 = black dot in TSPL BITMAP)
        bitmapBytes[rowOffset + (x >> 3)] &= ~(0x80 >> (x & 7));
      }
    }
  }

  // Top margin in dots (12mm = 96 dots)
  const topMarginDots = Math.max(0, Math.round(topMarginMm * 8));
  const extraPositiveFeedDots =
    bottomFeedMm > 0 ? Math.round(bottomFeedMm * 8) : 0;
  const totalLabelDots = topMarginDots + totalHeightPx + extraPositiveFeedDots;
  const heightMm = Math.max(20, Math.ceil(totalLabelDots / 8));

  // Keep header 100% identical to silent v2/v3 (NO SET TEAR / OFFSET / BLINE / CUTTER commands
  // which caused Rongta EP-420B to beep-beep-beep after print!)
  const headerStr =
    [
      `SIZE ${paperWidthMm} mm, ${heightMm} mm`,
      'GAP 0,0',
      `DIRECTION ${direction}`,
      `DENSITY ${density}`,
      'CLS',
    ].join('\r\n') +
    `\r\nBITMAP ${xOffset},${topMarginDots},${widthBytes},${totalHeightPx},0,`;

  // Optional BACKUP (pull back paper slightly after PRINT) ONLY when bottomFeedMm < 0
  const backupLine =
    bottomFeedMm < 0
      ? `BACKUP ${Math.min(120, Math.round(Math.abs(bottomFeedMm) * 8))}\r\n`
      : '';

  const footerStr = `\r\nPRINT 1,1\r\n${backupLine}`;

  const headerBytes = encodeAsciiBytes(headerStr);
  const footerBytes = encodeAsciiBytes(footerStr);
  const full = new Uint8Array(
    headerBytes.length + bitmapBytes.length + footerBytes.length
  );
  full.set(headerBytes, 0);
  full.set(bitmapBytes, headerBytes.length);
  full.set(footerBytes, headerBytes.length + bitmapBytes.length);

  emitDebugLog(
    'PRINT',
    `Rendered TSPL BITMAP 57mm [SILENT] (${widthDots}x${totalHeightPx}px, top=${topMarginMm}mm, bottom=${bottomFeedMm}mm, sizeH=${heightMm}mm)`,
    {
      widthBytes,
      heightPx: totalHeightPx,
      totalBytes: full.length,
      fontSize: normalFontSize,
      xOffset,
      topMarginMm,
      bottomFeedMm,
    }
  );

  return full;
}

export function buildReceiptBytesForCurrentProtocol(receiptText: string): Uint8Array {
  const st = blePrinter.getState();
  if (st.protocol === 'TSPL_CONTINUOUS_57MM') {
    return encodeTsplBitmapReceipt57mm(receiptText, {
      paperWidthMm: st.tsplPaperWidthMm,
      xOffsetDots: st.tsplXOffsetDots,
      topMarginMm: st.tsplTopMarginMm,
      bottomFeedMm: st.tsplBottomFeedMm,
      tearMode: st.tsplTearMode,
      direction: st.tsplDirection,
      density: st.tsplDensity,
    });
  }
  return encodeEscPosReceipt57mm(receiptText);
}

/**
 * Helper: pack an HTML5 canvas into TSPL2 1-bit monochrome bitmap bytes (0=black, 1=white).
 */
function canvasToTsplBitmapBytes(canvas: HTMLCanvasElement, threshold = 185): Uint8Array {
  const widthDots = canvas.width;
  const heightPx = canvas.height;
  const widthBytes = Math.ceil(widthDots / 8);
  const ctx = canvas.getContext('2d')!;
  const imgData = ctx.getImageData(0, 0, widthDots, heightPx).data;
  const out = new Uint8Array(widthBytes * heightPx);
  out.fill(0xff);

  for (let y = 0; y < heightPx; y++) {
    const rowOffset = y * widthBytes;
    const pixelRowStart = y * widthDots * 4;
    for (let x = 0; x < widthDots; x++) {
      const pIdx = pixelRowStart + x * 4;
      const lum =
        (imgData[pIdx] * 299 + imgData[pIdx + 1] * 587 + imgData[pIdx + 2] * 114) / 1000;
      if (lum < threshold) {
        out[rowOffset + (x >> 3)] &= ~(0x80 >> (x & 7));
      }
    }
  }
  return out;
}

export interface QrLabelRenderOptions {
  sku: string;
  title: string;
  variant?: string;
  storeName?: string;
  encryptedCode: string;
  priceText: string;
  layout?: LabelLayoutStyle;
  widthMm?: number;
  heightMm?: number;
  offsetX?: number;
  offsetY?: number;
}

/**
 * Draw crisp pixel-aligned 2D QR label (203 DPI: 30x20mm = 240x160 dots) onto any HTML5 Canvas.
 * Used for BOTH the live visual preview on tablet AND the exact 1-bit TSPL BITMAP sent to EP420-7825.
 */
export function renderQrLabelToCanvas(
  canvas: HTMLCanvasElement,
  opts: QrLabelRenderOptions
): { widthDots: number; heightDots: number; qrModules: number; cellPx: number } {
  const widthMm = opts.widthMm ?? 30;
  const heightMm = opts.heightMm ?? 20;
  const layout = opts.layout ?? 'BOUTIQUE_SPLIT';
  const offsetX = opts.offsetX ?? 0;
  const offsetY = opts.offsetY ?? 0;

  // Byte-aligned width for TSPL BITMAP (30mm -> 240 dots = 30 bytes)
  const widthDots = Math.floor((widthMm * 8) / 8) * 8;
  const heightDots = Math.round(heightMm * 8);

  canvas.width = widthDots;
  canvas.height = heightDots;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, widthDots, heightDots);

  const cleanSku = sanitizeForEscPos(opts.sku).replace(/"/g, '').trim() || 'KD01';
  const qr = QRCode.create(cleanSku, { errorCorrectionLevel: 'M' });
  const qrModules = qr.modules.size; // 21 for short SKU (Version 1 QR)

  const drawQrMatrix = (x0: number, y0: number, cellPx: number) => {
    ctx.fillStyle = '#000000';
    for (let r = 0; r < qrModules; r++) {
      for (let c = 0; c < qrModules; c++) {
        if (qr.modules.get(r, c)) {
          ctx.fillRect(x0 + c * cellPx, y0 + r * cellPx, cellPx, cellPx);
        }
      }
    }
  };

  const wrapLines = (
    text: string,
    maxWidth: number,
    maxLines: number
  ): string[] => {
    const words = text.trim().split(/\s+/);
    const out: string[] = [];
    let current = '';
    for (const w of words) {
      const test = current ? `${current} ${w}` : w;
      if (ctx.measureText(test).width <= maxWidth) {
        current = test;
      } else {
        if (current) out.push(current);
        current = w;
        if (out.length >= maxLines) break;
      }
    }
    if (current && out.length < maxLines) out.push(current);
    return out.slice(0, maxLines);
  };

  const sansFont = '"Inter", "Roboto", "Arial Black", "Arial", sans-serif';
  const monoFont = '"JetBrains Mono", "Roboto Mono", "Arial", sans-serif';

  // Single Boutique 2-Column Layout (Big 13mm QR on left, thick 2-line SKU+Bakul code below,
  // 2-line Product Name + Variant + BIG BOLD Retail Price on right)
  const leftColW = Math.floor(widthDots * 0.47); // ~112 dots on 240
  const maxQrBox = Math.min(leftColW - 8, heightDots - 50); // leaves 46+ dots below for thick 2-line code
  const cellPx = Math.max(2, Math.floor(maxQrBox / qrModules)); // 5px for 21x21 -> 105px!
  const qrDrawSize = qrModules * cellPx;
  const qrX = Math.floor((leftColW - qrDrawSize) / 2) + 2 + offsetX;
  const qrY = 4 + offsetY;

  drawQrMatrix(qrX, qrY, cellPx);

  // Thick, bold SKU & Bakul numeric code underneath QR — auto-wraps to 2 crisp lines if long or has '-'
  ctx.fillStyle = '#000000';
  ctx.strokeStyle = '#000000';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const rawCode = opts.encryptedCode.trim();
  let codeLines: string[];
  if (rawCode.includes('-')) {
    const dashIdx = rawCode.indexOf('-');
    codeLines = [rawCode.slice(0, dashIdx), rawCode.slice(dashIdx + 1)].filter(
      Boolean
    );
  } else if (rawCode.length > 7) {
    const mid = Math.ceil(rawCode.length / 2);
    codeLines = [rawCode.slice(0, mid), rawCode.slice(mid)];
  } else {
    codeLines = [rawCode];
  }

  const belowQrTop = qrY + qrDrawSize + 3;
  const belowQrH = Math.max(28, heightDots - belowQrTop - 2);
  const codeCenterX = qrX + qrDrawSize / 2;

  const drawThickText = (
    txt: string,
    x: number,
    y: number,
    maxW: number,
    strokeW = 0.85
  ) => {
    ctx.lineWidth = strokeW;
    ctx.lineJoin = 'round';
    ctx.strokeText(txt, x, y, maxW);
    ctx.fillText(txt, x, y, maxW);
  };

  if (codeLines.length >= 2) {
    const line1Font = Math.max(13, Math.min(16, Math.round(belowQrH * 0.36)));
    const line2Font = Math.max(14, Math.min(18, Math.round(belowQrH * 0.44)));
    ctx.font = `700 ${line1Font}px ${sansFont}`;
    ctx.fillText(
      codeLines[0],
      codeCenterX,
      belowQrTop + Math.round(belowQrH * 0.27),
      leftColW - 4
    );
    ctx.font = `700 ${line2Font}px ${monoFont}`;
    ctx.fillText(
      codeLines[1],
      codeCenterX,
      belowQrTop + Math.round(belowQrH * 0.76),
      leftColW - 4
    );
  } else {
    const singleFont = Math.max(14, Math.min(18, Math.round(belowQrH * 0.48)));
    ctx.font = `700 ${singleFont}px ${monoFont}`;
    ctx.fillText(
      codeLines[0],
      codeCenterX,
      belowQrTop + Math.round(belowQrH * 0.5),
      leftColW - 4
    );
  }

  // Right Column info
  const rightX = leftColW + 6 + offsetX;
  const rightW = widthDots - (leftColW + 12);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';

  // Product Name (up to 2 crisp wrapped lines)
  const nameFont = Math.max(13, Math.min(17, Math.round(heightDots * 0.10)));
  ctx.font = `800 ${nameFont}px ${sansFont}`;
  const nameLines = wrapLines(opts.title.toUpperCase(), rightW, 2);
  let curY = 8 + offsetY;
  const nameStep = Math.round(nameFont * 1.18);
  nameLines.forEach((ln) => {
    ctx.fillText(ln, rightX, curY, rightW);
    curY += nameStep;
  });

  // Variant line (e.g. M · Cream)
  if (opts.variant) {
    const varFont = Math.max(11, Math.min(14, Math.round(heightDots * 0.085)));
    ctx.font = `700 ${varFont}px ${sansFont}`;
    ctx.fillText(opts.variant, rightX, curY + 3, rightW);
    curY += varFont + 10;
  } else {
    curY += 6;
  }

  // Divider line
  const divY = Math.max(curY, Math.round(heightDots * 0.49) + offsetY);
  ctx.fillRect(rightX, divY, rightW, 2);

  // BIG BOLD Retail Price
  const priceFont = Math.max(18, Math.min(25, Math.round(heightDots * 0.155)));
  ctx.font = `900 ${priceFont}px ${sansFont}`;
  ctx.textBaseline = 'top';
  ctx.fillText(opts.priceText, rightX, divY + 8, rightW);

  // Brand footer aligned near bottom (customizable via labelBrand; omitted if left blank)
  const brandLabel = (opts.storeName ?? '').trim();
  if (brandLabel) {
    const storeFont = Math.max(10, Math.min(12, Math.round(heightDots * 0.075)));
    ctx.font = `800 ${storeFont}px ${sansFont}`;
    ctx.textBaseline = 'middle';
    ctx.fillText(
      brandLabel.toUpperCase(),
      rightX,
      heightDots - 14 + offsetY,
      rightW
    );
  }

  return { widthDots, heightDots, qrModules, cellPx };
}

/**
 * Full 1-bit TSPL BITMAP 2D QR sticker encoder (silent header, pixel-perfect QR modules @ 203 DPI).
 */
export function encodeTsplQrLabelBitmap(
  opts: QrLabelRenderOptions & {
    qty: number;
    gapMm?: number;
    direction?: 0 | 1;
    density?: number;
  }
): Uint8Array {
  const widthMm = opts.widthMm ?? 30;
  const heightMm = opts.heightMm ?? 20;
  const gapMm = opts.gapMm ?? 2;
  const direction = opts.direction ?? 1;
  const density = opts.density ?? 10;
  const qty = Math.max(1, Math.round(opts.qty || 1));

  const canvas = document.createElement('canvas');
  const { widthDots, heightDots, qrModules, cellPx } = renderQrLabelToCanvas(
    canvas,
    opts
  );
  const widthBytes = widthDots / 8;
  const bitmapBytes = canvasToTsplBitmapBytes(canvas, 170);

  const gapCmd = gapMm > 0 ? `GAP ${gapMm} mm,0 mm` : 'GAP 0,0';
  const headerStr =
    [
      `SIZE ${widthMm} mm, ${heightMm} mm`,
      gapCmd,
      `DIRECTION ${direction}`,
      `DENSITY ${density}`,
      'CLS',
    ].join('\r\n') + `\r\nBITMAP 0,0,${widthBytes},${heightDots},0,`;

  const footerStr = `\r\nPRINT 1,${qty}\r\n`;

  const headerBytes = encodeAsciiBytes(headerStr);
  const footerBytes = encodeAsciiBytes(footerStr);
  const full = new Uint8Array(
    headerBytes.length + bitmapBytes.length + footerBytes.length
  );
  full.set(headerBytes, 0);
  full.set(bitmapBytes, headerBytes.length);
  full.set(footerBytes, headerBytes.length + bitmapBytes.length);

  emitDebugLog(
    'PRINT',
    `Encoded 2D QR Label ${widthMm}x${heightMm}mm [${opts.layout ?? 'BOUTIQUE_SPLIT'}] (${opts.sku} x${qty}, QR ${qrModules}x${qrModules} @ ${cellPx}px)`,
    {
      sku: opts.sku,
      layout: opts.layout ?? 'BOUTIQUE_SPLIT',
      widthDots,
      heightDots,
      qrModules,
      cellPx,
      totalBytes: full.length,
    }
  );

  return full;
}

export function buildCalibrationReceiptText(storeName: string): string {
  const st = blePrinter.getState();
  return [
    center32(storeName.toUpperCase()),
    center32('TEST PRINT KERTAS 57mm'),
    '--------------------------------',
    '12345678901234567890123456789012',
    'Lebar: 32 karakter / baris',
    `Mode   : ${st.protocol === 'TSPL_CONTINUOUS_57MM' ? 'TSPL GAP 0,0' : 'ESC/POS'}`,
    `Printer: ${(st.deviceName || 'EP420-7825').slice(0, 23)}`,
    '--------------------------------',
    'Kardigan Rajut Crop (M)',
    '  1 x 85.000              85.000',
    '--------------------------------',
    'TOTAL BAYAR               85.000',
    '--------------------------------',
    center32('KONEKSI PRINTER 57mm OK!'),
  ].join('\n');
}

export const blePrinter = new UnifiedThermalPrinterManager();
