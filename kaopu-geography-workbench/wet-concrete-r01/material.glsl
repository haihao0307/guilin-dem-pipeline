float concreteHash(vec2 cell) {
  vec3 h = fract(vec3(cell.xyx) * vec3(.1031, .11369, .13787));
  h += dot(h, h.yzx + 19.19);
  return fract((h.x + h.z) * h.y);
}
float concreteNoise(vec2 point) {
  vec2 cell = floor(point), f = fract(point);
  vec2 u = f * f * (3. - 2. * f);
  return mix(mix(concreteHash(cell), concreteHash(cell + vec2(1,0)), u.x),
    mix(concreteHash(cell + vec2(0,1)), concreteHash(cell + 1.), u.x), u.y);
}
float concreteGrain(vec2 point) {
  return .56 * concreteNoise(point) + .27 * concreteNoise(point * 2.07)
    + .12 * concreteNoise(point * 4.19) + .05 * concreteNoise(point * 8.13);
}
float concreteSeams(vec2 point) {
  vec2 cell = floor(point), fraction = fract(point);
  vec2 distances = vec2(20.);
  for (int j = -1; j <= 1; ++j) for (int i = -1; i <= 1; ++i) {
    vec2 offset = vec2(i,j);
    vec2 seed = vec2(concreteHash(cell + offset), concreteHash(cell + offset + 47.));
    vec2 delta = offset + .15 + .7 * seed - fraction;
    float distanceSquared = dot(delta, delta);
    distances.y = min(distances.y, max(distances.x, distanceSquared));
    distances.x = min(distances.x, distanceSquared);
  }
  return 1. - smoothstep(.008,.068,sqrt(distances.y) - sqrt(distances.x));
}
float concreteHeight(vec2 point) {
  float wear = concreteGrain(point * .52);
  float fissure = concreteSeams(point * 1.13 + vec2(wear * .24));
  return .62 * wear + .38 * concreteGrain(point * 14.) - .13 * fissure;
}
vec3 concreteSky(vec3 direction) {
  float height = clamp(direction.y,0.,1.);
  vec3 light = normalize(vec3(.34,.25,.53));
  float sun = pow(max(dot(direction,light),0.),42.);
  return mix(vec3(.69,.72,.73),vec3(.19,.37,.61),pow(height,.46)) + vec3(1.2,.86,.52)*sun;
}
vec3 renderConcrete(vec2 pixel, vec2 resolution, float clock) {
  vec2 uv = (2. * pixel - resolution) / resolution.y;
  vec3 eye = vec3(-3.55,1.48,clock*.7-3.55);
  vec3 forward = normalize(vec3(3.55,-1.48,3.55));
  vec3 side = normalize(cross(forward,vec3(0,1,0)));
  vec3 ray = normalize(forward * 3.5 + side * uv.x + cross(side,forward) * uv.y);
  if (ray.y >= -.0001) return concreteSky(ray);
  float travel = -eye.y / ray.y;
  vec2 point = (eye + ray * travel).xz;
  float level = concreteHeight(point);
  float waterline = mix(.40,.57,.5 + .5*sin(clock*.5));
  float wet = 1. - smoothstep(waterline-.045,waterline+.025,level);
  float water = 1. - smoothstep(waterline-.11,waterline-.025,level);
  float stepSize = max(.003,travel/resolution.y*.75);
  float slopeX = (concreteHeight(point + vec2(stepSize,0.)) - level) / stepSize;
  float slopeZ = (concreteHeight(point + vec2(0.,stepSize)) - level) / stepSize;
  vec3 normal = normalize(vec3(-slopeX*.043,1.,-slopeZ*.043));
  normal = normalize(mix(normal,vec3(0,1,0),water*.96));
  vec3 light = normalize(vec3(.34,.25,.53));
  float roughness = mix(.86,.085,wet);
  float direct = max(dot(normal,light),0.);
  float highlight = pow(max(dot(normal,normalize(light-ray)),0.),mix(10.,178.,1.-roughness));
  float fresnel = .04 + .96*pow(1.-max(dot(-ray,normal),0.),5.);
  vec3 base = mix(vec3(.25,.245,.228),vec3(.56,.545,.51),clamp(level,0.,1.));
  base *= mix(1.,.48,wet);
  vec3 color = base * (.33 + direct*.74);
  color += concreteSky(reflect(ray,normal)) * fresnel * mix(.16,.82,wet);
  color += vec3(1.13,.91,.70) * highlight * mix(.07,.85,wet);
  color = mix(color,concreteSky(ray),1.-exp(-travel*.009));
  return pow(clamp(color,0.,1.),vec3(1./2.2));
}
