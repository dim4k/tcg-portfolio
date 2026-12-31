// Checks what the site keeps in sync by hand, since nothing is built. Run it from anywhere:
//     node tools/check.mjs
// It writes nothing: it says what is wrong, and what to put instead.
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, posix } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { gzipSync } from "node:zlib";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
// Browsers read a page with its line ends as LF, whatever the checkout has.
const read = (path) => readFileSync(join(ROOT, path), "utf8").replace(/\r\n/g, "\n");

// Ceilings (KB), a little above the weights when they were set. Text is counted gzipped.
const BUDGET = { js: 105, css: 34, html: 18, avif: 80 };

const problems = [];
const fail = (text) => problems.push(text);
const html = read("index.html");

/* ---------- Module graph and preloads ---------- */

const modules = new Set();
const follow = (path) => {
    if (modules.has(path)) return;
    modules.add(path);
    for (const [, target] of read(path).matchAll(/^(?:import|export)\b[^;]*?["'](\.[^"']+)["'];/gm)) {
        follow(posix.join(posix.dirname(path), target));
    }
};
follow("public/js/main.js");

const preloaded = [...html.matchAll(/<link rel="modulepreload" href="([^"]+)"/g)].map((m) => m[1]);
for (const path of modules) if (!preloaded.includes(path)) fail(`index.html: no modulepreload for ${path}`);
for (const path of preloaded) if (!modules.has(path)) fail(`index.html: modulepreload of ${path}, which nothing imports`);

/* ---------- Cards, their pictures, and the bootstrap script ---------- */

// The modules expect a page: just enough of one to print the cards.
globalThis.window = globalThis;
globalThis.document = { documentElement: { lang: "en" } };
globalThis.matchMedia = () => ({ matches: false });
const load = (path) => import(pathToFileURL(join(ROOT, path)));
const { CONFIG } = await load("public/js/config.js");
const { setCards } = await load("public/js/modules/card-renderer.js");
const { EN } = await load("public/js/locales/en.js");
const { FR } = await load("public/js/locales/fr.js");

const literal = (name) => {
    const source = html.match(new RegExp(`var ${name} = ([\\[{][^;]*?[\\]}]);`))?.[1];
    if (!source) fail(`index.html: no ${name} in the bootstrap script`);
    return source ? new Function(`return ${source}`)() : {};
};
const pictures = literal("PICTURES");
const listed = literal("SETS");
const expected = {};
const images = new Set();
for (const set of CONFIG.SETS) {
    const cards = setCards(set);
    cards.forEach((card) => card.image && images.add(card.image));
    if (set.secret) continue;
    const name = (card) => card.image.replace(/^public\/img\//, "").replace(/\.jpe?g$/, "");
    expected[set.id] = name(cards[0]);
    cards.forEach((card) => card.image && (expected[card.slug] = name(card)));
}
const regular = CONFIG.SETS.filter((set) => !set.secret).map((set) => set.id);
if (String(listed) !== String(regular)) fail(`index.html: SETS should be ${JSON.stringify(regular)}`);
for (const key of new Set([...Object.keys(expected), ...Object.keys(pictures)])) {
    if (pictures[key] !== expected[key]) {
        fail(`index.html: PICTURES["${key}"] is ${pictures[key]}, should be ${expected[key]}`);
    }
}
for (const image of images) {
    for (const path of [image, image.replace(/\.jpe?g$/, ".avif"), image.replace(/\.jpe?g$/, ".webp")]) {
        if (!existsSync(join(ROOT, path))) fail(`Missing picture ${path}`);
    }
}

/* ---------- Texts ---------- */

// What shows before the app runs, in French: the same words as the locale.
for (const [, key, text] of html.matchAll(/data-i18n="([^"]+)" data-fr="([^"]*)"/g)) {
    if (FR.ui[key] !== text) fail(`index.html: data-fr of ${key} should be "${FR.ui[key]}"`);
}
for (const key of Object.keys(EN.ui)) if (!(key in FR.ui)) fail(`fr.js: no "${key}"`);
for (const key of Object.keys(FR.ui)) if (!(key in EN.ui)) fail(`en.js: no "${key}"`);
for (const [, key] of html.matchAll(/data-i18n(?:-label)?="([^"]+)"/g)) {
    if (!(key in EN.ui)) fail(`index.html: unknown text "${key}"`);
}

/* ---------- Content-Security-Policy ---------- */

const policy = html.match(/http-equiv="Content-Security-Policy"\s+content="([^"]+)"/)?.[1] ?? "";
const hashes = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(
    ([, code]) => `'sha256-${createHash("sha256").update(code).digest("base64")}'`
);
const allowed = policy.match(/'sha256-[^']+'/g) ?? [];
if (String(allowed) !== String(hashes)) {
    fail(`index.html: the Content-Security-Policy should hold, in this order:\n    ${hashes.join(" ")}`);
}

/* ---------- Weight ---------- */

const files = (dir, extension) =>
    readdirSync(join(ROOT, dir), { recursive: true })
        .map((name) => posix.join(dir, name.replaceAll("\\", "/")))
        .filter((name) => name.endsWith(extension));
const zipped = (paths) => paths.reduce((n, path) => n + gzipSync(read(path), { level: 9 }).length, 0) / 1024;
const heaviest = files("public/img", ".avif")
    .map((path) => [statSync(join(ROOT, path)).size / 1024, path])
    .sort((a, b) => b[0] - a[0])[0];
const weights = {
    js: zipped(files("public/js", ".js")),
    css: zipped(files("public/css", ".css")),
    html: zipped(["index.html"]),
    avif: heaviest[0],
};
for (const [kind, weight] of Object.entries(weights)) {
    if (weight > BUDGET[kind]) {
        const what = kind === "avif" ? heaviest[1] : `${kind} (gzipped)`;
        fail(`${what} weighs ${weight.toFixed(1)} KB, over its budget of ${BUDGET[kind]} KB`);
    }
}

/* ---------- */

const summary = Object.entries(weights).map(([kind, weight]) => `${kind} ${weight.toFixed(1)} KB`);
console.log(`${modules.size} modules, ${images.size} pictures, ${summary.join(", ")}`);
if (problems.length) {
    console.error(problems.map((text) => `- ${text}`).join("\n"));
    process.exit(1);
}
console.log("All good.");
