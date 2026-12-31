// The desktop and the portrait draw from the same registered HD cels.
import { CEL, loadCel, STRETCH_FRAMES } from './cels.js';

import { RIM_OFF, RIM_ALPHA, RIM_COLOR } from './sprite-style.js';
const RIM_RGB = new Float32Array(RIM_COLOR.match(/[a-f0-9]{2}/gi).map(hex => parseInt(hex, 16) / 255));

const VERT = `
attribute vec2 aPos;
uniform vec4 uTransform;
uniform vec2 uView;
uniform vec2 uPad;
varying vec2 vPx;
void main() {
  vec2 uv = aPos * 0.5 + 0.5;
  vPx = vec2(uv.x, 1.0 - uv.y) * uView - uPad;
  gl_Position = vec4(mat2(uTransform.xy, uTransform.zw) * aPos, 0.0, 1.0);
}`;

const FRAG = `
precision highp float;
varying vec2 vPx;

uniform sampler2D uTex;
uniform vec4 uRect;    // position and extent of the unscaled drawing in sprite space
uniform vec4 uFace;    // face crop in source pixels
uniform vec4 uSheet;   // body size, then inverse texture size
uniform float uExpression;
uniform float uRig;    // 0 loose limbs, 1 authored pose, 2 fixed, 3 seated, 4 side, 5 top, 7 carry
uniform float uSeed;
uniform float uHair;
uniform float uPetSpread;
uniform float uHead;
uniform float uMane;
uniform float uArmL;
uniform float uArmR;
uniform float uLongL;
uniform float uLongR;
uniform float uSit;
uniform float uBend;
uniform float uDanceHop;
uniform vec4 uStretchFrame;
uniform vec2 uStretchLift;
uniform float uKickL;
uniform float uKickR;
uniform float uCrouch; // perched like a gargoyle on a window: knees up and apart, sitting on her heels
uniform float uHunch;  // her shoulders and head dropped toward her knees, in sprite pixels
uniform vec4 uLegL;    // folded legs (uCrouch): where each knee (xy) and foot (zw) are drawn, sprite pixels
uniform vec4 uLegR;
uniform float uGlitch;
uniform float uGlitchSeed;
uniform float uCollapse;
uniform float uDissolve;
uniform float uPix;     // coming apart into pixels (0 whole, 1 gone), from her feet up; the edge glows red
uniform float uSparkle, uGlitterDensity;

uniform float uPx; // sprite pixels per screen pixel

// Landmarks measured on stand.png, registered at (124,144).
const vec2 NECK = vec2(122.0, 162.0);
const vec2 SHOULDER_L = vec2(110.0, 164.0);
const vec2 SHOULDER_R = vec2(135.0, 169.0);
const vec2 MANE = vec2(116.0, 92.0);
const vec2 FACE = vec2(124.0, 144.0);
const float AXIS = 118.0;
const float HIP = 232.0;                // bottom of the torso
const float KNEE = 305.0;               // both knees sit around here
const float KNEE_LX = 106.0;
const float KNEE_RX = 142.0;

// her legs as bones (measured on the cut-out): hip, knee, foot, in sprite pixels
const vec2 HIP_L = vec2(104.0, 236.0);
const vec2 KNEE_SL = vec2(96.0, 300.0);
const vec2 FOOT_SL = vec2(100.0, 418.0);
const vec2 HIP_R = vec2(122.0, 236.0);
const vec2 KNEE_SR = vec2(138.0, 300.0);
const vec2 FOOT_SR = vec2(164.0, 418.0);

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}

vec2 rot(vec2 p, vec2 c, float a) {
  float s = sin(a), k = cos(a);
  p -= c;
  return c + vec2(k * p.x - s * p.y, s * p.x + k * p.y);
}

vec2 source(vec2 p) { return (p - uRect.xy) / uRect.zw * uSheet.xy; }

vec4 tex(vec2 p) {
  vec2 px = source(p);
  if (uRig == 8.) {
    px += uStretchFrame.xw;
    if (px.x < uStretchFrame.y || px.x >= uStretchFrame.z) return vec4(0.);
  }
  if (any(lessThan(px, vec2(0.0))) || any(greaterThanEqual(px, uSheet.xy))) return vec4(0.0);
  vec2 local = px - uFace.xy;
  // Leave a gutter for the mip filter. Only the middle of a face tile differs.
  if (uExpression >= 0.0 && all(greaterThan(local, vec2(6.0))) && all(lessThan(local, uFace.zw - 6.0))) {
    vec2 face = vec2(uSheet.x + 16.0, uExpression * uFace.w) + local;
    return texture2D(uTex, face * uSheet.zw, -0.35);
  }
  return texture2D(uTex, px * uSheet.zw, -0.35);
}

// KO's ink and phosphor in premultiplied space, including the mip levels.
vec4 cel(vec2 s) {
  vec4 c = tex(s);
  if (c.a < .01) return c;
  // The AFK export has a 75% layer opacity. Sleep already fades the whole rig.
  if (uRig == 1. && uExpression < 0.) c = min(c * (255. / 191.), vec4(1.));
  vec3 rgb = c.rgb / c.a;
  bool red = rgb.r > .686 && rgb.g < .227 && rgb.b < .49;
  if (red) c.rgb = vec3(242., 0., 65.) * (c.a / 255.);
  else if (rgb.g > .66 && rgb.r < .314 && rgb.b < .608) c.rgb = vec3(1., 250., 105.) * (c.a / 255.);
  else if (rgb.r < .118 && rgb.g < .071 && rgb.b < .173) c.rgb = vec3(12., 0., 24.) * (c.a / 255.);
  // Preserve the artist's fine dark line where the pink sleeve crosses the mane.
  // Palette snapping otherwise fills it in at desktop mip levels.
  bool raisedArm = false;
  if (uRig == 8. && red && s.x > 128. && s.y < 172.) {
    float armX = 134. + (155. - s.y) * .44;
    raisedArm = uStretchFrame.x == 1776. && s.y > 36. && abs(s.x - armX) < (s.y < 63. ? 16. : 9.);
    if (raisedArm || (uStretchFrame.x == 878. && s.y > 112.)) {
      float ink = clamp((.94 - rgb.r) * 2.2, 0., .65);
      c.rgb = mix(c.rgb, vec3(.047, 0., .094) * c.a, ink);
    }
  }
  if (red && !raisedArm && c.a > .85 && uSparkle > 0.) {
    // Place highlights relative to the registered mane, including the cropped edge poses.
    float crown = 1. - smoothstep(uRect.y + 25., uRect.y + 116., s.y);
    vec2 cell = floor(s / max(.62, uPx * .86));
    float body = .046 * smoothstep(1., 2., uGlitterDensity);
    float star = step(1. - max(body, .175 * crown * uGlitterDensity), hash(cell + 3.1)) * (.63 + .25 * crown);
    float tw = step(1. - .02 * crown * uGlitterDensity, hash(cell + uSeed * 1.37)) * .96;
    c.rgb = mix(c.rgb, vec3(1.0, 0.95, 0.97) * c.a, clamp((star + tw) * min(1., crown * 4. + body * 16.) * uSparkle, 0.0, 1.0));
  }
  return c;
}

// Lower legs, in source pixels; the line between them leans with the stance.
float legSep(float y) { return 117.0 + max(0.0, y - 300.0) * 0.15; }
float legL(vec2 s) { return step(KNEE - 6.0, s.y) * (1.0 - step(legSep(s.y), s.x)); }
float legR(vec2 s) { return step(KNEE - 6.0, s.y) * step(legSep(s.y), s.x); }

// Sitting, seen from the front: the thighs come toward us so they shrink,
// and everything below them rides up.
float thighScale() { return mix(1.0, 0.3, uSit); }

vec2 unsit(vec2 q) {
  if (uSit <= 0.0 || q.y <= HIP) return q;
  float c = thighScale();
  if (q.y <= HIP + (KNEE - HIP) * c) q.y = HIP + (q.y - HIP) / c;
  else q.y += (KNEE - HIP) * (1.0 - c);
  return q;
}

// Boundaries run through the transparent gaps between hand, mane and leg.
// The red arm hangs down, so it has its own pivot and stretch direction.
float armL(vec2 s) {
  vec2 p = source(s);
  float inner = p.y < 590.0 ? 348.0 + (590.0 - p.y) * 1.06 : max(249.0, 348.0 - (p.y - 590.0) * 2.45);
  float outer = clamp(385.0 - (p.y - 605.0) * 1.17, 230.0, 420.0);
  return float(p.y >= 545.0 && p.y < 805.0 && p.x < outer && (p.y > 641.0 || p.x > inner));
}
float armR(vec2 s) {
  vec2 p = source(s);
  float left = p.y < 625.0 ? 477.0 : 470.0 + clamp((p.y - 760.0) * 0.34, 0.0, 39.0);
  return float(p.x >= left && p.x < 605.0 && p.y >= 559.0 && p.y < 996.0);
}
float arm(vec2 s) { return max(armL(s), armR(s)); }
vec2 stretchArm(vec2 s, vec2 pivot, vec2 dir, float k) {
  return s + dir * dot(s - pivot, dir) * (1.0 / k - 1.0);
}
vec2 armLeft(vec2 q) {
  return stretchArm(rot(q, SHOULDER_L, -uArmL), SHOULDER_L, normalize(vec2(-65.0, 49.0)), uLongL);
}
vec2 armRight(vec2 q) {
  return stretchArm(rot(q, SHOULDER_R, uArmR), SHOULDER_R, normalize(vec2(21.0, 101.0)), uLongR);
}

bool legsRigged() { return uSit > 0.0 || uKickL != 0.0 || uKickR != 0.0; }

// A screen point drawn by a bone from a to b, looked up on the cut-out's bone from sa to sb: stretched or
// squashed along its length only (foreshortening), its width kept. t: how far along it is, 0 to 1.
vec2 bone(vec2 p, vec2 a, vec2 b, vec2 sa, vec2 sb, out float t) {
  vec2 d = b - a;
  float len = length(d);
  vec2 n = d / len;
  vec2 sd = sb - sa;
  vec2 sn = sd / length(sd);
  vec2 r = p - a;
  t = dot(r, n) / len;
  float w = n.x * r.y - n.y * r.x;
  return sa + sd * t + vec2(-sn.y, sn.x) * w;
}

// One leg crouched: the thigh up from the hip to the knee, the shin down from the knee to the foot; the knee
// in front. sway turns the whole leg on its hip (her knees opening and closing). Left: the green and black one.
vec4 crouchLeg(vec2 q, bool left) {
  vec2 hip = left ? HIP_L : HIP_R;
  vec2 kneeS = left ? KNEE_SL : KNEE_SR;
  vec2 footS = left ? FOOT_SL : FOOT_SR;
  vec4 leg = left ? uLegL : uLegR; // placed by legPose() in JS (crouched, or sitting sideways)
  vec2 knee = leg.xy;
  vec2 foot = leg.zw;
  float t;
  vec2 st = bone(q, hip, knee, hip, kneeS, t);
  bool mine = left ? st.x < legSep(st.y) : st.x >= legSep(st.y);
  vec4 th = t > -0.2 && t < 1.15 && mine && st.y > 230.0 && st.y < 306.0 && arm(st) == 0.0 ? cel(st) : vec4(0.0);
  float u;
  vec2 ss = bone(q, knee, foot, kneeS, footS, u);
  bool mine2 = left ? ss.x < legSep(ss.y) : ss.x >= legSep(ss.y);
  vec4 sh = u > -0.05 && u < 1.06 && mine2 && ss.y >= 294.0 ? cel(ss) : vec4(0.0);
  return th + sh * (1.0 - th.a);
}

// Her shoulders and head dropped toward her knees: what's above the waist comes down, the waist takes it.
vec2 hunch(vec2 q) {
  if (uHunch == 0.0) return q;
  q.y -= uHunch * smoothstep(HIP - 4.0, HIP - 44.0, q.y);
  return q;
}

// Bent at the hips (lying back on one arm): her legs swung around her hip, toward the left of the
// cut-out for a positive bend, easing in over the waist so nothing tears.
vec2 hips(vec2 q) {
  if (uBend == 0.0) return q;
  return rot(q, vec2(AXIS, HIP), -uBend * smoothstep(HIP - 16.0, HIP + 8.0, q.y));
}

// Everything but the arms, with each lower leg swung on its knee (outward for positive kicks).
// Crouched: the body without its legs (qb: hunched and acting), both legs folded in front of it (q: as on screen).
vec4 crouched(vec2 qb, vec2 q) {
  vec4 b = qb.y > 236.0 || arm(qb) > 0.0 ? vec4(0.0) : cel(qb);
  vec4 r = crouchLeg(q, false);
  vec4 l = crouchLeg(q, true);
  vec4 legs = l + r * (1.0 - l.a);
  return legs + b * (1.0 - legs.a);
}

vec4 torso(vec2 q) {
  q = hips(q);
  if (!legsRigged()) return arm(q) > 0.0 ? vec4(0.0) : cel(q);
  float kneeY = HIP + (KNEE - HIP) * thighScale();
  vec2 qB = unsit(q);
  // Keep the first pixels below each knee fixed to the thigh. Rotating
  // the cut edge itself opens a transparent slit as the shin swings.
  float hinge = smoothstep(kneeY - 5.0, kneeY + 13.0, q.y);
  vec2 qL = unsit(rot(q, vec2(KNEE_LX, kneeY), -uKickL * hinge));
  vec2 qR = unsit(rot(q, vec2(KNEE_RX, kneeY), uKickR * hinge));
  vec4 b = legL(qB) + legR(qB) + arm(qB) > 0.0 ? vec4(0.0) : cel(qB);
  vec4 l = legL(qL) > 0.0 && arm(qL) == 0.0 ? cel(qL) : vec4(0.0);
  vec4 r = legR(qR) > 0.0 && arm(qR) == 0.0 ? cel(qR) : vec4(0.0);
  vec4 c = l + b * (1.0 - l.a);
  return r + c * (1.0 - r.a);
}

// The head and mane acting, on the body only: an arm raised up into the mane stays straight.
vec2 bend(vec2 q) {
  // head tilt: everything above the collar bends around the neck, the body stays put. So do the
  // tips of the mane hanging down on either side of her shoulders: they belong to the head.
  float tips = smoothstep(26.0, 40.0, abs(q.x - AXIS)) * smoothstep(195.0, 175.0, q.y);
  q = rot(q, NECK, -uHead * max(smoothstep(175.0, 150.0, q.y), tips));

  // mane flare: the shards bristle outward, unevenly, around a rigid face
  if (uMane != 0.0) {
    vec2 d = q - MANE;
    float spikes = 0.55 + 0.9 * vnoise(vec2(atan(d.y, d.x) * 2.6, 4.0));
    float w = smoothstep(182.0, 60.0, q.y) * smoothstep(16.0, 30.0, distance(q, FACE));
    q = MANE + d / (1.0 + uMane * w * 0.32 * spikes);
  }

  // mane sway, strongest at the tips
  float hw = smoothstep(175.0, 5.0, q.y);
  // Only the outer tips fan sideways during a stroke. Keep the face fixed.
  float side = q.x - 124.;
  float petTipWeight = smoothstep(35., 115., abs(side)) *
    (1. - smoothstep(130., 178., q.y));
  q.x -= sign(side) * uPetSpread * petTipWeight;
  q.x -= uHair * hw * (0.65 + 0.35 * sin(q.y * 0.055));
  q.y -= uHair * 0.22 * hw * sin(q.x * 0.045);
  return q;
}

vec4 rig(vec2 q) {
  if (uRig == 8.) {
    // Two linked bones. Anchor the toes, raise the heels, then extend the spine.
    float legs = 1. - smoothstep(350., 418., q.y);
    float spine = 1. - smoothstep(162., 232., q.y);
    q.y += dot(uStretchLift, vec2(legs, spine));
    return cel(q);
  }
  if (uRig == 2.0) return cel(bend(q + vec2(0.0, uDanceHop)));
  if (uRig > 0.0) {
    // Let her breathe and look around without pulling a hand off its ledge.
    // The source fingers curl past the cut edge. Fold the wrist inwards
    // so the claws stay visible while the cropped torso stays off screen.
    bool peek = uRig == 4.0 || uRig == 5.0;
    if (peek) {
      vec2 px = source(q);
      if (uRig == 4.0) {
        float wrist = smoothstep(836.0, 910.0, px.x) * smoothstep(402.0, 446.0, px.y)
                    * (1.0 - smoothstep(709.0, 762.0, px.y));
        if (px.x > 908.0 && wrist < .5) return vec4(0.0);
        q.x += 56.0 * wrist * uRect.z / uSheet.x;
      } else {
        float wrist = smoothstep(99.0, 114.0, abs(px.x - 524.0)) * smoothstep(830.0, 905.0, px.y);
        if (px.y > 919.0 && wrist < .5) return vec4(0.0);
        q.y += 53.0 * wrist * uRect.w / uSheet.y;
      }
    }
    vec2 b = bend(q);
    float weight = peek ? smoothstep(166.0, 100.0, q.y) * 0.38 : 0.72;
    if (uRig == 1.0 && q.y > 290.0) {
      float sway = mix(uKickL, -uKickR, smoothstep(116.0, 136.0, q.x));
      q.x += sway * smoothstep(290.0, 418.0, q.y) * 90.0;
    }
    if (uRig == 7.0) q.x -= uKickL * smoothstep(290.0, 412.0, q.y);
    if (uRig == 3.0 && q.y > HIP) {
      float leg = smoothstep(HIP, 310.0, q.y);
      q.x += leg * (q.x < 120.0 ? uKickL : -uKickR) * 32.0;
    }
    return cel(mix(q, b, weight * smoothstep(218.0, 145.0, q.y)));
  }
  vec2 qh = hunch(q); // her arms come down with her shoulders
  vec2 qL = armLeft(qh);
  vec2 qR = armRight(qh);
  vec4 l = armL(qL) > 0.0 ? cel(qL) : vec4(0.0);
  vec4 r = armR(qR) > 0.0 ? cel(qR) : vec4(0.0);
  vec4 arms = l + r * (1.0 - l.a);
  vec4 b = uCrouch > 0.5 ? crouched(bend(qh), q) : torso(bend(q));
  bool joint = distance(qh, SHOULDER_L) < 18.0 || distance(qh, SHOULDER_R) < 18.0;
  if (joint) return b + arms * (1.0 - b.a);
  // Lowered hands tuck behind the torso. A raised hand stays in front
  // of the hair, using only the original premultiplied edge.
  if (uArmL < -0.36 || uArmR < -0.16) return b + arms * (1.0 - b.a);
  return arms + b * (1.0 - arms.a);
}

// What happens to the whole drawing: the teleport collapse and glitch slices.
vec2 settle(vec2 p) {
  vec2 q = p;

  // teleport: squeeze into a vertical line of light
  q.x = AXIS + (q.x - AXIS) / max(1.0 - uCollapse, 0.025);
  q.y = 240.0 + (q.y - 240.0) / (1.0 + uCollapse * 0.4);

  // relic-style slices
  if (uGlitch > 0.0) {
    float bh = mix(5.0, 26.0, hash(vec2(uGlitchSeed, 7.0)));
    float band = floor(q.y / bh);
    float on = step(1.0 - uGlitch * 0.6, hash(vec2(band, uGlitchSeed)));
    q.x += on * (hash(vec2(band + 3.0, uGlitchSeed)) - 0.5) * 72.0 * uGlitch;
  }

  return q;
}

void main() {
  vec2 p = vPx;

  // she crumbles into square pixels, from the feet up (or builds herself back out of them): each block of the
  // drawing goes at its own moment, the ones about to go are drawn flat and bright, red and white
  float pixEdge = 0.0;
  if (uPix > 0.0) {
    vec2 cell = floor(p / 7.0);
    float n = hash(cell + floor(uGlitchSeed));
    float rise = 1.0 - clamp((p.y - 10.0) / 420.0, 0.0, 1.0); // 1 at her feet, 0 at the top of her mane
    float th = uPix * 1.5 - rise * 0.5;
    if (n < th) discard;
    if (n < th + 0.2) {
      pixEdge = 1.0 - (n - th) / 0.2;
      p = (cell + 0.5) * 7.0;
    }
  }

  if (uDissolve > 0.0) {
    vec2 g = rot(p, vec2(110.0, 210.0), 0.55);
    vec2 cell = floor(g / vec2(16.0, 9.0));
    if (hash(cell + floor(uGlitchSeed)) < uDissolve) discard;
  }

  vec2 q = settle(p);
  vec4 c = rig(q);
  if (pixEdge > 0.0 && c.a > 0.0) {
    vec3 hot = mix(vec3(1.0, 0.13, 0.32), vec3(1.0, 0.96, 0.97), step(0.55, hash(floor(p / 7.0) + 9.0)));
    c.rgb = mix(c.rgb, hot * c.a, 0.55 + 0.4 * pixEdge);
  }
  gl_FragColor = c;
}`;

