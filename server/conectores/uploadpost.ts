// Upload-Post (docs.upload-post.com, leída el 2026-12-22): TikTok, YouTube, LinkedIn y demás.
import { createHash } from "node:crypto";
import { openAsBlob } from "node:fs";
import { basename } from "node:path";
import type { Pieza } from "../../compartido/tipos.ts";
import { instanteMadrid } from "../fechas.ts";
import { FalloRed, SinConectar, pedir } from "./red.ts";
const BASE = () => process.env.LIFEOS_UPLOADPOST_URL ?? "https://api.upload-post.com";
export const conectado = () => Boolean(process.env.UPLOADPOST_API_KEY && process.env.UPLOADPOST_PERFIL);
const cab = () => { const k = process.env.UPLOADPOST_API_KEY; if (!k) throw new SinConectar("Upload-Post no está conectado"); return { authorization: `Apikey ${k}` }; };
export const perfiles = async () => (await pedir<{ limit?: number; profiles?: { username: string; social_accounts?: Record<string, unknown> }[] }>(`${BASE()}/api/uploadposts/users`, { headers: cab() }));
export async function programar(p: Pieza, archivos: string[]): Promise<string> {
  const user = process.env.UPLOADPOST_PERFIL; if (!user) throw new SinConectar("Falta decir qué perfil de Upload-Post es el tuyo");
  const video = /\.(mp4|mov|webm)$/i.test(archivos[0] ?? ""), f = new FormData();
  f.set("user", user); f.append("platform[]", p.red.toLowerCase()); const corto = p.gancho.slice(0, 90); f.set("title", p.red === "TikTok" && video ? p.texto : corto); f.set("description", p.texto); if (p.red === "TikTok" && !video) f.set("tiktok_description", p.texto);
  if (p.formato === "ia" || p.etiquetas.includes("voz-ia")) f.set("is_ai_generated", "true");
  f.set("scheduled_date", new Date(instanteMadrid(p.fecha, p.hora)).toISOString()); // con Z basta: añadir la zona podría moverla de hora
  f.set("external_id", p.id);
  for (const a of archivos) f.append(video ? "video" : "photos[]", await openAsBlob(a), basename(a));
  const clave = createHash("sha256").update(JSON.stringify([p.id, p.texto, p.fecha, p.hora, archivos])).digest("hex").slice(0, 40);
  const r = await pedir<{ job_id?: string; request_id?: string }>(`${BASE()}/api/${video ? "upload" : "upload_photos"}`, { method: "POST", headers: { ...cab(), "idempotency-key": clave }, body: f, tope: 15 * 60_000 });
  const id = r.job_id ?? r.request_id; if (!id) throw new FalloRed("Upload-Post no ha devuelto el identificador. Míralo allí antes de repetir."); return id;
}
