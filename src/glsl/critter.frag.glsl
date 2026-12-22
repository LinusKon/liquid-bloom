varying vec2 vUV;
varying vec3 vPos;
#ifdef CONTACT
varying vec4 vWeight;
varying vec3 vStep;
void main() {
    vec2 q=(vUV*2.-1.)*vec2(.83,-.93)+vec2(0.,-.042);
    float kind=floor(vWeight.w+.5);
    vec2 spread=kind==8. ? vec2(7.,7.5) : kind==11. ? vec2(5.,3.4) :
        kind==4. || kind==10. ? vec2(5.,4.5) : kind==2. || kind==9. ? vec2(9.,3.7) :
        kind==1. || kind==5. ? vec2(9.4,4.6) : vec2(6.7,4.7);
    float core=exp(-dot(q*q,spread));
    vec2 castOffset=q-vec2(.095,.138);
    float shade=1.-smoothstep(.04,.66,dot(castOffset,castOffset));
    float fore=sign(q.y), side=sign(q.x);
    float pair=kind==0. ? -fore : kind==6. ? fore : kind==4. || kind==8. ? side : fore*side;
    vec2 pad=vec2(side*(fore>0. ? .232 : .268),fore>0. ? .363 : -.305);
    if (kind==2.) pad=vec2(side*.37,fore>0. ? .348 : -.384);
    if (kind==8.) pad=vec2(side*.179,.053);
    vec2 foot=q-pad-pair*(vStep.xy+vStep.z*vec2(pad.y,-pad.x));
    float support=(1.-vWeight.z)*(1.-smoothstep(.02,.82,pair*vWeight.y));
    float paws=exp(-dot(foot*foot,vec2(108.,86.)))*support;
    float fade=1.-smoothstep(13.,25.,distance(cameraPosition,vPos));
    gl_FragColor=vec4(.009,.003,.017,vWeight.x*fade*sat(.586*core+.314*shade+.41*paws));
}
#else
varying vec4 vInk, vMark;
flat varying vec2 vStain;
varying vec3 vRest, vNormal, vComb;
varying float vBlink, vWet;
const vec3 ivory=vec3(1.053,.957,.876);
const vec3 night=vec3(.018,.024,.063);
const vec3 copper=vec3(.869,.275,.066);

// Convex tear film, recessed iris and a dark ciliary rim. The catchlights
// move with the reflected sky rather than following the iris when it turns.
vec3 cornea(vec3 n,vec3 v,float aa,float kind) {
    vec2 q=2.*vUV-1.;
    q.y*=sqrt(max(0.,1.-q.x*q.x));
    q.x=(q.x+.078)*vInk.y;
    float r=length(q);
    vec3 iris=kind==8. ? vec3(.114,.51,.743) : kind==10. ? vec3(.496,.203,.398) :
        kind==7. ? vec3(.296,.589,.251) : kind==1. ? vec3(.89,.418,.122) :
        kind==2. ? vec3(.044,.315,.313) : kind==0. ? vec3(.297,.109,.158) : vec3(.418,.162,.064);
    vec3 reflected=reflect(-v,n);
    vec2 bulge=(mat3(viewMatrix)*n).xy;
    vec2 pupilAt=q+.094*bulge-vec2(0.,.057);
    float pupil=length(pupilAt*vec2(kind==7. ? 1.42 : 1.,.95));
    float rays=aa<.085 ? lattice(pupilAt*10./max(.14,pupil)).r*(1.-smoothstep(.026,.085,aa)) : 0.;
    float ring=smoothstep(.451-aa,.578+aa,pupil)*(1.-smoothstep(.736,.958,r));
    float lid=1.-smoothstep(.24,.88,q.y);
    vec3 col=vec3(.008,.005,.014)+ring*iris*(.91+.72*rays)*sat(.61-.72*q.y)*lid;
    col+=vec3(.067,.106,.181)*smoothstep(.12,.71,reflected.y)*lid;
    // Broad sky disk still reads in a small eye. The sun and the slim
    // meniscus below the pupil are separate, sharper reflected sources.
    vec2 sky=q-.21*bulge;
    float mainLight=1.-smoothstep(.128-aa,.201+aa,length((sky-vec2(-.272,.346))*vec2(.91,1.14)));
    float pin=1.-smoothstep(.046-aa,.072+aa,length(sky-vec2(.168,.193)));
    float tear=exp(-sq((r-.849)*13.))*sat(-q.y-.32);
    float glint=exp((sat(dot(reflected,SUN))-1.)*94.)*sunlit(vPos,n);
    col+=vec3(1.68,1.84,2.06)*(mainLight+.63*pin)+.64*tear*vec3(.72,.86,1.);
    col+=vec3(2.61,1.92,1.34)*glint+vec3(.37,.58,.86)*sat(reflected.y)*sq(sq(1.-sat(dot(n,v))));
    return mix(col,vec3(.019,.008,.019),vBlink);
}

