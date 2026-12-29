// Portada del libro, o un recuadro con la inicial si no tiene.
export default function Portada({ libro, tamano = 'media' }) {
  const titulo = libro?.titulo ?? ''
  if (libro?.portada_url) {
    return <img className={`tk-portada tk-portada-${tamano}`} src={libro.portada_url} alt={`Portada de ${titulo}`} loading="lazy" />
  }
  return (
    <div className={`tk-portada tk-portada-vacia tk-portada-${tamano}`} aria-hidden="true">
      {titulo.trim().charAt(0).toUpperCase() || '📖'}
    </div>
  )
}
