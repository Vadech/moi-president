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

## Mise en route

```bash
npm install
npm run data     # télécharge et normalise les données publiques
npm run test     # tests du moteur
npm run dev      # http://localhost:3000
npm run build    # export statique dans out/
```

L'application est un export statique : pas de serveur, pas de base de données.
Les données sont figées au moment de la construction.

## Organisation

```
scripts/sources/    un module par producteur de données
scripts/build-data  assemble l'instantané et vérifie sa cohérence
lib/types.ts        modèle de données — tout montant porte sa source
lib/engine/         moteur de simulation, pur et testé isolément
src/                interface Next.js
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
