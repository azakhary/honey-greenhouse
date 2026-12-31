// Reads a baked honey frame. The layout is described in bake/bake.py.
ivec3 vatTexel(int i) {
  int w = int(vatWidth + 0.5);
  return ivec3(texelFetch(vat, ivec2(i % w, i / w), 0).rgb * 255.0 + 0.5);
}
// vatSpan is how many frames would pass in the life of the particle: more than there are holds the last one.
// Nearest topology, plus two independently baked position fields per key.
// Unlike indices, these offsets always address vertices of the current mesh.
int vatVertex() {
  int frame = clamp(int(floor(nfxParticleLife * vatSpan + 0.5)), 0, int(vatFrames + 0.5) - 1);
  int start = frame * int(vatStride + 0.5);
  ivec3 c = vatTexel(start + int(vatVerts + 0.5) * 3 + int(corner + 0.5));
  return start + (c.r + c.g * 256 + c.b * 65536) * 3;
}
vec3 vatPosition(int v) {
  int stride=int(vatStride+.5), count=int(vatFrames+.5), n=int(vatVerts+.5);
  int frame=v/stride, i=(v-frame*stride)/3;
  float dt=clamp(nfxParticleLife*vatSpan-float(frame),-.5,.5);
  int extra=count*stride+(frame*2+(dt>0.?1:0))*n+i;
  vec3 d=(vec3(vatTexel(extra))-128.)/127.;
  vec3 motion=i==0?vec3(0.):d*abs(d)*(.64*3.*abs(dt));
  return motion + vatLow + vec3(vatTexel(v) * 256 + vatTexel(v + 1)) / 65535.0 * vatSize;
}
/** xyz the normal, w the thickness. */
vec4 vatShape(int v) {
  vec3 s = vec3(vatTexel(v + 2)) / 255.0;
  vec2 f = s.xy * 2.0 - 1.0;
  vec3 n = vec3(f, 1.0 - abs(f.x) - abs(f.y));
  float t = max(-n.z, 0.0);
  n.xy += vec2(n.x >= 0.0 ? -t : t, n.y >= 0.0 ? -t : t);
  return vec4(normalize(n), s.z);
}
