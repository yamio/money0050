'use strict';
const assert=require('node:assert/strict');
global.window=global;
require('../js/systems/status-effect-engine.js');
require('../js/systems/equipment-affix-target-status-system.js');

const adapter=TalesWeaverEquipmentAffixTargetStatusSystem.create();
const boss={id:'boss-status-matrix',name:'Matrix Boss',isBoss:true};
const maxHp=100000;

const applied=adapter.apply(boss,[
 {type:'bleed_dot',durationMs:10000,magnitude:.5},
 {type:'burn_dot',durationMs:10000,magnitude:.5},
 {type:'poison_dot',durationMs:10000,magnitude:.5},
 {type:'stun',durationMs:2000,magnitude:.5},
 {type:'bind',durationMs:5000,magnitude:.5},
 {type:'fear',durationMs:5000,magnitude:.5},
 {type:'silence',durationMs:5000,magnitude:.5}
]);
assert.equal(applied,7,'Boss adapter must accept all currently supported monster status types');

const before=adapter.getActive(boss);
assert.equal(before.length,7,'different status types coexist');
const bleedBefore=before.find(x=>x.type==='bleed_dot');
adapter.apply(boss,[{type:'bleed_dot',durationMs:15000,magnitude:.3}]);
const bleedAfter=adapter.getActive(boss).find(x=>x.type==='bleed_dot');
assert.equal(bleedAfter.remainingMs,15000,'same status refresh takes the longer duration');
assert.equal(bleedAfter.magnitude,.5,'same status refresh retains the stronger magnitude');

// Characterize current upper-bound DOT behavior: each of the three independent
// DOT types can reach 4% max HP per second, for 12% combined per second.
const dot=adapter.advanceTime(boss,1000,maxHp);
assert.equal(dot.damage,12000,'three capped DOT types currently deal 12% boss max HP per second');
assert.equal(dot.active.length,7,'time advancement keeps unexpired effects active');

const action=adapter.resolveAction(boss);
assert.equal(action.skipTurn,true,'stun currently skips the Boss action');
assert.equal(action.damageMultiplier,.8,'fear currently supplies the strongest Boss damage multiplier');
assert.equal(action.silenced,true,'Boss silence is exposed as a magic-action lockout');
assert.ok(action.active.includes('silence'),'silence remains tracked on Bosses');

const ordinary={id:'ordinary-status-matrix',name:'Ordinary Monster',isBoss:false};
adapter.apply(ordinary,[{type:'silence',durationMs:1000,magnitude:.5}]);
assert.equal(adapter.resolveAction(ordinary).damageMultiplier,1,'silence does not alter ordinary monster damage');
assert.equal(adapter.resolveAction(ordinary).silenced,false,'Boss-only magic lockout does not affect ordinary monsters');

// Stun blocks the action but does not freeze the status timeline or coexisting effects.
const stunnedBoss={id:'stunned-boss-clock',name:'Stunned Boss',isBoss:true};
adapter.apply(stunnedBoss,[{type:'stun',durationMs:3000,magnitude:0},{type:'burn_dot',durationMs:4000,magnitude:.1},{type:'fear',durationMs:5000,magnitude:.2}]);
assert.equal(adapter.resolveAction(stunnedBoss).skipTurn,true);
const stunnedTick=adapter.advanceTime(stunnedBoss,1000,maxHp);
assert.equal(stunnedTick.damage,2500,'DOT continues ticking while Boss is stunned');
const stunnedEffects=adapter.getActive(stunnedBoss);
assert.equal(stunnedEffects.find(x=>x.type==='stun').remainingMs,2000,'stun duration advances while action is skipped');
assert.equal(stunnedEffects.find(x=>x.type==='burn_dot').remainingMs,3000,'coexisting DOT duration advances while Boss is stunned');
assert.equal(stunnedEffects.find(x=>x.type==='fear').remainingMs,4000,'coexisting debuff duration advances while Boss is stunned');

console.log('Boss status matrix: coexistence, refresh, DOT while stunned, stun time progression, and Boss silence lockout passed.');
