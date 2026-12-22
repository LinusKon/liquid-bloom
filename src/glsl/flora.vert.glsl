uniform float uTime, uResMotion;
attribute vec4 ink, aRoot, aGene, aBend, aBud, aSap, aJoint;
attribute vec2 aLag;
varying vec3 vPos, vNormal, vSurface, vTrait;
flat varying vec4 vInk, vSap;
flat varying vec3 vBefore;

mat2 swivel(float angle) {
    float c=cos(angle), s=sin(angle);
    return mat2(c,s,-s,c);
}

// All the blades on one rachis share a bend measured along its centreline.
// Rotate an attached leaflet about its joint; do not bend it by its own
// tip height. That also keeps the glass pearl on the end of the spiral.
void fiddlehead(inout vec3 p, inout vec3 n, float age) {
    float size=aJoint.w>1.5 ? .69 : 1.;
    vec2 dir=aJoint.w>1.5 ? vec2(cos(2.12),sin(2.12)) : vec2(1.,0.);
    float y=(ink.x==0. ? position.y : aJoint.y)/size;
    float t=max(0.,y-.105);
    float closed=max(aBend.w,1.-smoothstep(.19,.82,age));
    if (ink.x==2.) {
        float start=.12+.57*y+.034*sin(ink.y);
        float open=smoothstep(start,start+.245,age);
        // The pairs fold against the stalk in reverse order on contact.
        float fold=smoothstep(.04+.23*(1.-y),.86,aBend.w);
        vec3 limb=p-aJoint.xyz;
        float lengthwise=dot(limb.xz,dir);
        float side=sign(lengthwise);
        mat2 hinge=swivel(side*(.92+.27*uv.x)*max(fold,1.-open));
        vec2 plane=hinge*vec2(lengthwise,limb.y);
        limb.xz+=dir*(plane.x-lengthwise);
        limb.y=plane.y;
        p=aJoint.xyz+limb*(.04+.96*open);
        float lateral=dot(n.xz,dir);
        plane=hinge*vec2(lateral,n.y);
        n.xz+=dir*(plane.x-lateral);
        n.y=plane.y;
    }
    if (closed<.001 || t==0.) return;
    float curvature=closed*(size<1. ? 3.44 : 2.94);
    float angle=t*curvature;
    float ca=cos(angle), sa=sin(angle);
    float base=size*(-.135*y+.04*sin(3.49*y));
    float x=dot(p.xz,dir)-base;
    float dy=p.y-size*y;
    p.xz+=dir*(size*(1.-ca)/curvature+x*(ca-1.)+sa*dy);
    p.y+=size*(sa/curvature-t)-x*sa+dy*(ca-1.);
    float nx=dot(n.xz,dir);
    n.xz+=dir*(nx*(ca-1.)+n.y*sa);
    n.y=n.y*ca-nx*sa;
}

// These blooms have compound hinges. All faces of a prism, a trumpet and
// its stamen, or both fins of a koi must follow the same opening stroke.
void coastalBloom(inout vec3 p, inout vec3 n, float age) {
    vec3 limb=p-aJoint.xyz;
    float kind=ink.w, organ=ink.x, id=ink.y;
    if (kind==16.) {
        // The three folded standards part; the beard spills down afterwards.
        bool fan=id<2.;
        float start=fan ? .23+.055*abs(id) : .42+.023*id;
        float open=smoothstep(start,start+.35,age-.074*uv.x);
        if (fan) {
            mat2 fanOut=swivel(.94*id*(1.-open));
            limb.xy=fanOut*limb.xy;
            n.xy=fanOut*n.xy;
            limb.x*=.19+.81*open;
        } else {
            limb.y+=.65*uv.x*(1.-open);
            limb.xz*=.08+.92*open;
        }
        limb*=smoothstep(start-.15,start+.16,age);
    } else if (kind==17.) {
        if (organ==2.) {
            float fall=smoothstep(.56+.023*id,.9+.023*id,age);
            mat2 twist=swivel(2.6*(1.-fall)*uv.x);
            limb.xz=twist*limb.xz*fall;
            n.xz=twist*n.xz;
            limb.y*=fall;
        } else {
            float pleat=organ==3. ? .028*id+.068*uv.x : 0.;
            limb.y*=smoothstep(.16,.56,age);
            limb.xz*=smoothstep(.26+pleat,.69+pleat,age);
        }
    } else if (kind==18.) {
        float reach=smoothstep(.22+.032*id,.6+.032*id,age);
        mat2 turn=swivel(.78*(1.-reach));
        limb.xz=turn*limb.xz*reach*reach;
        limb.y*=reach;
        n.xz=turn*n.xz;
    } else if (kind==19.) {
        float start=id==14. ? .18 : .28+.014*id+.134*(1.-mod(id,2.));
        float rise=smoothstep(start,start+.36,age);
        mat2 hook=swivel(1.17*(1.-rise));
        limb.xz=hook*limb.xz*rise;
        limb.y*=rise*rise;
        n.xz=hook*n.xz;
    } else {
        // Koi circle one another; the shell unfurls outwards. Both edges
        // of each nautilus suture evaluate to the very same spiral time.
        float start=kind==20. ? .26+.105*step(0.,id)+(organ==2. ? .18*uv.x : 0.)
                             : .19+.49*min(1.,(id+(organ==3. ? uv.x : 0.))/18.);
        float open=smoothstep(start,start+.31,age);
        mat2 coil=swivel((kind==20. ? -1.87 : 1.24)*(1.-open));
        limb.xy=coil*limb.xy;
        n.xy=coil*n.xy;
        limb*=open;
    }
    p=aJoint.xyz+limb;
}

