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

const MODE_LIMITS = {
  "battle-royale": { maxClients: 25, minHumans: 2 },
  "free-for-all": { maxClients: 10, minHumans: 2 },
};

// ---- matchmaking -----------------------------------------------------------
export const LOBBY_MAX_WAIT = 120;   // seconds. The match never waits longer.
const LOBBY_EARLY_AFTER = 18;        // seconds waited before an early start (minimum humans met)
const LOADING_MAX_WAIT = 30;         // seconds for clients to report the map loaded

// ---- match rules -----------------------------------------------------------
const FFA_MATCH_TIME = 240;           // seconds
const FFA_KILLS_TO_WIN = 20;
const RECONNECT_GRACE = 20;           // seconds a dropped player's seat is held

// ---- Battle Royale storm (same code/shape as the client) --------------------
const STORM_PHASE_TIME = 120;
const STORM_SHRINK_TIME = 35;
const STORM_DAMAGE = 25;
const STORM_DAMAGE_INTERVAL = 6;
const STORM_RINGS = [1.42, 1.0, 0.68, 0.46, 0.30, 0.19, 0.11, 0.06];
const MAP_HALF = { projects: 190, harbor: 1450, "city-lights": 44, "shooting-range": 22 };

// ---- validation limits -----------------------------------------------------
const MAX_HIT_DAMAGE = 160;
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

