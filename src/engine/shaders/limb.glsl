// Filmic ACES approximation & screen-space interleaved gradient noise dithering
// to keep sunrise highlights rich without hard white clipping or 8-bit banding.
vec3 acesFilm(vec3 x) {
  const float a = 2.51;
  const float b = 0.03;
  const float c = 2.43;
  const float d = 0.59;
  const float e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

float screenDither(vec2 coord) {
  return fract(52.9829189 * fract(dot(coord, vec2(0.06711056, 0.00583715)))) - 0.5;
}

// View-relative light, independent of the optional time-based day/night line.
// h is radial distance to the tangent ray, in world units, on either side.
vec3 orbitalLight(vec2 direction, float h, bool outside) {
  vec2 source = vec2(.61566, .78801);
  float facingSun = dot(direction, source);
  float dawn = smoothstep(.88, .997, facingSun);
  float exposure = smoothstep(-.46, .92, facingSun);
  float core = exp(-h / (.24 + .27 * exposure + .42 * dawn));
  float scatter = exp(-h / (1.35 + 1.2 * exposure + .5 * dawn));
  float haze = exp(-h / (6.5 + 4. * dawn));
  vec3 ice = vec3(.35, .66, .92);
  vec3 deepBlue = vec3(.12, .30, .54);
  vec3 amber = vec3(1.0, .78, .53);
  vec3 tint = mix(ice, amber, dawn);
  vec3 white = mix(vec3(.74, .89, 1.0), vec3(1.0, .95, .86), dawn);
  vec3 light = white * core * (.065 + .51 * exposure + .65 * dawn);
  light += tint * scatter * (.07 + .32 * exposure + .16 * dawn);
  light += mix(deepBlue, tint, .45 + .38 * dawn) * haze * (.025 + .10 * exposure + .06 * dawn);
  if (outside) {
    // Diffuse diamond-ring crown with two soft anamorphic shafts from the 1-o'clock sunrise.
    vec2 offset = direction * (135. + h) - source * 135.;
    float glare = exp(-length(offset) * .068);
    float rays = exp(-abs(dot(offset, vec2(.44, -.898))) * .40)
               + .56 * exp(-abs(dot(offset, vec2(.977, -.213))) * .54);
    light += vec3(1.0, .85, .66) * glare * (.29 + .32 * rays);
    light *= 1. - smoothstep(30., 51., h);
  }
  return light;
}
