uniform sampler2D uReflection;
uniform vec4 uDrive;
uniform float uCut;
uniform vec4 uMost;
uniform vec3 uDrink; // height of the paint, opening, last landing
varying vec3 vPos, vNormal;
varying vec2 vUv;
varying vec4 vInk, vFilm;
varying float vEnergy;

void main() {
    vec3 p = vPos;
    if (uMirror>.5 && p.y<uLevel-.05) discard;
    if (uMirror<.5 && uCut>0. && distance(cameraPosition,p)<uCut) discard;
    vec3 v = normalize(cameraPosition-p);
    vec3 n = normalize(vNormal);
    bool underside = dot(n,v)<0.;
    if (underside) n = -n;
    float id = vInk.y, part = vInk.z, motif = vInk.w, t = uTime;
    bool stem = vInk.x>1.5 && vInk.x<2.5, heart = vInk.x>2.5;
    bool hair = !stem && !heart && part>.35, leaf = !stem && !heart && part<.25;
    bool bell = motif>2.5;
    float u = vUv.x, across = bell ? cos(4.*TAU*vUv.y) : 2.*vUv.y-1., w = abs(across);
    // The way from the roots to the rim, for every piece of skin. Paint takes
    // the veins first and soaks into the flesh between them afterwards.
    float climb = stem ? .4*u : leaf ? .24+.34*u : heart ? .43 : hair ? .45+.2*u : .44+.56*u;
    float spine = across+.055*sin(6.*u+id)*sin(3.1416*u);
    float rib = 1.-smoothstep(.012,.075-.045*u,abs(spine));
    float bough = u*6.4+.3*sin(id)-abs(spine)*(1.05+1.25*abs(spine));
    float inside = smoothstep(.03,.17,u)*(1.-smoothstep(.87,.985,u));
    float branch = thread(bough,.052)*inside;
    float twig = thread(2.*bough+.6*abs(spine),.043)*inside*smoothstep(.28,.6,w);
    float vein = sat(rib+.86*branch+.55*twig);
    vec2 q = knead(vec2(1.45*across+id,2.7*u-.07*t),.15*t);
    float band = .74*q.x+.21*sin(1.9*q.y);
    float edge = max(smoothstep(.74,1.,w),smoothstep(.86,1.,u));
    if (stem) {
        // Four veins wind up the stalk and end in the ribs of the petals.
        float lane = 4.*vUv.y+4.6*u+.11*sin(7.*u+id);
        vein = thread(lane,.085+.03*sin(3.*q.y));
        q = knead(vec2(2.*cos(TAU*vUv.y)+id,5.*u+sin(TAU*vUv.y)),.15*t);
        band = .6*q.x+.3*q.y;
        edge = 0.;
    } else if (heart) {
        float ring = u*3.1-.34*t+.09*sin(TAU*3.*vUv.y+q.x);
        vein = .5*thread(ring,.06);
        band = ring*.5+.12*q.x;
        edge = 0.;
    } else if (hair) {
        vein = smoothstep(.55,1.,u);
        edge = 0.;
    } else if (bell) {
        vein = .71*smoothstep(.25,1.,across)+.29*branch;
        edge = smoothstep(.78,.98,u);
        climb = .74+.26*u;
    }
    float level = 1.24*uDrink.x-.1;
    float wet = step(.0001,uDrink.x)*smoothstep(-.085,.045,level-climb+.17*vein);
    float lead = (1.-smoothstep(.9,1.,uDrink.x))*uDrink.x*exp(-sq((level-climb+.07)*9.));
    vec4 fine = n4(vec2(11.*q.x+id,4.3*q.y));
    float fold = .5+.5*cos(TAU*band);
    float silk = thread(band*6.4+.2*fine.x,.075);

    vec3 husk = mix(vec3(.43,.45,.56),vec3(.94,.90,.89),smoothstep(.1,.93,fold));
    husk *= .74+.3*u+.13*fine.y;
    husk = mix(husk,vec3(.27,.29,.40),.55*vein+.18*silk);
    vec3 body, crest;
    sheen(uMost,body,crest);
    vec3 lush = folded(uMost,1.3*band+.2*sin(1.7*q.y),.41*band+.12*u);
    lush = mix(lush,crest,sat(.55*sq(edge)+.2*silk+.25*smoothstep(.7,1.,u)*(leaf ? .3 : 1.)));
    lush = mix(lush,crest*1.15,vein*(.35+.3*fold));
    if (hair) lush = mix(body*.7,crest*1.4,smoothstep(.5,.95,u));
    vec3 dye = mix(husk,lush*(1.+.16*fine.z),wet);

    // Pale enamel remains visible on the sleeping flower. Pigment runs
    // around these same contours rather than painting over the markings.
    float resolved = 1.-smoothstep(.02,.07,fwidth(u)+.5*fwidth(across));
    float trim = 0., recess = 0.;
    if (bell) {
        trim = smoothstep(.87,.97,u);
        recess = underside ? .82*(1.-trim) : .54*(1.-smoothstep(.026,.076,abs(u-.83)));
    } else if (motif>1.5) {
        float seam = abs(across+.62*(1.-u*u));
        trim = (1.-smoothstep(.027,.085,seam))*inside;
        recess = .56*inside*(1.-smoothstep(.026,.091,abs(seam-.12)));
    } else if (motif>.5) {
        float eye = length(vec2(4.9*(u-.69),2.31*(w-.47)))+.064*fine.y;
        trim = 1.-smoothstep(.045,.156,abs(abs(eye-.62)-.19));
        recess = .69*(1.-smoothstep(.75,1.,eye))*(1.-trim);
    }
    trim *= .48+.52*resolved;
    dye = mix(dye*(1.-recess),mix(vec3(.96,.93,.91),crest,wet),.82*trim);
    float ridge = .022*rib+.007*branch+.011*fold+.005*fine.x+.012*edge+.008*trim;
    vec3 brush = striae(p,n,band*36.+3.*spine);
    n = normalize(mix(n,relief(p,n,ridge),resolved)-.045*brush);
    vec3 receiver = p;
    if (!stem && !heart && dot(n,KEY)<0.) receiver -= n*.1;
    float sun = sunlit(receiver,n);
    float rim = sq(1.-sat(dot(n,v)));
    float gloss = heart ? 1.24 : .62+.34*wet+.16*vein+.2*vEnergy;
    vec3 color = litVarnish(dye,n,v,p,gloss,band,sun);
    if (!stem && !heart) {
        // Light through the petal. A full one glows from its own dye.
        float back = sat(.2-.8*dot(n,KEY)), forward = sq(sat(dot(-v,SUN)));
        vec3 through = clamp(.75*dye+.1,0.,1.);
        color += through*exp(-(2.5-2.*through)*(.5+.4*vein))*vec3(1.3,.95,.74)*(.15+sun*back*(1.05+1.7*forward));
        color += mix(sqrt(max(dye,0.)),vec3(1.,.86,.74),.3)*rim*(.24+.2*edge);
    }
    float beat = pow(.5+.5*sin(2.7*(1.7*climb-t)),6.);
    color += wet*(lush*.24+body*(.06+.2*rim+.12*vein)+crest*vein*(.1+.3*beat));
    color += lead*crest*(1.1+vein);
    color += wet*uDrink.z*(crest*.8*vein+body*.35);
    color += (.25+.5*sun)*mix(vec3(.8),crest,wet)*flecks(vec2(17.*u,9.*across)+id,.4+.5*wet);
    if (uMirror<.5) color += environmentLobe(uReflection,reflect(-v,n),2.1-.7*wet)*(.05+.25*rim);
    gl_FragColor = vec4(haze(glazeAt(p,color,uDrive),p,v),1.);
}
