// The original local position drives face textures, seams, and painted bands.
// Transform only the geometry, shading normals, and extruded outline.
export function rigMaterial(material,pose){
 material.onBeforeCompile=shader=>{
   shader.uniforms.orbitPose={value:pose}
   const vertex=shader.vertexShader
    .replace(/vec4\(position\s*\+/g,'vec4(orbitP + orbitR * ')
    .replace(/vec4\(position\s*,/g,'vec4(orbitP,')
    .replace(/\*\s*normal\s*([);])/g,'* (orbitR * normal)$1')
    .replace('#include <begin_vertex>','vec3 transformed = orbitP;')
    .replace('#include <beginnormal_vertex>','#include <beginnormal_vertex>\nobjectNormal = orbitR*objectNormal;')
   shader.vertexShader='attribute vec4 orbitBind;\nuniform mat4 orbitPose[47];\n'+vertex.replace(/void main\s*\(\s*\)\s*\{/,main=>main+`
     mat4 skin = orbitPose[int(orbitBind.x)]*(1.-orbitBind.z) + orbitPose[int(orbitBind.y)]*orbitBind.z;
     mat3 orbitR=mat3(skin);
     vec3 orbitP=(skin*vec4(position,1.)).xyz;
   `)
 }
 material.customProgramCacheKey=()=> 'orbit-take03'
}
