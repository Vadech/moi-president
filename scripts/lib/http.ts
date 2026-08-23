import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
export const RAW_DIR = join(ROOT, 'data', 'raw')
export const OUT_DIR = join(ROOT, 'data', 'generated')

/** Date de consultation partagée par tous les téléchargements d'une exécution. */
export const RETRIEVED = new Date().toISOString().slice(0, 10)

/**
 * Télécharge une URL en la mettant en cache sur disque.
 *
 * Le cache n'est pas une optimisation : il rend le jeu reproductible et
 * auditable. Une partie jouée aujourd'hui doit pouvoir être rejouée à
 * l'identique dans six mois, même si le producteur a republié ses données.
 * Le contenu brut est donc versionné, et `npm run fetch -- --refresh` est le
 * seul moyen de le renouveler.
 */
export async function fetchCached(url: string, label: string): Promise<string> {
  const key = createHash('sha1').update(url).digest('hex').slice(0, 12)
  const path = join(RAW_DIR, `${label}.${key}.json`)
  const refresh = process.argv.includes('--refresh')

  if (!refresh) {
    try {
      return await readFile(path, 'utf8')
    } catch {
      // Absent du cache : on télécharge.
    }
  }

  process.stdout.write(`  ↓ ${label}\n`)
  const res = await fetch(url, {
    headers: { 'User-Agent': 'moi-president/0.1 (simulateur budgétaire, données ouvertes)' },
  })
  if (!res.ok) throw new Error(`${label}: HTTP ${res.status} sur ${url}`)
  const body = await res.text()

  await mkdir(RAW_DIR, { recursive: true })
  await writeFile(path, body)
  return body
}

export async function fetchJson<T = unknown>(url: string, label: string): Promise<T> {
  return JSON.parse(await fetchCached(url, label)) as T
}

export async function writeGenerated(name: string, data: unknown): Promise<void> {
  await mkdir(OUT_DIR, { recursive: true })
  await writeFile(join(OUT_DIR, name), JSON.stringify(data, null, 2))
  process.stdout.write(`  → data/generated/${name}\n`)
}

/** Formate un montant en euros pour les journaux de construction. */
export function md(euros: number): string {
  return `${(euros / 1e9).toFixed(1)} Md€`
}
