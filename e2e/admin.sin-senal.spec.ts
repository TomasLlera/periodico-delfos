import { expect, test, type BrowserContext, type Page, type Route } from '@playwright/test'

/**
 * DEF-16 (#17): publicar sin señal no pierde la nota ni la duplica.
 *
 * **Ninguna nota llega a la base.** `/api/notas` y `/api/publicaciones` los
 * atiende un doble en memoria que aplica la misma regla que el servidor: la
 * nota se identifica por el id que reservó el editor, publicar dos veces la
 * misma no crea otra, y sólo la primera publicación "dispara el posteo". La
 * única base configurada es la de producción, y este test publica: no la toca.
 *
 * Lo que se prueba es **el panel**: que lo escrito quede en el navegador, que
 * sin red no se pierda nada ni aparezca la pantalla de error, y que al volver
 * la señal se retome **con el mismo id**. Si el panel mandara un id distinto o
 * creara la nota dos veces, el doble lo contaría. La idempotencia del servidor
 * de verdad la cubren `notas.corte.test.ts` y `notas.test.ts`.
 *
 * El login sí es el de siempre, contra Supabase Auth, con el usuario de
 * prueba de `scripts/usuario-e2e.ts`. Las lecturas del editor (temporadas,
 * partidos) también: no escriben nada.
 */

interface NotaDelDoble {
  titulo: string
  estado: 'borrador' | 'publicada'
}

/** La "base" del doble: notas por id, y cuántas veces se disparó el posteo. */
class Doble {
  notas = new Map<string, NotaDelDoble>()
  eventos = 0
  pedidos: { url: string; id: string | null }[] = []
  /** Escribe la nota y corta la conexión antes de contestar: la respuesta se pierde. */
  perderLaProximaRespuesta = false
  /**
   * Sin red. `context.setOffline()` apaga `navigator.onLine` y dispara los
   * eventos `offline`/`online` que mira el panel, **pero Playwright sigue
   * atendiendo las rutas interceptadas**: sin esto el doble contestaría como si
   * hubiera señal.
   */
  sinRed = false

  async atender(route: Route) {
    if (this.sinRed) return route.abort('internetdisconnected')

    const cuerpo = route.request().postDataJSON() as {
      id?: string | null
      nota?: { titulo: string; slug: string }
      titulo?: string
      slug?: string
    }
    const publicar = route.request().url().includes('/api/publicaciones')
    const nota = publicar ? cuerpo.nota : { titulo: cuerpo.titulo ?? '', slug: cuerpo.slug ?? '' }
    const id = cuerpo.id ?? null
    this.pedidos.push({ url: route.request().url(), id })

    if (!id || !nota) return route.fulfill({ status: 422, json: { error: { mensaje: 'Sin id' } } })

    const previa = this.notas.get(id)
    const estado = publicar ? 'publicada' : (previa?.estado ?? 'borrador')
    if (publicar && previa?.estado !== 'publicada') this.eventos += 1
    this.notas.set(id, { titulo: nota.titulo, estado })

    if (this.perderLaProximaRespuesta) {
      this.perderLaProximaRespuesta = false
      return route.abort('internetdisconnected')
    }
    return route.fulfill({ status: 201, json: { id, slug: nota.slug } })
  }
}

async function abrirEditor(page: Page): Promise<Doble> {
  const doble = new Doble()
  await page.route('**/api/notas', (r) => (r.request().method() === 'POST' ? doble.atender(r) : r.continue()))
  await page.route('**/api/publicaciones', (r) => doble.atender(r))
  await page.goto('/admin/notas/nueva', { waitUntil: 'load' })
  return doble
}

async function red(context: BrowserContext, doble: Doble, hay: boolean) {
  doble.sinRed = !hay
  await context.setOffline(!hay)
}

async function escribir(page: Page, titulo: string) {
  await page.getByRole('textbox', { name: 'Título', exact: true }).fill(titulo)
  await page.getByRole('textbox', { name: 'Bajada', exact: true }).fill('Una bajada de prueba del E2E sin señal.')
  await page.locator('.ProseMirror').click()
  await page.keyboard.type('El cuerpo de la nota de prueba.')
}

async function abrirVistaPreviaYPublicar(page: Page) {
  await page.getByRole('button', { name: 'Vista previa y publicar' }).click()
  await page.getByRole('button', { name: 'Publicar', exact: true }).click()
}

