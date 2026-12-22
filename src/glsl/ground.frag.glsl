uniform sampler2D uField, uReflection, uDye, uBanks;
uniform bool uHasDye;
uniform float uFieldSpan, uTexel, uEncoded;
uniform vec4 uPetals, uDrive;
uniform vec2 uFieldCenter;
varying vec3 vPos, vBank;
uniform vec2 uLamps;
varying vec2 vCanopy;
varying vec2 vSource;
varying vec4 vMirror;

#ifndef SIPHON
uniform sampler2D uSunFilter;
uniform sampler2D uRootPrints;
uniform vec3 uRootWindow;
// The bloom's own eight veins are the instrument, seated on the deformed
// ground rather than a disc floating above it. Angles also address the notes.
uniform vec4 uGift; // local x,z, flower yaw, voice (zero unless it drinks)
uniform vec4 uKeys; // note, last strike, outer radius, unfolding
vec3 rootLight(vec3 col, vec2 p) {
    if (uGift.w==0.) return col;
    vec2 v=p-uGift.xy;
    float edge=uKeys.z, d2=dot(v,v);
    if (d2<.86 || d2>(edge+.42)*(edge+.42)) return col;
    float r=sqrt(d2);
    float a=(atan(v.y,v.x)-uGift.z)*1.27323954;
    float petal=floor(a+.5), arc=abs(a-petal);
    float t=sat((r-1.)/(edge-1.));
    float hull=.45*sqrt(max(0.,4.*t*(1.-t)));
    float ink=1.-smoothstep(hull,hull+.04,arc);
    float shell=1.-smoothstep(.0,.021,abs(arc-hull));
    float hair=1.-smoothstep(.0,.012,arc);
    bool choir=uGift.w>3.5;
    float note=mod(petal,8.);
    float hit=(!choir || note==uKeys.x) ? uKeys.y : 0.;
    vec3 tint=choir ? .60+.39*cos(.74*note+vec3(.1,2.7,-1.4)) :
        uGift.w<1.5 ? vec3(.60,.89,1.) : uGift.w<2.5 ? vec3(1.,.45,.92) : vec3(.22,1.,.82);
    // A bead on each vein, like a drop of dew. The strike rolls to the tip.
    float pearl=length(vec2(arc*3.,(t-.66)*3.25));
    float seed=1.-smoothstep(.06,.115,pearl);
    float lip=1.-smoothstep(.008,.034,abs(pearl-.19));
    float ring=1.-smoothstep(.01,.07,abs(r-edge+.085+.48*arc*arc));
    float ripple=hit*(1.-smoothstep(0.,.17,abs(t-(1.-hit))));
    float gleam=(.16+.58*hit+.84*ripple)*ink+.45*shell+.23*hair+.30*ring+.59*lip+1.4*seed;
    float reach=smoothstep(1.,1.9,r)*(1.-smoothstep(edge,edge+.16,r));
    return col+uKeys.w*reach*(.13+1.36*tint)*gleam;
}
// A shadow at the foot of a tree stays sharp. A bell three metres up
// spreads a much wider pool of tinted light. Read occupancy *and* depth
// before filtering so an empty texel is never mistaken for a close caster.
vec3 underGlass(vec3 p,inout float sun) {
    vec3 m=(uSunMatrix*vec4(p,1.)).xyz*.5+.5;
    float border=max(abs(m.x-.5),abs(m.y-.5));
    if (border>.49 || m.z<=0. || m.z>=1.) return vec3(0.);
    float texels=1./(32.*uShadowTexel);
    vec4 guide=textureLod(uSunFilter,m.xy,log2(.256*texels));
    if (guide.r<.012) return vec3(0.);
    float gap=(m.z-guide.g/guide.r)*68.9;
    float blend=smoothstep(.34,1.74,gap)*(1.-smoothstep(.406,.49,border));
    if (blend<=0.) return vec3(0.);
    float radius=clamp(.069*gap,.046,.39);
    vec4 pane=textureLod(uSunFilter,m.xy,log2(radius*texels));
    sun=mix(sun,1.-pane.r,.89*blend);
    return blend*(vec3(1.,.283,.084)*pane.b+vec3(.072,.648,1.)*(1.-pane.a));
}
#endif

vec4 field(vec2 uv) {
    vec4 f = texture(uField,uv);
    f.rgb = mix(f.rgb,(f.rgb*255.-128.)*vec3(.94,.94,.27)/127.,uEncoded);
    return f;
}

