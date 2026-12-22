uniform sampler2D uField;
uniform float uFieldSpan, uEncoded;
uniform vec2 uFieldCenter, uRun;
attribute vec4 flow; // seconds from the spring, across, thickness, share on open ground
attribute vec4 dye;
attribute float film; // metres of paint under this point
varying float vFilm;
varying vec3 vPos, vNormal;
varying vec4 vDye;
varying vec3 vFlow;

float bed(vec2 xz) {
    float h = textureLod(uField,(xz-uFieldCenter)/uFieldSpan+.5,0.).b;
    return swell(inkSpace(xz),xz)+mix(h,(h*255.-128.)*.27/127.,uEncoded);
}

void main() {
    vec3 p = (modelMatrix*vec4(position,1.)).xyz;
    vNormal = normal;
    vDye = dye;
    vFlow = flow.xyz;
    vFilm = film;
#ifdef POOL
    // Water rises as the basin fills; the wet edge is at its current level.
    vFlow.z += modelMatrix[3].y;
    p.y += .72*bed(p.xz);
#else
    // The leading bead is the thickest part of a pour that has just left.
    // Behind it the coat thins, then carries heavier slugs at walking pace.
    float ahead = uRun.x-flow.x, behind = flow.x-uRun.y;
    float reach = clamp(ahead/.3,0.,1.);
    float full = sqrt(reach*(2.-reach))*smoothstep(0.,1.4,behind);
    float bulb = .8*exp(-22.*(ahead-.27)*(ahead-.27));
    float slug = pow(.5+.5*sin(2.7*(flow.x-uTime)),4.);
    p += normal*flow.z*(full*(1.+bulb+.4*slug)-1.);
    if (flow.w>0.) p.y += flow.w*(bed(p.xz)+.012);
    else p.xz += .016*vec2(sin(5.*flow.x-7.*uTime),cos(4.3*flow.x-6.1*uTime));
#endif
    vPos = p;
    gl_Position = projectionMatrix*viewMatrix*vec4(p,1.);
}
