import * as THREE from 'three'
import {loadVfxExportBundle,parseVfxExportManifest} from 'nixie-fx/export'
import {ThreeVfxRenderer} from 'nixie-fx/three'

const url=path=>import.meta.env.BASE_URL+'vfx/'+path
async function read(path){
  const response=await fetch(url(path))
  if(!response.ok)throw new Error('Could not load '+path)
  return response
}

// Vertex animation atlases contain packed integer triples. Browser colour
// conversion, Y-flipping, premultiplication or filtering would corrupt them.
async function texture(path,renderer,map=new THREE.Texture()){
  const file=await (await read(path)).blob()
  const image=await createImageBitmap(file,{colorSpaceConversion:'none',premultiplyAlpha:'none',imageOrientation:'none'})
  map.image=image
  map.flipY=false
  map.minFilter=map.magFilter=THREE.NearestFilter
  map.generateMipmaps=false
  // The animation lives on the GPU. Keep only its path for context recovery
  // instead of retaining a second decoded copy of each atlas through play.
  map.needsUpdate=true
  // Small particle masks may still be sampled by the CPU.
  if(path.startsWith('honey/honey-')){
    try{renderer.initTexture(map)}
    finally{image.close()}
  }
  return map
}

export async function loadKit(scene,camera,progress,renderer){
  const manifest=parseVfxExportManifest(await (await read('manifest.json')).json())
  const effectsByPath=Object.fromEntries(await Promise.all(manifest.effects.map(
    async ({path})=>[path,await (await read(path)).json()])))
  const bundle=loadVfxExportBundle({manifest,effectsByPath},{requiredBackend:'three3d'})
  const textures=new Map(),meshes=new Map(),graphs=new Map(),includes=new Map()
  const refs=[...bundle.effectsById.values()].flatMap(d=>d.assets).concat(manifest.assets??[])
  const files=[...new Map(refs.map(asset=>[asset.type+':'+asset.path,asset])).values()]
  const geometry=new THREE.BufferGeometryLoader()
  let done=0
  async function worker(){
    while(files.length){
      const {type,path,id}=files.shift()
      if(type==='texture')textures.set(path,await texture(path,renderer))
      if(type==='mesh')meshes.set(path,geometry.parse(await (await read(path)).json()))
      if(type==='shaderInclude')includes.set(path,await (await read(path)).text())
      if(type==='material'){
        const graph=await (await read(path)).json()
        graphs.set(graph.id,graph)
        graphs.set(id,graph)
      }
      progress(++done/(done+files.length+2))
    }
  }
  await Promise.all([worker(),worker(),worker()])
  const runtime=new ThreeVfxRenderer({
    scene,camera,captureDebugTransforms:false,
    textureProvider:{getTexture:ref=>textures.get(ref.path)},
    meshProvider:{getMeshGeometry:ref=>meshes.get(ref.path)??null},
    materialGraphProvider:id=>graphs.get(id),
    shaderIncludeProvider:path=>includes.get(path),
    onShaderDiagnostics:({shaderId,diagnostics})=>{
      const error=diagnostics.find(d=>d.severity==='error')
      if(error)throw Error(shaderId+' '+error.message)
    }
  })
  async function restoreTextures(){
    for(const [path,map] of textures)if(!map.image.width)await texture(path,renderer,map)
  }
  return {runtime,definitions:bundle.effectsById,restoreTextures}
}
