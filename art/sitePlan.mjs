/* eslint-disable no-console -- an entry script (`npm run art:site-plan`) that reports what it wrote. */
// Draws the site plan for docs/site-plan/ (plan-b3-hallway-kitchen.png): the
// whole property seen from above, north up, at 40 px per metre on a 1 m grid.
//
// Rooms are flat-tinted rectangles in real metres (house cream, kitchen a
// darker cream, shed wood, greenhouse glass, garage grey, lawn green, outside
// paper), walls 0.3 m thick, garden fences dashed. The `origin` shifts the
// drawing so the front garden and road sit at negative y; `areas` are other
// fills (front lawn, paving, the road with its dashed centre line and kerb),
// and `shadows` darken a band south and east of each building so the
// buildings read as solids standing in the gardens. Every door is a 0.8 m gap
// (1.6 m double gap, tinted blue, when glazed; a lawn-tinted gap with a leaf
// bar when it is the side gate) with a two-headed arrow through it, and each
// side of a door carries the index of its row in the door table in
// docs/site-plan/README.md, drawn inside the room the row belongs to. The
// garage's roller door is drawn closed. An `opens` edge clears the wall
// between two rooms of one walkable space (the lounge and its kitchen) and
// draws a dashed partition instead; a `windows` entry is a glazed gap with a
// pane line, and no arrow or row numbers. The hallway is labelled HALL so the
// label fits beside its three doors.
//
// Labels use the 5x7 font in sitePlanFont.mjs. No randomness, so a rerun
// reproduces the committed bytes. Run with `npm run art:site-plan`.

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pngjs from 'pngjs';
import { GLYPH_HEIGHT, rasterize, textWidth } from './sitePlanFont.mjs';

const { PNG } = pngjs;

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'site-plan');

const MARGIN = 40;
const HEADER = 50;
const FOOTER = 70;
const WALL = 0.3;
const DOOR = 0.8;
const GLAZED_DOOR = 1.6;

const PAPER = [246, 242, 232];
const INK = [40, 34, 30];
const WALL_INK = [62, 52, 44];
const FENCE = [92, 76, 56];
const THRESHOLD = [250, 248, 242];
const GLASS_DOOR = [176, 214, 240];
const PLANT = [52, 104, 56];
const LABEL_BACK = [255, 255, 255];
const FILLS = {
  house: [240, 226, 196],
  kitchen: [226, 210, 176],
  shed: [200, 156, 108],
  greenhouse: [206, 232, 216],
  garden: [156, 200, 124],
  garage: [196, 196, 188],
  paving: [214, 206, 190],
  road: [120, 118, 112],
};
const ROLLER = [150, 150, 144];
const ROLLER_SLAT = [110, 110, 104];
const ROAD_MARK = [230, 226, 210];
const SHADOW = 0.85;

/** The outward unit normal of each wall, in metres with x east and y south. */
const OUTWARD = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] };

// ---------------------------------------------------------------- canvas

