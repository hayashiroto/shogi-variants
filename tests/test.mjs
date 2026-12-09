import assert from 'node:assert';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const S = require('../site/shogi.js');
let n=0; const ok=(name,fn)=>{ fn(); n++; console.log('ok',n,'-',name); };

function bare(mode){
  const g=S.createGame(mode);
  g.board=Array.from({length:9},()=>Array(9).fill(null));
  g.board[0][4]={t:'ou',s:'gote'}; g.board[8][4]={t:'ou',s:'sente'};
  g.hands={sente:{},gote:{}}; return g;
}
ok('初期配置: 王と歩がそろう',()=>{
  const g=S.createGame('fusion');
  assert.equal(g.board[8][4].t,'ou'); assert.equal(g.board[0][4].t,'ou');
  assert.equal(g.board[6].filter(p=>p&&p.t==='fu').length,9);
});
ok('通常移動: 先手の歩が1マス進める／進めないマスは不可',()=>{
  const g=S.createGame('fusion');
  assert.ok(S.legalMovesFrom(g,6,0).some(m=>m.to[0]===5&&m.to[1]===0));
  assert.ok(!S.legalMovesFrom(g,6,0).some(m=>m.to[0]===4));
  assert.equal(S.applyMove(g,{from:[6,0],to:[4,0]}),false);
  assert.equal(S.applyMove(g,{from:[6,0],to:[5,0],promote:false}),true);
});
ok('融合: 毎ターン開始時に歩1枚（先手初手前はなし）',()=>{
  const g=S.createGame('fusion');
  assert.equal(g.hands.sente.fu||0,0);
  S.applyMove(g,{from:[6,0],to:[5,0]}); assert.equal(g.hands.gote.fu,1);
  S.applyMove(g,{from:[2,0],to:[3,0]}); assert.equal(g.hands.sente.fu,1);
});
ok('融合: 持ち歩の上限18',()=>{
  const g=S.createGame('fusion'); g.hands.gote.fu=18;
  S.applyMove(g,{from:[6,0],to:[5,0]}); assert.equal(g.hands.gote.fu,18);
});
ok('融合: コスト表どおり生成し1手を消費する',()=>{
  const g=S.createGame('fusion'); g.hands.sente.fu=4;
  assert.equal(S.fuse(g,'kin'),true);
  assert.equal(g.hands.sente.kin,1); assert.equal(g.hands.sente.fu,0);
  assert.equal(g.turn,'gote');
});
ok('融合: 歩不足・生成不可の駒は失敗',()=>{
  const g=S.createGame('fusion'); g.hands.sente.fu=3;
  assert.equal(S.fuse(g,'kin'),false); assert.equal(S.fuse(g,'fu'),false); assert.equal(S.fuse(g,'ou'),false);
  assert.equal(g.turn,'sente');
});
ok('融合コスト表の値',()=>{ assert.deepEqual(S.FUSION_COST,{kyo:2,kei:2,gin:3,kin:4,ka:5,hi:6}); });
ok('二歩の禁止と打ち込み',()=>{
  const g=bare('fusion'); g.board[6][0]={t:'fu',s:'sente'}; g.hands.sente.fu=1; g.turn='sente';
  const drops=S.legalDrops(g,'fu');
  assert.ok(!drops.some(([r,c])=>c===0)); // c=0列には先手の歩が既にある
  assert.ok(drops.some(([r,c])=>c===1));
});
ok('成り強制: 歩が最奥段へ行くとき成る',()=>{
  const g=bare('fusion'); g.board[1][0]={t:'fu',s:'sente'}; g.turn='sente';
  const ms=S.legalMovesFrom(g,1,0).filter(m=>m.to[0]===0);
  assert.ok(ms.length>=1 && ms.every(m=>m.promote));
});
ok('ボール: 中央のボールを拾う',()=>{
  const g=bare('touchdown'); g.board[5][4]={t:'gin',s:'sente'}; g.turn='sente';
  assert.equal(S.applyMove(g,{from:[5,4],to:[4,4]}),true);
  assert.deepEqual(g.ball.carrier,[4,4]);
});
ok('ボール: パスで味方へ渡り1手を消費',()=>{
  const g=bare('touchdown'); g.board[4][4]={t:'gin',s:'sente'}; g.board[3][4]={t:'kin',s:'sente'};
  g.ball={r:4,c:4,carrier:[4,4]}; g.turn='sente';
  assert.ok(S.passTargets(g).some(([r,c])=>r===3&&c===4));
  assert.equal(S.passBall(g,[3,4]),true); assert.deepEqual(g.ball.carrier,[3,4]); assert.equal(g.turn,'gote');
});
ok('ボール: 保持駒が取られたら取った駒が保持者',()=>{
  const g=bare('touchdown'); g.board[4][4]={t:'gin',s:'sente'}; g.board[3][3]={t:'gin',s:'gote'};
  g.ball={r:4,c:4,carrier:[4,4]}; g.turn='gote';
  assert.equal(S.applyMove(g,{from:[3,3],to:[4,4]}),true);
  assert.deepEqual(g.ball.carrier,[4,4]); assert.equal(g.board[4][4].s,'gote');
});
ok('タッチダウン: 先手が最奥段到達で勝利',()=>{
  const g=bare('touchdown'); g.board[1][4]={t:'gin',s:'sente'};
  g.ball={r:1,c:4,carrier:[1,4]}; g.turn='sente';
  assert.equal(S.applyMove(g,{from:[1,4],to:[0,4]}),true);
  assert.equal(g.winner,'sente'); assert.equal(g.winReason,'タッチダウン');
});
ok('タッチダウン: 後手が最奥段到達で勝利',()=>{
  const g=bare('touchdown'); g.board[7][4]={t:'gin',s:'gote'};
  g.ball={r:7,c:4,carrier:[7,4]}; g.turn='gote';
  assert.equal(S.applyMove(g,{from:[7,4],to:[8,4]}),true);
  assert.equal(g.winner,'gote');
});
ok('投了で相手の勝ち',()=>{ const g=S.createGame('fusion'); S.resign(g); assert.equal(g.winner,'gote'); });
console.log(`\nALL PASS: ${n} tests`);
