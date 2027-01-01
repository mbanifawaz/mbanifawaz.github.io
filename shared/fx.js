// Shared screen-space effects for the 3D modes (run after OutputPass, on the final image).
const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';

// Lens: colour fringes toward the edges (uShift, driven by motion), film grain and a vignette.
export const LensShader = {
  uniforms: { tDiffuse: { value: null }, uShift: { value: .0015 }, uTime: { value: 0 }, uGrain: { value: .045 }, uVig: { value: .45 } },
  vertexShader: VERT,
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uShift, uTime, uGrain, uVig; varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)) + uTime * 61.7) * 43758.5453); }
    void main(){
      vec2 d = vUv - .5; float r = dot(d, d);
      vec2 off = d * uShift * (.5 + r * 4.);
      vec3 c = vec3(texture2D(tDiffuse, vUv + off).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - off).b);
      c += (hash(vUv * 1000.) - .5) * uGrain;
      c *= 1. - smoothstep(.1, .65, r) * uVig;
      gl_FragColor = vec4(c, 1.);
    }`,
};

// Light shafts: a radial blur toward the sun's screen position, added on top of the image.
// Only bright pixels contribute, so the sun and glowing windows streak while the rest stays clean.
export const RaysShader = {
  uniforms: { tDiffuse: { value: null }, uSun: { value: null }, uStrength: { value: .35 }, uOn: { value: 1 } },
  vertexShader: VERT,
  fragmentShader: `uniform sampler2D tDiffuse; uniform vec2 uSun; uniform float uStrength, uOn; varying vec2 vUv;
    void main(){
      vec3 base = texture2D(tDiffuse, vUv).rgb;
      if (uOn < .01) { gl_FragColor = vec4(base, 1.); return; }
      vec2 step = (vUv - uSun) / 36.;
      vec2 uv = vUv; float w = 1.; vec3 acc = vec3(0.);
      for (int i = 0; i < 36; i++) {
        uv -= step;
        vec3 s = texture2D(tDiffuse, clamp(uv, 0., 1.)).rgb;
        acc += max(s - .86, 0.) * w;
        w *= .95;
      }
      float fall = 1. - smoothstep(.0, .9, distance(vUv, uSun));
      gl_FragColor = vec4(base + acc / 36. * uStrength * 4. * fall * uOn, 1.);
    }`,
};
