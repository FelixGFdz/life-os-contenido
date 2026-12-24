import { createWriteStream, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, extname, join, resolve } from "node:path";
import { spawn } from "node:child_process";
import { pipeline } from "node:stream/promises";
import type { Decision, EleccionPieza, Grabacion, Guion, Idea, Propuesta, Proyecto, Recurso, Resumen, Tarea } from "../compartido/tipos.ts";
import { FORMATOS, VOZ, pide } from "../compartido/formatos.ts";
import { N, PUERTO, R } from "./config.ts";
import { configurado } from "./negocio.ts";
import { Malo, apartar, danadas, guardar, leer, listar, nuevoId, slug } from "./boveda.ts";
import { EXT_SERVIBLES, crearServidor, enviarArchivo, ruta, rutaPermitida } from "./http.ts";
import { arrancarCola, cancelar, cuandoAcabe, encolar, leerRegistro, pararTodo, registrar, reintentar, trabajo, trabajos } from "./trabajos.ts";
import { bandeja } from "./claude.ts";
import { alTerminarTrabajo, cambiarPieza, crearDeEleccion, cuerpoPropuesta, escribirEntrega, guardarPieza, guardarSerie, nuevaPieza, pieza, piezas, series, textoEleccion } from "./series.ts";
import { corregir, efectos, estilos, informeJuez, marca, producir } from "./forge.ts";
import { anadirGrabacion, claveMomento, deClave, frasesDe, grabacionFallida, grabaciones, guardarGrabacion } from "./momentos.ts";
import { anadirCuenta, cuentas, guardarIdea, ideas, informe, leerCuentas } from "./competencia.ts";
import { catalogo, hayReelsFlick, limpiarVoz, motivosOjo, revisarVideo } from "./flick.ts";
import { estilosSelector, agentes, escribirPost, guardarDecision, guardarGuion, guardarProyecto, guardarRecurso, guardarTarea, lanzar, lecturas } from "./agentes.ts";
import { archivosDe, despublicar, metricasAMano, programar, publicadaAMano, resolver, resultados } from "./publicar.ts";
import { sesiones } from "./sesiones.ts";
import { conexiones } from "./conexiones.ts";
import { espacio, limpiarTemporales } from "./espacio.ts";
import { ajustes, colchon, embudo, foco, guardarFoco, guardarAjustes, guardarObjetivo, guardarOportunidad, guardarSemana, lunes, objetivo, objetivos, oportunidades, semanas } from "./embudo.ts";
import { cambiarDerivado, derivados, olvidarViejos, paginaRecurso } from "./canales.ts";
import { MODELOS, activarSecuencia, aprobarSecuencia, cambiarSecuencia, cancelarSemanal, estadoCorreo, libre, nombreGrupo, nuevaSecuencia, pararSecuencia, pasosServicio, programarSemanal, resolverSemanal, secuencias, vencerSemanales } from "./correo.ts";
import { sembrar } from "./siembra.ts";
import { aceptarGuion, adoptarGuion, adoptarSueltos, adoptarTrabajo, arrancarSemana, cambiarGuion, elegirVersion, escribirGuion, estadoTaller, fichaTaller, metodosDe, muestraFlick, nuevaEnTaller, nuevaVariante, otraComo, otroFormato, pararPieza, pasarPorRevisor, pegarGuion, piezaDeForge, ponerAuto, producirPieza, sinGuion, taller, volverAtras } from "./taller.ts";
import { ahora, dia, instanteMadrid } from "./fechas.ts";

const txt = (v: unknown, campo: string, max = 20_000) => { if (typeof v !== "string" || !v.trim()) throw new Malo(`Falta: ${campo}`); if (v.length > max) throw new Malo(`${campo}: demasiado largo`); return v.trim(); };
const opc = (v: unknown, max = 20_000) => (typeof v === "string" ? v.slice(0, max) : "");