// Composite the posed drawing at 1:1. Repeating the entire rig for every
// coloured edge and afterimage makes some drivers inline it eight times.
const COMPOSITE = `
precision highp float;
varying vec2 vPx;
uniform sampler2D uTex;
uniform vec2 uView;
uniform vec2 uPad;
uniform vec2 uSmear;
uniform vec2 uEcho;
uniform float uSplit;
uniform vec4 uSil;
uniform vec2 uMisreg;
uniform vec3 uRim;
uniform float uAlpha;

vec4 posed(vec2 p) {
  vec2 uv = (p + uPad) / uView;
  if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) return vec4(0.0);
  return texture2D(uTex, vec2(uv.x, 1.0 - uv.y));
}

void main() {
  vec2 q = vPx;
  vec4 c = posed(q);
  vec3 col = c.rgb;
  float a = c.a;

  // chromatic split: red and blue channels pulled apart
  if (uSplit > 0.0) {
    vec4 cr = posed(q + vec2(uSplit, 0.0));
    vec4 cb = posed(q - vec2(uSplit, uSplit * 0.3));
    col = vec3(cr.r, col.g, cb.b);
    a = max(a, max(cr.a, cb.a));
  }

  // smear frame: two multiples of the head trailing where it came from
  if (uSmear != vec2(0.0)) {
    float hw = smoothstep(178.0, 140.0, q.y);
    for (int i = 1; i <= 2; i++) {
      vec4 m = posed(q - uSmear * hw * float(i) * 0.5);
      float trail = (1.0 - a) * (i == 1 ? 0.54 : 0.22);
      col += m.rgb * trail;
      a += m.a * trail;
    }
  }

  // impact frame: flat silhouette
  col = mix(col, uSil.rgb * a, uSil.a);

  // afterimages: the other minds in her, a green and a red copy pulled apart
  if (uEcho != vec2(0.0)) {
    float e1 = posed(q - uEcho).a * (1.0 - a);
    col += vec3(0.21, 1.0, 0.48) * e1;
    a += e1;
    float e2 = posed(q + uEcho).a * (1.0 - a);
    col += vec3(1.0, 0.13, 0.32) * e2;
    a += e2;
  }

  // violet misregistration behind the figure
  float rim = a < 1.0 ? posed(q - uMisreg).a * (1.0 - a) * ${RIM_ALPHA} : 0.0;
  col += uRim * rim;
  a += rim;

  gl_FragColor = vec4(col, a) * uAlpha;
}`;

