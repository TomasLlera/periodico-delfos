import { expect, test, type Locator } from '@playwright/test'

/**
 * DEF-17 (#14): Safari de iPhone agranda la página al enfocar un campo con
 * letra de menos de 16 px, y no la vuelve a achicar al salir.
 *
 * El campo de la cabecera medía 13,6 px (`0.85rem`) y el de `/buscar`, 15,2 px
 * (`0.95rem`): los dos disparaban el zoom. Se mide el `font-size` **computado**
 * y no la clase, porque es lo que mira Safari.
 *
 * Fijado a 375 px en todos los proyectos donde corra: es el ancho donde pasa.
 * Edge no reproduce el zoom en sí —es una decisión de WebKit en iOS—, así que
 * esto prueba la causa y no el síntoma. La confirmación en un iPhone real queda
 * pendiente.
 */
test.use({ viewport: { width: 375, height: 900 } })

const MINIMO = 16

async function tamanoDeLetra(campo: Locator): Promise<number> {
  return campo.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))
}

test('el campo de búsqueda de la cabecera tiene letra de 16 px o más', async ({ page }) => {
  await page.goto('/', { waitUntil: 'load' })
  // El campo vive adentro de un `<details>`: se abre con la lupa.
  await page.locator('details:has(#q-cabecera) > summary').click()
  const campo = page.locator('#q-cabecera')
  await expect(campo).toBeVisible()
  expect(await tamanoDeLetra(campo)).toBeGreaterThanOrEqual(MINIMO)
})

test('el campo de búsqueda de /buscar tiene letra de 16 px o más', async ({ page }) => {
  await page.goto('/buscar', { waitUntil: 'load' })
  const campo = page.locator('#q')
  await expect(campo).toBeVisible()
  expect(await tamanoDeLetra(campo)).toBeGreaterThanOrEqual(MINIMO)
})
