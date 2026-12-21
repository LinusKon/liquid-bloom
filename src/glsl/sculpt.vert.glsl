uniform float uTime;
uniform vec4 uPetals;
uniform vec4 uGate;
uniform float uSplit;
uniform vec4 uTouchWorld, uImprint, uDrive;
uniform vec4 uFlight, uPulse, uFollower;
uniform vec2 uPulseInfo;
uniform vec4 uSkimPath[6];
uniform vec3 uWalker, uOrigin, uEye;
attribute vec4 ink;
#ifndef USE_UV1
attribute vec2 uv1;
#endif
varying vec4 vLayersA, vLayersB;
varying vec3 vPos;
varying vec3 vNormal;
varying vec2 vUv;
varying vec4 vInk;
varying float vEnergy;
varying vec4 vFilm; // pigment backtrace XZ, pressed relief, wetness

// Unpack the eight saved recipe coverages before rasterisation. Interpolating
// row numbers instead would put Jade between Hibiscus and Lagoon.
vec4 portions(float code) {
    return mod(floor(code/vec4(1.,64.,4096.,262144.)),64.);
}

// A shallow displaced skin over the pickable mesh. Differentiate the same
// profile for the highlight, including on coarse stems and folded petals.
void press(inout vec3 p, vec3 gap, vec3 axis, vec2 tow, float radius, float depth, float load) {
    float len = length(gap);
    float r = len/radius;
    if (r>1.8) return;
    float d = r-1.;
    float lip = exp(-8.*d*d);
    float core = exp(-3.25*r*r);
    float h = (.88*lip-core)*depth*load;
    float slope = (6.5*r*core-14.08*d*lip)*depth*load/radius;
    vec3 grad = gap*(slope/max(len,.001));
    vNormal -= dot(normal,axis)*(grad-normal*dot(normal,grad));
    p += axis*h;
    vFilm.xy += load*(tow*(.23*lip-.53*core)-gap.xz*(.39*lip+.46*core));
    vFilm.z += h;
    vFilm.w = max(vFilm.w,load*(core+.68*lip));
}

// A high surface has no 2-D history texture. Roll a fold along the skin at
// the contact site, with its own gradient and a slower, pigment-only tail.
void bloom(inout vec3 p, vec3 gap) {
    float d2 = dot(gap,gap);
    if (d2>=7.84 || abs(gap.y)>=1.55) return;
    float seal = (1.-smoothstep(.13,.49,abs(dot(gap,normal))))*(1.-smoothstep(1.,1.55,abs(gap.y)));
    if (seal==0.) return;
    float age = uPulseInfo.x;
    float power = abs(uPulse.w);
    float d = sqrt(d2);
    vec3 radial = gap/max(.001,d);
    float h, slope, wet;
    if (uPulse.w<0.) {
        float lift = smoothstep(0.,.085,age)*(1.-smoothstep(.11,.29,age));
        float k = 5.8+25.*age;
        float neck = .29*lift*exp(-k*d2);
        float well = .079*exp(-2.6*d2);
        float load = power*seal*(1.-smoothstep(.19,.57,age));
        h = (neck-well)*load;
        slope = (5.2*well-2.*k*neck)*d*load;
        wet = power*seal*(1.-smoothstep(.15,.82,age))*exp(-2.45*d2);
        vFilm.xy += gap.xz*wet*(.45+.86*lift);
    } else {
        float load = (.42+.58*power)*seal;
        float roll = 1.-smoothstep(.06,.82,age);
        float radius = .53+.39*power+age*(2.48-1.67*age);
        float delta = d-radius;
        float lip = exp(-7.6*delta*delta);
        float well = exp(-3.6*d2);
        float pressDown = 1.-smoothstep(.055,.42,age);
        vec3 rib = vec3(4.2,1.8,2.4);
        float cord = .16+.042*sin(dot(gap,rib));
        float bank = cord*lip*roll;
        float sink = .142*well*pressDown;
        h = (bank-sink)*load;
        slope = (-15.2*delta*bank+7.2*d*sink)*load;
        vec3 grad = rib*(.042*cos(dot(gap,rib))*lip*roll*load);
        vNormal -= normal.y*(grad-normal*dot(grad,normal));
        wet = load*(1.-smoothstep(.27,1.59,age))*(.8*exp(-.91*d2)+.55*lip*roll);
        vFilm.xy -= (gap.xz+.47*vec2(-gap.z,gap.x))*wet*.76;
    }
    vec3 grad = radial*slope;
    vNormal -= normal.y*(grad-normal*dot(grad,normal));
    p.y += h;
    vFilm.z += h;
    vFilm.w = max(vFilm.w,wet);
}

