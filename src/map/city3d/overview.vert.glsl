in vec4 roof; // roof colour, 1 on the roof
in vec4 direction;

out vec3 vPosition;
out vec3 vNormal;
out vec4 vRoof;

void main() {
  vRoof = vec4(roof.rgb * roof.rgb, roof.a);
  vNormal = direction.xyz;
  vPosition = (modelMatrix * vec4(position, 1.0)).xyz;
  gl_Position = projectionMatrix * vec4(vPosition, 1.0);
}
