// HeatFlow: steady heat flow through the house, on a grid of cells over both floors.
//
// Each cell trades heat with the cells beside it (freely inside a room, little through a wall), with the cell above or
// below it, and with outdoors through the walls, windows, ceiling and air leakage it touches. Radiators and floors put
// heat in. The balance of every cell is one linear equation, so the house with its doors closed is one symmetric system:
// factored once (banded Cholesky, since cells only touch their neighbours), then cheap to solve for any heat.
//
// An open doorway carries far more, and more than in proportion: warm air leaves at the top while cold air returns at the
// bottom, and the heat they carry grows with the temperature difference to the power 1.5. So each doorway is a heat flow
// of its own on top of the factored house, found together with the heat of the rooms in a few small solves. That makes
// opening or closing a door instant.
//
// Readings set the level. Each one fixes a temperature, at the sensor's own cell when its place is known and as the
// room's average when it is not, and the heat that holds it there is solved for. Everything else follows from the balance.
//
// Nothing here knows about the app or the page: numbers in, numbers out. Units: ft, °F, Btu/h.
const HeatFlow = (() => {
  const OPEN = '0',
    PARTITION = '1',
    // Two-way buoyant flow through a doorway (Brown and Solvason): Q = Cd/3 · ρcp · W · H^1.5 · √(g/T) · ΔT^1.5, which is
    // this many Btu/h for Cd in ft and °F, with air near 68 °F.
    AIRFLOW = 5.33,
    START_F = 1, // the difference a doorway is first assumed to have
    TENTH = 0.1, // the stored air pattern is in tenths of a degree
    MARKS = '0123456789abcdefghijklmnopqrstuvwxyz';

  // grid: heat_grid from the house snapshot. rooms: [{id, height_ft, stairs, spread: {part: UA}}] in the grid's order.
  // losses: [{room, side, u0, u1, ua, part, to}], to = another room's id when the wall leads there and not outdoors.
  function network({grid, rooms, losses, settings: S}) {
    const cell = grid.cell_ft,
      levels = Object.keys(grid.levels).sort(),
      nd = grid.levels[levels[0]].rooms.length,
      nx = grid.levels[levels[0]].rooms[0].length,
      index = Object.fromEntries(levels.map(l => [l, new Int32Array(nx * nd).fill(-1)])),
      nodes = [];
    // Numbered row by row through both floors, which keeps neighbours close and the band narrow.
    for (let j = 0; j < nd; j++)
      for (const l of levels)
        for (let i = 0; i < nx; i++) {
          const room = MARKS.indexOf(grid.levels[l].rooms[j][i]);
          if (room < 0 || !rooms[room]) continue;
          index[l][j * nx + i] = nodes.length;
          nodes.push({l, i, j, room});
        }
    const n = nodes.length,
      at = (l, i, j) => (i < 0 || j < 0 || i >= nx || j >= nd ? -1 : (index[l]?.[j * nx + i] ?? -1)),
      cellsOf = rooms.map(() => []),
      links = [],
      sinks = [];
    nodes.forEach((c, k) => cellsOf[c.room].push(k));
    const level = rooms.map((_, r) => (cellsOf[r].length ? nodes[cellsOf[r][0]].l : null));

    // Between cells on one floor.
    const beside = (a, b, wall) => {
      const same = nodes[a].room === nodes[b].room;
      if (wall === OPEN) return S.mixing_btuh_per_f;
      // An outer wall between two rooms is one of the losses, with its own UA.
      return wall === PARTITION || same ? S.partition_u * rooms[nodes[a].room].height_ft * cell : 0;
    };
    nodes.forEach((c, k) => {
      const g = grid.levels[c.l],
        right = at(c.l, c.i + 1, c.j),
        back = at(c.l, c.i, c.j + 1);
      if (right >= 0) links.push([k, right, beside(k, right, g.right[c.j][c.i])]);
      if (back >= 0) links.push([k, back, beside(k, back, g.back[c.j][c.i])]);
      const above = at(levels[levels.indexOf(c.l) + 1], c.i, c.j);
      if (above >= 0) links.push([k, above, S.floor_u * cell * cell]);
    });

    // The cells of a room along one of its sides, between two positions on that wall.
    function edge(room, side, u0, u1) {
      const across = side === 'front' || side === 'back',
        first = side === 'front' || side === 'left',
        origin = across ? grid.x0_ft : grid.d0_ft,
        lines = new Map();
      for (const k of cellsOf[room]) {
        const c = nodes[k],
          line = across ? c.i : c.j,
          depth = across ? c.j : c.i,
          best = lines.get(line);
        if (!best || (first ? depth < best.depth : depth > best.depth)) lines.set(line, {k, depth});
      }
      const middle = line => origin + (line + 0.5) * cell,
        inside = [...lines].filter(([line]) => middle(line) >= u0 && middle(line) <= u1),
        mid = (u0 + u1) / 2,
        near = [...lines].sort((a, b) => Math.abs(middle(a[0]) - mid) - Math.abs(middle(b[0]) - mid)).slice(0, 1);
      return (inside.length ? inside : near).map(([, e]) => e.k);
    }

    // Through the envelope: each wall strip, window and door at its place, the rest over the whole room.
    const byId = Object.fromEntries(rooms.map((r, i) => [r.id, i]));
    for (const w of losses) {
      const from = edge(byId[w.room], w.side, w.u0, w.u1);
      if (!w.to) for (const k of from) sinks.push([k, w.ua / from.length, w.part]);
      else {
        const opposite = {front: 'back', back: 'front', left: 'right', right: 'left'}[w.side],
          to = edge(byId[w.to], opposite, w.u0, w.u1);
        from.forEach((k, i) => links.push([k, to[Math.min(i, to.length - 1)], w.ua / from.length]));
      }
    }
    rooms.forEach((r, i) => {
      for (const [part, ua] of Object.entries(r.spread))
        for (const k of cellsOf[i]) sinks.push([k, ua / cellsOf[i].length, part]);
    });

    const solve = factor(n, links, sinks),
      mean = (field, cells) => cells.reduce((a, k) => a + field[k], 0) / cells.length,
      responses = new Map();

    // A cell closed on all four sides is the thickness of a partition: no floor to warm and no place to stand.
    const shut = k => {
      const {l, i, j} = nodes[k],
        {right, back} = grid.levels[l];
      return [right[j][i], right[j][i - 1], back[j][i], back[j - 1]?.[i]].every(side => side !== OPEN);
    };
    // Where one Btu/h of a room's heat arrives. radiators: [{side, u0, u1, share}]; panels: rectangles of warm floor.
    function pattern(room, {radiators = [], panels = []}) {
      const p = new Float64Array(n),
        all = cellsOf[room],
        warm = all.filter(k => {
          if (shut(k)) return false;
          const x = grid.x0_ft + (nodes[k].i + 0.5) * cell,
            d = grid.d0_ft + (nodes[k].j + 0.5) * cell;
          return panels.some(([x0, d0, x1, d1]) => x >= x0 && x <= x1 && d >= d0 && d <= d1);
        });
      const total = radiators.reduce((a, r) => a + r.share, 0),
        local = total > 0 ? 1 - S.spread_share : 0,
        even = warm.length ? warm : all;
      for (const k of even) p[k] += (1 - local) / even.length;
      for (const r of radiators) {
        const cells = edge(room, r.side, r.u0, r.u1);
        for (const k of cells) p[k] += (local * r.share) / total / cells.length;
      }
      return p;
    }
    // The temperature rise everywhere from one Btu/h of that heat.
    function response(room, source) {
      const key = room + JSON.stringify(source ?? {});
      if (!responses.has(key)) {
        responses.set(key, solve(pattern(room, source ?? {})));
      }
      return responses.get(key);
    }

    // What the rooms get whatever the weather: people, cooking, appliances (rooms[].gain, Btu/h).
    let gained = null;
    function always() {
      if (!gained) {
        const p = new Float64Array(n);
        rooms.forEach((r, i) => cellsOf[i].forEach(k => (p[k] = (r.gain || 0) / cellsOf[i].length)));
        gained = solve(p);
      }
      return gained;
    }

    // The cell of a room nearest a place on its floor.
    function cellAt(room, {x, d}) {
      const away = k =>
        Math.hypot(grid.x0_ft + (nodes[k].i + 0.5) * cell - x, grid.d0_ft + (nodes[k].j + 0.5) * cell - d);
      return cellsOf[room].reduce((best, k) => (away(k) < away(best) ? k : best));
    }
    // ---- doorways, and the stairwell ----
    // Each trades heat between the cells on its two sides, evenly along its width.
    const doorways = grid.doorways.map(o => {
      const sides = [[], []];
      for (let n = 0; n < o.count; n++) {
        const [i, j] = o.axis === 'right' ? [o.across, o.start + n] : [o.start + n, o.across];
        sides[0].push(at(String(o.level), i, j));
        sides[1].push(o.axis === 'right' ? at(String(o.level), i + 1, j) : at(String(o.level), i, j + 1));
      }
      return {
        id: o.rooms.join('~'),
        rooms: o.rooms,
        width: o.width_ft,
        sides,
        line_ft: o.line_ft,
        level: o.level,
        closes: o.closed,
      };
    });
    rooms.forEach((r, i) => {
      if (!r.stairs) return;
      const below = cellsOf[i].map(k => at(levels[levels.indexOf(level[i]) - 1], nodes[k].i, nodes[k].j)),
        pairs = cellsOf[i].map((k, n) => [below[n], k]).filter(([b]) => b >= 0),
        foot = rooms[nodes[pairs[0][0]].room].id;
      // Warm air climbs a stairwell. When the air above is the warmer, it stays there.
      const sides = [pairs.map(x => x[0]), pairs.map(x => x[1])];
      doorways.push({id: foot + '~' + r.id, rooms: [foot, r.id], width: S.stairs_width_ft, sides, upward: true});
    });
    for (const o of doorways) {
      o.strength = AIRFLOW * S.opening_discharge * o.width * S.opening_height_ft ** 1.5;
      o.drop = field => mean(field, o.sides[0]) - mean(field, o.sides[1]);
    }
    // The temperature change everywhere from one Btu/h carried through a doorway, first side to second.
    const carried = o => {
      if (!o.field) {
        const p = new Float64Array(n);
        for (const k of o.sides[0]) p[k] -= 1 / o.sides[0].length;
        for (const k of o.sides[1]) p[k] += 1 / o.sides[1].length;
        o.field = solve(p);
      }
      return o.field;
    };

    // targets: [{room: id, temp, source, at: {x, d} or null, most: (°F) → Btu/h or null}]. Each holds its room at a
    // temperature, unless `most`, the heat its emitters can give at a room temperature, is not enough; then the room
    // settles where that heat meets what the house draws from it. closed: doorway ids.
    // Returns the temperature of every cell, each room's average, the heat into each target room, which rooms fall short,
    // and the heat through each doorway. A closed door still leaks a little.
    function steady(targets, outdoor, closed = []) {
      const t = [];
      for (const x of targets) {
        const i = byId[x.room];
        if (!cellsOf[i]?.length) continue;
        const spot = x.at ? cellAt(i, x.at) : null;
        // Two readings in one cell count once.
        if (t.some(y => y.i === i && y.spot === spot)) continue;
        const read = f => (spot === null ? mean(f, cellsOf[i]) : f[spot]);
        t.push({...x, i, read, short: false, now: x.temp, field: response(i, x.source)});
      }
      const open = doorways.map(o => ({o, shut: closed.includes(o.id), field: carried(o), drop: START_F}));
      const given = {field: always()};
      const unknowns = [...t, ...open, given],
        reads = t.map(x => unknowns.map(u => x.read(u.field))),
        drops = open.map(x => unknowns.map(u => x.o.drop(u.field)));
      let heat = [];
      for (let step = 0; step < S.solve_steps; step++) {
        const rows = [],
          known = [];
        t.forEach((x, m) => {
          if (!x.short) {
            rows.push(reads[m]);
            known.push(x.temp - outdoor);
            return;
          }
          // Its heat follows the room: a straight line through the emitters' output here and a degree warmer.
          const slope = x.most(x.now + 1) - x.most(x.now);
          rows.push(unknowns.map((_, u) => (u === m ? 1 : 0) - slope * reads[m][u]));
          known.push(x.most(x.now) - slope * (x.now - outdoor));
        });
        open.forEach((x, m) => {
          const uphill = x.o.upward && x.drop < 0,
            g = x.shut ? S.closed_door_btuh_per_f : uphill ? 0 : x.o.strength * Math.sqrt(Math.abs(x.drop));
          rows.push(unknowns.map((_, u) => (u === t.length + m ? 1 : 0) - g * drops[m][u]));
          known.push(0);
        });
        rows.push(unknowns.map(u => +(u === given)));
        known.push(1);
        heat = dense(rows, known);
        const sum = row => row.reduce((a, v, u) => a + v * heat[u], 0);
        let moved = 0;
        t.forEach((x, m) => {
          const here = outdoor + sum(reads[m]),
            short = !!x.most && (x.short ? here < x.temp : heat[m] > x.most(x.temp));
          moved = Math.max(moved, Math.abs(here - x.now), short === x.short ? 0 : Infinity);
          x.short = short;
          x.now = short ? here : x.temp;
        });
        // Halfway each time: the flow and the difference that drives it pull against each other.
        open.forEach((x, m) => {
          const next = (x.drop + sum(drops[m])) / 2;
          moved = Math.max(moved, Math.abs(next - x.drop));
          x.drop = next;
        });
        if (moved < S.solve_tolerance_f) break;
      }
      const field = new Float64Array(n).fill(outdoor);
      unknowns.forEach((u, m) => {
        for (let k = 0; k < n; k++) field[k] += heat[m] * u.field[k];
      });
      return {
        field,
        outdoor,
        gains: Object.fromEntries(rooms.map(r => [r.id, r.gain || 0])),
        heat: t.reduce((sum, x, m) => ({...sum, [x.room]: (sum[x.room] || 0) + heat[m]}), {}),
        short: t.filter(x => x.short).map(x => x.room),
        means: Object.fromEntries(rooms.map((x, i) => [x.id, cellsOf[i].length ? mean(field, cellsOf[i]) : null])),
        doors: open.map((x, m) => ({id: x.o.id, rooms: x.o.rooms, btuh: heat[t.length + m]})),
      };
    }

    // Where each room's heat goes: {room: {out: {part: Btu/h}, to: {room: Btu/h}}}; a negative flow comes in.
    function flows({field, outdoor, doors}) {
      const out = Object.fromEntries(rooms.map(r => [r.id, {out: {}, to: {}}])),
        id = k => rooms[nodes[k].room].id,
        add = (o, key, v) => (o[key] = (o[key] || 0) + v);
      for (const [k, ua, part] of sinks) add(out[id(k)].out, part, ua * (field[k] - outdoor));
      for (const [a, b, g] of links) {
        if (nodes[a].room === nodes[b].room) continue;
        const q = g * (field[a] - field[b]);
        add(out[id(a)].to, id(b), q);
        add(out[id(b)].to, id(a), -q);
      }
      for (const {
        rooms: [a, b],
        btuh,
      } of doors) {
        add(out[a].to, b, btuh);
        add(out[b].to, a, -btuh);
      }
      return out;
    }

    // ---- what it feels like at each spot ----
    // Half of what a person feels is the air; the other half is what the spot looks at (operative temperature). A window's
    // face is colder than the wall beside it, a radiator far warmer, and each counts by how much of the view it fills. So
    // the field runs on smoothly from a radiator to a cold corner, and through an open door into the next room.
    // For every cell and side: the UA through the outer wall there, from the losses. Behind it are the outdoors, or an
    // unheated room such as the sunroom.
    const SIDES = {right: 0, back: 1, left: 2, front: 3},
      outer = new Float64Array(n * 4),
      behind = new Map();
    for (const w of losses) {
      const from = edge(byId[w.room], w.side, w.u0, w.u1);
      for (const k of from) {
        outer[k * 4 + SIDES[w.side]] += w.ua / from.length;
        if (w.to) behind.set(k * 4 + SIDES[w.side], w.to);
      }
    }
    // The air at each cell at the height of a seated person: its room's average, plus how far the 3D air model puts that
    // spot from the average with the room's radiators on, or off (analytics/niagara_analytics/air.py). A house it has
    // not solved keeps the plan's own field.
    function seatedAir({field, means, outdoor}, warm) {
      const air = grid.air;
      if (!air) return field;
      const heating = warm.radiators.length + warm.floors.length > 0;
      return field.map((_, k) => {
        const c = nodes[k],
          mean = means[rooms[c.room].id],
          state = heating && !warm.off.includes(rooms[c.room].id) ? air.on : air.off,
          drive = Math.max(0, (mean - outdoor) / air.difference_f) ** S.air_exponent;
        return mean + state[c.l][c.j * nx + c.i] * TENTH * drive;
      });
    }
    // warm: {radiators: [{room, side, u0, u1, height_ft, temp}], floors: [{room, panels, temp}], off: rooms whose valve is shut}
    function felt(s, closed, warm) {
      const {outdoor, means} = s,
        field = seatedAir(s, warm);
      const step = [
          [1, 0],
          [0, 1],
          [-1, 0],
          [0, -1],
        ],
        gap = new Set(),
        rad = new Map(),
        floorAt = new Float64Array(n);
      for (const o of doorways) {
        if (o.upward || closed.includes(o.id)) continue;
        o.sides[0].forEach((k, i) => gap.add(k * n + o.sides[1][i]).add(o.sides[1][i] * n + k));
      }
      for (const r of warm.radiators)
        for (const k of edge(byId[r.room], r.side, r.u0, r.u1)) rad.set(k * 4 + SIDES[r.side], r);
      // Faces: the air beside them, less what the still air on them holds back.
      const face = (air, u, other) => air - Math.min(1, u * S.inside_film_r) * (air - other),
        next = (k, s) => at(nodes[k].l, nodes[k].i + step[s][0], nodes[k].j + step[s][1]),
        wallBetween = (k, s) => {
          const c = nodes[k],
            g = grid.levels[c.l],
            [i, j] = [c.i - (s === 2), c.j - (s === 3)];
          return (s % 2 ? g.back : g.right)[j]?.[i];
        },
        through = new Int32Array(n * 4).fill(-1), // the cell a line of sight goes on into
        seen = new Float64Array(n * 4); // or the face it ends on
      const lid = new Float64Array(n);
      nodes.forEach((c, k) => {
        const r = rooms[c.room],
          area = cell * r.height_ft;
        for (let s = 0; s < 4; s++) {
          const q = next(k, s),
            id = k * 4 + s;
          if (q >= 0 && (gap.has(k * n + q) || wallBetween(k, s) === OPEN)) {
            through[id] = q;
            continue;
          }
          const u = outer[id] / area,
            wall =
              u > 0 || q < 0
                ? face(field[k], u, means[behind.get(id)] ?? outdoor)
                : face(field[k], S.partition_u, field[q]);
          // A radiator hides as much of the wall behind it as it is tall.
          const hot = rad.get(id),
            tall = hot ? Math.min(1, hot.height_ft / r.height_ft) : 0;
          seen[id] = hot ? tall * hot.temp + (1 - tall) * wall : wall;
        }
        const above = at(levels[levels.indexOf(c.l) + 1], c.i, c.j),
          under = at(levels[levels.indexOf(c.l) - 1], c.i, c.j),
          roof = (r.spread.ceiling || 0) / (cellsOf[c.room].length * cell * cell);
        lid[k] = above >= 0 ? face(field[k], S.floor_u, field[above]) : face(field[k], roof, outdoor);
        floorAt[k] = under >= 0 ? face(field[k], S.floor_u, field[under]) : field[k];
      });
      for (const f of warm.floors)
        for (const k of cellsOf[byId[f.room]]) {
          const x = grid.x0_ft + (nodes[k].i + 0.5) * cell,
            d = grid.d0_ft + (nodes[k].j + 0.5) * cell;
          if (f.panels.some(([x0, d0, x1, d1]) => x >= x0 && x <= x1 && d >= d0 && d <= d1)) floorAt[k] = f.temp;
        }
      // Looking around: walk each line cell by cell to the first face it meets.
      const around = new Float64Array(n);
      for (let a = 0; a < S.sight_rays; a++) {
        const angle = ((a + 0.5) / S.sight_rays) * 2 * Math.PI,
          [dx, dy] = [Math.cos(angle), Math.sin(angle)],
          sx = dx > 0 ? 0 : 2,
          sy = dy > 0 ? 1 : 3,
          [tx, ty] = [1 / Math.abs(dx), 1 / Math.abs(dy)];
        for (let k = 0; k < n; k++) {
          let here = k,
            x = tx / 2,
            y = ty / 2;
          for (;;) {
            const id = here * 4 + (x < y ? sx : sy);
            if (through[id] < 0) {
              around[k] += seen[id];
              break;
            }
            here = through[id];
            if (x < y) x += tx;
            else y += ty;
          }
        }
      }
      // Up and down: a surface at height h fills the view as h² / (r² + h²)², a bell around the spot.
      const up = spread(lid, rooms[0].height_ft - S.seated_ft),
        down = spread(floorAt, S.seated_ft);
      const out = new Float64Array(n);
      for (let k = 0; k < n; k++) {
        const view = (S.walls_share * around[k]) / S.sight_rays + ((1 - S.walls_share) * (up[k] + down[k])) / 2;
        out[k] = S.air_share * field[k] + (1 - S.air_share) * view;
      }
      // The walls and radiators a spot sees shape a room; its thermostat sets the level. So each room averages what its
      // sensor reads, or what its air is worked out to be.
      rooms.forEach((r, i) => {
        const cells = cellsOf[i],
          off = means[r.id] - cells.reduce((a, k) => a + out[k], 0) / cells.length;
        if (Number.isFinite(off)) for (const k of cells) out[k] += off;
      });
      return soften(out, through, next);
    }
    // Smoothing for the picture: each cell trades with the ones it is open to, over and over, which adds up to a Gaussian
    // of soften_ft that goes through open doorways and stops at every wall.
    function soften(values, through, next) {
      const share = 0.2, // of a difference, per pass; a quarter or more would overshoot
        passes = Math.round((S.soften_ft / cell) ** 2 / (2 * share));
      let now = values;
      for (let pass = 0; pass < passes; pass++) {
        const traded = Float64Array.from(now);
        for (let id = 0; id < through.length; id++)
          if (through[id] >= 0) traded[id >> 2] += share * (now[through[id]] - now[id >> 2]);
        now = traded;
      }
      const standing = k => [0, 1, 2, 3].some(s => through[k * 4 + s] >= 0);
      // A cell shut in between two faces is the thickness of a partition, not a place to stand: it takes the average of
      // the room on either side.
      return now.map((v, k) => {
        for (const [a, b] of [
          [0, 2],
          [1, 3],
        ]) {
          const [p, q] = [next(k, a), next(k, b)];
          if (through[k * 4 + a] >= 0 || through[k * 4 + b] >= 0 || p < 0 || q < 0) continue;
          if (![p, q].every(o => nodes[o].room === nodes[k].room && standing(o))) continue;
          return (now[p] + now[q]) / 2;
        }
        return v;
      });
    }
    // How a floor or ceiling fills the view from a height of `reach`: an average weighted by a bell, within the room.
    function spread(values, reach) {
      const far = Math.ceil((2 * reach) / cell),
        skip = Math.max(1, Math.round(reach / cell / 4)), // a wide bell needs only every few cells
        bell = [];
      for (let j = -far; j <= far; j += skip)
        for (let i = -far; i <= far; i += skip) {
          const r2 = (i * i + j * j) * cell * cell;
          if (r2 <= (far * cell) ** 2) bell.push([i, j, (reach * reach + r2) ** -2]);
        }
      const out = new Float64Array(n);
      nodes.forEach((c, k) => {
        let sum = 0,
          weight = 0;
        for (const [i, j, w] of bell) {
          const q = at(c.l, c.i + i, c.j + j);
          if (q < 0 || nodes[q].room !== c.room) continue;
          sum += w * values[q];
          weight += w;
        }
        out[k] = sum / weight;
      });
      return out;
    }

    // One floor as an image, a pixel per cell. Cells outside the rooms take the nearest room's color, so the smoothed
    // edges never fade to a color that means something else.
    function image(field, l, color) {
      const rgb = new Uint8Array(nx * nd * 3),
        done = new Uint8Array(nx * nd);
      let edgeCells = [];
      for (let p = 0; p < nx * nd; p++) {
        const k = index[l][p];
        if (k < 0) continue;
        rgb.set(color(field[k]), p * 3);
        done[p] = 1;
        edgeCells.push(p);
      }
      while (edgeCells.length) {
        const next = [];
        for (const p of edgeCells) {
          const i = p % nx;
          for (const q of [i > 0 ? p - 1 : -1, i < nx - 1 ? p + 1 : -1, p - nx, p + nx]) {
            if (q < 0 || q >= nx * nd || done[q]) continue;
            rgb.set(rgb.subarray(p * 3, p * 3 + 3), q * 3);
            done[q] = 1;
            next.push(q);
          }
        }
        edgeCells = next;
      }
      return {href: bitmap(rgb, nx, nd), x: grid.x0_ft, d: grid.d0_ft, width: nx * cell, depth: nd * cell};
    }
    const read = (field, room, at) => field[cellAt(byId[room], at)];
    return {
      rooms,
      level,
      cells: n,
      doorways,
      steady,
      flows,
      felt,
      image,
      read,
      average: (field, room) => (cellsOf[byId[room]].length ? mean(field, cellsOf[byId[room]]) : null),
      range: field => [min(field), max(field)],
    };
  }

  const min = a => a.reduce((x, y) => Math.min(x, y), Infinity),
    max = a => a.reduce((x, y) => Math.max(x, y), -Infinity);

  // Cholesky factor of the balance, stored as rows of the lower band; returns a solver for any heat input.
  function factor(n, links, sinks) {
    const band = links.reduce((a, [i, j]) => Math.max(a, Math.abs(i - j)), 0),
      w = band + 1,
      L = new Float64Array(n * w); // L[i * w + (j - i + band)]
    for (const [a, b, g] of links) {
      L[a * w + band] += g;
      L[b * w + band] += g;
      const i = Math.max(a, b),
        j = Math.min(a, b);
      L[i * w + (j - i + band)] -= g;
    }
    for (const [k, ua] of sinks) L[k * w + band] += ua;
    for (let i = 0; i < n; i++) {
      const from = Math.max(0, i - band),
        ri = i * w + band - i;
      for (let j = from; j <= i; j++) {
        const rj = j * w + band - j;
        let s = L[ri + j];
        for (let k = Math.max(from, j - band); k < j; k++) s -= L[ri + k] * L[rj + k];
        if (j < i) L[ri + j] = s / L[rj + j];
        else if (s > 0) L[ri + i] = Math.sqrt(s);
        else throw new Error('A space loses no heat and touches no other');
      }
    }
    return b => {
      const x = Float64Array.from(b);
      for (let i = 0; i < n; i++) {
        const ri = i * w + band - i;
        for (let k = Math.max(0, i - band); k < i; k++) x[i] -= L[ri + k] * x[k];
        x[i] /= L[ri + i];
      }
      for (let i = n - 1; i >= 0; i--) {
        const ri = i * w + band - i;
        x[i] /= L[ri + i];
        for (let k = Math.max(0, i - band); k < i; k++) x[k] -= L[ri + k] * x[i];
      }
      return x;
    };
  }

  // Gaussian elimination with pivoting, for the few heated rooms.
  function dense(A, b) {
    const n = b.length,
      M = A.map((row, i) => [...row, b[i]]);
    for (let c = 0; c < n; c++) {
      let p = c;
      for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
      [M[c], M[p]] = [M[p], M[c]];
      for (let r = 0; r < n; r++) {
        if (r === c) continue;
        const f = M[r][c] / M[c][c];
        for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
      }
    }
    return M.map((row, i) => row[n] / row[i]);
  }

  // A 24-bit BMP as a data address. Its first row is the bottom one, as the street is on the plan.
  function bitmap(rgb, width, height) {
    const HEADER = 54,
      row = Math.ceil((width * 3) / 4) * 4,
      bytes = new Uint8Array(HEADER + row * height),
      view = new DataView(bytes.buffer);
    bytes.set([0x42, 0x4d]);
    view.setUint32(2, bytes.length, true);
    view.setUint32(10, HEADER, true);
    view.setUint32(14, 40, true);
    view.setInt32(18, width, true);
    view.setInt32(22, height, true);
    view.setUint16(26, 1, true);
    view.setUint16(28, 24, true);
    for (let j = 0; j < height; j++)
      for (let i = 0; i < width; i++) {
        const from = (j * width + i) * 3,
          to = HEADER + j * row + i * 3;
        bytes[to] = rgb[from + 2];
        bytes[to + 1] = rgb[from + 1];
        bytes[to + 2] = rgb[from];
      }
    let text = '';
    for (const b of bytes) text += String.fromCharCode(b);
    return 'data:image/bmp;base64,' + btoa(text);
  }

  return {network};
})();
