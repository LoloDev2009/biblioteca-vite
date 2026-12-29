// Registro del service worker (lo que permite instalar la app y abrirla sin conexión)
// y aviso de versión nueva. El service worker lo genera el build (ver vite.config.js).
import { registerSW } from 'virtual:pwa-register'

const UNA_HORA = 60 * 60 * 1000

let actualizarApp = null
let hayNueva = false
const oyentes = new Set()

export function iniciarPWA() {
  if (actualizarApp || typeof window === 'undefined') return
  actualizarApp = registerSW({
    // Hay una versión nueva ya descargada, esperando a que la persona decida actualizar.
    onNeedRefresh() {
      hayNueva = true
      oyentes.forEach((aviso) => aviso())
    },
    onRegistered(registro) {
      if (!registro) return
      // La app instalada en el iPhone casi nunca se "abre de cero": queda en segundo plano.
      // Por eso, al volver a ella se revisa si hay versión nueva (como mucho una vez por hora).
      let ultimaRevision = Date.now()
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && Date.now() - ultimaRevision > UNA_HORA) {
          ultimaRevision = Date.now()
          registro.update().catch(() => {}) // sin conexión: no pasa nada
        }
      })
    },
    onRegisterError(error) {
      console.error('registro del service worker (PWA):', error)
    },
  })
}

export const hayVersionNueva = () => hayNueva

export function suscribirVersionNueva(aviso) {
  oyentes.add(aviso)
  return () => oyentes.delete(aviso)
}

// Activa la versión nueva y recarga la página.
export function aplicarActualizacion() {
  return actualizarApp?.(true)
}