// A broad, irregular calico saddle with separate islands of ink and ginger.
vec3 calico(vec3 p) {
    vec2 at=vec2(p.z+.18*p.x,p.y+.063*p.x);
    vec2 q=at+.053*lattice(at*7.).xy+.011*lattice(at*30.).zw;
    float ginger=sin(13.*q.x+2.1*q.y)+.48*cos(12.*q.y-3.*q.x);
    float inkSpot=sin(15.7*q.x-4.*q.y+.7)+.65*cos(17.*q.y+8.*q.x);
    vec3 coat=mix(ivory,copper,smoothstep(.021,.155,ginger));
    coat=mix(coat,vec3(.042,.038,.056),smoothstep(.462,.593,inkSpot));
    return mix(ivory,coat,smoothstep(.18,.41,p.y)*(1.-smoothstep(.22,.36,p.z)));
}

// Irregular staggered pores, freckles and dorsal spots. The coordinate
// stays attached to the animal even when the belly compresses on landing.
float stipple(vec2 q,float r,float aa) {
    q.x+=.5*mod(floor(q.y),2.);
    vec3 offset=textureLod(uNoise,(floor(q)+.5)/256.,0.).xyz-.5;
    float d=length(fract(q)-.5-.28*offset.xy)-r*(1.+.56*offset.z);
    return (1.-smoothstep(-aa,aa,d))*(1.-smoothstep(.3,.9,aa));
}