// Nearest point on the actual elevated stroke, in 3D. Neither a sheet below
// the track nor the inside of a bend should receive a projected skid mark.
void skim(inout vec3 p, vec3 anchor) {
    vec3 gap = anchor-uSkimPath[0].xyz;
    float best = dot(gap,gap);
    if (best>30.25) return;
    float fade = 1.-smoothstep(3.7,5.5,sqrt(best));
    float load = uSkimPath[0].w;
    vec2 tow = uDrive.xy;
    for (int i=1; i<6; ++i) {
        vec4 a = uSkimPath[i-1], b = uSkimPath[i];
        if (b.w<=0.) break;
        vec3 delta = b.xyz-a.xyz;
        vec3 q = anchor-a.xyz;
        float along = clamp(dot(q,delta)/max(.00001,dot(delta,delta)),0.,1.);
        q -= delta*along;
        float dist2 = dot(q,q);
        if (dist2<=best) {
            gap = q;
            best = dist2;
            load = mix(a.w,b.w,along);
            tow = -delta.xz*inversesqrt(max(.00001,dot(delta,delta)));
        }
    }
    // A second layer can be nearer than the width of the rut. Reject it by
    // separation across its skin, not altitude (the track can climb a bank).
    fade *= 1.-smoothstep(.12,.36,abs(dot(gap,normal)));
    float twist = dot(gap.xz,vec2(-tow.y,tow.x));
    float width = .5+.17*load+.07*sin(4.*twist+dot(anchor.xz,vec2(1.963495,2.552544)));
    press(p,gap,vec3(0.,1.,0.),tow,width,.146,load*fade);
}

// A pulse travels through space and then up the blade. The second, weaker
// lobe pulls back before the tip comes to rest. Measure in 3D so the canopy
// does not kick in unison with the undergrowth on a different deck.
vec3 flex(vec3 anchor, float u, float touch) {
    vec3 shift = vec3(0.);
    if (uPulse.w!=0.) {
        vec3 gap = anchor-uPulse.xyz;
        float d2 = dot(gap,gap);
        if (d2<18.) {
            float d = sqrt(d2);
            float age = uPulseInfo.x-.137*d-.171*u*u;
            if (age>0.) {
                float load = uPulse.w>0. ? uPulse.w : .41*uPulse.w;
                float ring = load*(1.-smoothstep(1.1,4.2,d))*sin(10.9*age)
                           * exp(-3.45*age)*(1.-smoothstep(.69,.84,age));
                shift.xz = .64*ring*gap.xz*inversesqrt(.11+dot(gap.xz,gap.xz));
                shift.y = -.31*ring;
            }
        }
    }
    if (uTouchWorld.w>.001 && touch<2.8) {
        // Wind around the fingertip, not around the camera. The pressure
        // decays after release; the rim unwraps later than the inner ribs.
        vec2 gap = anchor.xz-uTouchWorld.xz;
        float grip = uTouchWorld.w;
        float turn = 1.12*uTime-1.87*touch-2.48*u;
        float curl = .79+.21*sin(turn);
        float unwind = sin(8.3*(1.-grip)-1.7*u);
        float falloff = grip*(1.-smoothstep(.23,2.8,touch));
        shift.xz += falloff*(vec2(gap.y,-gap.x)*(.22*curl+.18*unwind)-.063*gap);
        shift.y += falloff*(.16*curl-.095*unwind);
    }
    return shift;
}

