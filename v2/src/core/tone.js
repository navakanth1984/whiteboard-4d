// v2/src/core/tone.js — How bright light is fitted to a screen.
import * as THREE from 'three';

const NONE = 'vec3 CustomToneMapping( vec3 color ) { return color; }';
const START = 0.9; // up to here nothing changes, so photos keep their own colours

// three.js's own curves darken shadows as well. This one only rounds off the brightest light,
// keeping its colour, so a sunlit white model still shows its shape.
const SOFT_TOP = `vec3 CustomToneMapping( vec3 color ) {
	float peak = max( color.r, max( color.g, color.b ) );
	if ( peak <= ${START} ) return color;
	const float room = 1.0 - ${START};
	return color * ( ( 1.0 - room * room / ( peak + room - ${START} ) ) / peak );
}`;

export function softTop(renderer) {
  const chunk = THREE.ShaderChunk.tonemapping_pars_fragment;
  if (!chunk.includes(NONE) && !chunk.includes(SOFT_TOP)) {
    console.warn('three.js changed: very bright light will be cut off instead of rounded off');
  }
  THREE.ShaderChunk.tonemapping_pars_fragment = chunk.replace(NONE, SOFT_TOP);
  renderer.toneMapping = THREE.CustomToneMapping;
}
