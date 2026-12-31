import {InstancedBufferGeometry,Float32BufferAttribute} from 'three'

export function ribbon(chunk) {
  // Five triangles, with the last joint near the start of the fine taper.
  const joints = [0, .355, .705]
  const geometry = new InstancedBufferGeometry(), segments = joints.length;
  const nodes = [], indices = [];
  for (let blade = 0; blade < chunk; blade++) {
    const first = nodes.length / 3;
    for (let n = 0; n < segments; n++) {
      nodes.push(-1, joints[n], blade, 1, joints[n], blade);
      const k = first + 2 * n;
      if (n + 1 < segments) indices.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
      else indices.push(k, k + 1, k + 2);
    }
    nodes.push(0, 1, blade);
  }
  geometry.setAttribute("position", new Float32BufferAttribute(nodes, 3));
  geometry.setIndex(indices)
  return geometry
}

// Rivetland sward.joinedPetals. A head shares the rank of its supporting
// blade. Rows 2 through 4 identify flower corners in the shared vertex shader.
export const stems=5*2*2
export function flowers(){
  const geometry=new InstancedBufferGeometry()
  const corners=[],indices=[]
  for(let head=0;head<stems;head++)for(let piece=0;piece<10;piece+=2){
    const k=corners.length/3
    corners.push(piece,2,head,piece,3,head,piece,4,head,piece+1,3,head)
    indices.push(k,k+1,k+2,k,k+3,k+2)
  }
  geometry.setAttribute('position',new Float32BufferAttribute(corners,3))
  geometry.setIndex(indices)
  return geometry
}
