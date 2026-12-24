// Saca una imagen de muestra de cada estilo de Flick que va en este PC, para elegir viendo y no por número.
// Usa el ejemplo que trae cada estilo. Se queda en _life-os\flick-muestras, dentro de tu carpeta de contenido: es material de Flick, para tu uso.
// Los que no tienen modo de muestra hacen su vídeo de ejemplo entero: son minutos por estilo.
// npx tsx scripts/muestras-flick.ts [cuántos] [rapidas | enteros]
import { execFile } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { constants, setPriority } from "node:os";
import { basename, dirname, join } from "node:path";
import { R } from "../server/config.ts";
import { catalogo } from "../server/flick.ts";
import { repartir } from "../server/voz.ts";
setPriority(constants.priority.PRIORITY_BELOW_NORMAL); // en segundo plano: no estorba a quien usa el PC
for (const k of Object.keys(process.env)) if (/(_KEY|_TOKEN|_SECRET)$/i.test(k)) delete process.env[k]; // nada de esto puede gastar
const destino = process.env.MUESTRAS ?? join(R.datos, "flick-muestras"), py = join(R.flick, "env", "Scripts", "python.exe"), estilos = join(R.flick, "app", "styles"), tmp = join(R.datos, "flick-muestras-tmp"); mkdirSync(destino, { recursive: true });
const corre = (cmd: string, a: string[], cwd: string, ms: number) => new Promise<string>((ok, mal) => execFile(cmd, a, { cwd, timeout: ms, windowsHide: true, maxBuffer: 2e7, env: { ...process.env, FLICK_HOME: R.flick, PYTHONUTF8: "1", FLICK_MEM_MIN_GB: "1.5", OPENBLAS_NUM_THREADS: "2", OMP_NUM_THREADS: "4" } }, (e, s, r) => (e ? mal(new Error((s + r).trim().slice(-160) || e.message)) : ok(s))));
const fotos = (d: string): string[] => existsSync(d) ? readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? fotos(join(d, e.name)) : /\.(jpe?g|png)$/i.test(e.name) ? [join(d, e.name)] : []) : [];
let bien = 0, mal = 0; const rapidas = process.argv[3] === "rapidas", enteros = process.argv[3] === "enteros", cola = catalogo().filter((x) => !x.grafica && !existsSync(join(destino, `${x.id}.jpg`))).slice(0, Number(process.argv[2] ?? 999));
const matar = (pid?: number) => pid && execFile("taskkill", ["/PID", String(pid), "/T", "/F"], { windowsHide: true }, () => {});
/** El vídeo de ejemplo entero, con la misma orden que usa Flick: para los estilos que no saben sacar solo unas fotos. */
const entero = (d: string, o: string, ms: number) => new Promise<string>((ok) => { mkdirSync(o, { recursive: true }); const h = execFile(py, ["-I", join(R.flick, "app", "lib", "una_orden.py"), d, "", o], { cwd: d, windowsHide: true, maxBuffer: 5e7, env: { ...process.env, FLICK_HOME: R.flick, FLICK_OUT: o, PYTHONUTF8: "1", FLICK_MEM_MIN_GB: "1.5", OPENBLAS_NUM_THREADS: "2", OMP_NUM_THREADS: "4" } }, (e, s, r) => { clearTimeout(t); ok(e ? (s + r).trim().slice(-260) || e.message : ""); }), t = setTimeout(() => matar(h.pid), ms); });
const busca = (d: string, re: RegExp, desde: number): string[] => existsSync(d) ? readdirSync(d, { withFileTypes: true }).flatMap((e) => { const f = join(d, e.name); return e.isDirectory() ? busca(f, re, desde) : re.test(e.name) && statSync(f).mtimeMs >= desde ? [f] : []; }) : [];
const mayor = (xs: string[]) => xs.sort((a, b) => statSync(b).size - statSync(a).size)[0];
/** Para una foto no hace falta grabar la voz: silencio, con el tiempo repartido entre las palabras. */
async function vozMuda(p: string) {
  const g = join(p, "guion.json"); if (!existsSync(g) || existsSync(join(p, "voz.wav"))) return; const fs = (JSON.parse(readFileSync(g, "utf8").replace(/^\uFEFF/, "")) as { frases?: (string | Record<string, string>)[] }).frases; if (!Array.isArray(fs)) return;
  let t = 0.15; const frases = fs.map((f, n) => {
    const bruto = (typeof f === "string" ? f : String(f.voz ?? f.texto ?? f.text ?? "")).split(/\s+/).filter(Boolean), palabras = bruto.filter((x) => x !== "|"), cortes: number[] = []; let k = 0; for (const x of bruto) if (x === "|") cortes.push(k - 1); else k++;
    const texto = palabras.join(" "), ini = t, fin = ini + Math.max(0.8, palabras.length * 0.36); t = fin + 0.22; return { n, texto, cortes, clave: typeof f === "string" ? "" : f.clave ?? "", gancho: typeof f !== "string" && !!f.gancho, ini, fin, palabras: repartir(texto, ini, fin) };
  });
  if (frases.some((f) => !f.texto)) return; await corre("ffmpeg", ["-y", "-v", "error", "-f", "lavfi", "-i", "anullsrc=r=24000:cl=mono", "-t", String(t + 0.3), join(p, "voz.wav")], p, 20_000); const v = JSON.stringify({ duracion: Number((t + 0.3).toFixed(3)), frases }); writeFileSync(join(p, "voz.json"), v); writeFileSync(join(p, "voz.js"), `window.VOZ = ${v};\n`); writeFileSync(join(p, ".alineada"), "ok");
}
const una = async (e: (typeof cola)[number]) => {
  const d = join(estilos, e.id), j = JSON.parse(readFileSync(join(d, "style.json"), "utf8")) as { programa: { carpeta?: string; entrada?: string; ejemplo?: string | null; usa_proyecto?: boolean } }, casa = join(estilos, j.programa.carpeta ?? e.id), prog = join(casa, j.programa.entrada ?? "make_reel.py"), ej = j.programa.ejemplo ? join(estilos, j.programa.ejemplo) : "", codigo = existsSync(prog) ? readFileSync(prog, "utf8") : "";
  const t = join(tmp, String(e.num)), p = join(t, basename(ej || "x")), o = join(t, "salida"), guarda = (f: string) => corre("ffmpeg", ["-y", "-v", "error", "-i", f, "-vf", "scale=540:-2", "-q:v", "4", join(destino, `${e.id}.jpg`)], casa, 20_000); rmSync(t, { recursive: true, force: true });
  try {
    if (!enteros && ej && existsSync(ej) && /"--muestras"|reel_base/.test(codigo)) try { cpSync(ej, p, { recursive: true }); await vozMuda(p); await corre(py, ["-I", prog, p, "--salida", o, "--muestras", "3,6,9"], casa, 420_000); const f = mayor(fotos(o)); if (!f) throw new Error("sin imagen"); await guarda(f); bien++; return console.log(`✔ ${e.num} ${e.nombre}`); } catch (x) { console.log(`  ${e.num} ${e.id}, muestra: ${(x as Error).message.replace(/\s+/g, " ")}`); }
    if (rapidas) { mal++; return console.log(`– ${e.num} ${e.id}: hay que hacer su vídeo`); }
    const desde = Date.now(), video = (x: string) => mayor(busca(x, /\.(mp4|mov|webm)$/i, desde)) ?? (j.programa.usa_proyecto === false ? mayor(busca(casa, /\.(mp4|mov|webm)$/i, desde)) : undefined); let v: string | undefined, fallo = "";
    if (ej && existsSync(ej)) { const m = join(t, "muda"), q = join(m, basename(ej)); cpSync(ej, q, { recursive: true }); await vozMuda(q); fallo = await entero(d, m, 20 * 60_000); v = video(m); } // primero sin grabar la voz: es lo que más tarda
    if (!v) { const o2 = join(t, "entero"); fallo = await entero(d, o2, 30 * 60_000); v = video(o2); } if (!v) throw new Error(fallo || "no deja vídeo");
    const s = Number(await corre("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", v], casa, 20_000)), xs: string[] = []; for (const k of [0.25, 0.45, 0.65]) { const f = join(t, `f${k}.jpg`); await corre("ffmpeg", ["-y", "-v", "error", "-ss", String(s * k), "-i", v, "-frames:v", "1", "-q:v", "3", f], casa, 30_000); if (existsSync(f)) xs.push(f); }
    await guarda(mayor(xs)!); bien++; console.log(`✔ ${e.num} ${e.nombre} (de su vídeo)`);
  } catch (x) { mal++; console.log(`✘ ${e.num} ${e.id}: ${(x as Error).message.replace(/\s+/g, " ")}`); } finally { try { rmSync(t, { recursive: true, force: true }); } catch { /* Windows aún lo suelta */ } }
};
/** Lo tuyo va antes: mientras la app esté haciendo algo, las fotos esperan. */
const libre = async () => { for (;;) { try { const r = (await (await fetch("http://127.0.0.1:4700/api/salud", { signal: AbortSignal.timeout(3000) })).json()) as { ocupada?: boolean }; if (!r.ocupada) return; } catch { return; } await new Promise((r) => setTimeout(r, 15_000)); } };
await Promise.all([0, 1].map(async () => { for (let e; (await libre(), (e = cola.shift())); ) await una(e); }));
rmSync(tmp, { recursive: true, force: true }); console.log(`${bien} muestras nuevas, ${mal} sin sacar`);
