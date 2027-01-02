// 生成「隐秘在场」片单（主表 + 候选取）
// 用法：node QTools-C/doc/curation/render.mjs
// 输出：
//   doc/curation/隐秘在场-片单.md / .html          主表（离线）
//   doc/curation/候选-片单.md / .html              候选取（离线）
//   public/curation/index.html                     站内主表 → /curation/
//   public/curation/candidates.html                站内候选取 → /curation/candidates.html
//
// 站内页默认是干净访客界面：不带编辑按钮、不加载 edit.css / edit.js，也不暴露站点地址输入框。
// 需要编辑时在 URL 后加 ?edit=1（例如 /curation/?edit=1），才动态挂载编辑样式与脚本。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..', '..');
const siteDir = path.join(root, 'QTools-C', 'public', 'curation');
const BASE = 'http://127.0.0.1';

const main = JSON.parse(fs.readFileSync(path.join(here, 'data.json'), 'utf8'));
const candPath = path.join(here, 'data.candidates.json');
const cand = fs.existsSync(candPath) ? JSON.parse(fs.readFileSync(candPath, 'utf8')) : { generated: '', groups: [] };

// 全量索引页（build-index.mjs 产出）的条数，用于页头入口；没生成过就藏入口
let fullTotal = 0;
try { fullTotal = JSON.parse(fs.readFileSync(path.join(siteDir, 'full-data.json'), 'utf8')).total || 0; } catch { }

const count = (d) => d.groups.reduce((s, g) => s + g.items.length, 0);
const kindsOf = (d) => [...new Set(d.groups.flatMap((g) => g.items).map((i) => i.k))];

// HTML 转义：片名/说明来自外部站，统一转义文本与属性
const esc = (v) => String(v == null ? '' : v)
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

// 类型 → 颜色类名（未登记的类型用中性灰）
const KIND_CLASS = { '实拍': 'live', 'ASMR': 'asmr', 'AI剧': 'ai', '综艺': 'show', '动画': 'anime', '混剪': 'mix' };
const kindSlug = (k) => KIND_CLASS[k] || 'other';

// ---------- markdown ----------
function buildMd(data, opt) {
  const md = [];
  md.push('# ' + opt.mdTitle);
  md.push('');
  md.push('> ' + opt.mdNote);
  md.push('> 生成：' + data.generated + ' · 未改库。');
  md.push('');
  md.push('| 组 | 条数 | 一句话 |');
  md.push('|---|---|---|');
  data.groups.forEach((g) => md.push('| ' + g.title + ' | ' + g.items.length + ' | ' + g.lead.split('。')[0] + ' |'));
  md.push('');
  data.groups.forEach((g, gi) => {
    md.push('## ' + (gi + 1) + '. ' + g.title + '（' + g.items.length + '）');
    md.push('');
    md.push(g.lead);
    md.push('');
    g.items.forEach((it) => {
      md.push('- [' + it.id + '](' + (it.u || BASE + '/mrds/post/' + it.id) + ') **' + it.n + '** — ' + it.w + (it.u ? '（源站）' : ''));
    });
    md.push('');
  });
  md.push(opt.mdFoot || '');
  md.push('');
  return md.join('\n');
}

fs.writeFileSync(path.join(here, '隐秘在场-片单.md'), buildMd(main, {
  mdTitle: '「隐秘在场」片单',
  mdNote: '口径：源站目录 `tool_web_post` 共 58,821 条（52,609 条有片），按标题正则初筛 972 条有片，人工复核后保留 ' + count(main) + ' 条；全部 `has_video=1`。站内条目链接格式 `' + BASE + '/mrds/post/{id}`，换成你平时访问的域名即可；带「（源站）」的是站外直链。',
  mdFoot: [
    '## 缺口（找不到的部分）',
    '',
    '- **盲女被偷偷喂东西**：主表里没有完全对得上的，只有 63211 一部沾边。',
    '- **恶作剧 / 整蛊型**：主表 12 条命中全是综艺整蛊，没有“她以为在正常吃饭，其实被安排了”这种。',
    '- 候选取里这两类各有 30 条自动分桶结果，还没人工筛：见 `候选-片单.md`。',
  ].join('\n'),
}), 'utf8');

fs.writeFileSync(path.join(here, '候选-片单.md'), buildMd(cand, {
  mdTitle: '「隐秘在场」候选取',
  mdNote: '这些是外部站检索命中的候选，按关键词自动分桶，**没有人工复核**；看中哪条把编号发我，我挪进主表。',
  mdFoot: '主表见 `隐秘在场-片单.md`。',
}), 'utf8');

