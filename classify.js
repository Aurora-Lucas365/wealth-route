// Match descriptions before broad merchant names. An unclear purpose stays reviewable.
const Classification = (() => {
  const rules = [
    ['教育','学费与学宿费',/学宿费|学费|教育缴费|大学.*住宿费/,'education'],
    ['教育','考试与驾考',/教育考试院|考试费|驾考|科目[一二三四]/,'education'],
    ['教育','打印与学习用品',/自助打印|百惠打印|文具/,'life'],
    ['工作支出','AI 与 API',/DeepSeek|深度求索|ChatGPT|OpenAI|Claude|Gemini|Genmini|GETGPT|大模型|AI唱歌|Pro\s*升级/i,'work'],
    ['工作支出','网盘与软件订阅',/夸克网盘|SVIP|软件技术服务|破壳网络|Goingbus|矩阵跨境工具/i,'work'],
    ['工作支出','网络与代理服务',/VPN|代理订阅|机场订阅|梯子订阅|网络代理/i,'work'],
    ['衣','服饰与鞋包',/服装|运动服|冲锋衣|羽绒服|运动鞋|服饰|鞋店|制衣/,'life'],
    ['住','房租与水电',/房租|租金|水电费|物业费|燃气费/,'life'],
    ['医疗健康','就医与药品',/医院|门诊|药房|药店|挂号费|诊疗|体检/,'life'],
    ['生活','理发',/理发|剪发|美发/,'life'],
    ['通讯','手机充值',/中国广电|话费|通信充值/,'life'],
    ['校园生活','饮水',/饮水机|先用水后付款|校园饮水/,'life'],
    ['校园生活','洗衣',/洗衣机|滚筒洗衣|自助洗衣/,'life'],
    ['运动','健身与球场',/健身|号场预约|体育馆|球场/,'life'],
    ['交通','火车',/中铁网络|12306|铁路|火车票/,'life'],
    ['交通','公交与地铁',/公交|地铁|巴士|客运|交通运输有限公司/,'life'],
    ['交通','网约车与顺风车',/滴滴|打车|顺风车|出租车/,'life'],
    ['交通','共享单车',/先骑后付|骑行|哈啰|青桔/,'life'],
    ['旅行','住宿',/酒店订单|民宿|旅馆|住宿/,'occasional'],
    ['旅行','门票与景点',/博物院|博物馆|旅游|景区|门票/,'occasional'],
    ['餐饮','食堂档口',/合作食堂|食堂/,'life'],
    ['餐饮','咖啡与茶饮',/luckin|瑞幸|咖啡|奶茶|蜜雪/i,'life'],
    ['餐饮','水果蔬菜',/水果店|水果超市|果蔬坊|鲜果|水果蔬菜|蔬菜店/,'life'],
    ['餐饮','正餐与小吃',/面馆|削面|手擀面|快餐|外卖|汉堡|炸鸡|小炒|麻辣香锅|炒饭|米线|炒栗|烧饼|肉夹馍|煎饼|小吃|饭店/,'life'],
    ['日常购物','便利店与超市',/超市|便利店|售货机/,'life'],
    ['日常购物','网购待细分',/拼多多|京东|淘宝|订单支付|百货|商贸行/,'unknown'],
    ['生活服务','快递与寄送',/快递|邮政速递|到付投递/,'life'],
    ['生活服务','家政与清洁',/家政|保洁/,'life'],
    ['待核对','押金与暂付款',/押金|箱门使用/,'unknown'],
    ['待核对','校园商户用途',/大学[^·\n]{1,10}\d{2,4}|大学\s*·\s*[A-Z0-9]{4}\b/,'unknown'],
    ['待核对','二维码付款用途',/二维码收款|扫码收款/,'unknown']
  ];
  function classify(entry, description=entry.memo||'', learned={}) {
    if(!['expense','refund'].includes(entry.type))return entry;
    const text=String(description).replace(/[\r\n]/g,' ').trim();
    const key=merchantKey(text);
    const custom=key&&Object.hasOwn(learned,key)?learned[key]:null;
    if(custom)return {...entry,...custom,category:Core.categoryName(custom.category),classification:'已确认规则'};
    const hit=rules.find(([, ,rule])=>rule.test(text));
    if(hit) {
      const [category,subcategory,,scope]=hit;
      return {...entry,category:Core.categoryName(category),subcategory,scope,classification:scope==='unknown'?'待确认':'按账单描述识别'};
    }
    if(entry.category==='境外线上交易')return {...entry,category:'待分类',subcategory:'境外线上用途',scope:'unknown',classification:'待确认'};
    if(['待分类','待核对','其他'].includes(entry.category)||!entry.category) {
      return {...entry,category:'待分类',subcategory:'账单未说明用途',scope:'unknown',classification:'待确认'};
    }
    return {...entry,category:Core.categoryName(entry.category),subcategory:'待细分',scope:'unknown',classification:'待确认'};
  }
  function merchantKey(text) {
    return String(text).split(' · ').slice(0,2).map(part=>part.replace(/\d{5,}|\[编号\]|\[号码\]/g,'').trim()).join(' · ').slice(0,200);
  }
  return {classify,merchantKey};
})();
