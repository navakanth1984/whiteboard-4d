// Runs before the app inside the Android shell. Connects web features to native ones.
(() => {
  const native = window.AndroidBridge;
  if (!native) return;

  // Uncover the board once it is drawn. Without the icon font, icons show as words such as "expand_less".
  window.addEventListener('load', () => document.fonts.ready.then(() => requestAnimationFrame(() => native.boardReady())));

  // WebView ignores <a download>. Send the file to Android's "Save as" screen instead.
  const webClick = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (!this.download || !/^(blob|data):/.test(this.href)) return webClick.call(this);
    const name = this.download;
    fetch(this.href)
      .then(r => r.blob())
      .then(blob => new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve([blob.type, reader.result.split(',')[1] || '']);
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(blob);
      }))
      .then(([type, base64]) => native.saveFile(name, type || 'application/octet-stream', base64))
      .catch(e => {
        console.error('Could not hand the file to Android:', e);
        native.showToast('Could not save the file');
      });
  };

  // Android's WebView says nothing to the page when the microphone is refused for speech, so the Voice
  // button would stay on. Ask through getUserMedia, which does report a refusal, and pass that on.
  if (window.webkitSpeechRecognition) {
    const speech = window.webkitSpeechRecognition.prototype;
    const { start, stop } = speech;
    let allowed = false; // Android restarts the app if the user takes the permission back
    speech.start = function () {
      if (allowed) return start.call(this);
      this.asking = true;
      navigator.mediaDevices.getUserMedia({ audio: true }).then(mic => {
        mic.getTracks().forEach(track => track.stop());
        allowed = true;
        if (this.asking) start.call(this);
      }, () => {
        this.dispatchEvent(Object.assign(new Event('error'), { error: 'not-allowed' }));
        this.dispatchEvent(new Event('end'));
      }).finally(() => { this.asking = false; });
    };
    speech.stop = function () {
      this.asking = false;
      return stop.call(this);
    };
  }

  // Called by the back button. Returns true if there was something to close.
  window.onAndroidBack = () => {
    const visible = id => {
      const el = document.getElementById(id);
      return el && getComputedStyle(el).display !== 'none' ? el : null;
    };
    const guide = visible('guide-overlay');
    if (guide) {
      document.getElementById('guide-skip-btn').click();
      return true;
    }
    const modal = visible('export-hub-modal') || visible('avatar-modal');
    if (modal) {
      modal.style.display = 'none';
      return true;
    }
    const drawer = document.querySelector('.glass-drawer.show');
    if (drawer) {
      drawer.classList.remove('show');
      return true;
    }
    return false;
  };
})();
