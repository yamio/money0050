// Shared CSV loading module for TalesWeaver.
(function (root) {
  'use strict';
  const folderFiles = new Map();
  const requiredFiles = ['class_mastery.csv','class_mastery_progression.csv','skill_tree.csv','character_talents.csv','character_talent_progression.csv','skill_effects.csv','class_skills.csv','class_skill_effects.csv','characters.csv','items.csv','equipment.csv','monsters.csv','maps.csv','recipes.csv','skills.csv','quests.csv','achievements.csv','economy.csv','level_progression.csv','monster_affixes.csv','monster_affix_effects.csv','monster_affix_rules.csv','monster_affix_compatibility.csv','equipment_quality.csv','equipment_affixes.csv','equipment_affix_pools.csv','equipment_drop_pools.csv','upgrade_rates.csv','upgrade_protection.csv','durability.csv','equipment_upgrade_costs.csv','equipment_repair.csv','npcs.csv','shop_inventory.csv','towns.csv'];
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
    const malformedRow = rows.findIndex(values => values.length !== headers.length);
    if (malformedRow !== -1) {
      throw new Error('CSV 第 ' + (malformedRow + 2) + ' 筆資料欄位數錯誤：預期 ' + headers.length + ' 欄，實際 ' + rows[malformedRow].length + ' 欄');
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
    let response;
    try {
      const url = new URL('./database/' + encodeURIComponent(fileName), root.document.baseURI);
      // GitHub Pages/CDN may briefly return 503 while serving many CSV requests in parallel.
      // Retry transient responses before showing the manual-folder fallback.
      const retryableStatuses = new Set([429, 502, 503, 504]);
      const retryDelays = [350, 900, 1800];
      let lastError;
      for (let attempt = 0; attempt <= retryDelays.length; attempt++) {
        try {
          response = await fetch(url.href, { cache: 'no-cache' });
          if (response.ok) break;
          const requestError = new Error('HTTP ' + response.status);
          if (!retryableStatuses.has(response.status) || attempt === retryDelays.length) throw requestError;
          lastError = requestError;
        } catch (requestError) {
          if (requestError && /^HTTP /.test(requestError.message || '')) throw requestError;
          if (attempt === retryDelays.length) throw requestError;
          lastError = requestError;
        }
        await new Promise(resolve => setTimeout(resolve, retryDelays[attempt]));
      }
      if (!response || !response.ok) throw lastError || new Error('網路讀取失敗');
      const content = await response.text();
      return parseCSV(content);
    } catch (error) {
      // 只有網路／HTTP 讀取失敗才切換資料夾備援；CSV 格式錯誤直接回報，避免誤導使用者。
      if (error instanceof SyntaxError || (error && /CSV/.test(error.message || ''))) {
        throw new Error(fileName + ' 解析失敗：' + error.message);
      }
      if (folderOverlay) {
        const heading = folderOverlay.querySelector('div:first-child');
        const message = folderOverlay.querySelector('div:nth-child(2)');
        if (heading) heading.textContent = '⚠ 無法自動讀取遊戲資料';
        if (message) message.textContent = fileName + ' 載入失敗（' + (error && error.message ? error.message : '網路錯誤') + '）。請確認使用 GitHub Pages／本地伺服器網址，或選取完整 database 資料夾。';
        folderOverlay.hidden = false;
      }
      if (folderInput && !folderInput.dataset.waiting) {
        folderInput.dataset.waiting = 'true';
        folderInput.focus();
      }
      await folderSelection;
      const file = folderFiles.get(fileName);
      if (!file) throw new Error('資料夾內缺少 ' + fileName + '，請重新選取完整 database 資料夾。');
      try {
        return parseCSV(await file.text());
      } catch (parseError) {
        throw new Error(fileName + ' 格式錯誤：' + parseError.message);
      }
    }
  }

  root.TalesWeaverData = { parseCSV, loadCSV };
})(window);
