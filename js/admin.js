// 管理者画面（当日の進行順に、上から押していけばいい作り）
import { db, TS, MOCK, auth } from './db.js';
import { ADMIN_EMAILS } from './config.js';
import { CFG_DEFAULT, toArr, sum, ranking, gradeNormal, gradeR4, r1Score, rankPoints, toolScore, toolHits, spotCount,
  other, remaining, giftNew, giftAuto, lineDeal, lineDealHard, lineDealEmoji, lineHintsEmoji, LINE_GENRES, lineGenre, isEmojiNum, lineVal, lineShow, lineHints, minorJudge, minorScore } from './logic.js';
import { RULE_KEYS, RULES_DEFAULT, TITLE_DEFAULT, STAGE_DEFAULT } from './i18n.js';
const stageOf = k => S.rules?.[k]?.stage || STAGE_DEFAULT[k] || '';
const titleOf = k => { const w = esc(S.rules?.[k]?.title || TITLE_DEFAULT[k] || '').split(' ').filter(Boolean); return w.length > 1 ? w.slice(0, -1).join(' ') + ' <em>' + w[w.length - 1] + '</em>' : (w[0] || ''); };
import { esc, teamColor, CHOICE_COLORS, compressImage, patch, fmtSec, fmtN, sid, ukey, tkey, ICON } from './ui.js';

const app = document.getElementById('app');

// ---------- 管理者ログイン（Google）。管理者以外はここで止まる ----------
if (!MOCK) {
  const u = auth.user();
  const isAdmin = u && !u.isAnonymous && ADMIN_EMAILS.map(x => x.toLowerCase()).includes((u.email || '').toLowerCase());
  if (!isAdmin) {
    app.innerHTML = `<div class="login"><div class="brand">Xmas Party<small>ADMIN · ZHOU LAB</small></div>
      <p>${u && !u.isAnonymous ? `<b>${esc(u.email)}</b> は管理者として登録されていません。` : '管理者のGoogleアカウントでログインしてください。'}</p>
      <button class="ab main big" id="glogin">Googleでログイン</button>${u ? '<button class="ab" id="gout">ログアウト</button>' : ''}</div>`;
    document.getElementById('glogin').onclick = async () => { try { await auth.google(); location.reload(); } catch (e) { alert('ログインできませんでした：' + e.message); } };
    document.getElementById('gout')?.addEventListener('click', async () => { await auth.signOut(); location.reload(); });
    await new Promise(() => {});
  }
}

const S = { cfg: CFG_DEFAULT };
const VID = { files: new Map(), el: null, key: null, url: null };   // 投影画面の動画（PCの中のファイル）
const PROJ = new URLSearchParams(location.search).get('proj');   // 投影用ウィンドウ（?proj=line / ?proj=minor）
const L = { page: localStorage.getItem('xmas_admin_page') || 'lobby', spotTeam: '', editQ: null, giftN: null, proj: PROJ };
const KEYS = ['rules', 'timer', 'state', 'users', 'teams', 'pairs', 'points', 'ctime', 'config', 'presence', 'questions', 'r4items', 'tools', 'secret', 'spot', 'gift', 'results', 'line', 'minor', 'lottery'];
for (const k of KEYS) db.on(k, v => { S[k] = v || {}; if (k === 'config') S.cfg = { ...CFG_DEFAULT, ...(v || {}) }; render(); });
db.on('assets/tools', v => { S.toolAssets = toArr(v); render(); });
db.on('assets/spot', v => { S.spotAsset = v; render(); });
let voteSub = null;          // 少数決：いまのラウンドの投票（管理者だけが見られる）
function watchVotes(rk) {
  if (voteSub?.rk === rk) return;
  voteSub?.off(); S.votes = {};
  voteSub = rk ? { rk, off: db.on('mvotes/' + rk, v => { S.votes = v || {}; render(); }) } : null;
}
let ansSub = null;
function watchAnswers(qid) {
  if (ansSub?.qid === qid) return;
  ansSub?.off(); S.answers = {};
  ansSub = qid ? { qid, off: db.on('answers/' + qid, v => { S.answers = v || {}; render(); }) } : null;
}

// ---------- 小物 ----------
const users = () => S.users || {};
const uids = () => Object.keys(users()).sort();
const name = k => users()[k]?.name ?? '?';
const who = k => k ? `<span class="idb">${esc(sid(k))}</span>${esc(name(k))}` : '—';
const tb = t => t ? `<span class="tb" style="background:${teamColor(t)}">チーム${esc(sid(t))}</span>` : '<span class="muted">—</span>';
const points = () => S.points || {};
const total = k => sum(points()[k]);
const b = (act, label, attrs = '', cls = '') => `<button class="ab ${cls}" data-act="${act}" ${attrs}>${label}</button>`;
const lab = c => c === 'O' ? '○' : c === 'X' ? '×' : c;
const RN = { 0: '練習', 1: '個人戦', 4: '一発逆転' };
const timer = d => `<b data-deadline="${d}"></b>`;
const step = (n, title, desc, actions, st = '') => `<div class="step ${st}"><div class="sn">${st === 'done' ? '✓' : n}</div>
  <div><div class="st">${title}</div>${desc ? `<div class="sd">${desc}</div>` : ''}</div><div class="sa">${actions}</div></div>`;
const box = (title, inner, extra = '') => `<div class="box"><h4>${title}${extra}</h4>${inner}</div>`;
const kpi = (k, v) => `<div class="kpi"><div class="k">${k}</div><div class="v">${v}</div></div>`;
const PHASE_JA = { timer: 'タイマー', lobby: '待機（ID表示）', team: 'チーム作り', pair: 'ペア作り', quiz: '問題', tools: '道具選び', spot: '間違い探し', gift: 'プレゼントゲーム', line: 'おでこ整列', minor: '少数決サバイバル', quizintro: '個人戦（ルール）', end: '終了' };
// ゲームの記録（参加者以外）
const PLAY_DATA = { lottery: null, line: null, minor: null, mvotes: null, points: null, ctime: null, answers: null, results: null, questions: null, tools: null, spot: null, gift: null, teams: null, pairs: null, r4items: null, timer: null };
const playerURL = () => location.href.replace(/admin\.html.*$/, '');

const PAGES = [
  ['grp', '準備', 'prep'], ['q', '問題リスト'], ['mat', 'チーム戦の素材'], ['rules', '見出し・ルール'], ['cfg', '配点・設定'],
  ['grp', '本番', 'live'], ['lobby', '受付'], ['r1', '練習・個人戦'], ['team', 'チーム作り'], ['tools', 'チーム戦・NASAゲーム'], ['line', 'チーム戦・おでこ整列'],
  ['minor', '少数決サバイバル'], ['final', '結果発表'], ['lot', '抽選会'],
  ['grp', 'ツール', 'tool'], ['timer', 'タイマー'], ['people', '参加者・チーム'], ['score', '得点の修正'],
  // 間違い探し・ペア作り・プレゼントゲーム・一発逆転はページから外した（コードは下に残してある）
];
function livePage() {
  const st = S.state || {}, q = S.questions?.[st.qid];
  return { timer: 'timer', lobby: 'lobby', team: 'team', pair: 'pair', tools: 'tools', spot: 'spot', gift: 'gift', line: 'line', minor: 'minor', quizintro: 'r1', end: 'final', quiz: q?.round === 4 ? 'r4' : 'r1' }[st.phase];
}

// ---------- 描画 ----------
function render() {
  const st = S.state || {};
  watchAnswers(st.qid);
  watchVotes(S.minor?.q?.rk);
  if (L.proj) { patch(app, projView()); tick(); syncVideo(); return; }
  if (VID.el) VID.el.style.display = 'none';
  const live = livePage();
  let groups = [], cur = null, pgGrp = 'live', pgLabel = '', pgNo = 0;
  for (const [k, l, gk] of PAGES) { if (k === 'grp') { cur = { l, gk, items: [] }; groups.push(cur); } else cur.items.push([k, l]); }
  const side = `<div class="brand">Xmas Party<small>ADMIN · ZHOU LAB</small></div>` + groups.map(g => `<div class="tg g-${g.gk}"><span class="grp">${g.l}</span>${g.items.map(([k, l], i) => {
    if (L.page === k) { pgGrp = g.gk; pgLabel = g.l; pgNo = i + 1; }
    return `<button class="nav ${L.page === k ? 'on' : ''}" data-act="go" data-p="${k}"><span class="n">${i + 1}</span>${l}${live === k ? '<span class="live">LIVE</span>' : ''}</button>`;
  }).join('')}</div>`).join('');
  const q = S.questions?.[st.qid];
  const nowTxt = PHASE_JA[st.phase] ? PHASE_JA[st.phase] + (st.phase === 'quiz' && q ? `（${RN[q.round]} No.${q.no}）` : st.phase === 'gift' && st.giftGame ? `（ゲーム${st.giftGame}）` : st.phase === 'minor' && S.minor?.q ? `（ラウンド${S.minor.q.r}）` : '') : 'まだ何も表示していません';
  const statusBar = `<div class="status"><span class="now"><i class="dot ${st.phase ? 'on' : ''}"></i>いま参加者の画面：<b>${nowTxt}</b></span>
    <span class="pill">接続中 <b>${Object.keys(S.presence || {}).length}</b> / 登録 <b>${uids().length}</b></span>
    ${MOCK ? '<span class="pill test">ローカルお試しモード</span>' : ''}${S.cfg.testMode ? '<span class="pill test">テストモード ON</span>' : ''}
    ${MOCK ? '' : `<span class="hint" style="margin-left:auto">${esc(auth.user()?.email || '')} ${b('logout', 'ログアウト')}</span>`}</div>`;
  const PG = { lot: pgLot, line: pgLine, minor: pgMinor, rules: pgRules, timer: pgTimer, q: pgQ, mat: pgMat, cfg: pgCfg, lobby: pgLobby, r1: pgR1, team: pgTeam, tools: pgTools, spot: pgSpot, pair: pgPair, gift: pgGift, r4: pgR4, final: pgFinal, people: pgPeople, score: pgScore };
  const flow = PAGES.filter(p => p[0] !== 'grp'), liveKeys = groups.find(g => g.gk === 'live').items.map(x => x[0]);
  const idx = liveKeys.indexOf(L.page), next = idx >= 0 && idx < liveKeys.length - 1 ? flow.find(p => p[0] === liveKeys[idx + 1]) : null;
  const crumb = `<div class="crumb"><span class="gp">${esc(pgLabel.replace(/（.*）/, ''))}</span><span class="cn">${pgNo}</span></div>`;
  const nextBtn = next ? `<div class="nextbar">${b('go', `次へ：${next[1]} →`, `data-p="${next[0]}"`, 'main big')}</div>` : '';
  patch(app, `<div class="adm"><nav class="side">${side}</nav><main class="main g-${pgGrp}">${statusBar}${crumb}${(PG[L.page] || pgLobby)()}${nextBtn}</main></div>`);
  if (L.page === 'mat' || L.page === 'spot') drawSpotAdmin();
  tick();
}
const head = (t, d) => `<h1 class="page-h">${t}</h1><p class="page-d">${d}</p>`;
const phaseBtn = (p, label) => (S.state?.phase === p ? '<span class="ok">✓ 表示中</span>' : b('phase', label || '参加者の画面を切り替える', `data-p="${p}"`, 'main'));

