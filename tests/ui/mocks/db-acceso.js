// Punto único de acceso al estado mutable de la base falsa (los `let` de db.js se reasignan en reiniciar()).
import * as m from './db.js'
export const db = () => ({ lecturas: m.lecturas, sesiones: m.sesiones, objetivos: m.objetivos })
export const { hoy, libros, perfiles, llamadas, falla, registro } = m
