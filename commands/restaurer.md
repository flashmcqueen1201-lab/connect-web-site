---
description: Annuler une modification du site en remettant une version sauvegardée
argument-hint: "[chemin du fichier]"
---

Aide l'utilisateur à remettre une version précédente d'un fichier de son site. Parle en français.

1. Appelle `lister_sauvegardes`, avec `chemin` = `$ARGUMENTS` si l'utilisateur a indiqué un fichier.
2. S'il n'y a aucune sauvegarde, dis-le simplement.
3. Sinon, présente les 10 plus récentes sous forme de liste numérotée : date et heure lisibles, fichier, et ce qui a été fait juste après la sauvegarde (modifié, remplacé par un envoi, renommé par-dessus, supprimé, restauré).
4. Demande laquelle remettre en ligne, et confirme ton choix avec l'utilisateur.
5. Appelle `restaurer` avec l'identifiant choisi. La version actuelle est sauvegardée d'abord, donc on peut revenir en arrière.
6. Donne l'adresse de la page pour vérifier, si elle est indiquée.