// The resting motion uses the planting hinges too. A thread of rain and
// its bead have different UVs from the canopy, but the same rib number.
void havenBloom(inout vec3 p, inout vec3 n, float age) {
    vec3 limb=p-aJoint.xyz;
    float id=ink.y, phase=.93*uTime+6.2831853*aGene.w;
    if (ink.w==22.) {
        float open=smoothstep(.21+.032*id,.72+.032*id,age);
        float pulse=uResMotion*sin(phase+.898*id);
        mat2 fan=swivel(.75*(1.-open)+.036*pulse);
        limb.xz=fan*limb.xz*(.16+.84*open+.027*pulse);
        n.xz=fan*n.xz;
        limb*=open;
    } else if (ink.w==23.) {
        if (ink.x==2.) {
            float open=smoothstep(.34,.89,age);
            mat2 hinge=swivel(id*(.68*(1.-open)+.057*uResMotion*sin(phase)));
            limb.yz=hinge*limb.yz;
            n.yz=hinge*n.yz;
            limb*=smoothstep(.17,.63,age);
        } else {
            limb*=smoothstep(.55,.97,age);
        }
    } else {
        float start=.18+.041*id;
        float open=smoothstep(start,start+.39,age);
        float tip=ink.x==2. ? uv.x*uv.x : 0.;
        float flicker=.18*uResMotion*sin(phase*1.47+id+2.2*uv.x);
        mat2 curl=swivel(tip*(1.76*(1.-open)+flicker));
        limb.xz=curl*limb.xz*open;
        n.xz=curl*n.xz;
        limb*=open;
    }
    p=aJoint.xyz+limb;
}

void unfurl(inout vec3 p, inout vec3 n, float age) {
    float organ=ink.x, kind=ink.w;
    float phase=.5+.5*sin(ink.y*1.71+aGene.w*3.);
    if (organ==1. || organ==4.25) {
        // Basal blades rise furled and bow out, their pinned dew included.
        float tip=organ==1. ? uv.x : ink.z;
        float start=.025+.19*phase+.092*tip;
        float leaf=smoothstep(start,start+.29,age);
        p.xz*=.04+.96*leaf;
        p.y=p.y*(.41+.59*leaf)+.29*tip*leaf*(1.-leaf);
    } else if (kind==3.) {
        fiddlehead(p,n,age);
    } else if (kind>=22. && kind<=24.) {
        if (organ>=2. && organ<=4.) havenBloom(p,n,age);
        if (age>=1.) return;
    } else if (kind>=16. && kind<=21. && organ>=2. && organ<=4. && (organ!=4. || kind==17. || kind==18. || kind==21.)) {
        coastalBloom(p,n,age);
    } else if (organ==2.) {
        vec3 limb=p-aJoint.xyz;
        float start=.29+.13*phase+.11*uv.x;
        if (kind==8.) start=.12+1.24*aJoint.y+.072*uv.x;
        if (kind==10.) start=.045+.42*aJoint.y+.066*uv.x;
        if (kind==2. || kind==6.) start+=.18*(aJoint.y-.64);
        if (kind==13.) start=.32+.22*fract(ink.y/27.02)+.05*uv.x;
        float leaf=smoothstep(start,min(.997,start+.36),age);
        float shut=1.-leaf;
        if (kind==5. || kind==13. || kind==14.) {
            // Orchid lips, firewheel and moth wings fan *forward* rather
            // than pointing up like an ordinary cup.
            limb.z+=shut*(.43*length(limb.xy)+.16*uv.x);
            limb.xy*=.095+.905*leaf;
            mat2 twist=swivel((kind==13. ? 1.18 : .31)*shut);
            limb.xy=twist*limb.xy;
            n.xy=twist*n.xy;
        } else {
            float rise=kind==4. ? .91 : kind==12. ? .26 : .66;
            limb.y+=rise*length(limb.xz)*shut;
            limb.xz*=.085+.915*leaf;
            mat2 twist=swivel(shut*(kind==12. ? 2.12 : .74)*uv.x);
            limb.xz=twist*limb.xz;
            n.xz=twist*n.xz;
        }
        p=aJoint.xyz+limb*(.035+.965*smoothstep(start-.18,start+.17,age));
    } else if (organ==3. && kind!=15.) {
        // Bells and lanterns descend first, then flare at the lip. The
        // mushroom instead swells from the top down into its turned gills.
        vec3 limb=p-aJoint.xyz;
        float start=.16+.2*aJoint.y;
        float drop=smoothstep(start-.09,start+.24,age);
        float open=smoothstep(start+.095*uv.x,start+.41+.095*uv.x,age);
        limb.xz*=.06+.94*open;
        limb.y*=.045+.955*drop;
        if (kind==7.) limb.y-=.16*drop*(1.-open)*uv.x;
        p=aJoint.xyz+limb;
    } else if (organ==4.) {
        // Nectar and stamens deploy around their own cup. Suspended harp
        // strings, for instance, lengthen vertically from the top rail.
        float start=kind==15. ? .45+.13*aJoint.x : .34+.12*aJoint.y;
        p=mix(aJoint.xyz,p,smoothstep(start-.08,start+.34,age));
    }
    // The stem extends from the root upward. Every organ is carried by
    // this same height warp, so a fork never comes off its main shoot.
    float h=max(0.,p.y);
    float shoot=smoothstep(.0,.285+.185*h,age);
    p.y+=h*(shoot-1.);
    p.xz*=.41+.59*shoot;
}

