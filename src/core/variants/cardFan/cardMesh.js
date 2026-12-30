/**
 * A flat picture turned in space, drawn in one pass: four corners through a
 * lens, the artwork laid over them in true perspective, and in the same shader
 * its rounded corners, the light that crosses it and the rainbow film of a
 * foil card. Nothing is baked per card and no filter is used, so ten of them
 * cost ten small quads. WebGL, as the scene runs on.
 */
import {Geometry, GlProgram, Mesh, Shader, UniformGroup} from 'pixi.js';

// The corners come projected already; their depth as `w` keeps the artwork straight between them
const VERTEX = `
in vec2 aPosition;
in vec2 aUV;
in float aDepth;
out vec2 vUV;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
void main() {
  vec3 at = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix * vec3(aPosition, 1.0);
  gl_Position = vec4(at.xy * aDepth, 0.0, aDepth);
  vUV = aUV;
}`;

// Premultiplied, as Pixi's textures are. uWindow: the part of the artwork shown (left, top, width, height).
// uShape: width, height, corner radius, and 1 for paper under artwork that is not opaque. uLight: where the band of
// light stands across the card, how strong it is, how bright the artwork (over 1 burns to white), the rainbow film.
// uRim: light along the edge, and how strong. uTilt: how it leans, a screen pixel in its own px, for a smooth edge, and
// how far the artwork is drowned in light: white in the middle, the rim's colour towards the edges
const FRAGMENT = `
in vec2 vUV;
uniform sampler2D uTexture;
uniform vec4 uColor;
uniform vec4 uWindow;
uniform vec4 uShape;
uniform vec4 uLight;
uniform vec4 uRim;
uniform vec4 uTilt;
out vec4 finalColor;
void main() {
  vec4 art = texture(uTexture, uWindow.xy + vUV * uWindow.zw);
  art += vec4(0.925, 0.933, 0.945, 1.0) * (1.0 - art.a) * uShape.w;

  vec2 corner = abs(vUV - 0.5) * uShape.xy - (uShape.xy * 0.5 - uShape.z);
  float outside = length(max(corner, 0.0)) + min(max(corner.x, corner.y), 0.0) - uShape.z;
  float cover = clamp(0.5 - outside / uTilt.z, 0.0, 1.0);

  float across = vUV.x * 0.8 + vUV.y * 0.45;
  float away = across - uLight.x;
  float wide = exp(-away * away * 14.0);
  float thin = exp(-away * away * 220.0);
  float bright = dot(art.rgb, vec3(0.299, 0.587, 0.114));
  vec3 hue = 0.5 + 0.5 * cos(6.28318 * (across * 1.6 + uTilt.x + uTilt.y * 0.7 + vec3(0.0, 0.33, 0.67)));

  vec3 lit = art.rgb * min(uLight.z, 1.0) + art.a * max(uLight.z - 1.0, 0.0);
  lit += art.a * uLight.y * (0.3 * wide + 0.18 * thin);
  lit += art.a * uLight.w * hue * (0.08 + 0.34 * wide) * (0.3 + 0.7 * bright);
  lit += art.a * uRim.a * uRim.rgb * smoothstep(-uShape.x * 0.045, 0.0, outside);
  vec2 off = abs(vUV - 0.5) * 2.0;
  float middle = (1.0 - pow(off.x, 3.0)) * (1.0 - pow(off.y, 4.4));
  vec3 blinding = mix(uRim.rgb, vec3(1.0), smoothstep(0.0, 0.8, middle));
  lit = mix(lit, art.a * blinding, uTilt.w);
  finalColor = vec4(min(lit, vec3(art.a)), art.a) * cover * uColor;
}`;

let program = null;
const programOf = () => (program ??= GlProgram.from({vertex: VERTEX, fragment: FRAGMENT, name: 'card-fan-card'}));

/** The lens, in heights of what is drawn: nearer is a stronger perspective. */
export const FOCAL = 2.6;
const CENTRED = {x: 0, y: 0};