// ===== 準備：問題リスト =====
function pgQ() {
  const ql = S.secret?.qlist || {}, e = L.editQ ? ql[L.editQ] : null;
  const list = Object.entries(ql).sort((a, b) => a[1].no - b[1].no);
  return head('問題リスト', '当日出す問題を、出す順番に登録します。正解を入れておくと、採点ボタンで自動採点されます。<br>問題文・画像はPowerPointで見せます。スマホには A〜D（○×）のボタンだけが出ます。「タイトル」は管理用（採点画面で、どの問題か分かるように）です。')
    + box(e ? `問題を編集（No.${e.no}）` : '問題を追加', `<div class="rowf">
        <label>タイトル <input id="f_title" value="${esc(e?.title || '')}" placeholder="例：サンタクロースの出身地" style="width:16em" data-keep></label>
        <label>ラウンド <select id="f_round" data-keep>${[[1, '個人戦'], [0, '練習（得点なし）']].map(([v, t]) => `<option value="${v}" ${e?.round === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
        <label>形式 <select id="f_type" data-keep><option value="abcd" ${e?.type === 'abcd' ? 'selected' : ''}>A〜D の4択</option><option value="ox" ${e?.type === 'ox' ? 'selected' : ''}>○×</option></select></label>
        <label>正解 <select id="f_cor" data-keep>${['A', 'B', 'C', 'D', 'O', 'X'].map(c => `<option value="${c}" ${e?.correct === c ? 'selected' : ''}>${lab(c)}</option>`).join('')}</select></label>
        <label>動画（任意） <input id="f_video" value="${esc(e?.video || '')}" placeholder="YouTube のリンク / 動画のURL / aha1.mp4" style="width:22em" data-keep></label></div>
      <p class="hint">動画：動画の問題だけ入れます。空欄なら動画なし。出題と同時に投影画面で再生します。次のどれでもOK：<br>
        ① <b>YouTube のリンク</b>（限定公開でOK。いちばん簡単）　② <b>動画ファイルのURL</b>（https://…mp4）<br>
        ③ <b>ファイル名</b>（例 aha1.mp4）：GitHub のリポジトリの <code>videos</code> フォルダに置いた動画、または投影画面で「PCの動画フォルダを選ぶ」で選んだ動画を再生します。</p>
      <p class="hint">制限時間 0 ＝ 時間で締め切らない（締切ボタンで手動）。○×の問題は正解を ○ か × に。</p>
      <div class="rowf">${b('qsave', e ? '💾 変更を保存' : '＋ 追加する', '', 'main')}${e ? b('qcancel', 'キャンセル') : ''}</div>`)
    + box(`登録済み（${list.length}問）`, list.length ? `<div class="scroll"><table class="tbl"><tr><th>No.</th><th>タイトル</th><th>ラウンド</th><th>形式</th><th>正解</th><th>状態</th><th></th></tr>
      ${list.map(([k, x]) => `<tr><td>${x.no}</td><td><b>${esc(x.title || '')}</b>${x.video ? ` <span class="hint">🎬 ${esc(x.video.length > 40 ? x.video.slice(0, 40) + '…' : x.video)}</span>` : ''}</td><td>${RN[x.round]}</td><td>${x.type === 'ox' ? '○×' : 'A〜D'}</td><td><b>${lab(x.correct)}</b></td>
        <td>${S.questions?.[k] ? (S.questions[k].graded ? '採点済' : '出題済') : '<span class="muted">未出題</span>'}</td>
        <td>${b('qedit', '編集', `data-q="${k}"`)} ${b('qdel', '削除', `data-q="${k}"`, 'warn')}</td></tr>`).join('')}</table></div>` : '<p class="muted">まだありません</p>')
    + minorQBox();
}
// 少数決サバイバルの問題（A・B の2択。絵文字か短い言葉）
const mlist = () => Object.entries(S.secret?.mlist || {}).sort((a, b) => a[1].no - b[1].no);
function minorQBox() {
  const list = mlist();
  return box(`少数決サバイバルの問題（${list.length}問・ラウンド数 ${S.cfg.minorRounds}）`, `<p class="hint">A・B の2択です。スマホのボタンと投影画面にそのまま出ます（絵文字がおすすめ。短い言葉も可）。ラウンド数より多めに用意しておくと安心です。</p>
    <div class="rowf"><label>A <input id="m_a" placeholder="例：🐱" style="width:12em" data-keep></label><label>B <input id="m_b" placeholder="例：🐶" style="width:12em" data-keep></label>${b('msave', '＋ 追加する', '', 'main')}</div>
    ${list.length ? `<div class="scroll"><table class="tbl" style="margin-top:10px"><tr><th>No.</th><th>A</th><th>B</th><th>状態</th><th></th></tr>
      ${list.map(([k, x]) => `<tr><td>${x.no}</td><td style="font-size:20px">${esc(x.a)}</td><td style="font-size:20px">${esc(x.b)}</td><td>${S.minor?.used?.[k] ? `ラウンド${S.minor.used[k]}で出題済` : '<span class="muted">未出題</span>'}</td>
        <td>${b('mdel', '削除', `data-m="${k}"`, 'warn')}</td></tr>`).join('')}</table></div>` : '<p class="muted">まだありません</p>'}`);
}

// ===== 準備：R2の素材 =====
function pgMat() {
  const assets = S.toolAssets || [], tp = toArr(S.secret?.toolPts), ans = toArr(S.secret?.spotAns);
  return head('チーム戦の素材', 'NASAゲーム（道具選び）の画像と、どれが正解の道具かを登録します。')
    + box('① NASAゲーム：道具の画像（ファイル名の順に並びます）', `<div class="rowf"><input type="file" id="toolfiles" accept="image/*" multiple> ${b('toolupload', 'アップロード', '', 'main')} ${assets.length ? b('toolclear', '全部消す', '', 'warn') : ''}</div>
      <p class="hint">画像ごとに「名前（スマホに表示）」を入れ、正解の道具（実際に持っていった道具）に ✓ を付けて保存してください。正解を1個当てるごとに、チーム全員に +${fmtN(S.cfg.nasaPer)} 点です（「配点・設定」で変更）。</p>
      <div class="atiles">${assets.map((a, i) => `<div class="atile"><img src="${a.data}"><div class="muted">${String(i + 1).padStart(2, '0')}</div>
        <input id="tl${i}" value="${esc(a.label || '')}" placeholder="名前" data-keep><label class="chk"><input id="tp${i}" type="checkbox" ${+tp[i] > 0 ? 'checked' : ''}> 正解</label></div>`).join('')}</div>
      ${assets.length ? `<div class="rowf" style="margin-top:10px">${b('toolsave', '💾 名前と正解を保存', '', 'main')} <span class="hint">正解の道具：${tp.filter(v => +v > 0).length} 個</span></div>` : ''}`)
;
}
function drawSpotAdmin() {
  const el = document.getElementById('amarks'); if (!el) return;
  const aspect = S.spotAsset?.aspect || 1, r = S.cfg.spotRadius;
  const marks = L.page === 'spot' && L.spotTeam ? toArr(S.spot?.[L.spotTeam]?.marks) : [];
  el.innerHTML = toArr(S.secret?.spotAns).map(a => `<div class="ans" style="left:${a.x * 100}%;top:${a.y * 100}%;width:${r * 200}%;height:${r * 200 / aspect}%"></div>`).join('')
    + marks.map(m => `<div class="mark" style="left:${m.x * 100}%;top:${m.y * 100}%"></div>`).join('');
}

// ===== 準備：ルール =====
function pgRules() {
  const cur = S.rules || {};
  const text = (k, l) => cur[k]?.[l] != null ? cur[k][l] : (RULES_DEFAULT[k]?.[l] || []).join('\n');
  return head('見出し・ルール', '参加者のスマホの各ステージに表示される「ステージ名（見出しの上の小さい文字。Game 1 など）」「見出し（大きい英字）」「説明（その下の1行）」「ルール」です。ステージ名は投影画面にも出ます。空欄なら初期値が表示されます。ルールは1行が1項目です。<br>'
    + '<code>{n}</code> などは設定値に自動で置き換わります：チーム作り・NASAゲーム＝<code>{n}</code>（定員／選ぶ数）、個人戦＝<code>{max}</code> <code>{min}</code>（点数）、少数決＝<code>{n}</code>（ラウンド数）。')
    + RULE_KEYS.map(([k, label]) => box(`${label}${cur[k] ? ' <span class="tb" style="background:var(--gold)">編集済み</span>' : ''}`,
      (k === 'lobby' ? '' : `<div class="rowf" style="margin-bottom:8px"><label>ステージ名 <input id="rg_${k}" value="${esc(cur[k]?.stage || '')}" placeholder="${esc(STAGE_DEFAULT[k] || '')}" style="width:10em" data-keep></label>
        <span class="hint">空欄＝${esc(STAGE_DEFAULT[k] || '')}</span></div>
        <div class="rowf" style="margin-bottom:8px"><label>見出し <input id="rt_${k}" value="${esc(cur[k]?.title || '')}" placeholder="${esc(TITLE_DEFAULT[k] || '')}" style="width:16em" data-keep></label>
        <span class="hint">英語がおすすめ（最後の単語が斜体になります）${k === 'solo' || k === 'practice' ? '。{no} は問題番号' : ''}</span></div>
        <div class="rgrid" style="margin-bottom:10px">${[['ja', '説明（日本語）'], ['en', '説明（English）'], ['zh', '説明（中文）']].map(([l, ln]) => `<label><span class="hint">${ln}</span><input id="rs_${k}_${l}" value="${esc(cur[k]?.['sub_' + l] || '')}" placeholder="空欄＝初期値" data-keep></label>`).join('')}</div>`)
      + `<div class="hint" style="margin-bottom:4px">ルール</div><div class="rgrid">${[['ja', '日本語'], ['en', 'English'], ['zh', '中文']].map(([l, ln]) => `<label><span class="hint">${ln}</span>
        <textarea id="rl_${k}_${l}" rows="5" data-keep>${esc(text(k, l))}</textarea></label>`).join('')}</div>
      <div class="rowf" style="margin-top:8px">${b('rlsave', '💾 保存', `data-k="${k}"`, 'main')} ${cur[k] ? b('rlreset', '初期値に戻す', `data-k="${k}"`, 'warn') : ''}</div>`)).join('');
}

// ===== 準備：配点・設定 =====
const CFG_LABEL = {
  r1Max: ['個人戦', '出題直後に正解したときの得点'], r1Step: ['個人戦', '何秒ごとに1点減るか'], r1Min: ['個人戦', '一番低い得点（正解ならこれより下がらない）'], limitSec: ['個人戦', '（使っていません）'],
  teamSize: ['チーム', 'チームの定員'], teamRankPts: ['チーム戦', 'チーム順位ごとの得点（1位から、カンマ区切り）'], pickCount: ['NASA', '選ぶ道具の数'], nasaPer: ['NASA', '正解の道具を1個当てるごとの得点（チーム全員に）'],
  spotExtra: ['間違い探し', '間違い探し：〇の上限＝正解数＋この数'], spotRadius: ['間違い探し', '間違い探し：正解判定の半径（画像の幅に対する割合）'],
  giftMul: ['R3', 'ゲーム内得点にかける倍率'], giftTurnSec: ['R3', '1手の制限時間（秒）'],
  lineSec: ['おでこ整列', '制限時間の初期値（秒）'], lineEmoji: ['おでこ整列', 'ジャンル制にする（チームごとに1ジャンル：文房具・陸の生き物・海の生き物・乗り物・くだもの・数字。OFF＝全チーム数字）'], lineHard: ['おでこ整列', '「数字」のとき、小数・負の数・π を混ぜる（OFF＝1〜100の整数）'], lineWin: ['おでこ整列', '成功したチームのメンバー全員への得点（失敗は0点）'],
  minorSec: ['少数決', '1問の制限時間（秒）'], minorRounds: ['少数決', 'ラウンド数'], minorSurvive: ['少数決', '1ラウンド生き残るごとの得点'], minorFinal: ['少数決', '最後まで生き残った人へのボーナス'],
  r4WrongZero: ['一発逆転', '不正解なら持ち点を0にする（OFF＝賭けた分だけ減る）'],
  showRank: ['表示', '参加者の結果画面に「現在◯位」を出す'], testMode: ['テスト', 'テストモード（参加者画面に「ログイン画面に戻る」ボタンを出す）'],
};
function pgCfg() {
  const HIDE = ['limitSec', 'spotExtra', 'spotRadius', 'giftMul', 'giftTurnSec', 'teamRankPts', 'r4WrongZero'];   // ページから外したゲームの設定
  const rows = Object.keys(CFG_DEFAULT).filter(k => !HIDE.includes(k)).map(k => {
    const [g, t] = CFG_LABEL[k] || ['', k], v = S.cfg[k];
    const input = typeof CFG_DEFAULT[k] === 'boolean' ? `<label class="chk"><input type="checkbox" id="cfg_${k}" ${v ? 'checked' : ''}> ON</label>`
      : `<input id="cfg_${k}" value="${esc(Array.isArray(v) ? v.join(', ') : v)}" style="width:14em" data-keep>`;
    return `<tr><td class="muted">${g}</td><td>${t}</td><td>${input}</td></tr>`;
  }).join('');
  return head('配点・設定', '得点はすべて0からの加点です（一発逆転で外したときだけ減ります。0未満にはなりません）。')
    + box('配点・設定', `<table class="tbl cfgt">${rows}</table><div class="rowf" style="margin-top:12px">${b('cfgsave', '💾 保存', '', 'main big')} ${b('cfgdefault', '初期値に戻す', '', 'warn')}</div>`)
    + box('データを消す', `<div class="wipes">
        <div class="wipe"><b>① ゲームの記録だけ消す</b><span class="hint">得点・回答・チーム・ペア・ゲーム。参加者はそのまま（同じIDで続けられる）</span>${b('wipeplay', '消す', '', 'warn')}</div>
        <div class="wipe"><b>② 参加者も含めて消す（リハーサル後におすすめ）</b><span class="hint">①＋参加者。全員ログイン画面に戻り、IDは 01 から。問題・画像・ルール・設定は残る</span>${b('wipepeople', '消す', '', 'warn')}</div>
        <div class="wipe"><b>③ すべて消す</b><span class="hint">問題リスト・画像・ルール・設定も含めて全部</span>${b('wipe', '消す', '', 'warn')}</div></div>
      <div class="rowf" style="margin-top:12px">${b('backup', '⬇ 消す前にバックアップ（JSON）')}</div>
`);
}

// ===== 本番：受付 =====
function pgLobby() {
  const url = playerURL();
  return head('受付', '参加者にURL（またはQRコード）を開いてもらい、ニックネームを登録してもらいます。登録するとIDが表示されます。')
    + `<div class="steps">${step(1, '参加者の画面を「待機（ID表示）」にする', '登録した人のスマホに、自分のIDが大きく表示されます。', phaseBtn('lobby'), S.state?.phase === 'lobby' ? 'done' : 'now')}</div>`
    + box('参加者用URL', `<div class="rowf" style="align-items:flex-start"><img class="qr" alt="QR" src="https://api.qrserver.com/v1/create-qr-code/?size=300x300&margin=8&data=${encodeURIComponent(url)}">
      <div style="flex:1;min-width:240px"><div class="url">${esc(url)}</div><p class="hint">このQRコードをスクリーンに映すと受付が早いです。</p></div></div>`)
    + `<div class="kpis">${kpi('登録した人', uids().length)}${kpi('いま接続中', Object.keys(S.presence || {}).length)}</div>`
    + box('登録した人', uids().length ? `<div class="rowf">${uids().map(k => `<span class="pill" style="border:1px solid #e6e0d2;border-radius:999px;padding:3px 10px">${who(k)} ${S.presence?.[k] ? '🟢' : '⚪'}</span>`).join('')}</div>` : '<p class="muted">まだいません</p>');
}

// ===== 本番：問題（R1・R4 共通） =====
function questionPanel(rounds) {
  const st = S.state || {}, qid = st.qid, q = S.questions?.[qid];
  if (!q || !rounds.includes(q.round)) return '';
  const ql = S.secret?.qlist?.[qid] || {}, ans = S.answers || {};
  const choices = q.type === 'ox' ? ['O', 'X'] : ['A', 'B', 'C', 'D'];
  const dist = Object.fromEntries(choices.map(c => [c, 0])); for (const a of Object.values(ans)) dist[a.c] = (dist[a.c] || 0) + 1;
  const max = Math.max(1, ...Object.values(dist)), n = Object.keys(ans).length;
  const state = q.open ? 'open' : q.graded ? 'graded' : 'closed';
  const steps = `<div class="steps">
    ${step(1, '出題中', q.open ? (q.closeAt ? 'まもなく締め切ります…' : `制限時間なし。動画が終わった・全員が答えたなどのタイミングで「締め切る」を押してください（その時点で選んでいる回答で確定）。いま正解すると ${r1Score(db.now() - q.startAt, S.cfg)} 点`) : '締め切りました', q.open ? b('qclose', '締め切る', `data-q="${qid}"`, 'warn') : '', q.open ? 'now' : 'done')}
    ${step(2, '採点して、スマホに結果を表示', '正解の人のスマホに「Correct!」と得点が出ます。', state === 'closed' ? b('qgrade', '✅ 採点する', `data-q="${qid}"`, 'main big') : state === 'graded' ? `<span class="ok">✓ 採点済み</span> ${b('qgrade', 'やり直す', `data-q="${qid}"`)}` : '', state === 'closed' ? 'now' : state === 'graded' ? 'done' : '')}
    ${step(3, '次の問題へ', '下のリストから次の問題の「出題」を押します。', '', state === 'graded' ? 'now' : '')}</div>`;
  let res = '';
  const R = S.results?.[qid];
  if (R) {
    const rows = Object.entries(R).sort((a, b) => (b[1].pts || 0) - (a[1].pts || 0));
    res = `<div class="scroll"><table class="tbl" style="margin-top:12px"><tr><th>参加者</th><th class="c">回答</th><th class="c">${q.round === 4 ? '賭け金' : '時間'}</th><th class="c">判定</th><th style="text-align:right">得点</th></tr>
      ${rows.map(([k, r]) => { const a = ans[k]; return `<tr><td>${who(k)}</td><td class="c">${a ? lab(a.c) : '—'}</td>
        <td class="c">${q.round === 4 ? fmtN(r.bet) : a ? ((a.t - q.startAt) / 1000).toFixed(1) + '秒' : ''}</td>
        <td class="c">${r.res === 'ok' ? '<span class="ok">○</span>' : r.res === 'ng' ? '×' : '未回答'}</td><td class="r">${r.pts > 0 ? '+' : ''}${fmtN(r.pts)}</td></tr>`; }).join('')}</table></div>`;
  }
  return box(`いまの問題：${RN[q.round]} No.${q.no}${ql.title ? `「${esc(ql.title)}」` : ''}（${q.type === 'ox' ? '○×' : 'A〜D'}・正解 ${lab(ql.correct)}）`, steps
    + `<div class="rowf" style="align-items:flex-start;gap:28px;margin-top:14px"><div class="kpi">${`<div class="k">回答した人</div><div class="v">${n} / ${uids().length}</div>`}</div>
      <div class="dist" style="flex:1;min-width:240px">${choices.map(c => `<div class="drow"><span class="dl ${ql.correct === c ? 'cor' : ''}" style="background:${CHOICE_COLORS[c]}">${lab(c)}</span><span class="dbar" style="width:${dist[c] / max * 70}%"></span>${dist[c]}人</div>`).join('')}</div></div>` + res);
}
function questionList(rounds) {
  const ql = S.secret?.qlist || {}, qs = S.questions || {};
  const list = Object.entries(ql).filter(([, x]) => rounds.includes(x.round)).sort((a, b) => a[1].no - b[1].no);
  if (!list.length) return box('問題リスト', `<p class="muted">このラウンドの問題がまだありません。${b('go', '問題リストへ', 'data-p="q"')}</p>`);
  return box('出題する問題', `<div class="scroll"><table class="tbl"><tr><th>No.</th><th>タイトル</th><th>ラウンド</th><th>形式</th><th>正解</th><th>状態</th><th></th></tr>
    ${list.map(([k, x]) => { const live = qs[k], cur = S.state?.qid === k;
      return `<tr class="${cur ? 'sel' : ''}"><td>${x.no}</td><td><b>${esc(x.title || '')}</b></td><td>${RN[x.round]}</td><td>${x.type === 'ox' ? '○×' : 'A〜D'}</td><td>${lab(x.correct)}</td>
        <td>${!live ? '<span class="muted">未出題</span>' : live.open ? '🟢 出題中' : live.graded ? '<span class="ok">採点済</span>' : '締切'}</td>
        <td>${b('qstart', live ? 'もう一度出題' : '▶ 出題', `data-q="${k}"`, live ? '' : 'main')}</td></tr>`; }).join('')}</table></div>`);
}
function pgR1() {
  const st = S.state || {}, intro = st.phase === 'quizintro' ? st.intro : null;
  return head('練習・個人戦', 'PowerPointで問題を映しながら、「▶ 出題」→（自動で締切）→「採点する」を繰り返します。')
    + `<div class="steps">${step(1, '参加者の画面を切り替える（ルールを表示）', '出題前に、練習か個人戦のルール画面を出します。「▶ 出題」を押すと自動で問題の画面に変わります。',
      `${intro === 'practice' ? '<span class="ok">✓ 練習を表示中</span>' : b('qintro', '練習のルール', 'data-v="practice"')} ${intro === 'solo' ? '<span class="ok">✓ 個人戦を表示中</span>' : b('qintro', '個人戦のルール', 'data-v="solo"', 'main')}`, intro ? 'done' : '')}</div>`
    + box('投影画面（回答した人を前に出す）', `<p class="hint">回答した人の ID・名前が、確定した順に画面の下へ出ます（1番乗りに王冠）。何を選んだかは出ません。動画の問題は、投影画面で動画フォルダを選んでおくと出題と同時に再生されます。</p>${projBtns('quiz')}`)
    + questionPanel([0, 1]) + questionList([0, 1]);
}
function pgR4() {
  return head('一発逆転', `難しめの○×問題を出します。賭け金は各自スマホで入力します。正解なら賭けた分を足し、不正解なら${S.cfg.r4WrongZero ? '<b>持ち点が0</b>になります' : '賭けた分を引きます'}（「配点・設定」で変更）。答えなかった人は変化なし。`)
    + box('投影画面', projBtns('quiz')) + questionPanel([4]) + questionList([4]);
}
function pgR4Items_unused() {   // 妨害アイテム（使わなくなった）
  const it = S.r4items || {}, ITEMS = {};
  const rk = ranking(users(), points(), S.ctime), low = rk.slice(-3).reverse();
  return head('R4 一発逆転', '')
    + box('① 妨害アイテムを設定（下位3人が誰に使うかを聞いて、ここに入力）', `<p class="hint">いまの下位3人（ビリから）：${low.map(r => `${who(r.id)}（${fmtN(r.total)}点）`).join('　') || '—'}<br>
      選ぶ順番：ビリ → 下から2番目 → 下から3番目。指名された人には知らされません。</p>
      <div class="scroll"><table class="tbl"><tr><th>アイテム</th><th>効果</th><th>使う人の ID</th><th>相手の ID</th></tr>
      ${Object.entries(ITEMS).map(([k, x]) => `<tr><td><b>${x.emoji} ${x.ja}</b></td><td class="hint">${{ allin: '相手の賭け金を強制的に全額にする', steal: '相手が外したら、相手が失った点の半分をもらう', ride: '相手が当てたら、相手が稼いだ点の半分をもらう' }[k]}</td>
        <td><input id="it_${k}_h" class="s" value="${esc(sid(it[k]?.holder || ''))}" data-keep> ${it[k]?.holder ? esc(name(it[k].holder)) : ''}</td>
        <td><input id="it_${k}_t" class="s" value="${esc(sid(it[k]?.target || ''))}" data-keep> ${it[k]?.target ? esc(name(it[k].target)) : ''}</td></tr>`).join('')}</table></div>
      <div class="rowf" style="margin-top:10px">${b('itsave', '💾 保存', '', 'main')} ${b('itclear', '全部消す', '', 'warn')} <span class="hint">${it.applied ? '✓ 採点で適用済み' : '最初に採点した R4 の問題で自動的に効果が計算されます'}</span></div>`)
    + questionPanel([4]) + questionList([4]);
}

// ===== 本番：チーム作り =====
function pgTeam() {
  const teams = S.teams || {}, us = users(), st = S.state || {}, now = db.now();
  const noTeam = uids().filter(k => !us[k].team || !teams[us[k].team]);
  const noLeader = Object.keys(teams).filter(t => !teams[t].leader || !teams[t].members?.[teams[t].leader]);
  const tOn = st.teamTimerEnd && st.teamTimerEnd > now;
  return head('チーム作り', '<b>先に幹事がリーダーを決めてチームを作ります</b>（チーム名も付けられます）。そのあと参加者の画面を「チーム作り」にすると、参加者はリーダーのチームを選んで参加します。リーダーはスマホでチーム名を決めることもできます。')
    + `<div class="steps">${step(1, 'リーダーを決めてチームを作る（参加者に見せる前に）', `リーダーのID <input id="newld" style="width:14em" placeholder="例：03, 07, 12" data-keep>　チーム名（任意） <input id="newtn" style="width:10em" data-keep>
        <br><span class="hint">IDをカンマ区切りで入れると、まとめて作れます（チーム名は1チームのときだけ）。チーム番号は作った順に 1, 2, 3…</span>`, b('teamnew', '＋ チームを作る', '', 'main'), Object.keys(teams).length ? 'done' : 'now')}
      ${step(2, '参加者の画面を「チーム作り」にする', '参加者のスマホに、チーム番号・リーダー・人数の一覧が出て、選ぶだけで参加できます。', phaseBtn('team'), S.state?.phase === 'team' ? 'done' : Object.keys(teams).length ? 'now' : '')}
      ${step(3, 'タイマー（参加者のスマホと投影画面に出ます）', `時間 <input id="teammin" class="s" type="number" step="0.5" value="${L.teamMin ?? 3}" data-keep> 分${tOn ? `　🟢 残り ${timer(st.teamTimerEnd)} 秒` : ''}　${projBtns('team')}`,
        tOn ? b('teamtimer', '⏹ 止める', 'data-v="0"', 'warn') : b('teamtimer', '▶ タイマー開始', 'data-v="1"', 'main'), tOn ? 'now' : '')}
      ${noLeader.length ? step('!', 'リーダーが決まっていないチームがあります', `チーム${noLeader.map(sid).join('、')}（下の表で選んでください）`, '', 'now') : ''}</div>`
    + `<div class="kpis">${kpi('チーム数', Object.keys(teams).length)}${kpi('まだチームがない人', noTeam.length)}${kpi('リーダー未定', noLeader.length)}</div>`
    + box('チーム一覧（チーム名・リーダーの変更、削除）', Object.keys(teams).length ? `<div class="scroll"><table class="tbl"><tr><th>チーム</th><th>チーム名</th><th>人数</th><th>リーダー</th><th>メンバー</th><th></th></tr>
      ${Object.entries(teams).sort((a, b) => +sid(a[0]) - +sid(b[0])).map(([tid, t]) => { const mem = Object.keys(t.members || {}).sort();
        return `<tr><td>${tb(tid)}</td><td><input data-tname="${tid}" value="${esc(t.name || '')}" placeholder="—" style="width:9em"></td><td>${mem.length}</td><td><select data-leader="${tid}"><option value="">— 未定 —</option>${mem.map(k => `<option value="${k}" ${t.leader === k ? 'selected' : ''}>👑 ${esc(sid(k))} ${esc(name(k))}</option>`).join('')}</select></td>
          <td>${mem.map(k => (t.leader === k ? '👑' : '') + who(k)).join('　')}</td><td>${b('teamdel', '削除', `data-t="${tid}"`, 'warn')}</td></tr>`; }).join('')}</table></div>` : '<p class="muted">まだありません</p>')
    + box('チームの定員', `<div class="rowf">1チーム <input id="teamsize" class="s" type="number" min="1" value="${S.cfg.teamSize}" data-keep> 人まで ${b('teamsize', '変更', '', 'main')}
      <span class="hint">参加人数 ${uids().length} 人 → ${S.cfg.teamSize} 人ずつなら ${Math.ceil(uids().length / Math.max(1, S.cfg.teamSize))} チーム</span></div>`)
    + box('まだチームがない人', noTeam.length ? noTeam.map(who).join('　') : '<span class="ok">全員そろいました</span>')
    + box('手動で調整', `<div class="rowf">ID <input id="mt_u" class="s" data-keep> を チーム <input id="mt_t" class="s" data-keep> に ${b('mteam', '入れる', '', 'main')} ${b('mleader', 'リーダーにする')} ${b('unteam', 'チームから外す', '', 'warn')}</div>
      <p class="hint">まだないチーム番号を入れると、新しいチームができます。</p>`);
}
const teamTable = teams => Object.keys(teams).length ? `<div class="scroll"><table class="tbl"><tr><th>チーム</th><th>人数</th><th>メンバー（👑＝リーダー）</th></tr>
  ${Object.entries(teams).sort((a, b) => +sid(a[0]) - +sid(b[0])).map(([tid, t]) => `<tr><td>${tb(tid)}</td><td>${Object.keys(t.members || {}).length}</td>
    <td>${Object.keys(t.members || {}).sort().map(k => (t.leader === k ? '👑' : '') + who(k)).join('　')}</td></tr>`).join('')}</table></div>` : '<p class="muted">まだありません</p>';

// ===== 本番：R2 道具選び =====
function teamToolScores() {
  const tp = toArr(S.secret?.toolPts), sc = {};
  for (const tid of Object.keys(S.teams || {})) sc[tid] = S.tools?.team?.[tid] ? toolHits(S.tools.team[tid], tp) : 0;
  return sc;
}
function pgTools() {
  const st = S.state || {}, assets = S.toolAssets || [], tp = toArr(S.secret?.toolPts), teams = S.teams || {};
  const solo = S.tools?.solo || {}, tteam = S.tools?.team || {};
  const open = st.phase === 'tools' && st.toolOpen && db.now() < (st.toolEndAt || 0);
  const tsc = teamToolScores(), per = S.cfg.nasaPer;
  const graded = !!S.results?.r2tools;
  const started = st.phase === 'tools' && !!st.toolStartAt;
  const ready = assets.length && tp.some(v => +v);
  const rows = Object.keys(teams).map(tid => ({ tid, sc: tsc[tid], done: !!tteam[tid] })).sort((a, b) => b.sc - a.sc);
  return head('チーム戦・NASAゲーム', `全員のスマホに道具が出ます。メンバーは自分用のメモに印を付けながら話し合い（提出なし）、リーダーがチームの${S.cfg.pickCount}個を提出 → 採点（正解の道具を1個当てるごとに、チーム全員に +${fmtN(per)} 点）。`)
    + (Object.keys(teams).some(t => !teams[t].leader) ? box('⚠ リーダーが決まっていないチームがあります', `<p>リーダーがいないとチームの回答を提出できません。 ${b('go', 'チーム作りへ', 'data-p="team"', 'main')}</p>`) : '')
    + (!ready ? box('⚠ 準備ができていません', `<p>道具の画像と正解を登録してください。 ${b('go', 'チーム戦の素材へ', 'data-p="mat"', 'main')}</p>`) : '')
    + `<div class="steps">
      ${step(1, '道具選びを開始（全員のスマホに道具が出ます）', `時間 <input id="toolmin" class="s" type="number" value="7" step="0.5" data-keep> 分　${open ? `🟢 受付中 残り ${timer(st.toolEndAt)} 秒` : ''}`, open ? b('toolstop', '今すぐ締め切る', '', 'warn') : b('toolstart', started ? '▶ もう一度開始' : '▶ 開始', '', started ? '' : 'main'), open ? 'now' : started || graded ? 'done' : 'now')}
      ${step(2, 'チームで話し合って、リーダーが提出', `提出済み ${Object.keys(tteam).length} / ${Object.keys(teams).length} チーム`, '', open ? 'now' : started ? 'done' : '')}
      ${step(3, '採点して、スマホに結果を表示', `当てた数 × ${fmtN(per)} 点が、チームのメンバー全員に入ります。`, graded ? `<span class="ok">✓ 採点済み</span> ${b('grade2', 'やり直す', 'data-k="r2tools"')}` : b('grade2', '✅ 採点する', 'data-k="r2tools"', 'main big'), graded ? 'done' : started && !open ? 'now' : '')}</div>`
    + `<div class="kpis">${kpi('チームで提出', `${Object.keys(tteam).length} / ${Object.keys(teams).length}`)}</div>`
    + box('結果（発表用）', rows.length ? `<div class="scroll"><table class="tbl"><tr><th>チーム</th><th>当てた数</th><th>選んだ道具（✓＝正解）</th><th style="text-align:right">加点（1人あたり）</th></tr>
      ${rows.map(r => `<tr><td>${tb(r.tid)}</td><td class="r">${r.done ? `<b>${r.sc}</b> / ${S.cfg.pickCount}` : '未提出'}</td>
        <td class="hint">${toArr(tteam[r.tid]).map(i => (+tp[i] > 0 ? '✓' : '') + (assets[i]?.label || String(i + 1))).join('、')}</td><td class="r">+${fmtN(r.sc * per)}</td></tr>`).join('')}</table></div>
` : '<p class="muted">チームがありません</p>')
    + box('正解発表（投影画面）', `<p class="hint">投影画面で、まず正解の道具、次に各チームの回答（正解に金の枠）を見せます。</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap">${[[0, '隠す'], [1, '① 正解の道具を見せる'], [2, '② 各チームの回答も見せる']].map(([v, l]) => b('nasashow', l, `data-v="${v}"`, (st.nasaShow || 0) === v ? 'main' : '')).join(' ')}</div>
      <div style="margin-top:10px">${projBtns('nasa')}</div>`);
}

// ===== 本番：R2 間違い探し =====
function teamSpotScores() {
  const ans = toArr(S.secret?.spotAns), sc = {};
  for (const tid of Object.keys(S.teams || {})) sc[tid] = spotCount(S.spot?.[tid]?.marks, ans, S.cfg.spotRadius, S.spotAsset?.aspect || 1);
  return sc;
}
function pgSpot() {
  const st = S.state || {}, teams = S.teams || {}, ans = toArr(S.secret?.spotAns);
  const open = st.phase === 'spot' && st.spotOpen && db.now() < (st.spotEndAt || 0);
  const sc = teamSpotScores(), rp = rankPoints(sc, S.cfg.teamRankPts), graded = !!S.results?.r2spot, started = st.phase === 'spot';
  return head('チーム戦・間違い探し', 'チーム全員のスマホに画像が出ます。〇をつけられるのはリーダーだけ。時間内に正しく見つけた数で順位を決めます。')
    + (!S.spotAsset || !ans.length ? box('⚠ 準備ができていません', `<p>間違い探しの画像と正解の位置を登録してください。 ${b('go', 'チーム戦の素材へ', 'data-p="mat"', 'main')}</p>`) : '')
    + `<div class="steps">
      ${step(1, 'スマホを間違い探しの画面にして開始', `時間 <input id="spotmin" class="s" type="number" value="5" data-keep> 分　${open ? `🟢 受付中 残り ${timer(st.spotEndAt)} 秒` : ''}`, open ? b('spotstop', '今すぐ終了', '', 'warn') : b('spotstart', '▶ 開始', '', 'main'), open ? 'now' : started || graded ? 'done' : 'now')}
      ${step(2, '採点して、スマホに順位を表示', '', graded ? `<span class="ok">✓ 採点済み</span> ${b('grade2', 'やり直す', 'data-k="r2spot"')}` : b('grade2', '✅ 採点する', 'data-k="r2spot"', 'main big'), graded ? 'done' : started && !open ? 'now' : '')}</div>`
    + box('結果（発表用）', `<div class="scroll"><table class="tbl"><tr><th>順位</th><th>チーム</th><th>正しく見つけた数</th><th>つけた〇の数</th><th style="text-align:right">加点</th></tr>
      ${Object.keys(teams).sort((a, b2) => sc[b2] - sc[a]).map(t => `<tr><td>${rp.rank[t]}位</td><td>${tb(t)}</td><td class="r">${sc[t]} / ${ans.length}</td><td>${toArr(S.spot?.[t]?.marks).length}</td><td class="r">+${fmtN(rp.pts[t])}</td></tr>`).join('')}</table></div>`)
    + (S.spotAsset ? box('チームの〇を確認', `<div class="rowf" style="margin-bottom:10px">チーム <select id="spotteam"><option value="">選ぶ</option>${Object.keys(teams).map(t => `<option value="${t}" ${L.spotTeam === t ? 'selected' : ''}>チーム${sid(t)}</option>`).join('')}</select>
      <span class="hint">赤い〇＝チームがつけた〇、緑の点線＝正解</span></div><div class="spotadm"><div class="spotinner"><img src="${S.spotAsset.data}"><div class="marks" id="amarks"></div></div></div>`) : '');
}

// ===== 本番：ペア作り =====
function pgPair() {
  const pairs = S.pairs || {}, us = users(), noPair = uids().filter(k => !us[k].pair);
  return head('ペア作り', 'お互いに相手のIDを入力するとペアが成立します。R3 はこのペアで最後まで戦います（組み直しなし）。')
    + `<div class="steps">${step(1, '参加者の画面を「ペア作り」にする', '', phaseBtn('pair'), S.state?.phase === 'pair' ? 'done' : 'now')}</div>`
    + `<div class="kpis">${kpi('成立したペア', Object.keys(pairs).length)}${kpi('まだの人', noPair.length)}</div>`
    + box('まだペアがいない人', noPair.length ? noPair.map(k => who(k) + (us[k].pairReq ? `<span class="hint">（→ ${esc(sid(us[k].pairReq))} を入力済み）</span>` : '')).join('　')
      + (noPair.length % 2 ? '<p class="hint">奇数です。幹事が別のスマホで参加者登録して相手をしてください。</p>' : '') : '<span class="ok">全員そろいました</span>')
    + box('ペア一覧', pairTable(pairs))
    + box('手動でペアにする', `<div class="rowf">ID <input id="mp_a" class="s" data-keep> と ID <input id="mp_b" class="s" data-keep> を ${b('mpair', 'ペアにする', '', 'main')}</div>`);
}
const pairTable = pairs => Object.keys(pairs).length ? `<div class="scroll"><table class="tbl">${Object.entries(pairs).map(([pid, p]) => `<tr><td>${who(p.a)}　🤝　${who(p.b)}</td><td style="text-align:right">${b('unpair', '解除', `data-p="${pid}"`, 'warn')}</td></tr>`).join('')}</table></div>` : '<p class="muted">まだありません</p>';

// ===== 本番：R3 プレゼントツリー =====
function pgGift() {
  const st = S.state || {}, pairs = S.pairs || {}, games = S.gift || {};
  const played = Object.keys(games).map(k => +k.slice(1)).sort((a, b) => a - b);
  const next = (played[played.length - 1] || 0) + 1;
  const n = L.giftN || st.giftGame || played[played.length - 1] || 1, gs = games['g' + n] || {};
  const done = Object.values(gs).filter(g => g.over).length, tot = Object.keys(gs).length;
  return head('R3 プレゼントゲーム', '1〜10のプレゼントのどれかに💣を入れ、相手が1つ開けます。💣ならその人の点数は0に戻ります（ゲームは続く）。<br>各ペアは終わった時点で自動的に加点されます（ゲーム内の点数 × ' + S.cfg.giftMul + '）。')
    + (!Object.keys(pairs).length ? box('⚠ ペアがいません', `<p>先にペア作りをしてください。 ${b('go', 'ペア作りへ', 'data-p="pair"', 'main')}</p>`) : '')
    + `<div class="steps">${step(1, `ゲーム ${next} を開始`, next > 1 ? '最初に💣を入れる人は、前のゲームと入れ替わります。' : '最初に💣を入れる人はランダムで決まります。', b('giftstart', `▶ ゲーム ${next} を開始`, `data-n="${next}"`, 'main big'), played.length ? '' : 'now')}
      ${step(2, '1手の制限時間', '時間切れの手はランダムで進みます。押していたら短くしてください。', `<input id="gsec" class="s" type="number" value="${S.cfg.giftTurnSec}" data-keep> 秒 ${b('gsecsave', '変更')}`)}</div>`
    + (played.length ? `<div class="rowf" style="margin:14px 0">表示するゲーム：${played.map(k => b('giftview', `ゲーム${k}`, `data-n="${k}"`, k === n ? 'on' : '')).join('')} ${b('giftstart', `ゲーム ${n} をやり直す`, `data-n="${n}"`, 'warn')} ${b('giftdel', `ゲーム ${n} を削除`, `data-n="${n}"`, 'warn')} ${b('giftreset', 'すべてのゲームをリセット', '', 'warn')}</div>
      <div class="kpis">${kpi(`ゲーム${n}：終わったペア`, `${done} / ${tot}`)}</div>` : '')
    + `<div class="cards2">${Object.keys(pairs).map(pid => giftCard(pid, gs[pid], n)).join('')}</div>`;
}
function giftCard(pid, g, n) {
  const p = S.pairs[pid];
  if (!g) return `<div class="box">${who(p.a)} 🤝 ${who(p.b)}<p class="muted">未開始</p></div>`;
  const rem = remaining(g), log = toArr(g.log);
  const row = s => `<tr><td>${who(g[s])}</td><td class="hint">${log.filter(e => e.side === s).map(e => e.bomb ? '💣' : '+' + e.num).join(' ')}</td><td class="r">${g.score?.[s] || 0}</td></tr>`;
  return `<div class="box" style="margin:0"><table class="tbl">${row('a')}${row('b')}</table>
    ${g.over ? `<p class="ok">✓ 終了　${esc(name(g.a))} +${fmtN((g.score?.a || 0) * S.cfg.giftMul)} ／ ${esc(name(g.b))} +${fmtN((g.score?.b || 0) * S.cfg.giftMul)}</p>`
      : `<p>Turn ${g.turn}：${g.phase === 'set' ? `${who(g[g.setter])} が💣を入れる番` : `${who(g[other(g.setter)])} が開ける番（💣は <b style="color:#d2405e">${g.pos}</b>）`} 残り ${g.deadline ? timer(g.deadline) : '-'} 秒</p>`}
    <div class="giftmini">${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(k => `<i class="${!rem.includes(k) ? 'g' : ''} ${g.pos === k ? 'b' : ''}">${k}</i>`).join('')}</div>
    ${!g.over ? `<div class="rowf" style="margin-top:8px">${b('giftskip', 'ランダムで1手進める', `data-n="${n}" data-p="${pid}"`)}</div>` : ''}</div>`;
}

// ===== 本番：おでこ整列 =====
const teamIds = () => Object.keys(S.teams || {}).sort((a, b) => +sid(a) - +sid(b));
const teamNums = tid => Object.keys(S.teams?.[tid]?.members || {}).map(k => ({ k, n: S.line?.nums?.[k] })).filter(x => x.n != null).sort((a, b) => lineVal(a.n) - lineVal(b.n));
const tname = tid => S.teams?.[tid]?.name ? `<span class="ptname">${esc(S.teams[tid].name)}</span>` : '';
const teamGenre = tid => { const n = teamNums(tid)[0]?.n; return n == null ? null : isEmojiNum(n) ? lineGenre(n.g) : S.cfg.lineEmoji ? lineGenre('num') : null; };
function pickGenre(tid) {
  if (L.lineGenre) return L.lineGenre;
  const used = new Set(teamIds().filter(t => t !== tid).map(t => teamGenre(t)?.id).filter(Boolean));
  const size = Object.keys(S.teams?.[tid]?.members || {}).length;
  const ok = LINE_GENRES.filter(g => !g.items || g.items.length >= size), free = ok.filter(g => !used.has(g.id)), pool = free.length ? free : ok.length ? ok : LINE_GENRES;
  return pool[Math.floor(Math.random() * pool.length)].id;
}
const teamHints = tid => { const ns = teamNums(tid); return ns.length && isEmojiNum(ns[0].n) ? lineHintsEmoji(ns.map(x => x.n)) : lineHints(ns.map(x => lineVal(x.n))); };
const projBtns = kind => `${b('projwin', '🖥 投影画面を別ウィンドウで開く', `data-k="${kind}"`, 'main')} ${b('projhere', 'この画面で投影表示', `data-k="${kind}"`)}`;
// 各チームの進行状況は state.lineRun.{tid} = { dealAt, startAt, endAt, open, hint }
const lineRun = tid => S.state?.lineRun?.[tid] || {};
function lineStatus(tid) {
  const r = lineRun(tid), j = S.line?.judge?.[tid], now = db.now();
  if (j === true) return ['成功', 'ok']; if (j === false) return ['失敗', 'ng'];
  if (r.open && now < (r.endAt || 0)) return ['進行中', 'live'];
  if (r.startAt) return ['終了', 'end']; if (r.dealAt) return ['配布済み', 'dealt']; return ['まだ', ''];
}
function pgLine() {
  const st = S.state || {}, judge = S.line?.judge || {}, now = db.now(), ids = teamIds();
  const cur = ids.includes(st.lineTeam) ? st.lineTeam : null, r = cur ? lineRun(cur) : {};
  const dealt = !!r.dealAt, open = !!(r.open && now < (r.endAt || 0)), ended = !!r.startAt && !open, hint = r.hint || 0, j = cur ? judge[cur] : null;
  const graded = !!S.results?.r2line, judged = ids.filter(t => judge[t] != null).length;
  const pick = `<div class="rowf" style="gap:8px">${ids.map(tid => { const [lb, c] = lineStatus(tid);
    return b('lineteam', `チーム${esc(sid(tid))}（${lb}）`, `data-t="${tid}"`, tid === cur ? 'main' : c === 'ok' || c === 'ng' ? 'on' : ''); }).join(' ') || '<span class="muted">チームがありません</span>'}</div>`;
  const T = cur ? `チーム${esc(sid(cur))}` : 'チーム';
  return head('チーム戦・おでこ整列', 'チームごとに1チームずつ行います。スマホに数字か絵文字が出ます（チーム内で重複なし。「配点・設定」で、絵文字（実物の大きさ順）／小数・負の数・π を混ぜた数／1〜100の整数 を選べます）。おでこに当てて、自分の数字は見ずに小さい順に並びます。<br>ヒントは投影画面に出ます。答え合わせはスマホを下ろすだけ。成功したチームの全員に得点が入ります。')
    + `<div class="steps">
      ${step(1, '参加者の画面を「おでこ整列」にする（ルールを表示）', '', phaseBtn('line'), st.phase === 'line' ? 'done' : 'now')}
      ${step(2, 'やるチームを選ぶ（投影画面にもこのチームが出ます）', pick + (cur ? `<div style="margin-top:8px">${b('linereset', `↺ チーム${esc(sid(cur))}をやり直す（数字・時間・ヒント・判定を消して最初から）`, '', 'warn')}</div>` : ''), projBtns('line'), cur ? 'done' : st.phase === 'line' ? 'now' : '')}
      ${cur ? `
      ${step(3, `${T}に${S.cfg.lineEmoji ? '絵文字' : '数字'}を配る`, (S.cfg.lineEmoji ? `ジャンル <select id="linegenre">${[['', '🎲 ランダム（まだ使っていないジャンルから）'], ...LINE_GENRES.map(g => [g.id, `${g.icon} ${g.ja}`])].map(([v, l]) => `<option value="${v}" ${(L.lineGenre ?? '') === v ? 'selected' : ''}>${l}</option>`).join('')}</select>${teamGenre(cur) ? `　いま：${teamGenre(cur).icon} ${teamGenre(cur).ja}` : ''}<br>` : '') + '選んだチームのスマホに「おでこに当てて！」と5秒数えてから出ます。ほかのチームのスマホには出ません。', dealt && !r.startAt ? `<span class="ok">✓ 配布済み</span> ${b('linedeal', '配り直す')}` : !dealt ? b('linedeal', '🎲 数字を配る', '', 'main big') : '', dealt ? 'done' : 'now')}
      ${step(4, `${T}のスタート`, `時間 <input id="linemin" class="s" type="number" step="0.5" value="${L.lineMin ?? S.cfg.lineSec / 60}" data-keep> 分${open ? `<br>🟢 進行中 残り ${timer(r.endAt)} 秒` : ended ? '<br>終了しました' : ''}`,
        open ? b('lineend', '⏹ 完了（ここで締める）', '', 'warn') : dealt && !r.startAt ? b('linego', '▶ スタート', '', 'main big') : ended ? b('linego', 'もう一度スタート') : '', open ? 'now' : ended ? 'done' : dealt ? 'now' : '')}
      ${step(5, 'ヒントを1つずつ公開（投影画面に出ます）', `いま ${hint} / 3 個公開中`, [1, 2, 3].map(n => b('linehint', `ヒント${n}`, `data-n="${n}"`, hint >= n ? 'on' : n === hint + 1 ? 'main' : '')).join(' ') + (hint ? ' ' + b('linehint', '隠す', 'data-n="0"') : ''), open && hint < 3 ? 'now' : hint ? 'done' : '')}
      ${step(6, 'スマホを下ろして答え合わせ → 判定', `${T}は${j === true ? '<b>成功</b>' : j === false ? '<b>失敗</b>' : 'まだ判定していません'}`, `${b('linejudge', '○ 成功', `data-t="${cur}" data-v="1"`, j === true ? 'main' : '')} ${b('linejudge', '× 失敗', `data-t="${cur}" data-v="0"`, j === false ? 'warn' : '')}`, ended && j == null ? 'now' : j != null ? 'done' : '')}` : ''}
      ${step(cur ? 7 : 3, '全チームが終わったら採点して、スマホに結果を表示', `判定済み ${judged} / ${ids.length} チーム。成功チームの全員に +${fmtN(S.cfg.lineWin)} 点、失敗は 0 点。`, graded ? `<span class="ok">✓ 採点済み</span> ${b('gradeline', 'やり直す')}` : b('gradeline', '✅ 採点する', '', judged && judged === ids.length ? 'main big' : ''), graded ? 'done' : judged && judged === ids.length ? 'now' : '')}</div>`
    + box('リセット', `<p class="hint">リハーサルのあとなどに。全チームの数字・時間・ヒント・判定と、おでこ整列の得点をすべて消します。</p>${b('lineresetall', '↺ おでこ整列を全部リセット', '', 'warn')}`)
    + box('全チームの数字・ヒント・判定', ids.length ? `<div class="scroll"><table class="tbl"><tr><th>チーム</th><th>状態</th><th>正しい並び（小さい順）</th><th>ヒント</th></tr>
      ${ids.map(tid => { const nums = teamNums(tid), hs = teamHints(tid), h = lineRun(tid).hint || 0, [lb] = lineStatus(tid);
        return `<tr class="${tid === cur ? 'sel' : ''}"><td>${tb(tid)}</td><td>${lb}</td><td>${nums.length ? nums.map(x => `<b style="font-size:18px">${esc(lineShow(x.n))}</b> <span class="hint">${esc(name(x.k))}</span>`).join('　→　') : '<span class="muted">未配布</span>'}</td>
          <td class="hint">${hs.map((x, i) => `<div style="${i < h ? '' : 'opacity:.45'}">${i + 1}. ${esc(x.ja)}</div>`).join('')}</td></tr>`; }).join('')}</table></div>` : '<p class="muted">チームがありません</p>');
}

// ===== 本番：少数決サバイバル =====
const minorPlayers = () => Object.keys(S.minor?.players || {}).sort();
const minorAlive = () => minorPlayers().filter(k => !S.minor?.out?.[k]);
function pgMinor() {
  const m = S.minor || {}, q = m.q, now = db.now(), N = S.cfg.minorRounds, list = mlist();
  const ready = !!(m.players || m.ready), open = q?.open && now < q.startAt + q.limit * 1000, round = m.round || 0;
  const res = q && m.res?.[q.rk], alive = minorAlive(), graded = !!S.results?.r3minor;
  const voted = Object.keys(S.votes || {}).length;
  const unused = list.filter(([k]) => !m.used?.[k]);
  const cur = q ? box(`ラウンド ${q.r} / ${N}：<span style="font-size:22px">A ${esc(q.a)}　vs　B ${esc(q.b)}</span>`,
      (open ? `<p>🟢 回答受付中　残り ${timer(q.startAt + q.limit * 1000)} 秒　回答 ${voted} / ${alive.length} 人　${b('minorclose', '今すぐ締め切る', '', 'warn')}</p>`
        : !q.judged ? '<p>集計中…</p>'
        : `<p><b>${res?.win ? `${res.win} の方が少数 → ${res.win} を選んだ人が生き残り` : '同数（または全員同じ）→ 全員セーフ（答えなかった人だけ脱落）'}</b>　A ${res?.a ?? 0}人 ／ B ${res?.b ?? 0}人</p>
           <p class="hint">このラウンドで脱落：${minorPlayers().filter(k => m.out?.[k] === q.r).map(who).join('　') || 'なし'}</p>`)) : '';
  return head('少数決サバイバル', `全員立って始めます。A・B のうち、選んだ人数が少なかった側だけが生き残ります（同数・全員同じなら全員セーフで次へ）。時間内に答えなかった人は脱落。全 ${N} ラウンド。<br>問題は「問題リスト」の下で登録します。`)
    + `<div class="steps">
      ${step(1, '参加者の画面を「少数決」にして、全員を生き残りにする', ready ? `参加者 ${minorPlayers().length} 人で開始済み（いま生き残り ${alive.length} 人）` : 'いま登録している全員が参加者になります。', b('minorinit', ready ? 'はじめからやり直す' : '▶ 準備する', '', ready ? 'warn' : 'main'), ready ? 'done' : 'now')}
      ${step(2, `問題を出す（いま ラウンド ${round} / ${N}）`, `制限時間 <input id="minorsec" class="s" type="number" value="${L.minorSec ?? S.cfg.minorSec}" data-keep> 秒　締切で自動的に判定します。　${projBtns('minor')}`,
        open || !ready ? '' : b('minorrand', '🎲 ランダムで出題', '', 'main') , ready && !open && round < N ? 'now' : round >= N ? 'done' : '')}
      ${step(3, '終了して採点', `1ラウンド生き残るごとに +${fmtN(S.cfg.minorSurvive)}、最後まで生き残った人に +${fmtN(S.cfg.minorFinal)}。`, graded ? `<span class="ok">✓ 採点済み</span> ${b('minorgrade', 'やり直す')}` : b('minorgrade', '✅ 終了して採点する', '', round >= N ? 'main big' : ''), graded ? 'done' : round >= N && !open ? 'now' : '')}</div>`
    + (round >= N && !graded ? box('🏁 予定のラウンドが終わりました', '<p>「終了して採点する」を押してください。</p>') : '')
    + (ready && alive.length <= 2 && !graded ? box('⚠ 生き残りが2人以下です', '<p>2人だと同数か同じ側になりやすく、決着がつきにくいです。ここで終了してもかまいません。</p>') : '')
    + cur
    + box(`問題（${list.length}問、未出題 ${unused.length}問）`, list.length ? `<div class="scroll"><table class="tbl"><tr><th>No.</th><th>A</th><th>B</th><th>状態</th><th></th></tr>
      ${list.map(([k, x]) => `<tr class="${q?.qid === k ? 'sel' : ''}"><td>${x.no}</td><td style="font-size:20px">${esc(x.a)}</td><td style="font-size:20px">${esc(x.b)}</td>
        <td>${m.used?.[k] ? `ラウンド${m.used[k]}` : '<span class="muted">未出題</span>'}</td><td>${ready && !open ? b('minorask', m.used?.[k] ? 'もう一度出題' : '▶ この問題を出す', `data-m="${k}"`, m.used?.[k] ? '' : 'main') : ''}</td></tr>`).join('')}</table></div>`
      : `<p class="muted">まだありません ${b('go', '問題リストへ', 'data-p="q"')}</p>`)
    + box('投影画面の表示', `<label class="chk"><input type="checkbox" id="mnames" ${m.showNames ? 'checked' : ''}> 締切後に「誰がどちらを選んだか」も出す</label>`)
    + (ready ? box(`参加者（生き残り ${alive.length} / ${minorPlayers().length}）`, `<div class="rowf">${minorPlayers().map(k => m.out?.[k]
        ? `<span class="pill" style="opacity:.6">${who(k)} R${m.out[k]}脱落 ${b('minorrevive', '復活', `data-u="${k}"`)}</span>` : `<span class="pill" style="border:1px solid var(--gold)">${who(k)} 🟢</span>`).join('')}</div>
        <p class="hint">接続トラブルなどで脱落してしまった人は「復活」で戻せます。</p>`) : '');
}

// ===== 投影画面（プロジェクター用） =====
function projView() {
  const kind = L.proj, close = PROJ ? '' : `<button class="pclose" data-act="projclose">✕ 閉じる</button>`;
  return `<div class="proj ${kind === 'quiz' ? 'pquiz' : ''}">${close}${kind === 'line' ? projLine() : kind === 'quiz' ? projQuiz() : kind === 'timer' ? projTimer() : kind === 'team' ? projTeam() : kind === 'nasa' ? projNasa() : kind === 'final' ? projFinal() : kind === 'lot' ? projLot() : projMinor()}</div>`;
}
const mmss = ms => { const s2 = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s2 / 60)}:${String(s2 % 60).padStart(2, '0')}`; };
// ---- 個人戦の投影：動画（任意）＋回答した人 ----
// 動画の場所：YouTube のリンク／動画ファイルのURL／サイトの videos フォルダ／PCから選んだファイル
function videoSrc(v) {
  v = String(v || '').trim(); if (!v) return null;
  const yt = v.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/))([\w-]{11})/);
  if (yt) return { kind: 'yt', id: yt[1], key: 'yt:' + yt[1] };
  const f = VID.files.get(v) || VID.files.get(v.split('/').pop());
  if (f) return { kind: 'file', file: f, key: 'file:' + f.name };
  if (/^https?:\/\//i.test(v)) return { kind: 'url', src: v, key: v };
  return { kind: 'url', src: 'videos/' + v.replace(/^\/?(videos\/)?/, ''), key: 'site:' + v };   // リポジトリの videos フォルダ
}
function projQuiz() {
  const st = S.state || {}, qid = st.qid, q = S.questions?.[qid], ql = S.secret?.qlist?.[qid] || {}, now = db.now();
  if (!q || ![0, 1, 4].includes(q.round)) return `<div class="ph"><div class="pe">QUIZ</div><div class="pt">Get <em>Ready</em></div></div>`;
  const end = q.limit ? q.startAt + q.limit * 1000 : 0, open = q.open && (!end || now < end);
  const ans = Object.entries(S.answers || {}).sort((a, b) => (a[1].t || 0) - (b[1].t || 0));
  const hasVid = !!videoSrc(ql.video);
  const label = esc(stageOf(q.round === 0 ? 'practice' : q.round === 4 ? 'final' : 'solo')) + ' · Q';
  const chips = ans.map(([k, a], i) => `<span class="pchip ${i === 0 ? 'first' : ''} ${now - (a.t || 0) < 1500 ? 'new' : ''}">${i === 0 ? ICON.crown : ''}<b>${esc(sid(k))}</b>${esc(name(k))}</span>`).join('');
  return `${VID.err ? `<div class="ptop"><span class="pwarn">${esc(VID.err)}</span></div>` : ''}
    <div class="pqhead"><span class="pql">${label} <b>${q.no}</b></span>${open ? '' : '<span class="pql">TIME UP</span>'}</div>
    ${hasVid ? '<div id="vslot" class="vslot"></div>' : `<div class="pbig">Q<b>${q.no}</b></div>`}
    <div class="panswers"><div class="pac">ANSWERED <b>${ans.length}</b> / ${uids().length}</div><div class="pchips">${chips || '<span class="pnone">—</span>'}</div></div>`;
}
// YouTube の埋め込み（IFrame API）
let ytReady = null;
function loadYT() {
  if (ytReady) return ytReady;
  ytReady = new Promise(res => { window.onYouTubeIframeAPIReady = () => res(window.YT); const sc = document.createElement('script'); sc.src = 'https://www.youtube.com/iframe_api'; document.head.appendChild(sc); });
  return ytReady;
}
// 動画プレーヤー：再描画で消えないよう、画面とは別に置いて #vslot の位置に重ねる
const fmtT = x => `${Math.floor(x / 60)}:${String(Math.floor(x % 60)).padStart(2, '0')}`;
function vplayer() {        // いま使っているプレーヤーを同じ形で操作できるようにする
  const v = VID.el.querySelector('video');
  if (VID.kind === 'yt' && VID.yt?.getDuration) return { t: () => VID.yt.getCurrentTime() || 0, d: () => VID.yt.getDuration() || 0, paused: () => VID.yt.getPlayerState() !== 1,
    play: () => VID.yt.playVideo(), pause: () => VID.yt.pauseVideo(), seek: x => VID.yt.seekTo(x, true) };
  return { t: () => v.currentTime || 0, d: () => v.duration || 0, paused: () => v.paused, play: () => v.play().then(() => setBlocked(false)).catch(() => setBlocked(true)), pause: () => v.pause(), seek: x => { v.currentTime = x; } };
}
function setBlocked(b) { VID.el?.classList.toggle('blocked', b); }
function syncVideo() {
  const st = S.state || {}, qid = st.qid, q = S.questions?.[qid], ql = S.secret?.qlist?.[qid] || {};
  const slot = L.proj === 'quiz' && document.getElementById('vslot'), src = slot ? videoSrc(ql.video) : null;
  if (!VID.el) {
    VID.el = document.createElement('div'); VID.el.className = 'vstage';
    VID.el.innerHTML = `<div class="vbox"><video playsinline preload="auto"></video><div class="vyt"><div id="ytp"></div></div><button class="vbig" data-v="play">▶ クリックで再生</button></div>
      <div class="vbar"><button class="vbtn" data-v="play">▶</button><button class="vbtn" data-v="re">⟲</button><div class="vtrack"><div class="vfill"></div></div><span class="vtime">0:00 / 0:00</span><button class="vbtn" data-v="fs" title="全画面">⛶</button></div>`;
    document.body.appendChild(VID.el);
    const v = VID.el.querySelector('video');
    v.addEventListener('error', () => { VID.err = v.src.startsWith('blob:') ? 'この動画はブラウザで再生できない形式です（H.264 の mp4 に変換してください。iPhone の HEVC/.mov は再生できないことがあります）' : `動画を読み込めません：${S.secret?.qlist?.[S.state?.qid]?.video || ''}（URL・ファイル名を確認してください）`; render(); });
    v.addEventListener('loadedmetadata', () => { VID.aspect = v.videoWidth && v.videoHeight ? v.videoWidth / v.videoHeight : 16 / 9; syncVideo(); });
    v.addEventListener('playing', () => { setBlocked(false); if (VID.err) { VID.err = null; render(); } });
    VID.el.addEventListener('click', e => {
      const t = e.target.closest('[data-v]'), P = vplayer();
      if (t?.dataset.v === 'fs') { document.fullscreenElement ? document.exitFullscreen() : VID.el.requestFullscreen?.().catch(() => {}); return; }
      if (t?.dataset.v === 're') { P.seek(0); P.play(); setBlocked(false); }
      else if (t?.dataset.v === 'play' || e.target === v) { P.paused() ? P.play() : P.pause(); setBlocked(false); }
      else if (e.target.closest('.vtrack')) { const r = e.target.closest('.vtrack').getBoundingClientRect(); P.seek((e.clientX - r.left) / r.width * P.d()); }
    });
    setInterval(() => {      // タイムラインの表示（動画・YouTube 共通）
      if (!VID.el || VID.el.style.display === 'none') return;
      const P = vplayer(), d = P.d();
      VID.el.querySelector('.vfill').style.width = (d ? P.t() / d * 100 : 0) + '%';
      VID.el.querySelector('.vtime').textContent = `${fmtT(P.t())} / ${fmtT(d)}`;
      VID.el.querySelector('.vbtn[data-v=play]').textContent = P.paused() ? '▶' : '❚❚';
    }, 250);
  }
  const v = VID.el.querySelector('video');
  if (!src) { VID.el.style.display = 'none'; if (!v.paused) v.pause(); VID.yt?.pauseVideo?.(); return; }
  // 動画の縦横比に合わせて枠を小さくし、黒い帯が出ないように中央に置く
  const r = slot.getBoundingClientRect(), BAR = 46, asp = src.kind === 'yt' ? 16 / 9 : (VID.aspect || 16 / 9);
  const w = Math.min(r.width, (r.height - BAR) * asp), h = w / asp + BAR;
  Object.assign(VID.el.style, { display: 'flex', left: r.left + (r.width - w) / 2 + 'px', top: r.top + (r.height - h) / 2 + 'px', width: w + 'px', height: h + 'px' });
  const key = qid + ':' + q.startAt + ':' + src.key;
  if (VID.key === key) return;
  VID.key = key; VID.kind = src.kind; VID.err = null; VID.aspect = null; setBlocked(false);
  VID.el.classList.toggle('isyt', src.kind === 'yt');
  if (src.kind === 'yt') {                                   // YouTube
    v.pause(); v.removeAttribute('src');
    loadYT().then(YT => {
      if (VID.yt) { VID.yt.loadVideoById({ videoId: src.id, startSeconds: 0 }); if (!q.open) VID.yt.pauseVideo(); return; }
      VID.yt = new YT.Player('ytp', { videoId: src.id, playerVars: { autoplay: q.open ? 1 : 0, controls: 0, rel: 0, modestbranding: 1, playsinline: 1 },
        events: { onReady: e => { if (q.open) { e.target.playVideo(); setTimeout(() => { if (e.target.getPlayerState() !== 1) setBlocked(true); }, 1500); } },
          onStateChange: e => { if (e.data === 1) setBlocked(false); }, onError: () => { VID.err = 'YouTube の動画を再生できません（限定公開ならOK、非公開・埋め込み禁止は不可）'; render(); } } });
    });
    return;
  }
  VID.yt?.pauseVideo?.();
  if (VID.url) { URL.revokeObjectURL(VID.url); VID.url = null; }
  if (src.kind === 'file') { VID.url = URL.createObjectURL(src.file); v.src = VID.url; } else v.src = src.src;
  v.currentTime = 0;
  if (q.open) vplayer().play();
}
function loadVideos(list) {
  for (const f of list) if (f.type.startsWith('video/') || /\.(mp4|mov|webm|m4v|mkv)$/i.test(f.name)) VID.files.set(f.name, f);
  VID.key = null; render();
}

