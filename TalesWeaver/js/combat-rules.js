// Pure combat formulas shared by the TalesWeaver runtime.
(function (root) {
  'use strict';
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  root.TalesWeaverCombatRules = {
    playerAccuracy(dex, level, targetAgi) {
      return clamp(.91 + dex * .003 + level * .0005 - targetAgi * .0015, .75, .98);
    },
    playerCriticalChance(dex, agi) {
      return clamp(.04 + dex * .002 + agi * .001, .03, .3);
    },
    enemyAccuracy(dex, playerAgi) {
      return clamp(.9 + dex * .0015 - playerAgi * .0015, .65, .97);
    },
    hit(chance, roll = Math.random()) {
      return roll <= chance;
    },
    damage(basePower, multiplier, variance, criticalMultiplier, defense) {
      return Math.max(1, Math.floor(basePower * multiplier * variance * criticalMultiplier - defense));
    },
    incomingDamage(power, defense) {
      return Math.max(1, Math.floor(power - defense));
    }
  };
})(window);
