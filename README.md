# Life OS de contenido

App para llevar el contenido de tu negocio desde tu ordenador: ideas, guiones, vídeos, calendario, correo y ventas. Los agentes proponen; tú decides. Nada se publica, se envía ni se paga sin tu confirmación.

Hecha por Félix García para la comunidad de Imperio Agéntico, a partir del esquema de Life OS que enseña Carlos Domínguez.

> **Segunda versión (2026-12-24), sin soporte garantizado.** La uso en Windows 11. No está probada en Mac ni en Linux. La conexión con Zernio, Upload-Post y MailerLite está escrita, pero todavía no se ha probado con cuentas reales.

## Cómo se trabaja: el Taller

Cada pieza tiene una sola ficha y va por siete pasos: idea, guion, nota del revisor, método, vídeo, revisión y publicar. La ficha dice quién la tiene, qué recibió y qué te toca a ti.

- **Eliges cómo se hace cada una:** animación con tu marca, un estilo de Flick, diapositivas, tu grabación editada, vídeo con IA de pago o un archivo que ya tengas. Ves el coste y el tiempo antes de empezar.
- **El guion que apruebas llega tal cual** a la animación y a Flick, palabra por palabra.
- **Puedes cambiar de opinión:** otro método, otro gancho o volver a una versión anterior, sin empezar de cero.
- **Lo gastado y lo publicado, siempre con tu permiso.** Sin cuentas conectadas también acabas: la publicas con el móvil y apuntas las cifras.

## Qué necesitas

| Qué | Para qué | Obligatorio |
|---|---|---|
| Windows 11 y [Node 24](https://nodejs.org) | Abrir la app | Sí |
| [Claude Code](https://claude.com/claude-code) con tu plan | Los agentes | Sí |
| **Forge Studio Pro**, de Carlos Domínguez | Fabricar vídeos y carruseles, y transcribir | Para producir. **[Cómpralo en su web](https://forge.lafragua.dev/comprar/)** |
| **Flick Faceless**, de Jeff Zambrano | Más reels sin cara y mejor voz de prueba | No. **[Cómpralo en su web](https://jeffzambrano.com/es/faceless-reels/#pricing)** |
| FFmpeg | Cortar y mezclar | Para producir |
| yt-dlp | Medir cuentas de TikTok y YouTube | No |
| Zernio, Upload-Post, MailerLite | Publicar y enviar correos | No |

Este repositorio **no incluye** Forge, Flick ni ningún archivo suyo. La app usa los que tú tengas instalados, con tu licencia.

## Los dos complementos que la hacen potente

**[Forge Studio Pro](https://forge.lafragua.dev/comprar/), de Carlos Domínguez.** Es el estudio que fabrica las piezas: reels, carruseles, vídeos explicativos, presentaciones y edición de tus grabaciones, con tu marca y tu voz. Sin él, la app planifica y escribe, pero no produce. Si eres del Club Anual de [Imperio Agéntico](https://www.skool.com/imperio), no lo compres sin mirar antes [si ya lo tienes incluido](https://forge.lafragua.dev/).

**[Flick Faceless](https://jeffzambrano.com/es/faceless-reels/#pricing), de Jeff Zambrano.** Reels sin salir en cámara, hechos en tu ordenador. La versión 2.0.0 trae 288 estilos: 207 van sin tarjeta gráfica y 81 la usan. Si lo tienes instalado, la app añade un apartado para usarlo y su voz de prueba. Los que usan gráfica aparecen al marcar «Tengo tarjeta gráfica»; esos no los he podido probar. Mira en su web qué incluye cada nivel y qué ordenador pide.

Los precios y las condiciones los ponen ellos.

## Instalarla con Claude Code

Abre Claude Code en la carpeta donde guardes tus proyectos y pega esto:

```text
Instala https://github.com/FelixGFdz/life-os-contenido en este ordenador siguiendo su README.
Después ejecuta npm run preparar, dime qué me falta y pregúntame los datos de mi negocio
para rellenar negocio.yaml y publico.md. No me pidas claves por el chat.
```

## Instalarla a mano

1. Descarga el código: botón **Code → Download ZIP**, y descomprímelo. O, si usas git:

   ```powershell
   git clone https://github.com/FelixGFdz/life-os-contenido.git
   ```

2. Abre PowerShell dentro de la carpeta e instala lo necesario:

   ```powershell
   npm install
   ```

3. Crea tu configuración. También te dice qué falta:

   ```powershell
   npm run preparar
   ```

4. Abre `negocio.yaml` con el bloc de notas y cuenta tu negocio. En `publico.md`, describe a tu cliente. Si Forge o Flick no están en tu carpeta de usuario, pon su ruta en `carpetas`.

5. Prepara las pantallas:

   ```powershell
   npm run build
   ```

6. Crea el acceso directo **Life OS** en el escritorio y ábrelo:

   ```powershell
   powershell -ExecutionPolicy Bypass -File scripts\acceso.ps1
   ```

7. Dentro de la app, entra en **Conexiones** para ver qué falta y en **Embudo → Objetivos y foco** para poner lo que vendes. Los objetivos que trae son de ejemplo.

Cómo se usa cada semana: [GUIA.md](GUIA.md).

## Actualizarla

Tu configuración, tus notas y tus claves no se tocan. Con git, dentro de la carpeta:

```powershell
git pull; npm install; npm run build
```

Después, abre la app con el icono: se reinicia sola si hay versión nueva.

Si la descargaste en ZIP, descomprime la nueva en otra carpeta, copia a ella `negocio.yaml`, `publico.md`, `.env` y `boveda/`, y repite los pasos 2, 5 y 6 de la instalación.

Con Flick instalado, esto saca una foto de cada estilo para elegir viendo. Tarda: mejor de noche.

```powershell
npx tsx scripts/muestras-flick.ts
```

## Hacerla tuya

| Quiero cambiar | Dónde |
|---|---|
| Nombre, público, tono, palabras prohibidas, garantía | `negocio.yaml` y `publico.md` |
| Cómo trabaja un agente | `agentes/`, un archivo de texto por agente |
| Colores y letra de los vídeos | La marca de Forge Studio Pro |
| Colores de la app | `web/src/estilos.css` |

## Tus datos

- `negocio.yaml`, `publico.md`, `boveda/` y `.env` se quedan en tu ordenador: git no los sube.
- Lo que leen los agentes pasa por Claude con tu cuenta. Los servicios que conectes reciben lo que les mandes.
- Las claves van solo en `.env`. No las pegues en un chat ni en una incidencia de GitHub.
- La app solo se abre en tu ordenador, salvo que actives el acceso desde el móvil.
- Si envías correos, hazlo solo a quien te haya dado permiso. Revisa los avisos legales de tus formularios: los que genera la app son un punto de partida.

## Licencia

El código es [MIT](LICENSE): puedes usarlo, cambiarlo y compartirlo, también en trabajos de pago, si conservas el aviso de autoría. La licencia no cubre Forge Studio Pro, Flick Faceless ni los demás programas, que tienen las suyas. No es un producto oficial de Carlos Domínguez ni de Jeff Zambrano.