/** Artwork shown at many sizes: kept with its smaller copies, so a small card does not shimmer. */
export function withMipmaps(texture) {
  if (texture?.source) texture.source.autoGenerateMipmaps = true;
  return texture;
}

export class CardMesh {
  constructor(texture) {
    this.geometry = new Geometry({
      attributes: {
        aPosition: new Float32Array(8),
        aUV: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]),
        aDepth: {buffer: new Float32Array([1, 1, 1, 1]), format: 'float32'},
      },
      indexBuffer: new Uint32Array([0, 1, 2, 0, 2, 3]),
    });
    this.look = new UniformGroup({
      uWindow: {value: new Float32Array([0, 0, 1, 1]), type: 'vec4<f32>'},
      uShape: {value: new Float32Array([1, 1, 0, 0]), type: 'vec4<f32>'},
      uLight: {value: new Float32Array([0, 0, 1, 0]), type: 'vec4<f32>'},
      uRim: {value: new Float32Array([1, 1, 1, 0]), type: 'vec4<f32>'},
      uTilt: {value: new Float32Array([0, 0, 1, 0]), type: 'vec4<f32>'},
    });
    this.shader = new Shader({glProgram: programOf(), resources: {uTexture: texture.source, look: this.look}});
    this.node = new Mesh({geometry: this.geometry, shader: this.shader});
    this.texture = texture;
    this.width = 1;
    this.height = 1;
    this.at = CENTRED;
    this.focal = FOCAL;
  }

  /**
   * What it shows: `{texture, window, width, height, radius, paper}`, sizes in the parent's px. `at`: its middle, off
   * the point it turns about; `focal`: its lens, for a picture that turns with another of another height.
   */
  show(face) {
    if (this.face === face) return;
    this.face = face;
    if (face.texture !== this.texture) {
      this.texture = face.texture;
      this.shader.resources.uTexture = face.texture.source;
    }
    this.width = face.width;
    this.height = face.height;
    this.at = face.at ?? CENTRED;
    this.focal = face.focal ?? face.height * FOCAL;
    const {left, top, right, bottom} = face.window;
    this.look.uniforms.uWindow.set([left, top, right - left, bottom - top]);
    this.look.uniforms.uShape.set([face.width, face.height, face.radius, face.paper ? 1 : 0]);
    this.look.update();
  }

  /** Turned by `yaw` about its upright axis and `pitch` about its crosswise one. */
  turn(yaw, pitch) {
    const {focal, at} = this;
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const cosP = Math.cos(pitch);
    const sinP = Math.sin(pitch);
    const position = this.geometry.getBuffer('aPosition');
    const depths = this.geometry.getBuffer('aDepth');
    for (let i = 0; i < 4; i++) {
      const x = (i === 1 || i === 2 ? 0.5 : -0.5) * this.width + at.x;
      const y = (i > 1 ? 0.5 : -0.5) * this.height + at.y;
      const z = x * sinY;
      const depth = Math.max(0.2, 1 + (y * sinP + z * cosP) / focal);
      position.data[i * 2] = (x * cosY) / depth;
      position.data[i * 2 + 1] = (y * cosP - z * sinP) / depth;
      depths.data[i] = depth;
    }
    position.update();
    depths.update();
  }

  /**
   * `band` and `sheen`: where the light stands across it and how strong; `bright`, `holo`; `rim` of `color`;
   * `burn` 0..1: how far it is drowned in light of that colour; `pixel`: how many of its own px a pixel of the screen
   * covers.
   */
  light({band = 0, sheen = 0, bright = 1, holo = 0, rim = 0, color = 0xffffff, burn = 0, tiltX = 0, tiltY = 0, pixel = 1}) {
    const {uLight, uRim, uTilt} = this.look.uniforms;
    uLight.set([band, sheen, bright, holo]);
    uRim.set([((color >> 16) & 255) / 255, ((color >> 8) & 255) / 255, (color & 255) / 255, rim]);
    uTilt.set([tiltX, tiltY, Math.max(pixel, 0.0001), burn]);
    this.look.update();
  }

  destroy() {
    this.node.destroy();
    this.geometry.destroy(true);
    this.shader.destroy();
  }
}
