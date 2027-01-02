// ============================================================================
// ROLE PLAY WORLD — the persistent city's shared server state
// ----------------------------------------------------------------------------
// One module for everything the live city shares between players: cash and
// inventories (authority for shops / trades / bank), dumpster contents,
// ground drops, shop stock, jobs, the marketplace, the social feed + DMs,
// WebRTC signaling, cars and life stats. State lives in /data/rp-world.json.
// Wired into MatchRoom (persistent role-play room only) with two lines.
// ============================================================================
import fs from "node:fs";
import path from "node:path";

const RP_DIR = process.env.DATA_DIR || "/data";
const RPW_FILE = path.join(RP_DIR, "rp-world.json");

// ---- item + gun tables (mirror public/rp-inventory.js) ----------------------
const ITEMS = {
  greenleaf: { stack: 50, w: 0.05, price: 60, sell: 45 },
  blunt: { stack: 5, w: 0.02, price: 0, sell: 0 },
  lean: { stack: 5, w: 0.3, price: 90, sell: 30 },
  water: { stack: 10, w: 0.5, price: 8, sell: 2 },
  snack: { stack: 10, w: 0.1, price: 5, sell: 1 },
  bandage: { stack: 10, w: 0.05, price: 15, sell: 4 },
  medkit: { stack: 5, w: 0.6, price: 60, sell: 18 },
  ammo_pistol: { stack: 200, w: 0.01, price: 1, sell: 0 },
  ammo_rifle: { stack: 200, w: 0.02, price: 1.5, sell: 0 },
  lighter: { stack: 5, w: 0.02, price: 12, sell: 3 },
  wrap: { stack: 10, w: 0.01, price: 6, sell: 1 },
  fuel: { stack: 5, w: 1.5, price: 40, sell: 14 },
  repairkit: { stack: 3, w: 1.2, price: 150, sell: 50 }
};
const GUNS = {
  deagle: { price: 1200, ammo: "pistol", w: 1.4 },
  g17: { price: 700, ammo: "pistol", w: 0.9 },
  magnum: { price: 1500, ammo: "pistol", w: 1.2 },
  m4: { price: 2600, ammo: "rifle", w: 3.0 },
  ak47: { price: 2400, ammo: "rifle", w: 3.4 },
  mp5: { price: 1700, ammo: "rifle", w: 2.6 },
  p90: { price: 2100, ammo: "rifle", w: 2.8 },
  shotgun: { price: 1400, ammo: "rifle", w: 3.2 },
  sniper: { price: 3000, ammo: "rifle", w: 4.2 }
};
const GUN_IDS = Object.keys(GUNS);
const ATT_NAMES = ["OPTIC", "SUPPRESSOR", "MAGAZINE", "LASER", "STOCK"];
const ATT_PRICE = [220, 340, 180, 140, 260];
const CLOTHES_SLOTS = {
  shirt: 42, pants: 31, shoes: 23, hat: 15, back: 14, face: 4
};
const CLOTHES_PRICE = 160;
const SLOTS = 30;
const PACK = 16;
const STASH = 20;
// what a brand-new Role Play character starts with in their pocket; after that
// the saved pocket is kept as they left it (never topped up again)
const STARTER_CASH = 10000;

const SHOP_KINDS = [
  "corner", "corner", "corner", "liquor", "corner", "gun", "clothes", "pawn",
  "corner", "corner", "gas", "corner", "corner", "corner", "pawn", "gas"
];
// what each kind of store shelves (item id, gun id or "clothes:<slot>", count)
const SHOP_STOCK = {
  corner: [
    ["water", 8], ["snack", 8], ["bandage", 5], ["medkit", 2], ["lighter", 3],
    ["wrap", 6], ["ammo_pistol", 60], ["ammo_rifle", 30], ["greenleaf", 0]
  ],
  liquor: [
    ["water", 6], ["snack", 4], ["lighter", 2], ["wrap", 4], ["bandage", 2]
  ],
  gun: [
    ["gun:deagle", 1], ["gun:g17", 1], ["gun:magnum", 1], ["gun:mp5", 1],
    ["gun:m4", 1], ["gun:ak47", 1], ["gun:shotgun", 1], ["gun:p90", 1],
    ["ammo_pistol", 120], ["ammo_rifle", 90]
  ],
  clothes: [
    ["clothes:shirt", 6], ["clothes:pants", 6], ["clothes:shoes", 5],
    ["clothes:hat", 5], ["clothes:back", 4], ["clothes:face", 3]
  ],
  pawn: [
    ["greenleaf", 0], ["bandage", 3], ["medkit", 1]
  ],
  gas: [
    ["fuel", 4], ["repairkit", 2], ["snack", 5], ["water", 5], ["lighter", 2]
  ],
  // the trap house: the gun shop shelves plus its green leaf and cups of lean
  trap: [
    ["gun:deagle", 1], ["gun:g17", 1], ["gun:magnum", 1], ["gun:mp5", 1],
    ["gun:m4", 1], ["gun:ak47", 1], ["gun:shotgun", 1], ["gun:p90", 1],
    ["ammo_pistol", 120], ["ammo_rifle", 90], ["greenleaf", 5], ["lean", 5]
  ]
};
const RESTOCK_MS = 8 * 60 * 1000;   // store shelves come back over 8 minutes
const BOX_RESPAWN_MS = 6 * 60 * 1000; // dumpster guns come back over 6 minutes
const DROP_TTL_MS = 10 * 60 * 1000;
const SOCIAL_MAX_POSTS = 80;

function clampNum(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
function cleanStr(v, max) { return String(v === undefined || v === null ? "" : v).slice(0, max); }
function cleanInt(v, lo, hi) { return clampNum(Math.round(+v || 0), lo, hi); }
function rnd(n) { return Math.floor(Math.random() * n); }
function rndAttach(gun) {
  let s = "";
  const pistol = (GUNS[gun] || GUNS.deagle).ammo === "pistol";
  for (let i = 0; i < 5; i++) {
    const r = Math.random();
    if (pistol) s += r < 0.72 ? "0" : String(1 + rnd(2));
    else s += r < 0.5 ? "0" : String(1 + rnd(3));
  }
  return s;
}
function cleanItem(it) {
  if (!it || typeof it !== "object" || !it.id) return null;
  const id = String(it.id);
  const out = {
    uid: cleanStr(it.uid, 40) || ("u" + Date.now().toString(36) + rnd(1e6).toString(36)),
    id: id,
    count: clampNum(Math.round(+it.count || 1), 1, 100000)
  };
  if (id === "weapon") {
    const gun = GUNS[it.gun] ? it.gun : "deagle";
    out.gun = gun;
    out.attach = /^[0-5]{0,5}$/.test(String(it.attach || "")) ? String(it.attach || "").padEnd(5, "0").slice(0, 5) : rndAttach(gun);
    out.count = 1;
    out.ammo = clampNum(Math.round(+it.ammo || 0), 0, 999);
  } else if (id.indexOf("wear_") === 0) {
    out.style = cleanStr(it.style, 24);
    out.count = 1;
  } else if (!ITEMS[id]) {
    return null;
  } else {
    out.count = Math.min(out.count, ITEMS[id].stack);
  }
  return out;
}
function itemKey(it) {
  if (!it) return "";
  if (it.id === "weapon") return "weapon:" + it.gun;
  if (it.id.indexOf("wear_") === 0) return it.id + ":" + (it.style || "");
  return it.id;
}
function stackOf(it) {
  if (!it) return 1;
  if (it.id === "weapon") return Infinity;
  if (it.id.indexOf("wear_") === 0) return Infinity;
  return (ITEMS[it.id] && ITEMS[it.id].stack) || 1;
}
function addToInv(inv, it) {
  // stack first, then first empty slot; returns true when all of it landed
  const key = itemKey(it), st = stackOf(it);
  if (st > 1) {
    for (let i = 0; i < inv.length && it.count > 0; i++) {
      const s = inv[i];
      if (!s || itemKey(s) !== key) continue;
      const room = st - (s.count || 1);
      if (room <= 0) continue;
      const put = Math.min(room, it.count);
      s.count = (s.count || 1) + put; it.count -= put;
    }
  }
  if (it.count <= 0) return true;
  if (st === Infinity) st; // one per slot below
  for (let i = 0; i < inv.length; i++) {
    if (inv[i]) continue;
    if (st === Infinity) { inv[i] = { ...it, count: 1 }; it.count -= 1; if (it.count <= 0) return true; }
    else {
      const put = Math.min(st, it.count);
      inv[i] = { ...it, count: put }; it.count -= put;
      if (it.count <= 0) return true;
    }
  }
  return false;
}
function findInInv(inv, uid) {
  for (let i = 0; i < inv.length; i++) if (inv[i] && inv[i].uid === uid) return i;
  return -1;
}
function removeAt(inv, i, n) {
  const it = inv[i];
  if (!it) return null;
  const take = Math.min(n || 1, it.count || 1);
  const out = { ...it, count: take };
  if ((it.count || 1) > take) it.count = (it.count || 1) - take;
  else inv[i] = null;
  return out;
}

// ---- world store ----------------------------------------------------------
let worldStore = null;
function loadWorld() {
  if (worldStore) return worldStore;
  try {
    worldStore = JSON.parse(fs.readFileSync(RPW_FILE, "utf8"));
    if (!worldStore || typeof worldStore !== "object") worldStore = null;
  } catch (_) { worldStore = null; }
  if (!worldStore) worldStore = {};
  if (!worldStore.boxes || typeof worldStore.boxes !== "object") worldStore.boxes = {};
  if (!Array.isArray(worldStore.drops)) worldStore.drops = [];
  if (!Array.isArray(worldStore.market)) worldStore.market = [];
  if (!Array.isArray(worldStore.cars)) worldStore.cars = [];
  if (!worldStore.social || typeof worldStore.social !== "object") worldStore.social = null;
  if (!worldStore.social) worldStore.social = { posts: [], dms: [], follows: {} };
  if (!Array.isArray(worldStore.social.posts)) worldStore.social.posts = [];
  if (!Array.isArray(worldStore.social.dms)) worldStore.social.dms = [];
  if (!worldStore.social.follows) worldStore.social.follows = {};
  if (!worldStore.shops || typeof worldStore.shops !== "object") worldStore.shops = {};
  return worldStore;
}
let worldDirty = false;
let worldSaveAt = 0;
function saveWorld(force) {
  const now = Date.now();
  if (!force && now - worldSaveAt < 3500) { worldDirty = true; return; }
  if (!worldDirty && !force) return;
  worldDirty = false; worldSaveAt = now;
  try {
    fs.mkdirSync(RP_DIR, { recursive: true });
    const tmp = RPW_FILE + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify(worldStore));
    fs.renameSync(tmp, RPW_FILE);
  } catch (_) {}
}

