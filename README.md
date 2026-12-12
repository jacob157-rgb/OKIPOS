<div align="center">

# 🛍️ OKIPOS

**Aplikasi Kasir Tablet Android (POS), Manajemen Stok 3 Tingkat Harga, Konsinyasi Bakul, Cetak Struk 57mm & Label QR 30×20mm (Bluetooth SPP), serta Sinkronisasi 2-Arah Google Sheets**

![Version](https://img.shields.io/badge/version-1.2.2-e11d48?style=flat-square)
![Platform](https://img.shields.io/badge/platform-Android%20Tablet%20(Landscape)-0f172a?style=flat-square)
![Stack](https://img.shields.io/badge/stack-React%2019%20%C2%B7%20Vite%206%20%C2%B7%20Tailwind%204%20%C2%B7%20Android%20SPP-0284c7?style=flat-square)
![Sync](https://img.shields.io/badge/sync-Google%20Sheets%202--Way%20Atomic-059669?style=flat-square)

</div>

---

## ✨ Fitur Utama

- **Kasir Tablet Landscape (End Customer & Bakul/Reseller)**
  - Mendukung 3 tingkat harga otomatis: **Harga Kulak (HPP)**, **Harga Bakul**, dan **Harga Eceran**.
  - Proteksi diskon kasir otomatis (harga akhir eceran tidak boleh di bawah harga bakul tanpa **PIN Override Admin**).
  - Pembayaran **Cash**, **QRIS Spiker**, dan **Titip/Konsinyasi Bakul** (dengan DP opsional).
- **Retur & Pelunasan Konsinyasi Bakul**
  - Catat barang retur per SKU dari nota titipan aktif → stok di `Master_Produk` otomatis bertambah kembali.
  - Hitung sisa tagihan lunas (terjual − DP) dan cetak nota pelunasan 57mm.
- **Admin Master Stok, Auto-SKU & Master Data**
  - **Auto-SKU otomatis** dari nama baju (contoh: `Kardigan Rajut Crop` → `KR13`).
  - Edit produk (nama, kategori, varian, harga Kulak/Bakul/Eceran) tanpa menimpa perubahan stok kasir.
  - Tambah & kelola **Master Varian**, **Master Supplier**, dan **Master Bakul** langsung dari aplikasi.
  - **Sandi Angka Harga Bakul** tersembunyi pada SKU label (format 5 digit umpan, contoh `KD01-60652` → harga bakul `65rb`).
- **Native Android Classic Bluetooth SPP (Zero Driver Tambahan)**
  - **Printer Struk 57mm Continuous** (`TSPL2 1-bit BITMAP`, bebas beep error, margin atas/bawah presisi).
  - **Printer Label Stiker 30×20mm** (layout **2 Kolom Butik**: QR Code 2D 13×13mm di kiri + SKU & kode bakul 2 baris di bawahnya, nama barang + varian + harga eceran besar di kanan).
  - **Barcode Scanner Bluetooth HID** real-time langsung scan ke keranjang POS & Retur.
- **Sinkronisasi 2-Arah Google Sheets + Anti Konkurensi (Multi-Tablet)**
  - Dirancang untuk **2 tablet bersamaan** (1 Tab Admin + 1 Tab Kasir) + **1 Google Spreadsheet bersama**.
  - Menggunakan `LockService.getDocumentLock()`, deduplikasi `opId` idempoten (`_Sync_Ops`), dan **atomic stock delta (`+/-`)** sehingga penjualan bersamaan, kulak masuk, dan edit manual di Google Sheet tidak saling menimpa.
  - **Offline-First Queue**: saat internet putus, transaksi tetap jalan dan otomatis terkirim saat online kembali.
- **Keamanan Akun & Ganti PIN 2-Arah**
  - Akun **Kasir** & **Admin** terpisah (HPP & Laba Bersih tersembunyi untuk Kasir), lengkap dengan fitur **Ganti PIN** di tab **Perangkat** yang tersinkronisasi antar tablet (`_App_Config`).
  - Riwayat transaksi kasir dengan tombol **Print Ulang Struk 57mm** tanpa menampilkan HPP/Laba.
- **Auto-Update dari GitHub Releases**
  - Aplikasi otomatis mengecek rilis terbaru di [`jacob157-rgb/OKIPOS/releases`](https://github.com/jacob157-rgb/OKIPOS/releases), mengunduh APK terbaru langsung di dalam aplikasi, dan membuka installer Android dalam 1 klik.
- **Remote Troubleshooting (`System_Log`)**
  - Error aplikasi, status printer Bluetooth SPP, login, & sinkronisasi otomatis dicatat ke worksheet `System_Log` di Google Sheets.

> 📘 **Baru pertama kali setup?** Baca panduan lengkap mulai dari 0 (dari install APK pertama, setup Google Sheets + Apps Script, auto-ganti nama toko dari nama Sheet, sampai 4 GitHub Secrets khusus Auto-Update) di **[`docs/TUTORIAL_DARI_NOL.md`](docs/TUTORIAL_DARI_NOL.md)**.

---

## 📸 Preview Tampilan Aplikasi

### 1. Login PIN (Kasir & Admin)
![Login PIN](docs/screenshots/01-login-pin.png)

### 2. Layar Kasir POS Tablet (Eceran, Bakul & Keranjang Real-Time)
![Kasir POS](docs/screenshots/02-kasir-pos.png)

### 3. Konsinyasi & Retur Bakul
![Retur Bakul](docs/screenshots/03-retur-bakul.png)

### 4. Master Stok, Kulak Supplier & Master Data (Varian / Supplier / Bakul)
![Master Stok](docs/screenshots/04-master-stok.png)

### 5. Cetak Massal Label Stiker QR 30×20mm
![Cetak Label QR 30x20mm](docs/screenshots/05-label-qr-30x20.png)

### 6. Analitik Penjualan & Laba Bersih (Khusus Admin)
![Analitik](docs/screenshots/06-analitik.png)

### 7. Pengaturan Perangkat Bluetooth, Sync 2-Arah Google Sheets & Auto-Update
![Perangkat dan Sync](docs/screenshots/07-perangkat-sync.png)

---

## 🔄 Setup Sinkronisasi 2-Arah Google Sheets

1. Buat **Google Spreadsheet** baru lalu beri **nama file Spreadsheet sesuai Nama Toko Anda** *(ganti nama file Google Sheet otomatis mengubah Nama Toko di semua tablet dalam ~8 detik!)*.
2. Klik menu **Extensions → Apps Script**.
3. Hapus isi editor bawaan, salin seluruh kode dari [`google-apps-script/Code.gs`](google-apps-script/Code.gs), ubah `SYNC_TOKEN` ke token rahasia Anda, lalu klik **Save**.
4. Klik **Deploy → New deployment**:
   - **Type**: `Web app`
   - **Execute as**: `Me`
   - **Who has access**: `Anyone`
5. Salin **Web App URL** (`https://script.google.com/macros/s/.../exec`), buka OKIPOS → tab **Perangkat**, lalu tempel **URL Web App** & **Sync Token** pada **kedua tablet** (Tab Admin & Tab Kasir). **ID Sheet** & **Nama Toko** akan otomatis terisi!
6. Tekan tombol **Isi Sheet Awal** satu kali (hanya saat spreadsheet masih kosong) untuk otomatis membuat 11 worksheet (`Master_Produk`, `Master_Varian`, `Master_Supplier`, `Master_Bakul`, `Kulak_Supplier`, `Transaksi`, `Detail_Transaksi`, `Konsinyasi_Bakul`, `_Sync_Ops`, `_App_Config`, `System_Log`).

> Edit nama file Spreadsheet, nama baju, harga, atau stok langsung di Google Sheet akan otomatis masuk ke semua tablet dalam ~8 detik, dan setiap transaksi/edit di tablet langsung masuk ke Sheet secara atomik.
> **Keamanan:** Kredensial Spreadsheet cukup disimpan lokal di tab **Perangkat** pada tablet (tidak pernah disimpan di GitHub Secrets maupun tertanam di APK rilis).

---

## 🚀 Pengembangan Lokal & Build APK

### Jalankan Mode Web Dev
```bash
npm install
npm run dev
```

### Build Bundle Produksi & Android APK
```bash
npm run build
# Salin dist/ ke android/app/src/main/assets/www/
cd android
gradle assembleDebug --no-daemon
```
Hasil APK berada di `android/app/build/outputs/apk/debug/app-debug.apk`.

---

## 📦 Cara Rilis & Auto-Update via GitHub Releases

Repository ini sudah dilengkapi GitHub Actions workflow [`.github/workflows/release-apk.yml`](.github/workflows/release-apk.yml). Cukup pasang **4 GitHub Secrets signing keystore** (`OKIPOS_KEYSTORE_B64`, `OKIPOS_STORE_PASS`, `OKIPOS_KEY_PASS`, `OKIPOS_KEY_ALIAS`) — **tanpa kredensial Spreadsheet** — lalu dorong tag versi baru (misal `v1.2.2`):

```bash
git tag v1.2.2
git push origin v1.2.2
```

GitHub Actions otomatis mem-build APK dan mempublikasikan **GitHub Release** beserta file `OKIPOS-v1.2.2.apk`. Semua tablet OKIPOS akan langsung menampilkan notifikasi **Update v1.2.2** dan bisa mengunduh serta memasang pembaruan langsung dari aplikasi tanpa menghapus pengaturan Spreadsheet di tablet.

---

## 🖨️ Perangkat Keras Teruji

| Perangkat | Model Teruji | Koneksi |
| :--- | :--- | :--- |
| **Tablet Android** | Xiaomi / Redmi Pad (Android 16 / HyperOS 3.0) | Landscape Fullscreen |
| **Printer Thermal** | Rongta EP-420B (`EP420-7825`) | Classic Bluetooth SPP (`RFCOMM 00001101`) |
| **Barcode Scanner** | Bluetooth HID 1D/2D Scanner | Bluetooth HID Keyboard Stream |
| **Kertas Struk** | Thermal Continuous 57mm | TSPL2 1-bit `BITMAP` (silent) |
| **Kertas Label** | Stiker Thermal Gap 30×20mm | TSPL2 2D QR Code + Sandi Bakul |

---

## 📂 Struktur Proyek

```text
OKIPOS/
├── src/
│   ├── components/         # UI Kasir, Retur, Master Stok, Label QR, Analitik, Perangkat, Update Modal
│   ├── utils/              # Bluetooth SPP/TSPL driver, HID scanner, Sheets 2-way sync, GitHub updater
│   ├── data/seedData.ts    # Data awal produk, varian, supplier, bakul & config
│   └── types/pos.ts        # TypeScript domain models
├── android/                # Native Android wrapper (WebView + BluetoothSppBridge + AppUpdateBridge)
├── google-apps-script/
│   └── Code.gs             # Backend Apps Script 2-arah dengan LockService & atomic stock delta
├── docs/screenshots/       # Screenshot preview aplikasi untuk README
└── .github/workflows/
    └── release-apk.yml     # CI/CD otomatis build & publish APK ke GitHub Releases
```
