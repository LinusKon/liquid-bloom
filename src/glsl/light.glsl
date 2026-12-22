uniform float uMirror;
uniform vec3 uWalker, uWeather, uLeftFoot, uRightFoot;
uniform vec4 uNib;
uniform vec4 uFlight, uPulse;
uniform vec2 uPulseInfo, uSeed;
uniform float uLevel;
uniform highp sampler2DArray uPigments;
uniform sampler2D uLandscape;
uniform vec2 uMapScale;
uniform highp sampler2DShadow uSunDepth;
uniform mat4 uSunMatrix;
uniform float uShadowTexel;
uniform vec3 SUN, uDusk;
const vec3 KEY = vec3(-.308,.635,-.708);
const float TAU = 6.2831853;

float sat(float x) { return clamp(x,0.,1.); }
float sq(float x) { return x*x; }
vec2 turn(vec2 p, float a) {
    float s = sin(a), c = cos(a);
    return mat2(c,s,-s,c)*p;
}
vec4 n4(vec2 p) {
    vec2 f = fract(p);
    return texture(uNoise,(floor(p)+f*f*(3.-2.*f)+.5)/256.)-.5;
}
float paintLod(float s) {
    // Preserve the finest threads at distance. Each recipe is its own layer.
    return clamp(log2(max(fwidth(s)*1400.,1.)),0.,4.);
}
vec3 samplePaint(float row, float s, float lod) {
    return textureLod(uPigments,vec3(s,.5,row),lod).rgb;
}
vec3 paint(float row, float s) {
    return samplePaint(row,s,paintLod(s));
}
float thread(float f, float width) {
    float aa = max(fwidth(f)*.55,.0001);
    float cover = 1.-smoothstep(width-aa,width+aa,abs(fract(f+.5)-.5));
    return cover*min(1.,1.2*width/aa)*(1.-smoothstep(.124,.297,aa));
}
vec2 twist(vec2 p, vec2 c, float strength) {
    vec2 d = p-c;
    return c+turn(d,strength*exp(-dot(d,d)));
}
// All pigment scales are carried by the same changing stream coordinates.
vec2 knead(vec2 p, float t) {
    vec2 q = p*.63;
    q += .75*sin(q.yx*1.16 + vec2(t*.43,1.6-t*.29));
    vec2 cell = floor(q*.5);
    vec2 d = mod(q,2.)-1.;
    vec3 seed = textureLod(uNoise,(cell+.5)/256.,0.).xyz-.5;
    vec2 offset = seed.xy*.28;
    vec2 r = d-offset;
    float a = (seed.z*8.7+1.3*sin(1.3*t+cell.y-cell.x)) * sq(max(0.,1.-dot(r,r)*1.49));
    q += turn(r,a)-r;
    q += .27*n4(q*1.6+vec2(0.,t*.17)).rg;
    q += .062*n4(q*4.7-vec2(t*.13,0.)).ba;
    return q;
}