class RpWorld {
  constructor(room) {
    this.room = room;
    this.seq = 0;
    this.trades = new Map();
    this.live = new Map();       // key -> last live frame time
    this.carAt = new Map();       // car id -> last pose at
    this.tickAcc = 0;
    this.loaded = false;
  }

  // ---- lifecycle ----------------------------------------------------------
  attach() {
    const room = this.room;
    room.onMessage("rpw", (client, data) => {
      try { this.onMessage(client, data); } catch (_) {}
    });
    this.loaded = true;
  }

  store() { return loadWorld(); }
  save(force) { saveWorld(force); }

  // the player's saved bundle in rpStore (cash, inventory, position, ...)
  player(key) {
    const store = this.room.rpStore || (this.room.rpStore = {});
    let p = store[key];
    if (!p || typeof p !== "object") p = store[key] = {};
    if (!Array.isArray(p.inv)) p.inv = new Array(SLOTS).fill(null);
    while (p.inv.length < SLOTS) p.inv.push(null);
    if (p.inv.length > SLOTS) p.inv.length = SLOTS;
    if (typeof p.money !== "number" || !isFinite(p.money)) p.money = STARTER_CASH;
    if (typeof p.bank !== "number" || !isFinite(p.bank)) p.bank = 0;
    if (typeof p.jobCount !== "number") p.jobCount = 0;
    if (typeof p.duelsWon !== "number") p.duelsWon = 0;
    if (typeof p.kills !== "number") p.kills = 0;
    if (typeof p.bounty !== "number") p.bounty = 0;
    if (!Array.isArray(p.pack)) p.pack = new Array(PACK).fill(null);
    if (!Array.isArray(p.stash)) p.stash = new Array(STASH).fill(null);
    return p;
  }

  keyOf(client) {
    const ud = client && client.userData;
    return (ud && ud.rpKey) || "";
  }
  clientOf(key) {
    const list = this.room.clients || [];
    for (let i = 0; i < list.length; i++) {
      if (this.keyOf(list[i]) === key) return list[i];
    }
    return null;
  }
  sessionOf(key) {
    const c = this.clientOf(key);
    return c ? c.sessionId : "";
  }
  keyOfSession(sid) {
    const list = this.room.clients || [];
    for (let i = 0; i < list.length; i++) {
      if (list[i].sessionId === sid) return this.keyOf(list[i]);
    }
    return "";
  }
  nameOf(key) {
    const sid = this.sessionOf(key);
    const p = sid && this.room.state.players.get(sid);
    if (p && p.name) return p.name;
    const saved = (this.room.rpStore || {})[key];
    return (saved && saved.rpName) || "NEW YORKER";
  }
  send(client, t, d) { try { client.send("rpw", { t: t, d: d || {} }); } catch (_) {} }
  sendKey(key, t, d) { const c = this.clientOf(key); if (c) this.send(c, t, d); }
  sendSession(sid, t, d) { const c = this.room.clients.find((cl) => cl.sessionId === sid); if (c) this.send(c, t, d); }
  broadcast(t, d, opts) { try { this.room.broadcast("rpw", { t: t, d: d || {} }, opts); } catch (_) {} }
  note(key, text) { this.sendKey(key, "note", { text: text }); }

  // push the authoritative cash + inventory (and bank) to one player
  apply(key) {
    const p = this.player(key);
    // before the player's first snapshot the server has no inventory of their
    // own yet: leave it out so their starter kit is never wiped by an empty one
    const msg = {
      money: p.money, bank: p.bank,
      hot: p.hot | 0, jobCount: p.jobCount | 0, job: p.job || ""
    };
    if (p.snap) { msg.inv = p.inv; msg.pack = p.pack; msg.stash = p.stash; }
    this.sendKey(key, "rp-apply", msg);
  }

  // the client's own snapshot (cash / inventory / position) arrived in "rp"
  onSnapshot(key, data, next) {
    if (!key) return;
    const p = this.player(key);
    // the player's own inventory has arrived at least once: from here on the
    // server's copy (kept in step by the same snapshot) is what gets applied
    if (Array.isArray(data.inv)) p.snap = 1;
    if (typeof data.bank === "number" && isFinite(data.bank)) p.bank = clampNum(Math.round(data.bank), 0, 100000000);
    if (typeof data.hunger === "number" && isFinite(data.hunger)) p.hunger = clampNum(data.hunger, 0, 100);
    if (typeof data.thirst === "number" && isFinite(data.thirst)) p.thirst = clampNum(data.thirst, 0, 100);
    if (Array.isArray(data.pack)) p.pack = data.pack.slice(0, PACK).map(cleanItem);
    if (Array.isArray(data.stash)) p.stash = data.stash.slice(0, STASH).map(cleanItem);
    if (typeof data.name === "string" && data.name) p.rpName = cleanStr(data.name, 20);
    if (typeof data.jobCount === "number" && isFinite(data.jobCount)) p.jobCount = Math.max(p.jobCount | 0, data.jobCount | 0);
    if (typeof data.job === "string") p.job = (data.job === "police" || data.job === "dispatch") ? data.job : "";
    if (Array.isArray(data.spots)) {
      // real door coordinates the client knows (job destinations, shops)
      const list = [];
      for (let i = 0; i < Math.min(24, data.spots.length); i++) {
        const sp = data.spots[i];
        if (sp && isFinite(sp.x) && isFinite(sp.z)) list.push({ x: Math.round(sp.x), z: Math.round(sp.z) });
      }
      if (list.length) {
        if (!this.room.rpStore) this.room.rpStore = {};
        this.room.rpStore.__spots = list;
      }
    }
    if (typeof data.bank === "number" || Array.isArray(data.stash)) worldDirty = true;
  }

