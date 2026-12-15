'use client'

import { useRouter } from 'next/navigation'
import { useMemo, useState, useTransition } from 'react'
import { programarNota } from '@/actions/notas'
import { crearNotaPorApi, editarNotaPorApi, publicarNotaPorApi } from '@/lib/api/notas-cliente'
import { avisoSinRed, type Pendiente } from '@/lib/borrador'
import { enviarSinPerder } from '@/lib/envio-nota'
import { entradaDesdeNota, esquemaNota, slugDesdeTitulo, type EntradaNota } from '@/lib/nota'
import { esSobrePublicada, notaDePrevisualizacion } from '@/lib/vista-previa'
import { AvisoBorrador } from '@/components/admin/AvisoBorrador'
import { AvisoReconexion } from '@/components/admin/AvisoReconexion'
import { BarraAcciones } from '@/components/admin/BarraAcciones'
import { usarBorrador } from '@/components/admin/usarBorrador'
import { usarImagenElegida } from '@/components/admin/usarImagenElegida'
import { CampoImagen } from '@/components/admin/CampoImagen'
import type { NotaEnlazable } from '@/components/admin/EnlazarNota'
import { CamposClasificacion } from '@/components/admin/CamposClasificacion'
import { CamposEncabezado } from '@/components/admin/CamposEncabezado'
import { EditorCuerpo } from '@/components/admin/EditorCuerpo'
import { VistaPrevia } from '@/components/admin/VistaPrevia'
import type { Autor, NotaConRelaciones, PartidoConEquipos, Temporada } from '@/types'

/**
 * El formulario de nota, crear y editar con el mismo componente.
 *
 * Todo el estado vive acá y no en campos sueltos de un `<form>` porque el
 * cuerpo es un árbol de TipTap y porque la vista previa necesita el estado
 * completo sin haber guardado nada. Por eso los Server Actions reciben un
 * objeto y no un `FormData`.
 *
 * **El slug se calcula del título sólo mientras la nota no existe.** Una vez
 * guardada, renombrarla no le toca la URL: cambiarla rompe el link que se
 * compartió y la redirección 301 que apunta ahí (regla no negociable 8). El
 * campo queda editable a mano, que es la única forma prevista de cambiarlo.
 */

interface Props {
  /** La nota guardada, si se está editando. `null` al crear. */
  nota: NotaConRelaciones | null
  /**
   * El id que la nota nueva va a tener, reservado al abrir el editor. Es lo que
   * permite reintentar el primer envío después de un corte sin crear dos notas
   * (DEF-16). Al editar no hace falta: manda el de `nota`.
   */
  idReservado?: string
  temporadas: readonly Temporada[]
  partidos: readonly PartidoConEquipos[]
  /** Las publicadas, para el botón de anclar del editor. */
  enlazables: readonly NotaEnlazable[]
  /** El de la sesión. La vista previa lo necesita para firmar la nota. */
  autor: Autor
}

