(() => {
  'use strict';

  const HOVER_MS = 1000;
  const TWEET_SEL = 'article';
  const CJK_RE = /[\u4e00-\u9fff]/;

  const cache = new Map();
  let curTweet = null;
  let curIdx = -1;
  let timer = null;
  let reqSeq = 0;
  let pendingId = 0;
  let anchor = { x: 0, y: 0 };
  let tip = null;
  let tipBody = null;
  let tipHint = null;
  let hl = null;
  let raf = 0;
  let lastEvt = null;

  /* ---------- 段落切分（PRD 3.1） ---------- */

  function collect(el) {
    const parts = [];
    let text = '';
    (function walk(node) {
      for (const n of node.childNodes) {
        if (n.nodeType === 3) {
          parts.push({ node: n, start: text.length, end: text.length + n.nodeValue.length });
          text += n.nodeValue;
        } else if (n.nodeName === 'BR') {
          parts.push({ el: n, start: text.length, end: text.length + 1 });
          text += '\n';
        } else if (n.nodeName === 'IMG') {
          const alt = n.getAttribute('alt') || '';
          parts.push({ el: n, start: text.length, end: text.length + alt.length });
          text += alt;
        } else {
          walk(n);
        }
      }
    })(el);
    return { text, parts };
  }

  function splitParas(text) {
    const out = [];
    let last = 0;
    let m;
    const re = /\n\s*\n/g;
    while ((m = re.exec(text))) {
      out.push([last, m.index]);
      last = re.lastIndex;
    }
    out.push([last, text.length]);
    return out.map(([s, e]) => {
      while (s < e && /\s/.test(text[s])) s++;
      while (e > s && /\s/.test(text[e - 1])) e--;
      return { start: s, end: e };
    }).filter(p => p.end > p.start);
  }

  function boundary(parts, offset, isEnd) {
    for (const p of parts) {
      if (offset < p.start || offset > p.end) continue;
      if (p.node) return { node: p.node, offset: offset - p.start };
      return { el: p.el, after: isEnd };
    }
    return null;
  }

  function measure(tweetEl) {
    const { text, parts } = collect(tweetEl);
    return splitParas(text).map((p, i) => {
      const s = boundary(parts, p.start, false);
      const e = boundary(parts, p.end, true);
      if (!s || !e) return null;
      const r = document.createRange();
      if (s.node) r.setStart(s.node, s.offset); else r.setStartBefore(s.el);
      if (e.node) r.setEnd(e.node, e.offset); else r.setEndAfter(e.el);
      const rects = Array.from(r.getClientRects()).filter(x => x.width > 0 && x.height > 0);
      if (!rects.length) return null;
      return {
        i,
        text: text.slice(p.start, p.end),
        rects,
        top: Math.min(...rects.map(x => x.top)),
        bottom: Math.max(...rects.map(x => x.bottom))
      };
    }).filter(Boolean);
  }

  /* ---------- 正文定位：X 已移除 data-testid，改用 article + 最长文本叶子 ---------- */

  function findBody(article) {
    const leaves = [];
    (function walk(n) {
      for (const c of n.childNodes) {
        if (c.nodeType !== 1) continue;
        if (c.tagName === 'ARTICLE' || c.tagName === 'BUTTON') continue;
        if (c.childElementCount === 0) {
          const t = c.textContent || '';
          if (t.trim().length >= 2) leaves.push({ el: c, text: t });
        } else {
          walk(c);
        }
      }
    })(article);

    const cand = leaves.filter(x => {
      if (x.el.closest('button,[role="button"]')) return false;
      if (/^[\d:.·\/%+\s]+$/.test(x.text.trim())) return false;
      return true;
    });
    let best = null;
    for (const x of cand) {
      if (!best || x.text.length > best.text.length) best = x;
    }
    if (!best) return null;

    /* 正文被链接拆成多个短节点时，退回父容器合并 */
    if (best.text.trim().length < 25 && best.el.parentElement) {
      const p = best.el.parentElement;
      if ((p.textContent || '').trim().length > best.text.trim().length &&
          !p.closest('button,[role="button"]')) return p;
    }
    return best.el;
  }

  /* ---------- 命中（PRD 3.2，只比 Y，限制在正文框横向范围内） ---------- */

  function hit(x, y) {
    const el = document.elementFromPoint(x, y);
    const tweet = el && el.closest ? el.closest(TWEET_SEL) : null;
    if (!tweet) return null;
    const body = findBody(tweet);
    if (!body) return null;
    const box = body.getBoundingClientRect();
    if (x < box.left || x > box.right) return null;
    for (const p of measure(body)) {
      if (y >= p.top && y <= p.bottom) return { tweet, para: p };
    }
    return null;
  }

  /* ---------- 高亮：叠加层，不改推文 DOM ---------- */

  function drawHighlight(para) {
    clearHighlight();
    hl = document.createElement('div');
    hl.style.cssText = 'position:absolute;left:0;top:0;width:0;height:0;pointer-events:none;z-index:2147483646;';
    para.rects.forEach(r => {
      const d = document.createElement('div');
      d.style.cssText = 'position:absolute;left:' + (r.left + scrollX) + 'px;top:' + (r.top + scrollY) +
        'px;width:' + r.width + 'px;height:' + r.height +
        'px;background:rgba(29,155,240,.14);border-radius:4px;';
      hl.appendChild(d);
    });
    document.body.appendChild(hl);
  }

  function clearHighlight() {
    if (hl) {
      hl.remove();
      hl = null;
    }
  }

  /* ---------- 浮层（PRD 3.5，样式全部内联） ---------- */

  const TIP_BASE = 'position:fixed;z-index:2147483647;pointer-events:none;' +
    'background:#0f1419;color:#e7e9ea;border:1px solid rgba(255,255,255,.12);border-radius:12px;padding:12px 16px;' +
    'box-shadow:0 8px 24px rgba(0,0,0,.28);font-size:15px;line-height:1.6;' +
    'font-family:-apple-system,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;';
  const BODY_BASE = 'max-height:calc(100vh - 72px);overflow:hidden;white-space:pre-wrap;';
  const HINT_BASE = 'margin-top:8px;font-size:12px;color:rgba(231,233,234,.55);display:none;';

  function showTip(content, dim) {
    if (!tip) {
      tip = document.createElement('div');
      tip.style.cssText = TIP_BASE;
      tipBody = document.createElement('div');
      tipBody.style.cssText = BODY_BASE;
      tipHint = document.createElement('div');
      tipHint.style.cssText = HINT_BASE;
      tipHint.textContent = '内容较长，已截断';
      tip.appendChild(tipBody);
      tip.appendChild(tipHint);
      document.body.appendChild(tip);
    }
    tip.style.display = 'block';
    tipBody.style.color = dim ? 'rgba(231,233,234,.6)' : '#e7e9ea';
    tipBody.style.maxWidth = content.length > 150 ? '520px' : '340px';
    tipBody.textContent = content;
    tipHint.style.display = tipBody.scrollHeight > tipBody.clientHeight + 1 ? 'block' : 'none';

    const w = tip.offsetWidth;
    const h = tip.offsetHeight;
    let x = anchor.x + 16;
    let y = anchor.y + 20;
    if (x + w > innerWidth - 8) x = anchor.x - 16 - w;
    if (y + h > innerHeight - 8) y = anchor.y - 20 - h;
    tip.style.left = Math.max(8, x) + 'px';
    tip.style.top = Math.max(8, y) + 'px';
  }

  function hideTip() {
    if (tip) tip.style.display = 'none';
  }

  /* ---------- 状态机（PRD 3.3） ---------- */

  function leave() {
    clearTimeout(timer);
    timer = null;
    reqSeq++;
    if (pendingId) {
      chrome.runtime.sendMessage({ type: 'cancel', id: pendingId });
      pendingId = 0;
    }
    clearHighlight();
    hideTip();
  }

  function request(text) {
    const id = ++reqSeq;
    pendingId = id;
    showTip('翻译中…', true);
    chrome.runtime.sendMessage({ type: 'translate', id, text }, res => {
      if (chrome.runtime.lastError) {
        if (id === reqSeq) {
          pendingId = 0;
          showTip('翻译失败：扩展后台未响应', false);
        }
        return;
      }
      if (id !== reqSeq) return;
      pendingId = 0;
      if (res && res.ok) {
        cache.set(text, res.text);
        showTip(res.text, false);
      } else {
        showTip((res && res.error) || '翻译失败', false);
      }
    });
  }

  function handleMove(e) {
    const h = hit(e.clientX, e.clientY);
    const tweet = h ? h.tweet : null;
    const idx = h ? h.para.i : -1;
    if (tweet === curTweet && idx === curIdx) return;

    leave();
    curTweet = tweet;
    curIdx = idx;
    if (!h) return;

    /* 中文段落：含任一汉字即跳过，不高亮、不计时、不发请求 */
    if (CJK_RE.test(h.para.text)) return;

    anchor = { x: e.clientX, y: e.clientY };
    drawHighlight(h.para);

    const cached = cache.get(h.para.text);
    if (cached) {
      showTip(cached, false);
      return;
    }

    const text = h.para.text;
    timer = setTimeout(() => {
      timer = null;
      request(text);
    }, HOVER_MS);
  }

  function reset() {
    if (curTweet || timer) {
      leave();
      curTweet = null;
      curIdx = -1;
    }
  }

  document.addEventListener('mousemove', e => {
    lastEvt = e;
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      if (lastEvt) handleMove(lastEvt);
    });
  }, { passive: true });

  addEventListener('scroll', reset, { passive: true });
  document.addEventListener('mouseleave', reset);
})();
