import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { EntradaNota } from '@/lib/nota'

/**
 * DEF-16 (issue #17), del lado del servidor: el corte se comió la respuesta.
 *
 * El caso que duplicaba notas: la publicación **llegó** y se escribió, pero la
 * respuesta no volvió. Quien escribe ve el aviso, quizás retoca el título —que
 * mueve el slug— y vuelve a publicar. Antes, sin id, ese reintento insertaba
 * otra nota, y cada una disparaba su propio posteo a las redes.
 *
 * Con el id que reserva el editor, el reintento encuentra la nota y la
 * actualiza. Los posteos se deduplican por `social_posts (nota_id, platform)`:
 * con una sola nota, sale uno por red.
 *
 * La base es una tabla en memoria con lo justo que usan las actions. Nada de
 * esto toca Supabase.
 */

type Fila = Record<string, unknown> & { id: string; slug: string }

const filas = new Map<string, Fila>()
/** Para simular otro envío que inserta entre el `update` y el `insert`. */
let antesDeInsertar: (() => void) | null = null

const choque = (restriccion: string) => ({
  data: null,
  error: { code: '23505', message: `duplicate key value violates unique constraint "${restriccion}"` },
})

function tablaNotas() {
  return {
    select: () => ({
      eq: (_c: string, id: string) => ({
        maybeSingle: async () => ({
          data: filas.has(id) ? { publicada_en: filas.get(id)?.publicada_en ?? null } : null,
          error: null,
        }),
      }),
    }),
    // `update().eq('id').[neq(col, valor)].select().maybeSingle()`: el `neq`
    // es la condición de la transición a publicada, y se evalúa en la misma
    // sentencia, como en Postgres.
    update: (cambios: Record<string, unknown>) => ({
      eq: (_c: string, id: string) => {
        const condiciones: [string, unknown][] = []
        const consulta = {
          neq: (columna: string, valor: unknown) => {
            condiciones.push([columna, valor])
            return consulta
          },
          select: () => ({
            maybeSingle: async () => {
              const fila = filas.get(id)
              if (!fila || condiciones.some(([c, v]) => fila[c] === v)) return { data: null, error: null }
              Object.assign(fila, cambios)
              return { data: { id, slug: fila.slug }, error: null }
            },
          }),
        }
        return consulta
      },
    }),
    insert: (nueva: Fila) => ({
      select: () => ({
        single: async () => {
          antesDeInsertar?.()
          antesDeInsertar = null
          const id = nueva.id ?? crypto.randomUUID()
          if (filas.has(id)) return choque('notas_pkey')
          if ([...filas.values()].some((f) => f.slug === nueva.slug)) return choque('notas_slug_key')
          filas.set(id, { ...nueva, id })
          return { data: { id, slug: nueva.slug }, error: null }
        },
      }),
    }),
  }
}

const enviarEvento = vi.fn()

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/inngest/client', () => ({
  inngest: { send: (e: unknown) => enviarEvento(e) },
  notaPublicada: { create: (datos: unknown) => datos },
}))
vi.mock('@/lib/supabase/queries/autores', () => ({
  getAutorDeLaSesion: async () => ({ id: 'a-1', firma_como: null }),
}))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ from: () => tablaNotas() }),
}))

const { programarNota, publicarNota } = await import('@/actions/notas')

const ID = '6f1c2d3e-4b5a-4c6d-8e7f-901234567890'

const ENTRADA: EntradaNota = {
  titulo: 'Las Tiburonas ganaron el clásico',
  publicada_en: null,
  slug: 'las-tiburonas-ganaron-el-clasico',
  bajada: 'Una bajada de prueba, que es obligatoria.',
  cuerpo: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Hola' }] }] },
  imagen_portada: null,
  imagen_alt: '',
  imagen_credito: null,
  categoria: 'cronica',
  temporada_id: null,
  partido_id: null,
  destacada: false,
  auto_post: true,
  redes: ['facebook', 'instagram', 'x'],
}

/** El título retocado mientras no había señal: mueve el slug. */
const RETOCADA: EntradaNota = {
  ...ENTRADA,
  titulo: 'Las Tiburonas ganaron el clásico marplatense',
  slug: 'las-tiburonas-ganaron-el-clasico-marplatense',
}

