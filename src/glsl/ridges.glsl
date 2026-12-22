// The fine threads merge first. Large drifts of suspended dye still wind
// through the slopes, with a warm broken edge on each sunlit shoulder.
vec3 ridgeDye(vec3 p) {
    vec2 slope=(textureLod(uHighlands,chart(p.xz),0.).ba*255.-128.)/127.;
    vec3 n=vec3(slope.x,sqrt(max(0.,1.-dot(slope,slope))),slope.y);
    vec3 v=normalize(cameraPosition-p);
    vec2 q=p.xz/33.+uClimate;
    vec4 swells=lattice(q*3.);
    vec2 run=lattice(7.*q+swells.ba).rg;
    vec4 fold=lattice(17.*q+run+swells.rg+.092*p.y);
    float tide=p.y*.063+.47*swells.g+.16*run.x+.083*sin(p.y+3.*run.y+.043*uTime)+.048*fold.z;
    vec2 region=province(p.xz);
    vec3 coat=sampleLocal(region,.46*swells.b+.32*run.y,tide,4.);
    n=normalize(n+.12*vec3(fold.x,.58*run.x,fold.y));
    float light=ridgeShade(p);
    float sun=sat(.19+.91*dot(n,KEY))*light;
    float edge=sq(1.-sat(dot(n,v)));
    vec3 rim=mix(vec3(.34,.24,.61),vec3(1.22,.5,.21),sq(sat(dot(-v,SUN))));
    vec3 ambient=mix(vec3(.162,.112,.26),vec3(.372,.319,.527),.52*n.y+.46*light);
    vec3 color=coat*(ambient+vec3(1.24,.89,.67)*sun);
    float stratum=smoothstep(.78,.98,cos(15.*tide+.85*fold.y));
    float sheen=sq(sq(sat(dot(reflect(-v,n),SUN))));
    color+=rim*(.013+edge*(.062+.43*sun)+light*(.14+.35*stratum)*sq(sheen));
    color+=coat*(stratum-.36)*(.12+.23*sun)*(.58+fold.r);
    return atmosphere(color,p,v);
}
