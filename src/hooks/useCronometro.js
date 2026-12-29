import { useEffect, useReducer, useSyncExternalStore } from 'react'
import { almacenLocal } from '../lib/almacenamiento.js'
import { cronometroCorriendo, nuevoIdLocal, tiempoTranscurridoMs } from '../lib/cronometro.js'
import { crearStoreCronometro } from '../lib/cronometroStore.js'

// Un único almacén para toda la app (creado la primera vez que se usa).
let store = null
function obtenerStore() {
  if (!store) {
    store = crearStoreCronometro({ almacen: almacenLocal() })
    // Otra pestaña cambió el cronómetro: lo releemos.
    if (typeof window !== 'undefined') {
      window.addEventListener('storage', (e) => {
        if (e.key === null || e.key.startsWith('biblioteca:')) store.refrescarDesdeAlmacen()
      })
    }
  }
  return store
}

const suscribir = (fn) => obtenerStore().suscribir(fn)
const instantanea = () => obtenerStore().getSnapshot()

// Estado del cronómetro de lectura + acciones. Todos los componentes que lo
// usan comparten el mismo cronómetro (se actualizan juntos).
export function useCronometro() {
  const { cronometro, pendientes, persistente } = useSyncExternalStore(suscribir, instantanea, instantanea)
  const corriendo = cronometroCorriendo(cronometro)
  const [, redibujar] = useReducer((n) => n + 1, 0)

  // El intervalo SOLO redibuja el reloj; el tiempo real sale de las marcas de
  // tiempo (ver lib/cronometro.js), así que si el navegador lo frena no se
  // pierde nada. Al volver a la pestaña se redibuja al instante.
  useEffect(() => {
    if (!corriendo) return undefined
    const id = setInterval(redibujar, 1000)
    const alVolver = () => {
      if (document.visibilityState === 'visible') redibujar()
    }
    document.addEventListener('visibilitychange', alVolver)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', alVolver)
    }
  }, [corriendo])

  const s = obtenerStore()
  return {
    cronometro,
    pendientes,
    persistente,
    corriendo,
    transcurridoMs: tiempoTranscurridoMs(cronometro, Date.now()),
    iniciar: (datos) => s.iniciar(datos),
    pausar: () => s.pausar(),
    reanudar: () => s.reanudar(),
    descartar: () => s.descartar(),
    cerrar: () => s.cerrar(),
    agregarPendiente: (sesion) => s.agregarPendiente({ ...sesion, idLocal: nuevoIdLocal(), creadoMs: Date.now() }),
    quitarPendiente: (idLocal) => s.quitarPendiente(idLocal),
  }
}
