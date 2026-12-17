// 純粋なロジック（採点・ゲーム判定）。DBに依存しない。

// 配点などの初期値（管理者画面の「設定」で変更できる）
export const CFG_DEFAULT = {
  r1Max: 10,            // R1: 出題直後に正解したときの得点
  r1Min: 5,             // R1: 制限時間ぎりぎりで正解したときの得点
  limitSec: 20,         // R1: 制限時間の初期値（秒）
  teamSize: 5,          // チームの定員
  teamRankPts: [600, 500, 400, 300, 200, 100], // R2: チーム順位ごとの得点（同点は同順位・同点）
  pickCount: 10,        // R2: 選ぶ道具の数
  nasaPer: 5,           // NASA：正解の道具を1個当てるごとの得点（チーム全員に）
  spotExtra: 3,         // R2: 間違い探しの〇の上限 = 正解数 + spotExtra
  spotRadius: 0.04,     // R2: 間違い探しの正解判定の半径（画像の幅に対する割合）
  giftMul: 1,           // R3: ゲーム内得点にかける倍率
  giftTurnSec: 60,      // R3: 1手の制限時間（秒）。時間切れはランダム
  lineEmoji: true,      // おでこ整列：数字の代わりに、絵文字（動物・文房具など）を実物の大きさ順に並べる
  lineHard: true,       // おでこ整列：小数・負の数・π を混ぜた、比べにくい数にする
  lineSec: 180,         // おでこ整列：制限時間の初期値（秒）
  lineWin: 10,          // おでこ整列：成功したチームのメンバー全員への得点（失敗は0）
  minorSec: 20,         // 少数決：1問の制限時間（秒）
  minorRounds: 5,       // 少数決：ラウンド数
  minorSurvive: 5,      // 少数決：1ラウンド生き残るごとの得点
  minorFinal: 10,       // 少数決：最後まで生き残った人へのボーナス
  r4WrongZero: true,    // R4：不正解なら持ち点を0にする（OFF＝賭けた分だけ減る）
  showRank: true,       // 参加者の結果画面に「現在◯位」を出す
  testMode: false,      // テストモード：参加者画面に「ログイン画面に戻る」ボタンを出す
};

export const ITEMS = {
  allin: { emoji: '🎰', ja: '強制オールイン' },
  steal: { emoji: '🦝', ja: '横取り' },
  ride:  { emoji: '🤝', ja: '便乗' },
};

export const toArr = v => v == null ? [] : (Array.isArray(v) ? v : Object.values(v)).filter(x => x != null);
export const sum = obj => Object.values(obj || {}).reduce((s, v) => s + (Number(v) || 0), 0);

// 全員のランキング（合計点の降順、同点は正解した問題の合計回答時間が短い順）
export function ranking(users, points, ctime) {
  return Object.keys(users || {}).map(id => ({
    id, name: users[id].name, team: users[id].team ?? null,
    total: sum(points?.[id]), ctime: sum(ctime?.[id]),
  })).sort((a, b) => b.total - a.total || a.ctime - b.ctime || a.id.localeCompare(b.id));
}

// R1：早く正解するほど高得点（直線的に減る）
export function r1Score(ms, limitSec, cfg) {
  const r = Math.min(Math.max(ms, 0) / (limitSec * 1000), 1);
  return Math.round(cfg.r1Max - (cfg.r1Max - cfg.r1Min) * r);
}

// 練習(0)・R1(1) の採点。results[id] = {res:'ok'|'ng'|'none', pts}
export function gradeNormal(q, userIds, answers, correct, cfg) {
  const deltas = {}, ctimes = {}, results = {};
  for (const id of userIds) {
    const a = answers?.[id];
    if (!a) { deltas[id] = 0; results[id] = { res: 'none', pts: 0 }; continue; }
    const ms = a.t - q.startAt;
    const ok = a.c === correct && (!q.limit || ms <= q.limit * 1000 + 1500);
    const pts = ok && q.round !== 0 ? r1Score(ms, q.limit || cfg.limitSec, cfg) : 0;
    deltas[id] = pts; results[id] = { res: ok ? 'ok' : 'ng', pts, ms };
    if (ok && q.round !== 0) ctimes[id] = ms;
  }
  return { deltas, ctimes, results };
}

