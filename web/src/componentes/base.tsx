import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type Dispatch, type FormEvent, type ReactNode, type SetStateAction } from "react";
import { Link, NavLink, useSearchParams } from "react-router-dom";
import { pide } from "../../../compartido/formatos.ts";
import { Check, FolderOpen, LoaderCircle, Upload, X } from "lucide-react";
import type { CampoFormulario, EstadoPieza, EstadoTrabajo } from "../../../compartido/tipos.ts";
import { esAudio, esImagen, esVideo, nombreDe, pedir, useDatos, verArchivo } from "../api.ts";

/* Avisos breves */
/** Un aviso puede llevar a donde ha quedado lo que acabas de hacer. */
export interface Ir { a: string; texto: string }
const Brindis = createContext<(t: string, mal?: boolean, ir?: Ir) => void>(() => {});
export const useAviso = () => useContext(Brindis);
export function Avisos({ children }: { children: ReactNode }) {
  const [xs, poner] = useState<{ id: number; t: string; mal: boolean; ir?: Ir }[]>([]), n = useRef(0), caja = useRef<HTMLDivElement>(null);
  const avisar = useCallback((t: string, mal = false, ir?: Ir) => { const id = ++n.current; poner((a) => [...(mal ? a : a.filter((x) => !x.mal)).slice(-1), { id, t, mal, ...(ir ? { ir } : {}) }]); setTimeout(() => poner((a) => a.filter((x) => x.id !== id)), mal || ir ? 9000 : 4500); }, []);
  useEffect(() => { const c = caja.current; if (!c) return; if (xs.length) { try { c.hidePopover(); } catch { /* estaba cerrada */ } c.showPopover(); } else try { c.hidePopover(); } catch { /* ídem */ } }, [xs]);
  return <Brindis.Provider value={avisar}>{children}<div ref={caja} className="brindis" popover="manual" role="status" aria-live="polite">{xs.map((x) => <div key={x.id} className={x.mal ? "mal" : ""}>{x.t}{x.ir && <> <Link to={x.ir.a} onClick={() => poner((a) => a.filter((y) => y.id !== x.id))}>{x.ir.texto}</Link></>}</div>)}</div></Brindis.Provider>;
}
/** Ejecuta algo, bloquea el botón mientras y cuenta el fallo. */
export function useAccion() {
  const avisar = useAviso(), [ocupado, poner] = useState(false), dentro = useRef(false);
  const hacer = useCallback(async <T,>(f: () => Promise<T>, bien?: string, ir?: Ir | ((r: T) => Ir | undefined)): Promise<T | undefined> => {
    if (dentro.current) return; dentro.current = true; poner(true);
    try { const r = await f(); if (bien) avisar(bien, false, typeof ir === "function" ? ir(r) : ir); return r; } catch (e) { avisar((e as Error).message, true); } finally { dentro.current = false; poner(false); }
  }, [avisar]);
  return { hacer, ocupado };
}

