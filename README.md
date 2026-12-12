# Nabla — Fleet Management & AR Courier System

Aplikasi desktop & web pemantauan armada kurir berbasis **Tauri**, **Leaflet**, dan **OSRM** dengan sinkronisasi *real-time* antara **Dashboard Admin** dan **Aplikasi Kurir**.

## Fitur Utama
- **Navigasi AR & Peta Live:** Pelacakan posisi kurir, simulasi rute jalan raya OSRM, dan kompas arah tujuan.
- **Dashboard Admin Armada:** Manajemen tambah/hapus kurir, penugasan order cepat, dan pemantauan seluruh armada sekaligus.
- **Bukti Foto Paket (POD) & Chat Live:** Komunikasi dua arah antara Admin dan Kurir dengan dukungan kamera langsung maupun unggah file gambar terkompresi.
- **Cetak Struk & Laporan PDF:** Pembuatan rekap pengiriman harian siap cetak.

## Cara Menjalankan (Development)
```bash
npm install
WEBKIT_DISABLE_DMABUF_RENDERER=1 LIBGL_ALWAYS_SOFTWARE=1 npm run tauri dev
