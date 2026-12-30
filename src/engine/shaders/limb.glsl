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

// View-relative light matched to cinematic backlit orbital sunrise:
// radiant warm gold-white crescent (12:00-3:15), electric ice-blue flanks,
// dark obsidian shadow side, and smooth volumetric sunbeams emerging from behind the 1:15 limb.
// h is radial distance to the tangent ray, in world units, on either side.
vec3 orbitalLight(vec2 direction, float h, bool outside) {
  // Ray vertex sits near 1:15 (~51 deg); sunlit crescent centers near ~40 deg (12:00-3:15).
  const vec2 source = vec2(.62932, .77715);
  const vec2 arcCenter = vec2(.76604, .64279);
  float alignment = dot(direction, source);
  float arcAlign = dot(direction, arcCenter);

  float blueArc = smoothstep(-.72, .58, arcAlign);
  // Peaks cleanly along the 9:30-11:45 and 3:20-5:30 flanks right where the warm crescent hands off.
  float flankBlue = smoothstep(-.82, .22, arcAlign) * (1. - .68 * smoothstep(.46, .88, arcAlign));
  float warmCrescent = smoothstep(.34, .82, arcAlign);
  float warmWide = pow(max(0., arcAlign), 2.1);
  float hotCore = pow(max(0., alignment), 6.5);

  vec3 electricBlue = vec3(.20, .60, 1.0);
  vec3 paleCyan = vec3(.66, .89, 1.0);
  vec3 warmGold = vec3(1.0, .76, .42);
  vec3 softAmber = vec3(.86, .52, .24);
  vec3 whiteHot = vec3(1.0, .97, .89);
  vec3 rayPearl = vec3(1.0, .89, .75);

  if (outside) {
    // Crisp electric-blue flanks handing off into the radiant warm gold-white crescent.
    vec3 rimCol = mix(electricBlue, paleCyan, .35 + .45 * blueArc);
    rimCol = mix(rimCol, warmGold, warmCrescent * .95);
    rimCol = mix(rimCol, whiteHot, clamp(warmCrescent * .72 + hotCore * .55, 0., 1.));

    float tight = (.075 + .82 * blueArc + 1.55 * warmCrescent + .65 * hotCore)
                * exp(-h / (.52 + .28 * blueArc + .65 * warmCrescent));
    // Rich electric-blue atmospheric aura on the flanks + subtle dark-side fade.
    float midBlue = (.018 + .32 * flankBlue) * exp(-h / (4.2 + 2.2 * blueArc));
    vec3 halo = rimCol * tight + electricBlue * midBlue;

    // Warm golden-peach atmospheric aura hugging the 12:00-3:15 crescent and diffusing into twilight.
    halo += warmGold * (.42 * warmCrescent + .11 * warmWide) * exp(-h / 2.8);
    halo += mix(softAmber, warmGold, .55) * (.115 * warmCrescent + .032 * warmWide) * exp(-h / 8.8);

    // Volumetric sunbeams emerging from slightly behind the limb (R=120) so rays never pinch
    // to a sharp geometric triangle at h=0, dissolving organically through a soft solar haze.
    vec2 limbPt = direction * (135. + h);
    vec2 rayOrigin = source * 120.;
    vec2 offset = limbPt - rayOrigin;
    float offLen = length(offset);
    vec2 offDir = offset / max(.001, offLen);
    float distOut = max(0., offLen - 15.);

    // Soft diffused solar haze around the 1:15 tangent point that melts the ray roots smoothly.
    float tangentDist = length(limbPt - source * 135.);
    float softHaze = exp(-tangentDist * .038) * .21 + exp(-tangentDist * .11) * .36;

    // Ray 1 (~28 deg): long, silky diagonal beam stretching toward upper-right space.
    vec2 ray1 = vec2(.88295, .46947);
    float d1 = max(0., dot(offDir, ray1));
    float shaft1 = (pow(d1, 82.) * .185 + pow(d1, 22.) * .052) * exp(-distOut * .0112);

    // Ray 2 (~76 deg): softer straight beam rising steeply toward the top edge.
    vec2 ray2 = vec2(.24192, .97030);
    float d2 = max(0., dot(offDir, ray2));
    float shaft2 = (pow(d2, 95.) * .105 + pow(d2, 26.) * .030) * exp(-distOut * .0142);

    // Ray 3 (~46 deg): subtle micro-streak keeping clear dark space in the V-gap.
    vec2 ray3 = vec2(.69466, .71934);
    float shaft3 = pow(max(0., dot(offDir, ray3)), 220.) * .040 * exp(-distOut * .019);

    // Ray 4 (~11 deg): gentle lower-right horizon flare.
    vec2 ray4 = vec2(.98163, .19081);
    float shaft4 = pow(max(0., dot(offDir, ray4)), 85.) * .052 * exp(-distOut * .017);

    float rayMask = smoothstep(.08, .56, alignment);
    vec3 beams = rayPearl * (shaft1 + shaft2 + shaft3 + shaft4)
               + mix(warmGold, whiteHot, .55) * softHaze;
    halo += beams * rayMask;

    return halo * (1. - smoothstep(185., 235., h));
  }

  // Inside the globe: radiant warm gold-white crescent + understated velvety bronze bounce,
  // vibrant electric-blue flanks, and an ultra-faint midnight hairline on the obsidian dark side.
  float depth = sqrt(h);
  vec3 edgeCol = mix(paleCyan, warmGold, warmCrescent * .95);
  edgeCol = mix(edgeCol, whiteHot, clamp(warmCrescent * .74 + hotCore * .52, 0., 1.));

  // Luminous golden-white horizon band spanning 12:00-3:15 and tapering cleanly into blue flanks.
  vec3 rim = edgeCol * (.09 + .88 * blueArc + 1.65 * warmCrescent + .78 * hotCore)
           * exp(-h / (.25 + .18 * blueArc + .48 * warmCrescent));

  // Vibrant electric-blue inner Fresnel on flanks (nearly zero on the dark anti-solar side).
  vec3 blueWrap = electricBlue * (.045 + .52 * flankBlue) * exp(-1.18 * depth)
                + vec3(.05, .16, .34) * (.02 + .22 * flankBlue) * exp(-h * .085);

  // Warm gold-to-velvety-espresso inner scatter in the sunlit upper-right quadrant.
  vec3 warmInner = warmGold * (.48 * warmCrescent) * exp(-h * .25)
                 + softAmber * (.21 * warmCrescent + .095 * warmWide) * exp(-h * .072)
                 + vec3(.28, .15, .075) * (.13 * warmWide + .055 * smoothstep(-.1, .9, arcAlign)) * exp(-h * .025);

  return rim + blueWrap + warmInner;
}
