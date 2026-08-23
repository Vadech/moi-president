'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import type { Indexed, Outcome } from '../../lib/engine/index.ts'
import type { Analysis } from '../lib/analysis'
import type { Board } from '../lib/board'
import { buildBriefing, needsOwnKey, runCritique, type Critique as CritiqueResult } from '../lib/critic'

/** Emplacement de la clé du joueur dans le stockage local du navigateur. */
const KEY_STORE = 'moi-president.cle-api'

type State =
  | { step: 'repos' }
  | { step: 'analyse'; raisonnement: string }
  | { step: 'rendu'; critique: CritiqueResult }
  | { step: 'echec'; message: string }

/**
 * Contradiction du budget soumis.
 *
 * C'est la seule partie du jeu qui sorte de l'arithmétique, et elle est
 * présentée comme telle : le reste de l'analyse se déduit de montants publiés,
 * ceci est un avis. La distinction est portée à l'écran, pas seulement dans le
 * code — un joueur doit savoir ce qu'il lit.
 */
export default function Critique({
  board,
  outcome,
  analysis,
  index,
}: {
  board: Board
  outcome: Outcome
  analysis: Analysis
  index: Map<string, Indexed>
}) {
  const [state, setState] = useState<State>({ step: 'repos' })
  const [apiKey, setApiKey] = useState('')
  const [keyLoaded, setKeyLoaded] = useState(false)
  const abort = useRef<AbortController | null>(null)

  // La clé est relue au montage. L'accès au stockage local échoue dans certains
  // contextes (navigation privée verrouillée, site data bloqué) : l'absence de
  // clé n'est pas une erreur, seulement un état de départ.
  useEffect(() => {
    try {
      setApiKey(window.localStorage.getItem(KEY_STORE) ?? '')
    } catch {
      // Stockage indisponible : le joueur saisira sa clé à chaque partie.
    }
    setKeyLoaded(true)
  }, [])

  useEffect(() => () => abort.current?.abort(), [])

  const lancer = useCallback(async () => {
    const controller = new AbortController()
    abort.current = controller
    setState({ step: 'analyse', raisonnement: '' })

    try {
      if (needsOwnKey() && apiKey) {
        try {
          window.localStorage.setItem(KEY_STORE, apiKey)
        } catch {
          // Sans stockage, la clé vit le temps de la session : ce n'est pas bloquant.
        }
      }

      const briefing = buildBriefing(board, outcome, analysis, index)
      const critique = await runCritique(briefing, apiKey || null, {
        signal: controller.signal,
        onThinking: (delta) =>
          setState((prev) => (prev.step === 'analyse' ? { ...prev, raisonnement: prev.raisonnement + delta } : prev)),
      })
      setState({ step: 'rendu', critique })
    } catch (error) {
      if (controller.signal.aborted) return
      setState({ step: 'echec', message: error instanceof Error ? error.message : 'Échec inattendu.' })
    }
  }, [analysis, apiKey, board, index, outcome])

  if (!keyLoaded) return null

  return (
    <section className="verdict-section">
      <h3 className="display verdict-section-title">La contradiction</h3>
      <p className="lede">
        Tout ce qui précède se déduit de montants publiés. Ce qui suit est un avis : un modèle de langage
        (DeepSeek) examine votre budget et oppose à chaque arbitrage l’objection la plus solide qu’il trouve. Il
        ne dispose d’aucune source en dehors de vos chiffres.
      </p>

      {state.step === 'repos' && (
        <Lancement
          apiKey={apiKey}
          onKeyChange={setApiKey}
          onStart={lancer}
          decisions={outcome.decisions.length}
        />
      )}

      {state.step === 'analyse' && <EnCours raisonnement={state.raisonnement} onCancel={() => abort.current?.abort()} />}

      {state.step === 'echec' && (
        <div className="flag" data-tone="alerte" style={{ marginTop: '1.1rem' }}>
          <strong>L’analyse n’a pas abouti</strong>
          <p>{state.message}</p>
          <button type="button" className="btn btn-tight" style={{ marginTop: '0.7rem' }} onClick={lancer}>
            réessayer
          </button>
        </div>
      )}

      {state.step === 'rendu' && <Rendu critique={state.critique} />}
    </section>
  )
}

