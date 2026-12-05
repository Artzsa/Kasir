# Product Requirements Document (PRD)
# TokoKita — Sistem Pemesanan Menu QR Code (Mobile-First, Bayar di Kasir)

**Versi Dokumen:** 1.1  
**Tanggal:** 27 November 2026  
**Target Platform:** Mobile Web Browser (via QR Code di HP Tamu), Tablet/Desktop (Dapur & Kasir)  
**Deployment Awal:** Server Lokal Kafe (via jaringan Wi-Fi lokal)  
**Database:** SQLite Lokal (`node:sqlite`)  
**Model Pembayaran:** Post-Paid (Pesan dulu, bayar nanti di kasir)

---

## 1. Ringkasan Eksekutif

**Bistro Ruang** adalah aplikasi pemesanan menu digital berbasis web yang diakses langsung oleh pelanggan melalui scan QR Code di meja menggunakan smartphone mereka tanpa perlu menginstal aplikasi. Aplikasi ini membawa pengalaman visual khas *spatial frosted-glass* dan *tatakan hidangan interaktif* dari prototype saat ini menjadi sistem operasional kafe/restoran yang nyata, cepat di jaringan seluler, serta terhubung langsung ke layar dapur (KDS) dan kasir.

### Tujuan Utama
1. **Mempercepat proses pemesanan** tanpa antre di kasir atau menunggu pelayan mencatat manual.
2. **Menjaga identitas visual premium** (nuansa hangat bistro, foto hidangan menggugah, tatakan saji interaktif) tetap ringan dan nyaman digunakan dengan satu tangan di layar HP.
3. **Menghubungkan pesanan tamu ke operasional kafe** secara *real-time* (Dapur/Barista menerima tiket pesanan, Kasir merekap tagihan meja untuk pembayaran di akhir).

---

## 2. Latar Belakang & Kondisi Codebase Saat Ini

Saat ini repository berada pada tahap **prototype UI statis** di `index.html` (2.176 baris) dengan beberapa kondisi yang perlu ditransformasikan:
- **Identitas & Metadata:** `<title>`, tag OpenGraph di `index.html`, dan `metadata.json` masih menggunakan sisa template `"VirtualFit: Spatial Try-On"`.
- **Struktur Aplikasi:** `package.json` sudah menyiapkan **Vite, React 19, TypeScript, Tailwind CSS v4, Express, Lucide React, dan Motion**, namun `src/App.tsx` masih kosong dan seluruh kode masih berjalan sebagai vanilla HTML/CSS/JS di `index.html`.
- **Data & Meja Statis:** Nomor meja terkunci pada `"Meja 04"`, daftar menu terkunci 5 item (`ITEMS`), posisi piring pada tatakan hardcoded per item, varian opsi belum mengubah harga, dan tombol *"Kirim ke Dapur"* hanya memunculkan konfirmasi statis `#048` tanpa backend.
- **Ukuran Aset:** 7 gambar di `src/assets/images/` masih berformat `.jpg` berukuran ~588 KB – 973 KB per file (total > 5,6 MB), terlalu berat untuk pelanggan yang mengakses via data seluler.

---

## 3. Target Pengguna (User Personas)

| Peran | Perangkat Utama | Kebutuhan Utama |
| :--- | :--- | :--- |
| **Tamu / Pelanggan** | Smartphone pribadi (Android/iOS) via QR Code | Scan langsung buka menu meja, pilih makanan dengan jelas (foto, deskripsi, alergen/komposisi, harga), pilih varian, tambah catatan, lihat total sementara, dan pesan tambahan sewaktu-waktu tanpa ribet. |
| **Staf Dapur / Barista** | Tablet / Monitor di area dapur/bar | Melihat pesanan masuk secara *real-time* dengan notifikasi suara, detail varian & catatan khusus, urutan waktu masuk, dan tombol ubah status (*Diproses* / *Siap Saji*). |
| **Kasir / Manajer Kafe** | Tablet / Laptop / PC Kasir | Melihat tagihan terbuka (*open bill*) per meja, menggabungkan pesanan tambahan dari meja yang sama, menandai lunas saat tamu membayar, mencetak struk, mengelola stok (*Sold Out*), dan membuat QR Code meja. |

