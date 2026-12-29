import test from 'node:test'
import assert from 'node:assert/strict'
import {
  nuevoCronometro, pausarCronometro, reanudarCronometro, tiempoTranscurridoMs, cronometroCorriendo,
  cerrarCronometro, serializarCronometro, leerCronometro, leerPendientes,
} from '../src/lib/cronometro.js'
import { crearStoreCronometro, CLAVE_CRONOMETRO, CLAVE_PENDIENTES } from '../src/lib/cronometroStore.js'
import { crearAlmacen } from '../src/lib/almacenamiento.js'
import { traerTodo } from '../src/lib/paginar.js'
import { esErrorDeRed, mensajeDeError } from '../src/lib/errores.js'
import { elegirPerfilInicial } from '../src/lib/perfilTracker.js'
import { formatearCronometro, formatearDuracion, formatearPorcentaje, formatearVelocidad } from '../src/lib/trackerFormato.js'

const MIN = 60000
const T0 = new Date(2026, 11, 20, 20, 0, 0).getTime() // 20/12/2026 20:00 hora local
const datos = { lecturaId: 'L1', perfilId: 'P1', libroTitulo: 'Libro', paginaInicial: 30 }

test('el tiempo excluye las pausas', () => {
  let c = nuevoCronometro(datos, T0)
  assert.equal(cronometroCorriendo(c), true)
  assert.equal(tiempoTranscurridoMs(c, T0 + 10 * MIN), 10 * MIN)
  c = pausarCronometro(c, T0 + 10 * MIN) // leyó 10 min y pausó
  assert.equal(cronometroCorriendo(c), false)
  assert.equal(tiempoTranscurridoMs(c, T0 + 90 * MIN), 10 * MIN) // 80 min de pausa NO cuentan
  c = reanudarCronometro(c, T0 + 90 * MIN)
  assert.equal(tiempoTranscurridoMs(c, T0 + 105 * MIN), 25 * MIN) // 10 + 15
})

test('pausar/reanudar repetidos no alteran el estado', () => {
  let c = nuevoCronometro(datos, T0)
  const pausado = pausarCronometro(c, T0 + 5 * MIN)
  assert.equal(pausarCronometro(pausado, T0 + 20 * MIN), pausado) // ya estaba en pausa
  const corriendo = reanudarCronometro(pausado, T0 + 30 * MIN)
  assert.equal(reanudarCronometro(corriendo, T0 + 40 * MIN), corriendo)
  assert.equal(tiempoTranscurridoMs(null, T0), 0)
})

test('si el reloj retrocede, el tiempo nunca es negativo', () => {
  const c = nuevoCronometro(datos, T0)
  assert.equal(tiempoTranscurridoMs(c, T0 - 5 * MIN), 0)
  const pausado = pausarCronometro(c, T0 + 10 * MIN)
  assert.equal(tiempoTranscurridoMs(pausado, T0 - 99 * MIN), 10 * MIN)
})

test('recargar la página: el estado guardado se recupera y el tiempo sigue corriendo', () => {
  const c = nuevoCronometro(datos, T0)
  const guardado = serializarCronometro(c)
  const recuperado = leerCronometro(guardado) // "el usuario recargó"
  assert.deepEqual(recuperado, c)
  // la pestaña estuvo cerrada 30 min con el cronómetro corriendo: ese tiempo cuenta
  assert.equal(tiempoTranscurridoMs(recuperado, T0 + 30 * MIN), 30 * MIN)
  // si estaba en pausa al cerrar, el tiempo cerrado NO cuenta
  const enPausa = leerCronometro(serializarCronometro(pausarCronometro(c, T0 + 5 * MIN)))
  assert.equal(tiempoTranscurridoMs(enPausa, T0 + 600 * MIN), 5 * MIN)
})

test('estado corrupto, ajeno o de otra versión => null (nunca rompe)', () => {
  assert.equal(leerCronometro(null), null)
  assert.equal(leerCronometro(''), null)
  assert.equal(leerCronometro('{no es json'), null)
  assert.equal(leerCronometro('[]'), null)
  assert.equal(leerCronometro(JSON.stringify({ v: 99, lecturaId: 'L' })), null)
  const ok = nuevoCronometro(datos, T0)
  assert.equal(leerCronometro(JSON.stringify({ ...ok, acumuladoMs: -5 })), null)
  assert.equal(leerCronometro(JSON.stringify({ ...ok, inicioEnMs: 'ayer' })), null)
  assert.equal(leerCronometro(JSON.stringify({ ...ok, paginaInicial: 1.5 })), null)
  assert.equal(leerCronometro(JSON.stringify({ ...ok, lecturaId: '' })), null)
})

