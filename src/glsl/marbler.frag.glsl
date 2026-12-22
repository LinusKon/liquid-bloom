uniform sampler2D uSurroundings;
varying vec3 vPos;
varying vec3 vNormal;
varying vec3 vRest;
varying float vPart;
varying vec2 vExpression;

void main() {
    vec3 v = normalize(cameraPosition-vPos);
    vec3 n = normalize(vNormal);
    vec3 p = vRest;
    float t = uTime;

    // Pull the pour down through two counter-rotating eddies. Rest-space
    // coordinates keep the same pool of ink on a moving cheek or ankle.
    vec2 q = 4.*vec2(p.x+.21*p.z,p.y-.16*p.z);
    q.x += .22*sin(q.y*1.63+t*.87)+.12*sin(t*.49-q.y*2.3);
    q = twist(q,vec2(.31*sin(t*.58),4.33+.21*cos(t*.67)),3.6+1.24*sin(t*.71));
    q = twist(q,vec2(-.17+.2*cos(t*.78),2.14+.23*sin(t*.85)),-3.28+1.06*cos(t*.91));
    q.y += t*.54;
    vec4 curl = n4(q*1.63);
    q += .25*curl.xy+.064*n4(q*4.13+curl.zw).zw;
    float flow = q.x*.413+.12*sin(1.82*q.y+q.x)+.022*sin(6.2*q.y-3.4*q.x);
    // A raised meniscus catches the light just inside the white pour. The
    // two thin counterflows resolve to coverage before a fast turn can alias.
    float width = fwidth(flow);
    float aa = max(.008,.55*width);
    float edge = abs(fract(flow+.51)-.5)-.228;
    float resolved = 1.-smoothstep(.14,.49,width);
    float milk = mix(.456,1.-smoothstep(-aa,aa,edge),resolved);
    float rim = thread(flow-.262,.012+.006*cos(q.y*2.75));
    float vein = thread(flow-.169-.012*curl.z,.011);
    float meniscus = exp(-sq((edge+.014)/.047));
    float bead = meniscus*(1.-smoothstep(.038,.18,width));
    milk = mix(milk,1.,.91*rim)*(1.-.87*vein);

    // A pool under the brow is always dark, whatever passes over the crown.
    vec2 face = vec2(p.x,(p.y-1.045)*1.42);
    float mask = length(face)-.237+.021*cos(19.*p.x)*face.y*4.+.009*curl.x;
    float front = step(.5,vPart)*step(vPart,1.5)*smoothstep(.12,.21,-p.z);
    float lip = 1.-smoothstep(.0,.019,abs(mask));
    float pool = front*(1.-smoothstep(-.006,.018,mask));
    milk = mix(milk,lip*.09,pool);
    vec3 base = mix(vec3(.004,.005,.009),vec3(1.015,1.,.975),milk);
    base *= 1.+.16*curl.z+.105*bead;
    float sun = sunlit(vPos,n);
    // Differentiate the unfiltered height, then suppress its slope. Taking
    // a derivative of the coverage mask would require second derivatives.
    float ripple = .0036*sin(flow*TAU)+.0013*sin(q.y*4.14-q.x)+.0026*meniscus;
    vec3 slope = surfaceSlope(vPos,n,ripple*(1.-pool)+front*.0021*lip);
    n = normalize(n-slope*(resolved*inversesqrt(1.+2.*dot(slope,slope))));
    float satin = 0.;
    if (uMirror<.5) {
        // Pull the satin fibres along the contour, not around the camera.
        // One slope supplies the fine ridges and a broad anisotropic lobe.
        float comb = flow*37.+.66*curl.y;
        vec3 g = surfaceSlope(vPos,n,comb);
        vec3 across = g*inversesqrt(400.+dot(g,g));
        float fine = 1.-smoothstep(.63,2.18,fwidth(comb));
        vec3 tangent = cross(n,across);
        vec3 h = SUN+v;
        float along = dot(tangent,h);
        satin = exp(-17.*along*along/max(.04,dot(h,h)))*dot(tangent,tangent)*resolved;
        n = normalize(n-across*(.029+.026*milk)*fine*cos(comb)*(1.-pool));
    }
    // The collar and overlapping layers cut the skylight; a little warm
    // scatter remains in the milk while the black ink reflects a sharper sky.
    float collar = 1.-.43*exp(-sq((p.y-.835)*13.));
    float hem = step(1.5,vPart)*step(vPart,2.5)*smoothstep(.16,.4,p.y);
    float occlusion = collar*(1.-.39*hem)*(.57+.43*smoothstep(-.02,.24,p.y));
    float gloss = (1.09-.42*milk+.17*bead)*(1.-.86*pool);
    vec3 color = litVarnish(base,n,v,vPos,gloss,flow,.36+.64*sun);
    // A sky-facing milk rim keeps the black-and-white silhouette legible
    // against both a covered grove and the bright spillway.
    float skylight=.5+.5*n.y;
    color += base*(.171+.142*skylight+.13*milk*(1.-sun))+.12*rim*(1.-pool);

    // Use the pool's blurred reflection as a local light probe. Wrap its
    // visible hemisphere around the lacquer, not around the diffuse pigment.
    vec3 r = reflect(-v,n);
    float nv = sat(dot(n,v));
    float warm = smoothstep(-.58,.58,r.x+.3*r.y+.52*(uWeather.x-uWeather.y));
    vec3 glint = mix(vec3(.045,.55,1.),vec3(1.,.32,.115),warm);
    if (uMirror<.5) {
        vec3 ray = mat3(viewMatrix)*vec3(r.x,-r.y,r.z);
        // Fade into world light behind the probe, rather than folding the
        // same image back over the cheek. A broad mip softens camera turns.
        vec2 uv = vec2(.5,.5)+ray.xy*vec2(.46,-.46);
        float visible = 1.-smoothstep(-.47,.23,ray.z);
        vec3 probe = textureLod(uSurroundings,uv,3.35+1.15*(1.-visible)+.58*milk).rgb;
        float peak = max(probe.r,max(probe.g,probe.b));
        vec3 tint = probe/(.35+peak);
        glint = mix(glint,tint,.83*visible);
    }
    float grazing = 1.-nv;
    float fresnel = .038+.962*sq(sq(grazing))*grazing;
    float lipLight = exp(-sq((nv-.32-.076*r.y-.051*curl.y)*8.4));
    float ribbon = exp(-sq((r.y-.24*r.x+.07*sin(t*.84+p.y*5.))*7.6));
    float reflected = (.54*fresnel+.24*lipLight+.25*ribbon*(.26+grazing))*(1.-.91*pool);
    color = mix(color,glint,reflected*(1.-.72*milk));
    float veil = satin*milk*(.092+.31*grazing)*(.29+.71*sun)*(.54+.46*dot(n,SUN));
    color += vec3(1.,.89,.77)*veil+glint*(.22*bead+.14*rim)*(.21+grazing)*(1.-pool);
    color += (.24+.37*milk)*lipLight*vec3(.267,.279,.405)*skylight*(1.-pool);
    color *= occlusion;

    float blink = smoothstep(.993,1.,cos(t*1.37+.57*sin(t*1.81)));
    // Track the lift and briefly smile with the eyes on the downbeat.
    blink = max(blink,.87*smoothstep(.39,.85,vExpression.y));
    vec2 eye = vec2(abs(p.x-.008*sin(t*1.1))-.106,p.y-1.05);
    eye.y -= .018*vExpression.x+blink*(.009-12.*eye.x*eye.x);
    float d = length(eye/vec2(.027,.061-.055*blink));
    float eyeAA = max(.026,.55*fwidth(d));
    float light = 1.-smoothstep(1.-eyeAA,1.+eyeAA,d);
    color += pool*vec3(1.06,1.03,.98)*(1.53*light+.23*exp(-.68*d*d));
    if (uMirror>.5 && vPos.y<uLevel-.05) discard;
    // Mark the player in the HDR pass so camera streaks skip the silhouette.
    gl_FragColor = vec4(color,uMirror);
}
