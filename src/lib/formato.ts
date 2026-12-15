import { format, formatDistanceToNowStrict } from 'date-fns'
import { es } from 'date-fns/locale'
import type { Categoria, Evento, PartidoConEquipos } from '@/types'

/**
 * El huso en el que se leen todas las fechas del sitio.
 *
 * DEF-20: `format()` de date-fns lee el instante en el huso **del proceso**.
 * Vercel corre en UTC, así que un partido del 12/12 a las 21:00 de acá
 * —`2026-12-13T00:00Z` en la base— se mostraba como "13 de diciembre". En una
 * máquina con hora argentina daba bien, y por eso no se veía en desarrollo.
 */
const HUSO_SITIO = 'America/Argentina/Buenos_Aires'

const PARTES_EN_ARGENTINA = new Intl.DateTimeFormat('en-US', {
  timeZone: HUSO_SITIO,
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: 'numeric',
  minute: 'numeric',
  second: 'numeric',
  hourCycle: 'h23',
})

/**
 * Un `Date` cuyos campos locales (día, hora…) son los de Argentina en ese
 * instante, sea cual sea el huso de la máquina.
 *
 * Sólo sirve para **mostrar**: el instante que representa está corrido, así
 * que no se guarda ni se compara con otras fechas.
 */
function enArgentina(iso: string): Date {
  const partes: Record<string, number> = {}
  for (const { type, value } of PARTES_EN_ARGENTINA.formatToParts(new Date(iso))) {
    if (type !== 'literal') partes[type] = Number(value)
  }
  return new Date(
    partes.year,
    partes.month - 1,
    partes.day,
    partes.hour,
    partes.minute,
    partes.second,
  )
}

/** El año de un instante en hora argentina: el 31/12 a las 22:00 sigue siendo ese año. */
export function anioEnArgentina(iso: string): number {
  return enArgentina(iso).getFullYear()
}

/**
 * Las partes de la fecha de **hoy en Argentina**, para la cabecera.
 *
 * La cabecera la arma el navegador (`FechaDeHoy`), que tiene el huso del
 * lector: alguien en Madrid veía el día siguiente a partir de las 20:00 de
 * acá. El diario es de Mar del Plata y fecha como uno impreso de acá.
 */
export function fechaDeHoy(ahora: Date): { texto: string; iso: string } {
  const local = enArgentina(ahora.toISOString())
  return {
    texto: format(local, "EEEE d 'de' MMMM 'de' yyyy", { locale: es }),
    iso: format(local, 'yyyy-MM-dd'),
  }
}

/** "2 de agosto de 2026" */
export function fechaLarga(iso: string): string {
  return format(enArgentina(iso), "d 'de' MMMM 'de' yyyy", { locale: es })
}

/** "2 ago" — para chips y listados donde el espacio manda. */
export function fechaCorta(iso: string): string {
  return format(enArgentina(iso), 'd MMM', { locale: es })
}

/** "sábado 2/8, 15:30" — para el próximo partido. */
export function fechaHoraPartido(iso: string): string {
  return format(enArgentina(iso), "EEEE d/M', 'HH:mm", { locale: es })
}

/** "hace 3 días" */
export function hace(iso: string): string {
  return `hace ${formatDistanceToNowStrict(new Date(iso), { locale: es })}`
}

/** "23'" o "45+2'" */
export function minutoEvento(evento: Pick<Evento, 'minuto' | 'adicionado'>): string {
  return evento.adicionado > 0
    ? `${evento.minuto}+${evento.adicionado}'`
    : `${evento.minuto}'`
}

/**
 * Tiempo de lectura estimado. 200 palabras por minuto es el estándar para
 * texto corrido en español.
 */
export function tiempoLectura(palabras: number): string {
  return `${Math.max(1, Math.round(palabras / 200))} min de lectura`
}

/** Cuenta las palabras de un documento TipTap sin renderizarlo. */
export function contarPalabras(nodo: unknown): number {
  if (!nodo || typeof nodo !== 'object') return 0
  const n = nodo as { text?: string; content?: unknown[] }
  if (typeof n.text === 'string') {
    return n.text.trim().split(/\s+/).filter(Boolean).length
  }
  if (Array.isArray(n.content)) {
    return n.content.reduce<number>((total, hijo) => total + contarPalabras(hijo), 0)
  }
  return 0
}

/** "Aldosivi 0 - 1 All Boys". Devuelve null si todavía no hay resultado. */
export function marcador(partido: PartidoConEquipos): string | null {
  if (partido.goles_local === null || partido.goles_visitante === null) return null
  return `${partido.equipo_local.nombre_corto} ${partido.goles_local} - ${partido.goles_visitante} ${partido.equipo_visitante.nombre_corto}`
}

export type ResultadoAldosivi = 'ganado' | 'empatado' | 'perdido' | null

/** Resultado desde el punto de vista de Aldosivi, sea local o visitante. */
export function resultadoParaAldosivi(partido: PartidoConEquipos): ResultadoAldosivi {
  const { goles_local: gl, goles_visitante: gv } = partido
  if (gl === null || gv === null) return null

  const aldosiviEsLocal = partido.equipo_local.es_aldosivi
  const aldosiviEsVisitante = partido.equipo_visitante.es_aldosivi
  if (!aldosiviEsLocal && !aldosiviEsVisitante) return null

  const propios = aldosiviEsLocal ? gl : gv
  const ajenos = aldosiviEsLocal ? gv : gl

  if (propios > ajenos) return 'ganado'
  if (propios < ajenos) return 'perdido'
  return 'empatado'
}

/** El rival de Aldosivi en un partido dado. */
export function rival(partido: PartidoConEquipos) {
  return partido.equipo_local.es_aldosivi
    ? partido.equipo_visitante
    : partido.equipo_local
}

/** "Fecha 11 · Primera B 2026" */
export function etiquetaFecha(partido: PartidoConEquipos): string {
  const fecha = partido.fecha_numero ? `Fecha ${partido.fecha_numero}` : null
  return [fecha, partido.temporada.nombre].filter(Boolean).join(' · ')
}

/**
 * El nombre que se muestra de cada categoría.
 *
 * Vive acá y no en un componente porque lo usan la portada, las relacionadas y
 * los listados, y son las mismas cinco palabras en los tres lados.
 */
const ETIQUETAS_CATEGORIA: Record<Categoria, string> = {
  cronica: 'Crónica',
  analisis: 'Análisis',
  temporada: 'Temporada',
  plantel: 'Plantel',
  institucional: 'Institucional',
}

export function etiquetaCategoria(categoria: Categoria): string {
  return ETIQUETAS_CATEGORIA[categoria]
}