uniform float uCoast;
float basin() {
    return mod(3.*uSeed.x+5.*uSeed.y+7.,8.);
}
float bayBlend(vec2 here) {
    return smoothstep(7.8,14.,length((here-vec2(0.,1.8))*vec2(.74,1.)));
}
// x: a continuous location among eight neighbouring recipes. y: how far
// the new colour has invaded the original bay. Bend the 33 m current with
// a second one at half scale. Integer frequencies survive a climate wrap.
vec2 province(vec2 p) {
    vec2 here = p+uOrigin.xz;
    vec2 at = p/33.+uClimate+mod(vec2(floor(uSeed.y/256.),uSeed.y),256.);
    vec4 tide = lattice(at);
    vec4 eddy = lattice(2.*at+.56*tide.xy);
    float shift = 4.15*tide.z+2.58*eddy.w;
    // At the first fork keep the key colour straight ahead; the banks
    // carry two different tributaries into view on the left and right.
    float fork = 1.75*clamp(here.x*.092,-1.,1.)+1.9*smoothstep(-8.,16.,here.y);
    // Successive overflows draw from different strata even when a broad
    // province of the noise field spans the entire length of the ravine.
    float depth = -here.y;
    float falls = 2.34*smoothstep(27.,47.,depth)+2.53*smoothstep(55.,81.,depth);
    float gorge = (1.-smoothstep(9.,28.,abs(here.x)))*(1.-smoothstep(92.,129.,depth));
    shift = mix(fork,shift+falls*gorge,smoothstep(17.,34.,length(here)));
    vec2 region=provinceFlow(p,vec2(basin()+shift,bayBlend(here)));
    if (uCoast>0.) {
        // A trail of reflected colour leads out of each pool. Interpolate on
        // the closed chain of eight dyes, never through a whole rainbow.
        float trail=1.-smoothstep(12.,34.,abs(here.x+64.)+4.*tide.x);
        trail*=smoothstep(-38.,-13.,depth)*(1.-smoothstep(uCoast+15.,uCoast+39.,depth));
        float flow=depth+8.*eddy.y+4.*tide.x;
        float shore=6.56-2.47*smoothstep(10.,55.,flow)-1.96*smoothstep(77.,118.,flow);
        if (uCoast>160.) {
            shore-=1.15*smoothstep(143.,181.,flow)+1.55*smoothstep(203.,241.,flow)
                  +2.32*smoothstep(269.,306.,flow);
        }
        region.x+=trail*(mod(shore+.55*tide.g+.36*eddy.w-region.x+4.,8.)-4.);
    }
    vec2 basinDye=textureLod(uLandscape,(p+2.6*tide.xy+2.1*eddy.zw)*uMapScale.x+.5,0.).ba;
    region.x=mix(region.x,.45*tide.x+.34*eddy.y,basinDye.y)+8.*basinDye.x;
    return region;
}
vec3 sampleLocal(vec2 region, float layer, float s, float lod) {
    float dye = region.x+layer;
    vec2 pair = 8.+mod(floor(dye)+vec2(0.,1.),8.);
    return mix(samplePaint(pair.x,s,lod),samplePaint(pair.y,s,lod),smoothstep(.17,.83,fract(dye)));
}
vec3 localPaint(vec2 region, float layer, float s) {
    return sampleLocal(region,layer,s,paintLod(s));
}

