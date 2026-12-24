const PlexityCore = (function () {
"use strict";
const VERSION = "11 DF5";
const MAX_DEPTH = 5000;
const KEYWORD_DOCS = {"tulis": "Cetak ke layar: tulis \"Halo {nama}\"", "jika": "Percabangan: jika x > 1 { ... }", "lain": "Cabang lain: lain { ... } atau lain jika ...", "pilih": "Pilih nilai: pilih x { kasus 1 { ... } bawaan { ... } }", "kasus": "Satu cabang di dalam 'pilih' (boleh banyak nilai: kasus 1, 2)", "bawaan": "Cabang cadangan di dalam 'pilih'", "selama": "Ulangi selama kondisi benar", "ulang": "Ulang N kali: ulang 3 { } atau ulang i = 1 sampai 5 { }", "sampai": "Batas akhir pada 'ulang i = a sampai b'", "langkah": "Loncatan pada 'ulang': ulang i = 10 sampai 0 langkah -2", "untuk": "Ulangi isi daftar/teks/kamus: untuk x dalam data { }", "dalam": "Penghubung 'untuk' dan operator keanggotaan: 3 dalam [1,2,3]", "putus": "Hentikan perulangan", "lanjut": "Lompat ke iterasi berikutnya", "fungsi": "Buat fungsi (boleh dipanggil sebelum ditulis): fungsi sapa(nama = \"dunia\") { }", "kembali": "Kembalikan nilai dari fungsi", "coba": "Jalankan blok yang mungkin gagal", "tangkap": "Tangani error dari 'coba': tangkap e { }", "lempar": "Buat error sendiri: lempar \"pesan\"", "ambil": "Muat file .pxy lain: ambil \"alat.pxy\"", "benar": "Nilai logika benar", "salah": "Nilai logika salah", "kosong": "Nilai kosong", "dan": "Operator logika DAN", "atau": "Operator logika ATAU", "tidak": "Operator logika TIDAK", "lewati": "Tidak melakukan apa-apa (pengisi blok kosong)", "pastikan": "Periksa syarat: pastikan x > 0, \"x harus positif\"", "akhirnya": "Blok yang selalu jalan setelah coba/tangkap: akhirnya { }", "kelas": "Buat kelas: kelas Hewan turunan Induk { fungsi bangun(nama) { ini.nama = nama } }", "turunan": "Mewarisi kelas lain pada 'kelas'", "adalah": "Sama dengan (==): x adalah kosong", "bukan": "Tidak sama dengan (!=): x bukan kosong", "hasilkan": "Kumpulkan nilai ke daftar hasil fungsi: hasilkan x", "serentak": "Fungsi serentak (async): serentak fungsi ambil_data() { }", "tunggu": "Tunggu hasil fungsi serentak: hasil = tunggu ambil_data()", "dengan": "Blok yang menutup sumber otomatis: dengan buka(\"a.txt\") sebagai f { }", "sebagai": "Memberi nama pada 'dengan'", "tetap": "Konstanta yang tidak bisa diubah: tetap PI2 = 6.28", "uji": "Blok uji otomatis: uji \"nama\" { pastikan 1 + 1 adalah 2 }"};
const SOFT_DOCS = {"akhir": "Penutup blok tanpa kurung kurawal: jika x > 5 ... akhir", "hapuskan": "Hapus (del): hapuskan x, hapuskan daftar[0], hapuskan kamus[\"a\"]", "umum": "Variabel global (global): umum total, di dalam fungsi", "luar": "Variabel fungsi pembungkus (nonlocal): luar hitung", "dari": "Ambil sebagian berkas (from): dari \"alat.pxy\" ambil sapa, pamit", "lambda": "Fungsi kecil gaya Python: lambda x, y => x + y", "ataujika": "Sama dengan 'lain jika' (elif): ataujika kondisi { }", "sukses": "Blok try-else: jalan jika 'coba' tidak error: sukses { }", "hasilkan_dari": "Hasilkan semua isi (yield from): hasilkan_dari daftar", "ketika": "Peristiwa di halaman web: ketika klik \"#tombol\" { ... }, juga ketika setiap 1000 { ... } dan ketika setelah 2000 { ... }", "cetak": "Fungsi cetak (print): cetak(\"halo\", 5)", "adalah bukan": "Bukan sama dengan (is not): x adalah bukan kosong"};
const KEYWORDS = new Set(Object.keys(KEYWORD_DOCS));
const ASSIGN_OPS = new Set(["=", "+=", "-=", "*=", "/=", "%=", "//=", "**=", "??="]);
const TWO_CHAR_ARITH = new Set(["+=", "-=", "*=", "/=", "%=", "**", "//"]);

class PlexityError extends Error {
  constructor(message, line) {
    super(line ? "Baris " + line + ": " + message : message);
    this.name = "PlexityError";
    this.raw = message;
    this.line = line || null;
  }
}
class Janji { constructor(p) { this.p = p; } }
class ReturnSignal { constructor(v) { this.value = v; } }
class BreakSignal {}
class ContinueSignal {}
class ExitSignal { constructor(c) { this.code = c; } }
class StopSignal {}

// ---------------- Lexer ----------------
const isLetter = (c) => /\p{L}/u.test(c);
const isAlnum = (c) => /[\p{L}\p{N}]/u.test(c);
const isDigit = (c) => c >= "0" && c <= "9";

class Lexer {
  constructor(src, line) { this.src = src; this.i = 0; this.line = line || 1; this.col = 1; this.atBol = true; this.lineStart = 0; this.curInd = 0; this.firstTok = false; }
  advance() {
    const ch = this.src[this.i++];
    if (ch === "\n") { this.line++; this.col = 1; } else { this.col++; }
    return ch;
  }
  tok(type, value, line, col) { const bol = this.firstTok; this.firstTok = false; return { type, value, line, col, ind: this.curInd, bol }; }
  tokens() {
    const out = [], src = this.src, n = src.length;
    while (this.i < n) {
      const c = src[this.i];
      if (this.atBol && c !== " " && c !== "\t" && c !== "\r" && c !== "\n") { let w = 0; for (let k = this.lineStart; k < this.i; k++) w += src[k] === "\t" ? 4 : 1; this.curInd = w; this.atBol = false; this.firstTok = true; }
      if (c === " " || c === "\t" || c === "\r") { this.advance(); }
      else if (c === "\n" || c === ";") { out.push(this.tok("NEWLINE", "\n", this.line, this.col)); this.advance(); if (c === "\n") { this.atBol = true; this.lineStart = this.i; } }
      else if (c === "#") { while (this.i < n && src[this.i] !== "\n") this.advance(); }
      else if (isDigit(c)) { out.push(this.number()); }
      else if ((c === "r" || c === "R") && (src[this.i + 1] === '"' || src[this.i + 1] === "'")) { out.push(this.rawString()); }
      else if (isLetter(c) || c === "_") { out.push(this.identifier()); }
      else if (c === '"' || c === "'") { out.push(this.string(c)); }
      else if ("+-*/%".includes(c)) {
        const line = this.line, col = this.col;
        this.advance();
        const nxt = this.i < n ? src[this.i] : "";
        if ((c + nxt === "//" || c + nxt === "**") && src[this.i + 1] === "=") { this.advance(); this.advance(); out.push(this.tok("OP", c + nxt + "=", line, col)); }
        else if (TWO_CHAR_ARITH.has(c + nxt)) { this.advance(); out.push(this.tok("OP", c + nxt, line, col)); }
        else out.push(this.tok("OP", c, line, col));
      }
      else if (c === "?") {
        const line = this.line, col = this.col; this.advance();
        if (src[this.i] === "?") { this.advance(); if (src[this.i] === "=") { this.advance(); out.push(this.tok("OP", "??=", line, col)); } else out.push(this.tok("OP", "??", line, col)); }
        else if (src[this.i] === ".") { this.advance(); out.push(this.tok("OP", "?.", line, col)); }
        else throw new PlexityError("karakter '?' tidak dikenal. Gunakan '??' atau '?.'.", line);
      }
      else if (c === ":" && src[this.i + 1] === "=") { const line = this.line, col = this.col; this.advance(); this.advance(); out.push(this.tok("OP", ":=", line, col)); }
      else if (c === "|" && src[this.i + 1] === ">") { const line = this.line, col = this.col; this.advance(); this.advance(); out.push(this.tok("OP", "|>", line, col)); }
      else if ("&|^~@".includes(c)) { out.push(this.tok("OP", c, this.line, this.col)); this.advance(); }
      else if ((c === "<" || c === ">") && src[this.i + 1] === c) {
        const line = this.line, col = this.col; this.advance(); this.advance(); out.push(this.tok("OP", c + c, line, col));
      }
      else if (c === "." && src[this.i + 1] === ".") { const line = this.line, col = this.col; this.advance(); this.advance(); out.push(this.tok("OP", "..", line, col)); }
      else if ("(){}[],.:".includes(c)) { out.push(this.tok("OP", c, this.line, this.col)); this.advance(); }
      else if (c === "=") {
        const line = this.line, col = this.col;
        this.advance();
        if (this.i < n && src[this.i] === "=") { this.advance(); out.push(this.tok("OP", "==", line, col)); }
        else if (this.i < n && src[this.i] === ">") { this.advance(); out.push(this.tok("OP", "=>", line, col)); }
        else out.push(this.tok("OP", "=", line, col));
      }
      else if (c === "<" || c === ">" || c === "!") {
        const line = this.line, col = this.col;
        this.advance();
        if (this.i < n && src[this.i] === "=") { this.advance(); out.push(this.tok("OP", c + "=", line, col)); }
        else if (c === "!") throw new PlexityError("operator '!' tidak dikenal. Gunakan 'tidak'.", line);
        else out.push(this.tok("OP", c, line, col));
      }
      else throw new PlexityError("karakter '" + c + "' tidak dikenal (kolom " + this.col + ").", this.line);
    }
    out.push(this.tok("EOF", null, this.line, this.col));
    return out;
  }
  number() {
    const line = this.line, col = this.col, src = this.src, start = this.i;
    if (src[this.i] === "0" && /[xXbBoO]/.test(src[this.i + 1] || "")) {
      const kind = src[this.i + 1].toLowerCase(), re = kind === "x" ? /[0-9a-fA-F_]/ : kind === "b" ? /[01_]/ : /[0-7_]/;
      this.advance(); this.advance();
      const s0 = this.i;
      while (this.i < src.length && re.test(src[this.i])) this.advance();
      const digits = src.slice(s0, this.i).replace(/_/g, "");
      if (!digits) throw new PlexityError("angka " + (kind === "x" ? "heksadesimal" : kind === "b" ? "biner" : "oktal") + " tidak lengkap.", line);
      return this.tok("NUMBER", Number("0" + kind + digits), line, col);
    }
    const digs = () => { while (this.i < src.length && (isDigit(src[this.i]) || (src[this.i] === "_" && isDigit(src[this.i + 1] || "")))) this.advance(); };
    digs();
    if (this.i + 1 < src.length && src[this.i] === "." && isDigit(src[this.i + 1])) { this.advance(); digs(); }
    if (/[eE]/.test(src[this.i] || "") && (isDigit(src[this.i + 1] || "") || (/[+-]/.test(src[this.i + 1] || "") && isDigit(src[this.i + 2] || "")))) {
      this.advance(); if (/[+-]/.test(src[this.i])) this.advance(); digs();
    }
    return this.tok("NUMBER", Number(src.slice(start, this.i).replace(/_/g, "")), line, col);
  }
  identifier() {
    const line = this.line, col = this.col, start = this.i;
    while (this.i < this.src.length && (isAlnum(this.src[this.i]) || this.src[this.i] === "_")) this.advance();
    const text = this.src.slice(start, this.i);
    return this.tok(KEYWORDS.has(text) ? "KEYWORD" : "IDENT", text, line, col);
  }
  rawString() {
    const line = this.line, col = this.col;
    this.advance();
    const quote = this.src[this.i], triple = this.src.startsWith(quote + quote + quote, this.i);
    this.advance(); if (triple) { this.advance(); this.advance(); }
    if (triple) { if (this.src[this.i] === "\r") this.advance(); if (this.src[this.i] === "\n") this.advance(); }
    const chars = [], end = triple ? quote + quote + quote : quote;
    while (this.i < this.src.length && !this.src.startsWith(end, this.i)) {
      const ch = this.advance();
      if (!triple && ch === "\n") throw new PlexityError("teks mentah r\"...\" tidak ditutup pada baris yang sama. Untuk beberapa baris pakai r\"\"\"...\"\"\".", line);
      chars.push(ch === "{" ? "\x01" : ch === "}" ? "\x02" : ch);
    }
    if (this.i >= this.src.length) throw new PlexityError("teks mentah tidak ditutup dengan " + end + ".", line);
    for (let q = 0; q < end.length; q++) this.advance();
    return this.tok("STRING", chars.join(""), line, col);
  }

  string(quote) {
    const line = this.line, col = this.col;
    const triple = this.src.startsWith(quote + quote + quote, this.i);
    this.advance();
    if (triple) { this.advance(); this.advance(); }
    const chars = [];
    const esc = { n: "\n", t: "\t", "\\": "\\", '"': '"', "'": "'", "{": "\x01", "}": "\x02" };
    const atEnd = () => triple ? this.src.startsWith(quote + quote + quote, this.i) : this.src[this.i] === quote;
    while (this.i < this.src.length && !atEnd()) {
      const c = this.advance();
      if (c === "\\") {
        if (this.i >= this.src.length) break;
        const e = this.advance();
        chars.push(Object.prototype.hasOwnProperty.call(esc, e) ? esc[e] : e);
      } else chars.push(c);
    }
    if (this.i >= this.src.length) throw new PlexityError("teks tidak ditutup dengan " + (triple ? quote + quote + quote : quote) + ".", line);
    this.advance();
    if (triple) { this.advance(); this.advance(); }
    return this.tok("STRING", chars.join(""), line, col);
  }
}

// ---------------- Parser ----------------
function tailReturn(stmts) {
  const last = stmts[stmts.length - 1];
  if (!last) return;
  if (last.type === "ExprStmt") stmts[stmts.length - 1] = { type: "Return", value: last.expr, line: last.line };
  else if (last.type === "If") { tailReturn(last.thenBranch); if (last.elseBranch) tailReturn(last.elseBranch); }
  else if (last.type === "Switch") { for (const c of last.cases) tailReturn(c[1]); if (last.def) tailReturn(last.def); }
}
function hasYield(n) {
  if (!n || typeof n !== "object") return false;
  if (Array.isArray(n)) return n.some(hasYield);
  if (n.type === "Yield") return true;
  if (n.type === "Function" || n.type === "Lambda") return false;
  for (const k in n) { if (k === "line") continue; const v = n[k]; if (v && typeof v === "object" && hasYield(v)) return true; }
  return false;
}
class Parser {
  constructor(tokens) { this.tokens = tokens; this.pos = 0; this.hdrInd = 0; this.endKind = "brace"; }
  get current() { return this.tokens[this.pos]; }
  peek(o) { return this.tokens[Math.min(this.pos + (o === undefined ? 1 : o), this.tokens.length - 1)]; }
  advance() { const t = this.current; if (t.type !== "EOF") this.pos++; return t; }
  isOp(...v) { return this.current.type === "OP" && v.includes(this.current.value); }
  isKw(...v) { return this.current.type === "KEYWORD" && v.includes(this.current.value); }
  skipSep() { while (this.current.type === "NEWLINE") this.advance(); }
  found() { const t = this.current; return t.type === "EOF" ? "akhir file" : (t.type === "NEWLINE" ? "akhir baris" : t.value); }
  expectOp(v, msg) {
    if (!this.isOp(v)) throw new PlexityError(msg || "diharapkan '" + v + "', ditemukan '" + this.found() + "'.", this.current.line);
    return this.advance();
  }
  expectKw(v) {
    if (!this.isKw(v)) throw new PlexityError("diharapkan '" + v + "', ditemukan '" + this.found() + "'.", this.current.line);
    return this.advance();
  }
  expectIdent(what) {
    if (this.current.type !== "IDENT") throw new PlexityError(what + " tidak valid.", this.current.line);
    return this.advance().value;
  }
  strayEnds() { for (;;) { this.skipSep(); if (this.softEnd()) this.advance(); else return; } }
  parse() {
    const out = [];
    this.strayEnds();
    while (this.current.type !== "EOF") { out.push(this.statement()); this.strayEnds(); }
    return out;
  }
  braceBlock() {
    this.skipSep();
    this.expectOp("{", "blok harus dibuka dengan '{'.");
    const body = [];
    this.skipSep();
    this.strayEnds();
    while (this.current.type !== "EOF" && !this.isOp("}")) { body.push(this.statement()); this.strayEnds(); }
    this.expectOp("}", "blok belum ditutup dengan '}'.");
    this.endKind = "brace";
    return body;
  }
  softEnd() { const t = this.current; if (!(t.type === "IDENT" && t.value === "akhir")) return false; const n = this.peek(); return n.type === "NEWLINE" || n.type === "EOF" || (n.type === "OP" && (n.value === "}" || n.value === ";")); }
  alignedAfter(kind, hi) { return (kind !== "indent" && kind !== "same") || !this.current.bol || (this.current.ind | 0) === hi; }
  block() {
    const hi = this.hdrInd | 0, hadNl = this.current.type === "NEWLINE";
    this.skipSep();
    if (this.isOp("{") && (!hadNl || !this.current.bol || (this.current.ind | 0) <= hi)) return this.braceBlock();
    const t0 = this.current, line = t0.line;
    if (t0.type !== "EOF" && !this.isOp("}")) {
      if (hadNl && t0.bol && (t0.ind | 0) > hi) {
        const body = [];
        for (;;) {
          this.skipSep();
          const t = this.current;
          if (t.type === "EOF" || this.isOp("}") || (t.bol && (t.ind | 0) <= hi)) break;
          if (this.softEnd()) { this.advance(); continue; }
          body.push(this.statement());
        }
        if (this.softEnd() && (this.current.ind | 0) === hi) { this.advance(); this.endKind = "akhir"; } else this.endKind = "indent";
        return body;
      }
      if (!hadNl || !t0.bol) {
        const body = [];
        if (this.softEnd()) { this.advance(); this.endKind = "akhir"; return body; }
        body.push(this.statement());
        while (this.current.type === "NEWLINE" && this.peek().type !== "NEWLINE" && this.peek().type !== "EOF" && this.peek().line === this.current.line) { this.advance(); if (this.softEnd()) break; body.push(this.statement()); }
        if (this.softEnd() && this.tokens[this.pos - 1] && this.current.line === this.tokens[this.pos - 1].line) { this.advance(); this.endKind = "akhir"; } else this.endKind = "same";
        return body;
      }
    }
    const body = [];
    for (;;) {
      this.skipSep();
      if (this.current.type === "EOF" || this.isOp("}")) throw new PlexityError("blok belum ditutup: menjoroklah isi blok, atau tambahkan 'akhir' (atau pakai { }).", line);
      if (this.softEnd()) { this.advance(); this.endKind = "akhir"; return body; }
      if (this.isKw("lain", "tangkap", "akhirnya")) { this.endKind = "lain"; return body; }
      body.push(this.statement());
    }
  }
  decoratedStmt() {
    const decos = [], line = this.current.line;
    while (this.isOp("@")) { this.advance(); decos.push(this.postfix()); this.skipSep(); }
    if (!this.isKw("fungsi") && !this.isKw("serentak")) throw new PlexityError("dekorator '@' harus diikuti 'fungsi'.", line);
    const fn = this.statement();
    return { type: "Decorated", decos, fn, line };
  }
  statement() {
    const tok = this.current;
    this.hdrInd = tok.ind | 0;
    if (tok.type === "OP" && tok.value === "@") return this.decoratedStmt();
    if (tok.type === "KEYWORD") {
      switch (tok.value) {
        case "tulis": return this.printStmt();
        case "jika": return this.ifStmt();
        case "selama": return this.whileStmt();
        case "ulang": return this.repeatStmt();
        case "untuk": return this.foreachStmt();
        case "fungsi": return this.functionStmt();
        case "kembali": return this.returnStmt();
        case "coba": return this.tryStmt();
        case "lempar": { const line = this.advance().line; return { type: "Throw", value: this.expression(), line }; }
        case "ambil": { const line = this.advance().line; return { type: "Import", path: this.expression(), line }; }
        case "pilih": return this.switchStmt();
        case "kelas": return this.classStmt();
        case "serentak": {
          this.advance();
          if (!this.isKw("fungsi")) throw new PlexityError("setelah 'serentak' harus ada 'fungsi'.", this.current.line);
          const af = this.functionStmt(); af.isAsync = true; return af;
        }
        case "dengan": {
          const wl = this.advance().line;
          const resource = this.expression();
          let wname = null;
          if (this.isKw("sebagai")) { this.advance(); wname = this.expectIdent("nama setelah 'sebagai'"); }
          return { type: "With", resource, name: wname, body: this.block(), line: wl };
        }
        case "hasilkan": { const yl = this.advance().line; return { type: "Yield", value: this.expression(), line: yl }; }
        case "tetap": {
          const line = this.advance().line;
          const name = this.expectIdent("nama setelah 'tetap'");
          this.expectOp("=", "'tetap' membutuhkan '=' dan nilai: tetap PI2 = 6.28");
          return { type: "Const", name, value: this.expression(), line };
        }
        case "uji": {
          const line = this.advance().line;
          const title = this.expression();
          return { type: "Test", title, body: this.block(), line };
        }
        case "lewati": this.advance(); return { type: "Pass", line: tok.line };
        case "pastikan": {
          const line = this.advance().line;
          const cond = this.expression();
          let msg = null;
          if (this.isOp(",")) { this.advance(); msg = this.expression(); }
          return { type: "Assert", cond, msg, line };
        }
        case "putus": this.advance(); return { type: "Break", line: tok.line };
        case "lanjut": this.advance(); return { type: "Continue", line: tok.line };
      }
    }
    if (tok.type === "IDENT") { const sk = this.softStmt(tok); if (sk) return sk; }
    let starFirst = false;
    if (tok.type === "OP" && tok.value === "*") { this.advance(); starFirst = true; }
    const expr0 = this.expression();
    const expr = starFirst ? { type: "Starred", target: expr0 } : expr0;
    if (starFirst && !this.isOp(",")) throw new PlexityError("'*nama' hanya boleh dipakai pada penugasan banyak, misalnya *a, b = daftar.", tok.line);
    if (this.isOp(",") && (expr.type === "Variable" || expr.type === "Starred" || expr.type === "Index" || (expr.type === "MethodCall" && !expr.hasParens))) {
      const targets = [expr];
      while (this.isOp(",")) {
        this.advance();
        let star = false;
        if (this.isOp("*")) { this.advance(); star = true; }
        let t = this.expression();
        if (!(t.type === "Variable" || t.type === "Index" || (t.type === "MethodCall" && !t.hasParens))) throw new PlexityError("sisi kiri '=' harus berupa variabel atau indeks.", tok.line);
        if (star) t = { type: "Starred", target: t };
        targets.push(t);
      }
      if (targets.filter((q) => q.type === "Starred").length > 1) throw new PlexityError("hanya boleh ada satu '*' pada penugasan banyak.", tok.line);
      this.expectOp("=", "penugasan banyak membutuhkan '=' setelah daftar variabel.");
      const values = [this.expression()];
      while (this.isOp(",")) { this.advance(); values.push(this.expression()); }
      return { type: "MultiAssign", targets, values, line: tok.line };
    }
    if (expr.type === "ListLiteral" && this.isOp("=") && expr.elements.length && expr.elements.every((e) => e.type === "Variable" || (e.type === "Spread" && e.value.type === "Variable"))) {
      const targets = expr.elements.map((e) => (e.type === "Spread" ? { type: "Starred", target: e.value } : e));
      if (targets.filter((q) => q.type === "Starred").length > 1) throw new PlexityError("hanya boleh ada satu '*' pada penugasan banyak.", tok.line);
      this.advance();
      return { type: "MultiAssign", targets, values: [this.expression()], line: tok.line };
    }
    if (this.current.type === "OP" && ASSIGN_OPS.has(this.current.value)) {
      const op = this.advance().value;
      let value = this.expression();
      if (op === "??=" && expr.type === "Index") return { type: "SetIndexDefault", target: expr.target, index: expr.index, value, line: tok.line };
      if (op !== "=") value = { type: "Binary", left: expr, op: op.slice(0, -1), right: value, line: tok.line };
      if (expr.type === "Variable") return { type: "Assign", name: expr.name, value, line: tok.line };
      if (expr.type === "Slice") {
        if (expr.step) throw new PlexityError("mengganti potongan tidak mendukung langkah.", tok.line);
        return { type: "SetSlice", target: expr.target, start: expr.start, end: expr.end, value, line: tok.line };
      }
      if (expr.type === "Index") return { type: "SetIndex", target: expr.target, index: expr.index, value, line: tok.line };
      if (expr.type === "MethodCall" && !expr.hasParens)
        return { type: "SetIndex", target: expr.target, index: { type: "String", value: expr.name, line: tok.line }, value, line: tok.line };
      throw new PlexityError("sisi kiri '=' harus berupa variabel atau indeks.", tok.line);
    }
    return { type: "ExprStmt", expr, line: tok.line };
  }
  printStmt() {
    const line = this.advance().line, values = [];
    let sep = null, endv = null;
    if (this.current.type !== "NEWLINE" && this.current.type !== "EOF" && !this.isOp("}")) {
      const optName = () => (this.current.type === "IDENT" && (this.current.value === "pisah" || this.current.value === "akhir") && this.peek().type === "OP" && this.peek().value === "=") ? this.current.value : null;
      if (!optName()) values.push(this.expression());
      while (this.isOp(",")) {
        this.advance();
        if (optName()) break;
        values.push(this.expression());
      }
      for (let nm = optName(); nm; nm = optName()) {
        this.advance(); this.advance();
        const val = this.expression();
        if (nm === "pisah") sep = val; else endv = val;
        if (this.isOp(",")) this.advance(); else break;
      }
    }
    return { type: "Print", values, sep, end: endv, line };
  }
  softAhead(word) { const t = this.current; if (!(t.type === "IDENT" && t.value === word)) return false; const n = this.peek(); if (n.type === "OP" && ["=", "(", ".", ",", "[", "+=", "-=", "*=", "/=", ")", "}"].includes(n.value)) return false; return n.type !== "NEWLINE" && n.type !== "EOF"; }
  softStmt(tok) {
    const nx = this.peek(), line = tok.line;
    const sameLine = nx.type !== "NEWLINE" && nx.type !== "EOF";
    if (!sameLine) return null;
    if (tok.value === "hapuskan" && nx.type === "IDENT") {
      this.advance();
      const targets = [];
      const one = () => { const t = this.expression(); if (!(t.type === "Variable" || t.type === "Index" || t.type === "Slice" || (t.type === "MethodCall" && !t.hasParens))) throw new PlexityError("'hapuskan' membutuhkan variabel, indeks, atau kunci: hapuskan data[\"a\"].", line); targets.push(t); };
      one(); while (this.isOp(",")) { this.advance(); one(); }
      return { type: "Del", targets, line };
    }
    if ((tok.value === "umum" || tok.value === "luar") && nx.type === "IDENT") {
      this.advance();
      const names = [this.expectIdent("nama variabel setelah '" + tok.value + "'")];
      while (this.isOp(",")) { this.advance(); names.push(this.expectIdent("nama variabel")); }
      return { type: "Scope", kind: tok.value, names, line };
    }
    if (tok.value === "dari" && nx.type === "STRING") {
      this.advance();
      const path = this.expression();
      this.expectKw("ambil");
      const names = [this.expectIdent("nama setelah 'ambil'")];
      while (this.isOp(",")) { this.advance(); names.push(this.expectIdent("nama berikutnya")); }
      return { type: "FromImport", path, names, line };
    }
    if (tok.value === "ketika" && nx.type === "IDENT") {
      const EV = ["klik", "dobel_klik", "ketik", "ubah", "kirim", "tekan", "lepas", "masuk", "keluar", "fokus", "kabur"], word = nx.value;
      const mk = (name, args) => ({ type: "ExprStmt", expr: { type: "MethodCall", target: { type: "Variable", name: "dom", line }, name, args, hasParens: true, opt: false, line }, line });
      const fn = (body) => ({ type: "FuncExpr", name: "<fungsi>", params: [["info", { type: "Null", line }, false, false], ["isian", { type: "Null", line }, false, false], ["tombol_tekan", { type: "Null", line }, false, false]], body, line, isGen: false });
      this.advance(); this.advance();
      if (word === "setiap" || word === "setelah") { const ms = this.expression(); const body = this.block(); return mk(word === "setiap" ? "ulang" : "tunda", [ms, fn(body)]); }
      if (!EV.includes(word)) throw new PlexityError("peristiwa '" + word + "' tidak dikenal setelah 'ketika'. Pilihan: " + EV.join(", ") + ", setiap, setelah.", line);
      const sel = this.expression(); const body = this.block();
      return mk("saat", [sel, { type: "String", value: word, line }, fn(body)]);
    }
    if (tok.value === "hasilkan_dari" && (nx.type !== "OP" || nx.value === "[" )) { this.advance(); return { type: "YieldFrom", value: this.expression(), line }; }
    return null;
  }
  lambdaKwAhead() {
    const t = this.tokens; let j = this.pos + 1;
    const isOp = (k, v) => t[k] && t[k].type === "OP" && t[k].value === v;
    if (isOp(j, "=>")) return true;
    for (;;) { if (!t[j] || t[j].type !== "IDENT") return false; j++; if (isOp(j, ",")) { j++; continue; } return isOp(j, "=>"); }
  }
  ifStmt() { return this.ifTail(this.advance().line); }
  ifTail(line) {
    const hi = this.hdrInd | 0;
    const condition = this.expression();
    if (this.current.type === "IDENT" && this.current.value === "maka") this.advance();
    this.hdrInd = hi;
    const thenBranch = this.block();
    const thenEnd = this.endKind;
    this.skipSep();
    let elseBranch = null;
    if (thenEnd === "akhir") { /* blok ditutup 'akhir': tidak ada cabang lain */ }
    else if (this.isKw("lain") && this.alignedAfter(thenEnd, hi)) {
      const lt = this.advance();
      if (this.isKw("jika")) { const jl = this.advance().line; this.hdrInd = lt.ind | 0; elseBranch = [this.ifTail(jl)]; }
      else { this.hdrInd = lt.ind | 0; elseBranch = this.block(); }
    } else if (this.isKw("atau") && this.peek().type === "KEYWORD" && this.peek().value === "jika" && this.alignedAfter(thenEnd, hi)) {
      const lt = this.advance(); const jl = this.advance().line; this.hdrInd = lt.ind | 0;
      elseBranch = [this.ifTail(jl)];
    } else if (this.softAhead("ataujika") && this.alignedAfter(thenEnd, hi)) {
      const lt = this.advance(); this.hdrInd = lt.ind | 0;
      elseBranch = [this.ifTail(lt.line)];
    }
    return { type: "If", condition, thenBranch, elseBranch, line };
  }
  whileStmt() { const hi = this.hdrInd | 0; return this.withElse(this._whileStmt(), hi); }
  withElse(node, hi) { if (this.endKind === "akhir") return node; const kind = this.endKind; this.skipSep(); if (this.isKw("lain") && this.alignedAfter(kind, hi)) { const lt = this.advance(); this.hdrInd = lt.ind | 0; node.elseBody = this.block(); } return node; }
  _whileStmt() { const line = this.advance().line; const condition = this.expression(); return { type: "While", condition, body: this.block(), line }; }
  repeatStmt() { const hi = this.hdrInd | 0; return this.withElse(this._repeatStmt(), hi); }
  _repeatStmt() {
    const line = this.advance().line;
    if (this.current.type === "IDENT" && this.peek().type === "OP" && this.peek().value === "=") {
      const name = this.advance().value; this.advance();
      const start = this.expression();
      this.expectKw("sampai");
      const end = this.expression();
      let step = null;
      if (this.isKw("langkah")) { this.advance(); step = this.expression(); }
      return { type: "For", name, start, end, step, body: this.block(), line };
    }
    const count = this.expression();
    if (this.current.type === "IDENT" && this.current.value === "kali" && (this.peek().type === "NEWLINE" || this.peek().type === "EOF" || this.peek().type === "KEYWORD" || (this.peek().type === "OP" && this.peek().value === "{"))) this.advance();
    return { type: "Repeat", count, body: this.block(), line };
  }
  foreachStmt() { const hi = this.hdrInd | 0; return this.withElse(this._foreachStmt(), hi); }
  _foreachStmt() {
    const line = this.advance().line;
    const names = [this.expectIdent("nama variabel setelah 'untuk'")];
    while (this.isOp(",")) { this.advance(); names.push(this.expectIdent("nama variabel")); }
    if (names.length > 2) throw new PlexityError("'untuk' maksimal memakai dua variabel.", line);
    this.expectKw("dalam");
    const iterable = this.expression();
    return { type: "ForEach", names, iterable, body: this.block(), line };
  }
  functionStmt() {
    const hi = this.hdrInd | 0;
    const line = this.advance().line;
    const name = this.isOp("(") ? "<fungsi>" : this.expectIdent("nama fungsi");
    this.expectOp("(", "diharapkan '(' setelah nama fungsi.");
    const params = [];
    let seenDefault = false;
    this.skipSep();
    if (!this.isOp(")")) {
      for (;;) {
        this.skipSep();
        let isRest = false;
        let isKwRest = false;
        if (this.isOp("*")) { this.advance(); isRest = true; }
        else if (this.isOp("**")) { this.advance(); isKwRest = true; }
        const pname = this.expectIdent("nama parameter");
        let def = null;
        if (isRest || isKwRest) { if (this.isOp("=")) throw new PlexityError("parameter '*" + pname + "' tidak boleh punya nilai awal.", line); }
        else if (this.isOp("=")) { this.advance(); def = this.expression(); seenDefault = true; }
        else if (seenDefault) throw new PlexityError("parameter tanpa nilai awal tidak boleh setelah yang punya nilai awal.", line);
        params.push([pname, def, isRest, isKwRest]);
        this.skipSep();
        if (!this.isOp(",")) break;
        this.advance();
        if (isKwRest || (isRest && !this.isOp("**"))) throw new PlexityError("parameter '" + (isKwRest ? "**" : "*") + pname + "' harus yang terakhir.", line);
      }
    }
    this.expectOp(")", "daftar parameter belum ditutup dengan ')'.");
    if (this.isOp("=")) { this.advance(); const ex = this.expression(); this.endKind = "same"; const rb = [{ type: "Return", value: ex, line }]; return { type: "Function", name, params, body: rb, line, isGen: false }; }
    this.hdrInd = hi;
    const fbody = this.block();
    if (!hasYield(fbody)) tailReturn(fbody);
    return { type: "Function", name, params, body: fbody, line, isGen: hasYield(fbody) };
  }
  returnStmt() {
    const line = this.advance().line;
    if (this.current.type === "NEWLINE" || this.current.type === "EOF" || this.isOp("}")) return { type: "Return", value: null, line };
    return { type: "Return", value: this.expression(), line };
  }
  tryStmt() {
    const hi = this.hdrInd | 0;
    const line = this.advance().line;
    this.hdrInd = hi;
    const body = this.block();
    let kind = this.endKind;
    this.skipSep();
    if (!(this.isKw("tangkap") && this.alignedAfter(kind, hi))) {
      if (this.isKw("akhirnya") && this.alignedAfter(kind, hi)) { const ft = this.advance(); this.hdrInd = ft.ind | 0; return { type: "Try", body, name: null, handler: null, final: this.block(), line }; }
      throw new PlexityError("'coba' harus diikuti blok 'tangkap' atau 'akhirnya'.", this.current.line);
    }
    const tt = this.advance();
    let name = null;
    if (this.current.type === "IDENT") name = this.advance().value;
    this.hdrInd = tt.ind | 0;
    const handler = this.block();
    kind = this.endKind;
    this.skipSep();
    let elseBody = null;
    if (this.current.type === "IDENT" && this.current.value === "sukses" && ((this.peek().type === "OP" && this.peek().value === "{") || ((this.peek().type === "NEWLINE" || this.peek().type === "EOF") && this.alignedAfter(kind, hi) && kind !== "akhir"))) { const st = this.advance(); this.hdrInd = st.ind | 0; elseBody = this.block(); kind = this.endKind; this.skipSep(); }
    let fin = null;
    if (this.endKind !== "akhir" && this.isKw("akhirnya") && this.alignedAfter(kind, hi)) { const ft = this.advance(); this.hdrInd = ft.ind | 0; fin = this.block(); }
    return { type: "Try", body, name, handler, final: fin, elseBody, line };
  }
  switchStmt() {
    const hi = this.hdrInd | 0;
    const line = this.advance().line;
    const subject = this.expression();
    this.skipSep();
    if (!this.isOp("{")) {
      if (!(this.current.bol && (this.current.ind | 0) > hi)) throw new PlexityError("'pilih' harus diikuti '{' atau baris 'kasus' yang menjorok.", this.current.line);
      const cases = []; let def = null;
      for (;;) {
        this.skipSep();
        const t = this.current;
        if (t.type === "EOF" || this.isOp("}") || (t.bol && (t.ind | 0) <= hi)) break;
        if (this.softEnd()) { this.advance(); continue; }
        if (this.isKw("kasus")) {
          const kt = this.advance();
          const caseExpr = () => { const lo = this.expression(); if (this.isKw("sampai")) { const l = this.advance().line; return { type: "RangeCase", lo, hi: this.expression(), line: l }; } return lo; };
          const exprs = [caseExpr()];
          while (this.isOp(",")) { this.advance(); exprs.push(caseExpr()); }
          this.hdrInd = kt.ind | 0; cases.push([exprs, this.block()]);
        } else if (this.isKw("bawaan")) { const bt = this.advance(); this.hdrInd = bt.ind | 0; def = this.block(); }
        else throw new PlexityError("di dalam 'pilih' hanya boleh ada 'kasus' atau 'bawaan'.", this.current.line);
      }
      if (this.softEnd() && (this.current.ind | 0) === hi) { this.advance(); this.endKind = "akhir"; } else this.endKind = "indent";
      return { type: "Switch", subject, cases, def, line };
    }
    this.expectOp("{", "'pilih' harus diikuti '{'.");
    const cases = [];
    let def = null;
    this.skipSep();
    while (!this.isOp("}")) {
      if (this.isKw("kasus")) {
        this.advance();
        const caseExpr = () => {
          const lo = this.expression();
          if (this.isKw("sampai")) { const l = this.advance().line; return { type: "RangeCase", lo, hi: this.expression(), line: l }; }
          return lo;
        };
        const exprs = [caseExpr()];
        while (this.isOp(",")) { this.advance(); exprs.push(caseExpr()); }
        cases.push([exprs, this.braceBlock()]);
      } else if (this.isKw("bawaan")) { this.advance(); def = this.braceBlock(); }
      else throw new PlexityError("di dalam 'pilih' hanya boleh ada 'kasus' atau 'bawaan'.", this.current.line);
      this.skipSep();
    }
    this.expectOp("}", "'pilih' belum ditutup dengan '}'.");
    return { type: "Switch", subject, cases, def, line };
  }
  // ----- ekspresi -----
  pipeExpr() {
    let l = this.orExpr();
    for (;;) {
      let j = this.pos;
      while (this.tokens[j].type === "NEWLINE") j++;
      const t = this.tokens[j];
      if (!(t.type === "OP" && t.value === "|>")) break;
      this.pos = j + 1;
      this.skipSep();
      l = { type: "Pipe", left: l, right: this.orExpr(), line: t.line };
    }
    return l;
  }
  expression() {
    const left = this.pipeExpr();
    if (!this.noTernary && this.isKw("jika")) {
      const line = this.advance().line;
      const saved = this.noTernary;
      this.noTernary = true;
      const cond = this.orExpr();
      this.noTernary = saved;
      if (!this.isKw("lain")) throw new PlexityError("ekspresi 'a jika syarat lain b' membutuhkan 'lain'.", line);
      this.advance();
      return { type: "Cond", cond, then: left, other: this.expression(), line };
    }
    return left;
  }
  classStmt() {
    const hi = this.hdrInd | 0;
    const line = this.advance().line;
    const name = this.expectIdent("nama kelas");
    let parent = null;
    if (this.isKw("turunan")) { this.advance(); parent = this.expectIdent("nama kelas induk"); }
    const hadNl = this.current.type === "NEWLINE";
    this.skipSep();
    let mode = "classic";
    if (this.isOp("{")) { this.advance(); mode = "brace"; }
    else if (hadNl && this.current.bol && (this.current.ind | 0) > hi) mode = "indent";
    const methods = [], statics = [];
    this.skipSep();
    const member = () => {
      this.hdrInd = this.current.ind | 0;
      if (this.current.type === "IDENT" && this.current.value === "statis" && this.peek().type === "KEYWORD" && this.peek().value === "fungsi") { this.advance(); statics.push(this.functionStmt()); }
      else if (!this.isKw("fungsi")) throw new PlexityError("di dalam 'kelas' hanya boleh ada 'fungsi' atau 'statis fungsi'.", this.current.line);
      else methods.push(this.functionStmt());
    };
    if (mode === "indent") {
      for (;;) { this.skipSep(); const t = this.current; if (t.type === "EOF" || this.isOp("}") || (t.bol && (t.ind | 0) <= hi)) break; if (this.softEnd()) { this.advance(); continue; } member(); }
      if (this.softEnd() && (this.current.ind | 0) === hi) { this.advance(); this.endKind = "akhir"; } else this.endKind = "indent";
    } else {
      while (mode === "classic" ? !this.softEnd() : !this.isOp("}")) {
        if (this.current.type === "EOF" || (mode === "classic" && this.isOp("}"))) throw new PlexityError("kelas belum ditutup: menjoroklah isi kelas, atau tambahkan 'akhir' (atau pakai { }).", line);
        member(); this.skipSep();
      }
      if (mode === "classic") this.advance(); else this.expectOp("}", "kelas belum ditutup dengan '}'.");
      this.endKind = mode === "classic" ? "akhir" : "brace";
    }
    return { type: "Class", name, parent, methods, statics, line };
  }
  dictComp(key, val, line) {
    this.advance();
    const names = [this.expectIdent("nama variabel setelah 'untuk'")];
    while (this.isOp(",")) { this.advance(); names.push(this.expectIdent("nama variabel")); }
    this.expectKw("dalam");
    const saved = this.noTernary;
    this.noTernary = true;
    const iterable = this.expression();
    this.noTernary = saved;
    let cond = null;
    if (this.isKw("jika")) { this.advance(); cond = this.expression(); }
    this.skipSep();
    this.expectOp("}", "kamus belum ditutup dengan '}'.");
    return { type: "DictComp", key, val, names, iterable, cond, line };
  }
  lambdaAhead() {
    const t = this.tokens;
    let j = this.pos + 1;
    const isOp = (k, v) => t[k] && t[k].type === "OP" && t[k].value === v;
    if (isOp(j, ")")) return isOp(j + 1, "=>");
    for (;;) {
      if (!t[j] || t[j].type !== "IDENT") return false;
      j++;
      if (isOp(j, ",")) { j++; continue; }
      return isOp(j, ")") && isOp(j + 1, "=>");
    }
  }
  listComp(expr, line) {
    this.advance();
    const names = [this.expectIdent("nama variabel setelah 'untuk'")];
    while (this.isOp(",")) { this.advance(); names.push(this.expectIdent("nama variabel")); }
    this.expectKw("dalam");
    const saved = this.noTernary;
    this.noTernary = true;
    const iterable = this.expression();
    this.noTernary = saved;
    let cond = null;
    if (this.isKw("jika")) { this.advance(); cond = this.expression(); }
    this.skipSep();
    this.expectOp("]", "daftar belum ditutup dengan ']'.");
    return { type: "ListComp", expr, names, iterable, cond, line };
  }
  orExpr() {
    let l = this._orExpr();
    while (this.isOp("??")) { const op = this.advance(); l = { type: "Binary", left: l, op: "??", right: this._orExpr(), line: op.line }; }
    return l;
  }
  _orExpr() {
    let left = this.andExpr();
    while (this.isKw("atau")) { const line = this.advance().line; left = { type: "Binary", left, op: "atau", right: this.andExpr(), line }; }
    return left;
  }
  andExpr() {
    let left = this.notExpr();
    while (this.isKw("dan")) { const line = this.advance().line; left = { type: "Binary", left, op: "dan", right: this.notExpr(), line }; }
    return left;
  }
  notExpr() {
    if (this.isKw("tidak")) { const line = this.advance().line; return { type: "Unary", op: "tidak", operand: this.notExpr(), line }; }
    return this.equality();
  }
  bin(left, op, right) { return { type: "Binary", left, op: op.value, right, line: op.line }; }
  equality() {
    let left = this.comparison();
    while (this.isOp("==", "!=") || this.isKw("adalah", "bukan")) {
      const t = this.advance();
      let op = t.type === "KEYWORD" ? { value: t.value === "adalah" ? "==" : "!=", line: t.line } : t;
      if (t.type === "KEYWORD" && t.value === "adalah" && this.isKw("bukan")) { this.advance(); op = { value: "!=", line: t.line }; }
      left = this.bin(left, op, this.comparison());
    }
    return left;
  }
  bitor() { let l = this.bitxor(); while (this.isOp("|")) { const op = this.advance(); l = this.bin(l, op, this.bitxor()); } return l; }
  bitxor() { let l = this.bitand(); while (this.isOp("^")) { const op = this.advance(); l = this.bin(l, op, this.bitand()); } return l; }
  bitand() { let l = this.shift(); while (this.isOp("&")) { const op = this.advance(); l = this.bin(l, op, this.shift()); } return l; }
  shift() { let l = this.term(); while (this.isOp("<<", ">>")) { const op = this.advance(); l = this.bin(l, op, this.term()); } return l; }
  rangeExpr() {
    const left = this.bitor();
    if (this.isOp("..")) {
      const line = this.advance().line, end = this.bitor();
      let step = null;
      if (this.isKw("langkah")) { this.advance(); step = this.bitor(); }
      return { type: "Range", start: left, end, step, line };
    }
    return left;
  }
  natCmp() {
    const t = this.current, n1 = this.peek(1), n2 = this.peek(2), n3 = this.peek(3), n4 = this.peek(4);
    const id = (x, v) => (x.type === "IDENT" || x.type === "KEYWORD") && x.value === v, kw = id;
    if (id(t, "sama") && kw(n1, "dengan")) return { op: "==", len: 2 };
    if (kw(t, "tidak") && id(n1, "sama") && kw(n2, "dengan")) return { op: "!=", len: 3 };
    if (id(t, "lebih") && kw(n1, "dari")) return kw(n2, "atau") && id(n3, "sama") && kw(n4, "dengan") ? { op: ">=", len: 5 } : { op: ">", len: 2 };
    if (id(t, "kurang") && kw(n1, "dari")) return kw(n2, "atau") && id(n3, "sama") && kw(n4, "dengan") ? { op: "<=", len: 5 } : { op: "<", len: 2 };
    return null;
  }
  comparison() {
    let left = this.rangeExpr(), chain = null, nat = null;
    while (this.isOp("<", "<=", ">", ">=") || this.isKw("dalam") || ((this.isKw("tidak") || this.isKw("bukan")) && this.peek().type === "KEYWORD" && this.peek().value === "dalam") || (nat = this.natCmp())) {
      let neg = false, op;
      if (nat) { const f = this.current; for (let q = 0; q < nat.len; q++) this.advance(); op = { type: "OP", value: nat.op, line: f.line, col: f.col }; nat = null; }
      else { if (this.isKw("tidak", "bukan")) { this.advance(); neg = true; } op = this.advance(); }
      const right = this.rangeExpr(), cmp0 = this.bin(left, op, right);
      const cmp = neg ? { type: "Unary", op: "tidak", operand: cmp0, line: op.line } : cmp0;
      chain = chain ? { type: "Binary", left: chain, op: "dan", right: cmp, line: op.line } : cmp;
      left = right;
    }
    return chain || left;
  }
  term() {
    let left = this.factor();
    while (this.isOp("+", "-")) { const op = this.advance(); left = this.bin(left, op, this.factor()); }
    return left;
  }
  factor() {
    let left = this.unary();
    while (this.isOp("*", "/", "%", "//")) { const op = this.advance(); left = this.bin(left, op, this.unary()); }
    return left;
  }
  unary() {
    if (this.isKw("tunggu")) { const tl = this.advance().line; return { type: "Await", value: this.unary(), line: tl }; }
    if (this.isOp("-")) { const line = this.advance().line; return { type: "Unary", op: "-", operand: this.unary(), line }; }
    if (this.isOp("~")) { const line = this.advance().line; return { type: "Unary", op: "~", operand: this.unary(), line }; }
    return this.power();
  }
  power() {
    const base = this.postfix();
    if (this.isOp("**")) { const line = this.advance().line; return { type: "Binary", left: base, op: "**", right: this.unary(), line }; }
    return base;
  }
  postfix() {
    let expr = this.primary();
    for (;;) {
      if (this.isOp("(")) {
        const line = this.advance().line;
        expr = { type: "Call", callee: expr, args: this.args(), line };
      } else if (this.isOp("[")) {
        const line = this.advance().line;
        this.skipSep();
        let start = null;
        if (!this.isOp(":")) start = this.expression();
        if (this.isOp(":")) {
          this.advance();
          let end = null, step = null;
          if (!this.isOp("]") && !this.isOp(":")) end = this.expression();
          if (this.isOp(":")) { this.advance(); if (!this.isOp("]")) step = this.expression(); }
          this.expectOp("]", "potongan belum ditutup dengan ']'.");
          expr = { type: "Slice", target: expr, start, end, step, line };
        } else {
          this.skipSep();
          this.expectOp("]", "indeks belum ditutup dengan ']'.");
          expr = { type: "Index", target: expr, index: start, line };
        }
      } else if (this.isOp(".") || this.isOp("?.")) {
        const optc = this.isOp("?.");
        const line = this.advance().line;
        if (this.current.type !== "IDENT" && this.current.type !== "KEYWORD") throw new PlexityError("nama metode diharapkan setelah '.'.", line);
        const name = this.advance().value;
        if (this.isOp("(")) { this.advance(); expr = { type: "MethodCall", target: expr, name, args: this.args(), hasParens: true, opt: optc, line }; }
        else expr = { type: "MethodCall", target: expr, name, args: [], hasParens: false, opt: optc, line };
      } else return expr;
    }
  }
  args() {
    const args = [];
    this.skipSep();
    if (!this.isOp(")")) {
      for (;;) {
        this.skipSep();
        if (this.isOp("**")) { const l = this.advance().line; args.push({ type: "KwSpread", value: this.expression(), line: l }); }
        else if (this.isOp("*")) { const l = this.advance().line; args.push({ type: "Spread", value: this.expression(), line: l }); }
        else if (this.current.type === "IDENT" && this.peek().type === "OP" && this.peek().value === "=") {
          const nm = this.advance(); this.advance();
          args.push({ type: "Named", name: nm.value, value: this.expression(), line: nm.line });
        } else args.push(this.expression());
        this.skipSep();
        if (!this.isOp(",")) break;
        this.advance();
      }
    }
    this.expectOp(")", "pemanggilan belum ditutup dengan ')'.");
    return args;
  }
  primary() {
    const tok = this.current;
    if (tok.type === "NUMBER") { this.advance(); return { type: "Number", value: tok.value, line: tok.line }; }
    if (tok.type === "STRING") { this.advance(); return this.makeString(tok); }
    if (tok.type === "IDENT" && tok.value === "lambda" && this.lambdaKwAhead()) {
      this.advance();
      const params = [];
      while (!this.isOp("=>")) { params.push(this.expectIdent("nama parameter lambda")); if (this.isOp(",")) this.advance(); }
      this.advance();
      return { type: "Lambda", params, body: this.expression(), line: tok.line };
    }
    if (tok.type === "IDENT" && this.peek().type === "OP" && this.peek().value === "=>") {
      this.advance(); this.advance();
      return { type: "Lambda", params: [tok.value], body: this.expression(), line: tok.line };
    }
    if (tok.type === "OP" && tok.value === "(" && this.lambdaAhead()) {
      this.advance();
      const params = [];
      while (!this.isOp(")")) { params.push(this.advance().value); if (this.isOp(",")) this.advance(); }
      this.advance(); this.advance();
      return { type: "Lambda", params, body: this.expression(), line: tok.line };
    }
    if (tok.type === "IDENT") { this.advance(); return { type: "Variable", name: tok.value, line: tok.line }; }
    if (tok.type === "KEYWORD") {
      if (tok.value === "benar") { this.advance(); return { type: "Boolean", value: true, line: tok.line }; }
      if (tok.value === "salah") { this.advance(); return { type: "Boolean", value: false, line: tok.line }; }
      if (tok.value === "kosong") { this.advance(); return { type: "Null", line: tok.line }; }
      if (tok.value === "fungsi" && this.peek().type === "OP" && this.peek().value === "(") { const f = this.functionStmt(); f.type = "FuncExpr"; return f; }
    }
    if (tok.type === "OP") {
      if (tok.value === "(") {
        this.advance(); this.skipSep();
        let expr;
        if (this.current.type === "IDENT" && this.peek().type === "OP" && this.peek().value === ":=") {
          const nm = this.advance(); this.advance();
          expr = { type: "Walrus", name: nm.value, value: this.expression(), line: nm.line };
        } else expr = this.expression();
        this.skipSep();
        if (this.isOp(",")) {
          const items = [expr];
          while (this.isOp(",")) { this.advance(); this.skipSep(); if (this.isOp(")")) break; items.push(this.expression()); this.skipSep(); }
          this.expectOp(")", "tanda ')' belum ditutup.");
          return { type: "ListLiteral", elements: items, line: tok.line };
        }
        this.expectOp(")", "tanda ')' belum ditutup.");
        return expr;
      }
      if (tok.value === "[") {
        this.advance();
        const items = [];
        this.skipSep();
        while (!this.isOp("]")) {
          if (this.isOp("*")) { const sl = this.advance().line; items.push({ type: "Spread", value: this.expression(), line: sl }); }
          else items.push(this.expression());
          if (items.length === 1 && this.isKw("untuk")) return this.listComp(items[0], tok.line);
          this.skipSep();
          if (!this.isOp(",")) break;
          this.advance(); this.skipSep();
        }
        this.expectOp("]", "daftar belum ditutup dengan ']'.");
        return { type: "ListLiteral", elements: items, line: tok.line };
      }
      if (tok.value === "{") return this.dictLiteral();
    }
    throw new PlexityError("ekspresi tidak valid pada '" + this.found() + "'.", tok.line);
  }
  dictLiteral() {
    const line = this.advance().line, pairs = [];
    this.skipSep();
    while (!this.isOp("}")) {
      if (this.isOp("**")) {
        const sl = this.advance().line;
        pairs.push([{ type: "DictSpread", line: sl }, this.expression()]);
        this.skipSep();
        if (!this.isOp(",")) break;
        this.advance(); this.skipSep();
        continue;
      }
      let key, bare = null;
      if (this.current.type === "IDENT" && this.peek().type === "OP" && this.peek().value === ":") { bare = this.current.value; key = { type: "String", value: this.advance().value, line }; }
      else key = this.expression();
      if (pairs.length === 0 && !bare && !this.isOp(":")) {
        if (this.isKw("untuk")) return { type: "SetOf", value: this.dictComp(key, { type: "Null", line }, line), line };
        const els = [key];
        this.skipSep();
        while (this.isOp(",")) { this.advance(); this.skipSep(); if (this.isOp("}")) break; els.push(this.expression()); this.skipSep(); }
        this.expectOp("}", "himpunan belum ditutup dengan '}'.");
        return { type: "SetLiteral", elements: els, line };
      }
      this.expectOp(":", "kamus membutuhkan ':' antara kunci dan nilai.");
      this.skipSep();
      const val = this.expression();
      pairs.push([key, val]);
      if (pairs.length === 1 && this.isKw("untuk")) return this.dictComp(bare ? { type: "Variable", name: bare, line } : key, val, line);
      this.skipSep();
      if (!this.isOp(",")) break;
      this.advance(); this.skipSep();
    }
    this.expectOp("}", "kamus belum ditutup dengan '}'.");
    return { type: "DictLiteral", pairs, line };
  }
  makeString(tok) {
    const text = tok.value;
    const clean = (s) => s.replace(/\x01/g, "{").replace(/\x02/g, "}");
    if (!text.includes("{")) return { type: "String", value: clean(text), line: tok.line };
    const parts = [];
    let buf = [], i = 0;
    while (i < text.length) {
      const ch = text[i];
      if (ch !== "{") { buf.push(ch); i++; continue; }
      let depth = 1, j = i + 1, quote = null;
      while (j < text.length && depth > 0) {
        const cj = text[j];
        if (quote) { if (cj === quote) quote = null; }
        else if (cj === '"' || cj === "'") quote = cj;
        else if (cj === "{") depth++;
        else if (cj === "}") depth--;
        j++;
      }
      if (depth !== 0) throw new PlexityError("'{' di dalam teks belum ditutup dengan '}'. Tulis \\{ untuk kurung biasa.", tok.line);
      const inner = text.slice(i + 1, j - 1);
      if (!inner.trim()) throw new PlexityError("ekspresi kosong di dalam '{ }' pada teks.", tok.line);
      if (buf.length) { parts.push(clean(buf.join(""))); buf = []; }
      let innerExpr = inner, fspec = null;
      {
        let d = 0, q = null;
        for (let k = 0; k < inner.length; k++) {
          const c = inner[k];
          if (q) { if (c === q) q = null; continue; }
          if (c === '"' || c === "'") q = c;
          else if ("([{".includes(c)) d++;
          else if (")]}".includes(c)) d--;
          else if (c === ":" && d === 0) { innerExpr = inner.slice(0, k); fspec = inner.slice(k + 1); break; }
        }
      }
      let debugLabel = null;
      {
        const te = innerExpr.replace(/\s+$/, "");
        if (te.endsWith("=") && !/(==|!=|<=|>=)$/.test(te)) { debugLabel = clean(innerExpr.trim() === te ? te : innerExpr); innerExpr = te.slice(0, -1); }
      }
      const sub = new Parser(new Lexer(innerExpr, tok.line).tokens());
      let expr = sub.expression();
      sub.skipSep();
      if (sub.current.type !== "EOF") throw new PlexityError("ekspresi '" + inner + "' di dalam teks tidak valid.", tok.line);
      if (fspec !== null) expr = { type: "Format", expr, spec: fspec, line: tok.line };
      if (debugLabel !== null) parts.push(debugLabel);
      parts.push(expr);
      i = j;
    }
    if (buf.length) parts.push(clean(buf.join("")));
    return { type: "Interp", parts, line: tok.line };
  }
}

// ---------------- Runtime ----------------
function lev(a, b) {
  const m = a.length, n = b.length; let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}
function didYou(name, list) {
  const lower = String(name).toLowerCase(), maxd = lower.length <= 3 ? 1 : lower.length <= 7 ? 2 : 3;
  let best = null, bd = 99;
  for (const c of list) {
    if (c === name || String(c).startsWith("__")) continue;
    const d = lev(lower, String(c).toLowerCase());
    if (d < bd) { bd = d; best = c; }
  }
  return best !== null && bd <= maxd ? " Maksudmu '" + best + "'?" : "";
}
class Environment {
  constructor(parent) { this.values = new Map(); this.parent = parent || null; }
  define(n, v) { this.values.set(n, v); }
  get(n, line) {
    for (let e = this; e; e = e.parent) if (e.values.has(n)) return e.values.get(n);
    const names = [];
    for (let e = this; e; e = e.parent) for (const k of e.values.keys()) names.push(k);
    throw new PlexityError("variabel '" + n + "' belum dibuat." + didYou(n, names), line);
  }
  defineConst(n, v, line) {
    if (this.values.has(n)) throw new PlexityError(this.consts && this.consts.has(n) ? "'" + n + "' adalah tetap dan tidak bisa dibuat ulang." : "'" + n + "' sudah dipakai sebagai variabel di lingkup ini.", line);
    this.values.set(n, v);
    (this.consts = this.consts || new Set()).add(n);
  }
  set(n, v, line) {
    for (let e = this; e; e = e.parent) if (e.values.has(n)) {
      if (e.consts && e.consts.has(n)) throw new PlexityError("'" + n + "' adalah tetap (konstanta) dan tidak bisa diubah.", line);
      e.values.set(n, v); return;
    }
    this.values.set(n, v);
  }
}

const isNum = (v) => typeof v === "number";
const cp = (s) => Array.from(s);
const mod = (a, b) => ((a % b) + b) % b;
function kindOf(v) {
  if (typeof v === "boolean") return "logika";
  if (typeof v === "number") return "angka";
  if (typeof v === "string") return "teks";
  if (Array.isArray(v)) return "daftar";
  if (v instanceof Map) return "kamus";
  if (v instanceof Set) return "himpunan";
  if (v instanceof Janji) return "janji";
  if (v === null || v === undefined) return "kosong";
  return "fungsi";
}
function truthy(v) {
  if (v === null || v === undefined || v === false) return false;
  if (typeof v === "number") return v !== 0;
  if (typeof v === "string" || Array.isArray(v)) return v.length > 0;
  if (v instanceof Map || v instanceof Set) return v.size > 0;
  return true;
}
function eq(a, b) {
  if ((typeof a === "boolean") !== (typeof b === "boolean")) return false;
  if (a instanceof Set) {
    if (!(b instanceof Set) || a.size !== b.size) return false;
    for (const x of a) if (!b.has(x)) return false;
    return true;
  }
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (!eq(a[i], b[i])) return false;
    return true;
  }
  if (a instanceof Map) {
    if (!(b instanceof Map) || a.size !== b.size) return false;
    for (const [k, v] of a) if (!b.has(k) || !eq(v, b.get(k))) return false;
    return true;
  }
  return a === b;
}

function formatValue(v, spec, line) {
  const m = /^(?:(.)?([<>^=]))?([+\- ])?(0)?(\d+)?([,_])?(?:\.(\d+))?([bdeEfFgGosxX%])?$/.exec(spec);
  if (!m) throw new PlexityError("format '" + spec + "' tidak valid.", line);
  let fill = m[1], align = m[2];
  const sign = m[3], zero = m[4], width = m[5] ? Number(m[5]) : 0, group = m[6], prec = m[7] === undefined ? undefined : Number(m[7]), type = m[8];
  let body, sg = "", digits = null;
  if (typeof v === "number" && type !== "s") {
    const x = v, ax = Math.abs(x);
    switch (type) {
      case "d": if (!Number.isInteger(x)) throw new PlexityError("format 'd' membutuhkan bilangan bulat.", line); digits = String(ax); break;
      case "f": case "F": digits = ax.toFixed(prec === undefined ? 6 : prec); break;
      case "e": case "E": { digits = ax.toExponential(prec === undefined ? 6 : prec).replace(/e([+-])(\d)$/, "e$10$2"); if (type === "E") digits = digits.toUpperCase(); break; }
      case "%": digits = (ax * 100).toFixed(prec === undefined ? 6 : prec) + "%"; break;
      case "x": case "X": case "o": case "b": {
        if (!Number.isInteger(x)) throw new PlexityError("format '" + type + "' membutuhkan bilangan bulat.", line);
        digits = ax.toString(type === "o" ? 8 : type === "b" ? 2 : 16); if (type === "X") digits = digits.toUpperCase(); break;
      }
      case "g": case "G": digits = String(Number(ax.toPrecision(prec === undefined ? 6 : (prec || 1)))); break;
      default: digits = prec !== undefined ? String(Number(ax.toPrecision(prec || 1))) : toText(ax);
    }
    if (group) digits = digits.replace(/^\d+/, (d) => d.replace(/\B(?=(\d{3})+(?!\d))/g, group));
    sg = (x < 0 || (Object.is(x, -0))) ? "-" : sign === "+" ? "+" : sign === " " ? " " : "";
    if (zero && !align) { fill = "0"; align = "="; }
    body = sg + digits;
  } else {
    if (type && type !== "s") throw new PlexityError("format '" + type + "' membutuhkan angka.", line);
    let s = toText(v);
    if (prec !== undefined) s = cp(s).slice(0, prec).join("");
    body = s;
  }
  const len = cp(body).length, pad = width - len;
  if (pad <= 0) return body;
  const f = fill || " ", al = align || (typeof v === "number" ? ">" : "<");
  if (al === "<") return body + f.repeat(pad);
  if (al === ">") return f.repeat(pad) + body;
  if (al === "^") { const l = Math.floor(pad / 2); return f.repeat(l) + body + f.repeat(pad - l); }
  return sg + f.repeat(pad) + digits;
}
function toText(v) {
  if (v === true) return "benar";
  if (v === false) return "salah";
  if (v === null || v === undefined) return "kosong";
  if (typeof v === "number") {
    if (Number.isNaN(v)) return "bukan_angka";
    if (v === Infinity) return "tak_hingga";
    if (v === -Infinity) return "-tak_hingga";
    const r = Number(v.toFixed(10));
    if (Number.isInteger(r)) return Math.abs(r) < 1e15 ? String(r) : BigInt(r).toString();
    return String(r);
  }
  if (v instanceof Janji) return "<janji>";
  if (Array.isArray(v)) return "[" + v.map(toText).join(", ") + "]";
  if (v instanceof Set) return "himpunan[" + Array.from(v, toText).join(", ") + "]";
  if (v instanceof Map) return "{" + Array.from(v, ([k, x]) => toText(k) + ": " + toText(x)).join(", ") + "}";
  if (v && v.type === "Function") return "<fungsi " + v.name + ">";
  if (typeof v === "function") return "<fungsi bawaan>";
  return String(v);
}
function roundHalfUp(x, d) {
  const s = Math.sign(x), a = Math.abs(x);
  if (!Number.isFinite(a)) return x;
  const str = String(a);
  let r;
  if (str.includes("e")) r = Math.round(a * Math.pow(10, d)) / Math.pow(10, d);
  else r = Number(Math.round(Number(str + "e" + d)) + "e-" + d);
  return s * r;
}
const ALIASES = {
  dorong: "dorong", sisip: "sisip", hapus: "hapus", urutkan: "urutkan", balik: "balik", jumlah: "jumlah",
  gabung: "gabung", pecah: "pecah", potong: "potong", ganti: "ganti", cari: "cari", akar: "akar",
  pangkat: "pangkat", mutlak: "mutlak", bulat: "bulat", lantai: "lantai", langit: "langit", rata: "rata",
  unik: "unik", petakan: "petakan", saring: "saring", berisi: "berisi", hitung: "hitung", kunci: "kunci",
  nilai: "nilai", punya: "punya", pertama: "pertama", terakhir: "terakhir", salin: "salin", bersih: "bersih",
  judul: "judul", ulangi: "ulangi", huruf_besar: "besar", huruf_kecil: "kecil"
};
const METHOD_KW = { urutkan: ["terbalik"], gabung: ["pemisah"], hapus: ["indeks"], ambil: ["kunci", "default"], pecah: ["pemisah"], isi_kiri: ["lebar", "isi"], isi_kanan: ["lebar", "isi"], rata_tengah: ["lebar", "isi"] };
const TEXT_ALIASES = new Set(["huruf_besar", "huruf_kecil"]);
const GLOBAL_FUNCS = ["masukan", "angka", "teks", "panjang", "tipe", "rentang", "daftar", "acak", "acak_antara",
  "pilih_acak", "waktu", "tanggal", "tidur", "keluar", "baca_file", "tulis_file", "tambah_file", "ada_file", "maks", "min"];
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class Interpreter {
  constructor(opts) {
    opts = opts || {};
    this.io = opts.io || {};
    this.baseDir = opts.baseDir || "";
    this.host = opts.host || {};
    this.imported = new Set();
    this.steps = 0;
    this.depth = 0;
    this.lastYield = Date.now();
    this.globals = new Environment();
    for (const n of GLOBAL_FUNCS) this.globals.define(n, (a) => this["f_" + n](a));
    for (const g of Object.keys(ALIASES)) this.globals.define(g, this.makeAlias(g, ALIASES[g]));
    this.globals.define("pi", Math.PI);
    this.globals.define("argumen", (opts.argv || []).slice());
    this.methods = this.buildMethods();
    this.installExtras();
  }

  // ----- modul dan fungsi tambahan (4.0) -----
  installExtras() {
    const I = this, G = this.globals;
    const N = (name, f, lo, hi) => (a) => { I.need(name, a, lo === undefined ? 1 : lo, hi === undefined ? (lo === undefined ? 1 : lo) : hi); a.forEach((x) => I.numArg(name, x)); return f(...a); };
    const list = (name, a) => {
      const v = a.length === 1 && Array.isArray(a[0]) ? a[0] : a;
      if (!v.length || !v.every(isNum)) throw new PlexityError("'" + name + "' membutuhkan daftar angka yang tidak kosong.");
      return v;
    };
    const fromJs = (v) => {
      if (v === null || v === undefined) return null;
      if (Array.isArray(v)) return v.map(fromJs);
      if (typeof v === "object") { const m = new Map(); for (const k of Object.keys(v)) m.set(k, fromJs(v[k])); return m; }
      return v;
    };
    const toJs = (v) => {
      if (v instanceof Map) { const o = {}; for (const [k, x] of v) { if (typeof x === "function" || (x && x.type === "Function")) continue; o[String(k)] = toJs(x); } return o; }
      if (Array.isArray(v)) return v.map(toJs);
      if (typeof v === "function" || (v && v.type === "Function")) return null;
      return v;
    };
    const mod = (name, members, base) => {
      const w = base ? (a) => base(a) : () => { throw new PlexityError("'" + name + "' adalah modul. Panggil isinya, misalnya " + name + ".nama()."); };
      w.$ns = members;
      G.define(name, w);
    };
    const sorted = (v) => v.slice().sort((x, y) => x - y);
    const fact = (n) => {
      if (!Number.isInteger(n) || n < 0 || n > 170) throw new PlexityError("'faktorial' membutuhkan bilangan bulat 0 sampai 170.");
      let r = 1; for (let i = 2; i <= n; i++) r *= i; return r;
    };
    const gcd = (a, b) => { a = Math.abs(a); b = Math.abs(b); while (b) { [a, b] = [b, a % b]; } return a; };
    const rx = (p, f) => { try { return new RegExp(I.strArg("regex", p), f); } catch (e) { throw new PlexityError("pola regex tidak valid: " + e.message); } };
    const keyOf = (k) => { if (!["string", "number", "boolean"].includes(typeof k)) throw new PlexityError("nilai harus berupa teks, angka, atau logika."); return k; };

    mod("matematika", {
      pi: Math.PI, e: Math.E, tak_hingga: Infinity,
      sin: N("sin", Math.sin), cos: N("cos", Math.cos), tan: N("tan", Math.tan),
      asin: N("asin", Math.asin), acos: N("acos", Math.acos), atan: N("atan", Math.atan), atan2: N("atan2", Math.atan2, 2),
      log: N("log", (x, b) => { if (x <= 0) throw new PlexityError("'log' membutuhkan angka lebih dari 0."); return b === undefined ? Math.log(x) : Math.log(x) / Math.log(b); }, 1, 2),
      log10: N("log10", Math.log10), log2: N("log2", Math.log2), exp: N("exp", Math.exp),
      akar: N("akar", (x) => { if (x < 0) throw new PlexityError("'akar' tidak menerima angka negatif."); return Math.sqrt(x); }),
      pangkat: N("pangkat", Math.pow, 2), lantai: N("lantai", Math.floor), langit: N("langit", Math.ceil), mutlak: N("mutlak", Math.abs),
      derajat: N("derajat", (x) => x * 180 / Math.PI), radian: N("radian", (x) => x * Math.PI / 180),
      faktorial: N("faktorial", fact), fpb: N("fpb", gcd, 2), kpk: N("kpk", (a, b) => (a === 0 || b === 0) ? 0 : Math.abs(a * b) / gcd(a, b), 2),
    });
    mod("acak", {
      angka: (a) => I.f_acak(a), antara: (a) => I.f_acak_antara(a), pilih: (a) => I.f_pilih_acak(a),
      kocok: (a) => {
        I.need("kocok", a, 1);
        if (!Array.isArray(a[0])) throw new PlexityError("'kocok' membutuhkan daftar.");
        const r = a[0].slice();
        for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; }
        return r;
      },
      contoh: (a) => {
        I.need("contoh", a, 2);
        const n = I.intArg("contoh", a[1]);
        if (!Array.isArray(a[0]) || n < 0 || n > a[0].length) throw new PlexityError("'contoh' membutuhkan daftar dan jumlah yang tidak melebihi panjang daftar.");
        const r = a[0].slice();
        for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; }
        return r.slice(0, n);
      },
    }, G.get("acak"));
    mod("waktu", { sekarang: (a) => I.f_waktu(a), tidur: (a) => I.f_tidur(a), milidetik: () => Date.now() }, G.get("waktu"));
    const NAMA_HARI = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
    const NAMA_BULAN = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
    mod("tanggal", {
      format: (a) => I.f_tanggal(a),
      tahun: () => new Date().getFullYear(), bulan: () => new Date().getMonth() + 1, hari: () => new Date().getDate(),
      jam: () => new Date().getHours(), menit: () => new Date().getMinutes(), detik: () => new Date().getSeconds(),
      nama_hari: () => NAMA_HARI[new Date().getDay()], nama_bulan: () => NAMA_BULAN[new Date().getMonth()],
    }, G.get("tanggal"));
    mod("json", {
      urai: (a) => { I.need("urai", a, 1); try { return fromJs(JSON.parse(I.strArg("urai", a[0]))); } catch (e) { if (e instanceof PlexityError) throw e; throw new PlexityError("json tidak valid: " + e.message); } },
      teks: (a) => { I.need("teks", a, 1, 2); return JSON.stringify(toJs(a[0]), null, a.length === 2 ? I.intArg("teks", a[1]) : undefined); },
    });
    mod("regex", {
      cocok: (a) => { I.need("cocok", a, 2); return rx(a[0], "u").test(I.strArg("cocok", a[1])); },
      cari: (a) => { I.need("cari", a, 2); const m = rx(a[0], "u").exec(I.strArg("cari", a[1])); return m ? m[0] : null; },
      semua: (a) => { I.need("semua", a, 2); return Array.from(I.strArg("semua", a[1]).matchAll(rx(a[0], "gu")), (m) => m[0]); },
      ganti: (a) => { I.need("ganti", a, 3); const b = I.strArg("ganti", a[1]); return I.strArg("ganti", a[2]).replace(rx(a[0], "gu"), () => b); },
      pecah: (a) => { I.need("pecah", a, 2); return I.strArg("pecah", a[1]).split(rx(a[0], "u")); },
    });
    const variance = (v) => { if (v.length < 2) throw new PlexityError("butuh minimal 2 angka."); const m = v.reduce((x, y) => x + y, 0) / v.length; return v.reduce((x, y) => x + (y - m) * (y - m), 0) / (v.length - 1); };
    mod("statistik", {
      jumlah: (a) => list("jumlah", a).reduce((x, y) => x + y, 0),
      rata: (a) => { const v = list("rata", a); return v.reduce((x, y) => x + y, 0) / v.length; },
      median: (a) => { const v = sorted(list("median", a)), m = v.length >> 1; return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2; },
      modus: (a) => { const v = list("modus", a), c = new Map(); let best = v[0], bc = 0; for (const x of v) { const n = (c.get(x) || 0) + 1; c.set(x, n); if (n > bc) { bc = n; best = x; } } return best; },
      varians: (a) => variance(list("varians", a)),
      simpangan: (a) => Math.sqrt(variance(list("simpangan", a))),
    });
    mod("koleksi", {
      hitung: (a) => { I.need("hitung", a, 1); const src = typeof a[0] === "string" ? cp(a[0]) : a[0]; if (!Array.isArray(src)) throw new PlexityError("'hitung' membutuhkan daftar atau teks."); const m = new Map(); for (const x of src) { keyOf(x); m.set(x, (m.get(x) || 0) + 1); } return m; },
      paling_umum: (a) => {
        I.need("paling_umum", a, 1, 2);
        const src = typeof a[0] === "string" ? cp(a[0]) : a[0];
        if (!Array.isArray(src)) throw new PlexityError("'paling_umum' membutuhkan daftar atau teks.");
        const m = new Map(); for (const x of src) { keyOf(x); m.set(x, (m.get(x) || 0) + 1); }
        const r = Array.from(m, ([k, v]) => [k, v]).sort((p, q) => q[1] - p[1]);
        return a.length === 2 ? r.slice(0, I.intArg("paling_umum", a[1])) : r;
      },
    });
    const hex = (buf) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
    mod("sandi", {
      base64: (a) => { I.need("base64", a, 1); const b = new TextEncoder().encode(I.strArg("base64", a[0])); let s = ""; for (const x of b) s += String.fromCharCode(x); return btoa(s); },
      dari_base64: (a) => { I.need("dari_base64", a, 1); try { const s = atob(I.strArg("dari_base64", a[0])); return new TextDecoder().decode(Uint8Array.from(s, (c) => c.charCodeAt(0))); } catch (_) { throw new PlexityError("teks base64 tidak valid."); } },
      sha256: async (a) => { I.need("sha256", a, 1); const c = globalThis.crypto; if (!c || !c.subtle) throw new PlexityError("sha256 tidak tersedia di lingkungan ini."); return hex(await c.subtle.digest("SHA-256", new TextEncoder().encode(I.strArg("sha256", a[0])))); },
      uuid: () => { const c = globalThis.crypto; if (!c || !c.randomUUID) throw new PlexityError("uuid tidak tersedia di lingkungan ini."); return c.randomUUID(); },
    });
    const getUrl = async (name, a) => {
      I.need(name, a, 1);
      if (typeof fetch !== "function") throw new PlexityError("'web' tidak tersedia di lingkungan ini.");
      let r;
      try { r = await fetch(I.strArg(name, a[0])); } catch (e) { throw new PlexityError("gagal menghubungi alamat: " + e.message); }
      if (!r.ok) throw new PlexityError("server membalas status " + r.status + ".");
      return r;
    };
    mod("web", {
      muat: async (a) => (await getUrl("muat", a)).text(),
      muat_json: async (a) => { const r = await getUrl("muat_json", a); try { return fromJs(await r.json()); } catch (_) { throw new PlexityError("balasan server bukan json yang valid."); } },
    });

    const cv = () => { if (!I.io.canvas) throw new PlexityError("modul grafik hanya tersedia di Compiler Online."); return I.io.canvas; };
    const nn = (name, a, i) => I.numArg(name, a[i]);
    const colorArg = (name, a, i, d) => (a.length > i && a[i] !== null) ? I.strArg(name, a[i]) : d;
    mod("grafik", {
      ukuran: (a) => { I.need("ukuran", a, 2); cv().size(I.intArg("ukuran", a[0]), I.intArg("ukuran", a[1])); return null; },
      lebar: () => cv().w(), tinggi: () => cv().h(),
      bersih: (a) => { I.need("bersih", a, 0, 1); cv().clear(a.length ? I.strArg("bersih", a[0]) : null); return null; },
      garis: (a) => { I.need("garis", a, 4, 6); cv().line(nn("garis", a, 0), nn("garis", a, 1), nn("garis", a, 2), nn("garis", a, 3), colorArg("garis", a, 4, "#e2e8f0"), a.length > 5 ? nn("garis", a, 5) : 2); return null; },
      kotak: (a) => { I.need("kotak", a, 4, 6); cv().rect(nn("kotak", a, 0), nn("kotak", a, 1), nn("kotak", a, 2), nn("kotak", a, 3), colorArg("kotak", a, 4, "#60a5fa"), a.length > 5 ? truthy(a[5]) : true); return null; },
      lingkaran: (a) => { I.need("lingkaran", a, 3, 5); cv().circle(nn("lingkaran", a, 0), nn("lingkaran", a, 1), nn("lingkaran", a, 2), colorArg("lingkaran", a, 3, "#f472b6"), a.length > 4 ? truthy(a[4]) : true); return null; },
      titik: (a) => { I.need("titik", a, 2, 3); cv().rect(nn("titik", a, 0) - 1, nn("titik", a, 1) - 1, 3, 3, colorArg("titik", a, 2, "#e2e8f0"), true); return null; },
      teks: (a) => { I.need("teks", a, 3, 5); cv().text(nn("teks", a, 0), nn("teks", a, 1), toText(a[2]), colorArg("teks", a, 3, "#e2e8f0"), a.length > 4 ? nn("teks", a, 4) : 16); return null; },
      warna_acak: () => "hsl(" + Math.floor(Math.random() * 360) + ", 80%, 60%)",
      warna: (a) => { I.need("warna", a, 3); return "rgb(" + [0, 1, 2].map((i) => Math.max(0, Math.min(255, Math.round(nn("warna", a, i))))).join(",") + ")"; },
    });
    const T = { x: 0, y: 0, h: 0, down: true, color: "#34d399", w: 2 };
    const tp = () => ({ x: cv().w() / 2 + T.x, y: cv().h() / 2 - T.y });
    const tmove = (d) => {
      const rad = T.h * Math.PI / 180, nx = T.x + Math.sin(rad) * d, ny = T.y + Math.cos(rad) * d, c = cv(), W = c.w() / 2, Hh = c.h() / 2;
      if (T.down) c.line(W + T.x, Hh - T.y, W + nx, Hh - ny, T.color, T.w);
      T.x = nx; T.y = ny; return null;
    };
    mod("kura", {
      maju: N("maju", (d) => tmove(d)), mundur: N("mundur", (d) => tmove(-d)),
      kanan: N("kanan", (d) => { T.h = (T.h + d) % 360; return null; }), kiri: N("kiri", (d) => { T.h = (T.h - d) % 360; return null; }),
      hadap: N("hadap", (d) => { T.h = d % 360; return null; }),
      angkat: () => { T.down = false; return null; }, turun: () => { T.down = true; return null; },
      warna: (a) => { I.need("warna", a, 1); T.color = I.strArg("warna", a[0]); return null; },
      tebal: N("tebal", (w) => { T.w = Math.max(1, w); return null; }),
      ke: N("ke", (x, y) => { const c = cv(); if (T.down) c.line(c.w() / 2 + T.x, c.h() / 2 - T.y, c.w() / 2 + x, c.h() / 2 - y, T.color, T.w); T.x = x; T.y = y; return null; }, 2),
      pusat: () => { T.x = 0; T.y = 0; T.h = 0; return null; },
      lingkaran: N("lingkaran", (r) => { const p = tp(); cv().circle(p.x, p.y, r, T.color, false); return null; }),
      titik: () => { const p = tp(); cv().circle(p.x, p.y, Math.max(2, T.w), T.color, true); return null; },
      posisi: () => [T.x, T.y], arah: () => T.h,
      bersih: () => { cv().clear(null); T.x = 0; T.y = 0; T.h = 0; T.down = true; return null; },
    });
    mod("sistem", { platform: () => (typeof window !== "undefined" ? "browser" : "node"), versi: () => VERSION, bahasa: () => (typeof navigator !== "undefined" && navigator.language) || "id" });

    // ----- modul baru 5.2 -----
    const S2 = (nm, x) => I.strArg(nm, x);
    const N2 = (nm, x) => { if (typeof x !== "number" || Number.isNaN(x)) throw new PlexityError("'" + nm + "' membutuhkan angka."); return x; };
    const Z2 = (nm, x) => { if (!Number.isInteger(x)) throw new PlexityError("'" + nm + "' membutuhkan bilangan bulat."); return x; };
    const L2 = (nm, x) => { if (!Array.isArray(x)) throw new PlexityError("'" + nm + "' membutuhkan daftar."); return x; };
    const M2 = (o) => { const m = new Map(); for (const k of Object.keys(o)) m.set(k, o[k]); return m; };
    const needN = (nm, a, lo, hi) => { I.need(nm, a, lo, hi === undefined ? lo : hi); };
    const eqv = (x, y) => eq(x, y);
    const has2 = (arr, v) => arr.some((q) => eqv(q, v));
    const uniq2 = (arr) => { const o = []; for (const v of arr) if (!has2(o, v)) o.push(v); return o; };
    const isPrime = (n) => { if (n < 2) return false; if (n % 2 === 0) return n === 2; for (let i = 3; i * i <= n; i += 2) if (n % i === 0) return false; return true; };
    const SAT = ["", "satu", "dua", "tiga", "empat", "lima", "enam", "tujuh", "delapan", "sembilan", "sepuluh", "sebelas"];
    const terb = (n) => {
      if (n < 12) return SAT[n];
      if (n < 20) return terb(n - 10) + " belas";
      if (n < 100) return terb(Math.floor(n / 10)) + " puluh" + (n % 10 ? " " + terb(n % 10) : "");
      if (n < 200) return "seratus" + (n % 100 ? " " + terb(n % 100) : "");
      if (n < 1000) return terb(Math.floor(n / 100)) + " ratus" + (n % 100 ? " " + terb(n % 100) : "");
      if (n < 2000) return "seribu" + (n % 1000 ? " " + terb(n % 1000) : "");
      const units = [[1e12, "triliun"], [1e9, "miliar"], [1e6, "juta"], [1e3, "ribu"]];
      for (const [u, nm] of units) if (n >= u) return terb(Math.floor(n / u)) + " " + nm + (n % u ? " " + terb(n % u) : "");
      return "";
    };
    const ROM = [[1000, "M"], [900, "CM"], [500, "D"], [400, "CD"], [100, "C"], [90, "XC"], [50, "L"], [40, "XL"], [10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]];
    const ribu = (n, d, sepT, sepD) => { const neg = n < 0; const f = Math.abs(n).toFixed(d); let [i, fr] = f.split("."); i = i.replace(/\B(?=(\d{3})+(?!\d))/g, sepT); return (neg ? "-" : "") + i + (fr ? sepD + fr : ""); };
    const hexRgb = (nm, h) => { h = S2(nm, h).replace("#", ""); if (h.length === 3) h = h.split("").map((c) => c + c).join(""); if (!/^[0-9a-fA-F]{6}$/.test(h)) throw new PlexityError("'" + nm + "' membutuhkan warna hex seperti #1a2b3c."); return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]; };
    const rgbHex = (c) => "#" + c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
    const FAKTOR = {
      suhu: null,
      panjang: { m: 1, km: 1000, cm: 0.01, mm: 0.001, mil: 1609.344, kaki: 0.3048, inci: 0.0254, yard: 0.9144 },
      berat: { kg: 1, g: 0.001, mg: 0.000001, ton: 1000, pon: 0.45359237, ons: 0.0283495231 },
      luas: { m2: 1, km2: 1e6, cm2: 0.0001, hektar: 10000, are: 100, ha: 10000 },
      volume: { l: 1, ml: 0.001, m3: 1000, cc: 0.001, galon: 3.785411784 },
    };
    const konv = (jenis, a) => {
      needN(jenis, a, 3); const v = N2(jenis, a[0]), d = S2(jenis, a[1]).toLowerCase(), k = S2(jenis, a[2]).toLowerCase();
      if (jenis === "suhu") {
        const toC = { c: (x) => x, f: (x) => (x - 32) * 5 / 9, k: (x) => x - 273.15, r: (x) => x * 5 / 4 };
        const fromC = { c: (x) => x, f: (x) => x * 9 / 5 + 32, k: (x) => x + 273.15, r: (x) => x * 4 / 5 };
        if (!toC[d] || !fromC[k]) throw new PlexityError("satuan suhu: c, f, k, r.");
        return fromC[k](toC[d](v));
      }
      const t = FAKTOR[jenis];
      if (!t[d] || !t[k]) throw new PlexityError("satuan " + jenis + " yang dikenal: " + Object.keys(t).join(", ") + ".");
      return v * t[d] / t[k];
    };
    const leap = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
    const dim = (y, m) => [31, leap(y) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
    const dayNum = (y, m, d) => Math.round(Date.UTC(y, m - 1, d) / 86400000);
    const chkDate = (nm, y, m, d) => { Z2(nm, y); Z2(nm, m); Z2(nm, d); if (m < 1 || m > 12 || d < 1 || d > dim(y, m)) throw new PlexityError("tanggal tidak valid: " + y + "-" + m + "-" + d + "."); };
    const det = (m) => {
      const n2 = m.length; if (n2 === 1) return m[0][0]; if (n2 === 2) return m[0][0] * m[1][1] - m[0][1] * m[1][0];
      let s = 0; for (let c = 0; c < n2; c++) s += (c % 2 ? -1 : 1) * m[0][c] * det(m.slice(1).map((r) => r.filter((_, j) => j !== c))); return s;
    };
    const mat = (nm, m) => { L2(nm, m); if (!m.length || !m.every((r) => Array.isArray(r) && r.length === m[0].length && r.every(isNum))) throw new PlexityError("'" + nm + "' membutuhkan matriks (daftar of daftar angka) berukuran sama."); return m; };
    const crcT = (() => { const t = []; for (let n3 = 0; n3 < 256; n3++) { let c = n3; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n3] = c >>> 0; } return t; })();
    const utf8 = (s) => Array.from(new TextEncoder().encode(s));

    // ----- modul baru 5.7 Rz -----
    const ZI = (nm, x) => { if (typeof x !== "number" || !Number.isInteger(x) || !Number.isSafeInteger(x)) throw new PlexityError("'" + nm + "' membutuhkan bilangan bulat."); return x; };
    const bg = (x) => BigInt(x);
    const fitB = (nm, r) => { const n = Number(r); if (!Number.isSafeInteger(n)) throw new PlexityError("'" + nm + "' hasilnya terlalu besar."); return n; };
    const biti = (nm, x) => { ZI(nm, x); if (x < 0) throw new PlexityError("'" + nm + "' membutuhkan bilangan bulat tidak negatif."); return bg(x); };
    const fnArg = (nm, f) => { if (!(typeof f === "function" || (f && f.type === "Function"))) throw new PlexityError("'" + nm + "' membutuhkan fungsi pada argumen pertama."); return f; };
    const callNum = async (nm, f, x) => { const v = await I.callValue(f, [x], null); if (typeof v !== "number" || Number.isNaN(v)) throw new PlexityError("fungsi untuk '" + nm + "' harus mengembalikan angka."); return v; };
    mod("bit", {
      dan: (a) => { needN("dan", a, 2); return fitB("dan", biti("dan", a[0]) & biti("dan", a[1])); },
      atau: (a) => { needN("atau", a, 2); return fitB("atau", biti("atau", a[0]) | biti("atau", a[1])); },
      xor: (a) => { needN("xor", a, 2); return fitB("xor", biti("xor", a[0]) ^ biti("xor", a[1])); },
      bukan: (a) => { needN("bukan", a, 1); return -ZI("bukan", a[0]) - 1; },
      geser_kiri: (a) => { needN("geser_kiri", a, 2); const n = ZI("geser_kiri", a[1]); if (n < 0 || n > 52) throw new PlexityError("'geser_kiri' membutuhkan geseran 0 sampai 52."); return fitB("geser_kiri", biti("geser_kiri", a[0]) << bg(n)); },
      geser_kanan: (a) => { needN("geser_kanan", a, 2); const n = ZI("geser_kanan", a[1]); if (n < 0 || n > 64) throw new PlexityError("'geser_kanan' membutuhkan geseran 0 sampai 64."); return fitB("geser_kanan", biti("geser_kanan", a[0]) >> bg(n)); },
      hitung_satu: (a) => { needN("hitung_satu", a, 1); let x = biti("hitung_satu", a[0]), c = 0; while (x > 0n) { c += Number(x & 1n); x >>= 1n; } return c; },
      ambil: (a) => { needN("ambil", a, 2); const i = ZI("ambil", a[1]); if (i < 0 || i > 52) throw new PlexityError("'ambil' membutuhkan nomor bit 0 sampai 52."); return Number((biti("ambil", a[0]) >> bg(i)) & 1n); },
      atur: (a) => { needN("atur", a, 2, 3); const i = ZI("atur", a[1]); if (i < 0 || i > 52) throw new PlexityError("'atur' membutuhkan nomor bit 0 sampai 52."); const x = biti("atur", a[0]); const on = a.length === 3 ? truthy(a[2]) : true; return fitB("atur", on ? (x | (1n << bg(i))) : (x & ~(1n << bg(i)))); },
      panjang: (a) => { needN("panjang", a, 1); const x = biti("panjang", a[0]); return x === 0n ? 0 : x.toString(2).length; },
      pangkat_dua: (a) => { needN("pangkat_dua", a, 1); const x = biti("pangkat_dua", a[0]); return x > 0n && (x & (x - 1n)) === 0n; },
    });
    mod("aljabar", {
      kuadrat: (a) => { needN("kuadrat", a, 3); const A = N2("kuadrat", a[0]), B = N2("kuadrat", a[1]), C = N2("kuadrat", a[2]); if (A === 0) throw new PlexityError("'kuadrat' membutuhkan a yang bukan nol."); const D = B * B - 4 * A * C; if (D < 0) return []; if (D === 0) return [-B / (2 * A)]; const s = Math.sqrt(D); return [(-B - s) / (2 * A), (-B + s) / (2 * A)].sort((x, y) => x - y); },
      diskriminan: (a) => { needN("diskriminan", a, 3); const A = N2("diskriminan", a[0]), B = N2("diskriminan", a[1]), C = N2("diskriminan", a[2]); return B * B - 4 * A * C; },
      linear: (a) => { needN("linear", a, 2); const A = N2("linear", a[0]), B = N2("linear", a[1]); if (A === 0) throw new PlexityError("'linear' membutuhkan a yang bukan nol (ax + b = 0)."); return -B / A; },
      sistem: (a) => { needN("sistem", a, 6); const v = a.map((x) => N2("sistem", x)); const D = v[0] * v[4] - v[3] * v[1]; if (D === 0) throw new PlexityError("'sistem' tidak punya satu penyelesaian tunggal."); return [(v[2] * v[4] - v[5] * v[1]) / D, (v[0] * v[5] - v[3] * v[2]) / D]; },
      polinom: (a) => { needN("polinom", a, 2); const k = L2("polinom", a[0]); if (!k.length || !k.every(isNum)) throw new PlexityError("'polinom' membutuhkan daftar koefisien angka (pangkat tertinggi dulu)."); const x = N2("polinom", a[1]); return k.reduce((acc, c) => acc * x + c, 0); },
      turunan: async (a) => { needN("turunan", a, 2, 3); const f = fnArg("turunan", a[0]); const x = N2("turunan", a[1]); const h = a.length === 3 ? N2("turunan", a[2]) : 1e-5; if (h === 0) throw new PlexityError("'turunan' membutuhkan h yang bukan nol."); return (await callNum("turunan", f, x + h) - await callNum("turunan", f, x - h)) / (2 * h); },
      integral: async (a) => { needN("integral", a, 3, 4); const f = fnArg("integral", a[0]); const lo = N2("integral", a[1]), hi = N2("integral", a[2]); let n = a.length === 4 ? Z2("integral", a[3]) : 200; if (n < 2 || n > 20000) throw new PlexityError("'integral' membutuhkan jumlah bagian 2 sampai 20000."); if (n % 2) n++; const h = (hi - lo) / n; let s = await callNum("integral", f, lo) + await callNum("integral", f, hi); for (let i = 1; i < n; i++) s += (i % 2 ? 4 : 2) * await callNum("integral", f, lo + i * h); return s * h / 3; },
      akar_fungsi: async (a) => { needN("akar_fungsi", a, 3); const f = fnArg("akar_fungsi", a[0]); let lo = N2("akar_fungsi", a[1]), hi = N2("akar_fungsi", a[2]); let fl = await callNum("akar_fungsi", f, lo); const fh = await callNum("akar_fungsi", f, hi); if (fl === 0) return lo; if (fh === 0) return hi; if (fl * fh > 0) throw new PlexityError("'akar_fungsi' membutuhkan selang yang tanda nilainya berbeda di kedua ujung."); for (let i = 0; i < 200; i++) { const m = (lo + hi) / 2, fm = await callNum("akar_fungsi", f, m); if (fm === 0 || Math.abs(hi - lo) < 1e-12) return m; if (fl * fm < 0) hi = m; else { lo = m; fl = fm; } } return (lo + hi) / 2; },
    });
    const MORSE = { A: ".-", B: "-...", C: "-.-.", D: "-..", E: ".", F: "..-.", G: "--.", H: "....", I: "..", J: ".---", K: "-.-", L: ".-..", M: "--", N: "-.", O: "---", P: ".--.", Q: "--.-", R: ".-.", S: "...", T: "-", U: "..-", V: "...-", W: ".--", X: "-..-", Y: "-.--", Z: "--..", "0": "-----", "1": ".----", "2": "..---", "3": "...--", "4": "....-", "5": ".....", "6": "-....", "7": "--...", "8": "---..", "9": "----.", ".": ".-.-.-", ",": "--..--", "?": "..--..", "!": "-.-.--", "/": "-..-.", "-": "-....-" };
    const MORSE_R = {}; for (const k of Object.keys(MORSE)) MORSE_R[MORSE[k]] = k;
    const geserHuruf = (s, n) => Array.from(s).map((ch) => { const c = ch.codePointAt(0); if (c >= 65 && c <= 90) return String.fromCharCode(65 + (((c - 65 + n) % 26) + 26) % 26); if (c >= 97 && c <= 122) return String.fromCharCode(97 + (((c - 97 + n) % 26) + 26) % 26); return ch; }).join("");
    mod("kode", {
      morse: (a) => { needN("morse", a, 1); return S2("morse", a[0]).toUpperCase().split(/\s+/).filter(Boolean).map((w) => Array.from(w).map((c) => { if (!MORSE[c]) throw new PlexityError("'morse' tidak mengenal karakter '" + c + "'."); return MORSE[c]; }).join(" ")).join(" / "); },
      dari_morse: (a) => { needN("dari_morse", a, 1); return S2("dari_morse", a[0]).trim().split(/\s*\/\s*/).map((w) => w.split(/\s+/).filter(Boolean).map((c) => { if (!MORSE_R[c]) throw new PlexityError("'dari_morse' tidak mengenal kode '" + c + "'."); return MORSE_R[c]; }).join("")).join(" "); },
      caesar: (a) => { needN("caesar", a, 2); return geserHuruf(S2("caesar", a[0]), Z2("caesar", a[1])); },
      rot13: (a) => { needN("rot13", a, 1); return geserHuruf(S2("rot13", a[0]), 13); },
      vigenere: (a) => { needN("vigenere", a, 2, 3); const s = S2("vigenere", a[0]), k = S2("vigenere", a[1]).toLowerCase().replace(/[^a-z]/g, ""); if (!k) throw new PlexityError("'vigenere' membutuhkan kunci berisi huruf a sampai z."); const sg = a.length === 3 && truthy(a[2]) ? -1 : 1; let j = 0; return Array.from(s).map((ch) => { if (!/[A-Za-z]/.test(ch)) return ch; const sh = (k.charCodeAt(j++ % k.length) - 97) * sg; return geserHuruf(ch, sh); }).join(""); },
      ke_biner_teks: (a) => { needN("ke_biner_teks", a, 1); return utf8(S2("ke_biner_teks", a[0])).map((b) => b.toString(2).padStart(8, "0")).join(" "); },
      dari_biner_teks: (a) => { needN("dari_biner_teks", a, 1); const p = S2("dari_biner_teks", a[0]).trim().split(/\s+/).filter(Boolean); if (!p.every((x) => /^[01]{8}$/.test(x))) throw new PlexityError("'dari_biner_teks' membutuhkan kelompok 8 digit biner dipisah spasi."); try { return new TextDecoder("utf-8", { fatal: true }).decode(new Uint8Array(p.map((x) => parseInt(x, 2)))); } catch (e) { throw new PlexityError("'dari_biner_teks' menghasilkan byte UTF-8 yang tidak valid."); } },
      balik_kata: (a) => { needN("balik_kata", a, 1); return S2("balik_kata", a[0]).split(/(\s+)/).map((w) => Array.from(w).reverse().join("")).join(""); },
    });
    const nbr = (nm, g, n) => { if (!(g instanceof Map)) throw new PlexityError("'" + nm + "' membutuhkan graf berupa kamus: {A: [\"B\", \"C\"]}."); const v = g.get(n); if (Array.isArray(v)) return v.map((x) => ({ k: x, w: 1 })); if (v instanceof Map) return Array.from(v).map(([k, w]) => { if (!isNum(w) || w < 0) throw new PlexityError("'" + nm + "' membutuhkan bobot angka tidak negatif."); return { k, w }; }); return []; };
    mod("graf", {
      bfs: (a) => { needN("bfs", a, 2); const g = a[0], s = a[1], seen = new Set([s]), q = [s], out = []; while (q.length) { const u = q.shift(); out.push(u); for (const { k } of nbr("bfs", g, u)) if (!seen.has(k)) { seen.add(k); q.push(k); } } return out; },
      dfs: (a) => { needN("dfs", a, 2); const g = a[0], seen = new Set(), out = []; const go = (u) => { seen.add(u); out.push(u); for (const { k } of nbr("dfs", g, u)) if (!seen.has(k)) go(k); }; go(a[1]); return out; },
      jalur: (a) => { needN("jalur", a, 3); const g = a[0], s = a[1], t = a[2], prev = new Map([[s, null]]), q = [s]; while (q.length) { const u = q.shift(); if (u === t) break; for (const { k } of nbr("jalur", g, u)) if (!prev.has(k)) { prev.set(k, u); q.push(k); } } if (!prev.has(t)) return null; const r = []; for (let c = t; c !== null; c = prev.get(c)) r.push(c); return r.reverse(); },
      dijkstra: (a) => { needN("dijkstra", a, 3); const g = a[0], s = a[1], t = a[2], dist = new Map([[s, 0]]), prev = new Map(), done = new Set(); for (;;) { let u, best = Infinity; for (const [k, d] of dist) if (!done.has(k) && d < best) { best = d; u = k; } if (u === undefined || u === t) break; done.add(u); for (const { k, w } of nbr("dijkstra", g, u)) { const nd = best + w; if (!dist.has(k) || nd < dist.get(k)) { dist.set(k, nd); prev.set(k, u); } } } if (!dist.has(t)) return null; const r = []; for (let c = t; c !== undefined; c = prev.get(c)) r.push(c); return M2({ jarak: dist.get(t), jalur: r.reverse() }); },
      terhubung: (a) => { needN("terhubung", a, 3); const g = a[0], t = a[2], seen = new Set([a[1]]), q = [a[1]]; while (q.length) { const u = q.shift(); if (u === t) return true; for (const { k } of nbr("terhubung", g, u)) if (!seen.has(k)) { seen.add(k); q.push(k); } } return false; },
      urut_topologi: (a) => { needN("urut_topologi", a, 1); const g = a[0]; if (!(g instanceof Map)) throw new PlexityError("'urut_topologi' membutuhkan graf berupa kamus."); const nodes = new Set(g.keys()), indeg = new Map(); for (const u of g.keys()) for (const { k } of nbr("urut_topologi", g, u)) nodes.add(k); for (const n of nodes) indeg.set(n, 0); for (const u of g.keys()) for (const { k } of nbr("urut_topologi", g, u)) indeg.set(k, indeg.get(k) + 1); const q = Array.from(nodes).filter((n) => indeg.get(n) === 0), out = []; while (q.length) { const u = q.shift(); out.push(u); for (const { k } of nbr("urut_topologi", g, u)) { indeg.set(k, indeg.get(k) - 1); if (indeg.get(k) === 0) q.push(k); } } if (out.length !== nodes.size) throw new PlexityError("'urut_topologi' tidak bisa dipakai: graf mengandung siklus."); return out; },
      simpul: (a) => { needN("simpul", a, 1); const g = a[0]; if (!(g instanceof Map)) throw new PlexityError("'simpul' membutuhkan graf berupa kamus."); const s = new Set(g.keys()); for (const u of g.keys()) for (const { k } of nbr("simpul", g, u)) s.add(k); return Array.from(s); },
    });
    const G0 = 9.80665;
    const pos = (nm, x, label) => { N2(nm, x); if (x <= 0) throw new PlexityError("'" + nm + "' membutuhkan " + label + " lebih dari nol."); return x; };
    mod("fisika", {
      gravitasi: G0, kecepatan_cahaya: 299792458, konstanta_gravitasi: 6.6743e-11, konstanta_boltzmann: 1.380649e-23, muatan_elektron: 1.602176634e-19,
      kecepatan: (a) => { needN("kecepatan", a, 2); return N2("kecepatan", a[0]) / pos("kecepatan", a[1], "waktu"); },
      percepatan: (a) => { needN("percepatan", a, 3); return (N2("percepatan", a[1]) - N2("percepatan", a[0])) / pos("percepatan", a[2], "waktu"); },
      gaya: (a) => { needN("gaya", a, 2); return N2("gaya", a[0]) * N2("gaya", a[1]); },
      usaha: (a) => { needN("usaha", a, 2); return N2("usaha", a[0]) * N2("usaha", a[1]); },
      daya: (a) => { needN("daya", a, 2); return N2("daya", a[0]) / pos("daya", a[1], "waktu"); },
      tekanan: (a) => { needN("tekanan", a, 2); return N2("tekanan", a[0]) / pos("tekanan", a[1], "luas"); },
      energi_kinetik: (a) => { needN("energi_kinetik", a, 2); return 0.5 * N2("energi_kinetik", a[0]) * N2("energi_kinetik", a[1]) ** 2; },
      energi_potensial: (a) => { needN("energi_potensial", a, 2, 3); return N2("energi_potensial", a[0]) * (a.length === 3 ? N2("energi_potensial", a[2]) : G0) * N2("energi_potensial", a[1]); },
      waktu_jatuh: (a) => { needN("waktu_jatuh", a, 1); return Math.sqrt(2 * pos("waktu_jatuh", a[0], "tinggi") / G0); },
      tegangan: (a) => { needN("tegangan", a, 2); return N2("tegangan", a[0]) * N2("tegangan", a[1]); },
      arus: (a) => { needN("arus", a, 2); return N2("arus", a[0]) / pos("arus", a[1], "hambatan"); },
      hambatan: (a) => { needN("hambatan", a, 2); return N2("hambatan", a[0]) / pos("hambatan", a[1], "arus"); },
      hambatan_seri: (a) => { const v = a.length === 1 && Array.isArray(a[0]) ? a[0] : a; if (!v.length || !v.every(isNum)) throw new PlexityError("'hambatan_seri' membutuhkan daftar angka."); return v.reduce((s, x) => s + x, 0); },
      hambatan_paralel: (a) => { const v = a.length === 1 && Array.isArray(a[0]) ? a[0] : a; if (!v.length || !v.every((x) => isNum(x) && x > 0)) throw new PlexityError("'hambatan_paralel' membutuhkan daftar angka positif."); return 1 / v.reduce((s, x) => s + 1 / x, 0); },
      frekuensi: (a) => { needN("frekuensi", a, 1); return 1 / pos("frekuensi", a[0], "periode"); },
      panjang_gelombang: (a) => { needN("panjang_gelombang", a, 2); return N2("panjang_gelombang", a[0]) / pos("panjang_gelombang", a[1], "frekuensi"); },
    });
    const sortRes = (arr, cmp) => M2({ hasil: arr, perbandingan: cmp });
    const numList = (nm, v) => { L2(nm, v); if (!v.every((x) => isNum(x) || typeof x === "string")) throw new PlexityError("'" + nm + "' membutuhkan daftar angka atau teks."); return v.slice(); };
    const lt = (x, y) => (typeof x === typeof y ? x < y : String(x) < String(y));
    mod("algoritma", {
      gelembung: (a) => { needN("gelembung", a, 1); const v = numList("gelembung", a[0]); let c = 0; for (let i = 0; i < v.length; i++) { let sw = false; for (let j = 0; j < v.length - 1 - i; j++) { c++; if (lt(v[j + 1], v[j])) { [v[j], v[j + 1]] = [v[j + 1], v[j]]; sw = true; } } if (!sw) break; } return sortRes(v, c); },
      seleksi: (a) => { needN("seleksi", a, 1); const v = numList("seleksi", a[0]); let c = 0; for (let i = 0; i < v.length - 1; i++) { let m = i; for (let j = i + 1; j < v.length; j++) { c++; if (lt(v[j], v[m])) m = j; } if (m !== i) [v[i], v[m]] = [v[m], v[i]]; } return sortRes(v, c); },
      sisip: (a) => { needN("sisip", a, 1); const v = numList("sisip", a[0]); let c = 0; for (let i = 1; i < v.length; i++) { const k = v[i]; let j = i - 1; while (j >= 0) { c++; if (lt(k, v[j])) { v[j + 1] = v[j]; j--; } else break; } v[j + 1] = k; } return sortRes(v, c); },
      gabung: (a) => { needN("gabung", a, 1); let c = 0; const ms = (v) => { if (v.length < 2) return v; const m = v.length >> 1, l = ms(v.slice(0, m)), r = ms(v.slice(m)), o = []; let i = 0, j = 0; while (i < l.length && j < r.length) { c++; o.push(lt(r[j], l[i]) ? r[j++] : l[i++]); } return o.concat(l.slice(i), r.slice(j)); }; return sortRes(ms(numList("gabung", a[0])), c); },
      cepat: (a) => { needN("cepat", a, 1); let c = 0; const qs = (v) => { if (v.length < 2) return v; const p = v[v.length >> 1], l = [], e = [], r = []; for (const x of v) { c++; if (lt(x, p)) l.push(x); else if (lt(p, x)) r.push(x); else e.push(x); } return qs(l).concat(e, qs(r)); }; return sortRes(qs(numList("cepat", a[0])), c); },
      cari_biner: (a) => { needN("cari_biner", a, 2); const v = L2("cari_biner", a[0]); let lo = 0, hi = v.length - 1; while (lo <= hi) { const m = (lo + hi) >> 1; if (eqv(v[m], a[1])) return m; if (lt(v[m], a[1])) lo = m + 1; else hi = m - 1; } return -1; },
      cari_linear: (a) => { needN("cari_linear", a, 2); const v = L2("cari_linear", a[0]); return v.findIndex((x) => eqv(x, a[1])); },
      jarak_edit: (a) => { needN("jarak_edit", a, 2); const s = Array.from(S2("jarak_edit", a[0])), t = Array.from(S2("jarak_edit", a[1])); let p = Array.from({ length: t.length + 1 }, (_, i) => i); for (let i = 1; i <= s.length; i++) { const q = [i]; for (let j = 1; j <= t.length; j++) q[j] = Math.min(p[j] + 1, q[j - 1] + 1, p[j - 1] + (s[i - 1] === t[j - 1] ? 0 : 1)); p = q; } return p[t.length]; },
      lcs: (a) => { needN("lcs", a, 2); const s = Array.from(S2("lcs", a[0])), t = Array.from(S2("lcs", a[1])); const d = Array.from({ length: s.length + 1 }, () => new Array(t.length + 1).fill(0)); for (let i = 1; i <= s.length; i++) for (let j = 1; j <= t.length; j++) d[i][j] = s[i - 1] === t[j - 1] ? d[i - 1][j - 1] + 1 : Math.max(d[i - 1][j], d[i][j - 1]); let i = s.length, j = t.length; const r = []; while (i > 0 && j > 0) { if (s[i - 1] === t[j - 1]) { r.push(s[i - 1]); i--; j--; } else if (d[i - 1][j] >= d[i][j - 1]) i--; else j--; } return r.reverse().join(""); },
      hanoi: (a) => { needN("hanoi", a, 1); const n = Z2("hanoi", a[0]); if (n < 1 || n > 20) throw new PlexityError("'hanoi' membutuhkan jumlah cakram 1 sampai 20."); const out = []; const mv = (k, f, t, v) => { if (k === 0) return; mv(k - 1, f, v, t); out.push([f, t]); mv(k - 1, v, t, f); }; mv(n, "A", "C", "B"); return out; },
    });

    // ----- modul baru 5.8 Rz -----
    const gcdI = (x, y) => { x = Math.abs(x); y = Math.abs(y); while (y) { [x, y] = [y, x % y]; } return x; };
    const frArg = (nm, x) => { if (!Array.isArray(x) || x.length !== 2 || !x.every((v) => Number.isSafeInteger(v))) throw new PlexityError("'" + nm + "' membutuhkan pecahan berupa [pembilang, penyebut] dari bilangan bulat."); if (x[1] === 0) throw new PlexityError("'" + nm + "': penyebut tidak boleh nol."); return x; };
    const nf = (p, q) => { if (q === 0) throw new PlexityError("penyebut tidak boleh nol."); if (q < 0) { p = -p; q = -q; } const g = gcdI(p, q) || 1; p = p / g; q = q / g; if (!Number.isSafeInteger(p) || !Number.isSafeInteger(q)) throw new PlexityError("hasil pecahan terlalu besar."); return [p || 0, q]; };
    mod("pecahan", {
      buat: (a) => { needN("buat", a, 2); return nf(ZI("buat", a[0]), ZI("buat", a[1])); },
      sederhanakan: (a) => { needN("sederhanakan", a, 1); const x = frArg("sederhanakan", a[0]); return nf(x[0], x[1]); },
      tambah: (a) => { needN("tambah", a, 2); const x = frArg("tambah", a[0]), y = frArg("tambah", a[1]); return nf(x[0] * y[1] + y[0] * x[1], x[1] * y[1]); },
      kurang: (a) => { needN("kurang", a, 2); const x = frArg("kurang", a[0]), y = frArg("kurang", a[1]); return nf(x[0] * y[1] - y[0] * x[1], x[1] * y[1]); },
      kali: (a) => { needN("kali", a, 2); const x = frArg("kali", a[0]), y = frArg("kali", a[1]); return nf(x[0] * y[0], x[1] * y[1]); },
      bagi: (a) => { needN("bagi", a, 2); const x = frArg("bagi", a[0]), y = frArg("bagi", a[1]); if (y[0] === 0) throw new PlexityError("'bagi' tidak bisa membagi dengan pecahan nol."); return nf(x[0] * y[1], x[1] * y[0]); },
      banding: (a) => { needN("banding", a, 2); const x = frArg("banding", a[0]), y = frArg("banding", a[1]); const d = x[0] * y[1] * Math.sign(x[1]) * Math.sign(y[1]) - y[0] * x[1] * Math.sign(x[1]) * Math.sign(y[1]); return d < 0 ? -1 : d > 0 ? 1 : 0; },
      ke_desimal: (a) => { needN("ke_desimal", a, 1); const x = frArg("ke_desimal", a[0]); return x[0] / x[1]; },
      dari_desimal: (a) => { needN("dari_desimal", a, 1, 2); const v = N2("dari_desimal", a[0]); const maks = a.length === 2 ? Z2("dari_desimal", a[1]) : 100000; if (maks < 1) throw new PlexityError("'dari_desimal' membutuhkan penyebut maksimum minimal 1."); let h1 = 1, h0 = 0, k1 = 0, k0 = 1, x = Math.abs(v); for (let i = 0; i < 40; i++) { const ai = Math.floor(x); const h2 = ai * h1 + h0, k2 = ai * k1 + k0; if (k2 > maks) break; h0 = h1; h1 = h2; k0 = k1; k1 = k2; if (Math.abs(x - ai) < 1e-12) break; x = 1 / (x - ai); } return nf((v < 0 ? -1 : 1) * h1, k1 || 1); },
      campuran: (a) => { needN("campuran", a, 1); const x = nf(...frArg("campuran", a[0])); const w = Math.trunc(x[0] / x[1]); return [w, Math.abs(x[0] - w * x[1]), x[1]]; },
      ke_teks: (a) => { needN("ke_teks", a, 1); const x = nf(...frArg("ke_teks", a[0])); return x[1] === 1 ? String(x[0]) : x[0] + "/" + x[1]; },
    });
    const cxArg = (nm, z) => { if (!Array.isArray(z) || z.length !== 2 || !z.every((v) => isNum(v) && !Number.isNaN(v))) throw new PlexityError("'" + nm + "' membutuhkan bilangan kompleks berupa [nyata, imajiner]."); return z; };
    const cxFmt = (v) => String(Number(v.toFixed(10)));
    mod("kompleks", {
      buat: (a) => { needN("buat", a, 2); return [N2("buat", a[0]), N2("buat", a[1])]; },
      tambah: (a) => { needN("tambah", a, 2); const x = cxArg("tambah", a[0]), y = cxArg("tambah", a[1]); return [x[0] + y[0], x[1] + y[1]]; },
      kurang: (a) => { needN("kurang", a, 2); const x = cxArg("kurang", a[0]), y = cxArg("kurang", a[1]); return [x[0] - y[0], x[1] - y[1]]; },
      kali: (a) => { needN("kali", a, 2); const x = cxArg("kali", a[0]), y = cxArg("kali", a[1]); return [x[0] * y[0] - x[1] * y[1], x[0] * y[1] + x[1] * y[0]]; },
      bagi: (a) => { needN("bagi", a, 2); const x = cxArg("bagi", a[0]), y = cxArg("bagi", a[1]); const d = y[0] * y[0] + y[1] * y[1]; if (d === 0) throw new PlexityError("'bagi' tidak bisa membagi dengan nol."); return [(x[0] * y[0] + x[1] * y[1]) / d, (x[1] * y[0] - x[0] * y[1]) / d]; },
      modulus: (a) => { needN("modulus", a, 1); const x = cxArg("modulus", a[0]); return Math.hypot(x[0], x[1]); },
      argumen: (a) => { needN("argumen", a, 1); const x = cxArg("argumen", a[0]); return Math.atan2(x[1], x[0]); },
      sekawan: (a) => { needN("sekawan", a, 1); const x = cxArg("sekawan", a[0]); return [x[0], -x[1] || 0]; },
      pangkat: (a) => { needN("pangkat", a, 2); const x = cxArg("pangkat", a[0]); const n = Z2("pangkat", a[1]); const r = Math.hypot(x[0], x[1]); if (r === 0) { if (n < 0) throw new PlexityError("'pangkat' tidak bisa memangkatkan nol dengan eksponen negatif."); return n === 0 ? [1, 0] : [0, 0]; } const th = Math.atan2(x[1], x[0]), rn = Math.pow(r, n); return [rn * Math.cos(n * th), rn * Math.sin(n * th)]; },
      akar: (a) => { needN("akar", a, 1); const x = cxArg("akar", a[0]); const r = Math.sqrt(Math.hypot(x[0], x[1])), th = Math.atan2(x[1], x[0]) / 2; return [[r * Math.cos(th), r * Math.sin(th)], [-r * Math.cos(th), -r * Math.sin(th)]]; },
      dari_kutub: (a) => { needN("dari_kutub", a, 2); const r = N2("dari_kutub", a[0]), th = N2("dari_kutub", a[1]); return [r * Math.cos(th), r * Math.sin(th)]; },
      ke_teks: (a) => { needN("ke_teks", a, 1); const x = cxArg("ke_teks", a[0]); const re = cxFmt(x[0]), im = cxFmt(Math.abs(x[1])); return re + (x[1] < 0 ? "-" : "+") + im + "i"; },
    });
    const nums58 = (nm, v, min) => { L2(nm, v); if (v.length < (min || 1) || !v.every((x) => isNum(x) && !Number.isNaN(x))) throw new PlexityError("'" + nm + "' membutuhkan daftar angka" + (min > 1 ? " (minimal " + min + " data)" : " yang tidak kosong") + "."); return v; };
    const quant = (s, p) => { const idx = (s.length - 1) * p, lo = Math.floor(idx), hi = Math.ceil(idx); return s[lo] + (s[hi] - s[lo]) * (idx - lo); };
    const meanOf = (v) => v.reduce((s, x) => s + x, 0) / v.length;
    const sdOf = (v) => { const m = meanOf(v); return Math.sqrt(v.reduce((s, x) => s + (x - m) ** 2, 0) / v.length); };
    const pairs58 = (nm, x, y) => { nums58(nm, x, 2); nums58(nm, y, 2); if (x.length !== y.length) throw new PlexityError("'" + nm + "' membutuhkan dua daftar dengan panjang sama."); return [x, y]; };
    mod("analisis", {
      regresi: (a) => { needN("regresi", a, 2); const [x, y] = pairs58("regresi", a[0], a[1]); const mx = meanOf(x), my = meanOf(y); let sxy = 0, sxx = 0, syy = 0; for (let i = 0; i < x.length; i++) { sxy += (x[i] - mx) * (y[i] - my); sxx += (x[i] - mx) ** 2; syy += (y[i] - my) ** 2; } if (sxx === 0) throw new PlexityError("'regresi' membutuhkan nilai x yang tidak semuanya sama."); const b = sxy / sxx; return M2({ kemiringan: b, titik_potong: my - b * mx, r2: syy === 0 ? 1 : (sxy * sxy) / (sxx * syy) }); },
      korelasi: (a) => { needN("korelasi", a, 2); const [x, y] = pairs58("korelasi", a[0], a[1]); const mx = meanOf(x), my = meanOf(y); let sxy = 0, sxx = 0, syy = 0; for (let i = 0; i < x.length; i++) { sxy += (x[i] - mx) * (y[i] - my); sxx += (x[i] - mx) ** 2; syy += (y[i] - my) ** 2; } if (sxx === 0 || syy === 0) throw new PlexityError("'korelasi' membutuhkan data yang bervariasi."); return sxy / Math.sqrt(sxx * syy); },
      kuartil: (a) => { needN("kuartil", a, 1); const s = nums58("kuartil", a[0]).slice().sort((p, q) => p - q); return [quant(s, 0.25), quant(s, 0.5), quant(s, 0.75)]; },
      persentil: (a) => { needN("persentil", a, 2); const s = nums58("persentil", a[0]).slice().sort((p, q) => p - q); const p = N2("persentil", a[1]); if (p < 0 || p > 100) throw new PlexityError("'persentil' membutuhkan nilai 0 sampai 100."); return quant(s, p / 100); },
      rentang: (a) => { needN("rentang", a, 1); const v = nums58("rentang", a[0]); return Math.max(...v) - Math.min(...v); },
      z_skor: (a) => { needN("z_skor", a, 1); const v = nums58("z_skor", a[0]); const m = meanOf(v), sd = sdOf(v); return v.map((x) => (sd === 0 ? 0 : (x - m) / sd)); },
      normalisasi: (a) => { needN("normalisasi", a, 1); const v = nums58("normalisasi", a[0]); const lo = Math.min(...v), hi = Math.max(...v); return v.map((x) => (hi === lo ? 0 : (x - lo) / (hi - lo))); },
      rata_bergerak: (a) => { needN("rata_bergerak", a, 2); const v = nums58("rata_bergerak", a[0]); const n = Z2("rata_bergerak", a[1]); if (n < 1 || n > v.length) throw new PlexityError("'rata_bergerak' membutuhkan jendela 1 sampai " + v.length + "."); const o = []; for (let i = 0; i + n <= v.length; i++) o.push(meanOf(v.slice(i, i + n))); return o; },
      histogram: (a) => { needN("histogram", a, 1, 2); const v = nums58("histogram", a[0]); const n = a.length === 2 ? Z2("histogram", a[1]) : 5; if (n < 1 || n > 100) throw new PlexityError("'histogram' membutuhkan 1 sampai 100 kotak."); const lo = Math.min(...v), hi = Math.max(...v), w = (hi - lo) / n || 1; const c = new Array(n).fill(0); for (const x of v) c[Math.min(n - 1, Math.floor((x - lo) / w))]++; return c.map((k, i) => [lo + i * w, lo + (i + 1) * w, k]); },
      pencilan: (a) => { needN("pencilan", a, 1); const v = nums58("pencilan", a[0]); const s = v.slice().sort((p, q) => p - q), q1 = quant(s, 0.25), q3 = quant(s, 0.75), r = q3 - q1; return v.filter((x) => x < q1 - 1.5 * r || x > q3 + 1.5 * r); },
    });
    const txt58 = (x) => toText(x);
    const wlen = (s) => Array.from(s).length;
    mod("tampil", {
      tabel: (a) => { needN("tabel", a, 1, 2); const rows = L2("tabel", a[0]); if (!rows.length || !rows.every(Array.isArray)) throw new PlexityError("'tabel' membutuhkan daftar baris, tiap baris berupa daftar."); const head = a.length === 2 ? truthy(a[1]) : true; const cells = rows.map((r) => r.map(txt58)); const nc = Math.max(...cells.map((r) => r.length)); const w = new Array(nc).fill(0); for (const r of cells) r.forEach((c, i) => { w[i] = Math.max(w[i], wlen(c)); }); const pad = (c, n) => c + " ".repeat(n - wlen(c)); const line = "+" + w.map((n) => "-".repeat(n + 2)).join("+") + "+"; const fmt = (r) => "| " + w.map((n, i) => pad(r[i] === undefined ? "" : r[i], n)).join(" | ") + " |"; const out = [line]; cells.forEach((r, i) => { out.push(fmt(r)); if (i === 0 && head && cells.length > 1) out.push(line); }); out.push(line); return out.join("\n"); },
      bar: (a) => { needN("bar", a, 2, 3); const v = N2("bar", a[0]), m = N2("bar", a[1]); const w = a.length === 3 ? Z2("bar", a[2]) : 20; if (m <= 0) throw new PlexityError("'bar' membutuhkan nilai maksimum lebih dari nol."); if (w < 1 || w > 200) throw new PlexityError("'bar' membutuhkan lebar 1 sampai 200."); const f = Math.max(0, Math.min(1, v / m)); const n = Math.round(f * w); return "\u2588".repeat(n) + "\u2591".repeat(w - n) + " " + Math.round(f * 100) + "%"; },
      kotak: (a) => { needN("kotak", a, 1); const ls = S2("kotak", a[0]).split("\n"); const w = Math.max(...ls.map(wlen)); return ["\u250C" + "\u2500".repeat(w + 2) + "\u2510"].concat(ls.map((l) => "\u2502 " + l + " ".repeat(w - wlen(l)) + " \u2502"), ["\u2514" + "\u2500".repeat(w + 2) + "\u2518"]).join("\n"); },
      garis: (a) => { needN("garis", a, 1, 2); const n = Z2("garis", a[0]); if (n < 0 || n > 500) throw new PlexityError("'garis' membutuhkan panjang 0 sampai 500."); const c = a.length === 2 ? S2("garis", a[1]) : "-"; if (!c) throw new PlexityError("'garis' membutuhkan karakter yang tidak kosong."); return c.repeat(n); },
      batang: (a) => { needN("batang", a, 1, 2); let es; if (a[0] instanceof Map) es = Array.from(a[0]).map(([k, v]) => [String(k), v]); else es = L2("batang", a[0]).map((p) => { if (!Array.isArray(p) || p.length !== 2) throw new PlexityError("'batang' membutuhkan kamus atau daftar pasangan [nama, nilai]."); return [txt58(p[0]), p[1]]; }); if (!es.length || !es.every((p) => isNum(p[1]))) throw new PlexityError("'batang' membutuhkan nilai angka."); const w = a.length === 2 ? Z2("batang", a[1]) : 30; if (w < 1 || w > 200) throw new PlexityError("'batang' membutuhkan lebar 1 sampai 200."); const m = Math.max(...es.map((p) => p[1]), 0) || 1, lw = Math.max(...es.map((p) => wlen(p[0]))); return es.map((p) => p[0] + " ".repeat(lw - wlen(p[0])) + " | " + "\u2588".repeat(Math.max(0, Math.round(Math.max(0, p[1]) / m * w))) + " " + p[1]).join("\n"); },
    });
    const emptyErr = (nm) => new PlexityError(nm + " kosong, tidak ada yang bisa diambil.");
    mod("struktur", {
      tumpukan: (a) => { needN("tumpukan", a, 0); const it = []; return M2({ dorong: (b) => { needN("dorong", b, 1); it.push(b[0]); return it.length; }, ambil: (b) => { needN("ambil", b, 0); if (!it.length) throw emptyErr("tumpukan"); return it.pop(); }, intip: (b) => { needN("intip", b, 0); if (!it.length) throw emptyErr("tumpukan"); return it[it.length - 1]; }, habis: () => it.length === 0, ukuran: () => it.length, isi: () => it.slice(), bersihkan: () => { it.length = 0; return null; } }); },
      antrean: (a) => { needN("antrean", a, 0); const it = []; return M2({ dorong: (b) => { needN("dorong", b, 1); it.push(b[0]); return it.length; }, ambil: (b) => { needN("ambil", b, 0); if (!it.length) throw emptyErr("antrean"); return it.shift(); }, intip: (b) => { needN("intip", b, 0); if (!it.length) throw emptyErr("antrean"); return it[0]; }, habis: () => it.length === 0, ukuran: () => it.length, isi: () => it.slice(), bersihkan: () => { it.length = 0; return null; } }); },
      prioritas: (a) => { needN("prioritas", a, 0); const it = []; let seq = 0; return M2({ dorong: (b) => { needN("dorong", b, 2); const p = N2("dorong", b[1]); const e = { v: b[0], p, s: seq++ }; let i = it.length; while (i > 0 && (it[i - 1].p > p)) i--; it.splice(i, 0, e); return it.length; }, ambil: (b) => { needN("ambil", b, 0); if (!it.length) throw emptyErr("antrean prioritas"); return it.shift().v; }, intip: (b) => { needN("intip", b, 0); if (!it.length) throw emptyErr("antrean prioritas"); return it[0].v; }, habis: () => it.length === 0, ukuran: () => it.length, isi: () => it.map((e) => e.v), bersihkan: () => { it.length = 0; return null; } }); },
      cache: (a) => { needN("cache", a, 1); const cap = Z2("cache", a[0]); if (cap < 1 || cap > 100000) throw new PlexityError("'cache' membutuhkan kapasitas 1 sampai 100000."); const m = new Map(); return M2({ simpan: (b) => { needN("simpan", b, 2); const k = keyOf(b[0]); m.delete(k); m.set(k, b[1]); if (m.size > cap) m.delete(m.keys().next().value); return null; }, ambil: (b) => { needN("ambil", b, 1, 2); const k = keyOf(b[0]); if (!m.has(k)) return b.length === 2 ? b[1] : null; const v = m.get(k); m.delete(k); m.set(k, v); return v; }, ada: (b) => { needN("ada", b, 1); return m.has(keyOf(b[0])); }, ukuran: () => m.size, kunci: () => Array.from(m.keys()), bersihkan: () => { m.clear(); return null; } }); },
    });
    const rngOf = (rnd) => M2({
      angka: (b) => { needN("angka", b, 0); return rnd(); },
      antara: (b) => { needN("antara", b, 2); const lo = Z2("antara", b[0]), hi = Z2("antara", b[1]); if (hi < lo) throw new PlexityError("'antara' membutuhkan batas bawah <= batas atas."); return lo + Math.floor(rnd() * (hi - lo + 1)); },
      pilih: (b) => { needN("pilih", b, 1); const v = L2("pilih", b[0]); if (!v.length) throw new PlexityError("'pilih' membutuhkan daftar yang tidak kosong."); return v[Math.floor(rnd() * v.length)]; },
      kocok: (b) => { needN("kocok", b, 1); const v = L2("kocok", b[0]).slice(); for (let i = v.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [v[i], v[j]] = [v[j], v[i]]; } return v; },
      dadu: (b) => { needN("dadu", b, 0, 1); const s = b.length ? Z2("dadu", b[0]) : 6; if (s < 2) throw new PlexityError("'dadu' membutuhkan minimal 2 sisi."); return 1 + Math.floor(rnd() * s); },
      koin: (b) => { needN("koin", b, 0); return rnd() < 0.5 ? "kepala" : "ekor"; },
    });
    mod("simulasi", {
      benih: (a) => { needN("benih", a, 1); let s = Z2("benih", a[0]) >>> 0; return rngOf(() => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }); },
      acak: (a) => { needN("acak", a, 0); return rngOf(Math.random); },
      lempar_dadu: (a) => { needN("lempar_dadu", a, 1, 2); const n = Z2("lempar_dadu", a[0]), s = a.length === 2 ? Z2("lempar_dadu", a[1]) : 6; if (n < 0 || n > 100000 || s < 2) throw new PlexityError("'lempar_dadu' membutuhkan 0 sampai 100000 lemparan dan minimal 2 sisi."); return Array.from({ length: n }, () => 1 + Math.floor(Math.random() * s)); },
      lempar_koin: (a) => { needN("lempar_koin", a, 1); const n = Z2("lempar_koin", a[0]); if (n < 0 || n > 1000000) throw new PlexityError("'lempar_koin' membutuhkan 0 sampai 1000000 lemparan."); let k = 0; for (let i = 0; i < n; i++) if (Math.random() < 0.5) k++; return M2({ kepala: k, ekor: n - k }); },
      monte_carlo_pi: (a) => { needN("monte_carlo_pi", a, 0, 1); const n = a.length ? Z2("monte_carlo_pi", a[0]) : 100000; if (n < 1 || n > 2000000) throw new PlexityError("'monte_carlo_pi' membutuhkan 1 sampai 2000000 titik."); let k = 0; for (let i = 0; i < n; i++) { const x = Math.random(), y = Math.random(); if (x * x + y * y <= 1) k++; } return 4 * k / n; },
      jalan_acak: (a) => { needN("jalan_acak", a, 1); const n = Z2("jalan_acak", a[0]); if (n < 0 || n > 1000000) throw new PlexityError("'jalan_acak' membutuhkan 0 sampai 1000000 langkah."); let x = 0, y = 0; for (let i = 0; i < n; i++) { const d = Math.floor(Math.random() * 4); if (d === 0) x++; else if (d === 1) x--; else if (d === 2) y++; else y--; } return [x, y]; },
    });
    // metode baru 5.8 Rz
    const MD = I.methods;
    MD.daftar.kocok = (t, a) => { I.need("kocok", a, 0); const v = t.slice(); for (let i = v.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [v[i], v[j]] = [v[j], v[i]]; } return v; };
    MD.daftar.sampel = (t, a) => { I.need("sampel", a, 1); const n = I.intArg("sampel", a[0]); if (n < 0 || n > t.length) throw new PlexityError("'sampel' membutuhkan 0 sampai " + t.length + " item."); return MD.daftar.kocok(t, []).slice(0, n); };
    MD.daftar.terbesar = (t, a) => { I.need("terbesar", a, 1); const n = I.intArg("terbesar", a[0]); if (!t.every(isNum)) throw new PlexityError("'terbesar' membutuhkan daftar angka."); return t.slice().sort((x, y) => y - x).slice(0, Math.max(0, n)); };
    MD.daftar.terkecil = (t, a) => { I.need("terkecil", a, 1); const n = I.intArg("terkecil", a[0]); if (!t.every(isNum)) throw new PlexityError("'terkecil' membutuhkan daftar angka."); return t.slice().sort((x, y) => x - y).slice(0, Math.max(0, n)); };
    MD.teks.pangkas = (t, a) => { I.need("pangkas", a, 1, 2); const n = I.intArg("pangkas", a[0]); const suf = a.length === 2 ? I.strArg("pangkas", a[1]) : "..."; const cs = Array.from(t); if (n < 0) throw new PlexityError("'pangkas' membutuhkan panjang tidak negatif."); return cs.length <= n ? t : cs.slice(0, Math.max(0, n - Array.from(suf).length)).join("") + suf; };
    MD.teks.hitung_kata = (t, a) => { I.need("hitung_kata", a, 0); const s = t.trim(); return s ? s.split(/\s+/).length : 0; };
    MD.angka.klem = (t, a) => { I.need("klem", a, 2); const lo = I.numArg("klem", a[0]), hi = I.numArg("klem", a[1]); if (lo > hi) throw new PlexityError("'klem' membutuhkan batas bawah <= batas atas."); return Math.min(hi, Math.max(lo, t)); };
    MD.angka.prima = (t, a) => { I.need("prima", a, 0); return Number.isInteger(t) && t >= 2 && (() => { for (let i = 2; i * i <= t; i++) if (t % i === 0) return false; return true; })(); };
    MD.angka.digit = (t, a) => { I.need("digit", a, 0); if (!Number.isInteger(t)) throw new PlexityError("'digit' membutuhkan bilangan bulat."); return String(Math.abs(t)).split("").map(Number); };
    MD.angka.persen_dari = (t, a) => { I.need("persen_dari", a, 1); const n = I.numArg("persen_dari", a[0]); if (n === 0) throw new PlexityError("'persen_dari' tidak bisa dengan total nol."); return t / n * 100; };

    // ----- modul baru 5.9 Rz -----
    const STOP = new Set("yang dan di ke dari untuk pada dengan ini itu adalah atau juga dalam akan tidak sebagai oleh karena saya kamu kita mereka ada bisa dapat lebih sudah telah para saat agar jika maka serta bagi antara ia dia kami anda sebuah suatu hal itu pun lagi masih sangat hanya setelah sebelum ketika bahwa namun tetapi".split(" "));
    const wordsOf = (t) => (t.toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}'-]*/gu) || []);
    const topWords = (ws, n) => { const m = new Map(); for (const w of ws) m.set(w, (m.get(w) || 0) + 1); return Array.from(m).sort((x, y) => y[1] - x[1] || (x[0] < y[0] ? -1 : 1)).slice(0, n).map(([w, c]) => [w, c]); };
    const posInt = (nm, v, lo, hi) => { Z2(nm, v); if (v < lo || v > hi) throw new PlexityError("'" + nm + "' membutuhkan angka " + lo + " sampai " + hi + "."); return v; };
    mod("ekstrak", {
      angka: (a) => { needN("angka", a, 1); return (S2("angka", a[0]).match(/-?\d+(?:\.\d+)?/g) || []).map(Number); },
      email: (a) => { needN("email", a, 1); return S2("email", a[0]).match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g) || []; },
      url: (a) => { needN("url", a, 1); return (S2("url", a[0]).match(/https?:\/\/[^\s<>"')]+/g) || []).map((u) => u.replace(/[.,;:!?]+$/, "")); },
      tagar: (a) => { needN("tagar", a, 1); return S2("tagar", a[0]).match(/#[\p{L}\p{N}_]+/gu) || []; },
      sebutan: (a) => { needN("sebutan", a, 1); return S2("sebutan", a[0]).match(/(?<![\w.])@[\p{L}\p{N}_]+/gu) || []; },
      tanggal: (a) => { needN("tanggal", a, 1); return S2("tanggal", a[0]).match(/\b\d{4}-\d{2}-\d{2}\b|\b\d{1,2}\/\d{1,2}\/\d{4}\b/g) || []; },
      telepon: (a) => { needN("telepon", a, 1); return (S2("telepon", a[0]).match(/(?:\+62|62|0)8\d{8,11}\b/g) || []); },
    });
    const bmiOf = (nm, w, h) => { if (w <= 0 || h <= 0) throw new PlexityError("'" + nm + "' membutuhkan berat dan tinggi lebih dari 0."); return w / Math.pow(h / 100, 2); };
    mod("kesehatan", {
      bmi: (a) => { needN("bmi", a, 2); return Math.round(bmiOf("bmi", N2("bmi", a[0]), N2("bmi", a[1])) * 10) / 10; },
      kategori_bmi: (a) => { needN("kategori_bmi", a, 1); const b = N2("kategori_bmi", a[0]); if (b <= 0) throw new PlexityError("'kategori_bmi' membutuhkan BMI lebih dari 0."); return b < 18.5 ? "berat kurang" : b < 25 ? "normal" : b < 30 ? "berat lebih" : "obesitas"; },
      bmr: (a) => { needN("bmr", a, 4); const w = N2("bmr", a[0]), h = N2("bmr", a[1]), u = N2("bmr", a[2]), jk = S2("bmr", a[3]).toLowerCase(); if (w <= 0 || h <= 0 || u <= 0) throw new PlexityError("'bmr' membutuhkan berat, tinggi, dan umur lebih dari 0."); if (jk !== "pria" && jk !== "wanita") throw new PlexityError("'bmr' menerima jenis kelamin \"pria\" atau \"wanita\"."); return Math.round(10 * w + 6.25 * h - 5 * u + (jk === "pria" ? 5 : -161)); },
      kalori_harian: (a) => { needN("kalori_harian", a, 2); const b = N2("kalori_harian", a[0]), k = S2("kalori_harian", a[1]).toLowerCase(), f = { rendah: 1.2, ringan: 1.375, sedang: 1.55, tinggi: 1.725, "sangat tinggi": 1.9 }[k]; if (!f) throw new PlexityError("'kalori_harian' mengenal aktivitas: rendah, ringan, sedang, tinggi, sangat tinggi."); return Math.round(b * f); },
      detak_maks: (a) => { needN("detak_maks", a, 1); const u = N2("detak_maks", a[0]); if (u <= 0 || u > 120) throw new PlexityError("'detak_maks' menerima umur 1 sampai 120."); return Math.round(220 - u); },
      air_harian: (a) => { needN("air_harian", a, 1); const w = N2("air_harian", a[0]); if (w <= 0) throw new PlexityError("'air_harian' membutuhkan berat lebih dari 0."); return Math.round(w * 30); },
    });
    const PAL_D = ["Budi", "Siti", "Agus", "Dewi", "Rina", "Andi", "Wulan", "Bayu", "Citra", "Dimas", "Eka", "Fajar", "Gita", "Hendra", "Intan", "Joko", "Kartika", "Lestari", "Mira", "Nanda"];
    const PAL_B = ["Santoso", "Wijaya", "Pratama", "Lestari", "Hidayat", "Saputra", "Kusuma", "Nugroho", "Putri", "Rahman", "Setiawan", "Wibowo"];
    const PAL_K = ["Jakarta", "Bandung", "Surabaya", "Medan", "Yogyakarta", "Makassar", "Semarang", "Denpasar", "Palembang", "Malang"];
    const PAL_W = "dan yang di ke dari untuk dengan pada ini itu belajar membuat program bahasa sederhana kode mudah cepat teman kita bisa hari baru bermain data contoh menulis membaca".split(" ");
    const pick1 = (l) => l[Math.floor(Math.random() * l.length)];
    const palNama = () => pick1(PAL_D) + " " + pick1(PAL_B);
    const palEmail = (n) => n.toLowerCase().replace(/[^a-z]+/g, ".") + (10 + Math.floor(Math.random() * 90)) + "@example.com";
    const palHp = () => "0812" + String(Math.floor(Math.random() * 1e7)).padStart(7, "0");
    mod("palsu", {
      nama: (a) => { needN("nama", a, 0); return palNama(); },
      email: (a) => { needN("email", a, 0, 1); return palEmail(a.length ? S2("email", a[0]) : palNama()); },
      telepon: (a) => { needN("telepon", a, 0); return palHp(); },
      kalimat: (a) => { needN("kalimat", a, 0, 1); const n = a.length ? Z2("kalimat", a[0]) : 8; if (n < 1 || n > 200) throw new PlexityError("'kalimat' menerima 1 sampai 200 kata."); const w = Array.from({ length: n }, () => pick1(PAL_W)); return w[0].charAt(0).toUpperCase() + w[0].slice(1) + (n > 1 ? " " + w.slice(1).join(" ") : "") + "."; },
      tanggal: (a) => { needN("tanggal", a, 0, 2); const y1 = a.length > 0 ? Z2("tanggal", a[0]) : 1990, y2 = a.length > 1 ? Z2("tanggal", a[1]) : 2005; if (y1 > y2 || y1 < 1 || y2 > 9999) throw new PlexityError("'tanggal' membutuhkan rentang tahun yang valid."); const y = y1 + Math.floor(Math.random() * (y2 - y1 + 1)), m = 1 + Math.floor(Math.random() * 12), dim = new Date(Date.UTC(y, m, 0)).getUTCDate(), d = 1 + Math.floor(Math.random() * dim); return String(y).padStart(4, "0") + "-" + String(m).padStart(2, "0") + "-" + String(d).padStart(2, "0"); },
      pengguna: (a) => { needN("pengguna", a, 0); const n = palNama(), m = new Map(); m.set("nama", n); m.set("email", palEmail(n)); m.set("telepon", palHp()); m.set("umur", 17 + Math.floor(Math.random() * 40)); m.set("kota", pick1(PAL_K)); return m; },
    });
    mod("bagan", {
      sparkline: (a) => { needN("sparkline", a, 1); const v = a[0]; if (!Array.isArray(v) || !v.length) throw new PlexityError("'sparkline' membutuhkan daftar angka yang tidak kosong."); const n = v.map((x) => N2("sparkline", x)), lo = Math.min(...n), hi = Math.max(...n), G8 = "\u2581\u2582\u2583\u2584\u2585\u2586\u2587\u2588"; return n.map((x) => (hi === lo ? G8[3] : G8[Math.round((x - lo) / (hi - lo) * 7)])).join(""); },
      bar: (a) => { needN("bar", a, 2, 3); const x = N2("bar", a[0]), mx = N2("bar", a[1]), w = a.length > 2 ? Z2("bar", a[2]) : 20; if (mx <= 0) throw new PlexityError("'bar' membutuhkan nilai maksimum lebih dari 0."); if (w < 1 || w > 200) throw new PlexityError("'bar' menerima lebar 1 sampai 200."); const f = Math.max(0, Math.min(w, Math.round(x / mx * w))); return "\u2588".repeat(f) + "\u2591".repeat(w - f); },
      batang: (a) => { needN("batang", a, 1, 2); const src = a[0], w = a.length > 1 ? Z2("batang", a[1]) : 20; if (w < 1 || w > 200) throw new PlexityError("'batang' menerima lebar 1 sampai 200."); const rows = src instanceof Map ? Array.from(src.entries()) : (Array.isArray(src) ? src : null); if (!rows || !rows.length) throw new PlexityError("'batang' membutuhkan kamus atau daftar pasangan [label, nilai] yang tidak kosong."); const items = rows.map((p) => { if (!Array.isArray(p) || p.length !== 2) throw new PlexityError("'batang' membutuhkan pasangan [label, nilai]."); return [toText(p[0]), N2("batang", p[1])]; }); const mx = Math.max(...items.map((p) => p[1]), 0), lw = Math.max(...items.map((p) => Array.from(p[0]).length)); return items.map((p) => { const f = mx > 0 ? Math.max(0, Math.round(p[1] / mx * w)) : 0; return p[0] + " ".repeat(lw - Array.from(p[0]).length) + " | " + "\u2588".repeat(f) + " " + p[1]; }).join("\n"); },
      histogram: (a) => { needN("histogram", a, 1, 2); const v = a[0], k = a.length > 1 ? Z2("histogram", a[1]) : 5; if (!Array.isArray(v) || !v.length) throw new PlexityError("'histogram' membutuhkan daftar angka yang tidak kosong."); if (k < 1 || k > 50) throw new PlexityError("'histogram' menerima 1 sampai 50 kotak."); const n = v.map((x) => N2("histogram", x)), lo = Math.min(...n), hi = Math.max(...n), step = (hi - lo) / k || 1, cnt = new Array(k).fill(0); for (const x of n) cnt[Math.min(k - 1, Math.floor((x - lo) / step))]++; const fm = (x) => String(Math.round(x * 100) / 100); const lab = cnt.map((_, i) => fm(lo + i * step) + " - " + fm(i === k - 1 ? hi : lo + (i + 1) * step)), lw = Math.max(...lab.map((s) => s.length)); return cnt.map((c, i) => lab[i] + " ".repeat(lw - lab[i].length) + " | " + "\u2588".repeat(c) + " " + c).join("\n"); },
    });
    const BLN75 = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"], HRI75 = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
    const parseTgl75 = (nm, t) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t); if (!m) throw new PlexityError("'" + nm + "' membutuhkan tanggal berbentuk 2026-12-21."); const y = +m[1], mo = +m[2], d = +m[3], dt = new Date(Date.UTC(y, mo - 1, d)); if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) throw new PlexityError("'" + nm + "' menerima tanggal yang tidak ada di kalender."); return { y, mo, d, w: dt.getUTCDay() }; };
    const idNum75 = (x, d) => { const s = Math.abs(x).toFixed(d).split("."); return (x < 0 && Number(Math.abs(x).toFixed(d)) !== 0 ? "-" : "") + s[0].replace(/\B(?=(\d{3})+(?!\d))/g, ".") + (s[1] ? "," + s[1] : ""); };
    mod("rapi", {
      tanggal: (a) => { needN("tanggal", a, 1); const p = parseTgl75("tanggal", S2("tanggal", a[0])); return p.d + " " + BLN75[p.mo - 1] + " " + p.y; },
      hari_tanggal: (a) => { needN("hari_tanggal", a, 1); const p = parseTgl75("hari_tanggal", S2("hari_tanggal", a[0])); return HRI75[p.w] + ", " + p.d + " " + BLN75[p.mo - 1] + " " + p.y; },
      durasi: (a) => { needN("durasi", a, 1); const s = Z2("durasi", a[0]); if (s < 0) throw new PlexityError("'durasi' membutuhkan detik tidak negatif."); const u = [["hari", 86400], ["jam", 3600], ["menit", 60], ["detik", 1]]; let r = s; const o = []; for (const [n, k] of u) { const q = Math.floor(r / k); r -= q * k; if (q) o.push(q + " " + n); } return o.length ? o.join(" ") : "0 detik"; },
      daftar: (a) => { needN("daftar", a, 1); const v = a[0]; if (!Array.isArray(v)) throw new PlexityError("'daftar' membutuhkan daftar."); const t = v.map((x) => toText(x)); return t.length < 3 ? t.join(" dan ") : t.slice(0, -1).join(", ") + ", dan " + t[t.length - 1]; },
      angka: (a) => { needN("angka", a, 1, 2); const x = N2("angka", a[0]), d = a.length > 1 ? Z2("angka", a[1]) : 0; if (d < 0 || d > 10) throw new PlexityError("'angka' menerima desimal 0 sampai 10."); return idNum75(x, d); },
      persen: (a) => { needN("persen", a, 1, 2); const x = N2("persen", a[0]), d = a.length > 1 ? Z2("persen", a[1]) : 0; if (d < 0 || d > 10) throw new PlexityError("'persen' menerima desimal 0 sampai 10."); return idNum75(x * 100, d) + "%"; },
      urutan: (a) => { needN("urutan", a, 1); const n = Z2("urutan", a[0]); if (n < 1) throw new PlexityError("'urutan' membutuhkan bilangan bulat positif."); return "ke-" + n; },
    });
    const sukuKata76 = (w) => {
      const ch = Array.from(w), lc = ch.map((c) => c.toLowerCase()), U = [];
      let i = 0;
      while (i < ch.length) {
        const c = lc[i], two = c + (lc[i + 1] || "");
        if ("aiueo".includes(c)) {
          if (i + 2 === ch.length && (two === "ai" || two === "au" || two === "oi")) { U.push({ v: true, s: ch[i] + ch[i + 1] }); i += 2; continue; }
          U.push({ v: true, s: ch[i] }); i++; continue;
        }
        if (two === "ng" || two === "ny" || two === "sy" || two === "kh") { U.push({ v: false, s: ch[i] + ch[i + 1] }); i += 2; continue; }
        U.push({ v: false, s: ch[i] }); i++;
      }
      const vi = []; U.forEach((u, k) => { if (u.v) vi.push(k); });
      if (vi.length < 2) return [w];
      const cuts = [];
      for (let k = 0; k + 1 < vi.length; k++) { const m = vi[k + 1] - vi[k] - 1; cuts.push(m <= 1 ? vi[k] : vi[k] + 1); }
      const out = []; let from = 0;
      for (const c of cuts) { out.push(U.slice(from, c + 1).map((u) => u.s).join("")); from = c + 1; }
      out.push(U.slice(from).map((u) => u.s).join(""));
      return out;
    };
    const SKIP76 = new Set(["dan", "yang", "di", "ke", "dari", "untuk", "atau", "pada", "dengan"]);
    const PART76 = new Set(["bin", "binti", "van", "von", "de", "der", "al"]);
    mod("ejaan", {
      suku_kata: (a) => { needN("suku_kata", a, 1); const w = S2("suku_kata", a[0]); if (!/^\p{L}+$/u.test(w)) throw new PlexityError("'suku_kata' membutuhkan satu kata yang hanya berisi huruf."); return sukuKata76(w); },
      jumlah_suku: (a) => { needN("jumlah_suku", a, 1); const w = S2("jumlah_suku", a[0]); if (!/^\p{L}+$/u.test(w)) throw new PlexityError("'jumlah_suku' membutuhkan satu kata yang hanya berisi huruf."); return sukuKata76(w).length; },
      singkatan: (a) => { needN("singkatan", a, 1); return S2("singkatan", a[0]).split(/[\s-]+/).filter((w) => w && !SKIP76.has(w.toLowerCase())).map((w) => Array.from(w)[0].toUpperCase()).join(""); },
      inisial: (a) => { needN("inisial", a, 1); return S2("inisial", a[0]).split(/\s+/).filter(Boolean).map((w) => Array.from(w)[0].toUpperCase()).join(""); },
      nama_kapital: (a) => { needN("nama_kapital", a, 1); return S2("nama_kapital", a[0]).trim().split(/\s+/).filter(Boolean).map((w, i) => { const l = w.toLowerCase(); if (i > 0 && PART76.has(l)) return l; const c = Array.from(l); return c[0].toUpperCase() + c.slice(1).join(""); }).join(" "); },
    });
    const GRD76 = { A: 4, B: 3, C: 2, D: 1, E: 0 };
    mod("rapor", {
      huruf: (a) => { needN("huruf", a, 1); const n = N2("huruf", a[0]); if (n < 0 || n > 100) throw new PlexityError("'huruf' menerima nilai 0 sampai 100."); return n >= 85 ? "A" : n >= 70 ? "B" : n >= 55 ? "C" : n >= 40 ? "D" : "E"; },
      bobot: (a) => { needN("bobot", a, 1); const h = S2("bobot", a[0]).toUpperCase(); if (!(h in GRD76)) throw new PlexityError("'bobot' menerima huruf A, B, C, D, atau E."); return GRD76[h]; },
      ip: (a) => { needN("ip", a, 1); const v = a[0]; if (!Array.isArray(v) || !v.length) throw new PlexityError("'ip' membutuhkan daftar pasangan [huruf, sks] yang tidak kosong."); let tot = 0, sks = 0; for (const p of v) { if (!Array.isArray(p) || p.length !== 2) throw new PlexityError("'ip' membutuhkan pasangan [huruf, sks]."); const h = S2("ip", p[0]).toUpperCase(), s = N2("ip", p[1]); if (!(h in GRD76) || s <= 0) throw new PlexityError("'ip' membutuhkan huruf A sampai E dan sks lebih dari 0."); tot += GRD76[h] * s; sks += s; } return Math.round(tot / sks * 100) / 100; },
      peringkat: (a) => { needN("peringkat", a, 1); const v = a[0]; if (!Array.isArray(v)) throw new PlexityError("'peringkat' membutuhkan daftar angka."); const n = v.map((x) => N2("peringkat", x)); return n.map((x) => 1 + n.filter((y) => y > x).length); },
      lulus: (a) => { needN("lulus", a, 1, 2); return N2("lulus", a[0]) >= (a.length > 1 ? N2("lulus", a[1]) : 60); },
    });
    const ZOD77 = [["Akuarius", 1, 20], ["Pisces", 2, 19], ["Aries", 3, 21], ["Taurus", 4, 20], ["Gemini", 5, 21], ["Kanker", 6, 21], ["Leo", 7, 23], ["Virgo", 8, 23], ["Libra", 9, 23], ["Skorpio", 10, 23], ["Sagitarius", 11, 22], ["Kaprikornus", 12, 22]];
    const SHIO77 = ["Tikus", "Kerbau", "Macan", "Kelinci", "Naga", "Ular", "Kuda", "Kambing", "Monyet", "Ayam", "Anjing", "Babi"];
    const PSR77 = ["Legi", "Pahing", "Pon", "Wage", "Kliwon"];
    const dayNo77 = (p) => Math.round(Date.UTC(p.y, p.mo - 1, p.d) / 86400000);
    const REF77 = Math.round(Date.UTC(1945, 7, 17) / 86400000);
    const pasaran77 = (p) => PSR77[(((dayNo77(p) - REF77) % 5) + 5) % 5];
    const todayTgl77 = () => { const n = new Date(); return { y: n.getUTCFullYear(), mo: n.getUTCMonth() + 1, d: n.getUTCDate() }; };
    const usia77 = (nm, a) => { needN(nm, a, 1, 2); const l = parseTgl75(nm, S2(nm, a[0])), r = a.length > 1 ? parseTgl75(nm, S2(nm, a[1])) : todayTgl77(); if (dayNo77(r) < dayNo77(l)) throw new PlexityError("'" + nm + "' membutuhkan tanggal acuan setelah tanggal lahir."); let th = r.y - l.y, bl = r.mo - l.mo, hr = r.d - l.d; if (hr < 0) { bl--; hr += new Date(Date.UTC(r.y, r.mo - 1, 0)).getUTCDate(); } if (bl < 0) { th--; bl += 12; } return [th, bl, hr]; };
    mod("penanggalan", {
      zodiak: (a) => { needN("zodiak", a, 1); const p = parseTgl75("zodiak", S2("zodiak", a[0])); let r = "Kaprikornus"; for (const [n, m, d] of ZOD77) if (p.mo > m || (p.mo === m && p.d >= d)) r = n; return r; },
      shio: (a) => { needN("shio", a, 1); const y = Z2("shio", a[0]); if (y < 1) throw new PlexityError("'shio' membutuhkan tahun positif."); return SHIO77[(((y - 4) % 12) + 12) % 12]; },
      pasaran: (a) => { needN("pasaran", a, 1); return pasaran77(parseTgl75("pasaran", S2("pasaran", a[0]))); },
      weton: (a) => { needN("weton", a, 1); const p = parseTgl75("weton", S2("weton", a[0])); return HRI75[p.w] + " " + pasaran77(p); },
      usia: (a) => usia77("usia", a)[0],
      usia_lengkap: (a) => { const [t, b, h] = usia77("usia_lengkap", a); return t + " tahun " + b + " bulan " + h + " hari"; },
    });
    const rp77 = (x) => idNum75(x, 0);
    const itemsOf77 = (nm, v) => { if (!Array.isArray(v) || !v.length) throw new PlexityError("'" + nm + "' membutuhkan daftar [nama, harga, jumlah] yang tidak kosong."); return v.map((p) => { if (!Array.isArray(p) || p.length < 2 || p.length > 3) throw new PlexityError("'" + nm + "' membutuhkan item [nama, harga, jumlah]."); const q = p.length === 3 ? N2(nm, p[2]) : 1, h = N2(nm, p[1]); if (h < 0 || q <= 0) throw new PlexityError("'" + nm + "' membutuhkan harga tidak negatif dan jumlah lebih dari 0."); return { n: toText(p[0]), h, q }; }); };
    const pctOf77 = (nm, v) => { const x = N2(nm, v); if (x < 0 || x > 100) throw new PlexityError("'" + nm + "' menerima persen 0 sampai 100."); return x; };
    mod("kasir", {
      subtotal: (a) => { needN("subtotal", a, 1); return Math.round(itemsOf77("subtotal", a[0]).reduce((s, i) => s + i.h * i.q, 0)); },
      struk: (a) => {
        needN("struk", a, 1, 3); const it = itemsOf77("struk", a[0]), dp = a.length > 2 ? pctOf77("struk", a[2]) : 0, pp = a.length > 1 ? pctOf77("struk", a[1]) : 0, W = 36;
        const sub = Math.round(it.reduce((s, i) => s + i.h * i.q, 0)), disc = Math.round(sub * dp / 100), after = sub - disc, ppn = Math.round(after * pp / 100), tot = after + ppn;
        const row = (l, r) => { const sp = W - Array.from(l).length - r.length; return l + " ".repeat(Math.max(1, sp)) + r; };
        const L = it.map((i) => row(i.n + " " + i.q + " x " + rp77(i.h), rp77(Math.round(i.h * i.q))));
        L.push("-".repeat(W), row("Subtotal", rp77(sub)));
        if (dp) L.push(row("Diskon " + dp + "%", "-" + rp77(disc)));
        if (pp) L.push(row("PPN " + pp + "%", rp77(ppn)));
        L.push(row("TOTAL", "Rp " + rp77(tot)));
        return L.join("\n");
      },
      bagi_tagihan: (a) => { needN("bagi_tagihan", a, 2); const t = Z2("bagi_tagihan", a[0]), n = Z2("bagi_tagihan", a[1]); if (t < 0 || n < 1 || n > 1000) throw new PlexityError("'bagi_tagihan' membutuhkan total tidak negatif dan 1 sampai 1000 orang."); const base = Math.floor(t / n), r = t - base * n; return Array.from({ length: n }, (_, i) => base + (i < r ? 1 : 0)); },
    });
    const NOTE78 = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"], NSEMI78 = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
    const midi78 = (nm, t) => { const m = /^([A-Ga-g])([#b]?)(-?\d+)$/.exec(t.trim()); if (!m) throw new PlexityError("'" + nm + "' membutuhkan nada seperti C4, F#3, atau Bb5."); const o = parseInt(m[3], 10); if (o < -1 || o > 9) throw new PlexityError("'" + nm + "' menerima oktaf -1 sampai 9."); return 12 * (o + 1) + NSEMI78[m[1].toUpperCase()] + (m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0); };
    const nada78 = (nm, n) => { if (!Number.isInteger(n) || n < 0 || n > 127) throw new PlexityError("'" + nm + "' menerima nomor MIDI 0 sampai 127."); return NOTE78[n % 12] + (Math.floor(n / 12) - 1); };
    const TANGGA78 = { mayor: [0, 2, 4, 5, 7, 9, 11, 12], minor: [0, 2, 3, 5, 7, 8, 10, 12], pentatonik: [0, 2, 4, 7, 9, 12] };
    const AKOR78 = { mayor: [0, 4, 7], minor: [0, 3, 7] };
    mod("musik", {
      nomor_midi: (a) => { needN("nomor_midi", a, 1); return midi78("nomor_midi", S2("nomor_midi", a[0])); },
      nama_nada: (a) => { needN("nama_nada", a, 1); return nada78("nama_nada", Z2("nama_nada", a[0])); },
      frekuensi: (a) => { needN("frekuensi", a, 1); return Math.round(440 * Math.pow(2, (midi78("frekuensi", S2("frekuensi", a[0])) - 69) / 12) * 100) / 100; },
      tangga: (a) => { needN("tangga", a, 1, 2); const j = a.length > 1 ? S2("tangga", a[1]).toLowerCase() : "mayor", p = TANGGA78[j]; if (!p) throw new PlexityError("'tangga' mengenal jenis: mayor, minor, pentatonik."); const b = midi78("tangga", S2("tangga", a[0])); return p.map((s) => nada78("tangga", b + s)); },
      akor: (a) => { needN("akor", a, 1, 2); const j = a.length > 1 ? S2("akor", a[1]).toLowerCase() : "mayor", p = AKOR78[j]; if (!p) throw new PlexityError("'akor' mengenal jenis: mayor, minor."); const b = midi78("akor", S2("akor", a[0])); return p.map((s) => nada78("akor", b + s)); },
      transpos: (a) => { needN("transpos", a, 2); const v = a[0], n = Z2("transpos", a[1]); if (!Array.isArray(v)) throw new PlexityError("'transpos' membutuhkan daftar nada."); return v.map((t) => nada78("transpos", midi78("transpos", S2("transpos", t)) + n)); },
      interval: (a) => { needN("interval", a, 2); return midi78("interval", S2("interval", a[1])) - midi78("interval", S2("interval", a[0])); },
    });
    const VOL78 = { ml: 1, liter: 1000, sdt: 5, sdm: 15, cangkir: 240 }, BRT78 = { gram: 1, kg: 1000, ons: 100 };
    const famOf78 = (nm, u) => { const k = u.toLowerCase(); if (k in VOL78) return ["volume", VOL78[k]]; if (k in BRT78) return ["berat", BRT78[k]]; throw new PlexityError("'" + nm + "' mengenal satuan: ml, liter, sdt, sdm, cangkir, gram, kg, ons."); };
    mod("masak", {
      konversi: (a) => { needN("konversi", a, 3); const x = N2("konversi", a[0]), p = famOf78("konversi", S2("konversi", a[1])), q = famOf78("konversi", S2("konversi", a[2])); if (p[0] !== q[0]) throw new PlexityError("'konversi' tidak bisa mengubah " + p[0] + " ke " + q[0] + "."); return Math.round(x * p[1] / q[1] * 1e6) / 1e6; },
      skala: (a) => { needN("skala", a, 3); const m = a[0], l = N2("skala", a[1]), b = N2("skala", a[2]); if (!(m instanceof Map)) throw new PlexityError("'skala' membutuhkan kamus bahan {nama: jumlah}."); if (l <= 0 || b <= 0) throw new PlexityError("'skala' membutuhkan porsi lebih dari 0."); const r = new Map(); for (const [k, v] of m) r.set(k, Math.round(N2("skala", v) * b / l * 100) / 100); return r; },
      satuan: (a) => { needN("satuan", a, 0); return Object.keys(VOL78).concat(Object.keys(BRT78)); },
    });
    mod("jelajah", {
      modul: (a) => { needN("modul", a, 0); const r = []; for (const [k, v] of G.values) if (typeof v === "function" && v.$ns) r.push(k); return r.sort(); },
      isi: (a) => { needN("isi", a, 1); const n = S2("isi", a[0]), v = G.values.get(n); if (!v || typeof v !== "function" || !v.$ns) throw new PlexityError("'isi' tidak mengenal modul '" + n + "'. Lihat daftar dengan jelajah.modul()."); return Object.keys(v.$ns); },
      cari: (a) => { needN("cari", a, 1); const q = S2("cari", a[0]).toLowerCase().trim(); if (!q) return []; const r = []; for (const [k, v] of G.values) if (typeof v === "function" && v.$ns) for (const f of Object.keys(v.$ns)) if (f.toLowerCase().includes(q)) r.push(k + "." + f); return r.sort(); },
      periksa: (a) => { needN("periksa", a, 1); return periksa8(S2("periksa", a[0])).map((w) => "Baris " + w.baris + ": " + w.pesan); },
      metode: (a) => { needN("metode", a, 1); const k = S2("metode", a[0]).toLowerCase(), m = I.methods[k]; if (!m) throw new PlexityError("'metode' mengenal tipe: " + Object.keys(I.methods).join(", ") + "."); return Object.keys(m).sort(); },
    });
    const TAGS92 = ["a", "abbr", "address", "area", "article", "aside", "audio", "b", "base", "bdi", "bdo", "blockquote", "body", "br", "button", "canvas", "caption", "cite", "code", "col", "colgroup", "data", "datalist", "dd", "del", "details", "dfn", "dialog", "div", "dl", "dt", "em", "embed", "fieldset", "figcaption", "figure", "footer", "form", "h1", "h2", "h3", "h4", "h5", "h6", "head", "header", "hgroup", "hr", "html", "i", "iframe", "img", "input", "ins", "kbd", "label", "legend", "li", "link", "main", "map", "mark", "menu", "meta", "meter", "nav", "noscript", "object", "ol", "optgroup", "option", "output", "p", "picture", "pre", "progress", "q", "rp", "rt", "ruby", "s", "samp", "script", "search", "section", "select", "slot", "small", "source", "span", "strong", "style", "sub", "summary", "sup", "table", "tbody", "td", "template", "textarea", "tfoot", "th", "thead", "time", "title", "tr", "track", "u", "ul", "var", "video", "wbr"];
    const VOID92 = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]), DANGER92 = new Set(["script", "style", "iframe", "embed", "object", "link", "meta", "base", "template", "slot", "head", "body", "html", "title", "noscript"]), INLINE92 = new Set(["a", "abbr", "b", "bdi", "bdo", "button", "caption", "cite", "code", "data", "dd", "del", "dfn", "dt", "em", "figcaption", "h1", "h2", "h3", "h4", "h5", "h6", "i", "ins", "kbd", "label", "legend", "li", "mark", "option", "output", "p", "pre", "q", "rp", "rt", "ruby", "s", "samp", "small", "span", "strong", "sub", "summary", "sup", "td", "textarea", "th", "time", "title", "u", "var", "script", "style"]);
    const ATTR92 = {"kelas": "class", "id": "id", "judul": "title", "bahasa": "lang", "arah": "dir", "tersembunyi": "hidden", "nama": "name", "nilai": "value", "jenis": "type", "tempat": "placeholder", "wajib": "required", "mati": "disabled", "baca_saja": "readonly", "tercentang": "checked", "terpilih": "selected", "banyak": "multiple", "fokus_otomatis": "autofocus", "tujuan": "href", "sumber": "src", "alt": "alt", "lebar": "width", "tinggi": "height", "target": "target", "metode": "method", "aksi": "action", "untuk": "for", "panjang_maks": "maxlength", "panjang_min": "minlength", "min": "min", "maks": "max", "langkah": "step", "baris_teks": "rows", "kolom_teks": "cols", "gabung_baris": "rowspan", "gabung_kolom": "colspan", "kontrol": "controls", "putar_otomatis": "autoplay", "ulang": "loop", "senyap": "muted", "poster": "poster", "unduh": "download", "peran": "role", "urutan_tab": "tabindex", "terima": "accept", "pola": "pattern", "ukuran": "size", "jenis_media": "media", "kumpulan": "charset", "isi": "content", "tanggal": "datetime", "kutipan": "cite", "rentang": "span", "cakupan": "scope", "mulai": "start", "terbalik": "reversed", "daftar_saran": "list", "formulir": "form", "tanpa_validasi": "novalidate", "muat": "loading", "terbuka": "open", "tunda": "defer", "asinkron": "async", "prapemuatan": "preload", "bentuk": "shape", "koordinat": "coords", "jenis_trek": "kind", "bahasa_trek": "srclang", "bawaan": "default", "rendah": "low", "tinggi_batas": "high", "optimal": "optimum", "izin": "allow", "layar_penuh": "allowfullscreen", "bungkus": "wrap", "bisa_disunting": "contenteditable", "bisa_diseret": "draggable", "periksa_ejaan": "spellcheck", "rel": "rel", "label": "label", "golongan": "class"};
    const PASS92 = new Set(["class", "title", "lang", "dir", "hidden", "name", "value", "type", "placeholder", "required", "disabled", "readonly", "checked", "selected", "multiple", "autofocus", "href", "src", "alt", "width", "height", "target", "method", "action", "for", "maxlength", "minlength", "rows", "cols", "rowspan", "colspan", "controls", "autoplay", "loop", "muted", "poster", "download", "role", "tabindex", "accept", "pattern", "size", "media", "charset", "content", "datetime", "cite", "span", "scope", "start", "reversed", "list", "form", "novalidate", "loading", "open", "defer", "async", "preload", "shape", "coords", "kind", "srclang", "default", "low", "high", "optimum", "allow", "allowfullscreen", "wrap", "contenteditable", "draggable", "spellcheck", "autocomplete", "enctype", "hreflang", "sizes", "srcset", "usemap", "headers", "label", "id", "rel"]), BOOLA92 = new Set(["hidden", "required", "disabled", "readonly", "checked", "selected", "multiple", "autofocus", "controls", "autoplay", "loop", "muted", "novalidate", "open", "reversed", "defer", "async", "allowfullscreen", "default", "draggable", "spellcheck", "contenteditable"]);
    const URLA92 = new Set(["href", "src", "action", "poster", "cite", "formaction", "data"]);
    const INPUT92 = {"teks": "text", "kata_sandi": "password", "surel": "email", "angka": "number", "tanggal": "date", "waktu": "time", "tanggal_waktu": "datetime-local", "bulan": "month", "pekan": "week", "warna": "color", "rentang": "range", "centang": "checkbox", "pilih": "radio", "berkas": "file", "cari": "search", "telepon": "tel", "alamat": "url", "tersembunyi": "hidden", "kirim": "submit", "setel_ulang": "reset", "tombol": "button", "gambar": "image"};
    const NAMES92 = [["kotak", "div", false], ["sebaris", "span", false], ["artikel", "article", false], ["samping", "aside", false], ["kepala", "header", false], ["utama", "main", false], ["alamat", "address", false], ["kelompok_judul", "hgroup", false], ["pencarian", "search", false], ["seksi", "section", false], ["praformat", "pre", false], ["kode_sebaris", "code", false], ["baris_baru", "br", true], ["patah_kata", "wbr", true], ["singkatan", "abbr", false], ["tebal_visual", "b", false], ["miring_visual", "i", false], ["bergaris_bawah", "u", false], ["dicoret", "s", false], ["dihapus", "del", false], ["disisipkan", "ins", false], ["sorot", "mark", false], ["kecil", "small", false], ["subskrip", "sub", false], ["superskrip", "sup", false], ["kutip_sebaris", "q", false], ["judul_karya", "cite", false], ["definisi", "dfn", false], ["papan_ketik", "kbd", false], ["contoh_keluaran", "samp", false], ["variabel", "var", false], ["waktu", "time", false], ["data_nilai", "data", false], ["arah_terpisah", "bdi", false], ["arah_teks", "bdo", false], ["ruby", "ruby", false], ["ruby_baca", "rt", false], ["ruby_kurung", "rp", false], ["daftar_poin", "ul", false], ["daftar_nomor", "ol", false], ["item", "li", false], ["daftar_istilah", "dl", false], ["istilah", "dt", false], ["penjelasan", "dd", false], ["menu_alat", "menu", false], ["figur", "figure", false], ["keterangan", "figcaption", false], ["gambar_responsif", "picture", false], ["benam", "embed", true], ["objek", "object", false], ["peta_gambar", "map", false], ["area_peta", "area", true], ["kanvas", "canvas", false], ["judul_tabel", "caption", false], ["bagian_kepala", "thead", false], ["bagian_isi", "tbody", false], ["bagian_kaki", "tfoot", false], ["baris", "tr", false], ["sel_judul", "th", false], ["sel_data", "td", false], ["kolom_tabel", "col", true], ["grup_kolom_tabel", "colgroup", false], ["formulir", "form", false], ["isian_panjang", "textarea", false], ["pilihan", "select", false], ["kelompok_opsi", "optgroup", false], ["daftar_saran", "datalist", false], ["tombol_aksi", "button", false], ["kelompok_isian", "fieldset", false], ["judul_kelompok", "legend", false], ["hasil", "output", false], ["kemajuan", "progress", false], ["meter_nilai", "meter", false], ["ringkasan", "summary", false], ["dialog", "dialog", false], ["skrip", "script", false], ["tanpa_skrip", "noscript", false], ["cetakan", "template", false], ["slot_cetakan", "slot", false], ["lembar_gaya", "style", false], ["dokumen", "html", false], ["kepala_dokumen", "head", false], ["badan", "body", false], ["judul_dokumen", "title", false], ["meta", "meta", true], ["tautan_sumber", "link", true], ["dasar", "base", true]];
    const RAWTAG92 = new RegExp("^\\s*<(" + TAGS92.filter((t) => !DANGER92.has(t)).join("|") + ")\\b", "i");
    const esc88 = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
    const isHtml88 = (s) => /^\s*<!--mentah-->/.test(s) || ((RAWTAG92.test(s) || /^\s*<(h[1-6]|!doctype)\b/i.test(s)) && />\s*$/.test(s));
    const piece88 = (v) => { const s = typeof v === "string" ? v : toText(v); return isHtml88(s) ? s : esc88(s); };
    const body88 = (v) => (Array.isArray(v) ? v.map((x) => body88(x)).join("\n") : piece88(v));
    const url88 = (nm, u) => { const s = S2(nm, u).trim(); if (/^(https?:|mailto:|tel:|#|\/|\.\/|\.\.\/|data:image\/)/i.test(s) || !/^[a-z][a-z0-9+.-]*:/i.test(s)) return s; return "#"; };
    const slug88 = (t) => String(t).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "bagian";
    const pairs88 = (nm, v) => { if (v instanceof Map) return Array.from(v.entries()); if (Array.isArray(v)) return v.map((p) => { if (!Array.isArray(p) || p.length !== 2) throw new PlexityError("'" + nm + "' membutuhkan kamus {teks: tujuan} atau daftar pasangan [teks, tujuan]."); return p; }); throw new PlexityError("'" + nm + "' membutuhkan kamus {teks: tujuan} atau daftar pasangan [teks, tujuan]."); };
    const THEMES88 = {
      terang: ["#ffffff", "#1f2430", "#2563eb", "#f3f5fa", "#dfe3ee", "#5b6376"],
      gelap: ["#0f1220", "#e8eaf2", "#7aa2ff", "#181c30", "#2a3050", "#9aa3bd"],
      biru: ["#eef5ff", "#10243f", "#1d6fe0", "#ffffff", "#c9dcf5", "#4a6285"],
      hijau: ["#f1faf3", "#13301c", "#1f9d55", "#ffffff", "#cde8d5", "#4b6b55"],
      kopi: ["#fbf6ef", "#3b2a1e", "#b5651d", "#fffaf3", "#ecdcc6", "#7a6552"],
      ungu: ["#faf7ff", "#251a3a", "#7c3aed", "#ffffff", "#e3d9f5", "#6b5b8a"],
      oranye: ["#fffaf5", "#33210f", "#ea580c", "#ffffff", "#f6dfcb", "#7d6450"],
    };
    const BASE88 = "*{box-sizing:border-box}body{margin:0;font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;line-height:1.6;background:var(--bg);color:var(--fg)}.wadah{max-width:880px;margin:0 auto;padding:24px 18px}h1,h2,h3{line-height:1.25}h1{font-size:2rem}h2{margin-top:2rem}a{color:var(--ak)}img{max-width:100%;height:auto;border-radius:10px}hr{border:0;border-top:1px solid var(--gr);margin:1.5rem 0}nav{display:flex;flex-wrap:wrap;align-items:center;gap:8px 18px;padding:12px 18px;background:var(--kt);border-bottom:1px solid var(--gr)}nav .merek{font-weight:700;font-size:1.1rem;text-decoration:none;color:var(--fg);margin-right:auto}nav .menu{display:flex;flex-wrap:wrap;gap:6px 16px}nav .menu a{text-decoration:none}.tombol{display:inline-block;padding:10px 18px;border-radius:10px;background:var(--ak);color:#fff;text-decoration:none;font-weight:600}.kolom{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:14px}.kartu{background:var(--kt);border:1px solid var(--gr);border-radius:12px;padding:14px 16px}.kartu h3{margin:0 0 6px}table{border-collapse:collapse;width:100%;margin:1rem 0}th,td{border:1px solid var(--gr);padding:8px 10px;text-align:left}th{background:var(--kt)}pre{background:var(--kt);border:1px solid var(--gr);border-radius:10px;padding:12px;overflow:auto}code{font-family:ui-monospace,Menlo,Consolas,monospace}footer{padding:18px;text-align:center;color:var(--mt);border-top:1px solid var(--gr);margin-top:2rem}.hero{text-align:center;padding:48px 18px;margin:0 -18px 1.5rem;background:var(--kt);border-bottom:1px solid var(--gr)}.hero h1{font-size:2.4rem;margin:0 0 8px}.hero p{color:var(--mt);font-size:1.1rem;margin:0 0 18px}.galeri{display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:10px}.galeri img{width:100%;aspect-ratio:1/1;object-fit:cover}blockquote{margin:1rem 0;padding:6px 16px;border-left:4px solid var(--ak);background:var(--kt);border-radius:0 10px 10px 0}blockquote cite{display:block;color:var(--mt);font-size:.9rem}details{border:1px solid var(--gr);border-radius:10px;padding:10px 14px;margin:8px 0;background:var(--kt)}summary{cursor:pointer;font-weight:600}.sematan{position:relative;width:100%;aspect-ratio:16/9;margin:1rem 0}.sematan iframe{position:absolute;inset:0;width:100%;height:100%;border:0;border-radius:10px}@keyframes plx-muncul{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}@keyframes plx-denyut{50%{transform:scale(1.05)}}@keyframes plx-geser{from{opacity:0;transform:translateX(-16px)}to{opacity:1;transform:none}}";
    const SEL91 = {"halaman": "body", "isi": ".wadah", "judul": "h1,h2,h3", "judul1": "h1", "judul2": "h2", "judul3": "h3", "paragraf": "p", "tautan": "a", "navigasi": "nav", "merek": "nav .merek", "menu": "nav .menu a", "hero": ".hero", "hero_judul": ".hero h1", "hero_teks": ".hero p", "kartu": ".kartu", "kartu_judul": ".kartu h3", "tombol": ".tombol", "tabel": "table", "kepala_tabel": "th", "sel": "th,td", "gambar": "img", "kutipan": "blockquote", "lipat": "details", "judul_lipat": "summary", "kaki": "footer", "bagian": "section", "kolom": ".kolom", "galeri": ".galeri", "kode": "pre", "garis": "hr", "harga": ".harga", "paket": ".paket", "paket_judul": ".paket h3", "harga_angka": ".paket .angka", "faq": ".faq", "statistik": ".statistik", "statistik_angka": ".statistik strong", "tahap": ".langkah", "testimoni": ".testimoni", "cta": ".cta", "fitur": ".fitur", "item_fitur": ".item-fitur", "remah": ".remah", "tab": ".tab", "carousel": ".carousel", "bio": ".bio", "tulisan": ".tulisan", "item_menu": ".item-menu", "undangan": ".undangan", "modal": ".modal-isi", "tabel_int": ".tabel-int", "kontak": ".kontak", "galeri_besar": ".galeri-besar", "tombol_tema": ".tombol-tema", "isi_md": ".isi-md"};
    for (const [nm, tg] of NAMES92.map((x) => [x[0], x[1]]).concat([["isian", "input"], ["opsi", "option"], ["label", "label"], ["audio", "audio"], ["video", "video"], ["sumber", "source"], ["trek", "track"]])) if (!Object.prototype.hasOwnProperty.call(SEL91, nm)) SEL91[nm] = tg;
    const COL91 = {"merah": "#dc2626", "biru": "#2563eb", "hijau": "#16a34a", "kuning": "#eab308", "oranye": "#ea580c", "ungu": "#7c3aed", "hitam": "#111827", "putih": "#ffffff", "abu": "#6b7280", "abu_muda": "#e5e7eb", "cokelat": "#92400e", "merah_muda": "#ec4899", "tomat": "#ff6347", "krem": "#fff7ed", "emas": "#d4a017", "perak": "#c0c0c0", "langit": "#38bdf8", "toska": "#14b8a6", "bening": "transparent", "aksen": "var(--ak)", "teks": "var(--fg)", "redup": "var(--mt)", "kertas": "var(--bg)", "kotak": "var(--kt)", "garis_tema": "var(--gr)"}, SZ91 = {"kecil": ".85rem", "sedang": "1rem", "besar": "1.4rem", "sangat_besar": "2rem", "raksasa": "3rem"}, SP91 = {"tanpa": "0", "kecil": ".5rem", "sedang": "1rem", "besar": "2rem", "sangat_besar": "3rem"}, RAD91 = {"tajam": "0", "kecil": "6px", "sedang": "12px", "besar": "20px", "bulat": "999px", "lingkaran": "50%"}, SHD91 = {"tanpa": "none", "kecil": "0 1px 4px rgba(0,0,0,.12)", "sedang": "0 6px 18px rgba(0,0,0,.12)", "besar": "0 14px 36px rgba(0,0,0,.22)"}, FONT91 = {"sans": "system-ui,-apple-system,'Segoe UI',Roboto,sans-serif", "serif": "Georgia,'Times New Roman',serif", "mono": "ui-monospace,Menlo,Consolas,monospace", "tulis": "'Segoe Print','Comic Sans MS',cursive"}, AL91 = {"kiri": "left", "tengah": "center", "kanan": "right", "rata": "justify"}, LN91 = {"tipis": "1px solid var(--gr)", "sedang": "2px solid var(--gr)", "tebal": "4px solid var(--gr)", "tanpa": "none"};
    const PROPS91 = ["warna", "latar", "ukuran", "huruf", "tebal", "miring", "garis_bawah", "rata", "tinggi_baris", "jarak_dalam", "jarak_luar", "jarak", "sudut", "bayangan", "garis", "lebar", "lebar_maks", "transparan", "huruf_besar", "jarak_huruf", "menempel", "halus", "naik", "membesar", "tata", "sejajar", "sejajar_silang", "kolom_kisi", "tinggi", "tinggi_min", "sembunyi", "animasi", "luapan"];
    const near91 = (w, list) => { const lev = (a, b) => { const d = []; for (let i = 0; i <= a.length; i++) { d[i] = [i]; } for (let j = 1; j <= b.length; j++) d[0][j] = j; for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[a.length][b.length]; }; let best = null, bd = 99; for (const x of list) { const dd = lev(String(w).toLowerCase(), x); if (dd < bd) { bd = dd; best = x; } } return bd <= Math.max(2, Math.floor(String(w).length / 3)) ? best : null; };
    const bad91 = (what, w, list, where) => { const n = near91(w, list); return new PlexityError(what + " '" + toText(w) + "' tidak dikenal" + (where ? " pada '" + where + "'" : "") + "." + (n ? " Mungkin maksudmu '" + n + "'." : "") + " Pilihan: " + list.join(", ") + "."); };
    const unit91 = /^-?\d+(\.\d+)?(px|rem|em|%|vh|vw)$/;
    const num91 = (v) => typeof v === "number" && isFinite(v);
    const bool91 = (v) => (typeof v === "boolean" ? v : (v === "ya" ? true : (v === "tidak" ? false : null)));
    const col91 = (v, p, w) => { if (typeof v === "string") { if (Object.prototype.hasOwnProperty.call(COL91, v)) return COL91[v]; if (/^#[0-9a-fA-F]{3,8}$/.test(v)) return v; throw bad91("Nilai", v, Object.keys(COL91), w + "." + p); } throw new PlexityError("Nilai '" + p + "' pada '" + w + "' harus berupa nama warna (misalnya merah) atau kode seperti #ff6600."); };
    const len91 = (v, tbl, p, w) => { if (num91(v)) return v + "px"; if (typeof v === "string") { if (tbl && Object.prototype.hasOwnProperty.call(tbl, v)) return tbl[v]; if (unit91.test(v)) return v; throw bad91("Nilai", v, (tbl ? Object.keys(tbl) : []).concat(["angka (piksel)", "2rem", "50%"]), w + "." + p); } throw new PlexityError("Nilai '" + p + "' pada '" + w + "' harus berupa angka (piksel) atau kata seperti kecil, sedang, besar."); };
    const css91 = (m) => {
      if (!(m instanceof Map)) throw new PlexityError("'tampilan' membutuhkan kamus, misalnya {judul: {warna: \"merah\"}}.");
      const out = [];
      const decls = (bag, w) => {
        const d = []; let tf = [];
        for (const [p, v] of bag.entries()) {
          if (p === "saat_disentuh" || p === "layar_kecil" || p === "layar_besar") continue;
          if (!PROPS91.includes(p)) throw bad91("Sifat", p, PROPS91.concat(["saat_disentuh", "layar_kecil", "layar_besar"]), w);
          switch (p) {
            case "warna": d.push("color:" + col91(v, p, w)); break;
            case "latar": if (Array.isArray(v)) { if (v.length < 2) throw new PlexityError("'latar' berupa daftar membutuhkan minimal dua warna (gradasi) pada '" + w + "'."); d.push("background:linear-gradient(135deg," + v.map((c) => col91(c, p, w)).join(",") + ")"); } else d.push("background:" + col91(v, p, w)); break;
            case "ukuran": d.push("font-size:" + len91(v, SZ91, p, w)); break;
            case "huruf": if (typeof v !== "string") throw new PlexityError("'huruf' pada '" + w + "' harus berupa kata: " + Object.keys(FONT91).join(", ") + " atau nama huruf sendiri."); d.push("font-family:" + (Object.prototype.hasOwnProperty.call(FONT91, v) ? FONT91[v] : "'" + v.replace(/['"<>;{}]/g, "") + "',sans-serif")); break;
            case "tebal": { const b = bool91(v); d.push("font-weight:" + (b === null ? (num91(v) ? v : (() => { throw new PlexityError("'tebal' pada '" + w + "' berisi benar, salah, atau angka seperti 600."); })()) : (b ? 700 : 400))); break; }
            case "miring": { const b = bool91(v); if (b === null) throw new PlexityError("'miring' pada '" + w + "' berisi benar atau salah."); d.push("font-style:" + (b ? "italic" : "normal")); break; }
            case "garis_bawah": { const b = bool91(v); if (b === null) throw new PlexityError("'garis_bawah' pada '" + w + "' berisi benar atau salah."); d.push("text-decoration:" + (b ? "underline" : "none")); break; }
            case "rata": if (typeof v !== "string" || !Object.prototype.hasOwnProperty.call(AL91, v)) throw bad91("Nilai", v, Object.keys(AL91), w + ".rata"); d.push("text-align:" + AL91[v]); break;
            case "tinggi_baris": if (!num91(v)) throw new PlexityError("'tinggi_baris' pada '" + w + "' berisi angka, misalnya 1.6."); d.push("line-height:" + v); break;
            case "jarak_dalam": d.push("padding:" + (Array.isArray(v) ? v.map((x) => len91(x, SP91, p, w)).join(" ") : len91(v, SP91, p, w))); break;
            case "jarak_luar": d.push("margin:" + (Array.isArray(v) ? v.map((x) => len91(x, SP91, p, w)).join(" ") : len91(v, SP91, p, w))); break;
            case "jarak": d.push("gap:" + len91(v, SP91, p, w)); break;
            case "sudut": d.push("border-radius:" + len91(v, RAD91, p, w)); break;
            case "bayangan": if (typeof v !== "string" || !Object.prototype.hasOwnProperty.call(SHD91, v)) throw bad91("Nilai", v, Object.keys(SHD91), w + ".bayangan"); d.push("box-shadow:" + SHD91[v]); break;
            case "garis": if (Array.isArray(v)) { if (v.length !== 2 || !num91(v[0])) throw new PlexityError("'garis' berbentuk daftar berisi [tebal_dalam_piksel, warna], misalnya [2, \"merah\"] pada '" + w + "'."); d.push("border:" + v[0] + "px solid " + col91(v[1], p, w)); } else { if (typeof v !== "string" || !Object.prototype.hasOwnProperty.call(LN91, v)) throw bad91("Nilai", v, Object.keys(LN91).concat(["[tebal, warna]"]), w + ".garis"); d.push("border:" + LN91[v]); } break;
            case "lebar": d.push("width:" + (v === "penuh" ? "100%" : len91(v, null, p, w))); break;
            case "lebar_maks": d.push("max-width:" + (v === "penuh" ? "100%" : len91(v, null, p, w))); break;
            case "transparan": if (!num91(v) || v < 0 || v > 1) throw new PlexityError("'transparan' pada '" + w + "' berisi angka 0 sampai 1."); d.push("opacity:" + v); break;
            case "huruf_besar": { const b = bool91(v); if (b === null) throw new PlexityError("'huruf_besar' pada '" + w + "' berisi benar atau salah."); d.push("text-transform:" + (b ? "uppercase" : "none")); break; }
            case "jarak_huruf": if (!num91(v)) throw new PlexityError("'jarak_huruf' pada '" + w + "' berisi angka (piksel)."); d.push("letter-spacing:" + v + "px"); break;
            case "menempel": { const b = bool91(v); if (b === null) throw new PlexityError("'menempel' pada '" + w + "' berisi benar atau salah."); if (b) d.push("position:sticky;top:0;z-index:10"); break; }
            case "halus": { const b = bool91(v); if (b === null) throw new PlexityError("'halus' pada '" + w + "' berisi benar atau salah."); if (b) d.push("transition:all .2s ease"); break; }
            case "tata": { const T = { baris: "display:flex;flex-direction:row;flex-wrap:wrap", kolom: "display:flex;flex-direction:column", kisi: "display:grid" }; if (typeof v !== "string" || !Object.prototype.hasOwnProperty.call(T, v)) throw bad91("Nilai", v, Object.keys(T), w + ".tata"); d.push(T[v]); break; }
            case "sejajar": { const T = { awal: "flex-start", tengah: "center", akhir: "flex-end", antara: "space-between", merata: "space-evenly" }; if (typeof v !== "string" || !Object.prototype.hasOwnProperty.call(T, v)) throw bad91("Nilai", v, Object.keys(T), w + ".sejajar"); d.push("justify-content:" + T[v]); break; }
            case "sejajar_silang": { const T = { awal: "flex-start", tengah: "center", akhir: "flex-end", tarik: "stretch" }; if (typeof v !== "string" || !Object.prototype.hasOwnProperty.call(T, v)) throw bad91("Nilai", v, Object.keys(T), w + ".sejajar_silang"); d.push("align-items:" + T[v]); break; }
            case "kolom_kisi": if (v === "otomatis") d.push("display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr))"); else if (num91(v) && v >= 1 && v <= 12) d.push("display:grid;grid-template-columns:repeat(" + Math.floor(v) + ",1fr)"); else throw new PlexityError("'kolom_kisi' pada '" + w + "' berisi angka 1 sampai 12 atau \"otomatis\"."); break;
            case "tinggi": d.push("height:" + (v === "penuh" ? "100%" : len91(v, null, p, w))); break;
            case "tinggi_min": d.push("min-height:" + (v === "layar" ? "100vh" : len91(v, null, p, w))); break;
            case "sembunyi": { const b = bool91(v); if (b === null) throw new PlexityError("'sembunyi' pada '" + w + "' berisi benar atau salah."); if (b) d.push("display:none"); break; }
            case "animasi": { const T = { muncul: "animation:plx-muncul .6s ease both", geser: "animation:plx-geser .6s ease both", denyut: "animation:plx-denyut 1.6s ease-in-out infinite" }; if (typeof v !== "string" || !Object.prototype.hasOwnProperty.call(T, v)) throw bad91("Nilai", v, Object.keys(T), w + ".animasi"); d.push(T[v]); break; }
            case "luapan": { const T = { gulir: "auto", tersembunyi: "hidden", terlihat: "visible" }; if (typeof v !== "string" || !Object.prototype.hasOwnProperty.call(T, v)) throw bad91("Nilai", v, Object.keys(T), w + ".luapan"); d.push("overflow:" + T[v]); break; }
            case "naik": if (!num91(v)) throw new PlexityError("'naik' pada '" + w + "' berisi angka (piksel)."); tf.push("translateY(-" + v + "px)"); break;
            case "membesar": if (!num91(v) || v <= 0) throw new PlexityError("'membesar' pada '" + w + "' berisi angka lebih dari 0, misalnya 1.05."); tf.push("scale(" + v + ")"); break;
          }
        }
        if (tf.length) d.push("transform:" + tf.join(" "));
        return d.join(";");
      };
      for (const [w, bag] of m.entries()) {
        let sel0 = null; if (Object.prototype.hasOwnProperty.call(SEL91, w)) sel0 = SEL91[w]; else if (/^kelas_[A-Za-z][\w-]*$/.test(w)) sel0 = "." + w.slice(6); else if (/^id_[A-Za-z][\w-]*$/.test(w)) sel0 = "#" + w.slice(3); else throw bad91("Bagian", w, Object.keys(SEL91).concat(["kelas_nama", "id_nama"]), "");
        if (!(bag instanceof Map)) throw new PlexityError("'" + w + "' pada 'tampilan' membutuhkan kamus sifat, misalnya {warna: \"merah\"}.");
        const sel = sel0, base = decls(bag, w); if (base) out.push(sel + "{" + base + "}");
        for (const st of ["saat_disentuh", "layar_kecil", "layar_besar"]) {
          if (!bag.has(st)) continue; const sub = bag.get(st);
          if (!(sub instanceof Map)) throw new PlexityError("'" + st + "' pada '" + w + "' membutuhkan kamus sifat.");
          for (const k of sub.keys()) if (k === "saat_disentuh" || k === "layar_kecil" || k === "layar_besar") throw new PlexityError("'" + st + "' pada '" + w + "' tidak boleh berisi '" + k + "' lagi.");
          const sd = decls(sub, w + "." + st); if (!sd) continue;
          if (st === "saat_disentuh") out.push(sel.split(",").map((s) => s + ":hover").join(",") + "{" + sd + "}");
          else out.push((st === "layar_kecil" ? "@media (max-width:600px)" : "@media (min-width:900px)") + "{" + sel + "{" + sd + "}}");
        }
      }
      return out.join("\n");
    };
    const gv102 = (m, k, d) => (m instanceof Map && m.has(k) && m.get(k) !== null ? m.get(k) : d);
    const ml102 = (nm, v) => { if (!Array.isArray(v) || v.some((x) => !(x instanceof Map))) throw new PlexityError("'" + nm + "' membutuhkan daftar kamus, misalnya [{nama: \"Dasar\", harga: \"Gratis\"}]."); return v; };
    const pathOk102 = (nm, j) => { if (!/^[A-Za-z0-9][A-Za-z0-9._\/-]*\.(html|css|js|txt|xml|json|svg|webmanifest)$/.test(j) || j.includes("..") || j.includes("//")) throw new PlexityError("jalur berkas '" + j + "' pada '" + nm + "' tidak valid. Pakai nama seperti index.html atau gaya/utama.css (tanpa ../ dan tanpa awalan /)."); return j; };
    const ringkas102 = (h) => {
      const tok = String(h).match(/<!--[\s\S]*?-->|<(script|style|pre|textarea)\b[\s\S]*?<\/\1>|<[^>]+>|[^<]+/gi) || [];
      const blok = /^<\/?(html|head|body|nav|header|footer|main|section|article|aside|div|ul|ol|li|table|thead|tbody|tfoot|tr|th|td|h[1-6]|p|form|details|summary|meta|link|title|figure|figcaption|blockquote|hr|br|!doctype)\b/i;
      let out = ""; for (const t of tok) { if (/^<!--/.test(t)) { if (/^<!--\[if|^<!--mentah/i.test(t)) out += t; continue; } if (/^<style\b/i.test(t)) { out += t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\s+/g, " ").replace(/\s*([{};,])\s*/g, "$1"); continue; } if (/^<(script|pre|textarea)\b/i.test(t)) { out += t; continue; } if (t[0] === "<") { out += t.replace(/\s+/g, " ").replace(/\s+>/g, ">").replace(/\s+\/>/g, "/>"); continue; } out += t.replace(/\s+/g, " "); }
      return out.replace(/\s*(<\/?(?:html|head|body|nav|header|footer|main|section|article|aside|div|ul|ol|li|table|thead|tbody|tfoot|tr|th|td|h[1-6]|p|form|details|summary|meta|link|title|figure|figcaption|blockquote|hr|br|!doctype)\b[^>]*>)\s*/gi, "$1").trim();
    };
    const audit102 = (h) => {
      h = h.replace(/<[a-zA-Z][^>]*>/g, (t) => t.replace(/(\s[\w:-]+\s*=\s*)([^\s"'>=<`]+)(?=[\s>\/])/g, '$1"$2"'));
      const r = [], add = (t, p, s) => r.push({ tingkat: t, pesan: p, saran: s });
      const doc = /<html[\s>]/i.test(h), tags = (re) => h.match(re) || [];
      if (doc) {
        const ti = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(h); if (!ti || !ti[1].trim()) add("galat", "Halaman tidak punya <title> yang terisi.", "Beri judul unik, misalnya lewat situs.halaman(judul, ...).");
        if (!/<html[^>]*\blang\s*=\s*["']?[a-z]/i.test(h)) add("peringatan", "Atribut lang pada <html> tidak ada.", "Tulis lang=\"id\" agar pembaca layar memilih bahasa yang benar.");
        if (!/<meta[^>]+name\s*=\s*["']viewport["']/i.test(h)) add("peringatan", "Meta viewport tidak ada, tampilan di HP bisa terlalu kecil.", "Tambahkan <meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">.");
        if (!/<meta[^>]+name\s*=\s*["']description["']/i.test(h)) add("saran", "Deskripsi halaman (meta description) tidak ada.", "Isi opsi deskripsi pada situs.halaman agar hasil pencarian lebih jelas.");
      }
      for (const m of tags(/<img\b[^>]*>/gi)) if (!/\balt\s*=/i.test(m)) add("galat", "Gambar tanpa atribut alt: " + m.slice(0, 60), "Tambahkan alt yang menjelaskan gambar, atau alt=\"\" bila hanya hiasan.");
      for (const m of h.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) { const txt = m[2].replace(/<img[^>]*\balt\s*=\s*["']([^"']+)["'][^>]*>/gi, "$1").replace(/<[^>]+>/g, "").trim(); if (/\bhref\s*=/i.test(m[1]) && !txt && !/aria-label\s*=\s*["'][^"']+/i.test(m[1]) && !/\btitle\s*=\s*["'][^"']+/i.test(m[1])) add("galat", "Tautan tanpa teks yang bisa dibaca: <a" + m[1].slice(0, 50) + ">", "Beri teks tautan atau aria-label."); if (/^(klik di sini|di sini|klik|click here|here)\.?$/i.test(txt)) add("saran", "Teks tautan terlalu umum: '" + txt + "'.", "Tulis teks yang menjelaskan tujuan tautan, misalnya 'Unduh panduan'."); if (/\btarget\s*=\s*["']?_blank/i.test(m[1]) && !/\brel\s*=\s*["'][^"']*noopener/i.test(m[1])) add("saran", "Tautan target=_blank tanpa rel=\"noopener\".", "Tambahkan rel=\"noopener noreferrer\"."); }
      for (const m of h.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/gi)) if (!m[2].replace(/<[^>]+>/g, "").trim() && !/aria-label\s*=\s*["'][^"']+/i.test(m[1])) add("galat", "Tombol tanpa teks atau aria-label.", "Isi teks tombol atau tambahkan aria-label.");
      const hs = Array.from(h.matchAll(/<h([1-6])\b[^>]*>/gi), (m) => parseInt(m[1], 10)), n1 = hs.filter((x) => x === 1).length;
      if (doc && n1 === 0) add("peringatan", "Tidak ada judul utama <h1>.", "Pakai satu h1 untuk judul halaman."); if (n1 > 1) add("peringatan", "Ada " + n1 + " judul <h1>; sebaiknya satu.", "Jadikan judul lain h2 atau h3.");
      for (let i = 1; i < hs.length; i++) if (hs[i] > hs[i - 1] + 1) { add("saran", "Tingkat judul melompat dari h" + hs[i - 1] + " ke h" + hs[i] + ".", "Urutkan judul tanpa melompat tingkat."); break; }
      const ids = Array.from(h.matchAll(/\bid\s*=\s*["']([^"']+)["']/gi), (m) => m[1]), dup = ids.filter((x, i) => ids.indexOf(x) !== i);
      for (const d of Array.from(new Set(dup))) add("galat", "id ganda: '" + d + "'.", "Setiap id harus unik dalam satu halaman.");
      const labFor = new Set(Array.from(h.matchAll(/<label\b[^>]*\bfor\s*=\s*["']([^"']+)["']/gi), (m) => m[1])), wrapped = Array.from(h.matchAll(/<label\b[^>]*>[\s\S]*?<\/label>/gi), (m) => m[0]);
      for (const m of tags(/<(input|select|textarea)\b[^>]*>/gi)) { if (/type\s*=\s*["']?(hidden|submit|button|reset|image)/i.test(m)) continue; const id = /\bid\s*=\s*["']([^"']+)/i.exec(m); if (/aria-label\s*=\s*["'][^"']+|aria-labelledby/i.test(m)) continue; if (id && labFor.has(id[1])) continue; if (wrapped.some((w) => w.includes(m))) continue; add("peringatan", "Isian formulir tanpa label: " + m.slice(0, 60), "Hubungkan dengan situs.label(teks, id) atau tambahkan aria-label."); }
      for (const t of h.match(/<table\b[\s\S]*?<\/table>/gi) || []) if (!/<th\b/i.test(t)) add("saran", "Tabel tanpa sel judul (<th>).", "Pakai situs.sel_judul agar tabel mudah dipahami pembaca layar.");
      for (const m of h.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) { const sr = /\bsrc\s*=\s*["'](https?:\/\/[^"']+)/i.exec(m[1]); if (sr && !/\bintegrity\s*=/i.test(m[1])) add("saran", "Skrip pihak ketiga tanpa integrity (SRI): " + sr[1].slice(0, 60), "Tambahkan opsi integritas agar skrip tidak bisa diganti diam-diam."); if (/\beval\s*\(|document\.write\s*\(/.test(m[2])) add("peringatan", "Skrip memakai eval() atau document.write().", "Hindari keduanya; keduanya rawan penyalahgunaan dan memperlambat halaman."); }
      if (/<[a-z][^>]*\son(click|load|error|submit|change|input|mouse\w+|key\w+)\s*=/i.test(h)) add("saran", "Ada atribut peristiwa langsung seperti onclick=.", "Pakai situs.js_saat(selektor, peristiwa, kode) agar skrip terpisah dari HTML.");
      return r;
    };
    const seo102 = (op, jd) => {
      if (!(op instanceof Map)) return ""; const get = (k) => (op.has(k) && op.get(k) !== null ? toText(op.get(k)) : ""); let s = "";
      const kan = get("kanonis"); if (kan) { if (!/^https?:\/\/[^\s]+$/.test(kan)) throw new PlexityError("opsi 'kanonis' harus berupa alamat lengkap yang diawali http:// atau https://."); s += '<link rel="canonical" href="' + esc88(kan) + '">\n'; }
      const rb = get("robot"); if (rb) { if (!/^[a-z, -]+$/i.test(rb)) throw new PlexityError("opsi 'robot' berisi kata seperti \"noindex, nofollow\"."); s += '<meta name="robots" content="' + esc88(rb) + '">\n'; }
      const wt = get("warna_tema"); if (wt) { if (!/^(#[0-9a-fA-F]{3,8}|[a-zA-Z]{3,20})$/.test(wt)) throw new PlexityError("opsi 'warna_tema' harus berupa kode seperti #2563eb atau nama warna."); s += '<meta name="theme-color" content="' + esc88(wt) + '">\n'; }
      const rs = get("rss"); if (rs) s += '<link rel="alternate" type="application/rss+xml" title="' + esc88(jd) + '" href="' + esc88(url88("halaman", rs)) + '">\n'; const mf = get("manifest"); if (mf) s += '<link rel="manifest" href="' + esc88(url88("halaman", mf)) + '">\n';
      if (op.has("og") && op.get("og") instanceof Map) { const o = op.get("og"), g = (k, d) => (o.has(k) && o.get(k) !== null ? toText(o.get(k)) : d); const gb = g("gambar", ""), desk = g("deskripsi", get("deskripsi")); const m = (p, v) => (v ? '<meta property="' + p + '" content="' + esc88(v) + '">\n' : ""); s += m("og:title", g("judul", jd)) + m("og:description", desk) + m("og:type", g("jenis", "website")) + m("og:url", g("url", kan)) + m("og:image", gb ? url88("halaman", gb) : "") + m("og:site_name", g("nama_situs", "")) + '<meta name="twitter:card" content="' + (gb ? "summary_large_image" : "summary") + '">\n'; }
      else if (op.has("og")) throw new PlexityError("opsi 'og' berupa kamus {judul, deskripsi, gambar, url, jenis, nama_situs}.");
      return s;
    };
    const md104 = (src) => {
      const inl = (s) => {
        const codes = []; s = esc88(s).replace(/`([^`]+)`/g, (_, c) => { codes.push("<code>" + c + "</code>"); return "\u0000" + (codes.length - 1) + "\u0000"; });
        const un = (u) => u.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'");
        s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_, al, u) => '<img src="' + esc88(url88("markdown", un(u))) + '" alt="' + al + '" loading="lazy">');
        s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, t, u) => { const h = url88("markdown", un(u)), ext = /^https?:/i.test(h); return '<a href="' + esc88(h) + '"' + (ext ? ' target="_blank" rel="noopener"' : "") + ">" + t + "</a>"; });
        s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>").replace(/(^|[^\w*])\*([^*\s][^*]*)\*(?![\w*])/g, "$1<em>$2</em>").replace(/(^|[^\w_])_([^_\s][^_]*)_(?![\w_])/g, "$1<em>$2</em>").replace(/~~([^~]+)~~/g, "<del>$1</del>");
        return s.replace(/\u0000(\d+)\u0000/g, (_, i) => codes[+i]);
      };
      const L = String(src).replace(/\r\n?/g, "\n").split("\n"), out = []; let i = 0;
      while (i < L.length) {
        const ln = L[i];
        if (/^\s*$/.test(ln)) { i++; continue; }
        let m;
        if ((m = /^```\s*([\w-]*)\s*$/.exec(ln))) { const buf = []; i++; while (i < L.length && !/^```\s*$/.test(L[i])) buf.push(L[i++]); i++; out.push("<pre><code" + (m[1] ? ' class="language-' + esc88(m[1]) + '"' : "") + ">" + esc88(buf.join("\n")) + "</code></pre>"); continue; }
        if ((m = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(ln))) { out.push("<h" + m[1].length + ' id="' + slug88(m[2].replace(/[`*_]/g, "")) + '">' + inl(m[2]) + "</h" + m[1].length + ">"); i++; continue; }
        if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(ln)) { out.push("<hr>"); i++; continue; }
        if (/^\s*>/.test(ln)) { const buf = []; while (i < L.length && /^\s*>/.test(L[i])) buf.push(L[i++].replace(/^\s*>\s?/, "")); out.push("<blockquote><p>" + inl(buf.join(" ")) + "</p></blockquote>"); continue; }
        if (/^\s*([-*+]|\d+\.)\s+/.test(ln)) { const ol = /^\s*\d+\./.test(ln), buf = []; while (i < L.length && /^\s*([-*+]|\d+\.)\s+/.test(L[i])) buf.push("<li>" + inl(L[i++].replace(/^\s*([-*+]|\d+\.)\s+/, "")) + "</li>"); out.push((ol ? "<ol>" : "<ul>") + buf.join("") + (ol ? "</ol>" : "</ul>")); continue; }
        if (/\|/.test(ln) && i + 1 < L.length && /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(L[i + 1])) { const cells = (r) => r.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim()); const hd = cells(ln); i += 2; const rows = []; while (i < L.length && /\|/.test(L[i]) && !/^\s*$/.test(L[i])) rows.push(cells(L[i++])); out.push("<table><thead><tr>" + hd.map((c) => "<th>" + inl(c) + "</th>").join("") + "</tr></thead><tbody>" + rows.map((r) => "<tr>" + r.map((c) => "<td>" + inl(c) + "</td>").join("") + "</tr>").join("") + "</tbody></table>"); continue; }
        const buf = []; while (i < L.length && !/^\s*$/.test(L[i]) && !/^(#{1,6}\s|```|\s*>|\s*([-*+]|\d+\.)\s+)/.test(L[i])) buf.push(L[i++].trim()); out.push("<p>" + inl(buf.join(" ")) + "</p>");
      }
      return out.join("\n");
    };
    const TABEL105 = "(function(w){var t=w.querySelector('table'),b=t.tBodies[0],q=w.querySelector('.cari'),e=w.querySelector('.kosong'),h=t.tHead.rows[0].cells;function num(x){var s=x.replace(/[^\\d,.-]/g,'').replace(/\\./g,'').replace(',','.');return s===''||isNaN(s)?NaN:parseFloat(s)}function f(){var v=q?q.value.toLowerCase():'',n=0;[].forEach.call(b.rows,function(r){var m=r.textContent.toLowerCase().indexOf(v)>-1;r.hidden=!m;if(m)n++});e.hidden=n>0}if(q)q.addEventListener('input',f);[].forEach.call(h,function(c,i){function s(){var d=c.getAttribute('aria-sort')==='ascending'?-1:1,rs=[].slice.call(b.rows),nm=rs.every(function(r){return !isNaN(num(r.cells[i].textContent))});rs.sort(function(a,z){var x=a.cells[i].textContent.trim(),y=z.cells[i].textContent.trim();return d*(nm?num(x)-num(y):x.localeCompare(y,'id'))});rs.forEach(function(r){b.appendChild(r)});[].forEach.call(h,function(o){o.setAttribute('aria-sort','none')});c.setAttribute('aria-sort',d>0?'ascending':'descending')}c.addEventListener('click',s);c.addEventListener('keydown',function(ev){if(ev.key==='Enter'||ev.key===' '){ev.preventDefault();s()}})})})(document.currentScript.parentNode);";
    const scr106 = (nm, code, op) => {
      const k = Array.isArray(code) ? code.map((x) => toText(x)).join("\n") : toText(code);
      let at = ""; if (op instanceof Map) { for (const key of op.keys()) if (key !== "modul") throw bad91("Opsi", key, ["modul"], nm); if (bool91(gv102(op, "modul", false)) === true) at = ' type="module"'; }
      return "<script" + at + ">" + k.replace(/<\/(script)/gi, "<\\/$1").replace(/<!--/g, "<\\!--") + "<\/script>";
    };
    const sb106 = (nm, u, op) => {
      const OP = ["tunda", "async", "modul", "integritas", "asal"]; if (op instanceof Map) for (const key of op.keys()) if (!OP.includes(key)) throw bad91("Opsi", key, OP, nm);
      const f = (k) => op instanceof Map && bool91(gv102(op, k, false)) === true, ig = op instanceof Map ? toText(gv102(op, "integritas", "")) : ""; if (ig && !/^sha(256|384|512)-[A-Za-z0-9+\/=]+$/.test(ig)) throw new PlexityError("opsi 'integritas' harus seperti sha384-... (hash SRI).");
      const as = op instanceof Map ? toText(gv102(op, "asal", "")) : ""; if (as && !["anonymous", "use-credentials"].includes(as)) throw bad91("Nilai asal", as, ["anonymous", "use-credentials"], nm);
      return '<script src="' + esc88(url88(nm, u)) + '"' + (f("modul") ? ' type="module"' : "") + (f("tunda") ? " defer" : "") + (f("async") ? " async" : "") + (ig ? ' integrity="' + ig + '" crossorigin="' + (as || "anonymous") + '"' : "") + "><\/script>";
    };
    const jsv106 = (v) => {
      if (v === null || v === undefined || typeof v === "boolean" || typeof v === "string") return v === undefined ? null : v;
      if (typeof v === "number") { if (!isFinite(v)) throw new PlexityError("'js_data' tidak bisa memuat angka tak hingga atau bukan-angka."); return v; }
      if (Array.isArray(v)) return v.map(jsv106); if (v instanceof Set) return Array.from(v).map(jsv106);
      if (v instanceof Map) return Object.fromEntries(Array.from(v.entries()).map(([k, x]) => { if (typeof k !== "string") throw new PlexityError("kunci kamus untuk 'js_data' harus teks."); return [k, jsv106(x)]; }));
      throw new PlexityError("'js_data' hanya menerima teks, angka, logika, kosong, daftar, himpunan, dan kamus.");
    };
    const jsd106 = (v) => JSON.stringify(jsv106(v)).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
    const userJs106 = (op) => { if (!(op instanceof Map)) return ""; let s = ""; if (op.has("skrip_berkas")) { const l = op.get("skrip_berkas"); for (const u of (Array.isArray(l) ? l : [l])) s += sb106("halaman", u, new Map([["tunda", true]])) + "\n"; } if (op.has("skrip")) s += scr106("halaman", op.get("skrip"), null) + "\n"; return s; };
    const BASE105 = ".tabel-int .cari{width:100%;padding:8px 12px;border:1px solid var(--gr);border-radius:10px;background:var(--bg);color:var(--fg);margin-bottom:8px;font:inherit}.tabel-int .gulir{overflow-x:auto}.tabel-int th[aria-sort]{cursor:pointer;user-select:none;white-space:nowrap}.tabel-int th[aria-sort=ascending]::after{content:' \\25B2';font-size:.7em}.tabel-int th[aria-sort=descending]::after{content:' \\25BC';font-size:.7em}.tabel-int th:focus-visible{outline:2px solid var(--ak)}.tabel-int .kosong{color:var(--mt)}.kontak{display:grid;gap:12px;max-width:520px}.kontak .bidang{display:grid;gap:4px}.kontak label{font-weight:600}.kontak input,.kontak textarea{width:100%;padding:9px 12px;border:1px solid var(--gr);border-radius:10px;background:var(--bg);color:var(--fg);font:inherit}.kontak button{border:0;cursor:pointer;font:inherit;font-weight:600;justify-self:start}.galeri-besar{display:grid;grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:10px;margin:1rem 0}.galeri-besar>a>img{width:100%;aspect-ratio:1/1;object-fit:cover}.lightbox{display:none;position:fixed;inset:0;background:rgba(0,0,0,.88);align-items:center;justify-content:center;z-index:60}.lightbox:target{display:flex}.lightbox img{max-width:92vw;max-height:88vh;border-radius:8px}.lightbox a{position:absolute;color:#fff;text-decoration:none;font-size:2.2rem;padding:8px 14px}.lightbox .tutup{top:6px;right:10px}.lightbox .sebelum{left:4px;top:45%}.lightbox .sesudah{right:4px;top:45%}";
    const temaBtn105 = (th, ak) => { const d = THEMES88.gelap, b = th === "gelap" ? THEMES88.terang : THEMES88[th]; const v = (t, a) => "--bg:" + t[0] + ";--fg:" + t[1] + ";--ak:" + (a || t[2]) + ";--kt:" + t[3] + ";--gr:" + t[4] + ";--mt:" + t[5]; return 'html[data-tema="gelap"]{' + v(d, ak) + '}html[data-tema="terang"]{' + v(b, ak) + '}.tombol-tema{position:fixed;right:14px;bottom:14px;width:44px;height:44px;border-radius:50%;border:1px solid var(--gr);background:var(--kt);color:var(--fg);font-size:1.3rem;cursor:pointer;z-index:40}.tombol-tema:focus-visible{outline:2px solid var(--ak)}'; };
    const BASE104 = ".modal{display:none;position:fixed;inset:0;background:rgba(0,0,0,.55);align-items:center;justify-content:center;padding:18px;z-index:50}.modal:target{display:flex}.modal-isi{background:var(--bg);color:var(--fg);max-width:520px;width:100%;border-radius:14px;padding:20px;position:relative;max-height:90vh;overflow:auto}.modal .tutup{position:absolute;right:12px;top:6px;font-size:1.6rem;text-decoration:none;color:var(--mt)}.resp .nav-cek{position:absolute;opacity:0;pointer-events:none}.resp .nav-ikon{display:none;cursor:pointer;font-size:1.5rem;line-height:1}@media(max-width:640px){nav.resp .nav-ikon{display:block}nav.resp .menu{display:none;width:100%;flex-direction:column}nav.resp .nav-cek:checked~.menu{display:flex}}.isi-md{line-height:1.7}.isi-md img{margin:.5rem 0}.meta-artikel{color:var(--mt);font-size:.95rem}";
    const BASE103 = ".tab{display:flex;flex-wrap:wrap;margin:1rem 0}.tab>input{position:absolute;opacity:0;pointer-events:none}.tab>label{order:1;padding:8px 16px;border:1px solid var(--gr);border-bottom:0;border-radius:10px 10px 0 0;background:var(--kt);cursor:pointer;margin-right:4px}.tab>.panel{order:2;width:100%;display:none;border:1px solid var(--gr);border-radius:0 10px 10px 10px;padding:14px;background:var(--kt)}.tab>input:checked+label{background:var(--ak);color:#fff;border-color:var(--ak)}.tab>input:checked+label+.panel{display:block}.tab>input:focus-visible+label{outline:2px solid var(--ak);outline-offset:2px}.carousel{display:flex;gap:10px;overflow-x:auto;scroll-snap-type:x mandatory;padding:4px 0;margin:1rem 0}.carousel img{flex:0 0 min(560px,85%);max-width:85%;scroll-snap-align:center;aspect-ratio:16/9;object-fit:cover}.bio{max-width:420px;margin:0 auto;text-align:center}.bio .tombol{display:block;margin:10px 0}.bio p{color:var(--mt)}.item-menu{display:flex;justify-content:space-between;gap:12px;border-bottom:1px dotted var(--gr);padding:8px 0}.item-menu small{display:block;color:var(--mt)}.item-menu .harga-item{font-weight:700;white-space:nowrap}.undangan{text-align:center;padding:40px 18px}.undangan .tanggal{font-size:1.4rem;font-weight:700;color:var(--ak);margin:.4rem 0}.tulisan{border-bottom:1px solid var(--gr);padding:14px 0}.tulisan time{color:var(--mt);font-size:.9rem}.tulisan h2{margin:.2rem 0}";
    const BASE102 = ".harga{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:14px;align-items:stretch;margin:1rem 0}.paket{background:var(--kt);border:1px solid var(--gr);border-radius:14px;padding:18px;display:flex;flex-direction:column;gap:8px}.paket.sorot{border-color:var(--ak);box-shadow:0 0 0 2px var(--ak)}.paket h3{margin:0}.paket .angka{font-size:1.8rem;font-weight:800;margin:0}.paket .angka small{font-size:.9rem;font-weight:400;color:var(--mt)}.paket ul{padding-left:18px;margin:6px 0;flex:1}.faq details{margin:8px 0}.statistik{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:12px;text-align:center;margin:1rem 0}.statistik strong{display:block;font-size:2rem;color:var(--ak)}.statistik span{color:var(--mt)}ol.langkah{list-style:none;counter-reset:l;padding:0;margin:1rem 0;display:grid;gap:12px}.langkah li{counter-increment:l;background:var(--kt);border:1px solid var(--gr);border-radius:12px;padding:12px 14px 12px 56px;position:relative}.langkah li::before{content:counter(l);position:absolute;left:14px;top:12px;width:30px;height:30px;border-radius:50%;background:var(--ak);color:#fff;display:flex;align-items:center;justify-content:center;font-weight:700}.langkah h3{margin:0 0 4px}.langkah p{margin:0;color:var(--mt)}.testimoni{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:14px;margin:1rem 0}.testimoni figure{margin:0;background:var(--kt);border:1px solid var(--gr);border-radius:12px;padding:14px 16px}.testimoni blockquote{margin:0 0 8px;padding:0;border:0;background:none}.testimoni figcaption{font-weight:600}.testimoni figcaption span{display:block;font-weight:400;color:var(--mt);font-size:.9rem}.cta{text-align:center;padding:32px 18px;margin:2rem 0;border-radius:14px;background:var(--ak);color:#fff}.cta h2{margin:0 0 6px;color:#fff}.cta p{margin:0 0 14px;opacity:.92}.cta .tombol{background:#fff;color:var(--ak)}.fitur{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:14px;margin:1rem 0}.item-fitur .ikon{font-size:1.8rem;display:block}.item-fitur h3{margin:6px 0 4px}.item-fitur p{margin:0;color:var(--mt)}.remah{font-size:.9rem;color:var(--mt);margin:0 0 12px}.remah ol{list-style:none;display:flex;flex-wrap:wrap;gap:4px;padding:0;margin:0}.remah li+li::before{content:'/';margin-right:4px}.remah a{text-decoration:none}";
    const themeCss92 = (tema, ak) => { const th = THEMES88[tema]; return ":root{--bg:" + th[0] + ";--fg:" + th[1] + ";--ak:" + (ak || th[2]) + ";--kt:" + th[3] + ";--gr:" + th[4] + ";--mt:" + th[5] + "}" + BASE88 + BASE102 + BASE103 + BASE104 + BASE105; };
    const htmlToText92 = (h) => String(h).replace(/<(script|style)[\s\S]*?<\/\1>/gi, "").replace(/<!--[\s\S]*?-->/g, "").replace(/<br\s*\/?>/gi, "\n").replace(/<\/(p|div|section|article|aside|header|footer|main|nav|li|tr|h[1-6]|table|ul|ol|dl|dt|dd|blockquote|pre|figure|figcaption|details|summary|form|fieldset)>/gi, "\n").replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&").split("\n").map((l) => l.replace(/[ \t]+/g, " ").trim()).join("\n").replace(/\n{3,}/g, "\n\n").trim();
    const prettyHtml92 = (h) => {
      const tokens = String(h).match(/<!--[\s\S]*?-->|<(script|style|pre|textarea)\b[\s\S]*?<\/\1>|<\/?[a-zA-Z!][^>]*>|[^<]+/gi) || [];
      const out = []; let depth = 0;
      const tagOf = (t) => { const m = /^<\/?([a-zA-Z0-9]+)/.exec(t); return m ? m[1].toLowerCase() : ""; };
      for (let i = 0; i < tokens.length; i++) {
        const t = tokens[i], ind = "  ".repeat(depth);
        if (/^<!--/.test(t) || /^<(script|style|pre|textarea)\b/i.test(t) || /^<!doctype/i.test(t)) { out.push(ind + t.trim()); continue; }
        if (!/^</.test(t)) { const s = t.replace(/\s+/g, " ").trim(); if (s) out.push(ind + s); continue; }
        const tg = tagOf(t), closing = /^<\//.test(t), voidT = VOID92.has(tg) || /\/>$/.test(t);
        if (closing) { depth = Math.max(0, depth - 1); out.push("  ".repeat(depth) + t); continue; }
        if (voidT) { out.push(ind + t); continue; }
        if (INLINE92.has(tg) && tokens[i + 1] !== undefined && !/^</.test(tokens[i + 1]) && tokens[i + 2] !== undefined && /^<\//.test(tokens[i + 2]) && tagOf(tokens[i + 2]) === tg) { out.push(ind + t + tokens[i + 1].replace(/\s+/g, " ").trim() + tokens[i + 2]); i += 2; continue; }
        out.push(ind + t); depth++;
      }
      return out.join("\n") + "\n";
    };
    const attrs92 = (fn, atr) => {
      if (atr === null || atr === undefined) return "";
      const cls = []; let idv = null, out = "";
      const tok = (s) => { for (const t of String(s).split(/\s+/)) { if (!t) continue; let m; if ((m = /^id_([A-Za-z][\w-]*)$/.exec(t))) { if (idv !== null && idv !== m[1]) throw new PlexityError("'" + fn + "' hanya boleh punya satu id, tetapi mendapat '" + idv + "' dan '" + m[1] + "'."); idv = m[1]; } else if ((m = /^kelas_([A-Za-z][\w-]*)$/.exec(t))) cls.push(m[1]); else if (/^[A-Za-z_][\w-]*$/.test(t)) cls.push(t); else throw new PlexityError("Nama kelas '" + t + "' pada '" + fn + "' hanya boleh berisi huruf, angka, garis bawah, dan tanda hubung."); } };
      if (typeof atr === "string") tok(atr);
      else if (Array.isArray(atr)) atr.forEach((x) => tok(toText(x)));
      else if (atr instanceof Map) {
        for (const [k, v] of atr.entries()) {
          if (v === null || v === undefined) continue;
          if (/^(kelas|id)_[A-Za-z][\w-]*$/.test(k)) { const b = bool91(v); if (b === null) throw new PlexityError("'" + k + "' pada '" + fn + "' berisi benar atau salah."); if (b) tok(k); continue; }
          if (k === "kelas" || k === "golongan" || k === "class") { if (Array.isArray(v)) v.forEach((x) => tok(toText(x))); else tok(toText(v)); continue; }
          if (k === "id") { const s = toText(v); if (!/^[A-Za-z][\w-]*$/.test(s)) throw new PlexityError("Id '" + s + "' pada '" + fn + "' harus diawali huruf dan hanya berisi huruf, angka, garis bawah, atau tanda hubung."); if (idv !== null && idv !== s) throw new PlexityError("'" + fn + "' hanya boleh punya satu id, tetapi mendapat '" + idv + "' dan '" + s + "'."); idv = s; continue; }
          const real = Object.prototype.hasOwnProperty.call(ATTR92, k) ? ATTR92[k] : (PASS92.has(k) || /^(data|aria)-[a-z0-9-]+$/.test(k) ? k : null);
          if (real === null) {
            if (/^on[a-z]+$/i.test(k)) throw new PlexityError("Atribut '" + k + "' pada '" + fn + "' tidak didukung. Perilaku halaman ditulis dengan situs.skrip.");
            if (k === "style" || k === "gaya") throw new PlexityError("Atribut '" + k + "' pada '" + fn + "' tidak didukung. Beri kelas (kelas_nama) lalu atur dengan situs.tampilan.");
            throw bad91("Atribut", k, Object.keys(ATTR92).concat(["kelas_nama", "id_nama"]), fn);
          }
          if (BOOLA92.has(real)) { const b = bool91(v); if (b === null) throw new PlexityError("Atribut '" + k + "' pada '" + fn + "' berisi benar atau salah."); if (b) out += " " + real; continue; }
          let s = Array.isArray(v) ? v.map((x) => toText(x)).join(" ") : toText(v);
          if (URLA92.has(real)) s = url88(fn, s);
          out += " " + real + '="' + esc88(s) + '"';
        }
      } else throw new PlexityError("Atribut untuk '" + fn + "' berupa teks seperti \"kelas_promo id_atas\" atau kamus seperti {kelas_promo: benar, nama: \"x\"}.");
      return (cls.length ? ' class="' + esc88(cls.join(" ")) + '"' : "") + (idv !== null ? ' id="' + esc88(idv) + '"' : "") + out;
    };
    const el92 = (fn, tag, isi, atr, extra) => {
      const a = attrs92(fn, atr) + (extra || "");
      let out;
      if (VOID92.has(tag)) out = "<" + tag + a + ">";
      else {
        let c, inl = INLINE92.has(tag);
        if (tag === "script" || tag === "style") c = (Array.isArray(isi) ? isi.map((x) => toText(x)).join("\n") : (isi === null || isi === undefined ? "" : toText(isi))).replace(new RegExp("</(" + tag + ")", "gi"), "<\\/$1");
        else if (isi === null || isi === undefined) c = "";
        else if (Array.isArray(isi)) c = inl ? isi.map((x) => piece88(x)).join("") : body88(isi);
        else c = piece88(isi);
        out = inl || c === "" ? "<" + tag + a + ">" + c + "</" + tag + ">" : "<" + tag + a + ">\n" + c + "\n</" + tag + ">";
      }
      return DANGER92.has(tag) ? "<!--mentah-->\n" + out : out;
    };
    const withDef92 = (atr, defs) => { const m = new Map(defs); if (atr instanceof Map) for (const [k, v] of atr.entries()) m.set(k, v); else if (typeof atr === "string" || Array.isArray(atr)) m.set("kelas", atr); else if (atr !== null && atr !== undefined) throw new PlexityError("Atribut berupa kamus atau nama kelas."); return m; };
    const EL92 = {};
    for (const [nm, tg, vd] of NAMES92) EL92[nm] = vd ? ((a) => { needN(nm, a, 0, 1); return el92(nm, tg, null, a.length ? a[0] : null); }) : ((a) => { needN(nm, a, 0, 2); return el92(nm, tg, a.length ? a[0] : null, a.length > 1 ? a[1] : null); });
    mod("tyz", {
      inti: (a) => { needN("inti", a, 0); return TYZ_INTI.slice(); },
      modul: (a) => { needN("modul", a, 0); return TYZ_MODUL.slice(); },
      ke_pxy: (a) => { needN("ke_pxy", a, 1, 2); const j = a.length > 1 ? S2("ke_pxy", a[1]).toLowerCase() : null; if (j !== null && !["sc", "mandiri"].includes(j)) throw bad91("Jenis", j, ["sc", "mandiri"], "ke_pxy"); return tyzKompilasi(toText(a[0]), j); },
      jenis: (a) => { needN("jenis", a, 1); const sh = tyzShebang(toText(a[0])); return sh === "sc" ? "TinyurzScript" : sh === "mandiri" ? "Tinyurz" : null; },
      versi: (a) => { needN("versi", a, 0); return TYZ_VERSI; },
    });
    mod("situs", {
      ...EL92,
      tyz: (a) => { needN("tyz", a, 1); const k = Array.isArray(a[0]) ? a[0].map((x) => toText(x)).join("\n") : toText(a[0]); tyzKompilasi(k, "sc"); return "<!--mentah-->\n<script type=\"text/tinyurz\">" + k.replace(/<\/(script)/gi, "<\\/$1") + "<\/script>"; },
      tyz_berkas: (a) => { needN("tyz_berkas", a, 1); return "<!--mentah-->\n<script type=\"text/tinyurz\" src=\"" + esc88(url88("tyz_berkas", a[0])) + "\"><\/script>"; },
      skrip_js: (a) => { needN("skrip_js", a, 1, 2); return "<!--mentah-->\n" + scr106("skrip_js", a[0], a.length > 1 ? a[1] : null); },
      skrip_js_berkas: (a) => { needN("skrip_js_berkas", a, 1, 2); return "<!--mentah-->\n" + sb106("skrip_js_berkas", a[0], a.length > 1 ? a[1] : null); },
      js_data: (a) => { needN("js_data", a, 1); return jsd106(a[0]); },
      pada_muat: (a) => { needN("pada_muat", a, 1); const k = Array.isArray(a[0]) ? a[0].map((x) => toText(x)).join("\n") : toText(a[0]); return "<!--mentah-->\n" + scr106("pada_muat", 'document.addEventListener("DOMContentLoaded", function () {\n' + k + "\n});", null); },
      js_saat: (a) => { needN("js_saat", a, 3); const sel = S2("js_saat", a[0]), ev = S2("js_saat", a[1]); if (!/^[a-z]{2,20}$/.test(ev)) throw new PlexityError("nama peristiwa harus huruf kecil, misalnya \"click\", \"input\", atau \"submit\"."); const k = Array.isArray(a[2]) ? a[2].map((x) => toText(x)).join("\n") : toText(a[2]); return "<!--mentah-->\n" + scr106("js_saat", 'document.addEventListener("DOMContentLoaded", function () {\n  document.querySelectorAll(' + jsd106(sel) + ").forEach(function (el) {\n    el.addEventListener(" + jsd106(ev) + ", function (event) {\n" + k + "\n    });\n  });\n});", null); },

      tabel_interaktif: (a) => {
        needN("tabel_interaktif", a, 2, 3); if (!Array.isArray(a[0]) || !a[0].length) throw new PlexityError("'tabel_interaktif' membutuhkan daftar judul kolom."); if (!Array.isArray(a[1]) || a[1].some((r) => !Array.isArray(r))) throw new PlexityError("'tabel_interaktif' membutuhkan daftar baris, tiap baris berupa daftar sel.");
        const op = a.length > 2 && a[2] !== null ? a[2] : new Map(); if (!(op instanceof Map)) throw new PlexityError("opsi 'tabel_interaktif' berupa kamus {cari: benar, label_cari: \"Cari...\"}.");
        const n = a[0].length; for (const r of a[1]) if (r.length !== n) throw new PlexityError("setiap baris harus punya " + n + " sel, sesuai jumlah judul kolom.");
        const cari = !(op.has("cari") && bool91(op.get("cari")) === false), lb = toText(gv102(op, "label_cari", "Cari di tabel..."));
        return '<div class="tabel-int">\n' + (cari ? '<input type="search" class="cari" placeholder="' + esc88(lb) + '" aria-label="' + esc88(lb) + '">\n' : "") + '<div class="gulir"><table>\n<thead><tr>' + a[0].map((c) => '<th scope="col" tabindex="0" aria-sort="none">' + piece88(c) + "</th>").join("") + "</tr></thead>\n<tbody>\n" + a[1].map((r) => "<tr>" + r.map((c) => "<td>" + piece88(c) + "</td>").join("") + "</tr>").join("\n") + '\n</tbody>\n</table></div>\n<p class="kosong" hidden>Tidak ada data yang cocok.</p>\n<script>' + TABEL105 + "<\/script>\n</div>";
      },
      formulir_kontak: (a) => {
        needN("formulir_kontak", a, 1, 2); const aksi = url88("formulir_kontak", a[0]), op = a.length > 1 && a[1] !== null ? a[1] : new Map(); if (!(op instanceof Map)) throw new PlexityError("opsi 'formulir_kontak' berupa kamus {tombol, metode, bidang}.");
        const met = toText(gv102(op, "metode", "post")).toLowerCase(); if (!["post", "get"].includes(met)) throw bad91("Metode", met, ["post", "get"], "formulir_kontak");
        const DEF = { nama: ["Nama", "text", "name"], surel: ["Surel", "email", "email"], telepon: ["Telepon", "tel", "tel"], subjek: ["Subjek", "text", ""], pesan: ["Pesan", "area", ""] };
        const bd = gv102(op, "bidang", ["nama", "surel", "pesan"]); if (!Array.isArray(bd) || !bd.length) throw new PlexityError("'bidang' berupa daftar, misalnya [\"nama\", \"surel\", \"pesan\"].");
        const isi = bd.map((k0) => { const k = toText(k0); if (!Object.prototype.hasOwnProperty.call(DEF, k)) throw bad91("Bidang", k, Object.keys(DEF), "formulir_kontak"); const [lab, tp, ac] = DEF[k]; return '<div class="bidang"><label for="k-' + k + '">' + lab + "</label>" + (tp === "area" ? '<textarea id="k-' + k + '" name="' + k + '" rows="5" required></textarea>' : '<input type="' + tp + '" id="k-' + k + '" name="' + k + '"' + (ac ? ' autocomplete="' + ac + '"' : "") + (k !== "telepon" ? " required" : "") + ">") + "</div>"; });
        return '<form class="kontak" action="' + esc88(aksi) + '" method="' + met + '">\n' + isi.join("\n") + '\n<button type="submit" class="tombol">' + piece88(gv102(op, "tombol", "Kirim")) + "</button>\n</form>";
      },
      galeri_besar: (a) => {
        needN("galeri_besar", a, 1); if (!Array.isArray(a[0]) || !a[0].length) throw new PlexityError("'galeri_besar' membutuhkan daftar gambar: alamat atau pasangan [alamat, alt].");
        const it = a[0].map((x, i) => { const u = url88("galeri_besar", Array.isArray(x) ? x[0] : x), al = Array.isArray(x) && x.length > 1 ? toText(x[1]) : ""; return [u, al || "Gambar " + (i + 1)]; }); let h = 0; for (const ch of it.map((p) => p[0]).join("|")) h = (h * 31 + ch.charCodeAt(0)) >>> 0; const id = "gb" + h.toString(36), n = it.length;
        return '<div class="galeri-besar">\n' + it.map((p, i) => '<a href="#' + id + "-" + i + '"><img src="' + esc88(p[0]) + '" alt="' + esc88(p[1]) + '" loading="lazy"></a>').join("\n") + "\n" + it.map((p, i) => '<div class="lightbox" id="' + id + "-" + i + '" role="dialog" aria-modal="true" aria-label="' + esc88(p[1] || "Gambar " + (i + 1)) + '">\n<a class="tutup" href="#" aria-label="Tutup">×</a>' + (n > 1 ? '<a class="sebelum" href="#' + id + "-" + ((i + n - 1) % n) + '" aria-label="Sebelumnya">‹</a><a class="sesudah" href="#' + id + "-" + ((i + 1) % n) + '" aria-label="Berikutnya">›</a>' : "") + '\n<img src="' + esc88(p[0]) + '" alt="' + esc88(p[1]) + '">\n</div>').join("\n") + "\n</div>";
      },

      markdown: (a) => { needN("markdown", a, 1); return "<!--mentah-->\n" + '<div class="isi-md">\n' + md104(toText(a[0])) + "\n</div>"; },
      modal: (a) => { needN("modal", a, 3); const id = S2("modal", a[0]); if (!/^[A-Za-z][\w-]*$/.test(id)) throw new PlexityError("id modal harus diawali huruf dan hanya berisi huruf, angka, _ atau -."); return '<div class="modal" id="' + id + '" role="dialog" aria-modal="true" aria-labelledby="' + id + '-judul">\n<div class="modal-isi">\n<a class="tutup" href="#" aria-label="Tutup">×</a>\n<h2 id="' + id + '-judul">' + piece88(a[1]) + "</h2>\n" + body88(a[2]) + "\n</div>\n</div>"; },
      buka_modal: (a) => { needN("buka_modal", a, 2); const id = S2("buka_modal", a[1]); if (!/^[A-Za-z][\w-]*$/.test(id)) throw new PlexityError("id modal tidak valid."); return '<a class="tombol" href="#' + id + '">' + piece88(a[0]) + "</a>"; },
      navigasi_responsif: (a) => { needN("navigasi_responsif", a, 2); const ps = pairs88("navigasi_responsif", a[1]); return '<nav class="resp">\n<a class="merek" href="index.html">' + esc88(toText(a[0])) + '</a>\n<input type="checkbox" id="nav-cek" class="nav-cek" aria-label="Buka menu">\n<label for="nav-cek" class="nav-ikon" aria-hidden="true">☰</label>\n<div class="menu">' + ps.map((p) => '<a href="' + esc88(url88("navigasi_responsif", p[1])) + '">' + esc88(toText(p[0])) + "</a>").join("") + "</div>\n</nav>"; },
      rss: (a) => {
        needN("rss", a, 4); const base = S2("rss", a[1]).replace(/\/+$/, ""); if (!/^https?:\/\/[^\s]+$/.test(base)) throw new PlexityError("alamat dasar rss harus diawali http:// atau https://.");
        const it = ml102("rss", a[3]).map((m) => { const t = toText(gv102(m, "tautan", "")); if (!t) throw new PlexityError("setiap item rss membutuhkan 'tautan'."); const tg = toText(gv102(m, "tanggal", "")), dt = tg ? new Date(tg + (/^\d{4}-\d{2}-\d{2}$/.test(tg) ? "T00:00:00Z" : "")) : null; if (dt && isNaN(dt.getTime())) throw new PlexityError("tanggal rss '" + tg + "' harus seperti 2027-01-31."); const full = /^https?:/i.test(t) ? t : base + "/" + t.replace(/^\/+/, ""); return "    <item>\n      <title>" + esc88(toText(gv102(m, "judul", ""))) + "</title>\n      <link>" + esc88(full) + "</link>\n      <guid>" + esc88(full) + "</guid>\n" + (toText(gv102(m, "ringkasan", "")) ? "      <description>" + esc88(toText(gv102(m, "ringkasan", ""))) + "</description>\n" : "") + (dt ? "      <pubDate>" + dt.toUTCString() + "</pubDate>\n" : "") + "    </item>"; });
        return '<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0">\n  <channel>\n    <title>' + esc88(S2("rss", a[0])) + "</title>\n    <link>" + esc88(base + "/") + "</link>\n    <description>" + esc88(S2("rss", a[2])) + "</description>\n" + it.join("\n") + "\n  </channel>\n</rss>\n";
      },

      tab: (a) => { needN("tab", a, 1); const ps = pairs88("tab", a[0]); if (!ps.length) throw new PlexityError("'tab' membutuhkan minimal satu tab."); let h = 0; for (const ch of ps.map((p) => toText(p[0])).join("|")) h = (h * 31 + ch.charCodeAt(0)) >>> 0; const id = "tab" + h.toString(36); return '<div class="tab">\n' + ps.map(([j, isi], i) => '<input type="radio" name="' + id + '" id="' + id + "-" + i + '"' + (i === 0 ? " checked" : "") + '><label for="' + id + "-" + i + '">' + piece88(j) + '</label><div class="panel">' + body88(isi) + "</div>").join("\n") + "\n</div>"; },
      carousel: (a) => { needN("carousel", a, 1, 2); if (!Array.isArray(a[0]) || !a[0].length) throw new PlexityError("'carousel' membutuhkan daftar gambar: alamat atau pasangan [alamat, alt]."); const lb = a.length > 1 ? S2("carousel", a[1]) : "Galeri gambar"; return '<div class="carousel" role="region" aria-label="' + esc88(lb) + '" tabindex="0">\n' + a[0].map((x) => { const u = Array.isArray(x) ? x[0] : x, al = Array.isArray(x) && x.length > 1 ? toText(x[1]) : ""; return '<img src="' + esc88(url88("carousel", u)) + '" alt="' + esc88(al) + '" loading="lazy">'; }).join("\n") + "\n</div>"; },
      templat: (a) => {
        needN("templat", a, 2); const nm = S2("templat", a[0]).toLowerCase(), d = a[1];
        const NAMA = ["portofolio", "tautan_bio", "menu_makan", "undangan", "blog", "artikel"]; if (!NAMA.includes(nm)) throw bad91("Templat", nm, NAMA, "templat");
        if (!(d instanceof Map)) throw new PlexityError("'templat' membutuhkan data berupa kamus, misalnya {nama: \"Ani\", profesi: \"Desainer\"}.");
        const S = G.get("situs").$ns, call = (f, ...x) => S[f](x), g = (k, df) => toText(gv102(d, k, df)), lst = (k) => { const v = gv102(d, k, []); return Array.isArray(v) ? v : []; };
        const need = (k) => { if (!d.has(k) || toText(d.get(k)) === "") throw new PlexityError("templat '" + nm + "' membutuhkan data '" + k + "'."); };
        const kaki = call("kaki", "© " + new Date().getFullYear() + " " + g("nama", g("judul", ""))), mentah = (h) => "<!--mentah-->\n" + h;
        const tema = g("tema", nm === "menu_makan" ? "kopi" : nm === "undangan" ? "hijau" : "terang"), op = new Map([["deskripsi", g("deskripsi", g("tentang", g("bio", g("slogan", g("pesan", "")))))], ["tema_otomatis", true]]); if (d.has("warna")) op.set("warna", d.get("warna"));
        if (nm === "portofolio") {
          need("nama"); need("profesi"); const pr = ml102("proyek", lst("proyek")), k = gv102(d, "kontak", new Map());
          const kontak = k instanceof Map ? Array.from(k.entries()).map(([x, v]) => "<li><b>" + esc88(String(x)) + ":</b> " + (x === "surel" ? '<a href="mailto:' + esc88(toText(v)) + '">' + esc88(toText(v)) + "</a>" : esc88(toText(v))) + "</li>").join("") : "";
          return call("halaman", g("nama", "") + " - " + g("profesi", ""), [call("navigasi", g("nama", ""), new Map([["Tentang", "#tentang"], ["Proyek", "#proyek"], ["Kontak", "#kontak"]])), call("hero", g("nama", ""), g("profesi", ""), "Lihat proyek", "#proyek"), call("bagian", "Tentang", call("paragraf", g("tentang", ""))), call("bagian", "Proyek", call("kolom", pr.map((p) => '<div class="kartu"><h3>' + esc88(toText(gv102(p, "judul", ""))) + "</h3><p>" + esc88(toText(gv102(p, "teks", ""))) + "</p>" + (toText(gv102(p, "tautan", "")) ? '<p><a href="' + esc88(url88("templat", toText(gv102(p, "tautan", "")))) + '" rel="noopener">Lihat proyek</a></p>' : "") + "</div>"))), mentah('<section id="kontak">\n<h2>Kontak</h2>\n<ul>' + kontak + "</ul>\n</section>"), kaki], tema, op);
        }
        if (nm === "tautan_bio") {
          need("nama"); const ps = pairs88("tautan", gv102(d, "tautan", new Map()));
          return call("halaman", g("nama", ""), [mentah('<div class="bio">\n<h1>' + esc88(g("nama", "")) + "</h1>\n<p>" + esc88(g("bio", "")) + "</p>\n" + ps.map((p) => '<a class="tombol" href="' + esc88(url88("templat", p[1])) + '" rel="noopener">' + esc88(toText(p[0])) + "</a>").join("\n") + "\n</div>"), kaki], tema, op);
        }
        if (nm === "menu_makan") {
          need("nama"); const m = gv102(d, "menu", new Map()); if (!(m instanceof Map)) throw new PlexityError("data 'menu' berupa kamus {\"Minuman\": [{nama, harga, teks}]}.");
          const grup = Array.from(m.entries()).map(([kat, items]) => mentah('<section id="' + slug88(String(kat)) + '">\n<h2>' + esc88(String(kat)) + "</h2>\n" + ml102("menu", Array.isArray(items) ? items : []).map((it) => '<div class="item-menu"><div><b>' + esc88(toText(gv102(it, "nama", ""))) + "</b>" + (toText(gv102(it, "teks", "")) ? "<small>" + esc88(toText(gv102(it, "teks", ""))) + "</small>" : "") + '</div><span class="harga-item">' + esc88(toText(gv102(it, "harga", ""))) + "</span></div>").join("\n") + "\n</section>"));
          return call("halaman", g("nama", "") + " - Menu", [call("hero", g("nama", ""), g("slogan", "")), ...grup, mentah("<p>" + esc88([g("alamat", ""), g("jam", "")].filter(Boolean).join(" · ")) + "</p>"), kaki], tema, op);
        }
        if (nm === "undangan") {
          need("judul"); need("tanggal"); need("tempat");
          return call("halaman", g("judul", ""), [mentah('<div class="undangan">\n<p>Kami mengundang kamu ke</p>\n<h1>' + esc88(g("judul", "")) + '</h1>\n<p class="tanggal">' + esc88(g("tanggal", "") + (g("waktu", "") ? ", " + g("waktu", "") : "")) + "</p>\n<p><b>" + esc88(g("tempat", "")) + "</b><br>" + esc88(g("alamat", "")) + "</p>\n" + (g("pesan", "") ? "<p>" + esc88(g("pesan", "")) + "</p>\n" : "") + (g("rsvp", "") ? '<a class="tombol" href="' + esc88(url88("templat", g("rsvp", ""))) + '">Konfirmasi kehadiran</a>\n' : "") + "</div>"), kaki], tema, op);
        }
        if (nm === "artikel") {
          need("judul"); need("isi");
          return call("halaman", g("judul", ""), [call("navigasi_responsif", g("situs", g("penulis", "Beranda")), new Map([["Beranda", "index.html"]])), mentah('<article>\n<h1>' + esc88(g("judul", "")) + '</h1>\n<p class="meta-artikel">' + esc88([g("tanggal", ""), g("penulis", "")].filter(Boolean).join(" · ")) + "</p>\n" + md104(g("isi", "")) + "\n</article>"), kaki], tema, op);
        }
        need("judul"); const tl = ml102("tulisan", lst("tulisan"));
        return call("halaman", g("judul", ""), [call("navigasi", g("judul", ""), new Map([["Beranda", "index.html"]])), mentah("<h1>" + esc88(g("judul", "")) + "</h1>\n<p>" + esc88(g("deskripsi", "")) + "</p>\n" + tl.map((t) => '<article class="tulisan">\n<time>' + esc88(toText(gv102(t, "tanggal", ""))) + "</time>\n<h2>" + (toText(gv102(t, "tautan", "")) ? '<a href="' + esc88(url88("templat", toText(gv102(t, "tautan", "")))) + '">' + esc88(toText(gv102(t, "judul", ""))) + "</a>" : esc88(toText(gv102(t, "judul", "")))) + "</h2>\n<p>" + esc88(toText(gv102(t, "ringkasan", ""))) + "</p>\n</article>").join("\n")), kaki], tema, op);
      },

      harga: (a) => { needN("harga", a, 1); return '<div class="harga">\n' + ml102("harga", a[0]).map((p) => { const sor = bool91(gv102(p, "sorot", false)) === true, per = gv102(p, "periode", ""), fit = gv102(p, "fitur", []), tb = gv102(p, "tombol", ""); return '<div class="paket' + (sor ? " sorot" : "") + '">\n<h3>' + piece88(gv102(p, "nama", "")) + '</h3>\n<p class="angka">' + piece88(gv102(p, "harga", "")) + (per ? "<small>/" + esc88(toText(per)) + "</small>" : "") + "</p>\n" + (Array.isArray(fit) && fit.length ? "<ul>" + fit.map((f) => "<li>" + piece88(f) + "</li>").join("") + "</ul>\n" : "") + (tb ? '<a class="tombol" href="' + esc88(url88("harga", gv102(p, "tujuan", "#"))) + '">' + piece88(tb) + "</a>\n" : "") + "</div>"; }).join("\n") + "\n</div>"; },
      faq: (a) => { needN("faq", a, 1); return '<div class="faq">\n' + pairs88("faq", a[0]).map(([q, j]) => "<details>\n<summary>" + piece88(q) + "</summary>\n<p>" + piece88(j) + "</p>\n</details>").join("\n") + "\n</div>"; },
      statistik: (a) => { needN("statistik", a, 1); return '<div class="statistik">\n' + pairs88("statistik", a[0]).map(([n, l]) => "<div><strong>" + piece88(n) + "</strong><span>" + piece88(l) + "</span></div>").join("\n") + "\n</div>"; },
      tahap: (a) => { needN("tahap", a, 1); if (!Array.isArray(a[0])) throw new PlexityError("'tahap' membutuhkan daftar langkah: teks, pasangan [judul, teks], atau kamus {judul, teks}."); return '<ol class="langkah">\n' + a[0].map((x) => { let j = "", t = ""; if (Array.isArray(x)) { j = x[0]; t = x.length > 1 ? x[1] : ""; } else if (x instanceof Map) { j = gv102(x, "judul", ""); t = gv102(x, "teks", ""); } else j = x; return "<li><h3>" + piece88(j) + "</h3>" + (toText(t) !== "" ? "<p>" + piece88(t) + "</p>" : "") + "</li>"; }).join("\n") + "\n</ol>"; },
      testimoni: (a) => { needN("testimoni", a, 1); return '<div class="testimoni">\n' + ml102("testimoni", a[0]).map((m) => "<figure><blockquote><p>" + piece88(gv102(m, "isi", "")) + "</p></blockquote><figcaption>" + piece88(gv102(m, "nama", "")) + (toText(gv102(m, "peran", "")) !== "" ? "<span>" + piece88(gv102(m, "peran", "")) + "</span>" : "") + "</figcaption></figure>").join("\n") + "\n</div>"; },
      cta: (a) => { needN("cta", a, 2, 4); if (a.length === 3) throw new PlexityError("'cta' membutuhkan teks tombol dan tujuannya sekaligus: cta(judul, teks, teks_tombol, url)."); return '<div class="cta">\n<h2>' + piece88(a[0]) + "</h2>\n<p>" + piece88(a[1]) + "</p>\n" + (a.length > 3 ? '<a class="tombol" href="' + esc88(url88("cta", a[3])) + '">' + piece88(a[2]) + "</a>\n" : "") + "</div>"; },
      fitur: (a) => { needN("fitur", a, 1); return '<div class="fitur">\n' + ml102("fitur", a[0]).map((m) => '<div class="item-fitur">' + (toText(gv102(m, "ikon", "")) !== "" ? '<span class="ikon" aria-hidden="true">' + esc88(toText(gv102(m, "ikon", ""))) + "</span>" : "") + "<h3>" + piece88(gv102(m, "judul", "")) + "</h3><p>" + piece88(gv102(m, "teks", "")) + "</p></div>").join("\n") + "\n</div>"; },
      remah: (a) => { needN("remah", a, 1); const ps = pairs88("remah", a[0]); return '<div class="remah" role="navigation" aria-label="Remah roti"><ol>' + ps.map((p, i) => (i === ps.length - 1 || toText(p[1]) === "" ? '<li aria-current="page">' + piece88(p[0]) + "</li>" : '<li><a href="' + esc88(url88("remah", p[1])) + '">' + piece88(p[0]) + "</a></li>")).join("") + "</ol></div>"; },
      periksa: (a) => { needN("periksa", a, 1); return fromJs(audit102(toText(a[0]))); },
      ringkas: (a) => { needN("ringkas", a, 1); return ringkas102(toText(a[0])); },
      sitemap: (a) => { needN("sitemap", a, 2); const base = S2("sitemap", a[0]).replace(/\/+$/, ""); if (!/^https?:\/\/[^\s]+$/.test(base)) throw new PlexityError("alamat dasar sitemap harus diawali http:// atau https://, misalnya \"https://contoh.dev\"."); if (!Array.isArray(a[1])) throw new PlexityError("'sitemap' membutuhkan daftar jalur halaman."); const x = (s) => esc88(s); return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + a[1].map((j) => { const p = pathOk102("sitemap", toText(j)); return "  <url><loc>" + x(base + "/" + (p === "index.html" ? "" : p)) + "</loc></url>"; }).join("\n") + "\n</urlset>\n"; },
      robots: (a) => { needN("robots", a, 0, 2); const base = a.length > 0 && a[0] !== null ? S2("robots", a[0]).replace(/\/+$/, "") : ""; if (base && !/^https?:\/\/[^\s]+$/.test(base)) throw new PlexityError("alamat dasar robots harus diawali http:// atau https://."); const blok = a.length > 1 && a[1] !== null ? bool91(a[1]) === true : false; return "User-agent: *\n" + (blok ? "Disallow: /\n" : "Allow: /\n") + (base ? "Sitemap: " + base + "/sitemap.xml\n" : ""); },
      manifest: (a) => { needN("manifest", a, 1, 2); const op = a.length > 1 && a[1] !== null ? a[1] : new Map(); if (!(op instanceof Map)) throw new PlexityError("opsi 'manifest' berupa kamus {warna, latar, mulai, ikon}."); const nm = S2("manifest", a[0]); const wr = (k, d) => { const v = toText(gv102(op, k, d)); if (!/^(#[0-9a-fA-F]{3,8}|[a-zA-Z]{3,20})$/.test(v)) throw new PlexityError("warna '" + v + "' pada '" + k + "' tidak valid."); return v; }; const ik = gv102(op, "ikon", []); return JSON.stringify({ name: nm, short_name: nm.slice(0, 12), start_url: toText(gv102(op, "mulai", "./")), display: "standalone", background_color: wr("latar", "#ffffff"), theme_color: wr("warna", "#2563eb"), icons: Array.isArray(ik) ? ik.map((u) => ({ src: toText(u), sizes: "any", type: toText(u).endsWith(".svg") ? "image/svg+xml" : "image/png" })) : [] }, null, 2) + "\n"; },
      proyek: (a) => {
        needN("proyek", a, 2, 3); const nm = S2("proyek", a[0]); if (!(a[1] instanceof Map)) throw new PlexityError("'proyek' membutuhkan kamus {\"index.html\": halaman, \"tentang.html\": halaman}.");
        const op = a.length > 2 && a[2] !== null ? a[2] : new Map(); if (!(op instanceof Map)) throw new PlexityError("opsi 'proyek' berupa kamus {url: \"https://contoh.dev\", halaman_404: benar}.");
        for (const k of op.keys()) if (!["url", "halaman_404", "robots", "sitemap"].includes(k)) throw bad91("Opsi", k, ["url", "halaman_404", "robots", "sitemap"], "proyek");
        const out = new Map(); for (const [j, h] of a[1].entries()) out.set(pathOk102("proyek", j), toText(h));
        if (!out.has("index.html")) throw new PlexityError("proyek harus punya halaman \"index.html\".");
        const base = op.has("url") ? S2("proyek", op.get("url")).replace(/\/+$/, "") : ""; if (base && !/^https?:\/\/[^\s]+$/.test(base)) throw new PlexityError("opsi 'url' harus diawali http:// atau https://.");
        if (!out.has("404.html") && (!op.has("halaman_404") || bool91(op.get("halaman_404")) !== false)) out.set("404.html", "<!DOCTYPE html>\n<html lang=\"id\">\n<head>\n<meta charset=\"utf-8\">\n<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n<title>Halaman tidak ditemukan - " + esc88(nm) + "</title>\n<style>body{font-family:system-ui,sans-serif;text-align:center;padding:15vh 18px;color:#1f2430}a{color:#2563eb}</style>\n</head>\n<body>\n<main>\n<h1>404</h1>\n<p>Halaman yang kamu cari tidak ada.</p>\n<p><a href=\"/\">Kembali ke beranda</a></p>\n</main>\n</body>\n</html>\n");
        const htmls = Array.from(out.keys()).filter((k) => k.endsWith(".html") && k !== "404.html");
        if (base && !(op.has("sitemap") && bool91(op.get("sitemap")) === false)) out.set("sitemap.xml", "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<urlset xmlns=\"http://www.sitemaps.org/schemas/sitemap/0.9\">\n" + htmls.map((p) => "  <url><loc>" + esc88(base + "/" + (p === "index.html" ? "" : p)) + "</loc></url>").join("\n") + "\n</urlset>\n");
        if (!(op.has("robots") && bool91(op.get("robots")) === false)) out.set("robots.txt", "User-agent: *\nAllow: /\n" + (base && out.has("sitemap.xml") ? "Sitemap: " + base + "/sitemap.xml\n" : ""));
        return out;
      },

      isian: (a) => { needN("isian", a, 1, 2); const j = S2("isian", a[0]), t = Object.prototype.hasOwnProperty.call(INPUT92, j) ? INPUT92[j] : (Object.values(INPUT92).includes(j) ? j : null); if (!t) throw bad91("Jenis isian", j, Object.keys(INPUT92), "isian"); return el92("isian", "input", null, a.length > 1 ? a[1] : null, ' type="' + t + '"'); },
      opsi: (a) => { needN("opsi", a, 1, 2); return el92("opsi", "option", a[0], a.length > 1 ? new Map([["nilai", a[1]]]) : null); },
      label: (a) => { needN("label", a, 1, 2); return el92("label", "label", a[0], a.length > 1 ? new Map([["untuk", a[1]]]) : null); },
      audio: (a) => { needN("audio", a, 1, 2); return el92("audio", "audio", "", withDef92(a.length > 1 ? a[1] : null, [["sumber", a[0]], ["kontrol", true]])); },
      video: (a) => { needN("video", a, 1, 2); return el92("video", "video", "", withDef92(a.length > 1 ? a[1] : null, [["sumber", a[0]], ["kontrol", true]])); },
      sumber: (a) => { needN("sumber", a, 1, 2); return el92("sumber", "source", null, new Map([["sumber", a[0]]].concat(a.length > 1 ? [["jenis", a[1]]] : []))); },
      trek: (a) => { needN("trek", a, 1, 2); return el92("trek", "track", null, withDef92(a.length > 1 ? a[1] : null, [["sumber", a[0]]])); },
      elemen: (a) => { needN("elemen", a, 1, 3); const tg = S2("elemen", a[0]).toLowerCase(); if (!TAGS92.includes(tg)) throw bad91("Elemen", tg, TAGS92, "elemen"); return el92("elemen", tg, a.length > 1 ? a[1] : null, a.length > 2 ? a[2] : null); },

      aman: (a) => { needN("aman", a, 1); return esc88(toText(a[0])); },
      mentah: (a) => { needN("mentah", a, 1); return "<!--mentah-->\n" + toText(a[0]); },
      judul: (a) => { needN("judul", a, 1, 2); const n = a.length > 1 ? Z2("judul", a[1]) : 1; if (n < 1 || n > 6) throw new PlexityError("'judul' menerima tingkat 1 sampai 6."); return "<h" + n + ">" + piece88(a[0]) + "</h" + n + ">"; },
      paragraf: (a) => { needN("paragraf", a, 1); return "<p>" + (Array.isArray(a[0]) ? a[0].map((x) => piece88(x)).join("") : piece88(a[0])) + "</p>"; },
      tebal: (a) => { needN("tebal", a, 1); return "<strong>" + piece88(a[0]) + "</strong>"; },
      miring: (a) => { needN("miring", a, 1); return "<em>" + piece88(a[0]) + "</em>"; },
      tautan: (a) => { needN("tautan", a, 2); const u = url88("tautan", a[1]), ext = /^https?:/i.test(u); return '<a href="' + esc88(u) + '"' + (ext ? ' target="_blank" rel="noopener"' : "") + ">" + piece88(a[0]) + "</a>"; },
      gambar: (a) => { needN("gambar", a, 1, 2); return '<img src="' + esc88(url88("gambar", a[0])) + '" alt="' + esc88(a.length > 1 ? S2("gambar", a[1]) : "") + '" loading="lazy">'; },
      daftar: (a) => { needN("daftar", a, 1, 2); const v = a[0]; if (!Array.isArray(v)) throw new PlexityError("'daftar' membutuhkan daftar item."); const tg = a.length > 1 && truthy(a[1]) ? "ol" : "ul"; return "<" + tg + ">\n" + v.map((x) => "<li>" + body88(x) + "</li>").join("\n") + "\n</" + tg + ">"; },
      tabel: (a) => { needN("tabel", a, 2); const h = a[0], r = a[1]; if (!Array.isArray(h) || !Array.isArray(r) || r.some((x) => !Array.isArray(x))) throw new PlexityError("'tabel' membutuhkan daftar judul kolom dan daftar baris (tiap baris berupa daftar)."); return "<table>\n<thead><tr>" + h.map((x) => "<th>" + piece88(x) + "</th>").join("") + "</tr></thead>\n<tbody>\n" + r.map((row) => "<tr>" + row.map((x) => "<td>" + piece88(x) + "</td>").join("") + "</tr>").join("\n") + "\n</tbody>\n</table>"; },
      tombol: (a) => { needN("tombol", a, 2); return '<a class="tombol" href="' + esc88(url88("tombol", a[1])) + '">' + piece88(a[0]) + "</a>"; },
      kartu: (a) => { needN("kartu", a, 2); return '<div class="kartu">\n<h3>' + piece88(a[0]) + "</h3>\n" + (Array.isArray(a[1]) ? body88(a[1]) : (isHtml88(toText(a[1])) ? toText(a[1]) : "<p>" + esc88(toText(a[1])) + "</p>")) + "\n</div>"; },
      bagian: (a) => { needN("bagian", a, 2); const t = toText(a[0]); return '<section id="' + slug88(t) + '">\n<h2>' + esc88(t) + "</h2>\n" + body88(a[1]) + "\n</section>"; },
      kolom: (a) => { needN("kolom", a, 1); if (!Array.isArray(a[0])) throw new PlexityError("'kolom' membutuhkan daftar isi kolom."); return '<div class="kolom">\n' + a[0].map((x) => (/^\s*<div class="kartu"/.test(toText(x)) ? body88(x) : "<div>" + body88(x) + "</div>")).join("\n") + "\n</div>"; },
      hero: (a) => { needN("hero", a, 1, 4); if (a.length === 3) throw new PlexityError("'hero' membutuhkan teks tombol dan tujuannya sekaligus: hero(judul, subjudul, teks_tombol, url)."); const sub = a.length > 1 && toText(a[1]) !== "" ? "<p>" + piece88(a[1]) + "</p>\n" : "", tb = a.length > 3 ? '<a class="tombol" href="' + esc88(url88("hero", a[3])) + '">' + piece88(a[2]) + "</a>\n" : ""; return '<div class="hero">\n<h1>' + piece88(a[0]) + "</h1>\n" + sub + tb + "</div>"; },
      galeri: (a) => { needN("galeri", a, 1, 2); if (!Array.isArray(a[0])) throw new PlexityError("'galeri' membutuhkan daftar alamat gambar."); const alt = a.length > 1 ? S2("galeri", a[1]) : ""; return '<div class="galeri">\n' + a[0].map((u, i) => '<img src="' + esc88(url88("galeri", u)) + '" alt="' + esc88(alt ? alt + " " + (i + 1) : "") + '" loading="lazy">').join("\n") + "\n</div>"; },
      kutipan: (a) => { needN("kutipan", a, 1, 2); return "<blockquote>\n<p>" + piece88(a[0]) + "</p>" + (a.length > 1 ? "\n<cite>" + piece88(a[1]) + "</cite>" : "") + "\n</blockquote>"; },
      lipat: (a) => { needN("lipat", a, 2); return "<details>\n<summary>" + piece88(a[0]) + "</summary>\n" + (Array.isArray(a[1]) ? body88(a[1]) : (isHtml88(toText(a[1])) ? toText(a[1]) : "<p>" + esc88(toText(a[1])) + "</p>")) + "\n</details>"; },
      sematkan: (a) => { needN("sematkan", a, 1, 2); const u = S2("sematkan", a[0]).trim(); if (!/^https:\/\//i.test(u)) throw new PlexityError("'sematkan' hanya menerima alamat yang diawali https://"); return '<div class="sematan"><iframe src="' + esc88(u) + '" title="' + esc88(a.length > 1 ? S2("sematkan", a[1]) : "Sematan") + '" loading="lazy" allowfullscreen></iframe></div>'; },
      garis: (a) => { needN("garis", a, 0); return "<hr>"; },
      kode: (a) => { needN("kode", a, 1); return "<pre><code>" + esc88(toText(a[0])) + "</code></pre>"; },
      navigasi: (a) => { needN("navigasi", a, 2); const ps = pairs88("navigasi", a[1]); return '<nav>\n<a class="merek" href="index.html">' + esc88(toText(a[0])) + '</a>\n<div class="menu">' + ps.map((p) => '<a href="' + esc88(url88("navigasi", p[1])) + '">' + esc88(toText(p[0])) + "</a>").join("") + "</div>\n</nav>"; },
      kaki: (a) => { needN("kaki", a, 1); return "<footer>" + piece88(a[0]) + "</footer>"; },
      tampilan: (a) => { needN("tampilan", a, 1); return css91(a[0]); },
      gaya: (a) => { needN("gaya", a, 1); const m = a[0]; if (!(m instanceof Map)) throw new PlexityError("'gaya' membutuhkan kamus {pemilih: {properti: nilai}}."); return Array.from(m.entries()).map(([sel, props]) => { if (!(props instanceof Map)) throw new PlexityError("'gaya' membutuhkan nilai berupa kamus {properti: nilai} untuk pemilih '" + sel + "'."); return sel + "{" + Array.from(props.entries()).map(([k, v]) => String(k).replace(/_/g, "-") + ":" + toText(v)).join(";") + "}"; }).join("\n"); },
      halaman: (a) => {
        needN("halaman", a, 2, 4); const jd = toText(a[0]), isi = Array.isArray(a[1]) ? a[1] : [a[1]], tema = a.length > 2 ? S2("halaman", a[2]).toLowerCase() : "terang", op = a.length > 3 ? a[3] : null;
        if (!THEMES88[tema]) throw new PlexityError("'halaman' mengenal tema: " + Object.keys(THEMES88).join(", ") + ".");
        if (op !== null && !(op instanceof Map)) throw new PlexityError("'halaman' membutuhkan opsi berupa kamus, misalnya {deskripsi: \"...\", bahasa: \"id\"}.");
        const get = (k, d) => (op && op.has(k) ? toText(op.get(k)) : d);
        const ak = get("warna", ""); if (ak && !/^(#[0-9a-fA-F]{3,8}|[a-zA-Z]{3,20})$/.test(ak)) throw new PlexityError("Opsi 'warna' harus berupa kode seperti #ff6600 atau nama warna seperti tomato.");
        const tanpa = op && op.has("tanpa_gaya_dasar") && bool91(op.get("tanpa_gaya_dasar")) === true;
        const top = [], main = [];
        for (const x of isi) { const s = body88(x); (/^\s*<(nav|header|footer)\b/.test(s) ? top : main).push(s); } if (op && op.has("tyz")) { const kt = Array.isArray(op.get("tyz")) ? op.get("tyz").map((x) => toText(x)).join("\n") : toText(op.get("tyz")); tyzKompilasi(kt, "sc"); main.push("<!--mentah-->\n<script type=\"text/tinyurz\">" + kt.replace(/<\/(script)/gi, "<\\/$1") + "<\/script>"); } if (op && op.has("pxy")) { const kp = Array.isArray(op.get("pxy")) ? op.get("pxy").map((x) => toText(x)).join("\n") : toText(op.get("pxy")); main.push("<!--mentah-->\n<script type=\"text/plexity\">" + kp.replace(/<\/(script)/gi, "<\\/$1") + "<\/script>"); }
        const navs = top.filter((s) => /^\s*<(nav|header)\b/.test(s)), foots = top.filter((s) => /^\s*<footer\b/.test(s));
        const user = (get("gaya", "") ? get("gaya", "") : "") + (op && op.has("tampilan") ? (get("gaya", "") ? "\n" : "") + css91(op.get("tampilan")) : "");
        const oto = !tanpa && tema !== "gelap" && op && op.has("tema_otomatis") && bool91(op.get("tema_otomatis")) === true; const btn = !tanpa && op && op.has("tombol_tema") && bool91(op.get("tombol_tema")) === true; const css = (tanpa ? "" : themeCss92(tema, ak)) + (btn ? temaBtn105(tema, ak) : "") + (oto ? "@media (prefers-color-scheme:dark){:root{--bg:" + THEMES88.gelap[0] + ";--fg:" + THEMES88.gelap[1] + ";--ak:" + (ak || THEMES88.gelap[2]) + ";--kt:" + THEMES88.gelap[3] + ";--gr:" + THEMES88.gelap[4] + ";--mt:" + THEMES88.gelap[5] + "}}" : "") + (user ? (tanpa ? "" : "\n") + user : "");
        const bf = op && op.has("berkas_gaya") ? (Array.isArray(op.get("berkas_gaya")) ? op.get("berkas_gaya") : [op.get("berkas_gaya")]).map((x) => toText(x)) : [];
        const hasProg = top.concat(main).some((s) => /type="text\/(plexity|tinyurz)"/.test(s));
        const rt = get("runtime", "plexity-runtime.js");
        return "<!DOCTYPE html>\n<html lang=\"" + esc88(get("bahasa", "id")) + "\">\n<head>\n<meta charset=\"utf-8\">\n<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n" + (oto ? "<meta name=\"color-scheme\" content=\"light dark\">\n" : "") + "<title>" + esc88(jd) + "</title>\n" + (get("ikon", "") ? '<link rel="icon" href="data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><text y=".9em" font-size="90">' + esc88(get("ikon", "")) + "</text></svg>") + '">\n' : "") + (get("deskripsi", "") ? '<meta name="description" content="' + esc88(get("deskripsi", "")) + '">\n' : "") + seo102(op, jd) + bf.map((f) => '<link rel="stylesheet" href="' + esc88(url88("halaman", f)) + '">\n').join("") + (css.trim() ? "<style>" + css + "</style>\n" : "") + (btn ? "<script>try{var t=localStorage.getItem('plx-tema');if(t)document.documentElement.setAttribute('data-tema',t)}catch(e){}<\/script>\n" : "") + (get("kepala", "") ? get("kepala", "") + "\n" : "") + "</head>\n<body>\n" + navs.join("\n") + "\n<main class=\"wadah\">\n" + main.join("\n") + "\n</main>\n" + foots.join("\n") + "\n" + (hasProg ? '<script src="' + esc88(url88("halaman", rt)) + '"><\/script>\n' : "") + userJs106(op) + (btn ? "<button class=\"tombol-tema\" type=\"button\" aria-label=\"Ganti tema terang atau gelap\">&#9680;</button>\n<script>(function(){var b=document.querySelector('.tombol-tema'),r=document.documentElement;b.addEventListener('click',function(){var c=getComputedStyle(document.body).backgroundColor.match(/\\d+/g)||[255,255,255],g=r.getAttribute('data-tema')||((+c[0]*299+ +c[1]*587+ +c[2]*114)/1000<128?'gelap':'terang'),n=g==='gelap'?'terang':'gelap';r.setAttribute('data-tema',n);try{localStorage.setItem('plx-tema',n)}catch(e){}})})()<\/script>\n" : "") + "</body>\n</html>\n";
      },
      css_dasar: (a) => { needN("css_dasar", a, 0, 2); const tema = a.length > 0 ? S2("css_dasar", a[0]).toLowerCase() : "terang"; if (!THEMES88[tema]) throw new PlexityError("'css_dasar' mengenal tema: " + Object.keys(THEMES88).join(", ") + "."); const ak = a.length > 1 ? S2("css_dasar", a[1]) : ""; if (ak && !/^(#[0-9a-fA-F]{3,8}|[a-zA-Z]{3,20})$/.test(ak)) throw new PlexityError("Warna aksen harus berupa kode seperti #ff6600 atau nama warna."); return themeCss92(tema, ak); },
      program: (a) => { needN("program", a, 1); const k = Array.isArray(a[0]) ? a[0].map((x) => toText(x)).join("\n") : toText(a[0]); return "<!--mentah-->\n<script type=\"text/plexity\">" + k.replace(/<\/(script)/gi, "<\\/$1") + "<\/script>"; },
      program_berkas: (a) => { needN("program_berkas", a, 1); return "<!--mentah-->\n<script type=\"text/plexity\" src=\"" + esc88(url88("program_berkas", a[0])) + "\"><\/script>"; },
      render: (a) => { needN("render", a, 1); return body88(a[0]); },
      ke_teks: (a) => { needN("ke_teks", a, 1); return htmlToText92(toText(a[0])); },
      rapikan: (a) => { needN("rapikan", a, 1); return prettyHtml92(toText(a[0])); },
      tabel_data: (a) => { needN("tabel_data", a, 1, 2); const d = a[0]; if (!Array.isArray(d) || d.some((r) => !(r instanceof Map))) throw new PlexityError("'tabel_data' membutuhkan daftar kamus, misalnya [{nama: \"A\", umur: 3}]."); let cols; if (a.length > 1) { if (!Array.isArray(a[1])) throw new PlexityError("Kolom pada 'tabel_data' berupa daftar nama kunci."); cols = a[1].map((x) => toText(x)); } else { cols = []; for (const r of d) for (const k of r.keys()) if (!cols.includes(k)) cols.push(k); } return "<table>\n<thead><tr>" + cols.map((k) => "<th>" + esc88(k) + "</th>").join("") + "</tr></thead>\n<tbody>\n" + d.map((r) => "<tr>" + cols.map((k) => "<td>" + (r.has(k) ? piece88(r.get(k)) : "") + "</td>").join("") + "</tr>").join("\n") + "\n</tbody>\n</table>"; },
    });
    // ===== 9.5 DOM, 9.6-9.8 peladen, 9.9 soket =====
    const arity92 = (f) => { if (f && f.type === "Function") { let p = f.params; if (p.length && p[p.length - 1][3]) p = p.slice(0, -1); return p.length && p[p.length - 1][2] ? Infinity : p.length; } return Infinity; };
    const enqueue92 = (fn) => { const p = (I._q92 || Promise.resolve()).then(fn, fn); I._q92 = p.then(() => {}, () => {}); return p; };
    const report92 = (e) => { const m = e && e.message ? e.message : String(e); if (I.host && typeof I.host.galat === "function") I.host.galat(m); else if (typeof console !== "undefined") console.error("PleXity Error: " + m); };
    const callH92 = (f, args) => { if (!(typeof f === "function" || (f && f.type === "Function"))) throw new PlexityError("nilai ini bukan fungsi dan tidak dapat dipanggil."); return I.callValue(f, args.slice(0, Math.min(args.length, arity92(f))), null); };
    const handler92 = (f, args) => enqueue92(async () => { try { await callH92(f, args); } catch (e) { report92(e); } });
    class DomRef { constructor(el) { this.el = el; } toString() { return "<" + this.el.tagName.toLowerCase() + (this.el.id ? "#" + this.el.id : "") + ">"; } }
    const DOC = () => { const d = I.host && I.host.dom; if (!d) throw new PlexityError("modul dom hanya bisa dipakai di halaman web. Buat halamannya dengan situs.halaman, sisipkan programnya dengan situs.program_berkas(\"app.pxy\"), lalu buka pratinjau situsnya."); return d; };
    const EL = (nm, v) => { if (v instanceof DomRef) return v.el; if (typeof v === "string") { const q = v.trim(); const d = DOC(); let e = null; try { e = /^[#.\[]/.test(q) || /[\s>+~]/.test(q) ? d.querySelector(q) : (d.getElementById(q) || d.querySelector(q)); } catch (_) { throw new PlexityError("selektor '" + q + "' tidak valid. Contoh: \"#tombol\" atau \".kartu\"."); } if (!e) throw new PlexityError("elemen '" + q + "' tidak ditemukan di halaman."); return e; } throw new PlexityError("'" + nm + "' membutuhkan elemen (dari dom.ambil, dom.semua, dom.buat) atau selektor seperti \"#tombol\"."); };
const ELS = (nm, v) => { if (typeof v === "string" && /^[.\[]|[\s>+~,]/.test(v.trim())) { const d = DOC(); let l = []; try { l = Array.from(d.querySelectorAll(v.trim())); } catch (_) { throw new PlexityError("selektor '" + v + "' tidak valid. Contoh: \"#tombol\" atau \".kartu\"."); } if (!l.length) throw new PlexityError("elemen '" + v.trim() + "' tidak ditemukan di halaman."); return l; } return [EL(nm, v)]; };
    const EVT92 = { klik: "click", dobel_klik: "dblclick", ketik: "input", ubah: "change", kirim: "submit", tekan: "keydown", lepas: "keyup", masuk: "mouseenter", keluar: "mouseleave", fokus: "focus", kabur: "blur" };
    const timers92 = new Map(); let timerSeq92 = 0;
    const store92 = {};
    mod("dom", {
      ambil: (a) => { needN("ambil", a, 1); const e = DOC().getElementById(S2("ambil", a[0])); return e ? new DomRef(e) : null; },
      semua: (a) => { needN("semua", a, 1); return Array.from(DOC().getElementsByClassName(S2("semua", a[0]))).map((e) => new DomRef(e)); },
      tag: (a) => { needN("tag", a, 1); return Array.from(DOC().getElementsByTagName(S2("tag", a[0]))).map((e) => new DomRef(e)); },
      isi: (a) => { needN("isi", a, 1, 2); if (a.length > 1) { EL("isi", a[0]).textContent = toText(a[1]); return null; } return EL("isi", a[0]).textContent; },
      atur_isi: (a) => { needN("atur_isi", a, 2); EL("atur_isi", a[0]).textContent = toText(a[1]); return null; },
      html: (a) => { needN("html", a, 1); return EL("html", a[0]).innerHTML; },
      atur_html: (a) => { needN("atur_html", a, 2); EL("atur_html", a[0]).innerHTML = body88(a[1]); return null; },
      tambah: (a) => { needN("tambah", a, 2); EL("tambah", a[0]).insertAdjacentHTML("beforeend", body88(a[1])); return null; },
      sisip_awal: (a) => { needN("sisip_awal", a, 2); EL("sisip_awal", a[0]).insertAdjacentHTML("afterbegin", body88(a[1])); return null; },
      hapus: (a) => { needN("hapus", a, 1); EL("hapus", a[0]).remove(); return null; },
      kosongkan: (a) => { needN("kosongkan", a, 1); EL("kosongkan", a[0]).textContent = ""; return null; },
      nilai: (a) => { needN("nilai", a, 1, 2); const e = EL("nilai", a[0]); if (a.length > 1) { if (e.type === "checkbox" || e.type === "radio") e.checked = truthy(a[1]); else e.value = toText(a[1]); return null; } return e.type === "checkbox" || e.type === "radio" ? e.checked : e.value; },
      atur_nilai: (a) => { needN("atur_nilai", a, 2); const e = EL("atur_nilai", a[0]); if (e.type === "checkbox" || e.type === "radio") e.checked = truthy(a[1]); else e.value = toText(a[1]); return null; },
      atribut: (a) => { needN("atribut", a, 2); const v = EL("atribut", a[0]).getAttribute(S2("atribut", a[1])); return v === null ? null : v; },
      atur_atribut: (a) => { needN("atur_atribut", a, 3); const n = S2("atur_atribut", a[1]); if (/^on/i.test(n) || n.toLowerCase() === "style") throw new PlexityError("atribut '" + n + "' tidak didukung. Pakai dom.saat untuk peristiwa dan kelas untuk gaya."); let v = toText(a[2]); if (/^(href|src|action)$/i.test(n)) v = url88("atur_atribut", v); EL("atur_atribut", a[0]).setAttribute(n, v); return null; },
      tambah_kelas: (a) => { needN("tambah_kelas", a, 2); EL("tambah_kelas", a[0]).classList.add(S2("tambah_kelas", a[1])); return null; },
      hapus_kelas: (a) => { needN("hapus_kelas", a, 2); EL("hapus_kelas", a[0]).classList.remove(S2("hapus_kelas", a[1])); return null; },
      ganti_kelas: (a) => { needN("ganti_kelas", a, 2); return EL("ganti_kelas", a[0]).classList.toggle(S2("ganti_kelas", a[1])); },
      ada_kelas: (a) => { needN("ada_kelas", a, 2); return EL("ada_kelas", a[0]).classList.contains(S2("ada_kelas", a[1])); },
      tampilkan: (a) => { needN("tampilkan", a, 1); EL("tampilkan", a[0]).style.display = ""; return null; },
      sembunyikan: (a) => { needN("sembunyikan", a, 1); EL("sembunyikan", a[0]).style.display = "none"; return null; },
      fokus: (a) => { needN("fokus", a, 1); EL("fokus", a[0]).focus(); return null; },
      gulir: (a) => { needN("gulir", a, 1); EL("gulir", a[0]).scrollIntoView({ behavior: "smooth" }); return null; },
      judul: (a) => { needN("judul", a, 1); DOC().title = toText(a[0]); return null; },
      buat: (a) => { needN("buat", a, 1, 2); const t = S2("buat", a[0]).toLowerCase(); if (!TAGS92.includes(t) || DANGER92.has(t)) throw bad91("Elemen", t, TAGS92.filter((x) => !DANGER92.has(x)), "buat"); const e = DOC().createElement(t); if (a.length > 1) e.textContent = toText(a[1]); return new DomRef(e); },
      letakkan: (a) => { needN("letakkan", a, 2); EL("letakkan", a[0]).appendChild(EL("letakkan", a[1])); return null; },
      saat: (a) => {
        needN("saat", a, 3); const els = ELS("saat", a[0]), nm = S2("saat", a[1]); if (!Object.prototype.hasOwnProperty.call(EVT92, nm)) throw bad91("Peristiwa", nm, Object.keys(EVT92), "saat");
        const f = a[2]; if (!(typeof f === "function" || (f && f.type === "Function"))) throw new PlexityError("'saat' membutuhkan fungsi pada argumen ketiga.");
        els.forEach((e) => e.addEventListener(EVT92[nm], (ev) => { if (nm === "kirim") ev.preventDefault(); const info = new Map([["id", e.id || null], ["nilai", e.type === "checkbox" || e.type === "radio" ? !!e.checked : (typeof e.value === "string" ? e.value : null)], ["tombol", ev.key === undefined ? null : ev.key]]); handler92(f, f && f.params && f.params.length >= 3 ? [info, info.get("nilai"), info.get("tombol")] : [info]); }));
        return null;
      },
      tunda: (a) => { needN("tunda", a, 2); const ms = I.numArg("tunda", a[0]), f = a[1]; const id = ++timerSeq92; timers92.set(id, setTimeout(() => { timers92.delete(id); handler92(f, []); }, ms)); return id; },
      ulang: (a) => { needN("ulang", a, 2); const ms = I.numArg("ulang", a[0]); if (ms < 50) throw new PlexityError("'ulang' membutuhkan jeda minimal 50 milidetik."); const f = a[1], id = ++timerSeq92; timers92.set(id, setInterval(() => handler92(f, []), ms)); return id; },
      hentikan: (a) => { needN("hentikan", a, 1); const id = I.intArg("hentikan", a[0]), t = timers92.get(id); if (t !== undefined) { clearTimeout(t); clearInterval(t); timers92.delete(id); } return null; },
      simpan: (a) => { needN("simpan", a, 2); const k = S2("simpan", a[0]), v = JSON.stringify(toJs(a[1])); try { DOC().defaultView.localStorage.setItem("plx:" + k, v); } catch (_) { store92[k] = v; } return null; },
      muat: (a) => { needN("muat", a, 1, 2); const k = S2("muat", a[0]); let v = null; try { v = DOC().defaultView.localStorage.getItem("plx:" + k); } catch (_) { v = Object.prototype.hasOwnProperty.call(store92, k) ? store92[k] : null; } if (v === null || v === undefined) return a.length > 1 ? a[1] : null; try { return fromJs(JSON.parse(v)); } catch (_) { return a.length > 1 ? a[1] : null; } },
    });
    // ----- peladen (server), routing, REST -----
    let klienSeq92 = 0;
    const GUID92 = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
    const CORS92 = { "access-control-allow-origin": "*", "access-control-allow-methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS", "access-control-allow-headers": "content-type, authorization" };
    const MIME92 = { html: "text/html; charset=utf-8", htm: "text/html; charset=utf-8", css: "text/css; charset=utf-8", js: "text/javascript; charset=utf-8", json: "application/json; charset=utf-8", txt: "text/plain; charset=utf-8", svg: "image/svg+xml", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", ico: "image/x-icon", pdf: "application/pdf", mp3: "audio/mpeg", mp4: "video/mp4", woff2: "font/woff2" };
    const METODE92 = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"];
    class Balasan92 { constructor(isi, status, jenis) { this.isi = isi; this.status = status; this.jenis = jenis; this.header = new Map(); } toString() { return "<balasan " + this.status + ">"; } }
    class Peladen92 { constructor() { this.rutes = []; this.sebelum = []; this.tidakAda = null; this.galat = null; this.cors = false; this.statis = []; this.wss = []; this.http = null; this.klien = new Set(); } toString() { return "<peladen>"; } }
    class Kelompok92 { constructor(root, awalan) { this.root = root; this.awalan = awalan; } toString() { return "<kelompok " + this.awalan + ">"; } }
    class Klien92 { constructor(sock, srv, jalur) { this.sock = sock; this.srv = srv; this.jalur = jalur; this.id = ++klienSeq92; this.buka = true; this.data = new Map(); } toString() { return "<klien " + this.id + ">"; } }
    class Web92 { constructor(ws) { this.ws = ws; } toString() { return "<soket web>"; } }
    const SRV = (nm, s) => { if (s instanceof Peladen92) return [s, ""]; if (s instanceof Kelompok92) return [s.root, s.awalan]; throw new PlexityError("'" + nm + "' membutuhkan peladen dari peladen.buat() atau kelompok dari peladen.kelompok()."); };
    const compile92 = (nm, pola) => {
      if (typeof pola !== "string" || pola[0] !== "/") throw new PlexityError("Jalur pada '" + nm + "' harus berupa teks yang diawali '/', misalnya \"/pengguna/:id\".");
      const names = [], p = pola.replace(/\/+$/, ""); if (p === "") return { re: /^\/?$/, names };
      const segs = p.split("/").slice(1), parts = segs.map((sg, i) => {
        if (sg === "*") { if (i !== segs.length - 1) throw new PlexityError("'*' pada jalur hanya boleh di bagian terakhir."); names.push("*"); return "(.*)"; }
        if (/^:[A-Za-z_]\w*$/.test(sg)) { names.push(sg.slice(1)); return "([^/]+)"; }
        if (sg.includes(":") || sg.includes("*")) throw new PlexityError("Bagian jalur '" + sg + "' tidak valid. Parameter ditulis utuh seperti :id.");
        return sg.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      });
      return { re: new RegExp("^/" + parts.join("/") + "/?$"), names };
    };
    const metodeList = (nm, m) => { const l = (Array.isArray(m) ? m : [m]).map((x) => S2(nm, x).toUpperCase()); for (const x of l) if (x !== "*" && !METODE92.includes(x)) throw bad91("Metode", x, METODE92.concat(["*"]), nm); return l.includes("*") ? ["*"] : l; };
    const addRoute = (nm, s, metode, jalur, fn, def) => { const [srv, aw] = SRV(nm, s); if (!(typeof fn === "function" || (fn && fn.type === "Function"))) throw new PlexityError("'" + nm + "' membutuhkan fungsi penangan pada argumen terakhir."); const full = aw + (jalur === "/" && aw ? "" : jalur); const c = compile92(nm, full); srv.rutes.push({ metode: metodeList(nm, metode), pola: full, re: c.re, names: c.names, fn, def: def || 200 }); return null; };
    const jenisOf = (isi) => (/^\s*</.test(isi) ? "text/html; charset=utf-8" : "text/plain; charset=utf-8");
    const norm92 = (v, def) => {
      if (v instanceof Balasan92) { const st = v.status || def || 200; let body, ct = v.jenis; if (typeof v.isi === "string") { body = v.isi; ct = ct || jenisOf(body); } else if (v.isi === null || v.isi === undefined) { body = ""; } else { body = JSON.stringify(toJs(v.isi)); ct = ct || "application/json; charset=utf-8"; } const h = {}; if (ct && body !== "") h["content-type"] = ct; for (const [k, x] of v.header) h[String(k).toLowerCase()] = toText(x); return { status: st, headers: h, body }; }
      if (v === null || v === undefined) return { status: def === 201 ? 201 : 204, headers: {}, body: "" };
      if (typeof v === "string") return { status: def || 200, headers: { "content-type": jenisOf(v) }, body: v };
      return { status: def || 200, headers: { "content-type": "application/json; charset=utf-8" }, body: JSON.stringify(toJs(v)) };
    };
    const jsonRes = (status, obj) => ({ status, headers: { "content-type": "application/json; charset=utf-8" }, body: JSON.stringify(obj) });
    const dispatch92 = async (srv, r) => {
      const [pathname, qs = ""] = String(r.url).split("?");
      const kueri = new Map(); for (const [k, x] of new URLSearchParams(qs)) kueri.set(k, x);
      const header = new Map(Object.keys(r.header || {}).map((k) => [k.toLowerCase(), String(r.header[k])]));
      const ct = header.get("content-type") || "", body = r.badan || "";
      let json = null, formulir = new Map();
      if (body && (/json/i.test(ct) || /^\s*[\[{]/.test(body))) { try { json = fromJs(JSON.parse(body)); } catch (_) { json = null; } }
      if (body && /x-www-form-urlencoded/i.test(ct)) for (const [k, x] of new URLSearchParams(body)) formulir.set(k, x);
      const parameter = new Map();
      const req = new Map([["metode", r.metode], ["jalur", pathname], ["kueri", kueri], ["parameter", parameter], ["header", header], ["badan", body], ["json", json], ["formulir", formulir], ["alamat", r.ip || ""], ["host", header.get("host") || ""]]);
      const finish = (res) => { if (srv.cors) Object.assign(res.headers, CORS92); return res; };
      try {
        if (r.metode === "OPTIONS" && srv.cors) return finish({ status: 204, headers: {}, body: "" });
        for (const f of srv.sebelum) { const v = await callH92(f, [req]); if (v !== null && v !== undefined) return finish(norm92(v, 200)); }
        const cari = r.metode === "HEAD" ? "GET" : r.metode, allow = new Set(); let hit = null;
        for (const rt of srv.rutes) { const m = rt.re.exec(pathname); if (!m) continue; if (rt.metode[0] === "*" || rt.metode.includes(cari)) { hit = { rt, m }; break; } rt.metode.forEach((x) => allow.add(x)); }
        if (hit) { hit.rt.names.forEach((n, i) => { let x = hit.m[i + 1]; try { x = decodeURIComponent(x); } catch (_) {} parameter.set(n, x); }); return finish(norm92(await callH92(hit.rt.fn, [req]), hit.rt.def)); }
        const nd = I.host && I.host.node;
        if (nd && (cari === "GET") && srv.statis.length) {
          for (const st of srv.statis) {
            if (!(pathname === st.awalan || pathname.startsWith(st.awalan.endsWith("/") ? st.awalan : st.awalan + "/"))) continue;
            let rel; try { rel = decodeURIComponent(pathname.slice(st.awalan.length)); } catch (_) { rel = ""; }
            let abs = nd.path.resolve(st.folder, "." + nd.path.sep + rel.replace(/^\/+/, ""));
            if (abs !== st.folder && !abs.startsWith(st.folder + nd.path.sep)) return finish(jsonRes(403, { galat: "dilarang" }));
            try { if (nd.fs.statSync(abs).isDirectory()) abs = nd.path.join(abs, "index.html"); if (nd.fs.statSync(abs).isFile()) { const ext = abs.split(".").pop().toLowerCase(); return finish({ status: 200, headers: { "content-type": MIME92[ext] || "application/octet-stream" }, body: "", file: abs }); } } catch (_) {}
          }
        }
        if (allow.size) { const res = jsonRes(405, { galat: "Metode " + r.metode + " tidak diizinkan untuk " + pathname }); res.headers.allow = Array.from(allow).join(", "); return finish(res); }
        if (srv.tidakAda) return finish(norm92(await callH92(srv.tidakAda, [req]), 404));
        return finish(jsonRes(404, { galat: "Tidak ditemukan: " + pathname }));
      } catch (e) {
        const msg = e && e.message ? e.message : String(e);
        if (srv.galat) { try { return finish(norm92(await callH92(srv.galat, [req, msg]), 500)); } catch (_) {} }
        return finish(jsonRes(500, { galat: msg }));
      }
    };
    const frame92 = (nd, opcode, payload) => { const b = Buffer.from(payload); let h; if (b.length < 126) h = Buffer.from([0x80 | opcode, b.length]); else if (b.length < 65536) { h = Buffer.alloc(4); h[0] = 0x80 | opcode; h[1] = 126; h.writeUInt16BE(b.length, 2); } else { h = Buffer.alloc(10); h[0] = 0x80 | opcode; h[1] = 127; h.writeBigUInt64BE(BigInt(b.length), 2); } return Buffer.concat([h, b]); };
    const wsAttach92 = (nd, srv, rq, sock) => {
      const path = rq.url.split("?")[0], route = srv.wss.find((w) => w.re.test(path)), key = rq.headers["sec-websocket-key"];
      if (!route || !key || String(rq.headers.upgrade || "").toLowerCase() !== "websocket") { sock.write("HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n"); sock.destroy(); return; }
      const accept = nd.crypto.createHash("sha1").update(key + GUID92).digest("base64");
      sock.write("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " + accept + "\r\n\r\n");
      const kl = new Klien92(sock, srv, path); srv.klien.add(kl);
      let buf = Buffer.alloc(0), frag = [], closed = false;
      const closeNow = (code) => { if (closed) return; closed = true; kl.buka = false; srv.klien.delete(kl); try { if (code) { const p = Buffer.alloc(2); p.writeUInt16BE(code, 0); sock.write(frame92(nd, 8, p)); } sock.end(); } catch (_) {} const f = route.h.get("tutup"); if (f) handler92(f, [kl]); };
      kl.close = closeNow;
      const f0 = route.h.get("terhubung"); if (f0) handler92(f0, [kl]);
      sock.on("data", (d) => {
        buf = Buffer.concat([buf, d]);
        for (;;) {
          if (buf.length < 2) return;
          const fin = (buf[0] & 0x80) !== 0, op = buf[0] & 0x0f, masked = (buf[1] & 0x80) !== 0; let len = buf[1] & 0x7f, off = 2;
          if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); off = 4; } else if (len === 127) { if (buf.length < 10) return; len = Number(buf.readBigUInt64BE(2)); off = 10; }
          if (len > 1048576) return closeNow(1009);
          if (!masked) return closeNow(1002);
          if (buf.length < off + 4 + len) return;
          const mk = buf.subarray(off, off + 4), data = Buffer.from(buf.subarray(off + 4, off + 4 + len)); for (let i = 0; i < data.length; i++) data[i] ^= mk[i % 4];
          buf = buf.subarray(off + 4 + len);
          if (op === 8) return closeNow(1000);
          if (op === 9) { try { sock.write(frame92(nd, 10, data)); } catch (_) {} continue; }
          if (op === 10) continue;
          frag.push(data);
          if (fin) { const msg = Buffer.concat(frag).toString("utf8"); frag = []; const fm = route.h.get("pesan"); if (fm) handler92(fm, [kl, msg]); }
        }
      });
      sock.on("close", () => closeNow(0)); sock.on("error", () => closeNow(0));
    };
    const sendTo92 = (kl, teks) => { const nd = I.host && I.host.node; if (!kl.buka) throw new PlexityError("koneksi klien sudah tertutup."); kl.sock.write(frame92(nd, 1, Buffer.from(teks, "utf8"))); };
    const mkBal = (nm, a, jenis, defSt) => { needN(nm, a, 1, 2); return new Balasan92(a[0], a.length > 1 ? I.intArg(nm, a[1]) : defSt, jenis); };
    const labelAcak92 = (nd, n) => { const al = "abcdefghijklmnopqrstuvwxyz0123456789"; let out = ""; const buf = new Uint8Array(n); if (globalThis.crypto && globalThis.crypto.getRandomValues) globalThis.crypto.getRandomValues(buf); else if (nd && nd.crypto) nd.crypto.randomFillSync(buf); else for (let i = 0; i < n; i++) buf[i] = Math.floor(Math.random() * 256); for (let i = 0; i < n; i++) out += al[buf[i] % al.length]; return out; };
    const httpHandler92 = (nd, srv) => (rq, rs) => {
      const chunks = []; let size = 0, over = false;
      rq.on("data", (c) => { size += c.length; if (size > 1048576) { over = true; return; } chunks.push(c); });
      rq.on("end", () => {
        if (over) { rs.writeHead(413, { "content-type": "application/json" }); rs.end('{"galat":"badan permintaan terlalu besar"}'); return; }
        const hd = {}; for (const k of Object.keys(rq.headers)) hd[k] = String(rq.headers[k]);
        enqueue92(() => dispatch92(srv, { metode: rq.method, url: rq.url, header: hd, badan: Buffer.concat(chunks).toString("utf8"), ip: rq.socket.remoteAddress || "" })).then((res) => {
          if (res.file) { rs.writeHead(res.status, res.headers); if (rq.method === "HEAD") { rs.end(); return; } const st = nd.fs.createReadStream(res.file); st.on("error", () => rs.end()); st.pipe(rs); return; }
          const h = Object.assign({ "content-length": Buffer.byteLength(res.body) }, res.headers); rs.writeHead(res.status, h); rs.end(rq.method === "HEAD" ? undefined : res.body);
        }, () => { rs.writeHead(500, { "content-type": "text/plain" }); rs.end("galat internal"); });
      });
    };
    const listen92 = async (nd, srv, factory, port, host) => {
      srv.http = factory(httpHandler92(nd, srv));
      srv.http.on("upgrade", (rq, sock) => { try { wsAttach92(nd, srv, rq, sock); } catch (_) { try { sock.destroy(); } catch (__) {} } });
      await new Promise((res, rej) => { srv.http.once("error", (e) => { srv.http = null; rej(new PlexityError("peladen gagal berjalan: " + e.message)); }); srv.http.listen(port, host, res); });
      srv.port = srv.http.address().port; return srv.port;
    };
    const wsKlien92 = (nd, urlStr, percaya, cb) => {
      let u; try { u = new URL(urlStr); } catch (_) { cb.tutup("alamat tidak valid"); return; }
      const lib = u.protocol === "wss:" ? nd.https : nd.http, key = nd.crypto.randomBytes(16).toString("base64");
      const rq = lib.request({ host: u.hostname, port: u.port || (u.protocol === "wss:" ? 443 : 80), path: u.pathname + u.search, headers: { Connection: "Upgrade", Upgrade: "websocket", "Sec-WebSocket-Key": key, "Sec-WebSocket-Version": "13", Host: u.host }, rejectUnauthorized: !percaya });
      let selesai = false; const akhir = (m) => { if (!selesai) { selesai = true; cb.tutup(m); } };
      rq.on("response", (res) => { akhir("relay menolak (status " + res.statusCode + ")"); res.resume(); });
      rq.on("error", (e) => akhir(e.message));
      rq.on("upgrade", (res, sock, head) => {
        const acc = nd.crypto.createHash("sha1").update(key + GUID92).digest("base64");
        if (res.headers["sec-websocket-accept"] !== acc) { sock.destroy(); akhir("jabat tangan WebSocket tidak valid"); return; }
        const kirimTeks = (t) => { const p = Buffer.from(t, "utf8"), mk = nd.crypto.randomBytes(4); let h; if (p.length < 126) h = Buffer.from([0x81, 0x80 | p.length]); else if (p.length < 65536) { h = Buffer.alloc(4); h[0] = 0x81; h[1] = 0x80 | 126; h.writeUInt16BE(p.length, 2); } else { h = Buffer.alloc(10); h[0] = 0x81; h[1] = 0x80 | 127; h.writeBigUInt64BE(BigInt(p.length), 2); } const m = Buffer.from(p); for (let i = 0; i < m.length; i++) m[i] ^= mk[i % 4]; try { sock.write(Buffer.concat([h, mk, m])); } catch (_) {} };
        cb.buka(sock, kirimTeks);
        let buf = head && head.length ? Buffer.from(head) : Buffer.alloc(0), frag = [];
        const proses = () => {
          for (;;) {
            if (buf.length < 2) return; const fin = (buf[0] & 0x80) !== 0, op = buf[0] & 0x0f; let len = buf[1] & 0x7f, off = 2;
            if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); off = 4; } else if (len === 127) { if (buf.length < 10) return; len = Number(buf.readBigUInt64BE(2)); off = 10; }
            if (len > 16777216) { sock.destroy(); return; } if (buf.length < off + len) return;
            const data = Buffer.from(buf.subarray(off, off + len)); buf = buf.subarray(off + len);
            if (op === 8) { sock.end(); return; }
            if (op === 9) { const mk = nd.crypto.randomBytes(4), m = Buffer.from(data); for (let i = 0; i < m.length; i++) m[i] ^= mk[i % 4]; try { sock.write(Buffer.concat([Buffer.from([0x8a, 0x80 | m.length]), mk, m])); } catch (_) {} continue; }
            if (op === 10) continue;
            frag.push(data); if (fin) { const msg = Buffer.concat(frag).toString("utf8"); frag = []; cb.pesan(msg, kirimTeks); }
          }
        };
        sock.on("data", (d) => { buf = Buffer.concat([buf, d]); proses(); }); proses();
        sock.on("close", () => akhir("koneksi tertutup")); sock.on("error", (e) => akhir(e.message));
      });
      rq.end();
    };
    const buatSertifikat92 = (nd, names) => {
      const cr = nd.crypto, B = (x) => Buffer.from(x);
      const der = (tag, ...p) => { const body = Buffer.concat(p), n = body.length, l = n < 128 ? B([n]) : n < 256 ? B([0x81, n]) : B([0x82, n >> 8, n & 255]); return Buffer.concat([B([tag]), l, body]); };
      const seq = (...p) => der(0x30, ...p), set = (...p) => der(0x31, ...p);
      const oid = (s) => { const n = s.split(".").map(Number), b = [n[0] * 40 + n[1]]; for (const x of n.slice(2)) { const t = [x & 127]; let v = x >> 7; while (v > 0) { t.unshift((v & 127) | 128); v >>= 7; } b.push(...t); } return der(0x06, B(b)); };
      const utf8 = (s) => der(0x0c, B(s)), bool = (v) => der(0x01, B([v ? 0xff : 0]));
      const int = (buf) => der(0x02, buf[0] & 0x80 ? Buffer.concat([B([0]), buf]) : buf);
      const utc = (d) => { const p = (n) => String(n).padStart(2, "0"); return der(0x17, B(p(d.getUTCFullYear() % 100) + p(d.getUTCMonth() + 1) + p(d.getUTCDate()) + p(d.getUTCHours()) + p(d.getUTCMinutes()) + p(d.getUTCSeconds()) + "Z")); };
      const kp = cr.generateKeyPairSync("ec", { namedCurve: "prime256v1" });
      const algo = seq(oid("1.2.840.10045.4.3.2")), nm = seq(set(seq(oid("2.5.4.3"), utf8(names[0] + " (PleXity)"))));
      const now = Date.now(), nb = new Date(now - 86400000), na = new Date(now + 365 * 86400000);
      const ext = (id, crit, val) => seq(oid(id), ...(crit ? [bool(true)] : []), der(0x04, val));
      const san = names.map((n) => der(0x82, B(n))).concat([der(0x87, B([127, 0, 0, 1]))]);
      const exts = seq(ext("2.5.29.19", true, seq(bool(false))), ext("2.5.29.15", true, der(0x03, B([0x07, 0x80]))), ext("2.5.29.37", false, seq(oid("1.3.6.1.5.5.7.3.1"))), ext("2.5.29.17", false, seq(...san)));
      const serial = cr.randomBytes(16); serial[0] &= 0x7f; if (serial[0] === 0) serial[0] = 1;
      const tbs = seq(B([0xa0, 0x03, 0x02, 0x01, 0x02]), int(serial), algo, nm, seq(utc(nb), utc(na)), nm, kp.publicKey.export({ type: "spki", format: "der" }), der(0xa3, exts));
      const sig = cr.sign("sha256", tbs, kp.privateKey);
      const certDer = seq(tbs, algo, der(0x03, Buffer.concat([B([0]), sig])));
      const pem = "-----BEGIN CERTIFICATE-----\n" + certDer.toString("base64").replace(/(.{64})/g, "$1\n").replace(/\n$/, "") + "\n-----END CERTIFICATE-----\n";
      return { cert: pem, key: kp.privateKey.export({ type: "pkcs8", format: "pem" }), sampai: na.getTime() };
    };
    mod("peladen", {
      dari_proyek: (a) => {
        needN("dari_proyek", a, 2); const [srv] = SRV("dari_proyek", a[0]); const pr = a[1];
        if (!(pr instanceof Map)) throw new PlexityError("'dari_proyek' membutuhkan kamus berkas dari situs.proyek.");
        const MIME = { html: "text/html; charset=utf-8", css: "text/css; charset=utf-8", js: "text/javascript; charset=utf-8", json: "application/json; charset=utf-8", txt: "text/plain; charset=utf-8", xml: "application/xml; charset=utf-8", svg: "image/svg+xml", webmanifest: "application/manifest+json" };
        let n = 0;
        for (const [j0, isi] of pr.entries()) {
          const j = pathOk102("dari_proyek", String(j0)), ext = j.split(".").pop(), mime = MIME[ext] || "text/plain; charset=utf-8", body = toText(isi);
          const h = () => new Balasan92(body, 200, mime);
          addRoute("dari_proyek", a[0], "GET", "/" + j, h); n++;
          if (j === "index.html") addRoute("dari_proyek", a[0], "GET", "/", h);
          else if (ext === "html" && j !== "404.html") addRoute("dari_proyek", a[0], "GET", "/" + j.replace(/\.html$/, ""), h);
        }
        if (pr.has("404.html")) { const b4 = toText(pr.get("404.html")); srv.tidakAda = () => new Balasan92(b4, 404, MIME.html); }
        return n;
      },

      buat: (a) => { needN("buat", a, 0); return new Peladen92(); },
      kelompok: (a) => { needN("kelompok", a, 2); const [srv, aw] = SRV("kelompok", a[0]); const p = S2("kelompok", a[1]); if (p[0] !== "/") throw new PlexityError("Awalan kelompok harus diawali '/'."); return new Kelompok92(srv, aw + p.replace(/\/+$/, "")); },
      rute: (a) => { needN("rute", a, 4); return addRoute("rute", a[0], a[1], S2("rute", a[2]), a[3]); },
      ambil: (a) => { needN("ambil", a, 3); return addRoute("ambil", a[0], "GET", S2("ambil", a[1]), a[2]); },
      kirim: (a) => { needN("kirim", a, 3); return addRoute("kirim", a[0], "POST", S2("kirim", a[1]), a[2]); },
      ubah: (a) => { needN("ubah", a, 3); return addRoute("ubah", a[0], "PUT", S2("ubah", a[1]), a[2]); },
      tambal: (a) => { needN("tambal", a, 3); return addRoute("tambal", a[0], "PATCH", S2("tambal", a[1]), a[2]); },
      hapus: (a) => { needN("hapus", a, 3); return addRoute("hapus", a[0], "DELETE", S2("hapus", a[1]), a[2]); },
      sebelum: (a) => { needN("sebelum", a, 2); const [srv] = SRV("sebelum", a[0]); srv.sebelum.push(a[1]); return null; },
      tidak_ada: (a) => { needN("tidak_ada", a, 2); const [srv] = SRV("tidak_ada", a[0]); srv.tidakAda = a[1]; return null; },
      galat: (a) => { needN("galat", a, 2); const [srv] = SRV("galat", a[0]); srv.galat = a[1]; return null; },
      cors: (a) => { needN("cors", a, 1); const [srv] = SRV("cors", a[0]); srv.cors = true; return null; },
      statis: (a) => { needN("statis", a, 3); const [srv] = SRV("statis", a[0]); const nd = I.host && I.host.node; if (!nd) throw new PlexityError("'peladen.statis' hanya bisa lewat pelari Node (node plexity-node/plexity.js berkas.pxy)."); const aw = S2("statis", a[1]).replace(/\/+$/, "") || "/"; srv.statis.push({ awalan: aw === "/" ? "" : aw, folder: nd.path.resolve(I.baseDir || process.cwd(), S2("statis", a[2])) }); return null; },
      sumber_daya: (a) => {
        needN("sumber_daya", a, 3); const aw = S2("sumber_daya", a[1]), k = a[2]; if (!(k instanceof Map)) throw new PlexityError("'sumber_daya' membutuhkan kamus fungsi: {daftar: f, satu: f, buat: f, ubah: f, hapus: f}.");
        for (const key of k.keys()) if (!["daftar", "satu", "buat", "ubah", "hapus"].includes(key)) throw bad91("Aksi", key, ["daftar", "satu", "buat", "ubah", "hapus"], "sumber_daya");
        if (k.has("daftar")) addRoute("sumber_daya", a[0], "GET", aw, k.get("daftar"));
        if (k.has("buat")) addRoute("sumber_daya", a[0], "POST", aw, k.get("buat"), 201);
        if (k.has("satu")) addRoute("sumber_daya", a[0], "GET", aw + "/:id", k.get("satu"));
        if (k.has("ubah")) { addRoute("sumber_daya", a[0], "PUT", aw + "/:id", k.get("ubah")); addRoute("sumber_daya", a[0], "PATCH", aw + "/:id", k.get("ubah")); }
        if (k.has("hapus")) addRoute("sumber_daya", a[0], "DELETE", aw + "/:id", k.get("hapus"));
        return null;
      },
      balas: (a) => { needN("balas", a, 1, 3); return new Balasan92(a[0], a.length > 1 ? I.intArg("balas", a[1]) : 200, a.length > 2 ? I.strArg("balas", a[2]) : null); },
      json: (a) => mkBal("json", a, "application/json; charset=utf-8", 200),
      html: (a) => { const b = mkBal("html", a, "text/html; charset=utf-8", 200); if (typeof b.isi !== "string") b.isi = toText(b.isi); return b; },
      teks: (a) => { const b = mkBal("teks", a, "text/plain; charset=utf-8", 200); b.isi = toText(b.isi); return b; },
      kosong: (a) => { needN("kosong", a, 0, 1); return new Balasan92(null, a.length ? I.intArg("kosong", a[0]) : 204, null); },
      alihkan: (a) => { needN("alihkan", a, 1, 2); const b = new Balasan92("", a.length > 1 ? I.intArg("alihkan", a[1]) : 302, null); b.header.set("location", url88("alihkan", a[0])); return b; },
      header: (a) => { needN("header", a, 3); if (!(a[0] instanceof Balasan92)) throw new PlexityError("'header' membutuhkan balasan dari peladen.balas, json, html, atau teks."); a[0].header.set(S2("header", a[1]).toLowerCase(), toText(a[2])); return a[0]; },
      daftar_rute: (a) => { needN("daftar_rute", a, 1); const [srv] = SRV("daftar_rute", a[0]); return srv.rutes.map((r) => (r.metode[0] === "*" ? "*" : r.metode.join("|")) + " " + r.pola).concat(srv.wss.map((w) => "SOKET " + w.pola)); },
      soket: (a) => {
        needN("soket", a, 3); const [srv, aw] = SRV("soket", a[0]); const k = a[2]; if (!(k instanceof Map)) throw new PlexityError("'peladen.soket' membutuhkan kamus {terhubung: f, pesan: f, tutup: f}.");
        for (const key of k.keys()) if (!["terhubung", "pesan", "tutup"].includes(key)) throw bad91("Peristiwa", key, ["terhubung", "pesan", "tutup"], "soket");
        const p = aw + S2("soket", a[1]), c = compile92("soket", p); srv.wss.push({ pola: p, re: c.re, h: k }); return null;
      },
      uji: async (a) => {
        needN("uji", a, 3, 5); const [srv] = SRV("uji", a[0]); const m = S2("uji", a[1]).toUpperCase(); let body = "", hd = {};
        if (a.length > 3 && a[3] !== null) body = typeof a[3] === "string" ? a[3] : JSON.stringify(toJs(a[3]));
        if (a.length > 3 && a[3] !== null && typeof a[3] !== "string") hd["content-type"] = "application/json";
        if (a.length > 4 && a[4] instanceof Map) for (const [k, v] of a[4]) hd[String(k).toLowerCase()] = toText(v);
        const res = await dispatch92(srv, { metode: m, url: S2("uji", a[2]), header: hd, badan: body, ip: "uji" });
        let parsed = null; if (res.body && /json/.test(res.headers["content-type"] || "")) { try { parsed = fromJs(JSON.parse(res.body)); } catch (_) {} }
        return new Map([["status", res.status], ["jenis", res.headers["content-type"] || null], ["header", new Map(Object.entries(res.headers))], ["isi", res.body], ["json", parsed]]);
      },
      jalankan: async (a) => {
        needN("jalankan", a, 1, 3); const [srv] = SRV("jalankan", a[0]); const nd = I.host && I.host.node;
        if (!nd) throw new PlexityError("'peladen.jalankan' hanya bisa lewat pelari Node: node plexity-node/plexity.js berkas.pxy. Di compiler, uji rute dengan peladen.uji.");
        if (srv.http) throw new PlexityError("peladen ini sudah berjalan.");
        const port = a.length > 1 ? I.intArg("jalankan", a[1]) : 8080, host = a.length > 2 ? I.strArg("jalankan", a[2]) : "0.0.0.0";
        if (port < 0 || port > 65535) throw new PlexityError("port harus antara 0 dan 65535.");
        const pr = await listen92(nd, srv, (h) => nd.http.createServer(h), port, host);
        srv.url = "http://localhost:" + pr + "/"; if (I.io.print) I.io.print("Peladen berjalan di " + srv.url); return pr;
      },
      jalankan_aman: async (a) => {
        needN("jalankan_aman", a, 1, 3); const [srv] = SRV("jalankan_aman", a[0]); const nd = I.host && I.host.node;
        if (!nd || !nd.https) throw new PlexityError("'peladen.jalankan_aman' hanya bisa lewat pelari Node: node plexity-node/plexity.js berkas.pxy.");
        if (srv.http) throw new PlexityError("peladen ini sudah berjalan.");
        const port = a.length > 1 ? I.intArg("jalankan_aman", a[1]) : 8443; if (port < 0 || port > 65535) throw new PlexityError("port harus antara 0 dan 65535.");
        const op = a.length > 2 ? a[2] : new Map(); if (!(op instanceof Map)) throw new PlexityError("Opsi 'jalankan_aman' berupa kamus {sertifikat: \"c.pem\", kunci: \"k.pem\", domain: \"contoh.dev\", acak: benar}.");
        for (const k of op.keys()) if (!["sertifikat", "kunci", "domain", "acak", "alamat"].includes(k)) throw bad91("Opsi", k, ["sertifikat", "kunci", "domain", "acak", "alamat"], "jalankan_aman");
        const dom = op.has("domain") ? S2("jalankan_aman", op.get("domain")).toLowerCase() : "localhost";
        if (!/^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/.test(dom)) throw new PlexityError("domain '" + dom + "' tidak valid.");
        const acak = op.has("acak") && bool91(op.get("acak")) === true;
        const hostName = acak ? labelAcak92(nd, 19) + "." + dom : dom;
        let cert, key, info = "";
        if (op.has("sertifikat") || op.has("kunci")) {
          if (!(op.has("sertifikat") && op.has("kunci"))) throw new PlexityError("'sertifikat' dan 'kunci' harus ditulis berpasangan.");
          const base = I.baseDir || process.cwd();
          try { cert = nd.fs.readFileSync(nd.path.resolve(base, S2("jalankan_aman", op.get("sertifikat")))); key = nd.fs.readFileSync(nd.path.resolve(base, S2("jalankan_aman", op.get("kunci")))); } catch (e) { throw new PlexityError("gagal membaca berkas sertifikat atau kunci: " + e.message); }
        } else {
          const names = Array.from(new Set([hostName, dom, "localhost"])).concat(dom.includes(".") && dom !== "localhost" && !acak ? ["*." + dom] : []);
          const dir = nd.path.resolve(I.baseDir || process.cwd(), ".plexity-sertifikat"); let reuse = false;
          const fc = nd.path.join(dir, acak ? "acak-sertifikat.pem" : "sertifikat.pem"), fk = nd.path.join(dir, acak ? "acak-kunci.pem" : "kunci.pem"), fn = nd.path.join(dir, acak ? "acak-nama.json" : "nama.json");
          if (!acak) { try { const m = JSON.parse(nd.fs.readFileSync(fn, "utf8")); if (JSON.stringify(m.names) === JSON.stringify(names) && m.sampai > Date.now() + 30 * 86400000) { cert = nd.fs.readFileSync(fc); key = nd.fs.readFileSync(fk); reuse = true; } } catch (_) {} }
          if (!reuse) { const g = buatSertifikat92(nd, names); cert = g.cert; key = g.key; try { nd.fs.mkdirSync(dir, { recursive: true }); nd.fs.writeFileSync(fc, cert); nd.fs.writeFileSync(fk, key, { mode: 0o600 }); nd.fs.writeFileSync(fn, JSON.stringify({ names, sampai: g.sampai })); } catch (_) {} }
          info = "Sertifikat buatan sendiri (" + nd.path.relative(process.cwd(), fc) + "). Peramban akan memberi peringatan sampai sertifikat itu kamu percayai.";
        }
        const pr = await listen92(nd, srv, (h) => nd.https.createServer({ key, cert }, h), port, "0.0.0.0");
        srv.url = "https://" + hostName + (pr === 443 ? "" : ":" + pr) + "/"; srv.host = hostName;
        if (I.io.print) { I.io.print("Peladen aman berjalan di " + srv.url); if (info) I.io.print(info); }
        return srv.url;
      },
      alamat: (a) => { needN("alamat", a, 1); const [srv] = SRV("alamat", a[0]); return srv.url || null; },
      domain_acak: (a) => { needN("domain_acak", a, 0, 2); const dom = a.length > 0 ? S2("domain_acak", a[0]).toLowerCase() : "localhost", n = a.length > 1 ? I.intArg("domain_acak", a[1]) : 19; if (!/^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/.test(dom)) throw new PlexityError("domain '" + dom + "' tidak valid."); if (n < 6 || n > 40) throw new PlexityError("panjang label acak antara 6 dan 40."); return labelAcak92(I.host && I.host.node, n) + "." + dom; },
      terowongan: async (a) => {
        needN("terowongan", a, 2, 3); const [srv] = SRV("terowongan", a[0]); const nd = I.host && I.host.node;
        if (!nd || !nd.https) throw new PlexityError("'peladen.terowongan' hanya bisa lewat pelari Node.");
        const alamat = S2("terowongan", a[1]); if (!/^wss?:\/\//i.test(alamat)) throw new PlexityError("alamat relay harus diawali ws:// atau wss://, misalnya \"wss://relay.contoh.dev\".");
        const op = a.length > 2 ? a[2] : new Map(); if (!(op instanceof Map)) throw new PlexityError("Opsi 'terowongan' berupa kamus {nama: \"abc\", percaya_sendiri: benar}.");
        for (const k of op.keys()) if (!["nama", "percaya_sendiri"].includes(k)) throw bad91("Opsi", k, ["nama", "percaya_sendiri"], "terowongan");
        if (srv.terowongan) throw new PlexityError("terowongan untuk peladen ini sudah dibuat.");
        return await new Promise((res, rej) => {
          let sudah = false, label = op.has("nama") ? S2("terowongan", op.get("nama")) : "", henti = false;
          const percaya = op.has("percaya_sendiri") && bool91(op.get("percaya_sendiri")) === true;
          srv.terowongan = { tutup: () => { henti = true; try { srv.terowongan.sock && srv.terowongan.sock.destroy(); } catch (_) {} } };
          const sambung = () => {
            const u = alamat.replace(/\/+$/, "") + "/__terowongan" + (label ? "?nama=" + encodeURIComponent(label) : "");
            wsKlien92(nd, u, percaya, {
              buka: (sock, kirim) => { srv.terowongan.sock = sock; srv.terowongan.kirim = kirim; },
              pesan: async (teks, kirim) => {
                let m; try { m = JSON.parse(teks); } catch (_) { return; }
                if (m.jenis === "siap") { label = m.label; srv.url = m.alamat + "/"; if (!sudah) { sudah = true; if (I.io.print) I.io.print("Terowongan aktif di " + srv.url); res(srv.url); } return; }
                if (m.jenis === "minta") {
                  const hd = m.header || {}; let out;
                  try { out = await enqueue92(() => dispatch92(srv, { metode: m.metode, url: m.url, header: hd, badan: Buffer.from(m.badan || "", "base64").toString("utf8"), ip: m.ip || "" })); } catch (e) { out = jsonRes(500, { galat: "galat internal" }); }
                  let body = Buffer.from(out.body || "", "utf8"); if (out.file) { try { body = nd.fs.readFileSync(out.file); } catch (_) { out = jsonRes(404, { galat: "berkas tidak ada" }); body = Buffer.from(out.body); } }
                  kirim(JSON.stringify({ jenis: "balas", id: m.id, status: out.status, header: out.headers, badan: body.toString("base64") }));
                }
              },
              tutup: (alasan) => { if (henti) return; if (!sudah) { sudah = true; rej(new PlexityError("terowongan gagal tersambung: " + alasan)); return; } if (I.io.print) I.io.print("Terowongan terputus (" + alasan + "), mencoba lagi..."); setTimeout(() => { if (!henti) sambung(); }, 2000); },
            });
          };
          sambung();
        });
      },
      tutup: (a) => { needN("tutup", a, 1); const [srv] = SRV("tutup", a[0]); for (const k of Array.from(srv.klien)) { try { k.close(1001); } catch (_) {} } if (srv.http) { srv.http.close(); srv.http = null; } return null; },
    });
    const WSC = () => (I.host && I.host.WebSocket) || globalThis.WebSocket;
    mod("soket", {
      hubung: (a) => {
        needN("hubung", a, 1, 2); const W = WSC(); if (!W) throw new PlexityError("WebSocket tidak tersedia di lingkungan ini (di Node dibutuhkan versi 22 ke atas, atau pakai halaman web).");
        const url = S2("hubung", a[0]); if (!/^wss?:\/\//i.test(url)) throw new PlexityError("alamat soket harus diawali ws:// atau wss://");
        const k = a.length > 1 ? a[1] : new Map(); if (!(k instanceof Map)) throw new PlexityError("'hubung' membutuhkan kamus {buka: f, pesan: f, tutup: f, galat: f}.");
        for (const key of k.keys()) if (!["buka", "pesan", "tutup", "galat"].includes(key)) throw bad91("Peristiwa", key, ["buka", "pesan", "tutup", "galat"], "hubung");
        const ws = new W(url), h = new Web92(ws);
        ws.onopen = () => { if (k.has("buka")) handler92(k.get("buka"), []); };
        ws.onmessage = (e) => { if (k.has("pesan")) handler92(k.get("pesan"), [typeof e.data === "string" ? e.data : String(e.data)]); };
        ws.onclose = () => { if (k.has("tutup")) handler92(k.get("tutup"), []); };
        ws.onerror = () => { if (k.has("galat")) handler92(k.get("galat"), []); };
        return h;
      },
      kirim: (a) => { needN("kirim", a, 2); const h = a[0], t = toText(a[1]); if (h instanceof Web92) { if (h.ws.readyState !== 1) throw new PlexityError("koneksi belum terbuka. Kirim setelah peristiwa 'buka'."); h.ws.send(t); return null; } if (h instanceof Klien92) { sendTo92(h, t); return null; } throw new PlexityError("'kirim' membutuhkan koneksi dari soket.hubung atau klien dari peladen.soket."); },
      tutup: (a) => { needN("tutup", a, 1); const h = a[0]; if (h instanceof Web92) { h.ws.close(); return null; } if (h instanceof Klien92) { h.close(1000); return null; } throw new PlexityError("'tutup' membutuhkan koneksi atau klien soket."); },
      siarkan: (a) => { needN("siarkan", a, 2, 3); const [srv] = SRV("siarkan", a[0]); const t = toText(a[1]); let n = 0; for (const k of srv.klien) { if (a.length > 2 && a[2] === k) continue; if (k.buka) { try { sendTo92(k, t); n++; } catch (_) {} } } return n; },
      jumlah: (a) => { needN("jumlah", a, 1); const [srv] = SRV("jumlah", a[0]); return srv.klien.size; },
      id: (a) => { needN("id", a, 1); if (!(a[0] instanceof Klien92)) throw new PlexityError("'id' membutuhkan klien dari peladen.soket."); return a[0].id; },
      simpan: (a) => { needN("simpan", a, 3); if (!(a[0] instanceof Klien92)) throw new PlexityError("'simpan' membutuhkan klien dari peladen.soket."); a[0].data.set(S2("simpan", a[1]), a[2]); return null; },
      ambil: (a) => { needN("ambil", a, 2, 3); if (!(a[0] instanceof Klien92)) throw new PlexityError("'ambil' membutuhkan klien dari peladen.soket."); const k = S2("ambil", a[1]); return a[0].data.has(k) ? a[0].data.get(k) : (a.length > 2 ? a[2] : null); },
    });
    mod("naskah", {
      kalimat: (a) => { needN("kalimat", a, 1); return S2("kalimat", a[0]).split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean); },
      frekuensi_kata: (a) => { needN("frekuensi_kata", a, 1, 2); const n = a.length === 2 ? posInt("frekuensi_kata", a[1], 1, 1000) : 10; return topWords(wordsOf(S2("frekuensi_kata", a[0])), n); },
      kata_kunci: (a) => { needN("kata_kunci", a, 1, 2); const n = a.length === 2 ? posInt("kata_kunci", a[1], 1, 1000) : 5; return topWords(wordsOf(S2("kata_kunci", a[0])).filter((w) => w.length > 2 && !STOP.has(w)), n).map((p) => p[0]); },
      kata_unik: (a) => { needN("kata_unik", a, 1); return Array.from(new Set(wordsOf(S2("kata_unik", a[0])))).sort(); },
      baca_waktu: (a) => { needN("baca_waktu", a, 1, 2); const w = a.length === 2 ? posInt("baca_waktu", a[1], 1, 2000) : 200; const n = wordsOf(S2("baca_waktu", a[0])).length; return n === 0 ? 0 : Math.max(1, Math.ceil(n / w)); },
      kesamaan: (a) => { needN("kesamaan", a, 2); const x = new Set(wordsOf(S2("kesamaan", a[0]))), y = new Set(wordsOf(S2("kesamaan", a[1]))); if (!x.size && !y.size) return 1; let k = 0; for (const w of x) if (y.has(w)) k++; return k / (x.size + y.size - k); },
      ngram: (a) => { needN("ngram", a, 2, 3); const n = posInt("ngram", a[1], 1, 20); const jenis = a.length === 3 ? S2("ngram", a[2]) : "kata"; if (jenis !== "kata" && jenis !== "huruf") throw new PlexityError("'ngram' hanya mengenal jenis \"kata\" atau \"huruf\"."); const u = jenis === "kata" ? wordsOf(S2("ngram", a[0])) : Array.from(S2("ngram", a[0])); const o = []; for (let i = 0; i + n <= u.length; i++) o.push(u.slice(i, i + n).join(jenis === "kata" ? " " : "")); return o; },
      rata_panjang_kata: (a) => { needN("rata_panjang_kata", a, 1); const w = wordsOf(S2("rata_panjang_kata", a[0])); return w.length ? w.reduce((s, x) => s + Array.from(x).length, 0) / w.length : 0; },
      rapikan_spasi: (a) => { needN("rapikan_spasi", a, 1); return S2("rapikan_spasi", a[0]).replace(/[ \t]+/g, " ").replace(/ *\n */g, "\n").trim(); },
      kapital_kalimat: (a) => { needN("kapital_kalimat", a, 1); return S2("kapital_kalimat", a[0]).replace(/(^|[.!?]\s+)(\p{Ll})/gu, (m, p, c) => p + c.toUpperCase()); },
    });
    const RANKS = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"], SUITS = ["\u2660", "\u2665", "\u2666", "\u2663"];
    const gridArg = (nm, p) => { if (!Array.isArray(p) || !p.length || !p.every((r) => Array.isArray(r) && r.length === p[0].length)) throw new PlexityError("'" + nm + "' membutuhkan papan berupa daftar baris berukuran sama."); return p; };
    mod("permainan", {
      dek: (a) => { needN("dek", a, 0); const d = []; for (const s of SUITS) for (const r of RANKS) d.push(r + s); return d; },
      bagikan: (a) => { needN("bagikan", a, 2); const d = L2("bagikan", a[0]), n = Z2("bagikan", a[1]); if (n < 0 || n > d.length) throw new PlexityError("'bagikan' membutuhkan 0 sampai " + d.length + " kartu."); return M2({ tangan: d.slice(0, n), sisa: d.slice(n) }); },
      nilai_blackjack: (a) => { needN("nilai_blackjack", a, 1); const h = L2("nilai_blackjack", a[0]); let tot = 0, ace = 0; for (const k of h) { const r = S2("nilai_blackjack", k).slice(0, -1); if (!RANKS.includes(r)) throw new PlexityError("'nilai_blackjack' tidak mengenal kartu '" + k + "'."); if (r === "A") { ace++; tot += 11; } else if (["J", "Q", "K"].includes(r)) tot += 10; else tot += Number(r); } while (tot > 21 && ace > 0) { tot -= 10; ace--; } return tot; },
      dadu_notasi: (a) => { needN("dadu_notasi", a, 1); const m = /^\s*(\d*)d(\d+)\s*([+-]\s*\d+)?\s*$/i.exec(S2("dadu_notasi", a[0])); if (!m) throw new PlexityError("'dadu_notasi' membutuhkan format seperti 2d6+3."); const n = m[1] ? Number(m[1]) : 1, s = Number(m[2]), b = m[3] ? Number(m[3].replace(/\s/g, "")) : 0; if (n < 1 || n > 1000 || s < 2 || s > 1000) throw new PlexityError("'dadu_notasi' membutuhkan 1 sampai 1000 dadu dengan 2 sampai 1000 sisi."); const l = Array.from({ length: n }, () => 1 + Math.floor(Math.random() * s)); return M2({ lemparan: l, total: l.reduce((x, y) => x + y, 0) + b }); },
      papan: (a) => { needN("papan", a, 2, 3); const r = posInt("papan", a[0], 1, 200), c = posInt("papan", a[1], 1, 200); return Array.from({ length: r }, () => new Array(c).fill(a.length === 3 ? a[2] : null)); },
      papan_tampil: (a) => { needN("papan_tampil", a, 1, 2); const p = gridArg("papan_tampil", a[0]); const sep = a.length === 2 ? S2("papan_tampil", a[1]) : " "; return p.map((r) => r.map((x) => (x === null || x === undefined ? "." : toText(x))).join(sep)).join("\n"); },
      tetangga: (a) => { needN("tetangga", a, 3, 4); const p = gridArg("tetangga", a[0]), r = Z2("tetangga", a[1]), c = Z2("tetangga", a[2]); const dg = a.length === 4 ? truthy(a[3]) : true; if (r < 0 || r >= p.length || c < 0 || c >= p[0].length) throw new PlexityError("'tetangga' membutuhkan posisi di dalam papan."); const o = []; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { if (!i && !j) continue; if (!dg && i && j) continue; const y = r + i, x = c + j; if (y >= 0 && y < p.length && x >= 0 && x < p[0].length) o.push([y, x]); } return o; },
      menang_silang_nol: (a) => { needN("menang_silang_nol", a, 1); const p = gridArg("menang_silang_nol", a[0]); if (p.length !== 3 || p[0].length !== 3) throw new PlexityError("'menang_silang_nol' membutuhkan papan 3 x 3."); const L = [[[0, 0], [0, 1], [0, 2]], [[1, 0], [1, 1], [1, 2]], [[2, 0], [2, 1], [2, 2]], [[0, 0], [1, 0], [2, 0]], [[0, 1], [1, 1], [2, 1]], [[0, 2], [1, 2], [2, 2]], [[0, 0], [1, 1], [2, 2]], [[0, 2], [1, 1], [2, 0]]]; for (const l of L) { const v = l.map(([y, x]) => p[y][x]); if (v[0] !== null && v[0] !== undefined && v[0] === v[1] && v[1] === v[2]) return v[0]; } return p.every((r) => r.every((x) => x !== null && x !== undefined)) ? "seri" : null; },
    });
    const hm = (nm, s) => { const m = /^\s*(\d{1,2}):(\d{2})\s*$/.exec(S2(nm, s)); if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) throw new PlexityError("'" + nm + "' membutuhkan jam berformat HH:MM (00:00 sampai 23:59)."); return Number(m[1]) * 60 + Number(m[2]); };
    const hmOut = (mn) => { mn = ((mn % 1440) + 1440) % 1440; return String(Math.floor(mn / 60)).padStart(2, "0") + ":" + String(mn % 60).padStart(2, "0"); };
    const ZONA = { UTC: 0, WIB: 7, WITA: 8, WIT: 9 };
    mod("jam", {
      ke_menit: (a) => { needN("ke_menit", a, 1); return hm("ke_menit", a[0]); },
      dari_menit: (a) => { needN("dari_menit", a, 1); return hmOut(Z2("dari_menit", a[0])); },
      tambah: (a) => { needN("tambah", a, 2); return hmOut(hm("tambah", a[0]) + Z2("tambah", a[1])); },
      selisih: (a) => { needN("selisih", a, 2); let d = hm("selisih", a[1]) - hm("selisih", a[0]); if (d < 0) d += 1440; return d; },
      antara: (a) => { needN("antara", a, 3); const t = hm("antara", a[0]), s = hm("antara", a[1]), e = hm("antara", a[2]); return s <= e ? t >= s && t <= e : t >= s || t <= e; },
      durasi_teks: (a) => { needN("durasi_teks", a, 1); let s = Z2("durasi_teks", a[0]); if (s < 0) throw new PlexityError("'durasi_teks' membutuhkan detik tidak negatif."); if (s === 0) return "0 detik"; const p = []; const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), d = s % 60; if (h) p.push(h + " jam"); if (m) p.push(m + " menit"); if (d) p.push(d + " detik"); return p.join(" "); },
      detik_ke_jam: (a) => { needN("detik_ke_jam", a, 1); const s = Z2("detik_ke_jam", a[0]); if (s < 0) throw new PlexityError("'detik_ke_jam' membutuhkan detik tidak negatif."); const f = (n) => String(n).padStart(2, "0"); return f(Math.floor(s / 3600)) + ":" + f(Math.floor(s % 3600 / 60)) + ":" + f(s % 60); },
      format_12: (a) => { needN("format_12", a, 1); const m = hm("format_12", a[0]), h = Math.floor(m / 60), mm = m % 60; return String(h % 12 || 12).padStart(2, "0") + ":" + String(mm).padStart(2, "0") + " " + (h < 12 ? "AM" : "PM"); },
      ubah_zona: (a) => { needN("ubah_zona", a, 3); const dari = S2("ubah_zona", a[1]).toUpperCase(), ke = S2("ubah_zona", a[2]).toUpperCase(); if (!(dari in ZONA) || !(ke in ZONA)) throw new PlexityError("'ubah_zona' mengenal zona: " + Object.keys(ZONA).join(", ") + "."); return hmOut(hm("ubah_zona", a[0]) + (ZONA[ke] - ZONA[dari]) * 60); },
    });
    const RB = Math.PI / 180, BUMI = 6371.0088;
    const KOTA = { "jakarta": [-6.2088, 106.8456], "bandung": [-6.9175, 107.6191], "surabaya": [-7.2575, 112.7521], "semarang": [-6.9667, 110.4167], "yogyakarta": [-7.7956, 110.3695], "surakarta": [-7.5666, 110.8167], "malang": [-7.9666, 112.6326], "medan": [3.5952, 98.6722], "banda aceh": [5.5483, 95.3238], "padang": [-0.9471, 100.4172], "pekanbaru": [0.5071, 101.4478], "batam": [1.0456, 104.0305], "palembang": [-2.9761, 104.7754], "pontianak": [-0.0263, 109.3425], "banjarmasin": [-3.3194, 114.5908], "balikpapan": [-1.2379, 116.8529], "samarinda": [-0.4948, 117.1436], "makassar": [-5.1477, 119.4327], "manado": [1.4748, 124.8421], "denpasar": [-8.6705, 115.2126], "mataram": [-8.5833, 116.1167], "kupang": [-10.1772, 123.607], "ambon": [-3.6954, 128.1814], "jayapura": [-2.5337, 140.7181] };
    const geo = (nm, a, i) => { const la = N2(nm, a[i]), lo = N2(nm, a[i + 1]); if (la < -90 || la > 90 || lo < -180 || lo > 180) throw new PlexityError("'" + nm + "' membutuhkan lintang -90 sampai 90 dan bujur -180 sampai 180."); return [la, lo]; };
    const hav = (p, q) => { const dl = (q[0] - p[0]) * RB, dn = (q[1] - p[1]) * RB; const h = Math.sin(dl / 2) ** 2 + Math.cos(p[0] * RB) * Math.cos(q[0] * RB) * Math.sin(dn / 2) ** 2; return 2 * BUMI * Math.asin(Math.min(1, Math.sqrt(h))); };
    const ARAH8 = ["Utara", "Timur Laut", "Timur", "Tenggara", "Selatan", "Barat Daya", "Barat", "Barat Laut"];
    mod("peta", {
      jarak: (a) => { needN("jarak", a, 4); return hav(geo("jarak", a, 0), geo("jarak", a, 2)); },
      arah: (a) => { needN("arah", a, 4); const p = geo("arah", a, 0), q = geo("arah", a, 2); const y = Math.sin((q[1] - p[1]) * RB) * Math.cos(q[0] * RB), x = Math.cos(p[0] * RB) * Math.sin(q[0] * RB) - Math.sin(p[0] * RB) * Math.cos(q[0] * RB) * Math.cos((q[1] - p[1]) * RB); return (Math.atan2(y, x) / RB + 360) % 360; },
      tujuan: (a) => { needN("tujuan", a, 4); const p = geo("tujuan", a, 0), d = N2("tujuan", a[2]) / BUMI, b = N2("tujuan", a[3]) * RB; const la = Math.asin(Math.sin(p[0] * RB) * Math.cos(d) + Math.cos(p[0] * RB) * Math.sin(d) * Math.cos(b)); const lo = p[1] * RB + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(p[0] * RB), Math.cos(d) - Math.sin(p[0] * RB) * Math.sin(la)); return [la / RB, ((lo / RB + 540) % 360) - 180]; },
      titik_tengah: (a) => { needN("titik_tengah", a, 4); const p = geo("titik_tengah", a, 0), q = geo("titik_tengah", a, 2); const bx = Math.cos(q[0] * RB) * Math.cos((q[1] - p[1]) * RB), by = Math.cos(q[0] * RB) * Math.sin((q[1] - p[1]) * RB); const la = Math.atan2(Math.sin(p[0] * RB) + Math.sin(q[0] * RB), Math.hypot(Math.cos(p[0] * RB) + bx, by)); const lo = p[1] * RB + Math.atan2(by, Math.cos(p[0] * RB) + bx); return [la / RB, ((lo / RB + 540) % 360) - 180]; },
      kota: (a) => { needN("kota", a, 1); const k = S2("kota", a[0]).trim().toLowerCase(); if (!has(KOTA, k)) throw new PlexityError("kota '" + a[0] + "' tidak dikenal. Pakai peta.daftar_kota()."); return KOTA[k].slice(); },
      daftar_kota: (a) => { needN("daftar_kota", a, 0); return Object.keys(KOTA).sort(); },
      kota_terdekat: (a) => { needN("kota_terdekat", a, 2); const p = geo("kota_terdekat", a, 0); let best = null, bd = Infinity; for (const k of Object.keys(KOTA)) { const d = hav(p, KOTA[k]); if (d < bd) { bd = d; best = k; } } return M2({ nama: best, jarak: bd }); },
      mata_angin: (a) => { needN("mata_angin", a, 1); const d = (((N2("mata_angin", a[0]) % 360) + 360) % 360); return ARAH8[Math.round(d / 45) % 8]; },
      derajat_dms: (a) => { needN("derajat_dms", a, 1); const v = N2("derajat_dms", a[0]), x = Math.abs(v); let d = Math.floor(x), m = Math.floor((x - d) * 60), s = Math.round(((x - d) * 60 - m) * 60); if (s === 60) { s = 0; m++; } if (m === 60) { m = 0; d++; } return (v < 0 ? "-" : "") + d + "\u00B0" + m + "'" + s + '"'; },
    });

    // ----- modul baru 6 Ty -----
    const evalRumus = (src, vars) => {
      if (src.length > 500) throw new PlexityError("'hitung' membatasi rumus sampai 500 karakter.");
      const toks = []; const re = /\s*(?:(\d+\.?\d*(?:[eE][+-]?\d+)?|\.\d+)|([\p{L}_][\p{L}\p{N}_]*)|(.))/guy; let m;
      while (re.lastIndex < src.length && (m = re.exec(src))) { if (m[1] !== undefined) toks.push({ t: "n", v: Number(m[1]) }); else if (m[2] !== undefined) toks.push({ t: "i", v: m[2] }); else toks.push({ t: "o", v: m[3] }); }
      let p = 0, depth = 0;
      const FN = { sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan, akar: Math.sqrt, sqrt: Math.sqrt, mutlak: Math.abs, abs: Math.abs, ln: Math.log, log: Math.log10, log2: Math.log2, exp: Math.exp, lantai: Math.floor, langit: Math.ceil, bulat: Math.round };
      const FN2 = { maks: Math.max, min: Math.min, pangkat: Math.pow, atan2: Math.atan2 };
      const CONST = { pi: Math.PI, e: Math.E };
      const peek = () => toks[p], op = (c) => toks[p] && toks[p].t === "o" && toks[p].v === c;
      const need = (c) => { if (!op(c)) throw new PlexityError("rumus tidak valid: diharapkan '" + c + "'."); p++; };
      const num = (v) => { if (typeof v !== "number" || Number.isNaN(v)) throw new PlexityError("rumus menghasilkan nilai yang bukan angka."); return v; };
      const prim = () => {
        const k = toks[p++]; if (!k) throw new PlexityError("rumus tidak valid: berakhir terlalu cepat.");
        if (k.t === "n") return k.v;
        if (k.t === "o" && k.v === "(") { if (++depth > 100) throw new PlexityError("rumus terlalu bersarang."); const v = add(); need(")"); depth--; return v; }
        if (k.t === "i") {
          if (op("(")) { p++; const args = []; if (!op(")")) { args.push(add()); while (op(",")) { p++; args.push(add()); } } need(")"); const nm = k.v.toLowerCase();
            if (has(FN, nm)) { if (args.length !== 1) throw new PlexityError("fungsi '" + k.v + "' membutuhkan 1 argumen."); return num(FN[nm](args[0])); }
            if (has(FN2, nm)) { if (nm === "maks" || nm === "min") { if (!args.length) throw new PlexityError("fungsi '" + k.v + "' membutuhkan argumen."); return FN2[nm](...args); } if (args.length !== 2) throw new PlexityError("fungsi '" + k.v + "' membutuhkan 2 argumen."); return num(FN2[nm](args[0], args[1])); }
            throw new PlexityError("fungsi '" + k.v + "' tidak dikenal dalam rumus."); }
          if (vars && vars.has(k.v)) { const v = vars.get(k.v); if (!isNum(v)) throw new PlexityError("variabel '" + k.v + "' harus berupa angka."); return v; }
          const lo = k.v.toLowerCase(); if (has(CONST, lo)) return CONST[lo];
          throw new PlexityError("variabel '" + k.v + "' tidak diberi nilai.");
        }
        throw new PlexityError("rumus tidak valid: karakter '" + k.v + "'.");
      };
      const unary = () => { if (op("-")) { p++; return -unary(); } if (op("+")) { p++; return unary(); } return pow(); };
      const pow = () => { const b = prim(); if (op("^")) { p++; return num(Math.pow(b, unary())); } return b; };
      const mul = () => { let v = unary(); while (op("*") || op("/") || op("%")) { const o = toks[p++].v; const r = unary(); if (o === "*") v *= r; else { if (r === 0) throw new PlexityError("pembagian dengan nol dalam rumus."); v = o === "/" ? v / r : v % r; } } return v; };
      const add = () => { let v = mul(); while (op("+") || op("-")) { const o = toks[p++].v; const r = mul(); v = o === "+" ? v + r : v - r; } return v; };
      if (!toks.length) throw new PlexityError("rumus kosong.");
      const out = add(); if (p < toks.length) throw new PlexityError("rumus tidak valid: sisa '" + toks[p].v + "'."); return num(out);
    };
    mod("rumus", {
      hitung: (a) => { needN("hitung", a, 1, 2); const v = a.length === 2 ? a[1] : null; if (v !== null && !(v instanceof Map)) throw new PlexityError("'hitung' membutuhkan kamus untuk variabel, misalnya {x: 2}."); return evalRumus(S2("hitung", a[0]), v); },
      valid: (a) => { needN("valid", a, 1, 2); const v = a.length === 2 && a[1] instanceof Map ? a[1] : new Map(); try { evalRumus(S2("valid", a[0]), new Proxy(v, { get(t, k) { if (k === "has") return () => true; if (k === "get") return () => 2.5; return Reflect.get(t, k); } })); return true; } catch (e) { if (e instanceof PlexityError) return false; throw e; } },
      tabel: async (a) => { needN("tabel", a, 4); const s = S2("tabel", a[0]), nm = S2("tabel", a[1]), lo = N2("tabel", a[2]), hi = N2("tabel", a[3]); const n = 11; const o = []; for (let i = 0; i < n; i++) { const x = lo + (hi - lo) * i / (n - 1); o.push([x, evalRumus(s, new Map([[nm, x]]))]); } return o; },
    });
    const vecArg = (nm, v, n) => { L2(nm, v); if (!v.length || !v.every(isNum)) throw new PlexityError("'" + nm + "' membutuhkan vektor berupa daftar angka."); if (n && v.length !== n) throw new PlexityError("'" + nm + "' membutuhkan vektor " + n + " dimensi."); return v; };
    const pair = (nm, a) => { needN(nm, a, 2); const x = vecArg(nm, a[0]), y = vecArg(nm, a[1]); if (x.length !== y.length) throw new PlexityError("'" + nm + "' membutuhkan dua vektor berdimensi sama."); return [x, y]; };
    const vlen = (v) => Math.sqrt(v.reduce((s, x) => s + x * x, 0));
    const dotp = (x, y) => x.reduce((s, v, i) => s + v * y[i], 0);
    mod("vektor", {
      tambah: (a) => { const [x, y] = pair("tambah", a); return x.map((v, i) => v + y[i]); },
      kurang: (a) => { const [x, y] = pair("kurang", a); return x.map((v, i) => v - y[i]); },
      skalar: (a) => { needN("skalar", a, 2); return vecArg("skalar", a[0]).map((v) => v * N2("skalar", a[1])); },
      titik: (a) => { const [x, y] = pair("titik", a); return dotp(x, y); },
      silang: (a) => { needN("silang", a, 2); const x = vecArg("silang", a[0], 3), y = vecArg("silang", a[1], 3); return [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]]; },
      panjang: (a) => { needN("panjang", a, 1); return vlen(vecArg("panjang", a[0])); },
      normal: (a) => { needN("normal", a, 1); const v = vecArg("normal", a[0]), l = vlen(v); if (l === 0) throw new PlexityError("'normal' tidak bisa untuk vektor nol."); return v.map((x) => x / l); },
      sudut: (a) => { const [x, y] = pair("sudut", a); const d = vlen(x) * vlen(y); if (d === 0) throw new PlexityError("'sudut' tidak bisa untuk vektor nol."); return Math.acos(Math.max(-1, Math.min(1, dotp(x, y) / d))) * 180 / Math.PI; },
      proyeksi: (a) => { const [x, y] = pair("proyeksi", a); const d = dotp(y, y); if (d === 0) throw new PlexityError("'proyeksi' tidak bisa ke vektor nol."); const k = dotp(x, y) / d; return y.map((v) => v * k); },
      jarak: (a) => { const [x, y] = pair("jarak", a); return vlen(x.map((v, i) => v - y[i])); },
    });
    const bl = (v) => truthy(v);
    mod("logika", {
      dan: (a) => { needN("dan", a, 2); return bl(a[0]) && bl(a[1]); },
      atau: (a) => { needN("atau", a, 2); return bl(a[0]) || bl(a[1]); },
      xor: (a) => { needN("xor", a, 2); return bl(a[0]) !== bl(a[1]); },
      nand: (a) => { needN("nand", a, 2); return !(bl(a[0]) && bl(a[1])); },
      nor: (a) => { needN("nor", a, 2); return !(bl(a[0]) || bl(a[1])); },
      implikasi: (a) => { needN("implikasi", a, 2); return !bl(a[0]) || bl(a[1]); },
      ekuivalen: (a) => { needN("ekuivalen", a, 2); return bl(a[0]) === bl(a[1]); },
      semua: (a) => { needN("semua", a, 1); return L2("semua", a[0]).every(bl); },
      ada: (a) => { needN("ada", a, 1); return L2("ada", a[0]).some(bl); },
      tabel_kebenaran: async (a) => { needN("tabel_kebenaran", a, 2); const f = fnArg("tabel_kebenaran", a[0]); const n = Z2("tabel_kebenaran", a[1]); if (n < 1 || n > 4) throw new PlexityError("'tabel_kebenaran' membutuhkan 1 sampai 4 variabel."); const o = []; for (let i = 0; i < (1 << n); i++) { const row = []; for (let j = n - 1; j >= 0; j--) row.push(!((i >> j) & 1)); o.push(row.concat([bl(await I.callValue(f, row, null))])); } return o; },
    });
    const gridOut = (rows) => rows.join("\n");
    const chr1 = (nm, a, i) => { const c = a.length > i ? S2(nm, a[i]) : "*"; if (Array.from(c).length !== 1) throw new PlexityError("'" + nm + "' membutuhkan satu karakter."); return c; };
    mod("pola", {
      pascal: (a) => { needN("pascal", a, 1); const n = posInt("pascal", a[0], 1, 50); const r = [[1]]; for (let i = 1; i < n; i++) { const p = r[i - 1], q = [1]; for (let j = 1; j < i; j++) q.push(p[j - 1] + p[j]); q.push(1); r.push(q); } return r; },
      spiral: (a) => { needN("spiral", a, 1); const n = posInt("spiral", a[0], 1, 50); const m = Array.from({ length: n }, () => new Array(n).fill(0)); let t = 0, b = n - 1, l = 0, r = n - 1, k = 1; while (t <= b && l <= r) { for (let j = l; j <= r; j++) m[t][j] = k++; t++; for (let i = t; i <= b; i++) m[i][r] = k++; r--; if (t <= b) { for (let j = r; j >= l; j--) m[b][j] = k++; b--; } if (l <= r) { for (let i = b; i >= t; i--) m[i][l] = k++; l++; } } return m; },
      segitiga: (a) => { needN("segitiga", a, 1, 2); const n = posInt("segitiga", a[0], 1, 100), c = chr1("segitiga", a, 1); return gridOut(Array.from({ length: n }, (_, i) => c.repeat(i + 1))); },
      piramida: (a) => { needN("piramida", a, 1, 2); const n = posInt("piramida", a[0], 1, 100), c = chr1("piramida", a, 1); return gridOut(Array.from({ length: n }, (_, i) => " ".repeat(n - i - 1) + c.repeat(2 * i + 1))); },
      belah_ketupat: (a) => { needN("belah_ketupat", a, 1, 2); const n = posInt("belah_ketupat", a[0], 1, 60), c = chr1("belah_ketupat", a, 1); const up = Array.from({ length: n }, (_, i) => " ".repeat(n - i - 1) + c.repeat(2 * i + 1)); return gridOut(up.concat(up.slice(0, -1).reverse())); },
      papan_catur: (a) => { needN("papan_catur", a, 1); const n = posInt("papan_catur", a[0], 1, 50); return gridOut(Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => ((i + j) % 2 ? "." : "#")).join(""))); },
      fizzbuzz: (a) => { needN("fizzbuzz", a, 1); const n = posInt("fizzbuzz", a[0], 1, 10000); return Array.from({ length: n }, (_, i) => { const k = i + 1; return k % 15 === 0 ? "FizzBuzz" : k % 3 === 0 ? "Fizz" : k % 5 === 0 ? "Buzz" : String(k); }); },
    });
    const erfc = (x) => { if (x < 0) return 2 - erfc(-x); if (x < 2.5) { let s = x, t = x; for (let n = 1; n < 100; n++) { t *= -x * x / n; const d = t / (2 * n + 1); s += d; if (Math.abs(d) < 1e-17) break; } return 1 - 2 / Math.sqrt(Math.PI) * s; } let f = x; for (let k = 80; k >= 1; k--) f = x + (k / 2) / f; return Math.exp(-x * x) / (Math.sqrt(Math.PI) * f); };
    const lgam = (n) => { let s = 0; for (let i = 2; i <= n; i++) s += Math.log(i); return s; };
    const prob = (nm, p) => { N2(nm, p); if (p < 0 || p > 1) throw new PlexityError("'" + nm + "' membutuhkan peluang 0 sampai 1."); return p; };
    const binPmf = (n, k, p) => { if (k < 0 || k > n) return 0; if (p === 0) return k === 0 ? 1 : 0; if (p === 1) return k === n ? 1 : 0; return Math.exp(lgam(n) - lgam(k) - lgam(n - k) + k * Math.log(p) + (n - k) * Math.log(1 - p)); };
    mod("peluang", {
      binomial: (a) => { needN("binomial", a, 3); const n = posInt("binomial", a[0], 0, 100000), k = Z2("binomial", a[1]); return binPmf(n, k, prob("binomial", a[2])); },
      kumulatif_binomial: (a) => { needN("kumulatif_binomial", a, 3); const n = posInt("kumulatif_binomial", a[0], 0, 100000), k = Z2("kumulatif_binomial", a[1]), p = prob("kumulatif_binomial", a[2]); let s = 0; for (let i = 0; i <= Math.min(k, n); i++) s += binPmf(n, i, p); return Math.min(1, s); },
      poisson: (a) => { needN("poisson", a, 2); const k = Z2("poisson", a[0]), l = N2("poisson", a[1]); if (l <= 0) throw new PlexityError("'poisson' membutuhkan lambda lebih dari nol."); if (k < 0) return 0; return Math.exp(-l + k * Math.log(l) - lgam(k)); },
      geometrik: (a) => { needN("geometrik", a, 2); const k = Z2("geometrik", a[0]), p = prob("geometrik", a[1]); return k < 1 ? 0 : Math.pow(1 - p, k - 1) * p; },
      minimal_satu: (a) => { needN("minimal_satu", a, 2); const p = prob("minimal_satu", a[0]), n = posInt("minimal_satu", a[1], 0, 1000000); return 1 - Math.pow(1 - p, n); },
      normal_pdf: (a) => { needN("normal_pdf", a, 1, 3); const x = N2("normal_pdf", a[0]), mu = a.length > 1 ? N2("normal_pdf", a[1]) : 0, s = a.length > 2 ? N2("normal_pdf", a[2]) : 1; if (s <= 0) throw new PlexityError("'normal_pdf' membutuhkan simpangan baku lebih dari nol."); const z = (x - mu) / s; return Math.exp(-z * z / 2) / (s * Math.sqrt(2 * Math.PI)); },
      normal_cdf: (a) => { needN("normal_cdf", a, 1, 3); const x = N2("normal_cdf", a[0]), mu = a.length > 1 ? N2("normal_cdf", a[1]) : 0, s = a.length > 2 ? N2("normal_cdf", a[2]) : 1; if (s <= 0) throw new PlexityError("'normal_cdf' membutuhkan simpangan baku lebih dari nol."); return 0.5 * erfc(-(x - mu) / (s * Math.SQRT2)); },
      harapan: (a) => { needN("harapan", a, 2); const v = nums58("harapan", a[0]), p = nums58("harapan", a[1]); if (v.length !== p.length) throw new PlexityError("'harapan' membutuhkan nilai dan peluang berjumlah sama."); if (Math.abs(p.reduce((s, x) => s + x, 0) - 1) > 1e-9 || p.some((x) => x < 0)) throw new PlexityError("'harapan' membutuhkan peluang tidak negatif yang berjumlah 1."); return v.reduce((s, x, i) => s + x * p[i], 0); },
    });
    const cnt = (nm, n) => posInt(nm, n, 0, 100000);
    mod("deret", {
      aritmetika: (a) => { needN("aritmetika", a, 3); const s = N2("aritmetika", a[0]), d = N2("aritmetika", a[1]), n = cnt("aritmetika", a[2]); return Array.from({ length: n }, (_, i) => s + i * d); },
      geometri: (a) => { needN("geometri", a, 3); const s = N2("geometri", a[0]), r = N2("geometri", a[1]), n = cnt("geometri", a[2]); return Array.from({ length: n }, (_, i) => s * Math.pow(r, i)); },
      jumlah_aritmetika: (a) => { needN("jumlah_aritmetika", a, 3); const s = N2("jumlah_aritmetika", a[0]), d = N2("jumlah_aritmetika", a[1]), n = cnt("jumlah_aritmetika", a[2]); return n * (2 * s + (n - 1) * d) / 2; },
      jumlah_geometri: (a) => { needN("jumlah_geometri", a, 3); const s = N2("jumlah_geometri", a[0]), r = N2("jumlah_geometri", a[1]), n = cnt("jumlah_geometri", a[2]); return r === 1 ? s * n : s * (Math.pow(r, n) - 1) / (r - 1); },
      tak_hingga: (a) => { needN("tak_hingga", a, 2); const s = N2("tak_hingga", a[0]), r = N2("tak_hingga", a[1]); if (Math.abs(r) >= 1) throw new PlexityError("'tak_hingga' membutuhkan rasio antara -1 dan 1 (tidak termasuk)."); return s / (1 - r); },
      segitiga: (a) => { needN("segitiga", a, 1); const n = cnt("segitiga", a[0]); return Array.from({ length: n }, (_, i) => (i + 1) * (i + 2) / 2); },
      kuadrat: (a) => { needN("kuadrat", a, 1); const n = cnt("kuadrat", a[0]); return Array.from({ length: n }, (_, i) => (i + 1) * (i + 1)); },
      collatz: (a) => { needN("collatz", a, 1); let n = Z2("collatz", a[0]); if (n < 1) throw new PlexityError("'collatz' membutuhkan bilangan bulat positif."); const o = [n]; while (n !== 1 && o.length < 10000) { n = n % 2 ? 3 * n + 1 : n / 2; o.push(n); } return o; },
      tebak_pola: (a) => { needN("tebak_pola", a, 1); const v = nums58("tebak_pola", a[0], 3); const d = v[1] - v[0]; if (v.every((x, i) => i === 0 || Math.abs(x - v[i - 1] - d) < 1e-9)) return M2({ jenis: "aritmetika", selisih: d, berikut: v[v.length - 1] + d }); if (v[0] !== 0) { const r = v[1] / v[0]; if (v.every((x, i) => i === 0 || (v[i - 1] !== 0 && Math.abs(x / v[i - 1] - r) < 1e-9))) return M2({ jenis: "geometri", rasio: r, berikut: v[v.length - 1] * r }); } return null; },
    });
    G.define("cetak", async (a) => { const parts = []; for (const v of a) parts.push(await I.show(v)); I.io.print((I.pendingOut || "") + parts.join(" ")); I.pendingOut = ""; return null; });
    G.define("ukur", async (a) => { I.need("ukur", a, 1); const f = fnArg("ukur", a[0]); const t0 = Date.now(); const h = await I.callValue(f, [], null); return M2({ hasil: h, milidetik: Date.now() - t0 }); });
    G.define("bandingkan", (a) => { I.need("bandingkan", a, 2); const x = a[0], y = a[1]; if (!((isNum(x) && isNum(y)) || (typeof x === "string" && typeof y === "string"))) throw new PlexityError("'bandingkan' membutuhkan dua angka atau dua teks."); return x < y ? -1 : x > y ? 1 : 0; });
    G.define("salin_dalam", (a) => { I.need("salin_dalam", a, 1); const cp2 = (v) => Array.isArray(v) ? v.map(cp2) : v instanceof Map ? new Map(Array.from(v, ([k, x]) => [k, cp2(x)])) : v instanceof Set ? new Set(Array.from(v, cp2)) : v; return cp2(a[0]); });
    G.define("bantuan", (a) => { I.need("bantuan", a, 1); const n = I.strArg("bantuan", a[0]); if (has(KEYWORD_DOCS, n)) return n + ": " + KEYWORD_DOCS[n]; if (has(SOFT_DOCS, n)) return n + ": " + SOFT_DOCS[n]; { const dm = /^([^.\s]+)\.([^.\s]+)$/.exec(n); if (dm) { const s = sigOf8(dm[1], dm[2]) || methSig8(dm[1], dm[2]); if (s) return s; const mv = G.values.get(dm[1]); if (mv && typeof mv === "function" && mv.$ns) { const c = closest8(dm[2], Object.keys(mv.$ns), 3); throw new PlexityError("'" + dm[1] + "' tidak punya '" + dm[2] + "'." + (c.length ? " Maksudmu " + c.map((x) => "'" + x + "'").join(", ") + "?" : "")); } } else if (!(G.values.get(n) && G.values.get(n).$ns)) { const f = findSig8(n, null), mt = findMeth8(n); if (f || mt) return [f, mt].filter(Boolean).join("\n      "); } } const v = G.values.get(n); if (typeof v === "function" && v.$ns) return n + ": " + Object.keys(v.$ns).join(", "); throw new PlexityError("'" + n + "' bukan kata kunci atau modul. Coba bantuan(\"jika\") atau bantuan(\"peta\")."); });
    {

    // ----- modul numpxy 6.3 Ty -----
    const NP_MAX = 1000000;
    const npNum = (v) => (typeof v === "boolean" ? (v ? 1 : 0) : v);
    const prodOf = (s) => s.reduce((p, x) => p * x, 1);
    const toT = (nm, x) => {
      if (isNum(x) || typeof x === "boolean") return { shape: [], data: [npNum(x)] };
      if (!Array.isArray(x)) throw new PlexityError("'" + nm + "' membutuhkan angka atau daftar angka.");
      const shape = []; let cur = x;
      while (Array.isArray(cur)) { if (!cur.length) throw new PlexityError("'" + nm + "' tidak menerima daftar kosong."); shape.push(cur.length); cur = cur[0]; }
      if (prodOf(shape) > NP_MAX) throw new PlexityError("'" + nm + "' membatasi ukuran larik sampai " + NP_MAX + " elemen.");
      const data = [];
      const fill = (v, d) => {
        if (d === shape.length) { if (!(isNum(v) || typeof v === "boolean")) throw new PlexityError("'" + nm + "' membutuhkan larik berisi angka saja."); data.push(npNum(v)); return; }
        if (!Array.isArray(v) || v.length !== shape[d]) throw new PlexityError("'" + nm + "' membutuhkan larik berbentuk persegi (semua baris sama panjang).");
        for (const e of v) fill(e, d + 1);
      };
      fill(x, 0);
      return { shape, data };
    };
    const fromT = (t) => {
      const conv = t.bool ? (v) => v !== 0 : (v) => v;
      if (!t.shape.length) return conv(t.data[0]);
      let p = 0;
      const build = (d) => { const n = t.shape[d], out = new Array(n); if (d === t.shape.length - 1) { for (let i = 0; i < n; i++) out[i] = conv(t.data[p++]); } else for (let i = 0; i < n; i++) out[i] = build(d + 1); return out; };
      return build(0);
    };
    const mkT = (shape, data, bool) => ({ shape, data, bool: !!bool });
    const bShape = (nm, shapes) => {
      const n = Math.max(...shapes.map((s) => s.length)), out = [];
      for (let i = 0; i < n; i++) { let d = 1; for (const s of shapes) { const k = i - (n - s.length); const v = k >= 0 ? s[k] : 1; if (v !== 1) { if (d !== 1 && d !== v) throw new PlexityError("'" + nm + "': bentuk larik tidak cocok (" + shapes.map((q) => "[" + q.join(", ") + "]").join(" dan ") + ")."); d = v; } } out.push(d); }
      return out;
    };
    const expand = (t, shape) => {
      const total = prodOf(shape); if (total > NP_MAX) throw new PlexityError("hasil melebihi " + NP_MAX + " elemen.");
      if (t.shape.length === shape.length && t.shape.every((v, i) => v === shape[i])) return t.data;
      const n = shape.length, off = n - t.shape.length, st = new Array(n).fill(0); let acc = 1;
      for (let i = t.shape.length - 1; i >= 0; i--) { st[i + off] = t.shape[i] === 1 ? 0 : acc; acc *= t.shape[i]; }
      const out = new Array(total), idx = new Array(n).fill(0); let src = 0;
      for (let o = 0; o < total; o++) { out[o] = t.data[src]; for (let d = n - 1; d >= 0; d--) { idx[d]++; src += st[d]; if (idx[d] < shape[d]) break; src -= st[d] * shape[d]; idx[d] = 0; } }
      return out;
    };
    const bin = (nm, x, y, f, bool) => { const a = toT(nm, x), b = toT(nm, y), s = bShape(nm, [a.shape, b.shape]); const da = expand(a, s), db = expand(b, s); const out = new Array(da.length); for (let i = 0; i < da.length; i++) out[i] = f(da[i], db[i]); return mkT(s, out, bool); };
    const un = (nm, f, bool) => (a) => { needN(nm, a, 1); const t = toT(nm, a[0]); return fromT(mkT(t.shape, t.data.map(f), bool)); };
    const bn = (nm, f, bool) => (a) => { needN(nm, a, 2); return fromT(bin(nm, a[0], a[1], f, bool)); };
    const axArg = (nm, t, v) => { let ax = Z2(nm, v); if (ax < 0) ax += t.shape.length; if (ax < 0 || ax >= t.shape.length) throw new PlexityError("'" + nm + "': sumbu " + v + " di luar batas."); return ax; };
    const reduceAx = (nm, t, ax, f) => {
      const n = t.shape[ax], outer = prodOf(t.shape.slice(0, ax)), inner = prodOf(t.shape.slice(ax + 1)), out = new Array(outer * inner);
      for (let o = 0; o < outer; o++) for (let i = 0; i < inner; i++) { const v = new Array(n); for (let k = 0; k < n; k++) v[k] = t.data[(o * n + k) * inner + i]; out[o * inner + i] = f(v); }
      return mkT(t.shape.filter((_, i) => i !== ax), out);
    };
    const red = (nm, f, lo, hi) => (a) => { needN(nm, a, 1, hi || 2); const t = toT(nm, a[0]); if (a.length < 2 || a[1] === null) return f(t.data, a); return fromT(reduceAx(nm, t, axArg(nm, t, a[1]), (v) => f(v, a))); };
    const mapAx = (nm, t, ax, f) => {
      const n = t.shape[ax], outer = prodOf(t.shape.slice(0, ax)), inner = prodOf(t.shape.slice(ax + 1)); let m = n, out = null;
      for (let o = 0; o < outer; o++) for (let i = 0; i < inner; i++) { const v = new Array(n); for (let k = 0; k < n; k++) v[k] = t.data[(o * n + k) * inner + i]; const r = f(v); if (out === null) { m = r.length; out = new Array(outer * m * inner); } for (let k = 0; k < m; k++) out[(o * m + k) * inner + i] = r[k]; }
      const shape = t.shape.slice(); shape[ax] = m; return mkT(shape, out || []);
    };
    const sum = (v) => v.reduce((s, x) => s + x, 0);
    const mean = (v) => sum(v) / v.length;
    const variance = (v, dd) => { const m = mean(v); return v.reduce((s, x) => s + (x - m) ** 2, 0) / (v.length - dd); };
    const sortedNum = (v) => v.slice().sort((p, q) => p - q);
    const medianOf = (v) => { const s = sortedNum(v), n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; };
    const pctOf = (v, q) => { const s = sortedNum(v), idx = (s.length - 1) * q / 100, lo = Math.floor(idx), hi = Math.ceil(idx); return s[lo] + (s[hi] - s[lo]) * (idx - lo); };
    const roundHE = (x, d) => { const m = Math.pow(10, d), y = x * m, f = Math.floor(y), df = y - f; let r; if (Math.abs(df - 0.5) < 1e-9) r = f % 2 === 0 ? f : f + 1; else r = Math.round(y); return r / m; };
    const shapeArg = (nm, v) => { const s = isNum(v) ? [v] : v; if (!Array.isArray(s) || !s.length || !s.every((x) => Number.isInteger(x) && x >= 1)) throw new PlexityError("'" + nm + "' membutuhkan bentuk berupa bilangan bulat positif atau daftarnya, misalnya [2, 3]."); if (prodOf(s) > NP_MAX) throw new PlexityError("'" + nm + "' membatasi ukuran larik sampai " + NP_MAX + " elemen."); return s; };
    const filled = (shape, v) => fromT(mkT(shape, new Array(prodOf(shape)).fill(v)));
    const cmp2 = (nm, f) => bn(nm, (p, q) => (f(p, q) ? 1 : 0), true);
    const matOf = (nm, x) => { const t = toT(nm, x); if (t.shape.length !== 2) throw new PlexityError("'" + nm + "' membutuhkan matriks 2 dimensi."); const [r, c] = t.shape; return Array.from({ length: r }, (_, i) => t.data.slice(i * c, (i + 1) * c)); };
    const sqMat = (nm, x) => { const m = matOf(nm, x); if (m.length !== m[0].length) throw new PlexityError("'" + nm + "' membutuhkan matriks persegi."); return m; };
    const mm = (A, B) => A.map((r) => B[0].map((_, j) => r.reduce((s, v, k) => s + v * B[k][j], 0)));
    const gauss = (nm, A, B) => {
      const n = A.length, M = A.map((r, i) => r.concat(B[i])); let det = 1;
      for (let c = 0; c < n; c++) { let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r; if (Math.abs(M[p][c]) < 1e-12) return { singular: true, det: 0 }; if (p !== c) { [M[p], M[c]] = [M[c], M[p]]; det = -det; } det *= M[c][c]; const pv = M[c][c]; for (let j = c; j < M[c].length; j++) M[c][j] /= pv; for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c]; if (f !== 0) for (let j = c; j < M[r].length; j++) M[r][j] -= f * M[c][j]; } }
      return { singular: false, det, sol: M.map((r) => r.slice(n)) };
    };
    const detOf = (A) => { const n = A.length, M = A.map((r) => r.slice()); let d = 1; for (let c = 0; c < n; c++) { let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r; if (M[p][c] === 0) return 0; if (p !== c) { [M[p], M[c]] = [M[c], M[p]]; d = -d; } d *= M[c][c]; for (let r = c + 1; r < n; r++) { const f = M[r][c] / M[c][c]; for (let j = c; j < n; j++) M[r][j] -= f * M[c][j]; } } return d; };
    const ident = (n) => Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)));
    const dotT = (nm, x, y) => {
      const a = toT(nm, x), b = toT(nm, y);
      if (!a.shape.length || !b.shape.length) return fromT(bin(nm, x, y, (p, q) => p * q));
      if (a.shape.length === 1 && b.shape.length === 1) { if (a.shape[0] !== b.shape[0]) throw new PlexityError("'" + nm + "': panjang vektor tidak sama."); return a.data.reduce((s, v, i) => s + v * b.data[i], 0); }
      if (a.shape.length > 2 || b.shape.length > 2) throw new PlexityError("'" + nm + "' mendukung vektor dan matriks (maksimal 2 dimensi).");
      const A = a.shape.length === 1 ? [a.data] : matOf(nm, x), B = b.shape.length === 1 ? b.data.map((v) => [v]) : matOf(nm, y);
      if (A[0].length !== B.length) throw new PlexityError("'" + nm + "': bentuk tidak cocok untuk perkalian (" + A.length + "x" + A[0].length + " dan " + B.length + "x" + B[0].length + ").");
      const R = mm(A, B);
      if (a.shape.length === 1) return R[0].slice().length === 1 && b.shape.length === 1 ? R[0][0] : R[0];
      if (b.shape.length === 1) return R.map((r) => r[0]);
      return R;
    };
    let npRnd = Math.random;
    const randShape = (nm, a) => { if (!a.length) return null; if (a.length === 1 && Array.isArray(a[0])) return shapeArg(nm, a[0]); return shapeArg(nm, a); };
    const randFill = (nm, shape, f) => (shape === null ? f() : fromT(mkT(shape, Array.from({ length: prodOf(shape) }, f))));
    const gauss01 = () => { let u = 0; while (u === 0) u = npRnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * npRnd()); };
    const sizeArg = (nm, v) => (v === undefined || v === null ? null : shapeArg(nm, v));
    const flatNum = (nm, x) => toT(nm, x).data;
    const nsMod = (members) => { const w = () => { throw new PlexityError("ini adalah kumpulan fungsi, panggil isinya."); }; w.$ns = members; return w; };
    const linalg = nsMod({
      det: (a) => { needN("det", a, 1); return detOf(sqMat("det", a[0])); },
      inv: (a) => { needN("inv", a, 1); const A = sqMat("inv", a[0]); const g = gauss("inv", A, ident(A.length)); if (g.singular) throw new PlexityError("'inv': matriks singular (tidak punya invers)."); return g.sol; },
      solve: (a) => { needN("solve", a, 2); const A = sqMat("solve", a[0]), bt = toT("solve", a[1]); if (bt.shape[0] !== A.length || bt.shape.length > 2) throw new PlexityError("'solve': ukuran b tidak cocok dengan A."); const B = bt.shape.length === 1 ? bt.data.map((v) => [v]) : matOf("solve", a[1]); const g = gauss("solve", A, B); if (g.singular) throw new PlexityError("'solve': matriks singular."); return bt.shape.length === 1 ? g.sol.map((r) => r[0]) : g.sol; },
      norm: (a) => { needN("norm", a, 1, 2); const t = toT("norm", a[0]); const p = a.length === 2 ? N2("norm", a[1]) : 2; if (a.length === 2 && t.shape.length > 1) throw new PlexityError("'norm' dengan ord hanya untuk vektor (1 dimensi)."); if (p === Infinity) return Math.max(...t.data.map(Math.abs)); if (p === 1) return sum(t.data.map(Math.abs)); if (p === 2) return Math.sqrt(sum(t.data.map((v) => v * v))); if (p < 1) throw new PlexityError("'norm' membutuhkan ord >= 1."); return Math.pow(sum(t.data.map((v) => Math.pow(Math.abs(v), p))), 1 / p); },
      matrix_rank: (a) => { needN("matrix_rank", a, 1); const M = matOf("matrix_rank", a[0]).map((r) => r.slice()); const mx = Math.max(...M.flat().map(Math.abs), 1), tol = 1e-10 * mx; let rank = 0; const R = M.length, C = M[0].length; for (let c = 0; c < C && rank < R; c++) { let p = rank; for (let r = rank + 1; r < R; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r; if (Math.abs(M[p][c]) <= tol) continue; [M[p], M[rank]] = [M[rank], M[p]]; for (let r = rank + 1; r < R; r++) { const f = M[r][c] / M[rank][c]; for (let j = c; j < C; j++) M[r][j] -= f * M[rank][j]; } rank++; } return rank; },
    });
    const random = nsMod({
      seed: (a) => { needN("seed", a, 1); let s = Z2("seed", a[0]) >>> 0; npRnd = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; return null; },
      rand: (a) => randFill("rand", randShape("rand", a), () => npRnd()),
      randn: (a) => randFill("randn", randShape("randn", a), gauss01),
      randint: (a) => { needN("randint", a, 2, 3); const lo = Z2("randint", a[0]), hi = Z2("randint", a[1]); if (hi <= lo) throw new PlexityError("'randint' membutuhkan batas atas > batas bawah (batas atas tidak termasuk)."); return randFill("randint", sizeArg("randint", a[2]), () => lo + Math.floor(npRnd() * (hi - lo))); },
      uniform: (a) => { needN("uniform", a, 0, 3); const lo = a.length > 0 ? N2("uniform", a[0]) : 0, hi = a.length > 1 ? N2("uniform", a[1]) : 1; return randFill("uniform", sizeArg("uniform", a[2]), () => lo + (hi - lo) * npRnd()); },
      normal: (a) => { needN("normal", a, 0, 3); const mu = a.length > 0 ? N2("normal", a[0]) : 0, sd = a.length > 1 ? N2("normal", a[1]) : 1; return randFill("normal", sizeArg("normal", a[2]), () => mu + sd * gauss01()); },
      choice: (a) => { needN("choice", a, 1, 2); const v = L2("choice", a[0]); if (!v.length) throw new PlexityError("'choice' membutuhkan daftar yang tidak kosong."); return randFill("choice", sizeArg("choice", a[1]), () => v[Math.floor(npRnd() * v.length)]); },
      permutation: (a) => { needN("permutation", a, 1); const v = Array.isArray(a[0]) ? a[0].slice() : Array.from({ length: posInt("permutation", a[0], 1, NP_MAX) }, (_, i) => i); for (let i = v.length - 1; i > 0; i--) { const j = Math.floor(npRnd() * (i + 1)); [v[i], v[j]] = [v[j], v[i]]; } return v; },
    });
    const NP = {};
    Object.assign(NP, {
      pi: Math.PI, e: Math.E, inf: Infinity, nan: NaN, linalg, random,
      array: (a) => { needN("array", a, 1); return fromT(toT("array", a[0])); },
      zeros: (a) => { needN("zeros", a, 1); return filled(shapeArg("zeros", a[0]), 0); },
      ones: (a) => { needN("ones", a, 1); return filled(shapeArg("ones", a[0]), 1); },
      full: (a) => { needN("full", a, 2); return filled(shapeArg("full", a[0]), N2("full", a[1])); },
      zeros_like: (a) => { needN("zeros_like", a, 1); const t = toT("zeros_like", a[0]); return fromT(mkT(t.shape, t.data.map(() => 0))); },
      ones_like: (a) => { needN("ones_like", a, 1); const t = toT("ones_like", a[0]); return fromT(mkT(t.shape, t.data.map(() => 1))); },
      eye: (a) => { needN("eye", a, 1, 2); const n = posInt("eye", a[0], 1, 1000), m = a.length === 2 ? posInt("eye", a[1], 1, 1000) : n; return Array.from({ length: n }, (_, i) => Array.from({ length: m }, (_, j) => (i === j ? 1 : 0))); },
      identity: (a) => { needN("identity", a, 1); return ident(posInt("identity", a[0], 1, 1000)); },
      arange: (a) => { needN("arange", a, 1, 3); let s = 0, e, st = 1; if (a.length === 1) e = N2("arange", a[0]); else { s = N2("arange", a[0]); e = N2("arange", a[1]); if (a.length === 3) st = N2("arange", a[2]); } if (st === 0) throw new PlexityError("'arange' membutuhkan langkah bukan nol."); const n = Math.max(0, Math.ceil((e - s) / st)); if (n > NP_MAX) throw new PlexityError("'arange' membatasi sampai " + NP_MAX + " elemen."); return Array.from({ length: n }, (_, i) => s + i * st); },
      linspace: (a) => { needN("linspace", a, 2, 3); const s = N2("linspace", a[0]), e = N2("linspace", a[1]), n = a.length === 3 ? posInt("linspace", a[2], 1, NP_MAX) : 50; if (n === 1) return [s]; return Array.from({ length: n }, (_, i) => (i === n - 1 ? e : s + (e - s) * i / (n - 1))); },
      diag: (a) => { needN("diag", a, 1); const t = toT("diag", a[0]); if (t.shape.length === 1) { const n = t.shape[0]; return Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? t.data[i] : 0))); } const M = matOf("diag", a[0]); return M.slice(0, Math.min(M.length, M[0].length)).map((r, i) => r[i]); },
      shape: (a) => { needN("shape", a, 1); return toT("shape", a[0]).shape.slice(); },
      ndim: (a) => { needN("ndim", a, 1); return toT("ndim", a[0]).shape.length; },
      size: (a) => { needN("size", a, 1); return toT("size", a[0]).data.length; },
      reshape: (a) => { needN("reshape", a, 2); const t = toT("reshape", a[0]); let s = isNum(a[1]) ? [a[1]] : a[1]; if (!Array.isArray(s) || !s.length || !s.every((x) => Number.isInteger(x) && (x >= 1 || x === -1)) || s.filter((x) => x === -1).length > 1) throw new PlexityError("'reshape' membutuhkan bentuk bilangan bulat positif (satu boleh -1)."); s = s.slice(); const k = s.indexOf(-1); const known = prodOf(s.filter((x) => x !== -1)); if (k >= 0) { if (t.data.length % known) throw new PlexityError("'reshape': ukuran " + t.data.length + " tidak bisa dibentuk ulang."); s[k] = t.data.length / known; } if (prodOf(s) !== t.data.length) throw new PlexityError("'reshape': ukuran " + t.data.length + " tidak cocok dengan bentuk [" + s.join(", ") + "]."); return fromT(mkT(s, t.data, t.bool)); },
      flatten: (a) => { needN("flatten", a, 1); return toT("flatten", a[0]).data.slice(); },
      ravel: (a) => { needN("ravel", a, 1); return toT("ravel", a[0]).data.slice(); },
      transpose: (a) => { needN("transpose", a, 1); const t = toT("transpose", a[0]); const n = t.shape.length; if (n < 2) return fromT(t); const ns = t.shape.slice().reverse(), out = new Array(t.data.length), st = new Array(n); let acc = 1; for (let i = n - 1; i >= 0; i--) { st[i] = acc; acc *= t.shape[i]; } const idx = new Array(n).fill(0); for (let o = 0; o < out.length; o++) { let src = 0; for (let d = 0; d < n; d++) src += idx[d] * st[n - 1 - d]; out[o] = t.data[src]; for (let d = n - 1; d >= 0; d--) { idx[d]++; if (idx[d] < ns[d]) break; idx[d] = 0; } } return fromT(mkT(ns, out)); },
      concatenate: (a) => { needN("concatenate", a, 1, 2); const L = L2("concatenate", a[0]); if (!L.length) throw new PlexityError("'concatenate' membutuhkan minimal satu larik."); const ts = L.map((x) => toT("concatenate", x)); const nd = ts[0].shape.length; if (!nd) throw new PlexityError("'concatenate' tidak menerima angka tunggal."); const ax = a.length === 2 ? axArg("concatenate", ts[0], a[1]) : 0; for (const t of ts) { if (t.shape.length !== nd || t.shape.some((v, i) => i !== ax && v !== ts[0].shape[i])) throw new PlexityError("'concatenate': bentuk larik tidak cocok."); } const outer = prodOf(ts[0].shape.slice(0, ax)), inner = prodOf(ts[0].shape.slice(ax + 1)), out = []; for (let o = 0; o < outer; o++) for (const t of ts) { const ch = t.shape[ax] * inner; for (let k = 0; k < ch; k++) out.push(t.data[o * ch + k]); } const s = ts[0].shape.slice(); s[ax] = sum(ts.map((t) => t.shape[ax])); return fromT(mkT(s, out)); },
      vstack: (a) => { needN("vstack", a, 1); const L = L2("vstack", a[0]).map((x) => { const t = toT("vstack", x); return t.shape.length === 1 ? [fromT(t)] : fromT(t); }); return NP.concatenate([L, 0]); },
      hstack: (a) => { needN("hstack", a, 1); const L = L2("hstack", a[0]); const nd = toT("hstack", L[0]).shape.length; return NP.concatenate([L, nd === 1 ? 0 : 1]); },
      sum: red("sum", (v) => sum(v)), prod: red("prod", (v) => v.reduce((p, x) => p * x, 1)), mean: red("mean", (v) => mean(v)), median: red("median", (v) => medianOf(v)),
      std: red("std", (v, a) => Math.sqrt(variance(v, a.length > 2 ? Z2("std", a[2]) : 0)), 1, 3), var: red("var", (v, a) => variance(v, a.length > 2 ? Z2("var", a[2]) : 0), 1, 3),
      min: red("min", (v) => Math.min(...v)), max: red("max", (v) => Math.max(...v)), ptp: red("ptp", (v) => Math.max(...v) - Math.min(...v)),
      argmin: red("argmin", (v) => v.indexOf(Math.min(...v))), argmax: red("argmax", (v) => v.indexOf(Math.max(...v))),
      any: red("any", (v) => v.some((x) => x !== 0)), all: red("all", (v) => v.every((x) => x !== 0)), count_nonzero: red("count_nonzero", (v) => v.filter((x) => x !== 0).length),
      percentile: (a) => { needN("percentile", a, 2); const q = N2("percentile", a[1]); if (q < 0 || q > 100) throw new PlexityError("'percentile' membutuhkan q 0 sampai 100."); return pctOf(toT("percentile", a[0]).data, q); },
      average: (a) => { needN("average", a, 1, 2); const t = toT("average", a[0]); if (a.length === 1) return mean(t.data); const w = toT("average", a[1]); if (w.data.length !== t.data.length) throw new PlexityError("'average': bobot harus sama banyak dengan data."); const sw = sum(w.data); if (sw === 0) throw new PlexityError("'average': jumlah bobot nol."); return sum(t.data.map((v, i) => v * w.data[i])) / sw; },
      sort: (a) => { needN("sort", a, 1, 2); const t = toT("sort", a[0]); if (!t.shape.length) throw new PlexityError("'sort' membutuhkan larik."); const ax = a.length === 2 ? axArg("sort", t, a[1]) : t.shape.length - 1; return fromT(mapAx("sort", t, ax, sortedNum)); },
      argsort: (a) => { needN("argsort", a, 1, 2); const t = toT("argsort", a[0]); if (!t.shape.length) throw new PlexityError("'argsort' membutuhkan larik."); const ax = a.length === 2 ? axArg("argsort", t, a[1]) : t.shape.length - 1; return fromT(mapAx("argsort", t, ax, (v) => v.map((x, i) => [x, i]).sort((p, q) => p[0] - q[0] || p[1] - q[1]).map((p) => p[1]))); },
      cumsum: (a) => { needN("cumsum", a, 1, 2); const t = toT("cumsum", a[0]); if (a.length < 2 || a[1] === null) { let s = 0; return t.data.map((v) => (s += v)); } return fromT(mapAx("cumsum", t, axArg("cumsum", t, a[1]), (v) => { let s = 0; return v.map((x) => (s += x)); })); },
      cumprod: (a) => { needN("cumprod", a, 1, 2); const t = toT("cumprod", a[0]); if (a.length < 2 || a[1] === null) { let s = 1; return t.data.map((v) => (s *= v)); } return fromT(mapAx("cumprod", t, axArg("cumprod", t, a[1]), (v) => { let s = 1; return v.map((x) => (s *= x)); })); },
      diff: (a) => { needN("diff", a, 1); const t = toT("diff", a[0]); if (!t.shape.length || t.shape[t.shape.length - 1] < 2) throw new PlexityError("'diff' membutuhkan minimal 2 elemen pada sumbu terakhir."); return fromT(mapAx("diff", t, t.shape.length - 1, (v) => v.slice(1).map((x, i) => x - v[i]))); },
      flip: (a) => { needN("flip", a, 1, 2); const t = toT("flip", a[0]); if (!t.shape.length) return fromT(t); const ax = a.length === 2 ? axArg("flip", t, a[1]) : 0; return fromT(mapAx("flip", t, ax, (v) => v.slice().reverse())); },
      unique: (a) => { needN("unique", a, 1); return Array.from(new Set(toT("unique", a[0]).data)).sort((p, q) => p - q); },
      where: (a) => { needN("where", a, 3); const c = toT("where", a[0]), x = toT("where", a[1]), y = toT("where", a[2]), s = bShape("where", [c.shape, x.shape, y.shape]); const dc = expand(c, s), dx = expand(x, s), dy = expand(y, s); return fromT(mkT(s, dc.map((v, i) => (v !== 0 ? dx[i] : dy[i])))); },
      clip: (a) => { needN("clip", a, 3); const lo = N2("clip", a[1]), hi = N2("clip", a[2]); if (lo > hi) throw new PlexityError("'clip' membutuhkan batas bawah <= batas atas."); const t = toT("clip", a[0]); return fromT(mkT(t.shape, t.data.map((v) => Math.min(hi, Math.max(lo, v))))); },
      round: (a) => { needN("round", a, 1, 2); const d = a.length === 2 ? Z2("round", a[1]) : 0; const t = toT("round", a[0]); return fromT(mkT(t.shape, t.data.map((v) => roundHE(v, d)))); },
      repeat: (a) => { needN("repeat", a, 2); const n = posInt("repeat", a[1], 0, 100000); const d = toT("repeat", a[0]).data; if (d.length * n > NP_MAX) throw new PlexityError("'repeat' membatasi hasil sampai " + NP_MAX + " elemen."); return d.flatMap((v) => new Array(n).fill(v)); },
      dot: (a) => { needN("dot", a, 2); return dotT("dot", a[0], a[1]); },
      matmul: (a) => { needN("matmul", a, 2); if (!Array.isArray(a[0]) || !Array.isArray(a[1])) throw new PlexityError("'matmul' tidak menerima angka tunggal; pakai multiply."); return dotT("matmul", a[0], a[1]); },
      inner: (a) => { needN("inner", a, 2); const x = toT("inner", a[0]), y = toT("inner", a[1]); if (x.shape.length !== 1 || y.shape.length !== 1) throw new PlexityError("'inner' mendukung vektor 1 dimensi."); return dotT("inner", a[0], a[1]); },
      outer: (a) => { needN("outer", a, 2); const x = toT("outer", a[0]).data, y = toT("outer", a[1]).data; return x.map((p) => y.map((q) => p * q)); },
      cross: (a) => { needN("cross", a, 2); const x = toT("cross", a[0]), y = toT("cross", a[1]); if (x.shape.length !== 1 || x.shape[0] !== 3 || y.shape.length !== 1 || y.shape[0] !== 3) throw new PlexityError("'cross' membutuhkan dua vektor 3 dimensi."); const p = x.data, q = y.data; return [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]]; },
      trace: (a) => { needN("trace", a, 1); const M = matOf("trace", a[0]); return sum(M.slice(0, Math.min(M.length, M[0].length)).map((r, i) => r[i])); },
      add: bn("add", (p, q) => p + q), subtract: bn("subtract", (p, q) => p - q), multiply: bn("multiply", (p, q) => p * q), divide: bn("divide", (p, q) => p / q),
      power: bn("power", (p, q) => Math.pow(p, q)), mod: bn("mod", (p, q) => (q === 0 ? NaN : ((p % q) + q) % q)), maximum: bn("maximum", (p, q) => Math.max(p, q)), minimum: bn("minimum", (p, q) => Math.min(p, q)),
      greater: cmp2("greater", (p, q) => p > q), less: cmp2("less", (p, q) => p < q), equal: cmp2("equal", (p, q) => p === q), not_equal: cmp2("not_equal", (p, q) => p !== q), greater_equal: cmp2("greater_equal", (p, q) => p >= q), less_equal: cmp2("less_equal", (p, q) => p <= q),
      logical_and: cmp2("logical_and", (p, q) => p !== 0 && q !== 0), logical_or: cmp2("logical_or", (p, q) => p !== 0 || q !== 0),
      abs: un("abs", Math.abs), sqrt: un("sqrt", Math.sqrt), square: un("square", (v) => v * v), exp: un("exp", Math.exp), log: un("log", Math.log), log10: un("log10", Math.log10), log2: un("log2", Math.log2),
      sin: un("sin", Math.sin), cos: un("cos", Math.cos), tan: un("tan", Math.tan), arcsin: un("arcsin", Math.asin), arccos: un("arccos", Math.acos), arctan: un("arctan", Math.atan), sinh: un("sinh", Math.sinh), cosh: un("cosh", Math.cosh), tanh: un("tanh", Math.tanh),
      floor: un("floor", Math.floor), ceil: un("ceil", Math.ceil), sign: un("sign", Math.sign), negative: un("negative", (v) => -v), radians: un("radians", (v) => v * Math.PI / 180), degrees: un("degrees", (v) => v * 180 / Math.PI),
      isnan: un("isnan", (v) => (Number.isNaN(v) ? 1 : 0), true), logical_not: un("logical_not", (v) => (v === 0 ? 1 : 0), true),
      allclose: (a) => { needN("allclose", a, 2, 4); const rt = a.length > 2 ? N2("allclose", a[2]) : 1e-5, at = a.length > 3 ? N2("allclose", a[3]) : 1e-8; const t = bin("allclose", a[0], a[1], (p, q) => (Math.abs(p - q) <= at + rt * Math.abs(q) ? 1 : 0), true); return t.data.every((v) => v === 1); },
      polyfit: (a) => { needN("polyfit", a, 3); const x = toT("polyfit", a[0]).data, y = toT("polyfit", a[1]).data, deg = posInt("polyfit", a[2], 0, 20); if (x.length !== y.length || x.length <= deg) throw new PlexityError("'polyfit' membutuhkan x dan y sama panjang dan lebih banyak dari derajat."); const V = x.map((v) => Array.from({ length: deg + 1 }, (_, k) => Math.pow(v, deg - k))); const VT = V[0].map((_, j) => V.map((r) => r[j])); const g = gauss("polyfit", mm(VT, V), mm(VT, y.map((v) => [v]))); if (g.singular) throw new PlexityError("'polyfit': data tidak cukup bervariasi."); return g.sol.map((r) => r[0]); },
      polyval: (a) => { needN("polyval", a, 2); const p = toT("polyval", a[0]).data, t = toT("polyval", a[1]); return fromT(mkT(t.shape, t.data.map((x) => p.reduce((s, c) => s * x + c, 0)))); },
      interp: (a) => { needN("interp", a, 3); const xp = toT("interp", a[1]).data, fp = toT("interp", a[2]).data; if (xp.length !== fp.length || xp.length < 2 || xp.some((v, i) => i && v <= xp[i - 1])) throw new PlexityError("'interp' membutuhkan xp menaik dan sama panjang dengan fp."); const t = toT("interp", a[0]); return fromT(mkT(t.shape, t.data.map((x) => { if (x <= xp[0]) return fp[0]; if (x >= xp[xp.length - 1]) return fp[fp.length - 1]; let i = 1; while (xp[i] < x) i++; return fp[i - 1] + (fp[i] - fp[i - 1]) * (x - xp[i - 1]) / (xp[i] - xp[i - 1]); }))); },
      trapz: (a) => { needN("trapz", a, 1, 2); const y = toT("trapz", a[0]).data; const x = a.length === 2 ? toT("trapz", a[1]).data : y.map((_, i) => i); if (x.length !== y.length) throw new PlexityError("'trapz' membutuhkan x dan y sama panjang."); let s = 0; for (let i = 1; i < y.length; i++) s += (x[i] - x[i - 1]) * (y[i] + y[i - 1]) / 2; return s; },
      cov: (a) => { needN("cov", a, 2); const x = toT("cov", a[0]).data, y = toT("cov", a[1]).data; if (x.length !== y.length || x.length < 2) throw new PlexityError("'cov' membutuhkan dua vektor sama panjang (minimal 2)."); const mx = mean(x), my = mean(y), n = x.length - 1; const c = (p, q, mp, mq) => sum(p.map((v, i) => (v - mp) * (q[i] - mq))) / n; return [[c(x, x, mx, mx), c(x, y, mx, my)], [c(y, x, my, mx), c(y, y, my, my)]]; },
      corrcoef: (a) => { needN("corrcoef", a, 2); const x = toT("corrcoef", a[0]).data, y = toT("corrcoef", a[1]).data; if (x.length !== y.length || x.length < 2) throw new PlexityError("'corrcoef' membutuhkan dua vektor sama panjang (minimal 2)."); const mx = mean(x), my = mean(y); const sxy = sum(x.map((v, i) => (v - mx) * (y[i] - my))), sxx = sum(x.map((v) => (v - mx) ** 2)), syy = sum(y.map((v) => (v - my) ** 2)); if (!sxx || !syy) throw new PlexityError("'corrcoef' membutuhkan data yang bervariasi."); const r = sxy / Math.sqrt(sxx * syy); return [[1, r], [r, 1]]; },
      histogram: (a) => { needN("histogram", a, 1, 2); const v = toT("histogram", a[0]).data, n = a.length === 2 ? posInt("histogram", a[1], 1, 1000) : 10; const lo = Math.min(...v), hi = Math.max(...v), w = (hi - lo) / n || 1; const cnt = new Array(n).fill(0); for (const x of v) cnt[Math.min(n - 1, Math.floor((x - lo) / w))]++; const edges = Array.from({ length: n + 1 }, (_, i) => (hi === lo ? lo + i : lo + i * w)); return [cnt, edges]; },
    });
    mod("numpxy", NP);
    }

    {
      const IT_MAX = 200000;
      const truth = (v) => v !== false && v !== null && v !== 0 && v !== "" && v !== undefined;
      const seq = (nm, v) => { if (typeof v === "string") return Array.from(v); if (!Array.isArray(v)) throw new PlexityError("'" + nm + "' membutuhkan daftar atau teks."); return v; };
      const lim = (nm, n) => { if (n > IT_MAX) throw new PlexityError("'" + nm + "' menghasilkan lebih dari " + IT_MAX + " hasil (batas)."); };
      const rSize = (nm, v, n) => { Z2(nm, v); if (v < 0) throw new PlexityError("'" + nm + "' membutuhkan r tidak negatif."); return v; };
      const countComb = (n, r) => { if (r > n) return 0; let c = 1; for (let i = 1; i <= r; i++) c = c * (n - r + i) / i; return Math.round(c); };
      mod("itertxools", {
        permutations: (a) => { needN("permutations", a, 1, 2); const s = seq("permutations", a[0]), n = s.length, r = a.length === 2 && a[1] !== null ? rSize("permutations", a[1]) : n; let c = 1; for (let i = 0; i < r && c <= IT_MAX * 10; i++) c *= Math.max(0, n - i); lim("permutations", c); const out = [], used = new Array(n).fill(false), cur = []; const rec = () => { if (cur.length === r) { out.push(cur.slice()); return; } for (let i = 0; i < n; i++) { if (used[i]) continue; used[i] = true; cur.push(s[i]); rec(); cur.pop(); used[i] = false; } }; if (r <= n) rec(); return out; },
        combinations: (a) => { needN("combinations", a, 2); const s = seq("combinations", a[0]), r = rSize("combinations", a[1]); lim("combinations", countComb(s.length, r)); const out = [], cur = []; const rec = (st) => { if (cur.length === r) { out.push(cur.slice()); return; } for (let i = st; i < s.length; i++) { cur.push(s[i]); rec(i + 1); cur.pop(); } }; rec(0); return out; },
        combinations_with_replacement: (a) => { needN("combinations_with_replacement", a, 2); const s = seq("combinations_with_replacement", a[0]), r = rSize("combinations_with_replacement", a[1]); if (!s.length) return r === 0 ? [[]] : []; lim("combinations_with_replacement", countComb(s.length + r - 1, r)); const out = [], cur = []; const rec = (st) => { if (cur.length === r) { out.push(cur.slice()); return; } for (let i = st; i < s.length; i++) { cur.push(s[i]); rec(i); cur.pop(); } }; rec(0); return out; },
        product: (a) => { if (!a.length) return [[]]; let lists = a.slice(), rep = 1; if (lists.length > 1 && Number.isInteger(lists[lists.length - 1]) && typeof lists[lists.length - 1] === "number") { rep = lists.pop(); if (rep < 0) throw new PlexityError("'product' membutuhkan pengulangan tidak negatif."); } lists = lists.map((x) => seq("product", x)); let all = []; for (let i = 0; i < rep; i++) all = all.concat(lists); let c = 1; for (const l of all) { c *= l.length; if (c > IT_MAX * 10) break; } lim("product", c); let out = [[]]; for (const l of all) { const nx = []; for (const p of out) for (const x of l) nx.push(p.concat([x])); out = nx; } return out; },
        accumulate: async (a) => { needN("accumulate", a, 1, 3); const s = seq("accumulate", a[0]), out = []; let acc, i = 0; const hasF = a.length >= 2 && a[1] !== null; if (hasF) fnArg("accumulate", a[1]); if (a.length === 3) acc = a[2], out.push(acc); else { if (!s.length) return []; acc = s[0]; out.push(acc); i = 1; } for (; i < s.length; i++) { acc = hasF ? await I.callValue(a[1], [acc, s[i]], null) : acc + s[i]; out.push(acc); } return out; },
        chain: (a) => { const out = []; for (const x of a) out.push(...seq("chain", x)); return out; },
        flatten: (a) => { needN("flatten", a, 1); const out = []; for (const x of seq("flatten", a[0])) out.push(...seq("flatten", x)); return out; },
        zip_longest: (a) => { let fill = null, lists = a.slice(); if (lists.length && !(Array.isArray(lists[lists.length - 1]) || typeof lists[lists.length - 1] === "string")) fill = lists.pop(); lists = lists.map((x) => seq("zip_longest", x)); const n = Math.max(0, ...lists.map((l) => l.length)); lim("zip_longest", n); return Array.from({ length: n }, (_, i) => lists.map((l) => (i < l.length ? l[i] : fill))); },
        islice: (a) => { needN("islice", a, 2, 4); const s = seq("islice", a[0]); let start = 0, stop, step = 1; if (a.length === 2) stop = a[1]; else { start = a[1] === null ? 0 : Z2("islice", a[1]); stop = a[2]; if (a.length === 4 && a[3] !== null) step = Z2("islice", a[3]); } if (start < 0 || step < 1) throw new PlexityError("'islice' membutuhkan awal >= 0 dan langkah >= 1."); stop = stop === null || stop === undefined ? s.length : Z2("islice", stop); if (stop < 0) throw new PlexityError("'islice' membutuhkan akhir >= 0."); const out = []; for (let i = start; i < Math.min(stop, s.length); i += step) out.push(s[i]); return out; },
        groupby: async (a) => { needN("groupby", a, 1, 2); const s = seq("groupby", a[0]), out = []; const hasF = a.length === 2 && a[1] !== null; if (hasF) fnArg("groupby", a[1]); let curKey, grp = null; for (const x of s) { const k = hasF ? await I.callValue(a[1], [x], null) : x; if (grp !== null && k === curKey) grp.push(x); else { grp = [x]; curKey = k; out.push([k, grp]); } } return out; },
        pairwise: (a) => { needN("pairwise", a, 1); const s = seq("pairwise", a[0]); return s.slice(1).map((x, i) => [s[i], x]); },
        batched: (a) => { needN("batched", a, 2); const s = seq("batched", a[0]), n = posInt("batched", a[1], 1, 1000000), out = []; for (let i = 0; i < s.length; i += n) out.push(s.slice(i, i + n)); return out; },
        takewhile: async (a) => { needN("takewhile", a, 2); fnArg("takewhile", a[0]); const out = []; for (const x of seq("takewhile", a[1])) { if (!truth(await I.callValue(a[0], [x], null))) break; out.push(x); } return out; },
        dropwhile: async (a) => { needN("dropwhile", a, 2); fnArg("dropwhile", a[0]); const s = seq("dropwhile", a[1]); let i = 0; while (i < s.length && truth(await I.callValue(a[0], [s[i]], null))) i++; return s.slice(i); },
        filterfalse: async (a) => { needN("filterfalse", a, 2); fnArg("filterfalse", a[0]); const out = []; for (const x of seq("filterfalse", a[1])) if (!truth(await I.callValue(a[0], [x], null))) out.push(x); return out; },
        compress: (a) => { needN("compress", a, 2); const s = seq("compress", a[0]), m = seq("compress", a[1]); return s.filter((_, i) => i < m.length && truth(m[i])); },
        starmap: async (a) => { needN("starmap", a, 2); fnArg("starmap", a[0]); const out = []; for (const args of seq("starmap", a[1])) out.push(await I.callValue(a[0], seq("starmap", args).slice(), null)); return out; },
        cycle: (a) => { needN("cycle", a, 2); const s = seq("cycle", a[0]), n = posInt("cycle", a[1], 0, IT_MAX); if (!s.length) return []; return Array.from({ length: n }, (_, i) => s[i % s.length]); },
        repeat: (a) => { needN("repeat", a, 2); const n = posInt("repeat", a[1], 0, IT_MAX); return new Array(n).fill(a[0]); },
        count: (a) => { needN("count", a, 1, 3); const n = posInt("count", a[0], 0, IT_MAX), st = a.length > 1 ? N2("count", a[1]) : 0, sp = a.length > 2 ? N2("count", a[2]) : 1; return Array.from({ length: n }, (_, i) => st + i * sp); },
      });
    }

    {
      const isRow = (r) => r instanceof Map;
      const T = (nm, t) => { if (!Array.isArray(t) || !t.every(isRow)) throw new PlexityError("'" + nm + "' membutuhkan tabel, yaitu daftar baris berupa kamus."); return t; };
      const colsOf = (t) => { const s = new Set(); for (const r of t) for (const k of r.keys()) s.add(k); return Array.from(s); };
      const isN = (v) => typeof v === "number" && !Number.isNaN(v);
      const isNil = (v) => v === null || v === undefined || (typeof v === "number" && Number.isNaN(v));
      const getv = (r, k) => (r.has(k) ? r.get(k) : null);
      const K = (nm, t, k) => { k = S2(nm, k); if (t.length && !colsOf(t).includes(k)) throw new PlexityError("'" + nm + "': kolom '" + k + "' tidak ada (kolom yang ada: " + colsOf(t).join(", ") + ")."); return k; };
      const names = (nm, t, v) => { const l = typeof v === "string" ? [v] : L2(nm, v); return l.map((k) => K(nm, t, k)); };
      const keyOf = (v) => (v === null ? "n:" : typeof v + ":" + String(v));
      const cmpV = (p, q) => { if (p === q) return 0; if (isN(p) && isN(q)) return p - q; const x = typeof p === "string" ? p : String(p), y = typeof q === "string" ? q : String(q); return x < y ? -1 : x > y ? 1 : 0; };
      const sumF = (v) => v.reduce((s, x) => s + x, 0);
      const meanF = (v) => sumF(v) / v.length;
      const var1 = (v) => { if (v.length < 2) return NaN; const m = meanF(v); return v.reduce((s, x) => s + (x - m) ** 2, 0) / (v.length - 1); };
      const quant = (v, q) => { const s = v.slice().sort((p, r) => p - r), i = (s.length - 1) * q, lo = Math.floor(i), hi = Math.ceil(i); return s[lo] + (s[hi] - s[lo]) * (i - lo); };
      const NUMAGG = { sum: (v) => sumF(v), mean: (v) => (v.length ? meanF(v) : NaN), median: (v) => (v.length ? quant(v, 0.5) : NaN), std: (v) => Math.sqrt(var1(v)), var: (v) => var1(v) };
      const aggOf = (nm, name, vals) => {
        const v = vals.filter((x) => !isNil(x));
        if (NUMAGG[name]) { const nv = v.filter(isN); if (nv.length !== v.length) throw new PlexityError("'" + nm + "': agregat '" + name + "' membutuhkan kolom angka."); return NUMAGG[name](nv); }
        if (name === "count") return v.length;
        if (name === "nunique") return new Set(v.map(keyOf)).size;
        if (name === "min" || name === "max") { if (!v.length) return null; let b = v[0]; for (const x of v) if (name === "min" ? cmpV(x, b) < 0 : cmpV(x, b) > 0) b = x; return b; }
        if (name === "first") return v.length ? v[0] : null;
        if (name === "last") return v.length ? v[v.length - 1] : null;
        throw new PlexityError("'" + nm + "': agregat '" + name + "' tidak dikenal (pilih: sum, mean, median, std, var, count, nunique, min, max, first, last).");
      };
      const mk = (pairs) => { const m = new Map(); for (const [k, v] of pairs) m.set(k, v); return m; };
      const parseCsv = (t, sep) => { const rows = []; let row = [], cur = "", q = false; for (let i = 0; i < t.length; i++) { const c = t[i]; if (q) { if (c === '"') { if (t[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; } else if (c === '"') q = true; else if (t.startsWith(sep, i)) { row.push(cur); cur = ""; i += sep.length - 1; } else if (c === "\n" || c === "\r") { if (c === "\r" && t[i + 1] === "\n") i++; row.push(cur); rows.push(row); row = []; cur = ""; } else cur += c; } if (cur !== "" || row.length) { row.push(cur); rows.push(row); } return rows; };
      const NUMRE = /^\s*-?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?\s*$/;
      const kolomStat = (nm, f) => (a) => { needN(nm, a, 2); const t = T(nm, a[0]), k = K(nm, t, a[1]); return aggOf(nm, f, t.map((r) => getv(r, k))); };
      const NP = {
        DataFrame: (a) => {
          needN("DataFrame", a, 1, 2); const d = a[0];
          if (d instanceof Map) { const ks = Array.from(d.keys()), cols = ks.map((k) => L2("DataFrame", d.get(k))); const n = cols.length ? cols[0].length : 0; if (cols.some((c) => c.length !== n)) throw new PlexityError("'DataFrame': semua kolom harus sama panjang."); return Array.from({ length: n }, (_, i) => mk(ks.map((k, j) => [k, cols[j][i]]))); }
          if (Array.isArray(d) && d.every(isRow)) return d.map((r) => new Map(r));
          if (Array.isArray(d) && a.length === 2) { const ks = L2("DataFrame", a[1]).map((k) => S2("DataFrame", k)); return d.map((r) => { L2("DataFrame", r); if (r.length !== ks.length) throw new PlexityError("'DataFrame': tiap baris harus sebanyak nama kolom."); return mk(ks.map((k, j) => [k, r[j]])); }); }
          throw new PlexityError("'DataFrame' menerima kamus berisi kolom, daftar kamus, atau daftar baris beserta nama kolom.");
        },
        columns: (a) => { needN("columns", a, 1); return colsOf(T("columns", a[0])); },
        shape: (a) => { needN("shape", a, 1); const t = T("shape", a[0]); return [t.length, colsOf(t).length]; },
        head: (a) => { needN("head", a, 1, 2); const t = T("head", a[0]), n = a.length === 2 ? posInt("head", a[1], 0, 1e9) : 5; return t.slice(0, n); },
        tail: (a) => { needN("tail", a, 1, 2); const t = T("tail", a[0]), n = a.length === 2 ? posInt("tail", a[1], 0, 1e9) : 5; return n === 0 ? [] : t.slice(-n); },
        column: (a) => { needN("column", a, 2); const t = T("column", a[0]), k = K("column", t, a[1]); return t.map((r) => getv(r, k)); },
        select: (a) => { needN("select", a, 2); const t = T("select", a[0]), ks = names("select", t, a[1]); return t.map((r) => mk(ks.map((k) => [k, getv(r, k)]))); },
        drop: (a) => { needN("drop", a, 2); const t = T("drop", a[0]), ks = new Set(names("drop", t, a[1])); return t.map((r) => mk(Array.from(r).filter(([k]) => !ks.has(k)))); },
        rename: (a) => { needN("rename", a, 2); const t = T("rename", a[0]); if (!(a[1] instanceof Map)) throw new PlexityError("'rename' membutuhkan kamus nama lama ke nama baru."); return t.map((r) => mk(Array.from(r).map(([k, v]) => [a[1].has(k) ? S2("rename", a[1].get(k)) : k, v]))); },
        assign: (a) => { needN("assign", a, 3); const t = T("assign", a[0]), k = S2("assign", a[1]); let v = a[2]; if (Array.isArray(v) && v.length !== t.length) throw new PlexityError("'assign': daftar nilai harus sama panjang dengan jumlah baris (" + t.length + ")."); return t.map((r, i) => { const m = new Map(r); m.set(k, Array.isArray(v) ? v[i] : v); return m; }); },
        query: (a) => { needN("query", a, 4); const t = T("query", a[0]), k = K("query", t, a[1]), op = S2("query", a[2]), v = a[3]; const f = { "==": (x) => keyOf(x) === keyOf(v), "!=": (x) => keyOf(x) !== keyOf(v), ">": (x) => !isNil(x) && cmpV(x, v) > 0, ">=": (x) => !isNil(x) && cmpV(x, v) >= 0, "<": (x) => !isNil(x) && cmpV(x, v) < 0, "<=": (x) => !isNil(x) && cmpV(x, v) <= 0, in: (x) => L2("query", v).some((y) => keyOf(y) === keyOf(x)), mengandung: (x) => typeof x === "string" && x.includes(S2("query", v)) }[op]; if (!f) throw new PlexityError("'query': operator '" + op + "' tidak dikenal (pakai ==, !=, >, >=, <, <=, in, mengandung)."); return t.filter((r) => f(getv(r, k))); },
        sort_values: (a) => { needN("sort_values", a, 2, 3); const t = T("sort_values", a[0]), ks = names("sort_values", t, a[1]), up = a.length === 3 ? a[2] !== false : true; return t.slice().sort((p, q) => { for (const k of ks) { const x = getv(p, k), y = getv(q, k), nx = isNil(x), ny = isNil(y); if (nx || ny) { if (nx && ny) continue; return nx ? 1 : -1; } const c = cmpV(x, y); if (c) return up ? c : -c; } return 0; }); },
        groupby: (a) => { needN("groupby", a, 3, 4); const t = T("groupby", a[0]), ks = names("groupby", t, a[1]); let vk = a[2]; const agg = S2("groupby", a[3] === undefined ? "sum" : a[3]); if (vk !== null) vk = K("groupby", t, vk); const g = new Map(); for (const r of t) { const kv = ks.map((k) => getv(r, k)); if (kv.some(isNil)) continue; const id = kv.map(keyOf).join("|"); if (!g.has(id)) g.set(id, { kv, rows: [] }); g.get(id).rows.push(r); } const gs = Array.from(g.values()).sort((p, q) => { for (let i = 0; i < ks.length; i++) { const c = cmpV(p.kv[i], q.kv[i]); if (c) return c; } return 0; }); return gs.map((x) => mk(ks.map((k, i) => [k, x.kv[i]]).concat([vk === null ? ["jumlah", x.rows.length] : [vk, aggOf("groupby", agg, x.rows.map((r) => getv(r, vk)))]]))); },
        describe: (a) => { needN("describe", a, 1); const t = T("describe", a[0]), cs = colsOf(t).filter((k) => { const v = t.map((r) => getv(r, k)).filter((x) => !isNil(x)); return v.length && v.every(isN); }); const stats = [["count", (v) => v.length], ["mean", meanF], ["std", (v) => Math.sqrt(var1(v))], ["min", (v) => Math.min(...v)], ["25%", (v) => quant(v, 0.25)], ["50%", (v) => quant(v, 0.5)], ["75%", (v) => quant(v, 0.75)], ["max", (v) => Math.max(...v)]]; return stats.map(([s, f]) => mk([["statistik", s]].concat(cs.map((k) => [k, f(t.map((r) => getv(r, k)).filter(isN))])))); },
        value_counts: (a) => { needN("value_counts", a, 1, 2); let vals, nameK = "nilai"; if (a.length === 2) { const t = T("value_counts", a[0]); nameK = K("value_counts", t, a[1]); vals = t.map((r) => getv(r, nameK)); } else vals = L2("value_counts", a[0]); const m = new Map(); for (const v of vals) { if (isNil(v)) continue; const id = keyOf(v); if (!m.has(id)) m.set(id, { v, n: 0 }); m.get(id).n++; } return Array.from(m.values()).sort((p, q) => q.n - p.n).map((x) => mk([[nameK, x.v], ["jumlah", x.n]])); },
        unique: (a) => { needN("unique", a, 2); const t = T("unique", a[0]), k = K("unique", t, a[1]), seen = new Set(), out = []; for (const r of t) { const v = getv(r, k); const id = keyOf(v); if (!seen.has(id)) { seen.add(id); out.push(v); } } return out; },
        merge: (a) => { needN("merge", a, 3, 4); const A = T("merge", a[0]), B = T("merge", a[1]), on = names("merge", A, a[2]), how = a.length === 4 ? S2("merge", a[3]) : "inner"; if (how !== "inner" && how !== "left") throw new PlexityError("'merge' mendukung how \"inner\" atau \"left\"."); for (const k of on) K("merge", B, k); const ac = colsOf(A), bc = colsOf(B), aOther = ac.filter((k) => !on.includes(k)), bOther = bc.filter((k) => !on.includes(k)); const idx = new Map(); for (const r of B) { const id = on.map((k) => keyOf(getv(r, k))).join("|"); if (!idx.has(id)) idx.set(id, []); idx.get(id).push(r); } const out = []; const an = (k) => (bOther.includes(k) && !on.includes(k) ? k + "_x" : k), bn = (k) => (aOther.includes(k) ? k + "_y" : k); for (const r of A) { const id = on.map((k) => keyOf(getv(r, k))).join("|"); let ms = idx.get(id) || []; if (!ms.length) { if (how === "inner") continue; ms = [null]; } for (const b of ms) out.push(mk(ac.map((k) => [an(k), getv(r, k)]).concat(bOther.map((k) => [bn(k), b ? getv(b, k) : null])))); } return out; },
        concat: (a) => { needN("concat", a, 1); const out = []; for (const t of L2("concat", a[0])) for (const r of T("concat", t)) out.push(new Map(r)); return out; },
        dropna: (a) => { needN("dropna", a, 1); const t = T("dropna", a[0]), cs = colsOf(t); return t.filter((r) => cs.every((k) => !isNil(getv(r, k)))); },
        fillna: (a) => { needN("fillna", a, 2); const t = T("fillna", a[0]), cs = colsOf(t); return t.map((r) => mk(cs.map((k) => [k, isNil(getv(r, k)) ? a[1] : getv(r, k)]))); },
        to_columns: (a) => { needN("to_columns", a, 1); const t = T("to_columns", a[0]); return mk(colsOf(t).map((k) => [k, t.map((r) => getv(r, k))])); },
        sum: kolomStat("sum", "sum"), mean: kolomStat("mean", "mean"), median: kolomStat("median", "median"), std: kolomStat("std", "std"), var: kolomStat("var", "var"), count: kolomStat("count", "count"), min: kolomStat("min", "min"), max: kolomStat("max", "max"), nunique: kolomStat("nunique", "nunique"),
        corr: (a) => { needN("corr", a, 3); const t = T("corr", a[0]), k1 = K("corr", t, a[1]), k2 = K("corr", t, a[2]); const p = t.map((r) => [getv(r, k1), getv(r, k2)]).filter(([x, y]) => isN(x) && isN(y)); if (p.length < 2) throw new PlexityError("'corr' membutuhkan minimal 2 pasang angka."); const mx = meanF(p.map((q) => q[0])), my = meanF(p.map((q) => q[1])); let sxy = 0, sxx = 0, syy = 0; for (const [x, y] of p) { sxy += (x - mx) * (y - my); sxx += (x - mx) ** 2; syy += (y - my) ** 2; } if (!sxx || !syy) throw new PlexityError("'corr' membutuhkan data yang bervariasi."); return sxy / Math.sqrt(sxx * syy); },
        read_csv: (a) => { needN("read_csv", a, 1, 2); const rows = parseCsv(S2("read_csv", a[0]), a.length === 2 ? S2("read_csv", a[1]) : ","); if (!rows.length) return []; const hd = rows[0].map((s) => s.trim()); return rows.slice(1).filter((r) => !(r.length === 1 && r[0] === "")).map((r) => mk(hd.map((k, j) => { const s = r[j] === undefined ? "" : r[j]; return [k, s === "" ? null : NUMRE.test(s) ? Number(s) : s]; }))); },
        to_csv: (a) => { needN("to_csv", a, 1); const t = T("to_csv", a[0]), cs = colsOf(t); const q = (v) => { if (isNil(v)) return ""; const s = toText(v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }; return [cs.map(q).join(",")].concat(t.map((r) => cs.map((k) => q(getv(r, k))).join(","))).join("\n"); },
        to_string: (a) => { needN("to_string", a, 1); const t = T("to_string", a[0]), cs = colsOf(t); if (!cs.length) return "(tabel kosong)"; const cell = (v) => (isNil(v) ? "NaN" : toText(v)); const w = cs.map((k) => Math.max(k.length, ...t.map((r) => cell(getv(r, k)).length))); const line = (vals) => vals.map((s, j) => s.padStart(w[j])).join("  "); return [line(cs)].concat(t.map((r) => line(cs.map((k) => cell(getv(r, k)))))).join("\n"); },
      };
      mod("pandxas", NP);
    }

    {
      const SQ2PI = Math.sqrt(2 * Math.PI), SQPI = Math.sqrt(Math.PI);
      const nsMod = (members) => { const w = () => { throw new PlexityError("ini adalah kumpulan fungsi, panggil isinya."); }; w.$ns = members; return w; };
      const erfPos = (x) => { let s = x, t = x; for (let n = 1; n < 300; n++) { t *= 2 * x * x / (2 * n + 1); s += t; if (t < 1e-17 * s) break; } return 2 / SQPI * Math.exp(-x * x) * s; };
      const erfcPos = (x) => { let f = x; for (let n = 80; n >= 1; n--) f = x + (n / 2) / f; return Math.exp(-x * x) / SQPI / f; };
      const erfF = (x) => { if (Number.isNaN(x)) return NaN; const s = x < 0 ? -1 : 1, ax = Math.abs(x); if (ax < 3) return s * erfPos(ax); return s * (1 - erfcPos(ax)); };
      const erfcF = (x) => { if (Number.isNaN(x)) return NaN; if (x < 0) return 2 - erfcF(-x); if (x < 3) return 1 - erfPos(x); return erfcPos(x); };
      const LG = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
      const lgam = (x) => { if (x < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * x))) - lgam(1 - x); x -= 1; let a = LG[0]; const t = x + 7.5; for (let i = 1; i < 9; i++) a += LG[i] / (x + i); return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a); };
      const gammaF = (x) => { if (Number.isInteger(x)) { if (x <= 0) return NaN; if (x <= 171) { let r = 1; for (let i = 2; i < x; i++) r *= i; return r; } return Infinity; } if (x < 0.5) return Math.PI / (Math.sin(Math.PI * x) * gammaF(1 - x)); if (x > 171.7) return Infinity; return Math.exp(lgam(x)); };
      const gser = (a, x) => { let ap = a, del = 1 / a, s = del; for (let n = 0; n < 1000; n++) { ap++; del *= x / ap; s += del; if (Math.abs(del) < Math.abs(s) * 1e-16) break; } return s * Math.exp(-x + a * Math.log(x) - lgam(a)); };
      const gcf = (a, x) => { const FP = 1e-300; let b = x + 1 - a, c = 1 / FP, d = 1 / b, h = d; for (let i = 1; i < 1000; i++) { const an = -i * (i - a); b += 2; d = an * d + b; if (Math.abs(d) < FP) d = FP; c = b + an / c; if (Math.abs(c) < FP) c = FP; d = 1 / d; const del = d * c; h *= del; if (Math.abs(del - 1) < 1e-16) break; } return Math.exp(-x + a * Math.log(x) - lgam(a)) * h; };
      const gammaP = (a, x) => { if (x <= 0) return 0; return x < a + 1 ? gser(a, x) : 1 - gcf(a, x); };
      const betacf = (a, b, x) => { const FP = 1e-300, qab = a + b, qap = a + 1, qam = a - 1; let c = 1, d = 1 - qab * x / qap; if (Math.abs(d) < FP) d = FP; d = 1 / d; let h = d; for (let m = 1; m < 1000; m++) { const m2 = 2 * m; let aa = m * (b - m) * x / ((qam + m2) * (a + m2)); d = 1 + aa * d; if (Math.abs(d) < FP) d = FP; c = 1 + aa / c; if (Math.abs(c) < FP) c = FP; d = 1 / d; h *= d * c; aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2)); d = 1 + aa * d; if (Math.abs(d) < FP) d = FP; c = 1 + aa / c; if (Math.abs(c) < FP) c = FP; d = 1 / d; const del = d * c; h *= del; if (Math.abs(del - 1) < 1e-16) break; } return h; };
      const betaI = (a, b, x) => { if (x <= 0) return 0; if (x >= 1) return 1; const bt = Math.exp(lgam(a + b) - lgam(a) - lgam(b) + a * Math.log(x) + b * Math.log(1 - x)); return x < (a + 1) / (a + b + 2) ? bt * betacf(a, b, x) / a : 1 - bt * betacf(b, a, 1 - x) / b; };
      const normCdf = (z) => 0.5 * erfcF(-z / Math.SQRT2);
      const tCdf = (x, df) => { const p = 0.5 * betaI(df / 2, 0.5, df / (df + x * x)); return x > 0 ? 1 - p : p; };
      const bisect = (f, lo, hi, p) => { for (let i = 0; i < 300; i++) { const m = (lo + hi) / 2; if (f(m) < p) lo = m; else hi = m; if (hi - lo <= 4e-16 * Math.max(1, Math.abs(m))) break; } return (lo + hi) / 2; };
      const vec = (nm, x) => { if (!Array.isArray(x) || !x.length || !x.every((v) => typeof v === "number" && !Number.isNaN(v))) throw new PlexityError("'" + nm + "' membutuhkan daftar angka yang tidak kosong."); return x; };
      const pair = (nm, x, y) => { const a = vec(nm, x), b = vec(nm, y); if (a.length !== b.length) throw new PlexityError("'" + nm + "' membutuhkan dua daftar sama panjang."); return [a, b]; };
      const mean = (v) => v.reduce((s, x) => s + x, 0) / v.length;
      const ss = (v, m) => v.reduce((s, x) => s + (x - m) ** 2, 0);
      const sd1 = (nm, v) => { if (v.length < 2) throw new PlexityError("'" + nm + "' membutuhkan minimal 2 data."); return Math.sqrt(ss(v, mean(v)) / (v.length - 1)); };
      const pTwo = (t, df) => betaI(df / 2, 0.5, df / (df + t * t));
      const ranks = (v) => { const idx = v.map((x, i) => [x, i]).sort((p, q) => p[0] - q[0]), r = new Array(v.length); let i = 0; while (i < idx.length) { let j = i; while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++; const rk = (i + j) / 2 + 1; for (let k = i; k <= j; k++) r[idx[k][1]] = rk; i = j + 1; } return r; };
      const pearson = (nm, x, y) => { const mx = mean(x), my = mean(y); let sxy = 0, sxx = 0, syy = 0; for (let i = 0; i < x.length; i++) { sxy += (x[i] - mx) * (y[i] - my); sxx += (x[i] - mx) ** 2; syy += (y[i] - my) ** 2; } if (!sxx || !syy) throw new PlexityError("'" + nm + "' membutuhkan data yang bervariasi."); return Math.max(-1, Math.min(1, sxy / Math.sqrt(sxx * syy))); };
      const rP = (nm, r, n) => { if (n < 3) return NaN; if (Math.abs(r) === 1) return 0; const df = n - 2, t = r * Math.sqrt(df / (1 - r * r)); return pTwo(t, df); };
      const combF = (n, k) => { if (k < 0 || k > n) return 0; k = Math.min(k, n - k); let c = 1; for (let i = 1; i <= k; i++) c = c * (n - k + i) / i; return Math.round(c); };
      const fnum = async (nm, f, x) => callNum(nm, f, x);
      const brent = async (nm, f, a, b) => { let fa = await fnum(nm, f, a), fb = await fnum(nm, f, b); if (fa * fb > 0) throw new PlexityError("'" + nm + "': f(a) dan f(b) harus berbeda tanda."); let c = b, fc = fb, d = 0, e = 0; for (let it = 0; it < 300; it++) { if ((fb > 0 && fc > 0) || (fb < 0 && fc < 0)) { c = a; fc = fa; d = b - a; e = d; } if (Math.abs(fc) < Math.abs(fb)) { a = b; b = c; c = a; fa = fb; fb = fc; fc = fa; } const tol = 2 * 2.2e-16 * Math.abs(b) + 1e-13, xm = 0.5 * (c - b); if (Math.abs(xm) <= tol || fb === 0) return b; if (Math.abs(e) >= tol && Math.abs(fa) > Math.abs(fb)) { const s = fb / fa; let p, q; if (a === c) { p = 2 * xm * s; q = 1 - s; } else { const qq = fa / fc, r = fb / fc; p = s * (2 * xm * qq * (qq - r) - (b - a) * (r - 1)); q = (qq - 1) * (r - 1) * (s - 1); } if (p > 0) q = -q; p = Math.abs(p); if (2 * p < Math.min(3 * xm * q - Math.abs(tol * q), Math.abs(e * q))) { e = d; d = p / q; } else { d = xm; e = d; } } else { d = xm; e = d; } a = b; fa = fb; b += Math.abs(d) > tol ? d : (xm > 0 ? tol : -tol); fb = await fnum(nm, f, b); } throw new PlexityError("'" + nm + "' tidak konvergen."); };
      const NP_DONE = null;
      mod("scipxy", {
        integrate: nsMod({
          quad: async (a) => { needN("quad", a, 3); const f = fnArg("quad", a[0]); const lo = N2("quad", a[1]), hi = N2("quad", a[2]); if (!Number.isFinite(lo) || !Number.isFinite(hi)) throw new PlexityError("'quad' mendukung batas yang berhingga saja."); if (lo === hi) return [0, 0]; let calls = 0; const ev = async (x) => { if (++calls > 200000) throw new PlexityError("'quad' terlalu banyak evaluasi (fungsi mungkin tidak mulus)."); return callNum("quad", f, x); }; const simp = (fa, fm, fb, h) => h / 6 * (fa + 4 * fm + fb); let errSum = 0; const rec = async (x0, x1, f0, fm, f1, whole, tol, depth) => { const m = (x0 + x1) / 2, lm = (x0 + m) / 2, rm = (m + x1) / 2; const flm = await ev(lm), frm = await ev(rm); const left = simp(f0, flm, fm, m - x0), right = simp(fm, frm, f1, x1 - m), d = left + right - whole; if (depth <= 0 || Math.abs(d) <= 15 * tol) { errSum += Math.abs(d) / 15; return left + right + d / 15; } return (await rec(x0, m, f0, flm, fm, left, tol / 2, depth - 1)) + (await rec(m, x1, fm, frm, f1, right, tol / 2, depth - 1)); }; const n0 = 8, h0 = (hi - lo) / n0; let total = 0; const xs = Array.from({ length: n0 + 1 }, (_, i) => lo + i * h0); const fs = []; for (const x of xs) fs.push(await ev(x)); for (let i = 0; i < n0; i++) { const mid = await ev((xs[i] + xs[i + 1]) / 2); total += await rec(xs[i], xs[i + 1], fs[i], mid, fs[i + 1], simp(fs[i], mid, fs[i + 1], h0), 1e-13 / n0 * Math.max(1, Math.abs(fs[i])), 40); } return [total, errSum]; },
          trapezoid: (a) => { needN("trapezoid", a, 1, 2); const y = vec("trapezoid", a[0]); const x = a.length === 2 ? vec("trapezoid", a[1]) : y.map((_, i) => i); if (x.length !== y.length) throw new PlexityError("'trapezoid' membutuhkan x dan y sama panjang."); let s = 0; for (let i = 1; i < y.length; i++) s += (x[i] - x[i - 1]) * (y[i] + y[i - 1]) / 2; return s; },
          simpson: (a) => { needN("simpson", a, 1, 2); const y = vec("simpson", a[0]), h = a.length === 2 ? N2("simpson", a[1]) : 1, n = y.length; if (n < 3) { return n === 2 ? h * (y[0] + y[1]) / 2 : 0; } const m = n % 2 === 1 ? n : n - 1; let s = y[0] + y[m - 1]; for (let i = 1; i < m - 1; i++) s += (i % 2 ? 4 : 2) * y[i]; let r = s * h / 3; if (n % 2 === 0) r += h * (5 / 12 * y[n - 1] + 2 / 3 * y[n - 2] - 1 / 12 * y[n - 3]); return r; },
        }),
        optimize: nsMod({
          brentq: async (a) => { needN("brentq", a, 3); return brent("brentq", fnArg("brentq", a[0]), N2("brentq", a[1]), N2("brentq", a[2])); },
          newton: async (a) => { needN("newton", a, 2, 3); const f = fnArg("newton", a[0]); let x0 = N2("newton", a[1]), x1 = x0 * (1 + 1e-4) + (x0 >= 0 ? 1e-4 : -1e-4), f0 = await fnum("newton", f, x0), f1 = await fnum("newton", f, x1); for (let i = 0; i < 100; i++) { if (f1 === f0) { if (f1 === 0) return x1; throw new PlexityError("'newton' berhenti: kemiringan nol."); } const x2 = x1 - f1 * (x1 - x0) / (f1 - f0); if (Math.abs(x2 - x1) <= 1e-13 * Math.max(1, Math.abs(x2))) return x2; x0 = x1; f0 = f1; x1 = x2; f1 = await fnum("newton", f, x1); } throw new PlexityError("'newton' tidak konvergen dalam 100 langkah."); },
          minimize_scalar: async (a) => { needN("minimize_scalar", a, 3); const f = fnArg("minimize_scalar", a[0]); let lo = N2("minimize_scalar", a[1]), hi = N2("minimize_scalar", a[2]); if (!(lo < hi)) throw new PlexityError("'minimize_scalar' membutuhkan batas bawah < batas atas."); const gr = (Math.sqrt(5) - 1) / 2; let c = hi - gr * (hi - lo), d = lo + gr * (hi - lo), fc = await fnum("minimize_scalar", f, c), fd = await fnum("minimize_scalar", f, d); for (let i = 0; i < 200 && hi - lo > 1e-11; i++) { if (fc < fd) { hi = d; d = c; fd = fc; c = hi - gr * (hi - lo); fc = await fnum("minimize_scalar", f, c); } else { lo = c; c = d; fc = fd; d = lo + gr * (hi - lo); fd = await fnum("minimize_scalar", f, d); } } const x = (lo + hi) / 2; return M2({ x, fun: await fnum("minimize_scalar", f, x) }); },
          minimize: async (a) => { needN("minimize", a, 2); const f = fnArg("minimize", a[0]); const x0 = vec("minimize", a[1]), n = x0.length; const F = async (p) => { const v = await I.callValue(f, [p.slice()], null); if (typeof v !== "number" || Number.isNaN(v)) throw new PlexityError("fungsi untuk 'minimize' harus mengembalikan angka."); return v; }; let sim = [x0.slice()]; for (let i = 0; i < n; i++) { const p = x0.slice(); p[i] = p[i] !== 0 ? p[i] * 1.05 : 0.00025; sim.push(p); } let fv = []; for (const p of sim) fv.push(await F(p)); for (let it = 0; it < 2000 * n; it++) { const ord = fv.map((v, i) => i).sort((p, q) => fv[p] - fv[q]); sim = ord.map((i) => sim[i]); fv = ord.map((i) => fv[i]); if (Math.max(...sim.slice(1).map((p) => Math.max(...p.map((v, j) => Math.abs(v - sim[0][j]))))) <= 1e-10 && Math.abs(fv[n] - fv[0]) <= 1e-12) break; const cen = sim[0].map((_, j) => sim.slice(0, n).reduce((s, p) => s + p[j], 0) / n); const pt = (t) => cen.map((c, j) => c + t * (sim[n][j] - c)); const xr = pt(-1), fr = await F(xr); if (fr < fv[0]) { const xe = pt(-2), fe = await F(xe); if (fe < fr) { sim[n] = xe; fv[n] = fe; } else { sim[n] = xr; fv[n] = fr; } } else if (fr < fv[n - 1]) { sim[n] = xr; fv[n] = fr; } else { const xc = fr < fv[n] ? pt(-0.5) : pt(0.5), fcn = await F(xc); if (fcn < Math.min(fr, fv[n])) { sim[n] = xc; fv[n] = fcn; } else { for (let i = 1; i <= n; i++) { sim[i] = sim[0].map((v, j) => v + 0.5 * (sim[i][j] - v)); fv[i] = await F(sim[i]); } } } } let bi = 0; for (let i = 1; i <= n; i++) if (fv[i] < fv[bi]) bi = i; return M2({ x: sim[bi], fun: fv[bi] }); },
        }),
        stats: nsMod({
          norm_pdf: (a) => { needN("norm_pdf", a, 1, 3); const x = N2("norm_pdf", a[0]), mu = a.length > 1 ? N2("norm_pdf", a[1]) : 0, s = a.length > 2 ? N2("norm_pdf", a[2]) : 1; if (s <= 0) throw new PlexityError("'norm_pdf' membutuhkan sigma > 0."); const z = (x - mu) / s; return Math.exp(-z * z / 2) / (s * SQ2PI); },
          norm_cdf: (a) => { needN("norm_cdf", a, 1, 3); const x = N2("norm_cdf", a[0]), mu = a.length > 1 ? N2("norm_cdf", a[1]) : 0, s = a.length > 2 ? N2("norm_cdf", a[2]) : 1; if (s <= 0) throw new PlexityError("'norm_cdf' membutuhkan sigma > 0."); return normCdf((x - mu) / s); },
          norm_ppf: (a) => { needN("norm_ppf", a, 1, 3); const p = N2("norm_ppf", a[0]), mu = a.length > 1 ? N2("norm_ppf", a[1]) : 0, s = a.length > 2 ? N2("norm_ppf", a[2]) : 1; if (p < 0 || p > 1) throw new PlexityError("'norm_ppf' membutuhkan peluang 0 sampai 1."); if (s <= 0) throw new PlexityError("'norm_ppf' membutuhkan sigma > 0."); if (p === 0) return -Infinity; if (p === 1) return Infinity; return mu + s * bisect(normCdf, -40, 40, p); },
          t_cdf: (a) => { needN("t_cdf", a, 2); const df = N2("t_cdf", a[1]); if (df <= 0) throw new PlexityError("'t_cdf' membutuhkan df > 0."); return tCdf(N2("t_cdf", a[0]), df); },
          t_ppf: (a) => { needN("t_ppf", a, 2); const p = N2("t_ppf", a[0]), df = N2("t_ppf", a[1]); if (p <= 0 || p >= 1 || df <= 0) throw new PlexityError("'t_ppf' membutuhkan 0 < p < 1 dan df > 0."); return bisect((x) => tCdf(x, df), -1e9, 1e9, p); },
          chi2_cdf: (a) => { needN("chi2_cdf", a, 2); const df = N2("chi2_cdf", a[1]); if (df <= 0) throw new PlexityError("'chi2_cdf' membutuhkan df > 0."); return gammaP(df / 2, N2("chi2_cdf", a[0]) / 2); },
          binom_pmf: (a) => { needN("binom_pmf", a, 3); const k = Z2("binom_pmf", a[0]), n = posInt("binom_pmf", a[1], 0, 1e6), p = N2("binom_pmf", a[2]); if (p < 0 || p > 1) throw new PlexityError("'binom_pmf' membutuhkan p 0 sampai 1."); if (k < 0 || k > n) return 0; return Math.exp(lgam(n + 1) - lgam(k + 1) - lgam(n - k + 1) + (k ? k * Math.log(p) : 0) + (n - k ? (n - k) * Math.log1p(-p) : 0)); },
          binom_cdf: (a) => { needN("binom_cdf", a, 3); const k = Z2("binom_cdf", a[0]), n = posInt("binom_cdf", a[1], 0, 1e6), p = N2("binom_cdf", a[2]); if (p < 0 || p > 1) throw new PlexityError("'binom_cdf' membutuhkan p 0 sampai 1."); if (k < 0) return 0; if (k >= n) return 1; return betaI(n - k, k + 1, 1 - p); },
          poisson_pmf: (a) => { needN("poisson_pmf", a, 2); const k = Z2("poisson_pmf", a[0]), mu = N2("poisson_pmf", a[1]); if (mu < 0) throw new PlexityError("'poisson_pmf' membutuhkan mu >= 0."); if (k < 0) return 0; if (mu === 0) return k === 0 ? 1 : 0; return Math.exp(k * Math.log(mu) - mu - lgam(k + 1)); },
          poisson_cdf: (a) => { needN("poisson_cdf", a, 2); const k = Z2("poisson_cdf", a[0]), mu = N2("poisson_cdf", a[1]); if (mu < 0) throw new PlexityError("'poisson_cdf' membutuhkan mu >= 0."); if (k < 0) return 0; if (mu === 0) return 1; return 1 - gammaP(k + 1, mu); },
          zscore: (a) => { needN("zscore", a, 1); const v = vec("zscore", a[0]), m = mean(v), s = Math.sqrt(ss(v, m) / v.length); if (!s) throw new PlexityError("'zscore' membutuhkan data yang bervariasi."); return v.map((x) => (x - m) / s); },
          skew: (a) => { needN("skew", a, 1); const v = vec("skew", a[0]), m = mean(v), m2 = ss(v, m) / v.length, m3 = v.reduce((s, x) => s + (x - m) ** 3, 0) / v.length; if (!m2) throw new PlexityError("'skew' membutuhkan data yang bervariasi."); return m3 / Math.pow(m2, 1.5); },
          kurtosis: (a) => { needN("kurtosis", a, 1); const v = vec("kurtosis", a[0]), m = mean(v), m2 = ss(v, m) / v.length, m4 = v.reduce((s, x) => s + (x - m) ** 4, 0) / v.length; if (!m2) throw new PlexityError("'kurtosis' membutuhkan data yang bervariasi."); return m4 / (m2 * m2) - 3; },
          sem: (a) => { needN("sem", a, 1); const v = vec("sem", a[0]); return sd1("sem", v) / Math.sqrt(v.length); },
          pearsonr: (a) => { needN("pearsonr", a, 2); const [x, y] = pair("pearsonr", a[0], a[1]); if (x.length < 2) throw new PlexityError("'pearsonr' membutuhkan minimal 2 pasang data."); const r = pearson("pearsonr", x, y); return [r, rP("pearsonr", r, x.length)]; },
          spearmanr: (a) => { needN("spearmanr", a, 2); const [x, y] = pair("spearmanr", a[0], a[1]); if (x.length < 2) throw new PlexityError("'spearmanr' membutuhkan minimal 2 pasang data."); const r = pearson("spearmanr", ranks(x), ranks(y)); return [r, rP("spearmanr", r, x.length)]; },
          linregress: (a) => { needN("linregress", a, 2); const [x, y] = pair("linregress", a[0], a[1]); const n = x.length; if (n < 2) throw new PlexityError("'linregress' membutuhkan minimal 2 pasang data."); const mx = mean(x), my = mean(y); let sxy = 0, sxx = 0, syy = 0; for (let i = 0; i < n; i++) { sxy += (x[i] - mx) * (y[i] - my); sxx += (x[i] - mx) ** 2; syy += (y[i] - my) ** 2; } if (!sxx) throw new PlexityError("'linregress' membutuhkan nilai x yang tidak semuanya sama."); const slope = sxy / sxx, icpt = my - slope * mx, r = syy ? Math.max(-1, Math.min(1, sxy / Math.sqrt(sxx * syy))) : 0; const p = rP("linregress", r, n); const se = n > 2 ? Math.sqrt(Math.max(0, (1 - r * r) * syy / sxx / (n - 2))) : NaN; return M2({ slope, intercept: icpt, r, p, stderr: se }); },
          ttest_1samp: (a) => { needN("ttest_1samp", a, 2); const v = vec("ttest_1samp", a[0]), mu = N2("ttest_1samp", a[1]), n = v.length, sd = sd1("ttest_1samp", v); if (!sd) throw new PlexityError("'ttest_1samp' membutuhkan data yang bervariasi."); const t = (mean(v) - mu) / (sd / Math.sqrt(n)); return [t, pTwo(t, n - 1)]; },
          ttest_ind: (a) => { needN("ttest_ind", a, 2, 3); const x = vec("ttest_ind", a[0]), y = vec("ttest_ind", a[1]), eq = a.length === 3 ? a[2] !== false : true; const n1 = x.length, n2 = y.length; if (n1 < 2 || n2 < 2) throw new PlexityError("'ttest_ind' membutuhkan minimal 2 data per kelompok."); const m1 = mean(x), m2 = mean(y), v1 = ss(x, m1) / (n1 - 1), v2 = ss(y, m2) / (n2 - 1); let t, df; if (eq) { df = n1 + n2 - 2; const sp = ((n1 - 1) * v1 + (n2 - 1) * v2) / df; t = (m1 - m2) / Math.sqrt(sp * (1 / n1 + 1 / n2)); } else { const a1 = v1 / n1, a2 = v2 / n2; t = (m1 - m2) / Math.sqrt(a1 + a2); df = (a1 + a2) ** 2 / (a1 * a1 / (n1 - 1) + a2 * a2 / (n2 - 1)); } if (!Number.isFinite(t)) throw new PlexityError("'ttest_ind' membutuhkan data yang bervariasi."); return [t, pTwo(t, df)]; },
        }),
        special: nsMod({
          gamma: (a) => { needN("gamma", a, 1); return gammaF(N2("gamma", a[0])); },
          gammaln: (a) => { needN("gammaln", a, 1); const x = N2("gammaln", a[0]); if (x <= 0 && Number.isInteger(x)) return Infinity; return lgam(x) > -Infinity && x > 0 ? (Number.isInteger(x) && x <= 171 ? Math.log(gammaF(x)) : lgam(x)) : Math.log(Math.abs(gammaF(x))); },
          beta: (a) => { needN("beta", a, 2); const p = N2("beta", a[0]), q = N2("beta", a[1]); if (p <= 0 || q <= 0) throw new PlexityError("'beta' membutuhkan argumen > 0."); return Math.exp(lgam(p) + lgam(q) - lgam(p + q)); },
          erf: (a) => { needN("erf", a, 1); return erfF(N2("erf", a[0])); },
          erfc: (a) => { needN("erfc", a, 1); return erfcF(N2("erfc", a[0])); },
          gammainc: (a) => { needN("gammainc", a, 2); const p = N2("gammainc", a[0]), x = N2("gammainc", a[1]); if (p <= 0 || x < 0) throw new PlexityError("'gammainc' membutuhkan a > 0 dan x >= 0."); return gammaP(p, x); },
          betainc: (a) => { needN("betainc", a, 3); const p = N2("betainc", a[0]), q = N2("betainc", a[1]), x = N2("betainc", a[2]); if (p <= 0 || q <= 0 || x < 0 || x > 1) throw new PlexityError("'betainc' membutuhkan a, b > 0 dan 0 <= x <= 1."); return betaI(p, q, x); },
          comb: (a) => { needN("comb", a, 2); return combF(posInt("comb", a[0], 0, 1e6), posInt("comb", a[1], 0, 1e6)); },
          perm: (a) => { needN("perm", a, 2); const n = posInt("perm", a[0], 0, 1e6), k = posInt("perm", a[1], 0, 1e6); if (k > n) return 0; let r = 1; for (let i = 0; i < k; i++) r *= n - i; return r; },
          factorial: (a) => { needN("factorial", a, 1); const n = posInt("factorial", a[0], 0, 170); let r = 1; for (let i = 2; i <= n; i++) r *= i; return r; },
          expit: (a) => { needN("expit", a, 1); const x = N2("expit", a[0]); return 1 / (1 + Math.exp(-x)); },
          logit: (a) => { needN("logit", a, 1); const p = N2("logit", a[0]); if (p <= 0 || p >= 1) throw new PlexityError("'logit' membutuhkan 0 < p < 1."); return Math.log(p / (1 - p)); },
        }),
      });
    }

    {
      const PREC = 28;
      const bAbs = (x) => (x < 0n ? -x : x);
      const p10 = (n) => 10n ** BigInt(n);
      const nd = (x) => (x === 0n ? 1 : bAbs(x).toString().length);
      const parseD = (nm, v) => {
        let s;
        if (typeof v === "number") { if (!Number.isFinite(v)) throw new PlexityError("'" + nm + "' tidak menerima angka tak hingga atau NaN."); s = String(v); }
        else if (typeof v === "string") s = v.trim();
        else throw new PlexityError("'" + nm + "' membutuhkan teks angka (misalnya \"0.1\") atau angka.");
        const m = /^([+-]?)(\d+\.?\d*|\.\d+)(?:[eE]([+-]?\d+))?$/.exec(s);
        if (!m) throw new PlexityError("'" + nm + "': \"" + s + "\" bukan angka desimal yang valid.");
        let [, sg, body, ex] = m; let e = ex ? parseInt(ex, 10) : 0; const dot = body.indexOf(".");
        if (dot >= 0) { e -= body.length - dot - 1; body = body.replace(".", ""); }
        let n = BigInt(body); if (sg === "-") n = -n;
        return { n, e };
      };
      const divRound = (n, d, mode) => {
        const neg = (n < 0n) !== (d < 0n), an = bAbs(n), ad = bAbs(d); let q = an / ad; const r = an % ad;
        if (r !== 0n) {
          const twice = r * 2n; let up;
          if (mode === "potong") up = false; else if (mode === "lantai") up = neg; else if (mode === "langit") up = !neg;
          else if (twice > ad) up = true; else if (twice < ad) up = false; else up = mode === "atas" ? true : (q % 2n === 1n);
          if (up) q += 1n;
        }
        return neg ? -q : q;
      };
      const fit = (d, prec, mode) => { const len = nd(d.n); if (len <= prec) return d; const cut = len - prec; let n = divRound(d.n, p10(cut), mode || "genap"); let e = d.e + cut; if (nd(n) > prec) { n = divRound(n, 10n, mode || "genap"); e += 1; } return { n, e }; };
      const align = (a, b) => { const e = Math.min(a.e, b.e); return [a.n * p10(a.e - e), b.n * p10(b.e - e), e]; };
      const fmt = (d) => { const neg = d.n < 0n; const s = bAbs(d.n).toString(); let out; if (d.e >= 0) out = s + (d.n === 0n ? "" : "0".repeat(d.e)); else { const k = -d.e; if (s.length > k) out = s.slice(0, s.length - k) + "." + s.slice(s.length - k); else out = "0." + "0".repeat(k - s.length) + s; } return (neg ? "-" : "") + out; };
      const two = (nm, a) => { needN(nm, a, 2); return [parseD(nm, a[0]), parseD(nm, a[1])]; };
      const D = (nm, x) => parseD(nm, x);
      const cmpD = (a, b) => { const [x, y] = align(a, b); return x < y ? -1 : x > y ? 1 : 0; };
      const normD = (d) => { if (d.n === 0n) return { n: 0n, e: 0 }; let { n, e } = d; while (n % 10n === 0n) { n /= 10n; e++; } return { n, e }; };
      const mulD = (a, b) => fit({ n: a.n * b.n, e: a.e + b.e }, PREC);
      const divD = (nm, a, b, prec) => {
        if (b.n === 0n) throw new PlexityError("'" + nm + "': pembagian dengan nol.");
        if (a.n === 0n) return { n: 0n, e: Math.max(Math.min(a.e - b.e, 999999), -999999) };
        const ideal = a.e - b.e; const shift = Math.max(0, prec + 3 + nd(b.n) - nd(a.n));
        const num = a.n * p10(shift); const q = num / b.n, r = num % b.n;
        let res;
        if (r === 0n) { res = { n: q, e: ideal - shift }; res = fit(res, prec); while (res.e < ideal && res.n % 10n === 0n) { res.n /= 10n; res.e++; } return res; }
        const sticky = (bAbs(q) * 10n + 1n) * (q < 0n || (q === 0n && (a.n < 0n) !== (b.n < 0n)) ? -1n : 1n);
        res = fit({ n: sticky, e: ideal - shift - 1 }, prec); return res;
      };
      const quant = (nm, d, places, mode) => { const e = -places; if (d.e >= e) { return { n: d.n * p10(d.e - e), e }; } const n = divRound(d.n, p10(e - d.e), mode); return { n, e }; };
      const MODES = ["genap", "atas", "potong", "lantai", "langit"];
      const sqrtD = (nm, a, prec) => {
        if (a.n < 0n) throw new PlexityError("'" + nm + "' tidak menerima bilangan negatif.");
        if (a.n === 0n) return { n: 0n, e: Math.trunc(a.e / 2) };
        let n = a.n, e = a.e; if (e % 2 !== 0) { n *= 10n; e -= 1; }
        const idealE = e / 2; const shift = Math.max(0, 2 * (prec + 2) - nd(n) + 1); const sh2 = shift + (shift % 2); const big = n * p10(sh2);
        let x = BigInt(Math.floor(Math.sqrt(Number(big > 10n ** 300n ? 1n : big)))) || 1n; if (big > 10n ** 300n) x = 10n ** BigInt(Math.ceil(big.toString().length / 2));
        for (let i = 0; i < 2000; i++) { const y = (x + big / x) / 2n; if (bAbs(y - x) <= 1n) { x = y; break; } x = y; }
        while (x * x > big) x -= 1n; while ((x + 1n) * (x + 1n) <= big) x += 1n;
        const exact = x * x === big; const eRes = idealE - sh2 / 2;
        if (exact) { let r = fit({ n: x, e: eRes }, prec); while (r.e < idealE && r.n % 10n === 0n) { r.n /= 10n; r.e++; } return r; }
        return fit({ n: x * 10n + 1n, e: eRes - 1 }, prec);
      };
      const precArg = (nm, a, i) => (a.length > i && a[i] !== null ? posInt(nm, a[i], 1, 200) : PREC);
      mod("decxmal", {
        tambah: (a) => { const [x, y] = two("tambah", a); const [p, q, e] = align(x, y); return fmt(fit({ n: p + q, e }, PREC)); },
        kurang: (a) => { const [x, y] = two("kurang", a); const [p, q, e] = align(x, y); return fmt(fit({ n: p - q, e }, PREC)); },
        kali: (a) => { const [x, y] = two("kali", a); return fmt(mulD(x, y)); },
        bagi: (a) => { needN("bagi", a, 2, 3); return fmt(divD("bagi", D("bagi", a[0]), D("bagi", a[1]), precArg("bagi", a, 2))); },
        bagi_bulat: (a) => { const [x, y] = two("bagi_bulat", a); if (y.n === 0n) throw new PlexityError("'bagi_bulat': pembagian dengan nol."); const [p, q] = align(x, y); return fmt({ n: p / q, e: 0 }); },
        sisa: (a) => { const [x, y] = two("sisa", a); if (y.n === 0n) throw new PlexityError("'sisa': pembagian dengan nol."); const [p, q, e] = align(x, y); return fmt({ n: p % q, e }); },
        pangkat: (a) => { needN("pangkat", a, 2); const x = D("pangkat", a[0]), n = Z2("pangkat", a[1]); if (n < 0 || n > 10000) throw new PlexityError("'pangkat' membutuhkan pangkat bulat 0 sampai 10000."); let r = { n: 1n, e: 0 }; for (let i = 0; i < n; i++) r = mulD(r, x); return fmt(r); },
        akar: (a) => { needN("akar", a, 1, 2); return fmt(sqrtD("akar", D("akar", a[0]), precArg("akar", a, 1))); },
        mutlak: (a) => { needN("mutlak", a, 1); const x = D("mutlak", a[0]); return fmt({ n: bAbs(x.n), e: x.e }); },
        negatif: (a) => { needN("negatif", a, 1); const x = D("negatif", a[0]); return fmt({ n: -x.n, e: x.e }); },
        bulatkan: (a) => { needN("bulatkan", a, 1, 3); const x = D("bulatkan", a[0]), places = a.length > 1 ? Z2("bulatkan", a[1]) : 0, mode = a.length > 2 ? S2("bulatkan", a[2]) : "genap"; if (!MODES.includes(mode)) throw new PlexityError("'bulatkan': mode '" + mode + "' tidak dikenal (pilih: " + MODES.join(", ") + ")."); if (Math.abs(places) > 1000) throw new PlexityError("'bulatkan' membatasi desimal sampai 1000."); return fmt(quant("bulatkan", x, places, mode)); },
        normalisasi: (a) => { needN("normalisasi", a, 1); return fmt(normD(D("normalisasi", a[0]))); },
        bandingkan: (a) => { const [x, y] = two("bandingkan", a); return cmpD(x, y); },
        maks: (a) => { needN("maks", a, 1); const v = L2("maks", a[0]).map((x) => D("maks", x)); if (!v.length) throw new PlexityError("'maks' membutuhkan daftar tidak kosong."); return fmt(v.reduce((p, q) => (cmpD(q, p) > 0 ? q : p))); },
        min: (a) => { needN("min", a, 1); const v = L2("min", a[0]).map((x) => D("min", x)); if (!v.length) throw new PlexityError("'min' membutuhkan daftar tidak kosong."); return fmt(v.reduce((p, q) => (cmpD(q, p) < 0 ? q : p))); },
        jumlah: (a) => { needN("jumlah", a, 1); let r = { n: 0n, e: 0 }; for (const x of L2("jumlah", a[0])) { const [p, q, e] = align(r, D("jumlah", x)); r = fit({ n: p + q, e }, PREC); } return fmt(r); },
        rata: (a) => { needN("rata", a, 1); const l = L2("rata", a[0]); if (!l.length) throw new PlexityError("'rata' membutuhkan daftar tidak kosong."); let r = { n: 0n, e: 0 }; for (const x of l) { const [p, q, e] = align(r, D("rata", x)); r = fit({ n: p + q, e }, PREC); } return fmt(divD("rata", r, { n: BigInt(l.length), e: 0 }, PREC)); },
        ke_angka: (a) => { needN("ke_angka", a, 1); return Number(fmt(D("ke_angka", a[0]))); },
      });
    }

    {
      const asSeq = (nm, v) => { if (typeof v === "string") return Array.from(v); if (Array.isArray(v)) return v; throw new PlexityError("'" + nm + "' membutuhkan teks atau daftar."); };
      const ek = (x) => (typeof x === "string" ? "s" + x : typeof x + ":" + String(x));
      const matcher = (a, b) => {
        const la = a.length, lb = b.length, ka = a.map(ek), kb = b.map(ek);
        const b2j = new Map();
        kb.forEach((k, j) => { if (!b2j.has(k)) b2j.set(k, []); b2j.get(k).push(j); });
        if (lb >= 200) { const ntest = Math.floor(lb / 100) + 1; for (const [k, v] of Array.from(b2j)) if (v.length > ntest) b2j.delete(k); }
        const longest = (alo, ahi, blo, bhi) => {
          let besti = alo, bestj = blo, bestsize = 0, j2len = new Map();
          for (let i = alo; i < ahi; i++) {
            const nj = new Map(); const js = b2j.get(ka[i]) || [];
            for (const j of js) { if (j < blo) continue; if (j >= bhi) break; const k = (j2len.get(j - 1) || 0) + 1; nj.set(j, k); if (k > bestsize) { besti = i - k + 1; bestj = j - k + 1; bestsize = k; } }
            j2len = nj;
          }
          while (besti > alo && bestj > blo && ka[besti - 1] === kb[bestj - 1]) { besti--; bestj--; bestsize++; }
          while (besti + bestsize < ahi && bestj + bestsize < bhi && ka[besti + bestsize] === kb[bestj + bestsize]) bestsize++;
          return [besti, bestj, bestsize];
        };
        const q = [[0, la, 0, lb]], blocks = [];
        while (q.length) { const [alo, ahi, blo, bhi] = q.pop(); const [i, j, k] = longest(alo, ahi, blo, bhi); if (k) { blocks.push([i, j, k]); if (alo < i && blo < j) q.push([alo, i, blo, j]); if (i + k < ahi && j + k < bhi) q.push([i + k, ahi, j + k, bhi]); } }
        blocks.sort((x, y) => x[0] - y[0] || x[1] - y[1] || x[2] - y[2]);
        const merged = []; let i1 = 0, j1 = 0, k1 = 0;
        for (const [i2, j2, k2] of blocks) { if (i1 + k1 === i2 && j1 + k1 === j2) k1 += k2; else { if (k1) merged.push([i1, j1, k1]); i1 = i2; j1 = j2; k1 = k2; } }
        if (k1) merged.push([i1, j1, k1]);
        merged.push([la, lb, 0]);
        return merged;
      };
      const ratioOf = (a, b) => { const t = a.length + b.length; if (!t) return 1; return 2 * matcher(a, b).reduce((s, x) => s + x[2], 0) / t; };
      const opcodes = (a, b) => { const out = []; let i = 0, j = 0; for (const [ai, bj, size] of matcher(a, b)) { let tag = ""; if (i < ai && j < bj) tag = "replace"; else if (i < ai) tag = "delete"; else if (j < bj) tag = "insert"; if (tag) out.push([tag, i, ai, j, bj]); i = ai + size; j = bj + size; if (size) out.push(["equal", ai, i, bj, j]); } return out; };
      mod("difflxib", {
        rasio: (a) => { needN("rasio", a, 2); return ratioOf(asSeq("rasio", a[0]), asSeq("rasio", a[1])); },
        blok_cocok: (a) => { needN("blok_cocok", a, 2); return matcher(asSeq("blok_cocok", a[0]), asSeq("blok_cocok", a[1])); },
        opcodes: (a) => { needN("opcodes", a, 2); return opcodes(asSeq("opcodes", a[0]), asSeq("opcodes", a[1])); },
        mirip_terdekat: (a) => { needN("mirip_terdekat", a, 2, 4); const w = Array.from(S2("mirip_terdekat", a[0])), n = a.length > 2 && a[2] !== null ? posInt("mirip_terdekat", a[2], 1, 1000) : 3, cut = a.length > 3 && a[3] !== null ? N2("mirip_terdekat", a[3]) : 0.6; if (cut < 0 || cut > 1) throw new PlexityError("'mirip_terdekat' membutuhkan cutoff 0 sampai 1."); const res = []; for (const x of L2("mirip_terdekat", a[1])) { const s = ratioOf(Array.from(S2("mirip_terdekat", x)), w); if (s >= cut) res.push([s, x]); } res.sort((p, q) => q[0] - p[0] || (p[1] < q[1] ? 1 : p[1] > q[1] ? -1 : 0)); return res.slice(0, n).map((p) => p[1]); },
        selisih_baris: (a) => { needN("selisih_baris", a, 2); const x = L2("selisih_baris", a[0]).map((v) => S2("selisih_baris", v)), y = L2("selisih_baris", a[1]).map((v) => S2("selisih_baris", v)); const out = []; for (const [tag, i1, i2, j1, j2] of opcodes(x, y)) { if (tag === "equal") for (let i = i1; i < i2; i++) out.push("  " + x[i]); else { for (let i = i1; i < i2; i++) out.push("- " + x[i]); for (let j = j1; j < j2; j++) out.push("+ " + y[j]); } } return out; },
      });
    }

    {
      const cmpAny = (p, q) => { if (p === q) return 0; if (typeof p === "number" && typeof q === "number") return p - q; const x = typeof p === "string" ? p : String(p), y = typeof q === "string" ? q : String(q); return x < y ? -1 : x > y ? 1 : 0; };
      const kOf = (v) => (v === null ? "n:" : typeof v + ":" + String(v));
      const truthy = (v) => v !== false && v !== null && v !== 0 && v !== "" && v !== undefined;
      const lst = (nm, v) => { if (typeof v === "string") return Array.from(v); return L2(nm, v); };
      const keys = async (nm, f, l) => { fnArg(nm, f); const out = []; for (const x of l) out.push(await I.callValue(f, [x], null)); return out; };
      mod("functxools", {
        reduce: async (a) => { needN("reduce", a, 2, 3); fnArg("reduce", a[0]); const l = lst("reduce", a[1]); let acc, i = 0; if (a.length === 3) acc = a[2]; else { if (!l.length) throw new PlexityError("'reduce' pada daftar kosong membutuhkan nilai awal."); acc = l[0]; i = 1; } for (; i < l.length; i++) acc = await I.callValue(a[0], [acc, l[i]], null); return acc; },
        pipe: async (a) => { needN("pipe", a, 2); let v = a[0]; for (const f of L2("pipe", a[1])) { fnArg("pipe", f); v = await I.callValue(f, [v], null); } return v; },
        ulangi: async (a) => { needN("ulangi", a, 3); fnArg("ulangi", a[0]); let v = a[1]; for (let i = 0, n = posInt("ulangi", a[2], 0, 100000); i < n; i++) v = await I.callValue(a[0], [v], null); return v; },
        sort_by: async (a) => { needN("sort_by", a, 2, 3); const l = lst("sort_by", a[0]), ks = await keys("sort_by", a[1], l), up = a.length === 3 ? a[2] !== false : true; return l.map((x, i) => [ks[i], x, i]).sort((p, q) => (up ? cmpAny(p[0], q[0]) : cmpAny(q[0], p[0])) || p[2] - q[2]).map((p) => p[1]); },
        sorted_cmp: async (a) => { needN("sorted_cmp", a, 2); const f = fnArg("sorted_cmp", a[1]); const ms = async (l) => { if (l.length < 2) return l; const m = l.length >> 1, L = await ms(l.slice(0, m)), R = await ms(l.slice(m)), out = []; let i = 0, j = 0; while (i < L.length && j < R.length) { const c = await I.callValue(f, [R[j], L[i]], null); if (typeof c !== "number") throw new PlexityError("fungsi pembanding 'sorted_cmp' harus mengembalikan angka."); if (c < 0) out.push(R[j++]); else out.push(L[i++]); } return out.concat(L.slice(i), R.slice(j)); }; return ms(lst("sorted_cmp", a[0]).slice()); },
        max_by: async (a) => { needN("max_by", a, 2); const l = lst("max_by", a[0]); if (!l.length) throw new PlexityError("'max_by' membutuhkan daftar tidak kosong."); const ks = await keys("max_by", a[1], l); let b = 0; for (let i = 1; i < l.length; i++) if (cmpAny(ks[i], ks[b]) > 0) b = i; return l[b]; },
        min_by: async (a) => { needN("min_by", a, 2); const l = lst("min_by", a[0]); if (!l.length) throw new PlexityError("'min_by' membutuhkan daftar tidak kosong."); const ks = await keys("min_by", a[1], l); let b = 0; for (let i = 1; i < l.length; i++) if (cmpAny(ks[i], ks[b]) < 0) b = i; return l[b]; },
        group_by: async (a) => { needN("group_by", a, 2); const l = lst("group_by", a[0]), ks = await keys("group_by", a[1], l), m = new Map(); l.forEach((x, i) => { if (!m.has(ks[i])) m.set(ks[i], []); m.get(ks[i]).push(x); }); return m; },
        count_by: async (a) => { needN("count_by", a, 2); const l = lst("count_by", a[0]), ks = await keys("count_by", a[1], l), m = new Map(); for (const k of ks) m.set(k, (m.get(k) || 0) + 1); return m; },
        sum_by: async (a) => { needN("sum_by", a, 2); const l = lst("sum_by", a[0]), ks = await keys("sum_by", a[1], l); let s = 0; for (const k of ks) s += N2("sum_by", k); return s; },
        partition: async (a) => { needN("partition", a, 2); const l = lst("partition", a[0]), ks = await keys("partition", a[1], l), y = [], n = []; l.forEach((x, i) => (truthy(ks[i]) ? y : n).push(x)); return [y, n]; },
        unique_by: async (a) => { needN("unique_by", a, 2); const l = lst("unique_by", a[0]), ks = await keys("unique_by", a[1], l), seen = new Set(), out = []; l.forEach((x, i) => { const k = kOf(ks[i]); if (!seen.has(k)) { seen.add(k); out.push(x); } }); return out; },
        cari: async (a) => { needN("cari", a, 2); fnArg("cari", a[0]); for (const x of lst("cari", a[1])) if (truthy(await I.callValue(a[0], [x], null))) return x; return null; },
      });
    }

    {
      const cmp = (p, q) => { if (p === q) return 0; if (Array.isArray(p) && Array.isArray(q)) { const n = Math.min(p.length, q.length); for (let i = 0; i < n; i++) { const c = cmp(p[i], q[i]); if (c) return c; } return p.length - q.length; } if (typeof p === "number" && typeof q === "number") return p < q ? -1 : p > q ? 1 : 0; if (typeof p === "boolean") p = p ? 1 : 0; if (typeof q === "boolean") q = q ? 1 : 0; if (typeof p === "number" && typeof q === "number") return p - q; if (typeof p !== typeof q) throw new PlexityError("'heapxq' tidak bisa membandingkan " + typeof p + " dengan " + typeof q + "."); return p < q ? -1 : 1; };
      const sdown = (h, start, pos) => { const nw = h[pos]; while (pos > start) { const pp = (pos - 1) >> 1, par = h[pp]; if (cmp(nw, par) < 0) { h[pos] = par; pos = pp; continue; } break; } h[pos] = nw; };
      const sup = (h, pos) => { const end = h.length, start = pos, nw = h[pos]; let ch = 2 * pos + 1; while (ch < end) { const r = ch + 1; if (r < end && !(cmp(h[ch], h[r]) < 0)) ch = r; h[pos] = h[ch]; pos = ch; ch = 2 * pos + 1; } h[pos] = nw; sdown(h, start, pos); };
      const hp = (nm, v) => L2(nm, v).slice();
      const keyed = async (nm, l, f) => { if (f === undefined || f === null) return l.map((x) => [x, x]); fnArg(nm, f); const out = []; for (const x of l) out.push([await I.callValue(f, [x], null), x]); return out; };
      const sortedBy = async (nm, l, f, rev) => { const ks = await keyed(nm, l, f); const idx = ks.map((p, i) => [p[0], p[1], i]); idx.sort((p, q) => (rev ? cmp(q[0], p[0]) : cmp(p[0], q[0])) || p[2] - q[2]); return idx.map((p) => p[1]); };
      const bis = (nm, a, right) => { needN(nm, a, 2); const l = L2(nm, a[0]), x = a[1]; let lo = 0, hi = l.length; while (lo < hi) { const m = (lo + hi) >> 1; if (right) { if (cmp(x, l[m]) < 0) hi = m; else lo = m + 1; } else { if (cmp(l[m], x) < 0) lo = m + 1; else hi = m; } } return lo; };
      mod("heapxq", {
        heapify: (a) => { needN("heapify", a, 1); const h = hp("heapify", a[0]); for (let i = (h.length >> 1) - 1; i >= 0; i--) sup(h, i); return h; },
        heappush: (a) => { needN("heappush", a, 2); const h = hp("heappush", a[0]); h.push(a[1]); sdown(h, 0, h.length - 1); return h; },
        heappop: (a) => { needN("heappop", a, 1); const h = hp("heappop", a[0]); if (!h.length) throw new PlexityError("'heappop' pada tumpukan kosong."); const last = h.pop(); if (!h.length) return [last, h]; const ret = h[0]; h[0] = last; sup(h, 0); return [ret, h]; },
        heappushpop: (a) => { needN("heappushpop", a, 2); const h = hp("heappushpop", a[0]); if (h.length && cmp(h[0], a[1]) < 0) { const ret = h[0]; h[0] = a[1]; sup(h, 0); return [ret, h]; } return [a[1], h]; },
        heapreplace: (a) => { needN("heapreplace", a, 2); const h = hp("heapreplace", a[0]); if (!h.length) throw new PlexityError("'heapreplace' pada tumpukan kosong."); const ret = h[0]; h[0] = a[1]; sup(h, 0); return [ret, h]; },
        nlargest: async (a) => { needN("nlargest", a, 2, 3); const n = posInt("nlargest", a[0], 0, 1e9); return (await sortedBy("nlargest", L2("nlargest", a[1]), a[2], true)).slice(0, n); },
        nsmallest: async (a) => { needN("nsmallest", a, 2, 3); const n = posInt("nsmallest", a[0], 0, 1e9); return (await sortedBy("nsmallest", L2("nsmallest", a[1]), a[2], false)).slice(0, n); },
        merge: (a) => { const ls = a.map((x) => L2("merge", x)); const all = []; ls.forEach((l, li) => l.forEach((x, i) => all.push([x, li, i]))); all.sort((p, q) => cmp(p[0], q[0]) || p[1] - q[1] || p[2] - q[2]); return all.map((p) => p[0]); },
        bisect_left: (a) => bis("bisect_left", a, false),
        bisect_right: (a) => bis("bisect_right", a, true),
        bisect: (a) => bis("bisect", a, true),
        insort: (a) => { const l = L2("insort", a[0]).slice(), i = bis("insort", a, true); l.splice(i, 0, a[1]); return l; },
        insort_left: (a) => { const l = L2("insort_left", a[0]).slice(), i = bis("insort_left", a, false); l.splice(i, 0, a[1]); return l; },
      });
    }

    {
      const WSC = "\\t\\n\\x0b\\x0c\\r ", W = "[\\p{L}\\p{N}_]", WP = "[\\p{L}\\p{N}_!\"'&.,?]", LT = "[\\p{L}_]", WS = "[" + WSC + "]", NWS = "[^" + WSC + "]";
      const SEP = new RegExp("(" + WS + "+|(?<=" + WP + ")-{2,}(?=" + W + ")|" + NWS + "+?(?:-(?:(?<=" + LT + "{2}-)|(?<=" + LT + "-" + LT + "-))(?=" + LT + "-?" + LT + ")|(?=" + WS + "|$)|(?<=" + WP + ")(?=-{2,}" + W + ")))", "u");
      const expandTabs = (s) => { let col = 0, out = ""; for (const ch of s) { if (ch === "\t") { const n = 8 - (col % 8); out += " ".repeat(n); col += n; } else if (ch === "\n" || ch === "\r") { out += ch; col = 0; } else { out += ch; col++; } } return out; };
      const len = (s) => Array.from(s).length;
      const cut = (s, a, b) => Array.from(s).slice(a, b).join("");
      const isBlank = (s) => s.trim() === "";
      const wrapLines = (nm, text, width, ini, sub, maxLines, placeholder) => {
        text = expandTabs(text).replace(new RegExp(WS, "g"), " ");
        const chunks = text.split(SEP).filter((x) => x !== undefined && x !== "");
        const lines = []; chunks.reverse();
        if (maxLines !== null && maxLines !== undefined) { const ind = maxLines > 1 ? sub : ini; if (len(ind) + len(placeholder.replace(/^\s+/, "")) > width) throw new PlexityError("'" + nm + "': lebar terlalu kecil untuk penanda."); }
        while (chunks.length) {
          let cur = [], curLen = 0; const indent = lines.length ? sub : ini; const w = width - len(indent);
          if (chunks.length && isBlank(chunks[chunks.length - 1]) && lines.length) chunks.pop();
          while (chunks.length) { const l = len(chunks[chunks.length - 1]); if (curLen + l <= w) { cur.push(chunks.pop()); curLen += l; } else break; }
          if (chunks.length && len(chunks[chunks.length - 1]) > w) {
            const spaceLeft = w < 1 ? 1 : w - curLen; const chunk = chunks[chunks.length - 1], arr = Array.from(chunk); let end = spaceLeft;
            if (arr.length > spaceLeft) { const hy = arr.slice(0, spaceLeft).lastIndexOf("-"); if (hy > 0 && arr.slice(0, hy).some((c) => c !== "-")) end = hy + 1; }
            cur.push(arr.slice(0, end).join("")); chunks[chunks.length - 1] = arr.slice(end).join("");
          }
          curLen = cur.reduce((s, c) => s + len(c), 0);
          if (cur.length && isBlank(cur[cur.length - 1])) { curLen -= len(cur[cur.length - 1]); cur.pop(); }
          if (cur.length) {
            if (maxLines === null || maxLines === undefined || lines.length + 1 < maxLines || ((!chunks.length || (chunks.length === 1 && isBlank(chunks[0]))) && curLen <= w)) lines.push(indent + cur.join(""));
            else {
              let done = false;
              while (cur.length) { if (!isBlank(cur[cur.length - 1]) && curLen + len(placeholder) <= w) { cur.push(placeholder); lines.push(indent + cur.join("")); done = true; break; } curLen -= len(cur[cur.length - 1]); cur.pop(); }
              if (!done) { if (lines.length) { const prev = lines[lines.length - 1].replace(/\s+$/, ""); if (len(prev) + len(placeholder) <= width) { lines[lines.length - 1] = prev + placeholder; break; } } lines.push(indent + placeholder.replace(/^\s+/, "")); }
              break;
            }
          }
        }
        return lines;
      };
      const opts = (nm, a, i) => { const w = a.length > i && a[i] !== null ? posInt(nm, a[i], 1, 100000) : 70, ini = a.length > i + 1 && a[i + 1] !== null ? S2(nm, a[i + 1]) : "", sub = a.length > i + 2 && a[i + 2] !== null ? S2(nm, a[i + 2]) : ""; if (len(ini) >= w || len(sub) >= w) throw new PlexityError("'" + nm + "': lebar harus lebih besar dari indentasi."); return [w, ini, sub]; };
      mod("textxwrap", {
        wrap: (a) => { needN("wrap", a, 1, 4); const [w, ini, sub] = opts("wrap", a, 1); return wrapLines("wrap", S2("wrap", a[0]), w, ini, sub, null, ""); },
        fill: (a) => { needN("fill", a, 1, 4); const [w, ini, sub] = opts("fill", a, 1); return wrapLines("fill", S2("fill", a[0]), w, ini, sub, null, "").join("\n"); },
        shorten: (a) => { needN("shorten", a, 2, 3); const w = posInt("shorten", a[1], 1, 100000), ph = a.length > 2 ? S2("shorten", a[2]) : " [...]"; const t = S2("shorten", a[0]).split(/[ \t\n\x0b\x0c\r]+/).filter(Boolean).join(" "); return wrapLines("shorten", t, w, "", "", 1, ph).join("\n"); },
        dedent: (a) => { needN("dedent", a, 1); let t = S2("dedent", a[0]).replace(/^[ \t]+$/gm, ""); let margin = null; for (const m of t.matchAll(/(^[ \t]*)(?:[^ \t\n])/gm)) { const ind = m[1]; if (margin === null) margin = ind; else if (ind.startsWith(margin)) continue; else if (margin.startsWith(ind)) margin = ind; else { let k = 0; while (k < margin.length && k < ind.length && margin[k] === ind[k]) k++; margin = margin.slice(0, k); } } if (margin) t = t.replace(new RegExp("^" + margin, "gm"), ""); return t; },
        indent: (a) => { needN("indent", a, 2); const pre = S2("indent", a[1]); return S2("indent", a[0]).split(/(?<=\n)/).map((l) => (l.trim() === "" ? l : pre + l)).join(""); },
      });
    }

    {
      const isNumV = (v) => typeof v === "number" && !Number.isNaN(v);
      const mat = (nm, X) => { if (!Array.isArray(X) || !X.length) throw new PlexityError("'" + nm + "' membutuhkan daftar data yang tidak kosong."); const rows = X.map((r) => (Array.isArray(r) ? r : [r])); const d = rows[0].length; if (!d || rows.some((r) => r.length !== d || !r.every(isNumV))) throw new PlexityError("'" + nm + "' membutuhkan data berupa angka dengan jumlah kolom yang sama di tiap baris."); return rows; };
      const nvec = (nm, y) => { if (!Array.isArray(y) || !y.length || !y.every(isNumV)) throw new PlexityError("'" + nm + "' membutuhkan daftar angka yang tidak kosong."); return y; };
      const labs = (nm, y) => { if (!Array.isArray(y) || !y.length) throw new PlexityError("'" + nm + "' membutuhkan daftar label yang tidak kosong."); return y; };
      const same = (nm, a, b) => { if (a.length !== b.length) throw new PlexityError("'" + nm + "' membutuhkan dua daftar sama panjang."); };
      const cmpL = (p, q) => (typeof p === "number" && typeof q === "number" ? p - q : String(p) < String(q) ? -1 : String(p) > String(q) ? 1 : 0);
      const kk = (v) => typeof v + ":" + String(v);
      const uniqL = (l) => { const m = new Map(); for (const v of l) if (!m.has(kk(v))) m.set(kk(v), v); return Array.from(m.values()).sort(cmpL); };
      const mean = (v) => v.reduce((s, x) => s + x, 0) / v.length;
      const cols = (X) => X[0].map((_, j) => X.map((r) => r[j]));
      const rng = (seed) => { if (seed === undefined || seed === null) return Math.random; let s = Z2("seed", seed) >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
      const solveLin = (nm, A, b) => { const n = A.length, M = A.map((r, i) => r.concat([b[i]])); for (let c = 0; c < n; c++) { let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r; if (Math.abs(M[p][c]) < 1e-12) throw new PlexityError("'" + nm + "': data kolinear atau kurang bervariasi (matriks singular)."); [M[p], M[c]] = [M[c], M[p]]; for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c] / M[c][c]; for (let j = c; j <= n; j++) M[r][j] -= f * M[c][j]; } } return M.map((r, i) => r[n] / r[i]); };
      const linFit = (nm, X, y, alpha) => { const n = X.length, d = X[0].length; same(nm, X, y); const mx = cols(X).map(mean), my = mean(y); const Xc = X.map((r) => r.map((v, j) => v - mx[j])), yc = y.map((v) => v - my); const A = Array.from({ length: d }, (_, i) => Array.from({ length: d }, (_, j) => Xc.reduce((s, r) => s + r[i] * r[j], 0) + (i === j ? alpha : 0))); const b = Array.from({ length: d }, (_, i) => Xc.reduce((s, r, k) => s + r[i] * yc[k], 0)); const w = solveLin(nm, A, b); return M2({ coef: w, intercept: my - w.reduce((s, v, j) => s + v * mx[j], 0) }); };
      const getM = (nm, m, keys) => { if (!(m instanceof Map) || !keys.every((k) => m.has(k))) throw new PlexityError("'" + nm + "' membutuhkan model hasil fungsi *_fit."); return m; };
      const dist2 = (p, q) => p.reduce((s, v, j) => s + (v - q[j]) ** 2, 0);
      const km = (X, k, rnd) => {
        const n = X.length; let centers = [X[Math.floor(rnd() * n)].slice()];
        while (centers.length < k) { const d = X.map((x) => Math.min(...centers.map((c) => dist2(x, c)))); const tot = d.reduce((s, v) => s + v, 0); if (tot === 0) { centers.push(X[Math.floor(rnd() * n)].slice()); continue; } let r = rnd() * tot, i = 0; while (i < n - 1 && r > d[i]) { r -= d[i]; i++; } centers.push(X[i].slice()); }
        let labels = new Array(n).fill(-1);
        for (let it = 0; it < 300; it++) { let changed = false; for (let i = 0; i < n; i++) { let b = 0, bd = Infinity; for (let c = 0; c < k; c++) { const dd = dist2(X[i], centers[c]); if (dd < bd) { bd = dd; b = c; } } if (labels[i] !== b) { labels[i] = b; changed = true; } } const nc = centers.map(() => ({ s: new Array(X[0].length).fill(0), n: 0 })); X.forEach((x, i) => { nc[labels[i]].n++; x.forEach((v, j) => (nc[labels[i]].s[j] += v)); }); centers = nc.map((c, ci) => (c.n ? c.s.map((v) => v / c.n) : centers[ci])); if (!changed) break; }
        const inertia = X.reduce((s, x, i) => s + dist2(x, centers[labels[i]]), 0); return { labels, centers, inertia };
      };
      const jacobi = (A) => { const n = A.length, V = A.map((_, i) => A.map((_, j) => (i === j ? 1 : 0))), S = A.map((r) => r.slice()); for (let sw = 0; sw < 100; sw++) { let off = 0; for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) off += S[i][j] ** 2; if (off < 1e-24) break; for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) { if (Math.abs(S[p][q]) < 1e-300) continue; const th = (S[q][q] - S[p][p]) / (2 * S[p][q]), t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c; for (let k = 0; k < n; k++) { const a = S[k][p], b = S[k][q]; S[k][p] = c * a - s * b; S[k][q] = s * a + c * b; } for (let k = 0; k < n; k++) { const a = S[p][k], b = S[q][k]; S[p][k] = c * a - s * b; S[q][k] = s * a + c * b; } for (let k = 0; k < n; k++) { const a = V[k][p], b = V[k][q]; V[k][p] = c * a - s * b; V[k][q] = s * a + c * b; } } } return { vals: S.map((r, i) => r[i]), vecs: V }; };
      const bin2 = (nm, yt, yp, pos) => { same(nm, yt, yp); let tp = 0, fp = 0, fn = 0; yt.forEach((t, i) => { const T = kk(t) === kk(pos), P = kk(yp[i]) === kk(pos); if (T && P) tp++; else if (!T && P) fp++; else if (T && !P) fn++; }); return { tp, fp, fn }; };
      mod("sklxearn", {
        train_test_split: (a) => { needN("train_test_split", a, 2, 4); const X = L2("train_test_split", a[0]), y = L2("train_test_split", a[1]); same("train_test_split", X, y); const n = X.length; if (n < 2) throw new PlexityError("'train_test_split' membutuhkan minimal 2 data."); let ts = a.length > 2 && a[2] !== null ? N2("train_test_split", a[2]) : 0.25; const nt = ts < 1 ? Math.ceil(ts * n) : Math.round(ts); if (ts <= 0 || nt < 1 || nt >= n) throw new PlexityError("'train_test_split': ukuran uji harus menyisakan data latih dan uji."); const r = rng(a.length > 3 ? a[3] : null), idx = Array.from({ length: n }, (_, i) => i); for (let i = n - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [idx[i], idx[j]] = [idx[j], idx[i]]; } const te = idx.slice(0, nt), tr = idx.slice(nt); return [tr.map((i) => X[i]), te.map((i) => X[i]), tr.map((i) => y[i]), te.map((i) => y[i])]; },
        standard_scale: (a) => { needN("standard_scale", a, 1); const X = mat("standard_scale", a[0]), cs = cols(X).map((c) => { const m = mean(c), s = Math.sqrt(mean(c.map((v) => (v - m) ** 2))); return [m, s === 0 ? 1 : s]; }); return X.map((r) => r.map((v, j) => (v - cs[j][0]) / cs[j][1])); },
        minmax_scale: (a) => { needN("minmax_scale", a, 1); const X = mat("minmax_scale", a[0]), cs = cols(X).map((c) => { const lo = Math.min(...c), hi = Math.max(...c); return [lo, hi === lo ? 1 : hi - lo]; }); return X.map((r) => r.map((v, j) => (v - cs[j][0]) / cs[j][1])); },
        label_encode: (a) => { needN("label_encode", a, 1); const y = labs("label_encode", a[0]), cl = uniqL(y), m = new Map(cl.map((c, i) => [kk(c), i])); return [y.map((v) => m.get(kk(v))), cl]; },
        accuracy_score: (a) => { needN("accuracy_score", a, 2); const t = labs("accuracy_score", a[0]), p = labs("accuracy_score", a[1]); same("accuracy_score", t, p); return t.filter((v, i) => kk(v) === kk(p[i])).length / t.length; },
        precision_score: (a) => { needN("precision_score", a, 2, 3); const t = labs("precision_score", a[0]), p = labs("precision_score", a[1]), { tp, fp } = bin2("precision_score", t, p, a.length > 2 ? a[2] : 1); return tp + fp ? tp / (tp + fp) : 0; },
        recall_score: (a) => { needN("recall_score", a, 2, 3); const t = labs("recall_score", a[0]), p = labs("recall_score", a[1]), { tp, fn } = bin2("recall_score", t, p, a.length > 2 ? a[2] : 1); return tp + fn ? tp / (tp + fn) : 0; },
        f1_score: (a) => { needN("f1_score", a, 2, 3); const t = labs("f1_score", a[0]), p = labs("f1_score", a[1]), { tp, fp, fn } = bin2("f1_score", t, p, a.length > 2 ? a[2] : 1); return 2 * tp + fp + fn ? 2 * tp / (2 * tp + fp + fn) : 0; },
        confusion_matrix: (a) => { needN("confusion_matrix", a, 2); const t = labs("confusion_matrix", a[0]), p = labs("confusion_matrix", a[1]); same("confusion_matrix", t, p); const cl = uniqL(t.concat(p)), ix = new Map(cl.map((c, i) => [kk(c), i])), m = cl.map(() => cl.map(() => 0)); t.forEach((v, i) => m[ix.get(kk(v))][ix.get(kk(p[i]))]++); return m; },
        mean_squared_error: (a) => { needN("mean_squared_error", a, 2); const t = nvec("mean_squared_error", a[0]), p = nvec("mean_squared_error", a[1]); same("mean_squared_error", t, p); return mean(t.map((v, i) => (v - p[i]) ** 2)); },
        root_mean_squared_error: (a) => { needN("root_mean_squared_error", a, 2); const t = nvec("root_mean_squared_error", a[0]), p = nvec("root_mean_squared_error", a[1]); same("root_mean_squared_error", t, p); return Math.sqrt(mean(t.map((v, i) => (v - p[i]) ** 2))); },
        mean_absolute_error: (a) => { needN("mean_absolute_error", a, 2); const t = nvec("mean_absolute_error", a[0]), p = nvec("mean_absolute_error", a[1]); same("mean_absolute_error", t, p); return mean(t.map((v, i) => Math.abs(v - p[i]))); },
        r2_score: (a) => { needN("r2_score", a, 2); const t = nvec("r2_score", a[0]), p = nvec("r2_score", a[1]); same("r2_score", t, p); const m = mean(t), st = t.reduce((s, v) => s + (v - m) ** 2, 0), sr = t.reduce((s, v, i) => s + (v - p[i]) ** 2, 0); return st === 0 ? (sr === 0 ? 1 : 0) : 1 - sr / st; },
        linear_fit: (a) => { needN("linear_fit", a, 2); return linFit("linear_fit", mat("linear_fit", a[0]), nvec("linear_fit", a[1]), 0); },
        ridge_fit: (a) => { needN("ridge_fit", a, 2, 3); const al = a.length > 2 ? N2("ridge_fit", a[2]) : 1; if (al < 0) throw new PlexityError("'ridge_fit' membutuhkan alpha >= 0."); return linFit("ridge_fit", mat("ridge_fit", a[0]), nvec("ridge_fit", a[1]), al); },
        linear_predict: (a) => { needN("linear_predict", a, 2); const m = getM("linear_predict", a[0], ["coef", "intercept"]), X = mat("linear_predict", a[1]), w = m.get("coef"); if (X[0].length !== w.length) throw new PlexityError("'linear_predict': jumlah kolom data (" + X[0].length + ") tidak sama dengan model (" + w.length + ")."); return X.map((r) => r.reduce((s, v, j) => s + v * w[j], m.get("intercept"))); },
        knn_predict: (a) => { needN("knn_predict", a, 3, 4); const Xt = mat("knn_predict", a[0]), yt = labs("knn_predict", a[1]), Xe = mat("knn_predict", a[2]); same("knn_predict", Xt, yt); const k = a.length > 3 ? posInt("knn_predict", a[3], 1, Xt.length) : Math.min(5, Xt.length); if (Xe[0].length !== Xt[0].length) throw new PlexityError("'knn_predict': jumlah kolom data uji berbeda dengan data latih."); return Xe.map((x) => { const nb = Xt.map((r, i) => [dist2(x, r), i]).sort((p, q) => p[0] - q[0] || p[1] - q[1]).slice(0, k), cnt = new Map(); for (const [, i] of nb) { const key = kk(yt[i]); cnt.set(key, { v: yt[i], n: (cnt.get(key) ? cnt.get(key).n : 0) + 1 }); } return Array.from(cnt.values()).sort((p, q) => q.n - p.n || cmpL(p.v, q.v))[0].v; }); },
        knn_regress: (a) => { needN("knn_regress", a, 3, 4); const Xt = mat("knn_regress", a[0]), yt = nvec("knn_regress", a[1]), Xe = mat("knn_regress", a[2]); same("knn_regress", Xt, yt); const k = a.length > 3 ? posInt("knn_regress", a[3], 1, Xt.length) : Math.min(5, Xt.length); return Xe.map((x) => mean(Xt.map((r, i) => [dist2(x, r), i]).sort((p, q) => p[0] - q[0] || p[1] - q[1]).slice(0, k).map(([, i]) => yt[i]))); },
        kmeans: (a) => { needN("kmeans", a, 2, 3); const X = mat("kmeans", a[0]), k = posInt("kmeans", a[1], 1, X.length), rnd = rng(a.length > 2 ? a[2] : 0); let best = null; for (let r = 0; r < 10; r++) { const res = km(X, k, rnd); if (!best || res.inertia < best.inertia - 1e-12) best = res; } return M2({ labels: best.labels, centers: best.centers, inertia: best.inertia }); },
        gnb_fit: (a) => { needN("gnb_fit", a, 2); const X = mat("gnb_fit", a[0]), y = labs("gnb_fit", a[1]); same("gnb_fit", X, y); const cl = uniqL(y), vars0 = cols(X).map((c) => { const m = mean(c); return mean(c.map((v) => (v - m) ** 2)); }), eps = 1e-9 * Math.max(...vars0); const th = [], vr = [], pr = []; for (const c of cl) { const rows = X.filter((_, i) => kk(y[i]) === kk(c)), cs = cols(rows); const m = cs.map(mean); th.push(m); vr.push(cs.map((col, j) => mean(col.map((v) => (v - m[j]) ** 2)) + eps)); pr.push(rows.length / X.length); } return M2({ classes: cl, theta: th, var: vr, prior: pr }); },
        gnb_predict: (a) => { needN("gnb_predict", a, 2); const m = getM("gnb_predict", a[0], ["classes", "theta", "var", "prior"]), X = mat("gnb_predict", a[1]); return X.map((x) => { let b = 0, bs = -Infinity; m.get("classes").forEach((c, i) => { let s = Math.log(m.get("prior")[i]); x.forEach((v, j) => { const vv = m.get("var")[i][j]; s += -0.5 * Math.log(2 * Math.PI * vv) - 0.5 * (v - m.get("theta")[i][j]) ** 2 / vv; }); if (s > bs) { bs = s; b = i; } }); return m.get("classes")[b]; }); },
        pca: (a) => { needN("pca", a, 1, 2); const X = mat("pca", a[0]), n = X.length, d = X[0].length, k = a.length > 1 ? posInt("pca", a[1], 1, d) : d; if (n < 2) throw new PlexityError("'pca' membutuhkan minimal 2 data."); const mx = cols(X).map(mean), Xc = X.map((r) => r.map((v, j) => v - mx[j])), C = Array.from({ length: d }, (_, i) => Array.from({ length: d }, (_, j) => Xc.reduce((s, r) => s + r[i] * r[j], 0) / (n - 1))); const { vals, vecs } = jacobi(C), ord = vals.map((v, i) => i).sort((p, q) => vals[q] - vals[p]).slice(0, k); const tot = vals.reduce((s, v) => s + Math.max(v, 0), 0); const comps = ord.map((i) => { const v = vecs.map((r) => r[i]); let mi = 0; v.forEach((x, j) => { if (Math.abs(x) > Math.abs(v[mi])) mi = j; }); return v[mi] < 0 ? v.map((x) => -x) : v; }); return M2({ components: comps, explained_variance: ord.map((i) => Math.max(vals[i], 0)), explained_variance_ratio: ord.map((i) => (tot ? Math.max(vals[i], 0) / tot : 0)), transformed: Xc.map((r) => comps.map((c) => c.reduce((s, v, j) => s + v * r[j], 0))) }); },
      });
    }

    {
      const ZERO = [0n, 1n], ONE = [1n, 1n];
      const gcdB = (a, b) => { a = a < 0n ? -a : a; b = b < 0n ? -b : b; while (b) { [a, b] = [b, a % b]; } return a; };
      const R = (n, d = 1n) => { if (d < 0n) { n = -n; d = -d; } const g = gcdB(n, d) || 1n; return [n / g, d / g]; };
      const rAdd = (a, b) => R(a[0] * b[1] + b[0] * a[1], a[1] * b[1]);
      const rMul = (a, b) => R(a[0] * b[0], a[1] * b[1]);
      const rNeg = (a) => [-a[0], a[1]];
      const rInv = (a) => { if (a[0] === 0n) throw new PlexityError("pembagian dengan nol."); return R(a[1], a[0]); };
      const rZ = (a) => a[0] === 0n, rInt = (a) => a[1] === 1n, rEq = (a, b) => a[0] === b[0] && a[1] === b[1];
      const rSg = (a) => (a[0] < 0n ? -1 : a[0] > 0n ? 1 : 0), rNum = (a) => Number(a[0]) / Number(a[1]);
      const rPowI = (a, n) => { let neg = n < 0, k = neg ? -n : n, r = ONE, b = a; while (k > 0) { if (k & 1) r = rMul(r, b); k >>= 1; if (k) b = rMul(b, b); } return neg ? rInv(r) : r; };
      const rStr = (a) => (a[1] === 1n ? a[0].toString() : a[0] + "/" + a[1]);
      const iroot = (n, k) => { if (n < 2n) return n; let lo = 0n, hi = 1n; while (hi ** BigInt(k) <= n) hi *= 2n; while (lo < hi) { const m = (lo + hi + 1n) / 2n; if (m ** BigInt(k) <= n) lo = m; else hi = m - 1n; } return lo; };
      const ATOMS = new Map();
      const defAtom = (key, o) => { if (!ATOMS.has(key)) ATOMS.set(key, o); return key; };
      const mkMono = (arr) => { const mp = new Map(); for (const [k, e] of arr) mp.set(k, mp.has(k) ? rAdd(mp.get(k), e) : e); return Array.from(mp).filter(([, e]) => !rZ(e)).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)); };
      const mkey = (m) => m.map(([k, e]) => k + "^" + e[0] + "/" + e[1]).join("*");
      const addT = (p, c, m) => { if (rZ(c)) return; const k = mkey(m), t = p.get(k); if (t) { const s = rAdd(t.c, c); if (rZ(s)) p.delete(k); else t.c = s; } else p.set(k, { c, m }); };
      const pC = (c) => { const p = new Map(); addT(p, c, []); return p; };
      const pA = (k) => { const p = new Map(); addT(p, ONE, [[k, ONE]]); return p; };
      const pAdd = (a, b) => { const p = new Map(); for (const t of a.values()) addT(p, t.c, t.m); for (const t of b.values()) addT(p, t.c, t.m); return p; };
      const pScale = (a, c) => { const p = new Map(); for (const t of a.values()) addT(p, rMul(t.c, c), t.m); return p; };
      const pNeg = (a) => pScale(a, [-1n, 1n]);
      const isCst = (p) => p.size === 0 || (p.size === 1 && p.has(""));
      const cOf = (p) => (p.size ? p.get("").c : ZERO);
      const fixParen = (p) => {
        for (let guard = 0; guard < 50; guard++) {
          let hit = null;
          for (const t of p.values()) for (const [k, e] of t.m) { const at = ATOMS.get(k); if (at.t === "par" && rInt(e) && rSg(e) > 0) { hit = [t, k, e]; break; } }
          if (!hit) return p;
          const [t0, k, e] = hit, out = new Map();
          for (const t of p.values()) { if (t !== t0) addT(out, t.c, t.m); }
          const rest = new Map(); addT(rest, t0.c, t0.m.filter(([kk]) => kk !== k));
          p = pAdd(out, pMulRaw(rest, ppow(ATOMS.get(k).base, e)));
        }
        return p;
      };
      const pMulRaw = (a, b) => { const p = new Map(); for (const x of a.values()) for (const y of b.values()) addT(p, rMul(x.c, y.c), mkMono(x.m.concat(y.m))); return p; };
      const pMul = (a, b) => fixParen(pMulRaw(a, b));
      const sqrtC = (c) => { const n = c[0], d = c[1]; const N = n * d; let s = 1n, m = N; for (let f = 2n; f * f <= m && f < 1000000n; f++) { while (m % (f * f) === 0n) { m /= f * f; s *= f; } } return { c: R(s, d), m }; };
      const parOf = (poly) => { const key = "(" + pstr(poly) + ")"; return defAtom(key, { t: "par", base: poly }); };
      function ppow(a, e) {
        if (rZ(e)) return pC(ONE);
        if (a.size === 0) { if (rSg(e) < 0) throw new PlexityError("pembagian dengan nol."); return new Map(); }
        if (rInt(e) && rSg(e) > 0) { let r = pC(ONE), b = a, n = Number(e[0]); if (n > 400) throw new PlexityError("pangkat terlalu besar (maksimal 400)."); while (n > 0) { if (n & 1) r = pMul(r, b); n >>= 1; if (n) b = pMul(b, b); } return r; }
        if (rInt(e) && a.size > 1) return powAtom(parOf(a), e);
        if (a.size === 1) {
          const t = Array.from(a.values())[0];
          if (rInt(e)) { const out = new Map(); addT(out, rPowI(t.c, Number(e[0])), t.m.map(([k, x]) => [k, rMul(x, e)])); return out; }
          if (t.m.length === 0 && rSg(t.c) > 0) {
            const num = t.c[0], den = t.c[1], p = e[0], q = e[1];
            const rn = iroot(num, Number(q)), rd = iroot(den, Number(q));
            if (rn ** q === num && rd ** q === den) return pC(rPowI(R(rn, rd), Number(p)));
            if (q === 2n) { const base = rPowI(t.c, Number(p)), sc = sqrtC(base), out = pC(sc.c); if (sc.m === 1n) return out; return pMul(out, powAtom(parOf(pC(R(sc.m))), [1n, 2n])); }
          }
          if (rEq(t.c, ONE) && t.m.length === 1 && rEq(t.m[0][1], ONE)) { const out = new Map(); addT(out, ONE, [[t.m[0][0], e]]); return out; }
        }
        return powAtom(parOf(a), e);
      }
      const powAtom = (k, e) => { const p = new Map(); addT(p, ONE, [[k, e]]); return p; };
      const symAtom = (name) => defAtom(name, { t: "sym", name });
      const constAtom = (name) => defAtom(name, { t: "const", name });
      const ODD = ["sin", "tan", "atan", "sinh", "tanh"], EVEN = ["cos", "cosh"];
      const leadNeg = (p) => { const ts = sortedTerms(p); return ts.length && rSg(ts[0].c) < 0; };
      const mkFn = (name, u) => {
        if (u.size === 1) { const t = Array.from(u.values())[0]; if (t.m.length === 1 && t.m[0][0] === "pi" && rEq(t.m[0][1], ONE) && rInt(t.c)) { if (["sin", "tan"].includes(name)) return new Map(); if (name === "cos") return pC(t.c[0] % 2n === 0n ? ONE : [-1n, 1n]); } if (name === "log" && rEq(t.c, ONE) && t.m.length === 1 && t.m[0][0] === "E" && rEq(t.m[0][1], ONE)) return pC(ONE); }
        if (name === "exp" && isCst(u) && rEq(cOf(u), ONE)) return pA(constAtom("E"));
        if (isCst(u)) { const c = cOf(u); if (rZ(c)) { if (["sin", "tan", "atan", "sinh", "tanh"].includes(name)) return new Map(); if (["cos", "cosh", "exp"].includes(name)) return pC(ONE); } if (rEq(c, ONE) && name === "log") return new Map(); }
        if ((ODD.includes(name) || EVEN.includes(name)) && leadNeg(u)) { const inner = mkFn(name, pNeg(u)); return ODD.includes(name) ? pNeg(inner) : inner; }
        return pA(defAtom(name + "(" + pstr(u) + ")", { t: "fn", name, arg: u }));
      };
      const gensOrder = (k) => { const at = ATOMS.get(k); return (at.t === "sym" ? "0" : at.t === "fn" ? "1" : at.t === "par" ? "2" : "3") + k; };
      const sortedTerms = (p) => { const ts = Array.from(p.values()); const gens = Array.from(new Set(ts.flatMap((t) => t.m.map(([k]) => k)))).sort((a, b) => (gensOrder(a) < gensOrder(b) ? -1 : 1)); const vec = (t) => gens.map((g) => { const f = t.m.find(([k]) => k === g); return f ? rNum(f[1]) : 0; }); return ts.sort((a, b) => { const x = vec(a), y = vec(b); for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return y[i] - x[i]; return 0; }); };
      const atomStr = (k) => ATOMS.get(k).t === "par" ? k : ATOMS.get(k).t === "fn" ? k : k;
      const fStr = (k, e) => { const at = ATOMS.get(k); let s = at.t === "par" ? k : k; if (rEq(e, ONE)) return s; if (rEq(e, [1n, 2n])) return "sqrt(" + (at.t === "par" ? k.slice(1, -1) : s) + ")"; if (rInt(e)) return s + "**" + e[0]; return s + "**(" + rStr(e) + ")"; };
      function pstr(p) {
        if (!p.size) return "0"; let out = "";
        sortedTerms(p).forEach((t, i) => {
          const neg = rSg(t.c) < 0, ac = neg ? rNeg(t.c) : t.c, nf = [], df = [];
          for (const [k, e] of t.m.slice().sort((x, y) => (gensOrder(x[0]) < gensOrder(y[0]) ? -1 : 1))) { if (rSg(e) > 0) nf.push(fStr(k, e)); else df.push(fStr(k, rNeg(e))); }
          const num = (ac[0] !== 1n || !nf.length) ? [ac[0].toString()].concat(nf) : nf, den = (ac[1] !== 1n ? [ac[1].toString()] : []).concat(df);
          let body = num.join("*"); if (den.length) body += "/" + (den.length === 1 ? den[0] : "(" + den.join("*") + ")");
          out += i === 0 ? (neg ? "-" : "") + body : (neg ? " - " : " + ") + body;
        });
        return out;
      }
      const FNS = { sin: 1, cos: 1, tan: 1, exp: 1, log: 1, atan: 1, sinh: 1, cosh: 1, tanh: 1 };
      const parseExpr = (nm, src) => {
        const toks = []; const re = /\s*(?:(\d+\.?\d*(?:[eE][+-]?\d+)?|\.\d+)|([A-Za-z_][A-Za-z_0-9]*)|(\*\*|[-+*/^(),]))/y; let pos = 0; src = String(src);
        while (pos < src.length) { if (/^\s*$/.test(src.slice(pos))) break; re.lastIndex = pos; const m = re.exec(src); if (!m) throw new PlexityError("'" + nm + "': karakter tidak dikenal di \"" + src.slice(pos).trim().slice(0, 12) + "\"."); toks.push(m[1] !== undefined ? { t: "n", v: m[1] } : m[2] !== undefined ? { t: "i", v: m[2] } : { t: "o", v: m[3] }); pos = re.lastIndex; }
        let i = 0; const peek = () => toks[i], isO = (v) => toks[i] && toks[i].t === "o" && toks[i].v === v;
        const num = (s) => { const m = /^(\d*)\.?(\d*)(?:[eE]([+-]?\d+))?$/.exec(s); let n = BigInt((m[1] || "0") + (m[2] || "")), d = 10n ** BigInt((m[2] || "").length); const ex = m[3] ? parseInt(m[3], 10) : 0; if (ex >= 0) n *= 10n ** BigInt(ex); else d *= 10n ** BigInt(-ex); return R(n, d); };
        const expo = (p) => { if (!isCst(p)) throw new PlexityError("'" + nm + "': pangkat harus bilangan rasional."); return cOf(p); };
        const atom = () => {
          const t = toks[i]; if (!t) throw new PlexityError("'" + nm + "': ekspresi belum lengkap.");
          if (t.t === "n") { i++; return pC(num(t.v)); }
          if (t.t === "i") { i++; const nmx = t.v; if (isO("(")) { i++; const args = []; if (!isO(")")) { for (;;) { args.push(sum()); if (isO(",")) { i++; continue; } break; } } if (!isO(")")) throw new PlexityError("'" + nm + "': kurung belum ditutup."); i++; const f = nmx === "ln" ? "log" : nmx; if (f === "sqrt") return ppow(args[0], [1n, 2n]); if (f === "abs") throw new PlexityError("'" + nm + "': abs belum didukung."); if (!FNS[f]) throw new PlexityError("'" + nm + "': fungsi '" + nmx + "' tidak dikenal."); return mkFn(f, args[0]); } if (nmx === "pi" || nmx === "E") return pA(constAtom(nmx)); return pA(symAtom(nmx)); }
          if (isO("(")) { i++; const v = sum(); if (!isO(")")) throw new PlexityError("'" + nm + "': kurung belum ditutup."); i++; return v; }
          throw new PlexityError("'" + nm + "': simbol '" + t.v + "' tidak terduga.");
        };
        const pwRaw = () => { const b = atom(); if (isO("^") || isO("**")) { i++; const sg = isO("-") ? (i++, -1) : (isO("+") ? (i++, 1) : 1); const e = unaryPow(); const ee = sg < 0 ? pNeg(e) : e; if (b.size === 1 && b.has(ATOMS_E_KEY()) && !isCst(ee)) return { v: mkFn("exp", ee) }; return { b, e: expo(ee) }; } return { v: b }; };
        const pw = () => { const r = pwRaw(); return r.v ? r.v : ppow(r.b, r.e); };
        const invUnary = () => { if (isO("-")) { i++; return pNeg(invUnary()); } if (isO("+")) { i++; return invUnary(); } const r = pwRaw(); return r.v ? ppow(r.v, [-1n, 1n]) : ppow(r.b, rNeg(r.e)); };
        const ATOMS_E_KEY = () => mkey([["E", ONE]]);
        const unaryPow = () => { if (isO("-")) { i++; return pNeg(unaryPow()); } return pw(); };
        const unary = () => { if (isO("-")) { i++; return pNeg(unary()); } if (isO("+")) { i++; return unary(); } return pw(); };
        const prod = () => { let v = unary(); for (;;) { if (isO("*")) { i++; v = pMul(v, unary()); } else if (isO("/")) { i++; v = pMul(v, invUnary()); } else if (toks[i] && (toks[i].t === "i" || toks[i].t === "n" || isO("("))) v = pMul(v, unary()); else return v; } };
        const sum = () => { let v = prod(); for (;;) { if (isO("+")) { i++; v = pAdd(v, prod()); } else if (isO("-")) { i++; v = pAdd(v, pNeg(prod())); } else return v; } };
        const r = sum(); if (i < toks.length) throw new PlexityError("'" + nm + "': simbol '" + toks[i].v + "' tidak terduga."); return r;
      };
      const pOf = (nm, x) => { if (typeof x === "number") { if (!Number.isFinite(x)) throw new PlexityError("'" + nm + "' tidak menerima tak hingga atau NaN."); return parseExpr(nm, String(x)); } return parseExpr(nm, S2(nm, x)); };
      const eqOf = (nm, x) => { const s = S2(nm, x); const k = s.indexOf("="); if (k < 0) return parseExpr(nm, s); return pAdd(parseExpr(nm, s.slice(0, k)), pNeg(parseExpr(nm, s.slice(k + 1)))); };
      const varKey = (nm, v) => { const s = S2(nm, v); if (!/^[A-Za-z_][A-Za-z_0-9]*$/.test(s)) throw new PlexityError("'" + nm + "': nama variabel tidak valid."); return symAtom(s); };
      const single = (c, m) => { const p = new Map(); addT(p, c, m); return p; };
      const ONEP = () => pC(ONE);
      const antiVal = (name, u) => { if (name === "sin") return pNeg(mkFn("cos", u)); if (name === "cos") return mkFn("sin", u); return mkFn("exp", u); };
      function aDiff(k, v) {
        const at = ATOMS.get(k);
        if (at.t === "sym") return k === v ? ONEP() : new Map();
        if (at.t === "const") return new Map();
        if (at.t === "par") return pDiff(at.base, v);
        const du = pDiff(at.arg, v); if (!du.size) return new Map(); const u = at.arg, self = pA(k); let o;
        switch (at.name) {
          case "sin": o = mkFn("cos", u); break; case "cos": o = pNeg(mkFn("sin", u)); break; case "tan": o = pAdd(ONEP(), ppow(self, [2n, 1n])); break;
          case "exp": o = self; break; case "log": o = ppow(u, [-1n, 1n]); break; case "atan": o = ppow(pAdd(ONEP(), ppow(u, [2n, 1n])), [-1n, 1n]); break;
          case "sinh": o = mkFn("cosh", u); break; case "cosh": o = mkFn("sinh", u); break; default: o = pAdd(ONEP(), pNeg(ppow(self, [2n, 1n])));
        }
        return pMul(o, du);
      }
      function pDiff(p, v) {
        let out = new Map();
        for (const t of p.values()) for (const [k, e] of t.m) { const d = aDiff(k, v); if (!d.size) continue; const rest = mkMono(t.m.map(([kk, ee]) => (kk === k ? [kk, rAdd(ee, [-1n, 1n])] : [kk, ee]))); out = pAdd(out, pMul(single(rMul(t.c, e), rest), d)); }
        return out;
      }
      function pSubs(p, v, q) {
        const cache = new Map(), val = (k) => { if (cache.has(k)) return cache.get(k); const at = ATOMS.get(k); let r; if (at.t === "sym") r = k === v ? q : pA(k); else if (at.t === "const") r = pA(k); else if (at.t === "par") r = pSubs(at.base, v, q); else r = mkFn(at.name, pSubs(at.arg, v, q)); cache.set(k, r); return r; };
        let out = new Map(); for (const t of p.values()) { let term = pC(t.c); for (const [k, e] of t.m) term = pMul(term, ppow(val(k), e)); out = pAdd(out, term); } return out;
      }
      const numAtom = (k, env) => { const at = ATOMS.get(k); if (at.t === "sym") { if (!env.has(at.name)) throw new PlexityError("'hitung': nilai untuk '" + at.name + "' belum diberikan."); return env.get(at.name); } if (at.t === "const") return at.name === "pi" ? Math.PI : Math.E; if (at.t === "par") return pNum(at.base, env); const u = pNum(at.arg, env); return Math[at.name](u); };
      function pNum(p, env) { let s = 0; for (const t of p.values()) { let v = rNum(t.c); for (const [k, e] of t.m) v *= Math.pow(numAtom(k, env), rNum(e)); s += v; } return s; }
      const freeVars = (p) => { const s = new Set(); const walk = (q) => { for (const t of q.values()) for (const [k] of t.m) { const at = ATOMS.get(k); if (at.t === "sym") s.add(at.name); else if (at.t === "par") walk(at.base); else if (at.t === "fn") walk(at.arg); } }; walk(p); return s; };
      const dependsOn = (k, v) => { const at = ATOMS.get(k); if (at.t === "sym") return k === v; if (at.t === "const") return false; return freeVars(at.t === "par" ? at.base : at.arg).has(ATOMS.get(v).name); };
      const linearIn = (u, v) => { const d = pDiff(u, v); if (!isCst(d) || !d.size) return null; const a = cOf(d); const b = pAdd(u, pNeg(pMul(d, pA(v)))); return isCst(b) || !freeVars(b).has(ATOMS.get(v).name) ? { a, b } : null; };
      const integTerm = (t, v, whole) => {
        const dep = t.m.filter(([k]) => dependsOn(k, v)), indep = t.m.filter(([k]) => !dependsOn(k, v));
        const fail = () => { throw new PlexityError("'integrate': belum bisa mengintegralkan suku " + pstr(single(t.c, t.m)) + "."); };
        const coef = single(t.c, indep);
        if (!dep.length) return pMul(coef, pA(v));
        if (dep.length === 1 && dep[0][0] === v) { const r = dep[0][1]; if (rEq(r, [-1n, 1n])) return pMul(coef, mkFn("log", pA(v))); const r1 = rAdd(r, ONE); return pMul(coef, pScale(powAtom(v, r1), rInv(r1))); }
        if (dep.length === 1) { const [k, e] = dep[0], at = ATOMS.get(k);
          if (at.t === "par") { const L = linearIn(at.base, v); if (!L || rZ(L.a)) fail(); if (rEq(e, [-1n, 1n])) return pMul(coef, pScale(mkFn("log", at.base), rInv(L.a))); const e1 = rAdd(e, ONE); return pMul(coef, pScale(powAtom(k, e1), rInv(rMul(L.a, e1)))); }
          if (at.t === "fn" && rEq(e, ONE) && ["sin", "cos", "exp"].includes(at.name)) { const L = linearIn(at.arg, v); if (!L || rZ(L.a)) fail(); return pMul(coef, pScale(antiVal(at.name, at.arg), rInv(L.a))); } }
        const vs = dep.filter(([k]) => k === v), fs = dep.filter(([k]) => k !== v);
        if (vs.length === 1 && rInt(vs[0][1]) && rSg(vs[0][1]) >= 0 && fs.length === 1 && rEq(fs[0][1], ONE)) {
          const at = ATOMS.get(fs[0][0]);
          if (at.t === "fn" && ["sin", "cos", "exp"].includes(at.name)) {
            const L = linearIn(at.arg, v); if (!L || rZ(L.a)) fail(); const inv = rInv(L.a), u = at.arg;
            let st = { nm: at.name, c: ONE }, poly = single(ONE, vs), res = new Map(), sign = ONE;
            while (poly.size) { if (st.nm === "exp") st = { nm: "exp", c: rMul(st.c, inv) }; else if (st.nm === "sin") st = { nm: "cos", c: rMul(rNeg(st.c), inv) }; else st = { nm: "sin", c: rMul(st.c, inv) }; res = pAdd(res, pScale(pMul(poly, mkFn(st.nm, u)), rMul(sign, st.c))); poly = pDiff(poly, v); sign = rNeg(sign); }
            return pMul(coef, res);
          }
          if (at.t === "fn" && at.name === "log" && at.arg.size === 1 && at.arg.has(mkey([[v, ONE]])) && rEq(at.arg.get(mkey([[v, ONE]])).c, ONE)) { const r1 = rAdd(vs[0][1], ONE), xr = powAtom(v, r1); return pMul(coef, pAdd(pScale(pMul(xr, pA(fs[0][0])), rInv(r1)), pNeg(pScale(xr, rInv(rMul(r1, r1)))))); }
        }
        if (vs.length === 0 && fs.length === 1 && rEq(fs[0][1], ONE)) { const at = ATOMS.get(fs[0][0]); if (at.t === "fn" && at.name === "log" && at.arg.size === 1 && at.arg.has(mkey([[v, ONE]])) && rEq(at.arg.get(mkey([[v, ONE]])).c, ONE)) return pMul(coef, pAdd(pMul(pA(v), pA(fs[0][0])), pNeg(pA(v)))); }
        return fail();
      };
      const integP = (nm, p, v) => { let out = new Map(); for (const t of p.values()) out = pAdd(out, integTerm(t, v)); return out; };
      const divsOf = (n) => { n = n < 0n ? -n : n; const r = []; for (let f = 1n; f * f <= n && f < 3000000n; f++) if (n % f === 0n) { r.push(f); if (f * f !== n) r.push(n / f); } return r; };
      const toInts = (cur) => { let l = 1n; for (const c of cur) l = l * c[1] / gcdB(l, c[1]); return cur.map((c) => c[0] * (l / c[1])); };
      const ratFind = (cur) => { const ic = toInts(cur); const a0 = ic[ic.length - 1], an = ic[0]; if (a0 === 0n) return ZERO; for (const p1 of divsOf(a0)) for (const q1 of divsOf(an)) for (const sg of [1n, -1n]) { const r = R(sg * p1, q1); let s = ZERO; for (const c of cur) s = rAdd(rMul(s, r), c); if (rZ(s)) return r; } return null; };
      const deflate = (cur, r) => { const out = []; let carry = ZERO; for (const c of cur) { carry = rAdd(rMul(carry, r), c); out.push(carry); } out.pop(); return out; };
      const polyCoefs = (nm, p, v) => { const vn = ATOMS.get(v).name; if (Array.from(freeVars(p)).some((x) => x !== vn)) throw new PlexityError("'" + nm + "' hanya untuk satu variabel (" + vn + ")."); const cs = new Map(); let minE = null, maxE = null; for (const t of p.values()) { let e = ZERO; for (const [k, x] of t.m) { if (k === v) e = x; else throw new PlexityError("'" + nm + "' hanya mendukung polinomial dalam " + vn + "."); } if (!rInt(e)) throw new PlexityError("'" + nm + "' hanya mendukung polinomial dalam " + vn + "."); const ex = Number(e[0]); cs.set(ex, t.c); minE = minE === null ? ex : Math.min(minE, ex); maxE = maxE === null ? ex : Math.max(maxE, ex); } if (minE === null) return { co: [], minE: 0 }; const co = []; for (let i = maxE; i >= minE; i--) co.push(cs.get(i) || ZERO); return { co, minE }; };
      const rootsOf = (nm, p, v) => {
        const { co, minE } = polyCoefs(nm, p, v); if (!co.length) return []; const exact = []; if (minE > 0) exact.push(pC(ZERO));
        let cur = co.slice(); const seen = [];
        while (cur.length > 1) { const r = ratFind(cur); if (!r) break; if (!seen.some((x) => rEq(x, r))) { seen.push(r); exact.push(pC(r)); } cur = deflate(cur, r); }
        const num = [];
        if (cur.length === 3) { const [a, b, c] = cur; const D = rAdd(rMul(b, b), rMul(R(-4n), rMul(a, c))); if (rSg(D) > 0) { const sq = ppow(pC(D), [1n, 2n]), inv2a = rInv(rMul(R(2n), a)); for (const s of [1n, -1n]) exact.push(pScale(pAdd(pC(rNeg(b)), pScale(sq, R(s))), inv2a)); } }
        else if (cur.length > 3) { const n = cur.length - 1, c = cur.map((x) => rNum(x) / rNum(cur[0])), re = [], im = [], rad = 1 + Math.max(...c.slice(1).map(Math.abs)); for (let i = 0; i < n; i++) { const ang = 2 * Math.PI * i / n + 0.4; re.push(rad * Math.cos(ang)); im.push(rad * Math.sin(ang)); } for (let it = 0; it < 2000; it++) { for (let i = 0; i < n; i++) { let vr = 1, vi = 0; for (let k = 1; k <= n; k++) { const nr = vr * re[i] - vi * im[i] + c[k], ni = vr * im[i] + vi * re[i]; vr = nr; vi = ni; } let dr = 1, di = 0; for (let j = 0; j < n; j++) if (j !== i) { const xr = re[i] - re[j], xi = im[i] - im[j], nr = dr * xr - di * xi, ni = dr * xi + di * xr; dr = nr; di = ni; } const den = dr * dr + di * di || 1e-300; re[i] -= (vr * dr + vi * di) / den; im[i] -= (vi * dr - vr * di) / den; } } for (let i = 0; i < n; i++) if (Math.abs(im[i]) < 1e-6) num.push(re[i]); }
        const items = exact.map((q) => ({ s: pstr(q), x: pNum(q, new Map()) })).concat(num.map((x) => ({ s: String(Number(x.toPrecision(12))), x })));
        items.sort((p1, q1) => p1.x - q1.x); const kept = []; for (const it of items) if (!kept.some((s) => Math.abs(s.x - it.x) < 1e-9)) kept.push(it); return kept.map((s) => s.s);
      };
      const exprArg = (nm, a, i) => { if (a.length <= i) throw new PlexityError("'" + nm + "' membutuhkan ekspresi."); return pOf(nm, a[i]); };
      mod("sympxy", {
        expand: (a) => { needN("expand", a, 1); return pstr(pOf("expand", a[0])); },
        simplify: (a) => { needN("simplify", a, 1); return pstr(pOf("simplify", a[0])); },
        diff: (a) => { needN("diff", a, 2, 3); let p = pOf("diff", a[0]); const v = varKey("diff", a[1]), n = a.length === 3 ? posInt("diff", a[2], 0, 20) : 1; for (let i = 0; i < n; i++) p = pDiff(p, v); return pstr(p); },
        integrate: (a) => { needN("integrate", a, 2, 4); const p = pOf("integrate", a[0]), v = varKey("integrate", a[1]); const F = integP("integrate", p, v); if (a.length === 2) return pstr(F); if (a.length !== 4) throw new PlexityError("'integrate' membutuhkan batas bawah dan atas sekaligus."); return pstr(pAdd(pSubs(F, v, pOf("integrate", a[3])), pNeg(pSubs(F, v, pOf("integrate", a[2]))))); },
        subs: (a) => { needN("subs", a, 3); return pstr(pSubs(pOf("subs", a[0]), varKey("subs", a[1]), pOf("subs", a[2]))); },
        evalf: (a) => { needN("evalf", a, 1, 2); const p = pOf("evalf", a[0]), env = new Map(); if (a.length === 2) { if (!(a[1] instanceof Map)) throw new PlexityError("'evalf' membutuhkan kamus nilai variabel."); for (const [k, v] of a[1]) env.set(k, N2("evalf", v)); } return pNum(p, env); },
        solve: (a) => { needN("solve", a, 2); return rootsOf("solve", eqOf("solve", a[0]), varKey("solve", a[1])); },
        solve_linear: (a) => { needN("solve_linear", a, 2); const eqs = L2("solve_linear", a[0]).map((e) => eqOf("solve_linear", e)), vs = L2("solve_linear", a[1]).map((v) => varKey("solve_linear", v)); if (eqs.length !== vs.length) throw new PlexityError("'solve_linear' membutuhkan persamaan sebanyak variabel."); const n = vs.length, M = eqs.map((p) => { const row = new Array(n + 1).fill(ZERO); for (const t of p.values()) { if (t.m.length === 0) row[n] = rNeg(t.c); else if (t.m.length === 1 && rEq(t.m[0][1], ONE) && vs.includes(t.m[0][0])) row[vs.indexOf(t.m[0][0])] = rAdd(row[vs.indexOf(t.m[0][0])], t.c); else throw new PlexityError("'solve_linear' hanya untuk persamaan linear dalam variabel yang diberikan."); } return row; }); for (let c = 0; c < n; c++) { let p = -1; for (let r = c; r < n; r++) if (!rZ(M[r][c])) { p = r; break; } if (p < 0) throw new PlexityError("'solve_linear': sistem tidak punya solusi tunggal."); [M[p], M[c]] = [M[c], M[p]]; const iv = rInv(M[c][c]); M[c] = M[c].map((x) => rMul(x, iv)); for (let r = 0; r < n; r++) if (r !== c && !rZ(M[r][c])) { const f = M[r][c]; M[r] = M[r].map((x, j) => rAdd(x, rNeg(rMul(f, M[c][j])))); } } const m = new Map(); vs.forEach((v, i) => m.set(ATOMS.get(v).name, rStr(M[i][n]))); return m; },
        factor: (a) => { needN("factor", a, 1); const p = pOf("factor", a[0]); const vars = Array.from(freeVars(p)); if (vars.length !== 1) return pstr(p); const v = varKey("factor", vars[0]); let rs; try { rs = rootsOfRat(p, v); } catch (e) { return pstr(p); } return rs; },
        degree: (a) => { needN("degree", a, 2); const p = pOf("degree", a[0]), v = varKey("degree", a[1]); let d = 0; for (const t of p.values()) for (const [k, e] of t.m) if (k === v) d = Math.max(d, rNum(e)); return d; },
        coeff: (a) => { needN("coeff", a, 3); const p = pOf("coeff", a[0]), v = varKey("coeff", a[1]), n = Z2("coeff", a[2]); let out = new Map(); for (const t of p.values()) { const e = t.m.find(([k]) => k === v); const ex = e ? e[1] : ZERO; if (rEq(ex, R(BigInt(n)))) addT(out, t.c, t.m.filter(([k]) => k !== v)); } return pstr(out); },
        symbols: (a) => { needN("symbols", a, 1); return Array.from(freeVars(pOf("symbols", a[0]))).sort(); },
      });
      const rootsOfRat = (p, v) => {
        const { co, minE } = polyCoefs("factor", p, v); if (co.length < 2 && minE <= 0) return pstr(p);
        const roots = new Map(); if (minE > 0) roots.set("0", { r: ZERO, n: minE }); let cur = co.slice(), lead = ONE;
        while (cur.length > 1) { const r = ratFind(cur); if (!r) break; const key = rStr(r); roots.set(key, { r, n: (roots.has(key) ? roots.get(key).n : 0) + 1 }); lead = rMul(lead, R(1n, r[1])); cur = deflate(cur, r); }
        let l = 1n; for (const c of cur) l = l * c[1] / gcdB(l, c[1]); let g = 0n; for (const c of cur) g = gcdB(g, c[0] * (l / c[1])); let sc = R(g, l); if (rSg(cur[0]) < 0) sc = rNeg(sc); cur = cur.map((c) => rMul(c, rInv(sc))); lead = rMul(lead, sc);
        const parts = Array.from(roots.values()).sort((x, y) => Math.abs(rNum(x.r)) - Math.abs(rNum(y.r)) || rNum(y.r) - rNum(x.r)).map(({ r, n }) => { const f = pAdd(pScale(pA(v), R(r[1])), pC(R(-r[0]))), s = pstr(f); const base = f.size === 1 ? s : "(" + s + ")"; return base + (n > 1 ? "**" + n : ""); });
        if (cur.length > 1) { const rest = new Map(); cur.forEach((c, i) => addT(rest, c, i === cur.length - 1 ? [] : mkMono([[v, R(BigInt(cur.length - 1 - i))]]))); parts.push(parts.length || !rEq(lead, ONE) ? "(" + pstr(rest) + ")" : pstr(rest)); } else lead = rMul(lead, cur[0]);
        const lc = rEq(lead, ONE) ? "" : rEq(lead, [-1n, 1n]) ? "-" : rStr(lead) + (parts.length ? "*" : "");
        return parts.length ? lc + parts.join("*") : rStr(lead);
      };
    }

    {
      const kk = (v) => (v === null ? "n:" : typeof v + ":" + String(v));
      const seqOf = (nm, v) => { if (typeof v === "string") return Array.from(v); return L2(nm, v); };
      const cnt = (nm, v) => { if (v instanceof Map) { for (const n of v.values()) if (!Number.isInteger(n)) throw new PlexityError("'" + nm + "': hitungan harus bilangan bulat."); return new Map(v); } const m = new Map(); for (const x of seqOf(nm, v)) { if (x !== null && typeof x === "object") throw new PlexityError("'" + nm + "' tidak menerima daftar/kamus sebagai elemen."); m.set(x, (m.get(x) || 0) + 1); } return m; };
      const comb = (nm, a, b, f, keepNeg) => { const x = cnt(nm, a), y = cnt(nm, b), out = new Map(); const keys = new Set([...x.keys(), ...y.keys()]); for (const k of keys) { const v = f(x.get(k) || 0, y.get(k) || 0); if (keepNeg ? v !== 0 : v > 0) out.set(k, v); } return out; };
      mod("collxections", {
        Counter: (a) => { needN("Counter", a, 1); return cnt("Counter", a[0]); },
        most_common: (a) => { needN("most_common", a, 1, 2); const c = cnt("most_common", a[0]), r = Array.from(c, ([k, v]) => [k, v]).sort((p, q) => q[1] - p[1]); return a.length === 2 && a[1] !== null ? r.slice(0, posInt("most_common", a[1], 0, 1e9)) : r; },
        counter_add: (a) => { needN("counter_add", a, 2); return comb("counter_add", a[0], a[1], (p, q) => p + q, false); },
        counter_sub: (a) => { needN("counter_sub", a, 2); return comb("counter_sub", a[0], a[1], (p, q) => p - q, false); },
        counter_and: (a) => { needN("counter_and", a, 2); return comb("counter_and", a[0], a[1], (p, q) => Math.min(p, q), false); },
        counter_or: (a) => { needN("counter_or", a, 2); return comb("counter_or", a[0], a[1], (p, q) => Math.max(p, q), false); },
        elements: (a) => { needN("elements", a, 1); const out = []; for (const [k, v] of cnt("elements", a[0])) for (let i = 0; i < v; i++) out.push(k); if (out.length > 1000000) throw new PlexityError("'elements' menghasilkan terlalu banyak elemen."); return out; },
        total: (a) => { needN("total", a, 1); let s = 0; for (const v of cnt("total", a[0]).values()) s += v; return s; },
        rotate: (a) => { needN("rotate", a, 1, 2); const l = L2("rotate", a[0]), n = a.length === 2 ? Z2("rotate", a[1]) : 1; if (!l.length) return []; const k = ((n % l.length) + l.length) % l.length; return l.slice(l.length - k).concat(l.slice(0, l.length - k)); },
        appendleft: (a) => { needN("appendleft", a, 2, 3); const r = [a[1]].concat(L2("appendleft", a[0])); return a.length === 3 && a[2] !== null ? r.slice(0, posInt("appendleft", a[2], 0, 1e9)) : r; },
        popleft: (a) => { needN("popleft", a, 1); const l = L2("popleft", a[0]); if (!l.length) throw new PlexityError("'popleft' pada daftar kosong."); return [l[0], l.slice(1)]; },
        group_pairs: (a) => { needN("group_pairs", a, 1); const m = new Map(); for (const p of L2("group_pairs", a[0])) { const q = L2("group_pairs", p); if (q.length !== 2) throw new PlexityError("'group_pairs' membutuhkan daftar pasangan [kunci, nilai]."); if (!m.has(q[0])) m.set(q[0], []); m.get(q[0]).push(q[1]); } return m; },
        chainmap: (a) => { const out = new Map(); for (let i = a.length - 1; i >= 0; i--) { if (!(a[i] instanceof Map)) throw new PlexityError("'chainmap' membutuhkan kamus."); for (const [k, v] of a[i]) out.set(k, v); } const first = new Map(); for (const m of a) for (const [k, v] of m) if (!first.has(k)) first.set(k, v); return first; },
        namedtuple: (a) => { needN("namedtuple", a, 2); const ks = L2("namedtuple", a[0]).map((k) => S2("namedtuple", k)), vs = L2("namedtuple", a[1]); if (ks.length !== vs.length) throw new PlexityError("'namedtuple' membutuhkan nama dan nilai sama banyak."); return new Map(ks.map((k, i) => [k, vs[i]])); },
      });
    }

    {
      const rb = (nm, n) => { const c = globalThis.crypto; if (!c || !c.getRandomValues) throw new PlexityError("'" + nm + "' tidak tersedia di lingkungan ini (tidak ada crypto)."); const out = new Uint8Array(n); for (let i = 0; i < n; i += 65536) c.getRandomValues(out.subarray(i, Math.min(n, i + 65536))); return out; };
      const nb = (nm, a, i) => (a.length > i && a[i] !== null ? posInt(nm, a[i], 1, 100000) : 32);
      const b64 = (u) => { let s = ""; for (const x of u) s += String.fromCharCode(x); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
      const below = (nm, n) => { if (!Number.isInteger(n) || n < 1 || n > 2 ** 48) throw new PlexityError("'" + nm + "' membutuhkan bilangan bulat 1 sampai 2^48."); const lim = Math.floor(2 ** 53 / n) * n; for (;;) { const b = rb(nm, 7); let v = 0; for (let i = 0; i < 6; i++) v = v * 256 + b[i]; v = v * 32 + (b[6] & 31); if (v < lim) return v % n; } };
      mod("secrxets", {
        token_hex: (a) => { needN("token_hex", a, 0, 1); return Array.from(rb("token_hex", nb("token_hex", a, 0)), (x) => x.toString(16).padStart(2, "0")).join(""); },
        token_urlsafe: (a) => { needN("token_urlsafe", a, 0, 1); return b64(rb("token_urlsafe", nb("token_urlsafe", a, 0))); },
        token_bytes: (a) => { needN("token_bytes", a, 0, 1); return Array.from(rb("token_bytes", nb("token_bytes", a, 0))); },
        randbelow: (a) => { needN("randbelow", a, 1); return below("randbelow", a[0]); },
        randbits: (a) => { needN("randbits", a, 1); const k = posInt("randbits", a[0], 1, 52); return below("randbits", 2 ** k); },
        choice: (a) => { needN("choice", a, 1); const l = a[0] && typeof a[0] === "string" ? Array.from(a[0]) : L2("choice", a[0]); if (!l.length) throw new PlexityError("'choice' membutuhkan urutan yang tidak kosong."); return l[below("choice", l.length)]; },
        compare_digest: (a) => { needN("compare_digest", a, 2); const x = new TextEncoder().encode(S2("compare_digest", a[0])), y = new TextEncoder().encode(S2("compare_digest", a[1])); let d = x.length ^ y.length; for (let i = 0; i < Math.max(x.length, y.length); i++) d |= (x[i] || 0) ^ (y[i] || 0); return d === 0; },
        password: (a) => { needN("password", a, 0, 2); const n = a.length > 0 && a[0] !== null ? posInt("password", a[0], 4, 1000) : 16, set = a.length > 1 && a[1] !== null ? S2("password", a[1]) : "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%^&*"; const cs = Array.from(set); if (cs.length < 2) throw new PlexityError("'password' membutuhkan minimal 2 karakter pilihan."); let out = ""; for (let i = 0; i < n; i++) out += cs[below("password", cs.length)]; return out; },
      });
    }

    {
      const now = () => (globalThis.performance && performance.now ? performance.now() : Date.now());
      const one = async (f, args) => { const t0 = now(); const r = await I.callValue(f, args, null); return [r, (now() - t0) / 1000]; };
      mod("timxeit", {
        ukur: async (a) => { needN("ukur", a, 1, 2); fnArg("ukur", a[0]); return one(a[0], a.length === 2 ? L2("ukur", a[1]) : []); },
        timeit: async (a) => { needN("timeit", a, 1, 2); fnArg("timeit", a[0]); const n = a.length === 2 ? posInt("timeit", a[1], 1, 10000000) : 1000; const t0 = now(); for (let i = 0; i < n; i++) await I.callValue(a[0], [], null); return (now() - t0) / 1000; },
        rata: async (a) => { needN("rata", a, 1, 2); fnArg("rata", a[0]); const n = a.length === 2 ? posInt("rata", a[1], 1, 10000000) : 1000; const t0 = now(); for (let i = 0; i < n; i++) await I.callValue(a[0], [], null); return (now() - t0) / 1000 / n; },
        repeat: async (a) => { needN("repeat", a, 1, 3); fnArg("repeat", a[0]); const r = a.length > 1 ? posInt("repeat", a[1], 1, 1000) : 5, n = a.length > 2 ? posInt("repeat", a[2], 1, 10000000) : 1000, out = []; for (let j = 0; j < r; j++) { const t0 = now(); for (let i = 0; i < n; i++) await I.callValue(a[0], [], null); out.push((now() - t0) / 1000); } return out; },
        bandingkan: async (a) => { needN("bandingkan", a, 1, 2); if (!(a[0] instanceof Map)) throw new PlexityError("'bandingkan' membutuhkan kamus nama ke fungsi."); const n = a.length === 2 ? posInt("bandingkan", a[1], 1, 10000000) : 1000, out = []; for (const [k, f] of a[0]) { fnArg("bandingkan", f); const t0 = now(); for (let i = 0; i < n; i++) await I.callValue(f, [], null); out.push([k, (now() - t0) / 1000 / n]); } return out.sort((p, q) => p[1] - q[1]); },
        sekarang: () => now() / 1000,
      });
    }
    mod("kata", {
      jumlah_kata: (a) => { needN("jumlah_kata", a, 1); const t = S2("jumlah_kata", a[0]).trim(); return t ? t.split(/\s+/).length : 0; },
      palindrom: (a) => { needN("palindrom", a, 1); const t = Array.from(S2("palindrom", a[0]).toLowerCase()).filter((c) => /[\p{L}\p{N}]/u.test(c)); return t.length > 0 && t.join("") === t.slice().reverse().join(""); },
      anagram: (a) => { needN("anagram", a, 2); const f = (s) => Array.from(S2("anagram", s).toLowerCase()).filter((c) => /[\p{L}\p{N}]/u.test(c)).sort().join(""); return f(a[0]) === f(a[1]); },
      slug: (a) => { needN("slug", a, 1); return S2("slug", a[0]).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, ""); },
      balik_kata: (a) => { needN("balik_kata", a, 1); return S2("balik_kata", a[0]).split(/\s+/).reverse().join(" "); },
      jumlah_vokal: (a) => { needN("jumlah_vokal", a, 1); return (S2("jumlah_vokal", a[0]).toLowerCase().match(/[aiueo]/g) || []).length; },
      judul: (a) => { needN("judul", a, 1); return S2("judul", a[0]).toLowerCase().replace(/(^|\s)(\p{L})/gu, (m, p, c) => p + c.toUpperCase()); },
      hitung_sub: (a) => { needN("hitung_sub", a, 2); const t = S2("hitung_sub", a[0]), s = S2("hitung_sub", a[1]); if (!s) return 0; let n = 0, i = t.indexOf(s); while (i >= 0) { n++; i = t.indexOf(s, i + s.length); } return n; },
      rata_tengah: (a) => { needN("rata_tengah", a, 2, 3); const t = S2("rata_tengah", a[0]), w = Z2("rata_tengah", a[1]), f = a.length > 2 ? S2("rata_tengah", a[2]) : " "; if (Array.from(f).length !== 1) throw new PlexityError("'rata_tengah' membutuhkan satu karakter pengisi."); const g = w - Array.from(t).length; if (g <= 0) return t; const l = Math.floor(g / 2); return f.repeat(l) + t + f.repeat(g - l); },
      hitung_huruf: (a) => { needN("hitung_huruf", a, 1); const m = new Map(); for (const c of Array.from(S2("hitung_huruf", a[0]).toLowerCase())) if (/\p{L}/u.test(c)) m.set(c, (m.get(c) || 0) + 1); return m; },
      sensor: (a) => { needN("sensor", a, 1, 3); const t = Array.from(S2("sensor", a[0])), k = a.length > 1 ? Z2("sensor", a[1]) : 2, g = a.length > 2 ? S2("sensor", a[2]) : "*"; return t.map((c, i) => (i < k || /\s/.test(c) ? c : g)).join(""); },
      singkat: (a) => { needN("singkat", a, 2, 3); const t = Array.from(S2("singkat", a[0])), k = Z2("singkat", a[1]); return t.length <= k ? t.join("") : t.slice(0, Math.max(0, k)).join("") + (a.length > 2 ? S2("singkat", a[2]) : "..."); },
      kata_terpanjang: (a) => { needN("kata_terpanjang", a, 1); const w = S2("kata_terpanjang", a[0]).split(/\s+/).filter(Boolean); return w.reduce((b, c) => (Array.from(c).length > Array.from(b).length ? c : b), ""); },
    });
    mod("susunan", {
      irisan: (a) => { needN("irisan", a, 2); return uniq2(L2("irisan", a[0]).filter((x) => has2(L2("irisan", a[1]), x))); },
      gabungan: (a) => { needN("gabungan", a, 2); return uniq2(L2("gabungan", a[0]).concat(L2("gabungan", a[1]))); },
      selisih: (a) => { needN("selisih", a, 2); return uniq2(L2("selisih", a[0]).filter((x) => !has2(L2("selisih", a[1]), x))); },
      transpos: (a) => { needN("transpos", a, 1); const m = L2("transpos", a[0]); return m.length ? m[0].map((_, j) => m.map((r) => r[j])) : []; },
      permutasi: (a) => { needN("permutasi", a, 1); const d = L2("permutasi", a[0]); if (d.length > 8) throw new PlexityError("'permutasi' dibatasi 8 item."); const out = []; const rec = (cur, rest) => { if (!rest.length) { out.push(cur); return; } rest.forEach((x, i) => rec(cur.concat([x]), rest.filter((_, j) => j !== i))); }; rec([], d); return out; },
      kombinasi: (a) => { needN("kombinasi", a, 2); const d = L2("kombinasi", a[0]), k = Z2("kombinasi", a[1]); const out = []; const rec = (s, cur) => { if (out.length > 5000) throw new PlexityError("'kombinasi' menghasilkan terlalu banyak."); if (cur.length === k) { out.push(cur); return; } for (let i = s; i < d.length; i++) rec(i + 1, cur.concat([d[i]])); }; if (k >= 0) rec(0, []); return out; },
      acak_urut: (a) => { needN("acak_urut", a, 1); const d = L2("acak_urut", a[0]).slice(); for (let i = d.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; } return d; },
      ratakan_dalam: (a) => { needN("ratakan_dalam", a, 1); const f = (x) => (Array.isArray(x) ? x.reduce((o, y) => o.concat(f(y)), []) : [x]); return f(L2("ratakan_dalam", a[0])); },
      jumlah_kumulatif: (a) => { needN("jumlah_kumulatif", a, 1); let s = 0; return L2("jumlah_kumulatif", a[0]).map((x) => (s += N2("jumlah_kumulatif", x))); },
      berpasangan: (a) => { needN("berpasangan", a, 1); const d = L2("berpasangan", a[0]); const o = []; for (let i = 0; i + 1 < d.length; i++) o.push([d[i], d[i + 1]]); return o; },
      selisih_berurutan: (a) => { needN("selisih_berurutan", a, 1); const d = L2("selisih_berurutan", a[0]); const o = []; for (let i = 0; i + 1 < d.length; i++) o.push(N2("selisih_berurutan", d[i + 1]) - N2("selisih_berurutan", d[i])); return o; },
    });
    mod("bilangan", {
      prima: (a) => { needN("prima", a, 1); return isPrime(Z2("prima", a[0])); },
      prima_hingga: (a) => { needN("prima_hingga", a, 1); const n3 = Z2("prima_hingga", a[0]); if (n3 > 1000000) throw new PlexityError("'prima_hingga' dibatasi 1.000.000."); const s = new Uint8Array(n3 + 1); const o = []; for (let i = 2; i <= n3; i++) { if (!s[i]) { o.push(i); for (let j = i * i; j <= n3; j += i) s[j] = 1; } } return o; },
      faktor_prima: (a) => { needN("faktor_prima", a, 1); let n3 = Z2("faktor_prima", a[0]); if (n3 < 2) return []; const o = []; for (let p = 2; p * p <= n3; p++) while (n3 % p === 0) { o.push(p); n3 /= p; } if (n3 > 1) o.push(n3); return o; },
      faktor: (a) => { needN("faktor", a, 1); const n3 = Z2("faktor", a[0]); if (n3 < 1) throw new PlexityError("'faktor' membutuhkan bilangan positif."); const o = []; for (let i = 1; i * i <= n3; i++) if (n3 % i === 0) { o.push(i); if (i * i !== n3) o.push(n3 / i); } return o.sort((x, y) => x - y); },
      fibonacci: (a) => { needN("fibonacci", a, 1); const n3 = Z2("fibonacci", a[0]); if (n3 < 0 || n3 > 1000) throw new PlexityError("'fibonacci' menerima 0 sampai 1000."); let x = 0, y = 1; for (let i = 0; i < n3; i++) [x, y] = [y, x + y]; return x; },
      fpb: (a) => { needN("fpb", a, 2); return gcd(Z2("fpb", a[0]), Z2("fpb", a[1])); },
      kpk: (a) => { needN("kpk", a, 2); const x = Z2("kpk", a[0]), y = Z2("kpk", a[1]); return x === 0 || y === 0 ? 0 : Math.abs(x * y) / gcd(x, y); },
      kombinasi: (a) => { needN("kombinasi", a, 2); const n3 = Z2("kombinasi", a[0]), k = Z2("kombinasi", a[1]); if (k < 0 || k > n3) return 0; let r = 1; for (let i = 1; i <= Math.min(k, n3 - k); i++) r = r * (n3 - i + 1) / i; return Math.round(r); },
      ke_biner: (a) => { needN("ke_biner", a, 1); return Z2("ke_biner", a[0]).toString(2); },
      dari_biner: (a) => { needN("dari_biner", a, 1); const t = S2("dari_biner", a[0]); if (!/^[01]+$/.test(t)) throw new PlexityError("'dari_biner' membutuhkan teks 0 dan 1."); return parseInt(t, 2); },
      ke_heksa: (a) => { needN("ke_heksa", a, 1); return Z2("ke_heksa", a[0]).toString(16); },
      dari_heksa: (a) => { needN("dari_heksa", a, 1); const t = S2("dari_heksa", a[0]).replace(/^0x/i, ""); if (!/^[0-9a-fA-F]+$/.test(t)) throw new PlexityError("'dari_heksa' membutuhkan teks heksadesimal."); return parseInt(t, 16); },
      genap: (a) => { needN("genap", a, 1); return Z2("genap", a[0]) % 2 === 0; },
      ganjil: (a) => { needN("ganjil", a, 1); return Math.abs(Z2("ganjil", a[0]) % 2) === 1; },
      batasi: (a) => { needN("batasi", a, 3); const x = N2("batasi", a[0]), lo = N2("batasi", a[1]), hi = N2("batasi", a[2]); if (lo > hi) throw new PlexityError("'batasi' membutuhkan batas bawah yang tidak lebih besar dari batas atas."); return Math.min(hi, Math.max(lo, x)); },
      persen: (a) => { needN("persen", a, 2, 3); const p = N2("persen", a[0]), t = N2("persen", a[1]), d = a.length > 2 ? Z2("persen", a[2]) : 1; if (t === 0) throw new PlexityError("'persen' tidak bisa membagi dengan 0."); if (d < 0 || d > 10) throw new PlexityError("'persen' menerima desimal 0 sampai 10."); const f = Math.pow(10, d); return Math.round(p / t * 100 * f) / f; },
      bulatkan_ke: (a) => { needN("bulatkan_ke", a, 2); const x = N2("bulatkan_ke", a[0]), k = N2("bulatkan_ke", a[1]); if (k <= 0) throw new PlexityError("'bulatkan_ke' membutuhkan kelipatan lebih dari 0."); return parseFloat((Math.round(x / k) * k).toPrecision(12)); },
      ke_romawi: (a) => { needN("ke_romawi", a, 1); let n3 = Z2("ke_romawi", a[0]); if (n3 < 1 || n3 > 3999) throw new PlexityError("'ke_romawi' menerima 1 sampai 3999."); let o = ""; for (const [v, s] of ROM) while (n3 >= v) { o += s; n3 -= v; } return o; },
      dari_romawi: (a) => { needN("dari_romawi", a, 1); let t = S2("dari_romawi", a[0]).toUpperCase(), r = 0; if (!/^[MDCLXVI]+$/.test(t)) throw new PlexityError("'dari_romawi' membutuhkan angka romawi."); for (const [v, s] of ROM) while (t.startsWith(s)) { r += v; t = t.slice(s.length); } return r; },
      terbilang: (a) => { needN("terbilang", a, 1); const n3 = Z2("terbilang", a[0]); if (Math.abs(n3) >= 1e15) throw new PlexityError("'terbilang' dibatasi di bawah 1 kuadriliun."); return n3 === 0 ? "nol" : (n3 < 0 ? "minus " : "") + terb(Math.abs(n3)); },
      digit: (a) => { needN("digit", a, 1); return Array.from(String(Math.abs(Z2("digit", a[0])))).map(Number); },
      jumlah_digit: (a) => { needN("jumlah_digit", a, 1); return Array.from(String(Math.abs(Z2("jumlah_digit", a[0])))).reduce((s, c) => s + Number(c), 0); },
      sempurna: (a) => { needN("sempurna", a, 1); const n3 = Z2("sempurna", a[0]); if (n3 < 2) return false; let s = 1; for (let i = 2; i * i <= n3; i++) if (n3 % i === 0) { s += i; if (i * i !== n3) s += n3 / i; } return s === n3; },
      armstrong: (a) => { needN("armstrong", a, 1); const t = String(Math.abs(Z2("armstrong", a[0]))); return Array.from(t).reduce((s, c) => s + Math.pow(Number(c), t.length), 0) === Math.abs(a[0]); },
    });
    mod("uang", {
      rupiah: (a) => { needN("rupiah", a, 1, 2); return "Rp " + ribu(N2("rupiah", a[0]), a.length > 1 ? Z2("rupiah", a[1]) : 0, ".", ","); },
      format_angka: (a) => { needN("format_angka", a, 1, 2); return ribu(N2("format_angka", a[0]), a.length > 1 ? Z2("format_angka", a[1]) : 0, ".", ","); },
      bunga_majemuk: (a) => { needN("bunga_majemuk", a, 3); return N2("bunga_majemuk", a[0]) * Math.pow(1 + N2("bunga_majemuk", a[1]) / 100, N2("bunga_majemuk", a[2])); },
      cicilan: (a) => { needN("cicilan", a, 3); const p = N2("cicilan", a[0]), r = N2("cicilan", a[1]) / 100 / 12, b = Z2("cicilan", a[2]); if (b < 1) throw new PlexityError("'cicilan' membutuhkan jumlah bulan minimal 1."); return r === 0 ? p / b : p * r / (1 - Math.pow(1 + r, -b)); },
      persen: (a) => { needN("persen", a, 2); const t = N2("persen", a[1]); if (t === 0) throw new PlexityError("'persen' tidak dapat membagi dengan nol."); return N2("persen", a[0]) / t * 100; },
      diskon: (a) => { needN("diskon", a, 2); return N2("diskon", a[0]) * (1 - N2("diskon", a[1]) / 100); },
      ppn: (a) => { needN("ppn", a, 1, 2); return N2("ppn", a[0]) * (1 + (a.length > 1 ? N2("ppn", a[1]) : 11) / 100); },
      kembalian: (a) => { needN("kembalian", a, 2); const k = N2("kembalian", a[1]) - N2("kembalian", a[0]); return k; },
    });
    mod("warna", {
      hex_ke_rgb: (a) => { needN("hex_ke_rgb", a, 1); return hexRgb("hex_ke_rgb", a[0]); },
      rgb_ke_hex: (a) => { needN("rgb_ke_hex", a, 3); return rgbHex(a.map((v) => N2("rgb_ke_hex", v))); },
      terang: (a) => { needN("terang", a, 2); const p = N2("terang", a[1]) / 100; return rgbHex(hexRgb("terang", a[0]).map((v) => v + (255 - v) * p)); },
      gelap: (a) => { needN("gelap", a, 2); const p = N2("gelap", a[1]) / 100; return rgbHex(hexRgb("gelap", a[0]).map((v) => v * (1 - p))); },
      campur: (a) => { needN("campur", a, 2, 3); const w = a.length > 2 ? N2("campur", a[2]) / 100 : 0.5, x = hexRgb("campur", a[0]), y = hexRgb("campur", a[1]); return rgbHex(x.map((v, i) => v * (1 - w) + y[i] * w)); },
      kecerahan: (a) => { needN("kecerahan", a, 1); const [r, g, b] = hexRgb("kecerahan", a[0]); return Math.round(0.299 * r + 0.587 * g + 0.114 * b); },
      acak: () => rgbHex([0, 0, 0].map(() => Math.floor(Math.random() * 256))),
      kontras: (a) => { needN("kontras", a, 1); const [r, g, b] = hexRgb("kontras", a[0]); return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? "#000000" : "#ffffff"; },
    });
    mod("satuan", {
      suhu: (a) => konv("suhu", a),
      panjang: (a) => konv("panjang", a),
      berat: (a) => konv("berat", a),
      luas: (a) => konv("luas", a),
      volume: (a) => konv("volume", a),
      durasi: (a) => { needN("durasi", a, 1); let s = Math.floor(Math.abs(N2("durasi", a[0]))); const h = Math.floor(s / 86400), j = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60), d = s % 60; const p = []; if (h) p.push(h + " hari"); if (j) p.push(j + " jam"); if (m) p.push(m + " menit"); if (d || !p.length) p.push(d + " detik"); return p.join(" "); },
      ukuran_berkas: (a) => { needN("ukuran_berkas", a, 1); let v = N2("ukuran_berkas", a[0]); const u = ["B", "KB", "MB", "GB", "TB"]; let i = 0; while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; } return (Math.round(v * 100) / 100) + " " + u[i]; },
    });
    mod("geometri", {
      luas_lingkaran: (a) => { needN("luas_lingkaran", a, 1); return Math.PI * N2("luas_lingkaran", a[0]) ** 2; },
      keliling_lingkaran: (a) => { needN("keliling_lingkaran", a, 1); return 2 * Math.PI * N2("keliling_lingkaran", a[0]); },
      luas_persegi_panjang: (a) => { needN("luas_persegi_panjang", a, 2); return N2("luas_persegi_panjang", a[0]) * N2("luas_persegi_panjang", a[1]); },
      luas_segitiga: (a) => { needN("luas_segitiga", a, 2); return N2("luas_segitiga", a[0]) * N2("luas_segitiga", a[1]) / 2; },
      luas_trapesium: (a) => { needN("luas_trapesium", a, 3); return (N2("luas_trapesium", a[0]) + N2("luas_trapesium", a[1])) * N2("luas_trapesium", a[2]) / 2; },
      volume_bola: (a) => { needN("volume_bola", a, 1); return 4 / 3 * Math.PI * N2("volume_bola", a[0]) ** 3; },
      volume_tabung: (a) => { needN("volume_tabung", a, 2); return Math.PI * N2("volume_tabung", a[0]) ** 2 * N2("volume_tabung", a[1]); },
      volume_kerucut: (a) => { needN("volume_kerucut", a, 2); return Math.PI * N2("volume_kerucut", a[0]) ** 2 * N2("volume_kerucut", a[1]) / 3; },
      volume_balok: (a) => { needN("volume_balok", a, 3); return N2("volume_balok", a[0]) * N2("volume_balok", a[1]) * N2("volume_balok", a[2]); },
      hipotenusa: (a) => { needN("hipotenusa", a, 2); return Math.hypot(N2("hipotenusa", a[0]), N2("hipotenusa", a[1])); },
      jarak: (a) => { needN("jarak", a, 4); return Math.hypot(N2("jarak", a[2]) - N2("jarak", a[0]), N2("jarak", a[3]) - N2("jarak", a[1])); },
      titik_tengah: (a) => { needN("titik_tengah", a, 4); return [(N2("titik_tengah", a[0]) + N2("titik_tengah", a[2])) / 2, (N2("titik_tengah", a[1]) + N2("titik_tengah", a[3])) / 2]; },
      derajat: (a) => { needN("derajat", a, 1); return N2("derajat", a[0]) * 180 / Math.PI; },
      radian: (a) => { needN("radian", a, 1); return N2("radian", a[0]) * Math.PI / 180; },
    });
    const BLN = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
    const HR = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
    mod("kalender", {
      kabisat: (a) => { needN("kabisat", a, 1); return leap(Z2("kabisat", a[0])); },
      hari_dalam_bulan: (a) => { needN("hari_dalam_bulan", a, 2); const y = Z2("hari_dalam_bulan", a[0]), m = Z2("hari_dalam_bulan", a[1]); if (m < 1 || m > 12) throw new PlexityError("bulan harus 1 sampai 12."); return dim(y, m); },
      nama_hari: (a) => { needN("nama_hari", a, 3); chkDate("nama_hari", a[0], a[1], a[2]); return HR[new Date(Date.UTC(a[0], a[1] - 1, a[2])).getUTCDay()]; },
      nama_bulan: (a) => { needN("nama_bulan", a, 1); const m = Z2("nama_bulan", a[0]); if (m < 1 || m > 12) throw new PlexityError("bulan harus 1 sampai 12."); return BLN[m - 1]; },
      hari_ke_tahun: (a) => { needN("hari_ke_tahun", a, 3); chkDate("hari_ke_tahun", a[0], a[1], a[2]); return dayNum(a[0], a[1], a[2]) - dayNum(a[0], 1, 1) + 1; },
      selisih_hari: (a) => { needN("selisih_hari", a, 6); chkDate("selisih_hari", a[0], a[1], a[2]); chkDate("selisih_hari", a[3], a[4], a[5]); return dayNum(a[3], a[4], a[5]) - dayNum(a[0], a[1], a[2]); },
      tambah_hari: (a) => { needN("tambah_hari", a, 4); chkDate("tambah_hari", a[0], a[1], a[2]); const d = new Date(Date.UTC(a[0], a[1] - 1, a[2] + Z2("tambah_hari", a[3]))); return [d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()]; },
      akhir_pekan: (a) => { needN("akhir_pekan", a, 3); chkDate("akhir_pekan", a[0], a[1], a[2]); const w = new Date(Date.UTC(a[0], a[1] - 1, a[2])).getUTCDay(); return w === 0 || w === 6; },
    });
    mod("matriks", {
      identitas: (a) => { needN("identitas", a, 1); const k = Z2("identitas", a[0]); return Array.from({ length: k }, (_, i) => Array.from({ length: k }, (_, j) => (i === j ? 1 : 0))); },
      nol: (a) => { needN("nol", a, 2); return Array.from({ length: Z2("nol", a[0]) }, () => Array(Z2("nol", a[1])).fill(0)); },
      tambah: (a) => { needN("tambah", a, 2); const x = mat("tambah", a[0]), y = mat("tambah", a[1]); if (x.length !== y.length || x[0].length !== y[0].length) throw new PlexityError("ukuran matriks harus sama."); return x.map((r, i) => r.map((v, j) => v + y[i][j])); },
      kali: (a) => { needN("kali", a, 2); const x = mat("kali", a[0]), y = mat("kali", a[1]); if (x[0].length !== y.length) throw new PlexityError("kolom matriks pertama harus sama dengan baris matriks kedua."); return x.map((r) => y[0].map((_, j) => r.reduce((s, v, k) => s + v * y[k][j], 0))); },
      skalar: (a) => { needN("skalar", a, 2); const c = N2("skalar", a[1]); return mat("skalar", a[0]).map((r) => r.map((v) => v * c)); },
      transpos: (a) => { needN("transpos", a, 1); const m = mat("transpos", a[0]); return m[0].map((_, j) => m.map((r) => r[j])); },
      determinan: (a) => { needN("determinan", a, 1); const m = mat("determinan", a[0]); if (m.length !== m[0].length) throw new PlexityError("'determinan' membutuhkan matriks persegi."); if (m.length > 8) throw new PlexityError("'determinan' dibatasi 8x8."); return det(m); },
    });
    mod("validasi", {
      email: (a) => { needN("email", a, 1); return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(S2("email", a[0])); },
      angka: (a) => { needN("angka", a, 1); const t = S2("angka", a[0]).trim(); return t !== "" && !Number.isNaN(Number(t)); },
      url: (a) => { needN("url", a, 1); return /^https?:\/\/[^\s/$.?#][^\s]*$/i.test(S2("url", a[0])); },
      kosong: (a) => { needN("kosong", a, 1); const v = a[0]; return v === null || v === undefined || (typeof v === "string" && v.trim() === "") || (Array.isArray(v) && !v.length) || (v instanceof Map && !v.size); },
      telepon_id: (a) => { needN("telepon_id", a, 1); return /^(\+62|62|0)8[1-9][0-9]{6,10}$/.test(S2("telepon_id", a[0]).replace(/[\s-]/g, "")); },
      huruf_saja: (a) => { needN("huruf_saja", a, 1); return /^\p{L}+$/u.test(S2("huruf_saja", a[0])); },
      sandi_kuat: (a) => { needN("sandi_kuat", a, 1); const t = S2("sandi_kuat", a[0]); return t.length >= 8 && /[a-z]/.test(t) && /[A-Z]/.test(t) && /\d/.test(t); },
      antara: (a) => { needN("antara", a, 3); return N2("antara", a[0]) >= N2("antara", a[1]) && a[0] <= N2("antara", a[2]); },
    });
    mod("csv", {
      urai: (a) => {
        needN("urai", a, 1, 2); const t = S2("urai", a[0]), sep = a.length > 1 ? S2("urai", a[1]) : ",";
        const rows = []; let row = [], cur = "", q = false;
        for (let i = 0; i < t.length; i++) {
          const c = t[i];
          if (q) { if (c === '"') { if (t[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
          else if (c === '"') q = true;
          else if (t.startsWith(sep, i)) { row.push(cur); cur = ""; i += sep.length - 1; }
          else if (c === "\n" || c === "\r") { if (c === "\r" && t[i + 1] === "\n") i++; row.push(cur); rows.push(row); row = []; cur = ""; }
          else cur += c;
        }
        if (cur !== "" || row.length) { row.push(cur); rows.push(row); }
        return rows;
      },
      ke_teks: (a) => { needN("ke_teks", a, 1, 2); const sep = a.length > 1 ? S2("ke_teks", a[1]) : ","; return L2("ke_teks", a[0]).map((r) => L2("ke_teks", r).map((v) => { const s = toText(v); return s.includes(sep) || /["\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(sep)).join("\n"); },
    });
    mod("url", {
      encode: (a) => { needN("encode", a, 1); return encodeURIComponent(S2("encode", a[0])); },
      decode: (a) => { needN("decode", a, 1); try { return decodeURIComponent(S2("decode", a[0])); } catch (_) { throw new PlexityError("'decode' menerima teks URL yang tidak valid."); } },
      urai_query: (a) => { needN("urai_query", a, 1); const t = S2("urai_query", a[0]).replace(/^[^?]*\?/, "").replace(/#.*$/, ""); const m = new Map(); for (const p of t.split("&")) { if (!p) continue; const i = p.indexOf("="); const k = decodeURIComponent((i < 0 ? p : p.slice(0, i)).replace(/\+/g, " ")), v = i < 0 ? "" : decodeURIComponent(p.slice(i + 1).replace(/\+/g, " ")); m.set(k, v); } return m; },
      buat_query: (a) => { needN("buat_query", a, 1); if (!(a[0] instanceof Map)) throw new PlexityError("'buat_query' membutuhkan kamus."); return Array.from(a[0]).map(([k, v]) => encodeURIComponent(String(k)) + "=" + encodeURIComponent(toText(v))).join("&"); },
    });
    mod("hash", {
      djb2: (a) => { needN("djb2", a, 1); let h = 5381; for (const b of utf8(S2("djb2", a[0]))) h = ((h * 33) ^ b) >>> 0; return h; },
      fnv1a: (a) => { needN("fnv1a", a, 1); let h = 0x811c9dc5; for (const b of utf8(S2("fnv1a", a[0]))) { h ^= b; h = Math.imul(h, 0x01000193) >>> 0; } return h; },
      crc32: (a) => { needN("crc32", a, 1); let c = 0xFFFFFFFF; for (const b of utf8(S2("crc32", a[0]))) c = crcT[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; },
      heksa: (a) => { needN("heksa", a, 1); return utf8(S2("heksa", a[0])).map((b) => b.toString(16).padStart(2, "0")).join(""); },
    });
    mod("uuid", {
      baru: () => "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => { const r = Math.floor(Math.random() * 16); return (c === "x" ? r : (r & 3) | 8).toString(16); }),
      pendek: (a) => { needN("pendek", a, 0, 1); const n3 = a.length ? Z2("pendek", a[0]) : 8; if (n3 < 1 || n3 > 64) throw new PlexityError("'pendek' menerima panjang 1 sampai 64."); const ch = "abcdefghijklmnopqrstuvwxyz0123456789"; let o = ""; for (let i = 0; i < n3; i++) o += ch[Math.floor(Math.random() * ch.length)]; return o; },
    });

    const memStore = new Map();
    const store = (() => { try { return typeof localStorage !== "undefined" && localStorage !== null; } catch (_) { return false; } })() ? {
      get: (k) => localStorage.getItem("pxy:" + k), set: (k, v) => localStorage.setItem("pxy:" + k, v), del: (k) => localStorage.removeItem("pxy:" + k),
      keys: () => { const o = []; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith("pxy:")) o.push(k.slice(4)); } return o; },
    } : { get: (k) => (memStore.has(k) ? memStore.get(k) : null), set: (k, v) => memStore.set(k, v), del: (k) => memStore.delete(k), keys: () => Array.from(memStore.keys()) };
    const pkey = (nm, k) => { if (typeof k !== "string" || !k) throw new PlexityError("'" + nm + "' membutuhkan nama pengaturan berupa teks."); return k; };
    mod("pengaturan", {
      simpan: (a) => { needN("simpan", a, 2); const raw = JSON.stringify(toJs(a[1])), pk = pkey("simpan", a[0]); try { store.set(pk, raw === undefined ? "null" : raw); } catch (_) { throw new PlexityError("penyimpanan penuh atau tidak tersedia."); } return a[1]; },
      ambil: (a) => { needN("ambil", a, 1, 2); const r = store.get(pkey("ambil", a[0])); if (r === null || r === undefined) return a.length > 1 ? a[1] : null; try { return fromJs(JSON.parse(r)); } catch (_) { return r; } },
      ada: (a) => { needN("ada", a, 1); const r = store.get(pkey("ada", a[0])); return r !== null && r !== undefined; },
      hapus: (a) => { needN("hapus", a, 1); const k = pkey("hapus", a[0]); const had = store.get(k) !== null && store.get(k) !== undefined; store.del(k); return had; },
      kunci: () => store.keys().sort(),
      semua: () => { const m = new Map(); for (const k of store.keys().sort()) { try { m.set(k, fromJs(JSON.parse(store.get(k)))); } catch (_) { m.set(k, store.get(k)); } } return m; },
      kosongkan: () => { const ks = store.keys(); ks.forEach((k) => store.del(k)); return ks.length; },
    });
    G.get("waktu").$ns.tunda = (a) => { const p = I.f_tidur(a); p.catch(() => {}); return new Janji(p); };
    G.define("tunggu_semua", (a) => {
      I.need("tunggu_semua", a, 1);
      if (!Array.isArray(a[0])) throw new PlexityError("'tunggu_semua' membutuhkan daftar.");
      const p = Promise.all(a[0].map((x) => (x instanceof Janji ? x.p : x)));
      p.catch(() => {});
      return new Janji(p);
    });
    G.define("buka", async (a) => {
      I.need("buka", a, 1, 2);
      const raw = I.strArg("buka", a[0]), p = I.resolvePath(raw), mode = a.length > 1 ? I.strArg("buka", a[1]) : "r", io = I.io;
      if (!["r", "w", "a"].includes(mode)) throw new PlexityError("mode 'buka' harus \"r\", \"w\", atau \"a\".");
      if (!io.readFile) throw new PlexityError("akses file tidak tersedia.");
      let buf = "";
      try {
        if (mode === "r") buf = await io.readFile(p);
        else if (mode === "w") await io.writeFile(p, "");
      } catch (e) { throw new PlexityError("tidak dapat membuka file '" + raw + "': " + ((e && e.message) || e)); }
      const f = new Map();
      f.set("path", raw);
      f.set("baca", () => buf);
      f.set("baris", () => { const l = buf.split(/\r?\n/); if (l.length && l[l.length - 1] === "") l.pop(); return l; });
      f.set("tulis", async (args) => {
        if (mode === "r") throw new PlexityError("file dibuka untuk dibaca saja.");
        const t = toText(args[0]);
        if (mode === "w") { buf += t; await io.writeFile(p, buf); } else await io.appendFile(p, t);
        return null;
      });
      f.set("tutup", () => null);
      return f;
    });
    G.define("format", (a) => { I.need("format", a, 2); return formatValue(a[0], I.strArg("format", a[1]), null); });
    G.define("kode_huruf", (a) => { I.need("kode_huruf", a, 1); const s = I.strArg("kode_huruf", a[0]); if (!s) throw new PlexityError("'kode_huruf' membutuhkan teks tidak kosong."); return s.codePointAt(0); });
    G.define("huruf_dari_kode", (a) => { I.need("huruf_dari_kode", a, 1); return String.fromCodePoint(I.intArg("huruf_dari_kode", a[0])); });
    G.define("bagi_sisa", (a) => { I.need("bagi_sisa", a, 2); const x = I.numArg("bagi_sisa", a[0]), y = I.numArg("bagi_sisa", a[1]); if (y === 0) throw new PlexityError("tidak bisa membagi dengan nol."); return [Math.floor(x / y), ((x % y) + y) % y]; });
    const setArg = (name, v) => { if (!(v instanceof Set)) throw new PlexityError("'" + name + "' membutuhkan himpunan."); return v; };
    this.methods.himpunan = {
      tambah: (t, a) => { I.need("tambah", a, 1); t.add(keyOf(a[0])); return t; },
      buang: (t, a) => { I.need("buang", a, 1); t.delete(a[0]); return t; },
      punya: (t, a) => { I.need("punya", a, 1); return t.has(a[0]); },
      berisi: (t, a) => { I.need("berisi", a, 1); return t.has(a[0]); },
      panjang: (t, a) => { I.need("panjang", a, 0); return t.size; },
      gabung: (t, a) => { I.need("gabung", a, 1); return new Set([...t, ...setArg("gabung", a[0])]); },
      irisan: (t, a) => { I.need("irisan", a, 1); const o = setArg("irisan", a[0]); return new Set([...t].filter((x) => o.has(x))); },
      selisih: (t, a) => { I.need("selisih", a, 1); const o = setArg("selisih", a[0]); return new Set([...t].filter((x) => !o.has(x))); },
      bagian_dari: (t, a) => { I.need("bagian_dari", a, 1); const o = setArg("bagian_dari", a[0]); return [...t].every((x) => o.has(x)); },
      ke_daftar: (t, a) => { I.need("ke_daftar", a, 0); return Array.from(t); },
      salin: (t, a) => { I.need("salin", a, 0); return new Set(t); },
      kosongkan: (t, a) => { I.need("kosongkan", a, 0); t.clear(); return t; },
    };
    G.define("himpunan", (a) => {
      I.need("himpunan", a, 0, 1);
      if (!a.length) return new Set();
      const v = a[0], src = typeof v === "string" ? cp(v) : (v instanceof Set ? Array.from(v) : (v instanceof Map ? Array.from(v.keys()) : v));
      if (!Array.isArray(src)) throw new PlexityError("'himpunan' membutuhkan daftar, teks, atau kamus.");
      return new Set(src.map(keyOf));
    });
    const M = this.methods;
    M.teks.kapital = (t, a) => { I.need("kapital", a, 0); return t.charAt(0).toUpperCase() + t.slice(1).toLowerCase(); };
    M.teks.rata_tengah = (t, a) => {
      I.need("rata_tengah", a, 1, 2);
      const w = I.intArg("rata_tengah", a[0]), p = a.length === 2 ? I.strArg("rata_tengah", a[1]) : " ", n = cp(t).length;
      if (cp(p).length !== 1) throw new PlexityError("pengisi harus satu huruf.");
      if (w <= n) return t;
      const kiri = Math.floor((w - n) / 2);
      return p.repeat(kiri) + t + p.repeat(w - n - kiri);
    };
    M.teks.hapus_awal = (t, a) => { I.need("hapus_awal", a, 1); const x = I.strArg("hapus_awal", a[0]); return x && t.startsWith(x) ? t.slice(x.length) : t; };
    M.teks.hapus_akhir = (t, a) => { I.need("hapus_akhir", a, 1); const x = I.strArg("hapus_akhir", a[0]); return x && t.endsWith(x) ? t.slice(0, t.length - x.length) : t; };
    // ----- metode baru 7.2 -----
    const NMB72 = (nm, x) => { if (typeof x !== "number" || Number.isNaN(x)) throw new PlexityError("'" + nm + "' membutuhkan angka."); return x; };
    const cmpv72 = (p, q) => (p < q ? -1 : p > q ? 1 : 0);
    const alnum72 = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
    const wordsIn72 = (s) => s.replace(/([a-z\d])([A-Z])/g, "$1 $2").split(/[^\p{L}\p{N}]+/u).filter(Boolean);
    const D72 = M.daftar, T72 = M.teks, A72 = M.angka, K72 = M.kamus, H72 = M.himpunan;
    const nonNeg72 = (nm, v) => { const n = I.intArg(nm, v); if (n < 0) throw new PlexityError("'" + nm + "' membutuhkan bilangan bulat tidak negatif."); return n; };
    D72.semua = async (t, a) => { I.need("semua", a, 1); for (const x of t.slice()) if (!truthy(await I.callValue(a[0], [x], null))) return false; return true; };
    D72.ada = async (t, a) => { I.need("ada", a, 1); for (const x of t.slice()) if (truthy(await I.callValue(a[0], [x], null))) return true; return false; };
    D72.hitung_jika = async (t, a) => { I.need("hitung_jika", a, 1); let n = 0; for (const x of t.slice()) if (truthy(await I.callValue(a[0], [x], null))) n++; return n; };
    D72.cari_indeks = async (t, a) => { I.need("cari_indeks", a, 1); for (let i = 0; i < t.length; i++) if (truthy(await I.callValue(a[0], [t[i]], null))) return i; return -1; };
    D72.cari_terakhir = async (t, a) => { I.need("cari_terakhir", a, 1); for (let i = t.length - 1; i >= 0; i--) if (truthy(await I.callValue(a[0], [t[i]], null))) return t[i]; return null; };
    D72.petakan_indeks = async (t, a) => { I.need("petakan_indeks", a, 1); const out = []; const c = t.slice(); for (let i = 0; i < c.length; i++) out.push(await I.callValue(a[0], [c[i], i], null)); return out; };
    D72.pisahkan = async (t, a) => { I.need("pisahkan", a, 1); const y = [], n = []; for (const x of t.slice()) (truthy(await I.callValue(a[0], [x], null)) ? y : n).push(x); return [y, n]; };
    D72.urutkan_oleh = async (t, a) => { I.need("urutkan_oleh", a, 1); const ks = []; for (const x of t.slice()) ks.push([await I.callValue(a[0], [x], null), x]); ks.sort((p, q) => cmpv72(p[0], q[0])); return ks.map((p) => p[1]); };
    D72.indeks_terakhir = (t, a) => { I.need("indeks_terakhir", a, 1); for (let i = t.length - 1; i >= 0; i--) if (eq(t[i], a[0])) return i; return -1; };
    D72.tanpa = (t, a) => { I.need("tanpa", a, 1); return t.filter((x) => !eq(x, a[0])); };
    D72.ganti = (t, a) => { I.need("ganti", a, 2); return t.map((x) => (eq(x, a[0]) ? a[1] : x)); };
    D72.lewati = (t, a) => { I.need("lewati", a, 1); return t.slice(nonNeg72("lewati", a[0])); };
    D72.ulang = (t, a) => { I.need("ulang", a, 1); const n = nonNeg72("ulang", a[0]); let o = []; for (let i = 0; i < n; i++) o = o.concat(t); return o; };
    D72.pasangkan = (t, a) => { I.need("pasangkan", a, 1); const o = a[0]; if (!Array.isArray(o)) throw new PlexityError("'pasangkan' membutuhkan daftar."); const n = Math.min(t.length, o.length); const r = []; for (let i = 0; i < n; i++) r.push([t[i], o[i]]); return r; };
    D72.jumlah_kumulatif = (t, a) => { I.need("jumlah_kumulatif", a, 0); let s = 0; return t.map((x) => (s += NMB72("jumlah_kumulatif", x))); };
    D72.selisih = (t, a) => { I.need("selisih", a, 1); const o = a[0]; if (!Array.isArray(o)) throw new PlexityError("'selisih' membutuhkan daftar."); return t.filter((x) => !o.some((y) => eq(x, y))); };
    D72.irisan = (t, a) => { I.need("irisan", a, 1); const o = a[0]; if (!Array.isArray(o)) throw new PlexityError("'irisan' membutuhkan daftar."); const r = []; for (const x of t) if (o.some((y) => eq(x, y)) && !r.some((y) => eq(x, y))) r.push(x); return r; };
    D72.gabungan = (t, a) => { I.need("gabungan", a, 1); const o = a[0]; if (!Array.isArray(o)) throw new PlexityError("'gabungan' membutuhkan daftar."); const r = []; for (const x of t.concat(o)) if (!r.some((y) => eq(x, y))) r.push(x); return r; };
    D72.median = (t, a) => { I.need("median", a, 0); if (!t.length) throw new PlexityError("'median' tidak bisa untuk daftar kosong."); const s = t.map((x) => NMB72("median", x)).sort((p, q) => p - q), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
    D72.modus = (t, a) => { I.need("modus", a, 0); if (!t.length) throw new PlexityError("'modus' tidak bisa untuk daftar kosong."); let best = t[0], bn = 0; for (const x of t) { const n = t.filter((y) => eq(x, y)).length; if (n > bn) { bn = n; best = x; } } return best; };
    D72.kosong = (t, a) => { I.need("kosong", a, 0); return t.length === 0; };
    D72.terurut = (t, a) => { I.need("terurut", a, 0); for (let i = 1; i < t.length; i++) if (t[i - 1] > t[i]) return false; return true; };
    D72.jumlah_unik = (t, a) => { I.need("jumlah_unik", a, 0); const r = []; for (const x of t) if (!r.some((y) => eq(x, y))) r.push(x); return r.length; };
    D72.ke_kamus = (t, a) => { I.need("ke_kamus", a, 0); const m = new Map(); for (const p of t) { if (!Array.isArray(p) || p.length !== 2) throw new PlexityError("'ke_kamus' membutuhkan daftar pasangan [kunci, nilai]."); m.set(keyOf(p[0]), p[1]); } return m; };
    T72.kosong = (t, a) => { I.need("kosong", a, 0); return t.trim() === ""; };
    T72.hitung_vokal = (t, a) => { I.need("hitung_vokal", a, 0); return (t.toLowerCase().match(/[aiueo]/g) || []).length; };
    T72.hitung_konsonan = (t, a) => { I.need("hitung_konsonan", a, 0); return (t.toLowerCase().match(/[bcdfghjklmnpqrstvwxyz]/g) || []).length; };
    T72.palindrom = (t, a) => { I.need("palindrom", a, 0); const s = cp(alnum72(t)); return s.join("") === s.slice().reverse().join(""); };
    T72.anagram_dari = (t, a) => { I.need("anagram_dari", a, 1); const n = (x) => cp(alnum72(x)).sort().join(""); return n(t) === n(I.strArg("anagram_dari", a[0])); };
    T72.buang = (t, a) => { I.need("buang", a, 1); const x = I.strArg("buang", a[0]); return x ? t.split(x).join("") : t; };
    T72.sisip = (t, a) => { I.need("sisip", a, 2); const i = I.intArg("sisip", a[0]), x = I.strArg("sisip", a[1]), c = cp(t); if (i < 0 || i > c.length) throw new PlexityError("'sisip' menerima posisi 0 sampai " + c.length + "."); c.splice(i, 0, x); return c.join(""); };
    T72.kiri = (t, a) => { I.need("kiri", a, 1); return cp(t).slice(0, nonNeg72("kiri", a[0])).join(""); };
    T72.kanan = (t, a) => { I.need("kanan", a, 1); const c = cp(t), n = nonNeg72("kanan", a[0]); return c.slice(Math.max(0, c.length - n)).join(""); };
    T72.kata_pertama = (t, a) => { I.need("kata_pertama", a, 0); const w = t.trim().split(/\s+/).filter(Boolean); return w.length ? w[0] : ""; };
    T72.kata_terakhir = (t, a) => { I.need("kata_terakhir", a, 0); const w = t.trim().split(/\s+/).filter(Boolean); return w.length ? w[w.length - 1] : ""; };
    T72.rapikan = (t, a) => { I.need("rapikan", a, 0); return t.replace(/\s+/g, " ").trim(); };
    T72.hapus_spasi = (t, a) => { I.need("hapus_spasi", a, 0); return t.replace(/\s+/g, ""); };
    T72.tukar_besar_kecil = (t, a) => { I.need("tukar_besar_kecil", a, 0); return cp(t).map((c) => (c === c.toUpperCase() ? c.toLowerCase() : c.toUpperCase())).join(""); };
    T72.urutkan_huruf = (t, a) => { I.need("urutkan_huruf", a, 0); return cp(t).sort().join(""); };
    T72.ke_snake = (t, a) => { I.need("ke_snake", a, 0); return wordsIn72(t).map((w) => w.toLowerCase()).join("_"); };
    T72.ke_kebab = (t, a) => { I.need("ke_kebab", a, 0); return wordsIn72(t).map((w) => w.toLowerCase()).join("-"); };
    T72.ke_camel = (t, a) => { I.need("ke_camel", a, 0); return wordsIn72(t).map((w, i) => { const l = w.toLowerCase(); return i ? l.charAt(0).toUpperCase() + l.slice(1) : l; }).join(""); };
    T72.jumlah_baris = (t, a) => { I.need("jumlah_baris", a, 0); return t === "" ? 0 : t.split("\n").length; };
    T72.cari_semua = (t, a) => { I.need("cari_semua", a, 1); const x = I.strArg("cari_semua", a[0]), r = []; if (!x) return r; let i = t.indexOf(x); while (i >= 0) { r.push(i); i = t.indexOf(x, i + x.length); } return r; };
    T72.sama_abaikan = (t, a) => { I.need("sama_abaikan", a, 1); return t.toLowerCase() === I.strArg("sama_abaikan", a[0]).toLowerCase(); };
    T72.alfabet = (t, a) => { I.need("alfabet", a, 0); return /^\p{L}+$/u.test(t); };
    T72.jumlah_unik = (t, a) => { I.need("jumlah_unik", a, 0); return new Set(cp(t)).size; };
    A72.kuadrat = (t, a) => { I.need("kuadrat", a, 0); return t * t; };
    A72.kubik = (t, a) => { I.need("kubik", a, 0); return t * t * t; };
    A72.faktorial = (t, a) => { I.need("faktorial", a, 0); if (!Number.isInteger(t) || t < 0 || t > 20) throw new PlexityError("'faktorial' menerima bilangan bulat 0 sampai 20."); let r = 1; for (let i = 2; i <= t; i++) r *= i; return r; };
    A72.fibonacci = (t, a) => { I.need("fibonacci", a, 0); if (!Number.isInteger(t) || t < 0 || t > 78) throw new PlexityError("'fibonacci' menerima bilangan bulat 0 sampai 78."); let p = 0, q = 1; for (let i = 0; i < t; i++) { const n = p + q; p = q; q = n; } return p; };
    A72.ke_biner = (t, a) => { I.need("ke_biner", a, 0); if (!Number.isInteger(t)) throw new PlexityError("'ke_biner' membutuhkan bilangan bulat."); return (t < 0 ? "-" : "") + Math.abs(t).toString(2); };
    A72.ke_heksa = (t, a) => { I.need("ke_heksa", a, 0); if (!Number.isInteger(t)) throw new PlexityError("'ke_heksa' membutuhkan bilangan bulat."); return (t < 0 ? "-" : "") + Math.abs(t).toString(16).toUpperCase(); };
    A72.ke_romawi = (t, a) => { I.need("ke_romawi", a, 0); if (!Number.isInteger(t) || t < 1 || t > 3999) throw new PlexityError("'ke_romawi' menerima 1 sampai 3999."); const R = [[1000, "M"], [900, "CM"], [500, "D"], [400, "CD"], [100, "C"], [90, "XC"], [50, "L"], [40, "XL"], [10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]]; let n = t, o = ""; for (const [v, s] of R) while (n >= v) { o += s; n -= v; } return o; };
    A72.tanda = (t, a) => { I.need("tanda", a, 0); return Math.sign(t); };
    A72.jumlah_digit = (t, a) => { I.need("jumlah_digit", a, 0); if (!Number.isInteger(t)) throw new PlexityError("'jumlah_digit' membutuhkan bilangan bulat."); return String(Math.abs(t)).split("").reduce((s, c) => s + Number(c), 0); };
    A72.faktor = (t, a) => { I.need("faktor", a, 0); if (!Number.isInteger(t) || t < 1) throw new PlexityError("'faktor' membutuhkan bilangan bulat positif."); const r = []; for (let i = 1; i <= t; i++) if (t % i === 0) r.push(i); return r; };
    const gcd272 = (p, q) => { p = Math.abs(p); q = Math.abs(q); while (q) { const r = p % q; p = q; q = r; } return p; };
    A72.fpb = (t, a) => { I.need("fpb", a, 1); if (!Number.isInteger(t)) throw new PlexityError("'fpb' membutuhkan bilangan bulat."); return gcd272(t, I.intArg("fpb", a[0])); };
    A72.kpk = (t, a) => { I.need("kpk", a, 1); const n = I.intArg("kpk", a[0]); if (!Number.isInteger(t)) throw new PlexityError("'kpk' membutuhkan bilangan bulat."); return t === 0 || n === 0 ? 0 : Math.abs(t * n) / gcd272(t, n); };
    A72.sempurna = (t, a) => { I.need("sempurna", a, 0); if (!Number.isInteger(t) || t < 2) return false; let s = 0; for (let i = 1; i < t; i++) if (t % i === 0) s += i; return s === t; };
    A72.habis_dibagi = (t, a) => { I.need("habis_dibagi", a, 1); const k = I.numArg("habis_dibagi", a[0]); if (k === 0) throw new PlexityError("'habis_dibagi' tidak bisa dengan nol."); return t % k === 0; };
    A72.bulatkan_ke = (t, a) => { I.need("bulatkan_ke", a, 1); const k = I.numArg("bulatkan_ke", a[0]); if (k <= 0) throw new PlexityError("'bulatkan_ke' membutuhkan kelipatan lebih dari 0."); return parseFloat((Math.round(t / k) * k).toPrecision(12)); };
    const ribu72 = (x) => { const s = x < 0 ? "-" : "", p = String(Math.abs(x)).split("."); if (/e/i.test(p.join("."))) throw new PlexityError("angka terlalu besar atau kecil untuk diformat."); return s + p[0].replace(/\B(?=(\d{3})+(?!\d))/g, ".") + (p[1] ? "," + p[1] : ""); };
    A72.ribuan = (t, a) => { I.need("ribuan", a, 0); return ribu72(t); };
    A72.rupiah = (t, a) => { I.need("rupiah", a, 0); return "Rp " + ribu72(Math.round(t)); };
    K72.kosong = (t, a) => { I.need("kosong", a, 0); return t.size === 0; };
    K72.jumlah_nilai = (t, a) => { I.need("jumlah_nilai", a, 0); let s = 0; for (const v of t.values()) s += NMB72("jumlah_nilai", v); return s; };
    const extremeKey72 = (nm, t, sign) => { if (!t.size) throw new PlexityError("'" + nm + "' tidak bisa untuk kamus kosong."); let bk = null, bv = null, first = true; for (const [k, v] of t) { NMB72(nm, v); if (first || (sign > 0 ? v > bv : v < bv)) { bk = k; bv = v; first = false; } } return bk; };
    K72.maks_nilai = (t, a) => { I.need("maks_nilai", a, 0); return extremeKey72("maks_nilai", t, 1); };
    K72.min_nilai = (t, a) => { I.need("min_nilai", a, 0); return extremeKey72("min_nilai", t, -1); };
    K72.cari_kunci = (t, a) => { I.need("cari_kunci", a, 1); for (const [k, v] of t) if (eq(v, a[0])) return k; return null; };
    K72.hitung_nilai = (t, a) => { I.need("hitung_nilai", a, 1); let n = 0; for (const v of t.values()) if (eq(v, a[0])) n++; return n; };
    K72.ada_nilai = (t, a) => { I.need("ada_nilai", a, 1); for (const v of t.values()) if (eq(v, a[0])) return true; return false; };
    K72.nilai_unik = (t, a) => { I.need("nilai_unik", a, 0); const r = []; for (const v of t.values()) if (!r.some((y) => eq(v, y))) r.push(v); return r; };
    K72.kunci_terurut = (t, a) => { I.need("kunci_terurut", a, 0); return Array.from(t.keys()).sort(cmpv72); };
    K72.urutkan_nilai = (t, a) => { I.need("urutkan_nilai", a, 0, 1); const rev = a.length && truthy(a[0]); const e = Array.from(t.entries()).sort((p, q) => cmpv72(p[1], q[1])); if (rev) e.reverse(); return new Map(e); };
    K72.ubah_kunci = async (t, a) => { I.need("ubah_kunci", a, 1); const m = new Map(); for (const [k, v] of Array.from(t.entries())) m.set(keyOf(await I.callValue(a[0], [k], null)), v); return m; };
    if (H72) {
      const setOf = (nm, v) => { if (!(v instanceof Set)) throw new PlexityError("'" + nm + "' membutuhkan himpunan."); return v; };
      H72.simpang = (t, a) => { I.need("simpang", a, 1); const o = setOf("simpang", a[0]); return new Set([...t].filter((x) => !o.has(x)).concat([...o].filter((x) => !t.has(x)))); };
      H72.terpisah = (t, a) => { I.need("terpisah", a, 1); const o = setOf("terpisah", a[0]); return ![...t].some((x) => o.has(x)); };
      H72.super_dari = (t, a) => { I.need("super_dari", a, 1); const o = setOf("super_dari", a[0]); return [...o].every((x) => t.has(x)); };
      H72.kosong = (t, a) => { I.need("kosong", a, 0); return t.size === 0; };
      H72.urutkan = (t, a) => { I.need("urutkan", a, 0); return [...t].sort(cmpv72); };
      H72.jumlah = (t, a) => { I.need("jumlah", a, 0); let s = 0; for (const v of t) s += NMB72("jumlah", v); return s; };
    }
    // ----- metode baru 7.3 -----
    const numList73 = (nm, t) => { if (!t.length) throw new PlexityError("'" + nm + "' tidak bisa untuk daftar kosong."); return t.map((x) => NMB72(nm, x)); };
    const mean73 = (v) => v.reduce((s, x) => s + x, 0) / v.length;
    const strList73 = (nm, v) => { if (!Array.isArray(v)) throw new PlexityError("'" + nm + "' membutuhkan daftar teks."); return v.map((x) => I.strArg(nm, x)); };
    D72.rentang_nilai = (t, a) => { I.need("rentang_nilai", a, 0); const v = numList73("rentang_nilai", t); return v.reduce((p, x) => Math.max(p, x)) - v.reduce((p, x) => Math.min(p, x)); };
    D72.varians = (t, a) => { I.need("varians", a, 0); const v = numList73("varians", t), m = mean73(v); return v.reduce((s, x) => s + (x - m) * (x - m), 0) / v.length; };
    D72.simpangan = (t, a) => { I.need("simpangan", a, 0); return Math.sqrt(D72.varians(t, [])); };
    D72.normalisasi = (t, a) => { I.need("normalisasi", a, 0); const v = numList73("normalisasi", t), lo = v.reduce((p, x) => Math.min(p, x)), hi = v.reduce((p, x) => Math.max(p, x)); return hi === lo ? v.map(() => 0) : v.map((x) => (x - lo) / (hi - lo)); };
    D72.rata_bergerak = (t, a) => { I.need("rata_bergerak", a, 1); const n = I.intArg("rata_bergerak", a[0]); if (n < 1) throw new PlexityError("'rata_bergerak' membutuhkan jendela minimal 1."); const v = t.map((x) => NMB72("rata_bergerak", x)), r = []; for (let i = 0; i + n <= v.length; i++) r.push(mean73(v.slice(i, i + n))); return r; };
    D72.ambil_tiap = (t, a) => { I.need("ambil_tiap", a, 1); const n = I.intArg("ambil_tiap", a[0]); if (n < 1) throw new PlexityError("'ambil_tiap' membutuhkan bilangan bulat positif."); return t.filter((_, i) => i % n === 0); };
    D72.sama_dengan = (t, a) => { I.need("sama_dengan", a, 1); return eq(t, a[0]); };
    T72.geser_huruf = (t, a) => { I.need("geser_huruf", a, 1); const sh = ((I.intArg("geser_huruf", a[0]) % 26) + 26) % 26; return t.replace(/[a-z]/gi, (c) => { const b = c <= "Z" ? 65 : 97; return String.fromCharCode((c.charCodeAt(0) - b + sh) % 26 + b); }); };
    T72.huruf_pertama = (t, a) => { I.need("huruf_pertama", a, 0); const c = cp(t); return c.length ? c[0] : ""; };
    T72.huruf_terakhir = (t, a) => { I.need("huruf_terakhir", a, 0); const c = cp(t); return c.length ? c[c.length - 1] : ""; };
    T72.berisi_salah_satu = (t, a) => { I.need("berisi_salah_satu", a, 1); return strList73("berisi_salah_satu", a[0]).some((x) => t.includes(x)); };
    T72.berisi_semua = (t, a) => { I.need("berisi_semua", a, 1); return strList73("berisi_semua", a[0]).every((x) => t.includes(x)); };
    T72.mulai_salah_satu = (t, a) => { I.need("mulai_salah_satu", a, 1); return strList73("mulai_salah_satu", a[0]).some((x) => t.startsWith(x)); };
    T72.akhir_salah_satu = (t, a) => { I.need("akhir_salah_satu", a, 1); return strList73("akhir_salah_satu", a[0]).some((x) => t.endsWith(x)); };
    T72.potong_tiap = (t, a) => { I.need("potong_tiap", a, 1); const n = I.intArg("potong_tiap", a[0]); if (n < 1) throw new PlexityError("'potong_tiap' membutuhkan bilangan bulat positif."); const c = cp(t), r = []; for (let i = 0; i < c.length; i += n) r.push(c.slice(i, i + n).join("")); return r; };
    A72.ke_oktal = (t, a) => { I.need("ke_oktal", a, 0); if (!Number.isInteger(t)) throw new PlexityError("'ke_oktal' membutuhkan bilangan bulat."); return (t < 0 ? "-" : "") + Math.abs(t).toString(8); };
    A72.akar_ke = (t, a) => { I.need("akar_ke", a, 1); const n = I.intArg("akar_ke", a[0]); if (n < 1) throw new PlexityError("'akar_ke' membutuhkan bilangan bulat positif."); if (t < 0 && n % 2 === 0) throw new PlexityError("'akar_ke' tidak bisa akar genap dari bilangan negatif."); const r = t < 0 ? -Math.pow(-t, 1 / n) : Math.pow(t, 1 / n), rr = Math.round(r); return Math.abs(Math.pow(rr, n) - t) < 1e-9 ? rr : r; };
    A72.logaritma = (t, a) => { I.need("logaritma", a, 0, 1); const b = a.length ? I.numArg("logaritma", a[0]) : 10; if (t <= 0 || b <= 0 || b === 1) throw new PlexityError("'logaritma' membutuhkan angka dan basis positif, basis bukan 1."); const r = Math.log(t) / Math.log(b), rr = Math.round(r); return Math.abs(r - rr) < 1e-12 ? rr : r; };
    A72.ke_radian = (t, a) => { I.need("ke_radian", a, 0); return t * Math.PI / 180; };
    A72.ke_derajat = (t, a) => { I.need("ke_derajat", a, 0); return t * 180 / Math.PI; };
    A72.jarak_ke = (t, a) => { I.need("jarak_ke", a, 1); return Math.abs(t - I.numArg("jarak_ke", a[0])); };
    K72.ambil_semua = (t, a) => { I.need("ambil_semua", a, 1); if (!Array.isArray(a[0])) throw new PlexityError("'ambil_semua' membutuhkan daftar kunci."); return a[0].map((k) => (t.has(k) ? t.get(k) : null)); };
    K72.punya_semua = (t, a) => { I.need("punya_semua", a, 1); if (!Array.isArray(a[0])) throw new PlexityError("'punya_semua' membutuhkan daftar kunci."); return a[0].every((k) => t.has(k)); };
    K72.punya_salah_satu = (t, a) => { I.need("punya_salah_satu", a, 1); if (!Array.isArray(a[0])) throw new PlexityError("'punya_salah_satu' membutuhkan daftar kunci."); return a[0].some((k) => t.has(k)); };
    K72.rata_nilai = (t, a) => { I.need("rata_nilai", a, 0); if (!t.size) throw new PlexityError("'rata_nilai' tidak bisa untuk kamus kosong."); let s = 0; for (const v of t.values()) s += NMB72("rata_nilai", v); return s / t.size; };
    K72.gabung_jumlah = (t, a) => { I.need("gabung_jumlah", a, 1); const o = a[0]; if (!(o instanceof Map)) throw new PlexityError("'gabung_jumlah' membutuhkan kamus."); const m = new Map(t); for (const [k, v] of o) m.set(k, (m.has(k) ? NMB72("gabung_jumlah", m.get(k)) : 0) + NMB72("gabung_jumlah", v)); return m; };
    if (H72) {
      const need1h = (nm, t) => { if (!t.size) throw new PlexityError("'" + nm + "' tidak bisa untuk himpunan kosong."); };
      H72.maks = (t, a) => { I.need("maks", a, 0); need1h("maks", t); return [...t].reduce((p, x) => (cmpv72(x, p) > 0 ? x : p)); };
      H72.min = (t, a) => { I.need("min", a, 0); need1h("min", t); return [...t].reduce((p, x) => (cmpv72(x, p) < 0 ? x : p)); };
      H72.rata = (t, a) => { I.need("rata", a, 0); need1h("rata", t); let s = 0; for (const v of t) s += NMB72("rata", v); return s / t.size; };
    }
    const flat = (v) => v.reduce((r, x) => r.concat(Array.isArray(x) ? flat(x) : [x]), []);
    M.daftar.ratakan = (t, a) => { I.need("ratakan", a, 0); return flat(t); };
    M.daftar.bagi = (t, a) => {
      I.need("bagi", a, 1);
      const n = I.intArg("bagi", a[0]);
      if (n < 1) throw new PlexityError("'bagi' membutuhkan bilangan bulat positif.");
      const r = []; for (let i = 0; i < t.length; i += n) r.push(t.slice(i, i + n)); return r;
    };
    const def = (name, f) => G.define(name, f);
    def("enumerasi", (a) => {
      I.need("enumerasi", a, 1, 2);
      const src = typeof a[0] === "string" ? cp(a[0]) : a[0];
      if (!Array.isArray(src)) throw new PlexityError("'enumerasi' membutuhkan daftar atau teks.");
      const s = a.length === 2 ? I.intArg("enumerasi", a[1]) : 0;
      return src.map((x, i) => [i + s, x]);
    });
    def("pasangkan", (a) => {
      I.need("pasangkan", a, 2, 6);
      const ls = a.map((x) => typeof x === "string" ? cp(x) : x);
      if (!ls.every(Array.isArray)) throw new PlexityError("'pasangkan' membutuhkan daftar atau teks.");
      const n = Math.min(...ls.map((x) => x.length));
      return Array.from({ length: n }, (_, i) => ls.map((x) => x[i]));
    });
    def("semua", (a) => { I.need("semua", a, 1); if (!Array.isArray(a[0])) throw new PlexityError("'semua' membutuhkan daftar."); return a[0].every(truthy); });
    def("ada_yang", (a) => { I.need("ada_yang", a, 1); if (!Array.isArray(a[0])) throw new PlexityError("'ada_yang' membutuhkan daftar."); return a[0].some(truthy); });
    def("kamus", (a) => {
      I.need("kamus", a, 0, 1);
      const m = new Map();
      if (a.length) {
        if (!Array.isArray(a[0])) throw new PlexityError("'kamus' membutuhkan daftar pasangan [kunci, nilai].");
        for (const p of a[0]) { if (!Array.isArray(p) || p.length !== 2) throw new PlexityError("'kamus' membutuhkan daftar pasangan [kunci, nilai]."); keyOf(p[0]); m.set(p[0], p[1]); }
      }
      return m;
    });
    def("urutkan_dengan", async (a) => {
      I.need("urutkan_dengan", a, 2, 3);
      if (!Array.isArray(a[0])) throw new PlexityError("'urutkan_dengan' membutuhkan daftar.");
      const keys = [];
      for (const x of a[0]) keys.push(await I.callValue(a[1], [x], null));
      const idx = a[0].map((_, i) => i);
      const cmpk = (x, y) => { if (typeof x !== typeof y || (typeof x !== "number" && typeof x !== "string")) throw new PlexityError("kunci urutan tidak sebanding."); return x < y ? -1 : x > y ? 1 : 0; };
      idx.sort((i, j) => cmpk(keys[i], keys[j]) || i - j);
      const r = idx.map((i) => a[0][i]);
      return a.length === 3 && truthy(a[2]) ? r.reverse() : r;
    });
  }



  // ----- ekspresi tambahan (4.0) -----
  ev_Const(e) { return e.value; }
  async ex_MultiAssign(s, env) {
    const vals = [];
    for (const v of s.values) vals.push(await this.evaluate(v, env));
    let list = vals;
    if (vals.length === 1) {
      const v = vals[0];
      list = Array.isArray(v) ? v : (v instanceof Set ? Array.from(v) : (typeof v === "string" ? cp(v) : null));
      if (list === null) throw new PlexityError("penugasan banyak membutuhkan daftar di sisi kanan.", s.line);
    }
    const si = s.targets.findIndex((q) => q.type === "Starred");
    let targets = s.targets;
    if (si >= 0) {
      const after = s.targets.length - si - 1;
      if (list.length < s.targets.length - 1) throw new PlexityError("nilai terlalu sedikit: dibutuhkan minimal " + (s.targets.length - 1) + ", ada " + list.length + ".", s.line);
      const mid = list.slice(si, list.length - after);
      list = list.slice(0, si).concat([mid], list.slice(list.length - after));
      targets = s.targets.map((q) => (q.type === "Starred" ? q.target : q));
    }
    if (list.length !== targets.length) throw new PlexityError("jumlah variabel (" + targets.length + ") tidak sama dengan jumlah nilai (" + list.length + ").", s.line);
    for (let i = 0; i < targets.length; i++) {
      const t = targets[i], value = { type: "Const", value: list[i], line: s.line };
      if (t.type === "Variable") await this.ex_Assign({ name: t.name, value, line: s.line }, env);
      else if (t.type === "Index") await this.ex_SetIndex({ target: t.target, index: t.index, value, line: s.line }, env);
      else await this.ex_SetIndex({ target: t.target, index: { type: "String", value: t.name, line: s.line }, value, line: s.line }, env);
    }
  }
  async ev_DictComp(e, env) {
    const it = await this.evaluate(e.iterable, env);
    let items;
    if (it instanceof Map) items = e.names.length === 2 ? Array.from(it, ([k, v]) => [k, v]) : Array.from(it.keys());
    else if (Array.isArray(it)) items = it.slice();
    else if (it instanceof Set) items = Array.from(it);
    else if (typeof it === "string") items = cp(it);
    else throw new PlexityError("'untuk ... dalam' membutuhkan daftar, teks, himpunan, atau kamus.", e.line);
    const out = new Map(), local = new Environment(env);
    for (const item of items) {
      await this.tick();
      if (e.names.length === 1) local.define(e.names[0], item);
      else {
        if (!Array.isArray(item) || item.length !== 2) throw new PlexityError("dua variabel membutuhkan pasangan [kunci, nilai].", e.line);
        local.define(e.names[0], item[0]); local.define(e.names[1], item[1]);
      }
      if (e.cond && !truthy(await this.evaluate(e.cond, local))) continue;
      const k = await this.evaluate(e.key, local);
      this.checkKey(k, e.line);
      out.set(k, await this.evaluate(e.val, local));
    }
    return out;
  }
  async ev_Range(e, env) {
    const a = await this.evaluate(e.start, env), b = await this.evaluate(e.end, env), s0 = e.step ? await this.evaluate(e.step, env) : null;
    for (const v of [a, b]) if (typeof v !== "number" || !Number.isFinite(v)) throw new PlexityError("rentang 'a..b' membutuhkan angka di kedua ujung.", e.line);
    if (s0 !== null && (typeof s0 !== "number" || !Number.isFinite(s0) || s0 === 0)) throw new PlexityError("langkah rentang harus angka bukan nol.", e.line);
    const step = s0 !== null ? Math.abs(s0) : 1, up = b >= a, out = [];
    const n = Math.floor(Math.abs(b - a) / step + 1e-9) + 1;
    if (n > 5000000) throw new PlexityError("rentang terlalu besar (maksimal 5.000.000 angka).", e.line);
    for (let i = 0; i < n; i++) out.push(up ? a + i * step : a - i * step);
    return out;
  }
  async ev_Cond(e, env) { return truthy(await this.evaluate(e.cond, env)) ? this.evaluate(e.then, env) : this.evaluate(e.other, env); }
  async ev_Lambda(e, env) {
    return { type: "Function", name: "<lambda>", params: e.params.map((p) => [p, null]), body: [{ type: "Return", value: e.body, line: e.line }], closure: env, line: e.line };
  }
  async ev_Walrus(e, env) { const v = await this.evaluate(e.value, env); env.set(e.name, v); return v; }
  async ev_Format(e, env) { return formatValue(await this.evaluate(e.expr, env), e.spec, e.line); }
  async ex_Decorated(s, env) {
    await this.execute(s.fn, env);
    let f = env.get(s.fn.name, s.line);
    for (let i = s.decos.length - 1; i >= 0; i--) {
      const d = await this.evaluate(s.decos[i], env);
      f = await this.callValue(d, [f], s.line);
    }
    env.define(s.fn.name, f);
  }
  async ev_FuncExpr(e, env) { return Object.assign({}, e, { type: "Function", closure: env }); }
  async ev_SetLiteral(e, env) {
    const out = [];
    for (const x of e.elements) out.push(await this.evaluate(x, env));
    return this.globals.get("himpunan")([out]);
  }
  async ev_SetOf(e, env) {
    const m = await this.evaluate(e.value, env);
    return this.globals.get("himpunan")([Array.from(m.keys())]);
  }
  async ev_ListComp(e, env) {
    const it = await this.evaluate(e.iterable, env);
    let items;
    if (it instanceof Map) items = e.names.length === 2 ? Array.from(it, ([k, v]) => [k, v]) : Array.from(it.keys());
    else if (Array.isArray(it)) items = it.slice();
    else if (it instanceof Set) items = Array.from(it);
    else if (typeof it === "string") items = cp(it);
    else throw new PlexityError("'untuk ... dalam' membutuhkan daftar, teks, himpunan, atau kamus.", e.line);
    const out = [];
    const local = new Environment(env);
    for (const item of items) {
      await this.tick();
      if (e.names.length === 1) local.define(e.names[0], item);
      else {
        if (!Array.isArray(item) || item.length !== 2) throw new PlexityError("dua variabel membutuhkan pasangan [kunci, nilai].", e.line);
        local.define(e.names[0], item[0]); local.define(e.names[1], item[1]);
      }
      if (e.cond && !truthy(await this.evaluate(e.cond, local))) continue;
      out.push(await this.evaluate(e.expr, local));
    }
    return out;
  }

  // ----- helper -----
  need(name, a, lo, hi) {
    hi = hi === undefined ? lo : hi;
    if (a.length < lo || a.length > hi) {
      const exp = lo === hi ? String(lo) : lo + "-" + hi;
      throw new PlexityError("'" + name + "' membutuhkan " + exp + " argumen, diberikan " + a.length + ".");
    }
  }
  intArg(name, v) { if (!isNum(v) || !Number.isInteger(v)) throw new PlexityError("'" + name + "' membutuhkan bilangan bulat."); return v; }
  numArg(name, v) { if (!isNum(v)) throw new PlexityError("'" + name + "' membutuhkan angka."); return v; }
  strArg(name, v) { if (typeof v !== "string") throw new PlexityError("'" + name + "' membutuhkan teks."); return v; }
  normIndex(index, length, line) {
    const original = index;
    if (index < 0) index += length;
    if (index < 0 || index >= length) throw new PlexityError("indeks " + original + " di luar batas (panjang " + length + ").", line);
    return index;
  }
  rewrap(e, line, label) {
    if (e instanceof PlexityError) return (e.line === null && line) ? new PlexityError(e.raw, line) : e;
    if (e instanceof RangeError && /call stack/i.test(e.message)) return new PlexityError("rekursi terlalu dalam.", line);
    if (e instanceof Error) return new PlexityError(label + ": " + e.message, line);
    return e;
  }
  makeAlias(gname, mname) {
    return async (args) => {
      if (!args.length) throw new PlexityError("'" + gname + "' membutuhkan minimal 1 argumen.");
      let target = args[0];
      if (TEXT_ALIASES.has(gname) || (gname === "potong" && !Array.isArray(target))) target = toText(target);
      return this.callMethod(target, mname, args.slice(1), null, this.globals, true, null, true);
    };
  }
  async tick() {
    const io = this.io;
    if (io.stopped && io.stopped()) throw new StopSignal();
    if ((++this.steps & 127) === 0) {
      const now = Date.now();
      if (now - this.lastYield > 12) {
        await sleep(0);
        this.lastYield = Date.now();
        if (io.stopped && io.stopped()) throw new StopSignal();
      }
    }
  }

  // ----- eksekusi -----
  hoist(body, env) { for (const s of body) if (s.type === "Function") env.define(s.name, env === this.globals ? s : Object.assign({}, s, { closure: env })); }
  async run(statements) {
    this.hoist(statements, this.globals);
    for (const s of statements) await this.execute(s, this.globals);
    this.flushPending();
    if (this.tests) this.io.print("Hasil uji: " + this.tests.ok + " lulus, " + this.tests.bad + " gagal.");
  }
  flushPending() { if (this.pendingOut) { const t = this.pendingOut; this.pendingOut = ""; this.io.print(t); } }
  execute(s, env) { return this["ex_" + s.type](s, env); }
  async executeBlock(body, env) { for (const s of body) await this.execute(s, env); }
  evaluate(e, env) {
    switch (e.type) {
      case "Number": case "String": case "Boolean": return e.value;
      case "Null": return null;
      case "Variable": return env.get(e.name, e.line);
    }
    return this["ev_" + e.type](e, env);
  }

  async show(v) {
    if (v instanceof Map && v.has("ke_teks")) {
      const f = v.get("ke_teks");
      if (typeof f === "function") return toText(await f([]));
    }
    return toText(v);
  }
  async ex_Print(s, env) {
    const parts = [];
    for (const v of s.values) parts.push(await this.show(await this.evaluate(v, env)));
    let sp = " ";
    if (s.sep) { sp = await this.evaluate(s.sep, env); if (typeof sp !== "string") throw new PlexityError("'pisah' pada tulis harus berupa teks.", s.line); }
    let en = "\n";
    if (s.end) { en = await this.evaluate(s.end, env); if (typeof en !== "string") throw new PlexityError("'akhir' pada tulis harus berupa teks.", s.line); }
    const text = parts.join(sp);
    if (en === "\n") { this.io.print((this.pendingOut || "") + text); this.pendingOut = ""; }
    else this.pendingOut = (this.pendingOut || "") + text + en;
  }
  async ex_ExprStmt(s, env) { await this.evaluate(s.expr, env); }
  async ex_Assign(s, env) { env.set(s.name, await this.evaluate(s.value, env), s.line); }
  async ex_Const(s, env) { env.defineConst(s.name, await this.evaluate(s.value, env), s.line); }
  async ev_Pipe(e, env) {
    const r = e.right;
    if (r.type === "Call") {
      const callee = await this.evaluate(r.callee, env);
      const { args, kw } = await this.evalArgs([e.left].concat(r.args), env);
      return this.callValue(callee, args, e.line, kw);
    }
    const left = await this.evaluate(e.left, env);
    return this.callValue(await this.evaluate(r, env), [left], e.line);
  }
  async ex_Test(s, env) {
    const title = toText(await this.evaluate(s.title, env));
    this.tests = this.tests || { ok: 0, bad: 0 };
    try {
      await this.executeBlock(s.body, new Environment(env));
      this.tests.ok++; this.io.print("  [lulus] " + title);
    } catch (e) {
      let msg;
      if (e instanceof PlexityError) msg = e.raw;
      else if (e instanceof RangeError && /call stack/i.test(e.message)) msg = "rekursi terlalu dalam.";
      else throw e;
      this.tests.bad++; this.io.print("  [GAGAL] " + title + ": " + msg);
    }
  }
  async ex_SetIndexDefault(s, env) {
    const target = await this.evaluate(s.target, env);
    const index = await this.evaluate(s.index, env);
    if (target instanceof Map) {
      this.checkKey(index, s.line);
      if (!target.has(index) || target.get(index) === null || target.get(index) === undefined) target.set(index, await this.evaluate(s.value, env));
    } else if (Array.isArray(target)) {
      if (!isNum(index) || !Number.isInteger(index)) throw new PlexityError("indeks harus bilangan bulat.", s.line);
      const i = this.normIndex(index, target.length, s.line);
      if (target[i] === null || target[i] === undefined) target[i] = await this.evaluate(s.value, env);
    } else throw new PlexityError("hanya daftar dan kamus yang dapat diubah dengan indeks.", s.line);
  }
  async ex_SetSlice(s, env) {
    const target = await this.evaluate(s.target, env);
    if (!Array.isArray(target)) throw new PlexityError("hanya daftar yang bagiannya dapat diganti.", s.line);
    const a = s.start ? await this.evaluate(s.start, env) : undefined;
    const b = s.end ? await this.evaluate(s.end, env) : undefined;
    for (const v of [a, b]) if (v !== undefined && (!isNum(v) || !Number.isInteger(v))) throw new PlexityError("batas potongan harus bilangan bulat.", s.line);
    const value = await this.evaluate(s.value, env);
    if (!Array.isArray(value)) throw new PlexityError("pengganti potongan harus berupa daftar.", s.line);
    const len = target.length;
    const fix = (v, d) => (v === undefined ? d : (v < 0 ? Math.max(len + v, 0) : Math.min(v, len)));
    const i = fix(a, 0); let j = fix(b, len); if (j < i) j = i;
    target.splice(i, j - i, ...value);
  }
  async ex_SetIndex(s, env) {
    const target = await this.evaluate(s.target, env);
    const index = await this.evaluate(s.index, env);
    const value = await this.evaluate(s.value, env);
    if (Array.isArray(target)) {
      if (!isNum(index) || !Number.isInteger(index)) throw new PlexityError("indeks harus bilangan bulat.", s.line);
      target[this.normIndex(index, target.length, s.line)] = value;
    } else if (target instanceof Map) {
      this.checkKey(index, s.line);
      target.set(index, value);
    } else throw new PlexityError("hanya daftar dan kamus yang dapat diubah dengan indeks.", s.line);
  }
  checkKey(k, line) {
    const t = typeof k;
    if (t !== "string" && t !== "number" && t !== "boolean") throw new PlexityError("kunci kamus harus berupa teks, angka, atau logika.", line);
  }
  async ex_If(s, env) {
    if (truthy(await this.evaluate(s.condition, env))) await this.executeBlock(s.thenBranch, env);
    else if (s.elseBranch !== null) await this.executeBlock(s.elseBranch, env);
  }
  async loopBody(body, env) {
    try { await this.executeBlock(body, env); }
    catch (e) {
      if (e instanceof ContinueSignal) return false;
      if (e instanceof BreakSignal) return true;
      throw e;
    }
    return false;
  }
  async ex_While(s, env) {
    let brokeLoop = false;
    while (truthy(await this.evaluate(s.condition, env))) {
      await this.tick();
      if (await this.loopBody(s.body, env)) { brokeLoop = true; break; }
    }
    if (!brokeLoop && s.elseBody) await this.executeBlock(s.elseBody, env);
  }
  async ex_For(s, env) {
    let brokeLoop = false;
    const start = await this.evaluate(s.start, env), end = await this.evaluate(s.end, env);
    const step = s.step !== null ? await this.evaluate(s.step, env) : 1;
    if (!isNum(start) || !isNum(end) || !isNum(step)) throw new PlexityError("batas dan langkah 'ulang' harus berupa angka.", s.line);
    if (step === 0) throw new PlexityError("'langkah' tidak boleh 0.", s.line);
    for (let cur = start; step > 0 ? cur <= end : cur >= end; cur += step) {
      await this.tick();
      env.define(s.name, cur);
      if (await this.loopBody(s.body, env)) { brokeLoop = true; break; }
    }
    if (!brokeLoop && s.elseBody) await this.executeBlock(s.elseBody, env);
  }
  async ex_Repeat(s, env) {
    let brokeLoop = false;
    const count = await this.evaluate(s.count, env);
    if (!isNum(count)) throw new PlexityError("jumlah 'ulang' harus berupa angka.", s.line);
    const n = Math.max(0, Math.trunc(count));
    for (let i = 0; i < n; i++) {
      await this.tick();
      if (await this.loopBody(s.body, env)) { brokeLoop = true; break; }
    }
    if (!brokeLoop && s.elseBody) await this.executeBlock(s.elseBody, env);
  }
  async ex_ForEach(s, env) {
    let brokeLoop = false;
    const it = await this.evaluate(s.iterable, env);
    let items;
    if (it instanceof Map) items = s.names.length === 2 ? Array.from(it, ([k, v]) => [k, v]) : Array.from(it.keys());
    else if (Array.isArray(it)) items = it.slice();
    else if (it instanceof Set) items = Array.from(it);
    else if (typeof it === "string") items = cp(it);
    else throw new PlexityError("'untuk ... dalam' membutuhkan daftar, teks, himpunan, atau kamus.", s.line);
    for (const item of items) {
      await this.tick();
      if (s.names.length === 1) env.define(s.names[0], item);
      else {
        if (!Array.isArray(item) || item.length !== 2) throw new PlexityError("dua variabel pada 'untuk' membutuhkan pasangan [kunci, nilai].", s.line);
        env.define(s.names[0], item[0]); env.define(s.names[1], item[1]);
      }
      if (await this.loopBody(s.body, env)) { brokeLoop = true; break; }
    }
    if (!brokeLoop && s.elseBody) await this.executeBlock(s.elseBody, env);
  }
  async ex_Function(s, env) { env.define(s.name, env === this.globals ? s : Object.assign({}, s, { closure: env })); }
  async ex_Return(s, env) { throw new ReturnSignal(s.value !== null ? await this.evaluate(s.value, env) : null); }
  async ex_Break() { throw new BreakSignal(); }
  async ex_Continue() { throw new ContinueSignal(); }
  async ex_Try(s, env) {
    try {
      let failed = false;
      try { await this.executeBlock(s.body, env); }
      catch (e) {
        failed = true;
        let msg;
        if (!s.handler) throw e;
        if (e instanceof PlexityError) msg = e.raw;
        else if (e instanceof RangeError && /call stack/i.test(e.message)) msg = "rekursi terlalu dalam.";
        else throw e;
        if (s.name) env.define(s.name, msg);
        await this.executeBlock(s.handler, env);
      }
      if (!failed && s.elseBody) await this.executeBlock(s.elseBody, env);
    } finally {
      if (s.final) await this.executeBlock(s.final, env);
    }
  }
  async ex_Del(s, env) {
    for (const t of s.targets) {
      if (t.type === "Variable") {
        let e = env; while (e && !e.values.has(t.name)) e = e.parent;
        if (!e) throw new PlexityError("variabel '" + t.name + "' belum dibuat, tidak bisa dihapus.", s.line);
        if (e.consts && e.consts.has(t.name)) throw new PlexityError("'" + t.name + "' adalah tetap dan tidak bisa dihapus.", s.line);
        e.values.delete(t.name); continue;
      }
      if (t.type === "Slice") {
        const target = await this.evaluate(t.target, env);
        if (!Array.isArray(target)) throw new PlexityError("hanya potongan daftar yang bisa dihapus.", s.line);
        if (t.step) throw new PlexityError("menghapus potongan tidak mendukung langkah.", s.line);
        const a = t.start ? await this.evaluate(t.start, env) : undefined, b = t.end ? await this.evaluate(t.end, env) : undefined;
        for (const v of [a, b]) if (v !== undefined && (!isNum(v) || !Number.isInteger(v))) throw new PlexityError("batas potongan harus bilangan bulat.", s.line);
        const len = target.length, fix = (v, d) => (v === undefined ? d : (v < 0 ? Math.max(len + v, 0) : Math.min(v, len)));
        const i = fix(a, 0); let j = fix(b, len); if (j < i) j = i;
        target.splice(i, j - i); continue;
      }
      const target = await this.evaluate(t.target, env);
      const index = t.type === "Index" ? await this.evaluate(t.index, env) : t.name;
      if (Array.isArray(target)) {
        if (!isNum(index) || !Number.isInteger(index)) throw new PlexityError("indeks harus bilangan bulat.", s.line);
        target.splice(this.normIndex(index, target.length, s.line), 1);
      } else if (target instanceof Map) {
        this.checkKey(index, s.line);
        if (!target.has(index)) throw new PlexityError("kunci '" + toText(index) + "' tidak ada di kamus.", s.line);
        target.delete(index);
      } else throw new PlexityError("hanya daftar dan kamus yang isinya bisa dihapus dengan 'hapuskan'.", s.line);
    }
  }
  async ex_Scope(s, env) {
    for (const n of s.names) {
      if (env.values.has(n) && env !== this.globals) throw new PlexityError("'" + n + "' sudah dipakai sebagai variabel lokal sebelum '" + s.kind + "'.", s.line);
      if (s.kind === "umum") { if (!this.globals.values.has(n)) this.globals.define(n, null); }
      else {
        let e = env.parent, ok = false;
        while (e && e !== this.globals) { if (e.values.has(n)) { ok = true; break; } e = e.parent; }
        if (!ok) throw new PlexityError("'luar' tidak menemukan variabel '" + n + "' di fungsi pembungkus.", s.line);
      }
    }
  }
  async ex_FromImport(s, env) {
    await this.ex_Import({ type: "Import", path: s.path, line: s.line }, env);
    for (const n of s.names) {
      let ok = true; try { this.globals.get(n, s.line); } catch (_) { ok = false; }
      if (!ok) throw new PlexityError("berkas tidak punya '" + n + "'.", s.line);
    }
  }
  async ex_YieldFrom(s, env) {
    let acc;
    try { acc = env.get("__hasil__", s.line); } catch (_) { throw new PlexityError("'hasilkan_dari' hanya boleh digunakan di dalam fungsi.", s.line); }
    const v = await this.evaluate(s.value, env);
    if (Array.isArray(v)) acc.push(...v); else if (v instanceof Set) acc.push(...v); else if (typeof v === "string") acc.push(...cp(v)); else if (v instanceof Map) acc.push(...v.keys());
    else throw new PlexityError("'hasilkan_dari' membutuhkan daftar, himpunan, teks, atau kamus.", s.line);
  }
  async ex_Pass() {}
  async ex_Assert(s, env) {
    const cd = s.cond;
    if (!s.msg && cd.type === "Binary" && ["==", "!=", "<", ">", "<=", ">="].includes(cd.op)) {
      const L = await this.evaluate(cd.left, env), R = await this.evaluate(cd.right, env);
      const ok = truthy(await this.evaluate({ type: "Binary", op: cd.op, left: { type: "Const", value: L }, right: { type: "Const", value: R }, line: s.line }, env));
      if (!ok) throw new PlexityError("pastikan gagal: " + (await this.show(L)) + " " + ({ "==": "adalah", "!=": "bukan" }[cd.op] || cd.op) + " " + (await this.show(R)) + " tidak terpenuhi.", s.line);
      return;
    }
    if (!truthy(await this.evaluate(s.cond, env)))
      throw new PlexityError(s.msg ? toText(await this.evaluate(s.msg, env)) : "pastikan gagal: syarat tidak terpenuhi.", s.line);
  }
  async ex_Class(s, env) {
    const I = this;
    let parent = null;
    if (s.parent) {
      parent = env.get(s.parent, s.line);
      if (!parent || !parent.$class) throw new PlexityError("'" + s.parent + "' bukan kelas.", s.line);
    }
    const cls = { name: s.name, parent: parent ? parent.$class : null, methods: new Map(s.methods.map((m) => [m.name, m])) };
    const bindAll = (c, inst) => {
      const sup = c.parent ? bindAll(c.parent, inst) : new Map();
      const out = new Map(sup);
      for (const [n, m] of c.methods) { const bf = async (args, kw) => I.callFunction(m, args, null, inst, sup, kw); bf.$kw = true; out.set(n, bf); }
      return out;
    };
    const ctor = async (args, kw) => {
      const inst = new Map();
      for (const [k, v] of bindAll(cls, inst)) inst.set(k, v);
      if (inst.has("bangun")) await inst.get("bangun")(args, kw);
      else if (args.length || kw) throw new PlexityError("kelas '" + s.name + "' tidak punya 'bangun', tidak bisa diberi argumen.");
      return inst;
    };
    ctor.$class = cls; ctor.$kw = true;
    ctor.$ns = {};
    for (const m of (s.statics || [])) ctor.$ns[m.name] = Object.assign({}, m, { closure: env });
    env.define(s.name, ctor);
  }
  async ex_Throw(s, env) { throw new PlexityError(toText(await this.evaluate(s.value, env)), s.line); }
  async ex_Switch(s, env) {
    const subject = await this.evaluate(s.subject, env);
    for (const [exprs, body] of s.cases) {
      for (const e of exprs) {
        if (e.type === "RangeCase") {
          const lo = await this.evaluate(e.lo, env), hi = await this.evaluate(e.hi, env);
          if (typeof subject === typeof lo && typeof lo === typeof hi && (isNum(subject) || typeof subject === "string") && subject >= lo && subject <= hi) { await this.executeBlock(body, env); return; }
          continue;
        }
        if (eq(subject, await this.evaluate(e, env))) { await this.executeBlock(body, env); return; }
      }
    }
    if (s.def !== null) await this.executeBlock(s.def, env);
  }
  resolvePath(p) { return this.io.resolve ? this.io.resolve(this.baseDir, p) : p; }
  async ex_Import(s, env) {
    const path = await this.evaluate(s.path, env);
    if (typeof path !== "string") throw new PlexityError("'ambil' membutuhkan nama file berupa teks.", s.line);
    let full = this.resolvePath(path);
    if (!/\.[^\/\\.]+$/.test(full)) full += ".pxy";
    if (this.imported.has(full)) return;
    this.imported.add(full);
    let source;
    try { source = await this.io.readFile(full); }
    catch (_) { throw new PlexityError("file '" + path + "' tidak ditemukan.", s.line); }
    const old = this.baseDir;
    this.baseDir = this.io.dirname ? this.io.dirname(full) : old;
    try {
      const statements = new Parser(new Lexer(source).tokens()).parse();
      this.hoist(statements, this.globals);
      for (const st of statements) await this.execute(st, this.globals);
    } catch (e) {
      if (e instanceof PlexityError) throw new PlexityError(full.split(/[\/\\]/).pop() + " -> " + e.message, s.line);
      throw e;
    } finally { this.baseDir = old; }
  }

  // ----- ekspresi -----
  async ev_Interp(e, env) {
    const out = [];
    for (const p of e.parts) out.push(typeof p === "string" ? p : await this.show(await this.evaluate(p, env)));
    return out.join("");
  }
  async ev_ListLiteral(e, env) {
    const out = [];
    for (const x of e.elements) {
      if (x.type === "Spread") {
        const v = await this.evaluate(x.value, env);
        if (Array.isArray(v)) out.push(...v);
        else if (v instanceof Set) out.push(...v);
        else if (typeof v === "string") out.push(...cp(v));
        else throw new PlexityError("'*' membutuhkan daftar, himpunan, atau teks.", x.line);
      } else out.push(await this.evaluate(x, env));
    }
    return out;
  }
  async ev_DictLiteral(e, env) {
    const out = new Map();
    for (const [k, v] of e.pairs) {
      if (k.type === "DictSpread") {
        const m = await this.evaluate(v, env);
        if (!(m instanceof Map)) throw new PlexityError("'**' membutuhkan kamus.", k.line);
        for (const [mk2, mv2] of m) out.set(mk2, mv2);
        continue;
      }
      const key = await this.evaluate(k, env);
      this.checkKey(key, e.line);
      out.set(key, await this.evaluate(v, env));
    }
    return out;
  }
  async ev_Index(e, env) {
    const target = await this.evaluate(e.target, env), index = await this.evaluate(e.index, env);
    if (target instanceof Map) {
      if (target.has(index)) return target.get(index);
      throw new PlexityError("kunci '" + toText(index) + "' tidak ada di kamus.", e.line);
    }
    if (!Array.isArray(target) && typeof target !== "string") throw new PlexityError("nilai ini tidak dapat diakses dengan indeks.", e.line);
    if (!isNum(index) || !Number.isInteger(index)) throw new PlexityError("indeks harus bilangan bulat.", e.line);
    if (typeof target === "string") { const c = cp(target); return c[this.normIndex(index, c.length, e.line)]; }
    return target[this.normIndex(index, target.length, e.line)];
  }
  async ev_Slice(e, env) {
    const target = await this.evaluate(e.target, env);
    if (!Array.isArray(target) && typeof target !== "string") throw new PlexityError("hanya daftar dan teks yang dapat dipotong.", e.line);
    const a = e.start !== null ? await this.evaluate(e.start, env) : undefined;
    const b = e.end !== null ? await this.evaluate(e.end, env) : undefined;
    const st = e.step ? await this.evaluate(e.step, env) : undefined;
    for (const v of [a, b, st]) if (v !== undefined && (!isNum(v) || !Number.isInteger(v))) throw new PlexityError("batas potongan harus bilangan bulat.", e.line);
    const arr = typeof target === "string" ? cp(target) : target;
    let res;
    if (st === undefined || st === 1) res = arr.slice(a, b);
    else {
      if (st === 0) throw new PlexityError("langkah potongan tidak boleh 0.", e.line);
      const len = arr.length;
      res = [];
      if (st > 0) {
        const s = a === undefined ? 0 : (a < 0 ? Math.max(0, a + len) : Math.min(a, len));
        const en = b === undefined ? len : (b < 0 ? Math.max(0, b + len) : Math.min(b, len));
        for (let i = s; i < en; i += st) res.push(arr[i]);
      } else {
        const s = a === undefined ? len - 1 : (a < 0 ? Math.max(-1, a + len) : Math.min(a, len - 1));
        const en = b === undefined ? -1 : (b < 0 ? Math.max(-1, b + len) : Math.min(b, len - 1));
        for (let i = s; i > en; i += st) res.push(arr[i]);
      }
    }
    return typeof target === "string" ? res.join("") : res;
  }
  async ev_Unary(e, env) {
    const v = await this.evaluate(e.operand, env);
    if (e.op === "tidak") return !truthy(v);
    if (e.op === "~") { if (!Number.isInteger(v)) throw new PlexityError("operator '~' membutuhkan bilangan bulat.", e.line); return -v - 1; }
    if (!isNum(v)) throw new PlexityError("operator '-' membutuhkan angka.", e.line);
    return -v;
  }
  async ev_Binary(e, env) {
    const op = e.op;
    if (op === "dan") { const l = await this.evaluate(e.left, env); return truthy(l) ? this.evaluate(e.right, env) : l; }
    if (op === "atau") { const l = await this.evaluate(e.left, env); return truthy(l) ? l : this.evaluate(e.right, env); }
    if (op === "??") { const l = await this.evaluate(e.left, env); return (l === null || l === undefined) ? this.evaluate(e.right, env) : l; }
    const a = await this.evaluate(e.left, env), b = await this.evaluate(e.right, env), line = e.line;
    switch (op) {
      case "==": return eq(a, b);
      case "!=": return !eq(a, b);
      case "dalam": return this.contains(a, b, line);
      case "&": case "|": case "^": case "<<": case ">>": {
        if (a instanceof Set && b instanceof Set) {
          if (op === "|") return new Set([...a, ...b]);
          if (op === "&") return new Set([...a].filter((x) => b.has(x)));
          if (op === "^") return new Set([...[...a].filter((x) => !b.has(x)), ...[...b].filter((x) => !a.has(x))]);
        }
        if (!Number.isInteger(a) || !Number.isInteger(b)) throw new PlexityError("operator '" + op + "' membutuhkan bilangan bulat (atau dua himpunan).", line);
        if ((op === "<<" || op === ">>") && b < 0) throw new PlexityError("jumlah geser tidak boleh negatif.", line);
        const x = BigInt(a), y = BigInt(b);
        return Number(op === "&" ? x & y : op === "|" ? x | y : op === "^" ? x ^ y : op === "<<" ? x << y : x >> y);
      }
      case "<": case "<=": case ">": case ">=": {
        if (!((isNum(a) && isNum(b)) || (typeof a === "string" && typeof b === "string")))
          throw new PlexityError("perbandingan hanya untuk dua angka atau dua teks.", line);
        return op === "<" ? a < b : op === "<=" ? a <= b : op === ">" ? a > b : a >= b;
      }
      case "+":
        if (isNum(a) && isNum(b)) return a + b;
        if (typeof a === "string" && typeof b === "string") return a + b;
        if (Array.isArray(a) && Array.isArray(b)) return a.concat(b);
        throw new PlexityError("'+' hanya untuk angka, teks, atau daftar dengan tipe yang sama.", line);
      case "*": {
        if (isNum(a) && isNum(b)) return a * b;
        for (const [x, y] of [[a, b], [b, a]]) {
          if ((typeof x === "string" || Array.isArray(x)) && isNum(y) && Number.isInteger(y)) {
            const n = Math.max(0, y);
            if (typeof x === "string") return x.repeat(n);
            let out = []; for (let i = 0; i < n; i++) out = out.concat(x); return out;
          }
        }
        throw new PlexityError("'*' hanya untuk angka, atau teks/daftar dikali bilangan bulat.", line);
      }
    }
    if (!(isNum(a) && isNum(b))) throw new PlexityError("operator '" + op + "' membutuhkan angka.", line);
    switch (op) {
      case "-": return a - b;
      case "/": case "%": case "//":
        if (b === 0) throw new PlexityError("tidak bisa membagi dengan nol.", line);
        return op === "/" ? a / b : op === "%" ? mod(a, b) : Math.floor(a / b);
      case "**": {
        if (a === 0 && b < 0) throw new PlexityError("hasil pemangkatan tidak valid atau terlalu besar.", line);
        const r = Math.pow(a, b);
        if (Number.isNaN(r) && !Number.isNaN(a) && !Number.isNaN(b)) throw new PlexityError("hasil pemangkatan tidak valid atau terlalu besar.", line);
        return r;
      }
    }
    throw new PlexityError("operator '" + op + "' tidak dikenal.", line);
  }
  contains(left, right, line) {
    if (Array.isArray(right)) return right.some((x) => eq(left, x));
    if (typeof right === "string") {
      if (typeof left !== "string") throw new PlexityError("'dalam' pada teks membutuhkan teks di sebelah kiri.", line);
      return right.includes(left);
    }
    if (right instanceof Map || right instanceof Set) return right.has(left);
    throw new PlexityError("'dalam' membutuhkan daftar, teks, atau kamus di sebelah kanan.", line);
  }
  async ev_Call(e, env) {
    const callee = await this.evaluate(e.callee, env);
    const { args, kw } = await this.evalArgs(e.args, env);
    return this.callValue(callee, args, e.line, kw);
  }
  async callValue(callee, args, line, kw) {
    if (callee && callee.type === "Function") return this.callFunction(callee, args, line, undefined, undefined, kw);
    if (typeof callee === "function") {
      if (kw && !callee.$kw) throw new PlexityError("argumen bernama hanya untuk fungsi yang dibuat dengan 'fungsi'.", line);
      try { return await callee(args, kw); }
      catch (e) { throw this.rewrap(e, line, "operasi gagal"); }
    }
    throw new PlexityError("nilai ini bukan fungsi dan tidak dapat dipanggil.", line);
  }
  async callFunction(fn, args, line, self, sup, kw) {
    if (fn.isAsync) {
      const syncFn = Object.assign({}, fn, { isAsync: false });
      const pr = this.callFunction(syncFn, args, line, self, sup, kw);
      pr.catch(() => {});
      return new Janji(pr);
    }
    let params = fn.params, kwrest = null;
    if (params.length && params[params.length - 1][3]) { kwrest = params[params.length - 1]; params = params.slice(0, -1); }
    const rest = params.length && params[params.length - 1][2] ? params[params.length - 1] : null;
    const fixed = rest ? params.slice(0, -1) : params;
    if (args.length > fixed.length && !rest) {
      const req0 = fixed.filter((p) => p[1] === null).length;
      const exp = req0 === fixed.length ? String(fixed.length) : req0 + "-" + fixed.length;
      throw new PlexityError("fungsi '" + fn.name + "' membutuhkan " + exp + " argumen, diberikan " + args.length + ".", line);
    }
    const kwv = new Map(kw || []);
    const given = [];
    fixed.forEach(([pname, def], i) => {
      if (i < args.length) {
        if (kwv.has(pname)) throw new PlexityError("argumen '" + pname + "' diberikan dua kali.", line);
        given.push({ v: args[i] });
      } else if (kwv.has(pname)) { given.push({ v: kwv.get(pname) }); kwv.delete(pname); }
      else if (def !== null) given.push({ def });
      else throw new PlexityError("fungsi '" + fn.name + "' kekurangan argumen '" + pname + "'.", line);
    });
    if (kwv.size && !kwrest) throw new PlexityError("fungsi '" + fn.name + "' tidak punya parameter '" + kwv.keys().next().value + "'.", line);
    if (this.depth >= MAX_DEPTH) throw new PlexityError("rekursi terlalu dalam.", line);
    await this.tick();
    const local = new Environment(fn.closure || this.globals);
    if (self !== undefined) { local.define("ini", self); local.define("induk", sup || new Map()); }
    if (fn.isGen) local.define("__hasil__", []);
    this.depth++;
    try {
      for (let i = 0; i < fixed.length; i++) {
        const g = given[i];
        local.define(fixed[i][0], "v" in g ? g.v : await this.evaluate(g.def, local));
      }
      if (rest) local.define(rest[0], args.slice(fixed.length));
      if (kwrest) local.define(kwrest[0], new Map(kwv));
      this.hoist(fn.body, local);
      await this.executeBlock(fn.body, local);
    } catch (e) {
      if (e instanceof ReturnSignal) return fn.isGen ? local.get("__hasil__", line) : e.value;
      if (e instanceof PlexityError) { const J = e.jejak || (e.jejak = { n: 0, depan: [], akhir: [] }), fr = { nama: fn.name || "tanpa nama", baris: line || 0 }; J.n++; if (J.depan.length < 4) J.depan.push(fr); J.akhir.push(fr); if (J.akhir.length > 2) J.akhir.shift(); }
      throw e;
    } finally { this.depth--; }
    return fn.isGen ? local.get("__hasil__", line) : null;
  }
  async ev_Await(e, env) {
    const v = await this.evaluate(e.value, env);
    if (v instanceof Janji) return v.p;
    return v;
  }
  async ex_With(s, env) {
    const res = await this.evaluate(s.resource, env);
    const call = async (name) => {
      const f = res instanceof Map ? res.get(name) : undefined;
      if (typeof f === "function" || (f && f.type === "Function")) return this.callValue(f, [], s.line);
      return undefined;
    };
    let value = res;
    if (res instanceof Map && res.has("masuk")) { const r = await call("masuk"); if (r !== undefined && r !== null) value = r; }
    if (s.name) env.define(s.name, value);
    try { this.hoist(s.body, env); await this.executeBlock(s.body, env); }
    finally {
      if (res instanceof Map) { if (res.has("keluar")) await call("keluar"); else if (res.has("tutup")) await call("tutup"); }
    }
  }
  async ex_Yield(s, env) {
    let acc;
    try { acc = env.get("__hasil__", s.line); } catch (_) { throw new PlexityError("'hasilkan' hanya boleh digunakan di dalam fungsi.", s.line); }
    acc.push(await this.evaluate(s.value, env));
  }
  async evalArgs(nodes, env, line) {
    const args = []; let kw = null;
    for (const a of nodes) {
      if (a.type === "Named") { kw = kw || new Map(); if (kw.has(a.name)) throw new PlexityError("argumen '" + a.name + "' diberikan dua kali.", a.line); kw.set(a.name, await this.evaluate(a.value, env)); }
      else if (a.type === "KwSpread") {
        const v = await this.evaluate(a.value, env);
        if (!(v instanceof Map)) throw new PlexityError("'**' pada pemanggilan membutuhkan kamus.", a.line);
        kw = kw || new Map();
        for (const [k, x] of v) { if (kw.has(k)) throw new PlexityError("argumen '" + k + "' diberikan dua kali.", a.line); kw.set(k, x); }
      }
      else if (a.type === "Spread") {
        const v = await this.evaluate(a.value, env);
        if (Array.isArray(v)) args.push(...v);
        else if (v instanceof Set) args.push(...v);
        else if (typeof v === "string") args.push(...cp(v));
        else throw new PlexityError("'*' membutuhkan daftar, himpunan, atau teks.", a.line);
      } else args.push(await this.evaluate(a, env));
    }
    return { args, kw };
  }
  async ev_MethodCall(e, env) {
    const target = await this.evaluate(e.target, env);
    if (e.opt && (target === null || target === undefined)) return null;
    const { args, kw } = await this.evalArgs(e.args, env);
    return this.callMethod(target, e.name, args, e.line, env, e.hasParens, kw);
  }
  async callMethod(target, name, args, line, env, hasParens, kw, viaAlias) {
    const kind = kindOf(target);
    if (typeof target === "function" && target.$ns) {
      if (!has(target.$ns, name)) throw new PlexityError("modul tidak punya '" + name + "'." + didYou(name, Object.keys(target.$ns)), line);
      const mv = target.$ns[name];
      return hasParens ? this.callValue(mv, args, line, kw) : mv;
    }
    if (kind === "kamus" && target.has(name)) {
      const mv = target.get(name);
      if (!hasParens) return mv;
      if (typeof mv === "function" || (mv && mv.type === "Function")) return this.callValue(mv, args, line, kw);
    }
    let fn = has(this.methods[kind] || {}, name) ? this.methods[kind][name] : (has(this.methods.any, name) ? this.methods.any[name] : null);
    if (fn) {
      if (kw) {
        const spec = METHOD_KW[name];
        if (!spec) throw new PlexityError("metode '" + name + "' tidak menerima argumen bernama.", line);
        args = args.slice();
        for (const [k, v] of kw) {
          const pos = spec.indexOf(k);
          if (pos < 0) throw new PlexityError("metode '" + name + "' tidak punya argumen bernama '" + k + "'. Pilihan: " + spec.join(", ") + ".", line);
          if (pos < args.length) throw new PlexityError("argumen '" + k + "' sudah diberikan secara posisi.", line);
          while (args.length < pos) args.push(undefined);
          args[pos] = v;
        }
        if (args.some((x) => x === undefined)) throw new PlexityError("metode '" + name + "' membutuhkan argumen sebelum '" + Array.from(kw.keys())[0] + "' juga diisi.", line);
        kw = null;
      }
      try { return await fn(target, args); }
      catch (e) { throw this.rewrap(e, line, "metode '" + name + "' gagal"); }
    }
    let f = null;
    if (!viaAlias) { try { f = env.get(name); } catch (_) { f = null; } }
    if (f !== null && (typeof f === "function" || (f && f.type === "Function"))) return this.callValue(f, [target].concat(args), line, kw);
    if (kind === "kamus" && !hasParens) throw new PlexityError("kunci '" + name + "' tidak ada di kamus." + didYou(name, Array.from(target.keys()).filter((k) => typeof k === "string")), line);
    throw new PlexityError((target === null || target === undefined ? "nilai kosong tidak punya metode '" + name + "'. Mungkin variabel belum diisi atau fungsi sebelumnya tidak mengembalikan nilai (lupa 'kembali')." : "tipe " + kind + " tidak punya metode '" + name + "'.") + didYou(name, Object.keys(this.methods[kind] || {}).concat(Object.keys(this.methods.any || {}))), line);
  }

  // ----- metode -----
  buildMethods() {
    const I = this;
    const cmp = (x, y) => {
      const nx = typeof x === "boolean" ? Number(x) : x, ny = typeof y === "boolean" ? Number(y) : y;
      if (typeof nx !== typeof ny || (typeof nx !== "number" && typeof nx !== "string")) throw new PlexityError("nilai tidak sebanding.");
      return nx < ny ? -1 : nx > ny ? 1 : 0;
    };
    const sliceArgs = (name, a) => { const s = I.intArg(name, a[0]); return a.length === 2 ? [s, I.intArg(name, a[1])] : [s, undefined]; };
    const parseNum = (s) => {
      const t = s.trim();
      if (/^[+-]?\d+$/.test(t)) return Number(t);
      if (/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(t)) return Number(t);
      return null;
    };
    const powChecked = (x, y) => {
      if (x === 0 && y < 0) throw new PlexityError("hasil pemangkatan tidak valid atau terlalu besar.");
      return Math.pow(x, y);
    };
    return {
      any: {
        teks: (t, a) => { I.need("teks", a, 0); return toText(t); },
        tipe: (t, a) => { I.need("tipe", a, 0); return kindOf(t); },
      },
      daftar: {
        panjang: (t, a) => { I.need("panjang", a, 0); return t.length; },
        dorong: (t, a) => { I.need("dorong", a, 1); t.push(a[0]); return t; },
        tambah: (t, a) => { I.need("tambah", a, 1); if (!Array.isArray(a[0])) throw new PlexityError("'tambah' membutuhkan daftar."); t.push(...a[0]); return t; },
        sisip: (t, a) => {
          I.need("sisip", a, 2);
          let i = I.intArg("sisip", a[0]);
          if (i < 0) i = Math.max(0, t.length + i); else i = Math.min(i, t.length);
          t.splice(i, 0, a[1]); return t;
        },
        hapus: (t, a) => {
          I.need("hapus", a, 0, 1);
          if (!t.length) throw new PlexityError("tidak bisa menghapus dari daftar kosong.");
          const idx = a.length ? I.intArg("hapus", a[0]) : -1;
          return t.splice(I.normIndex(idx, t.length), 1)[0];
        },
        buang: (t, a) => {
          I.need("buang", a, 1);
          const i = t.findIndex((x) => eq(x, a[0]));
          if (i < 0) throw new PlexityError("nilai yang dibuang tidak ada di daftar.");
          t.splice(i, 1); return t;
        },
        urutkan: (t, a) => {
          I.need("urutkan", a, 0, 1);
          const rev = a.length && truthy(a[0]);
          try { t.sort((x, y) => rev ? -cmp(x, y) : cmp(x, y)); }
          catch (e) { throw new PlexityError("'urutkan' hanya untuk daftar berisi tipe yang sebanding."); }
          return t;
        },
        balik: (t, a) => { I.need("balik", a, 0); t.reverse(); return t; },
        jumlah: (t, a) => {
          I.need("jumlah", a, 0);
          if (!t.every(isNum)) throw new PlexityError("'jumlah' hanya untuk daftar berisi angka.");
          return t.reduce((x, y) => x + y, 0);
        },
        rata: (t, a) => {
          I.need("rata", a, 0);
          if (!t.length) throw new PlexityError("'rata' tidak bisa untuk daftar kosong.");
          return I.methods.daftar.jumlah(t, []) / t.length;
        },
        maks: (t, a) => { I.need("maks", a, 0); if (!t.length) throw new PlexityError("'maks' tidak bisa untuk daftar kosong."); return t.reduce((m, x) => { try { return cmp(x, m) > 0 ? x : m; } catch (_) { throw new PlexityError("'maks' hanya untuk nilai yang sebanding."); } }); },
        min: (t, a) => { I.need("min", a, 0); if (!t.length) throw new PlexityError("'min' tidak bisa untuk daftar kosong."); return t.reduce((m, x) => { try { return cmp(x, m) < 0 ? x : m; } catch (_) { throw new PlexityError("'min' hanya untuk nilai yang sebanding."); } }); },
        pertama: (t, a) => { I.need("pertama", a, 0); return t.length ? t[0] : null; },
        terakhir: (t, a) => { I.need("terakhir", a, 0); return t.length ? t[t.length - 1] : null; },
        berisi: (t, a) => { I.need("berisi", a, 1); return t.some((x) => eq(x, a[0])); },
        indeks: (t, a) => { I.need("indeks", a, 1); return t.findIndex((x) => eq(x, a[0])); },
        hitung: (t, a) => { I.need("hitung", a, 1); return t.filter((x) => eq(x, a[0])).length; },
        gabung: (t, a) => { I.need("gabung", a, 0, 1); const sep = a.length ? I.strArg("gabung", a[0]) : ""; return t.map(toText).join(sep); },
        salin: (t, a) => { I.need("salin", a, 0); return t.slice(); },
        kosongkan: (t, a) => { I.need("kosongkan", a, 0); t.length = 0; return t; },
        unik: (t, a) => { I.need("unik", a, 0); const out = []; for (const x of t) if (!out.some((y) => eq(x, y))) out.push(x); return out; },
        potong: (t, a) => { I.need("potong", a, 1, 2); const [s, e] = sliceArgs("potong", a); return t.slice(s, e); },
        petakan: async (t, a) => { I.need("petakan", a, 1); const out = []; for (const x of t.slice()) out.push(await I.callValue(a[0], [x], null)); return out; },
        saring: async (t, a) => { I.need("saring", a, 1); const out = []; for (const x of t.slice()) if (truthy(await I.callValue(a[0], [x], null))) out.push(x); return out; },
        lipat: async (t, a) => {
          I.need("lipat", a, 1, 2);
          const items = t.slice(); let acc;
          if (a.length === 2) acc = a[1];
          else { if (!items.length) throw new PlexityError("'lipat' pada daftar kosong membutuhkan nilai awal."); acc = items.shift(); }
          for (const x of items) acc = await I.callValue(a[0], [acc, x], null);
          return acc;
        },
        temukan: async (t, a) => { I.need("temukan", a, 1); for (const x of t.slice()) if (truthy(await I.callValue(a[0], [x], null))) return x; return null; },
        maks_oleh: async (t, a) => { I.need("maks_oleh", a, 1); let best = null, bk = null; for (const x of t.slice()) { const k = await I.callValue(a[0], [x], null); if (bk === null || k > bk) { best = x; bk = k; } } return best; },
        min_oleh: async (t, a) => { I.need("min_oleh", a, 1); let best = null, bk = null; for (const x of t.slice()) { const k = await I.callValue(a[0], [x], null); if (bk === null || k < bk) { best = x; bk = k; } } return best; },
        jumlah_oleh: async (t, a) => { I.need("jumlah_oleh", a, 1); let s = 0; for (const x of t.slice()) { const k = await I.callValue(a[0], [x], null); if (!isNum(k)) throw new PlexityError("'jumlah_oleh' membutuhkan fungsi yang mengembalikan angka."); s += k; } return s; },
        pisah_oleh: async (t, a) => { I.need("pisah_oleh", a, 1); const ya = [], tidak = []; for (const x of t.slice()) (truthy(await I.callValue(a[0], [x], null)) ? ya : tidak).push(x); return [ya, tidak]; },
        putar: (t, a) => {
          I.need("putar", a, 1);
          if (!Number.isInteger(a[0])) throw new PlexityError("'putar' membutuhkan bilangan bulat.");
          if (!t.length) return [];
          const k = ((a[0] % t.length) + t.length) % t.length;
          return t.slice(k).concat(t.slice(0, k));
        },
        tukar: (t, a) => {
          I.need("tukar", a, 2);
          const ix = (v) => { if (!Number.isInteger(v)) throw new PlexityError("'tukar' membutuhkan indeks bilangan bulat."); const k = v < 0 ? t.length + v : v; if (k < 0 || k >= t.length) throw new PlexityError("indeks " + v + " di luar daftar (panjang " + t.length + ")."); return k; };
          const i = ix(a[0]), j = ix(a[1]);
          const tmp = t[i]; t[i] = t[j]; t[j] = tmp; return t;
        },
        awal: (t, a) => { I.need("awal", a, 1); if (!Number.isInteger(a[0]) || a[0] < 0) throw new PlexityError("'awal' membutuhkan bilangan bulat tidak negatif."); return t.slice(0, a[0]); },
        akhir: (t, a) => { I.need("akhir", a, 1); if (!Number.isInteger(a[0]) || a[0] < 0) throw new PlexityError("'akhir' membutuhkan bilangan bulat tidak negatif."); return a[0] === 0 ? [] : t.slice(-a[0]); },
        frekuensi: (t, a) => { I.need("frekuensi", a, 0); const out = new Map(); for (const x of t) out.set(x, (out.get(x) || 0) + 1); return out; },
        kelompok_oleh: async (t, a) => {
          I.need("kelompok_oleh", a, 1);
          const out = new Map();
          for (const x of t.slice()) { const k = await I.callValue(a[0], [x], null); if (!out.has(k)) out.set(k, []); out.get(k).push(x); }
          return out;
        },
        kelompok: (t, a) => {
          I.need("kelompok", a, 1);
          if (!Number.isInteger(a[0]) || a[0] < 1) throw new PlexityError("'kelompok' membutuhkan ukuran bilangan bulat positif.");
          const out = []; for (let i = 0; i < t.length; i += a[0]) out.push(t.slice(i, i + a[0])); return out;
        },
      },
      teks: {
        panjang: (t, a) => { I.need("panjang", a, 0); return cp(t).length; },
        besar: (t, a) => { I.need("besar", a, 0); return t.toUpperCase(); },
        kecil: (t, a) => { I.need("kecil", a, 0); return t.toLowerCase(); },
        judul: (t, a) => { I.need("judul", a, 0); return t.replace(/\p{L}+/gu, (w) => w[0].toUpperCase() + w.slice(1).toLowerCase()); },
        bersih: (t, a) => { I.need("bersih", a, 0); return t.trim(); },
        balik: (t, a) => { I.need("balik", a, 0); return cp(t).reverse().join(""); },
        huruf: (t, a) => { I.need("huruf", a, 0); return cp(t); },
        baris: (t, a) => { I.need("baris", a, 0); const p = t.split(/\r\n|\r|\n/); if (p.length && p[p.length - 1] === "") p.pop(); return p; },
        pecah: (t, a) => {
          I.need("pecah", a, 0, 1);
          if (!a.length) { const s = t.trim(); return s === "" ? [] : s.split(/\s+/); }
          const sep = I.strArg("pecah", a[0]);
          return sep === "" ? cp(t) : t.split(sep);
        },
        ganti: (t, a) => {
          I.need("ganti", a, 2);
          const x = I.strArg("ganti", a[0]), y = I.strArg("ganti", a[1]);
          if (x === "") return y + cp(t).join(y) + (t === "" ? "" : y);
          return t.split(x).join(y);
        },
        cari: (t, a) => { I.need("cari", a, 1); const i = t.indexOf(I.strArg("cari", a[0])); return i < 0 ? -1 : cp(t.slice(0, i)).length; },
        berisi: (t, a) => { I.need("berisi", a, 1); return t.includes(I.strArg("berisi", a[0])); },
        mulai: (t, a) => { I.need("mulai", a, 1); return t.startsWith(I.strArg("mulai", a[0])); },
        akhir: (t, a) => { I.need("akhir", a, 1); return t.endsWith(I.strArg("akhir", a[0])); },
        potong: (t, a) => { I.need("potong", a, 1, 2); const [s, e] = sliceArgs("potong", a); return cp(t).slice(s, e).join(""); },
        ulangi: (t, a) => { I.need("ulangi", a, 1); return t.repeat(Math.max(0, I.intArg("ulangi", a[0]))); },
        hitung: (t, a) => {
          I.need("hitung", a, 1);
          const s = I.strArg("hitung", a[0]);
          if (s === "") throw new PlexityError("'hitung' tidak boleh mencari teks kosong.");
          return t.split(s).length - 1;
        },
        numerik: (t, a) => { I.need("numerik", a, 0); return parseNum(t) !== null; },
        isi_kiri: (t, a) => {
          I.need("isi_kiri", a, 1, 2);
          const ch = a.length === 2 ? I.strArg("isi_kiri", a[1]) : " ";
          if (cp(ch).length !== 1) throw new PlexityError("karakter pengisi harus tepat satu huruf.");
          const n = I.intArg("isi_kiri", a[0]), len = cp(t).length;
          return len >= n ? t : ch.repeat(n - len) + t;
        },
        isi_kanan: (t, a) => {
          I.need("isi_kanan", a, 1, 2);
          const ch = a.length === 2 ? I.strArg("isi_kanan", a[1]) : " ";
          if (cp(ch).length !== 1) throw new PlexityError("karakter pengisi harus tepat satu huruf.");
          const n = I.intArg("isi_kanan", a[0]), len = cp(t).length;
          return len >= n ? t : t + ch.repeat(n - len);
        },
        angka: (t, a) => I.f_angka([t].concat(a)),
      },
      angka: {
        bulat: (t, a) => {
          I.need("bulat", a, 0, 1);
          const d = a.length ? I.intArg("bulat", a[0]) : 0;
          if (d < 0) throw new PlexityError("jumlah digit 'bulat' tidak boleh negatif.");
          return roundHalfUp(t, d);
        },
        lantai: (t, a) => { I.need("lantai", a, 0); return Math.floor(t); },
        langit: (t, a) => { I.need("langit", a, 0); return Math.ceil(t); },
        mutlak: (t, a) => { I.need("mutlak", a, 0); return Math.abs(t); },
        akar: (t, a) => { I.need("akar", a, 0); if (t < 0) throw new PlexityError("'akar' tidak menerima angka negatif."); return Math.sqrt(t); },
        pangkat: (t, a) => { I.need("pangkat", a, 1); return powChecked(t, I.numArg("pangkat", a[0])); },
        genap: (t, a) => { I.need("genap", a, 0); return mod(t, 2) === 0; },
        ganjil: (t, a) => { I.need("ganjil", a, 0); return mod(t, 2) === 1; },
        antara: (t, a) => { I.need("antara", a, 2); return I.numArg("antara", a[0]) <= t && t <= I.numArg("antara", a[1]); },
      },
      kamus: {
        kunci: (t, a) => { I.need("kunci", a, 0); return Array.from(t.keys()); },
        nilai: (t, a) => { I.need("nilai", a, 0); return Array.from(t.values()); },
        panjang: (t, a) => { I.need("panjang", a, 0); return t.size; },
        punya: (t, a) => { I.need("punya", a, 1); return t.has(a[0]); },
        hapus: (t, a) => {
          I.need("hapus", a, 1);
          if (!t.has(a[0])) throw new PlexityError("kunci '" + toText(a[0]) + "' tidak ada di kamus.");
          const v = t.get(a[0]); t.delete(a[0]); return v;
        },
        ambil: (t, a) => { I.need("ambil", a, 1, 2); return t.has(a[0]) ? t.get(a[0]) : (a.length === 2 ? a[1] : null); },
        salin: (t, a) => { I.need("salin", a, 0); return new Map(t); },
        gabung: (t, a) => {
          I.need("gabung", a, 1);
          if (!(a[0] instanceof Map)) throw new PlexityError("'gabung' pada kamus membutuhkan kamus.");
          for (const [k, v] of a[0]) t.set(k, v);
          return t;
        },
        pasangan: (t, a) => { I.need("pasangan", a, 0); return Array.from(t, ([k, v]) => [k, v]); },
        kosongkan: (t, a) => { I.need("kosongkan", a, 0); t.clear(); return t; },
        balik: (t, a) => { I.need("balik", a, 0); const out = new Map(); for (const [k, v] of t) { I.checkKey(v); out.set(v, k); } return out; },
        sebagian: (t, a) => { I.need("sebagian", a, 1, 1000); const ks = Array.isArray(a[0]) ? a[0] : a; const out = new Map(); for (const k of ks) if (t.has(k)) out.set(k, t.get(k)); return out; },
        tanpa: (t, a) => { I.need("tanpa", a, 1, 1000); const ks = new Set(Array.isArray(a[0]) ? a[0] : a); const out = new Map(); for (const [k, v] of t) if (!ks.has(k)) out.set(k, v); return out; },
        peta_nilai: async (t, a) => { I.need("peta_nilai", a, 1); const out = new Map(); for (const [k, v] of Array.from(t)) out.set(k, await I.callValue(a[0], [v, k], null)); return out; },
        saring: async (t, a) => { I.need("saring", a, 1); const out = new Map(); for (const [k, v] of Array.from(t)) if (truthy(await I.callValue(a[0], [k, v], null))) out.set(k, v); return out; },
        urutkan_kunci: (t, a) => { I.need("urutkan_kunci", a, 0); return new Map(Array.from(t).sort((x, y) => (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0))); },
      },
    };
  }

  // ----- fungsi bawaan -----
  async f_masukan(a) {
    this.need("masukan", a, 0, 1);
    if (!this.io.input) throw new PlexityError("masukan tidak tersedia di lingkungan ini.");
    const v = await this.io.input(a.length ? toText(a[0]) : "");
    if (v === null || v === undefined) throw new StopSignal();
    return v;
  }
  f_angka(a) {
    this.need("angka", a, 1, 2);
    const v = a[0];
    if (isNum(v)) return v;
    if (typeof v === "boolean") return v ? 1 : 0;
    if (typeof v === "string") {
      const t = v.trim();
      if (/^[+-]?\d+$/.test(t) || /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(t)) return Number(t);
    }
    if (a.length === 2) return a[1];
    throw new PlexityError("nilai '" + toText(v) + "' tidak dapat diubah menjadi angka.");
  }
  f_teks(a) { this.need("teks", a, 1); return toText(a[0]); }
  f_tipe(a) { this.need("tipe", a, 1); return kindOf(a[0]); }
  f_panjang(a) {
    this.need("panjang", a, 1);
    const v = a[0];
    if (typeof v === "string") return cp(v).length;
    if (Array.isArray(v)) return v.length;
    if (v instanceof Map || v instanceof Set) return v.size;
    throw new PlexityError("'panjang' hanya menerima teks, daftar, himpunan, atau kamus.");
  }
  f_daftar(a) {
    this.need("daftar", a, 1);
    const v = a[0];
    if (typeof v === "string") return cp(v);
    if (Array.isArray(v)) return v.slice();
    if (v instanceof Map) return Array.from(v.keys());
    if (v instanceof Set) return Array.from(v);
    throw new PlexityError("'daftar' hanya menerima teks, daftar, himpunan, atau kamus.");
  }
  f_rentang(a) {
    this.need("rentang", a, 1, 3);
    if (!a.every(isNum)) throw new PlexityError("'rentang' hanya menerima angka.");
    let start, end, step;
    if (a.length === 1) { start = 0; end = a[0]; step = 1; }
    else if (a.length === 2) { start = a[0]; end = a[1]; step = 1; }
    else { [start, end, step] = a; }
    if (step === 0) throw new PlexityError("langkah 'rentang' tidak boleh 0.");
    const out = [];
    for (let cur = start; step > 0 ? cur <= end : cur >= end; cur += step) {
      out.push(cur);
      if (out.length > 5000000) throw new PlexityError("'rentang' terlalu besar.");
    }
    return out;
  }
  f_acak(a) { this.need("acak", a, 0); return Math.random(); }
  f_acak_antara(a) {
    this.need("acak_antara", a, 2);
    const [lo, hi] = a;
    if (!isNum(lo) || !isNum(hi)) throw new PlexityError("'acak_antara' membutuhkan angka.");
    if (Number.isInteger(lo) && Number.isInteger(hi)) {
      if (hi < lo) throw new PlexityError("batas atas harus lebih besar dari batas bawah.");
      return lo + Math.floor(Math.random() * (hi - lo + 1));
    }
    return lo + Math.random() * (hi - lo);
  }
  f_pilih_acak(a) {
    this.need("pilih_acak", a, 1);
    const v = a[0], items = typeof v === "string" ? cp(v) : v;
    if (!Array.isArray(items) || items.length === 0) throw new PlexityError("'pilih_acak' membutuhkan daftar/teks yang tidak kosong.");
    return items[Math.floor(Math.random() * items.length)];
  }
  f_waktu(a) { this.need("waktu", a, 0); return Date.now() / 1000; }
  f_tanggal(a) {
    this.need("tanggal", a, 0, 1);
    const fmt = a.length ? this.strArg("tanggal", a[0]) : "%Y-%m-%d";
    const d = new Date(), p = (n) => String(n).padStart(2, "0");
    const map = { Y: d.getFullYear(), m: p(d.getMonth() + 1), d: p(d.getDate()), H: p(d.getHours()), M: p(d.getMinutes()),
      S: p(d.getSeconds()), y: p(d.getFullYear() % 100), "%": "%" };
    return fmt.replace(/%([YmdHMSy%])/g, (_, k) => String(map[k]));
  }
  async f_tidur(a) {
    this.need("tidur", a, 1);
    let ms = Math.max(0, this.numArg("tidur", a[0])) * 1000;
    while (ms > 0) {
      const step = Math.min(ms, 100);
      await sleep(step);
      ms -= step;
      if (this.io.stopped && this.io.stopped()) throw new StopSignal();
    }
    return null;
  }
  f_keluar(a) { this.need("keluar", a, 0, 1); throw new ExitSignal(a.length ? this.intArg("keluar", a[0]) : 0); }
  async f_baca_file(a) {
    this.need("baca_file", a, 1);
    const p = this.strArg("baca_file", a[0]);
    if (!this.io.readFile) throw new PlexityError("akses file tidak tersedia.");
    try { return await this.io.readFile(this.resolvePath(p)); }
    catch (e) { throw new PlexityError("tidak dapat membaca file '" + p + "': " + ((e && e.message) || e)); }
  }
  async f_tulis_file(a) {
    this.need("tulis_file", a, 2);
    const p = this.strArg("tulis_file", a[0]);
    if (!this.io.writeFile) throw new PlexityError("akses file tidak tersedia.");
    try { await this.io.writeFile(this.resolvePath(p), toText(a[1])); }
    catch (e) { throw new PlexityError("tidak dapat menulis file '" + p + "': " + ((e && e.message) || e)); }
    return null;
  }
  async f_tambah_file(a) {
    this.need("tambah_file", a, 2);
    const p = this.strArg("tambah_file", a[0]);
    if (!this.io.appendFile) throw new PlexityError("akses file tidak tersedia.");
    try { await this.io.appendFile(this.resolvePath(p), toText(a[1])); }
    catch (e) { throw new PlexityError("tidak dapat menulis file '" + p + "': " + ((e && e.message) || e)); }
    return null;
  }
  async f_ada_file(a) {
    this.need("ada_file", a, 1);
    const p = this.strArg("ada_file", a[0]);
    if (!this.io.exists) throw new PlexityError("akses file tidak tersedia.");
    return !!(await this.io.exists(this.resolvePath(p)));
  }
  extreme(name, a, pick) {
    const items = a.length === 1 && Array.isArray(a[0]) ? a[0] : a;
    if (!items.length) throw new PlexityError("'" + name + "' membutuhkan minimal satu nilai.");
    const ok = items.every((x) => isNum(x) || typeof x === "boolean") || items.every((x) => typeof x === "string");
    if (!ok) throw new PlexityError("'" + name + "' hanya untuk nilai yang sebanding.");
    return items.reduce((m, x) => (pick(x, m) ? x : m));
  }
  f_maks(a) { return this.extreme("maks", a, (x, m) => x > m); }
  f_min(a) { return this.extreme("min", a, (x, m) => x < m); }
}

// ---------------- API publik ----------------
function parse(source) { return new Parser(new Lexer(source).tokens()).parse(); }

function check(source) {
  try { source = tyzMaybe(source); parse(source); return null; }
  catch (e) { if (e instanceof PlexityError) return e.message; throw e; }
}

/* ---------- 8 FG5: bantuan otomatis saat terjadi kesalahan ---------- */
const SIG8 = {"acak":{"angka":["angka()","Angka acak 0 sampai 1."],"antara":["antara(a, b)","Bilangan bulat acak."],"pilih":["pilih(daftar)","Satu item acak."],"kocok":["kocok(daftar)","Salinan daftar dengan urutan diacak."],"contoh":["contoh(daftar, n)","n item acak tanpa pengulangan."]},"waktu":{"sekarang":["sekarang()","Waktu sekarang dalam detik."],"tidur":["tidur(detik)","Menunggu beberapa detik."],"milidetik":["milidetik()","Waktu sekarang dalam milidetik."]},"tanggal":{"format":["format(pola)","Tanggal/jam dengan pola %Y %m %d %H %M %S."],"tahun":["tahun()","Bagian tanggal sekarang."],"bulan":["bulan()","Bagian tanggal sekarang."],"hari":["hari()","Bagian tanggal sekarang."],"jam":["jam()","Bagian jam sekarang."],"menit":["menit()","Bagian jam sekarang."],"detik":["detik()","Bagian jam sekarang."],"nama_hari":["nama_hari()","Nama hari dan bulan dalam bahasa Indonesia."],"nama_bulan":["nama_bulan()","Nama hari dan bulan dalam bahasa Indonesia."]},"matematika":{"sin":["sin(x)","Fungsi trigonometri (radian)."],"cos":["cos(x)","Fungsi trigonometri (radian)."],"tan":["tan(x)","Fungsi trigonometri (radian)."],"asin":["asin","Kebalikan trigonometri."],"acos":["acos","Kebalikan trigonometri."],"atan":["atan","Kebalikan trigonometri."],"atan2":["atan2(y, x)","Kebalikan trigonometri."],"log":["log(x, basis)","Logaritma dan eksponen."],"log10":["log10","Logaritma dan eksponen."],"log2":["log2","Logaritma dan eksponen."],"exp":["exp","Logaritma dan eksponen."],"akar":["akar(x)","Akar, pangkat, nilai mutlak."],"pangkat":["pangkat(a, b)","Akar, pangkat, nilai mutlak."],"lantai":["lantai(x)","Pembulatan ke bawah dan ke atas."],"langit":["langit(x)","Pembulatan ke bawah dan ke atas."],"mutlak":["mutlak(x)","Akar, pangkat, nilai mutlak."],"derajat":["derajat(x)","Konversi sudut."],"radian":["radian(x)","Konversi sudut."],"faktorial":["faktorial(n)","Faktorial 0 sampai 170."],"fpb":["fpb(a, b)","Faktor persekutuan terbesar dan kelipatan persekutuan terkecil."],"kpk":["kpk(a, b)","Faktor persekutuan terbesar dan kelipatan persekutuan terkecil."]},"json":{"urai":["urai(teks)","Mengubah teks JSON menjadi kamus, daftar, atau nilai."],"teks":["teks(nilai, indentasi)","Mengubah nilai menjadi teks JSON."]},"regex":{"cocok":["cocok(pola, teks)","Benar jika ada yang cocok."],"cari":["cari(pola, teks)","Kecocokan pertama, atau kosong."],"semua":["semua(pola, teks)","Daftar semua kecocokan."],"ganti":["ganti(pola, baru, teks)","Mengganti semua kecocokan."],"pecah":["pecah(pola, teks)","Memecah teks menjadi daftar."]},"statistik":{"jumlah":["jumlah","Ukuran pemusatan dasar."],"rata":["rata","Ukuran pemusatan dasar."],"median":["median","Ukuran pemusatan dasar."],"modus":["modus","Ukuran pemusatan dasar."],"varians":["varians","Varians dan simpangan baku sampel (minimal 2 angka)."],"simpangan":["simpangan","Varians dan simpangan baku sampel (minimal 2 angka)."]},"koleksi":{"hitung":["hitung(daftar atau teks)","Kamus berisi jumlah kemunculan tiap item."],"paling_umum":["paling_umum(daftar, n)","Daftar pasangan [item, jumlah] dari yang paling sering."]},"sandi":{"base64":["base64(teks)","Penyandian Base64 (UTF-8)."],"dari_base64":["dari_base64(teks)","Penyandian Base64 (UTF-8)."],"sha256":["sha256(teks)","Hash SHA-256 dalam heksadesimal."],"uuid":["uuid()","Pengenal acak UUID."]},"web":{"muat":["muat(url)","Mengunduh isi alamat sebagai teks."],"muat_json":["muat_json(url)","Mengunduh dan langsung mengurai JSON."]},"bit":{"dan":["dan(a, b)","Operasi bit AND, OR, XOR."],"atau":["atau(a, b)","Operasi bit AND, OR, XOR."],"xor":["xor(a, b)","Operasi bit AND, OR, XOR."],"bukan":["bukan(a)","Pelengkap bit: -a - 1."],"geser_kiri":["geser_kiri(a, n)","Menggeser bit ke kiri atau kanan sejauh n."],"geser_kanan":["geser_kanan(a, n)","Menggeser bit ke kiri atau kanan sejauh n."],"hitung_satu":["hitung_satu(a)","Jumlah bit 1, dan panjang bit."],"ambil":["ambil(a, i)","Membaca atau mengubah bit ke-i (mulai dari 0)."],"atur":["atur(a, i, nilai)","Membaca atau mengubah bit ke-i (mulai dari 0)."],"panjang":["panjang(a)","Jumlah bit 1, dan panjang bit."],"pangkat_dua":["pangkat_dua(a)","Benar jika a adalah pangkat dua."]},"aljabar":{"kuadrat":["kuadrat(a, b, c)","Daftar akar real dari ax² + bx + c = 0 (kosong jika tidak ada)."],"diskriminan":["diskriminan(a, b, c)","Nilai b² - 4ac."],"linear":["linear(a, b)","Penyelesaian ax + b = 0."],"sistem":["sistem(a1, b1, c1, a2, b2, c2)","Penyelesaian [x, y] dari dua persamaan linear."],"polinom":["polinom(koefisien, x)","Nilai polinom (koefisien dari pangkat tertinggi)."],"turunan":["turunan(f, x, h)","Turunan numerik di titik x."],"integral":["integral(f, a, b, n)","Integral numerik (aturan Simpson)."],"akar_fungsi":["akar_fungsi(f, a, b)","Akar f pada selang [a, b] dengan metode bagi dua."]},"kode":{"morse":["morse(teks)","Teks ke kode Morse dan sebaliknya."],"dari_morse":["dari_morse(kode)","Teks ke kode Morse dan sebaliknya."],"caesar":["caesar(teks, geser)","Sandi geser huruf."],"rot13":["rot13(teks)","Sandi geser huruf."],"vigenere":["vigenere(teks, kunci, balik)","Sandi Vigenere; isi balik dengan benar untuk menguraikan."],"ke_biner_teks":["ke_biner_teks(teks)","Teks UTF-8 ke biner 8 digit dan sebaliknya."],"dari_biner_teks":["dari_biner_teks(biner)","Teks UTF-8 ke biner 8 digit dan sebaliknya."],"balik_kata":["balik_kata(teks)","Membalik huruf tiap kata."]},"graf":{"bfs":["bfs(graf, awal)","Urutan kunjungan simpul."],"dfs":["dfs(graf, awal)","Urutan kunjungan simpul."],"jalur":["jalur(graf, dari, ke)","Jalur dengan lompatan paling sedikit, atau kosong."],"dijkstra":["dijkstra(graf, dari, ke)","Kamus {jarak, jalur} berbobot, atau kosong."],"terhubung":["terhubung(graf, a, b)","Benar jika b dapat dicapai dari a."],"urut_topologi":["urut_topologi(graf)","Urutan topologi, dan daftar semua simpul."],"simpul":["simpul(graf)","Urutan topologi, dan daftar semua simpul."]},"fisika":{"gravitasi":["gravitasi","Konstanta bawaan."],"kecepatan_cahaya":["kecepatan_cahaya","Konstanta bawaan."],"konstanta_gravitasi":["konstanta_gravitasi","Konstanta bawaan."],"kecepatan":["kecepatan","Rumus gerak dan gaya."],"percepatan":["percepatan","Rumus gerak dan gaya."],"gaya":["gaya","Rumus gerak dan gaya."],"usaha":["usaha","Rumus gerak dan gaya."],"daya":["daya","Rumus gerak dan gaya."],"tekanan":["tekanan","Rumus gerak dan gaya."],"energi_kinetik":["energi_kinetik(m, v)","Energi kinetik dan potensial."],"energi_potensial":["energi_potensial(m, h)","Energi kinetik dan potensial."],"waktu_jatuh":["waktu_jatuh(tinggi)","Waktu jatuh bebas."],"tegangan":["tegangan","Hukum Ohm."],"arus":["arus","Hukum Ohm."],"hambatan":["hambatan","Hukum Ohm."],"hambatan_seri":["hambatan_seri(daftar)","Hambatan pengganti."],"hambatan_paralel":["hambatan_paralel(daftar)","Hambatan pengganti."],"frekuensi":["frekuensi(periode)","Gelombang."],"panjang_gelombang":["panjang_gelombang(v, f)","Gelombang."]},"algoritma":{"gelembung":["gelembung","Pengurutan daftar angka atau teks."],"seleksi":["seleksi","Pengurutan daftar angka atau teks."],"sisip":["sisip","Pengurutan daftar angka atau teks."],"gabung":["gabung","Pengurutan daftar angka atau teks."],"cepat":["cepat","Pengurutan daftar angka atau teks."],"cari_biner":["cari_biner(daftar, nilai)","Indeks nilai, atau -1."],"cari_linear":["cari_linear(daftar, nilai)","Indeks nilai, atau -1."],"jarak_edit":["jarak_edit(a, b)","Jarak Levenshtein."],"lcs":["lcs(a, b)","Subsekuens bersama terpanjang."],"hanoi":["hanoi(n)","Daftar langkah Menara Hanoi [dari, ke]."]},"pecahan":{"buat":["buat(p, q)","Membuat atau menyederhanakan pecahan."],"sederhanakan":["sederhanakan(pecahan)","Membuat atau menyederhanakan pecahan."],"tambah":["tambah","Operasi dua pecahan."],"kurang":["kurang","Operasi dua pecahan."],"kali":["kali","Operasi dua pecahan."],"bagi":["bagi","Operasi dua pecahan."],"banding":["banding(a, b)","-1, 0, atau 1."],"ke_desimal":["ke_desimal(pecahan)","Pecahan dan desimal; penyebut maksimum bisa diatur."],"dari_desimal":["dari_desimal(x, maks)","Pecahan dan desimal; penyebut maksimum bisa diatur."],"campuran":["campuran(pecahan)","[bulat, pembilang, penyebut]."],"ke_teks":["ke_teks(pecahan)","Teks seperti 3/4."]},"kompleks":{"buat":["buat(a, b)","Membuat bilangan kompleks."],"tambah":["tambah","Operasi dua bilangan kompleks."],"kurang":["kurang","Operasi dua bilangan kompleks."],"kali":["kali","Operasi dua bilangan kompleks."],"bagi":["bagi","Operasi dua bilangan kompleks."],"modulus":["modulus(z)","Besar, sudut, dan sekawan."],"argumen":["argumen(z)","Besar, sudut, dan sekawan."],"sekawan":["sekawan(z)","Besar, sudut, dan sekawan."],"pangkat":["pangkat(z, n)","Pangkat bulat, dan dua akar kuadrat."],"akar":["akar(z)","Pangkat bulat, dan dua akar kuadrat."],"dari_kutub":["dari_kutub(r, sudut)","Dari bentuk kutub."],"ke_teks":["ke_teks(z)","Teks seperti 3+4i."]},"analisis":{"regresi":["regresi(x, y)","Kamus {kemiringan, titik_potong, r2}."],"korelasi":["korelasi(x, y)","Korelasi Pearson."],"kuartil":["kuartil(daftar)","Kuartil Q1, Q2, Q3, dan persentil 0 sampai 100."],"persentil":["persentil(daftar, p)","Kuartil Q1, Q2, Q3, dan persentil 0 sampai 100."],"rentang":["rentang(daftar)","Selisih maks-min, dan nilai pencilan (aturan 1,5 IQR)."],"z_skor":["z_skor(daftar)","Skor z, dan skala 0 sampai 1."],"normalisasi":["normalisasi(daftar)","Skor z, dan skala 0 sampai 1."],"rata_bergerak":["rata_bergerak(daftar, n)","Rata-rata jendela n."],"histogram":["histogram(daftar, kotak)","Daftar [batas bawah, batas atas, jumlah]."],"pencilan":["pencilan(daftar)","Selisih maks-min, dan nilai pencilan (aturan 1,5 IQR)."]},"tampil":{"tabel":["tabel(baris, judul)","Tabel dari daftar baris; baris pertama jadi judul jika judul benar."],"bar":["bar(nilai, maks, lebar)","Bilah kemajuan dengan persen."],"kotak":["kotak(teks)","Teks dalam bingkai."],"garis":["garis(n, karakter)","Garis berulang."],"batang":["batang(data, lebar)","Diagram batang dari kamus atau daftar pasangan."]},"struktur":{"tumpukan":["tumpukan()","LIFO: ambil mengeluarkan yang terakhir masuk."],"antrean":["antrean()","FIFO: ambil mengeluarkan yang pertama masuk."],"prioritas":["prioritas()","dorong(nilai, prioritas); angka terkecil keluar duluan."],"cache":["cache(kapasitas)","Cache LRU dengan simpan, ambil, ada, ukuran, kunci, bersihkan."]},"simulasi":{"benih":["benih(n)","Pembangkit acak yang bisa diulang: angka, antara, pilih, kocok, dadu, koin."],"acak":["acak()","Pembangkit dengan metode yang sama tanpa benih."],"lempar_dadu":["lempar_dadu(n, sisi)","Daftar hasil, dan kamus {kepala, ekor}."],"lempar_koin":["lempar_koin(n)","Daftar hasil, dan kamus {kepala, ekor}."],"monte_carlo_pi":["monte_carlo_pi(n)","Perkiraan pi, dan posisi akhir jalan acak."],"jalan_acak":["jalan_acak(n)","Perkiraan pi, dan posisi akhir jalan acak."]},"ekstrak":{"angka":["angka(t)","Semua angka (termasuk negatif dan desimal) sebagai daftar angka."],"email":["email(t)","Daftar alamat email."],"url":["url(t)","Daftar tautan http dan https."],"tagar":["tagar(t)","Daftar #tagar."],"sebutan":["sebutan(t)","Daftar @sebutan (alamat email tidak ikut)."],"tanggal":["tanggal(t)","Tanggal berbentuk 2026-12-21 atau 21/12/2026."],"telepon":["telepon(t)","Nomor ponsel Indonesia (08..., 628..., +628...)."]},"kesehatan":{"bmi":["bmi(berat_kg, tinggi_cm)","Indeks massa tubuh, satu desimal."],"kategori_bmi":["kategori_bmi(bmi)","\"berat kurang\", \"normal\", \"berat lebih\", atau \"obesitas\" (batas 18,5, 25, dan 30)."],"bmr":["bmr(berat, tinggi, umur, jk)","Perkiraan kalori istirahat (rumus Mifflin-St Jeor). jk: \"pria\" atau \"wanita\"."],"kalori_harian":["kalori_harian(bmr, aktivitas)","BMR dikali faktor aktivitas: rendah, ringan, sedang, tinggi, sangat tinggi."],"detak_maks":["detak_maks(umur)","Perkiraan detak jantung maksimum (220 dikurangi umur)."],"air_harian":["air_harian(berat)","Perkiraan kebutuhan air dalam ml (30 ml per kg)."]},"palsu":{"nama":["nama()","Nama acak."],"email":["email(nama)","Email acak berakhiran example.com. Nama opsional."],"telepon":["telepon()","Nomor ponsel acak (diawali 0812)."],"kalimat":["kalimat(n)","Kalimat acak berisi n kata (bawaan 8)."],"tanggal":["tanggal(dari, ke)","Tanggal acak yang valid antara dua tahun (bawaan 1990 sampai 2005)."],"pengguna":["pengguna()","Kamus berisi nama, email, telepon, umur, dan kota."]},"bagan":{"sparkline":["sparkline(daftar)","Grafik mini satu baris dari daftar angka."],"bar":["bar(nilai, maks, lebar)","Batang progres sepanjang lebar (bawaan 20)."],"batang":["batang(kamus, lebar)","Diagram batang banyak baris dari kamus atau daftar pasangan [label, nilai]."],"histogram":["histogram(daftar, kotak)","Histogram teks dengan jumlah kotak tertentu (bawaan 5)."]},"rapi":{"tanggal":["tanggal(\"2026-12-21\")","21 Desember 2026."],"hari_tanggal":["hari_tanggal(\"2026-12-21\")","Senin, 21 Desember 2026."],"durasi":["durasi(detik)","Detik menjadi \"1 jam 5 menit 3 detik\"."],"daftar":["daftar(daftar)","\"a, b, dan c\" atau \"a dan b\"."],"angka":["angka(n, desimal)","Pemisah ribuan titik, desimal koma: 1.234.567,89."],"persen":["persen(pecahan, desimal)","0,756 menjadi 75,6%."],"urutan":["urutan(n)","3 menjadi ke-3."]},"ejaan":{"suku_kata":["suku_kata(kata)","Memecah satu kata menjadi daftar suku kata."],"jumlah_suku":["jumlah_suku(kata)","Jumlah suku kata."],"singkatan":["singkatan(frasa)","Akronim dari huruf awal tiap kata (kata sambung seperti dan, yang, di dilewati)."],"inisial":["inisial(nama)","Huruf awal tiap kata nama."],"nama_kapital":["nama_kapital(nama)","Huruf kapital tiap kata nama, kecuali bin, binti, van, de, dan sejenisnya."]},"rapor":{"huruf":["huruf(nilai)","Nilai 0 sampai 100 menjadi huruf: A mulai 85, B mulai 70, C mulai 55, D mulai 40, selebihnya E."],"bobot":["bobot(huruf)","Bobot huruf: A 4, B 3, C 2, D 1, E 0."],"ip":["ip(daftar)","Indeks prestasi dari daftar pasangan [huruf, sks], dua desimal."],"peringkat":["peringkat(daftar)","Peringkat tiap nilai (1 tertinggi). Nilai sama berbagi peringkat: 1, 2, 2, 4."],"lulus":["lulus(nilai, batas)","Benar jika nilai mencapai batas (bawaan 60)."]},"penanggalan":{"zodiak":["zodiak(\"2000-03-21\")","Zodiak (Aries)."],"shio":["shio(2026)","Shio menurut tahun (Kuda)."],"pasaran":["pasaran(\"2026-12-22\")","Pasaran Jawa: Legi, Pahing, Pon, Wage, atau Kliwon."],"weton":["weton(\"2026-12-22\")","Hari dan pasaran, misalnya \"Selasa Pon\"."],"usia":["usia(lahir, acuan)","Usia dalam tahun penuh. Acuan opsional, bawaan hari ini."],"usia_lengkap":["usia_lengkap(lahir, acuan)","Usia dalam teks: \"26 tahun 7 bulan 2 hari\"."]},"kasir":{"subtotal":["subtotal(daftar)","Jumlah harga kali jumlah. Item berbentuk [nama, harga, jumlah], jumlah opsional (bawaan 1)."],"struk":["struk(daftar, ppn, diskon)","Struk teks rapi dengan format rupiah. PPN dan diskon dalam persen, keduanya opsional. Diskon dihitung lebih dulu, PPN dari sisanya."],"bagi_tagihan":["bagi_tagihan(total, orang)","Daftar tagihan per orang yang jumlahnya tepat sama dengan total (sisa rupiah dibagi ke orang-orang pertama)."]},"musik":{"nomor_midi":["nomor_midi(\"C4\")","Nomor MIDI nada (60). Menerima # dan b, misalnya F#3 atau Bb5."],"nama_nada":["nama_nada(72)","Nomor MIDI menjadi nama nada (C5)."],"frekuensi":["frekuensi(\"A4\")","Frekuensi nada dalam Hz (440), dua desimal."],"tangga":["tangga(nada, jenis)","Daftar nada satu tangga lengkap dengan oktaf atasnya. Jenis: mayor (bawaan), minor, pentatonik."],"akor":["akor(nada, jenis)","Tiga nada akor. Jenis: mayor (bawaan) atau minor."],"transpos":["transpos(daftar, n)","Menggeser semua nada sebanyak n semiton."],"interval":["interval(a, b)","Jarak dari nada a ke b dalam semiton (bisa negatif)."]},"masak":{"konversi":["konversi(jumlah, dari, ke)","Mengubah satuan dalam keluarga yang sama: volume (ml, liter, sdt, sdm, cangkir) atau berat (gram, kg, ons)."],"skala":["skala(bahan, porsi_lama, porsi_baru)","Kamus bahan {nama: jumlah} diskalakan ke porsi baru, dibulatkan dua desimal."],"satuan":["satuan()","Daftar satuan yang dikenal."]},"jelajah":{"modul":["modul()","Daftar semua modul, urut abjad."],"isi":["isi(\"rapi\")","Daftar fungsi di dalam sebuah modul."],"cari":["cari(\"persen\")","Mencari fungsi yang namanya memuat kata itu di semua modul, hasilnya berbentuk \"modul.fungsi\"."],"metode":["metode(\"himpunan\")","Daftar metode sebuah tipe: daftar, teks, angka, kamus, himpunan."],"periksa":["periksa(kode)","Memeriksa teks kode dan mengembalikan daftar peringatan."]},"naskah":{"kalimat":["kalimat(teks)","Daftar kalimat."],"frekuensi_kata":["frekuensi_kata(teks, n)","n kata paling sering, berupa [kata, jumlah]."],"kata_kunci":["kata_kunci(teks, n)","n kata terpenting (tanpa kata hubung umum)."],"kata_unik":["kata_unik(teks)","Kata tanpa duplikat, dan rata-rata panjang kata."],"baca_waktu":["baca_waktu(teks, kata_per_menit)","Perkiraan menit membaca."],"kesamaan":["kesamaan(a, b)","Kemiripan kata 0 sampai 1 (Jaccard)."],"ngram":["ngram(teks, n, jenis)","Urutan n kata atau n huruf; jenis \"kata\" atau \"huruf\"."],"rata_panjang_kata":["rata_panjang_kata(teks)","Kata tanpa duplikat, dan rata-rata panjang kata."],"rapikan_spasi":["rapikan_spasi(teks)","Merapikan spasi, dan huruf besar di awal kalimat."],"kapital_kalimat":["kapital_kalimat(teks)","Merapikan spasi, dan huruf besar di awal kalimat."]},"permainan":{"dek":["dek()","52 kartu, dan kamus {tangan, sisa}."],"bagikan":["bagikan(dek, n)","52 kartu, dan kamus {tangan, sisa}."],"nilai_blackjack":["nilai_blackjack(tangan)","Nilai tangan blackjack (As jadi 1 atau 11)."],"dadu_notasi":["dadu_notasi(teks)","Lempar dadu seperti \"2d6+3\"; kamus {lemparan, total}."],"papan":["papan(baris, kolom, isi)","Papan berupa daftar baris."],"papan_tampil":["papan_tampil(papan, pemisah)","Papan jadi teks; kosong ditampilkan sebagai titik."],"tetangga":["tetangga(papan, r, c, diagonal)","Posisi [r, c] yang bersebelahan."],"menang_silang_nol":["menang_silang_nol(papan)","\"X\" atau \"O\" jika menang, \"seri\", atau kosong."]},"jam":{"ke_menit":["ke_menit(jam)","Jam ke menit sejak tengah malam, dan sebaliknya."],"dari_menit":["dari_menit(menit)","Jam ke menit sejak tengah malam, dan sebaliknya."],"tambah":["tambah(jam, menit)","Menambah menit (boleh negatif; melewati tengah malam)."],"selisih":["selisih(awal, akhir)","Selisih menit, melewati tengah malam bila perlu."],"antara":["antara(jam, mulai, akhir)","Benar jika jam dalam rentang (boleh melewati tengah malam)."],"durasi_teks":["durasi_teks(detik)","\"1 jam 2 menit\", dan \"01:02:03\"."],"detik_ke_jam":["detik_ke_jam(detik)","\"1 jam 2 menit\", dan \"01:02:03\"."],"format_12":["format_12(jam)","Format 12 jam dengan AM atau PM."],"ubah_zona":["ubah_zona(jam, dari, ke)","Zona: WIB, WITA, WIT, UTC."]},"peta":{"jarak":["jarak(lat1, lon1, lat2, lon2)","Jarak dalam km (Haversine)."],"arah":["arah(lat1, lon1, lat2, lon2)","Arah awal 0 sampai 360 derajat."],"tujuan":["tujuan(lat, lon, km, arah)","Titik tujuan [lat, lon]."],"titik_tengah":["titik_tengah(lat1, lon1, lat2, lon2)","Titik tengah di bola bumi."],"kota":["kota(nama)","Koordinat 24 kota Indonesia, dan daftarnya."],"daftar_kota":["daftar_kota()","Koordinat 24 kota Indonesia, dan daftarnya."],"kota_terdekat":["kota_terdekat(lat, lon)","Kamus {nama, jarak} dari kota terdekat."],"mata_angin":["mata_angin(derajat)","Nama arah (Utara, Timur Laut, ...), dan teks derajat-menit-detik."],"derajat_dms":["derajat_dms(derajat)","Nama arah (Utara, Timur Laut, ...), dan teks derajat-menit-detik."]},"rumus":{"hitung":["hitung(rumus, variabel)","Nilai rumus; variabel berupa kamus seperti {x: 2}."],"valid":["valid(rumus)","Benar jika rumus tertulis dengan benar."],"tabel":["tabel(rumus, nama, bawah, atas)","11 pasangan [x, hasil] dari bawah sampai atas."]},"vektor":{"tambah":["tambah","Operasi dasar; skalar(v, k) mengalikan dengan k."],"kurang":["kurang","Operasi dasar; skalar(v, k) mengalikan dengan k."],"skalar":["skalar","Operasi dasar; skalar(v, k) mengalikan dengan k."],"titik":["titik(a, b)","Hasil kali titik, dan silang (3 dimensi)."],"silang":["silang(a, b)","Hasil kali titik, dan silang (3 dimensi)."],"panjang":["panjang(v)","Panjang, vektor satuan, dan jarak."],"normal":["normal(v)","Panjang, vektor satuan, dan jarak."],"sudut":["sudut(a, b)","Sudut dalam derajat."],"proyeksi":["proyeksi(a, b)","Proyeksi a pada b."],"jarak":["jarak(a, b)","Panjang, vektor satuan, dan jarak."]},"logika":{"dan":["dan","Gerbang logika dua nilai."],"atau":["atau","Gerbang logika dua nilai."],"xor":["xor","Gerbang logika dua nilai."],"nand":["nand","Gerbang logika dua nilai."],"nor":["nor","Gerbang logika dua nilai."],"implikasi":["implikasi(a, b)","a lalu b, dan a sama dengan b."],"ekuivalen":["ekuivalen(a, b)","a lalu b, dan a sama dengan b."],"semua":["semua(daftar)","Semua benar, atau ada yang benar."],"ada":["ada(daftar)","Semua benar, atau ada yang benar."],"tabel_kebenaran":["tabel_kebenaran(fungsi, n)","Semua kombinasi n variabel (1 sampai 4) beserta hasilnya."]},"pola":{"pascal":["pascal(n)","Segitiga Pascal, dan matriks spiral n x n."],"spiral":["spiral(n)","Segitiga Pascal, dan matriks spiral n x n."],"segitiga":["segitiga(n, karakter)","Pola teks."],"piramida":["piramida(n, karakter)","Pola teks."],"belah_ketupat":["belah_ketupat(n, karakter)","Pola teks."],"papan_catur":["papan_catur(n)","Pola teks."],"fizzbuzz":["fizzbuzz(n)","Daftar FizzBuzz dari 1 sampai n."]},"peluang":{"binomial":["binomial(n, k, p)","Peluang tepat k, dan paling banyak k."],"kumulatif_binomial":["kumulatif_binomial(n, k, p)","Peluang tepat k, dan paling banyak k."],"poisson":["poisson(k, lambda)","Distribusi Poisson dan geometrik."],"geometrik":["geometrik(k, p)","Distribusi Poisson dan geometrik."],"minimal_satu":["minimal_satu(p, n)","Peluang minimal satu berhasil dalam n percobaan."],"normal_pdf":["normal_pdf(x, rata, sebaran)","Distribusi normal (bawaan: rata 0, sebaran 1)."],"normal_cdf":["normal_cdf(x, rata, sebaran)","Distribusi normal (bawaan: rata 0, sebaran 1)."],"harapan":["harapan(nilai, peluang)","Nilai harapan."]},"deret":{"aritmetika":["aritmetika(awal, beda, n)","Daftar suku."],"geometri":["geometri(awal, rasio, n)","Daftar suku."],"jumlah_aritmetika":["jumlah_aritmetika","Jumlah deret."],"jumlah_geometri":["jumlah_geometri","Jumlah deret."],"tak_hingga":["tak_hingga","Jumlah deret."],"segitiga":["segitiga(n)","Deret khusus."],"kuadrat":["kuadrat(n)","Deret khusus."],"collatz":["collatz(n)","Deret khusus."],"tebak_pola":["tebak_pola(daftar)","Mengenali pola aritmetika atau geometri dan suku berikutnya."]},"numpxy":{"pi":["pi","Konstanta."],"e":["e","Konstanta."],"inf":["inf","Konstanta."],"nan":["nan","Konstanta."],"linalg":["linalg","Aljabar linear. norm dengan ord hanya untuk vektor."],"random":["random","Bilangan acak; seed membuat hasilnya bisa diulang."],"array":["array(x)","Membuat larik. Bentuk berupa angka atau daftar, misalnya [2, 3]."],"zeros":["zeros(bentuk)","Membuat larik. Bentuk berupa angka atau daftar, misalnya [2, 3]."],"ones":["ones(bentuk)","Membuat larik. Bentuk berupa angka atau daftar, misalnya [2, 3]."],"full":["full(bentuk, nilai)","Membuat larik. Bentuk berupa angka atau daftar, misalnya [2, 3]."],"zeros_like":["zeros_like(x)","Larik berbentuk sama, matriks identitas, dan diagonal."],"ones_like":["ones_like(x)","Larik berbentuk sama, matriks identitas, dan diagonal."],"eye":["eye(n, m)","Larik berbentuk sama, matriks identitas, dan diagonal."],"identity":["identity(n)","Larik berbentuk sama, matriks identitas, dan diagonal."],"arange":["arange(awal, akhir, langkah)","Deret angka berjarak tetap."],"linspace":["linspace(awal, akhir, jumlah)","Deret angka berjarak tetap."],"diag":["diag(x)","Larik berbentuk sama, matriks identitas, dan diagonal."],"shape":["shape(x)","Bentuk dan penataan ulang (reshape boleh memakai -1)."],"ndim":["ndim(x)","Bentuk dan penataan ulang (reshape boleh memakai -1)."],"size":["size(x)","Bentuk dan penataan ulang (reshape boleh memakai -1)."],"reshape":["reshape(x, bentuk)","Bentuk dan penataan ulang (reshape boleh memakai -1)."],"flatten":["flatten(x)","Bentuk dan penataan ulang (reshape boleh memakai -1)."],"transpose":["transpose(x)","Bentuk dan penataan ulang (reshape boleh memakai -1)."],"concatenate":["concatenate([a, b], sumbu)","Menggabung dan membalik."],"vstack":["vstack([...])","Menggabung dan membalik."],"hstack":["hstack([...])","Menggabung dan membalik."],"sum":["sum","Ringkasan; argumen kedua (opsional) adalah sumbu, misalnya numpxy.sum(a, 0)."],"prod":["prod","Ringkasan; argumen kedua (opsional) adalah sumbu, misalnya numpxy.sum(a, 0)."],"mean":["mean","Ringkasan; argumen kedua (opsional) adalah sumbu, misalnya numpxy.sum(a, 0)."],"median":["median","Ringkasan; argumen kedua (opsional) adalah sumbu, misalnya numpxy.sum(a, 0)."],"std":["std(x, sumbu, ddof)","Statistik. Perhatian: argumen kedua average adalah bobot, bukan sumbu."],"var":["var(x, sumbu, ddof)","Statistik. Perhatian: argumen kedua average adalah bobot, bukan sumbu."],"min":["min","Ringkasan; argumen kedua (opsional) adalah sumbu, misalnya numpxy.sum(a, 0)."],"max":["max","Ringkasan; argumen kedua (opsional) adalah sumbu, misalnya numpxy.sum(a, 0)."],"ptp":["ptp","Ringkasan; argumen kedua (opsional) adalah sumbu, misalnya numpxy.sum(a, 0)."],"argmin":["argmin","Ringkasan; argumen kedua (opsional) adalah sumbu, misalnya numpxy.sum(a, 0)."],"argmax":["argmax","Ringkasan; argumen kedua (opsional) adalah sumbu, misalnya numpxy.sum(a, 0)."],"any":["any","Ringkasan; argumen kedua (opsional) adalah sumbu, misalnya numpxy.sum(a, 0)."],"all":["all","Ringkasan; argumen kedua (opsional) adalah sumbu, misalnya numpxy.sum(a, 0)."],"count_nonzero":["count_nonzero","Ringkasan; argumen kedua (opsional) adalah sumbu, misalnya numpxy.sum(a, 0)."],"percentile":["percentile(x, q)","Statistik. Perhatian: argumen kedua average adalah bobot, bukan sumbu."],"average":["average(x, bobot)","Statistik. Perhatian: argumen kedua average adalah bobot, bukan sumbu."],"sort":["sort(x, sumbu)","Pengurutan dan kumulatif."],"argsort":["argsort(x, sumbu)","Pengurutan dan kumulatif."],"cumsum":["cumsum","Pengurutan dan kumulatif."],"cumprod":["cumprod","Pengurutan dan kumulatif."],"diff":["diff","Pengurutan dan kumulatif."],"flip":["flip(x, sumbu)","Menggabung dan membalik."],"unique":["unique(x)","Pengurutan dan kumulatif."],"where":["where(syarat, x, y)","Perbandingan menghasilkan larik logika."],"clip":["clip(x, bawah, atas)","Perbandingan menghasilkan larik logika."],"round":["round(x, desimal)","Fungsi per elemen."],"repeat":["repeat(x, n)","Menggabung dan membalik."],"dot":["dot(a, b)","Perkalian vektor dan matriks (maksimal 2 dimensi)."],"matmul":["matmul(a, b)","Perkalian vektor dan matriks (maksimal 2 dimensi)."],"inner":["inner","Perkalian vektor dan matriks (maksimal 2 dimensi)."],"outer":["outer","Perkalian vektor dan matriks (maksimal 2 dimensi)."],"cross":["cross","Perkalian vektor dan matriks (maksimal 2 dimensi)."],"trace":["trace","Perkalian vektor dan matriks (maksimal 2 dimensi)."],"add":["add","Operasi dua larik atau larik dan angka (penyiaran)."],"subtract":["subtract","Operasi dua larik atau larik dan angka (penyiaran)."],"multiply":["multiply","Operasi dua larik atau larik dan angka (penyiaran)."],"divide":["divide","Operasi dua larik atau larik dan angka (penyiaran)."],"power":["power","Operasi dua larik atau larik dan angka (penyiaran)."],"mod":["mod","Operasi dua larik atau larik dan angka (penyiaran)."],"maximum":["maximum","Operasi dua larik atau larik dan angka (penyiaran)."],"minimum":["minimum","Operasi dua larik atau larik dan angka (penyiaran)."],"greater":["greater","Perbandingan menghasilkan larik logika."],"less":["less","Perbandingan menghasilkan larik logika."],"equal":["equal","Perbandingan menghasilkan larik logika."],"not_equal":["not_equal","Perbandingan menghasilkan larik logika."],"greater_equal":["greater_equal","Perbandingan menghasilkan larik logika."],"less_equal":["less_equal","Perbandingan menghasilkan larik logika."],"logical_and":["logical_and","Perbandingan menghasilkan larik logika."],"logical_or":["logical_or","Perbandingan menghasilkan larik logika."],"abs":["abs","Fungsi per elemen."],"sqrt":["sqrt","Fungsi per elemen."],"square":["square","Fungsi per elemen."],"exp":["exp","Fungsi per elemen."],"log":["log","Fungsi per elemen."],"log10":["log10","Fungsi per elemen."],"log2":["log2","Fungsi per elemen."],"sin":["sin","Fungsi per elemen."],"cos":["cos","Fungsi per elemen."],"tan":["tan","Fungsi per elemen."],"arcsin":["arcsin","Fungsi per elemen."],"arccos":["arccos","Fungsi per elemen."],"arctan":["arctan","Fungsi per elemen."],"sinh":["sinh","Fungsi per elemen."],"cosh":["cosh","Fungsi per elemen."],"tanh":["tanh","Fungsi per elemen."],"floor":["floor","Fungsi per elemen."],"ceil":["ceil","Fungsi per elemen."],"sign":["sign","Fungsi per elemen."],"negative":["negative","Fungsi per elemen."],"radians":["radians","Fungsi per elemen."],"degrees":["degrees","Fungsi per elemen."],"isnan":["isnan","Fungsi per elemen."],"logical_not":["logical_not","Perbandingan menghasilkan larik logika."],"allclose":["allclose(a, b)","Pencocokan kurva, interpolasi, dan statistik dua variabel."],"polyfit":["polyfit(x, y, derajat)","Pencocokan kurva, interpolasi, dan statistik dua variabel."],"polyval":["polyval(p, x)","Pencocokan kurva, interpolasi, dan statistik dua variabel."],"interp":["interp(x, xp, fp)","Pencocokan kurva, interpolasi, dan statistik dua variabel."],"trapz":["trapz(y, x)","Pencocokan kurva, interpolasi, dan statistik dua variabel."],"cov":["cov(x, y)","Pencocokan kurva, interpolasi, dan statistik dua variabel."],"corrcoef":["corrcoef(x, y)","Pencocokan kurva, interpolasi, dan statistik dua variabel."],"histogram":["histogram(x, kotak)","Pencocokan kurva, interpolasi, dan statistik dua variabel."]},"itertxools":{"permutations":["permutations(x, r)","Kombinatorik. product(a, n) mengulang daftar a sebanyak n kali."],"combinations":["combinations(x, r)","Kombinatorik. product(a, n) mengulang daftar a sebanyak n kali."],"combinations_with_replacement":["combinations_with_replacement(x, r)","Kombinatorik. product(a, n) mengulang daftar a sebanyak n kali."],"product":["product(a, b, ...)","Kombinatorik. product(a, n) mengulang daftar a sebanyak n kali."],"accumulate":["accumulate(x, f, awal)","Fungsi yang menerima fungsi. groupby menghasilkan [[kunci, [isi]], ...] untuk deretan berurutan."],"chain":["chain(a, b, ...)","Menggabung, memotong, dan menyusun ulang."],"flatten":["flatten(daftarBersarang)","Menggabung, memotong, dan menyusun ulang."],"zip_longest":["zip_longest(a, b, ..., isi)","Menggabung, memotong, dan menyusun ulang."],"islice":["islice(x, awal, akhir, langkah)","Menggabung, memotong, dan menyusun ulang."],"groupby":["groupby(x, f)","Fungsi yang menerima fungsi. groupby menghasilkan [[kunci, [isi]], ...] untuk deretan berurutan."],"pairwise":["pairwise(x)","Menggabung, memotong, dan menyusun ulang."],"batched":["batched(x, n)","Menggabung, memotong, dan menyusun ulang."],"takewhile":["takewhile(f, x)","Fungsi yang menerima fungsi. groupby menghasilkan [[kunci, [isi]], ...] untuk deretan berurutan."],"dropwhile":["dropwhile(f, x)","Fungsi yang menerima fungsi. groupby menghasilkan [[kunci, [isi]], ...] untuk deretan berurutan."],"filterfalse":["filterfalse(f, x)","Fungsi yang menerima fungsi. groupby menghasilkan [[kunci, [isi]], ...] untuk deretan berurutan."],"compress":["compress(x, penanda)","Fungsi yang menerima fungsi. groupby menghasilkan [[kunci, [isi]], ...] untuk deretan berurutan."],"starmap":["starmap(f, x)","Fungsi yang menerima fungsi. groupby menghasilkan [[kunci, [isi]], ...] untuk deretan berurutan."],"cycle":["cycle(x, n)","Pengulangan dengan jumlah terbatas (berbeda dari itertools asli yang tak terhingga)."],"repeat":["repeat(nilai, n)","Pengulangan dengan jumlah terbatas (berbeda dari itertools asli yang tak terhingga)."],"count":["count(n, mulai, langkah)","Pengulangan dengan jumlah terbatas (berbeda dari itertools asli yang tak terhingga)."]},"pandxas":{"DataFrame":["DataFrame(data)","Membuat tabel dari kamus berisi kolom, daftar kamus, atau daftar baris; dan mengubahnya kembali menjadi teks atau kamus kolom."],"columns":["columns(t)","Melihat isi tabel."],"shape":["shape(t)","Melihat isi tabel."],"head":["head(t, n)","Melihat isi tabel."],"tail":["tail(t, n)","Melihat isi tabel."],"column":["column(t, nama)","Melihat isi tabel."],"select":["select(t, [nama...])","Memilih, membuang, mengganti nama, dan menambah kolom."],"drop":["drop(t, nama)","Memilih, membuang, mengganti nama, dan menambah kolom."],"rename":["rename(t, kamus)","Memilih, membuang, mengganti nama, dan menambah kolom."],"assign":["assign(t, nama, daftar atau nilai)","Memilih, membuang, mengganti nama, dan menambah kolom."],"query":["query(t, kolom, operator, nilai)","Menyaring baris. Operator: ==, !=, >, >=, <, <=, in, mengandung."],"sort_values":["sort_values(t, kolom, naik)","Mengurutkan (naik = benar atau salah; kolom boleh berupa daftar). Nilai kosong selalu di akhir."],"groupby":["groupby(t, kunci, kolom, agregat)","Mengelompokkan. Agregat: sum, mean, median, std, var, count, nunique, min, max, first, last. Kolom kosong menghitung jumlah baris."],"describe":["describe(t)","Ringkasan statistik kolom angka, frekuensi nilai, dan korelasi Pearson."],"value_counts":["value_counts(t, kolom)","Ringkasan statistik kolom angka, frekuensi nilai, dan korelasi Pearson."],"unique":["unique(t, nama)","Melihat isi tabel."],"merge":["merge(t1, t2, kunci, how)","Menggabung tabel (how: \"inner\" atau \"left\") dan menangani nilai kosong."],"concat":["concat([t1, t2])","Membuat tabel dari kamus berisi kolom, daftar kamus, atau daftar baris; dan mengubahnya kembali menjadi teks atau kamus kolom."],"dropna":["dropna(t)","Menggabung tabel (how: \"inner\" atau \"left\") dan menangani nilai kosong."],"fillna":["fillna(t, nilai)","Menggabung tabel (how: \"inner\" atau \"left\") dan menangani nilai kosong."],"to_columns":["to_columns(t)","Membuat tabel dari kamus berisi kolom, daftar kamus, atau daftar baris; dan mengubahnya kembali menjadi teks atau kamus kolom."],"sum":["sum","Satu angka ringkasan untuk satu kolom."],"mean":["mean","Satu angka ringkasan untuk satu kolom."],"median":["median","Satu angka ringkasan untuk satu kolom."],"std":["std","Satu angka ringkasan untuk satu kolom."],"var":["var","Satu angka ringkasan untuk satu kolom."],"count":["count","Satu angka ringkasan untuk satu kolom."],"min":["min","Satu angka ringkasan untuk satu kolom."],"max":["max","Satu angka ringkasan untuk satu kolom."],"nunique":["nunique","Satu angka ringkasan untuk satu kolom."],"corr":["corr(t, kolom1, kolom2)","Ringkasan statistik kolom angka, frekuensi nilai, dan korelasi Pearson."],"read_csv":["read_csv(teks)","Membuat tabel dari kamus berisi kolom, daftar kamus, atau daftar baris; dan mengubahnya kembali menjadi teks atau kamus kolom."],"to_csv":["to_csv(t)","Membuat tabel dari kamus berisi kolom, daftar kamus, atau daftar baris; dan mengubahnya kembali menjadi teks atau kamus kolom."],"to_string":["to_string(t)","Membuat tabel dari kamus berisi kolom, daftar kamus, atau daftar baris; dan mengubahnya kembali menjadi teks atau kamus kolom."]},"scipxy":{"integrate":["integrate","Integral. quad menghasilkan [nilai, perkiraan galat] untuk batas berhingga."],"optimize":["optimize","Akar dan nilai minimum. minimize memakai Nelder-Mead dan menghasilkan kamus berisi x dan fun."],"stats":["stats","Distribusi kontinu (normal, t, chi-kuadrat). Contoh: stats.norm_cdf(1.96)."],"special":["special","Fungsi khusus."]},"decxmal":{"tambah":["tambah(a, b)","Operasi dasar. Hasil mempertahankan jumlah desimal seperti Python: tambah(\"1.10\", \"2.2\") menghasilkan \"3.30\"."],"kurang":["kurang(a, b)","Operasi dasar. Hasil mempertahankan jumlah desimal seperti Python: tambah(\"1.10\", \"2.2\") menghasilkan \"3.30\"."],"kali":["kali(a, b)","Operasi dasar. Hasil mempertahankan jumlah desimal seperti Python: tambah(\"1.10\", \"2.2\") menghasilkan \"3.30\"."],"bagi":["bagi(a, b, presisi)","Operasi dasar. Hasil mempertahankan jumlah desimal seperti Python: tambah(\"1.10\", \"2.2\") menghasilkan \"3.30\"."],"bagi_bulat":["bagi_bulat(a, b)","Pembagian bulat, sisa, pangkat bulat, dan akar kuadrat."],"sisa":["sisa(a, b)","Pembagian bulat, sisa, pangkat bulat, dan akar kuadrat."],"pangkat":["pangkat(a, n)","Pembagian bulat, sisa, pangkat bulat, dan akar kuadrat."],"akar":["akar(a, presisi)","Pembagian bulat, sisa, pangkat bulat, dan akar kuadrat."],"mutlak":["mutlak(x)","Tanda, pembuangan nol di belakang, dan konversi ke angka biasa."],"negatif":["negatif(x)","Tanda, pembuangan nol di belakang, dan konversi ke angka biasa."],"bulatkan":["bulatkan(x, desimal, mode)","Mode: genap (bawaan), atas, potong, lantai, langit. Desimal negatif membulatkan ke puluhan, ratusan, dan seterusnya."],"normalisasi":["normalisasi(x)","Tanda, pembuangan nol di belakang, dan konversi ke angka biasa."],"bandingkan":["bandingkan(a, b)","Perbandingan (-1, 0, 1) dan ringkasan daftar."],"maks":["maks(daftar)","Perbandingan (-1, 0, 1) dan ringkasan daftar."],"min":["min(daftar)","Perbandingan (-1, 0, 1) dan ringkasan daftar."],"jumlah":["jumlah(daftar)","Perbandingan (-1, 0, 1) dan ringkasan daftar."],"rata":["rata(daftar)","Perbandingan (-1, 0, 1) dan ringkasan daftar."],"ke_angka":["ke_angka(x)","Tanda, pembuangan nol di belakang, dan konversi ke angka biasa."]},"difflxib":{"rasio":["rasio(a, b)","Kemiripan 0 sampai 1."],"blok_cocok":["blok_cocok(a, b)","Bagian yang sama dan langkah pengubah a menjadi b: [\"equal\"|\"replace\"|\"delete\"|\"insert\", i1, i2, j1, j2]."],"opcodes":["opcodes(a, b)","Bagian yang sama dan langkah pengubah a menjadi b: [\"equal\"|\"replace\"|\"delete\"|\"insert\", i1, i2, j1, j2]."],"mirip_terdekat":["mirip_terdekat(kata, daftar, n, cutoff)","Kata dalam daftar yang paling mirip, urut dari yang terdekat (bawaan: 3 hasil, cutoff 0.6)."],"selisih_baris":["selisih_baris(daftarA, daftarB)","Selisih dua daftar baris. Awalan \"  \" sama, \"- \" dihapus, \"+ \" ditambah."]},"functxools":{"reduce":["reduce(f, daftar, awal)","Menggabungkan daftar menjadi satu nilai."],"pipe":["pipe(nilai, [f, g, ...])","Menjalankan fungsi berurutan, atau mengulang satu fungsi n kali."],"ulangi":["ulangi(f, nilai, n)","Menjalankan fungsi berurutan, atau mengulang satu fungsi n kali."],"sort_by":["sort_by(daftar, f, naik)","Mengurutkan dan memilih berdasarkan kunci atau fungsi pembanding (negatif, nol, positif). Pengurutan stabil."],"sorted_cmp":["sorted_cmp(daftar, pembanding)","Mengurutkan dan memilih berdasarkan kunci atau fungsi pembanding (negatif, nol, positif). Pengurutan stabil."],"max_by":["max_by(daftar, f)","Mengurutkan dan memilih berdasarkan kunci atau fungsi pembanding (negatif, nol, positif). Pengurutan stabil."],"min_by":["min_by(daftar, f)","Mengurutkan dan memilih berdasarkan kunci atau fungsi pembanding (negatif, nol, positif). Pengurutan stabil."],"group_by":["group_by(daftar, f)","Mengelompokkan, menghitung, memisah, dan mencari. group_by dan count_by menghasilkan kamus."],"count_by":["count_by(daftar, f)","Mengelompokkan, menghitung, memisah, dan mencari. group_by dan count_by menghasilkan kamus."],"sum_by":["sum_by(daftar, f)","Mengelompokkan, menghitung, memisah, dan mencari. group_by dan count_by menghasilkan kamus."],"partition":["partition(daftar, f)","Mengelompokkan, menghitung, memisah, dan mencari. group_by dan count_by menghasilkan kamus."],"unique_by":["unique_by(daftar, f)","Mengelompokkan, menghitung, memisah, dan mencari. group_by dan count_by menghasilkan kamus."],"cari":["cari(f, daftar)","Mengelompokkan, menghitung, memisah, dan mencari. group_by dan count_by menghasilkan kamus."]},"heapxq":{"heapify":["heapify(x)","Operasi tumpukan minimum. heappop menghasilkan [terkecil, tumpukanBaru]."],"heappush":["heappush(h, nilai)","Operasi tumpukan minimum. heappop menghasilkan [terkecil, tumpukanBaru]."],"heappop":["heappop(h)","Operasi tumpukan minimum. heappop menghasilkan [terkecil, tumpukanBaru]."],"heappushpop":["heappushpop(h, nilai)","Operasi tumpukan minimum. heappop menghasilkan [terkecil, tumpukanBaru]."],"heapreplace":["heapreplace(h, nilai)","Operasi tumpukan minimum. heappop menghasilkan [terkecil, tumpukanBaru]."],"nlargest":["nlargest(n, x, f)","n terbesar atau terkecil (f opsional sebagai kunci) dan penggabungan daftar yang sudah terurut."],"nsmallest":["nsmallest(n, x, f)","n terbesar atau terkecil (f opsional sebagai kunci) dan penggabungan daftar yang sudah terurut."],"merge":["merge(a, b, ...)","n terbesar atau terkecil (f opsional sebagai kunci) dan penggabungan daftar yang sudah terurut."],"bisect_left":["bisect_left(x, nilai)","Mencari atau menyisipkan di daftar terurut."],"bisect_right":["bisect_right(x, nilai)","Mencari atau menyisipkan di daftar terurut."],"bisect":["bisect(x, nilai)","Mencari atau menyisipkan di daftar terurut."],"insort":["insort(x, nilai)","Mencari atau menyisipkan di daftar terurut."],"insort_left":["insort_left(x, nilai)","Mencari atau menyisipkan di daftar terurut."]},"textxwrap":{"wrap":["wrap(teks, lebar, awal, lanjut)","Memecah teks menjadi baris (wrap menghasilkan daftar, fill menghasilkan teks). Lebar bawaan 70; awal dan lanjut adalah indentasi baris pertama dan berikutnya."],"fill":["fill(teks, lebar, awal, lanjut)","Memecah teks menjadi baris (wrap menghasilkan daftar, fill menghasilkan teks). Lebar bawaan 70; awal dan lanjut adalah indentasi baris pertama dan berikutnya."],"shorten":["shorten(teks, lebar, penanda)","Memotong teks menjadi satu baris dengan penanda bawaan \" [...]\"."],"dedent":["dedent(teks)","Membuang indentasi bersama, atau menambahkan awalan ke tiap baris yang tidak kosong."],"indent":["indent(teks, awalan)","Membuang indentasi bersama, atau menambahkan awalan ke tiap baris yang tidak kosong."]},"sklxearn":{"train_test_split":["train_test_split(X, y, ukuranUji, seed)","Membagi data latih dan uji ([Xlatih, Xuji, ylatih, yuji]) dan mengubah label menjadi angka. Urutan acaknya berbeda dari scikit-learn."],"standard_scale":["standard_scale(X)","Penskalaan per kolom."],"minmax_scale":["minmax_scale(X)","Penskalaan per kolom."],"label_encode":["label_encode(y)","Membagi data latih dan uji ([Xlatih, Xuji, ylatih, yuji]) dan mengubah label menjadi angka. Urutan acaknya berbeda dari scikit-learn."],"accuracy_score":["accuracy_score","Metrik klasifikasi. Precision, recall, dan f1 menerima kelas positif sebagai argumen ketiga (bawaan 1)."],"precision_score":["precision_score","Metrik klasifikasi. Precision, recall, dan f1 menerima kelas positif sebagai argumen ketiga (bawaan 1)."],"recall_score":["recall_score","Metrik klasifikasi. Precision, recall, dan f1 menerima kelas positif sebagai argumen ketiga (bawaan 1)."],"f1_score":["f1_score","Metrik klasifikasi. Precision, recall, dan f1 menerima kelas positif sebagai argumen ketiga (bawaan 1)."],"confusion_matrix":["confusion_matrix","Metrik klasifikasi. Precision, recall, dan f1 menerima kelas positif sebagai argumen ketiga (bawaan 1)."],"mean_squared_error":["mean_squared_error","Metrik regresi."],"root_mean_squared_error":["root_mean_squared_error","Metrik regresi."],"mean_absolute_error":["mean_absolute_error","Metrik regresi."],"r2_score":["r2_score","Metrik regresi."],"linear_fit":["linear_fit(X, y)","Regresi linear dan ridge. Model berisi coef dan intercept."],"ridge_fit":["ridge_fit(X, y, alpha)","Regresi linear dan ridge. Model berisi coef dan intercept."],"linear_predict":["linear_predict(model, X)","Regresi linear dan ridge. Model berisi coef dan intercept."],"knn_predict":["knn_predict(Xlatih, ylatih, Xuji, k)","K tetangga terdekat untuk klasifikasi dan regresi."],"knn_regress":["knn_regress(Xlatih, ylatih, Xuji, k)","K tetangga terdekat untuk klasifikasi dan regresi."],"kmeans":["kmeans(X, k, seed)","Pengelompokan K-Means (k-means++, 10 kali percobaan). Menghasilkan kamus labels, centers, dan inertia."],"gnb_fit":["gnb_fit(X, y)","Naive Bayes Gaussian."],"gnb_predict":["gnb_predict(model, X)","Naive Bayes Gaussian."],"pca":["pca(X, n)","Analisis komponen utama: components, explained_variance, explained_variance_ratio, dan transformed. Tanda komponen bisa berbeda dari scikit-learn."]},"sympxy":{"expand":["expand(e)","Menjabarkan dan menyederhanakan ekspresi. simplify tidak mencoret pecahan, jadi hasilnya sama dengan expand."],"simplify":["simplify(e)","Menjabarkan dan menyederhanakan ekspresi. simplify tidak mencoret pecahan, jadi hasilnya sama dengan expand."],"diff":["diff(e, variabel, n)","Turunan ke-n (aturan rantai, hasil kali, dan pangkat)."],"integrate":["integrate(e, variabel)","Integral tak tentu dan tentu. Mendukung suku pangkat, 1/(ax+b), sin/cos/exp dari fungsi linear, polinom dikali sin/cos/exp, dan x^n·log(x). Selain itu muncul pesan galat."],"subs":["subs(e, variabel, nilai)","Substitusi, nilai numerik, derajat, koefisien, dan daftar variabel."],"evalf":["evalf(e, kamus)","Substitusi, nilai numerik, derajat, koefisien, dan daftar variabel."],"solve":["solve(persamaan, variabel)","Akar real polinom satu variabel. Akar rasional ditulis eksak, akar kuadrat dengan sqrt, sisanya numerik. Persamaan boleh memakai =."],"solve_linear":["solve_linear([persamaan...], [variabel...])","Sistem persamaan linear secara eksak (pecahan). Hasil berupa kamus."],"factor":["factor(e)","Faktorisasi polinom satu variabel dengan faktor linear rasional."],"degree":["degree(e, variabel)","Substitusi, nilai numerik, derajat, koefisien, dan daftar variabel."],"coeff":["coeff(e, variabel, n)","Substitusi, nilai numerik, derajat, koefisien, dan daftar variabel."],"symbols":["symbols(e)","Substitusi, nilai numerik, derajat, koefisien, dan daftar variabel."]},"collxections":{"Counter":["Counter(x)","Menghitung kemunculan; x boleh daftar, teks, atau Counter."],"most_common":["most_common(x, n)","Menghitung kemunculan; x boleh daftar, teks, atau Counter."],"counter_add":["counter_add(a, b)","Operasi antar-Counter (hanya jumlah positif yang disimpan)."],"counter_sub":["counter_sub(a, b)","Operasi antar-Counter (hanya jumlah positif yang disimpan)."],"counter_and":["counter_and(a, b)","Operasi antar-Counter (hanya jumlah positif yang disimpan)."],"counter_or":["counter_or(a, b)","Operasi antar-Counter (hanya jumlah positif yang disimpan)."],"elements":["elements(c)","Menghitung kemunculan; x boleh daftar, teks, atau Counter."],"total":["total(c)","Menghitung kemunculan; x boleh daftar, teks, atau Counter."],"rotate":["rotate(x, n)","Operasi deque pada daftar. popleft menghasilkan [nilai, sisa]."],"appendleft":["appendleft(x, nilai, maksimal)","Operasi deque pada daftar. popleft menghasilkan [nilai, sisa]."],"popleft":["popleft(x)","Operasi deque pada daftar. popleft menghasilkan [nilai, sisa]."],"group_pairs":["group_pairs(pasangan)","Mengelompokkan pasangan ke daftar (defaultdict), menggabung kamus dengan prioritas kiri, dan membuat rekaman bernama."],"chainmap":["chainmap(a, b, ...)","Mengelompokkan pasangan ke daftar (defaultdict), menggabung kamus dengan prioritas kiri, dan membuat rekaman bernama."],"namedtuple":["namedtuple(nama, nilai)","Mengelompokkan pasangan ke daftar (defaultdict), menggabung kamus dengan prioritas kiri, dan membuat rekaman bernama."]},"secrxets":{"token_hex":["token_hex(n)","Token acak dari n byte (bawaan 32)."],"token_urlsafe":["token_urlsafe(n)","Token acak dari n byte (bawaan 32)."],"token_bytes":["token_bytes(n)","Token acak dari n byte (bawaan 32)."],"randbelow":["randbelow(n)","Bilangan bulat acak dan pemilihan acak yang tidak bias."],"randbits":["randbits(k)","Bilangan bulat acak dan pemilihan acak yang tidak bias."],"choice":["choice(x)","Bilangan bulat acak dan pemilihan acak yang tidak bias."],"compare_digest":["compare_digest(a, b)","Pembuat kata sandi dan perbandingan teks dengan waktu konstan."],"password":["password(panjang, karakter)","Pembuat kata sandi dan perbandingan teks dengan waktu konstan."]},"timxeit":{"ukur":["ukur(f, argumen)","Mengukur satu panggilan ([hasil, detik]), membandingkan beberapa fungsi (terurut dari tercepat), dan waktu sekarang."],"timeit":["timeit(f, n)","Total waktu n kali panggil, rata-ratanya, atau beberapa pengulangan (bawaan n = 1000)."],"rata":["rata(f, n)","Total waktu n kali panggil, rata-ratanya, atau beberapa pengulangan (bawaan n = 1000)."],"repeat":["repeat(f, ulang, n)","Total waktu n kali panggil, rata-ratanya, atau beberapa pengulangan (bawaan n = 1000)."],"bandingkan":["bandingkan(kamus, n)","Mengukur satu panggilan ([hasil, detik]), membandingkan beberapa fungsi (terurut dari tercepat), dan waktu sekarang."],"sekarang":["sekarang()","Mengukur satu panggilan ([hasil, detik]), membandingkan beberapa fungsi (terurut dari tercepat), dan waktu sekarang."]},"kata":{"jumlah_kata":["jumlah_kata(t)","Jumlah kata."],"palindrom":["palindrom(t)","Benar jika teks sama dibaca dari depan dan belakang (spasi dan tanda baca diabaikan)."],"anagram":["anagram(a, b)","Benar jika dua teks memuat huruf yang sama."],"slug":["slug(t)","Teks ramah URL: huruf kecil, tanpa aksen, dipisah tanda hubung."],"balik_kata":["balik_kata(t)","Membalik urutan kata."],"jumlah_vokal":["jumlah_vokal(t)","Jumlah huruf a, i, u, e, o."],"judul":["judul(t)","Huruf besar di awal tiap kata, sisanya kecil."],"hitung_sub":["hitung_sub(t, s)","Berapa kali potongan s muncul di t (tanpa tumpang tindih)."],"rata_tengah":["rata_tengah(t, lebar, isi)","Menengahkan teks pada lebar tertentu. isi opsional (satu karakter, bawaan spasi)."],"hitung_huruf":["hitung_huruf(t)","Kamus jumlah kemunculan tiap huruf."],"sensor":["sensor(t, tampil, ganti)","Menyamarkan teks, menyisakan beberapa huruf awal."],"singkat":["singkat(t, panjang, akhiran)","Memotong teks dan menambahkan \"...\"."],"kata_terpanjang":["kata_terpanjang(t)","Kata terpanjang."]},"susunan":{"irisan":["irisan(a, b)","Item yang ada di kedua daftar."],"gabungan":["gabungan(a, b)","Gabungan tanpa duplikat."],"selisih":["selisih(a, b)","Item di a yang tidak ada di b."],"transpos":["transpos(m)","Menukar baris dan kolom."],"permutasi":["permutasi(d)","Semua urutan (maksimal 8 item)."],"kombinasi":["kombinasi(d, k)","Semua pilihan k item tanpa memperhatikan urutan."],"acak_urut":["acak_urut(d)","Salinan daftar dengan urutan diacak."],"ratakan_dalam":["ratakan_dalam(d)","Meratakan daftar bersarang di semua tingkat."],"jumlah_kumulatif":["jumlah_kumulatif(d)","Jumlah berjalan."],"berpasangan":["berpasangan(d)","Pasangan item berurutan."],"selisih_berurutan":["selisih_berurutan(d)","Selisih antar item berurutan."]},"bilangan":{"prima":["prima(n)","Benar jika n bilangan prima."],"prima_hingga":["prima_hingga(n)","Semua bilangan prima sampai n (maksimal 1.000.000)."],"faktor_prima":["faktor_prima(n)","Faktorisasi prima."],"faktor":["faktor(n)","Semua pembagi n."],"fibonacci":["fibonacci(n)","Bilangan Fibonacci ke-n."],"fpb":["fpb(a, b)","Faktor persekutuan terbesar dan kelipatan persekutuan terkecil."],"kpk":["kpk(a, b)","Faktor persekutuan terbesar dan kelipatan persekutuan terkecil."],"kombinasi":["kombinasi(n, k)","Banyak cara memilih k dari n."],"ke_biner":["ke_biner(n)","Konversi biner."],"dari_biner":["dari_biner(t)","Konversi biner."],"ke_heksa":["ke_heksa(n)","Konversi heksadesimal."],"dari_heksa":["dari_heksa(t)","Konversi heksadesimal."],"genap":["genap(n)","Benar jika bilangan bulat genap atau ganjil."],"ganjil":["ganjil(n)","Benar jika bilangan bulat genap atau ganjil."],"batasi":["batasi(x, bawah, atas)","Menjaga nilai tetap di antara dua batas."],"persen":["persen(bagian, total, desimal)","Persentase, dibulatkan (bawaan 1 desimal, maksimal 10)."],"bulatkan_ke":["bulatkan_ke(x, k)","Membulatkan ke kelipatan terdekat k."],"ke_romawi":["ke_romawi(n)","Angka romawi (1 sampai 3999)."],"dari_romawi":["dari_romawi(t)","Angka romawi (1 sampai 3999)."],"terbilang":["terbilang(n)","Ejaan bilangan dalam bahasa Indonesia."],"digit":["digit(n)","Digit sebagai daftar dan jumlahnya."],"jumlah_digit":["jumlah_digit(n)","Digit sebagai daftar dan jumlahnya."],"sempurna":["sempurna(n)","Pengecekan bilangan sempurna dan Armstrong."],"armstrong":["armstrong(n)","Pengecekan bilangan sempurna dan Armstrong."]},"uang":{"rupiah":["rupiah(n, desimal)","Format Rp 1.234.567."],"format_angka":["format_angka(n, desimal)","Pemisah ribuan titik, desimal koma."],"bunga_majemuk":["bunga_majemuk(pokok, persen, tahun)","Nilai akhir dengan bunga majemuk."],"cicilan":["cicilan(pokok, persen_tahunan, bulan)","Cicilan bulanan (anuitas)."],"persen":["persen(bagian, total)","Bagian dalam persen."],"diskon":["diskon(harga, persen)","Harga setelah diskon."],"ppn":["ppn(harga, persen = 11)","Harga ditambah PPN."],"kembalian":["kembalian(harga, bayar)","Selisih bayar dan harga."]},"warna":{"hex_ke_rgb":["hex_ke_rgb(h)","Konversi warna."],"rgb_ke_hex":["rgb_ke_hex(r, g, b)","Konversi warna."],"terang":["terang(h, persen)","Mencerahkan atau menggelapkan."],"gelap":["gelap(h, persen)","Mencerahkan atau menggelapkan."],"campur":["campur(h1, h2, persen)","Campuran dua warna."],"kecerahan":["kecerahan(h)","Tingkat terang 0 sampai 255."],"acak":["acak()","Warna acak."],"kontras":["kontras(h)","#000000 atau #ffffff, mana yang terbaca di atas warna itu."]},"satuan":{"suhu":["suhu(nilai, dari, ke)","c, f, k, r."],"panjang":["panjang(nilai, dari, ke)","m, km, cm, mm, mil, kaki, inci, yard."],"berat":["berat(nilai, dari, ke)","kg, g, mg, ton, pon, ons."],"luas":["luas(nilai, dari, ke)","m2, km2, cm2, hektar, are."],"volume":["volume(nilai, dari, ke)","l, ml, m3, cc, galon."],"durasi":["durasi(detik)","Contoh: 1 jam 2 menit 5 detik."],"ukuran_berkas":["ukuran_berkas(byte)","Contoh: 1.46 MB."]},"geometri":{"luas_lingkaran":["luas_lingkaran","Dari jari-jari."],"keliling_lingkaran":["keliling_lingkaran","Dari jari-jari."],"luas_persegi_panjang":["luas_persegi_panjang(p, l)","Luas bangun datar."],"luas_segitiga":["luas_segitiga(alas, tinggi)","Luas bangun datar."],"luas_trapesium":["luas_trapesium(a, b, t)","Luas bangun datar."],"volume_bola":["volume_bola","Volume bangun ruang."],"volume_tabung":["volume_tabung","Volume bangun ruang."],"volume_kerucut":["volume_kerucut","Volume bangun ruang."],"volume_balok":["volume_balok","Volume bangun ruang."],"hipotenusa":["hipotenusa(a, b)","Sisi miring segitiga siku-siku."],"jarak":["jarak(x1, y1, x2, y2)","Jarak dan titik tengah."],"titik_tengah":["titik_tengah(x1, y1, x2, y2)","Jarak dan titik tengah."],"derajat":["derajat(rad)","Konversi sudut."],"radian":["radian(der)","Konversi sudut."]},"kalender":{"kabisat":["kabisat(tahun)","Benar jika tahun kabisat."],"hari_dalam_bulan":["hari_dalam_bulan(tahun, bulan)","Jumlah hari."],"nama_hari":["nama_hari(tahun, bulan, tanggal)","Senin sampai Minggu."],"nama_bulan":["nama_bulan(n)","Januari sampai Desember."],"hari_ke_tahun":["hari_ke_tahun(t, b, h)","Urutan hari dalam tahun."],"selisih_hari":["selisih_hari(t1, b1, h1, t2, b2, h2)","Selisih hari antar dua tanggal."],"tambah_hari":["tambah_hari(t, b, h, n)","Daftar [tahun, bulan, tanggal] hasil."],"akhir_pekan":["akhir_pekan(t, b, h)","Benar jika Sabtu atau Minggu."]},"matriks":{"identitas":["identitas(n)","Matriks dasar."],"nol":["nol(baris, kolom)","Matriks dasar."],"tambah":["tambah(a, b)","Operasi matriks."],"kali":["kali(a, b)","Operasi matriks."],"skalar":["skalar(m, c)","Operasi matriks."],"transpos":["transpos(m)","Transpos."],"determinan":["determinan(m)","Determinan matriks persegi (maksimal 8x8)."]},"validasi":{"email":["email(t)","Pengecekan format."],"angka":["angka(t)","Isi teks angka atau huruf saja."],"url":["url(t)","Pengecekan format."],"kosong":["kosong(x)","Kosong, spasi saja, daftar atau kamus kosong."],"telepon_id":["telepon_id(t)","Pengecekan format."],"huruf_saja":["huruf_saja(t)","Isi teks angka atau huruf saja."],"sandi_kuat":["sandi_kuat(t)","Minimal 8 karakter dengan huruf besar, kecil, dan angka."],"antara":["antara(x, bawah, atas)","Benar jika x di antara batas (termasuk ujung)."]},"csv":{"urai":["urai(teks, pemisah)","Teks CSV menjadi daftar baris (mendukung tanda kutip)."],"ke_teks":["ke_teks(baris, pemisah)","Daftar baris menjadi teks CSV."]},"url":{"encode":["encode(t)","Penyandian persen."],"decode":["decode(t)","Penyandian persen."],"urai_query":["urai_query(t)","Parameter query menjadi kamus."],"buat_query":["buat_query(kamus)","Kamus menjadi query string."]},"hash":{"djb2":["djb2(t)","Hash angka untuk teks."],"fnv1a":["fnv1a(t)","Hash angka untuk teks."],"crc32":["crc32(t)","Hash angka untuk teks."],"heksa":["heksa(t)","Byte UTF-8 dalam heksadesimal."]},"uuid":{"baru":["baru()","UUID versi 4."],"pendek":["pendek(n)","Pengenal acak huruf kecil dan angka."]},"pengaturan":{"simpan":["simpan(nama, nilai)","Menyimpan nilai (angka, teks, daftar, kamus) di browser, tetap ada setelah ditutup."],"ambil":["ambil(nama, bawaan)","Membaca nilai, atau nilai bawaan jika belum ada."],"ada":["ada(nama)","Memeriksa dan menghapus satu pengaturan."],"hapus":["hapus(nama)","Memeriksa dan menghapus satu pengaturan."],"kunci":["kunci()","Daftar nama, atau kamus semua pengaturan."],"semua":["semua()","Daftar nama, atau kamus semua pengaturan."],"kosongkan":["kosongkan()","Menghapus semua pengaturan program; mengembalikan jumlah yang dihapus."]},"situs":{"aman":["aman(teks)","Mengubah karakter khusus HTML menjadi aman ditampilkan."],"mentah":["mentah(html)","Menandai teks sebagai HTML apa adanya (tidak di-escape)."],"judul":["judul(teks, tingkat)","Judul h1 sampai h6 (bawaan 1)."],"paragraf":["paragraf(isi)","Paragraf. Isi boleh teks atau daftar potongan inline."],"tebal":["tebal(teks)","Teks tebal."],"miring":["miring(teks)","Teks miring."],"tautan":["tautan(teks, url)","Tautan. Alamat berbahaya seperti javascript: diganti #."],"gambar":["gambar(url, alt)","Gambar dari alamat url."],"daftar":["daftar(item, berurut)","Daftar poin. Isi benar untuk daftar bernomor."],"tabel":["tabel(kepala, baris)","Tabel dari daftar judul kolom dan daftar baris."],"tombol":["tombol(teks, url)","Tautan bergaya tombol."],"kartu":["kartu(judul, isi)","Kotak kartu dengan judul dan isi."],"bagian":["bagian(judul, isi)","Bagian dengan judul h2 dan id otomatis dari judulnya."],"kolom":["kolom(daftar)","Susunan kolom responsif dari daftar isi."],"garis":["garis()","Garis pemisah."],"kode":["kode(teks)","Blok kode."],"navigasi":["navigasi(merek, tautan)","Bilah navigasi. Tautan berupa kamus {teks: tujuan}."],"kaki":["kaki(teks)","Kaki halaman."],"gaya":["gaya(aturan)","CSS dari kamus {pemilih: {properti: nilai}}; garis bawah jadi tanda hubung."],"halaman":["halaman(judul, isi, tema, opsi)","Halaman HTML lengkap. Tema: terang, gelap, biru, hijau, kopi, ungu, oranye. Opsi: deskripsi, bahasa, gaya, tampilan, warna, ikon, berkas_gaya, tanpa_gaya_dasar, runtime."],"hero":["hero(judul, subjudul, teks_tombol, url)","Bagian pembuka besar dengan judul, subjudul, dan tombol (opsional)."],"galeri":["galeri(daftar_url, alt)","Kisi gambar dari daftar alamat."],"kutipan":["kutipan(teks, sumber)","Kutipan dengan sumber (opsional)."],"lipat":["lipat(judul, isi)","Bagian yang bisa dibuka dan ditutup, cocok untuk tanya jawab."],"sematkan":["sematkan(url, judul)","Menyematkan halaman lain, misalnya video, dari alamat https."],"tampilan":["tampilan(aturan)","Gaya khas PleXity dari kamus {bagian: {sifat: nilai}}, tanpa CSS mentah. Mengembalikan CSS yang bisa dipakai di opsi gaya."],"kotak":["kotak(isi, atribut)","Kotak umum (div) untuk mengelompokkan isi. (<div>)"],"sebaris":["sebaris(isi, atribut)","Pembungkus teks sebaris (span). (<span>)"],"artikel":["artikel(isi, atribut)","Artikel yang bisa berdiri sendiri. (<article>)"],"samping":["samping(isi, atribut)","Isi sampingan atau pelengkap. (<aside>)"],"kepala":["kepala(isi, atribut)","Kepala halaman atau bagian. (<header>)"],"utama":["utama(isi, atribut)","Isi utama halaman. (<main>)"],"alamat":["alamat(isi, atribut)","Informasi kontak atau alamat. (<address>)"],"kelompok_judul":["kelompok_judul(isi, atribut)","Kelompok judul dan subjudulnya. (<hgroup>)"],"pencarian":["pencarian(isi, atribut)","Wadah fitur pencarian. (<search>)"],"seksi":["seksi(isi, atribut)","Bagian umum tanpa judul otomatis (section). (<section>)"],"praformat":["praformat(isi, atribut)","Teks dengan spasi dan baris apa adanya (pre). (<pre>)"],"kode_sebaris":["kode_sebaris(isi, atribut)","Potongan kode sebaris. (<code>)"],"baris_baru":["baris_baru(atribut)","Pindah baris. (<br>)"],"patah_kata":["patah_kata(atribut)","Titik yang boleh dipatahkan pada kata panjang. (<wbr>)"],"singkatan":["singkatan(isi, atribut)","Singkatan; judul berisi kepanjangannya. (<abbr>)"],"tebal_visual":["tebal_visual(isi, atribut)","Teks tebal tanpa penekanan makna (b). (<b>)"],"miring_visual":["miring_visual(isi, atribut)","Teks miring tanpa penekanan makna (i). (<i>)"],"bergaris_bawah":["bergaris_bawah(isi, atribut)","Teks bergaris bawah. (<u>)"],"dicoret":["dicoret(isi, atribut)","Teks dicoret (tidak lagi berlaku). (<s>)"],"dihapus":["dihapus(isi, atribut)","Teks yang dihapus. (<del>)"],"disisipkan":["disisipkan(isi, atribut)","Teks yang disisipkan. (<ins>)"],"sorot":["sorot(isi, atribut)","Teks yang disorot. (<mark>)"],"kecil":["kecil(isi, atribut)","Teks kecil, misalnya catatan kaki. (<small>)"],"subskrip":["subskrip(isi, atribut)","Teks subskrip (H2O). (<sub>)"],"superskrip":["superskrip(isi, atribut)","Teks superskrip (m2). (<sup>)"],"kutip_sebaris":["kutip_sebaris(isi, atribut)","Kutipan pendek sebaris. (<q>)"],"judul_karya":["judul_karya(isi, atribut)","Judul sebuah karya. (<cite>)"],"definisi":["definisi(isi, atribut)","Istilah yang sedang didefinisikan. (<dfn>)"],"papan_ketik":["papan_ketik(isi, atribut)","Masukan papan ketik, misalnya Ctrl. (<kbd>)"],"contoh_keluaran":["contoh_keluaran(isi, atribut)","Contoh keluaran program. (<samp>)"],"variabel":["variabel(isi, atribut)","Nama variabel. (<var>)"],"waktu":["waktu(isi, atribut)","Tanggal atau waktu; atribut datetime opsional. (<time>)"],"data_nilai":["data_nilai(isi, atribut)","Isi yang punya nilai untuk mesin. (<data>)"],"arah_terpisah":["arah_terpisah(isi, atribut)","Teks yang arah tulisnya terpisah. (<bdi>)"],"arah_teks":["arah_teks(isi, atribut)","Memaksa arah tulis teks. (<bdo>)"],"ruby":["ruby(isi, atribut)","Anotasi ruby (aksara Asia timur). (<ruby>)"],"ruby_baca":["ruby_baca(isi, atribut)","Bacaan di dalam ruby. (<rt>)"],"ruby_kurung":["ruby_kurung(isi, atribut)","Kurung cadangan di dalam ruby. (<rp>)"],"daftar_poin":["daftar_poin(isi, atribut)","Daftar poin kosong; isi dengan item. (<ul>)"],"daftar_nomor":["daftar_nomor(isi, atribut)","Daftar bernomor; isi dengan item. (<ol>)"],"item":["item(isi, atribut)","Satu butir daftar. (<li>)"],"daftar_istilah":["daftar_istilah(isi, atribut)","Daftar istilah dan penjelasan. (<dl>)"],"istilah":["istilah(isi, atribut)","Istilah di daftar istilah. (<dt>)"],"penjelasan":["penjelasan(isi, atribut)","Penjelasan istilah. (<dd>)"],"menu_alat":["menu_alat(isi, atribut)","Daftar perintah (menu). (<menu>)"],"figur":["figur(isi, atribut)","Gambar atau bagan beserta keterangannya. (<figure>)"],"keterangan":["keterangan(isi, atribut)","Keterangan sebuah figur. (<figcaption>)"],"gambar_responsif":["gambar_responsif(isi, atribut)","Gambar dengan beberapa sumber. (<picture>)"],"benam":["benam(atribut)","Konten luar yang dibenamkan. (<embed>)"],"objek":["objek(isi, atribut)","Objek luar. (<object>)"],"peta_gambar":["peta_gambar(isi, atribut)","Peta area yang bisa diklik pada gambar. (<map>)"],"area_peta":["area_peta(atribut)","Satu area di peta gambar. (<area>)"],"kanvas":["kanvas(isi, atribut)","Kanvas gambar untuk skrip. (<canvas>)"],"judul_tabel":["judul_tabel(isi, atribut)","Judul tabel. (<caption>)"],"bagian_kepala":["bagian_kepala(isi, atribut)","Kelompok baris kepala tabel. (<thead>)"],"bagian_isi":["bagian_isi(isi, atribut)","Kelompok baris isi tabel. (<tbody>)"],"bagian_kaki":["bagian_kaki(isi, atribut)","Kelompok baris kaki tabel. (<tfoot>)"],"baris":["baris(isi, atribut)","Satu baris tabel. (<tr>)"],"sel_judul":["sel_judul(isi, atribut)","Sel judul tabel. (<th>)"],"sel_data":["sel_data(isi, atribut)","Sel data tabel. (<td>)"],"kolom_tabel":["kolom_tabel(atribut)","Pengaturan satu kolom tabel. (<col>)"],"grup_kolom_tabel":["grup_kolom_tabel(isi, atribut)","Kelompok kolom tabel. (<colgroup>)"],"formulir":["formulir(isi, atribut)","Formulir; isi dengan isian dan tombol_aksi. (<form>)"],"isian_panjang":["isian_panjang(isi, atribut)","Kotak isian teks banyak baris. (<textarea>)"],"pilihan":["pilihan(isi, atribut)","Daftar pilihan; isi dengan opsi. (<select>)"],"kelompok_opsi":["kelompok_opsi(isi, atribut)","Kelompok opsi. (<optgroup>)"],"daftar_saran":["daftar_saran(isi, atribut)","Daftar saran untuk isian. (<datalist>)"],"tombol_aksi":["tombol_aksi(isi, atribut)","Tombol sungguhan (button). (<button>)"],"kelompok_isian":["kelompok_isian(isi, atribut)","Kelompok isian formulir. (<fieldset>)"],"judul_kelompok":["judul_kelompok(isi, atribut)","Judul kelompok isian. (<legend>)"],"hasil":["hasil(isi, atribut)","Hasil perhitungan. (<output>)"],"kemajuan":["kemajuan(isi, atribut)","Bilah kemajuan. (<progress>)"],"meter_nilai":["meter_nilai(isi, atribut)","Pengukur nilai dalam rentang. (<meter>)"],"ringkasan":["ringkasan(isi, atribut)","Judul di dalam lipat atau details. (<summary>)"],"dialog":["dialog(isi, atribut)","Kotak dialog. (<dialog>)"],"skrip":["skrip(isi, atribut)","Kode JavaScript; atau atribut sumber untuk berkas. (<script>)"],"tanpa_skrip":["tanpa_skrip(isi, atribut)","Isi cadangan bila skrip mati. (<noscript>)"],"cetakan":["cetakan(isi, atribut)","Cetakan isi yang tidak langsung tampil. (<template>)"],"slot_cetakan":["slot_cetakan(isi, atribut)","Slot untuk komponen web. (<slot>)"],"lembar_gaya":["lembar_gaya(isi, atribut)","Lembar gaya; isi dengan hasil situs.tampilan. (<style>)"],"dokumen":["dokumen(isi, atribut)","Akar dokumen HTML. (<html>)"],"kepala_dokumen":["kepala_dokumen(isi, atribut)","Kepala dokumen (head). (<head>)"],"badan":["badan(isi, atribut)","Badan dokumen (body). (<body>)"],"judul_dokumen":["judul_dokumen(isi, atribut)","Judul dokumen di tab browser. (<title>)"],"meta":["meta(atribut)","Keterangan dokumen (meta). (<meta>)"],"tautan_sumber":["tautan_sumber(atribut)","Tautan ke sumber luar, misalnya berkas gaya. (<link>)"],"dasar":["dasar(atribut)","Alamat dasar untuk tautan. (<base>)"],"isian":["isian(jenis, atribut)","Kotak isian. (<input>)"],"opsi":["opsi(teks, nilai)","Satu pilihan. (<option>)"],"label":["label(teks, untuk)","Label isian. (<label>)"],"audio":["audio(sumber, atribut)","Pemutar audio. (<audio>)"],"video":["video(sumber, atribut)","Pemutar video. (<video>)"],"sumber":["sumber(url, jenis)","Sumber media. (<source>)"],"trek":["trek(url, atribut)","Trek teks untuk media. (<track>)"],"elemen":["elemen(tag, isi, atribut)","Elemen apa pun dari daftar."],"css_dasar":["css_dasar(tema, warna)","CSS dasar sebuah tema, untuk disimpan ke berkas gaya sendiri."],"program":["program(kode)","Menyisipkan program PleXity kecil yang berjalan di halaman (butuh runtime)."],"program_berkas":["program_berkas(berkas)","Menyisipkan berkas .pxy sebagai program halaman. Runtime ditambahkan otomatis."],"render":["render(isi)","Menggabungkan potongan menjadi satu bagian HTML."],"ke_teks":["ke_teks(html)","Mengubah HTML menjadi teks biasa."],"rapikan":["rapikan(html)","Merapikan HTML dengan indentasi."],"tabel_data":["tabel_data(data, kolom)","Tabel dari daftar kamus; kolom opsional."],"harga":["harga(paket)","Kartu harga dari daftar kamus {nama, harga, periode, fitur, tombol, tujuan, sorot}."],"faq":["faq(pasangan)","Daftar tanya jawab (details) dari kamus atau daftar [tanya, jawab]."],"statistik":["statistik(pasangan)","Deretan angka besar dengan keterangan."],"tahap":["tahap(daftar)","Langkah bernomor dari teks, [judul, teks], atau {judul, teks}."],"testimoni":["testimoni(daftar)","Kutipan pelanggan dari kamus {isi, nama, peran}."],"cta":["cta(judul, teks, tombol, url)","Pita ajakan bertindak."],"fitur":["fitur(daftar)","Kisi fitur dari kamus {ikon, judul, teks}."],"remah":["remah(pasangan)","Jejak navigasi (breadcrumb); item terakhir tanpa tautan."],"periksa":["periksa(html)","Memeriksa HTML: daftar temuan {tingkat, pesan, saran}."],"ringkas":["ringkas(html)","Meringkas HTML: komentar dan spasi berlebih dibuang, pre dan skrip aman."],"proyek":["proyek(nama, halaman, opsi)","Merakit banyak halaman jadi kamus berkas, plus 404, robots, sitemap."],"sitemap":["sitemap(url_dasar, jalur)","Membuat teks sitemap.xml."],"robots":["robots(url_dasar, blokir)","Membuat teks robots.txt."],"manifest":["manifest(nama, opsi)","Membuat teks manifest PWA."],"tab":["tab(pasangan)","Tab murni CSS dari pasangan [judul, isi]."],"carousel":["carousel(gambar, label)","Deretan gambar yang bisa digeser (scroll-snap); item boleh [alamat, alt]."],"templat":["templat(nama, data)","Halaman lengkap dari templat: portofolio, tautan_bio, menu_makan, undangan, blog."],"markdown":["markdown(teks)","Markdown ke HTML aman: judul, daftar, kode, kutipan, tabel, tautan, gambar."],"modal":["modal(id, judul, isi)","Jendela modal murni CSS (:target)."],"buka_modal":["buka_modal(teks, id)","Tombol pembuka modal."],"navigasi_responsif":["navigasi_responsif(merek, pasangan)","Navigasi dengan menu hamburger di layar kecil."],"rss":["rss(judul, url_dasar, deskripsi, daftar)","Membuat teks feed.xml (RSS 2.0)."],"tabel_interaktif":["tabel_interaktif(judul, baris, opsi)","Tabel dengan kolom cari dan urut kolom."],"formulir_kontak":["formulir_kontak(aksi, opsi)","Formulir kontak aksesibel: nama, surel, telepon, subjek, pesan."],"galeri_besar":["galeri_besar(gambar)","Kisi gambar dengan lightbox murni CSS dan tombol sebelumnya/berikutnya."],"skrip_js":["skrip_js(kode, opsi)","Menaruh <script> inline; <\/script> di dalam kode diamankan. Opsi {modul}."],"skrip_js_berkas":["skrip_js_berkas(url, opsi)","<script src>; opsi {tunda, async, modul, integritas, asal}."],"js_data":["js_data(nilai)","Mengubah data PleXity jadi literal JavaScript yang aman disisipkan."],"pada_muat":["pada_muat(kode)","Menjalankan kode JavaScript setelah halaman siap."],"js_saat":["js_saat(selektor, peristiwa, kode)","Memasang pendengar peristiwa pada elemen yang cocok."]},"dom":{"ambil":["ambil(id)","Elemen dengan id tertentu, atau kosong."],"semua":["semua(kelas)","Daftar elemen dengan kelas tertentu."],"tag":["tag(nama)","Daftar elemen dengan nama tag tertentu."],"isi":["isi(sel, nilai)","Baca teks elemen; bila nilai diberikan, mengisi teksnya. sel boleh \"#id\", \".kelas\", atau elemen."],"atur_isi":["atur_isi(elemen, teks)","Mengganti teks elemen (aman)."],"html":["html(elemen)","HTML di dalam elemen."],"atur_html":["atur_html(elemen, isi)","Mengganti isi elemen dengan potongan situs atau HTML."],"tambah":["tambah(elemen, isi)","Menambah isi di akhir elemen."],"sisip_awal":["sisip_awal(elemen, isi)","Menambah isi di awal elemen."],"hapus":["hapus(elemen)","Menghapus elemen dari halaman."],"kosongkan":["kosongkan(elemen)","Mengosongkan isi elemen."],"nilai":["nilai(sel, nilai)","Baca nilai isian; bila nilai diberikan, mengisinya."],"atur_nilai":["atur_nilai(elemen, nilai)","Mengisi nilai isian."],"atribut":["atribut(elemen, nama)","Membaca atribut elemen."],"atur_atribut":["atur_atribut(elemen, nama, nilai)","Mengatur atribut (onXxx dan style ditolak)."],"tambah_kelas":["tambah_kelas(elemen, nama)","Memasang kelas."],"hapus_kelas":["hapus_kelas(elemen, nama)","Melepas kelas."],"ganti_kelas":["ganti_kelas(elemen, nama)","Memasang atau melepas kelas; mengembalikan keadaan akhir."],"ada_kelas":["ada_kelas(elemen, nama)","Apakah elemen punya kelas itu."],"tampilkan":["tampilkan(elemen)","Menampilkan elemen yang disembunyikan."],"sembunyikan":["sembunyikan(elemen)","Menyembunyikan elemen."],"fokus":["fokus(elemen)","Memberi fokus papan ketik ke elemen."],"gulir":["gulir(elemen)","Menggulir halaman ke elemen."],"judul":["judul(teks)","Mengganti judul tab browser."],"buat":["buat(tag, teks)","Membuat elemen baru (belum dipasang)."],"letakkan":["letakkan(induk, anak)","Memasang elemen anak ke induk."],"saat":["saat(elemen, peristiwa, fungsi)","Menjalankan fungsi saat peristiwa terjadi. Peristiwa: klik, dobel_klik, ketik, ubah, kirim, tekan, lepas, masuk, keluar, fokus, kabur."],"tunda":["tunda(milidetik, fungsi)","Menjalankan fungsi sekali setelah jeda; mengembalikan nomor pengatur waktu."],"ulang":["ulang(milidetik, fungsi)","Menjalankan fungsi berulang; mengembalikan nomor pengatur waktu."],"hentikan":["hentikan(nomor)","Menghentikan pengatur waktu."],"simpan":["simpan(kunci, nilai)","Menyimpan nilai di peramban."],"muat":["muat(kunci, bawaan)","Membaca nilai yang disimpan."]},"peladen":{"buat":["buat()","Membuat peladen baru."],"kelompok":["kelompok(peladen, awalan)","Kelompok rute dengan awalan jalur yang sama."],"rute":["rute(peladen, metode, jalur, fungsi)","Rute untuk satu atau beberapa metode (atau \"*\")."],"ambil":["ambil(peladen, jalur, fungsi)","Rute GET."],"kirim":["kirim(peladen, jalur, fungsi)","Rute POST."],"ubah":["ubah(peladen, jalur, fungsi)","Rute PUT."],"tambal":["tambal(peladen, jalur, fungsi)","Rute PATCH."],"hapus":["hapus(peladen, jalur, fungsi)","Rute DELETE."],"sebelum":["sebelum(peladen, fungsi)","Penjaga yang berjalan sebelum rute; balasan yang bukan kosong menghentikan permintaan."],"tidak_ada":["tidak_ada(peladen, fungsi)","Penangan jalur yang tidak ditemukan."],"galat":["galat(peladen, fungsi)","Penangan galat; menerima permintaan dan pesan galat."],"cors":["cors(peladen)","Mengizinkan permintaan dari situs lain."],"statis":["statis(peladen, awalan, folder)","Menyajikan folder berkas (hanya lewat Node)."],"sumber_daya":["sumber_daya(peladen, jalur, aksi)","Rute REST sekaligus. Aksi: daftar, satu, buat, ubah, hapus."],"balas":["balas(isi, status, jenis)","Balasan lengkap."],"json":["json(data, status)","Balasan JSON."],"html":["html(teks, status)","Balasan HTML."],"teks":["teks(teks, status)","Balasan teks biasa."],"kosong":["kosong(status)","Balasan tanpa isi (bawaan 204)."],"alihkan":["alihkan(url, status)","Mengalihkan ke alamat lain (bawaan 302)."],"header":["header(balasan, nama, nilai)","Menambah header pada balasan."],"daftar_rute":["daftar_rute(peladen)","Daftar rute yang terdaftar."],"soket":["soket(peladen, jalur, aksi)","Rute WebSocket. Aksi: terhubung, pesan, tutup."],"uji":["uji(peladen, metode, jalur, badan)","Menguji rute tanpa jaringan; mengembalikan status, jenis, header, isi, json."],"jalankan":["jalankan(peladen, port, alamat)","Menjalankan peladen sungguhan (hanya lewat Node)."],"tutup":["tutup(peladen)","Menghentikan peladen dan memutus semua klien."],"jalankan_aman":["jalankan_aman(peladen, port, opsi)","Menjalankan peladen lewat HTTPS (hanya lewat Node). Opsi: sertifikat, kunci, domain, acak. Tanpa sertifikat, dibuatkan sertifikat buatan sendiri."],"alamat":["alamat(peladen)","Alamat peladen yang sedang berjalan, atau kosong."],"domain_acak":["domain_acak(domain, panjang)","Nama domain acak, misalnya abc123xyz.contoh.dev (label 19 karakter bawaan)."],"terowongan":["terowongan(peladen, alamat_relay, opsi)","Membuka terowongan lewat relay sehingga peladen mendapat alamat publik acak. Opsi: nama, percaya_sendiri."],"dari_proyek":["dari_proyek(peladen, proyek)","Menyajikan kamus berkas dari situs.proyek (URL bersih, index, dan 404)."]},"soket":{"hubung":["hubung(alamat, aksi)","Menyambung ke server WebSocket. Aksi: buka, pesan, tutup, galat."],"kirim":["kirim(koneksi, teks)","Mengirim teks lewat koneksi atau ke klien."],"tutup":["tutup(koneksi)","Menutup koneksi atau klien."],"siarkan":["siarkan(peladen, teks, kecuali)","Mengirim teks ke semua klien; mengembalikan jumlah penerima."],"jumlah":["jumlah(peladen)","Jumlah klien yang terhubung."],"id":["id(klien)","Nomor klien."],"simpan":["simpan(klien, kunci, nilai)","Menyimpan data milik klien."],"ambil":["ambil(klien, kunci, bawaan)","Membaca data milik klien."]}};
function sigOf8(m, f) { const e = SIG8[m] && SIG8[m][f]; return e ? m + "." + e[0] + " - " + e[1] : null; }
function findSig8(f, hint) { if (hint && SIG8[hint] && SIG8[hint][f]) return sigOf8(hint, f); const r = []; for (const m of Object.keys(SIG8)) if (SIG8[m][f]) r.push(sigOf8(m, f)); return r.length ? r.slice(0, 3).join("\n      ") : null; }
const METH8 = {"any":{"teks":["teks()","Mengubah nilai apa pun menjadi teks."],"tipe":["tipe()","Nama tipe: angka, teks, logika, daftar, kamus, kosong, atau fungsi."]},"daftar":{"panjang":["panjang()","Jumlah item."],"dorong":["dorong(x)","Menambah x di akhir daftar dan mengembalikan daftarnya (bisa dirantai)."],"tambah":["tambah(daftar2)","Menambahkan semua isi daftar2 ke daftar ini."],"sisip":["sisip(indeks, x)","Menyisipkan x pada posisi indeks."],"hapus":["hapus(indeks = -1)","Menghapus dan mengembalikan item pada indeks (default item terakhir)."],"buang":["buang(x)","Membuang kemunculan pertama nilai x."],"urutkan":["urutkan(terbalik = salah)","Mengurutkan daftar dan mengubah daftar aslinya. Beri benar untuk urutan menurun. Pakai salin().urutkan() kalau daftar asli harus tetap."],"balik":["balik()","Membalik urutan daftar dan mengubah daftar aslinya."],"jumlah":["jumlah()","Menjumlahkan semua angka di daftar."],"rata":["rata()","Rata-rata semua angka."],"maks":["maks()","Nilai terbesar."],"min":["min()","Nilai terkecil."],"pertama":["pertama()","Item pertama, atau kosong jika daftar kosong."],"terakhir":["terakhir()","Item terakhir, atau kosong jika daftar kosong."],"berisi":["berisi(x)","Benar jika x ada di dalam daftar."],"indeks":["indeks(x)","Posisi pertama x, atau -1 jika tidak ada."],"hitung":["hitung(x)","Menghitung berapa kali x muncul."],"gabung":["gabung(pemisah = \"\")","Menggabungkan semua isi menjadi satu teks."],"salin":["salin()","Salinan daftar."],"kosongkan":["kosongkan()","Mengosongkan daftar."],"unik":["unik()","Daftar baru tanpa duplikat, urutan asli dipertahankan."],"potong":["potong(awal, akhir)","Potongan daftar (akhir tidak ikut). Sama dengan daftar[awal:akhir]."],"petakan":["petakan(fungsi)","Daftar baru berisi hasil fungsi untuk setiap item."],"saring":["saring(fungsi)","Daftar baru berisi item yang membuat fungsi bernilai benar."],"lipat":["lipat(fungsi, awal)","Menggabungkan semua item jadi satu nilai. Awal boleh dihilangkan."],"temukan":["temukan(fungsi)","Item pertama yang membuat fungsi bernilai benar, atau kosong."],"maks_oleh":["maks_oleh(fungsi)","Item dengan hasil fungsi terbesar."],"min_oleh":["min_oleh(fungsi)","Item dengan hasil fungsi terkecil."],"jumlah_oleh":["jumlah_oleh(fungsi)","Jumlah hasil fungsi untuk semua item."],"pisah_oleh":["pisah_oleh(fungsi)","[lolos, tidak lolos]: dua daftar hasil pemisahan menurut fungsi."],"putar":["putar(n)","Daftar baru yang digeser n langkah (negatif ke arah sebaliknya)."],"tukar":["tukar(i, j)","Menukar item di indeks i dan j pada daftar itu sendiri."],"awal":["awal(n)","n item pertama."],"akhir":["akhir(n)","n item terakhir."],"frekuensi":["frekuensi()","Kamus berisi jumlah kemunculan tiap item."],"kelompok_oleh":["kelompok_oleh(fungsi)","Kamus yang mengelompokkan item menurut hasil fungsi."],"kelompok":["kelompok(n)","Memecah daftar menjadi daftar-daftar kecil berukuran n."],"kocok":["kocok()","Daftar baru dengan urutan diacak."],"sampel":["sampel(n)","n item acak tanpa pengulangan."],"terbesar":["terbesar(n)","n angka terbesar atau terkecil."],"terkecil":["terkecil(n)","n angka terbesar atau terkecil."],"semua":["semua(fungsi)","Benar jika semua item cocok."],"ada":["ada(fungsi)","Benar jika ada item yang cocok."],"hitung_jika":["hitung_jika(fungsi)","Jumlah item yang cocok."],"cari_indeks":["cari_indeks(fungsi)","Posisi item pertama yang cocok, atau -1."],"cari_terakhir":["cari_terakhir(fungsi)","Item terakhir yang cocok, atau kosong."],"petakan_indeks":["petakan_indeks(fungsi)","Seperti petakan, fungsi menerima item lalu posisinya."],"pisahkan":["pisahkan(fungsi)","[yang cocok, yang tidak cocok]."],"urutkan_oleh":["urutkan_oleh(fungsi)","Mengurutkan berdasarkan hasil fungsi."],"indeks_terakhir":["indeks_terakhir(x)","Posisi terakhir item x, atau -1."],"tanpa":["tanpa(x)","Daftar tanpa item x."],"ganti":["ganti(lama, baru)","Mengganti semua item yang sama dengan lama."],"lewati":["lewati(n)","Daftar tanpa n item pertama."],"ulang":["ulang(n)","Daftar diulang n kali."],"pasangkan":["pasangkan(lain)","Menyatukan dua daftar menjadi daftar pasangan."],"jumlah_kumulatif":["jumlah_kumulatif()","Jumlah berjalan tiap posisi."],"selisih":["selisih(lain)","Item yang tidak ada di daftar lain."],"irisan":["irisan(lain)","Item yang ada di kedua daftar."],"gabungan":["gabungan(lain)","Gabungan dua daftar tanpa duplikat."],"median":["median()","Nilai tengah daftar angka."],"modus":["modus()","Item yang paling sering muncul."],"kosong":["kosong()","Benar jika daftar kosong."],"terurut":["terurut()","Benar jika sudah urut naik."],"jumlah_unik":["jumlah_unik()","Banyaknya item berbeda."],"ke_kamus":["ke_kamus()","Mengubah daftar pasangan [kunci, nilai] menjadi kamus."],"rentang_nilai":["rentang_nilai()","Nilai terbesar dikurangi terkecil."],"varians":["varians()","Varians populasi."],"simpangan":["simpangan()","Simpangan baku populasi."],"normalisasi":["normalisasi()","Skala nilai ke 0 sampai 1."],"rata_bergerak":["rata_bergerak(n)","Rata-rata tiap jendela n item."],"ambil_tiap":["ambil_tiap(n)","Item pada posisi 0, n, 2n, dan seterusnya."],"sama_dengan":["sama_dengan(lain)","Benar jika isinya sama persis."],"ratakan":["ratakan()","Meratakan daftar bersarang menjadi satu tingkat."],"bagi":["bagi(n)","Membagi daftar menjadi potongan berisi n item."]},"teks":{"panjang":["panjang()","Jumlah huruf."],"besar":["besar()","Mengubah ke huruf besar."],"kecil":["kecil()","Mengubah ke huruf kecil."],"judul":["judul()","Huruf pertama tiap kata menjadi besar."],"bersih":["bersih()","Membuang spasi di awal dan akhir."],"balik":["balik()","Membalik teks."],"huruf":["huruf()","Daftar berisi setiap huruf."],"baris":["baris()","Memecah teks per baris menjadi daftar."],"pecah":["pecah(pemisah)","Memecah teks menjadi daftar. Tanpa pemisah: dipecah per spasi."],"ganti":["ganti(lama, baru)","Mengganti semua kemunculan teks lama."],"cari":["cari(x)","Posisi pertama x, atau -1 jika tidak ada."],"berisi":["berisi(x)","Benar jika x ada di dalam teks."],"mulai":["mulai(x)","Benar jika teks diawali x."],"akhir":["akhir(x)","Benar jika teks berakhir dengan x."],"potong":["potong(awal, akhir)","Potongan teks. Sama dengan teks[awal:akhir]."],"ulangi":["ulangi(n)","Mengulang teks n kali."],"hitung":["hitung(x)","Menghitung kemunculan x."],"numerik":["numerik()","Benar jika teks bisa dibaca sebagai angka."],"isi_kiri":["isi_kiri(lebar, pengisi = \" \")","Menambah pengisi di kiri sampai selebar lebar."],"isi_kanan":["isi_kanan(lebar, pengisi = \" \")","Menambah pengisi di kanan sampai selebar lebar."],"angka":["angka(default)","Mengubah teks menjadi angka; memakai default jika gagal."],"pangkas":["pangkas(n, akhiran = \"...\")","Memotong teks menjadi paling panjang n karakter."],"hitung_kata":["hitung_kata()","Jumlah kata."],"kapital":["kapital()","Huruf pertama besar, sisanya kecil."],"rata_tengah":["rata_tengah(lebar, pengisi)","Menengahkan teks pada lebar tertentu; pengisi opsional (satu huruf)."],"hapus_awal":["hapus_awal(x)","Membuang x dari awal teks jika ada."],"hapus_akhir":["hapus_akhir(x)","Membuang x dari akhir teks jika ada."],"kosong":["kosong()","Benar jika kosong atau hanya spasi."],"hitung_vokal":["hitung_vokal()","Jumlah huruf a, i, u, e, o."],"hitung_konsonan":["hitung_konsonan()","Jumlah huruf konsonan."],"palindrom":["palindrom()","Benar jika dibaca sama dari depan dan belakang (abaikan spasi dan tanda baca)."],"anagram_dari":["anagram_dari(t)","Benar jika huruf-hurufnya sama dengan t."],"buang":["buang(x)","Menghapus semua x dari teks."],"sisip":["sisip(posisi, x)","Menyisipkan x pada posisi."],"kiri":["kiri(n)","n huruf pertama."],"kanan":["kanan(n)","n huruf terakhir."],"kata_pertama":["kata_pertama()","Kata pertama."],"kata_terakhir":["kata_terakhir()","Kata terakhir."],"rapikan":["rapikan()","Spasi ganda menjadi satu, ujung dipangkas."],"hapus_spasi":["hapus_spasi()","Menghapus semua spasi."],"tukar_besar_kecil":["tukar_besar_kecil()","Membalik besar kecil huruf."],"urutkan_huruf":["urutkan_huruf()","Mengurutkan huruf."],"ke_snake":["ke_snake()","Menjadi gaya_snake."],"ke_kebab":["ke_kebab()","Menjadi gaya-kebab."],"ke_camel":["ke_camel()","Menjadi gayaCamel."],"jumlah_baris":["jumlah_baris()","Jumlah baris."],"cari_semua":["cari_semua(x)","Daftar posisi semua kemunculan x."],"sama_abaikan":["sama_abaikan(t)","Sama dengan t tanpa membedakan huruf besar kecil."],"alfabet":["alfabet()","Benar jika seluruhnya huruf."],"jumlah_unik":["jumlah_unik()","Banyaknya huruf berbeda."],"geser_huruf":["geser_huruf(n)","Sandi Caesar: menggeser huruf a-z sejauh n."],"huruf_pertama":["huruf_pertama()","Huruf pertama."],"huruf_terakhir":["huruf_terakhir()","Huruf terakhir."],"berisi_salah_satu":["berisi_salah_satu(daftar)","Benar jika memuat salah satu teks di daftar."],"berisi_semua":["berisi_semua(daftar)","Benar jika memuat semua teks di daftar."],"mulai_salah_satu":["mulai_salah_satu(daftar)","Benar jika diawali salah satu teks di daftar."],"akhir_salah_satu":["akhir_salah_satu(daftar)","Benar jika berakhir dengan salah satu teks di daftar."],"potong_tiap":["potong_tiap(n)","Daftar potongan sepanjang n huruf."]},"angka":{"bulat":["bulat(digit = 0)","Membulatkan (setengah naik: 2.5 menjadi 3)."],"lantai":["lantai()","Pembulatan ke bawah."],"langit":["langit()","Pembulatan ke atas."],"mutlak":["mutlak()","Nilai mutlak."],"akar":["akar()","Akar kuadrat."],"pangkat":["pangkat(n)","Memangkatkan angka dengan n."],"genap":["genap()","Benar jika angka genap."],"ganjil":["ganjil()","Benar jika angka ganjil."],"antara":["antara(a, b)","Benar jika angka berada di antara a dan b (termasuk ujung)."],"klem":["klem(bawah, atas)","Membatasi angka pada selang."],"prima":["prima()","Benar jika bilangan prima."],"digit":["digit()","Daftar digit."],"persen_dari":["persen_dari(total)","Persentase terhadap total."],"kuadrat":["kuadrat()","Pangkat dua."],"kubik":["kubik()","Pangkat tiga."],"faktorial":["faktorial()","Faktorial (0 sampai 20)."],"fibonacci":["fibonacci()","Bilangan Fibonacci ke-n (0 sampai 78)."],"ke_biner":["ke_biner()","Teks biner."],"ke_heksa":["ke_heksa()","Teks heksadesimal huruf besar."],"ke_romawi":["ke_romawi()","Angka romawi (1 sampai 3999)."],"tanda":["tanda()","-1, 0, atau 1."],"jumlah_digit":["jumlah_digit()","Jumlah semua digit."],"faktor":["faktor()","Daftar pembagi."],"fpb":["fpb(n)","Faktor persekutuan terbesar."],"kpk":["kpk(n)","Kelipatan persekutuan terkecil."],"sempurna":["sempurna()","Benar jika bilangan sempurna."],"habis_dibagi":["habis_dibagi(k)","Benar jika habis dibagi k."],"bulatkan_ke":["bulatkan_ke(k)","Membulatkan ke kelipatan k."],"ribuan":["ribuan()","Teks dengan pemisah ribuan, misalnya 1.234.567,5."],"rupiah":["rupiah()","Teks seperti Rp 1.500.000."],"ke_oktal":["ke_oktal()","Teks oktal."],"akar_ke":["akar_ke(n)","Akar pangkat n."],"logaritma":["logaritma(basis)","Logaritma, basis bawaan 10."],"ke_radian":["ke_radian()","Derajat menjadi radian."],"ke_derajat":["ke_derajat()","Radian menjadi derajat."],"jarak_ke":["jarak_ke(x)","Selisih mutlak dengan x."]},"kamus":{"kunci":["kunci()","Daftar semua kunci."],"nilai":["nilai()","Daftar semua nilai."],"panjang":["panjang()","Jumlah pasangan."],"punya":["punya(kunci)","Benar jika kunci ada."],"hapus":["hapus(kunci)","Menghapus kunci dan mengembalikan nilainya."],"ambil":["ambil(kunci, default = kosong)","Nilai untuk kunci, atau default jika tidak ada."],"salin":["salin()","Salinan kamus."],"gabung":["gabung(kamus2)","Memasukkan semua isi kamus2 ke kamus ini."],"pasangan":["pasangan()","Daftar pasangan [kunci, nilai]."],"kosongkan":["kosongkan()","Mengosongkan kamus."],"balik":["balik()","Kamus baru dengan kunci dan nilai bertukar."],"sebagian":["sebagian(kunci...)","Kamus baru yang hanya berisi kunci yang disebut."],"tanpa":["tanpa(kunci...)","Kamus baru tanpa kunci yang disebut."],"peta_nilai":["peta_nilai(fungsi)","Kamus baru dengan setiap nilai diubah fungsi (menerima nilai, lalu kunci)."],"saring":["saring(fungsi)","Kamus baru berisi pasangan yang lolos fungsi (menerima kunci, lalu nilai)."],"urutkan_kunci":["urutkan_kunci()","Kamus baru yang diurutkan menurut kunci."],"kosong":["kosong()","Benar jika kamus kosong."],"jumlah_nilai":["jumlah_nilai()","Jumlah semua nilai angka."],"maks_nilai":["maks_nilai()","Kunci dengan nilai terbesar."],"min_nilai":["min_nilai()","Kunci dengan nilai terkecil."],"cari_kunci":["cari_kunci(nilai)","Kunci pertama dengan nilai itu, atau kosong."],"hitung_nilai":["hitung_nilai(x)","Berapa kali nilai x muncul."],"ada_nilai":["ada_nilai(x)","Benar jika ada nilai x."],"nilai_unik":["nilai_unik()","Daftar nilai tanpa duplikat."],"kunci_terurut":["kunci_terurut()","Daftar kunci urut naik."],"urutkan_nilai":["urutkan_nilai(terbalik)","Kamus terurut menurut nilai; benar untuk turun."],"ubah_kunci":["ubah_kunci(fungsi)","Kamus baru dengan kunci diubah fungsi."],"ambil_semua":["ambil_semua(daftar)","Daftar nilai untuk tiap kunci (kosong bila tidak ada)."],"punya_semua":["punya_semua(daftar)","Benar jika semua kunci ada."],"punya_salah_satu":["punya_salah_satu(daftar)","Benar jika salah satu kunci ada."],"rata_nilai":["rata_nilai()","Rata-rata semua nilai."],"gabung_jumlah":["gabung_jumlah(lain)","Kamus baru; nilai kunci yang sama dijumlahkan."]},"himpunan":{"tambah":["tambah(x)","Menambah x ke himpunan."],"buang":["buang(x)","Membuang x dari himpunan."],"punya":["punya(x)","Benar jika x ada di himpunan."],"berisi":["berisi(x)","Benar jika x ada di himpunan."],"panjang":["panjang()","Jumlah anggota."],"gabung":["gabung(lain)","Gabungan dengan himpunan lain."],"irisan":["irisan(lain)","Anggota yang ada di kedua himpunan."],"selisih":["selisih(lain)","Anggota yang tidak ada di himpunan lain."],"bagian_dari":["bagian_dari(lain)","Benar jika semua anggota ada di himpunan lain."],"ke_daftar":["ke_daftar()","Mengubah menjadi daftar."],"salin":["salin()","Salinan himpunan."],"kosongkan":["kosongkan()","Mengosongkan himpunan."],"simpang":["simpang(lain)","Anggota yang hanya ada di salah satu himpunan."],"terpisah":["terpisah(lain)","Benar jika tidak ada anggota yang sama."],"super_dari":["super_dari(lain)","Benar jika himpunan ini memuat semua anggota lain."],"kosong":["kosong()","Benar jika himpunan kosong."],"urutkan":["urutkan()","Daftar anggota yang diurutkan."],"jumlah":["jumlah()","Jumlah semua anggota angka."],"maks":["maks()","Anggota terbesar."],"min":["min()","Anggota terkecil."],"rata":["rata()","Rata-rata anggota angka."]}};
function methSig8(k, n) { const e = METH8[k] && METH8[k][n]; return e ? (k === "any" ? "nilai" : k) + "." + e[0] + " - " + e[1] : null; }
function findMeth8(n) { const r = []; for (const k of Object.keys(METH8)) if (METH8[k][n]) r.push(methSig8(k, n)); return r.length ? r.slice(0, 3).join("\n      ") : null; }
const ALIEN8 = { print: "tulis", println: "tulis", echo: "tulis", log: "tulis", len: "panjang", length: "panjang", size: "panjang", count: "hitung", range: "rentang", str: "teks", string: "teks", int: "angka", float: "angka", number: "angka", parseInt: "angka", True: "benar", False: "salah", true: "benar", false: "salah", None: "kosong", null: "kosong", nil: "kosong", undefined: "kosong", def: "fungsi", function: "fungsi", func: "fungsi", fn: "fungsi", if: "jika", else: "lain", elif: "lain jika", for: "untuk", foreach: "untuk", while: "selama", repeat: "ulang", return: "kembali", import: "ambil", require: "ambil", class: "kelas", break: "putus", continue: "lanjut", try: "coba", catch: "tangkap", except: "tangkap", finally: "akhirnya", throw: "lempar", raise: "lempar", and: "dan", or: "atau", not: "tidak", in: "dalam", input: "masukan", prompt: "masukan", append: "dorong", push: "dorong", sorted: "urutkan", sort: "urutkan", reverse: "balik", upper: "besar", lower: "kecil", max: "maks", sum: "jumlah", abs: "mutlak", sqrt: "akar", pow: "pangkat", round: "bulat", floor: "lantai", ceil: "langit" };
function lev8(a, b) {
  if (a === b) return 0;
  const m = a.length, n = b.length; if (!m) return n; if (!n) return m;
  let p = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) { const c = [i]; for (let j = 1; j <= n; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = c; }
  return p[n];
}
function closest8(word, cands, n) {
  const w = word.toLowerCase(), lim = w.length <= 4 ? 1 : w.length <= 7 ? 2 : 3, seen = new Set(), sc = [];
  for (const c of cands) { if (seen.has(c) || c === word) continue; seen.add(c); const l = c.toLowerCase(), d = lev8(w, l); if (d <= lim || (w.length >= 3 && (l.startsWith(w) || w.startsWith(l)) && Math.abs(l.length - w.length) <= 3)) sc.push([c, d]); }
  sc.sort((x, y) => x[1] - y[1] || x[0].length - y[0].length);
  return sc.slice(0, n || 3).map((x) => x[0]);
}
function stripCode8(s) { return s.replace(/"(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?/g, '""').replace(/#.*$/, ""); }
function mask8(s) { let q = null, o = ""; for (let i = 0; i < s.length; i++) { const c = s[i]; if (q) { if (c === "\\") { o += "  "; i++; continue; } if (c === q) { q = null; o += c; } else o += " "; } else if (c === '"' || c === "'") { q = c; o += c; } else if (c === "#") { o += " ".repeat(s.length - i); break; } else o += c; } return o; }
function openQuote8(s) { let q = null; for (let i = 0; i < s.length; i++) { const c = s[i]; if (q) { if (c === "\\") { i++; continue; } if (c === q) q = null; } else if (c === '"' || c === "'") q = c; else if (c === "#") break; } return q; }
function repl8(line, from, to, dot) { const mk = mask8(line), esc = from.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), re = new RegExp(dot ? "(\\.)" + esc + "(?![\\w\\u00C0-\\u024F])" : "(^|[^\\w\\u00C0-\\u024F.])" + esc + "(?![\\w\\u00C0-\\u024F])"), m = re.exec(mk); if (!m) return null; const st = dot ? m.index + 1 : m.index + m[1].length; return line.slice(0, st) + to + line.slice(st + from.length); }
function nested8(s) { const st = [], pr = { ")": "(", "]": "[", "}": "{" }; for (const c of s) { if ("([{".includes(c)) st.push(c); else if (pr[c]) { if (st.pop() !== pr[c]) return false; } } return st.length === 0; }
const SAFE8 = new Set(["print", "println", "echo", "len", "length", "size", "count", "range", "str", "string", "int", "float", "number", "parseInt", "True", "False", "true", "false", "None", "null", "nil", "undefined", "input", "prompt", "sorted", "sort", "max", "sum", "abs", "sqrt", "pow", "round", "floor", "ceil"]);
function buildHelp(source, msg, interp) {
  const H = [], lm = /^Baris (\d+): /.exec(msg), ln = lm ? +lm[1] : 0, body = lm ? msg.slice(lm[0].length) : msg;
  const lines = source.split("\n"), line = ln ? (lines[ln - 1] || "") : "", code = stripCode8(line), tr = code.trim();
  const kw = Object.keys(KEYWORD_DOCS).concat(Object.keys(SOFT_DOCS).filter((k) => !k.includes(" ")));
  const mods = {}, globalsN = [];
  for (const [k, v] of interp.globals.values) { if (typeof v === "function") { globalsN.push(k); if (v.$ns) mods[k] = Object.keys(v.$ns); } }
  const idRe = /[A-Za-z_\u00C0-\u024F][\w\u00C0-\u024F]*/g, defs = new Map();
  stripCode8(source).split("\n").forEach((l, i) => {
    let m;
    if ((m = /^\s*([A-Za-z_\u00C0-\u024F][\w\u00C0-\u024F]*)\s*(?:[-+*\/%]?=)(?!=)/.exec(l))) if (!defs.has(m[1])) defs.set(m[1], i + 1);
    if ((m = /^\s*(?:statis\s+|serentak\s+)?(?:fungsi|kelas)\s+([A-Za-z_\u00C0-\u024F][\w\u00C0-\u024F]*)/.exec(l))) if (!defs.has(m[1])) defs.set(m[1], i + 1);
    if ((m = /^\s*untuk\s+([^\n]*?)\s+dalam\b/.exec(l))) (m[1].match(idRe) || []).forEach((x) => { if (!defs.has(x)) defs.set(x, i + 1); });
    if ((m = /\((.*?)\)/.exec(l)) && /^\s*(?:statis\s+|serentak\s+)?fungsi\b/.test(l)) (m[1].match(idRe) || []).forEach((x) => { if (!defs.has(x)) defs.set(x, i + 1); });
  });
  const kinds = Object.keys(interp.methods).filter((k) => k !== "any");
  const methodKinds = (nm) => kinds.concat(["any"]).filter((k) => interp.methods[k] && has(interp.methods[k], nm));
  let m, fix = null, kodeLine = null;
  const mkfix = (nl, lb) => { if (nl && nl !== line) fix = { baru: nl, label: lb }; };
  if ((m = /^variabel '([^']+)' belum dibuat/.exec(body))) {
    const x = m[1], first = tr.startsWith(x), esc = x.replace(/[^\w\u00C0-\u024F]/g, ""), isCall = new RegExp("(^|[^\\w.])" + esc + "\\s*\\(").test(code);
    let primary = false;
    if (/^\s*ambil\b/.test(code)) {
      H.push("Modul bawaan langsung dipakai tanpa 'ambil'. Lihat daftar dengan jelajah.modul()." + (closest8(x, Object.keys(mods), 2).length ? " Mirip: " + closest8(x, Object.keys(mods), 2).join(", ") + "." : ""));
    } else {
      if (has(ALIEN8, x)) { primary = true; if (SAFE8.has(x)) mkfix(repl8(line, x, ALIEN8[x]), "ganti '" + x + "' menjadi '" + ALIEN8[x] + "'"); H.push("Di PleXity, '" + x + "' ditulis '" + ALIEN8[x] + "'." + (ALIEN8[x] === "tulis" ? " Contoh: tulis \"Halo\"" : (ALIEN8[x] === "angka" || ALIEN8[x] === "teks" ? " Contoh: " + ALIEN8[x] + "(nilai)" : ""))); }
      if (first && !has(ALIEN8, x)) { const k = closest8(x, kw.filter((q) => q !== "akhir"), 2); if (k.length) { primary = true; mkfix(repl8(line, x, k[0]), "ganti '" + x + "' menjadi '" + k[0] + "'"); H.push("Mungkin maksudmu kata kunci '" + k[0] + "'. Periksa ejaan di awal baris " + ln + "."); } }
      const dn = closest8(x, Array.from(defs.keys()), 3);
      if (dn.length) { primary = true; if (dn.length === 1) mkfix(repl8(line, x, dn[0]), "ganti '" + x + "' menjadi '" + dn[0] + "'"); H.push("Nama mirip yang sudah kamu buat: " + dn.map((d) => "'" + d + "' (baris " + defs.get(d) + ")").join(", ") + ". Huruf besar dan kecil dibedakan."); }
      if (defs.has(x) && defs.get(x) > ln) { primary = true; H.push("'" + x + "' baru dibuat di baris " + defs.get(x) + ", setelah dipakai di baris " + ln + ". Pindahkan pembuatannya ke atas."); }
      const inMods = Object.keys(mods).filter((k) => mods[k].includes(x));
      if (inMods.length) H.push((isCall ? "'" + x + "' adalah fungsi di modul: " : "Kalau maksudmu fungsi modul, '" + x + "' ada di: ") + inMods.slice(0, 4).map((k) => k + "." + x).join(", ") + ". Tulis lengkap dengan nama modulnya.");
      if (isCall && inMods.length) { const us = sigOf8(inMods[0], x); if (us) H.push("Pemakaian: " + us); }
      const mk = methodKinds(x);
      if (mk.length) { if (isCall) primary = true; H.push("'" + x + "' adalah metode untuk tipe " + mk.join(", ") + ". Pakai bentuk titik, misalnya nilai." + x + "()."); if (isCall && methSig8(mk[0], x)) H.push("Pemakaian: " + methSig8(mk[0], x)); }
      if (!primary) {
        const g = closest8(x, globalsN.filter((q) => q !== "bantuan"), 2);
        if (g.length) { if (g.length === 1) mkfix(repl8(line, x, g[0]), "ganti '" + x + "' menjadi '" + g[0] + "'"); H.push("Mungkin maksudmu '" + g[0] + "'."); }
        else if (isCall) H.push("Fungsi '" + x + "' belum dibuat. Buat dulu, misalnya: fungsi " + x + "(a)  lalu isi blok di bawahnya.");
        else H.push("Buat dulu sebelum dipakai: " + x + " = nilai. Periksa juga ejaannya, karena huruf besar dan kecil dibedakan.");
      }
    }
  } else if ((m = /^tipe (\S+) tidak punya metode '([^']+)'/.exec(body))) {
    const k = m[1], nm = m[2], own = interp.methods[k] ? Object.keys(interp.methods[k]).concat(Object.keys(interp.methods.any)) : [];
    const c = closest8(nm, own, 3), mk = methodKinds(nm).filter((q) => q !== k);
    if (has(ALIEN8, nm)) H.push("Di PleXity, '" + nm + "' ditulis '" + ALIEN8[nm] + "'.");
    if (c.length && lev8(nm.toLowerCase(), c[0].toLowerCase()) <= 2) mkfix(repl8(line, nm, c[0], true), "ganti '" + nm + "' menjadi '" + c[0] + "'");
    if (c.length) H.push("Metode mirip untuk tipe " + k + ": " + c.join(", ") + ".");
    if (c.length && (methSig8(k, c[0]) || methSig8("any", c[0]))) H.push("Pemakaian: " + (methSig8(k, c[0]) || methSig8("any", c[0])));
    if (mk.length) H.push("'" + nm + "' ada untuk tipe " + mk.join(", ") + ", bukan " + k + ". Periksa tipe nilainya dengan tipe(nilai).");
    if (k === "kamus") H.push("Kalau ini objek dari kelas, pastikan metode '" + nm + "' ada di definisi kelasnya.");
    H.push("Semua metode tipe " + k + ": jelajah.metode(\"" + k + "\")");
  } else if ((m = /^modul tidak punya '([^']+)'/.exec(body))) {
    const f = m[1], mm = new RegExp("([A-Za-z_\\u00C0-\\u024F][\\w\\u00C0-\\u024F]*)\\s*\\.\\s*" + f.replace(/[^\w]/g, "") + "\\b").exec(code), mod = mm && mods[mm[1]] ? mm[1] : null;
    if (mod) { const c = closest8(f, mods[mod], 3); if (c.length) mkfix(repl8(line, f, c[0], true), "ganti '" + f + "' menjadi '" + c[0] + "'"); if (c.length) H.push("Fungsi mirip di modul " + mod + ": " + c.join(", ") + "."); if (c.length && sigOf8(mod, c[0])) H.push("Pemakaian: " + sigOf8(mod, c[0])); H.push("Isi modul " + mod + ": jelajah.isi(\"" + mod + "\")"); }
    const inMods = Object.keys(mods).filter((k) => k !== mod && mods[k].includes(f));
    if (inMods.length) H.push("Fungsi '" + f + "' ada di modul: " + inMods.slice(0, 4).join(", ") + ".");
    if (!mod) H.push("Cari fungsi dengan jelajah.cari(\"" + f + "\")");
  } else if ((m = /^(?:fungsi )?'([^']+)' membutuhkan (.+?) argumen, diberikan (\d+)/.exec(body))) {
    const f = m[1], def = new RegExp("^\\s*(?:statis\\s+|serentak\\s+)?fungsi\\s+" + f.replace(/[^\w]/g, "") + "\\s*\\(([^)]*)\\)", "m").exec(source);
    if (def) { const dl = source.slice(0, def.index).split("\n").length + (/^\s*\n/.test(def[0]) ? 0 : 0); H.push("Definisi ada di baris " + dl + ": fungsi " + f + "(" + def[1].trim() + "). Beri jumlah argumen yang sama dengan parameternya."); }
    else { H.push("Fungsi '" + f + "' menerima " + m[2] + " argumen, kamu memberi " + m[3] + "."); const um = new RegExp("([A-Za-z_\\u00C0-\\u024F][\\w\\u00C0-\\u024F]*)\\s*\\.\\s*" + f.replace(/[^\w]/g, "") + "\\s*\\(").exec(code), us = findSig8(f, um && SIG8[um[1]] ? um[1] : null) || findMeth8(f); H.push(us ? "Pemakaian: " + us : "Cari contoh pemakaiannya dengan jelajah.cari(\"" + f + "\")."); }
  } else if ((m = /^fungsi '([^']+)' kekurangan argumen '([^']+)'/.exec(body))) {
    const f = m[1], def = new RegExp("^\\s*(?:statis\\s+|serentak\\s+)?fungsi\\s+" + f.replace(/[^\w]/g, "") + "\\s*\\(([^)]*)\\)", "m").exec(source);
    if (def) H.push("Definisi ada di baris " + (source.slice(0, def.index).split("\n").length + (/^\s*\n/.test(def[0]) ? 0 : 0)) + ": fungsi " + f + "(" + def[1].trim() + "). Beri nilai untuk parameter '" + m[2] + "' saat memanggil.");
    else H.push("Fungsi '" + f + "' membutuhkan argumen '" + m[2] + "'. Beri nilainya saat memanggil.");
    H.push("Atau beri nilai bawaan di definisi supaya boleh dilewatkan: fungsi " + f + "(..., " + m[2] + " = 0)");
  } else if (/^teks tidak ditutup/.test(body)) {
    { const li = lines.findIndex((l) => openQuote8(l)), cl = li >= 0 ? li + 1 : ln, cline = lines[cl - 1] || "", oq = openQuote8(cline);
      if (oq) { fix = { baru: cline.replace(/\s+$/, "") + oq, label: "tambahkan " + oq + " di akhir baris " + cl, baris: cl, lama: cline }; kodeLine = cline.trim(); }
      if (cl !== ln && oq) H.push("Galat baru terdeteksi di baris " + ln + ", tetapi teks yang belum ditutup kemungkinan berawal di baris " + cl + ": " + cline.trim()); }
    H.push("Tambahkan tanda kutip penutup di akhir teks. Teks dibuka dan ditutup dengan kutip yang sama.");
    H.push("Untuk kutip di dalam teks, bungkus dengan jenis kutip lain: 'dia bilang \"hai\"'.");
  } else if (/^blok belum ditutup dengan '\}'/.test(body)) {
    { const st = []; stripCode8(source).split("\n").forEach((l, i) => { for (const ch of l) { if (ch === "{") st.push(i + 1); else if (ch === "}") st.pop(); } }); if (st.length) H.push("Kurung '{' yang belum ditutup ada di baris " + st[st.length - 1] + ": tambahkan '}' di akhir blok itu."); else H.push("Setiap '{' butuh '}' pasangannya."); }
    H.push("Atau tanpa kurung: beri isi blok indentasi lebih dalam dari baris pembukanya.");
  } else if (/^blok belum ditutup: menjoroklah/.test(body)) {
    H.push("Isi blok harus lebih menjorok (misalnya 4 spasi) dari baris pembukanya. Contoh:\n      jika x > 5\n          tulis \"besar\"");
    H.push("Satu baris juga boleh, tapi harus lengkap: jika x > 5 tulis \"besar\"");
  } else if ((m = /^(tanda '\)'|daftar|kamus|himpunan|tanda '\]') belum ditutup/.exec(body)) || /belum ditutup dengan/.test(body)) {
    { const mk = mask8(line), cm = /'([)\]}])'/.exec(body), pr = { ")": "(", "]": "[", "}": "{" }; if (cm) { const cl = cm[1], op = pr[cl], cn = (ch) => mk.split(ch).length - 1; if (cn(op) - cn(cl) === 1) { const nl = line.replace(/\s+$/, "") + cl; if (nested8(mask8(nl))) mkfix(nl, "tambahkan " + cl + " di akhir baris " + ln); } } }
    const c = (ch) => (code.split(ch).length - 1), p = [["(", ")"], ["[", "]"], ["{", "}"]].filter(([a, b]) => c(a) !== c(b));
    if (ln) H.push(p.length ? "Pasangan kurung di baris " + ln + " tidak seimbang: " + p.map(([a, b]) => c(a) + " '" + a + "' dan " + c(b) + " '" + b + "'").join("; ") + "." : "Periksa pasangan kurung pada baris " + ln + " dan baris sesudahnya.");
    H.push("Setiap kurung buka harus ditutup dengan jenis yang sama, dan urutannya tidak boleh bersilang.");
  } else if ((m = /^ekspresi tidak valid pada '=?'?/.exec(body)) && /pada '='/.test(body)) {
    if (/^(jika|selama|lain jika|ataujika|pastikan|sampai)\b/.test(tr)) { const mk = mask8(line); for (let i = 0; i < mk.length; i++) if (mk[i] === "=" && !/[=!<>+\-*\/%]/.test(mk[i - 1] || "") && mk[i + 1] !== "=") { mkfix(line.slice(0, i) + "==" + line.slice(i + 1), "ganti '=' menjadi '=='"); break; } }
    if (/^(jika|selama|lain jika|ataujika|pastikan|sampai)\b/.test(tr)) H.push("Dalam kondisi, bandingkan dengan '==' (atau 'sama dengan'): satu '=' dipakai untuk mengisi variabel. Contoh: jika x == 5");
    else H.push("Tanda '=' mengisi variabel di awal baris (nama = nilai). Untuk membandingkan pakai '=='.");
  } else if (/pada 'akhir file'/.test(body)) {
    H.push("Ekspresi belum selesai: setelah operator atau kata terakhir harus ada nilai." + (ln ? " Periksa baris " + ln + "." : ""));
  } else if ((m = /^ekspresi tidak valid pada '([^']*)'/.exec(body))) {
    H.push("Periksa sekitar '" + m[1] + "' pada baris " + ln + ": dua operator berurutan atau karakter yang tidak dikenal akan menyebabkan galat ini.");
    if (/^[@$?`\\]$/.test(m[1])) H.push("Karakter '" + m[1] + "' hanya boleh muncul di dalam teks.");
  } else if (/^tidak bisa membagi dengan nol/.test(body)) {
    H.push("Cek pembagi sebelum membagi. Contoh: jika b != 0 tulis a / b lain tulis \"b tidak boleh nol\"");
  } else if ((m = /^indeks (-?\d+) di luar batas \(panjang (\d+)\)/.exec(body))) {
    const L = +m[2];
    H.push(L ? "Indeks dimulai dari 0, jadi item terakhir ada di indeks " + (L - 1) + " (atau -1)." : "Daftar ini kosong, jadi tidak ada indeks yang valid.");
    H.push("Cek panjang dulu: jika " + m[1] + " < daftar.panjang()");
  } else if (/^'\+' hanya untuk/.test(body)) {
    H.push("Untuk menggabung teks dengan angka, pakai interpolasi: \"Umur {umur}\" atau ubah dulu: umur.teks()");
  } else if ((m = /^operator '([^']+)' membutuhkan angka/.exec(body))) {
    H.push("Operator '" + m[1] + "' hanya untuk angka. Jika nilainya teks berisi angka, ubah dengan angka(nilai).");
  } else if (/^indeks harus bilangan bulat/.test(body)) {
    H.push("Indeks daftar harus bilangan bulat, misalnya daftar[1]. Bulatkan dulu dengan bulat(x) jika hasilnya desimal.");
  } else if ((m = /^'([^']+)' hanya menerima (.+)\./.exec(body))) {
    H.push("'" + m[1] + "' hanya bisa dipakai untuk: " + m[2] + ". Cek tipe nilainya dengan tipe(nilai).");
    if (m[1] === "panjang") H.push("Untuk jumlah digit sebuah angka: angka.teks().panjang()");
  } else if (/^nilai ini bukan fungsi/.test(body)) {
    const cm = /([A-Za-z_\u00C0-\u024F][\w\u00C0-\u024F]*)\s*\(/.exec(code);
    if (cm && defs.has(cm[1])) H.push("'" + cm[1] + "' dibuat sebagai variabel di baris " + defs.get(cm[1]) + ". Hanya fungsi yang bisa dipanggil dengan tanda ( ).");
    H.push("Hapus tanda ( ) jika yang dimaksud adalah variabel, atau pastikan nama fungsinya tidak tertimpa variabel lain.");
  } else if (/^'untuk \.\.\. dalam' membutuhkan/.test(body)) {
    H.push("Untuk mengulang sejumlah angka pakai rentang: untuk i dalam 1..5 (batas atas ikut), atau ulang 5 kali.");
  } else if ((m = /^kunci '([^']*)' tidak ada di kamus/.exec(body))) {
    H.push("Cek dulu sebelum mengambil: jika \"" + m[1] + "\" dalam kamus. Atau beri nilai cadangan: kamus.ambil(\"" + m[1] + "\", 0)");
  } else if ((m = /^nilai '([^']*)' tidak dapat diubah menjadi angka/.exec(body))) {
    H.push("Teks harus hanya berisi angka, misalnya \"12\" atau \"3.5\". Cek dulu dengan teks.numerik() dan buang spasi dengan teks.bersih().");
  } else if (/^'coba' harus diikuti/.test(body)) {
    H.push("Setelah blok coba, tambahkan blok tangkap atau akhirnya. Contoh:\n      coba\n          tulis 1 / 0\n      tangkap e\n          tulis \"gagal: {e}\"");
  } else if (/^rekursi terlalu dalam/.test(body)) {
    H.push("Fungsi memanggil dirinya tanpa henti. Tambahkan kondisi berhenti (kasus dasar) sebelum pemanggilan ulang, dan pastikan nilainya makin mendekati kondisi itu.");
  } else if (/^'(kembali|putus|lanjut)' hanya boleh/.test(body)) {
    H.push("Perintah ini hanya berlaku di tempat tertentu: 'kembali' di dalam fungsi, 'putus' dan 'lanjut' di dalam perulangan.");
  } else if (/^nama parameter tidak valid/.test(body)) {
    H.push("Tulis parameter lengkap dengan kurung tutup: fungsi tambah(a, b)");
  } else if ((m = /^'([^']+)' (?:membutuhkan|menerima|tidak menerima|hanya menerima) /.exec(body))) {
    { const um = new RegExp("([A-Za-z_\\u00C0-\\u024F][\\w\\u00C0-\\u024F]*)\\s*\\.\\s*" + m[1].replace(/[^\w]/g, "") + "\\s*\\(").exec(code), us = findSig8(m[1], um && SIG8[um[1]] ? um[1] : null) || findMeth8(m[1]); if (us) H.push("Pemakaian: " + us); }
    H.push("Periksa tipe dan rentang nilai yang kamu berikan ke '" + m[1] + "'. Cek tipe dengan tipe(nilai).");
  } else if (/^kesalahan internal/.test(body)) {
    H.push("Ini kemungkinan bug di PleXity, bukan kesalahan programmu. Laporkan beserta kodenya di repo Termalk-X/plexity.");
  }
  if (/^(ekspresi tidak valid|daftar parameter|variabel '|.*belum ditutup)/.test(body)) {
    const fw = (/^\s*([A-Za-z_]+)/.exec(code) || [])[1];
    if (fw && ["def", "if", "elif", "else", "for", "foreach", "while", "return", "import", "class", "function", "func", "fn", "try", "except", "finally", "throw", "raise"].includes(fw) && !H.some((h) => h.startsWith("Di PleXity, '" + fw))) H.unshift("Sepertinya ini gaya bahasa lain: '" + fw + "' ditulis '" + ALIEN8[fw] + "' di PleXity.");
    if (/:\s*$/.test(code) || /pada ':'/.test(body)) H.push("PleXity tidak memakai ':' di akhir baris. Cukup menjorokkan isi blok di bawahnya, misalnya:\n      jika x > 3\n          tulis \"besar\"");
  }
  if (/^daftar parameter belum ditutup/.test(body)) { const pm = /\(([^)]*)\)?/.exec(code); if (pm && /[\w\u00C0-\u024F]\s+[\w\u00C0-\u024F]/.test(pm[1])) H.unshift("Pisahkan parameter dengan koma: fungsi tambah(a, b)"); }
  H.kode = ln && H.length ? (kodeLine !== null ? kodeLine : line.trim()) : "";
  H.fix = fix && ln ? { baris: fix.baris || ln, lama: fix.lama !== undefined ? fix.lama : line, baru: fix.baru, label: fix.label + (/\bbaris \d+/.test(fix.label) ? "" : " (baris " + ln + ")") } : null;
  return H;
}

/* ---------- 8.2 FG5: periksa kode (peringatan, bukan galat) ---------- */
function noComment8(s) { let q = null; for (let i = 0; i < s.length; i++) { const c = s[i]; if (q) { if (c === "\\") { i++; continue; } if (c === q) q = null; } else if (c === '"' || c === "'") q = c; else if (c === "#") return s.slice(0, i); } return s; }
function periksa8(source) {
  const W = [], lines = source.split("\n"), mk = lines.map(mask8), nc = lines.map(noComment8), ind = (s) => (s.match(/^[ \t]*/) || [""])[0].length;
  const add = (baris, pesan) => W.push({ baris, pesan });
  const it = new Interpreter({ io: {} }), mods = {}, globalsN = new Set();
  for (const [k, v] of it.globals.values) if (typeof v === "function") { globalsN.add(k); if (v.$ns) mods[k] = Object.keys(v.$ns); }
  const kwAll = new Set(Object.keys(KEYWORD_DOCS).concat(Object.keys(SOFT_DOCS).filter((k) => !k.includes(" "))));
  const idRe = /[A-Za-z_\u00C0-\u024F][\w\u00C0-\u024F]*/g, cnt = new Map();
  for (const l of nc) for (const x of (l.match(idRe) || [])) cnt.set(x, (cnt.get(x) || 0) + 1);
  const mNames = new Set(); for (const k of Object.keys(it.methods)) for (const nm of Object.keys(it.methods[k])) mNames.add(nm);
  const defs = new Map();
  lines.forEach((l, i) => { const m = /^\s*([A-Za-z_\u00C0-\u024F][\w\u00C0-\u024F]*)\s*=(?!=)/.exec(mk[i]); if (m && !kwAll.has(m[1]) && !defs.has(m[1])) defs.set(m[1], i + 1); });
  for (const [x, ln] of defs) {
    if (x.startsWith("_")) continue;
    if (cnt.get(x) === 1) add(ln, "Variabel '" + x + "' dibuat tetapi tidak pernah dipakai. Hapus, atau pakai nilainya.");
    else if (mods[x] && mods[x].some((f) => !mNames.has(f))) { const re = new RegExp("(^|[^\\w.])" + x + "\\s*\\.\\s*(" + mods[x].filter((f) => !mNames.has(f)).join("|") + ")\\b"); const j = mk.findIndex((l, i) => i + 1 > ln && re.test(l)); if (j >= 0) add(ln, "Variabel '" + x + "' menimpa modul '" + x + "', jadi pemanggilan modul di baris " + (j + 1) + " tidak akan jalan. Pakai nama lain."); }
    else if (globalsN.has(x) && !/=>|\blambda\b/.test(mk[ln - 1])) { const re = new RegExp("(^|[^\\w.])" + x + "\\s*\\("); const j = mk.findIndex((l, i) => i + 1 > ln && re.test(l)); if (j >= 0) add(ln, "Variabel '" + x + "' menimpa fungsi bawaan '" + x + "' yang dipanggil di baris " + (j + 1) + ". Pakai nama lain."); }
  }
  const fdef = new Map();
  lines.forEach((l, i) => {
    const t = mk[i].trim(), fw = (/^[A-Za-z_\u00C0-\u024F][\w\u00C0-\u024F]*/.exec(t) || [""])[0];
    if (t && !kwAll.has(fw) && /^[A-Za-z_\u00C0-\u024F][\w\u00C0-\u024F.\[\]]*\s*==[^=]/.test(t)) add(i + 1, "Baris ini membandingkan tetapi hasilnya tidak dipakai. Kalau maksudmu mengisi variabel, pakai satu '='.");
    if (/^(kembali|putus|lanjut|lempar)\b/.test(t) && !/[{]\s*$/.test(t)) {
      let j = i + 1; while (j < lines.length && (!mk[j].trim())) j++;
      if (j < lines.length) { const tj = mk[j].trim(); if (ind(lines[j]) === ind(l) && !/^(\}|lain\b|ataujika\b|tangkap\b|akhirnya\b|sukses\b|kasus\b|bawaan\b|akhir\b)/.test(tj)) add(j + 1, "Baris ini tidak akan pernah dijalankan karena '" + t.split(/\s/)[0] + "' di baris " + (i + 1) + ".") }
    }
    if (/^selama\s+benar\s*$/.test(t)) {
      let j = i + 1, body = [];
      while (j < lines.length && (!mk[j].trim() || ind(lines[j]) > ind(l))) { body.push(mk[j]); j++; }
      if (body.length && !body.some((b) => /\b(putus|kembali|keluar|lempar)\b/.test(b))) add(i + 1, "Perulangan 'selama benar' tidak punya 'putus' atau 'kembali' di dalamnya, jadi tidak akan berhenti.");
    }
    if (!/\bcoba\b/.test(source) && /[\/%]\s*0(?![\d.])/.test(mk[i])) add(i + 1, "Pembagian dengan 0 akan menyebabkan galat.");
    const fm = /^(fungsi)\s+([A-Za-z_\u00C0-\u024F][\w\u00C0-\u024F]*)/.exec(l);
    if (fm && ind(l) === 0) { if (fdef.has(fm[2])) add(i + 1, "Fungsi '" + fm[2] + "' sudah didefinisikan di baris " + fdef.get(fm[2]) + ". Definisi ini menimpanya."); else fdef.set(fm[2], i + 1); }
  });
  let tab = 0, sp = 0;
  lines.forEach((l, i) => { const w = (/^[ \t]*/.exec(l) || [""])[0]; if (!w || !l.trim()) return; if (w.includes("\t") && w.includes(" ")) add(i + 1, "Indentasi baris ini mencampur tab dan spasi."); else if (w.includes("\t")) { if (!tab) tab = i + 1; } else if (!sp) sp = i + 1; });
  if (tab && sp) add(Math.max(tab, sp), "Indentasi memakai tab (baris " + tab + ") dan spasi (baris " + sp + ") sekaligus. Pilih salah satu.");
  W.sort((a, b) => a.baris - b.baris);
  return W;
}


// ---------------- Tinyurz (.tyz): bahasa skrip web mungil, dikompilasi ke PleXity ----------------
const TYZ_VERSI = "0.5";
function tyzSplit(s) {
  const out = []; let i = 0, cur = "";
  const flush = () => { if (cur) { out.push({ t: "c", v: cur }); cur = ""; } };
  while (i < s.length) {
    const ch = s[i];
    if (ch === "#") { flush(); out.push({ t: "k", v: s.slice(i) }); return out; }
    if (ch === "\"" || ch === "'") {
      const raw = /(^|[^\w])[rR]$/.test(cur); let j = i + 1;
      while (j < s.length && s[j] !== ch) { if (!raw && s[j] === "\\") j++; j++; }
      flush(); out.push({ t: "s", v: s.slice(i, Math.min(j + 1, s.length)) }); i = Math.min(j + 1, s.length); continue;
    }
    cur += ch; i++;
  }
  flush(); return out;
}
function tyzSc(src) {
  const lines = String(src).replace(/\r\n?/g, "\n").split("\n"), out = []; let triple = null;
  const SEL = "\u0001([#.][\\w-]+)\u0001";
  const CMD = { isi: ["isi", true], atur: ["nilai", true], html: ["atur_html", true], tambah: ["tambah", true], tampil: ["tampilkan", false], sembunyi: ["sembunyikan", false], fokus: ["fokus", false], gulir: ["gulir", false], beri_kelas: ["tambah_kelas", true], cabut_kelas: ["hapus_kelas", true], ganti_kelas: ["ganti_kelas", true], buang: ["hapus", false], kosongkan: ["kosongkan", false] };
  const EVT = ["klik", "dobel_klik", "ketik", "ubah", "kirim", "tekan", "lepas", "masuk", "keluar", "fokus", "kabur"];
  const cnt = (s, t) => s.split(t).length - 1;
  for (let n = 0; n < lines.length; n++) {
    const raw = lines[n], ln = n + 1;
    if (triple !== null) { out.push(raw); if (cnt(raw, triple) % 2 === 1) triple = null; continue; }
    const ind = (raw.match(/^[ \t]*/) || [""])[0], body = raw.slice(ind.length);
    if (!body || body[0] === "#") { out.push(raw); continue; }
    const tq = /("{3}|'{3})/.exec(body); if (tq && cnt(body, tq[1]) % 2 === 1) { triple = tq[1]; out.push(raw); continue; }
    const seg = tyzSplit(body); let code = "", tail = "";
    for (const p of seg) { if (p.t === "c") code += p.v.replace(/(^|[^\w@])@(\.?[A-Za-z_][\w-]*)/g, (m, pre, id) => pre + "\u0001" + (id[0] === "." ? id : "#" + id) + "\u0001"); else if (p.t === "s") code += p.v; else tail = " " + p.v; }
    let c = code.replace(/\s+$/, ""), m;
    if (/^(layani|simpan_ke|tambah_ke|pakai)\b/.test(c)) throw new PlexityError("TinyurzScript tidak punya '" + c.split(/\s/)[0] + "'. Itu perintah Tinyurz mandiri; tulis #!/Tinyurz di baris pertama.", ln);
    tyzInti(c.replace(/\u0001/g, "@"), ln);
    if ((m = new RegExp("^saat\\s+([A-Za-z_]+)\\s+" + SEL + "\\s*:?$").exec(c))) {
      if (!EVT.includes(m[1])) throw new PlexityError("Tinyurz: kejadian '" + m[1] + "' tidak dikenal setelah 'saat'. Pilihan: " + EVT.join(", ") + ".", ln);
      c = "ketika " + m[1] + " \"" + m[2] + "\"";
    } else if ((m = /^(tiap|nanti)\s+([0-9]+(?:\.[0-9]+)?)\s+(detik|milidetik)\s*:?$/.exec(c))) {
      const ms = Math.round(parseFloat(m[2]) * (m[3] === "detik" ? 1000 : 1)); if (m[1] === "tiap" && ms < 50) throw new PlexityError("Tinyurz: 'tiap' membutuhkan jeda minimal 50 milidetik.", ln);
      c = "ketika " + (m[1] === "tiap" ? "setiap " : "setelah ") + ms;
    } else if ((m = /^(ingat)\s+([A-Za-z_]\w*)(?:\s*=\s*(.+))?$/.exec(c))) {
      c = m[2] + " = dom.muat(\"" + m[2] + "\"" + (m[3] ? ", " + m[3] : "") + ")";
    } else if ((m = /^simpan\s+([A-Za-z_]\w*)$/.exec(c))) {
      c = "dom.simpan(\"" + m[1] + "\", " + m[1] + ")";
    } else if ((m = new RegExp("^(" + Object.keys(CMD).join("|") + ")\\s+" + SEL + "(?:\\s+(.*))?$").exec(c))) {
      const [fn, needArg] = CMD[m[1]], arg = m[3] === undefined ? "" : m[3].trim();
      if (needArg && !arg) throw new PlexityError("Tinyurz: '" + m[1] + "' membutuhkan nilai setelah selektor, misalnya: " + m[1] + " @" + m[2].slice(1) + " \"teks\".", ln);
      if (!needArg && arg) throw new PlexityError("Tinyurz: '" + m[1] + "' tidak membutuhkan nilai tambahan.", ln);
      c = "dom." + fn + "(\"" + m[2] + "\"" + (arg ? ", " + arg : "") + ")";
    }
    c = c.replace(new RegExp("\\bnilai\\s+" + SEL, "g"), (mm, s2) => "dom.nilai(\"" + s2 + "\")").replace(new RegExp("\\bteks\\s+" + SEL, "g"), (mm, s2) => "dom.isi(\"" + s2 + "\")");
    c = c.replace(new RegExp(SEL, "g"), (mm, s2) => "\"" + s2 + "\"");
    out.push(ind + c + tail);
  }
  return out.join("\n");
}


const TYZ_DILARANG = { kelas: "kelas (pemrograman berorientasi objek)", turunan: "pewarisan kelas", hasilkan: "generator (hasilkan)", hasilkan_dari: "generator (hasilkan_dari)", serentak: "fungsi serentak", tunggu: "'tunggu'", dengan: "blok 'dengan'", tetap: "konstanta 'tetap' (pakai variabel biasa)", uji: "blok 'uji'", pastikan: "'pastikan' (pakai jika dan lempar)", akhirnya: "blok 'akhirnya'", sukses: "blok 'sukses'", hapuskan: "'hapuskan'", umum: "'umum' (tidak perlu: variabel luar ikut berubah otomatis)", luar: "'luar' (tidak perlu)", dari: "impor 'dari ... ambil'", ambil: "impor 'ambil'", pilih: "'pilih' (pakai jika dan lain jika)", kasus: "'kasus'", bawaan: "'bawaan'", akhir: "penutup 'akhir' (pakai indentasi)" };
const TYZ_INTI = ["tulis", "jika", "lain", "ataujika", "selama", "ulang", "sampai", "langkah", "untuk", "dalam", "putus", "lanjut", "fungsi", "kembali", "coba", "tangkap", "lempar", "lewati", "dan", "atau", "tidak", "bukan", "adalah", "benar", "salah", "kosong"];
const TYZ_MODUL = ["acak", "waktu", "tanggal", "matematika", "json"];
const TYZ_SEMUA_MODUL = new Set(["acak", "algoritma", "aljabar", "analisis", "bagan", "bilangan", "bit", "collxections", "csv", "decxmal", "deret", "difflxib", "ejaan", "ekstrak", "fisika", "functxools", "geometri", "graf", "grafik", "hash", "heapxq", "itertxools", "jam", "jelajah", "json", "kalender", "kasir", "kata", "kesehatan", "kode", "koleksi", "kompleks", "kura", "logika", "masak", "matematika", "matriks", "musik", "naskah", "numpxy", "palsu", "pandxas", "pecahan", "peladen", "peluang", "penanggalan", "pengaturan", "permainan", "peta", "pola", "rapi", "rapor", "regex", "rumus", "sandi", "satuan", "scipxy", "secrxets", "simulasi", "sistem", "situs", "sklxearn", "soket", "statistik", "struktur", "susunan", "sympxy", "tampil", "tanggal", "textxwrap", "timxeit", "tyz", "uang", "url", "uuid", "validasi", "vektor", "waktu", "warna", "web"]);
let TYZ_DIK = new Set();
function tyzDikenal(src) {
  const s = new Set(), t = String(src), add = (x) => { const n = String(x).replace(/^\*+/, "").replace(/=.*$/, "").trim(); if (/^[A-Za-z_]\w*$/.test(n)) s.add(n); };
  for (const m of t.matchAll(/(?:^|[^\w.])([A-Za-z_]\w*)\s*(?:\*\*|\/\/|[-+*\/%])?=(?!=)/gm)) s.add(m[1]);
  for (const m of t.matchAll(/\buntuk\s+([A-Za-z_]\w*(?:\s*,\s*[A-Za-z_]\w*)*)\s+dalam/g)) m[1].split(",").forEach(add);
  for (const m of t.matchAll(/\bfungsi\s+\w+\s*\(([^)]*)\)/g)) m[1].split(",").forEach(add);
  for (const m of t.matchAll(/\btangkap\s+([A-Za-z_]\w*)/g)) add(m[1]);
  return s;
}
function tyzModulCek(c, ln) {
  for (const p of tyzSplit(c)) {
    if (p.t !== "c") continue;
    const re = /(^|[^\w.@\u0001])([A-Za-z_]\w*)\s*\./g; let m;
    while ((m = re.exec(p.v))) {
      const nm = m[2];
      if (!TYZ_SEMUA_MODUL.has(nm) || TYZ_MODUL.includes(nm) || TYZ_DIK.has(nm)) continue;
      throw new PlexityError("Tinyurz tidak menyertakan modul '" + nm + "'. Modul Tinyurz hanya: " + TYZ_MODUL.join(", ") + ". Tinyurz sengaja dibuat mungil; untuk modul lain pakai PleXity (.pxy).", ln);
    }
  }
}
function tyzInti(c, ln) {
  tyzModulCek(c, ln);
  if (/(^|[^\w])lambda\b|=>/.test(c)) throw new PlexityError("Tinyurz tidak punya fungsi lambda. Tinyurz sengaja dibuat mungil; pakai 'fungsi' biasa, atau PleXity (.pxy) untuk fitur itu.", ln);
  const m = /^([A-Za-z_]\w*)/.exec(c); if (!m || !Object.prototype.hasOwnProperty.call(TYZ_DILARANG, m[1])) return;
  if (/^\s*[=(.,\[\]+\-*\/%]/.test(c.slice(m[1].length)) && m[1] !== "ambil") return;
  throw new PlexityError("Tinyurz tidak punya " + TYZ_DILARANG[m[1]] + ". Tinyurz sengaja dibuat mungil; untuk fitur itu pakai PleXity (.pxy).", ln);
}
function tyzShebang(s) {
  const m = /^(?:[ \t]*\r?\n)*[ \t]*#!(\/?)([A-Za-z]+)\b/.exec(s); if (!m) return null;
  const nm = m[2].toLowerCase(); if (nm === "tinyurzscript") return "sc"; if (nm === "tinyurz") return m[1] === "/" ? "mandiri" : "sc";
  return null;
}
function tyzMandiri(src) {
  const lines = String(src).replace(/\r\n?/g, "\n").split("\n"), out = [], routes = []; let triple = null, srv = null;
  const cnt = (s, t) => s.split(t).length - 1;
  const WEB = "Tinyurz mandiri tidak punya perintah halaman web. Itu fitur TinyurzScript: tulis #!/TinyurzScript di baris pertama.";
  const VERB = { ambil: "ambil", kirim: "kirim", ubah: "ubah", tambal: "tambal", hapus: "hapus" };
  for (let n = 0; n < lines.length; n++) {
    const raw = lines[n], ln = n + 1;
    if (triple !== null) { out.push(raw); if (cnt(raw, triple) % 2 === 1) triple = null; continue; }
    const ind = (raw.match(/^[ \t]*/) || [""])[0], body = raw.slice(ind.length);
    if (!body || body[0] === "#") { out.push(raw); continue; }
    const tq = /("{3}|'{3})/.exec(body); if (tq && cnt(body, tq[1]) % 2 === 1) { triple = tq[1]; out.push(raw); continue; }
    const seg = tyzSplit(body); let code = "", tail = "";
    for (const p of seg) { if (p.t === "c") code += p.v; else if (p.t === "s") code += p.v; else tail = " " + p.v; }
    let c = code.replace(/\s+$/, ""), m;
    if (/(^|[^\w@])@\.?[A-Za-z_]/.test(seg.filter((p) => p.t === "c").map((p) => p.v).join(" ")) || /^(saat\s+[A-Za-z_]+\s+@|tiap\s+[0-9]|nanti\s+[0-9]|ingat\s+[A-Za-z_]|simpan\s+[A-Za-z_]\w*$)/.test(c)) throw new PlexityError(WEB, ln);
    if (srv && body.length && ind.length <= srv.ind) srv = null;
    if (!(srv && /^(ambil|kirim|ubah|tambal|hapus)\s+["']/.test(c))) tyzInti(c, ln);
    if ((m = /^layani\s+([0-9]+)\s*:?$/.exec(c))) {
      if (routes.port !== undefined) throw new PlexityError("Tinyurz: hanya satu blok 'layani' per berkas.", ln);
      routes.port = parseInt(m[1], 10); if (routes.port < 1 || routes.port > 65535) throw new PlexityError("Tinyurz: port 'layani' harus 1 sampai 65535.", ln);
      srv = { ind: ind.length }; c = "jika benar";
    } else if (srv && (m = /^(ambil|kirim|ubah|tambal|hapus)\s+("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')\s*:?$/.exec(c))) {
      const nm = "__rute_" + (routes.length + 1); routes.push({ v: VERB[m[1]], path: m[2], nm });
      c = "fungsi " + nm + "(p, parameter = p[\"parameter\"], kueri = p[\"kueri\"], data = p[\"json\"], formulir = p[\"formulir\"])";
    } else if (!srv && /^(ambil|kirim|ubah|tambal|hapus)\s+["']/.test(c) && !/^ambil\s/.test(c)) {
      throw new PlexityError("Tinyurz: rute '" + c.split(/\s/)[0] + "' hanya boleh di dalam blok 'layani PORT'.", ln);
    } else if ((m = /^pakai\s+("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')\s+([A-Za-z_]\w*(?:\s*,\s*[A-Za-z_]\w*)*)$/.exec(c))) {
      if (!/\.tyz["']$/i.test(m[1])) throw new PlexityError("Tinyurz: 'pakai' hanya memuat berkas .tyz.", ln);
      c = "dari " + m[1] + " ambil " + m[2];
    } else if (/^pakai\b/.test(c)) {
      throw new PlexityError("Tinyurz: 'pakai' berbentuk: pakai \"alat.tyz\" nama1, nama2.", ln);
    } else if ((m = /^cetak\s+(?![(=,])(.+)$/.exec(c))) { c = "tulis " + m[1]; }
    else if ((m = /^(simpan_ke|tambah_ke)\s+("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|[A-Za-z_]\w*)\s+(.+)$/.exec(c))) { c = (m[1] === "simpan_ke" ? "tulis_file(" : "tambah_file(") + m[2] + ", " + m[3] + ")"; }
    else if (/^(simpan_ke|tambah_ke)\b/.test(c)) throw new PlexityError("Tinyurz: '" + c.split(/\s/)[0] + "' berbentuk: " + c.split(/\s/)[0] + " \"berkas.txt\" isi.", ln);
    c = c.split(/("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')/).map((x, i) => (i % 2 ? x : x.replace(/\btanya\(/g, "masukan(").replace(/\bbaca\(/g, "baca_file(").replace(/\bada\(/g, "ada_file("))).join("");
    out.push(ind + c + tail);
  }
  if (routes.port !== undefined) {
    out.push("__peladen = peladen.buat()");
    for (const r of routes) out.push("peladen." + r.v + "(__peladen, " + r.path + ", " + r.nm + ")");
    out.push("peladen.jalankan(__peladen, " + routes.port + ")");
  }
  return out.join("\n");
}
function tyzJenis(src, opts) {
  const sh = tyzShebang(String(src)), b = opts && opts.bahasa;
  if (b === "tyzsc") { if (sh === "mandiri") throw new PlexityError("Skrip ini Tinyurz mandiri (#!/Tinyurz) dan tidak bisa dipasang di halaman web. Ganti baris pertama menjadi #!/TinyurzScript.", 1); return "sc"; }
  if (sh) return sh;
  if (b === "tyz") return "mandiri";
  return null;
}
function tyzKompilasi(src, jenis) {
  const s = String(src), sh = tyzShebang(s);
  if (jenis === "sc" && sh === "mandiri") throw new PlexityError("Skrip ini Tinyurz mandiri (#!/Tinyurz) dan tidak bisa dipasang di halaman web. Ganti baris pertama menjadi #!/TinyurzScript.", 1);
  const j = jenis || sh || "sc";
  TYZ_DIK = tyzDikenal(s);
  return (j === "mandiri" ? tyzMandiri(s) : tyzSc(s)).replace(/^((?:[ \t]*\r?\n)*[ \t]*)#!/, "$1# !");
}
function tyzMaybe(src, opts) { const j = tyzJenis(src, opts); return j ? tyzKompilasi(src, j) : String(src); }

async function run(source, opts) {
  try { source = tyzMaybe(source, opts); } catch (e) { if (e instanceof PlexityError) return { code: 1, error: e.message }; throw e; }
  const interp = new Interpreter(opts);
  const fail = (e) => {
    let msg = e.message, help = [], jejak = [];
    if (!opts || opts.bantuan !== false) {
      try { help = buildHelp(source, msg, interp); } catch (_) { help = []; }
      if (e.jejak) {
        const J = e.jejak, fr = (f) => "di fungsi '" + f.nama + "'" + (f.baris ? " (dipanggil dari baris " + f.baris + ")" : " (dipanggil dari fungsi bawaan)");
        jejak = J.n <= 6 ? J.depan.concat(J.akhir.filter((x) => !J.depan.includes(x))).map(fr) : J.depan.map(fr).concat(["... " + (J.n - 6) + " pemanggilan lainnya ..."], J.akhir.map(fr));
      }
      if (help.length && /^(variabel '|tipe \S+ tidak punya metode|modul tidak punya)/.test(msg.replace(/^Baris \d+: /, ""))) msg = msg.replace(/\sMaksudmu '[^']*'\?/, "");
      if (help.length && help.kode) msg += "\n  | " + help.kode;
      if (jejak.length) msg += "\n\nJejak panggilan:\n" + jejak.map((h) => "  - " + h).join("\n");
      if (help.length) msg += "\n\nSaran:\n" + help.map((h) => "  - " + h).join("\n");
    }
    return { code: 1, error: msg, bantuan: help, galat: e.message, jejak, perbaikan: help.fix || null };
  };

  let statements;
  try { statements = parse(source); }
  catch (e) { if (e instanceof PlexityError) return fail(e); throw e; }
  try { await interp.run(statements); return { code: 0 }; }
  catch (e) {
    if (e instanceof PlexityError) return fail(e);
    if (e instanceof ExitSignal) return { code: e.code };
    if (e instanceof StopSignal) return { code: 130, stopped: true };
    if (e instanceof ReturnSignal) return fail(new PlexityError("'kembali' hanya boleh digunakan di dalam fungsi."));
    if (e instanceof BreakSignal) return fail(new PlexityError("'putus' hanya boleh digunakan di dalam perulangan."));
    if (e instanceof ContinueSignal) return fail(new PlexityError("'lanjut' hanya boleh digunakan di dalam perulangan."));
    if (e instanceof RangeError && /call stack/i.test(e.message)) return fail(new PlexityError("rekursi terlalu dalam."));
    return fail(new PlexityError("kesalahan internal: " + ((e && e.message) || e)));
  }
  finally { interp.flushPending(); }
}

function meta() {
  const it = new Interpreter({ io: {} });
  const methods = {};
  for (const kind of ["daftar", "teks", "angka", "kamus", "any"]) {
    for (const n of Object.keys(it.methods[kind])) (methods[n] = methods[n] || []).push(kind === "any" ? "semua" : kind);
  }
  const consts = ["benar", "salah", "kosong"];
  const builtins = [];
  for (const [k, v] of it.globals.values) if (typeof v === "function") builtins.push(k);
  builtins.sort();
  builtins.push("pi", "argumen");
  return {
    keywords: Object.keys(KEYWORD_DOCS).filter((k) => !consts.includes(k)).concat(Object.keys(SOFT_DOCS).filter((k) => !k.includes(" "))),
    consts, builtins, methods, docs: Object.assign({}, KEYWORD_DOCS, SOFT_DOCS),
    methodsByKind: ["daftar", "teks", "angka", "kamus", "any"].map((k) => [k, Object.keys(it.methods[k]).sort()]),
  };
}

function helpText() {
  const m = meta(), L = [];
  L.push("PleXity " + VERSION + " - bahasa pemrograman sederhana (.pxy)", "", "Kata kunci:");
  for (const k of Object.keys(KEYWORD_DOCS)) L.push("  " + k.padEnd(8) + " " + KEYWORD_DOCS[k]);
  L.push("", "Kata kunci lunak (bisa tetap jadi nama variabel):");
  for (const k of Object.keys(SOFT_DOCS)) L.push("  " + k.padEnd(13) + " " + SOFT_DOCS[k]);
  L.push("", "Operator: + - * / // % **  == != < <= > >=  dalam  dan atau tidak  = += -= *= /= %=");
  L.push('Teks: "Halo {nama}" (interpolasi), \\{ untuk kurung biasa, \'...\' juga boleh');
  L.push('Kamus: {nama: "Alkha", umur: 17}  ->  data.nama atau data["nama"]');
  L.push("Potongan: daftar[1:3], teks[:4]", "", 'Metode (contoh: daftar.dorong(5), "abc".besar()):');
  for (const [kind, names] of m.methodsByKind) L.push(" [" + (kind === "any" ? "semua tipe" : kind) + "] " + names.join(", "));
  L.push("", "Fungsi bawaan: " + m.builtins.join(", "));
  return L.join("\n");
}

const api = { VERSION, PlexityError, Lexer, Parser, Interpreter, run, check, meta, helpText, toText, KEYWORD_DOCS, periksa(source) { return periksa8(tyzMaybe(source)); }, tyz: tyzKompilasi, TYZ_INTI, TYZ_MODUL, tyzBerkas: (s) => tyzKompilasi(s, tyzShebang(String(s)) ? undefined : "mandiri"), TYZ_VERSI, explain(source, message) { return buildHelp(source, message, new Interpreter({ io: {} })); } };
return api;
})()

window.PlexityCore = PlexityCore;
(function () {
  var box = null;
  function tampilGalat(msg) {
    if (!box) { box = document.createElement("pre"); box.className = "plx-galat"; box.style.cssText = "white-space:pre-wrap;background:#fee2e2;color:#7f1d1d;border:1px solid #fca5a5;border-radius:8px;padding:10px;margin:12px 0;font:13px/1.4 ui-monospace,Menlo,Consolas,monospace"; document.body.appendChild(box); }
    box.textContent += "PleXity Error: " + msg + "\n";
  }
  var io = {
    print: function (s) { var el = document.getElementById("keluaran"); if (el) el.textContent += String(s) + "\n"; else if (window.console) console.log(String(s)); },
    input: function (p) { var v = window.prompt ? window.prompt(p || "") : ""; return Promise.resolve(v === null ? "" : v); },
    stopped: function () { return false; },
    resolve: function (b, p) { return p; },
    dirname: function () { return ""; },
    readFile: function (p) { return fetch(p).then(function (r) { if (!r.ok) throw new Error("tidak ditemukan"); return r.text(); }); },
    writeFile: function () { return Promise.reject(new Error("menulis berkas tidak tersedia di halaman web")); },
    appendFile: function () { return Promise.reject(new Error("menulis berkas tidak tersedia di halaman web")); },
    exists: function (p) { return fetch(p).then(function (r) { return r.ok; }, function () { return false; }); }
  };
  function muatProgram(el) {
    var src = el.getAttribute("src");
    if (src && !el.textContent.trim()) return fetch(src).then(function (r) { if (!r.ok) throw new Error("program " + src + " tidak ditemukan"); return r.text(); });
    return Promise.resolve(el.textContent);
  }
  function mulai() {
    var daftar = Array.prototype.slice.call(document.querySelectorAll('script[type="text/plexity"],script[type="text/tinyurz"]')), rantai = Promise.resolve();
    daftar.forEach(function (el) {
      rantai = rantai.then(function () { return muatProgram(el); }).then(function (kode) {
        return PlexityCore.run(kode, { io: io, baseDir: "", argv: [], bahasa: el.getAttribute("type") === "text/tinyurz" ? "tyzsc" : "", host: { dom: document, galat: tampilGalat } });
      }).then(function (r) { if (r && r.error) tampilGalat(r.error); }).catch(function (e) { tampilGalat(e && e.message || String(e)); });
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mulai); else mulai();
})();
