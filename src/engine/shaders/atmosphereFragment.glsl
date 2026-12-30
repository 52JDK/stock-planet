varying vec3 p;
uniform float farView, orbit;

void main() {
  vec3 ray = normalize(p - cameraPosition);
  vec3 tangent = cameraPosition - dot(cameraPosition, ray) * ray;
  float h = max(0., length(tangent) - 135.);
  vec2 screen = normalize((mat3(viewMatrix) * tangent).xy);
  // Smooth exponential highlight roll-off preserves crisp pure-white limb peaks and clean saturated bloom.
  vec3 halo = orbitalLight(screen, h * mix(2.3,1.,orbit), true);
  vec3 soft = 1. - exp(-halo * 1.15 * farView * mix(.45,1.,orbit));
  soft += screenDither(gl_FragCoord.xy) * (0.75 / 255.0) * smoothstep(0.0, 0.04, max(soft.r, max(soft.g, soft.b)));
  gl_FragColor = vec4(clamp(soft, 0.0, 1.0), 1.);
}
