varying vec4 vInk;

// Ink.zw carry radius and run in metres. The bark stays on the same side
// of a limb through a floating-origin shift, even on the underside of an arch.
vec3 heartwood(float id,vec2 uv,vec3 p,vec3 n,vec3 v,float sun,float energy) {
    float radius=vInk.z, run=vInk.w;
    float along=uv.x*abs(run), a=TAU*uv.y;
    vec2 radial=vec2(cos(a),sin(a));
    vec4 stain=lattice(id+radial*(1.7+2.3*radius)+along*vec2(.51,-.37));
    vec2 scales=radial*(4.+7.*radius)+along*vec2(-1.12,1.38)+stain.rb*.74;
    vec4 flake=lattice(scales);

    // Follow tree()'s swollen shoulders, but let the sapwood close across
    // old scars. Offset the heart from the lip so rings pinch on one side.
    float tier=floor(along*.25), eyes=max(1.,floor(radius*2.66+.5));
    float across=fract(uv.y*eyes+id*.163+tier*.412)-.5;
    vec2 eye=vec2(across*TAU*radius/eyes,
                  (along-4.*tier-2.26-.45*sin(id+a+2.*tier))*.61);
    eye.x+=.19*eye.y+.067*stain.y;
    float shoulder=(1.-smoothstep(.08,.73,length(eye)))*smoothstep(.24,.51,radius);
    float scale=1.08+.21*sin(id+tier*3.2+a)+.13*stain.z;
    vec2 centre=eye+.084*flake.rg+.12*stain.ba;
    float ring=length(centre*vec2(1.18,.87))*scale;
    float knot=shoulder*(1.-smoothstep(.22,.52,ring))*(.72+.49*stain.g);
    float heart=1.-smoothstep(.017,.11,length((centre+vec2(.028,-.014))*vec2(1.6,.74)));
    float burl=.5+.5*cos(47.*ring+4.1*eye.y+1.54*flake.a);
    float warp=eye.x*shoulder*(.62+.35*stain.b);
    float ribs=max(5.,floor(radius*20.+.5));
    float grain=uv.y*ribs-4.2*warp+.48*sin(3.*a+along*.96+id)+.86*stain.x+.23*flake.z;

    // The low side of each fluted plate is undercut. The high side dries
    // to pale cork and breaks into smaller scales. Axial fibres wrap once
    // around the noise tile; they never steer the main highlight at distance.
    float span=fwidth(grain);
    float resolve=1.-smoothstep(.13,.46,span);
    float plate=.5-.5*cos(TAU*grain);
    float wall=smoothstep(.018,.56,plate);
    float lip=.5+.5*sin(TAU*(grain+.047));
    float crest=wall*(.54+.46*lip);
    float chip=0., split=0., fibre=0., hair=0.;
    if (uMirror<.5) {
        vec4 cut=lattice(scales*2.23+flake.gb*1.16+along*vec2(3.5,.67));
        float breakage=smoothstep(-.21,.17,cut.a+.54*flake.r-.19*stain.r);
        float seam=3.*grain+.25*flake.b+.16*cut.r;
        split=thread(seam,.067)*(.34+.66*breakage);
        chip=breakage*(.48+.52*cos(TAU*seam))+.36*cut.g;
        vec2 fibres=vec2(uv.y*256.+11.*(stain.x-warp)+2.7*flake.r,along*6.4+id);
        hair=1.-smoothstep(.24,1.,max(fwidth(fibres.x),fwidth(fibres.y)));
        fibre=lattice(fibres).g;
    }
    float cleft=thread(grain,.086+.078*flake.g);
    float wear=smoothstep(-.26,.36,stain.a+.39*flake.g+.16*sin(id));
    float ridge=mix(.49,crest,resolve);
    float curl=mix(.5,burl,1.-smoothstep(.78,2.61,fwidth(ring)*47.));
    float bark=mix(ridge,.29+.62*curl,knot);
    float patina=1.-smoothstep(.083,.29,span);
    float flakes=chip*patina;
    vec3 wood=mix(vec3(.083,.017,.032),vec3(.346,.102,.04),wear);
    wood+=vec3(.239,.109,.047)*max(-.14,bark+.34*flake.r+.42*flakes+.43*hair*fibre);
    wood+=vec3(.264,.157,.076)*ridge*wear*sat(.52+flake.a-.41*flakes);
    wood=mix(wood,vec3(.197,.042,.019)+vec3(.415,.171,.061)*curl,knot);
    float hollow=mix((1.-wall)*resolve+.54*cleft+.34*split,heart+.28*(1.-curl),knot);
    float shade=1.-.71*sat(hollow);

    // Sap wells out from the sheltered flank and beads on the bevel. Keep
    // the raw dome apart from the filtered colour mask when differentiating.
    float sap=smoothstep(.065,.49,stain.g+.35*flake.b+.19*sin(3.7*along+.72*uTime+id));
    float channel=abs(fract(grain+.382)-.5);
    float pool=sap*(1.-knot)*(1.-smoothstep(.008,.106+.052*flake.a,channel));
    float resin=pool*resolve;
    float wet=sat(.14+.27*stain.r+.27*sap+.69*energy+.88*resin);
    wood+=vec3(1.14,.359,.022)*resin;
    float height=.039*crest+.021*wall+.017*flake.g+.038*pool;
    height=mix(height,.073+.025*burl-.088*heart,knot);

    // A dark damp fringe precedes the colour. The meniscus rises farther
    // inside channels than on ridges, leaving a fine, raised gold waterline.
    float wash=0., bead=0.;
    if (run<0.) {
        float head=dot(p.xz,vec2(4.,-7.))*(TAU/32.)-.76*uTime;
        float tide=sin(head+.53*sin(2.*head-3.5));
        float level=uv.x-.38*radial.y+.09*tide+.08*flake.a-.31+.047*(1.-wall);
        float damp=smoothstep(-.186,.027,level);
        wash=smoothstep(-.039,.069,level);
        bead=1.-smoothstep(.002,.039,abs(level-.024));
        float stream=2.43*(.87-.38*radial.y+.11*stain.x+.052*tide)+.065*sin(3.*head+7.*level);
        float ribbon=.5+.5*cos(TAU*stream);
        vec3 river=mix(vec3(.008,.078,.19),vec3(.015,.85,.69),ribbon);
        river=mix(river,vec3(1.31,.068,.19),smoothstep(.13,.65,tide+.25*stain.y));
        vec3 pour=mix(orchard(river,p.xz),vec3(1.76,.68,.074),.9*smoothstep(.75,.98,ribbon));
        wood=mix(wood*(1.-.46*damp),pour,wash)+vec3(.64,.315,.082)*bead;
        height=mix(height,.044+.019*ribbon,wash)+.029*bead;
        shade=mix(shade,1.,wash);
        wet=mix(wet,1.,damp);
    }
    float detail=resolve*min(1.,radius*2.);
    vec3 slope=surfaceSlope(p,n,height);
    if (uMirror<.5) {
        slope+=(1.-wash)*(patina*surfaceSlope(p,n,.012*chip)+hair*surfaceSlope(p,n,.0038*fibre));
    }
    slope*=detail;
    vec3 face=normalize(n-slope*inversesqrt(1.+1.49*dot(slope,slope)));
    float gloss=.155+.117*bark+.72*wet*wet;
    vec3 c=litVarnish(wood,face,v,p,gloss,bark,sun);
    // Soft skylight catches the torn edges even under a shaded arch.
    float exposed=sat(.5+.5*face.y+.34*dot(face,KEY));
    c+=wood*(.114+.197*exposed+.097*wash+.59*energy);
    c+=vec3(.94,.351,.058)*(resin*(1.-wash)+.39*bead)*(.35+.55*exposed+.34*sun);
    return c*shade;
}

