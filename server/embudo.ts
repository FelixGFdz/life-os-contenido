import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parse, stringify } from "yaml";
import { ETAPAS, type Colchon, type Embudo, type Etapa, type Foco, type Objetivo, type Oportunidad, type Semana } from "../compartido/tipos.ts";
import { N, R } from "./config.ts";
import { Malo, escribirAtomico, existe, guardar, leer, listar, nuevoId } from "./boveda.ts";
import { ahora, dia, diaSemana } from "./fechas.ts";
import { piezas, series } from "./series.ts";

/* ── Objetivos ── Punto de partida de ejemplo. Los tuyos se ponen en la app: Embudo → Objetivos y foco. */
const INICIALES: Objetivo[] = [
  { id: "servicio", nombre: "Servicio principal", oferta: "Escribe aquí qué vendes y qué consigue quien lo compra", precio: "Pendiente", publico: N.publico, problema: "Escribe aquí el problema que resuelves", peticion: "Pide una primera charla", palabra: "INFO", enlace: N.web, peso: 4, activo: true, nota: "Ejemplo. Cámbialo antes de producir nada." },
  { id: "lista", nombre: "Lista de correo", oferta: "Una idea útil a la semana y los recursos para copiar", precio: "Gratis", publico: N.publico, problema: "Se enteran tarde de lo que les afecta", peticion: "Comenta la palabra y te paso el recurso", palabra: "GUIA", enlace: "", peso: 2, activo: true, nota: "" },
];
export function objetivos(): Objetivo[] {
  if (!listar("objetivos").length) for (const o of INICIALES) guardarObjetivo(o);
  return listar<Objetivo>("objetivos").sort((a, b) => Number(b.activo) - Number(a.activo) || b.peso - a.peso);
}
export const guardarObjetivo = (o: Objetivo) => guardar("objetivos", o, `# ${o.nombre}\n\n${o.oferta}\n\n- **Precio:** ${o.precio}\n- **Para:** ${o.publico}\n- **Problema:** ${o.problema}\n- **Petición:** ${o.peticion}`);
export const objetivo = (id: string) => objetivos().find((o) => o.id === id);
export const textoObjetivo = (id: string) => { const o = objetivo(id); return o ? `OBJETIVO: ${o.nombre}. Oferta: ${o.oferta}. Precio: ${o.precio}. Para: ${o.publico}. Problema: ${o.problema}. Petición: ${o.peticion}${o.palabra ? ` (palabra: ${o.palabra})` : ""}. Enlace: ${o.enlace || "ninguno todavía"}.${o.nota ? ` Nota interna: ${o.nota}` : ""}` : "OBJETIVO: que le sirva a quien lo ve. Sin venta."; };

