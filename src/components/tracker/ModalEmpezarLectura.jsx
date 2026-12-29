import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { listarLibros } from '../../lib/libros'
import { guardarPaginasTotales, iniciarLectura } from '../../lib/seguimiento'
import { mensajeDeError } from '../../lib/errores.js'
import { validarEmpezar } from '../../lib/trackerValidaciones.js'
import { toast } from '../../lib/toast'
import { formatearNumero } from '../../lib/trackerFormato.js'
import Campo from './Campo.jsx'
import EstadoLectura from './EstadoLectura.jsx'
import ModalBase from './ModalBase.jsx'

function normalizar(texto) {
  return String(texto ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
}

const MAX_RESULTADOS = 40

// Elegir un libro de la biblioteca y empezarlo (o agendarlo) para un perfil.
// Se usa desde el Reading Tracker (perfil fijo) y, en la Etapa 4, desde el
// catálogo (`libroInicial` ya elegido y `permitirElegirPerfil`).
export default function ModalEmpezarLectura({
  abierto,
  perfiles,
  perfilId,
  permitirElegirPerfil = false,
  lecturas = [],
  libroInicial = null,
  hoy,
  onCerrar,
  onCreada,
}) {
  return (
    <ModalBase abierto={abierto} titulo="Empezar una lectura" onCerrar={onCerrar} ancho="ancho">
      <Contenido
        perfiles={perfiles}
        perfilId={perfilId}
        permitirElegirPerfil={permitirElegirPerfil}
        lecturas={lecturas}
        libroInicial={libroInicial}
        hoy={hoy}
        onCerrar={onCerrar}
        onCreada={onCreada}
      />
    </ModalBase>
  )
}

function Contenido({ perfiles, perfilId, permitirElegirPerfil, lecturas, libroInicial, hoy, onCerrar, onCreada }) {
  const [libros, setLibros] = useState([])
  const [cargando, setCargando] = useState(!libroInicial)
  const [errorCarga, setErrorCarga] = useState(null)
  const [busqueda, setBusqueda] = useState('')
  const [libro, setLibro] = useState(libroInicial)
  const [perfilElegido, setPerfilElegido] = useState(perfilId)
  const [estado, setEstado] = useState('leyendo')
  const [formato, setFormato] = useState('')
  const [fechaInicio, setFechaInicio] = useState(hoy)
  const [paginasTotales, setPaginasTotales] = useState('')
  const [errores, setErrores] = useState({})
  const [errorGeneral, setErrorGeneral] = useState(null)
  const [guardando, setGuardando] = useState(false)

  function cargarLibros() {
    setCargando(true)
    setErrorCarga(null)
    listarLibros()
      .then(setLibros)
      .catch((err) => {
        console.error('cargarLibros (ModalEmpezarLectura):', err)
        setErrorCarga('No pudimos cargar tus libros.')
      })
      .finally(() => setCargando(false))
  }

  useEffect(() => {
    if (!libroInicial) cargarLibros()
  }, [libroInicial])

  const estadoPorLibro = useMemo(() => {
    const mapa = {}
    for (const l of lecturas) if (l.perfil_id === perfilElegido) mapa[l.libro_id] = l
    return mapa
  }, [lecturas, perfilElegido])

  const resultados = useMemo(() => {
    const q = normalizar(busqueda).trim()
    const filtrados = q
      ? libros.filter((l) => normalizar(`${l.titulo} ${l.autor ?? ''} ${l.saga ?? ''}`).includes(q))
      : libros
    return filtrados.slice(0, MAX_RESULTADOS)
  }, [libros, busqueda])

  const existente = libro ? estadoPorLibro[libro.id] : null
  const bloqueadoPorEstado =
    existente && (existente.estado === 'terminado' || existente.estado === estado || (existente.estado === 'leyendo' && estado === 'por_leer'))

  async function confirmar(e) {
    e.preventDefault()
    if (guardando || !libro) return
    setErrorGeneral(null)
    const v = validarEmpezar({ estado, fechaInicio, paginasTotales }, { hoy })
    setErrores(v.errores)
    if (!v.ok) return

    setGuardando(true)
    try {
      if (v.valor.paginasTotales && libro.paginas == null) {
        await guardarPaginasTotales(libro.id, v.valor.paginasTotales)
      }
      const lectura = await iniciarLectura({
        libroId: libro.id,
        perfilId: perfilElegido,
        estado: v.valor.estado,
        fechaInicio: v.valor.fechaInicio,
        formato: formato || null,
      })
      toast.success(estado === 'leyendo' ? `Empezaste «${libro.titulo}».` : `«${libro.titulo}» quedó en tu lista de por leer.`)
      onCreada?.(lectura)
      onCerrar()
    } catch (err) {
      console.error('confirmar (ModalEmpezarLectura):', err)
      setErrorGeneral(mensajeDeError(err, 'No pudimos guardar la lectura.'))
    } finally {
      setGuardando(false)
    }
  }

  // Paso 1: elegir el libro
  if (!libro) {
    return (
      <>
        <label className="tk-campo">
          <span className="tk-campo-etiqueta">Buscá en tu biblioteca</span>
          <input type="search" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Título, autor o saga" autoComplete="off" />
        </label>
        {cargando && <p className="vacio">Cargando tus libros…</p>}
        {errorCarga && (
          <p className="error" role="alert">
            {errorCarga}{' '}
            <button type="button" className="tk-btn-texto" onClick={cargarLibros}>
              Reintentar
            </button>
          </p>
        )}
        {!cargando && !errorCarga && resultados.length === 0 && (
          <p className="vacio">{libros.length === 0 ? 'Todavía no cargaste libros.' : 'No encontramos libros con esa búsqueda.'}</p>
        )}
        <ul className="tk-selector-libros">
          {resultados.map((l) => {
            const lec = estadoPorLibro[l.id]
            return (
              <li key={l.id}>
                <button type="button" className="tk-libro-opcion" onClick={() => setLibro(l)}>
                  <span className="tk-fila-titulo">{l.titulo}</span>
                  <span className="tk-fila-sub">
                    {[l.autor, l.paginas ? `${formatearNumero(l.paginas)} págs.` : 'sin páginas cargadas'].filter(Boolean).join(' · ')}
                  </span>
                  {lec && <EstadoLectura estado={lec.estado} />}
                </button>
              </li>
            )
          })}
        </ul>
        <div className="modal-acciones">
          <button type="button" className="btn-secundario" onClick={onCerrar}>
            Cancelar
          </button>
        </div>
      </>
    )
  }

  // Paso 2: datos de la lectura
  return (
    <form onSubmit={confirmar} noValidate>
      <div className="tk-libro-elegido">
        <strong>{libro.titulo}</strong>
        {libro.autor && <span className="tk-sesion-sub"> · {libro.autor}</span>}
        {!libroInicial && (
          <button type="button" className="tk-btn-texto" onClick={() => setLibro(null)} disabled={guardando}>
            Cambiar libro
          </button>
        )}
      </div>

      {permitirElegirPerfil && perfiles.length > 1 && (
        <Campo etiqueta="Perfil de lectura">
          <select value={perfilElegido} onChange={(e) => setPerfilElegido(e.target.value)} disabled={guardando}>
            {perfiles.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nombre}
              </option>
            ))}
          </select>
        </Campo>
      )}

      <fieldset className="tk-campo tk-opciones">
        <legend className="tk-campo-etiqueta">¿Qué querés hacer?</legend>
        <label className={`chip-filtro ${estado === 'leyendo' ? 'activo' : ''}`}>
          <input type="radio" name="estado" checked={estado === 'leyendo'} onChange={() => setEstado('leyendo')} className="tk-radio-oculto" />
          Empezar a leerlo
        </label>
        <label className={`chip-filtro ${estado === 'por_leer' ? 'activo' : ''}`}>
          <input type="radio" name="estado" checked={estado === 'por_leer'} onChange={() => setEstado('por_leer')} className="tk-radio-oculto" />
          Agendarlo para después
        </label>
      </fieldset>

      {existente && (
        <p className="tk-aviso" role="status">
          {existente.estado === 'terminado' && 'Este libro ya figura como terminado para este perfil. Podés reabrirlo desde su detalle. '}
          {existente.estado === 'leyendo' && 'Ya lo estás leyendo con este perfil. '}
          {existente.estado === 'por_leer' && estado === 'por_leer' && 'Ya está en tu lista de por leer. '}
          <Link to={`/lecturas/${existente.id}`}>Ver detalle</Link>
        </p>
      )}

      {estado === 'leyendo' && (
        <Campo etiqueta="Fecha de inicio" error={errores.fechaInicio}>
          <input type="date" value={fechaInicio} max={hoy} onChange={(e) => setFechaInicio(e.target.value)} disabled={guardando} />
        </Campo>
      )}

      <Campo etiqueta="Formato (opcional)">
        <select value={formato} onChange={(e) => setFormato(e.target.value)} disabled={guardando}>
          <option value="">Sin especificar</option>
          <option value="fisico">Físico</option>
          <option value="ebook">eBook</option>
        </select>
      </Campo>

      {libro.paginas == null && (
        <Campo
          etiqueta="Total de páginas (opcional)"
          ayuda="Este libro no tiene las páginas cargadas. Con ese dato podemos calcular tu progreso."
          error={errores.paginasTotales}
        >
          <input type="number" inputMode="numeric" min="1" value={paginasTotales} onChange={(e) => setPaginasTotales(e.target.value)} disabled={guardando} />
        </Campo>
      )}

      {errorGeneral && (
        <p className="error" role="alert">
          {errorGeneral}
        </p>
      )}

      <div className="modal-acciones">
        <button type="button" className="btn-secundario" onClick={onCerrar} disabled={guardando}>
          Cancelar
        </button>
        <button type="submit" disabled={guardando || bloqueadoPorEstado}>
          {guardando ? 'Guardando…' : estado === 'leyendo' ? 'Empezar lectura' : 'Agendar'}
        </button>
      </div>
    </form>
  )
}
