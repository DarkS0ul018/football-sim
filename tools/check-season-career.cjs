const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const memory=new Map();
Object.assign(global,{localStorage:{getItem:k=>memory.get(k)||null,setItem:(k,v)=>memory.set(k,v),removeItem:k=>memory.delete(k)},
    document:{getElementById:()=>null},window:{},location:{protocol:'http:'}});
const read=file=>fs.readFileSync(require('node:path').resolve(__dirname,'..',file),'utf8');
for(const [,file] of read('index.html').matchAll(/src="(js\/(?:data|core)\/.*?\.js)"/g))
    vm.runInThisContext(read(file),{filename:file});
applyCustomData();
let seed=9854;
Math.random=()=> (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
const W=FootballWorld;

const slots=nationsSlots();
const before=[...slots];
slots[0]='Россия';
assert.ok(saveNationsSlots(slots));
assert.ok(!saveNationsSlots([...slots.slice(0,-1),slots[0]]));
applyCustomData();
assert.deepEqual(nationsGroups().flat(),slots);
let s=W.create();
assert.deepEqual(s.divisions.flat(),slots);
assert.ok(saveNationsSlots(before));
assert.deepEqual(nationsSlots(),before);
assert.deepEqual(s.divisions.flat(),slots);
for(const [k,l] of Object.entries(ADDED_LEAGUES)){
    const stage=seriesStage(createSeries(k,'simulator'));
    assert.equal(stage.settings.groupLegs,2);
    assert.deepEqual(stage.names,l.teams);
    assert.equal(s.pools[k].length,l.teams.length);
    assert.equal(new Set(s.pools[k]).size,l.teams.length);
    assert.ok(s.pools[k].every(n=>s.money[n]>0&&WorldBoard.model(n).investment>0));
}
assert.ok(new Set(Object.values(s.money)).size>100);
const rookie={age:19,rating:70,position:'FWD',potential:85,id:'test'};
assert.ok(WorldBoard.growth(rookie,2600,s)>WorldBoard.growth(rookie,0,s));
assert.ok(WorldBoard.growth({...rookie,age:36},600,s)<0);
while(s.week<27)W.advance(s);
s.coach.club='Барселона';
let offer;
for(const n of WorldPlayers.clubs(s)){
    for(const p of s.rosters[n]){
        const t=WorldBoard.preOffer(s,n,p);
        if(t?.ok&&t.offers.length){offer=t;break;}
    }
    if(offer)break;
}
assert.ok(offer);
const {from,to,id,bonus,salary}=offer;
const cash=s.money[to],person=s.rosters[from].find(p=>p.id===id);
WorldBoard.agree(s,from,id);
assert.throws(()=>WorldBoard.agree(s,from,id));
assert.equal(WorldCoach.payroll(s,to).reserve,salary);
assert.ok(Math.abs(s.money[to]-(cash-bonus))<.06);
assert.equal(WorldPlayers.canMove(s,from,to,person),false);
s=WorldStore.parse(JSON.stringify(s),s.year);
while(s.week<52)W.advance(s);
for(const k of Object.keys(ADDED_LEAGUES)){
    assert.ok(s.win[k]&&s.win['cup-'+k],k);
}
assert.ok(s.market.some(t=>t.bidders>1));
const next=W.create(s);
assert.ok(!next.rosters[from].some(p=>p.id===id));
const arrival=next.rosters[to].find(p=>p.id===id);
assert.equal(arrival.wage,salary);
assert.equal(arrival.until,next.year+offer.years);
assert.equal(next.market.filter(p=>p.id===id).length,1);
assert.equal(WorldCoach.payroll(next,to).reserve,0);
WorldStore.parse(JSON.stringify(next),next.year);
console.log('PASS 54 national teams, six leagues and cups, growth, bids and deferred transfer',from,to);
