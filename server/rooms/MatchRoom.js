// Stick Mayhem — Colyseus match room.
//
// One room is one lobby that becomes one match:
//   lobby   -> humans join, live counts + countdown are in the state
//   loading -> map is loading on every client, clients report "ready"
//   playing -> combat, server owns health, damage, kills, timers, storm, results
//   ended   -> winner is broadcast, room closes shortly after
//
// The server is authoritative for human health, all damage (human or bot target),
// eliminations / kill credits, the match clock, the Battle Royale storm, spawn
// slots and the match result. Bots are simulated by one client (the "bot host")
// with the game's existing AI and reported up at 12 Hz; the server still owns
// their health and decides when they die.
import { Room } from "colyseus";
import { MatchState, NetPlayer } from "./MatchState.js";
import { accounts } from "../accounts.js";
import RpWorld from "./RpWorld.js";
import fs from "node:fs";
import path from "node:path";

// ---- Role Play persistent world state ----------------------------------------
// The one Role Play room keeps what players carry between visits on the server
// volume (/data, the same volume the accounts live on): cash, inventory, the
// last spot they stood at and the room they were in. A deploy or a container
// restart reads it back, so the city is never wiped.
const RP_DIR = process.env.DATA_DIR || "/data";
const RP_FILE = path.join(RP_DIR, "rp-state.json");
let rpStore = null;
function loadRpStore() {
  if (rpStore) return rpStore;
  try {
    const raw = fs.readFileSync(RP_FILE, "utf8");
    const j = JSON.parse(raw);
    rpStore = (j && typeof j === "object") ? j : {};
  } catch (_) {
    rpStore = {};
  }
  return rpStore;
}
function saveRpStore() {
  if (!rpStore) return;
  try {
    fs.mkdirSync(RP_DIR, { recursive: true });
    const tmp = RP_FILE + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify(rpStore));
    fs.renameSync(tmp, RP_FILE);
  } catch (_) {}
}

const MODE_LIMITS = {
  "free-for-all": { maxClients: 7, minHumans: 2 },
  // gun game: the nine-weapon ladder, first to clear all nine wins
  "gun-game": { maxClients: 7, minHumans: 2 },
  // one in the chamber: one shot kills, first to 15 kills wins
  "one-chamber": { maxClients: 7, minHumans: 2 },
  // quick draw: a 1v1 reflex duel, first to 5 rounds wins
  "quick-draw": { maxClients: 2, minHumans: 1 },
  // juggernaut: one player wears the heavy suit, first to 15 kills wins
  "juggernaut": { maxClients: 7, minHumans: 2 },
  // tomahawk tag: no guns in hand, one axe to throw, first to 15 tags wins
  "tomahawk-tag": { maxClients: 7, minHumans: 2 },
  // gun roulette: a new random gun every 8 seconds, first to 15 kills wins
  "gun-roulette": { maxClients: 7, minHumans: 2 },
  // role play: clay New York free roam, no score — one persistent room of 30
  "role-play": { maxClients: 30, minHumans: 1 },
  // battle royale: Resurgence City, 25 seats, storm closing, no respawn
  "battle-royale": { maxClients: 25, minHumans: 1 },
  // duel: maxClients = teamSize * 2, filled in onCreate
  "duel": { maxClients: 6, minHumans: 1 },
};

// ---- matchmaking -----------------------------------------------------------
export const LOBBY_MAX_WAIT = 120;   // seconds. The match never waits longer.
// The queue window is worked out from who is online right now (see
// queueTarget), not from a fixed clock: nobody else around means a short wait
// and then bots; a free player in a lobby is given a window to land here; a
// player in a match is only waited for when their match is nearly over — nobody
// is pulled out of a running game.
const QUEUE_ALONE_WAIT = 20;     // seconds when nobody else is online: long enough for a
                                 // friend on a phone (or PC) to tap queue and land in the
                                 // same lobby, short enough to still get a bot match quickly
const QUEUE_FREE_WAIT = 18;      // seconds for someone free in the same queue
const QUEUE_OTHER_WAIT = 10;     // seconds for someone free in another queue
const QUEUE_END_WAIT = 40;       // a match with this many seconds left is waited for
const QUEUE_END_GRACE = 8;        // extra seconds after a match should have ended
// A beat held after somebody joins the queue before the map loads: the room
// counts its last seconds down instead of snapping into the match the instant
// the second player arrives (it reads like a queue again).
const LOBBY_HOLD_ON_JOIN = 6;
const LOADING_MAX_WAIT = 30;         // seconds for clients to report the map loaded
// Every live room on this server: who is online, for the queue window.
const liveRooms = new Set();

// ---- match rules -----------------------------------------------------------
const FFA_MATCH_TIME = 240;           // seconds
const FFA_KILLS_TO_WIN = 20;
const RECONNECT_GRACE = 20;           // seconds a dropped player's seat is held
// Gun Game: the nine-weapon ladder (a kill climbs one), first to 9 kills wins.
// One in the Chamber: every shot kills, first to 15 kills wins.
const GUN_GAME_KILLS_TO_WIN = 9;
const ONE_CHAMBER_KILLS_TO_WIN = 15;
const GUN_ROULETTE_KILLS_TO_WIN = 15;
// the arena-pool maps (Sakura and the six themed arenas): allowed in the
// arena modes, whichever of them the room asks for
const ARENA_POOL_MAPS = ["sakura", "bazaar", "vault", "dockyard", "railyard", "station", "courtyard", "dojo", "alley",
  "rooftop", "warehouse", "motel", "ferry", "greenhouse", "subway"];
// Quick Draw: first to 5 rounds. Juggernaut: 900 HP, first to 15 kills.
// Kill Confirmed: first to 15 confirmed kills. Grapple Trial: 6 checkpoints.
const QUICK_DRAW_KILLS_TO_WIN = 5;
const JUGGERNAUT_KILLS_TO_WIN = 15;
const JUGGERNAUT_HP = 900;
const KILL_CONFIRMED_KILLS_TO_WIN = 15;
const TOMAHAWK_TAG_KILLS_TO_WIN = 15;
const KC_TAG_MS = 25000;
const KC_TAG_RADIUS = 3.6;
const GRAPPLE_TRIAL_CPS = 6;
const GRAPPLE_TRIAL_TIME = 300;
// the kill effects a player may wear: their server copy is shown to victims
const KILL_FX_STYLES = ["white", "green", "red", "gold", "violet", "cyan", "hearts"];
// Duel: team deathmatch on the Shooting Range. First team to 10 kills wins.
// A dead player respawns at their team spawn after 3 s with 5 s of protection.
const DUEL_KILLS_TO_WIN = 10;
const DUEL_RESPAWN_MS = 3000;
const SPAWN_PROTECT_MS = 5000;

// ---- Battle Royale storm (same code/shape as the client) --------------------
const STORM_PHASE_TIME = 120;
const STORM_SHRINK_TIME = 35;
const STORM_DAMAGE = 25;
const STORM_DAMAGE_INTERVAL = 6;
const STORM_RINGS = [0.74, 0.55, 0.40, 0.28, 0.18, 0.10, 0.05];
// The Projects district is a 380 m square: its opening ring holds the whole
// square (corners too), then closes in (same shape as the client's storm).
const STORM_RINGS_PROJECTS = [1.42, 1.12, 0.86, 0.64, 0.44, 0.26, 0.10];
// Resurgence City is a 1.5 km square: its opening ring holds the whole city
// (the outer blocks and the corners too), then closes in (same as the client).
const STORM_RINGS_RESURGENCE = [1.18, 0.88, 0.64, 0.44, 0.28, 0.16, 0.07];
const MAP_HALF = { roleplay: 170, projects: 190, harbor: 1450, resurgence: 900, "city-lights": 44, "shooting-range": 22, overhaul: 22, neon: 22, dustline: 20, foundry: 24, skyline: 24, vertical: 34, sakura: 24, bazaar: 24, vault: 22, dockyard: 24, railyard: 24, station: 22, courtyard: 22, dojo: 18, alley: 19,
  rooftop: 18, warehouse: 20, motel: 20, ferry: 16, greenhouse: 17, subway: 13 };

