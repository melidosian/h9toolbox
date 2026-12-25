// Text alternative for the simulator display. Keep announcements separate from
// the radio's own spoken prompts and the continuously redrawn LCD pixels.
import {mhz,tones} from './radio.mjs';

const power=['Low','Mid','High'];
const state={OFF:'Power off',STANDBY:'Standby',TX:'Simulated transmit',RX:'Receive',SCAN:'Scanning'};
const pages={quick:'Quick Change',menu:'Menu',settings:'Radio settings',channel:'Channel settings',buttons:'Buttons'};
const flag=(name,v)=>name+(v?' on':' off');
const join=(...parts)=>parts.filter(Boolean).join('. ');
function frequency(hz){
  const [whole,fraction]=mhz(hz).split('.');
  return whole+' point '+fraction.replace(/0+$/,'').padEnd(3,'0').split('').join(' ')+' megahertz';
}
function line(r,i,full){
  const c=r.line(i);
  const label=r.memory[i]?'Channel '+c.num+(c.name?', '+c.name:''):'V F O';
  return join('Side '+'AB'[i]+', '+label,frequency(r.tx&&i===r.side?r.txHz:c.hz),
    full&&power[c.power]+' power, '+(c.width?'narrow':'wide'),
    full&&c.rxTone&&'Receive tone '+tones[c.rxTone]);
}
function boardText(b){
  const p=b.position,row=b.row;
  if(!p||!row)return b.caption||'Menu';
  const {label,value,notice}=row;
  if(p.page==='Select channel'){
    return join('Channel '+p.item+' of '+p.count,value||'Empty',notice);
  }
  const where=p.channel?'Channel '+p.channel:p.page;
  return join(notice, (p.editing?'Editing ':'')+label,
    value==='>'?'Submenu':value,where,p.count&&p.item+' of '+p.count,
    p.editing&&'Menu saves, Back cancels');
}
export function describe(r,display,full=false){
  if(!r.on)return 'Power off';
  if(r.page==='app')return join(r.board?.caption,'Visual app. Back returns to the menu');
  if(r.board)return join(r.notice,boardText(r.board));
  if(r.page==='spectrum')return join('Spectrum centered at '+frequency(r.ch.hz),
    r.source.active?'Test signal at '+frequency(r.source.hz||r.ch.hz)+', '+r.source.dbm+' d B m':'No test signal');
  if(r.page==='info')return display;
  if(pages[r.page]){
    const rows=r.rows,row=rows[r.cursor],editing=r.edit!==null;
    const value=editing?row.values[r.edit]:row.value;
    return join(r.notice,(editing?'Editing ':'')+row.label,value==='>'?'':String(value),
      pages[r.page],(r.cursor+1)+' of '+rows.length,editing&&'Menu saves, Back cancels');
  }
  if(r.entry)return join(r.notice,(r.memory[r.side]?'Channel':'Frequency')+' entry, '+r.entry.split('').join(' '));
  const details=full||r.page==='status';
  const rx=r.receive;
  return join(r.notice,r.page==='status'&&'Radio status',state[r.status],r.locked&&'Keypad locked',
    line(r,r.side,details),!r.tx&&r.source.active&&'Side '+'AB'[rx.side]+', '+rx.reason,
    details&&'Battery 78 percent',details&&'Squelch '+r.sql,details&&'Volume '+r.vol,
    details&&flag('Scan',r.scan),details&&flag('Dual watch',r.dual),
    details&&flag('A P R S',r.aprs),details&&flag('Bluetooth',r.bt),
    full&&line(r,1-r.side,true));
}

// These actions use the same long-press path as the physical keypad.
export const holds=[
  ['back','Hold Back, Quick Change'],['star','Hold Star, lock or unlock'],
  ['hash','Hold Hash, scan'],['7','Hold 7, spectrum'],['top','Hold Top'],
  ['pf1','Hold PF1'],['pf2','Hold PF2']
];
