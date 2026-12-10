# Product Requirements Document (PRD) & Technical Specification
**Project Name:** Toko Baju Bu Oki — Mobile Tablet POS, Inventory & Consignment System  
**Target Framework:** Flutter (Android / iPadOS Tablet — Landscape First)  
**Backend / Database:** Google Sheets API v4 + Local Offline Cache (SQLite / Hive)  
**Hardware Integration:** Dual/Triple Concurrent Bluetooth (HID Barcode Scanner + ESC/POS 58mm Receipt Printer + TSPL/CPCL 30x20mm Label Printer)  

---

## 1. Executive Summary
Aplikasi Point of Sale (POS), manajemen stok, dan sistem konsinyasi pakaian berbasis **Flutter** yang dioptimalkan khusus untuk **Tablet (orientasi Landscape)** di meja kasir Toko Baju Bu Oki.

Seluruh master data stok, struktur harga bertingkat (*Harga Kulak*, *Harga Bakul*, *Harga End Customer*), pencatatan penjualan, hingga pembukuan piutang/retur bakul disimpan secara langsung di **Google Spreadsheet** milik Bu Oki agar dapat disesuaikan sewaktu-waktu dari Google Sheets tanpa perlu masuk ke panel admin yang rumit.

---

## 2. User Roles & Authentication
Aplikasi mendukung dua level akses di perangkat tablet menggunakan login PIN / akun:

1. **Administrator (Bu Oki)**
   * Akses penuh ke seluruh fitur aplikasi tablet dan file Google Spreadsheet.
   * Melihat **Harga Kulak (HPP)** dan **Laba Bersih** di dashboard analitik.
   * Mengatur kunci enkripsi sandi harga bakul (`0–9` -> karakter substitusi).
   * Melakukan *override* (via PIN Admin) jika ada diskon eceran khusus yang menyentuh/di bawah harga bakul.
   * Mengelola profil koneksi Bluetooth (Scanner, Printer Struk 58mm, Printer Label 30x20mm) dan ID Google Spreadsheet.
2. **Kasir**
   * Membuka transaksi penjualan (**End Customer** atau **Bakul**).
   * Memproses transaksi titip/utang bakul dan pengembalian barang (retur) bakul.
   * Memberikan potong nota (diskon) pada penjualan eceran (dengan proteksi otomatis agar tidak merusak harga bakul).
   * Mencetak struk transaksi (57/58mm) dan mencetak label barcode (30x20mm).
   * **Pembatasan:** Tidak dapat melihat kolom *Harga Kulak*, laporan profit bersih, maupun mengubah kunci enkripsi.

---

## 3. Core Functional Requirements

### 3.1. Master Stok & Kategori Outfit (Multi-Tier Pricing)
* **Kategori Pakaian:** Mendukung filter dan pengelompokan kategori fleksibel (*Daleman*, *Luaran*, *Atasan*, *Bawahan/Celana/Rok*, *Setelan*, dll.) beserta varian ukuran dan warna.
* **Struktur 3 Harga:**
  1. **Harga Kulak:** Harga modal beli dari supplier (tersembunyi dari kasir).
  2. **Harga Bakul:** Harga khusus reseller/pedagang di bawah Bu Oki.
  3. **Harga End Customer:** Harga jual eceran tertinggi untuk pembeli langsung.

### 3.2. Proteksi Potong Nota (Diskon Penjualan Eceran)
* Pada transaksi **End Customer**, kasir dapat menginput potongan harga (*Potong Nota*) per item atau total nota.
* **Validation Rule:** `Harga Satuan Akhir Eceran > Harga Bakul`
* Jika kasir memasukkan potongan yang membuat harga jual akhir sama dengan atau lebih rendah dari `Harga_Bakul`, sistem memblokir transaksi dan menampilkan peringatan: *"Potongan melebihi batas! Harga eceran tidak boleh sama atau di bawah harga bakul."* (Hanya bisa diloloskan dengan otorisasi PIN Bu Oki).

### 3.3. Sistem Titip / Utang & Retur Bakul (Konsinyasi)
* **Pengambilan Barang (Utang/Titip):**
  * Kasir memilih tipe pembeli **Bakul** dan memilih nama bakul.
  * Metode pembayaran: **Lunas** (Cash / QRIS) atau **Utang / Titip Barang** (bisa dengan DP atau Rp 0).
  * Stok toko otomatis berkurang, dan tagihan tercatat di buku besar konsinyasi.
* **Pengembalian Barang (Retur Bakul):**
  * Bakul datang membawa sisa baju yang tidak laku.
  * Kasir membuka menu **Retur Bakul** -> pilih nota titipan aktif -> scan barcode baju yang dikembalikan.
  * **Kalkulasi Otomatis:**
    * `Stok_Tersedia` di master produk otomatis bertambah sesuai jumlah retur.
    * Total utang bakul otomatis dipotong sesuai nilai barang retur (`Qty Retur * Harga Bakul`).
    * `Sisa Tagihan = Total Ambil Awal - Total Nilai Retur - DP`.

### 3.4. Enkripsi Kode Harga Bakul pada Label Barcode
* Label stiker **30mm x 20mm** menampilkan harga eceran secara terang (misal `Rp85.000`) sekaligus menyisipkan **harga bakul terenkripsi** dalam bentuk kode seri produksi (misal `KD01-PS`).
* **Mekanisme Enkripsi:** Substitusi digit `0–9` ke 10 karakter huruf unik yang ditentukan Bu Oki (contoh: `1=B, 2=A, 3=G, 4=U, 5=S, 6=P, 7=O, 8=L, 9=I, 0=X`).
  * Contoh: Harga bakul `Rp 65.000` (diambil 2 digit ribuannya: `65`) -> terenkripsi menjadi `PS`, dicetak menyatu dengan kode model `KD01-PS`.

### 3.5. Metode Pembayaran (Cash & QRIS GoPay Spiker)
* **Cash:** Input nominal uang diterima, kalkulasi otomatis uang kembalian.
* **QRIS (GoPay Spiker):**
  * Layar kasir menampilkan nominal total bayar dalam ukuran ekstra besar agar kasir mudah mencocokkannya dengan suara notifikasi dari perangkat **GoPay Spiker** (soundbox).
  * Setelah suara konfirmasi nominal terdengar dari GoPay Spiker, kasir menekan tombol **"Konfirmasi Lunas & Cetak Struk"**.

### 3.6. Dashboard Statistik & Analitik (Khusus Admin Bu Oki)
* Ringkasan Keuangan: Total Omzet Eceran, Omzet Bakul Lunas, Total Piutang Barang Titipan di Bakul, dan **Laba Bersih (Net Profit)**.
* Produk Paling Laku (Top Selling by Qty).
* Penjualan Tertinggi (Top Revenue & Profit).
* Stok Mengendap (Slow Moving).