// ---------- html ----------
function buildHtml(data, opt) {
  const total = count(data);
  const groups = data.groups;
  const kinds = kindsOf(data);
  const site = !!opt.site;
  const editable = site && !!opt.page;
  const smartBack = !!(opt.back && opt.back.smart);

  const back = opt.back
    ? `<a class="back" href="${esc(opt.back.href)}"${smartBack ? ' data-smart-back="1"' : ''} aria-label="返回${esc(opt.back.label)}" title="返回${esc(opt.back.label)}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg><span class="back-txt">${esc(opt.back.label)}</span></a>`
    : '';

  const links = opt.links || [];
  const linkHtml = (cls) => links.map((l) => `<a class="${cls}" href="${esc(l.href)}">${esc(l.label)}${l.badge != null ? ` <span class="link-num">${esc(Number(l.badge).toLocaleString('en-US'))}</span>` : ''}</a>`).join('');

  const kindButtons = [
    '<button type="button" class="chip on" data-k="" aria-pressed="true">全部</button>',
    ...kinds.map((k) => `<button type="button" class="chip k-${kindSlug(k)}" data-k="${esc(k)}" aria-pressed="false"><i class="dot" aria-hidden="true"></i>${esc(k)}</button>`),
  ].join('');

  const groupOptions = groups.map((g) => `<option value="${esc(g.key)}">${esc(g.title)}（${g.items.length}）</option>`).join('');

  const railHtml = [
    `<button type="button" class="grail on" data-g="" aria-pressed="true">全部 <span>${total}</span></button>`,
    ...groups.map((g) => `<button type="button" class="grail" data-g="${esc(g.key)}" aria-pressed="false">${esc(g.title)} <span>${g.items.length}</span></button>`),
  ].join('');

  const sectionsHtml = groups.map((g, gi) => {
    const itemsHtml = g.items.map((it) => {
      const isExt = !!it.u;
      const href = isExt
        ? it.u
        : (site ? '/mrds/post/' + encodeURIComponent(it.id) : BASE + '/mrds/post/' + encodeURIComponent(it.id));
      const targetAttrs = isExt ? ' target="_blank" rel="noopener noreferrer"' : '';
      const search = [it.n, it.w, it.id, it.k, g.title].join(' ').replace(/\s+/g, ' ').toLowerCase();
      const editAttrs = editable
        ? ` data-page="${esc(opt.page)}" data-gid="${esc(it.id)}" data-u="${esc(it.u || '')}" data-g="${esc(g.key)}" data-t="${esc(it.n)}"`
        : '';
      return `      <li class="item${editable ? ' has-acts' : ''}" data-k="${esc(it.k)}" data-s="${esc(search)}"${editAttrs}>
        <a class="hit" href="${esc(href)}"${targetAttrs}>
          <span class="hit-top">
            <span class="code">${esc(it.id)}</span>
            <span class="tag k-${kindSlug(it.k)}"><i class="dot" aria-hidden="true"></i>${esc(it.k)}</span>
            ${isExt ? '<span class="tag ext">源站 ↗</span>' : ''}
          </span>
          <span class="name">${esc(it.n)}</span>
          <span class="why">${esc(it.w)}</span>
        </a>
      </li>`;
    }).join('\n');
    return `  <section class="group" id="g-${esc(g.key)}" data-group="${esc(g.key)}">
    <header class="group-head">
      <div class="group-kicker">
        <span class="g-num">${String(gi + 1).padStart(2, '0')}</span>
        <h2>${esc(g.title)}</h2>
        <span class="cnt">${g.items.length} 条</span>
      </div>
      <p class="lead">${esc(g.lead)}</p>
    </header>
    <ul class="grid">
${itemsHtml}
    </ul>
  </section>`;
  }).join('\n');

  const mobileLinks = links.length ? `<div class="mobile-links">${linkHtml('mobile-link')}</div>` : '';

  const footLinks = [
    opt.back ? `<a href="${esc(opt.back.href)}"${smartBack ? ' data-smart-back="1"' : ''}>${esc(opt.back.label)}</a>` : '',
    ...links.map((l) => `<a href="${esc(l.href)}">${esc(l.label)}</a>`),
  ].filter(Boolean).join(' · ');

  const editExit = editable
    ? `<a class="edit-exit" id="editExit" href="${opt.page === 'cand' ? '/curation/candidates.html' : '/curation/'}">退出编辑</a>`
    : '';

  const headSub = opt.subLabel ? `<span class="h-sub">${esc(opt.subLabel)}</span>` : '';

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${esc(opt.title)}</title>
<meta name="theme-color" content="#f6f6f6">
<meta name="color-scheme" content="light dark">
<script>
(function () {
  'use strict';
  var THEME_KEY = 'curation.theme';
  var root = document.documentElement;
  var media = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  var nativeTheme = null;
  var HAS_NATIVE = !!(window.QToolsMrdsNative && typeof window.QToolsMrdsNative.getThemeState === 'function');
  if (HAS_NATIVE) {
    root.setAttribute('data-native-theme', '');
    try {
      var st = JSON.parse(window.QToolsMrdsNative.getThemeState());
      if (st && (st.theme === 'dark' || st.theme === 'light')) nativeTheme = st.theme;
    } catch (e) {}
  }
  function readPref() {
    if (HAS_NATIVE) return 'auto';
    try {
      var v = localStorage.getItem(THEME_KEY);
      return (v === 'light' || v === 'dark') ? v : 'auto';
    } catch (e) { return 'auto'; }
  }
  function resolveTheme() {
    if (HAS_NATIVE && (nativeTheme === 'light' || nativeTheme === 'dark')) return nativeTheme;
    var p = readPref();
    if (p === 'light' || p === 'dark') return p;
    return media && media.matches ? 'dark' : 'light';
  }
  function applyTheme() {
    var theme = resolveTheme();
    var pref = readPref();
    root.setAttribute('data-theme', theme);
    root.setAttribute('data-theme-pref', pref);
    root.classList.toggle('dark', theme === 'dark');
    root.style.colorScheme = theme;
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#090909' : '#f6f6f6');
    return theme;
  }
  window.__curationTheme = {
    pref: readPref,
    current: resolveTheme,
    apply: applyTheme,
    setPref: function (p) {
      try {
        if (p === 'auto') localStorage.removeItem(THEME_KEY);
        else localStorage.setItem(THEME_KEY, p);
      } catch (e) {}
      applyTheme();
    },
    cycle: function () {
      var p = readPref();
      var next;
      if (p === 'auto') next = resolveTheme() === 'dark' ? 'light' : 'dark';
      else if (p === 'light') next = 'dark';
      else next = 'auto';
      this.setPref(next);
      return next;
    }
  };
  applyTheme();
  window.__mrdsApplyNativeTheme = function (mode, theme) {
    if (theme === 'dark' || theme === 'light') {
      nativeTheme = theme;
      applyTheme();
    }
  };
  if (media) {
    var onScheme = function () { if (readPref() === 'auto') applyTheme(); };
    if (media.addEventListener) media.addEventListener('change', onScheme);
    else if (media.addListener) media.addListener(onScheme);
  }
  function applyInsets(raw) {
    if (!raw) return;
    if (typeof raw === 'string') {
      try { raw = JSON.parse(raw); } catch (e) { return; }
    }
    if (typeof raw !== 'object') return;
    var dpr = window.devicePixelRatio > 0 ? window.devicePixelRatio : 1;
    var style = document.documentElement.style;
    ['top', 'right', 'bottom', 'left'].forEach(function (k) {
      var n = Number(raw[k]);
      if (!isFinite(n) || n <= 0) n = 0;
      style.setProperty('--mrds-safe-' + k, Math.round((n / dpr) * 100) / 100 + 'px');
    });
  }
  window.__mrdsApplyNativeInsets = applyInsets;
  function pullInsets() {
    try {
      if (window.QToolsMrdsNative && typeof window.QToolsMrdsNative.getInsets === 'function') {
        applyInsets(window.QToolsMrdsNative.getInsets());
      }
    } catch (e) {}
  }
  pullInsets();
  document.addEventListener('DOMContentLoaded', pullInsets);
})();
</script>
<style>
  :root{
    /* QTools 每日大赛 v2 主题令牌（近单色） */
    --bg-page:#f6f6f6; --bg-card:#ffffff; --bg-subtle:#efefef; --bg-hover:#f2f2f2; --bg-elevated:#ffffff;
    --bg-deck:rgba(246,246,246,.92);
    --text-1:#111111; --text-2:#555555; --text-3:#6e6e6e;
    --border:#e4e4e4; --border-strong:#cccccc;
    --primary:#111111; --primary-hover:#000000; --on-primary:#ffffff; --primary-soft:#ededed;
    --focus:rgba(17,17,17,.22);
    --danger:#c53d38;
    --shadow-card:0 1px 2px rgba(0,0,0,.05);
    --shadow-hover:0 10px 28px rgba(0,0,0,.09);
    --shadow-pop:0 12px 32px rgba(0,0,0,.14);
    --k-live:#2f7fb8; --k-asmr:#b05a96; --k-ai:#7a4fd0; --k-show:#a66a12; --k-anime:#16897a; --k-mix:#6b7280; --k-other:#6b7280;
    --safe-t:var(--mrds-safe-top, env(safe-area-inset-top, 0px));
    --safe-r:var(--mrds-safe-right, env(safe-area-inset-right, 0px));
    --safe-b:var(--mrds-safe-bottom, env(safe-area-inset-bottom, 0px));
    --safe-l:var(--mrds-safe-left, env(safe-area-inset-left, 0px));
  }
  html[data-theme="dark"]{
    --bg-page:#090909; --bg-card:#111111; --bg-subtle:#191919; --bg-hover:#1e1e1e; --bg-elevated:#222222;
    --bg-deck:rgba(9,9,9,.9);
    --text-1:#f5f5f5; --text-2:#a0a0a0; --text-3:#828282;
    --border:#242424; --border-strong:#3a3a3a;
    --primary:#f5f5f5; --primary-hover:#ffffff; --on-primary:#0a0a0a; --primary-soft:rgba(255,255,255,.1);
    --focus:rgba(255,255,255,.25);
    --danger:#f77f79;
    --shadow-card:0 1px 2px rgba(0,0,0,.4);
    --shadow-hover:0 10px 28px rgba(0,0,0,.5);
    --shadow-pop:0 12px 32px rgba(0,0,0,.6);
    --k-live:#6bb6ea; --k-asmr:#d992bf; --k-ai:#b391f5; --k-show:#e6b450; --k-anime:#5bd6c0; --k-mix:#9aa4b2; --k-other:#9aa4b2;
  }
  *{box-sizing:border-box}
  [hidden]{display:none !important}
  .hide{display:none !important}
  .sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
  html{-webkit-text-size-adjust:100%;text-size-adjust:100%;background:var(--bg-page)}
  body{
    margin:0;background:var(--bg-page);color:var(--text-1);
    font:14px/1.6 "MiSans",-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Hiragino Sans GB","Microsoft YaHei",Arial,sans-serif;
    -webkit-font-smoothing:antialiased;overflow-x:hidden;
    transition:background-color .18s ease,color .18s ease;
  }
  button,input,select{font-family:inherit}
  button{-webkit-tap-highlight-color:transparent}
  a{-webkit-tap-highlight-color:transparent}
  svg{display:block}
  .acts{display:none}

  /* ---------- 吸顶工具栏 ---------- */
  .deck{
    position:sticky;top:0;z-index:40;
    padding-top:calc(8px + var(--safe-t));
    background:var(--bg-deck);
    -webkit-backdrop-filter:saturate(140%) blur(14px);backdrop-filter:saturate(140%) blur(14px);
    border-bottom:1px solid var(--border);
    transition:background-color .18s ease,border-color .18s ease;
  }
  .deck-inner{
    max-width:1160px;margin:0 auto;
    padding:0 max(12px,var(--safe-r)) 8px max(12px,var(--safe-l));
  }
  .bar{display:flex;align-items:center;gap:8px;min-height:36px;min-width:0}
  .back{
    display:inline-flex;align-items:center;gap:4px;flex:none;height:34px;padding:0 10px 0 8px;
    border-radius:999px;border:1px solid var(--border);background:var(--bg-card);
    color:var(--text-2);font-size:12.5px;line-height:1;text-decoration:none;white-space:nowrap;
    transition:color .15s,border-color .15s,background-color .15s;
  }
  .back svg{width:14px;height:14px;flex:none}
  .back:hover{color:var(--text-1);border-color:var(--border-strong)}
  .back:focus-visible{outline:none;box-shadow:0 0 0 3px var(--focus)}
  .brand{display:flex;align-items:center;gap:8px;flex:none;min-width:0}
  h1{margin:0;font-size:17px;font-weight:700;letter-spacing:.2px;line-height:1.2;white-space:nowrap}
  .h-sub{
    font-size:11px;line-height:1;color:var(--text-2);background:var(--bg-subtle);
    border:1px solid var(--border);border-radius:999px;padding:4px 8px;white-space:nowrap;
  }
  .meta-line{font-size:12px;color:var(--text-3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
  .searchbar{flex:1 1 220px;max-width:420px;min-width:0;margin-left:auto}
  .search{
    display:flex;align-items:center;gap:7px;height:36px;padding:0 9px 0 10px;
    border:1px solid var(--border);border-radius:12px;background:var(--bg-card);
    transition:border-color .15s,box-shadow .15s,background-color .15s;
  }
  .search:focus-within{border-color:var(--border-strong);box-shadow:0 0 0 3px var(--focus)}
  .search-ico{width:15px;height:15px;flex:none;color:var(--text-3)}
  #q{
    flex:1;min-width:0;width:100%;height:100%;border:0;outline:none;padding:0;margin:0;
    background:transparent;color:var(--text-1);font:inherit;font-size:13.5px;line-height:1.4;
    appearance:none;-webkit-appearance:none;
  }
  #q::placeholder{color:var(--text-3);opacity:1}
  #q::-webkit-search-decoration,#q::-webkit-search-cancel-button,#q::-webkit-search-results-button{display:none;-webkit-appearance:none}
  .q-clear{
    width:22px;height:22px;flex:none;display:inline-flex;align-items:center;justify-content:center;
    padding:0;border:0;border-radius:50%;background:var(--bg-subtle);color:var(--text-2);cursor:pointer;
  }
  .q-clear:hover{color:var(--text-1)}
  .q-clear svg{width:12px;height:12px}
  .kbd{
    flex:none;font:inherit;font-size:10.5px;line-height:1;color:var(--text-3);
    border:1px solid var(--border);border-bottom-width:2px;border-radius:5px;padding:2px 5px;background:var(--bg-subtle);
  }
  .head-links{display:flex;align-items:center;gap:2px;flex:none}
  .head-link{
    display:inline-flex;align-items:center;gap:4px;padding:6px 9px;border-radius:999px;
    color:var(--text-2);font-size:12.5px;line-height:1.2;text-decoration:none;white-space:nowrap;
    transition:color .15s,background-color .15s;
  }
  .head-link:hover{color:var(--text-1);background:var(--bg-hover)}
  .head-link:focus-visible{outline:none;box-shadow:0 0 0 3px var(--focus)}
  .link-num{font-size:11px;color:var(--text-3);font-variant-numeric:tabular-nums}
  .icon-btn{
    width:34px;height:34px;flex:none;display:inline-flex;align-items:center;justify-content:center;
    padding:0;border:1px solid var(--border);border-radius:50%;background:var(--bg-card);color:var(--text-2);
    cursor:pointer;transition:color .15s,border-color .15s,background-color .15s;
  }
  .icon-btn:hover{color:var(--text-1);border-color:var(--border-strong)}
  .icon-btn:focus-visible{outline:none;box-shadow:0 0 0 3px var(--focus)}
  .icon-btn svg{width:16px;height:16px}
  .theme-btn svg{display:none}
  html[data-theme-pref="auto"] .theme-btn .ico-auto{display:block}
  html[data-theme-pref="light"] .theme-btn .ico-light{display:block}
  html[data-theme-pref="dark"] .theme-btn .ico-dark{display:block}
  html[data-native-theme] .theme-btn{display:none}

  /* 筛选行 */
  .filterbar{display:flex;align-items:center;gap:8px;margin-top:7px;min-width:0}
  .kinds{
    display:flex;align-items:center;gap:6px;flex:1 1 auto;min-width:0;
    overflow-x:auto;scrollbar-width:none;-webkit-overflow-scrolling:touch;padding:1px 0;
  }
  .kinds::-webkit-scrollbar{display:none}
  .chip{
    flex:none;display:inline-flex;align-items:center;justify-content:center;gap:5px;
    height:32px;padding:0 11px;border-radius:999px;border:1px solid var(--border);
    background:transparent;color:var(--text-2);font-size:12.5px;line-height:1;white-space:nowrap;cursor:pointer;
    transition:color .15s,background-color .15s,border-color .15s;
  }
  .chip:hover{color:var(--text-1);border-color:var(--border-strong)}
  .chip:focus-visible{outline:none;box-shadow:0 0 0 3px var(--focus)}
  .chip.on{background:var(--primary);border-color:var(--primary);color:var(--on-primary);font-weight:600}
  .dot{width:6px;height:6px;border-radius:50%;flex:none;background:var(--k-mix);display:inline-block}
  .k-live .dot{background:var(--k-live)}
  .k-asmr .dot{background:var(--k-asmr)}
  .k-ai .dot{background:var(--k-ai)}
  .k-show .dot{background:var(--k-show)}
  .k-anime .dot{background:var(--k-anime)}
  .k-mix .dot{background:var(--k-mix)}
  .group-select{position:relative;flex:0 0 auto;display:flex;align-items:center}
  .group-select select{
    appearance:none;-webkit-appearance:none;height:32px;max-width:200px;padding:0 28px 0 11px;
    border:1px solid var(--border);border-radius:999px;background:var(--bg-card);color:var(--text-2);
    font:inherit;font-size:12.5px;line-height:1;cursor:pointer;outline:none;text-overflow:ellipsis;
    transition:border-color .15s,color .15s;
  }
  .group-select select:hover{border-color:var(--border-strong);color:var(--text-1)}
  .group-select select:focus-visible{border-color:var(--border-strong);box-shadow:0 0 0 3px var(--focus)}
  .group-select select.has-val{border-color:var(--primary);color:var(--text-1);font-weight:600}
  .group-select svg{position:absolute;right:9px;width:12px;height:12px;color:var(--text-3);pointer-events:none}

  /* ---------- 内容区 ---------- */
  main{
    max-width:1160px;margin:0 auto;
    padding:14px max(14px,var(--safe-r)) calc(44px + var(--safe-b)) max(14px,var(--safe-l));
  }
  .page-head{margin:0 0 8px}
  .lead{margin:0;color:var(--text-2);font-size:12.5px;line-height:1.65;max-width:78ch}
  .lead b{color:var(--text-1);font-weight:600}
  .mobile-links{display:none}
  .mobile-link{
    display:inline-flex;align-items:center;gap:4px;padding:6px 11px;border-radius:999px;
    border:1px solid var(--border);background:var(--bg-card);color:var(--text-2);
    font-size:12px;line-height:1.2;text-decoration:none;white-space:nowrap;
  }
  .mobile-link:active{background:var(--bg-hover)}
  .resultbar{display:flex;align-items:center;gap:10px;min-height:26px;margin:0 0 2px}
  @media (min-width:1101px){.resultbar.is-idle{display:none}}
  #resultText{font-size:12px;color:var(--text-3);font-variant-numeric:tabular-nums}
  .reset-btn{
    font:inherit;font-size:11.5px;line-height:1;padding:5px 10px;border-radius:999px;
    border:1px solid var(--border);background:var(--bg-card);color:var(--text-2);cursor:pointer;
  }
  .reset-btn:hover{color:var(--text-1);border-color:var(--border-strong)}
  .group-rail{
    display:flex;gap:6px;overflow-x:auto;scrollbar-width:none;-webkit-overflow-scrolling:touch;
    padding:2px 0 10px;margin:0 0 4px;
  }
  .group-rail::-webkit-scrollbar{display:none}
  .grail{
    flex:none;display:inline-flex;align-items:center;gap:5px;height:30px;padding:0 10px;
    border:1px solid var(--border);border-radius:999px;background:var(--bg-card);color:var(--text-2);
    font:inherit;font-size:12px;line-height:1;white-space:nowrap;cursor:pointer;
    transition:color .15s,background-color .15s,border-color .15s;
  }
  .grail span{font-size:10.5px;color:var(--text-3);font-variant-numeric:tabular-nums}
  .grail:hover{color:var(--text-1);border-color:var(--border-strong)}
  .grail:focus-visible{outline:none;box-shadow:0 0 0 3px var(--focus)}
  .grail.on{background:var(--primary);border-color:var(--primary);color:var(--on-primary);font-weight:600}
  .grail.on span{color:var(--on-primary);opacity:.65}

  .group{margin:0 0 28px;scroll-margin-top:120px}
  .group-head{margin:0 0 10px}
  .group-kicker{display:flex;align-items:center;gap:8px;min-width:0}
  .g-num{
    flex:none;font-size:10.5px;font-weight:700;line-height:1.35;letter-spacing:.4px;
    color:var(--text-3);border:1px solid var(--border);border-radius:6px;padding:1px 5px;
    background:var(--bg-subtle);font-variant-numeric:tabular-nums;
  }
  h2{margin:0;font-size:16px;font-weight:700;line-height:1.35;letter-spacing:.1px;min-width:0}
  .cnt{
    flex:none;margin-left:auto;font-size:11.5px;line-height:1.3;color:var(--text-3);
    background:var(--bg-subtle);border-radius:999px;padding:3px 9px;white-space:nowrap;font-variant-numeric:tabular-nums;
  }
  .group .lead{margin-top:5px}

  .grid{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:minmax(0,1fr);gap:8px}
  .item{
    position:relative;min-width:0;background:var(--bg-card);border:1px solid var(--border);
    border-radius:14px;box-shadow:var(--shadow-card);
    transition:border-color .15s,box-shadow .15s,background-color .15s,transform .15s;
  }
  .hit{
    display:flex;flex-direction:column;gap:6px;height:100%;padding:11px 13px 12px;
    color:inherit;text-decoration:none;cursor:pointer;border-radius:inherit;
  }
  .hit:focus-visible{outline:2px solid var(--primary);outline-offset:-2px}
  .hit-top{display:flex;align-items:center;gap:6px;flex-wrap:wrap;min-height:20px}
  .code{
    font-size:11px;line-height:1.4;font-weight:600;letter-spacing:.2px;color:var(--text-2);
    background:var(--bg-subtle);border:1px solid var(--border);border-radius:6px;padding:1px 6px;
    font-variant-numeric:tabular-nums;white-space:nowrap;
  }
  .tag{
    display:inline-flex;align-items:center;gap:4px;font-size:11px;line-height:1.4;color:var(--text-2);
    background:var(--bg-subtle);border:1px solid var(--border);border-radius:999px;padding:1px 7px;white-space:nowrap;
  }
  .tag .dot{width:5px;height:5px}
  .tag.ext{color:var(--text-3);border-style:dashed}
  .name{display:block;font-size:14px;font-weight:600;line-height:1.45;color:var(--text-1);word-break:break-word}
  .why{display:block;font-size:12.5px;line-height:1.55;color:var(--text-2);word-break:break-word}
  @media (hover:hover){
    .item:hover{border-color:var(--border-strong);box-shadow:var(--shadow-hover);transform:translateY(-1px)}
    .hit:hover .name{color:var(--primary-hover)}
  }

  /* 空态 */
  .empty{padding:54px 16px 58px;text-align:center;color:var(--text-2)}
  .empty svg{width:38px;height:38px;margin:0 auto 12px;color:var(--text-3)}
  .empty-title{margin:0 0 4px;font-size:15px;font-weight:600;color:var(--text-1)}
  .empty-desc{margin:0 0 16px;font-size:12.5px;color:var(--text-3)}
  .btn-primary{
    font:inherit;font-size:13px;font-weight:600;line-height:1;padding:10px 18px;border-radius:999px;
    border:1px solid var(--primary);background:var(--primary);color:var(--on-primary);cursor:pointer;
  }
  .btn-primary:active{opacity:.85}
  .btn-primary:focus-visible{outline:none;box-shadow:0 0 0 3px var(--focus)}

  /* 页脚 */
  .about{margin-top:34px;padding-top:14px;border-top:1px solid var(--border);color:var(--text-3);font-size:12px;line-height:1.7}
  .about-box{border:1px solid var(--border);background:var(--bg-card);border-radius:12px;overflow:hidden}
  .about-box summary{
    list-style:none;display:flex;align-items:center;gap:8px;padding:10px 12px;
    color:var(--text-2);font-size:12.5px;cursor:pointer;user-select:none;-webkit-user-select:none;
  }
  .about-box summary::-webkit-details-marker{display:none}
  .about-box summary::after{
    content:"";width:6px;height:6px;margin-left:auto;flex:none;
    border-right:1.5px solid currentColor;border-bottom:1.5px solid currentColor;
    transform:rotate(45deg);transition:transform .18s ease;
  }
  .about-box[open] summary::after{transform:rotate(-135deg)}
  .about-box summary:focus-visible{outline:none;box-shadow:0 0 0 3px var(--focus) inset}
  .about-body{padding:0 12px 12px;color:var(--text-2);font-size:12px;line-height:1.75;word-break:break-word}
  .about-body code{
    font-family:ui-monospace,SFMono-Regular,Consolas,"Liberation Mono",monospace;font-size:11px;
    color:var(--text-1);background:var(--bg-subtle);border-radius:4px;padding:1px 5px;
  }
  .foot-meta{display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px;margin-top:10px;font-size:11.5px;color:var(--text-3)}
  .foot-meta a{color:var(--text-2);text-decoration:none}
  .foot-meta a:hover{color:var(--text-1);text-decoration:underline}

  /* 编辑模式（?edit=1 才显示；按钮细节见 edit.css）
     注意不能放在 .deck 内：.deck 的 backdrop-filter 会成为 fixed 元素的包含块。 */
  .edit-exit{
    display:none;position:fixed;right:max(16px,var(--safe-r));bottom:calc(16px + var(--safe-b));
    z-index:60;align-items:center;height:34px;padding:0 13px;border-radius:999px;
    border:1px solid var(--primary);background:var(--primary);color:var(--on-primary);
    font-size:12px;font-weight:600;line-height:1;text-decoration:none;white-space:nowrap;
    box-shadow:var(--shadow-pop);
  }
  html.edit-on .edit-exit{display:inline-flex}

  /* ---------- 响应式 ---------- */
  @media (max-width:1100px){.meta-line{display:none}}
  @media (min-width:801px){
    main{padding-top:18px;padding-left:max(20px,var(--safe-l));padding-right:max(20px,var(--safe-r))}
    .grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
    .deck-inner{padding-left:max(20px,var(--safe-l));padding-right:max(20px,var(--safe-r))}
    .group{margin-bottom:30px}
  }
  @media (max-width:800px){
    .deck-inner{padding-bottom:8px}
    .bar{gap:6px;min-height:36px}
    .back{width:36px;height:36px;padding:0;justify-content:center;border-radius:50%}
    .back .back-txt{display:none}
    h1{font-size:16px}
    .h-sub{display:none}
    .head-links{display:none}
    .kbd{display:none}
    .searchbar{flex:1 1 auto;max-width:none;margin-left:2px}
    .search{height:36px;padding:0 8px 0 9px;gap:6px;border-radius:11px}
    #q{font-size:13px}
    .icon-btn{width:36px;height:36px}
    .filterbar{gap:6px;margin-top:6px}
    .kinds{-webkit-mask-image:linear-gradient(90deg,#000 calc(100% - 18px),transparent);mask-image:linear-gradient(90deg,#000 calc(100% - 18px),transparent)}
    .chip{height:33px;padding:0 10px;font-size:12px}
    .group-select select{height:33px;max-width:124px;padding:0 25px 0 10px;font-size:12px}
    .group-select svg{right:8px}
    .page-head{margin-bottom:6px}
    .lead{font-size:12.5px;line-height:1.6}
    .mobile-links{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
    .resultbar{margin-top:6px}
    .group-rail{padding-bottom:9px;margin-bottom:2px}
    .grail{height:32px;padding:0 11px;font-size:12px}
    .group{margin-bottom:24px;scroll-margin-top:140px}
    .group-head{margin-bottom:8px}
    .group-kicker{gap:7px}
    h2{font-size:15px}
    .cnt{padding:2px 8px;font-size:11px}
    .group .lead{font-size:12px;line-height:1.55;margin-top:4px}
    .grid{gap:7px}
    .item{border-radius:13px}
    .hit{padding:10px 12px 11px;gap:5px}
    .name{font-size:14px;line-height:1.42}
    .why{font-size:12px;line-height:1.52}
    .about{margin-top:26px}
  }
  @media (max-width:360px){
    h1{font-size:15px}
    .bar{gap:4px}
    .searchbar{margin-left:0}
    .group-select select{max-width:104px}
  }
  @media (prefers-reduced-motion:reduce){
    *,*::before,*::after{transition:none !important;animation:none !important;scroll-behavior:auto !important}
  }
</style>
</head>
<body>
<header class="deck" id="deck">
  <div class="deck-inner">
    <div class="bar">
      ${back}
      <div class="brand">
        <h1>${esc(opt.heading)}</h1>
        ${headSub}
      </div>
      <span class="meta-line">${total} 条 · ${groups.length} 组 · ${esc(opt.metaTail)} · ${esc(opt.dateLabel || '更新于')} ${esc(data.generated)}</span>
      <div class="searchbar">
        <label class="search" for="q">
          <svg class="search-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.2 4.2"/></svg>
          <input id="q" type="search" inputmode="search" enterkeyhint="search" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="搜片名 / 编号 / 关键词" aria-label="搜索片单">
          <button type="button" id="qClear" class="q-clear" aria-label="清空搜索" hidden><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
          <kbd class="kbd" aria-hidden="true">/</kbd>
        </label>
      </div>
      <div class="head-links">${linkHtml('head-link')}</div>
      <button type="button" id="themeBtn" class="icon-btn theme-btn" aria-label="切换主题" title="切换主题">
        <svg class="ico-auto" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor" stroke="none"/></svg>
        <svg class="ico-light" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6L6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4L6 18M18 6l1.4-1.4"/></svg>
        <svg class="ico-dark" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 15.2A8.5 8.5 0 0 1 8.8 4 8.5 8.5 0 1 0 20 15.2z"/></svg>
      </button>
    </div>
    <div class="filterbar">
      <div class="kinds" role="group" aria-label="按类型筛选">${kindButtons}</div>
      <label class="group-select">
        <span class="sr-only">按分组筛选</span>
        <select id="groupSel" aria-label="按分组筛选">
          <option value="">全部分组</option>
          ${groupOptions}
        </select>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>
      </label>
    </div>
  </div>
</header>
${editExit}
<main id="list">
  <section class="page-head">
    <p class="lead">${opt.lead}</p>
    ${mobileLinks}
  </section>
  <div class="resultbar is-idle" id="resultbar">
    <span id="resultText">${total} 条 · ${groups.length} 组 · ${esc(opt.metaTail)} · ${esc(opt.dateLabel || '更新于')} ${esc(data.generated)}</span>
    <button type="button" class="reset-btn" id="resetBtn" hidden>清除筛选</button>
  </div>
  <nav class="group-rail" id="groupRail" aria-label="分组">${railHtml}</nav>
  <div id="results">
    <div class="empty" id="empty" hidden>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M16.5 16.5L21 21M8.5 8.5l5 5M13.5 8.5l-5 5"/></svg>
      <p class="empty-title">没有匹配的条目</p>
      <p class="empty-desc">换个关键词，或清除筛选看看全部片单。</p>
      <button type="button" class="btn-primary" id="emptyReset">清除全部筛选</button>
    </div>
    <div id="sections">
${sectionsHtml}
    </div>
  </div>
  <footer class="about">
    <details class="about-box">
      <summary>片单口径与缺口</summary>
      <div class="about-body">${opt.foot}</div>
    </details>
    <div class="foot-meta">
      <span>生成于 ${esc(data.generated)}</span>
      ${footLinks ? `<span>·</span>${footLinks}` : ''}
    </div>
  </footer>
</main>
<script>
(function () {
  'use strict';
  var TOTAL = ${total};
  var GROUPS = ${groups.length};
  var META_TAIL = ${JSON.stringify(opt.metaTail)};
  var DATE_LABEL = ${JSON.stringify(opt.dateLabel || '更新于')};
  var GENERATED = ${JSON.stringify(data.generated)};
  var EDITABLE = ${editable ? 'true' : 'false'};
  var SMART_BACK = ${smartBack ? 'true' : 'false'};

  // 从每日大赛列表点进本页时（同窗口返回），优先 history.back() 复用原列表页，
  // 避免整页重载先闪一帧；直接打开/新标签/来自其他页面则仍走 href 兜底。
  var cameFromMrds = false;
  if (SMART_BACK && window.history && window.history.length > 1) {
    try {
      if (document.referrer) {
        var refUrl = new URL(document.referrer);
        if (refUrl.origin === location.origin && (refUrl.pathname === '/mrds' || refUrl.pathname === '/mrds/')) cameFromMrds = true;
      }
      if (!cameFromMrds && window.sessionStorage && sessionStorage.getItem('ms.curation.fromMrds') === '1') cameFromMrds = true;
    } catch (e) {}
  }
  if (SMART_BACK) {
    try { if (window.sessionStorage) sessionStorage.removeItem('ms.curation.fromMrds'); } catch (e) {}
  }
  if (cameFromMrds) {
    Array.prototype.forEach.call(document.querySelectorAll('a[data-smart-back]'), function (link) {
      link.addEventListener('click', function (ev) {
        if (ev.defaultPrevented || ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
        ev.preventDefault();
        var fallback = link.getAttribute('href') || '/mrds';
        var left = false;
        window.addEventListener('pagehide', function () { left = true; }, { once: true });
        history.back();
        window.setTimeout(function () {
          if (!left && !document.hidden) location.href = fallback;
        }, 400);
      });
    });
  }

  var q = document.getElementById('q');
  var qClear = document.getElementById('qClear');
  var groupSel = document.getElementById('groupSel');
  var resetBtn = document.getElementById('resetBtn');
  var emptyReset = document.getElementById('emptyReset');
  var resultText = document.getElementById('resultText');
  var resultbar = document.getElementById('resultbar');
  var empty = document.getElementById('empty');
  var results = document.getElementById('results');
  var sectionsWrap = document.getElementById('sections');
  var deck = document.getElementById('deck');
  var sections = Array.prototype.slice.call(document.querySelectorAll('#sections .group'));
  var kindButtons = Array.prototype.slice.call(document.querySelectorAll('.kinds .chip'));
  var allKindBtn = document.querySelector('.kinds .chip[data-k=""]');
  var grails = Array.prototype.slice.call(document.querySelectorAll('.grail'));

  var validKinds = {};
  kindButtons.forEach(function (b) { if (b.dataset.k) validKinds[b.dataset.k] = true; });
  var validGroups = {};
  sections.forEach(function (s) { validGroups[s.dataset.group] = true; });

  var params = new URLSearchParams(location.search);
  var state = { k: '', g: '' };
  var initialK = params.get('k') || '';
  var initialG = params.get('g') || '';
  if (validKinds[initialK]) state.k = initialK;
  if (validGroups[initialG]) state.g = initialG;
  q.value = params.get('q') || '';

  function syncControls() {
    kindButtons.forEach(function (b) {
      var on = (b.dataset.k || '') === state.k;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    groupSel.value = state.g;
    groupSel.classList.toggle('has-val', !!state.g);
    grails.forEach(function (b) {
      var on = (b.dataset.g || '') === state.g;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    qClear.hidden = !q.value;
  }

  function syncURL() {
    if (location.protocol === 'file:') return;
    try {
      var u = new URL(location.href);
      var v = q.value.trim();
      if (v) u.searchParams.set('q', v); else u.searchParams.delete('q');
      if (state.k) u.searchParams.set('k', state.k); else u.searchParams.delete('k');
      if (state.g) u.searchParams.set('g', state.g); else u.searchParams.delete('g');
      history.replaceState(null, '', u.pathname + (u.search ? u.search : '') + (u.hash || ''));
    } catch (e) {}
  }

  function revealListStart() {
    if (!results || !deck) return;
    var top = results.getBoundingClientRect().top + window.pageYOffset - deck.getBoundingClientRect().height - 10;
    if (top < 0) top = 0;
    if (window.pageYOffset > top + 4) window.scrollTo(0, top);
  }

  function applyFilter(opts) {
    opts = opts || {};
    var term = q.value.trim().toLowerCase();
    var shown = 0;
    sections.forEach(function (sec) {
      var groupOk = !state.g || sec.dataset.group === state.g;
      var items = sec.querySelectorAll('li.item');
      var n = 0;
      Array.prototype.forEach.call(items, function (li) {
        var hit = groupOk && (!term || (li.dataset.s || '').indexOf(term) !== -1) && (!state.k || li.dataset.k === state.k);
        li.classList.toggle('hide', !hit);
        if (hit) n++;
      });
      sec.classList.toggle('hide', !groupOk || n === 0);
      var cnt = sec.querySelector('.cnt');
      if (cnt) cnt.textContent = (term || state.k) ? (n + ' / ' + items.length + ' 条') : (items.length + ' 条');
      shown += n;
    });
    var filtered = !!(term || state.k || state.g);
    if (filtered) resultText.textContent = '找到 ' + shown + ' 条 / 共 ' + TOTAL + ' 条';
    else resultText.textContent = TOTAL + ' 条 · ' + GROUPS + ' 组 · ' + META_TAIL + ' · ' + DATE_LABEL + ' ' + GENERATED;
    resetBtn.hidden = !filtered;
    resultbar.classList.toggle('is-idle', !filtered);
    empty.hidden = shown !== 0;
    sectionsWrap.style.display = shown === 0 ? 'none' : '';
    syncControls();
    syncURL();
    if (opts.scroll) revealListStart();
  }

  function resetAll() {
    q.value = '';
    state.k = '';
    state.g = '';
    applyFilter({ scroll: true });
  }

  var composing = false;
  q.addEventListener('compositionstart', function () { composing = true; });
  q.addEventListener('compositionend', function () { composing = false; applyFilter({ scroll: true }); });
  q.addEventListener('input', function () {
    qClear.hidden = !q.value;
    if (composing) return;
    applyFilter({ scroll: true });
  });
  q.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    if (q.value) {
      q.value = '';
      applyFilter({ scroll: true });
    } else {
      q.blur();
    }
  });
  qClear.addEventListener('click', function () {
    q.value = '';
    q.focus();
    applyFilter({ scroll: true });
  });

  kindButtons.forEach(function (b) {
    b.addEventListener('click', function () {
      var k = b.dataset.k || '';
      state.k = (state.k === k) ? '' : k;
      applyFilter({ scroll: true });
    });
  });
  groupSel.addEventListener('change', function () {
    state.g = groupSel.value;
    applyFilter({ scroll: true });
  });
  grails.forEach(function (b) {
    b.addEventListener('click', function () {
      state.g = b.dataset.g || '';
      applyFilter({ scroll: true });
    });
  });
  resetBtn.addEventListener('click', resetAll);
  emptyReset.addEventListener('click', resetAll);

  document.addEventListener('keydown', function (e) {
    if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
    var el = document.activeElement;
    var tag = el && el.tagName ? el.tagName.toLowerCase() : '';
    if (tag === 'input' || tag === 'textarea' || tag === 'select' || (el && el.isContentEditable)) return;
    e.preventDefault();
    q.focus();
    q.select();
  });

  var themeApi = window.__curationTheme;
  var themeBtn = document.getElementById('themeBtn');
  if (themeBtn && themeApi) {
    var themeLabels = { auto: '跟随系统', light: '浅色', dark: '深色' };
    var syncThemeBtn = function () {
      var pref = themeApi.pref();
      var label = themeLabels[pref] || themeLabels.auto;
      themeBtn.title = '主题：' + label + '（点击切换）';
      themeBtn.setAttribute('aria-label', '切换主题，当前' + label);
    };
    themeBtn.addEventListener('click', function () {
      themeApi.cycle();
      syncThemeBtn();
    });
    syncThemeBtn();
  }

  if (EDITABLE && params.get('edit') === '1') {
    document.documentElement.classList.add('edit-on');
    Array.prototype.forEach.call(document.querySelectorAll('li.has-acts[data-page]'), function (li) {
      var acts = document.createElement('span');
      acts.className = 'acts';
      var editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'act';
      editBtn.dataset.act = 'edit';
      editBtn.title = '改分类或归属';
      editBtn.textContent = '改';
      var removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'act';
      removeBtn.dataset.act = 'remove';
      removeBtn.title = '移出到全量索引的已移出';
      removeBtn.textContent = '移出';
      acts.appendChild(editBtn);
      acts.appendChild(removeBtn);
      li.appendChild(acts);
    });
    var editCss = document.createElement('link');
    editCss.rel = 'stylesheet';
    editCss.href = 'edit.css';
    document.head.appendChild(editCss);
    var editJs = document.createElement('script');
    editJs.src = 'edit.js';
    editJs.async = false;
    document.body.appendChild(editJs);
    var editExit = document.getElementById('editExit');
    if (editExit) {
      var eu = new URL(location.href);
      eu.searchParams.delete('edit');
      editExit.href = eu.pathname + (eu.search ? eu.search : '') + (eu.hash || '');
    }
  }

  applyFilter({ scroll: false });
})();
</script>
</body>
</html>
`;
}

const candTotal = count(cand);

const FOOT_MAIN = '口径：源站目录 <code>tool_web_post</code> 共 58,821 条，标题正则初筛 972 条后人工复核，全部 <code>has_video=1</code>。站内条目跳 <code>/mrds/post/{id}</code>，只有源站链接的条目跳源站。<br>缺口：盲女被偷喂（仅 63211 沾边）、温柔恶作剧（12 条全是整蛊综艺）、墙头有杏第7集（354291 无片源）。';
const FOOT_CAND = '这些是外部站检索命中的候选，按关键词自动分桶，<b>没有人工复核</b>——里面会有“眼罩当盲人”“综艺整蛊”这类噪声。看中哪条再挪进主片单。';

const mainSite = buildHtml(main, {
  site: true,
  title: '隐秘在场 · 片单',
  heading: '隐秘在场',
  subLabel: '片单',
  metaTail: '全部有片',
  dateLabel: '更新于',
  page: 'main',
  lead: '按情境整理的专题片单：隔墙、墙洞、桌下、夫前、电话里、不知情……整行可点，站内条目进详情页，只有源站链接的条目跳源站。',
  back: { href: '/mrds', label: '每日大赛', smart: true },
  links: [
    ...(candTotal ? [{ href: '/curation/candidates.html', label: '候选取', badge: candTotal }] : []),
    ...(fullTotal ? [{ href: '/curation/full.html', label: '全量索引', badge: fullTotal }] : []),
  ],
  foot: FOOT_MAIN,
});

const candSite = buildHtml(cand, {
  site: true,
  title: '隐秘在场 · 候选取',
  heading: '隐秘在场',
  subLabel: '候选取',
  metaTail: '未人工复核',
  dateLabel: '生成于',
  page: 'cand',
  lead: '外部站检索命中的候选，按关键词自动分桶，<b>未人工复核</b>——里面会有“眼罩当盲人”“综艺整蛊”这类噪声。看中哪条再挪进主片单。',
  back: { href: '/mrds', label: '每日大赛', smart: true },
  links: [
    { href: '/curation/', label: '片单', badge: count(main) },
    ...(fullTotal ? [{ href: '/curation/full.html', label: '全量索引', badge: fullTotal }] : []),
  ],
  foot: FOOT_CAND,
});

fs.writeFileSync(path.join(here, '隐秘在场-片单.html'), buildHtml(main, {
  site: false,
  title: '隐秘在场 · 片单',
  heading: '隐秘在场',
  subLabel: '片单',
  metaTail: '全部有片',
  dateLabel: '更新于',
  lead: '按情境整理的专题片单：隔墙、墙洞、桌下、夫前、电话里、不知情……站内条目跳详情页，只有源站链接的条目跳源站。',
  links: [],
  foot: FOOT_MAIN,
}), 'utf8');

fs.writeFileSync(path.join(here, '候选-片单.html'), buildHtml(cand, {
  site: false,
  title: '隐秘在场 · 候选取',
  heading: '隐秘在场',
  subLabel: '候选取',
  metaTail: '未人工复核',
  dateLabel: '生成于',
  lead: '外部站检索命中的候选，按关键词自动分桶，<b>未人工复核</b>——里面会有“眼罩当盲人”“综艺整蛊”这类噪声。看中哪条再挪进主片单。',
  links: [],
  foot: FOOT_CAND,
}), 'utf8');

fs.mkdirSync(siteDir, { recursive: true });
fs.writeFileSync(path.join(siteDir, 'index.html'), mainSite, 'utf8');
fs.writeFileSync(path.join(siteDir, 'candidates.html'), candSite, 'utf8');

console.log('md    ' + fs.statSync(path.join(here, '隐秘在场-片单.md')).size + ' / ' + fs.statSync(path.join(here, '候选-片单.md')).size + ' bytes');
console.log('html  ' + fs.statSync(path.join(here, '隐秘在场-片单.html')).size + ' / ' + fs.statSync(path.join(here, '候选-片单.html')).size + ' bytes');
console.log('site  ' + fs.statSync(path.join(siteDir, 'index.html')).size + ' / ' + fs.statSync(path.join(siteDir, 'candidates.html')).size + ' bytes');
console.log('items ' + count(main) + ' / ' + count(cand));
