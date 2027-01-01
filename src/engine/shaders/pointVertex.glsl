attribute vec3 aColor;
attribute float aSize;
attribute float aAlpha;
attribute float aSeed;
varying vec3 vColor;
varying float vDistant;
uniform float uReveal, uDensityScale;
uniform float uPixelRatio;
uniform float uViewHeight;
varying float vCoverage;
varying float vIntensity;
varying float vRadius;
varying float vExtent;

void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.);
  float viewCos = dot(normalize(position), normalize(cameraPosition - position));
  if (aSize <= 0. || viewCos < -.04) {
    gl_PointSize = 0.;
    gl_Position = vec4(2., 2., 2., 1.);
    return;
  }

  // Keep small caps legible at market scale, then shrink to pinpoints in orbit.
  float pxPerUnit = .5 * uViewHeight * projectionMatrix[1][1] / max(1., -mv.z);
  vDistant = 1. - smoothstep(4., 13., pxPerUnit);
  // Compensate for the smaller luminous core of the distant sprite.
  float zoom = clamp(sqrt(pxPerUnit / 16.), .85, 1.6);
  float nearSize = aSize * zoom * (1. - .28 * smoothstep(19.,40.,pxPerUnit) * (1. - smoothstep(40.,88.,pxPerUnit)));
  float farSize = max(2.8, aSize * uDensityScale * clamp(sqrt(pxPerUnit * .54), .95, 1.52));
  gl_PointSize = uPixelRatio * mix(nearSize, farSize, vDistant);

  // Match relative luminance in linear RGB. Past the saturated hue's limit
  // add white, rather than clipping red while green continues to brighten.
  float source = dot(aColor, vec3(.2126,.7152,.0722));
  vIntensity = smoothstep(.24, 1., aAlpha);
  float target = .014 + .46 * pow(aAlpha, 2.6);
  vColor = target <= source ? aColor * (target / max(source,.001))
                           : mix(aColor, vec3(1.), (target-source)/max(.001,1.-source));
  vCoverage = mix(1., smoothstep(.015, .42, viewCos), vDistant);
  if (uReveal < 1.) {
    float prominence = smoothstep(2., 12., aSize);
    float sweep = .5 - .5 * dot(normalize(mat3(viewMatrix) * position), vec3(.36, .93, 0.));
    float delay = .54 * sweep + .14 * (1. - prominence) + .09 * fract(aSeed * 17.);
    float spark = smoothstep(delay, delay + .22, uReveal);
    vColor = mix(vec3(1., .79, .48), aColor, spark);
    vCoverage *= smoothstep(.0, .42, spark);
    gl_PointSize *= 1. + 1.9 * spark * (1. - spark);
  }
  gl_Position = projectionMatrix * mv;

  // Keep the market-cap radius independent of the padding for optical effects.
  vRadius = gl_PointSize / uPixelRatio * mix(.31, .14, vDistant);
  vExtent = vRadius + mix(2., 8., vIntensity) * mix(1., .55, vDistant);
  gl_PointSize = 2. * vExtent * uPixelRatio;
}
