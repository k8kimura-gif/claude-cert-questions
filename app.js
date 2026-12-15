'use strict';
// Claude 資格対策アプリ。バックエンドなし。学習記録は端末の localStorage に資格ごとに保存する。

const KEY = 'ccq:v1:';
const CERTS = ['developer', 'developer-pro', 'architect', 'architect-pro', 'associate'];
const CERT_LABEL = { developer: ['Developer', 'Foundations'], 'developer-pro': ['Developer', 'Professional'], architect: ['Architect', 'Foundations'], 'architect-pro': ['Architect', 'Professional'], associate: ['Associate', 'Foundations'] };
const INTERVALS = [1, 3, 7, 14]; // 連続正解数ごとの復習間隔(日)
const RESERVE_DAYS = 2;          // 試験直前は新規問題を出さず、模試と復習に充てる
const MIN_DAILY = 5;
const NO_DATE_DAYS = 30;          // 試験日が未定のとき、未出題の問題をこの日数で一巡する
// 試験範囲を分野とタスクの順に学ぶページ(scripts/build-learn.mjs が生成)がある資格
const LEARN_PAGE = { architect: 'docs/learn/architect.html' };

// ---------- 小道具 ----------
const el = (tag, props = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') n.className = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid == null || kid === false) continue;
    n.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  return n;
};
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const today = () => ymd(new Date());
const toDate = (s) => new Date(s + 'T00:00:00');
const addDays = (s, n) => { const d = toDate(s); d.setDate(d.getDate() + n); return ymd(d); };
const diffDays = (a, b) => Math.round((toDate(b) - toDate(a)) / 864e5);
const pct = (ok, n) => (n ? Math.round((ok / n) * 100) : 0);
const rand = (arr) => arr[Math.floor(Math.random() * arr.length)];
const shuffle = (arr) => { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const weightedPick = (arr, w) => {
  const ws = arr.map((x) => Math.max(0.001, w(x)));
  let r = Math.random() * ws.reduce((s, x) => s + x, 0);
  for (let i = 0; i < arr.length; i++) { r -= ws[i]; if (r <= 0) return arr[i]; }
  return arr[arr.length - 1];
};
const weightedSample = (arr, n, w) => {
  const pool = [...arr], out = [];
  while (pool.length && out.length < n) { const x = weightedPick(pool, w); out.push(x); pool.splice(pool.indexOf(x), 1); }
  return out;
};
const sameSet = (a, b) => a.length === b.length && a.every((x) => b.includes(x));
const fmtTime = (sec) => { const s = Math.max(0, Math.floor(sec)); return `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };

const load = (k, def) => { try { return JSON.parse(localStorage.getItem(KEY + k)) ?? def; } catch { return def; } };
const save = (k, v) => { try { localStorage.setItem(KEY + k, JSON.stringify(v)); } catch { /* 保存できなくても動作は続ける */ } };
const emptyProgress = () => ({ answers: {}, log: [], mocks: [], mock: null, lastMock: null, day: null });

// ---------- 状態 ----------
const settings = load('settings', { cert: null, examDates: {} });
const A = { cert: null, exam: null, qs: [], byId: {}, scenarios: {}, topics: {}, p: emptyProgress() };
let sess = null;      // 練習・今日の問題・復習のセッション(メモリ上のみ)
let timerId = null;

const saveSettings = () => save('settings', settings);
const saveProgress = () => save('progress:' + A.cert, A.p);
const examDate = (cert = A.cert, exam = A.exam) => settings.examDates[cert] || exam.examDate;
const domainOf = (id) => A.exam.domains.find((d) => d.id === id);

async function getJson(path, fallback) {
  try { const r = await fetch(path, { cache: 'no-cache' }); if (!r.ok) throw new Error(r.status); return await r.json(); }
  catch (e) { if (fallback !== undefined) return fallback; throw e; }
}

async function loadCert(cert) {
  const exam = await getJson(`exams/${cert}.json`);
  const files = await Promise.all(exam.domains.map((d) => getJson(`questions/${cert}/${d.id}.json`, [])));
  // hasScenarios: 単問とシナリオの問題が混在する資格。練習ではシナリオを表示し、模試の組み方は scenarioBased で決める
  const scen = exam.scenarioBased || exam.hasScenarios ? await getJson(`questions/${cert}/scenarios.json`, []) : [];
  const topics = await getJson(`topics/${cert}.json`, []);
  A.cert = cert; A.exam = exam;
  // 別資格の問題が紛れ込んでも出題しない
  A.qs = files.flat().filter((q) => q.cert === cert && domainOf(q.domain));
  A.byId = Object.fromEntries(A.qs.map((q) => [q.id, q]));
  A.scenarios = Object.fromEntries(scen.map((s) => [s.id, s]));
  A.topics = Object.fromEntries(topics.map((t) => [t.id, t]));
  A.p = { ...emptyProgress(), ...load('progress:' + cert, {}) };
  settings.cert = cert; saveSettings();
  document.documentElement.dataset.cert = cert;
  sess = null;
}

// ---------- 学習記録 ----------
// conf: true=確信あり / false=迷った / null=記録なし。迷って正解は誤答と同じ間隔(翌日)で復習に回す
function record(q, ok, mode, conf = null) {
  const t = today();
  const a = A.p.answers[q.id] ?? { n: 0, correct: 0, streak: 0 };
  const shaky = ok && conf === false;
  a.n++;
  if (ok) { a.correct++; a.streak = shaky ? 0 : a.streak + 1; } else a.streak = 0;
  a.ok = ok ? 1 : 0;
  if (conf !== null) a.c = conf ? 1 : 0; else delete a.c;
  a.last = t;
  a.due = addDays(t, ok && !shaky ? INTERVALS[Math.min(a.streak, INTERVALS.length - 1)] : 1);
  A.p.answers[q.id] = a;
  const entry = { d: t, q: q.id, ok: ok ? 1 : 0, m: mode };
  if (conf !== null) entry.c = conf ? 1 : 0;
  A.p.log.push(entry);
}
// 復習の優先度(小さいほど先)。古い記録(ok、c なし)は不正解として 1 に入る
function reviewRank(a) {
  if (a.streak > 0) return 3;
  if (a.c === 0 && a.ok === 1) return 2;
  if (a.c === 1) return 0;
  return 1;
}
function domainStat(id) {
  let n = 0, ok = 0, seen = 0, total = 0;
  for (const q of A.qs) if (q.domain === id) { total++; const a = A.p.answers[q.id]; if (a) { seen++; n += a.n; ok += a.correct; } }
  return { n, ok, seen, total, acc: n ? ok / n : null };
}
const domainWeight = (id) => domainOf(id).weight * (1.3 - (domainStat(id).acc ?? 0.5));
// 直近 30 回のうち、正解かつ迷っていない回の割合。c のない記録は正解なら確信ありとして数える
function recentSolid() {
  const r = A.p.log.slice(-30);
  return r.length >= 10 ? r.reduce((s, x) => s + (x.ok && x.c !== 0 ? 1 : 0), 0) / r.length : null;
}

// ---------- 1日の出題量 ----------
// 試験日までに全問を一巡できる量 + 期限が来た復習。直近の正答率で増減する。
function computePlan() {
  const t = today();
  const date = examDate();
  const daysToExam = date ? diffDays(t, date) : null;
  const studyDays = date ? Math.max(1, daysToExam - RESERVE_DAYS) : NO_DATE_DAYS;
  const unseen = A.qs.filter((q) => !A.p.answers[q.id]);
  const due = A.qs.filter((q) => A.p.answers[q.id] && A.p.answers[q.id].due <= t);
  const acc = recentSolid();

  let newCount = Math.ceil(unseen.length / studyDays);
  let adjust = '';
  if (acc !== null && acc >= 0.85) { newCount = Math.ceil(newCount * 1.25); adjust = '確信ありの正答が多いので新規を増やしています'; }
  newCount = Math.min(unseen.length, Math.max(newCount, MIN_DAILY - due.length));
  const newIds = weightedSample(unseen, newCount, (q) => domainWeight(q.domain)).map((q) => q.id);

  let ids = [...due.map((q) => q.id), ...newIds];
  let extra = 0;
  const seenRest = A.qs.filter((q) => A.p.answers[q.id] && !ids.includes(q.id));
  const weakness = (q) => { const a = A.p.answers[q.id]; return 0.1 + (1 - a.correct / a.n) + (1 - (domainStat(q.domain).acc ?? 0.5)); };
  if (acc !== null && acc < 0.6) {
    const add = weightedSample(seenRest, 5, weakness).map((q) => q.id);
    extra = add.length; ids.push(...add);
    if (extra) adjust = '確信ありの正答が少ないので苦手問題を追加しています';
  }
  if (ids.length < MIN_DAILY) {
    const add = weightedSample(seenRest.filter((q) => !ids.includes(q.id)), MIN_DAILY - ids.length, weakness).map((q) => q.id);
    extra += add.length; ids.push(...add);
  }
  return { date: t, ids, newCount: newIds.length, dueCount: due.length, extra, acc, adjust, daysToExam };
}
function ensureDay() {
  const d = A.p.day;
  if (d && d.date === today() && d.ids.every((id) => A.byId[id])) return d;
  A.p.day = computePlan(); saveProgress();
  return A.p.day;
}
const dayRemaining = () => ensureDay().ids.filter((id) => A.p.answers[id]?.last !== today());

// ---------- 画面の土台 ----------
const app = () => document.getElementById('app');
function show(...nodes) {
  clearInterval(timerId); timerId = null;
  app().replaceChildren(...nodes.flat(Infinity).filter(Boolean));
  window.scrollTo(0, 0);
}
function bar(right) {
  const b = document.getElementById('bar');
  b.replaceChildren(
    el('button', { class: 'home', onclick: () => go('home') }, 'Claude 資格対策'),
    right || (A.exam && el('span', { class: 'badge' }, A.exam.code))
  );
}
const routes = {};
function go(name, arg) { bar(); routes[name](arg); }

// ---------- ホーム ----------
routes.home = (msg) => {
  const d = ensureDay();
  const remaining = dayRemaining().length;
  const done = d.ids.length - remaining;
  const reviewCount = reviewQueue().length;
  const breakdown = [d.newCount && `新規 ${d.newCount}`, d.dueCount && `復習 ${d.dueCount}`, d.extra && `補強 ${d.extra}`].filter(Boolean).join(' / ');
  const domainSel = el('select', { 'aria-label': 'ドメイン' },
    el('option', { value: '' }, 'すべてのドメイン'),
    A.exam.domains.map((x) => el('option', { value: x.id }, `${x.ja}(${domainStat(x.id).total}問)`)));

  show(
    el('div', { class: 'seg', role: 'tablist' }, CERTS.map((c) =>
      el('button', { class: c === A.cert ? 'on' : '', onclick: async () => {
        if (c === A.cert) return;
        const prev = A.cert;
        try { await loadCert(c); } catch { await loadCert(prev).catch(() => {}); return go('home', '問題データを読み込めませんでした。通信状態を確認してください。'); }
        go('home');
      } },
        CERT_LABEL[c][0], el('small', {}, CERT_LABEL[c][1])))),
    el('div', { class: 'card' },
      el('div', { class: 'row' },
        el('div', { class: 'grow' }, el('div', { class: 'muted' }, `${A.exam.code} 試験日 ${examDate() || '未定'}`),
          el('div', { class: 'big' }, d.daysToExam == null ? '試験日は設定で入力' : d.daysToExam >= 0 ? `あと ${d.daysToExam} 日` : '試験日を過ぎています')),
        el('div', {}, el('div', { class: 'muted' }, '今日の目標'), el('div', { class: 'big' }, `${done} / ${d.ids.length}`))),
      el('div', { class: 'meter' }, el('i', { style: `width:${pct(done, d.ids.length)}%` })),
      el('div', { class: 'muted' }, [breakdown, d.acc !== null && `直近の確信あり正答 ${Math.round(d.acc * 100)}%`, d.adjust].filter(Boolean).join(' ・ '))),
    msg && el('div', { class: 'notice' }, msg),
    !A.qs.length && el('div', { class: 'notice' }, 'この資格の問題がまだ登録されていません。'),
    el('button', { class: 'btn primary', disabled: !remaining, onclick: () => startSession('today') },
      remaining ? `今日の問題を解く(残り ${remaining} 問)` : '今日の分は完了しました'),
    LEARN_PAGE[A.cert] && el('button', { class: 'btn', onclick: () => { location.href = LEARN_PAGE[A.cert]; } }, '試験範囲を体系的に学ぶ',
      el('small', {}, '試験ガイドの分野とタスクの順に、公式資料の要点を読む')),
    el('div', { class: 'card' },
      el('div', { class: 'row' }, el('strong', { class: 'grow' }, 'ひたすら解く'), domainSel),
      el('p', { class: 'muted' }, '回答するとすぐに解説が出ます。やめるまで続きます。'),
      el('button', { class: 'btn primary', disabled: !A.qs.length, onclick: () => startSession('practice', domainSel.value) }, '開始')),
    el('button', { class: 'btn', disabled: !reviewCount, onclick: () => startSession('review') }, '復習', el('small', {}, `間違えた問題、迷った問題、期限が来た問題 ${reviewCount} 問`)),
    el('button', { class: 'btn', disabled: !A.qs.length, onclick: () => go('mock') }, '模擬試験',
      el('small', {}, A.p.mock ? '受験中の模試があります' : `本番形式 ${A.exam.questions}問 / ${A.exam.minutes}分`)),
    el('button', { class: 'btn', onclick: () => go('stats') }, '成績', el('small', {}, `回答 ${A.p.log.length} 回 / ${Object.keys(A.p.answers).length} / ${A.qs.length} 問に着手`)),
    el('button', { class: 'btn', onclick: () => go('settings') }, '設定', el('small', {}, '試験日、記録の書き出し・読み込み'))
  );
};

// ---------- 問題カード(練習と模試で共用) ----------
function questionCard(q, st, onChange) {
  const sc = q.scenarioId && A.scenarios[q.scenarioId];
  const multi = q.type === 'multi';
  return el('div', {},
    sc && el('details', { class: 'scenario', open: st.openScenario !== false }, el('summary', {}, `シナリオ: ${sc.title}`), el('p', {}, sc.text)),
    el('div', { class: 'qmeta' }, el('span', {}, domainOf(q.domain).ja), multi && el('span', { class: 'badge' }, `${q.answer.length}つ選択`)),
    el('div', { class: 'stem' }, q.stem),
    st.order.map((cid, i) => {
      const c = q.choices.find((x) => x.id === cid);
      const sel = st.selected.includes(cid), right = q.answer.includes(cid);
      const cls = ['choice', !st.revealed && sel && 'sel', st.revealed && right && 'correct', st.revealed && sel && !right && 'wrong'].filter(Boolean).join(' ');
      return el('button', {
        class: cls, disabled: st.revealed, 'aria-pressed': String(sel),
        onclick: () => {
          if (multi) st.selected = sel ? st.selected.filter((x) => x !== cid) : [...st.selected, cid];
          else st.selected = [cid];
          onChange();
        },
      }, el('span', { class: 'mark' }, 'ABCDEFG'[i]),
        el('span', { class: 'body' }, c.text,
          st.revealed && el('span', { class: 'why' }, `${right ? '正解。' : sel ? 'あなたの回答。' : ''}${c.why}`)));
    }));
}
const topicsOf = (q) => (q.topics || []).map((id) => A.topics[id]).filter(Boolean);
function explanation(q, st) {
  const ts = topicsOf(q);
  return el('div', { class: 'card' },
    el('strong', {}, '解説'), el('p', { class: 'explain' }, q.explanation),
    ts.length > 0 && el('div', { class: 'topics' },
      el('strong', {}, '関連トピック(公式資料の概要)'),
      ts.map(topicView)),
    el('strong', {}, '参照先'),
    el('div', { class: 'refs' }, q.refs.map((r) => el('div', {}, el('a', { href: r, target: '_blank', rel: 'noopener' }, r)))),
    st && deepDive(q, st));
}
// 問題が扱う話題について、公式資料の内容をまとめたもの。開閉できる
function topicView(t) {
  return el('details', { class: 'topic' },
    el('summary', {}, t.title),
    el('p', {}, t.summary),
    t.points?.length > 0 && el('ul', {}, t.points.map((x) => el('li', {}, x))),
    el('div', { class: 'refs' }, '出典: ', t.sources.map((s) => el('div', {}, el('a', { href: s.url, target: '_blank', rel: 'noopener' }, s.title)))),
    t.checked && el('p', { class: 'muted small' }, `${t.checked} 時点の公式資料に基づく。仕様は変わるので、出典で最新の内容を確認すること。`));
}

// ---------- 深掘り用プロンプト ----------
// 生成 AI に貼り付けて追加解説させるための文面を作る。表示した選択肢の並び(A〜D)をそのまま使う。
function deepDivePrompt(q, st) {
  const order = st.order || q.choices.map((c) => c.id);
  const label = (cid) => 'ABCDEFG'[order.indexOf(cid)];
  const list = (ids) => ids.length ? [...ids].sort((a, b) => order.indexOf(a) - order.indexOf(b)).map(label).join('、') : '未回答';
  const ok = sameSet(st.selected, q.answer);
  const sc = q.scenarioId && A.scenarios[q.scenarioId];
  const conf = st.conf === true ? '(確信ありで回答)' : st.conf === false ? '(迷って回答)' : '';
  return [
    `Claude の認定資格「${A.exam.name}(${A.exam.code})」の対策問題について、深掘りした解説をお願いします。`,
    '',
    '## 調べ方の条件',
    '- 根拠は Anthropic の公式資料で確かめてください(platform.claude.com/docs、code.claude.com/docs、support.claude.com、anthropic.com、modelcontextprotocol.io など)。記憶だけで答えず、Web 検索やページの取得ができる場合は必ず現在のページを開いて確認してください。',
    '- 根拠にしたページの URL と、該当する記述の要点を示してください。公式資料で確認できなかった点は、推測であることをはっきり書いてください。',
    '- Claude の製品や API は仕様の変更が速いので、下の問題・正解・解説が現在の公式資料と食い違っている場合は、遠慮なく指摘してください。',
    '',
    '## 問題',
    `分野: ${domainOf(q.domain).ja}(${domainOf(q.domain).name})`,
    sc && `シナリオ: ${sc.title}\n${sc.text}`,
    q.type === 'multi' && `(${q.answer.length}つ選択)`,
    q.stem,
    '',
    ...order.map((cid) => `${label(cid)}. ${q.choices.find((c) => c.id === cid).text}`),
    '',
    `正解: ${list(q.answer)}`,
    `私の回答: ${list(st.selected)}${conf} → ${ok ? '正解' : '不正解'}`,
    '',
    '## 問題集の解説',
    q.explanation,
    '',
    '選択肢ごとの説明:',
    ...order.map((cid) => `${label(cid)}: ${q.choices.find((c) => c.id === cid).why}`),
    '',
    '問題集が挙げている参照先:',
    ...q.refs.map((r) => `- ${r}`),
    ...topicsOf(q).flatMap((t) => ['', `問題集の関連トピック「${t.title}」の概要:`, t.summary, ...t.points.map((x) => `- ${x}`)]),
    '',
    '## 解説してほしいこと',
    `1. 正解(${list(q.answer)})が正しい理由を、公式資料の記述に基づいて説明してください。`,
    ok ? `2. 私は正解しましたが、${st.conf === false ? '迷って選びました。' : ''}理解があいまいになりやすい点を補ってください。`
      : `2. 私が選んだ ${list(st.selected)} がなぜ誤りなのか、どこで考え違いをしやすいのかを説明してください。`,
    '3. ほかの誤りの選択肢についても、どんな状況なら正しくなるのか(または、なぜどの状況でも誤りなのか)を説明してください。',
    '4. この論点に関連して本番で問われそうな周辺知識と、似た問題で迷わないための見分け方を挙げてください。',
    '5. 理解を確かめるための類題を 1 問作り、解答と解説を最後に付けてください。',
    '',
    '回答は日本語でお願いします。',
  ].filter((x) => x !== false && x != null).join('\n');
}
function deepDive(q, st) {
  const box = el('div', {});
  const open = () => {
    const text = deepDivePrompt(q, st);
    const ta = el('textarea', { readonly: true, rows: 10 }, text);
    const msg = el('span', { class: 'muted' });
    const copy = () => {
      ta.select();
      (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject())
        .then(() => { msg.textContent = 'コピーしました。Claude などの生成 AI に貼り付けてください。'; })
        .catch(() => { msg.textContent = '自動でコピーできませんでした。上の文面を選択してコピーしてください。'; });
    };
    box.replaceChildren(
      el('p', { class: 'muted' }, '問題、正解、あなたの回答を含む依頼文です。生成 AI に貼り付けると、公式資料を根拠にした追加の解説が得られます。'),
      ta,
      el('div', { class: 'row' },
        el('button', { class: 'btn small', onclick: copy }, 'コピー'),
        navigator.share && el('button', { class: 'btn small', onclick: () => navigator.share({ text }).catch(() => {}) }, '共有…'),
        msg));
    copy();
  };
  box.append(el('button', { class: 'btn small', onclick: open }, 'AI で深掘りするプロンプトを作る'));
  return el('div', { class: 'deep' }, box);
}

// ---------- 練習・今日の問題・復習 ----------
function reviewQueue() {
  const t = today();
  return A.qs.filter((q) => { const a = A.p.answers[q.id]; return a && (a.due <= t || a.streak === 0); }).map((q) => q.id);
}
function pickPractice(domain, recent) {
  const all = A.qs.filter((q) => !domain || q.domain === domain);
  let pool = all.filter((q) => !recent.includes(q.id));
  if (!pool.length) pool = all;
  const t = today();
  const due = pool.filter((q) => A.p.answers[q.id]?.due <= t);
  if (due.length) return rand(due);
  const unseen = pool.filter((q) => !A.p.answers[q.id]);
  if (unseen.length) return weightedPick(unseen, (q) => domainWeight(q.domain));
  return weightedPick(pool, (q) => { const a = A.p.answers[q.id]; return 0.2 + (1 - a.correct / a.n) * 2 + (1 - (domainStat(q.domain).acc ?? 0.5)); });
}
function startSession(mode, domain) {
  const queue = mode === 'today' ? shuffle(dayRemaining()) : mode === 'review' ? shuffle(reviewQueue()) : null;
  // シナリオ問題は同じシナリオが続くように並べる
  // 復習は確信して間違えた問題を先頭に、迷って正解した問題、期限が来ただけの問題の順に並べる(安定ソート)
  if (queue && mode === 'review') queue.sort((a, b) => reviewRank(A.p.answers[a]) - reviewRank(A.p.answers[b]));
  if (queue && (A.exam.scenarioBased || A.exam.hasScenarios)) queue.sort((a, b) => String(A.byId[a].scenarioId).localeCompare(String(A.byId[b].scenarioId)));
  sess = { mode, domain: domain || '', queue, recent: [], n: 0, ok: 0, unsure: 0, cur: null };
  nextQuestion();
}
function nextQuestion() {
  let q;
  if (sess.queue) { const id = sess.queue.shift(); q = id && A.byId[id]; }
  else {
    q = pickPractice(sess.domain, sess.recent);
    const size = A.qs.filter((x) => !sess.domain || x.domain === sess.domain).length;
    sess.recent = [...sess.recent, q.id].slice(-Math.max(0, Math.min(8, size - 1)));
  }
  if (!q) return go('done');
  sess.cur = { q, order: shuffle(q.choices.map((c) => c.id)), selected: [], revealed: false };
  go('quiz');
}
const MODE_NAME = { today: '今日の問題', practice: 'ひたすら解く', review: '復習' };
routes.quiz = () => {
  if (!sess?.cur) return go('home');
  const st = sess.cur, q = st.q;
  const rerender = () => go('quiz');
  const y = window.scrollY;
  const status = sess.queue ? `${MODE_NAME[sess.mode]} 残り ${sess.queue.length + (st.revealed ? 0 : 1)} 問` : `${MODE_NAME[sess.mode]} ${sess.n} 問回答 / 正解 ${sess.ok}`;
  const ok = st.revealed && sameSet(st.selected, q.answer);
  const disabled = q.type === 'multi' ? st.selected.length !== q.answer.length : !st.selected.length;
  // 確信度つきで採点する
  const answer = (conf) => {
    st.revealed = true; st.conf = conf;
    const good = sameSet(st.selected, q.answer);
    sess.n++; if (good) sess.ok++;
    if (good && !conf) sess.unsure++;
    record(q, good, sess.mode, conf); saveProgress();
    rerender();
  };
  show(
    el('div', { class: 'muted' }, status),
    questionCard(q, st, rerender),
    !st.revealed && el('div', { class: 'muted' }, '自信があれば「確信あり」、消去法や勘なら「迷った」で回答します。'),
    st.revealed && el('div', { class: `verdict ${ok ? 'ok' : 'ng'}` }, ok ? '正解' : '不正解'),
    st.revealed && ok && st.conf === false && el('div', { class: 'muted' }, '迷って正解したので、復習に入れました。'),
    st.revealed && !ok && st.conf === true && el('div', { class: 'muted' }, '確信して間違えた問題です。復習で最初に出します。'),
    st.revealed && explanation(q, st),
    el('div', { class: 'foot' }, el('div', { class: 'inner' },
      el('button', { class: 'btn', style: 'flex:0 0 72px', onclick: () => go(sess.n ? 'done' : 'home') }, 'やめる'),
      st.revealed
        ? el('button', { class: 'btn primary', onclick: nextQuestion }, '次の問題')
        : [el('button', { class: 'btn', disabled, onclick: () => answer(false) }, '迷った'),
           el('button', { class: 'btn primary', disabled, onclick: () => answer(true) }, '確信あり')]))
  );
  if (st.selected.length && !st.justRevealed) window.scrollTo(0, y); // 選択し直しても表示位置を保つ
  if (st.revealed && !st.justRevealed) { st.justRevealed = true; document.querySelector('.verdict')?.scrollIntoView({ block: 'center' }); }
};
routes.done = () => {
  const s = sess; sess = null;
  if (!s) return go('home');
  const left = dayRemaining().length;
  show(
    el('h1', {}, `${MODE_NAME[s.mode]} 終了`),
    el('div', { class: 'card' }, el('div', { class: 'big' }, `${s.ok} / ${s.n} 問正解`), el('div', { class: 'muted' }, s.n ? `正答率 ${pct(s.ok, s.n)}%` : ''),
      s.unsure > 0 && el('div', { class: 'muted' }, `うち迷って正解 ${s.unsure} 問`)),
    el('p', { class: 'muted' }, left ? `今日の目標まであと ${left} 問です。` : '今日の目標は達成済みです。'),
    el('button', { class: 'btn primary', onclick: () => go('home') }, 'ホームへ'));
};

// ---------- 模擬試験 ----------
function buildMock() {
  let ids = [];
  if (A.exam.scenarioBased && A.exam.hasScenarios) {
    // 単問と混在する資格(CCAR-P): シナリオの問題だけから、分野の問題数を mockCount どおりにそろえる。
    // 分野ごとに、それまでに選んだ数が最も少ないシナリオから 1 問ずつ取り、シナリオごとの問題数も均等に近づける
    const chosen = shuffle(Object.keys(A.scenarios).filter((s) => A.qs.some((q) => q.scenarioId === s))).slice(0, A.exam.scenariosPerExam);
    const pools = Object.fromEntries(chosen.map((s) => [s, shuffle(A.qs.filter((q) => q.scenarioId === s))]));
    const picked = Object.fromEntries(chosen.map((s) => [s, []]));
    for (const d of A.exam.domains) {
      let need = d.mockCount;
      for (let progress = true; need > 0 && progress;) {
        progress = false;
        for (const s of shuffle(chosen).sort((a, b) => picked[a].length - picked[b].length)) {
          if (!need) break;
          const q = pools[s].find((x) => x.domain === d.id && !picked[s].includes(x));
          if (q) { picked[s].push(q); need--; progress = true; }
        }
      }
    }
    for (const s of chosen) ids.push(...shuffle(picked[s]).map((q) => q.id));
  } else if (A.exam.scenarioBased) {
    const chosen = shuffle(Object.keys(A.scenarios).filter((s) => A.qs.some((q) => q.scenarioId === s))).slice(0, A.exam.scenariosPerExam);
    // シナリオごとの問題数を均等にし、その中でドメインの比率を本番に近づける
    const per = Math.ceil(A.exam.questions / chosen.length);
    for (const s of chosen) {
      const pool = shuffle(A.qs.filter((q) => q.scenarioId === s));
      const picked = [];
      for (const d of A.exam.domains) picked.push(...pool.filter((q) => q.domain === d.id).slice(0, Math.round(d.mockCount / chosen.length)));
      picked.push(...pool.filter((q) => !picked.includes(q)));
      ids.push(...shuffle(picked.slice(0, per)).map((q) => q.id));
    }
    ids = ids.slice(0, A.exam.questions);
  } else {
    for (const d of A.exam.domains) ids.push(...shuffle(A.qs.filter((q) => q.domain === d.id)).slice(0, d.mockCount).map((q) => q.id));
    ids = shuffle(ids);
  }
  const order = Object.fromEntries(ids.map((id) => [id, shuffle(A.byId[id].choices.map((c) => c.id))]));
  return { ids, order, answers: {}, flags: {}, idx: 0, startedAt: Date.now(), durationSec: Math.round(A.exam.minutes * 60 * ids.length / A.exam.questions) };
}
routes.mock = () => {
  if (A.p.mock && !A.p.mock.ids.every((id) => A.byId[id])) { A.p.mock = null; saveProgress(); }
  const m = A.p.mock;
  const preview = m || buildMock();
  const short = preview.ids.length < A.exam.questions;
  show(
    el('h1', {}, `模擬試験 ${A.exam.code}`),
    el('div', { class: 'card' },
      el('p', {}, `本番: ${A.exam.questions}問 / ${A.exam.minutes}分 / 合格 720点(スケールドスコア)`),
      el('p', {}, `この模試: ${preview.ids.length}問 / ${Math.round(preview.durationSec / 60)}分`),
      A.exam.scenarioBased && el('p', { class: 'muted' }, `シナリオ ${A.exam.scenariosPerExam} 件をまとめて出題します。`),
      el('p', { class: 'muted' }, '終了するまで正誤と解説は表示されません。開始後は画面を閉じても時計が進みます。'),
      el('p', { class: 'muted' }, '見直しに追加した問題は、正解しても「迷った」として復習に入ります。')),
    short && el('div', { class: 'notice' }, `問題バンクが本番の問題数に足りないため、${preview.ids.length}問に短縮し、制限時間も同じ比率で短くしています。`),
    m ? [el('button', { class: 'btn primary', onclick: () => go('mockrun') }, '受験中の模試を再開'),
         el('button', { class: 'btn', onclick: () => { A.p.mock = null; saveProgress(); go('mock'); } }, '受験中の模試を破棄')]
      : el('button', { class: 'btn primary', onclick: () => { A.p.mock = buildMock(); saveProgress(); go('mockrun'); } }, '開始'),
    A.p.lastMock && el('button', { class: 'btn', onclick: () => go('result') }, '前回の結果を見る'));
};
routes.mockrun = (view) => {
  const m = A.p.mock;
  if (!m) return go('mock');
  const left = () => m.durationSec - (Date.now() - m.startedAt) / 1000;
  if (left() <= 0) return finishMock();
  const timer = el('span', { class: 'timer' });
  const tick = () => { const l = left(); timer.textContent = fmtTime(l); timer.className = 'timer' + (l < 300 ? ' low' : ''); if (l <= 0) finishMock(); };
  bar(timer);
  const answered = m.ids.filter((id) => m.answers[id]?.length).length;

  if (view === 'list') {
    show(
      el('h1', {}, '問題一覧'),
      el('p', { class: 'muted' }, `回答済み ${answered} / ${m.ids.length}、見直し ${Object.values(m.flags).filter(Boolean).length} 件(黄色の枠)`),
      el('div', { class: 'grid' }, m.ids.map((id, i) => el('button', {
        class: [m.answers[id]?.length && 'done', m.flags[id] && 'flag', i === m.idx && 'cur'].filter(Boolean).join(' '),
        onclick: () => { m.idx = i; saveProgress(); go('mockrun'); },
      }, i + 1))),
      answered < m.ids.length && el('div', { class: 'notice' }, `未回答が ${m.ids.length - answered} 問あります。未回答は不正解になります。`),
      el('button', { class: 'btn', onclick: () => go('mockrun') }, '問題に戻る'),
      el('button', { class: 'btn primary', onclick: finishMock }, '試験を終了して採点する'));
  } else {
    const id = m.ids[m.idx], q = A.byId[id];
    const st = { order: m.order[id], selected: m.answers[id] || [], revealed: false, openScenario: m.idx === 0 || A.byId[m.ids[m.idx - 1]].scenarioId !== q.scenarioId };
    const y = window.scrollY;
    const move = (d) => { m.idx = Math.min(m.ids.length - 1, Math.max(0, m.idx + d)); saveProgress(); go('mockrun'); };
    show(
      el('div', { class: 'row' }, el('span', { class: 'muted grow' }, `問 ${m.idx + 1} / ${m.ids.length}`),
        el('button', { class: 'btn small', 'aria-pressed': String(!!m.flags[id]), onclick: () => { m.flags[id] = !m.flags[id]; saveProgress(); go('mockrun', 'keep'); } }, m.flags[id] ? '見直し中 ✓' : '見直しに追加')),
      questionCard(q, st, () => { m.answers[id] = st.selected; saveProgress(); go('mockrun', 'keep'); }),
      el('div', { class: 'foot' }, el('div', { class: 'inner' },
        el('button', { class: 'btn', disabled: m.idx === 0, onclick: () => move(-1) }, '前へ'),
        el('button', { class: 'btn', onclick: () => go('mockrun', 'list') }, '一覧・終了'),
        el('button', { class: 'btn primary', disabled: m.idx === m.ids.length - 1, onclick: () => move(1) }, '次へ'))));
    if (view === 'keep') window.scrollTo(0, y);
  }
  tick(); timerId = setInterval(tick, 1000);
};
function finishMock() {
  const m = A.p.mock;
  if (!m) return go('mock');
  const byDomain = {};
  const detail = m.ids.map((id) => {
    const q = A.byId[id], sel = m.answers[id] || [], ok = sameSet(sel, q.answer);
    const b = (byDomain[q.domain] ??= { n: 0, ok: 0 }); b.n++; if (ok) b.ok++;
    record(q, ok, 'mock', m.flags[id] ? false : null);
    return { id, sel, ok, order: m.order[id] };
  });
  const res = { date: today(), total: m.ids.length, correct: detail.filter((x) => x.ok).length, sec: Math.min(m.durationSec, Math.round((Date.now() - m.startedAt) / 1000)), byDomain };
  A.p.mocks.push(res); A.p.lastMock = { ...res, detail }; A.p.mock = null;
  saveProgress(); go('result');
}
routes.result = (openIdx) => {
  const r = A.p.lastMock;
  if (!r) return go('mock');
  const score = pct(r.correct, r.total), pass = score >= A.exam.passGuidePercent;
  const detail = r.detail.filter((x) => A.byId[x.id]);
  if (typeof openIdx === 'number') {
    const x = detail[openIdx], q = A.byId[x.id];
    return show(
      el('div', { class: 'muted' }, `模試の見直し 問 ${openIdx + 1} / ${detail.length}`),
      questionCard(q, { order: x.order, selected: x.sel, revealed: true }, () => {}),
      el('div', { class: `verdict ${x.ok ? 'ok' : 'ng'}` }, x.ok ? '正解' : x.sel.length ? '不正解' : '未回答'),
      explanation(q, { order: x.order, selected: x.sel, conf: null }),
      el('div', { class: 'foot' }, el('div', { class: 'inner' },
        el('button', { class: 'btn', disabled: openIdx === 0, onclick: () => go('result', openIdx - 1) }, '前へ'),
        el('button', { class: 'btn', onclick: () => go('result') }, '結果へ'),
        el('button', { class: 'btn primary', disabled: openIdx === detail.length - 1, onclick: () => go('result', openIdx + 1) }, '次へ'))));
  }
  show(
    el('h1', {}, `模擬試験の結果 ${A.exam.code}`),
    el('div', { class: 'card' },
      el('div', { class: 'big' }, `${score}%(${r.correct} / ${r.total})`),
      el('div', { class: `meter ${pass ? 'ok' : 'ng'}` }, el('i', { style: `width:${score}%` })),
      el('p', {}, pass ? `目安の ${A.exam.passGuidePercent}% 以上です。` : `目安の ${A.exam.passGuidePercent}% に届いていません。`),
      el('p', { class: 'muted' }, `所要時間 ${fmtTime(r.sec)}。本番のスケールドスコア(720点で合格)への換算式は公開されていないため、正答率で表示しています。`)),
    domainTable(A.exam.domains.filter((d) => r.byDomain[d.id]).map((d) => ({ d, ...r.byDomain[d.id] }))),
    el('h2', {}, '問題ごとの見直し'),
    el('div', { class: 'grid' }, detail.map((x, i) => el('button', { class: x.ok ? 'ok' : 'ng', onclick: () => go('result', i) }, i + 1))),
    el('button', { class: 'btn primary', onclick: () => go('home') }, 'ホームへ'));
};

// ---------- 成績 ----------
function domainTable(rows) {
  return el('div', { class: 'card' }, el('table', {},
    el('tr', {}, el('th', {}, 'ドメイン'), el('th', { class: 'num' }, '正解'), el('th', { class: 'num' }, '正答率')),
    rows.map((r) => el('tr', {},
      el('td', {}, r.d.ja, el('div', { class: 'muted' }, `配点 ${r.d.weight}%${r.note ? ' ・ ' + r.note : ''}`),
        el('div', { class: `meter ${r.n && r.ok / r.n < 0.6 ? 'ng' : ''}` }, el('i', { style: `width:${pct(r.ok, r.n)}%` }))),
      el('td', { class: 'num' }, `${r.ok} / ${r.n}`), el('td', { class: 'num' }, r.n ? `${pct(r.ok, r.n)}%` : '—')))));
}
// 確信度つきのログを全体とドメイン別に数える(問題が消えていたら飛ばす)
function confStat() {
  const blank = () => ({ rated: 0, sureOk: 0, unsureOk: 0, sureNg: 0, unsureNg: 0 });
  const all = blank(), byDomain = {};
  for (const x of A.p.log) {
    const dom = A.byId[x.q]?.domain;
    if (x.c == null || !dom) continue;
    const key = x.c === 1 ? (x.ok ? 'sureOk' : 'sureNg') : (x.ok ? 'unsureOk' : 'unsureNg');
    for (const b of [all, (byDomain[dom] ??= blank())]) { b.rated++; b[key]++; }
  }
  return { all, byDomain };
}
routes.stats = () => {
  const days = {};
  for (const x of A.p.log) { const d = (days[x.d] ??= { n: 0, ok: 0 }); d.n++; d.ok += x.ok; }
  const dates = Object.keys(days).sort().slice(-14).reverse();
  const tot = A.p.log.reduce((s, x) => s + x.ok, 0);
  const cs = confStat(), ca = cs.all;
  show(
    el('h1', {}, `成績 ${A.exam.code}`),
    el('div', { class: 'card' }, el('div', { class: 'big' }, A.p.log.length ? `${pct(tot, A.p.log.length)}%` : '—'),
      el('div', { class: 'muted' }, `通算 ${tot} / ${A.p.log.length} 回正解 ・ ${Object.keys(A.p.answers).length} / ${A.qs.length} 問に着手`),
      el('div', { class: 'muted' }, ca.rated > 0
        ? `確信度を記録した ${ca.rated} 回: 確信ありで正解 ${pct(ca.sureOk, ca.rated)}%、迷って正解 ${ca.unsureOk} 回、確信ありで不正解 ${ca.sureNg} 回`
        : '確信度の記録はまだありません。')),
    el('h2', {}, 'ドメイン別'),
    domainTable(A.exam.domains.map((d) => { const s = domainStat(d.id), c = cs.byDomain[d.id];
      const note = [`${s.seen} / ${s.total} 問に着手`, c?.unsureOk > 0 && `迷って正解 ${c.unsureOk} 回`, c?.sureNg > 0 && `思い込み ${c.sureNg} 回`].filter(Boolean).join(' ・ ');
      return { d, n: s.n, ok: s.ok, note }; })),
    el('h2', {}, '日別(直近14日)'),
    el('div', { class: 'card' }, dates.length ? el('table', {},
      el('tr', {}, el('th', {}, '日付'), el('th', { class: 'num' }, '回答'), el('th', { class: 'num' }, '正答率')),
      dates.map((d) => el('tr', {}, el('td', {}, d), el('td', { class: 'num' }, days[d].n), el('td', { class: 'num' }, `${pct(days[d].ok, days[d].n)}%`)))) : el('p', { class: 'muted' }, 'まだ記録がありません。')),
    el('h2', {}, '模擬試験の履歴'),
    el('div', { class: 'card' }, A.p.mocks.length ? el('table', {},
      el('tr', {}, el('th', {}, '日付'), el('th', { class: 'num' }, '正解'), el('th', { class: 'num' }, '正答率')),
      [...A.p.mocks].reverse().map((m) => el('tr', {}, el('td', {}, m.date), el('td', { class: 'num' }, `${m.correct} / ${m.total}`), el('td', { class: 'num' }, `${pct(m.correct, m.total)}%`)))) : el('p', { class: 'muted' }, 'まだ受験していません。')),
    el('button', { class: 'btn primary', onclick: () => go('home') }, 'ホームへ'));
};

// ---------- 設定 ----------
routes.settings = (msg) => {
  const box = el('textarea', { 'aria-label': '学習記録の JSON', placeholder: '書き出した JSON をここに貼り付けて「読み込む」を押す' });
  let armed = false;
  const dateRow = (cert, label) => {
    const input = el('input', { type: 'date', value: settings.examDates[cert] || (cert === A.cert ? A.exam.examDate || '' : '') });
    input.addEventListener('change', async () => {
      if (!input.value) return;
      settings.examDates[cert] = input.value; saveSettings();
      const p = cert === A.cert ? A.p : load('progress:' + cert, null);
      if (p) { p.day = null; if (cert === A.cert) saveProgress(); else save('progress:' + cert, p); } // 出題量を計算し直す
      go('settings', '試験日を保存しました。今日の出題量を計算し直します。');
    });
    return el('div', { class: 'row' }, el('span', { class: 'grow' }, label), input);
  };
  show(
    el('h1', {}, '設定'),
    msg && el('div', { class: 'notice' }, msg),
    el('div', { class: 'card' }, el('strong', {}, '試験日'),
      el('p', { class: 'muted' }, '試験日までに全問を一巡できるよう、毎日の出題量を決めます。'),
      dateRow('developer', 'Developer (CCDV-F)'), dateRow('developer-pro', 'Developer Professional (CCDV-P)'), dateRow('architect', 'Architect (CCAR-F)'), dateRow('architect-pro', 'Architect Professional (CCAR-P)'), dateRow('associate', 'Associate (CCAO-F)')),
    el('div', { class: 'card' }, el('strong', {}, '学習記録の書き出し・読み込み'),
      el('p', { class: 'muted' }, '記録は端末ごとに保存されます。別の端末に移すときは、書き出した文字列をコピーして移行先で読み込みます。すべての資格の記録が対象です。'),
      box,
      el('button', { class: 'btn small', onclick: () => {
        box.value = JSON.stringify({ app: 'ccq', v: 1, settings, progress: Object.fromEntries(CERTS.map((c) => [c, c === A.cert ? A.p : load('progress:' + c, emptyProgress())])) });
        box.select(); navigator.clipboard?.writeText(box.value).catch(() => {});
      } }, '書き出す(コピー)'),
      el('button', { class: 'btn small', onclick: async () => {
        try {
          const data = JSON.parse(box.value);
          if (data.app !== 'ccq' || !data.progress) throw new Error('形式が違います');
          for (const c of CERTS) if (data.progress[c]) save('progress:' + c, { ...emptyProgress(), ...data.progress[c] });
          Object.assign(settings.examDates, data.settings?.examDates); saveSettings();
          await loadCert(A.cert); go('settings', '読み込みました。');
        } catch (e) { go('settings', `読み込めませんでした: ${e.message}`); }
      } }, '読み込む')),
    el('div', { class: 'card' }, el('strong', {}, `${A.exam.code} の記録を消去`),
      el('p', { class: 'muted' }, '表示中の資格の学習記録と模試履歴を削除します。元に戻せません。'),
      el('button', { class: 'btn small', onclick: (e) => {
        if (!armed) { armed = true; e.target.textContent = 'もう一度押すと消去します'; return; }
        A.p = emptyProgress(); saveProgress(); go('settings', '消去しました。');
      } }, '消去する')),
    el('button', { class: 'btn primary', onclick: () => go('home') }, 'ホームへ'));
};

// ---------- 起動 ----------
(async () => {
  try {
    await loadCert(CERTS.includes(settings.cert) ? settings.cert : 'developer');
    go('home');
  } catch (e) {
    show(el('div', { class: 'notice' }, `問題データを読み込めませんでした(${e.message})。通信状態を確認して再読み込みしてください。`));
  }
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
