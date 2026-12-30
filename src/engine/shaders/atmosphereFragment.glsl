varying vec3 p;
uniform float farView, orbit;

void main() {
  vec3 ray = normalize(p - cameraPosition);
  vec3 tangent = cameraPosition - dot(cameraPosition, ray) * ray;
  float h = max(0., length(tangent) - 135.);
  vec3 blue = mix(.075, 1., farView)
            * (vec3(.048, .41, .76) * exp(-h * 1.15) + vec3(.34, .78, .98) * exp(-h * 9.5));
  vec2 screen = normalize((mat3(viewMatrix) * tangent).xy);
  // Linear-near-zero exponential shoulder preserves delicate gossamer sunbeam tails without muddy toe crush.
  vec3 orbitHalo = 1.0 - exp(-orbitalLight(screen, h, true) * 1.05);
  vec3 soft = mix(blue / (1. + blue * .42), orbitHalo, orbit);
  soft += screenDither(gl_FragCoord.xy) * (0.75 / 255.0) * smoothstep(0.0, 0.04, max(soft.r, max(soft.g, soft.b)));
  gl_FragColor = vec4(clamp(soft, 0.0, 1.0), 1.);
}