---

## 4. Alur Pengguna Utama (User Flows)

### 4.1 Alur Pelanggan (Mobile QR)
1. Tamu duduk di meja dan memindai QR Code (contoh URL: `https://menu.namakafe.com/?meja=04`).
2. Sistem memvalidasi nomor meja dan menampilkan header meja aktif (mis. **Meja 04**).
3. Tamu menjelajahi kategori (`Semua`, `Utama`, `Pendamping`, `Minuman`, `Penutup`) atau mencari nama menu.
4. Tamu mengetuk hidangan untuk melihat detail (foto, deskripsi, komposisi, estimasi waktu, harga), memilih varian/opsi (beserta tambahan harga jika ada), dan mengisi catatan opsional (mis. *"tanpa bawang"*, *"less sugar"*).
5. Tamu menekan **"Tambah ke Tatakan"** $\rightarrow$ item masuk ke tatakan visual & keranjang (menampilkan badge jumlah dan subtotal real-time).
6. Tamu membuka ringkasan tatakan/keranjang, meninjau daftar item, Subtotal, Pajak & Layanan, lalu menekan **"Kirim ke Dapur"**.
7. Backend memvalidasi item & harga, membuat tiket pesanan dengan nomor antrean unik, dan mengirimkan konfirmasi ke layar tamu.
8. Tamu dapat melihat **Status Pesanan Meja** (*Menunggu* $\rightarrow$ *Sedang Disiapkan* $\rightarrow$ *Siap Diantar*) serta memesan menu tambahan (*order wave* berikutnya) ke tagihan meja yang sama.
9. Setelah selesai makan, tamu menuju kasir, menyebutkan nomor meja, dan membayar total tagihan (*Bayar Nanti*).

### 4.2 Alur Dapur / Barista (KDS)
1. Halaman `/kitchen` selalu terhubung ke server (*real-time* via SSE/WebSocket).
2. Saat tamu mengirim pesanan, kartu pesanan baru muncul otomatis disertai bunyi notifikasi.
3. Staf melihat nomor meja, waktu masuk, daftar item, varian, dan catatan pelanggan.
4. Staf menekan **"Mulai Siapkan"** $\rightarrow$ **"Siap Diantar"** $\rightarrow$ **"Selesai"**.

### 4.3 Alur Kasir & Admin
1. Staf masuk ke `/kasir` atau `/admin` menggunakan PIN / login staf.
2. Di tab **Meja & Tagihan**: Kasir melihat status meja (Kosong / Aktif Memesan), seluruh pesanan yang masuk di meja tersebut, subtotal + pajak/service charge, serta tombol **"Tandai Lunas & Kosongkan Meja"** setelah tamu membayar (Tunai / EDC / QRIS kasir).
3. Di tab **Menu & Stok**: Staf dapat menambah/mengedit/menghapus menu, mengubah harga, dan menyalakan toggle **Habis (Sold Out)** secara instan.
4. Di tab **QR Meja**: Staf dapat menambah nomor meja dan mengunduh/mencetak QR Code siap tempel.

---

## 5. Spesifikasi Kebutuhan Fungsional

### 5.1 Modul Pelanggan (`/` — Mobile-First Web App)
- **FR-01 — Deteksi Meja via URL:** Membaca parameter `?meja=<kode>` (validasi terhadap daftar meja aktif di server; jika tidak valid/kosong, tampilkan layar pemilihan atau pesan error scan ulang QR).
- **FR-02 — Adaptasi Spatial UI untuk HP:**
  - Di layar desktop/tablet lebar: mempertahankan split view (kiri tatakan, kanan karusel 3D + detail).
  - Di layar HP (`<= 768px` / *touch device*): mengutamakan kenyamanan jempol—navigasi kategori mudah dijangkau, karusel/daftar menu mendukung swipe mulus tanpa lag, dan tatakan saji disajikan dalam bentuk *compact preview* / *floating bar* agar area baca detail makanan tetap lega dan tidak perlu banyak scroll.
  - Menghilangkan `cursor: none` pada perangkat sentuh dan memastikan area konten tidak terpotong di berbagai rasio layar HP.
