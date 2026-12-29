// v2/src/ui/plain.js — Names can come from a board someone else made, so they are never treated as HTML.
export const plain = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