export function Pagina({ rotulo, titulo, frase, accion, origen = "Life OS", derecha = "", children }: { rotulo: string; titulo: string; frase: string; accion?: ReactNode; origen?: string; derecha?: string; children: ReactNode }) {
  useEffect(() => { document.title = `${titulo} · Life OS`; }, [titulo]);
  return <><div className="origen"><span>{origen}</span><span>{derecha}</span></div><header className="cabecera"><div><div className="rotulo">{rotulo}</div><h1>{titulo}</h1><p>{frase}</p></div>{accion && <div className="acciones">{accion}</div>}</header>{children}</>;
}
export const Pestanas = ({ xs, nombre }: { xs: [string, string][]; nombre: string }) => <nav className="pestanas" aria-label={nombre}>{xs.map(([a, n]) => <NavLink key={a} to={a} end className={({ isActive }) => (isActive ? "activo" : "")}>{n}</NavLink>)}</nav>;
export function Carta({ rotulo, titulo, lado, children, clase = "" }: { rotulo?: string; titulo?: string; lado?: ReactNode; children: ReactNode; clase?: string }) {
  return <section className={`carta ${clase}`}>{(titulo || lado) && <header><div>{rotulo && <div className="rotulo">{rotulo}</div>}{titulo && <h2>{titulo}</h2>}</div>{lado}</header>}{children}</section>;
}
export const Vacio = ({ titulo, children, accion }: { titulo: string; children?: ReactNode; accion?: ReactNode }) => <div className="vacio"><h3>{titulo}</h3><p className="menor">{children}</p>{accion && <div className="acciones">{accion}</div>}</div>;
export const Cargando = ({ error, repetir }: { error?: string; repetir?: () => void }) => error ? <div className="nota error" role="alert">{error} {repetir && <button className="boton peque" onClick={repetir}>Reintentar</button>}</div> : <div className="vacio" role="status"><LoaderCircle className="gira" style={{ margin: "0 auto 10px" }} aria-hidden /> Leyendo…</div>;
const TONO: Record<EstadoPieza | EstadoTrabajo, string> = { borrador: "", "en produccion": "azul", "por aprobar": "ambar", aprobada: "turquesa", confirmada: "verde", publicada: "verde", descartada: "", "en cola": "", "en marcha": "azul", "en espera": "ambar", terminado: "verde", fallido: "rojo", cancelado: "" };
export const BONITO: Partial<Record<string, string>> = { "en produccion": "En producción", mínimo: "Mínimo" };
export const Estado = ({ de }: { de: EstadoPieza | EstadoTrabajo }) => <span className={`chapa ${TONO[de]}`}>{de === "publicada" && <Check size={13} aria-hidden />}{BONITO[de] ?? de[0]!.toUpperCase() + de.slice(1)}</span>;

export function Ventana({ titulo, cerrar, ancho = 680, children }: { titulo: string; cerrar: () => void; ancho?: number; children: ReactNode }) {
  const d = useRef<HTMLDialogElement>(null), id = useId();
  useEffect(() => { const x = d.current!, antes = document.activeElement as HTMLElement | null; if (!x.open) x.showModal(); x.querySelector<HTMLElement>(".cuerpo textarea:not([disabled]), .cuerpo input:not([type=hidden]):not([type=radio]):not([type=checkbox]):not([type=file]):not([disabled]), .cuerpo select:not([disabled]), .cuerpo button:not([disabled]), .cuerpo a")?.focus({ preventScroll: true }); return () => { if (x.open) x.close(); if (antes?.isConnected && antes !== document.body) antes.focus({ preventScroll: true }); }; }, []);
  return <dialog ref={d} aria-labelledby={id} style={{ "--ancho": `${ancho}px` } as React.CSSProperties} onCancel={(e) => { if (e.target !== d.current) return; e.preventDefault(); cerrar(); }} onMouseDown={(e) => { if (e.target === d.current) cerrar(); }}>
    <header><h2 id={id}>{titulo}</h2><button className="redondo" onClick={cerrar} aria-label="Cerrar"><X size={19} /></button></header><div className="cuerpo">{children}</div></dialog>;
}

export function Medio({ ruta, titulo = "", controles = true }: { ruta: string; titulo?: string; controles?: boolean }) {
  const [mal, fallo] = useState(false); useEffect(() => fallo(false), [ruta]);
  if (mal) return <p className="menor" style={{ padding: 20 }}>No se puede abrir {nombreDe(ruta)}. Puede que se haya movido, borrado o esté dañado.</p>;
  if (esVideo(ruta)) return <video src={`${verArchivo(ruta)}${controles ? "" : "#t=1.2"}`} controls={controles} preload="metadata" playsInline onError={() => fallo(true)} muted={!controles} aria-label={titulo || nombreDe(ruta)} />;
  if (esImagen(ruta)) return <img src={verArchivo(ruta)} alt={titulo || nombreDe(ruta)} loading="lazy" onError={() => fallo(true)} />;
  if (esAudio(ruta)) return <audio src={verArchivo(ruta)} controls preload="none" style={{ width: "100%" }} aria-label={titulo || nombreDe(ruta)} />;
  return <a href={verArchivo(ruta)} target="_blank" rel="noreferrer">{nombreDe(ruta)}</a>;
}