- **FR-03 — Kategori & Pencarian Dinamis:**
  - Daftar item, kategori, dan jumlah kartu di karusel harus dinamis mengikuti data API (`items.length`), tidak lagi terkunci pada 5 item.
  - Tab kategori memfilter atau menyinkronkan posisi aktif dengan kartu yang sedang dilihat.
  - Tersedia fitur pencarian cepat nama/komposisi menu (khususnya berguna saat menu > 15 item).
- **FR-04 — Tatakan Dinamis (> 5 Item):**
  - Tatakan kayu harus mampu menampilkan item yang dipesan secara dinamis (tidak terbatas 5 koordinat statis) dengan badge jumlah (`×2`, `×3`) dan opsi klik untuk melihat/mengubah porsi.
- **FR-05 — Varian Berharga & Catatan Khusus:**
  - Mendukung grup opsi (mis. *Ukuran*, *Kematangan*, *Level Pedas*, *Topping*) dengan `extra_price` (Rp 0 atau tambahan harga).
  - Tersedia input catatan per item (`max 120 karakter`).
- **FR-06 — Status Stok (*Sold Out*):**
  - Item yang ditandai habis oleh admin tampil redup dengan label **"Habis"** dan tombol *"Tambah ke Tatakan"* dinonaktifkan.
- **FR-07 — Keranjang & Multi-Gelombang Pesanan (*Open Bill*):**
  - Menyimpan keranjang sementara di `localStorage` per meja (agar tidak hilang jika browser ter-refresh).
  - Menampilkan tab/drawer **"Pesanan Terkirim"** agar tamu bisa memantau status makanan yang sudah dipesan dan total tagihan berjalan meja tersebut.

### 5.2 Modul Dapur / Barista (`/kitchen`)
- **FR-08 — Live Order Board:** Menampilkan daftar pesanan aktif diurutkan dari yang paling lama menunggu (*FIFO*).
- **FR-09 — Audio & Visual Alert:** Notifikasi suara dan highlight visual ketika ada pesanan baru masuk (dilengkapi tombol *Mute/Unmute* dan tombol aktivasi audio awal sesuai kebijakan browser).
- **FR-10 — Manajemen Status Tiket:** Perubahan status per pesanan (`pending` $\rightarrow$ `preparing` $\rightarrow$ `ready` $\rightarrow$ `served`) yang langsung tersinkronisasi ke layar tamu dan kasir.

### 5.3 Modul Kasir & Admin (`/kasir`, `/admin`)
- **FR-11 — Autentikasi Staf:** Akses halaman `/kitchen`, `/kasir`, dan `/admin` dilindungi PIN/password staf (session token / cookie).
- **FR-12 — Rekap Open Bill per Meja:**
  - Menggabungkan semua pesanan (*wave* 1, 2, dst.) dalam satu sesi meja yang sama hingga meja ditutup.
  - Perhitungan otomatis **Subtotal**, **Service Charge (opsional, mis. 5%)**, **Pajak PB1 (mis. 10%)**, dan **Grand Total** (persentase dapat dikonfigurasi).
  - Mendukung pencatatan metode pembayaran saat tutup tagihan (*Tunai*, *QRIS Kasir*, *Debit/Kartu*) dan fitur cetak struk via `window.print()` (format layout 58mm/80mm).
- **FR-13 — Manajemen Menu & Meja:**
  - CRUD kategori dan item menu (nama, deskripsi, komposisi, kalori, estimasi waktu, harga dasar, foto, daftar varian + harga tambahan).
  - Toggle cepat **Tersedia / Habis** (*1-click sold out*).
  - CRUD meja dan generator QR Code per meja (dapat diunduh PNG/SVG atau dicetak langsung).

### 5.4 Modul Backend & API
- **FR-14 — Validasi & Kalkulasi Server-Side:** Total harga, harga varian, pajak, dan service charge wajib dihitung ulang di server saat `POST /api/orders` berdasarkan data database, bukan menerima total angka dari klien.
- **FR-15 — Real-Time Event Stream:** Menggunakan **Server-Sent Events (SSE)** atau **WebSocket** untuk mendorong pembaruan pesanan baru ke `/kitchen`, `/kasir`, dan status pesanan ke layar tamu.

