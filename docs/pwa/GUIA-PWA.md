# Mi Biblioteca como app en el iPhone (PWA)

Una PWA es la misma web, pero instalable: queda un ícono en la pantalla de inicio, abre a pantalla completa (sin la barra de
Safari), tiene su propia entrada en el selector de apps y arranca más rápido. **No necesita cuenta de Apple Developer, ni App
Store, ni pagar nada.**

## 1. Cómo instalarla en el iPhone

1. Abrí la dirección de la app **en Safari** (también sirve desde Chrome, Edge o Firefox en iOS 16.4 o superior).
2. Tocá **Compartir** (el cuadrado con la flecha hacia arriba).
3. Elegí **«Agregar a inicio»** (en algunos iPhone hay que deslizar la lista hacia abajo para verla).
4. **iOS 26 o superior:** dejá **activado** el interruptor **«Abrir como app»** (viene activado). Si lo apagás, queda un simple
   marcador que abre Safari.
5. Tocá **Agregar** y abrí la app desde el ícono nuevo.

iOS **no** tiene botón de «instalar» ni aviso automático: es siempre manual. Por eso la app muestra, solo en iPhone/iPad y solo
si todavía no está instalada, un cartel con estos pasos (se puede cerrar y no vuelve a aparecer).

## 2. Lo primero que tenés que saber: la sesión

**La app instalada guarda sus datos aparte de Safari.** Consecuencias:

- La primera vez tenés que **iniciar sesión de nuevo**, dentro de la app instalada. Usá **correo y contraseña**.
- **El enlace por mail no sirve para entrar a la app instalada**: se abre en Safari y la sesión queda ahí. Por eso, dentro de la
  app instalada esa opción aparece desactivada, con una explicación.
- Si borrás el ícono de inicio, se borran también los datos guardados de esa app *en el celular*: el cronómetro en curso y las
  sesiones que estaban «guardadas en el dispositivo» sin enviar. **Tus libros, lecturas y sesiones ya guardados en Supabase no se
  tocan.**

## 3. Qué funciona y qué no (sin vueltas)

| | Estado |
|---|---|
| Ícono, pantalla completa, nombre corto, pantalla de arranque | ✅ |
| Abrir la app **sin conexión** (la app se guarda en el celular) | ✅ Abre. **Pero tus datos (catálogo, lecturas) necesitan internet.** |
| Cronómetro de lectura | ✅ Si lo iniciás con conexión, sigue sin ella. Si al terminar no hay internet, la sesión queda a salvo en el celular y la enviás con «Reintentar». |
| Avisar y aplicar versiones nuevas | ✅ Aparece un cartel «Hay una versión nueva» con un botón **Actualizar**. |
| Escáner de ISBN con la cámara | ⚠️ Debería andar (iOS lo permite en apps instaladas), **pero hay que probarlo en tu iPhone**. |
| Catálogo disponible sin conexión | ❌ No incluido (ver «Próximos pasos»). |
| Notificaciones (recordatorios de lectura) | ❌ No incluidas. iOS las permite en apps instaladas (16.4+), pero requieren un servidor que las envíe. |
| Sincronización en segundo plano | ❌ iOS no la ofrece a las PWA. |
| Publicar en el App Store | ❌ Una PWA no se publica ahí (y no hace falta para instalarla). |

## 4. Cómo se actualiza

Al desplegar una versión nueva, la app instalada la descarga sola en segundo plano y muestra **«Hay una versión nueva» →
Actualizar**. La versión nueva **no se aplica sola** (podría interrumpir algo que estés escribiendo). En el iPhone la app suele
quedar en segundo plano en vez de cerrarse, por eso al volver a ella se revisa si hay novedades (como máximo una vez por hora).
Para forzarlo: cerrala del todo (deslizá hacia arriba en el selector de apps) y abrila de nuevo.

## 5. Vercel (tu hosting)

Se agregó `vercel.json` a la raíz del proyecto. Hace dos cosas:

- **Cualquier ruta abre la app** (`/lecturas`, `/libro/…`). Vercel lo exige para las apps de Vite con rutas propias: sin esta
  regla, **recargar o abrir directamente una dirección que no sea `/` da error 404**. Si hoy ya te funcionaba (por ejemplo porque
  lo configuraste en el panel de Vercel), dejá el archivo igual: es inofensivo y garantiza que siga funcionando.
  Los archivos que faltan en `/assets/` se dejan dar 404 a propósito (devolver la página en su lugar causa errores confusos).
- **Encabezados correctos:** `sw.js` nunca queda guardado (así las versiones nuevas llegan), los archivos con hash se guardan un año
  y el manifiesto lleva su tipo de contenido.

Además, tené en cuenta:

- **HTTPS:** Vercel lo da automáticamente. ✔️
- **Probá la instalación en el dominio de PRODUCCIÓN**, no en una URL de «preview». Las previews suelen estar protegidas con el
  login de Vercel y eso puede impedir que el navegador lea el manifiesto o el service worker.
- **Elegí el dominio definitivo ANTES de instalar la app en tu celular.** Para iOS, la app instalada «es» esa dirección: si después
  pasás de `algo.vercel.app` a un dominio propio, hay que instalarla de nuevo (y volver a iniciar sesión). Tampoco cambies el `id` del
  manifiesto en `vite.config.js`.
