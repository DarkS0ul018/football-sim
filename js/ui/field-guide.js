// Общий план оставляет в кадре четыре угла и обе сетки.
// Считаем перспективу для ближней бровки, где масштаб максимален.
const FieldGuide=(()=>{
    function camera(aspect,top,format){
        const portrait=aspect<.94;
        const L=format.len/2+format.depth+.65,B=format.wid/2+.92;
        const across=portrait?B:L,along=portrait?L:B;
        const tilt=top?.006:portrait?.52:.64;
        const d=format.len*1.53,s=Math.sin(tilt),c=Math.cos(tilt);
        const near=d-along*s;
        const lens=.975*near*Math.min(aspect/across,1/(along*c+1.6*s));
        return {eye:portrait?[-d*s,d*c,0]:[0,d*c,d*s],aim:[0,0,0],lens,wide:true,portrait};
    }
    // Увеличиваем только геометрию фигуры относительно её опоры, не координаты игрока.
    function scale(frame,p,height){
        const [x,y,z]=frame.eye;
        const distance=Math.hypot(x-p.x,y,z-p.z);
        const px=height*frame.lens/(2*distance);
        return clampv(15.8/px,1,2.85);
    }
    return {camera,scale};
})();
