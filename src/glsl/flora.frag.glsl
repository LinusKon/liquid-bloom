uniform float uResMotion, uCut;
uniform vec4 uBotany[SWATCHES];
varying vec3 vPos, vNormal, vSurface, vTrait;
flat varying vec4 vInk, vSap;
flat varying vec3 vBefore;

// Each flower keeps its own dye when transplanted to another colour province.
// The stem and leaves use a related malachite gradient, not the blossom hue.
vec3 petalDye(int kind, float trait, float u, float margin) {
    int base=kind*3;
    vec3 throat=uBotany[base].rgb;
    vec3 heart=uBotany[base+1].rgb;
    vec3 lip=uBotany[base+2].rgb;
    // Broader colour families on the original flowers of the cove.
    if (kind==0) heart.b*=.54+1.58*trait;
    else if (kind==1) heart.rg*=vec2(.56+1.68*trait,1.-.68*trait);
    else if (kind==2) heart=mix(vec3(.47,.76,1.06),heart,trait);
    else if (kind==3) heart.b*=1.61-.93*trait;
    else if (kind==4) heart.g*=.44+1.05*trait;
    else heart=mix(heart,mix(throat,lip,trait),.23);
    vec3 dye=mix(throat,1.14*heart,smoothstep(.025,.509,u));
    return mix(dye,1.15*lip,sat(.83*smoothstep(.55,1.,u)+.29*margin));
}

