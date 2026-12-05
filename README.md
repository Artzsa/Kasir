# TokoKita — QR Menu & Kasir

Aplikasi restoran all-in-one: menu digital lewat QR, pemesanan mandiri dari meja tamu, layar dapur (KDS), manajemen stok bahan baku, dan kasir — semuanya dalam satu server.

## Fitur

### Tamu (Customer)
- Menu digital yang diakses lewat QR per meja.
- Carousel menu: tap kartu tengah untuk menambah ke tray, tap kartu samping untuk fokus.
- Tray/keranjang pesanan, termasuk tampilan mobile di atas carousel.
- Reservasi meja dengan nama, nomor telepon, jumlah tamu, dan meja.
- Status pesanan real-time.

### Dapur (Kitchen / KDS)
- Tiket pesanan masuk otomatis dengan 3 kolom status: **Baru**, **Dimasak**, **Siap Antar**.
- Pencarian berdasarkan meja, nomor order, menu, atau catatan.
- Cetak tiket dapur (format thermal 72mm).
- Monitoring stok bahan baku dengan alert stok menipis/habis.
- Restock, pemakaian, dan pencatatan **waste**.
- **Stok opname** harian: input stok fisik, selisih disesuaikan otomatis, plus riwayat.
- Riwayat penyesuaian stok (restock / terpakai / waste / koreksi).
- **Laporan shift** per tanggal: ringkasan pesanan, item, selesai, batal, rata-rata waktu, top menu, dan export CSV.

### Kasir (Cashier)
- Open bill / daftar pesanan berjalan.
- Pembayaran dan penyelesaian bill.
- Ringkasan transaksi.

### Admin
- CRUD menu dan kategori.
- CRUD bahan baku (nama, satuan, stok, minimum stok).
- Pengaturan meja dan generate QR.
- Pengaturan background menu.
- Manajemen PIN staf per role.

## Peran & PIN

Setiap role punya PIN sendiri. Admin dapat mengakses semua area staf.

| Role    | PIN default | Halaman     |
| ------- | ----------- | ----------- |
| Admin   | `1234`      | `/admin`    |
| Dapur   | `1111`      | `/kitchen`  |
| Kasir   | `2222`      | `/kasir`    |

> **Penting:** ganti semua PIN default lewat halaman Admin sebelum dipakai di produksi.

## Tech Stack

- **Frontend:** React 19 + TypeScript + Vite + Tailwind CSS 4 + Motion + Lucide
- **Backend:** Express 4 + TypeScript (dijalankan via `tsx`)
- **Database:** SQLite (modul bawaan `node:sqlite`)
- **QR:** `qrcode`

## Kebutuhan

- **Node.js >= 22.5** (karena memakai `node:sqlite`)
- npm

## Menjalankan

```bash
npm install
npm run dev
```

Server berjalan di `http://localhost:3000` dan menampilkan URL Wi-Fi untuk diakses dari HP tamu.

### Halaman

| Halaman        | URL         |
| -------------- | ----------- |
| Menu tamu      | `/`         |
| Dapur (KDS)    | `/kitchen`  |
| Kasir          | `/kasir`    |
| Admin          | `/admin`    |

### Build produksi

```bash
npm run build
npm start
```

## Struktur Folder

```
.
├── server/            # Express API, auth, dan skema/migrasi SQLite
│   ├── index.ts       # Entry server
│   ├── routes.ts      # Route publik & staf + guard role
│   ├── auth.ts        # Verifikasi token & role staf
│   └── db.ts          # Skema, migrasi, query
├── src/
│   ├── pages/         # CustomerMenuPage, KitchenPage, CashierPage, AdminPage
│   ├── components/    # MenuArc, StaffPinGate, dll.
│   ├── types.ts       # Tipe bersama
│   └── main.tsx
├── data/              # Database SQLite (tidak di-commit)
├── index.html
└── package.json
```

## Catatan Data

- Database SQLite tersimpan di `data/tokokita.db` dan **tidak** ikut ke Git (lihat `.gitignore`).
- Folder `node_modules/`, `dist/`, dan file `.env*` juga diabaikan.
- Hasil clone baru akan membuat database kosong secara otomatis saat server pertama kali jalan.

## Lisensi

Proyek privat/internal.
