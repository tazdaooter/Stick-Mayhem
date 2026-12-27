/* MIDTOWN HIGH SCHOOL — the walk-in interior behind the E 125 St avenue
   building's street door. A real two-storey school built in place with the same
   InteriorKit the other rooms use (painted plaster walls, tile floors, ceiling
   panels, wood trim, the same palette), and every room is entered on foot
   through its own doorway off the corridors:

     ground floor  entrance lobby (double height) · main office · grand
                   staircase · rooms 101, 102, 103 · cafeteria
     upper floor   landing · library · science lab · computer lab · art room

   The staircase is a ramp (kit.ramps) between two floor slabs (kit.flats), and
   every collider names the storey it stands on (y0..y1, which the interior
   collision check reads) so the furniture of one floor never blocks the floor
   above. Walkways, every doorway, the stair flight and the lobby stay clear:
   nothing stands in a path or in front of a window. */
window.RPSchool = (function () {
  'use strict';

  function makeKit(bld, ctx) {
    const fit = ctx.fit, PAL = ctx.PAL, rgb = ctx.rgb, G = ctx.geos();
    const kit = ctx.newKit(), b = kit.b;
    const W = fit.W, D = fit.D, T = 0.22, sh = fit.u || 0;
    kit.shift = sh;

    // ---- levels and wall lines ----------------------------------------------
    const H1 = 3.35;             // ground floor ceiling: the underside of the upper slab
    const F2 = 3.6;              // upper floor level
    const HR = 6.8;              // roof: the double-height lobby and the upper floor ceiling
    const HO = 3.05;             // main office ceiling
    const HW = W / 2 - T;        // inner face of the side walls
    const Z0 = T / 2, Z1 = D - T / 2;
    const LOBBY = 9.6;           // the entrance hall ends where the classroom wing begins
    const CT = 0.2;              // partition thickness
    const CXL = -2.0, CXR = 2.0; // corridor wall centre lines (free corridor 3.8 m wide)
    const SX0 = 9.7;             // staircase: from here to the right wall, rising +z
    const SZ0 = 4.4, SZ1 = LOBBY;
    const OFFX = -6.9, OFFZ = 6.7;   // main office wall lines
    const FWZ = 9.7;             // wing front wall line (rooms 101 / 103 front)
    const PTG = 18.7;            // ground floor partition between the ground rooms
    const F2W = 12.6;            // upper floor room front wall
    const PTU = 20.2;            // upper floor partition
    const WXL = CXL - CT / 2, WXR = CXR + CT / 2;   // corridor wall room-side faces

    // ---- colours: the map's own palette and tones ----------------------------
    const wallC = rgb(0xdcd4c2), trim = rgb(PAL.trim), wood = rgb(PAL.woodMid), woodDark = rgb(PAL.woodDark);
    const steel = rgb(PAL.steel), dark = rgb(PAL.dark), white = rgb(PAL.white);
    const floorC = rgb(PAL.floorTile), ceilC = rgb(PAL.ceil);
    const green = rgb(0x2f6b4b);              // school green (the station railings' green)
    const navy = rgb(0x24406b);
    const lockerC = rgb(0x3f6b7a), lockerD = rgb(0x33586a);
    const slateC = rgb(0x223a30);             // chalkboard slate
    const corkC = rgb(0xb08a5c);
    const glassC = rgb(0xc4d8e4);             // daylight glass
    const brass = rgb(0xb08a3a);
    const paperC = rgb(PAL.paper);

    // ---- helpers -------------------------------------------------------------
    function box(cx, yBase, cz, w, h, d, yaw, colr, geo) {
      b.box(geo || G.low, cx, yBase, cz, w, h, d, yaw || 0, colr);
    }
    // a wall piece: the kit's painted plaster on both faces, a collider that
    // names the heights it stands between (y0..y1, room metres)
    function wpiece(x0, z0, ux, uz, yaw, a, bnd, t, ya, yb, colr) {
      if (bnd - a < 0.02 || yb - ya < 0.02) return;
      const mid = (a + bnd) / 2, w = bnd - a;
      const cx = x0 + ux * mid, cz = z0 + uz * mid;
      box(cx, ya, cz, w, yb - ya, t, yaw, colr);
      const pnx = -uz, pnz = ux;
      const tw = [Math.min(1, colr[0] * 1.12), Math.min(1, colr[1] * 1.12), Math.min(1, colr[2] * 1.12)];
      const ax = x0 + ux * a, az = z0 + uz * a, bx = x0 + ux * bnd, bz = z0 + uz * bnd;
      const off = t / 2 + 0.006;
      kit.tex.wall.uvWall(ax + pnx * off, az + pnz * off, bx + pnx * off, bz + pnz * off, ya + 0.02, yb, 2.6, pnx, pnz, tw);
      kit.tex.wall.uvWall(ax - pnx * off, az - pnz * off, bx - pnx * off, bz - pnz * off, ya + 0.02, yb, 2.6, -pnx, -pnz, tw);
      kit.colliders.push({ x: cx, z: cz, hw: w / 2, hd: t / 2, yaw: yaw, y0: ya, y1: yb });
    }
    // a straight wall between two heights, with an optional opening:
    // gap = [g0, g1, gy0, gy1] measured along the wall / in absolute height
    function wall(x0, z0, x1, z1, t, ya, yb, colr, gap) {
      const dx = x1 - x0, dz = z1 - z0, len = Math.hypot(dx, dz);
      if (len < 1e-3) return;
      const ux = dx / len, uz = dz / len, yaw = Math.atan2(-uz, ux);
      if (!gap) { wpiece(x0, z0, ux, uz, yaw, 0, len, t, ya, yb, colr); return; }
      const g0 = gap[0], g1 = gap[1], gy0 = gap[2], gy1 = gap[3];
      if (g0 > 0.01) wpiece(x0, z0, ux, uz, yaw, 0, g0, t, ya, yb, colr);
      if (len - g1 > 0.01) wpiece(x0, z0, ux, uz, yaw, g1, len, t, ya, yb, colr);
      if (gy0 > ya + 0.02) wpiece(x0, z0, ux, uz, yaw, g0, g1, t, ya, gy0, colr);
      if (yb > gy1 + 0.02) wpiece(x0, z0, ux, uz, yaw, g0, g1, t, gy1, yb, colr);
    }
    // collider on one storey only
    function col(cx, cz, hw, hd, ya, yb, yaw) {
      kit.colliders.push({ x: cx, z: cz, hw: hw, hd: hd, yaw: yaw || 0, y0: ya, y1: yb });
    }
    // something flat on a wall facing (nx,nz): width w along the wall, th proud
    function onWall(cx, cz, nx, nz, w, yBase, h, th, colr, geo) {
      b.box(geo || G.low, cx + nx * th * 0.5, yBase, cz + nz * th * 0.5, w, h, th, Math.atan2(nx, nz), colr);
    }
    // a window: white frame, daylight pane, sash bars and a timber sill
    function windowAt(cx, cz, nx, nz, y, w, h, sill) {
      const yaw = Math.atan2(nx, nz);
      const fx = cx + nx * 0.045, fz = cz + nz * 0.045;
      box(fx, y + sill - 0.08, fz, w + 0.18, h + 0.2, 0.09, yaw, white);
      b.panel(cx + nx * 0.095, y + sill + 0.02, cz + nz * 0.095, w, h, nx, nz, glassC);
      box(cx + nx * 0.105, y + sill + h * 0.5, cz + nz * 0.105, w, 0.06, 0.04, yaw, white);
      box(cx + nx * 0.105, y + sill + 0.02, cz + nz * 0.105, 0.06, h, 0.04, yaw, white);
      box(fx, y + sill - 0.13, fz, w + 0.34, 0.06, 0.16, yaw, trim);
    }
    // a classroom doorway in a corridor wall (the wall runs along z at x = wx):
    // stained wood jambs and head, the leaf standing open flat against the room
    // wall (never across the opening), the transom light over it and the room's
    // plaque facing the corridor
    function roomDoor(wx, dz0, dz1, y, leafDir, plaque) {
      const side = wx < 0 ? -1 : 1;                 // the room is on the outer side
      const depth = CT + 0.08;
      for (const dz of [dz0, dz1]) box(wx, y, dz, depth, 2.28, 0.08, 0, trim);
      box(wx, y + 2.2, (dz0 + dz1) / 2, depth, 0.1, dz1 - dz0 + 0.08, 0, trim);
      // the open door leaf, flat on the room side of the wall
      const lz0 = leafDir > 0 ? dz1 + 0.02 : dz0 - 1.04;
      const leafX = wx + side * (CT / 2 + 0.035);
      box(leafX, y + 0.02, lz0 + 0.51, 0.05, 2.1, 0.98, 0, woodDark);
      box(leafX + side * 0.03, y + 0.22, lz0 + 0.51, 0.014, 1.66, 0.76, 0, wood);
      box(leafX + side * 0.055, y + 0.98, lz0 + (leafDir > 0 ? 0.14 : 0.88), 0.05, 0.05, 0.13, 0, brass);
      col(leafX, lz0 + 0.51, 0.04, 0.52, y, y + 2.12);
      // transom light over the head, both faces
      for (const sd of [-1, 1]) {
        const fx = wx + sd * (CT / 2 + 0.012);
        box(fx, y + 2.31, (dz0 + dz1) / 2, 0.03, 0.46, dz1 - dz0 + 0.1, 0, trim);
        b.panel(fx + sd * 0.018, y + 2.36, (dz0 + dz1) / 2, dz1 - dz0 - 0.1, 0.36, sd, 0, glassC);
      }
      if (plaque !== false) {
        const px = wx - side * (CT / 2 + 0.03);
        box(px, y + 2.82, (dz0 + dz1) / 2, 0.05, 0.22, 0.92, 0, navy);
        box(px - side * 0.026, y + 2.88, (dz0 + dz1) / 2, 0.02, 0.1, 0.74, 0, white);
      }
    }
    // bulletin board: cork in a wood frame with a few pinned notes
    function bulletin(cx, cz, nx, nz, y, w, h, notes) {
      onWall(cx, cz, nx, nz, w + 0.12, y - 0.06, h + 0.12, 0.05, wood);
      b.panel(cx + nx * 0.055, y + 0.02, cz + nz * 0.055, w, h, nx, nz, corkC);
      const cols = [rgb(0xe6e0cf), rgb(0xd9c27a), rgb(0x9fc0d6), rgb(0xd7a08e), rgb(0xb5cfae)];
      const tx = -nz, tz = nx;
      for (let i = 0; i < notes; i++) {
        const lx = (((i * 37) % 100) / 100 - 0.5) * (w - 0.5);
        const ly = (((i * 53) % 100) / 100 - 0.5) * (h - 0.42);
        b.panel(cx + nx * 0.065 + tx * lx, y + h / 2 + ly, cz + nz * 0.065 + tz * lx, 0.24, 0.3, nx, nz, cols[i % cols.length]);
      }
    }
    // one student desk with its chair behind it (the student faces (fx,fz))
    function studentDesk(x, z, fx, fz, y, storey) {
      const yaw = Math.atan2(fx, fz);
      box(x, y + 0.68, z, 0.64, 0.045, 0.46, yaw, wood);
      for (const sd of [-1, 1]) box(x + fz * sd * 0.27, y, z - fx * sd * 0.27, 0.04, 0.68, 0.4, yaw, steel);
      box(x - fx * 0.18, y + 0.46, z - fz * 0.18, 0.56, 0.14, 0.03, yaw, steel);
      const cx = x - fx * 0.54, cz = z - fz * 0.54;
      box(cx, y + 0.42, cz, 0.42, 0.045, 0.42, yaw, wood);
      box(cx - fx * 0.2, y + 0.46, cz - fz * 0.2, 0.42, 0.4, 0.04, yaw, wood);
      for (const sd of [-1, 1]) box(cx + fz * sd * 0.17, y, cz - fx * sd * 0.17, 0.04, 0.42, 0.38, yaw, steel);
      col(x - fx * 0.27, z - fz * 0.27, 0.34, 0.52, storey, storey + 1.0, yaw);
    }
    // a round stool on a pedestal
    function stool(x, z, y, storey, seatC) {
      box(x, y + 0.44, z, 0.4, 0.05, 0.4, 0, seatC || wood, G.disc);
      box(x, y + 0.04, z, 0.07, 0.42, 0.07, 0, steel);
      box(x, y, z, 0.34, 0.04, 0.34, 0, steel, G.disc);
      col(x, z, 0.2, 0.2, storey, storey + 0.9);
    }
    // a rectangular table on legs
    function table(x, z, w, d, y, storey, topC, legC) {
      box(x, y + 0.72, z, w, 0.06, d, 0, topC || wood);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        box(x + sx * (w / 2 - 0.12), y, z + sz * (d / 2 - 0.12), 0.07, 0.72, 0.07, 0, legC || steel);
      }
      box(x, y + 0.56, z, w - 0.3, 0.08, d - 0.3, 0, woodDark);
      col(x, z, w / 2 + 0.05, d / 2 + 0.05, storey, storey + 0.95);
    }
    // a steel locker: flat door, vent slots, a handle; (nx,nz) faces the corridor
    function locker(x, z, nx, nz, y, w) {
      const yaw = Math.atan2(nx, nz);
      const cx = x + nx * 0.18, cz = z + nz * 0.18;
      box(cx, y + 0.08, cz, w || 0.42, 1.8, 0.36, yaw, lockerC);
      box(x + nx * 0.37, y + 0.14, z + nz * 0.37, (w || 0.42) - 0.07, 1.68, 0.02, yaw, lockerD);
      for (let i = 0; i < 3; i++) box(x + nx * 0.385, y + 1.5 + i * 0.07, z + nz * 0.385, 0.2, 0.03, 0.015, yaw, dark);
      box(x + nx * 0.385, y + 0.95, z + nz * 0.385, 0.05, 0.12, 0.03, yaw, steel);
    }
    // a run of lockers from (ax,az) to (bx,bz), facing (nx,nz)
    function lockerRun(ax, az, bx, bz, nx, nz, y, count) {
      const ux = bx - ax, uz = bz - az;
      for (let i = 0; i < count; i++) {
        const t = (i + 0.5) / count;
        locker(ax + ux * t, az + uz * t, nx, nz, y, Math.min(0.42, Math.hypot(ux, uz) / count - 0.02));
      }
      const yaw = Math.atan2(-uz, ux);
      kit.colliders.push({
        x: (ax + bx) / 2 + nx * 0.2, z: (az + bz) / 2 + nz * 0.2,
        hw: Math.hypot(ux, uz) / 2, hd: 0.2, yaw: yaw, y0: y, y1: y + 1.9
      });
    }
    function lamp(x, z, y, r) { kit.light(x, y, z, r || 0.3); }
    function clock(x, z, nx, nz, y) {
      const yaw = Math.atan2(nx, nz);
      box(x + nx * 0.03, y, z + nz * 0.03, 0.34, 0.34, 0.05, yaw, dark);
      b.panel(x + nx * 0.06, y + 0.03, z + nz * 0.06, 0.26, 0.28, nx, nz, paperC);
      box(x + nx * 0.075, y + 0.15, z + nz * 0.075, 0.02, 0.12, 0.02, yaw, dark);
      box(x + nx * 0.075, y + 0.15, z + nz * 0.075, 0.1, 0.02, 0.02, yaw, dark);
    }
    function fountain(x, z, y) {
      box(x, y + 0.62, z, 0.34, 0.5, 0.4, 0, steel);
      box(x + 0.02, y + 1.12, z, 0.36, 0.06, 0.42, 0, white);
      box(x + 0.1, y + 1.18, z, 0.06, 0.14, 0.06, 0, steel);
      col(x, z, 0.22, 0.26, y, y + 1.2);
    }

    // =========================================================================
    //  SHELL: slabs, textured floors and ceilings, outer walls, street doorway
    // =========================================================================
    box(0, -0.12, D / 2, W + T * 2, 0.12, D + T * 2, 0, floorC);                   // ground slab
    box(0, H1, (LOBBY + D + T) / 2, W + T * 2, F2 - H1, D + T - LOBBY, 0, floorC); // upper floor slab
    box(0, HR, D / 2, W + T * 2, 0.16, D + T * 2, 0, ceilC);                       // roof
    box((OFFX - CT / 2 - HW) / 2, HO, (Z0 + OFFZ - CT / 2) / 2,
      (-OFFX + CT / 2) + HW, 0.12, OFFZ - CT / 2 - Z0 + 0.06, 0, ceilC);           // office drop ceiling

    kit.tex.floor.uvFloor(-HW, Z0, HW, LOBBY, 0.004, 1.5, [0.95, 0.93, 0.89]);
    kit.tex.floor.uvFloor(-HW, Z0, OFFX - CT / 2, OFFZ - CT / 2, 0.007, 1.2, [0.93, 0.92, 0.89]);
    kit.tex.floor.uvFloor(-HW, LOBBY, HW, Z1, 0.004, 1.6, [0.9, 0.89, 0.85]);
    kit.tex.floor.uvFloor(-HW, LOBBY, HW, Z1, F2 + 0.004, 1.6, [0.9, 0.89, 0.85]);
    kit.tex.ceil.uvFloor(-HW, Z0, HW, LOBBY, HR - 0.004, 2.0, [0.95, 0.95, 0.93], true);
    kit.tex.ceil.uvFloor(-HW, LOBBY, HW, Z1, H1 - 0.004, 2.0, [0.95, 0.95, 0.93], true);
    kit.tex.ceil.uvFloor(-HW, LOBBY, HW, Z1, HR - 0.004, 2.0, [0.95, 0.95, 0.93], true);
    kit.tex.ceil.uvFloor(-HW, Z0, OFFX - CT / 2, OFFZ - CT / 2, HO - 0.004, 2.0, [0.95, 0.95, 0.93], true);
    // the fascia of the slab edge where the upper floor meets the lobby
    box(0, H1, LOBBY, W - T * 2, F2 - H1, 0.06, 0, trim);

    // outer walls at full height; the street wall keeps the real 0.96 m doorway
    kit.wallSeg(-W / 2 + T / 2, 0, -W / 2 + T / 2, D, T, HR, wallC);
    kit.wallSeg(W / 2 - T / 2, 0, W / 2 - T / 2, D, T, HR, wallC);
    kit.wallSeg(-W / 2, D, W / 2, D, T, HR, wallC);
    kit.wallSeg(-W / 2, 0, W / 2, 0, T, HR, wallC, W / 2 + sh - 0.48, W / 2 + sh + 0.48, 2.2);
    for (const sd of [-1, 1]) box(sh + sd * 0.515, 0, 0, 0.07, 2.3, T + 0.06, 0, trim);
    box(sh, 2.2, 0, 1.16, 0.1, T + 0.06, 0, trim);

    // =========================================================================
    //  ENTRANCE LOBBY (double height)
    // =========================================================================
    {
      // the great window wall over the entrance doors, facing into the lobby
      const zf = Z0 + 0.02, yb = 2.78, cols = 5, rows = 2, pw = 1.2, ph = 1.26;
      const x0 = -(cols * (pw + 0.12) - 0.12) / 2 + pw / 2;
      for (let r2 = 0; r2 < rows; r2++) for (let c2 = 0; c2 < cols; c2++) {
        const cx = x0 + c2 * (pw + 0.12), cy = yb + r2 * (ph + 0.12);
        box(cx, cy - 0.06, zf + 0.05, pw + 0.12, ph + 0.12, 0.1, 0, white);
        b.panel(cx, cy + 0.02, zf + 0.11, pw, ph, 0, 1, glassC);
        box(cx, cy + ph * 0.5 + 0.02, zf + 0.12, pw, 0.06, 0.05, 0, white);
        box(cx, cy + 0.02, zf + 0.12, 0.06, ph, 0.05, 0, white);
      }
      box(0, yb - 0.2, zf + 0.06, cols * (pw + 0.12) + 0.2, 0.12, 0.2, 0, trim);
      // the school medallion set into the lobby floor
      box(0, 0.005, 5.1, 3.2, 0.012, 3.2, 0, green, G.disc);
      box(0, 0.011, 5.1, 2.5, 0.012, 2.5, 0, rgb(0xd8cdb2), G.disc);
      box(0, 0.017, 5.1, 1.5, 0.012, 1.5, 0, navy, G.disc);
      // planters either side of the doorway
      for (const sd of [-1, 1]) {
        const px = sd * 1.85, pz = 0.85;
        box(px, 0, pz, 0.62, 0.62, 0.62, 0, rgb(PAL.pot));
        box(px, 0.62, pz, 0.5, 0.14, 0.5, 0, rgb(0x4d4032));
        b.add(G.ball, px, 1.28, pz, 0.95, 1.15, 0.95, 0, rgb(PAL.plant));
        b.add(G.ball, px + 0.2, 1.06, pz - 0.16, 0.6, 0.7, 0.6, 0, rgb(0x648457));
        col(px, pz, 0.34, 0.34, 0, 1.6);
      }
      // benches along the front wall either side of the doors
      for (const sd of [-1, 1]) {
        const bx = sd * 4.7, bz = Z0 + 0.38;
        box(bx, 0.38, bz, 1.9, 0.08, 0.5, 0, wood);
        box(bx, 0.46, bz - 0.22, 1.9, 0.46, 0.07, 0, wood);
        for (const e of [-1, 1]) box(bx + e * 0.8, 0, bz, 0.08, 0.38, 0.46, 0, steel);
        col(bx, bz, 0.98, 0.3, 0, 0.9);
      }
      // trophy case and service counter on the office's lobby wall
      {
        const wx = OFFX + CT / 2;
        const zc = 1.8;
        box(wx + 0.24, 0, zc, 0.48, 0.86, 2.2, 0, woodDark);
        box(wx + 0.24, 0.86, zc, 0.5, 0.06, 2.24, 0, trim);
        box(wx + 0.24, 0.92, zc, 0.44, 1.28, 2.16, 0, glassC);
        for (let i = 0; i < 5; i++) {
          const tz = zc - 0.84 + i * 0.42;
          box(wx + 0.24, 0.96, tz, 0.22, 0.04, 0.22, 0, dark);
          box(wx + 0.24, 1.0, tz, 0.16, 0.2, 0.16, 0, brass);
          box(wx + 0.24, 1.2, tz, 0.3, 0.14, 0.3, 0, brass, G.cup);
        }
        col(wx + 0.24, zc, 0.26, 1.14, 0, 2.3);
        const sc = 3.7;
        box(wx + 0.3, 0.9, sc, 0.6, 0.08, 1.5, 0, woodDark);
        box(wx + 0.06, 1.12, sc, 0.06, 0.9, 1.5, 0, glassC);
        col(wx + 0.3, sc, 0.32, 0.78, 0, 1.1);
        onWall(wx, 2.75, 1, 0, 2.7, 3.78, 0.66, 0.08, navy);
        onWall(wx, 2.75, 1, 0, 2.2, 3.98, 0.14, 0.16, rgb(0xe4dccb));
        onWall(wx, 2.75, 1, 0, 2.2, 3.86, 0.06, 0.16, brass);
      }
      // the header sign over the way into the wing
      box(0, 2.98, LOBBY + 0.05, 3.8, 0.37, 0.22, 0, wallC);
      onWall(0, LOBBY - 0.06, 0, -1, 3.2, 3.02, 0.28, 0.06, navy);
      onWall(0, LOBBY - 0.12, 0, -1, 2.5, 3.11, 0.1, 0.04, rgb(0xe4dccb));
      clock(3.1, LOBBY - 0.02, 0, -1, 2.4);
      for (const lz of [2.6, 5.2, 7.8]) {
        lamp(0, lz, HR - 0.12, 0.5);
        lamp(-4.2, lz, HR - 0.12, 0.42);
        lamp(4.2, lz, HR - 0.12, 0.42);
      }
    }

    // =========================================================================
    //  MAIN OFFICE (left of the lobby, its own drop ceiling)
    // =========================================================================
    wall(OFFX, Z0, OFFX, OFFZ - CT / 2, CT, 0, HR, wallC, [4.69, 5.69, 0, 2.2]);
    wall(-HW, OFFZ, OFFX + CT / 2, OFFZ, CT, 0, HR, wallC);
    roomDoor(OFFX, 4.8, 5.8, 0, -1, false);
    {
      const ox0 = -HW, ox1 = OFFX - CT / 2, oz1 = OFFZ - CT / 2;
      box((ox0 + ox1) / 2 + 0.5, 0, oz1 - 0.45, 2.6, 0.98, 0.6, 0, woodDark);
      box((ox0 + ox1) / 2 + 0.5, 0.98, oz1 - 0.45, 2.7, 0.06, 0.68, 0, white);
      col((ox0 + ox1) / 2 + 0.5, oz1 - 0.45, 1.38, 0.36, 0, 1.05);
      for (let i = 0; i < 3; i++) {
        const cabx = ox0 + 0.35 + i * 0.56;
        box(cabx, 0, 1.52, 1.3, 0.58, 0.58, 0, steel);
        for (let d = 0; d < 4; d++) box(cabx + 0.26, 0.12 + d * 0.31, 1.52, 0.02, 0.24, 0.46, 0, rgb(0x9fa2a0));
        col(cabx, 1.52, 0.28, 0.32, 0, 1.35);
      }
      table(ox0 + 2.1, oz1 - 2.5, 1.5, 0.8, 0, 0, wood);
      onWall(ox1 - 0.02, oz1 - 1.2, -1, 0, 1.2, 1.5, 0.5, 0.05, navy);
      lamp((ox0 + ox1) / 2, 3.4, HO - 0.08, 0.34);
      lamp(ox1 - 0.9, 3.4, HO - 0.08, 0.3);
      bulletin(ox0 + 0.02, 3.2, 1, 0, 1.3, 1.5, 0.95, 3);
    }

    // =========================================================================
    //  GRAND STAIRCASE (right side of the lobby) up to the upper floor
    // =========================================================================
    wall(9.6, SZ0 - 0.2, 9.6, SZ1, 0.2, 0, HR, wallC);
    {
      const sw = HW - SX0, run = SZ1 - SZ0, steps = 18, rise = F2 / steps, tread = run / steps;
      for (let i = 0; i < steps; i++) {
        const zc = SZ0 + (i + 0.5) * tread;
        const yTop = (i + 1) * rise;
        box((SX0 + HW) / 2, 0, zc, sw, yTop, tread + 0.02, 0, i % 2 ? rgb(0xb9b3a4) : rgb(0xb2ac9d));
        box((SX0 + HW) / 2, yTop - 0.03, zc - tread / 2 + 0.02, sw, 0.03, 0.05, 0, brass);
        box(SX0 + 0.12, yTop + 0.84, zc, 0.05, 0.05, tread * 0.96, 0, steel);
        if (i % 4 === 0) box(SX0 + 0.07, yTop - 0.3, zc, 0.05, 1.14, 0.05, 0, steel);
      }
      box(SX0 + 0.1, 0, SZ0 - 0.12, 0.12, 1.02, 0.12, 0, trim);
      // balustrade along the mezzanine edge over the lobby (the stair head stays open)
      const rx0 = -HW + 0.1, rx1 = 9.5, rz = LOBBY + 0.06;
      box((rx0 + rx1) / 2, F2 + 0.98, rz, rx1 - rx0, 0.07, 0.07, 0, woodDark);
      for (let px = rx0; px <= rx1; px += 0.62) box(px, F2, rz, 0.05, 0.98, 0.05, 0, steel);
      col((rx0 + rx1) / 2, rz, (rx1 - rx0) / 2, 0.05, F2, F2 + 1.15);
      onWall(9.72, 6.9, 1, 0, 0.9, 2.15, 0.42, 0.05, navy);
      onWall(9.72, 6.9, 1, 0, 0.66, 2.27, 0.14, 0.1, rgb(0xe4dccb));
    }

    // =========================================================================
    //  WING WALLS: ground floor rooms, upper floor rooms, corridors
    // =========================================================================
    wall(-HW, FWZ, -1.9, FWZ, CT, 0, H1, wallC);
    wall(1.9, FWZ, HW, FWZ, CT, 0, H1, wallC);
    wall(-HW, PTG, CXL, PTG, CT, 0, H1, wallC);
    wall(CXR, PTG, HW, PTG, CT, 0, H1, wallC);
    wall(CXL, FWZ, CXL, 19.6, CT, 0, H1, wallC, [0.9, 2.0, 0, 2.2]);
    wall(CXL, 19.6, CXL, Z1, CT, 0, H1, wallC, [0, 1.1, 0, 2.2]);
    wall(CXR, FWZ, CXR, 19.6, CT, 0, H1, wallC, [0.9, 2.0, 0, 2.2]);
    wall(CXR, 19.6, CXR, Z1, CT, 0, H1, wallC, [0, 1.1, 0, 2.2]);
    wall(-HW, F2W, -1.9, F2W, CT, F2, HR, wallC);
    wall(1.9, F2W, HW, F2W, CT, F2, HR, wallC);
    wall(-HW, PTU, CXL, PTU, CT, F2, HR, wallC);
    wall(CXR, PTU, HW, PTU, CT, F2, HR, wallC);
    wall(CXL, F2W + 0.1, CXL, PTU, CT, F2, HR, wallC, [0.7, 1.8, F2, F2 + 2.2]);
    wall(CXL, PTU, CXL, Z1, CT, F2, HR, wallC, [1.0, 2.1, F2, F2 + 2.2]);
    wall(CXR, F2W + 0.1, CXR, PTU, CT, F2, HR, wallC, [0.7, 1.8, F2, F2 + 2.2]);
    wall(CXR, PTU, CXR, Z1, CT, F2, HR, wallC, [1.0, 2.1, F2, F2 + 2.2]);
    // the eight room doorways
    roomDoor(CXL, 10.6, 11.7, 0, 1);
    roomDoor(CXL, 19.6, 20.7, 0, 1);
    roomDoor(CXR, 10.6, 11.7, 0, 1);
    roomDoor(CXR, 19.6, 20.7, 0, 1);
    roomDoor(CXL, 13.4, 14.5, F2, 1);
    roomDoor(CXL, 21.2, 22.3, F2, 1);
    roomDoor(CXR, 13.4, 14.5, F2, 1);
    roomDoor(CXR, 21.2, 22.3, F2, 1);

    // corridors: lockers between the doorways, lights, clocks, fountains, ends
    {
      const gy = 0, uy = F2;
      lockerRun(-1.9, 12.45, -1.9, 19.3, 1, 0, gy, 15);
      lockerRun(-1.9, 20.9, -1.9, 27.4, 1, 0, gy, 15);
      lockerRun(1.9, 12.45, 1.9, 19.3, -1, 0, gy, 15);
      lockerRun(1.9, 20.9, 1.9, 27.4, -1, 0, gy, 15);
      lockerRun(-1.9, 14.8, -1.9, 20.0, 1, 0, uy, 12);
      lockerRun(-1.9, 22.6, -1.9, 27.4, 1, 0, uy, 11);
      lockerRun(1.9, 14.8, 1.9, 20.0, -1, 0, uy, 12);
      lockerRun(1.9, 22.6, 1.9, 27.4, -1, 0, uy, 11);
      for (let z = 11.2; z < 27.6; z += 3.4) {
        lamp(0, z, H1 - 0.07, 0.3);
        lamp(0, z, HR - 0.07, 0.3);
      }
      clock(1.9, 10.2, -1, 0, 2.5);
      clock(-1.9, 13.0, 1, 0, F2 + 2.5);
      fountain(-1.74, 12.0, gy);
      fountain(-1.74, 20.6, uy);
      for (const fy of [gy, uy]) {
        box(0, fy + 0.02, Z1 - 0.09, 1.9, 2.2, 0.12, 0, woodDark);
        box(0, fy + 2.24, Z1 - 0.11, 2.1, 0.12, 0.16, 0, trim);
        for (const sd of [-1, 1]) box(sd * 1.0, fy, Z1 - 0.09, 0.1, 2.3, 0.16, 0, trim);
        onWall(0, Z1 - 0.16, 0, -1, 1.1, fy + 2.44, 0.3, 0.06, rgb(0x1f5a3a));
        onWall(0, Z1 - 0.22, 0, -1, 0.8, fy + 2.52, 0.12, 0.03, rgb(0xd8e6d4));
        col(0, Z1 - 0.09, 1.05, 0.1, fy, fy + 2.3);
      }
    }

    // =========================================================================
    //  CLASSROOMS 101, 102, 103
    // =========================================================================
    function classroom(x0, x1, z0, z1, y, boardZ, teach, opts) {
      const cx = (x0 + x1) / 2;
      const bnz = -teach;                     // the board faces into the room
      onWall(cx, boardZ, 0, bnz, 3.5, y + 1.02, 1.24, 0.06, wood);
      b.panel(cx, y + 1.11, boardZ + bnz * 0.085, 3.24, 1.12, 0, bnz, slateC);
      box(cx, y + 0.94, boardZ + bnz * 0.14, 3.4, 0.06, 0.13, 0, trim);
      box(cx + 0.6, y + 0.99, boardZ + bnz * 0.17, 0.1, 0.04, 0.05, 0, white);
      const tdZ = boardZ - teach * 0.95;
      box(cx - 0.2, y, tdZ, 1.6, 0.76, 0.7, 0, wood);
      box(cx - 0.2, y + 0.76, tdZ, 1.66, 0.05, 0.76, 0, woodDark);
      box(cx - 0.2, y + 0.3, tdZ + teach * 0.3, 1.4, 0.4, 0.03, 0, woodDark);
      box(cx + 0.42, y + 0.81, tdZ, 0.34, 0.2, 0.3, 0, dark);
      col(cx - 0.2, tdZ, 0.84, 0.42, y, y + 0.95);
      const cols = 5, rows = 4;
      for (let r2 = 0; r2 < rows; r2++) {
        const zz = boardZ - teach * (2.1 + r2 * 1.62);
        for (let c2 = 0; c2 < cols; c2++) {
          const xx = cx + (c2 - (cols - 1) / 2) * 1.72;
          if (xx < x0 + 0.75 || xx > x1 - 0.75) continue;
          studentDesk(xx, zz, 0, teach, y, y);
        }
      }
      bulletin(opts.bulX, opts.bulZ, opts.bulNx, 0, y + 1.32, 2.0, 1.0, 4);
      clock(cx, boardZ, 0, bnz, y + 2.42);
      for (const wz of opts.winZ || []) windowAt(opts.winX, wz, opts.winNx, 0, y, 1.6, 1.45, 1.55);
      for (const wx2 of opts.winBackX || []) windowAt(wx2, opts.winBackZ, 0, opts.winBackNz, y, 1.6, 1.45, 1.55);
      for (const lz of [z0 + (z1 - z0) * 0.28, z0 + (z1 - z0) * 0.72]) {
        for (const lx of [cx - 2.6, cx + 2.6]) lamp(lx, lz, H1 - 0.09, 0.32);
      }
    }
    classroom(-HW, WXL, 9.8, 18.6, 0, 18.6, 1, {
      bulX: WXL, bulZ: 15.6, bulNx: -1,
      winX: -HW + 0.02, winNx: 1, winZ: [11.6, 14.2, 16.8]
    });
    classroom(-HW, WXL, 18.8, Z1, 0, 18.8, -1, {
      bulX: WXL, bulZ: 24.6, bulNx: -1,
      winX: -HW + 0.02, winNx: 1, winZ: [22.4, 25.2],
      winBackX: [-9.6, -6.2], winBackZ: Z1 - 0.02, winBackNz: -1
    });
    classroom(WXR, HW, 9.8, 18.6, 0, 18.6, 1, {
      bulX: WXR, bulZ: 15.6, bulNx: 1,
      winX: HW - 0.02, winNx: -1, winZ: [11.6, 14.2, 16.8]
    });

    // =========================================================================
    //  CAFETERIA (right wing, ground floor back)
    // =========================================================================
    {
      const x0 = WXR, x1 = HW, z0 = 18.8, z1 = Z1, y = 0;
      const cz0 = 21.6, cz1 = 26.9, cm = (cz0 + cz1) / 2, cl = cz1 - cz0;
      box(x1 - 0.35, 0, cm, 0.7, 0.92, cl, 0, rgb(0xd9d3c4));
      box(x1 - 0.35, 0.92, cm, 0.74, 0.06, cl + 0.06, 0, steel);
      box(x1 - 0.3, 0.98, cm, 0.5, 0.05, cl - 0.3, 0, rgb(0xc6ccd0));
      for (let i = 0; i < 4; i++) box(x1 - 0.32, 1.02, cz0 + 0.6 + i * 1.25, 0.42, 0.12, 0.7, 0, i % 2 ? rgb(0x9aa4a8) : rgb(0xc3b58f));
      box(x1 - 0.62, 1.28, cm, 0.05, 0.42, cl - 0.4, 0, glassC);
      for (let i = 0; i < 5; i++) box(x1 - 0.62, 0.98, cz0 + 0.4 + i * 1.2, 0.05, 0.3, 0.05, 0, steel);
      col(x1 - 0.37, cm, 0.4, cl / 2, y, y + 1.0);
      for (let i = 0; i < 3; i++) {
        const mz = cz0 + 1.0 + i * 1.8;
        onWall(x1 - 0.02, mz, -1, 0, 1.5, y + 2.1, 0.6, 0.05, dark);
        onWall(x1 - 0.02, mz, -1, 0, 1.2, y + 2.2, 0.16, 0.08, rgb(0xe0c46a));
        onWall(x1 - 0.02, mz, -1, 0, 1.2, y + 2.42, 0.06, 0.08, rgb(0xd8d2c0));
      }
      for (const tx of [5.4, 8.8]) for (const tz of [22.0, 25.2]) {
        box(tx, y + 0.72, tz, 1.42, 0.06, 1.42, 0, rgb(0xd8cdb6), G.disc);
        box(tx, y + 0.04, tz, 0.12, 0.68, 0.12, 0, steel);
        box(tx, y, tz, 0.7, 0.05, 0.7, 0, steel, G.disc);
        for (const sd of [-1, 1]) {
          stool(tx + sd * 0.92, tz, y, y, rgb(0xc0a06a));
          stool(tx, tz + sd * 0.92, y, y, rgb(0xc0a06a));
        }
        col(tx, tz, 0.74, 0.74, y, y + 0.95);
      }
      box(7.6, y, z0 + 0.32, 2.4, 0.9, 0.56, 0, steel);
      box(7.6, y + 0.9, z0 + 0.32, 2.46, 0.06, 0.62, 0, white);
      onWall(7.6, z0 + 0.02, 0, 1, 1.8, y + 1.5, 0.62, 0.05, dark);
      col(7.6, z0 + 0.32, 1.24, 0.32, y, y + 1.0);
      box(11.7, y, z0 + 0.6, 0.56, 0.86, 0.56, 0, rgb(0x4a5560), G.cup);
      box(4.0, y, z0 + 0.55, 0.56, 0.86, 0.56, 0, rgb(0x4a5560), G.cup);
      col(11.7, z0 + 0.6, 0.32, 0.32, y, y + 0.9);
      col(4.0, z0 + 0.55, 0.32, 0.32, y, y + 0.9);
      for (const wx2 of [4.6, 7.8, 11.0]) windowAt(wx2, Z1 - 0.02, 0, -1, y, 1.7, 1.5, 1.55);
      for (const lz of [20.6, 23.6, 26.4]) { lamp(4.6, lz, H1 - 0.09, 0.34); lamp(8.6, lz, H1 - 0.09, 0.34); }
      clock(x1 - 0.02, 20.4, -1, 0, y + 2.5);
      bulletin(x0 + 0.02, 22.4, 1, 0, y + 1.35, 2.2, 1.0, 5);
    }

    // =========================================================================
    //  UPPER FLOOR ROOMS: library, science lab, computer lab, art room
    // =========================================================================
    function bookcase(cx, cz, nx, nz, y, w) {
      const yaw = Math.atan2(nx, nz);
      const bx = cx + nx * 0.17, bz = cz + nz * 0.17;
      box(bx, y, bz, w, 2.08, 0.34, yaw, woodDark);
      box(bx + nx * 0.19, y + 0.06, bz + nz * 0.19, w - 0.08, 1.96, 0.04, yaw, dark);
      const bookCols = [rgb(0x9c4b3a), rgb(0x3f6a7a), rgb(0x7a5c34), rgb(0x4f6f50), rgb(0xb08a4a), rgb(0x6a4a6a)];
      const tx = -nz, tz = nx;
      for (let s = 0; s < 4; s++) {
        const sy = y + 0.16 + s * 0.48;
        box(bx + nx * 0.2, sy, bz + nz * 0.2, w - 0.12, 0.05, 0.3, yaw, wood);
        let px = -w / 2 + 0.14, k = s * 3;
        while (px < w / 2 - 0.24) {
          const bw = 0.16 + ((k * 7) % 5) * 0.02;
          box(bx + nx * 0.2 + tx * (px + bw / 2), sy + 0.05, bz + nz * 0.2 + tz * (px + bw / 2),
            bw, 0.3 + ((k * 11) % 4) * 0.02, 0.22, yaw, bookCols[k % bookCols.length]);
          px += bw + 0.03;
          k++;
        }
      }
    }
    {
      // ---- LIBRARY (left wing, upper floor front) ---------------------------
      const x0 = -HW, x1 = WXL, z0 = F2W + 0.1, z1 = PTU - 0.1, y = F2;
      kit.tex.wood.uvFloor(x0, z0, x1, z1, y + 0.008, 2.4, [0.9, 0.8, 0.66]);
      for (let i = 0; i < 7; i++) bookcase(x0 + 1.02 + i * 1.1, z1 - 0.02, 0, -1, y, 1.02);
      col(x0 + 1.02 + 3 * 1.1, z1 - 0.2, 3.92, 0.22, y, y + 2.1);
      for (let i = 0; i < 5; i++) bookcase(x0 + 1.02 + i * 1.1, z0 + 0.02, 0, 1, y, 1.02);
      col(x0 + 1.02 + 2 * 1.1, z0 + 0.2, 2.82, 0.22, y, y + 2.1);
      for (let i = 0; i < 3; i++) bookcase(x1 - 0.02, 15.9 + i * 1.1, -1, 0, y, 1.02);
      col(x1 - 0.2, 15.9 + 1.1, 0.22, 1.72, y, y + 2.1);
      for (const tx of [-8.9, -5.9]) {
        table(tx, 17.3, 1.9, 0.85, y, y, wood);
        for (const sd of [-1, 1]) {
          stool(tx - 0.45, 17.3 + sd * 0.78, y, y, rgb(0x5d6f57));
          stool(tx + 0.45, 17.3 + sd * 0.78, y, y, rgb(0x5d6f57));
        }
      }
      table(-4.4, 19.0, 1.5, 0.7, y, y, woodDark);
      box(-4.7, y + 0.78, 19.0, 0.4, 0.26, 0.3, 0, dark);
      for (const wz of [13.9, 19.2]) windowAt(x0 + 0.02, wz, 1, 0, y, 1.6, 1.45, 1.55);
      for (const lz of [z0 + 2.4, z0 + 5.6]) for (const lx of [-9.0, -5.2]) lamp(lx, lz, HR - 0.09, 0.34);
      clock(WXL, 16.6, -1, 0, y + 2.62);
    }
    {
      // ---- SCIENCE LAB (left wing, upper floor back) ------------------------
      const x0 = -HW, x1 = WXL, z0 = PTU + 0.1, z1 = Z1, y = F2;
      const epTop = rgb(0x2e3238), cabC = rgb(0xcfc7b4);
      onWall(-8.2, z1 - 0.02, 0, -1, 3.3, y + 1.05, 1.2, 0.06, wood);
      b.panel(-8.2, y + 1.11, z1 - 0.09, 3.04, 1.08, 0, -1, slateC);
      box(-8.2, y + 0.97, z1 - 0.14, 3.2, 0.06, 0.13, 0, trim);
      for (const bz of [22.4, 24.5, 26.6]) {
        box(-8.4, y, bz, 2.9, 0.82, 0.95, 0, cabC);
        box(-8.4, y + 0.82, bz, 3.0, 0.07, 1.02, 0, epTop);
        box(-7.4, y + 0.86, bz, 0.44, 0.05, 0.52, 0, rgb(0x8e9aa2));
        box(-7.4, y + 0.9, bz + 0.2, 0.04, 0.32, 0.04, 0, steel);
        box(-7.4, y + 1.22, bz + 0.12, 0.04, 0.04, 0.2, 0, steel);
        col(-8.4, bz, 1.52, 0.53, y, y + 0.95);
        for (const sd of [-1, 1]) {
          stool(-9.2, bz + sd * 0.78, y, y, rgb(0x39434f));
          stool(-7.6, bz + sd * 0.78, y, y, rgb(0x39434f));
        }
      }
      box(-8.8, y, z0 + 0.36, 3.0, 0.9, 0.62, 0, cabC);
      box(-8.8, y + 0.9, z0 + 0.36, 3.06, 0.06, 0.68, 0, steel);
      box(-8.2, y + 0.96, z0 + 0.36, 0.4, 0.05, 0.46, 0, rgb(0x8e9aa2));
      box(-8.2, y + 0.96, z0 + 0.52, 0.04, 0.3, 0.04, 0, steel);
      col(-8.8, z0 + 0.36, 1.56, 0.36, y, y + 1.0);
      for (let i = 0; i < 2; i++) {
        const cx2 = x0 + 0.45 + i * 0.8;
        box(cx2, y, z0 + 0.34, 0.74, 2.0, 0.54, 0, woodDark);
        box(cx2, y + 1.0, z0 + 0.62, 0.62, 0.03, 0.02, 0, steel);
        col(cx2, z0 + 0.34, 0.38, 0.3, y, y + 2.05);
      }
      box(-11.9, y, 25.6, 0.34, 0.9, 0.34, 0, steel);
      box(-11.9, y + 0.9, 25.6, 0.44, 0.1, 0.44, 0, white, G.cup);
      col(-11.9, 25.6, 0.24, 0.24, y, y + 1.0);
      box(-12.4, y + 2.3, 25.6, 0.24, 0.08, 0.24, 0, steel, G.disc);
      onWall(-4.4, z0 + 0.02, 0, 1, 1.5, y + 1.3, 1.0, 0.05, paperC);
      for (let r2 = 0; r2 < 4; r2++) for (let c2 = 0; c2 < 6; c2++) {
        const cc = [rgb(0xb7d0e0), rgb(0xdfc79a), rgb(0xc9b7d8), rgb(0xb7d8bd), rgb(0xe6b7b2)][(r2 + c2) % 5];
        b.panel(-4.4 - 0.6 + c2 * 0.24, y + 1.44 + r2 * 0.21, z0 + 0.085, 0.2, 0.18, 0, 1, cc);
      }
      for (const wz of [22.6, 24.6, 26.8]) windowAt(x0 + 0.02, wz, 1, 0, y, 1.5, 1.45, 1.55);
      for (const lz of [22.4, 24.6, 26.8]) for (const lx of [-9.4, -5.6]) lamp(lx, lz, HR - 0.09, 0.34);
      clock(WXL, 23.9, -1, 0, y + 2.62);
    }
    {
      // ---- COMPUTER LAB (right wing, upper floor front) ---------------------
      const x0 = WXR, x1 = HW, z0 = F2W + 0.1, z1 = PTU - 0.1, y = F2;
      onWall(7.8, z0 + 0.02, 0, 1, 3.2, y + 1.1, 1.15, 0.05, white);
      onWall(7.8, z0 + 0.02, 0, 1, 3.06, y + 1.16, 1.03, 0.1, rgb(0xdfe9ee));
      box(7.8, y + 1.02, z0 + 0.16, 3.2, 0.05, 0.1, 0, steel);
      box(8.2, y, 13.75, 1.9, 0.74, 0.7, 0, woodDark);
      box(8.2, y + 0.74, 13.75, 1.96, 0.05, 0.76, 0, wood);
      col(8.2, 13.75, 0.98, 0.4, y, y + 0.9);
      for (const rz of [15.6, 17.8]) {
        for (const tx of [6.0, 9.4]) {
          box(tx, y + 0.7, rz, 2.6, 0.06, 0.72, 0, rgb(0xcfc8b6));
          for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(tx + sx * 1.18, y, rz + sz * 0.28, 0.07, 0.7, 0.07, 0, steel);
          col(tx, rz, 1.34, 0.4, y, y + 0.9);
          for (let s = 0; s < 3; s++) {
            const sx2 = tx - 0.86 + s * 0.86;
            box(sx2, y + 0.96, rz - 0.16, 0.5, 0.36, 0.05, 0, dark);
            b.panel(sx2, y + 0.99, rz - 0.125, 0.44, 0.3, 0, 1, rgb(0x9fb6c8));
            box(sx2, y + 0.76, rz - 0.16, 0.1, 0.2, 0.08, 0, dark);
            box(sx2, y + 0.71, rz + 0.14, 0.42, 0.03, 0.16, 0, rgb(0xd8d4c8));
            box(sx2 + 0.32, y + 0.1, rz - 0.12, 0.18, 0.42, 0.44, 0, dark);
            stool(sx2, rz + 0.78, y, y, rgb(0x3b4048));
          }
        }
      }
      box(x1 - 0.45, y, z1 - 0.5, 0.7, 1.9, 0.9, 0, rgb(0x2b3038));
      for (let i = 0; i < 7; i++) {
        box(x1 - 0.86, y + 0.2 + i * 0.22, z1 - 0.8, 0.02, 0.05, 0.08, 0, i % 2 ? rgb(0x6ec07a) : rgb(0xd2b24a));
        box(x1 - 0.86, y + 0.2 + i * 0.22, z1 - 0.62, 0.02, 0.05, 0.08, 0, rgb(0x4f8fc0));
      }
      col(x1 - 0.45, z1 - 0.5, 0.4, 0.5, y, y + 1.95);
      for (const wz of [14.3, 16.5]) windowAt(x1 - 0.02, wz, -1, 0, y, 1.6, 1.45, 1.55);
      for (const lz of [z0 + 1.8, z0 + 4.4, z0 + 6.8]) for (const lx of [5.4, 10.2]) lamp(lx, lz, HR - 0.09, 0.34);
      clock(x0 + 0.02, 14.1, 1, 0, y + 2.62);
    }
    {
      // ---- ART ROOM (right wing, upper floor back) --------------------------
      const x0 = WXR, x1 = HW, z0 = PTU + 0.1, z1 = Z1, y = F2;
      for (const tz of [23.2, 26.4]) {
        for (const tx of [6.0, 9.8]) {
          table(tx, tz, 2.5, 1.0, y, y, rgb(0xd6cdb8), woodDark);
          for (const sd of [-1, 1]) {
            stool(tx - 0.7, tz + sd * 0.85, y, y, rgb(0x4a4a52));
            stool(tx + 0.7, tz + sd * 0.85, y, y, rgb(0x4a4a52));
          }
          box(tx - 0.5, y + 0.78, tz, 0.4, 0.02, 0.34, 0, paperC);
          box(tx + 0.3, y + 0.78, tz - 0.12, 0.18, 0.1, 0.18, 0, rgb(0xb5503f));
          box(tx + 0.3, y + 0.78, tz + 0.14, 0.18, 0.1, 0.18, 0, rgb(0x3f6aa0));
          box(tx + 0.62, y + 0.78, tz, 0.18, 0.1, 0.18, 0, rgb(0xd2b24a));
        }
      }
      box(x1 - 0.32, y, 21.5, 0.62, 0.88, 2.4, 0, rgb(0xcfc8b4));
      box(x1 - 0.32, y + 0.88, 21.5, 0.68, 0.06, 2.46, 0, steel);
      box(x1 - 0.3, y + 0.92, 21.4, 0.46, 0.06, 0.8, 0, rgb(0x8e9aa2));
      box(x1 - 0.3, y + 0.94, 22.0, 0.04, 0.3, 0.04, 0, steel);
      box(x1 - 0.3, y + 0.94, 22.0, 0.04, 0.04, 0.2, 0, steel);
      col(x1 - 0.32, 21.5, 0.36, 1.24, y, y + 1.0);
      for (let i = 0; i < 3; i++) {
        const ez = 23.4 + i * 1.5;
        box(x1 - 0.35, y, ez, 0.07, 1.7, 0.07, 0, wood);
        box(x1 - 0.75, y, ez, 0.07, 1.7, 0.07, 0, wood);
        box(x1 - 0.55, y + 1.28, ez, 0.5, 0.05, 0.6, 0, wood);
        box(x1 - 0.56, y + 1.34, ez, 0.04, 0.62, 0.52, 0, [rgb(0xc9c2b2), rgb(0xb8a98e), rgb(0xc7b7a8)][i]);
        b.panel(x1 - 0.6, y + 1.4, ez, 0.42, 0.46, -1, 0, [rgb(0xb55a44), rgb(0x4f7fa8), rgb(0x6f9a62)][i]);
        col(x1 - 0.55, ez, 0.26, 0.32, y, y + 1.7);
      }
      for (let i = 0; i < 3; i++) box(10.6, y + 0.5 + i * 0.5, z1 - 0.35, 2.0, 0.05, 0.6, 0, woodDark);
      for (const sx of [-1, 1]) box(10.6 + sx * 0.98, y, z1 - 0.35, 0.07, 1.7, 0.07, 0, woodDark);
      col(10.6, z1 - 0.35, 1.05, 0.34, y, y + 1.75);
      const artC = [rgb(0xb5573f), rgb(0x3f6f96), rgb(0xc9a63c), rgb(0x5f8a5a)];
      for (let i = 0; i < 4; i++) {
        const ax = x0 + 3.2 + i * 1.7;
        b.panel(ax, y + 1.48, z0 + 0.06, 1.1, 0.8, 0, 1, paperC);
        b.panel(ax, y + 1.54, z0 + 0.075, 0.92, 0.66, 0, 1, artC[i]);
      }
      for (const wx2 of [4.2, 6.4, 8.4]) windowAt(wx2, z1 - 0.02, 0, -1, y, 1.5, 1.3, 1.6);
      for (const lz of [z0 + 2.2, z0 + 4.8, z0 + 7.0]) for (const lx of [5.0, 10.4]) lamp(lx, lz, HR - 0.09, 0.34);
      clock(x0 + 0.02, 20.9, 1, 0, y + 2.62);
    }

    // =========================================================================
    //  UPPER LANDING (top of the stairs): lights and lockers
    // =========================================================================
    for (const lx of [-9.6, -5.2, -1.0, 3.4, 7.4, 11.2]) lamp(lx, LOBBY + 1.5, HR - 0.09, 0.32);
    lockerRun(-HW + 0.4, F2W - 0.32, -2.7, F2W - 0.32, 0, -1, F2, 22);
    lockerRun(2.7, F2W - 0.32, HW - 0.4, F2W - 0.32, 0, -1, F2, 22);

    // =========================================================================
    //  FLOORS, STAIR RAMP, CEILINGS, BOUNDS, SPAWN
    // =========================================================================
    kit.flats.push({ minX: -HW, maxX: HW, minZ: Z0, maxZ: LOBBY, y: 0 });
    kit.flats.push({ minX: -HW, maxX: HW, minZ: LOBBY, maxZ: Z1, y: 0 });
    kit.flats.push({ minX: -HW, maxX: HW, minZ: LOBBY, maxZ: Z1, y: F2 });
    kit.ramps.push({ minX: SX0, maxX: HW, minZ: SZ0, maxZ: SZ1, y0: 0, y1: F2 });
    kit.ceilings.push({ minX: -HW, maxX: HW, minZ: Z0, maxZ: LOBBY, y: HR });
    kit.ceilings.push({ minX: -HW, maxX: OFFX - CT / 2, minZ: Z0, maxZ: OFFZ - CT / 2, y: HO });
    kit.ceilings.push({ minX: -HW, maxX: HW, minZ: LOBBY, maxZ: Z1, y: H1 });
    kit.ceilings.push({ minX: -HW, maxX: HW, minZ: LOBBY, maxZ: Z1, y: HR });
    kit.bounds = { minX: -HW - T / 2, maxX: HW + T / 2, minZ: -0.06, maxZ: Z1 };
    kit.spawn = { x: 0, z: 2.0, yaw: 0 };
    kit.doors.push({ x: sh, z: 0, y: 0, yaw: 0, label: 'EXIT TO STREET', kind: 'exit' });
    return kit;
  }

  return { makeKit: makeKit };
})();
