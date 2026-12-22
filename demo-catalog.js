"use strict";

window.SongkranCatalog = (() => {
  const { places, sharedAudio, tracks, playlists, defaultQueries, restaurantTagAliases, restaurantSpeechVariants } = window.SongkranMockData.catalog;
  const tracksById = new Map(tracks.map(track => [track.target, track]));
  const restaurantAliases = Object.entries(restaurantTagAliases).map(([tag, aliases]) => [tag, [tag, ...aliases]]);
  const categories = ["activity", "restaurant", "music"];
  const matches = {
    duration: /最快|最省时|时间最短|耗时最少/,
    distance: /最近|距离最短|离我近|近一点/,
    now: /现在|马上|立即|开放|营业|开门/,
    kids: /亲子|小孩|孩子|儿童|小朋友/,
    parking: /停车|车位/,
    noLyrics: /不要有?歌词|没有歌词|没歌词|无歌词|不带歌词|不唱|纯音乐/,
    water: /玩.*水|戏水|泼水/,
    quiet: /安静|民俗|祈福|浴佛/,
    crafts: /手作|做花环/,
    calm: /回程|舒缓|安静|慢一点/,
    festive: /热闹|欢快|节日|宋干节|鼓点/,
    relaxed: /轻松|放松/,
  };

  function restaurantClauses(text) {
    return text.split(/[，。！？；,.!?;]|而且|并且|同时|另外|但是|(?=最好|希望|尽量|优先|必须|不要求|不需要|不用考虑|(?<!不)一定要)/).filter(Boolean);
  }

  function mentionedRestaurantTags(text) {
    return restaurantAliases.filter(([, aliases]) => aliases.some(alias => text.includes(alias))).map(([tag]) => tag);
  }

  function restaurantRequest(text) {
    return /找|搜|推荐|挑选/.test(text) && /店|地方|哪家|吃/.test(text) &&
      (mentionedRestaurantTags(text).length > 0 || featureSpeechCandidate(text) !== null);
  }

  function featureSpeechCandidate(text) {
    for (const [heard, expected] of Object.entries(restaurantSpeechVariants)) {
      const start = text.indexOf(heard);
      if (start < 0) continue;
      const tail = text.slice(start + heard.length);
      if (!/^(?:[，。！？,.;；\s]|的|吗|座位|餐位|$)/.test(tail)) continue;
      return { tag: mentionedRestaurantTags(expected)[0], corrected: text.slice(0, start) + expected + tail };
    }
    return null;
  }



  function restaurantFeatures(text, previous = {}) {
    const features = { ...previous };
    for (const clause of restaurantClauses(text)) {
      for (const tag of mentionedRestaurantTags(clause)) {
        if (/不要求|不需要|不一定要|不用考虑|无所谓|有无都行/.test(clause)) delete features[tag];
        else features[tag] = /希望|最好|尽量|优先/.test(clause) ? "prefer" : "required";
      }
    }
    return features;
  }

  function featureFilters(features = {}) {
    const tags = Object.keys(features);
    return { required: tags.filter(tag => features[tag] === "required"), preferred: tags.filter(tag => features[tag] === "prefer") };
  }

  function matchesItemName(item, text) {
    const lower = text.toLowerCase();
    return [item.name, ...(item.aliases || [])].some(alias => alias && lower.includes(alias.toLowerCase()));
  }

  function constraints(category, text, previous = {}) {
    const q = {};
    if (category === "music") {
      if (matches.noLyrics.test(text)) q.noLyrics = true;
      else if (/歌词也行|有歌词也可以|不限制歌词/.test(text)) q.noLyrics = false;
      if (matches.festive.test(text)) q.mood = "festive";
      else if (matches.calm.test(text)) q.mood = "calm";
      else if (matches.relaxed.test(text)) q.mood = "relaxed";
      const named = [...playlists, ...tracks].find(item => matchesItemName(item, text));
      if (named) q.target = named.target;
      else if (q.mood) q.target = null;
    } else {
      if (matches.duration.test(text)) q.sort = "duration";
      else if (matches.distance.test(text)) q.sort = "distance";
      if (matches.now.test(text)) q.now = true;
      const kidsText = category === "restaurant" ? ["儿童餐", ...(restaurantTagAliases["儿童餐"] || [])]
        .reduce((remaining, alias) => remaining.replaceAll(alias, ""), text) : text;
      if (/不需要亲子|不用考虑孩子/.test(kidsText)) q.kids = false;
      else if (matches.kids.test(kidsText)) q.kids = true;
      const parkingText = category === "restaurant" ? restaurantClauses(text).findLast(clause => matches.parking.test(clause)) || "" : text;
      if (/停车无所谓|不用停车|不用考虑停车|不要求停车/.test(parkingText)) q.parking = null;
      else if (matches.parking.test(parkingText)) q.parking = /希望|最好|尽量|优先/.test(parkingText) ? "prefer" : "required";
      if (category === "restaurant") q.restaurantFeatures = restaurantFeatures(text, previous.restaurantFeatures);
      if (matches.water.test(text)) q.tags = ["戏水", "泼水"];
      else if (matches.quiet.test(text)) q.tags = ["安静", "民俗"];
      else if (matches.crafts.test(text)) q.tags = ["花环手作"];
      const named = places.find(item => item.category === category && matchesItemName(item, text));
      if (named) q.target = named.target;
    }
    return { ...previous, ...q };
  }

  function detectCategory(text) {
    return places.find(item => matchesItemName(item, text))?.category ??
      ([...playlists, ...tracks].some(item => matchesItemName(item, text)) ? "music" : null);
  }

  function isRefinement(category, text) {
    if (category === "music") return /换.*(?:热闹|舒缓|安静|音乐|歌|轻松)|^(?:不要有?歌词|只听纯音乐|有歌词也可以)/.test(text);
    if (category === "restaurant") {
      if (/^(?:帮我|给我)?找一家.*(?:餐厅|饭店|店)/.test(text)) return false;
      text = text.replace(/^(?:(?:而且|并且|同时|另外|再加上|再加|还|也|那|但要)+)/, "");
      if (/^(?:要|得|必须|一定|最好|希望|尽量|优先|加|找|想|不要求|不用|换|有|能|看)/.test(text) && mentionedRestaurantTags(text).length) return true;
    }
    return /^(?:要|得|必须|最好|带|更|找个|想去|想找|想要|希望|离我|不要求|不用|只要|换).*(?:停车|车位|小孩|孩子|亲子|近|快|开放|营业|安静|祈福|民俗|手作|花环|戏水|玩.*水|泼水)|^适合(?:小孩|孩子)|^有停车位/.test(text);
  }

  function minute(time) {
    const [hour, minutes] = time.split(":").map(Number);
    return hour * 60 + minutes;
  }

  function placeOptions(category, q, time, excluded) {
    const now = minute(time);
    const sort = q.sort || "distance";
    const { required, preferred } = featureFilters(q.restaurantFeatures);
    const preferenceScore = place => preferred.filter(tag => place.tags.includes(tag)).length
      + Number(q.parking === "prefer" && place.parking === "available");
    return places.filter(place =>
      place.category === category &&
      (!q.target || place.target === q.target) &&
      (!q.now || (minute(place.opensAt) <= now && now + place.duration / 60 < minute(place.closesAt))) &&
      (!q.kids || place.childFriendly) &&
      (q.parking !== "required" || place.parking === "available") &&
      required.every(tag => place.tags.includes(tag)) &&
      (!q.tags || q.tags.some(tag => place.tags.includes(tag))) &&
      !excluded.includes(place.target)
    ).sort((a, b) => preferenceScore(b) - preferenceScore(a) ||
      a[sort] - b[sort] || a.distance - b.distance || a.target.localeCompare(b.target));
  }

  function musicOptions(q, excluded) {
    const songs = tracks.map(track => ({
      ...track, tags: [track.genre, ...track.scenes], trackIds: [track.target],
      mood: track.scenes.includes("热闹") ? "festive" : track.scenes.includes("回程") ? "calm" : "relaxed",
    }));
    const mood = q.mood || "relaxed";
    return [...playlists, ...songs].flatMap(item => {
      const relatedMood = mood === "relaxed" && item.mood === "calm";
      if ((q.target && item.target !== q.target) || (!q.target && q.mood && item.mood !== mood && !relatedMood)
          || excluded.includes(item.target)) return [];
      const songList = item.trackIds.map(id => tracksById.get(id)).filter(track => !q.noLyrics || !track.hasLyrics);
      const selected = songList.find(track => track.playable);
      return selected ? [{ ...item, selected, songList, kind: tracksById.has(item.target) ? "歌曲" : "歌单" }] : [];
    }).sort((a, b) => Number(b.mood === mood) - Number(a.mood === mood));
  }

  function lookup(category, criteria, time, excluded = []) {
    const music = category === "music";
    const options = music ? musicOptions(criteria, excluded) : placeOptions(category, criteria, time, excluded);
    const base = { isMock: true, provider: "demo_catalog", type: music ? "music" : "place", catalogQuery: { category, criteria, time, excluded } };
    const candidates = options.map(candidate => {
      const item = { ...base, ...candidate, status: "ok", tags: candidate.tags };
      if (music) return {
        ...item, track: sharedAudio.track, audioSourceId: sharedAudio.id,
        image: candidate.cover || candidate.selected?.cover || "",
        detail: [candidate.kind, candidate.artist, candidate.tags.join(" · "), sharedAudio.label].filter(Boolean).join(" · "),
        prompt: "已选" + candidate.name + "。要播放吗？",
      };
      const parkingLabel = { available: "有停车位", unavailable: "无停车位", unknown: "停车待核实" };
      return {
        ...item,
        image: candidate.image || "",
        detail: (category === "restaurant" ? candidate.tags.join("、") + " · " : "") +
          (candidate.distance / 1000).toFixed(1) + " 公里 · 约 " + Math.round(candidate.duration / 60) + " 分钟 · " +
          parkingLabel[candidate.parking] + " · " + candidate.opensAt + "–" + candidate.closesAt,
        prompt: "已选" + candidate.name + "。要开始导航吗？",
      };
    });
    const features = featureFilters(criteria.restaurantFeatures);
    const filters = music
      ? [criteria.mood && { festive: "节庆欢快", relaxed: "轻松", calm: "舒缓" }[criteria.mood], criteria.noLyrics && "无歌词"]
      : [criteria.now && "现在可去", criteria.kids && "适合孩子",
          criteria.parking === "required" && "有停车位", criteria.parking === "prefer" && "优先好停车",
          ...features.required.map(tag => "要求" + tag), ...features.preferred.map(tag => "优先" + tag),
          criteria.tags?.join("或"), criteria.sort === "duration" ? "用时最短优先" : "距离最近优先"];
    const named = (music ? [...playlists, ...tracks] : places).find(item => item.target === criteria.target);
    const filterLabels = [named?.name, ...filters].filter(Boolean);
    const name = music ? "可播音乐" : category === "restaurant" ? "餐厅" : "活动地点";
    return {
      ...base, candidates, filterLabels,
      status: candidates.length ? "results" : "no_result",
      reason: candidates.length ? undefined : "catalog_no_result",
      prompt: candidates.length ? "找到 " + candidates.length + " 项" + name + "。可以说第几个。" : "当前条件下没有匹配的" + name + "。试着调整筛选条件。",
    };
  }

  return {
    categories, defaultQueries, lookup, constraints, detectCategory, isRefinement,
    restaurantClauses, mentionedRestaurantTags, featureFilters, restaurantRequest, featureSpeechCandidate,
  };
})();