// Pressure reveals buried dye, not a projected circle. Only enhance colour
// where the corresponding skin has actually moved, even beneath a bridge.
float rinse(vec3 p, float bed) {
    if (uPulse.w==0. || uPulseInfo.y!=bed) return 0.;
    vec3 d = p-uPulse.xyz;
    float release = smoothstep(.06,mix(.38,.88,step(0.,uPulse.w)),uPulseInfo.x);
    float reach = 1.-smoothstep(.12,2.62,dot(d,d));
    return uPulse.w*(1.-release)*reach;
}
// A wet lip clings to a planted sole, then falls back into the larger wake.
// The stronger reflection runs along the sunward side of the moving rim.
float wetLip(vec3 p,vec3 sole) {
    vec2 q=p.xz-sole.xz;
    float press=(1.-smoothstep(.014,.16,sole.y-uWalker.y))*(1.-smoothstep(.04,.22,abs(p.y-sole.y)));
    float radius=.163+.019*sin(uTime*2.3+q.y*18.+q.x*10.)+.01*cos(29.*q.x-14.*q.y-uTime);
    float ledge=length(q)-radius;
    float light=sat(.39-dot(q,vec2(2.9,4.1)));
    return press*(exp(-sq(ledge*106.))*(.04+.58*light)+.15*exp(-sq(ledge*27.)));
}
vec3 glazeAt(vec3 p,vec3 color,vec4 drive) {
    vec3 d=p-uWalker;
    if (dot(d,d)<6.25 && uFlight.x<1.) {
        float heel=dot(d.xz,d.xz*vec2(3.8,2.83));
        if (drive.w>0.) {
            float along=dot(d.xz,drive.xy);
            float across=dot(d.xz,vec2(-drive.y,drive.x));
            heel=mix(heel,1.46*sq(along-.11)+3.9*sq(across),drive.w);
        }
        // The caster map only contains sculptures. Keep the contact core at
        // the soles; let the softer shadow fall away from the key light.
        vec2 axis = vec2(.399,.917);
        float along = dot(d.xz,axis);
        float across = dot(d.xz,vec2(axis.y,-axis.x));
        float penumbra = .32*exp(-sq((along-.54+.26*drive.w)*1.78)-sq(across*3.4));
        float foot = .55*exp(-heel*2.7)+.18*exp(-heel*.65);
        float contact = (1.-uFlight.x)*(1.-smoothstep(.1,.65,abs(d.y)));
        color *= 1.-vec3(1.,.96,.83)*mix(foot,1.,penumbra)*contact;
        if (heel<1.85 && abs(d.y)<.31 && uFlight.x<.01) {
            float rim=max(wetLip(p,uLeftFoot),wetLip(p,uRightFoot));
            color+=(vec3(.6,.72,.87)+.54*color)*rim*(1.-drive.w);
        }
    }
    if (uNib.w>0. && uMirror<.5) {
        float f=distance(p,uNib.xyz)/uNib.w;
        float line=exp(-sq((f-.94)*31.));
        color+=vec3(1.,.85,.66)*(.42*line+.067*(1.-smoothstep(.15,1.,f)));
    }
    return color;
}
vec2 terrainLight(vec2 p) {
    return textureLod(uLandscape,p*uMapScale.x+.5,0.).rg*uMapScale.y;
}
float ridgeShade(vec3 p) {
    return 1.-.81*smoothstep(-.14,1.45,terrainLight(p.xz).r-p.y);
}
float localSun(vec3 p,vec3 n) {
    vec3 m = (uSunMatrix*vec4(p,1.)).xyz*.5+.5;
    float edge = max(abs(m.x-.5),abs(m.y-.5));
    if (edge>=.493 || m.z>=1. || m.z<=0.) return 1.;
    float slope = 1.-abs(dot(n,SUN));
    m.z -= (.48+2.13*slope)*uShadowTexel;
    float fade=smoothstep(.406,.493,edge);
    // The mirror is filtered again on the lacquer. One bilinear depth
    // comparison there; four rotated footprints on the actual receiver.
    if (uMirror>.5) return mix(textureLod(uSunDepth,m,0.),1.,fade);
    vec3 a=vec3(1.09,.41,0.)*uShadowTexel;
    vec3 b=vec3(-a.y,a.x,0.);
    float sum=textureLod(uSunDepth,m+a,0.)+textureLod(uSunDepth,m-a,0.)
             +textureLod(uSunDepth,m+b,0.)+textureLod(uSunDepth,m-b,0.);
    return mix(sum*.25,1.,fade);
}
float sunlit(vec3 p,vec3 n) {
    return localSun(p,n)*ridgeShade(p);
}
vec3 horizon(vec3 d) {
    // Scene-linear colours, shared with the varnish. The low ribbon of
    // tangerine cools to rose on the far side, well before the violet pole.
    float h=sat(d.y);
    float sun=sat(dot(d,SUN)), beam=sq(sq(sun));
    float west=.5+.5*dot(d.xz,SUN.xz);
    vec3 low=mix(vec3(1.03,.44,.51),vec3(1.42,.54,.21),west);
    vec3 dusk=mix(vec3(.62,.27,.63),vec3(1.37,.307,.174),sq(west));
    vec3 high=mix(vec3(.142,.173,.60),vec3(.215,.114,.50),.48+.42*d.x);
    high+=uWeather.x*vec3(.054,-.014,.028)+uWeather.y*vec3(-.041,.07,.087);
    vec3 sky=mix(low,dusk,smoothstep(.01,.34,h));
    sky=mix(sky,high,smoothstep(.19,.84,h));
    if (any(greaterThan(uDusk,vec3(0.)))) {
        float dome=smoothstep(.015,.59,h);
        sky=mix(sky,mix(vec3(.54,.97,.89),vec3(.014,.17,.39),dome),uDusk.x);
        sky=mix(sky,mix(vec3(1.36,.68,.56),vec3(.231,.36,.82),dome),uDusk.y*.93);
        sky=mix(sky,mix(vec3(.214,.058,.17),vec3(.009,.012,.083),dome),uDusk.z);
    }
    vec3 gold=vec3(.3,.088,.012)*beam+vec3(.72,.385,.099)*sq(sq(sq(beam)));
    sky+=mix(gold,vec3(.068,.111,.37)*beam,uDusk.z);
    return sky;
}
// Ground that no paint has reached. Its forms and highlights stay, its dye is
// gone. The colour comes back from the roots outwards, behind a glowing front.
uniform sampler2D uParched;
uniform vec3 uTide;
vec3 parch(vec3 col, vec3 p) {
    vec4 site=textureLod(uParched,p.xz/256.+.5,0.);
    float dry=site.r*(1.-smoothstep(1.9,7.2,abs(p.y+32.-128.*site.b)));
    float front=8.*site.g-4.;
    float grey=sqrt(max(0.,dot(col,vec3(.31,.52,.17))));
    vec3 chalk=mix(vec3(.07,.075,.115),vec3(1.05,1.,.95),smoothstep(.1,1.02,grey));
    col=mix(col,chalk,.95*dry*smoothstep(-.3,.45,front));
    return col+uTide*site.a*dry*exp(-5.*front*front);
}
vec3 haze(vec3 col, vec3 p, vec3 v) {
    float range=length(p-cameraPosition);
    const float clear=8.5;
    if (range<=clear) return col;
    // Mean density of an exponential layer on the *visible* segment
    // beyond the clear foreground. Integrate from its lower endpoint so
    // descending rays stay bounded; take the horizontal limit explicitly.
    float start=mix(cameraPosition.y,p.y,clear/range);
    float dh=abs(p.y-start)*.093;
    float column=dh<.001 ? 1.-.5*dh : (1.-exp(-dh))/dh;
    float valley=column*exp(-.093*max(0.,min(start,p.y)));
    float haze=range-clear;
    float air=1.-exp(-(.000048*haze+.0105)*haze*(.67+.46*valley));
    float west=sq(sq(sat(dot(-v,SUN))));
    vec3 shade=mix(vec3(.19,.133,.355),vec3(.087,.111,.29),valley);
    vec3 mist=mix(shade,vec3(.47,.166,.201),west);
    mist=mix(mist,vec3(.096,.266,.39)+vec3(.22,.18,.09)*west,uDusk.x);
    mist+=uDusk.y*vec3(.21,.133,.14);
    mist=mix(mist,mix(vec3(.033,.033,.128),vec3(.138,.057,.212),west),uDusk.z);
    if (range>46.) mist=mix(mist,horizon(-v),.84*smoothstep(46.,185.,range));
    return mix(col,mist,air);
}
vec3 atmosphere(vec3 col, vec3 p, vec3 v) {
    return haze(parch(col,p),p,v);
}

