import assert from 'node:assert/strict';
import test from 'node:test';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
const file=name=>readFileSync(new URL('../'+name,import.meta.url));
for(const target of ['menu','apps']){
  test('Browser '+target+' matches its firmware build inputs',()=>{
    const pins=JSON.parse(file('firmware-research/simulator/'+target+'-inputs.json'));
    for(const [path,hash] of Object.entries(pins)){
      assert.equal(createHash('sha256').update(file(path)).digest('hex'),hash,
        path+' changed. Rebuild the shared menu and apps, then test the simulator.');
    }
  });
}
test('the browser catalog mirrors the current App Manager release',()=>{
  const base='firmware-research/module-loader/';
  const version=file(base+'VERSION').toString().trim();
  const src=base+'releases/'+version+'/apps/';
  const dest='dist/simulator/catalog/';
  assert.equal(JSON.parse(file(dest+'version.json')),version);
  const catalog=JSON.parse(file(src+'catalog.json'));
  for(const f of ['catalog.json',catalog.menu.file,...catalog.apps.map(a=>a.file)]){
    assert.deepEqual(file(dest+f),file(src+f),f);
  }
});
