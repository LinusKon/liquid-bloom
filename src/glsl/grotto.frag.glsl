uniform mat4 modelMatrix;
uniform float uCut;
uniform vec4 uDrive;
varying vec3 vPos, vNormal;
varying vec2 vUv;
varying vec4 vInk, vFilm;
varying float vEnergy;

void main() {
    vec3 p=vPos, v=normalize(cameraPosition-p);
    if (uMirror>.5 && p.y<uLevel-.05) discard;
    if (uMirror<.5 && uCut>0. && distance(cameraPosition,p)<uCut) discard;
    vec3 n=normalize(vNormal);
    if (dot(n,v)<0.) n=-n;
    float sun=sunlit(p,n);
    vec3 at=p-modelMatrix[3].xyz;
    at.xz+=vFilm.xy;
    float id=vInk.y;
    float t=.19*uTime;
    float hot=.5+.5*vInk.z;
    vec3 color;
    if (vInk.x>6.5) {
        // Necklaces of heavy resin. Cells of dye accelerate toward the base,
        // carrying their own thinner filaments and hot specular ridges.
        float fall=sqrt(.055+vUv.x)*4.8-uTime*.89+id;
        float angle=vUv.y*TAU+.48*sin(4.2*fall+id)+vFilm.x;
        float swell=pow(.5+.5*cos(TAU*fall),6.);
        float s=.22*fall+.176*sin(angle)+.05*cos(angle*3.+fall);
        float strand=thread(3.*s+.51*fall,.034);
        vec3 dye=mix(paint(15.,s),paint(5.,s),hot);
        vec3 core=mix(vec3(.014,1.05,1.45),vec3(1.66,.42,.045),hot);
        n=relief(p,n,.005*sin(5.*angle+2.3*fall)+.011*swell);
        color=litVarnish(dye,n,v,p,1.28,s,sun);
        color+=core*(.29+.48*swell+.27*strand+.72*vEnergy)+dye*.23;
    } else {
        // Map strata through the entire shell, including the rolled-back rim
        // and the soffits. The same slow fold carries all scales of pigment.
        vec2 q=vec2(.71*at.x+.48*at.z,.83*at.y-.27*at.z);
        q+=vec2(.48*sin(.82*at.y+.28*at.z),.63*sin(.77*at.x+.29*at.z));
        vec2 flow=knead(q+vec2(.09*t,.15*sin(t)),t+.17*id);
        float tongue=.36*flow.y+.19*flow.x+.24*at.y+.13*at.z+.05*sin(3.1*flow.x+t);
        float s=tongue+.046*sin(9.3*tongue+1.62*flow.x)+.012*sin(33.*tongue+flow.y);
        float wire=thread(s*2.17+.072*sin(4.3*flow.x+t),.013);
        float lace=thread(s*10.37+.38*flow.y,.055);
        float pocket=.5+.5*sin(1.69*flow.x+2.12*flow.y+.31*sin(at.y+id)+t);
        // Sunset pools on the west arch and is caught again on the reverse
        // of the deep chamber. The side facing the submerged hall is cooler.
        float west=-.34*at.x+.97*sin(.43*at.z+.71)-.48+.38*flow.y;
        float warm=mix(smoothstep(-.78,.94,west),hot,abs(vInk.z));
        // The sun catches the inward curl of the far portal. Keep this pool
        // on the actual fold so its amber rim follows a pull or a camera turn.
        float portal=smoothstep(6.18,8.42,-at.z+.32*sin(1.4*at.y+.8*at.x));
        warm=mix(warm,.96,portal);
        float edge=1.-smoothstep(.13,1.67,vInk.w);
        float milk=smoothstep(.69,.98,pocket)*(.44+.4*edge);
        vec3 laguna=mix(paint(14.,s),paint(15.,.81*s+.23*flow.x),.57+.32*cos(.56*at.z+flow.x));
        vec3 amber=mix(paint(7.,s+.18),paint(5.,s*.72-.09*flow.y),.28+.3*edge);
        vec3 dye=mix(laguna,amber,warm);
        dye=mix(dye,paint(6.,s+.36),milk);
        dye=mix(dye,vec3(1.34,.69,.21),.62*wire);
        dye+=lace*(.047+.14*dye);
        float pulse=rinse(p,0.);
        float wet=sat(vEnergy+abs(pulse)*.71+vFilm.w*.61);
        dye=mix(dye,paint(4.,s-.35*wet),wet*.61);
        vec3 line=striae(p,n,31.*s+flow.y*3.4);
        n=relief(p,n,.014*sin(7.9*tongue)+.006*sin(4.5*flow.y+flow.x));
        n=normalize(n-.042*line);
        float nv=sat(dot(n,v));
        color=litVarnish(dye,n,v,p,.98+.33*wet+.13*milk,s,sun);

        // Beer transport through the local mineral thickness. Refraction
        // bounds the internal angle even on a grazing silhouette. Accumulated
        // short-wave scattering changes the milky seams from gold to cyan.
        float incidence=dot(n,KEY);
        float insideCos=sqrt(.51+.49*incidence*incidence);
        float path=max(.035,vInk.w)*(.82+.48*milk)/insideCos;
        vec3 absorb=mix(vec3(2.67,.68,.39),vec3(.32,1.44,2.89),warm);
        vec3 trans=exp(-path*(absorb+.36*(1.-min(dye,vec3(1.)))));
        float forward=sat(dot(-v,SUN));
        float through=(.19+.76*sat(-incidence)+.34*sq(sq(forward)))*(.4+.6*pocket);
        vec3 lamp=mix(vec3(.13,.97,1.62),vec3(1.78,.48,.14),warm);
        vec3 fire=1.+.57*cos(vec3(.1,2.2,4.2)+9.*nv+3.1*tongue+.42*sin(t+flow.y));
        color+=trans*lamp*through*(.48+.78*dye)*fire;
        color+=vec3(1.84,.54,.075)*portal*(.12+.67*edge+.26*milk)*(.45+.55*pocket+.58*dye);
        color+=dye*(.24+.13*edge+.24*wet+.16*milk);
        color+=lamp*(.034+.072*wire+.18*wet+.11*pow(1.-nv,3.));
        color+=vec3(.81,1.11,1.31)*flecks(12.*q+flow,edge);
        color*=.68+.32*smoothstep(2.95,3.67,at.y);
    }
    gl_FragColor=vec4(atmosphere(glazeAt(p,color,uDrive),p,v),1.);
}
