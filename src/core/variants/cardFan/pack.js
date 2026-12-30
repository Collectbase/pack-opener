/**
 * The sealed pack: floating in the middle of the stage, swaying a little,
 * light crossing its foil — and, once it is tapped, shaking harder and harder
 * until it blows.
 */
import {Container, Sprite} from 'pixi.js';
import {toNumber} from '../../runtime/color';
import {clamp, computePackRect, easeInOut, easeOut} from '../shared/geometry';
import {WHOLE, contentBoundsOf, makeBloomTexture, makeSilhouetteGlowTexture} from '../shared/textures';
import {CardMesh, FOCAL, withMipmaps} from './cardMesh';
import {approach} from './tween';

const FLOAT_MS = 3600;
const FLOAT = 0.012;
const SWAY = 0.13;
const FOIL_EVERY_MS = 3200;
const FOIL_MS = 1200;
const GLOW_SPREAD = 34;
/** How far it leans towards the pointer, in radians. */
const LEAN = 0.22;
/** The shudder at its hardest, in pack widths and radians, and its pace. */
const SHUDDER = 0.024;
const SHUDDER_TURN = 0.035;
const SHUDDER_HZ = 15;

export class SealedPack {
  constructor(parent, texture, options, {screen, renderer}) {
    this.resolution = renderer.resolution;
    this.texture = withMipmaps(texture);
    this.content = contentBoundsOf(texture);
    const {left, top, right, bottom} = this.content;
    this.aspect = ((right - left) * texture.width) / ((bottom - top) * texture.height);
    this.node = new Container();
    parent.addChild(this.node);
    this.bloom = new Sprite(makeBloomTexture(192, '#ffffff'));
    this.bloom.anchor.set(0.5);
    this.bloom.blendMode = 'add';
    // Hollow where the pack is, so it turns exactly as the pack does, or a gap opens between them
    this.glow = new CardMesh(texture);
    this.glow.node.blendMode = 'add';
    this.mesh = new CardMesh(texture);
    this.node.addChild(this.bloom, this.glow.node, this.mesh.node);
    this.lean = {x: 0, y: 0};
    this.rect = {left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0};
    this.layout(options, screen);
    this.reset();
  }

  layout(options, screen) {
    this.o = options;
    this.rect = computePackRect(screen.width, screen.height, this.aspect, options.layout.pack, options.layout.stage);
    const {width, height} = this.rect;
    this.mesh.show({texture: this.texture, window: this.content, width, height, radius: 0, paper: false});
    // The light follows the pack's outline, so it is drawn at the size the pack now has
    const {left, top, right, bottom} = this.content;
    const full = {width: width / (right - left), height: height / (bottom - top)};
    const before = this.light;
    this.light = makeSilhouetteGlowTexture(this.texture, full.width, full.height, GLOW_SPREAD);
    this.glow.node.visible = !!this.light;
    if (this.light) {
      this.glow.show({
        texture: this.light,
        window: WHOLE,
        width: full.width + GLOW_SPREAD * 2,
        height: full.height + GLOW_SPREAD * 2,
        radius: 0,
        paper: false,
        at: {x: (0.5 - (left + right) / 2) * full.width, y: (0.5 - (top + bottom) / 2) * full.height},
        focal: height * FOCAL,
      });
    }
    before?.destroy(true);
    this.tint = toNumber(options.theme.seam);
    this.glow.node.tint = this.tint;
    this.bloom.tint = this.tint;
  }

  reset() {
    this.clock = 0;
    this.node.visible = true;
    this.lean.x = 0;
    this.lean.y = 0;
    this.update(0, 0, null);
  }

  hide() {
    this.node.visible = false;
  }

  get centre() {
    return {x: this.rect.left + this.rect.width / 2, y: this.rect.top + this.rect.height / 2};
  }

  /** `charge` 0..1: how near it is to blowing; `pointer`: where the player's is, or null. */
  update(dt, charge, pointer) {
    if (!this.node.visible) return;
    this.clock += dt;
    const {width, height} = this.rect;
    const centre = this.centre;
    const calm = 1 - charge;
    const beat = (this.clock / FLOAT_MS) * Math.PI * 2;
    const toX = pointer ? clamp((pointer.x - centre.x) / width, -1, 1) : 0;
    const toY = pointer ? clamp((pointer.y - centre.y) / height, -1, 1) : 0;
    this.lean.x = approach(this.lean.x, toX, dt, 260);
    this.lean.y = approach(this.lean.y, toY, dt, 260);

    const hard = charge * charge;
    const shudder = (this.clock / 1000) * SHUDDER_HZ * Math.PI * 2;
    this.node.position.set(
      centre.x + Math.sin(shudder) * width * SHUDDER * hard,
      centre.y + Math.sin(beat) * height * FLOAT * calm + Math.cos(shudder * 1.27) * width * SHUDDER * 0.7 * hard,
    );
    this.node.rotation = Math.sin(shudder * 0.79) * SHUDDER_TURN * hard;
    const arrived = easeOut(clamp(this.clock / this.o.motion.introMs, 0, 1));
    this.node.alpha = arrived;
    this.node.scale.set((0.88 + 0.12 * arrived) * (1 + 0.1 * easeInOut(charge)));

    const yaw = Math.sin(beat * 0.5) * SWAY * calm - this.lean.x * LEAN;
    const pitch = this.lean.y * LEAN * 0.8;
    this.mesh.turn(yaw, pitch);
    this.glow.turn(yaw, pitch);
    const foil = (this.clock % FOIL_EVERY_MS) / FOIL_MS;
    this.mesh.light({
      band: -0.35 + 1.95 * foil,
      sheen: foil < 1 ? 0.8 * calm : 0,
      bright: 1 + 0.75 * charge * hard,
      rim: 0.5 * hard,
      color: this.tint,
      pixel: 1 / this.resolution,
    });

    const pulse = 0.5 + 0.5 * Math.sin(beat * 1.5);
    this.glow.node.alpha = 0.3 + 0.16 * pulse + 0.6 * hard;
    this.bloom.alpha = 0.16 + 0.08 * pulse + 0.75 * hard;
    this.bloom.width = width * (2.1 + 1.5 * hard);
    this.bloom.height = height * (1.7 + 0.9 * hard);
  }

  destroy() {
    this.mesh.destroy();
    this.glow.destroy();
    this.light?.destroy(true);
    this.bloom.texture.destroy(true);
    this.node.destroy({children: true});
  }
}