/* ── Oportunidades ── Van en la bóveda pero fuera de git: hablan de personas. */
export const oportunidades = () => listar<Oportunidad>("oportunidades").sort((a, b) => b.creada.localeCompare(a.creada));
const guardarOp = (o: Oportunidad) => guardar("oportunidades", o, `# ${o.nombre}\n\n**Etapa:** ${o.etapa} · **Objetivo:** ${o.objetivo}\n\n${o.notas}\n\n${o.historial.map((h) => `- ${h.fecha.slice(0, 10)}: ${h.etapa}`).join("\n")}`);
const dinero = (v: unknown) => { const n = Number(v ?? 0); if (!Number.isFinite(n) || n < 0 || n > 1e7) throw new Malo("El importe no es válido"); return Math.round(n * 100) / 100; };
export function guardarOportunidad(id: string | null, d: Partial<Oportunidad>): Oportunidad {
  const a = id ? leer<Oportunidad>("oportunidades", id) : null, nombre = (d.nombre ?? a?.nombre ?? "").trim().slice(0, 120); if (!nombre) throw new Malo("Ponle un nombre que reconozcas");
  const etapa = d.etapa ?? a?.etapa ?? "contacto"; if (!ETAPAS.includes(etapa)) throw new Malo("Esa etapa no existe");
  const obj = d.objetivo ?? a?.objetivo ?? ""; if (obj && !objetivo(obj)) throw new Malo("Ese objetivo no existe");
  const pz = d.pieza ?? a?.pieza ?? ""; if (pz && pz !== a?.pieza && !existe("piezas", pz)) throw new Malo("Esa pieza no existe");
  const fs = d.fechaSiguiente ?? a?.fechaSiguiente ?? ""; if (fs && !/^\d{4}-\d{2}-\d{2}$/.test(fs)) throw new Malo("Fecha no válida");
  const o: Oportunidad = { id: a?.id ?? nuevoId(nombre), nombre, etapa, objetivo: obj, pieza: pz, canal: (d.canal ?? a?.canal ?? "").slice(0, 40), importe: dinero(d.importe ?? a?.importe), cuota: dinero(d.cuota ?? a?.cuota), creada: a?.creada ?? ahora(), historial: a?.historial ?? [], siguiente: (d.siguiente ?? a?.siguiente ?? "").slice(0, 300), fechaSiguiente: fs, notas: (d.notas ?? a?.notas ?? "").slice(0, 4000) };
  const ult = o.historial.at(-1)?.etapa, k = ETAPAS.indexOf(etapa);
  // Volver atrás sin haberla perdido es corregir un error: lo de más adelante no llegó a pasar.
  if (ult && ult !== etapa && ult !== "perdido" && etapa !== "perdido" && k < ETAPAS.indexOf(ult)) o.historial = o.historial.filter((h) => h.etapa !== "perdido" && ETAPAS.indexOf(h.etapa) <= k);
  if (o.historial.at(-1)?.etapa !== etapa) o.historial = [...o.historial, { etapa, fecha: ahora() }]; return guardarOp(o);
}
const ORDEN = ETAPAS.filter((e) => e !== "perdido");
/** La etapa más lejana a la que llegó, aunque después se perdiera. */
export const llegoA = (o: Oportunidad) => Math.max(0, ...o.historial.map((h) => ORDEN.indexOf(h.etapa as never)));
export function embudo(ops = oportunidades()): Embudo {
  const ps = new Map(piezas().map((p) => [p.id, p])), ss = new Map(series().map((s) => [s.id, s.nombre])), n = ops.length, cuenta = (i: number) => ops.filter((o) => llegoA(o) >= i).length;
  const grupo = <K extends string>(de: (o: Oportunidad) => K) => { const m = new Map<K, Oportunidad[]>(); for (const o of ops) m.set(de(o), [...(m.get(de(o)) ?? []), o]); return m; };
  /* Lo vendido, vendido queda aunque luego se vaya; la cuota solo cuenta mientras sigue. */
  const gana = (xs: Oportunidad[]) => xs.filter((o) => llegoA(o) >= ORDEN.indexOf("cliente")), suma = (xs: Oportunidad[], k: "importe" | "cuota") => gana(xs).filter((o) => k === "importe" || o.etapa === "cliente").reduce((a, o) => a + o[k], 0), hoy = dia();
  return {
    etapas: [...ORDEN.map((etapa, i) => ({ etapa: etapa as Etapa, ahora: ops.filter((o) => o.etapa === etapa).length, llegaron: cuenta(i), paso: i && cuenta(i - 1) >= 10 ? cuenta(i) / cuenta(i - 1) : null })), { etapa: "perdido", ahora: ops.filter((o) => o.etapa === "perdido").length, llegaron: 0, paso: null }],
    piezas: [...grupo((o) => o.pieza)].filter(([p]) => p).map(([p, xs]) => ({ pieza: p, nombre: ps.has(p) ? `${ps.get(p)!.gancho} (${ss.get(ps.get(p)!.serie) ?? ""})` : "Pieza retirada", contactos: xs.length, diagnosticos: xs.filter((o) => llegoA(o) >= 2).length, clientes: gana(xs).length, importe: suma(xs, "importe") })).sort((a, b) => b.clientes - a.clientes || b.diagnosticos - a.diagnosticos || b.contactos - a.contactos),
    objetivos: objetivos().map((o) => { const xs = ops.filter((x) => x.objetivo === o.id); return { id: o.id, nombre: o.nombre, contactos: xs.length, clientes: gana(xs).length, importe: suma(xs, "importe"), cuota: suma(xs, "cuota"), piezas: [...ps.values()].filter((p) => p.objetivo === o.id && p.estado === "publicada").length }; }),
    canales: [...grupo((o) => o.canal || "Sin apuntar")].map(([canal, xs]) => ({ canal, contactos: xs.length, clientes: gana(xs).length })).sort((a, b) => b.contactos - a.contactos),
    importe: suma(ops, "importe"), cuota: suma(ops, "cuota"), abiertas: ops.filter((o) => !["cliente", "perdido"].includes(o.etapa)).length, sinOrigen: ops.filter((o) => !o.pieza).length,
    vencidas: ops.filter((o) => o.fechaSiguiente && o.fechaSiguiente <= hoy && !["cliente", "perdido"].includes(o.etapa)).sort((a, b) => a.fechaSiguiente.localeCompare(b.fechaSiguiente)),
    nota: n < 10 ? `Con ${n} oportunidades todavía no se calculan porcentajes: hacen falta 10 en la etapa anterior.` : "El porcentaje es cuántas pasan de una etapa a la siguiente. La pieza es la que tú apuntas, no una prueba de que fuera la causa.",
  };
}

