import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Proyecto } from "../compartido/tipos.ts";
import { N, R } from "./config.ts";
import { listar } from "./boveda.ts";
import { guardarProyecto, guardarTarea } from "./agentes.ts";
import { ahora } from "./fechas.ts";
/** Punto de partida. Solo la primera vez: lo que quites no vuelve. */
export function sembrar() {
  const marca = join(R.boveda, ".sembrado"); if (existsSync(marca)) return;
  if (!listar<Proyecto>("proyectos").length) guardarProyecto({ id: "redes", nombre: `Redes de ${N.nombre}`, etapa: "Puesta en marcha", carpeta: "", resumen: "", siguiente: "Rellenar negocio.yaml y los objetivos", estado: "activo", creado: ahora() });
  if (!listar("tareas").length) for (const [id, titulo, contexto, urgente] of [
    ["negocio", "Contar tu negocio en negocio.yaml", "Ejecuta npm run preparar, cambia los valores y vuelve a abrir la app.", true],
    ["objetivos", "Poner qué vendes en Embudo → Objetivos y foco", "Los que vienen son de ejemplo. De ahí sale lo que piden las piezas y los correos.", true],
    ["conexiones", "Mirar qué falta en Conexiones", "Cada servicio dice para qué sirve, qué cuesta y cómo se conecta.", false],
    ["cuentas", "Añadir cuentas que quieras seguir en Competencia", "TikTok y YouTube se leen sin iniciar sesión.", false],
  ] as const) guardarTarea({ id, titulo, contexto, urgente, proyecto: "redes", origen: "Puesta en marcha", hecha: false, creada: ahora(), completada: "" });
  writeFileSync(marca, ahora());
}
