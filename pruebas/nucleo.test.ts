import { mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { R, entorno } from "../server/config.ts";
import { apartar, danadas, guardar, leer, listar, slug } from "../server/boveda.ts";
import { dia, diaSemana, horaDe, instanteMadrid } from "../server/fechas.ts";
import { origenValido, rutaPermitida } from "../server/http.ts";
import { cancelar, encolar, leerRegistro, registrar, reintentar, taparClaves, trabajo, Espera } from "../server/trabajos.ts";
import { comprobarForma, esLimite, horaReinicio, sinSesion } from "../server/claude.ts";
const espera = async (f: () => boolean, ms = 8000) => { const t = Date.now(); while (!f()) { if (Date.now() - t > ms) throw new Error("no ha llegado"); await new Promise((r) => setTimeout(r, 20)); } };

describe("bóveda", () => {
  it("guarda y relee sin perder comillas, saltos ni guiones", () => { const d = { id: "a", titulo: 'Dice: "no" --- y #algo', texto: "uno\n---\ndos: tres", n: 3, l: ["x: y", ""] }; guardar("tareas", d, "# Hola\n\n---\n\nfin"); expect(leer("tareas", "a")).toEqual(d); });
  it("no deja salir de la carpeta", () => { for (const id of ["../x", "a/b", "..", "a\\b", ""]) expect(() => leer("tareas", id)).toThrow(); });
  it("una nota rota se avisa y no tumba la lista", () => { writeFileSync(join(R.boveda, "tareas", "rota.md"), "sin cabecera"); expect(listar("tareas").length).toBe(1); expect([...danadas.keys()]).toContain("tareas/rota.md"); });
  it("respeta lo que escribes en Obsidian", () => { guardar("tareas", { id: "ob" }, "# Uno"); const f = join(R.boveda, "tareas", "ob.md"); writeFileSync(f, `${readFileSync(f, "utf8")}\n## Mis notas\n\nEsto es mío\n`); guardar("tareas", { id: "ob", x: 1 }, "# Dos"); guardar("tareas", { id: "ob", x: 2 }, "# Tres"); const t = readFileSync(f, "utf8"); expect(t).toContain("Esto es mío"); expect(t).toContain("# Tres"); expect(t).not.toContain("# Uno"); });
  it("quitar es llevar a la papelera", () => { guardar("tareas", { id: "fuera" }); apartar("tareas", "fuera"); expect(() => leer("tareas", "fuera")).toThrow(/No existe/); });
  it("hace nombres de archivo limpios", () => { expect(slug("¿Cobras tarde? Ñu & Cía.")).toBe("cobras-tarde-nu-cia"); });
});
describe("fechas", () => {
  it("usa el desfase de Madrid de cada época", () => { expect(instanteMadrid("2027-01-10", "18:00")).toBe("2027-01-10T18:00:00+01:00"); expect(instanteMadrid("2027-07-10", "18:00")).toBe("2027-07-10T18:00:00+02:00"); });
  it("acierta los días de cambio de hora", () => { expect(instanteMadrid("2027-03-28", "12:00")).toMatch(/\+02:00$/); expect(instanteMadrid("2027-03-28", "00:30")).toMatch(/\+01:00$/); expect(instanteMadrid("2027-10-31", "12:00")).toMatch(/\+01:00$/); expect(instanteMadrid("2027-10-31", "00:30")).toMatch(/\+02:00$/); expect(instanteMadrid("2027-03-28", "01:30")).toMatch(/\+01:00$/); expect(instanteMadrid("2027-10-31", "01:30")).toMatch(/\+02:00$/); });
  it("cuenta el día y la hora en Madrid", () => { const d = new Date("2026-12-22T23:30:00Z"); expect(dia(d)).toBe("2026-12-23"); expect(horaDe(d)).toBe(0); expect(diaSemana(d)).toBe(2); });
});
describe("seguridad", () => {
  it("solo sirve archivos de sus carpetas", () => { const f = join(R.proyectos, "a.txt"); writeFileSync(f, "x"); expect(rutaPermitida(f)).toBe(f); expect(() => rutaPermitida("C:/Windows/win.ini")).toThrow(/fuera/); expect(() => rutaPermitida("\\\\servidor\\x")).toThrow(/este ordenador/); expect(() => rutaPermitida(join(R.proyectos, "..", "boveda"))).toThrow(/fuera/); });
  it("no se escapa por un enlace", () => { const o = join(R.proyectos, "..", "secreto"); mkdirSync(o); writeFileSync(join(o, "s.txt"), "x"); symlinkSync(o, join(R.proyectos, "enlace"), "junction"); expect(() => rutaPermitida(join(R.proyectos, "enlace", "s.txt"))).toThrow(/fuera/); });
  it("rechaza otras webs", () => { const h = { host: "127.0.0.1:4700" }; expect(origenValido({ method: "GET", headers: { host: "malo.com" } })).toBe(false); expect(origenValido({ method: "POST", headers: h })).toBe(false); expect(origenValido({ method: "POST", headers: { ...h, "x-life-os": "1", origin: "https://malo.com" } })).toBe(false); expect(origenValido({ method: "POST", headers: { ...h, "x-life-os": "1", origin: "http://127.0.0.1:4700" } })).toBe(true); });
  it("tapa claves en los registros", () => { expect(taparClaves("Authorization: Bearer abcdefghijklmnop1234")).not.toContain("abcdefghijklmnop"); expect(taparClaves("ZERNIO_API_KEY=abcdefghijklmnop1234")).not.toContain("abcdefghijklmnop"); expect(taparClaves("sin secretos aquí")).toBe("sin secretos aquí"); });
  it("no pasa claves ni marcas de sesión a los programas que abre", () => { process.env.ANTHROPIC_API_KEY = "x"; process.env.ZERNIO_API_KEY = "y"; const e = entorno(); expect(e.ANTHROPIC_API_KEY).toBeUndefined(); expect(e.ZERNIO_API_KEY).toBeUndefined(); expect(e.PROJECTS_DIR).toBeTruthy(); delete process.env.ANTHROPIC_API_KEY; delete process.env.ZERNIO_API_KEY; });
});
describe("trabajos", () => {
  it("lo de pago no arranca sin confirmar", () => { registrar("p", async () => []); expect(() => encolar({ tipo: "forge", nombre: "caro", ejecutor: "p", dePago: true })).toThrow(/confirmación/); expect(encolar({ tipo: "forge", nombre: "caro", ejecutor: "p", dePago: true, confirmado: true }).id).toBeTruthy(); });
  it("lo pesado va de uno en uno", async () => { let a = 0, max = 0; registrar("lento", async () => { max = Math.max(max, ++a); await new Promise((r) => setTimeout(r, 60)); a--; return []; }); const ts = [1, 2, 3].map((n) => encolar({ tipo: "forge", nombre: `t${n}`, ejecutor: "lento" })); await espera(() => ts.every((t) => trabajo(t.id).estado === "terminado")); expect(max).toBe(1); });
  it("al parar se cierra también lo que abrió", async () => { registrar("proc", async (c) => { await c.ejecutar(process.execPath, ["-e", "console.log('vivo');setInterval(()=>{},999)"]); return []; }); const t = encolar({ tipo: "forge", nombre: "proc", ejecutor: "proc" }); await espera(() => leerRegistro(t.id).includes("vivo")); cancelar(t.id); await new Promise((r) => setTimeout(r, 700)); expect(trabajo(t.id).estado).toBe("cancelado"); const s = encolar({ tipo: "forge", nombre: "sigue", ejecutor: "lento" }); await espera(() => trabajo(s.id).estado === "terminado"); });
  it("agotar el uso es esperar, no fallar", async () => { let n = 0; registrar("limite", async () => { if (n++ === 0) throw new Espera("sin uso", new Date(Date.now() + 1e6)); return ["ok"]; }); const t = encolar({ tipo: "agente", nombre: "l", ejecutor: "limite" }); await espera(() => trabajo(t.id).estado === "en espera"); expect(trabajo(t.id).reintentarA).toBeTruthy(); reintentar(t.id); await espera(() => trabajo(t.id).estado === "terminado"); expect(trabajo(t.id).salidas).toEqual(["ok"]); });
  it("repetir lo de pago vuelve a pedir permiso", async () => { registrar("caro", async () => { throw new Error("x"); }); const t = encolar({ tipo: "forge", nombre: "c", ejecutor: "caro", dePago: true, confirmado: true }); await espera(() => trabajo(t.id).estado === "fallido"); expect(() => reintentar(t.id)).toThrow(/confirmación/); reintentar(t.id, true); });
  it("cuenta por qué ha fallado", async () => { registrar("mal", async (c) => { await c.ejecutar(process.execPath, ["-e", "console.error('Error: falta el archivo X');process.exit(3)"]); return []; }); const t = encolar({ tipo: "forge", nombre: "m", ejecutor: "mal" }); await espera(() => trabajo(t.id).estado === "fallido"); expect(trabajo(t.id).error).toContain("falta el archivo X"); expect(JSON.parse(readFileSync(join(R.datos, "trabajos", `${t.id}.json`), "utf8")).estado).toBe("fallido"); });
});
describe("Claude", () => {
  it("entiende la hora de reinicio", () => { const b = new Date(2026, 11, 22, 22, 0); expect(horaReinicio("You've hit your session limit · resets 2:10am", b).getTime()).toBe(new Date(2026, 11, 23, 2, 11).getTime()); expect(horaReinicio("resets 11pm", b).getHours()).toBe(23); expect(horaReinicio("otra cosa", b).getTime() - b.getTime()).toBe(30 * 60000); });
  it("distingue límite de sesión caducada", () => { expect(esLimite("You've hit your session limit · resets 2am")).toBe(true); expect(esLimite("Failed to authenticate: OAuth session expired")).toBe(false); expect(sinSesion("Failed to authenticate: OAuth session expired")).toBe(true); });
  it("comprueba la forma de las respuestas", () => { const e = { type: "object", properties: { l: { type: "array", minItems: 1, items: { type: "number", maximum: 5 } } }, required: ["l"] }; expect(() => comprobarForma({ l: [6] }, e)).toThrow(/máximo/); expect(() => comprobarForma({}, e)).toThrow(/falta/); expect(() => comprobarForma({ l: [] }, e)).toThrow(/al menos/); comprobarForma({ l: [1] }, e); });
});
