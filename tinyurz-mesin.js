/* Mesin Tinyurz 2.0: mesin mandiri untuk bahasa Tinyurz (.tyz). Tanpa dependensi, tidak memakai PleXity. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Tinyurz = factory();
})(typeof self !== "undefined" ? self : this, function () {
"use strict";
const VERSI = "2.0";
const MODUL_TYZ = ["acak", "waktu", "tanggal", "matematika", "json"];
const MODUL_LAIN = ["algoritma", "aljabar", "analisis", "bagan", "bilangan", "bit", "csv", "deret", "dom", "ejaan", "ekstrak", "fisika", "geometri", "graf", "grafik", "hash", "jam", "jelajah", "kalender", "kasir", "kata", "kesehatan", "kode", "koleksi", "kompleks", "kura", "logika", "masak", "matriks", "musik", "naskah", "palsu", "pecahan", "peladen", "peluang", "penanggalan", "pengaturan", "permainan", "peta", "pola", "rapi", "rapor", "regex", "rumus", "sandi", "satuan", "simulasi", "sistem", "situs", "soket", "statistik", "struktur", "susunan", "tampil", "tyz", "uang", "url", "uuid", "validasi", "vektor", "warna", "web"];
const FUNGSI_LANJUT = ["bantuan", "bandingkan", "buka", "himpunan", "salin", "salin_dalam", "tunggu_semua", "ukur", "ulangi", "urutkan_dengan", "ada_yang", "bagi_sisa", "huruf_dari_kode", "kode_huruf", "tidur"];
const EVT = { klik: "click", dobel_klik: "dblclick", ketik: "input", ubah: "change", kirim: "submit", tekan: "keydown", lepas: "keyup", masuk: "mouseenter", keluar: "mouseleave", fokus: "focus", kabur: "blur" };
const KATA_INTI = ["tulis", "cetak", "jika", "lain", "ataujika", "selama", "ulang", "sampai", "langkah", "untuk", "dalam", "putus", "lanjut", "fungsi", "kembali", "coba", "tangkap", "lempar", "lewati", "dan", "atau", "tidak", "bukan", "adalah", "benar", "salah", "kosong"];
const DILARANG = { kelas: "kelas (pemrograman berorientasi objek)", turunan: "pewarisan kelas", hasilkan: "generator", serentak: "fungsi serentak", tunggu: "'tunggu'", dengan: "blok 'dengan'", tetap: "konstanta 'tetap'", uji: "blok 'uji'", pastikan: "'pastikan'", akhirnya: "blok 'akhirnya'", sukses: "blok 'sukses'", hapuskan: "'hapuskan'", umum: "'umum'", luar: "'luar'", dari: "impor 'dari ... ambil'", ambil_: "", pilih: "'pilih'", kasus: "'kasus'", bawaan: "'bawaan'", akhir: "penutup 'akhir'" };

class TyzError extends Error { constructor(pesan, baris) { super(pesan); this.baris = baris || 0; this.tyz = true; } }
class Lempar { constructor(nilai, baris) { this.nilai = nilai; this.baris = baris; } }
class SinyalPutus {} class SinyalLanjut {}
class SinyalKembali { constructor(n) { this.nilai = n; } }
class SinyalKeluar { constructor(k) { this.kode = k; } }
const err = (pesan, baris) => new TyzError(pesan, baris);

/* ---------- format nilai ---------- */
function fmtAngka(n) {
  if (Number.isNaN(n)) return "bukan_angka";
  if (!Number.isFinite(n)) return n > 0 ? "tak_hingga" : "-tak_hingga";
  if (Number.isInteger(n)) return Math.abs(n) < 1e21 ? String(n) : BigInt(n).toString();
  return String(Number(n.toFixed(10)));
}
function teks(v) {
  if (v === null || v === undefined) return "kosong";
  if (v === true) return "benar";
  if (v === false) return "salah";
  if (typeof v === "number") return fmtAngka(v);
  if (typeof v === "string") return v;
  if (Array.isArray(v)) return "[" + v.map(teks).join(", ") + "]";
  if (v instanceof Map) { const p = []; for (const [k, x] of v) p.push(teks(k) + ": " + teks(x)); return "{" + p.join(", ") + "}"; }
  if (v instanceof Fn) return "<fungsi " + v.nama + ">";
  if (typeof v === "function") return "<fungsi bawaan>";
  if (v && v.modul) return "<modul " + v.modul + ">";
  return String(v);
}
function tipe(v) {
  if (v === null || v === undefined) return "kosong";
  if (typeof v === "boolean") return "logika";
  if (typeof v === "number") return "angka";
  if (typeof v === "string") return "teks";
  if (Array.isArray(v)) return "daftar";
  if (v instanceof Map) return "kamus";
  if (v instanceof Fn || typeof v === "function") return "fungsi";
  return "modul";
}
function benar(v) {
  if (v === null || v === undefined || v === false || v === 0 || v === "") return false;
  if (Array.isArray(v)) return v.length > 0;
  if (v instanceof Map) return v.size > 0;
  return true;
}
function sama(a, b) {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) { if (a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (!sama(a[i], b[i])) return false; return true; }
  if (a instanceof Map && b instanceof Map) { if (a.size !== b.size) return false; for (const [k, v] of a) { if (!b.has(k) || !sama(v, b.get(k))) return false; } return true; }
  return false;
}
function keJs(v) {
  if (v instanceof Map) { const o = {}; for (const [k, x] of v) o[teks(k)] = keJs(x); return o; }
  if (Array.isArray(v)) return v.map(keJs);
  if (v instanceof Fn || typeof v === "function") return null;
  return v === undefined ? null : v;
}
function dariJs(v) {
  if (Array.isArray(v)) return v.map(dariJs);
  if (v && typeof v === "object") { const m = new Map(); for (const k of Object.keys(v)) m.set(k, dariJs(v[k])); return m; }
  return v === undefined ? null : v;
}

/* ---------- pemindai ---------- */
function pindai(src, baris0) {
  src = String(src).replace(/\r\n?/g, "\n");
  const t = [], ind = [0], n = src.length; let i = 0, baris = baris0 || 1, dalam = 0, awal = true;
  const idAwal = /[A-Za-z_\u00C0-\uFFFF]/, idIsi = /[\w\u00C0-\uFFFF]/;
  const dorong = (tp, v, extra) => { const o = { t: tp, v, baris }; if (extra) Object.assign(o, extra); t.push(o); return o; };
  function bacaTeks(q, mentah, tiga) {
    const mulai = baris, bagian = []; let buf = "";
    const tutup = tiga ? q + q + q : q;
    for (;;) {
      if (i >= n) throw err("teks belum ditutup dengan " + tutup + ".", mulai);
      if (src.startsWith(tutup, i)) { i += tutup.length; break; }
      const c = src[i];
      if (c === "\n") { if (!tiga) throw err("teks belum ditutup pada baris yang sama.", mulai); buf += c; i++; baris++; continue; }
      if (!mentah && c === "\\") {
        const d = src[i + 1]; i += 2;
        if (d === "n") buf += "\n"; else if (d === "t") buf += "\t"; else if (d === "r") buf += "\r"; else if (d === "\n") { baris++; } else buf += d === undefined ? "\\" : d;
        continue;
      }
      if (!mentah && c === "{") {
        let dd = 1, j = i + 1, qq = null;
        while (j < n && dd > 0) {
          const x = src[j];
          if (qq) { if (x === "\\") j++; else if (x === qq) qq = null; }
          else if (x === "\"" || x === "'") qq = x;
          else if (x === "{") dd++;
          else if (x === "}") dd--;
          else if (x === "\n" && !tiga) break;
          j++;
        }
        if (dd !== 0) throw err("'{' di dalam teks belum ditutup dengan '}'. Tulis \\{ untuk kurung biasa.", baris);
        if (buf) { bagian.push(buf); buf = ""; }
        bagian.push({ ekspr: src.slice(i + 1, j - 1), baris });
        i = j; continue;
      }
      buf += c; i++;
    }
    if (buf || !bagian.length) bagian.push(buf);
    return bagian;
  }
  while (i < n) {
    if (awal && dalam === 0) {
      let j = i, w = 0;
      while (j < n && (src[j] === " " || src[j] === "\t")) { w += src[j] === "\t" ? 4 : 1; j++; }
      if (j >= n) break;
      if (src[j] === "\n") { i = j + 1; baris++; continue; }
      if (src[j] === "\r") { i = j + 1; continue; }
      if (src[j] === "#") { while (j < n && src[j] !== "\n") j++; i = j + 1; baris++; continue; }
      if (w > ind[ind.length - 1]) { ind.push(w); dorong("indent"); }
      else { while (w < ind[ind.length - 1]) { ind.pop(); dorong("dedent"); } if (w !== ind[ind.length - 1]) throw err("indentasi tidak sejajar dengan blok sebelumnya.", baris); }
      i = j; awal = false;
    }
    const c = src[i];
    if (c === "\n") { i++; if (dalam === 0) { dorong("nl"); awal = true; } baris++; continue; }
    if (c === " " || c === "\t") { i++; continue; }
    if (c === "#") { while (i < n && src[i] !== "\n") i++; continue; }
    if (c === "\"" || c === "'") {
      const tiga = src.startsWith(c + c + c, i); i += tiga ? 3 : 1;
      const b0 = baris, p = bacaTeks(c, false, tiga); const o = dorong("str", p); o.baris = b0; continue;
    }
    if (/[0-9]/.test(c) || (c === "." && /[0-9]/.test(src[i + 1] || ""))) {
      let j = i; while (j < n && /[0-9]/.test(src[j])) j++;
      if (src[j] === "." && /[0-9]/.test(src[j + 1] || "")) { j++; while (j < n && /[0-9]/.test(src[j])) j++; }
      if ((src[j] === "e" || src[j] === "E") && /[0-9+\-]/.test(src[j + 1] || "") && /[0-9]/.test(src[j + 1] === "+" || src[j + 1] === "-" ? src[j + 2] || "" : src[j + 1])) { j += 2; while (j < n && /[0-9]/.test(src[j])) j++; }
      dorong("num", parseFloat(src.slice(i, j))); i = j; continue;
    }
    if (idAwal.test(c)) {
      let j = i + 1; while (j < n && idIsi.test(src[j])) j++;
      const kata = src.slice(i, j);
      if ((kata === "r" || kata === "R") && (src[j] === "\"" || src[j] === "'")) {
        const q = src[j], tiga = src.startsWith(q + q + q, j); i = j + (tiga ? 3 : 1); const b0 = baris; const p = bacaTeks(q, true, tiga); const o = dorong("str", p); o.baris = b0; continue;
      }
      dorong("id", kata); i = j; continue;
    }
    if (c === "@") {
      let j = i + 1; const kelas = src[j] === "."; if (kelas) j++;
      const m = /^[A-Za-z_][\w-]*/.exec(src.slice(j, j + 80));
      if (!m) throw err("selektor '@' harus diikuti nama elemen, misalnya @tombol atau @.kartu.", baris);
      dorong("sel", (kelas ? "." : "#") + m[0]); i = j + m[0].length; continue;
    }
    const tiga3 = src.substr(i, 3), dua = src.substr(i, 2);
    if (tiga3 === "**=" || tiga3 === "//=") { dorong("op", tiga3); i += 3; continue; }
    if (["==", "!=", "<=", ">=", "**", "//", "+=", "-=", "*=", "/=", "%="].includes(dua)) { dorong("op", dua); i += 2; continue; }
    if ("+-*/%<>=()[]{},:.".includes(c)) { if ("([{".includes(c)) dalam++; else if (")]}".includes(c)) dalam = Math.max(0, dalam - 1); dorong("op", c); i++; continue; }
    throw err("karakter '" + c + "' tidak dikenal.", baris);
  }
  if (t.length && t[t.length - 1].t !== "nl") dorong("nl");
  while (ind.length > 1) { ind.pop(); dorong("dedent"); }
  dorong("eof");
  return t;
}

