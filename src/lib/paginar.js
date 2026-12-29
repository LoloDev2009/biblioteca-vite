// Supabase devuelve como máximo 1000 filas por consulta (configurable por
// proyecto). Sin paginar, las estadísticas de alguien que lee seguido
// quedarían incompletas SIN ningún aviso. Este helper pide página tras página
// hasta que no queda nada.
//
// `armarConsulta` tiene que devolver una consulta NUEVA en cada llamada (los
// builders de supabase-js no se reusan) y con un orden estable.
// Se avanza según las filas realmente recibidas (no según el tamaño pedido),
// así funciona aunque el proyecto tenga un tope de filas menor a 1000.
export async function traerTodo(armarConsulta, tamano = 1000, maxPaginas = 200) {
  const filas = []
  for (let pagina = 0; pagina < maxPaginas; pagina++) {
    const desde = filas.length
    const { data, error } = await armarConsulta().range(desde, desde + tamano - 1)
    if (error) throw error
    if (!data || data.length === 0) return filas
    filas.push(...data)
  }
  throw new Error('traerTodo: demasiadas páginas (¿consulta sin orden estable?)')
}
