/* Set URL Worker setelah backend Cloudflare Worker dibuat. */
const API_URL = window.MIMUSA_API_URL || "https://mimusa-api.jproject777official.workers.dev/";

const INSTITUTIONS = {
  mimusa: {
    name: "MADRASAH IBTIDAIYAH MUHAMMADIYAH 01 LEDOKTEMPURO",
    shortName: "MADRASAH IBTIDAIYAH MUHAMMADIYAH 01 LEDOKTEMPURO",
    address1: "Jl. Kyai Pandan RT 02 RW 01 Desa Ledoktempuro Kecamatan Randuagung",
    address2: "Kabupaten Lumajang 67354.",
    logo: "logo.png"
  },
  buwek: {
    name: "MADRASAH IBTIDAIYAH MUHAMMADIYAH BUWEK",
    shortName: "MADRASAH IBTIDAIYAH MUHAMMADIYAH BUWEK",
    address1: "Jl. Masjid Dusun Stasiun Desa Buwek Kecamatan Randuagung",
    address2: "Kabupaten Lumajang 67354.",
    logo: "Logo%20mim%20buwek.png"
  }
};

const institutionScreen = document.getElementById("institutionScreen");
const appShell = document.getElementById("appShell");
const selectedInstitutionName = document.getElementById("selectedInstitutionName");
const footerInstitution = document.getElementById("footerInstitution");
const changeInstitutionBtn = document.getElementById("changeInstitutionBtn");
const form = document.getElementById("generatorForm");
const busy = document.getElementById("busy");
const errorBox = document.getElementById("errorBox");
const submitBtn = document.getElementById("submitBtn");

let selectedInstitution = "";
try {
  selectedInstitution = localStorage.getItem("mimusa_selected_institution") || "";
} catch (_) {
  selectedInstitution = "";
}

function saveInstitution(key) {
  try { localStorage.setItem("mimusa_selected_institution", key); } catch (_) {}
}

function clearInstitution() {
  try { localStorage.removeItem("mimusa_selected_institution"); } catch (_) {}
}

function selectInstitution(key) {
  if (!INSTITUTIONS[key]) return;
  selectedInstitution = key;
  saveInstitution(key);
  const institution = INSTITUTIONS[key];
  selectedInstitutionName.textContent = institution.name;
  footerInstitution.textContent = institution.name;
  institutionScreen.style.display = "none";
  appShell.style.display = "block";
  window.scrollTo({top: 0, behavior: "smooth"});
}

function showInstitutionScreen() {
  appShell.style.display = "none";
  institutionScreen.style.display = "flex";
  window.scrollTo({top: 0, behavior: "smooth"});
}

document.querySelectorAll("[data-institution]").forEach((button) => {
  button.addEventListener("click", function(event) {
    event.preventDefault();
    selectInstitution(this.getAttribute("data-institution"));
  });
});

changeInstitutionBtn.addEventListener("click", () => {
  clearInstitution();
  selectedInstitution = "";
  showInstitutionScreen();
});

if (selectedInstitution && INSTITUTIONS[selectedInstitution]) {
  selectInstitution(selectedInstitution);
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  errorBox.style.display = "none";
  busy.style.display = "block";
  submitBtn.disabled = true;

  try {
    if (!selectedInstitution || !INSTITUTIONS[selectedInstitution]) {
      throw new Error("Silakan pilih lembaga terlebih dahulu.");
    }
    if (API_URL.includes("GANTI-DENGAN-URL-WORKER")) {
      throw new Error("URL backend belum dikonfigurasi. Isi API_URL di app.js setelah Worker dibuat.");
    }

    const formData = new FormData(form);
    formData.append("lembaga", selectedInstitution);

    const response = await fetch(API_URL, { method: "POST", body: formData });
    const payload = await response.json().catch(() => null);

    if (!response.ok || !payload || !payload.ok) {
      throw new Error(payload?.message || "Gagal mendapatkan soal dari server.");
    }

    const printWindow = window.open("", "_blank");
    if (!printWindow) throw new Error("Popup diblokir browser. Izinkan popup untuk aplikasi ini.");
    printWindow.document.open();
    printWindow.document.write(renderPrintPage(payload, INSTITUTIONS[selectedInstitution]));
    printWindow.document.close();
  } catch (error) {
    errorBox.textContent = error?.message || "Terjadi kesalahan.";
    errorBox.style.display = "block";
  } finally {
    busy.style.display = "none";
    submitBtn.disabled = false;
  }
});

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => ({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"
  }[c]));
}

