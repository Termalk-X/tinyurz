#!/usr/bin/env node
"use strict";
/* Pelari Tinyurz 2.0 (mandiri, tanpa PleXity). Pemakaian: node tinyurz.js berkas.tyz [argumen] */
const fs = require("fs"), path = require("path"), http = require("http");
const T = require("./tinyurz-mesin.js");
const USAGE = "Tinyurz " + T.VERSI + " (mesin mandiri)\n\nPemakaian:\n  tinyurz berkas.tyz [argumen...]   jalankan program Tinyurz\n  tinyurz repl                      konsol interaktif\n  tinyurz --cek berkas.tyz          periksa sintaks saja\n  tinyurz --versi                   tampilkan versi\n\nBaris pertama berkas: #!/Tinyurz (mandiri) atau #!/TinyurzScript (skrip halaman web, dijalankan di peramban).\nTanpa baris itu, berkas .tyz dijalankan sebagai Tinyurz mandiri.";
const args = process.argv.slice(2);
if (!args.length || args[0] === "--bantuan" || args[0] === "-h") { console.log(USAGE); process.exit(args.length ? 0 : 1); }
if (args[0] === "--versi" || args[0] === "-v") { console.log("Tinyurz " + T.VERSI); process.exit(0); }
function bacaBaris(prompt) {
  if (prompt) process.stdout.write(prompt);
  const buf = Buffer.alloc(1); let s = "";
  for (;;) { let n; try { n = fs.readSync(0, buf, 0, 1, null); } catch (e) { if (e.code === "EAGAIN") continue; if (e.code === "EOF") break; throw e; } if (n === 0) break; const c = buf.toString("utf8"); if (c === "\n") break; if (c !== "\r") s += c; }
  return s;
}
const tidur = (ms) => { try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); } catch (e) { const t = Date.now() + ms; while (Date.now() < t); } };
function buatHost(dasar, argv) {
  return {
    print: (s) => process.stdout.write(String(s) + "\n"), input: bacaBaris, sleep: tidur, argv, http,
    resolve: (p) => path.resolve(dasar, p), readFile: (p) => fs.readFileSync(p, "utf8"), exists: (p) => fs.existsSync(p),
    writeFile: (p, t) => fs.writeFileSync(p, t), appendFile: (p, t) => fs.appendFileSync(p, t),
    galat: (m) => console.error("Tinyurz Error: " + m), stopped: () => false,
  };
}
if (args[0] === "repl") {
  const host = buatHost(process.cwd(), []); const s = T.sesi(host);
  console.log("Tinyurz " + T.VERSI + " REPL. Ketik .bantuan untuk bantuan, .keluar untuk keluar.");
  const BLOK = /^\s*(jika|lain|ataujika|selama|ulang|untuk|fungsi|coba|tangkap)\b/;
  for (;;) {
    process.stdout.write("> "); const buf = Buffer.alloc(1); let b = "", eof = false;
    for (;;) { let n; try { n = fs.readSync(0, buf, 0, 1, null); } catch (e) { if (e.code === "EAGAIN") continue; eof = true; break; } if (n === 0) { eof = true; break; } const c = buf.toString("utf8"); if (c === "\n") break; if (c !== "\r") b += c; }
    if (eof && !b) { console.log(""); break; }
    if (b.trim() === ".keluar") break;
    if (b.trim() === ".bantuan") { console.log("  .keluar   keluar\n  .reset    hapus semua variabel\nBlok (jika, fungsi, untuk ...) diakhiri baris kosong."); continue; }
    if (b.trim() === ".reset") { s.reset(); console.log("Variabel dihapus."); continue; }
    if (!b.trim()) continue;
    let src = b;
    if (BLOK.test(b) || /[{(\[,]\s*$/.test(b)) { for (;;) { process.stdout.write("... "); const l = bacaBaris(""); if (!l.trim()) break; src += "\n" + l; } }
    const r = s.eval(src);
    if (!r.ok) console.log("Tinyurz Error: " + r.error); else if (r.ada) console.log(T.teks(r.nilai)); else if (r.keluar !== undefined) break;
  }
  process.exit(0);
}
let cek = false; if (args[0] === "--cek") { cek = true; args.shift(); }
if (!args.length) { console.error("Sebutkan berkas .tyz yang ingin dijalankan."); process.exit(1); }
const file = path.resolve(args[0]); let kode;
try { kode = fs.readFileSync(file, "utf8"); } catch (e) { console.error("Tidak bisa membaca berkas: " + args[0]); process.exit(1); }
if (cek) { const e = T.periksa(kode); if (e) { console.error("Tinyurz Error: " + e); process.exit(1); } console.log("Sintaks valid."); process.exit(0); }
if (T.shebang(kode) === "sc") { console.error("Tinyurz Error: berkas ini TinyurzScript (#!/TinyurzScript) dan hanya berjalan di halaman web. Pakai <script type=\"text/tinyurz\" src=\"" + args[0] + "\"> dengan tinyurz-mesin.js."); process.exit(1); }
const r = T.jalankan(kode, Object.assign(buatHost(path.dirname(file), args.slice(1)), { jenis: "mandiri" }));
if (r.error) { console.error("Tinyurz Error: " + r.error); process.exitCode = 1; } else if (r.code) process.exitCode = r.code;
