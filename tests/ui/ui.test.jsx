import './setup.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRoot } from 'react-dom/client'
import { act } from 'react-dom/test-utils'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import ReadingTracker from '../../src/pages/ReadingTracker.jsx'
import DetalleLectura from '../../src/pages/DetalleLectura.jsx'
import App from '../../src/App.jsx'
import LecturasLibro from '../../src/components/LecturasLibro.jsx'
import Delta from '../../src/components/tracker/Delta.jsx'
import AvisosPWA from '../../src/components/AvisosPWA.jsx'
import Login from '../../src/pages/Login.jsx'
import { iniciarPWA } from '../../src/pwa/registro.js'
import { formatearDuracion } from '../../src/lib/trackerFormato.js'
import { hoy, llamadas, reiniciar, falla, perfiles as perfilesDb, lecturas as lecturasDb } from './mocks/db.js'
import { sumarDias } from '../../src/lib/fechas.js'

const origErr = console.error
console.error = (...a) => { if (String(a[0]).includes('not wrapped in act') || String(a[0]).includes('ReactDOMTestUtils.act')) return; origErr(...a) }

// ---- reloj controlable (para el cronómetro) ----
const ahoraReal = Date.now.bind(Date)
let desfase = 0
Date.now = () => ahoraReal() + desfase
const avanzarMin = async (min) => {
  desfase += min * 60000
  await act(async () => { document.dispatchEvent(new window.Event('visibilitychange')) })
}

// ---- helpers de DOM ----
let montado = null
async function montar(ruta) {
  const cont = document.createElement('div')
  document.body.appendChild(cont)
  const root = createRoot(cont)
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={[ruta]}>
        <Routes>
          <Route path="/lecturas" element={<ReadingTracker />} />
          <Route path="/lecturas/:id" element={<DetalleLectura />} />
          <Route path="/perfiles" element={<div>PERFILES</div>} />
        </Routes>
      </MemoryRouter>
    )
  })
  montado = { root, cont }
}
async function desmontar() {
  if (!montado) return
  await act(async () => montado.root.unmount())
  montado.cont.remove()
  montado = null
}
const txt = () => document.body.textContent.replace(/\s+/g, ' ')
async function esperar(cond, desc = '', ms = 3000) {
  const limite = ahoraReal() + ms
  for (;;) {
    let v
    try { v = cond() } catch { v = false }
    if (v) return v
    if (ahoraReal() > limite) throw new Error(`Tiempo agotado esperando: ${desc || cond}\n--- pantalla ---\n${txt().slice(0, 1500)}`)
    await act(async () => { await new Promise((r) => setTimeout(r, 15)) })
  }
}
async function esperarTexto(t, ms = 3000) {
  const limite = ahoraReal() + ms
  for (;;) {
    if (txt().includes(t)) return
    if (ahoraReal() > limite) throw new Error(`No apareció «${t}».\n--- pantalla ---\n${txt().slice(0, 1800)}`)
    await act(async () => { await new Promise((r) => setTimeout(r, 15)) })
  }
}
async function esperarSinTexto(t, ms = 3000) {
  const limite = ahoraReal() + ms
  for (;;) {
    if (!txt().includes(t)) return
    if (ahoraReal() > limite) throw new Error(`Sigue apareciendo «${t}».`)
    await act(async () => { await new Promise((r) => setTimeout(r, 15)) })
  }
}
const botones = () => [...document.querySelectorAll('button')]
const boton = (t, dentro = document) => [...dentro.querySelectorAll('button')].find((b) => b.textContent.includes(t))
async function click(el) {
  assert.ok(el, 'el botón existe')
  await act(async () => { el.click() })
}
async function escribir(el, valor) {
  assert.ok(el, 'el campo existe')
  const proto = el.tagName === 'SELECT' ? window.HTMLSelectElement.prototype : el.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, String(valor))
    el.dispatchEvent(new window.Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }))
  })
}
function campo(etiqueta, dentro = document) {
  const l = [...dentro.querySelectorAll('label, fieldset')].find((x) => x.textContent.includes(etiqueta))
  assert.ok(l, `existe el campo «${etiqueta}»`)
  return l.querySelector('input, select, textarea')
}
const modal = () => document.querySelector('.modal-caja')
const llamadasA = (n) => llamadas.filter((c) => c.nombre === n)

async function reiniciarTodo() {
  await desmontar()
  localStorage.clear()
  document.dispatchEvent(new window.Event('visibilitychange'))
  window.dispatchEvent(new window.StorageEvent('storage', { key: null })) // el almacén singleton relee el almacenamiento
  desfase = 0
  reiniciar()
}
test.beforeEach(reiniciarTodo)
test.after(desmontar)

