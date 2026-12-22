uniform sampler2D uGlass;
uniform vec2 uPixel;
uniform float uReduced;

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

float softbox(vec3 refl, vec3 lightDir, float halfW, float halfH, float cornerR, float aa) {
  float d = dot(refl, lightDir);
  if (d <= 0.12) return 0.0;
  vec3 upRef = abs(lightDir.y) < 0.92 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
  vec3 t = normalize(cross(upRef, lightDir));
  vec3 b = cross(lightDir, t);
  vec2 uv = vec2(dot(refl, t), dot(refl, b)) / d;
  vec2 q = abs(uv) - vec2(halfW, halfH) + vec2(cornerR);
  float dist = length(max(q, vec2(0.0))) + min(max(q.x, q.y), 0.0) - cornerR;
  return 1.0 - smoothstep(-aa, aa, dist);
}

void main() {
  float radius = vParams.x;
  float lifeFade = vParams.y;
  float st = clamp(vParams.z, -0.35, 0.85);
  float kind = vParams.w;

  float seed = vAnim.x;
  float phase = vAnim.y;
  float accent = vAnim.z;
  float prox = vAnim.w;

  bool loaded = max(vDye.r, max(vDye.g, vDye.b)) > 0.0;
  vec2 screenUv = gl_FragCoord.xy * uPixel;
  vec2 uvMin = uPixel * 1.5;
  vec2 uvMax = vec2(1.0) - uvMin;
  float px = clamp(vAa, 0.0025, 0.85);
  if (kind > 1.5) {
    // A broad foot, then a narrowing waist. After it parts the two lips
    // retract separately rather than fading the whole column at once.
    float t = vQuad.y;
    float pinch = vParams.z;
    float foot = (1.0 - t) * (1.0 - t);
    float waist = t - 0.4 - 0.17 * pinch;
    float recoil = smoothstep(0.78, 1.0, pinch);
    float width = 0.12 + 0.94 * foot * foot + 0.86 * t * t * t
      - 0.29 * pinch * exp(-22.0 * waist * waist) - recoil * 0.31;
    float x = vQuad.x + 0.095 * sin(phase + 5.0 * t) * t * (1.0 - t);
    float alpha = (1.0 - smoothstep(-px, px, abs(x) - width)) * lifeFade * (1.0 - recoil);
    if (alpha < 0.02) discard;
    float across = x / max(width, px);
    float thick = sqrt(max(0.0, 1.0 - across * across));
    vec3 bg = texture2D(uGlass, screenUv).rgb;
    vec3 through = texture2D(uGlass, clamp(screenUv - vSide * vRadUv * x * 0.68, uvMin, uvMax)).rgb;
    vec3 dye = loaded ? vDye : through;
    vec3 lip = mix(through * 0.76, dye * (0.54 + 0.63 * thick), 0.46 + 0.42 * thick);
    float line = across - 0.42 - 0.16 * sin(phase + t * 4.0);
    lip += vec3(1.0, 0.95, 0.84) * (0.76 * exp(-60.0 * line * line) + 0.22 * (1.0 - thick));
    gl_FragColor = vec4(mix(bg, lip, alpha), 1.0);
    return;
  }

  vec2 p = vQuad;
  float ang = atan(p.y, p.x + 1e-6);

  float wobbleAmp = mix(0.040, 0.010, uReduced)
    * (1.0 - 0.35 * kind)
    * (0.65 + 0.35 * accent);
  float wobble = wobbleAmp * (
    sin(ang * 2.0 + phase * 1.10 + seed * 6.2831853) * 0.65
    + sin(ang * 3.0 - phase * 0.85 + seed * 19.31) * 0.35
  );

  float tailAmt = clamp(st, 0.0, 0.85) * smoothstep(0.06, 0.32, vVelLen);
  float belly = 1.0
    + tailAmt * 0.09 * smoothstep(-0.15, 0.70, p.y)
    - tailAmt * 0.28 * (1.0 - smoothstep(-1.0, 0.35, p.y));
  vec2 pd = vec2(p.x / max(belly, 0.58), p.y);
  float pLen = length(pd);
  float targetR = 1.0 + wobble;
  float sdf = pLen - targetR;

  if (sdf > px * 0.75) discard;
  float edgeCov = 1.0 - smoothstep(-px * 0.85, px * 0.65, sdf);
  float cov = edgeCov * lifeFade;
  if (cov < 0.02) discard;

  float r = clamp(pLen / max(targetR, 0.5), 0.0, 1.0);
  vec2 pUnit = pd / max(pLen, 1e-5);

  float zSphere = sqrt(max(0.0, 1.0 - r * r));
  float rimSteep = 1.0 + 0.22 * smoothstep(0.68, 0.98, r);
  float capAmp = mix(0.024, 0.006, uReduced)
    * (0.55 + 0.45 * accent)
    * smoothstep(1.8, 7.0, vRadPx);
  vec2 capGrad = vec2(
    cos(p.x * 5.2 + phase * 1.35 + seed * 11.3),
    sin(p.y * 4.8 - phase * 1.18 + seed * 7.7)
  ) * capAmp;

  vec2 nxyLocal = (pUnit * r * rimSteep) + capGrad * (1.0 - 0.5 * r * r);
  vec3 nLocal = normalize(vec3(
    nxyLocal * vec2(1.0 / max(vAspect.y, 0.5), 1.0 / max(vAspect.x, 0.5)),
    max(zSphere, 0.08)
  ));
  vec3 nView = normalize(vec3(vSide * nLocal.x + vDir * nLocal.y, nLocal.z));
  vec3 Vview = normalize(-vViewPos);
  float ndv = clamp(dot(nView, Vview), 0.0, 1.0);

  vec3 camR = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 camU = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vec3 camB = vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]);
  vec3 nWorld = normalize(camR * nView.x + camU * nView.y + camB * nView.z);
  vec3 Vworld = normalize(camR * Vview.x + camU * Vview.y + camB * Vview.z);
  vec3 Rworld = reflect(-Vworld, nWorld);

  vec3 bgExact = max(texture2D(uGlass, clamp(screenUv, uvMin, uvMax)).rgb, vec3(0.0));

  // Trace the ray into the bead and out through its back surface.
  float ior = mix(1.44, 1.50, accent) - 0.03 * kind;
  vec3 rd = -Vview;
  vec3 t1 = refract(rd, nView, 1.0 / ior);
  float chord = max(0.0, -2.0 * dot(nView, t1));
  vec3 n2 = normalize(nView + chord * t1);
  vec3 t2 = refract(t1, -n2, ior);
  float tir = smoothstep(0.90, 0.995, r);

  float coreMag = mix(0.46, 0.58, accent) * (1.0 - 0.14 * kind);
  vec2 coreOffset = -nView.xy * coreMag * (1.0 - 0.16 * r * r);
  vec2 rimOffset = clamp((t1.xy * 1.15 + t2.xy * 0.40) * 0.85, vec2(-1.4), vec2(1.4));
  vec2 rawBend = mix(coreOffset, rimOffset, smoothstep(0.60, 0.98, r));
  vec2 refrShift = rawBend * vRadUv * mix(0.88, 1.0, edgeCov);

  vec3 refrCol;
  if (vRadPx > 3.5) {
    float dispAmt = (0.044 + 0.028 * accent)
      * smoothstep(0.18, 0.96, r)
      * (1.0 - 0.30 * kind);
    vec2 uvR = clamp(screenUv + refrShift * (1.0 - dispAmt), uvMin, uvMax);
    vec2 uvG = clamp(screenUv + refrShift, uvMin, uvMax);
    vec2 uvB = clamp(screenUv + refrShift * (1.0 + dispAmt), uvMin, uvMax);
    refrCol = vec3(
      max(texture2D(uGlass, uvR).r, 0.0),
      max(texture2D(uGlass, uvG).g, 0.0),
      max(texture2D(uGlass, uvB).b, 0.0)
    );
  } else {
    refrCol = max(texture2D(uGlass, clamp(screenUv + refrShift, uvMin, uvMax)).rgb, vec3(0.0));
  }

  // Only untinted satellites borrow the scene colour. The scoop carries
  // linear material colour, independent of what the camera sees at its origin.
  vec2 belowUv = clamp(vCenterUv - vec2(0.0, vRadUv.y * 1.15), uvMin, uvMax);
  vec3 pBelow = max(texture2D(uGlass, belowUv).rgb, vec3(0.0));
  vec3 pigment = vDye;
  bool scoop = loaded && kind < 0.5;
  if (scoop) {
    // Light through the suspended pigment, without changing the hue
    // deposited into the bed. The lip is still a clear refracting lens.
    float peak = max(pigment.r, max(pigment.g, pigment.b));
    pigment *= 1.0 + 0.8 * (1.0 - smoothstep(0.08, 0.72, peak));
  }
  if (!loaded) {
    vec3 pBase = max(texture2D(uGlass, clamp(vBaseUv, uvMin, uvMax)).rgb, vec3(0.0));
    float cBase = max(pBase.r, max(pBase.g, pBase.b)) - min(pBase.r, min(pBase.g, pBase.b));
    float cBelow = max(pBelow.r, max(pBelow.g, pBelow.b)) - min(pBelow.r, min(pBelow.g, pBelow.b));
    float cRefr = max(refrCol.r, max(refrCol.g, refrCol.b)) - min(refrCol.r, min(refrCol.g, refrCol.b));
    float wBase = vBaseValid * (0.25 + cBase * 2.5);
    float wBelow = 0.22 + cBelow * 2.0;
    float wRefr = 0.14 + cRefr * 1.4;
    vec3 raw = (pBase * wBase + pBelow * wBelow + refrCol * wRefr) / max(wBase + wBelow + wRefr, 1e-4);
    float lum = dot(raw, vec3(0.2126, 0.7152, 0.0722));
    vec3 sat = max(mix(vec3(lum), raw, 1.48), vec3(0.0));
    float peak = max(sat.r, max(sat.g, sat.b));
    pigment = peak > 1e-4 ? sat * (clamp(peak, 0.28, 1.05) / peak) : vec3(0.28);
  }

  // Rotate a pair of marbled threads inside the lens independently of its silhouette.
  vec3 ps = vec3(pUnit * r, zSphere);
  float tiltA = seed * 6.2831853 + phase * 0.28;
  float spinA = phase * 0.85 + seed * 12.7;
  float ca = cos(tiltA);
  float sa = sin(tiltA);
  vec3 pRot = vec3(ps.x * ca - ps.y * sa, ps.x * sa + ps.y * ca, ps.z);
  float cb = cos(spinA);
  float sb = sin(spinA);
  vec3 pr = vec3(pRot.x * cb + pRot.z * sb, pRot.y, -pRot.x * sb + pRot.z * cb);

  float theta = atan(pr.z, pr.x + 1e-6);
  float wave = 0.26 * sin(theta * 2.0 + phase * 0.55 + seed * 9.0)
    + 0.08 * sin(theta * 3.0 - phase * 0.40);
  float bandDist = abs(pr.y - wave);
  float bandW = mix(0.085, 0.165, 0.5 + 0.5 * sin(theta + phase * 0.45 + seed * 4.0));
  if (scoop) bandW *= 1.36;
  float detailFade = smoothstep(2.6, 8.5, vRadPx);
  float ribbonAa = max(px * 1.4, 0.045);
  float frontBack = smoothstep(-0.25, 0.55, pr.z);
  float ribbonMain = 1.0 - smoothstep(bandW * 0.35, bandW + ribbonAa, bandDist);
  float w2 = -0.34 + 0.14 * sin(theta * 2.0 - phase * 0.65 + seed * 5.1);
  float ribbonSub = (1.0 - smoothstep(0.025, 0.065 + ribbonAa, abs(pr.y - w2))) * 0.55;
  float ribbonMask = clamp(ribbonMain + ribbonSub, 0.0, 1.0) * detailFade;
  float ribbonStrength = mix(0.76, 0.40, kind)
    * mix(0.56, 1.0, frontBack)
    * (0.85 + 0.22 * accent);

  float thick = mix(0.28, 0.68, clamp(radius / 0.22, 0.0, 1.0)) * (0.45 + 0.55 * zSphere);
  vec3 glassTint = mix(vec3(1.0), pigment * 0.65 + vec3(0.42), 0.32 * (1.0 - 0.35 * kind));
  vec3 body = refrCol * mix(vec3(1.0), glassTint, thick * 0.42);
  body = mix(body, body * 0.62 + pigment * 0.28 + pBelow * 0.25, tir * 0.45);
  if (loaded) {
    // Optical path in metres, shorter in the drawn-out tip. The clear edge
    // still bends the view while the dense centre reads as the lifted paint.
    float path = chord * radius * (0.14 + 0.86 * zSphere) * vAspect.y;
    float transmittance = exp(-(scoop ? 4.7 : 3.65) * path);
    vec3 core = pigment * (0.82 + 0.24 * zSphere - 0.13 * nWorld.y);
    if (scoop) core *= 0.74 + 0.45 * smoothstep(-0.8, 0.7, nLocal.y);
    body = mix(core, refrCol * (0.6 + 0.4 * pigment), transmittance);
  }

  float ribLight = 0.52 + 0.65 * clamp(
    dot(normalize(pRot + vec3(0.0, 0.0, 0.001)), vec3(-0.35, 0.78, 0.52)),
    0.0,
    1.0
  );
  float ribGloss = pow(clamp(0.5 + 0.5 * sin(theta * 2.0 + phase), 0.0, 1.0), 3.0) * 0.25;
  vec3 ribCol = pigment * (ribLight + ribGloss);
  if (loaded) {
    float seam = abs(bandDist - bandW * 0.71);
    float trim = (1.0 - smoothstep(0.0, max(0.024, px * 1.6), seam)) * detailFade;
    vec3 ink = ribCol * (0.75 + 0.58 * frontBack);
    if (scoop) ink += pigment * (0.44 + 0.45 * frontBack);
    body = mix(body, ink, ribbonMask * 0.97);
    body += (0.29 * pigment + vec3(0.13, 0.11, 0.09)) * trim;
  } else {
    body = mix(body, mix(body * 0.45, ribCol, 0.88), ribbonMask * ribbonStrength * (0.52 + 0.35 * (1.0 - kind)));
  }

  vec3 L1world = normalize(vec3(-0.38, 0.86, 0.33));
  vec3 L2world = normalize(vec3(0.64, 0.50, -0.58));
  vec3 L1view = normalize(vec3(dot(camR, L1world), dot(camU, L1world), dot(camB, L1world)));

  vec2 cDir = length(L1view.xy) > 0.02 ? normalize(-L1view.xy) : vec2(0.45, -0.89);
  float cAlign = dot(pUnit, cDir);
  float cArc = smoothstep(0.28, 0.96, cAlign);
  float cShift = 0.035 * sin(phase * 1.45 + seed * 15.0) * (1.0 - uReduced * 0.7);
  float cRadOff = (r - (0.58 + cShift)) / (0.115 + px * 0.6);
  float cDotOff = length(pUnit * r - cDir * (0.56 + cShift)) / (0.16 + px * 0.8);
  float cRing = exp(-cRadOff * cRadOff);
  float cDot = exp(-cDotOff * cDotOff);
  float causticAmt = (cArc * cRing * 0.72 + cDot * 0.85)
    * (0.68 + 0.42 * accent)
    * (0.75 + 0.25 * ribbonMask)
    * smoothstep(2.0, 6.0, vRadPx);
  vec3 causticCol = mix(vec3(1.0, 0.98, 0.94), pigment * 1.35 + vec3(0.18), 0.48);
  body += causticCol * causticAmt * 0.68;

  float downMask = (1.0 - smoothstep(-0.85, 0.15, nWorld.y)) * (0.35 + 0.65 * prox);
  body += pBelow * downMask * 0.22;

  float edgeDark = smoothstep(0.76, 0.92, r) * (1.0 - smoothstep(0.92, 0.995, r));
  body *= 1.0 - edgeDark * (0.28 + 0.08 * accent);

  float menOff = (r - 0.935) / max(0.036, px * 1.15);
  float meniscus = exp(-menOff * menOff);
  float skyFacing = 0.42 + 0.58 * clamp(nWorld.y * 0.5 + 0.5, 0.0, 1.0);
  body += mix(vec3(0.92, 0.96, 1.0), pigment + vec3(0.35), 0.22)
    * meniscus
    * skyFacing
    * (0.26 + 0.16 * accent);

  float fres = 0.04 + 0.96 * pow(max(1.0 - ndv, 0.0), 4.6);
  float boxAa = clamp(px * 2.4, 0.032, 0.18);
  float sb1 = softbox(Rworld, L1world, 0.42, 0.24, 0.075, boxAa);
  float sb2 = softbox(Rworld, L2world, 0.16, 0.38, 0.045, boxAa * 0.95);

  float glintExp = mix(65.0, 190.0, smoothstep(3.0, 18.0, vRadPx));
  vec3 glintDir1 = normalize(L1world + vec3(0.06, 0.08, -0.04));
  vec3 glintDir2 = normalize(L2world + vec3(-0.04, 0.12, 0.05));
  float glint1 = pow(max(dot(Rworld, glintDir1), 0.0), glintExp) * (1.2 + 0.8 * accent);
  float glint2 = pow(max(dot(Rworld, glintDir2), 0.0), glintExp * 1.15) * 0.95;

  vec3 envCol = mix(pBelow * 0.55 + vec3(0.03), vec3(0.55, 0.62, 0.72), smoothstep(-0.15, 0.65, Rworld.y));
  float rimFilmMask = smoothstep(0.52, 0.96, r) * (0.45 + 0.55 * fres);
  // Optical path difference in nm, evaluated at three visible wavelengths.
  float opd = 330.0 + 260.0 * (1.0 - ndv) + 65.0 * sin(ang * 2.0 + phase * 0.5 + seed * 6.2831853);
  vec3 filmSpectral = 0.5 + 0.5 * cos(6.2831853 * (opd / vec3(640.0, 520.0, 460.0)) + 1.0);
  float filmAmt = (0.14 + 0.12 * accent) * rimFilmMask * (1.0 - 0.25 * kind);

  float reflMix = clamp(fres * 0.88 + 0.06, 0.0, 0.94);
  vec3 lensCol = mix(body, envCol, reflMix * 0.62);
  vec3 sb1Col = vec3(1.0, 0.97, 0.92) * (2.65 + 0.75 * accent);
  vec3 sb2Col = vec3(0.84, 0.92, 1.0) * (1.45 + 0.45 * accent);
  float sbBoost = 0.35 + 0.65 * clamp(fres * 1.45 + 0.28, 0.0, 1.0);
  float d1 = pow(max(dot(Rworld, L1world), 0.0), 4.0);
  lensCol += sb1Col * sb1 * (0.78 + 0.32 * d1) * sbBoost;
  lensCol += sb2Col * sb2 * sbBoost;
  lensCol += vec3(1.0, 0.985, 0.95) * glint1 * (2.6 + 1.1 * accent);
  lensCol += vec3(0.90, 0.95, 1.0) * glint2 * 1.6;
  lensCol += filmSpectral * filmAmt * (0.58 + 0.42 * skyFacing);

  vec3 finalCol = mix(bgExact, max(lensCol, vec3(0.0)), cov);
  gl_FragColor = vec4(finalCol, 1.0);
}
