import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { basename, join } from "node:path";
import type { FichaTaller, Formato, Grabacion, Guion, Idea, Metodo, Pieza, Recurso, Relevo, Serie, Situacion, Trabajo } from "../compartido/tipos.ts";
import { FORMATOS, formato, pide } from "../compartido/formatos.ts";
import { desdeTexto, duraDe, marcaGuion, frasesDe, plano } from "../compartido/guion.ts";
import { N, R } from "./config.ts";
import { Malo, existe, guardar, leer, listar, nuevoId } from "./boveda.ts";
import { ahora } from "./fechas.ts";
import { cancelar, cuandoAcabe, encolar, trabajo, trabajos } from "./trabajos.ts";
import { SUELTAS, carpetaSerie, conHito, escribirEntrega, guardarPieza, metodoDe, nuevaPieza, pieza, piezas, serie, serieSueltas, series, siguienteCodigo, versionesDe } from "./series.ts";
import { hayFlick, informeJuez, producir } from "./forge.ts";
import { catalogo, fabricar, hayReelsFlick, motivosOjo } from "./flick.ts";
import { conPrevia, estiloSemana, fotoGuion, guardarGuion, hermanas, lanzar } from "./agentes.ts";
import { archivosDe } from "./publicar.ts";
import { deClave } from "./momentos.ts";
import { rutaPermitida } from "./http.ts";
import { objetivo } from "./embudo.ts";

const NO_SOLA = "No ha seguido sola";
const VIVO = ["en cola", "en marcha", "en espera"];
const guionDe = (p: Pieza) => (p.guion && existe("guiones", p.guion) ? leer<Guion>("guiones", p.guion) : null);
const deLaPieza = (p: Pieza, ts = trabajos()) => ts.filter((t) => t.pieza === p.id || (p.idea && !t.pieza && t.datos.agente === "guionista" && t.datos.idea === p.idea) || (p.guion && t.tipo === "agente" && t.datos.guion === p.guion && !t.pieza));
const QUIEN: Record<string, string> = { guionista: "Guionista", post: "Guionista", revisor: "El revisor", multiplicador: "Multiplicador", productor: "Productor", publicador: "Publicador" };
const quienDe = (t: Trabajo) => (t.tipo === "agente" ? QUIEN[String(t.datos.agente)] ?? t.nombre.split(":")[0]! : t.tipo === "flick" ? "Flick" : t.tipo === "forge" ? "Forge" : "La app");
/** Cuánta gente hay delante en su cola: esperar sin saberlo es lo que desespera. */
const delante = (t: Trabajo) => { const n = trabajos().filter((x) => VIVO.includes(x.estado) && (x.tipo === "agente") === (t.tipo === "agente") && x.creado < t.creado).length; return n ? `, con ${n} por delante` : ""; };
const espera = (t: Trabajo) => (t.estado === "en cola" ? `espera su turno${delante(t)}` : t.estado === "en espera" ? `${(t.motivoEspera || "está en espera").replace(/\.$/, "")}${t.reintentarA ? `. Sigue sola a las ${new Intl.DateTimeFormat("es-ES", { timeZone: "Europe/Madrid", hour: "2-digit", minute: "2-digit" }).format(new Date(t.reintentarA))}` : ""}` : "");

