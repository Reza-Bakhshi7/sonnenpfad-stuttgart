// Three tree models: broadleaf with leaves, broadleaf in winter, conifer. A model is one unit
// high (y points up) with a crown radius of 1/3. It is photographed once from eight directions;
// the map then shows these pictures, because 100,000 real models would be far too slow.
import {
  BufferGeometry,
  CanvasTexture,
  DoubleSide,
  Float32BufferAttribute,
  GLSL3,
  LinearMipmapLinearFilter,
  Mesh,
  OrthographicCamera,
  Scene,
  ShaderMaterial,
  WebGLRenderTarget,
} from 'three';

const PICTURE = 256; // pixels per picture
const ELEVATIONS = [0, 0.45, 0.95, Math.PI / 2]; // the rows in tree.vert.glsl
const TURNS = [0.3, 2.1];
const GOLDEN_ANGLE = 2.39996;
const [BROADLEAF, BARE, CONIFER] = [0, 1, 2];
const WOOD = -1;

// The same trees on every device
function randomFrom(seed) {
  let value = seed;
  return () => (value = (value * 16807) % 2147483647) / 2147483647;
}

// Three sprays side by side: leaves, bare twigs, needles. Red is brightness, blue marks wood.
function sprayTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size * 3;
  canvas.height = size;
  const context = canvas.getContext('2d');
  const random = randomFrom(77);
  const cell = (index, draw) => {
    context.save();
    context.beginPath();
    context.rect(index * size, 0, size, size);
    context.clip();
    context.translate(index * size, 0);
    context.lineCap = 'round';
    draw();
    context.restore();
  };

  cell(BROADLEAF, () => {
    for (let i = 0; i < 150; i++) {
      const angle = random() * 7;
      const distance = Math.sqrt(random()) * 98;
      const brightness = 110 + random() * 145;
      context.save();
      context.translate(128 + Math.cos(angle) * distance, 128 + Math.sin(angle) * distance);
      context.rotate(random() * 7);
      context.fillStyle = `rgb(${brightness}, ${brightness}, 0)`;
      context.beginPath();
      context.ellipse(0, 0, 15 + random() * 8, 7 + random() * 4, 0, 0, 7);
      context.fill();
      context.restore();
    }
  });

  const twig = (x, y, angle, length, width, forks) => {
    const [endX, endY] = [x + Math.cos(angle) * length, y + Math.sin(angle) * length];
    context.strokeStyle = `rgb(${130 + random() * 60}, ${130 + random() * 60}, 255)`;
    context.lineWidth = width;
    context.beginPath();
    context.moveTo(x, y);
    context.lineTo(endX, endY);
    context.stroke();
    for (let i = 0; forks && i < 3; i++) {
      const along = 0.45 + 0.28 * i;
      twig(
        x + (endX - x) * along,
        y + (endY - y) * along,
        angle + (random() - 0.5) * 1.7,
        length * (0.55 + random() * 0.2),
        Math.max(1.1, width * 0.66),
        forks - 1,
      );
    }
  };
  cell(BARE, () => {
    for (const turn of [-0.5, 0, 0.5]) twig(128, 250, -Math.PI / 2 + turn, 92, 4, 4);
  });

  cell(CONIFER, () => {
    context.lineWidth = 6;
    for (let i = 0; i < 46; i++) {
      const down = i / 46;
      const y = 12 + down * 232;
      const reach = 12 + down * 108;
      for (const side of [-1, 1]) {
        const brightness = 95 + random() * 130;
        context.strokeStyle = `rgb(${brightness}, ${brightness}, 0)`;
        context.beginPath();
        context.moveTo(128, y - 12);
        context.lineTo(128 + side * reach * (0.8 + random() * 0.2), y + reach * 0.34);
        context.stroke();
      }
    }
  });

  const texture = new CanvasTexture(canvas);
  texture.minFilter = LinearMipmapLinearFilter;
  texture.anisotropy = 4;
  return texture;
}

const add = (a, b, factor = 1) => a.map((value, i) => value + b[i] * factor);
const crossProduct = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const normalize = (a) => a.map((value) => value / (Math.hypot(...a) || 1));

