import {holds,describe} from './reader.mjs';
import {Manager,catalogView} from './manager.mjs';
import {Radio,keys,mhz,tones} from './radio.mjs';
import {loadFirmware} from './firmware.mjs';
import {BenchAudio} from './audio.mjs';
import {draw,statusText} from './lcd.mjs';
import {tour,timeline,duration} from './demos.mjs';

const $=id=>document.getElementById(id);
const device=document.querySelector('.device');
const print=(id,value)=>{if($(id).textContent!==value)$(id).textContent=value};
let toastTimer;
function toast(text){
  print('toast',text);clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>print('toast',''),3500);
}
const small={1:'. ?',2:'ABC',3:'DEF',4:'GHI',5:'JKL',6:'MNO',7:'PQRS',8:'TUV',9:'WXYZ',0:'␣',star:'DTMF',hash:'Z'};
function panel(id,buttons){
  for(const key of buttons){
    const b=document.createElement('button');
    b.dataset.key=key;
    const label=({up:'Up',down:'Down',vm:'V/M, VFO or memory',ab:'A/B, switch active side',bt:'BT, Bluetooth',star:'Star',hash:'Hash'})[key]||keys[key]||key;
    b.setAttribute('aria-label',label);
    b.innerHTML='<b>'+(keys[key]||key).toUpperCase()+'</b>'+(small[key]?'<small>'+small[key]+'</small>':'');
    $(id).append(b);
  }
}
panel('face',['bt','ab','vm']);
panel('pad',['menu','up','down','back','1','2','3','star','4','5','6','0','7','8','9','hash']);
const buttons=Object.fromEntries([...device.querySelectorAll('button[data-key]')].map(b=>[b.dataset.key,b]));
tones.forEach((t,i)=>$('tone').add(new Option(t,i)));
const track=tour.map(()=>$('track').appendChild(document.createElement('i')));
const manager=new Manager();
const ready=manager.open().then(async()=>{
  try{await manager.restore()}catch{toast('Some saved apps could not be restored.')}
  return true;
}).catch(()=>false);
let radio=new Radio(null,manager),route='',playing=false,active=false,time=0,next=0,resumeTx=false;
const audio=new BenchAudio(()=>radio,(micEnded=false)=>{
  if(micEnded)route='';
  render();
});
const params=new URLSearchParams(location.search);
let shortcutsEnabled=true;
try{shortcutsEnabled=localStorage.getItem('h9.sim.shortcuts')!=='off'}catch{}
let currentText='',lastDisplay='',announceTimer,pttTimer;
function announce(text,repeat=false){
  clearTimeout(announceTimer);
  if(repeat)print('reader','');
  announceTimer=setTimeout(()=>{
    if(!$('info').open)print('reader',text);
  },85);
}
function display(){
  currentText=draw($('lcd'),radio);
  const text=describe(radio,currentText);
  print('displayText',text);
  buttons.ptt.setAttribute('aria-pressed',String(radio.tx));
  buttons.power.setAttribute('aria-pressed',String(radio.on));
  buttons.bt.setAttribute('aria-pressed',String(radio.bt));
  if(text===lastDisplay)return;
  lastDisplay=text;
  // The tour has its own live captions. Do not queue every simulated key,
  // scan step or LCD refresh behind the user's current interaction.
  if(!active&&!$('info').open&&(!radio.scan||radio.receive.audible)){
    announce(text);
  }
}
function stopTalk(){
  if(!pttTimer)return;
  clearTimeout(pttTimer);pttTimer=null;
  release();
}
function activate(key,long=false){
  end(null,true);
  finish();
  if(pttTimer){
    stopTalk();
    if(key==='ptt')return;
  }
  if(key==='ptt')pttTimer=setTimeout(stopTalk,3000);
  const before=lastDisplay;
  press(key,long);
  if(key==='ptt'&&!radio.tx)stopTalk();
  if(radio.page==='app'&&radio.board)radio.board.key=0;
  if(radio.scan)announce('Scanning. Press a radio key to stop.');
  else if(before===lastDisplay)announce(lastDisplay,true);
}
$('repeatDisplay').onclick=()=>announce(describe(radio,currentText,true),true);
function speechError(){
  toast('Speech unavailable. Try again or check your connection.');
  render();
}
function audioError(){
  if(!audio.enabled)return;
  audio.enabled=false;audio.media=null;audio.releaseMic();audio.volume();
  toast('Audio unavailable. Check your browser audio settings.');render();
}
function render(){
  const r=radio,rx=r.receive;
  const target=(!active||playing)&&audio.enabled&&r.on?(r.tx?'tx':r.source.active?'rx':''):'';
  if(route!==target){
    route=target;
    if(route)audio.route(r.tx).catch(audioError);else audio.stop();
  }
  audio.volume();
  display();print('state',r.status);
  device.dataset.status=r.status;
  $('state').classList.toggle('tx',r.tx);
  print('build',r.fw?.label||'Toolbox 0.2.0');
  print('version',r.fw?'Base '+r.fw.version+' · Partial emulation':'Built-in model');
  $('volume').value=r.vol;
  $('volume').ariaValueText=r.vol+' of 10';
  $('dbm').ariaValueText=r.source.dbm+' d B m';
  $('apps').disabled=!r.nativeMenu||!r.on||r.tx;
  print('strength',r.source.dbm+' dBm');
  print('microphone',audio.stream?'Release mic':'Use microphone');
  $('microphone').ariaPressed=String(!!audio.stream);
  $('microphone').ariaLabel=audio.stream?'Release microphone':'Use microphone';
  $('microphone').disabled=!r.on||r.tx||!!audio.requesting;
  $('sound').ariaPressed=String(audio.muted);
  print('sound',audio.muted?'Unmute':'Mute');
  $('sound').ariaLabel=audio.muted?'Unmute simulator audio':'Mute simulator audio';
  $('rx').classList.toggle('live',r.source.active);
  print('rx',r.source.active?'Stop receive':'Test receive');
  $('rx').disabled=!r.on||r.tx;
  $('readPhrase').disabled=!audio.enabled||!r.on||audio.muted||r.source.active||r.tx;
  $('stopPhrase').disabled=!audio.player||!!route;
  $('monitor').disabled=!audio.clip||!r.on||audio.muted||!audio.enabled||r.source.active||r.tx;
  const stages=r.tx?[audio.stream?'Mic':'Clip','Gain','FM','TX']:['RF','SQL','Tone','Audio'];
  const pass=r.tx?[true,true,true,true]:[rx.carrier,rx.open,rx.audible,rx.audible&&audio.audible&&r.vol>0];
  const fail=(r.tx||r.source.active)?pass.indexOf(false):-1;
  $('path').innerHTML=stages.map((s,i)=>'<span class="'+(pass[i]?'pass':fail===i?'blocked':'')+'">'+s+'</span>').join('<i></i>');
  print('level',r.tx?'TX · '+mhz(r.txHz)+' MHz':audio.muted?'Muted':!audio.enabled?'Audio unavailable':!audio.audible?'Tap for sound':r.source.active?rx.reason:audio.player?'Playback':'Listening');
  print('diagnostics',[r.fw?r.fw.cpu.total.toLocaleString()+' Pi32 instructions':'Behavioral model',r.lastKey,
    'RX '+mhz(r.line(rx.side).hz)+' MHz · '+rx.reason,
    'TX '+mhz(r.txHz)+' MHz · '+(r.ch.width?'2.5':'5')+' kHz deviation · Tone '+tones[r.ch.txTone],
    r.lastTx&&'Last TX '+r.lastTx].filter(Boolean).join('\n'));
}
function press(key,long=false){
  if(audio.player&&!route)audio.stop();
  const old=radio.side+'/'+radio.ch.num+'/'+radio.ch.hz,voice=radio.voice;
  try{radio.press(key,long)}
  catch(err){radio.release();finish();toast('Unsupported firmware routine. '+err.message);return}
  if(!radio.on){audio.releaseMic();audio.clip=null}
  if(key==='star'&&radio.page==='menu'&&radio.say?.startsWith('Voice '))toast(radio.say+' · This menu visit');
  if(radio.voice&&!voice&&audio.muted)toast('Unmute to hear voice guidance.');
  render();
  let phrase=radio.say;
  if(radio.page==='status')phrase=statusText(radio);
  if(radio.voice&&!radio.noChannels&&radio.page==='home'&&old!==radio.side+'/'+radio.ch.num+'/'+radio.ch.hz){
    const memory=radio.memory[radio.side];
    phrase=radio.terse&&memory?radio.ch.name:'Side '+'AB'[radio.side]+(memory?' Channel '+radio.ch.num+' '+radio.ch.name:' Frequency')+' '+mhz(radio.ch.hz);
  }
  if(!radio.nativeMenu&&radio.voice)phrase=currentText;
  if(radio.on&&phrase&&key!=='ptt')audio.speak(phrase).catch(speechError);
}
function release(){
  buttons.ptt.classList.remove('down','hint');radio.release();render();
}
function reset(fw=radio.fw){
  stopTalk();end(null,true);audio.releaseMic();audio.clip=null;route='';
  radio=new Radio(fw,manager);
  $('tone').value=0;$('mhz').value='';$('dbm').value=-85;
  render();
}
function chapter(i){
  print('chapter',tour[i][0]);print('caption',tour[i][1]);
  print('step',(i+1)+' / '+tour.length);
  track.forEach((bar,k)=>bar.classList.toggle('past',k<=i));
}
function transport(){
  $('play').ariaPressed=String(playing);
  print('play',playing?'Pause':active?'Resume':time?'Replay demo':'Play demo');
  if(!active&&document.activeElement===$('skip'))$('play').focus();
  $('skip').hidden=!active;
}
function tick(){
  while(playing&&next<timeline.length&&timeline[next][0]<=time){
    const [,key,arg]=timeline[next++];
    if(key==='chapter'){chapter(arg);continue}
    if(key==='release'){release();continue}
    if(key==='receive'||key==='stop'){radio.source.active=key==='receive';render();continue}
    if(['general','parent'].includes(key)&&!radio.nativeMenu)continue;
    const b=buttons[key==='general'?'menu':key==='parent'?'back':key];b.classList.add('hint');
    if(key!=='ptt')setTimeout(()=>b.classList.remove('hint'),320);
    press(key,arg);
  }
  if(playing&&time>=duration)finish(true);
}
function start(){
  reset();clearTimeout(announceTimer);time=next=0;active=playing=true;resumeTx=false;
  transport();tick();
}
function finish(done=false){
  if(!active)return;
  active=playing=resumeTx=false;
  radio.source.active=false;
  Object.values(buttons).forEach(b=>b.classList.remove('hint'));
  release();transport();
  print('chapter',done?'Your turn':'Manual control');
  print('caption','Try holding Back for Quick Change, or press Menu to explore the settings. Hold PTT to simulate a transmission.');
  if(!radio.quick)print('caption','Press Menu to explore the settings. Hold PTT to simulate a transmission.');
  print('step',done?'Complete':'');
}
function pause(){
  if(!playing)return;
  playing=false;resumeTx=radio.tx;
  if(resumeTx)release();
  audio.stop();
  route='';transport();
}
$('play').onclick=()=>{
  if(!active)return start();
  if(playing)return pause();
  playing=true;
  if(resumeTx){buttons.ptt.classList.add('hint');press('ptt')}
  resumeTx=false;transport();render();
};
$('skip').onclick=()=>finish();
$('restart').onclick=start;
$('reset').onclick=()=>{finish();reset();toast('Radio reset')};