function canvas(width, height) {
  const png = new PNG({ width, height });
  const c = {
    png,
    set(x, y, [r, g, b]) {
      if (x < 0 || y < 0 || x >= width || y >= height) return;
      const i = (y * width + x) * 4;
      png.data[i] = r;
      png.data[i + 1] = g;
      png.data[i + 2] = b;
      png.data[i + 3] = 255;
    },
    darken(x, y, f) {
      if (x < 0 || y < 0 || x >= width || y >= height) return;
      const i = (y * width + x) * 4;
      for (let k = 0; k < 3; k += 1) png.data[i + k] = Math.round(png.data[i + k] * f);
    },
    rect(x0, y0, x1, y1, colour) {
      for (let y = Math.round(y0); y < Math.round(y1); y += 1) {
        for (let x = Math.round(x0); x < Math.round(x1); x += 1) c.set(x, y, colour);
      }
    },
    disc(cx, cy, r, colour) {
      for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y += 1) {
        for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x += 1) {
          if ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 <= r * r) c.set(x, y, colour);
        }
      }
    },
    line(x0, y0, x1, y1, r, colour) {
      const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0)));
      for (let s = 0; s <= steps; s += 1) {
        c.disc(x0 + ((x1 - x0) * s) / steps, y0 + ((y1 - y0) * s) / steps, r, colour);
      }
    },
    triangle(points, colour) {
      const xs = points.map((p) => p[0]);
      const ys = points.map((p) => p[1]);
      const side = (a, b, x, y) => (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]);
      for (let y = Math.floor(Math.min(...ys)); y <= Math.ceil(Math.max(...ys)); y += 1) {
        for (let x = Math.floor(Math.min(...xs)); x <= Math.ceil(Math.max(...xs)); x += 1) {
          const [a, b, d] = points;
          const s1 = side(a, b, x + 0.5, y + 0.5);
          const s2 = side(b, d, x + 0.5, y + 0.5);
          const s3 = side(d, a, x + 0.5, y + 0.5);
          if ((s1 >= 0 && s2 >= 0 && s3 >= 0) || (s1 <= 0 && s2 <= 0 && s3 <= 0))
            c.set(x, y, colour);
        }
      }
    },
    /** An arrowhead whose tip is at (x, y), pointing along the unit vector (dx, dy). */
    head(x, y, dx, dy, length, halfWidth, colour) {
      const bx = x - dx * length;
      const by = y - dy * length;
      c.triangle(
        [
          [x, y],
          [bx - dy * halfWidth, by + dx * halfWidth],
          [bx + dy * halfWidth, by - dx * halfWidth],
        ],
        colour,
      );
    },
    text(str, x, y, scale, colour) {
      rasterize(str, Math.round(x), Math.round(y), scale, (px, py) => c.set(px, py, colour));
    },
    /** Draws `str` centred on (cx, cy). */
    centred(str, cx, cy, scale, colour) {
      c.text(str, cx - textWidth(str, scale) / 2, cy - (GLYPH_HEIGHT * scale) / 2, scale, colour);
    },
    save(name) {
      writeFileSync(join(OUT, name), PNG.sync.write(png));
      console.log(`${name}  ${String(width)}x${String(height)}`);
    },
  };
  c.rect(0, 0, width, height, PAPER);
  return c;
}

/** Maps metres to pixels: the point (mx, my) in metres sits at (ox, oy) on the canvas. */
function projection(ox, oy, scale, [mx, my] = [0, 0]) {
  return {
    x: (m) => ox + Math.round((m - mx) * scale),
    y: (m) => oy + Math.round((m - my) * scale),
    scale,
  };
}

// ---------------------------------------------------------------- shared pieces

function drawRoomFill(c, p, [x0, y0, x1, y1], colour) {
  c.rect(p.x(x0), p.y(y0), p.x(x1), p.y(y1), colour);
}

function drawWalls(c, p, [x0, y0, x1, y1]) {
  const t = (WALL * p.scale) / 2;
  const [l, r, top, bottom] = [p.x(x0), p.x(x1), p.y(y0), p.y(y1)];
  c.rect(l - t, top - t, r + t, top + t, WALL_INK);
  c.rect(l - t, bottom - t, r + t, bottom + t, WALL_INK);
  c.rect(l - t, top - t, l + t, bottom + t, WALL_INK);
  c.rect(r - t, top - t, r + t, bottom + t, WALL_INK);
}

/** A dashed fence from (x0, y0) to (x1, y1) in metres; the run is horizontal or vertical. */
function drawFence(c, p, [x0, y0], [x1, y1]) {
  const ax = p.x(x0);
  const ay = p.y(y0);
  const length = Math.abs(p.x(x1) - ax) + Math.abs(p.y(y1) - ay);
  const dx = Math.sign(p.x(x1) - ax);
  const dy = Math.sign(p.y(y1) - ay);
  for (let s = 0; s <= length; s += 1) {
    if (s % 16 >= 10) continue;
    c.rect(ax + dx * s - 2, ay + dy * s - 2, ax + dx * s + 2, ay + dy * s + 2, FENCE);
  }
}

