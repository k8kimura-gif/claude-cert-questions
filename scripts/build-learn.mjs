// 試験範囲を分野とタスクの順に学ぶページ(docs/learn/<資格>.html)を生成する。
// 材料は learn/<資格>.json(公式試験ガイドの分野・タスクと、各タスクに割り当てたトピック)、
// topics/<資格>.json(公式資料の概要)、exams/<資格>.json、questions/<資格>/*.json。
// 使い方: node scripts/build-learn.mjs [資格 ...]   (省略時は learn/ にある資格すべて)
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const readJson = (p) => JSON.parse(readFileSync(join(root, p), 'utf8'));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const args = process.argv.slice(2);
const certs = args.length ? args : readdirSync(join(root, 'learn')).filter((f) => f.endsWith('.json')).map((f) => f.replace(/\.json$/, '')).sort();
let failed = false;
for (const cert of certs) build(cert);
if (failed) process.exit(1);

function build(cert) {
  const learn = readJson(`learn/${cert}.json`);
  const exam = readJson(`exams/${cert}.json`);
  const topics = readJson(`topics/${cert}.json`);
  const topicById = new Map(topics.map((t) => [t.id, t]));
  const domainById = new Map(exam.domains.map((d) => [d.id, d]));
  const qs = readdirSync(join(root, 'questions', cert)).filter((f) => f.endsWith('.json') && f !== 'scenarios.json').sort()
    .flatMap((f) => readJson(`questions/${cert}/${f}`));
  const scenarios = exam.scenarioBased ? readJson(`questions/${cert}/scenarios.json`) : [];

  // トピックごとの関連問題数
  const qCount = new Map();
  for (const q of qs) for (const t of q.topics ?? []) qCount.set(t, (qCount.get(t) ?? 0) + 1);

  const problems = [];
  for (const d of learn.domains) {
    if (!domainById.has(d.domain)) problems.push(`分野 ${d.domain} が exams/${cert}.json にない`);
    for (const t of d.tasks) {
      if (!t.topics?.length) problems.push(`タスク ${t.id} にトピックがない`);
      for (const id of t.topics ?? []) if (!topicById.has(id)) problems.push(`タスク ${t.id} のトピック ${id} が topics/${cert}.json にない`);
    }
  }
  const placed = new Set(learn.domains.flatMap((d) => d.tasks.flatMap((t) => t.topics ?? [])));
  const unplaced = topics.filter((t) => !placed.has(t.id)).map((t) => t.id);
  if (problems.length) {
    console.error(`${cert}: ${problems.length} 件の問題`);
    for (const p of problems) console.error('  ' + p);
    failed = true;
    return;
  }

  // 各トピックは最初に出てくるタスクで全文を載せ、2 回目以降はそこへのリンクにする
  const firstAt = new Map();
  for (const d of learn.domains) for (const t of d.tasks) for (const id of t.topics) if (!firstAt.has(id)) firstAt.set(id, t.id);

  const topicCard = (id) => {
    const t = topicById.get(id);
    const n = qCount.get(id) ?? 0;
    return `<article class="topic" id="t-${esc(id)}">
<h4>${esc(t.title)}</h4>
<ul class="points">${(t.points ?? []).map((p) => `<li>${esc(p)}</li>`).join('')}</ul>
<details class="sum"><summary>概要</summary><p>${esc(t.summary)}</p></details>
<div class="src">${(t.sources ?? []).map((x) => `<a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.title || x.url)}</a>`).join(' ・ ')}${t.checked ? ` <span class="checked">確認日 ${esc(t.checked)}</span>` : ''}</div>
<div class="tmeta">このトピックの問題 ${n} 問</div>
</article>`;
  };
  const topicRef = (id) => `<li><a href="#t-${esc(id)}">${esc(topicById.get(id).title)}</a> <span class="muted">(${esc(firstAt.get(id))} で説明)</span></li>`;

  const taskHtml = (t) => {
    const full = t.topics.filter((id) => firstAt.get(id) === t.id);
    const refs = t.topics.filter((id) => firstAt.get(id) !== t.id);
    return `<section class="task" id="k-${esc(t.id)}">
<h3><span class="tno">${esc(t.id)}</span> ${esc(t.ja)}</h3>
<p class="en">${esc(t.name)}</p>
${full.map(topicCard).join('\n')}
${refs.length ? `<div class="also"><span class="muted">あわせて読む</span><ul>${refs.map(topicRef).join('')}</ul></div>` : ''}
</section>`;
  };

  const domHead = (d) => domainById.get(d.domain);
  const toc = learn.domains.map((d) => {
    const ed = domHead(d);
    return `<li><a href="#d-${d.no}">分野 ${d.no} ${esc(ed.ja)}</a> <span class="muted">${ed.weight}%</span>
<ol class="tasks">${d.tasks.map((t) => `<li><a href="#k-${esc(t.id)}">${esc(t.id)} ${esc(t.ja)}</a></li>`).join('')}</ol></li>`;
  }).join('');

  const domSections = learn.domains.map((d) => {
    const ed = domHead(d);
    return `<section class="domain" id="d-${d.no}">
<h2>分野 ${d.no} ${esc(ed.ja)} <small>${esc(ed.name)}</small></h2>
<div class="dmeta">配点 ${ed.weight}% ・ 模試 ${ed.mockCount} 問 ・ タスク ${d.tasks.length} 個</div>
${d.tasks.map(taskHtml).join('\n')}
</section>`;
  }).join('\n');

  const domNoName = new Map(learn.domains.map((d) => [d.no, domHead(d).ja]));
  const scCount = new Map();
  for (const q of qs) if (q.scenarioId) scCount.set(q.scenarioId, (scCount.get(q.scenarioId) ?? 0) + 1);
  const scById = new Map(scenarios.map((s) => [s.id, s]));
  const scenarioHtml = (learn.scenarios ?? []).length ? `<section class="domain" id="scenarios">
<h2>シナリオ</h2>
<p class="muted">本番では ${exam.scenariosPerExam} つのシナリオが無作為に出題されます。主な分野は公式試験ガイドの記載です。</p>
${learn.scenarios.map((s) => {
    const sc = scById.get(s.id);
    return `<article class="topic">
