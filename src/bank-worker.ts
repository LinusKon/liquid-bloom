import { Land, type Plot } from './habitat'
import { landscape, packBank } from './landscape'

self.onmessage=({data}: MessageEvent<Pick<Land,'seed' | 'kept'>>)=>{
  const land=new Land(data.seed,data.kept)
  self.onmessage=({data:{i,j,plots}}: MessageEvent<{i: number; j: number; plots: Plot[]}>)=>{
    const transfer: Transferable[]=[]
    const bank=packBank(landscape(land,i,j,plots),transfer)
    self.postMessage(bank,{transfer})
  }
  self.postMessage(null)
}
