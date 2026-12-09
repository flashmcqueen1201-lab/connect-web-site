import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
// @ts-ignore — ftp-srv n'a pas de types compatibles NodeNext
import FtpSrvModule from "ftp-srv";
import type { SiteConfig } from "../src/config.ts";

const FtpSrv = (FtpSrvModule as any).FtpSrv ?? (FtpSrvModule as any).default ?? FtpSrvModule;

async function portLibre(): Promise<number> {
  return new Promise((ok) => {
    const s = net.createServer();
    s.listen(0, "127.0.0.1", () => {
      const p = (s.address() as net.AddressInfo).port;
      s.close(() => ok(p));
    });
  });
}

/** Démarre un serveur FTP local. Les fichiers sont dans `dossier` ; la racine du site est /www. */
export async function demarrerFtp() {
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), "cws-ftp-"));
  fs.mkdirSync(path.join(dossier, "www"));
  const port = await portLibre();
  const pasv = await portLibre();
  const serveur = new FtpSrv({
    url: `ftp://127.0.0.1:${port}`,
    pasv_url: "127.0.0.1",
    pasv_min: pasv,
    pasv_max: pasv + 50,
    anonymous: false,
    greeting: "test",
    log: { trace() {}, debug() {}, info() {}, warn() {}, error() {}, child() { return this; } },
  });
  serveur.on("login", ({ username, password }: any, resolve: any, reject: any) => {
    if (username === "test" && password === "secret-du-test") resolve({ root: dossier });
    else reject(new Error("Identifiants invalides"));
  });
  await serveur.listen();
  const site: SiteConfig = {
    nom: "local",
    protocole: "ftp",
    hote: "127.0.0.1",
    port,
    utilisateur: "test",
    motDePasse: "secret-du-test",
    racine: "/www",
  };
  return { dossier, site, arreter: () => serveur.close() };
}