/* ---------- pengurai ---------- */
const PERINTAH_SC = ["isi", "atur", "html", "tambah", "tampil", "sembunyi", "fokus", "gulir", "beri_kelas", "cabut_kelas", "ganti_kelas", "buang", "kosongkan", "nonaktifkan", "aktifkan", "isi_daftar"];
const BUTUH_ARG = { isi: 1, atur: 1, html: 1, tambah: 1, beri_kelas: 1, cabut_kelas: 1, ganti_kelas: 1, isi_daftar: 1 };
const VERB = ["ambil", "kirim", "ubah", "tambal", "hapus"];

class Pengurai {
  constructor(tok, jenis) { this.t = tok; this.p = 0; this.jenis = jenis; this.dalamLayani = false; }
  get s() { return this.t[this.p]; }
  lihat(k) { return this.t[this.p + (k || 0)] || this.t[this.t.length - 1]; }
  maju() { return this.t[this.p++]; }
  op(v) { const s = this.s; return s.t === "op" && s.v === v; }
  id(v) { const s = this.s; return s.t === "id" && (v === undefined || s.v === v); }
  harapOp(v, pesan) { if (!this.op(v)) throw err(pesan || "diharapkan '" + v + "' tetapi ditemukan " + this.ket(), this.s.baris); return this.maju(); }
  ket() { const s = this.s; return s.t === "nl" ? "akhir baris" : s.t === "eof" ? "akhir program" : s.t === "indent" ? "indentasi tak terduga" : s.t === "dedent" ? "akhir blok" : "'" + (s.t === "str" ? "teks" : s.v) + "'"; }
  program() { const b = []; while (this.s.t !== "eof") { if (this.s.t === "nl") { this.maju(); continue; } b.push(this.pernyataan()); } return b; }
  akhirBaris() { if (this.s.t === "nl") { this.maju(); return; } if (this.s.t === "eof" || this.s.t === "dedent") return; throw err("setelah perintah ini tidak boleh ada " + this.ket() + ".", this.s.baris); }
  blok() {
    if (this.op(":")) this.maju();
    if (this.s.t !== "nl") throw err("blok harus dimulai di baris berikutnya dan dijorokkan.", this.s.baris);
    this.maju();
    if (this.s.t !== "indent") throw err("blok kosong: jorokkan isi blok, atau tulis 'lewati'.", this.s.baris);
    this.maju(); const b = [];
    while (this.s.t !== "dedent" && this.s.t !== "eof") { if (this.s.t === "nl") { this.maju(); continue; } b.push(this.pernyataan()); }
    if (this.s.t === "dedent") this.maju();
    return b;
  }
  pernyataan() {
    const s = this.s, baris = s.baris;
    if (s.t === "indent") throw err("indentasi tak terduga.", baris);
    if (s.t === "id") {
      const k = s.v, nx = this.lihat(1);
      const awalanPanggil = nx.t === "op" && (nx.v === "=" || nx.v === "(" || nx.v === "." || nx.v === "," || nx.v === "[" || /^(?:[-+*\/%]=|\*\*=|\/\/=)$/.test(nx.v));
      if (Object.prototype.hasOwnProperty.call(DILARANG, k) && !awalanPanggil) throw err("Tinyurz tidak punya " + DILARANG[k] + ". Tinyurz sengaja dibuat mungil; untuk fitur itu pakai PleXity (.pxy).", baris);
      if ((k === "tulis" || k === "cetak") && !(nx.t === "op" && (nx.v === "=" || nx.v === "." || nx.v === ","))) { this.maju(); const a = []; if (this.s.t !== "nl" && this.s.t !== "eof") { a.push(this.ekspr()); while (this.op(",")) { this.maju(); a.push(this.ekspr()); } } this.akhirBaris(); return { k: "cetak", a, baris }; }
      if (k === "jika") return this.jika();
      if (k === "selama") { this.maju(); const c = this.ekspr(); const b = this.blok(); return { k: "selama", c, b, baris }; }
      if (k === "untuk") {
        this.maju(); const v = []; v.push(this.nama());
        while (this.op(",")) { this.maju(); v.push(this.nama()); }
        if (!this.id("dalam")) throw err("setelah 'untuk " + v.join(", ") + "' harus ada 'dalam'.", baris);
        this.maju(); const it = this.ekspr(); const b = this.blok(); return { k: "untuk", v, it, b, baris };
      }
      if (k === "ulang") {
        this.maju();
        if (this.s.t === "id" && this.lihat(1).t === "op" && this.lihat(1).v === "=") {
          const v = this.maju().v; this.maju(); const a = this.ekspr();
          if (!this.id("sampai")) throw err("'ulang " + v + " = awal' harus dilanjutkan dengan 'sampai akhir'.", baris);
          this.maju(); const z = this.ekspr(); let lk = null; if (this.id("langkah")) { this.maju(); lk = this.ekspr(); }
          const b = this.blok(); return { k: "ulangi", v, a, z, lk, b, baris };
        }
        const n = this.ekspr(); if (this.id("kali")) this.maju(); const b = this.blok(); return { k: "ulangn", n, b, baris };
      }
      if (k === "fungsi" && this.lihat(1).t === "id") return this.fungsi();
      if (k === "kembali") { this.maju(); let e = null; if (this.s.t !== "nl" && this.s.t !== "eof" && this.s.t !== "dedent") e = this.ekspr(); this.akhirBaris(); return { k: "kembali", e, baris }; }
      if (k === "putus" || k === "lanjut" || k === "lewati") { this.maju(); this.akhirBaris(); return { k: k, baris }; }
      if (k === "coba") {
        this.maju(); const b = this.blok(); if (!this.id("tangkap")) throw err("'coba' harus diikuti 'tangkap'.", this.s.baris);
        this.maju(); let nm = null; if (this.s.t === "id") nm = this.maju().v; const tb = this.blok(); return { k: "coba", b, nm, tb, baris };
      }
      if (k === "lempar") { this.maju(); const e = this.ekspr(); this.akhirBaris(); return { k: "lempar", e, baris }; }
      if (this.jenis === "mandiri") {
        if (k === "layani" && nx.t === "num") return this.layani();
        if (this.dalamLayani && VERB.includes(k) && nx.t === "str") { this.maju(); const path = this.ekspr(); const b = this.blok(); return { k: "rute", verb: k, path, b, baris }; }
        if ((k === "simpan_ke" || k === "tambah_ke") && !awalanPanggil) { this.maju(); const f = this.ekspr(); const e = this.ekspr(); this.akhirBaris(); return { k: k, f, e, baris }; }
        if (k === "pakai" && nx.t === "str") { this.maju(); const f = this.ekspr(); const nm = []; if (this.s.t === "id") { nm.push(this.maju().v); while (this.op(",")) { this.maju(); nm.push(this.nama()); } } this.akhirBaris(); return { k: "pakai", f, nm, baris }; }
        if (k === "pakai") throw err("Tinyurz: 'pakai' berbentuk: pakai \"alat.tyz\" atau pakai \"alat.tyz\" nama1, nama2.", baris);
        if (k === "jeda" && nx.t === "num") { this.maju(); const e = this.ekspr(); if (!this.id("detik") && !this.id("milidetik")) throw err("Tinyurz: 'jeda' berbentuk: jeda 1.5 detik atau jeda 200 milidetik.", baris); const u = this.maju().v; this.akhirBaris(); return { k: "jeda", e, u, baris }; }
        if (k === "jeda" && !awalanPanggil) throw err("Tinyurz: 'jeda' berbentuk: jeda 1.5 detik atau jeda 200 milidetik.", baris);
        if (/^(saat|tiap|nanti|ingat|simpan|lupa)$/.test(k) && !awalanPanggil && (k !== "simpan" || nx.t === "id")) throw err("Tinyurz mandiri tidak punya perintah halaman web. Itu fitur TinyurzScript: tulis #!/TinyurzScript di baris pertama.", baris);
      } else {
        if (/^(layani|simpan_ke|tambah_ke|pakai|jeda)$/.test(k) && !awalanPanggil) throw err("TinyurzScript tidak punya '" + k + "'. Itu perintah Tinyurz mandiri; tulis #!/Tinyurz di baris pertama.", baris);
        if (k === "saat" && nx.t === "id" && this.lihat(2).t === "sel") {
          this.maju(); const ev = this.maju().v; if (!Object.prototype.hasOwnProperty.call(EVT, ev)) throw err("Tinyurz: kejadian '" + ev + "' tidak dikenal setelah 'saat'. Pilihan: " + Object.keys(EVT).join(", ") + ".", baris);
          const sel = this.maju().v; const b = this.blok(); return { k: "saat", ev, sel, b, baris };
        }
        if ((k === "tiap" || k === "nanti") && nx.t === "num") {
          this.maju(); const num = this.maju().v; if (!(this.id("detik") || this.id("milidetik"))) throw err("Tinyurz: '" + k + "' berbentuk: " + k + " 1 detik.", baris);
          const ms = Math.round(num * (this.maju().v === "detik" ? 1000 : 1)); if (k === "tiap" && ms < 50) throw err("Tinyurz: 'tiap' membutuhkan jeda minimal 50 milidetik.", baris);
          const b = this.blok(); return { k: k, ms, b, baris };
        }
        if (k === "ingat" && nx.t === "id") { this.maju(); const nm = this.maju().v; let e = null; if (this.op("=")) { this.maju(); e = this.ekspr(); } this.akhirBaris(); return { k: "ingat", nm, e, baris }; }
        if ((k === "simpan" || k === "lupa") && nx.t === "id" && this.lihat(2).t === "nl") { this.maju(); const nm = this.maju().v; this.akhirBaris(); return { k, nm, baris }; }
        if (PERINTAH_SC.includes(k) && nx.t === "sel") {
          this.maju(); const sel = this.maju().v; let e = null;
          if (this.s.t !== "nl" && this.s.t !== "eof") { if (!BUTUH_ARG[k]) throw err("Tinyurz: '" + k + "' tidak membutuhkan nilai tambahan.", baris); e = this.ekspr(); }
          else if (BUTUH_ARG[k]) throw err("Tinyurz: '" + k + "' membutuhkan nilai setelah selektor, misalnya: " + k + " @" + sel.slice(1) + " \"teks\".", baris);
          this.akhirBaris(); return { k: "perintah", nm: k, sel, e, baris };
        }
      }
    }
    // penugasan atau ekspresi
    const e = this.ekspr();
    if (this.op(",") ) {
      const tg = [e]; while (this.op(",")) { this.maju(); tg.push(this.ekspr()); }
      this.harapOp("=", "penugasan banyak membutuhkan '=' setelah daftar variabel.");
      const nilai = [this.ekspr()]; while (this.op(",")) { this.maju(); nilai.push(this.ekspr()); }
      this.akhirBaris(); return { k: "multi", tg, nilai, baris };
    }
    if (this.s.t === "op" && /^(=|\+=|-=|\*=|\/=|%=|\*\*=|\/\/=)$/.test(this.s.v)) {
      const o = this.maju().v; const nilai = this.ekspr();
      if (this.op(",") && o === "=") { const vs = [nilai]; while (this.op(",")) { this.maju(); vs.push(this.ekspr()); } this.akhirBaris(); return { k: "multi", tg: [e], nilai: vs, baris }; }
      this.akhirBaris();
      if (!(e.k === "id" || e.k === "idx" || e.k === "mem")) throw err("sisi kiri '=' harus berupa variabel atau indeks.", baris);
      return { k: "tugas", o, tg: e, nilai, baris };
    }
    this.akhirBaris(); return { k: "ekspr", e, baris };
  }
  nama() { if (this.s.t !== "id") throw err("diharapkan nama variabel tetapi ditemukan " + this.ket() + ".", this.s.baris); return this.maju().v; }
  jika() {
    const baris = this.s.baris; this.maju(); const c = this.ekspr(); const b = this.blok(); const cab = [{ c, b }]; let lain = null;
    for (;;) {
      if (this.id("ataujika")) { this.maju(); const c2 = this.ekspr(); cab.push({ c: c2, b: this.blok() }); continue; }
      if (this.id("lain")) {
        this.maju();
        if (this.id("jika")) { this.maju(); const c2 = this.ekspr(); cab.push({ c: c2, b: this.blok() }); continue; }
        lain = this.blok();
      }
      break;
    }
    return { k: "jika", cab, lain, baris };
  }
  fungsi() {
    const baris = this.s.baris; this.maju(); const nama = this.maju().v; this.harapOp("(", "setelah nama fungsi harus ada '('.");
    const ps = []; 
    while (!this.op(")")) { const pn = this.nama(); let d = null; if (this.op("=")) { this.maju(); d = this.ekspr(); } ps.push({ n: pn, d }); if (this.op(",")) this.maju(); else break; }
    this.harapOp(")", "daftar parameter belum ditutup dengan ')'.");
    if (this.op("=")) { this.maju(); const e = this.ekspr(); this.akhirBaris(); return { k: "fungsi", nama, ps, b: [{ k: "kembali", e, baris }], baris }; }
    const b = this.blok(); return { k: "fungsi", nama, ps, b, baris };
  }
  layani() {
    const baris = this.s.baris; this.maju(); const port = this.maju().v;
    if (!(port >= 1 && port <= 65535)) throw err("Tinyurz: port 'layani' harus 1 sampai 65535.", baris);
    const lama = this.dalamLayani; this.dalamLayani = true; const b = this.blok(); this.dalamLayani = lama;
    return { k: "layani", port, b, baris };
  }
  ekspr() {
    const baris = this.s.baris; const x = this.atau();
    if (this.id("jika")) { this.maju(); const c = this.atau(); if (!this.id("lain")) throw err("ekspresi 'a jika syarat lain b' membutuhkan 'lain'.", this.s.baris); this.maju(); const y = this.ekspr(); return { k: "tern", c, x, y, baris }; }
    return x;
  }
  atau() { let x = this.dan(); while (this.id("atau")) { const baris = this.maju().baris; x = { k: "atau", x, y: this.dan(), baris }; } return x; }
  dan() { let x = this.tidak(); while (this.id("dan")) { const baris = this.maju().baris; x = { k: "dan", x, y: this.tidak(), baris }; } return x; }
  tidak() { if (this.id("tidak") && !(this.lihat(1).t === "id" && this.lihat(1).v === "dalam")) { const baris = this.maju().baris; return { k: "tidak", x: this.tidak(), baris }; } return this.banding(); }
  banding() {
    const x = this.tambah(); const ops = [], ys = [];
    for (;;) {
      const s = this.s; let o = null;
      if (s.t === "op" && ["==", "!=", "<", ">", "<=", ">="].includes(s.v)) { o = s.v; this.maju(); }
      else if (s.t === "id" && s.v === "dalam") { o = "dalam"; this.maju(); }
      else if (s.t === "id" && s.v === "tidak" && this.lihat(1).t === "id" && this.lihat(1).v === "dalam") { o = "tdkdalam"; this.maju(); this.maju(); }
      else if (s.t === "id" && s.v === "bukan") { o = "!="; this.maju(); }
      else if (s.t === "id" && s.v === "adalah") { o = "=="; this.maju(); }
      else break;
      ops.push({ o, baris: s.baris }); ys.push(this.tambah());
    }
    return ops.length ? { k: "banding", x, ops, ys, baris: ops[0].baris } : x;
  }
  tambah() { let x = this.kali(); while (this.op("+") || this.op("-")) { const o = this.maju(); x = { k: "bin", o: o.v, x, y: this.kali(), baris: o.baris }; } return x; }
  kali() { let x = this.unar(); while (this.op("*") || this.op("/") || this.op("//") || this.op("%")) { const o = this.maju(); x = { k: "bin", o: o.v, x, y: this.unar(), baris: o.baris }; } return x; }
  unar() { if (this.op("-")) { const baris = this.maju().baris; return { k: "neg", x: this.unar(), baris }; } if (this.op("+")) { this.maju(); return this.unar(); } return this.pangkat(); }
  pangkat() { const x = this.postfix(); if (this.op("**")) { const baris = this.maju().baris; return { k: "bin", o: "**", x, y: this.unar(), baris }; } return x; }
  postfix() {
    let x = this.primer();
    for (;;) {
      const s = this.s;
      if (s.t === "op" && s.v === "(") { this.maju(); const a = []; while (!this.op(")")) { a.push(this.ekspr()); if (this.op(",")) this.maju(); else break; } this.harapOp(")", "daftar argumen belum ditutup dengan ')'."); x = { k: "panggil", f: x, a, baris: s.baris }; }
      else if (s.t === "op" && s.v === "[") {
        this.maju(); let a = null, z = null, st = null, iris = false;
        if (!this.op(":")) a = this.ekspr();
        if (this.op(":")) { iris = true; this.maju(); if (!this.op("]") && !this.op(":")) z = this.ekspr(); if (this.op(":")) { this.maju(); if (!this.op("]")) st = this.ekspr(); } }
        this.harapOp("]", "indeks belum ditutup dengan ']'.");
        x = iris ? { k: "iris", x, a, z, st, baris: s.baris } : { k: "idx", x, i: a, baris: s.baris };
      }
      else if (s.t === "op" && s.v === ".") { this.maju(); if (this.s.t !== "id") throw err("setelah '.' harus ada nama.", s.baris); const nm = this.maju(); x = { k: "mem", x, nm: nm.v, baris: s.baris }; }
      else break;
    }
    return x;
  }
  primer() {
    const s = this.s, baris = s.baris;
    if (s.t === "num") { this.maju(); return { k: "lit", v: s.v, baris }; }
    if (s.t === "str") {
      this.maju(); const bg = s.v;
      if (bg.length === 1 && typeof bg[0] === "string") return { k: "lit", v: bg[0], baris };
      return { k: "interp", bagian: bg.map((p) => (typeof p === "string" ? p : subEkspr(p.ekspr, p.baris, this.jenis))), baris };
    }
    if (s.t === "sel") throw err("selektor " + "@" + s.v.slice(1) + " hanya boleh dipakai setelah perintah halaman, atau setelah nilai/teks/formulir.", baris);
    if (s.t === "id") {
      const nx = this.lihat(1);
      if (this.jenis === "sc" && nx.t === "sel" && (s.v === "nilai" || s.v === "teks" || s.v === "formulir")) { this.maju(); const sel = this.maju().v; return { k: "baca", nm: s.v, sel, baris }; }
      this.maju();
      if (s.v === "benar") return { k: "lit", v: true, baris };
      if (s.v === "salah") return { k: "lit", v: false, baris };
      if (s.v === "kosong") return { k: "lit", v: null, baris };
      if (s.v === "lambda") throw err("Tinyurz tidak punya fungsi lambda. Tinyurz sengaja dibuat mungil; pakai 'fungsi' biasa, atau PleXity (.pxy) untuk fitur itu.", baris);
      return { k: "id", nm: s.v, baris };
    }
    if (s.t === "op" && s.v === "(") { this.maju(); const x = this.ekspr(); this.harapOp(")", "tanda ')' belum ditutup."); return x; }
    if (s.t === "op" && s.v === "[") {
      this.maju(); const e = []; while (!this.op("]")) { e.push(this.ekspr()); if (this.op(",")) this.maju(); else break; }
      this.harapOp("]", "daftar belum ditutup dengan ']'."); return { k: "daftar", e, baris };
    }
    if (s.t === "op" && s.v === "{") {
      this.maju(); const p = [];
      while (!this.op("}")) {
        let kunci;
        if (this.s.t === "id" && this.lihat(1).t === "op" && this.lihat(1).v === ":") kunci = { k: "lit", v: this.maju().v, baris };
        else kunci = this.ekspr();
        this.harapOp(":", "kamus membutuhkan ':' setelah kunci."); p.push([kunci, this.ekspr()]); if (this.op(",")) this.maju(); else break;
      }
      this.harapOp("}", "kamus belum ditutup dengan '}'."); return { k: "kamus", p, baris };
    }
    if (s.t === "op" && s.v === "=>") throw err("Tinyurz tidak punya fungsi lambda.", baris);
    throw err("ekspresi tidak valid pada " + this.ket() + ".", baris);
  }
}
function subEkspr(src, baris, jenis) {
  const tok = pindai(src, baris); const p = new Pengurai(tok, jenis); const e = p.ekspr();
  if (p.s.t !== "nl" && p.s.t !== "eof") throw err("ekspresi di dalam teks tidak valid.", baris);
  return e;
}
function urai(src, jenis) { return new Pengurai(pindai(src), jenis).program(); }

