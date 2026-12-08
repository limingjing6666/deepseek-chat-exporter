// ============================================================
// DeepSeek Chat Exporter — Popup v2.4.0
// ============================================================

const STATUS_ICONS = {
  api: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>',
  dom: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>',
  none: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>',
};

const RESULT_ICONS = {
  success: STATUS_ICONS.api,
  warn: STATUS_ICONS.dom,
  error: STATUS_ICONS.none,
};

const STORAGE_KEY = 'ds_exporter_popup_opts';

function t(key, subs, fallback) {
  try {
    if (typeof chrome !== 'undefined' && chrome.i18n && typeof chrome.i18n.getMessage === 'function') {
      const msg = chrome.i18n.getMessage(key, subs);
      if (msg) return msg;
    }
  } catch {}
  if (fallback === undefined) return key;
  if (!Array.isArray(subs)) return fallback;
  return subs.reduce((acc, v, idx) => acc.split(`$${idx + 1}`).join(String(v)), fallback);
}

function applyI18n() {
  try {
    const lang = chrome?.i18n?.getUILanguage?.() || 'zh-CN';
    document.documentElement.lang = lang;
  } catch {}

  document.querySelectorAll('[data-i18n]').forEach((node) => {
    const key = node.getAttribute('data-i18n');
    const translated = t(key, undefined, node.textContent);
    if (translated) node.textContent = translated;
  });
  document.querySelectorAll('[data-i18n-title]').forEach((node) => {
    const key = node.getAttribute('data-i18n-title');
    const translated = t(key, undefined, node.getAttribute('title') || '');
    if (translated) node.setAttribute('title', translated);
  });
}

function loadPrefs() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return {
      includeThinking: parsed.includeThinking !== false,
      aiOnly: !!parsed.aiOnly,
      showFloating: parsed.showFloating !== false,
    };
  } catch {
    return { includeThinking: true, aiOnly: false, showFloating: true };
  }
}

function savePrefs(prefs) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {}
}

async function writeClipboard(text) {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch {}
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.cssText = 'position:fixed;left:-9999px;top:-9999px;opacity:0;';
  document.body.appendChild(ta);
  ta.select();
  const ok = document.execCommand('copy');
  document.body.removeChild(ta);
  if (!ok) throw new Error('Clipboard permission denied');
}

