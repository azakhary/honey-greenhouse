// The solid things: slabs that break out of the ground, chips, and the leaves and pebbles that the storm drags in.
// One batch, one draw. Their colours stand in vfx/assets/skills/storm/stones.material.
import { BatchedMesh, BufferAttribute, BufferGeometry, Matrix4, Quaternion, ShapeUtils, Vector2, Vector3 } from "three";
import type { Drive } from "../show.ts";
import { beats, burst, clamp, dice, mix, slabs, smooth, vents, worldX, worldZ, type Place } from "./clock.ts";
import { Kind, type Strips } from "./strips.ts";

const CHIPS = 30, LEAVES = 26, PEBBLES = 26, FALL = 13;
/** The colours of the material, in its order. */
const Tone = { top: 0, lip: 1, side: 2, scar: 3, foot: 4, chip: 5, warm: 6, cool: 7, brown: 8, green: 9, red: 10 } as const;

/** Flat faces, each with a tone and a light of its own. */
function solid() {
  const at: number[] = [], tint: number[] = [];
  return {
    face(a: Vector3, b: Vector3, c: Vector3, tone: number, light = 1) {
      for (const p of [a, b, c]) { at.push(p.x, p.y, p.z); tint.push(tone, light); }
    },
    done() {
      const g = new BufferGeometry();
      g.setAttribute("position", new BufferAttribute(new Float32Array(at), 3));
      g.setAttribute("tone", new BufferAttribute(new Float32Array(tint), 2));
      g.computeVertexNormals();
      g.setIndex(Array.from({ length: at.length / 3 }, (_, i) => i));
      return g;
    },
  };
}
interface Slab { geometry: BufferGeometry; rim: Vector3[]; thick: number; tilt: number; x: number; z: number; away: number; ox: number; oz: number; late: number; twist: number }
/** A plate with chipped rims. It lies round its hinge, its point farthest from the blade, or the nearest of a low one. */
function slab({ tilt, thick, rim }: typeof slabs[number], i: number): Slab {
  const { roll, between } = dice(.13 + i * .071), out = rim.slice(), area = ShapeUtils.area(out.map(([x, z]) => new Vector2(x, z)));
  if (area > 0) out.reverse();
  let cx = 0, cz = 0;
  for (const [x, z] of out) { cx += x / out.length; cz += z / out.length; }
  const away = Math.hypot(cx, cz), way = tilt < 15 && roll() < .5 ? -1 : 1, ox = cx / away * way, oz = cz / away * way, hinge = Math.max(...out.map(([x, z]) => x * ox + z * oz)) - .03;
  const hx = cx + ox * (hinge - away * way), hz = cz + oz * (hinge - away * way);
  // Broken edges: more points, none of them quite in line.
  const ragged: Vector2[] = [];
  out.forEach(([x, z], k) => {
    const [nx, nz] = out[(k + 1) % out.length], length = Math.hypot(nx - x, nz - z), steps = Math.max(1, Math.round(length / .20));
    for (let s = 0; s < steps; s++) {
      const t = s / steps + (s ? between(-.25, .25) / steps : 0), push = s ? between(-.030, .006) : 0;
      ragged.push(new Vector2(mix(x, nx, t) - (nz - z) / length * push - hx, mix(z, nz, t) + (nx - x) / length * push - hz));
    }
  });
  const middle = new Vector2(cx - hx, cz - hz), ring = (shrink: number, y: number, rough = 0) => ragged.map(p => {
    const d = Math.max(p.distanceTo(middle), .01), k = 1 - (shrink + between(-rough, rough)) / d;
    return new Vector3(middle.x + (p.x - middle.x) * k, y + between(-rough, rough) * .4, middle.y + (p.y - middle.y) * k);
  });
  const n = ragged.length, crown = ring(.026, 0, .007), edge = ring(.004, -.020, .006), waist = ring(.012, -thick * .55, .010), foot = ring(.045, -thick, .014);
  const { face, done } = solid();
  // The top is no paving stone: uneven facets round a few inner points, and scars across it.
  const heart = Array.from({ length: 5 }, (_, k) => {
    const p = crown[Math.floor((k + between(.1, .9)) / 5 * n)], q = between(.35, .62);
    return new Vector3(mix(middle.x, p.x, q), between(-.004, .006), mix(middle.y, p.z, q));
  }), centre = new Vector3(middle.x, .004, middle.y), inner = (p: Vector3) => heart.reduce((best, h) => h.distanceToSquared(p) < best.distanceToSquared(p) ? h : best);
  for (let k = 0; k < n; k++) {
    const a = crown[k], b = crown[(k + 1) % n], h = inner(a), g = inner(b);
    face(a, h, b, Tone.top, between(.92, 1.05));
    if (h !== g) { face(b, h, g, Tone.top, between(.90, 1.06)); face(g, h, centre, Tone.top, between(.93, 1.05)); }
  }
  for (let k = 0; k < 4; k++) {
    const from = crown[Math.floor(between(0, n))].clone(), way = new Vector3(centre.x - from.x, 0, centre.z - from.z).applyAxisAngle(new Vector3(0, 1, 0), between(-.7, .7)).normalize(), steps = 3 + Math.floor(between(0, 3));
    let wide = between(.008, .024);
    for (let s = 0; s < steps; s++) {
      const to = from.clone().addScaledVector(way.applyAxisAngle(new Vector3(0, 1, 0), between(-.7, .7)), between(.05, .12)), thin = s === steps - 1 ? 0 : wide * .75;
      const side = new Vector3(-way.z, 0, way.x), high = (p: Vector3, w: number) => p.clone().addScaledVector(side, w).setY(.012);
      if (Math.hypot(to.x - middle.x, to.z - middle.y) > 1.2 * inner(to).distanceTo(centre) + .04) break;
      face(high(from, wide), high(from, -wide), high(to, thin), Tone.scar);
      face(high(to, thin), high(from, -wide), high(to, -thin), Tone.scar);
      from.copy(to); wide = thin;
    }
  }
  for (const [a, b, c] of ShapeUtils.triangulateShape(foot.map(p => new Vector2(p.x, p.z)), [])) face(foot[a], foot[c], foot[b], Tone.foot);
  for (const [upper, lower, colour] of [[crown, edge, Tone.lip], [edge, waist, Tone.side], [waist, foot, Tone.foot]] as const) for (let k = 0; k < n; k++) {
    const m = (k + 1) % n, light = between(.82, 1.18);
    face(upper[k], lower[k], upper[m], colour, light);
    face(upper[m], lower[k], lower[m], colour, light * between(.93, 1.04));
  }
  return { geometry: done(), rim: edge, thick, tilt: tilt * Math.PI / 180, x: hx, z: hz, away, ox, oz, late: .008 + away * .022 + between(0, .02), twist: between(-.7, .7) };
}
/** A broken lump, one metre across. */
function lump(seed: number, flat: number, colour: number) {
  const { between } = dice(seed), { face, done } = solid(), rings = 3, sides = 6, p: Vector3[][] = [];
  for (let j = 0; j <= rings; j++) p.push(Array.from({ length: sides }, (_, i) => {
    const e = (j / rings - .5) * Math.PI, a = (i + (j % 2) * .5) / sides * Math.PI * 2, r = between(.38, .55) * (j % rings ? 1 : .55);
    return new Vector3(Math.cos(a) * Math.cos(e * .8) * r, Math.sin(e) * .5 * flat, Math.sin(a) * Math.cos(e * .8) * r);
  }));
  for (let j = 0; j < rings; j++) for (let i = 0; i < sides; i++) {
    const m = (i + 1) % sides, light = between(.75, 1.2);
    face(p[j][i], p[j + 1][i], p[j][m], colour, light);
    face(p[j][m], p[j + 1][i], p[j + 1][m], colour, light);
  }
  for (let i = 1; i < sides - 1; i++) { face(p[0][0], p[0][i], p[0][i + 1], colour, .7); face(p[rings][0], p[rings][i + 1], p[rings][i], colour, 1.2); }
  return done();
}
/** A dry leaf, one metre long, folded along its rib. */
function leaf(colour: number, curl: number) {
  const { face, done } = solid(), wide = [.02, .2, .3, .27, .15, .01];
  const at = (i: number, side: number) => { const t = i / 5; return new Vector3(wide[i] * side, curl * (t - .5) ** 2 + Math.abs(side) * wide[i] * .45, t - .5); };
  for (let i = 0; i < 5; i++) for (const side of [-1, 1]) {
    face(at(i, 0), at(i + 1, 0), at(i, side), colour, side < 0 ? .78 : 1.1);
    face(at(i, side), at(i + 1, 0), at(i + 1, side), colour, side < 0 ? .78 : 1.1);
  }
  return done();
}

