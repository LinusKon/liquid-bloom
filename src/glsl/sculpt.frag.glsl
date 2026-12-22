uniform sampler2D uThrough, uReflection;
uniform vec2 uPixel;
uniform float uCut;
uniform vec4 uDrive;
varying vec3 vPos;
varying vec3 vNormal;
varying vec2 vUv;
varying float vEnergy;
varying vec4 vFilm;
varying vec4 vLayersA, vLayersB;

// Each repeat of the folded stack spends a length proportional to each
// contributing pour. Integrate a pixel-wide interval, including both ends
// across the wrap. Even a three-way join can only expose those actual rows.
vec3 clayDye(float fold, float stream) {
    float radius=min(.5,.009+.56*fwidth(fold));
    float lo=fract(fold)-radius, hi=lo+2.*radius;
    float lod=paintLod(stream);
    float start=0.;
    vec3 dye=vec3(0.);
    for (int i=0;i<8;i++) {
        vec4 layers=i<4 ? vLayersA : vLayersB;
        float width=layers[i&3];
        if (width<=0.) continue;
        float end=start+width;
        float area=max(0.,min(hi,end)-max(lo,start))
                  +max(0.,min(hi-1.,end)-start)
                  +max(0.,end-max(lo+1.,start));
        if (area>0.) dye+=area*samplePaint(float(i),stream,lod);
        start=end;
    }
    return dye/(2.*radius);
}

