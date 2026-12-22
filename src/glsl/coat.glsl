// RGBA32UI is renderable on every WebGL2 device. Keep linear float bits,
// including the fractional colour of four bed samples, without a CPU read.
uniform highp usampler2D uCoats;
vec3 coatInk(int slot) {
    return uintBitsToFloat(texelFetch(uCoats,ivec2(slot,0),0).rgb);
}

#ifdef PICKUPS
uniform sampler2D uSwatch;
uniform int uPickupCount;
uniform vec3 uPickup[PICKUPS]; // animal slot, swatch index (-1 for pools), carry-over
uniform vec3 uPool[PICKUPS];
layout(location=0) out highp uvec4 pigment;

void main() {
    int slot=int(gl_FragCoord.x);
    vec3 c=coatInk(slot);
    for (int i=0;i<uPickupCount;i++) {
        vec3 pick=uPickup[i];
        if (int(pick.x)!=slot) continue;
        vec3 fresh=uPool[i];
        if (pick.y>=0.) {
            ivec2 p=ivec2(2*int(pick.y),0);
            fresh=.25*(texelFetch(uSwatch,p,0).rgb+texelFetch(uSwatch,p+ivec2(1,0),0).rgb+
                       texelFetch(uSwatch,p+ivec2(0,1),0).rgb+texelFetch(uSwatch,p+ivec2(1,1),0).rgb);
        }
        c=mix(fresh,c,pick.z);
    }
    pigment=floatBitsToUint(vec4(c,1.));
}
#endif
