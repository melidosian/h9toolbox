// Use App Manager's package validation and layout, with a browser-only slot.
import {loadCatalog,fetchApp,withApp,withoutApp} from '../apps/catalog.mjs';
import {buildBundle,usage,parseBundle} from '../apps/bundle.mjs';
import {Board} from './board.mjs';
const base=new URL('./catalog/',import.meta.url);
const storeKey='h9.sim.apps.1';
export class Manager {
  constructor(fetcher=fetch){this.fetcher=fetcher;this.modules=[];this.installed=new Set();this.runners=new Map()}
  get items(){return this.catalog.apps.filter(a=>!a.name.startsWith('.'))}
  async open(){
    this.catalog=await loadCatalog(base,this.fetcher);
    const response=await this.fetcher(new URL('runners.json',base));
    if(!response.ok)throw Error('Could not load simulator app list');
    this.ids=await response.json();
    this.version=await (await this.fetcher(new URL('version.json',base))).json();
    this.modules=await fetchApp(this.catalog,this.catalog.menu,this.fetcher);
    this.pack=buildBundle(this.modules);
    return this;
  }
  supports(item){return this.ids[item.id]===item.sha256||['about','spectrum'].includes(item.id)}
  async update(item,add){
    if(!this.items.includes(item))throw Error('App missing from catalog');
    const parts=add?await fetchApp(this.catalog,item,this.fetcher):[];
    const next=add?withApp(this.modules,parts,this.modules[0],item):withoutApp(this.modules,item);
    const bytes=buildBundle(next);
    const checked=parseBundle(bytes);
    if(add&&this.ids[item.id]===item.sha256){
      const res=await this.fetcher(new URL(item.id+'.wasm',base));
      if(!res.ok)throw Error('App runtime could not load');
      this.runners.set(item.name,await WebAssembly.compile(await res.arrayBuffer()));
    }else this.runners.delete(item.name);
    this.modules=checked;this.pack=bytes;
    this.installed[add?'add':'delete'](item.id);
  }
  async restore(){
    let ids=[];
    try{ids=JSON.parse(localStorage.getItem(storeKey)||'[]')}catch{}
    if(Array.isArray(ids))for(const id of new Set(ids)){
      const item=this.items.find(a=>a.id===id);
      if(item)await this.update(item,true);
    }
  }
  save(){
    try{localStorage.setItem(storeKey,JSON.stringify([...this.installed]));return true}catch{return false}
  }
  launch(r,name){
    const item=this.items.find(a=>a.name===name&&this.installed.has(a.id));
    if(!item)return false;
    r.go('home');r.scan=false;r.release();
    if(this.runners.has(name)){
      r.board=new Board(this.runners.get(name));r.page='app';r.board.caption=item.title;
      r.board.run();
    }else if(item.id==='spectrum')r.go('spectrum');
    else if(item.id==='about')r.go('info');
    else return false;
    return true;
  }
}
export function catalogView(manager,container,launch,changed){
  const header=document.createElement('div'),list=document.createElement('div');
  list.className='appList';header.className='capacity';header.setAttribute('role','status');
  container.append(header,list);
  let busy=false;
  const update=()=>{
    const slot=usage(manager.modules);
    header.textContent=manager.installed.size+' added · '+(slot.chipUsed/1024).toFixed(1)+' / '+(slot.chipTotal/1024)+' KB';
  };
  update();
  for(const item of [...manager.items].sort((a,b)=>Number(manager.supports(b))-Number(manager.supports(a)))){
    const row=document.createElement('section'),name=document.createElement('h3'),description=document.createElement('p');
    const open=document.createElement('button'),add=document.createElement('button'),actions=document.createElement('div');
    const playable=manager.supports(item);
    name.textContent=item.title;
    description.textContent=item.summary||item.description;
    const state=()=>{
      const installed=manager.installed.has(item.id);
      add.textContent=installed?'Remove':'Add';add.setAttribute('aria-label',add.textContent+' '+item.title);
      open.hidden=!installed||!playable;
    };
    open.textContent='Open';open.setAttribute('aria-label','Open '+item.title);
    open.className='primary';open.onclick=()=>{if(!busy)launch(item.name)};
    add.onclick=async()=>{
      if(busy)return;
      busy=true;
      // Keep focus on the original control while its label changes.
      for(const b of list.querySelectorAll('button'))b.setAttribute('aria-disabled','true');
      header.textContent='Updating '+item.title+'…';
      try{
        await manager.update(item,!manager.installed.has(item.id));
        changed();update();state();
        header.textContent=item.title+(manager.installed.has(item.id)?' added. ':' removed. ')+header.textContent;
        if(!manager.save())header.textContent+=' · This tab only';
      }catch(e){header.textContent=e.message}
      finally{
        busy=false;
        for(const b of list.querySelectorAll('button'))b.removeAttribute('aria-disabled');
      }
    };
    const tag=document.createElement('small');
    tag.textContent=item.category+' · '+(playable?'Playable':'Install only');
    actions.append(open,add);row.append(name,tag,description,actions);list.append(row);state();
  }
}
