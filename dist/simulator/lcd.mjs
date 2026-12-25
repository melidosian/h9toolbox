import glyphs from './font.mjs';
import {mhz,tones} from './radio.mjs';
const pages={menu:'Main menu',settings:'Radio settings',channel:'Channel settings',buttons:'Buttons',quick:'Quick change',status:'Radio status',info:'Radio info',spectrum:'Spectrum'};
const ink='#071126',white='#f3fbff',cyan='#4ae6df',dim='#a6c4ef',orange='#ffb347',blue='#154179';
export function statusText(r){
  return ['AB'[r.side],r.memory[r.side]?'Channel '+r.ch.num+' '+r.ch.name:'VFO',mhz(r.ch.hz),
    'Battery 78%', ['Low','Mid','High'][r.ch.power]+' power','Scan '+(r.scan?'on':'off'),
    'Dual watch '+(r.dual?'on':'off'),'APRS '+(r.aprs?'on':'off')].join(' ');
}
export function draw(screen,r){
  if(r.board){
    screen.style.filter='';r.board.paint(screen);
    return r.board.caption;
  }
  const c=screen.getContext('2d');
  const box=(x,y,w,h,col)=>{c.fillStyle=col;c.fillRect(x,y,w,h)};
  const t=(x,y,str,color=white,w=1,h=w)=>{
    for(const char of String(str).toUpperCase()){
      (glyphs[char]||glyphs['?']).forEach((line,j)=>{
        for(let i=0;i<5;i++)if(line&(16>>i))box(x+w*i,y+j*h,w,h,color);
      });
      x+=6*w;
    }
  };
  screen.style.filter='brightness('+[1,.78,.53][r.light]+')';
  box(0,0,160,128,r.on?ink:'#17191a');
  if(!r.on)return 'Power off';
  const home=r.page==='home',rx=r.receive;
  let reader=home?statusText(r):pages[r.page];
  box(0,0,160,14,blue);
  t(4,4,home?(r.locked?'LOCK':r.scan?'SCAN':r.monitor?'MON':'FM') :pages[r.page]);
  if(home){
    t(34,4,r.dual?'DW':'',cyan);
    t(54,4,r.aprs?'APRS':'',cyan);
    t(86,4,r.bt?'BT':'',cyan);
  }
  t(116,4,'78%');
  box(138,3,16,9,white);box(154,5,2,5,white);box(139,4,14,7,ink);box(140,5,10,5,cyan);
  if(home){
    for(let i=0;i<2;i++){
      const y=15+i*49,ch=r.line(i),active=r.side===i,tx=active&&r.tx,live=rx.carrier&&rx.side===i;
      const col=tx?'#ff734b':live?'#63fcb1':active?cyan:dim;
      if(active)box(0,y,160,48,'#0e2645');
      box(0,y,3,48,col);
      t(9,y+5,'AB'[i]+(active?'>':' '),col);
      t(25,y+5,ch.name.slice(0,15),active?white:dim);
      t(122,y+5,r.memory[i]?'CH'+String(ch.num).padStart(3,'0'):'VFO',col);
      let freq=mhz(tx?r.txHz:ch.hz);
      if(active&&r.entry){
        const d=r.entry.padEnd(8,'_');
        freq=r.memory[i]?'CH '+r.entry.padEnd(3,'_'):d.slice(0,3)+'.'+d.slice(3);
        reader=r.entry.split('').join(' ');
      }
      t(9,y+18,freq,active?white:dim,2,3);
      t(122,y+17,tx?'TX':live?'RX':('LMH'[ch.power]+' '+(ch.width?'N':'W')),col);
      t(122,y+30,ch.rxTone?(tones[ch.rxTone]||'Tone'):'MHz',col);
      if(live||tx)box(7,y+43,tx?[55,100,145][ch.power]:Math.min(145,Math.floor((r.source.dbm+130)*1.8)),3,col);
    }
  }else if(r.page==='spectrum'){
    const center=r.ch.hz,source=r.source;
    t(8,24,mhz(center)+' MHz',cyan);
    for(let x=8;x<=152;x+=4){
      const distance=Math.abs((source.hz||center)-center-(x-80)*r.stepHz/4);
      const height=source.active?Math.max(1,Math.round((135+source.dbm)*.75*Math.exp(-distance/r.stepHz))):1;
      box(x,102-height,3,height,x===80?orange:cyan);
    }
  }else if(['info','status'].includes(r.page)){
    const lines=r.page==='info'?['TD-H9',r.fw?.label||'Toolbox 0.2.0',r.fw?'Base '+r.fw.version:'Built-in model','Simulator','No RF output']:
      [r.ch.name,mhz(r.ch.hz)+' MHz','Power '+['Low','Mid','High'][r.ch.power]+'   SQL '+r.sql,
       'Dual watch '+(r.dual?'On':'Off'),'APRS '+(r.aprs?'On':'Off'),'Scan '+(r.scan?'On':'Off')];
    lines.forEach((line,i)=>t(6,18+16*i,line,i?white:cyan,1,2));
    reader=r.page==='status'?statusText(r):lines.join(', ');
  }else{
    const rows=r.rows,start=Math.max(0,r.cursor-5);
    rows.slice(start,start+6).forEach((row,i)=>{
      const y=16+i*16,selected=start+i===r.cursor,editing=selected&&r.edit!==null;
      const val=String(editing?row.values[r.edit]:row.value);
      const color=selected?ink:white;
      if(selected){
        box(1,y,158,16,editing?orange:cyan);
        reader+=' '+row.label+' '+(val==='>'?'':val)+(editing?', editing':'');
      }
      t(5,y+4,row.label.slice(0,24-val.length),color);
      t(156-6*val.length,y+4,val,selected?ink:cyan);
    });
  }
  box(0,114,160,14,r.notice?orange:blue);
  if(r.notice)t(4,118,r.notice,ink);
  else{
    t(4,118,home?r.status:r.edit!==null?'Save':'Menu',r.tx?orange:white);
    t(111,118,home?'SQL '+r.sql:'Back',cyan);
  }
  return r.notice||reader;
}
