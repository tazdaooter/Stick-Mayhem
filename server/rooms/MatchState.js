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
  // deaths and score: the scoreboard reads them (100 a kill, 150 a headshot)
  deaths: t.uint16().default(0),
  score: t.uint32().default(0),
  weapon: t.string().default("knife"),
  // the look the player wears (clothes, character skin, color) and the skin of
  // the gun in their hand: everyone in the room draws them the same
  look: t.string().default(""),
  skin: t.string().default("default"),
  // the attachments on the gun in their hand: four slot digits ("" = no gun)
  attach: t.string().default(""),
  // the kill effect this player wears (white, green, red ...), shown to their
  // victims as well as themselves when they get a kill
  fx: t.string().default(""),
  alive: t.boolean().default(true),
  connected: t.boolean().default(true),
  spawnIndex: t.uint8().default(0),
  // duel team: 0 or 1 (everyone else is 0)
  team: t.uint8().default(0),
  // server clock (ms) of this player's last spawn (spawn protection in duel)
  spawnAt: t.float64().default(0),
  // server clock (ms) of the last state message from this player's client
  seenAt: t.float32().default(0),
}, "NetPlayer");

export const MatchState = schema({
  mode: t.string().default("battle-royale"),
  map: t.string().default("projects"),
  // lobby -> loading -> playing -> ended
  phase: t.string().default("lobby"),
  // the host of this room (a private / squad room's host starts the match)
  hostId: t.string().default(""),
  // juggernaut: the player wearing the heavy suit ("" = none yet)
  jug: t.string().default(""),
  // a friends-only private room fills no bots; a squad room and public rooms do
  fillBots: t.boolean().default(true),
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
  winnerTeam: t.uint8().default(0),
  // duel team size (1, 2 or 3); 0 for other modes, and duel team kills
  teamSize: t.uint8().default(0),
  killsA: t.uint8().default(0),
  killsB: t.uint8().default(0),
  players: t.map(NetPlayer),
}, "MatchState");
