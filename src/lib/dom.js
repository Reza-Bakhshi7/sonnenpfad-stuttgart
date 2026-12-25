// The same condition as in styles/phone.css: narrow windows and phones held sideways
const phone = globalThis.matchMedia?.('(max-width: 800px), (max-height: 500px) and (pointer: coarse)');

export const isPhone = () => Boolean(phone?.matches);
export const onLayoutChange = (listener) => phone?.addEventListener('change', listener);

export const $ = (id) => document.getElementById(id);

// h('button', { class: 'primary', onclick: save }, icon('check'), 'Save')
export function h(tag, props, ...children) {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(props ?? {})) {
    if (value === undefined || value === null || value === false) continue;
    if (name === 'vars') for (const [key, v] of Object.entries(value)) element.style.setProperty(key, v);
    else if (typeof value === 'function') element.addEventListener(name.slice(2), value);
    else if (typeof value === 'boolean' && name in element) element[name] = value;
    else element.setAttribute(name, value);
  }
  element.append(...children.flat().filter((child) => child !== undefined && child !== null));
  return element;
}

const SVG = 'http://www.w3.org/2000/svg';

export function svg(tag, attributes, ...children) {
  const element = document.createElementNS(SVG, tag);
  for (const [name, value] of Object.entries(attributes ?? {})) element.setAttribute(name, value);
  element.append(...children);
  return element;
}

// Icons live in public/icons.svg, one <symbol> each.
export const icon = (name) =>
  svg('svg', { class: 'icon', 'aria-hidden': 'true' }, svg('use', { href: `/icons.svg#${name}` }));

export function setIcon(button, name) {
  button.querySelector('use').setAttribute('href', `/icons.svg#${name}`);
}

export function setPressed(button, pressed) {
  button.setAttribute('aria-pressed', String(pressed));
}

export function describe(button, text) {
  button.title = text;
  button.setAttribute('aria-label', text);
}

export function definitionList(rows) {
  return h(
    'dl',
    {},
    rows.flatMap(([term, value]) => [h('dt', {}, term), h('dd', {}, String(value))]),
  );
}

export function saveFile(blob, name) {
  const link = h('a', { href: URL.createObjectURL(blob), download: name });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 2000);
}

export const storage = {
  get(key) {
    try {
      return localStorage.getItem(key);
    } catch {
      return null; // blocked by the browser's privacy settings
    }
  },
  set(key, value) {
    try {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
      return true;
    } catch {
      return false;
    }
  },
};