function Lancement({
  apiKey,
  onKeyChange,
  onStart,
  decisions,
}: {
  apiKey: string
  onKeyChange: (v: string) => void
  onStart: () => void
  decisions: number
}) {
  const besoinDeCle = needsOwnKey()
  return (
    <div className="panel" style={{ marginTop: '1.1rem' }}>
      {besoinDeCle && (
        <>
          <div className="eyebrow">Clé d’API DeepSeek</div>
          <p className="tile-sub" style={{ margin: '0.4rem 0 0.7rem' }}>
            Le jeu est un site statique : il n’a pas de serveur où garder une clé. La vôtre reste dans votre
            navigateur, n’est envoyée qu’à l’API de DeepSeek, et l’analyse vous est facturée à vous.
          </p>
          <input
            type="password"
            className="field"
            value={apiKey}
            placeholder="sk-…"
            autoComplete="off"
            spellCheck={false}
            aria-label="Clé d’API DeepSeek"
            onChange={(e) => onKeyChange(e.target.value)}
          />
        </>
      )}

      <button
        type="button"
        className="btn btn-primary"
        style={{ marginTop: besoinDeCle ? '0.9rem' : 0 }}
        disabled={(besoinDeCle && apiKey.trim().length === 0) || decisions === 0}
        onClick={onStart}
      >
        soumettre à la contradiction
      </button>
    </div>
  )
}

function EnCours({ raisonnement, onCancel }: { raisonnement: string; onCancel: () => void }) {
  const box = useRef<HTMLDivElement>(null)

  // Le résumé du raisonnement défile : sans cela l'attente serait muette et le
  // joueur ne saurait pas si quelque chose se passe.
  useEffect(() => {
    if (box.current) box.current.scrollTop = box.current.scrollHeight
  }, [raisonnement])

  return (
    <div className="panel" style={{ marginTop: '1.1rem' }}>
      <div className="eyebrow">Examen en cours</div>
      <div className="thinking" ref={box}>
        {raisonnement || 'Lecture du dossier…'}
      </div>
      <button type="button" className="btn btn-tight" style={{ marginTop: '0.8rem' }} onClick={onCancel}>
        interrompre
      </button>
    </div>
  )
}

function Rendu({ critique }: { critique: CritiqueResult }) {
  return (
    <div style={{ marginTop: '1.2rem' }}>
      <blockquote className="critique-verdict">{critique.verdict}</blockquote>

      <ol className="critique-list">
        {critique.challenges.map((c, i) => (
          <li key={c.targetId + i} className="critique-item" data-severite={c.severite}>
            <div className="critique-head">
              <span className="critique-rank num">{String(i + 1).padStart(2, '0')}</span>
              <strong>{c.titre}</strong>
              <span className="tag" data-severite={c.severite}>
                {c.severite}
              </span>
            </div>
            <p className="critique-body">{c.critique}</p>
            <p className="critique-counter">
              <span className="eyebrow">Ce qu’on peut vous répondre</span>
              {c.contreArgument}
            </p>
          </li>
        ))}
      </ol>

      {critique.anglesMorts.length > 0 && (
        <>
          <div className="eyebrow" style={{ marginTop: '1.6rem' }}>
            Angles morts
          </div>
          <ul className="verdict-list">
            {critique.anglesMorts.map((a) => (
              <li key={a} style={{ gridTemplateColumns: '1fr' }}>
                {a}
              </li>
            ))}
          </ul>
        </>
      )}

      <p className="critique-question">{critique.questionFinale}</p>
    </div>
  )
}