---

## 6. Spesifikasi Kebutuhan Non-Fungsional

1. **Performa Mobile & Jaringan Seluler:**
   - Semua gambar menu wajib dikonversi ke `.webp` terkompresi (target **< 100 KB** per gambar hidangan, dimensi cukup 600×600 px; background ruangan & tatakan **< 200 KB**).
   - Terapkan *lazy loading* gambar untuk item yang tidak berada di layar utama.
   - Efek `backdrop-filter: blur(...)` dan animasi 3D harus memiliki fallback ringan / dibatasi lapisannya agar tetap lancar (60fps atau stabil) di HP Android kelas menengah ke bawah.
2. **Keamanan:**
   - Hilangkan penggunaan `innerHTML` dengan data dinamis; gunakan rendering JSX React agar aman dari XSS.
   - Terapkan *rate limiting* pada endpoint `POST /api/orders` untuk mencegah spam pesanan palsu.
   - Proteksi rute API staf (`/api/admin/*`, `/api/kitchen/*`, `/api/kasir/*`) dengan autentikasi.
3. **Kegunaan (*Usability*):**
   - Ukuran tombol sentuh minimum **44×44 px**.
   - Kontras teks terhadap latar kaca (*frosted glass*) memenuhi standar keterbacaan di luar ruangan/pencahayaan terang.
4. **Reliabilitas:**
   - Jika koneksi internet tamu terputus saat mengirim pesanan, tampilkan pesan error yang jelas dengan tombol **"Coba Lagi"** tanpa menghapus isi keranjang tamu.

---

## 7. Arsitektur Teknis & Model Data

### 7.1 Stack Teknologi (Selaras dengan `package.json`)
- **Frontend:** React 19 + TypeScript + Vite + Tailwind CSS v4 + Lucide React + Motion.
- **Backend:** Node.js + Express (sudah terpasang di `package.json`), dengan real-time update menggunakan **SSE (Server-Sent Events)** (ringan tanpa butuh library eksternal tambahan).
- **Database:**
  - **Tahap Awal / Single Outlet Lokal:** SQLite (mis. `better-sqlite3` atau Prisma + SQLite) — mudah di-backup, nol konfigurasi eksternal.
  - **Tahap Cloud / Multi-Perangkat Stabil:** PostgreSQL (mis. Supabase / Neon / Railway).

### 7.2 Skema Database Inti
1. **`cafe_tables`**
   - `id`, `code` (mis. `"04"`), `label` (mis. `"Meja 04"`), `is_active`, `current_session_id`
2. **`categories`**
   - `id`, `name` (mis. `"Utama"`, `"Minuman"`), `sort_order`
3. **`menus`**
   - `id`, `category_id`, `name`, `description`, `ingredients`, `calories`, `prep_minutes`, `base_price`, `image_url`, `is_available`, `sort_order`
4. **`menu_options`**
   - `id`, `menu_id`, `group_label` (mis. `"Kematangan"`), `option_name` (mis. `"Extra Wagyu"`), `extra_price`, `is_default`
5. **`orders`**
   - `id`, `order_number` (mis. `"ORD-0042"`), `table_id`, `table_session_id`, `status` (`pending` | `preparing` | `ready` | `served` | `cancelled`), `payment_status` (`unpaid` | `paid`), `payment_method` (`null` | `cash` | `qris_kasir` | `card`), `subtotal`, `service_charge`, `tax`, `grand_total`, `created_at`, `updated_at`
6. **`order_items`**
   - `id`, `order_id`, `menu_id`, `menu_name_snapshot`, `selected_option_snapshot`, `unit_price_snapshot`, `qty`, `notes`

### 7.3 Daftar Endpoint API Utama
- **Publik (Tamu):**
  - `GET /api/public/table/:code` — Info meja, konfigurasi pajak/service, dan pesanan aktif pada sesi meja saat ini.
  - `GET /api/public/menus` — Daftar kategori, menu aktif/sold out, dan opsi varian.
  - `POST /api/public/orders` — Kirim pesanan baru untuk meja tertentu.
  - `GET /api/public/stream?table=:code` — SSE update status pesanan meja tamu.