void main() {
    vec3 p = (modelMatrix*vec4(position,1.)).xyz;
    vec3 anchor = p;
    vNormal = normal;
    vFilm = vec4(0.);
    float t = uTime;
    float phase = ink.y;
    float kind = abs(ink.x);
    bool shoot = ink.x<0.;
    float u = uv.x;
    float touch = distance(p,uTouchWorld.xyz);
    float local = (1.-smoothstep(.12,2.36,touch))*uTouchWorld.w;
    vec3 body = anchor-uWalker;
    float passing = 0., release = 0., pin = 0.;
    vec2 part = vec2(0.);
    if (dot(body,body)<25.) {
        // The shoulders open the nearest fronds. The wake follows two
        // delayed positions, so the returning fold travels around corners.
        float y = body.y-.73+.19*uDrive.w;
        float level = (1.-smoothstep(.59,1.35,abs(y)))*smoothstep(.01,.38,body.y);
        level *= 1.-.71*uFlight.x;
        float d = length(body.xz);
        float rush = smoothstep(.04,.84,length(uFollower.xy));
        vec2 fast = body.xz-uFollower.xy;
        vec2 slow = body.xz-uFollower.zw;
        float first = 1.-smoothstep(.15,1.69,d);
        float second = 1.-smoothstep(.12,1.7,length(fast));
        float last = 1.-smoothstep(.21,1.86,length(slow));
        passing = first*level;
        release = level*rush*(1.-first)*max(second,last);
        vec2 away = body.xz*inversesqrt(.105+dot(body.xz,body.xz));
        float gather = (1.-smoothstep(.84,2.28,d))*(1.-first);
        part = away*level*(first*(.86+.36*rush)-.32*gather);
        part += level*rush*(.73*second*fast-.48*last*slow-.17*second*uFollower.xy);
        if (shoot || kind==1.) {
            // A passing arm folds the near edge first. Use the slower path
            // for the loaded tip, including a small counter-swing on braking.
            float tip = u*u;
            vec2 q = mix(fast,slow,.77*tip);
            float lag = smoothstep(.08,.78,length(uFollower.zw))*(1.-smoothstep(.23,1.63,length(q)));
            vec2 wave = q*.68-.29*uFollower.xy+.18*uFollower.zw;
            part += level*tip*(wave*lag-.26*rush*second*fast);
        }
        pin = (1.-smoothstep(.19,.97,d))*(1.-smoothstep(.08,.56,abs(body.y)))*(1.-uFlight.x);
        local = max(local,max(.71*passing,.55*release));
    }
    float energy = local;
    if (shoot && kind==26.) {
        float wind=t*(.085+.915*uResMotion);
        if (ink.z<.5) {
            float q=fract(.29*wind+phase);
            float bead=smoothstep(0.,.12,min(q,1.-q));
            p.y=ink.w+(p.y-ink.w)*bead+.7-1.4*q;
        } else {
            p+=vec3(.32*sin(.57*wind+phase),.48*cos(.81*wind+phase),.21*sin(.73*wind-phase));
        }
    } else if (shoot) {
        // The short stem is fixed at both ends: its rosette starts at the
        // upper socket. Leaves and beaded shoots are free at the far end.
        float bend = u*u*(2.-u);
        if (kind==2.) bend = 2.7*bend*(1.-u);
        float current = .84*t-dot(position.xz,vec2(.47,.32))-u*1.83;
        float flutter = sin(1.81*t+phase-3.5*u);
        vec3 flow = flex(anchor,u,touch);
        flow.xz += vec2(.115*sin(current)+.039*flutter,.073*cos(current*.83+.4*phase));
        flow.xz += .71*part;
        flow.y += .032*flutter-.16*passing+.072*release;
        // Limit stretch when a hand, shoulder and landing all coincide.
        flow *= inversesqrt(1.+dot(flow,flow));
        flow.y -= .33*dot(flow.xz,flow.xz);
        p += bend*flow;
        vNormal.y -= dot(normal,flow)*u*(4.-3.*u)*(kind==2. ? 0. : .7);
        vFilm.xy -= .35*bend*flow.xz;
        energy = max(local,.7*bend*length(flow));
    } else if (kind < .5) {
        float ease = smoothstep(.0,1.7,p.y)*ink.z;
        float curl=position.z*1.46+position.x*.82+u*6.-.52*t;
        float swell=-t*.37+12.*u+phase+1.03*position.z;
        float w=sin(curl);
        p += normal*ease*(.044*w+.078*sin(swell));
        vec3 grad=.044*cos(curl)*vec3(.82,0.,1.46);
        grad.z+=.08034*cos(swell);
        vNormal-=ease*(grad-normal*dot(grad,normal));
        p.x += ease*u*.15*sin(t*.41+u*4.);
        p.y += ease*(.133*sin(u*6.6+.48*t)+.035*w);
        p += normal*ease*(.087*release-.06*passing);
    } else if (kind < 1.5) {
        // Coincident rims and the two sides of a closed trumpet must have
        // the same phase even where the transverse UV wraps.
        float sway = sin(phase*.8+t*.57+dot(position.xz,vec2(.45,.33))-1.43*u);
        float breath = .45+.55*sin(t*.62+phase*.71-u*1.62);
        float spread = uPetals[int(ink.w)] * step(.8,ink.z);
        spread = max(spread,local);
        float bend = u*u*ink.z;
        if (ink.z>1.) bend *= sin(3.14159265*u);
        p.y += (.19*sway+.23*breath+spread*(.48+.53*u)-.57*release)*bend;
        p.z += (.24*breath+spread*.52)*bend;
        p.x += sin(t*.41+phase+u*.67)*bend*.14;
        vec3 flow = flex(anchor,u,touch);
        p += bend*flow;
        p.xz += part*(.74*min(u*u,bend*2.));
        vFilm.xy -= .42*bend*flow.xz;
        energy = max(spread,bend*length(flow));
    } else if (kind < 3.5) {
        energy = max(local,uPetals[int(ink.w)]*(1.-smoothstep(.35,2.5,p.y)));
        p.y += .045*energy*(1.-smoothstep(0.,.9,p.y));
    } else if (kind < 4.5) {
        float middle = smoothstep(0.,.4,u)*(1.-smoothstep(.63,1.,u));
        float top = smoothstep(.012,.32,u);
        float reach = mix(uGate.y,uGate.z,smoothstep(.27,.77,u));
        // Choose a side once when touched. A strand cannot pass through the
        // walker while the centre of the parting follows a sideways gesture.
        float side = ink.z < uSplit ? -1. : 1.;
        float gap = 1.28+.2*sin(3.1*u);
        float run = max(0.,side*(ink.z-uGate.x));
        float sweep = uGate.x-ink.z+side*sqrt(run*run+gap*gap);
        p.x += top*reach*sweep;
        p.x += (.048*sin(phase*.73+u*9.-t*1.04)+.074*sin(p.z*2.+t*.67))*middle;
        p.z += (.049*sin(t+phase+u*5.63)+.21*reach*cos(phase*.31)+.41*part.y)*middle;
        // Keep a sight line through the threads while the follow camera
        // is still on the far side of the curtain from the walker.
        vec2 hero=uWalker.xz+uOrigin.xz;
        vec2 eye=uEye.xz+uOrigin.xz;
        if ((eye.y+3.12)*(hero.y+3.12)<0. && abs(eye.y-hero.y)>.1) {
            float opening=mix(hero.x,eye.x,(-3.12-hero.y)/(eye.y-hero.y));
            float away=ink.z-opening;
            p.x += top*(1.-reach)*sign(away)*.87*(1.-smoothstep(.0,1.9,abs(away)));
        }
        float surge = pow(.5+.5*cos(17.4*u-3.2*t+phase),9.);
        p += normal*(ink.w*(.43*surge+.12*sin(u*45.-t*5.7))*middle);
        energy = max(local,reach);
    } else if (kind>6.5 && kind<7.5) {
        float belly=sin(3.14159265*u);
        float fall=sin(22.*u-3.7*t+phase);
        p.xz += vec2(.073*sin(.91*t+u*4.+phase),.051*cos(t+u*7.3+phase))*belly;
        p += normal*belly*(fall*.016+local*.085);
        p.xz += (part*1.06+.62*flex(anchor,u,touch).xz)*belly;
    }
    bool solid = !shoot && kind!=4. && kind!=7.;
    if (solid && (kind<.5 || kind>1.5)) {
        // Solid stems and user pours yield less than the loose fronds.
        p.xz += part*(kind>2.5 && kind<3.5 ? .37 : .19);
        p.y += .076*release-.044*passing;
    }
    vFilm.xy -= part*.36;
    vFilm.w = max(.53*passing,.45*release);
    // Do not let animated petal sway lift the support out from under a foot.
    if (solid) p = mix(p,anchor,pin);
    // Selection and collision use the unanimated surface. Test contact there,
    // then carry its pressure with the existing sway into both render passes.
    if (uTouchWorld.w>.001 && touch<1.47) {
        vec3 gap = anchor-uTouchWorld.xyz;
        float grip = uTouchWorld.w*(2.-uTouchWorld.w);
        if (shoot) grip *= smoothstep(0.,.38,u);
        else if (solid) grip *= 1.-pin;
        float cling = grip*(1.-smoothstep(.12,1.47,touch));
        vec3 tangent = gap-normal*dot(gap,normal);
        vec3 shear = cling*(.29*tangent+(.19+.08*sin(t*2.4-4.*touch))*cross(normal,gap));
        p -= shear;
        vFilm.xy += shear.xz+vec2(.23,-.54)*shear.y;
        press(p,gap,normal,vec2(0.),.49+.14*grip,.129,grip);
    }
    if (solid) {
        bool jump = uPulseInfo.y<.5 && uPulse.w!=0.;
        if (jump) bloom(p,anchor-uPulse.xyz);
        if (uImprint.w<.99 && uDrive.w<1.) {
            float load = (1.-smoothstep(.06,.99,uImprint.w))*(1.-uDrive.w)*(1.-uFlight.x);
            if (jump) load *= smoothstep(.04,.35,distance(uImprint.xyz,uPulse.xyz));
            vec3 gap = anchor-uImprint.xyz;
            load *= 1.-smoothstep(.13,.38,abs(dot(gap,normal)));
            press(p,gap,vec3(0.,1.,0.),uDrive.xy*(.39+.42*uDrive.z),
                  .433+.108*uDrive.z+.19*uImprint.w,.118,load);
        }
        if (uSkimPath[0].w>0.) skim(p,anchor);
        // The collision mesh holds the walker. Leave a small compressed
        // pad inside the depression instead of an air gap under the feet.
        if (vFilm.z<-.04 && pin>0.) {
            float fill = pin*(-.04-vFilm.z);
            p.y += fill;
            vFilm.z += fill;
            vNormal = mix(vNormal,normal,pin);
        }
    }
    vFilm.w = min(1.,vFilm.w);
    energy = max(energy,.71*vFilm.w);
    resonate(p,vNormal,energy,anchor,ink,uv,pin);
    vInk = vec4(kind,ink.yzw);
    vPos = p;
    vUv = uv;
    vLayersA = vLayersB = vec4(0.);
    if (kind==8.) {
        // Translate into the floating frame before undoing the pull.
        // Rest height, uncut depth and exposed fraction occupy ink.yzw.
        vUv = anchor.xz+uv;
        vec4 a = portions(uv1.x), b = portions(uv1.y);
        float total = max(1.,dot(a+b,vec4(1.)));
        vLayersA = a/total;
        vLayersB = b/total;
    }
    vEnergy = energy;
    gl_Position = projectionMatrix * viewMatrix * vec4(p,1.);
}
