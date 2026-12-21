uniform mat4 uWorld, uInverseProjection;
uniform float uTime;
uniform bool uStudio;

// Metres, linear light. Amber drops out fastest; much of the suspended
// pearlescent blue is scattered rather than lost to absorption.
const vec3 opalScatter=vec3(.026,.042,.055);
const vec3 opalExtinction=opalScatter+vec3(.104,.029,.019);
const vec3 opalKey=normalize(vec3(-.224,.738,-.637));

// Distance from a submerged point to the illuminated skin, along the
// refracted key direction. The bath is a unit sphere in scaled coordinates.
float bathLightPath(vec3 p,vec3 scale,vec3 beam,float invA) {
    vec3 q=p*scale;
    float b=dot(q,beam)*invA;
    return max(0.,sqrt(max(0.,b*b+(1.-dot(q,q))*invA))-b);
}

vec3 bathSource(vec3 p,vec3 scale,vec3 beam,float invA,float phase) {
    float path=bathLightPath(p,scale,beam,invA);
    vec2 q=p.xz+opalKey.xz*path;
    // The rear and side apertures admit shafts through the folded mineral.
    float slit=q.x+.44*q.y+.28*sin(1.63*q.y+.42*uTime);
    float shaft=exp(-1.42*slit*slit)+.59*exp(-4.1*(slit+2.4)*(slit+2.4));
    float ripples=.86+.14*sin(7.2*slit+.51*q.y+uTime);
    vec3 key=vec3(1.13,.72,.37)*phase*(.11+.68*shaft*ripples);
    vec3 sky=vec3(.029,.26,.44)*(.84+.056*p.y);
    return sky+key*exp(-opalExtinction*path);
}

// Geometric focus of a shallow refracting wave. Each directional wave
// contributes a rank-one Hessian. Narrow folds occur where the projected
// area of a surface element approaches zero; soften that finite-source peak.
float bathFocus(vec2 q,float path) {
    q+=.32*sin(q.yx*1.24+vec2(.45,-.39)*uTime);
    vec3 waves=sin(vec3(3.45*q.x+1.13*q.y,3.81*q.y-1.54*q.x,2.37*q.x-3.53*q.y)
                   +vec3(-.92,.73,.54)*uTime);
    vec3 h=waves*vec3(.066,.054,.04)*(.265*min(path,5.));
    float xx=1.+dot(h,vec3(11.90,2.37,5.62));
    float yy=1.+dot(h,vec3(1.28,14.52,12.46));
    float xy=dot(h,vec3(3.90,-5.87,-8.37));
    float area=xx*yy-xy*xy;
    return 1./(1.+51.*area*area);
}

vec3 immerse(vec3 color,vec2 uv,float depth) {
    if (uStudio || uBath.w<=0.) return color;
    vec4 eye=uInverseProjection*vec4(uv*2.-1.,depth*2.-1.,1.);
    vec3 ray=mat3(uWorld)*(eye.xyz/eye.w);
    float hit=length(ray);
    vec3 dir=ray/max(hit,.0001);
    vec3 origin=uWorld[3].xyz-bathCenter-vec3(uBath.x,0.,uBath.z);
    vec3 scale=1./bathRadii(), d=dir*scale, o=origin*scale;
    float a=dot(d,d), b=dot(o,d), c=dot(o,o)-1.;
    float disc=b*b-a*c;
    if (disc<=0.) return color;
    float root=sqrt(disc);
    float enter=max(0.,(-b-root)/a), leave=(root-b)/a;
    float distanceInBath=min(leave,hit)-enter;
    if (distanceInBath<=0.) return color;

    // Henyey-Greenstein relative to isotropic light, g=.44. Integrate two
    // constant-source segments in order, including extinction toward the sun
    // as well as toward the eye. Rays can enter AND exit ahead of the camera.
    float divisor=1.1936-.88*dot(dir,opalKey);
    float phase=.8064*inversesqrt(divisor)/divisor;
    vec3 beam=opalKey*scale;
    float invA=1./dot(beam,beam);
    vec3 start=origin+dir*enter;
    vec3 stepRay=dir*distanceInBath;
    vec3 nearLight=bathSource(start+.25*stepRay,scale,beam,invA,phase);
    vec3 farLight=bathSource(start+.75*stepRay,scale,beam,invA,phase);
    vec3 transmission=exp(-opalExtinction*(.5*distanceInBath));
    vec3 scatter=(1.-transmission)*(nearLight+transmission*farLight)*opalScatter/opalExtinction;
    vec3 bed=color;
    if (hit<leave) {
        vec3 p=start+stepRay;
        float path=bathLightPath(p,scale,beam,invA);
        float focus=bathFocus(p.xz+opalKey.xz*path,path)*smoothstep(0.,.21,leave-hit);
        vec3 light=vec3(.66,1.36,1.48)*exp(-opalExtinction*path);
        bed+=light*focus*(.19+.49*color)*smoothstep(.02,.38,distanceInBath);
    }
    return mix(color,bed*transmission*transmission+scatter,uBath.w);
}
