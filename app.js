'use strict';
/* v2 UI: 元リポジトリの演出言語（最終手ハイライト／勝敗スタンプ／チーム色）を移植した自前実装 */
const S = window.Shogi;
let game = S.createGame('fusion');
let sel = null; // {kind:'board',r,c} | {kind:'hand',side,t}
let lastMove = null; // {from:[r,c]|null,to:[r,c],capture:bool}
let soundOn = true;
const $ = id => document.getElementById(id);
const sideName = s => s === 'sente' ? '▲先手' : '△後手';
const PROMOTED = new Set(['to','nkyo','nkei','ngin','uma','ryu']);

/* ---- 簡易サウンド（自前シンセ: 駒音・取得・融合・勝利） ---- */
let actx = null;
function beep(freq, dur, type, gain, when = 0) {
  if (!soundOn) return;
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    if (actx.state === 'suspended') actx.resume();
    const t = actx.currentTime + when;
    const o = actx.createOscillator(), g = actx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(actx.destination); o.start(t); o.stop(t + dur);
  } catch (e) { /* 音が出ない環境では無音で続行 */ }
}
const sfx = {
  move() { beep(190, 0.07, 'triangle', 0.25); beep(90, 0.05, 'sine', 0.2); },
  capture() { beep(150, 0.09, 'triangle', 0.3); beep(320, 0.08, 'square', 0.12, 0.02); },
  select() { beep(520, 0.04, 'sine', 0.08); },
  fuse() { beep(660, 0.09, 'sine', 0.16); beep(880, 0.12, 'sine', 0.16, 0.07); },
  pass() { beep(440, 0.06, 'sine', 0.14); beep(587, 0.08, 'sine', 0.14, 0.05); },
  win() { [523, 659, 784, 1046].forEach((f, i) => beep(f, 0.16, 'triangle', 0.18, i * 0.09)); },
};

function targets() {
  if (!sel) return [];
  if (sel.kind === 'hand') return S.legalDrops(game, sel.t).map(([r, c]) => ({ r, c }));
  const ms = S.legalMovesFrom(game, sel.r, sel.c);
  const out = ms.map(m => ({ r: m.to[0], c: m.to[1], move: m, capture: !!game.board[m.to[0]][m.to[1]] }));
  if (game.mode === 'touchdown' && game.ball && game.ball.carrier &&
      game.ball.carrier[0] === sel.r && game.ball.carrier[1] === sel.c)
    for (const [r, c] of S.passTargets(game)) out.push({ r, c, pass: true });
  return out;
}

function stamp(main, sub) {
  const el = $('stamp'); $('stampText').innerHTML = `${main}<small>${sub || ''}</small>`;
  el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
  clearTimeout(stamp._t); stamp._t = setTimeout(() => el.classList.remove('show'), 2300);
}