  // ---- the message switch -------------------------------------------------
  onMessage(client, msg) {
    if (!msg || typeof msg !== "object") return;
    const key = this.keyOf(client);
    const d = msg.d && typeof msg.d === "object" ? msg.d : {};
    if (msg.t === "sig") { this.relaySig(client, d); return; }
    if (msg.t === "live") { this.relayLive(client, d); return; }
    if (msg.t === "smoke") { this.relaySmoke(client, d); return; }
    if (msg.t === "sip") { this.relaySip(client, d); return; }
    if (msg.t === "police-shot") {
      // a shot went off: every other client's radio / dispatch alert hears it
      this.broadcast("police-shot", {
        from: client.sessionId,
        x: clampNum(Math.round(+d.x || 0), -5000, 5000),
        z: clampNum(Math.round(+d.z || 0), -5000, 5000),
        st: cleanStr(d.st, 28)
      }, { except: client });
      return;
    }
    if (msg.t === "police-cuff") {
      // handcuffs: the cuffed player is told directly, the rest of the room
      // sees the cuffed state change too
      const out = {
        from: client.sessionId,
        id: cleanStr(d.id, 40),
        cuff: d.cuff ? 1 : 0,
        by: cleanStr(d.by, 16) || "POLICE",
        until: clampNum(Math.round(+d.until || 0), 0, 9e12)
      };
      const tgt = (this.room.clients || []).find((c) => c.sessionId === out.id);
      if (tgt) this.send(tgt, "police-cuff", out);
      this.broadcast("police-cuff", out, { except: client });
      return;
    }
    if (msg.t === "police-gsr") {
      this.broadcast("police-gsr", {
        from: client.sessionId, id: cleanStr(d.id, 40), pos: d.pos ? 1 : 0
      }, { except: client });
      return;
    }
    if (!key) return;
    switch (msg.t) {
      case "box-open": this.boxOpen(client, key, d); break;
      case "box-take": this.boxTake(client, key, d); break;
      case "box-put": this.boxPut(client, key, d); break;
      case "drop": this.dropItem(client, key, d); break;
      case "drop-take": this.dropTake(client, key, d); break;
      case "give": this.giveItem(client, key, d); break;
      case "shop-open": this.shopOpen(client, key, d); break;
      case "shop-buy": this.shopBuy(client, key, d); break;
      case "shop-sell": this.shopSell(client, key, d); break;
      case "gun-att": this.gunAttach(client, key, d); break;
      case "bank": this.bank(client, key, d); break;
      case "job-list": this.jobList(client, key); break;
      case "job-take": this.jobTake(client, key, d); break;
      case "job-done": this.jobDone(client, key, d); break;
      case "job-cancel": this.jobCancel(client, key); break;
      case "market": this.marketList(client, key); break;
      case "market-sell": this.marketSell(client, key, d); break;
      case "market-buy": this.marketBuy(client, key, d); break;
      case "market-cancel": this.marketCancel(client, key, d); break;
      case "trade": this.trade(client, key, d); break;
      case "soc": this.social(client, key, d); break;
      case "dm": this.dm(client, key, d); break;
      case "car": this.car(client, key, d); break;
      case "life": this.life(client, key, d); break;
      case "police-job": {
        // on-shift job saved with the player so a rejoin puts them back on shift
        const p = this.player(key);
        p.job = (d.job === "police" || d.job === "dispatch") ? d.job : "";
        worldDirty = true;
        break;
      }
      default: break;
    }
  }

  // ---- containers (shared dumpsters, online for everyone) -----------------
  boxId(v) { return "box:" + cleanStr(v, 24); }
  makeBox(id) {
    const slots = new Array(8).fill(null);
    if (Math.random() < 0.45) {
      const g = GUN_IDS[rnd(GUN_IDS.length)];
      slots[rnd(8)] = {
        uid: "bg" + Date.now().toString(36) + rnd(1e4).toString(36),
        id: "weapon", gun: g, attach: rndAttach(g), count: 1,
        ammo: GUNS[g].ammo === "pistol" ? 12 : 20
      };
    }
    if (Math.random() < 0.3) {
      slots[2 + rnd(5)] = { uid: "bb" + Date.now().toString(36) + rnd(1e4).toString(36), id: "bandage", count: 1 };
    }
    if (Math.random() < 0.22) {
      slots[1 + rnd(6)] = { uid: "bl" + Date.now().toString(36) + rnd(1e4).toString(36), id: "lighter", count: 1 };
    }
    return { slots: slots, respawnAt: Date.now() + BOX_RESPAWN_MS, lootedAt: 0, empty: !slots.some(Boolean) };
  }
  box(id) {
    const w = this.store();
    let b = w.boxes[id];
    if (!b || !Array.isArray(b.slots)) { b = w.boxes[id] = this.makeBox(id); worldDirty = true; }
    return b;
  }
  villageSendBox(id) {
    const b = this.box(id);
    this.broadcast("box", { id: id, slots: b.slots, respawnAt: b.respawnAt });
  }
  boxOpen(client, key, d) {
    const id = this.boxId(d.id);
    const b = this.box(id);
    this.send(client, "box", { id: id, slots: b.slots, respawnAt: b.respawnAt });
  }
  boxTake(client, key, d) {
    const id = this.boxId(d.id);
    const b = this.box(id);
    const slot = cleanInt(d.slot, 0, 7);
    const it = b.slots[slot];
    if (!it) return;
    const p = this.player(key);
    const it2 = cleanItem(it);
    const copy = { ...it2 };
    if (!addToInv(p.inv, copy)) { this.note(key, "INVENTORY FULL"); return; }
    b.slots[slot] = null;
    if (!b.slots.some(Boolean)) { b.respawnAt = Date.now() + BOX_RESPAWN_MS; b.lootedAt = Date.now(); }
    worldDirty = true;
    this.apply(key);
    this.villageSendBox(id);
    this.save(false);
  }
  boxPut(client, key, d) {
    const id = this.boxId(d.id);
    const b = this.box(id);
    const p = this.player(key);
    const at = findInInv(p.inv, cleanStr(d.uid, 40));
    if (at < 0) return;
    const slot = cleanInt(d.slot, 0, 7);
    if (b.slots[slot]) return;
    const it = p.inv[at];
    if (!it) return;
    b.slots[slot] = { ...it, count: Math.min(it.count || 1, 1) };
    if ((it.count || 1) > 1) it.count = (it.count || 1) - 1; else p.inv[at] = null;
    worldDirty = true;
    this.apply(key);
    this.villageSendBox(id);
    this.save(false);
  }

  // ---- ground drops --------------------------------------------------------
  dropItem(client, key, d) {
    const p = this.player(key);
    const at = findInInv(p.inv, cleanStr(d.uid, 40));
    if (at < 0) return;
    const it = p.inv[at];
    if (!it) return;
    const take = Math.min(it.count || 1, cleanInt(d.count, 1, 1000));
    const out = { ...it, count: take };
    if ((it.count || 1) > take) it.count = (it.count || 1) - take; else p.inv[at] = null;
    const w = this.store();
    const pos = this.playerPos(key);
    w.drops.push({
      uid: "d" + Date.now().toString(36) + (++this.seq).toString(36),
      item: out, x: pos.x, y: pos.y, z: pos.z, at: Date.now()
    });
    if (w.drops.length > 80) w.drops.splice(0, w.drops.length - 80);
    worldDirty = true;
    this.apply(key);
    this.broadcast("drops", { list: w.drops });
    this.save(false);
  }
  // hand an item to another player standing right there (face to face)
  giveItem(client, key, d) {
    const p = this.player(key);
    const at = findInInv(p.inv, cleanStr(d.uid, 40));
    if (at < 0) return;
    const toSid = cleanStr(d.to, 40);
    const toKey = this.keyOfSession(toSid);
    if (!toKey || toKey === key) return;
    const a = this.playerPos(key), b = this.playerPos(toKey);
    if (Math.hypot(a.x - b.x, a.z - b.z) > 4.5) { this.note(key, "TOO FAR"); return; }
    const tp = this.player(toKey);
    const it = { ...p.inv[at] };
    if (!addToInv(tp.inv, it)) { this.note(key, "THEIR HANDS ARE FULL"); return; }
    p.inv[at] = null;
    worldDirty = true;
    this.apply(key); this.apply(toKey);
    this.note(key, "HANDED IT OVER");
    // a lit blunt handed over is taken lit in the other player's hand: their
    // client is told which item it is and lights it straight away
    if (d.lit && it.id === "blunt") this.sendKey(toKey, "blunt", { on: 1, uid: it.uid });
    this.save(false);
  }
  dropTake(client, key, d) {
    const w = this.store();
    const uid = cleanStr(d.id, 40);
    const i = w.drops.findIndex((x) => x.uid === uid);
    if (i < 0) return;
    const it = w.drops[i];
    const p = this.player(key);
    const pos = this.playerPos(key);
    if (Math.hypot(pos.x - it.x, pos.z - it.z) > 4.5) { this.note(key, "TOO FAR"); return; }
    const copy = cleanItem(it.item);
    if (!addToInv(p.inv, copy)) { this.note(key, "INVENTORY FULL"); return; }
    w.drops.splice(i, 1);
    worldDirty = true;
    this.apply(key);
    this.broadcast("drops", { list: w.drops });
    this.save(false);
  }
  // where a player is right now: the room's own live player state when the
  // client has sent one (the saved bundle's position is only from the last
  // save, so a hand-over next to the other player used to read as TOO FAR)
  playerPos(key) {
    const s = (this.room.rpStore || {})[key] || {};
    const sid = this.sessionOf(key);
    const pl = sid && this.room.state && this.room.state.players ? this.room.state.players.get(sid) : null;
    const seen = !!(sid && this.room.lastStateAt && this.room.lastStateAt.get(sid));
    if (pl && seen && typeof pl.x === "number" && isFinite(pl.x) && typeof pl.z === "number" && isFinite(pl.z)) {
      return { x: pl.x, y: (typeof pl.y === "number" && isFinite(pl.y)) ? pl.y : 0, z: pl.z };
    }
    return {
      x: typeof s.x === "number" ? s.x : (pl ? pl.x : 0),
      y: typeof s.y === "number" ? s.y : 0,
      z: typeof s.z === "number" ? s.z : (pl ? pl.z : 0)
    };
  }

