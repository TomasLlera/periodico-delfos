import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { errorDeResultado } from '@/lib/api/resultado-nota'
import type { EntradaNota } from '@/lib/nota'

/**
 * `publicarNota()`, el Server Action que publica una nota desde el panel.
 *
 * Es el corazón del panel y decide algo que no se deshace: si la nota dispara
 * el posteo a Facebook, Instagram y X. Ya tuvo tres bugs (`30439ef` la firma,
 * `b1eb205` la fecha, dos veces). Los casos salen del encargo de Brian
 * (`docs/encargos/defensa-brian.md`, PR 2).
 *
 * **Qué se simula y qué no.** Todo lo que sale del proceso es un doble:
 *
 * - **La sesión** (`getAutorDeLaSesion`): quién está logueado, o nadie.
 * - **La base** (`createClient`): una tabla `notas` en memoria que anota cada
 *   lectura y escritura. Nada toca Supabase.
 * - **La revalidación** (`revalidatePath` de Next, que es lo que llama
 *   `revalidarRutasPublicas()`): se anota qué rutas se refrescaron.
 * - **Inngest** (`inngest.send`): se anota si se emitió el evento que dispara
 *   el posteo. Ningún test postea nada.
 *
 * Lo demás —Zod, `chequearPublicacion`, `esDeArchivo`, la elección de la
 * fecha— es el código de verdad. Cada caso mira las tres salidas: **qué se
 * escribió, qué se revalidó y si se llamó a Inngest**.
 */

// ============================================
// Dobles
// ============================================

interface Escritura {
  op: 'insert' | 'update'
  id: string | null
  fila: Record<string, unknown>
}

/** Las filas de `notas`, por id. */
const tabla = new Map<string, Record<string, unknown>>()
let escrituras: Escritura[] = []
/** Lo que devuelve la base al escribir, si se quiere simular que falla. */
let errorAlEscribir: { code?: string; message: string } | null = null

const notas = {
  // `fechaGuardada()`: select('publicada_en').eq('id', id).maybeSingle()
  select: () => ({
    eq: (_columna: string, id: string) => ({
      maybeSingle: async () => ({
        data: tabla.has(id) ? { publicada_en: tabla.get(id)?.publicada_en ?? null } : null,
        error: null,
      }),
    }),
  }),
  // Editar: update(fila).eq('id', id).select('id, slug').single()
  update: (fila: Record<string, unknown>) => ({
    eq: (_columna: string, id: string) => ({
      select: () => ({
        single: async () => {
          escrituras.push({ op: 'update', id, fila })
          if (errorAlEscribir) return { data: null, error: errorAlEscribir }
          const actual = tabla.get(id)
          if (!actual) return { data: null, error: { code: 'PGRST116', message: '0 rows' } }
          Object.assign(actual, fila)
          return { data: { id, slug: actual.slug }, error: null }
        },
      }),
    }),
  }),
  // Crear: insert(fila).select('id, slug').single()
  insert: (fila: Record<string, unknown>) => ({
    select: () => ({
      single: async () => {
        escrituras.push({ op: 'insert', id: null, fila })
        if (errorAlEscribir) return { data: null, error: errorAlEscribir }
        const id = 'nota-nueva'
        tabla.set(id, { ...fila, id })
        return { data: { id, slug: fila.slug }, error: null }
      },
    }),
  }),
}

let autor: { id: string; firma_como: string | null } | null = null
const revalidatePath = vi.fn()
const enviarAInngest = vi.fn()

vi.mock('next/cache', () => ({ revalidatePath: (ruta: string) => revalidatePath(ruta) }))
vi.mock('@/lib/supabase/queries/autores', () => ({ getAutorDeLaSesion: async () => autor }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ from: () => notas }) }))
vi.mock('@/lib/inngest/client', () => ({
  inngest: { send: (evento: unknown) => enviarAInngest(evento) },
  notaPublicada: { create: (data: unknown) => ({ name: 'nota/publicada', data }) },
}))

const { publicarNota } = await import('@/actions/notas')

// ============================================
// Datos
// ============================================

