attribute vec3 aColor;
attribute float aSpacing;
attribute float aSize;
attribute float aAlpha;
attribute float aSeed;
varying vec3 vColor;
varying float vAlpha;
varying float vDistant;
uniform float uTime;
uniform float uPixelRatio;
uniform float uViewHeight;
uniform float uOverview;
uniform float uFiltered;
uniform float uFocus;
uniform vec3 uFocusPosition;

void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.);
  float viewCos = dot(normalize(position), normalize(cameraPosition - position));
  if (viewCos < -.04) {
    gl_PointSize = 0.;
    gl_Position = vec4(2., 2., 2., 1.);
    return;
  }

  // Keep small caps legible at market scale, then shrink to pinpoints in orbit.
  float pxPerUnit = .5 * uViewHeight * projectionMatrix[1][1] / max(1., -mv.z);
  vDistant = 1. - smoothstep(3., 11., pxPerUnit);
  float prominence = smoothstep(2., 8., aSize);
  float farSize = (1.85 + 2.45 * prominence + .55 * aAlpha) * clamp(sqrt(pxPerUnit * .40), .55, 1.15);
  float nearSize = (2.9 + .53 * aSize) * clamp(sqrt(pxPerUnit / 19.), .85, 2.);
  float width = mix(nearSize, farSize, vDistant);
  gl_PointSize = max(2., uPixelRatio * width);

  vColor = aColor;
  float dim = uFocus * step(.001, distance(position, uFocusPosition));
  // Let the strongest lights stand out over a faint field of small caps.
  float energy = .045 + .55 * aAlpha + .65 * prominence;
  float orbitAlpha = min(.98, energy) * mix(1., aSpacing, uOverview);
  float alpha = mix(.55 + .45 * aAlpha, orbitAlpha, vDistant);
  alpha = mix(alpha, aAlpha, uFiltered);
  float limbFade = mix(1., smoothstep(.015, .42, viewCos), vDistant);
  vAlpha = alpha * limbFade * (1. - .38 * dim) * (.98 + .02 * sin(uTime * 1.2 + aSeed));
  gl_Position = projectionMatrix * mv;
}