const hermanaA = (p: Pieza) => { const id = p.id.replace(/-[B-D]$/, "-A"); return id !== p.id && existe("piezas", id) ? pieza(id) : null; };
/** Dónde está una pieza, quién la tiene y qué falta. Es la única cuenta: la usan el Taller, Hoy y el resto de pantallas. */
export function situacion(p: Pieza, g = guionDe(p), ts = deLaPieza(p)): Situacion {
  const vivo = ts.find((t) => VIVO.includes(t.estado) && (t.tipo !== "agente" || ["guionista", "revisor"].includes(String(t.datos.agente)))), ult = ts.find((t) => t.id === p.trabajo), tu = (paso: Situacion["paso"], que: string, mal?: string, t?: string): Situacion => ({ paso, turno: "tú", quien: "Tú", que, ...(mal ? { mal } : {}), ...(t ? { trabajo: t } : {}) });
  if (p.estado === "publicada") return { paso: "publicar", turno: "nadie", quien: p.red, que: "Publicada", hecha: true };
  if (p.estado === "descartada") return { paso: "idea", turno: "nadie", quien: "Nadie", que: "Descartada", hecha: true };
  if (p.estado === "confirmada") return p.externo.startsWith("dudoso:") ? tu("publicar", "Di si llegó a programarse", "Se cortó al programarla") : p.externo ? { paso: "publicar", turno: "máquina", quien: p.red, que: `Sale sola el ${p.fecha} a las ${p.hora}` } : tu("publicar", "Prográmala o publícala tú");
  if (p.estado === "aprobada") return tu("publicar", p.fecha ? "Confirma día, hora y texto" : "Ponle día, hora y texto");
  if (p.estado === "en produccion") { const t = vivo ?? ult; return { paso: "video", turno: "máquina", quien: t ? quienDe(t) : "Forge", que: t ? espera(t) || (p.formato === "carrusel" ? "está haciendo las láminas" : "está haciendo el vídeo") : "está en ello", ...(t ? { trabajo: t.id } : {}) }; }
  // Trabajos de toda la serie: el Productor reparte la semana sin ir pieza a pieza.
  const reparte = p.estado === "borrador" && p.serie !== SUELTAS && !p.archivo ? trabajos().find((t) => t.datos.agente === "productor" && t.datos.serie === p.serie) : undefined, prod = reparte && (!ts[0] || reparte.creado > ts[0].creado) ? reparte : undefined;
  if (prod && VIVO.includes(prod.estado) && !vivo) return { paso: "metodo", turno: "máquina", quien: "Productor", que: espera(prod) || "está preparando el encargo", trabajo: prod.id };
  if (vivo) { const revisor = vivo.datos.agente === "revisor"; return { paso: revisor ? "nota" : "guion", turno: "máquina", quien: quienDe(vivo), que: espera(vivo) || (revisor ? "está leyendo el guion" : g ? "está reescribiendo el guion" : "está escribiendo el guion"), trabajo: vivo.id }; }
  const fallo = p.trabajo && ult && ult.tipo !== "agente" && ult.estado === "fallido" ? ult : null;
  if (p.estado === "por aprobar") return tu("revision", "Mírala y di si vale", fallo ? `La última versión falló: ${fallo.error}` : undefined, fallo?.id);
  if (fallo) return tu("video", "Repite o cambia de método", fallo.error, fallo.id);
  if (p.archivo && existsSync(p.archivo)) return tu("revision", "Mírala y di si vale");
  if (p.sinGuion || p.formato === "carrusel") return tu("metodo", "Elige cómo se hace");
  const a = ts.find((t) => t.tipo === "agente" && ["guionista", "revisor"].includes(String(t.datos.agente)));
  if (prod?.estado === "fallido") return tu(g ? "metodo" : "idea", "Repite el reparto o sigue tú con ella", `El Productor no ha podido: ${prod.error}`, prod.id);
  if (!g && !a && p.variante !== "A" && p.serie !== SUELTAS) { const h = hermanaA(p); if (h && h.estado !== "descartada" && (h.guion || deLaPieza(h).some((t) => t.datos.agente === "guionista" && VIVO.includes(t.estado)))) return { paso: "guion", turno: "nadie", quien: "Nadie", que: "Espera al guion de la variante A: lo hereda cuando lo des por bueno" }; }
  if (!g) return a?.estado === "fallido" ? tu("guion", "El guionista no ha podido. Repite o escríbelo tú", a.error, a.id) : tu("idea", "Pide el guion o tráelo tú");
  const mal = a?.estado === "fallido" ? a.error : undefined, sola = p.notas.at(-1)?.startsWith(NO_SOLA) ? p.notas.at(-1) : undefined;
  if (p.guionVale || g.estado === "aprobado") return tu("metodo", "Elige cómo se hace el vídeo", mal ?? sola, mal ? a!.id : undefined);
  return g.nota ? tu("nota", g.estado === "rechazado" ? "El revisor lo ha tumbado. Arréglalo o úsalo igual" : "El revisor pide arreglos. Aplícalos o úsalo igual", mal, mal ? a!.id : undefined) : tu("nota", "Pásalo por el revisor o úsalo tal cual", mal, mal ? a!.id : undefined);
}
const fichaDe = (p: Pieza, serieNombre: string, ts: Trabajo[]): FichaTaller => { const g = guionDe(p); return { pieza: p, serie: serieNombre, situacion: situacion(p, g, deLaPieza(p, ts)), nota: g?.nota ?? 0, metodo: p.versiones?.find((v) => v.archivo === p.archivo)?.metodo ?? (p.metodo ? metodos().find((m) => m.id === p.metodo)?.nombre ?? "" : "") }; };
export function taller(): FichaTaller[] {
  const ts = trabajos(), orden = (f: FichaTaller) => f.pieza.creada || "";
  return series().flatMap((s) => s.piezas.map((p) => fichaDe(p, s.nombre, ts))).sort((a, b) => orden(b).localeCompare(orden(a)));
}
const mmss = (n: number) => `${Math.floor(n / 60)}:${String(Math.floor(n % 60)).padStart(2, "0")}`;
/** De qué grabación y qué minuto sale una pieza. */
const grabacionDe = (k: string) => { try { const m = deClave(k), g = leer<Grabacion>("grabaciones", m.grabacion); return { id: g.id, nombre: g.nombre, tramo: `de ${mmss(m.inicio)} a ${mmss(m.fin)}` }; } catch { return null; } };
const deGrabacion = (k: string) => { const g = grabacionDe(k); return g ? `tu grabación «${g.nombre}», ${g.tramo}` : "tu grabación"; };
function relevo(p: Pieza): Relevo[] {
  const mios: Relevo[] = (p.hitos ?? []).map((h, i) => ({ id: `tu-${i}`, quien: h.quien ?? "Tú", que: h.que, recibio: "", dejo: "", estado: "terminado", creado: h.cuando, empezado: h.cuando, terminado: h.cuando, error: "", tipo: "tú" }));
  const reparte = p.serie === SUELTAS ? [] : trabajos().filter((t) => t.datos.agente === "productor" && t.datos.serie === p.serie).slice(0, 1);
  return [...mios, ...[...deLaPieza(p), ...reparte].slice(0, 40).map((t): Relevo => {
    const d = t.datos, ag = String(d.agente ?? ""), n = Array.isArray(d.frases) ? d.frases.length : 0, arr = Array.isArray(d.arreglos) ? d.arreglos.length : 0;
    const que = ag === "guionista" ? (d.nota || arr ? "Reescribe el guion" : "Escribe el guion") : ag === "revisor" ? "Puntúa el guion" : ag === "post" ? "Escribe el texto del post" : ag === "productor" ? "Reparte la semana" : ag === "multiplicador" ? "Prepara otros canales" : d.ejecutor === "correccion" ? "Corrige una parte" : d.ejecutor === "clip-a-reel" ? "Corta tu grabación" : `Hace ${p.formato === "carrusel" ? "las láminas" : "el vídeo"}: ${metodoDe(t)}`;
    const recibio = ag === "guionista" ? [d.idea ? "la idea" : "", arr ? `${arr} arreglos del revisor` : "", d.nota ? `tu nota: «${String(d.nota).slice(0, 90)}»` : "", !d.idea && !arr && !d.nota ? "el tema" : ""].filter(Boolean).join(" y ") : ag === "revisor" ? "el guion" : d.ejecutor === "clip-a-reel" ? deGrabacion(String(d.momento)) : d.ejecutor === "correccion" ? `tu nota: «${String(d.nota).slice(0, 90)}»` : n ? `el guion aprobado, ${n} frases` : ag ? "la pieza" : "el encargo";
    const vs = t.salidas.filter((x) => /\.(mp4|mov|webm)$/i.test(x)).length, im = t.salidas.filter((x) => /slide-\d+\.png$/i.test(x)).length;
    return { id: t.id, quien: quienDe(t), que, recibio, dejo: t.estado !== "terminado" ? "" : String(d.dejo ?? "") || (ag === "revisor" && d.nota && typeof d.nota === "object" ? `${(d.nota as { nota: number }).nota}/100` : ag === "guionista" ? "El guion, ya puntuado" : "") || (d.ejecutor === "clip-a-reel" ? "El clip, para pulirlo" : vs ? "El vídeo" : im ? `${im} láminas` : "Hecho"), estado: t.estado, creado: t.creado, empezado: t.empezado, terminado: t.terminado, error: t.error || (t.estado === "en espera" ? t.motivoEspera : ""), tipo: t.tipo };
  })].sort((a, b) => a.creado.localeCompare(b.creado));
}
/** En qué va un vídeo, mirando lo que ya ha dejado en su carpeta. */
function fases(t: Trabajo | undefined): { n: string; hecho: boolean }[] {
  if (!t?.carpeta || !VIVO.includes(t.estado)) return []; const hay = (...f: string[]) => f.some((x) => existsSync(join(t.carpeta, x))), car = String(t.datos.formato ?? "").includes("carrusel");
  const xs: [string, boolean][] = t.tipo === "flick" ? [["Adaptar el guion al estilo", hay("guion.json")], ["Dibujar, grabar y revisar", hay("revision.json")]] : car ? [["Diseñar las láminas", hay("slides/source/slide-01.html")], ["Comprobar y exportar", hay("slides/slide-01.png")]] : ["sin-cara", "explicativo", "lanzamiento"].includes(String(t.datos.formato)) && t.datos.ejecutor !== "correccion" ? [["Guion", hay("GUION.json")], ["Voz", hay("TIEMPOS.json")], ["Dibujos y animación", hay("index.html")], ["Comprobar y grabar", hay("final")]] : [];
  return xs.map(([n, hecho]) => ({ n, hecho }));
}
export function fichaTaller(id: string) {
  const p = pieza(id), s = serie(p.serie), g = guionDe(p), t = trabajos().find((x) => x.id === p.trabajo); let archivos: string[] = [], juez = null, ojo = null; const v = versionesDe(p);
  try { archivos = archivosDe(p); } catch { /* aún sin vídeo */ }
  const de = trabajos().find((x) => x.id === v.find((y) => y.archivo === p.archivo)?.trabajo) ?? t;
  try { juez = de?.carpeta && existsSync(de.carpeta) ? informeJuez(de.carpeta) : null; ojo = motivosOjo(join(de?.carpeta || "x", "revision.json")); } catch { /* informe a medias */ }
  return {
    ...fichaDe({ ...p, versiones: v }, s.nombre, trabajos()), palabra: s.palabra, guion: g, dura: g ? duraDe(g) : 0, idea: p.idea && existe("ideas", p.idea) ? leer<Idea>("ideas", p.idea) : null, relevo: relevo(p), archivos, juez, ojo, corregible: !!de && de.tipo === "forge" && de.estado === "terminado" && existsSync(join(de.carpeta, "index.html")) || !!de && ["carrusel", "copiar-carrusel", "presentacion"].includes(String(de.datos.formato)) && existsSync(de.carpeta), trabajoVideo: de?.id ?? "", guionCambiado: !!g && !p.sinGuion && !!de && Array.isArray(de.datos.frases) && JSON.stringify((de.datos.frases as { voz: string }[]).map((x) => x.voz)) !== JSON.stringify(frasesDe(g).map((x) => x.voz)),
    hermanas: s.piezas.filter((x) => x.codigo === p.codigo && x.estado !== "descartada").map((x) => ({ id: x.id, variante: x.variante, gancho: x.gancho })), textos: listar<{ id: string; pieza: string; canal: string; estado: string; titulo: string }>("derivados").filter((x) => x.pieza === p.id).map(({ id, canal, estado, titulo }) => ({ id, canal, estado, titulo })),
    grabacion: p.momento ? grabacionDe(p.momento) : null, recurso: p.recurso && existe("recursos", p.recurso) ? (({ id, palabra, nombre }) => ({ id, palabra, nombre }))(leer<Recurso>("recursos", p.recurso)) : null, siguiente: siguienteTuya(p.id), fases: fases(t),
  };
}
/** La próxima pieza que te espera, para encadenar sin volver a la lista. */
const siguienteTuya = (id: string) => { const x = taller().find((f) => f.pieza.id !== id && f.situacion.turno === "tú"); return x ? { id: x.pieza.id, gancho: x.pieza.gancho, que: x.situacion.que } : null; };