beforeEach(() => {
  filas.clear()
  antesDeInsertar = null
  enviarEvento.mockClear()
})

describe('DEF-16 — publicar después de un corte que se comió la respuesta', () => {
  it('el reintento con el mismo id actualiza la nota y no crea otra', async () => {
    // El primer envío llegó: la nota se escribió. La respuesta se perdió.
    await publicarNota(ENTRADA, ID)

    const reintento = await publicarNota(RETOCADA, ID)

    expect(reintento).toEqual({ id: ID, slug: RETOCADA.slug })
    expect(filas.size).toBe(1)
    expect(filas.get(ID)).toMatchObject({ titulo: RETOCADA.titulo, estado: 'publicada', autor_id: 'a-1' })
  })

  it('la misma solicitud dos veces: una nota y un solo evento de posteo', async () => {
    const primera = await publicarNota(ENTRADA, ID)
    const segunda = await publicarNota(ENTRADA, ID)

    expect(segunda).toEqual(primera)
    expect(filas.size).toBe(1)
    expect(enviarEvento).toHaveBeenCalledTimes(1)
    expect(enviarEvento).toHaveBeenCalledWith(expect.objectContaining({ notaId: ID }))
  })

  it('con el título retocado en el medio, tampoco hay un segundo evento', async () => {
    await publicarNota(ENTRADA, ID)
    await publicarNota(RETOCADA, ID)

    expect(enviarEvento).toHaveBeenCalledTimes(1)
  })

  it('dos envíos al mismo tiempo: uno solo hace la transición y dispara el evento', async () => {
    // Las dos actualizaciones condicionales se evalúan contra la misma fila:
    // la segunda ya la encuentra publicada.
    await Promise.all([publicarNota(ENTRADA, ID), publicarNota(ENTRADA, ID)])

    expect(filas.size).toBe(1)
    expect(enviarEvento).toHaveBeenCalledTimes(1)
  })

  it('publicar una nota que estaba en borrador dispara el evento una vez', async () => {
    filas.set(ID, { id: ID, slug: ENTRADA.slug, titulo: ENTRADA.titulo, autor_id: 'a-1', estado: 'borrador' })

    await publicarNota(ENTRADA, ID)
    await publicarNota(ENTRADA, ID)

    expect(enviarEvento).toHaveBeenCalledTimes(1)
    expect(filas.get(ID)?.estado).toBe('publicada')
  })

  it('el reintento no refecha la nota: conserva la fecha del primer envío', async () => {
    await publicarNota(ENTRADA, ID)
    const primera = filas.get(ID)?.publicada_en

    await publicarNota(RETOCADA, ID)

    expect(filas.get(ID)?.publicada_en).toBe(primera)
  })

  it('si otro envío la insertó en el medio, el que choca con la clave primaria actualiza', async () => {
    antesDeInsertar = () => {
      filas.set(ID, { id: ID, slug: ENTRADA.slug, titulo: ENTRADA.titulo, autor_id: 'a-1' })
    }

    const r = await publicarNota(RETOCADA, ID)

    expect(r).toEqual({ id: ID, slug: RETOCADA.slug })
    expect(filas.size).toBe(1)
  })

  /** Lo que pasaba antes, y sigue pasando a quien llame sin id (Postman). */
  it('sin id, el mismo reintento crea una segunda nota: por eso el editor manda uno', async () => {
    await publicarNota(ENTRADA, null)
    await publicarNota(RETOCADA, null)

    expect(filas.size).toBe(2)
  })

  it('un id que no es UUID se rechaza como dato inválido', async () => {
    const r = await publicarNota(ENTRADA, 'no-es-un-uuid')

    expect(r.codigo).toBe('datos_invalidos')
    expect(filas.size).toBe(0)
  })
})

describe('DEF-16 — programar después de un corte', () => {
  it('el reintento con el mismo id no crea otra nota', async () => {
    const cuando = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString()

    await programarNota(ENTRADA, ID, cuando)
    const reintento = await programarNota(RETOCADA, ID, cuando)

    expect(reintento).toEqual({ id: ID, slug: RETOCADA.slug })
    expect(filas.size).toBe(1)
    expect(filas.get(ID)).toMatchObject({ estado: 'programada', publicar_en: cuando })
  })
})
