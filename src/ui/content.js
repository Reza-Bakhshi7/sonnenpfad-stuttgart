// Small helpers for the texts of the guide and the about page.
import { h, icon } from '../lib/dom.js';

// "Tap {pick} next to the field" with { pick: button('map-pin') } and links as [text](url).
export function richText(text, parts = {}) {
  return text.split(/(\{\w+\}|\[[^\]]+\]\([^)]+\))/).map((piece) => {
    const placeholder = /^\{(\w+)\}$/.exec(piece);
    if (placeholder) return parts[placeholder[1]] ?? piece;
    const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(piece);
    if (!link) return piece;
    const [, label, href] = link;
    const external = href.startsWith('http');
    return h('a', { href, target: external && '_blank', rel: external && 'noopener' }, label);
  });
}

export const paragraph = (text, parts) => h('p', {}, richText(text, parts));

// The way a button looks in the app, for use inside a sentence.
export const button = (name) => h('span', { class: 'key' }, icon(name));
export const textButton = (text) => h('span', { class: 'key' }, text);
export const dot = (color) => h('span', { class: 'dot', vars: { '--color': color } });
