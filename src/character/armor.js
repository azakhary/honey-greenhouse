import * as THREE from 'three';

// Shared display-space lighting at the handover from the study to the paint pass.
const studioLight = `
vec3 studio(vec3 n,float tone){
  vec3 L=normalize(vec3(-.53,.79,.66));
  float albedo=smoothstep(-.62,1.12,dot(n,L));
  float sheen=pow(max(0.,dot(n,normalize(L+vec3(0.,0.,1.)))),32.);
  float rim=pow(1.-abs(n.z),2.0);
  vec3 col=mix(vec3(.477,.448,.432),vec3(.978,.958,.916),albedo);
  col=mix(col,col*vec3(.74,.733,.726),min(tone,1.));
  col=mix(col,col*vec3(.38,.374,.388),max(tone-1.,0.));
  col+=.074*sheen+.112*rim+.078*max(0.,n.x)*vec3(.85,.93,1.);
  return col;
}
`

// The key travels with the viewer, so every turnaround view is lit from its upper left as in the drawing.
// From the front it equals the studio's directional light at (-3, 5, 5).
const KEY = new THREE.Vector3(-3, 5, 5).normalize();

const COMMON = /* glsl */`
uniform float uPaint;
${studioLight}
float aa(float e, float x) { float w = fwidth(x) * 0.8 + 1e-4; return smoothstep(e - w, e + w, x); }
// The opening plaster pass keeps the same normals and occlusion as the colour pass.
vec3 plaster(vec3 n, float openness) {
  float k = dot(n, normalize(vec3(-0.50, 0.72, 0.68)));
  float edge = 1.0 - clamp(n.z, 0.0, 1.0);
  vec3 body = mix(vec3(0.29,0.245,0.218), vec3(0.87,0.811,0.713), smoothstep(-0.55, 0.96, k));
  return (body + vec3(.087,.078,.068)*edge*edge) * mix(.51,1.,openness);
}
`;

