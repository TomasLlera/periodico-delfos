import { afterEach, describe, expect, it, vi } from 'vitest'
import { crearNotaPorApi, publicarNotaPorApi } from '@/lib/api/notas-cliente'
import { avisoSinRed, enviarSinPerder } from '@/lib/envio-nota'
import type { EntradaNota } from '@/lib/nota'

/**
 * DEF-16 (issue #17) — se corta la red mientras se publica.
 *
 * Lo que tiene que pasar, y lo que estos casos fijan:
 *
 * 1. **El editor no pierde lo escrito**: el envío no tira, así que el
 *    formulario no se desmonta, y la entrada que se mandó sale intacta.
 * 2. **Avisa del error**, con un mensaje que dice que no se pudo *confirmar*
 *    —no que no se guardó— y que se puede volver a tocar el botón.
 * 3. **Deja reintentar**, y el reintento lleva el mismo id: si el primer
 *    pedido sí había llegado, el servidor actualiza esa nota en vez de crear
 *    otra (eso lo prueba `notas.corte.test.ts`).
 *
 * El corte se simula como lo ve el navegador: `fetch` rechaza con
 * `TypeError: Failed to fetch`, y un Server Action sin red tira.
 */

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

/** Lo que manda el navegador cuando la red no está. */
const sinRed = () => Promise.reject(new TypeError('Failed to fetch'))

const publicada = () =>
  Promise.resolve(
    Response.json({ id: ID, slug: ENTRADA.slug }, { status: 201, headers: { Location: '/nota/x' } }),
  )

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('DEF-16 — la red se corta mientras se publica', () => {
  it('no tira, avisa que no se pudo confirmar y no toca lo escrito', async () => {
    vi.stubGlobal('fetch', vi.fn(sinRed))
    const entrada = structuredClone(ENTRADA)

    const r = await enviarSinPerder('publicar', () => publicarNotaPorApi(entrada, ID, null))

    expect(r).toMatchObject({ sinRed: true, error: avisoSinRed('publicar') })
    expect(r?.id).toBeUndefined()
    expect(entrada).toEqual(ENTRADA)
  })

  it('al volver la señal, el reintento publica con el mismo id', async () => {
    const red = vi.fn().mockImplementationOnce(sinRed).mockImplementationOnce(publicada)
    vi.stubGlobal('fetch', red)

    const primero = await enviarSinPerder('publicar', () => publicarNotaPorApi(ENTRADA, ID, null))
    expect(primero?.sinRed).toBe(true)

    const reintento = await enviarSinPerder('publicar', () => publicarNotaPorApi(ENTRADA, ID, null))
    expect(reintento).toEqual({ id: ID, slug: ENTRADA.slug })

    const ids = red.mock.calls.map(([, init]) => JSON.parse((init as RequestInit).body as string).id)
    expect(ids).toEqual([ID, ID])
  })

  it('crear una nota nueva también manda el id reservado, para que el reintento no duplique', async () => {
    const red = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(sinRed)
    vi.stubGlobal('fetch', red)

    const r = await enviarSinPerder('guardar', () => crearNotaPorApi(ENTRADA, ID))

    expect(r?.error).toBe(avisoSinRed('guardar'))
    expect(JSON.parse(red.mock.calls[0]?.[1].body as string)).toMatchObject({
      id: ID,
      titulo: ENTRADA.titulo,
    })
  })

  /**
   * Programar y subir la foto son Server Actions: sin red **tiran**, no
   * devuelven. Era lo que mandaba el panel a la pantalla de error de Next.
   */
  it('si el envío tira —un Server Action sin red—, lo convierte en aviso', async () => {
    const r = await enviarSinPerder('programar', () => Promise.reject(new TypeError('Failed to fetch')))

    expect(r).toEqual({ sinRed: true, error: avisoSinRed('programar') })
  })

  it('el aviso dice que no se pudo confirmar, que lo escrito sigue y que se puede reintentar', () => {
    const aviso = avisoSinRed('publicar')

    expect(aviso).toContain('no pudimos confirmar que la nota se haya publicado')
    expect(aviso).toContain('Lo que escribiste sigue acá')
    expect(aviso).toContain('tocá Publicar de nuevo')
  })
})

describe('enviarSinPerder, sin corte', () => {
  it('un error del servidor pasa tal cual: no es un corte', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(
          Response.json(
            { error: { codigo: 'conflicto', mensaje: 'Ya existe una nota con ese slug.' } },
            { status: 409 },
          ),
        ),
      ),
    )

    const r = await enviarSinPerder('publicar', () => publicarNotaPorApi(ENTRADA, ID, null))

    expect(r?.sinRed).toBeUndefined()
    expect(r?.error).toContain('slug')
  })

  it('si el paso corta solo (la foto no sirve), devuelve null y no inventa un aviso', async () => {
    expect(await enviarSinPerder('guardar', async () => null)).toBeNull()
  })
})
