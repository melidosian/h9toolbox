import {Board,enterMenu,syncMenu} from './board.mjs';
const menuFile=new URL('./menu.wasm',import.meta.url);
const menuProgram=await WebAssembly.compile(menuFile.protocol==='file:'&&typeof process!=='undefined'
  ? await (await import('node:fs/promises')).readFile(menuFile)
  : await (await fetch(menuFile)).arrayBuffer());
import {rawKeys} from './firmware.mjs';
import {tones} from './tones.mjs';
export {tones};
const eventKey={1:'menu',2:'back',3:'up',4:'down',15:'star',16:'hash',17:'ab',18:'bt',19:'vm',
  31:'up',32:'down',33:'back',34:'star',35:'hash',38:'vm',52:'top',53:'top'};
for(let i=0;i<10;i++){eventKey[5+i]=String(i);eventKey[21+i]=String(i)}
const powers=['Low','Mid','High'], modes=['Normal','Ham','GMRS'];
export const keys={top:'Top',ptt:'PTT',pf1:'PF1',pf2:'PF2',bt:'BT',ab:'A/B',vm:'V/M',menu:'Menu',up:'▲',down:'▼',back:'Back',star:'*',hash:'#',power:'Power',plus:'Volume +',minus:'Volume −'};
export const mhz=hz=>(hz/1e6).toFixed(5);
export const stations=[
  ['Cross Mountain',145470000],['Calling',146520000],['Lakeview',446000000],['Fire Tower',147120000],
  ['Ridge UHF',442550000],['North Field',146580000],['APRS',144390000]
];
const channel=([name,hz],i)=>({name,hz,num:12+i,power:0,offset:0,width:0,rxTone:0,txTone:0,busy:0});
export function gate(ch,src,sql,monitor=false){
  const onChannel=Math.abs(ch.hz-src.hz) <= (ch.width?6250:12500);
  const carrier=!!src.active && onChannel && src.dbm>=-130;
  const open=carrier && (monitor||src.dbm>=-125+sql*5);
  const audible=open && (monitor || !ch.rxTone || ch.rxTone===src.tone);
  return {carrier,open,audible,reason:!src.active?'Idle':!onChannel?'Off frequency':!carrier?'Below sensitivity':!open?'Squelch closed':!audible?'RX tone mismatch':'Receiving'};
}
export class Radio{
  constructor(fw=null,manager=null){
    this.manager=manager;
    this.nativeMenu=!fw||fw.api>=6;
    this.board=null;this.promptLevel=0;
    this.fw=fw;this.on=true;this.side=0;this.memory=[true,false];this.index=[0,2];
    this.channels=stations.map(channel);this.vfo=[channel(['VFO',146520000]),channel(['VFO',446000000])];
    this.page='home';this.cursor=0;this.edit=null;this.entry='';this.vol=6;
    this.sql=3;this.mode=0;this.extra=[false,false,false];this.limits=[136,174,400,520];
    this.step=2;this.gain=3;this.dual=1;this.aprs=1;this.bt=false;this.locked=false;
    this.scan=false;this.tx=false;this.monitor=false;this.notice='';this.light=0;
    this.assigned=[0,5,2,1,5,5];this.lastKey='';this.lastTx='';this.voice=0;
    this.source={active:false,hz:0,tone:0,dbm:-85};
  }
  get ch(){return this.line(this.side)}
  line(i){return this.memory[i]?this.channels[this.index[i]]:this.vfo[i]}
  get txHz(){return this.ch.hz+this.ch.offset*1e3}
  get receive(){
    const read=i=>gate(this.line(i),{...this.source,hz:this.source.hz||this.ch.hz,active:this.on&&!this.tx&&this.source.active},this.sql,this.monitor);
    const first=read(this.side);
    if(this.dual&&!first.carrier&&this.source.hz){
      const alt=read(1-this.side);
      if(alt.carrier)return {...alt,side:1-this.side};
    }
    return {...first,side:this.side};
  }
  get status(){return !this.on?'OFF':this.tx?'TX':this.receive.carrier?'RX':this.scan?'SCAN':'STANDBY'}
  get quick(){return this.fw?.quick??true}
  get names(){return ['Speak status','Monitor','Scan','Bluetooth','Power','None']}
  get stepHz(){
    if(this.nativeMenu&&this.config)return [2500,5000,6250,10000,12500,25000,50000,500,8330][this.side?this.config[3240]&15:this.config[3240]>>4]??12500;
    return [2500,5000,12500,25000][this.step]}
  get rows(){
    const set=(label,o,key,values)=>({label,value:values[o[key]],values,o,key});
    const item=(label,key,values)=>set(label,this,key,values);
    const mem=(label,key,values)=>set(label,this.ch,key,values);
    const toggle=['Off','On'];
    const offset={label:'Shift kHz',value:String(this.ch.offset),o:this.ch,key:'offset',values:[0,-600,600,-5000,5000],numeric:true};
    const sql=item('Squelch','sql',Array.from({length:10},(_,i)=>String(i)));
    const power=mem('TX power','power',powers), width=mem('Bandwidth','width',['Wide','Narrow']);
    const dual=item('Dual watch','dual',toggle), step=item('Step kHz','step',['2.5','5','12.5','25']);
    const rx=mem('RX tone','rxTone',tones),tx=mem('TX tone','txTone',tones);
    const action=(label,fn)=>({label,fn,value:'>'});
    const folder=(label,page)=>action(label,()=>this.go(page));
    const mic=item('Mic gain','gain',['0','1','2','3','4','5']);
    if(this.page==='quick')return [power,sql,rx,step,offset,mic,dual,width,tx];
    if(this.page==='settings')return [sql,step,mic,dual,item('Work mode','mode',modes),item('APRS','aprs',toggle),item('Brightness','light',['High','Mid','Low']),item('Voice guidance','voice',toggle)];
    if(this.page==='buttons')return ['Top short','Top long','PF1 short','PF1 long','PF2 short','PF2 long'].map((name,i)=>set(name,this.assigned,i,this.names));
    if(this.page==='channel')return [power,width,rx,tx,offset,mem('Busy lock','busy',toggle),action('Store as memory',()=>this.save())];
    return [folder('Radio settings','settings'),folder('Channel settings','channel'),folder('Display & buttons','buttons'),
      action('Start scan',()=>{this.go('home');this.scan=true}),action('Radio info',()=>this.go('info'))];
  }
  save(){
    const found=this.channels.findIndex(c=>c.hz===this.ch.hz);
    if(found<0){
      if(this.channels.length>=188){this.note('Memory full');return;}
      this.channels.push({...this.ch,num:12+this.channels.length,name:'Memory '+(12+this.channels.length)});
    }else this.channels[found]={...this.ch,num:this.channels[found].num,name:this.channels[found].name};
    this.index[this.side]=found<0?this.channels.length-1:found;this.memory[this.side]=true;this.go('home');this.note('Saved');
  }
  refreshBoard(){
    const b=this.board;
    if(b.data)syncMenu(this,b);
    if(!b.finished)return;
    const name=this.manager?.modules[b.result]?.name;
    this.go('home');
    if(b.data&&b.result&&(!name||!this.manager?.launch(this,name)))this.note('Install only');
    else if(!b.data)this.go('menu');
  }
  go(page){
    this.board=null;this.page=page;
    if(page==='menu'&&this.nativeMenu){
      this.board=new Board(menuProgram,(caption,mode)=>{this.say=mode?caption:''});
      enterMenu(this,this.board,this.manager?.pack);
      this.refreshBoard();
    }
    this.edit=null;this.cursor=0;this.entry='';this.notice=''}
  note(msg){this.notice=msg;this.until=Date.now()+1350}
  change(dir){
    if(this.memory[this.side]){
      const n=this.channels.length;
      this.index[this.side]=(this.index[this.side]+dir+n)%n;
    }else{
      const h=this.ch.hz+dir*this.stepHz;
      if(this.valid(h))this.ch.hz=h;
    }
    this.entry='';
  }
  valid(hz){return this.fw?this.fw.tune(hz):hz>=18e6&&hz<=600e6}
  commit(){
    if(this.memory[this.side]){
      const i=this.channels.findIndex(ch=>ch.num===+this.entry);
      if(i<0)this.note('Empty memory');else this.index[this.side]=i;
    }else{
      const hz=+this.entry.padEnd(8,'0')*10;
      if(this.entry.length>=3&&this.valid(hz))this.ch.hz=hz;
      else this.note('Out of range');
    }
    this.entry='';
  }
  permit(){
    const rx=this.receive;
    if(this.ch.busy&&rx.side===this.side&&rx.carrier)return false;
    if(this.fw)return this.fw.permit(this.txHz,this);
    const f=this.txHz/1e6;
    if(this.mode===1)return (f>=144&&f<=148)||(f>=420&&f<=450);
    if(this.mode===2)return [462.5625,467.5625,462.55,467.55].some((base,i)=>{
      const n=(f-base)/.025;return n>=0&&n<(i<2?7:8)&&Math.abs(Math.round(n)-n)<1e-6;
    });
    return (f>=136&&f<=174)||(f>=400&&f<500);
  }
  press(key,long=false){
    this.notice='';this.say='';
    if(key==='general'||key==='parent'){
      if(!this.nativeMenu)return;
      key=key==='general'?'menu':'back';
    }
    if(key==='power'&&this.board?.data){this.board.finished=true;syncMenu(this,this.board)}
    if(key==='power'){this.on=!this.on;this.release();this.scan=this.monitor=false;this.source.active=false;this.go('home');return}
    if(!this.on)return;
    if(key==='plus'||key==='minus'){this.vol=Math.min(10,Math.max(0,this.vol+(key==='plus'?1:-1)));this.note('Volume '+this.vol);return}
    if(this.tx)return;
    if(this.fw&&key in rawKeys){
      const {code,event,adc}=this.fw.scan(rawKeys[key],long);
      this.lastKey='ADC '+adc.join(' / ')+' · key '+code+' · event '+event;
      if(!code||!event)return;
      // Dispatch the firmware event, even if a variant has remapped a key.
      const mapped=eventKey[event];
      if(!mapped)return;
      key=mapped;
    }else this.lastKey=(keys[key]||key)+(long?' · hold':'');
    if(this.board&&key!=='ptt'){
      if(this.board.data)this.board.press(key);
      else{
        this.board.key=rawKeys[key]||0;
        // Supply a debounced tap even if pointer-up precedes the next frame.
        this.board.run();this.board.run();
      }
      this.refreshBoard();return;
    }
    if(key==='ptt'){
      if(this.board?.data){this.board.finished=true;syncMenu(this,this.board)}
      if(this.page!=='home'||this.scan||this.entry){this.go('home');this.scan=false;return}
      this.tx=this.permit();
      this.lastTx=mhz(this.txHz)+' MHz · '+(this.tx?'Allowed':'Cancelled');
      if(!this.tx)this.note('Cancelled');
      return;
    }
    if(key==='star'&&long&&this.page==='home'){this.locked=!this.locked;this.note(this.locked?'Locked':'Unlocked');return}
    if(this.locked){this.note('Hold * to unlock');return}
    if(this.scan){this.scan=false;return}
    if(this.page==='info'||this.page==='status'||this.page==='spectrum'){this.go('home');return}
    if(this.page!=='home'){
      const rows=this.rows, row=rows[this.cursor],dir=key==='down'?1:key==='up'?-1:0;
      if(this.edit!==null){
        if(key==='back'){this.edit=null;this.note('Cancelled');return}
        if(key==='menu'){row.o[row.key]=row.numeric?row.values[this.edit]:this.edit;this.edit=null;this.note('Saved');return}
        if(dir)this.edit=(this.edit+row.values.length-dir)%row.values.length;
        if(/^\d$/.test(key)&&+key<row.values.length)this.edit=+key;
      }else if(key==='back'||key==='hash')this.go(['menu','quick'].includes(this.page)?'home':'menu');
      else if(dir)this.cursor=(this.cursor+dir+rows.length)%rows.length;
      else if(key==='menu'){
        if(row.fn)row.fn();else this.edit=row.numeric?row.values.indexOf(row.o[row.key]):row.o[row.key];
      }else if(/^[1-9]$/.test(key)&&+key<=rows.length){
        this.cursor=+key-1;if(this.page==='quick')this.press('menu');
      }
      return;
    }
    if(['pf1','pf2','top'].includes(key)){
      const name=this.names[this.assigned[{top:0,pf1:2,pf2:4}[key]+Number(long)]];
      if(name==='Speak status')this.go('status');
      if(name==='Scan')this.scan=true;
      if(name==='Monitor'){this.monitor=!this.monitor;this.note(this.monitor?'Monitor on':'Monitor off')}
      if(name==='Power'){this.ch.power=(this.ch.power+1)%3;this.note(powers[this.ch.power])}
      if(name==='Bluetooth')this.press('bt');
      return;
    }
    if(key==='back'&&long&&this.quick){this.go('quick');return}
    if(key==='hash'&&long){this.scan=true;this.entry='';return}
    if(key==='7'&&long){this.go('spectrum');return}
    if(/^\d$/.test(key)){
      this.entry+=key;
      if(this.entry.length===(this.memory[this.side]?3:8))this.commit();
      return;
    }
    if(key==='back'){this.entry=this.entry.slice(0,-1);return}
    if(key==='menu'){if(this.entry)this.commit();else this.go('menu');return}
    this.entry='';
    if(key==='ab')this.side=1-this.side;
    if(key==='vm'&&this.channels.length)this.memory[this.side]=!this.memory[this.side];
    if(key==='up'||key==='down')this.change(key==='up'?1:-1);
    if(key==='bt'){this.bt=!this.bt;this.note(this.bt?'Bluetooth on':'Bluetooth off')}
    if(key==='hash'||key==='star')this.note('DTMF '+(key==='hash'?'#':'*'));
  }
  release(){this.tx=false}
}
