import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { NotaConRelaciones, Red, SocialPost } from '@/types'

/**
 * `postearNota`, la función de Inngest que postea una nota publicada a
 * Facebook, Instagram y X.
 *
 * Un bug acá **publica dos veces en las redes, y eso no se deshace**. Estaba en
 * 0 % de cobertura. Los casos salen del encargo de Marco
 * (`docs/encargos/defensa-marco.md`, PR 2).
 *
 * **Sin tocar el código de la app.** El encargo proponía sacar el handler a una
 * función exportada para poder llamarlo. En su lugar, el doble de Inngest
 * captura el handler cuando el módulo llama a `inngest.createFunction()`, y el
 * test lo invoca directo.
 *
 * **Qué se simula:**
 *
 * - **Inngest**: `step.run(id, fn)` corre `fn` en el momento y anota el id;
 *   el `logger` es un espía.
 * - **La nota** (`getNotaParaPostear`): la que devuelve la base, o `null`.
 * - **`social_posts`** (`@/lib/social/registro`): una tabla en memoria con las
 *   mismas reglas que la de verdad (una fila por nota y red, `upsert` sobre esa
 *   clave). Es la que hace idempotente al fan-out.
 * - **Las redes** (`@/lib/social/redes`): qué redes tienen credenciales, y un
 *   publicador falso que anota cada posteo. **Ningún test postea de verdad.**
 *
 * Lo demás es el código de verdad: `planDeFanout`, `agotada`, `componerCopy`.
 */

// ============================================
// Dobles
// ============================================

type Handler = (contexto: {
  event: { data: { notaId: string; slug: string; forzado?: boolean } }
  step: { run: <T>(id: string, fn: () => Promise<T> | T) => Promise<T> }
  logger: { info: (m: string) => void; warn: (m: string) => void }
}) => Promise<{ posteadas: Red[] }>

let notaEnLaBase: NotaConRelaciones | null = null

/** `social_posts`, por `nota_id:platform`, como el UNIQUE de la 0007. */
const posteos = new Map<
  string,
  Pick<SocialPost, 'platform' | 'status' | 'attempts' | 'error_message' | 'external_post_id'> & {
    nota_id: string
    created_at?: string
  }
>()
const clave = (notaId: string, red: Red) => `${notaId}:${red}`
let falloAlMarcar = false

const registro = {
  registrosDeNota: vi.fn(async (notaId: string) =>
    [...posteos.values()].filter((p) => p.nota_id === notaId).map((p) => ({ ...p })),
  ),
  marcarEnCurso: vi.fn(async (notaId: string, _slug: string, red: Red, previos: number) => {
    if (falloAlMarcar) return false
    posteos.set(clave(notaId, red), {
      // El `created_at` es el de la primera vez: un upsert no lo cambia.
      created_at: posteos.get(clave(notaId, red))?.created_at ?? new Date().toISOString(),
      nota_id: notaId,
      platform: red,
      status: 'processing',
      attempts: previos + 1,
      error_message: null,
      external_post_id: null,
    })
    return true
  }),
  marcarExito: vi.fn(async (notaId: string, red: Red, datos: { externalPostId?: string }) => {
    const fila = posteos.get(clave(notaId, red))
    if (fila) Object.assign(fila, { status: 'success', external_post_id: datos.externalPostId ?? null })
  }),
  // Un `update`: si no hay fila, no escribe nada, igual que en la base.
  marcarFallo: vi.fn(async (notaId: string, red: Red, motivo: string) => {
    const fila = posteos.get(clave(notaId, red))
    if (fila) Object.assign(fila, { status: 'failed', error_message: motivo })
  }),
  // Un `update ... where status <> 'success'`: nunca pisa lo que ya salió.
  anotarNoSePostea: vi.fn(async (notaId: string, motivo: string) => {
    for (const fila of posteos.values()) {
      if (fila.nota_id === notaId && fila.status !== 'success') {
        Object.assign(fila, { status: 'failed', error_message: motivo })
      }
    }
  }),
  registrarSalteo: vi.fn(async (notaId: string, _slug: string, red: Red, motivo: string) => {
    const fila = posteos.get(clave(notaId, red))
    if (fila?.status === 'success' || fila?.status === 'processing') return
    posteos.set(clave(notaId, red), {
      nota_id: notaId,
      platform: red,
      status: 'failed',
      attempts: fila?.attempts ?? 0,
      error_message: motivo,
      external_post_id: null,
    })
  }),
}

