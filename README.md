# Stick Mayhem — game + Colyseus multiplayer server

One repository that deploys as one service on Render:

- **the game page** — `public/index.html` (the whole Stick Mayhem game, with the `SMNet` network layer)
- **the Colyseus multiplayer backend** — `server/` (Battle Royale + Free For All rooms)
- **the Colyseus JS SDK** — `public/vendor/colyseus.js` (served with the page, no CDN needed)

Because the same service serves the game page and the WebSocket backend, the game
finds its server **automatically on its own origin** — there is no server URL to
configure after deployment.

```
/                     (this folder is the GitHub repository root)
├─ render.yaml                    Render Blueprint: one Docker web service
├─ Dockerfile                     Node 22, copies server/ + public/, npm start
├─ package.json                   server dependencies + start script
├─ server/
│  ├─ index.js                    defineServer + static game page + /health
│  └─ rooms/
│     ├─ MatchState.js            synchronized room state (schema v5)
│     └─ MatchRoom.js             lobby, matchmaking, rules, damage, storm
├─ public/
│  ├─ index.html                  the game (Stick Mayhem)
│  ├─ vendor/colyseus.js          Colyseus browser SDK 0.18.10
│  └─ net-config.json             optional { "serverUrl": "" }
├─ .github/workflows/deploy.yml   CI: syntax + boot + live-URL verification
└─ .gitignore
```

## Deploy (about five minutes, one time)

1. **Put this folder on GitHub.** Create an empty repository (for example
   `stick-mayhem`) and push the contents of this folder to its `main` branch:

   ```bash
   git init -b main
   git add .
   git commit -m "Stick Mayhem game + Colyseus server"
   git remote add origin https://github.com/<you>/stick-mayhem.git
   git push -u origin main
   ```

2. **Create the Render Blueprint.** On <https://dashboard.render.com>: **New →
   Blueprint**, pick the repository, **Apply**. Render reads `render.yaml` and
   creates one Docker web service named `stick-mayhem` with `autoDeploy: true` and
   health check `/health`.
   (Pick the free plan to start; free services sleep after 15 minutes without
   traffic and take ~30–50 s to wake — the game waits up to 90 s and says so.)

3. **Open the URL Render gives you**, for example
   `https://stick-mayhem.onrender.com`. That is the game **and** the server.
   In the game: **NEW GAME → BATTLE ROYALE → THE PROJECTS** (or HARBOR CITY) →
   it connects, shows matchmaking, loads and starts. Free For All works the same.
   **Shooting Range stays solo and never touches the server.**

From then on every `git push` to `main` redeploys the service automatically.

## How the server address configures itself

The game's `smResolveServerUrl()` tries, in order, taking the first one that
answers:

1. `?server=https://...` in the page link (shareable invite; it is remembered).
2. The address saved in **Settings → MULTIPLAYER → SERVER URL**.
3. `window.STICK_MAYHEM_SERVER_URL`, if a page sets it.
4. `./net-config.json` next to the page: `{ "serverUrl": "https://..." }`.
5. **The page's own origin** — `/health` on the host that served the page. On the
   Render deploy this hits, so the address is automatic.

If none answer, the game shows a real error ("No Stick Mayhem server answered")
with **PLAY OFFLINE** still available. The manual field is only needed when the
game page is hosted somewhere other than this server (e.g. GitHub Pages): paste
the Render URL (`https://stick-mayhem.onrender.com`) there and tap SAVE.

## What the server is authoritative for

- Human health, all damage (human → human, human → bot, bot → human, bot → bot, storm)
- Eliminations and kill credits
- Matchmaking clock, match clock, Battle Royale storm clock + ring radius
- Spawn slots, room lock, phase, winner / results
- Rejecting impossible state (speed check), hit spam (cooldown), hits over range (140 m)

Bots run on one client (the **bot host**) with the game's existing bot AI and are
reported up at ~12 Hz; the server still stores their health and decides their
deaths and kills, and moves bot hosting to the next human if the host leaves.

| Mode | Max players | Early start | Max wait | Win |
|---|---|---|---|---|
| Battle Royale | 25 | 2+ humans after 18 s | 120 s | last one standing |
| Free For All | 10 | 2+ humans after 18 s | 120 s | 20 kills or 4 min |

When the 120 s deadline hits, empty seats are filled with AI bots. The room locks
when the match starts, so nobody joins a running match. A dropped player's seat is
held for 20 s for reconnection.

## GitHub Actions

`.github/workflows/deploy.yml` runs on every push and pull request:

- **check**: `npm install`, `node --check` on the server files, game-page sanity
  checks, then boots the server on port 2599 and curls `/health`, `/api/info`, `/`
  and `/vendor/colyseus.js`. This works with no secrets at all.
- **deploy** (only on `main`, all optional):
  - `RENDER_DEPLOY_HOOK_URL` (Render → your service → Settings → Deploy Hook):
    triggers a deploy from the workflow too.
  - `RENDER_API_KEY` + `RENDER_SERVICE_ID`: reads the live `https://...` URL from
    the Render API, waits for `/health` to answer, and verifies the game page is
    served from the same URL.

Nothing else is required: no database, no API keys, no auth provider. The only
thing you have to supply is the GitHub account and the Render account (both free
to start).

## Run it locally (optional)

```bash
cd multiplayer
npm install
npm start        # http://localhost:2567  (game + server)
```

Open <http://localhost:2567/> — the game detects `http://localhost:2567` itself.
Two browser tabs on that URL will match into the same room.

## Not verified from the chat that built this

No `npm install`, no server boot and no two-client match could be run while this
was written (no shell or Node runtime in the chat). The workflow's **check** job
is the first real test: read its log on the Actions tab. If the Colyseus SDK
import or a 0.18 API name needs a tweak, the log says exactly which line.