function stormRingsFor(mapKey) {
  if (mapKey === "projects") return STORM_RINGS_PROJECTS;
  if (mapKey === "resurgence") return STORM_RINGS_RESURGENCE;
  return STORM_RINGS;
}

// ---- validation limits -----------------------------------------------------
const MAX_HIT_DAMAGE = 320;
const HIT_COOLDOWN_MS = 45;
const MAX_HIT_DISTANCE = 140;
const MAX_SPEED = 60;                 // m/s, anything faster than a grapple is dropped
const STATE_MIN_INTERVAL_MS = 35;      // ~28 Hz cap per client on "s"
const BOT_STATE_MIN_INTERVAL_MS = 70;
const POSITION_LEAD_SLACK = 25;        // metres of slack on the speed check

function cleanName(value) {
  const s = String(value == null ? "" : value)
    .replace(/[^\w \-\[\]\.]/g, "")
    .trim()
    .slice(0, 14);
  return s || "PLAYER";
}

function clamp(v, lo, hi) {
  return v < lo ? lo : (v > hi ? hi : v);
}

function stormRadiusAt(t, mapHalf, rings = STORM_RINGS) {
  const n = rings.length;
  const phase = Math.min(n - 1, Math.floor(t / STORM_PHASE_TIME));
  const local = t - phase * STORM_PHASE_TIME;
  const from = rings[phase] * mapHalf;
  const to = rings[Math.min(n - 1, phase + 1)] * mapHalf;
  const shrinkStart = STORM_PHASE_TIME - STORM_SHRINK_TIME;
  if (from <= to || local <= shrinkStart) return from;
  const k = (local - shrinkStart) / STORM_SHRINK_TIME;
  const e = k * k * (3 - 2 * k);
  return from + (to - from) * e;
}

export class MatchRoom extends Room {
  state = new MatchState();
  maxClients = 25;
  patchRate = 100;   // 10 state patches a second: plenty for remote characters

  onCreate(options) {
    const opts = options || {};
    let mode = "free-for-all";
    if (opts.mode === "free-for-all") mode = "free-for-all";
    else if (opts.mode === "duel") mode = "duel";
    else if (opts.mode === "gun-game") mode = "gun-game";
    else if (opts.mode === "one-chamber") mode = "one-chamber";
    else if (opts.mode === "quick-draw") mode = "quick-draw";
    else if (opts.mode === "juggernaut") mode = "juggernaut";
    else if (opts.mode === "gun-roulette") mode = "gun-roulette";
    else if (opts.mode === "tomahawk-tag") mode = "tomahawk-tag";
    else if (opts.mode === "role-play") mode = "role-play";
    else if (opts.mode === "battle-royale") mode = "battle-royale";
    let map = typeof opts.map === "string" ? opts.map : "overhaul";
    // Sakura and the six themed arenas play in the arena modes; every other
    // mode keeps its own maps
    const wantsArena = typeof opts.map === "string" && ARENA_POOL_MAPS.indexOf(opts.map) >= 0;
    const arenaMode = mode === "free-for-all" || mode === "gun-game" || mode === "one-chamber" ||
      mode === "duel" || mode === "quick-draw" || mode === "juggernaut" ||
      mode === "gun-roulette" || mode === "tomahawk-tag";
    if (wantsArena && arenaMode) map = opts.map;
    else {
      if (mode === "free-for-all") map = "overhaul";
      if (mode === "gun-roulette") map = "overhaul";
      if (mode === "gun-game" || mode === "one-chamber") {
        if (mode === "one-chamber" && opts.map === "neon") map = "neon";
        else map = opts.map === "city-lights" ? "city-lights" : "overhaul";
      }
      if (mode === "duel") map = opts.map === "overhaul" ? "overhaul" : (opts.map === "neon" ? "neon" : "shooting-range");
      // each of the new modes owns its own map
      if (mode === "quick-draw") map = "dustline";
      if (mode === "juggernaut") map = "foundry";
      if (mode === "role-play") map = "roleplay";
      // battle royale plays on Resurgence City (Projects is the old small one)
      if (mode === "battle-royale") map = opts.map === "projects" ? "projects" : "resurgence";
    }
    const limits = MODE_LIMITS[mode];
    const duelLike = mode === "duel" || mode === "quick-draw";
    const teamSize = mode === "quick-draw" ? 1 : (mode === "duel" ? clamp(Math.floor(Number(opts.teamSize) || 1), 1, 3) : 0);
    // A duel matches only players with the same camera choice: a first-person
    // duelist and a third-person duelist never land in the same duel room.
    const perspective = duelLike ? (opts.perspective === "third" ? "third" : "first") : "";

    this.mode = mode;
    this.map = map;
    this.teamSize = teamSize;
    this.duelLike = duelLike;
    this.perspective = perspective;
    // Role Play is one dedicated room that never ends: no lobby wait, joining
    // lands straight in the city, and the room is never disposed while empty
    this.persistent = mode === "role-play";
    if (this.persistent) {
      this.autoDispose = false;
      this.rpStore = loadRpStore();
      this.rpSaveAcc = 0;
      // the shared city world (shops, containers, trades, social, cars)
      this.rpWorld = new RpWorld(this);
      this.rpWorld.attach();
    }
    // A private / squad room is created by its host and only starts when the
    // host says so: it never gets matched into the public queue. A private
    // room is friends only (fillBots false = no bots at all); a squad room
    // fills the empty seats with bots when the host starts.
    this.isPrivate = !!opts.private;
    this.fillBots = this.isPrivate ? (opts.fillBots !== false) : true;
    // a private / squad room is never handed out by public matchmaking (it
    // waits for its host's START instead of the matchmaking clock): mark the
    // room listing private, so a queuing player can only reach it by its code
    if (this.isPrivate && typeof this.setPrivate === "function") this.setPrivate(true);
    this.state.hostId = "";
    this.state.fillBots = this.fillBots;
    this.minHumans = limits.minHumans;
    this.maxClients = duelLike ? teamSize * 2 : limits.maxClients;

    this.state.mode = mode;
    this.state.map = map;
    this.state.teamSize = teamSize;
    this.state.phase = "lobby";
    this.state.maxPlayers = this.maxClients;
    this.state.minHumans = this.minHumans;
    this.state.timeLeft = LOBBY_MAX_WAIT;
    this.state.queueDeadline = 0;
    this.metadata = { mode, map, teamSize, perspective, phase: "lobby" };

    this.hostId = "";
    this.queueStart = 0;
    this.lastJoinAt = 0;
    this.phaseTimer = 0;
    liveRooms.add(this);
    this.stormDamageTimer = STORM_DAMAGE_INTERVAL;
    this.lastHitAt = new Map();
    this.lastStateAt = new Map();
    this.lastBotStateAt = new Map();
    // players healing with an antibiotic: sessionId -> { rate, remaining }
    this.healing = new Map();
    this.readyClients = new Set();
    this.botCounter = 0;
    this.endedAt = 0;
    // Kill Confirmed tags (victim id -> { k, x, z }) and the trial checkpoint
    // each player has reached (session id -> count)
    this.kcTags = new Map();
    this.trialCp = new Map();
    this.trialAt = new Map();

    // 5 Hz lobby clock (countdown + start conditions)
    this.clock.setInterval(() => this.tickLobby(), 200);
    // 10 Hz match loop
    this.setSimulationInterval((deltaTimeMs) => this.tick(Math.min(0.25, deltaTimeMs / 1000)), 100);

    this.onMessage("s", (client, data) => this.onPlayerState(client, data));
    if (this.persistent) this.onMessage("rp", (client, data) => this.onRpState(client, data));
    this.onMessage("b", (client, data) => this.onBotStates(client, data));
    this.onMessage("fire", (client, data) => this.onFire(client, data));
    // a thrown frag / knife / tomahawk: relayed so everyone sees it fly
    this.onMessage("throw", (client, data) => this.onThrow(client, data));
    this.onMessage("hit", (client, data) => this.onHit(client, data));
    this.onMessage("bd", (client, data) => this.onBotDamage(client, data));
    // Kill Confirmed: a dog tag is grabbed by walking over it
    this.onMessage("tag", (client, data) => this.onTag(client, data));
    // Grapple Trial: a checkpoint is reached in order (the last one is the finish)
    this.onMessage("cp", (client, data) => this.onCheckpoint(client, data));
    this.onMessage("ready", (client) => this.onClientReady(client));
    // a private / squad room's host starts the match by hand
    this.onMessage("start", (client) => this.onHostStart(client));
    this.onMessage("ping", (client) => { try { client.send("pong", Date.now()); } catch (_) {} });
    // the player pressed RETURN TO LOBBY (or left the match on purpose): a real
    // quit, so the room stops counting them at once
    this.onMessage("leave", (client) => this.leaveMatch(client));
    // antibiotic: out of combat the server heals the player over 6 seconds
    this.onMessage("heal", (client) => this.onHeal(client));
  }

