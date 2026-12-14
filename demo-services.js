"use strict";

const simplifyMandarin = window.OpenCC?.Converter({ from: "t", to: "cn" });

window.SongkranData = {
  ...window.SongkranMockData,
  catalog: window.SongkranCatalog,
  searchLabels: { restaurant: "餐厅", activity: "活动地点", music: "音乐" },
  serviceLabels: { traffic: "路况", reroute: "改道", place: "地点导航", music: "音乐" },
  normalizeVoice(text) {
    const normalized = text.normalize("NFKC");
    const simplified = simplifyMandarin ? simplifyMandarin(normalized) : normalized;
    return simplified.replace(/[宋送松颂][干乾甘肝]节/g, "宋干节")
      .replace(/心松(?=的?(?:音乐|歌曲|歌单))/g, "轻松");
  },
  voiceCommands: [
    { action: "interrupt", pattern: /^(?:停|停一下|先停一下|等一下|先等一下|等一等|打断一下)$/ },
    { action: "photo", pattern: /拍(一?张)?(照|相片|照片)|给我拍照|拍摄照片/ },
    { action: "save", pattern: /保存(家庭|这个|这本)?相册|保存照片/ },
    { action: "album", pattern: /(?:打开|看看|查看|进入|显示)(?:家庭)?相册|看一下相册/ },
    { action: "home", pattern: /回到首页|返回首页|打开首页|回主页/ },
    { action: "festival", pattern: /打开(宋干节|节日祝福)|查看节日祝福|看看节日卡/ },
    { action: "pauseMusic", pattern: /暂停(?:一下)?(?:音乐|播放)|停止播放|把音乐关了/ },
    { action: "resumeMusic", pattern: /继续(?:播放(?:音乐)?|听(?:歌|音乐))|接着(?:播放|听歌)/ },
    { action: "stopListening", pattern: /停止监听|关闭麦克风|关闭主动帮助/ },
    { action: "stopCamera", pattern: /关闭摄像头|停止相册取材/ },
    { action: "reject", pattern: /^(?:算了|不用了?|取消(?:建议)?|不要了?|保持原路线|先别放|先不要放|继续原路线|继续走原路|继续走这条)$/ },
    { action: "change", pattern: /^(?:换一个|换一家|换一首|找别的|换个地方)$/ },
    { action: "confirm", pattern: /^(?:好[的啊吧呀行]?|嗯)?(?:好[的啊吧呀行]?|嗯|对|可以|行|确认|走这条|就走这条|就这条|开始导航|去吧|放吧|播吧|播放吧|查吧|就这个|就去这家)$/ },
    { action: "service", caseId: "traffic", pattern: /查.*路况|路况怎么样|哪里堵|哪一段.*堵|^前面怎么这么[堵毒独]$/ },
    { action: "service", caseId: "activity", pattern: /(?:宋干节|附近|节日|推荐|找点|找个).*活动|导航.*广场|(?:附近|周围|哪里|哪儿|有没有|推荐|想去|找个).*好玩|(?:去哪儿?|哪里|哪儿)玩|(?:推荐|想去|哪里|哪儿).*泼水/ },
    { action: "service", caseId: "restaurant", pattern: /餐厅|饭店|哪里吃饭|找.*吃的|吃饭.*地方/ },
    { action: "service", caseId: "reroute", pattern: /改道|绕路|堵车|怎么这么堵|换条路|别的路线|有别的路|走别的路/ },
    { action: "service", caseId: "music", pattern: /(?:搜(?:索)?|找|放|听|推荐|来点|来一首|换).*?(?:歌|音乐|轻松)|假日歌单|播放音乐/ },
  ],
  async lookup(key, provider = "sample", context = {}) {
    if (this.catalog?.categories.includes(key)) {
      const criteria = this.catalog.constraints(key, context.text || "", context.criteria);
      const time = context.time || this.festival.time;
      if (provider === "live") return this.onlineSearch(key, criteria, time, context.excluded, context.text);
      return this.catalog.lookup(key, criteria, time, context.excluded);
    }
    const sample = this.tools[key];
    if (provider !== "live" || !sample) return sample;
    if (sample.type === "traffic") return { ...sample, status: "unavailable", reason: "live_traffic_unavailable" };
    if (sample.status !== "ok") return sample;
    const result = await songkranServices.call("navigation_route", sample.target);
    const detail = (result.distance / 1000).toFixed(1) + " 公里 · 约 " + Math.max(1, Math.round(result.duration / 60)) + " 分钟";
    return { ...sample, ...result, detail, voice: null, resultVoice: null,
      prompt: "已算出" + result.name + "，" + detail + "。要切换吗？" };
  },
  async onlineSearch(category, criteria, time, excluded = [], query = "") {
    const manifest = await songkranServices.catalog();
    const music = category === "music";
    const base = {
      type: music ? "music" : "place", provider: "online_catalog",
      catalogQuery: { category, criteria, time, excluded },
    };
    const entries = Object.entries(music ? manifest.music : manifest.poi)
      .filter(([target, item]) => !excluded.includes(target) && (music || item.category === category));
    const named = entries.find(([, item]) => query.includes(item.name));
    const placeEntries = entries.filter(([target]) =>
      (!criteria.target || target === criteria.target || named?.[0] === target) && (!named || target === named[0]));
    const { required, preferred } = this.catalog.featureFilters(criteria.restaurantFeatures);
    const hasVerifiedFeature = (item, tag) => Array.isArray(item.verifiedFeatures) && item.verifiedFeatures.includes(tag);
    const filterLabels = [];
    if (music) {
      if (criteria.noLyrics) filterLabels.push("无歌词");
      if (criteria.mood) filterLabels.push({ relaxed: "轻松", festive: "欢快", calm: "舒缓" }[criteria.mood]);
    } else {
      if (criteria.now) filterLabels.push(category === "restaurant" ? "营业状态待核实" : "活动安排待核实");
      if (criteria.parking === "required") filterLabels.push("要求有停车位");
      if (criteria.kids) filterLabels.push("要求适合孩子");
      if (criteria.tags?.length) filterLabels.push(criteria.tags.join("或"));
      for (const feature of required) filterLabels.push("要求" + feature);
      for (const feature of preferred) {
        const needsCheck = placeEntries.some(([, item]) => !Array.isArray(item.verifiedFeatures)) &&
          !placeEntries.some(([, item]) => hasVerifiedFeature(item, feature));
        filterLabels.push("优先" + feature + (needsCheck ? "（待核实）" : ""));
      }
    }
    const matches = placeEntries.filter(([, item]) => music
      ? (!criteria.noLyrics || item.noLyrics) && (!criteria.mood || item.moods?.includes(criteria.mood))
      : !criteria.kids && criteria.parking !== "required" && !criteria.tags?.length &&
        required.every(tag => hasVerifiedFeature(item, tag)));
    const featureScore = item => preferred.filter(tag => hasVerifiedFeature(item, tag)).length;
    if (preferred.length) matches.sort(([, a], [, b]) => featureScore(b) - featureScore(a));
    const candidates = matches.map(([target, item]) => {
      const length = item.durationSeconds ? Math.floor(item.durationSeconds / 60) + ":" + String(item.durationSeconds % 60).padStart(2, "0") : "";
      return {
        ...base, target, name: item.name, status: "ok", resolveWith: music ? "music_track" : "navigation_route",
        ...(music ? { genre: item.genre, credit: item.credit, length } : { tags: item.verifiedFeatures }),
        detail: music ? [item.genre, length, item.credit].filter(Boolean).join(" · ")
          : category === "restaurant" ? [...(Array.isArray(item.verifiedFeatures) ? item.verifiedFeatures : []),
            "营业与停车待核实", "选定后在线算路"].join(" · ")
            : "活动安排待核实 · 选定后在线算路",
        prompt: "已选" + item.name + (music ? "。要播放吗？" : "。要开始导航吗？"),
      };
    });
    const label = this.searchLabels[category];
    const missingFeatureData = placeEntries.some(([, item]) => !Array.isArray(item.verifiedFeatures));
    const unverifiedFeatures = missingFeatureData
      ? required.filter(tag => !placeEntries.some(([, item]) => hasVerifiedFeature(item, tag))) : [];
    return {
      ...base, candidates, filterLabels, status: candidates.length ? "results" : "no_result",
      reason: candidates.length ? undefined : unverifiedFeatures.length ? "required_feature_unverified" : "catalog_no_result",
      prompt: candidates.length ? "在线目录找到 " + candidates.length + " 项" + label + "。可以说第几个。"
        : unverifiedFeatures.length ? "在线目录无法核实" + unverifiedFeatures.join("、") + "。可以调整条件或使用模拟数据。"
          : "在线目录没有符合当前条件的" + label + "。可以调整条件或试用模拟数据。",
    };
  },
  async resolveSelection(candidate) {
    if (!candidate.resolveWith) return candidate;
    const result = await songkranServices.call(candidate.resolveWith, candidate.target);
    return { ...candidate, ...result };
  },
  execute(item, attempt, online, target) {
    if (!online || (item.fail && attempt === 1)) return null;
    return { target: target.target };
  },
};