vec3 markings(float kind,float part,vec3 p,vec2 grain,float px) {
    bool face=part==1., foot=part==6., tail=part==7.;
    float x=abs(p.x), y=p.y, z=p.z;
    float edge=.023*grain.x+.008*grain.y;
    float bib=(z-.29)-.337*x-.39*(y-.32)+edge;
    float cheek=-y-.016+edge+.032*cos(25.*x);
    float chin=smoothstep(-.018,.016,cheek)*smoothstep(.011,.146,z);
    float muzzle=1.-smoothstep(.085,.132,length(vec2(x,(y+.071)*1.18))+edge);
    float apron=smoothstep(-.065,.038,bib);
    float sock=1.-smoothstep(.061,.109,y+edge);
    vec3 base=ivory;
    if (kind==0.) {
        base=mix(vec3(.601,.063,.162),vec3(1.02,.269,.403),sat(.44+y*.51+.24*grain.y));
        if (face) {
            float eyeRing=length(vec2(x-.123,y-.045)*vec2(1.,.78));
            float cream=max(smoothstep(.098,.143,-y+edge),.86*(1.-smoothstep(.043,.072,eyeRing+edge)));
            base=mix(base,ivory,cream*smoothstep(.035,.122,z));
            base*=1.-.22*muzzle;
        } else if (foot) base=mix(base,ivory,sock*.74);
        else if (tail) base=mix(base,ivory,.65);
        else {
            float petal=abs(y-.54-.224*z)+.34*abs(z+.14)+edge;
            base=mix(base,vec3(1.22,.39,.488),.52*(1.-smoothstep(.02,.18,petal)));
            base=mix(base,ivory,.88*max(1.-smoothstep(.19,.32,y+edge),smoothstep(.1,.244,bib)));
        }
    } else if (kind==1.) {
        base=mix(vec3(.459,.104,.042),vec3(1.02,.332,.081),sat(.28+y*.61+.47*grain.x));
        if (face) {
            float line=y-.024-.023*cos(x*14.)+.107*exp(-sq(x*10.))-edge;
            float white=max(muzzle*(1.-smoothstep(-.071,-.034,y)),1.-smoothstep(-.056,-.017,line));
            base=mix(base,ivory,white*smoothstep(-.066,.056,z));
            float stripe=abs(y-.025+.12*(x-.114));
            base*=1.-.48*exp(-sq(stripe*57.))*smoothstep(.125,.175,x)*smoothstep(.051,.145,z);
        } else if (foot) base=mix(vec3(.044,.019,.021),base,smoothstep(.12,.242,y+edge));
        else if (!tail) {
            float cape=smoothstep(.53,.81,y-.21*z-.59*x+edge);
            base=mix(base,vec3(.58,.105,.034),.67*cape);
            base=mix(base,ivory,max(apron,1.-smoothstep(.12,.21,y+edge)));
        }
    } else if (kind==2.) {
        float shade=face ? y+.045+edge : y-.169-.216*z+edge;
        if (foot) shade=y+.047;
        if (tail) shade=.19;
        vec3 pool=mix(vec3(.038,.424,.529),vec3(.227,.912,.872),sat(.59+.59*grain.x+.36*grain.y));
        base=mix(vec3(1.219,1.023,.634),pool,smoothstep(-.067,.067,shade));
        vec2 map=face ? vec2(p.x,y-.45*z) : vec2(p.x+z*.89,y+.36*z);
        float spots=stipple(map*21.+grain*.16,.112,.032+18.*px);
        base=mix(base,vec3(.017,.132,.274),spots*smoothstep(.025,.11,shade)*.84);
    } else if (kind==3.) {
        base=mix(vec3(.495,.168,.068),vec3(.958,.526,.237),sat(.54+.61*grain.x));
        if (face) {
            float patchArea=length(vec2(x-.144,y-.069)*vec2(.82,.74))+edge;
            base=mix(vec3(.239,.071,.028),base,smoothstep(.045,.103,patchArea));
            float blaze=x-.026-.43*abs(y-.065)+edge;
            float mask=max(1.-smoothstep(-.014,.014,blaze),1.-smoothstep(-.098,-.051,y+.28*x+edge));
            base=mix(base,ivory,max(mask,muzzle)*smoothstep(.014,.109,z));
        } else {
            float saddle=length(vec2((z+.18)*.68,y-.89))+.21*x+edge;
            base=mix(base,vec3(.425,.119,.042),.59*(1.-smoothstep(.21,.49,saddle)));
            float cream=tail ? smoothstep(.792,.902,y+edge) : foot ? sock : max(apron,1.-smoothstep(.14,.246,y+edge));
            base=mix(base,ivory,.8*cream);
        }
    } else if (kind==4.) {
        base=night*(1.21+.54*grain.x+.44*grain.y);
        if (face) {
            float brow=length(vec2((x-.102)*.86,(y-.093)+.35*(x-.104)));
            float cheekBand=abs(length(vec2((x-.111)*.85,y-.002))-.097);
            float mask=(1.-smoothstep(.023,.048,cheekBand+edge))*smoothstep(.116,.17,x);
            mask=max(mask,1.-smoothstep(.03,.056,brow+edge));
            mask=max(mask,1.-smoothstep(.085,.116,length(vec2(x,y+.052))+edge));
            base=mix(base,ivory,mask*smoothstep(.025,.124,z));
        } else if (tail) {
            float a=atan(-p.x+.0001,-p.z-.03);
            float band=smoothstep(-.374,.841,sin(a*9.62+2.77+grain.x*.74+grain.y*.226));
            base=mix(base,vec3(.452,.406,.794),band*(.63+.36*grain.y));
        } else if (!foot) {
            float silver=smoothstep(.12,.66,-z+.37-y*.61+edge);
            base=mix(base,vec3(.521,.419,.784),silver*.76);
        }
    } else if (kind==5.) {
        float saddle=face ? y-.101+edge : y-.595+.16*x-.29*z+edge;
        vec3 velvet=mix(vec3(1.079,.687,.179),vec3(.638,.237,.068),smoothstep(-.135,.092,saddle));
        vec2 spots=face ? vec2(p.x,y-.7*z)*18. : vec2(p.z+.18*x,y-.68*x)*8.3;
        float white=stipple(spots+.11*grain,.171,px*(face ? 17. : 8.)+.035)*smoothstep(-.028,.036,saddle);
        if (foot) base=mix(vec3(.088,.033,.018),velvet,smoothstep(.058,.087,y));
        else base=mix(velvet,ivory,max(white,face ? max(muzzle,.51*chin) : .5*apron));
    } else if (kind==6.) {
        if (face || foot) base=foot ? mix(vec3(.168,.103,.077),ivory,smoothstep(.053,.077,y)) : ivory;
        else base=mix(vec3(.445,.262,.708),vec3(1.047,.874,1.18),sat(.44+.55*grain.x+.3*grain.y+.19*y));
    } else if (kind==7.) {
        if (face) {
            float blaze=x-.028+edge-.35*abs(y-.045);
            float patchArea=smoothstep(-.019,.009,blaze)*smoothstep(-.112,-.021,y+edge)*smoothstep(.01,.121,z);
            float flame=.78+.22*sin(55.*x+13.*y+grain.y*3.);
            base=mix(ivory,copper*flame,patchArea);
            base=mix(base,vec3(.043,.037,.044),smoothstep(.133,.168,y+edge)*smoothstep(.024,.048,x));
        } else if (tail) base=mix(ivory,copper,.46*(1.-smoothstep(.39,.581,y)));
        else if (foot) base=mix(ivory,copper,.81*smoothstep(.12,.172,y));
        else base=calico(p);
    } else if (kind==8.) {
        // Two pale cheeks dip into a heart underneath the blue-black cap.
        base=mix(night,vec3(.036,.121,.264),sat(.44+.31*grain.x+.24*y));
        if (face) {
            float patchArea=length(vec2((x-.129)*1.16,y+.024))+.42*edge;
            float mask=(1.-smoothstep(.191,.207,patchArea))*smoothstep(.014,.116,z);
            float blush=length(vec2(x-.208,(y+.086)*1.54));
            base=mix(base,mix(ivory,vec3(1.39,.248,.094),.86*(1.-smoothstep(.027,.073,blush))),mask);
        } else if (foot) base=mix(vec3(1.39,.212,.036),vec3(.87,.077,.024),smoothstep(.028,.17,y));
        else if (part==0.) {
            float bibEdge=length(vec2(x,(y-.403)*.7))+.52*edge;
            base=mix(base,ivory,(1.-smoothstep(.313,.357,bibEdge))*smoothstep(.097,.196,z));
        }
    } else if (kind==9.) {
        base=mix(vec3(.124,.041,.041),vec3(.492,.188,.072),sat(.56+.34*grain.x+.29*y));
        if (face) {
            float pads=length(vec2(x-.087,(y+.084)*1.51))+.51*edge;
            float pale=max(1.-smoothstep(.089,.135,pads),smoothstep(.066,.12,-y+edge));
            base=mix(base,vec3(1.12,.829,.476),pale*smoothstep(-.067,.124,z));
            float brow=length(vec2(x-.155,(y-.11)*1.76));
            base=mix(base,ivory,.58*(1.-smoothstep(.021,.048,brow)));
        } else if (tail) {
            float line=-z+.034*grain.x+.054*sin(12.*p.x);
            base=mix(base,vec3(.026,.617,.579),smoothstep(1.062,1.211,line));
            base=mix(base,ivory,1.-smoothstep(.014,.041,abs(line-1.02)));
        } else if (foot) base*=.41+.59*smoothstep(.041,.176,y);
        else base=mix(base,vec3(1.131,.737,.386),smoothstep(.04,.16,bib)+.52*(1.-smoothstep(.082,.217,y))*(1.-apron));
    } else if (kind==10.) {
        base=mix(vec3(.026,.159,.117),vec3(.193,.462,.127),sat(.51+.27*grain.y+.41*grain.x));
        if (face) {
            float brow=y-.141+.52*x-.064*cos(23.*x)+edge;
            base=mix(vec3(1.14,.724,.496),base,smoothstep(-.028,.009,brow)*.83);
            float blush=length(vec2(x-.178,(y+.046)*1.67));
            base=mix(base,vec3(1.23,.172,.192),.63*(1.-smoothstep(.021,.069,blush)));
            base=mix(base,ivory,.84*muzzle);
        } else if (foot) base=vec3(.617,.237,.128);
        else base=mix(base,vec3(1.02,.638,.362),1.-smoothstep(.19,.33,y-.46*z+edge));
    } else {
        base=mix(vec3(.451,.143,.052),vec3(1.018,.546,.193),sat(.65+.37*grain.x-.16*y));
        if (face) {
            float bridge=length(vec2(x*.71,(y+.073)*1.12))+.38*edge;
            float mask=(1.-smoothstep(.124,.159,bridge))*smoothstep(.17,.263,z);
            base=mix(base,vec3(.268,.093,.055),mask);
            base=mix(base,ivory,.58*smoothstep(.147,.219,-y+edge));
        } else if (foot) base*=.37+.63*smoothstep(.048,.177,y+edge);
        else {
            vec2 map=vec2(z+.17*x,y-.77*x)*5.4+.14*grain;
            float dapple=stipple(map,.214,px*5.4+.035)*smoothstep(.35,.579,y);
            base=mix(base,vec3(1.27,.898,.48),max(dapple,.71*apron));
        }
    }
    return base;
}

