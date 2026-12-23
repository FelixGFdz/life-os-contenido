import type { Derivado, Recurso, Secuencia, TipoSecuencia } from "../compartido/tipos.ts";
import { TIPOS_SECUENCIA } from "../compartido/tipos.ts";
import { Malo, guardar, leer, listar, nuevoId } from "./boveda.ts";
import { registrar } from "./trabajos.ts";
import { N } from "./config.ts";
import { L, T, pedirAgente, publicoTexto, s } from "./agentes.ts";
import { guardarDerivado } from "./canales.ts";
import { foco, objetivo, textoObjetivo } from "./embudo.ts";
import { ahora, instanteMadrid } from "./fechas.ts";
import { FalloRed, SinConectar } from "./conectores/red.ts";
import * as ml from "./conectores/mailerlite.ts";

/** Cada tipo, con sus días. Son la estructura; los textos los escribe el agente y todo se puede cambiar. */
export const MODELOS: Record<TipoSecuencia, { nombre: string; entra: string; sale: string; pasos: [number, string][] }> = {
  bienvenida: { nombre: "Bienvenida", entra: "Deja su correo por un recurso", sale: "Acepta la petición o se da de baja", pasos: [[0, "Entregar el recurso y decir cómo usarlo hoy"], [1, "Un ejemplo aplicado"], [3, "El error que casi todos cometen"], [5, "Una tarea resuelta delante"], [8, "Invitación al siguiente paso"]] },
  venta: { nombre: "Venta", entra: "Foco activo o interés en la oferta", sale: "Acepta la petición o se da de baja", pasos: [[0, "Lo que cuesta no hacer nada, con sus propias cuentas"], [2, "El resultado y por qué es creíble"], [4, "Cómo se le hace fácil: qué pones tú y qué pone el cliente"], [6, "La garantía"], [8, "Las dudas, dichas en voz alta"], [9, "Cierre, con un motivo real"]] },
  semanal: { nombre: "Semanal", entra: "Está en la lista", sale: "Se da de baja", pasos: [] },
  diagnóstico: { nombre: "Después del diagnóstico", entra: "Ha tenido la reunión y tiene la oferta", sale: "Dice que sí o que no", pasos: [[0, "Resumen y siguiente paso"], [2, "La duda más común"], [4, "Hoy vence la oferta"]] },
  reactivar: { nombre: "Volver a hablar", entra: "Lleva 60 días sin abrir", sale: "Contesta, o sale de la lista", pasos: [[0, "Una pregunta que se contesta con una palabra"], [5, "Despedida amable"]] },
};
export const secuencias = () => listar<Secuencia>("secuencias").sort((a, b) => b.creada.localeCompare(a.creada));
/** Lo que la app comprueba antes de dejar aprobar. */
export function revisar(q: Secuencia): string[] {
  const m: string[] = []; if (!q.pasos.length) m.push("No tiene correos"); if (!objetivo(q.objetivo)) m.push("Falta el objetivo");
  q.pasos.forEach((p, i) => { const n = `Correo ${i + 1}`, a = p.asuntos[p.elegido] ?? "";
    if (!a.trim()) m.push(`${n}: falta el asunto`); if (/\[[^\]]*\]/.test(a)) m.push(`${n}: el asunto no admite marcas entre corchetes`); if (a.length > 60) m.push(`${n}: el asunto pasa de 60 caracteres`); if (!p.texto.trim()) m.push(`${n}: está vacío`); if (!p.texto.includes("[BAJA]")) m.push(`${n}: falta [BAJA]`); if (p.texto.includes("[PENDIENTE")) m.push(`${n}: queda un [PENDIENTE]`);
    if (p.texto.includes("[ENLACE]") && !objetivo(q.objetivo)?.enlace) m.push(`${n}: usa [ENLACE] y el objetivo no tiene ninguno`); if (/últimas? plazas?|solo hoy|quedan \d+ horas/i.test(`${a} ${p.texto}`)) m.push(`${n}: urgencia que hay que poder demostrar`); if (i && p.dia <= q.pasos[i - 1]!.dia) m.push(`${n}: tiene que ir después del anterior`); });
  return m;
}
/** Correos y esperas: es lo que cuenta MailerLite como pasos. */
export const pasosServicio = (q: Pick<Secuencia, "pasos">) => q.pasos.reduce((a, p, i) => a + 1 + ((i ? p.dia - q.pasos[i - 1]!.dia : p.dia) > 0 ? 1 : 0), 0);
export function guardarSecuencia(q: Secuencia): Secuencia { const n = { ...q, revision: revisar(q) }; return guardar("secuencias", n, `# ${n.nombre}\n\n**Entra:** ${n.entra} · **Sale:** ${n.sale}\n\n${n.pasos.map((p, i) => `## ${i + 1}. Día ${p.dia}: ${p.proposito}\n\n**Asunto:** ${p.asuntos[p.elegido] ?? ""}\n\n${p.texto}`).join("\n\n")}`); }
export function nuevaSecuencia(d: { tipo: string; objetivo?: string; nombre?: string }): Secuencia {
  const tipo = d.tipo as TipoSecuencia; if (!TIPOS_SECUENCIA.includes(tipo) || tipo === "semanal") throw new Malo("El semanal se prepara en Canales; elige otro tipo"); const o = d.objetivo || foco()?.objetivo || "lista"; if (!objetivo(o)) throw new Malo("Ese objetivo no existe"); const m = MODELOS[tipo];
  return guardarSecuencia({ id: nuevoId(`${tipo} ${o}`), nombre: d.nombre?.trim() || `${m.nombre} · ${objetivo(o)!.nombre}`, tipo, objetivo: o, entra: m.entra, sale: m.sale, pasos: m.pasos.map(([dia, proposito]) => ({ dia, hora: "09:00", proposito, asuntos: [""], elegido: 0, texto: "" })), estado: "borrador", creada: ahora(), externo: "", revision: [], notas: "" });
}
const enCurso = new Set<string>();
export const libre = (id: string) => { if (enCurso.has(id)) throw new Malo("Se está activando o programando ahora mismo. Espera unos segundos."); };
export function cambiarSecuencia(id: string, d: Partial<Secuencia>): Secuencia {
  libre(id);
  const q = leer<Secuencia>("secuencias", id); if (q.estado === "activa") throw new Malo("Está activa. Párala antes de cambiarla.");
  const n = { ...q }; for (const k of ["nombre", "entra", "sale", "notas"] as const) if (typeof d[k] === "string") n[k] = d[k]!.slice(0, 2000); if (d.objetivo) n.objetivo = d.objetivo;
  if (Array.isArray(d.pasos)) { if (d.pasos.length > 12) throw new Malo("Doce correos como mucho"); n.pasos = d.pasos.map((p) => { const dia = Number(p.dia); if (!Number.isInteger(dia) || dia < 0 || dia > 365) throw new Malo("El día va de 0 a 365"); const as = (Array.isArray(p.asuntos) ? p.asuntos : []).map((x) => String(x).slice(0, 200)).slice(0, 5); return { dia, hora: "09:00", proposito: String(p.proposito ?? "").slice(0, 300), asuntos: as.length ? as : [""], elegido: Math.min(Math.max(0, Number(p.elegido) || 0), Math.max(0, as.length - 1)), texto: String(p.texto ?? "").slice(0, 12_000) }; }); }
  if (JSON.stringify([n.pasos, n.objetivo]) !== JSON.stringify([q.pasos, q.objetivo])) { n.estado = "borrador"; n.externo = ""; n.enlace = ""; } return guardarSecuencia(n);
}
export function aprobarSecuencia(id: string): Secuencia { libre(id); const q = leer<Secuencia>("secuencias", id), m = revisar(q); if (m.length) throw new Malo(`Antes de aprobarla: ${m.slice(0, 3).join("; ")}`); if (q.estado !== "borrador") throw new Malo("Ya está aprobada"); return guardarSecuencia({ ...q, estado: "aprobada", enlace: objetivo(q.objetivo)!.enlace }); }
/** Cada secuencia tiene su grupo: dos con el mismo nombre no se mezclan. */
export const nombreGrupo = (q: Pick<Secuencia, "id" | "nombre">) => `Life OS · ${q.nombre} · ${q.id.slice(-6)}`;
const rechazado = (e: unknown) => e instanceof SinConectar || (e instanceof FalloRed && e.estado >= 400 && e.estado < 500);
/** Solo con tu sí. A partir de aquí, quien entre en el grupo recibe los correos solo. */
export async function activarSecuencia(id: string, confirmo: boolean): Promise<Secuencia> {
  if (confirmo !== true) throw new Malo("Falta tu confirmación para activarla"); if (enCurso.has(id)) throw new Malo("Ya se está activando"); enCurso.add(id);
  try {
    const q = leer<Secuencia>("secuencias", id); if (!["aprobada", "parada"].includes(q.estado)) throw new Malo("Aprueba antes la secuencia"); const otra = secuencias().find((x) => x.id !== id && x.estado === "activa" && x.tipo === q.tipo && x.objetivo === q.objetivo); if (otra) throw new Malo(`Ya está activa «${otra.nombre}», del mismo tipo y objetivo. Párala antes, o la gente recibirá las dos.`);
    if (!q.externo && (q.enlace ?? "") !== (objetivo(q.objetivo)?.enlace ?? "")) { guardarSecuencia({ ...q, estado: "borrador", enlace: "" }); throw new Malo("El enlace del objetivo ha cambiado desde que la aprobaste. Revísala y apruébala otra vez."); }
    let a = q.externo.split(":")[1] ?? "", g = q.externo.split(":")[2] ?? "";
    if (!a) { g = await ml.grupo(nombreGrupo(q)); a = await ml.montar(nombreGrupo(q), g, q.pasos.map((p, i) => ({ espera: i ? p.dia - q.pasos[i - 1]!.dia : p.dia, asunto: p.asuntos[p.elegido]!, nombre: `${i + 1}. ${p.proposito}`.slice(0, 200), html: ml.aHtml(p.texto, q.enlace ?? "") }))); guardarSecuencia({ ...leer<Secuencia>("secuencias", id), externo: `ml:${a}:${g}` }); }
    guardarSecuencia({ ...leer<Secuencia>("secuencias", id), estado: "activa", duda: true }); // se apunta antes: si se corta, la app sabe que puede estar encendida
    try { await ml.encender(a); } catch (e) { if (rechazado(e)) { guardarSecuencia({ ...leer<Secuencia>("secuencias", id), estado: q.estado, duda: false }); throw e; } throw new Malo(`No sé si ha llegado a encenderse (${(e as Error).message}). Queda como activa: párala, o míralo en MailerLite.`); }
    return guardarSecuencia({ ...leer<Secuencia>("secuencias", id), estado: "activa", duda: false });
  } finally { enCurso.delete(id); }
}
export async function pararSecuencia(id: string): Promise<Secuencia> {
  libre(id); const q = leer<Secuencia>("secuencias", id); if (q.estado !== "activa") throw new Malo("No está activa"); let quedo = q.externo;
  try { await ml.apagar(q.externo.split(":")[1]!); } catch (e) { if (!(e instanceof FalloRed && e.estado === 404)) throw e; quedo = ""; } // ya no existe allí: está parada
  return guardarSecuencia({ ...leer<Secuencia>("secuencias", id), externo: quedo, estado: "parada", duda: false });
}
export async function estadoCorreo() {
  const base = { conectado: ml.conectado(), activos: null as number | null, grupos: [] as { id: string; nombre: string; personas: number }[], aviso: "", medidas: {} as Record<string, ml.Medida> }; if (!base.conectado) return base;
  try { base.activos = await ml.activos(); base.grupos = (await ml.grupos()).map((g) => ({ id: g.id, nombre: g.name, personas: g.active_count ?? 0 })); for (const q of secuencias().filter((x) => x.externo && x.estado !== "borrador")) base.medidas[q.id] = await ml.medir(q.externo.split(":")[1]!); } catch (e) { base.aviso = (e as Error).message; } return base;
}
/** Los programados cuya hora ya pasó dejan de estar pendientes. */
export function vencerSemanales() { for (const c of listar<Derivado>("derivados")) if (c.estado === "programado" && c.cuando && Date.parse(c.cuando) < Date.now() - 5 * 60_000) guardarDerivado({ ...c, estado: "publicado", publicado: c.cuando }); }
/** Has mirado en MailerLite un envío en duda y dices qué pasó. */
export function resolverSemanal(id: string, programado: boolean): Derivado { libre(id); const c = leer<Derivado>("derivados", id); if (!/^(dudoso|manual):/.test(c.externo ?? "") || c.estado === "publicado") throw new Malo("No hay nada en duda"); return guardarDerivado(programado ? { ...c, externo: "manual:ml", estado: "programado" } : { ...c, externo: "", estado: "aprobado", cuando: "" }); }
/** Programa un correo semanal aprobado para el grupo que eliges. */
export async function programarSemanal(id: string, d: { asunto: string; grupo: string; fecha: string; hora: string; confirmo: boolean }): Promise<Derivado> {
  libre(id); enCurso.add(id); try { return await programar(id, d); } finally { enCurso.delete(id); }
}
async function programar(id: string, d: { asunto: string; grupo: string; fecha: string; hora: string; confirmo: boolean }): Promise<Derivado> {
  if (d.confirmo !== true) throw new Malo("Falta tu confirmación para programarlo"); const c = leer<Derivado>("derivados", id); if (c.canal !== "Correo" || c.estado !== "aprobado") throw new Malo("Solo se programa un correo aprobado"); if (c.externo) throw new Malo("Ya está programado o en duda");
  if (!c.asuntos.includes(d.asunto)) throw new Malo("Elige uno de los asuntos aprobados"); if (/\[[^\]]*\]/.test(d.asunto)) throw new Malo("El asunto no admite marcas entre corchetes"); if (!d.grupo) throw new Malo("Elige a qué grupo se envía");
  if ((c.destino ?? "") !== (objetivo(c.objetivo)?.enlace ?? "")) { guardarDerivado({ ...c, estado: "borrador", destino: "" }); throw new Malo("El enlace del objetivo ha cambiado desde que lo aprobaste. Revísalo y apruébalo otra vez."); } if (!/^\d{4}-\d{2}-\d{2}$/.test(d.fecha) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(d.hora) || Date.parse(instanteMadrid(d.fecha, d.hora)) <= Date.now()) throw new Malo("Elige un día y una hora que no hayan pasado");
  const html = ml.aHtml(c.texto, c.destino ?? ""), g = (await ml.grupos()).find((x) => x.id === String(d.grupo)); if (!g) throw new Malo("Ese grupo ya no existe en MailerLite"); if (!g.active_count) throw new Malo(`En «${g.name}» no hay nadie todavía`);
  guardarDerivado({ ...c, externo: "dudoso:ml", cuando: instanteMadrid(d.fecha, d.hora) });
  try { const x = await ml.programarCorreo({ id, nombre: `Life OS · ${c.titulo}`, asunto: d.asunto.trim(), html, grupo: g.id, fecha: d.fecha, hora: d.hora }); return guardarDerivado({ ...leer<Derivado>("derivados", id), externo: `ml:${x}`, estado: "programado", cuando: instanteMadrid(d.fecha, d.hora) }); }
  catch (e) { if (rechazado(e)) { guardarDerivado({ ...leer<Derivado>("derivados", id), externo: "", cuando: "" }); throw e; } throw new Malo(`No sé si ha llegado a programarse (${(e as Error).message}). Míralo en MailerLite y dilo aquí.`); }
}
export async function cancelarSemanal(id: string): Promise<Derivado> { libre(id); const c = leer<Derivado>("derivados", id); if (c.externo?.startsWith("manual:")) throw new Malo("Cancélalo en MailerLite y después marca aquí que no sale"); if (c.estado !== "programado" || !c.externo?.startsWith("ml:")) throw new Malo("No está programado"); await ml.cancelarCorreo(c.externo.slice(3)); return guardarDerivado({ ...c, externo: "", estado: "aprobado", cuando: "" }); }

registrar("a:secuenciador", async (c) => {
  const q = c.t.datos.secuencia ? leer<Secuencia>("secuencias", String(c.t.datos.secuencia)) : nuevaSecuencia({ tipo: String(c.t.datos.tipo), objetivo: String(c.t.datos.objetivo ?? "") }); if (q.estado === "activa") throw new Malo("Está activa. Párala antes de reescribirla.");
  c.apuntar({ datos: { ...c.t.datos, secuencia: q.id } }); const rec = listar<Recurso>("recursos").find((r) => r.palabra === objetivo(q.objetivo)?.palabra);
  const r = await pedirAgente<{ pasos: { asuntos: string[]; texto: string }[] }>(c, "secuenciador", `${publicoTexto()}\n\n${textoObjetivo(q.objetivo)}\nGarantía: ${N.garantia || "ninguna; no hables de garantía y usa ese correo para explicar cómo se trabaja y qué pasa si algo no encaja"}.\n${rec ? `Recurso que han recibido: ${rec.nombre}. ${rec.problema}\n` : ""}${c.t.datos.nota ? `NOTA DE ${N.persona}: ${c.t.datos.nota}\n` : ""}\nTipo: ${q.tipo}. Entra cuando: ${q.entra}. Sale cuando: ${q.sale}.\nPasos, en este orden:\n${q.pasos.map((p, i) => `${i + 1}. Día ${p.dia}: ${p.proposito}`).join("\n")}\n\nEscribe un correo por paso, con tres asuntos cada uno.`, s({ pasos: L(s({ asuntos: L(T, 3, 3), texto: T }), q.pasos.length, q.pasos.length) }));
  libre(q.id); const a = leer<Secuencia>("secuencias", q.id); if (a.estado === "activa") throw new Malo("La has activado mientras se escribía"); if (a.pasos.length !== r.pasos.length) throw new Malo("Has cambiado los pasos mientras se escribía. Pídelo otra vez.");
  const n = guardarSecuencia({ ...a, estado: "borrador", externo: "", enlace: "", pasos: a.pasos.map((p, i) => ({ ...p, asuntos: r.pasos[i]!.asuntos, elegido: 0, texto: r.pasos[i]!.texto.includes("[BAJA]") ? r.pasos[i]!.texto : `${r.pasos[i]!.texto.trim()}\n\n[BAJA]` })) }); c.log(n.revision.length ? `Por resolver: ${n.revision.join("; ")}` : "Lista para que la leas"); return [];
});
