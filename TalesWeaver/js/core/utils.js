// Shared pure utilities for TalesWeaver.
(function (root) {
  'use strict';
  function isRecord(value) {
          return value !== null && typeof value === 'object' && !Array.isArray(value);
        }
        function safeInt(value, fallback, min, max) {
          const number = Number(value);
          if (!Number.isFinite(number)) return fallback;
          return Math.max(min, Math.min(max, Math.trunc(number)));
        }
  root.TalesWeaverCore = Object.freeze({ isRecord, safeInt });
})(window);
