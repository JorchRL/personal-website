// The moor at dusk: one fragment shader on one full-screen triangle.
//
// The ground is a heightfield, terrainBase (four octaves of value noise for
// long swells, plus a knoll under the stone) with two finer octaves of
// tussocks on top. The standing stone is a rounded box, narrowing upward,
// cut by a slanted plane for a broken top and roughened with noise. The
// march takes up to 120 steps of the scene's distance bound (the heightfield's
// vertical distance scaled by 0.55, so it never steps through a slope; the
// stone's distance by 0.8), with a hit tolerance that grows with distance.
//
// Lighting: a low sun (direct light with soft shadows from a 28-step march
// against the coarse terrain and the stone), a sky ambient, a little bounce
// from the side away from the sun, and a rim where a slope turns from the
// eye toward the sun. The sky: a horizon gradient warmest toward the sun, a
// cloud deck (four octaves of noise, projected on a plane, drifting with the
// wind), the sun's disc, and stars that come out as the sun sets.
// Atmosphere: distance haze plus an analytic height fog (density falling
// off exponentially with height, integrated along the ray in closed form), so
// mist pools in the hollows. Then a grade: an exponential tone curve, gamma,
// a gentle S-curve and tint, a vignette, and a little noise against banding.
//
// Every technique has a switch: uShadow, uFog, uClouds, uStars, uGrade,
// uVignette, uDither. A switched-off technique's code is skipped.