document.addEventListener('DOMContentLoaded', async () => {
  applyI18n();

  const el = {
    statusPill: document.getElementById('statusPill'),
    statusText: document.getElementById('statusText'),
    channelInfo: document.getElementById('channelInfo'),
    channelIcon: document.getElementById('channelIcon'),
    channelText: document.getElementById('channelText'),
    exportBtn: document.getElementById('btnExportMd'),
    copyBtn: document.getElementById('btnCopyMd'),
    pdfBtn: document.getElementById('btnExportPdf'),
    descMd: document.getElementById('descMd'),
    optThinking: document.getElementById('optThinking'),
    optAiOnly: document.getElementById('optAiOnly'),
    optFloating: document.getElementById('optFloating'),
    progress: document.getElementById('progress'),
    progressText: document.getElementById('progressText'),
    result: document.getElementById('result'),
    resultIcon: document.getElementById('resultIcon'),
    resultBody: document.getElementById('resultBody'),
    debugBtn: document.getElementById('btnDebug'),
  };

  const prefs = loadPrefs();
  el.optThinking.checked = prefs.includeThinking;
  el.optAiOnly.checked = prefs.aiOnly;
  el.optFloating.checked = prefs.showFloating;

  function getExportOptions() {
    return {
      includeThinking: el.optThinking.checked,
      aiOnly: el.optAiOnly.checked,
    };
  }

  function persistCurrentPrefs() {
    savePrefs({
      includeThinking: el.optThinking.checked,
      aiOnly: el.optAiOnly.checked,
      showFloating: el.optFloating.checked,
    });
  }

  function setStatus(text, type) {
    el.statusText.textContent = text;
    el.statusPill.className = `status-pill ${type}`;
  }

  function setChannel(text, type) {
    el.channelInfo.className = `channel ${type}`;
    el.channelIcon.innerHTML = STATUS_ICONS[type] || '';
    el.channelText.textContent = text;
  }

  function showResult({ cls, lines = [], filename = '' }) {
    el.result.className = `result ${cls}`;
    el.resultIcon.innerHTML = RESULT_ICONS[cls] || '';
    el.resultBody.textContent = '';

    for (const line of lines) {
      const span = document.createElement('span');
      span.className = 'result-line';
      span.textContent = line;
      el.resultBody.appendChild(span);
    }

    if (filename) {
      const fileTag = document.createElement('span');
      fileTag.className = 'result-file';
      fileTag.textContent = filename;
      el.resultBody.appendChild(fileTag);
    }
  }

  function setButtons(disabled) {
    [el.exportBtn, el.copyBtn, el.pdfBtn, el.debugBtn].forEach((b) => {
      if (b) b.disabled = disabled;
    });
  }

  function showProgress(text) {
    el.progress.classList.add('active');
    el.progressText.textContent = text;
    el.result.className = 'result';
  }

  function hideProgress() {
    el.progress.classList.remove('active');
  }

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.url?.includes('chat.deepseek.com')) {
    setStatus(t('statusNotMatched', undefined, '未匹配页面'), 'none');
    setChannel(t('channelWrongPage', undefined, '请先打开 chat.deepseek.com 对话页面'), 'none');
    setButtons(true);
    el.optFloating.disabled = true;
    return;
  }

  try {
    const st = await chrome.tabs.sendMessage(tab.id, { action: 'getStatus' });
    if (typeof st?.floatingVisible === 'boolean') {
      el.optFloating.checked = st.floatingVisible;
      persistCurrentPrefs();
    }
    await chrome.tabs.sendMessage(tab.id, { action: 'syncOptions', options: getExportOptions() }).catch(() => {});

    if (!st?.ready) {
      setStatus(t('statusNotReady', undefined, '页面未就绪'), 'none');
      setChannel(t('channelNotReady', undefined, '未检测到对话内容，请进入具体对话或刷新重试'), 'none');
      setButtons(true);
      return;
    }

    if (st.channel === 'api') {
      setStatus(t('statusApiReady', undefined, 'API 就绪'), 'api');
      setChannel(t('channelApi', undefined, 'API 直取模式 · 完整导出对话与思考过程'), 'api');
      el.descMd.textContent = t('descMdApi', undefined, '含对话正文、思考过程与耗时');
    } else {
      setStatus(t('statusDomMode', undefined, 'DOM 模式'), 'dom');
      setChannel(t('channelDom', undefined, 'DOM 兜底模式 · 早期 AI 回复可能缺失，建议登录'), 'dom');
      el.descMd.textContent = t('descMdDom', undefined, 'DOM 兜底采集，可能缺失部分回复');
    }
  } catch (e) {
    setStatus(t('statusConnError', undefined, '连接失败'), 'none');
    setChannel(t('channelConnError', undefined, '无法连接页面脚本，请刷新 DeepSeek 页面后重试'), 'none');
    showResult({ cls: 'error', lines: [e.message] });
    setButtons(true);
    return;
  }

  [el.optThinking, el.optAiOnly].forEach((input) => {
    input.addEventListener('change', () => {
      persistCurrentPrefs();
      chrome.tabs.sendMessage(tab.id, { action: 'syncOptions', options: getExportOptions() }).catch(() => {});
    });
  });

  el.optFloating.addEventListener('change', () => {
    persistCurrentPrefs();
    chrome.tabs.sendMessage(tab.id, {
      action: 'setFloatingVisible',
      visible: el.optFloating.checked,
    }).catch(() => {});
  });

  function buildRoleSummary(r) {
    if (r.aiOnly) {
      return t('resAiOnlyTag', undefined, '（仅 AI 回复）');
    }
    if (r.userCount != null) {
      return t('resRoleSplit', [String(r.userCount), String(r.aiCount)], `（用户 ${r.userCount} / AI ${r.aiCount}）`);
    }
    return '';
  }

  async function runExport(format, progressKey, progressFallback) {
    setButtons(true);
    showProgress(t(progressKey, undefined, progressFallback));
    try {
      const r = await chrome.tabs.sendMessage(tab.id, {
        action: 'export',
        format,
        options: getExportOptions(),
      });
      hideProgress();
      setButtons(false);

      if (!r.success) {
        showResult({ cls: 'error', lines: [r.error || t('statusFailed', undefined, '导出失败')] });
        setStatus(t('statusFailed', undefined, '导出失败'), 'none');
        return;
      }

      const split = buildRoleSummary(r);
      const userMissing = (r.rawUserCount != null ? r.rawUserCount : r.userCount) === 0;
      const lines = [];

      if (format === 'copy') {
        try {
          await writeClipboard(r.content);
        } catch (copyErr) {
          showResult({ cls: 'error', lines: [t('errCopy', [copyErr.message], `写入剪贴板失败：${copyErr.message}`)] });
          setStatus(t('statusFailed', undefined, '导出失败'), 'none');
          return;
        }
        lines.push(`${t('resCopied', [String(r.count)], `已复制 ${r.count} 条消息到剪贴板`)}${split}`);
      } else if (format === 'pdf') {
        lines.push(`${t('resPdfOpened', [String(r.count)], `已调起打印预览（${r.count} 条消息），可选择「另存为 PDF」`)}${split}`);
      } else {
        lines.push(`${t('resExported', [String(r.count)], `已导出 ${r.count} 条消息`)}${split}`);
      }

      if (userMissing) {
        lines.push(t('resUserZeroHint', undefined, '未采集到任何用户消息，可点右下角「导出原始数据」排查'));
      }
      if (r.warning) lines.push(r.warning);

      const cls = (userMissing || r.source !== 'api') ? 'warn' : 'success';
      showResult({ cls, lines, filename: r.filename || '' });
      setStatus(
        format === 'copy'
          ? t('statusCopied', undefined, '已复制')
          : t('statusDone', undefined, '导出完成'),
        r.source === 'api' ? 'api' : 'dom'
      );
    } catch (e) {
      hideProgress();
      setButtons(false);
      showResult({ cls: 'error', lines: [t('errComm', [e.message], `通信异常：${e.message}`)] });
    }
  }

  el.exportBtn.addEventListener('click', () => runExport('markdown', 'progressExportMd', '正在导出 Markdown...'));
  el.copyBtn.addEventListener('click', () => runExport('copy', 'progressCopyMd', '正在复制 Markdown...'));
  el.pdfBtn.addEventListener('click', () => runExport('pdf', 'progressExportPdf', '正在生成打印预览 (PDF)...'));

  if (el.debugBtn) {
    el.debugBtn.addEventListener('click', async () => {
      setButtons(true);
      showProgress(t('progressDebug', undefined, '正在收集原始数据结构...'));
      try {
        const r = await chrome.tabs.sendMessage(tab.id, { action: 'export', format: 'debug' });
        hideProgress();
        setButtons(false);
        if (r.success) {
          const lines = [t('resDebugExported', [String(r.count)], `已导出原始数据（消息 ${r.count} 条）`)];
          if (r.warning) lines.push(r.warning);
          lines.push(t('resDebugHint', undefined, '可将此 JSON 文件发给开发者以精确定位字段变化'));
          showResult({
            cls: r.warning ? 'warn' : 'success',
            lines,
            filename: r.filename,
          });
        } else {
          showResult({ cls: 'error', lines: [r.error || t('statusFailed', undefined, '调试导出失败')] });
        }
      } catch (e) {
        hideProgress();
        setButtons(false);
        showResult({ cls: 'error', lines: [t('errComm', [e.message], `通信异常：${e.message}`)] });
      }
    });
  }
});
