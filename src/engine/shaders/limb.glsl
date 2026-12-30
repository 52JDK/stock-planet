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

// View-relative backlit orbital sunrise inspired by TradingView's dark globe:
// razor-sharp incandescent white-gold crescent (12:00-3:15), luminous sapphire-blue flanks,
// whisper-dim dark side, and silky optical glare rays without muddy interior fog.
// h is radial distance to the tangent ray, in world units, on either side.
vec3 orbitalLight(vec2 direction, float h, bool outside) {
  // Sunrise center near 1:40 (~43 deg); optical glare vertex slightly higher near 1:25 (~48 deg).
  const vec2 arcCenter = vec2(.73135, .68200);
  const vec2 source = vec2(.66913, .74314);
  float arcAlign = dot(direction, arcCenter);
  float alignment = dot(direction, source);

  // Clean angular zones:
  // - litMask lifts the sunlit hemisphere while keeping a continuous cool-blue rim on the 7:30 dark side
  // - flankBlue peaks vividly along 9:30-11:45 and 3:15-5:30 right where the warm crescent hands off
  // - warmCrescent concentrates saturated gold-white along 12:00-3:15
  float litMask = smoothstep(-.95, .32, arcAlign);
  float flankBlue = (.18 + .82 * smoothstep(-.98, .12, arcAlign)) * (1. - .86 * smoothstep(.38, .78, arcAlign));
  float warmCrescent = smoothstep(.34, .82, arcAlign);
  float warmCore = pow(max(0., arcAlign), 2.8);
  float sunPeak = pow(max(0., alignment), 6.5);

  vec3 sapphire = vec3(.14, .52, 1.0);
  vec3 iceBlue = vec3(.68, .90, 1.0);
  vec3 richGold = vec3(1.0, .56, .14);
  vec3 warmGold = vec3(1.0, .72, .28);
  vec3 pureWhite = vec3(1.0, .98, .92);

  if (outside) {
    // Razor-sharp incandescent limb line: continuous cool-blue dark side -> electric flanks -> pure white-gold.
    vec3 rimCol = mix(sapphire, iceBlue, .44 + .48 * litMask);
    rimCol = mix(rimCol, warmGold, warmCrescent);
    rimCol = mix(rimCol, pureWhite, clamp(warmCrescent * .68 + sunPeak * .60, 0., 1.));

    // High-energy crisp horizon edge with an unbroken cool-blue baseline at 7:30.
    float tight = (.26 + .96 * litMask + 2.55 * warmCrescent + 1.35 * sunPeak)
                * exp(-h / (.42 + .18 * litMask + .52 * warmCrescent));

    // Luminous sapphire-blue atmospheric aura wrapping smoothly 360 deg (stronger on flanks, gentler on dark side).
    float midBlue = (.045 + .43 * flankBlue) * exp(-h / (2.7 + 1.4 * litMask));
    float softBlue = (.014 + .11 * flankBlue) * exp(-h / 7.8);
    vec3 halo = rimCol * tight + sapphire * (midBlue + softBlue);

    // Rich, saturated golden-amber solar bloom tightly hugging the 12:00-3:15 crescent.
    halo += warmGold * (.68 * warmCrescent + .24 * warmCore) * exp(-h / 2.3);
    halo += richGold * (.24 * warmCrescent + .09 * warmCore) * exp(-h / 6.4);

    // Delicate optical solar bloom & silky diffraction rays behind the 1:25 limb.
    vec2 limbPt = direction * (135. + h);
    vec2 tangentPt = source * 135.;
    float tangentDist = length(limbPt - tangentPt);

    float solarBloom = exp(-tangentDist * .11) * .72 + exp(-tangentDist * .040) * .17;

    vec2 offset = limbPt - source * 126.;
    float offLen = length(offset);
    vec2 offDir = offset / max(.001, offLen);
    float distOut = max(0., offLen - 9.);

    // Primary silky diagonal flare (~30 deg)
    vec2 ray1 = vec2(.86603, .50000);
    float d1 = max(0., dot(offDir, ray1));
    float shaft1 = (pow(d1, 130.) * .155 + pow(d1, 34.) * .030) * exp(-distOut * .019);

    // Secondary soft upward shimmer (~68 deg)
    vec2 ray2 = vec2(.37461, .92718);
    float d2 = max(0., dot(offDir, ray2));
    float shaft2 = (pow(d2, 155.) * .072 + pow(d2, 42.) * .015) * exp(-distOut * .026);

    // Fine central streak (~48 deg)
    float d3 = max(0., dot(offDir, source));
    float shaft3 = pow(d3, 185.) * .062 * exp(-distOut * .024);

    // Gentle warm diffuse veil right behind the sunrise peak
    float softFan = pow(max(0., dot(offDir, normalize(vec2(.72, .69)))), 8.5)
                  * .036 * exp(-distOut * .030);

    float rayMask = smoothstep(.16, .66, alignment);
    vec3 glareCol = mix(warmGold, pureWhite, .46);
    halo += glareCol * (solarBloom + shaft1 + shaft2 + shaft3 + softFan) * rayMask;

    return halo * (1. - smoothstep(74., 108., h));
  }

  // Inside the globe: razor-sharp rim + saturated jewel-like edge glow ONLY.
  // Fast decay keeps h > 8 pure obsidian so interior continents and stock lights stay crisp.
  vec3 edgeCol = mix(iceBlue, warmGold, warmCrescent);
  edgeCol = mix(edgeCol, pureWhite, clamp(warmCrescent * .70 + sunPeak * .58, 0., 1.));

  vec3 rim = edgeCol * (.26 + 1.02 * litMask + 2.65 * warmCrescent + 1.40 * sunPeak)
           * exp(-h / (.22 + .12 * litMask + .34 * warmCrescent));

  // Crisp sapphire-blue Fresnel hug wrapping smoothly all around (peaks on flanks, remains legible on dark side).
  vec3 blueWrap = sapphire * (.07 + .56 * flankBlue) * exp(-h * .46)
                + vec3(.06, .22, .48) * (.025 + .18 * flankBlue) * exp(-h * .17);

  // Rich golden-amber inner bounce strictly hugging the sunlit rim (never muddying the globe center).
  vec3 warmWrap = warmGold * (.68 * warmCrescent + .22 * warmCore) * exp(-h * .42)
                + richGold * (.24 * warmCrescent + .08 * warmCore) * exp(-h * .18);

  return rim + blueWrap + warmWrap;
}