/** La web se lee del disco en cada visita, pero el servidor es el que arrancó: si no son de la misma versión, hay que reabrir. */
const marcaWeb = () => { try { return readFileSync(join(R.dist, "index.html"), "utf8"); } catch { return ""; } }, alArrancar = marcaWeb();
ruta("GET", "/api/salud", () => ({ bien: true, app: "life-os", pid: process.pid, nueva: marcaWeb() !== alArrancar, ocupada: trabajos().some((t) => t.estado === "en marcha"), danadas: [...danadas].map(([nota, error]) => ({ nota, error })) }));
ruta("GET", "/api/hoy", (): Resumen => {
  const ps = piezas(), ya = Date.now(), ts = trabajos();
  const ta = taller();
  return {
    taller: ta.filter((f) => f.situacion.turno === "tú" && !["por aprobar"].includes(f.pieza.estado)).slice(0, 60), haciendo: ta.filter((f) => f.situacion.turno === "máquina" && f.situacion.trabajo).slice(0, 8),
    colchon: colchon(), foco: foco() ? { ...foco()!, nombre: objetivo(foco()!.objetivo)!.nombre } : null, seguimientos: embudo().vencidas,
    elegir: listar<Propuesta>("propuestas").filter((p) => !p.eleccion).sort((a, b) => b.creada.localeCompare(a.creada)), aprobar: ps.filter((p) => p.estado === "por aprobar"),
    tareas: listar<Tarea>("tareas").filter((t) => !t.hecha).sort((a, b) => Number(b.urgente) - Number(a.urgente) || b.creada.localeCompare(a.creada)), sesiones: sesiones().filter((s) => s.estado !== "terminada"),
    proximas: ps.filter((p) => p.estado === "confirmada" && Date.parse(instanteMadrid(p.fecha, p.hora)) > ya).sort((a, b) => `${a.fecha}${a.hora}`.localeCompare(`${b.fecha}${b.hora}`)).slice(0, 5),
    trabajos: ts.filter((t) => ["en marcha", "en cola", "en espera"].includes(t.estado)),
    avisos: [...[...danadas].map(([n]) => `La nota ${n} no se puede leer. Ábrela en Obsidian y revisa la cabecera.`), ...ps.filter((p) => p.estado === "confirmada" && !p.externo && Date.parse(instanteMadrid(p.fecha, p.hora)) <= ya).map((p) => `${p.codigo} · ${p.variante} «${p.gancho}» pasó de hora sin programarse.`), ...ps.filter((p) => p.externo.startsWith("dudoso:")).map((p) => `No sé si ${p.codigo} · ${p.variante} «${p.gancho}» llegó a programarse. Ábrela y dímelo.`), ...ps.filter((p) => p.estado === "confirmada" && p.externo && !p.externo.startsWith("dudoso:") && Date.parse(instanteMadrid(p.fecha, p.hora)) < ya - 2 * 3600_000).map((p) => `${p.codigo} · ${p.variante} «${p.gancho}» tendría que haber salido ya en ${p.red}. Compruébalo y márcalo en su ficha.`)],
  };
});

/* Tareas, proyectos y decisiones */
ruta("GET", "/api/tareas", () => listar<Tarea>("tareas").sort((a, b) => Number(b.urgente) - Number(a.urgente) || b.creada.localeCompare(a.creada)));
ruta("POST", "/api/tareas", ({ cuerpo: c }) => { const t = txt(c.titulo, "la tarea", 200); return guardarTarea({ id: nuevoId(t), titulo: t, proyecto: opc(c.proyecto, 120), origen: opc(c.origen, 60) || "Agregado por ti", urgente: c.urgente === true, hecha: false, creada: ahora(), completada: "", contexto: opc(c.contexto) }); });
ruta("PUT", "/api/tareas/:id", ({ params, cuerpo: c }) => { const t = leer<Tarea>("tareas", params.id!), hecha = typeof c.hecha === "boolean" ? c.hecha : t.hecha; return guardarTarea({ ...t, titulo: c.titulo !== undefined ? txt(c.titulo, "la tarea", 200) : t.titulo, contexto: c.contexto !== undefined ? opc(c.contexto) : t.contexto, urgente: typeof c.urgente === "boolean" ? c.urgente : t.urgente, proyecto: c.proyecto !== undefined ? opc(c.proyecto, 120) : t.proyecto, hecha, completada: hecha ? t.completada || ahora() : "" }); });
ruta("DELETE", "/api/tareas/:id", ({ params }) => apartar("tareas", params.id!));
ruta("GET", "/api/proyectos", () => ({ proyectos: listar<Proyecto>("proyectos"), decisiones: listar<Decision>("decisiones").sort((a, b) => b.fecha.localeCompare(a.fecha)), sesiones: sesiones() }));
ruta("POST", "/api/proyectos", ({ cuerpo: c }) => { const n = txt(c.nombre, "el nombre", 120); return guardarProyecto({ id: nuevoId(n), nombre: n, etapa: opc(c.etapa, 120), estado: "activo", carpeta: opc(c.carpeta, 300), resumen: opc(c.resumen), creado: ahora(), siguiente: opc(c.siguiente, 400) }); });
ruta("PUT", "/api/proyectos/:id", ({ params, cuerpo: c }) => { const p = leer<Proyecto>("proyectos", params.id!); const n = { ...p }; for (const k of ["nombre", "etapa", "estado", "carpeta", "resumen", "siguiente"] as const) if (typeof c[k] === "string") n[k] = c[k].slice(0, 4000); if (!n.nombre.trim()) throw new Malo("Falta: el nombre"); return guardarProyecto(n); });
ruta("POST", "/api/decisiones", ({ cuerpo: c }) => { const t = txt(c.texto, "la decisión", 2000); return guardarDecision({ id: nuevoId(`${dia()} ${t}`), proyecto: opc(c.proyecto, 120), fecha: dia(), texto: t, motivo: opc(c.motivo, 2000) }); });

