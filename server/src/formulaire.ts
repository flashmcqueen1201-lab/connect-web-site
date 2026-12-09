import crypto from "node:crypto";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { chargerConfig, MOT_DE_PASSE_FICTIF, type Protocole, type SiteConfig } from "./config.ts";
import { enregistrerSite, lireSiteSansSecret, nomDepuisUrl, type ChampsSite } from "./reglages.ts";
import { masquer } from "./secrets.ts";

export type FinFormulaire = { ok: true; nom: string; resume: string } | { ok: false; raison: string };

export interface OptionsFormulaire {
  /** Fichier sites.json. */
  fichier: string;
  /** Teste la connexion ; renvoie un court résumé (« 12 éléments à la racine ») ou lève une erreur. */
  tester: (site: SiteConfig) => Promise<string>;
  ouvrirNavigateur?: (url: string) => void;
  /** Site à modifier (par défaut : le site par défaut s'il existe). */
  nom?: string;
  /** Durée de vie du formulaire (15 min par défaut). */
  delaiMs?: number;
}

export interface Formulaire {
  url: string;
  termine: Promise<FinFormulaire>;
  fermer(): Promise<void>;
}

const echapper = (s: string | undefined) =>
  (s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

interface Valeurs {
  nom?: string;
  url?: string;
  hote?: string;
  utilisateur?: string;
  protocole?: string;
  racine?: string;
  port?: string;
}

const STYLE = `
body{font-family:system-ui,-apple-system,"Segoe UI",sans-serif;background:#f4f5f7;color:#1d1f23;margin:0;padding:32px 16px}
main{max-width:520px;margin:0 auto;background:#fff;border-radius:14px;padding:28px 28px 24px;box-shadow:0 2px 12px rgba(0,0,0,.08)}
h1{font-size:22px;margin:0 0 6px}p.sous{color:#5b6070;margin:0 0 22px}
label{display:block;font-weight:600;margin:16px 0 6px}small{display:block;color:#6b7080;font-weight:400;margin-top:2px}
input,select{width:100%;box-sizing:border-box;padding:10px 12px;border:1px solid #c9ccd4;border-radius:8px;font-size:15px}
input:focus,select:focus{outline:2px solid #3b6fe0;border-color:#3b6fe0}
button{margin-top:24px;width:100%;padding:12px;border:0;border-radius:8px;background:#3b6fe0;color:#fff;font-size:16px;font-weight:600;cursor:pointer}
button:hover{background:#2f5cc4}
.aide{background:#eef3ff;border-radius:10px;padding:12px 14px;font-size:14px;line-height:1.45}
.erreur{background:#fdecec;color:#8a1c1c;border-radius:10px;padding:12px 14px;margin-bottom:8px;white-space:pre-wrap}
.ok{font-size:48px;text-align:center;margin:8px 0}
details{margin-top:18px}summary{cursor:pointer;color:#3b6fe0}
`;

function page(titre: string, corps: string) {
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${titre}</title><style>${STYLE}</style></head><body><main>${corps}</main></body></html>`;
}

function pageFormulaire(v: Valeurs, opts: { erreur?: string; aUnMotDePasse: boolean }) {
  const proto = v.protocole ?? "ftp";
  const option = (val: string, libelle: string) =>
    `<option value="${val}"${proto === val ? " selected" : ""}>${libelle}</option>`;
  return page(
    "Connecter mon site à Claude",
    `<h1>Connecter mon site à Claude</h1>
<p class="sous">Ces informations restent sur votre ordinateur. Claude ne voit jamais votre mot de passe.</p>
${opts.erreur ? `<div class="erreur">${echapper(opts.erreur)}</div>` : ""}
<div class="aide"><b>Où trouver ces informations chez OVH ?</b><br>Espace client OVHcloud → <b>Web Cloud</b> → <b>Hébergements</b> → votre hébergement → onglet <b>FTP - SSH</b>. Vous y verrez le serveur FTP et l'identifiant, et un bouton pour changer le mot de passe si vous l'avez oublié.</div>
<form method="post">
<input type="hidden" name="nom" value="${echapper(v.nom)}">
<label for="url">Adresse de votre site<small>Par exemple : www.monsite.fr</small></label>
<input id="url" name="url" value="${echapper(v.url)}" placeholder="www.monsite.fr" autocomplete="url">
<label for="hote">Serveur FTP<small>Par exemple : ftp.cluster0XX.hosting.ovh.net</small></label>
<input id="hote" name="hote" value="${echapper(v.hote)}" required autocomplete="off">
<label for="utilisateur">Identifiant FTP</label>
<input id="utilisateur" name="utilisateur" value="${echapper(v.utilisateur)}" required autocomplete="username">
<label for="motDePasse">Mot de passe FTP${opts.aUnMotDePasse ? "<small>Laissez vide pour garder le mot de passe déjà enregistré.</small>" : ""}</label>
<input id="motDePasse" name="motDePasse" type="password" ${opts.aUnMotDePasse ? "" : "required"} autocomplete="current-password">
<details><summary>Options avancées</summary>
<label for="protocole">Protocole</label>
<select id="protocole" name="protocole">${option("ftp", "FTP (toutes les offres OVH)")}${option("ftps", "FTPS (FTP chiffré)")}${option("sftp", "SFTP (offres Pro et plus, port 22)")}</select>
<label for="racine">Dossier du site sur le serveur<small>Chez OVH : /www</small></label>
<input id="racine" name="racine" value="${echapper(v.racine ?? "/www")}">
<label for="port">Port<small>Laissez vide : 21 en FTP, 22 en SFTP</small></label>
<input id="port" name="port" value="${echapper(v.port)}" inputmode="numeric">
</details>
<button type="submit">Connecter mon site</button>
</form>`,
  );
}

function pageSucces(nom: string, resume: string) {
  return page(
    "Site connecté",
    `<div class="ok">✅</div><h1 style="text-align:center">C'est connecté !</h1>
<p class="sous" style="text-align:center">Le site « ${echapper(nom)} » est relié à Claude (${echapper(resume)}).<br>Vous pouvez fermer cette page et retourner dans Claude.</p>`,
  );
}

async function lireCorps(req: http.IncomingMessage): Promise<URLSearchParams> {
  let t = "";
  for await (const morceau of req) {
    t += morceau;
    if (t.length > 20_000) throw new Error("Formulaire trop long.");
  }
  return new URLSearchParams(t);
}

/** Ouvre un petit serveur local avec un formulaire de connexion. Seul ce PC y a accès, via une adresse secrète. */
export async function lancerFormulaire(o: OptionsFormulaire): Promise<Formulaire> {
  const jeton = crypto.randomBytes(24).toString("base64url");
  let finir!: (f: FinFormulaire) => void;
  const termine = new Promise<FinFormulaire>((ok) => (finir = ok));
  let fini = false;

  const serveur = http.createServer(async (req, res) => {
    const envoyer = (statut: number, html: string) => {
      res.writeHead(statut, {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-store",
        "x-frame-options": "DENY",
        "referrer-policy": "no-referrer",
      });
      res.end(html);
    };
    try {
      const portLocal = (serveur.address() as AddressInfo).port;
      // Protection contre le « DNS rebinding » : seul l'accès direct par 127.0.0.1 ou localhost est accepté.
      if (req.headers.host !== `127.0.0.1:${portLocal}` && req.headers.host !== `localhost:${portLocal}`)
        return envoyer(403, page("Refusé", "<p>Accès refusé.</p>"));
      if (req.url !== `/${jeton}`) return envoyer(404, page("Introuvable", "<p>Page introuvable.</p>"));
      if (fini) return envoyer(410, page("Terminé", "<p>Ce formulaire est fermé. Redemandez à Claude de connecter votre site.</p>"));

      const existant = await lireSiteSansSecret(o.fichier, o.nom).catch(() => null);

      if (req.method === "GET") {
        return envoyer(
          200,
          pageFormulaire(
            existant
              ? { ...existant, port: existant.port ? String(existant.port) : "" }
              : { nom: o.nom },
            { aUnMotDePasse: existant?.aUnMotDePasse ?? false },
          ),
        );
      }
      if (req.method !== "POST") return envoyer(405, page("Refusé", "<p>Méthode non permise.</p>"));

      const p = await lireCorps(req);
      const champ = (n: string) => (p.get(n) ?? "").trim();
      const valeurs: Valeurs = {
        nom: champ("nom"),
        url: champ("url"),
        hote: champ("hote"),
        utilisateur: champ("utilisateur"),
        protocole: champ("protocole") || "ftp",
        racine: champ("racine") || "/www",
        port: champ("port"),
      };
      const motDePasse = p.get("motDePasse") ?? "";
      const nom = valeurs.nom || nomDepuisUrl(valeurs.url ?? "");
      const dejaEnregistre = existant && existant.nom === nom && existant.aUnMotDePasse;
      const refaire = (erreur: string) =>
        envoyer(200, pageFormulaire({ ...valeurs, nom: valeurs.nom }, { erreur, aUnMotDePasse: Boolean(dejaEnregistre) }));

      if (!valeurs.hote) return refaire("Indiquez le serveur FTP.");
      if (!valeurs.utilisateur) return refaire("Indiquez l'identifiant FTP.");
      if (!["ftp", "ftps", "sftp"].includes(valeurs.protocole!)) return refaire("Protocole inconnu.");
      const port = valeurs.port ? Number(valeurs.port) : undefined;
      if (port !== undefined && !(Number.isInteger(port) && port > 0 && port < 65536)) return refaire("Le port doit être un nombre.");

      let mdp = motDePasse;
      if (!mdp && dejaEnregistre) {
        try {
          const ancien = chargerConfig(o.fichier).sites[nom]?.motDePasse;
          if (ancien && ancien !== MOT_DE_PASSE_FICTIF) mdp = ancien;
        } catch {
          /* fichier illisible : on redemande */
        }
      }
      if (!mdp) return refaire("Indiquez le mot de passe FTP.");

      const protocole = valeurs.protocole as Protocole;
      let url = valeurs.url;
      if (url && !/^[a-z]+:\/\//i.test(url)) url = "https://" + url;
      url = url?.replace(/\/+$/, "") || undefined;
      const racine = ("/" + valeurs.racine!.replace(/\\/g, "/").replace(/^\/+|\/+$/g, "")).replace(/^\/$/, "/");
      const site: SiteConfig = {
        nom,
        protocole,
        hote: valeurs.hote,
        port: port ?? (protocole === "sftp" ? 22 : 21),
        utilisateur: valeurs.utilisateur,
        motDePasse: mdp,
        racine,
        url,
      };

      let resume: string;
      try {
        resume = await o.tester(site);
      } catch (e) {
        const msg = masquer(e instanceof Error ? e.message : String(e), [mdp]);
        return refaire(
          `La connexion n'a pas marché :\n${msg}\n\nVérifiez le serveur, l'identifiant et le mot de passe. Si votre offre ne propose pas ce protocole, essayez « FTP » dans les options avancées.`,
        );
      }

      const champs: ChampsSite = { nom, protocole, hote: site.hote, port, utilisateur: site.utilisateur, racine, url };
      await enregistrerSite(o.fichier, champs, mdp);
      fini = true;
      envoyer(200, pageSucces(nom, resume));
      finir({ ok: true, nom, resume });
      setTimeout(() => void fermer(), 1000).unref();
    } catch (e) {
      envoyer(500, page("Erreur", `<div class="erreur">${echapper(masquer(String((e as Error).message), []))}</div>`));
    }
  });

  await new Promise<void>((ok) => serveur.listen(0, "127.0.0.1", ok));
  const url = `http://127.0.0.1:${(serveur.address() as AddressInfo).port}/${jeton}`;

  const minuteur = setTimeout(() => {
    if (!fini) {
      fini = true;
      finir({ ok: false, raison: "Le formulaire a expiré sans être rempli." });
    }
    void fermer();
  }, o.delaiMs ?? 15 * 60_000);
  minuteur.unref();

  let ferme = false;
  async function fermer() {
    if (ferme) return;
    ferme = true;
    clearTimeout(minuteur);
    if (!fini) {
      fini = true;
      finir({ ok: false, raison: "Le formulaire a été fermé." });
    }
    serveur.closeAllConnections?.();
    await new Promise<void>((ok) => serveur.close(() => ok()));
  }

  o.ouvrirNavigateur?.(url);
  return { url, termine, fermer };
}
