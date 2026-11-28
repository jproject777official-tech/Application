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
    logo: null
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

    window.__LAST_PAYLOAD__ = payload;
    window.__LAST_INSTITUTION__ = INSTITUTIONS[selectedInstitution];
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
    ? `<img src="${institution.logo}" alt="Logo" width="120" onerror="this.style.display='none'">`
    : `<div style="width:120px;height:100px;display:flex;align-items:center;justify-content:center;font-size:48px;">🏫</div>`;
  const addressHtml = institution.address2
    ? `${esc(institution.address1)}<br><small>${esc(institution.address2)}</small>`
    : `${esc(institution.address1)}`;

  return `<!DOCTYPE html><html lang="id"><head><meta charset="UTF-8"><title>Cetak Soal ${mapel}</title>
<style>
body{font-family:'Times New Roman',serif;margin:0;padding:0;background:#fff;color:#000}
@page{size:210mm 330mm;margin-top:10mm;margin-bottom:20mm;margin-left:20mm;margin-right:25mm}
#source-html{width:auto;max-width:none;box-sizing:border-box}
.kop-table,.identitas-ujian,.soal-section{box-sizing:border-box}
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
<div class="no-print" style="margin-bottom:20px;display:flex;gap:10px;flex-wrap:wrap;"><button onclick="window.print()" style="padding:10px 14px;cursor:pointer;font-size:14px;">🖨️ Cetak / Simpan PDF F4</button><button id="downloadWordBtn" onclick="downloadWordF4()" style="padding:10px 14px;cursor:pointer;font-size:14px;background:#185abd;color:#fff;border:0;border-radius:4px;">📄 Download Word F4</button></div>
<script src="https://unpkg.com/docx@9/dist/index.iife.js"><\/script>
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

</div>
<script>
async function downloadWordF4(){
  const btn=document.getElementById("downloadWordBtn");
  if(!window.docx){alert("Library Word belum siap. Periksa koneksi internet lalu coba lagi.");return;}
  const source=window.opener;
  const payload=source&&source.__LAST_PAYLOAD__;
  const inst=source&&source.__LAST_INSTITUTION__;
  if(!payload||!payload.data||!inst){alert("Data soal tidak tersedia. Silakan generate ulang soal.");return;}
  btn.disabled=true;btn.textContent="⏳ Menyiapkan Word...";
  try{
    const d=payload.data,pg=d.soal_pg||[],uraian=d.soal_uraian||[],images=d.images||{};
    const mmToTwip=mm=>Math.round(mm*56.6929133858);
    const mmToPx=mm=>Math.round(mm*3.779527559);
    const textRun=(text,opt={})=>new docx.TextRun({text:String(text??""),font:"Times New Roman",size:opt.size||20,bold:!!opt.bold});
    const para=(runs,opt={})=>new docx.Paragraph({alignment:opt.alignment,spacing:{before:opt.before||0,after:opt.after||0,line:opt.line||240},keepNext:!!opt.keepNext,pageBreakBefore:!!opt.pageBreakBefore,children:Array.isArray(runs)?runs:[textRun(runs,opt)]});
    const imageRun=(uri,w=45,h=32)=>{const b64=uri.split(",")[1]||"",bin=atob(b64),bytes=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)bytes[i]=bin.charCodeAt(i);return new docx.ImageRun({data:bytes,transformation:{width:mmToPx(w),height:mmToPx(h)}});};
    const cell=(content,width)=>new docx.TableCell({width:{size:width,type:docx.WidthType.DXA},children:Array.isArray(content)?content:[content],verticalAlign:docx.VerticalAlign.CENTER,margins:{top:60,bottom:60,left:80,right:80}});
    const borders={top:{style:docx.BorderStyle.SINGLE,size:1,color:"000000"},bottom:{style:docx.BorderStyle.SINGLE,size:1,color:"000000"},left:{style:docx.BorderStyle.SINGLE,size:1,color:"000000"},right:{style:docx.BorderStyle.SINGLE,size:1,color:"000000"},insideHorizontal:{style:docx.BorderStyle.SINGLE,size:1,color:"000000"},insideVertical:{style:docx.BorderStyle.SINGLE,size:1,color:"000000"}};
    const page={size:{width:mmToTwip(210),height:mmToTwip(330)},margin:{top:mmToTwip(10),right:mmToTwip(25),bottom:mmToTwip(20),left:mmToTwip(20)}};

    const children=[];
    const logo=inst.logo
      ? new docx.Paragraph({alignment:docx.AlignmentType.CENTER,children:[imageRun(inst.logo,31,26)]})
      : para("🏫",{size:40,alignment:docx.AlignmentType.CENTER});
    const kop=new docx.Table({
      width:{size:mmToTwip(165),type:docx.WidthType.DXA},
      columnWidths:[1700,8206],
      rows:[new docx.TableRow({children:[
        cell(logo,1700),
        cell([
          para("MAJELIS PENDIDIKAN DASAR MENENGAH DAN PNF",{size:18,bold:true,alignment:docx.AlignmentType.CENTER}),
          para("MUHAMMADIYAH KECAMATAN RANDUAGUNG",{size:18,bold:true,alignment:docx.AlignmentType.CENTER}),
          para(inst.name,{size:18,bold:true,alignment:docx.AlignmentType.CENTER}),
          para(inst.address1,{size:16,alignment:docx.AlignmentType.CENTER}),
          para(inst.address2||"",{size:16,alignment:docx.AlignmentType.CENTER})
        ],8206)
      ]})],
      borders:{top:{style:docx.BorderStyle.NONE,size:0,color:"FFFFFF"},bottom:{style:docx.BorderStyle.SINGLE,size:18,color:"000000"},left:{style:docx.BorderStyle.NONE,size:0,color:"FFFFFF"},right:{style:docx.BorderStyle.NONE,size:0,color:"FFFFFF"},insideHorizontal:{style:docx.BorderStyle.NONE,size:0,color:"FFFFFF"},insideVertical:{style:docx.BorderStyle.NONE,size:0,color:"FFFFFF"}}
    });
    children.push(kop,para(d.judulLengkap||"",{size:22,bold:true,alignment:docx.AlignmentType.CENTER,before:140,after:140}));

    const identRows=[
      ["MATA PELAJARAN",String(d.mapel||"").toUpperCase(),"NAMA","........................."],
      ["KELAS",String(d.kelas||""),"NILAI","........................."],
      ["HARI/TGL","........................................","",""]
    ];
    children.push(new docx.Table({
      width:{size:mmToTwip(165),type:docx.WidthType.DXA},columnWidths:[1500,3600,900,3906],
      rows:identRows.map(r=>new docx.TableRow({children:[cell(para(r[0],{size:16,bold:true}),1500),cell(para(r[1],{size:16,bold:true}),3600),cell(para(r[2],{size:16,bold:true}),900),cell(para(r[3],{size:16,bold:true}),3906)]})),
      borders
    }));
    children.push(para("",{after:40}));
    children.push(para("I. Berilah tanda silang (x) pada huruf a, b, c, atau d pada jawaban yang benar!",{size:16,bold:true,after:80,keepNext:true}));

    const pgChildren=[];
    for(const item of pg){
      const ref=Number(item.referensi_gambar||0);
      if(ref&&images[ref]){
        pgChildren.push(para("Perhatikan Gambar "+ref+" berikut ini !",{size:16,bold:true,after:30,keepNext:true}));
        pgChildren.push(new docx.Paragraph({alignment:docx.AlignmentType.CENTER,spacing:{after:40},children:[imageRun(images[ref],45,32)]}));
      }
      pgChildren.push(para([textRun(String(item.no)+". ",{size:16,bold:true}),textRun(item.pertanyaan,{size:16})],{after:30,keepNext:true}));
      for(const k of ["a","b","c","d"]) pgChildren.push(para([textRun(k+". ",{size:16}),textRun(item.pilihan?.[k]??"-",{size:16})],{left:360,after:0}));
      pgChildren.push(para("",{after:70}));
    }

    const tail=[para("II. Jawablah pertanyaan di bawah ini dengan benar!",{size:16,bold:true,after:80,keepNext:true})];
    for(const item of uraian){
      const ref=Number(item.referensi_gambar||0);
      if(ref&&images[ref]){
        tail.push(para("Perhatikan Gambar "+ref+" berikut ini !",{size:16,bold:true,after:30,keepNext:true}));
        tail.push(new docx.Paragraph({alignment:docx.AlignmentType.CENTER,spacing:{after:40},children:[imageRun(images[ref],45,32)]}));
      }
      tail.push(para([textRun(String(item.no)+". ",{size:16,bold:true}),textRun(item.pertanyaan,{size:16})],{after:100}));
    }
    tail.push(para("KUNCI JAWABAN",{size:20,bold:true,pageBreakBefore:true,after:80}));
    tail.push(para("Pilihan Ganda",{size:16,bold:true,after:30}));
    tail.push(para(pg.map(x=>String(x.no)+". "+String(x.kunci||"").toUpperCase()).join("   |   "),{size:16,after:80}));
    tail.push(para("Uraian",{size:16,bold:true,after:30}));
    for(const item of uraian) tail.push(para(String(item.no)+". "+String(item.kunci??""),{size:16,after:50}));

    const doc=new docx.Document({
      creator:"Madrasah AI",
      title:"Soal "+String(d.mapel||""),
      styles:{default:{document:{run:{font:"Times New Roman",size:16},paragraph:{spacing:{line:240}}}}},
      sections:[
        {properties:{page,column:{count:2,space:mmToTwip(15)},...page},children:[...children,...pgChildren]},
        {properties:{page},children:tail}
      ]
    });
    const blob=await docx.Packer.toBlob(doc);
    const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download="Soal_"+String(d.mapel||"").replace(/[^a-z0-9_-]+/gi,"_")+"_F4.docx";document.body.appendChild(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(a.href),3000);
  }catch(err){console.error(err);alert("Gagal membuat Word: "+(err?.message||err));}
  finally{btn.disabled=false;btn.textContent="📄 Download Word F4";}
}
</script>
</body></html>`;
}