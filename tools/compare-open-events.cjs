// Исследование на данных StatsBomb Open Data (Euro 2024).
// https://github.com/hudl/open-data — данные в игру и установщики не включаются.
// node tools/compare-open-events.cjs
const assert=require('node:assert/strict');
const root='https://raw.githubusercontent.com/hudl/open-data/master/data/';
async function load(path) {
    for(let i=0;i<3;i++) {
        try {
            const response=await fetch(root+path,{signal:AbortSignal.timeout(35000)});
            if(!response.ok)throw Error(response.status+' '+path);
            return await response.json();
        }catch(e){if(i===2)throw e;}
    }
}
(async()=>{
    const fixtures=await load('matches/55/282.json');
    assert.equal(fixtures[0].season.season_name,'2024');
    const matches=fixtures.length;
    const shots=[],origin=new Map();
    async function read(){
        while(fixtures.length) {
            const id=fixtures.pop().match_id;
            const events=await load('events/'+id+'.json');
            for(const e of events){
                if(e.period>4)continue;
                if(e.shot)shots.push(e.shot);
                if(e.pass?.assisted_shot_id)origin.set(e.id,e.position.name);
            }
        }
    }
    await Promise.all([read(),read(),read()]);
    const goals=shots.filter(s=>s.outcome.name==='Goal');
    const created=shots.filter(s=>origin.has(s.key_pass_id));
    const forwards=created.filter(s=>/Center Forward|Center Striker|Second Striker/.test(origin.get(s.key_pass_id)));
    console.log({matches,shots:shots.length,goals:goals.length,created:created.length,forwardKeyPasses:forwards.length,
        assisted:goals.filter(s=>origin.has(s.key_pass_id)).length,headers:shots.filter(s=>s.body_part.name==='Head').length,
        xg:shots.reduce((a,b)=>a+b.statsbomb_xg,0).toFixed(2)});
})().catch(err=>{console.error(err);process.exitCode=1;});
