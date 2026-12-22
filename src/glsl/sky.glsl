varying vec3 vRay;

// A bank is built up like brush dabs: keep the scalloped outside edge,
// soften only the crease where one rounded plane turns into the next.
vec3 dab(vec2 p,vec2 center,vec2 width) {
    vec2 q=(p-center)/width;
    return vec3(.5*min(width.x,width.y)*(1.-dot(q,q)),q);
}
vec3 foldCloud(vec3 a,vec3 b) {
    return vec3(max(a.x,b.x),mix(a.yz,b.yz,smoothstep(-.028,.028,b.x-a.x)));
}
vec3 peony(float column,vec2 p) {
    float k=mod(column,8.);
    vec4 s=lattice(vec2(k,71.));
    // Leave a bright passage between two unequal towers facing the sun.
    if (k==7.) s=vec4(.21,.42,-.23,.18);
    if (k==0.) s=vec4(.04,.09,.26,-.11);
    p-=vec2(column+.5+.17*s.z,.201+.137*s.x);
    float rise=.152+.236*s.y;
    vec3 bank=dab(p,vec2(.0,.0),vec2(.424+.203*s.w,.065+.043*s.x));
    bank=foldCloud(bank,dab(p,vec2(-.242,.058),vec2(.155-.09*s.z,.102+.077*s.w)));
    bank=foldCloud(bank,dab(p,vec2(.231,.065),vec2(.172+.094*s.x,.104-.072*s.z)));
    bank=foldCloud(bank,dab(p,vec2(.24*s.z,rise),vec2(.183+.089*s.y,.146+.092*s.x)));
    bank=foldCloud(bank,dab(p,vec2(-.14,rise*.73),vec2(.126+.068*s.w,.121+.068*s.y)));
    return foldCloud(bank,dab(p,vec2(.141,rise*.81),vec2(.139-.048*s.w,.095+.053*s.z)));
}