// ---- チーム作りの投影：タイマーとリーダー ----
function projTeam() {
  const st = S.state || {}, teams = S.teams || {}, now = db.now(), ids = Object.keys(teams).sort((a, b) => +sid(a) - +sid(b));
  const clock = st.teamTimerEnd ? (st.teamTimerEnd > now ? `<div class="pclock" data-pclock="${st.teamTimerEnd}"></div>` : `<div class="pclock up">TIME UP</div>`) : '';
  return `<div class="ph"><div class="pe">${esc(stageOf('team'))}</div><div class="pt">${titleOf('team')}</div><div class="ps">チーム作り · 組队</div></div>${clock}
    <div class="pteams">${ids.map(tid => { const t = teams[tid], mem = Object.keys(t.members || {}).sort(), ld = t.leader && t.members?.[t.leader] ? t.leader : null;
      return `<div class="pteam"><div class="pn">TEAM <b>${esc(sid(tid))}</b><span class="pcnt2">${mem.length} / ${S.cfg.teamSize}</span></div>${tname(tid)}
        <div class="pleader">${ld ? `${ICON.crown}<span>${esc(sid(ld))}</span>${esc(name(ld))}` : '<i>Leader —</i>'}</div>
        <div class="pmem">${mem.filter(k => k !== ld).map(k => `<span>${esc(sid(k))} ${esc(name(k))}</span>`).join('')}</div></div>`; }).join('')}</div>`;
}
// ---- NASAゲームの正解発表 ----
function projNasa() {
  const st = S.state || {}, show = st.nasaShow || 0, assets = S.toolAssets || [], tp = toArr(S.secret?.toolPts), tteam = S.tools?.team || {};
  const head0 = `<div class="ph"><div class="pe">${esc(stageOf('nasa'))}</div><div class="pt">The <em>Answer</em></div><div class="ps">正解発表 · 公布答案</div></div>`;
  if (!show) return head0;
  const ok = assets.map((a, i) => i).filter(i => +tp[i] > 0);
  const item = (i, cls = '') => `<div class="pitem ${cls}"><img src="${assets[i]?.data || ''}" alt=""><span>${esc(assets[i]?.label || String(i + 1))}</span></div>`;
  const hits = teamToolScores(), ids = Object.keys(S.teams || {}).sort((a, b) => +sid(a) - +sid(b));
  return head0 + `<div class="pok"><div class="plab">CORRECT ITEMS · 正解の道具</div><div class="pitems pgrid" style="--cols:${Math.max(1, Math.ceil(ok.length / 2))}">${ok.map(i => item(i, 'ok')).join('')}</div></div>`
    + (show >= 2 ? `<div class="pnasa">${ids.map(tid => `<div class="pnrow"><div class="pn">TEAM <b>${esc(sid(tid))}</b>${tname(tid)}<div class="phit"><b>${tteam[tid] ? hits[tid] : '—'}</b> / ${S.cfg.pickCount}</div></div>
      <div class="pitems sm">${toArr(tteam[tid]).map(i => item(i, +tp[i] > 0 ? 'ok' : 'ng')).join('') || '<span class="pnone">—</span>'}</div></div>`).join('')}</div>` : '');
}
// ---- 最終順位の投影（下から1人ずつ発表） ----
function projFinal() {
  const rk = ranking(users(), points(), S.ctime), n = rk.length, rev = Math.min(S.state?.finalReveal || 0, n);
  const row = (r, i) => { const shown = i >= n - rev;
    return `<div class="prk ${i < 3 ? 'top top' + (i + 1) : ''} ${shown ? '' : 'hid'}"><span class="prn">${i === 0 && shown ? ICON.crown : ''}${i + 1}</span>${shown ? `<span class="prid">${esc(sid(r.id))}</span><span class="prnm">${esc(name(r.id))}</span><span class="prpt">${fmtN(r.total)}</span>` : '<span class="prnm">? ? ?</span>'}</div>`; };
  return `<div class="ph"><div class="pe">FINAL RESULT</div><div class="pt">Final <em>Ranking</em></div><div class="ps">最終順位 · 最终排名</div></div>
    <div class="pranks">${rk.map(row).join('')}</div>`;
}
// ---- タイマーの投影（文字なし、時間だけ大きく） ----
function projTimer() {
  const tm = S.timer || {}, remain = tRemain(tm), end = tm.dur && remain <= 0;
  return `<div class="ptimer ${end ? 'end' : !tm.running && tm.dur ? 'pause' : ''}"><svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="46" fill="none" stroke="rgba(255,255,255,.14)" stroke-width=".8"/>
    <circle class="ptarc" data-ptarc="1" cx="50" cy="50" r="46" fill="none" stroke="#e3cc95" stroke-width="1.6" stroke-linecap="round" stroke-dasharray="289" transform="rotate(-90 50 50)"/>
    <circle cx="50" cy="50" r="41" fill="none" stroke="rgba(201,169,106,.35)" stroke-width=".35"/></svg>
    <div class="ptnum">${end ? 'Time up!' : '<span data-tmr="1"></span>'}</div></div>`;
}
function projLine() {
  const st = S.state || {}, now = db.now(), tid = st.lineTeam, r = tid ? lineRun(tid) : {}, hint = r.hint || 0;
  const head0 = `<div class="ph"><div class="pt"><em>Lineup</em></div><div class="ps">小さい順に並ぼう</div></div>`;
  if (!tid || !S.teams?.[tid]) return head0;
  const open = r.open && now < (r.endAt || 0);
  const clock = open ? `<div class="pclock" data-pclock="${r.endAt}"></div>` : r.startAt ? `<div class="pclock up">TIME UP</div>` : r.dealAt ? `<div class="pclock up">READY</div>` : '';
  const hs = teamHints(tid);
  const gn = teamGenre(tid);
  return head0 + `<div class="pbigteam">TEAM <b>${esc(sid(tid))}</b></div>${tname(tid)}` + (gn ? `<div class="pgenre">${gn.icon} ${esc(gn.en)}<small>${esc(gn.ja)} · ${esc(gn.zh)}</small></div>` : '') + clock
    + `<div class="phints">${hint && hs.length ? hs.slice(0, hint).map((h, i) => `<div class="phint"><span>${i + 1}</span><div>${esc(h.en)}<small>${esc(h.ja)}　/　${esc(h.zh)}</small></div></div>`).join('') : '<div class="pnone">HINT —</div>'}</div>`;
}
function projMinor() {
  const m = S.minor || {}, q = m.q, now = db.now(), N = S.cfg.minorRounds, alive = minorAlive();
  const head0 = `<div class="ph"><div class="pe">${esc(stageOf('minor'))}${q ? ` · ROUND ${q.r} / ${N}` : ''}</div><div class="pt">${titleOf('minor')}</div><div class="ps">少数決サバイバル · 少ない方だけが生き残る</div></div>`;
  // 生き残りと脱落者の一覧（このラウンドで脱落した人は目立たせる）
  const board = () => { if (!m.players) return ''; const outs = minorPlayers().filter(k => m.out?.[k]).sort((a, b) => m.out[b] - m.out[a] || +sid(a) - +sid(b));
    return `<div class="pboard"><div class="pbcol pbin"><div class="pbh">SURVIVORS · 生き残り <b>${alive.length}</b></div><div class="pbl">${alive.map(k => `<span><i>${esc(sid(k))}</i>${esc(name(k))}</span>`).join('') || '<em>—</em>'}</div></div>
      <div class="pbcol pbout"><div class="pbh">OUT · 脱落 <b>${outs.length}</b></div><div class="pbl">${outs.map(k => `<span class="${q && m.out[k] === q.r ? 'now' : ''}"><i>${esc(sid(k))}</i>${esc(name(k))}<small>R${m.out[k]}</small></span>`).join('') || '<em>—</em>'}</div></div></div>`; };
  if (!q) return head0 + board();
  const open = q.open && now < q.startAt + q.limit * 1000, res = m.res?.[q.rk], show = q.judged && res;
  const opt = c => { const n = res?.[c.toLowerCase()] ?? 0, win = show && res.win === c, lose = show && res.win && res.win !== c;
    const names = show && m.showNames ? Object.entries(res.pick || {}).filter(([, v]) => v === c).map(([k]) => `<span>${esc(sid(k))} ${esc(name(k))}</span>`).join('') : '';
    return `<div class="popt ${win ? 'win' : ''} ${lose ? 'lose' : ''}"><div class="pl">${c}</div><div class="ptx">${esc(c === 'A' ? q.a : q.b)}</div>${show ? `<div class="pcnt">${n}<small>人</small></div>` : ''}${names ? `<div class="pnames">${names}</div>` : ''}</div>`; };
  return head0 + (open ? `<div class="pclock" data-pclock="${q.startAt + q.limit * 1000}"></div>` : !q.judged ? `<div class="pclock up">集計中…</div>` : `<div class="pverdict">${res.win ? `${res.win} の方が少数！` : '同数 → 全員セーフ'}</div>`)
    + `<div class="popts">${opt('A')}<div class="pvs">vs</div>${opt('B')}</div>` + (q.judged ? board() : '');
}

