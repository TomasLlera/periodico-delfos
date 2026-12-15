/**
 * Mandar una nota al servidor sin perder lo escrito si se corta la red
 * (DEF-16, issue #17).
 *
 * **Qué pasaba.** Programar y subir la foto son Server Actions, y un Server
 * Action sin red no devuelve un error: **tira**. Nadie lo atajaba, la
 * transición reventaba y el panel caía en la pantalla genérica de Next, en
 * inglés y sin botones. El formulario se desmontaba y lo escrito se iba con él.
 *
 * **Qué hace esto.** Envuelve el envío: lo que tire se convierte en un
 * resultado con `sinRed`, el formulario sigue montado con todo lo que tenía, y
 * el aviso dice qué pasó y qué hacer. Reintentar es tocar el mismo botón: el id
 * de la nota lo reservó el editor al abrirse, así que el servidor reconoce la
 * nota si el primer envío llegó y sólo se perdió la respuesta.
 */

export type AccionNota = 'guardar' | 'publicar' | 'programar'

export interface ResultadoEnvio {
  id?: string
  slug?: string
  error?: string
  motivos?: string[]
  sinRed?: true
}

const PARTICIPIO: Record<AccionNota, string> = {
  guardar: 'guardado',
  publicar: 'publicado',
  programar: 'programado',
}

const BOTON: Record<AccionNota, string> = {
  guardar: 'Guardar',
  publicar: 'Publicar',
  programar: 'Programar',
}

/**
 * El aviso cuando el envío no tuvo respuesta.
 *
 * **"No pudimos confirmar", no "no se guardó".** Sin respuesta no hay forma de
 * saber si el pedido llegó: el corte pudo ser a la ida o a la vuelta. Decir que
 * no se guardó cuando sí se guardó lleva a reescribir la nota.
 */
export function avisoSinRed(accion: AccionNota): string {
  return (
    `Sin conexión: no pudimos confirmar que la nota se haya ${PARTICIPIO[accion]}. ` +
    `Lo que escribiste sigue acá. Cuando vuelva la señal, tocá ${BOTON[accion]} de nuevo: ` +
    'no se va a duplicar.'
  )
}

/**
 * Corre el envío y nunca tira.
 *
 * - Si el paso tira —un Server Action sin red—, devuelve `sinRed`.
 * - Si el paso devuelve `sinRed` —un `fetch` a `/api` sin red—, le cambia el
 *   mensaje por el de esta acción.
 * - Si no, devuelve lo que devolvió el paso, `null` incluido (el paso cortó
 *   solo y ya avisó por su cuenta, como cuando la foto no sirve).
 */
export async function enviarSinPerder<T extends ResultadoEnvio>(
  accion: AccionNota,
  paso: () => Promise<T | null>,
): Promise<T | ResultadoEnvio | null> {
  try {
    const r = await paso()
    return r?.sinRed ? { ...r, error: avisoSinRed(accion) } : r
  } catch {
    return { error: avisoSinRed(accion), sinRed: true }
  }
}
