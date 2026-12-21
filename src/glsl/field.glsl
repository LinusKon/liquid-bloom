uniform sampler2D uSurface, uDynamics;
uniform float uFieldSpan, uTexel, uDt, uLag, uSlide;
uniform bool uReset;
uniform vec2 uScroll;
uniform vec2 uGrain;
uniform vec4 uBloom; // field-relative xz, signed bed impulse, seconds since impact
uniform vec4 uTouch[3];  // world xz, radius, sustained pressure
uniform vec3 uMotion[3]; // velocity xz, one-shot impact

layout(location = 0) out vec4 surface;  // material offset xz, total height, agitation
layout(location = 1) out vec4 dynamics; // horizontal flow xz, vertical speed, yielding rest height

#if BYTE_FIELD
uniform sampler2D uSurfaceLow, uDynamicsLow;
layout(location = 2) out vec4 surfaceLow;
layout(location = 3) out vec4 dynamicsLow;

// Both bytes decode affinely, including at bilinear sample positions. The public
// surface alone still decodes to the nearest coarse value with an exact zero.
const vec4 SURFACE_UNIT = vec4(vec3(0.94, 0.94, 0.27) / 127.0, 1.0 / 255.0);
const vec4 DYNAMIC_UNIT = vec4(5.0, 5.0, 3.0, 0.24) / 127.0;
const vec4 BIAS = vec4(128.0, 128.0, 128.0, 0.0);

vec4 unpackField(sampler2D hi, sampler2D lo, vec2 uv) {
  return textureLod(hi, uv, 0.0) * 255.0 + (textureLod(lo, uv, 0.0) * 255.0 - 128.0) / 254.0;
}

void packField(vec4 v, out vec4 hi, out vec4 lo) {
  vec4 nearest = floor(v + 0.5);
  hi = nearest / 255.0;
  lo = ((v - nearest) * 254.0 + 128.0) / 255.0;
}
#endif

vec4 sampleSurface(vec2 uv) {
#if BYTE_FIELD
  return (unpackField(uSurface, uSurfaceLow, uv) - BIAS) * SURFACE_UNIT;
#else
  return textureLod(uSurface, uv, 0.0);
#endif
}

vec4 sampleDynamics(vec2 uv) {
#if BYTE_FIELD
  return (unpackField(uDynamics, uDynamicsLow, uv) - 128.0) * DYNAMIC_UNIT;
#else
  return textureLod(uDynamics, uv, 0.0);
#endif
}

void storeField(vec4 s, vec4 d) {
#if BYTE_FIELD
  packField(s / SURFACE_UNIT + BIAS, surface, surfaceLow);
  packField(d / DYNAMIC_UNIT + 128.0, dynamics, dynamicsLow);
#else
  surface = s;
  dynamics = d;
#endif
}

// Thickness varies across the lacquer, not across the contact patch. Even a
// straight slide finds alternating heavy and thin folds on its two shoulders.
float grain(vec2 p) {
  return 0.61 * sin(dot(p, vec2(2.3, 1.71)) + uGrain.x)
       + 0.39 * sin(dot(p, vec2(-1.54, 3.2)) + uGrain.y);
}

