# Clay City — walking-scale district build (third person)

Goal: the map-accurate game view — walk a real NYC/Yonkers district at 1 unit = 1 m,
third person camera behind the shoulder, every building enterable, streamed and cached.

## Data (already proven working from this chat)
- NYC footprints: data.cityofnewyork.us/resource/5zhs-2jue (bbox queries, height_roof ft).
- NYC streets: data.cityofnewyork.us/resource/inkn-q76z (streetwidth ft, boroughcode).
- Yonkers / any city roads: tigerweb.geo.census.gov TIGERweb layer 8/6/2 (bbox, geojson).
- Yonkers / any city buildings: Overpass via https://ovp.dresel.systems/api-na/interpreter
  (North America; EU: /api/interpreter). Small tiles ~1.5 km gave 1,504 real buildings in ~5 s.
  Other mirrors (main overpass-api.de, private.coffee, kumi, vk) were unreliable.
  OSM tags: height, building:levels (mostly missing outside dense areas → estimate).
- Elevation: https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png
  (z11 fine), elevation m = R*256 + G + B/256 - 32768. opentopodata failed from phone.

## District layout (per area)
- One district = 380 m × 380 m (same size as the Stick Mayhem maps at 1 u = 1 m), or 1 km × 1 km.
- Fetch 100% of real footprints in the district (NYC OpenData bbox or OSM tile) once at load
  and cache in IndexedDB. 380 m district ≈ 150–400 buildings — tiny, fast, full fidelity.
- 3D terrain from Terrarium (hill + slope sampling for player ground height).
- Streets: ribbons with width from the data + sidewalks + lane markings; yards = grass quads
  (remember metres → divide by 1000 when the builder is in km; or build directly in metres).
- Facades: real storefront ground floors + window rows; pitched roofs on small houses; rooftop
  tanks on tall ones.

## Enterable buildings (majority)
- Door portal at the street side of every building.
- On approach (< 12 m): generate the interior for THAT building only — floor, walls, stairs,
  a few props — plus collision boxes; drop it when the player leaves (> 25 m) or enters another.
- 6–12 m player capsule, step up 0.35 m, no slide; roll later.
- Landmarks get hand-built interiors.

## Third-person camera (as requested)
- Camera behind the right shoulder: distance 3.4 m hip / 2.15 m aim, height 0.55 m above eyes
  hip / 0.42 m aim, side shift 0.40 m hip → 0.62 m aim, FOV 60 min, wall/floor clamp, body
  visible (hide close-up model), no slide animation; roll animation only if added later.
- Same keys as before: WASD/arrows, Space, Shift sprint, E interact/enter, Enter, R, P/Esc;
  touch joystick + buttons on coarse pointers.

## Performance (lowest-end phone)
- Stream districts in 250 m tiles around the player: far = roof silhouettes only, near = real
  footprints, nearest = interiors + street furniture. Frustum culling per tile.
- One clay material + one 128 px canvas texture, baked sun shading, 8-bit colours, 16-bit UVs,
  drop CPU copies after the GPU upload, render on demand, dynamic resolution while moving.
- 30 fps target on the lowest phone; adaptive distances if frame time slips.

## Build order
1. District loader in metres (300 m box around a target address) with real footprints, streets,
   terrain, yards, sidewalks.
2. Player capsule + third-person camera + collisions (walk through the district).
3. Door portals + on-demand interiors for every building.
4. Cars/traffic, street furniture, more cities (Nominatim → Overpass → Terrarium).