- **Variables de entorno:** `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` tienen que estar cargadas en el proyecto de Vercel (como hoy).
- **Node:** el build necesita Node 20 o superior (queda declarado en `package.json`). Si el despliegue falla con un mensaje sobre la
  versión de Node, en el proyecto de Vercel → *Settings → General* elegí *Node.js Version* 20.x o superior.
- **Supabase → Authentication → URL Configuration:** el dominio de producción tiene que figurar como *Site URL* / *Redirect URL*
  (ya lo necesitás para los mails de confirmación).

**Cómo comprobar el despliegue** (cambiá `TU-DOMINIO`):

```bash
curl -sI https://TU-DOMINIO/lecturas        | head -1                 # tiene que decir 200 (no 404)
curl -sI https://TU-DOMINIO/sw.js           | grep -iE 'content-type|cache-control'   # javascript y max-age=0, must-revalidate
curl -sI https://TU-DOMINIO/manifest.webmanifest | grep -i content-type  # application/manifest+json
```

Si `sw.js` dijera `text/html`, significaría que la regla de rutas lo está tapando con la página principal (no debería: Vercel sirve primero
los archivos que existen). En ese caso avisame y ajusto la regla.

## 6. Qué probar en tu iPhone (lista corta)

- [ ] **Antes de nada (en la compu o el celu):** abrí directamente `TU-DOMINIO/lecturas` y recargá: tiene que abrir la app, no un error 404.
- [ ] Se instala, el ícono (libro abierto) y el nombre «Biblioteca» se ven bien en la pantalla de inicio.
- [ ] Abre a pantalla completa, sin barra de Safari; la barra de estado (hora, batería) se lee y no tapa el contenido.
- [ ] Aparece el cartel de instalación en Safari y **no** aparece una vez instalada.
- [ ] Iniciás sesión con contraseña en la app instalada y **sigue iniciada** al cerrarla y volver a abrirla (probá también al día siguiente).
- [ ] En la pantalla de ingreso de la app instalada, «Recibir un enlace por email» está desactivado y lo explica.
- [ ] **Escáner de ISBN**: pide permiso de cámara y lee un código.
- [ ] **Cronómetro**: iniciarlo, bloquear la pantalla 2–3 minutos, volver: el tiempo es el real.
- [ ] **Modo avión**: abrir la app (abre), ver el aviso de que no hay conexión; con el cronómetro en marcha, finalizar → «guardar en este dispositivo» → desactivar modo avión → «Reintentar».
- [ ] **Actualización**: después de desplegar un cambio, abrir la app → aparece «Hay una versión nueva» → Actualizar.
- [ ] Teclado y campos de texto: no se hace zoom y el botón Guardar no queda tapado.
- [ ] Tocar un enlace externo (por ejemplo una ficha de Google Books): abre y se puede volver a la app.
- [ ] Girar el celular y usar el selector de apps: la app se comporta bien.

Si algo falla: captura de pantalla + qué hacías. Si es un error en pantalla, también el texto.

## 7. Si algo sale mal: desactivar la PWA

- **Quitarla de un celular:** mantené apretado el ícono → «Eliminar app». Instalar de nuevo es repetir la sección 1.
- **Quitar el service worker de todos los dispositivos:** en `vite.config.js` descomentá `selfDestroying: true`, desplegá, y
  esperá a que los celulares abran la app una vez (se desregistra solo). Después podés volver a quitar esa línea.

## 8. Cambiar el ícono

El dibujo está en `scripts/generar-iconos.mjs` (un libro abierto en los colores de la app). Editalo y regenerá todos los tamaños:

```bash
npm install --no-save sharp
node scripts/generar-iconos.mjs
```

Los PNG quedan en `public/` y se guardan en el repositorio: `npm run build` no necesita `sharp`. En iOS el ícono es siempre un
cuadrado (el sistema le redondea las esquinas): no pongas transparencia ni esquinas redondeadas propias.

## 9. Cómo se verificó (y qué no)

- **Automático:** 10 pruebas sobre el build real (manifiesto, medidas de cada ícono, etiquetas de iPhone, que el service worker
  guarde **toda** la app incluidas las páginas bajo demanda, que **no** guarde datos de Supabase, que las versiones nuevas no se
  apliquen solas), 4 de detección de iPhone/iPad/navegadores embebidos, y 6 de interfaz (cartel de instalar, cartel de
  actualizar, pantalla de ingreso con la app instalada). Se comprobó que fallan si se rompe cada garantía.
- **No probado:** instalación y uso en un iPhone real, ni el escáner con la cámara en modo instalado. Es lo que cubre la lista de la sección 6.

## 10. Próximos pasos posibles

1. **Catálogo sin conexión** (solo lectura): útil en una librería para chequear si ya tenés un libro. Implica guardar una copia
   local de tus datos y mostrarla cuando no hay internet.
2. **Mantener la pantalla encendida** mientras corre el cronómetro (iOS lo permite en apps instaladas desde la 18.4).
3. **Recordatorio diario de lectura** por notificación (requiere un servidor de notificaciones).
4. **Ingreso con código de 6 dígitos** por mail, para poder entrar sin contraseña dentro de la app instalada (requiere cambiar la
   plantilla de mail en Supabase).
5. Barra de estado translúcida para un aspecto más «nativo» (requiere ajustar los márgenes y verlo en el celular).