  // ---- helpers -------------------------------------------------------------
  recount() {
    let humans = 0;
    let bots = 0;
    this.state.players.forEach((p) => {
      if (p.isBot) bots++;
      else humans++;
    });
    this.state.humans = humans;
    this.state.bots = bots;
  }

  firstHumanId() {
    let id = "";
    this.state.players.forEach((p, key) => {
      if (!id && !p.isBot && p.connected) id = key;
    });
    return id;
  }

  reassignHost() {
    const next = this.firstHumanId();
    this.hostId = next;
    this.state.hostId = next;
    if (!next) return;
    this.state.players.forEach((p) => {
      if (p.isBot) p.host = next;
    });
  }

  // ---- lifecycle -----------------------------------------------------------
  // Colyseus authenticates a client before onJoin: a banned account or a banned
  // device (guest or signed in) is refused here, so the game page is told the
  // reason at once. Refusing inside onJoin (send + leave) left the client's join
  // waiting with no answer.
  async onAuth(client, options) {
    const opts = options || {};
    const deviceId = accounts.cleanDevice(opts.deviceId);
    const auth = opts.auth ? accounts.verifyToken(opts.auth, deviceId) : null;
    const banReason = auth ? auth.banned : accounts.isBanned("", deviceId);
    if (banReason) throw new Error("BANNED: " + banReason);
    // a room that already left the lobby takes no new players: refused here
    // (before onJoin) so the game page is told at once and queues again.
    // The Role Play room is persistent: it takes players at any time.
    if (this.state.phase !== "lobby" && !this.persistent) throw new Error("ROOM IN PROGRESS");
    return { account: auth ? auth.account : "", deviceId };
  }

  // the key a Role Play player's saved world data is kept under
  rpKeyOf(client) {
    const ud = client && client.userData;
    return (ud && ud.rpKey) || "";
  }

  // Role Play: the client tells the server what it carries (cash, inventory,
  // where it is and which room it is in) so a restart or a new visit keeps it
  onRpState(client, data) {
    if (!this.persistent || !data || typeof data !== "object") return;
    const key = this.rpKeyOf(client);
    if (!key) return;
    const prev = this.rpStore[key] || {};
    const next = { ...prev };
    if (typeof data.money === "number" && isFinite(data.money)) {
      next.money = clamp(Math.round(data.money), 0, 100000000);
    }
    if (Array.isArray(data.inv)) next.inv = data.inv.slice(0, 120);
    if (data.hot !== undefined) next.hot = data.hot | 0;
    if (typeof data.x === "number" && isFinite(data.x)) next.x = data.x;
    if (typeof data.y === "number" && isFinite(data.y)) next.y = data.y;
    if (typeof data.z === "number" && isFinite(data.z)) next.z = data.z;
    if (typeof data.yaw === "number" && isFinite(data.yaw)) next.yaw = data.yaw;
    if (typeof data.room === "string") next.room = data.room.slice(0, 32);
    if (typeof data.bld === "string") next.bld = data.bld.slice(0, 64);
    if (typeof data.lx === "number" && isFinite(data.lx)) next.lx = data.lx;
    if (typeof data.lz === "number" && isFinite(data.lz)) next.lz = data.lz;
    next.at = Date.now();
    this.rpStore[key] = next;
    if (this.rpWorld) this.rpWorld.onSnapshot(key, data, next);
  }

  rpSave(force) {
    if (!this.persistent || !this.rpStore) return;
    const now = Date.now();
    if (!force && now - (this.rpSavedAt || 0) < 4000) return;
    this.rpSavedAt = now;
    saveRpStore();
  }

  onJoin(client, options) {
    if (this.state.phase !== "lobby" && !this.persistent) {
      // a room that already left the lobby never takes new players
      try {
        client.send("room-error", { code: "in_progress" });
        client.leave(4020);
      } catch (_) {}
      return;
    }
    const opts = options || {};
    // account from the login token: a banned account or device is refused here,
    // so a ban holds even if the game page is modified to skip its own check
    this.accountOf = this.accountOf || new Map();
    const deviceId = accounts.cleanDevice(opts.deviceId);
    const auth = opts.auth ? accounts.verifyToken(opts.auth, deviceId) : null;
    // the account's ban (when signed in) or this device's own ban (a guest's
    // ban is kept on the device ID, so it holds without an account too)
    const banReason = auth ? auth.banned : accounts.isBanned("", deviceId);
    if (banReason) {
      try {
        client.send("room-error", { code: "banned", reason: banReason });
        client.leave(4030);
      } catch (_) {}
      return;
    }
    const usedSlots = new Set();
    this.state.players.forEach((p) => usedSlots.add(p.spawnIndex));
    let slot = 0;
    let team = 0;
    if (this.duelLike) {
      // join the team with fewer humans (a tie goes to team 0), in its next free seat
      let h0 = 0;
      let h1 = 0;
      this.state.players.forEach((p) => {
        if (p.isBot || !p.connected) return;
        if (p.team === 0) h0++;
        else h1++;
      });
      team = h0 <= h1 ? 0 : 1;
      slot = team * this.teamSize;
      while (usedSlots.has(slot) && slot < (team + 1) * this.teamSize) slot++;
    } else {
      while (usedSlots.has(slot) && slot < this.maxClients) slot++;
    }

    const player = new NetPlayer({
      name: auth ? cleanName(auth.name) : cleanName(opts.name),
      isBot: false,
      host: "",
      hp: 300,
      maxHp: 300,
      alive: true,
      connected: true,
      weapon: "knife",
      spawnIndex: slot,
      team: team,
    });
    this.state.players.set(client.sessionId, player);
    if (auth) this.accountOf.set(client.sessionId, auth.account);
    // every player who joins is recorded with their player ID (the device ID)
    // and the name they play under, guest or signed in
    accounts.recordJoin(auth ? auth.account : "", deviceId, player.name, this.roomId);
    // two tabs on one device share the device ID: when a session of the same
    // device is already in the Role Play room, this one keeps its own bundle
    // (its own inventory and cash), so a pass between the two is a real hand
    // over from one player to the other instead of the same bundle
    let rpKey = deviceId || "";
    if (rpKey && this.persistent) {
      const list = Array.from(this.clients || []);
      for (let i = 0; i < list.length; i++) {
        const c = list[i];
        if (!c || c === client || !c.userData) continue;
        const k = String(c.userData.rpKey || "");
        if (k === rpKey || k.indexOf(rpKey + "#") === 0) { rpKey = rpKey + "#" + client.sessionId; break; }
      }
    }
    client.userData = { name: player.name, joinedAt: Date.now(), rpKey: rpKey };
    this.lastStateAt.set(client.sessionId, 0);
    if (!this.hostId) this.hostId = client.sessionId;
    this.state.hostId = this.hostId;
    if (!this.queueStart) {
      this.queueStart = Date.now();
      this.state.queueDeadline = this.queueStart + LOBBY_MAX_WAIT * 1000;
    }
    this.recount();
    // a human just joined the queue: hold the start a beat (see tickLobby)
    if (this.state.phase === "lobby") this.lastJoinAt = Date.now();
    client.send("welcome", {
      sessionId: client.sessionId,
      mode: this.mode,
      map: this.map,
      teamSize: this.teamSize,
      team: team,
      hostId: this.hostId,
      maxWait: LOBBY_MAX_WAIT,
      // a private / squad room (host starts it) or a public queue room (the
      // matchmaking clock starts it): the game tells them apart by this
      private: this.isPrivate,
    });
    if (this.persistent) {
      // Role Play: send back what this player carried, then drop them straight
      // into the live city (no lobby, no queue) — the first player ever starts
      // the world, everyone after joins the one that is already running
      const saved = this.rpStore[deviceId || ""] || null;
      client.send("rp-state", saved || {});
      if (this.state.phase === "lobby") {
        this.startMatch();
      } else {
        this.recount();
        client.send("match-start", {
          mode: this.mode,
          map: this.map,
          maxPlayers: this.maxClients,
          hostId: this.hostId,
        });
        if (this.state.phase === "playing") client.send("match-begin", { startAt: Date.now() });
      }
    }
  }

