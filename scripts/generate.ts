// Writes app/src/format.rt from ygg-animation's schema: a struct for each table, and what reads it.
// `flatc` can't write Rattle. The names and defaults are those that `flatc --rust --gen-object-api`
// gives, so that code can move between the Rust runtime and this one.
//   npm run generate            writes it
//   npm run generate -- --check fails if it is out of date
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const HERE = join(import.meta.dirname, "..");
const SCHEMA = join(HERE, "../ygg-animation/schema/animation.fbs");
const OUTPUT = join(HERE, "app/src/format.rt");

type Field = { name: string; type: string; initial?: string };
type Kind = { kind: "table" | "struct"; name: string; fields: Field[] } | { kind: "enum"; name: string; base: string; members: [string, number][] } | { kind: "union"; name: string; members: string[] };

const text = readFileSync(SCHEMA, "utf8").replace(/\/\/.*$/gm, "");
const kinds: Kind[] = [];
for (const [, kind, name, base, body] of text.matchAll(/\b(table|struct|enum|union)\s+(\w+)\s*(?::\s*(\w+)\s*)?\{([^}]*)\}/g)) {
  if (kind === "enum") {
    let next = 0;
    const members = body.split(",").map((it) => it.trim()).filter(Boolean).map((it): [string, number] => {
      const [member, value] = it.split("=").map((part) => part.trim());
      const number = value === undefined ? next : Number(value);
      next = number + 1;
      return [member, number];
    });
    kinds.push({ kind, name, base, members });
  } else if (kind === "union") {
    kinds.push({ kind, name, members: body.split(",").map((it) => it.trim()).filter(Boolean) });
  } else {
    const fields = body.split(";").map((it) => it.trim()).filter(Boolean).map((it) => {
      const [, field, type, initial] = it.match(/^(\w+)\s*:\s*([\w\[\]]+)\s*(?:=\s*([\w.+-]+))?$/) ?? (() => { throw new Error(`can't read the field ${it}`); })();
      return { name: field, type, initial };
    });
    kinds.push({ kind: kind as "table" | "struct", name, fields });
  }
}
const known = new Map(kinds.map((it) => [it.name, it]));
const NUMBERS: Record<string, [string, number]> = {
  float: ["f32", 4], int: ["i32", 4], uint: ["u32", 4], short: ["i16", 2], ushort: ["u16", 2], byte: ["i8", 1], ubyte: ["u8", 1], bool: ["bool", 1],
};
const find = (name: string) => known.get(name) ?? (() => { throw new Error(`the schema has no ${name}`); })();
const snake = (name: string) => name.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase();
const camel = (name: string) => name.replace(/_(\w)/g, (_, letter: string) => letter.toUpperCase());
/** What can have keyframes, and so can be driven from outside. */
const VALUES = ["ScalarValue", "VectorValue", "ColorValue", "PathValue"];
const drivable = (name: string) => {
  const it = known.get(name);
  return it?.kind === "table" ? it.fields.filter((field) => VALUES.includes(field.type)) : [];
};
const sizeOf = (name: string): number => {
  const it = find(name);
  if (it.kind !== "struct") throw new Error(`${name} has no fixed size`);
  return it.fields.reduce((sum, field) => {
    if (field.type !== "float") throw new Error(`${name}.${field.name} isn't a float, so its place needs working out`);
    return sum + 4;
  }, 0);
};

/** A field's type, its default, and what reads it. */
function shape({ name, type, initial }: Field, slot: number): { type: string; initial: string; read: string } {
  if (type === "string") return { type: "Option<String>", initial: "None", read: `r.text(t, ${slot})` };
  const item = type.match(/^\[(\w+)\]$/)?.[1];
  if (item) {
    if (NUMBERS[item]) return { type: `Option<Vec<${NUMBERS[item][0]}>>`, initial: "None", read: `r.${NUMBERS[item][0]}s(t, ${slot})` };
    const it = find(item);
    if (it.kind === "table") return { type: `Option<Vec<${item}T>>`, initial: "None", read: `r.tables(t, ${slot}, ${snake(item)})` };
    if (it.kind === "struct") return { type: `Option<Vec<${item}T>>`, initial: "None", read: `r.structs(t, ${slot}, ${sizeOf(item)}, ${snake(item)})` };
    if (it.kind === "enum" && it.base === "ubyte") return { type: `Option<Vec<${item}>>`, initial: "None", read: `r.u8s(t, ${slot}).map(|all| all.into_iter().map(${item}).collect())` };
    throw new Error(`no list of ${item} yet`);
  }
  if (NUMBERS[type]) {
    const [rust] = NUMBERS[type];
    const value = initial ?? (type === "bool" ? "false" : "0");
    const initialText = type === "float" ? (value.includes(".") ? value : `${value}.0`) : value;
    return { type: rust, initial: initialText, read: `r.${rust}(t, ${slot}, ${initialText})` };
  }
  const it = find(type);
  if (it.kind === "enum") {
    const value = initial === undefined ? 0 : it.members.find(([member]) => member === initial)![1];
    return { type, initial: `${type}(${value})`, read: `${type}(r.${NUMBERS[it.base][0]}(t, ${slot}, ${value}))` };
  }
  if (it.kind === "union") return { type: `${type}T`, initial: `${type}T::NONE`, read: `${snake(type)}(r, t, ${slot})` };
  if (it.kind === "struct") return { type: `Option<${type}T>`, initial: "None", read: `r.field(t, ${slot}, ${sizeOf(type)}).map(|at| ${snake(type)}(r, at))` };
  return { type: `Option<Box<${type}T>>`, initial: "None", read: `r.table(t, ${slot}).map(|at| Box::new(${snake(type)}(r, at)))` };
}

