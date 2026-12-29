import test from 'node:test'
import assert from 'node:assert/strict'
import {
  esFechaISO, fechaLocalISO, sumarDias, diffDias, diaDeSemana, inicioDeSemana,
  ultimoDiaDelMes, rangoDias, estaEnRango, anioDe, mesDe,
} from '../src/lib/fechas.js'

test('esFechaISO rechaza fechas imposibles y textos sueltos', () => {
  assert.equal(esFechaISO('2026-12-20'), true)
  assert.equal(esFechaISO('2024-02-29'), true) // bisiesto
  assert.equal(esFechaISO('2026-02-29'), false)
  assert.equal(esFechaISO('2026-02-31'), false)
  assert.equal(esFechaISO('2026-13-01'), false)
  assert.equal(esFechaISO('20/12/2026'), false)
  assert.equal(esFechaISO(''), false)
  assert.equal(esFechaISO(null), false)
})

test('fechaLocalISO usa el día LOCAL, no el de UTC', () => {
  // 23:30 del 20/12 en hora local => sigue siendo el 20, aunque en UTC (si el
  // huso es negativo) ya sea el 21. Se construye con componentes locales.
  assert.equal(fechaLocalISO(new Date(2026, 11, 20, 23, 30)), '2026-12-20')
  assert.equal(fechaLocalISO(new Date(2026, 0, 1, 0, 5)), '2026-01-01')
})

test('sumarDias y diffDias cruzan meses y años', () => {
  assert.equal(sumarDias('2026-12-31', 1), '2027-01-01')
  assert.equal(sumarDias('2026-03-01', -1), '2026-02-28')
  assert.equal(sumarDias('2024-03-01', -1), '2024-02-29')
  assert.equal(diffDias('2026-12-20', '2026-12-25'), 5)
  assert.equal(diffDias('2026-12-25', '2026-12-20'), -5)
  assert.equal(diffDias('2025-12-31', '2026-12-31'), 365)
})

test('semana: lunes = 0, domingo = 6', () => {
  assert.equal(diaDeSemana('2026-12-21'), 0) // lunes
  assert.equal(diaDeSemana('2026-12-20'), 6) // domingo
  assert.equal(inicioDeSemana('2026-12-20'), '2026-12-14')
  assert.equal(inicioDeSemana('2026-12-21'), '2026-12-21')
})

test('ultimoDiaDelMes, rangoDias y estaEnRango', () => {
  assert.equal(ultimoDiaDelMes(2026, 2), '2026-02-28')
  assert.equal(ultimoDiaDelMes(2024, 2), '2024-02-29')
  assert.equal(ultimoDiaDelMes(2026, 12), '2026-12-31')
  assert.deepEqual(rangoDias('2026-12-30', '2027-01-02'), ['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02'])
  assert.deepEqual(rangoDias('2026-12-05', '2026-12-01'), [])
  assert.equal(estaEnRango('2026-12-10', '2026-12-01', '2026-12-31'), true)
  assert.equal(estaEnRango('2026-11-30', '2026-12-01', '2026-12-31'), false)
  assert.equal(estaEnRango('2026-11-30', null, null), true)
  assert.equal(anioDe('2026-12-20'), 2026)
  assert.equal(mesDe('2026-12-20'), 12)
})
