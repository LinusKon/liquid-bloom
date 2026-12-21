precision highp float;
precision highp sampler2D;

// Only the solver sees the stamp list. The last slots are pearl sources
// still feeding the film, not a second impact on the pressure field.
uniform vec4 uMark[MAX_MARKS + MAX_FANS]; // centre in field metres, radius, impact or fan age
uniform vec4 uAxis[MAX_MARKS + MAX_FANS]; // forward, speed or fan phase, kind
uniform int uMarkCount, uFanCount;
uniform vec4 uMarkRange;

bool nearMarks(vec2 p) {
  return all(greaterThanEqual(p, uMarkRange.xy)) && all(lessThanEqual(p, uMarkRange.zw));
}

vec2 padSpace(vec2 q, vec2 forward) {
  return vec2(dot(q, vec2(-forward.y, forward.x)), dot(q, forward));
}

// Signed distance to the load-bearing part of the sole. Leave a cleft
// between the heel and three small pads even on a diagonally planted paw.
float footprint(vec2 p, float kind) {
  if (kind < 0.5) {
    float heel = length((p + vec2(0.0, 0.25)) * vec2(1.0, 1.16)) - 0.57;
    vec2 toes = vec2(abs(p.x), p.y);
    float outer = length((toes - vec2(0.48, 0.43)) * vec2(1.12, 1.0)) - 0.218;
    float middle = length((toes - vec2(0.0, 0.64)) * vec2(1.1, 1.0)) - 0.235;
    return min(heel, min(outer, middle));
  }
  if (kind < 1.5) {
    // A low bow with two shoulders curling back towards the tail.
    p.x *= 1.23 + 0.21 * p.y;
    p.y = (p.y + 0.37 + 0.24 * p.x * p.x) * 0.72;
    return length(p) - 0.91;
  }
  if (kind < 2.5) return length((p - vec2(0.0, 0.046)) * vec2(1.05, 0.93)) - 0.49;
  return length(p) - 0.61;
}

// A moving feed, not a decal revealed by a circular mask. The rounded
// front both carries dye and pushes a small glistening bow wave ahead.
float tip(vec2 p, float x, float head, float fork, float stop, float width) {
  if (head < fork || head > stop + 0.23) return 0.0;
  float bulb = smoothstep(stop - 0.16, stop, head);
  float radius = width * (1.0 + 0.52 * bulb);
  vec2 d = (p - vec2(x, min(head, stop))) / vec2(radius, 1.16 * radius);
  return (1.0 - smoothstep(0.14, 1.42, dot(d, d))) * (1.0 - smoothstep(stop, stop + 0.23, head));
}

float fingers(vec2 p, float age, float phase, float shoulder) {
  float head = 0.14 + age * (1.12 - 0.153 * age);
  if (abs(p.y - head) > 0.43) return 0.0;
  // Each child has its parent's x at the fork and is born on arrival.
  float stem = 0.091 * sin(4.7 * head + phase) + 0.041 * sin(8.6 * head - phase);
  float split = 0.49 + 0.09 * cos(phase);
  float left = stem - (head - split) * (0.89 + 0.22 * sin(3.1 * head + phase));
  float right = stem + (head - 0.33) * (0.83 - 0.21 * cos(3.8 * head + phase));
  float middle = tip(p, stem, head, 0.14, 1.55 + 0.08 * sin(phase), 0.17 - 0.047 * head + shoulder);
  float a = tip(p, left, head, split, 1.24, 0.113 + shoulder);
  float b = tip(p, right, head, 0.33, 1.04, 0.117 + shoulder);
  float c = tip(p, left + (head - 0.84) * 0.89, head, 0.84, 1.41, 0.082 + shoulder);
  float d = tip(p, right - (head - 0.69) * 0.69, head, 0.69, 1.31, 0.086 + shoulder);
  return max(middle, max(max(a, b), max(c, d)));
}
