import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { TIPOS_ANGULO } from "../compartido/tipos.ts";
import type { Agente, CampoFormulario, Decision, Formato, FotoGuion, Grabacion, Guion, Idea, Pieza, Propuesta, Proyecto, Recurso, Tarea, Trabajo } from "../compartido/tipos.ts";
import { FORMATOS, formato } from "../compartido/formatos.ts";
import { N, R, RAIZ } from "./config.ts";
import { detallePublico, rellenar, vetada, vetadasTexto } from "./negocio.ts";
import { Malo, NoEsta, existe, guardar, interpretar, leer, listar, nuevoId } from "./boveda.ts";
import { encolar, registrar, trabajos, type Contexto } from "./trabajos.ts";
import { pedirAClaude, type Encargo } from "./claude.ts";
import { ahora, dia, diaSemana } from "./fechas.ts";
import { SUELTAS, cambiarPieza, conHito, cuerpoPropuesta, escribirEntrega, guardarPieza, pieza, piezas, serie, series } from "./series.ts";
import { claveMomento, deClave, encajar, frasesDe, guardarGrabacion } from "./momentos.ts";
import { guardarIdea, ideas, informe } from "./competencia.ts";
import { angulosGanadores, resultados } from "./publicar.ts";
import { marca, producir } from "./forge.ts";
import { sesiones } from "./sesiones.ts";
import { frasesDe as frasesGuion, plano } from "../compartido/guion.ts";
import { embudo, objetivos, textoFoco, textoObjetivo } from "./embudo.ts";

interface Ficha { nombre: string; modelo: string; papel: string; entrada: string; salida: string; grupo?: string }
function ficha(id: string): Ficha & { cuerpo: string } {
  const f = join(RAIZ, "agentes", `${id}.md`); if (!/^[a-z-]+$/.test(id) || !existsSync(f)) throw new NoEsta("Ese agente no existe");
  const t = readFileSync(f, "utf8"); return { ...interpretar<Ficha>(t), cuerpo: rellenar(t.replace(/^---[\s\S]*?\n---\s*\n/, "").trim()) };
}
export const s = (o: Record<string, object>, required = Object.keys(o)) => ({ type: "object", properties: o, required });
export const T = { type: "string" }; const N10 = { type: "number", minimum: 0, maximum: 10 }, N100 = { type: "number", minimum: 0, maximum: 100 }; export const L = (items: object, minItems = 0, maxItems = 60) => ({ type: "array", items, minItems, maxItems });
const pedir = <X,>(c: Contexto, id: string, prompt: string, esquema: object, o: Partial<Encargo> = {}) => {
  const f = ficha(id); return pedirAClaude<X>(c, { sistema: f.cuerpo, modelo: f.modelo, esquema, prompt: `Hoy es ${dia()} (hora de Madrid).\n\n${prompt}`, ...o });
};
export { pedir as pedirAgente };
const cat = (f: string, max = 14_000) => (existsSync(f) ? readFileSync(f, "utf8").slice(0, max) : "");
export const publicoTexto = () => publico();
const publico = () => `NEGOCIO: ${N.nombre}${N.lugar ? ` (${N.lugar})` : ""}. TONO: ${N.tono}\n\nPÚBLICO:\n${detallePublico()}`;