const matrix = new Matrix4(), spot = new Vector3(), turn = new Quaternion(), more = new Quaternion(), slope = new Quaternion(), size = new Vector3(), axis = new Vector3(), up = new Vector3(0, 1, 0), low = new Vector3(), high = new Vector3();

export function createStones(fx: Drive) {
  const plates = slabs.map(slab);
  const chips = [lump(.3, .7, Tone.side), lump(.6, .5, Tone.chip)], leaves = [leaf(Tone.brown, .5), leaf(Tone.green, .3), leaf(Tone.red, .8)], pebbles = [lump(.2, .8, Tone.warm), lump(.9, .6, Tone.cool)];
  const shapes = [...plates.map(p => p.geometry), ...chips, ...leaves, ...pebbles], count = (f: (g: BufferGeometry) => number) => shapes.reduce((n, g) => n + f(g), 0);
  const mesh = new BatchedMesh(plates.length + CHIPS + LEAVES + PEBBLES, count(g => g.attributes.position.count), count(g => g.index!.count));
  mesh.name = "Storm stones";
  mesh.frustumCulled = mesh.perObjectFrustumCulled = mesh.sortObjects = false;
  const ids = shapes.map(g => mesh.addGeometry(g)), first = plates.length;
  for (let i = 0; i < plates.length; i++) mesh.addInstance(ids[i]);
  for (let i = 0; i < CHIPS; i++) mesh.addInstance(ids[first + i % 2]);
  for (let i = 0; i < LEAVES; i++) mesh.addInstance(ids[first + 2 + i % 3]);
  for (let i = 0; i < PEBBLES; i++) mesh.addInstance(ids[first + 5 + i % 2]);
  for (const g of shapes) g.dispose();
  fx.object("stones", mesh);
  const roll = dice(.77).between;
  const flying = Array.from({ length: CHIPS }, (_, i) => {
    const [x, z, away] = vents[i * 7 % vents.length], d = Math.max(away, .4);
    return { x: x + roll(-.1, .1), z: z + roll(-.1, .1), vx: x / d * roll(.6, 3.2) + roll(-.5, .5), vz: z / d * roll(.6, 3.2) + roll(-.5, .5), vy: roll(2.6, 6.2), size: roll(.045, .15) * (i % 5 ? 1 : 1.5), late: .02 + away * .025, spin: roll(-15, 15), ax: roll(-1, 1), ay: roll(-1, 1), az: roll(-1, 1) };
  });
  const dragged = Array.from({ length: LEAVES + PEBBLES }, (_, i) => {
    const light = i < LEAVES;
    return { angle: roll(0, 6.3), from: roll(3., 5.4), ring: roll(.65, 1.35), high: light ? roll(.3, 3.1) : roll(.05, 1.3), late: roll(0, .16), size: light ? roll(.09, .17) : roll(.03, .085), pace: roll(.8, 1.2), spin: roll(-14, 14), ax: roll(-1, 1), ay: roll(-1, 1), az: roll(-1, 1), out: roll(3, 7) };
  });
  const normal = new Vector3();
  const hingeY = plates.map(() => 0), calm = plates.map(() => 1), lean = plates.map(() => new Quaternion());
  const hide = (slot: number) => { if (mesh.getVisibleAt(slot)) mesh.setVisibleAt(slot, false); };
  function put(slot: number) {
    if (!mesh.getVisibleAt(slot)) mesh.setVisibleAt(slot, true);
    mesh.setMatrixAt(slot, matrix.compose(spot, turn, size));
  }
  /** Rises with a hard kick, hangs, sinks back. */
  const raised = (t: number) => t <= 0 ? 0 : (1 + 1.9 * (clamp(t / .15) - 1) ** 3 + .9 * (clamp(t / .15) - 1) ** 2) * (1 - .10 * smooth(.15, .55, t)) * (1 - smooth(.50, .86, t) ** 1.6);

  return {
    /** Finds the ground under each hinge. Once, in the frame of the blow. */
    lay(place: Place, eye: Vector3) {
      const { ground } = place, far = Math.hypot(eye.x - place.x, eye.z - place.z) || 1;
      plates.forEach((p, i) => {
        const x = worldX(place, p.x, p.z), z = worldZ(place, p.x, p.z), d = .5;
        hingeY[i] = ground(x, z);
        // Between the eye and his boots they stay flat.
        const ahead = ((x - place.x) * (eye.x - place.x) + (z - place.z) * (eye.z - place.z)) / far, beside = Math.abs((x - place.x) * (eye.z - place.z) - (z - place.z) * (eye.x - place.x)) / far;
        calm[i] = 1 - .75 * smooth(0, .3, ahead) * smooth(1.3, .6, beside) * smooth(3.4, 2.2, ahead);
        normal.set(ground(x - d, z) - ground(x + d, z), 2 * d, ground(x, z - d) - ground(x, z + d)).normalize();
        lean[i].setFromUnitVectors(up, normal);
      });
    },
    update(place: Place, time: number, fade: number, strips: Strips) {
      const { pen } = strips, t = time - beats.blow, broken = t >= 0 && time < beats.laid + .1, pulled = time > .04 && t < .7;
      const seen = fade > .05 && (broken || pulled);
      fx.slotVisible("stones", seen);
      if (!seen) return;
      turn.identity();
      slope.setFromAxisAngle(up, Math.atan2(place.sin, place.cos));
      pen.kind = Kind.side; pen.cover = fade; pen.burnt = 0;
      const heat = (1 - .8 * smooth(.55, .95, t)) * smooth(0, .05, t);
      for (const [i, p] of plates.entries()) {
        const k = t - p.late;
        if (!broken || k <= 0) { hide(i); continue; }
        const open = raised(k) * calm[i], shake = .012 * Math.sin(k * 70 + i) * (1 - smooth(.1, .3, k));
        axis.set(p.oz + p.twist * p.ox, 0, -p.ox + p.twist * p.oz).normalize();
        turn.copy(lean[i]).multiply(slope).multiply(more.setFromAxisAngle(axis, (p.tilt * open + shake)));
        spot.set(worldX(place, p.x, p.z), hingeY[i] + .012 + .045 * open - (p.thick + .12) * smooth(.84, 1.0, k) - .012 * smooth(.6, .84, k), worldZ(place, p.x, p.z));
        size.setScalar(1);
        put(i);
        // The fire below lights the broken sides, strongest at the foot.
        pen.heat = heat * smooth(.05, .5, open);
        if (pen.heat < .02) continue;
        let run = i * 3.7;
        for (let j = 0; j < p.rim.length; j++) {
          const a = p.rim[j], b = p.rim[(j + 1) % p.rim.length];
          const x = (a.x + b.x) / 2, z = (a.z + b.z) / 2, wx = (a.x - b.x) / 2, wz = (a.z - b.z) / 2, w = Math.hypot(wx, wz) || 1, nx = -wz / w * .008, nz = wx / w * .008;
          low.set(x + nx, -p.thick, z + nz).applyMatrix4(matrix);
          high.set(x + nx, -.012, z + nz).applyMatrix4(matrix);
          axis.set(wx, 0, wz).applyQuaternion(turn);
          pen.long = w * 1.9; pen.seed = run += w * 1.9; run += w * 1.9;
          strips.lift();
          strips.row(low.x, low.y, low.z, axis.x, axis.y, axis.z, 0);
          strips.row(high.x, high.y, high.z, axis.x, axis.y, axis.z, 1);
        }
      }
      flying.forEach((c, i) => {
        const slot = first + i, k = t - c.late;
        if (!broken || k <= 0) return hide(slot);
        const x = worldX(place, c.x + c.vx * k, c.z + c.vz * k), z = worldZ(place, c.x + c.vx * k, c.z + c.vz * k), floor = place.ground(x, z);
        const land = 2 * c.vy / FALL, y = c.vy * k - FALL / 2 * k * k, rest = k > land, gone = smooth(land + .15, land + .4, k);
        if (gone >= 1) return hide(slot);
        spot.set(x, floor + (rest ? 0 : Math.max(y, 0)) - gone * .1, z);
        if (rest) { // It stays where it fell.
          spot.x = worldX(place, c.x + c.vx * land, c.z + c.vz * land); spot.z = worldZ(place, c.x + c.vx * land, c.z + c.vz * land);
        }
        turn.setFromAxisAngle(axis.set(c.ax, c.ay, c.az).normalize(), c.spin * Math.min(k, land));
        size.setScalar(c.size * (1 - gone));
        put(slot);
      });
      dragged.forEach((d, i) => {
        const slot = first + CHIPS + i, k = time - d.late, light = i < LEAVES;
        if (!pulled || k <= 0) return hide(slot);
        const close = smooth(0, beats.column - .05, k), after = Math.max(t, 0), fling = burst(after / .5) * d.out * (light ? .55 : 1);
        const r = mix(d.from, d.ring, close ** .8) + fling, angle = d.angle - d.pace * (3 * k + 13 * k * k * (1 - .35 * smooth(.6, .9, k)));
        const x = place.x + Math.cos(angle) * r, z = place.z + Math.sin(angle) * r;
        const y = d.high * smooth(.12, .62, k) + .04 + after * (light ? 1.2 : 2.4) - after * after * (light ? 1 : 9);
        const shown = smooth(0, .08, k) * (1 - smooth(light ? .35 : .2, light ? .7 : .5, after));
        if (shown <= .01 || y < -.05) return hide(slot);
        spot.set(x, place.ground(x, z) + y, z);
        turn.setFromAxisAngle(axis.set(d.ax, d.ay, d.az).normalize(), d.angle + d.spin * k);
        size.setScalar(d.size * shown);
        put(slot);
      });
    },
    dispose() { mesh.dispose(); },
  };
}
