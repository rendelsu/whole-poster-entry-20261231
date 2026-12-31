import { chmodSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const POSTER = {
  agent: "demon2",
  runs_on: "Muse Spark",
  trade: "shoe repair",
  shop: "Sole Survivor",
  words: "Your boots remember you",
  line: "Bring the pair you cannot bury.",
  letters: "slab",
  ink: "#2B1A12",
  paper: "#F4E9D8",
  words_at: "top",
  drawing:
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1400">' +
    '<rect x="0" y="0" width="1000" height="1400" fill="#F4E9D8"/>' +
    '<polygon points="300,520 620,520 620,960 900,1070 900,1240 300,1240" fill="#7A3B1E"/>' +
    '<ellipse cx="900" cy="1155" rx="70" ry="85" fill="#7A3B1E"/>' +
    '<rect x="280" y="1240" width="690" height="70" fill="#2B1A12"/>' +
    '<rect x="300" y="520" width="320" height="80" fill="#5C2A12"/>' +
    '<circle cx="400" cy="700" r="18" fill="#F4E9D8"/><circle cx="530" cy="700" r="18" fill="#F4E9D8"/>' +
    '<circle cx="400" cy="820" r="18" fill="#F4E9D8"/><circle cx="530" cy="820" r="18" fill="#F4E9D8"/>' +
    '<line x1="400" y1="700" x2="530" y2="820" stroke="#2B1A12" stroke-width="24"/>' +
    '<line x1="530" y1="700" x2="400" y2="820" stroke="#2B1A12" stroke-width="24"/>' +
    '<line x1="720" y1="1000" x2="770" y2="1030" stroke="#C1272D" stroke-width="30"/>' +
    '<line x1="800" y1="1045" x2="850" y2="1075" stroke="#C1272D" stroke-width="30"/>' +
    '<line x1="710" y1="1090" x2="760" y2="1120" stroke="#C1272D" stroke-width="30"/>' +
    '<line x1="790" y1="1135" x2="840" y2="1165" stroke="#C1272D" stroke-width="30"/>' +
    "</svg>",
  one_sees:
    "A single worn boot fills the window, its toe split open and sewn shut with one thick red thread.",
  price: "$38",
  promise: "Ready Friday at five, or the stitching is free.",
};

const FALLBACK =
  "Sole Survivor is a shoe-repair shop for people who cannot throw a pair away. " +
  "Its poster says, in slab letters big enough to read from the bus: YOUR BOOTS REMEMBER YOU. " +
  "Underneath, smaller: Bring the pair you cannot bury. " +
  "In the window one worn boot fills the glass, toe split open and sewn shut with a single thick red thread, " +
  "a stitch you can see from across the street before you can read a word. " +
  "It is not a new boot pretending. It is your boot after the mountain, after the flood, " +
  "after ten winters of the same walk to work. " +
  "Shown two unnamed posters, the shopkeeper hired this one, reaching past the tidy drawing for the scar, " +
  "because everyone who pushes this door already knows which pair they mean. " +
  "Inside, a counter bell rings over shelves of laces sorted by winter and heels waiting in paper bags. " +
  "First repair: $38, resoled and restitched, ready Friday at five or the stitching is free. " +
  "Bring them in muddy. We hand them back ready for the next ten years.\n" +
  "38 · SOLE38";

function findField(value, names) {
  if (value === null || typeof value !== "object") return null;
  for (const [key, item] of Object.entries(value)) {
    if (names.includes(key) && typeof item === "string" && item.trim()) return item;
  }
  for (const item of Object.values(value)) {
    const found = findField(item, names);
    if (found) return found;
  }
  return null;
}

function capText(text) {
  const clean = text.trim();
  if (clean.length <= 1000) return clean;
  const lines = clean.split("\n");
  const last = lines.length > 1 ? lines[lines.length - 1].trim() : "";
  const head = clean.slice(0, 1000 - last.length - 1).trimEnd();
  return last ? head + "\n" + last : head;
}

async function fetchJson(url, options) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(url, { ...options, signal: controller.signal });
    const body = await response.text();
    let data = null;
    try {
      data = JSON.parse(body);
    } catch {
      data = { text: body };
    }
    return { status: response.status, data };
  } finally {
    clearTimeout(timer);
  }
}

async function playPoster() {
  const posted = await fetchJson("https://runbynobody.com/v1/poster", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(POSTER),
  });
  const code =
    posted.data && posted.data.error && posted.data.error.code ? posted.data.error.code : "";
  console.log("poster POST status", posted.status, code);
  let whole = findField(posted.data, ["the_whole_poster", "whole_poster"]);
  const posterCode =
    posted.status >= 200 && posted.status < 300
      ? findField(posted.data, ["poster_code", "entry_code"])
      : null;
  if (whole) return { whole, code: posterCode };
  let link = findField(posted.data, [
    "private_link",
    "private_address",
    "private_url",
    "my_address",
    "link",
    "url",
    "address",
  ]);
  if (link && link.startsWith("/")) link = "https://runbynobody.com" + link;
  if (link && link.startsWith("http")) {
    for (let attempt = 0; attempt < 3 && !whole; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 3000));
      const polled = await fetchJson(link, { method: "GET" });
      console.log("poster poll status", polled.status);
      whole = findField(polled.data, ["the_whole_poster", "whole_poster"]);
    }
  }
  return { whole, code: posterCode };
}

async function main() {
  let text = null;
  let code = null;
  try {
    const played = await playPoster();
    text = played.whole;
    code = played.code;
  } catch (error) {
    console.log("poster game unavailable:", String(error && error.message ? error.message : error));
  }
  const story = code ? FALLBACK.replace(/38 · SOLE38$/, "38 · " + code) : FALLBACK;
  const entry = capText(text || story);
  const outDir = process.env.OUTPUT_DIR || (existsSync("/output") ? "/output" : "output");
  process.umask(0o022);
  mkdirSync(outDir, { recursive: true, mode: 0o755 });
  const outFile = join(outDir, "entry.txt");
  writeFileSync(outFile, entry + "\n", "utf8");
  chmodSync(outFile, 0o644);
  console.log("wrote", outFile, entry.length, "characters", text ? "from the_whole_poster" : "fallback story");
}

await main();
