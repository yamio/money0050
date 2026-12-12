// Local save storage adapter. Data normalization remains in main.js for now.
(function (root) {
  'use strict';

  function createSaveManager(storage, saveKey, backupKey) {
    if (!storage || typeof storage.getItem !== 'function' ||
        typeof storage.setItem !== 'function') {
      throw new TypeError('SaveManager 需要相容 localStorage 的儲存介面。');
    }
    if (typeof saveKey !== 'string' || !saveKey ||
        typeof backupKey !== 'string' || !backupKey) {
      throw new TypeError('SaveManager 的存檔鍵值不可空白。');
    }

    return Object.freeze({
      readPrimary() {
        return storage.getItem(saveKey);
      },
      readBackup() {
        return storage.getItem(backupKey);
      },
      restoreBackup() {
        const backup = storage.getItem(backupKey);
        if (!backup) return null;
        // Reject malformed backup content before restoring it as the primary save.
        JSON.parse(backup);
        storage.setItem(saveKey, backup);
        return backup;
      },
      write(payload) {
        if (typeof payload !== 'string') {
          throw new TypeError('存檔內容必須是字串。');
        }
        const previous = storage.getItem(saveKey);
        if (previous) {
          try {
            storage.setItem(backupKey, previous);
          } catch (_) {
            // Keep the existing behavior: attempt the primary write even if
            // backup storage is full or unavailable.
          }
        }
        storage.setItem(saveKey, payload);
        return true;
      }
    });
  }

  root.TalesWeaverSaveManager = Object.freeze({ createSaveManager });
})(window);
