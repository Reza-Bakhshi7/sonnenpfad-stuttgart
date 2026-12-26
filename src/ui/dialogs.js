import { $ } from '../lib/dom.js';
import { on } from '../lib/events.js';
import { aboutContent } from './about.js';
import { guideContent } from './guide.js';

const DIALOGS = { guide: guideContent, about: aboutContent };

export function setUpDialogs() {
  for (const [name, content] of Object.entries(DIALOGS)) {
    const dialog = $(`${name}-dialog`);
    const fill = () => $(`${name}-content`).replaceChildren(...content());
    $(`open-${name}`).onclick = () => {
      fill();
      dialog.showModal();
      dialog.scrollTop = 0;
    };
    dialog.querySelector('.dialog-close').onclick = () => dialog.close();
    // A click on the dimmed page next to the dialog closes it. (An `onclick` that returns false would block the links.)
    dialog.onclick = ({ target }) => {
      if (target === dialog) dialog.close();
    };
    on('language', () => dialog.open && fill());
  }
}
