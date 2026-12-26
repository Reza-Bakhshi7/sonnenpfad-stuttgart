// Roofs show the aerial photo. Walls are drawn by rule: the official building function decides
// the type, height and wall length the number of storeys and windows. They look plausible, but
// they are not a picture of the real façade.
in vec3 vPosition;
in vec2 vTile;
in vec3 vNormal;
in vec4 vWall; // position along the wall, wall length, height above the base, height of the eaves
in vec3 vRoofColor;
flat in int vType;
flat in float vSeed;

uniform sampler2D roofPhoto;
uniform vec3 roofPhotoArea; // south-west corner and size in metres, size 0: not loaded

// Same order as in pipeline/city3d/buildings.py
const int HOUSE = 0, SHOPS = 1, OFFICE = 2, FACTORY = 3, PUBLIC = 4, CHURCH = 5, SHED = 6, CANOPY = 7;
const int STONE = 8, HOTEL = 9, OTHER = 10, CAR_PARK = 11;
const int WINDOWLESS = 16, FLAT_ROOF = 32;

const vec3 PLASTER[5] = vec3[](vec3(.72, .66, .55), vec3(.74, .72, .67), vec3(.64, .53, .38), vec3(.58, .56, .52), vec3(.70, .60, .46));
const vec3 CONCRETE[5] = vec3[](vec3(.55, .54, .52), vec3(.66, .63, .57), vec3(.42, .43, .45), vec3(.60, .52, .42), vec3(.72, .71, .69));
const vec3 METAL[5] = vec3[](vec3(.60, .61, .62), vec3(.52, .55, .58), vec3(.66, .64, .58), vec3(.45, .30, .23), vec3(.70, .70, .69));
const vec3 SANDSTONE[5] = vec3[](vec3(.60, .50, .36), vec3(.66, .58, .45), vec3(.56, .46, .35), vec3(.68, .63, .54), vec3(.60, .52, .42));
const vec3 BRICK[5] = vec3[](vec3(.68, .64, .56), vec3(.60, .55, .47), vec3(.62, .61, .59), vec3(.52, .34, .26), vec3(.72, .70, .66));
const vec3 PLAIN[5] = vec3[](vec3(.55, .55, .54), vec3(.62, .60, .56), vec3(.50, .49, .47), vec3(.58, .54, .48), vec3(.66, .65, .63));
const vec3 SIGNS[5] = vec3[](vec3(.10, .11, .12), vec3(.32, .05, .05), vec3(.05, .12, .10), vec3(.45, .40, .32), vec3(.06, .09, .16));
const vec3 SHUTTERS[5] = vec3[](vec3(.05, .12, .07), vec3(.18, .06, .04), vec3(.10, .14, .18), vec3(.20, .12, .06), vec3(.07, .10, .06));
const vec3 DOORS[5] = vec3[](vec3(.10, .05, .025), vec3(.06, .07, .08), vec3(.14, .09, .05), vec3(.05, .09, .07), vec3(.20, .18, .15));

int one_of_five(float chance) {
  return min(int(chance * 5.0), 4);
}

// How much of a pixel lies between two edges; `blur` is the size of the pixel.
float between(float x, float from, float to, float blur) {
  return clamp((x - from) / blur + 0.5, 0.0, 1.0) - clamp((x - to) / blur + 0.5, 0.0, 1.0);
}

float inBox(vec2 p, vec4 box, vec2 blur) {
  return between(p.x, box.x, box.z, blur.x) * between(p.y, box.y, box.w, blur.y);
}

vec3 roofColor(vec3 normal, float sun) {
  vec3 color = vRoofColor;
  vec2 inPhoto = (vTile - roofPhotoArea.xy) / max(roofPhotoArea.z, 1.0);
  if (roofPhotoArea.z > 0.0 && inPhoto == clamp(inPhoto, 0.002, 0.998))
    color = mix(texture(roofPhoto, inPhoto).rgb, color, 0.2);
  bool tiled = (vType & FLAT_ROOF) == 0 && normal.z < 0.96;
  if (tiled) {
    float down = vPosition.z / max(sqrt(1.0 - normal.z * normal.z), 0.2);
    float pixel = fwidth(down);
    color *= 1.0 - 0.24 * between(mod(down, 0.36), 0.0, 0.05, pixel) * smoothstep(0.3, 0.05, pixel);
  }
  color *= 0.92 + 0.16 * noise(vPosition.xy * 0.7);
  return illuminate(painted(color, vPosition), normal, 1.0, sun);
}

