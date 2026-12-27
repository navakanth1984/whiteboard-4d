// v2/src/math/formula.js — Turns a typed or spoken formula into a function to plot.
import {
  create, parseDependencies, addDependencies, subtractDependencies, multiplyDependencies, divideDependencies, powDependencies,
  unaryMinusDependencies, unaryPlusDependencies, sinDependencies, cosDependencies, tanDependencies, asinDependencies, acosDependencies, atanDependencies,
  sinhDependencies, coshDependencies, tanhDependencies, expDependencies, logDependencies, log10Dependencies, sqrtDependencies, absDependencies,
  floorDependencies, ceilDependencies, signDependencies, piDependencies, eDependencies
} from 'mathjs/number';

const math = create({
  parseDependencies, addDependencies, subtractDependencies, multiplyDependencies, divideDependencies, powDependencies,
  unaryMinusDependencies, unaryPlusDependencies, sinDependencies, cosDependencies, tanDependencies, asinDependencies, acosDependencies, atanDependencies,
  sinhDependencies, coshDependencies, tanhDependencies, expDependencies, logDependencies, log10Dependencies, sqrtDependencies, absDependencies,
  floorDependencies, ceilDependencies, signDependencies, piDependencies, eDependencies
});

const FUNCTIONS = ['sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'sinh', 'cosh', 'tanh', 'exp', 'log', 'log10', 'sqrt', 'abs', 'floor', 'ceil', 'sign'];
const OPERATORS = ['+', '-', '*', '/', '^'];
const SPOKEN = [
  [/\bhyperbolic (sine|cosine|tangent)\b/g, (_, f) => ({ sine: 'sinh', cosine: 'cosh', tangent: 'tanh' })[f]],
  [/\b(sine|sign) (?:of )?(?=[xy(\d])/g, 'sin '], [/\bcosine\b/g, 'cos'], [/\btangent\b/g, 'tan'],
  [/\b(?:the )?square root(?: of)?\b/g, 'sqrt'], [/\babsolute(?: value)?(?: of)?\b/g, 'abs'],
  [/\bsquared\b/g, '^2'], [/\bcubed\b/g, '^3'], [/\bto the power(?: of)?\b/g, '^'],
  [/\bplus\b/g, '+'], [/\bminus\b/g, '-'], [/\b(?:times|multiplied by)\b/g, '*'], [/\b(?:divided by|over)\b/g, '/'],
  [/\bequals?\b/g, '='], [/\bnatural log\b|\bln\b/g, 'log'], [/\bof\b/g, ' ']
];

function tidy(raw) {
  // normalize() would turn ² into 2, so powers come first.
  let s = raw.toLowerCase().replace(/²/g, '^2').replace(/³/g, '^3').normalize('NFKC')
    .replace(/[×·∙]/g, '*').replace(/÷/g, '/').replace(/[−–—]/g, '-').replace(/√/g, 'sqrt ').replace(/π/g, ' pi ').replace(/\*\*/g, '^');
  SPOKEN.forEach(([from, to]) => { s = s.replace(from, to); });
  // "sin x" and "sqrt 2x" mean sin(x) and sqrt(2x).
  const f = new RegExp(`\\b(${FUNCTIONS.join('|')})\\s+(?!\\()([\\d.]*(?:pi|[xye])?)(?=$|[^a-z\\d.])`, 'g');
  return s.replace(f, (all, name, arg) => (arg ? `${name}(${arg})` : all)).replace(/\s+/g, ' ').trim();
}

/** Returns { kind: 'surface' | 'curve', text, at(x, y) }, or throws a message for the user. */
export function readFormula(raw) {
  const text = tidy(raw);
  if (!text) throw new Error('Type a formula, such as z = sin(x) * cos(y)');
  if (text.length > 200) throw new Error('That formula is too long');
  const sides = text.split('=');
  let body = text, named = null;
  if (sides.length === 2) {
    const left = sides[0].replace(/\s/g, '');
    named = /^(z|f\(x,y\))$/.test(left) ? 'surface' : /^(y|f\(x\))$/.test(left) ? 'curve' : null;
    if (!named) throw new Error('Start with z = for a surface, or y = for a curve');
    body = sides[1];
  } else if (sides.length > 2) throw new Error('Use only one = sign');

  let tree;
  try { tree = math.parse(body); } catch { throw new Error(`I can't read "${body.trim()}". Try z = sin(x) * cos(y)`); }
  const used = new Set();
  // Formulas can come from a board someone else made, so only plain arithmetic gets through.
  tree.traverse((node, path, parent) => {
    if (node.isConstantNode && Number.isFinite(node.value)) return;
    if (node.isParenthesisNode) return;
    if (node.isOperatorNode && OPERATORS.includes(node.op)) return;
    if (node.isFunctionNode && node.fn.isSymbolNode && FUNCTIONS.includes(node.fn.name) && node.args.length === 1) return;
    if (node.isSymbolNode) {
      if (path === 'fn' && parent.isFunctionNode) return; // checked with its function
      if (['x', 'y'].includes(node.name)) { used.add(node.name); return; }
      if (['pi', 'e'].includes(node.name)) return;
      throw new Error(`I don't know "${node.name}". Use x and y`);
    }
    throw new Error(`I can't plot "${node.toString()}"`);
  });
  if (named === 'curve' && used.has('y')) throw new Error('A curve uses only x. For x and y, start with z =');
  const kind = named || (used.has('y') ? 'surface' : 'curve');
  const run = tree.compile();
  return { kind, text: `${kind === 'surface' ? 'z' : 'y'} = ${body.trim()}`, at: (x, y = 0) => { const v = run.evaluate({ x, y }); return typeof v === 'number' ? v : NaN; } };
}
