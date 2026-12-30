varying vec3 vColor;
varying float vCoverage;
varying float vDistant;
varying float vIntensity;
varying float vRadius;
varying float vExtent;

void main() {
  vec2 p = (gl_PointCoord * 2. - 1.) * vExtent;
  float d = length(p);
  if (d >= vExtent) discard;

  // A diffuse body with a pin of light. Only the body follows market cap.
  float r = d / max(.72, vRadius);
  float body = exp(-1.85 * r * r);
  float pin = exp(-1.12 * d * d);
  float hot = smoothstep(.61, 1., vIntensity);
  float halo = exp(-d * .52) * vIntensity * mix(.46, .14, vDistant);
  vec2 axis = abs(p);
  float spike = exp(-min(axis.x, axis.y) * 4.5 - d * .38);
  float rays = spike * smoothstep(.963, 1., vIntensity) * (1. - vDistant);
  float light = max(body, pin) + halo + rays;
  float fade = 1. - smoothstep(.72 * vExtent, vExtent, d);
  vec3 tint = linearToOutputTexel(vec4(vColor, 1.)).rgb;
  vec3 color = mix(tint, vec3(1., .985, .96), hot * pin * .78);
  gl_FragColor = vec4(color, min(light, 1.) * fade * vCoverage);
}
