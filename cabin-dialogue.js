"use strict";

window.CabinDialogue = (() => {
  const food = /饿了|饿啦|肚子饿|吃饭|吃个饭|吃点|找吃的|哪里吃|去哪(?:里|儿)?吃|午饭|晚饭|午餐|晚餐|饭店|餐厅|吃东西|填肚子/;
  const planning = /(?:去哪(?:里|儿)?|到哪(?:里|儿)?|在哪(?:里|儿)?|哪儿|哪里|哪家|哪一家|吃什么|找个地方|找一家|有没有|附近有|要不|不如|想找|想去|吃哪)/;
  const agreement = /^(?:好[啊呀吧的]|行[啊呀吧]|可以[啊呀吧]?|对[啊呀]?|嗯[嗯啊]?|我也饿)/;
  const current = /现在|今天|这会儿|接下来|要不|那咱们|那我们|附近哪/;
  const historical = /昨天|前天|去年|以前|上次|明天|后天|下周|过几天|改天|过会儿|晚点|假如|假设|我朋友说|视频里说/;
  const cancellation = /算了|不用找|不用了|先不吃|还不饿|不想吃|不去吃|到家再吃|回家再吃|改天再吃|吃过了|已经吃了|已经订好了|不想听|先别放|别放歌|不要推荐|别推荐|不改道|不绕路|走原路|不去玩|不想去/;
  const road = /堵[车得]|这么堵|有点堵|太堵|好堵|很堵|拥堵|堵住|路况|排长队|哪(?:里|儿|一段|段).*堵|堵到哪|走不动|绕(?:一[下绕]|路|行|吗|过去)|(?:能不能|要不)绕|改道|换.{0,3}条路|别的路|另一条路/;
  const music = /音乐|(?:放|听|播|来)(?:点|首|一首|些|一段)?.{0,8}(?:歌|曲子|轻松)|歌单|歌词|清静点|冷清|氛围|气氛|车里.{0,6}热闹|热闹一点/;
  const activity = /活动|去哪(?:里|儿)?玩|如何玩|好玩|玩水|泼水|逛一逛|去哪里转转|去哪儿转转/;
  const reroutePlan = /(?:要不|要不要|能不能|可不可以|可以|想|咱们|我们).{0,9}(?:改道|绕|换.{0,3}条路)|有没有别的路|换.{0,3}条路吧/;
  const trafficPlan = /哪(?:里|儿|一段|段).*堵|堵到哪|路况怎么样|要不要查.{0,6}路况/;
  const musicPlan = /(?:想听|想放|要不.{0,5}[听放播]|来点|来一首|放点|听点|来些).{0,10}(?:歌|曲子|音乐|轻松|舒缓|热闹|欢快|纯音乐)/;
  const directedConfirm = /^(?:好(?:的)?|那|就)?(?:开始导航|导航(?:到|去)(?:这家|那里|那家)|确认导航|就导航去这家)(?:吧|啊)?$/;
  const ambience = /冷清|太安静|太无聊|气氛.{0,4}(?:有点闷|太闷)|车里.{0,6}热闹/;
  const congestion = /堵[车得]|这么堵|有点堵|太堵|好堵|很堵|拥堵|堵住|走不动/;

  function cues(text) {
    const clauses = text.split(/[，。！？、；,.!?;]+/).map(part => part.trim()).filter(Boolean);
    const active = clauses.filter((part, index) => !historical.test(part) &&
      (!clauses.slice(0, index).some(before => historical.test(before)) || current.test(part)));
    const useful = active.join("，");
    const nonCurrent = historical.test(text) && !active.some(part =>
      food.test(part) || planning.test(part) || window.SongkranCatalog.restaurantRequest(part));
    return {
      food: food.test(useful),
      road: road.test(useful),
      music: music.test(useful),
      activity: activity.test(useful),
      plan: active.some(part => planning.test(part)),
      agree: active.some(part => agreement.test(part)),
      preference: /停车|车位|孩子|亲子|小孩|快一点|最近|最省时|离我近|目的地附近|沿路|顺路/.test(useful) ||
        window.SongkranCatalog.mentionedRestaurantTags(useful).length > 0,
      nonCurrent: nonCurrent && !road.test(useful) && !music.test(useful) && !activity.test(useful),
      excluded: cancellation.test(text) || (nonCurrent && !road.test(useful) && !music.test(useful) && !activity.test(useful)),
      useful,
    };
  }

  function structure(turns) {
    const relevant = turns.filter(turn => turn.cues.food || turn.cues.plan || turn.cues.preference || turn.cues.agree);
    const hasFood = relevant.some(turn => turn.cues.food);
    const hasPlan = relevant.some(turn => turn.cues.plan);
    if (!hasFood || !hasPlan) return null;
    const text = relevant.map(turn => turn.cues.useful).join("。");
    const constraints = window.SongkranCatalog.constraints("restaurant", text);
    const parkingText = window.SongkranCatalog.restaurantClauses(text).findLast(clause => /停车|车位/.test(clause)) || "";
    const parking = /不要求停车|不用停车|停车无所谓/.test(parkingText) ? null :
      /(?:必须|得|一定要|需要).{0,5}(?:停车|车位)/.test(parkingText) ? "required" :
      parkingText ? "prefer" : null;
    return {
      text, parking,
      near: /目的地附近|到了再找|终点附近/.test(text) ? "destination" : /沿路|顺路/.test(text) ? "route" : "nearby",
      children: constraints.kids === true,
      restaurantFeatures: constraints.restaurantFeatures,
      turns: relevant.map(({ text, id }) => ({ text, id })),
    };
  }

  const hasCue = cue => cue.food || cue.road || cue.music || cue.activity;

  function invitation(cue) {
    if (cue.excluded) return null;
    const text = cue.useful;
    const congested = congestion.test(text) && !trafficPlan.test(text) && !reroutePlan.test(text) &&
      !/不堵|没有堵|不太堵|已经不堵|畅通了/.test(text);
    const quiet = ambience.test(text) && !musicPlan.test(text) &&
      !/喜欢.{0,6}(?:安静|清静|冷清)|享受.{0,6}(?:安静|清静)|保持.{0,6}安静|不冷清|不想放|不听歌/.test(text);
    if (congested && quiet) return null;
    if (congested) return "reroute";
    return quiet ? "music" : null;
  }

  function unsupported(text) {
    if (/订座|订个座|订.{0,10}(?:餐厅|饭店).{0,4}(?:座|位)|预约.{0,6}(?:座|位)|订个包间|订个位置/.test(text)) return "booking";
    if (/订票|买票|下单|付款/.test(text)) return "purchase";
    return null;
  }

  function ruleDecision(turns) {
    const text = turns.map(turn => turn.cues.useful).join("。");
    const need = structure(turns);
    const route = /(?:那段|那条|别处|其他路段)/.test(text) && !/前面|前方|当前|这里|这边/.test(text)
      ? "unclear" : "current_navigation";
    const services = [
      need && ["restaurant", "nearby"],
      reroutePlan.test(text) && ["reroute", route],
      trafficPlan.test(text) && !reroutePlan.test(text) && ["traffic", route],
      musicPlan.test(text) && ["music", "none"],
      activity.test(text) && planning.test(text) && ["activity", "nearby"],
    ].filter(Boolean);
    if (services.length !== 1) return { intent: "wait" };
    const [[intent, reference]] = services;
    return { intent, reference, selection: turns.map(turn => turn.id), confidence: 1 };
  }

  return { cues, structure, hasCue, invitation, unsupported, ruleDecision,
    directedConfirm: phrase => directedConfirm.test(phrase) };
})();
