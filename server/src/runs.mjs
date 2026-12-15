import { createHash,randomBytes } from 'node:crypto';
import { newSeed } from '../../packages/game-core/src/loot.ts';
import { REPLAY_VERSION,replayRun,supportsReplayVersion } from '../../packages/game-core/src/replay.ts';
import { parseBatch } from './inputs.mjs';

const HOUR = 3600*1000;
const date = new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Bangkok',year:'numeric',month:'2-digit',day:'2-digit'});
export function bangkokDay(time) {
  const parts = Object.fromEntries(date.formatToParts(time).map(p=>[p.type,p.value]));
  return Number(parts.year + parts.month + parts.day);
}
export class HttpError extends Error {
  constructor(code,message) { super(message); this.code=code; }
}
const one = async (db,sql,values) => (await db.query(sql,values)).rows[0];
function reply(run) {
  const {id,mode,options,status,result}=run;
  return {id,mode,options,status,result,version:run.replay_version,nextSeq:run.next_seq,inputCount:run.input_count};
}
async function owned(db,wallet,id,lock=false) {
  const run = await one(db,'SELECT * FROM runs WHERE id=$1 AND wallet=$2' +(lock?' FOR UPDATE':''),[id,wallet]);
  if (!run) throw new HttpError(404,'Run not found');
  return run;
}
export function createRuns(db,{readUpgrades=async()=>0,now=()=>Date.now(),seed=newSeed}={}) {
  return {
    async start(wallet,mode) {
      if (mode !== 'ward' && mode !== 'deep') throw new HttpError(400,'Unknown dungeon');
      const ranks = await readUpgrades(wallet);
      const time = now(), day = bangkokDay(time);
      const options = {seed:seed(),deep:mode==='deep',upgrades:ranks};
      return db.transaction(async tx=>{
        const quest = mode==='deep' && await one(tx,'SELECT day FROM accepted_quests WHERE wallet=$1 AND day=$2',[wallet,day]);
        const run = await one(tx,`INSERT INTO runs(id,wallet,mode,options,quest_day,created,expires,replay_version)
          VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
          ['0x'+randomBytes(32).toString('hex'),wallet,mode,JSON.stringify(options),quest ? day : 0,time,time+HOUR,REPLAY_VERSION]);
        return reply(run);
      });
    },
    async get(wallet,id) { return reply(await owned(db,wallet,id)); },
    async recover(wallet,id) {
      return db.transaction(async tx=>{
        const run=await owned(tx,wallet,id,true);
        const rows=(await tx.query('SELECT inputs FROM input_batches WHERE run=$1 ORDER BY seq',[id])).rows;
        return {...reply(run),inputs:rows.flatMap(row=>row.inputs)};
      });
    },
    async batch(wallet,id,payload) {
      const batch = parseBatch(payload);
      if (!batch) throw new HttpError(400,'Invalid input batch');
      const digest = createHash('sha256').update(JSON.stringify(batch.inputs)).digest('hex');
      return db.transaction(async tx=>{
        const run = await owned(tx,wallet,id,true);
        const prior = await one(tx,'SELECT digest,offset_index FROM input_batches WHERE run=$1 AND seq=$2',[id,batch.seq]);
        if (prior) {
          if (prior.digest !== digest || prior.offset_index !== batch.offset) throw new HttpError(409,'Input retry differs');
          return reply(run);
        }
        if (!supportsReplayVersion(run.replay_version)) throw new HttpError(409,'This replay version is unavailable');
        if (run.status !== 'active' || Number(run.expires) < now()) throw new HttpError(409,'Run is closed');
        if (batch.seq !== run.next_seq || batch.offset !== run.input_count) throw new HttpError(409,'Input batch out of order');
        const count=run.input_count+batch.inputs.length;
        const ticks=run.tick_count+batch.inputs.filter(x=>x.kind==='tick').length;
        if (count > 24000 || ticks > 21600) throw new HttpError(400,'Run input limit reached');
        if (ticks/60*1000 > now()-Number(run.created)+3000) throw new HttpError(409,'Run arrived faster than its recorded play time');
        await tx.query('INSERT INTO input_batches VALUES($1,$2,$3,$4,$5)',[id,batch.seq,batch.offset,digest,JSON.stringify(batch.inputs)]);
        return reply(await one(tx,`UPDATE runs SET next_seq=next_seq+1,input_count=$2,tick_count=$3 WHERE id=$1 RETURNING *`,[id,count,ticks]));
      });
    },
    async finish(wallet,id) {
      return db.transaction(async tx=>{
        const run = await owned(tx,wallet,id,true);
        if (run.status !== 'active') return reply(run);
        let status='expired',result={};
        if (Number(run.expires)>=now()) {
          const rows=(await tx.query('SELECT inputs FROM input_batches WHERE run=$1 ORDER BY seq',[id])).rows;
          if (!supportsReplayVersion(run.replay_version)) throw new HttpError(409,'This replay version is unavailable');
          const game=replayRun({version:run.replay_version,options:run.options,inputs:rows.flatMap(row=>row.inputs)});
          if (game.outcome === 'victory' || game.outcome === 'fallen') {
            let questDay=0;
            if (game.cleared>=2 && run.quest_day && run.quest_day===bangkokDay(now())) {
              const first=await one(tx,'INSERT INTO earned_daily VALUES($1,$2,$3) ON CONFLICT DO NOTHING RETURNING day',[wallet,run.quest_day,id]);
              questDay=first?.day ?? 0;
            }
            status='verified';
            result={rooms:game.cleared,kills:game.kills,score:game.score,questDay,victory:game.outcome==='victory',marks:game.score+(questDay?40:0)};
          } else if (game.outcome === 'abandoned') status='abandoned';
          else throw new HttpError(409,'The round has not ended');
        }
        return reply(await one(tx,'UPDATE runs SET status=$2,result=$3 WHERE id=$1 RETURNING *',[id,status,JSON.stringify(result)]));
      });
    },
    async acceptQuest(wallet) {
      const day=bangkokDay(now());
      await db.query('INSERT INTO accepted_quests VALUES($1,$2) ON CONFLICT DO NOTHING',[wallet,day]);
      return {day,accepted:true};
    },
    async quest(wallet) {
      const day=bangkokDay(now());
      if (!wallet) return {day,accepted:false,earned:false};
      const accepted=await one(db,'SELECT day FROM accepted_quests WHERE wallet=$1 AND day=$2',[wallet,day]);
      const earned=await one(db,'SELECT day FROM earned_daily WHERE wallet=$1 AND day=$2',[wallet,day]);
      return {day,accepted:Boolean(accepted),earned:Boolean(earned)};
    },
    async board(mode='ward') {
      const type=mode==='deep'?'deep':'ward';
      return (await db.query(`SELECT wallet, MAX((result->>'score')::int) AS score
        FROM runs WHERE status='verified' AND mode=$1 GROUP BY wallet ORDER BY score DESC,wallet LIMIT 12`,[type])).rows;
    },
  };
}
