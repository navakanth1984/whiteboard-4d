// Stands in for v2/src/core/scene.js, which needs a real WebGL canvas.
import * as THREE from 'three';
export const scene = new THREE.Scene();
export const placeTargets = [];
export const camera = new THREE.PerspectiveCamera(60, 400 / 800, 0.1, 500);
camera.position.set(0, 5, 10);
camera.lookAt(0, 5, 0);
camera.updateMatrixWorld();
export const controls = { target: new THREE.Vector3(0, 5, 0), update() { camera.lookAt(this.target); camera.updateMatrixWorld(); } };
export const canvas = { getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 800 }) };
export const renderer = {};
export const getSceneState = () => ({ scene, camera, controls, placeTargets, canvas, renderer });