/* ---------- lingkungan dan fungsi ---------- */
class Env {
  constructor(induk) { this.v = new Map(); this.induk = induk || null; }
  cari(n) { for (let e = this; e; e = e.induk) if (e.v.has(n)) return e; return null; }
  ambil(n) { const e = this.cari(n); return e ? e.v.get(n) : undefined; }
  atur(n, x) { const e = this.cari(n); (e || this).v.set(n, x); }
  def(n, x) { this.v.set(n, x); }
}
class Fn { constructor(nama, ps, b, env, modul) { this.nama = nama; this.ps = ps; this.b = b; this.env = env; this.modul = modul; } }

/* ---------- pustaka ---------- */
function perluAngka(v, nama, baris) { if (typeof v !== "number") throw err("'" + nama + "' membutuhkan angka, bukan " + tipe(v) + ".", baris); return v; }
function bulatkan(x) { return x < 0 ? -Math.round(-x) : Math.round(x); }
function urutanTeks(a, b) { return a < b ? -1 : a > b ? 1 : 0; }
function bandingUrut(a, b) { if (typeof a === "number" && typeof b === "number") return a - b; if (typeof a === "string" && typeof b === "string") return urutanTeks(a, b); throw err("urutkan hanya untuk daftar yang seluruhnya angka atau seluruhnya teks."); }
function ambilIdx(s, i, baris) {
  if (typeof i !== "number" || !Number.isInteger(i)) throw err("indeks harus berupa bilangan bulat.", baris);
  const n = s.length, j = i < 0 ? i + n : i;
  if (j < 0 || j >= n) throw err("indeks " + i + " di luar batas (panjang " + n + ").", baris);
  return j;
}
function iris(s, a, z, st, baris) {
  const n = s.length; st = st === null || st === undefined ? 1 : st; if (typeof st !== "number" || st === 0 || !Number.isInteger(st)) throw err("langkah potongan harus bilangan bulat bukan nol.", baris);
  const norm = (x, def) => { if (x === null || x === undefined) return def; if (typeof x !== "number") throw err("batas potongan harus angka.", baris); x = Math.trunc(x); if (x < 0) x += n; return x; };
  const hasil = [];
  if (st > 0) { let i = norm(a, 0), j = norm(z, n); i = Math.max(0, Math.min(n, i)); j = Math.max(0, Math.min(n, j)); for (; i < j; i += st) hasil.push(s[i]); }
  else { let i = norm(a, n - 1), j = norm(z, -1); if (a === null || a === undefined) i = n - 1; if (z === null || z === undefined) j = -1; i = Math.min(n - 1, i); j = Math.max(-1, j); for (; i > j; i += st) hasil.push(s[i]); }
  return typeof s === "string" ? hasil.join("") : hasil;
}

