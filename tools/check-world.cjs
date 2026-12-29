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
let last=null,games=0;
const snapshot=JSON.stringify(state);
for(let i=0;i<24;i++){
    const s=W.create(last);
    assert.equal(new Set(Object.values(s.entrants).flat()).size,108);
    if(last){
        assert.ok(s.entrants.ucl.includes(last.win.ucl)&&s.entrants.ucl.includes(last.win.uel));
        assert.ok(s.entrants.ucl.includes(last.win.uecl)||s.entrants.uel.includes(last.win.uecl));
        for(const k of Object.keys(TOP5_LEAGUES)){
            assert.ok(s.entrants.ucl.includes(last.win[k]),'champion '+k);
            assert.ok([...s.entrants.ucl,...s.entrants.uel].includes(last.win['cup-'+k]));
        }
        assert.equal(s.pools.rpl.length,16);
        assert.equal(s.pools.fnl.length,18);
        assert.equal(new Set([...s.pools.rpl,...s.pools.fnl]).size,34);
        assert.ok(last.tables.fnl.slice(0,2).every(t=>s.pools.rpl.includes(t.name)));
        assert.ok(last.tables.rpl.slice(-2).every(t=>s.pools.fnl.includes(t.name)));
    }
    const first=s.rounds[0],m=first.fixtures[0];
    const player=buildBaseRoster(m.a,ratingOf(m.a))[3];
    W.play(s,first,m,{x:1,y:0,goals:[{s:1,p:player.name,min:20}]});
    for(let n=1;n<=52;n++)W.advance(s);
    assert.equal(m.x,1);assert.equal(m.y,0);
    const occupied=new Set();
    let goals=0,passes=0;
    for(const r of s.rounds)for(const m of r.fixtures){
        assert.ok(Number.isInteger(m.x+m.y)&&m.goals.length===m.x+m.y,r.id+' '+r.week);
        for(const n of [m.a,m.b]){
            const key=[r.week,r.slot??(r.mid?0:1),n].join('/');
            assert.ok(!occupied.has(key),key+' '+r.id+' '+r.stage);
            occupied.add(key);
        }
        games++;goals+=m.goals.length;
        for(const [side,p,a] of m.goals){
            assert.notEqual(p,a);
            if(a)passes++;
            const roster=s.rosters[side?m.b:m.a];
            assert.ok(roster.some(t=>t.name===p)&&(!a||roster.some(t=>t.name===a)));
        }
        if(r.ko)assert.ok(m.winner===m.a||m.winner===m.b);
        if(r.league&&W.europe.includes(r.id))assert.notEqual(euroAssociation(m.a,'realistic'),euroAssociation(m.b,'realistic'));
    }
    const totals=W.totals([s]);
    assert.equal(totals.all.reduce((v,p)=>v+p.goals,0),goals);
    assert.equal(totals.all.reduce((v,p)=>v+p.assists,0),passes);
    for(const [k,rows] of Object.entries(s.tables)){
        assert.ok(s.win[k],k);
        const count=W.europe.includes(k)?k==='uecl'?6:8:(rows.length-1)*2;
        for(const row of rows)assert.equal(row.p,count,k);
    }
    assert.equal(new Set(s.divisions.flat()).size,54);
    for(const k of ['eng','fra','esp','ger','ita','rpl'])assert.ok(s.win['cup-'+k]);
    if(i%4===3){
        assert.equal(new Set(s.groups.worldcup.flat().map(t=>t.name)).size,48);
        assert.ok(s.win.worldcup);
    }else if(i%4===1)assert.ok(s.win.euro&&s.win.copa);
    else assert.ok(s.win.unl);
    if(last){
        const combined=W.totals([last,s],'eng').all;
        const expected=[last,s].flatMap(y=>y.rounds.filter(r=>r.id==='eng').flatMap(r=>r.fixtures)).reduce((n,m)=>n+m.x+m.y,0);
        assert.equal(combined.reduce((n,p)=>n+p.goals,0),expected);
    }
    last=JSON.parse(JSON.stringify(s));
}
assert.equal(JSON.stringify(state),snapshot);
console.log('PASS 24 world seasons, eligibility, no fixture conflicts, archive, awards and qualification',games);