function stormRadiusAt(t, mapHalf) {
  const n = STORM_RINGS.length;
  const phase = Math.min(n - 1, Math.floor(t / STORM_PHASE_TIME));
  const local = t - phase * STORM_PHASE_TIME;
  const from = STORM_RINGS[phase] * mapHalf;
  const to = STORM_RINGS[Math.min(n - 1, phase + 1)] * mapHalf;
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
    const mode = opts.mode === "free-for-all" ? "free-for-all" : "battle-royale";
    let map = typeof opts.map === "string" ? opts.map : "projects";
    if (mode === "free-for-all") map = "city-lights";
    if (mode === "battle-royale" && map !== "harbor") map = "projects";
    const limits = MODE_LIMITS[mode];

    this.mode = mode;
    this.map = map;
    this.minHumans = limits.minHumans;
    this.maxClients = limits.maxClients;

    this.state.mode = mode;
    this.state.map = map;
    this.state.phase = "lobby";
    this.state.maxPlayers = this.maxClients;
    this.state.minHumans = this.minHumans;
    this.state.timeLeft = LOBBY_MAX_WAIT;
    this.state.queueDeadline = 0;
    this.metadata = { mode, map, phase: "lobby" };

    this.hostId = "";
    this.queueStart = 0;
    this.phaseTimer = 0;
    this.stormDamageTimer = STORM_DAMAGE_INTERVAL;
    this.lastHitAt = new Map();
    this.lastStateAt = new Map();
    this.lastBotStateAt = new Map();
    this.readyClients = new Set();
    this.botCounter = 0;
    this.endedAt = 0;

    // 5 Hz lobby clock (countdown + start conditions)
    this.clock.setInterval(() => this.tickLobby(), 200);
    // 10 Hz match loop
    this.setSimulationInterval((deltaTimeMs) => this.tick(Math.min(0.25, deltaTimeMs / 1000)), 100);

    this.onMessage("s", (client, data) => this.onPlayerState(client, data));
    this.onMessage("b", (client, data) => this.onBotStates(client, data));
    this.onMessage("fire", (client, data) => this.onFire(client, data));
    this.onMessage("hit", (client, data) => this.onHit(client, data));
    this.onMessage("bd", (client, data) => this.onBotDamage(client, data));
    this.onMessage("ready", (client) => this.onClientReady(client));
    this.onMessage("ping", (client) => { try { client.send("pong", Date.now()); } catch (_) {} });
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
    if (!next) return;
    this.state.players.forEach((p) => {
      if (p.isBot) p.host = next;
    });
  }

  // ---- lifecycle -----------------------------------------------------------
  onJoin(client, options) {
    if (this.state.phase !== "lobby") {
      // a room that already left the lobby never takes new players
      try {
        client.send("room-error", { code: "in_progress" });
        client.leave(4020);
      } catch (_) {}
      return;
    }
    const opts = options || {};
    const usedSlots = new Set();
    this.state.players.forEach((p) => usedSlots.add(p.spawnIndex));
    let slot = 0;
    while (usedSlots.has(slot) && slot < this.maxClients) slot++;

    const player = new NetPlayer({
      name: cleanName(opts.name),
      isBot: false,
      host: "",
      hp: 300,
      maxHp: 300,
      alive: true,
      connected: true,
      weapon: "knife",
      spawnIndex: slot,
    });
    this.state.players.set(client.sessionId, player);
    client.userData = { name: player.name, joinedAt: Date.now() };
    this.lastStateAt.set(client.sessionId, 0);
    if (!this.hostId) this.hostId = client.sessionId;
    if (!this.queueStart) {
      this.queueStart = Date.now();
      this.state.queueDeadline = this.queueStart + LOBBY_MAX_WAIT * 1000;
    }
    this.recount();
    client.send("welcome", {
      sessionId: client.sessionId,
      mode: this.mode,
      map: this.map,
      hostId: this.hostId,
      maxWait: LOBBY_MAX_WAIT,
    });
  }

  async onLeave(client, consented) {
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
      player.connected = false;
      player.alive = false;
      this.recount();
      if (this.hostId === sessionId) this.reassignHost();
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
      // gone for good: an eliminated player, and the bots move to the next human
      if (player.alive) {
        player.alive = false;
        player.hp = 0;
        this.broadcast("elim", {
          v: sessionId, k: "", z: "left",
          vn: player.name, kn: "", vk: "PLAYER",
        });
      }
      if (this.hostId === sessionId) this.reassignHost();
      this.recount();
      this.checkWinAfterElim();
    }
  }

  // ---- lobby / matchmaking ------------------------------------------------
  tickLobby() {
    if (this.state.phase !== "lobby") return;
    if (!this.queueStart) return;
    const waited = (Date.now() - this.queueStart) / 1000;
    const left = Math.max(0, LOBBY_MAX_WAIT - waited);
    this.state.timeLeft = Math.ceil(left);
    const humans = this.state.humans;
    if (humans <= 0) {
      // nobody left: restart the wait for the next player who shows up
      this.queueStart = 0;
      this.state.queueDeadline = 0;
      this.state.timeLeft = LOBBY_MAX_WAIT;
      return;
    }
    const full = humans >= this.maxClients;
    const early = humans >= this.minHumans && waited >= LOBBY_EARLY_AFTER;
    const expired = waited >= LOBBY_MAX_WAIT;
    if (full || early || expired) this.startMatch();
  }

  startMatch() {
    if (this.state.phase !== "lobby") return;
    const usedSlots = new Set();
    this.state.players.forEach((p) => {
      if (!p.isBot) usedSlots.add(p.spawnIndex);
    });
    if (!this.hostId || !this.state.players.get(this.hostId)) {
      this.hostId = this.firstHumanId();
    }
    // fill every empty seat with an AI bot, run by the bot host's client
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
      });
      this.state.players.set(id, bot);
    }
    this.recount();
    this.state.phase = "loading";
    this.state.matchTime = 0;
    this.state.stormTime = 0;
    this.phaseTimer = 0;
    this.readyClients.clear();
    this.stormDamageTimer = STORM_DAMAGE_INTERVAL;
    this.lock();
    this.setMetadata({ mode: this.mode, map: this.map, phase: "loading" });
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
    this.state.stormRadius = STORM_RINGS[0] * half;
    this.stormDamageTimer = STORM_DAMAGE_INTERVAL;
    this.state.players.forEach((p) => {
      p.alive = true;
      p.hp = p.maxHp;
    });
    this.setMetadata({ mode: this.mode, map: this.map, phase: "playing" });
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

    if (this.mode === "battle-royale") {
      this.state.stormTime += dt;
      const half = MAP_HALF[this.map] || 190;
      const radius = stormRadiusAt(this.state.stormTime, half);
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

    // Free For All: first to the kill target wins, or the clock runs out
    if (this.state.matchTime >= FFA_MATCH_TIME) {
      let bestId = "";
      let bestKills = -1;
      this.state.players.forEach((p, id) => {
        if (p.kills > bestKills) { bestKills = p.kills; bestId = id; }
      });
      this.endMatch(bestId);
    }
  }

  // ---- messages from clients ---------------------------------------------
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
    // reject impossible teleports (a real grapple moves at most ~25 m/s)
    if (player.seenAt > 0 && moved > (MAX_SPEED * dtMs) / 1000 + POSITION_LEAD_SLACK) return;

    player.x = clamp(nx, -4000, 4000);
    player.y = clamp(ny, -200, 400);
    player.z = clamp(nz, -4000, 4000);
    player.ry = Number.isFinite(Number(data[3])) ? clamp(Number(data[3]), -Math.PI * 4, Math.PI * 4) : player.ry;
    player.flags = (Number(data[4]) | 0) & 0xffff;
    if (data.length > 5 && typeof data[5] === "string") {
      const w = data[5].slice(0, 16);
      if (w && w !== player.weapon) player.weapon = w;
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

  onHit(client, data) {
    if (this.state.phase !== "playing") return;
    if (!data || typeof data !== "object") return;
    const attacker = this.state.players.get(client.sessionId);
    if (!attacker || !attacker.alive) return;
    const targetId = String(data.t || "");
    if (!targetId || targetId === client.sessionId) return;
    const target = this.state.players.get(targetId);
    if (!target || !target.alive) return;
    const now = Date.now();
    if (now - (this.lastHitAt.get(client.sessionId) || 0) < HIT_COOLDOWN_MS) return;
    this.lastHitAt.set(client.sessionId, now);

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
    const now = Date.now();
    if (now - (this.lastHitAt.get(attackerId) || 0) < HIT_COOLDOWN_MS) return;
    this.lastHitAt.set(attackerId, now);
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
    const amount = clamp(Math.round(dmg), 1, MAX_HIT_DAMAGE);
    target.hp = Math.max(0, target.hp - amount);
    if (target.hp > 0) return;

    target.alive = false;
    target.hp = 0;
    const killer = attackerId && attackerId !== targetId ? this.state.players.get(attackerId) : null;
    if (killer) killer.kills += 1;

    this.broadcast("elim", {
      v: targetId,
      k: killer ? attackerId : "",
      z: zone || "body",
      vn: target.name,
      kn: killer ? killer.name : "",
      vk: target.isBot ? "BOT" : "PLAYER",
      kk: killer ? (killer.isBot ? "BOT" : "PLAYER") : "",
    });

    // Free For All: first to the kill target ends the match
    if (this.mode === "free-for-all" && killer && killer.kills >= FFA_KILLS_TO_WIN) {
      this.endMatch(attackerId);
      return;
    }
    // Free For All: a dead player comes back in on a fresh spawn slot shortly
    if (this.mode === "free-for-all") {
      const victimId = targetId;
      this.clock.setTimeout(() => {
        if (this.state.phase !== "playing") return;
        const p = this.state.players.get(victimId);
        if (!p || p.alive) return;
        p.alive = true;
        p.hp = p.maxHp;
        p.spawnIndex = (p.spawnIndex + 3) % this.maxClients;
      }, 2200);
    }
    this.checkWinAfterElim();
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
    this.endedAt = Date.now();
    this.setMetadata({ mode: this.mode, map: this.map, phase: "ended" });

    const results = [];
    this.state.players.forEach((p, id) => {
      results.push({ id, name: p.name, kills: p.kills, bot: p.isBot });
    });
    results.sort((a, b) => b.kills - a.kills);
    this.broadcast("match-end", {
      winnerId: this.state.winnerId,
      winnerName: this.state.winnerName,
      winnerIsBot: winner ? winner.isBot : false,
      time: this.state.matchTime,
      mode: this.mode,
      results: results.slice(0, 10),
    });

    // let everybody read the result screen, then close the room
    this.clock.setTimeout(() => {
      try { this.disconnect(); } catch (_) {}
    }, 20000);
  }

  onDispose() {
    this.lastHitAt.clear();
    this.lastStateAt.clear();
    this.lastBotStateAt.clear();
    this.readyClients.clear();
  }
}
