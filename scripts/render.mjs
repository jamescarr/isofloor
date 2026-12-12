#!/usr/bin/env node
// Draws a model as a sheet.
//
//     node scripts/render.mjs MODEL.json OUT.svg
//     node scripts/render.mjs MODEL.json OUT.png [--scale N]
//
// The run stops, with the reason on stderr and nothing written, when the model does not load, is
// not valid, or leaves lettering on other lettering or on the drawing.
//
// A PNG is the SVG drawn onto a canvas in headless Chrome at --scale times the sheet (2 by default,
// from 0.5 to 4). Chrome is found through $CHROME, then the usual app paths and PATH names. The
// lettering is set in the first of DejaVu Sans Mono, Menlo or Consolas the machine has. An .svg
// needs no Chrome. Exit codes: 0 written, 1 failed, 2 usage.
//
// Stdlib only (Node >= 22).

import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { evaluateInChrome, Failure, findChrome } from '../src/chrome.mjs';
import { ModelError, renderModel } from '../src/render.mjs';

const USAGE = 'usage: node scripts/render.mjs MODEL.json OUT.svg|OUT.png [--scale N]\n';
const PNG_URL = 'data:image/png;base64,';

const count = (n) => n.toLocaleString('en-US');

/** The sheet's SVG as a PNG of `scale` times its size. */
async function rasterize(svg, width, height, scale) {
  const w = Math.round(width * scale);
  const h = Math.round(height * scale);
  const sized = svg.replace(`width="${width}" height="${height}"`, `width="${w}" height="${h}"`); // the first match is the root element
  const page = `(async ({ svg, w, h }) => {
    const img = new Image();
    img.src = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
    await img.decode();
    const canvas = Object.assign(document.createElement("canvas"), { width: w, height: h });
    canvas.getContext("2d").drawImage(img, 0, 0, w, h);
    return canvas.toDataURL("image/png");
  })(${JSON.stringify({ svg: sized, w, h })})`;
  const url = await evaluateInChrome(findChrome(), page);
  if (typeof url !== 'string' || !url.startsWith(PNG_URL)) throw new Failure('chrome did not return a PNG');
  return { png: Buffer.from(url.slice(PNG_URL.length), 'base64'), w, h };
}

async function main() {
  let values;
  let positionals;
  try {
    ({ values, positionals } = parseArgs({
      args: process.argv.slice(2),
      allowPositionals: true,
      options: { scale: { type: 'string' }, help: { type: 'boolean', short: 'h' } },
    }));
  } catch (err) {
    process.stderr.write(`${err.message}\n${USAGE}`);
    process.exit(2);
  }
  if (values.help) {
    process.stdout.write(USAGE);
    return;
  }
  const scale = values.scale === undefined ? 2 : Number(values.scale);
  const ext = positionals.length === 2 ? path.extname(positionals[1]).toLowerCase() : '';
  if (positionals.length !== 2 || !(scale >= 0.5 && scale <= 4) || !['.svg', '.png'].includes(ext)) {
    process.stderr.write(USAGE);
    process.exit(2);
  }
  const [modelPath, outPath] = positionals;

  try {
    let model;
    try {
      model = JSON.parse(fs.readFileSync(modelPath, 'utf8'));
    } catch (err) {
      throw new Failure(`${modelPath}: ${err.message}`);
    }
    const { svg, width, height } = renderModel(model);
    if (ext === '.svg') {
      fs.mkdirSync(path.dirname(path.resolve(outPath)), { recursive: true });
      fs.writeFileSync(outPath, svg);
      process.stdout.write(`${outPath}: ${width}x${height} sheet, ${count(Buffer.byteLength(svg))} bytes\n`);
    } else {
      const { png, w, h } = await rasterize(svg, width, height, scale);
      fs.mkdirSync(path.dirname(path.resolve(outPath)), { recursive: true });
      fs.writeFileSync(outPath, png);
      process.stdout.write(`${outPath}: ${w}x${h} from a ${width}x${height} sheet, ${count(png.length)} bytes\n`);
    }
  } catch (err) {
    if (err instanceof ModelError) process.stderr.write(`render: ${modelPath}: ${err.message}\n`);
    else if (err instanceof Failure) process.stderr.write(`render: ${err.message}\n`);
    else throw err;
    process.exit(1);
  }
}

await main();
