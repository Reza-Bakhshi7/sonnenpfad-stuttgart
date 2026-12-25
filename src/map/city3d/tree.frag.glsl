in vec2 vPicture;
in vec3 vPosition;
in vec3 vLeafColor;
flat in vec3 vRight;
flat in vec3 vUp;
flat in float vMirror;
flat in float vConifer;
flat in float vChance;
flat in float vLeafless;
flat in float vSun;

uniform sampler2D treeNormals;
uniform sampler2D treeShading; // red: light inside the crown, green: wood
uniform float autumn;

const vec3 BARK = vec3(0.150, 0.128, 0.108);

vec3 leaves_() {
  vec3 photo = vLeafColor * vLeafColor;
  float brightness = dot(photo, vec3(0.3, 0.6, 0.1));
  vec3 summer = mix(brightness * vec3(0.74, 1.16, 0.34), photo, 0.45) * mix(0.92, 1.25, vChance) + vec3(0.006, 0.012, 0.002);
  vec3 turned = mix(vec3(0.42, 0.24, 0.045), vec3(0.36, 0.11, 0.03), step(0.6, vChance)) * (0.7 + 0.6 * vChance);
  return mix(summer, turned, autumn * (1.0 - vConifer) * smoothstep(0.0, 0.35, vChance + autumn - 0.5));
}

void main() {
  vec4 normals = texture(treeNormals, vPicture);
  float edge = mix(0.36, 0.5, vLeafless);
#ifdef SHADOW
  if (normals.a < edge) discard;
  fragColor = vec4(1.0);
#else
  // Antialiasing turns this opacity into covered samples, which keeps thin twigs thin.
  float opacity = clamp((normals.a - edge) / max(fwidth(normals.a), 0.001) + 0.5, 0.0, 1.0);
  if (opacity < 0.05) discard;
  vec4 shading = texture(treeShading, vPicture);
  shading.rgb /= max(shading.a, 0.01);
  float inCrown = shading.r, wood = step(0.5, shading.g);
  vec3 bend = normals.rgb / normals.a * 2.0 - 1.0;
  vec3 normal = normalize(vRight * bend.x * vMirror + vUp * bend.y + cross(vRight, vUp) * bend.z);
  vec3 color = mix(leaves_(), BARK * (0.8 + 0.5 * vChance), wood) * (0.55 + 0.62 * inCrown);

  vec3 fromEye = normalize(vPosition - eye);
  float shiningThrough = pow(max(dot(fromEye, sunDirection), 0.0), 3.0) * (1.0 - wood);
  float direct = max(dot(normal, sunDirection) * 0.72 + 0.28, 0.0) * mix(0.55, 1.0, inCrown);
  color *= sunColor * vSun * (direct + shiningThrough * 0.45 * inCrown) * 0.86 + skyLight(normal) * inCrown * 0.95;
  fragColor = vec4(tone(color), opacity);
#endif
}