let held=null,repeat,delay;
function begin(key,id){
  if(held)return;
  stopTalk();finish();
  if(typeof id==='number')document.activeElement?.blur();
  const b=buttons[key];b.classList.add('down');
  held={key,id,defer:radio.page!=='app'&&holds.some(([k])=>k===key)};
  if(held.defer)delay=setTimeout(()=>{held.defer=false;press(key,true)},560);
  else{
    press(key);
    if(['up','down','plus','minus'].includes(key))
      delay=setTimeout(()=>{repeat=setInterval(()=>press(key),155)},450);
  }
}
function end(id,cancel=false){
  if(!held||(id!==null&&held.id!==id))return;
  clearTimeout(delay);clearInterval(repeat);
  const {key,defer}=held;held=null;
  buttons[key].classList.remove('down');
  if(radio.page==='app'&&radio.board)radio.board.key=0;
  if(key==='ptt')release();
  else if(defer&&!cancel)press(key);
}
for(const [key,b] of Object.entries(buttons)){
  b.oncontextmenu=e=>e.preventDefault();
  let pointerUp=-Infinity;
  b.onpointerdown=e=>{
    if(e.button!==0||held)return;
    e.preventDefault();b.setPointerCapture(e.pointerId);begin(key,e.pointerId);
  };
  b.onpointerup=e=>{
    if(held?.id===e.pointerId)pointerUp=performance.now();
    end(e.pointerId);
  };
  b.onlostpointercapture=b.onpointercancel=e=>end(e.pointerId,true);
  // VoiceOver can send a click with a nonzero detail and no pointer pair.
  // Ignore only the follow-up click from a press already handled above.
  b.onclick=e=>{
    const handled=e.detail>0&&performance.now()-pointerUp<500;
    pointerUp=-Infinity;
    if(!held&&!handled)activate(key);
  };
}
buttons.power.onwheel=e=>{e.preventDefault();finish();press(e.deltaY<0?'plus':'minus')};
const shortcuts={ArrowUp:'up',ArrowDown:'down',Enter:'menu',Escape:'back',Backspace:'back',' ':'ptt',a:'ab',b:'bt',v:'vm',p:'power',t:'top',f:'pf1',g:'pf2','*':'star','#':'hash','+':'plus','=':'plus','-':'minus'};
window.addEventListener('keydown',e=>{
  if(!shortcutsEnabled||e.defaultPrevented||e.isComposing||$('info').open||e.altKey||e.metaKey||e.ctrlKey||e.target.matches('input,select,textarea'))return;
  const focus=e.target.closest('button,summary');
  const useFocus=focus&&['Enter',' '].includes(e.key);
  if(useFocus && (e.key==='Enter'||!focus.dataset.key))return;
  const key=useFocus?focus.dataset.key:shortcuts[e.key]||shortcuts[e.key.toLowerCase()]||e.key;
  if(typeof key!=='string'||!Object.hasOwn(buttons,key))return;
  e.preventDefault();if(!e.repeat)begin(key,e.code);
});
window.addEventListener('keyup',e=>end(e.code));
function interrupt(){
  stopTalk();end(null,true);pause();audio.releaseMic();route='';
  if(!active)radio.source.active=false;
  render();
}
window.addEventListener('blur',()=>{stopTalk();end(null,true)});
window.addEventListener('pagehide',interrupt);
function resumePlayback(){
  if(!document.hidden&&audio.enabled&&!audio.muted)audio.wake();
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)interrupt();else resumePlayback()});
window.addEventListener('pageshow',resumePlayback);

