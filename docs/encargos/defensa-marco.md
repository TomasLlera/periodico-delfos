# Encargo — Marco: cobertura en el CI y el test del auto-posteo

Dos PRs chicos, uno atrás del otro. Además de arreglar algo, sirven para que
en la defensa puedas explicar **de primera mano** el CI, la cobertura y el
fan-out a redes, que son las preguntas que te van a tocar.

Antes de arrancar, leé (en este orden): `CONTRIBUTING.md`,
`.github/workflows/ci.yml` entero (está comentado paso por paso),
`scripts/complejidad.ts` y `REPORTE_COBERTURA.md`.

Flujo: rama desde `main` actualizado → PR → **Brian lo revisa** → merge.
Nada directo a `main`.

---

## PR 1 — `chore/back-cobertura-en-ci`

### Por qué

Hoy la cobertura no se puede medir desde el proyecto: `@vitest/coverage-v8`
no está instalado. El último número (27 % de todo `src/`, 80 % de la lógica
pura) está en un reporte del 26/10 y nadie puede reproducirlo en vivo. Si el
tribunal pregunta "¿cuánta cobertura tienen?", la respuesta tiene que salir de
un comando, no de un documento.

### Qué hacer

1. `pnpm add -D @vitest/coverage-v8@4.1.12` (misma versión que `vitest`; si no
   coinciden, falla).
2. En `vitest.config.mts`, agregar dentro de `test`:
   ```ts
   coverage: {
     provider: 'v8',
     include: ['src/**/*.{ts,tsx}'],
     exclude: ['src/**/*.test.ts', 'src/app/demo/**', 'src/lib/supabase/types.ts'],
     reporter: ['text-summary', 'json-summary', 'html'],
   },
   ```
3. En `package.json`: `"test:cov": "vitest run --coverage"`.
4. Correrlo y **anotar el número** (líneas / ramas / funciones). Ojo: fijate
   cuántos archivos `.tsx` aparecen en el reporte. Si casi no aparecen, el
   número sale inflado; `REPORTE_COBERTURA.md` explica en "Cómo reproducirlo"
   por qué pasa y cómo se resolvió esa vez.
5. En `ci.yml`, job `verificar`: cambiar el paso `Tests` para que corra
   `pnpm test:cov` y agregar un `actions/upload-artifact@v4` con `coverage/`.
6. La rama `origin/chore/ci-cobertura-y-e2e` quedó sin mergear: mirá qué tiene
   (`git log main..origin/chore/ci-cobertura-y-e2e`) y decidí si se rescata
   algo o se borra. Escribilo en la descripción del PR.
7. De paso: `pnpm lint` tira un warning de `_titulo` sin usar en
   `src/app/api/notas/route.test.ts:191`. Arreglalo y corregí la nota de
   `CLAUDE.md` que dice "Quedan 5 warnings de `<img>`" (son 4).

### Hecho cuando

`pnpm lint` (0 warnings salvo los 4 `<img>`), `pnpm test:cov` y `pnpm build`
pasan, y el CI del PR sale verde con el artifact de cobertura adjunto.

### Lo que tenés que poder contestar

- ¿Qué diferencia hay entre cobertura de líneas y de ramas?
- ¿Por qué la cobertura total es baja si hay 889 tests? (Pista: dónde están
  los tests y dónde no.)
- ¿Qué hace cada job de `ci.yml` y por qué `verificar` no necesita secrets?

---

## PR 2 — `test/back-postear-nota`

### Por qué

`src/lib/inngest/funciones/nota-publicada.ts` es lo que postea a Facebook,
Instagram y X. Un bug ahí **publica dos veces en redes, y eso no se
deshace**. Hoy tiene 0 % de cobertura. Es la primera pregunta que hace un
evaluador que lee el código.

### Qué hacer

1. **Separar el handler para poder testearlo.** Hoy la función de Inngest es
   una arrow adentro de `inngest.createFunction(...)` y no se puede llamar sola.
   Sacala a una función exportada:
   ```ts
   export async function postearNotaHandler({ event, step, logger }: ...) { ...lo de hoy... }
   export const postearNota = inngest.createFunction({ ... }, postearNotaHandler)
   ```
   Es un refactor sin cambio de comportamiento: tiene que quedar igual.
2. Crear `src/lib/inngest/funciones/nota-publicada.test.ts`. Mockeá con
   `vi.mock` los módulos que hacen I/O, como hace
   `src/app/api/notas/route.test.ts`:
   `@/lib/supabase/queries/notas` (`getNotaParaPostear`),
   `@/lib/social/registro` (`registrosDeNota`, `marcarEnCurso`, `marcarExito`,
   `marcarFallo`, `registrarSalteo`) y `@/lib/social/redes` (`publicadorDe`,
   `tieneCredenciales`). Un `step` falso alcanza:
   `{ run: (_id, fn) => fn() }`, y un `logger` con `info`/`warn` en `vi.fn()`.
3. Casos mínimos:
   - Nota que ya no existe → no postea nada.
   - Nota en `borrador` → no postea nada.
   - Red que ya tiene registro `success` en `social_posts` → **no se postea
     de nuevo** (éste es el test que importa).
   - `marcarEnCurso` devuelve `false` → no se llama al publicador.
   - El publicador devuelve error → se llama `marcarFallo` con el motivo.
4. Borrar `partidoDeLaNota()` del final del mismo archivo: no la usa nadie
   (`grep -rn "partidoDeLaNota(" src` lo confirma) y el propio comentario lo
   dice. Código muerto en el archivo más crítico es justo lo que un tribunal
   marca.

### Hecho cuando

Los tests nuevos pasan, `pnpm test:cov` muestra `lib/inngest` por encima de
0 %, y `tsc`, lint y build siguen verdes.

### Lo que tenés que poder contestar

- ¿Por qué cada red es un `step.run` aparte y no un `Promise.all`?
- ¿Quién garantiza que no se postee dos veces: Inngest o la base? (Leé
  `supabase/migrations/0007_social_posts.sql`, el `unique`.)
- ¿Por qué se marca "en curso" **antes** de llamar a la API y no después?
- Hoy, ¿postea de verdad? (`src/lib/social/redes.ts`, `publicadorDe`.)