- **Staf (Dapur / Kasir / Admin — wajib auth PIN):**
  - `POST /api/staff/login` — Verifikasi PIN staf.
  - `GET /api/staff/orders` & `GET /api/staff/stream` — Feed pesanan masuk & update *real-time*.
  - `PATCH /api/staff/orders/:id/status` — Ubah status masak/antar.
  - `POST /api/staff/tables/:code/settle` — Tandai seluruh pesanan aktif meja lunas dan tutup sesi meja.
  - `POST/PUT/DELETE /api/staff/menus` & `PATCH /api/staff/menus/:id/availability` — Kelola menu & stok.

---

## 8. Roadmap Implementasi

### Fase 0 — Pembersihan & Migrasi Prototype (Fondasi)
- Ganti metadata `"VirtualFit: Spatial Try-On"` di `index.html` dan `metadata.json` ke branding **Bistro Ruang**.
- Pindahkan kode UI dari `index.html` menjadi komponen modular React + TypeScript di `src/` (`MenuArc`, `SpatialTray`, `DishDetail`, `OrderDrawer`, `ActiveOrders`).
- Optimasi aset gambar di `src/assets/images/` ke `.webp`.

### Fase 1 — MVP Operasional Kafe (QR Mobile + Dapur + Kasir Pay Later)
- Dukungan parameter meja `?meja=XX` + tampilan mobile-first yang optimal untuk HP tamu.
- Backend Express + Database (SQLite/PostgreSQL) + API order & validasi harga server.
- Dukungan > 5 menu dinamis, varian berharga, catatan item, dan status *Sold Out*.
- Halaman `/kitchen` (KDS real-time + notifikasi suara) dan `/kasir` (Open Bill meja + tandai lunas).
- Halaman `/admin` untuk kelola menu & cetak QR Code tiap meja.

### Fase 2 — Peningkatan Operasional
- Integrasi cetak struk thermal 58mm/80mm (Kasir & Dapur).
- Laporan penjualan harian, menu terlaris, dan jam ramai.
- Diskon/voucher dan jam operasional otomatis (*auto-close* order di luar jam buka).

### Fase 3 — Pembayaran Digital & Fitur Lanjutan
- Integrasi pembayaran QRIS / Virtual Account / E-Wallet langsung di HP tamu (Midtrans / Xendit) dengan webhook verifikasi otomatis.
- Opsi asisten rekomendasi menu berbasis AI (memanfaatkan `@google/genai` yang sudah ada di `package.json`), misalnya rekomendasi pasangan minuman/makanan sesuai selera tamu.

---

## 9. Kriteria Keberhasilan (MVP Launch Checklist)
- [ ] Tamu bisa scan QR meja berbeda (`?meja=01`, `?meja=02`, dst.) di HP Android & iOS dan melihat menu dalam **< 3 detik** di koneksi 4G.
- [ ] Tamu bisa memesan lebih dari 1 kali di meja yang sama (*open bill*) dengan varian dan catatan khusus.
- [ ] Pesanan muncul di layar `/kitchen` dalam **< 2 detik** setelah tamu menekan *"Kirim ke Dapur"*.
- [ ] Kasir dapat melihat total tagihan per meja (termasuk pajak/layanan) dan menutup tagihan setelah dibayar.
- [ ] Staf dapat menandai menu *Habis* dan perubahan langsung terlihat di HP tamu.

---

## 10. Keputusan Terkonfirmasi
1. **Nama Kafe/Restoran:** **TokoKita** (konfigurasi pajak default PB1 10%, dapat diubah di pengaturan/database).
2. **Lingkungan Server:** **Server Lokal Kafe** (Express + Vite berjalan di PC kasir/server lokal, diakses tamu lewat jaringan Wi-Fi lokal).
3. **Database:** **SQLite Lokal** menggunakan `node:sqlite` bawaan Node.js v22 (tanpa perlu setup server database eksternal).
