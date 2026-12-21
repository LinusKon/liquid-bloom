attribute vec4 iAt, iFrame, iGait;
attribute vec4 iSurface;
uniform sampler2D uField;
uniform vec2 uFieldCenter;
uniform float uFieldSpan, uEncoded;
varying vec2 vUV;
varying vec3 vPos;
#ifdef CONTACT
varying vec4 vWeight;
varying vec3 vStep;
#else
attribute vec4 ink, iHead, iLife, iMark, iRig, iStain;
varying vec4 vInk, vMark, vStain;
varying vec3 vRest, vNormal, vComb;
varying float vBlink, vWet;
#endif

mat2 pivot(float a) {
    float c=cos(a), s=sin(a);
    return mat2(c,s,-s,c);
}

// The same slow swell and local pressure texture as the bed. A jump lifts
// the paws away from that film but leaves the soft occlusion on the floor.
float skin(vec2 p) {
    float h=textureLod(uField,(p-uFieldCenter)/uFieldSpan+.5,0.).b;
    return swell(inkSpace(p),p)+mix(h,(h*255.-128.)*.27/127.,uEncoded);
}

void main() {
    mat2 facing=mat2(iFrame.y,-iFrame.x,iFrame.x,iFrame.y);
    vec3 p=position;
    vUV=uv;
#ifdef CONTACT
    vec2 d=facing*(p.xz*vec2(.83,.93)+vec2(0.,-.042))*iAt.w;
    vPos=iAt.xyz+vec3(d.x,.026+dot(d,iFrame.zw),d.y);
    if (iSurface.x>.5) vPos.y+=skin(vPos.xz);
    vWeight=vec4(1.-min(.79,iGait.z*2.38),iGait.y,iSurface.z,iGait.w);
    vStep=vec3(iSurface.w,iGait.x,iSurface.y);
#else
    vec3 n=normal;
    bool hair=ink.x>=16.;
    float part=hair ? ink.x-16. : ink.x, side=ink.y, kind=mod(ink.w,16.);
    float tip=step(16.,ink.w);
    vInk=vec4(part,side,ink.z,kind);
    vMark=vec4(iMark.xyz,hair ? tip : -1.);
    vBlink=iHead.w;
    vStain=iStain;
    vWet=iSurface.y;
    vRest=p;
    vComb=vec3(.37*p.x,-.91,-.49);
    if (hair) {
        // A nearby sibling may keep the whole species batch visible.
        float lod=smoothstep(4.8,7.5,distance(iAt.xyz+vec3(0.,.55,0.),cameraPosition)/iAt.w);
        if (lod>=1.) {
            gl_Position=vec4(0.,0.,2.,1.);
            return;
        }
        p-=n*(.107*lod);
        float wet=iSurface.y*tip*(1.-smoothstep(.103,.305,p.y));
        if (wet>0.) {
            // Neighbouring tips converge on shared comb lines, roots stay
            // planted. The soaked pile collapses and hangs under its weight.
            vec2 lock=sin(p.xz*vec2(105.,118.)+p.y*vec2(24.,17.)+iMark.y);
            p.xz-=.0077*wet*lock;
            p.y-=.009*wet;
            p-=.0045*wet*n;
            n.xz-=.17*wet*lock;
        }
        float loose=tip*(1.-.88*wet)*iMark.w;
        p.x+=loose*.005*sin(3.6*uTime+12.*p.y+6.*p.z+iMark.y);
        p.yz-=loose*vec2(.006*iGait.y,.033*abs(iGait.x));
    }
    vec3 head=vec3(0.,iRig.xy);
    if (part==8.) {
        // Let the tiny heart lift off the crown, then leave three gold beads.
        float age=iLife.z, j=side;
        float pulse=smoothstep(.07,.34,age)*(1.-smoothstep(1.21,1.86,age));
        float spread=.55+.52*iMark.w*age;
        float radius=j<.5 ? .148 : .044+.009*sin(j*4.);
        vec2 center=vec2((j<.5 ? .055 : .35*cos(2.26*j))*spread,
            iRig.z+.38*age*iMark.w+.162*sin(2.26*j));
        if (age<0.) {
            pulse=j<.5 ? .94 : 0.;
            center=vec2(0.,iRig.z+.086+.029*iMark.w*sin(2.3*uTime));
            vInk.z=1.;
        }
        vec3 billboard=vec3(center+position.xy*radius*pulse,0.)*mat3(viewMatrix);
        vPos=iAt.xyz+(billboard+vec3(0.,iGait.z,0.))*iAt.w;
        vNormal=vec3(0.,1.,0.);
    } else {
        float spring=iGait.w-1.;
        float stroke=iMark.w*iGait.y;
        float reach=iMark.w*iGait.x;
        float waddle=stroke*(kind==2. ? .082 : kind==4. ? .069 : .043);
        float pitch=(kind==0. || kind==6.) ? .091*stroke : 0.;
        if (kind==0. || kind==6.) waddle=0.;
        float t=uTime+iMark.y;
        if ((part>.5 && part<5.5) || part==9.) {
            p-=head;
            vRest-=head;
            vComb=vec3(5.*vRest.x,5.*vRest.y+.22,-.69);
            if (part==2.) {
                vec3 base=vec3(side*.145,.102,0.);
                if (kind==0.) base.xy=vec2(side*.088,.127);
                if (kind==2.) base=vec3(side*.235,.086-.067*mod(ink.z,3.),.004);
                if (kind==3.) base=vec3(side*.183,.126,.027);
                float hinge=kind==3. ? -.57 : kind==4. ? .45 : kind==0. ? 1. : .73;
                float twitch=kind==5. ? .13*iRig.w : iRig.w;
                if (kind==2.) twitch+=.114*sin(t*4.+mod(ink.z,3.)+.62*side)*iMark.w;
                // Flex by distance to the hinge, not by patch UV: locks,
                // amber beads and gill branches keep their attachment.
                float flex=smoothstep(.043,kind==0. || kind==3. ? .51 : .264,length(p-base));
                float fanAngle=side*iLife.x*hinge+twitch;
                mat2 fan=pivot(fanAngle*(.57+.61*flex));
                p.xy=base.xy+fan*(p.xy-base.xy);
                n.xy=fan*n.xy;
                float lag=(kind==3. ? 1.09 : .71)*reach+.068*side*stroke+.18*iLife.x;
                lag+=flex*(.136*stroke-.74*spring+.069*sin(3.8*t+side-2.4*flex)*iMark.w);
                mat2 flick=pivot(lag);
                p.yz=base.yz+flick*(p.yz-base.yz);
                n.yz=flick*n.yz;
                vComb=p-base;
            } else if (part==3.) {
                float x=2.*uv.x-1.;
                float arch=kind==3. ? -.006 : kind==1. || kind==7. ? .004 : .002;
                float shut=(kind==2. ? .043 : .033)+arch*x+.012*(1.-x*x);
                p.y=mix(p.y,shut,iHead.w*.941);
                p.z+=iHead.w*(ink.z>.5 ? .01 : -.007);
            } else if (part==5. || (part==4. && ink.z>.5 && kind!=2.)) {
                p.y+=.0025*sin(uTime*9.+iMark.y)*iMark.w;
            } else if (part==9. && kind==5.) {
                p.x+=(.049*iRig.w+.029*stroke)*smoothstep(.166,.386,p.y);
            } else if (part==9. && ink.z==2.) {
                p.y+=uv.x*uv.x*(.012*stroke+.009*sin(4.3*t+side)*iMark.w);
            }
            mat2 tilt=pivot(iHead.x), lift=pivot(-iHead.y), look=pivot(-iHead.z);
            p.xy=tilt*p.xy; n.xy=tilt*n.xy;
            p.yz=lift*p.yz; n.yz=lift*n.yz;
            p.xz=look*p.xz; n.xz=look*n.xz;
            vComb.xy=tilt*vComb.xy;
            vComb.yz=lift*vComb.yz;
            vComb.xz=look*vComb.xz;
            p+=head;
            p.x-=waddle*.68;
            p.y+=head.y*spring*.79+head.z*pitch*.76;
            p.z+=.026*stroke-.044*spring;
        } else if (part==10.) {
            vec3 root=vec3(.213*side,.793,-.126);
            float flex=smoothstep(.03,.67,length(p-root));
            mat2 flap=pivot(side*(iRig.w*(.82-.23*mod(ink.z,2.))-
                .083*flex*cos(19.*t+.53*sin(2.3*t))*iMark.w));
            p.xy=root.xy+flap*(p.xy-root.xy);
            n.xy=flap*n.xy;
            p.x-=.45*waddle;
            p.y+=root.y*spring;
        } else if (part==6.) {
            float front=ink.z, pair=kind==0. ? -front : kind==6. ? front : kind==4. ? side : front*side;
            float foot=1.-smoothstep(.069,.305,p.y);
            float swing=max(0.,pair*iGait.y);
            float lift=swing*(1.4-.4*swing);
            vec2 pad=vec2(side*(kind==2. ? .334 : front>0. ? .232 : .268),front>0. ? .363 : -.305);
            vec2 sweep=pair*(vec2(iSurface.w,iGait.x)+iLife.w*vec2(pad.y,-pad.x));
            float toe=p.z-pad.y;
            float roll=lift*sweep.y*2.46;
            p.xz+=foot*sweep;
            p.x+=side*(.034*lift*foot+.019*(1.-foot));
            p.y+=foot*((kind==2. ? .068 : .119)*lift+toe*roll+max(0.,front)*.31*iGait.z);
            n.z-=n.y*roll*foot;
            p.y+=.102*foot*iSurface.z;
            p.z-=.183*foot*iSurface.z;
            float beg=foot*max(0.,front)*iMark.z*iMark.w;
            p.y+=.094*beg;
            p.z+=.138*beg;
            p.x-=side*.041*beg;
        } else if (part==7.) {
            // Bend along the tail in rest metres so the fins and scales
            // share the same moving frame, even though they have local UVs.
            float f=kind==4. ? smoothstep(-.74,.69,p.z) :
                smoothstep(.0,.87,length(vec2(p.y-.35,p.z+.5)));
            float ripple=sin(t*(kind==2. ? 3.9 : 2.84)-f*4.7)*iMark.w;
            float drive=iLife.y*(.31+.69*f)+f*(.149*ripple+.88*reach);
            mat2 swish=pivot(kind==4. ? drive*.32 : drive);
            vec2 root=kind==4. ? vec2(0.) : vec2(0.,-.47);
            p.xz=root+swish*(p.xz-root);
            n.xz=swish*n.xz;
            p.y+=f*(.19*reach+.036*ripple-.037*stroke)+spring*p.y*(1.-.87*f);
            p.y-=pitch*.45*(1.-f);
            p.x+=waddle*(.28-.81*f);
            if (kind==7. || kind==1.) p.x+=f*.098*sin(3.6*t-4.3*p.y)*iMark.w;
            vComb=vec3(p.x,p.y-.32,p.z+.47);
        } else {
            // Preserve volume, with the lower half lagging a half step.
            float lower=1.-smoothstep(.16,.72,p.y);
            float heave=spring+.097*reach*lower;
            float roll=waddle*(kind==4. ? 1. : 1.8*p.z);
            p.x=p.x*(1.-.534*heave)+waddle*(lower-.52-p.z);
            p.z=p.z*(1.-.406*heave)+.028*lower*stroke;
            p.y=p.y*(1.+heave)+(roll*p.x+pitch*p.z)*(1.-lower);
            n.x-=roll*n.y;
            n.z-=pitch*n.y;
            if (kind==2.) p.y-=.019*lower*(abs(iGait.y)+3.*abs(iGait.x));
            if (kind==4.) {
                p.y-=.061*lower*iSurface.z;
                p.xz*=1.+.065*lower*iSurface.z;
            }
            n.y*=1.-1.52*heave;
        }
        p.xz=facing*p.xz;
        n.xz=facing*n.xz;
        vComb.xz=facing*vComb.xz;
        float contact=1.-smoothstep(.06,.46,p.y);
        p.y+=iGait.z+contact*dot(p.xz,iFrame.zw);
        vPos=iAt.xyz+p*iAt.w;
        if (contact>0. && iSurface.x>.5) vPos.y+=contact*skin(vPos.xz)*(1.-smoothstep(.025,.21,iGait.z));
        vNormal=n;
    }
#endif
    gl_Position=projectionMatrix*viewMatrix*vec4(vPos,1.);
}
