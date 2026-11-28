const MODEL = "gemini-2.5-flash";
const GEMINI_URL = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`;
const MAX_IMAGES = 10;
const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const MAX_TOTAL_BYTES = 10 * 1024 * 1024;
const ALLOWED_MIME = new Set(["image/jpeg","image/png","image/webp","image/gif"]);
const ALLOWED_ORIGIN = "https://jproject777official-tech.github.io";
const KEY_NAMES = Array.from({length: 10}, (_, i) => `GEMINI_API_KEY_${i + 1}`);
const KEY_COOLDOWN_MS = 30_000;
const MAX_CONCURRENT_GEMINI = 10;

function corsHeaders(origin) {
  const allowed = origin === ALLOWED_ORIGIN ? origin : ALLOWED_ORIGIN;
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
  const jenis = String(form.get("jenis_ujian") || "");
  const semester = String(form.get("semester") || "");
  const mapel = cleanText(form.get("mapel"), 150);
  const kelas = cleanText(form.get("kelas"), 50);
  const topik = cleanText(form.get("topik"), 2000);
  const pg = Number(form.get("jumlah_pg") || 10);
  const uraian = Number(form.get("jumlah_isian") || 5);
  if (!["STS","SAS","UH"].includes(jenis)) throw new Error("Jenis ujian tidak valid.");
  if (!["Ganjil","Genap"].includes(semester)) throw new Error("Semester tidak valid.");
  if (!mapel || !topik) throw new Error("Mata pelajaran dan topik wajib diisi.");
  if (!Number.isInteger(pg) || pg < 1 || pg > 50) throw new Error("Jumlah PG harus 1–50.");
  if (!Number.isInteger(uraian) || uraian < 1 || uraian > 20) throw new Error("Jumlah uraian harus 1–20.");
  return {jenis, semester, mapel, kelas, topik, pg, uraian};
}
async function readImages(form) {
  const files = form.getAll("gambar_referensi[]").filter(x => x instanceof File && x.size > 0);
  if (files.length > MAX_IMAGES) throw new Error("Maksimal 10 gambar.");
  let total = 0; const images = {}; const parts = [];
  for (let i=0;i<files.length;i++) {
    const f = files[i];
    if (!ALLOWED_MIME.has(f.type)) throw new Error("Format gambar tidak valid.");
    if (f.size > MAX_IMAGE_BYTES) throw new Error("Ukuran tiap gambar maksimal 2 MB.");
    total += f.size; if (total > MAX_TOTAL_BYTES) throw new Error("Total gambar maksimal 10 MB.");
    const bytes = new Uint8Array(await f.arrayBuffer());
    let binary = ""; const chunk = 0x8000;
    for (let p=0;p<bytes.length;p+=chunk) binary += String.fromCharCode(...bytes.subarray(p, Math.min(p+chunk, bytes.length)));
    const base64 = btoa(binary);
    images[i+1] = `data:${f.type};base64,${base64}`;
    parts.push({inlineData:{mimeType:f.type,data:base64}});
  }
  return {images, parts};
}
function validateResult(data, pgCount, uraianCount, imageCount) {
  if (!Array.isArray(data?.soal_pg) || !Array.isArray(data?.soal_uraian)) throw new Error("Format soal dari AI tidak valid.");
  if (data.soal_pg.length !== pgCount || data.soal_uraian.length !== uraianCount) throw new Error("Jumlah soal dari AI tidak sesuai permintaan.");
  const refs = [];
  for (const x of data.soal_pg) {
    if (!x.pertanyaan || !x.pilihan || !["a","b","c","d"].every(k => x.pilihan[k] != null) || !["a","b","c","d"].includes(String(x.kunci).toLowerCase())) throw new Error("Struktur pilihan ganda tidak lengkap.");
    if (x.referensi_gambar != null) refs.push(Number(x.referensi_gambar));
  }
  for (const x of data.soal_uraian) {
    if (!x.pertanyaan || x.kunci == null) throw new Error("Struktur soal uraian tidak lengkap.");
    if (x.referensi_gambar != null) refs.push(Number(x.referensi_gambar));
  }
  if (imageCount) {
    refs.sort((a,b)=>a-b);
    const expected = Array.from({length:imageCount},(_,i)=>i+1);
    if (JSON.stringify(refs) !== JSON.stringify(expected)) throw new Error("Referensi gambar AI tidak sesuai.");
  }
  return data;
}
function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function getGeminiKeys(env) {
  return KEY_NAMES.map((name, index) => ({name, index, value: env[name]}))
    .filter(x => typeof x.value === "string" && x.value.trim());
}

class GeminiRouter {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.queue = [];
    this.active = 0;
    this.nextKeyCursor = 0;
    this.keyCooldowns = new Map();
    this.activeKeys = new Set();
    this.wakeTimer = null;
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
    let keyIndex = initialKeyIndex;
    const tried = new Set();
    let lastError = null;

    while (tried.size < keys.length) {
      const key = keys.find(k => k.index === keyIndex && !tried.has(k.index));
      if (!key) break;

      tried.add(key.index);

      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const response = await fetch(GEMINI_URL, {
            method:"POST",
            headers:{
              "Content-Type":"application/json",
              "x-goog-api-key":key.value
            },
            body:JSON.stringify(payload)
          });

          const body = await response.json().catch(() => null);

          if (response.ok) return body;

          const transient = [429,500,502,503,504].includes(response.status);

          if (!transient) {
            const msg = body?.error?.message || "Gemini API gagal.";
            const err = new Error(msg);
            err.status = response.status;
            throw err;
          }

          lastError = new Error(
            body?.error?.message || `Gemini API HTTP ${response.status}.`
          );
          lastError.status = response.status;

          if (response.status === 429 || attempt === 2) {
            this.keyCooldowns.set(key.index, Date.now() + KEY_COOLDOWN_MS);
            break;
          }

          const retryAfter = Number(response.headers.get("Retry-After"));
          const delay = Number.isFinite(retryAfter) && retryAfter > 0
            ? retryAfter * 1000
            : 1200 * Math.pow(2, attempt);

          await sleep(delay);
        } catch (err) {
          if (err?.status && ![429,500,502,503,504].includes(err.status)) {
            throw err;
          }

          lastError = err;
          this.keyCooldowns.set(key.index, Date.now() + KEY_COOLDOWN_MS);
          break;
        }
      }

      const next = this.pickReadyKey(reservedKeys);

      if (next === null) {
        await sleep(250);
        continue;
      }

      reservedKeys.add(next);
      keyIndex = next;
    }

    const err = lastError || new Error("Semua Gemini API key sedang tidak tersedia.");
    err.status = err.status || 429;
    throw err;
  }
}


export {GeminiRouter};

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    if (request.method === "OPTIONS") return new Response(null,{status:204,headers:corsHeaders(origin)});
    if (request.method !== "POST") return json({ok:false,message:"Method tidak diizinkan."},405,origin);
    try {
      const form = await request.formData();
      const input = validateInput(form);
      const {images,parts:imageParts} = await readImages(form);
      const namaUjian = {STS:"SUMATIF TENGAH SEMESTER",SAS:"SUMATIF AKHIR SEMESTER",UH:"ULANGAN HARIAN"};
      let prompt = `Bertindaklah sebagai Guru Madrasah profesional. Buatkan soal ujian ${input.jenis} untuk mata pelajaran ${input.mapel} Kelas ${input.kelas} SD/MI. Materinya tentang: ${input.topik}.
