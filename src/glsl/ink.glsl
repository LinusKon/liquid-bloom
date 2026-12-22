uniform vec4 uPhase, uGate;
uniform float uTime;
uniform vec3 uOrigin;
uniform vec2 uClimate;
uniform sampler2D uNoise;

// The CPU reduces both phases before a rebase. The independent lattice has
// integer frequencies in a repeating 256-texel domain, so it wraps too.
vec4 lattice(vec2 p) {
    vec2 f=fract(p);
    return textureLod(uNoise,(floor(p)+f*f*(3.-2.*f)+.5)/256.,0.)-.5;
}
// Leave the first two rings and the longer northern pass in their authored
// colours. Only this apron uses absolute metres; all tides wrap with uClimate.
float outerBank(vec2 p) {
    vec2 here=p+uOrigin.xz;
    float north=40.*(1.-smoothstep(18.,48.,abs(here.x)));
    return smoothstep(80.,111.,max(abs(here.x),max(here.y,-here.y-north)));
}

// Three interlocking tides, sampled in metres by HighGarden as well. Broad
// plateaux keep a whole valley in one dye; the straits carry adjacent pours.
vec3 straits(vec2 p) {
    vec2 q=(p/33.+uClimate)*.0245436926;
    float head=sin(dot(q,vec2(13.,7.)))+.72*sin(dot(q,vec2(-8.,16.)))
               +.29*sin(dot(q,vec2(27.,-19.)));
    return smoothstep(vec3(-.83,-.12,.57),vec3(-.57,.12,.83),vec3(head));
}
vec2 provinceFlow(vec2 p,vec2 original) {
    float reach=outerBank(p);
    if (reach==0.) return original;
    // Malachite, vermilion, rhodamine, lapis. The old small tributaries
    // still bias the local mixture, but can no longer replace the family.
    float row=1.08+dot(straits(p),vec3(2.03,1.32,2.43));
    row+=.6*abs(fract(original.x*.25)-.5)-.15;
    return vec2(mix(original.x,row,reach),original.y);
}

// The groves drink from the same reservoir as their surrounding slopes.
vec3 orchard(vec3 dye,vec2 p) {
    float reach=outerBank(p);
    if (reach==0.) return dye;
    vec3 s=straits(p);
    vec3 ember=vec3(1.48*dye.g+.31*dye.r,.29*dye.g+.42*dye.r,.22*dye.b);
    vec3 plum=vec3(dye.g*1.28,.62*dye.r+.13*dye.b,.92*dye.b+.43*dye.g);
    vec3 iris=vec3(.19*dye.b+.53*dye.r,.68*dye.g+.24*dye.r,1.27*dye.g+.43*dye.b);
    return mix(dye,mix(mix(ember,plum,s.y),iris,s.z),reach*s.x*.87);
}

// The two metre-scale currents feed the *derivatives* of the varnish.
// Hardware-filtered RGBA8 rounds a very slow ramp into small steps; the
// specular lobe magnifies their intersections into a regular dot pattern.
// Interpolate just these two octaves in shader precision, preserving the
// same periodic cells, smooth weights and level-zero samples as lattice().
vec4 currentLattice(vec2 p) {
    ivec2 i=ivec2(floor(p));
    ivec2 lo=i & ivec2(255), hi=(i+ivec2(1)) & ivec2(255);
    vec2 f=fract(p);
    f=f*f*(3.-2.*f);
    vec4 a=mix(texelFetch(uNoise,lo,0),texelFetch(uNoise,ivec2(hi.x,lo.y),0),f.x);
    vec4 b=mix(texelFetch(uNoise,ivec2(lo.x,hi.y),0),texelFetch(uNoise,hi,0),f.x);
    return mix(a,b,f.y)-.5;
}

vec2 inkSpace(vec2 p) {
    vec2 a=p/53.+uPhase.xy, b=p/17.3+uPhase.zw;
    vec2 tide=43.*sin(a)+3.2642*sin(b)+vec2(13.,-15.)*(cos(a.yx)-1.)+3.7*(cos(b.yx)-1.);
    // At a turning point of the long wave, short crosscurrents keep the
    // marbling from stretching to a single straight stripe over a whole valley.
    float wild=smoothstep(13.,30.,length(p+uOrigin.xz));
    if (wild>0.) {
        vec2 q=p/33.+uClimate;
        vec2 eddy=currentLattice(q*6.).rg;
        vec2 tail=currentLattice(q*11.+.63*eddy.yx).ba;
        vec2 fold=5.2*eddy+1.48*tail;
        float reach=outerBank(p);
        if (reach>0.) {
            // Long combed coral drifts, tightly knotted floral eddies,
            // smoother sheets in the blue. Advect the swell with the dye.
            vec3 s=straits(p);
            vec2 stretch=mix(vec2(.92,1.1),vec2(1.24,.49),s.x);
            stretch=mix(mix(stretch,vec2(1.19,1.26),s.y),vec2(.58,.84),s.z);
            fold*=mix(vec2(1.),stretch,reach);
        }
        tide+=wild*fold;
    }
    return tide;
}

// Evaluate the same swell for geometry and continuous per-pixel normals.
// Differentiating the linearly interpolated vertex height facets a reflection.
float swell(vec2 wave,vec2 xz) {
    float t = uTime*.27;
    float bend = .025*sin(wave.x*.91+t+.78*cos(wave.y*1.32-t*.4));
    bend += .022*cos(wave.y*1.27+t*.54+.53*sin(wave.x*1.6-t*.48));
    vec2 here=xz+uOrigin.xz;
    if (max(abs(here.x),abs(here.y))<14.) {
        float seam = here.x-(.14+.23*sin((here.y+3.12)*1.06));
        float raised = exp(-seam*seam*10.)*(1.-smoothstep(.9,2.53,abs(here.y+1.64)));
        bend += raised*(.071+.087*uGate.z);
        float lip = here.x+3.52+.91*sin(here.y*.85+here.x*.16+t*.34);
        bend += exp(-lip*lip*3.6)*.12*(1.-smoothstep(2.1,4.5,abs(here.y-4.)));
    }
    return bend;
}
