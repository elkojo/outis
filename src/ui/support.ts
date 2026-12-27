import { encode } from 'uqr';
import { ADDRESSES, type Coin } from '../support';
import { button, h, start } from './dom';

const COINS = Object.keys(ADDRESSES) as Coin[];

start((root, { support, ui }) => {
  document.title = `${support.title} | Outis`;
  root.append(h('div', { className: 'help' },
    h('h1', {}, support.title),
    h('section', {}, ...support.lead.map((t) => h('p', {}, t))),
    h('ul', { className: 'tickets' }, ...COINS.map((coin) => {
      const { address, link } = ADDRESSES[coin];
      const { name, hint } = support.coins[coin];
      const copied = h('span', { role: 'status', className: 'done' });
      return h('li', { className: 'ticket', id: coin },
        h('div', { className: 'stub' },
          h('h2', {}, h('span', { className: 'tag' }, name)),
          h('p', { className: 'soft' }, hint),
          h('p', { className: 'address' }, address),
          h('div', { className: 'actions' },
            button(`copy-${coin}`, support.copy, () => void navigator.clipboard.writeText(address).then(() => (copied.textContent = ui.copied))),
            h('a', { href: link }, support.open),
            copied)),
        h('div', { className: 'code' }, qrCode(link, `${support.code}: ${name}`)));
    })),
    h('section', {}, ...support.after.map((t) => h('p', { className: 'soft' }, t))),
    h('p', { className: 'actions' }, h('a', { href: '../' }, support.toStart))));
});

/** Drawn here from the address itself, so the code can never lead somewhere else than the text next to it. */
function qrCode(content: string, label: string): SVGElement {
  const { data, size } = encode(content, { ecc: 'M', border: 4 });
  const make = (tag: string, attributes: Record<string, string>) => {
    const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
    return element;
  };
  const dots = data.flatMap((row, y) => row.flatMap((dark, x) => (dark ? [`M${x} ${y}h1v1h-1z`] : [])));
  const svg = make('svg', { viewBox: `0 0 ${size} ${size}`, role: 'img', 'aria-label': label, 'shape-rendering': 'crispEdges' });
  svg.append(make('path', { d: dots.join('') }));
  return svg;
}
