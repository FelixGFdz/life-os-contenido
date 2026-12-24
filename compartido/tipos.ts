// Contrato único entre el servidor y la web.

export type EstadoPieza = "borrador" | "en produccion" | "por aprobar" | "aprobada" | "confirmada" | "publicada" | "descartada";
export type Formato = "reel" | "carrusel" | "ia";
export type Destino = "feed" | "prueba" | "sin destino";

export interface Metricas {
  alcance?: number; reproducciones?: number; megusta?: number; comentarios?: number; compartidos?: number; guardados?: number; seguidores?: number;
  leido: string; // fecha ISO de la lectura
}

/** Una variante concreta: R3 · A. Cada variante lleva su propio gancho. */
export interface Pieza {
  id: string; serie: string; codigo: string; variante: string; formato: Formato; gancho: string; angulo: string; nivel: string;
  estado: EstadoPieza; destino: Destino; red: string; fecha: string; hora: string; texto: string; archivo: string; portada: string;
  etiquetas: string[]; externo: string; huella?: string; publicadaEn: string; metricas?: Metricas; notas: string[]; trabajo: string; guion: string; objetivo?: string;
  /** Lo del Taller: de qué va, de dónde salió y con qué se está haciendo. */
  tema?: string; encargo?: string; segundos?: number; idea?: string; de?: string; momento?: string; sinGuion?: boolean; guionVale?: boolean; metodo?: string; metodoDatos?: Record<string, string>; auto?: { metodo: string; datos: Record<string, string> } | null; versiones?: VersionPieza[]; creada?: string; /** Lo que ha hecho la persona, para que el relevo lo cuente todo. */ hitos?: { cuando: string; que: string; quien?: string }[]; recurso?: string; /** Propuestas de texto para el post. */ textos?: string[];
}
/** Cada vídeo que se ha hecho de una pieza. Hacer otro no borra el anterior. */
export interface VersionPieza { archivo: string; portada: string; metodo: string; trabajo: string; fecha: string }
export interface Serie {
  id: string; nombre: string; creada: string; color: string; palabra: string; estilo: string; origen: string; objetivo: string; piezas: Pieza[];
}
export interface Espacio { total: number; temporales: number; carpetas: { ruta: string; nombre: string; total: number; temporales: number }[]; libre: number }
export interface Tarea {
  id: string; titulo: string; proyecto: string; origen: string; urgente: boolean; hecha: boolean; creada: string; completada: string; contexto: string;
}
export interface Proyecto { id: string; nombre: string; etapa: string; estado: string; carpeta: string; resumen: string; creado: string; siguiente: string }
export interface Decision { id: string; proyecto: string; fecha: string; texto: string; motivo: string }

export type EstadoTrabajo = "en cola" | "en marcha" | "en espera" | "terminado" | "fallido" | "cancelado";
export interface Trabajo {
  id: string; tipo: "forge" | "flick" | "agente" | "transcripcion" | "herramienta"; nombre: string; estado: EstadoTrabajo;
  creado: string; empezado: string; terminado: string; carpeta: string; salidas: string[]; error: string; coste: string; dePago: boolean;
  confirmado: boolean; pieza: string; motivoEspera: string; reintentarA: string; datos: Record<string, unknown>;
}

export interface CampoFormulario { id: string; etiqueta: string; tipo: "texto" | "parrafo" | "archivo" | "opcion" | "numero" | "si"; ayuda?: string; opciones?: string[]; obligatorio?: boolean; defecto?: string; /** Solo se pide si otro campo tiene ese valor. */ si?: { campo: string; valor: string } }
export interface FormatoForge {
  id: string; nombre: string; comando: string; grupo: "Reels" | "Carruseles e imagen" | "Vídeo horizontal" | "Copiar y medir"; descripcion: string;
  coste: string; pago: "nunca" | "opcional" | "siempre"; tiempo: string; necesita: string[]; campos: CampoFormulario[]; salida: string;
}

export interface Momento { inicio: number; fin: number; frase: string; resumen: string; problema: string; gancho: number; utilidad: number; tension: number; total: number; elegido: boolean }
export interface Grabacion {
  id: string; nombre: string; archivo: string; creada: string; duracion: number; estado: "subida" | "transcribiendo" | "transcrita" | "analizando" | "lista" | "fallida";
  transcripcion: string; momentos: Momento[]; trabajo: string; error: string;
}

