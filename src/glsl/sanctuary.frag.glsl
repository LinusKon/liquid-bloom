uniform mat4 modelMatrix;
uniform sampler2D uThrough, uReflection;
uniform vec2 uPixel;
uniform float uCut, uResMotion;
uniform vec4 uDrive;
varying vec3 vPos, vNormal;
varying vec2 vUv;
varying vec4 vInk, vFilm;
varying float vEnergy;

// Pairs of staggered rows. Return the distance to a cell wall before
// filtering, so the narrow honeycomb can disappear at grazing angles.
float comb(vec2 p) {
    vec2 pitch=vec2(1.,1.73205);
    vec2 a=abs(mod(p,pitch)-.5*pitch);
    vec2 b=.5*pitch-a;
    vec2 q=dot(a,a)<dot(b,b) ? a : b;
    return .5-max(q.x,dot(q,vec2(.5,.8660254)));
}

void main() {
    vec3 p=vPos, v=normalize(cameraPosition-p);
    if (uMirror>.5 && p.y<uLevel-.05) discard;
    if (uMirror<.5 && uCut>0. && distance(cameraPosition,p)<uCut) discard;
    vec3 face=cross(dFdx(p),dFdy(p));
    face*=inversesqrt(max(1.e-20,dot(face,face)));
    if (dot(face,v)<0.) face=-face;
    vec3 n=dot(vNormal,v)<0. ? -vNormal : vNormal;
    n=normalize(n+.001*v);
    vec3 local=p-modelMatrix[3].xyz;
    local.xz+=vFilm.xy;
    float t=uTime*(.085+.915*uResMotion), phase=vInk.y, tint=vInk.z;
    float u=vUv.x, a=vUv.y*TAU;
    float wet=sat(vEnergy+.7*vFilm.w+.64*abs(rinse(p,0.)));
    bool cut=vInk.x<13.5, silk=vInk.x>13.5 && vInk.x<14.5;
    bool landing=vInk.w<.5;
    float lip=exp(-sq((u-.375)*51.));
    vec2 span=fwidth(vUv);
    float footprint=length(fwidth(local));
    float detail=1.-smoothstep(.055,.24,footprint);
    float line=0., grain=0., seam=0., edge=0., warmth=tint, glow=0.;
    float thickness=1., bump=0., gloss=1.;
    float access=1., facet=0., inclusion=0., tracing=1.;
    vec2 field=vec2(local.x+.61*local.z,local.y-.47*local.z);
    vec2 domain=field;
    vec3 body, lamp;
    vec2 rows;
    if (cut) {
        // A steep change of reflected direction at each cut. Keep a rounded
        // meniscus across the arris; do not re-facet the flat walking cap.
        float bevel=abs(fract(vUv.y*6.+.5)-.5);
        float sharp=landing ? smoothstep(.35,.46,u) : 1.;
        facet=(.51+.47*smoothstep(.0,.065,bevel))*sharp;
        float nv=sat(dot(n,v));
        float prism=landing ? 1. : min(1.,4.*min(u,1.-u));
        float side=dot(n,vec3(.68,-.23,.39));
        float fire=.5+.5*cos(2.7*side+phase+2.1*nv);
        float radius=landing ? 1. : vInk.w-1.;
        thickness=.14+radius*prism*(1.39-.54*nv+.23*fire);
        // A buried cleavage plane cuts across a second, shallower deposit.
        // Work in growth coordinates, not a plane through every gem.
        // A full turn of the hexagon is one UV wrap, irrespective of tilt.
        vec2 radial=vec2(cos(a+phase),sin(a+phase))*radius*prism;
        vec3 stone=vec3(radial.x,(u-.5)*(2.64+5.38*radius),radial.y);
        if (landing) stone=local;
        vec3 deep=stone+thickness*vec3(-radial.x*.48,-v.y*.61,-radial.y*.48);
        if (landing) deep=stone+thickness*refract(-v,n,.68);
        domain=vec2(.88*deep.x+.45*deep.z,.68*deep.y-.36*deep.z);
        vec2 drift=lattice(.8*domain+vec2(.041*t,phase)).xy;
        float plane=dot(deep,vec3(.13,.38,-.21))+.069*drift.x;
        float echo=dot(stone,vec3(-.24,.19,.18))+.055*drift.y;
        float fault=abs(fract(plane+.31*echo+phase)-.5);
        float layer=(1.-smoothstep(.014,.18,fault))*(.58+.42*cos(7.*echo+phase));
        grain=2.82*plane-.43*echo;
        inclusion=layer*smoothstep(.07,.55,thickness);
        thickness+=.91*inclusion;
        access=1.-.43*inclusion;
        line=.38*plane+.46*echo+.29*sin(phase+side)+.056*layer;
        seam=6.*vUv.y;
        edge=sharp*(1.-smoothstep(.006,.093,bevel));
        if (landing) seam=mix(.5,seam,smoothstep(.0,.06,u));
        edge+=landing ? lip : exp(-sq((u-.75)*89.))+.7*exp(-sq((u-.25)*89.));
        warmth=smoothstep(.21,.83,.77*tint+.38*fire+.19*side-.08);
        rows=vec2(8.,13.);
        body=mix(vec3(.002,.155,.205),vec3(.094,.012,.27),warmth)*(.39+fire);
        lamp=mix(vec3(.028,1.24,1.41),vec3(.93,.36,1.67),warmth);
        glow=.045+.18*fire*fire+.17*(1.-prism)+.21*sq(.5+.5*cos(8.6*plane+.31*t));
        tracing=.58;
        gloss=1.16;
        // The fracture stays inside. Only a faint growth ripple bends
        // the front face; tying it to the deep ray makes the cut swim.
        bump=.0024*sin(14.*echo);
    } else if (silk) {
        // Follow both branches away from the saddle. The slow cross-flow
        // displaces the same threads as the faster downhill wave packets.
        float across=cos(a);
        float run=vInk.w>2.5 ? 1.-u : vInk.w>1.5 ? 2.*abs(u-.5) : u;
        if (landing) {
            across=.18*local.x+.23*local.z+.27*sin(.72*local.z+phase);
            run=u*.84;
        } else if (vInk.w>2.5) across=sin(a);
        float fall=run*6.3-.84*t;
        domain=vec2(3.81*across+phase,fall)+.3*vFilm.xy;
        vec2 slip=lattice(domain*vec2(1.2,.48)).rg;
        float fold=across+.072*sin(7.*run+phase+.45*sin(.42*t))+.048*slip.x;
        float pour=fall+1.14*fold+.51*slip.y;
        float lace=.5+.5*cos(12.41*fold-.54*run+phase);
        float jet=sq(sq(.5+.5*cos(3.8*pour)));
        float curl=sin(8.*across+3.*u+phase);
        line=1.13*fold+.18*slip.y+.064*sin(12.*fold+pour)+.057*run;
        grain=18.7*fold+.19*sin(2.9*pour)+.21*slip.x;
        seam=2.47*fold+.091*sin(pour+phase)+.28*slip.x;
        edge=landing ? lip : smoothstep(.87,1.,abs(across));
        warmth=smoothstep(.32,.81,.63*tint+.43*lace+.21*slip.x+.22*edge);
        rows=vec2(2.,5.);
        body=mix(vec3(.46,.004,.11),vec3(.83,.21,.023),warmth)*(.38+.88*lace);
        lamp=mix(vec3(1.7,.096,.45),vec3(1.66,.87,.22),warmth);
        glow=.041+.3*jet*(.31+lace)+.07*lace;
        thickness=1.44-.82*edge-.33*jet+.28*curl;
        gloss=.58+.29*lace+.38*jet;
        access=.74+.26*lace;
        tracing=.55+.36*jet;
        bump=.019*sin(29.*fold)+.013*jet+.017*curl;
        detail*=1.-smoothstep(.025,.095,span.y);
    } else {
        bool tube=vInk.w>1.5;
        float rib=28.*u+(.85*cos(a+.64)+.13*sin(3.*a+phase))/TAU;
        float chamber=landing ? u*3.3 : tube ? u*1.6 : rib;
        float cavity=landing ? 0. : tube ? smoothstep(.625,.94,u) : smoothstep(.875,.984,u);
        float curve=landing ? sin(5.*a) : cos(a);
        float axis=chamber+.24*curve;
        // Bubbles frozen one skin below the shell: the cell wall and the
        // outer nacre band slide past one another as the camera turns.
        vec3 ray=refract(-v,n,.71);
        float band=.5+.5*cos(TAU*chamber);
        float depth=tube ? .19+.23*u : .67-.36*band;
        domain=field+depth*vec2(ray.x-.6*ray.z,ray.y+.53*ray.z);
        vec2 pulp=lattice(domain*1.41+vec2(phase,.054*t)).ba;
        float cell=comb(1.88*domain+.49*pulp);
        float pocket=detail*smoothstep(.01,.28,cell)*sat(.54+1.16*pulp.y);
        float wave=.5+.5*cos(3.23*axis+.6*phase-.46*t+1.35*pulp.x);
        float rim=tube ? exp(-sq((u-.625)*23.)) : exp(-sq((u-.875)*64.));
        edge=landing ? lip : tube ? rim : .31*band*band+rim;
        line=.264*axis+.13*curve+.085*wave+.21*pulp.x+.075*sin(2.4*domain.x+domain.y);
        grain=cell;
        seam=chamber-.08+.04*pulp.y;
        warmth=sat(.09+.81*tint+.18*cos(2.41*axis)+.33*wave-.18*band-.57*cavity);
        rows=vec2(11.,10.);
        body=mix(vec3(.24,.006,.013),vec3(.84,.163,.003),warmth)*(.34+.66*wave);
        lamp=mix(vec3(1.47,.11,.013),vec3(1.87,.76,.042),warmth);
        glow=(.092+.52*wave+.14*pocket)*(.43+.61*band)+.16*edge;
        thickness=2.11-.87*wave-.67*edge-.42*pocket+1.1*cavity;
        access=(1.-.84*cavity)*(.67+.33*wave);
        gloss=.94+.29*band;
        tracing=.45+.45*pulp.y;
        bump=.025*band+.018*sq(band)+.007*sin(5.*a+phase+7.*u);
        if (!landing && !tube) detail*=1.-smoothstep(.11,.36,28.*span.x);
    }
    // Keep the derivative-based filters outside the material branches. The
    // pigment, embedded light and surface tension all respond to the contact.
    float wire=thread(seam,cut ? .013 : .023)*tracing;
    float vein=thread(grain,cut ? .019 : .042)*tracing;
    float lod=paintLod(line);
    vec3 pigment=mix(samplePaint(rows.x,line,lod),samplePaint(rows.y,line,lod),warmth);
    body=mix(body,pigment,cut ? .39 : silk ? .58 : .41);
    body+=lamp*(.16*edge+.22*wire+.064*vein);
    body=mix(body,vec3(1.11,.81,.48),.28*wet);
    n=normalize(mix(n,face,facet));
    float velvet=0., sparkle=0.;
    if (uMirror<.5) {
        // Reuse the cross-thread slope for both the combed finish and
        // its broad, directional reflection, even on a twisted return.
        float stroke=silk ? TAU*grain : 38.*line+phase;
        vec3 slope=surfaceSlope(p,n,stroke);
        float power=dot(slope,slope);
        float resolve=1.-smoothstep(.62,2.1,fwidth(stroke));
        vec3 ridges=slope*(resolve*cos(stroke)*inversesqrt(441.+power));
        n=normalize(mix(n,relief(p,n,bump),detail)-(silk ? .103 : .031)*ridges);
        if (silk) {
            vec3 crosswise=slope*inversesqrt(.01+power);
            vec3 along=cross(n,crosswise);
            vec3 halfLight=KEY+v;
            float lobe=exp(-sq(4.1*dot(crosswise,halfLight))-sq(1.22*dot(along,halfLight)));
            velvet=lobe*(.16+.84*sat(dot(n,KEY)))*(.5+.5*tracing)*detail;
        }
        sparkle=flecks(8.2*domain,sat(edge+.5*wet))*tracing;
    }
    float nv=sat(dot(n,v)), sun=sunlit(p,n);
    vec3 cavity=mix(vec3(.08,.018,.11),vec3(1.),access);
    body*=cavity;
    vec3 color=litVarnish(body,n,v,p,gloss+.22*wet,line,sun);
    float through=.42+.46*sat(dot(-n,KEY))+.36*sq(sq(sat(dot(-v,SUN))));
    float path=max(.06,thickness-.32*edge)/sqrt(.54+.46*nv*nv);
    vec3 absorb=1.12-.94*min(lamp,vec3(1.));
    if (!cut && !silk) absorb+=vec3(.04,.17,.57);
    vec3 glass=exp(-path*absorb);
    vec3 spectrum=1.+.45*cos(vec3(.07,2.16,4.31)+9.3*nv+2.8*line+phase);
    color+=lamp*glass*through*cavity*(glow+.31*edge+.15*vein+.17*wet)*spectrum;
    color+=mix(lamp,vec3(1.36,1.31,1.18),.45)*(.46*wire+.11*vein+.16*sq(1.-nv));
    color+=body*(.12+.13*wet)+vec3(.97,1.14,1.26)*sparkle;
    color+=mix(lamp,vec3(1.5,1.19,.99),.56)*velvet*(.24+.76*sun);
    // All prisms share the same pre-glass image. The mirror pass never
    // samples itself. Keep the steps and the band at the waterline solid.
    if (cut && !landing && uMirror<.5) {
        float range=distance(cameraPosition,p);
        if (range<39.) {
            vec2 screen=gl_FragCoord.xy*uPixel;
            vec3 ray=refract(-v,n,.68);
            vec2 bend=(mat3(viewMatrix)*(ray+v)).xy;
            vec2 shift=bend*vec2(uPixel.x/uPixel.y,1.)*min(.163,.86*path/max(range,.5));
            vec2 room=min(screen,1.-screen);
            shift*=smoothstep(.0,.085,min(room.x,room.y));
            vec2 sampleAt=clamp(screen+shift,.002,.998);
            vec4 behind=textureLod(uThrough,sampleAt,0.);
            vec2 dispersion=.036*shift;
            behind.r=textureLod(uThrough,sampleAt-dispersion,0.).r;
            behind.b=textureLod(uThrough,sampleAt+dispersion,0.).b;
            // The same alpha mask that keeps the walker crisp during a
            // sprint prevents another copy of their silhouette inside a gem.
            if (behind.a<.98) behind=textureLod(uThrough,screen,0.);
            vec3 r=reflect(-v,n);
            vec3 reflected=mat3(viewMatrix)*vec3(r.x,-r.y,r.z);
            vec2 probe=.5+vec2(.47,-.47)*reflected.xy;
            vec3 sky=mix(horizon(r),textureLod(uReflection,probe,1.65).rgb,1.-smoothstep(-.58,-.03,reflected.z));
            float rim=1.-nv;
            float fresnel=.052+.948*sq(sq(rim))*rim;
            vec3 transmitted=behind.rgb*exp(-path*(.085+.62*absorb));
            vec3 clear=transmitted*(1.-fresnel)+sky*fresnel;
            float clarity=(1.-smoothstep(23.,39.,range))*smoothstep(.015,.24,u);
            clarity*=max(.0,.84-.42*sat(edge)-.24*sat(wire+vein)-.34*inclusion-.12*wet);
            color=mix(color,clear+.084*lamp*glass,clarity);
            color+=spectrum*(edge*.102+fresnel*.084)*through;
        }
    }
    gl_FragColor=vec4(atmosphere(glazeAt(p,color,uDrive),p,v),1.);
}