/** Lo que el editor dejó en `localStorage`. */
function borradoresGuardados(page: Page) {
  return page.evaluate(() =>
    Object.keys(localStorage)
      .filter((k) => k.startsWith('delfos:borrador:'))
      .map((k) => JSON.parse(localStorage.getItem(k) ?? 'null') as { id: string; entrada: { titulo: string } }),
  )
}

test.describe('DEF-16 — publicar sin señal', () => {
  test.beforeEach(async ({ page }) => {
    // Un borrador de otra corrida se ofrecería al abrir y taparía el editor.
    await page.goto('/admin/notas/nueva', { waitUntil: 'load' })
    await page.evaluate(() => {
      for (const k of Object.keys(localStorage)) if (k.startsWith('delfos:borrador:')) localStorage.removeItem(k)
    })
  })

  test('escribir, cortar la red, publicar, reconectar: una sola nota y un solo posteo', async ({ page, context }) => {
    const doble = await abrirEditor(page)
    await escribir(page, 'Nota de prueba sin señal')

    // (a) Mientras se escribe, lo escrito queda en el navegador.
    await expect.poll(async () => (await borradoresGuardados(page))[0]?.entrada.titulo).toBe('Nota de prueba sin señal')

    // (c) Sin red: avisa, no pierde nada y no cae en la pantalla de error.
    await red(context, doble, false)
    await abrirVistaPreviaYPublicar(page)
    await expect(page.getByText('Sin conexión: no pudimos confirmar que la nota se haya publicado')).toBeVisible()
    await expect(page.getByRole('textbox', { name: 'Título', exact: true })).toHaveValue('Nota de prueba sin señal')
    expect(doble.notas.size).toBe(0)

    // Al volver la señal, pregunta; no publica solo.
    await red(context, doble, true)
    const reanudar = page.getByRole('button', { name: 'Publicar ahora' })
    await expect(reanudar).toBeVisible()
    expect(doble.notas.size).toBe(0)

    await reanudar.click()
    await page.waitForURL('**/admin')

    expect(doble.notas.size).toBe(1)
    expect([...doble.notas.values()][0]).toEqual({ titulo: 'Nota de prueba sin señal', estado: 'publicada' })
    expect(doble.eventos).toBe(1)
    // Publicado y confirmado: el borrador local ya no hace falta.
    expect(await borradoresGuardados(page)).toEqual([])
  })

  test('si la publicación llegó y se perdió la respuesta, reintentar no duplica', async ({ page }) => {
    const doble = await abrirEditor(page)
    await escribir(page, 'Nota de prueba con la respuesta perdida')

    doble.perderLaProximaRespuesta = true
    await abrirVistaPreviaYPublicar(page)
    await expect(page.getByText('Sin conexión: no pudimos confirmar')).toBeVisible()
    // El servidor sí la escribió.
    expect(doble.notas.size).toBe(1)

    await page.getByRole('button', { name: 'Publicar ahora' }).click()
    await page.waitForURL('**/admin')

    // Dos pedidos, el mismo id: una nota y un posteo.
    const ids = doble.pedidos.filter((p) => p.url.includes('/api/publicaciones')).map((p) => p.id)
    expect(ids).toHaveLength(2)
    expect(new Set(ids).size).toBe(1)
    expect(doble.notas.size).toBe(1)
    expect(doble.eventos).toBe(1)
  })

  test('lo escrito sobrevive a cerrar la pestaña: al volver se ofrece recuperarlo', async ({ page }) => {
    await abrirEditor(page)
    await escribir(page, 'Nota de prueba recuperada')
    await expect.poll(async () => (await borradoresGuardados(page)).length).toBe(1)
    const [guardado] = await borradoresGuardados(page)

    await page.reload({ waitUntil: 'load' })
    await expect(page.getByText('Hay un borrador sin guardar en este dispositivo')).toBeVisible()
    await page.getByRole('button', { name: 'Recuperar' }).click()

    await expect(page.getByRole('textbox', { name: 'Título', exact: true })).toHaveValue('Nota de prueba recuperada')
    // Recupera con el id del borrador, no con el recién reservado: si el primer
    // envío había llegado, reintentar actualiza la misma nota.
    await expect.poll(async () => (await borradoresGuardados(page)).map((b) => b.id)).toEqual([guardado?.id])
  })
})