/** "Ahora" en todos los casos: 13/12/2026 a las 12:00 en Mar del Plata. */
const AHORA = '2026-12-13T15:00:00.000Z'

const CHARLIE = { id: 'autor-charlie', firma_como: null }
const TOMAS = { id: 'autor-tomas', firma_como: null }

const NOTA: EntradaNota = {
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

const RUTAS_PUBLICAS = ['/', '/cronicas', '/analisis', `/nota/${NOTA.slug}`]

const rutasRevalidadas = () => revalidatePath.mock.calls.map(([ruta]) => ruta)

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(AHORA))
  tabla.clear()
  escrituras = []
  errorAlEscribir = null
  autor = CHARLIE
  revalidatePath.mockClear()
  enviarAInngest.mockReset()
})

afterEach(() => {
  vi.useRealTimers()
})

// ============================================
// Casos
// ============================================

describe('publicarNota — lo que se rechaza antes de escribir', () => {
  it('sin sesión: rechaza, no escribe, no revalida y no avisa a Inngest', async () => {
    autor = null

    const r = await publicarNota(NOTA, null)

    expect(r.codigo).toBe('sin_sesion')
    expect(errorDeResultado(r).estado).toBe(401)
    expect(escrituras).toEqual([])
    expect(revalidatePath).not.toHaveBeenCalled()
    expect(enviarAInngest).not.toHaveBeenCalled()
  })

  it('datos inválidos: Zod rechaza (400) y dice qué falta, sin escribir nada', async () => {
    const r = await publicarNota({ ...NOTA, titulo: '' }, null)

    expect(r.codigo).toBe('datos_invalidos')
    expect(errorDeResultado(r).estado).toBe(400)
    expect(r.motivos?.length).toBeGreaterThan(0)
    expect(escrituras).toEqual([])
    expect(revalidatePath).not.toHaveBeenCalled()
    expect(enviarAInngest).not.toHaveBeenCalled()
  })

  /**
   * Pasa Zod —un borrador puede tener el cuerpo vacío— pero no se publica.
   * Es el mismo chequeo que hace el formulario antes de abrir la vista previa,
   * repetido acá porque el action se puede llamar sin pasar por ahí.
   */
  it('una nota que no se puede publicar (cuerpo vacío): 400 con el motivo, sin escribir nada', async () => {
    const r = await publicarNota({ ...NOTA, cuerpo: { type: 'doc', content: [] } }, null)

    expect(r.codigo).toBe('no_publicable')
    expect(errorDeResultado(r).estado).toBe(400)
    expect(r.motivos).toEqual(['El cuerpo está vacío'])
    expect(escrituras).toEqual([])
    expect(revalidatePath).not.toHaveBeenCalled()
    expect(enviarAInngest).not.toHaveBeenCalled()
  })

  it('fecha elegida en el futuro: fecha_invalida (400), sin escribir nada', async () => {
    const r = await publicarNota({ ...NOTA, publicada_en: '2027-03-01T12:00:00.000Z' }, null)

    expect(r.codigo).toBe('fecha_invalida')
    expect(errorDeResultado(r).estado).toBe(400)
    expect(escrituras).toEqual([])
    expect(revalidatePath).not.toHaveBeenCalled()
    expect(enviarAInngest).not.toHaveBeenCalled()
  })
})

