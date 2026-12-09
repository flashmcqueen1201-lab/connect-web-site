---
description: Configurer la connexion à votre site web (OVH ou autre hébergeur FTP/SFTP)
---

Aide l'utilisateur à connecter son site web au plugin connect-web-site. Parle en français, simplement.

**Règle absolue : ne lis jamais le fichier de réglages `sites.json`** (ni avec Read, ni avec cat, type, Get-Content ou autre), et ne l'édite pas avec Edit ou Write : il contient des mots de passe. Utilise uniquement les outils `lister_sites` et `configurer_site`.

## 1. Voir ce qui existe

Appelle `lister_sites`.
- S'il y a déjà des sites : montre-les et demande si l'utilisateur veut en ajouter un ou en modifier un.
- S'il n'y en a pas (erreur « aucun site configuré ») : on en crée un.

## 2. Demander les informations (jamais le mot de passe)

Pose ces questions une à une, en proposant les valeurs habituelles :

1. **Un nom court pour le site** (par ex. `monsite`).
2. **Le protocole** : `ftp` (toutes les formules OVH), `ftps` (FTP chiffré) ou `sftp` (seulement sur certaines formules OVH ; port 22).
3. **L'hôte FTP** (par ex. `ftp.cluster0XX.hosting.ovh.net`).
4. **L'identifiant FTP**.
5. **Le dossier du site** sur le serveur : chez OVH c'est `/www`.
6. **L'adresse du site** (par ex. `https://www.monsite.fr`), facultative.

Aide OVH, si l'utilisateur ne sait pas où trouver ces informations : Espace client OVHcloud → **Web Cloud** → **Hébergements** → choisir l'hébergement → onglet **FTP - SSH**. On y trouve le serveur FTP, l'identifiant, et un bouton pour changer le mot de passe s'il l'a oublié.

**Ne demande jamais le mot de passe dans la conversation.** Si l'utilisateur le donne quand même, ne le recopie nulle part et dis-lui de le saisir lui-même dans le fichier.

## 3. Enregistrer

Appelle `configurer_site` avec ces valeurs. L'outil crée le fichier si besoin, conserve un mot de passe déjà enregistré et, pour un nouveau site, met `À REMPLIR PAR VOUS` à la place du mot de passe. Sa réponse indique le chemin du fichier.

## 4. Le mot de passe

Si la réponse indique que le mot de passe est à remplir : dis à l'utilisateur d'ouvrir ce fichier (donne le chemin complet) dans un éditeur de texte comme le Bloc-notes, de remplacer `À REMPLIR PAR VOUS` par son mot de passe FTP **en gardant les guillemets autour**, puis d'enregistrer. Attends qu'il confirme.

## 5. Tester

Appelle `lister_fichiers` sur le site. Si ça marche, montre ce qu'il y a à la racine et demande s'il reconnaît ses fichiers. Sinon, explique l'erreur simplement (hôte, identifiant ou mot de passe incorrect ; protocole non disponible sur sa formule ; guillemets oubliés dans le fichier) et propose de corriger.