export function FormularioNota({ nota, idReservado, temporadas, partidos, enlazables, autor }: Props) {
  const router = useRouter()
  const [entrada, setEntrada] = useState<EntradaNota>(() => entradaDesdeNota(nota))
  const [errores, setErrores] = useState<Record<string, string>>({})
  const [aviso, setAviso] = useState<string | null>(null)
  const [guardando, empezar] = useTransition()

  // La foto elegida y todavía sin subir: ver `usarImagenElegida`.
  const imagen = usarImagenElegida({ onUrl: (url) => cambiar('imagen_portada', url), onAviso: setAviso })
  const [previa, setPrevia] = useState(false)

  const esNueva = nota === null

  // DEF-16: lo escrito se copia al navegador mientras se escribe, se ofrece al
  // volver a abrir, y lo que quedó a medias por un corte se retoma al volver la
  // red. Ver `usarBorrador`.
  const guardada = useMemo(() => entradaDesdeNota(nota), [nota])
  const borrador = usarBorrador({
    idInicial: nota?.id ?? idReservado ?? '',
    nueva: esNueva,
    entrada,
    guardada,
    alRecuperar: (b) => setEntrada(b.entrada),
    alVolverLaRed: (p) => {
      if (p.tipo === 'guardar') alGuardar()
    },
  })
  const id = nota?.id ?? (borrador.id || null)

  /**
   * Lo que pasa después de cada envío, igual para los tres. `true` si salió.
   * Sin red, lo escrito ya está en el dispositivo (se respaldó antes de
   * mandar) y queda anotado qué retomar.
   */
  function trasEnvio(r: { error?: string; motivos?: string[]; sinRed?: true }, p: Pendiente, respaldado: boolean): boolean {
    if (r.sinRed) {
      borrador.setPendiente(p)
      setAviso(avisoSinRed(p, respaldado))
      return false
    }
    if (r.error) {
      setAviso([r.error, ...(r.motivos ?? [])].join(' · '))
      return false
    }
    borrador.olvidar()
    return true
  }

  function reanudar(p: Pendiente) {
    borrador.setPendiente(null)
    if (p.tipo === 'publicar') alPublicar(p.publicadaEn)
    else if (p.tipo === 'programar') alProgramar(p.publicarEn)
    else alGuardar()
  }

  /**
   * La entrada como se va a ver, con la imagen elegida en el lugar de la
   * guardada. Es lo que validan Zod y la vista previa: así el alt se exige
   * desde que se elige la foto y no recién después de subirla.
   */
  const entradaEfectiva: EntradaNota = {
    ...entrada,
    imagen_portada: imagen.urlLocal ?? entrada.imagen_portada,
  }

  function elegirArchivo(nuevo: File | null) {
    if (imagen.elegir(nuevo) && !nuevo) cambiar('imagen_portada', null)
  }

  const conImagenSubida = () => imagen.subir(entrada)

  function cambiar<C extends keyof EntradaNota>(campo: C, valor: EntradaNota[C]) {
    setEntrada((previa) => ({ ...previa, [campo]: valor }))
  }

  function cambiarTitulo(titulo: string) {
    setEntrada((previa) => ({
      ...previa,
      titulo,
      // Sólo mientras no exista: después la URL ya está en la calle.
      slug: esNueva ? slugDesdeTitulo(titulo) : previa.slug,
    }))
  }

  /** Corre Zod y deja los errores al lado de cada campo. `true` si pasa. */
  function validar(): boolean {
    const parseo = esquemaNota.safeParse(entradaEfectiva)
    if (parseo.success) {
      setErrores({})
      return true
    }

    const encontrados: Record<string, string> = {}
    for (const issue of parseo.error.issues) {
      const campo = String(issue.path[0] ?? 'general')
      encontrados[campo] ??= issue.message
    }
    setErrores(encontrados)
    return false
  }

  /**
   * **Crear va por `POST /api/notas`; editar sigue yendo por el Server
   * Action.**
   *
   * La diferencia no es capricho: crear tiene códigos propios que vale la pena
   * que diga el servidor —201 cuando se creó, 409 cuando el slug ya existe— y
   * un Server Action contesta 200 en los dos casos, con el resultado metido
   * adentro del cuerpo. Desde la pestaña Network, crear una nota y fallar al
   * crearla eran la misma respuesta. Editar, en cambio, no agrega ningún
   * código nuevo: es el mismo 200 de siempre, así que moverlo no ganaba nada y
   * sí tocaba el camino por el que pasa todo lo ya publicado.
   *
   * Publicar y programar tampoco se movieron, por la misma razón y una más:
   * disparan el auto-posteo a las redes y ese camino no se toca sin motivo.
   */
  function alGuardar() {
    if (!validar()) return

    empezar(async () => {
      const respaldado = borrador.respaldar()
      // Crear es 201 y editar es 200: dos códigos porque son dos hechos. Lo
      // decide que la nota ya exista, que es lo mismo que decide `esNueva`.
      // Crear manda el id reservado: un reintento tras un corte no duplica.
      const r = await enviarSinPerder('guardar', async () => {
        const lista = await conImagenSubida()
        if (!lista) return null
        return nota?.id ? editarNotaPorApi(lista, nota.id) : crearNotaPorApi(lista, borrador.id)
      })
      if (!r || !trasEnvio(r, { tipo: 'guardar' }, respaldado)) return

      setAviso('Guardado')
      imagen.setArchivo(null)
      // Al crear, la URL pasa a ser la de la nota: recargar el editor no
      // vuelve a crear una segunda.
      if (esNueva && r.id) router.replace(`/admin/notas/${r.id}`)
      else router.refresh()
    })
  }

  /**
   * Abrir la vista previa es el paso obligado antes de publicar.
   *
   * No hay botón que publique derecho: publicar dispara el auto-posteo a las
   * redes, que no tiene vuelta atrás, y mirar cómo quedó cuesta un click. La
   * validación corre antes de abrirla — no tiene sentido previsualizar una nota
   * a la que le falta la bajada.
   *
   * Es una garantía de interfaz y no del servidor: `publicarNota` no tiene
   * forma de saber si alguien miró la preview, y con un solo autor no vale la
   * pena inventar un token firmado para demostrarlo. Lo que el servidor sí
   * vuelve a chequear es que la nota esté completa.
   */
  function abrirPrevia() {
    if (validar()) setPrevia(true)
  }

  /**
   * Igual que publicar, con la hora adentro. Comparte el mismo camino —subir la
   * imagen primero, mandar al servidor después— porque una nota programada va a
   * salir sin que nadie la mire de nuevo: lo que falla acá, falla de madrugada.
   */
  function alProgramar(publicarEn: string) {
    empezar(async () => {
      const respaldado = borrador.respaldar()
      // `programarNota` es un Server Action: sin red tira, y sin
      // `enviarSinPerder` eso era la pantalla de error y la nota perdida.
      const r = await enviarSinPerder('programar', async () => {
        const lista = await conImagenSubida()
        return lista ? programarNota(lista, id, publicarEn) : null
      })
      if (!r || !trasEnvio(r, { tipo: 'programar', publicarEn }, respaldado)) {
        setPrevia(false)
        return
      }
      router.push('/admin')
    })
  }

  /**
   * Publicar. Con `publicadaEn` es una nota de archivo: sale ya, pero fechada
   * entonces y sin postearse a las redes. Ver `publicarNota()`.
   */
  function alPublicar(publicadaEn: string | null = null) {
    empezar(async () => {
      // **Publicar va por `POST /api/publicaciones`, que devuelve 201.** Antes
      // iba por el Server Action y eso era un 200 tanto si la nota salía como
      // si le faltaba la bajada. Publicar hace existir `/nota/<slug>`, que
      // hasta ese momento devolvía 404: lo que ocurre es una creación, y el
      // código lo dice.
      //
      // Sin red, lo escrito queda en el formulario y el aviso dice que se puede
      // volver a publicar: con el mismo id, el servidor no crea otra nota.
      const respaldado = borrador.respaldar()
      const r = await enviarSinPerder('publicar', async () => {
        const lista = await conImagenSubida()
        return lista ? publicarNotaPorApi(lista, id, publicadaEn) : null
      })
      if (!r || !trasEnvio(r, { tipo: 'publicar', publicadaEn }, respaldado)) {
        setPrevia(false)
        return
      }
      router.push('/admin')
    })
  }

  return (
    <div className="flex flex-col gap-5">
      {borrador.oferta && (
        <AvisoBorrador
          borrador={borrador.oferta}
          actualizadaEn={nota?.updated_at ?? null}
          onRecuperar={borrador.recuperar}
          onDescartar={borrador.descartar}
        />
      )}

      <CamposEncabezado
        entrada={entrada}
        esNueva={esNueva}
        errores={errores}
        onTitulo={cambiarTitulo}
        onCambio={cambiar}
      />

      <div className="flex flex-col gap-1">
        <span className="meta text-text-muted">Cuerpo</span>
        <EditorCuerpo
          valor={entrada.cuerpo}
          onCambio={(d) => cambiar('cuerpo', d)}
          notas={enlazables}
          idActual={nota?.id ?? null}
          partidos={partidos}
        />
      </div>

      <CamposClasificacion
        entrada={entrada}
        temporadas={temporadas}
        partidos={partidos}
        onCambio={cambiar}
      />

      <CampoImagen
        urlGuardada={entrada.imagen_portada}
        urlLocal={imagen.urlLocal}
        alt={entrada.imagen_alt}
        credito={entrada.imagen_credito}
        errorAlt={errores.imagen_alt}
        onArchivo={elegirArchivo}
        onAlt={(v) => cambiar('imagen_alt', v)}
        onCredito={(v) => cambiar('imagen_credito', v)}
      />

      {borrador.pendiente && borrador.pendiente.tipo !== 'guardar' && borrador.hayConexion && (
        <AvisoReconexion
          pendiente={borrador.pendiente}
          ocupado={guardando}
          onReanudar={() => borrador.pendiente && reanudar(borrador.pendiente)}
        />
      )}

      <BarraAcciones
        aviso={aviso}
        ocupado={guardando}
        onGuardar={alGuardar}
        onVistaPrevia={abrirPrevia}
      />

      {previa && (
        <VistaPrevia
          nota={notaDePrevisualizacion({
            entrada: entradaEfectiva,
            autor,
            temporada: temporadas.find((t) => t.id === entrada.temporada_id) ?? null,
            partido: nota?.partido ?? null,
            existente: nota,
          })}
          sobrePublicada={esSobrePublicada(nota)}
          onVolver={() => setPrevia(false)}
          onPublicar={() => alPublicar()}
          onArchivar={(publicadaEn) => alPublicar(publicadaEn)}
          onProgramar={alProgramar}
          publicando={guardando}
        />
      )}
    </div>
  )
}

