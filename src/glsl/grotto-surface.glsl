uniform sampler2D uThrough;
uniform vec2 uPixel;
uniform vec4 uFollower;
uniform float uResMotion;
varying vec3 vPoint, vSurface;
varying vec2 vFocal;
varying float vInside, vCrossing;

void main() {
    vec3 p=vPoint+bathCenter+vec3(uBath.x,0.,uBath.z);
    vec3 v=normalize(cameraPosition-p);
    vec3 n=normalize(vSurface)*(1.-2.*vInside);
    vec2 q=vPoint.xz+vPoint.y*vec2(.42,-.72);
    float t=uTime*.74;
    vec2 a=q+vec2(.46*sin(q.y+t),.33*cos(q.x*1.48-t));
    vec4 film=n4(a*1.3+vec2(.28*t,-.21*t));
    float wave=sin(dot(a,vec2(3.2,1.3))-1.37*t+film.g);
    float comb=sin(dot(a,vec2(-1.33,4.11))+1.13*t+1.62*film.r);
    vec3 gap=p-uWalker-vec3(0.,.91,0.);
    float d=length(gap);
    float weight=smoothstep(.03,.6,length(uFollower.xy));
    float wake=weight*exp(-.79*d*d)*sin(9.3*d-4.24*t);
    float reliefHeight=.022*wave+.014*comb+.009*film.r+.037*wake;
    n=relief(p,n,reliefHeight*(.36+.64*uResMotion));

    // Resolve one interface, leaving the opaque scene depth intact. The
    // exit angle opens a real Snell window when looking up from inside.
    float nv=sat(dot(n,v));
    float ratio=mix(1./1.36,1.36,vInside);
    float critical=1.-ratio*ratio*(1.-nv*nv);
    float tir=1.-smoothstep(-.045,.105,critical);
    vec3 bent=refract(-v,n,ratio);
    vec2 screen=gl_FragCoord.xy*uPixel;
    vec2 bend=(mat3(viewMatrix)*(bent+v)).xy;
    vec2 shift=bend*vec2(uPixel.x/uPixel.y,1.)*(.041+.033*uResMotion)*(1.-tir);
    vec2 edge=min(screen,1.-screen);
    shift*=smoothstep(.0,.063,min(edge.x,edge.y));
    vec4 clear=texture(uThrough,screen);
    vec4 through=texture(uThrough,clamp(screen+shift,.001,.999));
    // The figure writes zero alpha for the shutter pass. Do not refract a
    // second silhouette into the water, or paint out the one being followed.
    float guard=smoothstep(.03,.86,min(through.a,clear.a));
    vec3 glass=mix(clear.rgb,through.rgb,guard);
    vec3 ray=reflect(-v,n);
    float stripe=ray.y-.17-.38*sin(3.9*ray.x+.76*ray.z+film.y*.28);
    float arcs=exp(-220.*sq(stripe))+.61*exp(-96.*sq(stripe+.33));
    vec3 fire=.74+.45*cos(vec3(.4,2.2,4.2)+8.4*nv+2.9*film.x+.82*wave+.64*comb);
    vec3 amber=vec3(1.53,.47,.13), cyan=vec3(.048,.86,1.23);
    vec3 light=mix(amber,cyan,smoothstep(-.64,.46,ray.x+.3*ray.z));
    vec3 reflected=mix(.54*horizon(ray),light*(.27+.26*ray.y),.54+.38*vInside);
    reflected+=light*arcs*.53+vec3(2.4,1.6,.84)*exp((sat(dot(ray,SUN))-1.)*314.);
    // Beyond the Snell window the ceiling reflects the cave, not open sky.
    // Project a short reflected path into the resolved room. Where it leaves
    // the frame, retain the broad transmitted lobe of the rough resin.
    if (vInside>.5) {
        vec3 bounce=p-cameraPosition+ray*min(2.8,.33*distance(cameraPosition,p));
        vec3 view=mat3(viewMatrix)*bounce;
        vec2 uv=.5+.5*vFocal*view.xy/max(.01,-view.z);
        vec2 border=min(uv,1.-uv);
        vec4 room=textureLod(uThrough,clamp(uv,.001,.999),0.);
        float coverage=smoothstep(.0,.1,min(border.x,border.y))*room.a;
        vec3 interior=mix(glass,room.rgb,.69*coverage);
        reflected=mix(interior,reflected,.17+.11*arcs);
    }
    float fresnel=.026+.88*pow(1.-nv,5.);
    vec3 color=mix(glass,reflected*mix(fire,vec3(1.),.57*vInside),mix(fresnel,.94,tir));
    float rim=1.-smoothstep(.01,.14,abs(p.y-3.04+.035*wave));
    float vein=thread(.42*q.y+.163*comb+.061*wave+film.g-.23*t,.009);
    color+=(.018+.21*rim+.18*arcs+.21*abs(wake)+.063*vein)*fire*light;
    color+=vec3(.56,1.2,1.48)*flecks(a*6.+film.xy-.14*t,1.);
    float amount=uBath.w*vCrossing*mix(.22,1.,clear.a);
    gl_FragColor=vec4(mix(clear.rgb,color,amount),clear.a);
}
