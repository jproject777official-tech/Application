import { DurableObject } from "cloudflare:workers";

// Gemini 2.5 Flash is no longer available to new users. Use current models
// and keep a fallback because Gemini capacity can vary by model/time.
// For this free-tier question generator, prefer the lightweight model first.
// It is the direct migration target for Gemini 2.5 Flash and is generally
// better suited to large PDF + many-question requests than 3.8 Flash.
const MODEL_CANDIDATES = [
  { name: "gemini-3.5-flash-lite", thinkingLevel: null },
  { name: "gemini-3.6-flash", thinkingLevel: "LOW" },
  { name: "gemini-3.8-flash", thinkingLevel: "LOW" }
];

const GEMINI_ATTEMPT_TIMEOUT_MS = 45_000;
const GEMINI_TOTAL_BUDGET_MS = 90_000;

function geminiUrl(model) {
  return `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
}

function generationConfigFor(model) {
  const config = {
    responseMimeType: "application/json",
    maxOutputTokens: 12288
  };
  // Gemini 3.8 Flash uses reasoning by default. Low keeps this document
  // generation workload responsive while still allowing the model to reason.
  if (model === "gemini-3.8-flash") {
    config.thinkingConfig = { thinkingLevel: "LOW" };
  }
  return config;
}
const MAX_IMAGES = 10;
const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const MAX_TOTAL_BYTES = 10 * 1024 * 1024;
const MAX_PDF_BYTES = 8 * 1024 * 1024;
const ALLOWED_MIME = new Set(["image/jpeg","image/png","image/webp","image/gif"]);
const ALLOWED_ORIGINS = new Set(["https://jproject777official-tech.github.io", "https://soal.jproject.my.id"]);
const KEY_NAMES = Array.from({length: 10}, (_, i) => `GEMINI_API_KEY_${i + 1}`);
const KEY_COOLDOWN_MS = 30_000;
const MAX_CONCURRENT_GEMINI = 10;

function corsHeaders(origin) {
  const allowed = ALLOWED_ORIGINS.has(origin) ? origin : "https://jproject777official-tech.github.io";
  return {
    "Access-Control-Allow-Origin": allowed,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Vary": "Origin"
  };
}
function json(data, status, origin) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {"Content-Type":"application/json; charset=utf-8", ...corsHeaders(origin)}
  });
}
function cleanText(v, max) {
  return String(v ?? "").trim().slice(0, max);
}
function validateInput(form) {
  const jenis=String(form.get("jenis_ujian")||""), semester=String(form.get("semester")||""), mapel=cleanText(form.get("mapel"),150), kelas=cleanText(form.get("kelas"),50), topik=cleanText(form.get("topik"),2000);
  const active={pg:form.get("aktif_pg")==="on",menjodohkan:form.get("aktif_menjodohkan")==="on",isian:form.get("aktif_isian")==="on",uraian:form.get("aktif_uraian")==="on"};
  const counts={pg:Number(form.get("jumlah_pg")||0),menjodohkan:Number(form.get("jumlah_menjodohkan")||0),isian:Number(form.get("jumlah_isian")||0),uraian:Number(form.get("jumlah_uraian")||0)};
  const limits={pg:[1,50],menjodohkan:[1,20],isian:[1,20],uraian:[1,20]};
  if(!["STS","SAS","UH"].includes(jenis)) throw new Error("Jenis ujian tidak valid.");
  if(!["Ganjil","Genap"].includes(semester)) throw new Error("Semester tidak valid.");
  if(!mapel||!topik) throw new Error("Mata pelajaran dan topik wajib diisi.");
  if(!Object.values(active).some(Boolean)) throw new Error("Aktifkan minimal satu jenis soal.");
  for(const type of Object.keys(active)) if(active[type]) { const [min,max]=limits[type]; if(!Number.isInteger(counts[type])||counts[type]<min||counts[type]>max) throw new Error(`Jumlah soal ${type} harus ${min}–${max}.`); }
  return {jenis,semester,mapel,kelas,topik,active,counts};
}
async function readImages(form) {
  const files=form.getAll("gambar_referensi[]").filter(x=>x instanceof File&&x.size>0);
  if(files.length>MAX_IMAGES) throw new Error("Maksimal 10 gambar.");
  let total=0,images={},parts=[];
  for(let i=0;i<files.length;i++){const f=files[i];if(!ALLOWED_MIME.has(f.type)) throw new Error("Format gambar tidak valid.");if(f.size>MAX_IMAGE_BYTES) throw new Error("Ukuran tiap gambar maksimal 2 MB.");total+=f.size;if(total>MAX_TOTAL_BYTES) throw new Error("Total gambar maksimal 10 MB.");const bytes=new Uint8Array(await f.arrayBuffer());let bin="",chunk=0x8000;for(let p=0;p<bytes.length;p+=chunk) bin+=String.fromCharCode(...bytes.subarray(p,Math.min(p+chunk,bytes.length)));const base64=btoa(bin);images[i+1]=`data:${f.type};base64,${base64}`;parts.push({inlineData:{mimeType:f.type,data:base64}});}
  return {images,parts,totalBytes:total};
}
async function readPdf(form){
  const file=form.get("materi_pdf"); if(!(file instanceof File)||!file.size) return {part:null,size:0};
  if(file.type!=="application/pdf"&&!String(file.name||"").toLowerCase().endsWith(".pdf")) throw new Error("File materi harus berformat PDF.");
  if(file.size>MAX_PDF_BYTES) throw new Error("Ukuran PDF maksimal 8 MB.");
  const bytes=new Uint8Array(await file.arrayBuffer());let bin="",chunk=0x8000;for(let p=0;p<bytes.length;p+=chunk) bin+=String.fromCharCode(...bytes.subarray(p,Math.min(p+chunk,bytes.length)));
  return {part:{inlineData:{mimeType:"application/pdf",data:btoa(bin)}},size:file.size};
}
function validateResult(data,input,imageCount){
  const {active,counts}=input, keys={pg:"soal_pg",menjodohkan:"soal_menjodohkan",isian:"soal_isian",uraian:"soal_uraian"};
  for(const type of Object.keys(keys)){const key=keys[type];if(active[type]&&!Array.isArray(data?.[key])) throw new Error(`Format ${type} dari AI tidak valid.`);if(!active[type]&&Array.isArray(data?.[key])&&data[key].length) throw new Error(`AI mengembalikan tipe soal yang dinonaktifkan: ${type}.`);if(type!=="menjodohkan"&&active[type]&&data[key].length!==counts[type]) throw new Error(`Jumlah soal ${type} dari AI tidak sesuai permintaan.`);}
  const refs=[],pushRef=x=>{if(x.referensi_gambar!=null) refs.push(Number(x.referensi_gambar));};
  for(const x of data.soal_pg||[]){if(!x.pertanyaan||!x.pilihan||!["a","b","c","d"].every(k=>x.pilihan[k]!=null)||!["a","b","c","d"].includes(String(x.kunci).toLowerCase())) throw new Error("Struktur pilihan ganda tidak lengkap.");pushRef(x);}
  const matching=data.soal_menjodohkan||[];if(active.menjodohkan){if(matching.length!==1) throw new Error("Soal menjodohkan harus berupa satu paket/tabel.");const x=matching[0];if(!x.instruksi||!Array.isArray(x.kolom_a)||!Array.isArray(x.kolom_b)||!Array.isArray(x.kunci)||x.kolom_a.length!==counts.menjodohkan||x.kolom_b.length!==counts.menjodohkan||x.kunci.length!==counts.menjodohkan) throw new Error("Jumlah soal menjodohkan tidak sesuai permintaan.");const codes=new Set(x.kolom_b.map(v=>String(v.kode)));const nums=new Set(x.kolom_a.map(v=>String(v.no)));for(const p of x.kunci) if(p?.no==null||!nums.has(String(p.no))||!codes.has(String(p.kode))) throw new Error("Kunci soal menjodohkan tidak valid.");pushRef(x);}else if(matching.length) throw new Error("AI mengembalikan tipe soal menjodohkan yang dinonaktifkan.");
  for(const x of data.soal_isian||[]){if(!x.pertanyaan||x.kunci==null) throw new Error("Struktur soal isian singkat tidak lengkap.");pushRef(x);}
  for(const x of data.soal_uraian||[]){if(!x.pertanyaan||x.kunci==null) throw new Error("Struktur soal uraian tidak lengkap.");pushRef(x);}
  if(imageCount){refs.sort((a,b)=>a-b);const expected=Array.from({length:imageCount},(_,i)=>i+1);if(JSON.stringify(refs)!==JSON.stringify(expected)) throw new Error("Referensi gambar AI tidak sesuai.");}
  const sections=[];for(const [type,key,label] of [["pg","soal_pg","Pilihan Ganda"],["menjodohkan","soal_menjodohkan","Menjodohkan"],["isian","soal_isian","Isian Singkat"],["uraian","soal_uraian","Uraian"]]) if(active[type]) sections.push({type,label,items:data[key]});
  return {...data,sections};
}
function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function getGeminiKeys(env) {
  return KEY_NAMES.map((name, index) => ({name, index, value: env[name]}))
    .filter(x => typeof x.value === "string" && x.value.trim());
}

class GeminiRouter extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.ctx = ctx;
    this.env = env;
    this.initStats();
    this.queue = [];
    this.active = 0;
    this.nextKeyCursor = 0;
    this.keyCooldowns = new Map();
    this.activeKeys = new Set();
    this.wakeTimer = null;
  }

  initStats() {
    this.ctx.storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS gemini_key_stats (
        key_index INTEGER PRIMARY KEY,
        total_requests INTEGER NOT NULL DEFAULT 0,
        success INTEGER NOT NULL DEFAULT 0,
        failures INTEGER NOT NULL DEFAULT 0,
        rate_429 INTEGER NOT NULL DEFAULT 0,
        server_5xx INTEGER NOT NULL DEFAULT 0,
        network_errors INTEGER NOT NULL DEFAULT 0,
        last_status INTEGER,
        last_error TEXT,
        last_used_at INTEGER,
        last_duration_ms INTEGER,
        cooldown_count INTEGER NOT NULL DEFAULT 0,
        updated_at INTEGER NOT NULL
      )
    `);
  }

  recordKeyStat(keyIndex, result = {}) {
    const now = Date.now();
    const status = Number.isInteger(result.status) ? result.status : null;
    const success = result.success ? 1 : 0;
    const failure = result.success ? 0 : 1;
    const rate429 = status === 429 ? 1 : 0;
    const server5xx = status >= 500 && status <= 599 ? 1 : 0;
    const networkErrors = result.networkError ? 1 : 0;
    const cooldown = result.cooldown ? 1 : 0;
    const errorText = result.error ? String(result.error).slice(0, 300) : null;

    this.ctx.storage.sql.exec(
      `INSERT INTO gemini_key_stats
        (key_index,total_requests,success,failures,rate_429,server_5xx,network_errors,last_status,last_error,last_used_at,last_duration_ms,cooldown_count,updated_at)
       VALUES (?,1,?,?,?,?,?,?,?,?,?,?,?)
       ON CONFLICT(key_index) DO UPDATE SET
        total_requests=total_requests+1,
        success=success+excluded.success,
        failures=failures+excluded.failures,
        rate_429=rate_429+excluded.rate_429,
        server_5xx=server_5xx+excluded.server_5xx,
        network_errors=network_errors+excluded.network_errors,
        last_status=excluded.last_status,
        last_error=excluded.last_error,
        last_used_at=excluded.last_used_at,
        last_duration_ms=excluded.last_duration_ms,
        cooldown_count=cooldown_count+excluded.cooldown_count,
        updated_at=excluded.updated_at`,
      keyIndex, success, failure, rate429, server5xx, networkErrors,
      status, errorText, now, result.durationMs || null, cooldown, now
    );
  }

  getStats() {
    const rows = this.ctx.storage.sql.exec(
      "SELECT * FROM gemini_key_stats ORDER BY key_index ASC"
    ).toArray();
    const configured = new Set(getGeminiKeys(this.env).map(k => k.index));
    const now = Date.now();

    return KEY_NAMES.map((_, index) => {
      const row = rows.find(r => r.key_index === index) || null;
      const cooldownUntil = this.keyCooldowns.get(index) || 0;
      const total = row?.total_requests || 0;
      return {
        api: `API_${index + 1}`,
        configured: configured.has(index),
        total_requests: total,
        success: row?.success || 0,
        failures: row?.failures || 0,
        rate_429: row?.rate_429 || 0,
        server_5xx: row?.server_5xx || 0,
        network_errors: row?.network_errors || 0,
        success_rate: total ? Number(((row.success / total) * 100).toFixed(2)) : 0,
        last_status: row?.last_status ?? null,
        last_error: row?.last_error ?? null,
        last_used_at: row?.last_used_at ?? null,
        last_duration_ms: row?.last_duration_ms ?? null,
        cooldown_count: row?.cooldown_count || 0,
        cooldown_remaining_ms: Math.max(0, cooldownUntil - now),
        active: this.activeKeys.has(index)
      };
    });
  }

  async generate(payload) {
    return new Promise((resolve, reject) => {
      this.queue.push({payload, resolve, reject});
      this.pump();
    });
  }

  pump() {
    while (this.active < MAX_CONCURRENT_GEMINI && this.queue.length) {
      const keyIndex = this.pickReadyKey();
      if (keyIndex === null) break;

      const job = this.queue.shift();
      this.active++;
      this.activeKeys.add(keyIndex);
      this.runJob(job, keyIndex);
    }

    if (this.queue.length && this.active < MAX_CONCURRENT_GEMINI) {
      this.scheduleWake();
    }
  }

  scheduleWake() {
    if (this.wakeTimer) return;

    const now = Date.now();
    const waits = [...this.keyCooldowns.values()]
      .filter(t => t > now)
      .sort((a, b) => a - b);
    const delay = waits.length ? Math.max(250, waits[0] - now) : 250;

    this.wakeTimer = setTimeout(() => {
      this.wakeTimer = null;
      this.pump();
    }, delay);
  }

  pickReadyKey(excluded = new Set()) {
    const keys = getGeminiKeys(this.env);
    if (!keys.length) {
      throw new Error("Minimal satu GEMINI_API_KEY_1..GEMINI_API_KEY_10 harus diatur pada Worker Secret.");
    }

    const now = Date.now();

    for (let step = 0; step < KEY_NAMES.length; step++) {
      const index = (this.nextKeyCursor + step) % KEY_NAMES.length;
      const key = keys.find(k => k.index === index);

      if (
        key &&
        !excluded.has(index) &&
        !this.activeKeys.has(index) &&
        (!this.keyCooldowns.has(index) || this.keyCooldowns.get(index) <= now)
      ) {
        this.nextKeyCursor = (index + 1) % KEY_NAMES.length;
        return index;
      }
    }

    return null;
  }

  async runJob(job, initialKeyIndex) {
    const reservedKeys = new Set([initialKeyIndex]);

    try {
      const body = await this.callGemini(job.payload, initialKeyIndex, reservedKeys);
      job.resolve({ok:true, body});
    } catch (e) {
      job.resolve({
        ok:false,
        status:e?.status || 429,
        message:e?.message || "Semua Gemini API key sedang tidak tersedia."
      });
    } finally {
      for (const index of reservedKeys) this.activeKeys.delete(index);
      this.active--;
      this.pump();
    }
  }

  async callGemini(payload, initialKeyIndex, reservedKeys) {
    const keys = getGeminiKeys(this.env);
    const deadline = Date.now() + GEMINI_TOTAL_BUDGET_MS;
    let keyIndex = initialKeyIndex;
    const triedKeys = new Set();
    let lastError = null;

    while (triedKeys.size < keys.length) {
      const key = keys.find(k => k.index === keyIndex && !triedKeys.has(k.index));
      if (!key) break;
      triedKeys.add(key.index);

      let keyNeedsCooldown = false;

      // Try the preferred current model first, then the lightweight fallback
      // on the same API key. This avoids wasting all keys when a model itself
      // is temporarily unavailable or overloaded.
      for (const modelConfig of MODEL_CANDIDATES) {
        if (Date.now() >= deadline) break;
        const model = modelConfig.name;
        let modelFailedTransiently = false;

        for (let attempt = 0; attempt < 2; attempt++) {
          if (Date.now() >= deadline) break;
          const startedAt = Date.now();

          try {
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), GEMINI_ATTEMPT_TIMEOUT_MS);

            let response;
            try {
              response = await fetch(geminiUrl(model), {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                "x-goog-api-key": key.value
              },
              body: JSON.stringify({
                ...payload,
                generationConfig: generationConfigFor(model)
              }),
              signal: controller.signal
              });
            } finally {
              clearTimeout(timeoutId);
            }

            const body = await response.json().catch(() => null);
            const durationMs = Date.now() - startedAt;
            const message = body?.error?.message || `Gemini API HTTP ${response.status}.`;

            console.log(JSON.stringify({
              event: "gemini_api_result",
              key: `API_${key.index + 1}`,
              model,
              status: response.status,
              ok: response.ok,
              attempt: attempt + 1,
              duration_ms: durationMs
            }));

            if (response.ok) {
              this.recordKeyStat(key.index, {
                success: true,
                status: response.status,
                durationMs
              });
              return body;
            }

            lastError = new Error(message);
            lastError.status = response.status;

            // A 404 for a model means the model is unavailable to this project.
            // Move immediately to the next supported model.
            const modelUnavailable =
              response.status === 404 ||
              (response.status === 400 && /model|not.?found|not available/i.test(message));

            if (modelUnavailable) {
              this.recordKeyStat(key.index, {
                success: false,
                status: response.status,
                error: message,
                durationMs
              });
              break;
            }

            // Authentication/access failures are key-specific. Move to the
            // next key instead of repeatedly hitting the same bad credential.
            if (response.status === 401 || response.status === 403) {
              this.recordKeyStat(key.index, {
                success: false,
                status: response.status,
                error: message,
                durationMs
              });
              keyNeedsCooldown = true;
              break;
            }

            // 429 is quota/rate limiting. Cool this key and move on.
            if (response.status === 429) {
              this.recordKeyStat(key.index, {
                success: false,
                status: response.status,
                error: message,
                durationMs,
                cooldown: true
              });
              this.keyCooldowns.set(key.index, Date.now() + KEY_COOLDOWN_MS);
              keyNeedsCooldown = true;
              break;
            }

            // 5xx can be temporary provider capacity problems. Retry once,
            // then let the next model/key take over.
            if ([500, 502, 503, 504].includes(response.status)) {
              modelFailedTransiently = true;
              this.recordKeyStat(key.index, {
                success: false,
                status: response.status,
                error: message,
                durationMs,
                cooldown: attempt === 1
              });

              if (attempt === 0) {
                const retryAfter = Number(response.headers.get("Retry-After"));
                const delay = Number.isFinite(retryAfter) && retryAfter > 0
                  ? retryAfter * 1000
                  : 1000;
                await sleep(delay);
                continue;
              }
              break;
            }

            // Other 4xx errors normally indicate a request/payload problem.
            // Do not hide the actual error by rotating keys.
            this.recordKeyStat(key.index, {
              success: false,
              status: response.status,
              error: message,
              durationMs
            });
            const err = new Error(message);
            err.status = response.status;
            throw err;
          } catch (err) {
            if (err?.status) {
              if (![400,401,403,404,429,500,502,503,504].includes(err.status)) {
                throw err;
              }
              if ([400,401,403].includes(err.status) && ![401,403].includes(err.status)) {
                throw err;
              }
              lastError = err;
              if (err.status === 401 || err.status === 403 || err.status === 429) {
                keyNeedsCooldown = true;
              }
              break;
            }

            // Network failure: retry once, then move to another model/key.
            lastError = err;
            this.recordKeyStat(key.index, {
              success: false,
              status: null,
              networkError: true,
              error: err?.message || "Gemini network error",
              durationMs: Date.now() - startedAt,
              cooldown: attempt === 1
            });

            if (attempt === 0) {
              await sleep(1000);
              continue;
            }

            modelFailedTransiently = true;
            break;
          }
        }

        if (keyNeedsCooldown) break;
        if (modelFailedTransiently) continue;
      }

      if (keyNeedsCooldown) {
        this.keyCooldowns.set(key.index, Date.now() + KEY_COOLDOWN_MS);
      }

      if (Date.now() >= deadline) break;

      const next = this.pickReadyKey(reservedKeys);
      if (next === null) {
        await sleep(250);
        continue;
      }

      reservedKeys.add(next);
      keyIndex = next;
    }

    const err = lastError || new Error("Semua Gemini API key dan model cadangan sedang tidak tersedia.");
    err.status = err.status || 503;
    throw err;
  }
}


