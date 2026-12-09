# connect-web-site

Plugin Claude Code qui connecte Claude à **votre site web** (hébergé chez OVH ou chez tout hébergeur qui donne un accès FTP, FTPS ou SFTP). Vous pouvez alors lui demander de modifier le site et d'y ajouter des fichiers, directement en ligne.

> « Ajoute une page contact au site. »
> « Change le titre de la page d'accueil. »
> « Mets C:\Users\moi\Images\logo.png dans le dossier images du site. »

**Avant chaque changement, l'ancienne version du fichier est sauvegardée sur votre PC.** Une erreur se corrige avec `/connect-web-site:restaurer`.

## Prérequis

- [Claude Code](https://claude.com/claude-code)
- [Node.js](https://nodejs.org) version 22.12 ou plus récente (la version « LTS » proposée sur le site convient). Rien d'autre à installer.

## Installation

Dans Claude Code :

```
/plugin marketplace add <chemin du dossier connect-web-site, ou dépôt GitHub>
/plugin install connect-web-site@connect-web-site
```

Redémarrez ensuite Claude Code.

## Configuration

**Le plus simple :** dans l'app Claude, ouvrez la page du plugin **connect-web-site** et cliquez sur **Connecter** (ou **Configurer**). Remplissez l'adresse du site, le serveur FTP, l'identifiant et le mot de passe, puis ouvrez une nouvelle session. Le mot de passe est rangé dans le coffre sécurisé de votre ordinateur.

En ligne de commande, c'est la même chose avec `claude plugin configure connect-web-site@connect-web-site`.

**Autre façon**, depuis une conversation, lancez :

```
/connect-web-site:configurer
```

(ou dites simplement « connecte mon site »). Une page s'ouvre dans votre navigateur : vous y tapez l'adresse du site, le serveur FTP, l'identifiant et le mot de passe, puis cliquez sur **Connecter mon site**. La connexion est testée tout de suite ; si quelque chose ne va pas, la page vous le dit.

Cette page ne fonctionne que sur votre ordinateur, et votre mot de passe ne passe jamais par la conversation avec Claude. Les réglages sont enregistrés dans :

- Windows : `%USERPROFILE%\.connect-web-site\sites.json`
- macOS / Linux : `~/.connect-web-site/sites.json`

Pour changer de mot de passe plus tard, relancez simplement `/connect-web-site:configurer`.

### Chez OVH

Espace client OVHcloud → **Web Cloud** → **Hébergements** → votre hébergement → onglet **FTP - SSH** :

- **Serveur FTP** : de la forme `ftp.clusterXXX.hosting.ovh.net`
- **Identifiant** : votre login FTP
- **Mot de passe** : modifiable depuis cet onglet si vous l'avez oublié
- **Dossier du site** : `/www`
- **Protocole** : `ftp` fonctionne sur toutes les formules ; `sftp` (port 22) seulement sur certaines.

### Plusieurs sites

Le fichier `sites.json` peut contenir plusieurs sites. Indiquez celui à utiliser par défaut dans `"defaut"`, et précisez le nom du site à Claude pour les autres.

```json
{
  "defaut": "monsite",
  "sites": {
    "monsite": {
      "protocole": "ftp",
      "hote": "ftp.cluster0XX.hosting.ovh.net",
      "port": 21,
      "utilisateur": "monlogin",
      "motDePasse": "À REMPLIR PAR VOUS",
      "racine": "/www",
      "url": "https://www.monsite.fr"
    }
  }
}
```

| Champ | Rôle |
|---|---|
| `protocole` | `ftp`, `ftps` (FTP chiffré) ou `sftp` |
| `hote`, `port` | serveur et port (21 par défaut, 22 en SFTP) |
| `utilisateur`, `motDePasse` | identifiants FTP |
| `cleePrivee` | en SFTP, chemin d'une clé SSH à la place du mot de passe |
| `racine` | dossier du site sur le serveur ; Claude ne peut rien toucher en dehors |
| `url` | adresse du site, pour que Claude vous donne le lien des pages modifiées |

## Ce que Claude peut faire

| Outil | Rôle |
|---|---|
| `lister_sites` | voir les sites configurés |
| `connecter_site` | ouvrir le formulaire de connexion dans le navigateur |
| `configurer_site` | ajouter ou modifier un site sans mot de passe (usage avancé) |
| `lister_fichiers` | voir le contenu d'un dossier |
| `lire_fichier` | lire un fichier texte (1 Mo max) |
| `ecrire_fichier` | créer ou modifier un fichier texte |
| `envoyer_fichier` | envoyer un fichier du PC (image, PDF…) |
| `telecharger_fichier` | copier un fichier du site vers le PC |
| `creer_dossier` | créer un dossier |
| `renommer` | renommer ou déplacer |
| `supprimer` | supprimer un fichier, ou un dossier vide |
| `lister_sauvegardes` / `restaurer` | revenir à une version précédente |

Claude Code vous demande l'autorisation avant chaque action. Vous pouvez autoriser en permanence les outils de lecture (`lister_*`, `lire_fichier`) et garder la confirmation pour les écritures.

## Sauvegardes

Avant d'écraser, de renommer par-dessus ou de supprimer un fichier, le plugin en garde une copie dans :

- Windows : `%USERPROFILE%\.connect-web-site\sauvegardes\<site>\`
- macOS / Linux : `~/.connect-web-site/sauvegardes/<site>/`

Chaque sauvegarde est dans un dossier daté, et `journal.jsonl` en garde la liste. Elles ne sont jamais supprimées automatiquement : pour faire de la place, supprimez les dossiers les plus anciens (et videz `journal.jsonl` si vous supprimez tout).

## Sécurité

- En `ftp` simple, le mot de passe circule **en clair** sur Internet. Si votre hébergeur le permet, préférez `ftps` ou `sftp`.
- Claude ne voit jamais votre mot de passe : il est masqué dans tous les messages, et Claude a pour consigne de ne jamais ouvrir `sites.json`.
- Les fichiers sensibles (`.htaccess`, `wp-config.php`, `.env`…) ne sont modifiés que si vous le demandez explicitement.

## Développement

```
cd server
npm install
npm test          # tests (dont un vrai serveur FTP local)
npm run build     # régénère server/dist/index.mjs, à versionner
```

Pour tester le SFTP contre un vrai serveur : définissez `SFTP_TEST_HOTE`, `SFTP_TEST_UTILISATEUR`, `SFTP_TEST_MOT_DE_PASSE` (et `SFTP_TEST_PORT`) avant `npm test`.