const out: string[] = [
  "//! Made by scripts/generate.ts from ygg-animation's schema/animation.fbs. Don't change it by hand.",
  "", "use crate::read::{Collect, Reader};", "",
];
for (const it of kinds) {
  if (it.kind === "enum") {
    const base = NUMBERS[it.base][0];
    out.push(`#[derive(Clone, Copy, PartialEq)]\npub struct ${it.name}(pub ${base});\n`, `impl ${it.name} {`);
    for (const [member, value] of it.members) out.push(`    pub const ${member}: ${it.name} = ${it.name}(${value});`);
    out.push("}\n", `impl std::fmt::Debug for ${it.name} {`, "    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {", "        match self.0 {");
    for (const [member, value] of it.members) out.push(`            ${value} => f.write_str("${member}"),`);
    out.push(`            other => write!(f, "<UNKNOWN {other:?}>"),`, "        }", "    }", "}\n");
  } else if (it.kind === "union") {
    out.push(`#[derive(Clone, Debug, PartialEq)]\npub enum ${it.name}T {`, "    NONE,", ...it.members.map((member) => `    ${member}(Box<${member}T>),`), "}\n");
    if (it.name === "ShapeItem") {
      const own = it.members.filter((member) => drivable(member).length);
      out.push("impl ShapeItemT {", "    pub fn property(&self, name: &str) -> Option<usize> {", "        match self {",
        ...own.map((member) => `            ShapeItemT::${member}(it) => it.property(name),`), "            _ => None,", "        }", "    }", "}\n");
    }
    out.push(`fn ${snake(it.name)}(r: &mut Reader, t: usize, slot: u16) -> ${it.name}T {`);
    out.push("    let kind = r.u8(t, slot, 0);", `    if kind == 0 {\n        return ${it.name}T::NONE;\n    }`, `    let Some(at) = r.table(t, slot + 1) else { return ${it.name}T::NONE };`, "    match kind {");
    it.members.forEach((member, i) => out.push(`        ${i + 1} => ${it.name}T::${member}(Box::new(${snake(member)}(r, at))),`));
    out.push(`        _ => ${it.name}T::NONE,`, "    }", "}\n");
  } else if (it.kind === "struct") {
    out.push(`#[derive(Clone, Debug, Default, PartialEq)]\npub struct ${it.name}T {`, ...it.fields.map((field) => `    pub ${field.name}: f32,`), "}\n");
    out.push(`fn ${snake(it.name)}(r: &mut Reader, at: usize) -> ${it.name}T {`, `    ${it.name}T {`, ...it.fields.map((field, i) => `        ${field.name}: r.f32_at(at + ${4 * i}),`), "    }", "}\n");
  } else {
    let slot = 0;
    const fields = it.fields.map((field) => {
      const made = { name: field.name, ...shape(field, slot) };
      slot += known.get(field.type)?.kind === "union" ? 2 : 1;
      return made;
    });
    out.push(`#[derive(Clone, Debug, PartialEq)]\npub struct ${it.name}T {`, ...fields.map((field) => `    pub ${field.name}: ${field.type},`), "}\n");
    out.push(`impl Default for ${it.name}T {`, "    fn default() -> Self {", `        ${it.name}T {`, ...fields.map((field) => `            ${field.name}: ${field.initial},`), "        }", "    }", "}\n");
    const driven = drivable(it.name);
    if (driven.length) {
      out.push(`impl ${it.name}T {`, "    /// Where a property is in memory, by its name in the TypeScript player.", "    pub fn property(&self, name: &str) -> Option<usize> {", "        match name {",
        ...driven.map((field) => `            "${camel(field.name)}" => Some(&raw const self.${field.name} as usize),`), "            _ => None,", "        }", "    }", "}\n");
    }
    const unused = fields.length ? "" : "_";
    out.push(`pub fn ${snake(it.name)}(r: &mut Reader, ${unused}t: usize) -> ${it.name}T {`, `    if !r.enter() {\n        return ${it.name}T::default();\n    }`);
    out.push(`    let made = ${it.name}T {`, ...fields.map((field) => `        ${field.name}: ${field.read},`), "    };", "    r.leave();", "    made", "}\n");
  }
}

const made = out.join("\n");
if (process.argv.includes("--check")) {
  if (readFileSync(OUTPUT, "utf8") !== made) {
    console.error("app/src/format.rt is out of date: run npm run generate");
    process.exit(1);
  }
} else {
  writeFileSync(OUTPUT, made);
  console.log(`${OUTPUT}: ${kinds.length} types`);
}
