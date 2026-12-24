// Sews cape meshes to the simulated sheet: every stitched vertex rides on it, relief and all.
import * as THREE from 'three';
import { PHONE } from '../../stage.js';
import { COLLAR, ROWS, TALL, WIDE } from './pattern.js';

export const UNDER = 3; // cloth hanging this far under a limb is taken along to the right side of it, in limb radii
export const PLANES = 9; // a floor and eight walls
const SKIN = 0.003; // the innermost of them stays this far off everything solid
const LAYERS = 0.03; // squashed flat, everything sewn on still lies in the right order within this height

// The sheet arrives as three fields side by side in one texture: place (and how free it is to change sides), across, outward. The rows below list what is solid,
// four texels each: three rows of an ellipsoid (shell.js), then the side of it the cloth belongs on (0 for any) and its size,
// plus its number if it is his own, and under those the side for cloth near the collar. `snug` tells where the cloth was modelled, as each of those sees it.
const HEAD = `
  attribute vec3 stitch, relief, nap; // stitch: thread, row, and the layer from lining 0 to lace 1, or -1 if it is not sewn on
  uniform highp sampler2D sheet, snug;
  uniform mat4 home;
  uniform int solids;
  uniform vec4 planes[${PLANES}];
  vec4 thread(ivec2 c, vec2 f, int field) {
    c.x += field * ${WIDE};
    return mix(mix(texelFetch(sheet, c, 0), texelFetch(sheet, c + ivec2(1, 0), 0), f.x),
      mix(texelFetch(sheet, c + ivec2(0, 1), 0), texelFetch(sheet, c + ivec2(1, 1), 0), f.x), f.y);
  }
  mat3 grain(ivec2 c, vec2 f) {
    vec3 outward = normalize(thread(c, f, 2).xyz), across = thread(c, f, 1).xyz;
    across = normalize(across - outward * dot(across, outward));
    return mat3(across, cross(outward, across), outward);
  }
  float lift(float layer, vec3 outward, vec3 off) { return ${SKIN} + ${LAYERS} * (dot(outward, off) > 0.0 ? layer : 1.0 - layer); }
  vec3 clear(vec4 thread, vec3 relief, vec3 outward, vec3 stitch) {
    vec3 p = thread.xyz + relief;
    float layer = stitch.z, lobes = float(textureSize(snug, 0).y), loose = clamp((stitch.y * ${(ROWS / TALL).toFixed(4)} - ${COLLAR}.0) / 6.0, 0.0, 1.0), free = thread.w, under = 1.0 + loose * free * ${UNDER - 1}.0;
    for (int n = 0, still = 0; n < solids * 4 && still < solids; n++, still++) { // stepping off one may be stepping into the next
      int i = n % solids * 4;
      mat4 s = mat4(texelFetch(sheet, ivec2(i, ${TALL}), 0), texelFetch(sheet, ivec2(i + 1, ${TALL}), 0), texelFetch(sheet, ivec2(i + 2, ${TALL}), 0), vec4(0.0));
      vec4 over = texelFetch(sheet, ivec2(i + 3, ${TALL}), 0);
      vec3 q = (vec4(p, 1.0) * s).xyz;
      float square = dot(q, q), number = floor(over.w), size = over.w - number, close = 99.0, far = 1.0 + ${(LAYERS + SKIN).toFixed(3)} / size;
      if (square > far * far + under * under) continue;
      if (number > 0.0) {
        vec3 design = textureLod(snug, vec2((stitch.x + 0.5) / ${WIDE}.0, (stitch.y + 0.5 + (number - 1.0) * ${TALL}.0) / lobes), 0.0).xyz;
        close = length(design + (vec4(relief, 0.0) * s).xyz);
      }
      vec3 above = texelFetch(sheet, ivec2(n % solids, ${TALL + 1}), 0).xyz, side = close < 1.0 || (loose < 1.0 && dot(above, above) == 0.0) ? vec3(0.0) : mix(above, over.xyz, loose);
      vec3 way = normalize(mat3(s) * q); // the shortest
      if (dot(side, side) > 0.0) way = normalize(mix(way, normalize(side), free));
      vec3 up = (vec4(way, 0.0) * s).xyz;
      float k = length(up), height = dot(q, up) / k, limit = min(close, 1.0 + lift(layer, outward, way) / size), top = sqrt(max(0.0, limit * limit - square + height * height));
      if (top > 0.0 && height < top - 1e-3 && height > -under) { p += way * (top - height) / k; still = -1; }
    }
    for (int i = 0; i < ${PLANES}; i++) p -= planes[i].xyz * max(0.0, dot(planes[i].xyz, p) - planes[i].w + lift(layer, outward, -planes[i].xyz));
    return p;
  }`;
const CROSSING = `ivec2 c = min(ivec2(stitch.xy), ivec2(${WIDE - 2}, ${TALL - 2})); vec2 f = stitch.xy - vec2(c);`;
const NORMAL = `
  if (stitch.z >= 0.0) { ${CROSSING} objectNormal = mat3(home) * grain(c, f) * nap; }`;
const place = (solid) => `
  if (stitch.z >= 0.0) {
    ${CROSSING}
    vec4 p = thread(c, f, 0);
    mat3 g = grain(c, f);
    p.xyz = ${solid ? 'clear(p, g * relief, g[2], stitch)' : 'p.xyz + g * relief'};
    transformed = (home * vec4(p.xyz, 1.0)).xyz;
  }`;

function follow(material, uniforms) {
  const solid = !(PHONE && material.isMeshDepthMaterial); // a phone does not look that closely at shadows
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${HEAD}`)
      .replace('#include <skinnormal_vertex>', (chunk) => (material.isMeshDepthMaterial ? chunk : `${chunk}\n${NORMAL}`))
      .replace('#include <skinning_vertex>', `#include <skinning_vertex>\n${place(solid)}`);
  };
  material.customProgramCacheKey = () => 'cape';
  return material;
}

/** Give everything sewn to the cape materials that follow the sheet. */
export function sew(model, uniforms) {
  model.traverse((mesh) => {
    if (!mesh.geometry?.attributes.stitch) return;
    const home = { value: new THREE.Matrix4() }, own = { ...uniforms, home };
    mesh.material = follow(mesh.material.clone(), own);
    mesh.customDepthMaterial = follow(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), own);
    mesh.onBeforeRender = mesh.onBeforeShadow = () => home.value.copy(mesh.matrixWorld).invert();
  });
}