  // A player who left for good is taken out of the room's players: the match
  // stops counting them (no ghost humans), the bots move to the next human host,
  // and the match goes on for everybody else. Their kills, deaths and headshots
  // were already counted for the database when they happened, so those stay.
  removePlayer(client) {
    const sessionId = client.sessionId;
    const player = this.state.players.get(sessionId);
    if (player && player.alive && this.state.phase === "playing") {
      player.alive = false;
      player.hp = 0;
      this.broadcast("elim", {
        v: sessionId, k: "", z: "left",
        vn: player.name, kn: "", vk: "PLAYER", kk: "",
      });
    }
    if (player) this.state.players.delete(sessionId);
    if (this.accountOf) this.accountOf.delete(sessionId);
    this.readyClients.delete(sessionId);
    this.lastStateAt.delete(sessionId);
    this.lastBotStateAt.delete(sessionId);
    if (this.hostId === sessionId) this.reassignHost();
    this.state.players.forEach((p) => {
      if (p.isBot && p.host === sessionId) p.host = this.hostId || "";
    });
    this.recount();
    if (this.state.phase !== "playing") return;
    // Role Play is a persistent world: the city stays up with nobody in it, and
    // nobody "wins" it — a player who leaves just stops being drawn
    if (this.persistent) {
      this.rpSave(true);
      return;
    }
    // nobody left to play for: the match ends now (no room kept running on
    // the server for a player who already quit)
    if (this.state.humans <= 0) { this.endMatch(""); return; }
    if (this.duelLike) {
      let a = 0, b = 0;
      this.state.players.forEach((p) => {
        if (p.isBot) return;
        if (p.team === 1) b++; else a++;
      });
      // a whole team walked out: the other team takes the duel
      if (a === 0 || b === 0) this.endMatch(a > 0 ? this.teamMateId(0) : (b > 0 ? this.teamMateId(1) : ""));
      return;
    }
    this.checkWinAfterElim();
  }

  // the player quit on purpose (RETURN TO LOBBY / TITLE SCREEN): out of the match
  leaveMatch(client) {
    this.removePlayer(client);
    try { client.leave(4000); } catch (_) {}
  }

  async onLeave(client, code) {
    // Colyseus passes the close code: 4000 is a consented leave
    const consented = code === 4000 || code === true;
    const sessionId = client.sessionId;
    const player = this.state.players.get(sessionId);
    if (this.state.phase === "lobby") {
      if (player) this.state.players.delete(sessionId);
      this.readyClients.delete(sessionId);
      this.lastStateAt.delete(sessionId);
      this.lastBotStateAt.delete(sessionId);
      this.recount();
      if (this.hostId === sessionId) this.reassignHost();
      return;
    }
    if (!player) return;

    if (this.state.phase === "loading") {
      // still loading: hold the seat for a reconnection, otherwise drop them
      this.readyClients.delete(sessionId);
      if (!consented) {
        let back = true;
        try {
          await this.allowReconnection(client, RECONNECT_GRACE);
        } catch (_) {
          back = false;
        }
        if (back) {
          player.connected = true;
          try { client.send("welcome", { sessionId, mode: this.mode, map: this.map, hostId: this.hostId, maxWait: LOBBY_MAX_WAIT }); } catch (_) {}
          return;
        }
      }
      this.removePlayer(client);
      return;
    }

    if (this.state.phase === "playing" || this.state.phase === "ended") {
      player.connected = false;
      if (!consented) {
        let back = true;
        try {
          await this.allowReconnection(client, RECONNECT_GRACE);
        } catch (_) {
          back = false;
        }
        if (back) {
          player.connected = true;
          try { client.send("welcome", { sessionId, mode: this.mode, map: this.map, hostId: this.hostId, maxWait: LOBBY_MAX_WAIT }); } catch (_) {}
          this.recount();
          return;
        }
      }
      // gone for good: out of the match (an eliminated player, and the bots
      // move to the next human)
      this.removePlayer(client);
    }
  }

  // modes that play free-for-all style (everyone for themselves)
  isFfaFamily() {
    return this.mode === "free-for-all" || this.mode === "gun-game" || this.mode === "one-chamber" ||
      this.mode === "juggernaut" || this.mode === "kill-confirmed" || this.mode === "gun-roulette" ||
      this.mode === "tomahawk-tag";
  }

  // Roughly how many seconds this room's match has left, so another queue can
  // tell when the people in it will be free again. -1 while it is a lobby.
  matchLeft() {
    const st = this.state;
    if (!st) return -1;
    if (st.phase === "lobby") return -1;
    if (st.phase === "loading") return 10;
    if (st.phase === "ended") return 5;
    const t = st.matchTime || 0;
    if (this.isFfaFamily()) {
      return Math.max(0, FFA_MATCH_TIME - t);
    }
    if (this.mode === "grapple-trial") {
      return Math.max(0, GRAPPLE_TRIAL_TIME - t);
    }
    if (this.mode === "battle-royale") {
      // the storm closes one ring at a time: the last ring ends the match
      const rings = stormRingsFor(this.map).length;
      return Math.max(0, (rings - 1) * STORM_PHASE_TIME - t);
    }
    // a duel has no clock: count a full one down from two minutes
    return Math.max(15, 120 - t);
  }

  // How long this queue waits before the match starts (bots fill the empty
  // seats), worked out from who else is online on this server:
  //   - free players in another lobby may land here: a window is given
  //   - players in a match nearly over are waited for until it ends
  //   - a match far from over is not waited for: the wait goes on without
  //     them, so nobody is pulled out of a game
  //   - nobody else online: a short wait, then the bots fill the room
  queueTarget() {
    let others = 0;
    let wait = 0;
    for (const room of liveRooms) {
      if (room === this || !room || !room.state) continue;
      // private / squad rooms never take public players, so they do not count
      if (room.isPrivate) continue;
      const st = room.state;
      if (!st.players) continue;
      let humans = 0;
      st.players.forEach((p) => { if (!p.isBot && p.connected) humans++; });
      if (!humans) continue;
      others += humans;
      const left = room.matchLeft();
      if (left < 0) {
        const same = room.mode === this.mode && room.map === this.map;
        wait = Math.max(wait, same ? QUEUE_FREE_WAIT : QUEUE_OTHER_WAIT);
      } else if (left <= QUEUE_END_WAIT) {
        wait = Math.max(wait, left + QUEUE_END_GRACE);
      } else {
        // a match far from over is not waited for, but its players still keep
        // this queue's window open a little: someone else (a friend on the
        // other device) gets a real chance to join this lobby before bots fill
        wait = Math.max(wait, QUEUE_OTHER_WAIT);
      }
    }
    if (!others) return QUEUE_ALONE_WAIT;
    // more people around means more chances one of them lands here
    return Math.min(LOBBY_MAX_WAIT, wait + Math.min(6, others));
  }

