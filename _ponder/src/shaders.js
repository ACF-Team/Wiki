// The model shader is GMX's vertexlit_and_unlit_generic(_bump) and skin, for one sun and an ambient cube

export const BASIC_VS = `#version 300 es
layout(location=0) in vec3 aPos; layout(location=1) in vec2 aUV; layout(location=2) in vec4 aColor;
uniform mat4 uViewProj, uModel; out vec2 vUV; out vec4 vColor; out vec3 vWorld;
void main() { vec4 w = uModel * vec4(aPos, 1.0); vWorld = w.xyz; vUV = aUV; vColor = aColor; gl_Position = uViewProj * w; }`

const CLIP = `uniform vec4 uClip[6]; uniform int uClips;
void clipPlanes(vec3 p) { for (int i = 0; i < uClips; i++) if (dot(uClip[i].xyz, p) < uClip[i].w) discard; }`

export const BASIC_FS = `#version 300 es
precision highp float; in vec2 vUV; in vec4 vColor; in vec3 vWorld; out vec4 oColor;
uniform sampler2D uBase; uniform vec4 uTint; uniform float uAlphaRef; uniform bool uNoTexAlpha; ${CLIP}
void main() {
  clipPlanes(vWorld);
  vec4 t = texture(uBase, vUV); if (uNoTexAlpha) t.a = 1.0;
  oColor = t * vColor * uTint; if (oColor.a < uAlphaRef) discard;
}`

export const BLUR_FS = `#version 300 es
precision highp float; in vec2 vUV; out vec4 oColor; uniform sampler2D uBase; uniform vec2 uStep;
void main() {
  float w[7] = float[7](0.199471, 0.176033, 0.120985, 0.064759, 0.026995, 0.008764, 0.002216);
  vec4 c = texture(uBase, vUV) * w[0];
  for (int i = 1; i < 7; i++) c += (texture(uBase, vUV + uStep * float(i)) + texture(uBase, vUV - uStep * float(i))) * w[i];
  oColor = c;
}`

export const MODEL_VS = `#version 300 es
layout(location=0) in vec3 aPos; layout(location=1) in vec2 aUV; layout(location=2) in vec4 aColor; layout(location=3) in vec3 aNormal; layout(location=4) in vec4 aTangent;
uniform mat4 uViewProj, uModel; out vec2 vUV; out vec4 vColor; out vec3 vWorld, vNormal; out vec4 vTangent;
void main() {
  vec4 w = uModel * vec4(aPos, 1.0); vWorld = w.xyz; vUV = aUV; vColor = aColor;
  vNormal = normalize(mat3(uModel) * aNormal); vTangent = vec4(mat3(uModel) * aTangent.xyz, aTangent.w);
  gl_Position = uViewProj * w;
}`