const UNIFORMS = [
  'uTransform', 'uView', 'uPad', 'uTex', 'uRect', 'uFace', 'uSheet', 'uExpression', 'uRig', 'uSeed', 'uBoil', 'uHair', 'uPetSpread', 'uHead', 'uMane', 'uArmL', 'uArmR', 'uLongL', 'uLongR',
  'uSit', 'uBend', 'uDanceHop', 'uStretchFrame', 'uStretchLift', 'uKickL', 'uKickR', 'uCrouch', 'uHunch', 'uLegL', 'uLegR',
  'uSmear', 'uEcho', 'uGlitch', 'uGlitchSeed',
  'uSplit', 'uCollapse', 'uDissolve', 'uPix', 'uSparkle', 'uGlitterDensity', 'uSil', 'uMisreg', 'uRim', 'uAlpha', 'uPx',
];

export const SPRITE = {
  width: 240, height: 420, pad: 56,
  head: { x: 124, y: 144 },
  feet: { x: 128, y: 418 },
  hip: 232, // where she sits
  shoulder: { x: 110, y: 164 },
  hand: { x: 45, y: 213 },
  shoulderR: { x: 135, y: 169 },
  handR: { x: 156, y: 270 },
};

// The crouch as the shader draws it, for her hit test (capri.js): where on the cut-out a point of her crouched
// figure comes from, body and both legs. Same bones, same numbers as the shader.
const CROUCH = {
  L: { hip: [104, 236], kneeS: [96, 300], footS: [100, 418], knee: [58, 178], foot: [98, 250] },
  R: { hip: [122, 236], kneeS: [138, 300], footS: [164, 418], knee: [178, 174], foot: [140, 252] },
};
// Sitting sideways on the edge: both thighs lying along the ledge toward the left of the cut-out, the shins
// hanging down over it (the right leg a little behind). crouch: 2.
const SIDE = {
  L: { hip: [104, 236], kneeS: [96, 300], footS: [100, 418], knee: [52, 232], foot: [44, 330] },
  R: { hip: [122, 236], kneeS: [138, 300], footS: [164, 418], knee: [68, 240], foot: [70, 338] },
};

