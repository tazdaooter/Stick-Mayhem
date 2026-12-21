# HANDOFF — Stick Mayhem city map + Clay City game (read this first)

## Where things are
- Map code: `public/city.js` + `public/city-viewer.html` (mirrored byte-for-byte to `docs/` for GitHub Pages).
  Live: https://tazdaooter.github.io/Stick-Mayhem/city-viewer.html
- Character rig: `public/character.js` + `character-viewer.html` (24 bones, 1.8 m tall, clay look).
- Separate project for the game: **Clay City** (own chat). Walking-scale spec: `/scratchpad/clay-city-walking-district-spec.md`
  (in this chat's scratchpad; copy it into the repo if a new chat needs it).
- Git: repo `../Stick Mayhem`, branch `main`, pushes auto-deploy (Pages ready in ~25–35 s). No shell; use git tools.

## How to deploy safely (this bit matters)
1. Edit `public/*`. 2. Bump `city.js?v=N` in `public/city-viewer.html` (Pages/browser caches per URL; the HTML
query string is NOT enough — the script version is). 3. `delete_file docs/...` then `move_file copy:true public→docs`.
4. `git_commit` + `git_push`. 5. Wait ~25 s and check the deployed HTML has the new `?v=N` BEFORE loading.
6. Verify live with `browse` eval (stats/calls/errors), screenshot via `img.src = city.snap()` trick (WebGL canvas
shots are stale in this browser), then remove the `__snap` img so the live canvas shows.

## Data sources (verified working from the phone browser)
- NYC shorelines/boroughs: `data.cityofnewyork.us/resource/gthc-hcne.geojson` (land only; drop borocode 5 Staten Island;
  drop Queens Rockaway polygon maxLon>-73.76 & minLat<40.60).
- NYC streets: `inkn-q76z` (`$select=the_geom,streetwidth,boroughcode,full_street_name`, 122,368 rows; drop boroughcode 5
  and Rockaway; paginate 20000/request, concurrency 3).
- NYC footprints: `5zhs-2jue` (`the_geom,height_roof` ft; `within_box(the_geom,s,w,n,e)` + `$order=height_roof DESC` works;
  2000 rows ≈ 1 s; 122k rows in Manhattan bbox; **1.1M citywide** — load per area/tile, never all at boot).
- Yonkers outline: Nominatim `search?q=Yonkers,+New+York&format=json&polygon_geojson=1`.
- Yonkers/any-city roads: `tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/Transportation/MapServer/{2,6,8}/query`
  (geojson, bbox, 2000/page, fast, CORS OK).
- Buildings outside NYC: Overpass `https://ovp.dresel.systems/api-na/interpreter` (EU: `/api/interpreter`). Main
  overpass-api.de = 502 often; private.coffee/kumi/VK failed. Small tiles ~0.015°×0.02° ≈ 5 s / ~1,500 buildings.
  Tags: height, building:levels (mostly missing → estimate). OSM buildings are real houses → pitched roofs.
- Elevation: `s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png` (z11, 256², decode
  `R*256+G+B/256-32768`). opentopodata failed. Any-city works with the same tiles.
- Street names for painted road names: `full_street_name` now selected in the street query.

## Current map build (city.js v=38)
All merged into ONE static vertex-coloured mesh (MeshBasicMaterial + one 128 px CanvasTexture, baked sun shading, 8-bit
colours, 16-bit integer UVs) split into fixed 6 km tiles for frustum culling; a second detail-tile LOD layer (doors,
stoops, hydrants, trees, tanks, interiors, cars, poles) shown only when orbit.dist < 14 km; roofs of 110 hollow buildings
in a cutaway mesh; streets/cables as LineSegments. Render on demand, dynamic pixel ratio while dragging, matrices frozen.
In: shorelines, 115k streets, real hills (terrarium), all Yonkers OSM buildings (9 tiles), 10 NYC districts + 48
Manhattan low-rise pages + 36 citywide sample pages (real footprints), parks, 6 bridges, ~40 landmarks, yards/grass,
sidewalks, roofs (pitched on houses), chimneys, porches, hedges, fences, driveways, ACs, retaining walls, parked cars,
school bus, poles with transformer drums/lamp arms/crossing wires, hydrants, trees, 110 interiors with cutaway, address
search (Nominatim) + hotspots, SAVE OBJ export of the district (metres + vertex colours) for SculptGL/Mixos.
Units: 1 unit = 1 km, origin City Hall (40.7128,-73.97), north = -z. `X(lon)=(lon+73.97)*84.3`, `Z(lat)=-(lat-40.7128)*110.574`.
NOTE: `hAt(x,z)` is ground height in km; when adding metre sizes divide by 1000 (a yard in metres once covered the city).

## Known pitfalls already hit
- Hill cell size must be 0.25 (km), not 0.0026. Grass yard radius must be ×0.001 (m→km).
- Freeing CPU geometry arrays after the first GPU upload breaks anything that needs them later (exportOBJ, editor
  selection box) — currently NOT freed in the viewer for that reason.
- three.js editor (threejs.org/editor, r187): load via eval fetch of city.js, linearise vertex colours (c = (v/255)^2.2),
  set texture `colorSpace = SRGBColorSpace`, addObject, turn the autosaver checkbox off, camera near ~0.005.
- Free no-sign-in model sites: SculptGL (stephaneginier.com/sculptgl, Files→Import→Add .obj) — Mixos Mold needs sign-in.
- Stay on the phone-budget plan: tiles + LOD + one material/texture, no lights/shadows, render on demand.

## What is still to do (the plan)
1. **The remaining 94% of NYC's 1.1M footprints** — load per area/tile on demand (bbox query around the camera/target,
cached in IndexedDB), because boot-time page fetching is too slow (48+36 pages already push ~45 s load and several
million tris). Also keep an eye on the phone budget; consider per-tile detail meshes.
2. Painted street names on the road ("BEECH ST") — names are now in the street data (needs a second canvas texture or a
textured name quad).
3. Interiors for the majority of buildings (door portal + on-demand room/stairs/collision) — game matter, see Clay City.
4. Other cities: same pipeline (Nominatim → Overpass dresel → Terrarium) for any city in the game.
5. Then, only when the user says **go**: the game — **third person**, same keys as before (WASD/arrows, Space, Shift,
E/Enter, R, P/Esc), no sliding (roll later), lowest-end phone, majority enterable, walkable district at 1 unit = 1 m.

## User preferences (important)
- They want the map accurate, nothing blank/beige, reference Google Earth/Maps **in first person** (Street View, eye
  level) — say "Open google earth" before referencing — then come straight back to the map and add what was seen.
- Reference back and forth every piece; commit and push each pass; don't claim done before verified live; keep it short.
- They prefer modelling on a real external 3D website (SculptGL now; Mixos needs sign-in), not only our viewer.
