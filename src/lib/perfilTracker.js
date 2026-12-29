// Qué perfil está seleccionado en el Reading Tracker. Se recuerda en el
// navegador (igual que el orden/vista del catálogo).
export const CLAVE_PERFIL_TRACKER = 'biblioteca:tracker-perfil'

// Si el perfil guardado ya no existe (se eliminó), cae al primero; si no hay
// ningún perfil, devuelve null.
export function elegirPerfilInicial(perfiles, guardado) {
  if (guardado && perfiles.some((p) => p.id === guardado)) return guardado
  return perfiles[0]?.id ?? null
}
