import { Link } from 'react-router-dom'
import { calcularProgreso } from '../../lib/trackerCalculos.js'
import { formatearDuracion, formatearNumero, formatearPorcentaje } from '../../lib/trackerFormato.js'
import { formatearFecha } from '../../lib/fechas.js'
import BarraProgreso from './BarraProgreso.jsx'
import EstadoLectura, { ETIQUETAS_FORMATO } from './EstadoLectura.jsx'
import Portada from './Portada.jsx'

// Tarjeta de un libro "Leyendo ahora": portada, progreso y acciones rápidas.
export default function TarjetaLectura({ lectura, estadisticas, cronometroEnEsta, hayCronometro, onRegistrarSesion, onIniciarCronometro }) {
  const libro = lectura.libros
  const total = libro?.paginas ?? null
  const progreso = calcularProgreso(lectura.pagina_actual, total)

  return (
    <article className="tk-tarjeta-lectura">
      <Link to={`/lecturas/${lectura.id}`} className="tk-tarjeta-portada" aria-label={`Ver detalle de ${libro?.titulo}`}>
        <Portada libro={libro} />
      </Link>
      <div className="tk-tarjeta-cuerpo">
        <div className="tk-tarjeta-titulo">
          <Link to={`/lecturas/${lectura.id}`}>{libro?.titulo}</Link>
          {libro?.autor && <span className="tk-tarjeta-autor">{libro.autor}</span>}
        </div>

        <div className="tk-tarjeta-meta">
          <EstadoLectura estado={lectura.estado} />
          {lectura.formato && <span className="tk-chip-info">{ETIQUETAS_FORMATO[lectura.formato]}</span>}
          {cronometroEnEsta && <span className="tk-chip-info tk-chip-activo">⏱ Cronómetro en curso</span>}
        </div>

        <BarraProgreso porcentaje={progreso} etiqueta={`Progreso de ${libro?.titulo}`} />
        <p className="tk-tarjeta-progreso">
          {total != null
            ? `Página ${formatearNumero(lectura.pagina_actual ?? 0)} de ${formatearNumero(total)} · ${formatearPorcentaje(progreso)}`
            : `Página ${formatearNumero(lectura.pagina_actual ?? 0)} · sin total de páginas cargado`}
        </p>
        <p className="tk-tarjeta-detalle">
          {estadisticas
            ? `${formatearDuracion(estadisticas.segundos)} en ${estadisticas.sesiones} ${estadisticas.sesiones === 1 ? 'sesión' : 'sesiones'} · última: ${formatearFecha(estadisticas.ultima)}`
            : 'Todavía sin sesiones registradas'}
        </p>

        <div className="tk-tarjeta-acciones">
          <button type="button" className="tk-btn-chico" onClick={() => onRegistrarSesion(lectura)}>
            + Registrar sesión
          </button>
          <button
            type="button"
            className="tk-btn-chico btn-secundario"
            onClick={() => onIniciarCronometro(lectura)}
            disabled={hayCronometro}
            title={hayCronometro ? 'Ya hay un cronómetro en curso' : 'Iniciar el cronómetro para este libro'}
          >
            ▶ Cronómetro
          </button>
        </div>
      </div>
    </article>
  )
}