// R4：totals = R4の前の持ち点、items = {allin:{holder,target}, steal:..., ride:...}
// 賭け金は 0〜持ち点 なので、持ち点が0未満になることはない
export function gradeR4(userIds, answers, correct, totals, items) {
  const bet = {}, base = {}, extra = {}, deltas = {}, results = {};
  const allinT = items?.allin?.target;
  for (const id of userIds) {
    const a = answers?.[id];
    const maxBet = Math.max(totals[id] || 0, 0);
    let b = a ? Math.min(Math.max(Math.round(a.bet || 0), 0), maxBet) : 0;
    if (allinT === id) b = maxBet;                 // 1. 強制オールイン
    bet[id] = b;
    const ok = !!a && a.c === correct;             // 未回答は不正解扱い
    base[id] = ok ? b : -b;                        // 2. 正誤で加減
    results[id] = { res: a ? (ok ? 'ok' : 'ng') : 'none' };
  }
  const st = items?.steal, rd = items?.ride;       // 3. 横取り・便乗
  if (st?.holder && st?.target && base[st.target] < 0)
    extra[st.holder] = (extra[st.holder] || 0) + Math.floor(-base[st.target] / 2);
  if (rd?.holder && rd?.target && base[rd.target] > 0)
    extra[rd.holder] = (extra[rd.holder] || 0) + Math.floor(base[rd.target] / 2);
  for (const id of userIds) {
    deltas[id] = (base[id] || 0) + (extra[id] || 0);
    results[id].pts = deltas[id];
  }
  return { bet, base, extra, deltas, results };
}

// チーム順位 → 得点（同点は同順位・同じ得点）
export function rankPoints(teamScores, table) {
  const ids = Object.keys(teamScores).sort((a, b) => teamScores[b] - teamScores[a]);
  const pts = {}, rank = {};
  ids.forEach((tid, i) => {
    rank[tid] = (i > 0 && teamScores[tid] === teamScores[ids[i - 1]]) ? rank[ids[i - 1]] : i + 1;
    pts[tid] = table[rank[tid] - 1] ?? 0;
  });
  return { pts, rank };
}

// NASA：選んだ道具のうち、正解（点数 > 0）の道具の数
export const toolHits = (picks, toolPts) => toArr(picks).filter(i => Number(toolPts?.[i]) > 0).length;
export const toolScore = (picks, toolPts) => toArr(picks).reduce((s, i) => s + (Number(toolPts?.[i]) || 0), 0);

// 間違い探し：正しく見つけた数（1つの〇は1つの正解にだけ対応）
export function spotCount(marks, answers, radius, aspect = 1) {
  const ms = toArr(marks), used = new Set();
  let n = 0;
  for (const a of toArr(answers)) {
    const i = ms.findIndex((m, k) => !used.has(k) && Math.hypot(m.x - a.x, (m.y - a.y) * aspect) <= radius);
    if (i >= 0) { used.add(i); n++; }
  }
  return n;
}

// ---- R3 プレゼント選び（旧：爆弾回避） ----
// 1〜10のプレゼントのどれかに💣を仕掛け、相手が1つ開ける。💣ならその人の得点は0に戻る（ゲームは続く）。
export const other = s => s === 'a' ? 'b' : 'a';
export const remaining = g => [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].filter(n => !g.used?.['n' + n]);

export function giftNew(a, b, firstSetter) {
  return { a, b, setter: firstSetter, phase: 'set', turn: 1,
    score: { a: 0, b: 0 }, bombs: { a: 0, b: 0 }, used: {}, log: [], pos: null, over: false };
}

export function giftSet(g0, n) {
  const g = structuredClone(g0);
  if (g.over || g.phase !== 'set' || !remaining(g).includes(n)) return null;
  g.pos = n; g.phase = 'pick';
  return g;
}

function take(g, side, n, final = false) {
  const isBomb = n === g.pos;
  g.used = g.used || {}; g.used['n' + n] = true;
  if (isBomb) { g.score[side] = 0; g.bombs[side] = (g.bombs[side] || 0) + 1; } else g.score[side] += n;
  g.log = toArr(g.log);
  g.log.push({ turn: g.turn, side, num: n, bomb: isBomb, cum: g.score[side], pos: g.pos, final });
}

export function giftPick(g0, n) {
  const g = structuredClone(g0);
  g.score = g.score || { a: 0, b: 0 }; g.bombs = g.bombs || { a: 0, b: 0 };
  const rem = remaining(g);
  if (g.over || g.phase !== 'pick' || !rem.includes(n)) return null;
  const picker = other(g.setter);
  take(g, picker, n);
  if (rem.length === 2) take(g, g.setter, rem.find(x => x !== n), true);   // 最終ターン：残り1つは仕掛けた側へ
  g.lastPos = g.pos; g.lastPick = n; g.pos = null;
  if (remaining(g).length === 0) { g.over = true; g.phase = 'over'; }
  else { g.setter = picker; g.turn++; g.phase = 'set'; }
  return g;
}

// 時間切れ時のランダム手
export function giftAuto(g, rnd = Math.random()) {
  const rem = remaining(g);
  const n = rem[Math.floor(rnd * rem.length)];
  return g.phase === 'set' ? giftSet(g, n) : giftPick(g, n);
}

