// Comprueba que el BUILD de producción genera una PWA bien formada: manifiesto, íconos con las
// medidas declaradas, etiquetas para iOS, y un service worker que guarda toda la app (incluidas
// las páginas que cargan bajo demanda) pero NUNCA los datos de Supabase.
// No reemplaza probarla en un iPhone real: ver docs/pwa/GUIA-PWA.md.
import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'biblioteca-pwa-'))

test.before(() => {
  execFileSync(process.execPath, [path.join(raiz, 'node_modules/vite/bin/vite.js'), 'build', '--outDir', dist, '--emptyOutDir', '--logLevel', 'error'], {
    cwd: raiz,
    env: { ...process.env, VITE_SUPABASE_URL: 'https://x.supabase.co', VITE_SUPABASE_ANON_KEY: 'x' },
    stdio: 'pipe',
  })
})
test.after(() => fs.rmSync(dist, { recursive: true, force: true }))

const leer = (archivo) => fs.readFileSync(path.join(dist, archivo), 'utf8')
function dimensionesPNG(archivo) {
  const b = fs.readFileSync(path.join(dist, archivo))
  assert.equal(b.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', `${archivo} es un PNG`)
  return `${b.readUInt32BE(16)}x${b.readUInt32BE(20)}`
}

test('manifiesto: identidad, modo app y colores', () => {
  const m = JSON.parse(leer('manifest.webmanifest'))
  assert.equal(m.name, 'Mi Biblioteca')
  assert.ok(m.short_name && m.short_name.length <= 12, 'nombre corto que entra bajo el ícono')
  assert.equal(m.display, 'standalone')
  assert.equal(m.start_url, '/')
  assert.equal(m.scope, '/')
  assert.equal(m.id, '/')
  assert.equal(m.lang, 'es')
  assert.match(m.theme_color, /^#[0-9a-f]{6}$/i)
  assert.match(m.background_color, /^#[0-9a-f]{6}$/i)
})

test('íconos: existen y miden lo que dice el manifiesto (192 y 512, y uno «maskable»)', () => {
  const m = JSON.parse(leer('manifest.webmanifest'))
  for (const icono of m.icons) {
    assert.equal(dimensionesPNG(icono.src), icono.sizes, `${icono.src} debería medir ${icono.sizes}`)
  }
  const tiene = (tam, uso) => m.icons.some((i) => i.sizes === tam && i.purpose === uso)
  assert.ok(tiene('192x192', 'any') && tiene('512x512', 'any'), 'íconos normales')
  assert.ok(tiene('512x512', 'maskable'), 'ícono maskable (Android)')
  assert.equal(dimensionesPNG('apple-touch-icon.png'), '180x180', 'ícono de iOS: 180×180')
  assert.ok(fs.existsSync(path.join(dist, 'favicon.svg')))
})

test('index.html: manifiesto y etiquetas para iPhone', () => {
  const html = leer('index.html')
  assert.match(html, /<link rel="manifest" href="\/manifest\.webmanifest"/)
  assert.match(html, /name="apple-mobile-web-app-capable" content="yes"/)
  assert.match(html, /name="apple-mobile-web-app-title" content="Biblioteca"/)
  assert.match(html, /name="apple-mobile-web-app-status-bar-style" content="default"/)
  assert.match(html, /rel="apple-touch-icon" href="\/apple-touch-icon\.png"/)
  assert.match(html, /name="theme-color" content="#2f5d62"/)
  assert.doesNotMatch(html, /viewport-fit=cover/, 'sin cover: el contenido respeta la barra de estado y el borde inferior del iPhone')
})

test('service worker: guarda TODA la app para abrirla sin conexión, incluidas las páginas bajo demanda', () => {
  const sw = leer('sw.js')
  assert.ok(sw.includes('index.html'), 'la página de arranque está en la caché')
  const emitidos = fs.readdirSync(path.join(dist, 'assets')).filter((f) => /\.(js|css)$/.test(f))
  assert.ok(emitidos.some((f) => f.startsWith('ReadingTracker-')), 'el Reading Tracker se genera como archivo aparte')
  const faltan = emitidos.filter((f) => !sw.includes(f))
  assert.deepEqual(faltan, [], 'todo JS/CSS compilado debe estar en la caché')
  assert.ok(sw.includes('NavigationRoute') && sw.includes('createHandlerBoundToURL("index.html")'), 'cualquier ruta (ej. /lecturas/…) abre la app sin conexión')
})

test('service worker: los DATOS no se cachean (solo la app y las tipografías)', () => {
  // Se ignoran los NOMBRES de archivo de la lista de precarga (p. ej. assets/supabase-AbC123.js = la librería, que sí se guarda);
  // lo que no puede aparecer es ninguna regla que mencione el servicio de datos.
  const sw = leer('sw.js').replace(/assets\/[A-Za-z0-9._-]+\.(js|css)/g, '')
  assert.ok(!/supabase/i.test(sw), 'ninguna regla menciona Supabase')
  assert.ok(!sw.includes('/rest/v1') && !sw.includes('/auth/v1'))
  const hosts = [...sw.matchAll(/https:\\?\/\\?\/([a-z0-9.\\-]+)/gi)].map((m) => m[1].replace(/\\/g, ''))
  assert.deepEqual([...new Set(hosts)].sort(), ['fonts.googleapis.com', 'fonts.gstatic.com'], 'solo tipografías de Google se guardan en ejecución')
})

test('service worker: la versión nueva NO se aplica sola (espera a que la persona toque «Actualizar»)', () => {
  const sw = leer('sw.js')
  assert.ok(sw.includes('SKIP_WAITING'), 'se activa recién cuando la app se lo pide')
  const llamadas = sw.match(/skipWaiting\(\)/g) ?? []
  assert.equal(llamadas.length, 1)
  assert.match(sw, /SKIP_WAITING"[^;]{0,60}skipWaiting\(\)/, 'esa única llamada está dentro del mensaje de «Actualizar»')
  assert.ok(sw.includes('cleanupOutdatedCaches'), 'se limpian las cachés de versiones viejas')
})

test('vercel.json: cualquier ruta abre la app (sin esto, recargar /lecturas da 404), salvo /assets, y los encabezados de la PWA', () => {
  const v = JSON.parse(fs.readFileSync(path.join(raiz, 'vercel.json'), 'utf8'))
  const regla = v.rewrites.find((r) => r.destination === '/index.html')
  assert.ok(regla, 'hay un rewrite a /index.html')
  // Vercel usa la sintaxis de path-to-regexp; para esta regla alcanza con tratarla como expresión regular.
  const coincide = (ruta) => new RegExp(`^${regla.source}$`).test(ruta)
  for (const ruta of ['/', '/lecturas', '/lecturas/3f2a', '/libro/abc/editar', '/estadisticas']) assert.ok(coincide(ruta), `${ruta} abre la app`)
  for (const ruta of ['/assets/index-abc.js', '/assets/ReadingTracker-x.js']) assert.ok(!coincide(ruta), `${ruta} no debe devolver la página (un archivo que falta tiene que dar 404, no HTML)`)
  const cabecera = (fuente, clave) => v.headers.find((h) => h.source === fuente)?.headers.find((c) => c.key === clave)?.value
  assert.match(cabecera('/sw.js', 'Cache-Control'), /max-age=0/, 'el service worker nunca queda en caché: así las actualizaciones llegan')
  assert.match(cabecera('/assets/(.*)', 'Cache-Control'), /immutable/, 'los archivos con hash se guardan un año')
  assert.equal(cabecera('/manifest.webmanifest', 'Content-Type'), 'application/manifest+json')
})
