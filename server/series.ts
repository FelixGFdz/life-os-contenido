import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, extname, join, relative } from "node:path";
import type { Destino, EleccionPieza, EstadoPieza, Formato, Pieza, Propuesta, Serie, Trabajo, VersionPieza } from "../compartido/tipos.ts";
import { R } from "./config.ts";
import { Malo, existe, guardar, leer, listar, nuevoId, slug } from "./boveda.ts";
import { ahora, dia, instanteMadrid } from "./fechas.ts";
import { formato } from "../compartido/formatos.ts";

type SerieGuardada = Omit<Serie, "piezas">;
export const COLORES = ["verde", "azul", "rosa", "ambar", "violeta", "turquesa"];
export const NIVELES = ["mínimo", "medio", "máximo"];
const idPieza = (serie: string, codigo: string, variante: string) => `${serie}--${codigo}-${variante}`;

function cuerpoPieza(p: Pieza) {
  return [`# ${p.codigo} · ${p.variante} — ${p.gancho}`, `Serie: [[${p.serie}]]`, `**Ángulo:** ${p.angulo || "—"} · **Nivel:** ${p.nivel || "—"} · **Estado:** ${p.estado}`, p.fecha ? `**Sale:** ${p.fecha} ${p.hora} · ${p.red} · ${p.destino}` : "", p.texto ? `## Texto\n\n${p.texto}` : "", p.notas.length ? `## Notas\n\n${p.notas.map((n) => `- ${n}`).join("\n")}` : ""].filter(Boolean).join("\n\n");
}
export const conHito = (p: Pieza, que: string, quien = ""): Pieza => ({ ...p, hitos: [...(p.hitos ?? []), { cuando: ahora(), que, ...(quien ? { quien } : {}) }].slice(-40) });
export const guardarPieza = (p: Pieza) => guardar("piezas", p, cuerpoPieza(p));
export const pieza = (id: string) => leer<Pieza>("piezas", id);
export const piezas = () => listar<Pieza>("piezas");
const orden = (a: Pieza, b: Pieza) => a.codigo.localeCompare(b.codigo, "es", { numeric: true }) || a.variante.localeCompare(b.variante);
export function series(): Serie[] {
  const todas = piezas();
  return listar<SerieGuardada>("series").map((s) => ({ ...s, piezas: todas.filter((p) => p.serie === s.id).sort(orden) })).sort((a, b) => b.creada.localeCompare(a.creada));
}
export function serie(id: string): Serie { const s = leer<SerieGuardada>("series", id); return { ...s, piezas: piezas().filter((p) => p.serie === id).sort(orden) }; }

