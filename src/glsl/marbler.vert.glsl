uniform float uTime;
uniform vec4 uGait; // pace, lateral transfer, contralateral swing, longitudinal drag
uniform vec4 uAim;  // local reach, lateral drag
uniform vec4 uDrive;
uniform vec4 uFlight;
uniform vec4 uSpring; // compression, carried vertical speed, slow trail in body space
uniform vec2 uIncline;
uniform vec4 uLeftStep, uRightStep;
uniform vec4 uLeftArm, uRightArm;
attribute vec4 ink;
varying vec3 vPos;
varying vec3 vNormal;
varying vec3 vRest;
varying float vPart;
varying vec2 vExpression;

mat2 swivel(float angle) {
    float c = cos(angle), s = sin(angle);
    return mat2(c,s,-s,c);
}
vec3 rotateArm(vec3 p, vec4 q) {
    return p+2.*cross(q.xyz,cross(q.xyz,p)+q.w*p);
}

void main() {
    vec3 p = position, n = normal;
    float kind = ink.x, side = ink.y;
    float t = uTime, pace = uGait.x, stepSide = uGait.y;
    float breath = sin(2.07*t);
    vec2 drag = vec2(uAim.w,uGait.w);
    float air = uFlight.x, velocity = air*uSpring.y, press = uSpring.x;
    float tuck = air*(1.-uSpring.y*uSpring.y);
    float glide = uDrive.w*(1.-air), sprint = uDrive.z*(1.-uDrive.w)*(1.-air);
    float rush = sprint+glide;
    float swing = uGait.z;
    // Walking vaults over the supporting leg; running compresses it. Keep
    // the head quieter than the hips and put the roll on the loaded shoulder.
    float weight = stepSide*stepSide-swing*swing;
    float bounce = mix(.018,-.031,sprint)*weight+.012*stepSide*swing;
    float bob = .011*breath+bounce-.012*pace-.019*sprint-.146*glide+.059*tuck-.097*press;
    float lean = .044*stepSide+.009*sin(t*1.37)+.073*uAim.x+glide*(.085+.035*sin(4.*t))-.057*tuck;
    float sweep = -.056*pace+.078*uAim.z+.009*weight;
    float twist = (.136+.084*sprint)*swing+.032*sin(t*.96)+.22*uAim.x+.23*glide;
    twist += .21*tuck-.095*velocity;
    float bank = -.18*drag.x+.055*uSpring.z;
    vec3 anchor = vec3(lean+bank,bob,sweep+.076*drag.y);
    // Shorten the trunk between hip and collar. The head and shoulder sockets
    // ride the corresponding sections, leaving the visor itself undistorted.
    vec2 hunch = vec2(-.105*sprint-.412*glide,-.4*sprint-.49*glide);
    hunch += vec2(.21*max(velocity,0.)-.092*tuck-.17*press,-.26*pace*air-.136*press);
    hunch += vec2(-1.15*bounce,-.17*drag.y+.037*weight);
    float spread = 1.+.21*press-.092*max(velocity,0.)-.46*bounce;
    float rollBody = (.041+.046*sprint)*stepSide+1.1*bank;
    float pivot = 0.;
    if (kind < .5) {
        // The hem billows behind the hips; the scallops catch up last.
        float free = 1.-smoothstep(.32,.76,p.y);
        float back = smoothstep(-.1,.22,p.z);
        float wave = sin(t*2.65+p.x*13.+p.y*7.+swing);
        pivot = (p.y-.4)*hunch.y;
        p.y += (p.y-.4)*hunch.x;
        p.xz *= spread*(1.+.013*breath+.038*wave*free);
        n.xz /= spread;
        n.y = (n.y-n.z*hunch.y)/(1.+hunch.x);
        p.xz += drag*free*(.18+.21*back);
        float tail = (.135*sprint+.44*glide+.16*air)*(1.+.26*wave);
        p.z += free*back*(.035+.16*pace+.032*wave+tail);
        p.y += free*(.016*wave+.065*pace*back-.078*glide*back-.071*velocity+.045*tuck);
        // The rear scallop clears the rising heel on that side, revealing
        // the stride from the chase camera. Fold it back into the other hip.
        p.y += free*sprint*(.073*back-.16*p.x*swing);
        p.x *= 1.+free*glide*.42;
        p.x -= free*(.058*stepSide+.037*swing+.021*sin(2.35*t));
        twist *= 1.-1.8*free;
        rollBody *= 1.-1.45*free;
    } else if (kind < 1.5) {
        float crest = smoothstep(1.25,1.55,p.y);
        p.x += crest*(.022*sin(t*2.15+p.y*6.)-.038*stepSide);
        p.z += crest*(.092*pace+.024*sin(t*2.48));
        p.y += crest*(.018*cos(2.15*t-3.*p.x)-.039*pace);
        // Stretch the flick into a curling ribbon. Tip the cross sections
        // into the stream as well, or the stretched curl goes paper thin.
        float f = clamp((position.y-1.215)/.31,0.,1.);
        float c = f*f*(3.-2.*f), dc = 6.*f*(1.-f)/.31;
        float phase = 5.8*t-5.*c;
        float trail = rush+.72*air;
        float arc = .122*trail+.09*tuck, lengthen = .52*sprint+1.01*glide+air*(.23+.36*pace);
        float lower = -.089*sprint+.12*glide+.68*trail*(p.z-.135)+.146*velocity+.092*press;
        lower += .043*sprint*weight;
        // The heavy cheek stays round. Only the taper lashes across a turn
        // and pours forward as the body brakes. Tilt its normals with it.
        vec2 lag = drag*vec2(.73,.48)+uSpring.zw*vec2(.38,.096);
        lag.x -= (.066+.056*sprint)*stepSide+.075*sprint*swing;
        p += c*vec3(arc*sin(phase)+c*lag.x,-lower,lengthen+c*lag.y);
        float slope = arc*(sin(phase)-5.*c*cos(phase))+2.*c*lag.x;
        float trailSlope = lengthen+2.*c*lag.y;
        float roll = .68*trail*c;
        n.y = (n.y-dc*(n.x*slope+n.z*trailSlope))/max(.28,1.+dc*(roll*trailSlope-lower));
        n.z += roll*n.y;
        mat2 tilt = swivel(.039*sin(t*1.22)+.029*swing-.11*uAim.x+.116*glide+.108*tuck-.57*bank);
        mat2 nod = swivel(.022*breath-.054*pace+.21*uAim.y-.063*sprint+.061*glide+.14*velocity-.11*press+.11*drag.y);
        vec3 chin = vec3(0.,.86,0.);
        p -= chin;
        p.xy = tilt*p.xy;
        n.xy = tilt*n.xy;
        p.yz = nod*p.yz;
        n.yz = nod*n.yz;
        p += chin;
        p.y += .46*hunch.x;
        pivot = .46*hunch.y;
        anchor.x -= .022*stepSide;
        twist = .06*sin(t*.72)+.025*stepSide+.62*uAim.x-.48*bank;
        rollBody = 0.;
    } else if (kind < 2.5) {
        vec4 foot = side < 0. ? uLeftStep : uRightStep;
        mat2 pitch = mat2(foot.w,foot.z,-foot.z,foot.w);
        vec2 ankle = vec2(.082,0.);
        vec3 shoe = vec3(p.x,pitch*(p.yz-ankle)+ankle+foot.yx);
        mat2 pelvis = swivel(-.63*twist);
        vec3 hip = p+anchor;
        hip.xz = pelvis*p.xz+anchor.xz;
        hip.y += .43*foot.y+.48*rollBody*p.x;
        // Only the calf interpolates. The entire shoe keeps its rigid rock,
        // and the thigh goes up inside the hem instead of folding at the knee.
        float f = clamp((p.y-.132)/.308,0.,1.);
        float straight = mix(.38*pace,.86,rush+air);
        float w = mix(f*f*(3.-2.*f),f,straight);
        float knee = (.28+.19*sprint)*foot.y+glide*(side<0. ? .206 : .082)+.058*press+.072*tuck;
        vec3 bend = vec3(side*(.21*foot.y+.037*press),.052*foot.y,-knee);
        p = mix(shoe,hip,w)+4.*w*(1.-w)*bend;
        // Cofactors of the same bent path: the lacquer follows the curved
        // shin, without an abrupt normal change at ankle or knee.
        float dw = mix(6.*f*(1.-f),1.,straight)*step(.132,position.y)*step(position.y,.44)/.308;
        vec3 dx = mix(vec3(1.,0.,0.),vec3(pelvis[0].x,.48*rollBody,pelvis[0].y),w);
        vec3 dy = mix(vec3(0.,pitch[0]),vec3(0.,1.,0.),w)+dw*(hip-shoe+4.*(1.-2.*w)*bend);
        vec3 dz = mix(vec3(0.,pitch[1]),vec3(pelvis[1].x,0.,pelvis[1].y),w);
        n = cross(dy,dz)*n.x+cross(dz,dx)*n.y+cross(dx,dy)*n.z;
        anchor = vec3(0.);
        rollBody = twist = 0.;
    } else {
        vec3 shoulder = vec3(side*.213,.735,0.);
        vec4 q = side < 0. ? uLeftArm : uRightArm;
        // Draw out the sleeves along their own axis before swinging them.
        // The neck of each strand flexes; the round end carries its weight.
        vec3 local = p-shoulder;
        float f = clamp(-local.y/.417,0.,1.);
        float stretch = 1.+.37*sprint+1.34*glide+.54*air+.17*abs(velocity);
        float elbow = .038*pace+.066*sprint+.053*air;
        float lag = side*stepSide*(.058+.103*sprint)+.096*drag.y;
        lag += (.023*rush+.086*air)*sin(t*5.2+side);
        // An outward elbow and a drooping cuff. The lag is strongest as
        // the shoulder changes speed, with opposite signs on the two arms.
        float flare = side*elbow*16.*f*f*(1.-f)*(1.-f);
        float lateral = .11*drag.x+.067*uSpring.z;
        local.x += flare+f*f*lateral;
        local.z += f*f*(lag+elbow*(1.35-2.35*f));
        local.y *= stretch;
        float dx = side*elbow*32.*f*(1.-f)*(1.-2.*f)+2.*f*lateral;
        float dz = f*(2.*lag+elbow*(2.7-7.05*f));
        n.y = (n.y+(n.x*dx+n.z*dz)/.417)/stretch;
        shoulder.x *= spread;
        p = shoulder+rotateArm(local,q);
        p.y += .335*hunch.x;
        pivot = .335*hunch.y;
        n = rotateArm(n,q);
    }
    mat2 turnBody = swivel(twist);
    p.xz = turnBody*p.xz;
    n.xz = turnBody*n.xz;
    p.y -= rollBody*p.x;
    n.x += rollBody*n.y;
    p.z += pivot;
    p += anchor;
    // Both sandals contact the measured plane. Let the calves and low folds
    // absorb the grade, leaving the shoulders and head level on steep banks.
    vec2 grade = uIncline*(1.-smoothstep(.132,.7,position.y));
    p.y += dot(grade,p.xz);
    n.xz -= grade*n.y;
    vRest = position;
    vPart = kind;
    vExpression = vec2(velocity,press);
    vPos = (modelMatrix*vec4(p,1.)).xyz;
    vNormal = mat3(modelMatrix)*n;
    gl_Position = projectionMatrix*viewMatrix*vec4(vPos,1.);
}
