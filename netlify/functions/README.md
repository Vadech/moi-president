# Fonction de contradiction

Cette fonction existe pour une seule raison : **le jeu est un export statique et
n'a nulle part où cacher une clé d'API.** Tout ce qu'il embarque part dans le
bundle JavaScript servi au navigateur.

## Mise en place

1. Connecter le dépôt à Netlify. La configuration de `netlify.toml` suffit :
   commande `npm run build`, dossier publié `out`.
2. Poser la clé dans **Site settings › Environment variables** :
   `DEEPSEEK_KEY = sk-…`
   Ne jamais l'écrire dans `netlify.toml`, qui est versionné.
3. Déployer. La page appellera `/api/critique` sur son propre domaine.

## Vérifier qu'aucune clé n'a fui

```bash
npm run build
grep -r "sk-" out/ && echo "FUITE" || echo "aucune clé dans l'export"
```

## Ce qui protège la clé

| Risque | Parade |
|---|---|
| Clé lisible dans le bundle | elle n'y est plus : la fonction la détient |
| Adresse utilisée comme relais vers DeepSeek | la requête est reconstruite ici, pas relayée |
| Crédits épuisés par des appels répétés | plafond de 20 appels par heure et par adresse |
| Dossier surdimensionné | requête refusée au-delà de 64 ko |
| Erreur amont révélant le compte | le détail reste dans les journaux |

Le contrôle d'origine n'apporterait rien : un en-tête `Origin` se falsifie en une
ligne de `curl`. C'est le plafond d'appels qui protège réellement, et il est
appliqué par la plateforme avant que la fonction ne s'exécute.