/** Tipos de ángulo: lista cerrada, para poder comparar una semana con otra. */
export const TIPOS_ANGULO = ["El error", "La cuenta", "Antes y después", "Novato contra pro", "Paso a paso", "Lista con nota", "Escena del día", "Noticia que afecta", "Lo contrario de lo que crees", "Hecho delante de ti"] as const;
export interface OpcionAngulo { tipo?: string; nombre: string; gancho: string; cuenta: string; origen: string }
export interface PropuestaPieza {
  codigo: string; formato: Formato; tema: string; porque: string; angulos: OpcionAngulo[]; costes: [string, string, string]; fotogramas: string[];
  recomendado: { angulo: number; nivel: number }; momento: string; objetivo?: string; extra?: string; // gancho de la variante D
}
export interface EleccionPieza { codigo: string; producir: boolean; angulo: number; nivel: number; variantes: string[]; pruebas: number; nota: string }
export interface Propuesta {
  id: string; nombre: string; creada: string; origen: string; estilos: { id: string; nombre: string; fondo: string; tinta: string; acento: string; letra: string }[];
  piezas: PropuestaPieza[]; eleccion?: { fecha: string; estilo: string; piezas: EleccionPieza[]; notas: string; serie: string; palabra?: string }; palabra: string; aprendido: string;
}

export interface Guion {
  id: string; titulo: string; creado: string; serie: string; formato: string; origen: string; estado: "borrador" | "con arreglos" | "aprobado" | "rechazado";
  ganchos: string[]; elegido: number; cuerpo: { voz: string; pantalla: string; imagen: string }[]; cierre: string; textos: string[]; fuentes: string[];
  nota: number; veredicto: string; arreglos: string[]; vueltas: number;
  /** Las versiones de antes, de la más vieja a la más nueva, y la que se acaba de deshacer. */
  previas?: FotoGuion[]; rehacer?: FotoGuion | null; pieza?: string;
}

export type FotoGuion = Pick<Guion, "ganchos" | "elegido" | "cuerpo" | "cierre" | "textos" | "nota" | "veredicto" | "arreglos" | "estado">;

/* ── Taller: una pieza, de la idea a la publicación ── */
export const PASOS_TALLER = ["idea", "guion", "nota", "metodo", "video", "revision", "publicar"] as const;
export type PasoTaller = (typeof PASOS_TALLER)[number];
export interface Situacion { paso: PasoTaller; turno: "tú" | "máquina" | "nadie"; quien: string; que: string; mal?: string; trabajo?: string; hecha?: boolean }
export interface FichaTaller { pieza: Pieza; serie: string; situacion: Situacion; nota: number; metodo: string }
export interface Relevo { id: string; quien: string; que: string; recibio: string; dejo: string; estado: EstadoTrabajo; creado: string; empezado: string; terminado: string; error: string; tipo: Trabajo["tipo"] | "tú" }
export interface Metodo { id: string; grupo: "Sin cara" | "Contigo" | "Con IA, de pago" | "Carrusel" | "Ya lo tienes"; motor: string; nombre: string; descripcion: string; coste: string; pago: boolean; tiempo: string; salida: string; campos: CampoFormulario[]; ejemplo: string; falta: string; voces: boolean }

export interface CuentaRival { id: string; red: string; usuario: string; porque: string; activa: boolean; leida: string; piezas: number; mediana: number; error: string }
export interface PiezaRival {
  id: string; cuenta: string; red: string; titulo: string; enlace: string; publicada: string; duracion: number; vistas: number; megusta: number; comentarios: number;
  compartidos: number; guardados: number; veces: number; destaca: boolean;
}
export interface Franja { etiqueta: string; piezas: number; destacadas: number; relativa: number | null; suficiente: boolean }
export interface InformeRivales { leido: string; cuentas: CuentaRival[]; destacadas: PiezaRival[]; dias: Franja[]; horas: Franja[]; duraciones: Franja[]; total: number; minimo: number }
export interface Idea { id: string; titulo: string; gancho: string; mecanismo: string; serie: string; fuente: string; fecha: string; puntos: number; estado: "nueva" | "elegida" | "descartada" | "usada"; tipo: string; notas: string; objetivo?: string }

export interface Recurso { id: string; palabra: string; nombre: string; problema: string; estado: "borrador" | "aprobado"; contenido: string; mensajes: string[]; correos: { asunto: string; cuerpo: string }[]; creado: string; semana: string; /** Lo que ya sale de él. Lo calcula la app. */ secuencia?: string; pieza?: string }

