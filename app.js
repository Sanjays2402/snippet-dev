const $ = id => document.getElementById(id);
const DB = 'snip:v1';
const get = () => JSON.parse(localStorage.getItem(DB) || '[]');
const save = arr => localStorage.setItem(DB, JSON.stringify(arr));

let currentId = null;
let searchQuery = '';
let activeTag = null;
let dirty = false;

// ── fuzzy match
function fuzzy(q, s){
  if(!q) return 1;
  s = s.toLowerCase(); q = q.toLowerCase();
  let i=0, score=0, last=-1;
  for(const c of q){
    const idx = s.indexOf(c, i);
    if(idx < 0) return 0;
    score += (idx===last+1?2:1);
    last = idx; i = idx+1;
  }
  return score / s.length;
}

function renderList(){
  const all = get();
  const tags = new Set();
  all.forEach(s => (s.tags||[]).forEach(t=>tags.add(t)));
  // filters
  let list = all;
  if(activeTag) list = list.filter(s => (s.tags||[]).includes(activeTag));
  if(searchQuery){
    list = list.map(s=>{
      const score = Math.max(
        fuzzy(searchQuery, s.title||'') * 2,
        fuzzy(searchQuery, s.code||''),
        fuzzy(searchQuery, (s.tags||[]).join(' ')) * 1.5
      );
      return {...s, _score:score};
    }).filter(s=>s._score > 0).sort((a,b)=>b._score - a._score);
  } else {
    list.sort((a,b)=>b.updated - a.updated);
  }

  // tag pills
  const tf = $('tag-filters');
  tf.innerHTML = [...tags].slice(0,30).map(t =>
    `<button class="tag-pill ${activeTag===t?'active':''}" data-t="${escape(t)}">${escape(t)}</button>`
  ).join('');
  tf.querySelectorAll('.tag-pill').forEach(p => p.onclick = () => {
    activeTag = activeTag === p.dataset.t ? null : p.dataset.t;
    renderList();
  });

  const html = list.length ? list.map(s => `
    <div class="snippet-item ${s.id===currentId?'active':''}" data-id="${s.id}">
      <div class="title">${escape(s.title || '(untitled)')}</div>
      <div class="meta">
        <span class="lang-tag">${s.lang}</span>
        <span>${timeAgo(s.updated)}</span>
      </div>
    </div>
  `).join('') : '<div class="empty-list">No snippets.</div>';

  $('snippet-list').innerHTML = html;
  $('snippet-list').querySelectorAll('.snippet-item').forEach(el =>
    el.onclick = () => openSnippet(el.dataset.id)
  );
}

function openSnippet(id){
  if(dirty && !confirm('Unsaved changes. Discard?')) return;
  const s = get().find(x => x.id === id);
  if(!s) return;
  currentId = id;
  $('title').value = s.title || '';
  $('lang').value = s.lang || 'javascript';
  $('tags').value = (s.tags||[]).join(', ');
  $('code').value = s.code || '';
  $('meta').textContent = `Updated ${timeAgo(s.updated)} · Created ${timeAgo(s.created)}`;
  $('empty-state').classList.add('hidden');
  $('editor').classList.remove('hidden');
  preview();
  dirty = false;
  renderList();
}

function newSnippet(){
  if(dirty && !confirm('Unsaved changes. Discard?')) return;
  currentId = null;
  $('title').value = '';
  $('lang').value = 'javascript';
  $('tags').value = '';
  $('code').value = '';
  $('meta').textContent = 'New snippet';
  $('empty-state').classList.add('hidden');
  $('editor').classList.remove('hidden');
  preview();
  $('title').focus();
  dirty = false;
}

function saveSnippet(){
  const title = $('title').value.trim();
  const code = $('code').value;
  if(!title && !code){ toast('Add a title or code first'); return; }
  const tags = $('tags').value.split(',').map(x=>x.trim()).filter(Boolean);
  const now = Date.now();
  let all = get();
  if(currentId){
    const i = all.findIndex(x => x.id === currentId);
    if(i >= 0) all[i] = {...all[i], title, code, tags, lang:$('lang').value, updated:now};
  } else {
    const id = Date.now().toString(36) + Math.random().toString(36).slice(2,6);
    all.unshift({id, title, code, tags, lang:$('lang').value, created:now, updated:now});
    currentId = id;
  }
  save(all);
  dirty = false;
  $('meta').textContent = 'Saved ' + timeAgo(now);
  toast('Saved');
  renderList();
}

