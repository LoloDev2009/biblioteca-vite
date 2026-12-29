// Reemplaza a src/lib/supabase.js SOLO en esta prueba: apunta a un PostgREST local
// y permite "ser" distintos usuarios (cada uno con su JWT), como en Supabase.
import { createClient } from '@supabase/supabase-js'
import { createHmac } from 'node:crypto'

const URL_API = process.env.API_URL ?? 'http://127.0.0.1:3000'
export const SECRETO = process.env.JWT_SECRET ?? 'secreto-de-prueba-secreto-de-prueba-123456'

const b64 = (o) => Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)).toString('base64url')
export function firmarJWT(claims) {
  const cuerpo = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ aud: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600, ...claims })}`
  return `${cuerpo}.${createHmac('sha256', SECRETO).update(cuerpo).digest('base64url')}`
}

function crear(jwt) {
  return createClient(URL_API, jwt, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    // Supabase sirve la API bajo /rest/v1 (por Kong); PostgREST local la sirve en la raíz.
    global: { fetch: (url, opts) => fetch(String(url).replace('/rest/v1', ''), opts) },
  })
}

let actual = null
export function usarJWT(jwt) {
  actual = crear(jwt)
}
// Misma forma que exporta src/lib/supabase.js, pero apuntando al cliente de turno.
export const supabase = new Proxy({}, { get: (_, prop) => actual[prop].bind ? actual[prop].bind(actual) : actual[prop] })
