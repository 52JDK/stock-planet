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
  float dawn = smoothstep(.46, .95, facingSun);
  float exposure = smoothstep(-.46, .92, facingSun);
  float core = exp(-h / (.30 + .34 * exposure + 1.45 * dawn));
  float scatter = exp(-h / (2.35 + 1.95 * exposure + 1.85 * dawn));
  float haze = exp(-h / (9.2 + 9.0 * dawn));
  vec3 ice = vec3(.24, .58, 1.0);
  vec3 deepBlue = vec3(.08, .28, .72);
  vec3 amber = vec3(1.0, .68, .34);
  vec3 tint = mix(ice, amber, dawn);
  vec3 white = mix(vec3(.74, .89, 1.0), vec3(1.0, .95, .86), dawn);
  vec3 light = white * core * (.12 + .88 * exposure + .72 * dawn);
  light += tint * scatter * (.10 + .52 * exposure + .22 * dawn);
  light += mix(deepBlue, tint, .58 + .32 * dawn) * haze * (.048 + .15 * exposure + .11 * dawn);
  if (outside) {
    // Diffuse diamond-ring crown with two soft anamorphic shafts from the 1-o'clock sunrise.
    vec2 offset = direction * (135. + h) - source * 135.;
    float glare = exp(-length(offset) * .052);
    float rays = exp(-abs(dot(offset, vec2(.44, -.898))) * .40)
               + .56 * exp(-abs(dot(offset, vec2(.977, -.213))) * .54);
    light += vec3(1.0, .79, .50) * glare * (.32 + .34 * rays);
    light *= 1. - smoothstep(30., 51., h);
  } else {
    // Warm inner atmospheric bleed wrapping into the sunlit curvature.
    light += mix(vec3(.045, .13, .28), vec3(.20, .12, .065), dawn) * (0.28 + 0.72 * exposure) * exp(-h * .028);
  }
  return light;
}