/* Contenido */
ruta("GET", "/api/series", () => series());
ruta("POST", "/api/series", ({ cuerpo: c }) => guardarSerie({ nombre: txt(c.nombre, "el nombre", 120), palabra: opc(c.palabra, 20), objetivo: opc(c.objetivo, 2000), estilo: opc(c.estilo, 60) }));
ruta("POST", "/api/piezas", ({ cuerpo: c }) => nuevaPieza({ serie: txt(c.serie, "la serie"), codigo: txt(c.codigo, "el código", 4), variante: txt(c.variante, "la variante", 1), formato: ["reel", "carrusel", "ia"].includes(c.formato) ? c.formato : "reel", gancho: txt(c.gancho, "el gancho", 300) }));
ruta("GET", "/api/piezas/:id", ({ params }) => { const p = pieza(params.id!), t = trabajos().find((x) => x.id === p.trabajo); let archivos: string[] = []; try { archivos = archivosDe(p); } catch { /* aún sin archivo */ } return { pieza: p, archivos, trabajo: t ?? null, juez: t?.carpeta ? informeJuez(t.carpeta) : null }; });
ruta("PUT", "/api/piezas/:id", ({ params, cuerpo }) => { if (cuerpo.archivo) rutaPermitida(cuerpo.archivo, [R.proyectos]); const p = cambiarPieza(params.id!, cuerpo); escribirEntrega(p.serie); return p; });
ruta("POST", "/api/piezas/:id/producir", ({ params, cuerpo: c }) => {
  const p = pieza(params.id!); if (p.externo || ["en produccion", "confirmada", "publicada"].includes(p.estado)) throw new Malo("Esa pieza ya está en marcha o cerrada");
  const t = producir(txt(c.formato, "el formato"), c.datos ?? {}, { pieza: p.id, confirmado: c.confirmado === true }); guardarPieza({ ...p, estado: "en produccion", trabajo: t.id }); return t;
});
ruta("POST", "/api/piezas/:id/a-mano", ({ params, cuerpo: c }) => publicadaAMano(params.id!, { fecha: opc(c.fecha, 10), hora: opc(c.hora, 5), enlace: opc(c.enlace, 500) }));
ruta("POST", "/api/piezas/:id/no-publicada", ({ params }) => despublicar(params.id!));
ruta("PUT", "/api/piezas/:id/metricas", ({ params, cuerpo }) => metricasAMano(params.id!, cuerpo));
ruta("POST", "/api/piezas/:id/programar", ({ params, cuerpo }) => programar(params.id!, cuerpo.confirmo));
ruta("POST", "/api/piezas/:id/resolver", ({ params, cuerpo }) => resolver(params.id!, String(cuerpo.que)));
ruta("POST", "/api/series/:id/entrega", ({ params }) => escribirEntrega(params.id!));
ruta("GET", "/api/resultados", ({ query: q }) => resultados({ serie: q.get("serie") ?? "", destino: q.get("destino") ?? "", formato: q.get("formato") ?? "", forzar: q.get("forzar") === "1" }).then((r) => ({ ...r, lectura: lecturas()[0] ?? null })));

/* Taller: una pieza, de la idea a la publicación */
ruta("GET", "/api/taller", () => ({ fichas: taller() }));
ruta("GET", "/api/taller/metodos", () => estadoTaller());
ruta("GET", "/api/taller/:id", ({ params }) => { const p = pieza(params.id!); return { ...fichaTaller(p.id), metodos: metodosDe(p) }; });
ruta("POST", "/api/taller", ({ cuerpo }) => nuevaEnTaller(cuerpo));
ruta("POST", "/api/taller/adoptar", ({ cuerpo: c }) => (c.guion ? adoptarGuion(String(c.guion)) : adoptarTrabajo(txt(c.trabajo, "el trabajo"))));
ruta("POST", "/api/taller/:id/guion", ({ params, cuerpo }) => escribirGuion(params.id!, cuerpo));
ruta("POST", "/api/taller/:id/revisor", ({ params }) => pasarPorRevisor(params.id!));
ruta("POST", "/api/taller/:id/pegar", ({ params, cuerpo }) => pegarGuion(params.id!, txt(cuerpo.texto, "el guion")));
ruta("POST", "/api/taller/:id/aceptar", ({ params, cuerpo }) => aceptarGuion(params.id!, cuerpo.vale !== false));
ruta("POST", "/api/taller/:id/sin-guion", ({ params, cuerpo }) => sinGuion(params.id!, cuerpo.si !== false));
ruta("POST", "/api/taller/:id/auto", ({ params, cuerpo }) => ponerAuto(params.id!, cuerpo));
ruta("POST", "/api/taller/:id/producir", ({ params, cuerpo: c }) => producirPieza(params.id!, txt(c.metodo, "el método"), c.datos ?? {}, c.confirmado === true));
ruta("POST", "/api/taller/:id/version", ({ params, cuerpo }) => elegirVersion(params.id!, txt(cuerpo.archivo, "la versión")));
ruta("POST", "/api/taller/:id/parar", ({ params }) => pararPieza(params.id!));
ruta("POST", "/api/taller/:id/post", ({ params, cuerpo }) => escribirPost(params.id!, opc(cuerpo.nota, 1000)));
ruta("POST", "/api/taller/:id/variante", ({ params, cuerpo }) => nuevaVariante(params.id!, txt(cuerpo.gancho, "el gancho", 300)));
ruta("POST", "/api/taller/:id/formato", ({ params }) => otroFormato(params.id!));
ruta("POST", "/api/taller/:id/otra", ({ params, cuerpo }) => otraComo(params.id!, txt(cuerpo.tema, "el tema nuevo", 2000)));