// ===== 本番：抽選会（紙の抽選。景品の番号ごとに画像と残りの個数、右に最終順位） =====
// lottery = { prizes: {n1: 個数}, left: {n1: 残り}, img: {n1: 画像} }
const lot = () => S.lottery || {};
// lottery.names = {n1: 景品名}
const lotNums = () => Object.entries(lot().prizes || {}).map(([k, c]) => ({ k, no: +k.slice(1), count: +c || 0 })).sort((a, b) => a.no - b.no);
const lotLeft = k => { const v = lot().left?.[k]; return v == null ? (+lot().prizes?.[k] || 0) : +v; };
function pgLot() {
  const nums = lotNums(), img = lot().img || {}, total = nums.reduce((a, x) => a + x.count, 0), left = nums.reduce((a, x) => a + lotLeft(x.k), 0);
  return head('抽選会', '結果発表のあと、最終順位の順に紙の抽選を引きます。投影画面には、景品（番号・画像・残りの数）と最終順位を出します。<br>番号が出たら「−1」を押すと残りが減り、なくなった番号は投影画面で消えます。')
    + `<div class="steps">
      ${step(1, '景品の番号と個数を登録', `<input id="lotprz" style="width:26em" placeholder="例：1:3, 2:2, 3:5（番号:個数）" value="${esc(nums.map(x => `${x.no}:${x.count}`).join(', '))}" data-keep>　<span class="hint">合計 ${total} 個</span>`, b('lotsave', '保存', '', 'main'), nums.length ? 'done' : 'now')}
      ${step(2, '番号ごとに画像を登録（下の表）', '画像は任意です。', '', nums.length && !Object.keys(img).length ? 'now' : '')}
      ${step(3, '投影画面を開く', 'タイトルは「Presents」。スマホには何も出ません。', projBtns('lot'), '')}</div>`
    + box(`景品（残り ${left} / ${total} 個）`, nums.length ? `<div class="scroll"><table class="tbl"><tr><th>番号</th><th>景品名</th><th>画像</th><th>個数</th><th>残り</th><th></th></tr>
      ${nums.map(x => { const lf = lotLeft(x.k); return `<tr><td><b style="font-size:20px">${x.no}</b></td>
        <td><input data-lotname="${x.k}" value="${esc(lot().names?.[x.k] || '')}" placeholder="例：ワイヤレスイヤホン" style="width:13em"></td>
        <td style="white-space:nowrap">${img[x.k] ? `<img src="${img[x.k]}" style="height:56px;border-radius:8px;vertical-align:middle;margin-right:8px">` : ''}<label class="ab">${img[x.k] ? '変更' : '画像を選ぶ'}<input type="file" accept="image/*" data-lotimg="${x.k}" hidden></label>${img[x.k] ? ' ' + b('lotimgdel', '消す', `data-n="${x.k}"`) : ''}</td>
        <td>${x.count}</td><td><b style="font-size:20px">${lf}</b></td>
        <td style="white-space:nowrap">${b('lotdec', '−1（出た）', `data-n="${x.k}" ${lf > 0 ? '' : 'disabled'}`, lf > 0 ? 'main' : '')} ${b('lotinc', '+1（戻す）', `data-n="${x.k}" ${lf < x.count ? '' : 'disabled'}`)}</td></tr>`; }).join('')}</table></div>`
      : '<p class="muted">まだありません</p>')
    + box('リセット', b('lotreset', '↺ 残りの数を最初に戻す（画像と個数はそのまま）', '', 'warn'));
}
function projLot() {
  const nums = lotNums(), img = lot().img || {}, rk = ranking(users(), points(), S.ctime);
  const orn = '<span class="lorn"><i></i>✦<i></i></span>';
  const cards = nums.map(x => { const lf = lotLeft(x.k), nm = lot().names?.[x.k] || '';
    return `<div class="lcard ${lf > 0 ? '' : 'gone'}"><div class="lno"><small>No.</small>${x.no}</div>
      <div class="lim">${img[x.k] ? `<img src="${img[x.k]}" alt="">` : `<span class="lph">${ICON.gift}</span>`}</div>
      <div class="lname">${esc(nm) || '&nbsp;'}</div>
      <div class="lleft">${lf > 0 ? `<span class="lx">×</span><b>${lf}</b><span class="lof">/ ${x.count}</span>` : '<span class="lgone">ALL GIVEN</span>'}</div></div>`; }).join('');
  const half = Math.ceil(rk.length / 2);
  const row = (r, i) => `<div class="lrow ${i < 3 ? 'top t' + (i + 1) : ''}"><span class="lr">${i + 1}</span><span class="lnm">${esc(name(r.id))}</span><span class="li">${esc(sid(r.id))}</span></div>`;
  return `<div class="lotstage"><div class="lsnow"></div>
    <div class="lothead">${orn}<div class="ltitle">Presents</div>${orn}</div>
    <div class="lsub">MERRY CHRISTMAS · ZHOU LAB</div>
    <div class="lotwrap"><div class="lotnums">${cards}</div>
      <div class="lotrank"><div class="lrh">${orn}<span>Ranking</span>${orn}</div>
        <div class="lrcols"><div>${rk.slice(0, half).map((r, i) => row(r, i)).join('')}</div><div>${rk.slice(half).map((r, i) => row(r, i + half)).join('')}</div></div></div></div></div>`;
}

