// Structural validation for imported legacy saves (v3 and earlier).
// Data-dependent normalization remains in main.js until the migration pipeline
// can validate against the loaded CSV definitions.
(function (root) {
  'use strict';

  function isPlainRecord(value) {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
    const prototype = Object.getPrototypeOf(value);
    return prototype === Object.prototype || prototype === null;
  }

  function validateImport(value, options = {}) {
    if (!isPlainRecord(value)) return '存檔根節點必須是 JSON 物件。';

    const maxVersion = Number.isInteger(options.maxVersion) ? options.maxVersion : 3;
    if (value.saveVersion !== undefined &&
        (!Number.isInteger(value.saveVersion) || value.saveVersion < 1 || value.saveVersion > maxVersion)) {
      return '存檔版本不支援或版本欄位無效。';
    }
    if (typeof value.character !== 'string' || !value.character.trim()) {
      return '存檔缺少有效角色 ID。';
    }
    if (!Number.isFinite(Number(value.level)) || Number(value.level) < 1 ||
        !Number.isFinite(Number(value.gold)) || Number(value.gold) < 0) {
      return '角色等級或金幣數值無效。';
    }

    for (const key of ['stats', 'inventory', 'equipment']) {
      if (value[key] !== undefined && !isPlainRecord(value[key])) {
        return key + ' 必須是物件。';
      }
    }
    for (const key of ['bossClears', 'mapsVisited', 'completedQuestIds', 'achievementsUnlocked']) {
      if (value[key] !== undefined && !Array.isArray(value[key])) {
        return key + ' 必須是陣列。';
      }
      if (Array.isArray(value[key]) && value[key].length > 1000) {
        return key + ' 項目數量超出上限。';
      }
    }

    if (value.autoBattle !== undefined && typeof value.autoBattle !== 'boolean') {
      return 'autoBattle 必須是布林值。';
    }
    for (const key of ['exp', 'gold', 'kills', 'statPoints', 'weapon', 'potions',
      'currentHp', 'currentSp', 'currentMp', 'enemyHp', 'attackRemainder',
      'bossTurn', 'bossPhase', 'bossBleedTurns', 'questProgress', 'completedQuests',
      'craftedCount', 'bossKills', 'lastSeen']) {
      if (value[key] !== undefined && value[key] !== null &&
          (typeof value[key] !== 'number' || !Number.isFinite(value[key]))) {
        return key + ' 必須是有限數值。';
      }
    }
    return true;
  }

  root.TalesWeaverSaveValidator = Object.freeze({ validateImport });
})(window);