// ---- おでこ整列 ----
// チームごとに 1〜100 の数字を重複なしで割り振る
export function lineDeal(members, rnd = Math.random) {
  const pool = Array.from({ length: 100 }, (_, i) => i + 1), out = {};
  for (const k of members) out[k] = pool.splice(Math.floor(rnd() * pool.length), 1)[0];
  return out;
}
// 難しいモード：近い値どうしのグループから選ぶので、ぱっと見では大小が分かりにくい
// [表示, 値]。表示は「22/7」なら分数、「√10」「π」「e²」などはそのまま大きく出す
export const LINE_POOL = [     // ぱっと見で読めるが、比べるのに一瞬迷う組み合わせ（√・分数・e は使わない）
  [['π', Math.PI], ['3.14', 3.14], ['3.2', 3.2], ['3.09', 3.09], ['3.1', 3.1], ['3.15', 3.15]],
  [['0.5', 0.5], ['0.45', 0.45], ['0.05', 0.05], ['0.48', 0.48], ['0.55', 0.55]],
  [['1.9', 1.9], ['1.09', 1.09], ['1.19', 1.19], ['1.91', 1.91], ['1.1', 1.1]],
  [['9.9', 9.9], ['9.09', 9.09], ['10', 10], ['9.99', 9.99], ['10.1', 10.1]],
  [['6.6', 6.6], ['6.06', 6.06], ['6.66', 6.66], ['6.65', 6.65], ['6.7', 6.7]],
  [['12', 12], ['1.2', 1.2], ['0.12', 0.12], ['21', 21], ['2.1', 2.1]],
  [['−1.5', -1.5], ['−1.05', -1.05], ['−1.55', -1.55], ['−1.1', -1.1], ['−0.5', -0.5]],
  [['−3', -3], ['−3.2', -3.2], ['−π', -Math.PI], ['−3.09', -3.09], ['−2.9', -2.9]],
];
export function lineDealHard(members, rnd = Math.random) {
  const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const picks = [];
  for (const g of shuffle(LINE_POOL)) {
    if (picks.length >= members.length) break;
    const take = Math.min(members.length - picks.length, 2 + Math.floor(rnd() * 2));   // 1グループから2〜3個
    for (const [d, v] of shuffle(g)) {
      if (picks.filter(p => p.grp === g).length >= take) break;
      if (picks.every(p => Math.abs(p.v - v) > 1e-6)) picks.push({ d, v, grp: g });
    }
  }
  const out = {}; shuffle(picks).slice(0, members.length).forEach((p, i) => { out[members[i]] = { d: p.d, v: p.v }; });
  return out;
}
// 絵文字モード：実物の大きさ順（あいまいな組み合わせは入れていない）。live＝生き物
export const LINE_EMOJI = [
  ['🦠', '微生物', 'Microbe', '微生物', 1], ['🐜', 'アリ', 'Ant', '蚂蚁', 1], ['🐝', 'ハチ', 'Bee', '蜜蜂', 1], ['📎', 'クリップ', 'Paper clip', '回形针', 0],
  ['🐭', 'ネズミ', 'Mouse', '老鼠', 1], ['✏️', '鉛筆', 'Pencil', '铅笔', 0], ['📏', '定規', 'Ruler', '尺子', 0], ['🐈', 'ネコ', 'Cat', '猫', 1],
  ['🐕', 'イヌ', 'Dog', '狗', 1], ['🚲', '自転車', 'Bicycle', '自行车', 0], ['🐄', 'ウシ', 'Cow', '牛', 1], ['🚗', '車', 'Car', '汽车', 0],
  ['🐘', 'ゾウ', 'Elephant', '大象', 1], ['🚌', 'バス', 'Bus', '公交车', 0], ['🐋', 'クジラ', 'Whale', '鲸', 1], ['✈️', '飛行機', 'Airplane', '飞机', 0],
  ['🗼', 'タワー', 'Tower', '塔', 0], ['🏔️', '山', 'Mountain', '山', 0], ['🌍', '地球', 'Earth', '地球', 0], ['☀️', '太陽', 'Sun', '太阳', 0],
];
const BIKE = LINE_EMOJI.findIndex(x => x[0] === '🚲');
export function lineDealEmoji(members, rnd = Math.random) {
  const idx = LINE_EMOJI.map((_, i) => i);
  for (let i = idx.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [idx[i], idx[j]] = [idx[j], idx[i]]; }
  const out = {}; members.forEach((k, i) => { const v = idx[i % idx.length], x = LINE_EMOJI[v]; out[k] = { e: x[0], ja: x[1], en: x[2], zh: x[3], v }; });
  return out;
}
// 絵文字のヒント：生き物の数 → 自転車より大きいものの数 → 一番小さいもの
export function lineHintsEmoji(vals) {
  const v = toArr(vals).map(Number); if (!v.length) return [];
  const live = v.filter(i => LINE_EMOJI[i]?.[4]).length, big = v.filter(i => i > BIKE).length, sm = LINE_EMOJI[Math.min(...v)];
  return [
    { ja: `生き物は ${live} 人`, en: `${live} ${live === 1 ? 'person has' : 'people have'} a living thing`, zh: `生物有 ${live} 个` },
    { ja: `自転車🚲より大きいものは ${big} 人`, en: `${big} ${big === 1 ? 'thing is' : 'things are'} bigger than a bicycle🚲`, zh: `比自行车🚲大的有 ${big} 个` },
    { ja: `一番小さいのは ${sm[0]}`, en: `The smallest is ${sm[0]}`, zh: `最小的是 ${sm[0]}` },
  ];
}
export const isEmojiNum = x => typeof x === 'object' && x && 'e' in x;
export const lineVal = x => (typeof x === 'object' && x ? Number(x.v) : Number(x));
export const lineShow = x => (isEmojiNum(x) ? `${x.e} ${x.ja}` : typeof x === 'object' && x ? String(x.d) : String(x));

