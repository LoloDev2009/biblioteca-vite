// Lógica pura del cronómetro de lectura.
//
// REGLA CLAVE: el tiempo transcurrido se calcula SIEMPRE a partir de marcas
// de tiempo (acumulado + ahora − momento en que se reanudó), nunca contando
// "ticks" de un setInterval. Los intervalos se atrasan o se detienen cuando
// la pestaña queda en segundo plano o el celular bloquea la pantalla; las
// marcas de tiempo no. Así el cronómetro es exacto aunque se cierre y se
// vuelva a abrir el navegador.
//
// Estado (se guarda en localStorage como JSON):
//   { v, lecturaId, perfilId, libroTitulo, paginaInicial,
//     inicioEnMs,      // cuándo se inició la sesión
//     acumuladoMs,     // tiempo leído en tramos ya cerrados (antes de pausar)
//     reanudadoEnMs }  // cuándo arrancó el tramo actual; null si está en pausa

import { fechaLocalISO } from './fechas.js'

export const VERSION_CRONOMETRO = 1

export function nuevoCronometro({ lecturaId, perfilId, libroTitulo = '', paginaInicial = 0 }, ahoraMs) {
  return {
    v: VERSION_CRONOMETRO,
    lecturaId,
    perfilId,
    libroTitulo,
    paginaInicial,
    inicioEnMs: ahoraMs,
    acumuladoMs: 0,
    reanudadoEnMs: ahoraMs,
  }
}

export function cronometroCorriendo(c) {
  return c != null && c.reanudadoEnMs != null
}

// Tiempo de lectura efectivo (sin pausas). Nunca negativo: si el reloj del
// dispositivo se corrige hacia atrás, se queda en lo ya acumulado.
export function tiempoTranscurridoMs(c, ahoraMs) {
  if (!c) return 0
  const tramoActual = c.reanudadoEnMs != null ? Math.max(0, ahoraMs - c.reanudadoEnMs) : 0
  return Math.max(0, c.acumuladoMs + tramoActual)
}

export function pausarCronometro(c, ahoraMs) {
  if (!c || c.reanudadoEnMs == null) return c
  return { ...c, acumuladoMs: tiempoTranscurridoMs(c, ahoraMs), reanudadoEnMs: null }
}

export function reanudarCronometro(c, ahoraMs) {
  if (!c || c.reanudadoEnMs != null) return c
  return { ...c, reanudadoEnMs: ahoraMs }
}

// Datos de la sesión terminada, listos para guardar. `fecha` es el día LOCAL
// en que empezó (una sesión que cruza la medianoche cuenta para el día de inicio).
export function cerrarCronometro(c, ahoraMs) {
  const ms = tiempoTranscurridoMs(c, ahoraMs)
  return {
    lecturaId: c.lecturaId,
    perfilId: c.perfilId,
    libroTitulo: c.libroTitulo,
    paginaInicial: c.paginaInicial,
    fecha: fechaLocalISO(new Date(c.inicioEnMs)),
    inicioEn: new Date(c.inicioEnMs).toISOString(),
    finEn: new Date(ahoraMs).toISOString(),
    duracionSegundos: Math.round(ms / 1000),
  }
}

export function serializarCronometro(c) {
  return JSON.stringify(c)
}

const esNumeroFinito = (n) => typeof n === 'number' && Number.isFinite(n)

// Lee el estado guardado. Si está corrupto o es de otra versión devuelve null
// en lugar de romper la página.
export function leerCronometro(texto) {
  if (!texto) return null
  let c
  try {
    c = JSON.parse(texto)
  } catch {
    return null
  }
  if (!c || typeof c !== 'object' || c.v !== VERSION_CRONOMETRO) return null
  if (typeof c.lecturaId !== 'string' || !c.lecturaId) return null
  if (typeof c.perfilId !== 'string' || !c.perfilId) return null
  if (!Number.isInteger(c.paginaInicial) || c.paginaInicial < 0) return null
  if (!esNumeroFinito(c.inicioEnMs) || !esNumeroFinito(c.acumuladoMs) || c.acumuladoMs < 0) return null
  if (c.reanudadoEnMs !== null && !esNumeroFinito(c.reanudadoEnMs)) return null
  return {
    v: VERSION_CRONOMETRO,
    lecturaId: c.lecturaId,
    perfilId: c.perfilId,
    libroTitulo: typeof c.libroTitulo === 'string' ? c.libroTitulo : '',
    paginaInicial: c.paginaInicial,
    inicioEnMs: c.inicioEnMs,
    acumuladoMs: c.acumuladoMs,
    reanudadoEnMs: c.reanudadoEnMs,
  }
}

// ---------------------------------------------------------------------------
// Sesiones pendientes de guardar (el guardado falló: sin conexión, etc.)
// ---------------------------------------------------------------------------

export function leerPendientes(texto) {
  if (!texto) return []
  let lista
  try {
    lista = JSON.parse(texto)
  } catch {
    return []
  }
  if (!Array.isArray(lista)) return []
  return lista.filter(
    (p) =>
      p &&
      typeof p.idLocal === 'string' &&
      typeof p.lecturaId === 'string' &&
      typeof p.fecha === 'string' &&
      Number.isInteger(p.paginaInicial) &&
      Number.isInteger(p.paginaFinal) &&
      Number.isInteger(p.duracionSegundos) &&
      p.duracionSegundos > 0
  )
}

export function nuevoIdLocal() {
  const aleatorio = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`
  return `pend-${aleatorio}`
}
