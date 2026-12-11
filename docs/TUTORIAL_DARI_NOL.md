# 📖 Tutorial Instalasi & Operasional OKIPOS Mulai Dari 0

Panduan lengkap langkah demi langkah dari nol untuk menyiapkan **OKIPOS** (Aplikasi Kasir Tablet Android + Printer Bluetooth 57mm & Label QR 30×20mm + Sinkronisasi 2-Arah Google Sheets + Auto-Update GitHub Releases) secara **aman tanpa membocorkan credential ke Git**.

---

## 1. Persiapan Awal

### A. Perangkat Keras Toko
- **1–2 Tablet Android** (disarankan 1 Tab **Admin** & 1 Tab **Kasir**, mode landscape).
- **Printer Thermal Bluetooth** (teruji: Rongta EP-420B / `EP420-7825`) yang mendukung Classic Bluetooth SPP (`RFCOMM`).
  - Kertas struk: **Thermal Continuous 57mm**.
  - Kertas label: **Stiker Thermal Gap 30×20mm**.
- **Barcode Scanner Bluetooth HID** (1D/2D, mode keyboard stream auto-Enter).

### B. Software di PC (Untuk Build / Pengembangan)
- **Node.js 20+** (`node -v`)
- **Git** (`git --version`)
- **JDK 17**, **Android SDK (API 35)**, dan **Gradle 8.9** *(hanya perlu jika ingin build APK di PC lokal; jika pakai GitHub Actions, PC lokal tidak wajib punya Android SDK)*.

---

## 2. Setup Google Spreadsheet & Apps Script (Database 2-Arah)

