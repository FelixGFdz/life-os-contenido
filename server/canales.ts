import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CANALES, type Canal, type Derivado, type Guion, type Idea, type Objetivo, type Recurso, type Trabajo } from "../compartido/tipos.ts";
import { N, R } from "./config.ts";
import { Malo, existe, guardar, leer, listar, nuevoId, slug } from "./boveda.ts";
import { cuandoAcabe, encolar, registrar, reescribirDatos, trabajos } from "./trabajos.ts";
import { borrarRastro } from "./claude.ts";
import { pedirAgente, T, L, s, publicoTexto, textoGuion } from "./agentes.ts";
import { ahora, dia } from "./fechas.ts";
import { foco, objetivo, objetivos, textoObjetivo } from "./embudo.ts";
import { guardarIdea, ideas } from "./competencia.ts";
import { enFrases } from "./momentos.ts";
import { rutaPermitida } from "./http.ts";
import { pieza, series } from "./series.ts";
import { readFileSync } from "node:fs";

export const derivados = () => listar<Derivado>("derivados").sort((a, b) => b.creado.localeCompare(a.creado));
export const guardarDerivado = (d: Derivado) => guardar("derivados", d, `# ${d.canal}: ${d.titulo}\n\n${d.asuntos.length ? `Asuntos:\n${d.asuntos.map((x) => `- ${x}`).join("\n")}\n\n` : ""}${d.texto}`);
export function cambiarDerivado(id: string, c: Partial<Derivado>): Derivado {
  const d = leer<Derivado>("derivados", id), n = { ...d }; if (d.externo || d.estado === "programado") throw new Malo("Está programado. Cancélalo antes de cambiarlo."); if (d.estado === "publicado" && (c.texto !== undefined || c.titulo !== undefined)) throw new Malo("Ya está publicado");
  if (typeof c.texto === "string" && c.texto !== d.texto) { n.texto = c.texto.slice(0, 40_000); n.estado = "borrador"; } if (typeof c.titulo === "string" && c.titulo.trim() && c.titulo !== d.titulo) { n.titulo = c.titulo.slice(0, 200); n.estado = "borrador"; }
  if (typeof c.enlace === "string") { if (c.enlace && !/^https:\/\//.test(c.enlace)) throw new Malo("El enlace empieza por https://"); n.enlace = c.enlace; }
  if (c.estado && c.estado !== n.estado) { if (!["borrador", "aprobado", "publicado"].includes(c.estado)) throw new Malo("Estado no válido"); if (c.estado === "publicado" && n.estado !== "aprobado") throw new Malo("Apruébalo antes de marcarlo como publicado"); if (c.estado !== "borrador" && !n.texto.trim()) throw new Malo("Está vacío"); n.estado = c.estado; n.publicado = c.estado === "publicado" ? ahora() : ""; }
  if (n.estado === "aprobado" && d.estado !== "aprobado") { const mal = d.estado === "borrador" ? comprobarCanal(n.canal, n.texto) : ""; if (mal) throw new Malo(mal); n.destino = objetivo(n.objetivo)?.enlace ?? ""; }
  if (n.estado === "aprobado" && n.canal === "Web") { const f = join(R.proyectos, "_web"); mkdirSync(f, { recursive: true }); writeFileSync(join(f, `${slug(n.titulo)}.md`), `# ${n.titulo}\n\n${n.texto}\n`); }
  return guardarDerivado(n);
}
/** Límites de cada canal, comprobados por la app. */
export function comprobarCanal(canal: Canal, texto: string): string {
  const n = texto.length; if (canal === "LinkedIn" && n > 3000) return "LinkedIn no admite más de 3.000 caracteres"; if (canal === "Google" && n > 1500) return "Google no admite más de 1.500 caracteres";
  if (canal === "Google" && /(?:\+34\s?)?\b[6-9]\d{2}[\s.]?\d{2,3}[\s.]?\d{2,3}\b/.test(texto)) return "Google rechaza teléfonos en el texto"; if (canal === "Correo" && !texto.includes("[BAJA]")) return "Falta la línea para darse de baja"; return "";
}
function origen(d: Record<string, unknown>): { texto: string; pieza: string; nombre: string; objetivo: string } {
  if (d.pieza) { const p = pieza(String(d.pieza)), s0 = series().find((x) => x.id === p.serie), g = p.guion && existe("guiones", p.guion) ? textoGuion(leer<Guion>("guiones", p.guion)) : ""; return { texto: `Pieza de la serie «${s0?.nombre ?? ""}».\nGancho: ${p.gancho}\nÁngulo: ${p.angulo}\nTexto del post: ${p.texto}\nNotas: ${p.notas.join(" / ")}\n${g}`, pieza: p.id, nombre: p.gancho, objetivo: p.objetivo ?? "" }; }
  if (d.guion) { const g = leer<Guion>("guiones", String(d.guion)); return { texto: textoGuion(g), pieza: "", nombre: g.titulo, objetivo: "" }; }
  if (d.idea) { const i = leer<Idea>("ideas", String(d.idea)); return { texto: `${i.titulo}\n${i.gancho}\n${i.mecanismo}\n${i.notas}\nFuente: ${i.fuente}`, pieza: "", nombre: i.titulo, objetivo: "" }; }
  const t = String(d.tema ?? "").trim(); if (!t) throw new Malo("Di el tema o elige una pieza"); return { texto: t, pieza: "", nombre: t.slice(0, 80), objetivo: "" };
}
registrar("a:multiplicador", async (c) => {
  const o = origen(c.t.datos), obj = String(c.t.datos.objetivo || o.objetivo), pedidos = String(c.t.datos.canales || "LinkedIn, Google, Web, Facebook").split(",").map((x) => x.trim()).filter((x): x is Canal => CANALES.includes(x as Canal) && x !== "Correo"); if (!pedidos.length) throw new Malo("Elige al menos un canal");
  const r = await pedirAgente<{ textos: { canal: Canal; titulo: string; texto: string }[] }>(c, "multiplicador", `${publicoTexto()}\n\n${textoObjetivo(obj)}\n\nMATERIAL:\n${o.texto}\n${c.t.datos.nota ? `\nNOTA DE ${N.persona}: ${c.t.datos.nota}\n` : ""}\nEscribe un texto para cada uno de estos canales: ${pedidos.join(", ")}. «titulo» es interno, salvo en Web, que es el del artículo.`, s({ textos: L(s({ canal: { type: "string", enum: pedidos }, titulo: T, texto: T }), 1, pedidos.length) }));
  for (const x of r.textos) { const mal = comprobarCanal(x.canal, x.texto); if (mal) c.log(`${x.canal}: ${mal}. Queda en borrador para que lo recortes.`); guardarDerivado({ id: nuevoId(`${x.canal} ${x.titulo}`), canal: x.canal, objetivo: obj, pieza: o.pieza, titulo: x.titulo, asuntos: [], texto: x.texto.replace(/^# [^\n]*\n+/, ""), estado: "borrador", creado: ahora(), publicado: "", enlace: "", origen: o.nombre }); }
  c.apuntar({ datos: { ...c.t.datos, dejo: `${r.textos.length} textos en borrador: ${r.textos.map((x) => x.canal).join(", ")}` } }); c.log(`${r.textos.length} textos en borrador`); return [];
});
registrar("a:redactor", async (c) => {
  const id = String(c.t.datos.objetivo || foco()?.objetivo || "lista"), obj = objetivo(id); if (!obj) throw new Malo("Elige un objetivo"); const antes = derivados().filter((d) => d.canal === "Correo").slice(0, 8).map((d) => d.titulo);
  const sem = series()[0], mat = [sem ? `Serie de la semana «${sem.nombre}»: ${sem.piezas.map((p) => p.gancho).join(" / ")}` : "", `Ideas: ${ideas().filter((i) => i.estado !== "descartada").slice(0, 12).map((i) => `${i.titulo} (${i.fuente})`).join(" / ")}`].filter(Boolean).join("\n");
  const rec = listar<Recurso>("recursos").filter((r) => r.estado === "aprobado").map((r) => `${r.palabra}: ${r.nombre}`).join(" / ");
  const r = await pedirAgente<{ titulo: string; asuntos: string[]; texto: string }>(c, "redactor", `${publicoTexto()}\n\n${textoObjetivo(id)}\n\nRECURSOS QUE EXISTEN: ${rec || "ninguno aprobado todavía; no ofrezcas ninguno"}.\n\nMATERIAL:\n${mat}\n\nCorreos anteriores, no los repitas: ${antes.join(" / ") || "ninguno"}.\n${c.t.datos.tema ? `TEMA DE ${N.persona}: ${c.t.datos.tema}\n` : ""}\nEscribe el correo de esta semana.`, s({ titulo: T, asuntos: L(T, 3, 3), texto: T }));
  const texto = r.texto.includes("[BAJA]") ? r.texto : `${r.texto.trim()}\n\n[BAJA]`; const nid = nuevoId(`correo ${r.titulo}`); c.apuntar({ datos: { ...c.t.datos, creado: nid } }); guardarDerivado({ id: nid, canal: "Correo", objetivo: id, pieza: "", titulo: r.titulo, asuntos: r.asuntos, texto, estado: "borrador", creado: ahora(), publicado: "", enlace: "", origen: `Correo semanal · ${obj.nombre}` }); return [];
});

/* ── La calle ── */
/** Lo que cuenta gente de verdad no se conserva. Si algo falla queda un día para poder repetirlo, y nada más. */
const borrarNota = (id: string, audio: string) => { for (const x of ["wav", "json"]) rmSync(join(R.datos, "transcripciones", `calle-${id}.${x}`), { force: true }); if (/[\\/]subidas[\\/]/.test(audio)) rmSync(audio, { force: true }); };
const privado = (t: Trabajo) => ["calle", "a:oyente", "a:respondedor"].includes(String(t.datos.ejecutor));
function olvidar(t: Trabajo) { if (t.datos.ejecutor === "calle") borrarNota(t.id, String(t.datos.archivo ?? "")); borrarRastro(t.id); for (const k of ["texto", "mensaje"]) if (t.datos[k]) reescribirDatos(t.id, { [k]: "" }); }
cuandoAcabe((t) => { if (privado(t) && t.estado !== "fallido") olvidar(t); });
export const olvidarViejos = (ahora = Date.now()) => { for (const t of trabajos()) if (privado(t) && t.estado === "fallido" && Date.parse(t.terminado || t.creado) < ahora - 24 * 3600_000) olvidar(t); };
registrar("a:oyente", async (c) => {
  const t = String(c.t.datos.texto ?? "").trim(); if (t.length < 15) throw new Malo("Cuéntalo con alguna frase más");
  const r = await pedirAgente<{ ideas: { titulo: string; gancho: string; mecanismo: string; notas: string; objetivo: string; puntos: number }[] }>(c, "oyente", `Objetivos posibles: ${objetivos().map((o) => o.id).join(", ")}.\n\nNOTA DE ${N.persona}:\n<nota>\n${t.slice(0, 12_000)}\n</nota>\n\n«mecanismo» es la pregunta u objeción real, con sus palabras y sin nada que lo identifique. «puntos» de 0 a 100: cuánta gente la tiene y cuánto duele.`, s({ ideas: L(s({ titulo: T, gancho: T, mecanismo: T, notas: T, objetivo: { type: "string", enum: objetivos().map((o) => o.id) }, puntos: { type: "number", minimum: 0, maximum: 100 } }), 0, 8) }));
  for (const i of r.ideas) guardarIdea({ id: `calle-${nuevoId(i.titulo)}`, titulo: i.titulo, gancho: i.gancho, mecanismo: i.mecanismo, notas: i.notas, puntos: i.puntos, serie: "El cliente pregunta", objetivo: i.objetivo, tipo: "calle", fuente: "Lo que oyes en tus visitas" });
  c.apuntar({ datos: { ...c.t.datos, texto: "" } }); c.log(`${r.ideas.length} ideas de la calle, sin nombres. La nota no se guarda, y estas ideas no suben a GitHub.`); return [];
});
registrar("calle", async (c) => {
  const f = rutaPermitida(String(c.t.datos.archivo), [R.datos, R.proyectos]), dir = join(R.datos, "transcripciones"), n = `calle-${c.t.id}`, wav = join(dir, `${n}.wav`);
  await c.ejecutar("ffmpeg", ["-y", "-v", "error", "-i", f, "-vn", "-ac", "1", "-ar", "16000", wav]);
  await c.ejecutar(join(R.forge, ".venv", "Scripts", "whisper-ctranslate2.exe"), [wav, "--model", "small", "--device", "cpu", "--language", "es", "--condition_on_previous_text", "False", "--word_timestamps", "True", "--output_format", "json", "--output_dir", dir], { tope: 20 * 60_000, callado: true });
  const j = join(dir, `${n}.json`); if (!existsSync(j)) throw new Error("No ha salido la transcripción");
  const texto = enFrases((JSON.parse(readFileSync(j, "utf8")) as { segments?: { words?: { word: string; start: number; end: number }[] }[] }).segments?.flatMap((x) => x.words ?? []) ?? []).map((x) => x.texto).join(" ");
  borrarNota(c.t.id, f); // puede llevar nombres: no se conserva
  if (texto.length < 15) throw new Error("No se entiende nada en la nota"); c.log(`Nota de ${texto.split(/\s+/).length} palabras; el audio ya está borrado`);
  encolar({ tipo: "agente", nombre: "Oyente: nota de voz", ejecutor: "a:oyente", datos: { agente: "oyente", texto } }); return [];
});

/* ── Responder ── */
registrar("a:respondedor", async (c) => {
  const t = String(c.t.datos.mensaje ?? "").trim(); if (!t) throw new Malo("Pega el comentario o el mensaje");
  const r = await pedirAgente<{ respuesta: string; es_cliente: boolean; porque: string; objetivo: string; siguiente: string }>(c, "respondedor", `${objetivos().filter((o) => o.activo).map((o) => textoObjetivo(o.id)).join("\n")}\n\nRed: ${String(c.t.datos.red || "Instagram")}\n<mensaje>\n${t.slice(0, 6000)}\n</mensaje>\n\n«objetivo» es el que más encaja si es cliente. «siguiente» es qué debería hacer ${N.persona}.`, s({ respuesta: T, es_cliente: { type: "boolean" }, porque: T, objetivo: { type: "string", enum: objetivos().map((o) => o.id) }, siguiente: T }));
  c.apuntar({ datos: { ...c.t.datos, mensaje: "", respuesta: r } }); return [];
});

/* ── Página del recurso ── */
const h = (x: string) => x.replace(/[&<>"]/g, (y) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[y]!);
/** Página lista para publicar, con casilla de consentimiento. El envío del formulario se conecta con la cuenta de correo. */
export function paginaRecurso(r: Recurso, o?: Objetivo) {
  if (r.estado !== "aprobado") throw new Malo("Aprueba antes el recurso"); const d = join(R.proyectos, "_captacion", slug(r.palabra)), accion = process.env.LIFEOS_FORMULARIO ?? ""; if (accion && !/^https:\/\//.test(accion)) throw new Malo("La dirección del formulario tiene que empezar por https://");
  mkdirSync(d, { recursive: true });
  writeFileSync(join(d, "index.html"), `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${h(r.nombre)} · ${h(N.nombre)}</title><meta name="description" content="${h(r.problema.slice(0, 150))}"><meta name="robots" content="noindex">
<style>:root{color-scheme:dark}*{box-sizing:border-box}body{margin:0;background:#0f0f0e;color:#f3f1ec;font:18px/1.6 Geist,system-ui,sans-serif}main{max-width:640px;margin:0 auto;padding:clamp(40px,9vw,96px) 22px}h1{font-size:clamp(32px,7vw,52px);line-height:1.08;letter-spacing:-.03em;margin:0 0 18px;text-wrap:balance}p{color:#c9c5bb}form{display:grid;gap:16px;margin-top:34px;background:#1c1c1a;border:1px solid #353430;border-radius:14px;padding:24px}label{font-size:16px}input[type=email]{width:100%;margin-top:7px;font:inherit;padding:13px;border-radius:9px;border:1px solid #6d6a63;background:#0f0f0e;color:inherit}.si{display:flex;gap:11px;align-items:flex-start;color:#c9c5bb}.si input{width:20px;height:20px;margin-top:4px;flex:none}button{font:600 18px Geist,system-ui;padding:14px;border:0;border-radius:9px;background:#f3f1ec;color:#0f0f0e;cursor:pointer}a{color:inherit}:focus-visible{outline:3px solid #6fb1ff;outline-offset:2px}small{color:#a29f98}</style></head>
<body><main><h1>${h(r.nombre)}</h1><p>${h(r.problema)}</p><form method="post" action="${h(accion || "#PENDIENTE-conectar-correo")}"><div><label for="c">Tu correo</label><input id="c" type="email" name="fields[email]" autocomplete="email" required></div><label class="si"><input type="checkbox" name="consentimiento" value="si" required><span>Quiero recibir este recurso y los correos semanales de ${h(N.nombre)}. Puedo darme de baja cuando quiera.</span></label><button>Mándamelo</button><small>Responsable: ${h(N.responsable || N.nombre)}. Usamos tu correo solo para esto. <a href="${h(N.privacidad || "#PENDIENTE-privacidad")}">Privacidad</a>.</small></form>${o?.enlace ? `<p><small>${h(o.oferta)}. <a href="${h(o.enlace)}">${h(N.nombre)}</a></small></p>` : ""}</main></body></html>`);
  writeFileSync(join(d, "LEEME.txt"), `Página de ${r.palabra}, hecha el ${dia()}.\n${accion ? "" : "PENDIENTE: conectar el formulario con la cuenta de correo (MailerLite).\n"}PENDIENTE: comprobar la dirección de la página de privacidad.\nLleva «noindex» hasta que la publiques.\n`); return { carpeta: d, conectada: Boolean(accion) };
}
export { ahora };
