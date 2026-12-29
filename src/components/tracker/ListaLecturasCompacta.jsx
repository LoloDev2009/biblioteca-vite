import { Link } from 'react-router-dom'
import { formatearFecha } from '../../lib/fechas.js'
import { formatearNumero } from '../../lib/trackerFormato.js'
import Portada from './Portada.jsx'

// Lista de filas compactas para "Por leer" y "Terminados".
// `accion`: (lectura) => nodo opcional a la derecha de cada fila.
export default function ListaLecturasCompacta({ lecturas, tipo, accion }) {
  return (
    <ul className="tk-lista-compacta">
      {lecturas.map((l) => (
        <li key={l.id} className="tk-fila-compacta">
          <Link to={`/lecturas/${l.id}`} className="tk-fila-enlace">
            <Portada libro={l.libros} tamano="mini" />
            <span className="tk-fila-texto">
              <span className="tk-fila-titulo">{l.libros?.titulo}</span>
              <span className="tk-fila-sub">
                {[l.libros?.autor, tipo === 'terminado' ? textoTerminado(l) : l.libros?.paginas ? `${formatearNumero(l.libros.paginas)} págs.` : null]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            </span>
          </Link>
          {accion && <span className="tk-fila-accion">{accion(l)}</span>}
        </li>
      ))}
    </ul>
  )
}

function textoTerminado(l) {
  const partes = [l.fecha_fin ? `terminado el ${formatearFecha(l.fecha_fin)}` : 'sin fecha de fin']
  if (l.puntuacion != null) partes.push(`★ ${formatearNumero(Number(l.puntuacion), 1)}`)
  return partes.join(' · ')
}
