varying vec3 p;
uniform sampler2D mapData;
uniform float farView, day, orbit, overhead;
uniform vec3 sun;

void main() {
  vec3 n = normalize(p);
  vec2 uv = vec2(.5 + atan(n.x, n.z) / 6.2831853, .5 + asin(n.y) / 3.14159265);
  vec3 mask = texture2D(mapData, uv).rgb;
  vec3 viewDir = normalize(cameraPosition - p);
  float facing = clamp(dot(n, viewDir), 0., 1.);
  float solar = dot(n, sun);
  float light = smoothstep(-.12, .25, solar) * day;
  vec3 screen = normalize(mat3(viewMatrix) * n);

  // The same cool directional key lights terrain and water at all camera distances.
  vec3 keyDir = normalize(vec3(.61, .72, .33));
  float key = smoothstep(-.72, .96, dot(screen, keyDir));
  float relief = clamp((mask.b - 128./255.) * 3.8, -1., 1.);
  vec3 sea = mix(vec3(.004,.012,.028), vec3(.012,.046,.086), key);
  float glint = pow(max(0., dot(screen, normalize(keyDir + vec3(0.,0.,1.)))), 19.);
  sea += vec3(.021,.054,.079) * glint;
  vec3 land = mix(vec3(.021,.043,.069), vec3(.076,.124,.176), key);
  land *= 1. + relief * (.21 + .16 * key) * mix(.45,1.,farView);
  vec3 col = mix(sea,land,mask.r) * mix(1.,.72,orbit);
  col += vec3(.051,.098,.145) * mask.g * mix(.38,1.,farView);
  col += vec3(.016,.046,.084) * pow(1.-facing, 2.) * key * farView;

  float fineLat = smoothstep(.991, 1., abs(sin(n.y * 113.097)));
  float fineLon = smoothstep(.991, 1., abs(sin(atan(n.x, n.z) * 72.)));
  float overheadGrid = max(fineLat, fineLon) * overhead * (.024 + .038 * mask.r);
  col += overhead * (vec3(.006, .010, .017) * mask.r + vec3(.014, .026, .040) * mask.g);
  col += vec3(.032, .078, .120) * overheadGrid;
  float coast = 1. - smoothstep(.0, max(.09, fwidth(mask.r) * 1.45), abs(mask.r - .5));
  col += overhead * vec3(.048, .105, .155) * (coast * .68 + .12 * mask.g);

  // Optional UTC daylight terminator.
  vec3 daylight = vec3(.045, .13, .19) * light * (.6 + mask.r)
                + vec3(.26, .34, .40) * exp(-abs(solar) * 39.) * day;

  // Tangent distance shared with the outer shell. Keep the apparent rim thin at mid zoom.
  vec2 direction = screen.xy / max(.0001, length(screen.xy));
  float h = 135. * (1. - sqrt(max(0., 1. - facing * facing)));
  vec3 rim = orbitalLight(direction, h * mix(2.3,1.,orbit), false);
  vec3 hdr = (col + daylight) * uLand + rim * farView * mix(.45,1.,orbit);
  vec3 mapped = 1. - exp(-hdr * 1.15);
  mapped += screenDither(gl_FragCoord.xy) / 255.;
  gl_FragColor = vec4(clamp(mapped, 0., 1.), 1.);
}