/** The gap of a door centred at `at` in a wall of the given side, ink cleared and tinted. */
function drawDoorGap(c, p, { at: [mx, my], wall, glazed, gate }) {
  const horizontal = wall === 'N' || wall === 'S';
  const half = ((glazed ? GLAZED_DOOR : DOOR) * p.scale) / 2;
  const depth = (WALL * p.scale) / 2 + 1;
  const cx = p.x(mx);
  const cy = p.y(my);
  const tint = gate ? FILLS.garden : glazed ? GLASS_DOOR : THRESHOLD;
  if (horizontal) {
    c.rect(cx - half, cy - depth, cx + half, cy + depth, tint);
    if (glazed) c.rect(cx - 1, cy - depth, cx + 1, cy + depth, WALL_INK);
    if (gate) c.rect(cx - half + 4, cy - 1, cx + half - 4, cy + 1, INK);
  } else {
    c.rect(cx - depth, cy - half, cx + depth, cy + half, tint);
    if (glazed) c.rect(cx - depth, cy - 1, cx + depth, cy + 1, WALL_INK);
    if (gate) c.rect(cx - 1, cy - half + 4, cx + 1, cy + half - 4, INK);
  }
}

/**
 * A window `width` metres wide centred at `at` in a north or south wall, or in
 * an east or west one when `wall` says so: the wall's ink cleared to glass with
 * a thin pane line along the wall. Not a door, so no arrow and no row numbers.
 */
function drawWindow(c, p, { at: [mx, my], width, wall = 'S' }) {
  const half = (width * p.scale) / 2;
  const depth = (WALL * p.scale) / 2;
  const cx = p.x(mx);
  const cy = p.y(my);
  if (wall === 'E' || wall === 'W') {
    c.rect(cx - depth, cy - half, cx + depth, cy + half, GLASS_DOOR);
    c.rect(cx - 1, cy - half, cx + 1, cy + half, WALL_INK);
    return;
  }
  c.rect(cx - half, cy - depth, cx + half, cy + depth, GLASS_DOOR);
  c.rect(cx - half, cy - 1, cx + half, cy + 1, WALL_INK);
}

/**
 * An open edge between two rooms of one walkable space: the wall along x `x`
 * between `y` metres is cleared back to the two rooms' fills (west, east), the
 * grid redrawn through it, and a dashed partition line drawn where it stood.
 * The wall's ends, where it meets the walls across it, stay inked.
 */
function drawOpenEdge(c, p, { x, y: [y0, y1], fills: [west, east] }, gridOrigin) {
  const t = Math.round((WALL * p.scale) / 2);
  const cx = p.x(x);
  const [gx, gy] = [p.x(gridOrigin[0]), p.y(gridOrigin[1])];
  for (let py = p.y(y0) + t; py < p.y(y1) - t; py += 1) {
    for (let px = cx - t; px < cx + t; px += 1) {
      c.set(px, py, FILLS[px < cx ? west : east]);
      if ((px - gx) % p.scale === 0 || (py - gy) % p.scale === 0) c.darken(px, py, 0.9);
    }
  }
  for (let py = p.y(y0) + t; py < p.y(y1) - t; py += 1) {
    if ((py - p.y(y0)) % 10 < 6) c.rect(cx - 1, py, cx + 1, py + 1, WALL_INK);
  }
}

/** A closed roller door `width` metres wide centred at `at` in a north or south wall: grey with three slats. */
function drawRollerDoor(c, p, { at: [mx, my], width }) {
  const half = (width * p.scale) / 2;
  const depth = (WALL * p.scale) / 2 + 1;
  const cx = p.x(mx);
  const cy = p.y(my);
  c.rect(cx - half, cy - depth, cx + half, cy + depth, ROLLER);
  for (const k of [-1, 0, 1]) {
    const y = cy + Math.round((k * depth) / 2);
    c.rect(cx - half, y, cx + half, y + 1, ROLLER_SLAT);
  }
}

/** Darkens a 4 px band just outside a building's south and east walls, where it falls on garden or paper. */
function drawShadow(c, p, [x0, y0, x1, y1]) {
  const t = Math.round((WALL * p.scale) / 2);
  const [l, r, top, bottom] = [p.x(x0), p.x(x1), p.y(y0), p.y(y1)];
  const open = (x, y) => {
    const i = (y * c.png.width + x) * 4;
    const px = c.png.data.subarray(i, i + 3);
    return [FILLS.garden, PAPER].some((f) => f.every((v, k) => v === px[k]));
  };
  const shade = (x, y) => {
    if (open(x, y)) c.darken(x, y, SHADOW);
  };
  for (let y = bottom + t; y < bottom + t + 4; y += 1)
    for (let x = l - t; x < r + t + 4; x += 1) shade(x, y);
  for (let x = r + t; x < r + t + 4; x += 1)
    for (let y = top - t; y < bottom + t; y += 1) shade(x, y);
}

