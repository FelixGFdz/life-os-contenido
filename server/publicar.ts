import { existsSync, readdirSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import type { AnguloGanador, Pieza, Resultados } from "../compartido/tipos.ts";
import { Malo } from "./boveda.ts";
import { ahora, instanteMadrid } from "./fechas.ts";
import { FalloRed, SinConectar } from "./conectores/red.ts";
import { guardarPieza, huellaDe, pieza, piezas, series } from "./series.ts";
import { mediana } from "./competencia.ts";
import * as zernio from "./conectores/zernio.ts";
import * as up from "./conectores/uploadpost.ts";

export const REDES = { Instagram: "zernio", Facebook: "zernio", TikTok: "uploadpost", YouTube: "uploadpost", LinkedIn: "uploadpost" } as const;
/** Un carrusel se publica entero: todas sus láminas, en orden. */
export function archivosDe(p: Pieza) {
  if (!p.archivo || !existsSync(p.archivo)) throw new Malo("Falta el archivo de la pieza");
  if (!/^slide-\d+\.png$/i.test(basename(p.archivo))) return [p.archivo];
  const d = dirname(p.archivo); return readdirSync(d).filter((f) => /^slide-\d+\.png$/i.test(f)).sort((a, b) => a.localeCompare(b, "en", { numeric: true })).map((f) => join(d, f));
}
const enCurso = new Set<string>();
/** Único sitio que programa de verdad. Exige pieza confirmada y el sí expreso de Félix en la app. */
export async function programar(id: string, confirmo: boolean): Promise<Pieza> {
  if (confirmo !== true) throw new Malo("Falta tu confirmación para programarla");
  if (enCurso.has(id)) throw new Malo("Ya se está programando");
  enCurso.add(id);
  try {
    const p = pieza(id); if (p.estado !== "confirmada") throw new Malo("Solo se programa una pieza confirmada");
    if (p.externo) throw new Malo("Esta pieza ya está programada");
    if (Date.parse(instanteMadrid(p.fecha, p.hora)) <= Date.now()) throw new Malo("Esa hora ya ha pasado");
    const via = REDES[p.red as keyof typeof REDES]; if (!via) throw new Malo(`Todavía no se publica en ${p.red}`);
    if (p.destino === "prueba" && p.red !== "Instagram") throw new Malo("Los reels de prueba solo existen en Instagram");
    const archivos = archivosDe(p); if (p.huella && p.huella !== huellaDe(p.archivo)) throw new Malo("El archivo ha cambiado desde que lo aprobaste. Míralo y apruébalo otra vez.");
    // Se apunta antes de enviar: si se pierde la respuesta, no se repite a ciegas.
    guardarPieza({ ...p, externo: `dudoso:${via}` });
    try { return guardarPieza({ ...pieza(id), externo: `${via}:${await (via === "zernio" ? zernio : up).programar(p, archivos)}` }); }
    catch (e) {
      const seguro = e instanceof SinConectar || (e instanceof FalloRed && e.estado >= 400 && e.estado < 500 && e.estado !== 408); // rechazada: no ha salido
      if (seguro) { guardarPieza({ ...pieza(id), externo: "" }); throw e; }
      throw new Malo(`No sé si ha llegado a programarse (${(e as Error).message}). Míralo en ${via === "zernio" ? "Zernio" : "Upload-Post"} y dímelo en la ficha.`);
    }
  } finally { enCurso.delete(id); }
}

/** Lo que solo Félix puede saber mirando la red. */
export function resolver(id: string, que: string): Pieza {
  const p = pieza(id); if (!p.externo || p.estado !== "confirmada") throw new Malo("Esa pieza no está programada"); if (enCurso.has(id)) throw new Malo("Se está programando ahora mismo");
  if (que === "no-esta") return guardarPieza({ ...p, externo: "", estado: "aprobada" });
  if (que === "si-esta" && p.externo.startsWith("dudoso:")) return guardarPieza({ ...p, externo: `${p.externo.slice(7)}:sin-id` });
  if (que === "ha-salido") { if (Date.parse(instanteMadrid(p.fecha, p.hora)) > Date.now()) throw new Malo("Todavía no es su hora"); return guardarPieza({ ...p, estado: "publicada", publicadaEn: instanteMadrid(p.fecha, p.hora) }); }
  throw new Malo("No entiendo esa respuesta");
}
let memoria = { cuando: 0, aviso: "" };
/** Lee métricas como mucho cada 15 minutos. */
export async function leerMetricas(forzar = false): Promise<{ aviso: string }> {
  if (!zernio.conectado()) return { aviso: "" };
  if (!forzar && Date.now() - memoria.cuando < 15 * 60_000) return { aviso: memoria.aviso };
  try {
    const m = await zernio.metricas();
    for (const { id } of piezas()) {
      const p = pieza(id);
      const x = p.externo.startsWith("zernio:") ? m.get(p.externo.slice(7)) : undefined; if (!x) continue;
      const salio = Boolean(x.publicada || x.enlace);
      guardarPieza({ ...p, metricas: { ...p.metricas, ...x.m }, ...(salio ? { estado: "publicada" as const, publicadaEn: x.publicada || p.publicadaEn || instanteMadrid(p.fecha, p.hora) } : {}) });
    }
    memoria = { cuando: Date.now(), aviso: "" };
  } catch (e) { memoria = { cuando: Date.now(), aviso: `No se han podido actualizar las métricas: ${(e as Error).message}` }; }
  return { aviso: memoria.aviso };
}

const inter = (p: Pieza) => { const m = p.metricas; if (!m) return undefined; const v = [m.megusta, m.comentarios, m.compartidos, m.guardados].filter((x): x is number => x !== undefined); return v.length ? v.reduce((a, b) => a + b, 0) : undefined; };
export const REGLA = "Un ángulo se recomienda si sus piezas llevan 48 horas o más publicadas, son al menos 3 y su mediana supera la de su mismo destino (perfil o prueba). Es una pista, no una prueba: el público y la edad de cada pieza cambian.";
/** Una lectura de hace más de tres días no sirve para recomendar. */
export const lecturaVieja = (p: Pieza, ya = Date.now()) => !!p.metricas && !(ya - Date.parse(p.metricas.leido) <= 72 * 3600_000);
export function angulosGanadores(todas: Pieza[], ya = Date.now()): AnguloGanador[] {
  const ok = todas.filter((p) => p.estado === "publicada" && p.angulo && p.metricas && (p.metricas.reproducciones ?? p.metricas.alcance) !== undefined && ya - Date.parse(p.publicadaEn) >= 48 * 3600_000 && !lecturaVieja(p, ya));
  const valor = (p: Pieza) => p.metricas!.reproducciones ?? p.metricas!.alcance!, base = new Map<string, number>();
  for (const d of ["feed", "prueba"]) base.set(d, mediana(ok.filter((p) => p.destino === d).map(valor)));
  const g = new Map<string, Pieza[]>(); for (const p of ok) g.set(p.angulo, [...(g.get(p.angulo) ?? []), p]);
  return [...g].map(([angulo, ps]) => {
    const rel = ps.map((p) => { const b = base.get(p.destino) ?? 0; return b ? valor(p) / b : 0; });
    return { angulo, piezas: ps.length, mediana: Math.round(mediana(ps.map(valor))), veces: Number(mediana(rel).toFixed(2)), ejemplos: ps.sort((a, b) => valor(b) - valor(a)).slice(0, 3).map((p) => p.gancho), suficiente: ps.length >= 3 };
  }).sort((a, b) => Number(b.suficiente) - Number(a.suficiente) || b.veces - a.veces);
}
export async function resultados(f: { serie?: string; destino?: string; formato?: string; forzar?: boolean }): Promise<Resultados> {
  const { aviso } = await leerMetricas(f.forzar), todas = piezas();
  const deSerie = todas.filter((p) => !f.serie || p.serie === f.serie), pub = deSerie.filter((p) => p.estado === "publicada");
  const vis = pub.filter((p) => p.destino === (f.destino || "feed") && (!f.formato || p.formato === f.formato));
  const suma = (de: (p: Pieza) => number | undefined) => { const v = vis.map(de).filter((x): x is number => x !== undefined); return { valor: v.length ? v.reduce((a, b) => a + b, 0) : null, dato: `${v.length} de ${vis.length} publicaciones con dato` }; };
  const conectado = zernio.conectado(), destinadas = deSerie.filter((p) => ["confirmada", "publicada"].includes(p.estado)), vinculadas = destinadas.filter((p) => p.externo);
  const viejas = pub.filter((p) => lecturaVieja(p)).length, sinDato = pub.filter((p) => p.externo && !p.metricas).length;
  const avisos = [aviso, viejas ? `Hay ${viejas} lecturas anteriores; no se usan para recomendar.` : "", sinDato ? `${sinDato} publicaciones están pendientes de su primera lectura.` : "", !conectado ? "Zernio no está conectado, así que no hay métricas. No se enseña ninguna cifra de ejemplo." : ""].filter(Boolean);
  return {
    leido: vis.map((p) => p.metricas?.leido ?? "").sort().at(-1) || (conectado ? ahora() : ""), avisos, conectado, regla: REGLA,
    cobertura: `Cobertura de la serie: ${vinculadas.length} variantes vinculadas de ${destinadas.length} destinadas a publicar; ${destinadas.length - vinculadas.length} sin vínculo. Las alternativas se conservan en Biblioteca. En este filtro: ${vis.filter((p) => p.metricas).length} con métricas de ${vis.length}.`,
    tarjetas: [
      { id: "alcance", nombre: "Alcance acumulado", nota: "Suma por pieza; personas sin deduplicar", ...suma((p) => p.metricas?.alcance) },
      { id: "vistas", nombre: "Reproducciones / vistas", nota: "Incluye repeticiones", ...suma((p) => p.metricas?.reproducciones) },
      { id: "interacciones", nombre: "Interacciones", nota: "Me gusta + comentarios + compartidos + guardados", ...suma(inter) },
      { id: "seguidores", nombre: "Seguidores atribuibles", nota: "Instagram no lo da por reel", ...suma((p) => p.metricas?.seguidores) },
    ],
    piezas: deSerie.filter((p) => ["confirmada", "publicada"].includes(p.estado)), angulos: angulosGanadores(todas),
  };
}
export const nombresSeries = () => new Map(series().map((s) => [s.id, s.nombre]));
