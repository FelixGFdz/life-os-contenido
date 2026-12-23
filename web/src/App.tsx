import { useEffect, useRef, useState } from "react";
import { Link, NavLink, Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { Bot, Clapperboard, FileText, Filter, Folder, Grip, House, Image, Magnet, Mail, Megaphone, Menu, Moon, Plug, Radar, Scissors, Search, Sparkles, Sun } from "lucide-react";
import type { Pieza, Resumen, Serie } from "../../compartido/tipos.ts";
import { useDatos } from "./api.ts";
import { Hoy } from "./paginas/Hoy.tsx";
import { Proyectos } from "./paginas/Proyectos.tsx";
import { BibliotecaContenido, FichaPieza } from "./paginas/Contenido.tsx";
import { Calendario } from "./paginas/Calendario.tsx";
import { VistaResultados } from "./paginas/Resultados.tsx";
import { Publicacion } from "./paginas/Publicacion.tsx";
import { Selector } from "./paginas/Selector.tsx";
import { Biblioteca } from "./paginas/Biblioteca.tsx";
import { Momentos } from "./paginas/Momentos.tsx";
import { Forge } from "./paginas/Forge.tsx";
import { Flick } from "./paginas/Flick.tsx";
import { Guiones } from "./paginas/Guiones.tsx";
import { Competencia } from "./paginas/Competencia.tsx";
import { Captacion } from "./paginas/Captacion.tsx";
import { Agentes } from "./paginas/Agentes.tsx";
import { Conexiones } from "./paginas/Conexiones.tsx";
import { Embudo } from "./paginas/Embudo.tsx";
import { Canales } from "./paginas/Canales.tsx";
import { Correo } from "./paginas/Correo.tsx";

const MENU = [
  ["Tu espacio", [["/hoy", "Hoy", House], ["/proyectos", "Proyectos", Grip], ["/contenido", "Contenido", Image], ["/biblioteca", "Biblioteca", Folder]]],
  ["Estudio", [["/momentos", "Momentos", Scissors], ["/forge", "Forge", Clapperboard], ["/flick", "Flick", Sparkles], ["/guiones", "Guiones", FileText], ["/competencia", "Competencia", Radar]]],
  ["Ventas", [["/embudo", "Embudo", Filter], ["/canales", "Canales", Megaphone], ["/captacion", "Captación", Magnet], ["/correo", "Correo", Mail]]],
  ["Sistema", [["/agentes", "Agentes", Bot], ["/conexiones", "Conexiones", Plug]]],
] as const;

/** La imagen de la casa: el faro. Dibujada aquí. */
const Faro = () => <div className="faro" aria-hidden><svg viewBox="0 0 320 180"><defs><radialGradient id="luz" cx=".5" cy=".34" r=".6"><stop offset="0" stopColor="#ffd98a" stopOpacity=".75" /><stop offset=".25" stopColor="#7a78ff" stopOpacity=".3" /><stop offset="1" stopColor="#0b1026" stopOpacity="0" /></radialGradient><linearGradient id="h1" x1="1" x2="0"><stop stopColor="#ffe3a3" stopOpacity=".8" /><stop offset="1" stopColor="#7aa7ff" stopOpacity="0" /></linearGradient><linearGradient id="h2" x1="0" x2="1"><stop stopColor="#ffe3a3" stopOpacity=".8" /><stop offset="1" stopColor="#7aa7ff" stopOpacity="0" /></linearGradient></defs><rect width="320" height="180" fill="url(#luz)" /><g className="haz"><path d="M160 62-20 18v66z" fill="url(#h1)" /><path d="M160 62 340 30v66z" fill="url(#h2)" /></g><g fill="#8fa2e8">{Array.from({ length: 7 }, (_, f) => Array.from({ length: 27 }, (_, c) => <circle key={`${f}-${c}`} cx={160 + (c - 13) * (9 + f * 2.6)} cy={124 + f * f * 1.15 + Math.sin(c * 0.9 + f) * 1.6} r={0.7 + f * 0.17} opacity={0.3 + f * 0.09} />))}</g><path d="M151 72h18l5 58h-28z" fill="#e9edff" /><path d="m149.500 90 21 0 1.300 14-23.600 0z" fill="#3451d1" /><path d="M150 66h20v7h-20z" fill="#c7d0f7" /><path d="M153 54h14v12h-14z" fill="#ffe3a3" /><path d="m151 54 9-9 9 9z" fill="#c7d0f7" /><path d="M118 131q42-13 84 0l9 9H109z" fill="#1c2550" /></svg></div>;

function Buscador() {
  const [q, poner] = useState(""), [abierto, abrir] = useState(false), ir = useNavigate(), { datos } = useDatos<Serie[]>(abierto ? "series" : null), caja = useRef<HTMLDivElement>(null);
  const n = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(), xs = q.trim() ? (datos ?? []).flatMap((s) => s.piezas.map((p) => ({ p, s }))).filter(({ p, s }) => n(`${p.gancho} ${s.nombre} ${p.codigo} ${p.variante}`).includes(n(q.trim()))).slice(0, 8) : [];
  const ve = (p: Pieza) => { abrir(false); poner(""); ir(`/contenido?pieza=${encodeURIComponent(p.id)}`); };
  return <div className="buscador" ref={caja} onBlur={(e) => { if (!caja.current?.contains(e.relatedTarget)) abrir(false); }} onKeyDown={(e) => { if (e.key === "Escape") abrir(false); }}><Search size={18} aria-hidden /><label className="oculto" htmlFor="buscar">Buscar pieza o gancho</label><input id="buscar" type="search" placeholder="Buscar pieza o gancho" value={q} autoComplete="off" onFocus={() => abrir(true)} onChange={(e) => { poner(e.target.value); abrir(true); }} onKeyDown={(e) => { if (e.key === "Enter" && xs[0]) ve(xs[0].p); }} />{abierto && q.trim() && <div className="hallado">{xs.length ? xs.map(({ p, s }) => <button key={p.id} onClick={() => ve(p)}>{p.gancho}<small>{s.nombre} · {p.codigo} · {p.variante}</small></button>) : <p>{datos ? "No hay ninguna pieza con eso." : "Buscando…"}</p>}</div>}</div>;
}

export function App() {
  const sitio = useLocation(), [menu, abrir] = useState(false), [tema, poner] = useState(document.documentElement.dataset.tema ?? "claro"), { datos, error } = useDatos<Resumen>("hoy", 15_000), { datos: yo } = useDatos<{ nombre: string; persona: string; lugar: string; configurado: boolean; flick: boolean }>("negocio"), iniciales = (yo?.persona ?? "").split(/\s+/).map((x) => x[0] ?? "").join("").slice(0, 2).toUpperCase();
  const nombre = MENU.flatMap(([, xs]) => [...xs]).find(([a]) => sitio.pathname.startsWith(a))?.[1] ?? "Hoy", esperan = datos ? datos.elegir.length + datos.aprobar.length + datos.sesiones.filter((s) => s.estado === "te espera").length : 0;
  useEffect(() => { abrir(false); window.scrollTo(0, 0); }, [sitio.pathname]);
  useEffect(() => { if (!menu) return; const f = (e: KeyboardEvent) => { if (e.key === "Escape") abrir(false); }; addEventListener("keydown", f); return () => removeEventListener("keydown", f); }, [menu]);
  const cambiarTema = () => { const t = tema === "oscuro" ? "claro" : "oscuro"; document.documentElement.dataset.tema = t; try { localStorage.setItem("tema", t); } catch { /* sin almacenamiento */ } poner(t); };
  return <><a className="saltar" href="#contenido">Ir al contenido</a><div className="marco">{menu && <button className="velo" aria-label="Cerrar el menú" onClick={() => abrir(false)} />}
    <aside className={`lateral ${menu ? "abierto" : ""}`}><Link to="/hoy" className="logo"><i aria-hidden>{Array.from({ length: 9 }, (_, i) => <b key={i} />)}</i><span><strong>Life OS</strong><small>{yo?.nombre ?? ""}</small></span></Link>
      <nav className="menu" aria-label="Principal">{MENU.map(([g, xs]) => <div key={g}><h2>{g.toUpperCase()}</h2>{xs.filter(([a]) => a !== "/flick" || yo?.flick).map(([a, n, Icono]) => <NavLink key={a} to={a} className={({ isActive }) => (isActive ? "activo" : "")}><Icono size={20} strokeWidth={1.8} aria-hidden />{n}{a === "/hoy" && esperan > 0 && <span className="n" aria-label={`${esperan} cosas te esperan`}>{esperan}</span>}</NavLink>)}</div>)}</nav>
      <Faro /><div className={`espacio ${error ? "mal" : ""}`}>{error ? "Sin conexión con la app" : datos?.trabajos.some((t) => t.estado === "en marcha") ? "Trabajando ahora" : "Tu espacio creativo"}</div><div className="usuario"><span className="inicial">{iniciales}</span><span>{yo?.persona ?? ""}<small>{yo?.lugar ?? ""}</small></span></div></aside>
    <div><header className="superior"><button className="redondo solo-movil" aria-label="Abrir el menú" aria-expanded={menu} onClick={() => abrir(true)}><Menu size={20} /></button><div className="ruta">Life OS<span aria-hidden>/</span><b>{nombre}</b></div><Buscador /><button className="redondo" onClick={cambiarTema} aria-label={tema === "oscuro" ? "Poner modo claro" : "Poner modo oscuro"}>{tema === "oscuro" ? <Sun size={19} /> : <Moon size={19} />}</button><span className="inicial" aria-hidden>{iniciales}</span></header>
      <main id="contenido" tabIndex={-1}>{yo && !yo.configurado && <div className="nota aviso">Estás viendo un negocio de ejemplo. Ejecuta <code>npm run preparar</code>, rellena <code>negocio.yaml</code> y vuelve a abrir la app.</div>}<Routes>
        <Route path="/hoy" element={<Hoy />} /><Route path="/proyectos" element={<Proyectos />} />
        <Route path="/contenido" element={<BibliotecaContenido />} /><Route path="/contenido/calendario" element={<Calendario />} /><Route path="/contenido/resultados" element={<VistaResultados />} /><Route path="/contenido/selector" element={<Selector />} /><Route path="/contenido/publicacion" element={<Publicacion />} />
        <Route path="/biblioteca" element={<Biblioteca />} /><Route path="/momentos" element={<Momentos />} /><Route path="/forge" element={<Forge />} /><Route path="/flick" element={<Flick />} /><Route path="/guiones" element={<Guiones />} /><Route path="/competencia" element={<Competencia />} /><Route path="/captacion" element={<Captacion />} /><Route path="/embudo" element={<Embudo />} /><Route path="/canales" element={<Canales />} /><Route path="/correo" element={<Correo />} /><Route path="/agentes" element={<Agentes />} /><Route path="/conexiones" element={<Conexiones />} /><Route path="*" element={<Navigate to="/hoy" replace />} />
      </Routes></main></div></div></>;
}
export { FichaPieza };