function treeGeometry(kind) {
  const random = randomFrom(kind === CONIFER ? 9 : 5);
  const [positions, normals, sprays, index] = [[], [], [], []];
  const vertex = (position, normal, light, u, v, wood) => {
    positions.push(...position);
    normals.push(...normal, light);
    sprays.push(u, v, wood);
  };

  // A card with one spray, spanned by two half axes
  function card(centre, right, up, normal, light) {
    const first = positions.length / 3;
    const corners = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ];
    for (const [a, b] of corners)
      vertex(
        add(add(centre, right, a), up, b),
        normal,
        light,
        (kind + (a + 1) / 2) / 3,
        (b + 1) / 2,
        kind === BARE ? 1 : 0,
      );
    index.push(first, first + 1, first + 2, first, first + 2, first + 3);
  }

  function branch(from, to, thick, thin) {
    const first = positions.length / 3;
    const sides = 6;
    const direction = normalize(add(to, from, -1));
    const u = normalize(Math.abs(direction[1]) < 0.9 ? [direction[2], 0, -direction[0]] : [1, 0, 0]);
    const v = crossProduct(direction, u);
    for (let i = 0; i <= sides; i++) {
      const angle = (i / sides) * 2 * Math.PI;
      const normal = add(
        u.map((value) => value * Math.cos(angle)),
        v,
        Math.sin(angle),
      );
      vertex(add(from, normal, thick), normal, 0.8, WOOD, 0, 1);
      vertex(add(to, normal, thin), normal, 0.8, WOOD, 0, 1);
    }
    for (let i = 0; i < sides; i++) {
      const a = first + i * 2;
      index.push(a, a + 1, a + 3, a, a + 3, a + 2);
    }
  }

  if (kind === CONIFER) {
    branch([0, 0, 0], [0, 0.9, 0], 0.022, 0.006);
    const count = 62;
    for (let i = 0; i < count; i++) {
      const t = i / count;
      const radius = 0.3 * (1 - t) + 0.025;
      const [x, z] = [Math.cos(i * GOLDEN_ANGLE), Math.sin(i * GOLDEN_ANGLE)];
      const size = radius * 0.62;
      card(
        [x * radius * 0.55, 0.12 + t * 0.84 - radius * 0.16, z * radius * 0.55],
        [-z * size * 0.62, 0, x * size * 0.62],
        [-x * size, size * 0.5, -z * size],
        [x * 0.8, 0.55, z * 0.8],
        0.45 + 0.55 * t,
      );
    }
  } else {
    branch([0, 0, 0], [0.008, 0.34, 0], 0.026, 0.018);
    branch([0.008, 0.34, 0], [0, 0.62, 0.01], 0.018, 0.009);
    for (let i = 0; i < 9; i++) {
      const angle = i * GOLDEN_ANGLE;
      const height = 0.28 + i * 0.035;
      const length = 0.17 + 0.07 * random();
      const tip = [Math.cos(angle) * length, height + 0.13 + 0.08 * random(), Math.sin(angle) * length];
      branch([0, height, 0], tip, 0.01, 0.004);
    }
    // Sprays fill an egg-shaped crown, denser towards the outside.
    const count = kind === BARE ? 38 : 92;
    for (let i = 0; i < count; i++) {
      const y = 1 - (2 * (i + 0.5)) / count;
      const angle = i * GOLDEN_ANGLE;
      const ring = Math.sqrt(1 - y * y);
      const outward = [ring * Math.cos(angle), y, ring * Math.sin(angle)];
      const depth = 0.58 + 0.42 * random() ** 0.6;
      const lump = 1 + 0.16 * Math.sin(angle * 3 + y * 5) * ring;
      const centre = [
        outward[0] * 0.27 * depth * lump,
        0.62 + y * 0.3 * depth * (y > 0 ? 1 : 0.86),
        outward[2] * 0.27 * depth * lump,
      ];
      const size = kind === BARE ? 0.125 : 0.095 + 0.035 * random();
      const turn = random() * 2 * Math.PI;
      const right = [Math.cos(turn) * size, 0, Math.sin(turn) * size];
      let up;
      if (kind === BARE)
        up = normalize([outward[0] * 0.55, 0.8 + y * 0.3, outward[2] * 0.55]).map((value) => value * size);
      else {
        const tilt = (random() - 0.5) * 2;
        up = [
          -Math.sin(turn) * Math.sin(tilt) * size,
          Math.cos(tilt) * size,
          Math.cos(turn) * Math.sin(tilt) * size,
        ];
      }
      const light = 0.38 + 0.62 * Math.min(1, depth * (0.62 + 0.19 * (y + 1)) * 1.12);
      card(centre, right, up, [outward[0], y * 0.9 + 0.25, outward[2]], light);
    }
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('direction', new Float32BufferAttribute(normals, 4));
  geometry.setAttribute('spray', new Float32BufferAttribute(sprays, 3));
  geometry.setIndex(index);
  return geometry;
}