test('cerrar: duración, fecha de inicio local y marcas de tiempo', () => {
  let c = nuevoCronometro(datos, T0)
  c = pausarCronometro(c, T0 + 20 * MIN)
  c = reanudarCronometro(c, T0 + 50 * MIN)
  const r = cerrarCronometro(c, T0 + 60 * MIN) // 20 + 10 = 30 min de lectura efectiva
  assert.equal(r.duracionSegundos, 1800)
  assert.equal(r.fecha, '2026-12-20')
  assert.equal(r.inicioEn, new Date(T0).toISOString())
  assert.equal(r.finEn, new Date(T0 + 60 * MIN).toISOString())
  assert.equal(r.paginaInicial, 30)
})

test('una sesión que cruza la medianoche cuenta para el día en que empezó', () => {
  const inicio = new Date(2026, 11, 20, 23, 50, 0).getTime()
  const c = nuevoCronometro(datos, inicio)
  const r = cerrarCronometro(c, inicio + 30 * MIN) // termina el 21 a las 00:20
  assert.equal(r.fecha, '2026-12-20')
  assert.equal(r.duracionSegundos, 1800)
})

function almacenFalso() {
  const mapa = new Map()
  return {
    getItem: (k) => (mapa.has(k) ? mapa.get(k) : null),
    setItem: (k, v) => mapa.set(k, String(v)),
    removeItem: (k) => mapa.delete(k),
    _mapa: mapa,
  }
}

test('store: iniciar, pausar, reanudar y persistir; solo un cronómetro a la vez', () => {
  let ahora = T0
  const storage = almacenFalso()
  const store = crearStoreCronometro({ almacen: crearAlmacen(storage), reloj: () => ahora })
  assert.equal(store.getSnapshot().cronometro, null)
  assert.equal(store.getSnapshot().persistente, true)

  assert.equal(store.iniciar(datos), true)
  assert.equal(store.iniciar({ ...datos, lecturaId: 'otra' }), false) // ya hay uno
  assert.equal(store.getSnapshot().cronometro.lecturaId, 'L1')
  assert.ok(storage._mapa.has(CLAVE_CRONOMETRO))

  ahora = T0 + 10 * MIN
  store.pausar()
  assert.equal(store.getSnapshot().cronometro.acumuladoMs, 10 * MIN)

  // "recarga": un store nuevo sobre el mismo almacenamiento recupera la sesión
  const store2 = crearStoreCronometro({ almacen: crearAlmacen(storage), reloj: () => ahora })
  assert.deepEqual(store2.getSnapshot().cronometro, store.getSnapshot().cronometro)

  ahora = T0 + 20 * MIN
  store.reanudar()
  assert.equal(tiempoTranscurridoMs(store.getSnapshot().cronometro, T0 + 25 * MIN), 15 * MIN)

  store.descartar()
  assert.equal(store.getSnapshot().cronometro, null)
  assert.equal(storage._mapa.has(CLAVE_CRONOMETRO), false)
})

test('store: cerrar congela el tiempo (pausa) y avisa a los suscriptores', () => {
  let ahora = T0
  const store = crearStoreCronometro({ almacen: crearAlmacen(almacenFalso()), reloj: () => ahora })
  let avisos = 0
  const baja = store.suscribir(() => avisos++)
  store.iniciar(datos)
  ahora = T0 + 12 * MIN
  const resumen = store.cerrar()
  assert.equal(resumen.duracionSegundos, 720)
  assert.equal(cronometroCorriendo(store.getSnapshot().cronometro), false) // quedó en pausa por si cancelan
  assert.ok(avisos >= 2)
  baja()
  const antes = avisos
  store.descartar()
  assert.equal(avisos, antes) // ya no avisa a quien se dio de baja
  assert.equal(store.cerrar(), null) // sin cronómetro no hay nada que cerrar
})

test('store: sesiones pendientes sobreviven a una recarga', () => {
  const storage = almacenFalso()
  const store = crearStoreCronometro({ almacen: crearAlmacen(storage) })
  const pend = { idLocal: 'pend-1', lecturaId: 'L1', perfilId: 'P1', libroTitulo: 'X', fecha: '2026-12-20', paginaInicial: 1, paginaFinal: 20, duracionSegundos: 600 }
  store.agregarPendiente(pend)
  const recargado = crearStoreCronometro({ almacen: crearAlmacen(storage) })
  assert.deepEqual(recargado.getSnapshot().pendientes, [pend])
  recargado.quitarPendiente('pend-1')
  assert.equal(recargado.getSnapshot().pendientes.length, 0)
  assert.equal(storage._mapa.has(CLAVE_PENDIENTES), false)
  // datos basura en el almacenamiento se ignoran
  assert.deepEqual(leerPendientes('{"x":1}'), [])
  assert.deepEqual(leerPendientes(JSON.stringify([{ idLocal: 'a' }, pend])), [pend])
})