function startAudio(gesture=false){
  try{
    const wasEnabled=audio.enabled;
    audio.start(gesture);
    if(!wasEnabled&&audio.enabled){
      render();
    }
  }catch{
    // Some mobile browsers reject construction before the first user action.
    // Leave the gesture listeners installed for the next attempt.
    audioError();
  }
}
function wakeAudio(event){
  if(audio.muted||event.target===$('sound'))return;
  if(!audio.enabled)startAudio(true);
  else if(!audio.audible||!audio.primed)audio.wake(true);
}
for(const event of ['pointerdown','pointerup','touchstart','touchend','keydown','click']){
  document.addEventListener(event,wakeAudio,{capture:true,passive:true});
}
$('sound').onclick=()=>{
  audio.setMuted(!audio.muted);
  if(!audio.muted)startAudio(true);
  render();
};
$('microphone').onclick=async()=>{
  finish();
  try{
    startAudio(true);
    if(active||radio.tx||!radio.on||!audio.enabled)return;
    const pending=audio.toggleMic();render();
    await pending;route='';render();
    if(audio.stream)toast('Hold PTT to record locally. Mic access ends in two minutes.');
  }catch{toast('Microphone unavailable. Allow microphone access or use the sample.');render()}
};
$('rx').onclick=()=>{finish();radio.source.active=!radio.source.active;render()};
$('speechForm').onsubmit=async event=>{
  event.preventDefault();
  if($('readPhrase').disabled)return;
  const text=$('phrase').value.trim();
  if(/[^ -~]/.test(text)){toast('Use English letters, digits and punctuation.');return}
  finish();
  try{await audio.speak(text);render()}catch{speechError()}
};
$('stopPhrase').onclick=()=>{if(!route){audio.stop();render()}};
if(location.hash==='#speech')$('speech').open=true;
$('monitor').onclick=()=>{finish();audio.replay();render()};
for(const id of ['dbm','tone','volume','mhz'])$(id).oninput=()=>{
  finish();
  const n=Number($(id).value);
  if(id==='volume')radio.vol=n;
  else if(id==='mhz')radio.source.hz=Math.round(n*1e6);
  else radio.source[id]=n;
  render();
};

