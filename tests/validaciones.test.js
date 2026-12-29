import test from 'node:test'
import assert from 'node:assert/strict'
import {
  aEntero, validarSesionManual, validarFinalSesion, validarProgreso, validarObjetivo,
  validarPuntuacion, validarTerminar, validarFechasLectura, validarEmpezar, validarPaginasTotales,
} from '../src/lib/trackerValidaciones.js'

const hoy = '2026-12-20'
const base = { fecha: '2026-12-20', paginaInicial: '10', paginaFinal: '40', horas: '0', minutos: '45', notas: '' }

test('aEntero: solo enteros reales', () => {
  assert.equal(aEntero('12'), 12)
  assert.equal(aEntero(' 7 '), 7)
  assert.equal(aEntero(5), 5)
  assert.ok(Number.isNaN(aEntero('')))
  assert.ok(Number.isNaN(aEntero('1.5')))
  assert.ok(Number.isNaN(aEntero('abc')))
  assert.ok(Number.isNaN(aEntero(null)))
  assert.ok(Number.isNaN(aEntero(2.5)))
})

test('sesión manual válida', () => {
  const r = validarSesionManual(base, { hoy, paginasTotales: 300 })
  assert.equal(r.ok, true)
  assert.deepEqual(r.valor, { fecha: '2026-12-20', paginaInicial: 10, paginaFinal: 40, duracionSegundos: 2700, notas: null })
})

test('sesión manual: horas y minutos se suman', () => {
  const r = validarSesionManual({ ...base, horas: '1', minutos: '30', notas: '  buen capítulo ' }, { hoy })
  assert.equal(r.valor.duracionSegundos, 5400)
  assert.equal(r.valor.notas, 'buen capítulo')
  assert.equal(validarSesionManual({ ...base, horas: '2', minutos: '' }, { hoy }).valor.duracionSegundos, 7200)
})

test('sesión manual: errores por campo', () => {
  assert.match(validarSesionManual({ ...base, fecha: '2026-12-21' }, { hoy }).errores.fecha, /futura/)
  assert.match(validarSesionManual({ ...base, fecha: '' }, { hoy }).errores.fecha, /Elegí/)
  assert.match(validarSesionManual({ ...base, fecha: '2026-02-30' }, { hoy }).errores.fecha, /válida/)
  assert.match(validarSesionManual({ ...base, paginaFinal: '5' }, { hoy }).errores.paginaFinal, /menor/)
  assert.match(validarSesionManual({ ...base, paginaFinal: '301' }, { hoy, paginasTotales: 300 }).errores.paginaFinal, /300/)
  assert.ok(validarSesionManual({ ...base, paginaInicial: '-1' }, { hoy }).errores.paginaInicial)
  assert.ok(validarSesionManual({ ...base, paginaInicial: '2.5' }, { hoy }).errores.paginaInicial)
  assert.match(validarSesionManual({ ...base, minutos: '0' }, { hoy }).errores.duracion, /1 minuto/)
  assert.match(validarSesionManual({ ...base, horas: '24', minutos: '1' }, { hoy }).errores.duracion, /24 horas/)
  assert.ok(validarSesionManual({ ...base, minutos: 'x' }, { hoy }).errores.duracion)
  assert.ok(validarSesionManual({ ...base, notas: 'a'.repeat(1001) }, { hoy }).errores.notas)
  assert.equal(validarSesionManual({ ...base, paginaFinal: '5' }, { hoy }).valor, null)
})

test('sesión manual: exactamente 24 h es válido y la misma página inicial y final también', () => {
  assert.equal(validarSesionManual({ ...base, horas: '24', minutos: '0' }, { hoy }).ok, true)
  assert.equal(validarSesionManual({ ...base, paginaInicial: '10', paginaFinal: '10' }, { hoy }).ok, true)
})

test('finalizar cronómetro', () => {
  const ctx = { paginaInicial: 30, paginasTotales: 300 }
  assert.equal(validarFinalSesion({ paginaFinal: '55', minutos: '25', notas: '' }, ctx).ok, true)
  assert.match(validarFinalSesion({ paginaFinal: '20', minutos: '25' }, ctx).errores.paginaFinal, /30/)
  assert.match(validarFinalSesion({ paginaFinal: '301', minutos: '25' }, ctx).errores.paginaFinal, /300/)
  assert.ok(validarFinalSesion({ paginaFinal: '40', minutos: '0' }, ctx).errores.minutos)
  assert.ok(validarFinalSesion({ paginaFinal: '40', minutos: '1441' }, ctx).errores.minutos)
})

