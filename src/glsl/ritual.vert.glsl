uniform float uAge, uPassage, uRadius;
uniform vec3 uWalker;
attribute vec4 aSeed;
varying vec2 vBrush;
varying vec3 vDye;
varying float vLight;
#ifdef RIBBONS
varying float vAltitude;
#else
varying vec3 vDust;
#endif

const float TAU=6.2831853;
// The terrace shader wets each metre in .297 s. A flower of eight currents
// runs along that moving front, then hooks back over the sprouting rim.
const float WET=.297;

vec3 polar(float r,float a,float h) {
    return vec3(r*cos(a),h,r*sin(a));
}
float arm(float i) {
    return TAU*mod(i,float(STROKES))/float(STROKES);
}
float turn(float x,float a) {
    return a+1.91*x+.26*sin(5.7*x+3.*a);
}
vec3 pigment(float a,float shade) {
    vec3 mint=mix(vec3(.025,.53,.52),vec3(.51,1.56,.84),shade);
    vec3 berry=mix(vec3(.37,.021,.26),vec3(1.61,.135,.35),shade);
    vec3 honey=mix(vec3(.92,.23,.026),vec3(1.86,1.17,.18),shade);
    vec3 dye=mix(berry,mint,smoothstep(-.47,.49,cos(3.*a-.25)));
    return mix(dye,honey,smoothstep(.14,.86,sin(2.*a+.63)));
}

