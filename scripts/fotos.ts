// Capturas de los apartados. npx tsx scripts/fotos.ts [ancho] [tema] [filtro]
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
export const APARTADOS: [string, string][] = [["hoy", "/hoy"], ["proyectos", "/proyectos"], ["taller", "/taller"], ["pieza-nueva", "/taller?nueva=1"], ["contenido", "/contenido"], ["calendario", "/contenido/calendario"], ["resultados", "/contenido/resultados"], ["selector", "/contenido/selector"], ["publicacion", "/contenido/publicacion"], ["biblioteca", "/biblioteca"], ["momentos", "/momentos"], ["forge", "/forge"], ["flick", "/flick"], ["guiones", "/guiones"], ["competencia", "/competencia"], ["embudo", "/embudo"], ["canales", "/canales"], ["captacion", "/captacion"], ["correo", "/correo"], ["agentes", "/agentes"], ["conexiones", "/conexiones"]];
if (process.argv[1]?.endsWith("fotos.ts")) {
  const ancho = Number(process.argv[2] ?? 1440), tema = process.argv[3] ?? "claro", filtro = process.argv[4] ?? "", dir = `docs/fotos/${ancho}-${tema}`; mkdirSync(dir, { recursive: true });
  const b = await chromium.launch(), c = await b.newContext({ viewport: { width: ancho, height: ancho < 600 ? 844 : 900 } }); await c.addInitScript((t) => localStorage.setItem("tema", t), tema);
  await Promise.all(APARTADOS.filter(([n]) => n.includes(filtro)).map(async ([n, r]) => { const p = await c.newPage(); p.on("console", (m) => { if (m.type() === "error") console.log(n, m.text()); }); p.on("pageerror", (e) => console.log(n, e.message)); await p.goto(`http://127.0.0.1:${process.env.LIFEOS_PUERTO ?? 4700}${r}`); await p.waitForTimeout(3500); const d = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (d > 0) console.log(n, "desborda", d); await p.screenshot({ path: `${dir}/${n}.png`, fullPage: process.argv[5] === "todo" }); }));
  await b.close();
}