WAJIB menghasilkan tepat ${input.pg} soal pilihan ganda dan ${input.uraian} soal uraian. Nomor masing-masing bagian berurutan mulai dari 1.
Output HARUS JSON valid tanpa markdown dengan struktur:
{"soal_pg":[{"no":1,"pertanyaan":"...","referensi_gambar":null,"pilihan":{"a":"...","b":"...","c":"...","d":"..."},"kunci":"a"}],"soal_uraian":[{"no":1,"pertanyaan":"...","referensi_gambar":null,"kunci":"..."}]}
Bahasa sesuai anak kelas ${input.kelas} SD/MI, mendidik, jelas, tidak ambigu, dan sesuai materi yang diberikan.`;
      if (imageParts.length) {
        prompt += `\n\nSaya melampirkan tepat ${imageParts.length} gambar. Setiap gambar WAJIB digunakan tepat satu kali sebagai referensi satu butir soal. Isi referensi_gambar dengan nomor 1..${imageParts.length}; soal lain harus null; acak posisi soal bergambar; pertanyaan harus spesifik terhadap isi gambar.`;
      } else prompt += "\n\nTidak ada gambar referensi. Semua referensi_gambar harus null.";
      const payload = {contents:[{parts:[{text:prompt},...imageParts]}],generationConfig:{responseMimeType:"application/json",temperature:0.7}};
      const router = env.GEMINI_ROUTER.getByName("gemini-global");
      const routed = await router.generate(payload);
      if (!routed?.ok) {
        const err = new Error(routed?.message || "Semua Gemini API key sedang tidak tersedia.");
        err.status = routed?.status || 429;
        throw err;
      }
      const api = routed.body;
      const raw = api?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!raw) throw new Error("Gemini tidak mengembalikan hasil soal.");
      const parsed = JSON.parse(raw.replace(/^\s*```json\s*/i,"").replace(/\s*```\s*$/,""));
      const result = validateResult(parsed,input.pg,input.uraian,imageParts.length);
      return json({ok:true,data:{...result,images,mapel:input.mapel,kelas:input.kelas,judulLengkap:`SOAL ${namaUjian[input.jenis]} ${input.semester.toUpperCase()}`}},200,origin);
    } catch (e) {
      console.error("MIMUSA", e?.message || e);
      const status = e?.status === 429 ? 429 : 400;
      return json({ok:false,message: status===429 ? "Batas penggunaan Gemini sedang tercapai. Silakan tunggu sebentar lalu coba lagi." : (e?.message || "Generasi soal gagal.")},status,origin);
    }
  }
};