// HeatFlow: steady heat flow through the house, on a grid of cells over both floors.
//
// Each cell trades heat with the cells beside it (freely inside a room, less through a doorway, little through a wall),
// with the cell above or below it, and with outdoors through the walls, windows, ceiling and air leakage it touches.
// Radiators and floors put heat in. The balance of every cell is one linear equation, so the house is one symmetric
// system: factored once (banded Cholesky, since cells only touch their neighbours), then cheap to solve for any heat.
//
// Readings set the level. Each one fixes a temperature, at the sensor's own cell when its place is known and as the
// room's average when it is not, and the heat that holds it there is solved for. Everything else follows from the balance.
//
// Nothing here knows about the app or the page: numbers in, numbers out. Units: ft, °F, Btu/h.
const HeatFlow = (() => {
  const OPEN = '0',
    PARTITION = '1',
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
      if (wall === OPEN) return same ? S.mixing_btuh_per_f : S.doorway_btuh_per_ft_f * cell;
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
      if (above >= 0)
        links.push([k, above, (rooms[nodes[above].room].stairs ? S.stairs_btuh_per_ft2_f : S.floor_u) * cell * cell]);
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
      mean = (field, room) => cellsOf[room].reduce((a, k) => a + field[k], 0) / cellsOf[room].length,
      responses = new Map();

    // Where one Btu/h of a room's heat arrives. radiators: [{side, u0, u1, share}]; panels: rectangles of warm floor.
    function pattern(room, {radiators = [], panels = []}) {
      const p = new Float64Array(n),
        all = cellsOf[room],
        warm = all.filter(k => {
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
        const field = solve(pattern(room, source ?? {}));
        responses.set(key, {field, means: rooms.map((_, r) => (cellsOf[r].length ? mean(field, r) : 0))});
      }
      return responses.get(key);
    }

    // The cell of a room nearest a place on its floor.
    function cellAt(room, {x, d}) {
      const away = k =>
        Math.hypot(grid.x0_ft + (nodes[k].i + 0.5) * cell - x, grid.d0_ft + (nodes[k].j + 0.5) * cell - d);
      return cellsOf[room].reduce((best, k) => (away(k) < away(best) ? k : best));
    }
    // targets: [{room: id, temp, source, at: {x, d} or null}]. Returns the temperature of every cell, each room's
    // average, and the heat each target room needs to stay there. Two readings in one cell count once.
    function steady(targets, outdoor) {
      const t = [];
      for (const x of targets) {
        const i = byId[x.room];
        if (!cellsOf[i]?.length) continue;
        const spot = x.at ? cellAt(i, x.at) : null;
        if (!t.some(y => y.i === i && y.spot === spot)) t.push({...x, i, spot});
      }
      const r = t.map(x => response(x.i, x.source)),
        heat = dense(
          t.map(x => r.map(y => (x.spot === null ? y.means[x.i] : y.field[x.spot]))),
          t.map(x => x.temp - outdoor),
        ),
        field = new Float64Array(n).fill(outdoor);
      heat.forEach((q, m) => {
        const f = r[m].field;
        for (let k = 0; k < n; k++) field[k] += q * f[k];
      });
      return {
        field,
        outdoor,
        heat: t.reduce((sum, x, m) => ({...sum, [x.room]: (sum[x.room] || 0) + heat[m]}), {}),
        means: Object.fromEntries(rooms.map((x, i) => [x.id, cellsOf[i].length ? mean(field, i) : null])),
      };
    }

    // Where each room's heat goes: {room: {out: {part: Btu/h}, to: {room: Btu/h}}}; a negative flow comes in.
    function flows({field, outdoor}) {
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
    return {rooms, level, cells: n, steady, flows, image, read, range: field => [min(field), max(field)]};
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
