uniform sampler2D uSource, uDepth;
uniform highp sampler2DShadow uSunDepth;
uniform mat4 uSunMatrix, uWorld, uInverseProjection;
uniform vec3 SUN;
uniform vec2 uStride;
uniform bool uStudio, uLight;
varying vec2 vUv;

#ifdef EXTRACT
uniform vec2 uMistDrift;
uniform sampler2D uNoise;
// The alpha channel carries a signed lighting change around a neutral .5.
// Blur it over a much smaller radius than the bright colours. A wide bloom
// kernel would wash the shadows of individual branches out of the beams.
float shafts() {
    if (uStudio) return .5;
    float z=textureLod(uDepth,vUv,0.).r;
    vec4 eye=uInverseProjection*vec4(vUv*2.-1.,z*2.-1.,1.);
    vec3 path=mat3(uWorld)*eye.xyz;
    float len=length(path);
    vec3 dir=path/len;
    float mu=dot(dir,SUN);
    // A broad forward scattering lobe plus a little light at right angles.
    float gain=.016+.323*inversesqrt(max(.112,1.39-1.255*mu));
    float metres=min(23.,len/eye.w);
    vec3 origin=(uSunMatrix*uWorld[3]).xyz*.5+.5;
    vec3 line=mat3(uSunMatrix)*(dir*.5);
    // Clip the ray to the two sides of the shadow frustum. Clamping to
    // the last texel would smear a single stem all the way to the horizon.
    vec2 stop=(step(vec2(0.),line.xy)-origin.xy)/(line.xy+mix(vec2(-1.e-8),vec2(1.e-8),step(vec2(0.),line.xy)));
    metres=min(metres,min(stop.x,stop.y));
    if (metres<.08) return .5;
    int samples=uLight ? 9 : 16;
    float ds=metres/float(samples);
    float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))));
    vec3 stride=line*ds;
    vec3 coord=origin+stride*jitter;
    // Project each lit interval down the sun direction into the drifting
    // pollen layer. Long parallel streaks appear where the canopy opens.
    // A completely blocked interval scatters nothing, whatever its density.
    vec2 lean=SUN.xz/SUN.y;
    vec2 fibreStep=(dir.xz-dir.y*lean)*ds;
    vec2 fibre=uWorld[3].xz-uWorld[3].y*lean+uMistDrift+fibreStep*jitter;
    float lit=0., weight=1.;
    // Constant extinction over this short path: the geometric series
    // integrates the interval, not the number of shadow-map taps.
    float atten=exp(-.054*ds);
    for (int i=0;i<samples;++i) {
        float visibility=textureLod(uSunDepth,coord,0.);
        if (!uLight) {
            vec2 veil=textureLod(uNoise,fibre/256.,0.).rg;
            float cloud=smoothstep(.39,.75,veil.r*.81+veil.g*.19);
            visibility*=.44+1.66*cloud;
            fibre+=fibreStep;
        }
        lit+=weight*visibility;
        weight*=atten;
        coord+=stride;
    }
    float energy=(1.-atten)*lit;
    // A sunlit column crossing the view in shadow should remain luminous,
    // even when the last few metres of that ray lie under the canopy.
    return .5+gain*(energy-.46*(1.-weight));
}
vec3 bright(vec2 uv) {
    vec3 c=textureLod(uSource,uv,0.).rgb;
    float peak=max(c.r,max(c.g,c.b));
    return min(c,vec3(3.8))*smoothstep(.95,2.35,peak)*smoothstep(.32,.91,dot(c,vec3(.26,.6,.14)));
}
#endif

void main() {
#ifdef EXTRACT
    vec3 glow=bright(vUv)*.194;
    glow+=(bright(vUv-uStride)+bright(vUv+uStride))*.176;
    glow+=(bright(vUv-2.*uStride)+bright(vUv+2.*uStride))*.130;
    glow+=(bright(vUv-3.35*uStride)+bright(vUv+3.35*uStride))*.097;
    gl_FragColor=vec4(glow,shafts());
#else
    // Paired taps rely on linear interpolation in the quarter-size buffer.
    vec4 mid=textureLod(uSource,vUv,0.);
    vec4 inner=textureLod(uSource,vUv-uStride*1.38,0.)+textureLod(uSource,vUv+uStride*1.38,0.);
    vec3 outer=textureLod(uSource,vUv-uStride*3.33,0.).rgb+textureLod(uSource,vUv+uStride*3.33,0.).rgb;
    vec3 glow=mid.rgb*.19+inner.rgb*.298+outer*.107;
    vec2 axis=vec2(1.1/float(textureSize(uSource,0).x),0.);
    float crossLight=textureLod(uSource,vUv-axis,0.).a+textureLod(uSource,vUv+axis,0.).a;
    float beam=mid.a*.46+inner.a*.102+crossLight*.168;
    if (!uStudio && !uLight) {
        // Compare neighbouring columns across the sun axis. Light can only
        // bloom between real occluders; a clear sky has no such contrast.
        vec3 key=SUN*mat3(uWorld);
        vec2 toSun=key.xy/vec2(uInverseProjection[0][0],uInverseProjection[1][1])+(vUv*2.-1.)*key.z;
        vec2 across=vec2(toSun.y,-toSun.x)*inversesqrt(.011+dot(toSun,toSun));
        vec2 delta=across*vec2(.032,.046);
        float neighbours=textureLod(uSource,vUv+delta,0.).a+textureLod(uSource,vUv-delta,0.).a;
        float contrast=clamp(beam-.5*neighbours,-.065,.139);
        beam+=contrast*1.34*smoothstep(.36,.58,beam)*smoothstep(.0,.8,-key.z);
    }
    gl_FragColor=vec4(glow,beam);
#endif
}