// =========================================================================
test('Dashboard: muestra SOLO los datos del perfil elegido, con cifras correctas', async () => {
  await montar('/lecturas')
  await esperarTexto('Leyendo ahora')
  const t = txt()
  assert.match(t, /Dune/)
  assert.match(t, /Página 120 de 600 · 20 %/) // progreso calculado
  assert.match(t, /Página 10 · sin total de páginas cargado/) // libro sin páginas: sin porcentaje inventado
  assert.doesNotMatch(t, /Página 50 de 500/, 'no mezcla datos del otro perfil')
  // resumen: 2 sesiones (30 + 45 min), 50 págs
  assert.match(t, /1 h 15 min/)
  assert.match(t, /Libros terminados1/) // la lectura vieja
  assert.match(t, /1 sin fecha de fin/)
  assert.match(t, /Racha actual de lectura2 días/) // ayer y anteayer; hoy todavía no
  assert.match(t, /0 \/ 30 min hoy/)
  assert.match(t, /te faltan 30 min/)
  assert.match(t, /Racha de objetivos2 días/)
  assert.match(t, /Por leer \(1\)/)
  assert.ok(llamadasA('listarLecturasDePerfil').every((c) => c.args.perfilId === 'P1'))
  assert.ok(document.querySelector('.tk-cal-grid'), 'hay calendario')
})

test('Cambiar de perfil recarga todo con el perfil nuevo y no deja rastros del anterior', async () => {
  await montar('/lecturas')
  await esperarTexto('Dune')
  await escribir(document.querySelector('.tk-selector-perfil select'), 'P2')
  await esperarTexto('Página 50 de 500 · 10 %')
  assert.doesNotMatch(txt(), /Dune/)
  assert.match(txt(), /Todavía no definiste cuántos minutos/) // P2 no tiene objetivo
  const ultimas = llamadasA('listarSesionesDePerfil').at(-1)
  assert.equal(ultimas.args.perfilId, 'P2')
  assert.equal(localStorage.getItem('biblioteca:tracker-perfil'), 'P2', 'recuerda el perfil')
  // perfil sin nada: estados vacíos, nada del resto
  await escribir(document.querySelector('.tk-selector-perfil select'), 'P3')
  await esperarTexto('No estás leyendo nada ahora')
  assert.doesNotMatch(txt(), /Dune|Rayuela/)
  assert.match(txt(), /Todavía no registraste sesiones/)
})

test('Sesión manual: valida, calcula la vista previa, guarda y actualiza la tarjeta sin recargar', async () => {
  await montar('/lecturas')
  await esperarTexto('Dune')
  await click(boton('✎'))
  assert.ok(modal(), 'se abre el modal')
  assert.equal(campo('Página inicial', modal()).value, '120', 'toma la página actual del libro')

  // vacío => errores y NO se llama al servidor
  await click(boton('Guardar sesión', modal()))
  assert.match(modal().textContent, /Ingresá un número entero/)
  assert.match(modal().textContent, /al menos 1 minuto/)
  assert.equal(llamadasA('registrarSesion').length, 0)

  // más páginas que las del libro
  await escribir(campo('Página final', modal()), '601')
  await escribir(modal().querySelector('input[aria-label="Minutos"]'), '30')
  await click(boton('Guardar sesión', modal()))
  assert.match(modal().textContent, /El libro tiene 600 páginas/)
  assert.equal(llamadasA('registrarSesion').length, 0)

  await escribir(campo('Página final', modal()), '150')
  assert.match(modal().textContent, /30 páginas · 60 pág\/h/, 'vista previa en vivo')
  await click(boton('Guardar sesión', modal()))
  await esperarTexto('Página 150 de 600 · 25 %')
  assert.equal(modal(), null, 'el modal se cierra')
  const c = llamadasA('registrarSesion')[0].args
  assert.deepEqual({ l: c.lecturaId, f: c.fecha, i: c.paginaInicial, p: c.paginaFinal, d: c.duracionSegundos, o: c.origen }, { l: 'L1', f: hoy, i: 120, p: 150, d: 1800, o: 'manual' })
  // hoy ya se leyeron 30 min => objetivo cumplido y racha de 3 días
  await esperarTexto('¡Objetivo cumplido!')
  assert.match(txt(), /Racha actual de lectura3 días/)
})

