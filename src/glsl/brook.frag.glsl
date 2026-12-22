uniform sampler2D uReflection;
#ifdef POOL
uniform sampler2D uField, uDye;
uniform float uFieldSpan, uEncoded;
uniform vec2 uFieldCenter;
uniform bool uHasDye;
#endif
uniform vec4 uDrive;
uniform vec2 uRun;
varying vec3 vPos, vNormal;
varying float vFilm;
varying vec4 vDye;
varying vec3 vFlow; // seconds from the spring, across, thickness (a pool: its depth)

void main() {
    vec3 p = vPos;
    if (uMirror>.5 && p.y<uLevel-.05) discard;
    vec3 v = normalize(cameraPosition-p);
    vec3 n = normalize(vNormal);
    if (dot(n,v)<0.) n = -n;
#ifdef POOL
    // Paint that has come to rest folds over itself instead of streaming.
    float depth = vFlow.z;
    vec2 uv=(p.xz-uFieldCenter)/uFieldSpan+.5;
    vec4 stir=textureLod(uField,uv,0.);
    stir.rgb=mix(stir.rgb,(stir.rgb*255.-128.)*vec3(.94,.94,.27)/127.,uEncoded);
    vec2 swash=inkSpace(p.xz)+stir.rg;
    vec2 q=knead(.37*swash+.18*sin(.22*uTime+swash.yx),.092*uTime);
    q = twist(q,vec2(.4,-.3),1.7);
    float head = 0., slug = .5+.5*sin(TAU*.31*q.y-.5*uTime);
    float lane = .62*q.x+.17*sin(2.1*q.y+.3*uTime);
    float shore = 1.-smoothstep(.02,.15,depth);
    float cover = smoothstep(-.015,.045,depth);
#else
    float ahead = uRun.x-vFlow.x;
    if (ahead<=0. || vFlow.x<=uRun.y) discard;
    if (abs(vFlow.y)>1.) {
        // Paint this thick keeps the light off the ground beside it.
        float shade = .66*sq(3.-abs(vFlow.y))*smoothstep(0.,.4,ahead)*smoothstep(0.,1.2,vFlow.x-uRun.y);
        gl_FragColor = vec4(haze(vec3(.012,.008,.022),p,v),shade);
        return;
    }
    // Stay with the paint: every fold here is fixed to the liquid and only
    // stretches where it runs faster.
    float s = vFlow.x-uTime, a = vFlow.y;
    vec2 q = knead(vec2(1.15*a+.7*sin(1.3*s),2.3*s),.17*uTime);
    float head = exp(-9.*ahead*ahead), slug = pow(.5+.5*sin(2.7*s),4.);
    // Drawn out along the current; a knot of eddies now and then folds it.
    float lane = .19*a+.37*q.x+.085*sin(3.7*s+2.6*a)+.06*sin(1.6*q.y);
    // A ragged, thin margin lets the ground show through before it ends.
    float margin = vFilm+.034*n4(vec2(3.1*a,4.6*s)).r+.016*sin(9.*s+3.*a);
    float cover = smoothstep(.003,.052,margin);
    if (cover<=0.) discard;
    float shore = 1.-smoothstep(.02,.115,margin);
    // The thread falling from a pitcher may pass right through the
    // camera. Leave a sightline to the walker, not a vertical blind.
    if (uMirror<.5 && p.y>uWalker.y+.32) {
        vec3 eye=cameraPosition-p, chest=cameraPosition-uWalker-vec3(0.,.8,0.);
        float k=dot(chest,eye)/max(.01,dot(chest,chest));
        if (k>0. && k<.82) {
            cover*=smoothstep(.09+.53*k,.28+.76*k,length(eye-k*chest));
            if (cover<.02) discard;
        }
    }
#endif
    vec4 fine = n4(vec2(17.*lane,2.6*q.y));
    float band = lane+.031*sin(11.*lane+2.3*q.y)+.017*fine.x;
    float fold = 1.7*band+.21*sin(1.7*q.y)+.06*fine.y;
    vec3 body, crest;
    sheen(vDye,body,crest);
    vec3 dye = folded(vDye,fold,band);
    float silk = thread(band*9.+.2*fine.y,.055);
    float wire = thread(band*2.6+.13*q.y,.016+.016*slug);
    dye *= 1.+.24*fine.z+.2*silk;
    dye = mix(dye,crest,.85*wire);
    // A thin rim over a dark contact line, as on any drop that sits on glass.
    dye *= mix(vec3(1.),vec3(.52,.37,.36),shore);
    float cord = sin(TAU*band*3.1+.8*fine.x);
    float ripple = .019*cord+.021*fine.x+.013*sin(TAU*band*7.3);
#ifdef POOL
    // The rim is the colour of the spring. A deeper layer keeps the
    // same dye in shadow so ripples and swimming bellies catch the light.
    dye=mix(.67*dye,.17*dye+.047*body,.26+.74*smoothstep(.01,.27,depth));
    vec4 stain=uHasDye ? textureLod(uDye,uv,0.) : vec4(0.);
    dye=mix(dye,stain.rgb/max(.004,stain.a),stain.a);
    dye+=crest*.33*smoothstep(.02,.37,stir.a)*(.21+silk);
    ripple=.44*ripple+.87*stir.b;
#else
    ripple += .03*slug;
#endif
    vec3 brush = striae(p,n,band*TAU*13.);
    n = normalize(relief(p,n,ripple)-.06*brush);
    float sun = sunlit(p,n);
    float rim = sq(1.-sat(dot(n,v)));
    vec3 color = litVarnish(dye,n,v,p,1.12+.22*slug+.2*head,band,sun);
    // Thick syrup passes its own colour on. The leading bead and the slugs
    // carry more of it, so the way they travel stays legible at a distance.
#ifdef POOL
    color+=dye*(.1+.23*rim)+crest*(.047*wire+.024*silk);
#else
    color += dye*(.3+.3*slug+.45*head+.25*rim)+body*(.05+.1*slug+.2*rim);
    color += crest*(.2*wire+.5*head+.07*silk);
#endif
    float lip = exp(-sq((shore-.36)*4.6));
    color += (.5*crest+.16)*lip*(.08+.4*sun);
    if (uMirror<.5) {
        vec3 window = environmentLobe(uReflection,reflect(-v,n),1.3);
        color += window*(.13+.55*rim);
    }
    color += (.35+.7*sun)*(.4+crest)*flecks(vec2(5.,11.)*q+fine.xy,.5+.4*slug);
    gl_FragColor = vec4(haze(glazeAt(p,color,uDrive),p,v),cover);
}
