// Stick Mayhem accounts, devices, reports and bans.
//
// The data is one JSON document, kept in the first place that answers:
//   1. A disk file on the server's own volume (DATA_DIR, default /data):
//      the volume is mounted at /data and keeps store.json across every deploy,
//      restart and update. This is the store the game uses.
//   2. GitHub: a data branch of the game's own repository (needs GH_DATA_TOKEN)
//      GH_DATA_TOKEN   fine-grained token, repo Stick Mayhem, Contents: read + write
//      GH_DATA_REPO    owner/repo (default tazdaooter/Stick-Mayhem)
//      GH_DATA_BRANCH  branch holding the data (default game-data)
//   3. jsonblob.com: a free document with no account to sign up for. Its id is
//      picked up on the first boot and kept below (JSONBLOB_ID replaces it).
// With none of these the accounts still work for the life of the process (memory
// only), so the game never depends on the store being reachable.
//   ADMIN_KEY       passcode for /admin (optional; when it is unset the
//                   owner's built-in passcode is checked by its hash)
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const TOKEN = process.env.GH_DATA_TOKEN || "";
const REPO = process.env.GH_DATA_REPO || "tazdaooter/Stick-Mayhem";
const BRANCH = process.env.GH_DATA_BRANCH || "game-data";
const DATA_PATH = "data/store.json";
const DATA_DIR = process.env.DATA_DIR || "/data";
const DATA_FILE = process.env.DATA_FILE || path.join(DATA_DIR, "store.json");
const ADMIN_KEY = process.env.ADMIN_KEY || "";
// The owner's built-in admin passcode, kept as a SHA-256 hash so the passcode
// itself is not written in this public repository. ADMIN_KEY, when set in the
// server environment, replaces it.
const ADMIN_KEY_HASH = "3e10e2c6cd4afda5674a1ff59f1462391d6ebe4faeb368782eac648ba706bd66";
function adminKeyOk(key) {
  const k = String(key == null ? "" : key);
  if (!k) return false;
  if (ADMIN_KEY) return k === ADMIN_KEY;
  return crypto.createHash("sha256").update(k).digest("hex") === ADMIN_KEY_HASH;
}

const store = {
  accounts: {},   // nameKey -> account
  devices: {},    // deviceId -> { account, banned, lastSeenAt, fp }
  tokens: {},     // sha256(token) -> { account, deviceId, createdAt }
  reports: [],    // { id, at, reporter, target, reason, details, mode, map }
  devNotes: [],   // { at, kind: "hourly" | "daily", text } — what the watcher saw in the game
  updatedAt: 0,
};
let sha = null;
let saveTimer = null;
let saving = false;
let lastLoad = 0;
// what the admin page shows about the store: where the data came from, and
// whether the last save reached it (so a broken store is visible, not silent)
let loadedFrom = "";
let loadedAt = 0;
let lastSaveOk = false;
let lastSaveAt = 0;
let lastSaveError = "";

function nameKey(v) {
  return String(v == null ? "" : v).trim().toLowerCase();
}
function cleanName(v) {
  return String(v == null ? "" : v).replace(/[^\w \-\[\]\.]/g, "").trim().slice(0, 14);
}
function cleanDevice(v) {
  return String(v == null ? "" : v).replace(/[^\w\-]/g, "").slice(0, 64);
}
function hashPassword(password, salt) {
  return crypto.scryptSync(String(password), salt, 32).toString("hex");
}
function hashToken(t) {
  return crypto.createHash("sha256").update(String(t)).digest("hex");
}
function newToken() {
  return crypto.randomBytes(24).toString("hex");
}
function publicView(a) {
  const kills = a.kills | 0, deaths = a.deaths | 0, hs = a.headshots | 0;
  // player against player: counted apart, so bot kills never blur these
  const pk = a.pvpKills | 0, pd = a.pvpDeaths | 0, ph = a.pvpHeadshots | 0;
  return {
    name: a.name,
    kills,
    deaths,
    headshots: hs,
    kd: +(kills / Math.max(1, deaths)).toFixed(2),
    hsPct: kills > 0 ? +((hs / kills) * 100).toFixed(1) : 0,
    pvpKills: pk,
    pvpDeaths: pd,
    pvpHeadshots: ph,
    pvpKd: +(pk / Math.max(1, pd)).toFixed(2),
    pvpHsPct: pk > 0 ? +((ph / pk) * 100).toFixed(1) : 0,
    banned: !!a.banned,
  };
}