test('Sesión manual en un libro sin total de páginas: ofrece cargarlo y lo guarda', async () => {
  await montar('/lecturas')
  await esperarTexto('Dune')
  const tarjeta = [...document.querySelectorAll('article')].find((a) => a.textContent.includes('Libro Sin Paginas'))
  await click(boton('+ Registrar sesión', tarjeta))
  assert.match(modal().textContent, /Total de páginas del libro/)
  await escribir(campo('Página final', modal()), '25')
  await escribir(modal().querySelector('input[aria-label="Minutos"]'), '20')
  await escribir(campo('Total de páginas del libro', modal()), '300')
  await click(boton('Guardar sesión', modal()))
  await esperar(() => llamadasA('registrarSesion').length === 1, 'sesión guardada')
  assert.deepEqual(llamadasA('guardarPaginasTotales')[0].args, { libroId: 'B2', paginas: 300 })
  await esperarTexto('Página 25 de 300 · 8 %')
})

test('Cronómetro: excluye pausas, sobrevive al cambio de pantalla y guarda la sesión exacta', async () => {
  await montar('/lecturas')
  await esperarTexto('Dune')
  const tarjeta = [...document.querySelectorAll('article')].find((a) => a.textContent.includes('Dune'))
  await click(boton('▶ Cronómetro', tarjeta))
  await esperarTexto('Leyendo…')
  assert.ok(localStorage.getItem('biblioteca:cronometro'), 'se guardó en localStorage')
  assert.ok(botones().filter((b) => b.textContent.includes('▶ Cronómetro')).every((b) => b.disabled), 'no se puede iniciar un segundo cronómetro')

  await avanzarMin(25)
  assert.match(txt(), /25:00/)
  await click(boton('⏸ Pausar'))
  await esperarTexto('Cronómetro en pausa')
  await avanzarMin(60) // una hora de pausa NO debe contar
  assert.match(txt(), /25:00/)

  // "cierro la pantalla y vuelvo": se desmonta y se vuelve a montar
  await desmontar()
  await montar('/lecturas')
  await esperarTexto('Cronómetro en pausa')
  assert.match(txt(), /25:00/, 'el tiempo sigue ahí')

  await click(boton('▶ Reanudar'))
  await avanzarMin(5)
  assert.match(txt(), /30:00/)
  await click(boton('■ Finalizar'))
  assert.match(modal().textContent, /Tiempo medido: 30:00/)
  assert.equal(campo('¿En qué página quedaste?', modal()).value, '120')
  await escribir(campo('¿En qué página quedaste?', modal()), '150')
  await escribir(campo('Notas', modal()), 'Gran capítulo')
  await click(boton('Guardar sesión', modal()))
  await esperar(() => llamadasA('registrarSesion').length === 1, 'se guardó')
  const a = llamadasA('registrarSesion')[0].args
  assert.equal(a.origen, 'cronometro')
  assert.equal(a.duracionSegundos, 1800, 'exactamente 30 min de lectura (sin la hora de pausa)')
  assert.equal(a.paginaInicial, 120)
  assert.equal(a.paginaFinal, 150)
  assert.equal(a.notas, 'Gran capítulo')
  assert.ok(a.inicioEn && a.finEn)
  await esperar(() => localStorage.getItem('biblioteca:cronometro') === null, 'cronómetro borrado recién tras guardar')
  await esperarTexto('Página 150 de 600 · 25 %')
  assert.match(txt(), /Iniciar cronómetro/)
})

test('Cronómetro: si el guardado falla NO se pierde la sesión; queda pendiente y se puede reintentar', async () => {
  await montar('/lecturas')
  await esperarTexto('Dune')
  const tarjeta = [...document.querySelectorAll('article')].find((a) => a.textContent.includes('Dune'))
  await click(boton('▶ Cronómetro', tarjeta))
  await avanzarMin(20)
  falla.registrarSesion = new TypeError('Failed to fetch') // sin conexión
  await click(boton('■ Finalizar'))
  await escribir(campo('¿En qué página quedaste?', modal()), '140')
  await click(boton('Guardar sesión', modal()))
  await esperarTexto('No pudimos comunicarnos con el servidor')
  assert.ok(localStorage.getItem('biblioteca:cronometro'), 'el cronómetro NO se borró porque no se pudo guardar')

  await click(boton('Guardar en este dispositivo', modal()))
  await esperarTexto('Tenés 1 sesión sin guardar')
  assert.equal(modal(), null)
  assert.ok(localStorage.getItem('biblioteca:sesiones-pendientes'))
  assert.equal(localStorage.getItem('biblioteca:cronometro'), null)

  falla.registrarSesion = null // vuelve la conexión
  await click(boton('Reintentar'))
  await esperarSinTexto('Tenés 1 sesión sin guardar')
  assert.equal(localStorage.getItem('biblioteca:sesiones-pendientes'), null)
  const guardadas = llamadasA('registrarSesion').filter((c) => c.args.paginaFinal === 140)
  assert.equal(guardadas.length, 2, 'un intento fallido y el reintento exitoso')
  assert.equal(guardadas.at(-1).args.duracionSegundos, 1200)
  await esperarTexto('Página 140 de 600')
})