// ヒント3つ（弱い順）
export function lineHints(nums) {
  const v = toArr(nums).map(Number);
  if (!v.length) return [];
  const tot = v.reduce((a, b) => a + b, 0), diff = Math.max(...v) - Math.min(...v);
  if (v.every(Number.isInteger)) {          // 整数モード：奇数の人数 → 最大と最小の差 → 合計
    const odd = v.filter(x => x % 2).length, d10 = Math.floor(diff / 10) * 10, s10 = Math.floor(tot / 10) * 10;
    return [
      { ja: `奇数は ${odd} 人`, en: `${odd} ${odd === 1 ? 'person has' : 'people have'} an odd number`, zh: `奇数有 ${odd} 个` },
      d10 ? { ja: `一番大きい数 − 一番小さい数 は ${d10} 以上`, en: `Largest − smallest ≥ ${d10}`, zh: `最大数 − 最小数 ≥ ${d10}` }
        : { ja: '一番大きい数 − 一番小さい数 は 10 未満', en: 'Largest − smallest < 10', zh: '最大数 − 最小数 < 10' },
      { ja: `全員の合計は ${s10} 以上`, en: `Sum of all numbers ≥ ${s10}`, zh: `所有数字之和 ≥ ${s10}` },
    ];
  }
  // 難しいモード：ある整数より大きい人数 → 最大と最小の差 → 合計
  const s = [...v].sort((a, b) => a - b), T = Math.round(s[Math.floor(s.length / 2)]), gt = v.filter(x => x > T).length;
  const d1 = Math.floor(diff), s1 = Math.floor(tot);
  return [
    { ja: `${T} より大きい数は ${gt} 人`, en: `${gt} ${gt === 1 ? 'person has' : 'people have'} a number greater than ${T}`, zh: `大于 ${T} 的数有 ${gt} 个` },
    d1 ? { ja: `一番大きい数 − 一番小さい数 は ${d1} 以上`, en: `Largest − smallest ≥ ${d1}`, zh: `最大数 − 最小数 ≥ ${d1}` }
      : { ja: '一番大きい数 − 一番小さい数 は 1 未満', en: 'Largest − smallest < 1', zh: '最大数 − 最小数 < 1' },
    { ja: `全員の合計は ${s1} 以上`, en: `Sum of all numbers ≥ ${s1}`, zh: `所有数字之和 ≥ ${s1}` },
  ];
}

// ---- 少数決サバイバル ----
// alive = 判定時点の生き残り, votes = {id: {c:'A'|'B'}}
// 人数が少ない側だけ生き残る。同数・全員同じ側なら誰も脱落しない。時間内に答えなかった人は必ず脱落。
export function minorJudge(alive, votes) {
  const n = { A: 0, B: 0 }, pick = {};
  for (const k of alive) { const c = votes?.[k]?.c; if (c === 'A' || c === 'B') { n[c]++; pick[k] = c; } }
  const win = n.A && n.B && n.A !== n.B ? (n.A < n.B ? 'A' : 'B') : null;
  const out = alive.filter(k => !pick[k] || (win && pick[k] !== win));
  return { a: n.A, b: n.B, win, out, pick };
}
// 各自の生き残ったラウンド数（players: 参加者, out: {id: 脱落したラウンド番号}, rounds: 判定済みのラウンド数）
export function minorScore(players, out, rounds, cfg) {
  const res = {};
  for (const k of players) {
    const o = out?.[k];
    const surv = o ? o - 1 : rounds;                 // ラウンド o で脱落 → それより前の o-1 ラウンドを生き残った
    const fin = !o && rounds > 0;
    res[k] = { surv, fin, pts: surv * cfg.minorSurvive + (fin ? cfg.minorFinal : 0) };
  }
  return res;
}
