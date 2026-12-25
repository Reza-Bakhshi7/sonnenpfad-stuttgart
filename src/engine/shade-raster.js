import { LOW_SUN } from '../config.js';

const SHADOW = '#24364f';

// Paints the shadows of buildings and trees. project(x, y) turns local metres into pixels.
export function drawShadows(context, { buildings, trees }, sun, leaves, project) {
  context.clearRect(0, 0, context.canvas.width, context.canvas.height);
  if (sun.altitude <= LOW_SUN) return;
  const azimuth = (sun.azimuth * Math.PI) / 180;
  const altitude = (sun.altitude * Math.PI) / 180;
  const east = -Math.sin(azimuth) / Math.tan(altitude);
  const north = -Math.cos(azimuth) / Math.tan(altitude);
  context.fillStyle = SHADOW;

  const polygon = (points) => {
    points.forEach((point, i) => (i ? context.lineTo(...point) : context.moveTo(...point)));
    context.closePath();
  };

  for (const { r: rings, h: height } of buildings) {
    const dx = east * height;
    const dy = north * height;
    context.beginPath();
    for (const ring of rings) polygon(ring.map(([x, y]) => project(x + dx, y + dy)));
    context.fill('evenodd');
    for (const ring of rings)
      for (let i = 1; i < ring.length; i++) {
        const [ax, ay] = ring[i - 1];
        const [bx, by] = ring[i];
        context.beginPath();
        polygon([project(ax, ay), project(bx, by), project(bx + dx, by + dy), project(ax + dx, ay + dy)]);
        context.fill();
      }
  }

  for (const tree of trees) {
    if (!leaves && !tree.evergreen) continue;
    const centre = Math.max(tree.r, tree.h - tree.r);
    const [x, y] = [tree.p[0] + east * centre, tree.p[1] + north * centre];
    const long = tree.r / Math.sin(altitude);
    context.beginPath();
    polygon(
      Array.from({ length: 32 }, (_, i) => {
        const along = long * Math.cos((i * Math.PI) / 16);
        const across = tree.r * Math.sin((i * Math.PI) / 16);
        return project(
          x + along * Math.sin(azimuth) + across * Math.cos(azimuth),
          y + along * Math.cos(azimuth) - across * Math.sin(azimuth),
        );
      }),
    );
    context.fill();
    // The trunk connects the shadow with the tree.
    const [side, front] = [Math.cos(azimuth) * 0.25, -Math.sin(azimuth) * 0.25];
    const [footX, footY] = tree.p;
    context.beginPath();
    polygon([
      project(footX - side, footY - front),
      project(footX + side, footY + front),
      project(x + side, y + front),
      project(x - side, y - front),
    ]);
    context.fill();
  }

  // The picture shows shade on the ground, not on the roofs.
  context.globalCompositeOperation = 'destination-out';
  for (const { r: rings } of buildings) {
    context.beginPath();
    for (const ring of rings) polygon(ring.map(([x, y]) => project(x, y)));
    context.fill('evenodd');
  }
  context.globalCompositeOperation = 'source-over';
}

// Clouds soften the shadows on the map: 0.22 under a closed cover, 0.38 in full sun.
export function shadowOpacity(altitude, directSun = 1) {
  if (!Number.isFinite(altitude) || altitude <= LOW_SUN) return 0;
  return 0.22 + 0.16 * Math.max(0, Math.min(1, directSun));
}
