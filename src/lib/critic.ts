import type { Indexed, Outcome } from '../../lib/engine/index.ts'
import type { Analysis } from './analysis'
import type { Board } from './board'
import { pathLabels } from './changes'
import { buildRequestBody, DEEPSEEK_API } from './critique-request'

/**
 * Critique du budget soumis, produite par un modèle de langage.
 *
 * C'est la seule partie du jeu qui ne soit pas de l'arithmétique. Elle est donc
 * tenue à une contrainte stricte : le modèle ne reçoit que le dossier chiffré
 * construit ci-dessous et n'a pas le droit d'avancer un chiffre qui n'y figure
 * pas. Il argumente sur des faits fournis, il n'en invente aucun.
 *
 * Fournisseur : DeepSeek. Il n'existe pas de SDK officiel pour ce service, dont
 * l'API suit la convention OpenAI ; l'appel se fait donc en HTTP direct.
 */


export type Challenge = {
  /** Identifiant du poste visé, pour relier la critique à la décision. */
  targetId: string
  titre: string
  /** L'objection la plus solide qu'on puisse opposer à ce choix. */
  critique: string
  /** La meilleure défense du choix, pour que la critique reste honnête. */
  contreArgument: string
  severite: 'faible' | 'moyenne' | 'forte'
}

export type Critique = {
  /** Mise en cause du résultat d'ensemble. */
  verdict: string
  challenges: Challenge[]
  /** Ce que le budget ne traite pas et qu'il aurait fallu regarder. */
  anglesMorts: string[]
  /** La question que le joueur devrait pouvoir trancher avant de gouverner. */
  questionFinale: string
}

const SEVERITES = new Set(['faible', 'moyenne', 'forte'])


/**
 * Dossier chiffré transmis au modèle.
 *
 * Volontairement plat et exhaustif sur ce qui compte : le modèle doit pouvoir
 * argumenter sans jamais avoir à supposer un chiffre. Les montants restent en
 * euros bruts, le système lui indiquant comment les présenter.
 */
export function buildBriefing(
  board: Board,
  outcome: Outcome,
  analysis: Analysis,
  index: Map<string, Indexed>,
): string {
  const briefing = {
    exercice: board.aggregates.year,
    perimetre: 'Ensemble des administrations publiques françaises (État, sécurité sociale, collectivités).',
    situationHeritee: {
      pib: board.aggregates.gdp,
      depenses: outcome.before.expenditure,
      recettes: outcome.before.revenue,
      solde: outcome.before.balance,
      soldeEnPointsDePib: outcome.before.balanceRatio,
      detteEnPointsDePib: outcome.before.openingDebtRatio,
      population: board.context.population,
    },
    budgetSoumis: {
      depenses: outcome.after.expenditure,
      recettes: outcome.after.revenue,
      solde: outcome.after.balance,
      soldeEnPointsDePib: outcome.after.balanceRatio,
      detteDeClotureEnPointsDePib: outcome.after.debtRatio,
      effetNetSurLeSolde: outcome.netEffect,
      objectifTroisPourCentAtteint: analysis.reached,
      resteATrouver: analysis.remaining,
      effortParHabitant: analysis.effortPerCapita,
    },
    decisions: outcome.decisions.map((d) => ({
      targetId: d.targetId,
      poste: d.label,
      lignee: pathLabels(index, d.targetId).join(' > '),
      nature: d.kind,
      montantInitial: d.baseline,
      montantApres: d.baseline + d.delta,
      variationEnPourcent: d.percent ?? null,
      effetSurLeSolde: d.balanceEffect,
      equivalence: analysis.equivalences.find((e) => e.decision.targetId === d.targetId)?.yardstick ?? null,
    })),
    repartitionDeLEffort: {
      surLaDepense: analysis.fromSpending,
      surLaRecette: analysis.fromRevenue,
      parOrigine: analysis.byOrigin,
    },
    comparaisonEuropeenne: board.context.peers.map((p) => ({
      pays: p.label,
      depenseEnPointsDePib: p.code === 'FR' ? outcome.after.expenditureRatio : p.expenditureRatio,
      recettesEnPointsDePib: p.code === 'FR' ? outcome.after.revenueRatio : p.revenueRatio,
      detteEnPointsDePib: p.debtRatio,
    })),
    pointsDeVigilanceDejaCalcules: analysis.flags.map((f) => `${f.title} — ${f.body}`),
    postesNonModifiables: [
      'Remboursements et dégrèvements : restitution d’un impôt trop perçu, sans effet sur le solde.',
      'Avances aux collectivités : reversement d’impôts locaux recouvrés pour leur compte, équilibré par construction.',
    ],
  }

  return JSON.stringify(briefing, null, 2)
}

/**
 * Proxy détenant la clé.
 *
 * C'est le seul mode acceptable en ligne : la page n'embarque aucune clé et
 * appelle un service qui l'ajoute au passage. Voir `deploy/` pour le proxy et
 * le README pour la mise en place.
 */
const ENDPOINT = process.env.NEXT_PUBLIC_CRITIC_ENDPOINT ?? ''

/**
 * Clé inscrite au moment de la construction.
 *
 * ATTENTION : le jeu est un export statique. Toute valeur `NEXT_PUBLIC_` est
 * inscrite en clair dans le bundle JavaScript servi au navigateur — une clé
 * renseignée ici est donc lisible par quiconque ouvre l'inspecteur. À réserver
 * strictement à un usage local ; en ligne, utiliser le proxy.
 */
const BUILD_KEY = process.env.NEXT_PUBLIC_DEEPSEEK_KEY ?? ''

/**
 * Vrai si le joueur doit fournir sa propre clé : ni proxy configuré, ni clé
 * inscrite au build.
 */
