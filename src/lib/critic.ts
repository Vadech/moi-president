import type { Indexed, Outcome } from '../../lib/engine/index.ts'
import type { Analysis } from './analysis'
import type { Board } from './board'
import { pathLabels } from './changes'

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

const API = 'https://api.deepseek.com/chat/completions'
const MODEL = 'deepseek-v4-pro'

/**
 * `deepseek-v4-pro` est un modèle à raisonnement : il dépense l'essentiel de son
 * enveloppe en réflexion avant d'écrire quoi que ce soit. Une enveloppe trop
 * courte renvoie une réponse vide avec `finish_reason: length`, sans erreur.
 */
const MAX_TOKENS = 16000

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

const SYSTEM = `Tu es un rapporteur de la commission des finances chargé d'examiner un projet de budget.

Ton rôle est de CONTESTER. Le joueur a arbitré ; tu opposes à chaque arbitrage l'objection
la plus solide qu'un contradicteur compétent formulerait, puis tu mets en cause le résultat
d'ensemble. Tu n'es ni complaisant ni gratuitement hostile : une critique qui ne tient pas
debout ne sert à rien.

Règles impératives :

1. Tu ne disposes d'AUCUNE source en dehors du dossier chiffré qui t'est transmis. N'avance
   jamais un montant, un pourcentage, un effectif ou une date qui n'y figure pas. Si un
   argument exigeait un chiffre dont tu ne disposes pas, formule-le sans le chiffre, ou dis
   que la donnée manque.
2. Les montants du dossier sont en euros. Exprime-les en milliards avec une décimale.
3. Tu ne prescris pas de politique. Tu ne dis pas au joueur ce qu'il aurait fallu faire ni
   quel camp a raison. Tu exposes les conséquences, les contradictions et les impasses de ce
   qu'il a décidé.
4. Le calcul du jeu est purement comptable : aucun effet sur la croissance, l'emploi ou
   l'assiette fiscale n'est simulé, et l'exercice est unique. Si un arbitrage repose
   implicitement sur un rendement pluriannuel ou sur un effet de retour, c'est précisément
   une faiblesse à relever.
5. Écris en français, dans une langue nette et concrète. Pas de jargon décoratif, pas de
   formule d'introduction, pas de flatterie.

Tu réponds par un objet json valide, et rien d'autre — ni texte avant, ni balise de code.
Sa forme est exactement :

{
  "verdict": "deux à quatre phrases mettant en cause le résultat d'ensemble : ce que ce budget accomplit réellement, ce qu'il esquive, et si l'équilibre trouvé tient",
  "challenges": [
    {
      "targetId": "identifiant exact du poste, repris du dossier",
      "titre": "formulation courte et incisive de l'objection",
      "critique": "deux à quatre phrases opposant l'objection la plus solide à ce choix précis",
      "contreArgument": "une à deux phrases donnant la meilleure défense possible du choix",
      "severite": "faible | moyenne | forte"
    }
  ],
  "anglesMorts": ["deux à quatre points que ce budget laisse entièrement de côté"],
  "questionFinale": "une question que le joueur devrait savoir trancher avant de défendre ce budget"
}

"challenges" comporte une entrée par décision du joueur, classées par enjeu décroissant.`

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
 * Clé inscrite au moment de la construction.
 *
 * ATTENTION : le jeu est un export statique. Toute valeur `NEXT_PUBLIC_` est
 * inscrite en clair dans le bundle JavaScript servi au navigateur — une clé
 * renseignée ici est donc lisible par quiconque ouvre l'inspecteur. C'est
 * acceptable pour un usage local ; ça ne l'est pas pour une mise en ligne, où
 * il faut passer par un service intermédiaire qui porte la clé.
 */
const BUILD_KEY = process.env.NEXT_PUBLIC_DEEPSEEK_KEY ?? ''

/** Vrai si aucune clé n'a été inscrite au build : le joueur doit fournir la sienne. */
export function needsOwnKey(): boolean {
  return BUILD_KEY.length === 0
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
  const key = BUILD_KEY || playerKey
  if (!key) throw new Error('Aucune clé d’API renseignée.')

  const response = await fetch(API, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    signal,
    body: JSON.stringify({
      model: MODEL,
      max_tokens: MAX_TOKENS,
      stream: true,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: SYSTEM },
        {
          role: 'user',
          content: `Voici le dossier chiffré du budget soumis. Examine-le et rends ta critique.\n\n${briefing}`,
        },
      ],
    }),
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