function dialog(html){
  stopTalk();end(null,true);pause();
  $('content').innerHTML=html.replace('<h2>','<h2 id="dialogTitle">');
  $('info').showModal();
}
document.querySelector('.close').onclick=()=>$('info').close();
$('guide').onclick=()=>{
  dialog(`
  <h2>Operating the H9</h2>
  <p>Activate the radio display to hear the current selection or both sides on the home screen with a screen reader. With VoiceOver, swipe to a key and double-tap. Double-tapping PTT simulates transmission for three seconds. Activate it again to stop. Mute silences only simulator audio.</p>
  <h3>Long presses</h3>
  <p>Choose an action here or hold the corresponding key on the radio.</p>
  <div id="holds"></div>
  <h3>Keyboard shortcuts</h3>
  <label class="shortcutOption"><input type="checkbox" id="shortcutsEnabled"> Enable radio shortcuts</label>
  <p>Press the radio keys or use the keyboard. Press the power knob to switch off and on. Scroll over it for volume.</p>
  <table><tbody>`+[
    ['Menu / Back','Enter / Esc'],['Select / tune','Up / Down'],['Push to talk','Hold Space'],['A/B · V/M · BT','A · V · B'],
    ['Top · PF1 · PF2','T · F · G'],['Volume · power','+ / − · P'],['Quick Change','Hold Back (Toolbox)'],
    ['Lock · scan · spectrum','Hold * · # · 7'],['Choose memory','012 through 018'],['VFO frequency','14652 then Menu']
  ].map(([name,key])=>'<tr><td>'+name+'</td><td>'+key+'</td></tr>').join('')+`</tbody></table>
  <p>Use Tab to move between buttons and Enter to activate one. Turn off shortcuts to leave letter and arrow keys to your browser or screen reader.</p>
  <p>The simulator requests playback on load. If your browser requires a tap, choose Test receive to hear a sample. Standby is quiet. Mute silences the simulator speaker. Test speech lets you preview English text locally with the 0.2.0 speech engine. In Toolbox 0.2.0, press Menu, Up, Menu for Accessibility. Select Voice guidance to switch it on. Tap * while browsing to cycle Full, Terse and Off for this visit. In Radio Settings → Display &amp; buttons, choose a short or long press for Top, PF1 or PF2 and select Speak status. Use microphone is optional. Hold PTT to capture up to 30 seconds for local replay. Reset clears the recording. The automated tour always uses a sample.</p>
  <p>Test receive follows the selected frequency unless you enter a signal frequency. Set the radio’s RX tone in Channel settings, then change the test station’s tone to check the filter.</p>
  <p>This is a training model. Tone matching uses settings, and the signal level is simulated. Bluetooth, GPS, APRS traffic and real RF hardware are disconnected. The 0.2.0 menu and channel editor run the firmware’s C code in WebAssembly. The home display, memory and radio peripherals are simulated. Older firmware uses a simplified menu.</p>
  <p>Front panel modeled from <a href="https://tidradio.com/products/td-h9-10w-bluetooth-aprs-radio-handheld" target="_blank" rel="noreferrer">TIDRADIO product photos</a>.</p>`);
  const option=$('shortcutsEnabled');
  option.checked=shortcutsEnabled;
  option.onchange=()=>{
    shortcutsEnabled=option.checked;
    try{localStorage.setItem('h9.sim.shortcuts',shortcutsEnabled?'on':'off')}catch{}
  };
  for(const [key,label] of holds){
    const b=document.createElement('button');
    b.textContent=label;
    b.onclick=()=>{
      $('info').close();
      buttons[key].focus();
      activate(key,true);
    };
    $('holds').append(b);
  }
};
$('apps').onclick=async()=>{
  finish();
  if(!radio.nativeMenu){toast('Use the built-in Toolbox 0.2.0 model for App Manager.');return}
  if(!radio.on){toast('Turn the radio on first.');return}
  if(radio.page!=='home'||radio.tx){toast('Return to the home screen before managing apps.');return}
  dialog('<h2>App Manager</h2><p>Apps stay in this browser. Open playable apps here or from Menu → All Apps. Install-only apps appear in the menu but cannot run on the simulator.</p><div id="catalog">Loading catalog…</div>');
  const box=$('catalog');
  if(!await ready){box.textContent='App Manager unavailable. Reload and try again.';return}
  if(!$('info').open||box!==$('catalog'))return;
  box.textContent='Toolbox '+manager.version+' catalog';
  catalogView(manager,box,name=>{
    $('info').close();radio.go('home');
    if(!manager.launch(radio,name))toast('This app requires hardware.');
    render();announce(lastDisplay,true);
  },()=>{radio.go('home');render()});
};
$('load').onclick=()=>{
  dialog(`<h2>Load TD-H9 firmware</h2>
    <p>Choose a stock or Toolbox main .fw file based on 1.0.38 or 1.0.41. Your file stays in this tab.</p>
    <p>Partial emulation runs the firmware’s keypad scan, frequency validation and transmit checks. The simulator provides its own menu and catalog runtime. It does not boot the entire operating system. Loading resets the simulated radio.</p>
    <label>Firmware file<input type="file" id="file" accept=".fw"></label>
    <p id="problem" role="alert"></p><button id="builtin">Use built-in model</button>`);
  $('builtin').onclick=()=>{finish();reset(null);$('info').close()};
  const input=$('file');
  input.onchange=async()=>{
    const file=input.files[0];if(!file)return;
    try{
      if(file.size>16*1024*1024)throw Error('Choose a file under 16 MB.');
      const bytes=new Uint8Array(await file.arrayBuffer());
      if(!$('info').open||input!==$('file')||file!==input.files[0])return;
      const fw=loadFirmware(bytes);
      finish();reset(fw);$('info').close();toast(fw.label+' loaded locally');
    }catch(err){print('problem',err.message);input.value=''}
  };
};
$('share').onclick=async()=>{
  const link=new URL(location.pathname,location.origin);
  link.searchParams.set('demo','tour');
  try{await navigator.clipboard.writeText(link.href);toast('Demo link copied. It opens with the built-in model.')}
  catch{
    dialog('<h2>Share the guided demo</h2><p>Visitors start with the built-in model. Your files, settings and recordings stay here.</p><input readonly aria-label="Demo link" id="url">');
    $('url').value=link.href;$('url').select();
  }
};

