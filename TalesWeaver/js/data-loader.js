// Shared CSV loading module for TalesWeaver.
(function (root) {
  'use strict';
  const folderFiles = new Map();
  const requiredFiles = ['characters.csv','items.csv','equipment.csv','monsters.csv','maps.csv','recipes.csv','skills.csv','quests.csv','achievements.csv','economy.csv','level_progression.csv','monster_affixes.csv','monster_affix_effects.csv','monster_affix_rules.csv','monster_affix_compatibility.csv','equipment_quality.csv','equipment_affixes.csv','upgrade_rates.csv','upgrade_protection.csv','durability.csv','equipment_upgrade_costs.csv','equipment_repair.csv','npcs.csv','shop_inventory.csv'];
  let resolveFolderSelection;
  const folderSelection = new Promise(resolve => { resolveFolderSelection = resolve; });
  const folderInput = document.getElementById('csvFolderInput');
  const folderOverlay = document.getElementById('csvLoaderOverlay');

  // CSV 共用解析器：支援雙引號、欄位內逗號、換行與 BOM。
  function parseCSV(text) {
    const input = String(text || '').replace(/^\uFEFF/, '');
    const rows = [];
    let row = [], field = '', quoted = false;
    for (let i = 0; i < input.length; i++) {
      const ch = input[i];
      if (quoted) {
        if (ch === '"' && input[i + 1] === '"') { field += '"'; i++; }
        else if (ch === '"') quoted = false;
        else field += ch;
      } else if (ch === '"' && field === '') quoted = true;
      else if (ch === ',') { row.push(field); field = ''; }
      else if (ch === '\n') {
        row.push(field.replace(/\r$/, ''));
        if (row.some(value => value !== '')) rows.push(row);
        row = [];
        field = '';
      } else field += ch;
    }
    if (quoted) throw new Error('CSV 引號未正確閉合');
    if (field !== '' || row.length) {
      row.push(field.replace(/\r$/, ''));
      if (row.some(value => value !== '')) rows.push(row);
    }
    if (rows.length < 2) throw new Error('CSV 沒有資料列');
    const headers = rows.shift().map(value => value.trim());
    if (headers.some(header => !header) || new Set(headers).size !== headers.length) {
      throw new Error('CSV 標題欄位空白或重複');
    }
    return rows.map(values => Object.fromEntries(headers.map((header, index) => [header, values[index] ?? ''])));
  }

  if (folderInput) {
    folderInput.addEventListener('change', () => {
      folderFiles.clear();
      Array.from(folderInput.files || []).forEach(file => {
        if (file.name.toLowerCase().endsWith('.csv')) folderFiles.set(file.name, file);
      });
      const missing = requiredFiles.filter(name => !folderFiles.has(name));
      if (missing.length) {
        const message = folderOverlay && folderOverlay.querySelector('div:nth-child(2)');
        if (message) message.textContent = '資料夾缺少必要檔案：' + missing.join('、') + '。請重新選取完整 database 資料夾。';
        if (folderOverlay) folderOverlay.hidden = false;
        return;
      }
      if (folderOverlay) folderOverlay.hidden = true;
      resolveFolderSelection();
    });
  }

  async function loadCSV(fileName) {
    try {
      const response = await fetch('./database/' + fileName, { cache: 'no-cache' });
      if (!response.ok) throw new Error(fileName + ' 載入失敗：HTTP ' + response.status);
      return parseCSV(await response.text());
    } catch (error) {
      if (folderOverlay) folderOverlay.hidden = false;
      if (folderInput && !folderInput.dataset.waiting) {
        folderInput.dataset.waiting = 'true';
        folderInput.focus();
      }
      await folderSelection;
      const file = folderFiles.get(fileName);
      if (!file) throw new Error('資料夾內缺少 ' + fileName + '，請重新選取完整 database 資料夾。');
      return parseCSV(await file.text());
    }
  }

  root.TalesWeaverData = { parseCSV, loadCSV };
})(window);