/** The road's dashed centre line (1 m dashes, 1 m gaps) along y `centre` and its kerb along y `kerb`, in metres. */
function drawRoadMarks(c, p, { rect: [x0, , x1], centre, kerb }) {
  for (let m = x0; m < x1; m += 2) {
    c.rect(p.x(m), p.y(centre) - 1, p.x(Math.min(m + 1, x1)), p.y(centre) + 1, ROAD_MARK);
  }
  c.rect(p.x(x0), p.y(kerb) - 1, p.x(x1), p.y(kerb) + 1, INK);
}

/** 'ROAD' centred on (x, y) metres, on a road-coloured patch that hides the centre line. */
function drawRoadLabel(c, p, [x, y]) {
  const w = textWidth('ROAD', 3);
  const [cx, cy] = [p.x(x), p.y(y)];
  c.rect(cx - w / 2 - 6, cy - 14, cx + w / 2 + 6, cy + 14, FILLS.road);
  c.centred('ROAD', cx, cy, 3, ROAD_MARK);
}

/** Fits `lines` inside a width of `room` pixels: 3x if every line fits, else 2x. */
function labelScale(lines, room) {
  return lines.every((l) => textWidth(l, 3) <= room - 8) ? 3 : 2;
}

function drawRoomLabel(c, cx, cy, lines, roomWidth, fixedScale) {
  const scale = fixedScale ?? labelScale(lines, roomWidth);
  const step = GLYPH_HEIGHT * scale + 6;
  lines.forEach((line, i) => {
    c.centred(line, cx, cy + (i - (lines.length - 1) / 2) * step, scale, INK);
  });
}

function drawCompass(c, cx, cy) {
  for (let a = 0; a < 360; a += 1) {
    const r = (a * Math.PI) / 180;
    c.disc(cx + Math.cos(r) * 18, cy + Math.sin(r) * 18, 1.2, INK);
  }
  c.triangle(
    [
      [cx, cy - 15],
      [cx - 7, cy + 10],
      [cx, cy + 5],
    ],
    INK,
  );
  c.triangle(
    [
      [cx, cy - 15],
      [cx + 7, cy + 10],
      [cx, cy + 5],
    ],
    WALL_INK,
  );
  c.centred('N', cx, cy - 30, 2, INK);
}

function drawScaleBar(c, x, y, pxPerMetre) {
  for (let m = 0; m < 5; m += 1) {
    const x0 = x + m * pxPerMetre;
    c.rect(x0, y, x0 + pxPerMetre, y + 10, INK);
    if (m % 2 === 1) c.rect(x0 + 1, y + 2, x0 + pxPerMetre - 1, y + 8, PAPER);
  }
  c.text('0', x - 4, y + 16, 2, INK);
  c.text('5 M', x + 5 * pxPerMetre - textWidth('5 M', 2) / 2, y + 16, 2, INK);
  c.text('GRID 1 M', x + 5 * pxPerMetre + 40, y - 2, 2, INK);
}

// ---------------------------------------------------------------- the plan

const PX_PER_METRE = 40;

/** The front path's centre, under the front door, in metres east. */
const PATH = 9;

/**
 * Plan B3: the house row (lounge, hallway, kitchen open to the lounge, study),
 * the shed, garage and greenhouse, the road, the front garden with its 0.8 m
 * path to the front door, the back garden, its fences and source plants, the
 * shadows and the garage's roller door.
 */
