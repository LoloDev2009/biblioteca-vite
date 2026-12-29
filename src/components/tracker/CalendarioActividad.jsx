import { useEffect, useMemo, useRef, useState } from 'react'
import {
  NOMBRES_DIAS_CORTOS,
  NOMBRES_MESES_CORTOS,
  anioDe,
  formatearFechaLarga,
} from '../../lib/fechas.js'
import { construirCalendario, indiceDeSemana } from '../../lib/trackerCalculos.js'
import { formatearDuracion, formatearNumero } from '../../lib/trackerFormato.js'
import ListaSesiones from './ListaSesiones.jsx'

// Calendario anual de actividad (estilo "contribuciones" de GitHub): una celda
// por día, con más color cuanto más se leyó ese día. Un punto marca los días en
// que se cumplió el objetivo. Al tocar un día se ven sus sesiones.
export default function CalendarioActividad({ sesiones, porDia, objetivos, lecturaPorId, hoy }) {
  const anioActual = anioDe(hoy)
  const [anio, setAnio] = useState(anioActual)
  const [seleccionado, setSeleccionado] = useState(null)
  const scrollRef = useRef(null)

  const primerAnio = useMemo(() => {
    let min = anioActual
    for (const s of sesiones) min = Math.min(min, anioDe(s.fecha))
    return min
  }, [sesiones, anioActual])

  const calendario = useMemo(() => construirCalendario({ anio, porDia, objetivos }), [anio, porDia, objetivos])

  const resumenAnio = useMemo(() => {
    let dias = 0
    let segundos = 0
    for (const [fecha, d] of Object.entries(porDia)) {
      if (anioDe(fecha) === anio) {
        dias += 1
        segundos += d.segundos
      }
    }
    return { dias, segundos }
  }, [porDia, anio])

  // Al abrir el año actual, deja a la vista la semana de hoy (en el celular el
  // calendario es más ancho que la pantalla y se desplaza).
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    if (anio === anioActual) {
      const columna = indiceDeSemana(anio, hoy)
      const ancho = el.scrollWidth / calendario.semanas.length
      el.scrollLeft = Math.max(0, columna * ancho - el.clientWidth / 2)
    } else {
      el.scrollLeft = 0
    }
  }, [anio, anioActual, hoy, calendario.semanas.length])

  function cambiarAnio(nuevo) {
    setAnio(nuevo)
    setSeleccionado(null)
  }

  const sesionesDelDia = useMemo(
    () => (seleccionado ? sesiones.filter((s) => s.fecha === seleccionado.fecha) : []),
    [sesiones, seleccionado]
  )

  return (
    <section className="tk-panel tk-calendario" aria-labelledby="tk-cal-titulo">
      <div className="tk-panel-cabecera">
        <h3 id="tk-cal-titulo">Calendario de lectura</h3>
        <div className="tk-selector-anio">
          <button type="button" className="tk-btn-icono btn-secundario" onClick={() => cambiarAnio(anio - 1)} disabled={anio <= primerAnio} aria-label="Año anterior">
            ‹
          </button>
          <strong aria-live="polite">{anio}</strong>
          <button type="button" className="tk-btn-icono btn-secundario" onClick={() => cambiarAnio(anio + 1)} disabled={anio >= anioActual} aria-label="Año siguiente">
            ›
          </button>
        </div>
      </div>

      <p className="tk-cal-resumen">
        {resumenAnio.dias === 0
          ? 'Sin lectura registrada este año.'
          : `${formatearNumero(resumenAnio.dias)} ${resumenAnio.dias === 1 ? 'día' : 'días'} de lectura · ${formatearDuracion(resumenAnio.segundos)}`}
      </p>

      <div className="tk-cal-cuerpo">
        <div className="tk-cal-dias" aria-hidden="true">
          {NOMBRES_DIAS_CORTOS.map((d, i) => (
            <span key={d}>{i % 2 === 0 ? d : ''}</span>
          ))}
        </div>
        <div className="tk-cal-scroll" ref={scrollRef} tabIndex={0} aria-label={`Calendario de actividad ${anio}`}>
          <div className="tk-cal-meses" aria-hidden="true" style={{ gridTemplateColumns: `repeat(${calendario.semanas.length}, var(--tk-celda))` }}>
            {calendario.etiquetasMeses.map((m) => (
              <span key={m.mes} style={{ gridColumn: m.semana + 1 }}>
                {NOMBRES_MESES_CORTOS[m.mes - 1]}
              </span>
            ))}
          </div>
          <div className="tk-cal-grid" style={{ gridTemplateColumns: `repeat(${calendario.semanas.length}, var(--tk-celda))` }}>
            {calendario.semanas.map((semana, i) =>
              semana.map((celda, j) =>
                celda ? (
                  <button
                    key={celda.fecha}
                    type="button"
                    className={[
                      'tk-cal-dia',
                      `tk-nivel-${celda.nivel}`,
                      celda.cumplido ? 'tk-cumplido' : '',
                      celda.fecha === hoy ? 'tk-hoy' : '',
                      seleccionado?.fecha === celda.fecha ? 'tk-seleccionado' : '',
                    ].join(' ')}
                    style={{ gridColumn: i + 1, gridRow: j + 1 }}
                    aria-pressed={seleccionado?.fecha === celda.fecha}
                    aria-label={`${formatearFechaLarga(celda.fecha)}: ${celda.segundos > 0 ? formatearDuracion(celda.segundos) : 'sin lectura'}${celda.cumplido ? ', objetivo cumplido' : ''}`}
                    title={`${formatearFechaLarga(celda.fecha)} · ${celda.segundos > 0 ? formatearDuracion(celda.segundos) : 'sin lectura'}`}
                    onClick={() => setSeleccionado(seleccionado?.fecha === celda.fecha ? null : celda)}
                  />
                ) : (
                  <span key={`v-${i}-${j}`} className="tk-cal-vacio" style={{ gridColumn: i + 1, gridRow: j + 1 }} aria-hidden="true" />
                )
              )
            )}
          </div>
        </div>
      </div>

      <div className="tk-cal-leyenda" aria-hidden="true">
        <span>Menos</span>
        {[0, 1, 2, 3, 4].map((n) => (
          <span key={n} className={`tk-cal-dia tk-cal-muestra tk-nivel-${n}`} />
        ))}
        <span>Más</span>
        <span className="tk-cal-muestra-meta">
          <span className="tk-cal-dia tk-cal-muestra tk-nivel-2 tk-cumplido" /> objetivo cumplido
        </span>
      </div>

      {seleccionado && (
        <div className="tk-cal-detalle" role="region" aria-live="polite" aria-label="Sesiones del día seleccionado">
          <h4>{formatearFechaLarga(seleccionado.fecha)}</h4>
          {sesionesDelDia.length === 0 ? (
            <p className="vacio">No registraste lectura ese día.</p>
          ) : (
            <ListaSesiones sesiones={sesionesDelDia} lecturaPorId={lecturaPorId} mostrarFecha={false} />
          )}
        </div>
      )}
    </section>
  )
}
