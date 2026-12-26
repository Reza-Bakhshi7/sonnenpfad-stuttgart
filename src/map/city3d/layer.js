// The city in 3D as a layer of the map, drawn with three.js. From far away every building is a
// simple block. Near the centre of the map the official building model takes over, with walls
// drawn by facade.frag.glsl, the aerial photo on the roofs, and every tree.
import {
  BufferAttribute,
  BufferGeometry,
  Camera,
  CustomBlending,
  DoubleSide,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  LinearMipmapLinearFilter,
  Matrix4,
  Mesh,
  OneFactor,
  Scene,
  Sphere,
  SRGBColorSpace,
  Texture,
  Vector3,
  Vector4,
  WebGLRenderer,
  ZeroFactor,
} from 'three';
import facadeFragment from './facade.frag.glsl?raw';
import facadeVertex from './facade.vert.glsl?raw';
import { createFrame } from './frame.js';
import { createHiddenRoute, updateHiddenRoute } from './hidden-route.js';
import { createMaterial, setHouseColors, setLight, ShadowMap, uniforms } from './light.js';
import overviewFragment from './overview.frag.glsl?raw';
import overviewVertex from './overview.vert.glsl?raw';
import { photographTrees } from './tree-model.js';
import treeFragment from './tree.frag.glsl?raw';
import treeVertex from './tree.vert.glsl?raw';

const TILE = 1000; // metres
const QUARTER = TILE / 2;
const ROOF_PHOTO = { margin: 12, size: QUARTER + 24 };
const MAX_LOADING = 6;

// From which zoom level and up to which distance from the map centre (metres) something is drawn
const DETAIL = {
  buildings: { zoom: 14.2, radius: 1800 },
  roofs: { zoom: 15.4, radius: 650 },
  trees: { zoom: 13.8, radius: 2400 },
};
const RETRY = 5000; // milliseconds after a failed request
const KEEP = 1.4; // times the radius before it is removed again

export class CityLayer {
  id = 'city-3d';
  type = 'custom';
  renderingMode = '3d';

  constructor({ origin, toLngLat, tiles }) {
    this.tileKeys = tiles;
    this.toLngLat = toLngLat;
    this.frame = createFrame(origin, toLngLat);
    this.scene = new Scene();
    this.overlay = new Scene();
    this.hiddenRoute = createHiddenRoute();
    this.overlay.add(this.hiddenRoute);
    this.route = [];
    this.camera = new Camera();
    this.visible = false;
    this.view = null;
    this.version = 0; // changes with every loaded piece, so that the shadows are drawn again
    this.loaded = new Map(); // 'buildings/3_1' -> { remove }
    this.loading = new Set();
    this.blocks = new Map(); // simple blocks per tile
    this.roofPhotos = new Map();
    this.tree = {
      leaves: { value: 1 },
      autumn: { value: 0 },
      normals: { value: null },
      shading: { value: null },
    };
    this.startWorker();
  }

  startWorker() {
    const waiting = new Map();
    let lastId = 0;
    this.worker = new Worker(new URL('../../workers/city3d-worker.js', import.meta.url), { type: 'module' });
    this.worker.onmessage = ({ data: { id, result, error } }) => {
      const { resolve, reject } = waiting.get(id);
      waiting.delete(id);
      if (error) reject(new Error(error));
      else resolve(result);
    };
    this.request = (task, argument) =>
      new Promise((resolve, reject) => {
        waiting.set(++lastId, { resolve, reject });
        this.worker.postMessage({ id: lastId, task, argument });
      });
  }

  onAdd(map, gl) {
    this.map = map;
    this.renderer = new WebGLRenderer({ canvas: map.getCanvas(), context: gl, antialias: true });
    this.renderer.autoClear = false;
    this.shadows = new ShadowMap(this.renderer);
    this.loadOverview();
  }

  loadOverview() {
    this.request('overview').then(
      (data) => this.addOverview(data),
      (error) => {
        console.warn('3D city:', error);
        setTimeout(() => this.loadOverview(), RETRY);
      },
    );
  }

  // Called by the map before its own picture: the place to draw into textures.
  prerender() {
    if (!this.visible || !this.view) return;
    this.renderer.resetState();
    if (!this.tree.normals.value) {
      const pictures = photographTrees(this.renderer);
      this.tree.normals.value = pictures.normals;
      this.tree.shading.value = pictures.shading;
    }
    const { centre, zoom, ground } = this.view;
    const [x, y] = this.frame.toScene(centre);
    const radius = Math.min(2800, Math.max(300, 800 * 2 ** (16 - Math.round(zoom))));
    this.shadows.update(this.scene, new Vector3(x, y, ground), radius, this.version);
    this.renderer.resetState();
  }

  render(gl, { defaultProjectionData }) {
    if (!this.visible || !this.view) return;
    const { projectionMatrix } = this.camera;
    projectionMatrix
      .fromArray(defaultProjectionData.mainMatrix)
      .multiply(this.frame.toMercator(this.map.getCenter().lat));
    // The camera is the only point that the projection sends to (0, 0, z, 0).
    const eye = new Vector4(0, 0, 1, 0).applyMatrix4(new Matrix4().copy(projectionMatrix).invert());
    uniforms.eye.value.set(eye.x / eye.w, eye.y / eye.w, eye.z / eye.w);
    this.renderer.resetState();
    this.renderer.render(this.scene, this.camera);
    this.renderer.render(this.overlay, this.camera);
    this.renderer.resetState();
  }