// ===== 本番：結果発表 =====
function pgFinal() {
  const rk = ranking(users(), points(), S.ctime), n = rk.length;
  const st = S.state || {}, rev = Math.min(st.finalReveal || 0, n);
  return head('結果発表', '最終順位です。同点のときは「正解した問題の合計回答時間」が短い方が上。')
    + `<div class="steps">${step(1, '参加者の画面を「終了」にする', '', phaseBtn('end'), st.phase === 'end' ? 'done' : '')}
      ${step(2, '投影画面で発表（下の順位から1人ずつ）', `いま ${rev} / ${n} 人を発表済み　${projBtns('final')}`,
        `${b('finrev', '▶ 次の1人', 'data-v="1"', 'main')} ${b('finrev', '4位まで一気に', 'data-v="top3"')} ${b('finrev', '全員', 'data-v="all"')} ${b('finrev', '隠す', 'data-v="0"')}`, rev < n ? 'now' : 'done')}
      ${step(3, '参加者のスマホにも最終順位を出す', st.finalShow ? '<span class="ok">表示中</span>（「終了」画面に全員の順位が出ます）' : '「終了」画面に、全員の順位と自分の順位が出ます。',
        b('finshow', st.finalShow ? '隠す' : '📱 スマホに表示', '', st.finalShow ? '' : 'main'), st.finalShow ? 'done' : '')}</div>`
    + box('最終順位', rankTable(rk, n));
}
const rankTable = (rk, n) => `<div class="scroll"><table class="tbl"><tr><th>順位</th><th>参加者</th><th>チーム</th><th style="text-align:right">合計</th><th>内訳</th></tr>
  ${rk.map((r, i) => `<tr class="${i >= n - 3 && n > 3 ? 'low' : ''}"><td><b style="font-family:var(--serif);font-size:20px">${i === 0 ? '🏆 ' : ''}${i + 1}</b></td><td>${who(r.id)}</td><td>${tb(r.team)}</td>
    <td class="r" style="font-size:22px">${fmtN(r.total)}</td><td class="hint">${breakdown(r.id)}</td></tr>`).join('')}</table></div>`;
