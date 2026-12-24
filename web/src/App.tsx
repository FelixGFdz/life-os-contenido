import { Component, useEffect, useRef, useState, type ReactNode } from "react";
import { Link, NavLink, Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { CalendarDays, ChartNoAxesColumn, Filter, Hammer, House, Lightbulb, Menu, Moon, Search, Settings, Sun } from "lucide-react";
import type { FichaTaller, Idea, InformeRivales, Resumen } from "../../compartido/tipos.ts";
import { useDatos } from "./api.ts";
import { Hoy } from "./paginas/Hoy.tsx";
import { Proyectos } from "./paginas/Proyectos.tsx";
import { BibliotecaContenido } from "./paginas/Contenido.tsx";
import { Taller, rutaFicha } from "./paginas/Taller.tsx";
import { Ficha } from "./paginas/Ficha.tsx";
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

/** Siete sitios, por lo que vas a hacer y no por la herramienta. Dentro de cada uno, sus pantallas. */
const MENU = [
  ["/hoy", "Hoy", House, [["/hoy", "Hoy"], ["/proyectos", "Proyectos"]]],
  ["/competencia", "Ideas", Lightbulb, [["/competencia", "Ideas y competencia"], ["/momentos", "Tus grabaciones"]]],
  ["/taller", "Taller", Hammer, [["/taller", "Piezas"], ["/contenido/selector", "La semana"], ["/contenido", "Series"], ["/guiones", "Guiones"]]],
  ["/contenido/calendario", "Calendario", CalendarDays, [["/contenido/calendario", "Mes"], ["/contenido/publicacion", "Por publicar"]]],
  ["/contenido/resultados", "Resultados", ChartNoAxesColumn, [["/contenido/resultados", "Resultados"]]],
  ["/embudo", "Ventas", Filter, [["/embudo", "Embudo"], ["/captacion", "Recursos"], ["/canales", "Otros canales"], ["/correo", "Correo"]]],
  ["/conexiones", "Ajustes", Settings, [["/conexiones", "Conexiones"], ["/agentes", "Agentes"], ["/forge", "Forge suelto"], ["/flick", "Flick"], ["/biblioteca", "Archivos y marca"]]],
] as const;
/** La pantalla abierta es la dirección más larga que encaja: /contenido/calendario no es /contenido. */
const donde = (r: string) => { const xs = MENU.flatMap((m) => m[3].map(([a, n]) => ({ m, a: a as string, n: n as string }))).filter((x) => r === x.a || r.startsWith(`${x.a}/`)); return xs.sort((a, b) => b.a.length - a.a.length)[0] ?? { m: MENU[0], a: "/hoy", n: "Hoy" }; };

/** La imagen de la casa: el faro. Dibujada aquí. */
const Faro = () => <div className="faro" aria-hidden><svg viewBox="0 0 320 180"><defs><radialGradient id="luz" cx=".5" cy=".34" r=".6"><stop offset="0" stopColor="#ffd98a" stopOpacity=".75" /><stop offset=".25" stopColor="#7a78ff" stopOpacity=".3" /><stop offset="1" stopColor="#0b1026" stopOpacity="0" /></radialGradient><linearGradient id="h1" x1="1" x2="0"><stop stopColor="#ffe3a3" stopOpacity=".8" /><stop offset="1" stopColor="#7aa7ff" stopOpacity="0" /></linearGradient><linearGradient id="h2" x1="0" x2="1"><stop stopColor="#ffe3a3" stopOpacity=".8" /><stop offset="1" stopColor="#7aa7ff" stopOpacity="0" /></linearGradient></defs><rect width="320" height="180" fill="url(#luz)" /><g className="haz"><path d="M160 62-20 18v66z" fill="url(#h1)" /><path d="M160 62 340 30v66z" fill="url(#h2)" /></g><g fill="#8fa2e8">{Array.from({ length: 7 }, (_, f) => Array.from({ length: 27 }, (_, c) => <circle key={`${f}-${c}`} cx={160 + (c - 13) * (9 + f * 2.6)} cy={124 + f * f * 1.15 + Math.sin(c * 0.9 + f) * 1.6} r={0.7 + f * 0.17} opacity={0.3 + f * 0.09} />))}</g><path d="M151 72h18l5 58h-28z" fill="#e9edff" /><path d="m149.500 90 21 0 1.300 14-23.600 0z" fill="#3451d1" /><path d="M150 66h20v7h-20z" fill="#c7d0f7" /><path d="M153 54h14v12h-14z" fill="#ffe3a3" /><path d="m151 54 9-9 9 9z" fill="#c7d0f7" /><path d="M118 131q42-13 84 0l9 9H109z" fill="#1c2550" /></svg></div>;

/** Si una pantalla se rompe, se dice y el resto sigue vivo: nunca una página en negro. */
class Red extends Component<{ children: ReactNode }, { mal: string }> {
  override state = { mal: "" };
  static getDerivedStateFromError(e: Error) { return { mal: e.message || "Error desconocido" }; }
  override render() { return this.state.mal ? <div className="nota error" role="alert"><b>Esta pantalla se ha roto.</b> Tus datos están a salvo. Recárgala; si sigue igual, cierra y abre el Life OS.<p className="mini" style={{ margin: "8px 0" }}>{this.state.mal}</p><div className="acciones"><button className="boton" onClick={() => location.reload()}>Recargar</button><a className="boton" href="/taller">Ir al Taller</a></div></div> : this.props.children; }
}
/** Busca en todo lo que se hace aquí: piezas e ideas. Lo que no existe, se crea desde el mismo sitio. */
function Buscador() {
  const [q, poner] = useState(""), [abierto, abrir] = useState(false), ir = useNavigate(), { datos } = useDatos<{ fichas: FichaTaller[] }>(abierto ? "taller" : null), { datos: com } = useDatos<InformeRivales & { ideas: Idea[] }>(abierto && q.trim().length > 1 ? "competencia" : null), caja = useRef<HTMLDivElement>(null);
  const n = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(), k = n(q.trim()), xs = k ? (datos?.fichas ?? []).filter(({ pieza: p, serie }) => n(`${p.gancho} ${p.tema ?? ""} ${serie} ${p.codigo} ${p.variante}`).includes(k)).slice(0, 7) : [], is = k ? (com?.ideas ?? []).filter((i) => i.estado === "nueva" && n(`${i.titulo} ${i.gancho}`).includes(k)).slice(0, 4) : [];
  const ve = (a: string) => { abrir(false); poner(""); ir(a); };
  return <div className="buscador" ref={caja} onBlur={(e) => { if (!caja.current?.contains(e.relatedTarget)) abrir(false); }} onKeyDown={(e) => { if (e.key === "Escape") abrir(false); }}><Search size={18} aria-hidden /><label className="oculto" htmlFor="buscar">Buscar pieza o idea</label><input id="buscar" type="search" placeholder="Buscar pieza o idea" value={q} autoComplete="off" onFocus={() => abrir(true)} onChange={(e) => { poner(e.target.value); abrir(true); }} onKeyDown={(e) => { if (e.key === "Enter" && xs[0]) ve(rutaFicha(xs[0].pieza.id)); }} />{abierto && q.trim() && <div className="hallado">{xs.map((f) => <button key={f.pieza.id} onClick={() => ve(rutaFicha(f.pieza.id))}>{f.pieza.gancho}<small>{f.serie} · {f.pieza.codigo} · {f.situacion.que}</small></button>)}{is.map((i) => <button key={i.id} onClick={() => ve(`/taller?nueva=1&idea=${encodeURIComponent(i.id)}&tema=${encodeURIComponent(i.titulo)}&objetivo=${encodeURIComponent(i.objetivo ?? "")}`)}>{i.titulo}<small>Idea sin usar</small></button>)}{!datos && <p>Buscando…</p>}{datos && !xs.length && !is.length && <p>No hay nada con eso.</p>}{datos && <button onClick={() => ve(`/taller?nueva=1&tema=${encodeURIComponent(q.trim())}`)}><b>Crear una pieza sobre «{q.trim()}»</b></button>}</div>}</div>;
}

export function App() {
  const sitio = useLocation(), [menu, abrir] = useState(false), [tema, poner] = useState(document.documentElement.dataset.tema ?? "claro"), { datos, error } = useDatos<Resumen>("hoy", 15_000), { datos: yo } = useDatos<{ nombre: string; persona: string; lugar: string; configurado: boolean; flick: boolean }>("negocio"), iniciales = (yo?.persona ?? "").split(/\s+/).map((x) => x[0] ?? "").join("").slice(0, 2).toUpperCase();
  const { m: aqui, a: pantalla, n: nombre } = donde(sitio.pathname), esperan = datos ? datos.elegir.length + datos.sesiones.filter((s) => s.estado === "te espera").length : 0, taller = datos ? datos.taller.length + datos.aprobar.length : 0;
  useEffect(() => { abrir(false); window.scrollTo(0, 0); }, [sitio.pathname]);
  useEffect(() => { const i = requestAnimationFrame(() => { for (const b of document.querySelectorAll<HTMLElement>(".seccion .activo, .pestanas .activo")) { const l = b.parentElement!; l.scrollLeft = b.offsetLeft - l.offsetLeft - (l.clientWidth - b.offsetWidth) / 2; } }); return () => cancelAnimationFrame(i); }, [sitio.pathname, sitio.search]); // en el móvil, la pestaña abierta se ve entera
  useEffect(() => { if (!menu) return; const f = (e: KeyboardEvent) => { if (e.key === "Escape") abrir(false); }; addEventListener("keydown", f); return () => removeEventListener("keydown", f); }, [menu]);
  const { datos: salud } = useDatos<{ nueva?: boolean; ocupada?: boolean }>("salud", 60_000);
  const cambiarTema = () => { const t = tema === "oscuro" ? "claro" : "oscuro"; document.documentElement.dataset.tema = t; try { localStorage.setItem("tema", t); } catch { /* sin almacenamiento */ } poner(t); };
  return <><a className="saltar" href="#contenido">Ir al contenido</a><div className="marco">{menu && <button className="velo" aria-label="Cerrar el menú" onClick={() => abrir(false)} />}
    <aside className={`lateral ${menu ? "abierto" : ""}`}><Link to="/hoy" className="logo"><i aria-hidden>{Array.from({ length: 9 }, (_, i) => <b key={i} />)}</i><span><strong>Life OS</strong><small>{yo?.nombre ?? ""}</small></span></Link>
      <nav className="menu corto" aria-label="Principal">{MENU.map(([a, n, Icono]) => { const c = a === "/hoy" ? esperan : a === "/taller" ? taller : 0; return <NavLink key={a} to={a} className={aqui[0] === a ? "activo" : ""} aria-current={aqui[0] === a ? "page" : undefined}><Icono size={20} strokeWidth={1.8} aria-hidden />{n}{c > 0 && <span className="n" aria-label={`${c} te esperan`}>{c}</span>}</NavLink>; })}</nav>
      <Faro /><div className={`espacio ${error ? "mal" : ""}`}>{error ? "Sin conexión con la app" : datos?.trabajos.some((t) => t.estado === "en marcha") ? "Trabajando ahora" : "Tu espacio creativo"}</div><div className="usuario"><span className="inicial">{iniciales}</span><span>{yo?.persona ?? ""}<small>{yo?.lugar ?? ""}</small></span></div></aside>
    <div><header className="superior"><button className="redondo solo-movil" aria-label="Abrir el menú" aria-expanded={menu} onClick={() => abrir(true)}><Menu size={20} /></button><div className="ruta">{aqui[1]}{nombre !== aqui[1] && <><span aria-hidden>/</span><b>{nombre}</b></>}</div><Buscador /><button className="redondo" onClick={cambiarTema} aria-label={tema === "oscuro" ? "Poner modo claro" : "Poner modo oscuro"}>{tema === "oscuro" ? <Sun size={19} /> : <Moon size={19} />}</button><span className="inicial" aria-hidden>{iniciales}</span></header>
      <main id="contenido" tabIndex={-1}>{yo && !yo.configurado && <div className="nota aviso">Estás viendo un negocio de ejemplo. Ejecuta <code>npm run preparar</code>, rellena <code>negocio.yaml</code> y vuelve a abrir la app.</div>}{salud?.nueva && <div className="nota aviso">Hay una versión nueva del Life OS. Cierra esta ventana y ábrela con el icono del escritorio{salud.ocupada ? " cuando acabe lo que está en marcha" : ""}.</div>}{aqui[3].length > 1 && <nav className="seccion" aria-label={`Pantallas de ${aqui[1]}`}>{aqui[3].filter(([a]) => a !== "/flick" || yo?.flick).map(([a, n]) => <Link key={a} to={a} className={a === pantalla ? "activo" : ""} aria-current={a === pantalla ? "page" : undefined}>{n}</Link>)}</nav>}<Red key={sitio.pathname}><Routes>
        <Route path="/hoy" element={<Hoy />} /><Route path="/proyectos" element={<Proyectos />} />
        <Route path="/taller" element={<Taller />} /><Route path="/taller/:id" element={<Ficha />} /><Route path="/contenido" element={<BibliotecaContenido />} /><Route path="/contenido/calendario" element={<Calendario />} /><Route path="/contenido/resultados" element={<VistaResultados />} /><Route path="/contenido/selector" element={<Selector />} /><Route path="/contenido/publicacion" element={<Publicacion />} />
        <Route path="/biblioteca" element={<Biblioteca />} /><Route path="/momentos" element={<Momentos />} /><Route path="/forge" element={<Forge />} /><Route path="/flick" element={<Flick />} /><Route path="/guiones" element={<Guiones />} /><Route path="/competencia" element={<Competencia />} /><Route path="/captacion" element={<Captacion />} /><Route path="/embudo" element={<Embudo />} /><Route path="/canales" element={<Canales />} /><Route path="/correo" element={<Correo />} /><Route path="/agentes" element={<Agentes />} /><Route path="/conexiones" element={<Conexiones />} /><Route path="*" element={<Navigate to="/hoy" replace />} />
      </Routes></Red></main></div></div></>;
}
