# Bitácora del proyecto — Periódico Delfos

> Generada el 2026-12-12 22:25 (hora argentina) con `node defensa/bitacora/generar-bitacora.mjs`. Commits de `origin/main` @ `bc0c582`; pull requests e issues de la API de GitHub de `TomasLlera/periodico-delfos`. No editar a mano: se vuelve a generar.

## Resumen

- **185 commits** en `main`, 38 de ellos merges.
- Primer commit: 2026-09-03 18:45. Último: 2026-11-18 20:47.
- **11 pull requests**: 8 mergeados, 3 abiertos, 0 cerrados sin mergear.
- **8 issues**: 8 abiertos, 0 cerrados.

Los nombres de autor son los de la configuración de git de cada máquina: "Tomas" y "Tomas Llera" son la misma persona con dos configuraciones.

| Autor (git) | Commits en main |
|---|---|
| Tomas | 169 |
| Tomas Llera | 10 |
| Marco | 5 |
| Brian Courel | 1 |

## Commits por semana

Semana que empieza el lunes indicado, hora argentina.

| Semana | Commits | Merges | Por autor |
|---|---|---|---|
| 2026-08-31 | 1 | 0 | Tomas 1 |
| 2026-09-14 | 73 | 13 | Tomas 68, Tomas Llera 5 |
| 2026-09-21 | 19 | 2 | Brian Courel 1, Tomas 18 |
| 2026-09-28 | 27 | 7 | Tomas 22, Tomas Llera 4, Marco 1 |
| 2026-10-05 | 30 | 8 | Tomas 30 |
| 2026-10-12 | 3 | 0 | Tomas 3 |
| 2026-10-19 | 3 | 0 | Tomas 3 |
| 2026-10-26 | 11 | 4 | Tomas Llera 1, Marco 4, Tomas 6 |
| 2026-11-02 | 5 | 1 | Tomas 5 |
| 2026-11-09 | 11 | 2 | Tomas 11 |
| 2026-11-16 | 2 | 1 | Tomas 2 |

## Pull requests

| # | Título | Autor | Abierto | Estado | Mergeado | Mergeó | Rama |
|---|---|---|---|---|---|---|---|
| #1 | fix: editar una nota ya no se la reasigna a quien la edito | TomasLlera | 2026-09-21 22:55 | mergeado | 2026-09-24 18:58 | Briancourel | `fix/firma-de-las-notas` |
| #2 | Feat/portada y responsive | TomasLlera | 2026-09-24 19:04 | mergeado | 2026-09-28 18:34 | TomasLlera | `feat/portada-y-responsive` |
| #3 | Correcion de colores y modo oscuro | TomasLlera | 2026-09-28 19:28 | mergeado | 2026-09-28 19:33 | mrcsz-22 | `Correccion-colores` |
| #4 | Portada: sin análisis, plantel y goleadoras no se corren a la izquierda | TomasLlera | 2026-09-28 19:42 | mergeado | 2026-09-28 19:42 | TomasLlera | `fix/portada-sin-analisis` |
| #5 | Install Vercel Web Analytics | vercel[bot] | 2026-10-06 18:35 | abierto | — | — | `vercel/install-vercel-web-analytics-qzggsb` |
| #6 | chore: CI basico con lint, tipos, tests y build | TomasLlera | 2026-10-26 19:01 | mergeado | 2026-10-26 19:02 | mrcsz-22 | `chore/ci-basico` |
| #7 | chore: el CI mide la complejidad y no deja que empeore | TomasLlera | 2026-10-26 20:16 | mergeado | 2026-10-26 20:17 | mrcsz-22 | `chore/ci-complejidad` |
| #8 | docs: reportes de calidad y de cobertura al 26/10 | TomasLlera | 2026-10-26 20:17 | mergeado | 2026-10-26 20:17 | mrcsz-22 | `docs/reportes-calidad` |
| #9 | Fix/back redirecciones y errores de base | TomasLlera | 2026-10-26 20:17 | mergeado | 2026-10-26 20:18 | mrcsz-22 | `fix/back-redirecciones-y-errores-de-base` |
| #10 | Chore/ci cobertura y e2e | TomasLlera | 2026-10-26 20:26 | abierto | — | — | `chore/ci-cobertura-y-e2e` |
| #19 | fix: la ficha de un partido con goles ya no dice "sin goles" (DEF-01) | TomasLlera | 2026-12-12 21:02 | abierto | — | — | `fix/front-ficha-sin-detalle` |

Buena parte del trabajo entró a `main` por merges locales (`git merge` + `push`) y no por pull request: por eso hay muchos más merges en la tabla de commits que pull requests mergeados.

## Issues

| # | Título | Estado | Etiquetas | Abierto | Cerrado |
|---|---|---|---|---|---|
| #11 | [DEF-01] La ficha del partido muestra un marcador sin goles cargados (fechas 4 y 6) | abierto | bug, prioridad: alta | 2026-10-29 20:01 | — |
| #12 | [DEF-02] Una nota que no existe responde 200 y muestra la pantalla de Next en inglés | abierto | bug, prioridad: media | 2026-10-29 20:01 | — |
| #13 | [DEF-03] Ficha de partido en celular: al girar salta al pie y la carga completa tarda ~10 s | abierto | bug, prioridad: media | 2026-10-29 20:01 | — |
| #14 | [DEF-04] El campo de búsqueda tiene letra de 13,6 px: Safari de iPhone agranda la página al tocarlo | abierto | bug, prioridad: media | 2026-10-29 20:01 | — |
| #15 | [DEF-05] En celular los botones de compartir miden 40 × 40 px (mínimo 44) | abierto | bug, prioridad: baja | 2026-10-29 20:01 | — |
| #16 | [DEF-06] El menú no marca la sección en una nota ni en la ficha de partido, que además no tiene h1 | abierto | bug, prioridad: baja | 2026-10-29 20:01 | — |
| #17 | [DEF-07] Un corte de red al publicar puede perder la nota o duplicarla con dos posteos a redes | abierto | bug, prioridad: alta | 2026-10-29 20:01 | — |
| #18 | [DEF-08] GET /api/inngest responde 500: no hay auto-posteo ni notas programadas | abierto | bug, prioridad: alta | 2026-10-29 20:01 | — |