vec3 woodlandDye(float kind,float id,vec2 uv,vec3 p,vec3 n,vec3 v,float sun,float energy) {
    if (kind<9.5) return heartwood(id,uv,p,n,v,sun,energy);
    float u=uv.x, t=uTime*.115, a=TAU*uv.y;
    float phase=.5+.5*cos(1.84*id+.43*sin(id));
    vec2 radial=vec2(cos(a),sin(a));
    // Pigment drifts through a UV-locked skeleton. Both ends of a closed
    // blade and the three folds of a hanging tassel meet at the UV seam.
    vec2 cell=radial*1.62+vec2(3.7*u+id,1.75*u-.71*id);
    vec4 swash=lattice(cell+vec2(-t*.27,0.));
    float tide=sin(5.7*u-t+id+swash.x);
    float detail=1.-smoothstep(.026,.119,max(fwidth(u),fwidth(uv.y)));
    if (kind<10.5) {
        vec2 runs=lattice(radial*(2.4+.37*tide)+cell*.83-t*.2).rg;
        float line=uv.y*7.+.39*runs.y+.55*runs.x+.21*tide+.096*sin(a*4.+8.*u-id);
        float copper=thread(line+.33*swash.a,.037);
        float flicker=thread(line*6.+.17*swash.b,.063);
        float curl=.5+.5*cos(line*TAU);
        float sheen=smoothstep(.13,.96,curl+.12*swash.y);
        float core=smoothstep(-.34,.42,runs.x+.5*swash.z+.17*tide);
        float w=abs(radial.y);
        float spine=1.-smoothstep(.012,.137,w);
        float vein=8.*u-1.55*w-.38*w*w+.23*sin(5.*u+id);
        float ribs=thread(vein,.067)*smoothstep(.04,.3,w);
        vec3 nest=mix(vec3(.008,.089,.139),vec3(.035,.55,.302),core);
        nest=mix(nest,vec3(.277,.062,.68),.34*sheen+.35*phase);
        vec3 sap=orchard(nest,p.xz);
        sap+=copper*mix(vec3(.63,.21,.04),vec3(1.14,.69,.092),phase)*(.78+.61*core);
        sap*=.78+.16*flicker+.31*runs.x+.22*curl;
        sap+=vec3(.357,.383,.092)*(.72*spine+.38*ribs);
        vec3 slope=surfaceSlope(p,n,.017*curl+.034*spine+.012*cos(TAU*vein)+.007*swash.b)*detail;
        n=normalize(n-slope*inversesqrt(1.+2.*dot(slope,slope)));
        vec3 c=litVarnish(sap,n,v,p,.41+.34*sheen+.21*spine,curl,sun);
        float grazing=sq(1.-sat(dot(n,v)));
        float back=sat(-dot(n,SUN))*sun;
        c+=vec3(.11,.57,.45)*grazing*(.09+.19*core)+sap*(.18+.54*energy+.61*back*(1.-.7*spine));
        return c+vec3(.95,.46,.087)*copper*(.345+.48*energy);
    }

    bool pendant=kind>11.5;
    float f=pendant ? sin(3.*(a+2.6*u)+id) : uv.y*2.-1.;
    float w=abs(f), rim=pendant ? smoothstep(.66,.96,u) : smoothstep(.71,.99,w);
    float mainRib=1.-smoothstep(.018,.117-.053*u,w);
    float fan=u*8.3-1.73*w-.43*w*w+.31*sin(4.*u+id);
    float capillary=thread(fan,.071-.034*w)*smoothstep(.0,.28,w);
    float branch=thread(3.*fan+2.14*w,.045)*smoothstep(.12,.48,w);
    float q=2.6*w+.19*tide+.26*swash.y+.51*u;
    float striation=thread(q*3.+.087*swash.g,.084);
    float open=smoothstep(-.26,.6,u+.58*swash.x+.27*swash.b);
    float opal=smoothstep(.25,.99,phase+.21*swash.r);
    vec3 blade=mix(vec3(.005,.059,.068),vec3(.026,.53,.167),open);
    blade=mix(blade,vec3(.008,.249,.31),opal*.87);
    blade+=mix(vec3(.32,.26,.021),vec3(.032,.245,.22),phase)*max(0.,rim+.46*u+.21*tide);
    vec3 petal=mix(vec3(1.05,.058,.188),vec3(1.35,.49,.023),smoothstep(.06,.84,phase));
    petal=mix(petal,vec3(.64,.065,1.12),.86*smoothstep(.82,.99,phase));
    petal=mix(petal*.42,petal,open)+vec3(.34,.16,.22)*rim;
    vec3 body=pendant ? petal : orchard(blade,p.xz);
    float fold=.5+.5*cos(TAU*fan);
    float vein=mainRib*detail+.67*capillary+.28*branch;
    float flesh=pendant ? sq(sin(3.14159265*(u*4.25+.12))) : 1.-fold;
    body*=.73+.35*flesh+.18*swash.g;
    body+=vec3(.65,.76,.22)*(.43*vein+.07*striation);
    float height=.023*mainRib+.012*flesh+.009*rim+.003*sin(q*21.);
    vec3 slope=surfaceSlope(p,n,height)*detail*(pendant ? .42 : 1.);
    n=normalize(n-slope*inversesqrt(1.+2.*dot(slope,slope)));
    vec3 c=litVarnish(body,n,v,p,.36+.38*rim+.25*vein,q,sun);
    float back=sat(.14-dot(n,SUN));
    float path=(.86-.66*rim+.63*vein+.24*flesh);
    vec3 through=exp(-(2.57-2.03*clamp(body,0.,1.))*path)*(.09+body);
    c+=through*(.17+sun*back*(1.24+sq(sat(dot(-v,SUN)))));
    c+=body*(.14+.19*open+.42*energy);
    return c+vec3(.82,.69,.24)*(rim*.125+vein*.087+energy*.1)*(.43+back+sq(1.-sat(dot(n,v))));
}
