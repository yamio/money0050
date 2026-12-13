(function (root) {
  'use strict';

  function create(config) {
    const npcs = Object.create(null);
    const items = config && config.items || {};
    const inventory = Object.create(null);
    const towns = new Set((config && config.towns || []).map(row => String(row.town_id || '').trim()).filter(Boolean));
    (config && config.npcs || []).forEach(row => {
      const id = String(row.npc_id || '').trim();
      const role = String(row.role || '').trim();
      const rate = Number(row.buyback_rate);
      const level = Number(row.required_level);
      if (!id || npcs[id] || !String(row.name || '').trim() ||
          !['merchant','buyer','service','stat_reset'].includes(role) ||
          !Number.isFinite(rate) || rate < 0 || rate > 5 ||
          !Number.isInteger(level) || level < 1 || level > 200 || (towns.size && !towns.has(String(row.town_id || '').trim()))) {
        throw new Error('npcs.csv NPC 設定無效：' + (id || '空白 ID'));
      }
      npcs[id] = { id, name: String(row.name), role, description: String(row.description || ''),
        buybackRate: rate, requiredLevel: level, townId: String(row.town_id).trim() };
    });
    if (!Object.keys(npcs).length) throw new Error('npcs.csv 沒有 NPC');
    (config && config.inventory || []).forEach(row => {
      const npcId = String(row.npc_id || '').trim();
      const itemId = String(row.item_id || '').trim();
      const price = Number(row.buy_price);
      const level = Number(row.required_level);
      const stock = Number(row.stock_limit);
      const key = npcId + ':' + itemId;
      if (!npcs[npcId] || npcs[npcId].role !== 'merchant' || !items[itemId] ||
          inventory[key] || !Number.isSafeInteger(price) || price < 0 ||
          !Number.isInteger(level) || level < 1 || level > 200 ||
          !Number.isInteger(stock) || stock < -1) {
        throw new Error('shop_inventory.csv 商品設定無效：' + key);
      }
      inventory[key] = { npcId, itemId, buyPrice: price, requiredLevel: level, stockLimit: stock };
    });
    return Object.freeze({
      npcs: Object.freeze(npcs),
      getNpc(id) { return npcs[String(id)] || null; },
      listNpcs(townId) { return Object.values(npcs).filter(npc => !townId || npc.townId === townId); },
      listStock(npcId, level) {
        const npc = npcs[String(npcId)];
        if (!npc || npc.role !== 'merchant') return [];
        return Object.values(inventory).filter(row => row.npcId === npc.id && row.requiredLevel <= level)
          .map(row => ({ ...row, item: items[row.itemId] }));
      },
      sellPrice(npcId, itemId) {
        const npc = npcs[String(npcId)], item = items[String(itemId)];
        if (!npc || npc.role !== 'buyer' || !item || !item.sellable) return 0;
        return Math.max(0, Math.floor(item.sellPrice * npc.buybackRate));
      }
    });
  }

  root.TalesWeaverShopSystem = { create };
})(window);
