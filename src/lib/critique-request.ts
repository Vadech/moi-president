/**
 * Forme de la requête envoyée au modèle.
 *
 * Ce fichier est partagé par le navigateur et par le proxy qui détient la clé.
 * Les deux doivent produire exactement la même requête : sans mise en commun,
 * la consigne finirait par diverger d'un côté ou de l'autre, et la critique
 * changerait selon le mode de déploiement.
 */

export const DEEPSEEK_API = 'https://api.deepseek.com/chat/completions'
export const MODEL = 'deepseek-v4-pro'

/**
 * `deepseek-v4-pro` est un modèle à raisonnement : il dépense l'essentiel de son
 * enveloppe en réflexion avant d'écrire quoi que ce soit. Une enveloppe trop
 * courte renvoie une réponse vide avec `finish_reason: length`, sans erreur.
 */
export const MAX_TOKENS = 16000

/** Au-delà, le dossier ne vient pas du jeu : le proxy refuse. */
export const MAX_BRIEFING_BYTES = 64 * 1024

export const SYSTEM = `Tu es un rapporteur de la commission des finances chargé d'examiner un projet de budget.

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
 * Construit le corps de la requête.
 *
 * Le proxy la reconstruit lui-même à partir du seul dossier plutôt que de
 * relayer ce que le navigateur lui envoie : sans cela, il servirait de relais
 * généraliste vers DeepSeek, utilisable pour tout autre chose que ce jeu.
 */
export function buildRequestBody(briefing: string): string {
  return JSON.stringify({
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
  })
}
