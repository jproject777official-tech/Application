<?php
require_once __DIR__ . '/config.php';
$csrfToken = ensureCsrfToken();
?>
<!DOCTYPE html>
<html lang="id">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Generator Soal - Madrasah AI</title>
    <link href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.0/dist/css/bootstrap.min.css" rel="stylesheet">
    <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/bootstrap-icons@1.11.1/font/bootstrap-icons.css">
    <link href="https://fonts.googleapis.com/css2?family=Nunito:wght@400;600;700&display=swap" rel="stylesheet">
    <style>
        body { background: url('tech_bg_abstract.png') no-repeat center center fixed; background-size: cover; font-family: 'Nunito', sans-serif; min-height: 100vh; display: flex; flex-direction: column; position: relative; }
        body::before { content: ""; position: fixed; top: 0; left: 0; width: 100%; height: 100%; background: rgba(11, 26, 48, 0.75); z-index: -1; pointer-events: none; }
        .container { flex: 1; z-index: 1; position: relative; }
        .card { border: 1px solid rgba(255,255,255,.15); border-radius: 15px; box-shadow: 0 20px 50px rgba(0,0,0,.4); backdrop-filter: blur(16px); -webkit-backdrop-filter: blur(16px); background: rgba(255,255,255,.88); }
        .card-header { background-color: transparent; border-bottom: 1px solid rgba(0,0,0,.08); color: #333; padding: 20px; }
        .card-header h4 { font-weight: 800; margin: 0; background: linear-gradient(135deg,#0052d4,#4364f7); -webkit-background-clip: text; -webkit-text-fill-color: transparent; letter-spacing: .5px; }
        .btn-primary { background: linear-gradient(135deg,#0052d4,#4364f7,#6fb1fc); border: none; transition: all .3s ease; box-shadow: 0 4px 15px rgba(67,100,247,.3); border-radius: 8px; }
        .btn-primary:hover { transform: translateY(-2px); box-shadow: 0 8px 25px rgba(67,100,247,.5); background: linear-gradient(135deg,#0044b3,#3651c9,#5c99e6); }
        .form-control,.form-select { background-color: rgba(255,255,255,.7); border: 1px solid rgba(0,0,0,.1); border-radius: 8px; padding: 10px 15px; transition: all .3s ease; }
        .form-control:focus,.form-select:focus { box-shadow: 0 0 0 .25rem rgba(67,100,247,.2); border-color: #4364f7; background-color: #fff; }
        .form-label { font-weight: 600; color: #444; }
        .footer { text-align: center; padding: 20px; color: rgba(255,255,255,.9); font-size: .9rem; margin-top: auto; text-shadow: 0 2px 4px rgba(0,0,0,.5); }
    </style>
</head>
<body>
<div class="container mt-5 mb-5">
    <div class="row justify-content-center">
        <div class="col-md-8">
            <div class="card shadow">
                <div class="card-header text-center"><h4><i class="bi bi-file-earmark-text"></i> Aplikasi Pembuat Soal MIMUSA</h4></div>
                <div class="card-body p-4">
                    <form action="cetak.php" method="POST" target="_blank" enctype="multipart/form-data">
                        <input type="hidden" name="csrf_token" value="<?= htmlspecialchars($csrfToken, ENT_QUOTES, 'UTF-8') ?>">
                        <h5 class="mb-3 text-muted">1. Data Ujian</h5>
                        <div class="row mb-3">
                            <div class="col"><label class="form-label">Jenis Ujian</label><select name="jenis_ujian" class="form-select"><option value="STS">STS (Sumatif Tengah Semester)</option><option value="SAS">SAS (Sumatif Akhir Semester)</option><option value="UH">Ulangan Harian</option></select></div>
                            <div class="col"><label class="form-label">Semester</label><select name="semester" class="form-select"><option value="Ganjil">Ganjil</option><option value="Genap">Genap</option></select></div>
                        </div>
                        <div class="row mb-3"><div class="col"><label class="form-label">Mata Pelajaran</label><input type="text" name="mapel" class="form-control" placeholder="Contoh: Fiqih" required></div></div>
                        <div class="row mb-3">
                            <div class="col"><label class="form-label">Kelas</label><select name="kelas" class="form-select"><option value="1 (Satu)">1 (Satu)</option><option value="2 (Dua)">2 (Dua)</option><option value="3 (Tiga)">3 (Tiga)</option><option value="4 (Empat)">4 (Empat)</option><option value="5 (Lima)">5 (Lima)</option><option value="6 (Enam)">6 (Enam)</option></select></div>
                            <div class="col"><label class="form-label">Topik / Materi Spesifik</label><input type="text" name="topik" class="form-control" placeholder="Contoh: Salat Jamak Qasar, Salat Rawatib" required></div>
                        </div>
                        <hr><h5 class="mb-3 text-muted">2. Konfigurasi Soal</h5>
                        <div class="row mb-3">
                            <div class="col"><label class="form-label">Jumlah Pilihan Ganda (PG)</label><input type="number" name="jumlah_pg" class="form-control" value="10" min="1" max="50"></div>
                            <div class="col"><label class="form-label">Jumlah Isian</label><input type="number" name="jumlah_isian" class="form-control" value="5" min="1" max="20"></div>
                        </div>
                        <div class="row mb-4"><div class="col"><div class="p-3 border rounded bg-light"><label class="form-label fw-bold">Upload Gambar Referensi (Opsional)</label><input type="file" name="gambar_referensi[]" class="form-control" accept="image/*" multiple><small class="d-block text-muted mt-1">Bapak/Ibu bisa mengupload beberapa gambar. Sistem akan merujuk pada gambar-gambar ini saat membuat soal.</small></div></div></div>
                        <div class="alert alert-light border"><small><i class="bi bi-info-circle"></i>&emsp;Sistem akan menggunakan Technology Engine X by J Project untuk menyusun soal secara otomatis.</small></div>
                        <button type="submit" class="btn btn-primary w-100 py-2 fw-bold">Generate & Cetak Soal</button>
                    </form>
                </div>
            </div>
        </div>
    </div>
</div>
<div class="footer"><small>&copy; <?= date('Y') ?> MI Muhammadiyah 01 Ledoktempuro. All Rights Reserved.</small><br><small class="text-white-50">Developed Technology by J PROJECT </small></div>
</body></html>