function breakdown(k) {
  const p = points()[k] || {}, ql = S.secret?.qlist || {};
  const g = { 個人戦: 0, チーム戦: 0, 少数決: 0, 一発逆転: 0, 手動: 0 };
  for (const [src, v] of Object.entries(p)) {
    if (src.startsWith('r2')) g.チーム戦 += v; else if (src.startsWith('r3')) g.少数決 += v; else if (/^m\d{6,}/.test(src)) g.手動 += v;
    else if (ql[src]?.round === 4) g.一発逆転 += v; else g.個人戦 += v;
  }
  return Object.entries(g).filter(([, v]) => v).map(([kk, v]) => `${kk} ${v > 0 ? '+' : ''}${fmtN(v)}`).join('　');
}

// ===== ツール：タイマー =====
const tRemain = tm => !tm ? 0 : tm.running ? Math.max(0, tm.endAt - db.now()) : (tm.remain || 0);
function pgTimer() {
  const tm = S.timer || {}, live = S.state?.phase === 'timer', remain = tRemain(tm);
  const dur = tm.dur || 300000;
  return head('タイマー', '他のゲームと同じく、押したときに全員のスマホにタイマーが大きく表示されます。終わったら、次のステージのページで画面を切り替えてください。')
    + `<div class="steps">
      ${step(1, '時間を決める', `<span class="rowf" style="margin-top:6px"><input id="tm_min" class="s" type="number" min="0" value="${Math.floor(dur / 60000)}" data-keep> 分
        <input id="tm_sec" class="s" type="number" min="0" max="59" value="${Math.round((dur % 60000) / 1000)}" data-keep> 秒　${[1, 3, 5, 10].map(m => b('tmpreset', `${m}分`, `data-m="${m}"`)).join(' ')}</span>`, '')}
      ${step(2, 'みんなの画面にタイマーを表示してスタート', live ? (tm.running ? '🟢 表示中・動作中' : remain > 0 ? '⏸ 一時停止中' : '⏰ 時間切れ') : '参加者の画面がタイマーに切り替わります。', b('tmstart', '▶ 表示してスタート', '', 'main big'), live ? 'done' : 'now')}
      ${step(3, '操作', '', live && tm.dur ? (tm.running ? b('tmpause', '⏸ 一時停止') : remain > 0 ? b('tmresume', '▶ 再開') : '') + b('tmadd', '＋30秒', 'data-s="30"') + b('tmadd', '−30秒', 'data-s="-30"') : '<span class="muted">スタート後に使えます</span>', live ? 'now' : '')}</div>`
    + box('投影画面', `<p class="hint">スクリーンにタイマーを大きく映します。</p>${projBtns('timer')}`)
    + box('いまのタイマー', `<div class="kpi" style="display:inline-block;min-width:240px"><div class="k">${live ? '参加者に表示中' : '表示していません'}</div><div class="v" style="font-size:56px" data-tmr="1"></div></div>`);
}

// ===== 管理：参加者 =====
function pgPeople() {
  const us = users();
  return head('参加者・チーム', '全員の状態の確認と、手動での調整ができます。')
    + box(`参加者（${uids().length}人）`, `<div class="scroll"><table class="tbl"><tr><th>参加者</th><th>接続</th><th>チーム</th><th style="text-align:right">得点</th><th></th></tr>
      ${uids().map(k => `<tr><td>${who(k)}</td><td>${S.presence?.[k] ? '🟢' : '⚪'}</td><td>${tb(us[k].team)}${us[k].team && S.teams?.[us[k].team]?.leader === k ? ' 👑' : ''}</td>
        <td class="r">${fmtN(total(k))}</td>
        <td style="text-align:right">${us[k].uid ? b('unbind', '端末の付け替えを許可', `data-u="${k}"`) : '<span class="hint">付け替え待ち</span>'} ${b('deluser', '削除', `data-u="${k}"`, 'warn')}</td></tr>`).join('')}</table></div>
      <p class="hint">参加者がスマホを変えたいときは「端末の付け替えを許可」を押してから、新しい端末で「IDで復帰」をしてもらいます。</p>`)
    + (S.cfg.testMode || botIds().length ? box(`🤖 テスト用 bot（いま ${botIds().length} 人）`, `<p class="hint">チームがないと進めないゲームを試すために、bot を作ります。bot は定員ごとにチームに入り、先頭の bot がリーダーになります（あとで「チーム作り」で変更可）。bot は回答しません。<br>テストモードを OFF にして保存するときにも、削除するか聞きます。</p>
      ${b('botadd', '🤖 bot を30人追加（チームも作る）', '', 'main')} ${botIds().length ? b('botdel', 'bot を全部削除', '', 'warn') : ''}`) : '')
    + box('チーム', teamTable(S.teams || {}) + `<div class="rowf" style="margin-top:10px">ID <input id="mt_u" class="s" data-keep> を チーム <input id="mt_t" class="s" data-keep> に ${b('mteam', '入れる', '', 'main')} ${b('mleader', 'リーダーにする')} ${b('unteam', 'チームから外す', '', 'warn')}</div>`);
}

// ===== 管理：得点 =====
function pgScore() {
  const rk = ranking(users(), points(), S.ctime);
  return head('得点の修正', 'トラブルがあったときに、手動で点を足したり引いたりできます。')
    + box('手動で加点・減点', `<div class="rowf">ID <input id="mp_id" class="s" data-keep> に <input id="mp_pt" type="number" style="width:8em" data-keep> 点 ${b('manualpt', '加える（マイナスで減点）', '', 'main')}</div>`)
    + box('現在の順位', rankTable(rk, rk.length));
}

// ---------- 操作 ----------
const val = id => document.getElementById(id)?.value?.trim() ?? '';
const setState = obj => db.update('state', obj);
async function setPoints(src, map) { const up = {}; for (const k of uids()) up[`${k}/${src}`] = map[k] ?? null; await db.update('points', up); }
function teamMemberResults(teamScores) {
  const { pts, rank } = rankPoints(teamScores, S.cfg.teamRankPts), pmap = {}, res = {};
  for (const [tid, t] of Object.entries(S.teams || {})) for (const k of Object.keys(t.members || {})) { pmap[k] = pts[tid] ?? 0; res[k] = { rank: rank[tid], pts: pts[tid] ?? 0 }; }
  return { pmap, res };
}
async function teamAdd(tid, k) {
  await teamRemove(k);
  await db.txn('teams/' + tid, cur => { cur = cur || { leader: k, members: {} }; cur.members = { ...(cur.members || {}), [k]: true }; if (!cur.leader) cur.leader = k; return cur; }, true);
  const n = +sid(tid); await db.txn('meta/teamCounter', c => Math.max(c || 0, n), true);
  await db.set(`users/${k}/team`, tid);
}
// ---- テスト用 bot ----
const botIds = () => uids().filter(k => users()[k]?.bot);
async function botAdd(n) {
  const size = Math.max(1, S.cfg.teamSize), start = (await db.txn('meta/userCounter', c => (c || 0) + n, true)) - n;
  const up = {}, ids = [];
  for (let i = 1; i <= n; i++) { const k = ukey(String(start + i)); ids.push(k); up[`users/${k}`] = { name: `Bot${String(start + i).padStart(2, '0')}`, bot: true }; }
  const nt = Math.ceil(n / size), t0 = (await db.txn('meta/teamCounter', c => (c || 0) + nt, true)) - nt;
  for (let j = 0; j < nt; j++) {
    const tid = 't' + (t0 + j + 1), mem = ids.slice(j * size, (j + 1) * size);
    up[`teams/${tid}`] = { leader: mem[0], members: Object.fromEntries(mem.map(k => [k, true])), bot: true };
    for (const k of mem) up[`users/${k}`].team = tid;     // 同じ更新の中で親と子のパスを両方書くと Firebase が拒否するので、ユーザーの中に入れる
  }
  await db.update('', up);
}
async function botDel() {
  const bots = new Set(botIds()), up = {};
  for (const k of bots) for (const p of ['users', 'points', 'ctime', 'presence']) up[`${p}/${k}`] = null;
  for (const [tid, t] of Object.entries(S.teams || {})) {
    const mem = Object.keys(t.members || {}), rest = mem.filter(k => !bots.has(k));
    if (!rest.length) up[`teams/${tid}`] = null;
    else if (rest.length < mem.length) { for (const k of mem) if (bots.has(k)) up[`teams/${tid}/members/${k}`] = null; if (bots.has(t.leader)) up[`teams/${tid}/leader`] = null; }
  }
  for (const k of bots) up[`line/nums/${k}`] = null;
  await db.update('', up);
  // ID の続きを、残っている人の最大に戻す
  const maxU = Math.max(0, ...uids().filter(k => !bots.has(k)).map(k => +sid(k)));
  const maxT = Math.max(0, ...Object.keys(S.teams || {}).filter(t => up[`teams/${t}`] !== null).map(t => +sid(t)));
  await db.update('meta', { userCounter: maxU, teamCounter: maxT });
}
// リーダーを変える（チームにいない人を選んだら、その人をチームに入れる）
async function setLeader(tid, k) {
  if (k && !S.teams?.[tid]?.members?.[k]) { const old = users()[k]?.team; if (old && old !== tid && S.teams?.[old]) await teamRemove(k); await db.set(`teams/${tid}/members/${k}`, true); await db.set(`users/${k}/team`, tid); }
  await db.set(`teams/${tid}/leader`, k);
}
async function teamRemove(k) {
  const old = users()[k]?.team; if (!old) return;
  await db.txn('teams/' + old, cur => { delete (cur.members || {})[k]; const rest = Object.keys(cur.members || {}).sort(); if (!rest.length) return null; if (cur.leader === k) cur.leader = null; return cur; });
  await db.set(`users/${k}/team`, null);
}
async function unpair(pid) {
  const p = S.pairs?.[pid]; if (!p) return;
  await db.update('', { [`pairs/${pid}`]: null, [`users/${p.a}/pair`]: null, [`users/${p.b}/pair`]: null, [`users/${p.a}/pairReq`]: null, [`users/${p.b}/pairReq`]: null });
}
async function minorAsk(qid) {
  const m = S.minor || {}, x = S.secret?.mlist?.[qid]; if (!x) return;
  if (!m.players && !m.ready) return alert('先に「準備する」を押してください');
  if (m.q?.open) return alert('いまの問題が締め切られてから出題してください');
  if (m.q && !m.q.judged) return alert('集計が終わるまで少し待ってください');
  if (m.used?.[qid] && !confirm('この問題はもう出しました。もう一度出しますか？')) return;
  if (!(m.round || 0)) { const add = uids().filter(k => !m.players?.[k]); if (add.length) await db.update('minor', Object.fromEntries(add.map(k => [`players/${k}`, true]))); }   // 第1問の前に来た人も参加者に入れる
  const r = (m.round || 0) + 1, rk = 'r' + r, limit = Math.max(3, +val('minorsec') || S.cfg.minorSec);
  await db.set('mvotes/' + rk, null);
  await db.update('minor', { round: r, [`used/${qid}`]: r, q: { rk, r, qid, a: x.a, b: x.b, limit, open: true, judged: false, startAt: TS }, ended: null });
  await setState({ phase: 'minor', result: null });
}
async function minorJudgeNow() {          // 締切後の自動判定（管理者画面が行う）
  const m = S.minor || {}, q = m.q; if (!q || q.open || q.judged) return;
  const votes = (await db.get('mvotes/' + q.rk)) || {};
  const J = minorJudge(minorAlive(), votes), up = { [`res/${q.rk}`]: { a: J.a, b: J.b, win: J.win, pick: J.pick }, 'q/judged': true };
  for (const k of J.out) up[`out/${k}`] = q.r;
  await db.update('minor', up);
}
async function giftStep(path, force) {
  await db.txn(path, cur => {
    if (cur.over || (!force && (!cur.deadline || db.now() < cur.deadline + 4000))) return;
    const ng = giftAuto(cur); if (!ng) return; ng.deadline = db.now() + S.cfg.giftTurnSec * 1000; return ng;
  });
}

