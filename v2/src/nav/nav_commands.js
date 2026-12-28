// v2/src/nav/nav_commands.js — Turns words, typed or spoken, into movement steps.
// Rules only, no network. "and" joins directions into one diagonal; "then" starts a new step.
//   "go up and forward"            -> [{ move: { up: 1, forward: 1 }, distance: 5 }]
//   "go up three then turn left"   -> [{ move: { up: 1 }, distance: 3 }, { turn: -45 }]
// Returns [] when the words are not about moving, so other commands can have them.

const NUMBERS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  fifteen: 15, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, ninety: 90, hundred: 100 };
const DIRECTIONS = {
  forward: ['forward', 1], forwards: ['forward', 1], ahead: ['forward', 1], straight: ['forward', 1],
  back: ['forward', -1], backward: ['forward', -1], backwards: ['forward', -1],
  right: ['right', 1], left: ['right', -1],
  up: ['up', 1], upward: ['up', 1], upwards: ['up', 1], higher: ['up', 1],
  down: ['up', -1], downward: ['up', -1], downwards: ['up', -1], lower: ['up', -1]
};
const STEP = 5, TURN = 45, TILT = 20, FARTHEST = 100;
// "move" is left out: it moves the selected object.
const GO = /^(go|fly|walk|come|head|travel|climb|rise|descend)$/;
const FACE = /^(turn|look|face)$/;
const START = /^(?:please |now |ok |okay )*(?:(?:go|fly|walk|come|head|travel|climb|rise|descend|turn|look|face|keep)\b)/;

const amount = (words, usual) => {
  const n = words.map(w => /^\d+(\.\d+)?$/.test(w) ? +w : NUMBERS[w]).find(v => v > 0);
  if (n) return Math.min(n, 360);
  if (words.includes('bit') || words.includes('little')) return usual / 2;
  if (words.includes('far')) return usual * 3;
  return usual;
};

function parseStep(words) {
  const has = w => words.includes(w);
  const dirs = words.map(w => DIRECTIONS[w]).filter(Boolean);
  if (words.some(w => FACE.test(w))) {
    if (has('around')) return { turn: 180 };
    if (!dirs.length) return null;
    const [axis, sign] = dirs[0];
    if (axis === 'right') return { turn: sign * amount(words, TURN) };
    if (axis === 'up') return { tilt: sign * amount(words, TILT) };
    return sign < 0 ? { turn: 180 } : { level: true };
  }
  if (has('climb') || has('rise')) dirs.push(DIRECTIONS.up);
  if (has('descend')) dirs.push(DIRECTIONS.down);
  if (!dirs.length) return null;
  const move = {};
  dirs.forEach(([axis, sign]) => { move[axis] = sign; });
  return has('keep') ? { move, untilStop: true } : { move, distance: Math.min(amount(words, STEP), FARTHEST) };
}

export function parseNav(raw) {
  const text = raw.toLowerCase().replace(/(\d),(\d)/g, '$1$2').replace(/[^\p{L}\p{N}. ]+/gu, ' ').replace(/\.(?!\d)/g, ' ').replace(/\s+/g, ' ').trim();
  if (/^(please )?(go|come|fly|take me)( back)? (home|to the (start|beginning))$/.test(text)) return [{ home: true }];
  if (/^(please )?(stop|halt|freeze)( (moving|flying|going|turning|there|now|please))*$/.test(text)) return [{ stop: true }];
  const bare = text.split(' ').every(w => DIRECTIONS[w] || NUMBERS[w] || w === 'and' || w === 'then' || /^\d+(\.\d+)?$/.test(w)) && /[a-z]/.test(text);
  if (!bare && !START.test(text)) return [];

  const steps = [];
  for (const part of text.split(/\s*\bthen\b\s*/)) {
    // Another verb after "and" is another step: "turn right and go forward".
    for (const bit of part.split(/ and (?=(?:go|fly|walk|come|head|climb|rise|descend|turn|look|face|keep)\b)/)) {
      if (!bit.trim() || bit.trim() === 'and') continue;
      const named = bit.match(/\b(?:(go|fly|walk|come|head|travel)(?: \w+){0,2}? (?:to|towards|toward)|(look|face|turn)(?: \w+)?(?: (?:at|to|towards|toward))?) (?:the |my )?(.+)$/);
      const words = bit.trim().split(' ');
      const toSide = named && /^(left|right)( side)?\b/.test(named[3]);
      const isPlace = named && !toSide && (named[1] || /\b(at|to|towards?)\b/.test(bit) || words[0] === 'face')
        && !named[3].split(' ').every(w => DIRECTIONS[w] || NUMBERS[w] || /^\d/.test(w) || /^(a|bit|little|degrees?|around|steps?)$/.test(w));
      if (isPlace) { steps.push(named[1] ? { goTo: named[3] } : { lookAt: named[3] }); continue; }
      const step = parseStep(words);
      if (!step) return []; // Half understood is worse than not at all.
      steps.push(step);
    }
  }
  return steps;
}

// The object a person means by a name: "sketch", "the gateway", "board".
export function findNamed(name, things, distanceTo) {
  const clean = s => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const want = clean(name);
  if (!want) return null;
  const words = want.split(' ');
  const score = t => {
    const label = clean(t.label);
    if (label === want) return 3;
    if (label && ` ${want} `.includes(` ${label} `)) return 2;
    return words.every(w => label.includes(w)) ? 1 : 0;
  };
  return things.map(t => ({ t, s: score(t), d: distanceTo(t) })).filter(x => x.s)
    .sort((a, b) => b.s - a.s || a.d - b.d)[0]?.t || null;
}
