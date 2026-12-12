/* FRAME / 20 — Home + random picker + complete watchlist and ratings. */
'use strict';
(function () {
  const $ = id => document.getElementById(id);
  const t = (key,vars={}) => window.FrameI18n.t(key,vars);
  const num = value => window.FrameI18n.number(value);
  const keyOf = movie => movie.key || movieKey(movie);
  const pageSize=view=>window.FrameLibraryFilters?.options(view)?.pageSize||30;
  const views=['home','picker','remaining','watchlist','ratings'];
  const library={
    remaining:{movies:[],offset:0,total:0,hasMore:false,query:'',epoch:0,loading:false,loaded:false},
    watchlist:{movies:[],offset:0,total:0,hasMore:false,query:'',epoch:0,loading:false,loaded:false},
    ratings:{movies:[],offset:0,total:0,hasMore:false,query:'',epoch:0,loading:false,loaded:false}
  };
  let current='home';
  let filterTimer;

  function isReady(){return app.mode==='live'||app.mode==='demo';}
  function go(view) {
    if(!views.includes(view))view='home';
    if(!isReady() && view!=='home'){
      view='home';
      const connection=$('connection-panel');
      connection?.scrollIntoView({behavior:'smooth',block:'nearest'});
    }
    current=view;
    for(const panel of views){
      const id=panel==='home'?'home-panel':panel+'-panel';
      $(id)?.classList.toggle('hidden',panel!==view);
    }
    const connect=$('connection-panel');
    if(connect)connect.classList.toggle('hidden',isReady());
    for(const button of document.querySelectorAll('.site-nav-btn')){
      const active=button.dataset.view===view;
      button.classList.toggle('active',active);
      if(active)button.setAttribute('aria-current','page');
      else button.removeAttribute('aria-current');
    }
    if(isReady() && (view==='remaining'||view==='watchlist'||view==='ratings')){
      const data=library[view];
      if(!data.loaded && !data.loading)void load(view,true);
    }
    if(isReady() || view==='home')window.scrollTo({top:0,behavior:'smooth'});
  }
  function demoRows(type,query,filters={}) {
    const terms=query.toLocaleLowerCase().split(/\s+/).filter(Boolean);
    let list=app.demoFilms.map(film=>{
      const key=keyOf(film);
      const selection=app.selected.find(s=>(s.key||movieKey(s))===key);
      const rating=app.demoRatings?.[key];
      return {...film,key,
        priority:selection && validPriority(selection.priority)?Number(selection.priority):null,
        rating:validRating(rating)?Number(rating):null};
    }).filter(movie=>type==='watchlist'?validPriority(movie.priority):
      type==='ratings'?validRating(movie.rating):
      !validRating(movie.rating) && !validPriority(movie.priority) &&
      !app.selected.some(p=>(p.key||movieKey(p))===movie.key));
    if(terms.length)list=list.filter(movie=>{
      const corpus=[movie.title,movie.director,movie.year,movie.country].join(' ').toLocaleLowerCase();
      return terms.every(term=>corpus.includes(term));
    });
    // Demo mode follows the same filter semantics as the live Apps Script endpoint.
    const from=Number(filters.yearFrom||0),to=Number(filters.yearTo||0);
    const maxRuntime=Number(filters.maxRuntime||0),rating=Number(filters.rating||0);
    const fromPriority=Number(filters.priorityFrom||0),toPriority=Number(filters.priorityTo||0);
    if(filters.country)list=list.filter(m=>String(m.country||'').trim()===filters.country);
    if(from)list=list.filter(m=>Number(m.year)>=from);
    if(to)list=list.filter(m=>Number(m.year)<=to);
    if(maxRuntime)list=list.filter(m=>Number(m.runtime)>0 && Number(m.runtime)<=maxRuntime);
    if(type==='ratings' && rating)list=list.filter(m=>Number(m.rating)===rating);
    if(type==='watchlist' && fromPriority)list=list.filter(m=>Number(m.priority)>=fromPriority);
    if(type==='watchlist' && toPriority)list=list.filter(m=>Number(m.priority)<=toPriority);
    let demoRanks={};
    try{demoRanks=JSON.parse(localStorage.getItem('frame20_demo_rating_ranks')||'{}')||{};}catch(_){}
    if(type==='remaining'){
      const sort=window.FrameLibraryFilters?.options(type)?.sort||'year_asc';
      const byYear=(a,b)=>Number(a.year)-Number(b.year)||a.title.localeCompare(b.title);
      const byTitle=(a,b)=>a.title.localeCompare(b.title)||byYear(a,b);
      const byDuration=(a,b)=>{
        const ar=Number(a.runtime),br=Number(b.runtime);
        return (ar>0 && br>0)? ar-br||byYear(a,b):
          ar>0?-1:br>0?1:byYear(a,b);
      };
      list.sort((a,b)=>sort==='year_desc'?-byYear(a,b):
        sort==='title_asc'?byTitle(a,b):
        sort==='title_desc'?-byTitle(a,b):
        sort==='runtime_asc'?byDuration(a,b):
        sort==='runtime_desc'?-byDuration(a,b):byYear(a,b));
      return list;
    }
    list.sort((a,b)=>type==='watchlist'
      ? a.priority-b.priority||a.title.localeCompare(b.title)
      : b.rating-a.rating ||
        (demoRanks[a.key]?.rating===a.rating?demoRanks[a.key].rank:Infinity)-
          (demoRanks[b.key]?.rating===b.rating?demoRanks[b.key].rank:Infinity) ||
        Number(a.year)-Number(b.year)||a.title.localeCompare(b.title));
    return list;
  }
  function feedback(view,key,vars={}) {
    const el=$(view+'-feedback');
    if(el)el.textContent=key?t(key,vars):'';
  }
  function render(view){
    const state=library[view];
    const list=$(view+'-list');
    list.replaceChildren();
    $(view==='remaining'?'remaining-list-count':view+'-count').textContent=t('libraryCount',{count:num(state.movies.length),total:num(state.total)});
    $(view+'-more').classList.toggle('hidden',!state.hasMore);
    if(!state.movies.length){
      if(state.loaded)feedback(view,view==='watchlist'?'watchlistEmpty':view==='ratings'?'ratingsEmpty':'remainingEmpty');
      return;
    }
    feedback(view,'');
    for(const movie of state.movies){
      const row=document.createElement('article');
      row.className='library-entry';
      const posterSlot=document.createElement('div');
      posterSlot.className='library-cover';
      if(window.FramePosters){
        posterSlot.append(window.FramePosters.prepare(posterSlot,movie,{thumbnail:true,scope:view}));
      }
      const index=document.createElement('div');
      index.className='library-rank';
      if(view==='watchlist'){
        index.textContent='#'+num(movie.priority);
      }else if(view==='remaining'){
        index.textContent='✦';
      }else{
        index.textContent='★ '+num(movie.rating);
      }
      const details=document.createElement('div');
      details.className='library-details';
      const name=document.createElement('h3');
      name.className='library-title';
      name.textContent=movie.title;
      const sub=document.createElement('div');
      sub.className='library-meta';
      sub.textContent=[movie.director,movie.year,movie.country, movie.runtime?t('runtimeMinutes',{minutes:num(movie.runtime)}):'']
        .filter(Boolean).join(' · ');
      details.append(name,sub);
      const controls=document.createElement('div');
      controls.className='library-actions';
      if(view==='watchlist'){
        if(window.FrameRatings)controls.append(window.FrameRatings.createControls(movie));
        const choice=app.selected.find(s=>(s.key||movieKey(s))===keyOf(movie));
        if(choice){
          const cancel=document.createElement('button');
          cancel.type='button';
          cancel.className='button button-outline button-small library-undo';
          cancel.textContent=t('cancelPick');
          cancel.addEventListener('click',()=>cancelSelection(choice));
          controls.append(cancel);
        }
      }else{
        if(window.FrameRatings)controls.append(window.FrameRatings.createControls(movie));
        if(view==='remaining'){
          const add=document.createElement('button');
          add.type='button';
          add.className='button button-outline button-small remaining-add';
          add.textContent=t('remainingAdd');
          add.disabled=app.busy;
          add.addEventListener('click',()=>addRemaining(movie));
          controls.append(add);
        }
      }
      row.append(posterSlot,index,details,controls);
      list.append(row);
    }
    if(window.FramePosters && app.mode==='live'){
      // Visible results only. Cached image URLs and poster image bytes are reused.
      void window.FramePosters.lookup(state.movies,app.mode,api,view);
    }
  }

  async function addRemaining(movie){
    if(app.busy || !isReady())return;
    if(!window.confirm(t('remainingAddConfirm',{title:movie.title})))return;
    setBusy(true);
    try{
      if(app.mode==='live'){
        const result=await api('pick',{key:keyOf(movie)},45000);
        const updated=await api('status',{},45000);
        statusDisplay(updated);
        toast(t('remainingAdded',{title:movie.title,priority:num(result.priority)}));
      }else{
        const taken=new Set(app.selected.map(m=>Number(m.priority)));
        let priority=1;while(taken.has(priority)&&priority<=1000)priority++;
        if(priority>1000)throw new Error(t('remainingNoPriority'));
        app.selected.push({key:keyOf(movie),title:movie.title,director:movie.director,year:movie.year,priority,selectedAt:new Date().toISOString()});
        localStorage.setItem('frame20_demo_state',JSON.stringify({version:1,selected:app.selected,updatedAt:new Date().toISOString()}));
        refreshDemoStatus();
        toast(t('remainingAdded',{title:movie.title,priority:num(priority)}));
      }
      app.batch=[];app.chosen=false;
      $('movie-grid').replaceChildren();$('draw-btn').textContent=t('draw');
      // statusDisplay / refreshDemoStatus already dispatches the datachange event,
      // which refreshes the active list. Avoid an overlapping second request.
      for(const name of ['watchlist','ratings','remaining'])library[name].loaded=false;
    }catch(error){
      const detail=String(error?.message||error);
      feedback('remaining','');
      $('remaining-feedback').textContent=detail;
      toast(detail);
    }finally{setBusy(false);}
  }
  async function load(view,reset=false) {
    if(!isReady())return go('home');
    const state=library[view];
    if(state.loading && !reset)return;
    const epoch=++state.epoch;
    state.loading=true;
    if(reset){
      state.movies=[];state.offset=0;state.hasMore=false;
      state.loaded=false;
      $(view+'-list').replaceChildren();
    }
    $(view+'-more').disabled=true;
    feedback(view,'libraryLoading');
    try{
      let movies,total,hasMore;
      const limit=pageSize(view);
      const filters=window.FrameLibraryFilters?.extraParams(view)||{};
      if(view==='remaining')filters.sort=window.FrameLibraryFilters?.options(view)?.sort||'year_asc';
      if(app.mode==='live'){
        const response=await api('library',{
          view,offset:String(state.offset),limit:String(limit),q:state.query,...filters
        },45000);
        // Old deployments silently ignore new filters: never present misleading results.
        if((view==='remaining'||window.FrameLibraryFilters?.hasActiveFilters(view)) && (!response.facets || response.view!==view))
          throw new Error(t('libraryFilterBackendUpgrade'));
        movies=response.movies||[];
        total=Number(response.total||0);
        hasMore=Boolean(response.hasMore);
        window.FrameLibraryFilters?.updateFacets(view,response.facets);
      }else{
        const all=demoRows(view,state.query,filters);
        movies=all.slice(state.offset,state.offset+limit);
        total=all.length;hasMore=state.offset+movies.length<total;
        const allCountries=[...new Set(demoRows(view,'',{}).map(m=>m.country).filter(Boolean))]
          .sort((a,b)=>a.localeCompare(b));
        window.FrameLibraryFilters?.updateFacets(view,{countries:allCountries});
      }
      if(epoch!==state.epoch)return;
      state.movies.push(...movies);
      state.offset=state.movies.length;
      state.total=total;state.hasMore=hasMore;state.loaded=true;
      render(view);
    }catch(error){
      if(epoch!==state.epoch)return;
      const raw=String(error?.message||error);
      const detail=/Unknown action|Invalid library page size/i.test(raw)
        ?t('libraryFilterBackendUpgrade'):raw;
      feedback(view,'');
      $(view+'-feedback').textContent=detail;
      if(view==='remaining'&&/Unknown library view|Unknown action/i.test(raw)){
        $(view+'-feedback').textContent=t('remainingBackendUpgrade');
      }
      if(reset)state.loaded=false;
    }finally{
      if(epoch===state.epoch){
        state.loading=false;
        $(view+'-more').disabled=false;
      }
    }
  }

  function refreshActive(){
    for(const name of ['remaining','watchlist','ratings']){
      library[name].loaded=false;
    }
    if(['remaining','watchlist','ratings'].includes(current))void load(current,true);
  }
  function translate(){
    for(const name of ['remaining','watchlist','ratings']){
      const state=library[name];
      if(state.loaded)render(name);
    }
  }
  function wire(){
    for(const button of document.querySelectorAll('[data-view]')){
      button.addEventListener('click',event=>{
        if(button.closest('.site-nav,.home-tiles')){
          event.preventDefault();
          go(button.dataset.view);
        }
      });
    }
    const brand=document.querySelector('.topbar .brand');
    if(brand)brand.addEventListener('click',event=>{event.preventDefault();go('home');});
    for(const name of ['remaining','watchlist','ratings']){
      $(name+'-refresh').addEventListener('click',()=>load(name,true));
      $(name+'-more').addEventListener('click',()=>load(name,false));
      $(name+'-query').addEventListener('input',event=>{
        const q=event.target.value.trim();
        clearTimeout(filterTimer);
        filterTimer=setTimeout(()=>{
          library[name].query=q;
          if(current===name)void load(name,true);
          else library[name].loaded=false;
        },300);
      });
    }
    document.addEventListener('frame20:datachange',refreshActive);
    document.addEventListener('frame20:languagechange',translate);
    go('home');
  }
  window.FrameNavigation={go,load,refreshActive,get current(){return current;}};
  document.addEventListener('DOMContentLoaded',wire);
})();
