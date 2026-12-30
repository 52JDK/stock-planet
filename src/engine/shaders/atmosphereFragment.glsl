varying vec3 p;
uniform float farView, orbit;

void main() {
  vec3 ray = normalize(p-cameraPosition);
  vec3 tangent = cameraPosition - dot(cameraPosition,ray)*ray;
  float h = max(0.,length(tangent)-135.);
  vec3 blue = mix(.075,1.,farView)*(vec3(.045,.39,.72)*exp(-h*1.18)+vec3(.33,.76,.95)*exp(-h*10.));
  vec2 screen = normalize((mat3(viewMatrix)*tangent).xy);
  gl_FragColor=vec4(mix(blue,orbitalLight(screen,h,true),orbit),1.);
}
