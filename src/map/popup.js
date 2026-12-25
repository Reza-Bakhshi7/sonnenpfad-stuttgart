import { Popup } from 'maplibre-gl';
import { map } from './map.js';

let open = null;

export function closePopup() {
  const popup = open;
  open = null;
  popup?.remove();
}

export function openPopup(lngLat, content, onClose = () => {}) {
  closePopup();
  const popup = new Popup({ maxWidth: '320px' }).setLngLat(lngLat).setDOMContent(content).addTo(map);
  popup.on('close', () => {
    if (open === popup) open = null;
    onClose();
  });
  open = popup;
  return popup;
}