struct Wall {
  vec3 color;
  float groundFloor; // heights in metres
  float storey;
  float bay; // distance between two windows
  vec2 window; // width (for wide types as a share of the bay) and height
  float sill; // height of the window above the floor
};

// a, b, c: three chances that belong to the building
Wall wallOf(int type, float a, float b, float c) {
  int pick = one_of_five(a);
  Wall wall = Wall(PLAIN[pick], 3.0, 2.85, 3.2, vec2(1.1, 1.75), 0.88);
  if (type == HOUSE) {
    wall = Wall(PLASTER[pick], 3.0, 2.85, mix(2.5, 3.3, c), vec2(mix(0.95, 1.35, b), 1.38), 0.88);
  } else if (type == SHOPS || type == HOTEL) {
    wall = Wall(PLASTER[pick], 4.1, 3.2, mix(2.4, 3.0, c), vec2(mix(1.0, 1.3, b), 1.75), 0.88);
  } else if (type == OFFICE) {
    float share = b < 0.35 ? 0.96 : b < 0.7 ? 0.78 : 0.55;
    wall = Wall(CONCRETE[pick], 3.9, 3.45, mix(1.5, 3.2, c), vec2(share, 1.95), b < 0.35 ? 1.0 : 0.75);
  } else if (type == FACTORY) {
    wall = Wall(METAL[pick], 4.6, 4.6, 5.0, vec2(0.7, 1.2), 2.7);
  } else if (type == PUBLIC) {
    wall = Wall(BRICK[pick], 3.7, 3.6, 2.9, vec2(0.62, 2.0), 0.88);
  } else if (type == CHURCH) {
    wall = Wall(SANDSTONE[pick], 3.0, 2.85, 4.6, vec2(1.3, 0.0), 2.6);
  } else if (type == STONE) {
    wall = Wall(SANDSTONE[pick], 3.7, 4.4, 3.6, vec2(1.35, 2.5), 0.7);
  } else if (type == CAR_PARK) {
    wall = Wall(PLAIN[pick], 3.0, 2.85, 5.0, vec2(0.9, 1.25), 1.1);
  }
  return wall;
}

