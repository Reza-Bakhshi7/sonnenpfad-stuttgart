in vec4 corner; // x, y, z in 2 cm from the tile margin, number of the building
in vec4 wall; // position along the wall, wall length, eaves (cm), base of the building (2 cm)
in vec4 roof; // roof colour, façade type with flags
in vec4 direction;

uniform float tileSeed;

out vec3 vPosition;
out vec2 vTile;
out vec3 vNormal;
out vec4 vWall;
out vec3 vRoofColor;
flat out int vType;
flat out float vSeed;

const float FOUNDATION = 4.0; // walls reach into the ground, because the relief is coarser than the model

void main() {
  vec3 position = vec3(corner.xy * 0.02 - 150.0, corner.z * 0.02 + 150.0);
  float height = (corner.z - wall.w) * 0.02;
  if (height < 0.05) position.z -= FOUNDATION;
  vTile = position.xy;
  vNormal = direction.xyz;
  vWall = vec4(wall.x * 0.01, wall.y * 0.01, height < 0.05 ? -FOUNDATION : height, wall.z * 0.01);
  vRoofColor = roof.rgb * roof.rgb;
  vType = int(roof.a * 255.0 + 0.5);
  vSeed = corner.w + tileSeed;
  vPosition = (modelMatrix * vec4(position, 1.0)).xyz;
  gl_Position = projectionMatrix * vec4(vPosition, 1.0);
}
