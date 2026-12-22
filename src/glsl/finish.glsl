uniform sampler2D uScene, uGlow, uDepth;
uniform mat4 uPrevious;
uniform float uShutter;
uniform bool uLight;
uniform vec3 uDusk;
uniform vec2 uPixel;
varying vec2 vUv;

float luma(vec3 c) { return dot(c,vec3(.24,.66,.10)); }
vec3 exposed(vec3 x) {
    vec3 c = pow(max(vec3(0.),1.055*x-.055*luma(x)),vec3(1.19));
    float hi = max(c.r,max(c.g,c.b));
    if (hi < .71) return c;
    float cap = 1.-.29*.29/(hi-.42);
    float white = .063*max(0.,hi-1.);
    return mix(c*(cap/hi),vec3(cap),white/(1.+white));
}
// Integrate scene-linear colour along the actual screen motion of the surface.
// The character moves with the camera, so its opaque pass writes a zero mask
// in the otherwise unused alpha channel. No history colours or ghost trails.
vec3 shutter(vec2 uv, vec3 base, float z) {
    vec4 old = uPrevious*vec4(vec3(uv,z)*2.-1.,1.);
    if (old.w<=.001 || z>=1.) return base;
    vec2 path = (.5*old.xy/old.w+.5-uv)*uShutter;
    path *= .37+.81*smoothstep(.117,.56,length(uv-.5));
    float span = length(path/uPixel);
    if (span<1.18) return base;
    // Keep adjacent samples less than two pixels apart even on the light
    // tier. Shorten the shutter at speed rather than leaving ghost edges.
    float sweep=min(span,uLight ? 10.8 : 16.);
    path*=sweep/span;
    int taps=int(ceil(sweep*.25));
    float spacing=.48/float(taps);
    vec3 sum = base*1.24;
    float weight = 1.24;
    float tolerance = 1.-z+.00042;
    // Opposite samples share their shutter weight, not the depth test.
    for (int i=1;i<=taps;++i) {
        float a = float(i)*spacing;
        vec2 offset = path*a;
        vec4 before = textureLod(uScene,uv-offset,0.);
        vec4 after = textureLod(uScene,uv+offset,0.);
        vec2 depth = vec2(textureLod(uDepth,uv-offset,0.).r,textureLod(uDepth,uv+offset,0.).r);
        vec2 w = (1.-a*a*2.05)*vec2(before.a,after.a)*(1.-smoothstep(.07,.29,abs(depth-z)/tolerance));
        sum += w.x*before.rgb+w.y*after.rgb;
        weight += w.x+w.y;
    }
    return mix(base,sum/weight,smoothstep(1.18,2.85,span));
}

// Inverse depth is affine on a plane. Opposite samples cancel on a sloping
// floor; a short step towards the viewer on just one side marks a crease.
// Reject silhouettes whose two surfaces are far apart in metres.
float contactShade(vec2 uv,float depth,float inv,vec2 axis) {
    vec2 radius=clamp(.076*inv,.0037,.021)*vec2(uPixel.x/uPixel.y,1.);
    vec2 a=radius*axis, b=radius*vec2(-axis.y,axis.x);
    vec4 tap=vec4(textureLod(uDepth,uv+a,0.).r,textureLod(uDepth,uv-a,0.).r,
                  textureLod(uDepth,uv+b,0.).r,textureLod(uDepth,uv-b,0.).r);
    vec4 delta=(tap-depth)*(2.*uInverseProjection[2][3]/(inv*inv));
    vec4 falloff=1.-smoothstep(.28,.91,abs(delta));
    vec4 shade=clamp(delta*6.4,-1.,1.)*falloff;
    vec2 pair=max(vec2(0.),shade.xz+shade.yw-.055);
    return min(.47,.207*(pair.x+pair.y));
}

void main() {
    vec2 uv = vUv;
    vec4 scene = texture(uScene,uv);
    vec3 base = scene.rgb;
    // Only soften steep local contrast across a silhouette, not along a filament.
    vec2 p = uPixel*.63;
    vec3 l = texture(uScene,uv-vec2(p.x,0.)).rgb;
    vec3 r = texture(uScene,uv+vec2(p.x,0.)).rgb;
    vec3 t = texture(uScene,uv-vec2(0.,p.y)).rgb;
    vec3 b = texture(uScene,uv+vec2(0.,p.y)).rgb;
    float dx = abs(luma(l-r)), dy = abs(luma(t-b));
    vec3 aa = mix(l+r,t+b,dx/(dx+dy+.0001))*.5;
    base = mix(base,aa,.49*smoothstep(.14,.73,max(dx,dy)));
    float depth=textureLod(uDepth,uv,0.).r;
    float inv=uInverseProjection[2][3]*(depth*2.-1.)+uInverseProjection[3][3];
    if (!uLight && !uStudio && inv>.035) {
        float ao=contactShade(uv,depth,inv,vec2(.95,.31));
        if (inv>.067) {
            float foot=contactShade(uv,depth,inv,vec2(-.923,1.92));
            ao+=foot*(1.-ao)*.45*smoothstep(.067,.119,inv);
        }
        base*=1.-ao*vec3(1.,.952,.764)*smoothstep(.035,.063,inv);
    }
    if (uShutter>0. && scene.a>.5) base=shutter(uv,base,depth);
    base=immerse(base,uv,depth);
    vec4 light = texture(uGlow,uv);
    float beam=light.a-.5;
    vec3 shaft=vec3(1.,.566,.254)+uDusk.x*vec3(-.44,.32,.64)+uDusk.y*vec3(-.07,.19,.17)+uDusk.z*vec3(-.61,-.1,.73);
    // Scattering belongs in front of the surface, before exposure, not in
    // the bloom threshold. Blocked rays retain cool, legible shadow detail.
    base*=1.+vec3(.74,.60,.43)*min(0.,beam);
    float scatter=(1.12-.59*uDusk.z)*(1.-smoothstep(.29,1.38,luma(base)));
    base+=shaft*max(beam,0.)*scatter*(1.-.52*smoothstep(.087,.239,inv));
    vec2 d = uv-.5;
    vec3 c = exposed((base+.117*light.rgb)*(.976-.388*dot(d,d)));
    c = mix(12.92*c,1.055*pow(c,vec3(1./2.4))-.055,step(vec3(.0031308),c));
    float grain = fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))));
    gl_FragColor = vec4(c+(grain-.5)/255.,1.);
}
