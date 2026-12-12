// Model to SVG. Refuses a model that is not valid, or whose lettering lands on other lettering or on the drawing.
import { findCollisions } from './collide.mjs';
import { layoutFloor } from './floor.mjs';
import { layout } from './layout.mjs';
import { esc, f } from './svg.mjs';
import { FONT, INK, K, PAPER } from './theme.mjs';
import { validate } from './validate.mjs';

/** Why a model was refused: `problems` holds one line per problem. */
export class ModelError extends Error {
  constructor(summary, problems) {
    super(`${summary}\n  ${problems.join('\n  ')}`);
    this.name = 'ModelError';
    this.problems = problems;
  }
}

const stipple = (id, cell, paper, at, r, opacity) =>
  `<pattern id="${id}" width="${cell}" height="${cell}" patternUnits="userSpaceOnUse"><rect width="${cell}" height="${cell}" fill="${paper}"/><circle cx="${at}" cy="${at}" r="${r}" fill="${INK}" fill-opacity="${opacity}"/></pattern>`;

/** Draws a model: the sheet as SVG text, and its size in pixels at scale 1. Throws a ModelError. */
export function renderModel(model) {
  const problems = validate(model);
  if (problems.length > 0) throw new ModelError('the model is not valid', problems);
  const { fragments, labels, shapes, box, problems: unrouted } = (model.stations[0].at === undefined ? layout : layoutFloor)(model);
  if (unrouted) throw new ModelError('the belts do not fit', unrouted);
  const hits = findCollisions(labels, shapes);
  if (hits.length > 0) throw new ModelError('labels collide', hits);

  const x = box[0] - K.PAD;
  const y = box[1] - K.PAD;
  const width = Math.ceil(box[2] - box[0] + 2 * K.PAD);
  const height = Math.ceil(box[3] - box[1] + 2 * K.PAD);
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${f(x)} ${f(y)} ${width} ${height}" font-family="${FONT}" role="img" aria-labelledby="isofloor-title${model.desc ? ' isofloor-desc' : ''}">` +
    `<title id="isofloor-title">${esc(model.title)}</title>${model.desc ? `<desc id="isofloor-desc">${esc(model.desc)}</desc>` : ''}` +
    `<defs>${stipple('stipple-light', 5, '#F7F6F2', 1.2, 0.5, 0.5)}${stipple('stipple-dark', 3, '#EDECE7', 1, 0.55, 0.6)}</defs>` +
    `<rect x="${f(x)}" y="${f(y)}" width="${width}" height="${height}" fill="${PAPER}"/>${fragments.join('')}</svg>\n`;
  return { svg, width, height };
}