// Hunched over on the ledge, legs folded to the side like in her drawing: the thighs go down and out to the left of
// the cut-out, the shins fold back under her toward the right, one hand down by her knees. crouch: 3.
const TUCK = {
  L: { hip: [104, 236], kneeS: [96, 300], footS: [100, 418], knee: [40, 252], foot: [100, 276] },
  R: { hip: [122, 236], kneeS: [138, 300], footS: [164, 418], knee: [74, 242], foot: [134, 272] },
};
const SETS = { 1: CROUCH, 2: SIDE, 3: TUCK };

/** Where her knees and feet are drawn with folded legs (s.crouch 1: crouched, 2: sideways, 3: tucked to the side),
 *  with the act's kickL / kickR: crouched, the whole leg turns on its hip
 *  (knees opening); sideways or tucked, the shin swings on its knee. */
export function legPose(s = {}) {
  const c0 = Math.round(s.crouch) || 1;
  const side = c0 === 2 || c0 === 3;
  const set = SETS[c0] || CROUCH;
  const out = {};
  for (const [k, kick] of [['L', -(s.kickL || 0)], ['R', s.kickR || 0]]) {
    const c = set[k];
    if (side) {
      // a swing forward (positive kick) carries the foot out away from her, toward the left of the cut-out
      out[k] = { ...c, knee: c.knee, foot: turn(c.foot, c.knee, k === 'L' ? -kick : kick) };
    } else {
      out[k] = { ...c, knee: turn(c.knee, c.hip, kick), foot: turn(c.foot, c.hip, kick) };
    }
  }
  return out;
}
const legSep = (y) => 117 + Math.max(0, y - 300) * 0.15;
const turn = ([x, y], [cx, cy], a) => {
  const s = Math.sin(a), k = Math.cos(a), dx = x - cx, dy = y - cy;
  return [cx + k * dx - s * dy, cy + s * dx + k * dy];
};
function boneLookup([px, py], a, b, sa, sb) {
  const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy), nx = dx / len, ny = dy / len;
  const sdx = sb[0] - sa[0], sdy = sb[1] - sa[1], sl = Math.hypot(sdx, sdy);
  const rx = px - a[0], ry = py - a[1];
  const t = (rx * nx + ry * ny) / len, w = nx * ry - ny * rx;
  return { t, x: sa[0] + sdx * t - (sdy / sl) * w, y: sa[1] + sdy * t + (sdx / sl) * w };
}
/** Points of the cut-out that may show at sprite point (x, y) when crouched: [{ x, y }]. */
export function crouchSources(x, y, { kickL = 0, kickR = 0, hunch = 0, crouch = 1 } = {}) {
  const out = [];
  const w = hunch ? Math.min(1, Math.max(0, (SPRITE.hip - 4 - y) / 40)) : 0;
  const by = y - hunch * w * w * (3 - 2 * w);
  if (by <= 236) out.push({ x, y: by });
  const legs = legPose({ kickL, kickR, crouch });
  for (const side of ['L', 'R']) {
    const c = legs[side];
    const left = side === 'L';
    const { knee, foot } = c;
    const th = boneLookup([x, y], c.hip, knee, c.hip, c.kneeS);
    if (th.t > -0.2 && th.t < 1.15 && th.y > 230 && th.y < 306 && (left ? th.x < legSep(th.y) : th.x >= legSep(th.y))) out.push(th);
    const sh = boneLookup([x, y], knee, foot, c.kneeS, c.footS);
    if (sh.t > -0.05 && sh.t < 1.06 && sh.y >= 294 && (left ? sh.x < legSep(sh.y) : sh.x >= legSep(sh.y))) out.push(sh);
  }
  return out;
}

