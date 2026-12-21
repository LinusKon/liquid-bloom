uniform float uPassage;
uniform bool uQuiet;
uniform vec2 uPixel;
varying vec2 vUv;

void main() {
    float side=min(uPassage,1.-uPassage);
    vec2 p=vUv-.5;
    if (uQuiet) {
        vec3 dusk=mix(vec3(.043,.048,.115),vec3(.096,.19,.21),.5+p.y-.38*dot(p,p));
        gl_FragColor=vec4(dusk,smoothstep(0.,.46,side));
        return;
    }

    // Keep the centre in screen space across the origin jump. A low spiral
    // rises out of the figure, curling inward as the outer lobes fill the lens.
    float t=(uPassage-.5)*4.2;
    float closure=clamp((side-.26)/.2,0.,1.);
    p.y+=.073-.064*t;
    float aspect=uPixel.y/uPixel.x;
    p.x*=aspect;
    float r=length(p);
    float farEdge=length(vec2(.5*aspect,.65));
    float angle=3.35*exp(-2.1*r)+1.31*t;
    vec2 axis=vec2(cos(angle),sin(angle));
    vec2 q=mat2(axis,vec2(-axis.y,axis.x))*p;
    vec4 cloud=lattice(q*3.28+vec2(12.7,5.42)-.57*t);
    vec2 current=q*4.56+.68*cloud.yw;
    vec4 fold=lattice(current*1.91+.39*t);
    vec4 thread=lattice(current*5.4+1.75*fold.zw-.32*t);
    float furrow=cloud.x+.43*fold.y+.12*thread.z;
    // A bounded distance guarantees complete coverage at .46–.54, on
    // portrait and ultrawide alike. No view, world seed or time inputs.
    float front=clamp(.82*r/farEdge+.34*furrow+.12*p.y,0.,1.);
    float gap=1.42*closure-.21-front;
    float cover=smoothstep(-.21,.21,gap);
    float rim=exp(-142.*gap*gap);

    float wave=dot(q,vec2(3.2,-2.7))+.88*furrow+.79*r-.36*t;
    float wash=sin(2.98*wave);
    float vein=abs(sin(5.96*wave+.54*fold.w));
    float foil=1.-smoothstep(.02,.105+min(.38,fwidth(vein)),vein);
    vec3 night=mix(vec3(.027,.013,.092),vec3(.293,.028,.173),smoothstep(-.48,.41,cloud.z));
    vec3 leaf=mix(vec3(.018,.143,.235),vec3(.135,.89,.64),smoothstep(-.17,.38,furrow));
    vec3 dye=mix(night,leaf,smoothstep(-.92,.81,wash+.41*fold.z));
    float copper=smoothstep(.1,.49,cloud.w+.31*thread.y);
    dye=mix(dye,vec3(.89,.342,.077),copper*.68);
    dye*=.91+.31*fold.y+.19*thread.w;
    dye+=vec3(1.27,.77,.23)*(foil*(.09+.68*copper)+rim*(.51+.62*cloud.y));
    gl_FragColor=vec4(dye,cover);
}