function extractJsonObject(raw) {
  const text = String(raw || "").trim()
    .replace(/^\s*```(?:json)?\s*/i, "")
    .replace(/\s*```\s*$/i, "")
    .trim();

  const start = text.indexOf("{");
  if (start < 0) throw new Error("Gemini tidak mengembalikan objek JSON.");

  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') { inString = true; continue; }
    if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) return text.slice(start, i + 1);
    }
  }
  throw new Error("Respons JSON dari Gemini tidak lengkap.");
}

function parseGeminiJson(raw) {
  const cleaned = String(raw || "").trim();
  const candidates = [cleaned];
  try {
    const extracted = extractJsonObject(cleaned);
    if (extracted && extracted !== cleaned) candidates.push(extracted);
  } catch (_) {}

  let lastError = null;
  for (const candidate of candidates) {
    try { return JSON.parse(candidate); }
    catch (e) { lastError = e; }
  }

  const err = new Error("Format respons AI tidak valid. Sistem akan mencoba membuat ulang soal.");
  err.code = "INVALID_GEMINI_JSON";
  err.cause = lastError;
  throw err;
}


export {GeminiRouter};

export default {
  async fetch(request, env) {
    const origin=request.headers.get("Origin")||"";
    if(request.method==="OPTIONS") return new Response(null,{status:204,headers:corsHeaders(origin)});
    if(request.method!=="POST") return json({ok:false,message:"Method tidak diizinkan."},405,origin);
    try{
      const form=await request.formData(),input=validateInput(form),{images,parts:imageParts,totalBytes:imageBytes}=await readImages(form),pdf=await readPdf(form);
      if(pdf.size+imageBytes>MAX_TOTAL_BYTES) throw new Error("Total ukuran PDF dan gambar maksimal 10 MB.");
      const namaUjian={STS:"SUMATIF TENGAH SEMESTER",SAS:"SUMATIF AKHIR SEMESTER",UH:"ULANGAN HARIAN"};
      const requested=[["pg","Pilihan Ganda"],["menjodohkan","Menjodohkan"],["isian","Isian Singkat"],["uraian","Uraian"]].filter(x=>input.active[x[0]]);
      const countText=requested.map(([t,l])=>`${input.counts[t]} soal ${l}`).join(", ");
      let prompt=`Bertindaklah sebagai Guru Madrasah profesional. Buatkan soal ujian ${input.jenis} untuk mata pelajaran ${input.mapel} Kelas ${input.kelas} SD/MI. Materinya tentang: ${input.topik}.
Jenis soal yang AKTIF HANYA: ${requested.map(x=>x[1]).join(", ")}.
Jumlah wajib: ${countText}.
Urutan bagian wajib: Pilihan Ganda, Menjodohkan, Isian Singkat, Uraian; hanya bagian aktif yang boleh muncul.
Output HARUS JSON valid tanpa markdown dengan struktur:
{"soal_pg":[{"no":1,"pertanyaan":"...","referensi_gambar":null,"pilihan":{"a":"...","b":"...","c":"...","d":"..."},"kunci":"a"}],"soal_menjodohkan":[{"no":1,"instruksi":"Jodohkan pernyataan dengan jawaban yang tepat.","referensi_gambar":null,"kolom_a":[{"no":1,"teks":"..."}],"kolom_b":[{"kode":"A","teks":"..."}],"kunci":[{"no":1,"kode":"A"}]}],"soal_isian":[{"no":1,"pertanyaan":"...","referensi_gambar":null,"kunci":"..."}],"soal_uraian":[{"no":1,"pertanyaan":"...","referensi_gambar":null,"kunci":"..."}]}
Untuk tipe yang tidak aktif, array HARUS kosong. Nomor tiap bagian dimulai dari 1.
FORMAT MENJODOHKAN: tipe menjodohkan harus dibuat sebagai SATU paket/tabel untuk seluruh jumlah yang diminta. Jika diminta 5 soal menjodohkan, array soal_menjodohkan WAJIB berisi tepat 1 elemen paket yang memiliki tepat 5 pernyataan pada kolom_a dan tepat 5 pilihan pada kolom_b, TANPA pilihan pengecoh tambahan, serta kunci berisi tepat satu pasangan untuk setiap pernyataan. Jumlah kolom_a, kolom_b, dan kunci HARUS sama persis dengan jumlah yang diminta. JANGAN membuat 5 tabel/paket terpisah. Jumlah soal menjodohkan dihitung dari jumlah pernyataan pada kolom_a, bukan jumlah elemen array soal_menjodohkan. Bahasa harus sesuai anak kelas ${input.kelas} SD/MI, mendidik, jelas, tidak ambigu, dan sesuai materi.\nPastikan JSON benar-benar valid: semua teks berada dalam string JSON yang diapit tanda kutip ganda, tanda kutip ganda yang merupakan bagian dari teks harus di-escape, newline di dalam teks harus di-escape, dan jangan pernah menambahkan markdown atau komentar di luar objek JSON.`;
      if(pdf.part) prompt+=`

PDF TERLAMPIR ADALAH SATU-SATUNYA SUMBER FAKTA. Jangan gunakan pengetahuan umum atau informasi dari luar PDF. Setiap pertanyaan, pilihan jawaban benar, dan kunci WAJIB dapat ditemukan atau ditarik langsung dari isi PDF. Jika informasi tidak didukung PDF, jangan jadikan soal. Periksa setiap butir terhadap PDF sebelum mengembalikan JSON.`;
      else prompt+="\nTidak ada PDF sumber. Gunakan pengetahuan yang sesuai dengan materi dan tingkat kelas.";
      if(imageParts.length) prompt+=`\nSaya melampirkan tepat ${imageParts.length} gambar. Setiap gambar WAJIB digunakan tepat satu kali sebagai referensi satu butir soal. Isi referensi_gambar dengan nomor 1..${imageParts.length}; soal lain harus null; pertanyaan harus spesifik terhadap isi gambar.`;
      else prompt+="\nTidak ada gambar referensi. Semua referensi_gambar harus null.";
      const parts=[{text:prompt}];if(pdf.part) parts.push(pdf.part);parts.push(...imageParts);
      let lastGenerationError = null;
      let result = null;

      for(let generationAttempt=1; generationAttempt<=2; generationAttempt++){
        const attemptParts = [...parts];

        if(generationAttempt===2){
          attemptParts[0] = {
            text: prompt + "\n\nPERBAIKAN WAJIB:\nRespons sebelumnya tidak dapat diproses. Buat ulang SELURUH respons.\n- Keluarkan JSON murni saja, tanpa markdown atau backticks.\n- Escape semua tanda kutip ganda yang merupakan bagian dari teks sebagai \\\".\n- Jangan gunakan newline mentah di dalam nilai string JSON.\n- Pastikan semua kurung { } dan [ ] berpasangan.\n- Jangan menambahkan komentar atau teks sebelum/sesudah objek JSON.\n- Pastikan jumlah dan struktur setiap tipe soal persis sesuai instruksi awal."
          };
        }

        try{
          const routed=await env.GEMINI_ROUTER.getByName("gemini-global").generate({contents:[{parts:attemptParts}]});
          if(!routed || !routed.ok){
            const err=new Error((routed && routed.message)||"Semua Gemini API key sedang tidak tersedia.");
            err.status=(routed && routed.status)||429;
            throw err;
          }

          const raw=routed.body && routed.body.candidates && routed.body.candidates[0] &&
            routed.body.candidates[0].content && routed.body.candidates[0].content.parts &&
            routed.body.candidates[0].content.parts[0] && routed.body.candidates[0].content.parts[0].text;
          if(!raw) throw new Error("Gemini tidak mengembalikan hasil soal.");

          const parsed=parseGeminiJson(raw);
          result=validateResult(parsed,input,imageParts.length);
          break;
        }catch(e){
          lastGenerationError=e;
          console.error("GEMINI_GENERATION_ATTEMPT",generationAttempt,e && e.message || e);
          if(e && (e.status===429 || e.status===503 || e.status===504)) throw e;
        }
      }

      if(!result) throw lastGenerationError || new Error("Format respons AI tidak valid.");

      return json({ok:true,data:{...result,images,mapel:input.mapel,kelas:input.kelas,judulLengkap:`SOAL ${namaUjian[input.jenis]} ${input.semester.toUpperCase()}`}},200,origin);
    }catch(e){
      console.error("MIMUSA",e?.message||e);
      const status = [429,503,504].includes(e?.status) ? e.status : 400;
      const message = status===429
        ? "Batas penggunaan Gemini sedang tercapai. Silakan tunggu sebentar lalu coba lagi."
        : status===503
          ? "Gemini sedang sibuk memproses materi. Coba kurangi jumlah soal atau gunakan PDF yang lebih ringkas."
          : status===504
            ? "Waktu pemrosesan materi terlalu lama. Coba kurangi jumlah soal atau gunakan PDF yang lebih ringkas."
            : (e?.message||"Generasi soal gagal.");
      return json({ok:false,message},status,origin);
    }
  }
};