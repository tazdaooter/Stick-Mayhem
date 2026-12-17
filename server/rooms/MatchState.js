// Stick Mayhem — synchronized room state (Colyseus schema v5, decorator-free).
// One room instance is one lobby / one match. Everything the clients need to see
// about each other lives here: who is in the room, where they are, what weapon
// they hold, their health and their kills.
import { schema, t } from "@colyseus/schema";

export const NetPlayer = schema({
  name: t.string().default("PLAYER"),
  isBot: t.boolean().default(false),
  // sessionId of the human whose client runs this bot's AI ("" for humans)
  host: t.string().default(""),
  x: t.float32().default(0),
  y: t.float32().default(0),
  z: t.float32().default(0),
  ry: t.float32().default(0),
  // bitfield: 1 grounded, 2 crouch, 4 slide, 8 tac sprint, 16 ads, 32 knife, 64 reloading
  flags: t.uint16().default(0),
  hp: t.uint16().default(300),
  maxHp: t.uint16().default(300),
  kills: t.uint16().default(0),
  weapon: t.string().default("knife"),
  alive: t.boolean().default(true),
  connected: t.boolean().default(true),
  spawnIndex: t.uint8().default(0),
  // server clock (ms) of the last state message from this player's client
  seenAt: t.float32().default(0),
}, "NetPlayer");

export const MatchState = schema({
  mode: t.string().default("battle-royale"),
  map: t.string().default("projects"),
  // lobby -> loading -> playing -> ended
  phase: t.string().default("lobby"),
  humans: t.uint8().default(0),
  bots: t.uint8().default(0),
  maxPlayers: t.uint8().default(25),
  minHumans: t.uint8().default(2),
  // matchmaking: seconds left before the empty seats are filled with bots
  timeLeft: t.uint8().default(120),
  queueDeadline: t.float64().default(0),
  matchTime: t.float32().default(0),
  stormTime: t.float32().default(0),
  stormRadius: t.float32().default(0),
  winnerId: t.string().default(""),
  winnerName: t.string().default(""),
  players: t.map(NetPlayer),
}, "MatchState");
