# MIMUSA — GitHub Pages + Cloudflare Worker

Versi ini mempertahankan tampilan dan alur aplikasi awal, tetapi mengubah lapisan backend PHP menjadi API serverless Cloudflare Worker sehingga frontend dapat berjalan di GitHub Pages.

## Arsitektur

GitHub Pages (index.html + app.js + aset) → Cloudflare Worker → Gemini API.

API key Gemini tidak pernah dikirim ke browser dan tidak boleh disimpan di repository.

## Konfigurasi Worker

Buat secret:

```bash
npx wrangler secret put GEMINI_API_KEY
```

Masukkan satu API key Gemini yang aktif dan dibatasi hanya untuk Gemini API.

Deploy:

```bash
npx wrangler deploy
```

Salin URL Worker, lalu ubah `API_URL` di `app.js`.

## GitHub Pages

Repository Settings → Pages → Deploy from branch → main → /(root).

URL yang diharapkan:
https://jproject777official-tech.github.io/Application/

## API / kuota

Tidak ada aplikasi yang dapat menjamin Google tidak pernah mengembalikan 429/403/503. Worker menggunakan `x-goog-api-key`, menyimpan key server-side, melakukan exponential backoff untuk 429/5xx, dan tidak mencoba mengakali quota dengan membuat/berganti banyak key.

Untuk pemakaian produksi, gunakan project/billing/quota Google yang sesuai. Batas Gemini diterapkan pada level project, jadi menaruh banyak key dari project yang sama bukan solusi untuk quota.

## Aset

Letakkan `logo.png` dan `tech_bg_abstract.png` di root repository agar tampilan tetap sama seperti aplikasi awal.
