#!/usr/bin/env node
/**
 * Arma defensa/bitacora/BITACORA.md desde git y GitHub. Nada se escribe a mano.
 *
 *     node defensa/bitacora/generar-bitacora.mjs
 *
 * - Commits: `git log origin/main` (hacer `git fetch` antes).
 * - Pull requests e issues: API REST pública de GitHub. Es lo mismo que
 *   devuelven `gh pr list` / `gh issue list`; se usa la API porque `gh` no está
 *   instalado en la máquina de desarrollo. Si hay `GITHUB_TOKEN` en el entorno
 *   se manda, para no chocar con el límite de 60 pedidos por hora.
 *
 * Fechas en hora argentina (UTC−3, sin horario de verano desde 2009).
 * No se publican emails: de cada commit sale sólo el nombre del autor.
 */

import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO = 'TomasLlera/periodico-delfos'
const RAMA = 'origin/main'
const SALIDA = join(dirname(fileURLToPath(import.meta.url)), 'BITACORA.md')
const TRES_HORAS = 3 * 60 * 60 * 1000

/** Instante ISO → "2026-09-24 18:58" en hora argentina. */
function ar(iso) {
  if (!iso) return '—'
  return new Date(new Date(iso).getTime() - TRES_HORAS).toISOString().slice(0, 16).replace('T', ' ')
}

/** Lunes (hora argentina) de la semana del instante, como "2026-09-21". */
function lunes(iso) {
  const d = new Date(new Date(iso).getTime() - TRES_HORAS)
  const dia = (d.getUTCDay() + 6) % 7
  d.setUTCDate(d.getUTCDate() - dia)
  return d.toISOString().slice(0, 10)
}

const celda = (texto) => String(texto ?? '').replace(/\|/g, '\\|')

async function api(ruta) {
  const cabeceras = { Accept: 'application/vnd.github+json', 'User-Agent': 'bitacora-delfos' }
  if (process.env.GITHUB_TOKEN) cabeceras.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`
  const r = await fetch(`https://api.github.com/repos/${REPO}${ruta}`, { headers: cabeceras })
  if (!r.ok) throw new Error(`GitHub respondió ${r.status} en ${ruta}`)
  return r.json()
}

// ---------- git ----------
const SEP = '\u001f'
const crudo = execFileSync(
  'git',
  ['log', RAMA, `--format=%h${SEP}%an${SEP}%aI${SEP}%P${SEP}%s`],
  { encoding: 'utf8' },
)
const commits = crudo
  .trim()
  .split('\n')
  .map((l) => {
    const [hash, autor, fecha, padres, asunto] = l.split(SEP)
    return { hash, autor, fecha, merge: padres.split(' ').length > 1, asunto }
  })

const cabeza = execFileSync('git', ['rev-parse', '--short', RAMA], { encoding: 'utf8' }).trim()

const porSemana = new Map()
for (const c of commits) {
  const s = lunes(c.fecha)
  const fila = porSemana.get(s) ?? { total: 0, merges: 0, autores: new Map() }
  fila.total++
  if (c.merge) fila.merges++
  fila.autores.set(c.autor, (fila.autores.get(c.autor) ?? 0) + 1)
  porSemana.set(s, fila)
}

const porAutor = new Map()
for (const c of commits) porAutor.set(c.autor, (porAutor.get(c.autor) ?? 0) + 1)

// ---------- GitHub ----------
const resumen = await api('/pulls?state=all&per_page=100')
const pulls = []
for (const p of resumen.sort((a, b) => a.number - b.number)) {
  pulls.push(await api(`/pulls/${p.number}`)) // merged_by sólo viene en el detalle
}
const issues = (await api('/issues?state=all&per_page=100'))
  .filter((i) => !i.pull_request)
  .sort((a, b) => a.number - b.number)

// ---------- Markdown ----------
const l = []
l.push('# Bitácora del proyecto — Periódico Delfos', '')
l.push(
  `> Generada el ${ar(new Date().toISOString())} (hora argentina) con ` +
    '`node defensa/bitacora/generar-bitacora.mjs`. ' +
    `Commits de \`${RAMA}\` @ \`${cabeza}\`; pull requests e issues de la API de GitHub de \`${REPO}\`. ` +
    'No editar a mano: se vuelve a generar.',
  '',
)

l.push('## Resumen', '')
l.push(`- **${commits.length} commits** en \`main\`, ${commits.filter((c) => c.merge).length} de ellos merges.`)
l.push(`- Primer commit: ${ar(commits.at(-1).fecha)}. Último: ${ar(commits[0].fecha)}.`)
l.push(
  `- **${pulls.length} pull requests**: ${pulls.filter((p) => p.merged_at).length} mergeados, ` +
    `${pulls.filter((p) => p.state === 'open').length} abiertos, ` +
    `${pulls.filter((p) => p.state === 'closed' && !p.merged_at).length} cerrados sin mergear.`,
)
l.push(
  `- **${issues.length} issues**: ${issues.filter((i) => i.state === 'open').length} abiertos, ` +
    `${issues.filter((i) => i.state === 'closed').length} cerrados.`,
  '',
)
l.push(
  'Los nombres de autor son los de la configuración de git de cada máquina: ' +
    '"Tomas" y "Tomas Llera" son la misma persona con dos configuraciones.',
  '',
)
l.push('| Autor (git) | Commits en main |', '|---|---|')
for (const [autor, n] of [...porAutor].sort((a, b) => b[1] - a[1])) l.push(`| ${celda(autor)} | ${n} |`)
l.push('')

l.push('## Commits por semana', '')
l.push('Semana que empieza el lunes indicado, hora argentina.', '')
l.push('| Semana | Commits | Merges | Por autor |', '|---|---|---|---|')
for (const [s, f] of [...porSemana].sort((a, b) => a[0].localeCompare(b[0]))) {
  const autores = [...f.autores].map(([a, n]) => `${a} ${n}`).join(', ')
  l.push(`| ${s} | ${f.total} | ${f.merges} | ${celda(autores)} |`)
}
l.push('')

l.push('## Pull requests', '')
l.push('| # | Título | Autor | Abierto | Estado | Mergeado | Mergeó | Rama |', '|---|---|---|---|---|---|---|---|')
for (const p of pulls) {
  const estado = p.merged_at ? 'mergeado' : p.state === 'open' ? 'abierto' : 'cerrado sin mergear'
  l.push(
    `| #${p.number} | ${celda(p.title)} | ${p.user?.login ?? '—'} | ${ar(p.created_at)} | ${estado} | ` +
      `${ar(p.merged_at)} | ${p.merged_by?.login ?? '—'} | \`${celda(p.head.ref)}\` |`,
  )
}
l.push('')
l.push(
  'Buena parte del trabajo entró a `main` por merges locales (`git merge` + `push`) y no por pull request: ' +
    'por eso hay muchos más merges en la tabla de commits que pull requests mergeados.',
  '',
)

l.push('## Issues', '')
l.push('| # | Título | Estado | Etiquetas | Abierto | Cerrado |', '|---|---|---|---|---|---|')
for (const i of issues) {
  l.push(
    `| #${i.number} | ${celda(i.title)} | ${i.state === 'open' ? 'abierto' : 'cerrado'} | ` +
      `${celda(i.labels.map((e) => e.name).join(', '))} | ${ar(i.created_at)} | ${ar(i.closed_at)} |`,
  )
}
l.push('')

writeFileSync(SALIDA, l.join('\n'))
console.log(`Escrito ${SALIDA}: ${commits.length} commits, ${pulls.length} PRs, ${issues.length} issues.`)
