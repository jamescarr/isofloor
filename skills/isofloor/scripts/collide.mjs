// Refuses a sheet whose lettering sits on other lettering or on the drawing.
import { polyHitsShape, rectHitsShape, rectPoints, rectsOverlap } from './geometry.mjs';

const GAP = 2; // lettering must clear the drawing by this much

/**
 * What a label collides with among `labels` and `shapes`: one line per collision, naming both.
 *
 * A label is {name, rect, own?} for upright lettering or {name, pts} for lettering laid on the
 * floor, whose polygon already includes the gap. A shape is {name, pts, closed}. A label with an
 * `own` is the note on a missing block: it may sit on the shapes of that name (its station), and
 * a transition (an open shape) may cross it, because a note is lettered on a halo and an arc has
 * to fly over the station it lands on.
 */
export function hitsOf(a, labels, shapes) {
  const hits = [];
  for (const b of labels) {
    const over = a.pts || b.pts ? polyHitsShape(a.pts ?? rectPoints(a.rect), { pts: b.pts ?? rectPoints(b.rect), closed: true }) : rectsOverlap(a.rect, b.rect);
    if (over) hits.push(`${a.name} overlaps ${b.name}`);
  }
  const grown = a.pts ? null : [a.rect[0] - GAP, a.rect[1] - GAP, a.rect[2] + GAP, a.rect[3] + GAP];
  const seen = new Set();
  for (const shape of shapes) {
    if (shape.name === a.own || (a.own !== undefined && !shape.closed) || seen.has(shape.name)) continue;
    if (!(a.pts ? polyHitsShape(a.pts, shape) : rectHitsShape(grown, shape))) continue;
    seen.add(shape.name);
    hits.push(`${a.name} overlaps ${shape.name}`);
  }
  return hits;
}

/** Every collision on the sheet, each reported once. */
export function findCollisions(labels, shapes) {
  return labels.flatMap((a, i) => hitsOf(a, labels.slice(i + 1), shapes));
}
