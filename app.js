/* 课堂演示：规则驱动生成；不请求外部 AI 服务。 */
(() => {
  'use strict';
  const catalog = window.CATALOG;
  if (!catalog) { document.body.textContent = '资料加载失败，请检查 data/catalog.js 是否与 index.html 位于同一项目目录。'; return; }
  const $ = id => document.getElementById(id);
  const motifs = catalog.motifs, products = catalog.products, tasks = catalog.tasks;
  const KEY = 'shanjian-proposals-v1';
  const state = { proposals: [], current: null, selectedId: null, server: location.protocol.startsWith('http') && ['localhost', '127.0.0.1'].includes(location.hostname) };
  const motifById = id => motifs.find(x => x.id === id);
  const productById = id => products.find(x => x.id === id);
  const escapeHTML = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const stamp = () => new Date().toLocaleString('zh-CN', { hour12: false });
  let toastTimer;
  function toast(message) { const el = $('toast'); el.textContent = message; el.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 3000); }

  function fillSelect(select, rows, makeLabel) {
    select.replaceChildren(...rows.map(row => { const opt = document.createElement('option'); opt.value = row.id; opt.textContent = makeLabel(row); return opt; }));
  }
  function syncMotifFilter() {
    const search = $('motif-search').value.trim().toLowerCase();
    const old = $('motif-select').value;
    const found = motifs.filter(m => [m.id,m.name,m.series,m.features].join(' ').toLowerCase().includes(search));
    fillSelect($('motif-select'), found, m => `${m.id} · ${m.name} / ${m.series}`);
    if (found.some(x => x.id === old)) $('motif-select').value = old;
    $('generate').disabled = !found.length;
    updateFacts();
  }
  function updateFacts() {
    const m = motifById($('motif-select').value), p = productById($('product-select').value);
    if (m) { $('motif-image').src = m.image; $('motif-image').alt = `${m.id} ${m.name}，${m.features}`; $('motif-caption').textContent = `${m.id} ${m.name}｜${m.features}`; }
    else { $('motif-image').removeAttribute('src'); $('motif-caption').textContent = '无匹配纹样，请修改筛选条件'; }
    if (p) $('product-facts').innerHTML = `<p><strong>材质</strong> ${escapeHTML(p.material)} · <strong>印区</strong> ${escapeHTML(p.printArea)}</p><p><strong>色数上限</strong> ${p.maxColors} 色 · <strong>留白</strong> ${escapeHTML(p.margin)}</p>`;
    const warning = p && Number($('color-count').value) > p.maxColors ? `${p.name}最多允许 ${p.maxColors} 色，请调低色数后再生成。` : '';
    $('validation').hidden = !warning; $('validation').textContent = warning;
  }

  const layouts = {
    U01: { placement:'杯身中央横向展开；双端各预留 12 mm 杯柄避让区', adapt:'保留主体轮廓和左右呼应关系，细密枝叶缩为次要细节', print:'先核杯身展开图与杯柄方向；不得跨入两端留白区' },
    U02: { placement:'正面居中放大主体；上口与袋边留空，底布作为画面留白', adapt:'放大核心图形，删减外围小纹与过细线条，形成单色清晰轮廓', print:'单色试印；关注布纹吸墨后细线、尾羽的可辨度' },
    U03: { placement:'沿书签长轴纵向排布；孔中心距顶 9 mm，孔周至少 5 mm 无图', adapt:'抽取有辨识度的纵向局部或上下串联，不强行压缩整幅方形纹样', print:'避开冲孔压痕；窄边文字与细线需试印确认' },
    U04: { placement:'图形围绕中心收拢，四周各留 3 mm 净边', adapt:'保留中心几何节奏，简化四角分支，保证边界不挤', print:'核准中心定位；木纹和切边可能影响细部' },
    U05: { placement:'封面下半段布图，靠装订侧留 10 mm', adapt:'抽取层次清楚的主景，封面上部留出题名呼吸空间', print:'校对装订线、折页方向和棉纸吸墨表现' },
    U06: { placement:'沿纸张左右边做可拼接的连续纹带', adapt:'以重复单元连接左右边界，避免接缝处截断主图形', print:'单色印刷；先验证左右拼接、重复节距与缩小后层次' }
  };
  const seriesAdvice = {
    '花鸟草木':'优先辨识鸟、鱼、花、叶等可见主形，保留疏密与中心空隙',
    '几何秩序':'保留转角、对称或重复单元，控制线条的最小可印宽度',
    '山水聚落':'保留山线、桥、屋或田埂的前后层次，减少小面积杂线',
    '连续纹带':'核验重复单元、节奏和拼接位置，避免边缘出现半个主形'
  };
  function makeName(m,p) {
    const tail = { U01:'随行杯',U02:'随行布袋',U03:'随读书签',U04:'方寸杯垫',U05:'手记本',U06:'礼物包装纸' }[p.id];
    return `${m.name} · ${tail}`;
  }
  function makeTagline(m,p) {
    const phrases = { U01:'把一段纹样，带进每天的热饮时刻。', U02:'把喜欢的纹样，装进出门的日常。', U03:'一枚小小纹样，陪你读到下一页。', U04:'留一方好景，给桌上的片刻停留。', U05:'把途中的灵感，慢慢写成故事。', U06:'用有节奏的纹样，包裹一份心意。' };
    return `${m.name}｜${phrases[p.id]}`;
  }
  function makeProposal() {
    const m = motifById($('motif-select').value), p = productById($('product-select').value);
    const count = Number($('color-count').value);
    if (!m || !p) { toast('请先选择纹样和产品'); return null; }
    if (count > p.maxColors) { updateFacts(); toast('色数超过该产品的上限'); return null; }
    const layout = layouts[p.id];
    const mood = $('mood-input').value.trim().slice(0,18) || '清爽';
    const task = tasks.find(x => x.motifId === m.id && x.productId === p.id);
    const isCup = m.id === 'M01' && p.id === 'U01', isTote = m.id === 'M01' && p.id === 'U02';
    const colors = count === 1 ? '单色靛蓝；产品本色作为留白（不作为额外印色）' : '主色靛蓝、辅色暖白；实际印色与底材呈色须打样确认';
    let source = [`创作纹样索引：${m.id}`, `产品印区简表：${p.id}`];
    if (task) source.push(`买手提案单：${task.id}`);
    if (isCup) source.push('ADD01：杯身打样报价摘录');
    if (isTote) source.push('WX02 / ADD02：布袋打样改版');
    const pending = [
      '纸面示意不能代替实物试印：核对细线、最小线宽、套色与材质呈色。',
      '传统出处、民族归属、传承人及商业授权无可核证明；对外使用前另行核实。'
    ];
    if (p.id === 'U03') pending.unshift('请以实物核对孔中心距顶 9 mm、孔周 5 mm 的安全范围。');
    if (p.id === 'U06') pending.unshift('请拼接实样，检查左右接缝和重复节距。');
    if (isCup) pending.unshift('首轮课堂模拟打样 12 只：单只白杯 18 元，双色打样固定费 96 元，合计 312 元（不含运费）；需核实报价时效。', '请缩至实物尺寸复核双鸟尾部识别度与杯柄避让。');
    if (isTote) pending.unshift('首轮课堂模拟打样 10 只：单只空白袋 12 元，单色打样固定费 45 元，合计 165 元（不含运费）；需核实报价时效。', '同一双鸟主题改用单色并重构袋面，不能照搬杯身展开图。');
    const prompt = `一张${p.name}的文创产品展示图，${p.material}材质，${m.id}“${m.name}”教学创作纹样（可见特征：${m.features}），${mood}气质。${layout.placement}；${layout.adapt}。印区 ${p.printArea}，${colors}，遵守${p.margin}。画面主体清晰、真实产品比例、柔和自然光、干净背景；准确显示图案在产品上的位置。不得出现文化出处、传承人、授权或认证文字；这是视觉概念图，非印刷文件。`;
    return {
      id: `P${Date.now()}-${Math.random().toString(36).slice(2,7)}`, createdAt: stamp(), taskId: task?.id || '',
      motifId:m.id,motifName:m.name,series:m.series,features:m.features,motifImage:m.image,
      productId:p.id,productName:p.name,material:p.material,printArea:p.printArea,maxColors:p.maxColors,
      margin:p.margin,audience:p.audience,mockup:p.mockup,mood,colorCount:count,colors,
      title:makeName(m,p),tagline:makeTagline(m,p),placement:layout.placement,
      adaptation:layout.adapt,printing:layout.print,
      reason:`${m.id}“${m.name}”的可见特征是${m.features}。面向${p.audience}，将画面处理为${mood}的日常用品：${seriesAdvice[m.series]}；用于${p.name}时，${layout.adapt}。${layout.placement}，确保游客能看清主体、跟单能据编号回到源图。`,
      prompt,pending,source
    };
  }
  function detail(key,value) { return `<div class="detail"><b>${escapeHTML(key)}</b><span>${escapeHTML(value)}</span></div>`; }
  function renderVisual(o) {
    const shape = {U01:'mug',U02:'tote',U03:'bookmark',U04:'coaster',U05:'notebook',U06:'wrap'}[o.productId] || 'mug';
    const style = o.productId === 'U06' ? 'repeat' : o.productId === 'U01' && o.series === '连续纹带' ? 'pattern-band' : '';
    const img = `<img src="${escapeHTML(o.motifImage)}" alt="" aria-hidden="true">`;
    $('product-stage').innerHTML = `<div class="shape ${shape}"><div class="printed ${style} ${o.colorCount===1?'mono':''}">${o.productId==='U06'?img+img:img}</div></div><span class="stage-badge">${escapeHTML(o.motifId)} · ${o.colorCount} 色示意</span>`;
    $('product-stage').setAttribute('aria-label', `${o.productName}构图示意，${o.motifName}，${o.placement}`);
  }
  function renderResult(o) {
    state.current = o; $('result-empty').hidden = true; $('result-content').hidden = false;
    $('result-code').textContent = [o.taskId,o.motifId,o.productId].filter(Boolean).join(' / ');
    $('result-name').textContent = o.title; $('result-tagline').textContent = o.tagline;
    $('mockup-image').src = o.mockup; $('mockup-image').alt = `${o.productName}载体参考样机，与本方案图案不一定一致`;
    renderVisual(o);
    $('detail-grid').innerHTML = [detail('可见特征',o.features),detail('产品与人群',`${o.productName} · ${o.audience}`),detail('印刷约束',`${o.material} · ${o.printArea} · 最多 ${o.maxColors} 色`),detail('主辅色',o.colors),detail('版面位置',o.placement),detail('留白与打样',`${o.margin}；${o.printing}`),detail('图案来源',o.source.join(' / '))].join('');
    $('reason').textContent = o.reason; $('image-prompt').textContent = o.prompt;
    $('pending-list').innerHTML = o.pending.map(x => `<li>${escapeHTML(x)}</li>`).join('');
  }
  function proposalText(o) {
    return [`产品提案｜${o.title}`,`编号：${o.motifId} / ${o.productId}${o.taskId?' / '+o.taskId:''}`,`纹样：${o.motifName}（${o.features}）`,`产品与人群：${o.productName} / ${o.audience}`,`材质与印区：${o.material} / ${o.printArea}`,`印刷约束：最多 ${o.maxColors} 色；${o.margin}`,`本次色彩：${o.colors}`,`版面位置：${o.placement}`,`构图调整：${o.adaptation}`,`设计理由：${o.reason}`,`产品名：${o.title}`,`包装短句：${o.tagline}`,`产品图提示词：${o.prompt}`,`待核事项：\n${o.pending.map((x,i)=>`${i+1}. ${x}`).join('\n')}`,`资料依据：${o.source.join('；')}`].join('\n\n');
  }
  async function copy(text) {
    try { await navigator.clipboard.writeText(text); toast('已复制到剪贴板'); }
    catch { const a=document.createElement('textarea'); a.value=text; a.style.position='fixed'; a.style.opacity='0'; document.body.append(a); a.select(); const ok=document.execCommand('copy'); a.remove(); toast(ok?'已复制到剪贴板':'复制失败，请使用下载 TXT'); }
  }
  function download(filename, content, type) {
    const url=URL.createObjectURL(new Blob([content],{type})), a=document.createElement('a'); a.href=url; a.download=filename; document.body.append(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  function renderCompare() {
    const list=$('compare-list');
    if (!state.proposals.length) {list.innerHTML='<div class="compare-placeholder">尚未保存方案。生成后可保存杯、袋和书签三版进行对比。</div>'; $('compare-detail').replaceChildren();return;}
    list.innerHTML=state.proposals.map(o=>`<div class="compare-card ${o.id===state.selectedId?'active':''}"><button type="button" class="open" data-open="${escapeHTML(o.id)}"><strong>${escapeHTML(o.motifId)} · ${escapeHTML(o.productName)}</strong><small>${escapeHTML(o.colorCount)} 色 · ${escapeHTML(o.createdAt)}</small></button><button class="remove" type="button" data-remove="${escapeHTML(o.id)}" aria-label="删除${escapeHTML(o.title)}">×</button></div>`).join('');
    const selected=state.proposals.find(x=>x.id===state.selectedId) || state.proposals.at(-1);state.selectedId=selected.id;
    $('compare-detail').innerHTML=`<h3>当前对比版本</h3><table><tr><th>纹样</th><td>${escapeHTML(selected.motifId)} ${escapeHTML(selected.motifName)}</td></tr><tr><th>载体</th><td>${escapeHTML(selected.productName)}</td></tr><tr><th>色数</th><td>${selected.colorCount} 色</td></tr><tr><th>构图</th><td>${escapeHTML(selected.placement)}</td></tr><tr><th>调整</th><td>${escapeHTML(selected.adaptation)}</td></tr></table><button type="button" class="minor" data-load="${escapeHTML(selected.id)}" style="margin-top:9px">打开此版本</button>`;
  }
  async function persist() {
    if (state.server) {
      try { const r=await fetch('/api/proposals',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(state.proposals)}); if(!r.ok)throw Error(`HTTP ${r.status}`);return; }
      catch(e){ toast('写入本地 JSON 失败，请确认服务运行；当前仍可导出备份');throw e; }
    }
    try { localStorage.setItem(KEY,JSON.stringify(state.proposals)); }
    catch(e) { toast('浏览器存储不可用，请导出 JSON 备份');throw e; }
  }
  async function loadStore() {
    if(state.server) try { const r=await fetch('/api/proposals'); if(!r.ok)throw Error(`HTTP ${r.status}`);state.proposals=await r.json();$('storage-status').textContent='本地服务 · JSON 文件已连接';renderCompare();return; }
    catch {state.server=false;toast('本地服务不可用，改用当前浏览器存储');}
    try {state.proposals=JSON.parse(localStorage.getItem(KEY)||'[]');if(!Array.isArray(state.proposals))state.proposals=[];}catch{state.proposals=[];}
    $('storage-status').textContent='直接预览 · 当前浏览器保存';renderCompare();
  }
  function setTask(id) {
    const task=tasks.find(t=>t.id===id);if(!task)return;
    $('motif-search').value='';syncMotifFilter();$('motif-select').value=task.motifId;$('product-select').value=task.productId;
    $('color-count').value=productById(task.productId).maxColors;$('mood-input').value=task.mood;updateFacts();
  }
  function init() {
    fillSelect($('task-select'),tasks,t=>`${t.id} · ${t.motifId} × ${t.productId} · ${t.mood}`);
    $('task-select').insertAdjacentHTML('afterbegin','<option value="">自定义组合</option>');$('task-select').value='';
    fillSelect($('motif-select'),motifs,m=>`${m.id} · ${m.name} / ${m.series}`);
    fillSelect($('product-select'),products,p=>`${p.id} · ${p.name} / ${p.printArea}`);
    $('motif-select').value='M01';$('product-select').value='U01';$('color-count').value='2';updateFacts();loadStore();
    $('task-select').addEventListener('change',e=>setTask(e.target.value));
    $('motif-search').addEventListener('input',syncMotifFilter);
    $('motif-select').addEventListener('change',()=>{ $('task-select').value='';updateFacts(); });
    $('product-select').addEventListener('change',()=>{ $('task-select').value='';updateFacts(); });
    $('color-count').addEventListener('change',updateFacts);
    $('generate').addEventListener('click',()=>{const o=makeProposal();if(o){renderResult(o);toast('提案已生成；请核对右侧待核事项');}});
    $('copy-prompt').addEventListener('click',()=>state.current&&copy(state.current.prompt));
    $('copy-proposal').addEventListener('click',()=>state.current&&copy(proposalText(state.current)));
    $('download-txt').addEventListener('click',()=>state.current&&download(`${state.current.motifId}_${state.current.productId}_提案.txt`,proposalText(state.current),'text/plain;charset=utf-8'));
    $('save-proposal').addEventListener('click',async()=>{if(!state.current)return;const before=[...state.proposals];state.proposals.push({...state.current});state.selectedId=state.current.id;try{await persist();renderCompare();toast('已保存到对比区');}catch{state.proposals=before;renderCompare();}});
    $('compare-list').addEventListener('click',async e=>{
      const remove=e.target.closest('[data-remove]'),open=e.target.closest('[data-open]');
      if(remove){const id=remove.dataset.remove,before=[...state.proposals];state.proposals=state.proposals.filter(x=>x.id!==id);if(state.selectedId===id)state.selectedId=null;try{await persist();renderCompare();toast('已删除版本');}catch{state.proposals=before;renderCompare();}}
      else if(open){state.selectedId=open.dataset.open;renderCompare();}
    });
    $('compare-detail').addEventListener('click',e=>{const btn=e.target.closest('[data-load]');if(btn){const o=state.proposals.find(x=>x.id===btn.dataset.load);if(o){renderResult(o);toast('已打开保存的版本');}}});
    $('export-data').addEventListener('click',()=>download('山涧纹样_提案备份.json',JSON.stringify({schemaVersion:1,exportedAt:new Date().toISOString(),proposals:state.proposals},null,2),'application/json;charset=utf-8'));
    $('import-data').addEventListener('change',async e=>{const f=e.target.files?.[0];if(!f)return;try{if(f.size>2_000_000)throw Error('文件超过 2 MB');const data=JSON.parse(await f.text());if(data.schemaVersion!==1||!Array.isArray(data.proposals)||data.proposals.length>200||!data.proposals.every(o=>typeof o.id==='string'&&typeof o.motifId==='string'&&typeof o.productId==='string'&&typeof o.prompt==='string'))throw Error('备份格式不正确');const before=[...state.proposals];state.proposals=data.proposals;try{await persist();state.selectedId=null;renderCompare();toast(`已导入 ${state.proposals.length} 份提案`);}catch{state.proposals=before;renderCompare();}}catch(err){toast(`导入失败：${err.message}`);}finally{e.target.value='';}});
    $('clear-data').addEventListener('click',async()=>{if(!state.proposals.length)return;if(!confirm('确定清空全部已保存提案？建议先导出 JSON 备份。'))return;const before=[...state.proposals];state.proposals=[];state.selectedId=null;try{await persist();renderCompare();toast('已清空保存的提案');}catch{state.proposals=before;renderCompare();}});
  }
  init();
})();
