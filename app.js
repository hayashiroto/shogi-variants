'use strict';
const S = window.Shogi;
let game = S.createGame('fusion');
let sel = null; // {kind:'board',r,c} | {kind:'hand',t}
let pendingPromo = null;
const $ = id => document.getElementById(id);
const sideName = s => s==='sente' ? '▲先手' : '△後手';

function targets() {
  if (!sel) return [];
  if (sel.kind==='hand') return S.legalDrops(game, sel.t).map(([r,c])=>({r,c}));
  let ms = S.legalMovesFrom(game, sel.r, sel.c);
  let out = ms.map(m=>({r:m.to[0],c:m.to[1],move:m}));
  if (game.mode==='touchdown' && game.ball && game.ball.carrier &&
      game.ball.carrier[0]===sel.r && game.ball.carrier[1]===sel.c)
    for (const [r,c] of S.passTargets(game)) out.push({r,c,pass:true});
  return out;
}
function render() {
  $('turn').textContent = game.winner ? `🏆 ${sideName(game.winner)}の勝ち（${game.winReason}）`
    : `${sideName(game.turn)}の手番` + (S.inCheck(game.board, game.turn) ? '・王手！' : '');
  $('modeLabel').textContent = game.mode==='fusion' ? '融合将棋' : 'タッチダウン将棋';
  const board = $('board'); board.innerHTML='';
  const ts = targets();
  for (let r=0;r<9;r++) for (let c=0;c<9;c++){
    const d=document.createElement('button'); d.className='cell';
    const p=game.board[r][c];
    const isBall = game.ball && game.ball.r===r && game.ball.c===c;
    const isCarrier = game.ball && game.ball.carrier && game.ball.carrier[0]===r && game.ball.carrier[1]===c;
    if (isCarrier) d.classList.add('carrier');
    if (sel && sel.kind==='board' && sel.r===r && sel.c===c) d.classList.add('sel');
    const t = ts.find(x=>x.r===r&&x.c===c); if (t) d.classList.add(t.pass?'passTarget':'target');
    if ((game.turn==='sente' && r===0) || (game.turn==='gote' && r===8)) {}
    d.innerHTML = p ? `<span class="piece ${p.s==='gote'?'gote':''} ${p.t.length>2||['to','uma','ryu'].includes(p.t)?'promoted':''}">${S.NAMES[p.t]}</span>` : '';
    if (isBall) d.innerHTML += '<span class="ball">球</span>';
    d.onclick = () => cellClick(r,c);
    board.appendChild(d);
  }
  renderHand('gote'); renderHand('sente');
  const f=$('fusionPanel');
  f.style.display = game.mode==='fusion' ? 'block':'none';
  if (game.mode==='fusion'){
    const fu = game.hands[game.turn].fu||0;
    $('fusionInfo').textContent = `${sideName(game.turn)}の持ち歩: ${fu}枚（融合は1手使います）`;
    document.querySelectorAll('[data-fuse]').forEach(b=>{
      const cost=S.FUSION_COST[b.dataset.fuse]; b.disabled = !!game.winner || fu<cost;
      b.textContent = `${S.NAMES[b.dataset.fuse]}（歩${cost}）`;
    });
  }
  $('ballInfo').textContent = game.mode==='touchdown'
    ? (game.ball.carrier ? `ボール保持: ${sideName(game.board[game.ball.carrier[0]][game.ball.carrier[1]].s)}の${S.NAMES[game.board[game.ball.carrier[0]][game.ball.carrier[1]].t]}（保持駒を選ぶとパス先が光ります）` : 'ボールは5五にあります。そのマスへ移動した駒が保持者になります。') : '';
  $('log').innerHTML = game.log.slice(-8).reverse().map(x=>`<li>${x}</li>`).join('');
}
function renderHand(side){
  const el=$(side+'Hand'); el.innerHTML = `<b>${sideName(side)}の持駒</b> `;
  const h=game.hands[side]; const keys=Object.keys(h).filter(t=>h[t]>0);
  if(!keys.length) el.innerHTML += 'なし';
  for(const t of keys){
    const b=document.createElement('button'); b.className='handPiece';
    if(sel&&sel.kind==='hand'&&sel.side===side&&sel.t===t) b.classList.add('sel');
    b.textContent=`${S.NAMES[t]}×${h[t]}`;
    b.disabled = game.turn!==side || !!game.winner;
    b.onclick=()=>{ sel={kind:'hand',side,t}; pendingPromo=null; render(); };
    el.appendChild(b);
  }
}
function cellClick(r,c){
  if (game.winner) return;
  const ts = targets();
  const t = ts.find(x=>x.r===r&&x.c===c);
  if (sel && t){
    if (t.pass){ if(S.passBall(game,[r,c])) game.log.push('パスしました'); sel=null; render(); return; }
    if (sel.kind==='hand'){ if(S.applyMove(game,{drop:sel.t,to:[r,c]})) game.log.push(`${S.NAMES[sel.t]}を打ちました`); sel=null; render(); return; }
    const moves = S.legalMovesFrom(game, sel.r, sel.c).filter(m=>m.to[0]===r&&m.to[1]===c);
    if (moves.length>1){ pendingPromo={moves}; showPromo(moves); return; }
    if (moves.length===1){ if(S.applyMove(game,moves[0])) game.log.push('指しました'); sel=null; render(); return; }
  }
  const p=game.board[r][c];
  sel = (p && p.s===game.turn) ? {kind:'board',r,c} : null;
  render();
}
function showPromo(moves){
  const box=$('promoBox'); box.style.display='block';
  $('promoPromote').onclick=()=>{ const m=moves.find(x=>x.promote); if(m&&S.applyMove(game,m)) game.log.push('成りました'); box.style.display='none'; sel=null; pendingPromo=null; render(); };
  $('promoKeep').onclick=()=>{ const m=moves.find(x=>!x.promote); if(m&&S.applyMove(game,m)) game.log.push('成らずに指しました'); box.style.display='none'; sel=null; pendingPromo=null; render(); };
}
document.querySelectorAll('[data-fuse]').forEach(b=> b.onclick=()=>{
  const t=b.dataset.fuse; if(S.fuse(game,t)) game.log.push(`${S.NAMES[t]}を融合生成しました`); sel=null; render();
});
$('resign').onclick=()=>{ S.resign(game); render(); };
$('reset').onclick=()=>{ game=S.createGame(game.mode); sel=null; $('promoBox').style.display='none'; render(); };
document.querySelectorAll('[data-mode]').forEach(b=> b.onclick=()=>{
  game=S.createGame(b.dataset.mode); sel=null;
  document.querySelectorAll('[data-mode]').forEach(x=>x.classList.toggle('active',x===b));
  render();
});
render();
