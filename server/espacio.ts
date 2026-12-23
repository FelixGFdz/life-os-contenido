import { existsSync, readdirSync, rmSync, statSync, statfsSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import type { Espacio } from "../compartido/tipos.ts";
import { R } from "./config.ts";
import { trabajos } from "./trabajos.ts";

const pesa = (p: string): number => { try { const s = statSync(p); return s.isDirectory() ? readdirSync(p).reduce((a, f) => a + pesa(join(p, f)), 0) : s.size; } catch { return 0; } };
/** Pasos intermedios que se pueden volver a hacer. Solo en carpetas que creó un trabajo de la app ya terminado y con su pieza final. */
function temporalesDe(d: string): string[] {
  if (!existsSync(join(d, "final")) || !readdirSync(join(d, "final")).some((f) => /\.(mp4|mov)$/i.test(f))) return [];
  const a = join(d, "assets"), deA = existsSync(a) ? readdirSync(a).filter((f) => /^(seg-\d+\.mp4|slideshow\.mp4|narr-delay-\d+\.m4a)$/.test(f)).map((f) => join(a, f)) : [];
  return [...deA, ...["voz", "renders", ".hyperframes-cache"].map((f) => join(d, f)), ...readdirSync(d).filter((f) => /\.draft\.mp4$/.test(f)).map((f) => join(d, f))].filter(existsSync);
}
function limpiables() {
  const ts = trabajos(), ocupadas = new Set(ts.filter((t) => ["en cola", "en marcha", "en espera"].includes(t.estado)).map((t) => t.carpeta)), raiz = resolve(R.proyectos).toLowerCase();
  return [...new Set(ts.filter((t) => t.tipo === "forge" && t.estado === "terminado" && t.carpeta && !ocupadas.has(t.carpeta)).map((t) => t.carpeta))].filter((c) => existsSync(c) && resolve(c, "..").toLowerCase() === raiz);
}
export function espacio(): Espacio {
  const cs = readdirSync(R.proyectos, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => join(R.proyectos, e.name)), ok = new Set(limpiables()), s = statfsSync(R.proyectos);
  const carpetas = cs.map((ruta) => ({ ruta, nombre: basename(ruta), total: pesa(ruta), temporales: ok.has(ruta) ? temporalesDe(ruta).reduce((a, f) => a + pesa(f), 0) : 0 })).sort((a, b) => b.total - a.total);
  return { total: carpetas.reduce((a, c) => a + c.total, 0), temporales: carpetas.reduce((a, c) => a + c.temporales, 0), carpetas: carpetas.slice(0, 25), libre: s.bavail * s.bsize };
}
export function limpiarTemporales() { let bytes = 0, n = 0; for (const d of limpiables()) for (const f of temporalesDe(d)) { bytes += pesa(f); rmSync(f, { recursive: true, force: true }); n++; } return { bytes, n }; }
