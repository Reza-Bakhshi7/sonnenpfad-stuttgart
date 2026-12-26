// Simple blocks for the distance: roof colour, plaster and a plain grid of windows.
in vec3 vPosition;
in vec3 vNormal;
in vec4 vRoof;

// Distant quarters fade a little, as they do through real air.
vec3 haze(vec3 color) {
  return mix(color, vec3(0.88, 0.90, 0.91), 0.6 * smoothstep(1500.0, 9000.0, distance(eye, vPosition)));
}

void main() {
  vec3 normal = normalize(vNormal);
  float sun = sunlight(vPosition, normal);
  if (vRoof.a > 0.5) {
    fragColor = vec4(haze(tone(illuminate(painted(vRoof.rgb, vPosition), normal, 1.0, sun))), 1.0);
    return;
  }
  vec3 color = illuminate(painted(vec3(0.40, 0.36, 0.30), vPosition), normal, 0.75, sun);
  vec2 grid = vec2(dot(vPosition.xy, vec2(-normal.y, normal.x)) / 2.9, vPosition.z / 3.05);
  vec2 pixel = max(fwidth(grid), 0.02);
  vec2 window = clamp((vec2(0.20, 0.27) - abs(fract(grid) - 0.5)) / pixel + 0.5, 0.0, 1.0);
  float near = smoothstep(0.9, 0.25, max(pixel.x, pixel.y));
  color *= 1.0 - mix(0.18, 0.62 * window.x * window.y, near);
  fragColor = vec4(haze(tone(color)), 1.0);
}
