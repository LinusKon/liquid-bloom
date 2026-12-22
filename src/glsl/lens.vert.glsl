uniform vec2 uPixel;

attribute vec3 aPos;
attribute vec3 aVel;
attribute vec4 aParams; // radius, fade, stretch/pinch, kind (0 bead, 1 spray, 2 neck)
attribute vec4 aAnim;   // x: seed, y: phase, z: accent, w: proximity (1 near enamel)
attribute vec3 aOrigin;
attribute vec3 aDye;
varying vec3 vDye;

varying vec2 vQuad;
varying vec2 vDir;
varying vec2 vSide;
varying vec2 vAspect;
varying vec2 vCenterUv;
varying vec2 vBaseUv;
varying float vBaseValid;
varying vec2 vRadUv;
varying float vRadPx;
varying float vAa;
varying vec3 vViewPos;
varying vec4 vParams;
varying vec4 vAnim;
varying float vVelLen;

void main() {
  float radius = aParams.x;
  float lifeFade = aParams.y;
  vec4 mvCenter = modelViewMatrix * vec4(aPos, 1.0);
  float depth = -mvCenter.z;

  if (depth <= max(0.16, radius * 1.35) || radius <= 0.001 || lifeFade <= 0.004) {
    gl_Position = vec4(2., 2., 2., 1.);
    return;
  }

  float projX = abs(projectionMatrix[0][0]);
  float projY = abs(projectionMatrix[1][1]);
  vec2 radUv = vec2(radius * projX, radius * projY) / depth * 0.5;
  float radPx = radUv.y / max(uPixel.y, 1e-6);

  vec4 clipCenter = projectionMatrix * mvCenter;
  vec2 centerUv = (clipCenter.xy / max(clipCenter.w, 1e-5)) * 0.5 + 0.5;

  vec4 mvBase = modelViewMatrix * vec4(aOrigin, 1.0);
  vec2 baseUv = centerUv;
  float baseValid = 0.0;
  if (-mvBase.z > 0.12) {
    vec4 clipBase = projectionMatrix * mvBase;
    baseUv = (clipBase.xy / max(clipBase.w, 1e-5)) * 0.5 + 0.5;
    float inside = step(0.02, baseUv.x) * step(baseUv.x, 0.98)
      * step(0.02, baseUv.y) * step(baseUv.y, 0.98);
    baseValid = inside * smoothstep(0.12, 0.45, -mvBase.z);
  }

  vec3 viewVel = mat3(modelViewMatrix) * aVel;
  float velLen = length(viewVel.xy);
  float st = clamp(aParams.z, -0.35, 0.85);
  vec2 dir = st > 0.005 && velLen > 0.06 ? viewVel.xy / velLen : vec2(0.0, 1.0);
  vec2 side = vec2(dir.y, -dir.x);

  float lenScale = 1.0 + max(st, 0.0) * 0.58 + min(st, 0.0) * 0.42;
  float widScale = 1.0 / sqrt(max(lenScale, 0.42));
  float pad = 1.38;
  vec2 quad = position.xy * pad;

  float drawRadius = max(radius, depth * uPixel.y / max(projY, 0.1) * 0.65);
  vec2 offset = side * (quad.x * drawRadius * widScale) + dir * (quad.y * drawRadius * lenScale);
  mvCenter.z += min(radius * 0.14, depth * 0.12);
  vec4 mvPos = vec4(mvCenter.xy + offset, mvCenter.z, 1.0);

  vQuad = quad;
  vDir = dir;
  vSide = side;
  vAspect = vec2(lenScale, widScale);
  vCenterUv = centerUv;
  vBaseUv = baseUv;
  vBaseValid = baseValid;
  vRadUv = radUv;
  vRadPx = radPx;
  vAa = 1.0 / max(radPx, 0.75);
  vViewPos = mvPos.xyz;
  vParams = aParams;
  vAnim = aAnim;
  vVelLen = velLen;
  vDye = aDye;

  // Project a strip between the pinned contact and the moving bead. Both
  // ends keep their own depth so the skirt disappears into the picked slope.
  if (aParams.w > 1.5) {
    vec2 axis = mvCenter.xy - mvBase.xy * depth / max(-mvBase.z, 0.1);
    float span = length(axis);
    if (-mvBase.z < 0.12 || span < radius * 0.45) {
      gl_Position = vec4(2., 2., 2., 1.);
      return;
    }
    vSide = vec2(axis.y, -axis.x) / span;
    vQuad = vec2(position.x * 1.28, position.y * 0.5 + 0.5);
    mvPos = mix(mvBase, mvCenter, vQuad.y);
    mvPos.xy += radius * vQuad.x * vSide;
    mvPos.z += radius * (0.08 - 0.26 * vQuad.y);
  }

  gl_Position = projectionMatrix * mvPos;
}
