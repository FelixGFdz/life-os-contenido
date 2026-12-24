// npm run verificar — comprueba que la app funciona, en una bóveda aparte. No toca tus datos ni gasta.
import { spawn } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright";
import { R } from "../server/config.ts";
import { abrirBanco, enTaller, pantallas, puertas, recorrido, semana, ventas } from "./recorrido.ts";

const orden = (cmd: string, args: string[]) => new Promise<{ c: number; s: string }>((ok) => { const h = spawn(cmd, args, { windowsHide: true }); let s = ""; h.stdout.on("data", (d) => (s += d)); h.stderr.on("data", (d) => (s += d)); h.on("error", () => ok({ c: 1, s: `no encuentro ${cmd}` })); h.on("close", (c) => ok({ c: c ?? 1, s })); });
const bien = async (que: string, p: Promise<{ c: number; s: string }>) => { const r = await p; if (r.c) throw new Error(`${que}: ${r.s.trim().slice(-500)}`); return r.s; };
let mal = 0, saltados = 0;
async function punto(que: string, f: () => Promise<string>) { try { console.log(`\x1b[32m✔ ${que}\x1b[0m — ${await f()}`); } catch (e) { mal++; console.log(`\x1b[31m✘ ${que}\x1b[0m — ${(e as Error).message}`); } }
const t0 = Date.now(), nodo = (a: string[]) => orden(process.execPath, a);
await punto("Compila, sin errores de tipos y con las pruebas en verde", async () => {
  await Promise.all([bien("tipos", nodo(["node_modules/typescript/bin/tsc", "--noEmit"])), bien("pruebas", nodo(["node_modules/vitest/vitest.mjs", "run"])), bien("compilar", nodo(["node_modules/vite/bin/vite.js", "build"]))]); return "todo en verde";
});
const br = await chromium.launch(), b = await abrirBanco(4791);
try {
  if (existsSync(join(R.forge, "node_modules", "tsx"))) {
    await punto("Recorrido entero en el navegador, con Whisper y Forge", async () => { const p: string[] = []; await recorrido(b, br, (s) => p.push(s)); return p.join(" → "); });
    await punto("De la pieza a la venta: foco, embudo, canales y correo", async () => { const p: string[] = []; await ventas(b, br, (s) => p.push(s)); return p.join(" → "); });
    await punto("Una pieza en el Taller, con cambios de opinión", async () => { const p: string[] = []; await enTaller(b, br, (s) => p.push(s)); await semana(b, br, (s) => p.push(s)); return p.join(" → "); });
    await punto("Nada de pago ni publicado sin confirmación", async () => { await puertas(b); return "rechazado también por la API"; });
  } else { saltados = 4; console.log(`· Sin comprobar: el recorrido, el Taller, la venta y las confirmaciones necesitan Forge Studio Pro, que no está en ${R.forge}`); }
  await punto("Los apartados abren a 1440 y a 390 px", async () => `${await pantallas(b, br)} pantallas, en claro y en oscuro, sin errores ni desbordes`);
} finally { await br.close(); b.cerrar(); }
if (existsSync(".git")) await punto("No se sube nada privado", async () => {
  const fs = (await bien("git", orden("git", ["ls-files", "-co", "--exclude-standard"]))).split("\n").filter(Boolean), malos: string[] = [];
  for (const f of fs) { if (/(^|\/)\.env|\.(key|pem)$|^boveda\/|^negocio\.yaml$|^publico\.md$/.test(f)) malos.push(f); if (!existsSync(f) || statSync(f).size > 2e6 || /\.(mp4|png|webp|woff2|ico)$/.test(f)) continue; if (/sk-ant-[A-Za-z0-9_-]{20,}|\bsk_[a-f0-9]{30,}|AIza[A-Za-z0-9_-]{30,}|gh[pousr]_[A-Za-z0-9]{30,}|-----BEGIN [A-Z ]*PRIVATE KEY/.test(readFileSync(f, "utf8"))) malos.push(f); }
  if (malos.length) throw new Error(malos.join(", ")); return `${fs.length} archivos revisados`;
});
console.log(`\n${mal ? `\x1b[31m${mal} sin pasar\x1b[0m` : "\x1b[32mTodo lo comprobado, en verde\x1b[0m"}${saltados ? ` · ${saltados} sin comprobar` : ""} · ${Math.round((Date.now() - t0) / 1000)} s`);
setTimeout(() => process.exit(mal ? 1 : 0), 900);
