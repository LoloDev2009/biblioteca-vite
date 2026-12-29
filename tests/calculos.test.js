import test from 'node:test'
import assert from 'node:assert/strict'
import {
  calcularProgreso, velocidadPaginasPorHora, agruparPorDia, calcularRachas, objetivoVigente,
  cumplimientoDelDia, diasConObjetivoCumplido, rangoDePeriodo, periodoAnterior, comparar,
  resumenDePeriodo, totalesPorMes, totalesPorAnio, mesMasActivo, nivelDeIntensidad,
  construirCalendario, estadisticasPorLectura, segundosRestantesEstimados, totalesPorDiaDelMes,
  indiceDeSemana,
} from '../src/lib/trackerCalculos.js'

const ses = (fecha, minutos, paginas, lectura = 'L1') => ({
  id: `${fecha}-${minutos}-${lectura}`, lectura_id: lectura, fecha,
  duracion_segundos: minutos * 60, paginas_leidas: paginas,
})

test('calcularProgreso: redondea hacia abajo y solo llega a 100 al terminar', () => {
  assert.equal(calcularProgreso(0, 300), 0)
  assert.equal(calcularProgreso(150, 300), 50)
  assert.equal(calcularProgreso(299, 300), 99)
  assert.equal(calcularProgreso(300, 300), 100)
  assert.equal(calcularProgreso(350, 300), 100) // nunca pasa de 100
  assert.equal(calcularProgreso(10, null), null) // sin total no hay porcentaje
  assert.equal(calcularProgreso(10, 0), null)
  assert.equal(calcularProgreso(null, 300), 0)
  assert.equal(calcularProgreso(-5, 300), 0)
})

test('velocidad: páginas por hora y división por cero', () => {
  assert.equal(velocidadPaginasPorHora(30, 3600), 30)
  assert.equal(velocidadPaginasPorHora(10, 1200), 30)
  assert.equal(velocidadPaginasPorHora(10, 0), null)
  assert.equal(velocidadPaginasPorHora(0, 600), 0)
})

test('racha: actual cuenta desde hoy, o desde ayer si hoy todavía no se leyó', () => {
  const hoy = '2026-12-20'
  assert.deepEqual(calcularRachas([], hoy), { actual: 0, record: 0 })
  // leyó hoy, ayer y anteayer
  assert.equal(calcularRachas(['2026-12-18', '2026-12-19', '2026-12-20'], hoy).actual, 3)
  // todavía no leyó hoy pero sí ayer y anteayer: la racha NO se rompió
  assert.equal(calcularRachas(['2026-12-18', '2026-12-19'], hoy).actual, 2)
  // el último día de lectura fue anteayer: ya se cortó
  assert.equal(calcularRachas(['2026-12-17', '2026-12-18'], hoy).actual, 0)
  // un hueco corta la racha
  assert.equal(calcularRachas(['2026-12-17', '2026-12-19', '2026-12-20'], hoy).actual, 2)
})

test('racha: récord de todo el historial y cruce de año', () => {
  const fechas = ['2026-01-01', '2026-01-02', '2026-01-03', '2026-01-04', '2026-06-10', '2026-12-31', '2027-01-01']
  const r = calcularRachas(fechas, '2027-01-01')
  assert.equal(r.record, 4)
  assert.equal(r.actual, 2) // 31/12 y 1/1 cruzan el año
  assert.deepEqual(calcularRachas(new Set(['2026-12-20']), '2026-12-20'), { actual: 1, record: 1 })
})

test('objetivo vigente: el más reciente que no sea posterior al día', () => {
  const objetivos = [
    { minutos_diarios: 60, vigente_desde: '2026-12-15' },
    { minutos_diarios: 30, vigente_desde: '2026-12-01' },
  ] // desordenados a propósito
  assert.equal(objetivoVigente(objetivos, '2026-11-30'), null) // antes del primero
  assert.equal(objetivoVigente(objetivos, '2026-12-01'), 30)
  assert.equal(objetivoVigente(objetivos, '2026-12-14'), 30)
  assert.equal(objetivoVigente(objetivos, '2026-12-15'), 60)
  assert.equal(objetivoVigente([], '2026-12-15'), null)
})

