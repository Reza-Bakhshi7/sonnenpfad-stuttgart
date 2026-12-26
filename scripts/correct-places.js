// In the atlas of 15 September 2026 some columns of the places hold the value of a neighbouring
// OpenStreetMap tag: "traffic_signals_sound" for example says whether there is a button. Compared
// with OpenStreetMap on 26 December 2026. The pipeline copies the columns as they are, this puts
// the values under the right name.
// shortcut: made for this version of the atlas, remove it once the atlas itself is corrected.
const YES_NO = { yes: 1, no: 2 };

export function correctPlace(kind, place) {
  if (kind === 1) {
    const { is: type, mk: island, a: button, v: sound, kh: vibration, ...rest } = place;
    const crossing = { ...rest, ty: type, is: island, b: button, a: sound, v: YES_NO[vibration] ?? 0 };
    return { ...crossing, q: crossingQuality(crossing) };
  }
  if (kind === 7 || kind === 8) {
    const { cr: height, ...rest } = place;
    delete rest.is; // tactile paving once more
    delete rest.kh; // kind of kerb once more
    return height ? { ...rest, kh: Math.round(Number.parseFloat(height) * 100) } : rest;
  }
  if (kind === 10) {
    const { cv: surface, ...rest } = place;
    delete rest.sf; // wheelchair once more
    return surface ? { ...rest, sf: surface } : rest;
  }
  if (kind === 6) {
    const rest = { ...place };
    delete rest.op; // kind of entrance
    return rest;
  }
  return place;
}

// Index of CROSSING_QUALITY in src/explore/places.js: aids for blind people that exist
function crossingQuality({ a, v, t }) {
  const aids = [a, v, t];
  const found = aids.filter((value) => value === 1).length;
  if (found) return Math.min(found, 2) + 1;
  return aids.every((value) => value === 2) ? 1 : 0;
}
