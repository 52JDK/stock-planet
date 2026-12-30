attribute vec3 aColor;
attribute float aSpacing;
attribute float aSize;
attribute float aAlpha;
attribute float aSeed;
varying vec3 vColor;
varying float vAlpha;
varying float vDefocus;
varying float vGlow;
uniform float uTime;
uniform float uPixelRatio;
uniform float uOverview;
uniform float uFocus;
uniform vec3 uFocusPosition;

void main() {
  float twinkle = .90+.10*sin(uTime*2.4+aSeed);
  vec4 mv = modelViewMatrix*vec4(position,1.);
  float k = smoothstep(60.,350.,-mv.z);
  vColor = aColor;
  vDefocus = uFocus * step(.001, distance(position, uFocusPosition));
  float nearSize = aSize*min(2.6,56./max(7.,-mv.z));
  // Give a soft glow aura to stocks with strong price moves (high luminance),
  // while calm large-cap dots stay crisp so size cleanly reads as market cap.
  vGlow = k * smoothstep(0.58, 0.96, aAlpha);
  float width = mix(nearSize, 1.85 + aSize * 0.58, k);
  gl_PointSize = uPixelRatio * width * (1.+vGlow*1.5) * mix(1.,1.8,vDefocus);
  float viewCos = dot(normalize(position),normalize(cameraPosition-position));
  if (viewCos < -0.04) {
    gl_PointSize = 0.0;
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  float limbFade = mix(1.,smoothstep(.015,.42,viewCos),k);
  vAlpha = aAlpha*mix(twinkle,.58,k)*mix(1.,aSpacing,uOverview)*limbFade;
  gl_Position = projectionMatrix*mv;
}
