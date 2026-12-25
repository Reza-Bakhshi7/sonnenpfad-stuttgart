import { $ } from '../lib/dom.js';

let timer = 0;

export function showToast(text, { lasting = false } = {}) {
  clearTimeout(timer);
  $('toast-text').textContent = text;
  $('toast').hidden = false;
  if (!lasting) timer = setTimeout(hideToast, 5000);
}

export function hideToast() {
  clearTimeout(timer);
  $('toast').hidden = true;
}
