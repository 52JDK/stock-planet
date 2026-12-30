varying vec3 p;
uniform sampler2D mapData, relief;
uniform float reliefReady;
uniform float farView, day, orbit, overhead;
uniform vec3 sun;

void main() {
  vec3 n = normalize(p);
  vec2 uv = vec2(.5 + atan(n.x, n.z) / 6.2831853, .5 + asin(n.y) / 3.14159265);
  vec3 mask = texture2D(mapData, uv).rgb;
  vec3 viewDir = normalize(cameraPosition - p);
  float facing = clamp(dot(n, viewDir), 0., 1.);
  float edge = 1. - facing;
  float rim = pow(edge, 7.6);
  float solar = dot(n, sun);
  float light = smoothstep(-.12, .25, solar) * day;
  vec3 screen = normalize(mat3(viewMatrix) * n);

  // Diffuse illumination only. Keep the warm sunrise confined to the limb.
  float key = smoothstep(-.78, .98, dot(screen, normalize(vec3(.52, .66, .54))));
  vec3 sea = mix(vec3(.021, .041, .063), vec3(.046, .080, .112), key);
  vec3 land = mix(vec3(.052, .071, .092), vec3(.114, .143, .168), key);

  // The source raster uses grey 206 for flat terrain. Fade detail at stock level.
  float shade = texture2D(relief, uv).r - 206. / 255.;
  land *= 1. + clamp(shade * 2.2, -.26, .28) * reliefReady * (.14 + .86 * farView);
  vec3 col = mix(sea, land, mask.r) * (.58 + .42 * farView);
  col += vec3(.020, .029, .034) * mask.g * (.55 + .45 * farView);

  // Refined dark-satellite overhead shading: keep coastlines crisp yet subtle so 110m
  // geometry never looks jagged or washed-out, paired with a delicate fine coordinate grid.
  float fineLat = smoothstep(.991, 1., abs(sin(n.y * 113.097)));
  float fineLon = smoothstep(.991, 1., abs(sin(atan(n.x, n.z) * 72.)));
  float overheadGrid = max(fineLat, fineLon) * overhead * (.024 + .038 * mask.r);
  col += overhead * (vec3(.006, .010, .017) * mask.r + vec3(.014, .026, .040) * mask.g);
  col += vec3(.032, .078, .120) * overheadGrid;
  float coast = 1. - smoothstep(.0, max(.09, fwidth(mask.r) * 1.45), abs(mask.r - .5));
  col += overhead * vec3(.048, .105, .155) * (coast * .68 + .12 * mask.g);

  // Optional UTC daylight terminator.
  col += vec3(.045, .13, .19) * light * (.6 + mask.r);
  col += vec3(.26, .34, .40) * exp(-abs(solar) * 39.) * day;

  // Inner Fresnel atmospheric wrap hugging the planet curvature.
  vec2 direction = screen.xy / max(.0001, length(screen.xy));
  col += vec3(.045, .085, .125) * pow(edge, 3.8) * farView;
  vec3 horizon = vec3(.042, .60, .94) * (.98 * rim + .085 * pow(edge, 4.4));
  float h = 135. * (1. - sqrt(max(0., 1. - facing * facing)));
  vec3 hdr = col + mix(horizon, orbitalLight(direction, h, false), orbit);
  vec3 mapped = acesFilm(hdr * 1.08) + screenDither(gl_FragCoord.xy) / 255.0;
  gl_FragColor = vec4(clamp(mapped, 0.0, 1.0), 1.);
}
