# Moi, Président

Un simulateur du budget des administrations publiques françaises. Vous héritez
des comptes réels de la France et arbitrez : couper ici, augmenter là, et voir
ce que le solde et la dette deviennent.

La règle qui gouverne tout le projet : **aucun chiffre affiché n'est inventé.**
Chaque montant provient d'une publication officielle, et l'interface renvoie
vers la source.

## Périmètre

Le jeu porte sur l'ensemble des administrations publiques — environ 1 670 Md€
de dépenses, soit 57 % du PIB — et non sur le seul budget de l'État. C'est le
périmètre dont parlent réellement les débats sur le déficit et la dette.

| Sous-secteur | Dépenses 2024 | Nomenclature disponible |
|---|---|---|
| État et organismes centraux | 671 Md€ | LOLF complète : mission → programme → action → sous-action |
| Administrations de sécurité sociale | 777 Md€ | Fonctions COFOG |
| Administrations publiques locales | 330 Md€ | Fonctions COFOG |

La somme des sous-secteurs (1 779 Md€) dépasse le total consolidé de 106 Md€ :
ce sont les transferts entre administrations, comptés dans chacune mais une
seule fois dans l'ensemble. L'écart est affiché, jamais absorbé en silence.

## Sources

| Producteur | Données |
|---|---|
| Eurostat (comptes nationaux) | Agrégats des APU, dette notifiée, PIB, dépense par fonction COFOG |
| Direction du budget (`data.economie.gouv.fr`) | Nomenclature LOLF et recettes du budget général, PLF 2025 |

Les téléchargements sont mis en cache dans `data/raw/` et versionnés. Une partie
jouée aujourd'hui reste rejouable à l'identique même si un producteur republie
ses données. `npm run fetch -- --refresh` est le seul moyen de renouveler le
cache.

## Ce que le moteur simule — et ce qu'il ne simule pas

Le calcul est **strictement comptable** : un euro non dépensé améliore le solde
d'un euro, et la dette de clôture est la dette d'ouverture augmentée du déficit
de l'exercice.

Aucun effet de retour n'est modélisé — ni sur la croissance, ni sur l'emploi, ni
sur l'assiette fiscale. Ces effets existent, mais leur ampleur est débattue
entre économistes. Les afficher comme des faits leur prêterait une certitude
qu'ils n'ont pas, et ferait sortir le jeu de sa promesse.

Deux garde-fous protègent l'arithmétique :

- **Les flux neutres sont verrouillés.** « Remboursements et dégrèvements »
  (147 Md€) restitue un impôt trop perçu ; « Avances aux collectivités »
  (134 Md€) reverse des impôts locaux recouvrés pour le compte d'autrui. Les
  couper n'économiserait rien.
- **Les décisions imbriquées sont refusées.** Décider sur une mission et sur
  l'un de ses programmes compterait deux fois la même économie.

## L'atelier fiscal

Le grand livre déplace des enveloppes ; l'atelier fiscal change la règle. Sept
curseurs couvrent 1 243 Md€ de prélèvements, soit 83 % des recettes publiques.

| Prélèvement | Assiette | Taux effectif | Un point vaut |
|---|---|---|---|
| Taxe sur la valeur ajoutée | consommation des ménages | 13,5 % | 15,3 Md€ |
| Accises et impôts sur les produits | consommation des ménages | 7,7 % | 15,3 Md€ |
| Impôts sur le revenu des ménages (IR + CSG) | rémunération des salariés | 18,3 % | 15,1 Md€ |
| Impôts sur les bénéfices des sociétés | excédent d'exploitation | 8,1 % | 10,4 Md€ |
| Cotisations employeurs | salaires bruts | 26,4 % | 11,1 Md€ |
| Cotisations salariés | salaires bruts | 12,4 % | 11,1 Md€ |
| Impôts sur la production | valeur ajoutée | 4,9 % | 26,2 Md€ |

### Pourquoi le taux effectif, et non les taux légaux