function deleteSnippet(){
  if(!currentId){ return newBlank(); }
  if(!confirm('Delete this snippet?')) return;
  save(get().filter(x => x.id !== currentId));
  currentId = null;
  newBlank();
  renderList();
  toast('Deleted');
}
function newBlank(){
  dirty = false;
  $('editor').classList.add('hidden');
  $('empty-state').classList.remove('hidden');
}

function preview(){
  const code = $('code').value;
  const lang = $('lang').value;
  const el = $('preview-code');
  el.className = '';
  el.textContent = code;
  try{ hljs.highlightElement(el, {language: lang}); }
  catch{ el.className = 'hljs language-' + lang; }
}

function toast(msg){
  const t=$('toast');t.textContent=msg;t.classList.add('show');
  clearTimeout(toast._t);toast._t=setTimeout(()=>t.classList.remove('show'),1500);
}

function timeAgo(t){
  if(!t) return '—';
  const d=(Date.now()-t)/1000;
  if(d<60)return 'just now';
  if(d<3600)return Math.floor(d/60)+'m ago';
  if(d<86400)return Math.floor(d/3600)+'h ago';
  if(d<2592000)return Math.floor(d/86400)+'d ago';
  return new Date(t).toLocaleDateString();
}
function escape(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}

// ── events
$('new-btn').onclick = newSnippet;
$('save-btn').onclick = saveSnippet;
$('del-btn').onclick = deleteSnippet;
$('search').oninput = e => { searchQuery = e.target.value.trim(); renderList(); };
$('code').addEventListener('input', () => { dirty = true; preview(); });
$('title').addEventListener('input', () => dirty = true);
$('tags').addEventListener('input', () => dirty = true);
$('lang').addEventListener('change', () => { dirty = true; preview(); });
$('copy-btn').onclick = async () => {
  try{ await navigator.clipboard.writeText($('code').value); toast('Copied'); }catch{}
};

// Tab key in textarea inserts 2 spaces
$('code').addEventListener('keydown', e => {
  if(e.key === 'Tab'){
    e.preventDefault();
    const t = e.target; const s = t.selectionStart, en = t.selectionEnd;
    t.value = t.value.slice(0,s) + '  ' + t.value.slice(en);
    t.selectionStart = t.selectionEnd = s + 2;
    dirty = true; preview();
  }
});

// Shortcuts
document.addEventListener('keydown', e => {
  const mod = e.metaKey || e.ctrlKey;
  if(mod && e.key === 'k'){ e.preventDefault(); $('search').focus(); $('search').select(); }
  if(mod && e.key === 'n'){ e.preventDefault(); newSnippet(); }
  if(mod && e.key === 's'){ e.preventDefault(); if(!$('editor').classList.contains('hidden')) saveSnippet(); }
});

// seed on the first visit only, so a library the user emptied stays empty
if(localStorage.getItem(DB) === null){
  save([{
    id:'seed1', title:'Debounce', lang:'javascript',
    tags:['utility','performance'],
    code:`function debounce(fn, ms = 300) {\n  let t;\n  return (...args) => {\n    clearTimeout(t);\n    t = setTimeout(() => fn(...args), ms);\n  };\n}`,
    created:Date.now()-86400000, updated:Date.now()-86400000
  },{
    id:'seed2', title:'UUID v4 (no dependencies)', lang:'javascript',
    tags:['utility','id'],
    code:`const uuid = () =>\n  ([1e7]+-1e3+-4e3+-8e3+-1e11).replace(/[018]/g, c =>\n    (c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c/4).toString(16)\n  );`,
    created:Date.now()-3600000, updated:Date.now()-3600000
  }]);
}

renderList();
