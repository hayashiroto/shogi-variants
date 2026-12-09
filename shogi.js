/* 将棋ロジック（ブラウザ/Node 共用・依存なし） */
(function (global) {
'use strict';
const PROMOTE = { fu:'to', kyo:'nkyo', kei:'nkei', gin:'ngin', ka:'uma', hi:'ryu' };
const BASE = { to:'fu', nkyo:'kyo', nkei:'kei', ngin:'gin', uma:'ka', ryu:'hi' };
const GOLD_MOVES = [[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,0]];
const STEP = {
  ou: [[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]],
  kin: GOLD_MOVES, to: GOLD_MOVES, nkyo: GOLD_MOVES, nkei: GOLD_MOVES, ngin: GOLD_MOVES,
  gin: [[-1,-1],[-1,0],[-1,1],[1,-1],[1,1]],
  kei: [[-2,-1],[-2,1]],
  fu: [[-1,0]],
};
const SLIDE = { kyo: [[-1,0]], ka: [[-1,-1],[-1,1],[1,-1],[1,1]], hi: [[-1,0],[1,0],[0,-1],[0,1]],
  uma: [[-1,-1],[-1,1],[1,-1],[1,1]], ryu: [[-1,0],[1,0],[0,-1],[0,1]] };
const EXTRA_STEP = { uma: [[-1,0],[1,0],[0,-1],[0,1]], ryu: [[-1,-1],[-1,1],[1,-1],[1,1]] };
const FUSION_COST = { kyo:2, kei:2, gin:3, kin:4, ka:5, hi:6 };
const NAMES = { ou:'玉', hi:'飛', ka:'角', kin:'金', gin:'銀', kei:'桂', kyo:'香', fu:'歩',
  to:'と', nkyo:'成香', nkei:'成桂', ngin:'成銀', uma:'馬', ryu:'龍' };
const other = s => s === 'sente' ? 'gote' : 'sente';
const dir = s => s === 'sente' ? 1 : -1; // 前進係数: senteは r 減少
const inB = (r,c) => r>=0 && r<9 && c>=0 && c<9;

function initialBoard() {
  const b = Array.from({length:9}, () => Array(9).fill(null));
  const back = ['kyo','kei','gin','kin','ou','kin','gin','kei','kyo'];
  for (let c=0;c<9;c++){ b[0][c]={t:back[c],s:'gote'}; b[8][c]={t:back[c],s:'sente'}; b[2][c]={t:'fu',s:'gote'}; b[6][c]={t:'fu',s:'sente'}; }
  b[1][1]={t:'hi',s:'gote'}; b[1][7]={t:'ka',s:'gote'};
  b[7][1]={t:'ka',s:'sente'}; b[7][7]={t:'hi',s:'sente'};
  return b;
}
function createGame(mode) {
  return { mode, board: initialBoard(),
    hands: { sente:{}, gote:{} }, turn:'sente', winner:null, winReason:null,
    ball: mode==='touchdown' ? { r:4, c:4, carrier:null } : null, moveCount:0, log:[] };
}
function attacksFrom(board, r, c) {
  const p = board[r][c]; if(!p) return [];
  const d = dir(p.s), out = [];
  const steps = (STEP[p.t]||[]).concat(EXTRA_STEP[p.t]||[]);
  for (const [dr,dc] of steps){ const nr=r+dr*d, nc=c+dc; if(inB(nr,nc)) out.push([nr,nc]); }
  for (const [dr,dc] of (SLIDE[p.t]||[])){
    let nr=r+dr*d, nc=c+dc;
    while(inB(nr,nc)){ out.push([nr,nc]); if(board[nr][nc]) break; nr+=dr*d; nc+=dc; }
  }
  return out;
}
function isAttacked(board, r, c, by) {
  for(let i=0;i<9;i++) for(let j=0;j<9;j++){ const p=board[i][j];
    if(p && p.s===by && attacksFrom(board,i,j).some(([a,b])=>a===r&&b===c)) return true; }
  return false;
}
function kingPos(board, s){ for(let i=0;i<9;i++) for(let j=0;j<9;j++){ const p=board[i][j]; if(p&&p.t==='ou'&&p.s===s) return [i,j]; } return null; }
function inCheck(board, s){ const k=kingPos(board,s); return k ? isAttacked(board,k[0],k[1],other(s)) : false; }
function inZone(r,s){ return s==='sente' ? r<=2 : r>=6; }
function mustPromote(t, r, s){ if(t==='fu'||t==='kyo') return s==='sente'? r===0 : r===8;
  if(t==='kei') return s==='sente'? r<=1 : r>=7; return false; }
function canPromoteMove(p, fr, tr){ return PROMOTE[p.t] && (inZone(fr,p.s)||inZone(tr,p.s)); }

function pseudoMoves(state, r, c) {
  const p = state.board[r][c]; if(!p) return [];
  return attacksFrom(state.board, r, c).filter(([nr,nc]) => { const q=state.board[nr][nc]; return !q || q.s!==p.s; })
    .map(([nr,nc]) => {
      const opts=[false]; if(canPromoteMove(p,r,nr)) opts.push(true);
      return opts.map(promote => ({ from:[r,c], to:[nr,nc], promote: promote && !mustPromote(p.t,nr,p.s) ? true : mustPromote(p.t,nr,p.s) }));
    }).flat().filter(m => !(m.promote===false && mustPromote(p.t, m.to[0], p.s)));
}
function dropSquares(state, s, t) {
  const out=[];
  for(let r=0;r<9;r++) for(let c=0;c<9;c++){
    if(state.board[r][c]) continue;
    if((t==='fu'||t==='kyo') && (s==='sente'? r===0 : r===8)) continue;
    if(t==='kei' && (s==='sente'? r<=1 : r>=7)) continue;
    if(t==='fu'){ let nifu=false; for(let i=0;i<9;i++){ const q=state.board[i][c]; if(q&&q.t==='fu'&&q.s===s) nifu=true; } if(nifu) continue; }
    out.push([r,c]);
  }
  return out;
}
function clone(state){ return JSON.parse(JSON.stringify(state)); }
function simulate(state, m) {
  const s = clone(state); const [fr,fc]=m.from||[]; const [tr,tc]=m.to;
  if(m.drop){ s.board[tr][tc]={t:m.drop,s:state.turn}; s.hands[state.turn][m.drop]--; }
  else { const p=s.board[fr][fc]; const cap=s.board[tr][tc];
    if(cap && cap.t!=='ou'){ const bt=BASE[cap.t]||cap.t; s.hands[state.turn][bt]=(s.hands[state.turn][bt]||0)+1; }
    s.board[tr][tc]={ t: m.promote? PROMOTE[p.t] : p.t, s:p.s }; s.board[fr][fc]=null; }
  return s;
}
function legalMovesFrom(state, r, c) {
  const p=state.board[r][c]; if(!p||p.s!==state.turn||state.winner) return [];
  return pseudoMoves(state,r,c).filter(m => { const s2=simulate(state,m); return !inCheck(s2.board, state.turn); });
}
function legalDrops(state, t) {
  if(state.winner || !(state.hands[state.turn][t]>0)) return [];
  return dropSquares(state, state.turn, t).filter(([r,c]) => !inCheck(simulate(state,{drop:t,to:[r,c]}).board, state.turn));
}
function allLegalMoves(state) {
  const out=[];
  for(let r=0;r<9;r++) for(let c=0;c<9;c++){ const p=state.board[r][c]; if(p&&p.s===state.turn) out.push(...legalMovesFrom(state,r,c)); }
  for(const t of Object.keys(state.hands[state.turn])) if(state.hands[state.turn][t]>0) for(const [r,c] of legalDrops(state,t)) out.push({drop:t,to:[r,c]});
  return out;
}
function endTurn(state) {
  state.turn = other(state.turn); state.moveCount++;
  if(state.mode==='fusion' && !state.winner){
    const h=state.hands[state.turn]; const cur=h.fu||0;
    if(cur<18) h.fu=cur+1; // 手番開始時の歩付与（上限18）
  }
  if(!state.winner && allLegalMoves(state).length===0){
    state.winner = other(state.turn);
    state.winReason = inCheck(state.board, state.turn) ? '詰み' : '合法手なし';
  }
}
function applyMove(state, m) {
  if(state.winner) return false;
  const legal = m.drop ? legalDrops(state, m.drop).some(([r,c])=>r===m.to[0]&&c===m.to[1])
    : legalMovesFrom(state, m.from[0], m.from[1]).some(x=>x.to[0]===m.to[0]&&x.to[1]===m.to[1]&&!!x.promote===!!m.promote);
  if(!legal) return false;
  const turn = state.turn;
  let capturedKing=false, capturedCarrier=false;
  if(!m.drop){
    const cap = state.board[m.to[0]][m.to[1]];
    if(cap && cap.t==='ou') capturedKing=true;
    if(state.ball && state.ball.carrier && state.ball.carrier[0]===m.to[0] && state.ball.carrier[1]===m.to[1]) capturedCarrier=true;
  }
  const s2 = simulate(state, m);
  state.board=s2.board; state.hands=s2.hands;
  if(state.ball){
    if(m.drop){ /* 打ちではボールを拾わない（ボールは盤上のマスのみ） */ }
    else if(capturedCarrier){ state.ball.carrier=[m.to[0],m.to[1]]; state.ball.r=m.to[0]; state.ball.c=m.to[1]; }
    else if(state.ball.carrier && state.ball.carrier[0]===m.from[0] && state.ball.carrier[1]===m.from[1]){
      state.ball.carrier=[m.to[0],m.to[1]]; state.ball.r=m.to[0]; state.ball.c=m.to[1];
    } else if(!state.ball.carrier && state.ball.r===m.to[0] && state.ball.c===m.to[1]){
      state.ball.carrier=[m.to[0],m.to[1]];
    }
    if(state.ball.carrier){
      const [br,bc]=state.ball.carrier; const holder=state.board[br][bc];
      if(holder && ((holder.s==='sente'&&br===0)||(holder.s==='gote'&&br===8))){
        state.winner=holder.s; state.winReason='タッチダウン';
      }
    }
  }
  if(capturedKing && state.winReason!=='タッチダウン'){ state.winner=turn; state.winReason='王を取った'; return true; }
  if(state.winner) return true;
  endTurn(state); return true;
}
function fuse(state, target) {
  if(state.mode!=='fusion'||state.winner) return false;
  const cost=FUSION_COST[target]; if(!cost) return false;
  const h=state.hands[state.turn]; if((h.fu||0)<cost) return false;
  h.fu-=cost; h[target]=(h[target]||0)+1;
  endTurn(state); return true;
}
function passTargets(state) {
  if(!state.ball||!state.ball.carrier||state.winner) return [];
  const [r,c]=state.ball.carrier; const p=state.board[r][c]; if(!p||p.s!==state.turn) return [];
  return attacksFrom(state.board,r,c).filter(([nr,nc])=>{ const q=state.board[nr][nc]; return q&&q.s===state.turn; });
}
function passBall(state, to) {
  const ts=passTargets(state); if(!ts.some(([r,c])=>r===to[0]&&c===to[1])) return false;
  state.ball.carrier=[to[0],to[1]]; state.ball.r=to[0]; state.ball.c=to[1];
  endTurn(state); return true;
}
function resign(state){ if(!state.winner){ state.winner=other(state.turn); state.winReason='投了'; } }
const api={ createGame, legalMovesFrom, legalDrops, allLegalMoves, applyMove, fuse, passTargets, passBall, resign,
  inCheck, attacksFrom, FUSION_COST, NAMES, PROMOTE, initialBoard };
if (typeof module!=='undefined' && module.exports) module.exports=api;
global.Shogi=api;
})(typeof window!=='undefined'?window:globalThis);
