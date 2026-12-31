// Effects of the NixieFX project that a show drives itself. The project holds the look: shaders, colours, sizes and
// curves. The show gives them the clock of the cast, places and the values that change with play.
import type { Matrix4, BufferGeometry, Mesh, Object3D, PerspectiveCamera } from "three";
import type { ParticleEffectDefinition, VfxEffectComponent } from "nixie-fx";
import type { ComponentDriver, PreparedComponents } from "nixie-fx/components";
import type { VfxExportedEffect } from "nixie-fx/export";
import type { ThreeVfxRenderer, ThreeVfxMeshProvider, ThreeVfxEffectInstance } from "nixie-fx/three";



/** One effect in the hands of a show. Script drivers are prepared at load and reset on each new cast. */
export interface Drive {
  readonly components?: { driver: ComponentDriver; bindings: readonly VfxEffectComponent[] };
  visible: boolean;
  /** A parameter of the effect, as listed in its panel. Numbers are copied. */
  set(name: string, value: number | boolean | ArrayLike<number>): void;
  /** What the project has as the default of a parameter, for sums that the game does with it. Read it in make(). */
  authored(name: string): readonly number[];
  /** Where everything in this slot stands, in the world. */
  slot(id: string, matrixWorld: Matrix4): void;
  slotVisible(id: string, visible: boolean): void;
  /** The mesh asset of this emitter, by reference: copy it before adding data of your own. */
  mesh(emitter: string): BufferGeometry;
  /** A mesh that the game builds, by reference. Change its data in place afterwards. */
  geometry(emitter: string, geometry: BufferGeometry): void;
  /** A mesh object that the game builds, such as a batch, by reference. It gets the material, layer and shadows of the emitter. */
  object(emitter: string, mesh: Mesh): void;
  ribbon(emitter: string, points: ArrayLike<number>, count: number): void;
  /** Puts the whole effect at this second of the cast. The last call of a frame. */
  at(time: number): void;
  dispose(): void;
}

interface DriveLibrary {
  components?: PreparedComponents;
  bundle: { effectsById: ReadonlyMap<string, VfxExportedEffect | ParticleEffectDefinition> };
  providers: { meshProvider: ThreeVfxMeshProvider };
}

/** The isolated project preview and game use the same effect setup and teardown. */
export function makeDrive(library: DriveLibrary, renderer: ThreeVfxRenderer, id: string): Drive & { instance: ThreeVfxEffectInstance } {
  const definition = library.bundle.effectsById.get(id);
  if (!definition) throw Error("Missing skill effect " + id);
  const bindings = definition.components?.filter(binding => binding.enabled !== false);
  const fx = renderer.createEffect(definition, { seed: 17, autoStart: false });
  fx.pause();
  let visible = false;
  fx.setVisible(false);
  let components: Drive["components"];
  try {
    if (bindings?.length) {
      if (!library.components) throw Error("Missing component library for " + id);
      components = { driver: library.components.create(definition, fx), bindings };
    }
  } catch (error) {
    renderer.removeEffect(fx);
    throw error;
  }
  return {
    instance: fx, components,
    get visible() { return visible; },
    set visible(on) { if (on !== visible) fx.setVisible(visible = on); },
    set: (name, value) => fx.setParameter(name, value),
    authored(name) {
      const row = definition.parameters?.find(row => row.name === name);
      if (!row) throw Error("No parameter " + name + " in " + id);
      return [row.default].flat().map(Number);
    },
    slot: (name, matrix) => fx.setSlot(name, matrix),
    slotVisible: (name, on) => fx.setSlotVisible(name, on),
    mesh(emitter) {
      const asset = definition.emitters.find(row => row.id === emitter)?.mesh.asset;
      const geometry = asset && library.providers.meshProvider.getMeshGeometry(asset);
      if (!geometry) throw Error("No mesh for " + emitter + " in " + id);
      return geometry;
    },
    geometry: (emitter, geometry) => fx.setRenderGeometry(emitter, geometry),
    object: (emitter, mesh) => fx.setRenderMesh(emitter, mesh),
    ribbon: (emitter, points, count) => fx.setRibbon(emitter, points, count),
    at: time => fx.advanceTo(time),
    dispose() {
      components?.driver.dispose();
      renderer.removeEffect(fx);
    },
  };
}
