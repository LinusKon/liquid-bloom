uniform vec4 uPlot;
uniform float uSoilTime;
uniform int uRunnerCount;
uniform vec4 uRunners[12]; // four paths: endpoints, source RGB/front, tip RGB/time since arrival
flat varying vec2 vTerrace;

// Shade the existing bed, including steep or freshly pulled triangles.
// Keep the perimeter in plot space; only the contents travel with a wake.
vec3 soilLayer(vec3 color, vec2 d, vec3 n, vec3 v, float sun, vec4 f, float px, bool preview) {
    float radius = length(d);
    if (radius>4.94) return color;
    vec4 scallop = lattice(1.95*d);
    float edge = radius-4.4+.105*scallop.x+.034*sin(5.2*d.x+1.7*d.y)*sin(4.8*d.y);
    float aa = min(px,.091);
    float inside = 1.-smoothstep(-.084-aa,.063+aa,edge);
    float border = exp(-sq(edge/(.033+aa)));
    float wash = exp(-sq(edge/.157));
    if (preview) {
        // A single brush of luminous sap. With no room to take root, the
        // sap goes vermilion and the stroke breaks into separate scales.
        bool blocked = uPlot.w<0.;
        vec3 tint = blocked ? vec3(.35,.018,.037) : vec3(.123,.068,.037);
        vec3 ink = blocked ? vec3(2.2,.087,.04) : vec3(.86,1.6,.84);
        float line = border;
        if (abs(edge)<.33) {
            float angle = atan(d.y,d.x);
            float leaf = cos(33.*angle+1.54*sin(7.*angle));
            float curl = edge+.097+.052*leaf+.054*scallop.z;
            float strand = exp(-sq(curl/(.014+aa)));
            line += (.24+.43*smoothstep(.1,.93,leaf))*strand;
            if (blocked) line *= .12+.88*smoothstep(-.36,.21,leaf);
        }
        vec3 stain = mix(color,.48*color+tint*(.74+.38*scallop.w),inside);
        return stain+ink*(.17*wash+line*.044/(.044+aa));
    }

    // A ragged flood advances from the middle, followed by the darker,
    // soaked clay. The raised edging sprouts as the front reaches it.
    bool growing = uPlot.w==2. && distance(vTerrace,uPlot.xz)<.01;
    float age = (growing ? uSoilTime : 10.)-.297*radius-.142*scallop.y;
    float lineWeight = border*.042/(.042+px);
    if (age<-.26) return color+vec3(.46,.72,.29)*lineWeight;
    float settled = smoothstep(-.09,.28,age);
    float front = exp(-sq((age-.065)*9.));
    vec2 at = d+f.xy;
    vec2 q = twist(at*.94,vec2(-1.53,1.44),2.87);
    q = twist(q,vec2(1.24,-1.38),-3.36);
    vec4 bank = lattice(q*.91);
    vec4 folds = lattice(3.75*q+1.42*bank.xy);
    vec4 clods = lattice(10.82*at+.74*folds.zw);
    vec4 dust = textureLod(uNoise,(at*87.+.5)/256.,max(0.,log2(px*148.)))-.5;
    float silt = .5+.47*bank.x+.61*folds.w+.37*clods.x+.27*dust.z;
    float dry = smoothstep(.13,.89,silt);
    vec3 soil = mix(vec3(.098,.032,.022),vec3(.369,.118,.042),dry);
    soil *= 1.+.48*folds.x+.38*clods.z+.69*dust.x;

    // Thin, broken clefts in the surface and the lighter mineral trapped
    // against one wall. Fade the fine lip before it can crawl in motion.
    float seam = bank.z+.206*folds.x+.036*clods.w;
    float face = smoothstep(-.23,.32,folds.y+.51*bank.w);
    float fissure = 1.-smoothstep(.001,.022+aa,abs(seam));
    float gold = 1.-smoothstep(.001,.014+aa,abs(seam-.024));
    float resolve = .017/(.017+aa);
    soil *= 1.-.78*fissure*face*resolve;
    soil += vec3(.52,.235,.048)*gold*resolve*face;
    float moss = smoothstep(.13,.49,.43*folds.z+.44*clods.y+.45*dust.y+.24*scallop.w);
    float bankMoss = smoothstep(-1.51,-.19,edge)*moss;
    soil = mix(soil,vec3(.092,.19,.023)*(1.21+1.1*dust.y),bankMoss);

    // Rounded crumbs with their own sunward facet and dark contact moat.
    // Each disc fits its cell, so no neighbour search is needed.
    vec2 cell = 9.6*at+.49*folds.xy;
    vec4 seed = textureLod(uNoise,(floor(cell)+.5)/256.,0.);
    vec2 grit = fract(cell)-.5-.44*(seed.xy-.5);
    float r = .087+.177*sq(seed.w);
    float air = length(grit)-r;
    float blur = .02+px*9.6;
    float crumb = (1.-smoothstep(-blur,blur,air))*(1.-smoothstep(.48,1.97,blur/r));
    float contact = 1.-smoothstep(0.,.13+blur,abs(air-.036));
    soil *= 1.-.47*contact*resolve;
    soil = mix(soil,soil*(.42+1.27*seed.y),crumb);
    float mica = smoothstep(.82,.996,seed.z)*crumb;
    soil += vec3(.79,.382,.065)*(mica+.53*smoothstep(.328,.485,dust.w+.16*folds.z));

    // Keep pressure, standing waves, glaze and the shadow map of the
    // parent surface. The clay breaks open to show wet pigment on impact.
    float pressed = smoothstep(.01,.13,-f.b);
    float opened = smoothstep(.022,.52,f.a+.23*length(f.xy)+.7*abs(f.b));
#ifdef SIPHON
    // Take earth and pigment, never the camera highlight or placement overlay.
    return mix(color,mix(soil,color,.54*opened),inside*settled);
#endif
    vec2 slope = .35*clods.zy+.44*dust.xy+.79*crumb*grit/r;
    slope += d*(.13*wash*clamp(11.*edge,-1.,1.));
    vec3 normal = normalize(n+vec3(slope.x,0.,slope.y)*abs(n.y));
    float diffuse = max(dot(normal,KEY),0.);
    vec3 lit = soil*(vec3(.45,.387,.43)+sun*(.15+vec3(1.03,.935,.83)*diffuse));
    lit *= (1.-.42*pressed)*(1.-.38*wash);
    float wet = sat(.75-.49*dry+.27*bank.y+.35*opened);
    float sky = sq(sq(1.-sat(dot(normal,v))));
    float spark = pow(sat(dot(reflect(-v,normal),KEY)),24.);
    lit += vec3(.97,.77,.52)*sun*spark*(.16*wet+.84*mica);
    lit += color*(.016+.033*wet+.092*sky);
    lit = mix(lit,color,.54*opened);
    vec3 brink = mix(vec3(.26,.58,.465),vec3(.86,.396,.091),.5+scallop.w);
    float glint = .24+.53*sky+.49*spark+.29*clods.x;
    vec3 result = mix(color,lit,inside*settled);
    result += vec3(1.39,.68,.132)*front*inside*(.62+folds.z);
    result += mix(vec3(.46,.72,.29),brink*glint,settled)*lineWeight;
    return result;
}

