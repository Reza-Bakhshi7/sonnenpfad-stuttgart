// language   the interface language changed
// mode       route planning <-> explore
// time       date or time of day changed, state.sun is up to date
// forecast   weather for the selected time changed
// waypoints  start or destination changed
// route      a route was calculated or removed; { error } if there is none
// view       flat map <-> 3D
// basemap    another background was chosen
// theme      another line theme was chosen
// places     other kinds of places were chosen
// analysis   districts or filters changed, or their data arrived
// report     the city report was opened, closed or turned to another page
// houses     the city report colours the houses of the 3D view; without a value it stops
// legend     the figures of the legend changed
// navigation started or stopped
const bus = new EventTarget();

// Without a detail the browser reports null, which would bypass default parameters.
export const on = (type, listener) =>
  bus.addEventListener(type, ({ detail }) => listener(detail ?? undefined));
export const emit = (type, detail) => bus.dispatchEvent(new CustomEvent(type, { detail }));
