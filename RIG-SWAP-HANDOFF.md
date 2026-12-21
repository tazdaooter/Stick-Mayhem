# HANDOFF — Stick Mayhem rig swap (read first)

Repo: `../Stick Mayhem` (branch main, pushes auto-deploy to tazdaooter.github.io/Stick-Mayhem/ in ~25–35 s).
Game: `public/index.html` (~30k lines, three.js r128 CDN, single file) mirrored byte-for-byte to `docs/index.html`
(delete docs file, move_file copy). No shell/terminal — only file, git and browser tools.

## Task
Replace the in-game character rigs in `public/index.html` with the new skinned rig from `public/character.js`
(24 bones: hips, spine1, spine2, chest, neck, head, armL/foreL/handL/mittL/thumbL, armR/foreR/handR/mittR/thumbR,
thighL/calfL/footL/toeL, thighR/calfR/footR/toeR; `StickCharacter.build({color, face})` → `root, mesh, skeleton,
bones, list`; presets idle/run/jump/slide/aim via `preset(name,t)`, `pose(angles)`, `update(dt)`).
**ONLY the rig itself changes — do NOT change any animations, poses, timings, presets or gameplay behaviour.**

## How to swap without breaking anything
1. Read how the old rig is built in `index.html` (search for `buildCharacterRig`, the arm/leg bone references,
   wrist/muzzle anchors, `updateGunHold`, reload/throw poses, `animateBotArticulation`, `applyCharacterSnapshot`,
   `getPlayerSnapshot`, `attachCharacterKnife`, grapple anchors `outer_wrist_watch` / `wristGrapple*`, view models).
2. Add an adapter: build the new rig with `StickCharacter.build`, map the old bone names/lengths/anchors onto the new
   bones (keep the old function signatures: pose setter, anchor getters, view-model group), keep the old rig behind a flag.
3. Run the existing test harness (the hidden iframe + `window.__T` method used before: fetch index.html, inject the
   test script before the last `</script>`, load as a blob iframe, eval with `browse` — see CITY-HANDOFF.md for deploy
   and testing rules). Test: arm/leg poses, aim, reload, throw, grapple anchors, third-person body, bots, duels,
   every mode — old vs new side by side.
4. Clean up the old rig code once tests pass; mirror `docs/`; commit + push; verify live (page loads, no console
   errors, tests pass) before saying done.

## Working rules that worked in the last chat
- Read before editing (search_files → read_file), never guess at code.
- Verify every change live: `browse` eval after deploy (~25 s wait, check the deployed file's version string first),
  screenshot WebGL via `img.src = canvas.toDataURL()` trick when needed, then remove the temp img.
- Commit and push every pass; keep replies short; never claim something is verified unless tested.
- If a test fails, read the error line and fix that first; don't rewrite scenes on a guess.
- No animation changes this pass — rig geometry/bones/anchors only.