interface Carpeta { carpeta: string; padre: string; carpetas: { nombre: string; ruta: string }[]; archivos: { nombre: string; ruta: string; peso: number }[] }
/** Elegir un archivo de tu carpeta de contenido o traerlo del ordenador. */
export function ElegirArchivo({ id, valor, cambiar, carpetas = false, ambos = false, obligatorio, admite }: { ambos?: boolean; id?: string; valor: string; cambiar: (v: string) => void; carpetas?: boolean; obligatorio?: boolean; admite?: string }) {
  const [abierto, abrir] = useState(false), [donde, ir] = useState(""), { datos, error } = useDatos<Carpeta>(abierto ? `explorar${donde ? `?carpeta=${encodeURIComponent(donde)}` : ""}` : null);
  const [sube, poner] = useState<number | null>(null), avisar = useAviso(), entrada = useRef<HTMLInputElement>(null), x = useRef<XMLHttpRequest | null>(null);
  useEffect(() => () => x.current?.abort(), []);
  const subir = (f: File) => { const r = new XMLHttpRequest(); x.current = r; r.open("POST", `/api/subir?nombre=${encodeURIComponent(f.name)}`); r.setRequestHeader("x-life-os", "1"); r.upload.onprogress = (e) => poner(e.total ? Math.round((e.loaded / e.total) * 100) : 0); r.onload = () => { poner(null); try { const j = JSON.parse(r.responseText) as { archivo?: string; error?: string }; if (j.archivo) cambiar(j.archivo); else avisar(j.error ?? "No se ha podido subir", true); } catch { avisar("No se ha podido subir", true); } }; r.onerror = () => { poner(null); avisar("Se ha cortado la subida", true); }; poner(0); r.send(f); };
  return <><div className="archivo"><input id={id} value={valor} onChange={(e) => cambiar(e.target.value)} required={obligatorio} placeholder={carpetas ? "Carpeta" : "Archivo"} /><button type="button" className="boton" onClick={() => abrir(true)} aria-label="Buscar en la carpeta de contenido"><FolderOpen size={18} /></button>{!carpetas && <><button type="button" className="boton" disabled={sube !== null} onClick={() => entrada.current?.click()} aria-label="Traer de este ordenador">{sube !== null ? `${sube} %` : <Upload size={18} />}</button><input ref={entrada} type="file" hidden accept={admite ?? "video/*,audio/*,image/*"} onChange={(e) => { const f = e.target.files?.[0]; if (f) subir(f); e.target.value = ""; }} /></>}</div>
    {abierto && <Ventana titulo={carpetas ? "Elegir carpeta" : "Elegir archivo"} cerrar={() => abrir(false)}>{!datos ? <Cargando error={error} /> : <><p className="mini" style={{ marginBottom: 12 }}>{datos.carpeta}</p>{(carpetas || ambos) && datos.padre && <button type="button" className="boton principal" style={{ marginBottom: 12 }} onClick={() => { cambiar(datos.carpeta); abrir(false); }}>Usar esta carpeta</button>}<ul className="lista">{datos.padre && <li><button className="boton limpio" onClick={() => ir(datos.padre)}>← Subir</button></li>}{datos.carpetas.map((c) => <li key={c.ruta}><button className="boton limpio" onClick={() => ir(c.ruta)}><FolderOpen size={17} aria-hidden /> {c.nombre}</button></li>)}{!carpetas && datos.archivos.map((a) => <li key={a.ruta} className="fila"><span>{a.nombre}</span><button className="boton peque" onClick={() => { cambiar(a.ruta); abrir(false); }}>Elegir</button></li>)}</ul></>}</Ventana>}</>;
}
/** La pestaña abierta va en la dirección: se puede enlazar, recargar y volver atrás sin perderla. */
export function useVista<T extends string>(xs: readonly T[], clave = "v"): [T, (x: T) => void] {
  const [q, poner] = useSearchParams(), v = xs.find((x) => x === q.get(clave)) ?? xs[0]!; return [v, (x) => poner((a) => { const n = new URLSearchParams(a); n.set(clave, x); return n; }, { replace: true })];
}
/** Lo que hay que abrir al llegar (?ver=…). Al cerrar se quita de la dirección. */
export function useAbierto(clave = "ver"): [string, (id: string) => void] { const [q, poner] = useSearchParams(); return [q.get(clave) ?? "", (id) => poner((a) => { const n = new URLSearchParams(a); if (id) n.set(clave, id); else n.delete(clave); return n; }, { replace: !id })]; } // abrir entra en el historial: «atrás» cierra la ventana
export const Vistas = <T extends string>({ xs, v, ir, nombre }: { xs: readonly T[]; v: T; ir: (x: T) => void; nombre: string }) => <div className="pestanas" role="group" aria-label={nombre}>{xs.map((x) => <button key={x} type="button" aria-pressed={v === x} className={v === x ? "activo" : ""} onClick={() => ir(x)}>{x}</button>)}</div>;
/** Lo que escribes no se pierde: si sales, recargas o cierras, sigue ahí al volver. Se olvida al guardarlo (olvidar) o si lo de debajo ha cambiado (base). */
export function useBorrador<T>(clave: string, inicial: T, base = ""): [T, Dispatch<SetStateAction<T>>, () => void, boolean] {
  const k = `borrador-${clave}`, lee = (): { v: T; hay: boolean } => { try { const j = JSON.parse(localStorage.getItem(k) ?? "null") as { base: string; v: T } | null; return j && j.base === base ? { v: j.v, hay: true } : { v: inicial, hay: false }; } catch { return { v: inicial, hay: false }; } };
  const [ini] = useState(lee), [v, poner] = useState<T>(ini.v), [viejo, ya] = useState(ini.hay), quieto = useRef(false), ultima = useRef(JSON.stringify(inicial));
  useEffect(() => { if (quieto.current) { quieto.current = false; return; } try { if (JSON.stringify(v) === ultima.current) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify({ base, v })); } catch { /* sin sitio */ } }, [v, k, base]);
  return [v, poner, () => { quieto.current = true; ya(false); try { localStorage.removeItem(k); } catch { /* da igual */ } }, viejo];
}
export type Valores = Record<string, string>;
export const deInicio = (c: CampoFormulario[]): Valores => Object.fromEntries(c.map((x) => [x.id, x.defecto ?? ""]));
export function Campos({ campos, v, cambiar, nombres = {} }: { campos: CampoFormulario[]; v: Valores; cambiar: Dispatch<SetStateAction<Valores>>; nombres?: Record<string, string> }) {
  const base = useId(), p = (id: string, x: string) => cambiar((a) => ({ ...a, [id]: x })); // sobre lo último: una subida larga no pisa lo escrito mientras
  return <>{campos.filter((c) => pide(c, v)).map((c) => { const id = `${base}-${c.id}`, a = c.ayuda ? `${id}-a` : undefined, com = { id, "aria-describedby": a, required: c.obligatorio };
    return <div className="campo" key={c.id}><label htmlFor={id}>{c.etiqueta}{c.obligatorio && <span aria-hidden> *</span>}</label>{c.tipo === "parrafo" ? <textarea {...com} value={v[c.id] ?? ""} onChange={(e) => p(c.id, e.target.value)} /> : c.tipo === "opcion" ? <select {...com} value={v[c.id] ?? ""} onChange={(e) => p(c.id, e.target.value)}>{!c.defecto && <option value="">{c.obligatorio ? "Elige…" : "Ninguna"}</option>}{c.opciones?.map((o) => <option key={o} value={o}>{nombres[o] ?? o}</option>)}</select> : c.tipo === "archivo" ? <ElegirArchivo id={id} valor={v[c.id] ?? ""} cambiar={(x) => p(c.id, x)} carpetas={c.id === "capturas"} ambos={c.id === "archivo"} obligatorio={c.obligatorio} /> : <input {...com} type={c.tipo === "numero" ? "number" : "text"} min={c.tipo === "numero" ? 1 : undefined} value={v[c.id] ?? ""} onChange={(e) => p(c.id, e.target.value)} />}{c.ayuda && <small id={a}>{c.ayuda}</small>}</div>; })}</>;
}
export const alEnviar = (f: () => void) => (e: FormEvent) => { e.preventDefault(); f(); };
export async function copiar(t: string) { await navigator.clipboard.writeText(t); }
export const abrirCarpeta = (ruta: string) => pedir("abrir-carpeta", { metodo: "POST", cuerpo: { ruta } });