test('store: si localStorage no funciona sigue andando en memoria y avisa que no es persistente', () => {
  const roto = { getItem: () => { throw new Error('bloqueado') }, setItem: () => { throw new Error('cuota') }, removeItem: () => { throw new Error('x') } }
  const store = crearStoreCronometro({ almacen: crearAlmacen(roto), reloj: () => T0 })
  assert.equal(store.getSnapshot().persistente, false)
  assert.equal(store.iniciar(datos), true)
  assert.equal(store.getSnapshot().cronometro.lecturaId, 'L1')
})

test('traerTodo pagina hasta agotar, aunque el servidor devuelva menos que lo pedido', async () => {
  const total = 2300
  const filas = Array.from({ length: total }, (_, i) => ({ i }))
  const TOPE_SERVIDOR = 1000
  let llamadas = 0
  const armar = () => ({
    range: async (desde, hasta) => {
      llamadas++
      return { data: filas.slice(desde, Math.min(hasta + 1, desde + TOPE_SERVIDOR)), error: null }
    },
  })
  const r = await traerTodo(armar)
  assert.equal(r.length, total)
  assert.equal(r[2299].i, 2299)
  assert.equal(new Set(r.map((x) => x.i)).size, total) // sin duplicados ni huecos
  // con un tope de servidor MENOR al pedido (ej. 500) tampoco se pierden filas
  const armar500 = () => ({ range: async (d, h) => ({ data: filas.slice(d, Math.min(h + 1, d + 500)), error: null }) })
  assert.equal((await traerTodo(armar500)).length, total)
  assert.deepEqual(await traerTodo(() => ({ range: async () => ({ data: [], error: null }) })), [])
  await assert.rejects(traerTodo(() => ({ range: async () => ({ data: null, error: new Error('boom') }) })), /boom/)
})

test('errores: distinguir red caída de rechazo del servidor', () => {
  assert.equal(esErrorDeRed(new TypeError('Failed to fetch')), true)
  assert.equal(esErrorDeRed({ message: 'x', code: '' }), true)
  assert.equal(esErrorDeRed({ code: '23514' }), false)
  assert.equal(esErrorDeRed({ code: 'P0002' }), false)
  assert.equal(esErrorDeRed({ code: 'PGRST301' }), false)
  assert.match(mensajeDeError(new TypeError('Failed to fetch')), /conexión/)
  assert.match(mensajeDeError({ code: 'P0002' }), /No encontramos/)
  assert.match(mensajeDeError({ code: '23514', message: 'La página final (301) supera el total de páginas del libro (300).' }), /supera/)
  assert.match(mensajeDeError({ code: '23514', message: 'new row violates check constraint "x"' }), /no es válido/)
  assert.match(mensajeDeError({ code: '23505', message: 'Este libro ya está terminado para este perfil.' }), /terminado/)
  assert.match(mensajeDeError({ code: '42501' }), /permiso/)
  assert.equal(mensajeDeError({ code: 'XX000' }, 'Mi mensaje'), 'Mi mensaje')
})

test('perfil inicial y formatos', () => {
  const perfiles = [{ id: 'a' }, { id: 'b' }]
  assert.equal(elegirPerfilInicial(perfiles, 'b'), 'b')
  assert.equal(elegirPerfilInicial(perfiles, 'eliminado'), 'a')
  assert.equal(elegirPerfilInicial(perfiles, null), 'a')
  assert.equal(elegirPerfilInicial([], 'a'), null)
  assert.equal(formatearCronometro(0), '00:00')
  assert.equal(formatearCronometro(65000), '01:05')
  assert.equal(formatearCronometro(3725000), '1:02:05')
  assert.equal(formatearCronometro(-5), '00:00')
  assert.equal(formatearDuracion(45), '45 s')
  assert.equal(formatearDuracion(600), '10 min')
  assert.equal(formatearDuracion(3600), '1 h')
  assert.equal(formatearDuracion(3900), '1 h 05 min')
  assert.equal(formatearDuracion(null), '—')
  assert.equal(formatearPorcentaje(45), '45 %')
  assert.equal(formatearPorcentaje(null), '—')
  assert.equal(formatearVelocidad(null), '—')
  assert.match(formatearVelocidad(30), /30/)
})
