import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { ROOT } from './lib/http.ts'

/**
 * Refuse un export qui contient un secret.
 *
 * Le jeu est un export statique : tout ce que le build y inscrit est servi en
 * clair au navigateur. Une clé posée dans `.env.local` pour jouer en local s'y
 * retrouve, et rien ne le signale — jusqu'à ce qu'elle soit mise en ligne.
 * Cette vérification transforme une fuite silencieuse en échec de construction.
 */

/** Motifs de clés d'API des fournisseurs susceptibles d'être appelés d'ici. */
const SECRETS: Array<{ label: string; pattern: RegExp }> = [
  { label: 'clé DeepSeek ou OpenAI', pattern: /\bsk-[A-Za-z0-9_-]{16,}/ },
  { label: 'clé Anthropic', pattern: /\bsk-ant-[A-Za-z0-9_-]{16,}/ },
]

const OUT = join(ROOT, 'out')

async function* walk(dir: string): AsyncGenerator<string> {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) yield* walk(path)
    else yield path
  }
}

const findings: string[] = []

for await (const path of walk(OUT)) {
  const content = await readFile(path, 'utf8').catch(() => null)
  if (content === null) continue
  for (const { label, pattern } of SECRETS) {
    const hit = content.match(pattern)
    if (hit) findings.push(`  ${path.slice(ROOT.length + 1)} — ${label} (${hit[0].slice(0, 10)}…)`)
  }
}

if (findings.length > 0) {
  process.stderr.write(
    `\nL’export contient un secret et ne doit pas être mis en ligne :\n\n${findings.join('\n')}\n\n` +
      `Une clé n’a pas sa place dans un site statique. Retirez NEXT_PUBLIC_DEEPSEEK_KEY\n` +
      `de .env.local et laissez la fonction Netlify la détenir — voir netlify/functions/README.md.\n\n`,
  )
  process.exit(1)
}

process.stdout.write('Export vérifié : aucun secret.\n')
