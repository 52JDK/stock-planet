varying vec3 vColor;
varying float vAlpha;
varying float vDistant;

void main() {
  float r = length(gl_PointCoord - vec2(.5));
  // Close-up keeps a crisp dark-rimmed disk for picking; distant orbit adds a subtle
  // luminous core + soft optical halo so stock lights sparkle cleanly over the obsidian globe.
  float aa = min(.18, .52 * fwidth(r));
  float disk = 1. - smoothstep(.31 - aa, .31 + aa, r);
  float rim = 1. - smoothstep(.44 - aa, .44 + aa, r);
  float core = exp(-r * r * 30.0);
  float halo = exp(-r * 6.2) * (1. - smoothstep(.32, .50, r));
  float pin = clamp(core * .92 + halo * .68, 0., 1.);
  vec3 base = linearToOutputTexel(vec4(vColor, 1.)).rgb;
  // Brightest movers get a whisper of incandescent highlight at the very center in orbit.
  vec3 distantCol = mix(base, mix(base, vec3(1., .97, .92), .42 * smoothstep(.55, 1., vAlpha)), core * .65);
  vec3 nearCol = mix(vec3(.01, .035, .065), base, disk);
  vec3 color = mix(nearCol, distantCol, vDistant);
  gl_FragColor = vec4(color, vAlpha * mix(rim, pin, vDistant));
}