const ACT = {
  logout: async () => { await auth.signOut(); location.reload(); },
  unbind: el => confirm('このIDを別の端末でログインできるようにしますか？（参加者がその端末で「IDで復帰」を使います）') && db.set(`users/${el.dataset.u}/uid`, null),
  go: el => { L.page = el.dataset.p; localStorage.setItem('xmas_admin_page', L.page); scrollTo(0, 0); render(); },
  phase: el => setState({ phase: el.dataset.p, result: null }),

  async qsave() {
    const round = +val('f_round'), type = val('f_type'), correct = val('f_cor'), limit = 0;
    if (type === 'ox' && !['O', 'X'].includes(correct)) return alert('○×の問題は、正解を ○ か × にしてください');
    if (type === 'abcd' && !['A', 'B', 'C', 'D'].includes(correct)) return alert('A〜Dの問題は、正解を A〜D から選んでください');
    const data = { round, type, correct, limit, title: val('f_title') || null, video: val('f_video') || null, choices: null };
    if (L.editQ) { await db.update(`secret/qlist/${L.editQ}`, data); L.editQ = null; }
    else {
      const n = await db.txn('meta/qCounter', c => (c || 0) + 1, true);
      await db.set(`secret/qlist/q${n}`, { ...data, no: Object.keys(S.secret?.qlist || {}).length + 1 });
    }
    document.getElementById('f_title')?.remove();
    render();
  },
  qedit: el => { document.querySelectorAll('[id^=f_]').forEach(i => i.remove()); L.editQ = el.dataset.q; app._html = ''; render(); scrollTo(0, 0); },
  qcancel: () => { document.querySelectorAll('[id^=f_]').forEach(i => i.remove()); L.editQ = null; app._html = ''; render(); },
  async qdel(el) {
    if (!confirm('この問題を削除しますか？')) return;
    await db.set(`secret/qlist/${el.dataset.q}`, null);
    const rest = Object.entries(S.secret?.qlist || {}).filter(([k]) => k !== el.dataset.q).sort((a, b) => a[1].no - b[1].no);
    const up = {}; rest.forEach(([k], i) => { up[`${k}/no`] = i + 1; }); if (rest.length) await db.update('secret/qlist', up);
  },
  async qstart(el) {
    const qid = el.dataset.q, x = S.secret.qlist[qid];
    if (S.questions?.[qid] && !confirm('もう一度出題すると、この問題の回答と得点はリセットされます。よいですか？')) return;
    await db.set('answers/' + qid, null); await db.set('results/' + qid, null);
    await setPoints(qid, {});
    await db.set('questions/' + qid, { no: x.no, round: x.round, type: x.type, limit: 0, open: true, startAt: TS });
    await setState({ phase: 'quiz', qid, result: null });
  },
  qclose: el => db.update('questions/' + el.dataset.q, { closeAt: db.now() + 1500 }),   // 1.5秒後に締切（その間にスマホが選択中の回答を確定）
  async qgrade(el) {
    const qid = el.dataset.q, q = S.questions[qid], correct = S.secret?.qlist?.[qid]?.correct;
    if (!correct) return alert('正解が登録されていません');
    const ans = (await db.get('answers/' + qid)) || {};
    let g;
    if (q.round === 4) {
      const totals = Object.fromEntries(uids().map(k => { const p = { ...(points()[k] || {}) }; delete p[qid]; return [k, sum(p)]; }));
      const it = S.r4items || {}, use = !it.applied || it.applied === qid;
      g = gradeR4(uids(), ans, correct, totals, null);      // 妨害アイテムは使わない
      for (const k of uids()) {
        const r = g.results[k];
        if (r.res === 'none') g.deltas[k] = 0;                                   // 答えなかった人は変化なし
        else if (r.res === 'ng' && S.cfg.r4WrongZero) g.deltas[k] = -Math.max(totals[k] || 0, 0);   // 不正解 → 持ち点0
        r.pts = g.deltas[k]; r.bet = g.bet[k];
      }
      void use;
      g.ctimes = {};
    } else g = gradeNormal(q, uids(), ans, correct, S.cfg);
    await setPoints(qid, g.deltas);
    const ct = {}; for (const k of uids()) ct[`${k}/${qid}`] = g.ctimes[k] ?? null;
    await db.update('ctime', ct);
    await db.set('results/' + qid, g.results);
    await db.update('questions/' + qid, { graded: true, open: false });
    await setState({ result: qid });
  },

  async itsave() {
    const out = {};
    for (const k of Object.keys(ITEMS)) {
      const h = ukey(val(`it_${k}_h`)), t = ukey(val(`it_${k}_t`));
      if ((h && !users()[h]) || (t && !users()[t])) return alert(`${ITEMS[k].ja}：そのIDの人はいません`);
      if (h && t && h === t) return alert(`${ITEMS[k].ja}：自分自身は指名できません`);
      if (h || t) out[k] = { holder: h || null, target: t || null };
    }
    if (S.r4items?.applied) out.applied = S.r4items.applied;
    await db.set('r4items', Object.keys(out).length ? out : null);
  },
  itclear: () => confirm('アイテムの設定を消しますか？') && db.set('r4items', null),

  mteam: async () => { const k = ukey(val('mt_u')), t = tkey(val('mt_t')); if (!k || !users()[k] || !t) return alert('IDかチーム番号が正しくありません'); await teamAdd(t, k); },
  async teamnew() {
    const ids = String(val('newld') || '').split(/[,、\s]+/).map(x => x.trim()).filter(Boolean).map(ukey);
    if (!ids.length) return alert('リーダーのIDを入れてください');
    const bad = ids.filter(k => !users()[k]); if (bad.length) return alert('そのIDの参加者がいません：' + bad.map(sid).join(', '));
    const nm = ids.length === 1 ? (val('newtn') || '').trim().slice(0, 20) : '';
    const t0 = (await db.txn('meta/teamCounter', c => (c || 0) + ids.length, true)) - ids.length;
    for (const [i, k] of ids.entries()) {
      const old = users()[k].team; if (old && S.teams?.[old]) await teamRemove(k);
      const tid = 't' + (t0 + i + 1);
      await db.set('teams/' + tid, { leader: k, members: { [k]: true }, ...(nm ? { name: nm } : {}) });
      await db.set(`users/${k}/team`, tid);
    }
    for (const id of ['newld', 'newtn']) { const x = document.getElementById(id); if (x) x.value = ''; }
  },
  async teamdel(el) {
    const tid = el.dataset.t, t = S.teams?.[tid]; if (!t) return;
    if (!confirm(`チーム${sid(tid)}を削除しますか？（メンバーはチームなしに戻ります）`)) return;
    const up = { [`teams/${tid}`]: null }; for (const k of Object.keys(t.members || {})) up[`users/${k}/team`] = null;
    await db.update('', up);
  },
  async lotsave() {
    const pr = {}; for (const part of String(val('lotprz') || '').split(/[,、\n]+/)) { const m = part.trim().match(/^(\d+)\s*[:：x×]\s*(\d+)$/) || part.trim().match(/^(\d+)$/); if (m) pr['n' + (+m[1])] = +(m[2] ?? 1); }
    if (!Object.keys(pr).length) return alert('「番号:個数」の形で入れてください（例：1:3, 2:2）');
    const left = {}; for (const [k, c] of Object.entries(pr)) left[k] = Math.min(c, lotLeft(k) ?? c);
    for (const k of Object.keys(pr)) if (lot().prizes?.[k] == null) left[k] = pr[k];
    await db.update('lottery', { prizes: pr, left });
  },
  lotdec: el => db.set(`lottery/left/${el.dataset.n}`, Math.max(0, lotLeft(el.dataset.n) - 1)),
  lotinc: el => db.set(`lottery/left/${el.dataset.n}`, Math.min(+lot().prizes?.[el.dataset.n] || 0, lotLeft(el.dataset.n) + 1)),
  lotimgdel: el => db.set(`lottery/img/${el.dataset.n}`, null),
  lotreset: () => confirm('残りの数を最初の個数に戻しますか？') && db.set('lottery/left', null),
  teamtimer: el => { const n = db.now(); return setState(el.dataset.v === '1' ? { teamTimerStart: n, teamTimerEnd: n + (+val('teammin') || 3) * 60000 } : { teamTimerEnd: null }); },
  nasashow: el => setState({ nasaShow: +el.dataset.v }),
  finshow: () => setState({ finalShow: !S.state?.finalShow }),
  finrev(el) {
    const n = uids().length, cur = S.state?.finalReveal || 0, v = el.dataset.v;
    return setState({ finalReveal: v === '1' ? Math.min(n, cur + 1) : v === 'top3' ? Math.max(cur, n - 3) : v === 'all' ? n : 0 });
  },
  botadd: () => botAdd(30),
  botdel: () => confirm('bot を全部削除しますか？（bot だけのチームも消えます）') && botDel(),
  mleader: async () => { const k = ukey(val('mt_u')), t = users()[k]?.team; if (!t) return alert('その人はチームに入っていません'); await db.set(`teams/${t}/leader`, k); },
  teamsize: () => { const n = Math.round(+val('teamsize')); if (!(n >= 1)) return alert('1以上の数字を入れてください'); db.set('config/teamSize', n); },
  unteam: async () => { const k = ukey(val('mt_u')); if (k) await teamRemove(k); },
  async mpair() {
    const a0 = ukey(val('mp_a')), b0 = ukey(val('mp_b'));
    if (!a0 || !b0 || a0 === b0 || !users()[a0] || !users()[b0]) return alert('IDが正しくありません');
    for (const k of [a0, b0]) if (users()[k].pair) await unpair(users()[k].pair);
    const [a, bb] = [a0, b0].sort(), pid = `${a}-${bb}`;
    await db.update('', { [`pairs/${pid}`]: { a, b: bb }, [`users/${a}/pair`]: pid, [`users/${bb}/pair`]: pid, [`users/${a}/pairReq`]: null, [`users/${bb}/pairReq`]: null });
  },
  unpair: el => confirm('このペアを解除しますか？') && unpair(el.dataset.p),
  async deluser(el) {
    const k = el.dataset.u; if (!confirm(`${name(k)}（ID ${sid(k)}）を削除しますか？`)) return;
    await teamRemove(k); if (users()[k]?.pair) await unpair(users()[k].pair);
    const up = { [`users/${k}`]: null, [`points/${k}`]: null, [`ctime/${k}`]: null, [`presence/${k}`]: null };
    if (uids().length <= 1) up['meta/userCounter'] = null;            // 最後の1人を消したら ID を 01 から振り直す
    await db.update('', up);
  },

  async toolupload() {
    const files = [...(document.getElementById('toolfiles')?.files || [])].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    if (!files.length) return alert('画像を選んでください');
    const out = [...(S.toolAssets || [])];
    for (const f of files) { const c = await compressImage(f, 360, 0.82); out.push({ data: c.data, name: c.name, label: c.name.replace(/\.[^.]+$/, '') }); }
    await db.set('assets/tools', out);
  },
  toolclear: () => confirm('道具の画像をすべて削除しますか？') && db.set('assets/tools', null),
  async toolsave() {
    const assets = S.toolAssets || [], up = {};
    assets.forEach((_, i) => { up[`${i}/label`] = val('tl' + i); });
    await db.update('assets/tools', up);
    await db.set('secret/toolPts', assets.map((_, i) => document.getElementById('tp' + i)?.checked ? 1 : 0));
    alert('保存しました');
  },
  async toolstart(el) {
    const min = +val('toolmin') || 7;
    if (S.tools && Object.keys(S.tools).length && confirm('前回の選択データ（チームの案・提出）を消してから始めますか？\nOK＝消す／キャンセル＝残す')) await db.set('tools', null);
    const now = db.now(); await setState({ phase: 'tools', toolStep: 'team', toolOpen: true, toolStartAt: now, toolEndAt: now + min * 60000, result: null });
  },
  toolstop: () => setState({ toolOpen: false }),
  qintro: el => setState({ phase: 'quizintro', intro: el.dataset.v, result: null }),
  async spotupload() {
    const f = document.getElementById('spotfile')?.files?.[0]; if (!f) return alert('画像を選んでください');
    const c = await compressImage(f, 1600, 0.85);
    await db.set('assets/spot', { data: c.data, aspect: c.aspect });
  },
  async spotstart() {
    const min = +val('spotmin') || 5, ans = toArr(S.secret?.spotAns);
    const now = db.now(); await setState({ phase: 'spot', spotOpen: true, spotStartAt: now, spotEndAt: now + min * 60000, spotCap: ans.length + S.cfg.spotExtra, result: null });
  },
  spotstop: () => setState({ spotOpen: false }),
  async grade2(el) {
    const k = el.dataset.k;
    let pmap = {}, res = {};
    if (k === 'r2tools') {             // NASA：当てた数 × 1個あたりの点（順位制ではない）
      const hits = teamToolScores();
      for (const [tid, t] of Object.entries(S.teams || {})) for (const m of Object.keys(t.members || {})) { pmap[m] = (hits[tid] || 0) * S.cfg.nasaPer; res[m] = { hits: hits[tid] || 0, pts: pmap[m] }; }
    } else ({ pmap, res } = teamMemberResults(teamSpotScores()));
    await setPoints(k, pmap); await db.set('results/' + k, res);
    await setState({ result: k, ...(k === 'r2tools' ? { toolOpen: false } : { spotOpen: false }) });
  },

  gsecsave: () => db.set('config/giftTurnSec', Math.max(5, +val('gsec') || 60)),
  async giftstart(el) {
    const n = +el.dataset.n, pairs = S.pairs || {};
    if (!Object.keys(pairs).length) return alert('ペアがいません');
    if (S.gift?.['g' + n] && !confirm(`ゲーム ${n} をやり直しますか？（このゲームの得点は消えます）`)) return;
    const games = {}, up = {};
    for (const [pid, p] of Object.entries(pairs)) {
      let first = p.first;
      if (!first) { first = Math.random() < 0.5 ? 'a' : 'b'; up[`pairs/${pid}/first`] = first; }
      games[pid] = { ...giftNew(p.a, p.b, n % 2 === 1 ? first : other(first)), deadline: db.now() + S.cfg.giftTurnSec * 1000 };
      up[`points/${p.a}/r3g${n}`] = null; up[`points/${p.b}/r3g${n}`] = null;
    }
    await db.update('', up);
    await db.set('gift/g' + n, games);
    await setState({ phase: 'gift', giftGame: n, result: null });
    L.giftN = n;
  },
  giftview: el => { L.giftN = +el.dataset.n; render(); },
  async giftdel(el) {          // 1ゲーム分を削除（そのゲームの得点も消す）
    const n = +el.dataset.n; if (!confirm(`ゲーム ${n} を削除しますか？（このゲームの得点も消えます）`)) return;
    const up = { [`gift/g${n}`]: null };
    for (const k of uids()) up[`points/${k}/r3g${n}`] = null;
    if (+S.state?.giftGame === n) up['state/giftGame'] = null;
    await db.update('', up); L.giftN = null;
  },
  async giftreset() {          // R3 をまるごと最初から（ゲーム1から）
    if (!confirm('R3 のゲームをすべて削除して、ゲーム1からやり直せる状態にしますか？（R3 の得点も消えます。ペアはそのまま）')) return;
    const up = { gift: null, 'state/giftGame': null };
    for (const k of uids()) for (const src of Object.keys(points()[k] || {})) if (src.startsWith('r3g')) up[`points/${k}/${src}`] = null;
    for (const pid of Object.keys(S.pairs || {})) up[`pairs/${pid}/first`] = null;
    await db.update('', up); L.giftN = null;
  },
  giftskip: el => giftStep(`gift/g${el.dataset.n}/${el.dataset.p}`, true),

  // ---- おでこ整列 ----
  lineteam: el => setState({ phase: 'line', lineTeam: el.dataset.t, result: null }),
  async linedeal() {
    const tid = S.state?.lineTeam; if (!tid || !S.teams?.[tid]) return alert('先にチームを選んでください');
    const mem = Object.keys(S.teams[tid].members || {}); if (!mem.length) return alert('このチームにメンバーがいません');
    if (lineRun(tid).dealAt && !confirm(`チーム${sid(tid)}の数字を配り直しますか？`)) return;
    const up = {}; for (const [k, n] of Object.entries((g => g && g !== 'num' ? lineDealEmoji(mem, g) : S.cfg.lineHard ? lineDealHard(mem) : lineDeal(mem))(S.cfg.lineEmoji ? pickGenre(tid) : null))) up[`nums/${k}`] = n;
    up[`judge/${tid}`] = null; await db.update('line', up);
    await setState({ phase: 'line', [`lineRun/${tid}`]: { dealAt: db.now() + 5000, hint: 0 } });
  },
  async linego() {
    const tid = S.state?.lineTeam, r = lineRun(tid); if (!r.dealAt) return alert('先に数字を配ってください');
    const min = +val('linemin') || S.cfg.lineSec / 60, start = Math.max(db.now(), r.dealAt);
    await setState({ [`lineRun/${tid}/startAt`]: start, [`lineRun/${tid}/endAt`]: start + min * 60000, [`lineRun/${tid}/open`]: true });
  },
  async linereset() {
    const tid = S.state?.lineTeam; if (!tid) return;
    if (!confirm(`チーム${sid(tid)}をやり直しますか？（数字・時間・ヒント・判定が消えて、配る前に戻ります）`)) return;
    const up = { [`judge/${tid}`]: null }; for (const k of Object.keys(S.teams?.[tid]?.members || {})) up[`nums/${k}`] = null;
    await db.update('line', up); await setState({ [`lineRun/${tid}`]: null });
  },
  async lineresetall() {
    if (!confirm('おでこ整列を全部リセットしますか？（全チームの数字・判定・得点が消えます）')) return;
    await db.set('line', null); await setPoints('r2line', {}); await db.set('results/r2line', null);
    await setState({ lineRun: null, lineTeam: null, result: null });
  },
  lineend: () => setState({ [`lineRun/${S.state?.lineTeam}/open`]: false }),
  linehint: el => setState({ [`lineRun/${S.state?.lineTeam}/hint`]: +el.dataset.n }),
  linejudge: el => { const tid = el.dataset.t, v = el.dataset.v === '1'; return db.set(`line/judge/${tid}`, S.line?.judge?.[tid] === v ? null : v); },
  async gradeline() {
    const judge = S.line?.judge || {}, pmap = {}, res = {};
    const miss = teamIds().filter(t => judge[t] == null && teamNums(t).length);
    if (miss.length && !confirm(`まだ判定していないチームがあります（チーム${miss.map(sid).join('、')}）。失敗として採点しますか？`)) return;
    for (const tid of teamIds()) for (const k of Object.keys(S.teams[tid].members || {})) { const ok = judge[tid] === true; pmap[k] = ok ? S.cfg.lineWin : 0; res[k] = { ok, pts: pmap[k] }; }
    await setPoints('r2line', pmap); await db.set('results/r2line', res);
    await setState({ result: 'r2line' });
  },
  // ---- 少数決 ----
  async msave() {
    const a = val('m_a'), bb = val('m_b'); if (!a || !bb) return alert('A と B の両方を入れてください');
    const n = await db.txn('meta/mCounter', c => (c || 0) + 1, true);
    await db.set(`secret/mlist/m${n}`, { a, b: bb, no: mlist().length + 1 });
    for (const id of ['m_a', 'm_b']) { const i = document.getElementById(id); if (i) i.value = ''; }
  },
  async mdel(el) {
    if (!confirm('この問題を削除しますか？')) return;
    await db.set(`secret/mlist/${el.dataset.m}`, null);
    const up = {}; mlist().filter(([k]) => k !== el.dataset.m).forEach(([k], i) => { up[`${k}/no`] = i + 1; }); if (Object.keys(up).length) await db.update('secret/mlist', up);
  },
  async minorinit() {
    if ((S.minor?.players || S.minor?.ready) && !confirm('少数決をはじめからやり直しますか？（全員が生き残りに戻り、少数決の得点も消えます）')) return;
    await db.set('minor', { ready: true, players: Object.fromEntries(uids().map(k => [k, true])), round: 0, showNames: !!S.minor?.showNames });   // 参加者が0人でも出題できるように ready を立てる
    await db.set('mvotes', null); await setPoints('r3minor', {}); await db.set('results/r3minor', null);
    await setState({ phase: 'minor', result: null });
  },
  minorask: el => minorAsk(el.dataset.m),
  minorrand() {
    const pool = mlist().filter(([k]) => !S.minor?.used?.[k]);
    if (!pool.length) return alert('未出題の問題がありません');
    return minorAsk(pool[Math.floor(Math.random() * pool.length)][0]);
  },
  minorclose: () => db.update('minor/q', { open: false }),
  minorrevive: el => db.set(`minor/out/${el.dataset.u}`, null),
  async minorgrade() {
    const m = S.minor || {}, players = minorPlayers(); if (!players.length) return alert('まだ始まっていません');
    const rounds = Object.keys(m.res || {}).length;
    if (m.q?.open) return alert('いまのラウンドが終わってから押してください');
    const res = minorScore(players, m.out, rounds, S.cfg), pmap = Object.fromEntries(players.map(k => [k, res[k].pts]));
    await setPoints('r3minor', pmap); await db.set('results/r3minor', res);
    await db.update('minor', { ended: true }); await setState({ result: 'r3minor' });
  },
  projwin: el => window.open(location.pathname + '?proj=' + el.dataset.k + (MOCK && location.search.includes('mock') ? '&mock' : ''), 'proj_' + el.dataset.k, 'width=1280,height=760'),
  projhere: el => { L.proj = el.dataset.k; render(); document.documentElement.requestFullscreen?.().catch(() => {}); },
  projclose: () => { if (VID.el) { VID.el.querySelector('video').pause(); VID.el.style.display = 'none'; } L.proj = null; document.fullscreenElement && document.exitFullscreen?.(); render(); },

  tmpreset: el => { const m = document.getElementById('tm_min'), s2 = document.getElementById('tm_sec'); if (m) m.value = el.dataset.m; if (s2) s2.value = 0; },
  async tmstart() {
    const dur = ((+val('tm_min') || 0) * 60 + (+val('tm_sec') || 0)) * 1000; if (!(dur > 0)) return alert('時間を入れてください');
    await db.set('timer', { dur, running: true, endAt: db.now() + dur, remain: dur });
    await setState({ phase: 'timer', result: null });
  },
  tmpause: () => db.update('timer', { running: false, remain: tRemain(S.timer) }),
  tmresume: () => db.update('timer', { running: true, endAt: db.now() + (S.timer?.remain || 0) }),
  tmadd: el => { const tm = S.timer || {}, d = +el.dataset.s * 1000; return tm.running ? db.update('timer', { endAt: Math.max(db.now(), tm.endAt + d) }) : db.update('timer', { remain: Math.max(0, (tm.remain || 0) + d) }); },
  async rlsave(el) {
    const k = el.dataset.k, out = {};
    for (const l of ['ja', 'en', 'zh']) {
      out[l] = (document.getElementById(`rl_${k}_${l}`)?.value || '').trim();
      const sv = (document.getElementById(`rs_${k}_${l}`)?.value || '').trim(); if (sv) out['sub_' + l] = sv;
    }
    const tv = (document.getElementById('rt_' + k)?.value || '').trim(); if (tv) out.title = tv;
    const gv = (document.getElementById('rg_' + k)?.value || '').trim(); if (gv) out.stage = gv;
    await db.set('rules/' + k, out);
  },
  async rlreset(el) {
    const k = el.dataset.k; if (!confirm('このステージのルールを初期値に戻しますか？')) return;
    for (const l of ['ja', 'en', 'zh']) { document.getElementById(`rl_${k}_${l}`)?.remove(); document.getElementById(`rs_${k}_${l}`)?.remove(); }
    document.getElementById('rt_' + k)?.remove();
    await db.set('rules/' + k, null);
  },
  async manualpt() {
    const k = ukey(val('mp_id')), n = Math.round(+val('mp_pt'));
    if (!k || !users()[k] || !n) return alert('IDか点数が正しくありません');
    await db.set(`points/${k}/m${Date.now()}`, n);
    const i = document.getElementById('mp_pt'); if (i) i.value = '';
  },
  async cfgsave() {
    const out = {};
    for (const k of Object.keys(CFG_DEFAULT)) {
      if (!document.getElementById('cfg_' + k)) { out[k] = S.cfg[k]; continue; }
      if (typeof CFG_DEFAULT[k] === 'boolean') { out[k] = !!document.getElementById('cfg_' + k)?.checked; continue; }
      const v = val('cfg_' + k);
      out[k] = Array.isArray(CFG_DEFAULT[k]) ? v.split(/[,\s、]+/).filter(Boolean).map(Number) : Number(v);
      if (Array.isArray(out[k]) ? out[k].some(isNaN) : isNaN(out[k])) return alert('数字ではない値があります：' + (CFG_LABEL[k]?.[1] || k));
    }
    await db.set('config', out);
    if (S.cfg.testMode && !out.testMode && botIds().length && confirm(`テストモードをOFFにしました。bot ${botIds().length} 人も削除しますか？`)) await botDel();
    alert('保存しました');
  },
  cfgdefault: () => confirm('配点・設定を初期値に戻しますか？') && db.set('config', CFG_DEFAULT),
  async backup() {
    const all = await db.get('');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(all, null, 1)], { type: 'application/json' }));
    a.download = `xmas-backup-${Date.now()}.json`; a.click();
  },
  async wipe() {
    if (!confirm('本当にすべてのデータ（参加者・得点・画像・問題リスト・ルール・設定）を消しますか？\n何も残りません。')) return;
    if (prompt('確認のため DELETE と入力してください') !== 'DELETE') return;
    await db.set('', null);
  },
  async wipeplay() {
    if (!confirm('ゲームの記録（得点・回答・結果・チーム・ペア・ゲーム）を消します。\n参加者・画像・問題リスト・ルール・設定は残ります。')) return;
    const up = { ...PLAY_DATA, state: { phase: 'lobby' }, 'meta/teamCounter': null };
    for (const k of uids()) { up[`users/${k}/team`] = null; up[`users/${k}/pair`] = null; up[`users/${k}/pairReq`] = null; }
    await db.update('', up);
  },
  async wipepeople() {
    if (!confirm('参加者も含めて消します（全員ログイン画面に戻り、IDは 01 から振り直しになります）。\n画像・問題リスト・ルール・設定は残ります。')) return;
    await db.update('', { ...PLAY_DATA, users: null, presence: null, state: { phase: 'lobby' }, 'meta/userCounter': null, 'meta/teamCounter': null });
  },
};

