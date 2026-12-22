import {
  BufferAttribute, BufferGeometry, CustomBlending, DataTexture, LinearFilter, Mesh,
  OneMinusSrcAlphaFactor, OneFactor, ShaderMaterial, SrcAlphaFactor,
  type IUniform, type Vector3,
} from 'three'
import { dyesByPlace, influence, type Land } from './habitat'
import { relief } from './relief'
import { CELL, cellOf, SINK } from './space'
import type { World } from './world'
import ridges from './glsl/ridges.glsl?raw'

// Every seventh bed vertex. The inner five cells across are guaranteed to
// exist even in the first frame after a portal, before streaming resumes.
const step = 2, half = 7*CELL/step, side = 2*half+1, join = 2.5*CELL/step
const drop=5 // encoded fall of the sun ray per row
const survey = `
uniform sampler2D uHighlands;
const int sideLength = ${side};
const float spacing = ${step}.;
vec2 chart(vec2 xz) { return xz/spacing/float(sideLength)+.5; }
float altitude(vec4 data) { return dot(data.rg,vec2(256.,1.))*(255./1024.); }
`

// Advance the whole group into the bank before its cell leaves the window.
// Cell centres, unlike individual fronds, cannot straddle the unload radius.
export function recede(vertex: string) {
  return survey+`#define main sculpture\n`+vertex+`
#undef main
void main() {
    float d=distance(modelMatrix[3].xz,uWalker.xz);
    if (d>=${SINK.end}.) {
        gl_Position=vec4(0.,0.,2.,1.);
        return;
    }
    sculpture();
    if (d>${SINK.start}.) {
        float bed=altitude(textureLod(uHighlands,chart(vPos.xz),0.));
        float fall=smoothstep(${SINK.start}.,${SINK.end}.,d);
        vPos.y=mix(vPos.y,min(vPos.y,bed-4.),fall)-${SINK.depth}.*fall*fall*fall*fall;
        gl_Position=projectionMatrix*viewMatrix*vec4(vPos,1.);
    }
}`
}

// Collapse both coordinates onto the same odd-stride lattice as the far
// index buffer. Entire triangles disappear, leaving the same diagonal and
// no T-junction even when a cell changes representation at a rebase.
export function bankVertex(vertex: string) {
  return survey+`#define main liquidBed\n`+vertex+`
#undef main
void main() {
    vec2 source=uv+modelMatrix[3].xz;
    float d=distance(source,uWalker.xz);
    if (d<61.) liquidBed();
    if (d>43.) {
        vec2 node=floor(source/spacing+.5);
        vec2 xz=spacing*node;
        vec4 sampleHeight=texelFetch(uHighlands,ivec2(node)+sideLength/2,0);
        vec3 hill=vec3(xz.x,altitude(sampleHeight),xz.y);
        if (d>=61.) vPos=hill;
        else vPos=mix(vPos,hill,smoothstep(43.,61.,d));
        gl_Position=projectionMatrix*viewMatrix*vec4(vPos,1.);
    }
}`
}

export function bankFragment(fragment: string) {
  return survey+ridges+`\n#define main liquidBed\n`+fragment+`
#undef main
void main() {
    float d=distance(vPos.xz,uWalker.xz);
    if (d<57.) liquidBed();
    if (d>41.) {
        vec3 hill=ridgeDye(vPos);
        if (d<57.) hill=mix(gl_FragColor.rgb,hill,smoothstep(41.,57.,d));
        gl_FragColor=vec4(hill,1.);
    }
}`
}

const vertexShader = survey+`
varying vec3 vHill;
void main() {
    ivec2 texel=ivec2(gl_VertexID%sideLength,gl_VertexID/sideLength);
    vec2 xz=vec2(texel-sideLength/2)*spacing;
    vHill=vec3(xz.x,altitude(texelFetch(uHighlands,texel,0)),xz.y);
    gl_Position=projectionMatrix*viewMatrix*vec4(vHill,1.);
}`
const fragmentShader = survey+ridges+`
varying vec3 vHill;
void main() {
    float d=distance(vHill.xz,uWalker.xz);
    float a=1.-smoothstep(159.,202.,d);
    if (uMirror>.5) a*=smoothstep(36.,68.,d)*smoothstep(uLevel,uLevel+1.,vHill.y);
    if (a<=0.) discard;
    gl_FragColor=vec4(ridgeDye(vHill),a);
}`

export class Distance {
  readonly mesh: Mesh<BufferGeometry,ShaderMaterial>
  private readonly heights=new Float32Array(side*side)
  private readonly data=new Uint8Array(side*side*4)
  private readonly atlas=new DataTexture(this.data,side,side)
  private readonly skyline=new Uint8Array(side*side*4)
  private readonly visibility=new DataTexture(this.skyline,side,side)
  private readonly west: number
  private readonly units: number
  private readonly outside: number
  private x=Infinity
  private z=Infinity