/** Las redes con credenciales cargadas. */
let conCredenciales = new Set<Red>(['facebook', 'instagram', 'x'])

/** El servicio externo de redes: anota cada posteo y contesta lo que se le diga. */
type Respuesta = { externalPostId?: string; error?: string }
const publicar = vi.fn<(red: Red, publicacion: unknown) => Promise<Respuesta>>(async (red) => ({
  externalPostId: `externo-${red}`,
}))

let handler: Handler | null = null

vi.mock('@/lib/inngest/client', () => ({
  inngest: {
    createFunction: (_config: unknown, fn: Handler) => {
      handler = fn
      return { id: 'postear-nota' }
    },
  },
  notaPublicada: { name: 'nota/publicada' },
}))
vi.mock('@/lib/supabase/queries/notas', () => ({ getNotaParaPostear: async () => notaEnLaBase }))
vi.mock('@/lib/supabase/queries/partidos', () => ({ getPartidosPorIds: async () => [] }))
vi.mock('@/lib/social/registro', () => registro)
vi.mock('@/lib/social/redes', () => ({
  tieneCredenciales: (red: Red) => conCredenciales.has(red),
  publicadorDe: (red: Red) => (publicacion: unknown) => publicar(red, publicacion),
}))

await import('@/lib/inngest/funciones/nota-publicada')

// ============================================
// Datos y ayudas
// ============================================

const NOTA_ID = 'nota-1'

function nota(cambios: Partial<NotaConRelaciones> = {}): NotaConRelaciones {
  return {
    id: NOTA_ID,
    titulo: 'Las Tiburonas ganaron el clásico',
    slug: 'las-tiburonas-ganaron-el-clasico',
    bajada: 'El equipo de Mar del Plata sumó de a tres en el Minella.',
    cuerpo: { type: 'doc', content: [] },
    imagen_portada: 'https://bucket.supabase.co/storage/v1/object/public/imagenes/foto.jpg',
    imagen_alt: 'Las jugadoras festejan',
    imagen_credito: null,
    categoria: 'cronica',
    temporada_id: null,
    partido_id: null,
    autor_id: 'autor-charlie',
    estado: 'publicada',
    publicada_en: '2026-12-13T15:00:00.000Z',
    publicar_en: null,
    destacada: false,
    auto_post: true,
    redes: ['facebook', 'instagram', 'x'],
    created_at: '2026-12-13T14:00:00.000Z',
    updated_at: '2026-12-13T15:00:00.000Z',
    autor: {
      id: 'autor-charlie',
      nombre: 'Charlie Redondo',
      slug: 'charlie-redondo',
      bio: null,
      foto_url: null,
      instagram: null,
      x_handle: null,
      firma_como: null,
    } as NotaConRelaciones['autor'],
    temporada: null,
    partido: null,
    ...cambios,
  }
}

const pasos: string[] = []
const logger = { info: vi.fn(), warn: vi.fn() }

/** Una corrida de la función, como la dispara el evento `nota/publicada`. */
function correr(forzado?: boolean) {
  if (!handler) throw new Error('El módulo no registró la función en Inngest')
  return handler({
    event: { data: { notaId: NOTA_ID, slug: 'las-tiburonas-ganaron-el-clasico', ...(forzado ? { forzado } : {}) } },
    step: {
      run: async (id, fn) => {
        pasos.push(id)
        return fn()
      },
    },
    logger,
  })
}

/** A qué redes se posteó, en orden. */
const redesPosteadas = () => publicar.mock.calls.map(([red]) => red)
const estado = (red: Red) => posteos.get(clave(NOTA_ID, red))

/** Cuándo se intentó postear por primera vez: el día que salió `nota()`. */
const PRIMER_POSTEO = '2026-12-13T15:01:00.000Z'

