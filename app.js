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
const questionTypeToggles = Array.from(document.querySelectorAll(".question-type-toggle"));
function syncQuestionTypeInputs() {
  questionTypeToggles.forEach(toggle => {
    const input = form.querySelector(`[data-toggle="${toggle.name}"]`);
    if (input) input.disabled = !toggle.checked;
  });
}
questionTypeToggles.forEach(toggle => toggle.addEventListener("change", syncQuestionTypeInputs));
syncQuestionTypeInputs();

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
  const d = payload.data, images = d.images || {}, sections = Array.isArray(d.sections) ? d.sections : [];
  const title=esc(d.judulLengkap), mapel=esc(d.mapel), kelas=esc(d.kelas);
  const toRoman=n=>{const v=[[10,"X"],[9,"IX"],[5,"V"],[4,"IV"],[1,"I"]];let o="";for(const [x,r] of v)while(n>=x){o+=r;n-=x}return o};
  const imageHtml=(item,alt)=>{const ref=Number(item?.referensi_gambar||0);return ref&&images[ref]?`<div style="margin-bottom:5px;"><strong>Perhatikan Gambar ${ref} berikut ini!</strong></div><div style="margin:8px 0;"><img src="${images[ref]}" alt="${alt}" style="max-width:260px;max-height:180px;border-radius:8px;border:1px solid #ccc;object-fit:contain;"></div>`:""};
  const renderItems=(type,items)=>{
    if(type==="pg") return items.map(x=>`<li style="margin-bottom:15px;">${imageHtml(x,"Gambar Referensi Soal Pilihan Ganda")}<div style="margin-bottom:5px;">${esc(x.pertanyaan)}</div><ol type="a" style="margin-top:5px;"><li>${esc(x.pilihan?.a??"-")}</li><li>${esc(x.pilihan?.b??"-")}</li><li>${esc(x.pilihan?.c??"-")}</li><li>${esc(x.pilihan?.d??"-")}</li></ol></li>`).join("");
    if(type==="menjodohkan"){const x=items[0]||{};return `<li style="margin-bottom:15px;list-style:none;margin-left:-20px;">${imageHtml(x,"Gambar Referensi Soal Menjodohkan")}<div style="margin-bottom:8px;">${esc(x.instruksi||"Jodohkan setiap pernyataan pada Kolom A dengan jawaban yang tepat pada Kolom B.")}</div><table class="matching-table"><thead><tr><th>Kolom A</th><th>Kolom B</th></tr></thead><tbody><tr><td class="matching-col-a"><table class="matching-inner-table"><tbody>${(x.kolom_a||[]).map(a=>`<tr><td><b>${esc(a.no)}.</b> ${esc(a.teks)} <span class="matching-answer-dots">................</span></td></tr>`).join("")}</tbody></table></td><td class="matching-col-b"><table class="matching-inner-table"><tbody>${(x.kolom_b||[]).map(b=>`<tr><td><b>${esc(b.kode)}.</b> ${esc(b.teks)}</td></tr>`).join("")}</tbody></table></td></tr></tbody></table></li>`;}
    if(type==="isian") return items.map(x=>{let q=String(x.pertanyaan??"");q=q.replace(/<[^>]*>/g,"");const blank=/([_.-]{3,}|…{2,})/g;const hadBlank=blank.test(q);q=q.replace(blank,"............................");const safe=esc(q);return `<li style="margin-bottom:15px;">${imageHtml(x,"Gambar Referensi Soal Isian Singkat")}<div style="margin-bottom:5px;">${safe}${hadBlank?"":" ............................"}</div></li>`;}).join("");
    return items.map(x=>`<li style="margin-bottom:15px;">${imageHtml(x,"Gambar Referensi Soal")}<div style="margin-bottom:5px;">${esc(x.pertanyaan)}</div></li>`).join("");
  };
  const printStyles=`<style>
    .matching-table{width:calc(100% - 2px);max-width:calc(100% - 2px);table-layout:fixed;margin:8px 1px 12px 0;border-collapse:collapse;border:1px solid #000;box-sizing:border-box;empty-cells:show;}
    .matching-table th,.matching-table td{box-sizing:border-box;border:1px solid #000 !important;}
    .matching-table th{padding:6px;text-align:center;height:24px;}
    .matching-table th:first-child{width:55%;}
    .matching-table th:last-child{width:45%;}
    .matching-table>tbody>tr>td{padding:0;vertical-align:top;}
    .matching-inner-table{width:100%;table-layout:fixed;border-collapse:collapse;border-spacing:0;margin:0;padding:0;}
    .matching-inner-table td{padding:6px 7px;line-height:1.35;vertical-align:top;border:0 !important;border-bottom:1px solid #000 !important;word-break:break-word;box-sizing:border-box;}
    .matching-inner-table tr:last-child td{border-bottom:0 !important;}
    .matching-answer-dots{white-space:nowrap;letter-spacing:1px;margin-left:4px;}
    .isian-dots{white-space:nowrap;letter-spacing:1px;}
    @media print{
      .matching-table{width:calc(100% - 2px) !important;max-width:calc(100% - 2px) !important;border-collapse:collapse !important;border-spacing:0 !important;border:1px solid #000 !important;}
      .matching-table th,.matching-table>tbody>tr>td{border:1px solid #000 !important;}
      .matching-inner-table{width:100% !important;border-collapse:collapse !important;border-spacing:0 !important;}
      .matching-inner-table td{border:0 !important;border-bottom:1px solid #000 !important;}
      .matching-inner-table tr:last-child td{border-bottom:0 !important;}
    }
  </style>`;
  const instruction={pg:"Berilah tanda silang (x) pada huruf a, b, c, atau d pada jawaban yang benar!",menjodohkan:"Jodohkan setiap pernyataan pada Kolom A dengan jawaban yang tepat pada Kolom B!",isian:"Isilah titik-titik di bawah ini dengan jawaban yang tepat!",uraian:"Jawablah pertanyaan di bawah ini dengan benar!"};
  const label={pg:"Pilihan Ganda",menjodohkan:"Menjodohkan",isian:"Isian Singkat",uraian:"Uraian"};
  const sectionsHtml=sections.map((s,i)=>`<div class="soal-section"><b>${toRoman(i+1)}. ${instruction[s.type]||"Jawablah pertanyaan berikut dengan benar!"}</b><ol class="${s.type==="pg"?"two-columns-list":""}">${renderItems(s.type,s.items||[])}</ol></div>`).join("");
  const answers=sections.map((s,i)=>{
    const items=s.items||[];
    let body;
    if(s.type==="pg") body=items.map(x=>`${esc(x.no)}. ${esc(String(x.kunci||"").toUpperCase())}`).join(" | ");
    else if(s.type==="menjodohkan") body=(items[0]?.kunci||[]).map(p=>`${esc(p.no)}-${esc(p.kode)}`).join(", ");
    else body=`<ol>${items.map(x=>`<li>${esc(x.kunci)}</li>`).join("")}</ol>`;
    return `<div style="margin-bottom:15px;"><b>${toRoman(i+1)}. ${label[s.type]||s.type}</b><br>${body}</div>`;
  }).join("");
  const logoHtml=institution.logo?`<img src="${institution.logo}" alt="Logo MI Muhammadiyah" width="100" onerror="this.style.display='none'">`:`<div style="width:100px;height:90px;display:flex;align-items:center;justify-content:center;font-size:42px;">🏫</div>`;
  const addressHtml=institution.address2?`${esc(institution.address1)}<br><small>${esc(institution.address2)}</small>`:`${esc(institution.address1)}`;
  return `<!DOCTYPE html><html lang="id"><head><meta charset="UTF-8"><title>Cetak Soal ${mapel}</title><style>
body{font-family:'Times New Roman',serif;max-width:215mm;margin:0 auto;padding:20px}@page{margin-top:10mm;margin-bottom:20mm;margin-left:20mm;margin-right:25mm}.kop-table{width:100%;border-bottom:3px solid black;margin-bottom:20px;border-collapse:collapse}.kop-table td{vertical-align:middle;padding-bottom:10px}.kop-table h3,.kop-table h4,.kop-table h5{margin:2px 0}.kop-table h5{font-weight:normal}.judul-ujian{text-align:center;font-weight:bold;margin-bottom:20px;text-transform:uppercase}.identitas-ujian{width:100%;margin-bottom:20px;font-weight:bold;border-bottom:1px solid black;padding-bottom:10px}.soal-section{margin-top:15px;width:100%;max-width:100%}.page-break{page-break-after:always}@media print{.no-print{display:none!important}body{width:100%;max-width:100%}}.two-columns-list{column-count:2;column-gap:1.5cm;width:100%;max-width:100%;box-sizing:border-box;word-wrap:break-word;overflow-wrap:break-word}.two-columns-list>li{break-inside:avoid;page-break-inside:avoid;-webkit-column-break-inside:avoid;margin-bottom:20px;padding-right:15px;white-space:normal}.two-columns-list>li>ol{padding-inline-start:18px;margin-top:5px}.soal-section>ol:not(.two-columns-list){width:100%;max-width:100%;box-sizing:border-box;word-wrap:break-word;overflow-wrap:break-word;padding-right:15px}.soal-section>ol:not(.two-columns-list)>li{white-space:normal;margin-bottom:15px}
</style>${printStyles}</head><body><div class="no-print" style="margin-bottom:20px;"><button onclick="window.print()" style="padding:10px;cursor:pointer;font-size:14px;">🖨️ Cetak / Simpan PDF</button></div><div id="source-html"><table class="kop-table"><tr><td width="100" align="center">${logoHtml}</td><td align="center" style="padding-left:4px;"><h4>MAJELIS PENDIDIKAN DASAR MENENGAH DAN PNF</h4><h4>MUHAMMADIYAH KECAMATAN RANDUAGUNG</h4><h4>${esc(institution.name)}</h4>${addressHtml}</td></tr></table><div class="judul-ujian">${title}</div><table class="identitas-ujian"><tr><td width="150">MATA PELAJARAN</td><td width="10">:</td><td width="250">${mapel.toUpperCase()}</td><td width="100">NAMA</td><td width="10">:</td><td>.........................</td></tr><tr><td>KELAS</td><td>:</td><td>${kelas}</td><td>NILAI</td><td>:</td><td>.........................</td></tr><tr><td>HARI/TGL</td><td>:</td><td>........................................</td><td></td><td></td><td></td></tr></table>${sectionsHtml}<div class="page-break"></div><div class="no-print" style="margin-top:50px;border:1px dashed red;padding:20px;"><h3>Kunci Jawaban (Hanya untuk Guru)</h3>${answers}</div></div></body></html>`;
}