test('progreso, objetivo y puntuación', () => {
  assert.equal(validarProgreso('120', 300).valor, 120)
  assert.equal(validarProgreso('301', 300).ok, false)
  assert.equal(validarProgreso('301', null).ok, true) // sin total no hay tope
  assert.equal(validarProgreso('-1', 300).ok, false)
  assert.equal(validarObjetivo('30').valor, 30)
  assert.equal(validarObjetivo('0').ok, false)
  assert.equal(validarObjetivo('1441').ok, false)
  assert.equal(validarObjetivo('1440').ok, true)
  assert.equal(validarObjetivo('abc').ok, false)
  assert.equal(validarPuntuacion('').valor, null)
  assert.equal(validarPuntuacion('4,5').valor, 4.5)
  assert.equal(validarPuntuacion('4.5').valor, 4.5)
  assert.equal(validarPuntuacion('0').valor, 0)
  assert.equal(validarPuntuacion('5').valor, 5)
  assert.equal(validarPuntuacion('5.5').ok, false)
  assert.equal(validarPuntuacion('4.3').ok, false) // solo de a medio punto
  assert.equal(validarPuntuacion('-1').ok, false)
})

test('terminar una lectura', () => {
  const ok = validarTerminar({ fechaFin: '2026-12-20', puntuacion: '4', resena: ' Muy bueno ', paginasTotales: '' }, { fechaInicio: '2026-12-01', hoy })
  assert.equal(ok.ok, true)
  assert.deepEqual(ok.valor, { fechaFin: '2026-12-20', puntuacion: 4, resena: 'Muy bueno', paginasTotales: null })
  assert.match(validarTerminar({ fechaFin: '2026-11-30' }, { fechaInicio: '2026-12-01', hoy }).errores.fechaFin, /anterior/)
  assert.match(validarTerminar({ fechaFin: '2026-12-25' }, { hoy }).errores.fechaFin, /futura/)
  assert.ok(validarTerminar({ fechaFin: '2026-12-20', puntuacion: '9' }, { hoy }).errores.puntuacion)
  assert.ok(validarTerminar({ fechaFin: '2026-12-20', paginasTotales: '0' }, { hoy }).errores.paginasTotales)
  assert.equal(validarTerminar({ fechaFin: '2026-12-20', paginasTotales: '350' }, { hoy }).valor.paginasTotales, 350)
  // sin fecha de inicio no hay cota inferior
  assert.equal(validarTerminar({ fechaFin: '2020-01-01' }, { fechaInicio: null, hoy }).ok, true)
})

test('editar fechas de una lectura', () => {
  assert.equal(validarFechasLectura({ fechaInicio: '2026-12-01', fechaFin: '2026-12-10' }, { estado: 'terminado', hoy }).ok, true)
  assert.ok(validarFechasLectura({ fechaInicio: '2026-12-10', fechaFin: '2026-12-01' }, { estado: 'terminado', hoy }).errores.fechaFin)
  // en una lectura en curso la fecha de fin se ignora (la base de datos no la admite)
  const enCurso = validarFechasLectura({ fechaInicio: '2026-12-01', fechaFin: '2026-12-10' }, { estado: 'leyendo', hoy })
  assert.equal(enCurso.valor.fechaFin, null)
  assert.ok(validarFechasLectura({ fechaInicio: '2026-12-30', fechaFin: '' }, { estado: 'terminado', hoy }).errores.fechaInicio)
  // se permite dejar el inicio vacío (lecturas viejas)
  assert.equal(validarFechasLectura({ fechaInicio: '', fechaFin: '2026-12-10' }, { estado: 'terminado', hoy }).ok, true)
})

test('empezar lectura', () => {
  assert.equal(validarEmpezar({ estado: 'leyendo', fechaInicio: '2026-12-20', paginasTotales: '' }, { hoy }).ok, true)
  assert.ok(validarEmpezar({ estado: 'leyendo', fechaInicio: '2027-01-01' }, { hoy }).errores.fechaInicio)
  // "por leer" no necesita fecha
  const porLeer = validarEmpezar({ estado: 'por_leer', fechaInicio: '' }, { hoy })
  assert.equal(porLeer.ok, true)
  assert.equal(porLeer.valor.fechaInicio, null)
  assert.equal(validarPaginasTotales('').valor, null)
  assert.equal(validarPaginasTotales('320').valor, 320)
  assert.equal(validarPaginasTotales('0').ok, false)
  assert.equal(validarPaginasTotales('100001').ok, false)
})
