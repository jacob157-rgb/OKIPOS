export type UserRole = 'admin' | 'kasir';

export interface UserSession {
  role: UserRole;
  name: string;
  pin: string;
}

export type ProductCategory =
  | 'Daleman'
  | 'Luaran'
  | 'Atasan'
  | 'Bawahan/Celana/Rok'
  | 'Setelan';

export interface Product {
  sku: string;
  barcode?: string; // Optional external physical barcode (EAN-13 / Code128) bound to this SKU
  name: string;
  category: ProductCategory;
  variant: string; // e.g., "M - Cream", "All Size - Hitam"
  stock: number;
  hargaKulak: number; // HPP - Hidden from Kasir
  hargaBakul: number; // Reseller price
  hargaEceran: number; // End customer price
  daysSinceLastSale: number; // Used for Slow Moving analytics
  swatchColor: string; // Visual fabric color accent
}

export type BuyerType = 'ECERAN' | 'BAKUL';
export type PaymentMethod = 'CASH' | 'QRIS' | 'TITIP_BAKUL';

export interface CartItem {
  product: Product;
  qty: number;
  itemDiscountPerUnit: number; // Only applicable in ECERAN mode
}

export interface TransactionDetail {
  noNota: string;
  sku: string;
  namaBaju: string;
  variant: string;
  qty: number;
  hargaTerjadi: number;
  subtotalItem: number;
  hppItem: number;
  labaItem: number;
}

export interface Transaction {
  noNota: string;
  waktu: string; // ISO or formatted display timestamp
  timestampMs: number;
  kasir: string;
  tipePembeli: BuyerType;
  namaBakul: string;
  metodeBayar: PaymentMethod;
  subtotal: number;
  potongNota: number;
  totalAkhir: number;
  totalHpp: number;
  labaBersih: number;
  cashReceived?: number;
  changeAmount?: number;
  adminOverride?: boolean;
  isSynced: boolean;
  details: TransactionDetail[];
}

export interface ConsignmentItem {
  sku: string;
  namaBaju: string;
  variant: string;
  qtyAmbil: number;
  qtyRetur: number;
  hargaBakul: number;
  hargaKulak: number;
}

export interface ConsignmentNote {
  idTitipan: string;
  noNotaAsal: string;
  tanggalAmbil: string;
  namaBakul: string;
  dpAmount: number;
  status: 'AKTIF' | 'LUNAS';
  settledMethod?: 'CASH' | 'QRIS';
  settledAt?: string;
  items: ConsignmentItem[];
}

export interface SupplierPurchaseLog {
  idKulak: string;
  tanggal: string;
  supplier: string;
  sku: string;
  namaBaju: string;
  qtyMasuk: number;
  hargaKulak: number;
  totalModal: number;
}

export interface StockOpnameLog {
  idOpname: string;
  tanggal: string;
  petugas: string;
  sku: string;
  namaBaju: string;
  variant: string;
  stokSistem: number;
  stokFisik: number;
  selisih: number; // stokFisik - stokSistem
  nilaiSelisih: number; // selisih * hargaKulak
  catatan: string;
}

export type EncryptionMap = Record<string, string>; // Legacy map kept for compatibility

export interface BakulCodeConfig {
  mode: 'AUTO_SKU' | 'FIXED_DECOY';
  salt: number; // 1..99 — shifts auto decoy digits per SKU
  fixedFront: string; // '1'..'9'
  fixedBack: string; // '1'..'9'
}

export interface BluetoothDeviceProfile {
  name: string;
  macAddress: string;
  connected: boolean;
  type: 'HID_SCANNER' | 'RECEIPT_58MM' | 'LABEL_30X20';
  paperSpec: string;
}

export interface AppConfig {
  storeName: string;
  storeAddress: string;
  labelBrand: string;
  adminPin: string;
  kasirPin: string;
  spreadsheetId: string;
  syncWebAppUrl: string; // Google Apps Script Web App URL for 2-way atomic sync
  syncToken: string;
  isOnline: boolean;
  encryptionMap: EncryptionMap;
  bakulCode: BakulCodeConfig;
  devices: {
    scanner: BluetoothDeviceProfile;
    receiptPrinter: BluetoothDeviceProfile;
    labelPrinter: BluetoothDeviceProfile;
  };
}

export type NavTab =
  | 'pos'
  | 'retur'
  | 'stock'
  | 'labels'
  | 'analytics'
  | 'settings';
