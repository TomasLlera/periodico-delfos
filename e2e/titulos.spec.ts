import { expect, test, type Page } from '@playwright/test'

/**
 * Un `<h1>` por página en las páginas con datos: ficha de partido, nota,
 * jugadora, plantel y temporada, más la portada.
 *
 * `medidas.spec.ts` ya hace este chequeo, pero sobre rutas fijas y las demos.
 * Las páginas de acá tienen slug, y **ningún slug se escribe a mano**: se
 * buscan entre los links que el propio sitio publica, así que el test sigue
 * andando cuando cambian los datos. Si el sitio no muestra ningún link de un
 * tipo, el test falla diciendo cuál falta en vez de saltearse en silencio.
 *
 * Nació con DEF-18 (#16): la ficha de partido no tenía `<h1>`. La página le
 * pasaba `nivelTitulo={2}` a la planilla, con un comentario arriba que decía lo
 * contrario.
 */

async function primerLink(page: Page, desde: string, prefijo: string): Promise<string> {
  await page.goto(desde, { waitUntil: 'load' })
  const href = await page
    .locator(`a[href^="${prefijo}"]`)
    .first()
    .getAttribute('href', { timeout: 10_000 })
    .catch(() => null)
  expect(href, `no hay ningún link a ${prefijo}… en ${desde}`).toBeTruthy()
  return href as string
}

async function esperarUnH1(page: Page, url: string) {
  const respuesta = await page.goto(url, { waitUntil: 'load' })
  expect(respuesta?.status(), `${url} tiene que responder 200`).toBe(200)
  await expect(page.locator('h1'), `${url} tiene que tener exactamente un h1`).toHaveCount(1)
}

test('la ficha de partido tiene un solo h1', async ({ page }) => {
  await esperarUnH1(page, await primerLink(page, '/fixture', '/partido/'))
})

test('la portada tiene un solo h1', async ({ page }) => {
  await esperarUnH1(page, '/')
})

test('una nota tiene un solo h1', async ({ page }) => {
  await esperarUnH1(page, await primerLink(page, '/cronicas', '/nota/'))
})

test('una jugadora tiene un solo h1', async ({ page }) => {
  await esperarUnH1(page, await primerLink(page, '/plantel', '/jugadora/'))
})

test('el plantel tiene un solo h1', async ({ page }) => {
  await esperarUnH1(page, '/plantel')
})

test('una temporada tiene un solo h1', async ({ page }) => {
  await esperarUnH1(page, await primerLink(page, '/fixture', '/temporada/'))
})
