# 📖 Panduan Setup OKIPOS Mulai Dari 0 (Instalasi Pertama sampai Google Sheets & Auto-Update)

Panduan lengkap langkah demi langkah mulai dari nol untuk menyiapkan **OKIPOS** di toko Anda — dari **instalasi APK pertama kali di tablet**, **setup Google Spreadsheet & Apps Script** (termasuk **ganti nama file Sheet = otomatis ganti Nama Toko**), **pairing printer & scanner**, hingga **setup GitHub Secrets khusus Auto-Update** *(tanpa menaruh kredensial Spreadsheet di GitHub)*.

---

## Ringkasan Alur Setup (Urutan Terbaik)

1. **Siapkan Perangkat** (Tablet Android, Printer Bluetooth Thermal, Barcode Scanner HID).
2. **Instalasi Pertama APK OKIPOS** di Tablet Android.
3. **Buat Google Spreadsheet & Deploy Apps Script** (nama file Sheet otomatis jadi Nama Toko).
4. **Hubungkan Tablet ke Spreadsheet** (cukup paste URL Web App & Sync Token 1x di menu Perangkat).
5. **Pairing Printer 57mm / Label 30×20mm & Barcode Scanner**.
6. **Setup GitHub Secrets (Hanya 4 Secret Signing untuk Auto-Update)** — *khusus jika Anda mengelola repository sendiri dan ingin merilis update otomatis*.

---

## Tahap 1 — Persiapan Perangkat & Akun

### A. Perangkat Keras Toko
- **1–2 Tablet Android** (mode landscape; idealnya 1 Tab **Admin** dan 1 Tab **Kasir**).
- **Printer Thermal Bluetooth** yang mendukung Classic Bluetooth SPP (`RFCOMM`), misal **Rongta EP-420B (`EP420-7825`)**:
  - Kertas struk: **Thermal Continuous 57mm**.
  - Kertas label: **Stiker Thermal Gap 30×20mm**.
- **Barcode Scanner Bluetooth HID** (1D/2D, mode keyboard stream auto-Enter).
- **Akun Google** untuk membuat Google Spreadsheet & Apps Script database toko.

### B. Software di PC *(Hanya diperlukan jika ingin ubah kode / rilis update sendiri)*
- **Node.js 20+** (`node -v`) dan **Git** (`git --version`).
- **JDK 17** (`keytool`) untuk membuat file keystore signing 1x saja.
- *(Opsional)* Android SDK API 35 + Gradle 8.9 jika ingin build APK di PC lokal. Jika build lewat GitHub Actions, PC lokal **tidak wajib** punya Android SDK.

---

## Tahap 2 — Instalasi Pertama Aplikasi OKIPOS di Tablet

### Opsi A: Langsung Install APK dari GitHub Releases *(Paling Mudah)*
1. Di Tablet Android, buka browser dan kunjungi halaman rilis:
   `https://github.com/jacob157-rgb/OKIPOS/releases`
2. Unduh file **`OKIPOS-vX.Y.Z.apk`** terbaru.
3. Ketuk file APK yang sudah diunduh → tekan **Install (Pasang)**.
   - Jika Android meminta izin instalasi dari browser, pilih **Pengaturan → Izinkan dari sumber ini**, lalu kembali dan tekan **Pasang**.
4. Buka aplikasi **OKIPOS**.
5. Login pertama kali memakai akun **Admin**:
   - **PIN bawaan Admin**: `1234`
   - **PIN bawaan Kasir**: `0000`
   - ⚠️ **Segera ganti kedua PIN ini setelah terhubung ke Spreadsheet (Tahap 4)!**

> **Izin Auto-Update (1x saja):**
> Saat nanti ada update baru dari dalam aplikasi, Android akan meminta izin **"Instal aplikasi tidak dikenal → Izinkan untuk OKIPOS"**. Aktifkan satu kali, lalu tekan **Kembali → Pasang Sekarang**.