void main() {
    vec3 d=normalize(vRay);
    float h=sat(d.y), mu=sat(dot(d,SUN)), warmth=sq(sq(mu));
    float pixel=max(.00018,length(fwidth(d))*.48);
    vec3 color=horizon(d);

    // Thin, fast-looking strokes very high above the slow banks. The plane
    // projection pulls them together in perspective towards the horizon.
    vec2 wind=turn(d.xz/(.21+h),-.51)*vec2(1.83,9.1);
    wind.x-=uTime*.007;
    vec4 gust=lattice(wind*.51);
    wind.y+=1.13*gust.r;
    vec4 veil=lattice(wind);
    float wisp=.64*veil.a+.39*gust.b+.16*lattice(wind*vec2(2.3,4.1)).g;
    float silk=.28*smoothstep(.08,.32,wisp)+.24*smoothstep(.238,.27,wisp);
    vec3 high=vec3(1.57,.646,.72)+warmth*vec3(.45,.16,-.24);
    high=mix(high,vec3(.7,1.,1.16),uDusk.x);
    color=mix(color,mix(high,vec3(.146,.083,.372),uDusk.z),silk*smoothstep(.1,.42,h));
    if (uDusk.z>.32) {
        // Fixed sky, no longitude seam. Fine points become visible over
        // the violet lagoons; lower cloud banks still pass in front.
        vec2 place=59.*d.xz/(1.+h);
        vec3 dotInk=n4(floor(place)*3.371).rgb;
        vec2 delta=fract(place)-.5-.31*dotInk.xy;
        float size=.0011+.58*sq(59.*pixel);
        float stars=.0031/size*exp(-dot(delta,delta)/size)*smoothstep(.19,.53,dotInk.b);
        color+=stars*vec3(1.32,1.28,1.61)*smoothstep(.03,.32,h)*smoothstep(.32,.87,uDusk.z);
    }

    float radius=length(d-SUN);
    float sun=1.-smoothstep(.053-pixel,.053+pixel,radius);
    color+=mix(vec3(2.42,1.32,.38),vec3(.68,.79,1.68),uDusk.z)*exp(-17.*radius);
    color+=sun*mix(vec3(6.2,5.35,2.92),vec3(1.67,2.,3.4),uDusk.z)*(1.-.24*sat(sq(radius/.053)));

    if (h>.025 && h<.91) {
        // Polar noise has no longitude seam. Two adjacent columns suffice:
        // even the longest stroke ends before the next column's centre.
        vec2 compass=vec2(dot(d.xz,vec2(-SUN.z,SUN.x)),dot(d.xz,SUN.xz));
        float azimuth=atan(compass.x,compass.y)*(8./TAU);
        vec2 q=normalize(d.xz)*(3.8+8.7*h)-vec2(.019,.004)*uTime;
        vec4 curl=lattice(q);
        vec4 bud=lattice(q*2.37+.7*curl.rg);
        vec4 fringe=lattice(q*5.3+.85*bud.gb);
        float nib=lattice(q*12.8+fringe.rb).a;
        vec2 p=vec2(azimuth+.045*sin(.034*uTime),h)+.059*curl.gb+.021*bud.rg;
        float column=floor(p.x);
        float other=column+(fract(p.x)<.5 ? -1. : 1.);
        vec3 bank=foldCloud(peony(column,p),peony(other,p));
        float scallop=.045*(.22-abs(bud.b))+.021*(.19-abs(fringe.a))+.004*nib;
        float edge=bank.x+scallop-.18*(1.-smoothstep(.1,.245,radius));
        float density=smoothstep(-pixel,pixel,edge)*smoothstep(.025,.145,h);
        float side=-compass.x*inversesqrt(.038+sq(compass.x));
        float facing=dot(bank.yz,vec2(.67*side,.72))+.53*curl.a+.31*bud.g+.11*fringe.r;
        // Shallow shelves let peach through; deeper folded billows hold
        // a cool core. The sunward shoulders stay soft, not posterised.
        float cavity=smoothstep(.014,.134,edge+.036*bud.r+.018*fringe.g);
        float cap=smoothstep(.01,.47,facing+.12*curl.y-.17*cavity);
        float blush=.73*smoothstep(-.98,.61,facing)+.27*smoothstep(-.42,-.15,facing);
        vec3 shadow=mix(vec3(.274,.15,.432),vec3(.73,.174,.318),warmth);
        vec3 pink=mix(vec3(1.08,.326,.614),vec3(1.56,.337,.287),warmth);
        vec3 peach=mix(vec3(1.61,.646,.72),vec3(2.17,.86,.318),warmth);
        shadow=mix(shadow,vec3(.075,.26,.33),.78*uDusk.x);
        shadow=mix(shadow,vec3(.115,.056,.32),.87*uDusk.z);
        pink=mix(pink,vec3(.34,.63,.84),uDusk.x);
        pink=mix(pink,vec3(.184,.048,.318),uDusk.z);
        peach=mix(peach,vec3(1.,1.26,1.12),uDusk.x);
        peach=mix(peach,vec3(.39,.242,.626),uDusk.z);
        vec3 bankColor=mix(shadow,pink,blush);
        bankColor=mix(bankColor,peach,cap*(.57+.35*smoothstep(.22,.86,facing)));
        bankColor*=1.-cavity*(.075+.24*(1.-cap))*vec3(.96,.89,.51);
        bankColor+=vec3(.59,.276,.144)*exp(-abs(edge)*32.)*(.29+.71*cap)*(.53+.47*warmth);
        bankColor+=vec3(.32,.25,.27)*uDusk.y*(.4+.6*cap);
        // Broken bands of light inside the bank, then a fine, hotter line
        // on the exposed edge. The underside stays a saturated plum.
        float cut=facing+.29*bud.a+.19*fringe.g+.045*nib;
        float lining=1.-smoothstep(.002,.012+pixel,abs(edge));
        float rim=lining*(.22+.78*smoothstep(-.34,.65,cut));
        rim+=.42*(1.-smoothstep(.012,.084,abs(cut-.38)))*sat(.46+curl.x);
        bankColor+=vec3(1.33,.69,.295)*rim*(.49+.82*warmth);
        color=mix(color,bankColor*(1.-.53*uDusk.z),density);
    }
    gl_FragColor=vec4(color,1.);
}