// The water sees through the opening between the banks. Reuse this
// hemisphere on convex lacquer, with a wide fade back to the analytic sky
// behind the camera. Blur by angular roughness, not by object distance.
vec3 environmentLobe(sampler2D environment,vec3 r,float roughness) {
    vec3 ray=mat3(viewMatrix)*vec3(r.x,-r.y,r.z);
    vec2 uv=.5+ray.xy*vec2(.493,-.493);
    float window=1.-smoothstep(-.57,.18,ray.z);
    vec3 seen=textureLod(environment,uv,roughness).rgb;
    return seen*(window/(1.+.54*max(seen.r,max(seen.g,seen.b))));
}

// The pigment sees a broad, coloured sky and light bouncing off the bed.
// The polished skin sees sharp sources. Shadow the key, not the entire coat.
vec3 litVarnish(vec3 body, vec3 n, vec3 v, vec3 p, float gloss, float film, float sun) {
    vec3 r = reflect(-v,n);
    float nv = sat(dot(n,v));
    float grazing = sq(sq(1.-nv));
    float wet = sat(1.17*gloss-.4);
    float facing = max(dot(n,KEY)*.87+.13,0.);
    vec3 fill = mix(vec3(.262,.138,.241),vec3(.398,.386,.62),.5+.5*n.y);
    fill += vec3(.286,.214,.202)*max(n.z,0.);
    float skylight=.5+.5*n.y;
    fill*=mix(vec3(.61,.57,.79),vec3(1.1,1.09,1.),skylight);
    fill+=uDusk.x*vec3(.006,.081,.049)+uDusk.y*vec3(.096,.083,.121);
    fill*=1.-uDusk.z*vec3(.16,.38,.11);
    // A cool, occluded underside and the warmer grazing sun should not
    // cancel each other on vertical surfaces. Keep colour in the shadow.
    float back=sat(dot(-n,SUN));
    vec3 daylight=vec3(1.26,.987,.787)+uDusk.x*vec3(-.3,.09,.34);
    vec3 light=fill*(.44+.53*sun) + mix(daylight,vec3(.47,.46,.86),uDusk.z)*facing*sun;
    light+=vec3(.164,.050,.039)*sq(back)*sun*(.52+.48*wet);
    // Longer paths through the dye preferentially lose its weaker channels.
    float depth = (.121+.243*wet)*(1.-.71*nv);
    vec3 dye = body*(1.-depth*max(vec3(0.),1.-body));
    vec3 diffuse = dye*light*(1.-.24*grazing*wet);

    // Spread the reflected sources over satin pigment, concentrating their
    // energy into narrow cores only on the freshly flooded parts.
    float focus = .21+.79*wet*wet;
    float line = r.y-.18-.24*sin(3.5*r.x+p.y*.23)-.13*r.z;
    float strip = dot(r,vec3(.41,.58,.702))-.83;
    float soft = .31*exp(-sq(line)*44.)+.55*exp(-sq(strip)*192.);
    float core = exp(-sq(line)*1710.*focus)+1.31*exp(-sq(strip)*2750.*focus);
    core += .62*exp(-sq(r.y+.32+.19*r.z)*380.*focus);
    vec3 pearl = 1.+(.08+.21*grazing)*cos(vec3(0.,2.,4.)+nv*8.3+film*4.5);
    vec3 env = mix(vec3(.071,.036,.158),horizon(r),smoothstep(-.32,.36,r.y));
    vec3 reflection = (env*(.027+.41*grazing)+soft*(.089+.58*grazing))*pearl;
    reflection += vec3(.87,.93,1.)*core*sqrt(focus)*(.096+.65*grazing);
    reflection *= .57+.43*sun;
    float solar = sat(dot(r,SUN));
    float key = sat(dot(r,KEY));
    vec3 hot = vec3(1.,.66,.372)*(4.62*exp((solar-1.)*387.*focus)+.29*exp((solar-1.)*45.));
    hot += vec3(1.,.842,.735)*2.62*exp((key-1.)*248.*focus);
    return diffuse + gloss*(reflection+hot*focus*sun);
}
vec3 varnish(vec3 body, vec3 n, vec3 v, vec3 p, float gloss, float film) {
    return litVarnish(body,n,v,p,gloss,film,1.);
}

