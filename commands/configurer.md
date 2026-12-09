---
description: Configurer la connexion à votre site web (OVH ou autre hébergeur FTP/SFTP)
---

Aide l'utilisateur à connecter son site web au plugin connect-web-site. Parle en français, simplement.

## 1. Trouver le fichier de réglages

Le fichier est `~/.connect-web-site/sites.json` (sous Windows : `%USERPROFILE%\.connect-web-site\sites.json`), sauf si la variable d'environnement `CONNECT_WEB_SITE_CONFIG` indique un autre chemin. Vérifie s'il existe déjà.

- S'il existe : lis-le, montre les sites déjà configurés (**sans jamais afficher les mots de passe**) et demande si l'utilisateur veut en ajouter un ou en modifier un.
- Sinon : il sera créé à partir du modèle `${CLAUDE_PLUGIN_ROOT}/modele-sites.json`.

## 2. Demander les informations (pas le mot de passe)

Pose ces questions une à une, en proposant les valeurs habituelles :

1. **Un nom court pour le site** (par ex. `monsite`).
2. **Le protocole** : `ftp` (tous les hébergements OVH), `ftps` (FTP chiffré) ou `sftp` (seulement sur certaines formules OVH ; port 22).
3. **L'hôte FTP** (par ex. `ftp.cluster0XX.hosting.ovh.net`).
4. **L'identifiant FTP**.
5. **Le dossier du site** sur le serveur : chez OVH c'est `/www`.
6. **L'adresse du site** (par ex. `https://www.monsite.fr`), facultative.

Aide OVH, si l'utilisateur ne sait pas où trouver ces informations : Espace client OVHcloud → **Web Cloud** → **Hébergements** → choisir l'hébergement → onglet **FTP - SSH**. On y trouve le serveur FTP, l'identifiant, et un bouton pour changer le mot de passe s'il l'a oublié.

**Ne demande jamais le mot de passe dans la conversation et ne l'écris jamais toi-même.** Si l'utilisateur le donne quand même, ne le recopie pas : dis-lui de le saisir lui-même dans le fichier.

## 3. Écrire le fichier

Crée ou mets à jour le fichier avec ces valeurs. Pour un nouveau site, mets `"motDePasse": "À REMPLIR PAR VOUS"`. S'il n'y a qu'un site, mets aussi `"defaut"` à son nom. Ne touche pas aux mots de passe déjà présents.

## 4. Le mot de passe

Dis à l'utilisateur d'ouvrir le fichier (donne le chemin complet) dans un éditeur de texte, de remplacer `À REMPLIR PAR VOUS` par son mot de passe FTP, puis d'enregistrer. Attends qu'il confirme.

## 5. Tester

Appelle `lister_fichiers` sur le site. Si ça marche, montre ce qu'il y a à la racine et demande s'il reconnaît ses fichiers. Sinon, explique l'erreur simplement (hôte, identifiant ou mot de passe incorrect ; protocole non disponible sur sa formule) et propose de corriger.
