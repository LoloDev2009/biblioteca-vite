import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { listarLibros, listarValoresFiltro, actualizarLibro, eliminarLibro } from '../lib/libros'
import { listarPrestamosActivosPorLibro, prestarLibro } from '../lib/prestamos'
import { listarPerfiles } from '../lib/perfiles'
import { listarLecturasPorLibroConEstado, marcarLeidoPor, quitarLecturaDe } from '../lib/lecturas'
import { contarSesionesDeLectura } from '../lib/seguimiento'
import { almacenLocal } from '../lib/almacenamiento.js'
import { CLAVE_PERFIL_TRACKER, elegirPerfilInicial } from '../lib/perfilTracker.js'
import { fechaLocalISO } from '../lib/fechas.js'
import { toast } from '../lib/toast'
import ModalConfirmacion from '../components/ModalConfirmacion.jsx'
import ModalInput from '../components/ModalInput.jsx'
import EmptyState from '../components/EmptyState.jsx'
import ErrorState from '../components/ErrorState.jsx'
import ModalEmpezarLectura from '../components/tracker/ModalEmpezarLectura.jsx'
import '../tracker.css'

const OPCIONES_ORDEN = [
  { valor: 'titulo-asc', etiqueta: 'Título (A-Z)', ordenPor: 'titulo', ordenAsc: true },
  { valor: 'titulo-desc', etiqueta: 'Título (Z-A)', ordenPor: 'titulo', ordenAsc: false },
  { valor: 'autor-asc', etiqueta: 'Autor (A-Z)', ordenPor: 'autor', ordenAsc: true },
  { valor: 'autor-desc', etiqueta: 'Autor (Z-A)', ordenPor: 'autor', ordenAsc: false },
  { valor: 'anio-asc', etiqueta: 'Año ascendente', ordenPor: 'anio_publicacion', ordenAsc: true },
  { valor: 'anio-desc', etiqueta: 'Año descendente', ordenPor: 'anio_publicacion', ordenAsc: false },
  { valor: 'creado_en-desc', etiqueta: 'Agregado recientemente', ordenPor: 'creado_en', ordenAsc: false },
  { valor: 'creado_en-asc', etiqueta: 'Agregado más antiguo', ordenPor: 'creado_en', ordenAsc: true },
]

const CLAVE_ORDEN = 'biblioteca:orden'
const CLAVE_VISTA = 'biblioteca:vista'

function vistaInicial() {
  const guardada = localStorage.getItem(CLAVE_VISTA)
  if (guardada) return guardada
  // En mobile, arrancar en lista es más cómodo que la cuadrícula.
  return window.innerWidth < 640 ? 'lista' : 'cuadricula'
}