export function celMaterial() {
  return new THREE.ShaderMaterial({
    name: 'honey-cel',
    uniforms: { uEnamel: { value: 1 }, uKey: { value: KEY.clone() }, uPaint: { value: 1 } },
    vertexShader: /* glsl */`
      attribute vec3 aBase; attribute vec3 aShade; attribute vec4 aFx;
      attribute float aStroke;
      varying float vStroke;
      varying vec3 vN; varying vec3 vView; varying vec3 vBase; varying vec3 vShade; varying vec4 vFx; varying vec3 vObj;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vObj = position; vView = mv.xyz; vN = normalMatrix * normal;
        vBase = aBase; vShade = aShade; vFx = aFx; vStroke = aStroke;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      uniform float uEnamel;
      uniform vec3 uKey;
      varying float vStroke;
      varying vec3 vN; varying vec3 vView; varying vec3 vBase; varying vec3 vShade; varying vec4 vFx; varying vec3 vObj;
      ${COMMON}
      float within(vec2 q, vec2 c, vec2 r) { return 1.0 - aa(0.0, length((q - c) / r) - 1.0); }

      // Shadow shapes drawn on the suit, in model units. x: full shade, y: half tone.
      vec2 drawn(vec3 p) {
        vec2 a = vec2(abs(p.x), p.y);
        float front = step(0.0, p.z), full = 0.0, part = 0.0;
        // cast by visor, chin and helmet: a shallow arc across the collar
        full = max(full, aa(0.0, p.y - mix(1207.0, 1196.0 + 0.0045 * p.x * p.x, front)));
        part = max(part, front * aa(0.0, p.y - (1181.0 + 0.0075 * p.x * p.x)));
        // curved shadow under the bust
        full = max(full, front * within(a, vec2(43.0, 1073.0), vec2(45.0, 27.0)) * (1.0 - within(a, vec2(42.0, 1086.0), vec2(52.0, 30.0))));
        // ribs drawing in to the belt line, then the hollow above the hip
        float d = p.y - 978.0;
        part = max(part, front * aa(0.0, a.x - (25.0 + 0.0105 * d * d)) * step(abs(d), 75.0));
        part = max(part, front * within(a, vec2(0.0, 934.0), vec2(17.0, 36.0)) * (1.0 - within(a, vec2(0.0, 941.0), vec2(20.0, 38.0))));
        // round of the lower abdomen
        part = max(part, front * aa(0.0, 838.0 - p.y) * (1.0 - within(a, vec2(0.0, 842.0), vec2(43.0, 58.0))));
        full = max(full, front * aa(0.0, 806.0 - p.y) * (1.0 - within(a, vec2(0.0, 836.0), vec2(40.0, 62.0))));
        // back: under the wing plates, under the tail, under the seat
        float rear = 1.0 - front;
        full = max(full, rear * within(a, vec2(46.0, 1056.0), vec2(34.0, 18.0)));
        full = max(full, rear * within(a, vec2(0.0, 1048.0), vec2(20.0, 13.0)));
        full = max(full, rear * within(a, vec2(4.0, 846.0), vec2(30.0, 17.0)));
        full = max(full, rear * within(a, vec2(44.0, 806.0), vec2(46.0, 42.0)) * (1.0 - within(a, vec2(42.0, 821.0), vec2(52.0, 44.0))));
        return vec2(full, part);
      }

      void main() {
        vec3 n = normalize(vN);
        vec3 v = isOrthographic ? vec3(0.0, 0.0, 1.0) : normalize(-vView);
        float gloss = vFx.x, metal = vFx.y;
        float open = mix(1.0, vFx.z, smoothstep(.27,.40,uPaint));
        float lum = dot(vBase, vec3(0.2126, 0.7152, 0.0722));

        // two crisp tones plus a deep accent; buried places fall into shade first
        float k = dot(n, uKey) * 0.5 + 0.5 - (1.0 - open) * 0.16;
        float w = fwidth(k) * 0.8 + 0.008;
        float lit = smoothstep(0.585 - w, 0.585 + w, k);
        float deep = 1.0 - smoothstep(0.36 - w * 1.4, 0.36 + w * 1.4, k);
        float halfTone = 1.0 - smoothstep(0.685 - w * 1.6, 0.685 + w * 1.6, k);

        // contact: a crisp shade where a neighbour overlaps, a deep one where it touches
        float aw = fwidth(open) + 0.03;
        lit *= smoothstep(0.50 - aw, 0.50 + aw, open);
        deep = max(deep, 1.0 - smoothstep(0.26 - aw, 0.26 + aw, open));
        if (vFx.w > 1.5) {
          vec2 s2 = drawn(vObj);
          vec2 folds = s2 * smoothstep(.34, .45, uPaint);
          lit *= 1.0 - folds.x;
          halfTone = max(halfTone, folds.y);
        }

        float facing = max(dot(n, v), 0.0), edge = 1.0 - facing;
        halfTone = max(halfTone, aa(0.60, edge) * (1.0 - metal));          // the turning edge of every form

        vec3 c = mix(vShade, mix(vBase, mix(vShade, vBase, 0.48), halfTone), lit);
        c = mix(c, vShade * vec3(0.60, 0.48, 0.48), deep * 0.85);
        c *= mix(0.90, 1.05, smoothstep(0.35, 0.98, k));                  // breath of airbrush inside each tone

        // bounce light that lifts the far, shaded rim
        float back = max(0.0, dot(n, normalize(vec3(0.86, -0.22, 0.20))));
        float bounce = aa(0.70, back * (0.55 + 0.60 * edge)) * (1.0 - lit);
        c += (vBase * 0.26 + vec3(0.010, 0.013, 0.018)) * bounce * (0.4 + 0.6 * open);

        // Establish colour blocks before the moving light starts cutting shadows.
        c = mix(vBase, c, smoothstep(.205, .295, uPaint));
        vec3 matte = c;

        // broad glow, then a hard-edged glint
        float s = dot(n, normalize(uKey + v));
        vec3 hi = mix(vec3(0.17, 0.21, 0.235), vec3(1.0, 0.90, 0.56), smoothstep(0.03, 0.22, lum));
        hi = mix(hi, vec3(0.62, 1.0, 0.93), smoothstep(0.02, 0.10, vBase.b - vBase.r) * smoothstep(0.03, 0.2, lum));
        float gleam = smoothstep(0.35, 0.8, open) * lit;
        c = mix(c, hi, smoothstep(0.90, 0.995, s) * gloss * 0.16 * gleam);
        c = mix(c, hi, aa(mix(0.9985, 0.982, gloss), s) * gloss * 0.58 * gleam);
        c = mix(c, hi * 1.05, aa(0.9955, s) * step(0.7, gloss) * 0.80 * gleam);

        // latex: a second cool strip away from the key
        float latex = step(0.9, gloss) * (1.0 - smoothstep(0.03, 0.09, lum));
        float strip = dot(n, normalize(vec3(0.66, 0.22, 0.72)));
        c = mix(c, vec3(0.085, 0.108, 0.125), latex * aa(0.982, strip) * 0.75 * open);

        // machined bronze: stacked horizon bands
        vec3 r = reflect(-v, n);
        float m = r.y + 0.22 * r.x;
        c = mix(c, vBase * 1.9 + vec3(0.05, 0.035, 0.02), metal * aa(0.44, m) * (1.0 - aa(0.76, m)) * 0.55 * open);
        c = mix(c, vShade * 0.55, metal * aa(-0.42, m) * (1.0 - aa(-0.14, m)) * 0.55);

        // Metal takes the light before lacquer and rubber.
        float polish = smoothstep(.671 - .032*metal, .79 - .08*metal, uPaint);
        c = mix(matte, c, polish);

        // warm contact shade
        c *= mix(vec3(0.56, 0.42, 0.42), vec3(1.0), smoothstep(0.0, 0.62, open));

        // The pen moves along the sewn lines first, then paints the highlights.
        if (vFx.w > .5 && vFx.w < 1.5) {
          float begin = lum>.21 ? .67 : .532;
          if (vStroke > smoothstep(begin, begin+(lum>.21?.116:.085), uPaint)) discard;
          c = vBase;
        }
        // Activate one pigment family at a time, independent of screen position.
        float start = metal>.5 ? .045 : lum<.055 ? .0 : vBase.g>vBase.r ? .135 : .09;
        c = mix(plaster(n, vFx.z), c, smoothstep(start, start+.065, uPaint));
        gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
        #include <colorspace_fragment>
        // A single broad colour pass follows the chin up the dome.
        float offset = .24 * smoothstep(1224.,1480.,vObj.y);
        float coat = smoothstep(offset,offset+.76,uEnamel);
        gl_FragColor.rgb=mix(studio(n,0.),gl_FragColor.rgb,coat);
      }`,
  });
}