void main() {
    if (uMirror>.5 && vPos.y<uLevel-.05) discard;
    if (uMirror<.5 && distance(cameraPosition,vPos)<max(.21,uCut)) discard;
    vec3 v=normalize(cameraPosition-vPos);
    float organ=vInk.x, focus=vTrait.z;
    int kind=int(vInk.w);
    vec2 uv=vSurface.xy;
    if (organ>4.5) {
        vec2 d=abs(2.*uv-1.);
        float ray=sq(sat(1.-max(d.x,d.y)-8.*d.x*d.y));
        if (ray<.026) discard;
        vec3 spark=kind==5 ? vec3(1.,.748,.225) : uBotany[kind*3+2].rgb;
        vec3 starlight=spark*(.69+8.*ray)*(.72+.72*vInk.z);
        gl_FragColor=vec4(atmosphere(starlight,vPos,v),1.);
        return;
    }
    vec3 n=normalize(vNormal);
    if (dot(n,v)<0.) n=-n;
    float u=uv.x, id=vInk.y, tint=vTrait.x, gene=vTrait.y;
    bool blade=organ>.5 && organ<2.5;
    float sun=sunlit(vPos,n);
    vec2 pixel=fwidth(uv);
    float rim=sq(1.-sat(dot(n,v)));
    if (organ>4.) {
        // A lens over the emerald blade. The caustic is on the opposite
        // side of the meniscus from the sky caught in its surface.
        vec3 r=reflect(-v,n);
        vec3 pool=mix(vec3(.003,.057,.061),vec3(.082,.412,.13),tint);
        float caustic=sq(sat(dot(refract(-v,n,.752),-KEY)));
        vec3 drop=litVarnish(pool,n,v,vPos,1.12,gene,sun)
            +vec3(.47,.86,.72)*(.36*rim+sun*sq(sq(caustic)))
            +vec3(1.6,1.46,1.17)*pow(sat(r.y),22.);
        gl_FragColor=vec4(atmosphere(drop,vPos,v),1.);
        return;
    }
    bool leaf=organ==1. || (kind==3 && blade);
    float flutes=kind==11 ? 2. : kind==24 || kind==30 ? 4. : 5.;
    float across=blade ? uv.y*2.-1. : cos(TAU*uv.y*flutes);
    float w=abs(across);
    float distanceToLip=blade ? min(.57*(1.-w),1.-u) : 1.-u;
    float edge=1.-smoothstep(0.,.194,distanceToLip);
    float hem=1.-smoothstep(.006,.047,abs(distanceToLip-.034));
    float tuck=1.-smoothstep(.0,.071,abs(distanceToLip-.103));
    float t=uTime*(.09+.31*uResMotion);
    vec2 stream=vec2(3.1*u-.19*t,2.3*across+gene*17.+id);
    vec2 paintFlow=lattice(stream).xy;
    float root=u+.128*paintFlow.x+.053*sin(9.*across+id+gene*TAU-.55*t);
    float fold=across*(1.48+.64*u)+.24*paintFlow.y+.157*sin(u*6.24+id+t);
    // The sap drifts beneath a fixed skeleton. Offsetting alternate forks
    // keeps the veins attached to the midrib rather than a scrolling print.
    float reach=leaf ? 1.08 : .66+.41*tint;
    float costa=across+.042*sin(7.*u+id)*u;
    float width=.147-.078*u;
    float keel=blade ? 1.-smoothstep(.014,width,abs(costa)) : smoothstep(.74,1.,across);
    float gutter=blade ? 1.-smoothstep(.0,.083,abs(abs(costa)-width)) : 0.;
    float rib=keel*(1.-smoothstep(.027,.136,pixel.y));
    float arch=(5.+3.*gene)*u-reach*w*(.57+.79*w)+.17*across+.092*sin(7.*u+id);
    float bladeMask=smoothstep(.04,.18,u)*(1.-smoothstep(.79,.99,u));
    float branch=thread(arch,.086-.048*w);
    float fork=thread(arch+.91*max(0.,w-.36),.043)*smoothstep(.31,.56,w);
    float veins=bladeMask*(1.-edge)*sat(branch+fork*.76);
    float vein=sat(.91*rib+(blade ? (leaf ? .93 : .74)*veins : .24*veins));
    // Broad radial pleats hold their shape while the liquid layer moves.
    // A curled lip has both a thin, light-catching roll and a darker tuck.
    float pleat=blade ? across*(1.17+.69*u)+.12*sin(5.*u+id+2.8*across)
                      : uv.y*flutes+.034*sin(6.*u+id);
    float pillow=.5+.5*cos(TAU*pleat);
    float reliefMask=1.-smoothstep(.11,.45,fwidth(pleat));
    float high=mix(.5,pillow,reliefMask);
    float fibre=blade ? (7.+6.*gene)*across*(.59+.41*u)+.43*sin(3.1*across+6.*u+id)
                      : uv.y*(kind==7 ? 36. : 15.)+.26*sin(4.*u+id);
    float silk=thread(fibre,.086);
    float detail=1.-smoothstep(.034,.147,max(pixel.x,pixel.y));
    // Long velvet fibres on the blade, rounded pollen grains on the seed
    // button. Filter their slope *after* taking derivatives of the relief.
    float grain=0., grainMask=0.;
    if (uMirror<.5) {
        vec2 cloth=organ==4. ? vec2(5.*u,10.*uv.y+2.25*u) : vec2(21.*u+id,3.4*fibre);
        float footprint=length(fwidth(cloth));
        if (organ==4.) {
            vec2 cell=vec2(floor(cloth.x),mod(floor(cloth.y),10.));
            vec4 seed=textureLod(uNoise,(cell+floor(17.*gene+id)+.5)/256.,0.);
            vec2 d=fract(cloth)-.5-.24*(seed.xy-.5);
            grain=(1.-smoothstep(.0,.125,dot(d,d)))*(.68+.32*seed.a)-.24;
            grainMask=1.-smoothstep(.13,.6,footprint);
        } else {
            grain=lattice(cloth).g;
            grainMask=1.-smoothstep(.21,.94,footprint);
        }
    }
    float pile=grain*grainMask;
    vec3 honey=vec3(1.46,.647+.247*tint,.043);
    vec3 dye;
    float radiance=0.;
    if (organ<1.5) {
        float green=sat(.51*root+.28*tint+.19*cos(id)+.15*paintFlow.y);
        dye=mix(vec3(.002,.034,.069),vec3(.042,.47,.136),green);
        dye*=.63+.46*smoothstep(.04,.7,u)+.19*pile+.13*silk+.21*high;
        dye+=vec3(.157,.265,.067)*vein+vec3(.11,.13,.013)*edge;
        if (organ<.5) dye*=.65;
    } else if (organ<3.5) {
        dye=petalDye(kind,tint,root,edge);
        dye=mix(dye,honey,vInk.z*(.72+.22*paintFlow.x));
        float tier=uBotany[kind*3].w;
        radiance=.067+.085*edge;
        if (tier>=2.) radiance+=(tier-1.)*(.128+.118*vein+.096*edge);
        if (kind==0 || kind==13) {
            // A pool of black cherry at the throat fans into red rays.
            float tongues=sat(.5+.5*cos(5.7*fold+2.*paintFlow.y));
            float pool=1.-smoothstep(.095,.315,root-.19*tongues);
            dye=mix(dye,vec3(.104,.002,.028),.89*pool);
            if (kind==13) dye=mix(dye,honey,.54*tongues*smoothstep(.32,.95,u));
        } else if (kind==1 || kind==11) {
            float lobe=smoothstep(.16,.97,across);
            dye=mix(dye,uBotany[kind*3+2].rgb,.47*lobe*smoothstep(.32,.93,root));
            radiance+=.19*lobe;
        } else if (kind==4 || kind==7) {
            // Velvet freckles inside a lily; opal islands and translucent
            // gills on the caps. Subpixel islands dissolve into the dye.
            bool cap=kind==7;
            vec2 freq=cap ? vec2(5.,13.) : vec2(11.,8.);
            vec2 cell=uv*freq+id+7.*gene;
            vec4 spot=textureLod(uNoise,(floor(cell)+.5)/256.,0.);
            float r=length(fract(cell)-.5-.44*(spot.xy-.5));
            float aa=max(.001,.53*length(pixel*freq));
            float rad=cap ? .14+.19*spot.z : .16;
            float dotMask=(1.-smoothstep(rad-aa,rad+aa,r))*step(.57,spot.w)
                *(1.-smoothstep(.36,.69,u))*(1.-smoothstep(.1,.53,aa));
            if (cap) {
                float gill=smoothstep(.77,.85,u);
                dye=mix(dye,vec3(1.16,.781,.984),dotMask+(.38+.47*silk)*gill);
                radiance+=(.3+.24*silk)*gill+.23*dotMask;
            } else dye*=1.-.82*dotMask;
        } else if (kind==5) {
            dye=mix(dye,honey,.79*smoothstep(.84,1.,abs(across)));
        } else if (kind==8 || kind==12) {
            float seam=smoothstep(.63,1.,u)*(.36+.64*edge);
            dye+=vec3(.29,.53,.57)*seam;
            radiance+=.26*seam;
        } else if (kind==9) {
            float seam=smoothstep(.63,1.,across);
            float lamp=sat(1.-sq(2.48*(root-.57)));
            dye=mix(dye,honey,seam*.59+.25*lamp);
            radiance+=.61*lamp+.24*seam;
        } else if (kind==14) {
            // Rings of ink form a peacock eye on each of the four lobes.
            vec2 q=vec2((u-.663)*5.7,across*1.96);
            float r=length(q)+.093*paintFlow.y;
            float aa=.064+min(.36,length(pixel*vec2(3.,2.)));
            float halo=1.-smoothstep(.08,.08+aa,abs(r-.88));
            dye=mix(dye,vec3(.015,.006,.072),1.-smoothstep(.78,.78+aa,r));
            dye+=vec3(.12,.96,1.24)*(halo+.93*(1.-smoothstep(.25,.25+aa,r)));
            radiance+=.56*halo;
        } else if (kind==16) {
            // A violet reflection breaks into stripes on the pleated fan.
            float prism=.5+.5*detail*cos(3.*TAU*across+2.8*dot(n,v)+tint);
            float beard=(1.-smoothstep(.056,.218,w))*bladeMask*step(2.,id);
            dye=mix(dye,vec3(.236,.042,.873),.55*prism*(1.-edge));
            dye=mix(dye,honey,beard*(.81+.19*silk));
            radiance+=.24*edge+.18*beard;
        } else if (kind==17) {
            float seam=blade ? edge : smoothstep(.34,.5,abs(uv.y-.5));
            float glow=sat(1.-sq(2.76*(u-.59)));
            dye=mix(dye,honey,.62*seam+.19*glow);
            radiance+=.29*seam+(blade ? .07 : .49)*glow;
        } else if (kind==18) {
            float rimGold=1.-smoothstep(.024,.084,abs(u-.805));
            dye=mix(dye,honey,rimGold);
            float bore=smoothstep(.823,.973,u);
            dye=mix(dye,vec3(.073,.001,.011),bore);
            radiance=radiance*(1.-bore)+.49*rimGold;
        } else if (kind==19) {
            // One face per strip. Outline its actual bevel and set alternating
            // dark/light depths so the inner seed reads through the cage.
            float bevel=1.-smoothstep(.014,.076+min(.12,pixel.y),min(uv.y,1.-uv.y));
            float flash=sq(sat(dot(reflect(-v,n),KEY)));
            dye*=.44+.47*mod(id,2.)+.37*flash;
            dye+=vec3(.049,.664,.93)*(.63*bevel*detail+flash*flash);
            radiance+=.31*bevel*detail;
            if (id==14.) dye+=vec3(.22,.69,.72)*(.56+u);
        } else if (kind==20) {
            if (blade) {
                // The streamers are nearly colourless except at their root.
                dye=mix(dye,vec3(.94,1.,1.14),smoothstep(.02,.34,u)*.91);
            } else {
                float spot=smoothstep(.39,.56,.5+.42*sin(17.*u+7.*uv.y*TAU+id)+paintFlow.x);
                dye=mix(vec3(1.14,.321,.013),vec3(1.27,.77,.139),.45*spot*detail+.28*silk);
                dye=mix(dye,vec3(.84,.034,.012),.81*smoothstep(.36,.51,root+.131*across)*(1.-spot*detail));
                float eye=length(vec2(3.4*(u-.166),cos(TAU*uv.y)*.72));
                float aa=.021+min(.29,3.4*pixel.x+3.*pixel.y);
                dye=mix(dye,vec3(.046,.009,.065),(1.-smoothstep(.093,.093+aa,eye))*detail);
                dye+=vec3(1.28,1.07,.62)*(1.-smoothstep(.021,.051+aa,eye))*detail;
            }
        } else if (kind==21) {
            float suture=1.-smoothstep(.028,.146,min(u,1.-u));
            float pearl=.5+.5*detail*cos(3.*TAU*uv.y+1.1*sin(.68*id));
            dye=mix(vec3(.681,.092,.004),honey,.29+.49*pearl+.15*paintFlow.y);
            dye=mix(dye,vec3(1.27,1.03,.59),.83*suture);
            if (id==18.) dye*=1.-.94*smoothstep(.16,.76,u);
            radiance+=.22*suture;
        } else if (kind==22) {
            // Water travels along the seven ribs, lighting two nested
            // scallops in the enamel before falling into the honey threads.
            float fall=u+.139*sq(across)+.025*paintFlow.y;
            float band=1.-smoothstep(.009,.033+pixel.x,abs(abs(fall-.794)-.083));
            float pool=smoothstep(.7,1.,cos(8.7*fall-2.64*t+.86*id));
            float seam=detail*band*(1.-smoothstep(.76,.98,w));
            dye=mix(dye,vec3(.007,.037,.301),.72*sq(w)*(1.-edge));
            dye+=vec3(.041,.8,.96)*(seam+.49*vein)*(.54+.89*pool);
            dye=mix(dye,honey,.68*smoothstep(.923,1.,u)*(1.-w));
            radiance+=.24*seam+.41*pool*(vein+.56*edge);
        } else if (kind==23) {
            // Fine deposition lines cross the carved radial ribs. The
            // interference colour changes with the eye, not the sun.
            float ribs=.5+.5*cos(4.*TAU*across);
            float strata=detail*cos(15.*TAU*u+.92*paintFlow.x+2.3*ribs)
                *(1.-smoothstep(.009,.034,pixel.x));
            float film=7.6*dot(n,v)+2.47*paintFlow.x+3.*u+.47*strata;
            vec3 nacre=.56+.42*cos(vec3(.12,2.22,4.31)+film);
            if (blade) {
                dye=mix(dye,nacre,.24+.29*rim+.13*ribs*detail);
                dye+=vec3(.22,.17,.12)*(.81*ribs*detail+.37*strata+edge);
                radiance+=.14*edge;
            } else {
                vec3 fire=mix(vec3(.039,.29,.7),vec3(1.2,.491,.149),smoothstep(-.36,.66,n.y));
                dye=fire*.67+nacre*(.41+.52*rim)+.17;
                radiance+=.36+.26*rim;
            }
        } else if (kind==24) {
            // Dark spent husk against hot vermilion. Moving coals gather
            // along the forks of each vein and shine through the open cage.
            float coal=.5+.5*sin(8.*root-2.24*t+1.8*paintFlow.y+id);
            if (blade) {
                float charred=smoothstep(.41,.99,w)*(1.-.68*edge);
                dye=mix(dye,vec3(.073,.002,.162),.91*charred);
                dye+=vec3(1.22,.263,.006)*(vein*(.43+.66*coal)+.37*silk*coal);
                radiance+=.21*coal+.25*vein;
            } else {
                dye=mix(vec3(1.17,.049,.004),vec3(1.55,.89,.083),.39*coal+.46*keel+.15*silk);
                radiance+=.84+.41*coal;
            }
        }
        float glossStripe=.14*silk+.23*pile;
        dye*=.71+.32*paintFlow.y+.13*vein+.117*sin(5.*fold+.66*t)+glossStripe+.28*high;
        dye+=mix(uBotany[kind*3+2].rgb,honey,.21)*(.207*vein+.047*silk+.066*hem*detail);
    } else {
        dye=mix(vec3(.092,.002,.024),honey,sat(.5+.5*vInk.z));
        dye*=.42+.53*u+.16*silk+.77*pile+.11*high;
        radiance=.29*max(vInk.z,0.);
    }
    if (any(greaterThan(vSap.rgb,vec3(0.)))) {
        // The pulse climbs the stalk, then takes the midrib before the
        // surrounding tissue. Preserve seed coats, freckles and thin edges.
        float route=.47*max(0.,vSurface.z);
        if (organ>1.5) route+=.082+.19*u;
        route+=.054*paintFlow.x-.08*vein;
        float arrival=smoothstep(route-.075,route+.12,vSap.a);
        float surge=4.*arrival*(1.-arrival);
        float wet=any(greaterThan(vBefore,vec3(0.))) ? 1. : arrival;
        vec3 sap=mix(vBefore,vSap.rgb,arrival);
        float load=organ<1.5 ? .32+.28*vein : organ<3.5 ? .48+.24*vein-.17*edge : .16;
        float body=.91+.35*vein+.23*silk+.18*paintFlow.y+.18*edge;
        // River blooms inherit their mother's stream. Keep only a sliver
        // of the species colour along the folded lip or fluted mouth.
        if (kind>=25 && kind<=30 && (organ==2. || organ==3.)) {
            load=.97-.38*edge;
            body*=.19+.83*smoothstep(.025,.59,root)+.22*vein;
        }
        dye=mix(dye,sap*body,wet*load);
        dye+=sap*(.08+.21*vein+.78*surge)*wet;
        radiance+=surge*(.38+.49*vein);
    }
    // The enamel survives a transplant, even in a bed of one pigment.
    if (kind>=28 && kind<=30 && (organ==2. || organ==3.)) {
        float trim, recess;
        if (kind==28) {
            float eye=length(vec2(4.9*(u-.69),2.31*(w-.47)))+.064*paintFlow.y;
            trim=1.-smoothstep(.045,.156,abs(abs(eye-.62)-.19));
            recess=.69*(1.-smoothstep(.75,1.,eye))*(1.-trim);
        } else if (kind==29) {
            float seam=abs(across+.62*(1.-u*u));
            trim=(1.-smoothstep(.027,.085,seam))*bladeMask;
            recess=.56*bladeMask*(1.-smoothstep(.026,.091,abs(seam-.12)));
        } else {
            trim=smoothstep(.87,.97,u);
            recess=gl_FrontFacing ? .82*(1.-trim) : .54*(1.-smoothstep(.026,.076,abs(u-.83)));
        }
        trim*=.48+.52*detail;
        dye=mix(dye*(1.-recess),uBotany[kind*3+2].rgb,.82*trim);
        radiance+=.25*trim;
    }
    float bell=organ==3. ? 1. : 0.;
    float tissue=blade ? 1. : bell*.76;
    float velvet=kind==10 || kind==14 ? 1. : .52;
    float pearl=kind==8 || kind==12 || kind==15 || kind==16 || kind==19 || kind==21 || kind==22 || kind==23 ? .22 : 0.;
    float cup=1.-smoothstep(.07,.47,u);
    float raised=.0051*pillow+.0017*paintFlow.x+.0043*keel-.0017*gutter+.0027*hem-.0015*tuck;
    float ribs=bladeMask*sq(.5+.5*cos(TAU*arch));
    vec3 slope=surfaceSlope(vPos,n,raised)*(.33+.67*tissue)*detail*reliefMask;
    if (uMirror<.5) {
        float fine=1.-smoothstep(.063,.36,fwidth(arch));
        slope+=surfaceSlope(vPos,n,.0023*ribs)*fine*tissue;
        slope+=surfaceSlope(vPos,n,grain)*(organ==4. ? .0038 : .00056)*grainMask;
    }
    n=normalize(n-slope*inversesqrt(1.+2.31*dot(slope,slope)));
    float polish=.38-.16*velvet+pearl+.23*edge+.24*vein+.119*high+.14*hem*detail;
    float gloss=mix(organ==4. ? .45+.27*pile : .55,polish,tissue);
    float pocket=detail*(.19*gutter+.17*tuck)+.23*cup*(1.-.48*edge);
    vec3 color=litVarnish(dye,n,v,vPos,gloss,fold,sun)*(1.-tissue*pocket);
    if (tissue>0.) {
        // The amber key shines through thin margins; a thick rolled rib
        // takes a longer path through the dye and casts a coloured shadow.
        float back=sat(.15-.66*dot(n,SUN)-.21*dot(n,KEY));
        float alignment=sq(sat(dot(-v,SUN)));
        float depth=(.21+.49*(1.-edge)+.84*vein+.26*cup+.22*high)*(1.+.34*rim);
        vec3 filterDye=clamp(dye,0.,1.);
        vec3 transmitted=exp(-(3.21-2.63*filterDye)*depth)*(.17+.95*filterDye);
        color+=transmitted*vec3(1.31,.91,.65)*tissue*(.13+sun*back*(1.57+1.83*alignment));
        vec3 fuzz=mix(sqrt(filterDye),vec3(1.,.76,.59),.22);
        color+=fuzz*tissue*(rim*(.23+.34*velvet+.21*pile)+.154*edge+.092*hem*detail)*(.47+.53*sun);
        color+=honey*cup*(.047+.175*vein+.18*max(pile,0.))*(.37+.63*sun);
    } else if (organ==4.) {
        float pollen=sat(.17+pile)*(.37+.63*u);
        color+=vec3(1.68,.85,.164)*pollen*(.22+.78*sun*sat(dot(n,SUN))+.36*rim);
    }
    color+=dye*(radiance+.069+focus*(.28+.25*vein));
    color+=focus*(vec3(1.,.806,.482)+dye)*(.061+.38*rim+.14*edge);
    color*=.43+.57*smoothstep(-.06,.32,vSurface.z);
    gl_FragColor=vec4(atmosphere(color,vPos,v),1.);
}
