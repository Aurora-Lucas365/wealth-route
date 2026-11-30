(() => {
  'use strict';
  const C=Core, $=id=>document.getElementById(id), fmt=C.money;
  const labels={cash:'现金',bank:'银行卡',wallet:'电子钱包',credit:'信用卡',investment:'理财资产',crypto:'加密资产'};
  const pages={home:['◈','总览'],ledger:['≡','收支'],statements:['⇄','账单分析'],accounts:['▤','财富地图'],goals:['◎','储蓄目标'],projects:['↗','赚钱复盘'],data:['▣','数据工具']};
  const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
  const short=(value,n)=>String(value).length>n?String(value).slice(0,n-1)+'…':value;
  const button=(action,label,kind='quiet',id='')=>`<button type="button" class="${kind}" data-action="${action}" ${id?`data-id="${escape(id)}"`:''}>${label}</button>`;
  const opt=(value,label,selected)=>`<option value="${escape(value)}" ${String(value)===String(selected)?'selected':''}>${escape(label)}</option>`;
  const empty=content=>`<div class="empty">${content}</div>`;
  const panel=(title,desc,body,actions='')=>`<section class="panel"><div class="section-head"><div><h2>${title}</h2>${desc?`<p>${desc}</p>`:''}</div>${actions}</div>${body}</section>`;
  const metric=(title,value,desc,accent=false)=>`<div class="metric ${accent?'highlight':''}"><small>${title}</small><strong>${value}</strong><small>${desc}</small></div>`;
  const row=(l,r)=>`<div class="row">${l}${r}</div>`;
  const field=(label,name,value='',attrs='',wide=false)=>`<label ${wide?'class="wide"':''}>${label}<input name="${name}" value="${escape(value)}" ${attrs}></label>`;
  const yuan=n=>n==null?'':(n/100).toFixed(2);
  const mfield=(label,name,value='',attrs='min="0" required')=>field(label,name,value,`type="number" step="0.01" ${attrs}`);
  const select=(label,name,options,selected,attrs='')=>`<label>${label}<select name="${name}" ${attrs}>${options.map(([v,k])=>opt(v,k,selected)).join('')}</select></label>`;
  const note=(label,name,value)=>`<label class="wide">${label}<textarea name="${name}" maxlength="500">${escape(value)}</textarea></label>`;
  const storageKey=privateProfile?'wealth-route-v1.0-private':'wealth-route-v1.0-main';
  let main=privateProfile&&C.validate(privateProfile)?structuredClone(privateProfile):C.empty(), demo=C.demo(), storageOkay=true, loadError=false;
  try {
    const stored=localStorage.getItem(storageKey);
    if (stored) { const parsed=JSON.parse(stored); if (C.validate(parsed)) main=parsed; else loadError=true; }
    if(!loadError) {
      const upgraded=C.upgradeProfile(main,privateProfile);
      const balanceUpdated=C.applyBalanceUpdate(main,privateProfile);
      const incomeUpdated=C.applyIncomeUpdate(main,privateProfile);
      const categoriesUpdated=C.migrateCategories(main);
      if(upgraded||balanceUpdated||incomeUpdated||categoriesUpdated)localStorage.setItem(storageKey,JSON.stringify(main));
    }
  } catch { storageOkay=false; loadError=true; }
  C.migrateCategories(demo);
  const edition=privateProfile?'我的私有账本':preloadedStatement?'历史账单分析':'通用版';
  document.title=`财富路线 · ${edition}`;
  let demoMode=!privateProfile&&!main.accounts.length&&!main.goals.length&&!main.notes?.length, page='home', anchor=C.date(), span='month', query='', filter='', toastTimer, importState;
  let statementBatch=null, statementPeriod='all', statementAnchor=C.date(), statementType='';
  let stagedFiles=[];
  let nativeDraft=null, detailReview=false;
  const db=()=>demoMode?demo:main;
  const accountName=id=>db().accounts.find(a=>a.id===id)?.name||'未知账户';
  const accountOptions=()=>db().accounts.filter(a=>a.currency!=='USD').map(a=>[a.id,a.name]);
  const accountMoney=(a,n)=>a.currency==='USD'?`US$${(n/100).toFixed(2)}`:fmt(n);
  function save() {
    if (demoMode) return false;
    try { localStorage.setItem(storageKey,JSON.stringify(main)); storageOkay=true;return true; }
    catch { storageOkay=false; toast('浏览器未能保存本次修改，请先导出完整备份。'); }
    return false;
  }
  function toast(message) {
    clearTimeout(toastTimer);
    $('toast').textContent=message; $('toast').hidden=false;
    toastTimer=setTimeout(()=>$('toast').hidden=true,4500);
  }
  function close() { $('dialog').close(); $('dialogBody').innerHTML=''; }
  function dialog(title,html) {
    $('dialogBody').innerHTML=`<div class="row dialog-head"><h2 id="dialogTitle">${title}</h2>${button('close','关闭','plain')}</div>${html}`;
    if (!$('dialog').open) $('dialog').showModal();
  }
  function form(title,html,onSubmit,label='保存') {
    dialog(title,`<form id="activeForm"><div class="fields">${html}</div><div class="message" id="formError" role="alert"></div><div class="form-actions">${button('close','取消')}<button class="primary">${label}</button></div></form>`);
    $('activeForm').onsubmit=async e=>{
      e.preventDefault();
      try { await onSubmit(Object.fromEntries(new FormData(e.currentTarget))); }
      catch (err) { if ($('formError')) $('formError').textContent=err.message; }
    };
  }
  function cash(data=db()) {
    const b=C.balances(data);
    const accounts=data.accounts.filter(a=>!a.clearing);
    const known=accounts.filter(a=>!a.unverified||(a.snapshot&&a.snapshot.date<=C.date()));
    const yuanAccounts=known.filter(a=>a.currency!=='USD');
    const usd=known.filter(a=>a.currency==='USD').reduce((sum,a)=>sum+b[a.id],0);
    const assets=yuanAccounts.reduce((sum,a)=>sum+Math.max(0,b[a.id]),0);
    const debt=yuanAccounts.reduce((sum,a)=>sum+Math.max(0,-b[a.id]),0);
    const liquid=yuanAccounts.filter(a=>!['credit','investment','crypto'].includes(a.kind)).reduce((sum,a)=>sum+b[a.id],0);
    const earmarked=data.goals.reduce((sum,g)=>sum+g.saved,0);
    return {b,assets,debt,liquid,earmarked,available:liquid-earmarked,net:assets-debt,partial:known.length!==accounts.length,count:known.length,total:accounts.length,known,yuanAccounts,usd};
  }
  const scoped=()=>{
    const [from,to]=C.period(anchor,span);
    return db().entries.filter(e=>e.date>=from&&e.date<=to);
  };
  const modeNames={day:'日',week:'周',month:'月',quarter:'季度',year:'年'};
  function dateControls() {
    const [from,to]=C.period(anchor,span);
    return `<div class="row period"><span class="hint">${from}${to===from?'':` 至 ${to}`}</span><div class="tools"><label><select id="span" aria-label="统计周期">${Object.entries(modeNames).map(([k,v])=>opt(k,v,span)).join('')}</select></label><label><input type="date" id="anchor" aria-label="统计日期" value="${anchor}"></label></div></div>`;
  }
  function computedPeriod(entries) {
    const report=C.report(entries), scopes=C.spendingScopes(entries);
    return {...report,scopes,earnedNet:report.earned-scopes.work,unknownIn:entries.filter(e=>e.type==='otherIn'&&e.category!=='个人往来退款').reduce((s,e)=>s+e.amount,0)};
  }
  function overviewMetrics(r) {
    return `<div class="grid metrics">${metric('总收入',fmt(r.income),`含家庭支持 ${fmt(r.family)} · 已确认口径`)}${metric('总支出',fmt(r.expense),`已扣消费退款 ${fmt(r.refunds)}`)}${metric('收支净变化',fmt(r.remaining),'总收入 − 总支出',true)}${metric('自主到账扣项目成本',fmt(r.earnedNet),`另有来源待确认入账 ${fmt(r.unknownIn)}`)}</div>`;
  }
  const colors=['#377d66','#61977d','#8abb9d','#91ad7e','#cb9b6d','#8da1ae','#aa9cbe'];
  function sankey(r) {
    if (!r.income&&!r.gross&&!r.refunds) return empty('本期还没有收支。导入账单或记一笔后会出现资金流向。');
    const reduce=(rows,max)=>rows.length<=max?rows:[...rows.slice(0,max-1),['其余分类',rows.slice(max-1).reduce((s,a)=>s+a[1],0)]];
    const left=reduce(r.bySource,5), right=reduce(r.byCategory,5);
    if(r.refunds) left.push(['收到退款',r.refunds]);
    if(r.remaining<0) left.push(['已确认收入未覆盖',-r.remaining]);
    if(r.remaining>0) right.push(['本期结余',r.remaining]);
    const total=left.reduce((s,a)=>s+a[1],0);
    const scale=140/total, centerY=47;
    const node=(x,y,h,color)=>`<rect x="${x}" y="${y}" width="10" height="${h}" rx="3" fill="${color}"/>`;
    const curve=(x,y,x2,y2,h,color)=>`<path d="M${x},${y} C${x+(x2-x)/2},${y} ${x+(x2-x)/2},${y2} ${x2},${y2} L${x2},${y2+h} C${x+(x2-x)/2},${y2+h} ${x+(x2-x)/2},${y+h} ${x},${y+h} Z" fill="${color}" opacity=".34"/>`;
    const group=(list,isRight)=>{
      let y=centerY-(list.length-1)*4, cy=centerY;
      return list.map(([name,val],i)=>{
        const h=val*scale, c=name==='已确认收入未覆盖'?'#bd8057':colors[i%colors.length], label=escape(short(name,10));
        const x=isRight?499:125, tx=isRight?517:117, align=isRight?'start':'end';
        const path=isRight?curve(320,cy,x,y,h,c):curve(x+10,y,310,cy,h,c);
        const textY=y+h/2+4;
        const linkName= name==='本期结余'||name==='已确认收入未覆盖'||name==='其余分类' ? '' : ` data-flow="${escape(name)}" data-flow-type="${isRight?'expense':name==='收到退款'?'refund':'income'}" tabindex="0" role="button" style="cursor:pointer"`;
        const out=`<g${linkName}><title>${escape(name)} ${fmt(val)}</title>${path}${node(x,y,Math.max(h,2),c)}<text x="${tx}" y="${textY}" text-anchor="${align}" fill="#436254" font-size="11">${label}</text></g>`;
        y+=h+8; cy+=h; return out;
      }).join('');
    };
    return `<div class="chart-scroll"><svg viewBox="0 0 640 224" role="img" aria-label="本期收入、退款、支出与结余流向">${group(left,false)}${group(right,true)}${node(310,centerY,140,'#28604f')}<text x="315" y="28" text-anchor="middle" fill="#426658" font-size="12">本期资金</text></svg></div><div class="legend"><span>收入 ${fmt(r.income)}</span><span>支出 ${fmt(r.gross)}</span><span>${r.remaining<0?'缺口':'结余'} ${fmt(Math.abs(r.remaining))}</span></div>`;
  }
  function trend() {
    const history=C.monthlyHistory(db(),anchor);
    const totals=history.reduce((r,m)=>({income:r.income+m.income,expense:r.expense+m.expense,remaining:r.remaining+m.remaining,pending:r.pending+m.pendingIn}),{income:0,expense:0,remaining:0,pending:0});
    const keys=[['income','#377d66','总收入（含家庭支持）'],['expense','#c18b59','总支出（已扣退款）'],['remaining','#5687b0','收支净变化']];
    const numbers=history.filter(h=>h.count).flatMap(h=>keys.map(([k])=>h[k]));
    const min=Math.min(0,...numbers), max=Math.max(100,...numbers), pad=(max-min)*.1;
    const low=min<0?min-pad:0, high=max+pad, y=n=>22+188*(high-n)/(high-low), x=i=>100+86*i;
    const grid=[low,low+(high-low)/2,high].map(n=>`<line x1="58" x2="577" y1="${y(n)}" y2="${y(n)}" stroke="#e4ece6"/><text x="52" y="${y(n)+4}" text-anchor="end" font-size="11" fill="#64766d">${fmt(Math.round(n),0)}</text>`).join('');
    const bars=history.map((h,i)=>!h.count?`<text x="${x(i)}" y="118" text-anchor="middle" font-size="11" fill="#94a199">无已录入流水</text>`:keys.slice(0,2).map(([k,c,label],j)=>`<rect x="${x(i)-24+j*25}" y="${Math.min(y(h[k]),y(0))}" width="20" height="${Math.max(1,Math.abs(y(h[k])-y(0)))}" rx="3" fill="${c}"><title>${h.key} ${label} ${fmt(h[k])}</title></rect>`).join('')).join('');
    const line=history.map((h,i)=>h.count?`${i&&history[i-1].count?'L':'M'}${x(i)},${y(h.remaining)}`:'').join(' ');
    const dots=history.map((h,i)=>h.count?`<circle cx="${x(i)}" cy="${y(h.remaining)}" r="4" fill="#5687b0" stroke="white" stroke-width="1.5"><title>${h.key} 收支净变化 ${fmt(h.remaining)}</title></circle>`:'').join('');
    const rows=history.map(h=>`<tr><td>${button('trend-month',h.key,'plain',h.key)}${h.count&&h.partial?'<br><small>部分账单</small>':''}</td>${['income','expense','remaining'].map(k=>`<td class="num ${k==='remaining'?(h[k]<0?'negative':'positive'):''}">${h.count?fmt(h[k]):'—'}</td>`).join('')}</tr>`).join('');
    const pending=totals.pending?`<div class="safe-notice">这六个月另有 ${fmt(totals.pending)} 入账来源待确认，暂未计入收入和净变化。${button('income-review','核对收入','plain')}</div>`:'';
    return `<div class="trend-summary"><span>六个月已录入合计</span><span>收入 <strong>${fmt(totals.income)}</strong></span><span>支出 <strong>${fmt(totals.expense)}</strong></span><span class="${totals.remaining<0?'negative':'positive'}">净变化 <strong>${fmt(totals.remaining)}</strong></span></div><div class="trend-layout"><div><div class="chart-scroll trend-chart"><svg viewBox="0 0 600 245" role="img" aria-label="最近六个月：总收入、总支出与收支净变化">${grid}<line x1="58" x2="577" y1="${y(0)}" y2="${y(0)}" stroke="#9fafb8"/>${bars}<path d="${line}" fill="none" stroke="#5687b0" stroke-width="2.5"/>${dots}${history.map((h,i)=>`<text x="${x(i)}" y="235" text-anchor="middle" font-size="12" fill="#64766d">${h.key}</text>`).join('')}</svg></div><div class="legend">${keys.map(([,c,t])=>`<span><i style="background:${c}"></i>${t}</span>`).join('')}</div></div><div class="tablewrap"><table class="trend-table"><caption class="visually-hidden">最近六个月收支明细</caption><thead><tr><th>月份</th><th>总收入</th><th>总支出</th><th>净变化</th></tr></thead><tbody>${rows}</tbody></table></div></div>${pending}<p class="hint trend-help">收入包含自主收入、家庭支持和其他已确认收入；转账、提现和信用卡还款不计入收支。净变化 = 收入 − 支出，表示收支带来的资金变化，完整净资产仍需结合账户余额核对。空白月份代表未录入流水；点击月份可查看当月。</p>`;
  }
  function goalCard(g,edit=true) {
    const rate=g.target?Math.min(100,Math.round(g.saved/g.target*100)):0;
    const checkpoints=[25,50,75,100];
    const progress=g.target?`<div class="track" role="progressbar" aria-label="${escape(g.name)}" aria-valuenow="${rate}"><i style="width:${rate}%"></i></div><div class="checkpoints">${checkpoints.map(n=>`<span class="${n<=rate?'done':''}">${n<=rate?'✓ ':''}${n}%</span>`).join('')}</div><small>${g.saved>=g.target?'已达成':`还差 ${fmt(g.target-g.saved,0)} · ${rate}%`}</small>`:'<small>金额待定</small>';
    return `<div class="item goal-item">${row(`<div><h3>${escape(g.name)}</h3><small>${g.due?`目标日期 ${g.due}`:'日期待定'}</small></div>`,`<div class="tools"><strong>${fmt(g.saved,0)}${g.target?` / ${fmt(g.target,0)}`:''}</strong>${edit?button('goal','编辑','plain',g.id):''}</div>`)}${progress}${g.note?`<p class="hint">${escape(g.note)}</p>`:''}</div>`;
  }
  function home() {
    const entries=scoped(), r=computedPeriod(entries), {budget}=db(), [from,to]=C.period(anchor,span);
    const coverage=db().historyCoverage;
    const incomplete=coverage&&(from<coverage.from||to>coverage.to);
    const summary=span==='month'&&budget?`月生活预算 ${fmt(budget)} · 已归入生活 ${fmt(r.scopes.life)} · 用途待核对的净支出 ${fmt(r.scopes.unknown)}`:'可切换季度、月份、周或日查看收支。';
    const items=new Map();
    for(const e of entries.filter(e=>e.type==='expense')) {
      const label=[e.category,e.subcategory].filter(Boolean).join(' / ');
      items.set(label,(items.get(label)||0)+e.amount);
    }
    const breakdown=[...items].sort((a,b)=>b[1]-a[1]).map(([label,total])=>`<tr><td>${escape(label)}</td><td class="num">${fmt(total)}</td></tr>`).join('');
    const scopeLabels={life:'日常生活',work:'项目成本',education:'学费与考试',occasional:'旅行与一次性',unknown:'用途待核对'};
    const netRows=Object.entries(r.scopes).map(([key,n])=>row(`<span>${scopeLabels[key]}</span>`,`<strong>${fmt(n)}</strong>`)).join('');
    const status=incomplete?` · 已导入账单最早 ${escape(coverage.from)}，最晚 ${escape(coverage.to)}，本期含范围外日期`:'';
    return `<div class="stack">${dateControls()}${overviewMetrics(r)}<div class="hero-note">${summary}${status}</div>${panel('最近六个月的收支变化','收入与支出并排比较，蓝线显示相减后的变化。',trend())}<div class="grid two">${panel('收入与支出去向','按已录入流水统计。未确认往来和内部转账单列。',sankey(r),button('goto','收支明细','plain','ledger'))}${panel('消费占比','当前范围的退款前支出，每笔只归入一个类别。',categoryPie(r.byCategory)+categoryHelp(entries))}</div><div class="grid two">${panel('分类明细','按消费类别与细分用途查看。',breakdown?`<div class="tablewrap"><table><thead><tr><th>分类</th><th>退款前金额</th></tr></thead><tbody>${breakdown}</tbody></table></div>`:empty('当前范围没有消费。'))}${panel('生活与项目支出','用于核对自给自足，与消费类别是两个统计维度。',`<div class="stack">${netRows}</div>`)}</div></div>`;
  }
  function categoryHelp(entries,analysis=false) {
    const pending=entries.filter(e=>e.type==='expense'&&C.categoryName(e.category)==='待分类');
    const amount=pending.reduce((sum,e)=>sum+e.amount,0);
    return `<div class="category-help"><p class="hint">衣：衣物鞋包；食：三餐饮品；住：房租水电；行：日常交通；购物：其他商品；工作支出：AI、网络及工具订阅；旅行：旅途住宿与景点；学习：课程考试；生活：理发洗衣等。另设医疗健康、爱好娱乐和其他，按需使用。</p><details><summary>待分类是什么？${pending.length?` · ${pending.length} 笔 / ${fmt(amount)}`:''}</summary><p class="hint">账单未提供足够的用途信息，例如二维码付款、未写明商品的订单。它已计入支出，只是还不能确定属于哪一类。“其他”用于已经知道用途、但不属于现有类别的消费。类别明确但商品细节未明的记录仍保留原类别并提示需核对。</p><p class="hint">工作与个人用途可单独确认；旅行交通可在确认行程后改为“旅行 / 交通”，不会在两类重复统计。</p></details>${pending.length&&!analysis?button('category-review','查看待分类支出','plain'):''}</div>`;
  }
  function needsReview(e) {
    return e.category==='待分类'||e.classification==='待确认'||e.type==='otherOut'||(e.type==='otherIn'&&e.category!=='个人往来退款');
  }
  function ledger() {
    const list=scoped().filter(e=>(!filter||e.type===filter)&&(!detailReview||needsReview(e))&&`${e.category} ${e.subcategory||''} ${e.memo} ${accountName(e.account)}`.toLowerCase().includes(query.toLowerCase())).sort((a,b)=>b.date.localeCompare(a.date));
    const table=list.length?`<div class="tablewrap"><table><thead><tr><th>日期</th><th>分类 / 类型</th><th>账户</th><th>金额</th><th>说明</th><th></th></tr></thead><tbody>${list.map(e=>`<tr><td>${e.date}</td><td>${escape(e.category)}${e.subcategory?`<br><small>${escape(e.subcategory)}</small>`:''} <span class="chip">${C.types[e.type]}</span></td><td>${escape(accountName(e.account))}${e.to?` → ${escape(accountName(e.to))}`:''}</td><td class="num">${['expense','otherOut'].includes(e.type)?'−':e.type==='transfer'?'':'+'}${fmt(e.amount)}</td><td class="wrap">${escape(e.memo||'—')}${needsReview(e)?' <span class="chip">需核对</span>':''}</td><td>${button('entry','编辑','plain',e.id)}</td></tr>`).join('')}</tbody></table></div>`:empty('这个时间段没有符合条件的流水。');
    return `<div class="stack">${dateControls()}${panel('收支明细',`显示 ${list.length} 笔。`, `<form id="search" class="tools"><input aria-label="搜索流水" name="query" style="width:min(210px,48%)" placeholder="搜索分类、备注或账户" value="${escape(query)}"><select aria-label="类型筛选" name="filter" style="width:auto">${[['','全部类型'],...Object.entries(C.types)].map(([k,v])=>opt(k,v,filter)).join('')}</select><button class="quiet">筛选</button>${button('review-toggle',detailReview?'显示全部':'只看待核对','quiet')}${button('clear-search','清除','plain')}</form>${table}`,button('budget','月度预算'))}</div>`;
  }
  function accountsPage() {
    const {assets,debt,net,b,earmarked,available,partial,count,total,yuanAccounts,usd}=cash();
    const amount=v=>partial&&!count?'待补':fmt(v);
    const groups=Object.entries(labels).map(([kind,label])=>{
      const accounts=db().accounts.filter(a=>a.kind===kind&&!a.clearing);
      if(!accounts.length) return '';
      const cards=accounts.map(a=>{
        const confirmed=!a.unverified||(a.snapshot&&a.snapshot.date<=C.date());
        const label=a.snapshot?`${a.snapshot.date} · ${escape(a.snapshot.source)}`:confirmed?'由期初余额和流水计算':'等待核实余额';
        return `<div class="item">${row(`<div><h3>${escape(a.name)}</h3><small>${label}</small>${a.units?`<p class="hint">${escape(a.units)}</p>`:''}</div>`,`<div class="tools"><strong>${confirmed?accountMoney(a,b[a.id]):'待补'}</strong>${confirmed&&a.currency!=='USD'?button('reconcile','对账','plain',a.id):''}${button('account',confirmed?'编辑':'补余额','plain',a.id)}</div>`)}</div>`;
      }).join('');
      return panel(label,'',cards);
    }).join('');
    const previous=(db().historySnapshots||[]).filter(s=>yuanAccounts.some(a=>a.id===s.id&&a.snapshot?.date>s.date));
    const sameDate=previous.map(s=>s.date).sort().at(-1);
    const comparison=previous.filter(s=>s.date===sameDate);
    const history=comparison.length?`<div class="tablewrap"><table><thead><tr><th>账户</th><th>${sameDate} 确认余额</th><th>当前确认快照</th><th>变化</th></tr></thead><tbody>${comparison.map(s=>{
      const a=yuanAccounts.find(x=>x.id===s.id), current=a.snapshot.amount;
      return `<tr><td>${escape(a.name)}</td><td>${fmt(s.amount)}</td><td>${fmt(current)} · ${a.snapshot.date}</td><td>${fmt(current-s.amount)}</td></tr>`;
    }).join('')}</tbody></table></div>`:empty('有两次同账户的确认余额时，在这里查看变化。');
    const allocation=categoryPie(yuanAccounts.filter(a=>b[a.id]>0).map(a=>[a.name,b[a.id]]).sort((x,y)=>y[1]-x[1]),'人民币已知资产占比');
    return `<div class="stack"><div class="grid metrics">${metric('已知人民币资产',amount(assets),'人民币正余额账户')}${metric('已知人民币负债',amount(debt),'人民币负余额账户')}${metric('已知人民币净资产',amount(net),'资产减负债',true)}${metric('美元单列',`US$${(usd/100).toFixed(2)}`,'原币金额')}</div><div class="grid two">${panel('财富分布','人民币正余额。',allocation)}${panel('同账户余额对照','仅比较有两次确认快照的账户。',`${history}<p class="hint">已为目标留存 ${fmt(earmarked)} · 已知人民币可动用 ${amount(available)}</p>`)}</div><div class="row"><p class="hint">${partial?`已确认 ${count}/${total} 个账户。余额采用各自的确认日期。`:'账户余额与留存金额。'}</p>${button('account','＋ 添加账户','primary')}</div><div class="grid two">${groups||empty('先添加现金、钱包或银行卡。')}</div></div>`;
  }
  function goalsPage() {
    const d=db(), budget=d.budget, config=d.plan||{}, goals=d.goals;
    const [start,end]=C.period(anchor,'month');
    const r=computedPeriod(d.entries.filter(e=>e.date>=start&&e.date<=end));
    const coverage=d.historyCoverage;
    const monthlyOver=r.earnedNet-budget;
    const comparison=budget?monthlyOver===0?'刚好覆盖':monthlyOver>0?`盈余 ${fmt(monthlyOver)}`:`还差 ${fmt(-monthlyOver)}`:'待设置';
    const first=`<div class="grid metrics">${metric('月自主净到账',fmt(r.earnedNet),`${start.slice(0,7)} · 家庭支持 ${fmt(r.family)} 单列`)}${metric('月生活预算',budget?fmt(budget):'待设置','已归入生活 '+fmt(r.scopes.life))}${metric('对比生活预算',comparison,'月自主净到账减生活预算',true)}${metric('实际生活收支差',fmt(r.earnedNet-r.scopes.life),'按已确认用途计算')}</div><p class="hint">既有资金变化见「财富地图」。本期用途待确认净支出 ${fmt(r.scopes.unknown)}${coverage&&end>coverage.to?` · 账单截至 ${escape(coverage.to)}，本月尚未完整核对`:''}。</p>`;
    const stageInfo=config.stages||[{title:'生活收支',detail:'比较自主净到账、生活支出和预算。'}];
    function wishes(list,shortTerm) {
      if(!list.length)return empty('还没有心愿。');
      return list.map(g=>{
        const gap=Math.max(0,g.target-g.saved);
        const base=Math.max(budget,r.scopes.life), targetIncome=base+gap;
        const shortCheck=`单独购买时，先留出 ${fmt(base)} 生活费，自主净到账参考线 ${fmt(targetIncome)}。${r.earnedNet>=targetIncome?'已达到参考线，购买前核对剩余支出。':`距离参考线 ${fmt(targetIncome-r.earnedNet)}。`}`;
        const check=g.target?(gap===0?'已分配齐预算':shortTerm&&budget?shortCheck:`还需分配 ${fmt(gap)}`):'先填预算，再看购买差额';
        return `<div><span class="chip">${escape(g.group||'待分类')}</span>${goalCard(g)}<p class="hint">${check}</p></div>`;
      }).join('');
    }
    const stages=stageInfo.map(({title,detail},i)=>panel(escape(title),escape(detail),i===0?first:i===1?phaseTwo(config.phase2):'',
      i===0?button('budget','调整生活预算'):i===1&&config.phase2?button('phase2-setup','调整方案'):'')).join('');
    return `<div class="stack">${dateControls()}${stages}<div class="grid two">${panel(config.stages?'第一阶段心愿单':'近期心愿单','逐项评估即可。确定购买时分配资金。',wishes(goals.filter(g=>g.stage===1||(!g.stage&&g.term!=='long')),true),button('goal','＋ 新增','primary'))}${panel('后续与长期心愿单','按数码、旅行和购车规划。',wishes(goals.filter(g=>g.stage!==1&&(g.stage||g.term==='long')),false))}</div></div>`;
  }
  function phaseTwo(plan) {
    if(!plan||!Number.isSafeInteger(plan.months)||plan.months<1)return '';
    const goal=plan.travel+plan.extra, average=Math.ceil(goal/plan.months);
    return `<div class="grid metrics">${metric('月生活预算',fmt(plan.living),'没用完可结转')}${metric('阶段计划资金',fmt(goal),`旅行 ${fmt(plan.travel)} · ${escape(plan.extraLabel||'其他预算')} ${fmt(plan.extra)}`)}${metric('每月自主净到账至少',fmt(plan.living+average),`${plan.months} 个月分摊 · 家庭支持另计`,true)}${metric('计划期共需',fmt(plan.living*plan.months+goal),'生活费加阶段计划')}</div>`;
  }
  function phaseTwoSetup() {
    const d=db(), plan=d.plan.phase2;
    form('调整第二阶段预算',
      field('可积累月数','months',plan.months,'type="number" min="1" max="120" step="1" required')+
      mfield('每月生活预算（元）','living',yuan(plan.living))+
      mfield('旅行预算（元）','travel',yuan(plan.travel))+
      mfield(`${escape(plan.extraLabel||'同行程的其他预算')}（元）`,'extra',yuan(plan.extra)),f=>{
        const months=Number(f.months);
        if(!Number.isSafeInteger(months)||months<1||months>120)throw Error('请输入 1 到 120 个整月。');
        d.plan.phase2={...plan,months,living:readAmount(f.living),travel:readAmount(f.travel),extra:readAmount(f.extra)};
        save();close();render();
      });
  }
  function projectPage() {
    const d=db();
    const projects=d.projects.map(p=>{
      const received=d.entries.filter(e=>e.project===p.id&&e.type==='income').reduce((s,e)=>s+e.amount,0);
      return `<div class="item">${row(`<h3>${escape(p.name)}</h3>`,button('project','编辑','plain',p.id))}<p class="hint">预计回款 ${fmt(p.expected)} · 已记录到账 ${fmt(received)} · 成本 ${fmt(p.cost)} · ${p.hours/100} 小时</p>${p.note?`<p>${escape(p.note)}</p>`:''}</div>`;
    }).join('')||empty('添加一个兼职或项目，记录时间、成本与收获。');
    const subs=d.subscriptions.slice().sort((a,b)=>a.due.localeCompare(b.due)).map(s=>`<div class="item">${row(`<div><h3>${escape(s.name)}</h3><small>下次续费 ${s.due} · ${fmt(s.cost)}</small></div>`,button('subscription','编辑','plain',s.id))}</div>`).join('')||empty('在这里盘点下一次订阅续费。');
    const notes=(d.notes||[]).slice().reverse().map(n=>`<div class="item">${row(`<div><h3>${escape(n.title)}</h3><small>${n.kind==='experience'?'经验摘记':'灵感'}${n.source?' · '+escape(n.source):''}</small></div>`,`<div class="tools">${button('note','编辑','plain',n.id)}${button('note-export','导出','plain',n.id)}</div>`)}<details><summary>查看笔记</summary><p class="note-body">${escape(n.body)}</p></details></div>`).join('')||empty('把值得复用的经验、点子和下一步记在这里。');
    return `<div class="stack"><div class="grid two">${panel('收入尝试','到账来自账本中关联的收入记录。',projects,button('project','＋ 添加','primary'))}${panel('订阅日历','记录续费金额与日期。',subs,button('subscription','＋ 添加','quiet'))}</div>${panel('心得与笔记','保存经验摘记和自己的灵感。',notes,`<div class="tools">${button('statement-import','导入文件')}${button('note','＋ 添加笔记','primary')}</div>`)}</div>`;
  }
  function dataPage() {
    const imports=db().imports.slice().reverse().map((i,index)=>`<div class="item">${row(`<div><h3>${escape(i.name)}</h3><small>${escape(i.date)} · 新增 ${Number(i.added)||0} · 合并来源 ${Number(i.linked)||0}</small></div>`,index===0?button('undo','撤销本批','warn',i.id):'')}</div>`).join('')||empty('这里会记录每批导入的结果。');
    return `<div class="stack">${panel('数据与备份','本机浏览器保存账本。',`<div class="tools">${button('backup','导出完整备份')}${button('restore','恢复备份')}${button('csv-export','导出流水 CSV')}${button('xlsx-export','导出 Excel')}${button('md-export','导出月报 Markdown')}${button('plan','加载目标模板')}</div><p class="hint" style="margin-top:9px">完整备份包含账户、流水、目标和笔记。Excel 可分别查看流水、账户与目标。</p>`)}${panel('笔记与复盘导出','将选定内容导入本地 Obsidian 库或自己的 Notion 页面。',`<div class="tools">${button('review-export','导出赚钱复盘 Markdown')}${button('notes-csv','导出笔记 CSV')}</div>`)}${panel('导入历史','可撤销最近一批导入。',imports,button('import','导入文件','primary'))}</div>`;
  }
  function statementScope() {
    if(statementPeriod==='all')return [statementBatch.sources.map(s=>s.from).sort()[0],statementBatch.sources.map(s=>s.to).sort().at(-1)];
    return C.period(statementAnchor,statementPeriod);
  }
  function categoryPie(records,label='退款前消费分类扇形图') {
    const total=records.reduce((s,[,n])=>s+n,0);
    if(!total)return empty('本期没有消费记录。');
    const palette=['#9e91b0','#317b64','#b3a45a','#7799ab','#d29f69','#5f8f96','#c07f7b','#86b094','#b07c56','#7f9a6e','#a47ba1','#718680'];
    const list=records.filter(([,amount])=>amount>0);
    let start=0;
    const parts=list.map(([name,amount],i)=>{
      const categoryIndex=C.categories.indexOf(name);
      const ratio=amount/total*100, end=start+ratio, color=name==='待分类'?'#a7afaa':palette[(categoryIndex<0?i:categoryIndex)%palette.length];
      const part={name,amount,ratio,color,segment:`${color} ${start}% ${end}%`};start=end;return part;
    });
    return `<div class="pie-layout"><div class="expense-pie" role="img" aria-label="${escape(label)}" style="background:conic-gradient(${parts.map(p=>p.segment).join(',')})"></div><ul class="pie-legend">${parts.map(p=>`<li><i style="background:${p.color}"></i><span>${escape(p.name)}</span><strong>${p.ratio.toFixed(1)}%</strong><span>${fmt(p.amount)}</span></li>`).join('')}</ul></div>`;
  }
  function stagedPanel() {
    if(!stagedFiles.length)return '';
    return panel('已识别文件','',stagedFiles.map((f,i)=>`<div class="item">${row(`<div><h3>${escape(f.name)}</h3><small>${f.kind==='table'?'流水表格':f.kind==='note'?'可提取正文':f.kind==='ready'?'账单已分析':escape(f.error)}</small></div>`,f.kind==='table'||f.kind==='note'?button('staged','预览','quiet',String(i)):'')}</div>`).join(''));
  }
  function statementPage() {
    const importActions=`<div class="tools">${button('statement-import','选择账单文件','primary')}${button('analysis-open','打开分析批次')}${statementBatch?button('analysis-save','保存分析批次'):''}${statementBatch?.importable?button('native-preview','预览入账','primary'):''}</div>`;
    if(!statementBatch) return `<div class="stack">${panel('导入与分析','支持 Excel、Word、PDF、Markdown 和 CSV。',`<p class="hint" style="margin-bottom:14px">自动识别微信、支付宝、招商银行账单。其他含日期和金额的表格可预览入账，文档正文可保存为笔记。</p>${importActions}`)}${stagedPanel()}</div>`;
    const batch=statementBatch, audit=batch.audit, src=batch.sources;
    const entries=statementEntries();
    const months=[...new Set(entries.map(e=>e.date.slice(0,7)))].sort();
    const [from,to]=statementScope();
    const scope=e=>e.date>=from&&e.date<=to;
    const selected=entries.filter(scope), reviewed=audit.filter(scope);
    const stat=C.report(selected);
    const net=stat.expense;
    const sum=t=>selected.filter(e=>e.type===t).reduce((v,e)=>v+e.amount,0);
    const pending=reviewed.filter(a=>['review','variance'].includes(a.state));
    const merges=reviewed.filter(a=>['merged','variance'].includes(a.state)).length;
    const stats=`<div class="grid metrics">${metric('净消费',fmt(net),'消费扣除消费退款',true)}${metric('消费退款',fmt(stat.refunds),'按实际入账日期')}${metric('内部转账',fmt(sum('transfer')),'账户间转账金额')}${metric('待确认',`${pending.length} 条`,`已归并来源 ${merges} 条`)}</div>`;
    const reports=months.map(m=>[m,C.report(entries.filter(e=>e.date.startsWith(m)))]);
    const monthlyMax=Math.max(1,...reports.map(([,r])=>r.expense));
    const chart=(records,max)=>records.map(([name,val])=>`<div class="item">${row(`<span>${escape(name)}</span>`,`<strong>${fmt(val)}</strong>`)}<div class="track"><i style="width:${Math.max(0,val/max*100)}%"></i></div></div>`).join('');
    const sources=src.map(s=>`<tr><td>${escape(s.provider)}</td><td>${Number(s.rows)}</td><td>${escape(s.from)} 至 ${escape(s.to)}</td><td>${audit.filter(a=>a.provider===s.provider&&a.state==='excluded').length}</td></tr>`).join('');
    const bank=batch.bankCheck;
    const banks=bank?`<p class="hint">招商银行原流水逐笔余额${bank.breaks?`有 ${bank.breaks} 处差异`:'连续相符'}。${bank.ledgerDifference?`综合账本仍有 ${fmt(Math.abs(bank.ledgerDifference))} 待核对差额。`:'综合账本余额已对上。'}</p>`:'';
    const other=batch.accounts.filter(a=>a.unverified&&a.kind==='bank'&&!a.id.endsWith(':cmb')).map(a=>escape(a.name.replace(/ · \d{4}$/,'')));
    const cov=other.length?`<p class="safe-notice">还看到 ${[...new Set(other)].join('、')} 的关联支付。已有平台流水纳入消费统计；这些卡的独立交易和完整余额需要补原账单。</p>`:'';
    const sourceTable=`<div class="tablewrap"><table><thead><tr><th>来源</th><th>读取明细</th><th>首末交易日</th><th>排除</th></tr></thead><tbody>${sources}</tbody></table></div>${banks}${cov}`;
    const rows=(xs)=>xs.length?`<div class="tablewrap"><table><thead><tr><th>日期</th><th>来源 / 行</th><th>类型</th><th>原金额</th><th>处理依据</th></tr></thead><tbody>${xs.map(a=>`<tr><td>${escape(a.date)}</td><td>${escape(a.provider)} · ${Number(a.line)}</td><td>${escape(a.kind)}</td><td>${Number.isSafeInteger(a.amount)?fmt(a.amount):'—'}</td><td class="wrap">${escape(a.reason)}</td></tr>`).join('')}</tbody></table></div>`:empty('这个范围没有此类明细。');
    const categories=Object.entries(C.types);
    const entryRows=selected.filter(e=>!statementType||e.type===statementType).sort((a,b)=>b.date.localeCompare(a.date));
    const cleaned=`<div class="row break"><span class="hint">${entryRows.length} 条 · 最多显示最近 150 条，可按月份和类型筛选。</span><label>类型<select id="statementType">${[['','全部'],...categories].map(([k,v])=>opt(k,v,statementType)).join('')}</select></label></div>${entryRows.length?`<div class="tablewrap"><table><thead><tr><th>日期</th><th>类型</th><th>分类</th><th>金额</th><th>来源</th></tr></thead><tbody>${entryRows.slice(0,150).map(e=>`<tr><td>${e.date}</td><td>${C.types[e.type]}</td><td class="wrap">${escape(e.category)}</td><td>${fmt(e.amount)}</td><td class="wrap">${(e.refs||[]).map(r=>`${escape(r.provider)} · ${Number(r.line)}`).join(' / ')}</td></tr>`).join('')}</tbody></table></div>`:empty('这个范围没有此类型的流水。')}`;
    const details=`<div class="stack"><details open><summary>待核对与差额 · ${pending.length} 条</summary>${rows(pending)}</details><details><summary>已归并的来源 · ${merges} 条</summary>${rows(reviewed.filter(a=>['merged','variance'].includes(a.state)))}</details><details><summary>未入账记录</summary>${rows(reviewed.filter(a=>a.state==='excluded'))}</details><details${statementType?' open':''}><summary>清理后的流水</summary>${cleaned}</details></div>`;
    const otherFlow=`<div class="grid metrics">${metric('总收入',fmt(stat.income),'含家庭支持及其他已确认收入')}${metric('个人往来入账',fmt(sum('otherIn')),'用途待确认，不计自主收入')}${metric('个人往来出账',fmt(sum('otherOut')),'转账红包等，未计消费')}${metric('消费笔数',selected.filter(e=>e.type==='expense').length,'已纳入消费统计')}</div>`;
    const notes=Array.isArray(batch.notes)?panel('整批发现与建议','',batch.notes.map(n=>`<div class="item"><p>${escape(n)}</p></div>`).join('')):'';
    const selectors=`<div class="tools"><label>周期<select id="statementPeriod">${[['all','整批'],['quarter','季度'],['month','月'],['week','周'],['day','日']].map(([k,v])=>opt(k,v,statementPeriod)).join('')}</select></label>${statementPeriod==='all'?'':`<label>选择日期<input id="statementAnchor" type="date" value="${statementAnchor}"></label>`}</div>`;
    return `<div class="stack">${panel('对账工作台',`统计范围 ${from} 至 ${to}，只统计已覆盖流水。`,`<div class="row break">${importActions}${selectors}</div><div class="tools" style="margin-top:10px">${button('analysis-csv','导出范围 CSV','plain')}${button('analysis-xlsx','导出范围 Excel','plain')}${button('analysis-md','导出报告 Markdown','plain')}</div>`)}${stagedPanel()}${stats}<div class="grid two">${panel('整批月度净消费','首尾月份可能不足整月。',chart(reports.map(([m,r])=>[m,r.expense]),monthlyMax))}${panel('消费分类','当前范围、退款前金额。',categoryPie(stat.byCategory)+categoryHelp(selected,true))}</div>${notes}${otherFlow}${panel('账单覆盖','首末交易日为文件中实际出现的日期。',sourceTable)}${panel('核对记录','合并项目保留两份账单的来源。',details)}</div>`;
  }
  function render() {
    $('nav').innerHTML=Object.entries(pages).map(([k,[icon,label]])=>`<button class="nav-btn" data-action="goto" data-id="${k}" ${page===k?'aria-current="page"':''}><span class="nav-icon" aria-hidden="true">${icon}</span>${label}</button>`).join('');
    $('pageTitle').textContent=pages[page][1];
    $('editionName').textContent=edition;
    $('mode').hidden=Boolean(privateProfile);
    $('mode').textContent=demoMode?'开始自己的空账本':'查看示例';
    $('storage').innerHTML=storageOkay?'<span class="local-dot"></span>本机保存':'本机保存不可用';
    const header=demoMode?'<div class="safe-notice" style="margin-bottom:12px"><strong>通用版 · 示例数据</strong><br>选择「开始自己的空账本」开始记账，已有备份可在「数据工具」恢复。</div>':loadError?'<div class="safe-notice">读取原账本时发现问题，可从「数据工具」恢复备份。</div>':'';
    $('content').innerHTML=(page==='statements'?'':header)+({home,ledger,statements:statementPage,accounts:accountsPage,goals:goalsPage,projects:projectPage,data:dataPage}[page])();
    $('statementPeriod')?.addEventListener('change',e=>{statementPeriod=e.target.value;render();});
    $('statementAnchor')?.addEventListener('change',e=>{if(C.isDate(e.target.value)){statementAnchor=e.target.value;render();}});
    $('statementType')?.addEventListener('change',e=>{statementType=e.target.value;render();});
    $('span')?.addEventListener('change',e=>{span=e.target.value;render();});
    $('anchor')?.addEventListener('change',e=>{if(C.isDate(e.target.value)){anchor=e.target.value;render();}});
    $('search')?.addEventListener('submit',e=>{e.preventDefault();const f=new FormData(e.target);query=f.get('query');filter=f.get('filter');render();});
  }
  const readAmount=(value,required=false,signed=false)=>{
    const amount=value===''&&!required?0:C.cents(value);
    if (!Number.isSafeInteger(amount)||(!signed&&amount<0)||(required&&!signed&&amount<=0)) throw Error('请检查金额，最多保留两位小数。');
    return amount;
  };
  const requiredText=(value,label)=>{
    const result=String(value??'').trim();
    if(!result) throw Error(`请填写${label}。`);
    return result;
  };
  function storeItem(collection,item) {
    const list=db()[collection], index=list.findIndex(a=>a.id===item.id);
    if(index<0) list.push(item); else list[index]=item;
    const saved=save();
    close();render();
    if(saved)toast('已保存');
  }
  function remove(action,id,label) {
    return id?button(action,`删除${label}`,'warn',id):'';
  }
  function removeBar(html) {
    if(html) $('activeForm').insertAdjacentHTML('beforeend',`<div class="form-actions">${html}</div>`);
  }
  function accountForm(id) {
    const a=db().accounts.find(a=>a.id===id);
    const unit=a?.currency==='USD'?'美元':'人民币';
    form(a?'编辑账户':'添加账户',
      field('账户名称','name',a?.name,'required maxlength="40"')+select('账户类型','kind',Object.entries(labels),a?.kind??'bank')+
      mfield(`期初余额（${unit}，欠款填负值）`,'opening',a?.unverified?'':yuan(a?.opening),'')+
      field('余额确认日期','snapshotDate',a?.snapshot?.date,'type="date"')+
      mfield(`确认余额（${unit}）`,'snapshotAmount',yuan(a?.snapshot?.amount),'')+
      field('持有数量与单位（可选）','units',a?.units,'maxlength="70"')+
      `<p class="hint wide">按日末填写确认余额。之后的流水会在此金额上累计。</p>`,
      f=>{
        const snapshot=f.snapshotAmount===''?null:{date:f.snapshotDate,amount:readAmount(f.snapshotAmount,true,true),
          source:a?.snapshot?.date===f.snapshotDate&&a?.snapshot?.amount===C.cents(f.snapshotAmount)?a.snapshot.source:'手动确认'};
        if(snapshot&&!C.isDate(snapshot.date))throw Error('请填写余额确认日期。');
        const opening=f.opening===''?(a?.opening??0):readAmount(f.opening,true,true);
        storeItem('accounts',{...a,id:a?.id||C.id(),name:requiredText(f.name,'账户名称'),kind:f.kind,opening,unverified:f.opening==='',snapshot,units:f.units.trim()});
      });
    removeBar(remove('delete-account',a?.id,'账户'));
  }
  function reconcile(id) {
    const name=accountName(id);
    form('核对账户余额',field('账单截止日','date',C.date(),'type="date" required')+
      mfield('账单期末余额（元）','balance','','required')+
      `<p class="hint wide">${escape(name)} · 信用卡欠款以负数填入。</p><div id="reconcileResult" class="wide" aria-live="polite"></div>`,
      f=>{
        if(!C.isDate(f.date)) throw Error('请选择有效日期。');
        const a=db().accounts.find(x=>x.id===id);
        if(a?.unverified&&(!a.snapshot||f.date<a.snapshot.date))throw Error('此日期缺少已确认的期初或日末余额。');
        const expected=readAmount(f.balance,true,true), actual=C.balances(db(),f.date)[id], diff=actual-expected;
        $('reconcileResult').innerHTML=`<div class="funds">${row('<span>账本余额</span>',`<strong>${fmt(actual)}</strong>`)}<p class="hint">${diff?`账本比账单${diff>0?'多':'少'} ${fmt(Math.abs(diff))}，请检查流水和期初余额。`:'账本与账单余额一致。'}</p></div>`;
      },'计算差额');
  }
  function entryForm(id) {
    const d=db(), e=d.entries.find(e=>e.id===id);
    if(!d.accounts.length) {
      dialog('先添加一个账户',`<p class="hint">流水需要落到一个具体账户。添加后就可以记账或导入。</p><div class="form-actions">${button('account','添加账户','primary')}</div>`);
      return;
    }
    const initial=e?.type||'expense';
    const inputCategory=field('分类或收入来源','category',e?.category,'list="categories" maxlength="40"');
    const options=[['','未关联'],...d.projects.map(p=>[p.id,p.name])];
    const sources=d.entries.filter(e=>e.type==='expense').slice().sort((a,b)=>b.date.localeCompare(a.date)).map(r=>[r.id,`${r.date} · ${r.category} · ${fmt(r.amount)} ${short(r.memo,16)}`]);
    form(e?'编辑流水':'记一笔',field('日期','date',e?.date||C.date(),'type="date" required')+select('类型','type',Object.entries(C.types),initial,'id="entryType"')+
      mfield('金额（元）','amount',yuan(e?.amount),'min="0.01" required')+select('账户','account',accountOptions(),e?.account)+
      `<div id="toField">${select('转入账户','to',[['','请选择'],...accountOptions()],e?.to)}</div>`+
      `<div id="categoryField">${inputCategory}<datalist id="categories"></datalist></div>`+
      field('细分用途','subcategory',e?.subcategory,'maxlength="60"')+
      `<div id="scopeField">${select('支出用途','scope',[['unknown','待确认'],['life','日常生活'],['work','项目成本'],['education','学费与考试'],['occasional','旅行与一次性消费']],e?.scope||'unknown')}</div>`+
      `<div id="incomeKindField">${select('收入性质','incomeKind',[['other','其他已确认入账'],['earned','自主到账']],e?.incomeKind||(['兼职','工资','奖金','其他自主收入'].includes(e?.category)?'earned':'other'))}</div>`+
      `<div id="projectField">${select('关联赚钱记录','project',options,e?.project)}</div>`+
      `<div id="refundField">${select('关联原支出','refundOf',[['','暂不关联'],...sources],e?.refundOf)}</div>`+
      field('标签（可选）','tag',e?.tag,'maxlength="40"')+note('备注','memo',e?.memo)+
      `${e?.memo?'<label class="wide"><input class="inline-check" type="checkbox" name="remember"> 记住同样商户和说明的分类</label>':''}`,
      f=>{
        if(!C.isDate(f.date)) throw Error('请选择有效日期。');
        if(f.type==='transfer'&&(!f.to||f.to===f.account)) throw Error('转出和转入账户必须不同。');
        const amount=readAmount(f.amount,true);
        if(f.type==='refund'&&f.refundOf) {
          const orig=d.entries.find(x=>x.id===f.refundOf);
          const refunded=d.entries.filter(x=>x.type==='refund'&&x.refundOf===f.refundOf&&x.id!==e?.id).reduce((s,x)=>s+x.amount,0);
          if(!orig||amount+refunded>orig.amount) throw Error('关联退款总额不能超过原支出。');
        }
        if(e?.type==='expense') {
          const refunded=d.entries.filter(x=>x.type==='refund'&&x.refundOf===e.id).reduce((s,x)=>s+x.amount,0);
          if(refunded&&(f.type!=='expense'||amount<refunded)) throw Error('先处理关联的退款，再修改原支出类型或金额。');
        }
        const transaction={...e,id:e?.id||C.id(),date:f.date,type:f.type,amount,account:f.account,
          to:f.type==='transfer'?f.to:'',category:f.type==='transfer'?'账户互转':['expense','refund'].includes(f.type)?C.categoryName(f.category.trim()):f.category.trim()||'其他',memo:f.memo.trim(),tag:f.tag.trim(),
          refundOf:f.type==='refund'?f.refundOf:'',project:f.type==='income'?f.project:'',
          subcategory:f.subcategory.trim(),scope:['expense','refund'].includes(f.type)?f.scope:null,
          incomeKind:f.type==='income'?f.incomeKind:null,classification:['expense','refund'].includes(f.type)&&f.scope==='unknown'?'待确认':'本人确认'};
        if(f.remember&&f.type==='expense'&&f.scope!=='unknown'&&e?.memo) {
          const key=Classification.merchantKey(e.memo);
          d.classificationRules={...(d.classificationRules||{}),[key]:{category:transaction.category,subcategory:transaction.subcategory,scope:transaction.scope}};
        }
        anchor=f.date;
        storeItem('entries',transaction);
      });
    const visibility=()=>{
      const type=$('entryType').value;
      $('toField').hidden=type!=='transfer'; $('categoryField').hidden=type==='transfer';
      $('projectField').hidden=type!=='income'; $('refundField').hidden=type!=='refund';
      $('incomeKindField').hidden=type!=='income'; $('scopeField').hidden=!['expense','refund'].includes(type);
      const suggestions=type==='income'?C.sources:C.categories;
      $('categories').innerHTML=suggestions.map(v=>opt(v,v)).join('');
    };
    $('entryType').onchange=visibility; visibility();
    removeBar(remove('delete-entry',e?.id,'流水'));
  }
  function goalForm(id) {
    const g=db().goals.find(g=>g.id===id);
    form(g?'编辑目标':'添加目标',field('目标名称','name',g?.name,'required maxlength="50"')+
      select('目标周期','term',[['short','短期'],['long','长期']],g?.term||'short')+field('目标日期（可选）','due',g?.due,'type="date"')+mfield('目标金额（元，可留空）','target',g?.target?yuan(g.target):'','min="0"')+
      select('心愿分类','group',['运动装备','数码','旅行','购车','其他'].map(v=>[v,v]),g?.group||'其他')+
      mfield('已分配的留存（元）','saved',yuan(g?.saved??0))+note('说明','note',g?.note),
      f=>{
        const saved=readAmount(f.saved), available=cash().available+(g?.saved||0);
        if(saved>(g?.saved||0)&&saved>available) throw Error('当前账户中的未分配资金不足，请检查账户余额或其他目标留存。');
        storeItem('goals',{id:g?.id||C.id(),name:requiredText(f.name,'目标名称'),target:readAmount(f.target),saved,due:f.due,note:f.note.trim(),term:f.term,group:f.group,stage:g?.stage??(f.term==='short'?1:0)});
      });
    removeBar(remove('delete-goal',g?.id,'目标'));
  }
  function projectForm(id) {
    const p=db().projects.find(p=>p.id===id);
    form(p?'编辑赚钱记录':'添加赚钱记录',field('项目或兼职名称','name',p?.name,'required maxlength="50"')+
      mfield('预计回款（元）','expected',yuan(p?.expected??0))+mfield('直接成本（元）','cost',yuan(p?.cost??0))+
      mfield('投入时间（小时）','hours',yuan(p?.hours??0))+note('心得或下一步','note',p?.note),
      f=>storeItem('projects',{id:p?.id||C.id(),name:requiredText(f.name,'名称'),expected:readAmount(f.expected),cost:readAmount(f.cost),hours:readAmount(f.hours),note:f.note.trim()}));
    removeBar(remove('delete-project',p?.id,'记录'));
  }
  function subscriptionForm(id) {
    const s=db().subscriptions.find(s=>s.id===id);
    form(s?'编辑订阅':'添加订阅',field('服务名称','name',s?.name,'required maxlength="50"')+field('下次续费日','due',s?.due||C.date(),'type="date" required')+
      mfield('预计续费金额（元）','cost',yuan(s?.cost??0)),
      f=>storeItem('subscriptions',{id:s?.id||C.id(),name:requiredText(f.name,'服务名称'),due:f.due,cost:readAmount(f.cost)}));
    removeBar(remove('delete-subscription',s?.id,'订阅'));
  }
  function noteForm(id,draft) {
    const n=(db().notes||[]).find(item=>item.id===id);
    const initial=n||draft||{};
    form(n?'编辑笔记':'添加笔记',
      field('标题','title',initial.title,'required maxlength="100"')+
      select('类型','kind',[['experience','经验摘记'],['idea','灵感']],initial.kind||'experience')+
      field('来源或原链接（可选）','source',initial.source,'maxlength="500"',true)+
      `<label class="wide">内容<textarea name="body" required maxlength="24000" rows="8">${escape(initial.body)}</textarea></label>`,
      f=>{
        if(demoMode)demoMode=false;
        db().notes??=[];
        page='projects';
        storeItem('notes',{id:n?.id||C.id(),title:requiredText(f.title,'标题'),kind:f.kind,source:f.source.trim(),body:requiredText(f.body,'内容')});
      });
    removeBar(remove('delete-note',n?.id,'笔记'));
  }
  function exportNote(id) {
    const n=(db().notes||[]).find(item=>item.id===id);
    if(n)download(`财富路线-笔记-${C.date()}.md`,[`# ${n.title}`,n.source?`来源：${n.source}`:'',n.body].join('\n\n'),'text/markdown;charset=utf-8');
  }
  function exportReviews(format) {
    const d=db(), notes=d.notes||[];
    if(format==='csv'){
      download('财富路线-复盘笔记.csv',csvText([['标题','类型','来源','内容'],...notes.map(n=>[n.title,n.kind==='idea'?'灵感':'经验摘记',n.source,n.body])]),'text/csv;charset=utf-8');
      return;
    }
    const title=s=>String(s??'').replace(/[\r\n]/g,' ');
    const md=['# 赚钱复盘','','## 项目与尝试',...d.projects.map(p=>`### ${title(p.name)}\n\n${p.note||''}`),
      '','## 经验与灵感',...notes.map(n=>`### ${title(n.title)}\n\n${n.source?`来源：${title(n.source)}\n\n`:''}${n.body}`)];
    download('财富路线-赚钱复盘.md',md.join('\n\n'),'text/markdown;charset=utf-8');
  }
  function download(name,contents,type='application/json') {
    const link=document.createElement('a');
    const url=URL.createObjectURL(new Blob([contents],{type}));
    link.href=url; link.download=name; link.hidden=true;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),60000);
  }
  const codec = {
    base64(bytes) { return btoa(Array.from(bytes,b=>String.fromCharCode(b)).join('')); },
    bytes(s) { return Uint8Array.from(atob(s),c=>c.charCodeAt(0)); }
  };
  async function backupKey(password,salt) {
    const crypto=globalThis.crypto;
    if (!crypto?.subtle) throw Error('当前打开方式不支持加密。请用支持本地网页加密的浏览器打开。');
    const master=await crypto.subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveKey']);
    return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations:600000},master,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  }
  async function encrypted(data,password) {
    const salt=crypto.getRandomValues(new Uint8Array(16)), iv=crypto.getRandomValues(new Uint8Array(12));
    const key=await backupKey(password,salt);
    const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,new TextEncoder().encode(JSON.stringify(data)));
    return {format:'wealth-route-encrypted',version:1,salt:codec.base64(salt),iv:codec.base64(iv),ciphertext:codec.base64(new Uint8Array(ciphertext))};
  }
  function backup() {
    form('导出加密备份',field('备份密码（至少 8 个字符）','password','','type="password" minlength="8" required autocomplete="new-password"',true)+
      `<p class="hint wide">恢复时需要同一密码。请把密码保存在独立的密码管理器里。</p>`,async f=>{
        const output=await encrypted(db(),f.password);
        download(`财富路线-加密备份-${C.date()}.json`,JSON.stringify(output));
        close(); toast('已准备加密备份下载');
      },'加密并下载');
  }
  function restoreConfirm(restored) {
    if(!C.validate(restored)) throw Error('备份格式不正确或版本不受支持。');
    dialog('确认恢复备份',`<p>将恢复 ${restored.accounts.length} 个账户、${restored.entries.length} 笔流水、${restored.goals.length} 个目标。</p><p class="hint">这会替换当前个人账本。请先导出需要保留的数据。</p><div class="form-actions">${button('close','取消')}<button class="primary" id="confirmRestore">确认替换</button></div>`);
    $('confirmRestore').onclick=()=>{C.applyIncomeUpdate(restored,privateProfile);C.migrateCategories(restored);main=restored;demoMode=false;loadError=false;save();close();render();if(storageOkay)toast('已恢复备份');};
  }
  async function readRestore(file) {
    const parsed=JSON.parse(await file.text());
    if(parsed?.format!=='wealth-route-encrypted') { restoreConfirm(parsed); return; }
    if(parsed.version!==1) throw Error('暂不支持这个加密备份版本。');
    form('解锁备份',field('备份密码','password','','type="password" required autocomplete="current-password"',true),async f=>{
      let restored;
      try {
        const key=await backupKey(f.password,codec.bytes(parsed.salt));
        const bytes=await crypto.subtle.decrypt({name:'AES-GCM',iv:codec.bytes(parsed.iv)},key,codec.bytes(parsed.ciphertext));
        restored=JSON.parse(new TextDecoder().decode(bytes));
      } catch { throw Error('无法解锁。请核对密码，或确认备份文件未损坏。'); }
      restoreConfirm(restored);
    },'解锁');
  }
  function csvText(rows) {
    const safe=v=>{
      let s=String(v??''); if(typeof v!=='number'&&/^[=+\-@\t\r]/.test(s)) s="'"+s;
      return '"'+s.replace(/"/g,'""')+'"';
    };
    return '\uFEFF'+rows.map(r=>r.map(safe).join(',')).join('\r\n');
  }
  function exportRows(entries,accounts) {
    const names=new Map(accounts.map(a=>[a.id,a.name]));
    return [['日期','类型','金额','分类','细分用途','用途核对','账户','转入账户','备注','标签','来源'],
      ...entries.map(e=>[e.date,C.types[e.type],e.amount/100,e.category,e.subcategory||'',e.classification||'',names.get(e.account),names.get(e.to)||'',e.memo,e.tag,(e.refs||[]).map(r=>[r.provider,r.line].filter(Boolean).join(' · ')).join(' / ')])];
  }
  function csvExport() {
    download(`财富路线-流水-${C.date()}.csv`,csvText(exportRows(db().entries,db().accounts)),'text/csv;charset=utf-8');
    toast('已准备流水下载');
  }
  async function xlsxExport(analysis=false) {
    const d=db(), b=cash();
    const sheets=analysis?[['范围流水',exportRows(scopedAnalysis(),statementBatch.accounts)]]:[
      ['流水',exportRows(d.entries,d.accounts)],
      ['账户',[['账户','类型','币种','原币余额','余额确认日期','持有数量'],...d.accounts.filter(a=>!a.clearing).map(a=>[a.name,labels[a.kind],a.currency||'CNY',a.unverified&&!a.snapshot?'待补':b.b[a.id]/100,a.snapshot?.date||'',a.units||''])]],
      ['目标',[['名称','周期','目标金额','已留存','日期'],...d.goals.map(g=>[g.name,g.term==='long'?'长期':'短期',g.target?g.target/100:'待定',g.saved/100,g.due||''])]]
    ];
    try {
      const data=await Statements.makeWorkbook(sheets,globalThis.JSZip);
      download(`财富路线-${analysis?'分析范围':'账本'}-${C.date()}.xlsx`,data,'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      toast('已准备 Excel 下载');
    }catch{toast('未能生成 Excel，请重试。');}
  }
  function scopedAnalysis() {
    const [from,to]=statementScope();
    return statementEntries().filter(e=>e.date>=from&&e.date<=to);
  }
  function statementEntries() {
    const saved=new Map();
    for(const e of db().entries)for(const r of e.refs||[])saved.set(r.key,e);
    const result=new Map();
    for(const e of statementBatch.entries) {
      const candidates=new Set((e.refs||[]).map(r=>saved.get(r.key)).filter(Boolean));
      const current=candidates.size===1?[...candidates][0]:e;
      result.set(current.id,current);
    }
    return [...result.values()];
  }
  function exportAnalysis(format) {
    const entries=scopedAnalysis(), [from,to]=statementScope(), report=C.report(entries);
    if(format==='csv')download(`财富路线-${from}-${to}.csv`,csvText(exportRows(entries,statementBatch.accounts)),'text/csv;charset=utf-8');
    else {
      const lines=[`# 账单报告 ${from} 至 ${to}`,'',`- 统计流水 ${entries.length} 条`,`- 净消费 ${fmt(report.expense)}`,`- 消费退款 ${fmt(report.refunds)}`,'','## 消费分类（退款前）',...report.byCategory.map(([k,n])=>`- ${k.replace(/[\r\n]/g,' ')} ${fmt(n)}`),'','以上金额仅覆盖已导入并纳入统计的流水。'];
      download(`财富路线-${from}-${to}.md`,lines.join('\n'),'text/markdown;charset=utf-8');
    }
    toast('已准备报告下载');
  }
  function markdownExport() {
    const [from,to]=C.period(anchor,'month'), r=C.report(db().entries.filter(e=>e.date>=from&&e.date<=to));
    const lines=[`# ${from.slice(0,7)} 财务月报`,'','- 自主收入 '+fmt(r.earned),'- 家庭支持 '+fmt(r.family),'- 净支出 '+fmt(r.expense),'- 结余 '+fmt(r.remaining),'','## 目标',...db().goals.map(g=>`- ${g.name.replace(/[\r\n]/g,' ')} · 已留存 ${fmt(g.saved)}${g.target?' / '+fmt(g.target):''}`)];
    download(`财富路线-${from.slice(0,7)}月报.md`,lines.join('\n'),'text/markdown;charset=utf-8'); toast('已准备月报下载');
  }
  function applyPlan(parsed) {
    if(parsed?.format!=='wealth-route-plan'||parsed.version!==1||!Array.isArray(parsed.goals)) throw Error('请选择本工具的目标模板。');
    const list=parsed.goals.map(g=>({id:C.id(),name:requiredText(g.name,'目标名称').slice(0,50),target:readAmount(g.target??''),saved:0,due:g.due||'',term:g.term==='long'?'long':'short',note:String(g.note??'').slice(0,500),group:String(g.group??'').slice(0,30),stage:[1,2,3,4].includes(g.stage)?g.stage:0}));
    const test=C.empty(); test.goals=list;
    if(!C.validate(test)) throw Error('目标模板含有无效金额或日期。');
    const fresh=list.filter(g=>!db().goals.some(old=>old.name===g.name));
    dialog('加载目标模板',`<p>将添加 ${fresh.length} 个目标。已有同名目标会保留。</p><div class="form-actions">${button('close','取消')}<button class="primary" id="confirmPlan">加载目标</button></div>`);
    $('confirmPlan').onclick=()=>{db().goals.push(...fresh);save();close();page='goals';render();toast(`已添加 ${fresh.length} 个目标`);};
  }
  const columns=[
    ['date','日期',['日期','交易时间','交易日期','记账日期','时间','date','datetime']],
    ['amount','金额',['金额','金额(元)','金额（元）','交易金额','amount']],
    ['type','类型',['类型','收/支','收支','type']],
    ['category','分类',['分类','交易分类','category']],
    ['memo','备注',['备注','说明','商品','对方','memo','payee']],
    ['order','交易号',['交易号','交易单号','订单号','id','order']]
  ];
  function csvMap() {
    const {headers,file}=importState;
    const guess=aliases=>headers.findIndex(h=>aliases.includes(String(h??'').trim().toLowerCase()));
    form('匹配账单列',select('入账账户','account',accountOptions())+
      field('账单来源（同一来源请保持相同名称）','provider','通用表格','required maxlength="50"')+
      columns.map(([key,label,aliases])=>select(label,key,[['-1','未指定'],...headers.map((h,i)=>[i,h])],guess(aliases))).join('')+
      `<p class="hint wide">${escape(file)}。至少选择日期和金额。若没有类型列，正数按收入、负数按支出；转账请在账本里补录。</p>`,
      f=>{
        if(f.date==='-1'||f.amount==='-1'||f.date===f.amount) throw Error('请分别选择日期列和金额列。');
        const provider=requiredText(f.provider,'账单来源');
        const draft=C.draftRows(importState.rows,f,f.account,provider,db().entries);
        importState.draft=draft;
        previewImport();
      },'预览入账');
  }
  function previewImport() {
    const items=importState.draft;
    const count=status=>items.filter(i=>i.status===status).length;
    const help='疑似同一笔时，选择保留的流水。若它确实是另一笔付款，请选择新增。暂不处理的行不会入账。';
    const list=items.filter(i=>i.status!=='duplicate');
    const html=list.map(i=>{
      const options=i.status==='review'
        ?[['skip','暂不处理'],['add','确认是新流水'],...i.matches.map(e=>[`link:${e.id}`,`合并来源 · ${accountName(e.account)} ${short(e.memo||e.category,14)}`])]
        :[['add','新增'],['skip','暂不处理']];
      const title=i.status==='invalid'?'格式不支持或字段缺失':`${i.date} · ${fmt(i.amount)} · ${escape(i.category)}`;
      return `<div class="item">${row(`<div><h3>第 ${i.index} 行 · ${title}</h3><p class="hint">${escape(i.memo)}</p></div>`,i.status==='invalid'?'<span class="chip red">需修正</span>':`<div class="picker"><select name="row-${i.index}" aria-label="第 ${i.index} 行的操作">${options.map(([v,t])=>opt(v,t)).join('')}</select></div>`)}</div>`;
    }).join('');
    dialog('确认账单导入',`<p class="hint">新增候选 ${count('new')} · 待核对 ${count('review')} · 已识别重复 ${count('duplicate')} · 无法识别 ${count('invalid')}</p><p class="hint" style="margin:7px 0 11px">${help}</p><form id="importReview"><div class="review">${html||empty('这批流水已经导入。')}</div><p class="message" role="alert" id="importError"></p><div class="form-actions">${button('csv-back','返回匹配')}<button class="primary">确认入账</button></div></form>`);
    $('importReview').onsubmit=e=>{
      e.preventDefault();
      const selections=new FormData(e.target), d=db(), batch=C.id();
      const add=[], links=[];
      for(const item of items) {
        const choice=selections.get(`row-${item.index}`);
        if(choice==='add') {
          const {date,type,amount,category,memo,account}=item;
          add.push({id:C.id(),date,type,amount,category,memo,account,batch,refs:item.refs.map(r=>({...r,batch}))});
        }
        if(typeof choice==='string'&&choice.startsWith('link:')) {
          const entry=d.entries.find(x=>x.id===choice.slice(5));
          if(!entry||links.some(l=>l.entry.id===entry.id)) {
            $('importError').textContent='同一已有流水在一批账单中只能匹配一次。请重新核对。'; return;
          }
          links.push({entry,refs:item.refs.map(r=>({...r,batch}))});
        }
      }
      if(!add.length&&!links.length){close();toast('没有需要入账的新流水。');return;}
      d.entries.push(...add);
      C.migrateCategories(d);
      links.forEach(l=>l.entry.refs=[...(l.entry.refs||[]),...l.refs]);
      d.imports.push({id:batch,date:C.date(),name:importState.file,added:add.length,linked:links.length});
      if(add.length) anchor=add.at(-1).date;
      page='ledger'; query=''; filter='';
      save(); close(); render(); toast(`已新增 ${add.length} 笔，已合并 ${links.length} 条来源`);
    };
  }
  async function readCsv(file) {
    if(file.size>5_000_000) throw Error('文件超过 5 MB，请按月份拆分后导入。');
    const buffer=await file.arrayBuffer();
    let decoded;
    try { decoded=new TextDecoder('utf-8',{fatal:true}).decode(buffer); }
    catch { decoded=new TextDecoder('gb18030').decode(buffer); }
    const [headers,...rows]=C.csvRows(decoded);
    if(!headers||headers.length<2||!rows.length) throw Error('账单需要第一行列名及至少一条记录。');
    if(rows.length>1000) throw Error('每批最多处理 1000 行，请按月份拆分。');
    importState={file:file.name,headers,rows};
    csvMap();
  }
  function showAnalysis(batch) {
    const trial={...C.empty(),accounts:batch?.accounts,entries:batch?.entries};
    const sources=Array.isArray(batch?.sources)&&batch.sources.every(s=>s&&typeof s.provider==='string'&&Number.isInteger(s.rows)&&C.isDate(s.from)&&C.isDate(s.to));
    const audit=Array.isArray(batch?.audit)&&batch.audit.every(a=>a&&C.isDate(a.date)&&typeof a.provider==='string'&&['review','posted','variance','merged','excluded'].includes(a.state));
    const bank=batch?.bankCheck;
    const bankValid=!bank||(['opening','closing','breaks','ledgerDifference'].every(k=>Number.isSafeInteger(bank[k]))&&C.isDate(bank.date));
    if(!C.validate(trial)||!sources||!audit||!bankValid) throw Error('分析批次无效或版本不受支持。');
    C.migrateCategories(batch);statementBatch=batch;statementPeriod='all';statementType='';
    statementAnchor=batch.sources.map(s=>s.to).sort().at(-1)||C.date();
    page='statements';close();render();window.scrollTo({top:0});
  }
  async function readStatements(files) {
    const input=[], seen=new Set(), staged=[];
    for(const file of files) {
      try {
        if(file.size>20_000_000)throw Error('单份文件超过 20 MB。');
        const item=await Statements.recognize(file,globalThis.JSZip,loadStatementPdf);
        if(item.kind!=='statement') {staged.push(item);continue;}
        if(seen.has(item.provider))throw Error(`这一批已经选过一份${item.provider}账单。`);
        if(!item.rows.length||item.rows.length>10000)throw Error('可读取的账单明细须为 1 至 10,000 条。');
        seen.add(item.provider);input.push(item);
        staged.push({kind:'ready',name:file.name});
      } catch(err){staged.push({kind:'error',name:file.name,error:err.message});}
    }
    stagedFiles=staged;
    if(input.length) {
      const batch=Statements.prepare(input);
      batch.entries=batch.entries.map(e=>Classification.classify(e,e.memo,main.classificationRules||{}));
      batch.importable=true;
      showAnalysis(batch);
    }
    else {page='statements';close();render();}
    if(staged.length===1&&['note','table'].includes(staged[0].kind)) previewStaged(0);
    toast(`处理了 ${staged.length} 份文件`);
  }
  function previewNative() {
    if(!statementBatch?.importable)return;
    const d=main;
    nativeDraft=C.nativeImport(d,statementBatch,d.classificationRules||{},Classification.classify);
    const {fresh,links,held}=nativeDraft;
    const total=statementBatch.entries.length;
    const disputed=statementBatch.audit.filter(a=>a.state==='review'||a.state==='variance').length;
    const list=held.slice(0,80).map(e=>`<li>${escape(e.date)} · ${fmt(e.amount)} · ${escape(e.memo||e.category)}</li>`).join('');
    const preview=fresh.slice(0,25).map(e=>`<li>${escape(e.date)} · ${fmt(e.amount)} · ${escape(e.category)}${e.subcategory?' / '+escape(e.subcategory):''}${needsReview(e)?' · 待核对':''}</li>`).join('');
    dialog('核对后入账',`<p>分析流水 ${total} 笔，新增 ${fresh.length} 笔，已有流水补关联 ${links.length} 笔。</p><p class="hint">暂缓 ${held.length} 笔可能重合的流水，另有 ${disputed} 条原始来源需核对。入账后可在「收支」确认用途。</p>${list?`<details><summary>查看暂缓流水</summary><ul>${list}</ul></details>`:''}${preview?`<details><summary>预览新增流水（最多 25 条）</summary><ul>${preview}</ul></details>`:''}<div class="form-actions">${button('close','返回')}${fresh.length||links.length?button('native-commit','确认入账','primary'):''}</div>`);
  }
  function commitNative() {
    if(!nativeDraft)return;
    const {fresh,links,accounts}=nativeDraft, d=structuredClone(main), batch=C.id();
    if(!fresh.length&&!links.length)return;
    const used=new Set(fresh.flatMap(e=>[e.account,e.to]));
    d.accounts.push(...accounts.filter(a=>used.has(a.id)));
    d.entries.push(...fresh.map(e=>({...e,batch,refs:e.refs.map(r=>({...r,batch}))})));
    for(const link of links) {
      const e=d.entries.find(x=>x.id===link.id);
      if(e)e.refs=[...(e.refs||[]),...link.refs.map(r=>({...r,batch}))];
    }
    d.imports.push({id:batch,date:C.date(),name:'多来源账单',added:fresh.length,linked:links.length});
    if(fresh.length) {
      const dates=fresh.map(e=>e.date).sort(), former=d.historyCoverage||{};
      d.historyCoverage={from:[former.from,dates[0]].filter(Boolean).sort()[0],to:[former.to,dates.at(-1)].filter(Boolean).sort().at(-1)};
    }
    if(!C.validate(d)){toast('数据校验失败，请重新选择账单。');return;}
    main=d;demoMode=false;nativeDraft=null;
    close();save();render();if(storageOkay)toast(`新增 ${fresh.length} 笔，补关联 ${links.length} 笔`);
  }
  function previewStaged(index) {
    const item=stagedFiles[index];
    if(!item)return;
    if(item.kind==='note') {
      if(!item.text?.trim()){toast('这个文件没有可保存的正文。');return;}
      noteForm(undefined,{title:item.name.replace(/\.[^.]+$/,''),body:item.text.slice(0,24000),source:item.name});
      if(item.text.length>24000)toast('笔记预览保留前 24,000 字符。');
      return;
    }
    if(item.kind!=='table')return;
    if(demoMode){demoMode=false;render();}
    if(!db().accounts.length){entryForm();return;}
    if(!item.rows.length||item.rows.length>1000){toast('通用表格每批须有 1 至 1,000 行。');return;}
    importState={file:item.name,headers:item.headers,rows:item.rows};
    csvMap();
  }
  function saveAnalysis() {
    if(!statementBatch)return;
    const {sources,bankCheck,notes}=statementBatch;
    const accounts=statementBatch.accounts.map((a,i)=>({...a,id:a.id.endsWith(':cmb')?'statement:cmb':`account-${i+1}`,name:a.name.replace(/ · \d{4}$/,'')}));
    const ids=new Map(statementBatch.accounts.map((a,i)=>[a.id,accounts[i].id]));
    const entries=statementBatch.entries.map(e=>({...e,memo:'',account:ids.get(e.account),to:e.to?ids.get(e.to):'',
      refs:(e.refs||[]).map(r=>({key:`${r.provider}:${r.line}`,provider:r.provider,line:r.line}))}));
    const audit=statementBatch.audit.map(({provider,line,date,kind,amount,state,reason,entryId})=>({provider,line,date,kind,amount,state,reason,entryId}));
    const batch={sources,bankCheck,accounts,entries,audit,notes};
    download(`财富路线-分析批次-${C.date()}.json`,JSON.stringify({format:'wealth-route-statement-analysis',version:1,batch}));
    toast('已准备分析批次下载，请私下保存');
  }
  function confirmDelete(collection,id,label) {
    const d=db();
    if(collection==='accounts'&&d.entries.some(e=>e.account===id||e.to===id)) {
      toast('这个账户已有流水，请先处理关联流水。'); return;
    }
    if(collection==='entries'&&d.entries.some(e=>e.refundOf===id)) {
      toast('请先处理这笔支出的关联退款。'); return;
    }
    dialog(`删除${label}`,`<p class="hint">确定删除这项记录吗？</p><div class="form-actions">${button('close','取消')}<button id="confirmDelete" class="warn">确认删除</button></div>`);
    $('confirmDelete').onclick=()=>{
      d[collection]=d[collection].filter(a=>a.id!==id);
      if(collection==='projects') d.entries.forEach(e=>{if(e.project===id)e.project='';});
      save();close();render();toast('已删除');
    };
  }
  function undo(id) {
    const d=db(), latest=d.imports.at(-1);
    if(latest?.id!==id)return;
    const created=new Set(d.entries.filter(e=>e.batch===id).map(e=>e.id));
    if(d.entries.some(e=>!created.has(e.id)&&created.has(e.refundOf))) {
      toast('本批流水已有其他退款关联。请先处理这些关联。'); return;
    }
    dialog('撤销最近一次导入',`<p>将移除本批新增流水及合并的来源。原有流水会保留。</p><div class="form-actions">${button('close','取消')}<button class="warn" id="confirmUndo">确认撤销</button></div>`);
    $('confirmUndo').onclick=()=>{
      d.entries=d.entries.filter(e=>e.batch!==id);
      d.entries.forEach(e=>{if(e.refs)e.refs=e.refs.filter(r=>r.batch!==id);});
      d.imports.pop();save();close();render();toast('已撤销该批导入');
    };
  }
  const deletion={'delete-entry':['entries','流水'],'delete-account':['accounts','账户'],'delete-goal':['goals','目标'],'delete-project':['projects','赚钱记录'],'delete-subscription':['subscriptions','订阅'],'delete-note':['notes','笔记']};
  const privateActions=new Set(['account','entry','goal','project','subscription','budget','phase2-setup','note','undo','backup','generic-import']);
  function beginPersonal() {
    demoMode=false;
    query='';filter='';detailReview=false;
    close();render();
    toast('已打开个人账本');
  }
  const actions={
    goto:id=>{page=id;if(id==='ledger'){query='';filter='';detailReview=false;}render();window.scrollTo({top:0});},
    close, 'begin-personal':beginPersonal, account:accountForm, entry:entryForm, goal:goalForm, project:projectForm, subscription:subscriptionForm, undo, reconcile,
    budget:()=>form('设置月度预算',mfield('每月计划支出（元）','budget',yuan(db().budget)),f=>{db().budget=readAmount(f.budget);save();close();render();toast('预算已保存');}),
    'clear-search':()=>{query='';filter='';detailReview=false;render();},
    'trend-month':id=>{if(/^\d{4}-\d\d$/.test(id)){anchor=`${id}-01`;span='month';render();}},
    'category-review':()=>{page='ledger';query='待分类';filter='expense';detailReview=false;render();window.scrollTo({top:0});},
    'income-review':()=>{
      const from=C.monthlyHistory(db(),anchor)[0].key, to=anchor.slice(0,7);
      const entries=db().entries.filter(e=>e.type==='otherIn'&&e.category!=='个人往来退款'&&e.date.slice(0,7)>=from&&e.date.slice(0,7)<=to).sort((a,b)=>b.date.localeCompare(a.date));
      dialog('核对收入来源',`<p class="hint">家庭支持请改为“收入 / 家庭支持”；自己挣的钱请改为“收入”并选“自主到账”；自己的账户间流动应记“转账”。原有余额不计收入。确认后总收入和趋势会同步更新。</p><div class="review">${entries.map(e=>`<div class="item">${row(`<div><strong>${e.date} · ${fmt(e.amount)}</strong><p class="hint">${escape(e.memo||'账单未说明来源')}</p></div>`,button('entry','核对','quiet',e.id))}</div>`).join('')||empty('当前六个月没有来源待确认的入账。')}</div>`);
    },
    'review-toggle':()=>{detailReview=!detailReview;render();}, 'phase2-setup':phaseTwoSetup,
    'native-preview':previewNative, 'native-commit':commitNative,
    backup, restore:()=>$('jsonFile').click(), 'csv-export':csvExport,'md-export':markdownExport,'xlsx-export':()=>xlsxExport(),
    'analysis-csv':()=>exportAnalysis('csv'),'analysis-md':()=>exportAnalysis('md'),'analysis-xlsx':()=>xlsxExport(true),
    note:noteForm,'note-export':exportNote,staged:previewStaged,'review-export':()=>exportReviews('md'),'notes-csv':()=>exportReviews('csv'),
    plan:()=>$('planFile').click(), 'csv-back':csvMap,
    'statement-import':()=>$('statementFiles').click(), 'analysis-open':()=>$('analysisFile').click(), 'analysis-save':saveAnalysis,
    'generic-import':()=>db().accounts.length?$('csvFile').click():entryForm(),
    import:()=>dialog('导入数据',`<p class="hint">支持 Excel、Word、PDF、Markdown 和 CSV。识别后可以查看账单分析、预览入账或保存笔记。</p><div class="form-actions">${button('statement-import','选择文件','primary')}</div>`)
  };
  function followFlow(el) {
    if(!el)return;
    query=el.dataset.flowType==='refund'?'':el.dataset.flow;
    filter=el.dataset.flowType; page='ledger'; render();
  }
  document.addEventListener('click',e=>{
    const b=e.target.closest('[data-action]');
    if(!b){followFlow(e.target.closest('[data-flow]'));return;}
    const {action,id}=b.dataset;
    if(demoMode&&(privateActions.has(action)||Object.hasOwn(deletion,action))) {
      dialog('打开个人账本',`<p class="hint">当前正在查看示例。进入个人账本后可记录数据和导出备份。</p><div class="form-actions">${button('begin-personal','打开个人账本','primary')}</div>`);
      return;
    }
    if(deletion[action]) {const [collection,label]=deletion[action];confirmDelete(collection,id,label);}
    else if(Object.hasOwn(actions,action)) actions[action](id);
  });
  document.addEventListener('keydown',e=>{
    if((e.key==='Enter'||e.key===' ')&&e.target.matches('[data-flow]')){e.preventDefault();followFlow(e.target);}
  });
  $('mode').onclick=()=>{
    if(privateProfile)return;
    if(demoMode){beginPersonal();return;}
    demoMode=true;query='';filter='';detailReview=false;render();toast('已打开独立示例账本');
  };
  $('statementFiles').onchange=async e=>{
    const files=[...e.target.files];e.target.value='';
    if(!files.length)return;
    dialog('正在读取账单','<p class="hint">正在本机识别来源、账户和重合流水。</p>');
    try{await readStatements(files);}catch(err){dialog('账单读取失败',`<p class="safe-notice">${escape(err.message)}</p>`);}
  };
  $('analysisFile').onchange=async e=>{
    const file=e.target.files[0];e.target.value='';
    if(!file)return;
    try {
      const parsed=JSON.parse(await file.text());
      if(parsed.format!=='wealth-route-statement-analysis'||parsed.version!==1)throw Error('请选择财富路线的账单分析批次。');
      showAnalysis(parsed.batch);
    } catch(err){toast(err instanceof SyntaxError?'无法读取分析文件。':err.message);}
  };
  for(const [id,handler] of [['csvFile',readCsv],['jsonFile',readRestore],['planFile',async file=>{
    const parsed=JSON.parse(await file.text());
    if(demoMode){demoMode=false;render();}
    applyPlan(parsed);
  }]]) {
    $(id).onchange=async e=>{
      const file=e.target.files[0]; e.target.value='';
      if(!file)return;
      try { await handler(file); }
      catch(err){toast(err instanceof SyntaxError?'无法读取文件。请检查格式。':err.message);}
    };
  }
  if(preloadedStatement) {
    showAnalysis(preloadedStatement);
    if(privateProfile){page='home';render();}
  }
  else render();
})();