function yaHabia(red: Red, status: SocialPost['status'], attempts = 1, creadoEn = PRIMER_POSTEO) {
  posteos.set(clave(NOTA_ID, red), {
    created_at: creadoEn,
    nota_id: NOTA_ID,
    platform: red,
    status,
    attempts,
    error_message: null,
    external_post_id: status === 'success' ? `externo-${red}` : null,
  })
}

beforeEach(() => {
  notaEnLaBase = nota()
  posteos.clear()
  falloAlMarcar = false
  conCredenciales = new Set<Red>(['facebook', 'instagram', 'x'])
  pasos.length = 0
  publicar.mockClear()
  publicar.mockImplementation(async (red: Red) => ({ externalPostId: `externo-${red}` }))
  for (const espia of Object.values(registro)) espia.mockClear()
  logger.info.mockClear()
  logger.warn.mockClear()
})

// ============================================
// Casos
// ============================================

describe('postearNota — una nota nueva', () => {
  it('postea una sola vez en cada red y deja las tres en success', async () => {
    const r = await correr()

    expect(r).toEqual({ posteadas: ['facebook', 'instagram', 'x'] })
    expect(redesPosteadas()).toEqual(['facebook', 'instagram', 'x'])
    for (const red of ['facebook', 'instagram', 'x'] as const) {
      expect(estado(red)).toMatchObject({ status: 'success', attempts: 1, external_post_id: `externo-${red}` })
    }
  })

  it('cada red es un paso aparte de Inngest, y se marca en curso antes de postear', async () => {
    await correr()

    expect(pasos).toEqual(['leer-la-nota', 'leer-los-posteos', 'postear-facebook', 'postear-instagram', 'postear-x'])
    const marca = registro.marcarEnCurso.mock.invocationCallOrder[0] ?? 0
    const posteo = publicar.mock.invocationCallOrder[0] ?? 0
    expect(marca).toBeLessThan(posteo)
  })

  it('sólo postea en las redes que eligió quien escribió', async () => {
    notaEnLaBase = nota({ redes: ['facebook'] })

    const r = await correr()

    expect(r.posteadas).toEqual(['facebook'])
    expect(redesPosteadas()).toEqual(['facebook'])
    expect(estado('x')).toBeUndefined()
  })
})

describe('postearNota — reintentar no postea dos veces', () => {
  /**
   * **El test que importa.** El mismo evento llega dos veces —Inngest
   * reintenta, o se publicó de nuevo—: la segunda corrida lee `social_posts`,
   * ve las tres en success y no llama a ninguna red.
   */
  it('una segunda corrida del mismo evento no vuelve a postear', async () => {
    await correr()
    publicar.mockClear()

    const r = await correr()

    expect(r.posteadas).toEqual([])
    expect(publicar).not.toHaveBeenCalled()
    expect(estado('facebook')).toMatchObject({ status: 'success', attempts: 1 })
  })

  it('ni forzando desde el panel se vuelve a postear lo que ya salió', async () => {
    await correr()
    publicar.mockClear()

    const r = await correr(true)

    expect(r.posteadas).toEqual([])
    expect(publicar).not.toHaveBeenCalled()
  })

  it('reintenta sólo la red que había fallado', async () => {
    yaHabia('facebook', 'success')
    yaHabia('instagram', 'failed')
    yaHabia('x', 'success')

    const r = await correr()

    expect(r.posteadas).toEqual(['instagram'])
    expect(redesPosteadas()).toEqual(['instagram'])
    expect(estado('instagram')).toMatchObject({ status: 'success', attempts: 2 })
  })

  /**
   * `processing` quiere decir que otra corrida la tomó y no terminó.
   * Intentarla en paralelo es exactamente cómo se publica dos veces.
   */
  it('una red en curso desde otra corrida no se toca', async () => {
    yaHabia('instagram', 'processing')

    await correr()

    expect(redesPosteadas()).toEqual(['facebook', 'x'])
  })

  it('con 4 intentos fallidos se da por agotada: no se intenta y queda el motivo', async () => {
    yaHabia('x', 'failed', 4)

    await correr()

    expect(redesPosteadas()).toEqual(['facebook', 'instagram'])
    expect(estado('x')?.error_message).toContain('Se intentó 4 veces')
  })
})