1. Buka [Google Sheets](https://sheets.google.com) dan buat **1 Spreadsheet baru** (misal beri nama `Database OKIPOS`).
2. Catat **Spreadsheet ID** dari URL browser:
   ```text
   https://docs.google.com/spreadsheets/d/<SPREADSHEET_ID>/edit
   ```
3. Di menu atas Spreadsheet, klik **Extensions (Ekstensi) → Apps Script**.
4. Hapus seluruh isi editor bawaan, lalu salin seluruh isi file [`google-apps-script/Code.gs`](../google-apps-script/Code.gs) ke editor Apps Script.
5. Ubah baris `SYNC_TOKEN` di bagian atas script menjadi **token rahasia buatan Anda sendiri**:
   ```javascript
   var SYNC_TOKEN = 'TOKEN-RAHASIA-TOKO-ANDA-2026';
   ```
6. Klik **Save** (`Ctrl+S`).
7. Klik **Deploy (Terapkan) → New deployment (Deployment baru)**:
   - **Select type**: `Web app`
   - **Description**: `OKIPOS Sync v1`
   - **Execute as**: `Me`
   - **Who has access**: **`Anyone` (Siapa saja)** *(wajib, jika tidak akan muncul error 403)*
8. Klik **Deploy**, lalu klik **Authorize access** dan izinkan akun Google Anda.
9. Salin **Web App URL** yang muncul (`https://script.google.com/macros/s/.../exec`).

> **Tips Update Apps Script di kemudian hari (tanpa mengubah URL):**
> Paste kode baru → **Save** → **Deploy → Manage deployments → ikon pensil (Edit) → Version: New version → Deploy**. URL Web App tetap sama!

---

## 3. Setup Proyek Lokal Secara Aman (Tanpa Credential di Git)

### A. Clone Repository & Install Dependency
```bash
git clone https://github.com/jacob157-rgb/OKIPOS.git
cd OKIPOS
npm install
```

### B. Buat File `.env.local` (Khusus PC Lokal — Otomatis Diabaikan Git)
Salin `.env.example` menjadi `.env.local`:
```bash
cp .env.example .env.local
```
Isi `.env.local` dengan data asli toko Anda:
```env
VITE_SPREADSHEET_ID=ISI_SPREADSHEET_ID_ANDA
VITE_SYNC_WEBAPP_URL=https://script.google.com/macros/s/ISI_WEB_APP_URL_ANDA/exec
VITE_SYNC_TOKEN=TOKEN-RAHASIA-TOKO-ANDA-2026
```
> File `.env.local` sudah terdaftar di `.gitignore`, sehingga **tidak akan pernah ikut ter-push ke GitHub**.

### C. Jalankan Uji Coba di Browser PC
```bash
npm run dev
```
Buka `http://localhost:5173`.

---

## 4. Membuat Keystore Tanda Tangan APK (1x Saja Selamanya)

Agar fitur **Auto-Update dari GitHub Releases** selalu mulus dan **tidak pernah muncul error "Paket bentrok"**, seluruh APK (baik build PC lokal maupun GitHub Actions) wajib memakai **1 file keystore yang sama**.

1. Jalankan perintah berikut untuk membuat keystore baru (berlaku 27 tahun):
   ```bash
   keytool -genkeypair -v -keystore android/app/okipos-signing.jks \
     -storetype PKCS12 -keyalg RSA -keysize 2048 -validity 10000 \
     -alias okipos
   ```
   Masukkan password pilihan Anda dan simpan password tersebut di tempat aman.

2. Salin template konfigurasi keystore lokal (otomatis diabaikan `.gitignore`):
   ```bash
   cp android/keystore.properties.example android/keystore.properties
   ```
   Edit `android/keystore.properties`:
   ```properties
   storeFile=okipos-signing.jks
   storePassword=PASSWORD_KEYSTORE_ANDA
   keyAlias=okipos
   keyPassword=PASSWORD_KEY_ANDA
   ```

3. Ubah file `.jks` ke format Base64 untuk dimasukkan ke GitHub Secrets:
   - **Windows PowerShell**:
     ```powershell
     [Convert]::ToBase64String([IO.File]::ReadAllBytes("android\app\okipos-signing.jks")) | Set-Clipboard
     ```
   - **Linux / macOS**:
     ```bash
     base64 -w 0 android/app/okipos-signing.jks
     ```

> **PERINGATAN KEAMANAN:** Jangan pernah meng-commit file `*.jks`, `*.keystore`, `android/keystore.properties`, atau `.env.local` ke Git! Semua sudah diamankan di `.gitignore`.

---

## 5. Setup GitHub Secrets & Auto-Update OTA

Buka repository GitHub Anda → **Settings → Secrets and variables → Actions → New repository secret**, lalu tambahkan **6 secrets** berikut:

| Nama Secret | Isi |
| :--- | :--- |
| `OKIPOS_KEYSTORE_B64` | Hasil Base64 dari `android/app/okipos-signing.jks` |
| `OKIPOS_STORE_PASS` | Password keystore (`storePassword`) |
| `OKIPOS_KEY_PASS` | Password key (`keyPassword`) |
| `OKIPOS_KEY_ALIAS` | Alias key (contoh: `okipos`) |
| `VITE_SPREADSHEET_ID` | ID Google Spreadsheet toko Anda *(opsional — bisa juga diisi manual di tablet)* |
| `VITE_SYNC_WEBAPP_URL` | URL Web App Apps Script Anda *(opsional — bisa juga diisi manual di tablet)* |
| `VITE_SYNC_TOKEN` | Sync Token rahasia Anda *(opsional — bisa juga diisi manual di tablet)* |

### Cara Rilis Versi Baru ke Semua Tablet (Otomatis)
Setiap kali ada perubahan kode, cukup commit & push tag versi baru:
```bash
git add -A
git commit -m "feat: deskripsi perubahan"
git push origin main

git tag v1.2.0
git push origin v1.2.0
```
GitHub Actions ([`.github/workflows/release-apk.yml`](../.github/workflows/release-apk.yml)) akan otomatis:
1. Mem-build bundle web & Android APK memakai keystore tetap Anda.
2. Mempublikasikan **GitHub Release** baru beserta file `OKIPOS-v1.2.0.apk`.
3. Semua tablet OKIPOS otomatis menampilkan notifikasi **Update Tersedia** — tinggal klik **Download & Update Sekarang**!

---

## 6. Instalasi Awal di Tablet Android & Pairing Hardware

1. Unduh file `OKIPOS-vX.Y.Z.apk` dari halaman **GitHub Releases** di tablet, lalu pasang (*Install*).
2. Saat pertama kali menjalankan **Auto-Update** dari dalam aplikasi, Android akan meminta izin **"Instal aplikasi tidak dikenal → Izinkan dari sumber ini"** satu kali saja — aktifkan lalu tekan **Kembali → Pasang Sekarang**.
3. **Pairing Bluetooth di Pengaturan Android Tablet**:
   - Pair **Barcode Scanner Bluetooth HID** (otomatis terdeteksi sebagai keyboard eksternal).
   - Pair **Printer Thermal Bluetooth** (misal `EP420-7825`, PIN bawaan biasanya `0000` atau `1234`).
4. **Hubungkan Printer & Google Sheets di OKIPOS**:
   - Buka OKIPOS → Login **Admin** (PIN awal bawaan: `1234`, Kasir: `0000` — **segera ganti setelah login pertama!**).
   - Masuk tab **Perangkat**:
     - Pastikan **URL Web App Apps Script** & **Sync Token** sudah terisi (jika belum di-inject lewat Secrets, tempel manual di kedua tablet).
     - Klik **Isi Sheet Awal** satu kali *(hanya jika Spreadsheet masih kosong)* untuk otomatis membuat seluruh 10 tab worksheet.
     - Buka tombol kuning **Debug HW** → klik **Konek SPP** pada printer Anda → uji cetak 57mm atau Label 30×20mm.

---

## 7. Panduan Operasional Harian Toko

### A. Mengganti PIN Login (Wajib Saat Pertama Pakai!)
1. Login sebagai **Admin** (PIN awal `1234`) atau **Kasir** (PIN awal `0000`).
2. Buka tab **Perangkat** → gulir ke kartu **Keamanan & Ganti PIN Login**.
3. **Admin** bisa mengubah **PIN Admin** sekaligus mengubah/mereset **PIN Kasir**; **Kasir** hanya bisa mengubah PIN Kasir miliknya sendiri.
4. Setelah klik **Simpan PIN Baru**, PIN baru otomatis tersinkronisasi ke Google Sheets (`_App_Config`) sehingga semua tablet ikut memakai PIN baru dalam ~8 detik.

### B. Manajemen Stok & Master Data (Admin)
- Buka tab **Master Stok**:
  - **+ Tambah Baju Baru**: cukup ketik nama baju → **Kode SKU otomatis terisi**. Bisa langsung buat varian baru lewat tombol `+ Baru`.
  - **Edit Produk (ikon pensil)**: ubah nama, kategori, varian, atau harga (Kulak/Bakul/Eceran) tanpa mengganggu stok transaksi kasir yang sedang berjalan bersamaan.
  - **Catat Kulak Masuk**: tambah stok dari supplier (stok otomatis bertambah secara atomik di Sheet).
  - Sub-tab **Master Data**: tambah daftar **Varian**, **Supplier**, dan **Bakul**.

### C. Cetak Stiker QR 30×20mm
- Buka tab **Label 30×20** → pilih jumlah stiker per produk (atau klik `=Stok`) → klik **Cetak Batch**.
- Setiap label memuat **QR Code 2D**, **SKU + sandi angka harga bakul** (tersembunyi dalam 5 digit umpan), **nama baju + varian**, dan **harga eceran**.

### D. Transaksi Kasir & Print Ulang Struk
- Buka tab **Kasir POS** → scan barcode/QR produk atau tap kartu baju.
- Pilih tipe pembeli: **End Customer (Eceran)** atau **Bakul / Reseller** (bisa tambah bakul baru langsung lewat `+ Bakul`).
- Pilih pembayaran: **Cash**, **QRIS Spiker**, atau **Titip Bakul (Konsinyasi)**.
- Butuh cetak ulang struk? Klik tombol **Riwayat** di samping kotak pencarian → cari nota → klik **Print Ulang** *(Kasir dapat mengakses riwayat tanpa melihat HPP/Laba Bersih)*.

### E. Retur & Pelunasan Konsinyasi Bakul
- Buka tab **Retur Bakul** → pilih nota titipan aktif → tambah jumlah retur per item (stok otomatis kembali ke `Master_Produk`) → klik **Lunasi Sisa Tagihan**.

---

## 8. Troubleshooting Cepat

| Masalah | Cara Cek & Solusi |
| :--- | :--- |
| **Sync Sheets error / 403 Forbidden** | Pastikan di Apps Script **Who has access** = **Anyone (Siapa saja)** dan **Sync Token** sama persis antara Apps Script dan tab Perangkat. |
| **Error aplikasi / printer di toko** | Buka tab **`System_Log`** di Google Spreadsheet untuk melihat rekaman waktu, `Device_ID`, kategori (`ERR`/`SPP`/`SYNC`/`AUTH`), dan detail error dari kedua tablet. |
| **Auto-Update "Paket bentrok"** | Pastikan kedua build memakai keystore yang sama (`OKIPOS_KEYSTORE_B64` di GitHub Secrets). Jika baru pertama kali berpindah dari APK debug lokal ke APK GitHub Release, uninstall APK lama 1x saja lalu install dari Release. |
| **Printer tidak mencetak** | Buka **Debug HW** → pastikan status SPP `CONNECTED` pada printer `EP420-7825`, cek kertas thermal tidak terbalik, dan tekan tombol feed 1x. |