  // ---- lobby / matchmaking ------------------------------------------------
  tickLobby() {
    if (this.state.phase !== "lobby") return;
    // a private / squad room waits for its host's START: no matchmaking clock
    if (this.isPrivate) {
      this.state.queueDeadline = 0;
      this.state.timeLeft = 0;
      return;
    }
    if (!this.queueStart) return;
    const waited = (Date.now() - this.queueStart) / 1000;
    const humans = this.state.humans;
    if (humans <= 0) {
      // nobody left: restart the wait for the next player who shows up
      this.queueStart = 0;
      this.state.queueDeadline = 0;
      this.state.timeLeft = LOBBY_MAX_WAIT;
      return;
    }
    const target = Math.min(LOBBY_MAX_WAIT, Math.max(0, this.queueTarget()));
    this.state.queueDeadline = this.queueStart + target * 1000;
    this.state.timeLeft = Math.ceil(Math.max(0, target - waited));
    const full = humans >= this.maxClients;
    const early = waited >= target;
    const expired = waited >= LOBBY_MAX_WAIT;
    // Hold off a beat after the last join: the countdown ticks its last few
    // seconds down, then the map loads. The deadline still overrides the hold,
    // and a 1v1 duel starts right away once its player count is met.
    const holdSecs = this.duelLike ? 0 : LOBBY_HOLD_ON_JOIN;
    const holdLeft = holdSecs - (Date.now() - (this.lastJoinAt || 0)) / 1000;
    if (holdLeft > 0 && !expired && (full || early)) {
      this.state.timeLeft = Math.max(1, Math.ceil(holdLeft));
      return;
    }
    if (full || early || expired) this.startMatch();
  }

  // a private / squad room's host starts the match (friends only, or bots fill)
  onHostStart(client) {
    if (!this.isPrivate || this.state.phase !== "lobby") return;
    if (!client || client.sessionId !== this.hostId) return;
    this.lastJoinAt = 0;
    this.startMatch();
  }

  startMatch() {
    if (this.state.phase !== "lobby") return;
    const usedSlots = new Set();
    this.state.players.forEach((p) => {
      if (!p.isBot) usedSlots.add(p.spawnIndex);
    });
    if (!this.hostId || !this.state.players.get(this.hostId)) {
      this.hostId = this.firstHumanId();
      this.state.hostId = this.hostId;
    }
    // fill every empty seat with an AI bot, run by the bot host's client.
    // A private friends-only room (fillBots false) fills none at all, the
    // grapple trial is a race of people, and role play is real players only:
    // these modes never fill bots.
    if ((!this.isPrivate || this.fillBots) && this.mode !== "grapple-trial" && this.mode !== "role-play") {
      for (let slot = 0; slot < this.maxClients; slot++) {
        if (usedSlots.has(slot)) continue;
        this.botCounter++;
        const id = "bot-" + this.botCounter;
        const letter = String.fromCharCode(65 + ((this.botCounter - 1) % 26));
        const bot = new NetPlayer({
          name: "BOT-" + letter + (this.botCounter > 26 ? this.botCounter : ""),
          isBot: true,
          host: this.hostId,
          hp: 300,
          maxHp: 300,
          alive: true,
          connected: true,
          weapon: "knife",
          spawnIndex: slot,
          team: this.duelLike ? Math.floor(slot / this.teamSize) : 0,
        });
        this.state.players.set(id, bot);
      }
    }
    this.recount();
    this.state.phase = "loading";
    this.state.matchTime = 0;
    this.state.stormTime = 0;
    this.phaseTimer = 0;
    this.readyClients.clear();
    this.stormDamageTimer = STORM_DAMAGE_INTERVAL;
    // Role Play's one room stays open to joins while it plays; every other
    // room locks as soon as its match starts
    if (!this.persistent) this.lock();
    this.setMetadata({ mode: this.mode, map: this.map, teamSize: this.teamSize, perspective: this.perspective, phase: "loading" });
    this.broadcast("match-start", {
      mode: this.mode,
      map: this.map,
      maxPlayers: this.maxClients,
      hostId: this.hostId,
    });
  }

  onClientReady(client) {
    if (this.state.phase !== "loading") return;
    const player = this.state.players.get(client.sessionId);
    if (!player || player.isBot) return;
    this.readyClients.add(client.sessionId);
    let humans = 0;
    let ready = 0;
    this.state.players.forEach((p, id) => {
      if (p.isBot || !p.connected) return;
      humans++;
      if (this.readyClients.has(id)) ready++;
    });
    if (ready >= humans) this.beginMatch();
  }

  beginMatch() {
    if (this.state.phase !== "loading") return;
    this.state.phase = "playing";
    this.state.matchTime = 0;
    this.state.stormTime = 0;
    this.phaseTimer = 0;
    const half = MAP_HALF[this.map] || 190;
    this.state.stormRadius = stormRingsFor(this.map)[0] * half;
    this.stormDamageTimer = STORM_DAMAGE_INTERVAL;
    this.state.killsA = 0;
    this.state.killsB = 0;
    this.state.jug = "";
    if (this.kcTags) this.kcTags.clear();
    if (this.trialCp) this.trialCp.clear();
    if (this.trialAt) this.trialAt.clear();
    if (this.healing) this.healing.clear();
    const spawnNow = Date.now();
    let firstHuman = "";
    let firstAny = "";
    this.state.players.forEach((p, id) => {
      p.alive = true;
      p.maxHp = 300;
      p.hp = p.maxHp;
      p.spawnAt = spawnNow;
      if (!firstAny) firstAny = id;
      if (!p.isBot && !firstHuman) firstHuman = id;
    });
    // Juggernaut: the first person in the room wears the heavy suit (900 HP)
    if (this.mode === "juggernaut") {
      this.setJuggernaut(firstHuman || firstAny || "");
    }
    this.setMetadata({ mode: this.mode, map: this.map, teamSize: this.teamSize, perspective: this.perspective, phase: "playing" });
    this.broadcast("match-begin", { startAt: Date.now() });
  }

  // ---- match loop ---------------------------------------------------------
  tick(dt) {
    if (this.state.phase === "loading") {
      this.phaseTimer += dt;
      if (this.phaseTimer >= LOADING_MAX_WAIT) this.beginMatch();
      return;
    }
    if (this.state.phase !== "playing") return;

    this.phaseTimer += dt;
    this.state.matchTime = this.phaseTimer;

    // antibiotics: a steady heal over 6 seconds, owned by the server (the
    // player's health is the server's, so a client-side heal was overwritten)
    if (this.healing && this.healing.size > 0) {
      this.healing.forEach((h, sid) => {
        const p = this.state.players.get(sid);
        if (!p || !p.alive || p.hp >= p.maxHp) { this.healing.delete(sid); return; }
        const step = Math.min(dt, h.remaining);
        p.hp = Math.min(p.maxHp, p.hp + h.rate * step);
        h.remaining -= step;
        if (h.remaining <= 0 || p.hp >= p.maxHp) this.healing.delete(sid);
      });
    }

    if (this.mode === "battle-royale") {
      this.state.stormTime += dt;
      const half = MAP_HALF[this.map] || 190;
      const radius = stormRadiusAt(this.state.stormTime, half, stormRingsFor(this.map));
      this.state.stormRadius = radius;
      this.stormDamageTimer -= dt;
      if (this.stormDamageTimer <= 0) {
        this.stormDamageTimer = STORM_DAMAGE_INTERVAL;
        const outside = [];
        this.state.players.forEach((p, id) => {
          if (!p.alive || !p.connected) return;
          if (Math.hypot(p.x, p.z) > radius) outside.push(id);
        });
        for (let i = 0; i < outside.length; i++) this.applyDamage(outside[i], STORM_DAMAGE, "", "storm");
      }
      return;
    }

    // Role Play never ends: no clock, and anyone who goes down is brought back
    // up shortly (no match result, no lobby — you just wake up)
    if (this.persistent) {
      this.state.players.forEach((p, id) => {
        if (p.isBot) return;
        if (!p.alive) {
          const t = (this.rpReviveAt = this.rpReviveAt || new Map());
          const at = t.get(id);
          if (!at) t.set(id, Date.now() + 4000);
          else if (Date.now() >= at) {
            p.alive = true;
            p.hp = p.maxHp || 300;
            p.spawnAt = Date.now();
            t.delete(id);
          }
        }
      });
      this.rpSaveAcc = (this.rpSaveAcc || 0) + dt;
      if (this.rpWorld) this.rpWorld.tick(dt);
      if (this.rpSaveAcc >= 4) { this.rpSaveAcc = 0; this.rpSave(false); }
      return;
    }

    // Free For All / Gun Game / One in the Chamber / Juggernaut / Kill
    // Confirmed: the clock runs out. A duel and a quick draw end on kills only
    // (no clock), so browsing the loadout never cuts the match short.
    if (this.isFfaFamily() && this.state.matchTime >= FFA_MATCH_TIME) {
      let bestId = "";
      let bestKills = -1;
      this.state.players.forEach((p, id) => {
        if (p.kills > bestKills) { bestKills = p.kills; bestId = id; }
      });
      this.endMatch(bestId);
      return;
    }
    // Grapple Trial: out of time ends on whoever reached the most checkpoints
    if (this.mode === "grapple-trial" && this.state.matchTime >= GRAPPLE_TRIAL_TIME) {
      let bestId = "";
      let bestCp = -1;
      this.state.players.forEach((p, id) => {
        if (p.isBot) return;
        const c = this.trialCp ? (this.trialCp.get(id) | 0) : 0;
        if (c > bestCp) { bestCp = c; bestId = id; }
      });
      this.endMatch(bestId);
    }
  }