Un curseur sur « le taux normal de TVA à 20 % » supposerait de connaître la part
de la recette perçue à ce taux plutôt qu'à 10 %, 5,5 % ou 2,1 %. **Cette
répartition n'est publiée dans aucune des sources ouvertes que le projet
ingère** — le tome 2 des Voies et moyens, qui la permettrait, est exporté avec
ses colonnes de montants vides. Annoncer « un point de taux normal rapporte
tant » reviendrait donc à fabriquer le chiffre.

Le **taux effectif** — la recette divisée par l'assiette — se déduit lui de deux
montants publiés. Sa variation se traduit exactement en euros : un point de plus
rapporte un centième de l'assiette, sans hypothèse. Les taux légaux sont
affichés à côté, pour situer, mais n'entrent dans aucun calcul.

Un impôt figure parfois des deux côtés du jeu : la TVA est un levier d'ensemble
et une ligne de recette de l'État. Les actionner tous les deux compterait deux
fois la même recette, aussi le second est-il refusé.

## La contradiction

Une fois le budget soumis, un modèle de langage (**DeepSeek `deepseek-v4-pro`**)
en fait la critique : il oppose à chaque arbitrage l'objection la plus solide
qu'il trouve, donne la meilleure défense possible du choix, puis met en cause le
résultat d'ensemble.

C'est la seule partie du jeu qui ne soit pas de l'arithmétique, et elle est
présentée comme telle à l'écran. Le modèle ne reçoit que le dossier chiffré
construit à partir des données du jeu, et la consigne lui interdit d'avancer un
montant qui n'y figure pas.

### Où vit la clé d'API

Le jeu est un export statique : **tout ce que le build y inscrit est servi en
clair au navigateur**. La clé passe donc par une fonction Netlify, sur le même
domaine que le site.

| Mode | Mise en place | Qui voit la clé |
|---|---|---|
| **Fonction Netlify** (recommandé) | `DEEPSEEK_KEY` dans les variables du site | personne |
| Clé du joueur | rien à faire | lui seul (`localStorage`) |
| Clé inscrite au build | `NEXT_PUBLIC_DEEPSEEK_KEY` | **tout visiteur** — usage local strictement |

`npm run build` refuse de produire un export contenant une clé : la
vérification `scripts/check-export.ts` échoue plutôt que de laisser partir un
secret sans que personne ne s'en aperçoive.

Voir `netlify/functions/README.md` pour la mise en place et ce qui protège la
clé une fois en ligne.

## Mise en route

```bash
npm install
npm run data          # télécharge et normalise les données publiques
npm run test          # tests du moteur, de l'analyse et des leviers fiscaux
npm run dev           # site + fonction, via la CLI Netlify
npm run dev:static    # site seul, sans la contradiction
npm run build         # export statique dans out/, refusé s'il contient un secret
npm run test:e2e      # tests de bout en bout (export servi sur :4321)
```

Le développement local passe par `netlify dev` : `next dev` seul ne sert pas la
fonction, et la contradiction resterait injoignable.

L'application est un export statique : pas de serveur, pas de base de données.
Les données sont figées au moment de la construction.

## Organisation

```
scripts/sources/    un module par producteur de données
scripts/build-data  assemble l'instantané et vérifie sa cohérence
lib/types.ts        modèle de données — tout montant porte sa source
lib/engine/         moteur de simulation, pur et testé isolément
src/lib/analysis    conséquences chiffrées d'un budget soumis
src/lib/critic      dossier transmis au modèle et lecture de sa réponse
src/                interface Next.js
netlify/functions/  proxy détenant la clé d'API en ligne
tests/              tests de bout en bout sur l'export statique
```

## Limites connues

- La Sécurité sociale et les collectivités ne sont décomposées qu'en dix
  fonctions COFOG. Les nomenclatures natives — ONDAM et ses sous-objectifs,
  comptes locaux de l'OFGL — offriraient des leviers bien plus fins.
- Le tableau de bord repose sur les comptes 2024, la nomenclature fine de
  l'État sur le PLF 2025 : deux millésimes, et deux cadres comptables qui ne
  coïncident pas exactement. Les décisions agissent au premier ordre, euro pour
  euro, sur les agrégats des comptes nationaux.
- Le jeu porte sur un exercice unique. Une réforme dont le rendement s'étale
  sur dix ans y apparaît comme un effet immédiat.