  changed() {
    this.version++;
    this.map.triggerRepaint();
  }

  setVisible(visible) {
    this.visible = visible;
    this.map.triggerRepaint();
  }

  // month: 1–12. Broadleaf trees are bare from November to March, like in the shade model.
  setTime(sun, directSun, month) {
    setLight(sun, directSun);
    this.tree.leaves.value = month >= 4 && month <= 10 ? 1 : 0;
    this.tree.autumn.value = month === 10 ? 0.8 : 0;
    this.changed();
  }

  // See light.js
  setHouseColors(colors) {
    setHouseColors(colors);
    this.map.triggerRepaint();
  }

  // centre in local metres, ground: height there in metres above sea level
  setView(centre, zoom, ground) {
    this.view = { centre, zoom, ground };
    for (const { mesh, count, withoutSmallWalls } of this.blocks.values())
      mesh.geometry.drawRange.count = zoom < 13.2 ? withoutSmallWalls : count;
    this.showRoute();
    this.loadNearby();
  }

  // coords in local metres
  setRoute(coords) {
    this.route = coords;
    if (this.view) this.showRoute();
  }

  showRoute() {
    const { zoom, ground } = this.view;
    const points = this.route.map((point) => [
      ...this.frame.toScene(point),
      this.map.queryTerrainElevation(this.toLngLat(point)) ?? ground,
    ]);
    const metresPerPixel = (this.frame.earthAt(this.map.getCenter().lat) / 512) * 2 ** -zoom;
    updateHiddenRoute(this.hiddenRoute, points, 7 * metresPerPixel);
    this.map.triggerRepaint();
  }

  loadNearby() {
    const { centre, zoom } = this.view;
    const wanted = [];
    for (const [kind, { zoom: from, radius }] of Object.entries(DETAIL)) {
      const size = kind === 'roofs' ? QUARTER : TILE;
      for (const key of this.tileKeys)
        for (const [name, x, y] of kind === 'roofs' ? quarters(key) : [[key, ...corner(key)]]) {
          const id = `${kind}/${name}`;
          const distance = distanceToSquare(centre, x, y, size);
          if (zoom >= from && distance < radius) wanted.push({ kind, name, id, distance });
          else if (this.loaded.has(id) && (zoom < from - 0.4 || distance > radius * KEEP)) this.remove(id);
        }
    }
    wanted.sort((a, b) => a.distance - b.distance);
    for (const piece of wanted) {
      if (this.loading.size >= MAX_LOADING) return;
      if (!this.loaded.has(piece.id) && !this.loading.has(piece.id)) this.load(piece);
    }
  }

  async load({ kind, name, id }) {
    this.loading.add(id);
    const add = { buildings: this.addBuildings, roofs: this.addRoofPhoto, trees: this.addTrees }[kind];
    let data;
    try {
      data = await this.request(kind, name);
    } catch (error) {
      console.warn('3D city:', error);
      // Stays in `loading` until then, so that it is not asked for without a pause.
      setTimeout(() => {
        this.loading.delete(id);
        this.loadNearby();
      }, RETRY);
      return;
    }
    // A tile without buildings has no file; it counts as loaded and empty.
    const remove = data ? add.call(this, name, data) : () => {};
    this.loading.delete(id);
    this.loaded.set(id, remove);
    this.changed();
    this.loadNearby();
  }

  remove(id) {
    this.loaded.get(id)();
    this.loaded.delete(id);
    this.changed();
  }

  addMesh(geometry, material, matrix) {
    const mesh = new Mesh(geometry, material);
    mesh.matrixAutoUpdate = false;
    mesh.matrix.copy(matrix);
    this.scene.add(mesh);
    return mesh;
  }

  addOverview({ position, roof, normal, index, tiles }) {
    const material = createMaterial(overviewVertex, overviewFragment);
    const attributes = {
      position: new BufferAttribute(position, 3),
      roof: new BufferAttribute(roof, 4, true),
      direction: new BufferAttribute(normal, 4, true),
    };
    const indexAttribute = new BufferAttribute(index, 1);
    for (const { key, start, count, withoutSmallWalls, low, high } of tiles) {
      const [x, y] = corner(key);
      const geometry = createGeometry(attributes, indexAttribute, start, count);
      geometry.boundingSphere = boundingSphere(x, y, TILE, low, high);
      const matrix = this.frame.tileMatrix(x, y).multiply(new Matrix4().makeTranslation(-x, -y, 0));
      const mesh = this.addMesh(geometry, material, matrix);
      mesh.visible = !this.loaded.has(`buildings/${key}`);
      this.blocks.set(key, { mesh, count, withoutSmallWalls });
    }
    this.changed();
  }