export class SpriteRenderer {
  constructor(canvas, image, { textureLimit = 4 } = {}) {
    this.canvas = canvas;
    this.image = image;
    this.textureLimit = textureLimit;
    this.scale = null;
    this.setup();
    // the GPU can be reset (waking from sleep, a driver update): without this she'd stay gone
    canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
    canvas.addEventListener('webglcontextrestored', () => {
      this.setup();
      if (this.scale) this.resize(this.scale);
    });
  }

  // Her shader and picture on the GPU (again, after a reset).
  setup() {
    const options = { premultipliedAlpha: true, alpha: true, antialias: false };
    const gl2 = this.canvas.getContext('webgl2', options);
    const gl = gl2 || this.canvas.getContext('webgl', options);
    this.mipmaps = Boolean(gl2);
    if (!gl) throw new Error('WebGL unavailable');
    this.gl = gl;

    const compile = fragment => {
      const prog = gl.createProgram();
      for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, fragment]]) {
        const sh = gl.createShader(type);
        gl.shaderSource(sh, src);
        gl.compileShader(sh);
        if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
        gl.attachShader(prog, sh);
        gl.deleteShader(sh);
      }
      gl.bindAttribLocation(prog, 0, 'aPos');
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
      return prog;
    };
    this.prog = compile(FRAG);
    this.post = compile(COMPOSITE);
    gl.useProgram(this.prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = 0;
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    this.u = {};
    this.v = {};
    for (const name of UNIFORMS) {
      this.u[name] = gl.getUniformLocation(this.prog, name);
      this.v[name] = gl.getUniformLocation(this.post, name);
    }
    this.target = gl.createFramebuffer();
    this.buffer = gl.createTexture();
    this.bufferSize = null;
    gl.bindTexture(gl.TEXTURE_2D, this.buffer);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.uniform1i(this.u.uTex, 0);
    this.current = null;
    this.textures = new Map();
    this.pending = new Map();
    this.upload('stand', this.image);
    gl.clearColor(0, 0, 0, 0);
  }

  upload(name, image) {
    const gl = this.gl;
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    if (this.mipmaps) gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, this.mipmaps ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.textures.set(name, { texture, image });
    this.trimTextures();
  }

  trimTextures() {
    const gl = this.gl;
    while (this.textures.size > this.textureLimit) {
      const oldest = [...this.textures.keys()].find(key => key !== 'stand' && key !== this.current);
      gl.deleteTexture(this.textures.get(oldest).texture);
      this.textures.delete(oldest);
    }
  }

  prepare(name) {
    const cached = this.textures.get(name);
    if (cached) {
      // Preloading for an upcoming action also refreshes eviction order.
      this.textures.delete(name);
      this.textures.set(name, cached);
      return Promise.resolve(true);
    }
    const pending = this.pending;
    if (!pending.has(name)) {
      pending.set(name, loadCel(name).then(image => {
        if (!image || pending !== this.pending || this.gl.isContextLost()) return false;
        this.upload(name, image);
        pending.delete(name);
        return true;
      }));
    }
    return pending.get(name);
  }

  get drawing() {
    return this.textures.get(this.current)?.image;
  }

  select(name, expression) {
    if (!this.textures.has(name)) {
      this.prepare(name);
      // A late decode must not flash the standing pose between two gestures.
      name = this.current && CEL[this.current].face && !['seat', 'edge', 'top'].includes(this.current)
        ? this.current : 'stand';
    }
    const { gl, u } = this;
    const { texture, image } = this.textures.get(name);
    const art = CEL[name];
    gl.bindTexture(gl.TEXTURE_2D, texture);
    if (name !== this.current) {
      this.current = name;
      const entry = this.textures.get(name);
      this.textures.delete(name);
      this.textures.set(name, entry);
      gl.uniform4f(u.uRect, ...art.rect);
      gl.uniform4f(u.uFace, ...(art.face || [0, 0, 0, 0]));
      gl.uniform4f(u.uSheet, art.width, art.height, 1 / image.width, 1 / image.height);
      gl.uniform1f(u.uRig, name === 'stand' ? 0 : name === 'stretch-standing' ? 8 : art.fixed ? 2 :
        name === 'seat' ? 3 : name === 'edge' ? 4 : name === 'top' ? 5 : name === 'carry' ? 7 : 1);
    }
    const tile = Number.isInteger(expression) ? expression : 6 + Math.floor(expression / 2);
    gl.uniform1f(u.uExpression, art.face ? tile : -1);
  }

  static cssSize(scale) {
    return {
      width: Math.round((SPRITE.height + SPRITE.pad * 2) * scale),
      height: Math.round((SPRITE.height + SPRITE.pad * 2) * scale),
    };
  }

  resize(scale) {
    this.scale = scale;
    const dpr = window.devicePixelRatio || 1;
    const { width, height } = SpriteRenderer.cssSize(scale);
    this.canvas.style.width = `${width}px`;
    this.canvas.style.height = `${height}px`;
    const w = Math.round(width * dpr), h = Math.round(height * dpr);
    if (this.canvas.width !== w) this.canvas.width = w;
    if (this.canvas.height !== h) this.canvas.height = h;
    // Leave room for a full turn. Only rasterize the narrow sprite quad.
    this.setView(SPRITE.width + SPRITE.pad * 2, SPRITE.height + SPRITE.pad * 2, SPRITE.pad, SPRITE.pad);
    this.gl.uniform1f(this.u.uPx, 1 / (scale * dpr));
  }

  // (v81) A close-up instead of all of her: the square of the cut-out from (x0, y0), `side` sprite px across, drawn
  // n device px across (her chat icon, sharp at its own size). Call before each draw (a lost context resets it).
  closeUp(x0, y0, side, n) {
    const { gl, u } = this;
    if (this.canvas.width !== n || this.canvas.height !== n) { this.canvas.width = n; this.canvas.height = n; }
    this.setView(side, side, -x0, -y0);
    gl.uniform1f(u.uPx, Math.max(side / n, .36));
  }

  setView(w, h, x, y) {
    const { gl, canvas } = this;
    const size = canvas.width + 'x' + canvas.height;
    if (size !== this.bufferSize) {
      gl.bindTexture(gl.TEXTURE_2D, this.buffer);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, canvas.width, canvas.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.target);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.buffer, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      this.bufferSize = size;
    }
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.useProgram(this.post);
    gl.uniform4f(this.v.uTransform, 1, 0, 0, 1);
    gl.uniform2f(this.v.uView, h, h);
    gl.uniform2f(this.v.uPad, x + (h - w) / 2, y);
    this.aspect = w / h;
    gl.useProgram(this.prog);
    gl.uniform2f(this.u.uView, w, h);
    gl.uniform2f(this.u.uPad, x, y);
  }

  draw(s, angle = 0, sx = 1, sy = 1) {
    const { gl, u } = this;
    if (s.alpha <= 0) { gl.clear(gl.COLOR_BUFFER_BIT); return; }
    gl.useProgram(this.prog);
    // Held cels and portraits pass zero here. The compositor handles swing.
    const c = Math.cos(angle), sn = Math.sin(angle);
    const x = sx * this.aspect;
    gl.uniform4f(u.uTransform, c * x, -sn * x, sn * sy, c * sy);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.target);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform1f(u.uSeed, s.seed);
    this.select(s.cel || 'stand', s.expression || 0);
    if (this.current === 'stretch-standing') {
      gl.uniform4f(u.uStretchFrame, ...STRETCH_FRAMES[s.stretchFrame ?? 0]);
      gl.uniform2f(u.uStretchLift, s.heelLift ?? 0, s.spineLift ?? 0);
    }
    gl.uniform1f(u.uHair, s.hair);
    gl.uniform1f(u.uPetSpread, s.petSpread ?? 0);
    gl.uniform1f(u.uHead, s.head);
    gl.uniform1f(u.uMane, s.mane);
    gl.uniform1f(u.uArmL, s.armL);
    gl.uniform1f(u.uArmR, s.armR);
    gl.uniform1f(u.uLongL, s.longL);
    gl.uniform1f(u.uLongR, s.longR);
    gl.uniform1f(u.uSit, this.current === 'stand' && s.cel === 'seat' ? 0 : s.sit);
    gl.uniform1f(u.uBend, s.bend);
    gl.uniform1f(u.uDanceHop, s.danceHop ?? 0);
    gl.uniform1f(u.uKickL, s.kickL);
    gl.uniform1f(u.uKickR, s.kickR);
    gl.uniform1f(u.uCrouch, s.crouch || 0);
    gl.uniform1f(u.uHunch, s.hunch || 0);
    if (s.crouch) {
      const legs = legPose(s);
      gl.uniform4f(u.uLegL, ...legs.L.knee, ...legs.L.foot);
      gl.uniform4f(u.uLegR, ...legs.R.knee, ...legs.R.foot);
    }
    gl.uniform1f(u.uGlitch, s.glitch);
    gl.uniform1f(u.uGlitchSeed, s.glitchSeed);
    gl.uniform1f(u.uCollapse, s.collapse);
    gl.uniform1f(u.uDissolve, s.dissolve);
    gl.uniform1f(u.uPix, s.pix || 0);
    gl.uniform1f(u.uSparkle, s.sparkle);
    gl.uniform1f(u.uGlitterDensity, s.glitterDensity ?? 1);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.useProgram(this.post);
    gl.bindTexture(gl.TEXTURE_2D, this.buffer);
    const v = this.v;
    gl.uniform2f(v.uSmear, s.smear[0], s.smear[1]);
    gl.uniform2f(v.uEcho, s.echo[0], s.echo[1]);
    gl.uniform1f(v.uSplit, s.split);
    gl.uniform4f(v.uSil, s.sil[0], s.sil[1], s.sil[2], s.silAmount);
    gl.uniform2f(v.uMisreg, RIM_OFF.x + s.misreg[0], RIM_OFF.y + s.misreg[1]);
    gl.uniform3fv(v.uRim, RIM_RGB);
    gl.uniform1f(v.uAlpha, s.alpha);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
}
