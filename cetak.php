<?php
require_once __DIR__ . '/config.php';
if (session_status() !== PHP_SESSION_ACTIVE) session_start();
if ($_SERVER['REQUEST_METHOD'] !== 'POST') { header('Location: index.php'); exit; }
verifyCsrfToken($_POST['csrf_token'] ?? null);
if (!function_exists('curl_init')) jsonError('Server belum mengaktifkan ekstensi PHP cURL.', 500);
$validApiKeys = getGeminiApiKeys();
if (!$validApiKeys) jsonError('Konfigurasi API Gemini belum tersedia. Atur GEMINI_API_KEYS di environment server.', 500);
function h(string $v): string { return htmlspecialchars($v, ENT_QUOTES, 'UTF-8'); }
function getRoundRobinStartIndex(int $count): int {
    $file = __DIR__ . '/api_counter.txt';
    if (!is_file($file)) @file_put_contents($file, '0', LOCK_EX);
    $fp = @fopen($file, 'c+'); if (!$fp) return 0;
    $idx = 0; if (flock($fp, LOCK_EX)) { rewind($fp); $idx = max(0, (int)stream_get_contents($fp)) % $count; flock($fp, LOCK_UN); }
    fclose($fp); return $idx;
}
function saveNextRoundRobinIndex(int $index, int $count): void {
    $fp = @fopen(__DIR__ . '/api_counter.txt', 'c+'); if (!$fp) return;
    if (flock($fp, LOCK_EX)) { ftruncate($fp, 0); rewind($fp); fwrite($fp, (string)(($index + 1) % $count)); fflush($fp); flock($fp, LOCK_UN); } fclose($fp);
}
function geminiRequest(string $key, array $payload): array {
    $url = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=' . rawurlencode($key);
    $body = json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    if ($body === false) return ['ok'=>false,'retryable'=>false,'error'=>'Payload JSON tidak valid.'];
    $ch = curl_init($url);
    curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER=>true,CURLOPT_POST=>true,CURLOPT_POSTFIELDS=>$body,CURLOPT_HTTPHEADER=>['Content-Type: application/json'],CURLOPT_SSL_VERIFYPEER=>true,CURLOPT_SSL_VERIFYHOST=>2,CURLOPT_CONNECTTIMEOUT=>10,CURLOPT_TIMEOUT=>90,CURLOPT_FOLLOWLOCATION=>false]);
    $response = curl_exec($ch); $curlError = curl_error($ch); $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE); curl_close($ch);
    if ($response === false) return ['ok'=>false,'retryable'=>true,'error'=>$curlError ?: 'Koneksi ke Gemini gagal.'];
    $decoded = json_decode($response, true);
    if ($code >= 200 && $code < 300 && isset($decoded['candidates'][0]['content']['parts'][0]['text'])) return ['ok'=>true,'data'=>$decoded];
    $retryable = ($code === 429 || $code >= 500 || $code === 0);
    return ['ok'=>false,'retryable'=>$retryable,'error'=>$decoded['error']['message'] ?? 'Respon API tidak valid.','http_code'=>$code];
}
function validateSoalData(array $data, int $pgCount, int $essayCount, int $imageCount): array {
    if (!isset($data['soal_pg']) || !is_array($data['soal_pg']) || !isset($data['soal_uraian']) || !is_array($data['soal_uraian'])) throw new RuntimeException('Struktur soal tidak tersedia.');
    if (count($data['soal_pg']) !== $pgCount || count($data['soal_uraian']) !== $essayCount) throw new RuntimeException('Jumlah soal dari AI tidak sesuai permintaan.');
    $used = [];
    foreach ($data['soal_pg'] as $item) {
        if (!isset($item['pertanyaan'],$item['pilihan'],$item['kunci'])) throw new RuntimeException('Struktur PG tidak lengkap.');
        foreach (['a','b','c','d'] as $opt) if (!isset($item['pilihan'][$opt])) throw new RuntimeException('Pilihan PG tidak lengkap.');
        if (!in_array(strtolower((string)$item['kunci']), ['a','b','c','d'], true)) throw new RuntimeException('Kunci PG tidak valid.');
        if (!empty($item['referensi_gambar'])) $used[] = (int)$item['referensi_gambar'];
    }
    foreach ($data['soal_uraian'] as $item) { if (!isset($item['pertanyaan'],$item['kunci'])) throw new RuntimeException('Struktur uraian tidak lengkap.'); if (!empty($item['referensi_gambar'])) $used[] = (int)$item['referensi_gambar']; }
    if ($imageCount > 0) { sort($used); $expected = range(1,$imageCount); sort($expected); if ($used !== $expected) throw new RuntimeException('Referensi gambar AI tidak valid.'); }
    return $data;
}
$mapelRaw=trim((string)($_POST['mapel']??'')); $kelasRaw=trim((string)($_POST['kelas']??'')); $topikRaw=trim((string)($_POST['topik']??'')); $jenis=(string)($_POST['jenis_ujian']??''); $semester=(string)($_POST['semester']??''); $jml_pg=(int)($_POST['jumlah_pg']??10); $jml_isian=(int)($_POST['jumlah_isian']??5);
if ($mapelRaw==='' || strlen($mapelRaw)>150 || $topikRaw==='' || strlen($topikRaw)>2000) jsonError('Mata pelajaran atau materi tidak valid.',400);
if (!in_array($jenis,['STS','SAS','UH'],true) || !in_array($semester,['Ganjil','Genap'],true)) jsonError('Jenis ujian atau semester tidak valid.',400);
if ($jml_pg<1 || $jml_pg>50 || $jml_isian<1 || $jml_isian>20) jsonError('Jumlah soal di luar batas yang diizinkan.',400);
$mapel=h($mapelRaw); $kelas=h($kelasRaw); $topik=h($topikRaw);
$namaUjian=['STS'=>'SUMATIF TENGAH SEMESTER','SAS'=>'SUMATIF AKHIR SEMESTER','UH'=>'ULANGAN HARIAN'];
$judulLengkap='SOAL '.$namaUjian[$jenis].' '.strtoupper(h($semester));
$uploadedImagesData=[]; $gambarParts=[]; $totalUploadBytes=0; $allowedMimeTypes=['image/jpeg','image/png','image/webp','image/gif'];
if (isset($_FILES['gambar_referensi']) && is_array($_FILES['gambar_referensi']['name'])) {
    $fileCount=count($_FILES['gambar_referensi']['name']); if ($fileCount>10) jsonError('Maksimal 10 gambar.',400);
    foreach ($_FILES['gambar_referensi']['name'] as $i=>$name) {
        $err=(int)($_FILES['gambar_referensi']['error'][$i]??UPLOAD_ERR_NO_FILE); if ($err===UPLOAD_ERR_NO_FILE) continue; if ($err!==UPLOAD_ERR_OK) jsonError('Upload gambar gagal.',400);
        $tmp=$_FILES['gambar_referensi']['tmp_name'][$i]??''; $size=(int)($_FILES['gambar_referensi']['size'][$i]??0);
        if (!$tmp || !is_uploaded_file($tmp)) jsonError('File upload tidak valid.',400);
        if ($size<=0 || $size>2*1024*1024) jsonError('Ukuran tiap gambar maksimal 2 MB.',400);
        $mime=function_exists('mime_content_type')?mime_content_type($tmp):''; if (!in_array($mime,$allowedMimeTypes,true) || @getimagesize($tmp)===false) jsonError('Format gambar tidak valid.',400);
        $totalUploadBytes += $size; if ($totalUploadBytes>10*1024*1024) jsonError('Total upload maksimal 10 MB.',400);
        $bytes=file_get_contents($tmp); if ($bytes===false) jsonError('Gagal membaca gambar.',400); $base64=base64_encode($bytes); $idx=count($uploadedImagesData)+1;
        $uploadedImagesData[$idx]=['mime'=>$mime,'src'=>'data:'.$mime.';base64,'.$base64]; $gambarParts[]=['inlineData'=>['mimeType'=>$mime,'data'=>$base64]];
    }
}
$promptText="Bertindaklah sebagai Guru Madrasah profesional. Buatkan soal ujian $jenis untuk mata pelajaran $mapel Kelas $kelas SD/MI.\nMaterinya tentang: $topik.";
$strukturJson="{\n    \"soal_pg\": [\n        {\"no\": 1, \"pertanyaan\": \"...\", \"referensi_gambar\": null, \"pilihan\": {\"a\": \"...\", \"b\": \"...\", \"c\": \"...\", \"d\": \"...\"}, \"kunci\": \"a\"}\n    ],\n    \"soal_uraian\": [\n        {\"no\": 1, \"pertanyaan\": \"...\", \"referensi_gambar\": null, \"kunci\": \"...\"}\n    ]\n}";
if ($uploadedImagesData) { $n=count($uploadedImagesData); $promptText.="\n\nPENTING terkait GAMBAR: Saya telah melampirkan tepat $n gambar."; $promptText.="\n1. Buat TEPAT $n soal yang menggunakan gambar-gambar tersebut sebagai referensi materi (SATU SOAL UNTUK SETIAP GAMBAR)."; $promptText.="\n2. Setiap gambar harus digunakan tepat satu kali dan nomor referensi_gambar harus sesuai urutan gambar 1..$n."; $promptText.="\n3. Soal bergambar harus sangat spesifik terhadap objek/situasi yang terlihat pada gambar."; $promptText.="\n4. Acak posisi soal bergambar di antara soal lainnya."; $promptText.="\n5. Soal tanpa gambar wajib memiliki referensi_gambar null."; } else $promptText.="\n\nTidak ada gambar referensi. Semua field referensi_gambar harus null.";
$promptText.="\n\nWAJIB menghasilkan tepat $jml_pg soal PG dan $jml_isian soal uraian. Nomor masing-masing bagian berurutan mulai dari 1.\nOutput HARUS JSON valid tanpa markdown dengan struktur:\n$strukturJson\nBahasa sesuai anak kelas $kelas SD/MI, mendidik, jelas, tidak ambigu, dan sesuai materi yang diberikan.";
$parts=[['text'=>$promptText]]; foreach($gambarParts as $part) $parts[]=$part;
$payload=['contents'=>[['parts'=>$parts]],'generationConfig'=>['responseMimeType'=>'application/json','temperature'=>0.7]];
$start=getRoundRobinStartIndex(count($validApiKeys)); $soalData=null; $lastError=''; $used=$start;
for($attempt=0;$attempt<count($validApiKeys);$attempt++){ $idx=($start+$attempt)%count($validApiKeys); $res=geminiRequest($validApiKeys[$idx],$payload);
    if($res['ok']){ $raw=$res['data']['candidates'][0]['content']['parts'][0]['text']; $raw=preg_replace('/^\s*\x60{3}(?:json)?\s*|\s*\x60{3}\s*$/i','',trim($raw)); $decoded=json_decode($raw,true);
        if(is_array($decoded)){ try{$soalData=validateSoalData($decoded,$jml_pg,$jml_isian,count($uploadedImagesData));$used=$idx;break;}catch(Throwable $e){$lastError=$e->getMessage();} } else $lastError='Format JSON dari AI tidak valid.';
    } else { $lastError=$res['error']??'API Gemini gagal.'; if(!$res['retryable']) break; }
}
if($soalData===null){ error_log('MadrasahAI Gemini failure: '.$lastError); jsonError('<div style="text-align:center;margin-top:50px;font-family:sans-serif"><h2>Generasi Soal Gagal</h2><p>AI belum dapat menghasilkan soal saat ini. Silakan coba lagi beberapa saat.</p><a href="index.php" style="padding:10px 20px;background:#1e3c72;color:white;text-decoration:none;border-radius:5px">Kembali</a></div>',502); }
saveNextRoundRobinIndex($used,count($validApiKeys));
?>
<!DOCTYPE html><html lang="id"><head><meta charset="UTF-8"><title>Cetak Soal <?=$mapel?></title>
<style>
body{font-family:'Times New Roman',serif;max-width:215mm;margin:0 auto;padding:20px}
@page{margin-top:10mm;margin-bottom:20mm;margin-left:20mm;margin-right:25mm}
.kop-table{width:100%;border-bottom:3px solid black;margin-bottom:20px;border-collapse:collapse}
.kop-table td{vertical-align:middle;padding-bottom:10px}
.kop-table h3,.kop-table h4,.kop-table h5{margin:2px 0}.kop-table h5{font-weight:normal}
.judul-ujian{text-align:center;font-weight:bold;margin-bottom:20px;text-transform:uppercase}
.identitas-ujian{width:100%;margin-bottom:20px;font-weight:bold;border-bottom:1px solid black;padding-bottom:10px}
.soal-section{margin-top:15px;width:100%;max-width:100%}.pilihan-ganda ol{list-style-type:lower-alpha}.page-break{page-break-after:always}
@media print{.no-print{display:none!important}body{width:100%;max-width:100%}}
.two-columns-list{column-count:2;column-gap:1.5cm;width:100%;max-width:100%;box-sizing:border-box;word-wrap:break-word;overflow-wrap:break-word}
.two-columns-list>li{break-inside:avoid;page-break-inside:avoid;-webkit-column-break-inside:avoid;margin-bottom:20px;padding-right:15px;white-space:normal}
.two-columns-list>li>ol{padding-inline-start:18px;margin-top:5px}
.soal-section>ol:not(.two-columns-list){width:100%;max-width:100%;box-sizing:border-box;word-wrap:break-word;overflow-wrap:break-word;padding-right:15px}
.soal-section>ol:not(.two-columns-list)>li{white-space:normal;margin-bottom:15px}
</style></head><body>
<div class="no-print" style="margin-bottom:20px;display:flex;gap:10px"><button onclick="window.print()" style="padding:10px;cursor:pointer;font-size:14px">🖨️ Cetak / Simpan PDF</button></div>
<div id="source-html">
<table class="kop-table"><tr><td width="120" align="center"><img src="logo.png" alt="Logo" width="120" onerror="this.style.display='none'"></td><td align="center" style="padding-left:4px">
<h4>MAJELIS PENDIDIKAN DASAR MENENGAH DAN PNF</h4><h4>MUHAMMADIYAH KECAMATAN RANDUAGUNG</h4><h4>MADRASAH IBTIDAIYAH MUHAMMADIYAH 01 LEDOKTEMPURO</h4>
<small>Jl. Kyai Pandan RT 02 RW 01 Desa Ledoktempuro Kecamatan Randuagung</small><br><small>Kabupaten Lumajang 67354.</small></td></tr></table>
<div class="judul-ujian"><?= $judulLengkap ?></div>
<table class="identitas-ujian"><tr><td width="150">MATA PELAJARAN</td><td width="10">:</td><td width="250"><?= strtoupper($mapel) ?></td><td width="100">NAMA</td><td width="10">:</td><td>.........................</td></tr>
<tr><td>KELAS</td><td>:</td><td><?= $kelas ?></td><td>NILAI</td><td>:</td><td>.........................</td></tr><tr><td>HARI/TGL</td><td>:</td><td>........................................</td><td></td><td></td><td></td></tr></table>
<div class="soal-section"><b>I. Berilah tanda silang (x) pada huruf a, b, c, atau d pada jawaban yang benar!</b><ol class="two-columns-list">
<?php foreach($soalData['soal_pg'] as $pg): ?><li style="margin-bottom:15px">
<?php if(!empty($pg['referensi_gambar'])&&isset($uploadedImagesData[$pg['referensi_gambar']])): ?><div style="margin-bottom:5px"><strong>Perhatikan Gambar <?= $pg['referensi_gambar'] ?> berikut ini !</strong></div><div style="margin:8px 0"><img src="<?= $uploadedImagesData[$pg['referensi_gambar']]['src'] ?>" alt="Gambar Referensi Soal PG" style="max-width:260px;max-height:180px;border-radius:8px;border:1px solid #ccc;object-fit:contain"></div><?php endif; ?>
<div style="margin-bottom:5px"><?= h((string)$pg['pertanyaan']) ?></div><ol type="a" style="margin-top:5px"><?php foreach(['a','b','c','d'] as $op): ?><li><?= h((string)$pg['pilihan'][$op]) ?></li><?php endforeach; ?></ol></li><?php endforeach; ?></ol></div>
<div class="soal-section"><b>II. Jawablah pertanyaan di bawah ini dengan benar!</b><ol>
<?php foreach($soalData['soal_uraian'] as $uraian): ?><li style="margin-bottom:15px"><?php if(!empty($uraian['referensi_gambar'])&&isset($uploadedImagesData[$uraian['referensi_gambar']])): ?><div style="margin-bottom:5px"><strong>Perhatikan Gambar <?= $uraian['referensi_gambar'] ?> berikut ini !</strong></div><div style="margin:8px 0"><img src="<?= $uploadedImagesData[$uraian['referensi_gambar']]['src'] ?>" alt="Gambar Referensi Soal Uraian" style="max-width:260px;max-height:180px;border-radius:8px;border:1px solid #ccc;object-fit:contain"></div><?php endif; ?><div style="margin-bottom:5px"><?= h((string)$uraian['pertanyaan']) ?></div></li><?php endforeach; ?>
</ol></div>
<div class="page-break"></div><div class="no-print" style="margin-top:50px;border:1px dashed red;padding:20px"><h3>Kunci Jawaban (Hanya untuk Guru)</h3><b>Pilihan Ganda:</b><br>
<?php foreach($soalData['soal_pg'] as $pg): ?><?= h((string)$pg['no']) ?>. <?= h(strtoupper((string)$pg['kunci'])) ?> | <?php endforeach; ?><br><br><b>Uraian:</b><br><ol><?php foreach($soalData['soal_uraian'] as $uraian): ?><li><?= h((string)$uraian['kunci']) ?></li><?php endforeach; ?></ol></div>
</div></body></html>