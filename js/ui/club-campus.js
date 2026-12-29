// Небольшая изометрическая схема. Уровни объектов меняют геометрию прямо в SVG.
function clubCampus(b,selected,colors){
    const l=b.levels;
    const iso=(x,y,z=0)=>[.87*(x-y),.45*(x+y)-z].map(v=>Math.round(v*10)/10).join(',');
    const face=(points,fill)=>'<polygon points="'+points.map(t=>iso(...t)).join(' ')+'" fill="'+fill+'"/>';
    const stack=(count,fn)=>Array.from({length:count},(_,i)=>fn(i)).join('');
    function block(w,h,z,roof,left='#728da1',right='#3e5a73',off=0){
        const x=w/2,y=h/2,t=z+off;
        return face([[-x,y,off],[x,y,off],[x,y,t],[-x,y,t]],left)+face([[x,y,off],[x,-y,off],[x,-y,t],[x,y,t]],right)+
            face([[-x,-y,t],[x,-y,t],[x,y,t],[-x,y,t]],roof);
    }
    function building(tiers,w,h,hospital=false){
        const top=tiers*10+4;
        const windows=(count,side)=>stack(count,i=>{
            const x=-w/2+3+i*8,y=-h/2+3+i*8;
            return face(side?[[w/2,y,2],[w/2,y+5,2],[w/2,y+5,7],[w/2,y,7]]:[[x,h/2,2],[x+5,h/2,2],[x+5,h/2,7],[x,h/2,7]],
                i%4===2?'#ffde87':side?'#214461':'#315c74');
        });
        return block(w+9,h+9,3,'#334e5d')+stack(tiers,i=>'<g transform="translate(0 '+(-i*10-3)+')">'+
            block(w,h,10,'#b3cfd5',hospital?'#e7ebdf':'#8baebb',hospital?'#b4c6cf':'#60839a')+
            windows(Math.floor((w-3)/8),false)+windows(Math.floor((h-3)/8),true)+'</g>')+
            block(w+4,h+4,3,'#e1e9e9',colors[0],colors[1],top-1)+block(w-5,h-5,1,'#a4bdc8','#6a8498','#5e7180',top+2)+
            (hospital?'<g transform="matrix(.87 .45 -.87 .45 0 -'+(top+4)+')"><circle r="16" fill="white"/><path d="M-11 0H11 M0 -11V11" stroke="#df435c" stroke-width="7"/></g>':
            '<g transform="translate(-10 -'+(top+4)+')">'+block(25,10,5,'#c7d7e1')+'</g>');
    }
    function field(x,y,scale){
        return '<g transform="translate('+x+' '+y+') scale('+scale+') matrix(.87 .45 -.87 .45 0 0)">'+
            '<rect x="-78" y="-49" width="156" height="98" rx="4" fill="#287755"/>'+
            stack(12,i=>'<rect x="'+(i*12-72)+'" y="-44" width="12" height="88" fill="'+(i%2?'#46b478':'#51c582')+'"/>')+
            '<g stroke="#e1fff0" stroke-width="1.4" fill="none"><path d="M-72-44H72V44H-72Z M0-44V44 M-72-23H-51V23H-72 M72-23H51V23H72 M-72-10H-65V10H-72 M72-10H65V10H72"/><circle r="13"/>'+
            '<path stroke-width="3" d="M-75-6V6M75-6V6"/></g></g>';
    }
    function stadium(){
        const z=24+5*l.stands;
        const arc=(rx,ry,c,cy=0)=>'<ellipse cy="'+cy+'" rx="'+rx+'" ry="'+ry+'" fill="'+c+'"/>';
        return '<g transform="translate(167 110)">'+arc(118,58,'#123441',10)+arc(111,56,'#243b54',6)+
            stack(z,i=>arc(111,56,i%7===1?'#7898ab':'#405773',4-i))+
            stack(30,i=>{
                const angle=(i+.5)*Math.PI/30,x=111*Math.cos(angle),y=56*Math.sin(angle);
                return '<path d="M'+x.toFixed(1)+' '+(y+3).toFixed(1)+'v-'+z+'" stroke="'+(i%5?'#b2cad5':'#ffd788')+'" stroke-width="2.4"/>';
            })+'<g transform="translate(0 '+(3-z)+')">'+arc(115,59,'#d7e7ec')+arc(107,55,'#8ba9c0')+
            stack(42,i=>{const a=i*Math.PI/21;return '<path d="M0 0L'+(114*Math.cos(a)).toFixed(1)+' '+(58*Math.sin(a)).toFixed(1)+'" stroke="#dbeaf3" stroke-width="1.4"/>';})+
            arc(93,47,'#122c43')+arc(90,45,colors[0],2)+arc(85,41,colors[1],4)+arc(80,37,'#1c5d4c',6)+
            '<clipPath id="wc-stadium-field">'+arc(79,36,'white',6)+'</clipPath><g clip-path="url(#wc-stadium-field)">'+field(0,7,.68)+'</g></g></g>';
    }
    const trees=[[28,126],[42,144],[29,156],[79,179],[96,191],[303,52],[324,69],[353,54],[369,48],[567,112],[582,122],[597,115],[346,251],[359,267],[333,274],[526,279],[543,269],[561,257],[573,241],[312,193],[293,180],[80,286],[95,296],[117,307],[24,240],[40,249]];
    const paths='<path d="M-22 136L372 337 M203 -16L637 205 M-27 350L640 5 M266 341L637 150 M-16 287L156 198 M318 196L545 315"/>';
    const locations={stands:[27,46],base:[76,42],school:[34,83],medical:[73,84]};
    const labels={stands:'Стадион',base:'База',school:'Академия',medical:'Медцентр'};
    return '<div class="cb-map"><svg aria-hidden="true" viewBox="0 0 620 324" xmlns="http://www.w3.org/2000/svg">'+
        '<rect width="620" height="324" fill="#15423f"/><path fill="#206051" d="M0 0H201L363 79L90 214L0 166Z M97 226L384 88L620 207V324H283Z"/>'+
        '<g fill="none" stroke="#46756d" stroke-width="22">'+paths+'</g><g stroke="#2b4d57" stroke-width="17" fill="none">'+paths+'</g>'+
        '<g fill="none" stroke="#92b9aa" stroke-dasharray="7 8" stroke-width="1.3">'+paths+'</g>'+
        stadium()+field(457,81,.88)+stack(l.base,i=>field(538-i*52,142-i*26,.31))+
        '<g transform="translate(180 226)">'+building(2+l.school,92,42)+'</g><g transform="translate(256 223)">'+building(1+l.school,36,55)+'</g>'+
        '<g transform="translate(453 227)">'+building(2+l.medical,76,48,true)+'</g>'+
        stack(trees.length,i=>'<g transform="translate('+trees[i].join(' ')+')"><ellipse cy="3" rx="9" ry="4" fill="#0c3535"/><path d="M0 1V-11" stroke="#805537" stroke-width="3"/><ellipse cy="-11" rx="7" ry="10" fill="#238666"/><ellipse cx="-2" cy="-14" rx="5" ry="7" fill="#6bbe76"/></g>')+
        '</svg>'+Object.entries(locations).map(([k,[x,y]])=>'<button type="button" data-cab="facility" data-val="'+k+'" style="left:'+x+'%;top:'+y+'%" aria-pressed="'+(k===selected)+'">'+labels[k]+' <b>'+(k===b.project?.key?'◷ ': '')+l[k]+'</b></button>').join('')+'</div>';
}
