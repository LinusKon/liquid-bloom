import { BufferAttribute, BufferGeometry, Sphere, Vector3 } from 'three'
import { haven } from './afterglow'
import { patchGrids } from './detail'
import { drift, type Buoy } from './drift'
import { blossom, buds, threads } from './flower'
import { garden } from './gardens'
import { grotto } from './grotto'
import { coastalPass, isWood, tidalSite, type Land, type Plot } from './habitat'
import { relief, sampleBed } from './relief'
import { sanctuary } from './sanctuary'
import { coast, tide } from './sculpt'
import { CELL, hash, isHaven } from './space'
import { woodland } from './woodland'

interface Body {
  geometry: BufferGeometry
  skin?: 'veil' | 'opal' | 'evening' | 'mineral'
  buoy?: Buoy
}

// Pick the same summit before any brush stroke pulls it out of place.
function summit(g: BufferGeometry) {
  const p=g.getAttribute('position'), ink=g.getAttribute('ink')
  let peak=4.8, vertex=-1
  for (let i=0;i<p.count;i++) {
    const y=p.getY(i)
    if (y>peak && ink.getX(i)===0) { peak=y; vertex=i }
  }
  return vertex
}

// Identical for a cold arrival and a bank built in the background. Nothing
// here depends on the camera, an in-flight stroke or a resident animal.
export function landscape(land: Land, i: number, j: number, plots: readonly Plot[]) {
  const {seed}=land, x=i*CELL, z=j*CELL
  const site=tidalSite(land,i,j), pass=coastalPass(seed,i,j)
  const wood=!site && !pass && isWood(seed,i,j)
  const soil=sampleBed(land,i,j,plots)
  const bodies: Body[]=[]
  let perch=-1
  if (!i && !j) {
    for (const make of [tide,blossom,buds,threads,coast]) {
      const geometry=make(land.openHome)
      if (make===tide) perch=summit(geometry)
      bodies.push({geometry,skin:make===threads ? 'veil' : undefined})
    }
  } else if (site==='drift') {
    const pads=drift(seed,i,j)
    perch=pads.perch
    bodies.push(...pads.bodies)
  } else if (site==='grotto') {
    bodies.push({geometry:grotto(seed,i,j),skin:'opal'})
  } else if (isHaven(site)) {
    const landing=haven(site,seed,i,j)
    perch=landing.perch
    bodies.push({geometry:landing.geometry,skin:'evening'})
  } else if (site) {
    const landing=sanctuary(site,seed,i,j)
    perch=landing.perch
    bodies.push({geometry:landing.geometry,skin:'mineral'})
  } else if (!pass) {
    const floor=(u: number,v: number)=>relief(land,u+x,v+z)
    if (wood) {
      const grove=woodland(land,i,j,floor,soil.woods)
      perch=grove.perch
      bodies.push({geometry:grove.geometry})
    } else {
      const geometry=garden(land,i,j,floor)
      if (hash(seed^0x1ef5,i,j)%13===0) perch=summit(geometry)
      bodies.push({geometry})
    }
  }
  return {site,pass,wood,soil,bodies,perch}
}

type Landscape = ReturnType<typeof landscape>

// Transfer ownership of the large buffers. Three objects, the common bed
// index and UVs, and live island poses never cross the thread boundary.
export function packBank(bank: Landscape, transfer: Transferable[]) {
  const {pos,normal,woods}=bank.soil
  transfer.push(pos.buffer,normal.buffer,woods.buffer)
  const bodies=bank.bodies.map(({geometry,skin,buoy})=>{
    const index=geometry.index!.array
    transfer.push(index.buffer)
    const attributes=Object.entries(geometry.attributes).map(([name,a])=>{
      const {array,itemSize,normalized}=a
      transfer.push(array.buffer)
      return {name,array,itemSize,normalized}
    })
    const {center,radius}=geometry.boundingSphere!
    return {skin,buoy,index,attributes,center:center.toArray(),radius,grid:patchGrids.get(geometry)!}
  })
  return {...bank,bodies}
}

export type PackedBank = ReturnType<typeof packBank>

export function unpackBank(bank: PackedBank): Landscape {
  const bodies=bank.bodies.map(({skin,buoy,index,attributes,center,radius,grid})=>{
    const geometry=new BufferGeometry().setIndex(new BufferAttribute(index,1))
    for (const a of attributes) geometry.setAttribute(a.name,new BufferAttribute(a.array,a.itemSize,a.normalized))
    geometry.boundingSphere=new Sphere(new Vector3().fromArray(center),radius)
    patchGrids.set(geometry,grid)
    return {geometry,skin,buoy}
  })
  return {...bank,bodies}
}
