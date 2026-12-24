import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { CuentaRival, Franja, Idea, InformeRivales, PiezaRival } from "../compartido/tipos.ts";
import { R } from "./config.ts";
import { Malo, existe, guardar, listar, nuevoId, slug } from "./boveda.ts";
import { encolar, registrar } from "./trabajos.ts";
import { ahora, diaSemana, horaDe } from "./fechas.ts";

const DIR = join(R.datos, "competencia");
export const MINIMO = 20; // piezas por franja para decir algo
export const VECES = 3;   // destacada: tres veces la mediana de su propia cuenta
export const cuentas = () => listar<CuentaRival>("cuentas").sort((a, b) => b.mediana - a.mediana);
export const ideas = () => listar<Idea>("ideas").sort((a, b) => b.puntos - a.puntos || b.fecha.localeCompare(a.fecha));
export const mediana = (v: number[]) => { if (!v.length) return 0; const s = [...v].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2; };

export function anadirCuenta(d: { red: string; usuario: string; porque?: string }): CuentaRival {
  const red = d.red || "TikTok"; if (!["TikTok", "YouTube", "Instagram"].includes(red)) throw new Malo("Red no admitida");
  const usuario = d.usuario.trim().replace(/^https?:\/\/(www\.)?(tiktok|youtube|instagram)\.com\//i, "").replace(/^@/, "").replace(/[/?].*$/, "");
  if (!/^[\w.-]{2,60}$/.test(usuario)) throw new Malo("Ese usuario no es válido");
  const id = `${slug(red)}-${slug(usuario)}`; if (existe("cuentas", id)) throw new Malo("Ya la sigues");
  return guardar("cuentas", { id, red, usuario, porque: d.porque ?? "", activa: true, leida: "", piezas: 0, mediana: 0, error: red === "Instagram" ? "Instagram necesita conectar Apify" : "" });
}

interface Entrada { id?: string; title?: string; description?: string; url?: string; webpage_url?: string; timestamp?: number; duration?: number; view_count?: number; like_count?: number; comment_count?: number; repost_count?: number; save_count?: number }
const archivo = (id: string) => join(DIR, `${id}.json`);
export function leerPiezas(c: CuentaRival): PiezaRival[] {
  if (!existsSync(archivo(c.id))) return [];
  const j = JSON.parse(readFileSync(archivo(c.id), "utf8")) as { entries?: Entrada[] };
  const v = (j.entries ?? []).filter((e) => e?.id && typeof e.view_count === "number");
  const med = mediana(v.map((e) => e.view_count!));
  return v.map((e) => ({
    id: `${c.id}-${e.id}`, cuenta: c.usuario, red: c.red, titulo: (e.description || e.title || "").slice(0, 220), enlace: e.webpage_url || e.url || "", publicada: e.timestamp ? new Date(e.timestamp * 1000).toISOString() : "",
    duracion: e.duration ?? 0, vistas: e.view_count!, megusta: e.like_count ?? 0, comentarios: e.comment_count ?? 0, compartidos: e.repost_count ?? 0, guardados: e.save_count ?? 0, veces: med ? Number((e.view_count! / med).toFixed(1)) : 0, destaca: med > 0 && v.length >= 8 && e.view_count! >= med * VECES,
  }));
}
/** Cada pieza se compara con la mediana de su cuenta; así una cuenta grande no decide sola. */
function franjas(ps: PiezaRival[], de: (p: PiezaRival) => string | null, orden: string[]): Franja[] {
  return orden.map((etiqueta) => {
    const g = ps.filter((p) => de(p) === etiqueta), ok = g.length >= MINIMO;
    return { etiqueta, piezas: g.length, destacadas: g.filter((p) => p.destaca).length, relativa: ok ? Number(mediana(g.map((p) => p.veces)).toFixed(2)) : null, suficiente: ok };
  });
}
export const DIAS = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];
const HORAS = ["00-06", "06-09", "09-12", "12-15", "15-18", "18-21", "21-24"];
const tramo = (h: number) => HORAS.find((f) => { const [a, b] = f.split("-").map(Number); return h >= a! && h < b!; })!;
const LARGOS = ["hasta 15 s", "15-30 s", "30-60 s", "60-90 s", "más de 90 s"];
const largo = (s: number) => (s <= 15 ? LARGOS[0]! : s <= 30 ? LARGOS[1]! : s <= 60 ? LARGOS[2]! : s <= 90 ? LARGOS[3]! : LARGOS[4]!);
let hecho: { clave: string; d: InformeRivales } | null = null;
/** Son megas de datos: solo se rehace cuando cambia una lectura o una cuenta. */
export function informe(): InformeRivales {
  const cs = cuentas(), clave = JSON.stringify(cs.map((c) => [c, existsSync(archivo(c.id)) ? statSync(archivo(c.id)).mtimeMs : 0])); if (hecho?.clave !== clave) hecho = { clave, d: calcular(cs) }; return hecho.d;
}
function calcular(cs: CuentaRival[]): InformeRivales {
  const ps = cs.filter((c) => c.activa).flatMap(leerPiezas), con = ps.filter((p) => p.publicada);
  return {
    leido: cs.map((c) => c.leida).filter(Boolean).sort().at(0) ?? "", cuentas: cs, total: ps.length, minimo: MINIMO, destacadas: ps.filter((p) => p.destaca).sort((a, b) => b.veces - a.veces).slice(0, 60),
    dias: franjas(con, (p) => DIAS[diaSemana(new Date(p.publicada))]!, DIAS), horas: franjas(con, (p) => tramo(horaDe(new Date(p.publicada))), HORAS), duraciones: franjas(ps.filter((p) => p.duracion > 0), (p) => largo(p.duracion), LARGOS),
  };
}

