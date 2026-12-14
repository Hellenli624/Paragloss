const controllers = new Map();

const SYSTEM_PROMPT = '你是翻译助手。把用户给出的内容翻译成简体中文，只输出译文，不要解释。';

function httpError(status) {
  if (status === 401) return '翻译失败：API key 无效（401）';
  if (status === 402) return '翻译失败：账户余额不足（402）';
  if (status === 429) return '翻译失败：请求过于频繁（429）';
  return '翻译失败：HTTP ' + status;
}

async function translate(id, text) {
  const store = await chrome.storage.local.get('deepseek_api_key');
  const key = store.deepseek_api_key;
  if (!key) return { ok: false, error: '未配置 API key，去扩展选项里填' };

  const ctrl = new AbortController();
  controllers.set(id, ctrl);
  try {
    const res = await fetch('https://api.deepseek.com/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + key
      },
      body: JSON.stringify({
        model: 'deepseek-chat',
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: text }
        ]
      }),
      signal: ctrl.signal
    });
    if (!res.ok) return { ok: false, error: httpError(res.status) };
    const data = await res.json();
    const out = data && data.choices && data.choices[0] && data.choices[0].message
      ? String(data.choices[0].message.content).trim()
      : '';
    if (!out) return { ok: false, error: '翻译失败：接口返回空内容' };
    return { ok: true, text: out };
  } catch (e) {
    if (e && e.name === 'AbortError') return { ok: false, error: '已取消' };
    return { ok: false, error: '翻译失败：网络错误' };
  } finally {
    controllers.delete(id);
  }
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg) return false;

  if (msg.type === 'cancel') {
    const ctrl = controllers.get(msg.id);
    if (ctrl) {
      ctrl.abort();
      controllers.delete(msg.id);
    }
    return false;
  }

  if (msg.type === 'translate') {
    translate(msg.id, msg.text).then(sendResponse, err =>
      sendResponse({ ok: false, error: '翻译失败：' + (err && err.message ? err.message : '未知错误') })
    );
    return true;
  }

  return false;
});
