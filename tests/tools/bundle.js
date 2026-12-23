// Préprocesseur minimal (node) : produit une version de HOOComposer.js ou HOOPrep.js que run_pjsr accepte,
// pour tester le dialogue sans l'afficher. Gère #include "fichier local", #define
// (constantes) et #undef ; ignore #engine et #feature-*. L'appel final « main(); » est retiré.
// Usage : node tests/tools/bundle.js src/HOOComposer.js tests/build/HOOComposer.bundle.js
"use strict";
const fs = require("fs");
const path = require("path");

const defines = new Map();

function expand(line) {
   for (const [name, value] of defines)
      line = line.replace(new RegExp("\\b" + name + "\\b", "g"), value);
   return line;
}

function processFile(file) {
   const out = [];
   let continuation = false;
   for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
      if (continuation) { continuation = /\\\s*$/.test(line); continue; }
      const m = line.match(/^\s*#(\w[\w-]*)\s*(.*)$/);
      if (!m) { out.push(expand(line)); continue; }
      const [, dir, rest] = m;
      if (dir === "define") {
         const d = rest.match(/^(\w+)\s+(.*?)\s*$/);
         defines.set(d[1], d[2]);
      } else if (dir === "undef") {
         defines.delete(rest.trim());
      } else if (dir === "include" && rest.startsWith("\"")) {
         out.push(...processFile(path.join(path.dirname(file), rest.trim().slice(1, -1))));
      } else if (dir === "include" && rest.includes("ImageSolver.js")) {
         // Bibliothèque de PixInsight, déjà chargée par le connecteur.
      } else if (dir === "engine" || dir.startsWith("feature")) {
         continuation = /\\\s*$/.test(line);
      } else {
         throw new Error("Directive non gérée : #" + dir + " " + rest);
      }
   }
   return out;
}

const [src, dest] = process.argv.slice(2);
const lines = processFile(src);
const last = lines.map((l) => l.trim()).lastIndexOf("main();");
if (last < 0) throw new Error("Appel « main(); » introuvable.");
lines.splice(last, 1);
fs.mkdirSync(path.dirname(dest), { recursive: true });
fs.writeFileSync(dest, lines.join("\n") + "\n");
console.log("Bundle écrit : " + dest + " (" + lines.length + " lignes)");
