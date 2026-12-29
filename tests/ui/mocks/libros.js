import { libros, registro } from './db-acceso.js'
const clonar = (x) => JSON.parse(JSON.stringify(x))
export async function listarLibros() { return clonar(libros) }
export async function listarValoresFiltro() { return clonar(libros) }
export async function actualizarLibro(id, cambios) { registro('actualizarLibro', { id, ...cambios }); Object.assign(libros.find((l) => l.id === id), cambios) }