app.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (el && ACT[el.dataset.act]) {           // 失敗したら黙らずに知らせる（Firebase に拒否されたときなど）
    Promise.resolve().then(() => ACT[el.dataset.act](el)).catch(err => { console.error(err); alert('うまくいきませんでした：' + (err?.message || err)); });
    return;
  }
  const sp = e.target.closest('#aspot');
  if (sp) {
    const r = sp.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    const aspect = S.spotAsset?.aspect || 1, ans = toArr(S.secret?.spotAns);
    const i = ans.findIndex(a => Math.hypot(a.x - x, (a.y - y) * aspect) <= S.cfg.spotRadius);
    if (i >= 0) ans.splice(i, 1); else ans.push({ x: +x.toFixed(4), y: +y.toFixed(4) });
    db.set('secret/spotAns', ans.length ? ans : null);
  }
});
app.addEventListener('input', e => {        // 入力中の時間は再描画で消えないように覚えておく
  if (e.target.id === 'teammin') L.teamMin = e.target.value;
  if (e.target.id === 'linegenre') L.lineGenre = e.target.value;
  if (e.target.id === 'minorsec') L.minorSec = e.target.value;
  if (e.target.id === 'linemin') L.lineMin = e.target.value;
});
app.addEventListener('change', e => {
  if (e.target.id === 'spotteam') { L.spotTeam = e.target.value; render(); }
  if (e.target.id === 'vfolder' || e.target.id === 'vfiles') loadVideos([...e.target.files]);
  if (e.target.dataset?.leader) setLeader(e.target.dataset.leader, e.target.value || null);
  if (e.target.dataset?.tname) db.set(`teams/${e.target.dataset.tname}/name`, e.target.value.trim().slice(0, 20) || null);
  if (e.target.id === 'linegenre') L.lineGenre = e.target.value;
  if (e.target.dataset?.lotname) db.set(`lottery/names/${e.target.dataset.lotname}`, e.target.value.trim().slice(0, 30) || null);
  if (e.target.dataset?.lotimg && e.target.files?.[0]) compressImage(e.target.files[0], 600, 0.85).then(c => db.set(`lottery/img/${e.target.dataset.lotimg}`, c.data)).catch(err => alert('画像を読み込めませんでした：' + err));
  if (e.target.id === 'mnames') db.set('minor/showNames', e.target.checked);
});

function tick() {
  for (const el of document.querySelectorAll('[data-deadline]')) el.textContent = fmtSec(+el.dataset.deadline - db.now());
  for (const el of document.querySelectorAll('[data-pclock]')) el.textContent = mmss(+el.dataset.pclock - db.now());
  for (const el of document.querySelectorAll('[data-ptarc]')) { const tm = S.timer || {}; el.style.strokeDashoffset = 289 * (1 - (tm.dur ? Math.max(0, tRemain(tm)) / tm.dur : 0)); }
  for (const el of document.querySelectorAll('[data-tmr]')) { const s2 = Math.ceil(tRemain(S.timer) / 1000); el.textContent = `${Math.floor(s2 / 60)}:${String(s2 % 60).padStart(2, '0')}`; }
}

// 自動処理：問題の自動締切、R2の終了、R3の時間切れ・加点の保険
let busy = false;
setInterval(async () => {
  tick();
  if (PROJ) { render(); return; }       // 投影用ウィンドウは表示だけ（判定などは管理画面が行う）
  if (busy) return; busy = true;
  try {
    const st = S.state || {}, now = db.now();
    for (const [qid, q] of Object.entries(S.questions || {})) {
      if (q.open && q.limit && now > q.startAt + q.limit * 1000 + 1500) await db.update('questions/' + qid, { open: false });
      else if (q.open && q.closeAt && now > q.closeAt) await db.update('questions/' + qid, { open: false });
    }
    if (st.toolOpen && now > st.toolEndAt) await setState({ toolOpen: false });
    if (st.spotOpen && now > st.spotEndAt) await setState({ spotOpen: false });
    for (const [tid, r] of Object.entries(st.lineRun || {})) if (r.open && now > r.endAt) await setState({ [`lineRun/${tid}/open`]: false });
    const mq = S.minor?.q;
    if (mq?.open && now > mq.startAt + mq.limit * 1000 + 1500) await db.update('minor/q', { open: false });
    else if (mq && !mq.open && !mq.judged) await minorJudgeNow();
    if (L.proj) render();
    const up = {};
    for (const [gk, games] of Object.entries(S.gift || {})) {          // R3：時間切れの保険と、終わったペアへの自動加点
      const n = gk.slice(1);
      for (const [pid, g] of Object.entries(games || {})) {
        if (!g.over) { if (st.phase === 'gift' && +st.giftGame === +n && g.deadline && now > g.deadline + 4000) await giftStep(`gift/${gk}/${pid}`, false); continue; }
        const src = 'r3g' + n, va = (g.score?.a || 0) * S.cfg.giftMul, vb = (g.score?.b || 0) * S.cfg.giftMul;
        if (points()[g.a]?.[src] !== va) up[`${g.a}/${src}`] = va;
        if (points()[g.b]?.[src] !== vb) up[`${g.b}/${src}`] = vb;
      }
    }
    if (Object.keys(up).length) await db.update('points', up);
  } finally { busy = false; }
}, 500);
render();

addEventListener('resize', () => { if (L.proj) syncVideo(); });
