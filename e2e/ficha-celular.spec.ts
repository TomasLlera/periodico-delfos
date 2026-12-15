import { expect, test, type Page } from '@playwright/test'

/**
 * La ficha de partido en un celular chico: DEF-19 (#13).
 *
 * El caso de prueba CP-M04 se hizo con 360 × 640, que es el ancho de un Android
 * de gama baja, y no con los 375 del resto de la suite. Por eso este archivo
 * fija su propia pantalla.
 *
 * **Ningún slug se escribe a mano.** Se recorren los partidos que publica
 * `/fixture` hasta dar con uno que tenga formación y tabla, que son las dos
 * cosas que se miden. Si no hay ninguno, el test falla diciéndolo en vez de
 * saltearse en silencio.
 */

test.use({ viewport: { width: 360, height: 640 }, isMobile: true, hasTouch: true })

const VERTICAL = { width: 360, height: 640 }
const HORIZONTAL = { width: 640, height: 360 }

/** Un partido con formación cargada y tabla de esa fecha. */
async function partidoCompleto(page: Page): Promise<string> {
  await page.goto('/fixture', { waitUntil: 'load' })
  const hrefs = await page
    .locator('a[href^="/partido/"]')
    .evaluateAll((links) => [...new Set(links.map((a) => a.getAttribute('href') ?? ''))])

  for (const href of hrefs.slice(0, 15)) {
    await page.goto(href, { waitUntil: 'load' })
    const conTabla = (await page.locator('#tabla-a-la-fecha').count()) > 0
    const conFormacion = (await page.locator('main a[href^="/jugadora/"]').count()) > 0
    if (conTabla && conFormacion) return href
  }
  throw new Error('Ningún partido de /fixture tiene formación y tabla cargadas.')
}

/** Dos cuadros: lo que tarda el navegador en volver a maquetar después de un cambio de tamaño. */
async function dosCuadros(page: Page) {
  await page.evaluate(
    () => new Promise((listo) => requestAnimationFrame(() => requestAnimationFrame(listo))),
  )
}

/** Cuánto de la tabla se ve: su caja recortada contra la pantalla. */
async function tablaVisible(page: Page): Promise<{ visible: number; arriba: number; scroll: number }> {
  return page.evaluate(() => {
    const seccion = document.getElementById('tabla-a-la-fecha')?.closest('section')
    if (!seccion) return { visible: 0, arriba: Number.NaN, scroll: window.scrollY }
    const caja = seccion.getBoundingClientRect()
    const visible = Math.max(0, Math.min(caja.bottom, window.innerHeight) - Math.max(caja.top, 0))
    return { visible, arriba: Math.round(caja.top), scroll: Math.round(window.scrollY) }
  })
}

test('los links a las jugadoras miden al menos 44 px de alto', async ({ page }) => {
  await partidoCompleto(page)

  const altos = await page
    .locator('main a[href^="/jugadora/"]')
    .evaluateAll((links) =>
      links.map((a) => ({
        nombre: a.textContent?.trim() ?? '',
        alto: Math.round(a.getBoundingClientRect().height * 10) / 10,
      })),
    )

  expect(altos.length).toBeGreaterThan(0)
  const chicos = altos.filter(({ alto }) => alto < 44)
  expect(chicos, `links de menos de 44 px: ${JSON.stringify(chicos.slice(0, 5))}`).toEqual([])
})

test('al girar el celular, la tabla sigue a la vista', async ({ page }) => {
  await partidoCompleto(page)

  // Como en el caso de prueba: bajar hasta la tabla de posiciones.
  await page.locator('#tabla-a-la-fecha').evaluate((h) => h.scrollIntoView({ block: 'start' }))
  await dosCuadros(page)
  const antes = await tablaVisible(page)
  expect(antes.visible, 'la tabla tiene que verse antes de girar').toBeGreaterThan(0)

  await page.setViewportSize(HORIZONTAL)
  await dosCuadros(page)
  const acostado = await tablaVisible(page)
  expect(
    acostado.visible,
    `en horizontal la tabla quedó fuera de la pantalla (arriba: ${acostado.arriba}px, scroll: ${acostado.scroll})`,
  ).toBeGreaterThan(HORIZONTAL.height / 2)

  await page.setViewportSize(VERTICAL)
  await dosCuadros(page)
  const parado = await tablaVisible(page)
  expect(
    parado.visible,
    `de vuelta en vertical la tabla quedó fuera de la pantalla (arriba: ${parado.arriba}px, scroll: ${parado.scroll})`,
  ).toBeGreaterThan(VERTICAL.height / 2)
})