test('Cronómetro: un rechazo del servidor (ej. página inválida) se muestra y deja corregir', async () => {
  await montar('/lecturas')
  await esperarTexto('Dune')
  const tarjeta = [...document.querySelectorAll('article')].find((a) => a.textContent.includes('Dune'))
  await click(boton('▶ Cronómetro', tarjeta))
  await avanzarMin(10)
  await click(boton('■ Finalizar'))
  await escribir(campo('¿En qué página quedaste?', modal()), '99') // menor que la inicial (120)
  await click(boton('Guardar sesión', modal()))
  assert.match(modal().textContent, /No puede ser menor que la página inicial \(120\)/)
  assert.equal(llamadasA('registrarSesion').length, 0)
  await click(boton('Seguir leyendo', modal())) // cancelar: el cronómetro queda en pausa, sin perder el tiempo
  assert.equal(modal(), null)
  await esperarTexto('Cronómetro en pausa')
  assert.match(txt(), /10:00/)
})

test('Objetivo diario: valida y guarda desde hoy', async () => {
  await montar('/lecturas')
  await esperarTexto('Objetivo diario')
  await click(boton('Cambiar'))
  await escribir(campo('Minutos de lectura por día', modal()), '0')
  await click(boton('Guardar objetivo', modal()))
  assert.match(modal().textContent, /de 1 en adelante/)
  assert.equal(llamadasA('guardarObjetivo').length, 0)
  await escribir(campo('Minutos de lectura por día', modal()), '45')
  await click(boton('Guardar objetivo', modal()))
  await esperar(() => llamadasA('guardarObjetivo').length === 1, 'guardó el objetivo')
  assert.deepEqual(llamadasA('guardarObjetivo')[0].args, { perfilId: 'P1', minutos: 45, desde: hoy })
  await esperarTexto('/ 45 min hoy')
})

test('Empezar lectura: búsqueda sin acentos, avisa si ya está terminado, y empieza uno por leer', async () => {
  await montar('/lecturas')
  await esperarTexto('Dune')
  await click(boton('+ Empezar lectura'))
  await esperarTexto('Buscá en tu biblioteca')
  await escribir(modal().querySelector('input[type="search"]'), 'clasico') // sin tilde
  assert.ok(boton('Clásico Viejo', modal()), 'encuentra «Clásico» escribiendo «clasico»')
  assert.ok(!boton('Dune', modal()))
  await click(boton('Clásico Viejo', modal()))
  assert.match(modal().textContent, /ya figura como terminado/)
  assert.equal(boton('Empezar lectura', modal()).disabled, true, 'no se puede empezar un libro terminado')

  await click(boton('Cambiar libro', modal()))
  await escribir(modal().querySelector('input[type="search"]'), 'rayuela')
  await click(boton('Rayuela', modal()))
  await escribir(campo('Formato', modal()), 'ebook')
  await click(boton('Empezar lectura', modal()))
  await esperar(() => llamadasA('iniciarLectura').length === 1, 'inició la lectura')
  assert.deepEqual(llamadasA('iniciarLectura')[0].args, { libroId: 'B3', perfilId: 'P1', estado: 'leyendo', fechaInicio: hoy, formato: 'ebook' })
  await esperarTexto('Leyendo ahora')
  await esperar(() => [...document.querySelectorAll('article')].some((a) => a.textContent.includes('Rayuela')), 'aparece la tarjeta')
})

test('Sin perfiles creados: guía a crear uno', async () => {
  // se vacía la lista de perfiles para este caso
  const { perfiles } = await import('./mocks/db.js')
  const copia = perfiles.splice(0)
  try {
    await montar('/lecturas')
    await esperarTexto('Primero creá un perfil de lectura')
    assert.match(document.body.innerHTML, /href="\/perfiles"/)
  } finally {
    perfiles.push(...copia)
  }
})

