import {
  ConsignmentNote,
  Product,
  StockOpnameLog,
  SupplierPurchaseLog,
  Transaction,
} from '../types/pos';
import { emitDebugLog } from './bluetoothPrinter';

export type SyncOpType =
  | 'UPSERT_PRODUCT'
  | 'DELETE_PRODUCT'
  | 'BULK_SET_CATEGORY'
  | 'ADD_CATEGORY'
  | 'RENAME_CATEGORY'
  | 'DELETE_CATEGORY'
  | 'REORDER_CATEGORIES'
  | 'ADD_VARIANT'
  | 'RENAME_VARIANT'
  | 'DELETE_VARIANT'
  | 'ADD_SUPPLIER'
  | 'RENAME_SUPPLIER'
  | 'DELETE_SUPPLIER'
  | 'ADD_BAKUL'
  | 'RENAME_BAKUL'
  | 'DELETE_BAKUL'
  | 'KULAK'
  | 'STOCK_OPNAME'
  | 'SALE'
  | 'RETUR_ITEM'
  | 'SETTLE_CONSIGNMENT'
  | 'UPDATE_PINS'
  | 'UPDATE_STORE_PROFILE';

export interface SyncOperation {
  opId: string;
  type: SyncOpType;
  createdAt: number;
  summary: string;
  payload: Record<string, unknown>;
}

export interface SheetSnapshot {
  spreadsheetId?: string;
  sheetName?: string;
  products: Product[];
  categories?: string[];
  variants: string[];
  suppliers: string[];
  bakuls: string[];
  supplierLogs: SupplierPurchaseLog[];
  stockOpnameLogs?: StockOpnameLog[];
  transactions: Transaction[];
  consignments: ConsignmentNote[];
  pins?: {
    adminPin?: string;
    kasirPin?: string;
  };
  storeProfile?: {
    storeName?: string;
    storeAddress?: string;
    labelBrand?: string;
  };
}

export interface SyncStatusInfo {
  syncing: boolean;
  lastSyncedAt: string | null;
  lastError: string | null;
  deviceId: string;
  connected: boolean;
}

const DEVICE_ID_KEY = 'okipos_device_id_v1';
const SYNC_QUEUE_KEY = 'okipos_sync_queue_v1';