const PLAN = {
  file: 'plan-b3-hallway-kitchen.png',
  title: 'PLAN B3  HALLWAY AND KITCHEN',
  origin: [-3.5, -7],
  extent: [20, 24],
  areas: [
    { kind: 'road', rect: [-3.5, -7, 16.5, -4] },
    {
      kind: 'garden',
      rect: [-3.5, -4, 16.5, 0],
      label: [3.5, -2],
      lines: ['FRONT GARDEN', '20.0 X 4.0'],
    },
    { kind: 'paving', rect: [-3.5, -4, 0, 0] },
    { kind: 'paving', rect: [PATH - 0.4, -4, PATH + 0.4, 0] },
  ],
  road: { rect: [-3.5, -7, 16.5, -4], centre: -5.5, kerb: -4, label: [13, -5.5] },
  shadows: [
    [0, 0, 15, 4.5],
    [0, 4.5, 9, 9],
    [-3.5, 0, 0, 9],
    [10, 10.5, 15, 14],
  ],
  garden: {
    rects: [
      [15, 0, 16.5, 4.5],
      [9, 4.5, 16.5, 9],
      [0, 9, 16.5, 17],
    ],
    label: [4.5, 12.5],
    lines: ['BACK GARDEN', '16.5 X 8.0', '+ NOTCH', '+ PASSAGE'],
  },
  fences: [
    [
      [0, -4],
      [PATH - 0.4, -4],
    ],
    [
      [PATH + 0.4, -4],
      [16.5, -4],
    ],
    [
      [16.5, -4],
      [16.5, 17],
    ],
    [
      [-3.5, -4],
      [-3.5, 0],
    ],
    [
      [0, 9],
      [0, 17],
    ],
    [
      [0, 17],
      [16.5, 17],
    ],
    [
      [15, 0],
      [16.5, 0],
    ],
  ],
  plantsLabel: [3.5, 15.6],
  plants: [
    [2.5, 16.35],
    [3.5, 16.35],
    [4.5, 16.35],
  ],
  rollers: [{ at: [-1.75, 0], width: 2.4 }],
  rooms: [
    {
      lines: ['LOUNGE', '10.5 X 4.5'],
      kind: 'house',
      rect: [0, 0, 7.5, 4.5],
      label: [3.75, 2.25],
    },
    {
      lines: ['HALL', '3 X 2'],
      kind: 'house',
      rect: [7.5, 0, 10.5, 2],
      label: [9, 1.4],
      scale: 2,
    },
    {
      lines: ['KITCHEN', '3.0 X 2.5'],
      kind: 'kitchen',
      rect: [7.5, 2, 10.5, 4.5],
      label: [9, 3.2],
      scale: 2,
    },
    {
      lines: ['STUDY', '4.5 X 4.5'],
      kind: 'house',
      rect: [10.5, 0, 15, 4.5],
      label: [12.75, 2.25],
    },
    { lines: ['SHED', '9.0 X 4.5'], kind: 'shed', rect: [0, 4.5, 9, 9], label: [4.5, 6.75] },
    { lines: ['GARAGE', '3.5 X 9.0'], kind: 'garage', rect: [-3.5, 0, 0, 9], scale: 2 },
    { lines: ['GREENHOUSE', '5.0 X 3.5'], kind: 'greenhouse', rect: [10, 10.5, 15, 14] },
  ],
  opens: [{ x: 7.5, y: [2, 4.5], fills: ['house', 'kitchen'] }],
  windows: [
    { at: [9.75, 4.5], width: 1.2 },
    { at: [2.5, 9], width: 1 },
    { at: [5.75, 4.5], width: 1 },
    { at: [9, 6.75], width: 1, wall: 'E' },
  ],
  doors: [
    { at: [4.5, 4.5], wall: 'S', rows: [3, 1] },
    { at: [4.5, 9], wall: 'S', rows: [2, 13] },
    { at: [7.5, 1], wall: 'E', rows: [4, 5] },
    { at: [9, 0], wall: 'S', rows: [10, 6] },
    { at: [10.5, 1], wall: 'E', rows: [7, 8] },
    { at: [12.75, 4.5], wall: 'S', rows: [9, 14], glazed: true },
    { at: [15.5, 0], wall: 'S', rows: [11, 12], gate: true },
    { at: [12.5, 14], wall: 'S', rows: [16, 15] },
  ],
};

/**
 * Draws a door's two-headed arrow and its two row indices. `wall` is the
 * door's wall as seen from the north or west room, whose row comes first in
 * `rows`; the second row belongs to the room south or east of the wall.
 */