class Mesin {
  constructor(host, jenis) {
    this.host = host || {}; this.jenis = jenis || "mandiri"; this.global = new Env(); this.langkah = 0; this.batas = this.host.batasLangkah || 0; this.cache = new Map(); this.baris = 0; this.dalamModul = null;
    this.pasangBawaan();
  }
  cetakKe(s) { if (this.host.print) this.host.print(s); else if (typeof console !== "undefined") console.log(s); }
  tik(baris) { this.langkah++; if (this.batas && this.langkah > this.batas) throw err("program berjalan terlalu lama (lebih dari " + this.batas + " langkah). Mungkin ada perulangan tanpa akhir.", baris); if ((this.langkah & 0xffff) === 0 && this.host.stopped && this.host.stopped()) throw new SinyalKeluar(130); }
  /* --- akses --- */
  pasangBawaan() {
    const g = this.global, m = this, B = (n, f) => g.def(n, f);
    const lst = (v, nm) => { if (!Array.isArray(v)) throw err("'" + nm + "' membutuhkan daftar.", m.baris); return v; };
    const angkaDari = (v, nm) => { if (typeof v === "number") return v; if (typeof v === "boolean") return v ? 1 : 0; if (typeof v === "string") { const t = v.trim(); if (t !== "" && !Number.isNaN(Number(t))) return Number(t); } throw err("nilai '" + teks(v) + "' tidak dapat diubah menjadi angka.", m.baris); };
    B("angka", (a) => angkaDari(a[0], "angka")); B("teks", (a) => teks(a[0])); B("tipe", (a) => tipe(a[0]));
    B("daftar", (a) => { const v = a[0]; if (v === undefined) return []; if (Array.isArray(v)) return v.slice(); if (typeof v === "string") return Array.from(v); if (v instanceof Map) return Array.from(v.keys()); throw err("'daftar' tidak bisa membuat daftar dari " + tipe(v) + ".", m.baris); });
    B("kamus", (a) => { const r = new Map(); if (a[0] instanceof Map) for (const [k, v] of a[0]) r.set(k, v); return r; });
    B("panjang", (a) => { const v = a[0]; if (typeof v === "string" || Array.isArray(v)) return v.length; if (v instanceof Map) return v.size; throw err("'panjang' tidak berlaku untuk " + tipe(v) + ".", m.baris); });
    B("rentang", (a) => { let [x, y, z] = a; if (a.length === 1) { y = x; x = 0; } z = z === undefined ? 1 : z; if (z === 0) throw err("langkah 'rentang' tidak boleh 0.", m.baris); const r = []; if (z > 0) for (let i = x; i <= y; i += z) r.push(i); else for (let i = x; i >= y; i += z) r.push(i); return r; });
    B("urutkan", (a) => { const l = lst(a[0], "urutkan"); l.sort(bandingUrut); return l; });
    B("balik", (a) => { const v = a[0]; if (typeof v === "string") return Array.from(v).reverse().join(""); lst(v, "balik").reverse(); return v; });
    B("jumlah", (a) => lst(a[0], "jumlah").reduce((s, x) => s + perluAngka(x, "jumlah", m.baris), 0));
    const sebaran = (nm, f) => B(nm, (a) => { const l = a.length === 1 && Array.isArray(a[0]) ? a[0] : a; if (!l.length) throw err("'" + nm + "' membutuhkan minimal satu nilai.", m.baris); return f(l); });
    sebaran("maks", (l) => l.reduce((x, y) => (bandingUrut(y, x) > 0 ? y : x))); sebaran("min", (l) => l.reduce((x, y) => (bandingUrut(y, x) < 0 ? y : x)));
    B("rata", (a) => { const l = lst(a[0], "rata"); if (!l.length) throw err("'rata' membutuhkan daftar yang tidak kosong.", m.baris); return l.reduce((s, x) => s + perluAngka(x, "rata", m.baris), 0) / l.length; });
    B("mutlak", (a) => Math.abs(perluAngka(a[0], "mutlak", m.baris))); B("bulat", (a) => bulatkan(perluAngka(a[0], "bulat", m.baris)));
    B("lantai", (a) => Math.floor(perluAngka(a[0], "lantai", m.baris))); B("langit", (a) => Math.ceil(perluAngka(a[0], "langit", m.baris)));
    B("akar", (a) => { const x = perluAngka(a[0], "akar", m.baris); if (x < 0) throw err("'akar' tidak menerima angka negatif.", m.baris); return Math.sqrt(x); });
    B("pangkat", (a) => Math.pow(perluAngka(a[0], "pangkat", m.baris), perluAngka(a[1], "pangkat", m.baris)));
    B("enumerasi", (a) => lst(a[0], "enumerasi").map((x, i) => [i, x])); B("pasangkan", (a) => { const x = lst(a[0], "pasangkan"), y = lst(a[1], "pasangkan"); return x.slice(0, Math.min(x.length, y.length)).map((v, i) => [v, y[i]]); });
    B("unik", (a) => { const r = []; for (const x of lst(a[0], "unik")) if (!r.some((y) => sama(x, y))) r.push(x); return r; });
    B("saring", (a) => lst(a[0], "saring").filter((x) => benar(m.panggil(a[1], [x], m.baris)))); B("petakan", (a) => lst(a[0], "petakan").map((x) => m.panggil(a[1], [x], m.baris)));
    B("huruf_besar", (a) => teks(a[0]).toUpperCase()); B("huruf_kecil", (a) => teks(a[0]).toLowerCase());
    B("keluar", (a) => { throw new SinyalKeluar(a.length ? Math.trunc(perluAngka(a[0], "keluar", m.baris)) : 0); });
    B("pi", Math.PI); B("argumen", (this.host.argv || []).slice());
    if (this.jenis === "mandiri") {
      B("tanya", (a) => { if (!m.host.input) throw err("masukan tidak tersedia di lingkungan ini.", m.baris); const r = m.host.input(a.length ? teks(a[0]) : ""); return r === null || r === undefined ? "" : String(r); });
      B("tanya_angka", (a) => angkaDari(m.global.ambil("tanya")(a), "tanya_angka"));
      B("baca", (a) => { if (!m.host.readFile) throw err("akses berkas tidak tersedia di lingkungan ini.", m.baris); try { return m.host.readFile(m.resolusi(teks(a[0]))); } catch (e) { throw err("tidak dapat membaca berkas '" + teks(a[0]) + "'.", m.baris); } });
      B("ada", (a) => { if (!m.host.exists) throw err("akses berkas tidak tersedia di lingkungan ini.", m.baris); return !!m.host.exists(m.resolusi(teks(a[0]))); });
    }
    const mod = (nama, o) => g.def(nama, { modul: nama, o });
    mod("acak", { angka: () => Math.random(), antara: (a) => { const x = Math.ceil(perluAngka(a[0], "antara", m.baris)), y = Math.floor(perluAngka(a[1], "antara", m.baris)); if (y < x) throw err("'antara' membutuhkan batas bawah yang tidak melebihi batas atas.", m.baris); return x + Math.floor(Math.random() * (y - x + 1)); }, pilih: (a) => { const l = lst(a[0], "pilih"); if (!l.length) throw err("'pilih' membutuhkan daftar yang tidak kosong.", m.baris); return l[Math.floor(Math.random() * l.length)]; }, kocok: (a) => { const r = lst(a[0], "kocok").slice(); for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; } return r; }, contoh: (a) => { const r = m.global.ambil("acak").o.kocok([a[0]]); return r.slice(0, Math.max(0, Math.min(r.length, a[1]))); } });
    const NAMA_HARI = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"], NAMA_BULAN = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
    mod("waktu", { sekarang: () => Date.now() / 1000, milidetik: () => Date.now(), tidur: (a) => { m.tidur(perluAngka(a[0], "tidur", m.baris) * 1000); return null; } });
    mod("tanggal", { tahun: () => new Date().getFullYear(), bulan: () => new Date().getMonth() + 1, hari: () => new Date().getDate(), jam: () => new Date().getHours(), menit: () => new Date().getMinutes(), detik: () => new Date().getSeconds(), nama_hari: () => NAMA_HARI[new Date().getDay()], nama_bulan: () => NAMA_BULAN[new Date().getMonth()] });
    const N = (f, ...ds) => (a) => f(...a.map((x) => perluAngka(x, "matematika", m.baris)));
    mod("matematika", { pi: Math.PI, e: Math.E, tak_hingga: Infinity, sin: N(Math.sin), cos: N(Math.cos), tan: N(Math.tan), asin: N(Math.asin), acos: N(Math.acos), atan: N(Math.atan), exp: N(Math.exp), log: (a) => { const x = perluAngka(a[0], "log", m.baris); if (x <= 0) throw err("'log' membutuhkan angka lebih dari 0.", m.baris); return a.length > 1 ? Math.log(x) / Math.log(a[1]) : Math.log(x); }, log10: N(Math.log10), log2: N(Math.log2), akar: (a) => g.ambil("akar")(a), pangkat: N(Math.pow), lantai: N(Math.floor), langit: N(Math.ceil), mutlak: N(Math.abs), derajat: N((x) => x * 180 / Math.PI), radian: N((x) => x * Math.PI / 180), faktorial: N((x) => { if (x < 0 || !Number.isInteger(x)) throw err("'faktorial' membutuhkan bilangan bulat tidak negatif.", m.baris); let r = 1; for (let i = 2; i <= x; i++) r *= i; return r; }), fpb: N((x, y) => { x = Math.abs(x); y = Math.abs(y); while (y) { [x, y] = [y, x % y]; } return x; }), kpk: N((x, y) => { if (!x || !y) return 0; let p = Math.abs(x), q = Math.abs(y); while (q) { [p, q] = [q, p % q]; } return Math.abs(x * y) / p; }) });
    mod("json", { urai: (a) => { try { return dariJs(JSON.parse(teks(a[0]))); } catch (e) { throw err("json tidak valid: " + e.message, m.baris); } }, teks: (a) => JSON.stringify(keJs(a[0]), null, a.length > 1 ? a[1] : undefined) });
  }
  tidur(ms) { if (this.host.sleep) this.host.sleep(ms); else { const t = Date.now() + ms; while (Date.now() < t); } }
  resolusi(p) { return this.host.resolve ? this.host.resolve(p) : p; }
  /* --- panggilan --- */
  panggil(f, args, baris) {
    if (typeof f === "function") { this.baris = baris; return f(args); }
    if (f instanceof Fn) {
      const e = new Env(f.env);
      if (args.length > f.ps.length) throw err("fungsi '" + f.nama + "' menerima paling banyak " + f.ps.length + " argumen, diberikan " + args.length + ".", baris);
      for (let i = 0; i < f.ps.length; i++) {
        const p = f.ps[i];
        if (i < args.length) e.def(p.n, args[i]);
        else if (p.d) e.def(p.n, this.hitung(p.d, e));
        else throw err("fungsi '" + f.nama + "' kekurangan argumen '" + p.n + "'.", baris);
      }
      if (++this.dalam > 800) { this.dalam = 0; throw err("rekursi terlalu dalam.", baris); }
      try {
        let hasil = null;
        for (let i = 0; i < f.b.length; i++) {
          const s = f.b[i];
          if (i === f.b.length - 1 && s.k === "ekspr") hasil = this.hitung(s.e, e); else this.jalan(s, e);
        }
        return hasil;
      } catch (x) { if (x instanceof SinyalKembali) return x.nilai; throw x; }
      finally { this.dalam--; }
    }
    throw err("nilai ini bukan fungsi dan tidak dapat dipanggil.", baris);
  }
  /* --- ekspresi --- */
  hitung(n, env) {
    switch (n.k) {
      case "lit": return n.v;
      case "id": {
        const v = env.ambil(n.nm); if (v !== undefined) return v;
        if (MODUL_LAIN.includes(n.nm)) throw err("Tinyurz tidak menyertakan modul '" + n.nm + "'. Modul Tinyurz hanya: " + MODUL_TYZ.join(", ") + ". Tinyurz sengaja dibuat mungil; untuk modul lain pakai PleXity (.pxy).", n.baris);
        throw err("variabel '" + n.nm + "' belum dibuat." + this.saran(n.nm, env), n.baris);
      }
      case "interp": { let s = ""; for (const p of n.bagian) s += typeof p === "string" ? p : teks(this.hitung(p, env)); return s; }
      case "daftar": return n.e.map((x) => this.hitung(x, env));
      case "kamus": { const m = new Map(); for (const [k, v] of n.p) { const kk = this.hitung(k, env); if (Array.isArray(kk) || kk instanceof Map) throw err("kunci kamus harus berupa angka, teks, atau logika.", n.baris); m.set(kk, this.hitung(v, env)); } return m; }
      case "neg": { const v = this.hitung(n.x, env); if (typeof v !== "number") throw err("operator '-' membutuhkan angka.", n.baris); return -v; }
      case "tidak": return !benar(this.hitung(n.x, env));
      case "atau": { const a = this.hitung(n.x, env); return benar(a) ? a : this.hitung(n.y, env); }
      case "dan": { const a = this.hitung(n.x, env); return benar(a) ? this.hitung(n.y, env) : a; }
      case "tern": return benar(this.hitung(n.c, env)) ? this.hitung(n.x, env) : this.hitung(n.y, env);
      case "bin": return this.bin(n.o, this.hitung(n.x, env), this.hitung(n.y, env), n.baris);
      case "banding": {
        let a = this.hitung(n.x, env);
        for (let i = 0; i < n.ops.length; i++) { const b = this.hitung(n.ys[i], env); if (!this.bandingkan(n.ops[i].o, a, b, n.ops[i].baris)) return false; a = b; }
        return true;
      }
      case "idx": return this.indeks(this.hitung(n.x, env), this.hitung(n.i, env), n.baris);
      case "iris": { const o = this.hitung(n.x, env); if (typeof o !== "string" && !Array.isArray(o)) throw err("potongan hanya untuk teks dan daftar.", n.baris); return iris(o, n.a ? this.hitung(n.a, env) : null, n.z ? this.hitung(n.z, env) : null, n.st ? this.hitung(n.st, env) : null, n.baris); }
      case "mem": return this.anggota(this.hitung(n.x, env), n.nm, n.baris);
      case "panggil": return this.hitungPanggil(n, env);
      case "baca": return this.baca(n);
      default: throw err("ekspresi tidak dikenal: " + n.k, n.baris);
    }
  }
  saran(nm, env) {
    const kand = []; for (let e = env; e; e = e.induk) for (const k of e.v.keys()) kand.push(k);
    let terbaik = null, jarak = nm.length <= 3 ? 2 : 3;
    if (nm.length >= 3) for (const k of kand) { if (k.length < 3) continue; const d = lev(nm, k); if (d < jarak) { jarak = d; terbaik = k; } }
    return terbaik ? " Maksudmu '" + terbaik + "'?" : "";
  }
  hitungPanggil(n, env) {
    const f = n.f;
    if (f.k === "id") {
      const nm = f.nm, fv = env.ambil(nm);
      if (fv === undefined) {
        if (FUNGSI_LANJUT.includes(nm)) throw err("Tinyurz tidak menyertakan fungsi '" + nm + "'. Tinyurz sengaja dibuat mungil; untuk fungsi itu pakai PleXity (.pxy).", n.baris);
        throw err("variabel '" + nm + "' belum dibuat." + this.saran(nm, env), n.baris);
      }
      return this.panggil(fv, n.a.map((x) => this.hitung(x, env)), n.baris);
    }
    if (f.k === "mem") {
      const o = this.hitung(f.x, env), args = n.a.map((x) => this.hitung(x, env));
      return this.metode(o, f.nm, args, n.baris);
    }
    return this.panggil(this.hitung(f, env), n.a.map((x) => this.hitung(x, env)), n.baris);
  }
  bin(o, a, b, baris) {
    switch (o) {
      case "+":
        if (typeof a === "number" && typeof b === "number") return a + b;
        if (typeof a === "string" && typeof b === "string") return a + b;
        if (Array.isArray(a) && Array.isArray(b)) return a.concat(b);
        throw err("'+' hanya untuk angka, teks, atau daftar dengan tipe yang sama.", baris);
      case "-": if (typeof a === "number" && typeof b === "number") return a - b; throw err("'-' hanya untuk angka.", baris);
      case "*":
        if (typeof a === "number" && typeof b === "number") return a * b;
        if (typeof a === "string" && typeof b === "number") return b > 0 ? a.repeat(Math.floor(b)) : "";
        if (Array.isArray(a) && typeof b === "number") { let r = []; for (let i = 0; i < b; i++) r = r.concat(a); return r; }
        throw err("'*' hanya untuk angka, atau teks/daftar dengan angka.", baris);
      case "/": if (typeof a !== "number" || typeof b !== "number") throw err("'/' hanya untuk angka.", baris); if (b === 0) throw err("tidak bisa membagi dengan nol.", baris); return a / b;
      case "//": if (typeof a !== "number" || typeof b !== "number") throw err("'//' hanya untuk angka.", baris); if (b === 0) throw err("tidak bisa membagi dengan nol.", baris); return Math.floor(a / b);
      case "%": if (typeof a !== "number" || typeof b !== "number") throw err("'%' hanya untuk angka.", baris); if (b === 0) throw err("tidak bisa membagi dengan nol.", baris); return ((a % b) + b) % b;
      case "**": if (typeof a !== "number" || typeof b !== "number") throw err("'**' hanya untuk angka.", baris); return Math.pow(a, b);
    }
    throw err("operator tidak dikenal: " + o, baris);
  }
  bandingkan(o, a, b, baris) {
    switch (o) {
      case "==": return sama(a, b);
      case "!=": return !sama(a, b);
      case "dalam": case "tdkdalam": {
        let r;
        if (Array.isArray(b)) r = b.some((x) => sama(x, a)); else if (typeof b === "string") { if (typeof a !== "string") throw err("'dalam' pada teks membutuhkan teks.", baris); r = b.includes(a); } else if (b instanceof Map) r = b.has(a); else throw err("'dalam' membutuhkan daftar, teks, atau kamus.", baris);
        return o === "dalam" ? r : !r;
      }
      default:
        if ((typeof a === "number" && typeof b === "number") || (typeof a === "string" && typeof b === "string")) return o === "<" ? a < b : o === ">" ? a > b : o === "<=" ? a <= b : a >= b;
        throw err("perbandingan hanya untuk dua angka atau dua teks.", baris);
    }
  }
  indeks(o, i, baris) {
    if (typeof o === "string" || Array.isArray(o)) { const j = ambilIdx(o, i, baris); return o[j]; }
    if (o instanceof Map) { if (!o.has(i)) throw err("kunci '" + teks(i) + "' tidak ada di kamus." + this.saranKunci(o, i), baris); return o.get(i); }
    throw err("nilai bertipe " + tipe(o) + " tidak bisa diindeks.", baris);
  }
  saranKunci(m, i) { if (typeof i !== "string" || i.length < 3) return ""; let t = null, jr = 3; for (const k of m.keys()) { if (typeof k !== "string" || k.length < 3) continue; const d = lev(i, k); if (d < jr) { jr = d; t = k; } } return t ? " Maksudmu '" + t + "'?" : ""; }
  anggota(o, nm, baris) {
    if (o instanceof Map) { if (o.has(nm)) return o.get(nm); throw err("kunci '" + nm + "' tidak ada di kamus." + this.saranKunci(o, nm), baris); }
    if (o && o.modul) { if (!Object.prototype.hasOwnProperty.call(o.o, nm)) throw err("modul '" + o.modul + "' tidak punya '" + nm + "'.", baris); return o.o[nm]; }
    throw err("nilai bertipe " + tipe(o) + " tidak punya anggota '" + nm + "'; tulis tanda kurung untuk memanggil metode.", baris);
  }
  metode(o, nm, a, baris) {
    this.baris = baris;
    if (o && o.modul) { if (!Object.prototype.hasOwnProperty.call(o.o, nm)) throw err("modul '" + o.modul + "' tidak punya '" + nm + "'.", baris); const f = o.o[nm]; if (typeof f !== "function") throw err("'" + nm + "' di modul '" + o.modul + "' bukan fungsi.", baris); return f(a); }
    if (o instanceof Map && o.has(nm) && (o.get(nm) instanceof Fn || typeof o.get(nm) === "function")) return this.panggil(o.get(nm), a, baris);
    const tb = tipe(o) === "teks" ? M_TEKS : tipe(o) === "daftar" ? M_DAFTAR : tipe(o) === "kamus" ? M_KAMUS : tipe(o) === "angka" ? M_ANGKA : {};
    if (nm === "teks" && a.length === 0) return teks(o);
    if (Object.prototype.hasOwnProperty.call(tb, nm)) return tb[nm](o, a, this, baris);
    if (o === null) throw err("nilai kosong tidak punya metode '" + nm + "'. Mungkin variabel belum diisi atau fungsi sebelumnya tidak mengembalikan nilai (lupa 'kembali').", baris);
    let t = null, jr = 3; for (const k of Object.keys(tb)) { const d = lev(nm, k); if (d < jr) { jr = d; t = k; } }
    throw err("tipe " + tipe(o) + " tidak punya metode '" + nm + "'." + (t ? " Maksudmu '" + t + "'?" : ""), baris);
  }
  baca(n) {
    const els = this.host.document ? this.host.document.querySelector(n.sel) : null;
    if (n.nm === "formulir") {
      if (!els || els.tagName !== "FORM") throw err("formulir membutuhkan elemen <form>.", n.baris);
      const r = new Map(); const FD = els.ownerDocument.defaultView.FormData; for (const [k, v] of new FD(els).entries()) if (typeof v === "string") r.set(k, v); return r;
    }
    if (!els) throw err("elemen " + n.sel + " tidak ditemukan di halaman.", n.baris);
    return n.nm === "nilai" ? String(els.value === undefined ? "" : els.value) : els.textContent;
  }
}
function lev(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 9;
  const d = []; for (let i = 0; i <= a.length; i++) { d[i] = [i]; } for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}

