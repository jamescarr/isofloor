// Sizes, colours and type. World units are sheet pixels at scale 1.

export const K = {
  PITCH: 180, // station spacing along world x
  PLAT: 136, // platform side
  PLAT_H: 8, // platform thickness
  CELL: 46, // block footprint
  CELLS: [[14, 14], [76, 14], [14, 76], [76, 76]], // back, right, left, front: offsets on the platform
  H_DEFAULT: 40, // a block with no level
  H_BASE: 10, // a block of level n is H_BASE + n * H_STEP high
  H_STEP: 10,
  CAP: 12, // dashed headroom over an "ok" block
  BELT_Y: 160, // world y of the belt's far edge (the platform ends at 136)
  BELT_W: 14,
  BELT_H: 4,
  BELT_LEAD: 24, // belt before the first platform
  BELT_TAIL: 44, // belt after the last platform
  TOKEN: 8,
  TOKEN_PITCH: 74,
  SLAT: 18.5,
  PLATE_DX: -28, // plate bottom-centre, from the station's nominal back-top centre
  PLATE_DY: -122,
  PLATE_H: 24,
  PLATE_PAD: 12.5,
  PLATE_SIZE: 12,
  PLATE_SPACING: 3,
  ADVANCE: 0.602, // advance of one character per em in DejaVu Sans Mono and Menlo
  PAD: 28, // margin round the sheet
};

/** A floor: stations on a grid, with belts in the aisles between them. Distances along an aisle are measured from the origin of the station behind it. */
export const FLOOR = {
  PITCH: 280, // station spacing along both floor axes
  TRACKS: [188, 210], // centre lines of the two belts an aisle holds
  BELT_W: 12,
  BELT_H: 4,
  PORTS: [115, 129], // where a belt meets a slab's edge, measured along the edge: never behind a block
  STUB: 10, // a belt with one end is cut this far short of the aisle's track
  BEND: 60, // what a corner costs a route, as length
  CROSS: 30, // what crossing another belt costs
  CHEVRON: 26, // spacing of the direction marks on a belt
  DASH: 14, // a "maybe" belt: dash and gap
  DASH_GAP: 7,
  MAT_X: 4, // the name mat, in front of the slab
  MAT_Y: 139,
  MAT_D: 16,
  MAT_PAD: 6,
  MAT_SIZE: 11,
  MAT_SPACING: 2.5,
  LABEL_SIZE: 12,
  LABEL_GAP: 3, // between a belt and its label
  LABEL_STEP: 10, // a label slides along its belt by this much at a time, looking for room
  LABEL_ROWS: [0, 14, 28], // and may stand this much further from it: past the belt beside it, and past that belt's label
};

export const FONT = "'DejaVu Sans Mono', Menlo, 'Bitstream Vera Sans Mono', Consolas, 'Liberation Mono', monospace";
export const INK = '#16181B';
export const PAPER = '#FEFDF8';

export const TONE = {
  ink: { text: INK, stroke: INK, fill: INK, dark: '#000000', tint: '#E4E1D9' },
  muted: { text: '#8A8A86' },
  ok: { text: '#15803D', stroke: '#2E9E5B', fill: '#22A35A', dark: '#1F6B3F', tint: '#C6ECD3' },
  warn: { text: '#B45309', stroke: '#D97706', fill: '#F5A623', dark: '#7C2D12', tint: '#FDE9C8' },
  bad: { text: '#DC2626', stroke: '#E05252', fill: '#DC2626', dark: '#7F1D1D', tint: '#FFE1E6' },
  meta: { text: '#6D43E0', stroke: '#6D43E0', fill: '#6D43E0', dark: '#3B1FA3', tint: '#E6DEFB' },
};

/** Tones a transition or a callout may take. `muted` is for belt notes only. */
export const LINE_TONES = ['ink', 'ok', 'warn', 'bad', 'meta'];

/** Width of a line of text, counted in characters: the face is monospaced. */
export function textWidth(text, size, spacing = 0) {
  const n = [...text].length;
  return n * size * K.ADVANCE + spacing * Math.max(0, n - 1);
}

/** The box a line of text covers: [x0, y0, x1, y1], `y` being its baseline. */
export function textRect(text, x, y, size, anchor = 'start', spacing = 0) {
  const w = textWidth(text, size, spacing);
  const x0 = anchor === 'end' ? x - w : anchor === 'middle' ? x - w / 2 : x;
  return [x0, y - size * 0.82, x0 + w, y + size * 0.24];
}
