// What honey mirrors, how it takes the light and how it lets the floor through. Shared by the baked honey and the stains, so that they read as one liquid.
/** d is where the skin mirrors to, level where a level skin at the same spot would. Everything counts from there, so the picture holds
    all over the screen: level skin shows a soft half-tone, a little tilt one way the big light with its hard edge, the other way a slow fade into the dark. */
vec3 honeyMirror(vec3 d, vec3 level) {
  float u = d.y - level.y; vec2 a = d.xz / max(length(d.xz), 1e-4), b = level.xz / max(length(level.xz), 1e-4); float across = a.x * b.y - a.y * b.x, ahead = dot(a, b);
  float side = smoothstep(0.62, 0.57, abs(across - 0.06)) * smoothstep(-0.1, 0.1, ahead);
  float soft = 0.08 + 0.12 * smoothstep(-0.7, 0.5, u) + 0.10 * smoothstep(-0.9, 0.9, across) * smoothstep(-0.5, 0.3, u);
  float half_ = 0.20 * smoothstep(-0.14, 0.05, u) * smoothstep(-0.75, -0.1, across);
  float lean = u + 0.05 * across, big = (0.42 * smoothstep(0.03, 0.17, lean) + 0.58 * smoothstep(0.125, 0.165, lean)) * smoothstep(0.46, 0.32, u) * side * (0.55 + 0.45 * smoothstep(0.08, 0.26, u) + 0.12 * across);
  float frame = 0.30 * smoothstep(0.03, 0.02, abs(across - 0.70)) * smoothstep(0.0, 0.3, ahead) * smoothstep(-0.4, -0.1, u);
  float high = 0.30 * smoothstep(0.50, 0.53, u) * smoothstep(0.62, 0.58, u);
  float hot = smoothstep(0.075, 0.055, abs(across + 0.78)) * smoothstep(0.1, 0.4, ahead + 0.4) * smoothstep(-0.45, -0.3, u) * smoothstep(0.35, 0.2, u);
  float glint = smoothstep(0.9960, 0.9985, dot(d, normalize(vec3(-0.35, 0.80, 0.48)))) + smoothstep(0.9970, 0.999, dot(d, normalize(vec3(-0.62, 0.62, -0.30))));
  // Soft light comes back coloured by the honey, the lamps themselves stay almost white.
  return vec3(1.0, 0.44, 0.10) * (soft + half_) * 0.75 + vec3(1.0, 0.64, 0.28) * (big + frame + high) + vec3(2.2, 1.45, 0.62) * hot + vec3(6.4, 5.4, 3.9) * glint;
}
/** Light goes in and comes out all over, so honey never turns black in the shade nor burns out in the light. */
vec3 honeyBody(vec3 lit, vec3 body) {
  float much = lit.r / max(body.r, 1e-4), rest = max(much - 1.2, 0.0); return body * (0.24 + 0.92 * min(much, 1.2) + 0.60 * rest / (1.0 + 0.25 * rest));
}
/** The room behind, bent by the skin. The further light travels in honey the redder it gets: blue goes first, then green. a is 0 where no picture is given. */
vec4 honeyThrough(sampler2D room, vec2 pixel, vec3 skin, float solid, float facing) {
  vec4 seen = texture2D(room, clamp(pixel / vec2(textureSize(room, 0)) - skin.xy * (0.018 + 0.030 * solid), 0.002, 0.998));
  return vec4(seen.rgb * exp(-(0.42 + 1.7 * solid + 0.7 * (1.0 - facing)) * vec3(0.06, 0.72, 3.4)), seen.a);
}
/** Honey by depth: gold where it is thin, amber, then a deep brown orange. */
vec3 honeyTone(vec3 thin, vec3 mid, vec3 deep, float solid) { return mix(mix(thin, mid, smoothstep(0.0, 0.55, solid)), deep, smoothstep(0.45, 1.0, solid)); }