export function guardarSerie(d: Partial<SerieGuardada> & { nombre: string }): Serie {
  if (!d.nombre?.trim()) throw new Malo("La serie necesita un nombre");
  const antes = d.id && existe("series", d.id) ? leer<SerieGuardada>("series", d.id) : null;
  const s: SerieGuardada = { creada: ahora(), color: COLORES[listar("series").length % COLORES.length]!, palabra: "", estilo: "", origen: "", objetivo: "", ...antes, ...d, id: antes?.id ?? `${dia()}-${nuevoId(d.nombre)}` };
  guardar("series", s, `# ${s.nombre}\n\n${s.objetivo}\n\n**Palabra de la semana:** ${s.palabra || "—"} · **Estilo:** ${s.estilo || "—"}`);
  return serie(s.id);
}
/** Lo que se hace suelto, fuera de una semana, también es una pieza: así nada se pierde por el camino. */
export const SUELTAS = "sueltas";
export function serieSueltas() { if (!existe("series", SUELTAS)) guardar("series", { id: SUELTAS, nombre: "Piezas sueltas", creada: ahora(), color: "turquesa", palabra: "", estilo: "", origen: "Taller", objetivo: "Lo que se hace fuera de la semana." } satisfies SerieGuardada, "# Piezas sueltas"); return serie(SUELTAS); }
export const siguienteCodigo = (s: Serie, f: Formato) => { const l = f === "carrusel" ? "C" : f === "ia" ? "X" : "R"; return `${l}${Math.max(0, ...s.piezas.filter((p) => p.codigo[0] === l).map((p) => Number(p.codigo.slice(1)))) + 1}`; };
export function nuevaPieza(d: { serie: string; codigo: string; variante: string; formato: Formato; gancho: string } & Partial<Pieza>): Pieza {
  leer("series", d.serie);
  if (!/^[RCX]\d{1,3}$/.test(d.codigo)) throw new Malo("El código es R, C o X y un número: R1, C2, X1");
  if (!/^[A-D]$/.test(d.variante)) throw new Malo("La variante es A, B, C o D");
  if (!d.gancho?.trim()) throw new Malo("La pieza necesita un gancho");
  const id = idPieza(d.serie, d.codigo, d.variante); if (existe("piezas", id)) throw new Malo(`Ya existe ${d.codigo} · ${d.variante} en esa serie`);
  return guardarPieza({ angulo: "", nivel: "", estado: "borrador", destino: d.variante === "A" ? "feed" : "prueba", red: "Instagram", fecha: "", hora: "", texto: "", archivo: "", portada: "", etiquetas: [], externo: "", publicadaEn: "", notas: [], trabajo: "", guion: "", creada: ahora(), ...d, id });
}

/** Huella del archivo que la persona aprobó: si cambia después, no se programa. */
export const huellaDe = (f: string) => { const s = statSync(f); return `${s.size}-${Math.round(s.mtimeMs)}`; };
const PASOS: Record<EstadoPieza, EstadoPieza[]> = {
  borrador: ["en produccion", "por aprobar", "descartada"], "en produccion": ["por aprobar", "borrador", "descartada"], "por aprobar": ["aprobada", "borrador", "en produccion", "descartada"],
  aprobada: ["confirmada", "por aprobar", "descartada"], confirmada: ["aprobada", "publicada"], publicada: [], descartada: ["borrador"],
};
/** Solo la persona aprueba y confirma, desde la app. Los agentes no pasan por aquí. */
export function cambiarPieza(id: string, d: Partial<Pieza>): Pieza {
  const p = pieza(id), pide = d.estado && d.estado !== p.estado ? d.estado : undefined;
  if (p.externo && Object.keys(d).some((k) => k !== "notas")) throw new Malo("Ya está programada en la red. Quítala allí primero y márcalo aquí.");
  const libres: (keyof Pieza)[] = ["gancho", "angulo", "nivel", "texto", "archivo", "portada", "etiquetas", "red", "fecha", "hora", "destino", "notas", "guion", "objetivo", "tema", "encargo", "segundos"];
  const n: Pieza = { ...p }; for (const k of libres) if (d[k] !== undefined) (n as unknown as Record<string, unknown>)[k] = d[k];
  if (n.fecha && !/^\d{4}-\d{2}-\d{2}$/.test(n.fecha)) throw new Malo("Fecha no válida");
  if (n.hora && !/^([01]\d|2[0-3]):[0-5]\d$/.test(n.hora)) throw new Malo("Hora no válida");
  if (p.estado === "publicada" && libres.some((k) => k !== "notas" && JSON.stringify(n[k]) !== JSON.stringify(p[k]))) throw new Malo("Ya está publicada: no se puede cambiar");
  // Si cambia lo que se va a publicar, la aprobación anterior ya no vale.
  const toca = (["texto", "archivo", "red", "fecha", "hora", "destino", "portada", "gancho"] as const).some((k) => n[k] !== p[k]) || JSON.stringify(n.etiquetas) !== JSON.stringify(p.etiquetas);
  if (toca && !pide && p.estado === "confirmada") n.estado = "aprobada";
  // El texto lo escribe él mismo en el último paso: cambiarlo pide confirmar otra vez, no volver a revisar el vídeo.
  const contenido = n.archivo !== p.archivo || n.gancho !== p.gancho;
  if (contenido && !pide && ["aprobada", "confirmada"].includes(p.estado)) n.estado = "por aprobar";
  if ((contenido || n.texto !== p.texto) && pide === "confirmada") throw new Malo("Has cambiado la pieza: guárdala y apruébala antes de confirmarla");
  if (pide) {
    if (!PASOS[p.estado].includes(pide)) throw new Malo(`No se puede pasar de «${p.estado}» a «${pide}»`);
    if (pide === "publicada") throw new Malo("«Publicada» la pone la red, no se marca a mano");
    if (["aprobada", "confirmada"].includes(pide) && (!n.archivo || !existsSync(n.archivo))) throw new Malo("Falta el archivo de la pieza");
    if (pide === "aprobada") n.huella = huellaDe(n.archivo);
    if (pide === "confirmada") {
      if (n.etiquetas.includes("voz-ia") && n.red !== "Instagram" && !/\bIA\b|inteligencia artificial/i.test(n.texto)) throw new Malo(`En ${n.red} el aviso va en el texto: di que lleva voz o imagen hecha con IA`);
      if (!n.fecha || !n.hora) throw new Malo("Ponle día y hora antes de confirmarla");
      if (n.destino === "sin destino") throw new Malo("Elige si va al perfil o como prueba");
      if (!n.texto.trim()) throw new Malo("Falta el texto de la publicación");
      if (Date.parse(instanteMadrid(n.fecha, n.hora)) <= Date.now()) throw new Malo("Esa hora ya ha pasado");
    }
    n.estado = pide;
    const q = { aprobada: p.estado === "confirmada" ? "La quitas del calendario" : "La apruebas", confirmada: `La pones en el calendario: ${n.fecha}, ${n.hora}`, descartada: "La descartas", borrador: p.estado === "descartada" ? "La recuperas" : "" }[pide as string]; if (q) return guardarPieza(conHito(n, q));
  }
  return guardarPieza(n);
}