function drawDoorMarks(c, p, { at: [mx, my], wall, rows, glazed }) {
  const [nx, ny] = OUTWARD[wall];
  const cx = p.x(mx);
  const cy = p.y(my);
  const reach = 26;
  c.line(
    cx - nx * (reach - 6),
    cy - ny * (reach - 6),
    cx + nx * (reach - 6),
    cy + ny * (reach - 6),
    1.5,
    INK,
  );
  c.head(cx + nx * reach, cy + ny * reach, nx, ny, 9, 6, INK);
  c.head(cx - nx * reach, cy - ny * reach, -nx, -ny, 9, 6, INK);
  const along = ((glazed ? GLAZED_DOOR : DOOR) / 2) * p.scale + 14;
  const [ax, ay] = [Math.abs(ny), Math.abs(nx)];
  rows.forEach((row, i) => {
    const side = i === 0 ? -1 : 1;
    const lx = cx + ax * along + nx * side * 18;
    const ly = cy + ay * along + ny * side * 18;
    const label = String(row);
    const w = textWidth(label, 2);
    c.rect(lx - w / 2 - 3, ly - 10, lx + w / 2 + 3, ly + 10, LABEL_BACK);
    c.centred(label, lx, ly, 2, INK);
  });
}

function drawPlan(plan) {
  const [ew, eh] = plan.extent;
  const width = ew * PX_PER_METRE + 2 * MARGIN;
  const height = eh * PX_PER_METRE + MARGIN + HEADER + FOOTER;
  const c = canvas(width, height);
  const [mx, my] = plan.origin ?? [0, 0];
  const p = projection(MARGIN, MARGIN + HEADER, PX_PER_METRE, [mx, my]);
  const areas = plan.areas ?? [];

  for (const r of plan.garden.rects) drawRoomFill(c, p, r, FILLS.garden);
  for (const area of areas) drawRoomFill(c, p, area.rect, FILLS[area.kind]);
  for (const room of plan.rooms) drawRoomFill(c, p, room.rect, FILLS[room.kind]);
  if (plan.road) drawRoadMarks(c, p, plan.road);
  for (const r of plan.shadows ?? []) drawShadow(c, p, r);

  for (let m = mx; m <= mx + ew; m += 1) {
    for (let y = p.y(my); y <= p.y(my + eh); y += 1) c.darken(p.x(m), y, 0.9);
  }
  for (let m = my; m <= my + eh; m += 1) {
    for (let x = p.x(mx); x <= p.x(mx + ew); x += 1) c.darken(x, p.y(m), 0.9);
  }

  for (const room of plan.rooms) drawWalls(c, p, room.rect);
  for (const edge of plan.opens ?? []) drawOpenEdge(c, p, edge, [mx, my]);
  for (const window of plan.windows ?? []) drawWindow(c, p, window);
  for (const [a, b] of plan.fences) drawFence(c, p, a, b);
  for (const door of plan.doors) drawDoorGap(c, p, door);
  for (const roller of plan.rollers ?? []) drawRollerDoor(c, p, roller);

  for (const [px, py] of plan.plants) {
    c.disc(p.x(px), p.y(py), 9, INK);
    c.disc(p.x(px), p.y(py), 7, PLANT);
  }

  for (const room of plan.rooms) {
    const [x0, y0, x1, y1] = room.rect;
    const [lx, ly] = room.label ?? [(x0 + x1) / 2, (y0 + y1) / 2];
    drawRoomLabel(c, p.x(lx), p.y(ly), room.lines, (x1 - x0) * PX_PER_METRE, room.scale);
  }
  const [gx, gy] = plan.garden.label;
  drawRoomLabel(c, p.x(gx), p.y(gy), plan.garden.lines, 1000);
  for (const area of areas.filter((a) => a.label)) {
    drawRoomLabel(c, p.x(area.label[0]), p.y(area.label[1]), area.lines, 1000);
  }
  if (plan.road) drawRoadLabel(c, p, plan.road.label);
  const [plx, ply] = plan.plantsLabel;
  c.centred('SOURCE PLANTS', p.x(plx), p.y(ply), 2, INK);

  for (const door of plan.doors) drawDoorMarks(c, p, door);

  c.text(plan.title, MARGIN, 24, 3, INK);
  drawCompass(c, width - MARGIN - 20, 54);
  drawScaleBar(c, MARGIN, p.y(my + eh) + 24, PX_PER_METRE);
  c.save(plan.file);
}

mkdirSync(OUT, { recursive: true });
drawPlan(PLAN);
