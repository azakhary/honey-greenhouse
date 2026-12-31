import { BufferGeometryLoader, Mesh, type BufferGeometry } from "three";
import { prepareComponents, type PreparedComponents } from "nixie-fx/components";
import { loadVfxExportBundle, parseVfxExportManifest, verifyVfxComponentSources } from "nixie-fx/export";
import { normalizeShaderGraph } from "nixie-fx/materials";
import { ThreeVfxTextureStore, repairMirroredGeometryWinding } from "nixie-fx/three";
import { assertComponentApproval } from "./componentPins.ts";

async function mesh(url: string): Promise<BufferGeometry> {
  if (url.endsWith(".json")) return new BufferGeometryLoader().loadAsync(url);
  const { GLTFLoader } = await import("three/addons/loaders/GLTFLoader.js");
  const { scene } = await new GLTFLoader().loadAsync(url);
  scene.updateMatrixWorld(true);
  const first = scene.getObjectByProperty("isMesh", true);
  if (!(first instanceof Mesh)) throw Error("No geometry in " + url);
  const geometry = first.geometry.clone();
  repairMirroredGeometryWinding(geometry, first.matrixWorld);
  return geometry;
}

/** A single set of providers per loaded revision, shared by all characters. The game's own export names its files after what they hold,
 * so that browsers keep them for good. `files` in its manifest says which is which. The lab has none and serves them as they are. */
export async function loadEffects(base: string, signal?: AbortSignal) {
  let files: Record<string, string> = {};
  const url = (path: string) => {
    const mapped = Object.hasOwn(files, path) ? files[path] : path;
    for (const name of [path, mapped]) {
      if (typeof name !== "string" || name.includes("\\") || name.split("/").some(part => !part || part === "." || part === "..")) {
        throw Error("Invalid VFX path " + path);
      }
    }
    return base + mapped.split("/").map(encodeURIComponent).join("/");
  };
  async function request(path: string) {
    const response = await fetch(url(path), { signal });
    if (!response.ok) throw Error(path + " returned " + response.status);
    return response;
  }
  async function read(path: string) {
    return (await request(path)).json();
  }
  const index = await read("manifest.json");
  files = index.files ?? {};
  const manifest = parseVfxExportManifest(index);
  for (const asset of manifest.assets) if (asset.type === "componentScript") assertComponentApproval(asset.path, asset.sha256);
  const effectsByPath: Record<string, unknown> = Object.create(null);
  await Promise.all(manifest.effects.map(async ({ path }) => { effectsByPath[path] = await read(path); }));
  const bundle = loadVfxExportBundle({ manifest, effectsByPath, assetPaths: manifest.assets.map(a => a.path) },
    { requiredBackend: "three3d", requireEveryAsset: true });
  const textureProvider = new ThreeVfxTextureStore({ resolveUrl: url });
  const graphs = new Map<string, ReturnType<typeof normalizeShaderGraph>>();
  const geometry = new Map<string, BufferGeometry>(), includes = new Map<string, string>();
  const sources: Record<string, string> = Object.create(null);
  let components: PreparedComponents | undefined;
  const dispose = () => {
    components?.dispose();
    textureProvider.destroy();
    for (const shape of geometry.values()) shape.dispose();
  };
  const results = await Promise.allSettled(manifest.assets.map(async ({ type, path, id }) => {
    if (type === "texture") await textureProvider.preload([{ type, path, id }]);
    if (type === "shaderInclude") includes.set(path, await (await request(path)).text());
    if (type === "componentScript") {
      // Keep every byte, even a leading BOM, across the UTF-8 integrity check.
      const bytes = await (await request(path)).arrayBuffer();
      sources[path] = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
    }
    if (type === "mesh") geometry.set(path, await mesh(url(path)));
    if (type === "material") {
      const graph = normalizeShaderGraph(await read(path));
      if (graphs.has(graph.id)) throw Error("Two materials have the id " + graph.id + ", one is " + path);
      graphs.set(graph.id, graph);
    }
  }));
  const failed = results.find(row => row.status === "rejected");
  try {
    if (failed) throw failed.reason;
    signal?.throwIfAborted();
    if (Object.keys(sources).length) {
      await verifyVfxComponentSources(manifest, sources);
      components = await prepareComponents(sources);
      signal?.throwIfAborted();
    }
  } catch (error) {
    dispose();
    throw error;
  }
  return {
    bundle, components, dispose, providers: {
      textureProvider, materialGraphProvider: (id: string) => graphs.get(id),
      shaderIncludeProvider: (path: string) => includes.get(path),
      meshProvider: { getMeshGeometry: ({ path }: { path: string }) => geometry.get(path) ?? null },
    },
  };
}
export type EffectsLibrary = Awaited<ReturnType<typeof loadEffects>>;