test('cumplimiento: 45 min con objetivo de 30 = 150 %', () => {
  const c = cumplimientoDelDia({ segundos: 45 * 60 }, 30)
  assert.equal(c.minutos, 45)
  assert.equal(c.porcentaje, 150)
  assert.equal(c.cumplido, true)
  const parcial = cumplimientoDelDia({ segundos: 29 * 60 + 59 }, 30)
  assert.equal(parcial.cumplido, false) // 29:59 no alcanza
  assert.equal(parcial.minutos, 29)
  assert.equal(cumplimientoDelDia(undefined, 30).porcentaje, 0)
  assert.equal(cumplimientoDelDia({ segundos: 600 }, null).porcentaje, null) // sin objetivo
})

test('días cumplidos: cada día se evalúa con SU objetivo (cambiarlo no reescribe el pasado)', () => {
  const sesiones = [ses('2026-12-10', 40, 20), ses('2026-12-20', 40, 20)]
  const objetivos = [
    { minutos_diarios: 30, vigente_desde: '2026-12-01' },
    { minutos_diarios: 60, vigente_desde: '2026-12-15' },
  ]
  const cumplidos = diasConObjetivoCumplido(agruparPorDia(sesiones), objetivos)
  assert.equal(cumplidos.has('2026-12-10'), true) // 40 >= 30
  assert.equal(cumplidos.has('2026-12-20'), false) // 40 < 60
  // antes de existir un objetivo no se evalúa ningún día
  assert.equal(diasConObjetivoCumplido(agruparPorDia([ses('2026-11-01', 90, 50)]), objetivos).size, 0)
})

test('períodos: rangos, anterior y comparación', () => {
  assert.deepEqual(rangoDePeriodo({ tipo: 'mes', anio: 2026, mes: 2 }), { desde: '2026-02-01', hasta: '2026-02-28' })
  assert.deepEqual(rangoDePeriodo({ tipo: 'anio', anio: 2026 }), { desde: '2026-01-01', hasta: '2026-12-31' })
  assert.deepEqual(rangoDePeriodo({ tipo: 'todo' }), { desde: null, hasta: null })
  assert.deepEqual(periodoAnterior({ tipo: 'mes', anio: 2026, mes: 1 }), { tipo: 'mes', anio: 2025, mes: 12 })
  assert.deepEqual(periodoAnterior({ tipo: 'mes', anio: 2026, mes: 5 }), { tipo: 'mes', anio: 2026, mes: 4 })
  assert.deepEqual(periodoAnterior({ tipo: 'anio', anio: 2026 }), { tipo: 'anio', anio: 2025 })
  assert.equal(periodoAnterior({ tipo: 'todo' }), null)
  assert.deepEqual(comparar(150, 100), { diferencia: 50, porcentaje: 50 })
  assert.deepEqual(comparar(50, 100), { diferencia: -50, porcentaje: -50 })
  assert.deepEqual(comparar(10, 0), { diferencia: 10, porcentaje: null }) // no hay % desde cero
  assert.deepEqual(comparar(null, 5), { diferencia: null, porcentaje: null })
})

test('resumenDePeriodo: totales, promedios y velocidad', () => {
  const sesiones = [
    ses('2026-12-18', 60, 30), ses('2026-12-19', 30, 20), ses('2026-12-20', 30, 10, 'L2'),
  ]
  const r = resumenDePeriodo({ sesiones, lecturas: [], hoy: '2026-12-20' })
  assert.equal(r.paginas, 60)
  assert.equal(r.segundos, 120 * 60)
  assert.equal(r.sesiones, 3)
  assert.equal(r.diasActivos, 3)
  assert.equal(r.promedioDuracionSegundos, 40 * 60)
  assert.equal(r.velocidad, 30) // 60 págs en 2 h, no el promedio de velocidades
  assert.equal(r.promedioPaginasPorDia, 20) // 60 págs en 3 días corridos (18→20)
  assert.equal(r.mejorDia.fecha, '2026-12-18')
})