export function needsOwnKey(): boolean {
  return ENDPOINT.length === 0 && BUILD_KEY.length === 0
}

export type CritiqueProgress = {
  /** Raisonnement en cours, affiché pendant l'attente. */
  onThinking?: (text: string) => void
  signal?: AbortSignal
}

export async function runCritique(
  briefing: string,
  playerKey: string | null,
  { onThinking, signal }: CritiqueProgress = {},
): Promise<Critique> {
  /*
   * Deux chemins, une seule lecture de flux. Le proxy renvoie le flux de
   * DeepSeek tel quel : la suite du code ne fait donc aucune différence entre
   * les deux modes, et l'affichage du raisonnement fonctionne dans les deux.
   */
  const viaProxy = ENDPOINT.length > 0
  const key = BUILD_KEY || playerKey
  if (!viaProxy && !key) throw new Error('Aucune clé d’API renseignée.')

  const response = await fetch(viaProxy ? ENDPOINT : DEEPSEEK_API, {
    method: 'POST',
    headers: viaProxy
      ? { 'Content-Type': 'application/json' }
      : { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    signal,
    // Le proxy reconstruit la requête à partir du seul dossier : il ne relaie
    // pas ce qu'on lui envoie, faute de quoi il serait un relais généraliste.
    body: viaProxy ? JSON.stringify({ briefing }) : buildRequestBody(briefing),
  })

  if (!response.ok || !response.body) {
    const detail = await response.text().catch(() => '')
    throw new Error(describeFailure(response.status, detail))
  }

  const { content, finishReason } = await readStream(response.body, onThinking, signal)

  // Le modèle raisonne avant d'écrire : une enveloppe épuisée en cours de
  // réflexion renvoie un contenu vide sans lever d'erreur HTTP.
  if (!content.trim()) {
    throw new Error(
      finishReason === 'length'
        ? 'Le modèle a épuisé son enveloppe avant de rendre sa critique.'
        : 'Le modèle n’a rien renvoyé.',
    )
  }

  return validate(content)
}

/** Lit le flux d'événements et sépare le raisonnement de la réponse. */
async function readStream(
  body: ReadableStream<Uint8Array>,
  onThinking: ((text: string) => void) | undefined,
  signal: AbortSignal | undefined,
): Promise<{ content: string; finishReason: string | null }> {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let content = ''
  let finishReason: string | null = null

  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      if (signal?.aborted) break

      buffer += decoder.decode(value, { stream: true })
      // Un paquet réseau peut couper un événement en deux : on ne traite que
      // les lignes complètes et on garde le reste pour le tour suivant.
      const lines = buffer.split('\n')
      buffer = lines.pop() ?? ''

      for (const line of lines) {
        if (!line.startsWith('data:')) continue
        const payload = line.slice(5).trim()
        if (payload === '[DONE]') continue

        let event: StreamEvent
        try {
          event = JSON.parse(payload) as StreamEvent
        } catch {
          continue
        }

        const choice = event.choices?.[0]
        if (!choice) continue
        if (choice.finish_reason) finishReason = choice.finish_reason
        if (choice.delta?.reasoning_content) onThinking?.(choice.delta.reasoning_content)
        if (choice.delta?.content) content += choice.delta.content
      }
    }
  } finally {
    reader.releaseLock()
  }

  return { content, finishReason }
}

type StreamEvent = {
  choices?: Array<{
    delta?: { content?: string; reasoning_content?: string }
    finish_reason?: string | null
  }>
}

/**
 * Vérifie la forme de la réponse.
 *
 * DeepSeek n'accepte pas de schéma imposé : `response_format` garantit un JSON
 * valide, jamais la structure attendue. La validation est donc à notre charge,
 * faute de quoi une réponse mal formée casserait l'affichage bien plus loin,
 * là où la cause serait introuvable.
 */
function validate(raw: string): Critique {
  let parsed: unknown
  try {
    parsed = JSON.parse(stripFence(raw))
  } catch {
    throw new Error('La réponse du modèle n’est pas un json valide.')
  }

  const obj = parsed as Partial<Critique>
  if (typeof obj.verdict !== 'string' || !obj.verdict.trim()) {
    throw new Error('La critique est arrivée sans verdict.')
  }

  const challenges = Array.isArray(obj.challenges) ? obj.challenges : []
  return {
    verdict: obj.verdict,
    challenges: challenges
      .filter((c): c is Challenge => Boolean(c) && typeof c.titre === 'string' && typeof c.critique === 'string')
      .map((c) => ({
        targetId: typeof c.targetId === 'string' ? c.targetId : '',
        titre: c.titre,
        critique: c.critique,
        contreArgument: typeof c.contreArgument === 'string' ? c.contreArgument : '',
        severite: SEVERITES.has(c.severite) ? c.severite : 'moyenne',
      })),
    anglesMorts: Array.isArray(obj.anglesMorts) ? obj.anglesMorts.filter((a) => typeof a === 'string') : [],
    questionFinale: typeof obj.questionFinale === 'string' ? obj.questionFinale : '',
  }
}

/** Certains modèles enrobent leur json dans une balise de code malgré la consigne. */
function stripFence(raw: string): string {
  const fenced = raw.trim().match(/^```(?:json)?\s*([\s\S]*?)\s*```$/)
  return fenced?.[1] ?? raw
}

function describeFailure(status: number, detail: string): string {
  if (status === 401) return 'Clé d’API refusée.'
  if (status === 402) return 'Le solde du compte DeepSeek est épuisé.'
  if (status === 429) return 'Trop de requêtes : réessayez dans un instant.'
  if (status >= 500) return 'Le service DeepSeek est momentanément indisponible.'
  return `Le service d’analyse a répondu ${status}.${detail ? ` ${detail.slice(0, 160)}` : ''}`
}
