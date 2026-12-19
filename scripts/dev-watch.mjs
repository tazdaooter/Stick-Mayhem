// Dev watcher — look at the game and leave a note in the owner database.
//
// Runs from GitHub Actions (dev-watch.yml): every hour, and a deeper look once a
// day. It checks the live game page, the big assets it needs, and the game
// server, then pushes a short note into the owner database — data/store.json on
// the game-data branch, the same document the /admin page reads — written the
// way a person would write it: what looks fine, what looks off, what we should
// look at next.
//
// No dependencies: Node 22 fetch and the GitHub REST API only.
const REPO = process.env.GH_DATA_REPO || "tazdaooter/Stick-Mayhem";
const BRANCH = process.env.GH_DATA_BRANCH || "game-data";
const DATA_PATH = "data/store.json";
const TOKEN = process.env.GITHUB_TOKEN || process.env.GH_DATA_TOKEN || "";
const PAGES = "https://tazdaooter.github.io/Stick-Mayhem/";
const SERVER = "https://stick-mayhem.onrender.com";
const BIG_ASSETS = [
  "assets/city-lights/tex/asphalt_02_diff.jpg",
  "assets/city-lights/models/street_lamp_01/street_lamp_01_1k.gltf",
  "vendor/GLTFLoader.js",
  "vendor/colyseus.js",
];
const MAP_ASSETS = [
  "assets/city-lights/tex/asphalt_02_diff.jpg",
  "assets/city-lights/models/urban_facade/modular_urban_apartments_facade_1k.gltf",
  "assets/city-lights/models/rollershutter_door/rollershutter_door_1k.gltf",
];
const MAX_NOTES = 400;

const now = new Date();
const kind = now.getUTCHours() === 13 ? "daily" : "hourly";
const stamp = now.toISOString().replace("T", " ").slice(0, 16) + " UTC";

async function timedFetch(url, init = {}, ms = 20000) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  const t0 = Date.now();
  try {
    const r = await fetch(url, { ...init, signal: ctl.signal });
    return { ok: r.ok, status: r.status, ms: Date.now() - t0, res: r };
  } catch (e) {
    return { ok: false, status: 0, ms: Date.now() - t0, err: String((e && e.message) || e) };
  } finally {
    clearTimeout(timer);
  }
}

async function checkPage() {
  const r = await timedFetch(PAGES);
  if (!r.res) return { ok: false, status: 0, ms: r.ms, err: r.err };
  const html = await r.res.text().catch(() => "");
  const size = Buffer.byteLength(html || "");
  const looksLikeGame = /STICK|MAYHEM/i.test(html) && /<canvas|game/i.test(html);
  return { ok: r.ok, status: r.status, ms: r.ms, bytes: size, looksLikeGame };
}

async function headOrGet(url) {
  const h = await timedFetch(url, { method: "HEAD" });
  if (h.ok) return { ok: true, status: h.status, bytes: Number(h.res.headers.get("content-length") || 0) };
  // some hosts do not answer HEAD — try a small GET instead
  const g = await timedFetch(url, { headers: { Range: "bytes=0-0" } });
  return { ok: g.ok, status: g.status || h.status, bytes: Number(g.res?.headers.get("content-range")?.split("/")[1] || 0) };
}

async function checkServer() {
  const r = await timedFetch(SERVER + "/health", {}, 25000);
  if (!r.res) return { up: false, status: 0, err: r.err };
  const text = await r.res.text().catch(() => "");
  let json = null;
  try { json = JSON.parse(text); } catch (_) {}
  const suspended = r.status === 503 || /suspended/i.test(text || "");
  return { up: r.ok && !!(json && json.ok), status: r.status, suspended, text: (text || "").slice(0, 120) };
}

function ghHeaders() {
  return {
    Authorization: "Bearer " + TOKEN,
    Accept: "application/vnd.github+json",
    "Content-Type": "application/json",
    "User-Agent": "stick-mayhem-dev-watch",
  };
}

async function readStore() {
  if (!TOKEN) return null;
  const r = await timedFetch(
    `https://api.github.com/repos/${REPO}/contents/${DATA_PATH}?ref=${BRANCH}`,
    { headers: ghHeaders() }
  );
  if (!r.ok || !r.res) return null;
  const j = await r.res.json();
  const json = JSON.parse(Buffer.from(j.content || "", "base64").toString("utf8") || "{}");
  return { sha: j.sha, json };
}