// =========================================================================
test('Detalle: cifras, progreso editable y validación contra el total de páginas', async () => {
  await montar('/lecturas/L1')
  await esperarTexto('Historial de sesiones (2)')
  const t = txt()
  assert.match(t, /Dune/)
  assert.match(t, /Página 120 de 600 · 20 %/)
  assert.match(t, /1 h 15 min/) // tiempo dedicado
  assert.match(t, /40 pág\/h/) // 50 págs en 1,25 h
  assert.match(t, /Qué capítulo/) // las notas de las sesiones aparecen en «Mis notas»
  assert.match(t, /Tiempo estimado para terminar/)

  await escribir(campo('Actualizar página actual'), '700')
  await click(boton('Guardar progreso'))
  assert.match(txt(), /El libro tiene 600 páginas/)
  assert.equal(llamadasA('actualizarProgreso').length, 0)
  await escribir(campo('Actualizar página actual'), '300')
  await click(boton('Guardar progreso'))
  await esperarTexto('Página 300 de 600 · 50 %')
  assert.deepEqual(llamadasA('actualizarProgreso')[0].args, { id: 'L1', pagina: 300 })
})

test('Detalle: terminar la lectura guarda fecha, puntuación y reseña, y se puede reabrir', async () => {
  await montar('/lecturas/L1')
  await esperarTexto('Historial de sesiones')
  await click(boton('✓ Marcar como terminado'))
  await escribir(campo('Fecha en que lo terminaste', modal()), sumarDias(hoy, 3)) // futura
  await click(boton('Marcar como terminado', modal()))
  assert.match(modal().textContent, /no puede ser futura/)
  assert.equal(llamadasA('terminarLectura').length, 0)
  await escribir(campo('Fecha en que lo terminaste', modal()), hoy)
  await escribir(campo('Puntuación', modal()), '4.5')
  await escribir(campo('Reseña', modal()), 'Genial')
  await click(boton('Marcar como terminado', modal()))
  await esperar(() => llamadasA('terminarLectura').length === 1, 'terminó')
  const a = llamadasA('terminarLectura')[0].args
  assert.deepEqual({ fechaFin: a.fechaFin, paginaActual: a.paginaActual, puntuacion: a.puntuacion, resena: a.resena }, { fechaFin: hoy, paginaActual: 600, puntuacion: 4.5, resena: 'Genial' })
  await esperarTexto('Mi calificación y reseña')
  assert.match(txt(), /Terminado/)
  await click(boton('Reabrir lectura'))
  await esperar(() => llamadasA('reabrirLectura').length === 1, 'reabrió')
  await esperarSinTexto('Mi calificación y reseña')
})

test('Detalle: completar la fecha de fin de una lectura vieja', async () => {
  await montar('/lecturas/L4')
  await esperarTexto('sin fecha')
  await click(boton('Editar fechas'))
  await escribir(campo('Fecha de finalización', modal()), '2025-06-15')
  await click(boton('Guardar', modal()))
  await esperar(() => llamadasA('actualizarFechasLectura').length === 1, 'guardó fechas')
  assert.deepEqual(llamadasA('actualizarFechasLectura')[0].args, { id: 'L4', fechaInicio: null, fechaFin: '2025-06-15' })
  await esperarTexto('15 de jun de 2025')
})

test('Detalle: eliminar una sesión pide confirmación; quitar la lectura avisa cuántas sesiones se pierden', async () => {
  await montar('/lecturas/L1')
  await esperarTexto('Historial de sesiones (2)')
  await click(boton('Eliminar'))
  assert.match(modal().textContent, /Se borra esta sesión/)
  assert.equal(llamadasA('eliminarSesion').length, 0, 'todavía no borró nada')
  await click(boton('Eliminar', modal()))
  await esperar(() => llamadasA('eliminarSesion').length === 1, 'eliminó')
  await esperarTexto('Historial de sesiones (1)')
  await click(boton('Quitar esta lectura'))
  assert.match(modal().textContent, /1 sesión, la puntuación y la reseña/)
})

test('Detalle: una lectura inexistente (o de otro usuario) muestra un mensaje claro', async () => {
  await montar('/lecturas/NO-EXISTE')
  await esperarTexto('No encontramos esta lectura')
})

// =========================================================================
// Integración con el resto de la app (Etapa 4): App, Catálogo y ficha del libro
// =========================================================================
async function montarApp(ruta) {
  const cont = document.createElement('div')
  document.body.appendChild(cont)
  const root = createRoot(cont)
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={[ruta]}>
        <App />
      </MemoryRouter>
    )
  })
  montado = { root, cont }
}
const tarjetaLibro = (titulo) => [...document.querySelectorAll('.card-libro, .fila-libro')].find((c) => c.textContent.includes(titulo))
const insignia = (titulo) => tarjetaLibro(titulo)?.querySelector('.badge-sin-leer')?.textContent
async function abrirMenu(titulo) {
  await click(tarjetaLibro(titulo).querySelector('.boton-kebab'))
  return tarjetaLibro(titulo).querySelector('.menu-desplegable')
}