test('promedio por día: cuenta días corridos desde la primera sesión, no desde enero', () => {
  const sesiones = [ses('2026-12-10', 60, 100)]
  const todo = resumenDePeriodo({ sesiones, lecturas: [], hoy: '2026-12-19' })
  assert.equal(todo.promedioPaginasPorDia, 10) // 100 págs / 10 días (10→19)
  const anio = resumenDePeriodo({ sesiones, lecturas: [], ...rangoDePeriodo({ tipo: 'anio', anio: 2026 }), hoy: '2026-12-19' })
  assert.equal(anio.promedioPaginasPorDia, 10) // igual: no se diluye en 353 días
  // un período anterior a la primera sesión no tiene sesiones => sin promedio
  const antes = resumenDePeriodo({ sesiones, lecturas: [], ...rangoDePeriodo({ tipo: 'mes', anio: 2026, mes: 6 }), hoy: '2026-12-19' })
  assert.equal(antes.promedioPaginasPorDia, null)
  assert.equal(antes.promedioDuracionSegundos, null)
  assert.equal(antes.velocidad, null)
})

test('resumenDePeriodo sin datos no divide por cero', () => {
  const r = resumenDePeriodo({ sesiones: [], lecturas: [], hoy: '2026-12-20' })
  assert.equal(r.paginas, 0)
  assert.equal(r.promedioPaginasPorDia, null)
  assert.equal(r.velocidad, null)
  assert.equal(r.mejorDia, null)
  assert.equal(r.diaSemanaMasActivo, null)
  assert.deepEqual(r.generos, [])
  assert.equal(r.libroMasLargo, null)
})

test('libros terminados: por fecha de fin, con las lecturas viejas sin fecha solo en "todo"', () => {
  const lec = (id, estado, fecha_fin, genero, paginas) => ({ id, estado, fecha_fin, libros: { titulo: `T${id}`, genero, paginas } })
  const lecturas = [
    lec('a', 'terminado', '2026-12-05', 'Novela', 300),
    lec('b', 'terminado', '2026-11-20', 'Novela', 500),
    lec('c', 'terminado', null, 'Ensayo', 900), // vieja, sin fecha
    lec('d', 'leyendo', null, 'Novela', 100),
    lec('e', 'por_leer', null, null, null),
  ]
  const todo = resumenDePeriodo({ sesiones: [], lecturas, hoy: '2026-12-20' })
  assert.equal(todo.librosTerminados, 3)
  assert.equal(todo.terminadosSinFecha, 1)
  assert.equal(todo.leyendoAhora, 1)
  assert.equal(todo.libroMasLargo.paginas, 900)
  assert.deepEqual(todo.generos, [{ nombre: 'Novela', cantidad: 2 }, { nombre: 'Ensayo', cantidad: 1 }])

  const dic = resumenDePeriodo({ sesiones: [], lecturas, ...rangoDePeriodo({ tipo: 'mes', anio: 2026, mes: 12 }), hoy: '2026-12-20' })
  assert.equal(dic.librosTerminados, 1) // la vieja sin fecha NO se inventa en ningún mes
  assert.equal(dic.terminadosSinFecha, 0)
  assert.equal(dic.libroMasLargo.paginas, 300)
})

test('día de la semana más activo (lunes = 0)', () => {
  // 2026-12-21 es lunes, 2026-12-22 martes
  const r = resumenDePeriodo({ sesiones: [ses('2026-12-21', 10, 5), ses('2026-12-22', 90, 40)], lecturas: [], hoy: '2026-12-23' })
  assert.equal(r.diaSemanaMasActivo, 1)
  assert.equal(r.segundosPorDiaSemana[0], 600)
})