  // ---- shops ---------------------------------------------------------------
  shopKind(shop) {
    return SHOP_KINDS[Math.abs(shop | 0) % SHOP_KINDS.length];
  }
  shopDef(shop, trap) {
    const kind = trap ? "trap" : this.shopKind(shop);
    const w = this.store();
    const id = "s" + (Math.abs(shop | 0) % 16) + (trap ? "t" : "");
    let st = w.shops[id];
    if (!st || typeof st !== "object") st = w.shops[id] = { sold: {}, restockAt: Date.now() + RESTOCK_MS };
    if (Date.now() >= (st.restockAt || 0)) { st.sold = {}; st.restockAt = Date.now() + RESTOCK_MS; worldDirty = true; }
    const items = [];
    const list = SHOP_STOCK[kind] || SHOP_STOCK.corner;
    for (let i = 0; i < list.length; i++) {
      const line = list[i];
      const key = line[0];
      if (kind !== "trap" && key.indexOf("greenleaf") === 0) continue;
      let def;
      if (key.indexOf("gun:") === 0) {
        const g = key.slice(4);
        const base = GUNS[g] ? 1 : 0;
        const sold = st.sold[key] | 0;
        def = { id: "weapon", gun: g, count: Math.max(0, base - sold), price: GUNS[g].price, name: g.toUpperCase() };
      } else if (key.indexOf("clothes:") === 0) {
        // the whole rack: every style of the slot on sale, one line each
        const slot = key.slice(8);
        const total = CLOTHES_SLOTS[slot] || 8;
        for (let k = 0; k < total; k++) {
          const ck = key + ":" + k;
          const sold = st.sold[ck] | 0;
          items.push({
            id: "wear_" + slot, slot: slot, style: String(k), key: ck,
            count: Math.max(0, 99 - sold), price: CLOTHES_PRICE, name: "CLOTHING"
          });
        }
        continue;
      } else {
        const base = line[1] | 0;
        const sold = st.sold[key] | 0;
        def = { id: key, count: Math.max(0, base - sold), price: ITEMS[key].price, name: key.toUpperCase() };
      }
      items.push(def);
    }
    return { id: id, kind: kind, items: items, restockAt: st.restockAt, buy: kind === "pawn" ? ["greenleaf"] : [], pct: 0.5 };
  }
  shopOpen(client, key, d) {
    const shop = cleanInt(d.shop, 0, 9999);
    this.send(client, "shop", this.shopDef(shop, !!d.trap));
  }
  shopIdOf(shop) { return "s" + (Math.abs(shop | 0) % 16); }
  shopBuy(client, key, d) {
    const shop = cleanInt(d.shop, 0, 9999);
    const trap = !!d.trap;
    const def = this.shopDef(shop, trap);
    const line = String(d.key || "");
    const n = cleanInt(d.n, 1, 20);
    const p = this.player(key);
    let price = 0, item = null, stKey = line;
    const lineKey = (x) => (x.id === "weapon" ? "gun:" + x.gun
      : (String(x.id).indexOf("wear_") === 0 ? (x.key || ("clothes:" + x.slot)) : x.id));
    const row = def.items.find((x) => lineKey(x) === line);
    if (!row) { this.note(key, "NOT SOLD HERE"); return; }
    if ((row.count | 0) < n) { this.note(key, "OUT OF STOCK"); return; }
    if (row.id === "weapon") {
      price = row.price;
      const g = row.gun;
      item = { id: "weapon", gun: g, attach: rndAttach(g), count: 1, ammo: GUNS[g].ammo === "pistol" ? 12 : 20 };
    } else if (row.id.indexOf("wear_") === 0) {
      const slot = row.slot;
      const total = CLOTHES_SLOTS[slot] || 8;
      const given = (row.style !== undefined && row.style !== null && row.style !== "") ? (parseInt(row.style, 10) | 0) : rnd(total);
      price = row.price;
      item = { id: row.id, style: String(((given % total) + total) % total), attach: "", count: 1 };
    } else if (row.id === "ammo_pistol" || row.id === "ammo_rifle") {
      const bundle = 30;
      price = Math.ceil(row.price * bundle * n);
      item = { id: row.id, count: bundle * n };
    } else {
      price = row.price * n;
      item = { id: row.id, count: n };
    }
    if (p.money < price) { this.note(key, "NOT ENOUGH CASH"); return; }
    const it = cleanItem(item);
    it.uid = "b" + Date.now().toString(36) + (++this.seq).toString(36);
    const copy = { ...it };
    if (!addToInv(p.inv, copy)) { this.note(key, "INVENTORY FULL"); return; }
    p.money -= price;
    const w = this.store();
    const st = w.shops[def.id];
    st.sold[stKey] = (st.sold[stKey] | 0) + n;
    worldDirty = true;
    this.apply(key);
    this.send(client, "shop", this.shopDef(shop, trap));
    this.note(key, "BOUGHT " + it.id.toUpperCase());
    this.save(false);
  }
  shopSell(client, key, d) {
    const shop = cleanInt(d.shop, 0, 9999);
    const kind = d.trap ? "trap" : this.shopKind(shop);
    const p = this.player(key);
    const uid = cleanStr(d.uid, 40);
    const at = findInInv(p.inv, uid);
    if (at < 0) return;
    const it = p.inv[at];
    if (!it) return;
    const id = it.id;
    let unit = 0;
    if (id === "greenleaf") unit = ITEMS.greenleaf.sell;
    else if (kind === "pawn" && ITEMS[id]) unit = ITEMS[id].sell;
    else if (kind === "pawn" && id === "weapon") unit = 0;
    if (!(unit > 0)) { this.note(key, "THEY WON'T BUY THAT"); return; }
    const want = Math.min(it.count || 1, cleanInt(d.count, 1, 1000));
    const removed = removeAt(p.inv, at, want);
    if (!removed) return;
    const pay = Math.round(unit * removed.count * 1.0);
    p.money += pay;
    worldDirty = true;
    this.apply(key);
    this.note(key, "SOLD " + removed.count + " FOR $" + pay);
    this.save(false);
  }
  gunAttach(client, key, d) {
    const p = this.player(key);
    const at = findInInv(p.inv, cleanStr(d.uid, 40));
    if (at < 0) return;
    const it = p.inv[at];
    if (!it || it.id !== "weapon") return;
    const slot = cleanInt(d.slot, 0, 4);
    const att = cleanInt(d.att, 0, 3);
    const cost = ATT_PRICE[slot] || 200;
    if (p.money < cost) { this.note(key, "NOT ENOUGH CASH"); return; }
    const bits = String(it.attach || "00000").padEnd(5, "0").split("");
    if (bits[slot] === String(att)) return;
    bits[slot] = String(att);
    it.attach = bits.join("");
    if (att > 0) p.money -= cost;
    worldDirty = true;
    this.apply(key);
    this.note(key, att > 0 ? "FITTED " + ATT_NAMES[slot] : "REMOVED " + ATT_NAMES[slot]);
    this.save(false);
  }

