import { perfiles, libros, lecturas, registro } from './db.js'
export async function listarPerfiles() { return JSON.parse(JSON.stringify(perfiles)) }
export async function listarLibros() { return JSON.parse(JSON.stringify(libros)) }
export async function actualizarLectura(id, cambios) { registro('actualizarLectura', { id, ...cambios }); Object.assign(lecturas.find((l) => l.id === id), cambios) }
export const supabase = {}