  constructor(private readonly land: Land, uniforms: Record<string,IUniform>, lighting: string) {
    this.atlas.minFilter=this.atlas.magFilter=LinearFilter
    uniforms.uHighlands={value:this.atlas}
    const sun:Vector3=uniforms.SUN.value
    this.west=sun.x/sun.z
    this.units=-drop*sun.z/(step*sun.y)
    this.visibility.minFilter=this.visibility.magFilter=LinearFilter
    uniforms.uLandscape={value:this.visibility}
    uniforms.uMapScale={value:[1/(step*side),255/this.units]}
    // In the reflection the liquid bed is hidden; draw the interior after
    // the outer ring in the same call. In the main pass omit it entirely.
    const indices=new Uint16Array(6*(side-1)*(side-1))
    let start=0, end=indices.length
    for (let z=-half;z<half;z++) for (let x=-half;x<half;x++) {
      const inner=x>=-join && x<join && z>=-join && z<join
      if (inner) end-=6
      const k=inner ? end : start
      if (!inner) start+=6
      const i=(z+half)*side+x+half
      indices[k]=i; indices[k+1]=i+side; indices[k+2]=i+1
      indices[k+3]=i+1; indices[k+4]=i+side; indices[k+5]=i+side+1
    }
    this.outside=start
    const geometry=new BufferGeometry()
    geometry.setIndex(new BufferAttribute(indices,1))
    const material=new ShaderMaterial({
      uniforms, vertexShader, fragmentShader:lighting+fragmentShader,
      // Fade the last skyline into the actual painted clouds, not a flat
      // substitute for them. Keep opaque ordering and the shutter mask.
      blending:CustomBlending, blendSrc:SrcAlphaFactor, blendDst:OneMinusSrcAlphaFactor,
      blendSrcAlpha:OneFactor, blendDstAlpha:OneMinusSrcAlphaFactor,
    })
    this.mesh=new Mesh(geometry,material)
    this.mesh.frustumCulled=false
    this.mesh.renderOrder=4
  }

  reflect(origin: Vector3) {
    this.mesh.geometry.setDrawRange(0,Infinity)
    if (origin.x===this.x && origin.z===this.z) return
    // A walk across a seam requires just one new strip of relief samples.
    // Copy the overlap first; the wrapped ends of rows are overwritten below.
    const dx=(origin.x-this.x)/step, dz=(origin.z-this.z)/step
    this.x=origin.x; this.z=origin.z
    const left=Math.max(0,-dx), right=Math.min(side,side-dx)
    const back=Math.max(0,-dz), front=Math.min(side,side-dz)
    const h=this.heights, data=this.data
    if (left<right && back<front) {
      const shift=dx+side*dz
      const to=Math.max(0,-shift), from=Math.max(0,shift)
      h.copyWithin(to,from)
      data.copyWithin(4*to,4*from)
      this.skyline.copyWithin(4*to,4*from)
    }
    for (let j=0;j<side;j++) {
      const z=this.z+(j-half)*step
      for (let i=0;i<side;i++) {
        const k=j*side+i
        if (j>=back && j<front && i>=left && i<right) continue
        const x=this.x+(i-half)*step
        h[k]=relief(this.land,x,z)
        // Pack premultiplied pigment and its reach into the two spare
        // channels of the light map. No extra sampler or per-frame survey.
        let weight=0, row=0
        for (const p of this.land.area(cellOf(x),cellOf(z)).basins) {
          const w=influence(p,x,z)
          weight+=w; row+=w*dyesByPlace[p.kind]
        }
        this.skyline[4*k+2]=Math.round(255*row/(8*Math.max(1,weight)))
        this.skyline[4*k+3]=Math.round(255*Math.min(1,weight))
      }
    }
    // RG encodes metres at 1/1024 precision; BA stores the two horizontal
    // normal components. A single filterable RGBA8 map works on mobile too.
    for (let j=0;j<side;j++) for (let i=0;i<side;i++) {
      // Keep the overlap except for a one-sample apron: the difference
      // across an old boundary now has a new neighbour on its other side.
      if (j>back && j<front-1 && i>left && i<right-1) continue
      const k=j*side+i, y=Math.round(h[k]*1024)
      const nx=h[i ? k-1 : k]-h[i<side-1 ? k+1 : k]
      const nz=h[j ? k-side : k]-h[j<side-1 ? k+side : k]
      const scale=127/Math.sqrt(nx*nx+nz*nz+4*step*step)
      data[4*k]=y>>>8; data[4*k+1]=y&255
      data[4*k+2]=Math.round(128+nx*scale); data[4*k+3]=Math.round(128+nz*scale)
    }
    // Sweep the horizon from the fixed north-west sun. At each node carry
    // forward whichever is higher: the last ridge or its incoming shadow.
    // Express height in fifths of the ray's fall per row so propagation
    // incurs no systematic rounding drift along an unobstructed light ray.
    const {skyline:map,west,units}=this
    for (let i=0;i<side;i++) {
      map[4*i]=0
      map[4*i+1]=Math.round(units*h[i])
    }
    for (let j=1;j<side;j++) {
      const row=(j-1)*side*4
      let left=Math.max(map[row],map[row+1])
      for (let i=0;i<side;i++) {
        const k=row+4*i, next=k+side*4
        const above=Math.max(map[k],map[k+1])
        map[next]=Math.max(0,Math.round(above+(left-above)*west-drop))
        map[next+1]=Math.round(units*h[next/4])
        left=above
      }
    }
    this.visibility.needsUpdate=true
    this.atlas.needsUpdate=true
  }

  foreground(world: World) {
    this.mesh.geometry.setDrawRange(0,this.outside)
    for (const { x,z,surfaces } of world.cells.values()) {
      surfaces[0].mesh.visible=Math.max(Math.abs(x-this.x),Math.abs(z-this.z))<=2*CELL
    }
  }
}