export interface Agente { id: string; nombre: string; papel: string; entrada: string; salida: string; grupo: "Nuestros" | "Forge"; lanzable: boolean; ultima?: Trabajo; campos: CampoFormulario[] }
export interface Sesion { id: string; herramienta: "Claude" | "Codex"; nombre: string; carpeta: string; estado: "trabajando" | "te espera" | "lista" | "terminada" | "sin señal"; desde: string; motivo: string }
export interface Conexion { id: string; nombre: string; para: string; estado: "conectado" | "falta" | "sin comprobar" | "error"; detalle: string; como: string[]; gasta: string; tienda?: { texto: string; url: string } }

/** A qué lleva cada pieza: lo que vendes o quieres conseguir. */
export interface Objetivo { id: string; nombre: string; oferta: string; precio: string; publico: string; problema: string; peticion: string; palabra: string; enlace: string; peso: number; activo: boolean; nota: string }
export const ETAPAS = ["contacto", "correo", "diagnóstico", "oferta", "cliente", "perdido"] as const;
export type Etapa = (typeof ETAPAS)[number];
export interface Oportunidad { id: string; nombre: string; etapa: Etapa; objetivo: string; pieza: string; canal: string; importe: number; cuota: number; creada: string; historial: { etapa: Etapa; fecha: string }[]; siguiente: string; fechaSiguiente: string; notas: string }
/** Los números de una semana que las redes no dan por pieza. */
export interface Semana { id: string; seguidores: number | null; altas: number | null; bajas: number | null; visitas: number | null }
export const CANALES = ["LinkedIn", "Google", "Correo", "Web", "Facebook"] as const;
export type Canal = (typeof CANALES)[number];
export interface Derivado { id: string; canal: Canal; objetivo: string; pieza: string; titulo: string; asuntos: string[]; texto: string; estado: "borrador" | "aprobado" | "programado" | "publicado"; creado: string; publicado: string; enlace: string; origen: string; externo?: string; cuando?: string; destino?: string }
export interface Embudo {
  etapas: { etapa: Etapa; ahora: number; llegaron: number; paso: number | null }[]; piezas: { pieza: string; nombre: string; contactos: number; diagnosticos: number; clientes: number; importe: number }[];
  objetivos: { id: string; nombre: string; contactos: number; clientes: number; importe: number; cuota: number; piezas: number }[]; canales: { canal: string; contactos: number; clientes: number }[]; importe: number; cuota: number; abiertas: number; sinOrigen: number; vencidas: Oportunidad[]; nota: string;
}
/** Qué se empuja ahora y hasta cuándo. Al pasar la fecha, vuelve el reparto normal. */
export interface Foco { objetivo: string; hasta: string; nota: string }
export const TIPOS_SECUENCIA = ["bienvenida", "venta", "semanal", "diagnóstico", "reactivar"] as const;
export type TipoSecuencia = (typeof TIPOS_SECUENCIA)[number];
export interface PasoCorreo { dia: number; hora: string; proposito: string; asuntos: string[]; elegido: number; texto: string }
export interface Secuencia { id: string; nombre: string; tipo: TipoSecuencia; objetivo: string; entra: string; sale: string; pasos: PasoCorreo[]; estado: "borrador" | "aprobada" | "activa" | "parada"; creada: string; externo: string; revision: string[]; notas: string; enlace?: string; duda?: boolean }
export interface Colchon { dias: number; listas: number; cadencia: number; meta: number; mensaje: string }
export interface AnguloGanador { angulo: string; piezas: number; mediana: number; veces: number; ejemplos: string[]; suficiente: boolean }
export interface Resultados {
  leido: string; avisos: string[]; cobertura: string; tarjetas: { id: string; nombre: string; valor: number | null; nota: string; dato: string }[];
  piezas: Pieza[]; angulos: AnguloGanador[]; conectado: boolean; regla: string;
}
export interface Resumen {
  taller: FichaTaller[]; haciendo: FichaTaller[];
  elegir: Propuesta[]; aprobar: Pieza[]; tareas: Tarea[]; sesiones: Sesion[]; proximas: Pieza[]; trabajos: Trabajo[]; avisos: string[]; colchon: Colchon; foco: (Foco & { nombre: string }) | null; seguimientos: Oportunidad[];
}