  // ---- messages from clients ---------------------------------------------
  // an antibiotic: the missing health comes back over 6 seconds (one at a time)
  onHeal(client) {
    if (this.state.phase !== "playing") return;
    const sid = client.sessionId;
    const player = this.state.players.get(sid);
    if (!player || !player.alive) return;
    if (this.healing.has(sid)) return;
    if (player.hp >= player.maxHp) return;
    const missing = player.maxHp - player.hp;
    this.healing.set(sid, { rate: missing / 6, remaining: 6 });
  }

  onPlayerState(client, data) {
    if (!Array.isArray(data) || data.length < 5) return;
    const player = this.state.players.get(client.sessionId);
    if (!player || player.isBot) return;
    const now = Date.now();
    if (now - (this.lastStateAt.get(client.sessionId) || 0) < STATE_MIN_INTERVAL_MS) return;
    this.lastStateAt.set(client.sessionId, now);

    const nx = Number(data[0]);
    const ny = Number(data[1]);
    const nz = Number(data[2]);
    if (!Number.isFinite(nx) || !Number.isFinite(ny) || !Number.isFinite(nz)) return;
    const dtMs = Math.max(1, now - (player.seenAt || now));
    const moved = Math.hypot(nx - player.x, nz - player.z);
    // reject impossible teleports (a real grapple moves at most ~25 m/s), but
    // stepping through a door into a Role Play interior (and back out) is a
    // real jump to the interior field far off the map: let those through so
    // everyone sees who is inside the same building
    const inInterior = (px, pz) => px >= 2990 && pz >= 2990 && px <= 3700 && pz <= 3700;
    const doorJump = inInterior(nx, nz) || inInterior(player.x, player.z);
    if (player.seenAt > 0 && !doorJump && moved > (MAX_SPEED * dtMs) / 1000 + POSITION_LEAD_SLACK) return;

    player.x = clamp(nx, -4000, 4000);
    player.y = clamp(ny, -200, 400);
    player.z = clamp(nz, -4000, 4000);
    player.ry = Number.isFinite(Number(data[3])) ? clamp(Number(data[3]), -Math.PI * 4, Math.PI * 4) : player.ry;
    player.flags = (Number(data[4]) | 0) & 0xffff;
    if (data.length > 5 && typeof data[5] === "string") {
      const w = data[5].slice(0, 16);
      if (w && w !== player.weapon) player.weapon = w;
    }
    // the player's look (clothes, skin, color) and the held gun's skin
    if (data.length > 6 && typeof data[6] === "string") {
      const lk = data[6].slice(0, 48);
      if (lk !== player.look) player.look = lk;
    }
    if (data.length > 7 && typeof data[7] === "string") {
      const sk = data[7].slice(0, 16) || "default";
      if (sk !== player.skin) player.skin = sk;
    }
    // the attachments on the gun in their hand: five slot digits ("" = knife)
    if (data.length > 8 && typeof data[8] === "string") {
      const at = data[8].replace(/[^0-9]/g, "").slice(0, 5);
      if (at !== player.attach) player.attach = at;
    }
    // the kill effect they wear: shown to their victims too when they kill
    if (data.length > 9 && typeof data[9] === "string") {
      const fx = data[9].slice(0, 12);
      if (fx === "" || KILL_FX_STYLES.indexOf(fx) >= 0) {
        if (fx !== player.fx) player.fx = fx;
      }
    }
    player.seenAt = now;
  }

  onBotStates(client, data) {
    if (!Array.isArray(data)) return;
    const now = Date.now();
    if (now - (this.lastBotStateAt.get(client.sessionId) || 0) < BOT_STATE_MIN_INTERVAL_MS) return;
    this.lastBotStateAt.set(client.sessionId, now);
    // only the host client may move the bots it owns
    for (let i = 0; i < data.length; i++) {
      const entry = data[i];
      if (!Array.isArray(entry) || entry.length < 6) continue;
      const id = String(entry[0]);
      const bot = this.state.players.get(id);
      if (!bot || !bot.isBot || bot.host !== client.sessionId) continue;
      const nx = Number(entry[1]);
      const ny = Number(entry[2]);
      const nz = Number(entry[3]);
      if (!Number.isFinite(nx) || !Number.isFinite(ny) || !Number.isFinite(nz)) continue;
      bot.x = clamp(nx, -4000, 4000);
      bot.y = clamp(ny, -200, 400);
      bot.z = clamp(nz, -4000, 4000);
      bot.ry = Number.isFinite(Number(entry[4])) ? clamp(Number(entry[4]), -Math.PI * 4, Math.PI * 4) : bot.ry;
      bot.flags = (Number(entry[5]) | 0) & 0xffff;
      if (entry.length > 6 && typeof entry[6] === "string") {
        const w = entry[6].slice(0, 16);
        if (w && w !== bot.weapon) bot.weapon = w;
      }
      // the bot's own skin, attachments and clothes (rolled by its host):
      // everyone in the room draws the bot the same way
      if (entry.length > 7 && typeof entry[7] === "string") {
        const sk = entry[7].slice(0, 16) || "default";
        if (sk !== bot.skin) bot.skin = sk;
      }
      if (entry.length > 8 && typeof entry[8] === "string") {
        const at = entry[8].replace(/[^0-9]/g, "").slice(0, 5);
        if (at !== bot.attach) bot.attach = at;
      }
      if (entry.length > 9 && typeof entry[9] === "string") {
        const lk = entry[9].slice(0, 48);
        if (lk !== bot.look) bot.look = lk;
      }
      bot.seenAt = now;
    }
  }

  onFire(client, data) {
    if (this.state.phase !== "playing") return;
    if (!Array.isArray(data) || data.length < 6) return;
    const player = this.state.players.get(client.sessionId);
    if (!player || !player.alive) return;
    const nums = [];
    for (let i = 0; i < 6; i++) {
      const v = Number(data[i]);
      if (!Number.isFinite(v)) return;
      nums.push(clamp(v, -4000, 4000));
    }
    // relay the shot to everybody else for the tracer + sound
    this.broadcast("shot", { a: client.sessionId, o: nums.slice(0, 3), d: nums.slice(3, 6) }, { except: client });
  }