  // The photo may arrive before or after the buildings, so both share this object.
  roofPhoto(quarter) {
    if (!this.roofPhotos.has(quarter))
      this.roofPhotos.set(quarter, { roofPhoto: { value: null }, roofPhotoArea: { value: new Vector3() } });
    return this.roofPhotos.get(quarter);
  }

  addBuildings(key, data) {
    const [x, y] = corner(key);
    const attributes = {
      corner: new BufferAttribute(data.corner, 4),
      wall: new BufferAttribute(data.wall, 4),
      roof: new BufferAttribute(data.roof, 4, true),
      direction: new BufferAttribute(data.normal, 4, true),
    };
    const index = new BufferAttribute(data.index, 1);
    const matrix = this.frame.tileMatrix(x, y);
    const meshes = data.quarters.map(({ quarter, start, count, low, high }) => {
      const geometry = createGeometry(attributes, index, start, count);
      const [west, south] = [(quarter % 2) * QUARTER, Math.floor(quarter / 2) * QUARTER];
      geometry.boundingSphere = boundingSphere(west, south, QUARTER, low, high);
      const material = createMaterial(facadeVertex, facadeFragment, {
        tileSeed: { value: x * 0.013 + y * 0.007 },
        ...this.roofPhoto(`${key}_${quarter}`),
      });
      return this.addMesh(geometry, material, matrix);
    });
    const block = this.blocks.get(key)?.mesh;
    if (block) block.visible = false;
    return () => {
      for (const mesh of meshes) this.removeMesh(mesh);
      if (this.blocks.has(key)) this.blocks.get(key).mesh.visible = true;
    };
  }

  removeMesh(mesh) {
    this.scene.remove(mesh);
    mesh.geometry.dispose();
    mesh.material.userData.depth.dispose();
    mesh.material.dispose();
  }

  addRoofPhoto(name, picture) {
    const { roofPhoto, roofPhotoArea } = this.roofPhoto(name);
    const texture = new Texture(picture);
    texture.colorSpace = SRGBColorSpace;
    texture.flipY = false;
    texture.minFilter = LinearMipmapLinearFilter;
    texture.anisotropy = 8;
    texture.needsUpdate = true;
    texture.onUpdate = () => picture.close();
    const quarter = Number(name.at(-1));
    const [west, south] = [(quarter % 2) * QUARTER, Math.floor(quarter / 2) * QUARTER];
    roofPhoto.value = texture;
    roofPhotoArea.value.set(west - ROOF_PHOTO.margin, south - ROOF_PHOTO.margin, ROOF_PHOTO.size);
    return () => {
      roofPhoto.value = null;
      roofPhotoArea.value.set(0, 0, 0);
      texture.dispose();
    };
  }

  addTrees(key, { count, place, look, colour, low, high }) {
    if (!count) return () => {};
    const [x, y] = corner(key);
    const geometry = new InstancedBufferGeometry();
    const square = new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]);
    geometry.setAttribute('position', new BufferAttribute(square, 3));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    geometry.setAttribute('place', new InstancedBufferAttribute(place, 4));
    geometry.setAttribute('look', new InstancedBufferAttribute(look, 4, true));
    geometry.setAttribute('leafColor', new InstancedBufferAttribute(colour, 3, true));
    geometry.instanceCount = count;
    geometry.boundingSphere = boundingSphere(0, 0, TILE, low, high);
    const { leaves, autumn, normals, shading } = this.tree;
    const material = createMaterial(
      treeVertex,
      treeFragment,
      { leaves, autumn, treeNormals: normals, treeShading: shading },
      { side: DoubleSide, cutOut: true, ...SOFT_EDGES },
    );
    const mesh = this.addMesh(geometry, material, this.frame.tileMatrix(x, y));
    return () => this.removeMesh(mesh);
  }
}

// The opacity only selects samples; the picture itself stays opaque.
const SOFT_EDGES = {
  alphaToCoverage: true,
  blending: CustomBlending,
  blendSrc: OneFactor,
  blendDst: ZeroFactor,
  blendSrcAlpha: ZeroFactor,
  blendDstAlpha: OneFactor,
};

const corner = (key) => key.split('_').map((part) => Number(part) * TILE);

function quarters(key) {
  const [x, y] = corner(key);
  return [0, 1, 2, 3].map((q) => [`${key}_${q}`, x + (q % 2) * QUARTER, y + Math.floor(q / 2) * QUARTER]);
}

function distanceToSquare([px, py], x, y, size) {
  return Math.hypot(Math.max(x - px, 0, px - x - size), Math.max(y - py, 0, py - y - size));
}

function createGeometry(attributes, index, start, count) {
  const geometry = new BufferGeometry();
  for (const [name, attribute] of Object.entries(attributes)) geometry.setAttribute(name, attribute);
  geometry.setIndex(index);
  geometry.setDrawRange(start, count);
  return geometry;
}

function boundingSphere(x, y, size, low, high) {
  const margin = 150; // buildings may reach beyond their tile
  const centre = new Vector3(x + size / 2, y + size / 2, (low + high) / 2);
  return new Sphere(centre, Math.hypot(size / 2 + margin, size / 2 + margin, (high - low) / 2));
}
