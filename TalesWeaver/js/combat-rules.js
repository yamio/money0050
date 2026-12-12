// Pure combat formulas shared by the TalesWeaver runtime.
(function (root) {
  'use strict';
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  root.TalesWeaverCombatRules = {
    playerAccuracy(dex, level, targetAgi, targetEvasionPct = 0) {
      const base = clamp(.91 + dex * .003 + level * .0005 - targetAgi * .0015, .75, .98);
      return clamp(base * (1 - clamp(targetEvasionPct, 0, .75)), .05, .98);
    },
    playerCriticalChance(dex, agi) {
      return clamp(.04 + dex * .002 + agi * .001, .03, .3);
    },
    enemyAccuracy(dex, playerAgi, accuracyPct = 0) {
      const base = clamp(.9 + dex * .0015 - playerAgi * .0015, .65, .97);
      return clamp(base * (1 + clamp(accuracyPct, 0, 1)), .05, .99);
    },
    enemyCriticalChance(critPct = 0) {
      return clamp(critPct, 0, .75);
    },
    hit(chance, roll = Math.random()) {
      return roll <= chance;
    },
    damage(basePower, multiplier, variance, criticalMultiplier, defense) {
      return Math.max(1, Math.floor(basePower * multiplier * variance * criticalMultiplier - defense));
    },
    incomingDamage(power, defense, armorPenPct = 0, damageMultiplier = 1, criticalMultiplier = 1) {
      const effectiveDefense = Math.max(0, defense * (1 - clamp(armorPenPct, 0, .8)));
      return Math.max(1, Math.floor(power * Math.max(0, damageMultiplier) * Math.max(1, criticalMultiplier) - effectiveDefense));
    }
  };
})(window);