/* ── Métodos ── */
const demo = (f: string) => { if (!f) return ""; const x = join(R.forge, "docs", "demos", f); return existsSync(x) ? x : ""; };
const DEMO: Record<string, string> = { "sin-cara": "reel-9x16.jpg", "editar-reel": "reel-edicion-9x16.jpg", "reel-rico": "reel-edicion-9x16.jpg", explicativo: "video-explicativo-16x9.jpg", ugc: "ugc-9x16.jpg", carrusel: "carrusel-slide-01.jpg", "copiar-carrusel": "carrusel-slide-05.jpg" };
/** Lo último que salió bien con ese método, para verlo antes de elegir. */
const ultimoVideo = (de: (t: Trabajo) => boolean) => trabajos().find((t) => t.estado === "terminado" && de(t) && t.salidas.some(seVe))?.salidas.find(seVe) ?? "";
function seVe(f: string) { try { return /(portada\.jpg|slide-0*1\.png)$/i.test(f) && !!rutaPermitida(f); } catch { return false; } }
const nota = { id: "nota", etiqueta: "Algo que tenga en cuenta", tipo: "parrafo" as const, ayuda: "Colores, ritmo o qué quieres que se vea." };
let mem: { cuando: number; d: Metodo[] } | null = null;
export function metodos(): Metodo[] { if (!mem || Date.now() - mem.cuando > 5000) mem = { cuando: Date.now(), d: calcularMetodos() }; return mem.d; }
function calcularMetodos(): Metodo[] {
  const forge = existsSync(join(R.forge, "node_modules", "tsx")) ? "" : "Falta instalar Forge", flick = hayReelsFlick() ? "" : `No encuentro Flick en ${R.flick}`;
  const de = (id: string, grupo: Metodo["grupo"], nombre?: string): Metodo => { const f = formato(id)!; return { id, grupo, motor: "Forge", nombre: nombre ?? f.nombre, descripcion: f.descripcion, coste: f.coste, pago: f.pago === "siempre", tiempo: f.tiempo, salida: f.salida, campos: [...f.campos.filter((c) => !["brief", "gancho"].includes(c.id)), nota], ejemplo: ultimoVideo((t) => t.datos.formato === id) || demo(DEMO[id] ?? ""), falta: forge, voces: f.campos.some((c) => c.id === "voz") }; };
  return [
    de("sin-cara", "Sin cara", "Animación con tu marca"),
    { id: "flick", grupo: "Sin cara", motor: "Flick", nombre: "Un estilo de Flick", descripcion: "Mascotas, papel, mapas, pixel art… El estilo lo eliges tú de la galería.", coste: "0 €", pago: false, tiempo: "5-20 min", salida: "Vídeo 9:16", campos: [nota], ejemplo: ultimoVideo((t) => t.tipo === "flick"), falta: flick, voces: false },
    { ...de("presentacion", "Sin cara", "Diapositivas narradas"), campos: de("presentacion", "Sin cara").campos.map((c) => (c.id === "proporcion" ? { ...c, defecto: "9:16" } : c)) },
    de("explicativo", "Sin cara", "Explicativo horizontal"),
    { id: "clip", grupo: "Contigo", motor: "Forge", nombre: "El trozo de tu grabación", descripcion: "Corta el momento elegido de tu charla y lo pule.", coste: "0 €", pago: false, tiempo: "5-40 min", salida: "Vídeo 9:16", campos: [{ id: "acabado", etiqueta: "Acabado", tipo: "opcion", opciones: ["pulido", "rico, con tarjetas"], defecto: "pulido" }], ejemplo: demo("reel-edicion-9x16.jpg"), falta: forge, voces: false },
    de("editar-reel", "Contigo", "Te grabas y se pule"), de("reel-rico", "Contigo", "Te grabas, con tarjetas"),
    de("reel", "Con IA, de pago", "Escenas de vídeo con IA"), de("ugc", "Con IA, de pago", "Persona de IA que habla"), de("ads-h3", "Con IA, de pago", "Anuncio con personaje"),
    de("carrusel", "Carrusel", "Carrusel con tu marca"), de("copiar-carrusel", "Carrusel", "Copiar uno que te guste"),
    { id: "archivo", grupo: "Ya lo tienes", motor: "Tú", nombre: "Traer el archivo hecho", descripcion: "Lo has hecho en otro sitio. Pasa directo a revisión.", coste: "0 €", pago: false, tiempo: "Al momento", salida: "Tu archivo", campos: [{ id: "archivo", etiqueta: "Archivo", tipo: "archivo", obligatorio: true, ayuda: "Un vídeo. En un carrusel, la imagen o la carpeta con sus láminas en orden." }], ejemplo: "", falta: "", voces: false },
  ];
}
export const metodosDe = (p: Pieza) => metodos().filter((m) => (p.formato === "carrusel" ? ["Carrusel", "Ya lo tienes"].includes(m.grupo) : m.grupo !== "Carrusel") && (m.id !== "clip" || !!p.momento));
export const estadoTaller = () => ({ metodos: metodos(), flick: { hay: hayReelsFlick(), voz: hayFlick(), carpeta: R.flick, estilos: hayReelsFlick() ? catalogo().map((e) => ({ grafica: e.grafica, num: e.num, nombre: e.nombre, etiquetas: e.etiquetas, ritmo: e.ritmo, ejemplo: muestraFlick(e.id) })) : [] } });
export const muestraFlick = (id: string) => { const f = join(R.datos, "flick-muestras", `${id}.jpg`); return existsSync(f) ? f : ""; };

