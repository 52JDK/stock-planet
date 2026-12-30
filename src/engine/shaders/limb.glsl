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
  // Keep the brightest arc above the upper right horizon as the globe turns.
  const vec2 source = vec2(.64279, .76604);
  float alignment = dot(direction, source);
  float exposure = smoothstep(-.90, 1., alignment);
  float dawn = pow(max(0., alignment), 4.);
  vec3 ice = mix(vec3(.40, .66, 1.), vec3(.74, .88, 1.), dawn);
  if (outside) {
    vec3 halo = ice * ((.17 + .60 * exposure + .54 * dawn) * exp(-h / (.65 + .20 * exposure))
                    + (.045 + .14 * exposure + .11 * dawn) * exp(-h / (3.8 + 2.4 * dawn)));
    vec2 offset = direction * (135. + h) - source * 135.;
    float shaft = exp(-abs(dot(offset, vec2(source.y, -source.x))) * .40);
    halo += vec3(.75, .86, 1.) * (.31 + .26 * shaft) * exp(-length(offset) * .070);
    return halo * (1. - smoothstep(32., 51., h));
  }
  // A fine silver rim, with blue light falling off into the night side.
  float depth = sqrt(h);
  vec3 blue = vec3(.24, .47, .74) * exp(-1.06 * depth);
  blue += vec3(.023, .038, .056) * exp(-h * .09);
  vec3 arc = ice * (.50 * exp(-h * .22) + .34 * exp(-h * .063)) * dawn;
  vec3 rim = vec3(.86, .95, 1.) * (.69 * exposure + 1.05 * dawn) * exp(-h / (.22 + .2 * dawn));
  return blue + arc + rim;
}
