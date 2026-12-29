import { perfiles } from './db-acceso.js'
export async function listarPerfiles() { return JSON.parse(JSON.stringify(perfiles)) }
