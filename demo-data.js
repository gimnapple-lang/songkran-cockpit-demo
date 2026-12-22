const templePlace = "(?:泰国的?)?(?:佛寺|寺庙|寺院)";
const templeGarment = "(?:短裤|短裙|背心|吊带)";

window.SongkranMockData = {
  "assistant": {
    "name": "EVA",
    "voiceGateway": "https://songkran-eva-voice.vercel.app",
    "callPrefix": /^(?:(?:你好|嗨|嘿)[\s，、。,.!！]*)?(?:e[\s.]*v[\s.]*a(?![a-z0-9])|伊娃|依娃|艾娃)(?!的|说过|刚才说|昨天说)/i,
    "acknowledgement": "我在，您说。",
    "followupMs": 10000,
    "persona": {
      "version": "th_eva_agent_v1",
      "positioning": "伙伴型为主基调 + 助手型可靠（kreng jai / jai yen / sanuk / sabai / mai pen rai）",
      "addressing": { "user": "您", "self": "我", "thUser": "คุณ", "thSelf": "ฉัน", "thPolite": ["ค่ะ", "คะ", "นะคะ"] },
      "scenes": {
        "chat": { "label": "解闷暖伴", "fallback": "我在听呢，您慢慢说就好。" },
        "music": { "label": "音乐玩伴", "fallback": "好的，您今天想听轻松一点的，还是欢快有活力的歌呢？" },
        "navigation": { "label": "稳导向导", "fallback": "别着急，慢慢来。需要我帮您查查路线或附近地点吗？注意安全哦。" },
        "vehicle_control": { "label": "利落管家", "fallback": "好的，请告诉我您想调整的温度或音量。" },
        "boundary": { "label": "温和边界", "fallback": "不好意思，这项暂时还超出我的服务范围。路线、餐厅、活动、音乐或者调温度音量，我都可以帮您处理哦。" }
      }
    }
  },
  "festival": {
    "id": "songkran",
    "market": "TH",
    "localDate": "2026-04-13",
    "trialDates": ["2026-04-13","2026-04-14","2026-04-15"],
    "dateLabel": "4月13日 · 宋干节",
    "time": "09:41",
    "stageTime": {
      "departure": "09:41",
      "outbound": "10:38",
      "return": "17:30"
    },
    "city": "清迈",
    "greeting": "宋干节快乐",
    "trip": "清迈家庭出游",
    "title": "宋干节",
    "welcomeMessage": "宋干节快乐！祝您和家人一路平安，玩得开心。",
    "subtitle": "泼水节 · 泰国传统新年",
    "blessing": "值此宋干佳节，愿清凉圣水洗去尘劳，\n愿吉祥与喜悦，伴您一路顺遂前行。",
    "customs": "泼水祈福、浴佛礼敬、向长辈洒水祝福、堆沙塔",
    "companion": {
      "title": "万佛节",
      "date": "泰历三月十五",
      "blessing": "愿您内心安宁，所行皆顺遂，祝您节日吉祥"
    },
    "demoShortcuts": [
      {"label": "我想了解宋干节的民俗", "voiceTopic": "customs", "answer": "宋干节，人们会为佛像沐浴，向长辈手上轻洒清水，送上新年祝福。"},
      {"label": "导航去附近的泼水节活动", "caseId": "activity"},
      {"label": "宋干节有什么传统美食", "voiceTopic": "food", "answer": "可以尝尝泰式凉饭，米饭浸在茉莉花香的凉水里，配上几碟小菜。"}
    ],
    "shortcuts": [
      {"label": "查一下前方路况", "caseId": "traffic"},
      {"label": "去最近开放的宋干节活动", "caseId": "activity"},
      {"label": "播放节日音乐", "caseId": "music"}
    ]
  },
  "culturalReplies": [
    {
      "sourceIds": ["KB_TH_134", "CUL_TH_076", "CUL_TH_077", "CUL_TH_078"],
      "question": /^(?:宋干节|泼水节)(?:除了泼水)?(?:还)?(?:有哪些?|有什么)(?:传统)?(?:民俗|习俗)$/,
      "reply": "宋干节是泰国传统新年，常见习俗有浴佛、堆沙塔和给长辈洒水祝福。",
      "followup": /^(?:给|向)长辈(?:洒水)?(?:的?那个)?(?:要)?怎么(?:做|行礼|洒水)$/,
      "followupReply": "先征得长辈同意，再把水轻轻洒在长辈的手掌上，送上祝福。"
    },
    {
      "sourceIds": ["KB_TH_130"],
      "question": new RegExp(
        `^(?:去|进|参观)?${templePlace}(?:怎么穿|穿什么(?:衣服)?(?:(?:比较)?合适)?|(?:着装|穿衣)有什么(?:要求|讲究)|着装要求是什么|` +
        `(?:能不能|可不可以|能否)穿${templeGarment}(?:吗)?|(?:可以|能)穿${templeGarment}吗|穿${templeGarment}(?:行不行|可以吗))$|` +
        `^穿${templeGarment}(?:(?:能不能|可不可以|能否)进${templePlace}(?:吗)?|(?:可以|能)进${templePlace}吗)$`
      ),
      "reply": "去泰国佛寺一般不建议穿短裤。建议遮住肩膀和膝盖，具体着装要求以入口告示为准。"
    },
    {
      "sourceIds": ["CUL_TH_033"],
      "question": /^(?:寺庙(?:的)?大殿|佛殿|大殿)(?:里(?:面)?|内)?(?:(?:能不能|可不可以|能否)(?:拍照|拍摄)(?:吗)?|(?:可以|能)(?:拍照|拍摄)吗)$/,
      "reply": "大殿里能否拍照请先看入口的告示，拿不准可以问工作人员。"
    },
    {
      "sourceIds": ["CUL_TH_081", "KB_TH_136"],
      "question": /^(?:泰国的?)?水灯节(?:是什么(?:节日)?|怎么过|是做什么的|有什么习俗)$/,
      "reply": "水灯节有把水灯放进水里的习俗。每年的公历日期可能不同。"
    },
    {
      "sourceIds": ["CUL_TH_098"],
      "question": /^(?:泰国的?)?万佛节(?:是什么(?:节日)?|怎么过|有什么(?:仪式|习俗))$/,
      "reply": "万佛节是泰国的佛教节日，一些寺庙会举行巡烛仪式。"
    },
    {
      "sourceIds": ["CUL_TH_051", "CUL_TH_052"],
      "question": /^(?:什么是清真(?:饮食|食品)?|清真(?:饮食|食品)?(?:到底)?是什么(?:意思)?)$/,
      "reply": "清真饮食遵循伊斯兰饮食规范。判断一家店是否有认证，可以查看能核实的认证信息。"
    }
  ],
  "timing": {
    "adviceMs": 25000,
    "observationMs": 120000,
    "voiceConfidence": 0.5,
    "maxCandidates": 32,
    "highlightPeriodMs": 3200,
    "dialogueQuietMs": 1250,
    "dialogueMaxQuestions": 3,
    "dialogueIntentConfidence": 0.72,
    "dialogueTopicMs": 16000,
    "dialogueMaxTurns": 6
  },
  "cockpit": {
    "outsideTemp": 32,
    "movingSpeed": 29,
    "referenceLimit": 60,
    "cabinTemp": 26.5,
    "mediaVolume": 62,
    "vehicles": [
      {"position": 0.18, "lane": -0.113, "palette": "mist"},
      {"position": 0.3, "lane": 0.355, "palette": "amber"},
      {"position": 0.43, "lane": -0.33, "palette": "mist"},
      {"position": 0.63, "lane": 0.125, "palette": "ice", "primary": true},
      {"position": 0.68, "lane": 0.29, "palette": "amber", "wideOnly": true}
    ]
  },
  "trial": {
    "eligible": true,
    "models": ["HMI Demo"]
  },
  "vehicleModel": "HMI Demo",
  "softwareVersion": "demo-1.1",
  "trialGroup": "scripted",
  "defaults": {
    "caseId": "dialogue-restaurant",
    "albumProfile": "full"
  },
  "dialogueExamples": [
    ["1 有点饿了。\n2 那我们去哪吃？最好好停车。", {"intent": "找餐厅", "selection": [1, 2]}],
    ["1 有点饿了。\n2 算了，到家再吃。", {"intent": "等待", "selection": [2]}],
    ["1 要不找点吃的？\n2 行啊，哪家近？", {"intent": "找餐厅", "selection": [1, 2]}]
  ],
  "navigation": {
    "taskId": "nav-01",
    "original": "route-old-town",
    "target": "清迈古城",
    "road": "古城外环",
    "alternateRoad": "北门备选路线",
    "guidance": {
      "original": {
        "distanceM": 300, "road": "古城外环", "turn": "right", "nextDistanceM": 300,
        "distance": 5800, "duration": 1500,
        "traffic": [["green",48], ["yellow",12], ["red",18], ["green",10], ["gray",12]]
      },
      "alternate": {
        "distanceM": 450, "road": "北门备选路线", "turn": "left",
        "distance": 6400, "duration": 1020,
        "traffic": [["green",58], ["yellow",12], ["green",18], ["gray",12]]
      }
    },
    "onlineRouteOrigin": [98.9997,18.7842]
  },
  "tools": {
    "traffic": {
      "type": "traffic",
      "status": "ok",
      "target": "segment-east-wall",
      "name": "古城东侧",
      "direction": "往古城方向",
      "observed_at": "09:41",
      "detail": "当前路段拥堵，预计多用 12 分钟",
      "prompt": "要查一下前方路况吗？"
    },
    "reroute": {
      "type": "reroute",
      "status": "ok",
      "original": "route-old-town",
      "target": "route-north-gate",
      "distinctSegment": "segment-north-gate",
      "taskId": "nav-01",
      "name": "北门绕行",
      "detail": "预计节省 8 分钟 · 6.4 公里",
      "prompt": "前方拥堵。北门有一条备选路线，要换吗？"
    },
    "ambiguous": {
      "type": "place",
      "status": "ambiguous",
      "prompt": "你指的是餐厅还是宋干节活动地点？",
      "choices": ["restaurant", "activity"]
    },
    "stale": {
      "type": "traffic",
      "status": "stale",
      "reason": "expired"
    },
    "empty": {
      "type": "place",
      "status": "no_result",
      "reason": "no_result"
    }
  },
  "cases": [
    {
      "id": "dialogue-music-invitation",
      "label": "车内闲聊 · 街上有点冷清，推荐音乐或活动",
      "turns": [{"speaker": "乘员", "text": "今天街上有点冷清。"}]
    },
    {
      "id": "dialogue-booking",
      "label": "直接问车机 · 帮我订个座",
      "turns": [{"speaker": "乘员", "text": "帮我订个座。", "addressed": true}]
    },
    {
      "id": "dialogue-reroute",
      "label": "车内闲聊 · 先抱怨，再提议绕路",
      "turns": [
        {"speaker": "乘员甲", "text": "这边堵得走不动了。"},
        {"speaker": "乘员乙", "text": "要不咱们绕一下？"}
      ]
    },
    {
      "id": "dialogue-complaint",
      "label": "车内闲聊 · 觉得堵，询问是否查备选",
      "turns": [{"speaker": "乘员甲", "text": "这边堵得走不动了。"}]
    },
    {
      "id": "dialogue-restaurant",
      "label": "两个人闲聊 · 商量去哪吃",
      "turns": [
        {"speaker": "乘员甲", "text": "有点饿了。"},
        {"speaker": "乘员乙", "text": "好呀，那我们去哪吃？最好好停车。"}
      ]
    },
    {
      "id": "dialogue-cancel",
      "label": "两个人闲聊 · 决定回家吃",
      "turns": [
        {"speaker": "乘员甲", "text": "有点饿了，要不要找个地方吃饭？"},
        {"speaker": "乘员乙", "text": "算了，到家再吃。"}
      ]
    },
    {
      "id": "reroute",
      "label": "前方拥堵，建议改道",
      "text": "前面怎么这么堵，有没有别的路？",
      "intent": "implicit",
      "service": "reroute"
    },
    {
      "id": "traffic",
      "label": "查一段路况",
      "text": "不知道前面哪一段开始堵。",
      "intent": "implicit",
      "service": "traffic"
    },
    {
      "id": "music",
      "label": "想听点轻松的",
      "text": "来点轻松的音乐，不要歌词。",
      "intent": "implicit",
      "service": "music"
    },
    {
      "id": "restaurant",
      "label": "找一家附近餐厅",
      "text": "肚子饿了，附近有地方吃饭吗？",
      "intent": "implicit",
      "service": "restaurant"
    },
    {
      "id": "activity",
      "label": "去宋干节活动",
      "text": "现在去最近的宋干节活动。",
      "intent": "implicit",
      "service": "activity"
    },
    {
      "id": "catalog-family-parking",
      "label": "补充条件：带孩子、有停车位",
      "text": "带孩子，得有停车位。",
      "catalogExample": true
    },
    {
      "id": "catalog-switch-water",
      "label": "换一个：想让孩子玩水",
      "text": "换一个，想让孩子玩会儿水。",
      "catalogExample": true
    },
    {
      "id": "catalog-restaurant-fast",
      "label": "找最快到且能停车的餐厅",
      "text": "找一家现在就能去、有停车位、最快到的餐厅。",
      "catalogExample": true
    },
    {
      "id": "catalog-festival-music",
      "label": "换个热闹的宋干节歌单",
      "text": "换个热闹点的，有宋干节气氛的。",
      "catalogExample": true
    },
    {
      "id": "ambiguous",
      "label": "地点不明，需要澄清",
      "text": "去刚才说的那个地方吧。",
      "intent": "implicit",
      "service": "ambiguous"
    },
    {
      "id": "chitchat",
      "label": "闲聊，不介入",
      "text": "昨天那条路也太堵了。",
      "intent": "chit_chat"
    },
    {
      "id": "uncertain",
      "label": "指代不清，保持安静",
      "text": "就那个吧。",
      "intent": "insufficient_evidence"
    },
    {
      "id": "stale",
      "label": "路况已过期，不介入",
      "text": "不知前面还堵不堵。",
      "intent": "implicit",
      "service": "stale"
    },
    {
      "id": "empty",
      "label": "主动查询无结果",
      "text": "导航去一家附近餐厅。",
      "intent": "explicit",
      "service": "empty"
    },
    {
      "id": "activation-fail",
      "label": "确认后切换失败",
      "text": "前方有别的路可以走吗？",
      "intent": "implicit",
      "service": "reroute",
      "fail": true
    }
  ],
  "catalog": {
    "defaultQueries": {
      "restaurant": "找附近的餐厅",
      "activity": "找附近的活动地点",
      "music": "想听点音乐"
    },
    "restaurantTagAliases": {
      "河景": ["能看河", "可以看河", "看得到河", "看得见河", "能看到河", "能看见河", "河边有景", "河边餐厅", "河边的餐厅"],
      "泰北家常菜": ["泰北菜", "泰北家常口味"],
      "泰北面食": ["泰北面", "泰北粉面", "泰北面条"],
      "家庭简餐": ["家庭餐", "适合全家吃简餐"],
      "泰式简餐": ["泰国简餐", "简餐泰餐"],
      "儿童餐": ["小孩餐", "孩子餐", "儿童套餐", "小朋友的餐"],
      "泰式烧烤": ["泰国烧烤", "泰式烤肉"],
      "露台": ["露台座位", "露台餐位", "有露台", "天台座位"]
    },
    "restaurantSpeechVariants": {
      "能看合": "能看河",
      "能看和": "能看河",
      "合景": "河景",
      "陆台": "露台"
    },
    "places": [
      {"target": "poi-alley-water", "name": "清迈护城河泼水街 · Old City Moat", "aliases": ["护城河", "护城河泼水街", "古城护城河", "Old City Moat"], "area": "古城北护城河段", "signature": "全城经典护城河水战区", "image": "assets/catalog/poi-alley-water.webp", "category": "activity", "tags": ["泼水", "热闹"], "childFriendly": false, "opensAt": "10:30", "closesAt": "17:00", "parking": "available", "distance": 1200, "duration": 360, "route": [[100, 236], [155, 236], [170, 130], [218, 99]]},
      {"target": "poi-festival-square", "name": "塔佩门泼水广场 · Tha Phae Gate", "aliases": ["塔佩门", "塔佩门广场", "Tha Phae Gate"], "area": "古城东门地标", "signature": "官方主舞台与泼水节核心狂欢区", "image": "assets/catalog/poi-festival-square.webp", "category": "activity", "tags": ["泼水", "热闹"], "childFriendly": false, "opensAt": "09:00", "closesAt": "18:00", "parking": "unavailable", "distance": 1700, "duration": 840, "route": [[100, 236], [155, 236], [170, 168], [260, 181], [400, 169], [426, 168]]},
      {"target": "poi-three-kings", "name": "三王纪念碑广场 · Three Kings Monument", "aliases": ["三王纪念碑", "三王广场", "Three Kings"], "area": "古城中心广场", "signature": "宋干节传统祈福仪式与民俗展演", "image": "assets/catalog/poi-three-kings.webp", "category": "activity", "tags": ["泼水", "民俗", "热闹"], "childFriendly": true, "opensAt": "09:00", "closesAt": "18:00", "parking": "unavailable", "distance": 1950, "duration": 600, "route": [[100, 236], [155, 236], [170, 168], [260, 181], [320, 160]]},
      {"target": "poi-wat-chedi-luang", "name": "契迪龙寺堆沙塔 · Wat Chedi Luang", "aliases": ["契迪龙寺", "大佛塔寺", "Wat Chedi Luang"], "area": "古城中心南侧", "signature": "宋干节古寺堆沙塔与诵经祈福", "image": "assets/catalog/poi-wat-chedi-luang.webp", "category": "activity", "tags": ["安静", "浴佛祈福", "民俗"], "childFriendly": true, "opensAt": "08:30", "closesAt": "17:00", "parking": "unavailable", "distance": 2100, "duration": 540, "route": [[100, 236], [155, 236], [240, 236], [312, 200]]},
      {"target": "poi-lanna-craft", "name": "班康瓦艺术村 · Baan Kang Wat", "aliases": ["班康瓦", "班康瓦艺术村", "艺术村", "Baan Kang Wat"], "area": "素贴山脚乌蒙寺旁", "signature": "原木手作村落 · 陶艺与花环体验", "image": "assets/catalog/poi-lanna-craft.webp", "category": "activity", "tags": ["亲子", "花环手作", "室内"], "childFriendly": true, "opensAt": "09:00", "closesAt": "16:00", "parking": "available", "distance": 2400, "duration": 480, "route": [[100, 236], [155, 236], [170, 130], [255, 96], [310, 97]]},
      {"target": "poi-bamboo-courtyard", "name": "帕辛寺浴佛祈福 · Wat Phra Singh", "aliases": ["帕辛寺", "Wat Phra Singh"], "area": "古城西侧主街", "signature": "迎请帕辛佛像与兰纳传统浴佛", "image": "assets/catalog/poi-bamboo-courtyard.webp", "category": "activity", "tags": ["安静", "浴佛祈福", "民俗"], "childFriendly": true, "opensAt": "08:30", "closesAt": "15:00", "parking": "unknown", "distance": 2700, "duration": 600, "route": [[100, 236], [155, 236], [267, 252], [405, 238], [405, 172], [404, 110]]},
      {"target": "poi-family-lawn", "name": "农布哈德公园 · Nong Buak Haad Park", "aliases": ["农布哈德公园", "布阿哈德公园", "水果公园", "Nong Buak Haad"], "area": "古城西南角", "signature": "古城绿地草坪 · 荷花池与儿童戏水", "image": "assets/catalog/poi-family-lawn.webp", "category": "activity", "tags": ["亲子", "戏水", "户外"], "childFriendly": true, "opensAt": "09:00", "closesAt": "12:30", "parking": "available", "distance": 3000, "duration": 660, "route": [[100, 236], [155, 236], [170, 130], [255, 96], [405, 82], [470, 86]]},
      {"target": "poi-jing-jai", "name": "真心创意市集 · Jing Jai Market", "aliases": ["真心市集", "JJ市集", "Jing Jai Market"], "area": "清迈北区 Pa Tan", "signature": "有机农夫市集 · 亲子手作与木质玩具", "image": "assets/catalog/poi-jing-jai.webp", "category": "activity", "tags": ["亲子", "花环手作", "市集"], "childFriendly": true, "opensAt": "08:30", "closesAt": "16:00", "parking": "available", "distance": 3300, "duration": 540, "route": [[100, 236], [155, 236], [170, 130], [280, 90], [390, 74]]},
      {"target": "poi-river-festival", "name": "纳瓦拉特桥萍河市集 · Nawarat Bridge", "aliases": ["纳瓦拉特桥", "萍河市集", "Nawarat Bridge"], "area": "萍河纳瓦拉特桥段", "signature": "宋干节花车巡游与傍晚河畔花灯", "image": "assets/catalog/poi-river-festival.webp", "category": "activity", "tags": ["花灯", "民俗", "傍晚"], "childFriendly": true, "opensAt": "16:00", "closesAt": "20:00", "parking": "available", "distance": 3500, "duration": 720, "route": [[100, 236], [155, 236], [267, 252], [405, 238], [556, 258], [606, 257]]},
      {"target": "poi-one-nimman", "name": "尼曼一号泼水派对 · One Nimman", "aliases": ["尼曼一号", "宁曼一号", "One Nimman"], "area": "尼曼路商圈", "signature": "潮流市集 · 露天乐队与轻泼水派对", "image": "assets/catalog/poi-one-nimman.webp", "category": "activity", "tags": ["泼水", "热闹", "音乐派对"], "childFriendly": true, "opensAt": "11:00", "closesAt": "22:00", "parking": "available", "distance": 3800, "duration": 720, "route": [[100, 236], [155, 236], [170, 130], [190, 88], [135, 76]]},
      {"target": "poi-huen-phen", "name": "亨彭泰北老宅 · Huen Phen", "aliases": ["亨彭", "亨彭餐厅", "清迈亨彭餐厅", "Huen Phen"], "area": "古城 Ratchamanka 路", "signature": "传奇泰北家常菜 · 炸排骨与菠萝蜜沙拉", "image": "assets/catalog/poi-huen-phen.webp", "category": "restaurant", "tags": ["泰北家常菜", "泰北面食"], "childFriendly": true, "opensAt": "08:30", "closesAt": "22:00", "parking": "unavailable", "distance": 1400, "duration": 360, "route": [[100, 236], [155, 236], [220, 210], [260, 188]]},
      {"target": "poi-dash-teak-house", "name": "柚木老宅餐厅 · Dash! Teak House", "aliases": ["柚木老宅", "Dash", "Dash Teak House"], "area": "古城 Moon Muang 巷", "signature": "兰纳柚木老宅 · 创意泰北家常菜", "image": "assets/catalog/poi-dash-teak-house.webp", "category": "restaurant", "tags": ["泰北家常菜", "泰式简餐"], "childFriendly": true, "opensAt": "10:00", "closesAt": "22:00", "parking": "unavailable", "distance": 1600, "duration": 420, "route": [[100, 236], [155, 236], [240, 224], [320, 198]]},
      {"target": "poi-riverside", "name": "萍河景致餐厅 · The Good View", "aliases": ["Good View", "The Good View", "萍河景致餐厅", "河畔家常菜"], "area": "萍河东岸 Charoen Rat 路", "signature": "萍河老牌河景餐位 · 泰北合家聚餐", "image": "assets/catalog/poi-riverside.webp", "category": "restaurant", "tags": ["泰北家常菜", "河景"], "childFriendly": true, "opensAt": "09:30", "closesAt": "22:00", "parking": "unknown", "distance": 1800, "duration": 480, "route": [[100, 236], [155, 236], [267, 252], [405, 238], [523, 169], [552, 170]]},
      {"target": "poi-woo-cafe", "name": "萍河花艺餐厅 · Woo Cafe", "aliases": ["Woo Cafe", "萍河花艺餐厅", "PoonPoon"], "area": "萍河东岸花艺街区", "signature": "热带花艺与画廊空间 · 泰式简餐", "image": "assets/catalog/poi-woo-cafe.webp", "category": "restaurant", "tags": ["河景", "泰式简餐"], "childFriendly": true, "opensAt": "10:00", "closesAt": "18:00", "parking": "unknown", "distance": 2100, "duration": 540, "route": [[100, 236], [155, 236], [267, 252], [405, 238], [538, 184]]},
      {"target": "poi-old-town-kitchen", "name": "清迈奶奶咖喱面 · Khao Soi Khun Yai", "aliases": ["奶奶咖喱面", "清迈奶奶咖喱面", "Khao Soi Khun Yai", "古城小厨房"], "area": "古城北侧 Sri Poom 巷", "signature": "清迈人气泰北咖喱面 · 鸡肉与牛肉面", "image": "assets/catalog/poi-old-town-kitchen.webp", "category": "restaurant", "tags": ["泰北面食", "家庭简餐"], "childFriendly": true, "opensAt": "09:00", "closesAt": "14:00", "parking": "available", "distance": 2300, "duration": 420, "route": [[100, 236], [155, 236], [267, 252], [277, 181], [275, 134]]},
      {"target": "poi-khao-so-i", "name": "清迈咖喱面工坊 · Khao-So-i", "aliases": ["Khao-So-i", "咖喱面工坊"], "area": "萍河东岸 Charoen Rat 路", "signature": "日式庭院风手工泰北咖喱面", "image": "assets/catalog/poi-khao-so-i.webp", "category": "restaurant", "tags": ["泰北面食", "家庭简餐"], "childFriendly": true, "opensAt": "10:30", "closesAt": "20:00", "parking": "available", "distance": 2500, "duration": 480, "route": [[100, 236], [155, 236], [267, 252], [405, 238], [510, 196]]},
      {"target": "poi-rice-garden", "name": "珍珍农场厨房 · Ginger Farm Kitchen", "aliases": ["珍珍农场厨房", "Ginger Farm", "Ginger Farm Kitchen", "稻庭食堂"], "area": "尼曼一号 One Nimman", "signature": "米其林必比登有机泰餐 · 配儿童餐椅", "image": "assets/catalog/poi-rice-garden.webp", "category": "restaurant", "tags": ["泰式简餐", "儿童餐"], "childFriendly": true, "opensAt": "09:30", "closesAt": "22:00", "parking": "available", "distance": 2700, "duration": 360, "route": [[100, 236], [155, 236], [267, 252], [405, 238], [527, 239], [527, 206]]},
      {"target": "poi-khao-soi-maesai", "name": "美赛咖喱面 · Khao Soi Mae Sai", "aliases": ["美赛咖喱面", "Khao Soi Mae Sai"], "area": "清迈 Santitham 区", "signature": "米其林必比登推介地道鸡肉咖喱面", "image": "assets/catalog/poi-khao-soi-maesai.webp", "category": "restaurant", "tags": ["泰北面食"], "childFriendly": true, "opensAt": "08:00", "closesAt": "16:00", "parking": "unavailable", "distance": 2900, "duration": 540, "route": [[100, 236], [155, 236], [170, 130], [220, 96]]},
      {"target": "poi-night-terrace", "name": "滨河烧烤露台 · The Riverside Bar", "aliases": ["滨河烧烤露台", "The Riverside", "Riverside Bar", "夜风露台"], "area": "萍河畔 Charoen Rat 路", "signature": "河畔木质露台 · 泰式烧烤与现场乐队", "image": "assets/catalog/poi-night-terrace.webp", "category": "restaurant", "tags": ["泰式烧烤", "露台"], "childFriendly": false, "opensAt": "11:00", "closesAt": "23:30", "parking": "unavailable", "distance": 3100, "duration": 720, "route": [[100, 236], [155, 236], [267, 252], [405, 238], [556, 258], [543, 109], [593, 104]]},
      {"target": "poi-tong-tem-toh", "name": "宁曼十三巷泰北菜 · Tong Tem Toh", "aliases": ["宁曼十三巷", "Tong Tem Toh"], "area": "尼曼路 13 巷", "signature": "人气碳烤猪颈肉与泰北传统拼盘", "image": "assets/catalog/poi-tong-tem-toh.webp", "category": "restaurant", "tags": ["泰北家常菜", "泰式烧烤"], "childFriendly": false, "opensAt": "08:00", "closesAt": "23:00", "parking": "unavailable", "distance": 3200, "duration": 660, "route": [[100, 236], [155, 236], [170, 130], [148, 92]]},
      {"target": "poi-huen-muan-jai", "name": "兰纳庭院 · Huen Muan Jai", "aliases": ["兰纳庭院", "Huen Muan Jai"], "area": "清迈 Ratchaphuek 巷", "signature": "米其林必比登兰纳木屋花园露台", "image": "assets/catalog/poi-huen-muan-jai.webp", "category": "restaurant", "tags": ["泰北家常菜", "露台"], "childFriendly": true, "opensAt": "11:00", "closesAt": "21:00", "parking": "available", "distance": 3400, "duration": 600, "route": [[100, 236], [155, 236], [170, 130], [202, 86]]},
      {"target": "poi-chom-cafe", "name": "绿野仙境花园 · Chom Cafe", "aliases": ["绿野仙境", "Chom Cafe"], "area": "清迈 Mae Hia 区", "signature": "雨林雾气锦鲤花园 · 超大停车场与儿童友好", "image": "assets/catalog/poi-chom-cafe.webp", "category": "restaurant", "tags": ["泰式简餐", "儿童餐", "露台"], "childFriendly": true, "opensAt": "11:00", "closesAt": "22:00", "parking": "available", "distance": 5600, "duration": 840, "route": [[100, 236], [155, 236], [190, 268], [260, 286]]}
    ],
    "sharedAudio": {
      "id": "audio-demo-local",
      "track": "assets/music.wav",
      "label": "共用演示音轨"
    },
    "tracks": [
      {"target": "track-lao-duang-deuan", "name": "Lao Duang Deuan · 兰纳扬琴", "aliases": ["兰纳扬琴", "月圆之夜", "Lao Duang Deuan"], "artist": "兰纳传统扬琴 Khim", "cover": "assets/catalog/track-lao-duang-deuan.webp", "genre": "兰纳轻音乐", "tempo": "slow", "hasLyrics": false, "playable": true, "scenes": ["出发", "放松"]},
      {"target": "track-chiangmai-breeze", "name": "Lanna Morning · 清迈晨风", "aliases": ["清迈晨风", "Lanna Morning"], "artist": "The Spirit of Lanna", "cover": "assets/catalog/track-chiangmai-breeze.webp", "genre": "兰纳竹笛轻音乐", "tempo": "slow", "hasLyrics": false, "playable": true, "scenes": ["出发", "放松"]},
      {"target": "track-sao-chiang-mai", "name": "Sao Chiang Mai · 兰纳木琴版", "aliases": ["清迈姑娘", "Sao Chiang Mai"], "artist": "清迈民乐合奏", "cover": "assets/catalog/track-sao-chiang-mai.webp", "genre": "木琴轻音乐", "tempo": "medium", "hasLyrics": false, "playable": true, "scenes": ["亲子", "出发"]},
      {"target": "track-ramwong-instrumental", "name": "Ramwong Songkran · 节庆鼓点版", "aliases": ["宋干节鼓点", "Ramwong"], "artist": "泰国传统长鼓乐团", "cover": "assets/catalog/track-ramwong-instrumental.webp", "genre": "节庆打击乐", "tempo": "fast", "hasLyrics": false, "playable": true, "scenes": ["宋干节", "热闹"]},
      {"target": "track-ramwong-reng-songkran", "name": "รำวงเริงสงกรานต์ · 宋干节欢舞", "aliases": ["宋干节欢舞", "Ramwong Reng Songkran"], "artist": "Suntaraporn 乐队", "cover": "assets/catalog/track-ramwong-reng-songkran.webp", "genre": "宋干节经典民谣", "tempo": "fast", "hasLyrics": true, "playable": true, "scenes": ["宋干节", "热闹"]},
      {"target": "track-kho-chai-thoe", "name": "ขอใจเธอแลกเบอร์โทร · 换个号码吧", "aliases": ["换个号码吧", "Ying Lee"], "artist": "Ying Lee 盈丽", "cover": "assets/catalog/track-kho-chai-thoe.webp", "genre": "泰式乡村电音", "tempo": "fast", "hasLyrics": true, "playable": true, "scenes": ["宋干节", "热闹"]},
      {"target": "track-that-thong-sound", "name": "ธาตุทองซาวด์ · That Thong Sound", "aliases": ["That Thong Sound", "Youngohm"], "artist": "Youngohm", "cover": "assets/catalog/track-that-thong-sound.webp", "genre": "泰式嘻哈派对", "tempo": "fast", "hasLyrics": true, "playable": false, "scenes": ["宋干节", "热闹"]},
      {"target": "track-lover-boy", "name": "Lover Boy", "aliases": ["Phum Viphurit"], "artist": "Phum Viphurit", "cover": "assets/catalog/track-lover-boy.webp", "genre": "泰式复古独立流行", "tempo": "medium", "hasLyrics": true, "playable": true, "scenes": ["出发", "放松"]},
      {"target": "track-scrubb-closer", "name": "ใกล้ (Closer)", "aliases": ["Closer", "Scrubb"], "artist": "Scrubb", "cover": "assets/catalog/track-scrubb-closer.webp", "genre": "泰式清新流行", "tempo": "medium", "hasLyrics": true, "playable": true, "scenes": ["出发", "放松"]},
      {"target": "track-ink-you", "name": "เกี่ยวกันไหม (You?)", "aliases": ["Ink Waruntorn", "You?"], "artist": "Ink Waruntorn", "cover": "assets/catalog/track-ink-you.webp", "genre": "泰式 City Pop", "tempo": "medium", "hasLyrics": true, "playable": true, "scenes": ["回程", "放松"]},
      {"target": "track-chang-kids", "name": "ช้าง (Chang · 泰国大象歌)", "aliases": ["大象歌", "泰国大象歌", "Chang"], "artist": "泰国国民童谣", "cover": "assets/catalog/track-chang-kids.webp", "genre": "泰国儿童歌曲", "tempo": "medium", "hasLyrics": true, "playable": true, "scenes": ["亲子", "小游戏"]},
      {"target": "track-khamen-sai-yok", "name": "Khamen Sai Yok · 瀑布与风", "aliases": ["Khamen Sai Yok", "瀑布与风"], "artist": "暹罗古典木琴乐团", "cover": "assets/catalog/track-khamen-sai-yok.webp", "genre": "舒缓轻音乐", "tempo": "slow", "hasLyrics": false, "playable": true, "scenes": ["回程", "安静"]},
      {"target": "track-satie-chiangmai", "name": "Gnossienne No.1 · 晚风钢琴", "aliases": ["Gnossienne", "晚风钢琴"], "artist": "Erik Satie / La Pianista", "cover": "assets/catalog/track-satie-chiangmai.webp", "genre": "舒缓钢琴", "tempo": "slow", "hasLyrics": false, "playable": true, "scenes": ["回程", "安静"]},
      {"target": "track-lanna-guitar", "name": "Ping River Acoustic · 萍河木吉他", "aliases": ["萍河木吉他", "Ping River Acoustic"], "artist": "Chiang Mai Acoustic Session", "cover": "assets/catalog/track-lanna-guitar.webp", "genre": "原声吉他", "tempo": "medium", "hasLyrics": false, "playable": true, "scenes": ["放松", "巡游"]}
    ],
    "playlists": [
      {"target": "media-holiday-mix", "name": "清迈公路轻松电台", "aliases": ["假日轻松电台"], "cover": "assets/catalog/media-holiday-mix.webp", "mood": "relaxed", "tags": ["轻松", "纯音乐", "家庭出游"], "trackIds": ["track-lao-duang-deuan", "track-chiangmai-breeze", "track-lover-boy", "track-scrubb-closer", "track-lanna-guitar"]},
      {"target": "playlist-songkran-splash", "name": "宋干节泼水狂欢派对", "aliases": ["宋干节水花派对"], "cover": "assets/catalog/playlist-songkran-splash.webp", "mood": "festive", "tags": ["宋干节", "热闹", "亲子"], "trackIds": ["track-ramwong-instrumental", "track-ramwong-reng-songkran", "track-kho-chai-thoe", "track-that-thong-sound", "track-chang-kids"]},
      {"target": "playlist-homeward", "name": "清迈回程晚风歌单", "aliases": ["回程慢慢听"], "cover": "assets/catalog/playlist-homeward.webp", "mood": "calm", "tags": ["回程", "舒缓", "纯音乐"], "trackIds": ["track-khamen-sai-yok", "track-satie-chiangmai", "track-ink-you", "track-lao-duang-deuan"]},
      {"target": "playlist-family-kids", "name": "亲子出游童趣精选", "aliases": ["亲子歌单"], "cover": "assets/catalog/playlist-family-kids.webp", "mood": "relaxed", "tags": ["亲子", "轻松", "合家欢"], "trackIds": ["track-sao-chiang-mai", "track-chang-kids", "track-chiangmai-breeze"]}
    ]
  },
  "assets": {
    "p1": {
      "image": "assets/photo-1.webp",
      "stage": "departure",
      "time": "09:42",
      "title": "出发合照",
      "quote": "一起出发！",
      "quality": 0.89,
      "event": "a",
      "quoteEvent": "a"
    },
    "p2": {
      "image": "assets/photo-2.webp",
      "stage": "outbound",
      "time": "10:16",
      "title": "一路笑声",
      "quote": "爸爸的鞋还是湿的。",
      "quality": 0.96,
      "event": "b",
      "quoteEvent": "b"
    },
    "p3": {
      "image": "assets/photo-3.webp",
      "stage": "outbound",
      "time": "10:38",
      "title": "窗边的笑容",
      "quote": "今天玩得真开心。",
      "quality": 0.87,
      "event": "c",
      "quoteEvent": "other-event"
    },
    "p4": {
      "image": "assets/photo-4.webp",
      "stage": "return",
      "time": "17:27",
      "title": "回程留影",
      "quote": "今天太好玩了！",
      "quality": 0.94,
      "event": "d",
      "quoteEvent": "d"
    },
    "p5": {
      "image": "assets/alternate-1.webp",
      "stage": "return",
      "time": "17:29",
      "title": "回程备选",
      "quality": 0.81,
      "event": "e",
      "quoteEvent": null
    }
  },
  "albumMinQuality": 0.75,
  "albumProfiles": {
    "full": ["p1","p2","p3","p4","p5"],
    "sparse": ["p2","p4"],
    "empty": []
  },
  "map": {
    "roads": [
      [[0, 102], [150, 88], [262, 96], [402, 82], [638, 99]],
      [[0, 194], [170, 168], [258, 181], [400, 169], [555, 190], [640, 177]],
      [[0, 267], [155, 236], [265, 252], [406, 238], [640, 257]],
      [[38, 0], [55, 55], [86, 113], [99, 166], [103, 324]],
      [[182, 0], [171, 60], [170, 130], [155, 236], [159, 324]],
      [[277, 0], [270, 106], [258, 181], [265, 252], [272, 324]],
      [[403, 0], [405, 100], [400, 169], [406, 238], [411, 324]],
      [[527, 0], [516, 95], [523, 169], [555, 190], [582, 324]],
      [[0, 42], [90, 24], [170, 50], [278, 42], [405, 48], [516, 37], [640, 50]]
    ],
    "water": [
      [549, 0],
      [546, 33],
      [578, 80],
      [587, 130],
      [569, 173],
      [576, 219],
      [599, 268],
      [592, 324]
    ],
    "primary": [
      [100, 236],
      [153, 236],
      [167, 171],
      [258, 181],
      [401, 169],
      [405, 100]
    ],
    "alternate": [
      [100, 236],
      [153, 236],
      [169, 137],
      [171, 60],
      [275, 46],
      [405, 48],
      [405, 100]
    ]
  }
};
