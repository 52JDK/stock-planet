varying vec3 p;
uniform sampler2D mapData;
uniform float farView, day, orbit, cityPalette, overhead;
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

  // Orbital key light aligned with the 1-o'clock sunrise for clear 3D spherical volume.
  vec3 keyDir = normalize(vec3(.52, .66, .54));
  float keyDiff = clamp(dot(screen, keyDir), 0., 1.);
  float keyWrap = clamp(dot(screen, keyDir) * .55 + .45, 0., 1.);
  vec3 halfDir = normalize(keyDir + vec3(0., 0., 1.));
  float oceanSpec = pow(max(dot(screen, halfDir), 0.), 24.) * (1. - mask.r) * farView;

  // Deep obsidian ocean with subtle directional sheen and spherical gradient.
  vec3 sea = vec3(.002, .005, .014) + vec3(.010, .018, .032) * farView * (.45 + .55 * keyWrap);
  sea += vec3(.055, .115, .195) * oceanSpec * (.42 + .58 * orbit);

  // Faint orbital graticule on sunlit oceans and subtle tactical grid in overhead view.
  float latGrid = smoothstep(.982, 1., abs(sin(n.y * 28.2743)));
  float lonGrid = smoothstep(.985, 1., abs(sin(atan(n.x, n.z) * 18.)));
  float graticule = max(latGrid, lonGrid) * (1. - mask.r) * farView * orbit * (.18 + .82 * keyDiff);
  sea += vec3(.028, .065, .115) * graticule * .26;

  // Directional continent shading so the sunlit hemisphere lifts subtly above the shadow side.
  float depth = clamp(.34 + .34 * keyWrap + .20 * keyDiff + .16 * facing, 0., 1.);
  vec3 col = sea + vec3(.056, .088, .124) * (.12 + .92 * farView * depth) * mask.r;
  col += vec3(.052, .096, .136) * mask.g * (.10 + farView * (.48 + .35 * keyWrap));

  // Refined dark-satellite overhead shading: keep coastlines crisp yet subtle so 110m
  // geometry never looks jagged or washed-out, paired with a delicate fine coordinate grid.
  float fineLat = smoothstep(.991, 1., abs(sin(n.y * 113.097)));
  float fineLon = smoothstep(.991, 1., abs(sin(atan(n.x, n.z) * 72.)));
  float overheadGrid = max(fineLat, fineLon) * overhead * (.14 + .22 * mask.r);
  col += overhead * (vec3(.018, .032, .048) * mask.r + vec3(.014, .026, .040) * mask.g);
  col += vec3(.032, .078, .120) * overheadGrid;
  float coast = 1. - smoothstep(.0, max(.09, fwidth(mask.r) * 1.45), abs(mask.r - .5));
  col += overhead * vec3(.048, .105, .155) * (coast * .68 + .12 * mask.g);

  // Refined ambient city texture: cohesive champagne-gold & cool-cyan base with subtle
  // market tint so live stock lights stand out cleanly without visual clutter.
  float district = sin(231. * n.x + 156. * n.z + 2.8 * sin(158. * n.y))
                 + sin(217. * n.y - 93. * n.x + 2. * sin(91. * n.z));
  vec3 marketTint = mix(vec3(.08, .88, .68), vec3(1., .22, .34), smoothstep(-.54, .54, district * cityPalette));
  vec3 architectural = mix(vec3(.45, .74, .98), vec3(1., .80, .52), smoothstep(-.6, .6, district));
  vec3 lamps = mix(architectural, marketTint, .38);
  col += lamps * min(1., mask.b * 1.55) * (farView * .36 + overhead * .18);

  // Optional UTC daylight terminator.
  col += vec3(.045, .13, .19) * light * (.6 + mask.r);
  col += vec3(.26, .34, .40) * exp(-abs(solar) * 39.) * day;

  // Inner Fresnel atmospheric wrap hugging the planet curvature.
  vec2 direction = screen.xy / max(.0001, length(screen.xy));
  float sunAlign = clamp(dot(direction, vec2(.61566, .78801)) * .5 + .5, 0., 1.);
  vec3 innerFresnel = mix(vec3(.08, .32, .68), vec3(.65, .52, .36), pow(sunAlign, 3.0))
                    * pow(edge, 3.6) * (.14 + .22 * orbit) * farView;
  col += innerFresnel;

  vec3 horizon = vec3(.042, .60, .94) * (.98 * rim + .085 * pow(edge, 4.4));
  float h = 135. * (1. - sqrt(max(0., 1. - facing * facing)));
  vec3 hdr = col + mix(horizon, orbitalLight(direction, h, false), orbit);
  vec3 mapped = acesFilm(hdr * 1.08) + screenDither(gl_FragCoord.xy) / 255.0;
  gl_FragColor = vec4(clamp(mapped, 0.0, 1.0), 1.);
}
