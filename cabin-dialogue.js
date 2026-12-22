"use strict";

window.CabinDialogue = (() => {
  const food = /饿了|饿啦|肚子饿|吃饭|吃个饭|吃点|找吃的|找家吃的|找家店|哪里吃|去哪(?:里|儿)?吃|午饭|晚饭|午餐|晚餐|饭店|餐厅|吃东西|填肚子|吃火锅|火锅|凉饭|炒粉|口味|今天再去|另挑一家/;
  const planning = /(?:去哪(?:里|儿)?|到哪(?:里|儿)?|在哪(?:里|儿)?|哪儿|哪里|哪家|哪一家|吃什么|找个地方|找一家|找附近|有没有|附近有|要不|不如|想找|想去|吃哪|换一家|另挑一家|找个近)/;
  const agreement = /^(?:好[啊呀吧的]|行[啊呀吧]|可以[啊呀吧]?|对[啊呀]?|嗯[嗯啊]?|我也饿)/;
  const current = /现在|今天|这会儿|接下来|要不|那咱们|那我们|附近哪|再去/;
  const historical = /昨天|前天|去年|以前|上次|小时候|明年|明天|后天|下周|过几天|改天|过会儿|晚点|假如|假设|我朋友说|视频里说/;
  const foodCancellation = /先不吃|还不饿|不想吃|不去吃|到家再吃|回家再吃|改天再吃|吃过了|已经吃了/;
  const cancellation = /算了|不用找|不用了|已经订好了|不想听|先别放|别放歌|不要推荐|别推荐|不改道|不绕路|走原路|不去玩|不想去|刚睡着|睡着了|咱们安静点|大家安静点|保持安静/;
  const road = /堵[车得着了]|这么堵|有点堵|太堵|好堵|很堵|拥堵|堵住|一路都堵|再堵下去|会不会堵|路况|排长队|封路|慢得很|哪(?:里|儿|一段|段).*堵|那(?:一段|段).*堵|堵到哪|走不动|绕(?:一[下绕]|路|行|吗|过去)|(?:能不能|要不|要不要|值得)绕|改道|换.{0,3}条路|换条好走|别的路|另一条路/;
  const music = /音乐|(?:放|听|播|来)(?:点|首|一首|些|一段)?.{0,8}(?:歌|曲子|轻松|舞曲|舒缓|放松)|摇滚|歌单|歌词|清静点|冷清|氛围|气氛|车里.{0,6}热闹|热闹一点/;
  const activity = /活动|去哪(?:里|儿)?玩|如何玩|好玩|玩水|泼水|逛一逛|去哪里转转|去哪儿转转|花环|手作|市集|再玩会儿|凑个热闹/;
  const openComfort = /(?:有点冷|好冷|太冷|有点热|好热|太热)/;
  const comfortSeek = /(?:去哪|怎么办|干点啥|干什么|找个|要不|不如|不知道|暖和|凉快)/;
  const reroutePlan = /(?:要不|要不要|能不能|可不可以|可以|想|咱们|我们).{0,9}(?:改道|绕|换.{0,3}条路)|有没有别的路|换.{0,3}条路吧/;
  const trafficPlan = /(?:哪(?:里|儿|一段|段)|那(?:一段|段)).*堵|堵到哪|路况怎么样|要不要查.{0,6}路况/;
  const generalTrafficComplaint = /哪(?:里|儿)都堵/;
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
    const hasRoad = road.test(useful);
    const hasMusic = music.test(useful);
    const hasActivity = activity.test(useful);
    const hasComfort = openComfort.test(useful) && comfortSeek.test(useful);
    const foodCancelled = foodCancellation.test(text);
    const hardCancelled = cancellation.test(text) || (foodCancelled && !hasRoad && !hasMusic && !hasActivity);
    const hasFood = !foodCancelled && food.test(useful);
    return {
      food: hasFood,
      road: hasRoad,
      music: hasMusic,
      activity: hasActivity,
      comfort: hasComfort,
      plan: active.some(part => planning.test(part)),
      agree: active.some(part => agreement.test(part)),
      preference: /停车|车位|孩子|亲子|小孩|快一点|最近|最省时|离我近|目的地附近|沿路|顺路|开着|开门|营业|关门|收费|避开|别从|迟到|赶不上|带走|外带|清真|安静|室内|热闹/.test(useful) ||
        window.SongkranCatalog.mentionedRestaurantTags(useful).length > 0,
      cancelled: hardCancelled,
      nonCurrent: nonCurrent && !hasRoad && !hasMusic && !hasActivity && !hasComfort,
      excluded: hardCancelled || (nonCurrent && !hasRoad && !hasMusic && !hasActivity && !hasComfort),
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

  const hasCue = cue => cue.food || cue.road || cue.music || cue.activity || cue.comfort;

  function invitation(cue) {
    if (cue.excluded) return null;
    const text = cue.useful;
    if (generalTrafficComplaint.test(text)) return null;
    const unclearRoad = /(?:那段|那条|别处|其他路段)/.test(text) && !/前面|前方|当前|这里|这边/.test(text);
    const congested = !unclearRoad && congestion.test(text) && !trafficPlan.test(text) && !reroutePlan.test(text) &&
      !/不堵|没有堵|不太堵|已经不堵|畅通了|已经顺了|真堵死了|停好车了/.test(text);
    const quiet = ambience.test(text) && !musicPlan.test(text) &&
      !/喜欢.{0,6}(?:安静|清静|冷清)|享受.{0,6}(?:安静|清静)|保持.{0,6}安静|不冷清|不想放|不听歌/.test(text);
    if (congested && quiet) return null;
    if (congested) return "reroute";
    return quiet ? "music" : null;
  }

  const INTENT_SCENE = {
    chat: "chat",
    music: "music",
    traffic: "navigation",
    reroute: "navigation",
    restaurant: "navigation",
    activity: "navigation",
    vehicle_control: "vehicle_control",
    unsupported: "boundary",
    wait: "silent",
  };
  const sceneForIntent = intent => INTENT_SCENE[intent] || "silent";

  function vehicleControl(text) {
    const clean = (text || "").trim();
    if (!clean || historical.test(clean) || cancellation.test(clean)) return null;
    if (/(?:车窗|窗户|天窗|座椅|按摩|座椅加热|除雾|360)/.test(clean)) return null;
    const tempSet = clean.match(/(?:空调|温度).{0,6}(?:调到|设到|设为|调成|定在|开到)\s*(\d{2}(?:\.\d)?)\s*(?:度|℃)?/);
    if (tempSet) {
      const value = tempSet[1];
      return {
        target: "cabin_temp", action: "set", value,
        slots: [
          { key: "control_target", value: "cabin_temp", source: "user_utterance", evidence_ref: 1 },
          { key: "control_action", value: "set", source: "user_utterance", evidence_ref: 1 },
          { key: "control_value", value, source: "user_utterance", evidence_ref: 1 },
        ],
      };
    }
    const tempUp = /(?:温度|空调).{0,4}(?:调高|升高|高一点|高点|暖一点)|有点冷|太冷了/.test(clean);
    const tempDown = /(?:温度|空调).{0,4}(?:调低|降低|低一点|低点|凉一点|冷一点)|有点热|太热了/.test(clean);
    if (tempUp || tempDown) {
      const step = clean.match(/(\d(?:\.\d)?)\s*(?:度|℃)/)?.[1] || "2";
      const action = tempUp ? "up" : "down";
      return {
        target: "cabin_temp", action, value: step,
        slots: [
          { key: "control_target", value: "cabin_temp", source: "user_utterance", evidence_ref: 1 },
          { key: "control_action", value: action, source: "user_utterance", evidence_ref: 1 },
          { key: "control_value", value: step, source: "user_utterance", evidence_ref: 1 },
        ],
      };
    }
    const volSet = clean.match(/(?:音量|声音).{0,6}(?:调到|设到|设为|调成|开到)\s*(\d{1,3})\s*%?/);
    if (volSet) {
      const value = volSet[1];
      return {
        target: "media_volume", action: "set", value,
        slots: [
          { key: "control_target", value: "media_volume", source: "user_utterance", evidence_ref: 1 },
          { key: "control_action", value: "set", source: "user_utterance", evidence_ref: 1 },
          { key: "control_value", value, source: "user_utterance", evidence_ref: 1 },
        ],
      };
    }
    if (/(?:音量|声音|媒体).{0,4}静音|^静音$/.test(clean)) {
      return {
        target: "media_volume", action: "mute", value: "0",
        slots: [
          { key: "control_target", value: "media_volume", source: "user_utterance", evidence_ref: 1 },
          { key: "control_action", value: "mute", source: "user_utterance", evidence_ref: 1 },
        ],
      };
    }
    const volUp = /(?:音量|声音).{0,4}(?:调大|放大|大一点|大点|高一点|高点)/.test(clean);
    const volDown = /(?:音量|声音).{0,4}(?:调小|放小|小一点|小点|低一点|低点|轻一点)/.test(clean);
    if (volUp || volDown) {
      const step = clean.match(/(\d{1,2})\s*%?/)?.[1] || "10";
      const action = volUp ? "up" : "down";
      return {
        target: "media_volume", action, value: step,
        slots: [
          { key: "control_target", value: "media_volume", source: "user_utterance", evidence_ref: 1 },
          { key: "control_action", value: action, source: "user_utterance", evidence_ref: 1 },
          { key: "control_value", value: step, source: "user_utterance", evidence_ref: 1 },
        ],
      };
    }
    return null;
  }

  function unsupported(text) {
    if (/订座|订个座|订.{0,10}(?:餐厅|饭店).{0,4}(?:座|位)|预约.{0,6}(?:座|位)|订个包间|订个位置/.test(text)) return "booking";
    if (/订票|买票|下单|付款/.test(text)) return "purchase";
    if (/(?:打开|关闭|开一下|关一下|调一下|降下|升起).{0,6}(?:车窗|窗户|天窗|座椅|按摩|除雾|360)/.test(text)) return "hardware";
    return null;
  }

  function extractRuleSlots(intent, reference, turns, need) {
    const slots = [];
    const missing = [];
    const lastId = turns.at(-1)?.id ?? 1;
    const findTurnId = matcher => turns.findLast(turn => matcher(turn.cues.useful))?.id ?? lastId;
    if (intent === "restaurant" && need) {
      if (need.near && need.near !== "nearby") {
        slots.push({ key: "area", value: need.near, source: "user_utterance", evidence_ref: findTurnId(t => /目的地附近|到了再找|终点附近|沿路|顺路/.test(t)) });
      } else {
        slots.push({ key: "area", value: "nearby", source: "vehicle_context", evidence_ref: "navigation" });
      }
      if (need.parking) {
        slots.push({ key: "parking", value: need.parking, source: "user_utterance", evidence_ref: findTurnId(t => /停车|车位/.test(t)) });
      }
      if (need.children) {
        slots.push({ key: "kids", value: true, source: "user_utterance", evidence_ref: findTurnId(t => /亲子|小孩|孩子|儿童|小朋友/.test(t)) });
      }
      for (const [tag, mode] of Object.entries(need.restaurantFeatures || {})) {
        slots.push({
          key: mode === "required" ? "dining_feature_required" : "dining_feature_prefer",
          value: tag, source: "user_utterance",
          evidence_ref: findTurnId(t => window.SongkranCatalog.mentionedRestaurantTags(t).includes(tag)),
        });
      }
    } else if (intent === "traffic" || intent === "reroute") {
      if (reference === "unclear") missing.push("road_segment");
      else slots.push({ key: "road_segment", value: "current_navigation", source: "vehicle_context", evidence_ref: "navigation" });
    } else if (intent === "activity") {
      const text = turns.map(turn => turn.cues.useful).join("。");
      const area = /目的地附近|到了再找|终点附近/.test(text) ? "destination" : /沿路|顺路/.test(text) ? "route" : "nearby";
      slots.push({
        key: "area", value: area,
        source: area === "nearby" ? "vehicle_context" : "user_utterance",
        evidence_ref: area === "nearby" ? "navigation" : findTurnId(t => /目的地附近|到了再找|终点附近|沿路|顺路/.test(t)),
      });
      const c = window.SongkranCatalog.constraints("activity", text);
      if (c.kids) slots.push({ key: "kids", value: true, source: "user_utterance", evidence_ref: findTurnId(t => /亲子|小孩|孩子|儿童|小朋友/.test(t)) });
      if (c.tags?.length) slots.push({ key: "activity_tag", value: c.tags[0], source: "user_utterance", evidence_ref: lastId });
    } else if (intent === "music") {
      const text = turns.map(turn => turn.cues.useful).join("。");
      const c = window.SongkranCatalog.constraints("music", text);
      if (c.mood) slots.push({ key: "music_mood", value: c.mood, source: "user_utterance", evidence_ref: lastId });
      if (c.noLyrics) slots.push({ key: "no_lyrics", value: true, source: "user_utterance", evidence_ref: findTurnId(t => /歌词|纯音乐/.test(t)) });
    }
    return { slots: slots.slice(0, 8), missing_required_slots: missing };
  }

  function ruleDecision(turns) {
    const text = turns.map(turn => turn.cues.useful).join("。");
    const need = structure(turns);
    const route = /(?:那段|那条|别处|其他路段)/.test(text) && !/前面|前方|当前|这里|这边/.test(text)
      ? "unclear" : "current_navigation";
    const area = /目的地附近|到了再找|终点附近/.test(text) ? "destination" : /沿路|顺路/.test(text) ? "route" : "nearby";
    const services = [
      need && ["restaurant", need.near || area],
      reroutePlan.test(text) && ["reroute", route],
      trafficPlan.test(text) && !generalTrafficComplaint.test(text) && !reroutePlan.test(text) && ["traffic", route],
      musicPlan.test(text) && ["music", "none"],
      activity.test(text) && planning.test(text) && ["activity", area],
    ].filter(Boolean);
    if (services.length !== 1) return { intent: "wait", scene: "silent", reference: "none", selection: [], confidence: 1, slots: [], missing_required_slots: [], persona_version: "th_eva_agent_v1" };
    const [[intent, reference]] = services;
    const { slots, missing_required_slots } = extractRuleSlots(intent, reference, turns, need);
    return { intent, scene: sceneForIntent(intent), reference, selection: turns.map(turn => turn.id), confidence: 1, slots, missing_required_slots, schema_version: "intent_slots_v2", persona_version: "th_eva_agent_v1" };
  }

  return { cues, structure, hasCue, invitation, unsupported, vehicleControl, sceneForIntent, ruleDecision,
    directedConfirm: phrase => directedConfirm.test(phrase) };
})();
