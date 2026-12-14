"use strict";

window.CabinDialogue = (() => {
  const food = /饿了|饿啦|肚子饿|吃饭|吃个饭|吃点|找吃的|哪里吃|去哪(?:里|儿)?吃|午饭|晚饭|午餐|晚餐|饭店|餐厅|吃东西|填肚子/;
  const planning = /(?:去哪(?:里|儿)?|到哪(?:里|儿)?|在哪(?:里|儿)?|哪儿|哪里|哪家|哪一家|吃什么|找个地方|找一家|有没有|要不|要不要|不如|想找|想去|吃哪)/;
  const agreement = /^(?:好[啊呀吧的]|行[啊呀吧]|可以[啊呀吧]?|对[啊呀]?|嗯[嗯啊]?|我也饿)/;
  const current = /现在|今天|这会儿|接下来|要不|那咱们|那我们|附近哪/;
  const historical = /昨天|前天|去年|以前|上次|明天|后天|下周|过几天|改天|过会儿|晚点|假如|假设|我朋友说|视频里说/;
  const cancellation = /算了|不用找|不用了|先不吃|还不饿|不想吃|不去吃|到家再吃|回家再吃|改天再吃|吃过了|已经吃了|已经订好了/;
  const directedConfirm = /^(?:好(?:的)?|那|就)?(?:开始导航|导航(?:到|去)(?:这家|那里|那家)|确认导航|就导航去这家)(?:吧|啊)?$/;

  function cues(text) {
    const clauses = text.split(/[，。！？、；,.!?;]+/).map(part => part.trim()).filter(Boolean);
    const active = clauses.filter((part, index) => !historical.test(part) &&
      (!clauses.slice(0, index).some(before => historical.test(before)) || current.test(part)));
    const useful = active.join("，");
    const nonCurrent = historical.test(text) && !active.some(part =>
      food.test(part) || planning.test(part) || window.SongkranCatalog.restaurantRequest(part));
    return {
      food: food.test(useful),
      plan: active.some(part => planning.test(part)),
      agree: active.some(part => agreement.test(part)),
      preference: /停车|车位|孩子|亲子|小孩|快一点|最近|最省时|离我近|目的地附近|沿路|顺路/.test(useful) ||
        window.SongkranCatalog.mentionedRestaurantTags(useful).length > 0,
      nonCurrent,
      excluded: cancellation.test(text) || nonCurrent,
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

  return { cues, structure, directedConfirm: phrase => directedConfirm.test(phrase) };
})();