/* Selector */
ruta("GET", "/api/propuestas", () => listar<Propuesta>("propuestas").sort((a, b) => b.creada.localeCompare(a.creada)));
ruta("GET", "/api/propuestas/:id", ({ params }) => { const p = leer<Propuesta>("propuestas", params.id!); return { propuesta: p, texto: textoEleccion(p) }; });
ruta("POST", "/api/propuestas/:id/elegir", ({ params, cuerpo: c }) => {
  const ps = (Array.isArray(c.piezas) ? c.piezas : []).map((x: Partial<EleccionPieza>) => ({ codigo: String(x.codigo), producir: x.producir === true, angulo: Number(x.angulo), nivel: Number(x.nivel), variantes: Array.isArray(x.variantes) ? x.variantes.map(String) : [], pruebas: 0, nota: opc(x.nota, 500) }));
  const p = crearDeEleccion(leer<Propuesta>("propuestas", params.id!), { estilo: String(c.estilo), piezas: ps, notas: opc(c.notas, 2000), ...(typeof c.palabra === "string" ? { palabra: c.palabra } : {}) });
  // Desde aquí la máquina sigue sola. Todo a 0 €; publicar sigue siendo cosa tuya.
  arrancarSemana(series().find((s) => s.id === p.eleccion!.serie)!, ["todo", "guiones"].includes(c.modo) ? c.modo : c.seguir === true ? "todo" : "nada", p.eleccion!.palabra ?? "");
  return { propuesta: p, texto: textoEleccion(p) };
});
ruta("POST", "/api/propuestas", ({ cuerpo: c }) => { // a mano, sin agente
  const n = txt(c.nombre, "el nombre", 120), xs = Array.isArray(c.piezas) ? c.piezas : []; if (!xs.length) throw new Malo("Añade al menos una pieza");
  const p: Propuesta = { id: nuevoId(`${dia()} ${n}`), nombre: n, creada: ahora(), origen: "Hecha a mano", estilos: estilosSelector(), palabra: opc(c.palabra, 16).toUpperCase(), aprendido: "", piezas: xs.map((x: any, i: number) => { const g = (Array.isArray(x.ganchos) ? x.ganchos : []).map((y: unknown) => txt(y, "un gancho", 200)); if (g.length !== 3) throw new Malo("Cada pieza necesita tres ganchos"); const f = x.formato === "carrusel" ? "carrusel" as const : "reel" as const; return { codigo: `${f === "carrusel" ? "C" : "R"}${xs.slice(0, i + 1).filter((y: any) => (y.formato === "carrusel") === (f === "carrusel")).length}`, formato: f, tema: txt(x.tema, "el tema", 200), porque: "", angulos: g.map((y: string, k: number) => ({ nombre: `Ángulo ${k + 1}`, gancho: y, cuenta: "", origen: "" })), costes: ["0 €", "0 €", "0 € con código"] as [string, string, string], fotogramas: [], recomendado: { angulo: 0, nivel: 1 }, momento: "" }; }) };
  return guardar("propuestas", p, cuerpoPropuesta(p));
});

