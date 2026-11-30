const Statements = (() => {
  const trim = v => String(v ?? '').replace(/^\uFEFF/, '').trim();
  const compact = v => trim(v).replace(/\s/g,'');
  const cleanName = v => trim(v).replace(/^\/$/, '');
  const xmlText = v => v.replace(/&#(x[\da-f]+|\d+);|&(lt|gt|quot|apos|amp);/gi, (_,n,k) =>
    n ? String.fromCodePoint(n[0]==='x'?parseInt(n.slice(1),16):Number(n)) : ({lt:'<',gt:'>',quot:'"',apos:"'",amp:'&'})[k]);
  const runs = s => [...s.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(m=>xmlText(m[1])).join('');
  const column = letters => [...letters].reduce((i,c)=>i*26+c.charCodeAt(0)-64,0)-1;
  const headerIndex = rows => rows.findIndex(r=>r.some(v=>compact(v)==='交易时间')&&r.some(v=>/^(金额|金额[（(]元[）)])$/.test(compact(v))));
  function decodeCsv(buffer) {
    try { return new TextDecoder('utf-8',{fatal:true}).decode(buffer); }
    catch { return new TextDecoder('gb18030').decode(buffer); }
  }
  async function excelRows(bytes,zip,generic=false) {
    const book = await zip.loadAsync(bytes);
    const sst = await book.file('xl/sharedStrings.xml')?.async('string') ?? '';
    const shared = [...sst.matchAll(/<si(?:\s[^>]*)?>([\s\S]*?)<\/si>/g)].map(m=>runs(m[1]));
    for(const file of Object.keys(book.files).filter(n=>/^xl\/worksheets\/sheet\d+\.xml$/.test(n))) {
      const xml=await book.file(file).async('string');
      const rows=[...xml.matchAll(/<row(?:\s[^>]*)?>([\s\S]*?)<\/row>/g)].map(m=>{
        const row=[];
        for(const cell of m[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
          const addr=cell[1].match(/\br="([A-Z]+)\d+"/);
          if(!addr) continue;
          const kind=cell[1].match(/\bt="([^"]+)"/)?.[1], v=cell[2]?.match(/<v>([\s\S]*?)<\/v>/)?.[1]??'';
          row[column(addr[1])]=kind==='s'?shared[Number(v)]??'':kind==='inlineStr'?runs(cell[2]||''):xmlText(v);
        }
        return row;
      });
      if(generic ? documentHeader(rows)>=0 : headerIndex(rows)>=0) return rows;
    }
    throw Error(generic?'没有找到带日期、金额列的工作表。':'没有找到微信支付明细表。请选择微信支付导出的 XLSX。');
  }
  const dateNames=['日期','交易时间','交易日期','记账日期','时间','date','datetime'];
  const amountNames=['金额','金额(元)','金额（元）','交易金额','amount'];
  const documentHeader=rows=>rows.findIndex(r=>r.some(v=>dateNames.includes(compact(v).toLowerCase()))&&r.some(v=>amountNames.includes(compact(v).toLowerCase())));
  function markdownRows(text) {
    return text.split(/\r?\n/).filter(l=>l.trim().includes('|')).map(l=>
      l.trim().replace(/^\||\|$/g,'').split(/(?<!\\)\|/).map(x=>x.trim().replace(/\\\|/g,'|'))
    ).filter(row=>!row.every(x=>/^:?-+:?$/.test(x)));
  }
  async function wordParts(bytes,zip) {
    const book=await zip.loadAsync(bytes);
    const xml=await book.file('word/document.xml')?.async('string');
    if(!xml) throw Error('没有找到 Word 正文。请选择 .docx 文件。');
    const paras=block=>[...block.matchAll(/<w:p(?:\s[^>]*)?>([\s\S]*?)<\/w:p>/g)]
      .map(m=>[...m[1].matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g)].map(m=>xmlText(m[1])).join('')).filter(Boolean);
    const tables=[...xml.matchAll(/<w:tbl(?:\s[^>]*)?>([\s\S]*?)<\/w:tbl>/g)].map(t=>
      [...t[1].matchAll(/<w:tr(?:\s[^>]*)?>([\s\S]*?)<\/w:tr>/g)].map(r=>
        [...r[1].matchAll(/<w:tc(?:\s[^>]*)?>([\s\S]*?)<\/w:tc>/g)].map(c=>paras(c[1]).join(' '))));
    return {rows:tables.find(t=>documentHeader(t)>=0),text:paras(xml).join('\n')};
  }
  async function pdfParts(bytes,pdfjs) {
    const task=pdfjs.getDocument({data:new Uint8Array(bytes),disableFontFace:true,useSystemFonts:false,isEvalSupported:false});
    try {
      const pdf=await task.promise, pages=[], table=[];
      for(let p=1;p<=pdf.numPages;p++) {
        const page=await pdf.getPage(p), {items}=await page.getTextContent();
        pages.push(items.filter(i=>i.str).map(i=>i.str+(i.hasEOL?'\n':'')).join(''));
        const cells=items.filter(i=>i.str?.trim());
        const dateHeader=cells.find(i=>dateNames.includes(compact(i.str).toLowerCase())&&cells.some(a=>amountNames.includes(compact(a.str).toLowerCase())&&Math.abs(a.transform[5]-i.transform[5])<2));
        if(!dateHeader)continue;
        const y=dateHeader.transform[5];
        const cols=cells.filter(i=>Math.abs(i.transform[5]-y)<2).sort((a,b)=>a.transform[4]-b.transform[4]);
        const head=cols.map(i=>trim(i.str));
        if(table.length&&table[0].join('|')!==head.join('|'))continue;
        const lines=cells.filter(i=>i.transform[5]<y&&Math.abs(i.transform[4]-dateHeader.transform[4])<4&&Core.isDate(parseDate(i.str).slice(0,10)));
        if(!lines.length)continue;
        if(!table.length)table.push(head);
        for(const line of lines) {
          const row=cols.map(()=>[]);
          for(const i of cells.filter(c=>Math.abs(c.transform[5]-line.transform[5])<2).sort((a,b)=>a.transform[4]-b.transform[4])) {
            const col=cols.findLastIndex(h=>h.transform[4]<=i.transform[4]+3);
            if(col>=0)row[col].push(trim(i.str));
          }
          table.push(row.map(r=>r.join(' ')));
        }
      }
      return {text:pages.join('\n\n').trim(),rows:table};
    } finally { await task.destroy(); }
  }
  async function recognize(file,zip,getPdf) {
    const bytes=await file.arrayBuffer(), prefix=new TextDecoder().decode(bytes.slice(0,8));
    const table=rows=>{
      const head=documentHeader(rows);
      if(head<0) throw Error('没有识别到同时含日期和金额的表头。');
      return {kind:'table',name:file.name,headers:rows[head],rows:rows.slice(head+1)};
    };
    if(prefix.startsWith('PK')) {
      const book=await zip.loadAsync(bytes);
      if(book.file('word/document.xml')) {
        const word=await wordParts(bytes,zip);
        return word.rows?table(word.rows):{kind:'note',name:file.name,text:word.text};
      }
      if(book.file('xl/workbook.xml')) {
        const rows=await excelRows(bytes,zip,true), header=rows[documentHeader(rows)];
        if(header.includes('当前状态')&&header.includes('交易单号')) return {kind:'statement',provider:'微信',rows:platformRows(rows,'微信')};
        const result=table(rows);
        const dates=result.headers.map((v,i)=>dateNames.includes(compact(v).toLowerCase())?i:-1).filter(i=>i>=0);
        result.rows.forEach(r=>dates.forEach(i=>{if(/^\d{5}(?:\.\d+)?$/.test(trim(r[i])))r[i]=parseDate(r[i]);}));
        return result;
      }
      throw Error('压缩文件内没有找到 Excel 或 Word 文档。');
    }
    if(prefix.startsWith('%PDF-')) {
      const pdfjs=await getPdf(), {text,rows}=await pdfParts(bytes.slice(0),pdfjs);
      if(/记账日期/.test(text)&&/联机余额/.test(text)&&/招商银行|China Merchants Bank/i.test(text))
        return {kind:'statement',provider:'招商银行',rows:normalizeBank(await bankRows(bytes,pdfjs))};
      if(!text) throw Error('该 PDF 没有可提取文字。扫描件需要先做文字识别。');
      if(rows.length>1) return table(rows);
      return {kind:'note',name:file.name,text};
    }
    const text=decodeCsv(bytes), md=markdownRows(text);
    if(documentHeader(md)>=0) return table(md);
    if(/\.(md|markdown|txt)$/i.test(file.name)) return {kind:'note',name:file.name,text};
    const rows=Core.csvRows(text), head=documentHeader(rows);
    if(head>=0&&rows[head].some(v=>compact(v)==='交易订单号')&&rows[head].some(v=>compact(v)==='收/付款方式'))
      return {kind:'statement',provider:'支付宝',rows:platformRows(rows,'支付宝')};
    return table(rows);
  }
  async function makeWorkbook(sheets,Zip) {
    const xml=s=>String(s??'').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g,'').replace(/[<>&"']/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&apos;'})[c]);
    const book=new Zip();
    const manifest=sheets.map((_,i)=>`<Override PartName="/xl/worksheets/sheet${i+1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('');
    book.file('[Content_Types].xml',`<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${manifest}</Types>`);
    const relation='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
    const rels=body=>`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${body}</Relationships>`;
    book.file('_rels/.rels',rels(`<Relationship Id="rId1" Type="${relation}/officeDocument" Target="xl/workbook.xml"/>`));
    book.file('xl/_rels/workbook.xml.rels',rels(sheets.map((_,i)=>`<Relationship Id="rId${i+1}" Type="${relation}/worksheet" Target="worksheets/sheet${i+1}.xml"/>`).join('')));
    const main='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
    book.file('xl/workbook.xml',`<workbook xmlns="${main}" xmlns:r="${relation}"><sheets>${sheets.map(([name],i)=>`<sheet name="${xml(name)}" sheetId="${i+1}" r:id="rId${i+1}"/>`).join('')}</sheets></workbook>`);
    const columnName=index=>index<26?String.fromCharCode(65+index):columnName(Math.floor(index/26)-1)+columnName(index%26);
    sheets.forEach(([,rows],i)=>{
      const body=rows.map((cells,r)=>`<row r="${r+1}">${cells.map((v,c)=>{
        const address=columnName(c)+(r+1);
        return typeof v==='number'&&Number.isFinite(v)?`<c r="${address}"><v>${v}</v></c>`:`<c r="${address}" t="inlineStr"><is><t xml:space="preserve">${xml(v)}</t></is></c>`;
      }).join('')}</row>`).join('');
      book.file(`xl/worksheets/sheet${i+1}.xml`,`<worksheet xmlns="${main}"><sheetData>${body}</sheetData></worksheet>`);
    });
    return book.generateAsync({type:'uint8array',compression:'DEFLATE'});
  }
  async function bankRows(bytes,pdfjs) {
    const task=pdfjs.getDocument({data:new Uint8Array(bytes),disableFontFace:true,useSystemFonts:false,isEvalSupported:false,stopAtErrors:true});
    const rows=[];
    try {
      const pdf=await task.promise;
      for(let p=1;p<=pdf.numPages;p++) {
        const page=await pdf.getPage(p);
        const items=(await page.getTextContent()).items.filter(i=>i.str?.trim());
        const heading=items.find(i=>compact(i.str)==='记账日期');
        if(!heading) throw Error('PDF 页内未识别到招商银行流水表头。扫描件或其他模板需另行转换。');
        const labels=['记账日期','货币','交易金额','联机余额','交易摘要','对手信息'];
        const y=heading.transform[5];
        if(p===1) {
          const front=items.filter(i=>i.transform[5]>y).map(i=>i.str).join(' ');
          const masked=front.match(/(?:账\s*号|卡\s*号)\s*[：:]?\s*([\d*•·\s]{4,})/)?.[1]?.replace(/\s/g,'');
          rows.accountTail=masked?.match(/\d{4}$/)?.[0]||'';
        }
        const stops=labels.map(n=>items.find(i=>compact(i.str)===n&&Math.abs(i.transform[5]-y)<2)?.transform[4]);
        if(stops.some(x=>x===undefined)) throw Error('招商银行 PDF 列不完整，已停止导入。');
        const days=items.filter(i=>Core.isDate(trim(i.str))&&Math.abs(i.transform[4]-stops[0])<3&&i.transform[5]<y).sort((a,b)=>b.transform[5]-a.transform[5]);
        for(const day of days) {
          const parts=labels.map(()=>[]);
          const ty=day.transform[5];
          for(const i of items.filter(i=>Math.abs(i.transform[5]-ty)<2).sort((a,b)=>a.transform[4]-b.transform[4])) {
            const n=stops.findLastIndex(x=>i.transform[4]>=x-2);
            if(n>=0) parts[n].push(trim(i.str));
          }
          rows.push(parts.map(xs=>xs.join('')));
        }
      }
    } finally { await task.destroy(); }
    if(!rows.length) throw Error('没有读到银行流水，已停止导入。');
    if(rows.some(r=>r[1]!=='CNY'||!Number.isSafeInteger(Core.cents(r[2]))||!Number.isSafeInteger(Core.cents(r[3]))))
      throw Error('银行表存在未识别金额、余额或非人民币流水，已停止导入。');
    return rows;
  }
  function parseDate(v) {
    if (/^\d{5}(?:\.\d+)?$/.test(trim(v))) {
      const d=new Date(Date.UTC(1899,11,30)+Math.round(Number(v)*864e5));
      return d.toISOString().slice(0,19).replace('T',' ');
    }
    const m=trim(v).match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:\s+(\d\d:\d\d:\d\d))?/);
    return m?`${m[1]}-${m[2].padStart(2,'0')}-${m[3].padStart(2,'0')}${m[4]?' '+m[4]:''}`:'';
  }
  function platformRows(rows, provider) {
    const head=headerIndex(rows);
    if(head<0) throw Error(`没有识别出${provider}交易明细表头。`);
    const find=(...names)=>rows[head].findIndex(x=>names.includes(compact(x)));
    const wx=provider==='微信';
    const columns={
      time:find('交易时间'),kind:find(wx?'交易类型':'交易分类'),party:find('交易对方'),
      item:find('商品','商品说明'),direction:find('收/支','收支'),amount:find('金额(元)','金额（元）','金额'),
      method:find('支付方式','收/付款方式'),status:find('当前状态','交易状态'),
      order:find('交易单号','交易订单号'),merchantOrder:find('商户单号','商家订单号')
    };
    if(['kind','direction','amount','status'].some(k=>columns[k]<0)) throw Error('账单缺少交易类型、收支、金额或状态列。');
    return rows.slice(head+1).map((r,i)=>{
      const raw=Object.fromEntries(Object.entries(columns).map(([k,n])=>[k,cleanName(r[n])]));
      const time=parseDate(raw.time), date=time.slice(0,10);
      return {...raw,time,date,line:head+i+2,provider,amount:Core.cents(raw.amount)};
    }).filter(r=>Core.isDate(r.date));
  }
  const bankNames={'招行':'招商银行','工行':'工商银行','建行':'建设银行','农行':'农业银行','中行':'中国银行','邮储银行':'中国邮政储蓄银行'};
  const bankInfo=s=>{
    const m=compact(s).match(/(中国邮政储蓄银行|招商银行|工商银行|中国银行|建设银行|农业银行|交通银行|邮储银行|兴业银行|平安银行|中信银行|民生银行|广发银行|光大银行|浦发银行|招行|工行|建行|农行|中行)(?:储蓄卡|信用卡|银行卡)?[（(](\d{4})[）)]/);
    return m?{name:bankNames[m[1]]||m[1],digits:m[2]}:null;
  };
  const knownWallets={
    '零钱':['wx','微信零钱','wallet'],'零钱通':['wxf','微信零钱通','investment'],
    '账户余额':['ali','支付宝余额','wallet'],'余额':['ali','支付宝余额','wallet'],
    '余额宝':['alif','余额宝','investment'],'朝朝宝':['cmbf','招商银行 · 朝朝宝','investment'],
    '数字人民币':['ecny','数字人民币钱包','wallet']
  };
  const spendingRules=[
    ['教育学宿',/学宿费|学费|教育缴费|大学.*住宿费/],
    ['订阅与数字服务',/OpenAI|ChatGPT|Google|Apple\.com|Claude|订阅|AI.*会员|大模型|Pro\s*升级|GitHub/i],
    ['交通出行',/交通出行|铁路|12306|车票|滴滴|打车|出租|公交|地铁|客运|骑行|哈啰|青桔|高德打车|停车/],
    ['餐饮食品',/餐饮|餐厅|面馆|饭店|快餐|外卖|食堂|奶茶|汉堡|炸鸡|咖啡|小吃|美团外卖|食品|水果|早餐|晚餐|午餐|便利店|肯德基|瑞幸|蜜雪|华莱士|馒头|包子|米线|炸串|煎饼/],
    ['购物日用',/日用百货|家居家装|京东|淘宝|拼多多|商超|超市|百货|服饰|袜|文具/],
    ['文化休闲',/文化休闲|电影|门票|展览|景区/],
    ['住宿',/住宿|民宿|酒店|旅馆/],
    ['生活服务',/生活服务|家政|洗衣|洗澡|理发|缴费/]
  ];
  const categoryOf=r=>spendingRules.find(([,rx])=>rx.test(`${r.kind} ${r.party} ${r.item}`))?.[0]||'待分类';
  function prepare(input) {
    const accounts=new Map(), audit=[], entries=[];
    const all=input.flatMap(source=>source.rows);
    const cmbDigitsKey=all.find(r=>r.provider==='招商银行'&&r.accountTail)?.accountTail||'';
    const hasBank=input.some(s=>s.provider==='招商银行');
    const add=(key,name,kind)=>{
      const id=`statement:${key}`;
      if(!accounts.has(id)) accounts.set(id,{id,name,kind,opening:0,unverified:true});
      return id;
    };
    const cmb=()=>{
      const id=add('cmb','招商银行 · 账单账户','bank');
      if(cmbDigitsKey)accounts.get(id).bankTail=cmbDigitsKey;
      return id;
    };
    const wallet=method=>{
      const a=knownWallets[compact(method)];
      return a?add(...a):'';
    };
    const getAccount=method=>{
      const b=bankInfo(method);
      if(b) {
        if(hasBank&&b.name==='招商银行'&&b.digits===cmbDigitsKey) return cmb();
        return add(`bank-${b.name}-${b.digits}`,`${b.name} · ${b.digits}`,/信用卡/.test(method)?'credit':'bank');
      }
      return wallet(method);
    };
    const addRef=(r,occurrence)=>{
      const key=r.order?`${r.provider}:order:${r.order}:${r.kind}:${r.direction}:${r.amount}`:
        JSON.stringify([r.provider,r.time,r.kind,r.direction,r.amount,r.status,r.method,r.party,r.item,r.balance??null,occurrence]);
      return {key,provider:r.provider,line:r.line};
    };
    const occurrences=new Map(), seen=new Set();
    const raw=[];
    for(const r of all) {
      const sig=JSON.stringify([r.provider,r.time,r.kind,r.amount,r.party,r.method,r.direction,r.balance]);
      const n=(occurrences.get(sig)||0)+1; occurrences.set(sig,n);
      const ref=addRef(r,n);
      if(seen.has(ref.key)) { audit.push({...r,ref,state:'excluded',reason:'同一来源的交易号重复'}); continue; }
      seen.add(ref.key); raw.push({...r,ref});
    }
    const make=(r,type,account,category,to='')=>({id:Core.id(),date:r.date,time:r.time,type,account,amount:Math.abs(r.amount),category,memo:[r.party,r.item].filter(Boolean).filter((v,i,all)=>all.indexOf(v)===i).join(' · ').slice(0,300),to,refs:[r.ref]});
    const classified=[];
    for(const r of raw) {
      const put=(type,account,category,to='')=>classified.push({r,entry:make(r,type,account,category,to)});
      const flag=(state,reason)=>audit.push({...r,state,reason});
      if(!Number.isSafeInteger(r.amount)) {flag('review','金额未识别');continue;}
      if(!r.amount||/交易关闭|支付失败|已撤销|交易取消|待支付/.test(r.status)) {flag('excluded',!r.amount?'零金额':'关闭、撤销或未完成');continue;}
      if(r.provider==='招商银行') {
        const account=cmb(), inwards=r.amount>0;
        if(/朝朝宝/.test(r.kind)) {
          const fund=wallet('朝朝宝'); put('transfer',inwards?fund:account,'账户互转',inwards?account:fund);
        } else if(/数币兑/.test(r.kind)) {
          const fund=wallet('数字人民币'); put('transfer',inwards?fund:account,'账户互转',inwards?account:fund);
        } else if(inwards&&/退款|退货/.test(r.kind)) put('refund',account,/境外/.test(r.kind)?'境外线上交易':'待分类');
        else if(!inwards&&/退货冲正/.test(r.kind)) put('expense',account,'境外线上交易');
        else if(!inwards&&/快捷支付|消费/.test(r.kind)) put('expense',account,/境外/.test(r.kind)?'境外线上交易':categoryOf(r));
        else if(inwards&&/鼓励金/.test(r.kind)) put('income',account,'其他非自主收入');
        else put(inwards?'otherIn':'otherOut',account,'个人往来');
        continue;
      }
      const wx=r.provider==='微信', method=getAccount(r.method);
      const bank=getAccount(`${r.kind} ${r.item}`);
      const defaultWallet=wallet(wx?'零钱':'账户余额');
      if(wx&&r.kind.includes('转入零钱通')) {put('transfer',defaultWallet,'账户互转',wallet('零钱通'));continue;}
      if(wx&&r.kind.includes('零钱通转出')) {
        const dest=bank||(/到零钱$/.test(r.kind)?defaultWallet:method);
        if(dest&&dest!==wallet('零钱通')) put('transfer',wallet('零钱通'),'账户互转',dest);
        else flag('review','零钱通转出账户未识别');
        continue;
      }
      if(wx&&/零钱提现|零钱充值/.test(r.kind)) {
        const target=method||bank;
        if(!target||target===defaultWallet) flag('review','提现或充值的银行卡未识别');
        else if(r.kind.includes('提现')) put('transfer',defaultWallet,'账户互转',target);
        else put('transfer',target,'账户互转',defaultWallet);
        continue;
      }
      if(!wx&&/账户存取|投资理财/.test(r.kind)&&r.direction==='不计收支') {
        if(/余额宝/.test(r.item)&&/转入|转出/.test(r.item)&&method===defaultWallet) {
          const fund=wallet('余额宝'), inward=/转入/.test(r.item);
          put('transfer',inward?defaultWallet:fund,'账户互转',inward?fund:defaultWallet);
        } else flag('review','支付宝存取或理财流动，账户关系待核对');
        continue;
      }
      if(/退款/.test(r.kind)||r.status==='退款成功') {
        const account=method||add(`refund-${r.provider}`,`${r.provider} · 退款去向待确认`,'wallet');
        if(/转账-退款/.test(r.kind)) put('otherIn',account,'个人往来退款');
        else put('refund',account,categoryOf(r));
      } else if(r.direction==='收入') {
        put('otherIn',method||defaultWallet,'个人往来');
      } else if(r.direction==='支出'&&/转账|红包|群收款|群红包/.test(r.kind)) {
        put('otherOut',method||defaultWallet,'个人往来');
      } else if(r.direction==='支出'&&method) {
        put('expense',method,categoryOf(r));
      } else flag('review','用途或支付账户未识别');
    }
    const bankRows=classified.filter(x=>x.r.provider==='招商银行');
    const walletRows=classified.filter(x=>x.r.provider!=='招商银行');
    const dayDiff=(a,b)=>Math.abs(+Core.parseDate(a)-+Core.parseDate(b))/864e5;
    const signed=(e,account)=>e.type==='transfer'?(e.account===account?-1:e.to===account?1:0):
      e.account!==account?0:['income','refund','otherIn'].includes(e.type)?1:-1;
    const candidate=(b,w)=>{
      const id='statement:cmb';
      if(b.entry.amount!==w.entry.amount||signed(b.entry,id)!==signed(w.entry,id)||!signed(w.entry,id))return false;
      if(dayDiff(b.r.date,w.r.date)>(w.entry.type==='transfer'?2:1))return false;
      if(w.entry.type==='transfer')return /网联收款|快捷支付/.test(b.r.kind);
      return w.entry.type===b.entry.type&&/快捷支付|快捷退款/.test(b.r.kind);
    };
    const choices=new Map(bankRows.map(b=>[b,walletRows.filter(w=>candidate(b,w))]));
    const linked = new Set();
    const merge=(b,w,reason,state='merged')=>{
      w.entry.refs.push(b.r.ref); linked.add(w);
      b.state=state; b.reason=reason; b.linkedId=w.entry.id;
    };
    const groups=new Map();
    for(const b of bankRows) {
      const hits=choices.get(b);
      if(!hits.length||!hits.every(w=>w.entry.type==='transfer'&&w.r.date===b.r.date)) continue;
      const key=JSON.stringify([b.r.date,b.r.amount,b.r.kind]);
      if(!groups.has(key)) groups.set(key,[]);
      groups.get(key).push(b);
    }
    for(const batch of groups.values()) {
      if(batch.length<2) continue;
      const hits=choices.get(batch[0]);
      if(hits.length!==batch.length||!batch.every(b=>choices.get(b).length===hits.length&&hits.every(w=>choices.get(b).includes(w)))) continue;
      if(!hits.every(w=>w.entry.account===hits[0].entry.account&&w.entry.to===hits[0].entry.to&&w.r.provider===hits[0].r.provider)) continue;
      batch.forEach((b,i)=>merge(b,hits[i],'同日同向同额组的两侧笔数一致；组内逐笔顺序未核实'));
    }
    for(const b of bankRows) {
      if(b.state) continue;
      const hits=choices.get(b);
      if(!hits.length) continue;
      const w=hits[0];
      const mutuallyUnique=hits.length===1&&bankRows.filter(x=>choices.get(x).includes(w)).length===1;
      const channel=b.r.party.includes('微信')||b.r.party.includes('财付通')?'微信':b.r.party.includes('支付宝')?'支付宝':'';
      const parties=[b.r.party,w.r.party].map(x=>compact(x).replace(/[()（）*＊·-]/g,''));
      const merchant=parties.every(x=>x.length>=3)&&(parties[0].includes(parties[1])||parties[1].includes(parties[0]));
      const consistent=!channel||channel===w.r.provider;
      const evidence=consistent&&(channel===w.r.provider||merchant||b.r.date===w.r.date);
      if(mutuallyUnique&&evidence&&!linked.has(w)) {
        merge(b,w,channel===w.r.provider?'账户、金额、方向和支付渠道匹配':merchant?'账户、金额、方向和商户匹配':'同一绑定账户、同日、同金额、同方向，双方唯一');
      } else {
        b.state='review'; b.reason='银行卡与平台存在候选重合，暂缓计入，避免重复';
      }
    }
    for(const b of bankRows.filter(b=>!b.state&&b.r.amount>0&&/网联收款/.test(b.r.kind))) {
      const matches=walletRows.filter(w=>!linked.has(w)&&w.entry.type==='transfer'&&w.entry.to==='statement:cmb'
        &&w.r.date===b.r.date&&w.entry.amount>b.r.amount&&w.entry.amount-b.r.amount<=Math.min(50,b.r.amount*.005));
      if(matches.length!==1) continue;
      const w=matches[0], diff=w.entry.amount-b.r.amount;
      w.entry.amount=b.r.amount;
      merge(b,w,`同日提现的实收少 ${Core.money(diff)}；按银行实收展示转账，差额性质待确认`,'variance');
    }
    const openRows=raw.filter(r=>r.provider==='招商银行');
    let bankCheck=null;
    if(openRows.length) {
      const sorted=openRows.slice().sort((a,b)=>a.date.localeCompare(b.date));
      const opening=sorted[0].balance-sorted[0].amount;
      let running=opening, breaks=0;
      for(const r of sorted) {running+=r.amount;if(running!==r.balance)breaks++;}
      const last=sorted.at(-1);
      const bankAccount=accounts.get(cmb());
      const posted=classified.filter(x=>!x.state).reduce((s,x)=>s+signed(x.entry,bankAccount.id)*x.entry.amount,0);
      bankCheck={opening,closing:last.balance,date:last.date,breaks,ledgerDifference:opening+posted-last.balance,accountMatched:Boolean(cmbDigitsKey)};
      if(!breaks&&!bankCheck.ledgerDifference) Object.assign(bankAccount,{opening,unverified:false,knownOn:last.date});
    }
    for(const x of classified) {
      if(!x.state) entries.push(x.entry);
      audit.push({...x.r,state:x.state||'posted',reason:x.reason||'',entryId:x.linkedId||(!x.state?x.entry.id:null)});
    }
    const summary={accounts:[...accounts.values()],entries,audit,bankCheck,sources:input.map(s=>({provider:s.provider,rows:s.rows.length,
      from:s.rows.map(r=>r.date).sort()[0],to:s.rows.map(r=>r.date).sort().at(-1)}))};
    return summary;
  }
  function normalizeBank(rows) {
    return rows.map(([date,,value,balance,kind,party],i)=>({provider:'招商银行',date,time:date,line:i+1,amount:Core.cents(value),balance:Core.cents(balance),kind,party,item:'',method:'',status:'已入账',direction:value.startsWith('-')?'支出':'收入',order:'',accountTail:rows.accountTail||''}));
  }
  return {excelRows,bankRows,decodeCsv,platformRows,normalizeBank,prepare,headerIndex,recognize,makeWorkbook};
})();
