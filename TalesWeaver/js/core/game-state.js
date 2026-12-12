// Centralized state container for TalesWeaver.
// This compatibility layer keeps the existing v3 state shape while systems
// are migrated incrementally to explicit state APIs.
(function (root) {
  'use strict';

  function isPlainRecord(value) {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
    const prototype = Object.getPrototypeOf(value);
    return prototype === Object.prototype || prototype === null;
  }

  function createStore(initialState, options = {}) {
    if (!isPlainRecord(initialState)) {
      throw new TypeError('Game State 必須是一般物件。');
    }

    let state = initialState;
    let revision = 0;
    const listeners = new Set();
    const validate = typeof options.validate === 'function' ? options.validate : null;

    function assertValid(candidate) {
      if (!isPlainRecord(candidate)) {
        throw new TypeError('Game State 必須是一般物件。');
      }
      if (validate) {
        const result = validate(candidate);
        if (result !== true) {
          throw new TypeError(typeof result === 'string' ? result : 'Game State 驗證失敗。');
        }
      }
      return candidate;
    }

    function notify() {
      listeners.forEach(listener => {
        try {
          listener(state, revision);
        } catch (error) {
          // A subscriber must not interrupt a game-state update.
          if (root.console && typeof root.console.error === 'function') {
            root.console.error('TalesWeaver state subscriber failed:', error);
          }
        }
      });
    }

    return Object.freeze({
      getState() {
        return state;
      },
      getRevision() {
        return revision;
      },
      replace(nextState) {
        assertValid(nextState);
        state = nextState;
        revision += 1;
        notify();
        return state;
      },
      update(mutator) {
        if (typeof mutator !== 'function') {
          throw new TypeError('Game State update 需要函式。');
        }
        const replacement = mutator(state);
        if (replacement !== undefined && replacement !== state) {
          assertValid(replacement);
          state = replacement;
        } else {
          assertValid(state);
        }
        revision += 1;
        notify();
        return state;
      },
      snapshot() {
        // JSON serialization matches the current localStorage save contract.
        const serialized = JSON.stringify(state);
        if (typeof serialized !== 'string') {
          throw new TypeError('Game State 無法序列化。');
        }
        const copy = JSON.parse(serialized);
        assertValid(copy);
        return copy;
      },
      subscribe(listener) {
        if (typeof listener !== 'function') {
          throw new TypeError('Game State subscriber 必須是函式。');
        }
        listeners.add(listener);
        return () => listeners.delete(listener);
      }
    });
  }

  root.TalesWeaverGameState = Object.freeze({ createStore });
})(window);