<h4>${esc(sc?.title ?? s.id)} <small class="muted">${esc(s.name)}</small></h4>
<div class="tmeta">主な分野: ${s.domains.map((n) => `<a href="#d-${n}">${n}. ${esc(domNoName.get(n))}</a>`).join('、')} ・ このシナリオの問題 ${scCount.get(s.id) ?? 0} 問</div>
${sc ? `<details class="sum"><summary>シナリオ本文</summary><p>${esc(sc.text)}</p></details>` : ''}
</article>`;
  }).join('\n')}
</section>` : '';

  const oosHtml = (learn.outOfScope ?? []).length ? `<section class="domain" id="out-of-scope">
<h2>試験範囲の外</h2>
<p class="muted">${esc(learn.outOfScopeNote ?? '')}</p>
<ul>${learn.outOfScope.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
</section>` : '';

  const g = learn.guide;
  const html = `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(exam.code)} 体系学習</title>
<style>
:root{--bg:#fafaf8;--fg:#1f1f1d;--muted:#6b6a65;--card:#fff;--line:#e4e2dc;--accent:#b4532a;--link:#1f5fa8}
@media (prefers-color-scheme: dark){:root:not([data-theme="light"]){--bg:#1b1b1a;--fg:#ecebe7;--muted:#a3a19a;--card:#252523;--line:#3a3936;--accent:#e08a5f;--link:#8fb6e3}}
:root[data-theme="dark"]{--bg:#1b1b1a;--fg:#ecebe7;--muted:#a3a19a;--card:#252523;--line:#3a3936;--accent:#e08a5f;--link:#8fb6e3}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--fg);font:15px/1.7 -apple-system,BlinkMacSystemFont,"Hiragino Sans","Noto Sans JP",sans-serif}
main{max-width:860px;margin:0 auto;padding:16px}
h1{font-size:1.5rem;margin:.5rem 0}
h2{font-size:1.2rem;margin:2.2rem 0 .2rem;padding-top:.5rem;border-top:2px solid var(--accent)}
h2 small,h4 small{font-weight:normal;color:var(--muted);font-size:.8rem}
h3{font-size:1.05rem;margin:1.6rem 0 0}
h4{font-size:1rem;margin:0}
.tno{color:var(--accent)}
.en{margin:0 0 .4rem;color:var(--muted);font-size:.82rem}
a{color:var(--link)}
.muted,.dmeta,.tmeta{color:var(--muted);font-size:.85rem}
.note{font-size:.85rem;color:var(--muted);border-left:3px solid var(--line);padding-left:.7rem}
.toc{padding-left:1.2rem}
.toc>li{margin:.4rem 0}
.toc .tasks{font-size:.88rem;padding-left:1.2rem;list-style:none}
.bar{position:sticky;top:0;z-index:2;background:var(--bg);padding:.5rem 0;border-bottom:1px solid var(--line)}
.bar select{font:inherit;font-size:.85rem;max-width:100%;background:var(--card);color:var(--fg);border:1px solid var(--line);border-radius:6px;padding:.25rem}
.topic{background:var(--card);border:1px solid var(--line);border-left:5px solid var(--accent);border-radius:8px;padding:.8rem 1rem;margin:.8rem 0}
.points{margin:.5rem 0;padding-left:1.2rem}
.points li{margin:.15rem 0}
details{margin:.3rem 0}
summary{cursor:pointer;color:var(--link);font-size:.88rem}
.sum p{font-size:.88rem;margin:.3rem 0}
.src{font-size:.78rem;color:var(--muted);margin-top:.4rem;word-break:break-all}
.checked{white-space:nowrap}
.also{font-size:.9rem;margin:.4rem 0}
.also ul{margin:.2rem 0;padding-left:1.2rem}
footer{margin:3rem 0 1rem;font-size:.78rem;color:var(--muted)}
</style>
</head>
<body>
<main>
<p class="muted"><a href="../../">学習アプリへ</a></p>
<h1>${esc(exam.code)} ${esc(exam.name)} 体系学習</h1>
<p class="muted">${exam.questions} 問 ・ ${exam.minutes} 分${exam.scenarioBased ? ` ・ ${exam.scenariosPerExam} シナリオ` : ''} ・ 分野とタスクは <a href="${esc(g.url)}" target="_blank" rel="noopener">${esc(g.title)}</a> Version ${esc(g.version)}(${esc(g.date)})による(確認日 ${esc(g.checked)})</p>
<p class="note">問題を解く前に、試験ガイドの分野 1〜5 とタスクの順に読むためのページ。各カードは問題バンクのトピック(公式資料の概要、確認日あり)をそのまま載せている。${esc(learn.note ?? '')}同じトピックが複数のタスクに関わるときは、最初のタスクに全文を載せ、後のタスクからはリンクで示す。</p>

<h2>目次</h2>
<ol class="toc">${toc}${scenarioHtml ? '<li><a href="#scenarios">シナリオ</a></li>' : ''}${oosHtml ? '<li><a href="#out-of-scope">試験範囲の外</a></li>' : ''}</ol>

<div class="bar">
<select id="jump" aria-label="タスクへ移動"><option value="">タスクへ移動…</option>${learn.domains.map((d) => `<optgroup label="分野 ${d.no} ${esc(domHead(d).ja)}">${d.tasks.map((t) => `<option value="k-${esc(t.id)}">${esc(t.id)} ${esc(t.ja)}</option>`).join('')}</optgroup>`).join('')}</select>
</div>

${domSections}

${scenarioHtml}

${oosHtml}

<footer>node scripts/build-learn.mjs で生成(${esc(new Date().toISOString().slice(0, 10))})。トピックは公式資料をもとに書いたもので、実際の試験問題や Anthropic の公認教材ではない。仕様が変わっていることがあるため、各カードの公式資料で最新の内容を確認すること。</footer>
</main>
<script>
document.getElementById('jump').addEventListener('change',function(e){var el=document.getElementById(e.target.value);if(el)el.scrollIntoView();e.target.value=''});
</script>
</body>
</html>
`;
  mkdirSync(join(root, 'docs/learn'), { recursive: true });
  writeFileSync(join(root, `docs/learn/${cert}.html`), html);
  console.log(`${cert}: docs/learn/${cert}.html  タスク ${learn.domains.reduce((s, d) => s + d.tasks.length, 0)} 個、トピック ${placed.size}/${topics.length}${unplaced.length ? `(どのタスクにもない: ${unplaced.join(', ')})` : ''}`);
}
