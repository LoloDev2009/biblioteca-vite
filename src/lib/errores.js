// Traduce los errores de Supabase/Postgres a mensajes comprensibles.
// El error técnico real siempre se loguea con console.error() en quien llama.

const RE_SQLSTATE = /^[0-9A-Z]{5}$/

// Un error SIN código reconocible (fetch caído, sin conexión, timeout) es
// transitorio: tiene sentido reintentar. Uno con SQLSTATE o código PGRST es
// una respuesta real del servidor: reintentar igual no lo arregla.
export function esErrorDeRed(err) {
  if (!err) return false
  const code = typeof err.code === 'string' ? err.code : ''
  if (RE_SQLSTATE.test(code) || code.startsWith('PGRST')) return false
  return true
}

export function mensajeDeError(err, porDefecto = 'Ocurrió un problema. Probá de nuevo.') {
  if (!err) return porDefecto
  if (esErrorDeRed(err)) {
    return 'No pudimos comunicarnos con el servidor. Revisá tu conexión e intentá de nuevo.'
  }
  switch (err.code) {
    case 'P0002':
      return 'No encontramos ese registro. Puede que se haya eliminado: recargá la página.'
    case '23505':
      return err.message?.includes('terminado')
        ? 'Este libro ya está terminado para este perfil. Podés reabrirlo desde su detalle.'
        : 'Eso ya existe.'
    case '23514':
      // Los triggers del tracker devuelven mensajes en español ("La página final … supera…").
      // Los CHECK genéricos de Postgres no, y esos no sirven para mostrar.
      return /^La página|^El libro|^La duración/.test(err.message ?? '')
        ? err.message
        : 'Alguno de los datos no es válido. Revisá los valores e intentá de nuevo.'
    case '42501':
      return 'No tenés permiso para hacer eso. Si el problema sigue, cerrá sesión y volvé a ingresar.'
    default:
      return porDefecto
  }
}