void main() {
    vec3 p = vPos;
    if (uMirror>.5 && p.y<uLevel-.05) discard;
    vec3 v = normalize(cameraPosition-p);
    vec3 n = normalize(vNormal);
    if (dot(n,v)<0.) n = -n;
    float kind = vInk.x, id = vInk.y, scale = vInk.z;
    // Carry a local shear through the original pigment coordinates. Preserve
    // the edges of a petal; on closed tubes the cross coordinate wraps.
    vec2 uv = vUv;
    uv.x += dot(vFilm.xy,vec2(.079,-.054))*uv.x*(1.-uv.x)*4.;
    float shear = dot(vFilm.xy,vec2(.083,.104));
    if (kind>.5 && kind<1.5) shear *= 4.*uv.y*(1.-uv.y);
    uv.y += shear;
    if (uMirror<.5 && uCut>0. && abs(kind-4.)>.5 && distance(cameraPosition,p)<uCut) discard;
    float t = uTime;
    float across = uv.y*TAU;
    float u = uv.x;
    // On a backlit lobe the caster includes the other side of its own
    // membrane. Sample at the far skin, still behind any overlapping lobe.
    vec3 receiver = p;
    if (abs(kind-1.)<.001 && scale<1.005 && dot(n,KEY)<0.) {
        float belly=16.*vUv.x*(1.-vUv.x)*vUv.y*(1.-vUv.y);
        receiver-=n*(.132*scale*sqrt(max(0.,belly)));
    }
    float sun = sunlit(receiver,n);
    // Folds and old pours always carry a current. On other surfaces only
    // pressure exposes it; keep its neighbours for the derivative in cutLod.
    bool touched = vFilm.w+fwidth(vFilm.w)>0.;
    bool folded = kind<.5 || abs(kind-5.)<.5;
    vec2 where = vec2(0.), dye = vec2(0.);
    if (abs(kind-8.)<.5) where=inkSpace(vUv+vFilm.xy);
    else if (kind<7.5) {
        vec2 surface = p.xz+vFilm.xy;
        if (folded || touched) where=inkSpace(surface);
        // Syrup, curtain and lip have fixed pigments until touched.
        bool dyed = kind<2.5 || folded || kind>6.5 || touched;
        if (dyed && bayBlend(surface+uOrigin.xz)>0.) dye=province(surface);
    }
    float wild = dye.y;
    vec3 color;
    if (kind < .5) {
        float life = t*.125 + id;
        vec2 r = vec2(cos(across),sin(across));
        vec2 q = vec2(11.*u+.24*sin(life+across)+.29*where.y,2.1*r.y+1.2*r.x+.18*p.y);
        q.x -= .34*sin(life);
        vec2 flow = knead(q,life);
        float b = across/TAU*3.+.205*flow.y+.132*flow.x+.134*sin(16.*u+life+flow.y*3.1);
        float s = b+.027*sin(11.*b+2.5*flow.x)+.009*sin(46.*b-1.2*flow.y);
        float micro = thread(s*13.+flow.y,.072);
        float copper = thread(s*1.68+flow.y*.41+.02*sin(life*3.),.014)*(.5+.49*cos(3.*flow.y+life));
        float seam = uv.y-.171-.037*sin(6.42*u+life*.23)-.009*sin(flow.x*5.2);
        copper = max(copper,thread(seam,.0014+.0011*cos(15.*u))*smoothstep(.23,.49,u));
        float grain = n4(vec2(flow.x*5.1,s*214.)).r;
        float lentil = smoothstep(-.55,.8,sin(q.x*1.17+q.y*.52+sin(life)*.3)+n4(q*.83).x);
        vec3 base = mix(paint(0.,s),paint(1.,s*.73+.15*flow.y),lentil*.82);
        // The vaults draw a neighbouring, deeper stream up from the floor.
        float wallLod = paintLod(s+.21);
        vec3 river = wild>0. ? sampleLocal(dye,-1.15+.86*lentil,s+.21,wallLod) : vec3(0.);
        base = mix(base,river*.78,wild);
        if (vInk.w<-.5) {
            // Pleated citrine draws copper out of the green wash below it.
            float fire=smoothstep(-.73,.84,sin(TAU*s)+.48*flow.x);
            river=mix(vec3(.26,.052,.012),vec3(1.35,.69,.045),fire);
            base=mix(base,river,.94);
        }
        float porcelain = smoothstep(.38,.87,.42*cos(q.y*2.14+flow.x)+.32*sin(flow.y+life*.28)+n4(flow).y);
        base = mix(base,paint(6.,s+.02),porcelain*(.88-.41*wild));
        base = mix(base,vec3(1.28,.245,.036),copper*.87);
        float under = smoothstep(-.2,.68,sin(4.1*flow.y+s*8.6-life));
        vec3 heart = mix(vec3(.005,.8,1.36),vec3(1.31,.025,.45),under);
        base = mix(base,mix(heart,river*1.43,wild),sat(vEnergy*.88));
        base = base*(1.+.16*grain+micro*.14) + vec3(.21,.26,.38)*micro*.32;
        // Lamellae trapped along the curling face. Light passes through
        // the thin outer wall; dark inclusions lie behind the moving crest.
        vec2 veil=mat2(.8,-.6,.6,.8)*(vec2(flow.x*5.,b*8.5)+1.39*q+.63*sin(flow.yx*4.+life));
        vec4 drift=n4(veil);
        vec2 pull=mat2(1.28,1.72,-1.72,1.28)*veil+2.9*drift.zw;
        vec4 foamlet=n4(pull);
        float border=.54*drift.x+.36*foamlet.a+.196*sin(b*14.+flow.y*3.)-.13;
        float aa=max(.012,.63*fwidth(border));
        float density=smoothstep(.05,.78,.3+.49*cos(6.1*b+drift.y+life*.22)+.36*drift.b);
        float lace=density*(1.-smoothstep(.089,.31,aa));
        float line=(1.-smoothstep(.006,.041+aa,abs(border)))*lace;
        float bubble=smoothstep(-.19,.18,border)*density;
        float back=smoothstep(.06,.39,foamlet.x+.27*drift.a);
        base*=1.+.29*drift.y+.17*foamlet.z-.19*bubble-.17*back*lace;
        float groove = .023*sin(b*TAU*1.24)+.014*sin(3.*flow.y+flow.x)+.017*drift.a+.011*bubble;
        vec3 brush = striae(p,n,b*34.+2.3*flow.x+.67*flow.y);
        n = relief(p,n,groove*min(scale,1.));
        n = normalize(n-brush*(.057-.023*porcelain));
        color = litVarnish(base,n,v,p,.86+.33*porcelain+.19*under+.24*vEnergy,b,sun);
        float trans=sq(1.-sat(dot(n,v)))*(.37+.63*sat(dot(-v,SUN)));
        vec3 shell=mix(vec3(.162,.67,.85),vec3(1.57,.83,.31),sat(lentil+.44*porcelain));
        color+=(shell+.37*base)*(.25*line+.39*trans*(.47+bubble))*(.18+.82*sun);
        color+=mix(base,vec3(.26,.67,.79),.41)*back*lace*(.041+.23*sun);
        float bounce = max(0.,-n.y)*(.21+.2*cos(where.y+life*.45));
        color += vec3(.014,.175,.4)*bounce+vec3(.49,.085,.025)*copper;
        color += base*mix(vec3(.11,.19,.49),vec3(.29),wild)*(.5+.5*sin(q.y*3.1-life+flow.x));
        float foam = flecks(q*vec2(14.,26.)+flow,vEnergy);
        color += (.28+.51*sun)*foam+base*vEnergy*.72;
        color += mix(vec3(.02,.94,1.14),river,wild)*smoothstep(.38,.95,cos(s*TAU+flow.x*2.))*.43*under;
        if (uMirror<.5) {
            vec3 r=reflect(-v,n);
            vec3 window=environmentLobe(uReflection,r,1.72+1.75*porcelain+.51*back);
            color+=window*(.092+.49*trans+.13*porcelain+.09*bubble);
        }
    } else if (kind < 1.5) {
        // Keep the bones of a blade at rest in its own UV frame even as
        // liquid pigment pours across them. Trumpets have no lateral seam.
        bool trumpet=abs(scale-.67)<.001;
        bool leaf=abs(scale-.52)<.001 || abs(scale-.49)<.001;
        float x=vUv.x;
        float crosswise=trumpet ? sin(3.*TAU*vUv.y) : 2.*vUv.y-1.;
        float f=trumpet ? sin(3.*across) : 2.*uv.y-1.;
        float w=abs(crosswise);
        float edge=trumpet ? smoothstep(.81,1.,x) : max(smoothstep(.71,1.,w),smoothstep(.8,1.,x));
        float tip=smoothstep(.44,1.,x);
        float resolve=1.-smoothstep(.016,.055,max(fwidth(x),fwidth(crosswise)));
        float spine=crosswise+.046*sin(x*6.8+id)*sin(x*3.14159);
        float keel=exp(-sq(spine/(.062-.035*x)));
        float capillary=keel*resolve;
        float groove=exp(-sq((abs(spine)-(.083-.049*x))/.021));
        float shoulder=groove*resolve;
        float branchX=abs(spine);
        float branchY=x*(7.+2.*sin(id))+.15*sin(8.*x+id)+.14*spine;
        float bough=branchY-branchX*(.71+1.04*branchX);
        float fork=bough+.86*max(0.,branchX-.27);
        float neck=smoothstep(.03,.18,x)*(1.-smoothstep(.78,.97,x));
        float branches=thread(bough,.063-.04*w);
        float fans=thread(fork,.039)*smoothstep(.24,.48,w);
        float vein=sat(branches+.71*fans)*neck*(1.-edge);
        float velvet=spine*(16.+4.*cos(id))*(.66+.37*x)+.53*sin(7.1*x+3.*spine+id);
        float silk=thread(velvet,.08);
        vec2 flock=vec2(47.*x+id,5.5*velvet);
        float pile=lattice(flock).r*(1.-smoothstep(.21,.92,length(fwidth(flock))));
        float s=f+.096*sin(6.*u+id+1.5*f)+.08*f*cos(4.*u+id);
        vec2 q=vec2(s*4.,u*3.-t*.048);
        vec4 marble=lattice(q*1.84+id);
        float streak=s*1.83+.18*marble.x+.079*lattice(q*3.56-.56*marble.rb).g+.052*cos(id+5.3*u+t*.13)+.13*u;
        float thin=thread(streak*18.,.033);
        float lamina=streak+id*.17;
        float petalLod=paintLod(lamina);
        vec3 base=samplePaint(2.,lamina,petalLod);
        base.b+=.28*base.r*smoothstep(-.77,.62,cos(id+u*2.17+f));
        base=mix(base,paint(7.,streak*.56+u),.37*tip+.25*sq(cos(id)));
        // The local pour stains the mesophyll. Young leaves drink a
        // cooler layer while retaining their province's pigments.
        vec3 sap=vec3(1.07,.198,.042);
        if (wild>0.) {
            float lipDye=(leaf ? .89 : 3.05)+.36*cos(id);
            vec3 petal=sampleLocal(dye,lipDye+.53*tip+.25*marble.y,lamina,petalLod);
            base=mix(base,petal,wild);
            sap=mix(sap,sampleLocal(dye,lipDye+.36,.26,3.),wild);
        }
        float inner=.48+.33*sin(f*3.+id)+.19*cos(u*8.3+id);
        base*=.42+.71*inner+.31*marble.a+.14*silk+.22*pile-.16*shoulder;
        base+=sap*(.21*vein+.083*thin+.36*capillary)*(.69+vEnergy);

        // Isolated hemispheres held in the troughs. A wide meniscus and
        // dark contact line flank each lens. Filter by its projected radius
        // before the changing camera can turn a highlight into a spark.
        vec2 cell=vUv*vec2(8.,7.)+floor(4.*id);
        vec4 seed=textureLod(uNoise,(floor(cell)+.5)/256.,0.);
        vec2 offset=fract(cell)-.5-.48*(seed.xy-.5);
        float radius=.063+.151*seed.z;
        float footprint=length(fwidth(cell))/radius;
        float density=smoothstep(.69,.92,seed.w)*neck;
        float visible=1.-smoothstep(.36,1.21,footprint);
        float d=length(offset)/radius;
        float dew=density*visible*(1.-smoothstep(.79,1.08,d));
        float lens=sqrt(max(0.,1.-d*d))*density;
        float ring=density*visible*(1.-smoothstep(.02,.24,abs(d-1.)));
        float ridge=.012*sin(s*28.+marble.g)+.003*sin(streak*26.)
            +.024*keel-.005*groove+.005*neck*sq(.5+.5*cos(TAU*bough))+.015*edge;
        vec3 brush=striae(p,n,velvet*TAU);
        // Filter each slope after differentiation, never differentiate
        // the footprint itself (second derivatives are undefined on ES).
        vec3 slope=surfaceSlope(p,n,ridge)*resolve+surfaceSlope(p,n,.31*radius*lens)*visible;
        slope*=scale;
        n=normalize(n-slope*inversesqrt(1.+2.*dot(slope,slope))-.061*brush);
        float grazing=sq(1.-sat(dot(n,v)));
        float back=sat(.19-.81*dot(n,KEY));
        float forward=sq(sat(dot(-v,SUN)));
        float tissue=sat(.12+.64*edge+.28*tip+.13*marble.b+.13*vEnergy);
        float path=(.94-.74*tissue+.66*capillary+.34*vein)*(1.+.34*grazing);
        vec3 pigment=clamp(.7*base+.3*sap,0.,1.);
        vec3 scatter=(.16+pigment)*exp(-(2.91-2.37*pigment)*path);
        float gloss=.35+.35*tissue+.16*vein+.13*vEnergy;
        color=litVarnish(base*(1.-.39*ring),n,v,p,mix(gloss,1.29,dew),s,sun);
        color+=scatter*vec3(1.32,.92,.69)*(.13+sun*back*(1.11+1.77*forward));
        color+=mix(sqrt(pigment),vec3(1.,.76,.52),.27)*grazing*(.37+.23*pile)*(1.-dew);
        color+=vec3(1.06,.83,.65)*lens*visible*sat(dot(n,-KEY))*(.25+.89*sun);
        float lit=exp(-x*5.8)*(.94+vEnergy*1.54)+vEnergy*.094;
        color+=vec3(1.76,.39,.026)*lit*(.31+capillary+vein*.85);
        color+=sap*(sq(sq(edge))+.21*capillary)*(.2+.35*back+.78*vEnergy);
        float pollen=flecks(vUv*vec2(41.,29.)+floor(id*11.),.67+.29*vEnergy);
        color+=vec3(2.12,1.22,.33)*pollen*(.31+.69*sun)*(1.-smoothstep(.13,.68,x));
        color+=base*(.16+.26*inner)+sap*vEnergy*(.28+vein*.73+thin*.32);
    } else if (kind < 2.5) {
        // Sap winds under a darker sheath. Vary the size and branching of
        // the exposed seam so a tapered root never becomes a neon stripe.
        float twist=5.*u+.52*t+id;
        vec2 bark=vec2(cos(across),sin(across));
        vec4 knot=n4(4.8*bark+vec2(1.31,6.72)*u+id);
        float lane=uv.y*2.+u*.4+.087*sin(twist)+.088*knot.r;
        float vein=lane+.045*sin(TAU*3.*lane-u*3.+.22*t)+.027*knot.z;
        float ridge=.5+.5*cos(TAU*lane*3.+1.19*knot.y);
        float skin=.034*ridge+.013*knot.r+.009*sin(7.*across+3.*u+id);
        vec3 brush=striae(p,n,TAU*lane*6.+.78*knot.b);
        float detail=1.-smoothstep(.042,.25,fwidth(lane));
        n=normalize(mix(n,relief(p,n,skin),detail)-.066*brush);
        float sap=thread(lane,.018+.009*knot.b);
        float twin=thread(vein+.072+.02*knot.g,.009);
        vec3 body=paint(3.,vein);
        vec3 base=mix(body,.69*localPaint(dye,.85,vein),wild);
        base*=.47+.43*ridge+.32*knot.z;
        float pulse=exp(-sq(7.*sin(3.14159*(u-t*.091-id*.335))));
        color=litVarnish(base,n,v,p,.73+.41*ridge+.24*vEnergy,lane,sun);
        color+=vec3(1.24,.502,.072)*(sap+.52*twin+.76*vEnergy)*(.16+.63*pulse+.32*sun);
        color+=base*(.16+.35*sq(1.-sat(dot(n,v))));
    } else if (kind < 3.5) {
        float a = sat(dot(v,n));
        float ring = sq(1.-a);
        // The stiff, pollen-laden anthers and stigma are satin beside the
        // hanging syrup. Granules follow their surface through every sway.
        if (scale>1.05 && scale<1.21) {
            float lobe=.5+.5*cos(6.*across+.86*u);
            float split=smoothstep(.68,.97,u);
            float grit=flecks(vUv*vec2(9.,12.)+floor(7.*id),1.);
            vec3 gild=mix(vec3(.37,.028,.007),vec3(1.52,.71,.052),.32+.58*lobe);
            if (scale>1.15) gild=mix(vec3(.29,.009,.068),gild,split);
            color=gild*(.57+sun*sat(.21+.79*dot(n,KEY))+.49*vEnergy)
                +vec3(1.76,1.12,.39)*(.32*ring+grit*(.5+sun));
        } else {
            vec3 r = reflect(-v,n);
            vec3 lens = refract(-v,n,.71);
            float bright = .35+.55*max(0.,-r.y)+.19*sin(id+u*5.1+t*.52);
            vec3 syrup = mix(vec3(.54,.021,.001),vec3(1.46,.53,.01),bright);
            color = litVarnish(syrup,n,v,p,1.36,bright,sun);
            float caustic = exp(-sq((lens.y+.18+.21*lens.x)*12.));
            color += scale*(vec3(1.46,.39,.006)*(.08+1.14*bright+vEnergy)+vec3(1.2,.86,.14)*ring);
            color += vec3(4.7,3.8,1.83)*pow(sat(r.y),19.) + vec3(2.7,1.43,.076)*caustic;
            color += vec3(4.1,3.4,1.96)*pow(sat(dot(r,vec3(.45,.61,.65))),44.);
        }
    } else if (kind < 4.5) {
        float stream = u*17.4-t*3.2+id;
        float phase = id*.1297+.22*sin(u*2.8+id)+uv.y*.37+.048*cos(stream);
        float fib = thread(uv.y*4.+.27*sin(u*8.+id),.039);
        float drip = pow(.5+.5*cos(stream),8.);
        float gold = 1.-smoothstep(.01,.084,abs(vInk.z-.14));
        float side = smoothstep(.73,2.4,abs(vInk.z));
        vec3 base = mix(paint(4.,phase),vec3(.92,.83,.63),gold);
        base = mix(base,paint(7.,phase+.07),.77*side);
        n = normalize(n-.051*striae(p,n,across*3.+.61*sin(stream)));
        float grazing = sq(1.-sat(dot(n,v)));
        vec3 tint = mix(vec3(.005,.83,1.12),vec3(.89,.018,.43),side);
        tint = mix(tint,vec3(1.8,.97,.27),gold);
        color = litVarnish(base,n,v,p,1.17+.28*drip,phase,sun);
        color += tint*(.155+.31*drip+.29*fib+.3*vEnergy+.54*grazing);
        color += vec3(1.65,1.13,.39)*gold*(.31+vEnergy+drip*.38);
        color += (.46*drip+.18*fib)*pow(sat(dot(n,v)),6.);
        if (uMirror<.5) {
            vec2 screen = gl_FragCoord.xy*uPixel;
            vec3 through = refract(-v,n,.745);
            float thickness = vInk.w*(1.+.43*drip);
            vec2 shift = (mat3(viewMatrix)*(through+v)).xy*(.042+thickness*.39);
            float border = min(min(screen.x,screen.y),1.-max(screen.x,screen.y));
            shift *= smoothstep(.0,.073,border);
            vec2 coord = clamp(screen+shift,.001,.999);
            vec3 lens = texture(uThrough,coord).rgb;
            lens.r = texture(uThrough,clamp(coord+.038*shift,.001,.999)).r;
            lens.b = texture(uThrough,clamp(coord-.038*shift,.001,.999)).b;
            float transmit = (.64-.23*side)*(1.-grazing)*(.91-.49*gold);
            vec3 filterDye = mix(vec3(1.),.27+.77*tint,sat(.34+4.1*thickness));
            color = mix(color,lens*filterDye+base*.29,transmit);
        }
    } else if (kind<5.5) {
        vec2 q = where*.11+p.y*vec2(.04,.21);
        vec2 flow = knead(q*2.14,t*.071);
        float fold = p.y*.149+.18*sin(q.x*2.+q.y*1.5)+.123*n4(q*1.6).r+.21*flow.x+.094*flow.y;
        vec3 c = mix(paint(0.,fold),paint(6.,fold*.93),.43+.31*sin(where.x*.33));
        c = mix(c,localPaint(dye,.53*sin(q.y+flow.x),fold),wild*.93);
        n = relief(p,n,.032*sin(fold*34.)+.01*sin(fold*66.));
        color = litVarnish(c,n,v,p,.81,fold,sun);
    } else if (kind<6.5) {
        float b = across/TAU+.045*sin(19.*uv.x-t*.39);
        float glaze = smoothstep(-.84,.61,-n.y);
        vec3 lip = mix(paint(2.,b),paint(4.,(p.x+uOrigin.x)*1.71+b),glaze);
        color = litVarnish(lip,n,v,p,1.1,b,sun);
        color += vec3(1.5,.72,.12)*exp(-sq(12.*(p.x+uOrigin.x-.14)));
        color += lip*(.21+.35*glaze);
    } else if (kind<7.5) {
        float streak=uv.y+.075*sin(15.*u+id-t*2.4)+id*.7;
        float rivulet=pow(.5+.5*cos(29.*u-4.*t+id*1.42),11.);
        vec3 base = mix(paint(4.,streak),localPaint(dye,1.57,streak+.3),wild);
        float glint=thread(streak*5.+rivulet*.091,.029);
        color=litVarnish(base,n,v,p,1.12+.29*rivulet,streak,sun);
        color+=base*(.39+.48*rivulet+.57*vEnergy)+vec3(.36,.66,.83)*glint;
        color+=vec3(1.46,.87,.29)*vEnergy*vEnergy;
    } else if (kind>8.5) {
        color = woodlandDye(kind,id,uv,p,n,v,sun,vEnergy);
    } else {
        // Fold in the material frame, not on the triangle or the cut plane.
        // Sheets wrap around the core of the original strand. Only the fine
        // lacquer currents move in time; the stack survives a cut unchanged.
        float y=vInk.y, depth=vInk.z, face=sat(vInk.w);
        vec2 q=where*vec2(1.27,1.17)+vec2(.67,-1.62)*y;
        vec2 grain=knead(q,0.);
        float roll=.56*grain.x+.49*grain.y+.22*y+1.26*depth;
        float curl=sin(3.4*grain.x-2.32*depth+.82*sin(4.1*roll));
        float sheet=roll+.119*curl+.056*sin(6.2*roll-1.8*grain.y);
        float fold=2.6*sheet+.74*depth+.069*sin(15.*sheet+grain.x);
        float stream=sheet+.048*sin(2.7*grain.y+.14*t+roll);
        stream+=.029*sin(19.*stream+grain.y-.11*t)+.012*lattice(grain*12.).x;
        vec3 poured=clayDye(fold,stream);
        float filament=thread(stream*7.1+grain.y*.28,.04);
        float white=thread(sheet*1.64+grain.x*.21,.012);
        float lip=4.*face*(1.-face);
        float edge=thread(fold,.034);
        poured*=1.+.22*filament+.13*face+.12*edge;
        poured+=.13*filament+vec3(1.,.78,.44)*white*.51;
        vec3 brush=striae(p,n,stream*28.+1.3*grain.y);
        n=relief(p,n,.008*sin(9.6*sheet)+.009*lip+.0019*cos(TAU*fold));
        n=normalize(n-.038*brush);
        float gloss=1.07+.27*vEnergy+.23*lip+.14*face;
        color=litVarnish(poured,n,v,p,gloss,stream,sun);
        color+=poured*(.35+.45*vEnergy+.21*max(0.,-n.y)+.16*face);
        color+=(.18+.22*sun)*lip*(.38+poured)+.64*flecks(q*14.+grain,vEnergy);
    }
    float grounded = smoothstep(-.123,.57,p.y-terrainLight(p.xz).g);
    color *= mix(vec3(.52,.46,.65),vec3(1.),grounded);
    float draw = length(vFilm.xy);
    float cut = dot(where,vec2(.81,.46))+.49*p.y+1.7*draw+.81*vFilm.z;
    float cutLod = paintLod(cut);
    if (vFilm.w>.001) {
        float ridge = smoothstep(.004,.055,vFilm.z);
        float glint = pow(sat(.37+.63*dot(reflect(-v,n),KEY)),14.);
        float cord = .5+.5*cos(58.*draw+21.*vFilm.z);
        float well = smoothstep(.004,.073,-vFilm.z);
        float pulse = rinse(p,0.);
        float press = sat(vFilm.w)*(.49+.27*well+.22*cord);
        // Player pours keep their own recipe even when compressed. Natural
        // growth bleeds a contrasting vein through the moving skin instead.
        if (kind<7.5) {
            vec3 stain = sampleLocal(dye,3.+.67*cord+.51*pulse,cut,cutLod);
            stain = mix(samplePaint(4.,cut,cutLod),stain,wild);
            color = mix(color,stain*(.9+.67*abs(pulse)+.48*glint)+.23*color,press);
        }
        color *= 1.-.21*well+.14*press*cord;
        color += (vec3(.36,.35,.33)+.22*color)*ridge*(.21+.87*glint+.26*cord+.25*abs(pulse));
    }
    color = atmosphere(glazeAt(p,color,uDrive),p,v);
    // Walk through the curtain without wearing its refraction over the
    // whole screen. The through-buffer is the exact picture behind it.
    if (kind==4. && uMirror<.5) {
        float range=distance(cameraPosition,p);
        if (range<1.9) color=mix(texture(uThrough,gl_FragCoord.xy*uPixel).rgb,color,smoothstep(.78,1.9,range));
    }
    gl_FragColor = vec4(color,1.);
}
