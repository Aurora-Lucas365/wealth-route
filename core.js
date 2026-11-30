/* Ledger math, period rules and interchange. Amounts are integer fen. */
const Core = (() => {
  const types = { income: '收入', expense: '支出', transfer: '转账', refund: '退款', otherIn:'往来入账', otherOut:'往来出账' };
  const categories = ['衣','食','住','行','购物','工作支出','旅行','学习','生活','医疗健康','爱好娱乐','其他'];
  const categoryAliases = {'餐饮':'食','食品餐饮':'食','餐饮食品':'食','交通':'行','交通出行':'行','居住':'住','服饰':'衣','衣物':'衣','日常购物':'购物','购物日用':'购物','数字服务':'工作支出','订阅':'工作支出','教育':'学习','校园生活':'生活','生活服务':'生活','通讯':'生活','运动':'爱好娱乐','爱好':'爱好娱乐','待核对':'待分类'};
  const categoryName = name => categoryAliases[name] || name || '待分类';
  function migrateCategories(data) {
    let changed=false;
    const migrate=item=>{
      const next=categoryName(item.category);
      if(next===item.category)return;
      // Renaming a category must preserve the person's own purpose/scope decisions.
      if(item.category==='通讯'&&!item.subcategory)item.subcategory='话费与通讯';
      item.category=next;changed=true;
    };
    for(const e of data.entries||[])if(['expense','refund'].includes(e.type))migrate(e);
    for(const rule of Object.values(data.classificationRules||{}))migrate(rule);
    if(data.categorySchema!==2){data.categorySchema=2;changed=true;}
    return changed;
  }
  const sources = ['家庭支持','兼职','工资','奖金','其他自主收入','投资收益','赠与','其他'];
  const id = () => globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const date = (d = new Date()) => [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
  const parseDate = s => new Date(`${s}T12:00:00`);
  const isDate = s => /^\d{4}-\d\d-\d\d$/.test(s) && !isNaN(parseDate(s)) && date(parseDate(s)) === s;
  const cents = value => {
    const raw = String(value ?? '').trim().replace(/[¥￥,\s]/g, '');
    if (!/^[+-]?\d+(?:\.\d{1,2})?$/.test(raw)) return NaN;
    const result = Math.round(Number(raw) * 100);
    return Number.isSafeInteger(result) && Math.abs(result) <= 1e12 ? result : NaN;
  };
  const money = (n, digits = 2) => `${n<0?'−':''}¥${(Math.abs(n)/100).toLocaleString('zh-CN',{minimumFractionDigits:digits,maximumFractionDigits:2})}`;
  const empty = () => ({format:'wealth-route',version:1,accounts:[],entries:[],goals:[],projects:[],subscriptions:[],notes:[],budget:0,imports:[]});
  function period(anchor, mode) {
    const a = parseDate(anchor), from = new Date(a), to = new Date(a);
    if (mode === 'week') { from.setDate(a.getDate() - (a.getDay()+6)%7); to.setTime(+from); to.setDate(from.getDate()+6); }
    if (mode === 'month') { from.setDate(1); to.setMonth(a.getMonth()+1,0); }
    if (mode === 'quarter') { const start = Math.floor(a.getMonth()/3)*3; from.setMonth(start,1); to.setMonth(start+3,0); }
    if (mode === 'year') { from.setMonth(0,1); to.setMonth(11,31); }
    return [date(from),date(to)];
  }
  function balances(data, until = date()) {
    const known=new Set(data.accounts.map(a=>a.id));
    const candidates=[...(data.historySnapshots||[]),...data.accounts.filter(a=>a.snapshot).map(a=>({id:a.id,...a.snapshot}))];
    const snapshots=new Map();
    for(const s of candidates)if(known.has(s.id)&&s.date<=until&&(!snapshots.has(s.id)||snapshots.get(s.id).date<=s.date))snapshots.set(s.id,s);
    const result = Object.fromEntries(data.accounts.map(a => [a.id,snapshots.get(a.id)?.amount??a.opening]));
    for (const e of data.entries) {
      if (e.date > until) continue;
      const signed = ['income','refund','otherIn'].includes(e.type) ? e.amount : -e.amount;
      if(e.date>(snapshots.get(e.account)?.date||'')) result[e.account] += signed;
      if (e.type === 'transfer'&&e.date>(snapshots.get(e.to)?.date||'')) result[e.to] += e.amount;
    }
    return result;
  }
  function applyBalanceUpdate(data, profile) {
    const update=profile?.balanceUpdate;
    if(!update||data.lastBalanceUpdate===update.id)return false;
    for(const id of update.accounts) {
      const account=data.accounts.find(a=>a.id===id);
      const confirmed=profile.accounts.find(a=>a.id===id);
      const snapshot=confirmed?.snapshot;
      if(account&&snapshot&&(!account.snapshot||account.snapshot.date<=snapshot.date)) {
        if(account.snapshot&&account.snapshot.date<snapshot.date) {
          data.historySnapshots??=[];
          if(!data.historySnapshots.some(s=>s.id===id&&s.date===account.snapshot.date))
            data.historySnapshots.push({id,...account.snapshot});
        }
        account.snapshot={...snapshot};
        if(confirmed.units)account.units=confirmed.units;
      }
    }
    data.lastBalanceUpdate=update.id;
    delete data.balanceUpdate;
    return true;
  }
  function applyIncomeUpdate(data, profile) {
    const update=profile?.incomeUpdate;
    if(!update||data.lastIncomeUpdate===update.id)return false;
    for(const confirmed of update.entries) {
      const e=data.entries.find(e=>e.id===confirmed.id);
      if(!e||e.date!==confirmed.date||e.amount!==confirmed.amount)continue;
      if(e.type!=='otherIn')continue;
      e.type='income';e.category='家庭支持';e.incomeKind='other';e.classification='本人确认';
      e.confirmation=update.id;
    }
    data.lastIncomeUpdate=update.id;
    delete data.incomeUpdate;
    return true;
  }
  function upgradeProfile(data, profile) {
    const upgrade=profile?.profileUpgrade;
    if(!upgrade||data.lastProfileUpgrade===upgrade.id)return false;
    const knownEntries=new Map(profile.entries.map(e=>[e.id,e]));
    const knownIds=new Set(data.entries.map(e=>e.id));
    for(const entry of data.entries) {
      const next=knownEntries.get(entry.id);
      if(!next)continue;
      const sourceKeys=new Set(next.refs.map(r=>`${r.provider}:${r.line}`));
      entry.refs=[...next.refs,...(entry.refs||[]).filter(r=>!sourceKeys.has(r.key)&&!next.refs.some(x=>x.key===r.key))];
      if(!entry.memo)entry.memo=next.memo;
      if(!entry.classification&&entry.category===upgrade.entryCategories[entry.id]) {
        for(const key of ['type','category','subcategory','scope','classification','incomeKind'])entry[key]=next[key];
      }
      if(entry.screenshot&&next.classification==='本人确认') {
        for(const key of ['category','subcategory','scope','classification'])entry[key]=next[key];
      }
    }
    for(const account of data.accounts) {
      const next=profile.accounts.find(a=>a.id===account.id);
      if(next?.statementKey)account.statementKey=next.statementKey;
      if(next?.bankTail)account.bankTail=next.bankTail;
    }
    for(const account of profile.accounts) {
      if(!upgrade.oldAccounts.includes(account.id)&&!data.accounts.some(a=>a.id===account.id))
        data.accounts.push(structuredClone(account));
    }
    const accountIds=new Set(data.accounts.map(a=>a.id));
    for(const entry of profile.entries) {
      if(knownIds.has(entry.id)||!entry.screenshot||!accountIds.has(entry.account)||(entry.to&&!accountIds.has(entry.to)))continue;
      if(data.entries.some(e=>e.time===entry.time&&e.amount===entry.amount&&e.type===entry.type))continue;
      data.entries.push(structuredClone(entry));
    }
    const previousGoals=new Map(upgrade.oldGoals.map(g=>[g.id,g]));
    const newGoals=new Map(profile.goals.map(g=>[g.id,g]));
    data.goals=data.goals.flatMap(g=>{
      const previous=previousGoals.get(g.id), next=newGoals.get(g.id);
      const untouched=previous&&['name','target','saved','due','note','term'].every(k=>g[k]===previous[k]);
      return untouched?(next?[{...next}]:[]):[{...g,group:g.group||next?.group,stage:g.stage??next?.stage}];
    });
    for(const goal of profile.goals)if(!data.goals.some(g=>g.id===goal.id))data.goals.push({...goal});
    if(data.budget===upgrade.oldBudget)data.budget=profile.budget;
    data.plan??=profile.plan;
    if(profile.plan?.phase2) {
      data.plan={...data.plan,phase2:{...profile.plan.phase2,...data.plan?.phase2,extraLabel:profile.plan.phase2.extraLabel}};
      if(Array.isArray(data.plan.stages)&&Array.isArray(profile.plan.stages))data.plan.stages[1]=profile.plan.stages[1];
    }
    const coverage=[data.historyCoverage,profile.historyCoverage].filter(Boolean);
    if(coverage.length)data.historyCoverage={
      from:coverage.map(c=>c.from).sort()[0],to:coverage.map(c=>c.to).sort().at(-1)};
    data.classificationRules??={};
    data.lastProfileUpgrade=upgrade.id;
    delete data.profileUpgrade;
    return true;
  }
  function report(entries) {
    let income=0, family=0, earned=0, gross=0, refunds=0;
    const bySource = new Map(), byCategory = new Map();
    for (const e of entries) {
      if (e.type === 'income') {
        income += e.amount;
        if (e.category === '家庭支持') family += e.amount;
        else if (e.incomeKind==='earned'||(!e.incomeKind&&['兼职','工资','奖金','其他自主收入'].includes(e.category))) earned += e.amount;
        bySource.set(e.category,(bySource.get(e.category)||0)+e.amount);
      }
      if (e.type === 'expense') { const category=categoryName(e.category); gross += e.amount; byCategory.set(category,(byCategory.get(category)||0)+e.amount); }
      if (e.type === 'refund') refunds += e.amount;
    }
    const sorted = map => [...map].sort((a,b)=>b[1]-a[1]);
    return {income,family,earned,gross,refunds,expense:gross-refunds,remaining:income+refunds-gross,bySource:sorted(bySource),byCategory:sorted(byCategory)};
  }
  function monthlyHistory(data, anchor, count=6) {
    const d=parseDate(anchor);
    return Array.from({length:count},(_,i)=>{
      const first=date(new Date(d.getFullYear(),d.getMonth()-count+1+i,1));
      const [from,to]=period(first,'month');
      const entries=data.entries.filter(e=>e.date>=from&&e.date<=to);
      const coverage=data.historyCoverage;
      return {key:first.slice(0,7),count:entries.length,partial:Boolean(coverage&&(from<coverage.from||to>coverage.to)),
        pendingIn:entries.filter(e=>e.type==='otherIn'&&e.category!=='个人往来退款').reduce((s,e)=>s+e.amount,0),...report(entries)};
    });
  }
  function spendingScopes(entries) {
    const totals={life:0,work:0,education:0,occasional:0,unknown:0};
    const indexed=new Map(entries.map(e=>[e.id,e]));
    for(const e of entries) {
      if(e.type!=='expense'&&e.type!=='refund')continue;
      const parent=e.refundOf&&indexed.get(e.refundOf);
      const scope=parent?.scope||e.scope||'unknown';
      totals[Object.hasOwn(totals,scope)?scope:'unknown']+=e.type==='refund'?-e.amount:e.amount;
    }
    return totals;
  }
  function nativeImport(data,batch,learned,classify) {
    const records=data;
    const known=new Map();
    records.entries.forEach(e=>(e.refs||[]).forEach(ref=>known.set(ref.key,e)));
    const idMap=new Map(), newAccounts=[];
    for(const a of batch.accounts) {
      const key=a.statementKey||a.id;
      const archived=records.accounts.find(x=>(x.id===key||x.statementKey===key)&&(!a.bankTail||!x.bankTail||a.bankTail===x.bankTail));
      const conflict=records.accounts.some(x=>x.id===a.id);
      const account=archived||{...a,id:conflict?id():a.id,statementKey:key,unverified:true,opening:0};
      idMap.set(a.id,account.id);
      if(!archived)newAccounts.push(account);
    }
    const fresh=[], links=[], held=[];
    for(const e of batch.entries) {
      const refs=e.refs||[], matches=new Set(refs.map(r=>known.get(r.key)).filter(Boolean));
      if(matches.size>1){held.push(e);continue;}
      if(matches.size===1){
        const current=[...matches][0], more=refs.filter(r=>!known.has(r.key));
        if(more.length)links.push({id:current.id,refs:more});
        more.forEach(r=>known.set(r.key,current));
        continue;
      }
      const account=idMap.get(e.account), to=idMap.get(e.to)||'';
      const knownScreenshot=records.entries.filter(x=>x.screenshot&&x.time===e.time&&x.amount===e.amount&&x.type===e.type&&refs.some(r=>r.provider==='微信'));
      if(knownScreenshot.length===1) {
        links.push({id:knownScreenshot[0].id,refs});
        refs.forEach(r=>known.set(r.key,knownScreenshot[0]));
        continue;
      }
      const similar=records.entries.some(x=>x.account===account&&x.amount===e.amount&&
        (x.type===e.type||(['income','otherIn','refund'].includes(x.type)&&['income','otherIn','refund'].includes(e.type)))&&
        Math.abs(+parseDate(x.date)-+parseDate(e.date))<=864e5);
      if(similar){held.push(e);continue;}
      const next=classify({...e,account,to},e.memo,learned);
      if(records.entries.some(x=>x.id===next.id)||fresh.some(x=>x.id===next.id))next.id=id();
      fresh.push(next);
      refs.forEach(r=>known.set(r.key,next));
    }
    return {fresh,links,held,accounts:newAccounts};
  }
  function csvRows(input) {
    const text = input.replace(/^\uFEFF/, ''), header = text.split(/\r?\n/,1)[0];
    const sep = header.includes('\t') && !header.includes(',') ? '\t' : ',';
    const rows=[]; let row=[], value='', quoted=false;
    for (let i=0;i<text.length;i++) {
      const ch=text[i];
      if (ch === '"') {
        if (quoted && text[i+1] === '"') { value+='"'; i++; }
        else if (quoted || !value) quoted=!quoted;
        else value+=ch;
      } else if (!quoted && ch===sep) { row.push(value); value=''; }
      else if (!quoted && (ch==='\r'||ch==='\n')) {
        row.push(value); if (row.some(x=>x.trim())) rows.push(row);
        row=[]; value=''; if (ch==='\r'&&text[i+1]==='\n') i++;
      } else value+=ch;
    }
    if (quoted) throw Error('CSV 存在未闭合的引号。');
    row.push(value); if (row.some(x=>x.trim())) rows.push(row);
    return rows;
  }
  const clean = x => String(x??'').trim();
  function draftRows(rows, mapping, account, provider, entries) {
    const get = (r,k) => clean(r[Number(mapping[k])]);
    const existing = new Set(entries.flatMap(e=>(e.refs||[]).map(r=>r.key)));
    const observed = new Set(), counts = new Map();
    return rows.map((r,index) => {
      const rawDate = get(r,'date').match(/^(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})/);
      const dt = rawDate ? `${rawDate[1]}-${rawDate[2].padStart(2,'0')}-${rawDate[3].padStart(2,'0')}` : '';
      const raw = cents(get(r,'amount')), rawType = get(r,'type').toLowerCase();
      const aliases = {'收入':'income','支出':'expense','退款':'refund',income:'income',expense:'expense',refund:'refund'};
      const type = Object.hasOwn(aliases,rawType)?aliases[rawType]:!rawType?(raw<0?'expense':'income'):null;
      const memo = get(r,'memo'), order = get(r,'order'), category = get(r,'category') || '其他';
      const base = JSON.stringify([account,provider,dt,raw,type,category,memo]);
      const nth = (counts.get(base)||0)+1; counts.set(base,nth);
      const key = order ? JSON.stringify([account,provider,'order',order,type]) : `${base}:${nth}`;
      const item = {date:dt,type,amount:Math.abs(raw),category,memo,account,refs:[{key,provider,order}],index:index+2};
      if (!isDate(dt)||!Number.isSafeInteger(raw)||!raw||!type) return {...item,status:'invalid'};
      if (existing.has(key)||observed.has(key)) return {...item,status:'duplicate'};
      observed.add(key);
      const matches = entries.filter(e=>e.date===dt&&e.amount===Math.abs(raw)&&e.type===type);
      return {...item,status:matches.length?'review':'new',matches};
    });
  }
  const validAmount = (n, allowZero=false) => Number.isSafeInteger(n)&&n<=1e12&&(allowZero?n>=0:n>0);
  function validate(d) {
    const text = x => typeof x === 'string';
    if (!d||d.format!=='wealth-route'||d.version!==1) return false;
    const sets=['accounts','entries','goals','projects','subscriptions','imports'];
    if (!sets.every(k=>Array.isArray(d[k])&&d[k].every(x=>x&&text(x.id))&&new Set(d[k].map(x=>x.id)).size===d[k].length)) return false;
    const accounts=new Set(d.accounts.map(a=>a.id));
    return validAmount(d.budget,true)
      && d.accounts.every(a=>text(a.name)&&['cash','bank','wallet','credit','investment','crypto'].includes(a.kind)&&validAmount(Math.abs(a.opening),true)
        &&(!a.currency||a.currency==='CNY'||a.currency==='USD')
        &&(!a.snapshot||(isDate(a.snapshot.date)&&Number.isSafeInteger(a.snapshot.amount)&&validAmount(Math.abs(a.snapshot.amount),true)&&text(a.snapshot.source))))
      && d.entries.every(e=>isDate(e.date)&&Object.hasOwn(types,e.type)&&validAmount(e.amount)&&accounts.has(e.account)&&text(e.category)&&text(e.memo)
        &&(e.type!=='transfer'||(accounts.has(e.to)&&e.to!==e.account))&&(e.refs===undefined||Array.isArray(e.refs)&&e.refs.every(r=>r&&text(r.key)&&text(r.provider))))
      && d.goals.every(g=>text(g.name)&&text(g.note)&&(!g.due||isDate(g.due))&&validAmount(g.target,true)&&validAmount(g.saved,true))
      && d.projects.every(p=>text(p.name)&&text(p.note)&&validAmount(p.expected,true)&&validAmount(p.cost,true)&&validAmount(p.hours,true))
      && d.subscriptions.every(s=>text(s.name)&&isDate(s.due)&&validAmount(s.cost,true))
      && (!d.historySnapshots||(Array.isArray(d.historySnapshots)&&d.historySnapshots.every(s=>s&&text(s.id)&&isDate(s.date)&&Number.isSafeInteger(s.amount)&&text(s.source))))
      && (d.notes===undefined||(Array.isArray(d.notes)&&d.notes.every(n=>n&&text(n.id)&&text(n.title)&&text(n.body)&&text(n.source)&&['experience','idea'].includes(n.kind))));
  }
  function demo() {
    const d=empty(), today=parseDate(date());
    d.accounts=[{id:'wallet',name:'日常钱包',kind:'wallet',opening:650000},{id:'bank',name:'储蓄卡',kind:'bank',opening:380000},{id:'credit',name:'信用卡',kind:'credit',opening:-5000}];
    const lines = [['income',210000,'兼职','周末兼职','bank'],['income',56000,'其他自主收入','小项目回款','bank'],['expense',67000,'餐饮','日常用餐','wallet'],['expense',23000,'交通','公交与出行','wallet'],['expense',31000,'爱好','画材','credit'],['expense',11000,'订阅','软件续费','bank']];
    for(let m=5;m>=0;m--) {
      const dt = date(new Date(today.getFullYear(),today.getMonth()-m,1));
      lines.forEach(([type,amount,category,memo,account],i)=>d.entries.push({id:id(),date:dt,type,amount:amount+(i%2?m*800:m*1500),category,memo,account}));
    }
    d.goals=[{id:id(),name:'一次短途旅行',target:200000,saved:68000,due:'',note:'示例目标。',group:'旅行',stage:1}];
    d.budget=160000;
    return d;
  }
  return {types,categories,sources,categoryName,migrateCategories,monthlyHistory,id,date,parseDate,isDate,cents,money,empty,period,balances,applyBalanceUpdate,applyIncomeUpdate,upgradeProfile,report,spendingScopes,nativeImport,csvRows,draftRows,validate,demo};
})();