// One fleshy strand and a thinner return slip over and under each other.
// The projected path has zero offset at both pins, even on a moving fold.
vec3 rootRunner(vec3 soil, vec2 p, vec3 n, vec3 v, float sun, float px, int k) {
    vec4 path=uRunners[k], tail=uRunners[k+1], head=uRunners[k+2];
    vec2 delta=path.zw-path.xy, d=p-path.xy;
    float span=length(delta);
    vec2 dir=span>.001 ? delta/span : vec2(1.,0.);
    vec2 side=vec2(-dir.y,dir.x);
    float along=dot(d,dir), crosswise=dot(d,side);
    if (along<-.28 || along>span+.28 || abs(crosswise)>.58) return soil;
    float u=sat(along/max(.001,span));
    float phase=span*7.31+dir.x*2.;
    float swell=4.*u*(1.-u);
    float winding=swell*min(.21,.153*span);
    float arc=winding*(sin(4.2*along+phase)+.31*sin(9.*along-phase));
    float braid=sin(9.3*along+phase);
    float rise=cos(9.3*along+phase);
    float fork=.071*swell*braid;
    float lateral=crosswise-arc;
    float front=sat(tail.w)*span;
    float beyond=along-clamp(along,0.,front);
    float aa=clamp(px,.001,.085);
    float tip=exp(-sq((along-front)*7.5))*(1.-smoothstep(.0,.49,head.a));
    float settle=smoothstep(.22+.57*u,1.29+.59*u,head.a);
    float thick=(1.-settle)*(.083+.039*tip+.011*rise);
    float layer=length(vec2(lateral-fork,beyond));
    float threadDist=length(vec2(lateral+fork,beyond));
    float edge=min(layer-thick,threadDist-.66*thick);
    if (edge>.11+aa) return soil;
    float veil=1.-smoothstep(-aa,aa,edge);
    float split=smoothstep(-.018-aa,.018+aa,layer-threadDist-.025*rise);
    float skin=mix(lateral-fork,lateral+fork,split);
    float radius=max(.009,thick*(1.-.34*split));
    float x=clamp(skin/radius,-1.,1.);
    float trace=smoothstep(.24,.81,u+.18*braid);
    vec3 ink=mix(tail.rgb,head.rgb,mix(trace,1.-trace,.73*split));
    float stripe=exp(-sq((x-.31+.24*rise)*4.1));
    float crown=sqrt(max(0.,1.-x*x));
    vec3 normal=normalize(n+vec3(side.x,.0,side.y)*(.75*x)+vec3(0.,.48,0.));
    float shine=pow(sat(dot(reflect(-v,normal),KEY)),30.);
    float gloss=sq(1.-sat(dot(normal,v)));
    vec3 sap=ink*(.64+.87*crown+.35*stripe+.86*tip);
    sap+=vec3(1.,.91,.72)*(.22*stripe+.31*gloss+sun*shine+tip*.23)*crown;
    float show=(1.-settle)*smoothstep(0.,.15,tail.a);
    float trench=exp(-sq(max(0.,edge)*24.));
    soil*=1.-.57*show*trench;
    return mix(soil,sap,veil*show)+ink*trench*show*(.08+.33*tip);
}

vec3 gardenSoil(vec3 color, vec3 p, vec3 n, vec3 v, float sun, vec4 f) {
    float px = max(.0005,.44*length(fwidth(p.xz)));
    if (vTerrace.x<1.e4) color = soilLayer(color,p.xz-vTerrace,n,v,sun,f,px,false);
    for (int i=0;i<uRunnerCount;i++) color=rootRunner(color,p.xz,n,v,sun,px,3*i);
    // A blocked placement may overlap an older bed. Draw the preview on
    // top without exchanging its soil or re-starting its growth animation.
#ifndef SIPHON
    if (abs(uPlot.w)==1.) color = soilLayer(color,p.xz-uPlot.xz,n,v,sun,f,px,true);
#endif
    return color;
}
