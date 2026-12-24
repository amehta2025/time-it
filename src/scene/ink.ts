import { BackSide, Color, DoubleSide, ShaderMaterial } from 'three'
import { DESK_COLOR, PAPER_COLOR } from './paper'

export const INK = '#1f1d1a'
/** The coach's red pencil. Used only for the selected player. */
export const ACCENT = '#c23b2a'

/** Shared by every material: distant things fade into the paper. */
export const mist = { near: { value: 400 }, far: { value: 900 }, paper: { value: new Color(PAPER_COLOR) } }
export const desk = new Color(DESK_COLOR)

const uniforms = () => ({ mistNear: mist.near, mistFar: mist.far, paper: mist.paper })
const FINISH = /* glsl */ `
  c = mix(c, paper, smoothstep(mistNear, mistFar, vDepth));
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
`

/** Flat ink on the page. `fade` 1 leaves bare paper, `tint` 1 turns it red, `slim` below 1 draws thinner lines. */
export function pageInk() {
  return new ShaderMaterial({
    side: DoubleSide,
    depthTest: false,
    depthWrite: false,
    uniforms: { ...uniforms(), fade: { value: 0 }, tint: { value: 0 }, slim: { value: 1 }, accent: { value: new Color(ACCENT) } },
    vertexShader: /* glsl */ `
      attribute vec3 color;
      attribute float edge;
      varying vec3 vColor;
      varying float vDepth, vEdge;
      void main() {
        vColor = color;
        vEdge = edge;
        vec4 p = modelViewMatrix * vec4(position, 1.0);
        vDepth = -p.z;
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 paper, accent;
      uniform float fade, tint, slim, mistNear, mistFar;
      varying vec3 vColor;
      varying float vDepth, vEdge;
      void main() {
        if (abs(vEdge) > slim) discard;
        vec3 c = mix(mix(vColor, accent, tint), paper, fade);
        ${FINISH}
      }`,
  })
}

/** A plain surface with pen hatching on its dark side. */
export function hatched(color: string, line = INK) {
  return new ShaderMaterial({
    uniforms: { ...uniforms(), base: { value: new Color(color) }, line: { value: new Color(line) } },
    vertexShader: /* glsl */ `
      varying vec3 vNormal, vPlace;
      varying float vDepth;
      void main() {
        vNormal = normalize(mat3(modelMatrix) * normal);
        vPlace = position;
        vec4 p = modelViewMatrix * vec4(position, 1.0);
        vDepth = -p.z;
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 paper, base, line;
      uniform float mistNear, mistFar;
      varying vec3 vNormal, vPlace;
      varying float vDepth;
      void main() {
        float light = dot(normalize(vNormal), normalize(vec3(-0.55, 0.75, 0.35)));
        float s = (vPlace.y + vPlace.x * 0.7 + vPlace.z * 0.4) * 13.0;
        float blur = fwidth(s);
        float width = smoothstep(0.35, -0.7, light) * 0.62;
        float stripe = abs(fract(s) - 0.5) * 2.0;
        float drawn = 1.0 - smoothstep(width - blur, width + blur, stripe);
        // Far away the lines are too fine to see, so use their average darkness.
        float dark = mix(drawn, width, smoothstep(0.4, 1.0, blur)) * step(0.02, width);
        vec3 c = mix(base, line, dark * 0.85);
        ${FINISH}
      }`,
  })
}

/** A pen outline: the same shape, slightly bigger, seen from the inside. */
export function outline() {
  return new ShaderMaterial({
    side: BackSide,
    uniforms: { ...uniforms(), ink: { value: new Color(INK) } },
    vertexShader: /* glsl */ `
      varying float vDepth;
      void main() {
        vec4 p = modelViewMatrix * vec4(position, 1.0);
        float width = clamp(-p.z * 0.0032, 0.022, 0.12);
        p.xyz += normalize(normalMatrix * normal) * width;
        vDepth = -p.z;
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 paper, ink;
      uniform float mistNear, mistFar;
      varying float vDepth;
      void main() {
        vec3 c = ink;
        ${FINISH}
      }`,
  })
}
