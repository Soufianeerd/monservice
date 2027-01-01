# Import de clients, répétitions, métiers du bien-être (migration 0031)

## Import de clients (général et BTP)
- `/clients/import` : fichier Excel ou CSV, ou cellules collées. Une colonne Société **ou** Nom suffit.
- Même écran que l'import de patients (`components/import/ListImport.tsx`) ; lecture commune dans `lib/import/`.
- Doublon : même nom **et** même e-mail ou téléphone, ou aucune coordonnée pour distinguer. Relancer un fichier ne recrée personne.
- La limite de clients de l'offre est appliquée par le serveur ; les lignes en trop sont rendues dans le fichier des refus.
- Santé et bien-être : redirection vers `/patients/import`.

## Répétitions
- Général : rendez-vous (tâches datées) créés depuis le calendrier. BTP : interventions. De 2 à 40 fois, de chaque semaine à chaque année.
- Dates calculées en heure locale : l'horaire ne bouge pas au changement d'heure ; le 31 devient le dernier jour des mois courts.
- `series_id` relie la série. On peut supprimer ou annuler « aussi les suivants » ; ce qui est terminé ou commencé n'est pas touché.
- Les interventions planifiées figurent désormais dans le calendrier ; elles se replanifient depuis leur fiche.

## Métiers ajoutés
Naturopathe, sophrologue, réflexologue, esthéticien·ne : vocabulaire « client », types de séance et fiches de suivi, sans promesse de soin médical.

## Tests
`tests/unit/clients-import*.test.ts`, `tests/unit/scheduling/*repeat*`, `tests/integration/recurring-work.integration.test.ts`, `e2e/recurring-work.spec.ts`, recette visuelle.
