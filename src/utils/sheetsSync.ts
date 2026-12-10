import {
  ConsignmentNote,
  Product,
  SupplierPurchaseLog,
  Transaction,
} from '../types/pos';
import { emitDebugLog } from './bluetoothPrinter';

export type SyncOpType =
  | 'UPSERT_PRODUCT'
  | 'ADD_VARIANT'
  | 'ADD_SUPPLIER'
  | 'ADD_BAKUL'
  | 'KULAK'
  | 'SALE'
  | 'RETUR_ITEM'
  | 'SETTLE_CONSIGNMENT';

export interface SyncOperation {
  opId: string;
  type: SyncOpType;
  createdAt: number;
  summary: string;
  payload: Record<string, unknown>;
}

export interface SheetSnapshot {
  products: Product[];
  variants: string[];
  suppliers: string[];
  bakuls: string[];
  supplierLogs: SupplierPurchaseLog[];
  transactions: Transaction[];
  consignments: ConsignmentNote[];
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
  const variants = [...snapshot.variants];
  const suppliers = [...snapshot.suppliers];
  const bakuls = [...snapshot.bakuls];
  const supplierLogs = [...snapshot.supplierLogs];
  const transactions = [...snapshot.transactions];
  const consignments = snapshot.consignments.map((c) => ({
    ...c,
    items: c.items.map((i) => ({ ...i })),
  }));

  const addUnique = (arr: string[], val: string) => {
    const clean = val.trim();
    if (clean && !arr.some((x) => x.toLowerCase() === clean.toLowerCase())) {
      arr.push(clean);
    }
  };

  for (const op of pendingOps) {
    const p = op.payload;
    if (op.type === 'ADD_VARIANT') addUnique(variants, String(p.name || ''));
    if (op.type === 'ADD_SUPPLIER') addUnique(suppliers, String(p.name || ''));
    if (op.type === 'ADD_BAKUL') addUnique(bakuls, String(p.name || ''));
    if (op.type === 'UPSERT_PRODUCT') {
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
      const idTitipan = String(p.idTitipan || '');
      const sku = String(p.sku || '');
      const delta = Number(p.delta || 0);
      const note = consignments.find((c) => c.idTitipan === idTitipan);
      if (note && note.status === 'AKTIF') {
        const item = note.items.find((i) => i.sku === sku);
        if (item) {
          const next = Math.min(item.qtyAmbil, Math.max(0, item.qtyRetur + delta));
          const diff = next - item.qtyRetur;
          item.qtyRetur = next;
          const prod = products.find((x) => x.sku === sku);
          if (prod) prod.stock = Math.max(0, prod.stock + diff);
        }
      }
    } else if (op.type === 'SETTLE_CONSIGNMENT') {
      const idTitipan = String(p.idTitipan || '');
      const note = consignments.find((c) => c.idTitipan === idTitipan);
      if (note) {
        note.status = 'LUNAS';
        note.settledMethod = (p.method as 'CASH' | 'QRIS') || 'CASH';
        note.settledAt = String(p.settledAt || '');
      }
    }
  }

  return {
    products,
    variants,
    suppliers,
    bakuls,
    supplierLogs,
    transactions,
    consignments,
  };
}