export default function Catalogo() {
  const navigate = useNavigate()
  const [libros, setLibros] = useState([])
  const [prestamosPorLibro, setPrestamosPorLibro] = useState({})
  const [mapaLecturas, setMapaLecturas] = useState({}) // libro -> perfiles que lo TERMINARON
  const [mapaLeyendo, setMapaLeyendo] = useState({}) // libro -> perfiles que lo están leyendo ahora
  const [filasLecturas, setFilasLecturas] = useState([])
  const [libroAEmpezar, setLibroAEmpezar] = useState(null)
  const [quitarLectura, setQuitarLectura] = useState(null) // { libro, perfil, sesiones }
  const [quitandoLectura, setQuitandoLectura] = useState(false)
  const [perfiles, setPerfiles] = useState([])
  const [leidoPor, setLeidoPor] = useState('')
  const [opciones, setOpciones] = useState({ generos: [], autores: [], sagas: [], idiomas: [], estantes: [] })
  const [busqueda, setBusqueda] = useState('')
  const [genero, setGenero] = useState('')
  const [autor, setAutor] = useState('')
  const [saga, setSaga] = useState('')
  const [idioma, setIdioma] = useState('')
  const [estante, setEstante] = useState('')
  const [estadoLectura, setEstadoLectura] = useState('todos') // todos | leidos | sinLeer | leyendo
  const [estadoPrestamo, setEstadoPrestamo] = useState('todos') // todos | disponibles | prestados
  const [soloFavoritos, setSoloFavoritos] = useState(false)
  const [orden, setOrden] = useState(() => {
    const guardado = localStorage.getItem(CLAVE_ORDEN)
    return OPCIONES_ORDEN.some((o) => o.valor === guardado) ? guardado : 'titulo-asc'
  })
  const [vista, setVista] = useState(vistaInicial)
  const [mostrarMasFiltros, setMostrarMasFiltros] = useState(false)
  const [menuAbiertoId, setMenuAbiertoId] = useState(null)
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState(null)
  const [libroAEliminar, setLibroAEliminar] = useState(null)
  const [eliminando, setEliminando] = useState(false)
  const [libroAPrestar, setLibroAPrestar] = useState(null)
  const [nombrePrestamo, setNombrePrestamo] = useState('')
  const [prestando, setPrestando] = useState(false)

  useEffect(() => {
    listarValoresFiltro().then((data) => {
      setOpciones({
        generos: [...new Set(data.map((l) => l.genero).filter(Boolean))].sort(),
        autores: [...new Set(data.map((l) => l.autor).filter(Boolean))].sort(),
        sagas: [...new Set(data.map((l) => l.saga).filter(Boolean))].sort(),
        idiomas: [...new Set(data.map((l) => l.idioma).filter(Boolean))].sort(),
        estantes: [...new Set(data.map((l) => l.estante).filter(Boolean))].sort(),
      })
    })
    listarPerfiles().then(setPerfiles)
  }, [])

  useEffect(() => {
    const timeout = setTimeout(() => {
      cargar()
    }, 250)
    return () => clearTimeout(timeout)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busqueda, genero, autor, saga, idioma, estante, estadoLectura, estadoPrestamo, soloFavoritos, leidoPor, orden])

  useEffect(() => {
    localStorage.setItem(CLAVE_ORDEN, orden)
  }, [orden])

  useEffect(() => {
    localStorage.setItem(CLAVE_VISTA, vista)
  }, [vista])

  // Cierra el menú de acciones rápidas al hacer clic en cualquier otro lado
  // o al presionar Escape.
  useEffect(() => {
    function cerrar() {
      setMenuAbiertoId(null)
    }
    function cerrarConEscape(e) {
      if (e.key === 'Escape') setMenuAbiertoId(null)
    }
    document.addEventListener('click', cerrar)
    document.addEventListener('keydown', cerrarConEscape)
    return () => {
      document.removeEventListener('click', cerrar)
      document.removeEventListener('keydown', cerrarConEscape)
    }
  }, [])

  async function cargar() {
    setCargando(true)
    try {
      const opcionOrden = OPCIONES_ORDEN.find((o) => o.valor === orden) || OPCIONES_ORDEN[0]
      const [data, mapaPrestamos, estadoLecturas] = await Promise.all([
        listarLibros({
          busqueda,
          genero,
          autor,
          saga,
          idioma,
          estante,
          favorito: soloFavoritos ? true : undefined,
          ordenPor: opcionOrden.ordenPor,
          ordenAsc: opcionOrden.ordenAsc,
        }),
        listarPrestamosActivosPorLibro(),
        listarLecturasPorLibroConEstado(),
      ])
      const mapaLecturasNueva = estadoLecturas.leidos

      let resultado = data
      if (estadoPrestamo === 'prestados') resultado = resultado.filter((l) => mapaPrestamos[l.id])
      if (estadoPrestamo === 'disponibles') resultado = resultado.filter((l) => !mapaPrestamos[l.id])
      if (estadoLectura === 'leidos') resultado = resultado.filter((l) => (mapaLecturasNueva[l.id]?.length || 0) > 0)
      if (estadoLectura === 'sinLeer') resultado = resultado.filter((l) => !(mapaLecturasNueva[l.id]?.length > 0))
      if (estadoLectura === 'leyendo') resultado = resultado.filter((l) => (estadoLecturas.leyendo[l.id]?.length || 0) > 0)
      if (leidoPor) resultado = resultado.filter((l) => (mapaLecturasNueva[l.id] || []).includes(leidoPor))

      setLibros(resultado)
      setPrestamosPorLibro(mapaPrestamos)
      setMapaLecturas(mapaLecturasNueva)
      setMapaLeyendo(estadoLecturas.leyendo)
      setFilasLecturas(estadoLecturas.filas)
      setError(null)
    } catch (err) {
      console.error('cargar (Catalogo):', err)
      setError('No pudimos cargar el catálogo. Revisá la conexión con Supabase.')
    } finally {
      setCargando(false)
    }
  }

  function limpiarFiltrosExtra() {
    setAutor('')
    setSaga('')
    setIdioma('')
    setEstante('')
    setLeidoPor('')
  }

  function limpiarTodo() {
    setBusqueda('')
    setGenero('')
    limpiarFiltrosExtra()
    setEstadoLectura('todos')
    setEstadoPrestamo('todos')
    setSoloFavoritos(false)
  }

  const hayFiltrosExtra = autor || saga || idioma || estante || leidoPor

  // Chips de filtros activos, cada uno con su función para sacarlo individualmente.
  const chips = [
    busqueda && { etiqueta: `Buscar: ${busqueda}`, quitar: () => setBusqueda('') },
    genero && { etiqueta: `Género: ${genero}`, quitar: () => setGenero('') },
    autor && { etiqueta: `Autor: ${autor}`, quitar: () => setAutor('') },
    saga && { etiqueta: `Saga: ${saga}`, quitar: () => setSaga('') },
    idioma && { etiqueta: `Idioma: ${idioma}`, quitar: () => setIdioma('') },
    estante && { etiqueta: `Estante: ${estante}`, quitar: () => setEstante('') },
    leidoPor && {
      etiqueta: `Leído por: ${perfiles.find((p) => p.id === leidoPor)?.nombre || ''}`,
      quitar: () => setLeidoPor(''),
    },
    estadoLectura !== 'todos' && {
      etiqueta: estadoLectura === 'leidos' ? 'Leídos' : estadoLectura === 'leyendo' ? 'Leyendo ahora' : 'Sin leer',
      quitar: () => setEstadoLectura('todos'),
    },
    estadoPrestamo !== 'todos' && {
      etiqueta: estadoPrestamo === 'prestados' ? 'Prestados' : 'Disponibles',
      quitar: () => setEstadoPrestamo('todos'),
    },
    soloFavoritos && { etiqueta: 'Favoritos', quitar: () => setSoloFavoritos(false) },
  ].filter(Boolean)

  async function handleToggleFavorito(e, libro) {
    e.preventDefault()
    e.stopPropagation()
    setLibros((prev) => prev.map((l) => (l.id === libro.id ? { ...l, favorito: !l.favorito } : l)))
    try {
      await actualizarLibro(libro.id, { favorito: !libro.favorito })
    } catch (err) {
      console.error('handleToggleFavorito:', err)
      setLibros((prev) => prev.map((l) => (l.id === libro.id ? { ...l, favorito: libro.favorito } : l)))
      toast.error('No pudimos actualizar el favorito.')
    }
  }

  function handleAbrirMenu(e, libroId) {
    e.preventDefault()
    e.stopPropagation()
    setMenuAbiertoId((actual) => (actual === libroId ? null : libroId))
  }

  // Vuelve a pedir quién leyó / está leyendo cada libro (sin recargar todo el catálogo).
  async function recargarLecturas() {
    try {
      const estado = await listarLecturasPorLibroConEstado()
      setMapaLecturas(estado.leidos)
      setMapaLeyendo(estado.leyendo)
      setFilasLecturas(estado.filas)
    } catch (err) {
      console.error('recargarLecturas (Catalogo):', err)
    }
  }

  // Solo tiene sentido como acción de un clic cuando hay exactamente un
  // perfil de lectura: ahí no hay ambigüedad sobre a quién marcar. Con 0 o
  // 2+ perfiles, esta acción no se muestra en el menú (ver MenuAccionesRapidas)
  // y hay que resolverlo desde la ficha del libro, donde se elige el perfil.
  async function handleMarcarLeido(e, libro) {
    e.preventDefault()
    e.stopPropagation()
    setMenuAbiertoId(null)
    const perfil = perfiles[0]
    const yaLeido = (mapaLecturas[libro.id] || []).includes(perfil.id)
    try {
      if (yaLeido) {
        // Quitar la lectura borra también sus sesiones del Reading Tracker:
        // si las hay, se pide confirmación diciendo cuántas se pierden.
        const fila = filasLecturas.find((f) => f.libro_id === libro.id && f.perfil_id === perfil.id)
        const sesiones = fila ? await contarSesionesDeLectura(fila.id) : 0
        if (sesiones > 0) {
          setQuitarLectura({ libro, perfil, sesiones })
          return
        }
        await quitarLecturaDe(libro.id, perfil.id)
      } else {
        await marcarLeidoPor(libro.id, perfil.id)
      }
      await recargarLecturas()
      toast.success(yaLeido ? 'Marcado como no leído.' : 'Marcado como leído.')
    } catch (err) {
      console.error('handleMarcarLeido:', err)
      toast.error('No pudimos actualizar el estado de lectura.')
    }
  }

  async function confirmarQuitarLectura() {
    const { libro, perfil } = quitarLectura
    setQuitandoLectura(true)
    try {
      await quitarLecturaDe(libro.id, perfil.id)
      setQuitarLectura(null)
      await recargarLecturas()
      toast.success('Marcado como no leído.')
    } catch (err) {
      console.error('confirmarQuitarLectura (Catalogo):', err)
      toast.error('No pudimos actualizar el estado de lectura.')
    } finally {
      setQuitandoLectura(false)
    }
  }

  function handleEmpezarLeer(e, libro) {
    e.preventDefault()
    e.stopPropagation()
    setMenuAbiertoId(null)
    setLibroAEmpezar(libro)
  }

  function handlePrestarRapido(e, libro) {
    e.preventDefault()
    e.stopPropagation()
    setMenuAbiertoId(null)
    setNombrePrestamo('')
    setLibroAPrestar(libro)
  }

  async function confirmarPrestamoRapido() {
    if (!nombrePrestamo.trim()) return
    setPrestando(true)
    try {
      await prestarLibro(libroAPrestar.id, nombrePrestamo.trim())
      setLibroAPrestar(null)
      await cargar()
      toast.success('Libro prestado.')
    } catch (err) {
      console.error('confirmarPrestamoRapido:', err)
      toast.error('No pudimos registrar el préstamo.')
    } finally {
      setPrestando(false)
    }
  }

  function handleEditarRapido(e, libro) {
    e.preventDefault()
    e.stopPropagation()
    setMenuAbiertoId(null)
    navigate(`/libro/${libro.id}/editar`)
  }

  function handleEliminarRapido(e, libro) {
    e.preventDefault()
    e.stopPropagation()
    setMenuAbiertoId(null)
    const prestamo = prestamosPorLibro[libro.id]
    if (prestamo) {
      toast.error(
        `No podés eliminar "${libro.titulo}": está prestado a ${prestamo.nombre_persona}. Registrá la devolución primero.`
      )
      return
    }
    setLibroAEliminar(libro)
  }

  async function confirmarEliminacion() {
    setEliminando(true)
    try {
      await eliminarLibro(libroAEliminar.id)
      setLibros((prev) => prev.filter((l) => l.id !== libroAEliminar.id))
      setLibroAEliminar(null)
      toast.success('Libro eliminado.')
    } catch (err) {
      console.error('confirmarEliminacion:', err)
      toast.error('No pudimos eliminar el libro.')
    } finally {
      setEliminando(false)
    }
  }

  return (
    <div className="catalogo">
      <div className="filtros">
        <input
          type="text"
          placeholder="Buscar por título, autor, ISBN, saga..."
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
        />
        <select value={genero} onChange={(e) => setGenero(e.target.value)}>
          <option value="">Todos los géneros</option>
          {opciones.generos.map((g) => (
            <option key={g} value={g}>{g}</option>
          ))}
        </select>
        <select value={orden} onChange={(e) => setOrden(e.target.value)}>
          {OPCIONES_ORDEN.map((o) => (
            <option key={o.valor} value={o.valor}>{o.etiqueta}</option>
          ))}
        </select>
        <button
          className={`chip-filtro ${soloFavoritos ? 'activo' : ''}`}
          onClick={() => setSoloFavoritos((v) => !v)}
          type="button"
        >
          ★ Favoritos
        </button>
        <button
          className={`chip-filtro ${mostrarMasFiltros || hayFiltrosExtra ? 'activo' : ''}`}
          onClick={() => setMostrarMasFiltros((v) => !v)}
          type="button"
        >
          Más filtros
        </button>
        <div className="selector-vista">
          <button
            type="button"
            className={vista === 'cuadricula' ? 'activo' : ''}
            onClick={() => setVista('cuadricula')}
            aria-label="Ver en cuadrícula"
          >
            ▦
          </button>
          <button
            type="button"
            className={vista === 'lista' ? 'activo' : ''}
            onClick={() => setVista('lista')}
            aria-label="Ver en lista"
          >
            ☰
          </button>
        </div>
      </div>

      {mostrarMasFiltros && (
        <div className="filtros filtros-extra">
          <select value={autor} onChange={(e) => setAutor(e.target.value)}>
            <option value="">Todos los autores</option>
            {opciones.autores.map((a) => (
              <option key={a} value={a}>{a}</option>
            ))}
          </select>
          <select value={saga} onChange={(e) => setSaga(e.target.value)}>
            <option value="">Todas las sagas</option>
            {opciones.sagas.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
          <select value={idioma} onChange={(e) => setIdioma(e.target.value)}>
            <option value="">Todos los idiomas</option>
            {opciones.idiomas.map((i) => (
              <option key={i} value={i}>{i}</option>
            ))}
          </select>
          <select value={estante} onChange={(e) => setEstante(e.target.value)}>
            <option value="">Todos los estantes</option>
            {opciones.estantes.map((e) => (
              <option key={e} value={e}>{e}</option>
            ))}
          </select>
          <select value={estadoLectura} onChange={(e) => setEstadoLectura(e.target.value)}>
            <option value="todos">Lectura: todos</option>
            <option value="leidos">Solo leídos</option>
            <option value="leyendo">Leyendo ahora</option>
            <option value="sinLeer">Solo sin leer</option>
          </select>
          <select value={estadoPrestamo} onChange={(e) => setEstadoPrestamo(e.target.value)}>
            <option value="todos">Préstamo: todos</option>
            <option value="disponibles">Solo disponibles</option>
            <option value="prestados">Solo prestados</option>
          </select>
          {perfiles.length > 0 && (
            <select value={leidoPor} onChange={(e) => setLeidoPor(e.target.value)}>
              <option value="">Leído por: cualquiera</option>
              {perfiles.map((p) => (
                <option key={p.id} value={p.id}>Leído por: {p.nombre}</option>
              ))}
            </select>
          )}
          {hayFiltrosExtra && (
            <button type="button" className="btn-secundario" onClick={limpiarFiltrosExtra}>
              Limpiar estos
            </button>
          )}
        </div>
      )}

      {chips.length > 0 && (
        <div className="chips-activos">
          {chips.map((c) => (
            <button key={c.etiqueta} className="chip-activo" onClick={c.quitar} type="button">
              {c.etiqueta} <span>×</span>
            </button>
          ))}
          <button className="chip-limpiar-todo" onClick={limpiarTodo} type="button">
            Limpiar filtros
          </button>
        </div>
      )}

      {error && !cargando && <ErrorState descripcion={error} onRetry={cargar} />}

      {cargando && <SkeletonCatalogo vista={vista} />}

      {!cargando && !error && libros.length === 0 && chips.length === 0 && (
        <EmptyState
          icono="📚"
          titulo="No hay libros todavía"
          descripcion="Agregá tu primer libro para comenzar a construir tu biblioteca."
          accion={<Link to="/agregar"><button type="button">Agregar libro</button></Link>}
        />
      )}
      {!cargando && !error && libros.length === 0 && chips.length > 0 && (
        <EmptyState
          icono="🔍"
          titulo="Sin resultados"
          descripcion={busqueda ? `No encontramos libros para "${busqueda}".` : 'No encontramos libros con estos filtros.'}
          accion={<button type="button" className="btn-secundario" onClick={limpiarTodo}>Limpiar búsqueda</button>}
        />
      )}

      {!cargando && !error && (vista === 'cuadricula' ? (
        <div className="grid-libros">
          {libros.map((libro) => (
            <Link to={`/libro/${libro.id}`} key={libro.id} className="card-libro">
              <div className="card-libro-imagen">
                {libro.portada_url ? (
                  <img src={libro.portada_url} alt={libro.titulo} />
                ) : (
                  <div className="sin-portada">Sin portada</div>
                )}
                {!(mapaLecturas[libro.id]?.length > 0) &&
                  (mapaLeyendo[libro.id]?.length > 0 ? (
                    <span className="badge-sin-leer tk-leyendo">Leyendo</span>
                  ) : (
                    <span className="badge-sin-leer">Sin leer</span>
                  ))}
                {prestamosPorLibro[libro.id] && <span className="badge-prestado">Prestado</span>}
                <button
                  type="button"
                  className={`estrella-card ${libro.favorito ? 'activa' : ''}`}
                  onClick={(e) => handleToggleFavorito(e, libro)}
                  aria-label={libro.favorito ? 'Quitar de favoritos' : 'Marcar como favorito'}
                >
                  {libro.favorito ? '★' : '☆'}
                </button>
                <MenuAccionesRapidas
                  libro={libro}
                  leidoPorMi={perfiles.length === 1 && (mapaLecturas[libro.id] || []).includes(perfiles[0].id)}
                  mostrarMarcarLeido={perfiles.length === 1}
                  mostrarEmpezar={perfiles.length > 0}
                  onEmpezarLeer={(e) => handleEmpezarLeer(e, libro)}
                  abierto={menuAbiertoId === libro.id}
                  prestado={!!prestamosPorLibro[libro.id]}
                  onAbrir={(e) => handleAbrirMenu(e, libro.id)}
                  onMarcarLeido={(e) => handleMarcarLeido(e, libro)}
                  onPrestar={(e) => handlePrestarRapido(e, libro)}
                  onEditar={(e) => handleEditarRapido(e, libro)}
                  onEliminar={(e) => handleEliminarRapido(e, libro)}
                />
              </div>
              <div className="info">
                <strong>{libro.titulo}</strong>
                <span>{libro.autor}</span>
                {libro.estante && <span className="estante">📍 {libro.estante}</span>}
              </div>
            </Link>
          ))}
        </div>
      ) : (
        <div className="lista-catalogo">
          {libros.map((libro) => (
            <Link to={`/libro/${libro.id}`} key={libro.id} className="fila-libro">
              {libro.portada_url ? (
                <img src={libro.portada_url} alt={libro.titulo} />
              ) : (
                <div className="sin-portada mini">Sin portada</div>
              )}
              <div className="fila-libro-info">
                <strong>{libro.titulo}</strong>
                <span>{libro.autor}{libro.anio_publicacion ? ` · ${libro.anio_publicacion}` : ''}</span>
                <div className="fila-libro-badges">
                  {(() => {
                    const cantidadLeyeron = mapaLecturas[libro.id]?.length || 0
                    const leyendoAhora = cantidadLeyeron === 0 && mapaLeyendo[libro.id]?.length > 0
                    return (
                      <span className={`estado-pill ${cantidadLeyeron > 0 ? 'leido' : ''} ${leyendoAhora ? 'tk-leyendo' : ''}`}>
                        {cantidadLeyeron === 0
                          ? leyendoAhora
                            ? 'Leyendo'
                            : 'Sin leer'
                          : perfiles.length > 1
                            ? `Leído (${cantidadLeyeron}/${perfiles.length})`
                            : 'Leído'}
                      </span>
                    )
                  })()}
                  {prestamosPorLibro[libro.id] && <span className="estado-pill prestado">Prestado</span>}
                  {libro.favorito && <span className="estado-pill favorito">★ Favorito</span>}
                </div>
              </div>
              <MenuAccionesRapidas
                libro={libro}
                leidoPorMi={perfiles.length === 1 && (mapaLecturas[libro.id] || []).includes(perfiles[0].id)}
                mostrarMarcarLeido={perfiles.length === 1}
                mostrarEmpezar={perfiles.length > 0}
                onEmpezarLeer={(e) => handleEmpezarLeer(e, libro)}
                abierto={menuAbiertoId === libro.id}
                prestado={!!prestamosPorLibro[libro.id]}
                onAbrir={(e) => handleAbrirMenu(e, libro.id)}
                onMarcarLeido={(e) => handleMarcarLeido(e, libro)}
                onPrestar={(e) => handlePrestarRapido(e, libro)}
                onEditar={(e) => handleEditarRapido(e, libro)}
                onEliminar={(e) => handleEliminarRapido(e, libro)}
              />
            </Link>
          ))}
        </div>
      ))}

      <Link to="/agregar" className="boton-flotante" aria-label="Agregar libro">+</Link>

      <ModalConfirmacion
        abierto={!!libroAEliminar}
        titulo="Eliminar libro"
        descripcion={libroAEliminar ? `¿Seguro que querés eliminar "${libroAEliminar.titulo}"? Esta acción no se puede deshacer.` : ''}
        textoConfirmar="Eliminar"
        variante="danger"
        loading={eliminando}
        onCancelar={() => setLibroAEliminar(null)}
        onConfirmar={confirmarEliminacion}
      />

      <ModalInput
        abierto={!!libroAPrestar}
        titulo="Prestar libro"
        descripcion={libroAPrestar ? `¿A quién le prestás "${libroAPrestar.titulo}"?` : ''}
        label="Nombre"
        valor={nombrePrestamo}
        placeholder="Ej: Juan"
        onChange={setNombrePrestamo}
        onCancelar={() => setLibroAPrestar(null)}
        onConfirmar={confirmarPrestamoRapido}
        textoConfirmar="Prestar"
        loading={prestando}
      />

      <ModalEmpezarLectura
        abierto={!!libroAEmpezar}
        libroInicial={libroAEmpezar}
        perfiles={perfiles}
        perfilId={elegirPerfilInicial(perfiles, almacenLocal().leer(CLAVE_PERFIL_TRACKER))}
        permitirElegirPerfil
        lecturas={filasLecturas.filter((f) => f.libro_id === libroAEmpezar?.id)}
        hoy={fechaLocalISO()}
        onCerrar={() => setLibroAEmpezar(null)}
        onCreada={recargarLecturas}
      />

      <ModalConfirmacion
        abierto={!!quitarLectura}
        titulo="Marcar como no leído"
        descripcion={
          quitarLectura
            ? `Si "${quitarLectura.libro.titulo}" deja de figurar como leído se borran también sus ${quitarLectura.sesiones} ${quitarLectura.sesiones === 1 ? 'sesión' : 'sesiones'} del Reading Tracker, la puntuación y la reseña. Esto no se puede deshacer.`
            : ''
        }
        textoConfirmar="Marcar como no leído"
        variante="danger"
        loading={quitandoLectura}
        onCancelar={() => setQuitarLectura(null)}
        onConfirmar={confirmarQuitarLectura}
      />
    </div>
  )
}

function MenuAccionesRapidas({
  leidoPorMi,
  mostrarMarcarLeido,
  mostrarEmpezar,
  onEmpezarLeer,
  abierto,
  prestado,
  onAbrir,
  onMarcarLeido,
  onPrestar,
  onEditar,
  onEliminar,
}) {
  return (
    <div className="menu-acciones-rapidas" onClick={(e) => e.stopPropagation()}>
      <button type="button" className="boton-kebab" onClick={onAbrir} aria-label="Más acciones">⋯</button>
      {abierto && (
        <div className="menu-desplegable">
          {mostrarEmpezar && (
            <button type="button" onClick={onEmpezarLeer}>
              Empezar a leer
            </button>
          )}
          {mostrarMarcarLeido && (
            <button type="button" onClick={onMarcarLeido}>
              {leidoPorMi ? 'Marcar como no leído' : 'Marcar como leído'}
            </button>
          )}
          {!prestado && <button type="button" onClick={onPrestar}>Prestar</button>}
          <button type="button" onClick={onEditar}>Editar</button>
          <button type="button" className="opcion-eliminar" onClick={onEliminar}>Eliminar</button>
        </div>
      )}
    </div>
  )
}

// Placeholders animados mientras se consulta Supabase, para que la app
// no se sienta "trabada" mientras carga el catálogo.
function SkeletonCatalogo({ vista }) {
  const cantidad = 8
  if (vista === 'lista') {
    return (
      <div className="lista-catalogo">
        {Array.from({ length: cantidad }).map((_, i) => (
          <div key={i} className="fila-libro skeleton-fila">
            <div className="skeleton-bloque skeleton-mini-portada" />
            <div className="skeleton-fila-textos">
              <div className="skeleton-bloque skeleton-linea corta" />
              <div className="skeleton-bloque skeleton-linea" />
            </div>
          </div>
        ))}
      </div>
    )
  }
  return (
    <div className="grid-libros">
      {Array.from({ length: cantidad }).map((_, i) => (
        <div key={i} className="card-libro skeleton-card">
          <div className="skeleton-bloque skeleton-imagen" />
          <div className="info">
            <div className="skeleton-bloque skeleton-linea corta" />
            <div className="skeleton-bloque skeleton-linea" />
          </div>
        </div>
      ))}
    </div>
  )
}
