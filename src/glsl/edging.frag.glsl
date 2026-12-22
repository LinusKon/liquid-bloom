varying vec3 vPos, vNormal, vLocal;
varying vec4 vDetails;

void main() {
    if (uMirror>.5 && vPos.y<uLevel-.05) discard;
    vec3 n = normalize(vNormal), v = normalize(cameraPosition-vPos);
    vec3 q = vLocal;
    float kind = vDetails.x, hue = vDetails.y;
    vec2 uv = q.xz+q.y*vec2(.32,.57)+hue*34.;
    vec4 mineral = n4(uv*3.);
    vec4 grain = n4(uv*19.);
    float fold = q.y+.25*sin(q.x*2.4+hue*6.)+.26*q.z+.056*mineral.x;
    float band = 1.74*fold+.12*sin(5.1*fold+hue);
    float seam = thread(band,.045);
    float rib = thread(q.x*.32,.017);
    float spot = smoothstep(.235,.37,mineral.z+.22*grain.y);
    vec3 base;
    float gloss = .81;
    if (kind<.5) {
        // A milk-white vein winds round a tumbled agate, through both
        // its translucent honey core and the cooler, oxidised rind.
        float core = smoothstep(-.46,.72,sin(4.1*fold+13.*hue)+.74*mineral.z);
        vec3 rind = mix(vec3(.045,.051,.086),vec3(.255,.054,.022),hue);
        vec3 clay = mix(vec3(.014,.34,.289),vec3(.98,.396,.055),smoothstep(.27,.51,hue));
        clay = mix(clay,vec3(.61,.72,.84),smoothstep(.76,.96,hue));
        base = mix(rind,clay,.17+.83*core);
        base = mix(base,vec3(.98,.81,.56),.75*seam);
    } else if (kind<1.5) {
        float moss = smoothstep(-.4,.57,grain.x+.47*mineral.x+.32*q.y);
        base = mix(vec3(.017,.061,.045),vec3(.24,.463,.049),moss*moss);
        base += vec3(.31,.31,.04)*spot;
        gloss = .28;
    } else if (kind<2.5) {
        base = mix(vec3(.008,.12,.084),vec3(.661,.914,.091),smoothstep(-.88,1.28,q.y+.4*hue));
        float gilt = smoothstep(.72,.99,hue)*smoothstep(-.47,.88,q.y);
        base = mix(base,vec3(1.32,.66,.062),gilt);
        base += vec3(.79,.68,.27)*rib;
        gloss = .62;
    } else if (kind<3.5) {
        base = mix(vec3(.45,.147,.053),vec3(.94,.695,.421),.5+.5*q.y);
        gloss = .33;
    } else if (kind<4.5) {
        base = mix(vec3(1.21,.074,.024),vec3(1.39,.542,.031),hue);
        base = mix(vec3(1.12,.74,.42),base,smoothstep(-.4,-.18,q.y));
        base += spot*vec3(.96,.91,.48);
    } else {
        base = mix(vec3(.183,.042,.018),vec3(.834,.315,.042),.45+.53*q.y+.34*mineral.y);
        base += vec3(.64,.405,.131)*seam;
        gloss = .56;
    }
    base *= 1.+.18*mineral.y+.12*grain.z;
    float sun = sunlit(vPos,n);
    vec3 color = litVarnish(base,n,v,vPos,gloss,fold,sun);
    color += base*(.16+.2*max(0.,-dot(v,KEY))+.45*(1.-vDetails.w));
    color *= .45+.55*smoothstep(-.008,.084,vDetails.z);
    gl_FragColor = vec4(atmosphere(color,vPos,v),1.);
}
