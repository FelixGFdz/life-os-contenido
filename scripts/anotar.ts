// Para que cualquier sesión de Claude o Codex deje su avance en el Life OS.
//   npm run anotar -- etapa <proyecto> "En qué punto está" "Siguiente paso"
//   npm run anotar -- decision <proyecto> "Qué se decidió" "Por qué"
//   npm run anotar -- tarea <proyecto> "Qué tienes que hacer" "Contexto"
import type { Proyecto } from "../compartido/tipos.ts";
import { leer, listar, nuevoId } from "../server/boveda.ts";
import { guardarDecision, guardarProyecto, guardarTarea } from "../server/agentes.ts";
import { ahora, dia } from "../server/fechas.ts";
const [que, proyecto, texto, mas = ""] = process.argv.slice(2);
if (!que || !proyecto || !texto) { console.log("Uso: npm run anotar -- etapa|decision|tarea <proyecto> \"texto\" \"detalle\"\nProyectos:", listar<Proyecto>("proyectos").map((p) => p.id).join(", ")); process.exit(1); }
const p = leer<Proyecto>("proyectos", proyecto);
if (que === "etapa") guardarProyecto({ ...p, etapa: texto, ...(mas ? { siguiente: mas } : {}) });
else if (que === "decision") guardarDecision({ id: nuevoId(`${dia()} ${texto}`), proyecto, fecha: dia(), texto, motivo: mas });
else if (que === "tarea") guardarTarea({ id: nuevoId(texto), titulo: texto, proyecto, origen: "Sesión de Claude", urgente: false, hecha: false, creada: ahora(), completada: "", contexto: mas });
else throw new Error("Usa etapa, decision o tarea");
console.log("Anotado."); process.exit(0);
