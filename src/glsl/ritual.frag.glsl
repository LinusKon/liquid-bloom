varying vec2 vBrush;
varying vec3 vDye;
varying float vLight;

#ifdef RIBBONS
varying float vAltitude;
uniform float uMirror,uLevel;
void main() {
    float s=vBrush.x;
    float x=vBrush.y;
    float aa=min(.5,fwidth(x));
    if (uMirror>.5 && vAltitude<uLevel-.05) discard;
    // A bright split nib runs along one edge of the pigment. It wanders
    // across the ribbon where the fold turns over, leaving a fine wake.
    float fold=.34*sin(7.9*s)+.11*cos(19.*s);
    float lip=abs(x-fold);
    float hair=abs(x+.63-.27*fold);
    float rim=(1.-smoothstep(.025,.136+aa,lip))*.136/(.136+aa);
    rim+=.71*(1.-smoothstep(.02,.086+aa,hair))*.086/(.086+aa);
    float wet=exp(-5.7*lip*lip);
    float body=1.-smoothstep(.48,.99,abs(x));
    vec3 dye=vDye*(.61+.61*wet)+vec3(2.24,1.68,.83)*rim;
    float opacity=(.35+.43*wet)*body+.66*rim;
    gl_FragColor=vec4(dye,min(.93,opacity)*vLight);
}
#else
varying vec3 vDust;
void main() {
    vec2 p=vBrush;
    float d=dot(p,p);
    if (d>=1.) discard;
    if (vDust.x<.5) {
        // Tumbling grains with a warmer, asymmetric leading bead.
        float bead=exp(-5.*dot(p+vec2(0.,.23),p+vec2(0.,.23)));
        float glow=1.-smoothstep(.02,.97,d);
        gl_FragColor=vec4(1.51*vDye+bead*vec3(1.64,1.27,.54),glow*vLight);
        return;
    }
    float t=vDust.z;
    // Stretch and curl the domain within the rising lobe. Independent dye
    // channels of the existing pigment noise supply erosion and side light.
    vec2 q=p*2.34+vDust.y;
    vec4 roll=lattice(q+vec2(.34,-.8)*t);
    vec2 curl=vec2(p.y,-p.x)*(.74-d)*2.07;
    vec2 flow=q+curl+1.26*roll.yz;
    vec4 fold=lattice(2.35*flow+vec2(-1.,.4)*t);
    vec4 lace=lattice(5.64*flow+1.65*fold.wz+1.19*t);
    float chalk=textureLod(uNoise,(flow*27.6+lace.xy)/256.,0.).r-.5;
    float tuft=abs(roll.x+.46*fold.y+.21*lace.x);
    float density=.53-d+.74*tuft+.34*fold.x+.12*lace.z+.053*chalk-.22*t;
    float edge=1.-smoothstep(.52,1.,d);
    float powder=smoothstep(-.16,.68,density)*edge;
    float lining=1.-smoothstep(.02,.24,abs(density-.23));
    float warm=clamp(.34+.8*roll.w+.39*fold.w+.32*lace.w,0.,1.);
    vec3 pigment=vDye*(.47+.8*warm+.29*tuft);
    pigment+=vec3(1.36,.81,.33)*lining*(.24+.84*warm);
    pigment+=vec3(.16,.25,.31)*smoothstep(-.44,.36,roll.z+fold.z);
    gl_FragColor=vec4(pigment,(.63*powder+.21*lining*edge)*vLight);
}
#endif