/* ---------- metode ---------- */
const A = (a, n, nm, baris) => { if (a.length !== n) throw err("'" + nm + "' membutuhkan " + n + " argumen, diberikan " + a.length + ".", baris); };
const S = (v, nm, baris) => { if (typeof v !== "string") throw err("'" + nm + "' membutuhkan teks.", baris); return v; };
const M_TEKS = {
  panjang: (s) => s.length, besar: (s) => s.toUpperCase(), kecil: (s) => s.toLowerCase(), bersih: (s) => s.trim(), balik: (s) => Array.from(s).reverse().join(""),
  pecah: (s, a, m, b) => { if (!a.length) return s.split(/\s+/).filter((x) => x !== ""); return s.split(S(a[0], "pecah", b)); },
  ganti: (s, a, m, b) => { A(a, 2, "ganti", b); return s.split(S(a[0], "ganti", b)).join(S(a[1], "ganti", b)); },
  berisi: (s, a, m, b) => { A(a, 1, "berisi", b); return s.includes(S(a[0], "berisi", b)); },
  mulai: (s, a, m, b) => { A(a, 1, "mulai", b); return s.startsWith(S(a[0], "mulai", b)); }, akhir: (s, a, m, b) => { A(a, 1, "akhir", b); return s.endsWith(S(a[0], "akhir", b)); },
  cari: (s, a, m, b) => { A(a, 1, "cari", b); return s.indexOf(S(a[0], "cari", b)); },
  hitung: (s, a, m, b) => { A(a, 1, "hitung", b); const t = S(a[0], "hitung", b); return t === "" ? 0 : s.split(t).length - 1; },
  potong: (s, a) => s.slice(a[0] === undefined ? 0 : a[0], a[1] === undefined ? undefined : a[1]),
  ulangi: (s, a, m, b) => { A(a, 1, "ulangi", b); return a[0] > 0 ? s.repeat(Math.floor(a[0])) : ""; },
  judul: (s) => s.replace(/\S+/g, (w) => w[0].toUpperCase() + w.slice(1).toLowerCase()), kosong: (s) => s.length === 0,
  angka: (s, a, m, b) => { const t = s.trim(); if (t === "" || Number.isNaN(Number(t))) throw err("nilai '" + s + "' tidak dapat diubah menjadi angka.", b); return Number(t); },
  isi_kiri: (s, a) => s.padStart(a[0], a[1] === undefined ? " " : a[1]), isi_kanan: (s, a) => s.padEnd(a[0], a[1] === undefined ? " " : a[1]),
};
const M_DAFTAR = {
  panjang: (l) => l.length, dorong: (l, a, m, b) => { A(a, 1, "dorong", b); l.push(a[0]); return l; },
  buang: (l, a, m, b) => { A(a, 1, "buang", b); const i = l.findIndex((x) => sama(x, a[0])); if (i >= 0) l.splice(i, 1); return l; },
  hapus: (l, a, m, b) => { A(a, 1, "hapus", b); const j = ambilIdx(l, a[0], b); return l.splice(j, 1)[0]; },
  sisip: (l, a, m, b) => { A(a, 2, "sisip", b); l.splice(Math.max(0, a[0] < 0 ? l.length + a[0] : a[0]), 0, a[1]); return l; },
  urutkan: (l) => { l.sort(bandingUrut); return l; }, balik: (l) => { l.reverse(); return l; },
  jumlah: (l, a, m, b) => l.reduce((s, x) => s + perluAngka(x, "jumlah", b), 0),
  maks: (l, a, m, b) => { if (!l.length) throw err("'maks' membutuhkan daftar yang tidak kosong.", b); return l.reduce((x, y) => (bandingUrut(y, x) > 0 ? y : x)); },
  min: (l, a, m, b) => { if (!l.length) throw err("'min' membutuhkan daftar yang tidak kosong.", b); return l.reduce((x, y) => (bandingUrut(y, x) < 0 ? y : x)); },
  rata: (l, a, m, b) => { if (!l.length) throw err("'rata' membutuhkan daftar yang tidak kosong.", b); return l.reduce((s, x) => s + perluAngka(x, "rata", b), 0) / l.length; },
  pertama: (l, a, m, b) => { if (!l.length) throw err("daftar kosong tidak punya item pertama.", b); return l[0]; }, terakhir: (l, a, m, b) => { if (!l.length) throw err("daftar kosong tidak punya item terakhir.", b); return l[l.length - 1]; },
  berisi: (l, a, m, b) => { A(a, 1, "berisi", b); return l.some((x) => sama(x, a[0])); },
  gabung: (l, a) => l.map(teks).join(a.length ? teks(a[0]) : ""),
  unik: (l) => { const r = []; for (const x of l) if (!r.some((y) => sama(x, y))) r.push(x); return r; },
  hitung: (l, a, m, b) => { A(a, 1, "hitung", b); return l.filter((x) => sama(x, a[0])).length; },
  cari_indeks: (l, a, m, b) => { A(a, 1, "cari_indeks", b); return l.findIndex((x) => sama(x, a[0])); },
  potong: (l, a) => l.slice(a[0] === undefined ? 0 : a[0], a[1] === undefined ? undefined : a[1]), salin: (l) => l.slice(), kosong: (l) => l.length === 0,
  ratakan: (l) => [].concat(...l.map((x) => (Array.isArray(x) ? x : [x]))),
  saring: (l, a, m, b) => { A(a, 1, "saring", b); return l.filter((x) => benar(m.panggil(a[0], [x], b))); }, petakan: (l, a, m, b) => { A(a, 1, "petakan", b); return l.map((x) => m.panggil(a[0], [x], b)); },
};
const M_KAMUS = {
  kunci: (d) => Array.from(d.keys()), nilai: (d) => Array.from(d.values()), pasangan: (d) => Array.from(d.entries()).map((e) => [e[0], e[1]]), panjang: (d) => d.size,
  punya: (d, a, m, b) => { A(a, 1, "punya", b); return d.has(a[0]); },
  ambil: (d, a, m, b) => { if (a.length < 1 || a.length > 2) throw err("'ambil' membutuhkan 1-2 argumen.", b); return d.has(a[0]) ? d.get(a[0]) : (a.length > 1 ? a[1] : null); },
  hapus: (d, a, m, b) => { A(a, 1, "hapus", b); if (!d.has(a[0])) throw err("kunci '" + teks(a[0]) + "' tidak ada di kamus.", b); const v = d.get(a[0]); d.delete(a[0]); return v; },
  gabung: (d, a, m, b) => { A(a, 1, "gabung", b); if (!(a[0] instanceof Map)) throw err("'gabung' membutuhkan kamus.", b); const r = new Map(d); for (const [k, v] of a[0]) r.set(k, v); return r; },
  salin: (d) => new Map(d), kosong: (d) => d.size === 0,
};
const M_ANGKA = {
  bulat: (x) => bulatkan(x), mutlak: (x) => Math.abs(x), akar: (x, a, m, b) => { if (x < 0) throw err("'akar' tidak menerima angka negatif.", b); return Math.sqrt(x); },
  pangkat: (x, a) => Math.pow(x, a[0]), lantai: (x) => Math.floor(x), langit: (x) => Math.ceil(x), genap: (x) => x % 2 === 0, ganjil: (x) => Math.abs(x % 2) === 1,
};