/* ── Acciones ── */
function libre(p: Pieza, que: string) {
  if (p.externo || ["confirmada", "publicada"].includes(p.estado)) throw new Malo(`Está confirmada o publicada: no se puede ${que}. Quita la confirmación antes.`);
  if (p.estado === "descartada") throw new Malo("Está descartada. Recupérala primero.");
  if (p.serie !== SUELTAS && p.estado === "borrador" && trabajos().some((t) => t.datos.agente === "productor" && t.datos.serie === p.serie && VIVO.includes(t.estado))) throw new Malo("El Productor está repartiendo esta semana. Espera o páralo.");
  if (p.estado === "en produccion" || deLaPieza(p).some((t) => VIVO.includes(t.estado) && (t.tipo !== "agente" || ["guionista", "revisor"].includes(String(t.datos.agente))))) throw new Malo("Hay alguien trabajando en ella. Espera o páralo.");
}
const txt = (v: unknown, max = 20_000) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const corto = (t: string) => { const l = t.split(/\n/)[0]!.trim(); return l.length > 110 ? `${l.slice(0, 107).replace(/\s+\S*$/, "")}…` : l; };
export interface Nueva { tema?: string; encargo?: string; formato?: string; segundos?: number; objetivo?: string; idea?: string; desde?: string; texto?: string; archivo?: string; angulo?: string; auto?: { metodo?: string; datos?: Record<string, string> } | null; momento?: string; gancho?: string; serie?: string; recurso?: string; revisor?: string }
/** Toda pieza empieza aquí, venga de una idea, de una grabación, de un texto tuyo o de un vídeo ya hecho. */
export function nuevaEnTaller(d: Nueva): Pieza {
  const i = d.idea ? leer<Idea>("ideas", d.idea) : null, texto = txt(d.texto), tema = txt(d.tema, 2000) || i?.titulo || corto(texto) || txt(d.gancho, 300); if (!tema) throw new Malo("Di de qué va");
  const f: Formato = d.formato === "carrusel" ? "carrusel" : "reel", desde = d.desde ?? "apuntar", seg = Math.min(180, Math.max(10, Number(d.segundos) || 30)); if (d.objetivo && !objetivo(d.objetivo)) throw new Malo("Ese objetivo no existe");
  if (desde === "tengo" && !texto) throw new Malo("Pega el guion"); if (desde === "archivo") rutaPermitida(txt(d.archivo, 500)); if (d.momento) deClave(d.momento);
  const auto = d.auto?.metodo ? comprobarAuto(d.auto.metodo, d.auto.datos ?? {}) : null;
  if (i) { const ya = piezas().find((p) => p.idea === i.id && p.estado !== "descartada" && p.formato === f); if (ya) return ya; } // la misma idea no abre dos fichas
  const s = d.serie && d.serie !== SUELTAS ? serie(d.serie) : serieSueltas();
  let p = nuevaPieza({ serie: s.id, codigo: siguienteCodigo(s, f), variante: "A", formato: f, gancho: txt(d.gancho, 300) || i?.gancho || corto(tema), tema, encargo: [txt(d.encargo, 4000), f === "carrusel" && texto ? `Texto de ${N.persona} para las láminas, en este orden y sin reescribirlo:\n${texto.slice(0, 6000)}` : ""].filter(Boolean).join("\n\n") || (i ? [i.mecanismo, i.notas].filter(Boolean).join(". ") : ""), segundos: seg, idea: i?.id ?? "", objetivo: d.objetivo ?? i?.objetivo ?? "", recurso: d.recurso ?? "", angulo: txt(d.angulo, 60), momento: d.momento ?? "", sinGuion: f === "carrusel" || !!d.momento || desde === "directo" || desde === "archivo", auto });
  if (i) guardar("ideas", { ...i, estado: "elegida" as const }, `# ${i.titulo}\n\n${i.gancho}\n\n**Mecanismo:** ${i.mecanismo || "—"}\n\n**Fuente:** ${i.fuente || "—"}\n\n${i.notas}`);
  if (desde === "tengo" && f !== "carrusel") { const g = pegarGuion(p.id, texto); p = pieza(p.id);
    // Si el revisor ya lo había leído suelto, su nota viene con él.
    const l = d.revisor ? trabajos().find((t) => t.id === d.revisor) : undefined, n = l?.datos.nota as { nota: number; veredicto: string; fallos_duros: string[]; arreglos: string[] } | undefined; if (l && n && plano(String(l.datos.texto ?? "")) === plano(texto)) guardarGuion({ ...g, nota: n.nota, veredicto: n.veredicto, arreglos: [...n.fallos_duros, ...n.arreglos], estado: n.fallos_duros.length ? "rechazado" : n.nota >= 80 ? "aprobado" : n.nota >= 65 ? "con arreglos" : "rechazado" }); }
  if (desde === "archivo") p = traerArchivo(p, txt(d.archivo, 500));
  if (desde === "escribir" && f !== "carrusel") escribirGuion(p.id, {});
  return pieza(p.id);
}
function comprobarAuto(metodo: string, datos: Record<string, string>) { const m = metodos().find((x) => x.id === metodo); if (!m || m.pago || datos.voz === "la de Forge") throw new Malo("Solo sigue sola con métodos de 0 €"); if (m.falta) throw new Malo(m.falta); if (["archivo", "clip", "editar-reel", "reel-rico", "copiar-carrusel"].includes(m.id)) throw new Malo("Ese método necesita un archivo tuyo: elígelo al llegar"); if (m.id === "flick" && !catalogo().some((e) => e.num === Number(datos.estilo) && !e.grafica)) throw new Malo("Elige un estilo de Flick"); for (const c of m.campos) if (c.tipo === "opcion" && datos[c.id] && c.id !== "estilo" && !c.opciones!.includes(String(datos[c.id]))) throw new Malo(`Opción no válida en ${c.etiqueta}`); const f = m.campos.find((c) => c.obligatorio && pide(c, datos) && !String(datos[c.id] ?? "").trim()); if (f) throw new Malo(`Falta: ${f.etiqueta}`); return { metodo, datos }; }
export function ponerAuto(id: string, a: { metodo?: string; datos?: Record<string, string> } | null) { const p = pieza(id); return guardarPieza({ ...p, auto: a?.metodo ? comprobarAuto(a.metodo, a.datos ?? {}) : null }); }