  // ---- bank ---------------------------------------------------------------
  bank(client, key, d) {
    const p = this.player(key);
    const amt = cleanInt(d.amount, 0, 100000000);
    if (d.op === "deposit") {
      if (p.money < amt || amt <= 0) { this.note(key, "NOT ENOUGH CASH"); return; }
      p.money -= amt; p.bank += amt;
    } else if (d.op === "withdraw") {
      if (p.bank < amt || amt <= 0) { this.note(key, "NOT ENOUGH IN BANK"); return; }
      p.bank -= amt; p.money += amt;
    } else {
      this.send(client, "bank", { money: p.money, bank: p.bank });
      return;
    }
    worldDirty = true;
    p.dirtyBank = true;
    this.apply(key);
    this.send(client, "bank", { money: p.money, bank: p.bank });
    this.note(key, d.op === "deposit" ? "DEPOSITED $" + amt : "WITHDREW $" + amt);
    this.save(false);
  }

  // ---- jobs (the board at the station) -------------------------------------
  jobSpots() {
    // job destinations come from the station + store doors the client reported
    const s = (this.room.rpStore || {}).__spots;
    if (Array.isArray(s) && s.length) return s;
    return [
      { x: 180, z: 40 }, { x: -210, z: 120 }, { x: 90, z: -260 },
      { x: -60, z: 300 }, { x: 310, z: -140 }, { x: -320, z: -60 }
    ];
  }
  makeJobs(key, p) {
    const spots = this.jobSpots();
    const kinds = ["DELIVERY", "CAB FARE", "STORE RUN"];
    const list = [];
    const seed = Math.abs(hashStr(key)) % 97;
    for (let i = 0; i < 3; i++) {
      const k = kinds[(seed + i) % 3];
      const to = spots[(seed + i * 7) % spots.length];
      const pay = k === "CAB FARE" ? 140 + ((seed + i) % 3) * 60 : 90 + ((seed + i) % 4) * 45;
      list.push({
        id: "j" + (seed + i),
        kind: k,
        title: k === "DELIVERY" ? "DELIVERY RUN" : (k === "CAB FARE" ? "CAB FARE" : "STORE RUN"),
        pay: pay,
        to: { x: Math.round(to.x), z: Math.round(to.z) }
      });
    }
    return list;
  }
  jobList(client, key) {
    const p = this.player(key);
    const jobs = this.makeJobs(key, p);
    this.send(client, "jobs", { list: jobs, active: p.job || null });
  }
  jobTake(client, key, d) {
    const p = this.player(key);
    const jobs = this.makeJobs(key, p);
    const job = jobs.find((j) => j.id === String(d.id || ""));
    if (!job) return;
    p.job = job;
    worldDirty = true;
    this.send(client, "jobs", { list: jobs, active: p.job });
    this.note(key, "JOB TAKEN · $" + job.pay);
  }
  jobDone(client, key, d) {
    const p = this.player(key);
    const job = p.job;
    if (!job || job.id !== String(d.id || "")) return;
    const pos = this.playerPos(key);
    if (Math.hypot(pos.x - job.to.x, pos.z - job.to.z) > 7) { this.note(key, "GET TO THE MARKER"); return; }
    p.money += job.pay | 0;
    p.jobCount = (p.jobCount | 0) + 1;
    p.job = null;
    worldDirty = true;
    this.apply(key);
    this.send(client, "jobs", { list: this.makeJobs(key, p), active: null });
    this.note(key, "JOB PAID $" + job.pay);
    this.save(false);
  }
  jobCancel(client, key) {
    const p = this.player(key);
    p.job = null;
    worldDirty = true;
    this.send(client, "jobs", { list: this.makeJobs(key, p), active: null });
  }

  // ---- marketplace ---------------------------------------------------------
  marketList(client, key) {
    const w = this.store();
    this.send(client, "market", { list: w.market, money: this.player(key).money, bank: this.player(key).bank });
  }
  marketSell(client, key, d) {
    const p = this.player(key);
    const at = findInInv(p.inv, cleanStr(d.uid, 40));
    if (at < 0) return;
    const it = p.inv[at];
    if (!it) return;
    const price = cleanInt(d.price, 1, 1000000);
    const w = this.store();
    const listing = {
      id: "m" + Date.now().toString(36) + (++this.seq).toString(36),
      seller: key, sellerName: this.nameOf(key),
      item: { ...it }, price: price, at: Date.now()
    };
    p.inv[at] = null;
    w.market.push(listing);
    if (w.market.length > 60) w.market.splice(0, w.market.length - 60);
    worldDirty = true;
    this.apply(key);
    this.broadcast("market", { list: w.market, money: p.money, bank: p.bank });
    this.note(key, "LISTED FOR $" + price);
    this.save(false);
  }
  marketBuy(client, key, d) {
    const w = this.store();
    const id = cleanStr(d.id, 40);
    const i = w.market.findIndex((x) => x.id === id);
    if (i < 0) return;
    const listing = w.market[i];
    const p = this.player(key);
    if (listing.seller === key) { this.note(key, "YOUR OWN LISTING"); return; }
    if (p.money < listing.price) { this.note(key, "NOT ENOUGH CASH"); return; }
    const copy = cleanItem(listing.item);
    if (!addToInv(p.inv, copy)) { this.note(key, "INVENTORY FULL"); return; }
    p.money -= listing.price;
    w.market.splice(i, 1);
    const sp = this.player(listing.seller);
    sp.money += listing.price;
    worldDirty = true;
    this.apply(key);
    if (this.clientOf(listing.seller)) this.apply(listing.seller);
    this.broadcast("market", { list: w.market, money: p.money, bank: p.bank });
    this.note(key, "BOUGHT " + cleanItem(listing.item).id.toUpperCase());
    this.save(false);
  }
  marketCancel(client, key, d) {
    const w = this.store();
    const id = cleanStr(d.id, 40);
    const i = w.market.findIndex((x) => x.id === id);
    if (i < 0) return;
    const listing = w.market[i];
    if (listing.seller !== key) return;
    const p = this.player(key);
    const copy = cleanItem(listing.item);
    if (!addToInv(p.inv, copy)) { this.note(key, "INVENTORY FULL"); return; }
    w.market.splice(i, 1);
    worldDirty = true;
    this.apply(key);
    this.broadcast("market", { list: w.market, money: p.money, bank: p.bank });
    this.save(false);
  }