/* ---------- eksekusi pernyataan ---------- */
Mesin.prototype.dalam = 0;
Mesin.prototype.blokJalan = function (b, env) { for (let i = 0; i < b.length; i++) this.jalan(b[i], env); };
Mesin.prototype.tetapkan = function (tg, nilai, env, baris) {
  if (tg.k === "id") { env.atur(tg.nm, nilai); return; }
  if (tg.k === "idx") {
    const o = this.hitung(tg.x, env), i = this.hitung(tg.i, env);
    if (Array.isArray(o)) { o[ambilIdx(o, i, baris)] = nilai; return; }
    if (o instanceof Map) { o.set(i, nilai); return; }
    throw err("nilai bertipe " + tipe(o) + " tidak bisa diubah lewat indeks.", baris);
  }
  if (tg.k === "mem") { const o = this.hitung(tg.x, env); if (o instanceof Map) { o.set(tg.nm, nilai); return; } throw err("hanya kamus yang bisa diubah lewat '.'.", baris); }
  throw err("sisi kiri '=' harus berupa variabel atau indeks.", baris);
};
Mesin.prototype.jalan = function (s, env) {
  this.tik(s.baris);
  switch (s.k) {
    case "cetak": { const bagian = []; for (const a of s.a) bagian.push(teks(this.hitung(a, env))); this.cetakKe(bagian.join(" ")); return; }
    case "ekspr": this.hitung(s.e, env); return;
    case "tugas": {
      let v = this.hitung(s.nilai, env);
      if (s.o !== "=") { const lama = this.hitung(s.tg, env); v = this.bin(s.o.slice(0, -1), lama, v, s.baris); }
      this.tetapkan(s.tg, v, env, s.baris); return;
    }
    case "multi": {
      const vs = s.nilai.map((x) => this.hitung(x, env));
      let nilai = vs;
      if (s.tg.length > 1 && vs.length === 1 && Array.isArray(vs[0])) nilai = vs[0];
      if (s.tg.length === 1 && vs.length > 1) throw err("jumlah variabel (1) tidak sama dengan jumlah nilai (" + vs.length + ").", s.baris);
      if (nilai.length !== s.tg.length) throw err("jumlah variabel (" + s.tg.length + ") tidak sama dengan jumlah nilai (" + nilai.length + ").", s.baris);
      for (let i = 0; i < s.tg.length; i++) this.tetapkan(s.tg[i], nilai[i], env, s.baris); return;
    }
    case "jika": { for (const c of s.cab) if (benar(this.hitung(c.c, env))) { this.blokJalan(c.b, env); return; } if (s.lain) this.blokJalan(s.lain, env); return; }
    case "selama": while (benar(this.hitung(s.c, env))) { try { this.blokJalan(s.b, env); } catch (x) { if (x instanceof SinyalPutus) break; if (x instanceof SinyalLanjut) continue; throw x; } this.tik(s.baris); } return;
    case "ulangn": { const n = this.hitung(s.n, env); perluAngka(n, "ulang", s.baris); for (let i = 0; i < n; i++) { try { this.blokJalan(s.b, env); } catch (x) { if (x instanceof SinyalPutus) break; if (x instanceof SinyalLanjut) continue; throw x; } this.tik(s.baris); } return; }
    case "ulangi": {
      const a = perluAngka(this.hitung(s.a, env), "ulang", s.baris), z = perluAngka(this.hitung(s.z, env), "ulang", s.baris), lk = s.lk ? perluAngka(this.hitung(s.lk, env), "ulang", s.baris) : (a <= z ? 1 : -1);
      if (lk === 0) throw err("langkah 'ulang' tidak boleh 0.", s.baris);
      for (let i = a; lk > 0 ? i <= z : i >= z; i += lk) { env.atur(s.v, i); try { this.blokJalan(s.b, env); } catch (x) { if (x instanceof SinyalPutus) break; if (x instanceof SinyalLanjut) continue; throw x; } this.tik(s.baris); } return;
    }
    case "untuk": {
      const it = this.hitung(s.it, env); let elem;
      if (Array.isArray(it)) elem = it.slice(); else if (typeof it === "string") elem = Array.from(it); else if (it instanceof Map) elem = s.v.length > 1 ? Array.from(it.entries()).map((e) => [e[0], e[1]]) : Array.from(it.keys()); else throw err("'untuk' membutuhkan daftar, teks, atau kamus, bukan " + tipe(it) + ".", s.baris);
      for (const x of elem) {
        if (s.v.length === 1) env.atur(s.v[0], x);
        else { if (!Array.isArray(x) || x.length !== s.v.length) throw err("tidak bisa memecah nilai menjadi " + s.v.length + " variabel.", s.baris); s.v.forEach((nm, i) => env.atur(nm, x[i])); }
        try { this.blokJalan(s.b, env); } catch (e) { if (e instanceof SinyalPutus) break; if (e instanceof SinyalLanjut) continue; throw e; }
        this.tik(s.baris);
      } return;
    }
    case "fungsi": env.def(s.nama, new Fn(s.nama, s.ps, s.b, env)); return;
    case "kembali": throw new SinyalKembali(s.e ? this.hitung(s.e, env) : null);
    case "putus": throw new SinyalPutus(); case "lanjut": throw new SinyalLanjut(); case "lewati": return;
    case "lempar": throw new Lempar(this.hitung(s.e, env), s.baris);
    case "coba": {
      try { this.blokJalan(s.b, env); }
      catch (x) {
        let nilai;
        if (x instanceof Lempar) nilai = x.nilai; else if (x instanceof TyzError) nilai = x.message; else throw x;
        if (s.nm) env.atur(s.nm, nilai); this.blokJalan(s.tb, env);
      } return;
    }
    case "simpan_ke": case "tambah_ke": {
      if (!this.host.writeFile) throw err("akses berkas tidak tersedia di lingkungan ini.", s.baris);
      const p = this.resolusi(teks(this.hitung(s.f, env))), t = teks(this.hitung(s.e, env));
      try { if (s.k === "simpan_ke") this.host.writeFile(p, t); else this.host.appendFile(p, t); } catch (e) { throw err("tidak dapat menulis berkas '" + p + "'.", s.baris); }
      return;
    }
    case "jeda": { const x = perluAngka(this.hitung(s.e, env), "jeda", s.baris); this.tidur(s.u === "detik" ? x * 1000 : x); return; }
    case "pakai": this.pakai(s, env); return;
    case "layani": this.layani(s, env); return;
    case "rute": throw err("rute hanya boleh di dalam blok 'layani PORT'.", s.baris);
    default: return this.jalanSc(s, env);
  }
};
Mesin.prototype.pakai = function (s, env) {
  if (!this.host.readFile) throw err("'pakai' membutuhkan akses berkas, yang tidak tersedia di lingkungan ini.", s.baris);
  const nama = teks(this.hitung(s.f, env)); if (!/\.tyz$/i.test(nama)) throw err("Tinyurz: 'pakai' hanya memuat berkas .tyz.", s.baris);
  const p = this.resolusi(nama); let modul = this.cache.get(p);
  if (!modul) {
    let kode; try { kode = this.host.readFile(p); } catch (e) { throw err("berkas '" + nama + "' tidak ditemukan.", s.baris); }
    const prog = urai(kode, "mandiri"); const e = new Env(this.global); this.cache.set(p, e); const lama = this.host.baseDir;
    try { this.blokJalan(prog, e); } finally { this.host.baseDir = lama; }
    modul = e;
  }
  const ambilSemua = !s.nm.length;
  for (const [k, v] of modul.v) { if (ambilSemua || s.nm.includes(k)) env.def(k, v); }
  for (const nm of s.nm) if (!modul.v.has(nm)) throw err("berkas '" + nama + "' tidak punya '" + nm + "'.", s.baris);
};
Mesin.prototype.layani = function (s, env) {
  const http = this.host.http; if (!http) throw err("peladen nyata membutuhkan Node.js.", s.baris);
  const rute = []; for (const r of s.b) { if (r.k !== "rute") throw err("di dalam 'layani' hanya boleh ada rute (ambil, kirim, ubah, tambal, hapus).", r.baris); rute.push({ verb: r.verb, path: teks(this.hitung(r.path, env)), b: r.b, baris: r.baris }); }
  const mesin = this, VM = { ambil: "GET", kirim: "POST", ubah: "PUT", tambal: "PATCH", hapus: "DELETE" };
  const cocok = (pola, jalur) => { const a = pola.split("/").filter(Boolean), b = jalur.split("/").filter(Boolean); if (a.length !== b.length) return null; const prm = new Map(); for (let i = 0; i < a.length; i++) { if (a[i][0] === ":") prm.set(a[i].slice(1), decodeURIComponent(b[i])); else if (a[i] !== b[i]) return null; } return prm; };
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, "http://x"); let badan = "";
    req.on("data", (c) => { badan += c; });
    req.on("end", () => {
      const kirimTeks = (kode, tipeIsi, isi) => { res.writeHead(kode, { "Content-Type": tipeIsi, "Access-Control-Allow-Origin": "*" }); res.end(isi); };
      if (req.method === "OPTIONS") { res.writeHead(204, { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS", "Access-Control-Allow-Headers": "content-type" }); return res.end(); }
      for (const r of rute) {
        if (VM[r.verb] !== req.method) continue; const prm = cocok(r.path, u.pathname); if (!prm) continue;
        const e = new Env(env), kueri = new Map(u.searchParams.entries()); let data = null, formulir = new Map();
        const ct = String(req.headers["content-type"] || "");
        if (badan) { if (/json/.test(ct)) { try { data = dariJs(JSON.parse(badan)); } catch (x) { return kirimTeks(400, "application/json; charset=utf-8", JSON.stringify({ galat: "json tidak valid" })); } } else if (/x-www-form-urlencoded/.test(ct)) formulir = new Map(new URLSearchParams(badan).entries()); }
        const p = new Map([["parameter", prm], ["kueri", kueri], ["json", data], ["formulir", formulir]]);
        e.def("p", p); e.def("parameter", prm); e.def("kueri", kueri); e.def("data", data); e.def("formulir", formulir);
        try {
          let hasil = null;
          try { mesin.blokJalan(r.b, e); } catch (x) { if (x instanceof SinyalKembali) hasil = x.nilai; else throw x; }
          if (typeof hasil === "string") return kirimTeks(200, "text/plain; charset=utf-8", hasil);
          if (hasil === null || hasil === undefined) return kirimTeks(204, "text/plain; charset=utf-8", "");
          if (hasil instanceof Map || Array.isArray(hasil)) return kirimTeks(200, "application/json; charset=utf-8", JSON.stringify(keJs(hasil)));
          return kirimTeks(200, "text/plain; charset=utf-8", teks(hasil));
        } catch (x) { const pesan = x instanceof TyzError ? "Baris " + x.baris + ": " + x.message : x instanceof Lempar ? teks(x.nilai) : String(x && x.message || x); if (mesin.host.galat) mesin.host.galat(pesan); return kirimTeks(500, "application/json; charset=utf-8", JSON.stringify({ galat: pesan })); }
      }
      kirimTeks(404, "application/json; charset=utf-8", JSON.stringify({ galat: "rute tidak ditemukan" }));
    });
  });
  server.listen(s.port, () => { if (mesin.host.print) mesin.host.print("Peladen Tinyurz berjalan di http://localhost:" + s.port + "/"); });
  server.on("error", (x) => { if (mesin.host.galat) mesin.host.galat(x.code === "EADDRINUSE" ? "port " + s.port + " sudah dipakai." : x.message); });
  this.server = server;
};

