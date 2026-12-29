// Validaciones de los formularios del Reading Tracker.
//
// Cada función devuelve { ok, errores, valor }:
//   - errores: { campo: 'mensaje' } listo para mostrar debajo de cada campo.
//   - valor: los datos ya convertidos al tipo correcto (solo si ok).
// La base de datos repite las reglas críticas (CHECK y triggers de
// migration_12.sql): estas validaciones existen para dar mensajes claros
// ANTES de ir al servidor, no para reemplazarlas.

import { esFechaISO } from './fechas.js'

export const MAX_NOTAS = 1000
export const MAX_RESENA = 5000
export const MAX_MINUTOS_SESION = 1440 // 24 h, igual que el CHECK de la tabla
export const MAX_OBJETIVO_MINUTOS = 1440

// Convierte lo que escribió la persona a un entero. Devuelve NaN si está
// vacío, tiene decimales o letras (Number('') daría 0, y eso no es válido).
export function aEntero(valor) {
  if (typeof valor === 'number') return Number.isInteger(valor) ? valor : NaN
  const texto = String(valor ?? '').trim()
  if (!/^-?\d+$/.test(texto)) return NaN
  return Number(texto)
}

function resultado(errores, valor) {
  const ok = Object.keys(errores).length === 0
  return { ok, errores, valor: ok ? valor : null }
}

function validarFechaNoFutura(fecha, hoy, errores, campo = 'fecha') {
  if (!fecha) {
    errores[campo] = 'Elegí una fecha.'
  } else if (!esFechaISO(fecha)) {
    errores[campo] = 'La fecha no es válida.'
  } else if (fecha > hoy) {
    errores[campo] = 'La fecha no puede ser futura.'
  }
}

// Total de páginas escrito a mano (campo opcional): '' => null.
export function validarPaginasTotales(valor) {
  const texto = String(valor ?? '').trim()
  if (texto === '') return { ok: true, error: null, valor: null }
  const n = aEntero(texto)
  if (Number.isNaN(n) || n < 1) {
    return { ok: false, error: 'Ingresá la cantidad de páginas como un número entero mayor a 0.', valor: null }
  }
  if (n > 100000) return { ok: false, error: 'Ese total de páginas parece demasiado grande.', valor: null }
  return { ok: true, error: null, valor: n }
}

// form: { fecha, paginaInicial, paginaFinal, horas, minutos, notas }
// ctx:  { hoy, paginasTotales }
export function validarSesionManual(form, { hoy, paginasTotales = null }) {
  const errores = {}

  validarFechaNoFutura(form.fecha, hoy, errores)

  const inicial = aEntero(form.paginaInicial)
  const final = aEntero(form.paginaFinal)
  if (Number.isNaN(inicial) || inicial < 0) {
    errores.paginaInicial = 'Ingresá un número entero, desde 0.'
  }
  if (Number.isNaN(final) || final < 0) {
    errores.paginaFinal = 'Ingresá un número entero, desde 0.'
  } else if (!Number.isNaN(inicial) && final < inicial) {
    errores.paginaFinal = 'La página final no puede ser menor que la inicial.'
  } else if (paginasTotales != null && final > paginasTotales) {
    errores.paginaFinal = `El libro tiene ${paginasTotales} páginas.`
  }
  if (!errores.paginaInicial && paginasTotales != null && inicial > paginasTotales) {
    errores.paginaInicial = `El libro tiene ${paginasTotales} páginas.`
  }

  const horasTexto = String(form.horas ?? '').trim()
  const minutosTexto = String(form.minutos ?? '').trim()
  const horas = horasTexto === '' ? 0 : aEntero(horasTexto)
  const minutos = minutosTexto === '' ? 0 : aEntero(minutosTexto)
  let duracionSegundos = null
  if (Number.isNaN(horas) || horas < 0 || Number.isNaN(minutos) || minutos < 0) {
    errores.duracion = 'Ingresá horas y minutos como números enteros.'
  } else {
    const totalMin = horas * 60 + minutos
    if (totalMin < 1) errores.duracion = 'La duración tiene que ser de al menos 1 minuto.'
    else if (totalMin > MAX_MINUTOS_SESION) errores.duracion = 'La duración no puede superar las 24 horas.'
    else duracionSegundos = totalMin * 60
  }

  const notas = String(form.notas ?? '').trim()
  if (notas.length > MAX_NOTAS) errores.notas = `Las notas pueden tener hasta ${MAX_NOTAS} caracteres.`

  return resultado(errores, {
    fecha: form.fecha,
    paginaInicial: inicial,
    paginaFinal: final,
    duracionSegundos,
    notas: notas || null,
  })
}

