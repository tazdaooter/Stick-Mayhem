// Stick Mayhem — multiplayer server entry point.
//
//   npm install
//   npm start            (listens on $PORT, default 2567)
//
// The same service hosts the game page and the Colyseus multiplayer backend:
//   /                 the game (public/index.html) — its server address is
//                     detected automatically from its own origin
//   /health           JSON health check (Render health check path)
//   /api/info         what this server runs
//   /matchmake/...    Colyseus matchmaking (used by the game SDK)
//   ws upgrade        real-time room traffic
import { defineServer, defineRoom } from "colyseus";
import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MatchRoom, LOBBY_MAX_WAIT } from "./rooms/MatchRoom.js";
import { accountRoutes } from "./accounts.js";

const port = Number(process.env.PORT || 2567);
const here = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.join(here, "..", "public");

const server = defineServer({
  // Role Play sends photo posts and low-fps live / FaceTime frames over the
  // room (data URLs): Colyseus's small default payload would close the socket
  maxPayload: 1024 * 1024,
  rooms: {
    // matchmaking is filtered by game mode and map, so Battle Royale and Free
    // For All never land in the same room, and each map has its own rooms; a
    // duel also filters by the camera choice, so a first-person duelist only
    // ever meets another first-person duelist (and third person the same)
    stick_mayhem: defineRoom(MatchRoom).filterBy(["mode", "map", "teamSize", "perspective"]),
  },
  express: (app) => {
    app.use((req, res, next) => {
      res.setHeader("Access-Control-Allow-Origin", "*");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
      res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
      if (req.method === "OPTIONS") { res.status(204).end(); return; }
      next();
    });

    app.get("/health", (req, res) => res.json({ ok: true, game: "stick-mayhem", uptime: process.uptime() }));
    // accounts, reports and bans (JSON bodies, CORS preflight answered above)
    app.use(express.json({ limit: "32kb" }));
    accountRoutes(app);
    app.get("/api/info", (req, res) => {
      res.json({
        ok: true,
        game: "stick-mayhem",
        room: "stick_mayhem",
        modes: ["free-for-all", "duel", "gun-game", "one-chamber", "quick-draw", "juggernaut", "gun-roulette", "tomahawk-tag", "role-play", "battle-royale"],
        maxWaitSeconds: LOBBY_MAX_WAIT,
        gamePage: "/",
      });
    });

    // the game itself, served next to the backend: the page then finds this
    // server on its own origin, so no server URL has to be configured
    app.use(express.static(publicDir, {
      index: "index.html",
      setHeaders: (res, filePath) => {
        if (/index\.html$/.test(filePath) || /net-config\.json$/.test(filePath)) {
          res.setHeader("Cache-Control", "no-cache");
        } else {
          // the model and the libraries are big and never change file to file:
          // a week in the browser cache keeps them from costing bandwidth on
          // every visit (Render's free tier counts every byte served)
          res.setHeader("Cache-Control", "public, max-age=604800");
        }
      },
    }));
  },
});

server.listen(port);
console.log("Stick Mayhem server listening on port " + port);
console.log("Game page: http://localhost:" + port + "/");
console.log("Health:    http://localhost:" + port + "/health");