test('series mensuales y anuales', () => {
  const sesiones = [ses('2026-01-15', 30, 10), ses('2026-01-20', 30, 10), ses('2026-03-02', 60, 25), ses('2025-12-31', 15, 5)]
  const lecturas = [{ id: 'x', estado: 'terminado', fecha_fin: '2026-03-10' }, { id: 'y', estado: 'terminado', fecha_fin: null }]
  const meses = totalesPorMes(sesiones, lecturas, 2026)
  assert.equal(meses.length, 12)
  assert.deepEqual(meses[0], { mes: 1, libros: 0, paginas: 20, segundos: 3600 })
  assert.equal(meses[2].libros, 1)
  assert.equal(meses[1].paginas, 0)
  const anios = totalesPorAnio(sesiones, lecturas)
  assert.deepEqual(anios.map((a) => a.anio), [2025, 2026])
  assert.equal(anios[1].paginas, 45)
  assert.equal(anios[1].libros, 1)
  assert.equal(mesMasActivo(sesiones).mes, 3) // 60 min (marzo) vs 60 min (enero): empata en minutos, gana más páginas
  assert.equal(mesMasActivo(sesiones, 2025).mes, 12)
  assert.equal(mesMasActivo([]), null)
  const dias = totalesPorDiaDelMes(agruparPorDia(sesiones), 2026, 1)
  assert.equal(dias.length, 31)
  assert.equal(dias[14].segundos, 1800)
})

test('estadisticasPorLectura y tiempo restante estimado', () => {
  const m = estadisticasPorLectura([ses('2026-12-10', 30, 10, 'A'), ses('2026-12-12', 30, 10, 'A'), ses('2026-12-11', 5, 1, 'B')])
  assert.equal(m.A.sesiones, 2)
  assert.equal(m.A.ultima, '2026-12-12')
  assert.equal(m.A.segundos, 3600)
  assert.equal(segundosRestantesEstimados(100, 300, 20), 36000) // 200 págs a 20 pág/h = 10 h
  assert.equal(segundosRestantesEstimados(300, 300, 20), 0)
  assert.equal(segundosRestantesEstimados(100, null, 20), null)
  assert.equal(segundosRestantesEstimados(100, 300, 0), null)
})

test('intensidad del calendario: 0 y cuartos del día más activo', () => {
  assert.equal(nivelDeIntensidad(0, 3600), 0)
  assert.equal(nivelDeIntensidad(60, 0), 0)
  assert.equal(nivelDeIntensidad(1, 3600), 1) // cualquier lectura se ve (nivel 1)
  assert.equal(nivelDeIntensidad(900, 3600), 1)
  assert.equal(nivelDeIntensidad(1800, 3600), 2)
  assert.equal(nivelDeIntensidad(2700, 3600), 3)
  assert.equal(nivelDeIntensidad(3600, 3600), 4)
})

test('calendario anual: semanas de lunes a domingo, celdas fuera del año vacías', () => {
  const sesiones = [ses('2026-01-01', 30, 10), ses('2026-12-31', 60, 20)]
  const porDia = agruparPorDia(sesiones)
  const objetivos = [{ minutos_diarios: 45, vigente_desde: '2026-01-01' }]
  const cal = construirCalendario({ anio: 2026, porDia, objetivos })
  // 2026-01-01 es jueves: la primera semana tiene 3 celdas vacías (lun, mar, mié)
  assert.equal(cal.semanas[0][0], null)
  assert.equal(cal.semanas[0][2], null)
  assert.equal(cal.semanas[0][3].fecha, '2026-01-01')
  assert.equal(cal.semanas.every((s) => s.length === 7), true)
  const celdas = cal.semanas.flat().filter(Boolean)
  assert.equal(celdas.length, 365)
  assert.equal(cal.maxSegundos, 3600)
  const primero = celdas[0]
  assert.equal(primero.nivel, 2) // 30 de 60 min
  assert.equal(primero.cumplido, false) // 30 < 45
  const ultimo = celdas[celdas.length - 1]
  assert.equal(ultimo.fecha, '2026-12-31')
  assert.equal(ultimo.nivel, 4)
  assert.equal(ultimo.cumplido, true) // 60 >= 45
  assert.equal(cal.etiquetasMeses.length, 12)
  assert.equal(cal.etiquetasMeses[0].semana, 0)
  assert.equal(indiceDeSemana(2026, '2026-01-01'), 0)
  assert.equal(indiceDeSemana(2026, '2026-12-31'), cal.semanas.length - 1)
})

test('calendario de un año bisiesto tiene 366 celdas reales', () => {
  const cal = construirCalendario({ anio: 2024, porDia: {}, objetivos: [] })
  assert.equal(cal.semanas.flat().filter(Boolean).length, 366)
  assert.equal(cal.maxSegundos, 0)
})
