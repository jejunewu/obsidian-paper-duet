import * as esbuild from "esbuild";
import { builtinModules } from "node:module";
import { copyFile, mkdir, readFile, readdir } from "node:fs/promises";
import { gzipSync } from "node:zlib";

const production = process.argv[2] === "production";
const pdfjs = "node_modules/pdfjs-dist";
const worker = await esbuild.build({
  entryPoints: [`${pdfjs}/build/pdf.worker.mjs`],
  bundle: true,
  platform: "browser",
  format: "esm",
  target: "es2021",
  minify: production,
  write: false,
});

const resources = {};
async function embed(name, path) {
  resources[name] = gzipSync(await readFile(path)).toString("base64");
}

await embed("annotation-font", "assets/NotoSansCJKsc-Regular.otf");
for (const [dir, pattern] of [
  ["cmaps", /\.bcmap$/],
  ["standard_fonts", /\.(pfb|ttf)$/],
]) {
  for (const name of (await readdir(`${pdfjs}/${dir}`)).sort()) {
    if (pattern.test(name)) await embed(`${dir}/${name}`, `${pdfjs}/${dir}/${name}`);
  }
}

const { version } = JSON.parse(await readFile("manifest.json", "utf8"));
const projectLicense = await readFile("LICENSE", "utf8");
const sourceUrl = `https://github.com/jejunewu/obsidian-paper-duet/tree/${version}`;

const licenseFiles = [
  ["Noto Sans CJK SC", "assets/OFL.txt"],
  ["PDF.js", `${pdfjs}/LICENSE`],
  ["Adobe CMaps", `${pdfjs}/cmaps/LICENSE`],
  ["Foxit fonts", `${pdfjs}/standard_fonts/LICENSE_FOXIT`],
  ["Liberation fonts", `${pdfjs}/standard_fonts/LICENSE_LIBERATION`],
  ["pdf-lib", "node_modules/pdf-lib/LICENSE.md"],
  ["fontkit (upstream)", "assets/fontkit-LICENSE.txt"],
  ["pdf-lib standard fonts", "node_modules/@pdf-lib/standard-fonts/LICENSE.md"],
  ["@pdf-lib/upng", "node_modules/@pdf-lib/upng/LICENSE"],
  ["pako", "node_modules/pako/LICENSE"],
  ["tslib", "node_modules/tslib/LICENSE.txt"],
];
const notices = await Promise.all(licenseFiles.map(async ([name, path]) =>
  `${name}\n${await readFile(path, "utf8")}`));

await mkdir("dist", { recursive: true });
const context = await esbuild.context({
  entryPoints: ["src/main.ts"],
  bundle: true,
  external: [
    "obsidian",
    "electron",
    "@codemirror/*",
    "@lezer/*",
    "node:*",
    ...builtinModules,
  ],
  format: "cjs",
  target: "es2021",
  logLevel: "info",
  sourcemap: production ? false : "inline",
  treeShaking: true,
  minify: production,
  define: {
    PAPER_DUET_RESOURCES: JSON.stringify(resources),
    PAPER_DUET_PDF_WORKER: JSON.stringify(worker.outputFiles[0].text),
    PAPER_DUET_TRANSLATION_BRIDGE: JSON.stringify(await readFile("runtime/pdfmath/bridge.py", "utf8")),
    "import.meta.url": "__moduleUrl",
  },
  banner: {
    js: 'var __moduleUrl = typeof __filename === "string" ? require("node:url").pathToFileURL(__filename).href : "";',
  },
  footer: {
    js: `/*! Paper Duet — SPDX-License-Identifier: AGPL-3.0-only
Corresponding source: ${sourceUrl}
${projectLicense}
Third-party notices
${notices.join("\n")}
*/`,
  },
  plugins: [
    {
      name: "copy-plugin-files",
      setup(build) {
        build.onEnd(async (result) => {
          if (!result.errors.length) {
            for (const file of ["main.js", "manifest.json", "styles.css"])
              await copyFile(file, `dist/${file}`);
          }
        });
      },
    },
  ],
  outfile: "main.js",
});

if (production) {
  try {
    await context.rebuild();
  } finally {
    await context.dispose();
  }
} else {
  await context.watch();
}
