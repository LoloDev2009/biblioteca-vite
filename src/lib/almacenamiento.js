// Acceso seguro a localStorage. En modo privado, con cuota llena o con el
// almacenamiento bloqueado, getItem/setItem pueden lanzar excepciones: acá
// se atrapan para que la app nunca se rompa por eso.

export function crearAlmacen(storage) {
  return {
    leer(clave) {
      try {
        return storage ? storage.getItem(clave) : null
      } catch {
        return null
      }
    },
    escribir(clave, valor) {
      try {
        if (!storage) return false
        storage.setItem(clave, valor)
        return true
      } catch {
        return false
      }
    },
    borrar(clave) {
      try {
        storage?.removeItem(clave)
      } catch {
        /* nada que hacer */
      }
    },
  }
}

export function almacenLocal() {
  try {
    return crearAlmacen(globalThis.localStorage ?? null)
  } catch {
    return crearAlmacen(null)
  }
}

// ¿Se puede realmente escribir y leer? (algunos navegadores exponen
// localStorage pero fallan al guardar).
export function almacenFunciona(almacen) {
  const clave = 'biblioteca:__prueba__'
  const ok = almacen.escribir(clave, '1') && almacen.leer(clave) === '1'
  almacen.borrar(clave)
  return ok
}
