/* FRAME / 20 — fast editor for ordering films within the same rating.
 * Uses the existing authenticated JSONP api() and saves to Column H only.
 * No credentials or movie data are stored in public source.
 */
'use strict';
(function(){
  const $ = id=>document.getElementById(id);
  const t = (key,vars={})=>window.FrameI18n.t(key,vars);
  const num = number=>window.FrameI18n.number(number);
  const group={rating:10,movies:[],snapshot:'',dirty:false,busy:false,loaded:false};
  const cache=new Map();
  const CACHE_MS=60000;
  const LOAD_TIMEOUT_MS=16000;
  let generation=0,dragFrom=-1;
  let pending=null;

  function status(message,bad=false){
    const el=$('rating-rank-feedback');
    el.textContent=message||'';
    el.classList.toggle('error',!!bad);
  }
  function feedback(key,vars={},bad=false){status(t(key,vars),bad);}
  function sync(){
    $('rating-rank-save').disabled=group.busy||!group.dirty||!group.loaded;
    $('rating-rank-cancel').disabled=group.busy||!group.dirty;
    $('rating-rank-refresh').disabled=group.busy;
    $('rating-rank-group').disabled=group.busy;
    $('rating-rank-count').textContent=group.loaded?
      t('rankCount',{count:num(group.movies.length),rating:num(group.rating)}):'';
  }
  function persistLocalDemoRanks(){
    const obj=readDemoRanks();
    group.movies.forEach((film,i)=>obj[film.key]={rating:group.rating,rank:i+1});
    localStorage.setItem('frame20_demo_rating_ranks',JSON.stringify(obj));
  }
  function readDemoRanks(){
    try{return JSON.parse(localStorage.getItem('frame20_demo_rating_ranks')||'{}')||{};}
    catch(_){return {};}
  }
  function demoGroup(rating){
    const saved=readDemoRanks();
    const movies=app.demoFilms.filter(m=>Number(app.demoRatings?.[movieKey(m)])===rating)
      .map((m,i)=>({...m,key:movieKey(m),row:i+2,rating}));
    movies.sort((a,b)=>{
      const pa=saved[a.key]?.rating===rating?saved[a.key].rank:Infinity;
      const pb=saved[b.key]?.rating===rating?saved[b.key].rank:Infinity;
      return pa-pb||Number(a.year)-Number(b.year)||a.title.localeCompare(b.title);
    });
    return {rating,movies,snapshot:'demo'};
  }
  function render(){
    const host=$('rating-rank-list');host.replaceChildren();
    sync();
    if(!group.loaded)return;
    if(!group.movies.length){feedback('rankEmpty',{rating:num(group.rating)});return;}
    feedback(group.dirty?'rankUnsaved':'rankInstructions');
    for(let i=0;i<group.movies.length;i++){
      const movie=group.movies[i];
      const row=document.createElement('div');
      row.className='ranking-row';row.draggable=!group.busy;row.dataset.index=String(i);
      const grip=document.createElement('span');grip.className='ranking-drag-icon';grip.textContent='⠿';
      grip.setAttribute('aria-hidden','true');
      const ordinal=document.createElement('span');ordinal.className='ranking-position';
      ordinal.textContent=num(i+1);
      const meta=document.createElement('div');meta.className='ranking-film-meta';
      const title=document.createElement('div');title.className='ranking-title';title.textContent=movie.title;
      const sub=document.createElement('div');sub.className='ranking-subtitle';
      sub.textContent=[movie.director,movie.year].filter(Boolean).join(' · ');meta.append(title,sub);
      const buttons=document.createElement('div');buttons.className='ranking-actions';
      for(const [arrow,target,label] of [['↑',i-1,'rankMoveUp'],['↓',i+1,'rankMoveDown']]){
        const btn=document.createElement('button');btn.type='button';btn.className='ranking-arrow';
        btn.textContent=arrow;btn.disabled=target<0||target>=group.movies.length||group.busy;
        btn.setAttribute('aria-label',t(label,{title:movie.title}));
        btn.addEventListener('click',()=>move(i,target));buttons.append(btn);
      }
      const jump=document.createElement('input');jump.type='number';jump.className='ranking-jump';
      jump.min='1';jump.max=String(group.movies.length);jump.step='1';jump.value=String(i+1);
      jump.disabled=group.busy;jump.title=t('rankMoveTo',{title:movie.title});
      jump.setAttribute('aria-label',jump.title);
      jump.addEventListener('change',()=>{
        const next=Number(jump.value)-1;
        if(Number.isInteger(next)&&next>=0&&next<group.movies.length)move(i,next);
        else jump.value=String(i+1);
      });
      buttons.append(jump);row.append(grip,ordinal,meta,buttons);
      row.addEventListener('dragstart',e=>{
        if(group.busy){e.preventDefault();return;}
        dragFrom=i;row.classList.add('ranking-dragging');
        if(e.dataTransfer){e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',String(i));}
      });
      row.addEventListener('dragover',e=>{
        if(dragFrom<0||group.busy)return;
        e.preventDefault();row.classList.add('ranking-drop-target');
      });
      row.addEventListener('dragleave',()=>row.classList.remove('ranking-drop-target'));
      row.addEventListener('drop',e=>{e.preventDefault();const from=dragFrom;dragFrom=-1;move(from,i);});
      row.addEventListener('dragend',()=>{
        dragFrom=-1;
        for(const node of host.children)node.classList.remove('ranking-dragging','ranking-drop-target');
      });
      host.append(row);
    }
  }
  function move(from,to){
    if(group.busy||!group.loaded||from===to||from<0||to<0||
       from>=group.movies.length||to>=group.movies.length)return;
    const film=group.movies.splice(from,1)[0];group.movies.splice(to,0,film);
    group.dirty=true;render();
  }
  function validPayload(result,rating){
    if(!result||!Array.isArray(result.movies)||typeof result.snapshot!=='string')
      throw new Error('Unexpected rating-group response. Please update the Apps Script backend.');
    if(result.movies.some(m=>!m.key||!Number.isInteger(m.row)||m.row<2))
      throw new Error('The rating group contains an invalid movie reference.');
    return {rating,movies:result.movies,snapshot:result.snapshot};
  }
  function absorb(result,rating,storedAt=Date.now()){
    const payload=validPayload(result,rating);
    group.rating=rating;group.movies=payload.movies;group.snapshot=payload.snapshot;
    group.loaded=true;group.dirty=false;
    cache.set(rating,{...payload,storedAt});
    $('rating-rank-group').value=String(rating);
    render();
  }
  async function loadRating(value,confirmDirty=true,force=false){
    const rating=Number(value);
    if(!Number.isInteger(rating)||rating<1||rating>10)return;
    if(confirmDirty&&group.dirty&&!window.confirm(t('rankDiscardWarning'))){
      $('rating-rank-group').value=String(group.rating);return;
    }
    const requestId=++generation;
    // A previously retrieved group appears instantly when navigating back.
    const saved=cache.get(rating);
    if(!force&&saved&&Date.now()-saved.storedAt<CACHE_MS){
      absorb(saved,rating,saved.storedAt);
      return;
    }
    group.rating=rating;group.movies=[];group.snapshot='';group.loaded=false;
    group.dirty=false;group.busy=true;
    $('rating-rank-group').value=String(rating);
    $('rating-rank-list').replaceChildren();
    feedback('rankLoading');sync();
    let helpTimer=setTimeout(()=>{
      if(requestId===generation&&group.busy){
        status(t('rankLoading')+' — '+t('serverTimeout'));
      }
    },8000);
    try{
      // Up to one in-flight request per rating. Backend should not be refetched
      // just because the edit panel was reopened.
      let work;
      if(app.mode==='demo')work=Promise.resolve(demoGroup(rating));
      else {
        if(pending?.rating===rating)work=pending.promise;
        else {
          work=api('rank_group',{rating:String(rating)},LOAD_TIMEOUT_MS);
          pending={rating,promise:work};
        }
      }
      const result=await work;
      if(requestId!==generation)return;
      absorb(result,rating);
    }catch(err){
      if(requestId!==generation)return;
      const message=String(err?.message||err);
      status(/Unknown action/i.test(message)?t('rankBackendUpgrade'):
        message+' — '+t('refreshList'),true);
    }finally{
      clearTimeout(helpTimer);
      if(pending?.rating===rating)pending=null;
      if(requestId===generation){group.busy=false;if(group.loaded)render();else sync();}
    }
  }
  async function save(){
    if(group.busy||!group.loaded||!group.dirty||!group.movies.length)return;
    group.busy=true;sync();feedback('rankSaving');
    try{
      let result;
      if(app.mode==='live'){
        const payload={rating:String(group.rating),
          rows:JSON.stringify(group.movies.map(m=>m.row)),snapshot:group.snapshot};
        result=await api('save_ranks',payload,45000);
      }else {
        persistLocalDemoRanks();
        result=demoGroup(group.rating);
      }
      // The updated backend returns the authoritative group and next snapshot;
      // do not issue another blocking rank_group call after saving.
      absorb(result,group.rating);
      group.busy=false;render();
      toast(t('rankSaved'));
      // Do not block the ranking editor on a full Ratings page reload.
      if(window.FrameNavigation?.load)void window.FrameNavigation.load('ratings',true);
    }catch(err){
      const message=String(err?.message||err);
      status(/Unknown action/i.test(message)?t('rankBackendUpgrade'):message,true);
      group.busy=false;render();status(/Unknown action/i.test(message)?t('rankBackendUpgrade'):message,true);
    }
  }
  function open(){
    if(app.mode==='disconnected'){toast(t('rankConnectFirst'));return;}
    const panel=$('rating-rank-editor');
    if(!panel.classList.contains('hidden')){
      if(group.dirty&&!window.confirm(t('rankDiscardWarning')))return;
      panel.classList.add('hidden');group.dirty=false;return;
    }
    panel.classList.remove('hidden');panel.scrollIntoView({behavior:'smooth',block:'start'});
    if(!group.loaded)void loadRating(group.rating,false);
    else render();
  }
  function wire(){
    $('rating-rank-open').addEventListener('click',open);
    $('rating-rank-group').addEventListener('change',e=>void loadRating(e.target.value));
    $('rating-rank-save').addEventListener('click',()=>void save());
    $('rating-rank-cancel').addEventListener('click',()=>void loadRating(group.rating,false,true));
    $('rating-rank-refresh').addEventListener('click',()=>void loadRating(group.rating,true,true));
    $('rating-rank-close').addEventListener('click',()=>{
      if(group.dirty&&!window.confirm(t('rankDiscardWarning')))return;
      $('rating-rank-editor').classList.add('hidden');group.dirty=false;group.loaded=false;
    });
    document.addEventListener('frame20:datachange',()=>{
      cache.clear();
      if(!$('rating-rank-editor').classList.contains('hidden')&&!group.dirty&&!group.busy)
        void loadRating(group.rating,false,true);
      else group.loaded=false;
    });
    document.addEventListener('frame20:languagechange',()=>{if(group.loaded)render();else sync();});
  }
  document.addEventListener('DOMContentLoaded',wire);
})();