// Pockets trapped just below the clear skin. Their corneal edge is brighter on
// the sunward side. Subpixel pockets fade rather than turning into white noise.
float flecks(vec2 domain, float wet) {
    vec2 cell = floor(domain);
    vec4 seed = textureLod(uNoise,(cell+.5)/256.,0.);
    vec2 p = fract(domain)-.5-(seed.xy-.5)*.49;
    float radius = .036+.109*seed.w*seed.w;
    float aa = max(length(fwidth(domain))*.48,.001);
    float d = length(p);
    float edge = 1.-smoothstep(.0,.014+aa,abs(d-radius));
    float glint = 1.-smoothstep(.0,.42*radius+aa,length(p-vec2(-.37,.49)*radius));
    float mask = smoothstep(.84-.32*wet,.9,seed.z)*(1.-smoothstep(.49,1.6,aa/radius));
    return mask*(edge*(.15+.11*p.y/radius)+.91*glint);
}
// Apply a height gradient in the local tangent plane, independent of UV density.
vec3 surfaceSlope(vec3 p, vec3 n, float h) {
    vec3 dx = dFdx(p), dy = dFdy(p);
    vec3 a = cross(dy,n), b = cross(n,dx);
    float det = dot(dx,a);
    return (a*dFdx(h)+b*dFdy(h)) * sign(det)/max(abs(det),1.e-9);
}
vec3 relief(vec3 p, vec3 n, float h) {
    vec3 grad = surfaceSlope(p,n,h);
    return normalize(n - grad*inversesqrt(1.+dot(grad,grad)*2.));
}
// Long ridges run along a dye contour. Differentiate the phase, not the
// narrow bright threads; suppress slopes too fine to resolve in motion.
vec3 striae(vec3 p, vec3 n, float phase) {
    vec3 g = surfaceSlope(p,n,phase);
    float resolved = 1.-smoothstep(.62,2.1,fwidth(phase));
    return g*(resolved*cos(phase)*inversesqrt(441.+dot(g,g)));
}
