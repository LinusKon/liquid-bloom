uniform sampler2D uNoise;
uniform mat4 uEyeWorld, uProjectionInv;
uniform float uStyle;
uniform vec3 uSpill; // coat slot, reflection amount, animal scale
varying vec2 vUv;

// A soft infinity cove. Derive the ground intersection from the real orbit,
// so the penumbra stays put when the viewer looks behind the animal.
void main() {
    vec4 projected=uProjectionInv*vec4(vUv*2.-1.,1.,1.);
    vec3 dir=mat3(uEyeWorld)*normalize(projected.xyz);
    vec3 eye=uEyeWorld[3].xyz;
    vec2 p=eye.xz+dir.xz*(eye.y/max(.0001,-dir.y));
    float ring=dot(p,p);
    float floorMask=dir.y<-.001 ? exp(-.052*ring) : 0.;
    vec3 cold=vec3(.021,.066,.108), aqua=vec3(.123,.298,.344);
    float hue=.5+.5*sin(uStyle*2.84);
    cold=mix(cold,vec3(.053,.046,.14),hue);
    aqua=mix(aqua,vec3(.216,.201,.419),hue);
    vec3 air=mix(cold,aqua,.14+.86*exp(-2.6*dot(vUv-.39,vUv-.39)));
    vec3 dust=texture(uNoise,vec2(vUv.x*2.,vUv.y)).rgb-.5;
    vec2 soft=texture(uNoise,vUv*.043).xy-.5;
    air*=1.+.077*soft.x+.035*soft.y+.041*dust.x;
    vec3 floorTone=mix(aqua,vec3(.42,.489,.445),.32+.31*tanh(-p.x*.84));
    vec2 under=p/uSpill.z;
    vec2 shadow=(under-vec2(.14,.27))*vec2(.83,.67);
    float occlusion=1.-.5*exp(-1.68*dot(shadow,shadow))-.422*exp(-3.18*dot(under,under));
    vec2 bounce=abs(under)-vec2(.25,.33);
    if (uSpill.y>0.) floorTone+=coatInk(int(uSpill.x))*uSpill.y*exp(-11.*dot(bounce,bounce));
    vec3 color=mix(air,floorTone*(1.+.116*dust.y)*occlusion,floorMask);
    gl_FragColor=vec4(color,1.);
}