export function escribirGuion(id: string, d: { nota?: string; arreglos?: unknown; segundos?: number }): Trabajo {
  const p = pieza(id); libre(p, "escribir otro guion"); if (p.formato === "carrusel") throw new Malo("Los carruseles van sin guion: pon la nota al elegir el método"); const g = guionDe(p), arreglos = Array.isArray(d.arreglos) ? d.arreglos.map((x) => txt(x, 1500)).filter(Boolean) : [], n = txt(d.nota, 2000);
  if (g && !arreglos.length && !n) throw new Malo("Di qué quieres cambiar o marca algún arreglo del revisor");
  const seg = Math.min(180, Math.max(10, Number(d.segundos) || p.segundos || 30)); guardarPieza({ ...p, segundos: seg, sinGuion: false });
  return lanzar("guionista", { tema: p.tema || p.gancho, segundos: String(seg), ...(p.idea && existe("ideas", p.idea) ? { idea: p.idea } : {}), ...(g ? { guion: g.id } : {}), ...(n ? { nota: n } : {}), ...(arreglos.length ? { arreglos } : {}) }, p.id);
}
export function pasarPorRevisor(id: string): Trabajo { const p = pieza(id), g = guionDe(p); libre(p, "revisar el guion"); if (!g) throw new Malo("Todavía no hay guion"); if (p.guionVale) guardarPieza({ ...p, guionVale: false }); return lanzar("revisor", { guion: g.id }, p.id); }
/** El guion cambia: la nota y el visto bueno anteriores ya no valen. */
export function cambiarGuion(id: string, c: any): Guion {
  const g = leer<Guion>("guiones", id), p = piezas().find((x) => x.guion === id); if (p) libre(p, "cambiar el guion"); if (c.elegido !== undefined && !g.ganchos[Number(c.elegido)] && !Array.isArray(c.ganchos)) throw new Malo("Ese gancho no existe");
  if (typeof c.antes === "string" && c.antes !== marcaGuion(g)) throw new Malo("El guion ha cambiado en otra pestaña o lo ha cambiado el guionista mientras lo editabas. Cancela para ver el nuevo; lo tuyo sigue en la pantalla para copiarlo.");
  const o = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : ""), n: Guion = { ...g };
  if (Array.isArray(c.ganchos)) { const xs = c.ganchos.map((x: unknown) => o(x, 300).trim()).filter(Boolean); if (!xs.length) throw new Malo("Hace falta al menos un gancho"); n.ganchos = xs; n.elegido = Math.min(n.elegido, xs.length - 1); }
  if (c.elegido !== undefined) { if (!n.ganchos[Number(c.elegido)]) throw new Malo("Ese gancho no existe"); n.elegido = Number(c.elegido); }
  if (typeof c.titulo === "string" && c.titulo.trim()) n.titulo = c.titulo.trim().slice(0, 200);
  if (Array.isArray(c.cuerpo)) { const xs = c.cuerpo.map((x: any) => ({ voz: o(x.voz, 1000), pantalla: o(x.pantalla, 400), imagen: o(x.imagen, 1000), ...(typeof x.pico === "string" ? { pico: x.pico.slice(0, 200) } : {}) })).filter((x: { voz: string }) => x.voz.trim()); if (!xs.length) throw new Malo("El guion no puede quedarse vacío"); n.cuerpo = xs; }
  if (typeof c.cierre === "string") n.cierre = c.cierre.slice(0, 1000);
  // La primera frase es el gancho: si eliges otro, cambia sola.
  const tocada = Array.isArray(c.cuerpo) && c.cuerpo[0]?.voz !== g.cuerpo[0]?.voz;
  if (!tocada && n.ganchos[n.elegido] !== g.ganchos[g.elegido]) { const h = n.ganchos[n.elegido]!, r = frasesDe({ ganchos: [...new Set([h, ...n.ganchos, ...g.ganchos])], elegido: 0, cuerpo: n.cuerpo, cierre: "" }), k = r.length - n.cuerpo.length; n.cuerpo = r.map((x, i) => ({ ...(n.cuerpo[i - k] ?? {}), ...x })); }
  const igual = JSON.stringify([n.ganchos, n.elegido, n.cuerpo, n.cierre]) === JSON.stringify([g.ganchos, g.elegido, g.cuerpo, g.cierre]);
  if (!igual) Object.assign(n, { estado: "borrador", nota: 0, veredicto: "", arreglos: [], ...conPrevia(g) });
  guardarGuion(n); if (p && !igual) guardarPieza({ ...conHito(p, n.elegido !== g.elegido && !Array.isArray(c.cuerpo) ? "Eliges otro gancho" : "Retocas el guion"), guionVale: false, gancho: n.ganchos[n.elegido]! }); return n;
}
/** Deshacer y rehacer: no se pierde ninguna versión por el camino. */
export function volverAtras(id: string, rehacer = false): Guion {
  const g = leer<Guion>("guiones", id), p = piezas().find((x) => x.guion === id); if (p) libre(p, "cambiar el guion"); const f = rehacer ? g.rehacer : g.previas?.at(-1); if (!f) throw new Malo(rehacer ? "No hay nada que rehacer" : "No hay una versión anterior");
  const n: Guion = { ...g, ...f, previas: rehacer ? [...(g.previas ?? []), fotoGuion(g)].slice(-8) : g.previas!.slice(0, -1), rehacer: rehacer ? null : fotoGuion(g) }; guardarGuion(n); if (p) guardarPieza({ ...conHito(p, rehacer ? "Rehaces el cambio del guion" : "Vuelves al guion de antes"), guionVale: false, gancho: n.ganchos[n.elegido] ?? p.gancho }); return n;
}
export function pegarGuion(id: string, texto: string): Guion {
  const p = pieza(id); libre(p, "cambiar el guion"); const t = desdeTexto(txt(texto)); if (!t.cuerpo.length) throw new Malo("No veo ninguna frase"); const a = guionDe(p);
  const g: Guion = { id: a?.id ?? nuevoId(p.tema || p.gancho), titulo: corto(p.tema || p.gancho), creado: a?.creado ?? ahora(), serie: "", formato: "Reel tuyo", origen: "Escrito por ti", estado: "borrador", textos: a?.textos ?? [], fuentes: a?.fuentes ?? [], nota: 0, veredicto: "", arreglos: [], vueltas: 0, ...(a ? conPrevia(a) : {}), pieza: p.id, ...t };
  guardarGuion(g); guardarPieza({ ...conHito(p, "Traes tu guion"), guion: g.id, guionVale: false, sinGuion: false, gancho: g.ganchos[0]!, segundos: Math.max(10, duraDe(g)) }); return g;
}
/** la persona manda sobre el revisor: puede usar un guion aunque la nota sea mala. */
export function aceptarGuion(id: string, vale = true) { const p = pieza(id); libre(p, "cambiar el guion"); if (vale && !guionDe(p)) throw new Malo("Todavía no hay guion"); const g = guionDe(p), n = guardarPieza({ ...(vale ? conHito(p, g?.nota && g.estado !== "aprobado" ? `Usas el guion aunque el revisor le dé ${g.nota}` : "Das por bueno el guion") : p), guionVale: vale }); if (vale) { if (g) hermanas(n, g); seguirSola(id); } return n; }
export function sinGuion(id: string, si: boolean) { const p = pieza(id); libre(p, "cambiarla"); return guardarPieza({ ...p, sinGuion: si }); }