test('App: el menú tiene «Reading Tracker» y lleva al dashboard y al detalle', async () => {
  await montarApp('/lecturas')
  await esperarTexto('Leyendo ahora')
  const enlace = [...document.querySelectorAll('nav a')].find((a) => a.textContent.includes('Reading Tracker'))
  assert.ok(enlace, 'hay un enlace en el menú')
  assert.equal(enlace.getAttribute('href'), '/lecturas')
  assert.equal(enlace.getAttribute('aria-current'), 'page', 'figura como página activa')
  await desmontar()
  await montarApp('/lecturas/L1')
  await esperarTexto('Historial de sesiones (2)')
  assert.equal([...document.querySelectorAll('nav a')].find((a) => a.textContent.includes('Reading Tracker')).getAttribute('aria-current'), 'page', 'sigue activo en el detalle')
})

test('App: el cronómetro en curso se ve en el menú aunque estés en otra pantalla', async () => {
  await montarApp('/lecturas')
  await esperarTexto('Dune')
  const tarjeta = [...document.querySelectorAll('article')].find((a) => a.textContent.includes('Dune'))
  await click(boton('▶ Cronómetro', tarjeta))
  await avanzarMin(7)
  const menu = () => document.querySelector('nav').textContent
  assert.match(menu(), /⏱ 07:00/)
  await click([...document.querySelectorAll('nav a')].find((a) => a.getAttribute('href') === '/')) // ir al catálogo
  await esperarTexto('Nunca Leído')
  assert.match(menu(), /⏱ 07:00/, 'el indicador acompaña en todas las pantallas')
  await avanzarMin(1)
  assert.match(menu(), /08:00/)
})

test('Catálogo: distingue «Leyendo», «Sin leer» y leído (un libro en curso NO es un libro leído)', async () => {
  await montarApp('/')
  await esperarTexto('Nunca Leído')
  assert.equal(insignia('Dune'), 'Leyendo')
  assert.equal(insignia('Libro Sin Paginas'), 'Leyendo')
  assert.equal(insignia('Rayuela'), 'Leyendo', 'una perfil la está leyendo y otro la tiene por leer')
  assert.equal(insignia('Nunca Leído'), 'Sin leer')
  assert.equal(insignia('Clásico Viejo'), undefined, 'terminado: sin insignia, igual que antes')
})

test('Catálogo: el filtro «Leyendo ahora» muestra solo lo que se está leyendo', async () => {
  await montarApp('/')
  await esperarTexto('Nunca Leído')
  await click(boton('Más filtros')) // los filtros de lectura están en el panel plegable
  const filtro = [...document.querySelectorAll('select')].find((s) => s.querySelector('option[value="leyendo"]'))
  assert.ok(filtro, 'existe la opción')
  await escribir(filtro, 'leyendo')
  await esperarSinTexto('Nunca Leído')
  assert.ok(tarjetaLibro('Dune') && tarjetaLibro('Rayuela') && tarjetaLibro('Libro Sin Paginas'))
  assert.ok(!tarjetaLibro('Clásico Viejo'))
  assert.match(txt(), /Leyendo ahora/, 'chip del filtro activo')
  // «Solo leídos» NO incluye lo que se está leyendo
  await escribir(filtro, 'leidos')
  await esperarSinTexto('Dune')
  assert.ok(tarjetaLibro('Clásico Viejo'))
})

test('Catálogo: «Empezar a leer» desde el menú del libro, eligiendo perfil', async () => {
  await montarApp('/')
  await esperarTexto('Nunca Leído')
  const menu = await abrirMenu('Nunca Leído')
  await click(boton('Empezar a leer', menu))
  assert.ok(modal(), 'se abre el modal')
  assert.match(modal().textContent, /Nunca Leído/)
  assert.equal(modal().querySelector('input[type="search"]'), null, 'el libro ya viene elegido')
  const selectorPerfil = campo('Perfil de lectura', modal())
  assert.equal(selectorPerfil.options.length, 3)
  await escribir(selectorPerfil, 'P2')
  await click(boton('Empezar lectura', modal()))
  await esperar(() => llamadasA('iniciarLectura').length === 1, 'inició')
  assert.deepEqual(llamadasA('iniciarLectura')[0].args, { libroId: 'B5', perfilId: 'P2', estado: 'leyendo', fechaInicio: hoy, formato: null })
  await esperar(() => insignia('Nunca Leído') === 'Leyendo', 'la insignia cambia sin recargar la página')
})

