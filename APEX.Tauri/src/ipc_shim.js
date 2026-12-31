(function () {
  if (window.__APEX_TAURI_SHIM__) return;
  window.__APEX_TAURI_SHIM__ = true;

  function invoke(cmd, args) {
    if (window.__TAURI_INTERNALS__ && typeof window.__TAURI_INTERNALS__.invoke === 'function') {
      return window.__TAURI_INTERNALS__.invoke(cmd, args || {});
    }
    if (window.__TAURI__ && window.__TAURI__.core && typeof window.__TAURI__.core.invoke === 'function') {
      return window.__TAURI__.core.invoke(cmd, args || {});
    }
    return Promise.reject(new Error('Tauri IPC not available'));
  }

  // Capture any uncaught JS error or rejection into %LOCALAPPDATA%\APEX_Tauri\debug.log
  window.addEventListener('error', function (e) {
    try {
      invoke('log_js_error', {
        msg: 'JS_ERROR: ' + (e.message || e.error || 'unknown') + ' @ ' + (e.filename || '') + ':' + (e.lineno || 0)
      }).catch(function () {});
    } catch (_) {}
  });
  window.addEventListener('unhandledrejection', function (e) {
    try {
      var r = e.reason ? (e.reason.stack || e.reason.message || String(e.reason)) : 'unknown';
      invoke('log_js_error', { msg: 'UNHANDLED_REJECTION: ' + r }).catch(function () {});
    } catch (_) {}
  });

  function listenEvent(name, cb) {
    var listeners = window.__APEX_TAURI_LISTENERS__ || (window.__APEX_TAURI_LISTENERS__ = {});
    if (!listeners[name]) listeners[name] = [];
    listeners[name].push(cb);
    return function () {
      listeners[name] = (listeners[name] || []).filter(function (fn) { return fn !== cb; });
    };
  }

  window.__APEX_EMIT_FROM_RUST__ = function (name, payload) {
    var listeners = (window.__APEX_TAURI_LISTENERS__ && window.__APEX_TAURI_LISTENERS__[name]) || [];
    listeners.forEach(function (fn) {
      try { fn(payload); } catch (e) { console.error(e); }
    });
  };

  window.addEventListener('DOMContentLoaded', function () {
    setTimeout(function () {
      try {
        var root = document.getElementById('root');
        var msg =
          'BOOT url=' + location.href +
          ' internals=' + (typeof window.__TAURI_INTERNALS__) +
          ' globalTauri=' + (typeof window.__TAURI__) +
          ' electronAPI=' + (typeof window.electronAPI) +
          ' rootLen=' + (root ? root.innerHTML.length : -1);
        invoke('log_js_error', { msg: msg }).catch(function () {});
      } catch (_) {}
    }, 1500);
  });

  window.electronAPI = {
    showNotification: function (title, body, data) {
      invoke('show_notification', {
        title: title || 'APEX Alert',
        body: body || '',
        data: data || null
      }).catch(function (e) { console.error('show_notification failed:', e); });
    },
    flashWindow: function (flag) {
      invoke('flash_window', { flag: Boolean(flag) }).catch(function () {});
    },
    setBadge: function (count) {
      invoke('set_badge', { count: Number(count) || 0 }).catch(function () {});
    },
    openPath: function (targetPath) {
      invoke('log_js_error', { msg: 'SHIM openPath: ' + targetPath }).catch(function () {});
      return invoke('open_path', { targetPath: String(targetPath || '') })
        .catch(function (e) {
          invoke('log_js_error', { msg: 'SHIM openPath ERR: ' + e }).catch(function () {});
          return String(e || 'Failed to open path');
        });
    },
    getSystemUser: function () {
      return invoke('get_system_user')
        .catch(function () { return 'UnknownUser'; });
    },
    sendRemoteControlEvent: function (evt) {
      invoke('remote_control_event', { evt: evt || {} }).catch(function (e) {
        invoke('log_js_error', { msg: 'SHIM remote_control_event ERR: ' + e }).catch(function () {});
      });
    },
    stopRemoteControl: function () {
      invoke('remote_control_stop').catch(function () {});
    },
    getMonitors: function () {
      return invoke('get_monitors').catch(function () { return []; });
    },
    resolveSharedMonitor: function (info) {
      return invoke('resolve_shared_monitor', {
        label: String((info && info.label) || ''),
        width: Number((info && info.width) || 0),
        height: Number((info && info.height) || 0),
        displaySurface: String((info && info.displaySurface) || '')
      }).catch(function () { return null; });
    },
    copyToNas: function (payload) {
      var dataArr = payload && payload.data ? Array.from(payload.data) : [];
      return invoke('copy_to_nas', {
        folderPath: String((payload && payload.folderPath) || ''),
        fileName: String((payload && payload.fileName) || ''),
        data: dataArr
      }).then(function (res) {
        if (res) invoke('log_js_error', { msg: 'SHIM copyToNas ERR: ' + res }).catch(function () {});
        return res;
      }).catch(function (e) {
        var msg = String(e || 'Copy failed');
        invoke('log_js_error', { msg: 'SHIM copyToNas REJECT: ' + msg }).catch(function () {});
        return msg;
      });
    },
    downloadUrlToNas: function (payload) {
      return invoke('download_url_to_nas', {
        url: String((payload && payload.url) || ''),
        folderPath: String((payload && payload.folderPath) || ''),
        fileName: String((payload && payload.fileName) || ''),
        skipIfExists: Boolean(payload && payload.skipIfExists)
      }).then(function (res) {
        if (res) invoke('log_js_error', { msg: 'SHIM downloadUrlToNas ERR: ' + res }).catch(function () {});
        return res;
      }).catch(function (e) {
        var msg = String(e || 'Download to NAS failed');
        invoke('log_js_error', { msg: 'SHIM downloadUrlToNas REJECT: ' + msg }).catch(function () {});
        return msg;
      });
    },
    openQuickReview: function () {
      invoke('open_quick_review').catch(function (e) { console.error('open_quick_review failed:', e); });
    },
    closeQuickReview: function () {
      invoke('log_js_error', { msg: 'SHIM closeQuickReview' }).catch(function () {});
      invoke('close_quick_review').catch(function (e) {
        invoke('log_js_error', { msg: 'SHIM closeQuickReview ERR: ' + e }).catch(function () {});
      });
    },
    setQuickReviewOpacity: function (opacity) {
      invoke('set_quick_review_opacity', { opacity: Number(opacity) || 1 }).catch(function () {});
    },
    setQuickReviewPin: function (pinned) {
      invoke('set_quick_review_pin', { pinned: Boolean(pinned) }).catch(function () {});
    },
    focusMainWindow: function (target) {
      var tab = typeof target === 'string' ? target : (target && target.tab) || null;
      var payload = target && typeof target === 'object' ? target : (tab ? { tab: tab } : null);
      invoke('log_js_error', { msg: 'SHIM focusMainWindow: ' + (tab || (payload ? 'payload' : 'none')) }).catch(function () {});
      invoke('focus_main_window', { tab: tab, payload: payload }).catch(function (e) {
        invoke('log_js_error', { msg: 'SHIM focusMainWindow ERR: ' + e }).catch(function () {});
      });
    },
    onNavigateTab: function (cb) {
      return listenEvent('navigate-tab', cb);
    },
    onNavigatePayload: function (cb) {
      window.__APEX_NAV_READY__ = true;
      var pending = window.__APEX_PENDING_NAV__;
      if (pending) {
        window.__APEX_PENDING_NAV__ = null;
        setTimeout(function () {
          try { cb(pending); } catch (e) { console.error(e); }
        }, 0);
      }
      return listenEvent('navigate-payload', cb);
    },
    isElectron: true,
    isTauri: true
  };
})();