const IMAGEN = /\.(png|jpe?g|webp)$/i, VIDEO = /\.(mp4|mov|webm)$/i;
function traerArchivo(p: Pieza, ruta: string): Pieza {
  const o = rutaPermitida(ruta), antes = versionesDe(p), base = join(carpetaSerie(p.serie), p.codigo.toLowerCase(), p.variante), d = antes.length ? join(base, `v${antes.length + 1}`) : base, dir = statSync(o).isDirectory(); mkdirSync(d, { recursive: true });
  let archivo = "", portada = "", aviso = "";
  if (p.formato === "carrusel") {
    const xs = dir ? readdirSync(o).filter((f) => IMAGEN.test(f)).sort((a, b) => a.localeCompare(b, "es", { numeric: true })).map((f) => join(o, f)) : IMAGEN.test(o) ? [o] : []; if (!xs.length) throw new Malo("No veo imágenes ahí"); if (xs.length > 10) throw new Malo("Un carrusel admite 10 láminas como mucho");
    xs.forEach((f, i) => { const s = join(d, `slide-${String(i + 1).padStart(2, "0")}.png`); if (/\.png$/i.test(f)) copyFileSync(f, s); else execFileSync("ffmpeg", ["-y", "-v", "error", "-i", f, s], { windowsHide: true, timeout: 30_000 }); }); archivo = portada = join(d, "slide-01.png");
  } else {
    if (dir || !VIDEO.test(o)) throw new Malo("Tiene que ser un vídeo: mp4, mov o webm"); archivo = join(d, basename(o)); if (archivo !== o) copyFileSync(o, archivo);
    portada = join(d, "portada.jpg"); try { execFileSync("ffmpeg", ["-y", "-v", "error", "-ss", "1", "-i", archivo, "-frames:v", "1", "-vf", "scale=1080:-2", portada], { windowsHide: true, timeout: 30_000, stdio: "pipe" }); } catch { aviso = "No he podido leer ese vídeo. Puede estar dañado: ábrelo antes de aprobarlo."; } if (!existsSync(portada)) portada = "";
  }
  const n = guardarPieza({ ...conHito(p, p.formato === "carrusel" ? "Traes las láminas hechas" : "Traes el vídeo hecho"), estado: "por aprobar", archivo, portada, trabajo: "", metodo: "archivo", ...(aviso ? { notas: [...p.notas, aviso] } : {}), versiones: [...antes, { archivo, portada, metodo: "Traído por ti", trabajo: "", fecha: ahora() }] }); escribirEntrega(p.serie); return n;
}
export function elegirVersion(id: string, archivo: string) {
  const p = pieza(id); libre(p, "cambiar de versión"); const v = versionesDe(p).find((x) => x.archivo === archivo); if (!v) throw new Malo("Esa versión ya no está"); if (v.archivo === p.archivo) return p;
  return guardarPieza({ ...conHito(p, `Vuelves a otra versión: ${v.metodo}`), versiones: versionesDe(p), archivo: v.archivo, portada: v.portada, trabajo: v.trabajo, estado: "por aprobar" });
}
export function producirPieza(id: string, metodo: string, datos: Record<string, any> = {}, confirmado = false): Pieza {
  const p = pieza(id); libre(p, "hacer otra versión"); const m = metodosDe(p).find((x) => x.id === metodo); if (!m) throw new Malo("Ese método no sirve para esta pieza"); if (m.falta) throw new Malo(m.falta);
  if (metodo === "archivo") return traerArchivo(p, txt(datos.archivo, 500));
  const g = p.sinGuion || p.formato === "carrusel" ? null : guionDe(p), tuya = ["editar-reel", "reel-rico", "clip"].includes(metodo);
  if (g && !p.guionVale && g.estado !== "aprobado" && !tuya) throw new Malo("Antes decide el guion: pásalo por el revisor o acéptalo tal cual"); if (!g && !p.sinGuion && !tuya && p.formato !== "carrusel") throw new Malo("Falta el guion. Pídelo o di que va sin guion");
  const frases = g ? frasesDe(g) : undefined, d = Object.fromEntries(Object.entries(datos).filter(([, v]) => typeof v === "string" && v.trim()).map(([k, v]) => [k, String(v).slice(0, 4000)])) as Record<string, string>;
  let t: Trabajo;
  if (metodo === "flick") t = fabricar({ estilo: d.estilo ?? "", tema: [p.tema || p.gancho, !g ? p.encargo : ""].filter(Boolean).join(". "), ...(d.nota ? { nota: d.nota } : {}), pieza: p.id, ...(frases ? { frases } : {}) });
  else if (metodo === "clip") t = encolar({ tipo: "herramienta", nombre: `Cortar y pulir: ${p.gancho.slice(0, 50)}`, ejecutor: "clip-a-reel", datos: { momento: p.momento, gancho: p.gancho, pieza: p.id, nivel: d.acabado?.startsWith("rico") ? "medio" : "mínimo", brief: `${p.encargo || p.tema || ""}\n\nGancho literal: ${p.gancho}${estiloSemana(p.serie)}` }, pieza: p.id });
  else { const b = [`De qué va: ${p.tema || p.gancho}`, p.encargo, `Gancho literal: ${p.gancho}`, p.objetivo && objetivo(p.objetivo) ? `Qué se pide al final: ${objetivo(p.objetivo)!.peticion}` : "", p.angulo && `Ángulo: ${p.angulo}`, p.nivel && `Nivel de edición: ${p.nivel} (mínimo, texto y voz; medio, con imágenes; máximo, escenas completas animadas)`, estiloSemana(p.serie).trim()].filter(Boolean).join("\n"); t = producir(metodo, { ...d, brief: b, gancho: p.gancho, titulo: d.titulo || p.tema || p.gancho, segundos: g ? String(duraDe(g)) : d.segundos || String(p.segundos ?? 30), ...(frases ? { frases } : {}) }, { pieza: p.id, confirmado, nombre: `${m.nombre}: ${p.gancho}`.slice(0, 90) }); }
  return guardarPieza({ ...p, estado: "en produccion", trabajo: t.id, metodo, metodoDatos: d, notas: p.notas.filter((x) => !x.startsWith(NO_SOLA)) });
}
/** Parar lo que esté en marcha con esta pieza, sea un agente o un render. */
export function pararPieza(id: string) { const q = pieza(id); let xs = deLaPieza(q).filter((t) => VIVO.includes(t.estado)); if (!xs.length && q.serie !== SUELTAS) xs = trabajos().filter((t) => t.datos.agente === "productor" && t.datos.serie === q.serie && VIVO.includes(t.estado)); if (!xs.length) throw new Malo("No hay nada en marcha"); const p = pieza(id); if (p.auto) guardarPieza({ ...p, auto: null }); for (const t of xs) cancelar(t.id); return pieza(id); }