/* ── Investigador ── */
const IDEA = s({ titulo: T, gancho: T, mecanismo: T, serie: T, fuente: T, puntos: N100, notas: T });
registrar("a:investigador", async (c) => {
  const novedades = c.t.datos.que === "novedades oficiales", ya = ideas().map((i) => `- ${i.titulo}`).slice(0, 60).join("\n") || "Ninguna.";
  if (novedades) {
    const r = await pedir<{ ideas: (Idea & { fecha: string })[] }>(c, "investigador", `Busca novedades publicadas en los últimos 45 días que afecten a este público: ${N.publico}. Zona: ${N.lugar || "España"}. Fuentes: ${N.fuentesOficiales}. Abre cada página antes de usarla y copia su enlace exacto en «fuente» y su fecha en «fecha» (AAAA-MM-DD). Máximo 8. «mecanismo» = «noticia que afecta».\n\nYa apuntadas, no las repitas:\n${ya}`, s({ ideas: L(s({ ...IDEA.properties, fecha: T }), 0, 8) }), { herramientas: ["WebSearch", "WebFetch"], tope: 20 * 60_000 });
    const ok = r.ideas.filter((i) => /^https:\/\//.test(i.fuente) && /^\d{4}-\d{2}-\d{2}$/.test(i.fecha)); for (const i of ok) guardarIdea({ ...i, id: undefined, tipo: "novedad", notas: `Publicado el ${i.fecha}. ${i.notas}` } as Partial<Idea> & { titulo: string });
    c.log(`${ok.length} novedades con fuente y fecha`); return [];
  }
  const inf = informe(); if (!inf.destacadas.length) throw new Malo("Primero hay que leer las cuentas de la competencia");
  const lista = inf.destacadas.slice(0, 40).map((p) => ({ cuenta: p.cuenta, texto: p.titulo, enlace: p.enlace, vistas: p.vistas, veces_su_mediana: p.veces, segundos: p.duracion, fecha: p.publicada.slice(0, 10) }));
  const r = await pedir<{ ideas: Idea[] }>(c, "investigador", `Piezas que triplican la mediana de su cuenta:\n${JSON.stringify(lista)}\n\nIdeas que ya tenemos, no las repitas:\n${ya}\n\nDame 10 ideas nuevas para ${N.nombre}. Cada gancho, en 10 palabras o menos y sin preguntar. En «fuente» copia el enlace de la pieza de la que sale el mecanismo. «serie» es una de: Novato contra pro, Del 1 al 10, Lo que cambia este mes, Hecho delante de ti, El cliente pregunta, Un oficio por dentro.`, s({ ideas: L(IDEA, 3, 12) }));
  const validos = new Set(lista.map((p) => p.enlace)), ok = r.ideas.filter((i) => validos.has(i.fuente)); if (!ok.length) throw new Error("Las ideas no enlazaban piezas de la lista");
  for (const i of ok) guardarIdea({ ...i, id: undefined, tipo: "competencia" } as Partial<Idea> & { titulo: string }); c.log(`${ok.length} ideas con enlace`); return [];
});

/* ── Guionista con el revisor: tres vueltas como mucho ── */
const GUION = s({ titulo: T, angulo: { type: "string", enum: [...TIPOS_ANGULO] }, ganchos: L(T, 3, 10), elegido: { type: "integer", minimum: 0, maximum: 9 }, cuerpo: L(s({ voz: T, pantalla: T, imagen: T }), 3, 30), cierre: T, textos: L(T, 1, 3), fuentes: L(T, 0, 10) });
const NOTA = s({ nota: N100, veredicto: { type: "string", enum: ["APROBADA", "APROBADA CON ARREGLOS", "RECHAZADA"] }, fallos_duros: L(T), arreglos: L(T) });
interface Nota { nota: number; veredicto: string; fallos_duros: string[]; arreglos: string[] }
type Crudo = { angulo?: string } & Pick<Guion, "titulo" | "ganchos" | "elegido" | "cuerpo" | "cierre" | "textos" | "fuentes">;
export const textoGuion = (g: Crudo) => `# ${g.titulo}\n\n## Ganchos\n\n${g.ganchos.map((x, i) => `${i + 1}. ${x}${i === g.elegido ? " ← elegido" : ""}`).join("\n")}\n\n## Guion\n\n${g.cuerpo.map((p) => `- **Voz:** ${p.voz}\n  **Pantalla:** ${p.pantalla}\n  **Imagen:** ${p.imagen}`).join("\n")}\n\n## Cierre\n\n${g.cierre}\n\n## Textos del post\n\n${g.textos.map((x) => `- ${x}`).join("\n")}${g.fuentes.length ? `\n\n## Fuentes\n\n${g.fuentes.map((x) => `- ${x}`).join("\n")}` : ""}`;
export const guardarGuion = (g: Guion) => guardar("guiones", g, `${textoGuion(g)}\n\n## Revisión\n\n${g.nota ? `${g.nota}/100 · ${g.veredicto}\n${g.arreglos.map((x) => `- ${x}`).join("\n")}` : "Sin revisar."}`);
/** Lo que se puede comprobar sin opinar. */
export function comprobarGuion(g: Crudo): string[] {
  const m: string[] = [], gancho = g.ganchos[g.elegido] ?? "";
  if (!gancho) m.push("El gancho elegido no existe"); if (gancho.split(/\s+/).length > 10) m.push("El gancho pasa de 10 palabras"); if (/[¿?]/.test(gancho)) m.push("El gancho es una pregunta");
  if (vetada(`${gancho} ${g.cuerpo.slice(0, 2).map((x) => `${x.voz} ${x.pantalla}`).join(" ")}`)) m.push(`Al principio usa una palabra vetada (${vetadasTexto})`);
  const cifras = g.cuerpo.some((x) => /\d+([.,]\d+)?\s?(%|€|euros|por ciento)/i.test(`${x.voz} ${x.pantalla}`)); if (cifras && !g.fuentes.some((f) => /^https?:\/\//.test(f))) m.push("Hay cifras sin enlace a la fuente");
  if (g.cuerpo.some((x) => x.pantalla.trim() && x.pantalla.trim().toLowerCase() === x.voz.trim().toLowerCase())) m.push("El texto en pantalla repite la voz");
  return m;
}
async function evaluar(c: Contexto, texto: string, vuelta = 0): Promise<Nota> {
  return pedir<Nota>(c, "revisor", `Revisa esta pieza${vuelta ? ` (vuelta ${vuelta})` : ""}. Es un guion sin montar: se hará con dibujo animado, voz y sonido.\n\n<pieza>\n${texto}\n</pieza>`, NOTA);
}
const peor = (n: Nota) => (n.fallos_duros.length ? n.nota - 100 : n.nota);
registrar("a:guionista", async (c) => {
  const d = c.t.datos, idea = d.idea ? leer<Idea>("ideas", String(d.idea)) : null, pz = c.t.pieza ? pieza(c.t.pieza) : null, previo = d.guion ? leer<Guion>("guiones", String(d.guion)) : null;
  const tema = String(d.tema ?? "").trim() || idea?.titulo || previo?.titulo || pz?.tema || ""; if (!tema) throw new Malo("Di sobre qué va el guion o elige una idea");
  const segundos = Math.min(180, Math.max(10, Number(d.segundos ?? pz?.segundos ?? 30))), fijo = pz && pz.serie !== SUELTAS ? pz.gancho : ""; // el gancho que la persona eligió en la semana no se toca
  const pide = (Array.isArray(d.arreglos) ? d.arreglos.map(String) : []).filter(Boolean), nota = String(d.nota ?? "").trim();
  const base = `${publico()}\n\nTEMA: ${tema}\n${pz?.encargo ? `ENCARGO DE ${N.persona}: ${pz.encargo}\n` : ""}${pz?.objetivo ? `${textoObjetivo(pz.objetivo)}\n` : ""}${idea ? `Gancho de partida, solo como idea (reescríbelo si pasa de 10 palabras o pregunta): ${idea.gancho}\nMecanismo que funciona: ${idea.mecanismo}\nFuente: ${idea.fuente}\nNotas: ${idea.notas}\n` : ""}${fijo ? `GANCHO ELEGIDO POR ${N.persona}, se usa tal cual y va el primero de la lista: ${fijo}\n` : ""}${pz?.angulo ? `Ángulo elegido: ${pz.angulo}\n` : ""}${nota && !previo ? `NOTA DE ${N.persona}: ${nota}\n` : ""}Duración: ${segundos} s, unas ${Math.round(segundos * 2.4)} palabras de voz.\n\nLa app rechaza el guion si el gancho elegido pasa de 10 palabras, lleva interrogación${vetadasTexto ? ` o usa ${vetadasTexto}` : ""}. La primera frase de voz es ese gancho.\n\nEn «ganchos» va solo la frase que se dice, sin recuento de palabras, notas ni explicaciones. Lo mismo en voz, pantalla y cierre.\n\nEscribe el guion con al menos 5 ganchos y di cuál eliges (posición desde 0). «angulo» es el tipo que más se parece, de la lista cerrada. El vídeo se hará con dibujo animado y voz, sin grabar a nadie. «textos» son hasta tres versiones del texto del post.`;
  let g: Crudo | null = previo, n: Nota = { nota: previo?.nota ?? 0, veredicto: previo?.veredicto ?? "", fallos_duros: [], arreglos: pide }, vueltas = 0; let mejor: { g: Crudo; n: Nota } | null = null;
  for (let i = 0; i < 3; i++) {
    const orden = i === 0 && previo ? `${N.persona} ha leído esta versión y quiere que la cambies. ${nota ? `Lo que pide, y manda sobre todo lo demás: ${nota}\n` : ""}${pide.length ? `Arreglos del revisor que quiere aplicar:\n${pide.map((x) => `- ${x}`).join("\n")}\n` : ""}Lo que no se menciona se queda igual, palabra por palabra.` : `El revisor le ha puesto ${n.nota}/100. Reescríbela arreglando esto, sin perder lo que funciona${nota && previo ? ` ni lo que pidió ${N.persona} (${nota})` : ""}:\n${[...n.fallos_duros, ...n.arreglos].map((x) => `- ${x}`).join("\n")}`;
    g = await pedir<Crudo>(c, "guionista", g ? `${base}\n\nVERSIÓN ANTERIOR:\n${textoGuion(g)}\n\n${orden}` : base, GUION); vueltas = i + 1;
    if (fijo) { const k = g.ganchos.findIndex((x) => plano(x) === plano(fijo)); g = k >= 0 ? { ...g, elegido: k } : { ...g, ganchos: [fijo, ...g.ganchos].slice(0, 10), elegido: 0 }; }
    else { const vale = g.ganchos.findIndex((x) => x.split(/\s+/).length <= 10 && !/[¿?]/.test(x) && !vetada(x)), el = g.ganchos[g.elegido] ?? "";
      if (vale >= 0 && (el.split(/\s+/).length > 10 || /[¿?]/.test(el) || vetada(el))) { g = { ...g, elegido: vale }; c.log(`El gancho elegido no cumplía; se usa «${g.ganchos[vale]}»`); } }
    const duros = comprobarGuion(g).filter((x) => !fijo || !/^El gancho/.test(x)); n = await evaluar(c, textoGuion(g), vueltas);
    n = { ...n, fallos_duros: [...duros, ...n.fallos_duros] }; c.log(`Vuelta ${vueltas}: ${n.nota}/100, ${n.veredicto}${duros.length ? ` · la app ha visto: ${duros.join("; ")}` : ""}`);
    if (!mejor || peor(n) >= peor(mejor.n)) mejor = { g, n };
    if (!n.fallos_duros.length && n.nota >= 80) break;
  }
  ({ g, n } = mejor!); // si la última vuelta salió peor, se queda la mejor
  const { angulo, ...limpio } = g!, x: Guion = { ...limpio, id: previo?.id ?? nuevoId(g!.titulo), creado: previo?.creado ?? ahora(), serie: idea?.serie ?? previo?.serie ?? String(d.serie ?? ""), formato: `Reel de ${segundos} s`, origen: previo?.origen ?? (idea?.fuente || (idea ? `Idea: ${idea.titulo}` : "Encargo tuyo")), estado: estadoNota(n), nota: n.nota, veredicto: n.veredicto, arreglos: [...n.fallos_duros, ...n.arreglos], vueltas, ...(previo ? conPrevia(previo) : {}), pieza: pz?.id ?? previo?.pieza ?? "" };
  guardarGuion(x); if (idea) guardarIdea({ ...leer<Idea>("ideas", idea.id), estado: "usada" });
  if (pz) { const p = pieza(pz.id), h = x.ganchos[x.elegido]!; if (!p.externo && !["confirmada", "publicada"].includes(p.estado)) guardarPieza({ ...p, guion: x.id, guionVale: false, sinGuion: false, gancho: fijo || h, angulo: p.angulo || angulo || "", texto: p.texto.trim() ? p.texto : x.textos[0] ?? "" }); hermanas(pieza(pz.id), x); }
  c.apuntar({ datos: { ...c.t.datos, guion: x.id, dejo: `Guion de ${x.cuerpo.length} frases, ${x.nota}/100 en ${vueltas} ${vueltas === 1 ? "vuelta" : "vueltas"}` } }); return [];
});
export const fotoGuion = (g: Guion): FotoGuion => ({ ganchos: g.ganchos, elegido: g.elegido, cuerpo: g.cuerpo, cierre: g.cierre, textos: g.textos, nota: g.nota, veredicto: g.veredicto, arreglos: g.arreglos, estado: g.estado });
/** El guion que había pasa a las versiones de antes. Se guardan ocho. */
export const conPrevia = (g: Guion) => ({ previas: [...(g.previas ?? []), fotoGuion(g)].slice(-8), rehacer: null });
const estadoNota = (n: Nota): Guion["estado"] => (n.fallos_duros.length ? "rechazado" : n.nota >= 80 ? "aprobado" : n.nota >= 65 ? "con arreglos" : "rechazado");
/** Las variantes B, C y D cuentan lo mismo con otro gancho: heredan el guion de la A y cada una cambia su primera frase. */
export function hermanas(p: Pieza, g: Guion) {
  if (p.serie === SUELTAS || p.variante !== "A" || !(p.guionVale || g.estado === "aprobado")) return; // un guion tumbado no se hereda
  for (const h of serie(p.serie).piezas.filter((x) => x.codigo === p.codigo && x.id !== p.id && x.estado === "borrador" && !x.guion && !x.sinGuion)) {
    const y: Guion = { ...g, id: nuevoId(h.gancho), titulo: `${g.titulo} · ${h.variante}`, ganchos: [h.gancho, ...g.ganchos.filter((k) => plano(k) !== plano(h.gancho))].slice(0, 10), elegido: 0, estado: "borrador", nota: 0, veredicto: "", arreglos: [], previas: [], rehacer: null, pieza: h.id };
    y.cuerpo = frasesGuion({ ...y, cierre: "" }).map((f, i) => ({ ...(g.cuerpo[i] ?? {}), ...f })); guardarGuion(y); guardarPieza({ ...conHito(h, "Hereda el guion de la variante A, con su gancho", "La app"), guion: y.id, texto: h.texto.trim() ? h.texto : g.textos[0] ?? "" });
  }
}
registrar("a:revisor", async (c) => {
  const id = String(c.t.datos.guion ?? ""), texto = id ? textoGuion(leer<Guion>("guiones", id)) : String(c.t.datos.texto ?? ""); if (!texto.trim()) throw new Malo("Pega un texto o elige un guion");
  const n = await evaluar(c, texto); c.apuntar({ datos: { ...c.t.datos, nota: n, dejo: `${n.nota}/100, ${n.veredicto.toLowerCase()}` } });
  if (id) { const g = leer<Guion>("guiones", id); if (textoGuion(g) !== texto) { c.log("El guion ha cambiado mientras se revisaba: la nota no se le pone"); return []; } const pz = c.t.pieza && existe("piezas", c.t.pieza) ? pieza(c.t.pieza) : null, duros = comprobarGuion(g).filter((x) => !pz || pz.serie === SUELTAS || !/^El gancho/.test(x)), t = { ...n, fallos_duros: [...duros, ...n.fallos_duros] }; guardarGuion({ ...g, nota: n.nota, veredicto: n.veredicto, arreglos: [...t.fallos_duros, ...n.arreglos], estado: estadoNota(t) }); if (pz) hermanas(pieza(pz.id), leer<Guion>("guiones", id)); }
  return [];
});

/* ── Texto del post ── */
registrar("a:post", async (c) => {
  const p = pieza(c.t.pieza), g = p.guion && existe("guiones", p.guion) ? leer<Guion>("guiones", p.guion) : null, nota = String(c.t.datos.nota ?? "").trim(), s0 = serie(p.serie);
  const r = await pedir<{ textos: string[] }>(c, "guionista", `${publico()}\n\nEscribe tres versiones, distintas de verdad, del texto que acompaña a esta publicación en ${p.red}. De dos a cuatro frases y una sola petición. No repitas el gancho tal cual ni cuentes entero lo que ya se ve.\n\nPIEZA: ${p.formato === "carrusel" ? "carrusel" : "vídeo corto"}\nGancho: ${p.gancho}\nDe qué va: ${p.tema || p.gancho}\n${p.encargo ? `Encargo: ${p.encargo}\n` : ""}${g ? `Guion: ${frasesGuion(g).map((x) => x.voz).join(" ")}\n` : ""}${textoObjetivo(p.objetivo ?? "")}\n${s0.palabra ? `Palabra de la semana, solo si encaja: ${s0.palabra}\n` : ""}${p.texto.trim() ? `Texto que hay ahora, para no repetirlo: ${p.texto}\n` : ""}${nota ? `NOTA DE ${N.persona}, manda sobre lo demás: ${nota}\n` : ""}`, s({ textos: L(T, 3, 3) }));
  const q = pieza(p.id); guardarPieza({ ...q, textos: [...r.textos, ...(q.textos ?? [])].slice(0, 6), texto: q.texto.trim() || q.externo || q.estado === "publicada" ? q.texto : r.textos[0]! }); c.apuntar({ datos: { ...c.t.datos, dejo: "Tres textos para el post" } }); return [];
});
export function escribirPost(id: string, nota: string): Trabajo { const p = pieza(id); if (p.externo || p.estado === "publicada") throw new Malo("Ya está en la red"); const ya = trabajos().find((t) => t.pieza === id && t.datos.agente === "post" && ["en cola", "en marcha", "en espera"].includes(t.estado)); return ya ?? encolar({ tipo: "agente", nombre: `Guionista: texto para «${p.gancho.slice(0, 50)}»`, ejecutor: "a:post", datos: { agente: "post", nota }, pieza: id }); }

/* ── Momentos ── */
registrar("a:momentos", async (c) => {
  const id = String(c.t.datos.grabacion ?? ""); if (!id) throw new Malo("Elige una grabación"); const g = leer<Grabacion>("grabaciones", id), fr = frasesDe(g); if (!fr.length) throw new Malo("Esa grabación todavía no está transcrita");
  const n = Math.min(12, Math.max(1, Math.round((g.duracion || fr.at(-1)!.fin) / 40))); const todos = [];
  for (let i = 0; i < fr.length; i += 380) { // las grabaciones largas se leen por tramos, con solape
    const t = fr.slice(Math.max(0, i - 20), i + 380), ini = Math.max(0, i - 20);
    const r = await pedir<{ momentos: Parameters<typeof encajar>[1] }>(c, "momentos", `Busca hasta ${n} momentos. Frases numeradas con su segundo:\n\n${t.map((f, k) => `${ini + k} [${f.ini.toFixed(1)}] ${f.texto}`).join("\n")}`, s({ momentos: L(s({ desde: { type: "integer", minimum: 0 }, hasta: { type: "integer", minimum: 0 }, resumen: T, problema: T, gancho: N10, utilidad: N10, tension: N10 }), 0, 12) }));
    todos.push(...r.momentos);
  }
  const corta = (g.duracion || 999) < 40, m = encajar(fr, todos, corta ? 5 : 18).slice(0, 12);
  guardarGrabacion({ ...leer<Grabacion>("grabaciones", id), momentos: m, estado: "lista", error: m.length ? "" : "No ha salido ningún momento que se entienda solo" }); c.log(`${m.length} momentos`); return [];
});

/* ── Analista ── */
registrar("a:analista", async (c) => {
  const f = await resultados({ destino: "feed" }), p = await resultados({ destino: "prueba" });
  const r = await pedir<{ lectura: string; repetir: string[]; dudas: string[] }>(c, "analista", `Regla de la app: ${f.regla}\n\nPERFIL: ${JSON.stringify({ tarjetas: f.tarjetas, cobertura: f.cobertura })}\nPRUEBAS: ${JSON.stringify({ tarjetas: p.tarjetas })}\nÁNGULOS: ${JSON.stringify(f.angulos)}\nConectado a la red: ${f.conectado ? "sí" : "no"}\n\nEscribe la lectura de la semana en menos de 120 palabras, qué ángulos repetir (solo los que cumplen la regla) y qué falta por saber.`, s({ lectura: T, repetir: L(T, 0, 6), dudas: L(T, 0, 6) }));
  const ok = new Set(f.angulos.filter((a) => a.suficiente && a.veces > 1).map((a) => a.angulo)); const rep = r.repetir.filter((x) => ok.has(x));
  guardar("informes", { id: `semana-${dia()}`, tipo: "semana", fecha: ahora(), lectura: r.lectura, repetir: rep, dudas: r.dudas }, `# Lectura del ${dia()}\n\n${r.lectura}\n\n## Repetir\n\n${rep.map((x) => `- ${x}`).join("\n") || "Nada todavía."}\n\n## Falta por saber\n\n${r.dudas.map((x) => `- ${x}`).join("\n")}`); return [];
});
export const lecturas = () => listar<{ id: string; tipo: string; fecha: string; lectura: string; repetir: string[]; dudas: string[] }>("informes").filter((x) => x.tipo === "semana").sort((a, b) => b.fecha.localeCompare(a.fecha));

/* ── Estratega ── */
/** El primero es la ficha propia, leída de Forge; los otros, para comparar. */
export function estilosSelector(): Propuesta["estilos"] {
  const c = marca().colores; return [{ id: "marca", nombre: "Tu marca", fondo: c.background ?? "#0f0f0e", tinta: c.text ?? "#f3f1ec", acento: c.success ?? "#3dbd78", letra: marca().letras.headline ?? "Geist" }, ...ESTILOS];
}
const ESTILOS = [
  { id: "mostaza", nombre: "Mostaza", fondo: "#15130f", tinta: "#fffaf0", acento: "#f0b429", letra: "Geist" }, { id: "claro", nombre: "Papel", fondo: "#f4efe4", tinta: "#1c1a17", acento: "#c8432b", letra: "Georgia" },
];
registrar("a:estratega", async (c) => {
  const d = c.t.datos, reels = Math.min(8, Math.max(1, Number(d.reels ?? 3))), car = Math.min(4, Math.max(0, Number(d.carruseles ?? 1))), g = d.grabacion ? leer<Grabacion>("grabaciones", String(d.grabacion)) : null;
  if (g && !g.momentos.length) throw new Malo("Esa grabación no tiene momentos todavía"); const ang = angulosGanadores(piezas()).filter((a) => a.suficiente), inf = informe();
  const objs = objetivos().filter((o) => o.activo), em = embudo(); const datos = { objetivos: objs.map((o) => ({ id: o.id, peso: o.peso, que: textoObjetivo(o.id) })), traen_clientes: em.piezas.filter((p) => p.contactos > 0).slice(0, 8), angulos_propios: ang.slice(0, 6), momentos: g?.momentos.map((m, i) => ({ numero: i, frase: m.frase, resumen: m.resumen, problema: m.problema, nota: m.total })), ideas: ideas().filter((i) => i.estado === "nueva" || i.estado === "elegida").slice(0, 25).map((i) => ({ titulo: i.titulo, gancho: i.gancho, mecanismo: i.mecanismo, puntos: i.puntos, fuente: i.fuente })), competencia: inf.destacadas.slice(0, 12).map((p) => ({ texto: p.titulo, veces: p.veces, segundos: p.duracion })), ya_hechas: series().slice(0, 4).flatMap((x) => x.piezas.map((p) => p.gancho)).slice(0, 40), guiones_aprobados: listar<Guion>("guiones").filter((x) => x.estado === "aprobado").slice(0, 10).map((x) => ({ titulo: x.titulo, gancho: x.ganchos[x.elegido] })) };
  const r = await pedir<{ nombre: string; aprendido: string; palabra: string; piezas: { tema: string; porque: string; formato: Formato; momento: number; angulos: { tipo: string; nombre: string; gancho: string; cuenta: string }[]; angulo_recomendado: number; nivel_recomendado: number; gancho_extra: string; objetivo: string }[] }>(c, "estratega", `${publico()}\n\n${textoFoco()}\n\nDATOS:\n${JSON.stringify(datos)}\n${d.nota ? `\nNOTA DE ${N.persona}: ${d.nota}\n` : ""}\nPrepara la semana: ${reels} reels y ${car} carruseles, en ese orden. ${g ? "Los reels salen de los momentos de la grabación: pon en «momento» su número; en lo demás, -1." : "No hay grabación: «momento» es -1 y nada depende de su cara."}\n«nombre» de la serie: corto, como un título. «aprendido»: en dos frases, qué dato manda esta semana y si es propio o de la competencia. «palabra»: una palabra en mayúsculas para comentar, o vacío si no toca captación. «objetivo» de cada pieza: a qué lleva. Reparte las que venden o captan según su peso; las que solo buscan que te conozcan llevan «alcance». Si alguna pieza anterior ya trajo contactos o clientes, sus temas mandan sobre las visitas. «tipo» del ángulo sale de la lista cerrada y los tres de una pieza son de tipos distintos; sirve para medir cuál funciona. «gancho_extra»: un cuarto gancho distinto para la variante D. Nivel recomendado: 0 mínimo, 1 medio, 2 máximo.`, s({ nombre: T, aprendido: T, palabra: T, piezas: L(s({ tema: T, porque: T, formato: { type: "string", enum: ["reel", "carrusel"] }, momento: { type: "integer", minimum: -1 }, angulos: L(s({ tipo: { type: "string", enum: [...TIPOS_ANGULO] }, nombre: T, gancho: T, cuenta: T }), 3, 3), angulo_recomendado: { type: "integer", minimum: 0, maximum: 2 }, nivel_recomendado: { type: "integer", minimum: 0, maximum: 2 }, gancho_extra: T, objetivo: { type: "string", enum: [...objs.map((o) => o.id), "alcance"] } }), reels + car, reels + car) }));
  let nr = 0, nc = 0;
  const p: Propuesta = { id: nuevoId(`${dia()} ${r.nombre}`), nombre: r.nombre, creada: ahora(), origen: g ? `Grabación: ${g.nombre}` : "Ideas y competencia", estilos: estilosSelector(), palabra: r.palabra.trim().toUpperCase().replace(/[^A-ZÁÉÍÓÚÑ0-9]/g, "").slice(0, 16), aprendido: r.aprendido, piezas: r.piezas.map((x) => {
    const m = g && x.momento >= 0 ? g.momentos[x.momento] : undefined;
    return { codigo: x.formato === "carrusel" ? `C${++nc}` : `R${++nr}`, formato: x.formato, tema: x.tema, porque: x.porque, angulos: x.angulos.map((a) => ({ ...a, origen: "" })), costes: ["0 €", "0 €", "0 € con código; 1,5-6 $ si lleva vídeo con IA"], fotogramas: [], recomendado: { angulo: x.angulo_recomendado, nivel: x.nivel_recomendado }, momento: m ? claveMomento(g!.id, m) : "", extra: x.gancho_extra, objetivo: x.objetivo };
  }) };
  if (g && /\.(mp4|mov|mkv|webm)$/i.test(g.archivo)) for (const x of p.piezas.filter((y) => y.momento)) { // maquetas con fotogramas reales de su vídeo
    const m = deClave(x.momento), dir = join(R.datos, "fotogramas");
    await c.ejecutar(process.execPath, ["-e", "require('fs').mkdirSync(process.argv[1],{recursive:true})", join(R.datos, "fotogramas")]);
    for (const [i, k] of [0.12, 0.5, 0.82].entries()) { const f = join(dir, `${p.id}-${x.codigo}-${i}.jpg`); try { await c.ejecutar("ffmpeg", ["-y", "-v", "error", "-ss", String(m.inicio + (m.fin - m.inicio) * k), "-i", g.archivo, "-frames:v", "1", "-vf", "scale=540:-2", f]); x.fotogramas.push(f); } catch { c.log(`Sin fotograma para ${x.codigo}`); } }
  }
  guardar("propuestas", p, cuerpoPropuesta(p)); c.apuntar({ datos: { ...c.t.datos, propuesta: p.id } }); return [];
});

/** Los colores y la letra que la persona eligió para toda la semana. */
export function estiloSemana(serieId: string): string {
  const e = listar<Propuesta>("propuestas").find((x) => x.eleccion?.serie === serieId), el = e?.estilos.find((x) => x.id === e.eleccion?.estilo);
  return el ? `\n\nEstilo elegido por ${N.persona}: «${el.nombre}». Fondo ${el.fondo}, tinta ${el.tinta}, color de acento ${el.acento}, titulares en ${el.letra}. Estos colores mandan sobre los de la marca; el logo no cambia.` : "";
}
/* ── Productor ── */
registrar("a:productor", async (c) => {
  const s0 = serie(String(c.t.datos.serie ?? "")), pend = s0.piezas.filter((p) => p.estado === "borrador" && (!c.t.datos.pieza || p.id === c.t.datos.pieza)); if (!pend.length) throw new Malo("No hay piezas en borrador en esa serie");
  const gratis = FORMATOS.filter((f) => f.pago === "nunca" && ["sin-cara", "carrusel", "presentacion"].includes(f.id)), prop = listar<Propuesta>("propuestas").find((x) => x.eleccion?.serie === s0.id);
  const r = await pedir<{ encargos: { pieza: string; formato: string; brief: string; texto: string; segundos: number }[] }>(c, "productor", `Serie «${s0.nombre}». Objetivo: ${s0.objetivo || "—"}. Palabra: ${s0.palabra || "ninguna"}.\nPiezas:\n${JSON.stringify(pend.map((p) => ({ pieza: p.id, codigo: p.codigo, variante: p.variante, formato: p.formato, gancho: p.gancho, angulo: p.angulo, nivel: p.nivel, objetivo: p.objetivo, notas: p.notas, momento: prop?.piezas.find((x) => x.codigo === p.codigo)?.momento || undefined })))}\n\nObjetivos: ${objetivos().map((o) => `${o.id} = ${textoObjetivo(o.id)}`).join("\n")}\nUna pieza de «alcance» no vende: pide guardar, seguir o contestar.\n\nFormatos de 0 €: ${JSON.stringify(gratis.map((f) => ({ id: f.id, que: f.descripcion })))}\nSi una pieza trae «momento», su formato es «editar-reel»: la app corta el clip y lo pule.\n\nUn encargo por pieza. «texto» es el texto de la publicación${s0.palabra ? "; solo la pieza de captación pide comentar la palabra" : ""}. «segundos» entre 20 y 45 (0 en carruseles).`, s({ encargos: L(s({ pieza: T, formato: { type: "string", enum: [...gratis.map((f) => f.id), "editar-reel"] }, brief: T, texto: T, segundos: { type: "number", minimum: 0, maximum: 60 } }), 1, 40) }));
  const est = estiloSemana(s0.id);
  let n = 0;
  for (const e of r.encargos) {
    if (!pend.some((x) => x.id === e.pieza)) continue; const p = pieza(e.pieza); if (p.estado !== "borrador") continue; // por si la has tocado mientras tanto
    const texto = p.texto.trim() ? p.texto : e.texto; const mom = prop?.piezas.find((x) => x.codigo === p.codigo)?.momento;
    if (p.formato === "carrusel" ? e.formato !== "carrusel" : e.formato === "carrusel") { c.log(`${p.codigo}: formato que no corresponde, se corrige`); e.formato = p.formato === "carrusel" ? "carrusel" : "sin-cara"; }
    if (mom) { const t = encolar({ tipo: "herramienta", nombre: `Cortar y pulir ${p.codigo} · ${p.variante}`, ejecutor: "clip-a-reel", datos: { momento: mom, gancho: p.gancho, pieza: p.id, nivel: p.nivel, brief: `${e.brief}\n\nGancho literal: ${p.gancho}\nTipo de ángulo: ${p.angulo}. Nivel de edición: ${p.nivel}.${est}` }, coste: "0 €" }); guardarPieza({ ...pieza(p.id), texto, estado: "en produccion", trabajo: t.id }); }
    else { const t = producir(e.formato === "editar-reel" ? "sin-cara" : e.formato, { brief: `${e.brief}\n\nGancho literal: ${p.gancho}\nÁngulo: ${p.angulo}. Nivel de edición: ${p.nivel}.${est}`, segundos: String(e.segundos || 30), laminas: "6", ...(p.guion && existe("guiones", p.guion) && p.formato !== "carrusel" ? { frases: frasesGuion(leer<Guion>("guiones", p.guion)) } : {}) }, { pieza: p.id, nombre: `${s0.nombre} ${p.codigo} ${p.variante}` }); guardarPieza({ ...pieza(p.id), texto, estado: "en produccion", trabajo: t.id }); }
    n++;
  }
  escribirEntrega(s0.id); c.apuntar({ datos: { ...c.t.datos, dejo: `${n} encargos para Forge` } }); c.log(`${n} encargos en cola`); return [];
});

/* ── Captador ── */
export const guardarRecurso = (r: Recurso) => guardar("recursos", r, `# ${r.palabra} · ${r.nombre}\n\n${r.contenido}\n\n## Mensajes\n\n${r.mensajes.map((x) => `- ${x}`).join("\n")}\n\n## Correos\n\n${r.correos.map((x, i) => `### ${i + 1}. ${x.asunto}\n\n${x.cuerpo}`).join("\n\n")}`);
registrar("a:captador", async (c) => {
  const pal = String(c.t.datos.palabra ?? "").trim().toUpperCase(); if (!/^[A-ZÁÉÍÓÚÑ0-9]{3,16}$/.test(pal)) throw new Malo("La palabra tiene que ser una sola, de 3 a 16 letras");
  const sr = c.t.datos.serie ? serie(String(c.t.datos.serie)) : null;
  const r = await pedir<{ nombre: string; problema: string; contenido: string; mensajes: string[]; correos: { asunto: string; cuerpo: string }[] }>(c, "captador", `${publico()}\n\nPalabra de la semana: ${pal}\nQué se regala: ${String(c.t.datos.recurso ?? "").trim() || "Propón el recurso más útil para esa palabra."}\n${sr ? `Va con la serie «${sr.nombre}»: ${sr.piezas.map((p) => p.gancho).join(" / ")}\n` : ""}${c.t.datos.nota ? `NOTA DE ${N.persona}: ${c.t.datos.nota}\n` : ""}\nEscribe el recurso completo en Markdown, listo para usar; tres versiones del mensaje privado; y los cinco correos.`, s({ nombre: T, problema: T, contenido: T, mensajes: L(T, 2, 4), correos: L(s({ asunto: T, cuerpo: T }), 5, 5) }));
  const id = nuevoId(pal); guardarRecurso({ ...r, id, palabra: pal, estado: "borrador", creado: ahora(), semana: dia() }); c.apuntar({ datos: { ...c.t.datos, creado: id } }); return [];
});

/* ── Publicador ── */
const FIESTAS = new Set(["12-24", "12-25", "12-31", "01-01", "01-05", "01-06"]);
registrar("a:publicador", async (c) => {
  const s0 = serie(String(c.t.datos.serie ?? "")), ps = s0.piezas.filter((p) => ["aprobada", "por aprobar", "en produccion", "borrador"].includes(p.estado) && !p.fecha); if (!ps.length) throw new Malo("No hay piezas sin fecha en esa serie");
  const desde = /^\d{4}-\d{2}-\d{2}$/.test(String(c.t.datos.desde ?? "")) ? String(c.t.datos.desde) : dia(new Date(Date.now() + 864e5)), i = informe(), ocup = piezas().filter((p) => p.fecha >= desde).map((p) => `${p.fecha} ${p.hora} ${p.red} ${p.destino}`);
  const r = await pedir<{ porque: string; propuesta: { pieza: string; fecha: string; hora: string }[] }>(c, "publicador", `Piezas: ${JSON.stringify(ps.map((p) => ({ pieza: p.id, codigo: p.codigo, variante: p.variante, formato: p.formato, destino: p.destino, gancho: p.gancho })))}\nDesde ${desde}, durante 7 días como mucho.\nYa ocupado: ${ocup.join("; ") || "nada"}\nCompetencia por día: ${JSON.stringify(i.dias)}\nCompetencia por hora: ${JSON.stringify(i.horas)}\n\nDa fecha (AAAA-MM-DD) y hora (HH:MM) a cada una, y en «porque» en qué te basas, en dos frases.`, s({ porque: T, propuesta: L(s({ pieza: T, fecha: T, hora: T }), 1, 60) }));
  let n = 0; const puestas: string[] = [];
  for (const x of r.propuesta) {
    const p = ps.some((y) => y.id === x.pieza) ? pieza(x.pieza) : null; if (!p || p.fecha || p.externo || x.fecha < desde || !/^\d{4}-\d{2}-\d{2}$/.test(x.fecha) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(x.hora)) continue;
    if (FIESTAS.has(x.fecha.slice(5))) { c.log(`${p.codigo}: ${x.fecha} es fiesta, se deja sin fecha`); continue; }
    const k = `${x.fecha} ${x.hora} ${p.destino}`; if (puestas.includes(k)) continue; puestas.push(k); cambiarPieza(p.id, { fecha: x.fecha, hora: x.hora }); n++;
  }
  c.log(`${n} piezas con fecha propuesta. ${r.porque}`); c.apuntar({ datos: { ...c.t.datos, porque: r.porque } }); return Object.values(escribirEntrega(s0.id)).filter((x): x is string => typeof x === "string").slice(1);
});

/* ── Archivero ── */
export const guardarTarea = (t: Tarea) => guardar("tareas", t, `# ${t.titulo}\n\n${t.contexto}`);
export const guardarProyecto = (p: Proyecto) => guardar("proyectos", p, `# ${p.nombre}\n\n${p.resumen}\n\n**Etapa:** ${p.etapa || "—"}\n\n**Siguiente:** ${p.siguiente || "—"}`);
export const guardarDecision = (d: Decision) => guardar("decisiones", d, `# ${d.fecha} · ${d.proyecto}\n\n${d.texto}\n\n**Por qué:** ${d.motivo || "—"}`);
registrar("a:archivero", async (c) => {
  const pr = listar<Proyecto>("proyectos"); if (!pr.length) throw new Malo("No hay proyectos todavía"); const abiertas = listar<Tarea>("tareas").filter((t) => !t.hecha);
  const est = pr.map((p) => ({ proyecto: p.id, nombre: p.nombre, etapa: p.etapa, siguiente: p.siguiente, avance: p.carpeta ? ["ESTADO.md", "DECISIONS.md", "README.md"].map((f) => cat(join(p.carpeta, f), 5000)).find(Boolean) ?? "" : "" }));
  const r = await pedir<{ tareas: { titulo: string; proyecto: string; contexto: string; urgente: boolean }[]; proyectos: { proyecto: string; etapa: string; siguiente: string }[] }>(c, "archivero", `PROYECTOS Y SU AVANCE:\n${JSON.stringify(est)}\n\nTAREAS ABIERTAS (no las repitas):\n${abiertas.map((t) => `- ${t.titulo}`).join("\n") || "Ninguna."}\n\nSESIONES ABIERTAS:\n${JSON.stringify(sesiones().slice(0, 20).map((x) => ({ nombre: x.nombre, estado: x.estado, carpeta: x.carpeta })))}\n\nTRABAJOS RECIENTES:\n${JSON.stringify(trabajos().slice(0, 20).map((t) => ({ nombre: t.nombre, estado: t.estado, error: t.error })))}\n\nDame hasta 6 tareas nuevas para ${N.persona} y la etapa de los proyectos que hayan cambiado.`, s({ tareas: L(s({ titulo: T, proyecto: T, contexto: T, urgente: { type: "boolean" } }), 0, 6), proyectos: L(s({ proyecto: T, etapa: T, siguiente: T }), 0, 30) }));
  const ids = new Set(pr.map((p) => p.id)), tit = new Set(abiertas.map((t) => t.titulo.toLowerCase()));
  for (const t of r.tareas) if (!tit.has(t.titulo.toLowerCase())) guardarTarea({ id: nuevoId(t.titulo), titulo: t.titulo, proyecto: ids.has(t.proyecto) ? t.proyecto : "", origen: "Archivero", urgente: t.urgente, hecha: false, creada: ahora(), completada: "", contexto: t.contexto });
  for (const x of r.proyectos) { if (ids.has(x.proyecto)) guardarProyecto({ ...leer<Proyecto>("proyectos", x.proyecto), etapa: x.etapa, siguiente: x.siguiente }); } return [];
});

/* ── Panel ── */
const c1 = (id: string, etiqueta: string, tipo: CampoFormulario["tipo"], o: Partial<CampoFormulario> = {}): CampoFormulario => ({ id, etiqueta, tipo, ...o });
const CAMPOS: Record<string, CampoFormulario[]> = {
  investigador: [c1("que", "Qué investigar", "opcion", { opciones: ["competencia", "novedades oficiales"], defecto: "competencia" })],
  guionista: [c1("tema", "Tema", "parrafo", { obligatorio: true }), c1("segundos", "Duración en segundos", "numero", { defecto: "30" }), c1("nota", "Nota para el guionista", "texto")],
  revisor: [c1("texto", "Guion o texto", "parrafo", { obligatorio: true })], analista: [], archivero: [],
  momentos: [c1("grabacion", "Grabación", "opcion", { obligatorio: true })], estratega: [c1("reels", "Reels", "numero", { defecto: "3" }), c1("carruseles", "Carruseles", "numero", { defecto: "1" }), c1("grabacion", "Grabación de partida", "opcion"), c1("nota", "Nota para la semana", "parrafo")],
  productor: [c1("serie", "Serie", "opcion", { obligatorio: true })], publicador: [c1("serie", "Serie", "opcion", { obligatorio: true }), c1("desde", "Empezar el día", "texto", { ayuda: "AAAA-MM-DD" })],
  multiplicador: [c1("tema", "Tema o texto de partida", "parrafo", { obligatorio: true }), c1("objetivo", "Objetivo", "opcion"), c1("canales", "Canales", "texto", { defecto: "LinkedIn, Google, Web, Facebook" }), c1("nota", "Nota", "texto")],
  secuenciador: [c1("tipo", "Tipo de secuencia", "opcion", { opciones: ["bienvenida", "venta", "diagnóstico", "reactivar"], defecto: "bienvenida" }), c1("objetivo", "Objetivo", "opcion", { obligatorio: true }), c1("nota", "Nota", "texto")],
  redactor: [c1("objetivo", "Objetivo", "opcion", { obligatorio: true }), c1("tema", "Tema, si tienes uno", "texto")], oyente: [c1("texto", "Lo que te han dicho", "parrafo", { obligatorio: true, ayuda: "Sin nombres, si puedes. El agente los quita y la nota no se guarda." })],
  respondedor: [c1("mensaje", "Comentario o mensaje", "parrafo", { obligatorio: true }), c1("red", "Red", "opcion", { opciones: ["Instagram", "Facebook", "TikTok", "LinkedIn", "YouTube", "Google", "WhatsApp"], defecto: "Instagram" })],
  captador: [c1("palabra", "Palabra", "texto", { obligatorio: true }), c1("recurso", "Qué se regala", "parrafo"), c1("nota", "Nota", "texto")],
};
const ORDEN = ["investigador", "guionista", "momentos", "estratega", "productor", "captador", "multiplicador", "redactor", "secuenciador", "publicador", "respondedor", "oyente", "analista", "archivero", "revisor"];
const FORGE: Record<string, [string, string]> = { director: ["Director", "Convierte el encargo en guion gráfico y tiene la última palabra."], "marketing-strategist": ["Estratega de marketing", "Revisa gancho, petición y público."], "brand-designer": ["Diseñador de marca", "Vigila colores, letra y zonas seguras."], "continuity-critic": ["Crítico de continuidad", "Compara escenas seguidas."], "audiovisual-producer": ["Productor audiovisual", "Ritmo, modelos y mezcla de sonido."], "video-editor": ["Editor de vídeo", "Une cámara, pantalla y micrófono."], "qa-judge": ["Juez de calidad", "Mira el vídeo terminado y pide arreglos."] };
export function agentes(): Agente[] {
  const ts = trabajos(), opc = (k: string) => k === "grabacion" ? listar<Grabacion>("grabaciones").filter((g) => g.transcripcion).map((g) => g.id) : k === "serie" ? series().map((x) => x.id) : k === "objetivo" ? objetivos().map((o) => o.id) : undefined;
  const nuestros: Agente[] = ORDEN.map((id) => { const f = ficha(id), u = ts.find((t) => t.datos.agente === id); return { id, nombre: f.nombre, papel: f.papel, entrada: f.entrada, salida: f.salida, grupo: (f.grupo as Agente["grupo"]) ?? "Nuestros", lanzable: true, campos: (CAMPOS[id] ?? []).map((x) => (["grabacion", "serie", "objetivo"].includes(x.id) ? { ...x, opciones: opc(x.id) } : x)), ...(u ? { ultima: u } : {}) }; });
  const dir = join(R.forge, ".claude", "agents"), forge: Agente[] = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".md")).map((f) => { const id = f.replace(/\.md$/, ""), [nombre, papel] = FORGE[id] ?? [id, "Agente de Forge."]; return { id: `forge-${id}`, nombre, papel, entrada: "Encargo de una pieza", salida: "Revisión para el director", grupo: "Forge" as const, lanzable: false, campos: [] }; }) : [];
  return [...nuestros, ...forge];
}
/** De qué va cada trabajo, para que la cola no enseñe cinco veces «el revisor, control de calidad». */
function asunto(d: Record<string, unknown>): string {
  const de = (c: "guiones" | "ideas" | "grabaciones" | "series" | "objetivos" | "secuencias", k: string, n: string) => { const id = String(d[k] ?? ""); try { return id ? String((leer<{ id: string }>(c, id) as unknown as Record<string, unknown>)[n] ?? "") : ""; } catch { return ""; } };
  return (de("guiones", "guion", "titulo") || de("ideas", "idea", "titulo") || String(d.tema ?? "").trim() || String(d.palabra ?? "") || de("grabaciones", "grabacion", "nombre") || de("series", "serie", "nombre") || de("secuencias", "secuencia", "nombre") || String(d.que ?? "") || de("objetivos", "objetivo", "nombre")).split("\n")[0]!.slice(0, 60);
}
export function lanzar(id: string, datos: Record<string, unknown>, pz = ""): Trabajo {
  const f = ficha(id); for (const k of CAMPOS[id] ?? []) if (k.obligatorio && !String(datos[k.id] ?? "").trim() && !(id === "guionista" && (datos.idea || datos.guion || pz)) && !(id === "revisor" && datos.guion) && !(id === "multiplicador" && (datos.pieza || datos.guion || datos.idea)) && !(id === "secuenciador" && datos.secuencia)) throw new Malo(`Falta: ${k.etiqueta}`);
  const igual = trabajos().find((t) => ["en cola", "en marcha", "en espera"].includes(t.estado) && t.datos.agente === id && t.pieza === pz && [...new Set([...Object.keys(datos), ...Object.keys(t.datos)])].filter((k) => !["agente", "ejecutor"].includes(k)).every((k) => JSON.stringify(datos[k] ?? "") === JSON.stringify(t.datos[k] ?? ""))); if (igual) return igual; // un doble clic no lo lanza dos veces
  if (id === "momentos") { const g = leer<Grabacion>("grabaciones", String(datos.grabacion)); if (g.transcripcion) guardarGrabacion({ ...g, estado: "analizando", error: "" }); }
  const de = asunto(datos); return encolar({ tipo: "agente", nombre: de ? `${f.nombre}: ${de}` : f.nombre, ejecutor: `a:${id}`, datos: { ...datos, agente: id }, pieza: pz });
}
export { formato, diaSemana };