test('Catálogo: no deja empezar un libro que ese perfil ya terminó', async () => {
  await montarApp('/')
  await esperarTexto('Nunca Leído')
  const menu = await abrirMenu('Clásico Viejo')
  await click(boton('Empezar a leer', menu))
  assert.match(modal().textContent, /ya figura como terminado/)
  assert.equal(boton('Empezar lectura', modal()).disabled, true)
})

test('Catálogo: con un solo perfil, marcar leído/no leído respeta el seguimiento', async () => {
  const copia = perfilesDb.splice(1) // queda solo «Lolo»
  try {
    await montarApp('/')
    await esperarTexto('Nunca Leído')

    // un libro que se está leyendo se TERMINA (no se duplica ni se ignora)
    let menu = await abrirMenu('Dune')
    await click(boton('Marcar como leído', menu))
    await esperar(() => llamadasA('marcarLeidoPor').length === 1, 'marcó')
    await esperar(() => insignia('Dune') === undefined, 'ya no figura como «Leyendo»')
    const l1 = lecturasDb.find((l) => l.id === 'L1')
    assert.deepEqual([l1.estado, l1.fecha_fin], ['terminado', hoy], 'se terminó con fecha de hoy')

    // quitarlo: tiene 2 sesiones => pide confirmación y no borra todavía
    menu = await abrirMenu('Dune')
    await click(boton('Marcar como no leído', menu))
    await esperar(() => modal(), 'aparece la confirmación')
    assert.match(modal().textContent, /2 sesiones del Reading Tracker/)
    assert.equal(llamadasA('quitarLecturaDe').length, 0, 'todavía no se borró nada')
    await click(boton('Cancelar', modal()))
    assert.equal(llamadasA('quitarLecturaDe').length, 0)
    assert.ok(lecturasDb.some((l) => l.id === 'L1'))
    menu = await abrirMenu('Dune')
    await click(boton('Marcar como no leído', menu))
    await esperar(() => modal(), 'otra vez la confirmación')
    await click(boton('Marcar como no leído', modal()))
    await esperar(() => llamadasA('quitarLecturaDe').length === 1, 'recién ahora borra')
    await esperar(() => insignia('Dune') === 'Sin leer', 'queda sin leer')

    // un libro leído SIN sesiones se quita directo, como siempre
    menu = await abrirMenu('Clásico Viejo')
    await click(boton('Marcar como no leído', menu))
    await esperar(() => llamadasA('quitarLecturaDe').length === 2, 'quitó directo')
    assert.equal(modal(), null, 'sin confirmación cuando no se pierde nada')
  } finally {
    perfilesDb.push(...copia)
  }
})

test('Ficha del libro: quién lo está leyendo se ve aparte y no cuenta como «lo leyó»', async () => {
  await montar2('/x', <LecturasLibro libroId="B3" />) // Rayuela: Lolo la tiene por leer, Mamá la está leyendo (10 %)
  await esperarTexto('¿Quién lo leyó?')
  await esperarTexto('Todavía nadie lo leyó.')
  const enCurso = [...document.querySelectorAll('a.chip-lectura')].find((a) => a.textContent.includes('Mamá'))
  assert.ok(enCurso, 'chip de quien la está leyendo')
  assert.match(enCurso.textContent, /10 %/)
  assert.equal(enCurso.getAttribute('href'), '/lecturas/L5')
  assert.ok(boton('+ Lolo'), 'quien la tiene por leer puede marcarla como leída con un toque')
  assert.ok(!boton('✓'), 'nadie figura como que la leyó')
})

test('Ficha del libro: al quitar una lectura avisa cuántas sesiones se pierden', async () => {
  lecturasDb.find((l) => l.id === 'L1').estado = 'terminado' // Dune terminada por Lolo, con 2 sesiones
  await montar2('/x', <LecturasLibro libroId="B1" />)
  await esperarTexto('1 de 3 perfiles lo leyeron.')
  await click(boton('✓ Lolo'))
  await click(boton('Quitar lectura'))
  await esperar(() => modal(), 'confirmación')
  assert.match(modal().textContent, /se borran sus 2 sesiones del Reading Tracker/)
  assert.equal(llamadasA('quitarLecturaDe').length, 0)
})

async function montar2(ruta, elemento) {
  const cont = document.createElement('div')
  document.body.appendChild(cont)
  const root = createRoot(cont)
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={[ruta]}>
        <Routes>
          <Route path="*" element={elemento} />
        </Routes>
      </MemoryRouter>
    )
  })
  montado = { root, cont }
}