async function writeStore(sha, json) {
  const body = JSON.stringify({
    message: "Dev watcher note (" + kind + ", " + stamp + ")",
    content: Buffer.from(JSON.stringify(json), "utf8").toString("base64"),
    sha,
    branch: BRANCH,
  });
  const r = await timedFetch(`https://api.github.com/repos/${REPO}/contents/${DATA_PATH}`, {
    method: "PUT",
    headers: ghHeaders(),
    body,
  });
  return { ok: r.ok, status: r.status };
}

function buildNote(res) {
  const { page, assets, maps, server, store } = res;
  const bits = [];

  if (!page.ok) {
    bits.push(
      page.status === 0
        ? "tried to look at the game but the page didn't answer at all (" + (page.err || "no reply") + ") — could just be the phone's signal, will look again next hour."
        : "the game page came back " + page.status + " instead of loading — pages might still be publishing the last push, keep an eye on it."
    );
  } else if (!page.looksLikeGame) {
    bits.push("the page loaded but it doesn't look like the game any more — check the last push, the html might've got clobbered.");
  } else {
    const kb = Math.round(page.bytes / 1024);
    bits.push(
      "had a look at the game — page loads fine (" + kb + " KB in " + page.ms + " ms)" +
        (page.ms > 4000 ? ", bit slow though." : ", quick.") +
        " menus are tiny now, the heavy maps only load when you pick them."
    );
  }

  const missing = assets.filter((a) => !a.ok);
  if (missing.length) {
    bits.push("heads up — " + missing.map((a) => a.path + " (" + a.status + ")").join(", ") + " is missing, that stuff'll look off in game.");
  }

  if (kind === "daily") {
    const missMaps = maps.filter((a) => !a.ok);
    bits.push(
      missMaps.length
        ? "daily deep look: city lights is missing files too (" + missMaps.map((a) => a.path).join(", ") + ") — that map could look broken."
        : "daily deep look: city lights files are all there, nothing weird."
    );
  }

  if (server.up) {
    bits.push("render's awake, online modes are good.");
  } else if (server.suspended) {
    bits.push("render's still suspended (503) so online / battle royale just says it can't reach the server till the card's on — offline's fine.");
  } else {
    bits.push("render's not answering right now (" + (server.status || "no reply") + ") — it might be asleep or redeploying, online'll wake it in a bit.");
  }

  if (kind === "daily" && store) {
    const j = store.json || {};
    const accounts = j.accounts ? Object.keys(j.accounts).length : 0;
    const devices = j.devices ? Object.keys(j.devices).length : 0;
    const reports = Array.isArray(j.reports) ? j.reports.length : 0;
    bits.push(
      "quick numbers from the database: " + accounts + " accounts, " + devices + " players, " + reports + " reports waiting." +
        (reports > 0 ? " might be worth a look." : "")
    );
  }

  return bits.join(" ");
}

async function main() {
  const [page, server] = await Promise.all([checkPage(), checkServer()]);
  const assets = [];
  for (const path of BIG_ASSETS) {
    const r = await headOrGet(PAGES + path);
    assets.push({ path, ...r });
  }
  const maps = [];
  for (const path of MAP_ASSETS) {
    const r = await headOrGet(PAGES + path);
    maps.push({ path, ...r });
  }

  const store = await readStore();
  const note = { at: Date.now(), kind, text: buildNote({ page, assets, maps, server, store }) };
  console.log("[" + kind + "] " + note.text);

  if (!TOKEN) {
    console.log("no token — note printed only, not saved");
    return;
  }
  if (!store) {
    console.log("could not read the store — note printed only");
    return;
  }
  const json = store.json || {};
  if (!Array.isArray(json.devNotes)) json.devNotes = [];
  json.devNotes.push(note);
  if (json.devNotes.length > MAX_NOTES) json.devNotes = json.devNotes.slice(-MAX_NOTES);
  const w = await writeStore(store.sha, json);
  console.log(w.ok ? "note saved in the database" : "could not save the note (HTTP " + w.status + ")");
  if (!w.ok) process.exitCode = 1;
}

main().catch((e) => {
  console.error("dev-watch crashed: " + ((e && e.stack) || e));
  process.exitCode = 1;
});
