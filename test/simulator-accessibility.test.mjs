import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Radio} from '../dist/simulator/radio.mjs';
import {Manager} from '../dist/simulator/manager.mjs';
import {parseBundle} from '../dist/apps/bundle.mjs';
const files=async url=>new Response(readFileSync(url));
const input=(r,...keys)=>keys.forEach(k=>r.press(k));
test('shared C menu, shortcut, speech controls and saved settings',()=>{
  const r=new Radio();
  input(r,'menu','up');
  assert.equal(r.board.caption,'Accessibility');
  input(r,'menu');
  assert.equal(r.board.caption,'Voice guidance Off');
  for(const mode of ['Full','Terse','Off']){
    input(r,'star');assert.equal(r.say,'Voice '+mode);assert.equal(r.voice,0);
  }
  input(r,'menu','down','menu','down','menu');
  assert.equal(r.voice,1);assert.ok(r.terse);
  input(r,'down','menu','down','menu');
  assert.ok(r.noChannels&&r.noMenus);assert.equal(r.say,'');
  input(r,'down','menu','down','menu','down','menu');
  assert.equal(r.contrast,true);assert.equal(r.promptLevel,1);
  input(r,'down','menu','down','back');assert.equal(r.textSize,0);
  input(r,'menu','down','down','menu');assert.equal(r.textSize,2);
  input(r,'back','back','power','power','menu','up','menu');
  assert.equal(r.board.caption,'Voice guidance On');assert.equal(r.textSize,2);
  assert.equal(r.config[0x6008],63);
});
test('Accessibility ends with Text size and wraps to Voice guidance',()=>{
  const r=new Radio();
  input(r,'menu','up','menu','up');
  assert.equal(r.board.position.count,7);
  assert.match(r.board.caption,/^Text size /);
  input(r,'down');
  assert.match(r.board.caption,/^Voice guidance /);
});
test('Radio Settings provides all six button assignments and saves Speak status',()=>{
  for(const [index,key] of ['Top','PF1','PF2','Top','PF1','PF2'].entries()){
    const r=new Radio(),long=index>=3;
    input(r,'menu','menu','down','down');
    assert.equal(r.board.caption,'Display & buttons');
    input(r,'menu');
    const expected=r.board.data.slice(3216,3222);
    for(let i=0;i<r.board.position.count&&!r.board.caption.startsWith('Top short');i++)r.press('down');
    for(let i=0;i<index;i++)r.press('down');
    assert.ok(r.board.caption.startsWith(key+(long?' long':' short')));
    input(r,'menu');
    for(let i=0;i<12&&!r.board.caption.includes('Speak status');i++)r.press('up');
    assert.match(r.board.caption,/Speak status/);
    input(r,'menu','back','back','back','power','power');
    expected[index]=10;
    assert.deepEqual(r.config.slice(3216,3222),expected);
    r.press(key.toLowerCase(),long);
    assert.equal(r.page,'status');
  }
});
test('App Manager verifies every visible package, adds it to the actual menu and removes it',async()=>{
  const m=await new Manager(files).open();
  assert.equal(m.items.length,27);
  for(const item of m.items){
    await m.update(item,true);
    assert.equal(parseBundle(m.pack)[1].name,item.name);
    const r=new Radio(null,m);
    r.press('menu');
    for(let i=0;i<10&&r.board.caption!=='ALL APPS';i++)r.press('down');
    assert.equal(r.board.caption,'ALL APPS',item.id);
    r.press('menu');r.press('menu');
    if(m.runners.has(item.name)){
      assert.equal(r.page,'app',item.id);
      r.board.advance(350);assert.ok(r.board.pixels.some(v=>v));
      r.press('back');
      if(r.page==='app'){r.board.key=0;r.board.advance(300);r.refreshBoard()}
      assert.equal(r.page,'menu',item.id);
    }else if(!m.supports(item))assert.equal(r.notice,'Install only',item.id);
    await m.update(item,false);assert.equal(m.modules.length,1,item.id);
  }
});
test('storage overflow and bad download leave installed packages intact',async()=>{
  const m=await new Manager(files).open();
  let full=false;
  for(const a of m.items){
    const before=m.pack;
    try{await m.update(a,true)}catch(err){
      assert.match(err.message,/larger than/);assert.equal(m.pack,before);full=true;break;
    }
  }
  assert.ok(full);
  m.fetcher=async()=>new Response(new Uint8Array(1));
  const before=m.pack;
  await assert.rejects(m.update(m.items[0],true),/SHA-256/);
  assert.equal(m.pack,before);
});
