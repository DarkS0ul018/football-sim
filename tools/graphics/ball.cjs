// node tools/graphics/ball.cjs — THREE отвечает за геометрию панелей и вращение.
// Вывод используется Blender, в игру Three.js не встраивается.
const {IcosahedronGeometry,Vector3,Quaternion}=require('three');
const fs=require('node:fs');
const original=new IcosahedronGeometry(1,0).getAttribute('position');
const vertices=[],panels=[],edges=[];
function vertex(i){
    const p=new Vector3().fromBufferAttribute(original,i).normalize();
    const seen=vertices.findIndex(v=>v.distanceTo(p)<1e-5);
    if(seen!==-1)return seen;
    vertices.push(p);edges.push(new Set());return vertices.length-1;
}
const trim=(a,b)=>vertices[a].clone().lerp(vertices[b],1/3).normalize();
function panel(points,shade){
    const centre=points.reduce((a,p)=>a.add(p),new Vector3()).normalize();
    const right=points[0].clone().sub(centre).normalize();
    const up=centre.clone().cross(right).normalize();
    right.copy(up).cross(centre);
    const angle=p=>Math.atan2(p.dot(up),p.dot(right));
    panels.push({shade,points:points.sort((a,b)=>angle(a)-angle(b)).map(v=>v.toArray())});
}
for(let i=0;i<original.count;i+=3){
    const corners=[vertex(i),vertex(i+1),vertex(i+2)];
    const hex=[];
    for(const [j,a] of corners.entries()){
        const b=corners[(j+1)%3];
        edges[a].add(b); edges[b].add(a);hex.push(trim(a,b),trim(b,a));
    }
    panel(hex,0);
}
edges.forEach((set,a)=>panel([...set].map(b=>trim(a,b)),1));
const axis=new Vector3(.26,.64,.78).normalize();
const frames=Array.from({length:24},(_,i)=>{
    const q=new Quaternion().setFromAxisAngle(axis,i*Math.PI/12);
    return [q.w,q.x,q.y,q.z];
});
fs.writeFileSync('android/work/art47/geometry.json',JSON.stringify({panels,frames}));