/* ---------- TinyurzScript ---------- */
function simpanLokal(doc) { try { const w = doc.defaultView; return w && w.localStorage ? w.localStorage : null; } catch (e) { return null; } }
Mesin.prototype.jalanSc = function (s, env) {
  const doc = this.host.document;
  if (!doc && ["saat", "tiap", "nanti", "perintah", "ingat", "simpan", "lupa"].includes(s.k)) throw err("TinyurzScript membutuhkan halaman web (dokumen).", s.baris);
  const semua = (sel) => Array.from(doc.querySelectorAll(sel));
  const mesin = this;
  switch (s.k) {
    case "saat": {
      const els = semua(s.sel); const evt = EVT[s.ev];
      els.forEach((el) => el.addEventListener(evt, (ev) => {
        if (s.ev === "kirim") ev.preventDefault();
        const e = new Env(env); e.def("isian", el.type === "checkbox" || el.type === "radio" ? !!el.checked : String(el.value === undefined ? "" : el.value)); e.def("tombol_tekan", ev.key === undefined ? "" : String(ev.key));
        mesin.aman(() => mesin.blokJalan(s.b, e));
      }));
      return;
    }
    case "tiap": case "nanti": { const w = doc.defaultView; const f = () => { const e = new Env(env); this.aman(() => this.blokJalan(s.b, e)); }; if (s.k === "tiap") w.setInterval(f, s.ms); else w.setTimeout(f, s.ms); return; }
    case "ingat": { const st = simpanLokal(doc); let v = null, ada = false; if (st) { try { const r = st.getItem("plx:" + s.nm); if (r !== null) { v = dariJs(JSON.parse(r)); ada = true; } } catch (e) {} } else if (this.memori && Object.prototype.hasOwnProperty.call(this.memori, s.nm)) { v = dariJs(JSON.parse(this.memori[s.nm])); ada = true; } if (!ada && s.e) v = this.hitung(s.e, env); env.atur(s.nm, v); return; }
    case "simpan": { const v = JSON.stringify(keJs(env.ambil(s.nm))); const st = simpanLokal(doc); try { if (!st) throw 0; st.setItem("plx:" + s.nm, v); } catch (e) { (this.memori = this.memori || {})[s.nm] = v; } return; }
    case "lupa": { const st = simpanLokal(doc); try { if (st) st.removeItem("plx:" + s.nm); } catch (e) {} if (this.memori) delete this.memori[s.nm]; return; }
    case "perintah": {
      const els = semua(s.sel); const v = s.e ? this.hitung(s.e, env) : null; const t = v === null ? "" : teks(v);
      if (!els.length && s.nm !== "isi_daftar") return;
      for (const el of els) {
        switch (s.nm) {
          case "isi": el.textContent = t; break; case "atur": el.value = t; break; case "html": el.innerHTML = t; break;
          case "tambah": el.insertAdjacentHTML("beforeend", t); break; case "tampil": el.style.display = ""; break; case "sembunyi": el.style.display = "none"; break;
          case "fokus": el.focus(); break; case "gulir": if (el.scrollIntoView) el.scrollIntoView({ behavior: "smooth", block: "center" }); break;
          case "beri_kelas": el.classList.add(t); break; case "cabut_kelas": el.classList.remove(t); break; case "ganti_kelas": el.classList.toggle(t); break;
          case "buang": el.remove(); break; case "kosongkan": while (el.firstChild) el.removeChild(el.firstChild); break;
          case "nonaktifkan": el.disabled = true; break; case "aktifkan": el.disabled = false; break;
          case "isi_daftar": { while (el.firstChild) el.removeChild(el.firstChild); const items = Array.isArray(v) ? v : [v]; for (const it of items) { const li = doc.createElement("li"); li.textContent = teks(it); el.appendChild(li); } break; }
        }
      }
      return;
    }
  }
  throw err("pernyataan tidak dikenal: " + s.k, s.baris);
};
Mesin.prototype.aman = function (f) { try { f(); } catch (x) { this.laporGalat(x); } };
Mesin.prototype.laporGalat = function (x) {
  if (x instanceof SinyalKembali || x instanceof SinyalPutus || x instanceof SinyalLanjut) return;
  const pesan = x instanceof TyzError ? "Baris " + x.baris + ": " + x.message : x instanceof Lempar ? "galat: " + teks(x.nilai) : (x && x.message) || String(x);
  if (this.host.galat) this.host.galat(pesan); else if (typeof console !== "undefined") console.error("Tinyurz Error: " + pesan);
};