/* Momentos */
ruta("GET", "/api/grabaciones", () => grabaciones());
ruta("GET", "/api/grabaciones/:id", ({ params }) => { const g = leer<Grabacion>("grabaciones", params.id!); return { grabacion: g, frases: frasesDe(g) }; });
ruta("POST", "/api/grabaciones", ({ cuerpo: c }) => anadirGrabacion(txt(c.archivo, "el archivo"), opc(c.nombre, 120), opc(c.modelo) || undefined));
ruta("POST", "/api/grabaciones/:id/cortar", ({ params, cuerpo: c }) => { const g = leer<Grabacion>("grabaciones", params.id!), i = Number(c.momento), m = g.momentos[i]; if (!m) throw new Malo("Ese momento no existe"); const p = nuevaEnTaller({ tema: m.resumen || m.frase, gancho: m.frase, momento: claveMomento(g.id, m), encargo: m.problema }); return c.soloPieza ? p : producirPieza(p.id, "clip", { acabado: opc(c.acabado, 40) || "pulido" }); });
registrar("clip-a-reel", async (c) => {
  const m = deClave(String(c.t.datos.momento)), g = leer<Grabacion>("grabaciones", m.grabacion);
  const f = join(R.datos, "subidas", `clip-${slug(g.id)}-${Math.round(m.inicio * 100)}-${Math.round(m.fin * 100)}.mp4`);
  await c.ejecutar("ffmpeg", ["-y", "-v", "error", "-ss", String(m.inicio), "-i", g.archivo, "-t", String(m.fin - m.inicio), "-vf", "scale='if(gt(a,9/16),-2,1080)':'if(gt(a,9/16),1920,-2)',crop=1080:1920", "-c:v", "libx264", "-crf", "18", "-preset", "fast", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", f]);
  const id = String(c.t.datos.pieza ?? ""), viva = !id || (pieza(id).estado === "en produccion" && pieza(id).trabajo === c.t.id); if (!viva) return [f];
  const rico = /medio|máximo/.test(String(c.t.datos.nivel ?? "")), t = producir(rico ? "reel-rico" : "editar-reel", { video: f, gancho: String(c.t.datos.gancho), ...(rico ? { brief: String(c.t.datos.brief) } : {}) }, { pieza: id, nombre: `Clip: ${String(c.t.datos.gancho).slice(0, 50)}` }); if (id) guardarPieza({ ...pieza(id), trabajo: t.id }); return [f];
});
const SUBIBLES = /\.(mp4|mov|mkv|webm|mp3|wav|m4a|ogg|png|jpe?g|webp)$/i;
ruta("POST", "/api/subir", async ({ req, res, query }) => {
  const n = basename(query.get("nombre") ?? ""); if (!SUBIBLES.test(n)) throw new Malo("Ese tipo de archivo no se admite");
  const f = join(R.datos, "subidas", `${dia()}-${slug(n.replace(/\.[^.]+$/, ""))}-${Date.now().toString(36)}${extname(n).toLowerCase()}`), tmp = `${f}.parte`;
  try { await pipeline(req, createWriteStream(tmp)); if (!statSync(tmp).size) throw new Malo("El archivo está vacío"); renameSync(tmp, f); } catch (e) { rmSync(tmp, { force: true }); throw e; }
  res.writeHead(200, { "content-type": "application/json; charset=utf-8" }).end(JSON.stringify({ archivo: f }));
}, true);
ruta("GET", "/api/explorar", ({ query }) => {
  const d = query.get("carpeta") ? rutaPermitida(query.get("carpeta")!, [R.proyectos]) : R.proyectos;
  const xs = readdirSync(d, { withFileTypes: true }).filter((e) => !/^(node_modules|\.)/.test(e.name));
  return { carpeta: d, padre: d.toLowerCase() === resolve(R.proyectos).toLowerCase() ? "" : dirname(d), carpetas: xs.filter((e) => e.isDirectory()).map((e) => ({ nombre: e.name, ruta: join(d, e.name) })), archivos: xs.filter((e) => e.isFile() && EXT_SERVIBLES.has(extname(e.name).toLowerCase())).map((e) => ({ nombre: e.name, ruta: join(d, e.name), peso: statSync(join(d, e.name)).size })) };
});
ruta("GET", "/archivo", ({ query, req, res }) => { const f = rutaPermitida(query.get("ruta") ?? ""); if (!EXT_SERVIBLES.has(extname(f).toLowerCase()) || /\.(html|js|json)$/i.test(f)) throw new Malo("Ese tipo de archivo no se abre desde aquí"); if (/\.svg$/i.test(f)) res.setHeader("content-security-policy", "default-src 'none'; style-src 'unsafe-inline'"); enviarArchivo(req, res, f); }, true);
ruta("POST", "/api/abrir-carpeta", ({ cuerpo }) => { const f = rutaPermitida(cuerpo.ruta), esDir = statSync(f).isDirectory(); spawn("explorer.exe", esDir ? [f] : [`/select,${f}`], { detached: true, stdio: "ignore", windowsVerbatimArguments: false }).unref(); });

/* Forge y trabajos */
ruta("GET", "/api/forge", () => ({ formatos: FORMATOS, estilos: estilos(), marca: marca() }));
ruta("GET", "/api/efectos", () => efectos());
ruta("POST", "/api/forge/:formato", ({ params, cuerpo: c }) => {
  const d = c.datos ?? {}, comprobado = FORMATOS.find((f) => f.id === params.formato); if (comprobado) { for (const k of comprobado.campos) if (k.obligatorio && pide(k, d) && !String(d[k.id] ?? "").trim()) throw new Malo(`Falta: ${k.etiqueta}`); if ((comprobado.pago === "siempre" || d.voz === VOZ.forge) && c.confirmado !== true) throw new Malo("Este trabajo puede gastar dinero o créditos. Falta tu confirmación."); }
  const p = piezaDeForge(params.formato!, d); if (!p) return producir(params.formato!, d, { confirmado: c.confirmado === true });
  try { const t = producir(params.formato!, d, { confirmado: c.confirmado === true, pieza: p.id }); guardarPieza({ ...p, estado: "en produccion", trabajo: t.id, metodo: params.formato! }); return t; } catch (e) { apartar("piezas", p.id); throw e; }
});
ruta("GET", "/api/trabajos", () => trabajos().slice(0, 80));
ruta("GET", "/api/trabajos/:id", ({ params }) => { const t = trabajo(params.id!); let j = null; try { j = t.carpeta && existsSync(t.carpeta) ? informeJuez(t.carpeta) : null; } catch { /* informe a medias */ } const rev = join(t.carpeta || "x", "revision.json"); return { trabajo: t, registro: leerRegistro(t.id), juez: j, ojo: motivosOjo(rev) }; });
ruta("POST", "/api/trabajos/:id/cancelar", ({ params }) => cancelar(params.id!));
ruta("POST", "/api/trabajos/:id/repetir", ({ params, cuerpo }) => { const t = reintentar(params.id!, cuerpo.confirmado === true); if (t.pieza && t.tipo !== "agente") { const p = pieza(t.pieza); if (["borrador", "por aprobar"].includes(p.estado) && (!p.trabajo || p.trabajo === t.id)) guardarPieza({ ...p, estado: "en produccion", trabajo: t.id }); } return t; });
ruta("POST", "/api/trabajos/:id/corregir", ({ params, cuerpo }) => { const duena = piezas().find((p) => p.trabajo === params.id || p.versiones?.some((v) => v.trabajo === params.id)), t = corregir(params.id!, opc(cuerpo.nota, 2000), duena?.id); if (t.pieza) { const p = pieza(t.pieza); if (["por aprobar", "aprobada", "borrador"].includes(p.estado)) guardarPieza({ ...p, estado: "en produccion", trabajo: t.id, notas: [...p.notas, `Corrección: ${cuerpo.nota}`] }); } return t; });

/* Flick, si está instalado */
ruta("GET", "/api/flick", () => ({ estilos: catalogo().map((e) => ({ ...e, ejemplo: muestraFlick(e.id) })), hay: hayReelsFlick(), carpeta: R.flick }));
ruta("POST", "/api/flick/fabricar", ({ cuerpo: c }) => { const p = nuevaEnTaller({ tema: txt(c.tema, "de qué va"), desde: "directo" }); try { return trabajo(producirPieza(p.id, "flick", { estilo: String(c.estilo ?? ""), nota: opc(c.nota, 2000) }).trabajo); } catch (e) { apartar("piezas", p.id); throw e; } });
ruta("POST", "/api/flick/revisar", ({ cuerpo }) => revisarVideo(txt(cuerpo.archivo, "el vídeo")));
ruta("POST", "/api/flick/limpiar", ({ cuerpo }) => limpiarVoz(txt(cuerpo.archivo, "el audio"), opc(cuerpo.nivel)));

/* Guiones, competencia, captación */
ruta("GET", "/api/guiones", () => listar<Guion>("guiones").sort((a, b) => b.creado.localeCompare(a.creado)));
ruta("PUT", "/api/guiones/:id", ({ params, cuerpo }) => cambiarGuion(params.id!, cuerpo));
ruta("POST", "/api/guiones/:id/volver", ({ params, cuerpo }) => volverAtras(params.id!, cuerpo.rehacer === true));
ruta("DELETE", "/api/guiones/:id", ({ params }) => { const p = piezas().find((x) => x.guion === params.id && x.estado !== "descartada"); if (p) throw new Malo(`Lo está usando «${p.gancho}» en el Taller. Descarta antes esa pieza.`); return apartar("guiones", params.id!); });
ruta("GET", "/api/competencia", () => ({ ...informe(), ideas: ideas() }));
ruta("POST", "/api/competencia/leer", () => leerCuentas());
ruta("POST", "/api/cuentas", ({ cuerpo: c }) => anadirCuenta({ red: opc(c.red, 20), usuario: txt(c.usuario, "la cuenta", 200), porque: opc(c.porque, 300) }));
ruta("PUT", "/api/cuentas/:id", ({ params, cuerpo }) => { const c = cuentas().find((x) => x.id === params.id); if (!c) throw new Malo("Esa cuenta no está"); return guardar("cuentas", { ...c, activa: cuerpo.activa === true }); });
ruta("PUT", "/api/ideas/:id", ({ params, cuerpo: c }) => { const i = leer<Idea>("ideas", params.id!); if (!["nueva", "elegida", "descartada", "usada"].includes(c.estado)) throw new Malo("Estado no válido"); return guardarIdea({ ...i, estado: c.estado }); });
ruta("POST", "/api/ideas", ({ cuerpo: c }) => guardarIdea({ titulo: txt(c.titulo, "la idea", 200), gancho: opc(c.gancho, 300), notas: opc(c.notas, 2000), fuente: /^https:\/\//.test(opc(c.fuente)) ? opc(c.fuente, 500) : "", tipo: opc(c.fuente) ? "competencia" : "propia", puntos: 50 }));
ruta("GET", "/api/recursos", () => { const qs = secuencias(), ps = piezas(); return listar<Recurso>("recursos").sort((a, b) => b.creado.localeCompare(a.creado)).map((r) => ({ ...r, secuencia: qs.find((q) => q.nombre === `Bienvenida · ${r.palabra}`)?.id ?? "", pieza: ps.find((p) => p.recurso === r.id && p.estado !== "descartada")?.id ?? "" })); });
ruta("PUT", "/api/recursos/:id", ({ params, cuerpo: c }) => { const r = leer<Recurso>("recursos", params.id!); return guardarRecurso({ ...r, ...(typeof c.contenido === "string" ? { contenido: c.contenido.slice(0, 60_000), estado: "borrador" as const } : {}), ...(["borrador", "aprobado"].includes(c.estado) ? { estado: c.estado } : {}) }); });

/** El flujo listo para montarlo en Zernio o ManyChat: quien comenta la palabra recibe el mensaje. */
ruta("POST", "/api/recursos/:id/flujo", ({ params }) => { const r = leer<Recurso>("recursos", params.id!); if (r.estado !== "aprobado") throw new Malo("Aprueba antes el recurso"); const d = join(R.proyectos, "_captacion", slug(r.palabra)); mkdirSync(d, { recursive: true }); writeFileSync(join(d, "recurso.md"), r.contenido); writeFileSync(join(d, "flujo.json"), JSON.stringify({ palabra: r.palabra, disparador: "comentario que contiene la palabra", mensajes: r.mensajes, enlace: "PENDIENTE: página del recurso con casilla de consentimiento", correos: r.correos }, null, 2)); return { carpeta: d }; });

ruta("POST", "/api/recursos/:id/pagina", ({ params }) => { const r = leer<Recurso>("recursos", params.id!); return paginaRecurso(r, objetivos().find((o) => o.palabra === r.palabra)); });

/** Los correos del recurso pasan a una secuencia de bienvenida, para revisarla y activarla en Correo. */
ruta("POST", "/api/recursos/:id/secuencia", ({ params }) => {
  const r = leer<Recurso>("recursos", params.id!); if (r.estado !== "aprobado") throw new Malo("Aprueba antes el recurso"); const nombre = `Bienvenida · ${r.palabra}`, ya = secuencias().find((q) => q.nombre === nombre); if (ya) return ya;
  const o = objetivos().find((x) => x.palabra === r.palabra) ?? objetivos().find((x) => x.id === "lista") ?? objetivos()[0]!, q = nuevaSecuencia({ tipo: "bienvenida", objetivo: o.id, nombre }); return cambiarSecuencia(q.id, { pasos: r.correos.map((c, i) => ({ dia: MODELOS.bienvenida.pasos[i]?.[0] ?? i * 2, hora: "09:00", proposito: MODELOS.bienvenida.pasos[i]?.[1] ?? "", asuntos: [c.asunto], elegido: 0, texto: c.cuerpo.includes("[BAJA]") ? c.cuerpo : `${c.cuerpo.trim()}\n\n[BAJA]` })) });
});
/* Embudo, objetivos y canales */
ruta("GET", "/api/embudo", () => ({ embudo: embudo(), oportunidades: oportunidades(), objetivos: objetivos(), foco: foco(), semanas: semanas(), semana: lunes(), piezas: series().flatMap((s) => s.piezas.map((p) => ({ id: p.id, nombre: `${p.gancho} · ${s.nombre}` }))) }));
ruta("POST", "/api/oportunidades", ({ cuerpo }) => guardarOportunidad(null, cuerpo));
ruta("PUT", "/api/oportunidades/:id", ({ params, cuerpo }) => guardarOportunidad(params.id!, cuerpo));
ruta("DELETE", "/api/oportunidades/:id", ({ params }) => apartar("oportunidades", params.id!));
ruta("PUT", "/api/semanas/:id", ({ params, cuerpo }) => guardarSemana(params.id!, cuerpo));
ruta("GET", "/api/objetivos", () => objetivos());
const ponerObjetivo = (id: string, c: any, nuevo: boolean) => { const o = objetivo(id) ?? null; if (nuevo && o) throw new Malo(`Ya hay un objetivo que se llama «${o.nombre}». Ponle otro nombre.`); if (!nuevo && !o) throw new Malo("Ese objetivo no existe"); if (!o && !/^[a-z0-9-]{2,40}$/.test(id)) throw new Malo("Nombre corto no válido"); const n = { nombre: "", oferta: "", precio: "", publico: "", problema: "", peticion: "", palabra: "", enlace: "", nota: "", peso: 1, activo: true, ...o, id }; for (const k of ["nombre", "oferta", "precio", "publico", "problema", "peticion", "palabra", "enlace", "nota"] as const) if (typeof c[k] === "string") n[k] = c[k].slice(0, 1000).trim(); if (c.peso !== undefined) { const p = Number(c.peso); if (!(p >= 0 && p <= 10)) throw new Malo("El peso va de 0 a 10"); n.peso = p; } if (typeof c.activo === "boolean") n.activo = c.activo; if (!n.nombre) throw new Malo("Falta: el nombre"); if (n.enlace && !/^https:\/\//.test(n.enlace)) throw new Malo("El enlace empieza por https://"); return guardarObjetivo(n); };
ruta("POST", "/api/objetivos", ({ cuerpo: c }) => ponerObjetivo(slug(txt(c.nombre, "el nombre")).slice(0, 40), c, true));
ruta("PUT", "/api/objetivos/:id", ({ params, cuerpo: c }) => ponerObjetivo(params.id!, c, false));
ruta("GET", "/api/ajustes", () => ({ ...ajustes(), colchon: colchon() }));
ruta("PUT", "/api/ajustes", ({ cuerpo }) => guardarAjustes(cuerpo));
ruta("PUT", "/api/foco", ({ cuerpo }) => ({ foco: guardarFoco(cuerpo) }));
ruta("GET", "/api/canales", () => { vencerSemanales(); return { derivados: derivados(), objetivos: objetivos(), piezas: series().flatMap((s) => s.piezas.filter((p) => p.estado !== "descartada" && p.variante === "A").map((p) => ({ id: p.id, nombre: `${p.gancho} · ${s.nombre}` }))) }; });
ruta("PUT", "/api/canales/:id", ({ params, cuerpo }) => cambiarDerivado(params.id!, cuerpo));
ruta("DELETE", "/api/canales/:id", ({ params }) => { libre(params.id!); const d = derivados().find((x) => x.id === params.id); if (d?.externo && d.estado !== "publicado") throw new Malo("Está programado o en duda. Resuélvelo antes de quitarlo."); return apartar("derivados", params.id!); });
ruta("GET", "/api/correo", async () => (vencerSemanales(), { secuencias: secuencias().map((q) => ({ ...q, servicio: pasosServicio(q), grupo: nombreGrupo(q) })), modelos: MODELOS, objetivos: objetivos(), foco: foco(), estado: await estadoCorreo(), semanales: derivados().filter((d) => d.canal === "Correo") }));
ruta("POST", "/api/secuencias", ({ cuerpo }) => nuevaSecuencia(cuerpo));
ruta("PUT", "/api/secuencias/:id", ({ params, cuerpo }) => cambiarSecuencia(params.id!, cuerpo));
ruta("POST", "/api/secuencias/:id/aprobar", ({ params }) => aprobarSecuencia(params.id!));
ruta("POST", "/api/secuencias/:id/activar", ({ params, cuerpo }) => activarSecuencia(params.id!, cuerpo.confirmo));
ruta("POST", "/api/secuencias/:id/parar", ({ params }) => pararSecuencia(params.id!));
ruta("DELETE", "/api/secuencias/:id", ({ params }) => { libre(params.id!); if (secuencias().find((q) => q.id === params.id)?.estado === "activa") throw new Malo("Está activa. Párala antes."); apartar("secuencias", params.id!); });
ruta("POST", "/api/canales/:id/programar", ({ params, cuerpo }) => programarSemanal(params.id!, cuerpo));
ruta("POST", "/api/canales/:id/resolver", ({ params, cuerpo }) => { if (typeof cuerpo.programado !== "boolean") throw new Malo("Di si está programado o no"); return resolverSemanal(params.id!, cuerpo.programado); });
ruta("POST", "/api/canales/:id/cancelar", ({ params }) => cancelarSemanal(params.id!));
ruta("POST", "/api/calle", ({ cuerpo: c }) => { if (c.texto) return lanzar("oyente", { texto: txt(c.texto, "la nota") }); const f = rutaPermitida(txt(c.archivo, "la grabación"), [R.datos, R.proyectos]); return encolar({ tipo: "transcripcion", nombre: "Nota de la calle", ejecutor: "calle", datos: { archivo: f } }); });

/* Sistema */
ruta("GET", "/api/espacio", () => espacio());
ruta("POST", "/api/espacio/limpiar", ({ cuerpo }) => { if (cuerpo.confirmo !== true) throw new Malo("Falta tu confirmación"); return limpiarTemporales(); });
ruta("GET", "/api/agentes", () => ({ agentes: agentes(), bandeja: bandeja().map((b) => ({ clave: b.clave, nombre: b.nombre, creado: b.creado })) }));
ruta("POST", "/api/agentes/:id", ({ params, cuerpo }) => {
  const d = cuerpo.datos ?? {}; if (params.id !== "guionista" || d.guion) return lanzar(params.id!, d, params.id === "multiplicador" && d.pieza ? pieza(String(d.pieza)).id : "");
  const p = nuevaEnTaller({ tema: opc(d.tema), idea: opc(d.idea, 120), encargo: opc(d.nota, 2000), segundos: Number(d.segundos) || 30 }); return p.guion ? { id: "", pieza: p.id } : escribirGuion(p.id, {}); // un guion siempre nace dentro de una pieza
});
ruta("GET", "/api/negocio", () => ({ nombre: N.nombre, persona: N.persona, lugar: N.lugar, configurado, flick: existsSync(join(R.flick, "app", "flick.py")) }));
ruta("GET", "/api/conexiones", ({ query }) => conexiones(query.get("forzar") === "1"));

cuandoAcabe(alTerminarTrabajo);
cuandoAcabe((t) => { if (t.datos.ejecutor === "transcribir" && t.estado !== "terminado") grabacionFallida(String(t.datos.grabacion), t.error || "Cancelada"); });
cuandoAcabe((t) => { if (t.datos.ejecutor === "clip-a-reel" && t.estado !== "terminado" && t.datos.pieza) { const p = pieza(String(t.datos.pieza)); if (p.estado === "en produccion" && p.trabajo === t.id) guardarPieza({ ...p, estado: "borrador", notas: [...p.notas, `No se ha podido cortar: ${t.error}`] }); } });
cuandoAcabe((t) => { if (t.datos.agente === "momentos" && t.estado !== "terminado") { const g = leer<Grabacion>("grabaciones", String(t.datos.grabacion)); if (g.estado === "analizando") guardarGrabacion({ ...g, estado: "transcrita", error: t.error }); } });
setInterval(() => olvidarViejos(), 3600_000).unref(); setTimeout(() => olvidarViejos(), 5000).unref();
if (!process.env.LIFEOS_SIN_SIEMBRA) sembrar();
arrancarCola(); if (!process.env.LIFEOS_SIN_SIEMBRA) adoptarSueltos();
const srv = crearServidor();
srv.on("error", (e: NodeJS.ErrnoException) => { console.error(e.code === "EADDRINUSE" ? `El Life OS ya está abierto en http://127.0.0.1:${PUERTO}` : e); process.exit(e.code === "EADDRINUSE" ? 0 : 1); });
srv.listen(PUERTO, "127.0.0.1", () => console.log(`Life OS en http://127.0.0.1:${PUERTO}`));
for (const s of ["SIGINT", "SIGTERM", "SIGBREAK"] as const) process.on(s, () => { pararTodo(); process.exit(0); });
