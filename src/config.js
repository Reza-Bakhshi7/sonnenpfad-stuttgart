// Addresses of the services the map talks to. The Content-Security-Policy in
// public/_headers has to list the same hosts.
export const ROUTING_API = 'https://138.2.184.1/profile-v2/';
export const PLACE_SEARCH_API = 'https://photon.komoot.io/api/';

export const PRODUCTION_HOSTS = [
  'sonnenpfad-stuttgart.de',
  'www.sonnenpfad-stuttgart.de',
  'sonnenpfad-stuttgart.mohammadreza-bakhshi.workers.dev',
];

export const REPOSITORY = 'https://github.com/Reza-Bakhshi7/sonnenpfad-stuttgart';

// Zoomed out, all of Baden-Württemberg fits on a phone screen.
export const MAP_BOUNDS = [
  [6.6, 47.0],
  [11.4, 50.3],
];
export const MIN_ZOOM = 6;
export const MIN_ZOOM_3D = 12;

// Below this solar altitude shadows are longer than the model can handle.
export const LOW_SUN = 2;
