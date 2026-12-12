// Refuses a sheet whose lettering sits on other lettering or on the drawing.
import { rectHitsShape, rectsOverlap } from './geometry.mjs';

const GAP = 2; // lettering must clear the drawing by this much

/**
 * `labels` are {name, rect, own?}: boxes of lettering. `shapes` are {name, pts, closed}: the
 * drawing. A label with an `own` is the note on a missing block: it may sit on the shapes of
 * that name (its station), and a transition (an open shape) may cross it, because a note is
 * lettered on a halo and an arc has to fly over the station it lands on.
 * Returns one line per collision, each naming both parties.
 */
export function findCollisions(labels, shapes) {
  const hits = [];
  labels.forEach((a, i) => {
    for (const b of labels.slice(i + 1)) if (rectsOverlap(a.rect, b.rect)) hits.push(`${a.name} overlaps ${b.name}`);
    const grown = [a.rect[0] - GAP, a.rect[1] - GAP, a.rect[2] + GAP, a.rect[3] + GAP];
    const seen = new Set();
    for (const shape of shapes) {
      if (shape.name === a.own || (a.own !== undefined && !shape.closed) || seen.has(shape.name) || !rectHitsShape(grown, shape)) continue;
      seen.add(shape.name);
      hits.push(`${a.name} overlaps ${shape.name}`);
    }
  });
  return hits;
}
