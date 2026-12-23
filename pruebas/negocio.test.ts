import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { N, detallePublico, rellenar, vetada } from "../server/negocio.ts";
import { casar, repartir } from "../server/voz.ts";

describe("tu negocio", () => {
  it("sale de su archivo, y lo que falta tiene un valor sensato", () => { expect(N).toMatchObject({ nombre: "Panadería de Prueba", persona: "Alex", garantia: "", responsable: "Panadería de Prueba" }); expect(detallePublico()).toBe(N.publico); });
  it("rellena las fichas de todos los agentes sin dejar marcas", () => { for (const f of readdirSync("agentes")) expect(rellenar(readFileSync(`agentes/${f}`, "utf8")), f).not.toMatch(/\{\{|\}\}/); });
  it("avisa de una marca que no existe", () => { expect(() => rellenar("{{nada}}")).toThrow(/nada/); });
  it("encuentra las palabras vetadas enteras y con terminación libre", () => { expect(vetada("Con IA es fácil")).toBe(true); expect(vetada("Automatización total")).toBe(true); expect(vetada("Una guía de confianza")).toBe(false); });
});
describe("voz con tiempos", () => {
  it("reparte la frase entera entre sus palabras", () => { const p = repartir("pan recién hecho", 1, 3); expect(p.map((x) => x.p)).toEqual(["pan", "recién", "hecho"]); expect(p[0]!.ini).toBe(1); expect(p[2]!.fin).toBe(3); expect(p[1]!.ini).toBe(p[0]!.fin); });
  it("casa el guion con lo oído aunque no haya las mismas palabras", () => { const v = casar(["uno dos", "tres cuatro"], [{ start: 0, end: 1 }, { start: 1, end: 2 }, { start: 2, end: 3 }]); expect(v).toHaveLength(2); expect(v[0]!.ini).toBe(0); expect(v[1]!.fin).toBe(3); expect(v[1]!.palabras).toHaveLength(2); });
});
