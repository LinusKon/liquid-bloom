// The five dyes somebody can pour, rows two to six of the pigment map. A mixed
// stream keeps them apart in folds, as a pour does, instead of stirring brown.
const vec3 BODIES[5] = vec3[5](vec3(.94,.055,.17),vec3(.02,.55,.36),vec3(.035,.42,.86),vec3(1.12,.43,.045),vec3(.5,.56,.95));
const vec3 CRESTS[5] = vec3[5](vec3(1.35,.62,.42),vec3(.72,1.2,.42),vec3(.42,1.15,1.3),vec3(1.5,1.12,.42),vec3(1.25,1.12,.98));

float share(vec4 most,int i) { return i<4 ? most[i] : max(0.,1.-dot(most,vec4(1.))); }
vec3 folded(vec4 most,float fold,float s) {
    float lod = paintLod(s), radius = min(.5,.02+.56*fwidth(fold));
    float lo = fract(fold)-radius, hi = lo+2.*radius, start = 0.;
    vec3 dye = vec3(0.);
    for (int i=0;i<5;i++) {
        float width = share(most,i);
        if (width<=.003) continue;
        float end = start+width;
        float area = max(0.,min(hi,end)-max(lo,start))+max(0.,min(hi-1.,end)-start)+max(0.,end-max(lo+1.,start));
        if (area>0.) dye += area*samplePaint(float(i)+2.,s,lod);
        start = end;
    }
    return dye/(2.*radius);
}
void sheen(vec4 most,out vec3 body,out vec3 crest) {
    body = crest = vec3(0.);
    for (int i=0;i<5;i++) {
        float width = share(most,i);
        body += width*BODIES[i];
        crest += width*CRESTS[i];
    }
}
