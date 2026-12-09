import { build } from "esbuild";
import fs from "node:fs";

// ssh2-sftp-client lit son propre package.json au démarrage : on fige la version dans le paquet,
// pour que dist/index.mjs fonctionne seul, sans node_modules.
const figerVersionSftp = {
  name: "figer-version-sftp",
  setup(b) {
    b.onLoad({ filter: /ssh2-sftp-client[\\/]src[\\/]index\.js$/ }, async (args) => {
      const pkg = new URL("./node_modules/ssh2-sftp-client/package.json", import.meta.url);
      const { version } = JSON.parse(fs.readFileSync(pkg, "utf8"));
      const code = fs.readFileSync(args.path, "utf8");
      const remplace = code.replace(
        /JSON\.parse\(\s*fs\.readFileSync\([\s\S]*?package\.json[\s\S]*?\);/,
        JSON.stringify({ version }) + ";",
      );
      if (remplace === code) throw new Error("figer-version-sftp : motif introuvable, vérifier ssh2-sftp-client");
      return { contents: remplace, loader: "js" };
    });
  },
};

await build({
  entryPoints: ["src/index.ts"],
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  outfile: "dist/index.mjs",
  external: ["cpu-features", "*.node"],
  legalComments: "none",
  banner: {
    js: [
      "import { createRequire as __cwsCreateRequire } from 'module';",
      "const require = __cwsCreateRequire(import.meta.url);",
      "import { fileURLToPath as __cwsFileURLToPath } from 'url';",
      "import { dirname as __cwsDirname } from 'path';",
      "const __filename = __cwsFileURLToPath(import.meta.url);",
      "const __dirname = __cwsDirname(__filename);",
    ].join("\n"),
  },
  plugins: [figerVersionSftp],
  logLevel: "warning",
});
console.log("dist/index.mjs construit");
