// 問題バンクの検証。使い方: node scripts/validate.mjs
import { readFileSync, existsSync } from 'node:fs';

const errors = [];
const err = (m) => errors.push(m);
const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'));
const ids = new Set();

for (const cert of ['developer', 'developer-pro', 'architect', 'architect-pro', 'associate']) {
  const exam = readJson(`exams/${cert}.json`);
  const weight = exam.domains.reduce((s, d) => s + d.weight, 0);
  if (Math.abs(weight - 100) > 0.5) err(`${cert}: 配点の合計が ${weight}`);
  const mockSum = exam.domains.reduce((s, d) => s + d.mockCount, 0);
  if (mockSum !== exam.questions) err(`${cert}: mockCount の合計 ${mockSum} が問題数 ${exam.questions} と不一致`);

  // トピック(公式資料の概要)。問題の topics から参照される
  const tpath = `topics/${cert}.json`;
  const topics = new Set();
  if (existsSync(tpath)) {
    for (const t of readJson(tpath)) {
      const at = `${tpath} ${t.id}`;
      if (!t.id || topics.has(t.id)) err(`${at}: id がない、または重複`);
      topics.add(t.id);
      if (!t.title || !t.summary) err(`${at}: title / summary がない`);
      if (!Array.isArray(t.points) || !t.points.length || t.points.some((x) => typeof x !== 'string' || !x)) err(`${at}: points が不正`);
      if (!Array.isArray(t.sources) || !t.sources.length || t.sources.some((x) => !x.title || !/^https:\/\//.test(x.url ?? ''))) err(`${at}: sources が不正`);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(t.checked ?? '')) err(`${at}: checked が日付でない`);
    }
  }
  // 体系学習ページの材料(learn/<資格>.json)。分野とタスクに割り当てたトピックが実在し、全トピックが載ること
  const lpath = `learn/${cert}.json`;
  if (existsSync(lpath)) {
    const learn = readJson(lpath);
    const placed = new Set();
    const taskIds = new Set();
    for (const d of learn.domains ?? []) {
      if (!exam.domains.some((x) => x.id === d.domain)) err(`${lpath}: 分野 ${d.domain} が exams/${cert}.json にない`);
      for (const t of d.tasks ?? []) {
        if (!t.id || taskIds.has(t.id)) err(`${lpath}: タスク id がない、または重複 ${t.id}`);
        taskIds.add(t.id);
        if (!t.name || !t.ja) err(`${lpath} ${t.id}: name / ja がない`);
        if (!Array.isArray(t.topics) || !t.topics.length) err(`${lpath} ${t.id}: topics がない`);
        for (const id of t.topics ?? []) { if (!topics.has(id)) err(`${lpath} ${t.id}: トピック ${id} が ${tpath} にない`); placed.add(id); }
      }
    }
    if (new Set((learn.domains ?? []).map((d) => d.domain)).size !== exam.domains.length) err(`${lpath}: 分野の数が exams/${cert}.json と合わない`);
    for (const t of topics) if (!placed.has(t)) err(`${lpath}: トピック ${t} がどのタスクにもない`);
    for (const s of learn.scenarios ?? []) if (exam.scenarioBased && !readJson(`questions/${cert}/scenarios.json`).some((x) => x.id === s.id)) err(`${lpath}: シナリオ ${s.id} がない`);
  }

  const usedTopics = new Set();
  const skillCount = {};
  let withTopics = 0;

  let scenarios = {};
  if (exam.scenarioBased || exam.hasScenarios) {
    for (const s of readJson(`questions/${cert}/scenarios.json`)) {
      if (!s.id || !s.title || !s.text) err(`${cert}: シナリオの項目不足 ${s.id}`);
      scenarios[s.id] = 0;
    }
  }

  console.log(`\n${exam.code} ${exam.name}`);
  let total = 0;
  for (const d of exam.domains) {
    const path = `questions/${cert}/${d.id}.json`;
    const qs = existsSync(path) ? readJson(path) : [];
    total += qs.length;
    console.log(`  ${String(qs.length).padStart(3)} 問 (模試に必要 ${String(d.mockCount).padStart(2)})  ${d.name}${!exam.scenarioBased && qs.length < d.mockCount ? '  ← 不足' : ''}`);
    for (const q of qs) {
      const at = `${path} ${q.id}`;
      if (!q.id) err(`${path}: id がない`);
      if (ids.has(q.id)) err(`${at}: id が重複`);
      ids.add(q.id);
      if (q.cert !== cert) err(`${at}: cert が ${q.cert}`);
      if (q.domain !== d.id) err(`${at}: domain が ${q.domain}`);
      if (!['single', 'multi'].includes(q.type)) err(`${at}: type が不正`);
      if (!q.stem || !q.explanation) err(`${at}: stem / explanation がない`);
      if (!Array.isArray(q.choices) || q.choices.length < 4) err(`${at}: 選択肢が4つ未満`);
      const cids = (q.choices ?? []).map((c) => c.id);
      if (new Set(cids).size !== cids.length) err(`${at}: 選択肢 id が重複`);
      for (const c of q.choices ?? []) if (!c.text || !c.why) err(`${at}: 選択肢 ${c.id} の text / why がない`);
      if (!Array.isArray(q.answer) || !q.answer.length) err(`${at}: answer がない`);
      for (const a of q.answer ?? []) if (!cids.includes(a)) err(`${at}: answer ${a} が選択肢にない`);
      if (q.type === 'single' && q.answer?.length !== 1) err(`${at}: single なのに正解が ${q.answer?.length} 個`);
      if (q.type === 'multi') {
        if (q.answer?.length < 2) err(`${at}: multi なのに正解が1個`);
        if (!q.stem.includes(`${q.answer?.length}つ`)) err(`${at}: multi の問題文に「${q.answer?.length}つ」がない`);
      }
      if (!Array.isArray(q.refs) || !q.refs.length || q.refs.some((r) => !/^https:\/\//.test(r))) err(`${at}: refs が不正`);
      if (q.topics !== undefined) {
        if (!Array.isArray(q.topics) || !q.topics.length) err(`${at}: topics が不正`);
        else {
          withTopics++;
          for (const t of q.topics) { if (!topics.has(t)) err(`${at}: トピック ${t} が ${tpath} にない`); usedTopics.add(t); }
        }
      }
      // 公式ガイドのスキル(exams の分野に skills がある資格だけ)。全問に、その分野のスキルを 1 つ付ける
      if (d.skills) {
        if (!d.skills.some((s) => s.id === q.skill)) err(`${at}: skill ${q.skill} が分野 ${d.id} のスキルにない`);
        else skillCount[q.skill] = (skillCount[q.skill] ?? 0) + 1;
      } else if (q.skill !== undefined) err(`${at}: スキルの定義がない分野に skill がある`);
      if (exam.hasScenarios && q.scenarioId === null) {
        // 単問(練習と分野別で使い、シナリオの模試には出ない)
      } else if (exam.scenarioBased || exam.hasScenarios) {
        if (!(q.scenarioId in scenarios)) err(`${at}: scenarioId ${q.scenarioId} がない`);
        else scenarios[q.scenarioId]++;
      } else if (q.scenarioId) err(`${at}: シナリオ形式でない試験に scenarioId がある`);
    }
  }
  console.log(`  計 ${total} 問`);
  const thin = exam.domains.flatMap((d) => (d.skills ?? []).filter((s) => (skillCount[s.id] ?? 0) < 3).map((s) => `${s.id} ${skillCount[s.id] ?? 0}`));
  if (exam.domains.some((d) => d.skills)) console.log(`  スキル ${exam.domains.reduce((n, d) => n + (d.skills?.length ?? 0), 0)} 個。3 問未満: ${thin.length ? thin.join('、') : 'なし'}`);
  if (topics.size) {
    console.log(`  トピック ${topics.size} 件。トピック付きの問題 ${withTopics} / ${total} 問`);
    if (withTopics !== total) err(`${cert}: トピックのない問題が ${total - withTopics} 問ある(${tpath} がある資格では全問に必要)`);
    for (const t of topics) if (!usedTopics.has(t)) err(`${tpath} ${t}: どの問題からも参照されていない`);
  }
  for (const [s, n] of Object.entries(scenarios)) console.log(`  シナリオ ${s}: ${n} 問`);
}

if (errors.length) {
  console.error(`\n${errors.length} 件のエラー`);
  for (const e of errors) console.error('  ' + e);
  process.exit(1);
}
console.log('\n問題バンクは正常です');