export function getOrCreateDeviceId(): string {
  try {
    const existing = localStorage.getItem(DEVICE_ID_KEY);
    if (existing) return existing;
    const id = `TAB-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
    localStorage.setItem(DEVICE_ID_KEY, id);
    return id;
  } catch {
    return 'TAB-01';
  }
}

export function createSyncOp(
  type: SyncOpType,
  summary: string,
  payload: Record<string, unknown>
): SyncOperation {
  const dev = getOrCreateDeviceId();
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return {
    opId: `${dev}-${Date.now()}-${rand}`,
    type,
    createdAt: Date.now(),
    summary,
    payload,
  };
}

export function loadSyncQueue(): SyncOperation[] {
  try {
    const raw = localStorage.getItem(SYNC_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveSyncQueue(ops: SyncOperation[]): void {
  try {
    localStorage.setItem(SYNC_QUEUE_KEY, JSON.stringify(ops));
  } catch {
    // ignore
  }
}

function formatSheetDate(raw: unknown): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  // Normalize raw JS Date strings coming back from Google Sheets (e.g. "Fri Dec 11 2026 02:35:00 GMT+0700 ...")
  if (/GMT[+-]\d{4}|^\d{4}-\d{2}-\d{2}T/.test(s)) {
    const d = new Date(s);
    if (!Number.isNaN(d.getTime())) {
      const dd = String(d.getDate()).padStart(2, '0');
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      const yyyy = d.getFullYear();
      const hh = String(d.getHours()).padStart(2, '0');
      const mi = String(d.getMinutes()).padStart(2, '0');
      return `${dd}/${mm}/${yyyy} ${hh}:${mi}`;
    }
  }
  return s;
}

function normalizeSnapshot(snapshot?: SheetSnapshot): SheetSnapshot | undefined {
  if (!snapshot) return undefined;
  return {
    ...snapshot,
    supplierLogs: (snapshot.supplierLogs || []).map((l) => ({
      ...l,
      tanggal: formatSheetDate(l.tanggal),
    })),
    stockOpnameLogs: (snapshot.stockOpnameLogs || []).map((o) => ({
      ...o,
      tanggal: formatSheetDate(o.tanggal),
    })),
    transactions: (snapshot.transactions || []).map((t) => ({
      ...t,
      waktu: formatSheetDate(t.waktu),
    })),
    consignments: (snapshot.consignments || []).map((c) => ({
      ...c,
      tanggalAmbil: formatSheetDate(c.tanggalAmbil),
      settledAt: c.settledAt ? formatSheetDate(c.settledAt) : undefined,
    })),
  };
}

export async function pullFromSheets(
  webAppUrl: string,
  token: string
): Promise<{ ok: boolean; snapshot?: SheetSnapshot; serverTime?: string; error?: string }> {
  const cleanUrl = webAppUrl.trim();
  if (!cleanUrl) return { ok: false, error: 'URL Web App Apps Script belum diisi' };

  const sep = cleanUrl.includes('?') ? '&' : '?';
  const url = `${cleanUrl}${sep}action=pull&token=${encodeURIComponent(token)}&_t=${Date.now()}`;
  const res = await fetch(url, { method: 'GET', redirect: 'follow' });
  const text = await res.text();
  try {
    const data = JSON.parse(text);
    if (data.snapshot) data.snapshot = normalizeSnapshot(data.snapshot);
    return data;
  } catch {
    return {
      ok: false,
      error: `Respon Apps Script bukan JSON (pastikan akses Web App = Anyone). Cuplikan: ${text.slice(0, 80)}`,
    };
  }
}

export async function pushOpsToSheets(
  webAppUrl: string,
  token: string,
  ops: SyncOperation[]
): Promise<{
  ok: boolean;
  appliedOps?: string[];
  skippedOps?: string[];
  snapshot?: SheetSnapshot;
  serverTime?: string;
  error?: string;
}> {
  const cleanUrl = webAppUrl.trim();
  if (!cleanUrl) return { ok: false, error: 'URL Web App Apps Script belum diisi' };

  emitDebugLog('SYS', `Pushing ${ops.length} sync op(s) to Google Sheets...`);
  const res = await fetch(cleanUrl, {
    method: 'POST',
    redirect: 'follow',
    // text/plain avoids CORS preflight on Google Apps Script Web Apps
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({
      action: 'push',
      token,
      deviceId: getOrCreateDeviceId(),
      ops,
    }),
  });
  const text = await res.text();
  try {
    const data = JSON.parse(text);
    if (data.snapshot) data.snapshot = normalizeSnapshot(data.snapshot);
    return data;
  } catch {
    return {
      ok: false,
      error: `Gagal parse respon push Apps Script: ${text.slice(0, 80)}`,
    };
  }
}

export async function bootstrapEmptySheet(
  webAppUrl: string,
  token: string,
  seed: {
    products: Product[];
    categories: string[];
    variants: string[];
    suppliers: string[];
    bakuls: string[];
  }
): Promise<{ ok: boolean; snapshot?: SheetSnapshot; serverTime?: string; error?: string }> {
  const cleanUrl = webAppUrl.trim();
  if (!cleanUrl) return { ok: false, error: 'URL Web App Apps Script belum diisi' };

  const res = await fetch(cleanUrl, {
    method: 'POST',
    redirect: 'follow',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({
      action: 'bootstrap',
      token,
      deviceId: getOrCreateDeviceId(),
      seed,
    }),
  });
  const text = await res.text();
  try {
    const data = JSON.parse(text);
    if (data.snapshot) data.snapshot = normalizeSnapshot(data.snapshot);
    return data;
  } catch {
    return {
      ok: false,
      error: `Gagal bootstrap Sheet: ${text.slice(0, 80)}`,
    };
  }
}

/**
 * Re-apply uncommitted local offline ops on top of a fresh server snapshot so
 * a tablet never loses its pending offline changes while pulling live sheet updates.
 */
export function mergePendingOpsOnSnapshot(
  snapshot: SheetSnapshot,
  pendingOps: SyncOperation[]
): SheetSnapshot {
  if (pendingOps.length === 0) return snapshot;

  const products = snapshot.products.map((p) => ({ ...p }));
  const categories = [...(snapshot.categories || [])];
  const variants = [...snapshot.variants];
  const suppliers = [...snapshot.suppliers];
  const bakuls = [...snapshot.bakuls];
  const supplierLogs = [...snapshot.supplierLogs];
  const stockOpnameLogs = [...(snapshot.stockOpnameLogs || [])];
  const transactions = [...snapshot.transactions];
  const consignments = snapshot.consignments.map((c) => ({
    ...c,
    items: c.items.map((i) => ({ ...i })),
  }));
  const pins = { ...(snapshot.pins || {}) };
  const storeProfile = { ...(snapshot.storeProfile || {}) };
  let sheetName = snapshot.sheetName;

  const addUnique = (arr: string[], val: string) => {
    const clean = val.trim();
    if (clean && !arr.some((x) => x.toLowerCase() === clean.toLowerCase())) {
      arr.push(clean);
    }
  };

  const renameInList = (arr: string[], oldVal: string, newVal: string) => {
    const cleanOld = oldVal.trim();
    const cleanNew = newVal.trim();
    if (!cleanOld || !cleanNew) return;
    const oldIdx = arr.findIndex((x) => x.toLowerCase() === cleanOld.toLowerCase());
    const dupIdx = arr.findIndex((x) => x.toLowerCase() === cleanNew.toLowerCase());
    if (oldIdx !== -1) {
      if (dupIdx !== -1 && dupIdx !== oldIdx) {
        arr.splice(oldIdx, 1);
      } else {
        arr[oldIdx] = cleanNew;
      }
    } else if (dupIdx === -1) {
      arr.push(cleanNew);
    }
  };

  const removeFromList = (arr: string[], val: string) => {
    const clean = val.trim();
    if (!clean) return;
    const idx = arr.findIndex((x) => x.toLowerCase() === clean.toLowerCase());
    if (idx !== -1) arr.splice(idx, 1);
  };

  for (const op of pendingOps) {
    const p = op.payload;
    if (op.type === 'ADD_CATEGORY') addUnique(categories, String(p.name || ''));
    if (op.type === 'RENAME_CATEGORY') {
      const oldName = String(p.oldName || '').trim();
      const newName = String(p.newName || '').trim();
      if (oldName && newName) {
        renameInList(categories, oldName, newName);
        for (const prod of products) {
          if (prod.category.toLowerCase() === oldName.toLowerCase()) {
            prod.category = newName;
          }
        }
      }
    }
    if (op.type === 'DELETE_CATEGORY') {
      const name = String(p.name || '').trim();
      const replacement = String(p.replacementCategory || '').trim();
      if (name) {
        removeFromList(categories, name);
        if (replacement) {
          addUnique(categories, replacement);
          for (const prod of products) {
            if (prod.category.toLowerCase() === name.toLowerCase()) {
              prod.category = replacement;
            }
          }
        }
      }
    }
    if (op.type === 'REORDER_CATEGORIES' && Array.isArray(p.categories)) {
      const ordered = (p.categories as unknown[])
        .map((x) => String(x || '').trim())
        .filter(Boolean);
      if (ordered.length > 0) {
        categories.splice(0, categories.length, ...ordered);
      }
    }
    if (op.type === 'ADD_VARIANT') addUnique(variants, String(p.name || ''));
    if (op.type === 'RENAME_VARIANT') {
      const oldName = String(p.oldName || '').trim();
      const newName = String(p.newName || '').trim();
      if (oldName && newName) {
        renameInList(variants, oldName, newName);
        for (const prod of products) {
          if (prod.variant.toLowerCase() === oldName.toLowerCase()) {
            prod.variant = newName;
          }
        }
      }
    }
    if (op.type === 'DELETE_VARIANT') {
      removeFromList(variants, String(p.name || ''));
    }
    if (op.type === 'ADD_SUPPLIER') addUnique(suppliers, String(p.name || ''));
    if (op.type === 'RENAME_SUPPLIER') {
      renameInList(suppliers, String(p.oldName || ''), String(p.newName || ''));
    }
    if (op.type === 'DELETE_SUPPLIER') {
      removeFromList(suppliers, String(p.name || ''));
    }
    if (op.type === 'ADD_BAKUL') addUnique(bakuls, String(p.name || ''));
    if (op.type === 'RENAME_BAKUL') {
      renameInList(bakuls, String(p.oldName || ''), String(p.newName || ''));
    }
    if (op.type === 'DELETE_BAKUL') {
      removeFromList(bakuls, String(p.name || ''));
    }
    if (op.type === 'DELETE_PRODUCT') {
      const sku = String(p.sku || '').trim().toUpperCase();
      if (sku) {
        const idx = products.findIndex((x) => x.sku.toUpperCase() === sku);
        if (idx !== -1) products.splice(idx, 1);
      }
    } else if (op.type === 'BULK_SET_CATEGORY') {
      const skus = Array.isArray(p.skus)
        ? new Set((p.skus as unknown[]).map((s) => String(s || '').trim().toUpperCase()))
        : new Set<string>();
      const nextCat = String(p.category || '').trim();
      if (nextCat && skus.size > 0) {
        addUnique(categories, nextCat);
        for (const prod of products) {
          if (skus.has(prod.sku.toUpperCase())) {
            prod.category = nextCat;
          }
        }
      }
    } else if (op.type === 'UPSERT_PRODUCT') {
      const prod = p as unknown as Product;
      const idx = products.findIndex(
        (x) => x.sku.toUpperCase() === prod.sku.toUpperCase()
      );
      if (idx === -1) {
        products.unshift({ ...prod });
      } else {
        products[idx] = {
          ...products[idx],
          name: prod.name,
          category: prod.category,
          variant: prod.variant,
          hargaKulak: prod.hargaKulak,
          hargaBakul: prod.hargaBakul,
          hargaEceran: prod.hargaEceran,
          barcode: prod.barcode ?? products[idx].barcode,
          swatchColor: prod.swatchColor || products[idx].swatchColor,
        };
      }
      if (prod.category) addUnique(categories, prod.category);
      if (prod.variant) addUnique(variants, prod.variant);
    } else if (op.type === 'KULAK') {
      const log = p as unknown as SupplierPurchaseLog;
      if (!supplierLogs.some((l) => l.idKulak === log.idKulak)) {
        supplierLogs.unshift(log);
        const prod = products.find((x) => x.sku === log.sku);
        if (prod) {
          prod.stock += log.qtyMasuk;
          prod.hargaKulak = log.hargaKulak;
        }
      }
      addUnique(suppliers, log.supplier);
    } else if (op.type === 'STOCK_OPNAME') {
      const entries = Array.isArray(p.entries)
        ? (p.entries as StockOpnameLog[])
        : [];
      for (const entry of entries) {
        if (!entry || !entry.idOpname) continue;
        if (!stockOpnameLogs.some((o) => o.idOpname === entry.idOpname)) {
          stockOpnameLogs.unshift(entry);
          const prod = products.find(
            (x) => x.sku.trim().toUpperCase() === String(entry.sku || '').trim().toUpperCase()
          );
          if (prod) {
            prod.stock = Math.max(0, prod.stock + (Number(entry.selisih) || 0));
          }
        }
      }
    } else if (op.type === 'SALE') {
      const trx = p.transaction as Transaction;
      const cons = p.consignment as ConsignmentNote | undefined;
      if (trx && !transactions.some((t) => t.noNota === trx.noNota)) {
        transactions.unshift({ ...trx, isSynced: false });
        for (const d of trx.details) {
          const prod = products.find((x) => x.sku === d.sku);
          if (prod) prod.stock = Math.max(0, prod.stock - d.qty);
        }
      }
      if (cons && !consignments.some((c) => c.idTitipan === cons.idTitipan)) {
        consignments.unshift(cons);
      }
      if (trx?.tipePembeli === 'BAKUL' && trx.namaBakul !== '-') {
        addUnique(bakuls, trx.namaBakul);
      }
    } else if (op.type === 'RETUR_ITEM') {
      const idTitipan = String(p.idTitipan || '').trim().toUpperCase();
      const sku = String(p.sku || '').trim().toUpperCase();
      const delta = Number(p.delta || 0);
      let note = consignments.find(
        (c) => c.idTitipan.trim().toUpperCase() === idTitipan
      );
      if (!note && p.noteSnapshot && typeof p.noteSnapshot === 'object') {
        const snap = p.noteSnapshot as ConsignmentNote;
        note = {
          ...snap,
          items: (snap.items || []).map((i) => ({ ...i })),
        };
        consignments.unshift(note);
      }
      if (note && note.status === 'AKTIF') {
        const item = note.items.find(
          (i) => i.sku.trim().toUpperCase() === sku
        );
        if (item) {
          const next = Math.min(item.qtyAmbil, Math.max(0, item.qtyRetur + delta));
          const diff = next - item.qtyRetur;
          item.qtyRetur = next;
          const prod = products.find((x) => x.sku.trim().toUpperCase() === sku);
          if (prod) prod.stock = Math.max(0, prod.stock + diff);
        }
      }
    } else if (op.type === 'SETTLE_CONSIGNMENT') {
      const idTitipan = String(p.idTitipan || '').trim().toUpperCase();
      const note = consignments.find(
        (c) => c.idTitipan.trim().toUpperCase() === idTitipan
      );
      if (note) {
        note.status = 'LUNAS';
        note.settledMethod = (p.method as 'CASH' | 'QRIS') || 'CASH';
        note.settledAt = String(p.settledAt || '');
      }
    } else if (op.type === 'UPDATE_PINS') {
      if (typeof p.adminPin === 'string' && /^\d{4}$/.test(p.adminPin)) {
        pins.adminPin = p.adminPin;
      }
      if (typeof p.kasirPin === 'string' && /^\d{4}$/.test(p.kasirPin)) {
        pins.kasirPin = p.kasirPin;
      }
    } else if (op.type === 'UPDATE_STORE_PROFILE') {
      if (typeof p.storeName === 'string' && p.storeName.trim()) {
        storeProfile.storeName = p.storeName.trim();
        sheetName = p.storeName.trim();
      }
      if (typeof p.storeAddress === 'string') storeProfile.storeAddress = p.storeAddress;
      if (typeof p.labelBrand === 'string') storeProfile.labelBrand = p.labelBrand;
    }
  }

  return {
    spreadsheetId: snapshot.spreadsheetId,
    sheetName,
    products,
    categories,
    variants,
    suppliers,
    bakuls,
    supplierLogs,
    stockOpnameLogs,
    transactions,
    consignments,
    pins,
    storeProfile,
  };
}

// ---------------------------------------------------------------------------
// Remote System_Log Troubleshooting Buffer (Batched & Offline-Resilient)
// ---------------------------------------------------------------------------

export interface SheetLogItem {
  waktu: string;
  deviceId: string;
  level: 'INFO' | 'WARN' | 'ERROR';
  category: string;
  message: string;
  detail?: unknown;
}

const SHEET_LOG_QUEUE_KEY = 'okipos_sheet_logs_v1';
const MAX_PENDING_LOGS = 60;

let logBuffer: SheetLogItem[] = loadLogBuffer();
let logFlushInFlight = false;

function loadLogBuffer(): SheetLogItem[] {
  try {
    const raw = localStorage.getItem(SHEET_LOG_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(-MAX_PENDING_LOGS) : [];
  } catch {
    return [];
  }
}

function persistLogBuffer(): void {
  try {
    localStorage.setItem(
      SHEET_LOG_QUEUE_KEY,
      JSON.stringify(logBuffer.slice(-MAX_PENDING_LOGS))
    );
  } catch {
    // ignore quota errors
  }
}

function nowJakartaTimestamp(): string {
  const d = new Date();
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${dd}/${mm}/${yyyy} ${hh}:${mi}:${ss}`;
}

export function queueSheetLog(
  level: SheetLogItem['level'],
  category: string,
  message: string,
  detail?: unknown
): void {
  logBuffer.push({
    waktu: nowJakartaTimestamp(),
    deviceId: getOrCreateDeviceId(),
    level,
    category: category.toUpperCase(),
    message: message.slice(0, 450),
    detail,
  });
  if (logBuffer.length > MAX_PENDING_LOGS) {
    logBuffer = logBuffer.slice(-MAX_PENDING_LOGS);
  }
  persistLogBuffer();
}

export function getPendingSheetLogCount(): number {
  return logBuffer.length;
}

export async function flushSheetLogs(
  webAppUrl: string,
  token: string
): Promise<{ ok: boolean; written?: number }> {
  const cleanUrl = webAppUrl.trim();
  if (!cleanUrl || logBuffer.length === 0 || logFlushInFlight) {
    return { ok: true, written: 0 };
  }

  logFlushInFlight = true;
  const batch = logBuffer.slice(0, 25);
  try {
    const res = await fetch(cleanUrl, {
      method: 'POST',
      redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: 'log',
        token,
        deviceId: getOrCreateDeviceId(),
        logs: batch,
      }),
    });
    const text = await res.text();
    const data = JSON.parse(text) as { ok?: boolean; writtenLogs?: number };
    if (data.ok) {
      logBuffer = logBuffer.slice(batch.length);
      persistLogBuffer();
      return { ok: true, written: data.writtenLogs ?? batch.length };
    }
    return { ok: false };
  } catch {
    // Keep logs in buffer to retry next cycle; never throw or loop errors
    return { ok: false };
  } finally {
    logFlushInFlight = false;
  }
}