const vertexShader = `
in vec4 direction; // normal, light inside the crown
in vec3 spray;
out vec3 vNormal;
out float vLight;
out vec3 vSpray;
void main() {
  vNormal = mat3(viewMatrix) * direction.xyz;
  vLight = direction.w;
  vSpray = spray;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}`;

const fragmentShader = `
in vec3 vNormal;
in float vLight;
in vec3 vSpray;
uniform sampler2D sprays;
layout(location = 0) out vec4 normals;
layout(location = 1) out vec4 shading;
void main() {
  float brightness = 0.75;
  if (vSpray.x >= 0.0) {
    vec4 pixel = texture(sprays, vSpray.xy);
    if (pixel.a < 0.42) discard;
    brightness = pixel.r / pixel.a;
  }
  normals = vec4(normalize(vNormal) * 0.5 + 0.5, 1.0);
  shading = vec4(vLight * (0.55 + 0.6 * brightness), vSpray.z, 0.0, 1.0);
}`;

// Returns two textures, 8 columns (4 heights, 2 turns) x 3 rows (kinds).
export function photographTrees(renderer) {
  const columns = ELEVATIONS.length * TURNS.length;
  const target = new WebGLRenderTarget(PICTURE * columns, PICTURE * 3, {
    count: 2,
    generateMipmaps: true,
    minFilter: LinearMipmapLinearFilter,
  });
  const sprays = sprayTexture();
  const material = new ShaderMaterial({
    glslVersion: GLSL3,
    side: DoubleSide,
    uniforms: { sprays: { value: sprays } },
    vertexShader,
    fragmentShader,
  });
  const scene = new Scene();
  const camera = new OrthographicCamera(-0.55, 0.55, 0.55, -0.55, 0.01, 6);

  target.scissorTest = true;
  renderer.setClearColor(0, 0);
  for (const kind of [BROADLEAF, BARE, CONIFER]) {
    const mesh = new Mesh(treeGeometry(kind), material);
    mesh.frustumCulled = false;
    scene.add(mesh);
    TURNS.forEach((turn, t) =>
      ELEVATIONS.forEach((elevation, row) => {
        const flat = Math.cos(elevation) * 3;
        camera.position.set(Math.sin(turn) * flat, 0.5 + Math.sin(elevation) * 3, Math.cos(turn) * flat);
        const fromAbove = elevation > 1.5;
        camera.up.set(fromAbove ? -Math.sin(turn) : 0, fromAbove ? 0 : 1, fromAbove ? -Math.cos(turn) : 0);
        camera.lookAt(0, 0.5, 0);
        target.viewport.set((t * ELEVATIONS.length + row) * PICTURE, kind * PICTURE, PICTURE, PICTURE);
        target.scissor.copy(target.viewport);
        renderer.setRenderTarget(target);
        renderer.clear();
        renderer.render(scene, camera);
      }),
    );
    scene.remove(mesh);
    mesh.geometry.dispose();
  }
  renderer.setRenderTarget(null);
  material.dispose();
  sprays.dispose();
  return { normals: target.textures[0], shading: target.textures[1], dispose: () => target.dispose() };
}