export const modelFs = d => `#version 300 es
precision highp float;
${Object.entries(d).filter(([, v]) => v).map(([k, v]) => `#define ${k} ${v === true ? 1 : v}`).join('\n')}
in vec2 vUV; in vec4 vColor; in vec3 vWorld, vNormal; in vec4 vTangent; out vec4 oColor;
uniform sampler2D uBase, uBump, uEnvMask, uExponent, uDetail, uSelfIllum, uLightWarp, uPhongWarp;
uniform vec4 uTint; uniform vec3 uEye, uAmbient[6], uSunDir, uSunColor;
uniform vec3 uEnvTint, uEnvContrast, uEnvSaturation, uSelfIllumTint, uPhongTint, uFresnel;
uniform float uAlphaRef, uTintReplace, uPhongExp, uPhongBoost, uRimExp, uRimBoost, uEnvFresnel, uDetailScale, uDetailBlend;
${CLIP}
#define saturate(x) clamp(x, 0.0, 1.0)
vec3 GammaToLinear(vec3 c) { return pow(max(c, 0.0), vec3(2.2)); }
vec3 AmbientLight(vec3 n) {
  vec3 s = n * n;
  return s.x * (n.x < 0.0 ? uAmbient[1] : uAmbient[0]) + s.y * (n.y < 0.0 ? uAmbient[3] : uAmbient[2]) + s.z * (n.z < 0.0 ? uAmbient[5] : uAmbient[4]);
}
vec3 DiffuseTerm(vec3 n) {
  float l = dot(n, uSunDir);
#ifdef HALFLAMBERT
  l = saturate(l * 0.5 + 0.5);
  #ifndef LIGHTWARP
  l *= l;
  #endif
#else
  l = saturate(l);
#endif
#ifdef LIGHTWARP
  return 2.0 * GammaToLinear(texture(uLightWarp, vec2(l, 0.5)).rgb);
#else
  return vec3(l);
#endif
}
// Stands in for the map's cubemap
vec3 EnvMap(vec3 r) {
  r = normalize(r); float h = r.z;
  vec3 sky = mix(vec3(0.42, 0.47, 0.52), vec3(0.10, 0.19, 0.38), smoothstep(0.0, 0.8, h)), ground = mix(vec3(0.17, 0.17, 0.14), vec3(0.07, 0.075, 0.05), smoothstep(0.0, 0.5, -h));
  return mix(ground, sky, smoothstep(-0.06, 0.06, h)) + uSunColor * 0.35 * pow(saturate(dot(r, uSunDir)), 40.0);
}
float Fresnel(vec3 n, vec3 e, vec3 ranges) {
  float f = saturate(1.0 - dot(n, e)); f = f * f - 0.5;
  return ranges.y + (f >= 0.0 ? (ranges.z - ranges.y) * 2.0 : (ranges.y - ranges.x) * 2.0) * f;
}
void main() {
  clipPlanes(vWorld);
  vec4 base = texture(uBase, vUV); base.rgb = GammaToLinear(base.rgb);
#ifdef ALPHATEST
  if (base.a * uTint.a < uAlphaRef) discard;
#endif
#ifdef DETAIL
  vec4 detail = texture(uDetail, vUV * uDetailScale);
  #if DETAIL_MODE != 0
  detail.rgb = GammaToLinear(detail.rgb);
  #endif
  #if DETAIL_MODE == 0
  base.rgb *= mix(vec3(1.0), 2.0 * detail.rgb, uDetailBlend);
  #elif DETAIL_MODE == 1
  base.rgb += uDetailBlend * detail.rgb;
  #elif DETAIL_MODE == 2
  base.rgb = mix(base.rgb, detail.rgb, uDetailBlend * detail.a);
  #elif DETAIL_MODE == 3
  base = mix(base, detail, uDetailBlend);
  #elif DETAIL_MODE == 4
  base.rgb = mix(base.rgb, detail.rgb, uDetailBlend * (1.0 - base.a)); base.a = detail.a;
  #elif DETAIL_MODE == 7
  base.rgb *= mix(vec3(1.0), 2.0 * vec3(mix(detail.r, detail.a, base.a)), uDetailBlend);
  #elif DETAIL_MODE == 8
  base = mix(base, base * detail, uDetailBlend);
  #elif DETAIL_MODE == 9
  base.a = mix(base.a, base.a * detail.a, uDetailBlend);
  #endif
#endif
  vec3 eye = normalize(uEye - vWorld), n = normalize(vNormal);
  vec4 bump = vec4(0.5, 0.5, 1.0, 1.0);
#ifdef BUMP
  bump = texture(uBump, vUV);
  if (dot(vTangent.xyz, vTangent.xyz) > 0.0) {
    vec3 t = normalize(vTangent.xyz), b = cross(n, t) * vTangent.w, m = bump.xyz * 2.0 - 1.0;
  #ifdef BASEALPHAPHONG
    m = vec3(0.0, 0.0, 1.0);
  #endif
    n = normalize(m.x * t + m.y * b + m.z * n);
  }
#endif
  vec3 light = vec3(1.0);
#ifdef LIT
  light = AmbientLight(n) + uSunColor * DiffuseTerm(n);
#endif
  vec3 tint = GammaToLinear(uTint.rgb), albedo = base.rgb * tint;
#ifdef BLENDTINT
  albedo = mix(base.rgb, mix(albedo, tint, uTintReplace), base.a);
#endif
#ifdef VERTEXCOLOR
  albedo *= GammaToLinear(vColor.rgb);
#endif
  float alpha = uTint.a;
#if !defined(SELFILLUM) && !defined(BLENDTINT) && !defined(BASEALPHAENV) && !defined(BASEALPHAPHONG)
  alpha *= base.a;
#endif
#ifdef VERTEXALPHA
  alpha *= vColor.a;
#endif
  vec3 diffuse = albedo * light, spec = vec3(0.0);
#ifdef SELFILLUM
  #ifdef SELFILLUMMASK
  diffuse = mix(diffuse, uSelfIllumTint * albedo, texture(uSelfIllum, vUV).rgb);
  #else
  diffuse = mix(diffuse, uSelfIllumTint * albedo, base.a);
  #endif
#endif
#if defined(DETAIL) && DETAIL_MODE == 5
  diffuse += uDetailBlend * detail.rgb;
#endif
  vec3 reflected = 2.0 * n * dot(n, eye) - eye;
#ifdef PHONG
  #ifdef BASEALPHAPHONG
  float mask = base.a;
  #else
  float mask = bump.a;
  #endif
  #ifdef INVERTPHONG
  mask = 1.0 - mask;
  #endif
  float ranges = Fresnel(n, eye, uFresnel), exponent = uPhongExp, rimMask = 1.0; vec3 specTint = uPhongTint;
  #ifdef EXPONENTMAP
  vec4 e = texture(uExponent, vUV); if (exponent < 0.0) exponent = 1.0 + 149.0 * e.r;
    #ifdef ALBEDOTINT
  specTint = mix(vec3(1.0), base.rgb, e.g);
    #endif
    #ifdef RIMMASK
  rimMask = e.a;
    #endif
  #endif
  float ldr = saturate(dot(reflected, uSunDir)), ndl = saturate(dot(n, uSunDir));
  vec3 s = vec3(pow(ldr, max(exponent, 0.001)));
  #ifdef PHONGWARP
  s *= texture(uPhongWarp, vec2(s.x, ranges)).rgb;
  #else
  mask *= ranges;
  #endif
  spec = s * ndl * uSunColor * mask * uPhongBoost;
  #ifdef RIM
  float rf = pow(saturate(1.0 - dot(n, eye)), 4.0) * rimMask;
  spec = max(spec, pow(ldr, uRimExp) * ndl * uSunColor * rf) + AmbientLight(eye) * uRimBoost * saturate(rf * n.z);
  #endif
  spec *= specTint;
#endif
#ifdef ENVMAP
  vec3 env = EnvMap(reflected) * uEnvTint;
  #ifdef ENVMASK
  env *= texture(uEnvMask, vUV).rgb;
  #endif
  #ifdef BASEALPHAENV
    #ifdef PHONG
  env *= base.a;
    #else
  env *= 1.0 - base.a;
    #endif
  #endif
  #ifdef BUMPALPHAENV
  env *= bump.a;
  #endif
  #ifdef PHONG
  env *= mix(1.0, ranges, uEnvFresnel);
  #endif
  env = mix(env, env * env, uEnvContrast); env = mix(vec3(dot(env, vec3(0.299, 0.587, 0.114))), env, uEnvSaturation);
  spec += env;
#endif
  oColor = vec4(pow(max(diffuse + spec, 0.0), vec3(1.0 / 2.2)), alpha);
}`
