const keyEl = document.getElementById('key');
const statusEl = document.getElementById('status');

chrome.storage.local.get('deepseek_api_key', store => {
  if (store.deepseek_api_key) keyEl.value = store.deepseek_api_key;
});

document.getElementById('save').addEventListener('click', () => {
  const v = keyEl.value.trim();
  chrome.storage.local.set({ deepseek_api_key: v }, () => {
    statusEl.textContent = v ? '已保存' : '已清空';
  });
});
