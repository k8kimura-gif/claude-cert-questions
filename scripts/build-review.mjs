// 試験直前の要点まとめ(docs/review/<資格>.html)を生成する。
// 材料は topics/<資格>.json(公式資料の概要)、questions/<資格>/*.json、data/progress.json(学習記録)。
// 使い方: node scripts/build-review.mjs [資格 ...]   (省略時は associate developer)
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const readJson = (p) => JSON.parse(readFileSync(join(root, p), 'utf8'));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const pct = (a, b) => (b ? Math.round((a / b) * 100) : null);

const certs = process.argv.slice(2).length ? process.argv.slice(2) : ['associate', 'developer'];
const progressAll = existsSync(join(root, 'data/progress.json')) ? readJson('data/progress.json') : null;

for (const cert of certs) build(cert);

function build(cert) {
  const exam = readJson(`exams/${cert}.json`);
  const topics = readJson(`topics/${cert}.json`);
  const topicById = new Map(topics.map((t) => [t.id, t]));
  const qs = readdirSync(join(root, 'questions', cert)).filter((f) => f.endsWith('.json')).sort()
    .flatMap((f) => readJson(`questions/${cert}/${f}`));
  const prog = progressAll?.progress?.[cert] ?? { answers: {}, log: [] };
  const answers = prog.answers ?? {};
  const summary = progressAll?.summary?.certs?.[cert];
  const domStat = new Map((summary?.domains ?? []).map((d) => [d.id, d]));
  const lastMock = prog.lastMock ?? null;

  // 問題ごとの記録: 誤答回数、思い込み(確信ありで不正解)回数、最新の状態
  const logBy = new Map();
  for (const x of prog.log ?? []) {
    const r = logBy.get(x.q) ?? { wrong: 0, sureNg: 0, unsureOk: 0 };
    if (!x.ok) r.wrong++;
    if (!x.ok && x.c === 1) r.sureNg++;
    if (x.ok && x.c === 0) r.unsureOk++;
    logBy.set(x.q, r);
  }
  const qState = (q) => {
    const a = answers[q.id];
    if (!a) return null;
    const l = logBy.get(q.id) ?? { wrong: 0, sureNg: 0, unsureOk: 0 };
    const wrong = Math.max(l.wrong, a.n - a.correct);
    const state = a.ok === 0 ? 'ng' : a.c === 0 ? 'shaky' : wrong > 0 ? 'fixed' : 'ok';
    return { n: a.n, wrong, sureNg: l.sureNg, unsureOk: l.unsureOk, state, last: a.last };
  };

  // トピックごとの集計と、主な出題分野(参照する問題が最も多い分野)
  const tStat = new Map();
  for (const q of qs) {
    const st = qState(q);
    for (const tid of q.topics ?? []) {
      const s = tStat.get(tid) ?? { qs: [], domains: new Map(), wrong: 0, sureNg: 0, ng: 0, shaky: 0, fixed: 0, seen: 0 };
      s.qs.push({ q, st });
      s.domains.set(q.domain, (s.domains.get(q.domain) ?? 0) + 1);
      if (st) {
        s.seen++; s.wrong += st.wrong; s.sureNg += st.sureNg;
        if (st.state === 'ng') s.ng++; else if (st.state === 'shaky') s.shaky++; else if (st.state === 'fixed') s.fixed++;
      }
      tStat.set(tid, s);
    }
  }
  const domOrder = exam.domains.map((d) => d.id);
  for (const s of tStat.values()) {
    s.primary = [...s.domains.entries()].sort((a, b) => b[1] - a[1] || domOrder.indexOf(a[0]) - domOrder.indexOf(b[0]))[0][0];
    s.level = s.ng ? 'ng' : s.shaky ? 'shaky' : s.wrong ? 'fixed' : s.seen ? 'ok' : 'none';
    s.score = s.ng * 10 + s.shaky * 5 + s.sureNg * 3 + s.wrong * 2;
  }
  const domName = new Map(exam.domains.map((d) => [d.id, d.ja]));
  const levelLabel = { ng: '要復習', shaky: '迷いあり', fixed: '過去に誤答', ok: '', none: '' };
  const badge = (lv) => (levelLabel[lv] ? `<span class="badge ${lv}">${levelLabel[lv]}</span>` : '');

  const sortedDomains = [...exam.domains].sort((a, b) => b.weight - a.weight);
  const topicsOf = (did) => [...tStat.entries()].filter(([, s]) => s.primary === did)
    .sort((a, b) => b[1].score - a[1].score || b[1].qs.length - a[1].qs.length).map(([id, s]) => ({ id, s, t: topicById.get(id) }))
    .filter((x) => x.t);

  // 弱点トップ
  const weakList = [...tStat.entries()].filter(([id, s]) => s.score > 0 && topicById.has(id))
    .sort((a, b) => b[1].score - a[1].score).slice(0, 15);

  const missedHtml = (s) => {
    const items = s.qs.filter((x) => x.st && x.st.state !== 'ok').sort((a, b) => ['ng', 'shaky', 'fixed'].indexOf(a.st.state) - ['ng', 'shaky', 'fixed'].indexOf(b.st.state));
    if (!items.length) return '';
    return `<details class="missed"><summary>間違えた・迷った問題 ${items.length} 問</summary>${items.map(({ q, st }) => {
      const ans = q.choices.filter((c) => q.answer.includes(c.id));
      const st2 = { ng: '最新の回答が不正解', shaky: '最新の回答は迷って正解', fixed: '過去に不正解(最新は確信ありで正解)' }[st.state];
      return `<div class="q"><div class="qmeta">${esc(q.id)} ・ ${st2} ・ 回答 ${st.n} 回、不正解 ${st.wrong} 回${st.sureNg ? `(うち思い込み ${st.sureNg} 回)` : ''}</div>
<p class="stem">${esc(q.stem)}</p>
<p class="ans"><b>正解:</b> ${ans.map((c) => `${esc(c.id)}. ${esc(c.text)}`).join(' / ')}</p>
<details class="exp"><summary>解説</summary><div>${esc(q.explanation).replace(/\n/g, '<br>')}</div></details></div>`;
    }).join('')}</details>`;
  };

  const topicCard = ({ id, s, t }) => {
    const others = [...s.domains.keys()].filter((d) => d !== s.primary).map((d) => domName.get(d));
    const stat = s.seen ? `関連 ${s.qs.length} 問(回答済み ${s.seen})${s.wrong ? ` ・ 不正解 ${s.wrong} 回` : ''}${s.sureNg ? ` ・ 思い込み ${s.sureNg} 回` : ''}` : `関連 ${s.qs.length} 問(未回答)`;
    return `<article class="topic lv-${s.level}" id="t-${esc(id)}" data-weak="${s.score > 0 ? 1 : 0}">
<header><h3>${esc(t.title)}</h3>${badge(s.level)}</header>
<div class="tmeta">${stat}${others.length ? ` ・ 他の分野でも出題: ${others.map(esc).join('、')}` : ''}</div>
<ul class="points">${(t.points ?? []).map((p) => `<li>${esc(p)}</li>`).join('')}</ul>
<details class="sum"><summary>概要</summary><p>${esc(t.summary)}</p></details>
${missedHtml(s)}
<div class="src">${(t.sources ?? []).map((x) => `<a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.title || x.url)}</a>`).join(' ・ ')}${t.checked ? ` <span class="checked">確認日 ${esc(t.checked)}</span>` : ''}</div>
</article>`;
  };

  const domRows = sortedDomains.map((d) => {
    const ds = domStat.get(d.id);
    const mk = lastMock?.byDomain?.[d.id];
    const list = topicsOf(d.id);
    const weakN = list.filter((x) => x.s.level === 'ng' || x.s.level === 'shaky').length;
    const acc = ds?.accuracyPercent;
    return `<tr><td><a href="#d-${d.id}">${esc(d.ja)}</a></td><td class="num">${d.weight}%</td><td class="num">${d.mockCount}</td>
<td class="num ${acc != null && acc < 85 ? 'low' : ''}">${acc != null ? `${acc}%` : '—'}</td>
<td class="num">${mk ? `${mk.ok}/${mk.n}` : '—'}</td><td class="num">${weakN || ''}</td></tr>`;
  }).join('');

  const domSections = sortedDomains.map((d) => {
    const ds = domStat.get(d.id);
    const list = topicsOf(d.id);
    return `<section class="domain" id="d-${d.id}">
<h2>${esc(d.ja)} <small>${esc(d.name)}</small></h2>
<div class="dmeta">配点 ${d.weight}% ・ 模試 ${d.mockCount} 問${ds ? ` ・ あなたの正答率 ${ds.accuracyPercent}%(${ds.correct}/${ds.answered})${ds.sureNg ? ` ・ 思い込み ${ds.sureNg} 回` : ''}${ds.unsureOk ? ` ・ 迷って正解 ${ds.unsureOk} 回` : ''}` : ''}</div>
${list.map(topicCard).join('\n')}
</section>`;
  }).join('\n');

  const countLv = (lv) => [...tStat.entries()].filter(([id, s]) => topicById.has(id) && s.level === lv).length;
  const totalWeak = [...tStat.entries()].filter(([id, s]) => s.score > 0 && topicById.has(id)).length;
  const mockLine = lastMock ? `直近の模試(${esc(lastMock.date)}): ${lastMock.correct}/${lastMock.total}(${pct(lastMock.correct, lastMock.total)}%)` : '';

  const html = `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(exam.code)} 直前まとめ</title>
<style>
:root{--bg:#fafaf8;--fg:#1f1f1d;--muted:#6b6a65;--card:#fff;--line:#e4e2dc;--accent:#b4532a;--ng:#c0392b;--ngbg:#fdecea;--shaky:#a66300;--shakybg:#fff4e0;--fixed:#3d6a99;--fixedbg:#e8f0f9;--link:#1f5fa8}
@media (prefers-color-scheme: dark){:root:not([data-theme="light"]){--bg:#1b1b1a;--fg:#ecebe7;--muted:#a3a19a;--card:#252523;--line:#3a3936;--accent:#e08a5f;--ng:#ff8a7a;--ngbg:#3a2220;--shaky:#f0b45a;--shakybg:#3a2e1a;--fixed:#8fb6e3;--fixedbg:#1f2a38;--link:#8fb6e3}}
:root[data-theme="dark"]{--bg:#1b1b1a;--fg:#ecebe7;--muted:#a3a19a;--card:#252523;--line:#3a3936;--accent:#e08a5f;--ng:#ff8a7a;--ngbg:#3a2220;--shaky:#f0b45a;--shakybg:#3a2e1a;--fixed:#8fb6e3;--fixedbg:#1f2a38;--link:#8fb6e3}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--fg);font:15px/1.7 -apple-system,BlinkMacSystemFont,"Hiragino Sans","Noto Sans JP",sans-serif}
main{max-width:860px;margin:0 auto;padding:16px}
h1{font-size:1.5rem;margin:.5rem 0}
h2{font-size:1.2rem;margin:2rem 0 .2rem;padding-top:.5rem;border-top:2px solid var(--accent)}
h2 small{font-weight:normal;color:var(--muted);font-size:.8rem}
h3{font-size:1rem;margin:0}
a{color:var(--link)}
.muted,.dmeta,.tmeta,.qmeta{color:var(--muted);font-size:.85rem}
.note{font-size:.85rem;color:var(--muted);border-left:3px solid var(--line);padding-left:.7rem}
.legend span{margin-right:.4rem}
.table-wrap{overflow-x:auto}
table{border-collapse:collapse;width:100%;font-size:.9rem}
th,td{border-bottom:1px solid var(--line);padding:.35rem .4rem;text-align:left}
td:first-child{min-width:9.5em}
td.num,th.num{text-align:right;white-space:nowrap}
td.low{color:var(--ng);font-weight:bold}
.weak{display:flex;flex-wrap:wrap;gap:.4rem;padding:0;list-style:none}
.weak a{display:inline-block;padding:.15rem .55rem;border-radius:999px;text-decoration:none;font-size:.85rem}
.bar{position:sticky;top:0;z-index:2;background:var(--bg);padding:.5rem 0;border-bottom:1px solid var(--line);display:flex;gap:.5rem;align-items:center;flex-wrap:wrap}
.bar button{font:inherit;font-size:.85rem;padding:.25rem .7rem;border:1px solid var(--line);border-radius:6px;background:var(--card);color:var(--fg);cursor:pointer}
.bar button[aria-pressed="true"]{background:var(--accent);color:#fff;border-color:var(--accent)}
.bar select{font:inherit;font-size:.85rem;max-width:100%;background:var(--card);color:var(--fg);border:1px solid var(--line);border-radius:6px;padding:.25rem}
.topic{background:var(--card);border:1px solid var(--line);border-left-width:5px;border-radius:8px;padding:.8rem 1rem;margin:.8rem 0}
.topic header{display:flex;gap:.5rem;align-items:center;flex-wrap:wrap}
.lv-ng{border-left-color:var(--ng)}.lv-shaky{border-left-color:var(--shaky)}.lv-fixed{border-left-color:var(--fixed)}
.badge{font-size:.75rem;padding:.05rem .5rem;border-radius:999px;font-weight:bold;white-space:nowrap}
.badge.ng,.weak a.ng{background:var(--ngbg);color:var(--ng)}
.badge.shaky,.weak a.shaky{background:var(--shakybg);color:var(--shaky)}
.badge.fixed,.weak a.fixed{background:var(--fixedbg);color:var(--fixed)}
.points{margin:.5rem 0;padding-left:1.2rem}
.points li{margin:.15rem 0}
details{margin:.3rem 0}
summary{cursor:pointer;color:var(--link);font-size:.88rem}
.sum p,.exp div{font-size:.88rem;margin:.3rem 0}
.missed .q{border-top:1px dashed var(--line);padding:.5rem 0}
.stem{margin:.2rem 0;font-weight:600}
.ans{margin:.2rem 0;font-size:.9rem}
.src{font-size:.78rem;color:var(--muted);margin-top:.4rem;word-break:break-all}
.checked{white-space:nowrap}
body.weak-only .topic[data-weak="0"]{display:none}
footer{margin:3rem 0 1rem;font-size:.78rem;color:var(--muted)}
</style>
</head>
<body>
<main>
<p class="muted"><a href="../../">学習アプリへ</a> ・ ${cert === 'associate' ? '<a href="developer.html">CCDV-F のまとめ</a>' : cert === 'developer' ? '<a href="associate.html">CCAO-F のまとめ</a>' : ''}</p>
<h1>${esc(exam.code)} ${esc(exam.name)} 直前まとめ</h1>
<p class="muted">試験日 ${esc(exam.examDate)} ・ ${exam.questions} 問 ・ ${exam.minutes} 分 ・ 合格の目安 ${exam.passGuidePercent}%${summary ? ` ・ 累計正答率 ${summary.accuracyPercent}%(${summary.correct}/${summary.answered})` : ''}${mockLine ? ` ・ ${mockLine}` : ''}</p>
<p class="note">要点は問題バンクのトピック(公式資料の概要、各カードに確認日あり)をそのまま並べたもの。弱点の印は学習記録(${esc(progressAll?.exportedAt?.slice(0, 10) ?? '—')} 時点)から付けている。
<span class="legend"><br>${badge('ng')}関連問題の最新の回答が不正解(現在 ${countLv('ng')} 件) ${badge('shaky')}最新の回答は「迷って正解」(${countLv('shaky')} 件) ${badge('fixed')}過去に不正解、今は確信ありで正解(${countLv('fixed')} 件)</span></p>

<h2>出題分野と成績</h2>
<div class="table-wrap"><table>
<thead><tr><th>分野(配点順)</th><th class="num">配点</th><th class="num">模試</th><th class="num">正答率</th><th class="num">直近模試</th><th class="num">要復習・迷い</th></tr></thead>
<tbody>${domRows}</tbody></table></div>

<h2>弱点トップ ${weakList.length}</h2>
<p class="muted">誤答のあるトピックは全部で ${totalWeak} 件。最新の回答が不正解のもの、迷ったもの、思い込み(確信ありで不正解)の多いものが上に来る。</p>
<ul class="weak">${weakList.map(([id, s]) => `<li><a class="${s.level === 'ok' ? 'fixed' : s.level}" href="#t-${esc(id)}">${esc(topicById.get(id).title)}</a></li>`).join('')}</ul>

<div class="bar">
<button type="button" id="weakOnly" aria-pressed="false">弱点のあるトピックだけ表示</button>
<select id="jump" aria-label="分野へ移動"><option value="">分野へ移動…</option>${sortedDomains.map((d) => `<option value="d-${d.id}">${esc(d.ja)}</option>`).join('')}</select>
</div>

${domSections}

<footer>node scripts/build-review.mjs で生成(${esc(new Date().toISOString().slice(0, 10))})。問題とトピックは公式資料をもとに自作したもので、実際の試験問題や Anthropic の公認教材ではない。仕様が変わっていることがあるため、各カードの公式資料で最新の内容を確認すること。</footer>
</main>
<script>
(function(){
  var b=document.getElementById('weakOnly'),key='review-weak-only';
  function set(on){document.body.classList.toggle('weak-only',on);b.setAttribute('aria-pressed',on?'true':'false');try{localStorage.setItem(key,on?'1':'0')}catch(e){}}
  try{if(localStorage.getItem(key)==='1')set(true)}catch(e){}
  b.addEventListener('click',function(){set(!document.body.classList.contains('weak-only'))});
  document.getElementById('jump').addEventListener('change',function(e){var el=document.getElementById(e.target.value);if(el)el.scrollIntoView();e.target.value=''});
})();
</script>
</body>
</html>
`;
  mkdirSync(join(root, 'docs/review'), { recursive: true });
  writeFileSync(join(root, `docs/review/${cert}.html`), html);
  const placed = new Set([...tStat.entries()].filter(([id]) => topicById.has(id)).map(([id]) => id));
  const orphan = topics.filter((t) => !placed.has(t.id)).map((t) => t.id);
  console.log(`${cert}: docs/review/${cert}.html  topics ${placed.size}/${topics.length}${orphan.length ? ` (問題から参照されていない: ${orphan.join(', ')})` : ''}  weak ${totalWeak}`);
}
