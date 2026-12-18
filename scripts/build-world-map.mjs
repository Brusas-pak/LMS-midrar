// Builds the dotted world map grid once: node scripts/build-world-map.mjs
// The page then loads the light 'dotted-map/without-countries' with this JSON, so no map maths runs per request.
import fs from 'node:fs';
import { getMapJSON } from 'dotted-map';

const json = getMapJSON({
  height: 52,
  grid: 'diagonal',
  projection: { name: 'robinson' },
  region: { lat: { min: -56, max: 76 }, lng: { min: -170, max: 180 } },
});
fs.writeFileSync(new URL('../src/lib/world-map.json', import.meta.url), json);
console.log('world map points:', JSON.parse(json).points ? Object.keys(JSON.parse(json).points).length : 'n/a', 'bytes:', json.length);

// The plain map as a static picture (cached by the browser); student pins are drawn over it on the page.
const { default: Plain } = await import('dotted-map/without-countries');
const svg = new Plain({ map: JSON.parse(json) }).getSVG({ radius: 0.24, color: '#ffffff', shape: 'circle', backgroundColor: 'transparent' });
fs.writeFileSync(new URL('../public/world-dots.svg', import.meta.url), svg);
console.log('svg bytes:', svg.length, svg.slice(0, 160));
