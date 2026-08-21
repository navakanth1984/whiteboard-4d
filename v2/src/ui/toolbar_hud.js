// v2/src/ui/toolbar_hud.js — injects the decorative activation ring behind each toolbar button's icon
const RING_SVG = `<svg class="tb-ring" viewBox="0 0 52 52" aria-hidden="true">
  <circle class="tb-ring-track" cx="26" cy="26" r="23" />
  <circle class="tb-ring-arc" cx="26" cy="26" r="23" />
</svg>`;

export function initToolbarHUD() {
  const buttons = document.querySelectorAll('#bottombar button.tb');
  buttons.forEach((btn) => {
    if (btn.querySelector('.tb-ring')) return; // idempotent, safe to call more than once
    btn.insertAdjacentHTML('afterbegin', RING_SVG);
  });
}
