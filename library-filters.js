/* FRAME / 20 — responsive page size + live Sheet-wide library filters.
 * Every filter is applied before pagination, not just to already-visible cards.
 */
'use strict';
(function(){
  const STORAGE='frame20_library_filters_v1';
  const VIEWS=['remaining','watchlist','ratings'];
  const PAGE_SIZES=[10,20,30,50,100];
  const FIELDS=['country','yearFrom','yearTo','maxRuntime','rating','priorityFrom','priorityTo'];
  const t=(key,values={})=>window.FrameI18n.t(key,values);
  const $=id=>document.getElementById(id);
  const defaults=()=>({pageSize:30,country:'',yearFrom:'',yearTo:'',maxRuntime:'',
    rating:'',priorityFrom:'',priorityTo:''});
  const state={remaining:{...defaults(),sort:'year_asc'},watchlist:defaults(),ratings:defaults()};
  try{
    const saved=JSON.parse(localStorage.getItem(STORAGE)||'{}');
    for(const view of VIEWS){
      const o=saved?.[view];
      if(!o || typeof o!=='object')continue;
      if(PAGE_SIZES.includes(Number(o.pageSize)))state[view].pageSize=Number(o.pageSize);
      if(view==='remaining'&&['year_asc','year_desc','title_asc','title_desc','runtime_asc','runtime_desc'].includes(o.sort))state[view].sort=o.sort;
      for(const field of FIELDS)if(typeof o[field]==='string'&&o[field].length<=120)
        state[view][field]=o[field];
    }
  }catch(_){}
  const labels={
    country:'filterCountry',yearFrom:'filterYearFrom',yearTo:'filterYearTo',
    maxRuntime:'filterRuntimeMax',rating:'filterScore',
    priorityFrom:'filterPriorityFrom',priorityTo:'filterPriorityTo'
  };
  function save(){
    try{localStorage.setItem(STORAGE,JSON.stringify(state));}catch(_){}
  }
  function options(view){return {...state[view]};}
  function activeCount(view){
    return FIELDS.filter(field=>Boolean(state[view][field]) &&
      (view==='ratings'||field!=='rating') &&
      (view==='watchlist'||!['priorityFrom','priorityTo'].includes(field))).length;
  }
  function hasActiveFilters(view){return activeCount(view)>0;}
  function extraParams(view){
    const prefs=state[view];
    const fields=view==='ratings'?
      ['country','yearFrom','yearTo','maxRuntime','rating']:
      view==='remaining' ? ['country','yearFrom','yearTo','maxRuntime']:
      ['country','yearFrom','yearTo','maxRuntime','priorityFrom','priorityTo'];
    return Object.fromEntries(fields.filter(key=>prefs[key]!=='').map(key=>[key,prefs[key]]));
  }
  function restoreControls(view){
    const pane=$(view+'-filters');
    if(!pane)return;
    const count=activeCount(view);
    const summary=pane.querySelector('summary .filter-count');
    if(summary)summary.textContent=count?window.FrameI18n.number(count):'';
    const reset=$(view+'-filter-reset');
    if(reset)reset.disabled=count===0;
    for(const input of pane.querySelectorAll('[data-library-filter]')){
      if(input.dataset.libraryFilter==='country')continue;
      input.value=state[view][input.dataset.libraryFilter]||'';
    }
    const size=$(view+'-page-size');
    if(size)size.value=String(state[view].pageSize);
    if(view==='remaining' && $('remaining-sort'))$('remaining-sort').value=state.remaining.sort;
  }
  function countries(view,items){
    const select=$(view+'-country');
    if(!select)return;
    const previous=state[view].country;
    const values=[...new Set((Array.isArray(items)?items:[])
      .filter(x=>typeof x==='string' && x.trim()).map(x=>x.trim()))]
      .sort((a,b)=>a.localeCompare(b));
    if(previous && !values.includes(previous))values.unshift(previous);
    select.replaceChildren();
    const empty=document.createElement('option');
    empty.value='';empty.textContent=t('filterAllCountries');
    select.append(empty);
    for(const country of values){
      const option=document.createElement('option');
      option.value=country;option.textContent=country;select.append(option);
    }
    select.value=previous;
  }
  function selectOptions(items){
    return items.map(({value,label})=>'<option value="'+value+'">'+label+'</option>').join('');
  }
  function create(view){
    const toolbar=$(view+'-panel')?.querySelector('.library-toolbar');
    if(!toolbar)return;
    // Controls are rendered in HTML so a slow script cannot make them disappear.
    // Reuse the existing markup instead of injecting duplicate IDs.
    if($(view+'-page-size') && $(view+'-filters')){
      bindExisting(view);
      return;
    }
    const sizeWrap=document.createElement('label');
    sizeWrap.className='library-page-size';
    sizeWrap.setAttribute('for',view+'-page-size');
    sizeWrap.innerHTML='<span data-i18n="pageSizeLabel"></span><select id="'+view+'-page-size"></select>';
    sizeWrap.querySelector('span').textContent=t('pageSizeLabel');
    const pageSelect=sizeWrap.querySelector('select');
    for(const size of PAGE_SIZES){
      const o=document.createElement('option');
      o.value=String(size);o.textContent=window.FrameI18n.number(size);pageSelect.append(o);
    }
    toolbar.insertBefore(sizeWrap,$(view+'-count'));
    const filters=document.createElement('details');
    filters.className='library-filters';
    filters.id=view+'-filters';
    filters.innerHTML='<summary><span data-i18n="filterToggle">'+t('filterToggle')+'</span><span class="filter-count" aria-live="polite"></span></summary>'+
    '<div class="library-filter-body"><div class="library-filter-fields"></div>'+
    '<button type="button" class="button button-outline button-small filter-reset" id="'+view+'-filter-reset" data-i18n="filterReset">'+t('filterReset')+'</button></div>';
    const fieldContainer=filters.querySelector('.library-filter-fields');
    const config=[
      {field:'country',type:'select'},
      {field:'yearFrom',type:'number',min:1800,max:2200},
      {field:'yearTo',type:'number',min:1800,max:2200},
      {field:'maxRuntime',type:'select',choices:[[90,'≤ 90'],[120,'≤ 120'],[150,'≤ 150'],[180,'≤ 180'],[240,'≤ 240']]},
      ...(view==='ratings'?
        [{field:'rating',type:'select',choices:Array.from({length:10},(_,i)=>[10-i,String(10-i)+' / 10'])}]:
        [{field:'priorityFrom',type:'number',min:1,max:1000},
         {field:'priorityTo',type:'number',min:1,max:1000}])
    ];
    for(const item of config){
      const label=document.createElement('label');label.className='library-filter-field';
      const text=document.createElement('span');text.dataset.i18n=labels[item.field];text.textContent=t(labels[item.field]);
      const input=document.createElement(item.type==='select'?'select':'input');
      input.dataset.libraryFilter=item.field;
      input.id=view+'-'+item.field;
      if(item.type==='number'){
        input.type='number';input.inputMode='numeric';input.step='1';
        input.min=String(item.min);input.max=String(item.max);
        input.placeholder=t('filterAny');input.dataset.i18nPlaceholder='filterAny';
      }else{
        const all=document.createElement('option');
        all.value='';all.textContent=t(item.field==='country'?'filterAllCountries':'filterAny');
        all.dataset.i18n=item.field==='country'?'filterAllCountries':'filterAny';
        input.append(all);
        for(const [value,title] of item.choices||[]){
          const option=document.createElement('option');option.value=String(value);
          option.textContent=item.field==='maxRuntime'?t('filterRuntimeMinutes',{count:title}):title;
          input.append(option);
        }
      }
      label.append(text,input);
      fieldContainer.append(label);
    }
    toolbar.insertAdjacentElement('afterend',filters);
    countries(view,[]);
    restoreControls(view);
    pageSelect.addEventListener('change',()=>{
      state[view].pageSize=PAGE_SIZES.includes(Number(pageSelect.value))?Number(pageSelect.value):30;
      save();window.FrameNavigation?.load(view,true);
    });
    let debounce;
    filters.addEventListener('input',event=>{
      const input=event.target.closest('[data-library-filter]');
      if(!input || input.tagName==='SELECT')return;
      clearTimeout(debounce);
      debounce=setTimeout(()=>applyFilter(view,input),400);
    });
    filters.addEventListener('change',event=>{
      const input=event.target.closest('[data-library-filter]');
      if(!input)return;
      clearTimeout(debounce);applyFilter(view,input);
    });
    $(view+'-filter-reset').addEventListener('click',()=>{
      for(const field of FIELDS)state[view][field]='';
      save();restoreControls(view);countries(view,lastCountries[view]);window.FrameNavigation?.load(view,true);
    });
  }
  function bindExisting(view){
    const filters=$(view+'-filters');
    const pageSelect=$(view+'-page-size');
    if(!filters||!pageSelect)return;
    if(view==='remaining'){
      $('remaining-sort')?.addEventListener('change',event=>{
        state.remaining.sort=event.target.value;
        save();window.FrameNavigation?.load(view,true);
      });
    }
    const reset=$(view+'-filter-reset');
    restoreControls(view);
    countries(view,[]);
    const refresh=()=>window.FrameNavigation?.load(view,true);
    pageSelect.addEventListener('change',()=>{
      const next=Number(pageSelect.value);
      state[view].pageSize=PAGE_SIZES.includes(next)?next:30;
      save();refresh();
    });
    let debounce;
    filters.addEventListener('input',event=>{
      const input=event.target.closest('[data-library-filter]');
      if(!input||input.tagName==='SELECT')return;
      clearTimeout(debounce);
      debounce=setTimeout(()=>applyFilter(view,input),400);
    });
    filters.addEventListener('change',event=>{
      const input=event.target.closest('[data-library-filter]');
      if(!input)return;
      clearTimeout(debounce);
      applyFilter(view,input);
    });
    reset?.addEventListener('click',()=>{
      for(const field of FIELDS)state[view][field]='';
      save();restoreControls(view);countries(view,lastCountries[view]);refresh();
    });
  }
  const lastCountries={remaining:[],watchlist:[],ratings:[]};
  function applyFilter(view,input){
    const key=input.dataset.libraryFilter;
    if(!FIELDS.includes(key))return;
    if(input.type==='number' && input.value && !input.validity.valid)return;
    const value=String(input.value||'').trim();
    if(state[view][key]===value)return;
    state[view][key]=value;
    save();restoreControls(view);window.FrameNavigation?.load(view,true);
  }
  function updateFacets(view,facets){
    if(!VIEWS.includes(view))return;
    if(Array.isArray(facets?.countries)){
      lastCountries[view]=facets.countries;
      countries(view,facets.countries);
    }
  }
  function wire(){
    for(const view of VIEWS)create(view);
    document.addEventListener('frame20:languagechange',()=>{
      for(const view of VIEWS){
        restoreControls(view);countries(view,lastCountries[view]);
        const select=$(view+'-page-size');
        if(select)for(const option of select.options)
          option.textContent=window.FrameI18n.number(Number(option.value));
        const minutes=$(view+'-maxRuntime');
        if(minutes)for(const opt of minutes.options)
          if(opt.value)opt.textContent=t('filterRuntimeMinutes',{count:window.FrameI18n.number(Number(opt.value))});
      }
    });
  }
  window.FrameLibraryFilters={options,extraParams,hasActiveFilters,updateFacets};
  document.addEventListener('DOMContentLoaded',wire);
})();
