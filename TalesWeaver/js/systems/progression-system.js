// Pure character progression rules. Legacy cap remains 99 until level 100-200
// maps and monsters are implemented and balance-tested.
(function (root) {
  'use strict';

  const LEGACY_MAX_LEVEL = 99;
  const TARGET_MAX_LEVEL = 200;
  const ATTRIBUTE_POINTS_PER_LEVEL = 3;

  function expRequired(level) {
    if (!Number.isInteger(level) || level < 1 || level >= TARGET_MAX_LEVEL) {
      throw new RangeError('等級必須介於 1 至 199。');
    }
    return 30 + 18 * level * level;
  }

  function expMultiplier(playerLevel, foeLevel) {
    if (!Number.isFinite(playerLevel) || !Number.isFinite(foeLevel)) return 0;
    const gap = playerLevel - foeLevel;
    if (gap <= -6) return 1.2;
    if (gap <= 5) return 1;
    if (gap <= 10) return 0.6;
    if (gap <= 15) return 0.3;
    if (gap <= 20) return 0.1;
    if (gap <= 25) return 0.03;
    return 0;
  }

  function applyExperience(level, currentExp, amount, maxLevel = LEGACY_MAX_LEVEL) {
    if (!Number.isInteger(level) || level < 1 || level > maxLevel ||
        !Number.isFinite(currentExp) || currentExp < 0 ||
        !Number.isFinite(amount) || amount <= 0 ||
        !Number.isInteger(maxLevel) || maxLevel < 1 || maxLevel > TARGET_MAX_LEVEL) {
      return { level, exp: currentExp, levelsGained: 0 };
    }
    if (level >= maxLevel) return { level, exp: 0, levelsGained: 0 };

    let nextLevel = level;
    let nextExp = currentExp + amount;
    let levelsGained = 0;
    while (nextLevel < maxLevel && nextExp >= expRequired(nextLevel)) {
      nextExp -= expRequired(nextLevel);
      nextLevel += 1;
      levelsGained += 1;
    }
    if (nextLevel >= maxLevel) nextExp = 0;
    return { level: nextLevel, exp: nextExp, levelsGained };
  }

  function totalExpToReach(level) {
    if (!Number.isInteger(level) || level < 1 || level > TARGET_MAX_LEVEL) {
      throw new RangeError('目標等級必須介於 1 至 200。');
    }
    let total = 0;
    for (let current = 1; current < level; current += 1) total += expRequired(current);
    return total;
  }

  root.TalesWeaverProgression = Object.freeze({
    LEGACY_MAX_LEVEL,
    TARGET_MAX_LEVEL,
    ATTRIBUTE_POINTS_PER_LEVEL,
    expRequired,
    expMultiplier,
    applyExperience,
    totalExpToReach
  });
})(window);
