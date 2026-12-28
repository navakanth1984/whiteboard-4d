// v2/src/nav/flight.js — Carries out movement steps from nav_commands.js, one after another.
import * as THREE from 'three';
import { getSceneState } from '../core/scene.js';
import { objects } from '../core/history.js';
import { center } from '../graph/links.js';
import { parseNav, findNamed } from './nav_commands.js';
import { getPose, setPose, keysPressed, resetNavigation } from './gamer_nav.js';

const SPEED = 12, CRUISE = 6, TURN_SPEED = 2; // units, units and radians a second
const EDGE = 90, CEILING = 60;
const rad = THREE.MathUtils.degToRad;

let route = [];   // steps still to do; the first is under way
let leg = null;   // { from, to, seconds, t } or { velocity } for the step under way

export const isFlying = () => route.length > 0;
export function stopFlight() { route = []; leg = null; }

export function initFlight() {
  // Taking over by hand always wins.
  document.getElementById('c')?.addEventListener('pointerdown', stopFlight);
}

function inBounds(p) {
  p.set(THREE.MathUtils.clamp(p.x, -EDGE, EDGE), THREE.MathUtils.clamp(p.y, 0, CEILING), THREE.MathUtils.clamp(p.z, -EDGE, EDGE));
  return p;
}

// Forward stays level however far you look up or down.
function directionOf({ forward = 0, right = 0, up = 0 }, heading) {
  const s = Math.sin(heading), c = Math.cos(heading);
  return new THREE.Vector3(forward * s + right * c, up, right * s - forward * c).normalize();
}

function facing(pose, point) {
  const d = point.clone().sub(pose.position);
  d.y -= pose.eye;
  pose.heading = Math.atan2(d.x, -d.z);
  pose.pitch = Math.atan2(d.y, Math.hypot(d.x, d.z));
}

function begin(step) {
  const from = getPose(), to = getPose();
  if (step.untilStop) return { velocity: directionOf(step.move, from.heading).multiplyScalar(CRUISE) };
  if (step.move) inBounds(to.position.addScaledVector(directionOf(step.move, from.heading), step.distance));
  if (step.turn) to.heading += rad(step.turn);
  if (step.tilt) to.pitch += rad(step.tilt);
  if (step.level) to.pitch = 0;
  if (step.object) {
    const middle = center(step.object);
    if (step.goTo) {
      const size = new THREE.Box3().setFromObject(step.object.root).getSize(new THREE.Vector3());
      const away = from.position.clone().sub(middle).setY(0);
      if (away.lengthSq() < 0.01) away.set(0, 0, 1);
      to.position.copy(middle).addScaledVector(away.normalize(), Math.max(size.x, size.y, size.z) + 3);
      to.position.y -= to.eye;
      inBounds(to.position);
    }
    facing(to, middle);
  }
  to.pitch = THREE.MathUtils.clamp(to.pitch, -1.3, 1.3);
  // Turn the short way round, except for a turn that was asked for in degrees.
  if (!step.turn) to.heading = from.heading + Math.atan2(Math.sin(to.heading - from.heading), Math.cos(to.heading - from.heading));
  const seconds = Math.max(from.position.distanceTo(to.position) / SPEED, Math.abs(to.heading - from.heading) / TURN_SPEED, Math.abs(to.pitch - from.pitch) / TURN_SPEED);
  return { from, to, t: 0, seconds: THREE.MathUtils.clamp(seconds, 0.3, 4) };
}

export function updateFlight(dt) {
  if (!route.length) return;
  if (Object.values(keysPressed).some(Boolean)) { stopFlight(); return; }
  leg ??= begin(route[0]);
  if (leg.velocity) {
    const pose = getPose(), before = pose.position.clone();
    inBounds(pose.position.addScaledVector(leg.velocity, dt));
    setPose(pose);
    if (dt > 0 && pose.position.distanceTo(before) < 1e-4) stopFlight(); // at the edge
    return;
  }
  leg.t = Math.min(1, leg.t + dt / leg.seconds);
  const k = leg.t * leg.t * (3 - 2 * leg.t), { lerp } = THREE.MathUtils;
  setPose({
    position: leg.from.position.clone().lerp(leg.to.position, k),
    heading: lerp(leg.from.heading, leg.to.heading, k),
    pitch: lerp(leg.from.pitch, leg.to.pitch, k)
  });
  if (leg.t === 1) { route.shift(); leg = null; }
}

/** A spot straight ahead at floor level, and the turn that makes something there face you. */
export function inFront(distance) {
  const { position, heading } = getPose();
  position.x += Math.sin(heading) * distance;
  position.z -= Math.cos(heading) * distance;
  position.y = 1;
  return { position, facing: -heading };
}

/** Takes you to an object, as "go to" does. */
export function flyTo(object) {
  stopFlight();
  route = [{ goTo: object.label, object }];
}

const WORDS = { up: ['up', 'down'], forward: ['forward', 'back'], right: ['right', 'left'] };
function describe(step) {
  if (step.stop) return 'Stopped';
  if (step.home) return 'Back to the start';
  if (step.object) return `${step.goTo ? 'Going to' : 'Looking at'} ${step.object.label}`;
  if (step.turn) return Math.abs(step.turn) === 180 ? 'Turning around' : `Turning ${step.turn > 0 ? 'right' : 'left'} ${Math.abs(step.turn)}°`;
  if (step.tilt) return `Looking ${step.tilt > 0 ? 'up' : 'down'}`;
  if (step.level) return 'Looking straight ahead';
  const way = Object.entries(step.move).map(([axis, sign]) => WORDS[axis][sign > 0 ? 0 : 1]).join(' and ');
  return step.untilStop ? `Going ${way} until you say stop` : `Going ${way} ${step.distance}`;
}

/**
 * Moves you if the words are about moving. Returns what to tell the user, or null when
 * the words mean something else and another command should have them.
 */
export function runNavigation(raw) {
  const steps = parseNav(raw);
  if (!steps.length) return null;
  const here = getPose().position;
  // Places on a map can be named too.
  const seen = objects.filter(o => o.root?.visible).flatMap(o => [o, ...(o.places || [])]);
  for (const step of steps) {
    const name = step.goTo || step.lookAt;
    if (!name) continue;
    step.object = findNamed(name, seen, o => center(o).distanceTo(here));
    if (!step.object) {
      if (/\b(mode|view|person|orbit|guide)\b/.test(name)) return null;
      return `Can't find "${name}" on the board`;
    }
  }
  stopFlight();
  if (steps[0].home) resetNavigation();
  else if (!steps[0].stop) route = steps;
  return steps.map(describe).join(', then ');
}
