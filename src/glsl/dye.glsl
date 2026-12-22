uniform sampler2D uDye, uFlow;
uniform bool uHasDye;
uniform float uDt, uFieldSpan, uLag, uTexel;
uniform vec2 uScroll;
uniform vec4 uTint[MAX_MARKS + MAX_FANS]; // linear colour and dose; negative red encodes -1-slot
layout(location = 0) out vec4 film;
#if BYTE_FIELD
uniform sampler2D uDyeLow, uFlowLow;
layout(location = 1) out vec4 filmLow;
#endif

vec2 velocity(vec2 uv) {
  vec2 v = textureLod(uFlow, uv, 0.0).rg;
#if BYTE_FIELD
  vec2 low = textureLod(uFlowLow, uv, 0.0).rg;
  v = (255.0 * v - 128.0 + (255.0 * low - 128.0) / 254.0) * (5.0 / 127.0);
#endif
  return v;
}

// Backtrace through this tick's flow, then sample the previous window.
// Bilinear filtering of premultiplied linear RGB cannot pull in black fringes.
vec4 carry(vec2 uv) {
  if (!uHasDye) return vec4(0.0);
  vec2 src = uv + uScroll;
  if (uDt > 0.0) {
    float dt = 0.79 * uDt / uFieldSpan;
    vec2 v = velocity(uv);
    if (dot(v, v) > 1.e-6) src -= dt * velocity(uv - 0.5 * dt * v);
  }
  vec4 dye = textureLod(uDye, src, 0.0);
#if BYTE_FIELD
  dye += (textureLod(uDyeLow, src, 0.0) - 128.0 / 255.0) / 254.0;
#endif
  // Settling removes the last dilute wash in finite time. Preserve hue
  // rather than subtracting the same amount from the darker channels.
  if (dye.a < 0.0005) return vec4(0.0);
  return dye * max(0.0, 1.0 - uDt * (0.168 + 0.038 / dye.a));
}

void main() {
  vec2 uv = gl_FragCoord.xy * (0.5 * uTexel);
  vec2 p = (uv - 0.5) * uFieldSpan;
  vec4 dye = carry(uv);
  if (nearMarks(p)) {
    if (uLag == 0.0) {
      for (int i = 0; i < uMarkCount; ++i) {
        vec4 ink = uTint[i];
        if (ink.a <= 0.0) continue;
        vec4 m = uMark[i];
        vec2 q = (p - m.xy) / m.z;
        if (dot(q, q) > 6.25) continue;
        vec4 axis = uAxis[i];
        float d = footprint(padSpace(q, axis.xy), axis.w);
        float aa = clamp(0.27 * uTexel * uFieldSpan / m.z, 0.079, 0.32);
        float coat = 1.0 - smoothstep(-aa, aa, d);
        vec3 pigment = ink.r < 0.0 ? coatInk(int(-1.0-ink.r)) : ink.rgb;
        dye = mix(dye, vec4(pigment, 1.0), ink.a * coat);
      }
    }
    if (uDt > 0.0) {
      for (int j = 0; j < uFanCount; ++j) {
        int i = MAX_MARKS + j;
        vec4 m = uMark[i];
        float age = m.w - uLag;
        if (age <= 0.0) continue;
        vec2 q = (p - m.xy) / m.z;
        if (dot(q, q) > 4.0) continue;
        vec4 axis = uAxis[i], ink = uTint[i];
        float feed = fingers(padSpace(q, axis.xy), age, axis.z, 0.0);
        dye = mix(dye, vec4(ink.rgb, 1.0), ink.a * 0.48 * feed);
      }
    }
  }
  float edge = 0.5 * uFieldSpan - max(abs(p.x), abs(p.y));
  dye *= smoothstep(uTexel * uFieldSpan, 0.56, edge);
#if BYTE_FIELD
  // The public attachment rounds to the nearest byte. A second signed
  // fraction keeps sub-byte transport and decay alive between ticks.
  vec4 bytes = dye * 255.0;
  vec4 nearest = floor(bytes + 0.5);
  film = nearest / 255.0;
  filmLow = ((bytes - nearest) * 254.0 + 128.0) / 255.0;
#else
  film = dye;
#endif
}
