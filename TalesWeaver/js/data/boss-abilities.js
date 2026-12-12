// Data parsing helpers for TalesWeaver.
(function (root) {
  'use strict';
  function parseBossAbilities(source) {
          const abilities = Object.create(null);
          String(source || '').split(';').map(token => token.trim()).filter(Boolean).forEach(token => {
            const [key, ...raw] = token.split(':');
            const values = raw.map(Number);
            const allowed = ['shield', 'heavy', 'bleed', 'enrage', 'counter', 'drain'];
            if (!allowed.includes(key) || !values.length || values.some(value => !Number.isFinite(value))) throw new Error('Boss special_abilities 格式錯誤：' + token);
            if ((key === 'shield' && (values[0] < 0 || values[0] > .8)) ||
                (key === 'heavy' && (values[0] < 1 || values[0] > 5 || (values[1] !== undefined && values[1] < 1))) ||
                (key === 'bleed' && (values[0] < 1 || values[0] > 10 || (values[1] !== undefined && (values[1] < 0 || values[1] > .2)))) ||
                (key === 'enrage' && (values[0] <= 0 || values[0] >= 1 || (values[1] !== undefined && (values[1] < 1 || values[1] > 3)))) ||
                (key === 'counter' && (values[0] < 0 || values[0] > .75 || (values[1] !== undefined && (values[1] < 0 || values[1] > 1)))) ||
                (key === 'drain' && (values[0] < 0 || values[0] > .2))) throw new Error('Boss special_abilities 數值超出範圍：' + token);
            abilities[key] = values;
          });
          return abilities;
        }
  root.TalesWeaverDataParsers = Object.freeze({ parseBossAbilities });
})(window);