/* ── Semanas ── */
export function lunes(d = new Date()) { const x = dia(d), t = new Date(`${x}T12:00:00Z`); t.setUTCDate(t.getUTCDate() - diaSemana(d)); return t.toISOString().slice(0, 10); }
export const semanas = () => listar<Semana>("semanas").sort((a, b) => b.id.localeCompare(a.id));
export function guardarSemana(id: string, d: Partial<Semana>): Semana {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(id) || new Date(`${id}T12:00:00Z`).getUTCDay() !== 1) throw new Malo("La semana se identifica por su lunes");
  const n = (v: unknown) => { if (v === null || v === undefined || v === "") return null; const x = Number(v); if (!Number.isInteger(x) || x < 0) throw new Malo("Pon números enteros"); return x; };
  return guardar("semanas", { id, seguidores: n(d.seguidores), altas: n(d.altas), bajas: n(d.bajas), visitas: n(d.visitas) });
}

/* ── Colchón ── */
const AJUSTES = () => join(R.boveda, "ajustes.yaml");
interface Ajustes { cadencia: number; meta: number; foco: Foco | null }
export function ajustes(): Ajustes { const d = existsSync(AJUSTES()) ? (parse(readFileSync(AJUSTES(), "utf8")) as Partial<Ajustes> | null) : null; return { cadencia: d?.cadencia ?? 4, meta: d?.meta ?? 14, foco: d?.foco ?? null }; }
export function foco(hoy = dia()): Foco | null { const f = ajustes().foco; return f && (!f.hasta || f.hasta >= hoy) && existe("objetivos", f.objetivo) ? f : null; }
export function guardarFoco(d: { objetivo?: unknown; hasta?: unknown; nota?: unknown }) {
  const o = String(d.objetivo ?? ""), hasta = String(d.hasta ?? ""); if (o && !objetivo(o)) throw new Malo("Ese objetivo no existe"); if (hasta && (!/^\d{4}-\d{2}-\d{2}$/.test(hasta) || hasta < dia())) throw new Malo("La fecha tiene que ser de hoy en adelante");
  escribirAtomico(AJUSTES(), stringify({ ...ajustes(), foco: o ? { objetivo: o, hasta, nota: String(d.nota ?? "").slice(0, 500) } : null })); return foco();
}
export const textoFoco = () => { const f = foco(); return f ? `FOCO DE AHORA (manda sobre los pesos): ${objetivo(f.objetivo)!.nombre}${f.hasta ? `, hasta el ${f.hasta}` : ""}.${f.nota ? ` ${f.nota}` : ""} Al menos la mitad de las piezas que venden o captan llevan ahí; el alcance no baja de la mitad del total.` : "Sin foco especial: reparte según los pesos."; };
export function guardarAjustes(d: { cadencia?: unknown; meta?: unknown }) { const c = Number(d.cadencia ?? ajustes().cadencia), m = Number(d.meta ?? ajustes().meta); if (!(Number.isInteger(c) && c >= 1 && c <= 30 && Number.isInteger(m) && m >= 1 && m <= 90)) throw new Malo("Piezas por semana, de 1 a 30; días, de 1 a 90"); escribirAtomico(AJUSTES(), stringify({ ...ajustes(), cadencia: c, meta: m })); return ajustes(); }
export function colchon(): Colchon {
  const { cadencia, meta } = ajustes(), hoy = dia(), listas = piezas().filter((p) => ["aprobada", "confirmada"].includes(p.estado) && p.destino === "feed" && (!p.fecha || p.fecha >= hoy)).length, dias = Math.floor((listas / cadencia) * 7);
  return { dias, listas, cadencia, meta, mensaje: !listas ? "No hay ninguna pieza lista para publicar." : dias < meta / 2 ? `Solo tienes contenido para ${dias} días.` : dias < meta ? `Tienes contenido para ${dias} días; la meta son ${meta}.` : `Tienes contenido para ${dias} días.` };
}