// The footprint is evaluated before the part split. A rib can then live
// on just one fin without taking derivatives through divergent control flow.
float vein(float phase,float width,float footprint) {
    float aa=max(.0001,.5*footprint);
    float cover=1.-smoothstep(width-aa,width+aa,abs(fract(phase+.5)-.5));
    return cover*min(1.,width/aa)*(1.-smoothstep(.16,.43,aa));
}

// Red carries height, green the lay of the tufts across the pile. Do not
// spend four samples on a few pixels, or on the already blurred mirror.
vec2 fibres(vec2 st,vec2 pixel) {
    float px=max(pixel.x,.28*pixel.y);
    if (px>.52 || uMirror>.5) return vec2(0.);
    vec2 clump=lattice(st*vec2(1.67,1.13)).rg;
    st.x+=.29*clump.x+.094*clump.y+.104*sin(st.y*2.6+.84*st.x);
    vec2 nap=clump.yx*(1.-smoothstep(.18,.52,px));
    if (px<.115) {
        vec2 tufts=lattice(st*vec2(7.3,1.77)).ba;
        nap+=tufts*(1.-smoothstep(.039,.115,px));
        st.x+=.045*tufts.y;
        if (px<.029) nap+=lattice(st*vec2(31.,4.6)).rg*(1.-smoothstep(.009,.029,px));
        if (px<.011) nap+=lattice(st*vec2(83.,11.)).ba*(1.-smoothstep(.004,.011,px));
    }
    return nap;
}

