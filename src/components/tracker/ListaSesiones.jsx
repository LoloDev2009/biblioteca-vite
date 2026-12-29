import { Link } from 'react-router-dom'
import { formatearFecha, formatearHora } from '../../lib/fechas.js'
import { formatearDuracion, formatearNumero, formatearVelocidad } from '../../lib/trackerFormato.js'
import { paginasDeSesion, velocidadPaginasPorHora } from '../../lib/trackerCalculos.js'

// Historial de sesiones. `lecturaPorId` activa el modo "con libro" (calendario);
// `onEliminar` / `onEditarNotas` muestran las acciones (detalle de la lectura).
export default function ListaSesiones({ sesiones, lecturaPorId, onEliminar, onEditarNotas, mostrarFecha = true }) {
  return (
    <ul className="tk-lista-sesiones">
      {sesiones.map((s) => {
        const paginas = paginasDeSesion(s)
        const lectura = lecturaPorId?.[s.lectura_id]
        const horas = s.inicio_en && s.fin_en ? `${formatearHora(s.inicio_en)}–${formatearHora(s.fin_en)}` : null
        return (
          <li key={s.id} className="tk-sesion">
            <div className="tk-sesion-cabecera">
              <span className="tk-sesion-fecha">
                {lectura ? (
                  <Link to={`/lecturas/${lectura.id}`}>{lectura.libros?.titulo}</Link>
                ) : (
                  mostrarFecha && formatearFecha(s.fecha)
                )}
                {lectura && mostrarFecha && <span className="tk-sesion-sub"> · {formatearFecha(s.fecha)}</span>}
                {horas && <span className="tk-sesion-sub"> · {horas}</span>}
              </span>
              {(onEliminar || onEditarNotas) && (
                <span className="tk-sesion-acciones">
                  {onEditarNotas && (
                    <button type="button" className="tk-btn-texto" onClick={() => onEditarNotas(s)}>
                      {s.notas ? 'Editar nota' : 'Agregar nota'}
                    </button>
                  )}
                  {onEliminar && (
                    <button type="button" className="tk-btn-texto tk-btn-texto-peligro" onClick={() => onEliminar(s)}>
                      Eliminar
                    </button>
                  )}
                </span>
              )}
            </div>
            <div className="tk-sesion-datos">
              <span>
                <strong>{formatearNumero(paginas)}</strong> {paginas === 1 ? 'página' : 'páginas'}{' '}
                <span className="tk-sesion-sub">
                  (de la {formatearNumero(s.pagina_inicial)} a la {formatearNumero(s.pagina_final)})
                </span>
              </span>
              <span>{formatearDuracion(s.duracion_segundos)}</span>
              <span>{formatearVelocidad(s.paginas_por_hora != null ? Number(s.paginas_por_hora) : velocidadPaginasPorHora(paginas, s.duracion_segundos))}</span>
              {s.origen === 'cronometro' && <span className="tk-chip-info">⏱ cronómetro</span>}
            </div>
            {s.notas && <p className="tk-sesion-notas">{s.notas}</p>}
          </li>
        )
      })}
    </ul>
  )
}
