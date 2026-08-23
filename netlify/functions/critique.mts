import type { Config, Context } from '@netlify/functions'
import { buildRequestBody, DEEPSEEK_API, MAX_BRIEFING_BYTES } from '../../src/lib/critique-request'

/**
 * Proxy détenant la clé DeepSeek.
 *
 * Le jeu est un export statique : toute clé qu'il embarquerait serait lisible
 * par n'importe quel visiteur. Cette fonction la détient à sa place, sur le
 * même domaine que le site — d'où l'absence de tout en-tête CORS.
 *
 * Elle ne relaie pas la requête du navigateur : elle la RECONSTRUIT à partir du
 * seul dossier chiffré. Sans cela, l'adresse serait un relais généraliste vers
 * DeepSeek, utilisable pour tout autre chose que ce jeu — et facturé au
 * propriétaire de la clé.
 */
export default async (request: Request, context: Context): Promise<Response> => {
  const key = Netlify.env.get('DEEPSEEK_KEY')
  if (!key) {
    console.error('DEEPSEEK_KEY absente de la configuration du site.')
    return refuse(503, 'L’analyse n’est pas configurée sur ce déploiement.')
  }

  let payload: { briefing?: unknown }
  try {
    payload = await request.json()
  } catch {
    return refuse(400, 'Corps de requête illisible.')
  }

  const briefing = payload.briefing
  if (typeof briefing !== 'string' || briefing.length === 0) {
    return refuse(400, 'Dossier manquant.')
  }
  // Le dossier produit par le jeu pèse quelques dizaines de kilo-octets ; au-delà,
  // la requête ne vient pas de lui.
  if (new TextEncoder().encode(briefing).length > MAX_BRIEFING_BYTES) {
    return refuse(413, 'Dossier trop volumineux.')
  }

  const upstream = await fetch(DEEPSEEK_API, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: buildRequestBody(briefing),
  })

  if (!upstream.ok || !upstream.body) {
    // Le détail de l'erreur amont reste dans les journaux : il peut nommer le
    // compte, la clé ou son solde.
    console.error('deepseek', upstream.status, await upstream.text().catch(() => ''), context.requestId)
    return refuse(502, 'Le service d’analyse est indisponible.')
  }

  // Le flux d'événements est renvoyé tel quel, ce qui préserve l'affichage du
  // raisonnement pendant l'attente — une minute environ.
  return new Response(upstream.body, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  })
}

function refuse(status: number, message: string): Response {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  })
}

export const config: Config = {
  path: '/api/critique',
  method: 'POST',
  /*
   * Sans plafond, l'adresse est un robinet ouvert sur les crédits du
   * propriétaire de la clé : une analyse coûte environ un millier de jetons de
   * raisonnement. Vingt par heure et par adresse laissent largement jouer sans
   * exposer le compte. Le plafond est appliqué par la plateforme, en amont de
   * la fonction — il ne consomme donc rien lorsqu'il se déclenche.
   */
  rateLimit: { windowSize: 3600, windowLimit: 20, aggregateBy: 'ip' },
}
