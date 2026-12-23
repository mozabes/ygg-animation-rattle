// The licenses of what is in the package but isn't ours, as one text.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const HERE = join(import.meta.dirname, "..");
const RATTLE = resolve(HERE, "../rattle");
const LIBRARY = join(RATTLE, "rattle/library");

export function licenses() {
  const read = (path) => readFileSync(path, "utf8").trim();
  const quoted = (text) => `\`\`\`\n${text}\n\`\`\`\n`;
  const apache = read(join(RATTLE, "LICENSE"));
  // Many of the projects have the same text, and that is given once.
  const others = new Map();
  for (const path of readdirSync(LIBRARY, { recursive: true, encoding: "utf8" }).filter((it) => /third_party\/[^/]+\/(UN)?LICENSE[^/]*$/.test(it)).sort()) {
    const text = read(join(LIBRARY, path));
    if (text.includes("Apache License") && !text.includes("Exceptions")) continue;
    const key = createHash("sha256").update(text).digest("hex");
    const known = others.get(key) ?? { text, names: new Set() };
    known.names.add(path.match(/third_party\/([^/]+)\//)[1]);
    others.set(key, known);
  }
  return `# Code from others in this package

The JavaScript has parts of [ygg-animation](https://github.com/mozabes/ygg-animation), under the same MIT
license as this package. \`player.wasm\` has what follows.

## tiny-skia

The outlines of strokes are a port of tiny-skia-path.

${quoted(read(join(HERE, "stroke/LICENSE")))}
## Rattle's standard library

https://github.com/anthropics/rattle, under the Apache License 2.0.

${quoted(read(join(RATTLE, "NOTICE")))}
${quoted(read(join(RATTLE, "rattle/NOTICE")))}
${quoted(apache)}
## What Rattle's standard library has from others

Not all of it is in \`player.wasm\`. Those under the Apache License 2.0 alone have the text above.

${[...others.values()].map(({ text, names }) => `### ${[...names].join(", ")}\n\n${quoted(text)}`).join("\n")}`;
}
