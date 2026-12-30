varying vec3 p;
uniform float farView, orbit;

void main() {
  vec3 ray = normalize(p - cameraPosition);
  vec3 tangent = cameraPosition - dot(cameraPosition, ray) * ray;
  float h = max(0., length(tangent) - 135.);
  vec3 blue = mix(.075, 1., farView)
            * (vec3(.048, .41, .76) * exp(-h * 1.15) + vec3(.34, .78, .98) * exp(-h * 9.5));
  vec2 screen = normalize((mat3(viewMatrix) * tangent).xy);
  vec3 hdr = mix(blue, orbitalLight(screen, h, true), orbit);
  // Soft HDR shoulder compression for additive halo so the sunrise crown stays luminous
  // and amber-edged instead of clipping to flat white.
  vec3 soft = hdr / (1.0 + hdr * 0.42);
  soft += screenDither(gl_FragCoord.xy) * (0.75 / 255.0) * smoothstep(0.0, 0.04, max(soft.r, max(soft.g, soft.b)));
  gl_FragColor = vec4(clamp(soft, 0.0, 1.0), 1.);
}
