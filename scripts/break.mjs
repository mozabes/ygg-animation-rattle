// Breaks the proved crate on purpose, one way at a time, and checks that the prover refuses each.
//   npm run break
import { execFile } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
const HERE = join(import.meta.dirname, "..");
const BREAKS = [
  ["a read past the end", "size <= data.len() - at\n", "size <= data.len()\n"],
  ["a number read without a check", "if fits(data, at, 4) {\n        Some(data[at]", "if fits(data, at, 3) {\n        Some(data[at]"],
  ["an offset that leads to itself", "offset > 0 && fits(data, at, offset)", "fits(data, at, offset)"],
  ["an offset back past the start", "if back <= table {", "if true {"],
  ["a list that is too long", "if fits(data, at + 4, count * (size as usize))", "if fits(data, at + 4, count)"],
  ["tables that are too deep", "self.depth >= DEEPEST", "self.depth > DEEPEST"],
  ["a table that costs nothing", "        self.left -= TABLE;\n", ""],
  ["more memory than is left", "if whole <= self.left {", "if true {"],
];
const work = mkdtempSync(join(tmpdir(), "rattle-breaks-"));
const prove = (folder) => run("npm", ["--prefix", join(HERE, "../ygg-rattle-wasm"), "run", "-s", "prove", "--", folder]).then(() => true, (error) => {
  // Only a proof that fails counts, not a crate that doesn't compile.
  const said = String(error.stdout) + String(error.stderr);
  return { said };
});

let missed = 0;
for (const [i, [name, from, to]] of [["nothing at all", "", ""], ...BREAKS].entries()) {
  const folder = join(work, String(i), "bytes");
  cpSync(join(HERE, "bytes"), folder, { recursive: true });
  const path = join(folder, "src/lib.rt"), source = readFileSync(path, "utf8");
  if (from && source.split(from).length !== 2) throw new Error(`"${name}" isn't in the source exactly once`);
  writeFileSync(path, from ? source.replace(from, () => to) : source);
  const result = await prove(folder);
  const isRight = from ? result !== true : result === true;
  if (!isRight) missed++;
  console.log(isRight ? "ok  " : "FAIL", name, "-", result === true ? "proved" : result.said.trim().split("\n").find((it) => /error|open|goal|fail/i.test(it))?.trim().slice(0, 110));
}
process.exitCode = missed ? 1 : 0;
