import {DataTexture, RepeatWrapping, LinearFilter, LinearMipmapLinearFilter} from "three";

export function noiseTexture() {
  const blots = 64, n = 8 * blots, data = new Uint8Array(n * n * 4), lattice = new Float32Array(blots * blots * 4);
  let seed = 7;
  for (let k = 0; k < lattice.length; k++) {
    seed = Math.imul(seed, 1664525) + 1013904223 >>> 0;
    lattice[k] = (seed >>> 8) / 65793;
  }
  for (let y = 0, k = 0; y < n; y++) for (let x = 0; x < n; x++) for (let c = 0; c < 4; c++, k++) {
    const i = x >> 3, j = y >> 3, u = (x & 7) / 8, v = (y & 7) / 8;
    const s = u * u * (3 - 2 * u), t = v * v * (3 - 2 * v);
    const at = (a: number, b: number) => lattice[4 * ((b % blots) * blots + a % blots) + c];
    data[k] = (at(i, j) * (1 - s) + at(i + 1, j) * s) * (1 - t) + (at(i, j + 1) * (1 - s) + at(i + 1, j + 1) * s) * t;
  }
  const texture = new DataTexture(data, n, n);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}
