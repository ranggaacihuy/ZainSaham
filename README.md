<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="frontend/src/assets/logo-dark.png">
    <img src="frontend/src/assets/logo-light.png" alt="Logo ZainSaham" width="110">
  </picture>
</p>

<h1 align="center">ZainSaham</h1>

<p align="center">
  Web app untuk menganalisis saham di Bursa Efek Indonesia. Setiap emiten punya chart harga, indikator teknikal, data fundamental, dan berita. Saham bisa disimpan ke watchlist, dibandingkan sampai tiga sekaligus, atau dianalisis dengan AI. Hasil analisis AI hanya bahan pertimbangan dan tidak berisi rekomendasi beli atau jual.
</p>

## Requirements

- Docker dengan Docker Compose. Docker Desktop di Windows dan macOS sudah menyertakan keduanya.
- Koneksi internet, karena harga dan data fundamental diambil dari Yahoo Finance, berita dari Bing News, dan daftar emiten dari TradingView.
- Gemini API key dari [Google AI Studio](https://aistudio.google.com/apikey) kalau ingin memakai fitur AI.

## Getting started

Clone repository ini, buka terminal di folder `ZainSaham`, lalu copy file konfigurasi backend:

```bash
cp backend/.env.example backend/.env
```

Isi `GEMINI_API_KEY` di `backend/.env`. Tanpa API key, aplikasi tetap jalan, hanya fitur AI yang tidak bisa dipakai. Setelah itu build dan jalankan semua container:

```bash
docker compose up -d --build
```

Saat pertama kali dijalankan, backend melakukan seeding database lebih dulu: akun demo, IHSG, dan 100 emiten terbesar beserta harga lima tahun, data fundamental, dan berita. Prosesnya sekitar 5 menit. Selama itu http://localhost:3000 sudah bisa dibuka, tetapi datanya masih kosong dan login belum bisa. Pantau progress-nya lewat log:

```bash
docker compose logs -f backend
```

Backend siap setelah log menampilkan `ZainSaham API berjalan di http://0.0.0.0:8000`. Tekan Ctrl+C untuk berhenti memantau log. Container tetap berjalan di background.

## Demo account

Login dengan email `demo@zainsaham.test` dan password `demo12345`. Akun ini dibuat otomatis setiap kali database baru di-seed.

## Restarting after changes

Container berjalan dari image hasil build, jadi perubahan pada `.env` atau source code baru terpakai setelah container di-recreate. `docker compose restart` hanya menyalakan ulang container yang lama, sehingga perubahan itu tidak ikut terbaca.

| Change | Command |
| --- | --- |
| `backend/.env` | `docker compose up -d backend` |
| Source code backend (`backend/`) | `docker compose up -d --build backend` |
| Source code frontend (`frontend/`) | `docker compose up -d --build frontend` |
| Beberapa sekaligus atau tidak yakin | `docker compose up -d --build` |

Database tersimpan di Docker volume, jadi akun, watchlist, dan data saham tetap ada setelah container di-recreate. Setelah frontend di-build ulang, refresh halaman di browser. Kalau tampilan lama masih muncul, lakukan hard refresh dengan Ctrl+Shift+R.

## Updating market data

Selama backend berjalan, scheduler meng-update data secara otomatis. Harga diambil setiap 15 menit pada jam bursa (09.00 sampai 16.30 WIB di hari kerja) dan sekali lagi pukul 17.00. Berita di-update setiap jam, sedangkan data fundamental dan daftar emiten setiap Senin pagi.

Untuk update manual, jalankan `zainsaham-sync` di dalam container backend:

| Command | Description |
| --- | --- |
| `docker compose exec backend zainsaham-sync` | Update harga, data fundamental, dan berita semua emiten |
| `docker compose exec backend zainsaham-sync BBCA TLKM` | Update emiten tertentu saja |
| `docker compose exec backend zainsaham-sync -only=news` | Update satu jenis data: `prices`, `fundamentals`, `news`, atau `listings` |
| `docker compose exec backend zainsaham-sync -only=listings` | Menambahkan emiten baru dari daftar emiten terbesar BEI |
| `docker compose exec backend zainsaham-sync -range=5y` | Mengambil harga dengan range lain, dari `5d` sampai `max` |

Bantuan lengkap ada di `docker compose exec backend zainsaham-sync -h`.

## Configuration

Semua setting backend ada di `backend/.env`. Yang paling sering diubah:

| Variable | Description |
| --- | --- |
| `GEMINI_API_KEY` | API key Gemini untuk analisis dan tanya jawab AI |
| `LISTINGS_LIMIT` | Jumlah emiten terbesar yang diambil, default 100 (0 berarti semua emiten) |
| `NEWS_LIMIT` | Jumlah maksimal berita per emiten setiap kali update |
| `SCHEDULER_ENABLED` | Isi `false` untuk mematikan update otomatis |

Di Docker, host, port, dan lokasi database diatur oleh `docker-compose.yml`, jadi nilai `APP_HOST`, `APP_PORT`, `DB_CONNECTION`, dan `DB_DATABASE` di `.env` tidak dipakai.

## Stopping the app

Command ini mematikan semua container tanpa menghapus data:

```bash
docker compose down
```

Untuk mulai lagi dari database kosong, hapus volume database lalu jalankan ulang. Semua akun, watchlist, dan riwayat analisis ikut terhapus, lalu database di-seed ulang seperti saat pertama kali dijalankan.

```bash
docker compose down -v
docker compose up -d --build
```
