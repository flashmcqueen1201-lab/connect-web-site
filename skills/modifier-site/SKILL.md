---
name: modifier-site
description: Modifier le site web de l'utilisateur hébergé en FTP/SFTP (OVH ou autre) avec les outils connect-web-site. Se déclenche pour « modifie mon site », « ajoute une page », « mets cette image sur le site », « change le texte de la page d'accueil », « corrige le site en ligne », ou toute demande de lire, créer, envoyer, renommer ou supprimer un fichier du site.
---

# Modifier un site en ligne avec connect-web-site

Les changements faits avec ces outils sont **en ligne immédiatement**. Chaque fichier écrasé, renommé ou supprimé est sauvegardé sur le PC avant, mais travaille avec prudence.

## Règles

1. **Commence par `lister_sites`.** Si aucun site n'est configuré, ou si le mot de passe n'est pas rempli, appelle `connecter_site` (formulaire dans le navigateur) et attends que l'utilisateur dise que c'est fait.
   **Ne lis jamais le fichier `sites.json`** : il contient les mots de passe. Pour les réglages, utilise `lister_sites` et `connecter_site`.
2. **Regarde avant de toucher.** Utilise `lister_fichiers` pour comprendre la structure du site, et **lis toujours un fichier avec `lire_fichier` avant de le modifier**.
3. **Fais des changements ciblés.** `ecrire_fichier` remplace le fichier entier : renvoie le contenu complet en ne changeant que la partie demandée, sans reformater, réindenter ni « améliorer » le reste.
4. **Après une écriture, montre le résultat.** Donne à l'utilisateur l'adresse de la page concernée (indiquée dans la réponse de l'outil quand l'`url` du site est configurée) pour qu'il vérifie, et rappelle que `/connect-web-site:restaurer` permet d'annuler.
5. **Fichiers sensibles : seulement sur demande explicite.** Ne modifie pas `.htaccess`, `wp-config.php`, `config*.php`, `.env` ni d'autres fichiers de configuration du serveur sans que l'utilisateur l'ait demandé clairement, et préviens-le avant du risque (une erreur peut rendre tout le site inaccessible).

## Bon à savoir

- Pour une image, un PDF ou tout fichier du PC : `envoyer_fichier` (chemin local → chemin sur le site).
- `lire_fichier` refuse les fichiers binaires et ceux de plus de 1 Mo ; pour les récupérer, utilise `telecharger_fichier`.
- `supprimer` refuse les dossiers non vides : supprime les fichiers un par un (chacun est sauvegardé), puis le dossier vide.
- Les chemins sont relatifs au dossier du site (souvent `www` chez OVH) : écris `index.html`, pas `/www/index.html`.
- Si l'utilisateur a plusieurs sites, précise le paramètre `site`.
- En cas d'erreur de connexion, montre le message à l'utilisateur ; ne tente pas de deviner ou de modifier son mot de passe.
