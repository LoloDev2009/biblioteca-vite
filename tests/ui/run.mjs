// Prueba de interfaz del Reading Tracker, SIN navegador: monta las páginas en un
// DOM simulado (jsdom) contra una base de datos falsa en memoria y recorre los
// flujos reales (sesión manual, cronómetro, perfiles, objetivo, detalle…).
//
// Requisitos (una sola vez, no modifica package.json):   npm install --no-save jsdom
// Uso:                                                   node tests/ui/run.mjs [zona-horaria]
//
// No toca Supabase: reemplaza lib/seguimiento, perfiles, libros y lecturas por
// los mocks de ./mocks. La lógica SQL real se prueba aparte (docs/reading-tracker/pruebas-sql).
import { build } from 'esbuild'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import fs from 'node:fs'

const aqui = path.dirname(fileURLToPath(import.meta.url))
const raiz = path.resolve(aqui, '../..')
const mocks = path.join(aqui, 'mocks')
const salida = path.join(raiz, 'node_modules/.cache/tracker-ui-tests/ui.test.mjs')
fs.mkdirSync(path.dirname(salida), { recursive: true })

// Módulos que hablan con Supabase: se reemplazan por mocks. Lo que el mock no define se
// genera automáticamente como función vacía (devuelve []), leyendo los nombres exportados
// del módulo real, para poder montar la aplicación completa sin tener que escribir todo.
const MODULOS = ['seguimiento', 'perfiles', 'libros', 'lecturas', 'prestamos', 'wishlist', 'tags', 'admin', 'auth', 'googleBooks', 'openLibrary', 'supabase']
const nombresExportados = (texto) => [...texto.matchAll(/export\s+(?:async\s+)?(?:function|const|let)\s+([A-Za-z0-9_$]+)/g)].map((m) => m[1])

const plugin = {
  name: 'mocks',
  setup(b) {
    b.onResolve({ filter: new RegExp(`(^|/)(${MODULOS.join('|')})(\\.js)?$`) }, (args) => {
      if (!args.importer.includes('/src/')) return null
      if (!/^\.{1,2}\//.test(args.path)) return null
      return { path: args.path.replace(/^.*\//, '').replace(/\.js$/, ''), namespace: 'mock' }
    })
    b.onResolve({ filter: /^virtual:pwa-register$/ }, () => ({ path: path.join(mocks, 'pwa-register.js') }))
    b.onResolve({ filter: /context\/AuthContext(\.jsx)?$/ }, () => ({ path: path.join(mocks, 'AuthContext.jsx') }))
    b.onLoad({ filter: /.*/, namespace: 'mock' }, (args) => {
      const nombre = args.path
      const real = fs.readFileSync(path.join(raiz, 'src/lib', `${nombre}.js`), 'utf8')
      const archivoMock = path.join(mocks, `${nombre}.js`)
      const mock = fs.existsSync(archivoMock) ? fs.readFileSync(archivoMock, 'utf8') : ''
      const yaDefinidos = new Set(nombresExportados(mock))
      const faltantes = nombresExportados(real).filter((n) => !yaDefinidos.has(n))
      const relleno = faltantes.map((n) => `export const ${n} = async () => []`).join('\n')
      return { contents: `${mock}\n${relleno}\n`, loader: 'js', resolveDir: mocks }
    })
  },
}

await build({
  // setup.js va primero: define window/document ANTES de que se cargue React.
  stdin: { contents: "import './setup.js'\nimport './ui.test.jsx'", resolveDir: aqui, loader: 'js' },
  bundle: true, platform: 'node', format: 'esm', jsx: 'automatic', loader: { '.jsx': 'jsx', '.css': 'empty' },
  outfile: salida, plugins: [plugin], logLevel: 'warning', external: ['node:*', 'jsdom'],
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
})

const r = spawnSync('node', ['--test', '--test-force-exit', '--test-timeout=60000', salida], {
  encoding: 'utf8',
  env: { ...process.env, TZ: process.argv[2] ?? 'America/Argentina/Buenos_Aires' },
})
const texto = r.stdout + r.stderr
console.log(texto.split('\n').filter((l) => /^(not ok|ok|# (tests|pass|fail))|^\s+error:|Tiempo agotado|No apareci|Sigue apareciendo|^\s+--- pantalla|^\s{4,}\S/.test(l) && l.length < 600).slice(0, 80).join('\n'))
process.exit(r.status ?? 1)
