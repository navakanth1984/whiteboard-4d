// v2/src/core/textures.js — Pictures, video and drawn cards, shown in their own colours and sharp from the side.
import * as THREE from 'three';
import { getSceneState } from './scene.js';

/** For a picture in colour. Without this its colours are taken for light, and come out pale. */
export function inColour(texture) {
  texture.colorSpace = THREE.SRGBColorSpace;
  return sharp(texture);
}

/** Keeps fine detail when you look along a surface instead of straight at it. */
export function sharp(texture) {
  texture.anisotropy = getSceneState().renderer?.capabilities?.getMaxAnisotropy?.() || 1;
  return texture;
}
