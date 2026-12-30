// View-relative light, independent of the optional time-based day/night line.
// h is radial distance to the tangent ray, in world units, on either side.
vec3 orbitalLight(vec2 direction, float h, bool outside) {
  vec2 source = vec2(.61566, .78801);
  float facingSun = dot(direction, source);
  float dawn = smoothstep(.53,.94,facingSun);
  float exposure = smoothstep(-.43,.91,facingSun);
  float core = exp(-h / (.34 + .35*exposure + 1.55*dawn));
  float scatter = exp(-h / (2.2 + 1.8*exposure + 1.6*dawn));
  float haze = exp(-h / (8.0 + 8.0*dawn));
  vec3 ice = vec3(.30,.57,.99);
  vec3 amber = vec3(1.,.71,.42);
  vec3 tint = mix(ice, amber, dawn);
  vec3 white = mix(vec3(.74,.87,1.),vec3(1.,.96,.89),dawn);
  vec3 light = white * core * (.105 + .81*exposure + .65*dawn);
  light += tint * scatter * (.089 + .49*exposure + .14*dawn);
  light += mix(tint, white, .34) * haze * (.036 + .134*exposure + .085*dawn);
  if (outside) {
    // Diffuse crown with two soft shafts issuing from the sunrise.
    vec2 offset = direction * (135. + h) - source * 135.;
    float glare = exp(-length(offset) * .056);
    float rays = exp(-abs(dot(offset, vec2(.44,-.898))) * .45)
               + .54*exp(-abs(dot(offset, vec2(.977,-.213))) * .58);
    light += vec3(1.,.813,.56) * glare * (.26 + .29*rays);
    light *= 1. - smoothstep(32.,51.,h);
  } else {
    light += vec3(.136,.086,.057) * dawn * exp(-h*.025);
  }
  return light;
}
