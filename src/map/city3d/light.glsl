// Shared by all materials of the 3D city: sun, sky, cast shadows, tone.
precision highp int;
precision highp sampler2DShadow;

uniform vec3 eye;
uniform vec3 sunDirection;
uniform vec3 sunColor;
uniform vec3 skyColor;
uniform vec3 horizonColor;
uniform sampler2DShadow shadowMap;
uniform mat4 shadowMatrix;
uniform float shadowTexel; // metres
uniform float shadowStrength;
uniform sampler2D houseColors;
uniform vec4 houseColorArea;

float random(float n) {
  return fract(sin(n * 91.3458) * 47453.5453);
}

float random(vec2 p) {
  p = fract(p * vec2(0.1031, 0.1030));
  p += dot(p, p.yx + 33.33);
  return fract((p.x + p.y) * p.x * 43.0);
}

float noise(vec2 p) {
  vec2 cell = floor(p);
  vec2 t = smoothstep(0.0, 1.0, p - cell);
  float south = mix(random(cell), random(cell + vec2(1, 0)), t.x);
  float north = mix(random(cell + vec2(0, 1)), random(cell + vec2(1, 1)), t.x);
  return mix(south, north, t.y);
}

// 1 in the sun, 0 in the shadow of a building or tree
float sunlight(vec3 position, vec3 normal) {
  if (sunDirection.z <= 0.0) return 0.0;
  vec3 p = (shadowMatrix * vec4(position + normal * shadowTexel * 1.6, 1.0)).xyz;
  vec2 fromCentre = abs(p.xy - 0.5) * 2.0;
  float inside = 1.0 - smoothstep(0.85, 0.98, max(fromCentre.x, fromCentre.y));
  if (inside <= 0.0 || p.z > 1.0) return 1.0;
  float size = 0.75 / float(textureSize(shadowMap, 0).x);
  float light = texture(shadowMap, p + vec3(-size, -size / 3.0, 0));
  light += texture(shadowMap, p + vec3(size / 3.0, -size, 0));
  light += texture(shadowMap, p + vec3(size, size / 3.0, 0));
  light += texture(shadowMap, p + vec3(-size / 3.0, size, 0));
  return mix(1.0, light / 4.0, inside * shadowStrength);
}

vec3 skyLight(vec3 normal) {
  vec3 ground = horizonColor * vec3(0.52, 0.5, 0.46);
  return normal.z > 0.0 ? mix(horizonColor, skyColor, normal.z) : mix(horizonColor, ground, -normal.z);
}

vec3 illuminate(vec3 color, vec3 normal, float openness, float sun) {
  return color * (sunColor * max(dot(normal, sunDirection), 0.0) * sun + skyLight(normal) * openness);
}

// Paints a surface in the colour of the city report; light and dark parts stay recognisable.
vec3 painted(vec3 color, vec3 position) {
  vec4 paint = texture(houseColors, (position.xy - houseColorArea.xy) / houseColorArea.zw);
  if (paint.a < 0.01) return color;
  vec3 base = pow(paint.rgb / paint.a, vec3(2.2));
  float light = dot(color, vec3(0.3, 0.59, 0.11));
  return mix(color, base * (0.55 + 1.1 * light), 0.9 * paint.a);
}

// Linear light to screen colours, bright parts softly rounded off
vec3 tone(vec3 color) {
  color = 1.0 - exp(-color * 1.15);
  color = mix(color, color * color * (3.0 - 2.0 * color), 0.35);
  return pow(color, vec3(1.0 / 2.2));
}
