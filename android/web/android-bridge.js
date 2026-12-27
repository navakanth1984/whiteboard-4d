// Runs before the app inside the Android shell. Connects web features to native ones.
(() => {
  const native = window.AndroidBridge;
  if (!native) return;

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
