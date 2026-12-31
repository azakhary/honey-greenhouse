import * as T from 'three'

// Honey writes alpha in the existing 256-square light pass. The red channel
// holds the other actors at a second, wider scale. World-space projection
// keeps both maps stable when the camera pulls out for a large attack.
export const shadowSample=`
  uniform vec3 fieldCast;
  float castAt(vec3 p){
    if(fieldCast.z==0.)return 0.;
    vec2 uv=(p.xz-vec2(3.2,3.7)*p.y/7.-fieldCast.xy)*fieldCast.z+.5;
    float edge=max(abs(uv.x-.5),abs(uv.y-.5));
    if(edge>.495)return 0.;
    vec2 off=vec2(.0033,.0033);
    float value=textureLod(shade,uv+off,0.).r+textureLod(shade,uv-off,0.).r;
    value+=textureLod(shade,uv+off*vec2(-1.,1.),0.).r+textureLod(shade,uv+off*vec2(1.,-1.),0.).r;
    return .25*value*(1.-smoothstep(.417,.495,edge));
  }`

// Reduce each rigid piece to its extrema once. The same shadow outline is
// shared by every occurrence of a mesh. Glass transmits some of the light.
function bounds(geometry){
  const dir=[]
  for(let x=-1;x<=1;x++)for(let y=-1;y<=1;y++)for(let z=-1;z<=1;z++)
    if(x||y||z)dir.push(x,y,z)
  const {position:p,skinIndex:joint}=geometry.attributes
  const sections=new Map()
  for(let k=0;k<p.count;k++){
    const n=joint.getX(k)
    if(!sections.has(n))sections.set(n,{i:new Uint32Array(26),v:new Float32Array(26).fill(-Infinity)})
    const {i,v}=sections.get(n),x=p.getX(k),y=p.getY(k),z=p.getZ(k)
    for(let j=0;j<26;j++){
      const h=x*dir[3*j]+y*dir[3*j+1]+z*dir[3*j+2]
      if(h>v[j]){v[j]=h;i[j]=k}
    }
  }
  const sectionsByBone=[]
  for(const [n,{i}] of sections){
    const support=[]
    for(const k of new Set(i))support.push(p.getX(k),p.getY(k),p.getZ(k))
    if(support.length>=9)sectionsByBone.push({n,points:new Float32Array(support)})
  }
  return sectionsByBone
}

function gather(model,cache){
  const shapes=[],seen=new Set()
  for(const mesh of model.root.children){
    const g=mesh.geometry
    if(!mesh.isSkinnedMesh||mesh.material.side===T.BackSide||seen.has(g)||mesh===model.membrane)continue
    seen.add(g)
    if(!cache.has(g))cache.set(g,bounds(g))
    const {bones,boneInverses}=mesh.skeleton
    for(const {n,points} of cache.get(g)){
      shapes.push({bone:bones[n],inverse:boneInverses[n],points,opacity:mesh.material.transparent?.46:1})
    }
  }
  return shapes
}

const sun=new T.Matrix4().set(1,-3.2/7,0,0, 0,-3.7/7,1,0, 0,0,1,0, 0,0,0,1)
const local=new T.Matrix4()
const best=new Float32Array(8)
const gains=new Float32Array(8)
// Eight tangent points, six triangles per moving part. The ground shadow
// does not need textures, a bone palette upload or a second copy of the art.
function outline(shape,out,offset,strength){
  const {points:p,bone,inverse,opacity}=shape
  const e=local.multiplyMatrices(sun,bone.matrixWorld).multiply(inverse).elements
  best.fill(-Infinity)
  for(let j=0;j<p.length;j+=3){
    const u=p[j],v=p[j+1],w=p[j+2]
    const x=e[0]*u+e[4]*v+e[8]*w+e[12],z=e[1]*u+e[5]*v+e[9]*w+e[13]
    gains[0]=x;gains[1]=x+z;gains[2]=z;gains[3]=z-x
    gains[4]=-x;gains[5]=-x-z;gains[6]=-z;gains[7]=x-z
    for(let i=0;i<8;i++)if(gains[i]>best[i]){
      best[i]=gains[i]
      out[offset+3*i]=x
      out[offset+3*i+1]=z
      out[offset+3*i+2]=opacity*strength
    }
  }
}

export function shadowBatch(scene,origin,fieldCast,bugs){
  const cache=new Map(),casts=new Map()
  let capacity=0
  for(const b of bugs){
    let limit=0
    for(const model of b.models.values()){
      const shapes=gather(model,cache)
      casts.set(model,shapes)
      limit=Math.max(limit,shapes.length)
    }
    capacity+=limit
  }
  const geo=new T.BufferGeometry()
  const index=[]
  for(let i=0;i<8*capacity;i+=8)for(let k=1;k<7;k++)index.push(i,i+k,i+k+1)
  geo.setIndex(index)
  const buffer=new T.BufferAttribute(new Float32Array(capacity*8*3),3).setUsage(T.DynamicDrawUsage)
  geo.setAttribute('position',buffer)
  // This pass is an independent light-space mask. MAX unions the silhouettes
  // without shadowing the same patch twice or disturbing Honey's channel.
  const material=new T.ShaderMaterial({
    uniforms:{fieldCast},depthWrite:false,depthTest:false,side:T.DoubleSide,
    blending:T.CustomBlending,blendEquation:T.MaxEquation,blendSrc:T.OneFactor,blendDst:T.OneFactor,
    vertexShader:`
      varying float value;
      uniform vec3 fieldCast;
      void main(){
        value=position.z;
        gl_Position=vec4((position.xy-fieldCast.xy)*fieldCast.z*2.,0.,1.);
      }`,
    fragmentShader:`
      varying float value;
      void main(){gl_FragColor=vec4(value,0.,0.,0.);}`
  })
  const mesh=new T.Mesh(geo,material)
  mesh.layers.set(1)
  mesh.name='Ground silhouettes'
  mesh.frustumCulled=false
  mesh.renderOrder=6
  scene.add(mesh)

  let warm=false
  return function update(){
    const guardian=bugs[0]?.boss&&bugs[0].active
    const center=guardian?bugs[0].pos:origin
    const metres=guardian?9.6:13.6
    const grid=256/metres
    let n=0
    for(const b of bugs){
      if(!b.active||!b.root.visible)continue
      b.root.updateWorldMatrix(false,false)
      b.model.root.updateWorldMatrix(false,true)
      for(const shape of casts.get(b.model))outline(shape,buffer.array,24*n++,b.opacity??b.root.scale.x)
    }
    fieldCast.value.set(Math.round(center.x*grid)/grid,Math.round(center.z*grid)/grid,n?1/metres:0)
    mesh.visible=n>0||!warm
    geo.setDrawRange(0,Math.max(3,18*n))
    if(n){
      buffer.clearUpdateRanges()
      buffer.addUpdateRange(0,24*n)
      buffer.needsUpdate=true
    }
    warm=true
  }
}