  // ---- face-to-face trading (server escrow, both confirm) ------------------
  trade(client, key, d) {
    const op = String(d.op || "");
    const now = Date.now();
    const sid = client.sessionId;
    if (op === "req") {
      const toKey = this.keyOfSession(cleanStr(d.to, 40));
      if (!toKey || toKey === key) return;
      const id = "t" + now.toString(36) + (++this.seq).toString(36);
      this.trades.set(id, {
        id: id, a: key, b: toKey, aSid: sid, bSid: cleanStr(d.to, 40),
        offerA: [], offerB: [], cashA: 0, cashB: 0, okA: false, okB: false, at: now
      });
      this.send(client, "trade", { op: "wait", id: id });
      this.sendKey(toKey, "trade", { op: "req", id: id, from: sid, fromKey: key, name: this.nameOf(key) });
      return;
    }
    const t = this.trades.get(cleanStr(d.id, 40));
    if (!t) return;
    if (key !== t.a && key !== t.b) return;
    const isA = key === t.a;
    const other = isA ? t.b : t.a;
    const state = () => ({
      op: "state", id: t.id, a: t.a, b: t.b, aSid: t.aSid, bSid: t.bSid,
      offerA: t.offerA, offerB: t.offerB, cashA: t.cashA, cashB: t.cashB,
      okA: t.okA, okB: t.okB, aName: this.nameOf(t.a), bName: this.nameOf(t.b)
    });
    const both = () => { this.sendKey(t.a, "trade", state()); this.sendKey(t.b, "trade", state()); };
    if (op === "accept") {
      // the player who was asked accepts: both sides get the trade window
      if (isA) return;
      both();
      return;
    }
    if (op === "decline" || op === "cancel") {
      this.returnTrade(t);
      this.trades.delete(t.id);
      return;
    }
    if (op === "offer") {
      // move an item from the player's inventory into escrow (their offer box)
      const p = this.player(key);
      const uid = cleanStr(d.uid, 40);
      const at = findInInv(p.inv, uid);
      if (at < 0) return;
      const it = p.inv[at];
      if (!it) return;
      const side = isA ? "offerA" : "offerB";
      if (t[side].length >= 6) { this.note(key, "OFFER FULL"); return; }
      t[side].push({ uid: "e" + Date.now().toString(36) + (++this.seq).toString(36), ...cleanItem(it) });
      p.inv[at] = null;
      t.okA = false; t.okB = false;
      worldDirty = true;
      this.apply(key);
      both();
      return;
    }
    if (op === "unoffer") {
      const side = isA ? "offerA" : "offerB";
      const p = this.player(key);
      const i = t[side].findIndex((x) => x.uid === cleanStr(d.uid, 40));
      if (i < 0) return;
      const it = cleanItem(t[side][i]);
      if (!addToInv(p.inv, it)) { this.note(key, "INVENTORY FULL"); return; }
      t[side].splice(i, 1);
      t.okA = false; t.okB = false;
      worldDirty = true;
      this.apply(key);
      both();
      return;
    }
    if (op === "cash") {
      const p = this.player(key);
      const amt = Math.min(p.money, cleanInt(d.amount, 0, 100000000));
      if (isA) t.cashA = amt; else t.cashB = amt;
      t.okA = false; t.okB = false;
      both();
      return;
    }
    if (op === "confirm") {
      const p = this.player(key);
      const amt = isA ? t.cashA : t.cashB;
      if (amt > p.money) { this.note(key, "NOT ENOUGH CASH"); return; }
      if (isA) t.okA = true; else t.okB = true;
      if (t.okA && t.okB) {
        // swap: each side's escrow + cash goes to the other player
        const pa = this.player(t.a), pb = this.player(t.b);
        const moveTo = (from, to, list, cash) => {
          for (let i = 0; i < list.length; i++) {
            const it = cleanItem(list[i]);
            if (it) addToInv(to.inv, it);
          }
          from.money -= cash; to.money += cash;
        };
        moveTo(pa, pb, t.offerA, t.cashA);
        moveTo(pb, pa, t.offerB, t.cashB);
        worldDirty = true;
        this.trades.delete(t.id);
        this.apply(t.a); this.apply(t.b);
        this.sendKey(t.a, "trade", { op: "done", id: t.id });
        this.sendKey(t.b, "trade", { op: "done", id: t.id });
        this.save(false);
        return;
      }
      both();
      return;
    }
  }
  returnTrade(t) {
    const pa = this.player(t.a), pb = this.player(t.b);
    for (let i = 0; i < t.offerA.length; i++) { const it = cleanItem(t.offerA[i]); if (it) addToInv(pa.inv, it); }
    for (let i = 0; i < t.offerB.length; i++) { const it = cleanItem(t.offerB[i]); if (it) addToInv(pb.inv, it); }
    this.apply(t.a); this.apply(t.b);
    this.sendKey(t.a, "trade", { op: "closed", id: t.id });
    this.sendKey(t.b, "trade", { op: "closed", id: t.id });
  }

  // ---- social feed (Twitter / Instagram) + DMs ----------------------------
  // every player owns one real New York phone number, kept for good: the same
  // number on every visit (212 / 917 / 646 / 347 / 929)
  phoneOf(key) {
    const p = this.player(key);
    if (typeof p.phone !== "string" || !p.phone) {
      const h = Math.abs(hashStr("nyc-phone|" + key));
      const area = ["212", "917", "646", "347", "929"][h % 5];
      const mid = 200 + ((h >> 3) % 800);
      const last = 1000 + ((h >> 7) % 9000);
      p.phone = area + "-" + String(mid).padStart(3, "0") + "-" + String(last).slice(0, 4);
      worldDirty = true;
    }
    return p.phone;
  }
  profileOf(key) {
    const s = this.store().social;
    const name = this.nameOf(key);
    let pr = s.profiles && s.profiles[key];
    if (!pr) {
      if (!s.profiles) s.profiles = {};
      pr = s.profiles[key] = {
        handle: "@" + (name.replace(/[^a-zA-Z0-9]/g, "").slice(0, 14) || "newyorker").toLowerCase(),
        bio: "", avatar: rnd(6) * 1
      };
    }
    pr.name = name;
    pr.phone = this.phoneOf(key);
    return pr;
  }
  postOut(p) {
    const s = this.store().social;
    const key = p.by;
    const pr = this.profileOf(key);
    return {
      id: p.id, by: key, name: pr.name, handle: pr.handle, phone: pr.phone, avatar: pr.avatar,
      text: p.text, img: p.img || "", at: p.at,
      likes: Object.keys(p.likes || {}).length,
      liked: false,
      reposts: p.reposts || 0,
      comments: (p.comments || []).map((c) => ({
        by: c.by, name: this.profileOf(c.by).name, text: c.text, at: c.at
      })),
      kind: p.kind || "post"
    };
  }
  social(client, key, d) {
    const s = this.store().social;
    const op = String(d.op || "");
    const sendFeed = (to) => {
      const c = to || client;
      const list = s.posts.slice(-40).map((p) => this.postOut(p));
      const follows = s.follows[key] || [];
      this.send(c, "soc", {
        op: "feed", posts: list, follows: follows,
        me: this.profileOf(key), money: this.player(key).money
      });
    };
    if (op === "feed") { sendFeed(); return; }
    if (op === "post") {
      const text = cleanStr(d.text, 200);
      const img = cleanStr(d.img, 400000);
      if (!text && !img) return;
      const post = {
        id: "p" + Date.now().toString(36) + (++this.seq).toString(36),
        by: key, text: text, img: img.length > 2 ? img : "", at: Date.now(),
        likes: {}, reposts: 0, comments: [], kind: d.kind === "gram" ? "gram" : "post"
      };
      s.posts.push(post);
      if (s.posts.length > SOCIAL_MAX_POSTS) s.posts.splice(0, s.posts.length - SOCIAL_MAX_POSTS);
      worldDirty = true;
      this.broadcast("soc", { op: "new", post: this.postOut(post) });
      sendFeed();
      this.save(false);
      return;
    }
    if (op === "like") {
      const post = s.posts.find((p) => p.id === String(d.id || ""));
      if (!post) return;
      post.likes = post.likes || {};
      if (post.likes[key]) delete post.likes[key]; else post.likes[key] = 1;
      worldDirty = true;
      this.broadcast("soc", { op: "update", post: this.postOut(post) });
      sendFeed();
      return;
    }
    if (op === "comment") {
      const post = s.posts.find((p) => p.id === String(d.id || ""));
      if (!post) return;
      const text = cleanStr(d.text, 120);
      if (!text) return;
      post.comments = post.comments || [];
      post.comments.push({ by: key, text: text, at: Date.now() });
      if (post.comments.length > 30) post.comments.splice(0, post.comments.length - 30);
      worldDirty = true;
      this.broadcast("soc", { op: "update", post: this.postOut(post) });
      sendFeed();
      return;
    }
    if (op === "repost") {
      const post = s.posts.find((p) => p.id === String(d.id || ""));
      if (!post) return;
      post.reposts = (post.reposts | 0) + 1;
      const copy = {
        id: "p" + Date.now().toString(36) + (++this.seq).toString(36),
        by: key, text: "RT " + (post.text || "").slice(0, 160), img: "", at: Date.now(),
        likes: {}, reposts: 0, comments: [], kind: "post"
      };
      s.posts.push(copy);
      if (s.posts.length > SOCIAL_MAX_POSTS) s.posts.splice(0, s.posts.length - SOCIAL_MAX_POSTS);
      worldDirty = true;
      this.broadcast("soc", { op: "new", post: this.postOut(copy) });
      sendFeed();
      return;
    }
    if (op === "del") {
      const i = s.posts.findIndex((p) => p.id === String(d.id || "") && p.by === key);
      if (i < 0) return;
      s.posts.splice(i, 1);
      worldDirty = true;
      sendFeed();
      return;
    }
    if (op === "follow") {
      const target = cleanStr(d.by, 40);
      if (!target || target === key) return;
      const list = s.follows[key] = s.follows[key] || [];
      const i = list.indexOf(target);
      if (i >= 0) list.splice(i, 1); else list.push(target);
      s.follows[key] = list.slice(0, 200);
      worldDirty = true;
      sendFeed();
      return;
    }
    if (op === "profile") {
      const pr = this.profileOf(key);
      if (typeof d.bio === "string") pr.bio = cleanStr(d.bio, 120);
      if (typeof d.handle === "string" && d.handle) pr.handle = "@" + cleanStr(d.handle.replace(/^@+/, ""), 16).toLowerCase();
      if (d.avatar !== undefined) pr.avatar = cleanInt(d.avatar, 0, 9);
      worldDirty = true;
      sendFeed();
      return;
    }
    if (op === "people") {
      // everyone online right now (contacts app)
      const people = [];
      const list = this.room.clients || [];
      for (let i = 0; i < list.length; i++) {
        const c = list[i];
        const k = this.keyOf(c);
        if (!k) continue;
        const pl = this.room.state.players.get(c.sessionId);
        const pr = this.profileOf(k);
        people.push({
          sid: c.sessionId, key: k, name: pl ? pl.name : pr.name,
          handle: pr.handle, avatar: pr.avatar, phone: this.phoneOf(k), x: pl ? pl.x : 0, z: pl ? pl.z : 0
        });
      }
      this.send(client, "soc", { op: "people", people: people });
      return;
    }
  }
  dm(client, key, d) {
    const s = this.store().social;
    const op = String(d.op || "");
    if (op === "list") {
      const mine = s.dms.filter((m) => m.from === key || m.to === key).slice(-120);
      this.send(client, "dm", { op: "list", list: mine, me: key });
      return;
    }
    if (op === "send") {
      const toKey = this.keyOfSession(cleanStr(d.to, 40));
      const text = cleanStr(d.text, 240);
      if (!toKey || !text) return;
      const m = { id: "d" + Date.now().toString(36) + (++this.seq).toString(36), from: key, to: toKey, text: text, at: Date.now() };
      s.dms.push(m);
      if (s.dms.length > 400) s.dms.splice(0, s.dms.length - 400);
      worldDirty = true;
      const out = { ...m, fromName: this.nameOf(key), toSid: cleanStr(d.to, 40), fromSid: client.sessionId };
      this.send(client, "dm", { op: "msg", m: out });
      this.sendKey(toKey, "dm", { op: "msg", m: out });
      this.save(false);
    }
  }

