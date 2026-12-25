// The stretches of the route behind buildings and trees shine through as a pale band.
import {
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  GreaterDepth,
  Mesh,
  MeshBasicMaterial,
} from 'three';

const ABOVE_GROUND = 1.5; // metres; where nothing hides it, the band stays in front and is not drawn

export function createHiddenRoute() {
  const material = new MeshBasicMaterial({
    color: '#1a73e8',
    transparent: true,
    opacity: 0.38,
    depthFunc: GreaterDepth,
    depthWrite: false,
    side: DoubleSide,
  });
  const mesh = new Mesh(new BufferGeometry(), material);
  mesh.frustumCulled = false;
  mesh.visible = false;
  return mesh;
}

// points: [x, y, ground] in the scene, width in metres
export function updateHiddenRoute(mesh, points, width) {
  mesh.visible = points.length > 1;
  if (!mesh.visible) return;
  const position = points.flatMap(([x, y, ground], i) => {
    const [before, after] = [points[Math.max(0, i - 1)], points[Math.min(points.length - 1, i + 1)]];
    const [dx, dy] = [after[0] - before[0], after[1] - before[1]];
    const half = width / 2 / (Math.hypot(dx, dy) || 1);
    const z = ground + ABOVE_GROUND;
    return [x - dy * half, y + dx * half, z, x + dy * half, y - dx * half, z];
  });
  const index = points.slice(1).flatMap((_, i) => [0, 1, 2, 2, 1, 3].map((corner) => 2 * i + corner));
  mesh.geometry.dispose();
  mesh.geometry = new BufferGeometry();
  mesh.geometry.setAttribute('position', new Float32BufferAttribute(position, 3));
  mesh.geometry.setIndex(index);
}
