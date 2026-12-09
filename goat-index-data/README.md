# GOAT Index - données

Ce dépôt collecte, contrôle et calcule les scores du GOAT Index, le classement des plus grands joueurs et joueuses de l'histoire du tennis (puis d'autres sports).

## Comment ça marche

Chaque lundi, un robot GitHub Actions :

1. relit les pages Wikipédia utiles (finales de Grand Chelem, Masters, Masters 1000 et WTA 1000, Jeux olympiques, classements de fin d'année, semaines n°1) ;
2. vérifie des totaux connus (24 Grands Chelems pour Djokovic, 22 pour Graf, etc.) et le volume de données ;
3. calcule les scores avec le barème v1 (palmarès 45 %, domination 25 %, pic 15 %, longévité 15 %) et la probabilité GOAT ;
4. publie les scores **uniquement si tous les contrôles passent**, et écrit un rapport dans `reports/last_run.md`.

Si un contrôle échoue, les scores de la semaine précédente restent en ligne et GitHub envoie un e-mail au propriétaire du dépôt.

## Fichiers

| Dossier | Contenu |
| --- | --- |
| `src/collect.js` | Collecteur Wikipédia (ATP et WTA) |
| `src/scoring_v1.js` | Barème v1 |
| `src/checks.json` | Totaux de contrôle |
| `src/aliases.json` | Noms à harmoniser (Evert-Lloyd -> Evert, etc.) |
| `data/raw/` | Données brutes extraites de Wikipédia |
| `data/scores/` | Scores publiés (JSON pour le site, CSV pour Excel) |
| `data/baseline/` | Classement de référence, pour repérer les écarts anormaux |
| `reports/last_run.md` | Rapport du dernier passage |

Pour relancer à la main : onglet **Actions**, « Collecte hebdomadaire », bouton **Run workflow**.

## Licences

- Code : licence MIT.
- Données (`data/`) : extraites de Wikipédia en anglais, sous licence [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Toute réutilisation doit citer Wikipédia et partager les données dans les mêmes conditions.