/** «Hacer otra como esta»: mismo planteamiento, tema nuevo. */
export function otraComo(id: string, tema: string): Pieza { const p = pieza(id), g = guionDe(p); const n = nuevaEnTaller({ tema, formato: p.formato, segundos: p.segundos ?? 30, objetivo: p.objetivo ?? "", angulo: p.angulo, encargo: `Repite lo que funcionó en «${p.gancho}»: mismo mecanismo, otro tema.${p.angulo ? ` Ángulo: ${p.angulo}.` : ""}${g ? ` Su estructura: ${g.cuerpo.map((x) => x.voz).join(" / ").slice(0, 900)}` : ""}`, desde: p.formato === "carrusel" ? "apuntar" : "escribir" }); return n; }

/** Otra variante de la misma pieza, con otro gancho, para probar cuál engancha más. */
export function nuevaVariante(id: string, gancho: string): Pieza {
  const p = pieza(id), g = guionDe(p); if (!g) throw new Malo("Primero hace falta el guion"); const h = txt(gancho, 300); if (!h) throw new Malo("Di el gancho de la variante"); const usadas = serie(p.serie).piezas.filter((x) => x.codigo === p.codigo), v = ["A", "B", "C", "D"].find((l) => !usadas.some((x) => x.variante === l)); if (!v) throw new Malo("Ya tiene cuatro variantes");
  if (usadas.some((x) => x.estado !== "descartada" && plano(x.gancho) === plano(h))) throw new Malo("Ya hay una variante con ese gancho");
  const n: Guion = { ...g, id: nuevoId(h), titulo: `${g.titulo.replace(/ · [B-D]$/, "")} · ${v}`, ganchos: [h, ...g.ganchos.filter((x) => plano(x) !== plano(h))].slice(0, 10), elegido: 0, estado: "borrador", nota: 0, veredicto: "", arreglos: [], previas: [], rehacer: null };
  const k = frasesDe({ ganchos: [h, ...new Set([...n.ganchos, ...g.ganchos])], elegido: 0, cuerpo: g.cuerpo, cierre: "" }), d = k.length - g.cuerpo.length; n.cuerpo = k.map((x, i) => ({ ...(g.cuerpo[i - d] ?? {}), ...x }));
  const q = nuevaPieza({ serie: p.serie, codigo: p.codigo, variante: v, formato: p.formato, gancho: h, tema: p.tema ?? "", encargo: p.encargo ?? "", segundos: p.segundos ?? 30, idea: p.idea ?? "", objetivo: p.objetivo ?? "", angulo: p.angulo, nivel: p.nivel, texto: p.texto, guion: n.id, destino: "prueba", hitos: [{ cuando: ahora(), que: `La sacas de la variante ${p.variante}, con otro gancho` }] }); guardarGuion({ ...n, pieza: q.id }); return q;
}
/** Lo mismo en otro formato: del reel, un carrusel, o al revés. */
export function otroFormato(id: string): Pieza {
  const p = pieza(id), g = guionDe(p), f = p.formato === "carrusel" ? "reel" : "carrusel", ya = piezas().find((x) => x.formato === f && x.estado !== "descartada" && x.de === p.id); if (ya) return ya;
  const n = nuevaEnTaller({ tema: p.tema || p.gancho, gancho: p.gancho, formato: f, objetivo: p.objetivo ?? "", angulo: p.angulo, segundos: p.segundos ?? 30, encargo: `${p.encargo ?? ""}${g ? `\nCuenta lo mismo que este guion: ${frasesDe(g).map((x) => x.voz).join(" ")}` : ""}`.trim(), desde: "apuntar" }); return guardarPieza({ ...n, de: p.id });
}
/** Un trabajo suelto terminado se convierte en pieza, para poder aprobarlo y publicarlo. */
export function adoptarTrabajo(id: string): Pieza {
  const t = trabajo(id); if (t.pieza && existe("piezas", t.pieza)) return pieza(t.pieza); const ya = piezas().find((p) => p.versiones?.some((v) => v.trabajo === id)); if (ya) return ya;
  const f = t.salidas.find((x) => VIDEO.test(x) && existsSync(x)) ?? t.salidas.find((x) => /slide-0*1\.png$/i.test(x) && existsSync(x)); if (t.estado !== "terminado" || !f) throw new Malo("Ese trabajo no ha dejado un vídeo ni un carrusel");
  const car = !VIDEO.test(f), nombre = t.nombre.replace(/^[^:]{0,40}: /, ""), p = nuevaEnTaller({ tema: String(t.datos.tema ?? "") || nombre, gancho: String(t.datos.gancho ?? "") || nombre, formato: car ? "carrusel" : "reel", desde: "directo", encargo: String(t.datos.brief ?? "").slice(0, 2000) });
  const v = { archivo: f, portada: t.salidas.find((x) => /(portada.*\.jpg|slide-0*1\.png)$/i.test(x)) ?? "", metodo: metodoDe(t), trabajo: t.id, fecha: t.terminado }; const n = guardarPieza({ ...p, estado: "por aprobar", archivo: v.archivo, portada: v.portada, trabajo: t.id, versiones: [v], sinGuion: true }); escribirEntrega(p.serie); return n;
}
/** Un guion suelto entra en el Taller con el vídeo que ya se le hubiera hecho. */
export function adoptarGuion(id: string): Pieza {
  const ya = piezas().find((p) => p.guion === id); if (ya) return ya; const g = leer<Guion>("guiones", id), s = serieSueltas(), con = new Set(piezas().map((p) => p.idea)), i = listar<Idea>("ideas").find((x) => x.estado === "usada" && !con.has(x.id) && ((x.fuente && x.fuente === g.origen && plano(x.titulo) === plano(g.titulo)) || g.origen === `Idea: ${x.titulo}`));
  const p = nuevaPieza({ serie: s.id, codigo: siguienteCodigo(s, "reel"), variante: "A", formato: "reel", gancho: g.ganchos[g.elegido] ?? g.titulo, tema: g.titulo, guion: g.id, idea: i?.id ?? "", segundos: Number(/(\d+)/.exec(g.formato)?.[1] ?? 30), texto: g.textos[0] ?? "", creada: g.creado });
  const vs = trabajos().filter((t) => t.estado === "terminado" && !t.pieza && t.nombre === `Reel: ${g.titulo}`).reverse().flatMap((t) => { const f = t.salidas.find((x) => VIDEO.test(x) && existsSync(x)); return f ? [{ archivo: f, portada: t.salidas.find((x) => /portada.*\.jpg$/i.test(x)) ?? "", metodo: metodoDe(t), trabajo: t.id, fecha: t.terminado }] : []; }), v = vs.at(-1);
  guardarGuion({ ...g, pieza: p.id }); return v ? guardarPieza({ ...p, estado: "por aprobar", guionVale: true, archivo: v.archivo, portada: v.portada, trabajo: v.trabajo, versiones: vs }) : p;
}
/** Los guiones de antes del Taller entran una vez. Los rechazados se quedan en el banco. */
export function adoptarSueltos() { const con = new Set(piezas().map((p) => p.guion)); for (const g of listar<Guion>("guiones").filter((x) => !x.pieza && !con.has(x.id) && x.estado !== "rechazado").sort((a, b) => a.creado.localeCompare(b.creado))) adoptarGuion(g.id); }