function renderPrintPage(payload, institution) {
  const d = payload.data;
  const images = d.images || {};
  const pg = d.soal_pg || [];
  const uraian = d.soal_uraian || [];
  const title = esc(d.judulLengkap);
  const mapel = esc(d.mapel);
  const kelas = esc(d.kelas);

  const pgHtml = pg.map(item => {
    const ref = Number(item.referensi_gambar || 0);
    const image = ref && images[ref] ? `<div style="margin-bottom:5px;"><strong>Perhatikan Gambar ${ref} berikut ini !</strong></div>
      <div style="margin:8px 0;"><img src="${images[ref]}" alt="Gambar Referensi Soal PG" style="max-width:260px;max-height:180px;border-radius:8px;border:1px solid #ccc;object-fit:contain;"></div>` : "";
    return `<li style="margin-bottom:15px;">${image}<div style="margin-bottom:5px;">${esc(item.pertanyaan)}</div><ol type="a" style="margin-top:5px;"><li>${esc(item.pilihan?.a ?? "-")}</li><li>${esc(item.pilihan?.b ?? "-")}</li><li>${esc(item.pilihan?.c ?? "-")}</li><li>${esc(item.pilihan?.d ?? "-")}</li></ol></li>`;
  }).join("");

  const uraianHtml = uraian.map(item => {
    const ref = Number(item.referensi_gambar || 0);
    const image = ref && images[ref] ? `<div style="margin-bottom:5px;"><strong>Perhatikan Gambar ${ref} berikut ini !</strong></div>
      <div style="margin:8px 0;"><img src="${images[ref]}" alt="Gambar Referensi Soal Uraian" style="max-width:260px;max-height:180px;border-radius:8px;border:1px solid #ccc;object-fit:contain;"></div>` : "";
    return `<li style="margin-bottom:15px;">${image}<div style="margin-bottom:5px;">${esc(item.pertanyaan)}</div></li>`;
  }).join("");

  const pgKeys = pg.map(item => `${esc(item.no)}. ${esc(String(item.kunci || "").toUpperCase())} |`).join(" ");
  const answerHtml = uraian.map(item => `<li>${esc(item.kunci)}</li>`).join("");
  const logoHtml = institution.logo
    ? `<img src="${institution.logo}" alt="Logo MI Muhammadiyah" width="120" onerror="this.style.display='none'">`
    : `<div style="width:120px;height:100px;display:flex;align-items:center;justify-content:center;font-size:48px;">🏫</div>`;
  const addressHtml = institution.address2
    ? `${esc(institution.address1)}<br><small>${esc(institution.address2)}</small>`
    : `${esc(institution.address1)}`;

  return `<!DOCTYPE html><html lang="id"><head><meta charset="UTF-8"><title>Cetak Soal ${mapel}</title>
<style>
body{font-family:'Times New Roman',serif;max-width:215mm;margin:0 auto;padding:20px}
@page{margin-top:10mm;margin-bottom:20mm;margin-left:20mm;margin-right:25mm}
.kop-table{width:100%;border-bottom:3px solid black;margin-bottom:20px;border-collapse:collapse}
.kop-table td{vertical-align:middle;padding-bottom:10px}.kop-table h3,.kop-table h4,.kop-table h5{margin:2px 0}.kop-table h5{font-weight:normal}
.judul-ujian{text-align:center;font-weight:bold;margin-bottom:20px;text-transform:uppercase}.identitas-ujian{width:100%;margin-bottom:20px;font-weight:bold;border-bottom:1px solid black;padding-bottom:10px}
.soal-section{margin-top:15px;width:100%;max-width:100%}.page-break{page-break-after:always}
@media print{.no-print{display:none!important}body{width:100%;max-width:100%}}
.two-columns-list{column-count:2;column-gap:1.5cm;width:100%;max-width:100%;box-sizing:border-box;word-wrap:break-word;overflow-wrap:break-word}
.two-columns-list>li{break-inside:avoid;page-break-inside:avoid;-webkit-column-break-inside:avoid;margin-bottom:20px;padding-right:15px;white-space:normal}
.two-columns-list>li>ol{padding-inline-start:18px;margin-top:5px}
.soal-section>ol:not(.two-columns-list){width:100%;max-width:100%;box-sizing:border-box;word-wrap:break-word;overflow-wrap:break-word;padding-right:15px}
.soal-section>ol:not(.two-columns-list)>li{white-space:normal;margin-bottom:15px}
</style></head><body>
<div class="no-print" style="margin-bottom:20px;display:flex;gap:10px;"><button onclick="window.print()" style="padding:10px;cursor:pointer;font-size:14px;">🖨️ Cetak / Simpan PDF</button></div>
<div id="source-html">
<table class="kop-table"><tr><td width="120" align="center">${logoHtml}</td>
<td align="center" style="padding-left:4px;"><h4>MAJELIS PENDIDIKAN DASAR MENENGAH DAN PNF</h4><h4>MUHAMMADIYAH KECAMATAN RANDUAGUNG</h4><h4>${esc(institution.name)}</h4>${addressHtml}</td></tr></table>
<div class="judul-ujian">${title}</div>
<table class="identitas-ujian"><tr><td width="150">MATA PELAJARAN</td><td width="10">:</td><td width="250">${mapel.toUpperCase()}</td><td width="100">NAMA</td><td width="10">:</td><td>.........................</td></tr>
<tr><td>KELAS</td><td>:</td><td>${kelas}</td><td>NILAI</td><td>:</td><td>.........................</td></tr>
<tr><td>HARI/TGL</td><td>:</td><td>........................................</td><td></td><td></td><td></td></tr></table>
<div class="soal-section"><b>I. Berilah tanda silang (x) pada huruf a, b, c, atau d pada jawaban yang benar!</b><ol class="two-columns-list">${pgHtml}</ol></div>
<div class="soal-section"><b>II. Jawablah pertanyaan di bawah ini dengan benar!</b><ol>${uraianHtml}</ol></div>
<div class="page-break"></div><div class="no-print" style="margin-top:50px;border:1px dashed red;padding:20px;"><h3>Kunci Jawaban (Hanya untuk Guru)</h3><b>Pilihan Ganda:</b><br>${pgKeys}<br><br><b>Uraian:</b><br><ol>${answerHtml}</ol></div>
</div></body></html>`;
}