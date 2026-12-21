uniform sampler2D uField;
uniform vec2 uFieldCenter;
uniform float uFieldSpan, uEncoded, uSoilTime;
uniform vec3 uWalker;
uniform vec4 uPlot;
attribute vec3 aRoot;
attribute vec4 aForm, aPose;
varying vec3 vPos, vNormal, vLocal;
varying vec4 vDetails;

void main() {
    vec3 seat = (modelMatrix*vec4(aRoot,1.)).xyz;
    // Follow the same moving surface as the bed, but sample once at the
    // plant's root so that a rolling bank cannot separate a cap and stem.
    vec2 st = (seat.xz-uFieldCenter)/uFieldSpan+.5;
    float h = textureLod(uField,st,0.).b;
    seat.y += mix(h,(h*255.-128.)*.27/127.,uEncoded)+swell(inkSpace(seat.xz),seat.xz);
    float kind = aForm.w, hue = aPose.z;
    vec2 center = modelMatrix[3].xz;
    bool growing = uPlot.w==2. && distance(center,uPlot.xz)<.01;
    float growth = growing ? smoothstep(0.,.68,uSoilTime-aPose.w) : 1.;
    float lod = 1.-smoothstep(23.,32.,distance(center,uWalker.xz));
    vec3 size = aForm.xyz;
    vec3 p = position*size;
    vec3 n = position/size;
    float t = .5+.5*position.y;
    // Taper a rounded section towards its crown. Transform the normal by
    // the inverse transpose of each warp to keep ribbons of light intact.
    float taper = kind<1.5 ? .28*hue-.19 : kind<2.5 ? -.43 : kind<3.5 ? -.28 : kind<4.5 ? -.55 : 0.;
    float width = 1.+taper*position.y;
    n.xz /= width;
    n.y -= taper*dot(n.xz,p.xz)/size.y;
    p.xz *= width;
    if (kind<1.5) {
        float lean = .36*hue-.18;
        p.y += lean*p.x;
        n.x -= lean*n.y;
    } else if (kind<2.5) {
        float curl = .48+1.36*hue;
        p.z += size.y*(curl*t*t+.117*position.x*position.x);
        float cup = .234*position.x*size.y/(size.x*width);
        n.x -= cup*n.z;
        n.y -= (curl*t-cup*taper*position.x*size.x/size.y)*n.z;
    } else if (kind<4.5) {
        if (kind>3.5 && p.y<0.) {
            p.y *= .43;
            n.y /= .43;
        }
        float lean = .18+.3*hue;
        p.z += lean*(p.y+aPose.y);
        n.y -= lean*n.z;
    } else {
        // Both tips of a golden root dive back down below the loam.
        float arch = position.x*position.x;
        p.y += (.43-2.35*arch)*size.y;
        p.z += (2.9*arch-.62)*size.z;
        n.x -= 2.*position.x*(-2.35*size.y*n.y+2.9*size.z*n.z)/size.x;
    }
    p.y += aPose.y;
    float c = cos(aPose.x), s = sin(aPose.x);
    mat2 frame = mat2(c,-s,s,c);
    p.xz = frame*p.xz;
    n.xz = frame*n.xz;
    vNormal = normalize(mat3(modelMatrix)*n);
    vPos = seat+mat3(modelMatrix)*p*(growth*lod);
    vLocal = position;
    vDetails = vec4(kind,hue,p.y,growth);
    gl_Position = projectionMatrix*viewMatrix*vec4(vPos,1.);
}