/** Piloto: si la persona dejó elegido el método, en cuanto el guion está aprobado se fabrica solo. Siempre a 0 €. */
function seguirSola(id: string) {
  const p = pieza(id); if (!p.auto || p.estado !== "borrador") return; const s = situacion(p); if (s.paso !== "metodo" || s.turno !== "tú") return;
  const a = p.auto; guardarPieza({ ...p, auto: null }); try { producirPieza(id, a.metodo, a.datos); } catch (e) { const q = pieza(id); guardarPieza({ ...q, notas: [...q.notas, `${NO_SOLA}: ${(e as Error).message}`] }); }
}
cuandoAcabe((t) => { if (t.pieza && t.estado === "terminado" && ["guionista", "revisor"].includes(String(t.datos.agente)) && existe("piezas", t.pieza)) seguirSola(t.pieza); });

/** Semana elegida: qué hace la máquina sola. */
export function arrancarSemana(s: Serie, modo: string, palabra: string) {
  if (modo === "todo") lanzar("productor", { serie: s.id });
  if (modo === "guiones") for (const p of s.piezas.filter((x) => x.variante === "A" && x.formato !== "carrusel" && !x.momento)) escribirGuion(p.id, {});
  if (modo !== "nada") { lanzar("publicador", { serie: s.id }); if (palabra) lanzar("captador", { palabra, serie: s.id }); }
}
export const FORMATOS_PIEZA = new Set(FORMATOS.filter((f) => f.grupo !== "Copiar y medir" || f.id === "copiar-carrusel").map((f) => f.id).filter((id) => !["exportar", "storyboard"].includes(id)));
/** Lo que se lanza desde Forge a mano también nace como pieza. */
export function piezaDeForge(id: string, datos: Record<string, any>): Pieza | null { if (!FORMATOS_PIEZA.has(id)) return null; const t = txt(datos.gancho, 300) || corto(txt(datos.brief)) || formato(id)!.nombre; return nuevaEnTaller({ tema: t, encargo: txt(datos.brief, 4000), formato: id.includes("carrusel") ? "carrusel" : "reel", desde: "directo" }); }