/* ---------- API ---------- */
function shebang(src) { const m = /^(?:[ \t]*\r?\n)*[ \t]*#!(\/?)([A-Za-z]+)/.exec(String(src)); if (!m) return null; const nm = m[2].toLowerCase(); if (nm === "tinyurzscript") return "sc"; if (nm === "tinyurz") return m[1] === "/" ? "mandiri" : "sc"; return null; }
function jalankan(src, host) {
  host = host || {}; let jenis = host.jenis || shebang(src) || "mandiri";
  try {
    const prog = urai(src, jenis); const m = new Mesin(host, jenis); m.dalam = 0;
    try { m.blokJalan(prog, m.global); }
    catch (x) { if (x instanceof SinyalKeluar) return { code: x.kode }; if (x instanceof SinyalKembali) return { code: 0 }; if (x instanceof Lempar) return { code: 1, error: "galat tidak tertangani: " + teks(x.nilai) }; throw x; }
    return { code: 0, mesin: m };
  } catch (x) {
    if (x instanceof TyzError) return { code: 1, error: "Baris " + x.baris + ": " + x.message };
    if (x instanceof SinyalPutus || x instanceof SinyalLanjut) return { code: 1, error: "'putus' dan 'lanjut' hanya boleh di dalam perulangan." };
    if (x instanceof RangeError) return { code: 1, error: "rekursi terlalu dalam." };
    return { code: 1, error: "kesalahan internal: " + ((x && x.message) || x) };
  }
}
function periksa(src) { try { urai(src, shebang(src) || "mandiri"); return null; } catch (x) { if (x instanceof TyzError) return "Baris " + x.baris + ": " + x.message; throw x; } }
function sesi(host) {
  const m = new Mesin(host || {}, "mandiri");
  return { eval(src) { try { const prog = urai(src, "mandiri"); if (prog.length === 1 && prog[0].k === "ekspr") { const v = m.hitung(prog[0].e, m.global); return { ok: true, nilai: v, ada: v !== null && v !== undefined }; } m.blokJalan(prog, m.global); return { ok: true, ada: false }; } catch (x) { if (x instanceof TyzError) return { ok: false, error: "Baris " + x.baris + ": " + x.message }; if (x instanceof Lempar) return { ok: false, error: "galat: " + teks(x.nilai) }; if (x instanceof SinyalKeluar) return { ok: true, keluar: x.kode }; return { ok: false, error: String((x && x.message) || x) }; } }, reset() { const b = new Mesin(host || {}, "mandiri"); m.global = b.global; } };
}

/* ---------- pemuat halaman web ---------- */
function bootBrowser() {
  if (typeof document === "undefined" || typeof window === "undefined") return;
  let kotak = null;
  const tampil = (msg) => {
    if (!kotak) { kotak = document.createElement("div"); kotak.setAttribute("role", "alert"); kotak.style.cssText = "position:fixed;left:8px;right:8px;bottom:8px;z-index:99999;background:#7f1d1d;color:#fff;padding:10px 14px;border-radius:8px;font:14px/1.4 system-ui,sans-serif;white-space:pre-wrap"; document.body.appendChild(kotak); }
    kotak.textContent = "Tinyurz Error: " + msg;
  };
  const muat = (el) => { const src = el.getAttribute("src"); if (!src) return Promise.resolve(el.textContent); return fetch(src).then((r) => { if (!r.ok) throw new Error("gagal memuat " + src + " (" + r.status + ")"); return r.text(); }); };
  const mulai = () => {
    const daftar = Array.prototype.slice.call(document.querySelectorAll('script[type="text/tinyurz"]')); let rantai = Promise.resolve();
    daftar.forEach((el) => { rantai = rantai.then(() => muat(el)).then((kode) => { const r = jalankan(kode, { jenis: "sc", document, galat: tampil, batasLangkah: 0 }); if (r && r.error) tampil(r.error); }).catch((e) => tampil((e && e.message) || String(e))); });
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mulai); else mulai();
}
function pustaka() { const m = new Mesin({}, "mandiri"); const fn = [], mo = {}; for (const [k, v] of m.global.v) { if (v && v.modul) mo[k] = Object.keys(v.o); else if (typeof v === "function") fn.push(k); } return { teks: Object.keys(M_TEKS), daftar: Object.keys(M_DAFTAR), kamus: Object.keys(M_KAMUS), angka: Object.keys(M_ANGKA), fungsi: fn, modul: mo }; }
const api = { VERSI, pustaka, jalankan, periksa, sesi, teks, tipe, urai, shebang, MODUL: MODUL_TYZ.slice(), FUNGSI_LANJUT: FUNGSI_LANJUT.slice(), KATA_INTI: KATA_INTI.slice(), TyzError };
if (typeof window !== "undefined" && typeof document !== "undefined") bootBrowser();
return api;
});