const scope=$('wave').getContext('2d');
let last=performance.now(),sampleTime=0,scanTime=0;
function frame(now){
  if(playing&&!document.hidden){time+=Math.min(120,now-last);tick()}
  if(radio.board&&!document.hidden&&!$('info').open&&(!active||playing)){
    const b=radio.board;
    try{
      b.advance(Math.min(120,now-last));
      if(b.finished){radio.refreshBoard();render()}
      else if(now-sampleTime>45){display()}
    }catch{radio.go('home');render();toast('App stopped. Returned to radio.')}
  }
  last=now;
  if(radio.notice&&Date.now()>radio.until){
    radio.notice='';
    // Removing a transient notice must not speak the home screen again.
    lastDisplay=describe(radio,currentText);
    render();
  }
  if(radio.scan&&now-scanTime>420){
    scanTime=now;
    if(!radio.receive.audible){
      try{radio.change(1)}catch{radio.scan=false;toast('Tuning unsupported')}
      render();
    }
  }
  if(now-sampleTime>45){
    sampleTime=now;
    scope.clearRect(0,0,780,106);scope.lineWidth=3;
    scope.strokeStyle=radio.tx?'#ff966e':'#5de2bf';scope.beginPath();
    audio.samples.forEach((v,i)=>scope.lineTo(i*780/511,53-50*Math.tanh(2*v)));
    scope.stroke();
  }
  requestAnimationFrame(frame);
}
startAudio();
render();
if(params.get('demo')==='tour')start();
requestAnimationFrame(frame);