test('Comparación entre períodos: la variación de tiempo se muestra en horas y minutos, no en segundos', async () => {
  await montar2('/x', (
    <div>
      <Delta comparacion={{ diferencia: 4500, porcentaje: null }} formatoDiferencia={formatearDuracion} />
      <Delta comparacion={{ diferencia: 3, porcentaje: null }} />
      <Delta comparacion={{ diferencia: -20, porcentaje: -50 }} />
      <Delta comparacion={{ diferencia: 0, porcentaje: 0 }} />
    </div>
  ))
  const t = txt()
  assert.match(t, /▲ \+1 h 15 min/)
  assert.match(t, /▲ \+3/)
  assert.match(t, /▼ 50 %/)
  assert.match(t, /= igual que antes/)
})

// =========================================================================
// PWA (instalar en el iPhone): avisos y pantalla de ingreso
// =========================================================================
const UA_IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1'
const UA_INSTAGRAM = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 350.0.0.0'
const UA_ORIGINAL = navigator.userAgent
function simular({ ua = UA_ORIGINAL, standalone } = {}) {
  Object.defineProperty(navigator, 'userAgent', { value: ua, configurable: true })
  if (standalone === undefined) delete navigator.standalone
  else navigator.standalone = standalone
}
test.afterEach(() => simular())

test('PWA: fuera de iPhone/iPad no aparece ningún aviso de instalación', async () => {
  await montar2('/x', <AvisosPWA />)
  assert.equal(txt().trim(), '')
})

test('PWA: en iPhone sin instalar explica cómo agregarla a inicio; se puede ocultar y no vuelve', async () => {
  simular({ ua: UA_IPHONE })
  await montar2('/x', <AvisosPWA />)
  assert.match(txt(), /Compartir/)
  assert.match(txt(), /Agregar a inicio/)
  await click(boton('Entendido'))
  assert.equal(txt().trim(), '')
  assert.equal(localStorage.getItem('biblioteca:pwa-aviso-instalar-oculto'), '1')
  await desmontar()
  await montar2('/x', <AvisosPWA />) // "recarga": sigue oculto
  assert.equal(txt().trim(), '')
})

test('PWA: si ya está instalada, o se abre desde el navegador de Instagram, no molesta', async () => {
  simular({ ua: UA_IPHONE, standalone: true })
  await montar2('/x', <AvisosPWA />)
  assert.equal(txt().trim(), '')
  await desmontar()
  simular({ ua: UA_INSTAGRAM })
  await montar2('/x', <AvisosPWA />)
  assert.equal(txt().trim(), '')
})

test('Ingreso con la app instalada: el enlace por mail se desactiva y explica por qué (con contraseña sí se puede)', async () => {
  simular({ ua: UA_IPHONE, standalone: true })
  await montar2('/x', <Login />)
  await click(boton('Iniciar sesión'))
  await click(boton('enlace')) // «¿Preferís un enlace por mail?» (camino alternativo)
  assert.match(txt(), /el enlace del mail se abre en Safari/)
  assert.equal(boton('Enviarme el enlace').disabled, true)
  // volviendo a la contraseña, el formulario funciona normal
  await click(boton('Iniciar sesión'))
  assert.equal(document.querySelector('input[type="password"]')?.disabled, false)
})

test('Ingreso desde el navegador: el enlace por mail sigue funcionando como siempre', async () => {
  await montar2('/x', <Login />)
  await click(boton('Iniciar sesión'))
  await click(boton('enlace'))
  assert.doesNotMatch(txt(), /se abre en Safari/)
  assert.equal(boton('Enviarme el enlace').disabled, false)
})

test('PWA: avisa cuando hay una versión nueva y la aplica SOLO cuando se toca «Actualizar»', async () => {
  iniciarPWA() // registra el service worker (mock) y escucha el aviso de versión nueva
  await montar2('/x', <AvisosPWA />)
  assert.equal(txt().trim(), '', 'sin versión nueva no se muestra nada')
  await act(async () => globalThis.__pwa.onNeedRefresh()) // el service worker nuevo ya está descargado
  assert.match(txt(), /Hay una versión nueva/)
  assert.equal(globalThis.__pwaActualizo, undefined, 'no se aplica sola')
  await click(boton('Actualizar'))
  assert.equal(globalThis.__pwaActualizo, true, 'ahora sí: activa la nueva versión y recarga')
  assert.match(txt(), /Actualizando/)
})