describe('postearNota — si la red social falla', () => {
  it('el error queda registrado en social_posts y las otras redes salen igual', async () => {
    publicar.mockImplementation(async (red: Red) =>
      red === 'instagram' ? { error: 'Instagram devolvió 500' } : { externalPostId: `externo-${red}` },
    )

    const r = await correr()

    expect(r.posteadas).toEqual(['facebook', 'x'])
    expect(estado('instagram')).toMatchObject({ status: 'failed', error_message: 'Instagram devolvió 500' })
    expect(estado('facebook')?.status).toBe('success')
    expect(estado('x')?.status).toBe('success')
  })

  /**
   * "No rompe la publicación": la nota ya estaba publicada antes de que esto
   * corriera —la función sólo la lee, no tiene cómo escribirla— y aunque las
   * tres redes fallen, la función termina sin tirar y deja anotado cada error.
   */
  it('no rompe la publicación: aunque fallen las tres, termina sin tirar y anota cada error', async () => {
    publicar.mockResolvedValue({ error: 'Las tres redes caídas' })

    await expect(correr()).resolves.toEqual({ posteadas: [] })
    for (const red of ['facebook', 'instagram', 'x'] as const) {
      expect(estado(red)).toMatchObject({ status: 'failed', error_message: 'Las tres redes caídas' })
    }
  })

  /**
   * Sin registro no hay idempotencia: postear igual sería apostar a que no hay
   * otra corrida, y la apuesta se paga publicando dos veces.
   */
  it('si no se puede marcar en curso, no se llama a la red', async () => {
    falloAlMarcar = true

    const r = await correr()

    expect(r.posteadas).toEqual([])
    expect(publicar).not.toHaveBeenCalled()
    expect(registro.marcarFallo).toHaveBeenCalledWith(
      NOTA_ID,
      'facebook',
      'No se pudo escribir el registro del posteo.',
    )
  })

  it('sin credenciales no se llama a la red, y queda constancia de por qué', async () => {
    conCredenciales = new Set<Red>(['facebook', 'x'])

    await correr()

    expect(redesPosteadas()).toEqual(['facebook', 'x'])
    expect(estado('instagram')).toMatchObject({
      status: 'failed',
      error_message: 'Faltan las credenciales de Instagram.',
    })
  })

  /**
   * El contrato de los publicadores es devolver `{ error }` y no tirar (ver
   * `redes.ts`). Si uno tira igual, la función deja subir el error para que
   * Inngest reintente el paso, y la red queda `processing`: las corridas
   * automáticas no la tocan y sólo un reintento forzado la destraba.
   */
  it('si el publicador tira en vez de devolver el error, Inngest reintenta y la red queda en curso', async () => {
    publicar.mockImplementation(async (red: Red) => {
      if (red === 'instagram') throw new Error('socket hang up')
      return { externalPostId: `externo-${red}` }
    })

    await expect(correr()).rejects.toThrow('socket hang up')
    expect(estado('facebook')?.status).toBe('success')
    expect(estado('instagram')).toMatchObject({ status: 'processing', error_message: null })
  })
})