function render() {
  const checked = !game.winner && S.inCheck(game.board, game.turn);
  $('turn').innerHTML = game.winner
    ? `🏆 ${sideName(game.winner)}の勝ち（${game.winReason}）`
    : `${sideName(game.turn)}の手番` + (checked ? '　<span class="check">王手！</span>' : '');
  $('goteBar').classList.toggle('turn-now', !game.winner && game.turn === 'gote');
  $('senteBar').classList.toggle('turn-now', !game.winner && game.turn === 'sente');

  const board = $('board'); board.innerHTML = '';
  const ts = targets();
  const kingAt = checked ? findKing(game.turn) : null;
  for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) {
    const d = document.createElement('button'); d.className = 'cell';
    if ((r === 3 || r === 6) && (c === 3 || c === 6)) d.classList.add('hoshi');
    const p = game.board[r][c];
    const isBall = game.ball && game.ball.r === r && game.ball.c === c;
    const isCarrier = game.ball && game.ball.carrier && game.ball.carrier[0] === r && game.ball.carrier[1] === c;
    if (isCarrier) d.classList.add('carrier');
    if (lastMove && lastMove.to && lastMove.to[0] === r && lastMove.to[1] === c) {
      d.classList.add('lastmove');
      if (lastMove.capture) d.classList.add('cap-flash');
    }
    if (sel && sel.kind === 'board' && sel.r === r && sel.c === c) d.classList.add('sel');
    if (kingAt && kingAt[0] === r && kingAt[1] === c) d.classList.add('check-cell');
    const t = ts.find(x => x.r === r && x.c === c);
    if (t) d.classList.add(t.pass ? 'pass-target' : (t.capture ? 'capture-target' : 'target'));
    if (p) {
      const span = document.createElement('span');
      const name = S.NAMES[p.t];
      span.className = 'piece' + (p.s === 'gote' ? ' gote' : '') + (PROMOTED.has(p.t) ? ' promoted' : '') + (name.length > 1 ? ' long' : '');
      if (lastMove && lastMove.to && lastMove.to[0] === r && lastMove.to[1] === c) span.classList.add('moved');
      span.textContent = name;
      d.appendChild(span);
    }
    if (isBall) {
      const b = document.createElement('span'); b.className = 'ball'; b.textContent = '球';
      d.appendChild(b);
    }
    d.onclick = () => cellClick(r, c);
    board.appendChild(d);
  }
  renderHand('gote'); renderHand('sente');

  const isFusion = game.mode === 'fusion';
  $('fusionPanel').style.display = isFusion ? 'block' : 'none';
  $('ballPanel').style.display = isFusion ? 'none' : 'block';
  if (isFusion) {
    const fu = game.hands[game.turn].fu || 0;
    $('fusionInfo').textContent = `${sideName(game.turn)}の持ち歩: ${fu}枚`;
    document.querySelectorAll('[data-fuse]').forEach(b => {
      const cost = S.FUSION_COST[b.dataset.fuse];
      b.disabled = !!game.winner || fu < cost;
      b.innerHTML = `<b>${S.NAMES[b.dataset.fuse]}</b>歩 ${cost}枚`;
    });
  } else {
    const car = game.ball.carrier;
    $('ballInfo').textContent = car
      ? `保持者: ${sideName(game.board[car[0]][car[1]].s)}の${S.NAMES[game.board[car[0]][car[1]].t]}。保持駒を選ぶと味方へのパス先が光ります。保持駒が取られるとボールは取った駒へ移ります。`
      : 'ボールは5五にあります。そのマスへ移動した駒が保持者になります。相手陣地の最奥段まで運べばタッチダウン勝ちです。';
  }
  $('log').innerHTML = game.log.slice(-10).reverse()
    .map(x => `<li><b>${x.n}</b> ${x.text}</li>`).join('');
}
function findKing(s) {
  for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) {
    const p = game.board[r][c]; if (p && p.t === 'ou' && p.s === s) return [r, c];
  }
  return null;
}
function renderHand(side) {
  const el = $(side + 'Hand'); el.innerHTML = '';
  const h = game.hands[side];
  const keys = Object.keys(h).filter(t => h[t] > 0);
  if (!keys.length) { el.innerHTML = '<span class="none">持駒なし</span>'; return; }
  for (const t of keys) {
    const b = document.createElement('button');
    b.className = 'hand-piece' + (side === 'gote' ? ' gote-h' : '');
    if (PROMOTED.has(t)) b.style.color = '#c92c15';
    if (sel && sel.kind === 'hand' && sel.side === side && sel.t === t) b.classList.add('sel');
    b.innerHTML = `${S.NAMES[t]}<span class="cnt">${h[t]}</span>`;
    b.disabled = game.turn !== side || !!game.winner;
    b.onclick = () => { sel = { kind: 'hand', side, t }; sfx.select(); render(); };
    el.appendChild(b);
  }
}
function pushLog(text) { game.log.push({ n: game.moveCount + 1, text }); }
function afterAction(kind, to, capture) {
  lastMove = { from: null, to, capture: !!capture };
  if (game.winner) {
    sfx.win();
    stamp(game.winReason === 'タッチダウン' ? 'タッチダウン！' : `${sideName(game.winner)}の勝ち`, game.winReason);
  } else if (kind === 'capture') sfx.capture();
  else if (kind === 'pass') sfx.pass();
  else if (kind === 'fuse') { sfx.fuse(); stamp('融合！', ''); setTimeout(() => $('stamp').classList.remove('show'), 900); }
  else sfx.move();
  sel = null; render();
}
function cellClick(r, c) {
  if (game.winner) return;
  const ts = targets();
  const t = ts.find(x => x.r === r && x.c === c);
  if (sel && t) {
    if (t.pass) { if (S.passBall(game, [r, c])) { pushLog('ボールをパス'); afterAction('pass', [r, c]); } return; }
    if (sel.kind === 'hand') {
      const wasCapture = false;
      if (S.applyMove(game, { drop: sel.t, to: [r, c] })) { pushLog(`${S.NAMES[sel.t]}を打った`); afterAction('move', [r, c], wasCapture); }
      return;
    }
    const moves = S.legalMovesFrom(game, sel.r, sel.c).filter(m => m.to[0] === r && m.to[1] === c);
    if (moves.length > 1) { showPromo(moves, [r, c]); return; }
    if (moves.length === 1) {
      const cap = !!game.board[r][c];
      if (S.applyMove(game, moves[0])) { pushLog('指した'); afterAction(cap ? 'capture' : 'move', [r, c], cap); }
      return;
    }
  }
  const p = game.board[r][c];
  const isOwn = p && p.s === game.turn;
  sel = isOwn ? { kind: 'board', r, c } : null;
  if (isOwn) sfx.select();
  render();
}
function showPromo(moves, to) {
  const modal = $('promoModal'); modal.classList.add('show');
  $('promoPromote').onclick = () => {
    const m = moves.find(x => x.promote); const cap = !!game.board[to[0]][to[1]];
    modal.classList.remove('show');
    if (m && S.applyMove(game, m)) { pushLog('成った'); afterAction(cap ? 'capture' : 'move', to, cap); }
  };
  $('promoKeep').onclick = () => {
    const m = moves.find(x => !x.promote); const cap = !!game.board[to[0]][to[1]];
    modal.classList.remove('show');
    if (m && S.applyMove(game, m)) { pushLog('成らずに指した'); afterAction(cap ? 'capture' : 'move', to, cap); }
  };
}
document.querySelectorAll('[data-fuse]').forEach(b => b.onclick = () => {
  const t = b.dataset.fuse;
  if (S.fuse(game, t)) { pushLog(`${S.NAMES[t]}を融合生成`); afterAction('fuse', null, false); lastMove = null; render(); }
});
$('resign').onclick = () => { S.resign(game); render(); if (game.winner) { sfx.win(); stamp(`${sideName(game.winner)}の勝ち`, '投了'); } };
$('reset').onclick = () => { game = S.createGame(game.mode); sel = null; lastMove = null; $('stamp').classList.remove('show'); render(); };
$('soundBtn').onclick = () => { soundOn = !soundOn; $('soundBtn').textContent = soundOn ? '音: ON' : '音: OFF'; if (soundOn) sfx.select(); };
document.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => {
  game = S.createGame(b.dataset.mode); sel = null; lastMove = null;
  document.querySelectorAll('[data-mode]').forEach(x => x.classList.toggle('active', x === b));
  $('stamp').classList.remove('show');
  render();
});
if (new URLSearchParams(location.search).get('mode') === 'touchdown') {
  game = S.createGame('touchdown');
  document.querySelectorAll('[data-mode]').forEach(x => x.classList.toggle('active', x.dataset.mode === 'touchdown'));
}
render();
