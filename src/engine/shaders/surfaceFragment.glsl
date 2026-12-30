varying vec3 p;
uniform sampler2D mapData;
uniform float farView, day, orbit, cityPalette, overhead;
uniform vec3 sun;

void main() {
  vec3 n = normalize(p);
  vec2 uv = vec2(.5 + atan(n.x,n.z)/6.2831853, .5 + asin(n.y)/3.14159265);
  vec3 mask = texture2D(mapData,uv).rgb;
  float facing = clamp(dot(n,normalize(cameraPosition-p)),0.,1.);
  float edge = 1.-facing;
  float rim = pow(edge,8.2);
  float solar = dot(n,sun);
  float light = smoothstep(-.12,.25,solar)*day;
  vec3 screen = mat3(viewMatrix)*n;

  vec3 sea = vec3(.001,.004,.012)+vec3(.011,.017,.026)*farView;
  float depth = clamp(.40+.31*screen.y+.14*screen.x+.18*facing,0.,1.);
  vec3 col = sea + vec3(.056,.081,.105)*(.1+.87*farView*depth)*mask.r;
  col += vec3(.055,.089,.117)*mask.g*(.1+farView*.65);
  col += overhead * (vec3(.015,.023,.030)*mask.r + vec3(.023,.035,.045)*mask.g);
  // Trace the land/water transition, without adding political boundaries.
  float coast = 1. - smoothstep(.0, max(.08, fwidth(mask.r)*1.2), abs(mask.r-.5));
  col += overhead * vec3(.13,.22,.28) * (coast + .20*mask.g);
  col += overhead * vec3(.011,.018,.024) * mask.r;
  // Tint only the existing decorative street lights. Tie the blend to
  // surface coordinates, keeping the night texture stable during rotation.
  float district = sin(231.*n.x+156.*n.z+2.8*sin(158.*n.y))
                 + sin(217.*n.y-93.*n.x+2.*sin(91.*n.z));
  vec3 lamps = mix(vec3(.055,.90,.66),vec3(1.,.15,.29),
                   smoothstep(-.54,.54,district*cityPalette));
  col += lamps*min(1.,mask.b*1.65)*farView*.54;
  col += vec3(.04,.12,.17)*light*(.6+mask.r);
  col += vec3(.24,.31,.36)*exp(-abs(solar)*39.)*day;
  vec3 horizon = vec3(.036,.59,.91)*(.95*rim+.07*pow(edge,4.6));
  float h = 135. * (1. - sqrt(max(0.,1. - facing*facing)));
  vec2 direction = screen.xy / max(.0001,length(screen.xy));
  gl_FragColor = vec4(col + mix(horizon,orbitalLight(direction,h,false),orbit),1.);
}
