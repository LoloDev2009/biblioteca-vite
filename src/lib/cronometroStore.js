// Almacén del cronómetro: guarda el estado en localStorage y avisa a los
// componentes cuando cambia. Es un único almacén para toda la app, así que el
// Dashboard y el Detalle de una lectura ven siempre el mismo cronómetro, y
// también se sincroniza entre pestañas del mismo navegador.
//
// Se escribe en localStorage solo cuando el usuario inicia, pausa, reanuda o
// descarta (no en cada segundo): como el tiempo se calcula con marcas de
// tiempo, no hace falta.

import { almacenFunciona } from './almacenamiento.js'
import {
  cerrarCronometro,
  leerCronometro,
  leerPendientes,
  nuevoCronometro,
  pausarCronometro,
  reanudarCronometro,
  serializarCronometro,
} from './cronometro.js'

export const CLAVE_CRONOMETRO = 'biblioteca:cronometro'
export const CLAVE_PENDIENTES = 'biblioteca:sesiones-pendientes'

export function crearStoreCronometro({ almacen, reloj = () => Date.now() }) {
  const persistente = almacenFunciona(almacen)
  const oyentes = new Set()

  function leerTodo() {
    return {
      cronometro: leerCronometro(almacen.leer(CLAVE_CRONOMETRO)),
      pendientes: leerPendientes(almacen.leer(CLAVE_PENDIENTES)),
      persistente,
    }
  }

  let snap = leerTodo()

  function emitir() {
    oyentes.forEach((fn) => fn())
  }

  function fijarCronometro(c) {
    snap = { ...snap, cronometro: c }
    if (c) almacen.escribir(CLAVE_CRONOMETRO, serializarCronometro(c))
    else almacen.borrar(CLAVE_CRONOMETRO)
    emitir()
  }

  function fijarPendientes(lista) {
    snap = { ...snap, pendientes: lista }
    if (lista.length > 0) almacen.escribir(CLAVE_PENDIENTES, JSON.stringify(lista))
    else almacen.borrar(CLAVE_PENDIENTES)
    emitir()
  }

  return {
    // Referencia estable mientras no haya cambios (lo exige useSyncExternalStore).
    getSnapshot: () => snap,

    suscribir(fn) {
      oyentes.add(fn)
      return () => oyentes.delete(fn)
    },

    // Otra pestaña cambió el almacenamiento: volvemos a leerlo.
    refrescarDesdeAlmacen() {
      snap = leerTodo()
      emitir()
    },

    // Solo hay un cronómetro por dispositivo. Devuelve false si ya había uno.
    iniciar(datos) {
      if (snap.cronometro) return false
      fijarCronometro(nuevoCronometro(datos, reloj()))
      return true
    },

    pausar() {
      if (snap.cronometro) fijarCronometro(pausarCronometro(snap.cronometro, reloj()))
    },

    reanudar() {
      if (snap.cronometro) fijarCronometro(reanudarCronometro(snap.cronometro, reloj()))
    },

    descartar() {
      if (snap.cronometro) fijarCronometro(null)
    },

    // Congela el tiempo (pausa) y devuelve el resumen de la sesión para
    // confirmarla. Si la persona cancela, el cronómetro queda en pausa.
    cerrar() {
      if (!snap.cronometro) return null
      const ahora = reloj()
      fijarCronometro(pausarCronometro(snap.cronometro, ahora))
      return cerrarCronometro(snap.cronometro, ahora)
    },

    agregarPendiente(pendiente) {
      fijarPendientes([...snap.pendientes, pendiente])
    },

    quitarPendiente(idLocal) {
      fijarPendientes(snap.pendientes.filter((p) => p.idLocal !== idLocal))
    },
  }
}