describe('postearNota — lo que no se postea', () => {
  it('una nota que ya no existe no postea nada', async () => {
    notaEnLaBase = null

    const r = await correr()

    expect(r.posteadas).toEqual([])
    expect(publicar).not.toHaveBeenCalled()
    expect(registro.registrosDeNota).not.toHaveBeenCalled()
  })

  it('una nota que volvió a borrador no postea nada', async () => {
    notaEnLaBase = nota({ estado: 'borrador' })

    const r = await correr()

    expect(r.posteadas).toEqual([])
    expect(publicar).not.toHaveBeenCalled()
  })

  /**
   * **Hallazgo (DEF-21): la función no chequeaba si la nota es de archivo.** Esa decisión
   * la toma sólo `publicarNota()`, que no emite el evento. Pero el evento
   * también lo emite el botón "Reintentar" del panel (`reintentarPosteos`,
   * forzado) y la función posta cualquier nota publicada que le llegue.
   *
   * Cómo se llega: una nota sale hoy, Instagram falla, y después se la refecha
   * a 2023 (pasa a ser archivo). Sigue apareciendo en /admin/posteos con
   * "Reintentar", y reintentar la postea en Instagram como si fuera de hoy.
   *
   * Estuvo con `it.fails` hasta que se arregló. Ahora la función compara la
   * fecha de la nota con la del primer posteo (`created_at` en
   * `social_posts`), que es lo que `publicarNota()` compara con "ahora".
   */
  it('una nota de archivo no se postea, aunque llegue un reintento forzado', async () => {
    notaEnLaBase = nota({ publicada_en: '2023-04-02T21:00:00.000Z' })
    yaHabia('facebook', 'success')
    yaHabia('instagram', 'failed')
    yaHabia('x', 'success')

    await correr(true)

    expect(publicar).not.toHaveBeenCalled()
    // El motivo queda en social_posts, y lo que ya salió no se toca.
    expect(estado('instagram')).toMatchObject({ status: 'failed' })
    expect(estado('instagram')?.error_message).toContain('archivo')
    expect(estado('facebook')).toMatchObject({ status: 'success', error_message: null })
    expect(estado('x')).toMatchObject({ status: 'success', error_message: null })
  })

  it('reintentar dos veces una nota de archivo no postea nunca', async () => {
    notaEnLaBase = nota({ publicada_en: '2023-04-02T21:00:00.000Z' })
    yaHabia('facebook', 'success')
    yaHabia('instagram', 'failed')

    await correr(true)
    await correr(true)

    expect(publicar).not.toHaveBeenCalled()
    expect(estado('facebook')?.status).toBe('success')
  })

  it.each([
    ['archivada', 'archivada'],
    ['en borrador', 'borrador'],
    ['programada', 'programada'],
  ] as const)('una nota %s con un reintento forzado no se postea y deja el motivo', async (texto, estadoNota) => {
    notaEnLaBase = nota({ estado: estadoNota })
    yaHabia('facebook', 'success')
    yaHabia('instagram', 'failed')

    const r = await correr(true)

    expect(r.posteadas).toEqual([])
    expect(publicar).not.toHaveBeenCalled()
    expect(estado('instagram')?.error_message).toBe(`No se posteó: la nota está ${texto}.`)
    expect(estado('facebook')).toMatchObject({ status: 'success', error_message: null })
  })

  it('una nota eliminada no postea y no rompe (no queda fila donde anotar: social_posts cae en cascada)', async () => {
    notaEnLaBase = null

    await expect(correr(true)).resolves.toEqual({ posteadas: [] })
    expect(publicar).not.toHaveBeenCalled()
    expect(registro.anotarNoSePostea).not.toHaveBeenCalled()
  })
})

/**
 * El otro lado de DEF-21: el arreglo no puede bloquear un reintento legítimo.
 * "Archivo" es una nota fechada antes de su primer posteo, no una nota vieja:
 * si Instagram falló hace tres días, reintentar hoy tiene que andar.
 */
describe('postearNota — un reintento legítimo de una nota que no es de archivo', () => {
  const HACE_TRES_DIAS = '2026-12-10T15:00:00.000Z'

  it('una nota publicada hace tres días se reintenta y postea sólo la red que faltaba', async () => {
    notaEnLaBase = nota({ publicada_en: HACE_TRES_DIAS })
    yaHabia('facebook', 'success', 1, '2026-12-10T15:01:00.000Z')
    yaHabia('instagram', 'failed', 1, '2026-12-10T15:01:00.000Z')
    yaHabia('x', 'success', 1, '2026-12-10T15:01:00.000Z')

    const r = await correr(true)

    expect(r.posteadas).toEqual(['instagram'])
    expect(redesPosteadas()).toEqual(['instagram'])
  })

  it('reintentarlo dos veces postea una sola vez (idempotencia)', async () => {
    notaEnLaBase = nota({ publicada_en: HACE_TRES_DIAS })
    yaHabia('facebook', 'success', 1, '2026-12-10T15:01:00.000Z')
    yaHabia('instagram', 'failed', 1, '2026-12-10T15:01:00.000Z')
    yaHabia('x', 'success', 1, '2026-12-10T15:01:00.000Z')

    await correr(true)
    await correr(true)

    expect(redesPosteadas()).toEqual(['instagram'])
    expect(estado('instagram')?.status).toBe('success')
  })
})
