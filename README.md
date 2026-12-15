# Paragloss

鼠标停在 X 推文的某一段上 1 秒，浮层给出中文译文。不点按钮、不跳页面、不打断阅读。

**[在线体验](https://hellenli624.github.io/paragloss/prototype.html)** — 不用装插件、不用填 key，直接在浏览器里试交互。

https://github.com/user-attachments/assets/ae0faf0b-4294-4b86-b204-cba444d401f9

## 为什么做这个

刷 X 时满屏英文，看不懂的那一段往往只想知道大意，不想被整页翻译糊一脸，也不想先选中再点按钮。

## 安装

需要 Chrome 或 Edge（Chromium 内核），以及一个 [DeepSeek API Key](https://platform.deepseek.com/api_keys)。

1. 打开 `chrome://extensions`（Edge 用 `edge://extensions`），右上角打开**开发者模式**
2. 点**加载已解压的扩展程序**，选择本仓库的 `extension` 文件夹
3. 点插件的**详情 → 扩展程序选项**，填入 API Key 并保存
4. 刷新 x.com

## 用法

| 你做什么 | 发生什么 |
|---|---|
| 鼠标停在某一段上 | 该段立刻高亮，1 秒后浮层给出译文 |
| 在同一段内移动 | 浮层保持不动，不重新请求 |
| 移到下一段 | 浮层立刻消失，高亮跟过去，重新计时 |
| 回到翻译过的段 | 立刻出译文（走缓存，不再请求） |
| 停在空行、头像、图片上 | 不触发 |

## 翻译引擎与隐私

用 DeepSeek 的 `deepseek-chat` 模型。

API Key 只保存在你自己浏览器的本地存储里，插件直接发请求到 DeepSeek，中间不经过任何第三方服务器，仓库里也不含任何 key。

## 已知限制

- 只支持 x.com / twitter.com
- 浮层不可交互（鼠标能穿透它点到下面的推文），所以不能滚动、不能复制译文；译文过长时会截断并在底部提示
- 依赖 X 的页面结构，X 改版后可能失效

## 需求文档

[PRD.md](PRD.md) — 规则细节、19 条测试用例、修订记录。

## License

MIT
