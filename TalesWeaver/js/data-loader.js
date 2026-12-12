// Shared CSV loading module for TalesWeaver.
(function (root) {
  'use strict';
      // CSV 共用解析器：支援雙引號欄位、欄位內逗號與 BOM。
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
        if (field !== '' || row.length) {
          row.push(field.replace(/\r$/, ''));
          if (row.some(value => value !== '')) rows.push(row);
        }
        if (quoted) throw new Error('CSV 引號未正確閉合');
        if (rows.length < 2) throw new Error('CSV 沒有資料列');
        const headers = rows.shift().map(value => value.trim());
        if (headers.some(header => !header) || new Set(headers).size !== headers.length) throw new Error('CSV 標題欄位空白或重複');
        return rows.map(values => Object.fromEntries(headers.map((header, index) => [header, values[index] ?? ''])));
      }
      async function loadCSV(fileName) {
        const response = await fetch('./database/' + fileName, { cache: 'no-cache' });
        if (!response.ok) throw new Error(fileName + ' 載入失敗：HTTP ' + response.status);
        return parseCSV(await response.text());
      }
  root.TalesWeaverData = { parseCSV, loadCSV };
})(window);