  // ---- WebRTC signaling (FaceTime + proximity voice) ----------------------
  relaySig(client, d) {
    const to = cleanStr(d.to, 40);
    if (!to) return;
    this.sendSession(to, "sig", {
      from: client.sessionId, key: this.keyOf(client),
      kind: cleanStr(d.kind, 8) || "voice",
      call: cleanStr(d.call, 8),
      sdp: d.sdp || null, cand: d.cand || null
    });
  }
  relayLive(client, d) {
    // low-fps live frames + live on/off, relayed to everyone else in the room;
    // a FaceTime call's frames carry the peer they are for
    const out = {
      from: client.sessionId, key: this.keyOf(client),
      name: this.nameOf(this.keyOf(client)),
      on: d.on ? 1 : 0, jpg: typeof d.jpg === "string" ? cleanStr(d.jpg, 90000) : "",
      to: cleanStr(d.to, 40), call: cleanStr(d.call, 8),
      text: cleanStr(d.text, 100), kind: cleanStr(d.kind, 8), like: d.like ? 1 : 0
    };
    this.broadcast("live", out, { except: client });
  }
  // lit blunt: every client shows the blunt in the hand of the player who lit
  // it (light / put out / pass / toss), relayed to everyone else in the room
  relaySmoke(client, d) {
    const out = {
      from: client.sessionId, key: this.keyOf(client),
      name: this.nameOf(this.keyOf(client)),
      on: d.on ? 1 : 0
    };
    this.broadcast("smoke", out, { except: client });
  }
  // sipping a cup of lean: same idea, the cup shows in the hand of the player
  // who started it on every other client
  relaySip(client, d) {
    const out = {
      from: client.sessionId, key: this.keyOf(client),
      name: this.nameOf(this.keyOf(client)),
      on: d.on ? 1 : 0
    };
    this.broadcast("sip", out, { except: client });
  }

  // ---- cars ---------------------------------------------------------------
  car(client, key, d) {
    const w = this.store();
    const op = String(d.op || "");
    if (op === "list") { this.send(client, "car", { op: "list", cars: w.cars }); return; }
    if (op === "spawn") {
      const model = cleanStr(d.model, 16);
      const id = "c" + Date.now().toString(36) + (++this.seq).toString(36);
      const x = +d.x || 0, y = +d.y || 0, z = +d.z || 0, yaw = +d.yaw || 0;
      w.cars.push({
        id: id, model: model, x: x, y: y, z: z, yaw: yaw,
        color: cleanStr(d.color, 12) || "0", plate: cleanStr(d.plate, 16), fuel: 1, dmg: 0,
        locked: d.locked === 0 ? 0 : 1,
        host: client.sessionId, hostKey: key, owner: key, at: Date.now()
      });
      if (w.cars.length > 60) w.cars.splice(0, w.cars.length - 60);
      worldDirty = true;
      this.broadcast("car", {
        op: "spawn",
        car: w.cars[w.cars.length - 1]
      });
      this.save(false);
      return;
    }
    const car = w.cars.find((c) => c.id === cleanStr(d.id, 40));
    if (!car) return;
    if (op === "claim") {
      // take the wheel: this client simulates the car from now on
      car.host = client.sessionId; car.hostKey = key; car.driver = key;
      if (Array.isArray(car.riders)) car.riders = car.riders.filter((k) => k !== key);
      worldDirty = true;
      this.broadcast("car", { op: "pose", id: car.id, x: car.x, y: car.y, z: car.z, yaw: car.yaw, host: car.host, fuel: car.fuel, dmg: car.dmg, color: car.color, driver: car.driver, riders: car.riders || [] });
      return;
    }
    if (op === "ride") {
      // climb in beside the driver: the host still drives, this rider comes along
      if (!car.host || car.driver === key) return;
      if (!Array.isArray(car.riders)) car.riders = [];
      if (car.riders.indexOf(key) < 0) car.riders.push(key);
      this.broadcast("car", { op: "pose", id: car.id, x: car.x, y: car.y, z: car.z, yaw: car.yaw, host: car.host, fuel: car.fuel, dmg: car.dmg, color: car.color, driver: car.driver || "", riders: car.riders });
      return;
    }
    if (op === "unride") {
      if (Array.isArray(car.riders)) car.riders = car.riders.filter((k) => k !== key);
      return;
    }
    if (op === "pose") {
      if (car.host !== client.sessionId) return;
      const now = Date.now();
      if (now - (this.carAt.get(car.id) || 0) < 70) return;
      this.carAt.set(car.id, now);
      car.x = +d.x || 0; car.y = +d.y || 0; car.z = +d.z || 0; car.yaw = +d.yaw || 0;
      if (typeof d.fuel === "number") car.fuel = clampNum(d.fuel, 0, 1);
      if (typeof d.dmg === "number") car.dmg = clampNum(d.dmg, 0, 1);
      if (typeof d.color === "string") car.color = cleanStr(d.color, 12);
      worldDirty = true;
      this.broadcast("car", {
        op: "pose", id: car.id, x: car.x, y: car.y, z: car.z, yaw: car.yaw,
        host: car.host, fuel: car.fuel, dmg: car.dmg, color: car.color, driver: car.driver || "",
        riders: car.riders || []
      }, { except: client });
      return;
    }
    if (op === "lock") {
      // the owner's key fob: lock or unlock their car for everyone
      if (car.owner !== key) return;
      car.locked = d.locked ? 1 : 0;
      worldDirty = true;
      this.broadcast("car", { op: "lock", id: car.id, locked: car.locked });
      this.save(false);
      return;
    }
    if (op === "call") {
      // the owner calls their car: it parks right beside them (never while driven)
      if (car.owner !== key || car.host) return;
      if (!Number.isFinite(+d.x) || !Number.isFinite(+d.z)) return;
      car.x = +d.x || 0; car.y = +d.y || 0; car.z = +d.z || 0; car.yaw = +d.yaw || 0;
      worldDirty = true;
      this.broadcast("car", { op: "pose", id: car.id, x: car.x, y: car.y, z: car.z, yaw: car.yaw, host: "", fuel: car.fuel, dmg: car.dmg, color: car.color, driver: "" });
      this.save(false);
      return;
    }
    if (op === "park") {
      if (car.host !== client.sessionId) return;
      car.x = +d.x || car.x; car.y = +d.y || car.y; car.z = +d.z || car.z; car.yaw = +d.yaw || car.yaw;
      if (typeof d.fuel === "number") car.fuel = clampNum(d.fuel, 0, 1);
      if (typeof d.dmg === "number") car.dmg = clampNum(d.dmg, 0, 1);
      car.host = ""; car.hostKey = ""; car.driver = ""; car.riders = [];
      worldDirty = true;
      this.broadcast("car", { op: "pose", id: car.id, x: car.x, y: car.y, z: car.z, yaw: car.yaw, host: "", fuel: car.fuel, dmg: car.dmg, color: car.color, driver: "" });
      this.save(false);
      return;
    }
    if (op === "remove") {
      if (car.owner !== key && car.hostKey !== key) return;
      const i = w.cars.indexOf(car);
      if (i >= 0) w.cars.splice(i, 1);
      worldDirty = true;
      this.broadcast("car", { op: "gone", id: car.id });
      this.save(false);
    }
  }

