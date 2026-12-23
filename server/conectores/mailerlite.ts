// MailerLite, API nueva (developers.mailerlite.com, leída el 2026-12-22). Guarda el consentimiento, las bajas y envía.
import { N } from "../config.ts";
import { createHash } from "node:crypto";
import { FalloRed, SinConectar, pedir } from "./red.ts";
const BASE = () => process.env.LIFEOS_MAILERLITE_URL ?? "https://connect.mailerlite.com/api";
export const conectado = () => Boolean(process.env.MAILERLITE_API_KEY && process.env.MAILERLITE_REMITENTE);
const cab = (clave?: string) => { const k = process.env.MAILERLITE_API_KEY; if (!k) throw new SinConectar("MailerLite no está conectado"); if (!process.env.MAILERLITE_REMITENTE) throw new SinConectar("Falta el correo remitente verificado en MailerLite"); return { authorization: `Bearer ${k}`, accept: "application/json", "content-type": "application/json", ...(clave ? { "idempotency-key": createHash("sha256").update(clave).digest("hex") } : {}) }; };
const llama = <T,>(metodo: string, camino: string, cuerpo?: unknown, clave?: string) => pedir<T>(`${BASE()}/${camino}`, { method: metodo, headers: cab(clave), ...(cuerpo !== undefined ? { body: JSON.stringify(cuerpo) } : {}) });
const quien = () => ({ from: process.env.MAILERLITE_REMITENTE!, from_name: `${N.persona}, de ${N.nombre}` });
interface D<T> { data: T }
export async function grupo(nombre: string): Promise<string> {
  const g = (await llama<D<{ id: string; name: string }[]>>("GET", `groups?limit=1000&filter[name]=${encodeURIComponent(nombre)}`)).data.find((x) => x.name === nombre);
  return g?.id ?? (await llama<D<{ id: string }>>("POST", "groups", { name: nombre }, `grupo ${nombre}`)).data.id;
}
export const grupos = async () => (await llama<D<{ id: string; name: string; active_count?: number }[]>>("GET", "groups?limit=1000")).data;
export const activos = async () => (await llama<{ total: number }>("GET", "subscribers?limit=0&filter[status]=active")).total;
let madrid: string | undefined;
async function zona() { return (madrid ??= (await llama<D<{ id: string; name: string }[]>>("GET", "timezones")).data.find((z) => z.name === "Europe/Madrid")?.id); }

const h = (x: string) => x.replace(/[&<>"]/g, (y) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[y]!);
/** Texto sencillo a correo sencillo. [ENLACE] y [BAJA] pasan a lo que entiende MailerLite. [NOMBRE] se quita: la página solo pide el correo. */
export function aHtml(texto: string, enlace = ""): string {
  if (texto.includes("[PENDIENTE")) throw new FalloRed("El correo tiene un [PENDIENTE] sin resolver", 400); if (texto.includes("[ENLACE]") && !/^https:\/\//.test(enlace)) throw new FalloRed("El correo lleva [ENLACE] y el objetivo no tiene ninguno", 400);
  const baja = '<a href="{$unsubscribe}" style="color:#666">Darme de baja</a>', cuerpo = texto.replaceAll("[BAJA]", "").replace(/,?[ \t]*\[NOMBRE\]/g, "").trim().split(/\n{2,}/).map((p) => `<p style="margin:0 0 16px">${h(p).replaceAll("\n", "<br>").replaceAll("[ENLACE]", `<a href="${h(enlace)}">${h(enlace)}</a>`)}</p>`).join("");
  return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head><body style="margin:0;background:#fff"><div style="max-width:560px;margin:0 auto;padding:28px 20px;font:17px/1.55 -apple-system,Segoe UI,Roboto,sans-serif;color:#1c1c1a">${cuerpo}<p style="margin:32px 0 0;font-size:13px;color:#666">${[N.responsable || N.nombre, N.lugar].filter(Boolean).join(" · ")} · ${baja}</p></div></body></html>`;
}
export interface Paso { espera: number; asunto: string; nombre: string; html: string }
/** Monta la secuencia apagada. Si algo falla, quita lo que haya creado para no dejar medias tintas. */
export async function montar(nombre: string, grupoId: string, pasos: Paso[]): Promise<string> {
  const a = (await llama<D<{ id: string }>>("POST", "automations", { name: nombre })).data.id;
  try {
    await llama("POST", `automations/${a}/triggers`, { type: "subscriber_joins_group", data: { group_ids: [grupoId] } }); let padre: string | undefined;
    const paso = async (c: object) => { const r = (await llama<D<{ id: string; email_id?: string; email?: { id: string }; data?: { email_id?: string } }>>("POST", `automations/${a}/steps`, { ...c, ...(padre ? { parent_id: padre } : {}) })).data; padre = r.id; return r.email_id ?? r.data?.email_id ?? r.email?.id; };
    for (const p of pasos) {
      if (p.espera > 0) await paso({ type: "delay", data: { unit: "days", value: p.espera } });
      const e = await paso({ type: "email", data: { name: p.nombre, subject: p.asunto, ...quien(), reply_to: quien().from, track_opens: true } }); if (!e) throw new FalloRed("MailerLite no ha devuelto el correo del paso");
      await llama("PUT", `automations/${a}/emails/${e}/content`, { html: p.html });
    }
    return a;
  } catch (e) { await llama("DELETE", `automations/${a}`).catch(() => {}); throw e; }
}
export const encender = (a: string) => llama("POST", `automations/${a}/enable`);
export const apagar = (a: string) => llama("POST", `automations/${a}/disable`);
export interface Medida { enviados: number; aperturas: number; clics: number; bajas: number; dentro: number; acabaron: number }
export async function medir(a: string): Promise<Medida> { const s = (await llama<D<{ stats?: Record<string, number> }>>("GET", `automations/${a}`)).data.stats ?? {}; return { enviados: s.sent ?? 0, aperturas: s.unique_opens_count ?? 0, clics: s.unique_clicks_count ?? 0, bajas: s.unsubscribes_count ?? 0, dentro: s.subscribers_in_queue_count ?? 0, acabaron: s.completed_subscribers_count ?? 0 }; }
export async function programarCorreo(d: { id: string; nombre: string; asunto: string; html: string; grupo: string; fecha: string; hora: string }): Promise<string> {
  const c = (await llama<D<{ id: string }>>("POST", "campaigns", { name: d.nombre, type: "regular", emails: [{ subject: d.asunto, ...quien(), content: d.html }], groups: [d.grupo] }, `${d.id} ${d.asunto} ${d.html}`)).data.id, [hours, minutes] = d.hora.split(":"), z = await zona();
  try { await llama("POST", `campaigns/${c}/schedule`, { delivery: "scheduled", schedule: { date: d.fecha, hours, minutes, ...(z ? { timezone_id: Number(z) } : {}) } }); return c; }
  catch (e) { if (e instanceof FalloRed && e.estado >= 400 && e.estado < 500) await llama("DELETE", `campaigns/${c}`).catch(() => {}); throw e; }
}
export const cancelarCorreo = (id: string) => llama("POST", `campaigns/${id}/cancel`);