  onThrow(client, data) {
    if (this.state.phase !== "playing") return;
    if (!Array.isArray(data) || data.length < 7) return;
    const player = this.state.players.get(client.sessionId);
    if (!player || !player.alive) return;
    const kind = String(data[0] || "");
    if (kind !== "frag" && kind !== "knife" && kind !== "tomahawk") return;
    const nums = [];
    for (let i = 1; i < 7; i++) {
      const v = Number(data[i]);
      if (!Number.isFinite(v)) return;
      nums.push(clamp(v, -4000, 4000));
    }
    // the throw is only a visual for everyone else: the thrower's own client
    // reports any damage it does through the normal hit message
    this.broadcast("throw", { a: client.sessionId, k: kind, o: nums.slice(0, 3), d: nums.slice(3, 6) }, { except: client });
  }

  onHit(client, data) {
    if (this.state.phase !== "playing") return;
    if (!data || typeof data !== "object") return;
    const attacker = this.state.players.get(client.sessionId);
    if (!attacker || !attacker.alive) return;
    const targetId = String(data.t || "");
    if (!targetId || targetId === client.sessionId) return;
    const target = this.state.players.get(targetId);
    if (!target || !target.alive) return;
    // no friendly fire
    if (this.duelLike && target.team === attacker.team) return;
    const now = Date.now();
    // the cooldown is per attacker and target, so one burst (a frag's splash,
    // an airstrike) can hurt several targets in the same beat
    const hitKey = client.sessionId + "|" + targetId;
    if (now - (this.lastHitAt.get(hitKey) || 0) < HIT_COOLDOWN_MS) return;
    this.lastHitAt.set(hitKey, now);

    const dist = Math.hypot(target.x - attacker.x, target.z - attacker.z);
    if (dist > MAX_HIT_DISTANCE) return;

    const zone = data.z === "head" || data.z === "legs" ? data.z : "body";
    let dmg = Number(data.d);
    if (!Number.isFinite(dmg) || dmg <= 0) dmg = 40;
    dmg = clamp(dmg, 1, MAX_HIT_DAMAGE);
    this.applyDamage(targetId, dmg, client.sessionId, zone);
  }

  onBotDamage(client, data) {
    // host client reports damage dealt by a bot (bot -> player, or bot -> bot)
    if (this.state.phase !== "playing") return;
    if (!data || typeof data !== "object") return;
    const targetId = String(data.t || "");
    const attackerId = String(data.a || "");
    const target = this.state.players.get(targetId);
    if (!target || !target.alive) return;
    const attacker = this.state.players.get(attackerId);
    if (!attacker || !attacker.alive) return;
    if (target.isBot && target.host !== client.sessionId) return;
    if (attacker.isBot && attacker.host !== client.sessionId) return;
    if (this.duelLike && target.team === attacker.team) return;
    const now = Date.now();
    const hitKey = attackerId + "|" + targetId;
    if (now - (this.lastHitAt.get(hitKey) || 0) < HIT_COOLDOWN_MS) return;
    this.lastHitAt.set(hitKey, now);
    let dmg = Number(data.d);
    if (!Number.isFinite(dmg) || dmg <= 0) dmg = 25;
    dmg = clamp(dmg, 1, MAX_HIT_DAMAGE);
    const dist = Math.hypot(target.x - attacker.x, target.z - attacker.z);
    if (dist > MAX_HIT_DISTANCE) return;
    this.applyDamage(targetId, dmg, attackerId, data.z === "head" ? "head" : "body");
  }

  // ---- authoritative damage / kills / results ------------------------------
  applyDamage(targetId, dmg, attackerId, zone) {
    const target = this.state.players.get(targetId);
    if (!target || !target.alive) return;
    // duel: a player whose pause or loadout menu is open (the menu flag) cannot
    // be hit and the kill is not counted, so the duel never ends while they
    // are picking a loadout (a bot hosted elsewhere keeps shooting otherwise)
    if (this.duelLike && zone !== "storm" && (target.flags & 128)) return;
    // 5 s of spawn protection after every spawn and respawn, in the modes that
    // respawn in place (duel, quick draw, gun game, one in the chamber,
    // juggernaut and kill confirmed)
    if ((this.mode === "duel" || this.isFfaFamily()) &&
        zone !== "storm" && Date.now() < (target.spawnAt || 0) + SPAWN_PROTECT_MS) return;
    // one in the chamber: any hit kills, the server sets the damage
    // (quick draw fights with regular damage, like the other arena modes)
    let amount = clamp(Math.round(dmg), 1, MAX_HIT_DAMAGE);
    if (this.mode === "one-chamber") amount = Math.max(1, target.hp);
    target.hp = Math.max(0, target.hp - amount);
    if (target.hp > 0) return;

    target.alive = false;
    target.hp = 0;
    if (this.healing) this.healing.delete(targetId);
    const killer = attackerId && attackerId !== targetId ? this.state.players.get(attackerId) : null;
    const inKc = this.mode === "kill-confirmed";
    const slayingJug = this.mode === "juggernaut" && this.state.jug === targetId;
    if (killer) {
      if (!inKc) {
        killer.kills += 1;
        // the scoreboard's points: 100 a kill, 150 when it was a headshot
        killer.score = Math.min(4294967295, (killer.score | 0) + (zone === "head" ? 150 : 100));
        // slaying the juggernaut is worth a second kill
        if (slayingJug) {
          killer.kills += 1;
          killer.score = Math.min(4294967295, (killer.score | 0) + 100);
        }
      }
    }
    target.deaths = Math.min(65535, (target.deaths | 0) + 1);
    // account stats: the server counts every kill (headshots too) and death
    if (this.accountOf) {
      const ka = killer ? this.accountOf.get(attackerId) : "";
      const va = this.accountOf.get(targetId);
      // account stats: the server counts every kill (headshots too) and death.
      // Only a human account has a PvP record: a bot's kill or death is not one.
      const killerHuman = !!killer && !killer.isBot;
      if (ka) accounts.recordKill(ka, zone, !!va);
      if (va) accounts.recordDeath(va, killerHuman);
    }

    // the killer's kill effect travels with the elim, so the victim sees it too:
    // a person's is the one their client wears, a bot's follows its gun's skin
    let killFx = "";
    if (killer) {
      if (killer.isBot) {
        if (killer.weapon === "ak47" && killer.skin === "fluorescent") killFx = "white";
        else if (killer.weapon === "mp5" && killer.skin === "fluorescentGreen") killFx = "green";
      } else {
        killFx = KILL_FX_STYLES.indexOf(killer.fx) >= 0 ? killer.fx : "";
      }
    }

    this.broadcast("elim", {
      v: targetId,
      k: killer ? attackerId : "",
      z: zone || "body",
      vn: target.name,
      kn: killer ? killer.name : "",
      vk: target.isBot ? "BOT" : "PLAYER",
      kk: killer ? (killer.isBot ? "BOT" : "PLAYER") : "",
      fx: killFx,
    });

    // Kill Confirmed: the kill does not count until the killer picks the dog
    // tag up; everyone else can grab it to deny it
    if (inKc) this.addKcTag(targetId, killer ? attackerId : "", target.x, target.z);
    // Juggernaut: killing the juggernaut hands the heavy suit to the killer
    if (slayingJug && killer) this.setJuggernaut(attackerId);

    if (this.duelLike) {
      // team kill count: the first team to the duel target wins
      const targetKills = this.mode === "quick-draw" ? QUICK_DRAW_KILLS_TO_WIN : DUEL_KILLS_TO_WIN;
      if (killer) {
        if (killer.team === 1) this.state.killsB += 1;
        else this.state.killsA += 1;
      }
      if (this.state.killsA >= targetKills) {
        this.endMatch(this.teamMateId(0));
        return;
      }
      if (this.state.killsB >= targetKills) {
        this.endMatch(this.teamMateId(1));
        return;
      }
      // back in after a beat on the same team seat, with fresh spawn protection
      const victimId = targetId;
      const respawnMs = this.mode === "quick-draw" ? 2600 : DUEL_RESPAWN_MS;
      this.clock.setTimeout(() => {
        if (this.state.phase !== "playing") return;
        const p = this.state.players.get(victimId);
        if (!p || p.alive) return;
        p.alive = true;
        p.hp = p.maxHp;
        p.spawnAt = Date.now();
      }, respawnMs);
      return;
    }

    // Gun Game: the ninth kill clears the ladder and wins
    if (this.mode === "gun-game" && killer && killer.kills >= GUN_GAME_KILLS_TO_WIN) {
      this.endMatch(attackerId);
      return;
    }
    // One in the Chamber: first to 15 kills wins
    if (this.mode === "one-chamber" && killer && killer.kills >= ONE_CHAMBER_KILLS_TO_WIN) {
      this.endMatch(attackerId);
      return;
    }
    // Juggernaut: first to 15 kills wins
    if (this.mode === "juggernaut" && killer && killer.kills >= JUGGERNAUT_KILLS_TO_WIN) {
      this.endMatch(attackerId);
      return;
    }

    // Gun Roulette: first to 15 kills wins
    if (this.mode === "gun-roulette" && killer && killer.kills >= GUN_ROULETTE_KILLS_TO_WIN) {
      this.endMatch(attackerId);
      return;
    }

    // Tomahawk Tag: first to 15 tags wins
    if (this.mode === "tomahawk-tag" && killer && killer.kills >= TOMAHAWK_TAG_KILLS_TO_WIN) {
      this.endMatch(attackerId);
      return;
    }

    // Free For All: first to the kill target ends the match
    if (this.mode === "free-for-all" && killer && killer.kills >= FFA_KILLS_TO_WIN) {
      this.endMatch(attackerId);
      return;
    }
    // Free For All family (and Kill Confirmed): a dead player comes back in on
    // a fresh spawn slot shortly
    if (this.isFfaFamily()) {
      const victimId = targetId;
      this.clock.setTimeout(() => {
        if (this.state.phase !== "playing") return;
        const p = this.state.players.get(victimId);
        if (!p || p.alive) return;
        p.alive = true;
        p.hp = p.maxHp;
        p.spawnIndex = (p.spawnIndex + 3) % this.maxClients;
        p.spawnAt = Date.now();
      }, 2200);
    }
    this.checkWinAfterElim();
  }

