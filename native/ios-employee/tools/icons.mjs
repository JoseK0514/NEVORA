// Builds the app's Phosphor icon assets (bold, plus fill for selected tabs) from the web app's own
// @phosphor-icons/react package, so both clients draw identical glyphs. Run from the repository root:
//   node native/ios-employee/tools/icons.mjs
// Output: native/ios-employee/App/Assets.xcassets/Icons/*.imageset (vector PDFs are not needed: Xcode keeps SVG vectors).
import {readFileSync, mkdirSync, writeFileSync, rmSync} from 'node:fs';
import {join, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, '../../..');
const defs = join(repo, 'node_modules/@phosphor-icons/react/dist/defs');
const out = join(here, '../App/Assets.xcassets/Icons');

export const ICONS = {
  // Tabs (bold when idle, fill when selected — DESIGN.MD U1)
  house: ['House', true], calendar: ['CalendarBlank', true], clock: ['Clock', true], requests: ['ClipboardText', true], more: ['DotsThreeCircle', true],
  // Home shortcuts and request kinds
  timeOff: ['CalendarMinus'], cantWork: ['UserMinus'], swap: ['ArrowsLeftRight'], fixTime: ['PencilSimple'], pickUp: ['HandGrabbing'],
  availability: ['UserCheck'], notifications: ['Bell'], profile: ['UserCircle'], help: ['Question'], language: ['Globe'],
  // Navigation and status
  caretLeft: ['CaretLeft'], caretRight: ['CaretRight'], caretDown: ['CaretDown'], close: ['X'], check: ['Check'], plus: ['Plus'],
  checkCircle: ['CheckCircle'], warning: ['WarningCircle'], info: ['Info'], refresh: ['ArrowClockwise'], offline: ['WifiSlash'],
  location: ['MapPin'], position: ['Briefcase'], lead: ['Medal'], hourglass: ['Hourglass'], signOut: ['SignOut'], trash: ['Trash'],
  external: ['ArrowSquareOut'], lock: ['LockSimple'], eye: ['Eye'], eyeSlash: ['EyeSlash'], timer: ['Timer'], prohibit: ['Prohibit'],
};

function paths(name, weight) {
  const source = readFileSync(join(defs, `${name}.es.js`), 'utf8');
  const start = source.indexOf(`"${weight}",`);
  if (start < 0) throw Error(`${name} has no ${weight} weight`);
  const end = source.indexOf('\n  ]', start);
  const block = source.slice(start, end);
  const found = [...block.matchAll(/"path",\s*\{\s*d:\s*"([^"]+)"/g)].map(m => m[1]);
  if (!found.length) throw Error(`${name} ${weight}: no path data`);
  return found;
}

function imageset(asset, name, weight) {
  const dir = join(out, `${asset}.imageset`);
  mkdirSync(dir, {recursive: true});
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="256" height="256">${paths(name, weight).map(d => `<path d="${d}"/>`).join('')}</svg>\n`;
  writeFileSync(join(dir, `${asset}.svg`), svg);
  writeFileSync(join(dir, 'Contents.json'), JSON.stringify({
    images: [{filename: `${asset}.svg`, idiom: 'universal'}],
    info: {author: 'xcode', version: 1},
    properties: {'preserves-vector-representation': true, 'template-rendering-intent': 'template'},
  }, null, 2) + '\n');
}

rmSync(out, {recursive: true, force: true});
mkdirSync(out, {recursive: true});
writeFileSync(join(out, 'Contents.json'), JSON.stringify({info: {author: 'xcode', version: 1}, properties: {'provides-namespace': true}}, null, 2) + '\n');
for (const [asset, [name, withFill]] of Object.entries(ICONS)) {
  imageset(asset, name, 'bold');
  if (withFill) imageset(`${asset}.fill`, name, 'fill');
}
console.log(`Wrote ${Object.keys(ICONS).length} Phosphor icons to ${out}`);
