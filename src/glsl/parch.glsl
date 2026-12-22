// r: how dry, g: metres from the front of the returning colour, b: height of
// the place, a: how brightly that front glows.
uniform vec4 uSite[SITES];  // x, y, z and how far the colour has come
uniform vec2 uReach[SITES]; // radius of the pale ground, glow
uniform int uSites;
varying vec2 vUv;

void main() {
    vec2 p = (vUv-.5)*256., at = p+uOrigin.xz;
    float ragged = 1.7*lattice(at*.41).r+.8*lattice(at*1.3).g, most = -1e3;
    gl_FragColor = vec4(0.);
    for (int i=0;i<uSites;i++) {
        vec4 site = uSite[i];
        float r = length(p-site.xz), reach = uReach[i].x;
        float dry = 1.-smoothstep(.66*reach,reach,r+ragged), front = r+.6*ragged-site.w;
        // The driest place wins. Where none reaches, the nearest one lends its
        // height, so the filter never smears a step at the rim.
        float claim = dry*(.01+smoothstep(-.3,.45,front))-.0001*r;
        if (claim<=most) continue;
        most = claim;
        gl_FragColor = vec4(dry,.5+.125*clamp(front,-4.,4.),(site.y+32.)/128.,uReach[i].y);
    }
}
