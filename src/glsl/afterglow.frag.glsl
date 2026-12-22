uniform mat4 modelMatrix;
uniform sampler2D uReflection;
uniform float uCut, uResMotion;
uniform vec4 uDrive;
varying vec3 vPos, vNormal;
varying vec2 vUv;
varying vec4 vInk, vFilm;
varying float vEnergy;

void main() {
    vec3 p=vPos, v=normalize(cameraPosition-p);
    if (uMirror>.5 && p.y<uLevel-.05) discard;
    if (uMirror<.5 && uCut>0. && distance(cameraPosition,p)<uCut) discard;
    float t=uTime*(.085+.915*uResMotion);
    float kind=vInk.x, phase=vInk.y, tint=vInk.z;
    float u=vUv.x, a=TAU*vUv.y;
    vec3 n=dot(vNormal,v)<0. ? -vNormal : vNormal;
    n=normalize(n+.001*v);
    float facing=sat(dot(n,v));
    if (kind>25.5 && kind<26.5) {
        // Match the wrap of the falling droplets in the shared vertex pass.
        float q=fract(.29*t+phase);
        if (tint<.5 && (q<.02 || q>.98)) discard;
        float flash=.5+.5*sin(2.32*t+phase);
        vec3 spark=mix(vec3(2.3,.89,.089),vec3(2.91,.36,.026),tint);
        spark*=.67+.51*flash+.47*sq(1.-facing);
        spark+=vec3(1.6,1.41,.66)*sq(sq(facing));
        gl_FragColor=vec4(atmosphere(spark,p,v),1.);
        return;
    }

    vec3 local=p-modelMatrix[3].xyz;
    local.xz+=vFilm.xy;
    float wet=sat(vEnergy+.7*vFilm.w+.64*abs(rinse(p,0.)));
    vec2 span=fwidth(vUv);
    float fine=1.-smoothstep(.055,.24,length(fwidth(local)));
    vec2 field=vec2(local.x+.61*local.z,local.y-.47*local.z);
    vec2 domain=field;
    vec3 body, lamp;
    float line, seam, grain, row, dye, bump, glow;
    float lip=0., gloss=1., thickness=1., wireWidth=.031;
    float access=1., tracing=1., scattering=0.;
    bool pearl=kind>24.5 && kind<25.5;
    if (kind<20.5) {
        // Interlacing bark follows the sweep of each bough, not the world Y
        // axis. The inner layer is still liquid under the ridged outer skin.
        bool night=vInk.w>.5;
        vec2 sap=lattice(.66*field+vec2(phase,-.067*t)).xy;
        vec2 fibre=vec2(cos(a),sin(a))*8.6+u*vec2(5.8,-2.73)+1.07*sap;
        vec4 grainMap=n4(fibre+phase);
        float braid=8.*vUv.y+.61*sin(a*3.+12.*u+phase)+.73*sap.x+.22*grainMap.x;
        float pool=.5+.5*cos(TAU*braid);
        float ribbon=sin(a*4.+4.8*u+1.46*sap.y);
        line=.21*ribbon+.39*sap.x+.15*cos(17.*u+phase)+.23*tint;
        grain=4.*braid+.47*sap.y;
        seam=braid+.084*cos(5.*u+phase);
        row=night ? 13. : 8.;
        dye=.12+.23*pool;
        body=night ? vec3(.043,.007,.152) : vec3(.006,.064,.088);
        float bud=smoothstep(.12,.48,grainMap.a+.26*sap.y)*sq(pool);
        body*=.48+.72*pool+.23*ribbon+.33*grainMap.b+.51*bud;
        lamp=night ? vec3(.61,.18,.98) : vec3(.075,.77,.53);
        glow=.021+.061*sq(pool)+.17*bud;
        gloss=.51+.32*pool+.31*bud;
        thickness=1.81-.42*pool;
        bump=.031*pool+.017*sin(3.*a+8.*u+phase)+.022*grainMap.b+.016*bud;
    } else if (kind<21.5) {
        // Dew under the pendant skin runs down the six valleys and gathers
        // inside the recurved cuff. Thin flutes light up against the sun.
        float rib=6.*vUv.y, crest=.5+.5*cos(TAU*rib);
        float fall=3.8*u-.51*t+.47*sin(3.*a+phase)+.31*cos(a);
        vec2 sap=lattice(vec2(2.8*cos(a)+.67*sin(3.*a),fall)+phase).xy;
        float skirt=smoothstep(.24,.93,u);
        float channel=sq(1.-crest);
        float stream=.5+.5*cos(TAU*(fall+.19*sap.x));
        float drop=channel*sq(sq(stream));
        float skin=sq(crest)*(.71+.29*skirt);
        float resolved=1.-smoothstep(.07,.33,6.*span.y+3.8*span.x);
        lip=exp(-sq((u-.963)*25.));
        line=.23*crest+.24*sin(3.*a+2.3*u+phase)+.19*sap.x+.26*u+.1*tint;
        seam=rib+.5+.043*sin(11.*u+phase);
        grain=4.*rib+.25*sin(2.*fall)+.21*sap.y;
        row=8.;
        dye=.27+.21*skirt;
        body=mix(vec3(.003,.018,.104),vec3(.002,.68,.55),.1+.84*skirt);
        body*=.41+.65*crest+.22*tint;
        lamp=mix(vec3(.02,.78,1.38),vec3(.23,1.72,1.13),tint);
        glow=.035+.21*skirt*crest+.48*drop*resolved;
        thickness=1.58-.84*skirt+.71*channel-.48*skin;
        scattering=skirt*(.1+.5*skin);
        gloss=.74+.36*skin+.69*drop*resolved;
        access=.68+.32*smoothstep(.04,.51,u);
        bump=.036*crest+.031*drop+.009*lip;
        fine*=resolved;
    } else if (kind<22.5) {
        float run=4.13*u-.65*t+.21*sin(a)+phase;
        float drop=sq(sq(.5+.5*cos(TAU*run)));
        line=.33*run+.08*sin(2.*a+phase);
        seam=run;
        grain=5.*vUv.y;
        row=5.;
        dye=.38;
        lip=smoothstep(.76,.98,u);
        body=vec3(.96,.38,.009);
        lamp=vec3(1.84,.93,.12);
        glow=.41+.53*drop+.41*lip;
        thickness=.41;
        bump=.004*drop;
    } else if (kind<23.5) {
        bool night=vInk.w>.5, landing=tint>1.5;
        float width=landing ? min(u,1.-u)*2. : sin(3.14159265*u);
        float crossLeaf=landing ? width*cos(a) : 2.*vUv.y-1.;
        float mid=landing ? width*sin(a) : u;
        vec2 sap=lattice(field*.94+vec2(phase,.05*t)).yz;
        float reach=abs(crossLeaf);
        float branch=mid+.39*reach-.063*reach*reach+.044*sap.x;
        float central=exp(-sq(crossLeaf*38.));
        lip=landing ? exp(-sq((u-.5)*35.)) : smoothstep(.89,1.,reach);
        line=.47*branch+.24*sin(5.*crossLeaf+phase)+.21*sap.y+.033*cos(3.*mid+t*.32);
        seam=branch*(landing ? 7. : 11.);
        grain=3.*seam+.34*sap.y;
        row=night ? 13. : 3.;
        dye=.39;
        body=night ? vec3(.084,.018,.27) : vec3(.008,.25,.21);
        body*=1.18-.71*reach;
        lamp=night ? vec3(1.18,.21,.55) : vec3(.23,1.34,.8);
        glow=.085+.22*central+.16*reach;
        gloss=.82;
        thickness=.64+width;
        bump=.008*cos(TAU*seam)+.012*central;
    } else if (kind<25.5) {
        // Two sheets of nacre, separated by a refracted path. Changes of
        // thickness shift the opalescence as the eye passes a curved lip.
        bool fan=vInk.w>.5, spill=vInk.w>1.5;
        vec3 ray=refract(-v,n,.707);
        // Follow half the refracted chord inside a sphere of radius ink.w.
        float chord=pearl ? -dot(ray,n)*vInk.w : .28;
        vec3 deep=local+ray*chord;
        domain=vec2(deep.x-.51*deep.z,deep.y+.47*deep.z);
        vec2 nacre=lattice(.88*domain+vec2(phase,.04*t)).rg;
        float path=dot(deep,vec3(.73,.96,-.23))+.47*nacre.x;
        float sheen=8.9*facing+1.75*path+.3*sin(.48*t+phase);
        vec3 prism=.5+.5*cos(sheen+vec3(.29,2.11,4.64));
        row=6.;
        gloss=1.24;
        if (pearl) {
            float heart=sq(facing)*(.91+.09*cos(.7*t+phase));
            float pearlLight=sat(.43+.57*dot(n,vec3(-.68,.69,.24)));
            float belt=1.27*path+.43*nacre.y;
            float waterline=.89+cos(3.14159265*u);
            line=.13*belt+.074*sin(sheen)+.06*nacre.x;
            grain=3.*belt;
            seam=belt;
            tracing=.12;
            dye=.065;
            // Dense lower hemisphere, with a cold return from the pool.
            body=mix(vec3(.055,.21,.68),vec3(.81,.084,.029),tint);
            body*=.32+1.07*pearlLight;
            body+=prism*(.034+.19*sq(1.-facing));
            lamp=mix(vec3(.15,.57,1.46),vec3(1.53,.39,.071),tint);
            glow=.035+(.08+.31*pearlLight)*heart;
            thickness=.72+.43*chord+.51*(1.-heart);
            access=.28+.72*smoothstep(-.04,.54,waterline);
            bump=0.;
        } else if (spill) {
            float fall=5.*u-1.12*t;
            float fold=sin(a)+.042*sin(2.*fall+phase)+.09*nacre.y;
            float pulse=.5+.5*cos(3.6*fall+7.*fold);
            line=.47*fold+.065*fall+.11*nacre.x;
            seam=2.41*fold+.13*nacre.x;
            grain=7.13*fold+.054*fall;
            dye=.44;
            body=vec3(.026,.46,.74)+.19*prism;
            lamp=vec3(.19,1.01,1.32);
            glow=.18+.32*sq(pulse);
            thickness=.38+.45*pulse;
            bump=.008*cos(11.*fold)+.009*pulse;
        } else {
            float water=fan ? 0. : 1.-smoothstep(.36,.49,u);
            float flute=fan ? 12.*vUv.y+.046*sin(9.84*vUv.y-4.92+phase)
                            : 10.*vUv.y-.059*sin(-3.*a+phase);
            // The shell grows out from the hinge. Keep the shelf steps
            // stationary; only the film in the bowl is carried outwards.
            float growth=fan ? sin(3.14159265*u) : 2.*u;
            float ridge=.5+.5*cos(TAU*flute);
            float band=growth*6.7+.13*ridge+.23*sin(3.*a+phase+2.3*growth);
            float terrace=.5+.5*cos(TAU*band);
            float flank=sq(1.-ridge);
            float wave=6.4*growth+.13*sin(3.*a+phase)+.14*nacre.x;
            float ripple=.5+.5*cos(TAU*(wave-.46*t));
            float seat=water*(1.-smoothstep(.17,1.96,tint));
            lip=exp(-sq((u-.49)*27.));
            line=mix(.051*band+.13*nacre.x,.083*(wave+.12*ripple)+.07*nacre.y,water);
            grain=mix(4.*band+.13*sin(a*5.+phase),3.*wave,water);
            seam=mix(band,wave,water);
            dye=.12+.14*water;
            body=mix(vec3(.51,.38,.46)+.46*prism,vec3(.041,.35,.61)+.18*prism,water);
            body*=mix(.43+.56*ridge+.11*terrace,1.,water);
            lamp=mix(vec3(1.37,.83,.64),vec3(.47,1.21,1.38),.36+.56*water);
            glow=.041+.12*sq(ridge)+.11*ripple*water;
            thickness=1.56+.58*flank-.73*water-.43*ridge;
            access=mix((.69+.31*smoothstep(.06,.86,growth))*(1.-.32*flank),
                       1.-.84*seat,water);
            tracing=mix(.41,.24,water);
            gloss=.86+.36*ridge+.26*water;
            bump=mix(.042*ridge+.014*sq(terrace)+.01*lip,.012*ripple,water);
            fine*=1.-smoothstep(.12,.42,max(13.4*span.x,12.*span.y));
        }
    } else {
        // The berry is seen through a papery husk. Its hot centre slides
        // behind the dark ribs; paired capillaries grow away from each seam.
        float rib=10.*vUv.y;
        float across=abs(fract(rib+.5)-.5);
        float shade=1.-smoothstep(.0,.21,across);
        // Bound the tissue to the curling husk, not the displaced world.
        vec2 sap=lattice(vec2(4.*cos(a)+1.1*sin(3.*a+phase),6.3*u+sin(a))+phase).zw;
        float core=u-.49+.136*v.y+.056*sap.x;
        float heart=exp(-sq(core*4.46))*(.16+.84*facing);
        float pulse=.87+.13*sin(1.03*t+phase+.82*sin(3.*a));
        float arch=across*(1.-.76*across);
        float height=u+.28*arch+.056*sap.y;
        line=.52*height+.06*cos(5.*a+.42*t)+.17*sap.x+.07*tint;
        seam=rib;
        grain=12.*height+.34*sin(4.*a+phase+7.*u);
        wireWidth=.023;
        row=11.;
        dye=.18;
        body=mix(vec3(.22,.002,.036),vec3(1.08,.088,.008),.18+.82*heart);
        body*=1.-.69*shade;
        lamp=mix(vec3(1.45,.052,.005),vec3(2.08,.81,.054),sat(heart+.16*tint));
        float skin=.5+.5*cos(TAU*(7.6*height+2.13*sap.x-.146*sin(a*4.+5.*u)));
        float fibre=smoothstep(.56,.89,skin)*(.49+.61*sap.y);
        glow=(.163+1.76*heart)*pulse*(1.-.76*shade)*(.88+.32*fibre);
        gloss=.57+.43*shade+.21*sq(1.-facing);
        thickness=.38+1.15*shade+1.01*(1.-heart)+.61*sap.y;
        tracing=.29+.59*(1.-smoothstep(.01,.32,across));
        access=(1.-.22*shade)*(.6+.4*smoothstep(.08,.32,u));
        scattering=.08+.23*heart;
        bump=-.029*shade+.008*cos(TAU*rib)-.003*sin(TAU*grain)+.004*skin;
        fine*=1.-smoothstep(.08,.35,10.*span.y+12.*span.x);
    }

    // Differentiate only after reconvergence. Keep the broad relief moving
    // at distance, but suppress subpixel grain and the glints it would shed.
    float wire=thread(seam,wireWidth)*tracing, vein=thread(grain,.035)*tracing;
    if (kind>26.5) thickness+=1.57*vein;
    body=mix(body,samplePaint(row,line,paintLod(line)),dye);
    body+=lamp*(.19*lip+.15*wire+.06*vein);
    body=mix(body,vec3(1.09,.76,.43),.24*wet);
    float sparkle=0.;
    if (uMirror<.5) {
        vec3 ridges=striae(p,n,37.*line+phase);
        n=normalize(mix(n,relief(p,n,bump),fine)-.059*tracing*ridges);
        sparkle=flecks(8.3*domain,sat(lip+.6*wet))*tracing;
    }
    float nv=sat(dot(n,v)), sun=sunlit(p,n);
    vec3 cavity=mix(vec3(.05,.024,.14),vec3(1.),access);
    body*=cavity;
    vec3 color=litVarnish(body,n,v,p,gloss+.21*wet,line,sun);
    float against=sq(sq(sat(dot(-v,SUN))));
    float back=sat(dot(-n,SUN));
    float through=.49+.26*sat(dot(-n,KEY))+.42*against*(.4+.6*sun);
    float depth=max(.05,thickness-.29*lip)/sqrt(.5+.5*nv*nv);
    vec3 transmission=exp(-depth*(1.15-.97*min(lamp,vec3(1.))));
    float fill=scattering*back*(.36+.64*sun)*(.41+.59*against);
    color+=lamp*transmission*cavity*(through*(glow+.31*lip+.12*wet)+fill);
    color+=mix(lamp,vec3(1.4,1.21,.86),.36)*(.25*wire+.13*vein+.12*sq(1.-nv));
    color+=body*(.13+.13*wet)+vec3(1.11,1.04,.93)*sparkle;
    if (pearl && uMirror<.5) {
        // The characteristic broad reflection of the open sky, cut by the
        // dark lip of the shell. A much smaller catchlight rides above it.
        vec3 bounced=reflect(-v,n);
        float arc=bounced.y-.31+.163*bounced.x;
        vec3 shell=mix(vec3(.039,.41,.6),vec3(.059,.016,.103),smoothstep(-.78,-.42,bounced.y));
        vec3 shine=mix(shell,horizon(bounced),smoothstep(.04,.27,bounced.y));
        float window=sat(dot(bounced,vec3(-.544,.73,.414)));
        float film=nv*8.8+.31*sin(phase+t*.23)+1.4*line;
        vec3 tinting=.63+.37*cos(vec3(.53,2.62,4.72)+film);
        vec3 silk=shine*mix(vec3(1.),tinting,.65);
        vec3 gorge=environmentLobe(uReflection,bounced,1.86+.57*nv);
        silk+=gorge*(.49+.61*sq(1.-nv));
        color*=mix(vec3(.35,.24,.48),vec3(1.),smoothstep(-.7,.36,n.y));
        color+=silk*(.11+.78*sq(1.-nv)+.31*exp(-sq(arc)*159.));
        color+=tinting*(.043+.25*sq(1.-nv))*(.5+.5*n.y);
        color+=vec3(1.,.92,.84)*(2.46*exp((window-1.)*130.)+.56*exp((window-1.)*15.));
        color+=gorge*(.093+.193*sq(nv));
    }
    gl_FragColor=vec4(atmosphere(glazeAt(p,color,uDrive),p,v),1.);
}