export const MOOR_FRAGMENT = `#version 300 es
precision highp float;
uniform vec2  uRes;
uniform float uTime;
uniform vec2  uLook;   // yaw, pitch (radians)
uniform float uProg;   // the walk, 0..1
uniform float uSun;    // sun elevation (radians)
uniform float uMist;   // 0..1
uniform float uWind;   // 0..1
uniform vec2  uShift;  // where the stone sits on screen
uniform float uShadow, uFog, uClouds, uStars, uGrade, uVignette, uDither;
out vec4 outColor;

vec3 gStone;
vec3 gSunDir;

float hash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3. - 2. * f);
  float a = hash(i), b = hash(i + vec2(1, 0)), c = hash(i + vec2(0, 1)), d = hash(i + vec2(1, 1));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
const mat2 M2 = mat2(1.6, 1.2, -1.2, 1.6);
float fbm4(vec2 p) { float f = 0., a = .5; for (int i = 0; i < 4; i++) { f += a * noise(p); p = M2 * p; a *= .5; } return f; }

// The moor: long low swells, a knoll under the stone, tussocks up close.
float terrainBase(vec2 p) {
  float h = fbm4(p * .021 + vec2(3.1, 7.7)) * 15. - 7.;
  h += 2.6 * exp(-dot(p, p) * .0035);
  return h;
}
float terrain(vec2 p) { return terrainBase(p) + .30 * noise(M2 * p * .3) + .09 * noise(M2 * M2 * p * .36); }

float sdStone(vec3 p) {
  p -= gStone;
  float c = cos(.085), s = sin(.085);
  p.xy = mat2(c, -s, s, c) * p.xy;
  float cy = cos(.75), sy = sin(.75);
  p.xz = mat2(cy, -sy, sy, cy) * p.xz;
  float k = 1. - .22 * clamp((p.y + 2.) * .25, 0., 1.);
  vec3 b = vec3(.62 * k, 2.1, .30 * k);
  vec3 q = abs(p) - b + .14;
  float d = length(max(q, 0.)) + min(max(q.x, max(q.y, q.z)), 0.) - .14;
  d = max(d, dot(p, normalize(vec3(.35, 1., .1))) - 1.75);   // a slanted, broken top
  d += .045 * (noise(p.xy * 4.5 + p.z * 2.) + noise(p.zy * 3.7 - 4.)) - .045;
  return d * .8;
}

float map(vec3 p) { return min((p.y - terrain(p.xz)) * .55, sdStone(p)); }

float march(vec3 ro, vec3 rd) {
  float t = .3;
  for (int i = 0; i < 120; i++) {
    vec3 p = ro + rd * t;
    float d = map(p);
    if (abs(d) < .0018 * t) return t;
    if (t > 240. || (p.y > 10. && rd.y > 0.)) return -1.;
    t += max(d, .0015 * t);
  }
  return (t < 240. && rd.y < .08) ? t : -1.;
}

vec3 tNormal(vec2 p, float t) {
  float e = .03 + .0025 * t;
  return normalize(vec3(terrain(p - vec2(e, 0)) - terrain(p + vec2(e, 0)), 2. * e, terrain(p - vec2(0, e)) - terrain(p + vec2(0, e))));
}
vec3 sNormal(vec3 p) {
  const vec2 k = vec2(1, -1); float e = .004;
  return normalize(k.xyy * sdStone(p + k.xyy * e) + k.yyx * sdStone(p + k.yyx * e) + k.yxy * sdStone(p + k.yxy * e) + k.xxx * sdStone(p + k.xxx * e));
}

float softShadow(vec3 ro, vec3 rd) {
  float res = 1., t = .6;
  for (int i = 0; i < 28; i++) {
    vec3 p = ro + rd * t;
    float h = min(p.y - terrainBase(p.xz) - .2, sdStone(p));
    res = min(res, 10. * h / t);
    t += clamp(h, .25, 5.);
    if (res < .005 || t > 90.) break;
  }
  return clamp(res, 0., 1.);
}

float dusk() { return smoothstep(-.12, .11, uSun); }

vec3 horizon(vec3 rd) {
  float sd = max(dot(normalize(vec3(rd.x, 0., rd.z)), normalize(vec3(gSunDir.x, 0., gSunDir.z))), 0.);
  float k = dusk();
  vec3 cool = mix(vec3(.05, .06, .10), vec3(.13, .12, .17), k);
  vec3 warm = mix(vec3(.30, .13, .12), vec3(.92, .40, .17), k);
  return mix(cool, warm, pow(sd, 3.) * (.55 + .45 * k));
}

vec3 sky(vec3 rd) {
  float k = dusk();
  float y = max(rd.y, 0.);
  float sd = max(dot(rd, gSunDir), 0.);
  vec3 zen = mix(vec3(.008, .013, .03), vec3(.03, .05, .105), k);
  vec3 col = mix(horizon(rd), zen, pow(clamp(y * 1.6, 0., 1.), .45));
  col += vec3(1., .45, .18) * pow(sd, 14.) * exp(-y * 7.) * (.12 + .45 * k);
  col += vec3(1., .62, .34) * pow(sd, 90.) * .8 * k;
  col += vec3(1.4, .95, .6) * smoothstep(.99955, .99975, sd) * smoothstep(-.004, .006, rd.y) * 4.;
  float cl = 0.;
  if (uClouds > .5 && rd.y > 0.) {
    vec2 cuv = rd.xz / (rd.y + .06) * .9 + vec2(uTime * (.004 + .03 * uWind), uTime * .002);
    cl = smoothstep(.42, .82, fbm4(cuv * .8 + vec2(0., 4.)));
    cl *= smoothstep(0., .18, rd.y);
    vec3 lit = mix(vec3(.035, .035, .05), vec3(.85, .36, .18) * (.25 + .75 * k), pow(sd, 2.5) * .9 + .06 * k);
    col = mix(col, lit, cl * .78);
  }
  if (uStars > .5) {
    // Stars come out as the light goes.
    float night = 1. - smoothstep(-.10, .02, uSun);
    vec2 sp = rd.xz / (rd.y + 1.) * 70.;
    vec2 id = floor(sp);
    float hs = hash(id);
    vec2 f = fract(sp) - .5 - (vec2(hash(id + 3.1), hash(id + 7.7)) - .5) * .6;
    float star = step(.982, hs) * smoothstep(.12, .0, length(f)) * (.5 + .5 * sin(uTime * 1.5 + hs * 80.));
    col += vec3(.75, .82, 1.) * star * night * smoothstep(.08, .35, rd.y) * (1. - cl) * 1.4;
  }
  return col;
}

void main() {
  vec2 uv = (gl_FragCoord.xy * 2. - uRes) / uRes.y;
  float k = dusk();

  float az = 1.98;
  gSunDir = normalize(vec3(sin(az) * cos(uSun), sin(uSun), cos(az) * cos(uSun)));
  gStone = vec3(0., terrainBase(vec2(0.)) + 1.45, 0.);

  // The walk: from the far side of the swell toward the stone.
  float pr = smoothstep(0., 1., uProg);
  vec2 cxz = vec2(-7. + 4. * pr + sin(uTime * .05) * .7, 29. - 16. * pr);
  vec3 ro = vec3(cxz.x, 0., cxz.y);
  ro.y = max(terrainBase(cxz), terrainBase(cxz + vec2(0., -3.))) + mix(3.6, 2.0, pr) + sin(uTime * .13) * .06;
  vec3 ta = gStone + vec3(0., mix(.9, 1.6, pr), 0.);
  vec3 fw = normalize(ta - ro);
  // Turn the head.
  float cyaw = cos(uLook.x), syaw = sin(uLook.x);
  fw.xz = mat2(cyaw, -syaw, syaw, cyaw) * fw.xz;
  fw = normalize(fw + vec3(0., uLook.y, 0.));
  vec3 rt = normalize(cross(fw, vec3(0, 1, 0)));
  vec3 up = cross(rt, fw);
  vec3 rd = normalize((uv.x - uShift.x) * rt + (uv.y - uShift.y) * up + 1.75 * fw);

  vec3 sunCol = mix(vec3(1., .36, .14), vec3(1., .63, .36), smoothstep(-.01, .12, uSun)) * smoothstep(-.035, .015, uSun);
  vec3 ambCol = mix(vec3(.045, .055, .09), vec3(.13, .12, .16), k);

  vec3 col;
  float t = march(ro, rd);
  if (t < 0.) {
    col = sky(rd);
  } else {
    vec3 p = ro + rd * t;
    bool isStone = sdStone(p) < (p.y - terrain(p.xz)) * .55;
    vec3 n, alb;
    if (isStone) {
      n = sNormal(p);
      alb = vec3(.15, .14, .13) * (.75 + .5 * noise(p.xy * 3. + p.z));
      alb = mix(alb, vec3(.22, .21, .12), smoothstep(.55, .85, noise(p.xy * 6.1 + p.zx * 2.)) * .7);   // lichen
    } else {
      n = tNormal(p.xz, t);
      float n1 = noise(p.xz * .33), n2 = noise(p.xz * .08 + 7.);
      alb = vec3(.045, .036, .034);                                         // peat
      alb = mix(alb, vec3(.08, .04, .062), smoothstep(.25, .75, n2));       // heather
      alb = mix(alb, vec3(.10, .085, .045), smoothstep(.35, .95, n1) * .7); // dry grass
      alb *= mix(1., .7 + .6 * noise(M2 * p.xz * 1.6), exp(-t * .06));
    }
    float sh = 1.;
    float dif = clamp(dot(n, gSunDir), 0., 1.);
    if (uShadow > .5 && dif > .001 && sunCol.r > .001) sh = softShadow(p + n * .15, gSunDir);
    float back = clamp(dot(n, normalize(vec3(-gSunDir.x, 0., -gSunDir.z))), 0., 1.);
    vec3 lin = sunCol * dif * sh * 1.9 + ambCol * (.55 + .45 * n.y) * 1.3 + sunCol * back * .05;
    // A grazing rim where the slope turns away from the eye, toward the sun.
    float rim = pow(clamp(1. + dot(rd, n), 0., 1.), 4.) * pow(max(dot(rd, gSunDir), 0.), 2.);
    col = alb * lin + sunCol * rim * .5 * sh;

    if (uFog > .5) {
      // Distance haze, plus height mist pooling in the hollows: density
      // c·exp(−hb·(y − base)) integrated along the ray in closed form.
      float dens = .0035 + .009 * uMist;
      float hb = .32;
      float mistBase = -2.2;
      float drift = .55 + .9 * noise(p.xz * .045 + vec2(uTime * (.01 + .05 * uWind), 0.));
      float c = (.02 + .11 * uMist) * drift;
      float ry = rd.y; if (abs(ry) < .0005) ry = .0005;
      float hf = c * exp(-(ro.y - mistBase) * hb) * (1. - exp(-t * ry * hb)) / ry;
      float fogAmt = 1. - exp(-(t * dens + max(hf, 0.)));
      vec3 fc = horizon(rd) * (.7 + .25 * k);
      fc += vec3(1., .5, .22) * pow(max(dot(rd, gSunDir), 0.), 12.) * .35 * k;
      col = mix(col, fc, clamp(fogAmt, 0., 1.));
    }
  }

  if (uGrade > .5) {
    col = 1. - exp(-col * 1.45);
    col = pow(col, vec3(.4545));
    col = mix(col, col * col * (3. - 2. * col), .3);
    col *= vec3(1.0, .985, 1.02);
  } else {
    col = pow(clamp(col, 0., 1.), vec3(.4545));
  }
  vec2 q = gl_FragCoord.xy / uRes;
  if (uVignette > .5) col *= .55 + .45 * pow(16. * q.x * q.y * (1. - q.x) * (1. - q.y), .18);
  if (uDither > .5) col += (hash(gl_FragCoord.xy + fract(uTime) * 91.) - .5) / 140.;
  outColor = vec4(col, 1.);
}
`;