void main() {
    vec3 p = vPos;
    vec3 v = normalize(cameraPosition-p);
    float dist = length(cameraPosition-p);
    vec2 uv = (p.xz-uFieldCenter)/uFieldSpan+.5;
    vec4 f = field(uv);
    vec2 dx = vec2(uTexel,0.);
    // A label points BACK to the original film. A larger patch of that
    // film in one square metre here is compression, not dilution. Constant
    // offsets disappear, and the shears cancel for a rigid rotation.
    float scale = .5/(uFieldSpan*uTexel);
    vec3 across = (field(uv+dx).rgb-field(uv-dx).rgb)*scale;
    vec3 along = (field(uv+dx.yx).rgb-field(uv-dx.yx).rgb)*scale;
    vec2 slope = vec2(across.b,along.b);
    float area = (1.+across.x)*(1.+along.y)-across.y*along.x;
    float packedDye = smoothstep(1.075,2.33,area);
    float stretched = 1.-smoothstep(.23,.94,area);
    vec4 stain = uHasDye ? textureLod(uDye,uv,0.) : vec4(0.);
    float coverage = stain.a*smoothstep(.004,.063,stain.a);
    float agitation = f.a;
    float bank = smoothstep(.007,.074,f.b);
    float well = smoothstep(.009,.107,-f.b);
    float draw = length(f.rg);
    float t = uTime*.132;
    vec2 at = p.xz+uOrigin.xz+f.rg;
    vec2 wave = inkSpace(vSource);
    vec2 local = wave+f.rg;
    vec2 q = local + .17*slope;
    // The second byte is a distance ramp stamped by the actual trunk and
    // toe sections. Back up the incoming pour as it squeezes past a foot.
    float pressure = vCanopy.y;
    q += vec2(.73,-1.16)*pressure*pressure;
    q.x += .78*sin(.63*q.y+.48*t)+.45*cos(q.y*1.17-.35*t+q.x*.62);
    q.y += .56*sin(q.x*1.17-.51*t)+.46*cos(q.y*.67+.42*t);
    q = twist(q*.57,vec2(-.39,3.38),2.42+.67*sin(.81*t));
    q = twist(q,vec2(1.1,1.21),-2.65+.87*cos(1.02*t));
    q = twist(q,vec2(-1.99,.3),1.92+sin(t*.56));
    q = twist(q,vec2(1.4,-2.8),-2.65+.58*cos(t*.62));
    vec2 flow = knead(q*1.27,t);
    vec2 small = n4(flow*3.7+q*.83-t*.09).rg;
    vec2 veins = n4(flow*8.7+small*.38).ba;
    float body = flow.x+.217*sin(flow.y*2.3+t*.26)+.145*flow.y+.093*small.x+.02*veins.x;
    float band = .604*body+.045*sin(9.2*body+flow.y*.78)+.026*cos(flow.y*3.6+body*11.);
    band += .0085*sin(band*38.+flow.y*1.9)+.0037*veins.y;
    float lace = thread(band*8.6+.25*small.y,.047);
    float micro = thread(band*24.+flow.y*.83+veins.y*.15,.034);
    float seamScale = .5+.5*sin(flow.y*4.6+flow.x*1.4+t*.23);
    float wire = thread(band*1.3+flow.y*.18+.033*sin(q.x*3.7+q.y*1.42),.0038+.004*seamScale);
    wire *= .34+.61*seamScale;
    // Transport the colour boundary too. A step at a confluence pulls actual
    // strands from the other bank instead of moving lines under a fixed tint.
    vec2 region = province(vSource+f.rg);
    float lod = paintLod(band);
    vec3 n = normalize(vBank-vec3(slope.x,0.,slope.y)*vBank.y);
    // Measure unresolved slope energy before adding any derivative-based
    // relief. The planar mirror and the highlight lobe share this footprint.
    vec3 nx = dFdx(n), ny = dFdy(n);
    float spread = smoothstep(.00025,.037,dot(nx,nx)+dot(ny,ny));
    if (dot(n,v)<0.) n=-n;
    // The sharp filaments float on the skin. Sight down through the clear
    // layer to the colour below; the offset follows the local twisted pour.
    // Keep LOD on the original coordinates, not a derivative of a derivative.
    vec3 axis = surfaceSlope(p,n,body);
    float path = (.014+.016*bank+.009*draw)*inversesqrt(1.+.53*dot(axis,axis));
    float buried = band-path*(1.+.43*packedDye-.34*stretched)*dot(axis,v);
    float canopy = 1.-smoothstep(1.2,6.15,length((at-vec2(5.2,-1.51))*vec2(.84,1.)));
    float blush = smoothstep(.18,.81,cos(flow.y*1.47-band*1.51+.7)+.59*small.x);
    float shell = smoothstep(.06,.91,.35*sin(.9*flow.x+.8*t)+.72*cos(1.42*flow.y+sin(flow.x*1.26))+.39*small.y);
    vec3 pigment = vec3(0.);
    if (region.y<1.) {
        float pink = smoothstep(-.46,.71,.66*sin(q.y*.96+q.x*1.12-.45*t)+.34*small.x);
        float ebb = 1.-smoothstep(2.1,5.8,length(at-vec2(.14,-3.12)));
        pigment = mix(samplePaint(0.,buried,lod),samplePaint(1.,buried+.044,lod),.77*pink);
        pigment = mix(pigment,samplePaint(3.,buried+.27,lod),canopy*.96);
        pigment = mix(pigment,samplePaint(4.,buried+.41,lod),ebb*.66);
        pigment = mix(pigment,samplePaint(7.,buried+.39,lod),.39*blush*(1.-canopy));
    }
    if (region.y>0.) {
        float inlet = .73*blush-.54*shell+.28*veins.x;
        pigment = mix(pigment,sampleLocal(region,inlet,buried,lod),region.y);
    }
    float opal = shell*.72*(1.-.79*canopy)*(1.-.78*region.y);
    pigment = mix(pigment,samplePaint(6.,buried*1.14,paintLod(band*1.14)),opal);

    // A cut exposes the next stratum. A landing uncovers the warmer core of
    // a fold; a takeoff stretches the skin and lifts the other vein with it.
    float pulse = rinse(p,1.);
    float exposed = smoothstep(.022,.51,agitation+.14*draw+.11*well);
    float bloom = exposed*abs(pulse);
    float depth = band+.26+.087*sin(11.*band+t)+.34*agitation+.22*(f.r+f.g)+.12*pulse;
    float turned = smoothstep(-.02,.55,cos(depth*13.7+flow.y*1.86+f.g*4.46));
    float innerLod = paintLod(depth);
    float wireIn = thread(depth*2.7+flow.y*.16,.02);
    vec3 inner = vec3(0.);
    if (exposed>0.) {
        if (region.y<1.) inner = mix(samplePaint(7.,depth,innerLod),samplePaint(4.,depth+.27,innerLod),turned);
        if (region.y>0.) inner = mix(inner,sampleLocal(region,2.4+1.33*turned+.62*pulse,depth,innerLod),region.y);
        inner = mix(inner,vec3(1.6,.81,.18),wireIn*.75);
    }
    float dragged = smoothstep(.035,.32,draw)*exposed;
    float comb = thread(4.7*draw+.81*agitation+1.35*f.b+.14*small.y,.048)*dragged;
    float cut = exposed*(.79+.18*well-.42*bank)+comb*.29*(1.-well);
    pigment = mix(pigment,inner,sat(cut+.26*bloom));
    vec2 sediment = n4(vec2(145.*band+veins.x,flow.y*4.75)).rg;
    float fiber = n4(vec2(454.*band+small.x*2.,flow.y*19.)).a;
    pigment *= 1.+.19*small.y+.13*veins.x+.22*sediment.x+.12*fiber;
    pigment = mix(pigment,vec3(1.19,.38,.066),wire*.86);
    pigment += vec3(.24,.21,.26)*(.38*lace+.19*micro);
    pigment += vec3(.04,.059,.078)*smoothstep(.22,.44,sediment.g+.19*small.y);

    float fall = at.y+3.12;
    float seam = at.x-.14-.23*sin(fall*1.06);
    float crease = exp(-sq(seam*14.))*(1.-smoothstep(1.4,2.83,abs(fall-1.55)));
    float shaft = exp(-sq((at.x-uGate.x-.21*sin(fall*1.18))*(2.61-.62*uGate.w)));
    float reach = .82+3.52*uGate.w;
    shaft *= smoothstep(-.78,.18,fall)*(1.-smoothstep(reach*.42,reach,fall))*uGate.w;
    float gold = max(crease,shaft);
    pigment = mix(pigment,vec3(1.17,.73,.48),gold*.89);
    // Use the broad dye field for slope. Sharp filaments stay under the varnish:
    // differentiating them as height creates flickering ore-like edges.
    float ripple = .0094*sin(TAU*body*.89)+.0056*sin(5.4*flow.y-1.3*flow.x);
    ripple += .005*small.r+.008*agitation+.011*coverage;
    float nearFilm = 1.-smoothstep(3.,12.,dist);
    float wet = sat(.47+.37*shell+.22*small.y+.58*bank+.39*dragged-.26*well+.5*coverage);
    float wash=0.;
    vec3 runoff=vec3(0.);
    if (pressure>0.) {
        // Integer wavelengths per 32 m: the advancing head keeps its phase
        // over an origin shift and continues up the roots in woodlandDye.
        float head=dot(p.xz+f.rg,vec2(4.,-7.))*(TAU/32.)-.76*uTime;
        float tide=sin(head+.53*sin(2.*head-4.*pressure));
        float level=pressure+.051*tide+.061*small.x+.045*agitation;
        float stream=level*2.43+.054*sin(3.*head+level*7.)+.023*veins.y;
        float ribbon=.5+.5*cos(TAU*stream);
        float goldEdge=smoothstep(.75,.98,ribbon);
        float pool=smoothstep(.07,.58,level);
        float tongue=smoothstep(.13,.65,tide+.25*small.y);
        vec3 river=mix(vec3(.008,.078,.19),vec3(.015,.85,.69),ribbon);
        river=mix(river,vec3(1.31,.068,.19),tongue);
        runoff=mix(orchard(river,p.xz),vec3(1.76,.68,.074),goldEdge*.9);
        // A bright lifted bank, then a narrow occluded line at the bark.
        runoff*=1.-.57*smoothstep(.8,.98,level);
        wash=pool*(.4+.46*ribbon)*(1.-.73*exposed);
        ripple+=pool*(.031*ribbon+.023*level);
        wet=mix(wet,1.,.81*pool);
    }
    float sun=localSun(p,vBank);
#ifndef SIPHON
    float skyLight=ridgeShade(p);
    vec3 filtered=underGlass(p,sun)*skyLight;
    sun*=skyLight;
#endif
    if (vCanopy.x>.001) {
        // Veins collect in the low blue-green hollows. Where a canopy opens,
        // thinning resin turns honey coloured and the reflected sky returns.
        float moss = smoothstep(-.58,.53,small.y+.5*flow.y+.29*shell);
        float goldLeaf = smoothstep(.4,.94,flow.x-.26*flow.y+.17*small.x);
        vec3 mossDye = mix(vec3(.012,.063,.098),vec3(.042,.37,.22),moss);
        mossDye = mix(orchard(mossDye,p.xz),vec3(.62,.245,.048),goldLeaf*.73);
        mossDye += vec3(.38,.56,.13)*(.32*lace+.47*wire+.18*micro);
        float glass = (.70-.32*wet+.26*(1.-sun))*(1.-.72*exposed);
        pigment = mix(pigment,.28*pigment+mossDye,vCanopy.x*sat(glass+.26));
    }
    // The elevated banks carry broad, slow folds. Preserve the sharp,
    // moving whites for actual water, the drawn marks and the wet feet.
    float backdrop = smoothstep(.052,.34,1.-vBank.y)*smoothstep(2.,7.,dist);
    backdrop = max(backdrop,.68*smoothstep(8.,24.,dist));
    backdrop *= (1.-.95*exposed)*(1.-.64*vCanopy.x);
    if (backdrop>.001) {
        vec2 cliff=lattice(.092*wave+.11*p.y).xy;
        float strata=.071*p.y+.39*cliff.x+.21*cliff.y+.027*sin(7.*cliff.x+.36*t);
        vec3 mineral=sampleLocal(region,.21*cliff.y,strata,4.);
        // Roll off thin light veins without bleaching the deep dyes.
        mineral *= .60/(1.+1.7*min(min(mineral.r,mineral.g),mineral.b));
        pigment = mix(pigment,mineral,.85*backdrop);
        wet *= 1.-.48*backdrop;
        ripple *= 1.-.78*backdrop;
    }
    pigment=mix(pigment,runoff,wash);
    // Capillary fingers run out from the *settled path*, in the pigment
    // that made it this far. Brush, paws and feet all pull on that colour.
    vec2 alongBank=p.xz+f.rg+.37*small+.13*veins;
    vec4 water=textureLod(uBanks,alongBank/128.+.5,0.);
    float bleed=water.a*(1.-smoothstep(34.,45.,distance(p.xz,uWalker.xz)));
    if (bleed>.001) {
        vec3 washDye=water.rgb/max(.004,water.a);
        float capillary=smoothstep(.18,.86,bleed+.22*sin(TAU*band*2.3)+.18*small.y);
        vec3 vein=washDye*(.27+.29*shell+.18*lace+.54*wire);
        pigment=mix(pigment,vein,.79*capillary*(1.-.64*exposed));
    }
    // More suspended pigment at a converging fold absorbs the weaker
    // channels first. Recovery of the labels also releases this colour.
    float peak = max(pigment.r,max(pigment.g,pigment.b));
    pigment *= 1.+packedDye*(.14-.46*(1.-pigment/max(.05,peak)));
    vec3 carried = stain.rgb/max(.004,stain.a);
    pigment = mix(pigment,carried*(1.+.18*small.y+.14*sediment.x),coverage);
#ifdef SIPHON
    vec3 base = gardenSoil(pigment,p,n,n,1.,f);
    gl_FragColor=vec4(clamp(mix(base,pigment,coverage),0.,1.),1.);
    return;
#endif

    // A second immiscible pour breaks into cells at the edge of the dye.
    // The liquid coordinates carry both skins, but the lower one is seen
    // through a few centimetres of clear resin. Keep their gradients separate.
    vec2 cells=mat2(.8,.6,-.6,.8)*(1.87*local+vec2(11.3*body,3.5*flow.y))+.86*small+.38*veins;
    vec4 drops=n4(cells);
    float island=.63*drops.r+.35*veins.x+.26*sin(TAU*band*2.+1.46*small.x)-.154;
    float width=max(.009,.65*fwidth(island));
    float suspension=nearFilm*smoothstep(.12,.84,small.x+.52*seamScale+.6*packedDye+.19*stretched)*(1.-coverage);
    float laceMask=suspension*(1.-smoothstep(.062,.24,width));
    float skin=smoothstep(-width,width,island);
    float line=1.-smoothstep(.004,.036+width,abs(island));
    float dome=smoothstep(-.121,.11,island);
    vec2 through=cells-(.128+.186*dome)*v.xz;
    float pocket=smoothstep(.012,.19,.63*n4(through).r+.35*veins.x+.26*sin(TAU*band*2.+1.46*small.x));
    pigment*=1.+laceMask*(.19*skin-.37*pocket-.17*line+.34*max(skin-pocket,0.));
    vec3 pearl=mix(vec3(.38,.67,.76),vec3(1.24,.73,.38),seamScale);
    pigment+=pearl*line*laceMask*(.09+.33*sun);
    ripple+=.0038*suspension*dome;
    float root=0.;
#ifndef SIPHON
    vec2 rootOffset=p.xz-uWalker.xz;
    float range2=dot(rootOffset,rootOffset);
    if (range2<44.) {
        vec2 printAt=(p.xz-uRootWindow.xy)*uRootWindow.z+.5;
        vec2 mark=textureLod(uRootPrints,printAt,0.).rg;
        float separation=abs(p.y*mark.r-48.*mark.g);
        root=mark.r*(1.-smoothstep(.108,.28,separation))*(1.-smoothstep(25.,44.,range2));
    }
#endif
    // The wet collar curves up against the stem, underneath the reflection.
    ripple+=.027*root;
    float wetRim = smoothstep(1.8,11.,length(surfaceSlope(p,n,coverage)));
    vec3 brush = striae(p,n,body*37.+flow.y*2.3+1.13*veins.x);
    n = relief(p,n,swell(wave,vSource)+ripple*(.16+.84*nearFilm)+.022*crease);
    n = normalize(n-brush*(.055-.024*wet)*nearFilm);
    float fresnel = sq(sq(1.-sat(dot(n,v))));
    vec3 r = reflect(-v,n);
    vec2 ref = vec2(.5,-.5)*vMirror.xy/max(vMirror.w,.01)+.5;
    vec2 bend = (viewMatrix*vec4(n.x,0.,n.z,0.)).xz;
    ref += bend*vec2(.17,-.219)*(1.-.5*fresnel);
    float edge = smoothstep(.0,.085,min(min(ref.x,ref.y),1.-max(ref.x,ref.y)));
    float roughness = .18+.33*(1.-fresnel)+1.84*sq(1.-wet)+.84*(1.-nearFilm)+1.79*spread;
    float flatness = (1.-smoothstep(.13,1.7,abs(p.y-uLevel)))*smoothstep(.41,.94,vBank.y);
    vec3 reflection = textureLod(uReflection,clamp(ref,.002,.998),roughness).rgb;
    float shadow = exp(-sq((at.x+7.)*.37)-sq((at.y+.25)*.293))+.81*exp(-sq((at.x-6.2)*.56)-sq((at.y+1.4)*.46));
    float gloss = (.51+.54*wet+.27*bank)*(1.-.36*spread)*(1.-.44*backdrop);
    vec3 coat = litVarnish(pigment,n,v,p,gloss,body,sun);
    coat *= 1.-.46*shadow;
#ifndef SIPHON
    // Transmitted light picks up the displaced slope of the wet surface.
    float focus=.45+.36*sq(sat(dot(n,SUN)))+.19*cos(16.*body+4.*flow.y);
    coat+=filtered*focus*(.19+pigment*1.34)*sat(vBank.y);
#endif
    // Beyond the mirror plane only the clear coat reflects the distant sky.
    float film = .039+.103*wet+.473*fresnel+.031*sin(6.*band+flow.y);
    float pool = edge*flatness;
    vec3 color = mix(coat,reflection,film*pool*(1.-.47*exposed));
    color += reflection*(.012+.081*fresnel)*pool;
    if (uDusk.z>.0) {
        // Broad pools of light below the two nearest lanterns. They stay
        // anchored to the grove as the world origin slides under the player.
        vec2 left=p.xz-uLamps-vec2(-4.45,5.72), right=p.xz-uLamps-vec2(4.67,-10.32);
        float halo=exp(-.128*dot(left,left))+exp(-.075*dot(right,right));
        float wick=.91+.09*sin(1.04*uTime+.4*small.x);
        color+=vec3(1.2,.246,.026)*halo*wick*uDusk.z*(.14+.48*wet+.24*wire)*sat(n.y);
    }
    color += runoff*wash*.21;
    float veinGlow = dot(uPetals,vec4(.31,.28,.22,.19));
    color += vec3(1.45,.54,.081)*(gold*(.32+1.7*uGate.w)+canopy*veinGlow*wire*1.38);
    // A dark compressed foot and a bright, view-dependent edge make a bank
    // read as displaced mass rather than a luminous outline around the input.
    float meniscus = smoothstep(.051,.38,length(slope));
    float fold = smoothstep(-.08,.35,dot(slope,vec2(.83,.55)));
    float glint = pow(sat(.37+.63*dot(r,KEY)),12.);
    color *= 1.-.23*well;
    color += inner*(exposed*(.27+.32*comb)+bloom*(.35+.42*lace))*(1.-coverage);
    // Look towards the sun through an extended lip. Its short optical
    // path scatters pigment-coloured light; a bunched bank stays opaque.
    float forward = sq(sq(sat(dot(-v,SUN))));
    float thin = stretched*bank*sun*(.12+.67*forward+.18*fresnel);
    color += thin*(vec3(.36,.12,.052)+pigment*vec3(1.14,.86,.71));
    vec3 bankLight = mix(vec3(.33,.32,.39),reflection,pool);
    color += (.31*bankLight+vec3(.33,.31,.28))*(bank+.6*meniscus)*(.06+.29*fold+.72*glint);
    color += vec3(.0,.41,.19)*canopy*(.27+.69*wire+.41*lace);
    float pore = flecks(local*22.4+vec2(body,flow.y)*3.72,exposed);
    color += vec3(1.,.93,.89)*pore*(.68+.95*exposed);
    // The transported film lies over the earth as well as the lacquer.
    // Let the lit meniscus show through until the stain has settled.
    vec3 earth = gardenSoil(color,p,n,v,sun,f);
    color = mix(earth,color,coverage);
    // A slightly darker contact edge keeps like-coloured deposits legible.
    // Only the lifted heads catch the pale reflection, not the settled veins.
    color *= 1.-.34*wetRim*(1.-.65*coverage);
    color*=1.-vec3(.78,.74,.63)*root;
    float inkCrest = coverage*smoothstep(.016,.065,f.b);
    color += inkCrest*(vec3(.54,.61,.68)+.37*carried)*(.72+.28*sun);
#ifndef SIPHON
    color = atmosphere(rootLight(glazeAt(p,color,uDrive),p.xz),p,v);
#endif
    gl_FragColor = vec4(color,1.);
}
