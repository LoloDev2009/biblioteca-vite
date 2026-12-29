import { useState, useSyncExternalStore } from 'react'
import { almacenLocal } from '../lib/almacenamiento.js'
import { debeSugerirInstalacion, leerEntorno } from '../lib/plataforma.js'
import { aplicarActualizacion, hayVersionNueva, suscribirVersionNueva } from '../pwa/registro.js'
import '../pwa.css'

export const CLAVE_AVISO_INSTALAR = 'biblioteca:pwa-aviso-instalar-oculto'

// Dos avisos discretos, abajo de todo:
//  1. «Hay una versión nueva» (con botón para actualizar cuando quieras).
//  2. En iPhone/iPad, desde el navegador y sin instalar: cómo agregar la app a la pantalla de inicio.
//     iOS no tiene botón de «instalar»: hay que hacerlo a mano desde Compartir.
export default function AvisosPWA() {
  const versionNueva = useSyncExternalStore(suscribirVersionNueva, hayVersionNueva, () => false)
  const [almacen] = useState(almacenLocal)
  const [ocultoInstalar, setOcultoInstalar] = useState(() => almacen.leer(CLAVE_AVISO_INSTALAR) === '1')
  const [actualizando, setActualizando] = useState(false)
  const [sugerirInstalar] = useState(() => debeSugerirInstalacion(leerEntorno()))

  function ocultarAvisoInstalar() {
    almacen.escribir(CLAVE_AVISO_INSTALAR, '1')
    setOcultoInstalar(true)
  }

  if (versionNueva) {
    return (
      <div className="pwa-aviso" role="status">
        <span className="pwa-aviso-texto">Hay una versión nueva de Mi Biblioteca.</span>
        <button
          type="button"
          className="pwa-aviso-boton"
          disabled={actualizando}
          onClick={() => {
            setActualizando(true)
            aplicarActualizacion()
          }}
        >
          {actualizando ? 'Actualizando…' : 'Actualizar'}
        </button>
      </div>
    )
  }

  if (sugerirInstalar && !ocultoInstalar) {
    return (
      <div className="pwa-aviso" role="note">
        <span className="pwa-aviso-texto">
          Para usarla como una app, tocá <strong>Compartir</strong> (el cuadrado con la flecha ⬆︎) y elegí{' '}
          <strong>«Agregar a inicio»</strong>.
        </span>
        <button type="button" className="pwa-aviso-boton pwa-aviso-secundario" onClick={ocultarAvisoInstalar}>
          Entendido
        </button>
      </div>
    )
  }

  return null
}
