uniform sampler2D uField;
uniform float uFieldSpan, uEncoded, uLevel, uTexel;
uniform mat4 uReflectedView;
uniform vec2 uFieldCenter;
uniform vec3 uWalker, uLeftFoot, uRightFoot;
uniform vec4 uFlight, uFollower, uDrive;
attribute vec2 canopy;
varying vec2 vCanopy;
#ifndef USE_UV1
attribute vec2 uv1;
#endif
flat varying vec2 vTerrace;
varying vec3 vPos, vBank;
varying vec4 vMirror;
varying vec2 vSource;

float heightAt(vec2 st) {
    float h = textureLod(uField,st,0.).b;
    return mix(h,(h*255.-128.)*.27/127.,uEncoded);
}

// Weight and horizontal gradient of a wet contact. Distance to the support
// plane cuts off the lower deck without slicing through an inclined sole.
vec3 cling(vec3 pos,vec3 foot) {
    vec3 d = pos-foot;
    float seal = 1.-smoothstep(.043,.24,abs(dot(d,normal)));
    float w = max(0.,1.-4.25*dot(d.xz,d.xz));
    return seal*vec3(w*w,-17.*w*d.xz);
}

void main() {
    vec3 pos = (modelMatrix*vec4(position,1.)).xyz;
    vec2 xz = pos.xz;
    vec2 st = (xz-uFieldCenter)/uFieldSpan+.5;
    float h = heightAt(st);
    vBank = normal;
    vCanopy = canopy;
    // The whole triangle belongs to one bed or none, never a blend of
    // centres. Zero is the constant secondary UV of unplanted cells.
    vTerrace = uv1.x>0. ? xz+(uv1-8.) : vec2(1.e4);
    vec3 gap = pos-uWalker;
    if (dot(gap,gap)<4. && abs(gap.y)<1.42 && uFlight.x<1.) {
        // The moving contact patch is finer than the bed grid. Bring a
        // little paint up to each sole, without levelling the whole crater.
        float ground = (1.-uFlight.x)*(1.-uFlight.w);
        vec3 a = cling(pos,uLeftFoot), b = cling(pos,uRightFoot);
        float w = a.x+b.x-a.x*b.x;
        vec2 dw = a.yz*(1.-b.x)+b.yz*(1.-a.x);
        float rise = max(0.,-h-.035);
        vec2 grad = dw*(rise+.174-.4*w);
        if (rise>0. && w>0.) {
            // The fragment adds the full field gradient; remove exactly
            // the part screened by contact with the supporting film.
            vec2 dx = vec2(uTexel,0.);
            grad -= w*vec2(heightAt(st+dx)-heightAt(st-dx),heightAt(st+dx.yx)-heightAt(st-dx.yx))
                    /(2.*uFieldSpan*uTexel);
        }
        h += ground*w*(rise+.174-.2*w);
        // The bow gathers ahead of the torso, then curls around the sides.
        // Stored follower positions make it swing over on a fast reversal.
        float speed = length(uFollower.xy);
        vec2 axis = -uFollower.xy/max(.04,speed), side = vec2(-axis.y,axis.x);
        float y = dot(gap.xz,axis), x = dot(gap.xz,side);
        float bow = y-.48+.67*x*x;
        float gate = smoothstep(.025,.38,speed)*(1.-smoothstep(.09,.41,abs(dot(gap,normal))));
        float gather = (.084+.041*uDrive.z)*gate*exp(-7.*bow*bow-1.87*x*x);
        h += ground*gather;
        grad -= gather*(14.*bow*(axis+1.34*x*side)+3.74*x*side);

        // A second, lower fold catches the outgoing bow. It widens as the
        // slow path falls behind, then rolls back in around the planted feet.
        // Keep this transient off the soles and differentiate its wet lip.
        float drag = length(uFollower.zw);
        if (drag>.055) {
            vec2 back = uFollower.zw/drag;
            vec2 across = vec2(-back.y,back.x);
            float along = dot(gap.xz,back);
            float lateral = dot(gap.xz,across);
            float spread = smoothstep(.055,1.75,drag);
            float offset = along-.44-.29*spread;
            float radius = .55+.21*spread+.19*offset;
            float edge = abs(lateral)-radius;
            float load = smoothstep(.055,.64,drag)*(1.-smoothstep(.09,.37,abs(dot(gap,normal))));
            load *= (1.-smoothstep(2.56,4.,dot(gap,gap)))*(1.-smoothstep(1.1,1.42,abs(gap.y)));
            float roll = load*exp(-4.8*offset*offset)*(.043+.043*spread);
            float rim = roll*exp(-15.*edge*edge);
            float dip = -.51*roll*exp(-13.*(edge+.32)*(edge+.32));
            float fold = rim+dip;
            float slope = -30.*edge*rim-26.*(edge+.32)*dip;
            vec2 bank = slope*(sign(lateral)*across-.19*back)-9.6*offset*fold*back;
            h += ground*(1.-w)*fold;
            grad += (1.-w)*bank-dw*fold;
        }
        vBank = normalize(normal-vec3(grad.x,0.,grad.y)*(normal.y*ground));
    }
    vMirror = uReflectedView * vec4(pos.x,uLevel,pos.z,1.);
    vSource = uv+modelMatrix[3].xz;
    float bend = swell(inkSpace(vSource),vSource);
    vPos = pos+vec3(0.,bend+h,0.);
    gl_Position = projectionMatrix * viewMatrix * vec4(vPos,1.);
}