vec3 wallColor(vec3 normal, float sun) {
  int type = vType & 15;
  float a = random(vSeed + 3.1), b = random(vSeed + 17.7), c = random(vSeed * 1.7 + 5.3);
  float along = vWall.x, length_ = vWall.y, height = vWall.z, eaves = vWall.w;
  vec2 pixel = vec2(fwidth(along), fwidth(height)) * 0.9 + 1e-4;
  float blur = max(pixel.x, pixel.y);
  float openness = mix(0.5, 1.0, smoothstep(-2.0, 14.0, height));

  Wall w = wallOf(type, a, b, c);
  vec3 color = painted(w.color * w.color * (0.86 + 0.28 * b), vPosition);
  color *= 0.92 + 0.16 * noise(vec2(along * 0.6 + vSeed, height * 0.4));
  color *= 1.0 - 0.22 * exp(-max(height, 0.0) * 1.1); // splashes near the ground

  // Storeys and bays are stretched to fit the wall exactly.
  float upper = max(eaves - w.groundFloor, 0.0);
  float storeys = floor(upper / w.storey + 0.35);
  if (storeys > 0.0) w.storey = upper / storeys;
  else w.groundFloor = max(eaves, 2.2);
  bool onGround = height < w.groundFloor;
  float floorNumber = onGround ? 0.0 : 1.0 + floor((height - w.groundFloor) / w.storey);
  float floorHeight = onGround ? w.groundFloor : w.storey;
  float y = onGround ? height : mod(height - w.groundFloor, w.storey);
  bool inGable = height > eaves + 0.05;

  float bays = max(floor(length_ / w.bay), 1.0);
  float bay = length_ / bays;
  float bayNumber = floor(clamp(along / bay, 0.0, bays - 0.001));
  float x = along - bayNumber * bay;

  // Which opening is here?
  bool open = (vType & WINDOWLESS) == 0 && length_ > 1.7 && floorHeight > 2.1;
  open = open && type != SHED && type != CANOPY && type != OTHER;
  bool wide = type == OFFICE || type == PUBLIC || type == FACTORY || type == CAR_PARK;
  float width = wide ? w.window.x * bay : w.window.x;
  float bottom = w.sill, top = min(w.sill + w.window.y, floorHeight - 0.32);
  bool shop = onGround && (type == SHOPS || type == HOTEL || (type == OFFICE && c < 0.5));
  bool door = onGround && !shop && (type == HOUSE || type == PUBLIC) && bays > 1.5 &&
    bayNumber == floor(bays * 0.5) && random(vSeed + floor(length_ * 3.0)) < 0.55;
  if (shop) {
    width = bay * 0.86;
    bottom = 0.35;
    top = min(w.groundFloor - 0.95, 3.0);
  }
  if (door) {
    width = 1.15;
    bottom = 0.05;
    top = 2.25;
  }
  if (inGable) { // one or two small windows in the middle of the gable
    open = open && type < FACTORY && bays >= 3.0 && height < eaves + 2.6;
    open = open && bayNumber >= floor(bays * 0.32) && bayNumber <= ceil(bays * 0.68) - 1.0;
    y = height - eaves - 0.3;
    bottom = 0.75;
    top = 1.95;
    width = min(width, 1.05);
    floorNumber = storeys + 1.0;
  }
  if (type == CHURCH) {
    y = height;
    top = max(eaves - 1.6, bottom + 0.5);
    open = open && eaves > 6.0;
    floorNumber = 0.0;
  }
  vec4 box = vec4((bay - width) * 0.5, bottom, (bay + width) * 0.5, top);
  vec2 p = vec2(x, y);
  float opening = open ? inBox(p, box, pixel) : 0.0;
  if (type == CHURCH && open) { // round arch
    vec2 fromArch = vec2(x - bay * 0.5, y - (top - width * 0.5));
    if (fromArch.y > 0.0) opening *= 1.0 - smoothstep(width * 0.5 - pixel.x, width * 0.5 + pixel.x, length(fromArch));
  }

  // Plinth, cornice, bands between the storeys, cladding
  color *= 1.0 - 0.3 * between(height, -9.0, 0.55, pixel.y) * (type == FACTORY ? 0.3 : 1.0);
  if (type != FACTORY && type != SHED && !inGable) {
    color *= 1.0 + 0.16 * between(height, eaves - 0.38, eaves + 0.1, pixel.y);
    color *= 1.0 - 0.25 * between(height, eaves - 0.46, eaves - 0.38, pixel.y);
  }
  bool banded = type == SHOPS || type == STONE || type == HOTEL || (type == HOUSE && c > 0.7);
  if (banded && storeys > 0.0) {
    color *= 1.0 + 0.12 * between(height, w.groundFloor - 0.22, w.groundFloor + 0.02, pixel.y);
    color *= 1.0 - 0.22 * between(height, w.groundFloor - 0.28, w.groundFloor - 0.22, pixel.y);
  }
  if (type == FACTORY) color *= 1.0 - 0.14 * between(mod(along, 0.5), 0.0, 0.12, pixel.x) * smoothstep(0.4, 0.1, pixel.x);
  if (type == SHED) color *= 1.0 - 0.1 * between(mod(height, 0.3), 0.0, 0.05, pixel.y) * smoothstep(0.2, 0.05, pixel.y);
  if (shop && open) {
    vec3 sign_ = SIGNS[one_of_five(random(vSeed + floor(length_)))];
    color = mix(color, sign_, between(height, top + 0.12, top + 0.62, pixel.y) * 0.85);
  }
  if (type == HOUSE && c < 0.24 && open && !door && !inGable && !onGround) {
    float shutters = inBox(p, vec4(box.x - 0.5, bottom, box.x - 0.06, top), pixel) +
      inBox(p, vec4(box.z + 0.06, bottom, box.z + 0.5, top), pixel);
    color = mix(color, SHUTTERS[one_of_five(a)] * (0.8 + 0.3 * step(0.5, fract(y / 0.09))), shutters * 0.9);
  }
  if (open && !door && !shop && (type < FACTORY || type == STONE || type == HOTEL)) {
    color *= 1.0 + 0.3 * inBox(p, vec4(box.x - 0.09, bottom - 0.11, box.z + 0.09, bottom - 0.01), pixel);
    color *= 1.0 - 0.3 * inBox(p, vec4(box.x - 0.07, bottom - 0.17, box.z + 0.07, bottom - 0.11), pixel);
  }
  vec3 result = illuminate(color, normal, openness, sun);
  if (opening < 0.001) return result;

  // The glass lies behind the wall: follow the view to it and the sun back out of the opening.
  vec3 tangent = vec3(-normal.y, normal.x, 0.0);
  vec3 view = normalize(eye - vPosition);
  vec3 viewHere = vec3(dot(view, tangent), view.z, max(dot(view, normal), 0.12));
  vec3 sunHere = vec3(dot(sunDirection, tangent), sunDirection.z, dot(sunDirection, normal));
  float depth = shop ? 0.32 : type == OFFICE && b < 0.35 ? 0.1 : 0.2;
  float detail = smoothstep(0.55, 0.12, blur);
  vec2 onGlass = p - viewHere.xy / viewHere.z * depth;
  float glassVisible = mix(1.0, inBox(onGlass, box, pixel), detail);
  float glassSun = 0.0;
  if (sunHere.z > 0.0) {
    glassSun = inBox(onGlass + sunHere.xy / max(sunHere.z, 0.08) * depth, box, max(pixel, vec2(0.02)));
    glassSun = mix(0.65, glassSun, detail) * max(sunHere.z, 0.0) * sun;
  }

  float panes = max(1.0, floor(width / 1.05 + 0.4));
  float inPane = fract((onGlass.x - box.x) / width * panes + 0.5) - 0.5;
  float frame = 1.0 - inBox(onGlass, box + vec4(0.055, 0.055, -0.055, -0.055), pixel);
  if (!shop && panes > 1.5) frame = max(frame, between(abs(inPane) * width / panes, -0.1, 0.03, pixel.x));
  frame *= detail;
  bool dark = type == OFFICE || type == FACTORY || shop;
  vec3 frameColor = dark ? vec3(0.09, 0.10, 0.11) : b < 0.8 ? vec3(0.62, 0.61, 0.58) : vec3(0.16, 0.10, 0.06);

  // Every pane is tilted a little, so that the reflections differ.
  float room = random(vSeed * 7.1 + bayNumber * 13.7 + floorNumber * 31.3);
  vec3 tilted = normalize(normal + (room - 0.5) * 0.03 * (tangent + vec3(0, 0, 1)));
  vec3 mirrored = reflect(-view, tilted);
  float fresnel = 0.05 + 0.95 * pow(1.0 - max(dot(view, normal), 0.0), 5.0);
  float seesSky = smoothstep(0.0, 0.22, mirrored.z - max(12.0 - height, 0.0) / 26.0);
  vec3 street = horizonColor * 0.16 + sunColor * 0.01;
  vec3 reflection = mix(street, mix(horizonColor, skyColor, max(mirrored.z, 0.0)), seesSky);

  vec3 light = sunColor * glassSun;
  vec3 curtain = vec3(0.16, 0.15, 0.13) * step(0.72, random(room * 91.0)) * 0.6;
  curtain *= smoothstep(0.0, 0.5, (onGlass.y - bottom) / (top - bottom));
  vec3 glass = (vec3(0.02, 0.022, 0.026) + curtain) * (light * 0.8 + horizonColor * openness);
  glass += reflection * (fresnel * 2.2 + 0.1);
  if (door) {
    glass = DOORS[one_of_five(b)] * (light + horizonColor * openness * 0.8) + reflection * fresnel * 0.4;
    frame *= 0.5;
  }
  vec3 frameLit = frameColor * (light + skyLight(normal) * openness * 0.8);
  vec3 reveal = w.color * w.color * (sunColor * max(sunHere.z, 0.0) * sun * 0.35 + skyLight(normal) * openness * 0.55);
  return mix(result, mix(reveal, mix(glass, frameLit, frame), glassVisible), opening);
}

void main() {
  vec3 normal = normalize(vNormal);
  float sun = sunlight(vPosition, normal);
  vec3 color = abs(normal.z) > 0.12 ? roofColor(normal, sun) : wallColor(normal, sun);
  fragColor = vec4(tone(color), 1.0);
}
