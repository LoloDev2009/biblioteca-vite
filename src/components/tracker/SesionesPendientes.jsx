import { useState } from 'react'
import { formatearFecha } from '../../lib/fechas.js'
import { formatearDuracion, formatearNumero } from '../../lib/trackerFormato.js'

// Sesiones cuyo guardado falló (por ejemplo sin conexión) y que quedaron
// guardadas en este dispositivo. Nunca se borran solas: o se reintentan, o
// las descarta la persona.
export default function SesionesPendientes({ pendientes, onReintentar, onDescartar }) {
  const [reintentando, setReintentando] = useState(null)
  if (pendientes.length === 0) return null

  async function reintentar(p) {
    setReintentando(p.idLocal)
    try {
      await onReintentar(p)
    } finally {
      setReintentando(null)
    }
  }

  return (
    <section className="tk-pendientes" role="alert" aria-labelledby="tk-pend-titulo">
      <h3 id="tk-pend-titulo">
        {pendientes.length === 1 ? 'Tenés 1 sesión sin guardar' : `Tenés ${pendientes.length} sesiones sin guardar`}
      </h3>
      <p>No se pudieron guardar en la base de datos, pero están a salvo en este dispositivo.</p>
      <ul>
        {pendientes.map((p) => (
          <li key={p.idLocal}>
            <span>
              <strong>{p.libroTitulo || 'Libro'}</strong> · {formatearFecha(p.fecha)} · {formatearDuracion(p.duracionSegundos)} ·
              págs. {formatearNumero(p.paginaInicial)}–{formatearNumero(p.paginaFinal)}
            </span>
            <span className="tk-pendiente-acciones">
              <button type="button" className="tk-btn-chico" disabled={reintentando === p.idLocal} onClick={() => reintentar(p)}>
                {reintentando === p.idLocal ? 'Guardando…' : 'Reintentar'}
              </button>
              <button type="button" className="tk-btn-chico btn-secundario" disabled={reintentando === p.idLocal} onClick={() => onDescartar(p)}>
                Descartar
              </button>
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}