#ifdef RIBBONS
// Sample a short history of the tip rather than rotating a finished spiral.
// A fresh set opens downward at the destination, in the same sense of spin.
vec3 stroke(float a,float tail) {
    if (uPassage<0.) {
        float age=uAge-tail*(.55+.21*aSeed.y)-.09*aSeed.x;
        float x=clamp(age/(WET*uRadius),0.,1.);
        float roll=smoothstep(1.16,1.94,age);
        float curl=turn(x,a)+roll*(.56+.45*aSeed.x);
        float rise=sin(3.14159*x)*(.34+.57*aSeed.y)+.54*roll*(1.-roll)*4.;
        return polar(uRadius*x-.44*roll,curl,.105+rise+.14*x*sin(10.*x+a));
    }
    bool away=uPassage<.5;
    float age=(away ? uPassage : uPassage-.5)*2.;
    float t=clamp(age-.54*tail-.095*aSeed.x,0.,1.);
    float a0=a+(away ? 0. : 1.26);
    float curl=a0+t*(8.4+1.5*aSeed.z)+.18*sin(12.*t+a);
    float r=away ? 1.82-1.54*smoothstep(0.,.77,t) : .28+2.97*smoothstep(.13,.94,t);
    r+=.12*sin(9.*t+a)+.23*aSeed.x;
    float y=away ? .1+2.81*t*t : .1+2.54*(1.-t)*(1.-t);
    return polar(r,curl,y+.29*t+.22*sin(8.*t+2.*a)+.23*aSeed.y);
}
void main() {
    float a=arm(float(gl_InstanceID));
    float tail=1.-uv.x;
    vec3 p=stroke(a,tail);
    vec4 eye=modelViewMatrix*vec4(p,1.);
    // Project the tangent before extruding; the edge stays lit from above
    // and from ground level, even where the curve points along the lens.
    vec3 d=mat3(modelViewMatrix)*(stroke(a,tail-.004)-p);
    vec2 tangent=d.xy*(-eye.z)+eye.xy*d.z;
    vec2 edge=vec2(-tangent.y,tangent.x)*inversesqrt(max(1.e-10,dot(tangent,tangent)));
    float taper=smoothstep(0.,.39,uv.x)*(1.-smoothstep(.74,1.,uv.x));
    bool garden=uPassage<0.;
    float t=garden ? uAge : 2.*min(uPassage,1.-uPassage);
    float width=(.047+.065*aSeed.w)*(garden ? 1. : 1.38)*taper;
    float flutter=.77+.23*sin(12.*uv.x+5.*t+a);
    eye.xy+=edge*position.y*width*flutter;
    vBrush=vec2(uv.x,position.y);
    vAltitude=p.y+modelMatrix[3].y;
    vDye=pigment(a,.8);
    vLight=smoothstep(.015,.19,t)*smoothstep(.47,1.7,-eye.z);
    if (garden) vLight*=1.-smoothstep(1.42,2.31,uAge+.21*uv.x);
    gl_Position=projectionMatrix*eye;
}
#else
void main() {
    bool mist=gl_InstanceID<BILLOWS;
    float i=float(gl_InstanceID);
    float a=arm(i);
    float t, scale, fade;
    vec3 p;
    if (uPassage<0.) {
        // Emit on the moving clay edge. Large lobes roll up, smaller gold
        // seeds are thrown a little farther before settling under gravity.
        float x=.012+.978*aSeed.x;
        float delay=WET*uRadius*x+.11*(aSeed.y-.5);
        float life=mist ? 1.12+.57*aSeed.z : .72+.91*aSeed.z;
        t=clamp((uAge-delay)/life,0.,1.);
        float angle=turn(x,a)+(.63+.47*aSeed.z)*t+(.21+.33*t)*(aSeed.w-.5);
        float roll=TAU*t+3.*aSeed.y;
        float r=uRadius*x+(.26+.9*aSeed.w)*t+.29*sin(roll)*t;
        float h=.06+(mist ? t*(.6+1.31*aSeed.w)+.28*t*sin(roll) : (3.+5.7*aSeed.y)*t*(1.-t));
        p=polar(r,angle,h);
        scale=mist ? (.53+.66*aSeed.y)*(.34+1.02*t) : .011+.034*aSeed.w*aSeed.w;
        fade=smoothstep(0.,.105,t)*(1.-smoothstep(mist ? .37 : .69,1.,t));
        // Leave a window around the walker, even when a puff goes between
        // the camera and their face. Keep the edges of the plot much denser.
        vec3 center=(modelViewMatrix*vec4(p,1.)-viewMatrix*vec4(uWalker+vec3(0.,.69,0.),1.)).xyz;
        if (mist) fade*=mix(.26,1.,smoothstep(.42,1.34,length(center.xy)));
    } else {
        bool away=uPassage<.5;
        float phase=2.*(away ? uPassage : uPassage-.5);
        float delay=.49*aSeed.x;
        t=clamp((phase-delay)/(1.-delay),0.,1.);
        float spin=a+8.1*t+1.82*aSeed.y+(away ? 0. : 1.26);
        float r=away ? .28+(1.-t)*(1.22+.94*aSeed.w) : .26+(1.21+2.12*aSeed.w)*t;
        float y=away ? .09+(.89+2.43*aSeed.z)*t : .1+(1.-t)*(1.4+1.59*aSeed.z+2.24*t);
        p=polar(r+.18*sin(9.*t+a),spin,y);
        scale=mist ? (.19+.43*aSeed.y)*(.61+.69*t) : .009+.034*aSeed.z*aSeed.z;
        fade=smoothstep(0.,.16,t)*(1.-smoothstep(mist ? .5 : .74,1.,t));
        if (mist) fade*=.73;
    }
    vec4 eye=modelViewMatrix*vec4(p,1.);
    vLight=fade*smoothstep(.62,1.95,-eye.z);
    vDye=pigment(a,.16+.84*aSeed.z);
    vDust=vec3(mist ? 1. : 0.,aSeed.w*83.,t);
    vBrush=position.xy;
    float angle=aSeed.y*TAU+t*(2.4+3.*aSeed.w);
    vec2 basis=vec2(cos(angle),sin(angle));
    vec2 size=mist ? vec2(1.,1.21) : vec2(.51,1.32+1.38*aSeed.y);
    if (vLight<=0.) scale=0.;
    eye.xy+=mat2(basis,vec2(-basis.y,basis.x))*(position.xy*size)*scale;
    gl_Position=projectionMatrix*eye;
}
#endif