  // ---- mode helpers --------------------------------------------------------
  // Juggernaut: one player wears the heavy suit (900 HP) until somebody kills them
  setJuggernaut(id) {
    if (!id) return;
    const prev = this.state.jug;
    this.state.players.forEach((p, pid) => {
      if (pid === id) {
        p.maxHp = JUGGERNAUT_HP;
        p.hp = JUGGERNAUT_HP;
        p.alive = true;
        p.spawnAt = Date.now();
      } else if (pid === prev) {
        p.maxHp = 300;
        p.hp = Math.min(p.hp, 300);
      }
    });
    this.state.jug = id;
    this.broadcast("jug", { id });
  }

  // Kill Confirmed: a dog tag drops where the victim fell
  addKcTag(victimId, killerId, x, z) {
    if (!this.kcTags) this.kcTags = new Map();
    const key = String(victimId || "");
    if (!key) return;
    this.kcTags.set(key, { k: String(killerId || ""), x: Number(x) || 0, z: Number(z) || 0, at: Date.now() });
    this.clock.setTimeout(() => {
      if (this.state.phase !== "playing") return;
      const tag = this.kcTags && this.kcTags.get(key);
      if (!tag) return;
      this.kcTags.delete(key);
      this.broadcast("tag-gone", { v: key, why: "expired" });
    }, KC_TAG_MS);
  }

  onTag(client, data) {
    if (this.state.phase !== "playing" || this.mode !== "kill-confirmed") return;
    if (!data || typeof data !== "object") return;
    const sid = client.sessionId;
    const player = this.state.players.get(sid);
    if (!player || !player.alive) return;
    const key = String(data.v || "");
    if (!key) return;
    const tag = this.kcTags && this.kcTags.get(key);
    if (!tag) return;
    const dist = Math.hypot(player.x - tag.x, player.z - tag.z);
    if (dist > KC_TAG_RADIUS) return;
    this.kcTags.delete(key);
    const ok = !!tag.k && tag.k === sid;
    const killer = tag.k ? this.state.players.get(tag.k) : null;
    if (ok && killer) {
      killer.kills += 1;
      killer.score = Math.min(4294967295, (killer.score | 0) + 100);
    }
    this.broadcast("tag-taken", {
      v: key, by: sid, ok, kn: killer ? killer.name : "",
    });
    if (ok && killer && killer.kills >= KILL_CONFIRMED_KILLS_TO_WIN) {
      this.endMatch(sid);
    }
  }

  // Grapple Trial: checkpoints are reached in order; the last one is the finish
  onCheckpoint(client, data) {
    if (this.state.phase !== "playing" || this.mode !== "grapple-trial") return;
    const sid = client.sessionId;
    const player = this.state.players.get(sid);
    if (!player || !player.alive) return;
    const i = data && typeof data === "object" ? Math.floor(Number(data.i)) : 0;
    if (!Number.isFinite(i) || i < 1 || i > GRAPPLE_TRIAL_CPS) return;
    const cur = this.trialCp ? (this.trialCp.get(sid) | 0) : 0;
    if (i !== cur + 1) return;
    const now = Date.now();
    const last = this.trialAt ? (this.trialAt.get(sid) || 0) : 0;
    if (now - last < 350) return;
    if (!this.trialCp) this.trialCp = new Map();
    if (!this.trialAt) this.trialAt = new Map();
    this.trialCp.set(sid, i);
    this.trialAt.set(sid, now);
    this.broadcast("cp", { a: sid, i });
    if (i >= GRAPPLE_TRIAL_CPS) this.endMatch(sid);
  }

  // a player on the given duel team, to name the winner (a living one first)
  teamMateId(team) {
    const want = (team | 0) === 1 ? 1 : 0;
    let aliveId = "";
    let anyId = "";
    this.state.players.forEach((p, id) => {
      if ((p.team | 0) !== want) return;
      if (!anyId) anyId = id;
      if (!aliveId && p.alive) aliveId = id;
    });
    return aliveId || anyId;
  }

  checkWinAfterElim() {
    if (this.state.phase !== "playing" || this.mode !== "battle-royale") return;
    let alive = 0;
    let lastId = "";
    this.state.players.forEach((p, id) => {
      if (p.alive) { alive++; lastId = id; }
    });
    if (alive <= 1) this.endMatch(lastId);
  }

  endMatch(winnerId) {
    if (this.state.phase !== "playing") return;
    this.state.phase = "ended";
    const winner = winnerId ? this.state.players.get(winnerId) : null;
    this.state.winnerId = winner ? winnerId : "";
    this.state.winnerName = winner ? winner.name : "";
    this.state.winnerTeam = winner ? winner.team : 0;
    this.endedAt = Date.now();
    this.setMetadata({ mode: this.mode, map: this.map, teamSize: this.teamSize, perspective: this.perspective, phase: "ended" });

    const results = [];
    this.state.players.forEach((p, id) => {
      results.push({ id, name: p.name, kills: p.kills, bot: p.isBot, team: p.team });
    });
    results.sort((a, b) => b.kills - a.kills);
    this.broadcast("match-end", {
      winnerId: this.state.winnerId,
      winnerName: this.state.winnerName,
      winnerIsBot: winner ? winner.isBot : false,
      winnerTeam: this.state.winnerTeam,
      time: this.state.matchTime,
      mode: this.mode,
      teamSize: this.teamSize,
      killsA: this.state.killsA,
      killsB: this.state.killsB,
      results: results.slice(0, 10),
    });

    // let everybody read the result screen, then close the room
    this.clock.setTimeout(() => {
      try { this.disconnect(); } catch (_) {}
    }, 20000);
  }

  onDispose() {
    liveRooms.delete(this);
    this.lastHitAt.clear();
    this.lastStateAt.clear();
    this.lastBotStateAt.clear();
    this.readyClients.clear();
  }
}
