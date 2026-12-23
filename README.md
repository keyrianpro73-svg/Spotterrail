# SpotterRail — première version fiable

Site statique (`public/`) + API Netlify Functions (`netlify/functions/api.mjs`) + données GTFS pré-calculées (`public/data/`).

## Installation et tests
```
npm install
npm test            # calendrier, temps réel, données réelles, API (comptes, séances, isolation, verrouillage)
npx netlify dev     # site + API en local
npm run rt:check    # vérifie sur le VRAI flux GTFS-RT la correspondance des identifiants (Internet requis)
```

## Mettre à jour les horaires
Déposer les fichiers GTFS dans `gtfs/` puis `npm run gtfs`. Le script affiche les fichiers présents, applique `calendar.txt`
(si présent) puis les ajouts/suppressions de `calendar_dates.txt`, exclut les trajets 100 % autocar, et écrit `public/data/meta.json`
(avertissements affichés sur l'accueil).

## Déploiement
Pousser sur GitHub ; sur Netlify : « Import from Git », aucune commande de build nécessaire (publish = `public`, functions = `netlify/functions`).

## Choix techniques
- **Calendrier** : `scripts/lib/calendar.mjs`. Jamais de jour inventé : sans `calendar.txt`, seuls les ajouts explicites comptent ; une suppression sans calendrier de base est comptée et signalée.
- **Horaires > 24 h** : un passage à 25:10 du service de la veille apparaît à 01:10 le lendemain.
- **Comptes** : Argon2id (hash-wasm), jeton de session aléatoire (seul son SHA-256 est stocké), cookie HttpOnly/Secure/SameSite=Lax, contrôle d'origine, verrouillage 15 min après 8 échecs.
- **Séances** : clé `ses/<id_propriétaire>/<id>` dans Netlify Blobs → un compte ne peut pas atteindre les séances d'un autre.
- **Temps réel** : `/api/realtime?stops=…` décode le Protobuf. Rapprochement prudent (`public/rt-match.js`) : motif d'identifiant strict, date de service, puis heure théorique ; en cas d'ambiguïté, on affiche « horaire théorique » plutôt que de deviner.

## Limites connues
- Le jeu de données actuel n'a pas de `calendar.txt` ni de `shapes.txt` (pas de tracé).
- Le rapprochement GTFS-RT repose sur le format `OCESN<numéro>F…` observé dans le GTFS ; à confirmer avec `npm run rt:check`.
- Service Alerts et SIRI Lite ne sont pas intégrés.