/** Lo que mira el publicador. Solo entran piezas confirmadas por la persona. */
export function planDe(s: Serie) {
  return s.piezas.filter((p) => p.estado === "confirmada").sort((a, b) => `${a.fecha}${a.hora}`.localeCompare(`${b.fecha}${b.hora}`)).map((p) => ({
    id: p.id, pieza: p.codigo, variante: p.variante, formato: p.formato, red: p.red, cuando: instanteMadrid(p.fecha, p.hora), prueba: p.destino === "prueba", texto: p.texto, archivo: p.archivo.replaceAll("\\", "/"), portada: p.portada.replaceAll("\\", "/"), etiquetas: p.etiquetas,
  }));
}
export const carpetaSerie = (id: string) => join(R.proyectos, `serie-${id}`);
/** La carpeta de la semana. */
export function escribirEntrega(id: string) {
  const s = serie(id), c = carpetaSerie(id), e = join(c, "entrega"); mkdirSync(e, { recursive: true }); mkdirSync(join(c, "assets"), { recursive: true });
  for (const p of s.piezas) mkdirSync(join(c, p.codigo.toLowerCase()), { recursive: true });
  const fila = (p: Pieza) => `| ${p.codigo} · ${p.variante} | ${p.gancho} | ${p.fecha || "—"} | ${p.hora || "—"} | ${p.red} | ${p.destino === "feed" ? "perfil" : p.destino} | ${p.estado} |`;
  const hoja = (x: string) => x.replace(/[&<>"]/g, (y) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[y]!), rel = (f: string) => encodeURI(relative(e, f).replaceAll("\\", "/"));
  writeFileSync(join(c, "brief.md"), `# ${s.nombre}\n\n${s.objetivo || "Sin objetivo escrito."}\n\n- Palabra de la semana: ${s.palabra || "—"}\n- Estilo: ${s.estilo || "—"}\n- Origen: ${s.origen || "—"}\n`);
  writeFileSync(join(c, "brief-reels.md"), `# Reels\n\n${s.piezas.filter((p) => p.formato === "reel").map((p) => `- **${p.codigo} · ${p.variante}** ${p.gancho} — ángulo: ${p.angulo || "—"}; nivel: ${p.nivel || "—"}`).join("\n") || "Ninguno."}\n`);
  writeFileSync(join(c, "brief-ia.md"), `# Piezas generadas con IA\n\n${s.piezas.filter((p) => p.formato === "ia").map((p) => `- **${p.codigo} · ${p.variante}** ${p.gancho}`).join("\n") || "Ninguna. Coste: 0 €."}\n`);
  writeFileSync(join(e, "calendario.md"), `# Calendario · ${s.nombre}\n\nHora de Madrid.\n\n| Pieza | Gancho | Día | Hora | Red | Destino | Estado |\n|---|---|---|---|---|---|---|\n${[...s.piezas].sort((a, b) => `${a.fecha || "9"}${a.hora}`.localeCompare(`${b.fecha || "9"}${b.hora}`)).map(fila).join("\n")}\n\n## Textos y portadas\n\n${s.piezas.map((p) => `### ${p.codigo} · ${p.variante}: ${p.gancho}\n\n${p.texto || "Sin texto todavía."}\n\n- Archivo: ${p.archivo || "—"}\n- Portada: ${p.portada || "—"}`).join("\n\n")}\n`);
  // Hoja de revisión: edición, portada y texto de cada pieza, para mirarlo todo de un vistazo.
  writeFileSync(join(e, "revision.html"), `<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${hoja(s.nombre)}</title><style>body{font:16px/1.5 system-ui;margin:32px;background:#f3f4fd;color:#1b2138}main{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:20px}article{background:#fff;border-radius:14px;padding:16px}img,video{width:100%;border-radius:10px;background:#10131f}h2{font-size:18px;margin:12px 0 4px}p{white-space:pre-wrap}small{color:#4b5573}</style><h1>${hoja(s.nombre)}</h1><main>${s.piezas.map((p) => `<article>${p.archivo && existsSync(p.archivo) ? (/\.(mp4|mov|webm)$/i.test(p.archivo) ? `<video controls preload="metadata" src="${rel(p.archivo)}"${p.portada && existsSync(p.portada) ? ` poster="${rel(p.portada)}"` : ""}></video>` : `<img alt="" src="${rel(p.archivo)}">`) : "<small>Sin archivo todavía</small>"}<h2>${hoja(p.gancho)}</h2><small>${p.codigo} · ${p.variante} · ${p.red} · ${p.destino === "feed" ? "perfil" : p.destino} · ${p.fecha ? `${p.fecha} ${p.hora}` : "sin fecha"} · ${p.estado}</small><p>${hoja(p.texto || "Sin texto todavía.")}</p></article>`).join("")}</main></html>`);
  writeFileSync(join(e, "plan.json"), JSON.stringify({ serie: s.id, zona: "Europe/Madrid", publicaciones: planDe(s) }, null, 2));
  return { carpeta: c, calendario: join(e, "calendario.md"), plan: join(e, "plan.json"), confirmadas: planDe(s).length };
}

/** La elección de la persona se convierte en serie: cada pieza y sus variantes, listas para producir. */
export function crearDeEleccion(p: Propuesta, e: { estilo: string; piezas: EleccionPieza[]; notas: string; palabra?: string }): Propuesta {
  const palabra = (e.palabra ?? p.palabra).trim().toUpperCase(); if (palabra && !/^[A-ZÁÉÍÓÚÑ0-9]{3,16}$/.test(palabra)) throw new Malo("La palabra tiene que ser una sola, de 3 a 16 letras");
  if (p.eleccion) throw new Malo("Esta propuesta ya está elegida");
  const si = e.piezas.filter((x) => x.producir); if (!si.length) throw new Malo("Elige al menos una pieza");
  const est = p.estilos.find((x) => x.id === e.estilo); if (!est) throw new Malo("Elige un estilo");
  for (const x of si) { // todo se comprueba antes de crear nada
    const o = p.piezas.find((y) => y.codigo === x.codigo); if (o?.angulos.some((a) => !a.gancho.trim())) throw new Malo(`A ${x.codigo} le falta un gancho`); if (x.variantes.includes("D") && !o?.extra) throw new Malo(`${x.codigo} no tiene un cuarto gancho para la variante D`); if (!o) throw new Malo(`No existe la pieza ${x.codigo}`);
    if (!o.angulos[x.angulo] || ![0, 1, 2].includes(x.nivel)) throw new Malo(`Elección no válida en ${x.codigo}`);
    if (!x.variantes.length || x.variantes.some((v) => !/^[A-D]$/.test(v))) throw new Malo(`Elige al menos una variante en ${x.codigo}`);
  }
  const s = guardarSerie({ nombre: p.nombre, palabra, estilo: est.nombre, origen: p.origen, objetivo: e.notas });
  for (const x of si) {
    const o = p.piezas.find((y) => y.codigo === x.codigo)!;
    const resto = o.angulos.filter((_, i) => i !== x.angulo); // cada variante, su propio gancho, como en la captura 5
    [...new Set(x.variantes)].sort().forEach((v, i) => {
      const a = v === "D" && o.extra ? { tipo: o.angulos[x.angulo]!.tipo, nombre: "Gancho extra", gancho: o.extra, cuenta: "" } : i === 0 ? o.angulos[x.angulo]! : resto[(i - 1) % resto.length]!;
      nuevaPieza({ serie: s.id, codigo: o.codigo, variante: v, formato: o.formato, gancho: a.gancho, angulo: a.tipo || a.nombre, nivel: NIVELES[x.nivel]!, objetivo: o.objetivo === "alcance" ? "" : o.objetivo ?? "", tema: o.tema, encargo: [a.cuenta, x.nota].filter(Boolean).join(". "), momento: o.momento, sinGuion: o.formato === "carrusel" || !!o.momento, destino: (i === 0 || o.formato === "carrusel" ? "feed" : "prueba") as Destino, notas: [o.tema, a.tipo ? a.nombre : "", a.cuenta, x.nota].filter((y): y is string => !!y) });
    });
  }
  const r: Propuesta = { ...p, eleccion: { fecha: ahora(), estilo: e.estilo, piezas: e.piezas, notas: e.notas, serie: s.id, palabra } };
  guardar("propuestas", r, cuerpoPropuesta(r)); escribirEntrega(s.id); return r;
}
export function textoEleccion(p: Propuesta) {
  const e = p.eleccion; if (!e) return "";
  return [`SELECCIÓN · ${p.nombre}`, `Estilo: ${p.estilos.find((x) => x.id === e.estilo)?.nombre}`, e.palabra ? `Palabra: ${e.palabra}` : "", ...e.piezas.map((x) => { const o = p.piezas.find((y) => y.codigo === x.codigo)!; return x.producir ? `${x.codigo}: ángulo ${x.angulo + 1} (${o.angulos[x.angulo]!.nombre}), nivel ${NIVELES[x.nivel]}, variantes ${x.variantes.join(", ")}${x.nota ? ` · ${x.nota}` : ""}` : `${x.codigo}: no producir`; }), e.notas ? `Notas: ${e.notas}` : ""].filter(Boolean).join("\n");
}
export const cuerpoPropuesta = (p: Propuesta) => `# ${p.nombre}\n\n${p.aprendido}\n\n${p.piezas.map((x) => `## ${x.codigo} · ${x.tema}\n\n${x.angulos.map((a, i) => `${i + 1}. **${a.nombre}:** ${a.gancho}`).join("\n")}`).join("\n\n")}${p.eleccion ? `\n\n## Elección\n\n${textoEleccion(p)}` : ""}`;

export const versionesDe = (p: Pieza): VersionPieza[] => (p.versiones?.length ? p.versiones : p.archivo && existsSync(p.archivo) ? [{ archivo: p.archivo, portada: p.portada, metodo: "El primero", trabajo: p.trabajo, fecha: "" }] : []).filter((v) => existsSync(v.archivo));
export const metodoDe = (t: Trabajo) => t.datos.ejecutor === "correccion" ? `Corregido: ${String(t.datos.nota ?? "").slice(0, 60)}` : t.tipo === "flick" ? `Flick ${t.datos.estilo}${t.datos.estiloNombre ? `, ${t.datos.estiloNombre}` : ""}` : formato(String(t.datos.formato ?? ""))?.nombre ?? t.nombre;
/** Cuando Forge acaba, la pieza pasa a «por aprobar» con su archivo. */
export function alTerminarTrabajo(t: Trabajo) {
  if (!t.pieza || !existe("piezas", t.pieza)) return;
  const p = pieza(t.pieza); if (p.estado !== "en produccion" || p.trabajo !== t.id) return; // descartada, cerrada o con otro trabajo: no se toca
  if (t.estado !== "terminado") { guardarPieza({ ...p, estado: p.archivo && existsSync(p.archivo) ? "por aprobar" : "borrador", notas: [...p.notas, t.estado === "cancelado" ? "Producción cancelada" : `Producción fallida: ${t.error}`] }); return; }
  p.notas = p.notas.filter((x) => !/^Producción (fallida|cancelada)/.test(x)); // ya ha salido: el fallo anterior no confunde
  // El resultado se guarda en la carpeta de la serie: r1/A, c1/A…
  // Si ya había un vídeo, el nuevo va a su propia carpeta: el anterior se conserva y se puede volver a él.
  const antes = versionesDe(p), base = join(carpetaSerie(p.serie), p.codigo.toLowerCase(), p.variante), d = antes.length ? join(base, `v${antes.length + 1}`) : base, copia = (f: string) => { const o = join(d, basename(f)); mkdirSync(d, { recursive: true }); if (o !== f) copyFileSync(f, o); return o; };
  const s = t.salidas.filter((f) => existsSync(f) && !/render-qa/.test(f) && /\.(mp4|mov|webm|png|jpe?g)$/i.test(f)).map(copia);
  const v = s.find((f) => /\.(mp4|mov|webm)$/i.test(f)) ?? s.find((f) => /slide-0*1\.png$/i.test(f)) ?? "";
  const portada = s.find((f) => /slide-0*1\.png$/i.test(f)) ?? s.find((f) => /(poster|portada).*\.(jpg|png)$/i.test(f)) ?? "";
  // Los carruseles dejan escrito el texto del post: se propone, y se pone solo si no había ninguno.
  const cap = t.carpeta ? join(t.carpeta, "caption.txt") : "", post = cap && existsSync(cap) ? readFileSync(cap, "utf8").trim().slice(0, 4000) : "";
  guardarPieza({ ...p, ...(post ? { texto: p.texto.trim() ? p.texto : post, textos: [post, ...(p.textos ?? []).filter((x) => x !== post)].slice(0, 6) } : {}), estado: "por aprobar", archivo: v, portada, trabajo: t.id, versiones: [...antes, ...(v ? [{ archivo: v, portada, metodo: metodoDe(t), trabajo: t.id, fecha: ahora() }] : [])] }); escribirEntrega(p.serie); void dirname;
}
export const resumenRuta = (f: string) => relative(R.proyectos, f) || basename(f, extname(f));
export { slug };
