// Light that would lie on the back of the caster gives way to him: whatever is nearer to the camera than he is, or goes
// right through him, thins out around his body. `caster` is his feet, and 1 while he stands there.
float aside(vec3 p) {
  vec2 line = caster.xz - cameraPosition.xz, q = p.xz - cameraPosition.xz;
  float far = max(length(line), .01);
  vec2 d = line / far;
  float along = dot(q, d), off = abs(q.x * d.y - q.y * d.x) * far / max(along, .3);
  float before = smoothstep(far + .55, far + .25, along), tall = smoothstep(2.1, 1.8, p.y - caster.y);
  return 1. - before * tall * smoothstep(.62, .30, off) * caster.w;
}
