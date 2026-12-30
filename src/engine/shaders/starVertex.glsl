attribute vec3 aColor;
attribute float aSize;
attribute float aBrightness;
varying vec3 vColor;
varying float vBrightness;
varying float vSize;
varying float vPhase;
uniform float uPixelRatio;

void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  float scaled = aSize * uPixelRatio;
  gl_PointSize = scaled < 1.9 ? 1.0 : floor(scaled + 0.5);
  vColor = aColor;
  vBrightness = aBrightness;
  vSize = clamp((gl_PointSize / uPixelRatio - 1.0) / 8.0, 0.0, 1.0);
  vPhase = fract(sin(dot(position.xyz, vec3(12.9898, 78.233, 37.719))) * 43758.5453) * 6.2831853;
}