describe('publicarNota — la firma', () => {
  /**
   * El formulario no decide quién firma: `autor_id` sale de la sesión. Si el
   * navegador manda uno, Zod lo descarta antes de llegar a la base.
   */
  it('nota nueva: la firma sale de la sesión, no de lo que manda el formulario', async () => {
    const r = await publicarNota({ ...NOTA, autor_id: 'autor-impostor' }, null)

    expect(r).toEqual({ id: 'nota-nueva', slug: NOTA.slug })
    expect(escrituras).toHaveLength(1)
    expect(escrituras[0]).toMatchObject({
      op: 'insert',
      fila: { autor_id: CHARLIE.id, estado: 'publicada', publicada_en: AHORA, titulo: NOTA.titulo },
    })
    expect(rutasRevalidadas()).toEqual(RUTAS_PUBLICAS)
    expect(enviarAInngest).toHaveBeenCalledTimes(1)
    expect(enviarAInngest).toHaveBeenCalledWith({
      name: 'nota/publicada',
      data: { notaId: 'nota-nueva', slug: NOTA.slug },
    })
  })

  it('desde una cuenta técnica firma quien figura (firma_como), no quien aprieta el botón', async () => {
    autor = { id: 'autor-tecnico', firma_como: CHARLIE.id }

    await publicarNota(NOTA, null)

    expect(escrituras[0]?.fila.autor_id).toBe(CHARLIE.id)
  })

  /**
   * Es el bug de `30439ef`: editar una nota se la reasignaba a quien la
   * editaba. Quién puede editar una ajena lo decide RLS en la base (acá no
   * hay base); lo que se prueba es que el action no toca la firma.
   */
  it('editar una nota ajena: no cambia el autor', async () => {
    tabla.set('nota-de-charlie', {
      id: 'nota-de-charlie',
      slug: NOTA.slug,
      autor_id: CHARLIE.id,
      publicada_en: '2026-12-13T14:00:00.000Z',
    })
    autor = TOMAS

    const r = await publicarNota({ ...NOTA, titulo: 'Corregido por Tomas' }, 'nota-de-charlie')

    expect(r).toEqual({ id: 'nota-de-charlie', slug: NOTA.slug })
    expect(escrituras).toHaveLength(1)
    expect(escrituras[0]?.op).toBe('update')
    expect(escrituras[0]?.fila).not.toHaveProperty('autor_id')
    expect(tabla.get('nota-de-charlie')).toMatchObject({
      autor_id: CHARLIE.id,
      titulo: 'Corregido por Tomas',
    })
    expect(rutasRevalidadas()).toEqual(RUTAS_PUBLICAS)
    expect(enviarAInngest).toHaveBeenCalledTimes(1)
  })
})

/**
 * Quién gana, en orden: la que eligió quien escribe, la que la nota ya tenía,
 * y recién si no hay ninguna, ahora. Es el bug de `b1eb205`: editar una nota
 * de mayo en octubre la refechaba a octubre.
 */
describe('publicarNota — la fecha: elegida, guardada u hoy', () => {
  const GUARDADA_HACE_UNA_HORA = '2026-12-13T14:00:00.000Z'

  beforeEach(() => {
    tabla.set('n-1', { id: 'n-1', slug: NOTA.slug, autor_id: CHARLIE.id, publicada_en: GUARDADA_HACE_UNA_HORA })
  })

  it('gana la elegida en el formulario, aunque la nota tenga otra guardada', async () => {
    const elegida = '2026-12-13T12:30:00.000Z'

    await publicarNota({ ...NOTA, publicada_en: elegida }, 'n-1')

    expect(escrituras[0]?.fila.publicada_en).toBe(elegida)
    expect(rutasRevalidadas()).toEqual(RUTAS_PUBLICAS)
    expect(enviarAInngest).toHaveBeenCalledTimes(1)
  })

  it('sin elegida, conserva la guardada: republicar no refecha', async () => {
    await publicarNota(NOTA, 'n-1')

    expect(escrituras[0]?.fila.publicada_en).toBe(GUARDADA_HACE_UNA_HORA)
    expect(rutasRevalidadas()).toEqual(RUTAS_PUBLICAS)
    expect(enviarAInngest).toHaveBeenCalledTimes(1)
  })

  it('sin elegida ni guardada, es ahora', async () => {
    await publicarNota(NOTA, null)

    expect(escrituras[0]?.fila.publicada_en).toBe(AHORA)
    expect(rutasRevalidadas()).toEqual(RUTAS_PUBLICAS)
    expect(enviarAInngest).toHaveBeenCalledTimes(1)
  })

  /**
   * Una nota de mayo editada en diciembre conserva mayo, y por lo tanto es
   * archivo: corregirle un error de tipeo no la vuelve a anunciar.
   */
  it('republicar una nota vieja conserva su fecha y no la vuelve a postear', async () => {
    tabla.set('n-mayo', { id: 'n-mayo', slug: NOTA.slug, autor_id: CHARLIE.id, publicada_en: '2026-05-10T21:00:00.000Z' })

    await publicarNota(NOTA, 'n-mayo')

    expect(escrituras[0]?.fila.publicada_en).toBe('2026-05-10T21:00:00.000Z')
    expect(rutasRevalidadas()).toEqual(RUTAS_PUBLICAS)
    expect(enviarAInngest).not.toHaveBeenCalled()
  })
})

