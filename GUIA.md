# Guía del Life OS

Se abre con el acceso directo **Life OS** del escritorio. La app queda trabajando en segundo plano aunque cierres la ventana.

## Tu semana

1. **Competencia → Leer cuentas** y después **Sacar ideas**. También **Buscar novedades** oficiales.
2. Si has grabado algo, súbelo en **Momentos** y pulsa **Buscar momentos**.
3. **Contenido → Selector → Preparar una semana.** El estratega propone; tú eliges ángulo, nivel y variantes, y aceptas.
4. **Contenido → Biblioteca → Producir.** El productor reparte los encargos en Forge, todos a 0 €.
5. Cuando aparezcan en **Hoy**, mira cada pieza y apruébala, o pide que se corrija solo una parte.
6. **Proponer fechas**, revisa y confirma día y hora.
7. **Programar en la red.** Es lo único que publica, y siempre pregunta antes.
8. A la semana, **Resultados**: qué repetir. El estratega lo tiene en cuenta en la siguiente.

## Qué hace cada estado

| Estado | Significa | Quién lo cambia |
|---|---|---|
| Borrador | Falta fabricarla | La app |
| En producción | Forge o Flick están en ello | La app |
| Por aprobar | Lista para que la mires | La app |
| Aprobada | Te vale | Tú |
| Confirmada | Tiene día, hora, texto y destino | Tú |
| Programada | Está en Zernio o en Upload-Post | Tú |
| Publicada | Ha salido | La red, o tú si lo compruebas |

Si cambias el texto o el archivo de una pieza aprobada, vuelve a «por aprobar».

## Embudo, canales y correo

1. **Embudo → Objetivos y foco.** Di qué empujas ahora y hasta cuándo. Cambia lo que proponen el estratega, el redactor y las peticiones. Al pasar la fecha vuelve el reparto normal.
2. **Embudo → Oportunidad.** Apunta a quien te escriba y qué pieza le trajo. Así sabes qué contenido vende. Se queda en este ordenador.
3. **Embudo → Responder.** Pega un comentario o un mensaje y te prepara la respuesta. La envías tú.
4. **Canales.** De una pieza salen los textos de LinkedIn, Google, la web y Facebook. Los apruebas, los publicas tú y pegas el enlace.
5. **Competencia → La calle.** Al salir de una visita, graba qué te han dicho. Salen ideas sin nombres.
6. **Captación → Hacer la página.** Página del recurso, con su casilla de consentimiento, lista para subir a tu web.
7. **Correo → Secuencias.** Quien entra en el grupo recibe los correos solo. Orden: escribir, leer, aprobar, activar.
8. **Correo → Correo semanal.** Elige objetivo, lee, aprueba, elige el grupo y prográmalo.

Lo que tienes que saber del correo:

- Nada se envía sin aprobarlo y confirmarlo.
- Cambiar un texto aprobado, o el enlace del objetivo, lo devuelve a borrador.
- Cada secuencia tiene su grupo en MailerLite. El formulario se conecta a ese grupo; su nombre sale al abrir la secuencia.
- La app no saca a nadie de una secuencia. Si alguien acepta tu petición, quítalo tú del grupo en MailerLite.
- Si algo se corta a medias, la app dice «no sé si…» y no lo repite. Lo miras en MailerLite y se lo dices.

## Dinero

- Lo que gasta créditos lleva la etiqueta en amarillo y pide una casilla de confirmación. Repetirlo la vuelve a pedir.
- En los trabajos de 0 € la app tapa las claves de pago, así que no pueden gastar por error.
- Los agentes usan tu plan de Claude. Si se agota, el trabajo queda «en espera» y sigue solo.

## Dónde está todo

| Qué | Dónde |
|---|---|
| Notas: series, piezas, tareas, guiones | `boveda/`. Se puede abrir con Obsidian |
| Vídeos y carruseles | La carpeta `contenido` de `negocio.yaml`. Si está vacía, `Life-OS-Contenido` en tu carpeta de usuario |
| Carpeta de cada serie, con `calendario.md` y `plan.json` | `serie-…\entrega`, dentro de tu carpeta de contenido |
| Registros y archivos de trabajo | `_life-os`, dentro de tu carpeta de contenido |
| Instrucciones de los agentes | `agentes/`. Un archivo por agente, se cambian con el bloc de notas |

En Obsidian, escribe lo tuyo debajo de un título **Mis notas** de segundo nivel (`## Mis notas`): la app lo respeta. El resto de la nota lo rehace ella.

## Que otras sesiones anoten su avance

Desde cualquier sesión de Claude o Codex, en la carpeta de la app:

```powershell
npm run anotar -- etapa redes "Grabada la primera charla" "Elegir la semana"
```

También `decision` y `tarea`, con la misma forma.

## Si algo falla

- **No abre:** mira `.registros\servidor.err.log`, en la carpeta de la app.
- **Un trabajo falla:** ábrelo, lee el registro y pulsa Repetir. Los pasos hechos no se repiten.
- **Los agentes esperan:** Conexiones dice si hay que volver a entrar en Claude.
- **Comprobarlo todo:** `npm run verificar`. Tarda unos minutos y no toca tus datos.