const actual = (q: CuentaRival) => cuentas().find((x) => x.id === q.id) ?? q; // por si la has cambiado mientras se leía
registrar("leer-cuentas", async (c) => {
  mkdirSync(DIR, { recursive: true }); const fallos: string[] = []; let bien = 0;
  for (const q of cuentas().filter((x) => x.activa && x.red !== "Instagram")) {
    const url = q.red === "TikTok" ? `https://www.tiktok.com/@${q.usuario}` : `https://www.youtube.com/@${q.usuario}/shorts`;
    try {
      const { salida } = await c.ejecutar("yt-dlp", ["--flat-playlist", "-J", "--no-warnings", "--playlist-end", "120", "--", url], { tope: 4 * 60_000, callado: true });
      const linea = salida.split("\n").find((l) => l.startsWith("{")); if (!linea) throw new Error("No ha devuelto la lista");
      const n = (JSON.parse(linea) as { entries?: Entrada[] }).entries?.filter((e) => typeof e.view_count === "number").length ?? 0;
      if (!n) throw new Error("La red no ha dado vistas"); // una lectura vacía no borra la buena de antes
      writeFileSync(archivo(q.id), linea); const p = leerPiezas(q);
      guardar("cuentas", { ...actual(q), leida: ahora(), piezas: p.length, mediana: Math.round(mediana(p.map((x) => x.vistas))), error: "" }); c.log(`${q.usuario}: ${n} piezas`); bien++;
    } catch (e) { const m = (e as Error).message.slice(0, 160); fallos.push(q.usuario); guardar("cuentas", { ...actual(q), error: m }); c.log(`${q.usuario}: ${m}`); }
  }
  if (!bien) throw new Error(fallos.length ? `No se ha podido leer ninguna cuenta: ${fallos.join(", ")}` : "No hay cuentas que leer");
  const f = join(DIR, "ultimo-informe.json"); writeFileSync(f, JSON.stringify(informe(), null, 1)); return [f];
});
export const leerCuentas = () => encolar({ tipo: "agente", nombre: "Leer cuentas de la competencia", ejecutor: "leer-cuentas" });

export const guardarIdea = (d: Partial<Idea> & { titulo: string }) => guardar("ideas", { gancho: "", mecanismo: "", serie: "", fuente: "", fecha: ahora(), puntos: 0, estado: "nueva" as const, tipo: "competencia", notas: "", ...d, id: d.id ?? nuevoId(d.titulo) }, `# ${d.titulo}\n\n${d.gancho ?? ""}\n\n**Mecanismo:** ${d.mecanismo ?? "—"}\n\n**Fuente:** ${d.fuente ?? "—"}\n\n${d.notas ?? ""}`);
