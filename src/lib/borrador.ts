/**
 * El borrador local del editor de notas (DEF-16, issue #17), sin React.
 *
 * Mientras se escribe, lo escrito se copia al navegador (`localStorage`). Si la
 * señal se corta al guardar o al publicar, o se cierra la pestaña, o el
 * teléfono se queda sin batería, al volver a abrir el editor se ofrece
 * recuperarlo.
 *
 * **`localStorage` y no IndexedDB.** La rama del 15/10 usaba IndexedDB porque
 * guardaba también la foto elegida y sin subir; `localStorage` sólo guarda
 * texto. El texto es lo que cuesta reescribir; la foto se vuelve a elegir.
 *
 * Todo lo que toca el almacenamiento recibe un `Storage` por parámetro para
 * poder probarlo sin navegador, y **nunca tira**: un navegador en modo privado
 * o sin espacio no puede romper el editor, como mucho no guarda el respaldo.
 */

import type { EntradaNota } from '@/lib/nota'

export interface Borrador {
  /** El id de la nota: el reservado al abrir el editor, o el de la que se edita. */
  id: string
  /** `true` si la nota todavía no existía en la base al escribirlo. */
  nueva: boolean
  entrada: EntradaNota
  /** ISO. Para decir hace cuánto y para compararlo con la versión guardada. */
  guardado: string
}

/** Lo que quedó sin confirmar por un corte, para retomarlo al volver la red. */
export type Pendiente =
  | { tipo: 'guardar' }
  | { tipo: 'publicar'; publicadaEn: string | null }
  | { tipo: 'programar'; publicarEn: string }

const PREFIJO = 'delfos:borrador:'

export const claveDe = (id: string): string => `${PREFIJO}${id}`

// ============================================
// Comparar
// ============================================

/** JSON con las claves ordenadas: dos entradas iguales dan el mismo texto. */
function canonico(valor: unknown): string {
  return JSON.stringify(valor, (_clave, v: unknown) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)))
      : v,
  )
}

export function mismoContenido(a: EntradaNota, b: EntradaNota): boolean {
  return canonico(a) === canonico(b)
}

/** Si vale la pena ofrecer el borrador: sólo si dice algo que la base no tiene. */
export function hayQueOfrecer(borrador: Borrador | null, guardada: EntradaNota): boolean {
  return borrador !== null && !mismoContenido(borrador.entrada, guardada)
}

/** La nota se guardó en el servidor después que el borrador: recuperarlo pisaría eso. */
export function quedoViejo(borrador: Borrador, actualizadaEn: string | null): boolean {
  return actualizadaEn !== null && Date.parse(actualizadaEn) > Date.parse(borrador.guardado)
}

/** De los borradores de notas nuevas, el último que se escribió. */
export function ultimoDeNotaNueva(borradores: readonly Borrador[]): Borrador | null {
  const nuevos = borradores.filter((b) => b.nueva)
  nuevos.sort((a, b) => b.guardado.localeCompare(a.guardado))
  return nuevos[0] ?? null
}

export function haceCuanto(desde: string, ahora: Date): string {
  const minutos = Math.floor((ahora.getTime() - Date.parse(desde)) / 60_000)

  if (minutos < 1) return 'recién'
  if (minutos < 60) return minutos === 1 ? 'hace 1 minuto' : `hace ${minutos} minutos`

  const horas = Math.floor(minutos / 60)
  if (horas < 24) return horas === 1 ? 'hace 1 hora' : `hace ${horas} horas`

  const dias = Math.floor(horas / 24)
  return dias === 1 ? 'hace 1 día' : `hace ${dias} días`
}

// ============================================
// Leer y escribir
// ============================================

/** Un borrador leído del almacenamiento, o `null` si no tiene la forma esperada. */
function leer(texto: string | null): Borrador | null {
  if (!texto) return null
  try {
    const b = JSON.parse(texto) as Partial<Borrador>
    const valido =
      typeof b.id === 'string' &&
      typeof b.nueva === 'boolean' &&
      typeof b.guardado === 'string' &&
      typeof b.entrada === 'object' &&
      b.entrada !== null
    return valido ? (b as Borrador) : null
  } catch {
    return null
  }
}

/** Escribe el borrador. `true` si quedó guardado en el dispositivo. */
export function guardarBorrador(almacen: Storage, borrador: Borrador): boolean {
  try {
    almacen.setItem(claveDe(borrador.id), JSON.stringify(borrador))
    return true
  } catch {
    // Sin espacio o sin permiso: el editor sigue andando, sin respaldo.
    return false
  }
}

export function leerBorrador(almacen: Storage, id: string): Borrador | null {
  try {
    return leer(almacen.getItem(claveDe(id)))
  } catch {
    return null
  }
}

/** Todos los borradores del editor que hay en este dispositivo. */
export function leerBorradores(almacen: Storage): Borrador[] {
  try {
    const encontrados: Borrador[] = []
    for (let i = 0; i < almacen.length; i++) {
      const clave = almacen.key(i)
      if (!clave?.startsWith(PREFIJO)) continue
      const b = leer(almacen.getItem(clave))
      if (b) encontrados.push(b)
    }
    return encontrados
  } catch {
    return []
  }
}

export function borrarBorrador(almacen: Storage, id: string): void {
  try {
    almacen.removeItem(claveDe(id))
  } catch {
    // Nada que hacer: a lo sumo, se vuelve a ofrecer y se descarta a mano.
  }
}

// ============================================
// Lo que se dice
// ============================================

const VERBO: Record<Pendiente['tipo'], { participio: string; infinitivo: string; boton: string }> = {
  guardar: { participio: 'guardado', infinitivo: 'guardarla', boton: 'Guardar ahora' },
  publicar: { participio: 'publicado', infinitivo: 'publicarla', boton: 'Publicar ahora' },
  programar: { participio: 'programado', infinitivo: 'programarla', boton: 'Programar ahora' },
}

/**
 * El aviso cuando el envío no tuvo respuesta.
 *
 * **"No pudimos confirmar", no "no se guardó".** Sin respuesta no se sabe si
 * el pedido llegó: el corte pudo ser a la ida o a la vuelta.
 *
 * **Publicar y programar preguntan al volver la señal, no salen solos.**
 * Publicar dispara los posteos a las redes, que no se deshacen, y quien
 * escribe pudo haber seguido editando mientras tanto. Guardar sí se reintenta
 * solo: no tiene efectos afuera.
 */
export function avisoSinRed(pendiente: Pendiente, respaldado: boolean): string {
  const inicio = `Sin conexión: no pudimos confirmar que la nota se haya ${VERBO[pendiente.tipo].participio}.`

  if (!respaldado) return `${inicio} No cierres esta pestaña hasta que vuelva la señal.`

  return pendiente.tipo === 'guardar'
    ? `${inicio} Lo que escribiste quedó guardado en este dispositivo y se va a guardar solo cuando vuelva la señal.`
    : `${inicio} Lo que escribiste quedó guardado en este dispositivo. Cuando vuelva la señal te vamos a preguntar si ${VERBO[pendiente.tipo].infinitivo}; no se va a duplicar.`
}

export function botonParaReanudar(pendiente: Pendiente): string {
  return VERBO[pendiente.tipo].boton
}
