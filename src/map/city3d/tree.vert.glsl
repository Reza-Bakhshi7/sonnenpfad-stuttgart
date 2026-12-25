// A tree in the distance is one rectangle that always faces the viewer (for the shadow map: the
// sun) and shows a picture of the tree model from the matching height.
in vec4 place; // x, y, ground, height
in vec4 look; // crown radius / 25.5 m, conifer, individual number
in vec3 leafColor;

uniform float leaves; // share of broadleaf trees with leaves

out vec2 vPicture;
out vec3 vPosition;
out vec3 vLeafColor;
flat out vec3 vRight;
flat out vec3 vUp;
flat out float vMirror;
flat out float vConifer;
flat out float vChance;
flat out float vLeafless;
flat out float vSun;

void main() {
  float height = place.w, radius = look.x * 25.5, chance = look.z;
  bool conifer = look.y > 0.5;
  vec3 foot = (modelMatrix * vec4(place.xyz, 1.0)).xyz;
  vec3 centre = foot + vec3(0.0, 0.0, height * 0.5);
#ifdef SHADOW
  vec3 toViewer = sunDirection;
#else
  vec3 toViewer = normalize(eye - centre);
#endif
  vRight = normalize(vec3(-toViewer.y, toViewer.x, 0.0) + vec3(1e-5, 0.0, 0.0));
  vUp = cross(toViewer, vRight);

  float elevation = asin(clamp(toViewer.z, -1.0, 1.0));
  float row = elevation < 0.22 ? 0.0 : elevation < 0.7 ? 1.0 : elevation < 1.25 ? 2.0 : 3.0;
  float turned = fract(chance * 7.0) > 0.5 ? 4.0 : 0.0;
  vLeafless = conifer ? 0.0 : step(leaves, chance * 0.98 + 0.01);
  float kind = conifer ? 2.0 : vLeafless;
  vMirror = chance > 0.5 ? -1.0 : 1.0;
  vPicture = vec2((row + turned + 0.5 + position.x * vMirror * 0.496) / 8.0, (kind + 0.5 + position.y * 0.496) / 3.0);

  float halfWidth = 0.55 * radius * 3.0;
  float halfHeight = 0.55 * (height * max(cos(elevation), 0.0) + radius * 2.76 * max(sin(elevation), 0.0));
  vPosition = centre + vRight * position.x * halfWidth + vUp * position.y * halfHeight;
  vLeafColor = leafColor;
  vConifer = conifer ? 1.0 : 0.0;
  vChance = chance;
#ifdef SHADOW
  vSun = 1.0;
#else
  vSun = sunlight(centre + sunDirection * max(radius * 1.15, height * 0.3) + vec3(0.0, 0.0, height * 0.1), vec3(0.0));
#endif
  gl_Position = projectionMatrix * vec4(vPosition, 1.0);
}