void main() {
  if (uReset) {
    storeField(vec4(0.0), vec4(0.0));
    return;
  }
  vec2 uv = gl_FragCoord.xy * uTexel;
  vec2 world = (uv - 0.5) * uFieldSpan;
  float cell = uTexel * uFieldSpan;
  float edge = smoothstep(cell, cell + 1.2, 0.5 * uFieldSpan - max(abs(world.x), abs(world.y)));
  uv += uScroll;
  vec4 old = sampleSurface(uv);
  vec4 dyn = sampleDynamics(uv);

  float target = 0.0, contact = 0.0, strike = 0.0, pigment = 0.0, grip = 0.0;
  vec2 drag = vec2(0.0), kick = vec2(0.0);
  // A pulse stays at its launch/landing site even if the next footfall is
  // already elsewhere. Only the first tick can add an instantaneous kick.
  float age = uBloom.w - uLag;
  bool bloom = uBloom.z != 0.0 && age >= 0.0 && age < 0.64;
  if (bloom) {
    vec2 gap = world - uBloom.xy;
    float d2 = dot(gap, gap);
    if (d2 < 9.0) {
      float power = abs(uBloom.z);
      float fold = grain(world);
      float d = sqrt(d2) * (1.0 + 0.105 * fold) + 0.08 * dot(old.rg, gap);
      vec2 radial = gap * inversesqrt(d2 + 0.045);
      vec2 curl = vec2(-radial.y, radial.x);
      bool hit = uLag == 0.0 && uBloom.w == 0.0;
      float shape, wet, mask;
      if (uBloom.z < 0.0) {
        // Pull a tapering tongue out of the film. The annulus feeding it
        // sinks, then the neck snaps back into its own little hollow.
        float neck = exp(-(5.8 + 25.0 * age) * d * d);
        float pool = exp(-2.6 * d * d);
        float lift = smoothstep(0.0, 0.085, age) * (1.0 - smoothstep(0.11, 0.29, age));
        float seal = 1.0 - smoothstep(0.19, 0.37, age);
        mask = pool * seal;
        shape = power * (0.296 * lift * neck - (0.095 - 0.043 * lift) * pool) * seal;
        wet = power * (0.87 * pool + 0.16 * neck) * seal;
        drag += mask * power * (radial * (1.6 - 5.9 * lift) + 1.7 * curl);
        if (hit) kick += pool * power * (1.3 * curl - 1.8 * radial);
      } else {
        // A deep strike rolls outwards as a broken fold. The inner side
        // draws down behind it, turning the exposed pigment back underneath.
        float scale = 0.64 + 0.49 * power;
        float reach = scale * 0.81 + age * (3.0 - 1.74 * age);
        float x = (d - reach) / (0.19 + 0.13 * scale + 0.16 * age);
        float crest = exp(-x*x);
        float trough = exp(-1.25 * (x+1.38) * (x+1.38));
        float well = exp(-2.75 * d*d / (scale*scale));
        float shove = 1.0 - smoothstep(0.045, 0.34, age);
        float roll = (1.0 - smoothstep(0.07, 0.64, age)) * (1.0 - smoothstep(2.36, 3.0, d));
        float mass = 0.4 + 0.6 * power;
        mask = mass * (well * shove + (crest + 0.56 * trough) * roll);
        shape = mass * (roll * ((0.192 + 0.054 * fold) * crest - 0.064 * trough) - 0.205 * well * shove);
        wet = mass * (1.08 * well * shove + roll * ((0.72 - 0.18 * fold) * crest + 0.45 * trough));
        drag += mass * roll * ((3.6 * crest - 2.2 * trough) * radial + 2.1 * fold * crest * curl);
        if (hit) kick += mass * (3.4 * radial + 1.36 * curl * fold) * (well + 0.74 * crest);
      }
      target += shape;
      contact = mask;
      pigment = wet;
      if (hit) strike = min(1.0, 2.2 * mask);
    }
  }
  for (int i = 0; i < 3; ++i) {
    vec4 touch = uTouch[i];
    vec3 m = uMotion[i];
    // Sustained contacts sweep between display frames. A new contact has no
    // previous path: stamp it once at the supplied position on the last tick.
    if (touch.w + m.z <= 0.0 || (m.z > 0.0 && uLag > 0.0)) continue;
    // The launch/landing pad supplies its own pressure above. Never plough
    // a line from an old planted foot to the next one on a long frame.
    if (i == 0 && uBloom.z != 0.0 && uBloom.w < 0.38 && uSlide == 0.0
        && distance(touch.xy, uBloom.xy) < 0.035) continue;
    float lag = i == 0 && uSlide == 0.0 ? 0.0 : uLag;
    vec2 q = (world - touch.xy + m.xy * lag) / touch.z;
    float r2 = dot(q, q);
    if (r2 >= 6.25) continue;

    float speed = length(m.xy);
    vec2 v = m.xy * (5.4 / max(5.4, speed));
    float slide = i == 0 ? uSlide * smoothstep(0.1, 1.0, speed) : 0.0;
    float strength = max(touch.w, m.z);
    float fold = grain(world);
    float rush = smoothstep(1.3, 8.8, speed);
    float leading = dot(v, q) * 0.18;
    float r = sqrt(r2) * (1.0 + 0.095 * fold) - 0.13 * leading;
    float zone = 1.0 - smoothstep(1.24, 1.94, r);
    float rim = 1.0 - smoothstep(0.0, 0.69, abs(r - 1.02));
    float profile = (0.109 + 0.023 * fold + 0.038 * leading) * rim - 0.146 * exp(-2.48 * r2);
    float core = exp(-0.94 * r2) * (1.0 - smoothstep(4.0, 6.25, r2));
    // Paired return eddies on a stroke. A held fingertip slowly winds up the skin.
    vec2 pull = core * (v * (1.0 - 1.64 * r2) + 1.64 * q * dot(v, q));
    pull += q * (0.76 * rim + 1.43 * core) * (0.54 + rush);
    if (i == 1) pull += vec2(q.y, -q.x) * (3.45 * core / (1.0 + 0.4 * speed));
    float dye = core + (0.29 + 0.16 * rush) * rim;

    if (slide > 0.0) {
      // Plough in the velocity frame, not the camera frame. Pressure lets go
      // behind the blade without stamping a second, closing rim across the rut.
      vec2 axis = m.xy / speed;
      vec2 side = vec2(-axis.y, axis.x);
      float x = dot(q, side) + 0.093 * fold, y = dot(q, axis);
      float nose = y + 0.32 * x * x;
      float reach = smoothstep(-2.07, -1.05, y) * (1.0 - smoothstep(0.82, 1.58, nose));
      float width = 0.85 + 0.29 * smoothstep(-0.9, 1.5, -y) + 0.14 * fold;
      float lip = (abs(x) - width) * 3.15;
      float bank = exp(-lip * lip);
      float trench = exp(-2.64 * x * x);
      float bow = 1.0 - smoothstep(0.0, 0.59, abs(nose - 0.94));
      float furrow = (0.178 + 0.046 * fold) * bank - 0.168 * trench + 0.29 * bow * trench;
      profile = mix(profile, furrow * smoothstep(0.0, 0.25, reach), slide);
      zone = mix(zone, reach * (1.0 - smoothstep(1.24, 1.86, abs(x))), slide);
      // Tow long threads through the trough and roll the pile outwards,
      // shearing it backwards along the two shoulders.
      vec2 rake = v * (1.22 * trench - (0.53 + 0.17 * fold) * bank);
      rake += side * (x * (4.3 * trench + 1.46 * bank) * (1.0 + bow));
      pull = mix(pull, reach * rake, slide);
      core = mix(core, reach * (trench + 0.57 * bank), slide);
      dye = mix(dye, reach * (trench + (0.75 - 0.17 * fold) * bank), slide);
    }
    target += profile * strength;
    contact = max(contact, zone * strength);
    if (m.z > 0.0) strike = max(strike, zone);
    drag += touch.w * pull;
    grip += touch.w * core;
    kick += m.z * core * mix(2.48 * q + 0.32 * v, 0.68 * pull, slide);
    float stirred = touch.w * (0.78 + 0.22 * min(speed, 1.0));
    pigment = max(pigment, dye * max(stirred, m.z));
  }

  // A secondary contact displaces the skin already there: it must not
  // replace a larger neighbouring step or press again on a catch-up tick.
  float dent = 0.0;
  if (uLag == 0.0 && nearMarks(world)) {
    for (int i = 0; i < uMarkCount; ++i) {
      vec4 m = uMark[i];
      vec2 q = (world - m.xy) / m.z;
      if (m.w <= 0.0 || dot(q, q) > 6.25) continue;
      vec4 axis = uAxis[i];
      vec2 pad = padSpace(q, axis.xy);
      float d = footprint(pad, axis.w);
      float aa = clamp(0.48 * cell / m.z, 0.088, 0.49);
      float load = 1.0 - smoothstep(-aa, aa, d);
      float lip = 1.0 - smoothstep(0.0, aa + 0.27, abs(d - 0.21));
      float strength = 0.058, push = 0.31;
      vec2 jet = q;
      if (axis.w >= 0.5 && axis.w < 1.5) {
        // Displace fluid sideways along a swimming flank, never close
        // the wake behind it with a concentric ring.
        strength = 0.046;
        push = 0.9;
        lip *= smoothstep(-1.41, -0.27, pad.y);
        jet += axis.xy * (0.64 * axis.z - 0.81 * pad.y);
      } else if (axis.w >= 1.5 && axis.w < 2.5) {
        strength = 0.097;
        push = 1.85;
        jet += vec2(-q.y, q.x) * (0.41 * grain(world));
      } else if (axis.w >= 2.5) {
        strength = 0.036;
        push = 0.59;
      }
      float weight = m.w * (load + 0.51 * lip);
      dent += strength * m.w * (0.52 * lip - load);
      kick += push * weight * (jet + axis.xy * (0.16 * axis.z));
      pigment = max(pigment, 0.81 * weight);
    }
  }

  // The raised front follows the very same tips as the tracer. Its footprint
  // includes half a pressure cell to keep the smallest forks continuous.
  if (uDt > 0.0 && uFanCount > 0 && nearMarks(world)) {
    float front = 0.0;
    for (int j = 0; j < uFanCount; ++j) {
      int i = MAX_MARKS + j;
      vec4 m = uMark[i];
      float elapsed = m.w - uLag;
      vec2 q = (world - m.xy) / m.z;
      if (elapsed <= 0.0 || dot(q, q) > 4.0) continue;
      vec4 axis = uAxis[i];
      front = max(front, fingers(padSpace(q, axis.xy), elapsed, axis.z, 0.5 * cell / m.z));
    }
    target += 0.076 * front;
    contact = max(contact, 0.54 * front);
  }

  // The pressed shape has a short-term memory. Released ridges slump towards
  // that yielding rest height rather than rebounding through a flat surface.
  target = clamp(target, -0.22, 0.23);
  float hold = max(strike, 1.0 - exp(-61.0 * contact * uDt));
  float rest = clamp(mix(dyn.a * (1.0 - 0.93 * uDt), target, hold) + dent, -0.22, 0.23);
  vec2 dx = vec2(uTexel, 0.0);
  float w = sampleSurface(uv - dx).b, e = sampleSurface(uv + dx).b;
  float s = sampleSurface(uv - dx.yx).b, n = sampleSurface(uv + dx.yx).b;
  float lap = w + e + s + n - 4.0 * old.b;
  // Damped symplectic step; cap c*dt/dx at 0.5 with room for the restoring term.
  float c = min(1.64 / cell, 0.5 * 60.0);
  float vy = dyn.b + uDt * (c * c * lap + 117.0 * (rest - old.b));
  vy = vy * (1.0 - 8.7 * uDt) * (1.0 - 0.76 * hold) + 3.6 * (rest - dyn.a);
  vy = clamp(vy, -3.0, 3.0) * edge;
  float height = clamp(mix(old.b + uDt * vy, target, hold) + dent, -0.25, 0.25) * edge;

  // Backtrace material labels, not colour. The gradient of the entire pressed
  // film draws the banks together after the sideways drag dies out.
  vec2 flow = dyn.rg + kick + uDt * (10.4 * drag - (3.85 + 7.2 * grip) * dyn.rg);
  flow = clamp(flow, -5.0, 5.0) * edge;
  vec2 slope = vec2(e - w, n - s) * (0.5 / cell);
  vec2 travel = uDt * (flow - 0.68 * slope);
  vec4 carried = old;
  if (dot(travel, travel) > 1e-12) carried = sampleSurface(uv - travel / uFieldSpan);
  vec2 offset = carried.rg - travel;
  float distanceMoved = max(length(offset), 0.00001);
  float recovery = 0.235 + 0.014 / distanceMoved;
  offset *= min(0.93 / distanceMoved, max(0.0, 1.0 - recovery * uDt));
  float agitation = max(min(1.0, pigment), carried.a - uDt * (0.19 * carried.a + 0.031));
  storeField(vec4(offset * edge, height, agitation * edge), vec4(flow, vy, rest * edge));
}
