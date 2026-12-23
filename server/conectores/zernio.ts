// Zernio, API v2 (docs.zernio.com, leída el 2026-12-22). Las métricas siguen documentadas en la v1.
import { createHash } from "node:crypto";
import { createReadStream, statSync } from "node:fs";
import { basename, extname } from "node:path";
import { Readable } from "node:stream";
import type { Metricas, Pieza } from "../../compartido/tipos.ts";
import { ahora, instanteMadrid } from "../fechas.ts";
import { FalloRed, SinConectar, pedir } from "./red.ts";

const V2 = () => process.env.LIFEOS_ZERNIO_URL ?? "https://api.zernio.com/v2";
const V1 = () => process.env.LIFEOS_ZERNIO_V1_URL ?? "https://zernio.com/api/v1";
export const conectado = () => Boolean(process.env.ZERNIO_API_KEY);
const cab = (extra: Record<string, string> = {}) => { const k = process.env.ZERNIO_API_KEY; if (!k) throw new SinConectar("Zernio no está conectado"); return { authorization: `Bearer ${k}`, ...extra }; };
const json = { "content-type": "application/json" };
export interface CuentaZ { id: string; platform: string; username?: string; displayName?: string; isActive?: boolean; needsReconnection?: boolean }
export const cuentas = async () => (await pedir<{ data: CuentaZ[] }>(`${V2()}/accounts?limit=100`, { headers: cab() })).data;

const MIME: Record<string, string> = { ".mp4": "video/mp4", ".mov": "video/quicktime", ".webm": "video/webm", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp" };
const huella = (...p: unknown[]) => createHash("sha256").update(JSON.stringify(p)).digest("hex").slice(0, 40);
async function subir(f: string) {
  const tipo = MIME[extname(f).toLowerCase()]; if (!tipo) throw new FalloRed(`Zernio no admite ${extname(f)}`);
  const st = statSync(f);
  const s = await pedir<{ id: string; uploadUrl: string; url: string }>(`${V2()}/media/uploads`, { method: "POST", headers: cab({ ...json, "idempotency-key": huella("subida", f, st.size, st.mtimeMs) }), body: JSON.stringify({ filename: basename(f), contentType: tipo, size: st.size }) });
  const r = await fetch(s.uploadUrl, { method: "PUT", headers: { "content-type": tipo, "content-length": String(st.size) }, body: Readable.toWeb(createReadStream(f)) as unknown as BodyInit, duplex: "half", signal: AbortSignal.timeout(15 * 60_000) } as RequestInit);
  if (!r.ok) throw new FalloRed(`La subida ha fallado (${r.status})`, r.status, true);
  const c = await pedir<{ url?: string }>(`${V2()}/media/uploads/${encodeURIComponent(s.id)}/complete`, { method: "POST", headers: cab({ ...json, "idempotency-key": huella("fin", s.id) }), body: "{}" });
  return { url: c?.url ?? s.url, tipo: tipo.startsWith("video") ? "video" : "image" };
}
export function cuerpoPublicacion(p: Pieza, cuenta: string, medios: { url: string; tipo: string }[], portada?: string) {
  const ig = p.red === "Instagram", reel = medios[0]?.tipo === "video", opc: Record<string, unknown> = {};
  if (ig && (p.formato === "ia" || p.etiquetas.includes("voz-ia"))) opc.isAiGenerated = true;
  if (ig && reel) {
    if (p.destino === "prueba") Object.assign(opc, { trialParams: { graduationStrategy: "MANUAL" }, shareToFeed: false });
    if (portada) opc.thumbnailUrl = portada;
  }
  const col = p.etiquetas.filter((e) => e.startsWith("@")).map((e) => e.slice(1)).slice(0, 3); if (ig && col.length && p.destino !== "prueba") opc.collaborators = col;
  return { content: p.texto, platforms: [{ platform: p.red.toLowerCase(), accountId: cuenta, ...(Object.keys(opc).length ? { platformOptions: opc } : {}) }], mediaItems: medios.map((m) => ({ type: m.tipo, url: m.url })), scheduledFor: instanteMadrid(p.fecha, p.hora), timezone: "Europe/Madrid", externalId: p.id };
}
/** Programa una pieza ya confirmada. La clave de repetición evita publicar dos veces la misma. */
export async function programar(p: Pieza, archivos: string[]): Promise<string> {
  const c = (await cuentas()).filter((x) => x.platform.toLowerCase() === p.red.toLowerCase() && x.isActive !== false && !x.needsReconnection);
  if (!c.length) throw new SinConectar(`No hay ninguna cuenta de ${p.red} conectada en Zernio`);
  if (c.length > 1) throw new SinConectar(`Hay varias cuentas de ${p.red} en Zernio. Deja conectada solo la de este negocio.`);
  const medios = []; for (const f of archivos) medios.push(await subir(f));
  const portada = p.portada && p.portada !== p.archivo && medios[0]?.tipo === "video" ? (await subir(p.portada)).url : undefined;
  const cuerpo = cuerpoPublicacion(p, c[0]!.id, medios, portada);
  const r = await pedir<{ id?: string; _id?: string; data?: { id?: string }; post?: { id?: string; _id?: string } }>(`${V2()}/posts`, { method: "POST", headers: cab({ ...json, "idempotency-key": huella("post", p.id, p.texto, p.fecha, p.hora, p.destino, archivos) }), body: JSON.stringify(cuerpo) });
  const id = r.id ?? r._id ?? r.data?.id ?? r.post?.id ?? r.post?._id; if (!id) throw new FalloRed("Zernio no ha devuelto el identificador. Mira en Zernio si se ha programado antes de repetir.");
  return id;
}
interface PostV1 { _id?: string; latePostId?: string; publishedAt?: string; status?: string; platformPostUrl?: string; analytics?: { reach?: number; views?: number; likes?: number; comments?: number; shares?: number; saves?: number; follows?: number; lastUpdated?: string } }
export async function metricas(): Promise<Map<string, { m: Metricas; publicada: string; enlace: string }>> {
  const out = new Map<string, { m: Metricas; publicada: string; enlace: string }>();
  for (let pag = 1; pag <= 10; pag++) {
    const r = await pedir<{ posts?: PostV1[]; pagination?: { page: number; limit: number; total: number } }>(`${V1()}/analytics?limit=50&page=${pag}&source=all`, { headers: cab() });
    for (const p of r.posts ?? []) {
      const a = p.analytics ?? {}; const id = p.latePostId ?? p._id; if (!id) continue;
      const m: Metricas = { leido: a.lastUpdated ?? ahora(), alcance: a.reach, reproducciones: a.views, megusta: a.likes, comentarios: a.comments, compartidos: a.shares, guardados: a.saves, seguidores: a.follows || undefined }; // la red pone 0 cuando no lo sabe
      for (const k of Object.keys(m) as (keyof Metricas)[]) if (m[k] === undefined) delete m[k];
      out.set(id, { m, publicada: p.publishedAt ?? "", enlace: p.platformPostUrl ?? "" });
    }
    if (!r.pagination || pag * r.pagination.limit >= r.pagination.total) break;
  }
  return out;
}
