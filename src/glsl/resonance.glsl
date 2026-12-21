uniform float uResCount;
uniform vec4 uResBounds;    // xyz: active wave hull center (floating frame), w: radius squared
uniform vec4 uResWave[3];   // xyz: wave origin (floating frame), w: age in seconds
uniform vec3 uResParams[3]; // force, reach in metres, propagation speed
uniform float uResMotion;
uniform vec4 uPluck; // string phase, age, loudness, side

void resonate(inout vec3 p, inout vec3 n, inout float energy, vec3 anchor, vec4 inkData, vec2 surfaceUV, float pin) {
    if (inkData.x==7. && uPluck.y<1.25 && abs(inkData.y-uPluck.x)<.0001) {
        float bell = sin(3.14159265*surfaceUV.x);
        float env = uPluck.z*exp(-3.1*uPluck.y);
        float travel = sin(29.*uPluck.y+1.6*bell)*bell;
        float lift = surfaceUV.x-.94+uPluck.y*2.1;
        float glint = exp(-91.*lift*lift);
        float dir = uPluck.w<0. ? -1. : 1.;
        p.xz += vec2(cos(inkData.w),sin(inkData.w))*(dir*.31*travel*env*uResMotion);
        p += n*(.052*bell*glint*uPluck.z*uResMotion);
        energy = max(energy,min(1.,env*(.45+.52*bell)+glint*.91*uPluck.z)*(.62+.38*uResMotion));
    }
    if (uResCount < 0.5) return;
    vec3 bGap = anchor - uResBounds.xyz;
    if (dot(bGap, bGap) > uResBounds.w) return;

    float kind = abs(inkData.x);
    if ((kind > 7.5 && inkData.x>=0.) || (kind > 4.5 && kind < 6.5)) return;

    bool shoot = inkData.x < 0.;
    bool isPetal = !shoot && kind > 0.5 && kind < 1.5;
    bool isStem = !shoot && kind > 1.5 && kind < 2.5;
    bool isNectar = !shoot && kind > 2.5 && kind < 3.5;
    bool isVeil = !shoot && kind > 3.5 && kind < 4.5;
    bool isString = !shoot && kind > 6.5 && kind < 7.5;
    bool isShortShoot = shoot && kind > 1.5 && kind < 2.5;
    bool solid = !shoot && !isVeil && !isString;

    float u = surfaceUV.x;
    float v = surfaceUV.y;
    float phase = inkData.y;
    float motion = uResMotion;

    float bend = 0.;
    if (shoot) {
        bend = u * u * (2. - u);
        if (isShortShoot) bend = 2.7 * bend * (1. - u);
    } else if (isPetal) {
        bend = u * u * min(inkData.z, 1.15);
        // Stretched hem petal (ink.z > 1) stays pinned at both heart and meniscus lip.
        if (inkData.z > 1.) bend *= sin(3.14159265 * u);
    } else if (isString) {
        bend = sin(3.14159265 * u);
    } else if (isNectar) {
        bend = 0.25 + 0.55 * smoothstep(0., 0.85, anchor.y);
    } else if (isStem) {
        bend = 0.14 * smoothstep(0.05, 0.9, u);
    } else if (isVeil) {
        bend = 0.45 * smoothstep(0., 0.35, u) * (1. - smoothstep(0.68, 1., u));
    }

    // Small propagation lag carries the opening light along veins into the tips.
    float uLag = isString ? 0.08 * abs(u - 0.5)
               : (isPetal || shoot) ? 0.16 * u
               : isStem ? 0.18 * u
               : 0.04 * u;
    float veinOffset = 0.02 * sin(phase * 1.7 + v * 6.2831853);
    float kindGain = isString ? 0.86
                   : isNectar ? 0.72
                   : isPetal ? 0.66
                   : shoot ? 0.62
                   : isStem ? 0.54
                   : kind < 0.5 ? 0.24
                   : 0.36;

    float resEnergy = 0.;
    vec3 resShift = vec3(0.);
    vec2 resTilt = vec2(0.);

    for (int i = 0; i < 3; ++i) {
        if (float(i) >= uResCount) break;
        vec4 w = uResWave[i];
        vec3 par = uResParams[i];
        vec3 gap = anchor - w.xyz;
        float dist2 = dot(gap, gap);
        float maxR = par.y;
        if (dist2 >= maxR * maxR) continue;

        float dist = sqrt(dist2);
        float speed = max(0.5, par.z);
        float age = w.w - dist / speed - uLag;
        if (age <= 0. || age >= 1.35) continue;

        float reach = 1. - smoothstep(maxR * 0.45, maxR, dist);
        float attack = smoothstep(0., 0.085, age);
        float decay = exp(-3.1 * age);
        float fade = 1. - smoothstep(0.95, 1.35, age);
        float env = par.x * reach * attack * decay * fade;

        // Narrow bright ribbon travelling from vein base to tip.
        float kink = 0.;
        if (isPetal || shoot || isStem) {
            float kd = u - clamp(age * 1.45, 0., 1.15) + veinOffset;
            kink = exp(-kd * kd * 26.) * (0.45 + 0.55 * sin(3.14159265 * clamp(u, 0., 1.)));
        } else if (isString) {
            float sd = (1. - abs(2. * u - 1.)) - clamp(1. - age * 1.6, 0., 1.);
            kink = exp(-sd * sd * 18.);
        } else if (isNectar) {
            float nd = age - 0.16;
            kink = exp(-nd * nd * 32.);
        }

        resEnergy = max(resEnergy, env * kindGain * (0.62 + 0.68 * kink));

        if (motion > 0.001 && bend > 0.001) {
            vec2 dirXZ = gap.xz * inversesqrt(0.16 + dot(gap.xz, gap.xz));
            if (isString) {
                float osc = sin(22. * age + phase * 0.4) * exp(-2.4 * age);
                float pluck = 0.21 * par.x * reach * attack * osc * fade * bend;
                resShift += n * (pluck * 0.72);
                resShift.xz += dirXZ * (pluck * 0.48);
                resTilt += dirXZ * (pluck * 0.16);
            } else {
                float flexWave = sin(7.8 * age - 1.15 * u) * exp(-2.1 * age);
                float amp = par.x * reach * attack * fade * bend;
                float lift = isPetal ? 0.29 * amp * (0.45 + 0.55 * kink) * exp(-1.8 * age)
                           : shoot ? 0.18 * amp * (flexWave + 0.35 * kink)
                           : isNectar ? 0.12 * amp * sin(10.5 * age)
                           : 0.06 * amp * flexWave;
                resShift.xz += dirXZ * (0.34 * amp * flexWave);
                resShift.y += lift;
                resShift += n * (0.042 * amp * kink * (isPetal ? 1. : 0.65));
                resTilt += dirXZ * (0.14 * amp * kink);
            }
        }
    }

    if (resEnergy <= 0.001 && dot(resShift, resShift) <= 0.000001) return;

    if (motion > 0.001) {
        float lock = solid ? (1. - pin) : 1.;
        float sLen2 = dot(resShift, resShift);
        if (sLen2 > 0.36) resShift *= inversesqrt(sLen2) * 0.6;
        p += resShift * lock;
        vec3 nt = n + vec3(resTilt.x, 0., resTilt.y) * lock;
        float nl2 = dot(nt, nt);
        if (nl2 > 1e-6) n = nt * inversesqrt(nl2);
    }

    float eScale = motion > 0.001 ? 1. : 0.42;
    resEnergy = min(0.76, resEnergy * eScale);
    energy = max(energy, resEnergy + 0.14 * resEnergy * max(0., 1. - energy));
}