void main() {
    float px=max(.0003,.46*length(fwidth(vRest)));
    vec2 uvPx=fwidth(vUV);
    if (uMirror>.5 && vPos.y<uLevel-.05) discard;
    vec3 v=normalize(cameraPosition-vPos), n=vNormal*inversesqrt(max(1.e-8,dot(vNormal,vNormal)));
    if (dot(n,v)<0.) n=-n;
    float part=floor(vInk.x+.5), kind=floor(vInk.w+.5), joy=vMark.z;
    float detail=floor(vInk.z+.5), u=vUV.x, a=TAU*vUV.y;
    vec3 p=vRest;
    if (part==8.) {
        vec2 q=2.*vUV-1.;
        float shape=length(vec2(q.x,q.y-.49*sqrt(abs(q.x))+.117))-.753;
        if (vInk.y>.5) shape=sqrt(abs(q.x))+sqrt(abs(q.y))-.99;
        if (shape>0. || (vInk.z>.5 && shape<-.28)) discard;
        vec3 light=vInk.y>.5 ? vec3(3.,1.72,.29) : mix(vec3(1.88,.031,.26),vec3(2.,.52,.75),sat(q.y+.34));
        if (vInk.z>.5) light=mix(vec3(.49,.018,.082),vec3(2.2,1.38,1.23),smoothstep(.12,.19,-shape));
        light+=1.84*exp(-sq(length(q-vec2(-.388,.47))*7.));
        gl_FragColor=vec4(haze(light,vPos,v),1.);
        return;
    }
    if (part==3.) {
        vec3 color=detail==0. ? cornea(n,v,clamp(max(uvPx.x,uvPx.y),.012,.32),kind) :
            detail==1. ? vec3(.049,.021,.024) : vec3(.122,.052,.044)+.036*sat(n.y);
        gl_FragColor=vec4(haze(color,vPos,v),1.);
        return;
    }
    vec2 map=vec2(p.x+.77*p.z,p.y-.29*p.z);
    vec2 grain=lattice(8.*map+vMark.x).rg;
    if (px<.025 && uMirror<.5) grain+=.41*lattice(map*34.).ba*(1.-smoothstep(.009,.025,px));
    bool hair=vMark.w>=0., fleece=kind==6. && detail==6.;
    bool pearl=detail==8., film=part==10. || (part==7. && (detail==4. || detail==5.));
    float gloss=kind==2. ? .84 : .0, alpha=1., emission=0., ao=1.;
    float membrane=0., rib=0.;
    vec3 color=markings(kind,part,p,grain,px);
    float nv=sat(dot(n,v)), rim=sq(1.-nv);
    vec2 scale=vec2(19.,8.6);
    if (part==1.) scale=vec2(10.,4.8);
    if (part==6. || part==2. || part==7. || detail==5.)
        scale=vec2(3.2,part==7. ? 9. : 3.8);
    if (fleece) scale=vec2(1.3,1.9);
    if (part==0. && !fleece) {
        // Rest-space soft occlusion extends around the chin onto the bib.
        float neckY=kind==2. || kind==10. ? .253 : kind==4. || kind==7. ? .512 :
            kind==9. ? .411 : kind==5. ? .839 : kind==3. || kind==8. ? .749 : .655;
        float chin=exp(-sq(p.x*3.09)-sq((p.y-neckY)*7.8))*smoothstep(.128,.394,p.z);
        float elbow=exp(-sq((abs(p.x)-.267)*10.)-sq((abs(p.z)-.317)*9.));
        float seat=exp(-sq((p.y-.455)*4.4))*smoothstep(.34,.604,-p.z);
        ao*=1.-.64*chin-.42*elbow*(1.-smoothstep(.11,.261,p.y))-.31*seat;
        ao*=.267+.733*smoothstep(.03,.419,p.y);
    } else if (part==1.) {
        float cheek=length(vec2(abs(p.x)-.119,p.y-.031));
        float ears=exp(-sq((abs(p.x)-.184)*14.)-sq((p.y-.134)*18.)-sq(p.z*7.));
        ao-=.248*exp(-sq((cheek-.039)*36.))*smoothstep(.061,.135,p.z)+.36*ears;
        ao*=.59+.41*smoothstep(-.211,-.058,p.y);
    } else if (part==4.) {
        color=kind==2. ? vec3(.312,.061,.049) : vec3(.087,.029,.037);
        if (detail==1.) color*=.18;
        gloss=.02;
    } else if (part==5.) {
        color=kind==0. || kind==6. || kind==7. ? vec3(.764,.242,.246) :
            kind==3. || kind==5. ? vec3(.129,.052,.047) : vec3(.033,.022,.034);
        color*=.81+.38*u;
        gloss=.43;
        if (kind==8.) {
            float stripe=u+.076*sin(a);
            color=mix(vec3(.021,.346,.421),vec3(1.54,.72,.063),smoothstep(.32,.351,stripe));
            color=mix(color,vec3(1.38,.107,.023),smoothstep(.52,.55,stripe));
            color*=smoothstep(-.998,-.952,sin(a))*(detail>0. ? 1. : .76);
            gloss=.62;
        }
    } else if (part==6.) {
        ao=(.41+.59*smoothstep(.0,.061,p.y))*(1.-.32*smoothstep(.077,.217,p.y));
        if (kind==0. && detail<0.) ao=mix(ao,1.,smoothstep(.15,.319,p.y));
        if (kind==8.) gloss=.38;
    } else if (part==11.) {
        float tip=smoothstep(.45,.986,u);
        color=mix(color,vec3(.042,.317,.411),tip*(.52+.091*detail));
        color=mix(color,ivory,.76*smoothstep(.921,.966,u));
        ao=.59+.41*smoothstep(.06,.47,u);
        gloss=.19;
    } else if (part==2.) {
        float inside=smoothstep(.17,.69,sin(a))*smoothstep(.17,.36,u)*(1.-smoothstep(.75,.97,u));
        ao=.56+.44*smoothstep(.051,.386,u);
        if (kind==0.) {
            float x=cos(a), blade=1.-smoothstep(.004,.044+px*4.,abs(x-.07*sin(u*8.)));
            float threadlet=vein(u*6.4-abs(x)*1.55+.18*sin(x*4.+u*3.),.025,dot(uvPx,vec2(7.,10.)));
            float petal=smoothstep(.024,.49,u)*(.24+.76*smoothstep(-.17,.49,sin(a)));
            color=mix(vec3(.533,.075,.164),vec3(1.124,.652,.688),petal);
            rib=max(blade,.76*threadlet);
            membrane=smoothstep(.09,.37,u)*(1.-.63*smoothstep(.66,.98,abs(x)));
            emission=.09*petal+.09*rim;
            gloss=.15;
        } else if (kind==2.) {
            color=mix(vec3(.139,.636,.682),vec3(1.18,.49,.307),smoothstep(.034,.42,u));
            color=mix(color,vec3(1.31,.078,.392),smoothstep(.51,.96,u));
            if (detail>=3.) {
                color=mix(vec3(1.1,.104,.339),vec3(1.44,.623,.704),u);
                membrane=.54+.46*u;
            } else rib=.91-.33*u;
            gloss=.84;
            emission=.1+.095*u;
        } else if (kind==3.) {
            color=mix(vec3(.315,.079,.029),vec3(.959,.437,.195),sat(.29+.42*u+.54*grain.y));
            if (detail==2.) {
                color=mix(vec3(1.557,.67,.023),vec3(.324,.062,.003),smoothstep(.035,.53,u));
                emission=.89;
                gloss=1.08;
            } else {
                color*=.63+.26*detail+.147*cos(a*2.+u*2.1);
                scale=vec2(1.35,3.71);
            }
        } else {
            vec3 lining=kind==4. ? vec3(.149,.096,.247) : vec3(.938,.351,.288);
            if (kind==1.) {
                color=mix(copper,vec3(.046,.019,.023),smoothstep(.43,.84,u-.063*grain.y));
                lining=mix(ivory,vec3(.139,.046,.033),smoothstep(.35,.95,sin(a)));
            } else if (kind==7.) color=mix(copper,night,smoothstep(.22,.63,u));
            else if (kind==6.) color=vec3(.783,.561,.926);
            else if (kind==9. || kind==11.) {
                color*=.51;
                lining=vec3(.718,.231,.132);
            }
            color=mix(color,lining,inside);
            ao*=1.-.39*inside;
            float lane=cos(a)-.12*sin(4.1*u);
            float stem=1.-smoothstep(.025,.092+2.*px,abs(lane));
            float fork=vein(4.8*u-1.08*abs(lane)+.16*grain.x,.032,dot(uvPx,vec2(5.3,6.8)));
            membrane=.75*smoothstep(.08,.54,u)*(1.-smoothstep(.67,.99,abs(lane)));
            rib=max(stem,.74*fork)*smoothstep(.18,.46,u);
        }
    } else if (part==9. && !fleece) {
        if (detail==2.) color=(kind==1. ? vec3(.159,.063,.032) : ivory*.78);
        else if (kind==5.) {
            color=detail==0. ? vec3(.492,.221,.056) : mix(vec3(.925,.33,.018),vec3(1.43,1.06,.281),u);
            gloss=.39; emission=.24*detail;
        } else if (kind==6.) {
            color=mix(vec3(.847,.249,.031),vec3(1.428,.846,.271),.5+.5*sin(6.*u+2.*a));
            color*=.89+.13*sin(151.*u)*(1.-smoothstep(.006,.023,uvPx.x));
            gloss=.96; emission=.21;
        } else if (kind==8.) {
            color=mix(night,vec3(.061,.347,.52),u);
        } else if (kind==11.) {
            if (detail==3.) {
                color=mix(vec3(.947,.102,.009),vec3(1.54,.589,.021),sat(.11+.88*u+.33*grain.x));
                gloss=.46;
            } else {
                color=mix(vec3(.038,.181,.041),vec3(.372,.779,.047),u);
                gloss=.29;
            }
        }
    }
    if (kind==10. && part==0. && detail>=9.) {
        float light=sat(.11+.76*u+.13*grain.x);
        vec3 tip=detail==9. ? vec3(.12,.769,.424) : detail==10. ? vec3(.58,.864,.111) : vec3(.064,.623,.357);
        color=mix(vec3(.018,.114,.091),tip,light);
        color=mix(color,vec3(1.4,.79,.127),.89*smoothstep(.804,.968,u));
        ao=.46+.54*light;
        gloss=.37;
        rib=.52*(1.-smoothstep(.043,.107+px*5.,abs(cos(a))));
    } else if (pearl) {
        float edge=smoothstep(.732,.967,u-.071*cos(6.28*vUV.y));
        float phase=9.*nv+1.9*u+1.43*grain.y;
        vec3 lustre=.609+.391*cos(phase+vec3(0.,2.,4.));
        float lip=smoothstep(.73,.96,u+.19*sq(2.*vUV.y-1.));
        if (kind==4.) {
            float sliver=edge*sat(.43+.78*grain.x+.18*grain.y);
            color+=lustre*sliver*(.154+.49*rim);
            emission=.113*sliver;
            gloss=.09+.43*sliver;
        } else {
            float mantle=part==7. ? 1. : 1.-.81*smoothstep(.218,.55,p.z+.098*grain.x);
            color+=lustre*(.031+.306*rim+.139*lip)*mantle;
            gloss=.52*mantle;
        }
        ao*=.879+.121*smoothstep(.11,.61,u);
    } else if (film) {
        vec3 rainbow=.64+.36*cos(vec3(0.,2.1,4.2)+9.*nv+4.*u+1.7*sin(a));
        // Separate opaque struts share the membrane's bend. Fine cross
        // veins attenuate the light between them, never glow like wires.
        bool bone=part==10. ? detail>=2. : detail==5.;
        if (bone) {
            color=kind==2. ? vec3(.142,.376,.477) : vec3(.856,.389,.105);
            rib=1.;
            gloss=.48;
        } else if (part==10.) {
            float lane=vUV.y-.5-.096*sin(TAU*u+2.);
            rib=.88*vein(6.3*u-1.83*abs(lane)+.19*sin(2.*a+4.*u),.031,dot(uvPx,vec2(7.4,4.2)));
            color=mix(vec3(.38,.649,.856),rainbow,.43);
            alpha=.27+.46*rim;
            membrane=.62+.38*smoothstep(.03,.62,u);
        } else {
            if (kind==2.) {
                color=mix(vec3(.098,.903,.939),vec3(1.49,.184,.549),.5+.5*sin(16.*u+4.8*vUV.y+2.*nv));
                color=mix(color,rainbow,.37);
                rib=.89*vein(u*16.-.79*vUV.y+.18*sin(2.1*a+5.*u),.046,dot(uvPx,vec2(17.,3.2)));
                membrane=.46+.54*vUV.y;
            } else {
                color=mix(vec3(1.36,.449,.093),rainbow,smoothstep(.0,.32,u));
                rib=.84*vein(12.*cos(a)+.39*sin(4.*u+a),.061,dot(uvPx,vec2(1.56,2.46+75.4*abs(sin(a)))));
                membrane=smoothstep(.0,.33,u);
            }
            alpha=.35+.38*rim;
        }
        if (!bone) {
            alpha=mix(alpha,1.,rib);
            gloss=.87-.56*rib;
            emission=.15*(1.-rib);
        }
    } else if (kind==1. && part==7.) {
        float fire=smoothstep(.589,1.069,p.y+.147*grain.x);
        color=mix(vec3(.518,.091,.021),vec3(1.61,.428,.099),fire);
        color=mix(color,vec3(1.653,1.219,.976),smoothstep(.942,1.364,p.y));
        gloss=fire*(hair ? .12 : .97);
        emission=fire*(hair ? .54 : .183+.39*rim);
    } else if (fleece) {
        float low=part==0. ? smoothstep(.08,.78,p.y) : 1.;
        ao=(.39+.61*smoothstep(.01,.55,u))*(.53+.47*low);
        color*=.91+.12*cos(3.*a+u*4.6)+.27*grain.y;
    }
    vec3 along=vComb-n*dot(n,vComb);
    along*=inversesqrt(.012+dot(along,along));
    vec3 across=cross(n,along);
    float nap=0., lay=0.;
    if (kind==2. && (part==0. || part==1. || part==6.)) {
        if (uMirror<.5 && px<.011) {
            vec2 pores=vec2(vUV.y,u*.39)*(part==0. ? 239. : 169.);
            float bumps=stipple(pores,.338,.091+65.*px);
            color*=.96+.124*bumps+.055*grain.y;
            lay=.28*bumps+.18*grain.y;
        }
        gloss=.948;
    } else if (hair) {
        nap=.64*vMark.w-.18+.49*grain.y;
        ao*=.741+.304*vMark.w;
    } else if (gloss<.32 && part!=4. && !pearl) {
        vec2 st=scale*vUV.yx;
        float sweep=part==0. && !fleece ? 1.33 : .26;
        st.x+=sweep*u;
        vec2 pile=fibres(st,scale*uvPx.yx+vec2(sweep*uvPx.x,0.));
        nap=.68*pile.x;
        lay=pile.y;
    } else if (part==5. && px<.006) {
        lay=.41*lattice(map*143.).r*(1.-smoothstep(.002,.006,px));
    }
    n+=.224*lay*across-.067*nap*along;
    n*=inversesqrt(max(1.e-8,dot(n,n)));
    float wet=0.;
    if ((vWet>0. || vStain.y>0.) && (part==0. || part==6. || part==7.)) {
        // Capillary rise is fixed to the coat, not the last world-space
        // puddle. Low tufts wick up further and retain ink at their tips.
        float height=part==6. ? .233 : kind==2. ? .277 : part==7. ? .18 : .193;
        float tip=hair ? vMark.w : .49;
        float wick=p.y-.045*grain.x-.018*nap-.042*tip;
        float soak=(1.-smoothstep(.028,height,wick))*(.76+.24*tip);
        if (part==0. && kind!=2.) soak*=.79;
        wet=vWet*soak;
        if (soak*vStain.y>0.) color=mix(color,coatInk(int(vStain.x)),(.77+.17*tip)*vStain.y*soak);
        // Narrow crevices between wet locks lose sky fill. A thin reflected
        // ribbon disappears with the liquid, well before the stain lifts.
        ao*=1.-wet*(.28+.17*sat(-nap)+.12*(1.-tip));
        gloss=max(gloss,wet*(hair ? .54+.42*tip : .91));
        nap*=1.-.61*wet;
    }
    color*=max(.51,1.+.37*nap+.082*grain.x)*(1.+.092*(vMark.x-.5))*(1.-.44*rib);
    float sun=sunlit(vPos,n);
    // Diffuse light belongs to the cove, not to the orbiting camera.
    float nl=dot(n,SUN);
    float wrap=sat((nl+.29)/1.29);
    float bounce=sat(dot(n,vec3(.53,.47,.704))+.084);
    vec3 fill=mix(vec3(.186,.103,.173),vec3(.426,.513,.699),.5+.5*n.y);
    fill+=vec3(.517,.383,.293)*bounce+vec3(.025,.093,.091)*sat(-n.x);
    fill+=uDusk.x*vec3(.012,.073,.041)+uDusk.y*vec3(.083,.056,.098);
    vec3 diffuse=color*(fill*(.79+.21*sun)+vec3(1.39,.976,.676)*wrap*sun)*ao;
    if (uMirror<.5 && gloss<.86) {
        // The highlight follows the comb, crossing it as the head turns.
        // Backlighting picks out the translucent tips but not the deep roots.
        vec3 strand=along+.23*lay*across+n*(.17+.12*nap);
        float silk=exp(-sq(dot(strand,v+SUN)*3.32))*sun*wrap;
        float fringe=sat(.32+.68*nl-.48*dot(v,SUN));
        float velvet=rim*(.127+.56*fringe*sun)*(1.-.83*wet);
        vec3 sheen=vec3(1.42,1.029,.734)*(velvet+.242*silk)+vec3(.089,.126,.194)*rim;
        diffuse+=sqrt(color)*sheen*max(.26,1.+.54*nap)*sqrt(ao);
    }
    if (gloss>.0) diffuse=mix(diffuse,litVarnish(color,n,v,vPos,gloss,grain.x,.47+.53*sun)*ao,sat(gloss));
    if (membrane>0.) {
        // Light arriving behind a thin sheet sees a longer absorbing path
        // at grazing incidence. Cartilage and branching ribs stop the key.
        float incidence=sat(-nl);
        float scatter=sat(-dot(v,SUN));
        float path=(.14+.56*(1.-membrane)+2.8*rib)/(.31+.69*incidence);
        vec3 filterTint=part==2. ? vec3(1.28,.49,.38) : vec3(1.12,.87,.67);
        vec3 absorption=vec3(.43,.73,.96)+.91*max(vec3(0.),1.-color);
        diffuse+=sun*membrane*incidence*(.55+1.21*scatter)*filterTint*
            (.24+.76*sqrt(color))*exp(-absorption*path);
    }
    float windowGloss=kind==2. || part==5. || (kind==3. && part==2. && detail==2.) ? gloss : wet*gloss;
    if (windowGloss>0. && uMirror<.5) {
        vec3 r=reflect(-v,n);
        float window=sat(dot(r,vec3(.53,.47,.704)));
        float shine=exp((window-1.)*87.)+.31*exp(-sq((r.y-.493-.154*r.x)*12.7));
        diffuse+=vec3(.889,.967,1.071)*shine*windowGloss*ao;
    }
    diffuse+=color*(emission+.117*joy);
    gl_FragColor=vec4(haze(diffuse,vPos,v),alpha);
}
#endif