void main() {
    vInk=ink;
    vSap=aSap;
    vBefore=aBud.rgb;
    vTrait=vec3(aGene.zw,aBend.z);
    vSurface=vec3(uv,position.y);
    mat2 turn=mat2(aGene.x,-aGene.y,aGene.y,aGene.x);
    vec3 p=position;
    vec3 n=normal;
    bool haven=ink.w>=22. && ink.w<=24. && ink.x>=2. && ink.x<=4. && uResMotion>0.;
    if (aBud.w<1. || (ink.w==3. && aBend.w>.001) || haven) unfurl(p,n,aBud.w);
    float phase=6.2831853*aGene.w;
    float lift=1.+.068*aBend.z+.07*(aGene.w-.5);
    float span=1.+.155*aBend.z+.14*(aGene.z-.5);
    float beat=uTime*(1.16+.35*aGene.z)+phase;
    vec2 lean=aBend.xy+uResMotion*vec2(.022*sin(beat),.017*cos(.73*beat+phase));
    vec2 bow=lean+.84*aLag;
    lift-=.45*dot(bow,bow);

    // Only free petal edges flutter. The stem, calyx and base of every
    // blade follow one continuous shear, including its inverse-transpose.
    if (ink.x==1. || (ink.x==2. && (ink.w<22. || ink.w>=25.)) || ink.x==4.25) {
        float tip=ink.x==4.25 ? ink.z : uv.x;
        float open=tip*tip;
        // Counter-rotate the loose end against the moving crown. A pinned
        // bead uses the host's phase and distance, never its own latitude.
        float flutter=sin(1.53*beat+ink.y-1.94*tip);
        vec2 curl=(open*(.64*aLag-.21*lean))*turn;
        p.y+=dot(curl,p.xz)+open*(.026*uResMotion*flutter+.034*aBend.z);
        n.xz-=curl*n.y;
        p.xz*=1.+open*.056*aBend.z;
        // Paired wings turn together about their shared column. Rotate
        // the normal with the skin, before applying the plant-wide lean.
        if (ink.w==14. && ink.x==2.) {
            float a=sign(position.x)*(.16*uResMotion*sin(1.47*beat)-.22*aBend.z);
            turn=turn*mat2(cos(a),sin(a),-sin(a),cos(a));
        } else if (ink.x==2. && (ink.w==17. || ink.w==20.)) {
            // A travelling fold trails the knot or the swimming petal.
            float wave=open*uResMotion*smoothstep(.56,.94,aBud.w);
            float a=1.64*beat-3.3*tip+.49*ink.y;
            p.xz+=wave*vec2(.056*sin(a),.081*cos(a));
        }
    }
    float h=max(0.,p.y);
    // A cubic delay along the stalk pins the foot while transmitting the
    // same bend to shells, filaments, leaves and both sides of each petal.
    p.xz=turn*p.xz*span+lean*h*(.29+.57*h)+aLag*h*h*(1.-.23*h);
    p.y*=lift;
    vNormal.xz=turn*n.xz/span;
    vec2 slope=lean*(.29+1.14*h)+aLag*h*(2.-.69*h);
    vNormal.y=(n.y-dot(slope,vNormal.xz))/lift;
    vPos=aRoot.xyz+p*aRoot.w;
    if (ink.x==5.) {
        float life=fract(ink.y+aGene.w+.217*uTime*uResMotion);
        vPos.y+=(life-.35)*1.22*aRoot.w;
        float shine=sin(3.14159265*life)*(.78+.22*cos(beat*2.8+22.*ink.y)*uResMotion);
        shine*=smoothstep(.58,.96,aBud.w);
        vPos+=vec3((uv-.5)*vec2(.136,.214)*aRoot.w*shine,0.)*mat3(viewMatrix);
        vInk.z=shine;
    }
    gl_Position=projectionMatrix*viewMatrix*vec4(vPos,1.);
}
