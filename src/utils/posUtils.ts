import {
  BakulCodeConfig,
  CartItem,
  ConsignmentNote,
  EncryptionMap,
  Product,
  Transaction,
} from '../types/pos';

export function formatRupiah(amount: number, withPrefix = true): string {
  const isNeg = amount < 0;
  const abs = Math.round(Math.abs(amount));
  const formatted = abs.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const sign = isNeg ? '-' : '';
  return withPrefix ? `${sign}Rp${formatted}` : `${sign}${formatted}`;
}

export function formatRupiahSpaced(amount: number): string {
  const isNeg = amount < 0;
  const abs = Math.round(Math.abs(amount));
  const formatted = abs.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${isNeg ? '-' : ''}Rp ${formatted}`;
}

const DEFAULT_BAKUL_CODE: BakulCodeConfig = {
  mode: 'AUTO_SKU',
  salt: 17,
  fixedFront: '4',
  fixedBack: '2',
};

/**
 * Numeric Decoy Bakul Price Coding (Opsi 1):
 * Format: [1 decoy digit][3-digit Bakul price in thousands][1 decoy digit]
 * Example: Rp 65.000 -> "065" -> "40652" (ignore first & last digit -> 065 = 65rb)
 * Example: Rp 115.000 -> "115" -> "71154" (ignore first & last digit -> 115 = 115rb)
 */
export function encryptBakulPrice(
  hargaBakul: number,
  configOrLegacy?: BakulCodeConfig | EncryptionMap,
  skuSeed = 'KD01'
): string {
  const cfg: BakulCodeConfig =
    configOrLegacy && 'mode' in configOrLegacy
      ? (configOrLegacy as BakulCodeConfig)
      : DEFAULT_BAKUL_CODE;

  const thousands = Math.max(0, Math.floor(hargaBakul / 1000));
  const priceDigits = String(thousands).padStart(3, '0');

  if (cfg.mode === 'FIXED_DECOY') {
    const f = /^[1-9]$/.test(cfg.fixedFront) ? cfg.fixedFront : '4';
    const b = /^[1-9]$/.test(cfg.fixedBack) ? cfg.fixedBack : '2';
    return `${f}${priceDigits}${b}`;
  }

  // Deterministic per-SKU decoy digits (1..9) so two items with the same Bakul price look distinct
  const cleanSeed = (skuSeed || 'OK01').toUpperCase();
  let h1 = (cfg.salt || 17) * 31;
  let h2 = (cfg.salt || 17) * 17 + 7;
  for (let i = 0; i < cleanSeed.length; i++) {
    const ch = cleanSeed.charCodeAt(i);
    h1 = (h1 * 33 + ch) % 9973;
    h2 = (h2 * 19 + ch * (i + 3)) % 9967;
  }
  const frontDigit = String((Math.abs(h1) % 9) + 1);
  const backDigit = String((Math.abs(h2) % 9) + 1);
  return `${frontDigit}${priceDigits}${backDigit}`;
}

export function getFullEncryptedSku(
  product: Pick<Product, 'sku' | 'hargaBakul'>,
  configOrLegacy?: BakulCodeConfig | EncryptionMap
): string {
  return `${product.sku}-${encryptBakulPrice(
    product.hargaBakul,
    configOrLegacy,
    product.sku
  )}`;
}

export interface DiscountViolation {
  sku: string;
  name: string;
  hargaEceran: number;
  hargaBakul: number;
  effectiveUnitPrice: number;
}

export interface DiscountValidationResult {
  valid: boolean;
  message: string;
  violations: DiscountViolation[];
}

/**
 * PRD 3.2 Validation Rule:
 * Harga Satuan Akhir Eceran > Harga Bakul
 * (Strictly greater than Harga Bakul; equal or below is blocked unless Admin PIN override)
 */
export function validateRetailDiscounts(
  cart: CartItem[],
  billDiscount: number
): DiscountValidationResult {
  if (cart.length === 0) {
    return { valid: true, message: '', violations: [] };
  }

  const subtotalAfterItemDiscounts = cart.reduce(
    (sum, item) =>
      sum + Math.max(0, item.product.hargaEceran - item.itemDiscountPerUnit) * item.qty,
    0
  );

  const violations: DiscountViolation[] = [];

  for (const item of cart) {
    const unitAfterItemDisc =
      item.product.hargaEceran - item.itemDiscountPerUnit;
    const itemLineTotal = Math.max(0, unitAfterItemDisc) * item.qty;
    const lineShare =
      subtotalAfterItemDiscounts > 0
        ? itemLineTotal / subtotalAfterItemDiscounts
        : 0;
    const proportionalBillDiscPerUnit =
      item.qty > 0 ? (billDiscount * lineShare) / item.qty : 0;
    const effectiveUnitPrice = Math.floor(
      unitAfterItemDisc - proportionalBillDiscPerUnit
    );

    if (effectiveUnitPrice <= item.product.hargaBakul) {
      violations.push({
        sku: item.product.sku,
        name: item.product.name,
        hargaEceran: item.product.hargaEceran,
        hargaBakul: item.product.hargaBakul,
        effectiveUnitPrice,
      });
    }
  }

  if (violations.length > 0) {
    return {
      valid: false,
      message:
        'Potongan melebihi batas! Harga eceran tidak boleh sama atau di bawah harga bakul.',
      violations,
    };
  }

  return { valid: true, message: '', violations: [] };
}

export function calcConsignmentTotals(note: ConsignmentNote) {
  let totalAmbil = 0;
  let totalRetur = 0;
  let qtyAmbilTotal = 0;
  let qtyReturTotal = 0;
  let qtyLakuTotal = 0;
  let totalHppLaku = 0;

  for (const item of note.items) {
    const qtyLaku = Math.max(0, item.qtyAmbil - item.qtyRetur);
    totalAmbil += item.qtyAmbil * item.hargaBakul;
    totalRetur += item.qtyRetur * item.hargaBakul;
    qtyAmbilTotal += item.qtyAmbil;
    qtyReturTotal += item.qtyRetur;
    qtyLakuTotal += qtyLaku;
    totalHppLaku += qtyLaku * item.hargaKulak;
  }

  const totalLakuValue = totalAmbil - totalRetur;
  const sisaTagihan = Math.max(0, totalAmbil - totalRetur - note.dpAmount);
  const labaLaku = totalLakuValue - totalHppLaku;

  return {
    totalAmbil,
    totalRetur,
    totalLakuValue,
    sisaTagihan,
    qtyAmbilTotal,
    qtyReturTotal,
    qtyLakuTotal,
    totalHppLaku,
    labaLaku,
  };
}

// ==========================================
// ESC/POS 58mm Receipt Formatter (32 chars)
// ==========================================
const WIDTH = 32;

function centerLine(text: string): string {
  const clean = text.slice(0, WIDTH);
  const pad = Math.max(0, Math.floor((WIDTH - clean.length) / 2));
  return ' '.repeat(pad) + clean;
}

function twoCol(left: string, right: string): string {
  const r = right.slice(0, WIDTH);
  const maxLeft = Math.max(0, WIDTH - r.length - 1);
  const l = left.slice(0, maxLeft);
  const spaces = Math.max(1, WIDTH - l.length - r.length);
  return l + ' '.repeat(spaces) + r;
}

function divider(): string {
  return '-'.repeat(WIDTH);
}

export function buildThermalReceipt58mm(
  trx: Transaction,
  storeName: string,
  storeAddress: string
): string {
  const lines: string[] = [];
  lines.push(centerLine(storeName.toUpperCase()));
  lines.push(centerLine(storeAddress));
  lines.push(divider());
  lines.push(`Nota : ${trx.noNota}`);
  lines.push(`Tgl  : ${trx.waktu}`);
  lines.push(`Kasir: ${trx.kasir} | Tipe: ${trx.tipePembeli}`);
  if (trx.tipePembeli === 'BAKUL' && trx.namaBakul) {
    lines.push(`Bakul: ${trx.namaBakul}`);
  }
  lines.push(divider());

  for (const item of trx.details) {
    const title = `${item.namaBaju} (${item.variant.split(' ')[0]})`.slice(0, WIDTH);
    lines.push(title);
    const qtyPrice = `  ${item.qty} x ${formatRupiah(item.hargaTerjadi, false)}`;
    const lineSub = formatRupiah(item.subtotalItem, false);
    lines.push(twoCol(qtyPrice, lineSub));
  }

  lines.push(divider());
  lines.push(twoCol('Subtotal', formatRupiah(trx.subtotal, false)));
  if (trx.potongNota > 0) {
    lines.push(
      twoCol(
        trx.adminOverride ? 'Potong Nota*' : 'Potong Nota',
        `-${formatRupiah(trx.potongNota, false)}`
      )
    );
  }
  lines.push(twoCol('TOTAL BAYAR', formatRupiah(trx.totalAkhir, false)));
  lines.push(divider());

  if (trx.metodeBayar === 'QRIS') {
    lines.push('Metode : QRIS (GoPay)');
    lines.push('Status : LUNAS');
  } else if (trx.metodeBayar === 'CASH') {
    lines.push('Metode : TUNAI / CASH');
    if (trx.cashReceived !== undefined) {
      lines.push(twoCol('Tunai', formatRupiah(trx.cashReceived, false)));
      lines.push(twoCol('Kembali', formatRupiah(trx.changeAmount || 0, false)));
    }
    lines.push('Status : LUNAS');
  } else {
    lines.push('Metode : TITIP / KONSINYASI');
    if (trx.cashReceived && trx.cashReceived > 0) {
      lines.push(twoCol('DP Awal', formatRupiah(trx.cashReceived, false)));
      lines.push(
        twoCol(
          'Sisa Tagihan',
          formatRupiah(Math.max(0, trx.totalAkhir - trx.cashReceived), false)
        )
      );
    } else {
      lines.push(twoCol('Sisa Tagihan', formatRupiah(trx.totalAkhir, false)));
    }
    lines.push('Status : TITIPAN AKTIF');
  }

  lines.push(divider());
  if (trx.metodeBayar === 'TITIP_BAKUL') {
    lines.push(centerLine('Nota Konsinyasi Bakul'));
    lines.push(centerLine('Simpan untuk Retur/Pelunasan'));
  } else {
    lines.push(centerLine('Terima Kasih Sudah Berbelanja'));
  }

  return lines.join('\n');
}

export function buildConsignmentSettlementReceipt58mm(
  note: ConsignmentNote,
  kasirName: string,
  storeName: string,
  storeAddress: string
): string {
  const totals = calcConsignmentTotals(note);
  const lines: string[] = [];
  lines.push(centerLine(storeName.toUpperCase()));
  lines.push(centerLine(storeAddress));
  lines.push(divider());
  lines.push(centerLine('NOTA RETUR & PELUNASAN BAKUL'));
  lines.push(divider());
  lines.push(`ID   : ${note.idTitipan}`);
  lines.push(`Asal : ${note.noNotaAsal}`);
  lines.push(`Bakul: ${note.namaBakul}`);
  lines.push(`Kasir: ${kasirName}`);
  lines.push(divider());

  for (const item of note.items) {
    const laku = Math.max(0, item.qtyAmbil - item.qtyRetur);
    lines.push(`${item.namaBaju}`.slice(0, WIDTH));
    lines.push(
      twoCol(
        `  A:${item.qtyAmbil} R:${item.qtyRetur} L:${laku}`,
        formatRupiah(laku * item.hargaBakul, false)
      )
    );
  }

  lines.push(divider());
  lines.push(twoCol('Total Ambil Awal', formatRupiah(totals.totalAmbil, false)));
  lines.push(twoCol('Potong Retur', `-${formatRupiah(totals.totalRetur, false)}`));
  if (note.dpAmount > 0) {
    lines.push(twoCol('DP Terbayar', `-${formatRupiah(note.dpAmount, false)}`));
  }
  lines.push(twoCol('SISA TAGIHAN', formatRupiah(totals.sisaTagihan, false)));
  lines.push(divider());
  lines.push(
    `Metode : ${
      note.settledMethod === 'QRIS'
        ? 'QRIS (GoPay)'
        : note.settledMethod === 'CASH'
        ? 'TUNAI / CASH'
        : 'BELUM LUNAS'
    }`
  );
  lines.push(`Status : ${note.status}`);
  lines.push(divider());
  lines.push(centerLine('Terima Kasih - Toko Baju Okinara'));
  return lines.join('\n');
}

// ==========================================
// TSPL 30x20mm Label Command Generator
// ==========================================
export function buildTsplCommand(
  product: Product,
  bakulCode: BakulCodeConfig | EncryptionMap,
  qty: number
): string {
  const shortTitle = `${product.name.toUpperCase().slice(0, 15)} - ${
    product.variant.split(' ')[0].toUpperCase()
  }`;
  const encryptedSku = getFullEncryptedSku(product, bakulCode);
  const priceText = formatRupiah(product.hargaEceran, true);

  return [
    'SIZE 30 mm, 20 mm',
    'GAP 2 mm, 0 mm',
    'DIRECTION 1',
    'CLS',
    `TEXT 12,10,"1",0,1,1,"${shortTitle}"`,
    `BARCODE 12,35,"128",65,0,0,2,2,"${product.sku}"`,
    `TEXT 12,115,"2",0,1,1,"${encryptedSku}"`,
    `TEXT 125,112,"2",0,1,1,"${priceText}"`,
    `PRINT 1,${Math.max(1, qty)}`,
  ].join('\n');
}

/**
 * Generates deterministic Code128-like bar widths for SVG rendering of SKU barcodes
 */
export function generateBarcodeBars(code: string): number[] {
  const bars: number[] = [2, 1, 2, 2, 1, 2]; // start guard
  for (let i = 0; i < code.length; i++) {
    const ch = code.charCodeAt(i);
    const p1 = (ch % 3) + 1;
    const p2 = ((ch >> 2) % 2) + 1;
    const p3 = ((ch >> 3) % 3) + 1;
    const p4 = ((ch >> 1) % 2) + 1;
    bars.push(p1, p2, p3, p4);
  }
  bars.push(2, 3, 1, 1, 1, 2); // stop guard
  return bars;
}

export function formatIndonesianDateTime(date = new Date()): string {
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const yyyy = date.getFullYear();
  const hh = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  return `${dd}/${mm}/${yyyy} ${hh}:${min}`;
}

export function generateNotaNumber(existingCount: number): string {
  const now = new Date();
  const yy = String(now.getFullYear()).slice(-2);
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const seq = String(existingCount + 1).padStart(3, '0');
  return `TRX-${yy}${mm}${dd}-${seq}`;
}

/**
 * Auto-generate a short, unique SKU code directly from a product name.
 * Examples:
 * - "Kardigan Rajut Crop" -> prefix "KR" -> "KR01" (or "KR02" if "KR01" exists)
 * - "Blouse Linen" -> "BL01"
 * - "Gamis" -> "GM01"
 */
export function generateAutoSkuFromName(
  productName: string,
  existingProducts: Pick<Product, 'sku'>[]
): string {
  const cleaned = productName
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, ' ')
    .trim();
  const words = cleaned.split(/\s+/).filter(Boolean);

  let prefix = 'BJ';
  if (words.length >= 2) {
    prefix = `${words[0][0]}${words[1][0]}`;
  } else if (words.length === 1) {
    const w = words[0];
    // Pick first letter + first consonant after index 0 (or 2nd letter)
    const consonant = w.slice(1).match(/[BCDFGHJKLMNPQRSTVWXYZ]/)?.[0];
    prefix = `${w[0]}${consonant || w[1] || 'X'}`;
  }

  const used = new Set(existingProducts.map((p) => p.sku.toUpperCase()));
  let seq = 1;
  while (seq < 999) {
    const candidate = `${prefix}${String(seq).padStart(2, '0')}`;
    if (!used.has(candidate)) return candidate;
    seq++;
  }
  return `${prefix}${Date.now().toString().slice(-3)}`;
}
