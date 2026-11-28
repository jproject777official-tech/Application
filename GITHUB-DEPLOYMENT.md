# Deployment — Aplikasi Pembuat Soal MIMUSA

## Penting: GitHub bukan server PHP
Repository ini menyimpan source code. GitHub Pages tidak menjalankan PHP. Jalankan aplikasi pada layanan hosting yang mendukung PHP 8.1+ dengan ekstensi curl, fileinfo, session, dan HTTPS.

## API Gemini dan rate limits
- Simpan GEMINI_API_KEYS pada environment/secrets server backend, bukan di repository, HTML, JavaScript, atau GitHub Pages.
- Format: GEMINI_API_KEYS=KEY_1,KEY_2.
- Gunakan project dan API key sesuai kebijakan Google, kuota, dan billing resmi.
- Jangan membuat banyak key/proyek untuk mengakali rate limits atau batas gratis.
- HTTP 429 menandakan rate/quota limit. Failover hanya dapat membantu bila key berikutnya benar-benar memiliki kuota independen yang sah. Jika semua key terkena limit, sistem harus menunggu reset kuota atau memakai kuota/billing resmi.
- Key yang pernah tertulis pada source lama sebaiknya segera direvoke/rotasi.

## Konfigurasi
Environment variable: GEMINI_API_KEYS. Alternatif: GEMINI_API_KEY_1 sampai GEMINI_API_KEY_10.
Pastikan api_counter.txt writable oleh PHP.

## File
index.php, cetak.php, config.php, proxy_gambar.php, logo.png, tech_bg_abstract.png, api_counter.txt.