export function inkMaterial() {
  return new THREE.ShaderMaterial({
    name: 'honey-ink',
    side: THREE.BackSide,
    uniforms: { uWidth: { value: 1 } },
    vertexShader: /* glsl */`
      uniform float uWidth;
      attribute vec3 aInk; attribute float aWidth;
      varying vec3 vInk;
      void main() {
        vInk = aInk;
        vec4 mv = modelViewMatrix * vec4(position + normal * aWidth * uWidth, 1.0);
        mv.z -= 1.7*length(modelViewMatrix[0].xyz);      // sit just behind the paint, so hulls of sunk parts cannot speckle through a neighbour
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      varying vec3 vInk;
      uniform float uWidth;
      void main() {
        if (uWidth <= .0) discard;
        gl_FragColor = vec4(vInk, 1.0);
        #include <colorspace_fragment>
      }`,
  });
}

export function visorMaterial() {
  return new THREE.ShaderMaterial({
    name: 'honey-visor',
    uniforms: { uSlant: { value: new THREE.Vector2(0, 0) }, uPaint: { value: 1 } },
    vertexShader: /* glsl */`
      varying vec3 vN; varying vec3 vObj; varying vec3 vView;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vObj = position; vView = mv.xyz; vN = normalMatrix * normal;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      uniform vec2 uSlant;
      varying vec3 vN; varying vec3 vObj; varying vec3 vView;
      ${COMMON}
      void main() {
        vec3 n = normalize(vN);
        vec3 v = isOrthographic ? vec3(0.0, 0.0, 1.0) : normalize(-vView);
        vec2 m = n.xy;                                                    // reflections live in view space
        vec2 q = (vObj.xy - vec2(0.0, 1326.0)) / vec2(80.0, 84.0);         // paint lives on the glass
        float edge = 1.0 - max(dot(n, v), 0.0);

        // obsidian top melting into ember brown
        float low = 1.0 - smoothstep(-1.0, 0.25, q.y);
        vec3 c = mix(vec3(0.0050, 0.0055, 0.0075), vec3(0.085, 0.036, 0.015), low * low);
        c += vec3(0.13, 0.052, 0.016) * (1.0 - smoothstep(0.0, 0.75, length((q - vec2(0.12, -0.78)) * vec2(0.9, 1.5))));
        vec3 graphite = vec3(.018,.021,.024);
        c = mix(graphite,c,smoothstep(.64,.78,uPaint));

        // soft sky pool and its crisp lower lip
        float pool = length((m - vec2(0.22 - uSlant.x * 0.05, 0.27)) * vec2(1.0, 1.55));
        c += vec3(0.034, 0.038, 0.046) * (1.0 - smoothstep(0.,.62,pool)) * smoothstep(.71,.81,uPaint);

        // window glint, bright on top and fading downward
        float paneLight = smoothstep(.805,.89,uPaint);
        vec2 g = m - vec2(-0.43 - .22*(1.-paneLight), 0.285);
        g.x += g.y * 0.35;
        float pane = max(abs(g.x) - (0.085 + g.y * 0.42), abs(g.y) - 0.105);
        c = mix(c, vec3(0.93, 0.95, 0.98), (1.0 - aa(0.0, pane)) * smoothstep(-0.13, 0.05, g.y)*paneLight);
        vec2 g2 = m - vec2(-0.60, 0.17);
        c = mix(c, vec3(0.42, 0.45, 0.50), (1.0 - aa(0.0, max(abs(g2.x + g2.y * 0.5) - 0.018, abs(g2.y) - 0.07))) * 0.45*paneLight);

        // long glass edges
        float arc = abs(length(m - vec2(-0.06, 0.02)) - 0.86);
        float fresnel = smoothstep(.765,.855,uPaint);
        c = mix(c, vec3(0.30, 0.24, 0.20), (1.0 - aa(0.012, arc)) * smoothstep(0.15, 0.5, m.x) * (1.0-smoothstep(0.2, 0.62, abs(m.y + 0.08))) * 0.40*fresnel);
        c += vec3(0.075, 0.050, 0.036) * smoothstep(0.72, 1.0, edge) * (0.35 + 0.65 * low)*fresnel;

        // the amber pilot light, asymmetric on purpose
        float face = step(60.0, vObj.z);
        float d = length(vObj.xy - vec2(-54.0, 1338.0)), e = length(vObj.xy - vec2(-59.0, 1363.0));
        float pilot = smoothstep(.885,.96,uPaint);
        c += vec3(0.10, 0.034, 0.002) * (1.0 - smoothstep(11.0, 22.0, d)) * face * 0.30 * pilot;
        c = mix(c, vec3(0.96, 0.37, 0.012), (1.0 - aa(12.6*pilot, d)) * face*pilot);
        c = mix(c, vec3(0.96, 0.37, 0.012), (1.0 - aa(3.3, e)) * face*smoothstep(.94,1.,uPaint));

        gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
        #include <colorspace_fragment>
        gl_FragColor.rgb=mix(studio(n,2.),gl_FragColor.rgb,smoothstep(.64,.707,uPaint));
      }`,
  });
}