describe('publicarNota — archivo y redes', () => {
  /**
   * **El test que importa.** Subir treinta fichas viejas no puede disparar
   * treinta posteos anunciando partidos de hace tres años. La nota se publica
   * y sale en el sitio, pero el evento a Inngest no se emite.
   */
  it('fecha pasada: archiva con esa fecha y NO dispara el posteo a redes', async () => {
    const r = await publicarNota(NOTA, null, '2023-04-02T21:00:00.000Z')

    expect(r).toEqual({ id: 'nota-nueva', slug: NOTA.slug })
    expect(escrituras[0]).toMatchObject({
      op: 'insert',
      fila: { estado: 'publicada', publicada_en: '2023-04-02T21:00:00.000Z' },
    })
    expect(rutasRevalidadas()).toEqual(RUTAS_PUBLICAS)
    expect(enviarAInngest).not.toHaveBeenCalled()
  })

  it('el corte de archivo es un día: hace 23 horas todavía se postea', async () => {
    await publicarNota(NOTA, null, '2026-12-12T16:00:00.000Z')

    expect(enviarAInngest).toHaveBeenCalledTimes(1)
  })

  it('con el auto-posteo apagado publica y no avisa a Inngest', async () => {
    await publicarNota({ ...NOTA, auto_post: false }, null)

    expect(escrituras).toHaveLength(1)
    expect(rutasRevalidadas()).toEqual(RUTAS_PUBLICAS)
    expect(enviarAInngest).not.toHaveBeenCalled()
  })

  /**
   * La nota ya está publicada y el sitio la muestra: si Inngest no contesta,
   * devolver un error haría que se apriete "publicar" otra vez sobre algo que
   * ya salió.
   */
  it('si Inngest no responde, la publicación sale igual', async () => {
    enviarAInngest.mockRejectedValue(new Error('fetch failed'))

    const r = await publicarNota(NOTA, null)

    expect(r).toEqual({ id: 'nota-nueva', slug: NOTA.slug })
    expect(r.codigo).toBeUndefined()
    expect(rutasRevalidadas()).toEqual(RUTAS_PUBLICAS)
    expect(enviarAInngest).toHaveBeenCalledTimes(1)
  })
})

describe('publicarNota — la base falla', () => {
  it('la base no responde: falla temporal (503), sin revalidar ni avisar a Inngest', async () => {
    errorAlEscribir = { message: 'TypeError: fetch failed' }

    const r = await publicarNota(NOTA, null)

    expect(r.codigo).toBe('no_disponible')
    expect(errorDeResultado(r).estado).toBe(503)
    expect(escrituras).toHaveLength(1)
    expect(tabla.size).toBe(0)
    expect(revalidatePath).not.toHaveBeenCalled()
    expect(enviarAInngest).not.toHaveBeenCalled()
  })

  it('slug repetido: 409, sin revalidar ni avisar a Inngest', async () => {
    errorAlEscribir = { code: '23505', message: 'duplicate key value violates unique constraint "notas_slug_key"' }

    const r = await publicarNota(NOTA, null)

    expect(r.codigo).toBe('slug_duplicado')
    expect(errorDeResultado(r).estado).toBe(409)
    expect(revalidatePath).not.toHaveBeenCalled()
    expect(enviarAInngest).not.toHaveBeenCalled()
  })

  it('editar una nota que no existe (o que RLS no deja ver): 404', async () => {
    const r = await publicarNota(NOTA, 'no-existe')

    expect(r.codigo).toBe('no_encontrada')
    expect(errorDeResultado(r).estado).toBe(404)
    expect(revalidatePath).not.toHaveBeenCalled()
    expect(enviarAInngest).not.toHaveBeenCalled()
  })
})
