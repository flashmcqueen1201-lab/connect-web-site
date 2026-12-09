---
description: Connecter votre site web (OVH ou autre hébergeur FTP/SFTP) en remplissant un petit formulaire
---

Aide l'utilisateur à connecter son site web au plugin connect-web-site. Parle en français, simplement, en phrases courtes.

**Règle absolue : ne lis jamais le fichier de réglages `sites.json`** (ni avec Read, ni avec cat, type, Get-Content ou autre) et ne l'édite pas : il contient des mots de passe. Ne demande jamais le mot de passe dans la conversation ; si l'utilisateur l'écrit quand même, ne le recopie nulle part.

1. Appelle `connecter_site`. Il ouvre dans le navigateur de l'utilisateur un formulaire (adresse du site, serveur FTP, identifiant, mot de passe), avec l'aide pour trouver ces informations chez OVH. Le formulaire teste la connexion lui-même et n'enregistre que si elle marche.
2. Dis à l'utilisateur, en une ou deux phrases : une page vient de s'ouvrir dans son navigateur, qu'il la remplisse et clique sur « Connecter mon site », puis qu'il revienne te dire quand c'est fait. Si la réponse de l'outil donne un lien parce que rien ne s'est ouvert, donne-lui ce lien.
3. Quand il dit que c'est fait, appelle `lister_sites` puis `lister_fichiers`, montre en quelques mots ce qu'il y a sur le site et demande s'il reconnaît ses fichiers.
4. Si le site n'apparaît pas, rappelle `connecter_site` : la page affiche directement ce qui n'a pas marché.
