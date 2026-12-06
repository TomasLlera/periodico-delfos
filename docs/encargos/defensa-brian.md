# Encargo — Brian: el test de publicar y la regla de las queries

Dos PRs chicos, uno atrás del otro. Además de arreglar algo, sirven para que
en la defensa puedas explicar **de primera mano** cómo se publica una nota,
quién puede escribir en la base y cómo está separado el acceso a datos, que
son las preguntas que te van a tocar.

Antes de arrancar, leé (en este orden): `CONTRIBUTING.md`, `src/middleware.ts`,
`supabase/migrations/0008_rls.sql` y `0014_roles_de_autor.sql`, y
`src/actions/notas.ts` desde `publicarNota` (línea ~250) hasta el final.

Flujo: rama desde `main` actualizado → PR → **Marco lo revisa** → merge.
Nada directo a `main`.

---

## PR 1 — `chore/db-regla-de-queries`

### Por qué

`CLAUDE.md` dice: "Todas las queries en `lib/supabase/queries/*`. Nunca inline
en un componente." Las páginas y componentes lo cumplen, pero **14 archivos de
`src/actions/` llaman `supabase.from(...)` directo** (9 veces sólo
`notas.ts`). Un evaluador que lee la regla y después el código lo va a
encontrar. Hay que elegir: o se cumple, o se reescribe para que diga lo que de
verdad se hace.

### Qué hacer

1. Listá las violaciones:
   `grep -rn "\.from('" src/actions src/lib/social src/lib/inngest`.
2. Decidí con Tomas cuál de los dos caminos:
   - **A (recomendado para llegar):** reescribir la regla en `CLAUDE.md` como
     "**Lecturas** en `lib/supabase/queries/*`; las **escrituras** viven en el
     Server Action que las dispara, junto a su validación". Y explicar por qué
     en dos líneas (la escritura va pegada a la validación Zod y a la
     revalidación de rutas; separarla agrega un salto sin ganar nada).
   - **B:** mover las escrituras de `actions/notas.ts` a
     `queries/notas.ts` (como ya existe `insertarNota`). Más trabajo, y hay
     que hacerlo sin romper nada.
3. De paso: agregar al `.gitignore` el export de WordPress
   (`*.WordPress.*.xml`). Hoy hay uno sin trackear en la raíz y un
   `git add .` lo sube con los emails de los usuarios del sitio viejo.

### Hecho cuando

La regla de `CLAUDE.md` y el código dicen lo mismo, y `git status` ya no
muestra el `.xml`.

### Lo que tenés que poder contestar

- Si la anon key de Supabase está en el navegador, ¿qué impide que cualquiera
  escriba en la base? (RLS y `es_autor()`, en la 0008.)
- ¿Para qué está el middleware si no es la defensa? (Leé su comentario.)
- ¿Por qué `getUser()` y no `getSession()`?

---

## PR 2 — `test/back-publicar-nota`

### Por qué

`publicarNota` es el corazón del panel y tiene **0 % de cobertura**. Ya tuvo
tres bugs (`30439ef` la firma, `b1eb205` la fecha, dos veces). Y decide algo
que no se deshace: si una nota dispara el posteo a las redes.

### Qué hacer

1. Crear `src/actions/notas.test.ts`. El patrón para mockear está en
   `src/app/api/notas/route.test.ts`: variables de módulo que cada test
   ajusta, y `vi.mock` de lo que hace I/O:
   - `@/lib/supabase/queries/autores` → `getAutorDeLaSesion`
   - `@/lib/supabase/server` → `createClient`, que devuelva un objeto con
     `from().select().eq().maybeSingle()` (para `fechaGuardada`) y
     `from().update()/insert().select().single()` (para guardar).
   - `@/lib/inngest/client` → `inngest.send` como `vi.fn()`.
   - `next/cache` → `revalidatePath` como `vi.fn()`.
   El archivo empieza con `'use server'`: eso no molesta a Vitest.
2. Casos mínimos:
   - Sin sesión → `codigo: 'sin_sesion'`, no se escribe nada.
   - Datos inválidos → `codigo: 'datos_invalidos'`.
   - **La fecha, en orden:** si quien escribe eligió una, gana esa; si no, la
     que la nota ya tenía; si no hay ninguna, ahora. (Es el bug de
     `b1eb205`: editar una nota de mayo en octubre la refechaba.)
   - Fecha elegida futura → `codigo: 'fecha_invalida'`.
   - **Nota de archivo (fecha vieja) → `inngest.send` NO se llama.** Éste es
     el test que importa. Usá `esDeArchivo` de `src/lib/nota.ts` para saber
     dónde está el corte.
   - Nota reciente con redes activadas → `inngest.send` se llama una vez.
   - Editar (con `id`) **no cambia la firma** (`autor_id` sólo va en el
     `insert`).

### Hecho cuando

Los tests nuevos pasan, la cobertura de `src/actions/notas.ts` deja de ser 0
(con el `pnpm test:cov` del PR de Marco), y `tsc`, lint y build siguen verdes.

### Lo que tenés que poder contestar

- Contame qué pasa, paso por paso, cuando Charlie aprieta "Publicar".
- ¿Por qué una nota de archivo no se postea a las redes?
- ¿Por qué se vuelve a validar en el servidor si el formulario ya validó?
- ¿Quién puede borrar una nota de otro autor, y dónde se decide? (Pista:
  no hay ningún `if` en el código.)