// ---- storage ----------------------------------------------------------------
// The accounts live in store.json on the server's volume (DATA_DIR, mounted at
// /data), so a restart, a new deploy or a game update keeps every account,
// device, login token, report and ban exactly as it was.
const apiBase = `https://api.github.com/repos/${REPO}`;
const BLOB_API = "https://jsonblob.com/api/jsonBlob";
// the document the game's data lives in (found on the first boot, then kept here)
const BLOB_ID = process.env.JSONBLOB_ID || "";
let blobId = BLOB_ID;
// the volume store: on when the data folder can be written
let fileStoreOk = false;
function initFileStore() {
  try {
    fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
    // prove the folder really takes a write (a read-only mount fails here)
    const probe = path.join(path.dirname(DATA_FILE), ".write-test-" + process.pid);
    fs.writeFileSync(probe, "ok");
    fs.unlinkSync(probe);
    fileStoreOk = true;
    loadedFrom = "volume";
    loadedAt = Date.now();
    return true;
  } catch (e) {
    fileStoreOk = false;
    return false;
  }
}
function storeDurable() {
  return !!(fileStoreOk || TOKEN || blobId);
}
function applyStoreData(data) {
  if (!data || typeof data !== "object") return;
  if (data.accounts) Object.assign(store.accounts, data.accounts);
  if (data.devices) Object.assign(store.devices, data.devices);
  if (data.tokens) Object.assign(store.tokens, data.tokens);
  if (Array.isArray(data.reports)) store.reports = data.reports;
  if (Array.isArray(data.devNotes)) store.devNotes = data.devNotes;
  store.updatedAt = data.updatedAt || Date.now();
}
function ghHeaders() {
  return {
    Authorization: "Bearer " + TOKEN,
    Accept: "application/vnd.github+json",
    "Content-Type": "application/json",
    "User-Agent": "stick-mayhem-server",
  };
}
// No GitHub token: make the free jsonblob document once and remember its id
let blobError = "";
async function ensureBlob() {
  if (fileStoreOk || TOKEN || blobId) return;
  try {
    const probe = await fetch("https://jsonblob.com/", { method: "GET" });
    blobError = "probe " + probe.status;
    const r = await fetch(BLOB_API, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(store),
    });
    blobError += " · post " + r.status;
    if (!r.ok) { blobError += " " + (await r.text()).slice(0, 100); return; }
    const loc = r.headers.get("location") || "";
    const id = loc.split("/").filter(Boolean).pop() || "";
    blobError += " · loc " + loc.slice(0, 80);
    if (!id || !/^[A-Za-z0-9-]{6,}$/.test(id)) { blobError += " · body " + (await r.text()).slice(0, 80); return; }
    blobId = id;
    blobError = "";
    console.log("Stick Mayhem data store: jsonblob " + id);
  } catch (e) {
    blobError = "fetch " + String((e && e.message) || e);
  }
}
async function loadStore() {
  if (!storeDurable()) return;
  lastLoad = Date.now();
  if (fileStoreOk) {
    try {
      if (fs.existsSync(DATA_FILE)) {
        applyStoreData(JSON.parse(fs.readFileSync(DATA_FILE, "utf8")));
        loadedFrom = "volume";
        loadedAt = Date.now();
      }
    } catch (e) {
      lastSaveError = "load " + String((e && e.message) || e);
    }
    return;
  }
  if (!TOKEN) {
    try {
      const r = await fetch(`${BLOB_API}/${blobId}?t=${Date.now()}`);
      if (r.ok) { applyStoreData(await r.json()); loadedFrom = "jsonblob"; loadedAt = Date.now(); }
    } catch (_) {}
    return;
  }
  try {
    const raw = await fetch(
      `https://raw.githubusercontent.com/${REPO}/${BRANCH}/${DATA_PATH}?t=${Date.now()}`
    );
    if (raw.ok) { applyStoreData(await raw.json()); loadedFrom = "github"; loadedAt = Date.now(); }
    const head = await fetch(`${apiBase}/contents/${DATA_PATH}?ref=${BRANCH}&t=${Date.now()}`, { headers: ghHeaders() });
    if (head.ok) { const j = await head.json(); sha = j.sha || null; }
  } catch (_) {}
}
async function ensureBranch() {
  const r = await fetch(`${apiBase}/git/ref/heads/${BRANCH}`, { headers: ghHeaders() });
  if (r.ok) return true;
  const m = await fetch(`${apiBase}/git/ref/heads/main`, { headers: ghHeaders() });
  if (!m.ok) return false;
  const mj = await m.json();
  const c = await fetch(`${apiBase}/git/refs`, {
    method: "POST",
    headers: ghHeaders(),
    body: JSON.stringify({ ref: `refs/heads/${BRANCH}`, sha: mj.object && mj.object.sha }),
  });
  return c.ok || c.status === 422;
}
let retryTimer = null;
async function flushSave() {
  if (saving) return;
  if (!fileStoreOk && !TOKEN && !blobId) await ensureBlob();
  if (!storeDurable()) return;
  saving = true;
  try {
    store.updatedAt = Date.now();
    if (fileStoreOk) {
      // write beside the file, then swap it in, so a crash mid-write never
      // leaves half a store behind (two files even on a power cut)
      const tmp = DATA_FILE + ".tmp";
      fs.writeFileSync(tmp, JSON.stringify(store));
      fs.renameSync(tmp, DATA_FILE);
      lastSaveAt = Date.now();
      lastSaveOk = true;
      lastSaveError = "";
      return;
    }
    if (!TOKEN) {
      const r = await fetch(`${BLOB_API}/${blobId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(store),
      });
      lastSaveAt = Date.now();
      lastSaveOk = r.ok;
      lastSaveError = r.ok ? "" : ("jsonblob answered " + r.status);
      if (!r.ok) {
        clearTimeout(retryTimer);
        retryTimer = setTimeout(() => { flushSave(); }, 8000);
      }
      return;
    }
    const body = JSON.stringify({
      message: "Update game data (accounts, reports, bans)",
      content: Buffer.from(JSON.stringify(store)).toString("base64"),
      branch: BRANCH,
      ...(sha ? { sha } : {}),
    });
    let r = await fetch(`${apiBase}/contents/${DATA_PATH}`, { method: "PUT", headers: ghHeaders(), body });
    if (r.status === 404 || r.status === 422) {
      await ensureBranch();
      const head = await fetch(`${apiBase}/contents/${DATA_PATH}?ref=${BRANCH}`, { headers: ghHeaders() });
      sha = head.ok ? ((await head.json()).sha || null) : null;
      const body2 = JSON.stringify({
        message: "Update game data (accounts, reports, bans)",
        content: Buffer.from(JSON.stringify(store)).toString("base64"),
        branch: BRANCH,
        ...(sha ? { sha } : {}),
      });
      r = await fetch(`${apiBase}/contents/${DATA_PATH}`, { method: "PUT", headers: ghHeaders(), body: body2 });
    }
    lastSaveAt = Date.now();
    lastSaveOk = r.ok;
    lastSaveError = r.ok ? "" : ("github answered " + r.status);
    if (r.ok) { const j = await r.json(); sha = (j.content && j.content.sha) || sha; }
    else {
      clearTimeout(retryTimer);
      retryTimer = setTimeout(() => { flushSave(); }, 8000);
    }
  } catch (_) {
    clearTimeout(retryTimer);
    retryTimer = setTimeout(() => { flushSave(); }, 8000);
  } finally {
    saving = false;
  }
}
function scheduleSave() {
  if (!storeDurable()) return;
  if (saveTimer) return;
  saveTimer = setTimeout(() => { saveTimer = null; flushSave(); }, 1500);
}

// ---- accounts --------------------------------------------------------------
function isBanned(nameKeyOrAccount, deviceId) {
  const a = store.accounts[nameKey(nameKeyOrAccount)];
  if (a && a.banned) return a.banReason || "Banned by the game owner.";
  const d = deviceId ? store.devices[deviceId] : null;
  if (d && d.banned) return d.banReason || "This device is banned.";
  return "";
}
function issueSession(a, deviceId) {
  const token = newToken();
  store.tokens[hashToken(token)] = { account: a.name, deviceId: deviceId || "", createdAt: Date.now() };
  a.lastSeenAt = Date.now();
  a.devices = Array.isArray(a.devices) ? a.devices : [];
  if (deviceId && !a.devices.includes(deviceId)) a.devices.push(deviceId);
  if (deviceId) {
    const prev = store.devices[deviceId] || {};
    store.devices[deviceId] = {
      account: a.name,
      banned: !!prev.banned,
      banReason: prev.banReason || "",
      lastSeenAt: Date.now(),
      fp: prev.fp || "",
      name: prev.name || "",
      room: prev.room || "",
    };
  }
  scheduleSave();
  return token;
}
function signup(rawName, password, deviceId, fp) {
  const name = cleanName(rawName);
  const key = nameKey(name);
  if (!name || name.length < 3) return { ok: false, error: "NAME TOO SHORT (3+ LETTERS)" };
  if (!password || String(password).length < 4) return { ok: false, error: "PASSWORD TOO SHORT (4+)" };
  if (store.accounts[key]) return { ok: false, error: "NAME ALREADY TAKEN" };
  const devBan = deviceId ? store.devices[deviceId] : null;
  if (devBan && devBan.banned) return { ok: false, error: "DEVICE BANNED: " + (devBan.banReason || "") };
  const salt = crypto.randomBytes(16).toString("hex");
  const a = {
    name, pass: hashPassword(password, salt), salt,
    devices: [], kills: 0, headshots: 0, deaths: 0,
    pvpKills: 0, pvpHeadshots: 0, pvpDeaths: 0,
    banned: false, banReason: "", createdAt: Date.now(), lastSeenAt: Date.now(),
  };
  store.accounts[key] = a;
  if (deviceId) {
    const prev = store.devices[deviceId] || {};
    store.devices[deviceId] = {
      account: name, banned: false, banReason: "", lastSeenAt: Date.now(),
      fp: fp || prev.fp || "", name: prev.name || "", room: prev.room || "",
    };
  }
  const token = issueSession(a, deviceId);
  return { ok: true, name, token };
}
function login(rawName, password, deviceId) {
  const key = nameKey(cleanName(rawName));
  const a = store.accounts[key];
  if (!a) return { ok: false, error: "NO ACCOUNT WITH THAT NAME" };
  if (hashPassword(password, a.salt) !== a.pass) return { ok: false, error: "WRONG PASSWORD" };
  const banReason = isBanned(key, deviceId);
  if (banReason) return { ok: false, banned: true, error: "BANNED: " + banReason };
  const token = issueSession(a, deviceId);
  return { ok: true, name: a.name, token };
}
function autoLogin(token, deviceId) {
  const s = token ? store.tokens[hashToken(token)] : null;
  const a = s ? store.accounts[nameKey(s.account)] : null;
  if (!a) return { ok: false, error: "SESSION EXPIRED" };
  const banReason = isBanned(a.name, deviceId);
  if (banReason) return { ok: false, banned: true, error: "BANNED: " + banReason };
  if (deviceId && !a.devices.includes(deviceId)) a.devices.push(deviceId);
  if (deviceId) {
    const d = store.devices[deviceId] || { account: a.name, banned: false, banReason: "", lastSeenAt: 0, fp: "" };
    d.account = a.name; d.lastSeenAt = Date.now();
    store.devices[deviceId] = d;
  }
  a.lastSeenAt = Date.now();
  scheduleSave();
  return { ok: true, name: a.name, token };
}
function verifyToken(token, deviceId) {
  const s = token ? store.tokens[hashToken(token)] : null;
  const a = s ? store.accounts[nameKey(s.account)] : null;
  if (!a) return null;
  return { account: nameKey(a.name), name: a.name, banned: isBanned(a.name, deviceId) };
}
// match stats (the server sees every kill) — `account` is the name key or ""
// `victimHuman` is true when the player killed was a signed-in human account
// (a bot never has one), which is what the PvP numbers count.
function recordKill(accountKey, zone, victimHuman) {
  const a = store.accounts[accountKey];
  if (!a) return;
  a.kills = (a.kills | 0) + 1;
  if (zone === "head") a.headshots = (a.headshots | 0) + 1;
  if (victimHuman) {
    a.pvpKills = (a.pvpKills | 0) + 1;
    if (zone === "head") a.pvpHeadshots = (a.pvpHeadshots | 0) + 1;
  }
  a.lastSeenAt = Date.now();
  scheduleSave();
}
// `killerHuman` is true when a signed-in human got the kill (bots and the storm
// kill nobody's account, so those deaths only count in the overall total)
function recordDeath(accountKey, killerHuman) {
  const a = store.accounts[accountKey];
  if (!a) return;
  a.deaths = (a.deaths | 0) + 1;
  if (killerHuman) a.pvpDeaths = (a.pvpDeaths | 0) + 1;
  a.lastSeenAt = Date.now();
  scheduleSave();
}
let reportSeq = 0;
function report(data) {
  const target = cleanName(data && data.target);
  if (!target) return { ok: false, error: "NO PLAYER" };
  const dev = cleanDevice(data.deviceId);
  const auth = verifyToken(data.token, dev);
  // one device can report once every 4 seconds (its own last report is checked,
  // so other players reporting in between do not skip the wait)
  for (let i = store.reports.length - 1; i >= 0 && i >= store.reports.length - 12; i--) {
    const r = store.reports[i];
    if (r.reporterDevice === dev && Date.now() - r.at < 4000) {
      return { ok: false, error: "TOO FAST — WAIT A MOMENT" };
    }
  }
  reportSeq++;
  store.reports.push({
    id: Date.now().toString(36) + "-" + reportSeq,
    at: Date.now(),
    reporter: auth ? auth.name : "GUEST",
    reporterName: cleanName(data.name || ""),
    reporterDevice: dev,
    target,
    reason: String((data && data.reason) || "OTHER").slice(0, 24),
    details: String((data && data.details) || "").replace(/[^\w \-\[\]\.\!\?\,]/g, "").slice(0, 200),
    mode: String((data && data.mode) || "").slice(0, 24),
    map: String((data && data.map) || "").slice(0, 24),
  });
  if (store.reports.length > 500) store.reports = store.reports.slice(-500);
  scheduleSave();
  return { ok: true };
}

// ---- admin -----------------------------------------------------------------
function adminData() {
  const accounts = Object.keys(store.accounts).map((k) => {
    const a = store.accounts[k];
    return {
      ...publicView(a),
      playerName: a.playerName || "",
      devices: a.devices || [],
      banReason: a.banReason || "",
      lastSeenAt: a.lastSeenAt || 0,
    };
  }).sort((a, b) => b.kills - a.kills);
  const devices = Object.keys(store.devices).map((id) => ({
    id,
    account: store.devices[id].account || "",
    name: store.devices[id].name || "",
    banned: !!store.devices[id].banned,
    banReason: store.devices[id].banReason || "",
    lastSeenAt: store.devices[id].lastSeenAt || 0,
    fp: store.devices[id].fp || "",
    room: store.devices[id].room || "",
  })).sort((a, b) => b.lastSeenAt - a.lastSeenAt);
  const reports = store.reports.slice().reverse();
  const pending = {};
  for (const r of store.reports) {
    const k = nameKey(r.target);
    pending[k] = (pending[k] || 0) + 1;
  }
  const storage = fileStoreOk
    ? `volume:${DATA_FILE}`
    : (TOKEN
      ? `github:${REPO}@${BRANCH}`
      : (blobId ? `jsonblob:${blobId}` : "memory-only"));
  return {
    accounts, devices, reports, reportCounts: pending, storage, updatedAt: store.updatedAt,
    devNotes: store.devNotes.slice().reverse().slice(0, 200),
    loadedFrom, loadedAt, lastSaveOk, lastSaveAt, lastSaveError, blobError,
  };
}
function adminBan(body) {
  const key = nameKey(cleanName(body && body.name));
  const a = store.accounts[key];
  if (a) {
    a.banned = body.ban !== false;
    a.banReason = a.banned ? String(body.reason || "Banned by the game owner.").slice(0, 120) : "";
    for (const d of a.devices || []) {
      const dev = store.devices[d];
      if (!dev) continue;
      dev.banned = a.banned;
      dev.banReason = a.banReason;
    }
    scheduleSave();
    return { ok: true };
  }
  const did = cleanDevice(body && body.deviceId);
  if (did) {
    const dev = store.devices[did] || { account: "", banned: false, banReason: "", lastSeenAt: 0, fp: "" };
    dev.banned = body.ban !== false;
    dev.banReason = dev.banned ? String(body.reason || "This device is banned.").slice(0, 120) : "";
    store.devices[did] = dev;
    scheduleSave();
    return { ok: true };
  }
  return { ok: false, error: "not found" };
}
// every player who enters a room is recorded, guest or signed in: the account
// keeps the name it last played under, and the device entry keeps the player's
// in-game name next to its player ID (the device ID) so the owner can tell
// players apart and ban the right one from the admin page
function recordJoin(accountKey, deviceId, name, roomId) {
  const now = Date.now();
  const a = accountKey ? store.accounts[accountKey] : null;
  const pname = cleanName(name) || "";
  if (a) {
    a.lastSeenAt = now;
    if (pname) a.playerName = pname;
  }
  const id = cleanDevice(deviceId);
  if (id) {
    const prev = store.devices[id] || { account: "", banned: false, banReason: "", lastSeenAt: 0, fp: "", name: "" };
    store.devices[id] = {
      account: a ? a.name : (prev.account || ""),
      banned: !!prev.banned,
      banReason: prev.banReason || "",
      lastSeenAt: now,
      fp: prev.fp || "",
      name: pname || prev.name || "",
      room: roomId === undefined ? (prev.room || "") : String(roomId || "").slice(0, 24),
    };
  }
  if (a || id) scheduleSave();
}

const ADMIN_PAGE = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Stick Mayhem · Admin</title><style>
body{margin:0;background:#12100e;color:#f0ebe3;font-family:system-ui,-apple-system,sans-serif}
.wrap{max-width:1040px;margin:0 auto;padding:16px}
h1{font-size:20px;letter-spacing:2px;margin:0 0 4px}
.sub{color:#b8a888;font-size:12px;margin-bottom:12px}
.row{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px}
input,button{font:inherit;background:#1f1b16;color:#f0ebe3;border:1px solid #5a4a2a;border-radius:6px;padding:8px 10px}
button{cursor:pointer}button.primary{background:#e8b34a;color:#1a1408;font-weight:700}
table{width:100%;border-collapse:collapse;font-size:13px}
th,td{padding:7px 8px;border-bottom:1px solid #2e2820;text-align:left;white-space:nowrap}
th{color:#e8b34a;font-size:11px;letter-spacing:1px}
tr.banned td{color:#ff8a7a}
.small{font-size:11px;color:#b8a888}.card{background:#1a1612;border:1px solid #2e2820;border-radius:8px;padding:12px;margin-bottom:12px}
.rep{font-size:12px;padding:6px 0;border-bottom:1px solid #2e2820}
.tag{background:#3a2e1a;color:#e8b34a;border-radius:4px;padding:1px 6px;font-size:11px;margin-right:6px}
</style></head><body><div class="wrap">
<h1>STICK MAYHEM · OWNER DATABASE</h1><div class="sub" id="status">Enter your admin key.</div>
<div class="row"><input id="key" type="password" placeholder="Admin key" style="min-width:220px"><button id="go" class="primary">OPEN</button></div>
<div id="main" style="display:none">
<div class="row"><input id="q" placeholder="Search names or player IDs…" style="flex:1;min-width:180px"><button id="refresh">REFRESH</button></div>
<div class="card"><div class="small" style="margin-bottom:6px">ACCOUNTS (signed in)</div><div id="accounts"></div></div>
<div class="card"><div class="small" style="margin-bottom:6px">PLAYERS (every player who joined a match, by player ID)</div><div id="players"></div></div>
<div class="card"><div class="small" style="margin-bottom:6px">REPORTS (newest first)</div><div id="reports"></div></div>
<div class="card"><div class="small" style="margin-bottom:6px">DEV NOTES — what the watcher saw in the game (newest first)</div><div id="devnotes"></div></div>
</div></div><script>
let key='';let data=null;
const el=(id)=>document.getElementById(id);
const esc=(s)=>String(s==null?'':s).replace(/[&<>"']/g,(c)=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
async function load(){const r=await fetch('/admin/data?key='+encodeURIComponent(key));if(!r.ok){el('status').textContent='Wrong key or admin off.';return;}data=await r.json();el('status').textContent=data.storage+' · accounts '+data.accounts.length+' · players '+data.devices.length+' · reports '+data.reports.length;el('main').style.display='';render();}
async function ban(name,on){const reason=on?(prompt('Ban reason for '+name+':','Cheating')||'Banned by the game owner.'):'';const r=await fetch('/admin/ban?key='+encodeURIComponent(key),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name,ban:on,reason})});if(r.ok)load();}
async function banDevice(id,on){const reason=on?(prompt('Ban reason for player '+id+':','Cheating')||'This device is banned.'):'';const r=await fetch('/admin/ban?key='+encodeURIComponent(key),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({deviceId:id,ban:on,reason})});if(r.ok)load();}
function render(){const q=el('q').value.trim().toLowerCase();
 const match=(s)=>!q||String(s||'').toLowerCase().includes(q);
 const list=data.accounts.filter(a=>match(a.name)||match(a.playerName)||(a.devices||[]).some(match));
 let h='<table><tr><th>ACCOUNT</th><th>IN-GAME NAME</th><th>KILLS</th><th>DEATHS</th><th>K/D</th><th>HS %</th><th>PVP K</th><th>PVP D</th><th>PVP K/D</th><th>PVP HS %</th><th>REPORTS</th><th>PLAYER ID</th><th></th></tr>';
 for(const a of list){const n=data.reportCounts[a.name.toLowerCase()]||0;h+='<tr class="'+(a.banned?'banned':'')+'"><td>'+esc(a.name)+(a.banned?' <span class="tag">BANNED</span>':'')+'</td><td>'+esc(a.playerName||'—')+'</td><td>'+a.kills+'</td><td>'+a.deaths+'</td><td>'+a.kd.toFixed(2)+'</td><td>'+a.hsPct.toFixed(1)+'%</td><td>'+a.pvpKills+'</td><td>'+a.pvpDeaths+'</td><td>'+a.pvpKd.toFixed(2)+'</td><td>'+a.pvpHsPct.toFixed(1)+'%</td><td>'+n+'</td><td class="small">'+esc((a.devices||[]).join(', '))+'</td><td>'+(a.banned
   ?'<button onclick="ban(&#39;'+esc(a.name)+'&#39;,false)">UNBAN</button>'
   :'<button onclick="ban(&#39;'+esc(a.name)+'&#39;,true)">BAN</button>')+'</td></tr>';}
 h+='</table>';el('accounts').innerHTML=h;
 const devs=data.devices.filter(d=>match(d.name)||match(d.account)||match(d.id));
 let p='<table><tr><th>PLAYER NAME</th><th>ACCOUNT</th><th>PLAYER ID</th><th>ROOM</th><th>LAST SEEN</th><th></th></tr>';
 for(const d of devs){p+='<tr class="'+(d.banned?'banned':'')+'"><td>'+esc(d.name||'—')+(d.banned?' <span class="tag">BANNED</span>':'')+'</td><td>'+(d.account?esc(d.account):'<span class="small">GUEST</span>')+'</td><td>'+esc(d.id)+'</td><td class="small">'+esc(d.room||'—')+'</td><td class="small">'+(d.lastSeenAt?new Date(d.lastSeenAt).toLocaleString():'—')+'</td><td>'+(d.banned
   ?'<button onclick="banDevice(&#39;'+esc(d.id)+'&#39;,false)">UNBAN</button>'
   :'<button onclick="banDevice(&#39;'+esc(d.id)+'&#39;,true)">BAN</button>')+'</td></tr>';}
 p+='</table>';el('players').innerHTML=p;
 const byName={};for(const d of data.devices){const k=String(d.name||'').toLowerCase();if(!k)continue;if(!byName[k])byName[k]=[];byName[k].push(d);}
 let r='';
 for(const x of data.reports.slice(0,100)){
  const ds=byName[String(x.target||'').toLowerCase()]||[];
  let ids='';
  for(const d of ds){ids+='<span class="tag">'+esc(d.id)+'</span><button onclick="banDevice(&#39;'+esc(d.id)+'&#39;,'+(d.banned?'false':'true')+')">'+(d.banned?'UNBAN':'BAN')+'</button> ';}
  r+='<div class="rep"><span class="tag">'+esc(x.reason)+'</span>'+esc(x.reporter)+(x.reporterName&&x.reporterName!==x.reporter?' ('+esc(x.reporterName)+')':'')+' → <b>'+esc(x.target)+'</b> · '+esc(x.mode)+'/'+esc(x.map)+' · '+new Date(x.at).toLocaleString()+(x.details?' · '+esc(x.details):'')+(ids?'<div class="small" style="margin-top:4px">TARGET PLAYER ID: '+ids+'</div>':'')+'</div>';}
 el('reports').innerHTML=r||'<div class="small">No reports yet.</div>';
 let dn='';for(const x of (data.devNotes||[]).slice(0,100)){dn+='<div class="rep"><span class="tag">'+esc(x.kind||'hourly')+'</span>'+esc(new Date(x.at).toLocaleString())+' · '+esc(x.text)+'</div>';}
 el('devnotes').innerHTML=dn||'<div class="small">No dev notes yet.</div>';}
el('go').onclick=()=>{key=el('key').value.trim();load();};
el('refresh').onclick=()=>load();el('q').oninput=()=>{if(data)render();};
</script></body></html>`;

export function accountRoutes(app) {
  // load the saved data: the volume file first (made and kept on the disk);
  // without a volume the free document is made once, or GitHub's data branch
  (async () => {
    if (!initFileStore()) {
      await ensureBlob();
    }
    await loadStore();
    if (fileStoreOk) {
      // first boot on a fresh volume: write the (empty) store straight away so
      // the file exists before the first player signs up
      if (!fs.existsSync(DATA_FILE)) scheduleSave();
      console.log("Stick Mayhem data store: " + DATA_FILE + " (" + Object.keys(store.accounts).length + " accounts)");
    } else if (blobId) {
      console.log("Stick Mayhem data store: jsonblob " + blobId);
    } else if (TOKEN) {
      console.log("Stick Mayhem data store: github " + REPO + "@" + BRANCH);
    } else {
      console.log("Stick Mayhem data store: memory only (no volume, no token)");
    }
  })();
  setInterval(() => { if (!fileStoreOk && storeDurable() && Date.now() - lastLoad > 5 * 60 * 1000) loadStore(); }, 60 * 1000);

  app.post("/account/signup", (req, res) => {
    const b = req.body || {};
    res.json(signup(b.name, b.password, cleanDevice(b.deviceId), String(b.fp || "").slice(0, 120)));
  });
  app.post("/account/login", (req, res) => {
    const b = req.body || {};
    res.json(login(b.name, b.password, cleanDevice(b.deviceId)));
  });
  app.post("/account/auto", (req, res) => {
    const b = req.body || {};
    res.json(autoLogin(String(b.token || ""), cleanDevice(b.deviceId)));
  });
  app.get("/community", (req, res) => {
    const q = String(req.query.q || "").trim().toLowerCase();
    const list = Object.keys(store.accounts).map((k) => publicView(store.accounts[k]))
      .filter((a) => !q || a.name.toLowerCase().includes(q))
      .sort((a, b) => b.kills - a.kills);
    res.json({ ok: true, count: list.length, players: list });
  });
  app.post("/report", (req, res) => {
    let body = req.body;
    if (typeof body === "string") { try { body = JSON.parse(body); } catch (_) { body = {}; } }
    res.json(report(body || {}));
  });
  app.get("/admin", (req, res) => {
    res.type("html").send(ADMIN_PAGE);
  });
  app.get("/admin/data", (req, res) => {
    if (!adminKeyOk(req.query.key)) { res.status(403).json({ ok: false }); return; }
    res.json(adminData());
  });
  app.post("/admin/ban", (req, res) => {
    if (!adminKeyOk(req.query.key)) { res.status(403).json({ ok: false }); return; }
    res.json(adminBan(req.body || {}));
  });
  // owner-only: which free data store answers this server (setup check)
  app.get("/admin/store-probe", async (req, res) => {
    if (!adminKeyOk(req.query.key)) { res.status(403).json({ ok: false }); return; }
    const out = {};
    const probe = async (name, url, init) => {
      try {
        const r = await fetch(url, init);
        out[name] = r.status + " " + (await r.text()).slice(0, 90);
      } catch (e) { out[name] = "ERR " + String((e && e.message) || e); }
    };
    const ua = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
    const body = JSON.stringify({ accounts: {}, devices: {}, tokens: {}, reports: [] });
    await probe("jsonblobPlain", BLOB_API, { method: "POST", headers: { "Content-Type": "application/json" }, body });
    await probe("jsonblobBrowser", BLOB_API, { method: "POST", headers: { "Content-Type": "application/json", "User-Agent": ua, Origin: "https://jsonblob.com", Referer: "https://jsonblob.com/" }, body });
    await probe("jsonstorage", "https://api.jsonstorage.net/v1/json", { method: "POST", headers: { "Content-Type": "application/json", "User-Agent": ua }, body });
    res.json(out);
  });
}

export const accounts = {
  verifyToken, recordKill, recordDeath, recordJoin, isBanned, nameKey, cleanDevice,
};
