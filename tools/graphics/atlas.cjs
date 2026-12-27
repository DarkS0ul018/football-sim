// Объединяем 24 кадра в одну текстуру. В приложении прокруткой управляет CSS.
// Рендер проходит в пустой локальной странице без сетевых обращений.
const { chromium }=require('playwright-core');
const fs=require('node:fs');
const out='android/work/art47/';
(async()=>{
    const frames=Array.from({length:24},(_,i)=>['streak','ball'].map(
        name=>'data:image/png;base64,'+fs.readFileSync(out+name+i+'.png').toString('base64')));
    const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true});
    try{
        const page=await browser.newPage({offline:true});
        const data=await page.evaluate(async frames=>{
            function canvas(w,h){
                const c=document.createElement('canvas');
                c.width=w;c.height=h;
                return c.getContext('2d',{willReadFrequently:true});
            }
            const sheet=canvas(160*frames.length,72), temp=canvas(320,144);
            const image=async url=>{const im=new Image();im.src=url;await im.decode();return im;};
            for(let i=0;i<frames.length;i++){
                const [trial,ball]=await Promise.all(frames[i].map(image));
                temp.clearRect(0,0,320,144);temp.drawImage(trial,0,0);
                // В автономном предпросмотре фон — единая матовая заливка.
                const pixels=temp.getImageData(0,0,320,144);
                const rgba=pixels.data;
                if(rgba[3]===255){
                    const base=rgba.slice(0,3);
                    for(let k=0;k<rgba.length;k+=4){
                        const strength=Math.max(0,rgba[k]-base[0],rgba[k+1]-base[1],rgba[k+2]-base[2]);
                        rgba[k+3]=Math.min(255,Math.round(strength*1.22));
                    }
                }
                temp.putImageData(pixels,0,0);
                temp.drawImage(ball,88,0);
                sheet.drawImage(temp.canvas,i*160,0,160,72);
            }
            return sheet.canvas.toDataURL('image/webp',.94).split(',')[1];
        },frames);
        fs.writeFileSync('assets/match-flight.webp',Buffer.from(data,'base64'));
        console.log(fs.statSync('assets/match-flight.webp').size);
    }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
