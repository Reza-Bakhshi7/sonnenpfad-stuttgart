// Colours of sun and sky for the time on the slider, and the shadow map.
import {
  Camera,
  DataTexture,
  DepthTexture,
  DoubleSide,
  GLSL3,
  LessEqualCompare,
  LinearFilter,
  Matrix4,
  OrthographicCamera,
  ShaderMaterial,
  UnsignedIntType,
  Vector3,
  Vector4,
  WebGLRenderTarget,
} from 'three';
import light from './light.glsl?raw';

const SHADOW_MAP_SIZE = 2048;
const SHADOW_DEPTH = 1200; // metres in front of and behind the centre

// Shared by all materials; three.js reads the values anew for every frame.
export const uniforms = {
  eye: { value: new Vector3() },
  sunDirection: { value: new Vector3(0, 0, 1) },
  sunColor: { value: new Vector3() },
  skyColor: { value: new Vector3() },
  horizonColor: { value: new Vector3() },
  shadowMap: { value: null },
  shadowMatrix: { value: new Matrix4() },
  shadowTexel: { value: 1 },
  shadowStrength: { value: 0 },
  houseColors: { value: new DataTexture(new Uint8Array(4), 1, 1) }, // seen from above
  houseColorArea: { value: new Vector4(0, 0, 1, 1) }, // west, south, width, height in metres
};

// colours: { pixels, width, height, cell, origin }, or null for the natural look
export function setHouseColors(colors) {
  uniforms.houseColors.value.dispose();
  const { pixels, width, height, cell, origin } = colors ?? {
    pixels: new Uint8Array(4),
    width: 1,
    height: 1,
    cell: 1,
    origin: [0, 0],
  };
  const texture = new DataTexture(pixels, width, height);
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  uniforms.houseColors.value = texture;
  uniforms.houseColorArea.value.set(...origin, width * cell, height * cell);
}

// One material for the picture and one for the shadow map from the same shaders.
export function createMaterial(vertex, fragment, own = {}, { cutOut = false, ...options } = {}) {
  const make = (defines, fragmentShader) => {
    const material = new ShaderMaterial({
      glslVersion: GLSL3,
      defines,
      vertexShader: `${light}\n${vertex}`,
      fragmentShader: `${light}\nout vec4 fragColor;\n${fragmentShader}`,
      ...options,
    });
    material.uniforms = { ...uniforms, ...own }; // the shared objects themselves, not copies
    return material;
  };
  const material = make({}, fragment);
  const depth = make({ SHADOW: 1 }, cutOut ? fragment : 'void main() { fragColor = vec4(1.0); }');
  depth.side = DoubleSide;
  depth.polygonOffset = true;
  depth.polygonOffsetFactor = 1.5;
  depth.polygonOffsetUnits = 2;
  material.userData.depth = depth;
  return material;
}

const mix = (from, to, t) => from.map((value, i) => value + (to[i] - value) * t);
const ramp = (from, to, value) => {
  const t = Math.max(0, Math.min(1, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

// sun: { altitude, azimuth } in degrees; directSun: 0 (overcast) to 1 (clear)
export function setLight({ altitude, azimuth }, directSun = 1) {
  const height = (altitude * Math.PI) / 180;
  const direction = (azimuth * Math.PI) / 180;
  uniforms.sunDirection.value.set(
    Math.sin(direction) * Math.cos(height),
    Math.cos(direction) * Math.cos(height),
    Math.sin(height),
  );
  const day = ramp(-6, 8, altitude);
  const clear = 0.35 + 0.65 * directSun;
  const warm = mix([1, 0.52, 0.24], [1, 0.95, 0.87], ramp(0, 28, altitude));
  uniforms.sunColor.value.fromArray(warm.map((c) => c * 2.6 * ramp(-1, 10, altitude) * clear));
  // The background map stays bright at night, so the city only turns bluish, not black.
  uniforms.skyColor.value.fromArray(mix([0.5, 0.57, 0.72], [0.5, 0.64, 0.92], day));
  uniforms.horizonColor.value.fromArray(mix([0.55, 0.6, 0.69], [0.62, 0.68, 0.76], day));
}

export class ShadowMap {
  constructor(renderer) {
    this.renderer = renderer;
    this.target = new WebGLRenderTarget(SHADOW_MAP_SIZE, SHADOW_MAP_SIZE);
    const depth = new DepthTexture(SHADOW_MAP_SIZE, SHADOW_MAP_SIZE, UnsignedIntType);
    depth.compareFunction = LessEqualCompare;
    depth.minFilter = depth.magFilter = LinearFilter;
    this.target.depthTexture = depth;
    this.sunCamera = new OrthographicCamera();
    this.drawn = '';
  }

  // Draws again only when sun, area or the loaded city have changed.
  update(scene, centre, radius, version) {
    const sun = uniforms.sunDirection.value;
    uniforms.shadowStrength.value = ramp(0.01, 0.08, sun.z);
    if (sun.z <= 0.01) {
      // Nothing to draw at night, but without a depth texture the GPU refuses every house.
      this.renderer.initRenderTarget(this.target);
      uniforms.shadowMap.value = this.target.depthTexture;
      return;
    }
    const step = radius / 4;
    const [x, y] = [Math.round(centre.x / step) * step, Math.round(centre.y / step) * step];
    const key = [x, y, radius, version, ...sun.toArray().map((value) => value.toFixed(4))].join();
    if (key === this.drawn) return;
    this.drawn = key;

    const camera = this.sunCamera;
    camera.left = camera.bottom = -radius;
    camera.right = camera.top = radius;
    camera.near = 1;
    camera.far = SHADOW_DEPTH * 2;
    camera.up.set(0, sun.z > 0.95 ? 1 : 0, sun.z > 0.95 ? 0 : 1);
    camera.position.set(x, y, centre.z).addScaledVector(sun, SHADOW_DEPTH);
    camera.lookAt(x, y, centre.z);
    camera.updateMatrixWorld();
    camera.updateProjectionMatrix();

    // The city shaders expect one matrix from scene to picture, as the map delivers it.
    const combined = new Camera();
    combined.projectionMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    uniforms.shadowMap.value = null;
    this.drawDepth(scene, combined);
    uniforms.shadowMap.value = this.target.depthTexture;
    uniforms.shadowTexel.value = (radius * 2) / SHADOW_MAP_SIZE;
    uniforms.shadowMatrix.value
      .makeScale(0.5, 0.5, 0.5)
      .setPosition(0.5, 0.5, 0.5)
      .multiply(combined.projectionMatrix);
  }

  drawDepth(scene, camera) {
    const { renderer } = this;
    const swapped = [];
    scene.traverseVisible((mesh) => {
      if (!mesh.isMesh) return;
      swapped.push([mesh, mesh.material]);
      mesh.material = mesh.material.userData.depth;
    });
    renderer.autoClear = true;
    renderer.setRenderTarget(this.target);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    renderer.autoClear = false;
    for (const [mesh, material] of swapped) mesh.material = material;
  }

  dispose() {
    this.target.dispose();
  }
}