// Al finalizar el cronómetro: la fecha y la página inicial ya están dadas.
// form: { paginaFinal, minutos, notas }  ctx: { paginaInicial, paginasTotales }
export function validarFinalSesion(form, { paginaInicial, paginasTotales = null }) {
  const errores = {}

  const final = aEntero(form.paginaFinal)
  if (Number.isNaN(final) || final < 0) {
    errores.paginaFinal = 'Ingresá un número entero, desde 0.'
  } else if (final < paginaInicial) {
    errores.paginaFinal = `No puede ser menor que la página inicial (${paginaInicial}).`
  } else if (paginasTotales != null && final > paginasTotales) {
    errores.paginaFinal = `El libro tiene ${paginasTotales} páginas.`
  }

  const minutos = aEntero(form.minutos)
  if (Number.isNaN(minutos) || minutos < 1) {
    errores.minutos = 'La duración tiene que ser de al menos 1 minuto.'
  } else if (minutos > MAX_MINUTOS_SESION) {
    errores.minutos = 'La duración no puede superar las 24 horas.'
  }

  const notas = String(form.notas ?? '').trim()
  if (notas.length > MAX_NOTAS) errores.notas = `Las notas pueden tener hasta ${MAX_NOTAS} caracteres.`

  return resultado(errores, { paginaFinal: final, minutos, notas: notas || null })
}

// Actualizar el progreso a mano (sin registrar una sesión).
export function validarProgreso(valor, paginasTotales = null) {
  const n = aEntero(valor)
  if (Number.isNaN(n) || n < 0) {
    return { ok: false, error: 'Ingresá un número entero, desde 0.', valor: null }
  }
  if (paginasTotales != null && n > paginasTotales) {
    return { ok: false, error: `El libro tiene ${paginasTotales} páginas.`, valor: null }
  }
  return { ok: true, error: null, valor: n }
}

export function validarObjetivo(valor) {
  const n = aEntero(valor)
  if (Number.isNaN(n) || n < 1) {
    return { ok: false, error: 'Ingresá una cantidad de minutos entera, de 1 en adelante.', valor: null }
  }
  if (n > MAX_OBJETIVO_MINUTOS) {
    return { ok: false, error: 'El objetivo diario no puede superar las 24 horas (1440 minutos).', valor: null }
  }
  return { ok: true, error: null, valor: n }
}

export function validarPuntuacion(valor) {
  const texto = String(valor ?? '').trim()
  if (texto === '') return { ok: true, error: null, valor: null }
  const n = Number(texto.replace(',', '.'))
  if (!Number.isFinite(n) || n < 0 || n > 5 || (n * 2) % 1 !== 0) {
    return { ok: false, error: 'La puntuación va de 0 a 5, de a medio punto (por ejemplo 3,5).', valor: null }
  }
  return { ok: true, error: null, valor: n }
}

// Al terminar una lectura.
// form: { fechaFin, puntuacion, resena, paginasTotales }  ctx: { fechaInicio, hoy }
export function validarTerminar(form, { fechaInicio = null, hoy }) {
  const errores = {}

  validarFechaNoFutura(form.fechaFin, hoy, errores, 'fechaFin')
  if (!errores.fechaFin && fechaInicio && form.fechaFin < fechaInicio) {
    errores.fechaFin = 'No puede ser anterior a la fecha en que empezaste el libro.'
  }

  const p = validarPuntuacion(form.puntuacion)
  if (!p.ok) errores.puntuacion = p.error

  const resena = String(form.resena ?? '').trim()
  if (resena.length > MAX_RESENA) errores.resena = `La reseña puede tener hasta ${MAX_RESENA} caracteres.`

  const t = validarPaginasTotales(form.paginasTotales)
  if (!t.ok) errores.paginasTotales = t.error

  return resultado(errores, {
    fechaFin: form.fechaFin,
    puntuacion: p.valor,
    resena: resena || null,
    paginasTotales: t.valor,
  })
}

// Editar a mano las fechas de una lectura.
// form: { fechaInicio, fechaFin }  ctx: { estado, hoy }
export function validarFechasLectura(form, { estado, hoy }) {
  const errores = {}
  const inicio = form.fechaInicio || null
  const fin = estado === 'terminado' ? form.fechaFin || null : null

  if (inicio) validarFechaNoFutura(inicio, hoy, errores, 'fechaInicio')
  if (fin) validarFechaNoFutura(fin, hoy, errores, 'fechaFin')
  if (!errores.fechaInicio && !errores.fechaFin && inicio && fin && fin < inicio) {
    errores.fechaFin = 'La fecha de finalización no puede ser anterior a la de inicio.'
  }

  return resultado(errores, { fechaInicio: inicio, fechaFin: fin })
}

// Al empezar o agendar una lectura.
// form: { estado, fechaInicio, paginasTotales }  ctx: { hoy }
export function validarEmpezar(form, { hoy }) {
  const errores = {}
  if (form.estado === 'leyendo') validarFechaNoFutura(form.fechaInicio, hoy, errores, 'fechaInicio')
  const t = validarPaginasTotales(form.paginasTotales)
  if (!t.ok) errores.paginasTotales = t.error
  return resultado(errores, {
    estado: form.estado,
    fechaInicio: form.estado === 'leyendo' ? form.fechaInicio : null,
    paginasTotales: t.valor,
  })
}