### Opsi B: Install / Build dari Source Code di PC *(Untuk Developer)*
```bash
git clone https://github.com/jacob157-rgb/OKIPOS.git
cd OKIPOS
npm install
npm run dev   # uji coba di browser PC (http://localhost:5173)
```
Untuk build APK lokal di PC, lihat **Tahap 6 & Tahap 7** di bawah.

---

## Tahap 3 — Setup Google Spreadsheet & Apps Script dari 0

Di tahap ini kita membuat database 2-arah gratis menggunakan Google Sheets milik toko Anda sendiri.

### Langkah 1: Buat Google Spreadsheet & Beri Nama Toko
1. Buka **[Google Sheets](https://sheets.google.com)** menggunakan akun Google toko Anda.
2. Klik **+ Blank spreadsheet (Spreadsheet kosong)**.
3. Klik judul di **pojok kiri atas** (*"Untitled spreadsheet"*) lalu ganti menjadi **Nama Toko Anda**, contoh:
   ```text
   Toko Baju Okinara
   ```
   > ✨ **Otomatis Jadi Nama Toko:** Nama file Google Spreadsheet ini otomatis dipakai oleh OKIPOS sebagai **Nama Toko** di layar Login, Header atas, Struk 57mm, dan dialog QRIS!
   > Kapan pun Anda mengganti nama file Google Sheet ini, seluruh tablet otomatis mengikuti nama toko baru dalam **~8 detik**.

### Langkah 2: Pasang Kode Sync Engine (Google Apps Script)
1. Di menu atas Google Spreadsheet, klik **Extensions (Ekstensi) → Apps Script**.
2. Hapus seluruh kode bawaan (`function myFunction() { ... }`).
3. Buka file [`google-apps-script/Code.gs`](../google-apps-script/Code.gs) dari repository ini, salin **seluruh isinya**, lalu paste ke editor Apps Script.
4. Cari baris `SYNC_TOKEN` di bagian atas kode (sekitar baris 17), lalu ganti dengan **token rahasia buatan Anda sendiri** (bebas, misal kombinasi huruf & angka):
   ```javascript
   var SYNC_TOKEN = 'TOKO-RAHASIA-2026';
   ```
5. Klik ikon **Save (Simpan)** atau tekan `Ctrl + S`.

### Langkah 3: Deploy Sebagai Web App
1. Klik tombol biru **Deploy (Terapkan)** di pojok kanan atas → pilih **New deployment (Deployment baru)**.
2. Klik ikon roda gigi di samping *Select type* → pilih **Web app (Aplikasi web)**.
3. Isi pengaturan berikut **persis seperti ini**:
   - **Description**: `OKIPOS Sync v1`
   - **Execute as (Jalankan sebagai)**: **`Me (Saya)`**
   - **Who has access (Yang memiliki akses)**: **`Anyone (Siapa saja)`** *(wajib `Anyone`, kalau tidak aplikasi akan mendapat error 403)*
4. Klik **Deploy (Terapkan)**.
5. Saat muncul tombol **Authorize access (Izinkan akses)**:
   - Pilih akun Google Anda.
   - Jika muncul layar *"Google hasn't verified this app"* → klik **Advanced (Lanjutan)** → klik **Go to ... (unsafe) / Buka ... (tidak aman)** → klik **Allow (Izinkan)**.
6. **Salin Web App URL** yang muncul (formatnya selalu berakhiran `/exec`):
   ```text
   https://script.google.com/macros/s/AKfycbxxxxxxxxxxxxxxxxxxx/exec
   ```

> 💡 **Cara Update Apps Script di Kemudian Hari (Tanpa Mengubah URL):**
> Jika ada pembaruan pada `google-apps-script/Code.gs`:
> Paste kode baru → **Save** → **Deploy → Manage deployments (Kelola deployment) → ikon pensil (Edit) → Version: New version → Deploy**.
> URL Web App **tetap sama**, tidak perlu input ulang di tablet!

---

## Tahap 4 — Menghubungkan Tablet OKIPOS ke Google Spreadsheet

Lakukan langkah ini pada **Tab Admin** (dan ulangi langkah 1–3 pada **Tab Kasir**):

1. Buka OKIPOS → Login **Admin** → masuk ke tab **Perangkat** (ikon gerigi di kiri bawah).
2. Di kartu **Sinkronisasi 2-Arah Google Sheets**:
   - **URL Google Apps Script Web App**: tempel URL `/exec` dari Tahap 3.
   - **Sync Token (Keamanan)**: ketik token yang **sama persis** dengan `SYNC_TOKEN` di `Code.gs`.
   > 🔒 **Aman & Permanen di Tablet:** Kredensial ini disimpan langsung di memori lokal tablet — **tidak perlu ditaruh di GitHub Secrets** dan **tidak akan hilang** saat aplikasi melakukan Auto-Update!
3. Tekan tombol hijau **Sync 2-Arah**:
   - Status berubah menjadi **Auto-Sync 8 dtk**.
   - **ID Sheet** otomatis terisi sendiri (langsung bisa diklik untuk membuka Spreadsheet).
   - **Nama Toko** di header & layar login otomatis berubah mengikuti **nama file Google Spreadsheet** Anda!
4. *(Hanya 1x saja di Tab Admin saat Spreadsheet masih kosong)* Tekan tombol hitam **Isi Sheet Awal**:
   - Apps Script otomatis membuat seluruh **11 worksheet** lengkap dengan header rapi:
     `Master_Produk`, `Master_Varian`, `Master_Supplier`, `Master_Bakul`, `Kulak_Supplier`, `Transaksi`, `Detail_Transaksi`, `Konsinyasi_Bakul`, `_Sync_Ops`, `_App_Config`, dan `System_Log`.
5. Atur **Identitas Toko & Brand Label** (kartu di bawahnya):
   - **Nama Toko**: sudah otomatis mengikuti nama file Google Sheet (jika Anda ubah dari sini lalu klik **Simpan Profil**, nama file Google Sheet juga ikut berubah otomatis!).
   - **Alamat Toko**: isi alamat untuk tampilan Login & header Struk 57mm.
   - **Brand di Label Barcode 30×20mm**: isi teks singkat (atau kosongkan jika tidak ingin teks brand di label).
6. **Ganti PIN Login** (wajib!):
   - Gulir ke kartu **Keamanan & Ganti PIN Login**.
   - Ubah **PIN Admin** (bawaan `1234`) dan **PIN Kasir** (bawaan `0000`) menjadi PIN rahasia toko Anda.
   - PIN baru otomatis tersinkronisasi ke `_App_Config`, sehingga Tab Kasir ikut memakai PIN baru dalam ~8 detik.

---

## Tahap 5 — Pairing Hardware (Printer Thermal & Barcode Scanner)

1. Buka **Pengaturan Bluetooth Android** di tablet:
   - **Pair Barcode Scanner Bluetooth HID** → otomatis terdeteksi sebagai keyboard eksternal.
   - **Pair Printer Thermal Bluetooth** (misal `EP420-7825`; PIN pairing bawaan umumnya `0000` atau `1234`).
2. Kembali ke aplikasi OKIPOS → tab **Perangkat** (atau tombol kuning **Debug HW**):
   - Pada kartu **Printer Thermal 57mm (Android SPP)**, tekan **Hubungkan SPP** lalu pilih printer Anda (`EP420-7825`).
   - Tekan **Test Print 57mm** untuk memastikan struk keluar rapi.
   - Untuk uji label stiker, buka tab **Label 30×20** → pilih 1 produk → tekan **Cetak Batch**.
   - Untuk uji scanner, arahkan scanner ke salah satu QR label → kode SKU langsung masuk ke keranjang POS.

---

## Tahap 6 — Setup GitHub Secrets (KHUSUS Auto-Update, Tanpa Kredensial Spreadsheet!)

> ⚠️ **ATURAN KEAMANAN PENTING:**
> **JANGAN menaruh `VITE_SPREADSHEET_ID`, `VITE_SYNC_WEBAPP_URL`, atau `VITE_SYNC_TOKEN` di GitHub Secrets!**
> Alasannya: APK yang dirilis di GitHub Releases dapat diunduh publik — jika kredensial Spreadsheet dimasukkan saat build CI, maka URL & token toko akan tertanam di dalam file APK.
> Cukup masukkan URL Web App & Sync Token **langsung di menu Perangkat** pada tablet toko Anda (Tahap 4).

GitHub Secrets **HANYA** digunakan untuk **tanda tangan digital APK (Keystore Signing)** agar fitur **Auto-Update** dari GitHub Releases berjalan mulus tanpa error *"Paket bentrok"*.

### Langkah 1: Buat 1 Keystore Tetap (1x Saja Selamanya)
Jalankan di terminal PC (butuh JDK 17 / `keytool`):
```bash
keytool -genkeypair -v -keystore android/app/okipos-signing.jks \
  -storetype PKCS12 -keyalg RSA -keysize 2048 -validity 10000 \
  -alias okipos
```
Catat password yang Anda buat (`storePassword` dan `keyPassword`) di tempat aman, lalu simpan backup file `okipos-signing.jks` secara pribadi *(file `*.jks` sudah masuk `.gitignore` agar tidak pernah ter-upload ke Git)*.

### Langkah 2: Konversi Keystore ke Base64
- **Windows PowerShell** *(langsung tersalin ke clipboard)*:
  ```powershell
  [Convert]::ToBase64String([IO.File]::ReadAllBytes("android\app\okipos-signing.jks")) | Set-Clipboard
  ```
- **Linux / macOS**:
  ```bash
  base64 -w 0 android/app/okipos-signing.jks
  ```

### Langkah 3: Pasang HANYA 4 Secret di GitHub Repository
Buka repository GitHub Anda → **Settings → Secrets and variables → Actions → New repository secret**, lalu tambahkan **4 secrets berikut saja**:

| Nama Secret | Isi | Fungsi |
| :--- | :--- | :--- |
| `OKIPOS_KEYSTORE_B64` | Hasil Base64 dari file `android/app/okipos-signing.jks` | File kunci tanda tangan APK agar selalu konsisten tiap update |
| `OKIPOS_STORE_PASS` | Password keystore (`storePassword`) | Membuka keystore saat build di GitHub Actions |
| `OKIPOS_KEY_PASS` | Password key (`keyPassword`) | Password alias signing key |
| `OKIPOS_KEY_ALIAS` | Nama alias key (contoh: `okipos`) | Alias key di dalam keystore |

*(Jika sebelumnya Anda pernah menambahkan `VITE_SPREADSHEET_ID`, `VITE_SYNC_WEBAPP_URL`, atau `VITE_SYNC_TOKEN` di GitHub Secrets, silakan **hapus** ketiga secret tersebut agar tidak tersimpan di GitHub.)*

### Langkah 4: Cara Merilis Update Otomatis ke Semua Tablet
Setiap kali ada perbaikan atau fitur baru, cukup push commit dan dorong tag versi baru:
```bash
git add -A
git commit -m "feat: deskripsi perubahan"
git push origin main

git tag v1.2.2
git push origin v1.2.2
```
Workflow [`.github/workflows/release-apk.yml`](../.github/workflows/release-apk.yml) otomatis:
1. Mem-build web bundle & APK Android menggunakan keystore signing Anda *(bersih tanpa kredensial Spreadsheet)*.
2. Mempublikasikan **GitHub Release** baru beserta file `OKIPOS-v1.2.2.apk`.
3. Semua tablet OKIPOS otomatis menampilkan tombol merah **Update v1.2.2** — tinggal ketuk **Download & Update Sekarang**, dan pengaturan Spreadsheet + PIN di tablet tetap aman!

---

## Tahap 7 — Pengembangan & Build Lokal di PC *(Opsional)*

Jika ingin menjalankan atau mem-build APK secara lokal di PC:

1. **Keystore lokal** *(agar APK lokal punya signature sama dengan GitHub Releases)*:
   ```bash
   cp android/keystore.properties.example android/keystore.properties
   ```
   Isi `android/keystore.properties` (diabaikan `.gitignore`):
   ```properties
   storeFile=okipos-signing.jks
   storePassword=PASSWORD_KEYSTORE_ANDA
   keyAlias=okipos
   keyPassword=PASSWORD_KEY_ANDA
   ```
2. *(Opsional)* **`.env.local` untuk uji coba `npm run dev` di browser PC**:
   Anda boleh menyalin `.env.example` ke `.env.local` agar tidak perlu mengetik ulang URL Web App di browser PC (otomatis diabaikan `.gitignore`), atau langsung tempel URL Web App di tab **Perangkat** browser.
3. **Build APK lokal**:
   ```bash
   npm run build
   # Salin isi folder dist/ ke android/app/src/main/assets/www/
   cd android
   gradle assembleDebug --no-daemon
   ```
   Hasil APK berada di `android/app/build/outputs/apk/debug/app-debug.apk`.

---

## Tahap 8 — Panduan Operasional Harian & Troubleshooting

### Operasional Harian Singkat
- **Ganti Nama Toko Kapan Saja**: Cukup ganti nama file Google Spreadsheet di Google Drive/Sheets → semua tablet otomatis memperbarui Nama Toko dalam ~8 detik.
- **Master Stok (Admin)**:
  - **+ Tambah Baju Baru**: ketik nama baju → **Kode SKU otomatis terisi**.
  - **Edit Produk (ikon pensil)**: edit nama/varian/harga tanpa mengganggu stok transaksi kasir yang sedang berjalan.
  - **Catat Kulak Masuk**: stok bertambah atomik (`+qty`) di Google Sheets.
  - **Master Data**: kelola daftar **Varian**, **Supplier**, dan **Bakul**.
- **Label Stiker QR 30×20mm**: tab **Label 30×20** → atur jumlah per produk (atau klik `=Stok`) → **Cetak Batch**.
- **Kasir POS & Print Ulang**: pilih mode **Eceran** atau **Bakul**, pembayaran **Cash / QRIS / Titip Bakul**. Klik **Riwayat** di samping pencarian untuk cetak ulang struk 57mm *(tanpa menampilkan HPP/Laba)*.
- **Retur & Pelunasan Bakul**: tab **Retur Bakul** → tambah qty retur (stok otomatis kembali ke `Master_Produk`) → **Lunasi Sisa Tagihan**.

### Troubleshooting Cepat

| Masalah | Cara Cek & Solusi |
| :--- | :--- |
| **Ganti nama Sheet belum berubah di tablet** | Pastikan `Code.gs` di Apps Script sudah versi terbaru (Deploy → Manage deployments → **New version**), lalu tunggu ~8 detik atau tekan **Sync 2-Arah**. |
| **Sync Sheets error / 403 Forbidden** | Pastikan di Apps Script **Who has access = Anyone (Siapa saja)** dan **Sync Token** sama persis antara `Code.gs` dan tab **Perangkat**. |
| **Error aplikasi / printer di toko** | Buka tab **`System_Log`** di Google Spreadsheet untuk melihat waktu, `Device_ID`, kategori (`ERR`/`SPP`/`SYNC`/`AUTH`), dan detail error dari kedua tablet. |
| **Auto-Update muncul "Paket bentrok"** | Pastikan APK awal di tablet berasal dari keystore yang sama dengan `OKIPOS_KEYSTORE_B64` di GitHub Secrets. Jika baru pindah dari APK debug lama tanpa keystore tetap, uninstall APK lama 1x lalu install APK dari GitHub Releases. |
| **Printer tidak mencetak** | Buka **Debug HW** → pastikan status SPP `CONNECTED` pada printer (`EP420-7825`), cek posisi kertas thermal tidak terbalik, dan tekan tombol feed 1x. |
