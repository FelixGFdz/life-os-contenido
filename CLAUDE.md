# Life OS de contenido

App local (Node 24, TypeScript, React) para llevar el contenido de un negocio. Se instala siguiendo `README.md` y se usa según `GUIA.md`.

- Los datos del negocio están en `negocio.yaml` y `publico.md`. Si no existen, ejecuta `npm run preparar`. No escribas datos de nadie en el código: usa `N`, de `server/negocio.ts`, o las marcas `{{…}}` en `agentes/`.
- Las claves las escribe la persona en `.env`. No las leas, no las pidas por el chat y no las copies a ningún archivo.
- Forge Studio Pro y Flick Faceless son de otros autores y se consiguen aparte (enlaces en `README.md`). Se llaman desde fuera: no copies aquí sus archivos ni los modifiques.
- Nada se publica, se envía ni se paga sin confirmación en la app. No quites esas comprobaciones.
- Comprueba los cambios con `npm run tipos` y `npm test`. `npm run verificar` prueba además las pantallas; el recorrido completo necesita Forge.
- Si falta un dato, di «sin datos». No lo inventes.