  // ---- life: leaderboard, bounties, duels ---------------------------------
  life(client, key, d) {
    const op = String(d.op || "");
    const p = this.player(key);
    if (op === "lb") {
      const rows = [];
      const store = this.room.rpStore || {};
      Object.keys(store).forEach((k) => {
        const s = store[k];
        if (!s || typeof s !== "object") return;
        if (!Array.isArray(s.inv)) return;
        rows.push({
          key: k, name: s.rpName || "NEW YORKER",
          cash: (s.money | 0) + (s.bank | 0),
          jobs: s.jobCount | 0, duels: s.duelsWon | 0, kills: s.kills | 0,
          bounty: s.bounty | 0
        });
      });
      rows.sort((a, b) => b.cash - a.cash);
      this.send(client, "life", { op: "lb", rows: rows.slice(0, 12), me: key });
      return;
    }
    if (op === "bounty") {
      const targetKey = cleanStr(d.target, 40);
      const amt = cleanInt(d.amount, 10, 100000);
      const t = this.player(targetKey);
      if (!targetKey || targetKey === key) { this.note(key, "PICK SOMEONE ELSE"); return; }
      if (p.money < amt) { this.note(key, "NOT ENOUGH CASH"); return; }
      p.money -= amt;
      t.bounty = (t.bounty | 0) + amt;
      if (!t.bountyBy) t.bountyBy = {};
      t.bountyBy[key] = (t.bountyBy[key] | 0) + amt;
      worldDirty = true;
      this.apply(key);
      this.broadcast("life", {
        op: "bounty", target: targetKey, targetSid: this.sessionOf(targetKey),
        amount: t.bounty, by: key, byName: this.nameOf(key)
      });
      this.note(key, "BOUNTY PLACED $" + amt);
      this.save(false);
      return;
    }
    if (op === "duel") {
      const sub = String(d.sub || "");
      if (sub === "req") {
        const toKey = this.keyOfSession(toKeyOr(d));
        if (!toKey || toKey === key) return;
        const stake = cleanInt(d.stake, 0, 100000);
        if (p.money < stake) { this.note(key, "NOT ENOUGH CASH"); return; }
        const id = "g" + Date.now().toString(36) + (++this.seq).toString(36);
        this.trades.set(id, {
          duel: true, id: id, a: key, b: toKey,
          aSid: client.sessionId, bSid: cleanStr(d.to, 40),
          stakeA: stake, stakeB: 0, hitsA: 0, hitsB: 0,
          okA: false, okB: false, at: Date.now()
        });
        this.sendKey(toKey, "trade", {
          op: "duel-req", id: id, from: client.sessionId, fromKey: key,
          name: this.nameOf(key), stake: stake
        });
        this.send(client, "trade", { op: "duel-wait", id: id });
        return;
      }
      const g = this.trades.get(cleanStr(d.id, 40));
      if (!g || !g.duel) return;
      if (key !== g.a && key !== g.b) return;
      const isA = key === g.a;
      if (sub === "accept") {
        if (!isA) return;
        const pb = this.player(g.b);
        if (pb.money < g.stakeA) { this.note(g.b, "NOT ENOUGH CASH"); this.trades.delete(g.id); this.sendKey(g.b, "trade", { op: "closed", id: g.id }); return; }
        g.okA = true; g.okB = true; g.at = Date.now();
        worldDirty = true;
        const st = { op: "duel-go", id: g.id, aSid: g.aSid, bSid: g.bSid, stake: g.stakeA, hitsA: 0, hitsB: 0, aName: this.nameOf(g.a), bName: this.nameOf(g.b) };
        this.sendKey(g.a, "trade", st);
        this.sendKey(g.b, "trade", st);
        return;
      }
      if (sub === "decline") { this.trades.delete(g.id); this.sendKey(g.a, "trade", { op: "duel-no", id: g.id }); return; }
      if (sub === "hit") {
        if (isA) g.hitsA++; else g.hitsB++;
        const need = 3;
        if (g.hitsA >= need || g.hitsB >= need || Date.now() - g.at > 120000) {
          const winner = g.hitsA >= g.hitsB ? g.a : g.b;
          const loser = winner === g.a ? g.b : g.a;
          const wp = this.player(winner), lp = this.player(loser);
          const pot = g.stakeA * 2;
          if (lp.money >= g.stakeA) { lp.money -= g.stakeA; wp.money += pot; }
          wp.duelsWon = (wp.duelsWon | 0) + 1;
          wp.kills = (wp.kills | 0) + 1;
          worldDirty = true;
          this.apply(winner); this.apply(loser);
          const out = { op: "duel-end", id: g.id, winner: winner === g.a ? g.aSid : g.bSid, name: this.nameOf(winner), stake: g.stakeA };
          this.sendKey(g.a, "trade", out);
          this.sendKey(g.b, "trade", out);
          this.trades.delete(g.id);
          this.save(false);
          return;
        }
        const out = { op: "duel-score", id: g.id, hitsA: g.hitsA, hitsB: g.hitsB };
        this.sendKey(g.a, "trade", out);
        this.sendKey(g.b, "trade", out);
        return;
      }
      if (sub === "quit") {
        const other = isA ? g.b : g.a;
        const op2 = this.player(other);
        op2.duelsWon = (op2.duelsWon | 0) + 1;
        worldDirty = true;
        this.apply(other);
        const out = { op: "duel-end", id: g.id, winner: other === g.a ? g.aSid : g.bSid, name: this.nameOf(other), stake: g.stakeA };
        this.sendKey(g.a, "trade", out);
        this.sendKey(g.b, "trade", out);
        this.trades.delete(g.id);
      }
      return;
    }
    if (op === "kill") {
      // player-reported down (a bounty claim / kill stat): the server awards it
      const targetKey = cleanStr(d.target, 40);
      const t = this.player(targetKey);
      if (!targetKey || targetKey === key) return;
      const reward = t.bounty | 0;
      if (reward > 0) {
        t.bounty = 0;
        p.money += reward;
        p.kills = (p.kills | 0) + 1;
        worldDirty = true;
        this.apply(key);
        this.broadcast("life", { op: "bounty-paid", target: targetKey, by: key, byName: this.nameOf(key), amount: reward });
        this.note(key, "BOUNTY CLAIMED $" + reward);
        this.save(false);
      }
    }
  }

  // ---- periodic world housekeeping -----------------------------------------
  tick(dt) {
    if (!this.loaded) return;
    this.tickAcc += dt || 0.1;
    if (this.tickAcc < 1) return;
    this.tickAcc = 0;
    const w = this.store();
    const now = Date.now();
    let changed = false;
    // dumpster loot respawns over time
    Object.keys(w.boxes).forEach((id) => {
      const b = w.boxes[id];
      if (!b) return;
      if (b.respawnAt && now >= b.respawnAt) {
        const nb = this.makeBox(id);
        w.boxes[id] = nb;
        changed = true;
        this.broadcast("box", { id: id, slots: nb.slots, respawnAt: nb.respawnAt });
      }
    });
    // ground drops time out
    const before = w.drops.length;
    w.drops = w.drops.filter((d) => now - (d.at || 0) < DROP_TTL_MS);
    if (w.drops.length !== before) { changed = true; this.broadcast("drops", { list: w.drops }); }
    // trades left open with a player who walked out are returned
    this.trades.forEach((t, id) => {
      if (now - (t.at || 0) > 180000) {
        if (t.duel) {
          this.trades.delete(id);
          const out = { op: "duel-end", id: id, winner: "", name: "", stake: 0 };
          this.sendKey(t.a, "trade", out); this.sendKey(t.b, "trade", out);
        } else {
          this.returnTrade(t);
          this.trades.delete(id);
        }
      }
    });
    if (changed) { worldDirty = true; this.save(false); }
  }
}

function toKeyOr(d) { return cleanStr(d.to, 40); }
function hashStr(s) {
  let h = 2166136261;
  s = String(s || "");
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h | 0;
}

export default RpWorld;
