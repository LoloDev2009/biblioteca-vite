import { useCallback, useEffect, useState } from 'react'
import { listarPerfiles } from '../lib/perfiles'
import { almacenLocal } from '../lib/almacenamiento.js'
import { CLAVE_PERFIL_TRACKER, elegirPerfilInicial } from '../lib/perfilTracker.js'

// Perfiles de lectura + cuál está seleccionado en el Reading Tracker. La
// selección se recuerda en el navegador. Todo lo que muestra el tracker
// (lecturas, sesiones, objetivo, rachas) pertenece al perfil seleccionado.
export function usePerfilTracker() {
  const [almacen] = useState(almacenLocal)
  const [perfiles, setPerfiles] = useState([])
  const [perfilId, setPerfilIdEstado] = useState(null)
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState(null)

  const cargar = useCallback(async () => {
    setCargando(true)
    setError(null)
    try {
      const lista = await listarPerfiles()
      setPerfiles(lista)
      setPerfilIdEstado(elegirPerfilInicial(lista, almacen.leer(CLAVE_PERFIL_TRACKER)))
    } catch (err) {
      console.error('cargar (usePerfilTracker):', err)
      setError('No pudimos cargar tus perfiles de lectura.')
    } finally {
      setCargando(false)
    }
  }, [almacen])

  useEffect(() => {
    cargar()
  }, [cargar])

  const setPerfilId = useCallback(
    (id) => {
      setPerfilIdEstado(id)
      almacen.escribir(CLAVE_PERFIL_TRACKER, id)
    },
    [almacen]
  )

  const perfil = perfiles.find((p) => p.id === perfilId) ?? null
  return { perfiles, perfilId, perfil, setPerfilId, cargando, error, recargar: cargar }
}
