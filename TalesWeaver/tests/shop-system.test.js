'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
global.window = global;
require('../js/systems/shop-system.js');
const base = path.resolve(__dirname, '../database');
function csv(name) {
  const lines = fs.readFileSync(path.join(base, name), 'utf8').replace(/^\uFEFF/, '').trim().split(/\r?\n/);
  const headers = lines.shift().split(',');
  return lines.map(line => Object.fromEntries(headers.map((key, i) => [key, line.split(',')[i] || ''])));
}
const items = Object.fromEntries(csv('items.csv').map(row => [row.item_id, {
  name: row.name, materialType: row.material_type || '', sellable: row.sellable.toLowerCase() === 'true',
  sellPrice: Number(row.sell_price), equipSlot: row.category === '武器' || ['頭部','身體','手部','腳部','飾品'].includes(row.category) ? 'equipment' : null
}]));
const townRows=csv('towns.csv');
const system = TalesWeaverShopSystem.create({ npcs: csv('npcs.csv'), inventory: csv('shop_inventory.csv'), items, towns: townRows });
assert.equal(system.listNpcs().length, 14);
assert.equal(system.listNpcs('navik').length, 5);
assert.ok(system.listNpcs('frost_ridge_city').some(npc=>npc.id==='frost_merchant'));
assert.equal(system.getNpc('frost_merchant').townId,'frost_ridge_city');
assert.equal(system.getNpc('attribute_master').role, 'stat_reset');
assert.equal(system.getNpc('blacksmith').role, 'service');
assert.ok(system.listStock('weapon_merchant', 1).some(row => row.itemId === 'gear_training_blade'));
assert.ok(!system.listStock('weapon_merchant', 1).some(row => row.itemId === 'gear_iron_sword'));
assert.ok(system.listStock('weapon_merchant', 6).some(row => row.itemId === 'gear_iron_sword'));
assert.equal(system.sellPrice('material_buyer', 'jelly'), 1);
assert.equal(system.sellPrice('material_buyer', 'gear_training_blade'), 1);
assert.equal(system.sellPrice('general_merchant', 'jelly'), 0);
assert.throws(() => TalesWeaverShopSystem.create({ npcs: csv('npcs.csv'), towns: townRows, inventory: [{ npc_id: 'missing', item_id: 'jelly', buy_price: '1', required_level: '1', stock_limit: '-1' }], items }), /商品設定無效/);
console.log('Shop system tests passed.');
