"use strict";

const data = window.SongkranData;
const app = document.querySelector("#app");
const startup = document.querySelector("#startup-home");
const cockpitViewport = document.querySelector(".cockpit-viewport");
const cockpitFrame = document.querySelector(".cockpit-frame");
const voice = document.querySelector("#voice");
const player = document.querySelector("#player");
const query = new URLSearchParams(location.search);
const acceptance = query.get("mode") === "acceptance";
const openAlbumOnLoad = !acceptance && ["family", "sample"].includes(query.get("album"));
const storageKey = "songkran-demo-album-v1";
const oldSampleStorageKey = storageKey + "-sample";
const festivalShortcuts = acceptance ? data.festival.shortcuts : data.festival.demoShortcuts;
const singleTurn = query.get("intent") === "single";
const rulesOnly = query.get("intent") === "rules" || singleTurn;
const testTools = query.get("tools") === "1";
const stageNames = { departure: "出发", outbound: "途中", return: "回程" };
const vehicleNames = { parked: "驻车", driving: "行车", unknown: "车况未知" };
const purposeLabels = { help: "主动帮助", album: "家庭相册" };
const stateLabels = { off: "未开启", on: "已开启", paused: "已暂停", revoked: "已撤回", ended: "已结束" };
const outputs = { pending: "等待执行", adopted: "已采纳", cancelled: "已取消", failed: "执行失败", not_executed: "未执行", unverifiable: "无法验证" };
const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, ch => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
})[ch]);
const e = escapeHtml;

function readAlbum() {
  try {
    const stored = localStorage.getItem(storageKey);
    const previousSample = !acceptance && stored === null ? localStorage.getItem(oldSampleStorageKey) : null;
    const value = JSON.parse(stored ?? previousSample ?? "null");
    if (!Array.isArray(value?.slots)) return null;
    for (const slot of value.slots) {
      if (slot.caption_state === "matched_quote" && /[\u0E00-\u0E7F]/.test(slot.caption)) {
        slot.caption = data.assets[slot.id]?.quote || "";
      }
    }
    if (previousSample !== null) {
      try {
        localStorage.setItem(storageKey, JSON.stringify(value));
        localStorage.removeItem(oldSampleStorageKey);
      } catch { /* Keep the previous copy if storage is full. */ }
    }
    return value;
  } catch {
    return null;
  }
}

function initialState(greeted = false) {
  return {
    sessionId: "demo-" + (crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint32Array(3)), n => n.toString(36)).join("-")),
    page: openAlbumOnLoad ? "album" : "home", albumReturnPage: "home", frameIndex: null, browsingPhotoId: null, modal: "", vehicle: "parked", stage: "departure",
    sound: true, priority: "free", network: true, greeted: greeted || openAlbumOnLoad, companionDismissed: false,
    cabinTemp: data.cockpit.cabinTemp, mediaVolume: data.cockpit.mediaVolume, activeScene: "silent",
    market: query.get("market") ?? data.festival.market,
    trialEligible: query.has("eligible") ? query.get("eligible") === "1" : data.trial.eligible,
    localDate: query.get("date") ?? data.festival.localDate, albumWindow: null,
    serviceProvider: songkranServices.available && query.get("services") === "live" && !acceptance ? "live" : "sample",
    purpose: { help: acceptance ? "off" : "on", album: acceptance ? "off" : "on" }, purposeRevision: { help: 0, album: 0 },
    activeRoute: data.navigation.original, navTask: data.navigation.taskId, place: null, routeOverview: false,
    selectedCase: data.defaults.caseId, profile: data.defaults.albumProfile,
    capture: new Set(), draft: null, albumError: "",
    saved: readAlbum(), source: "live", liveFrames: new Map(), livePhoto: null,
    takingPhoto: false, liveSpeech: "", photoSequence: 0, failSave: false, albumEverOpened: false, albumSavedThisTrip: false,
    events: [], advice: null, counter: 0, seen: new Set(), toast: "", logFilter: "all",
    currentMoment: null, track: null, voiceCaption: "", requestSequence: 0, albumView: "preview", albumEnteredFromGallery: false,
    cabinTopic: null, cabinSequence: 0, cabinReplay: 0, featureClarification: null,
    routeGeometry: null, livePartial: "", liveListening: false, adviceTimer: null, lastHighlight: null, selectedPhotos: new Set(),
    explicitVoiceActive: false, explicitVoiceTimer: null, cloudSpeech: false, cloudState: "checking",
    nameAttentionUntil: 0,
    autoStartCloudSpeech: !acceptance && !openAlbumOnLoad,
    cameraPipOpen: !acceptance, photoToast: null, photoFlash: false, albumRedraw: null,
    albumSelectionTouched: false, albumOutput: "", albumExporting: false,
    photoMode: "调色", grid: false,

  };
}

let s = initialState();
let speechToken = 0;
let toastTimer;
let captionTimer;
let photoToastTimer;
let photoFlashTimer;
let speechOutput = null;
let replyRequest = null;
let replyUrl = null;
const enabled = purpose => s.purpose[purpose] === "on";
const parked = () => s.vehicle === "parked";
const audioSafe = () => s.vehicle !== "unknown" && s.priority === "free";
const canBrowseAlbum = () => !acceptance || parked();
const canUseAlbumDraft = () => !acceptance || (parked() && s.stage === "return" && s.purpose.album !== "revoked");
const canPreview = () => canUseAlbumDraft() && s.draft?.length > 0;

function photoAsset(id) {
  return s.liveFrames.get(id) || data.assets[id];
}

function frameFor(slot) {
  const base = slot.photo || photoAsset(slot.id);
  if (!base) return base;
  return slot.aiImage ? { ...base, image: slot.aiImage } : base;
}

const devices = new LiveDevices({
  voiceGateway: data.assistant.voiceGateway,
  changed: () => { captureStage(); refreshDevices(); },
  heard: (text, info) => handleVoice(text, info),
  partial: text => {
    if (/�|([\u4e00-\u9fff])\1{3}/u.test(text)) return;
    s.livePartial = text;
    refreshTranscript();
  },
  speaking: active => { s.liveListening = active; refreshTranscript(); },
  singleTurn: () => s.explicitVoiceActive,
  isAssistantCall: text => data.assistant.callPrefix.test(text),
  outputAudio: () => speechOutput?.pending ? null : speechOutput,
  interrupt: output => {
    if (speechOutput !== output || !audioSafe()) return false;
    stopVoice();
    event("voice_barged_in", { purpose: "help", payload: { playback_source: output.source } });
    return true;
  },
  normalize: text => data.normalizeVoice(text),
  speechError: code => {
    const reasons = {
      speech_auth: "MiniMax 密钥无效或无权限",
      speech_balance: "MiniMax 可用额度不足",
      speech_protocol: "转写数据不完整",
      invalid_audio: "语音片段未被接受",
      speech_not_configured: "请先配置云端语音",
      speech_limit: "转写额度不足或请求过快",
      speech_timeout: "云端转写超时",
      speech_disconnected: "转写连接已断开",
    };
    const reason = reasons[code] || "云端转写暂不可用";
    if (enabled("help") && s.cloudSpeech && [
      "speech_timeout", "speech_disconnected", "speech_unavailable", "speech_protocol", "invalid_audio", "speech_limit",
    ].includes(code)) {
      clearCabinDialogue();
      s.nameAttentionUntil = 0;
      devices.report("mic", reason + "，继续监听");
      setToast(reason + "，可以再说一次");
      render();
      return;
    }
    s.autoStartCloudSpeech = false;
    s.cloudSpeech = false;
    stopVoice();
    clearCabinDialogue();
    stopExplicitVoice();
    devices.report("mic", reason);
    setToast(reason + "，请在设置中重新启用");
    if (s.modal === "permissions") render();
  },
  context: () => ({ session: s, helpRevision: s.purposeRevision.help, advice: s.advice, revision: s.advice?.revision,
    delivered: s.advice?.delivered, navTask: s.navTask, modal: s.modal, clarification: s.featureClarification,
    clarificationDelivered: s.featureClarification?.delivered, nameAttentionUntil: s.nameAttentionUntil,
    albumRedrawPending: Boolean(s.albumRedraw && ["confirm", "preview"].includes(s.albumRedraw.status)) }),
  gesture: () => takeLivePhoto(true, "gesture"),
  frameObserved: () => detectVisualHighlight(),
  canListen: () => s.cloudSpeech && (enabled("help") || s.explicitVoiceActive) && audioSafe() && !document.hidden,
});

function syncDevices(retry = false) {
  devices.sync({ mic: s.cloudSpeech && (enabled("help") || s.explicitVoiceActive) && s.vehicle !== "unknown",
    camera: enabled("album") && s.source === "live" && s.vehicle !== "unknown" }, retry);
}

function stopExplicitVoice() {
  clearTimeout(s.explicitVoiceTimer);
  s.nameAttentionUntil = 0;
  if (!enabled("help")) s.cloudSpeech = false;
  s.explicitVoiceActive = false;
  syncDevices();
}

function event(name, fields = {}) {
  const payload = {
    event_id: s.sessionId + "-e" + (s.events.length + 1),
    event_name: name, session_id: s.sessionId, festival_local_date: s.localDate,
    occurred_at: new Date().toISOString(), vehicle_state: s.vehicle,
    trial_group: data.trialGroup, vehicle_model: data.vehicleModel, software_version: data.softwareVersion,
    ...fields,
  };
  s.events.push(payload);
}

function adviceEvent(name, a, payload) {
  event(name, { advice_id: a.id, metric_service_type: a.tool.type, payload: { ...payload, source: a.tool.provider || "sample" } });
}

function setToast(message) {
  s.toast = message;
  refreshTranscript();
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { s.toast = ""; refreshTranscript(); }, 3600);
}

function refreshVolume() {
  const volume = s.mediaVolume / 100;
  player.volume = speechOutput ? Math.min(volume, .22) : volume;
}

function finishVoice(token) {
  if (token !== speechToken) return;
  if (replyUrl) {
    URL.revokeObjectURL(replyUrl);
    replyUrl = null;
  }
  speechOutput = null;
  refreshVolume();
  refreshTranscript();
}

function say(message, onStart) {
  if (!s.sound || !audioSafe() || document.hidden) return false;
  stopVoice();
  if (!devices.speechAvailable || !s.cloudSpeech || !s.network || message.length > 360) {
    setToast(message);
    return false;
  }
  const token = speechToken;
  const controller = new AbortController();
  replyRequest = controller;
  const pending = { token, source: "minimax", text: message, pending: true };
  speechOutput = pending;
  refreshTranscript();
  const current = () => token === speechToken && s.cloudSpeech && s.sound && audioSafe() && !document.hidden;
  const showSubtitle = () => {
    if (!current() || speechOutput !== pending) return;
    finishVoice(token);
    setToast(message);
    event("speech_reply_fallback", { purpose: "help", payload: { reason_code: "cloud_reply_unavailable" } });
  };
  void (async () => {
    try {
      const response = await devices.voiceFetch("/device/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: message }),
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(9000)]),
      });
      if (!response.ok || response.headers.get("Content-Type")?.split(";")[0] !== "audio/mpeg") {
        throw new Error("tts_unavailable");
      }
      const audio = await response.blob();
      if (!current()) return;
      // The conversation takes priority if a passenger spoke during synthesis.
      if (devices.utterance || devices.processing) { finishVoice(token); return; }
      replyUrl = URL.createObjectURL(audio);
      voice.src = replyUrl;
      voice.onended = () => finishVoice(token);
      voice.onerror = showSubtitle;
      await voice.play();
      if (!current()) return;
      pending.pending = false;
      refreshVolume();
      refreshTranscript();
      onStart?.();
    } catch {
      if (!current() || controller.signal.aborted) return;
      if (devices.utterance || devices.processing) { finishVoice(token); return; }
      showSubtitle();
    } finally {
      if (replyRequest === controller) replyRequest = null;
    }
  })();
  return true;
}

function stopVoice() {
  speechToken++;
  replyRequest?.abort();
  replyRequest = null;
  speechOutput = null;
  voice.pause();
  voice.onended = voice.onerror = voice.onplaying = null;
  if (replyUrl) {
    URL.revokeObjectURL(replyUrl);
    replyUrl = null;
  }
  refreshVolume();
  refreshTranscript();
}

function showGreeting() {
  if (s.greeted || !audioSafe() || s.trialEligible !== true || s.market !== "TH" || !data.festival.trialDates.includes(s.localDate) || !data.trial.models.includes(data.vehicleModel)) return false;
  // 演示按页面加载去重。只有验收入口跨刷新保存当天的邀请记录。
  if (acceptance) {
    const key = "songkran-invite:" + s.localDate;
    try {
      if (localStorage.getItem(key)) { s.greeted = true; return false; }
      localStorage.setItem(key, "1");
    } catch { return false; }
  }
  s.greeted = true;
  s.page = "home";
  s.modal = "festival";
  event("trial_invite_shown", { payload: { qualifying: true } });
  if (s.cloudSpeech) say(data.festival.welcomeMessage);
  return true;
}

function dismissGreeting() {
  if (s.modal !== "festival") return;
  s.modal = "";
  event("trial_invite_dismissed");
  stopVoice();
}

async function activateFestivalShortcut(shortcut, text = shortcut?.label) {
  if (!shortcut || s.modal !== "festival" || !parked() || !audioSafe()) return;
  const example = shortcut.caseId && data.cases.find(item => item.id === shortcut.caseId);
  if (!shortcut.answer && !example) return;
  s.modal = "";
  stopVoice();
  if (shortcut.answer) {
    setToast(shortcut.answer);
    say(shortcut.answer);
  } else {
    s.selectedCase = shortcut.caseId;
    s.currentMoment = { ...example, text, intent: "explicit", entry: "festival" };
    await simulateSpeech(s.currentMoment);
  }
}

function festivalVoiceAction(spoken) {
  const phrase = spoken.replace(/^(?:小艺|车内助手|车机|助手)/, "");
  if (/^(?:关闭|收起)(?:宋干节|节日)?(?:祝福|弹窗|卡片?)$/.test(phrase)) return { control: "close" };
  if (/^(?:再(?:听|播|放)(?:一遍|一次)?|听|重播|重放)(?:一下)?(?:宋干节|节日)?祝福$/.test(phrase)) return { control: "replay" };
  if (/^(?:关闭|收起)万佛节(?:提醒|卡片?)?$/.test(phrase)) return { control: "companion" };
  const ordinal = phrase.match(/^(?:选|选择|我选)?第([一二三123])(?:个|项|条)(?:吧)?$/);
  const number = ordinal && (Number(ordinal[1]) || "一二三".indexOf(ordinal[1]) + 1);
  const exact = festivalShortcuts.find(shortcut => shortcut.label === phrase);
  if (exact || number) return { shortcut: exact || festivalShortcuts[number - 1] };
  // Match short requests in the welcome card context without interpreting a conversation about yesterday or a refusal.
  if (CabinDialogue.cues(phrase).excluded ||
      /不要|不用|别(?:查|找|放|导航|推荐)|不想去|不想听/.test(phrase)) return null;
  const festival = /宋干节|泼水节|泰国新年|这个节日/.test(phrase);
  const topics = {
    customs: /民俗|习俗|风俗|民俗文化|怎么过/.test(phrase) && (festival || /^(?:想了解|讲讲|介绍|说说|了解)?(?:一下)?(?:民俗|习俗|风俗)(?:吧)?$/.test(phrase)),
    food: /美食|吃什么|传统食物|传统小吃/.test(phrase) && (festival || /^(?:介绍|说说|推荐|讲讲)?(?:一下)?(?:传统美食|节日美食)(?:吧)?$/.test(phrase)),
    activity: /活动|广场|哪里能玩水|哪里能泼水/.test(phrase) && (festival || /泼水|^(?:导航去|找|查|看看)?(?:一下)?附近(?:有|的)?(?:什么)?活动/.test(phrase)),
    traffic: /^(?:帮我|请)?(?:查|看看|了解)(?:一下)?(?:当前|前方)?路况(?:吧)?$/.test(phrase),
    music: /^(?:帮我|请)?(?:播(?:放)?|放|听|来点)(?:点|首|一首)?(?:宋干节|节日)(?:音乐|歌曲|歌)(?:吧)?$/.test(phrase),
  };
  const matches = festivalShortcuts.filter(shortcut => topics[shortcut.voiceTopic || shortcut.caseId]);
  return matches.length === 1 ? { shortcut: matches[0] } : null;
}

function captureStage() {
  if (!enabled("album") || s.vehicle === "unknown") return;
  if (s.source === "sample" && s.modal === "options") return;
  if (s.source === "live" && (!devices.cameraReady || s.takingPhoto)) return;
  const stageKey = s.stage + "/" + s.purposeRevision.album;
  if (s.albumWindow?.key !== stageKey) closeCaptureWindow("stage_changed");
  if (s.capture.has(stageKey)) return;
  s.capture.add(stageKey);
  s.albumWindow = { key: stageKey, stage: s.stage, revision: s.purposeRevision.album };
  s.albumEverOpened = true;
  event("capture_window_opened", { purpose: "album", payload: { stage: s.stage } });
  if (s.source === "live") {
    devices.resetFrames();
    s.lastHighlight = null;
  } else {
    const allowed = data.albumProfiles[s.profile].filter(id => data.assets[id]?.stage === s.stage);
    for (const id of allowed) s.capture.add(id);
  }
}

function closeCaptureWindow(reason) {
  if (!s.albumWindow) return;
  event("capture_window_closed", { purpose: "album", payload: { stage: s.albumWindow.stage, reason_code: reason } });
  s.albumWindow = null;
}

function albumSlot(id) {
  const asset = photoAsset(id);
  const matched = asset.quote && asset.event === asset.quoteEvent && asset.quote_clock_id !== "unverified";
  return { id, caption: matched ? asset.quote : "", caption_state: matched ? "matched_quote" : "no_quote" };
}

function candidateIds() {
  const captured = [...s.capture].filter(id => {
    const asset = photoAsset(id);
    if (!asset || (asset.session_id && asset.session_id !== s.sessionId)
        || (asset.purpose && asset.purpose !== "album") || asset.window === "paused") return false;
    return s.source === "sample" || (asset.session === s.sessionId && asset.purpose === "album");
  });
  if (acceptance) return captured;
  return [...new Set([...captured.reverse(), ...data.albumProfiles[data.defaults.albumProfile]])];
}

function addLiveCandidate(frame, stage, kind, revision) {
  const id = "live-" + (++s.photoSequence);
  const asset = { ...frame, id, stage, time: new Intl.DateTimeFormat("zh-CN", {
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).format(new Date()), title: stageNames[stage] + (kind === "highlight" ? "高光候选" : "实拍"),
    event: id, manual: kind !== "highlight", kind, session: s.sessionId, purpose: "album", revision,
    timestamp: frame.timestamp ?? performance.now(),
    windowStart: kind === "highlight" ? devices.frames[0]?.timestamp ?? frame.timestamp : frame.timestamp,

  };
  s.livePhoto = asset;
  if (asset.manual || asset.quality >= data.albumMinQuality) {
    if (s.liveFrames.size >= data.timing.maxCandidates) {
      const replacement = [...s.liveFrames.entries()].find(([key, value]) => !value.manual && !s.draft?.some(slot => slot.id === key));
      if (!replacement) return false;
      s.liveFrames.delete(replacement[0]);
      s.capture.delete(replacement[0]);
    }
    s.liveFrames.set(id, asset);
    s.capture.add(id);
    event("album_highlight_candidate", { purpose: "album", payload: { stage, source: kind } });
    if (acceptance && !s.albumSelectionTouched && !s.albumSavedThisTrip && !s.albumExporting && !(s.page === "album" && s.draft?.length)) s.draft = null;
    if (!acceptance && asset.manual && s.page === "album" && s.albumView === "preview" && !s.albumExporting) {
      s.browsingPhotoId = id;
    }
    return true;
  }
  return false;
}

async function takeLivePhoto(manual, kind = manual ? "manual" : "highlight", sampledFrame = null) {
  if (!enabled("album") || s.source !== "live" || !devices.cameraReady || s.vehicle === "unknown") {
    if (manual) {
      setToast("相册拍照尚未就绪，请允许访问摄像头。");
      refreshDevices();
    }
    return;
  }
  if (s.takingPhoto) return;
  const active = s;
  const stage = s.stage;
  const revision = s.purposeRevision.album;
  s.takingPhoto = true;
  try {
    const frame = sampledFrame || await devices.photo();
    if (s !== active) return;
    if (revision !== s.purposeRevision.album || !enabled("album") || s.stage !== stage) {
      event("album_candidate_discarded", { purpose: "album", payload: { reason_code: "capture_context_changed" } });
      return;
    }
    if (!frame) return;
    const kept = addLiveCandidate(frame, stage, kind, revision);
    if (manual && kept) {
      const caption = acceptance ? "已拍下，回程驻车后可查看" : "照片已加入家庭相册";
      showPhotoToast(s.livePhoto, kind);
      setToast(caption);
      if (!speechOutput) say(caption);
    } else if (manual) setToast("本次候选已满，请先保存或删除候选。");
  } catch {
    if (manual && s === active) setToast("取景或拍照失败，请重试。");
  } finally {
    active.takingPhoto = false;
    if (s === active) {
      compileAlbum();
      render();
    }
  }
}

function showPhotoToast(asset, kind = "manual") {
  if (!asset) return;
  clearTimeout(photoToastTimer);
  clearTimeout(photoFlashTimer);
  const liveCount = s.liveFrames.size;
  s.photoFlash = true;
  s.photoToast = {
    id: asset.id,
    src: asset.image || asset.src || "",
    kind,
    title: kind === "gesture" ? "手势拍照成功" : "拍照成功",
    subtitle: acceptance ? "已拍下，回程驻车后可查看" : `已加入家庭相册 · 本次共 ${liveCount} 张实拍`,
    canView: !acceptance || canBrowseAlbum(),
  };
  photoFlashTimer = setTimeout(() => {
    if (!s.photoFlash) return;
    s.photoFlash = false;
    const flash = app.querySelector(".cabin-pip-flash");
    if (flash) flash.classList.remove("active");
  }, 260);
  photoToastTimer = setTimeout(() => {
    if (s.photoToast?.id !== asset.id) return;
    s.photoToast = null;
    app.querySelector(".photo-captured-toast")?.remove();
  }, 4800);
}

function dismissPhotoToast() {
  clearTimeout(photoToastTimer);
  s.photoToast = null;
}

function detectVisualHighlight() {
  if (!enabled("album") || s.source !== "live" || s.vehicle === "unknown" || s.takingPhoto || (acceptance && s.albumSavedThisTrip)) return;
  if (s.lastHighlight && performance.now() - s.lastHighlight.timestamp < data.timing.highlightPeriodMs) return;
  const alreadyKept = [...s.liveFrames.values()].filter(frame => frame.kind === "highlight" && frame.fingerprint).slice(-8);
  const frame = devices.highlight(s.lastHighlight, data.albumMinQuality, alreadyKept);
  if (!frame) return;
  s.lastHighlight = frame;
  void takeLivePhoto(false, "highlight", frame);
}

function compileAlbum() {
  if (!canUseAlbumDraft() || (acceptance && s.purpose.album === "off") || s.draft !== null || s.takingPhoto) return;
  const ranked = candidateIds().sort((a, b) => photoAsset(b).quality - photoAsset(a).quality);
  const events = new Set();
  const eligible = ranked.filter(id => {
    const eventKey = photoAsset(id).event || id;
    if (events.has(eventKey)) return false;
    events.add(eventKey);
    return true;
  });
  const firstPerStage = [...new Map(eligible.slice().reverse().map(id => [photoAsset(id).stage, id])).values()];
  const picked = [...firstPerStage, ...eligible.filter(id => !firstPerStage.includes(id))].slice(0, 4);
  if (s.source === "live") {
    const order = [...s.liveFrames.keys()];
    picked.sort((a, b) => order.indexOf(a) - order.indexOf(b));
  } else picked.sort((a, b) => photoAsset(a).time.localeCompare(photoAsset(b).time));
  s.draft = picked.map(albumSlot);
  s.selectedPhotos = new Set(picked);
  event("album_candidates_ready", { purpose: "album", payload: { candidate_count: eligible.length, ...(eligible.length ? {} : { reason_code: "no_eligible_candidates" }) } });
}

function togglePhoto(id) {
  if (!canUseAlbumDraft() || !s.draft || !candidateIds().includes(id) || s.albumExporting) return;
  if (s.selectedPhotos.has(id)) s.selectedPhotos.delete(id);
  else if (s.selectedPhotos.size < 4) s.selectedPhotos.add(id);
  else { setToast("四格已选满，先取消一张再换。"); return; }
  s.albumSelectionTouched = true;
  s.draft = s.draft.filter(slot => s.selectedPhotos.has(slot.id));
  if (s.selectedPhotos.has(id)) s.draft.push(albumSlot(id));
  s.frameIndex = Math.max(0, s.draft.findIndex(slot => slot.id === id));
  s.browsingPhotoId = !acceptance && !s.selectedPhotos.has(id) ? id : null;
  s.photoMode = "调色";
  s.albumOutput = "";
}

async function generateFour() {
  if (!canPreview() || s.selectedPhotos.size !== 4 || s.albumExporting) return;
  const session = s;
  const revision = s.purposeRevision.album;
  const selection = [...s.selectedPhotos];
  const slots = s.draft.filter(slot => candidateIds().includes(slot.id) && selection.includes(slot.id));
  if (slots.length !== 4) return;
  const frames = slots.map(frameFor);
  s.albumExporting = true;
  s.albumSelectionTouched = true;
  render();
  try {
    const output = await renderSongkranCollage(slots, frames, { title: "宋干节家庭四格", date: data.festival.dateLabel });
    if (s !== session || s.purposeRevision.album !== revision || !canUseAlbumDraft() || !selection.every(id => s.selectedPhotos.has(id))) return;
    s.draft = slots;
    s.photoMode = "四格";
    s.browsingPhotoId = null;
    s.albumOutput = output;
    event("album_collage_generated", { purpose: "album", payload: { candidate_count: 4, output_type: "photo_grid" } });
  } catch {
    if (s === session) setToast("四格生成失败，可重试。候选仍保留。");
  } finally {
    session.albumExporting = false;
    if (s === session) render();
  }
}

function finalize(a, outcome, signal) {
  if (!a || s.advice !== a || (a.outcome && a.outcome !== "pending")) return;
  a.outcome = outcome;
  a.signal = signal;
  const eventName = a.tool.type === "reroute" ? "route_execution_result" : "secondary_service_result";
  const end = { outcome, signal, ...(a.tool.target && ["pending", "adopted"].includes(outcome) ? { executed_target_ref: a.tool.target } : {}) };
  if (a.origin === "proactive") adviceEvent(eventName, a, end);
  else event(eventName, { payload: { ...end, request_origin: "existing_voice", source: a.tool.provider || "sample" } });
}

function setVehicle(mode) {
  if (s.vehicle === mode && mode !== "return") return;
  if (mode === "return") {
    s.vehicle = "parked";
    s.stage = "return";
  } else {
    s.vehicle = mode;
    if (mode === "driving" && s.stage === "departure") s.stage = "outbound";
  }
  if (!parked()) {
    clearAlbumRedraw();
    if (acceptance) {
      if (s.page === "album") s.page = s.albumReturnPage;
      s.frameIndex = null;
    }
    s.routeOverview = false;
    if (s.modal === "festival") stopVoice();
    if (["festival", "permissions", "delete"].includes(s.modal)) s.modal = "";
  }
  if (!audioSafe()) stopVoice();
  if (s.vehicle === "unknown") {
    clearCabinDialogue(); s.featureClarification = null;
    closeCaptureWindow("vehicle_unknown"); stopExplicitVoice();
  }
  if (s.vehicle === "unknown" && s.advice && (!s.advice.outcome || s.advice.outcome === "pending")) finalize(s.advice, "unverifiable", "unknown_vehicle");
  syncDevices();
  captureStage();
  compileAlbum();
}

function updatePurpose(kind, next) {
  if (!(kind in s.purpose)) return;
  if (next === "on" && !parked() && s.purpose[kind] !== "paused") return;
  if (s.purpose[kind] === next) return;
  s.purpose[kind] = next;
  s.purposeRevision[kind]++;
  event("mode_state_changed", { purpose: kind, payload: { processing_state: next } });
  if (kind === "help" && next !== "on") {
    if (next !== "paused" || acceptance) s.autoStartCloudSpeech = false;
    s.cloudSpeech = false;
    clearCabinDialogue();
    s.featureClarification = null;
    s.cabinReplay++;
    stopExplicitVoice();
    if (s.advice?.outcome === "pending") finalize(s.advice, "unverifiable", "purpose_stopped");
    else if (!s.advice?.outcome) finalize(s.advice, "cancelled", "purpose_stopped");
    s.voiceCaption = "";
    s.livePartial = "";
    s.liveListening = false;
    s.liveSpeech = "";
    stopVoice();
  }
  if (kind === "album") {
    if (next !== "on") closeCaptureWindow("purpose_" + next);
    if (next === "revoked") {
      s.capture.clear();
      s.liveFrames.clear();
      s.livePhoto = null;
      s.lastHighlight = null;
      s.selectedPhotos.clear();
      s.albumSelectionTouched = false;
      s.photoMode = "调色";
      s.albumOutput = "";
      s.draft = null;
      s.albumError = "";
      s.frameIndex = null;
      s.browsingPhotoId = null;
      if (!acceptance) compileAlbum();
    }
    if (next === "on") {
      captureStage();
      compileAlbum();
    }
  }
  syncDevices();
  if (kind === "help" && next === "on" && s.autoStartCloudSpeech) void checkSpeechConfig();
}

function scheduleAdviceExpiry(a, observation = false) {
  clearTimeout(s.adviceTimer);
  const deadline = observation ? Date.now() + data.timing.observationMs : a.expiresAt;
  s.adviceTimer = setTimeout(() => {
    if (s.advice !== a) return;
    if (a.outcome === "pending") finalize(a, a.roadObserved ? "not_executed" : "unverifiable", a.roadObserved ? "distinct_segment_not_entered" : "missing_road_match");
    else if (!a.outcome && !a.pending) {
      if (a.origin === "proactive") adviceEvent("advice_outcome", a, { action: "no_response", revision: a.revision });
      suppressClosedDialogue(a);
      finalize(a, "not_executed", "expired");
    }
    else return;
    s.voiceCaption = a.outcome === "not_executed" ? "建议已结束，未观察到执行。" : "缺少有效路段证据，无法验证驶入。";
    setToast(s.voiceCaption);
    render();
  }, Math.max(0, deadline - Date.now()));
}

function externalRequest(item) {
  return item.intent === "explicit";
}

function clearCabinDialogue() {
  const topic = s.cabinTopic;
  if (!topic) return;
  clearTimeout(topic.timer);
  topic.request?.abort();
  topic.turns = [];
  if (s.featureClarification?.topic === topic) s.featureClarification = null;
  s.cabinTopic = null;
}

function scheduleCabinDialogue(topic, delay = data.timing.dialogueQuietMs) {
  clearTimeout(topic.timer);
  topic.timer = setTimeout(() => void considerCabinDialogue(topic), Math.min(delay, Math.max(0, topic.expiresAt - Date.now())));
}

function suppressClosedDialogue(advice) {
  if (!advice.item.dialogue || !enabled("help")) return;
  clearCabinDialogue();
  suppressDialogueTopic(advice.item.dialogue);
}

function suppressDialogueTopic(id) {
  clearCabinDialogue();
  const topic = { id, navTask: s.navTask, route: s.activeRoute, helpRevision: s.purposeRevision.help,
    provider: s.serviceProvider, offered: true, turns: [],
    expiresAt: Date.now() + data.timing.dialogueTopicMs };
  s.cabinTopic = topic;
  scheduleCabinDialogue(topic, data.timing.dialogueTopicMs);
}

async function resolveFeatureClarification(accepted, followup = "", choice = "") {
  const pending = s.featureClarification;
  s.featureClarification = null;
  if (!pending) return;
  const valid = Date.now() < pending.expiresAt && pending.helpRevision === s.purposeRevision.help &&
      pending.provider === s.serviceProvider && pending.navTask === s.navTask &&
      pending.advice === s.advice && pending.revision === s.advice?.revision && audioSafe();
  if (pending.topic) {
    stopVoice();
    const topic = pending.topic;
    if (accepted && valid && pending.delivered && currentCabinTopic(topic)) {
      if (pending.kind === "options") {
        const picked = pending.options.find(option => option.value === choice);
        if (!picked) {
          scheduleCabinDialogue(topic);
          return render();
        }
        topic.acceptedService = choice;
        topic.acceptedOptionLabel = picked.label || "";
      }
      if (pending.kind === "offer") topic.acceptedService = pending.service;
      if (pending.kind === "reference") {
        topic.confirmedReference = pending.reference;
        topic.updatedSlots = [...(topic.updatedSlots || []), {
          key: pending.slotKey || (pending.reference === "current_navigation" ? "road_segment" : "area"),
          value: pending.reference, source: "user_utterance",
        }];
      }
      if (pending.kind === "feature") {
        topic.turns = topic.turns.map(turn => {
          const hint = data.catalog.featureSpeechCandidate(turn.text);
          return hint?.tag === pending.tag ? { ...turn, text: hint.corrected, cues: CabinDialogue.cues(hint.corrected) } : turn;
        });
        topic.updatedSlots = [...(topic.updatedSlots || []), {
          key: "dining_feature_required", value: pending.tag, source: "user_utterance",
        }];
      }
      if (followup) topic.turns.push({ id: ++topic.revision, text: followup, cues: CabinDialogue.cues(followup) });
      topic.engaged = true;
      topic.expiresAt = Date.now() + data.timing.dialogueTopicMs;
      event("intent_decision", { purpose: "help", payload: {
        reason_code: "dialogue_question_accepted", question_round: topic.questions,
        ...(topic.updatedSlots?.length ? { updated_slot_keys: topic.updatedSlots.map(item => item.key) } : {}),
      } });
      await considerCabinDialogue(topic);
    } else if (topic === s.cabinTopic) {
      event("intent_decision", { purpose: "help", payload: {
        reason_code: valid && !accepted ? "dialogue_question_declined" : "dialogue_question_expired", question_round: topic.questions,
      } });
      suppressDialogueTopic(topic.id);
    }
  } else if (accepted && valid) {
    stopVoice();
    event("intent_decision", { purpose: "help", payload: { reason_code: "restaurant_feature_clarified" } });
    await handleVoice(pending.corrected, { explicit: pending.explicit });
  } else if (!accepted) { clearCabinDialogue(); stopVoice(); }
  render();
}

function askRestaurantFeature(hint, explicit) {
  if (!audioSafe() || (s.featureClarification?.corrected === hint.corrected &&
      s.featureClarification.expiresAt > Date.now())) return;
  const prompt = "你是想找有" + hint.tag + "的餐厅吗？可以说「是」或「不用了」。";
  s.requestSequence++;
  if (s.cabinTopic) {
    s.cabinTopic.request?.abort();
    clearTimeout(s.cabinTopic.timer);
  }
  s.featureClarification = { ...hint, prompt, explicit, expiresAt: Date.now() + data.timing.adviceMs,
    helpRevision: s.purposeRevision.help, provider: s.serviceProvider, navTask: s.navTask,
    advice: s.advice, revision: s.advice?.revision };
  const pending = s.featureClarification;
  setTimeout(() => {
    if (s.featureClarification !== pending) return;
    s.featureClarification = null;
    clearCabinDialogue();
    render();
  }, data.timing.adviceMs);
  event("intent_decision", { purpose: "help", payload: { allowed: false, reason_code: "restaurant_feature_uncertain" } });
  say(prompt);
  render();
}

function collectCabinTurn(text, info) {
  let topic = s.cabinTopic;
  if (topic && Date.now() >= topic.expiresAt) { clearCabinDialogue(); topic = null; }
  const fromMic = info.origin === "in_cabin";
  if (topic?.turns.length && topic.fromMic !== fromMic) { clearCabinDialogue(); topic = null; }
  const cues = CabinDialogue.cues(text);
  if (info.overlappedPlayback) return CabinDialogue.hasCue(cues) || !!topic;
  if (cues.cancelled) {
    if (s.advice?.item.dialogue && !s.advice.outcome) closeAdvice("reject");
    else if (!topic?.offered) clearCabinDialogue();
    return CabinDialogue.hasCue(cues) || !!topic;
  }
  const keepActiveTopic = Boolean(topic && fromMic && !rulesOnly && !topic.offered);
  if (cues.excluded && !keepActiveTopic) {
    if (cues.nonCurrent && !cues.cancelled) {
      s.lastBackgroundTurn = { text, ts: Date.now() };
    }
    if (s.advice?.item.dialogue && !s.advice.outcome) closeAdvice("reject");
    else if (!topic?.offered) clearCabinDialogue();
    return CabinDialogue.hasCue(cues) || !!topic;
  }
  if (!info.addressed && !topic?.addressed && !CabinDialogue.hasCue(cues) && !keepActiveTopic &&
      !(topic && (cues.plan || cues.agree || cues.preference))) {
    if (topic && !topic.offered) clearCabinDialogue();
    return false;
  }
  if (topic?.offered && info.addressed) { clearCabinDialogue(); topic = null; }
  if (topic?.offered || (s.advice && !s.advice.outcome)) return true;
  if (singleTurn && topic) { clearCabinDialogue(); topic = null; }
  if (!topic) {
    topic = { id: ++s.cabinSequence, turns: [], revision: 0, navTask: s.navTask, route: s.activeRoute,
      helpRevision: s.purposeRevision.help, provider: s.serviceProvider, expiresAt: 0, fromMic, questions: 0 };
    if (fromMic && !rulesOnly && s.lastBackgroundTurn && Date.now() - s.lastBackgroundTurn.ts < 15000 &&
        /再去|那家|那首|那个|店叫什么|上次那/.test(text)) {
      const bgText = s.lastBackgroundTurn.text;
      topic.turns.push({ id: ++topic.revision, text: bgText, cues: { ...CabinDialogue.cues(bgText), useful: bgText } });
    }
    s.lastBackgroundTurn = null;
    s.cabinTopic = topic;
  }
  if (info.utteranceId != null && topic.turns.some(turn => turn.utteranceId === info.utteranceId)) return true;
  topic.turns.push({ id: ++topic.revision, utteranceId: info.utteranceId, text, cues });
  topic.addressed ||= Boolean(info.addressed);
  topic.inference = null;
  topic.confirmedReference = null;
  topic.turns = topic.turns.slice(-data.timing.dialogueMaxTurns);
  topic.request?.abort();
  topic.expiresAt = Date.now() + data.timing.dialogueTopicMs;
  scheduleCabinDialogue(topic, topic.addressed ? 50 : data.timing.dialogueQuietMs);
  return true;
}

function currentCabinTopic(topic) {
  return s.cabinTopic === topic && enabled("help") && !document.hidden &&
    topic.navTask === s.navTask && topic.route === s.activeRoute &&
    topic.helpRevision === s.purposeRevision.help && topic.provider === s.serviceProvider &&
    Date.now() < topic.expiresAt;
}

function cabinCanPresent() {
  return audioSafe() && !document.hidden && (!s.modal || s.modal === "festival") &&
    !speechOutput && !s.liveListening && !devices.utterance && !devices.processing && (parked() || s.sound);
}

function askDialogueQuestion(topic, question) {
  if (topic.questions >= data.timing.dialogueMaxQuestions) {
    if (topic.engaged || topic.addressed) replyToCabin(topic, "我还没确认好查询条件，这次先不查了。");
    suppressDialogueTopic(topic.id);
    return;
  }
  topic.questions++;
  topic.expiresAt = Date.now() + data.timing.dialogueTopicMs;
  dismissGreeting();
  const pending = {
    ...question, topic, expiresAt: topic.expiresAt, delivered: false,
    helpRevision: topic.helpRevision, provider: topic.provider, navTask: topic.navTask,
    advice: s.advice, revision: s.advice?.revision,
  };
  s.featureClarification = pending;
  event("intent_decision", { purpose: "help", payload: {
    allowed: false, reason_code: "dialogue_question_asked", question_kind: question.kind, question_round: topic.questions,
  } });
  say(question.prompt, () => {
    if (s.featureClarification === pending && currentCabinTopic(topic) && audioSafe()) pending.delivered = true;
  });
  scheduleCabinDialogue(topic, data.timing.dialogueTopicMs);
  render();
}

function replyToCabin(topic, message) {
  if (!currentCabinTopic(topic) || !cabinCanPresent() || topic.repliedRevision === topic.revision) return;
  topic.repliedRevision = topic.revision;
  dismissGreeting();
  const speaking = say(message);
  if (parked() || !speaking) setToast(message);
  render();
}

function applyVehicleControl(control) {
  if (!control || !control.target || control.target === "unclear") {
    return { ok: false, message: data.assistant.persona?.scenes?.vehicle_control?.fallback || "好的，请告诉我您想调整的温度或音量。" };
  }
  s.activeScene = "vehicle_control";
  if (control.target === "cabin_temp") {
    const num = Number(control.value);
    const delta = Number.isFinite(num) && num > 0 ? num : 2;
    let next = s.cabinTemp;
    if (control.action === "set" && Number.isFinite(num)) next = num;
    else if (control.action === "up") next = s.cabinTemp + delta;
    else if (control.action === "down") next = s.cabinTemp - delta;
    else return { ok: false, message: "好的，您想把空调调到几度呢？" };
    next = Math.round(Math.max(16, Math.min(32, next)) * 2) / 2;
    s.cabinTemp = next;
    const display = Number.isInteger(next) ? `${next}` : next.toFixed(1);
    const message = control.action === "set" ? `好的，温度已为您调到 ${display} 度。`
      : control.action === "up" ? `好的，已为您调高到 ${display} 度。`
      : `好的，已为您调低到 ${display} 度。`;
    event("vehicle_control_executed", { purpose: "help", payload: { target: "cabin_temp", action: control.action, value: next, scene: "vehicle_control" } });
    return { ok: true, message };
  }
  if (control.target === "media_volume") {
    const num = Number(control.value);
    const delta = Number.isFinite(num) && num > 0 ? num : 10;
    let next = s.mediaVolume;
    if (control.action === "mute") next = 0;
    else if (control.action === "set" && Number.isFinite(num)) next = num;
    else if (control.action === "up") next = s.mediaVolume + delta;
    else if (control.action === "down") next = s.mediaVolume - delta;
    else return { ok: false, message: "好的，您想把音量调到多少呢？" };
    next = Math.round(Math.max(0, Math.min(100, next)));
    s.mediaVolume = next;
    refreshVolume();
    const message = control.action === "mute" ? "好的，媒体已为您静音。"
      : `好的，音量已为您调到 ${next}%。`;
    event("vehicle_control_executed", { purpose: "help", payload: { target: "media_volume", action: control.action, value: next, scene: "vehicle_control" } });
    return { ok: true, message };
  }
  return { ok: false, message: "好的，请告诉我您想调整的温度或音量。" };
}

function controlFromSlots(decision, latestText) {
  const slots = Array.isArray(decision.slots) ? decision.slots : [];
  const trusted = slot => slot && (slot.source === "user_utterance" || slot.source === "vehicle_context");
  const get = key => slots.find(slot => slot.key === key && trusted(slot) && slot.value != null)?.value;
  const target = get("control_target") || (decision.reference !== "unclear" ? decision.reference : null);
  const action = get("control_action");
  const value = get("control_value");
  if (target && action) return { target, action, value };
  return CabinDialogue.vehicleControl(latestText);
}

function canCheckCurrentRoute() {
  return s.navTask === data.navigation.taskId && s.activeRoute === data.navigation.original && !s.place;
}

async function inferCabinIntent(topic, request) {
  const latest = topic.turns.at(-1);
  if (topic.addressed) {
    const culture = cultureEntry(latest.text);
    const previous = topic.turns.at(-2);
    const previousCulture = !culture && previous && cultureEntry(previous.text);
    const followup = previousCulture?.followup?.test(cultureQuestion(latest.text));
    if (culture || followup) {
      return { intent: "chat", scene: "chat", reference: "none", selection: [latest.id], engine: "local_rules", confidence: 1,
        slots: [], missing_required_slots: [], reply: culture ? culture.reply : previousCulture.followupReply,
        persona_version: "th_eva_agent_v1" };
    }
    const control = CabinDialogue.vehicleControl(latest.text);
    if (control && (!topic.fromMic || rulesOnly || !s.network)) {
      return { intent: "vehicle_control", scene: "vehicle_control", reference: control.target,
        selection: [latest.id], engine: "local_rules", confidence: 1,
        slots: control.slots, missing_required_slots: [], persona_version: "th_eva_agent_v1" };
    }
  }
  const baseline = CabinDialogue.ruleDecision(topic.turns);
  if (CabinDialogue.unsupported(latest.text)) {
    return { intent: topic.addressed ? "unsupported" : "wait", scene: topic.addressed ? "boundary" : "silent", reference: "none",
      selection: topic.addressed ? [latest.id] : [], engine: "local_rules", confidence: 1,
      slots: [], missing_required_slots: [], persona_version: "th_eva_agent_v1" };
  }
  const useCloud = Boolean(topic.fromMic && !rulesOnly && s.network && s.cloudSpeech && devices.speechAvailable);
  const invitation = !useCloud && baseline.intent === "wait" && CabinDialogue.invitation(latest.cues);
  if (invitation && (invitation !== "reroute" || canCheckCurrentRoute())) {
    return { intent: invitation, scene: CabinDialogue.sceneForIntent(invitation), engine: "local_rules", offer: true, confidence: 1,
      reference: invitation === "reroute" ? "current_navigation" : "none", selection: [latest.id],
      slots: invitation === "reroute" ? [{ key: "road_segment", value: "current_navigation", source: "vehicle_context", evidence_ref: "navigation" }] : [],
      missing_required_slots: invitation === "music" ? ["service_choice"] : [], persona_version: "th_eva_agent_v1" };
  }
  if (!topic.fromMic || rulesOnly || !s.network) {
    if (baseline.intent === "wait" && topic.addressed) {
      return { intent: "chat", scene: "chat", reference: "none", selection: [latest.id], engine: "local_rules", confidence: 1,
        slots: [], missing_required_slots: [], persona_version: "th_eva_agent_v1" };
    }
    return { ...baseline, engine: "local_rules" };
  }
  if (!s.cloudSpeech || !devices.speechAvailable || !s.network) return null;
  const turns = topic.turns.map(turn => ({ id: turn.id, text: (turn.cues.useful || turn.text).slice(0, 200) })).filter(turn => turn.text);
  if (!turns.length) return null;
  const response = await devices.voiceFetch("/device/dialogue", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ turns, context: { navigation: Boolean(s.navTask),
      playback: Boolean(s.track && !player.paused), ...(topic.addressed ? { addressed: true } : {}) } }),
    signal: AbortSignal.any([request.signal, AbortSignal.timeout(25000)]),
  });
  if (!response.ok) throw new Error("model_unavailable");
  const decision = await response.json();
  if (decision.engine !== "minimax") throw new Error("invalid_model_response");
  return decision;
}

function cultureQuestion(text) {
  return text.replace(/[\s，。！？、,.!?：:]/g, "")
    .replace(/^(?:车内助手|车机|助手)/, "")
    .replace(/^(?:请问|我?想问(?:一下)?)/, "")
    .replace(/[呀呢啊]$/, "");
}

function cultureEntry(text) {
  const question = cultureQuestion(text);
  return data.culturalReplies.find(entry => entry.question.test(question));
}

async function considerCabinDialogue(topic) {
  if (!currentCabinTopic(topic)) {
    if (s.cabinTopic === topic) {
      const wasClarifying = s.featureClarification?.topic === topic;
      clearCabinDialogue();
      if (wasClarifying) render();
    }
    return;
  }
  if (topic.offered || s.featureClarification?.topic === topic || topic.repliedRevision === topic.revision) {
    scheduleCabinDialogue(topic, data.timing.dialogueTopicMs);
    return;
  }
  if (!cabinCanPresent()) {
    scheduleCabinDialogue(topic, 250);
    return;
  }
  if (s.advice && !s.advice.outcome) {
    scheduleCabinDialogue(topic, data.timing.dialogueTopicMs);
    return;
  }
  if (topic.inflight) {
    await topic.inflight;
    return;
  }
  const request = new AbortController();
  topic.request = request;
  let releaseInflight;
  topic.inflight = new Promise(resolve => { releaseInflight = resolve; });
  try {
    if (!topic.inference) {
      const decision = await inferCabinIntent(topic, request);
      if (request.signal.aborted || !currentCabinTopic(topic)) return;
      topic.inference = decision;
    }
  } catch {
    if (!request.signal.aborted && currentCabinTopic(topic)) {
      event("intent_decision", { purpose: "help", payload: { allowed: false, reason_code: "dialogue_model_unavailable" } });
      if (topic.addressed) replyToCabin(topic, "我听到了。现在暂时接不上，您可以直接告诉我想查路线、找地点还是听音乐。");
      scheduleCabinDialogue(topic, data.timing.dialogueTopicMs);
    }
    return;
  } finally {
    topic.inflight = null;
    releaseInflight?.();
  }
  if (!currentCabinTopic(topic) || request.signal.aborted || (topic.fromMic && !s.cloudSpeech)) return;
  // Subsequent turns keep their own inference. Ignore an old response even when the topic ID is unchanged.
  scheduleCabinDialogue(topic, data.timing.dialogueTopicMs);
  const decision = topic.inference;
  if (!decision) return;
  if (decision.intent === "wait" || !Number.isFinite(decision.confidence) ||
      decision.confidence < data.timing.dialogueIntentConfidence) {
    event("intent_decision", { purpose: "help", payload: {
      allowed: false, reason_code: decision.intent === "wait" ? "dialogue_wait" : "dialogue_low_confidence",
      model_version: decision.engine === "minimax" ? "MiniMax-M3" : "cabin_rules_v1",
    } });
    return;
  }
  s.activeScene = decision.scene || CabinDialogue.sceneForIntent(decision.intent);
  if (decision.intent === "chat" || decision.intent === "unsupported") {
    if (topic.addressed) {
      const unsupportedKind = CabinDialogue.unsupported(topic.turns.at(-1).text);
      const message = decision.intent === "chat"
        ? decision.reply || data.assistant.persona?.scenes?.chat?.fallback || "我在听呢，您慢慢说就好。"
        : decision.reply
          || (unsupportedKind === "booking" ? "不好意思，订座需要直接联系餐厅哦。需要的话，我可以帮您查附近餐厅的位置和营业信息。"
          : unsupportedKind === "hardware" ? "不好意思，车窗和座椅暂时还不能语音控制哦。空调温度和媒体音量我可以随时帮您调。"
          : data.assistant.persona?.scenes?.boundary?.fallback || "不好意思，这项暂时还超出我的服务范围。路线、餐厅、活动、音乐或者调温度音量，我都可以帮您处理哦。");
      replyToCabin(topic, message);
    }
    return;
  }
  if (topic.acceptedService === "vehicle_control" || decision.intent === "vehicle_control") {
    if (!topic.addressed && topic.acceptedService !== "vehicle_control") return;
    const latestText = (topic.acceptedOptionLabel ? topic.acceptedOptionLabel + "。" : "") + (topic.turns.at(-1)?.text || "");
    const control = controlFromSlots(decision, latestText) || (
      /调高|暖|冷/.test(latestText) ? { target: "cabin_temp", action: "up", value: "2" } :
      /调低|凉|热/.test(latestText) ? { target: "cabin_temp", action: "down", value: "2" } :
      /静音/.test(latestText) ? { target: "media_volume", action: "mute", value: "0" } :
      /小声|调小/.test(latestText) ? { target: "media_volume", action: "down", value: "10" } : null
    );
    const outcome = applyVehicleControl(control);
    replyToCabin(topic, outcome.message);
    return;
  }
  if (!Array.isArray(decision.selection) || decision.selection.length === 0 ||
      !["restaurant", "activity", "music", "traffic", "reroute"].includes(decision.intent)) return;
  const evidence = topic.turns.filter(turn => decision.selection.includes(turn.id));
  if (evidence.length !== decision.selection.length) return;
  if (!cabinCanPresent()) {
    scheduleCabinDialogue(topic, 250);
    return;
  }

  const decisionSlots = Array.isArray(decision.slots) ? decision.slots : [];
  const missingSlots = Array.isArray(decision.missing_required_slots) ? decision.missing_required_slots : [];
  const dynamicOptions = Array.isArray(decision.suggested_options)
    ? decision.suggested_options.filter(o => o && o.service && o.label).slice(0, 2)
    : [];
  const trustedSlot = slot => slot && (slot.source === "user_utterance" || slot.source === "vehicle_context");
  const service = topic.acceptedService || decision.intent;
  const text = topic.turns.map(turn => turn.cues.useful || turn.text).join("。");
  const road = service === "traffic" || service === "reroute";
  const areaSlot = !road ? decisionSlots.find(slot => slot.key === "area" && trustedSlot(slot) && slot.value) : null;
  const reference = topic.confirmedReference || ((decision.offer || topic.acceptedService) && service === "activity" ? "nearby" : areaSlot?.value || decision.reference);
  const explicitFuture = /明天|后天|下周|明年|过几天|改天|下次|放假再来/.test(text);
  if (decisionSlots.some(slot => slot.key === "time_scope" && trustedSlot(slot) &&
      (slot.value === "past" || (slot.value === "future" && (!road || reference !== "current_navigation" || explicitFuture))))) {
    event("intent_decision", { purpose: "help", payload: { allowed: false, reason_code: "slot_time_not_current" } });
    return;
  }
  if (!s.network) {
    if (topic.addressed || topic.engaged) replyToCabin(topic, "服务暂时离线，等连上后可以再试。");
    return;
  }
  if (missingSlots.includes("service_choice") && !topic.acceptedService && !decision.offer) {
    if (dynamicOptions.length >= 2) {
      askDialogueQuestion(topic, {
        kind: "options",
        service: dynamicOptions[0].service,
        prompt: decision.reply || `您想${dynamicOptions[0].label}，还是${dynamicOptions[1].label}呢？`,
        options: dynamicOptions.map(o => ({ value: o.service, label: o.label })),
      });
      return;
    }
    event("intent_decision", { purpose: "help", payload: { allowed: false, reason_code: "service_choice_unresolved" } });
    return;
  }
  if (decision.offer && !topic.acceptedService) {
    if (service === "reroute" && !canCheckCurrentRoute()) return;
    if (service === "music") {
      askDialogueQuestion(topic, { kind: "options", service,
        prompt: topic.questions ? "您想听歌，还是看看附近的热闹活动呢？" :
          decision.reply || "车里有点安静，想听首轻快有氛围的歌，还是去附近热闹的地方逛逛？",
        options: [{ value:"music", label:"听欢快音乐" }, { value:"activity", label:"找热闹的地方" }],
      });
    } else {
      askDialogueQuestion(topic, { kind: "offer", service, label: "查备选路线",
        prompt: decision.reply || "前方有点堵，别着急～要我帮您看看有没有更快的路线吗？" });
    }
    return;
  }
  const fromLlm = decision.engine === "minimax";
  let restaurant = service === "restaurant" ? CabinDialogue.structure(topic.turns) : null;
  if (service === "restaurant" && !restaurant && (fromLlm || topic.acceptedService === "restaurant")) {
    const c = data.catalog.constraints("restaurant", text);
    const pSlot = decisionSlots.find(slot => slot.key === "parking" && trustedSlot(slot));
    const kSlot = decisionSlots.find(slot => slot.key === "kids" && trustedSlot(slot));
    restaurant = {
      text,
      parking: pSlot ? (pSlot.value === "none" ? null : pSlot.value) : null,
      near: areaSlot?.value || "nearby",
      children: kSlot ? Boolean(kSlot.value) : c.kids === true,
      restaurantFeatures: c.restaurantFeatures || {},
      turns: topic.turns.map(({ text: t, id }) => ({ text: t, id })),
    };
  }
  if (service === "restaurant" && !restaurant) return;
  if (road) {
    // This Demo has verified mock road facts only for the original route.
    if ((!fromLlm && !topic.acceptedService && !evidence.some(turn => turn.cues.road)) || !canCheckCurrentRoute()) {
      if (topic.engaged || topic.addressed) replyToCabin(topic, "目前没有可核实的路线信息，我先保持当前导航。");
      return;
    }
    const unclearRoad = /那段|那条|别处|其他路段/.test(text) && !/前面|前方|当前|这里|这边/.test(text);
    const missingRoad = missingSlots.includes("road_segment") && !topic.confirmedReference;
    if (reference !== "current_navigation" || missingRoad || (unclearRoad && !topic.confirmedReference)) {
      askDialogueQuestion(topic, { kind: "reference", reference: "current_navigation", slotKey: "road_segment",
        prompt: "您说的是当前导航这条路线吗？", label: "当前路线" });
      return;
    }
  } else if (service === "restaurant" || service === "activity") {
    if (service === "activity" && !fromLlm && !topic.acceptedService && !evidence.some(turn => turn.cues.activity)) return;
    const locationOutsideNearby = /目的地附近|到了再找|终点附近|沿路|顺路/.test(text);
    const missingArea = missingSlots.includes("area") && !topic.confirmedReference;
    if (reference !== "nearby" || missingArea || (locationOutsideNearby && !topic.confirmedReference)) {
      askDialogueQuestion(topic, { kind: "reference", reference: "nearby", slotKey: "area",
        prompt: "目前可以查当前位置附近。要按附近找吗？", label: "当前位置附近" });
      return;
    }
    const feature = restaurant && data.catalog.featureSpeechCandidate(text);
    if (feature) {
      askDialogueQuestion(topic, { kind: "feature", tag: feature.tag,
        prompt: "您是想找有" + feature.tag + "的餐厅吗？", label: "按" + feature.tag + "筛选" });
      return;
    }
  } else if ((!fromLlm && !topic.acceptedService && !evidence.some(turn => turn.cues.music)) || (reference === "playback" && (!s.track || player.paused))) return;

  // Merge verified slots via controlled catalog tag normalizer ("菜单翻译小词典").
  const mapActivityTags = raw => {
    const value = String(raw || "");
    const mapped = [];
    if (/泼水|玩水|戏水/.test(value)) mapped.push("戏水", "泼水");
    if (/室内|有棚|避雨|不怕下雨/.test(value)) mapped.push("室内");
    if (/安静|不挤|避开拥挤|人少/.test(value)) mapped.push("安静");
    if (/民俗|浴佛|祈福/.test(value)) mapped.push("民俗", "浴佛祈福");
    if (/花环|手作|手工/.test(value)) mapped.push("花环手作");
    if (/热闹/.test(value)) mapped.push("热闹");
    if (/花灯|傍晚/.test(value)) mapped.push("花灯");
    if (/户外|草坪/.test(value)) mapped.push("户外");
    return [...new Set(mapped)];
  };
  const criteria = restaurant ? { now: true, parking: restaurant.parking, kids: restaurant.children,
    restaurantFeatures: { ...(restaurant.restaurantFeatures || {}) } } : service === "activity" ?
    { now: true, ...(decision.offer ? { tags: ["热闹"] } : {}) } :
    service === "music" && decision.offer ? { mood: "festive" } : {};
  for (const slot of decisionSlots) {
    if (!trustedSlot(slot) || slot.value == null) continue;
    if (service === "restaurant") {
      if (slot.key === "parking" && !criteria.parking && slot.value !== "none") criteria.parking = slot.value;
      if (slot.key === "kids" && slot.value === true) criteria.kids = true;
      if (slot.key === "dining_feature_required" || slot.key === "dining_feature_prefer") {
        const mode = slot.key === "dining_feature_required" ? "required" : "prefer";
        const val = String(slot.value);
        if (/停车|车位/.test(val)) {
          if (!criteria.parking) criteria.parking = mode;
        } else if (/儿童|小孩|孩子|亲子/.test(val) && !/儿童餐|小孩餐|孩子餐|儿童套餐/.test(val)) {
          criteria.kids = true;
        } else {
          for (const tag of data.catalog.mentionedRestaurantTags(val)) {
            if (!criteria.restaurantFeatures[tag]) criteria.restaurantFeatures[tag] = mode;
          }
        }
      }
    } else if (service === "activity") {
      if (slot.key === "kids" && slot.value === true) criteria.kids = true;
      if (slot.key === "activity_tag") {
        const val = String(slot.value);
        if (/亲子|孩子|小孩|儿童/.test(val)) criteria.kids = true;
        const mapped = mapActivityTags(val);
        if (mapped.length) criteria.tags = [...new Set([...(criteria.tags || []), ...mapped])];
      }
    } else if (service === "music") {
      if (slot.key === "music_mood" && !criteria.mood) criteria.mood = slot.value;
      if (slot.key === "no_lyrics" && slot.value === true) criteria.noLyrics = true;
    }
  }
  await simulateSpeech({ service, text: restaurant ? "" : text, intent: "implicit", dialogue: topic,
    engine: decision.engine, slots: decisionSlots, missing_required_slots: missingSlots, catalogContext: { criteria } });
  render();
}

function recommendedTool(result) {
  const first = result.candidates?.[0];
  if (!first) return result;
  const ask = first.type === "music" ? "要播放吗？" : "要开始导航吗？";
  return { ...first, prompt: `为您推荐「${first.name}」，${ask}` };
}

function markDialogueDelivered(a, source) {
  if (s.advice !== a || a.origin !== "proactive" || a.outcome || a.delivered || !audioSafe() ||
      document.hidden || !enabled("help") || a.purposeRevision !== s.purposeRevision.help) return;
  a.delivered = true;
  adviceEvent("advice_shown", a, { channel: source, delivered: true, request_origin: "proactive" });
}

async function simulateSpeech(item) {
  if (!item) return;
  if (item.asr_confidence != null && item.asr_confidence < data.timing.voiceConfidence) {
    event("intent_decision", { purpose: "help", payload: { allowed: false, reason: "low_confidence", reason_code: "low_asr_confidence" } });
    return;
  }
  const explicit = externalRequest(item);
  if (!enabled("help") && !explicit) {
    setToast("主动帮助未开启。这段对话留在模拟器内。");
    return;
  }

  const session = s;
  const revision = s.purposeRevision.help;
  const request = ++s.requestSequence;
  const provider = s.serviceProvider;
  const task = s.navTask, originalRoute = s.activeRoute;
  const hasIntent = !["chit_chat", "insufficient_evidence"].includes(item.intent);
  const lookupAllowed = hasIntent && audioSafe() && s.network && item.service;
  let tool = null;
  let error = "";
  try {
    if (lookupAllowed) tool = await data.lookup(item.service, provider, {
      ...item.catalogContext, text: item.text, time: data.festival.stageTime[s.stage],
    });
  }
  catch { error = "provider_unavailable"; }
  if (s !== session) return;
  if (item.dialogue && (item.dialogue !== s.cabinTopic || item.dialogue.request?.signal.aborted ||
      Date.now() >= item.dialogue.expiresAt)) return;
  if (item.dialogue && !cabinCanPresent()) {
    scheduleCabinDialogue(item.dialogue, 250);
    return;
  }
  if (request !== s.requestSequence || revision !== s.purposeRevision.help || provider !== s.serviceProvider || task !== s.navTask || originalRoute !== s.activeRoute) {
    event("service_check_discarded", { purpose: "help", payload: {
      reason: revision !== s.purposeRevision.help ? "用途暂停或撤回，已拦截旧查询" : "会话状态已更新，已拦截旧查询",
      reason_code: revision !== s.purposeRevision.help ? "authorization_changed" : "request_superseded",
    } });
    return;
  }
  const search = Array.isArray(tool?.candidates) ? tool : null;
  const zeroResults = search && search.candidates.length === 0;
  let reason = "";
  const signature = item.dialogue ? "dialogue/" + item.dialogue.id : item.service + "/" + s.navTask;
  if (!audioSafe()) reason = tool && (tool.expiresAt <= Date.now() || tool.valid_until === 0) ? "服务候选已过期" : "播报优先或车况未知";
  else if (!hasIntent) reason = "无明确的可服务需求";
  else if (!s.network) reason = "服务离线";
  else if (!tool || !["ok", "ambiguous", "results"].includes(tool.status) && !zeroResults) reason = tool?.reason === "live_traffic_unavailable"
    ? "当前在线地图只提供算路，实时拥堵未接入"
    : tool?.reason === "segment_missing" ? "缺少路段数据" : error ? "第三方服务暂不可用" : "没有有效的服务结果";
  else if (tool.expiresAt <= Date.now() || tool.valid_until === 0) reason = "服务候选已过期";
  else if (tool.type === "reroute" && tool.destination && tool.destination !== data.navigation.target) reason = "备选目的地不一致";
  else if (tool.type === "traffic" && (!tool.target || !tool.direction || tool.direction === "反向" || !tool.detail || !tool.observed_at || tool.valid === false)) reason = "路段、方向或路况缺失";
  else if (tool.type === "reroute" && (s.navTask !== tool.taskId || s.activeRoute !== tool.original)) reason = "当前导航与备选不匹配";
  else if (!explicit && s.seen.has(signature)) reason = "同一任务已提示";

  event("intent_decision", { purpose: "help", payload: { intent_kind: item.intent, allowed: !reason && !zeroResults, reason, reason_code: error || tool?.reason || (reason ? "gated" : "accepted"),
    ...(item.dialogue ? { request_origin: "proactive",
      model_version: item.engine === "minimax" ? "MiniMax-M3" : "cabin_rules_v1" } : {}) } });
  if (tool && audioSafe() && (explicit || enabled("help"))) {
    event("service_check_result", { payload: { service_type: tool.type, query_state: s.network ? (tool.status === "results" ? "ok" : tool.status) : "failed", source: tool.provider || "sample",
        ...(search ? { candidate_count: search.candidates.length } : {}) } });
  }
  if (item.dialogue && (reason || zeroResults || !s.network || (s.advice && !s.advice.outcome))) {
    const topic = item.dialogue;
    if (topic.engaged || topic.addressed) {
      const message = item.service === "reroute" ? "暂时没找到可用的备选路线，继续按原路线导航。"
        : "暂时没找到符合条件的结果，您可以换个条件再试。";
      replyToCabin(topic, message);
    }
    return;
  }
  if (reason) {
    if (explicit) {
      s.voiceCaption = "当前没有可用结果，原车机服务仍可继续使用。";
      if (tool?.reason === "catalog_no_result") {
        if (s.advice) closeAdvice("cancel");
        s.voiceCaption = tool.prompt;
        say(tool.prompt);
      } else say(tool?.reason === "live_traffic_unavailable" ? reason : s.voiceCaption);
    }
    if (explicit) setToast(tool?.reason === "catalog_no_result" ? tool.prompt : "服务不可用 · " + reason);
    return;
  }

  if (s.advice && !s.advice.outcome) finalize(s.advice, "cancelled", "superseded");
  if (s.advice?.outcome === "pending") finalize(s.advice, "unverifiable", "task_replaced");
  const counted = !explicit && !zeroResults;
  if (item.dialogue) {
    dismissGreeting();
    item.dialogue.offered = true;
  }
  if (item.dialogue && item.service === "restaurant" && search) {
    const first = search.candidates[0];
    const source = search.isMock ? "模拟结果，" : "";
    const fact = first.parking === "available" ? "有停车位，" : "";
    const hours = search.isMock ? "现在营业，" : "";
    tool = { ...first, prompt: `${source}${first.name}${hours ? "，" + hours : "，"}${fact}要导航去这家吗？` };
  } else if (search) {
    tool = recommendedTool(search);
  }
  const a = {
    id: counted ? "advice-" + (++s.counter) : null, revision: 1, deliveredAt: s.vehicle,
    origin: counted ? "proactive" : "existing_voice", tool, search, item: item.dialogue ? { ...item, dialogue: item.dialogue.id } : item, result: "",
    attempt: 0, outcome: null, pending: false, viewDetail: false, purposeRevision: s.purposeRevision.help,
    provider, task, originalRoute, parkingOptional: tool.catalogQuery ? tool.catalogQuery.criteria.parking !== "required" : /希望|最好|尽量/.test(item.text || ""), expiresAt: Math.min(Date.now() + data.timing.adviceMs, tool.expiresAt || Infinity),

  };
  s.advice = a;
  s.voiceCaption = tool.prompt;
  if (counted) {
    s.seen.add(signature);
  }
  if (!zeroResults) scheduleAdviceExpiry(a);
  if (!zeroResults || explicit) speakAdvice(a);
}

function speakAdvice(a) {
  const { tool } = a;
  if (a.origin === "proactive" && !a.delivered) {
    const spoken = say(tool.prompt, () => markDialogueDelivered(a, "voice"));
    if (parked() || !spoken) {
      render();
      if (document.querySelector(".search-results, .voice-card")) markDialogueDelivered(a, "ui");
    }
    return;
  }
  say(tool.prompt);
}

function changeAdviceTool(a, next, announce = true) {
  a.tool = next;
  a.revision++;
  if (next.catalogQuery) a.parkingOptional = next.catalogQuery.criteria.parking !== "required";
  a.expiresAt = Math.min(Date.now() + data.timing.adviceMs, next.expiresAt || Infinity);
  if (next.status === "no_result") clearTimeout(s.adviceTimer);
  else scheduleAdviceExpiry(a);
  s.voiceCaption = next.prompt;
  if (announce) speakAdvice(a);
}

function selectSearchResult(target, snapshot, navigate = false) {
  const a = s.advice;
  if (!a?.search || a.pending || a.outcome || a.provider !== s.serviceProvider || !audioSafe() || !s.network ||
      a.purposeRevision !== s.purposeRevision.help || a.task !== s.navTask || Date.now() >= a.expiresAt) return;
  if (snapshot && (snapshot.advice !== a || snapshot.revision !== a.revision || snapshot.navTask !== s.navTask)) return;
  const candidate = a.search.candidates.find(item => item.target === target);
  if (!candidate || (navigate && candidate.type !== "place")) return false;
  if (candidate === a.tool) return true;
  if (a.origin === "proactive") adviceEvent("advice_outcome", a, {
    action: a.search.candidates.includes(a.tool) ? "change" : "select_candidate", revision: a.revision + 1, candidate_target_ref: candidate.target,
  });
  changeAdviceTool(a, candidate, !navigate);
  return true;
}

function spokenSearchChoice(phrase, candidates) {
  const ordinal = phrase.match(/^(?:选择|选|就选|我选|我要|导航去|导航到|去|放|播放)?第(\d+|十[一二]?|[一二两三四五六七八九])(?:项|个|家|首|张|条)?(?:吧|就好)?$/);
  if (ordinal) {
    const digits = ["零", "一", "二", "三", "四", "五", "六", "七", "八", "九", "十", "十一", "十二"];
    const number = Number(ordinal[1]) || digits.indexOf(ordinal[1].replace("两", "二"));
    return { number, target: candidates[number - 1]?.target };
  }
  const name = phrase.replace(/^(?:选择|选|就选|我选|我要去|想去|去|导航去|导航到|我想听|想听|播放)/, "").replace(/吧$/, "");
  const candidate = candidates.find(item => item.name === name);
  return candidate ? { target: candidate.target } : null;
}

async function changeTarget(key, text = "") {
  const a = s.advice;
  if (!a || a.pending || !audioSafe() || !s.network || s.purposeRevision.help !== a.purposeRevision) return;
  if (a.provider !== s.serviceProvider || (a.origin === "proactive" && !enabled("help"))) return;
  const catalog = a.search?.catalogQuery || a.tool.catalogQuery;
  if (a.outcome) {
    if (catalog?.category === "music" && a.outcome === "adopted" && s.track?.target === a.tool.target) {
      await simulateSpeech({
        ...a.item, text, intent: "explicit",
        catalogContext: { criteria: catalog.criteria, excluded: [...catalog.excluded, a.tool.target] },
      });
    }
    return;
  }
  if ((a.tool.status !== "no_result" && Date.now() >= a.expiresAt) || a.task !== s.navTask) return;

  const changed = catalog?.category || key || a.tool.alternative;
  if (!changed || (!catalog && !(a.tool.choices?.includes(changed) || a.tool.alternative === changed))) return;
  const revision = a.revision;
  const request = ++s.requestSequence;
  const excluded = catalog
    ? (key === "refine" ? [] : [...catalog.excluded, a.tool.target].filter(Boolean))
    : [];
  const criteria = catalog && key !== "refine" && a.tool.target ? { ...catalog.criteria, target: null } : catalog?.criteria;
  let next;
  try {
    next = await data.lookup(changed, a.provider, {
      text, criteria, excluded, time: data.festival.stageTime[s.stage],
    });
  } catch { /* Leave the current choice in place. */ }
  if (s.advice !== a || s.requestSequence !== request || a.revision !== revision || a.outcome || a.pending ||
      !audioSafe() || !s.network || a.purposeRevision !== s.purposeRevision.help ||
      a.provider !== s.serviceProvider || a.task !== s.navTask ||
      (a.tool.status !== "no_result" && Date.now() >= a.expiresAt)) return;
  if (!next || next.type !== a.tool.type || (next.status !== "ok" && !next.catalogQuery)) {
    setToast("没有其他有效候选");
    return;
  }
  if (a.origin === "proactive") adviceEvent("advice_outcome", a, { action: key && key !== "change" ? "clarify" : "change", revision: a.revision });
  a.search = Array.isArray(next.candidates) ? next : null;
  changeAdviceTool(a, recommendedTool(next));
}

async function playTrack(tool, advice) {
  const expected = new URL(tool.track, location.href).href;
  advice.playback = { expected, previousSrc: player.getAttribute("src"), previousTime: player.currentTime, wasPaused: player.paused };
  player.src = expected;
  refreshVolume();
  const scope = new AbortController();
  const playing = new Promise((resolve, reject) => {
    const opts = { once: true, signal: scope.signal };
    player.addEventListener("playing", () => {
      if (!player.paused && player.currentSrc === expected) resolve();
      else reject(new Error("playback_target_mismatch"));
    }, opts);
    player.addEventListener("error", () => reject(new Error("media_unavailable")), opts);
    scope.signal.addEventListener("abort", () => reject(new Error("playback_not_started")), { once: true });
  });
  const timer = setTimeout(() => scope.abort(), 8500);
  try { await Promise.all([player.play(), playing]); }
  finally { clearTimeout(timer); scope.abort(); }
}

function restorePlayback(advice) {
  const playback = advice.playback;
  advice.playback = null;
  if (!playback || player.src !== playback.expected) return;
  player.pause();
  if (playback.previousSrc) {
    player.src = playback.previousSrc;
    player.currentTime = playback.previousTime;
    if (!playback.wasPaused) void player.play().catch(() => {});
  } else {
    player.removeAttribute("src");
    player.load();
  }
}

async function confirmService(retry = false, snapshot) {
  const a = s.advice;
  if (s.featureClarification) return;
  if (!a || (snapshot && (snapshot.advice !== a || snapshot.revision !== a.revision || snapshot.navTask !== s.navTask)) ||
      (a.origin === "proactive" && (!a.delivered || (snapshot && !snapshot.delivered))) ||
      a.pending || a.tool.status !== "ok" || (!retry && a.outcome) || (retry && a.outcome !== "failed")) return;
  if ((!retry && Date.now() >= a.expiresAt) || a.tool.expiresAt <= Date.now() || a.tool.valid_until === 0) {
    finalize(a, "not_executed", "expired");
    s.voiceCaption = "建议已过期，需重新查询。";
    render();
    return;
  }
  if (!audioSafe() || a.provider !== s.serviceProvider || a.task !== s.navTask || a.purposeRevision !== s.purposeRevision.help || (a.origin === "proactive" && !enabled("help"))) {
    setToast("当前无法接续这条建议");
    render();
    return;
  }
  if (a.tool.type === "place" && a.tool.parking === "unknown" && !a.parkingOptional) {
    setToast("停车条件待核实，当前未启动导航。");
    render();
    return;
  }
  a.pending = true;
  a.outcome = null;
  a.attempt++;
  render();
  if (a.origin === "proactive") adviceEvent("advice_outcome", a, { action: a.tool.type === "traffic" ? "request_detail" : "confirm", revision: a.revision, attempt: a.attempt, confirmed_target_ref: a.tool.target });
  let tool = a.tool;
  try {
    if (tool.resolveWith) {
      tool = await data.resolveSelection(tool);
      if (s.advice !== a || a.outcome || a.purposeRevision !== s.purposeRevision.help) return;
      if (tool.target !== a.tool.target) throw new Error("target_mismatch");
      if (!audioSafe() || s.navTask !== a.task || !s.network) throw new Error("context_changed");
    }
    const receipt = await data.execute(a.item, a.attempt, s.network, tool);
    if (s.advice !== a || a.outcome || a.purposeRevision !== s.purposeRevision.help) return;
    if (!audioSafe() || s.navTask !== a.task || !s.network) throw new Error("context_changed");
    if (!receipt) throw new Error("tool_unavailable");
    if (receipt.target !== tool.target) throw new Error("target_mismatch");
    a.tool = tool;
    if (tool.type === "music") {
      await playTrack(tool, a);
      if (s.advice !== a || !audioSafe() || a.purposeRevision !== s.purposeRevision.help || a.outcome) {
        restorePlayback(a);
        return;
      }
      a.playback = null;
      s.track = tool;
      a.result = "正在播放「" + tool.name + "」";
      finalize(a, "adopted", "playback_started");
    } else if (tool.type === "traffic") {
      a.result = tool.detail;
      finalize(a, "adopted", "valid_traffic_delivered");
    } else if (tool.type === "place") {
      s.place = tool;
      s.routeGeometry = tool.provider === "osrm" ? tool : null;
      s.navTask = "nav-" + tool.target;
      s.activeRoute = null;
      s.routeOverview = false;
      s.page = "service";
      a.result = "已启动导航 · " + tool.name;
      finalize(a, "adopted", "matched_poi_navigation_started");
    } else if (tool.type === "reroute") {
      if (s.navTask !== tool.taskId || s.activeRoute !== tool.original) throw new Error("task_changed");
      s.activeRoute = tool.target;
      s.routeOverview = false;
      s.routeGeometry = tool.provider === "osrm" ? tool : null;
      s.page = "service";
      a.result = "已切换到" + tool.name + (tool.provider ? "。演示未接入车载定位。" : "，等待驶入新路线");
      scheduleAdviceExpiry(a, true);
      finalize(a, "pending", "alternate_activated");
    }
    s.voiceCaption = a.result;
    setToast(a.result);
    if (tool.type !== "music") say(a.result);
  } catch (error) {
    restorePlayback(a);
    if (s.advice !== a || a.outcome) return;
    a.result = "当前执行失败，可以重试。";
    s.voiceCaption = a.result;
    const known = ["tool_unavailable", "target_mismatch", "context_changed", "task_changed", "media_unavailable", "playback_not_started", "playback_target_mismatch"];
    finalize(a, "failed", known.includes(error.message) ? error.message : "execution_failed");
    say(a.result);
  } finally {
    a.pending = false;
    render();
  }
}

function closeAdvice(action) {
  const a = s.advice;
  if (!a) return;
  clearTimeout(s.adviceTimer);
  if (a.pending) restorePlayback(a);
  if (!a.outcome) {
    if (a.origin === "proactive") adviceEvent("advice_outcome", a, { action, revision: a.revision });
    if (action === "reject" || action === "no_response") suppressClosedDialogue(a);
    finalize(a, action === "no_response" ? "not_executed" : "cancelled", action);
  } else if (a.outcome === "pending") {
    finalize(a, a.roadObserved ? "not_executed" : "unverifiable", a.roadObserved ? "distinct_segment_not_entered" : "closed_without_matching");
  }
  s.advice = null;
  s.voiceCaption = "";
  stopVoice();
}

function trackRoad(match) {
  const a = s.advice;
  if (a?.tool.type !== "reroute" || a.outcome !== "pending" || s.vehicle !== "driving") return;
  if (match === "shared") a.roadObserved = true;
  if (a.tool.provider === "osrm") {
    a.roadObserved = false;
    setToast("当前为在线算路，模拟路段不计入真实采纳。");
    return;
  }
  if (s.navTask !== a.tool.taskId || s.activeRoute !== a.tool.target) {
    finalize(a, a.roadObserved ? "not_executed" : "unverifiable", a.roadObserved ? "distinct_segment_not_entered" : "missing_road_match");
    a.result = "当前导航任务已变化，未记录驶入。";
  } else if (!["shared", "distinct"].includes(match)) {
    finalize(a, "unverifiable", "missing_road_match");
    a.result = "缺少有效路段匹配，无法验证驶入。";
  } else if (match === "shared") {
    adviceEvent("route_execution_result", a, { outcome: "pending", signal: "shared_segment" });
    a.result = "还在共用路段，继续等待新路线证据。";
  } else {
    finalize(a, "adopted", "distinct_segment_entered");
    a.result = "已驶入北门备选路段";
  }
  s.voiceCaption = a.result;
}

function openAlbum(mode = "preview") {
  if (!canBrowseAlbum()) { setToast("驻车后可查看本次行程相册"); return; }
  if (s.page !== "album") s.albumReturnPage = s.page;
  s.page = "album";
  clearAlbumRedraw();
  compileAlbum();
  if (!acceptance && mode === "gallery") {
    s.albumView = "gallery";
    s.albumEnteredFromGallery = false;
    s.frameIndex = null;
    s.browsingPhotoId = null;
    return;
  }
  s.albumEnteredFromGallery = false;
  if (canPreview()) {
    s.albumView = "preview";
    event("album_preview_shown", { purpose: "album", payload: { candidate_count: s.draft.length } });
  } else {
    s.albumView = s.saved ? "saved" : "preview";
  }
}

function openPhotoInEditor(id, fromGallery = true) {
  if (!canUseAlbumDraft()) return;
  compileAlbum();
  const ids = candidateIds();
  if (!ids.includes(id)) return;
  if (!s.draft) s.draft = [];
  let idx = s.draft.findIndex(slot => slot.id === id);
  if (idx < 0) {
    if (s.draft.length < 4) {
      s.draft.push(albumSlot(id));
      idx = s.draft.length - 1;
    } else {
      idx = s.draft.length - 1;
      s.draft[idx] = albumSlot(id);
    }
    s.selectedPhotos = new Set(s.draft.map(item => item.id));
    s.albumSelectionTouched = true;
    s.albumOutput = "";
  }
  clearAlbumRedraw();
  s.albumView = "preview";
  s.albumEnteredFromGallery = Boolean(fromGallery);
  s.frameIndex = idx;
  s.browsingPhotoId = null;
  if (!["调色", "AI 美化", "配文与换图"].includes(s.photoMode)) s.photoMode = "调色";
}

function editSlot(index, action, value) {
  if (!canPreview() || !s.draft[index] || s.albumExporting || s.albumView !== "preview") return;
  const slot = s.draft[index];
  s.albumSelectionTouched = true;
  s.albumOutput = "";
  if (action === "replace") {
    if (!candidateIds().includes(value) || s.draft.some(item => item.id === value)) return;
    s.draft[index] = albumSlot(value);
  }
  if (action === "remove-frame") s.draft.splice(index, 1);
  if (action === "remove-caption") Object.assign(slot, { caption: "", caption_state: "removed" });
  if (action === "edit-caption") Object.assign(slot, { caption: value, caption_state: value ? "user_edited" : "removed" });
  s.selectedPhotos = new Set(s.draft.map(item => item.id));
  event("album_candidate_action", { purpose: "album", payload: { action, candidate_slot: index + 1 } });
  s.albumError = "";
}

function saveAlbum() {
  if (!canPreview() || s.albumExporting || s.albumView !== "preview" || !s.draft.every(slot=>candidateIds().includes(slot.id))) return;
  try {
    if (s.failSave) { s.failSave = false; throw new Error("scripted_write_error"); }
    const album = { date: data.festival.localDate, trip: data.festival.trip, slots: s.draft.map(item => {
      const frame = s.liveFrames.get(item.id);
      const base = frame ? { ...item, photo: { image: frame.image, title: frame.title, stage: frame.stage, time: frame.time } } : { ...item };
      if (item.aiImage) base.aiImage = item.aiImage;
      if (item.aiKeywords) base.aiKeywords = item.aiKeywords;
      return base;
    }) };
    if (s.albumOutput) album.output = s.albumOutput;
    localStorage.setItem(storageKey, JSON.stringify(album));
    const readback = readAlbum();
    if (JSON.stringify(album) !== JSON.stringify(readback)) throw new Error("readback_failed");
    s.saved = readback;
    s.photoMode = s.albumOutput ? "四格" : "调色";
    s.frameIndex = 0;
    s.browsingPhotoId = null;
    s.albumView = "saved";
    s.albumSavedThisTrip = true;
    s.albumError = "";
    event("album_save_result", { purpose: "album", payload: { storage_state: "succeeded" } });
    setToast("已保存，可在相册中重新打开");
  } catch (error) {
    s.albumError = error.name === "QuotaExceededError" ? "本地存储已满，草稿已保留。" : "本地保存失败，草稿已保留。";
    event("album_save_result", { purpose: "album", payload: { storage_state: "failed", reason_code: error.name === "QuotaExceededError" ? "storage_full" : error.message === "readback_failed" ? "readback_failed" : "write_failed" } });
  }
}

function metric() {
  const delivered = new Set();
  const adopted = new Set();
  for (const row of s.events) {
    if (!row.advice_id) continue;
    if (row.event_name === "advice_shown") delivered.add(row.advice_id);
    if (row.payload?.outcome === "adopted") adopted.add(row.advice_id);
  }
  return {
    delivered: delivered.size, adopted: [...adopted].filter(id => delivered.has(id)).length,
    albumBase: Number(s.albumEverOpened), albumSaved: Number(s.albumSavedThisTrip),
  };
}

const iconPaths = {
  dining: '<path d="M4 3v5a3 3 0 0 0 6 0V3M7 3v18m12 0V3c-3 0-5 5-5 10h5"/>',
  home: '<path d="m3 10 9-7 9 7v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M9 21v-7h6v7"/>',
  service: '<path d="m3 11 18-8-8 18-2-8z"/>',
  album: '<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="8.5" cy="9" r="1.5"/><path d="m4 17 5-4 3 2 3-3 5 5"/>',
  music: '<path d="M9 17V5l11-2v12M9 9l11-2"/><ellipse cx="6" cy="17" rx="3" ry="2.5"/><ellipse cx="17" cy="15" rx="3" ry="2.5"/>',
  road: '<path d="M7 20v-8a4 4 0 0 1 4-4h8m-4-4 4 4-4 4"/>',
  traffic: '<path d="M3 7c3-3 6-3 9 0s6 3 9 0M3 12c3-3 6-3 9 0s6 3 9 0M3 17c3-3 6-3 9 0s6 3 9 0"/>',
  speaker: '<path d="M4 9h4l5-4v14l-5-4H4zm12 0a4 4 0 0 1 0 6m2-8a7 7 0 0 1 0 10"/>',
  mute: '<path d="M4 9h4l5-4v14l-5-4H4zm12 1 5 5m0-5-5 5"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M6 11v1a6 6 0 0 0 12 0v-1m-6 7v3m-3 0h6"/>',
  place: '<path d="M19 10c0 5-7 10-7 10s-7-5-7-10a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2"/>',
  settings: '<path d="M4 7h16M4 12h16M4 17h16"/><circle cx="8" cy="7" r="2" fill="currentColor"/><circle cx="15" cy="12" r="2" fill="currentColor"/><circle cx="10" cy="17" r="2" fill="currentColor"/>',
  play: '<path d="m9 5 11 7-11 7z" fill="currentColor"/>',
  pause: '<path d="M9 6v12m6-12v12" stroke-width="3"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  back: '<path d="M19 12H5m6 6-6-6 6-6"/>',
  cooler: '<path d="m15 19-7-7 7-7z" fill="currentColor" stroke="none"/>',
  warmer: '<path d="m9 5 7 7-7 7z" fill="currentColor" stroke="none"/>',
  tune: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  log: '<path d="M5 6h14M5 12h14M5 18h14"/>',
  camera: '<path d="M4 8.5A2.5 2.5 0 0 1 6.5 6h2l1.4-2h4.2l1.4 2h2A2.5 2.5 0 0 1 20 8.5v9a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 17.5z"/><circle cx="12" cy="13" r="3.5"/>',
  check: '<path d="m5 12.5 4.2 4.2L19 7"/>',
  minimize: '<path d="M6 12h12"/>',
  sparkle: '<path d="m12 3 1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/><path d="M19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z"/>',
};
const icon = name => '<svg class="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">' + iconPaths[name] + "</svg>";
const button = (label, action, options = {}) => {
  const { value = "", cls = "", symbol, title = "", attrs = "" } = options;
  return '<button type="button" class="button ' + cls + '" data-action="' + e(action) + '" data-value="' + e(value) + '"' +
    (title ? ' title="' + e(title) + '"' : "") + " " + attrs + ">" +
    (symbol ? icon(symbol) : "") + '<span>' + e(label) + '</span></button>';
};

function topBar() {
  const f = data.festival;
  if (s.page === "service") return `<header class="topbar nav-status">
  <div class="status-left">
    <div class="avatar" title="驾驶员">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="#334155"><path d="M12 12c2.7 0 4.8-2.1 4.8-4.8S14.7 2.4 12 2.4 7.2 4.5 7.2 7.2 9.3 12 12 12zm0 2.4c-3.2 0-9.6 1.6-9.6 4.8v2.4h19.2v-2.4c0-3.2-6.4-4.8-9.6-4.8z"/></svg>
    </div>
    <span class="assistant-slot" aria-hidden="true"></span>
    <div class="status-item">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"/></svg>
      <span>${e(data.cockpit.outsideTemp)}°</span>
    </div>
  </div>
  <div class="status-time">${e(f.stageTime[s.stage] || f.time)}</div>
  <div class="status-right${s.network ? "" : " offline"}">
    <span class="nav-state">${vehicleNames[s.vehicle]}</span>
    <div class="status-item">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6.5 6.5 17.5 17.5 12 23 12 1 17.5 6.5 6.5 17.5"/></svg>
    </div>
    <div class="status-item">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 12.55a11 11 0 0 1 14.08 0M1.42 9a16 16 0 0 1 21.16 0M8.53 16.11a6 6 0 0 1 6.95 0"/><circle cx="12" cy="20" r="1" fill="currentColor"/></svg>
    </div>
    <div class="status-item">
      <span style="font-size:10px;font-weight:700;margin-right:-3px;transform:translateY(-3px);">5G</span>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><rect x="3" y="16" width="3" height="5" rx="1"/><rect x="8" y="12" width="3" height="9" rx="1"/><rect x="13" y="8" width="3" height="13" rx="1"/><rect x="18" y="4" width="3" height="17" rx="1"/></svg>
    </div>
  </div>
  </header>`;
  return `<header class="topbar">
    <div class="journey-status"><span class="top-time">${e(f.stageTime[s.stage] || f.time)}</span><span class="top-location">${e(f.city)} · ${e(f.dateLabel)}</span>
      <span class="vehicle-chip ${s.vehicle === "driving" ? "moving" : ""}"><i></i>${vehicleNames[s.vehicle]}</span></div>
  </header>`;
}

function cockpitDock() {
  const link = (label, value, symbol) => button(label, "page", { value, symbol, title: label, cls: "dock-link",
    attrs: `aria-label="${label}"${s.page === value ? ' aria-current="page"' : ""}` });
  const soundLabel = s.sound ? "播报开" : "播报关";
  return `<footer class="cockpit-dock">
    <nav class="dock-nav" aria-label="车机应用">
      ${link("首页", "home", "home")}
      ${link("导航", "service", "service")}
      ${button("音乐", "start-search", { value: "music", symbol: "music", title: "音乐", cls: "dock-link", attrs: `aria-label="音乐"${parked() ? "" : " disabled"}` })}
      ${link("相册", "album", "album")}
      ${button("设置", "open-permissions", { symbol: "settings", title: "设置", cls: "dock-link", attrs: `aria-label="设置"${parked() ? "" : " disabled"}` })}
    </nav>
    <div class="cabin-temp" aria-label="座舱温度">
      ${button("降低空调温度", "temperature", { value: "-.5", symbol: "cooler", cls: "temp-key", attrs: 'aria-label="降低空调温度"' })}
      <strong>${s.cabinTemp.toFixed(1)}<span>°</span></strong>
      ${button("提高空调温度", "temperature", { value: ".5", symbol: "warmer", cls: "temp-key", attrs: 'aria-label="提高空调温度"' })}
    </div>
    <div class="dock-right">
      <div class="media-volume" aria-label="媒体音量">
        ${button("−", "volume", { value: "-5", cls: "temp-key", attrs: 'aria-label="降低媒体音量"' })}
        <span>${s.mediaVolume}%</span>
        ${button("+", "volume", { value: "5", cls: "temp-key", attrs: 'aria-label="提高媒体音量"' })}
      </div>
      ${button(soundLabel, "audio", { symbol: s.sound ? "speaker" : "mute", title: soundLabel, cls: "sound-control", attrs: `aria-pressed="${s.sound}" aria-label="${soundLabel}"` })}
    </div>
  </footer>`;
}

function playerCard() {
  const track = s.track;
  const label = track ? (player.paused ? "已暂停" : "正在播放") : "车载音乐";
  if (!parked() && !track) return "";
  const coverUrl = track?.image || track?.cover || "";
  return `<section class="player-card" aria-label="车载音响" id="cockpit-player">
    <span class="media-cover">${icon("music")}${coverUrl ? `<img class="media-cover-img" src="${e(coverUrl)}" alt="" onerror="this.remove()">` : ""}</span>
    <div class="media-info"><small>${label}${track?.artist ? " · " + e(track.artist) : ""}</small>${track ? '<strong>' + e(track.name) + '</strong>' : ''}</div>
    ${parked() ? track
      ? button(player.paused ? "继续播放" : "暂停", "toggle-player", { cls: "media-button", symbol: player.paused ? "play" : "pause" })
      : button("找音乐", "start-search", { value: "music", cls: "media-button", symbol: "play" }) : ""}
  </section>`;
}

function roadScene() {
  return '<canvas id="cockpit-scene" class="cockpit-scene" aria-hidden="true"></canvas>' + speedReadout();
}

function speedReadout() {
  return s.vehicle === "driving"
    ? `<div class="road-instruments" aria-label="当前车速"><span aria-label="道路限速 ${data.cockpit.referenceLimit} 公里每小时">${data.cockpit.referenceLimit}</span><strong>${data.cockpit.movingSpeed}</strong><small>公里／小时</small></div>` : "";
}

function homePage() {
  return `
    <h1 class="visually-hidden">车机首页</h1>
    ${roadScene()}
    ${s.place ? `<div class="trip-readout">${icon("service")}<div><small>目的地</small><strong>${e(s.place.name)}</strong></div></div>` : ""}
  `;
}

function festivalPopup() {
  const f = data.festival;
  const [year, month, day] = s.localDate.split("-");
  const control = (label, action, symbol, cls = "") => button(label, action, {
    cls: "icon-button " + cls, symbol, title: label, attrs: `aria-label="${e(label)}"`,
  });
  return `<div class="festival-layer">
    <button class="festival-backdrop" type="button" data-action="dismiss-welcome" tabindex="-1" aria-hidden="true"></button>
    <section class="festival-stack" role="dialog" aria-modal="true" aria-labelledby="festival-title" tabindex="-1">
      <article class="festival-card">
        <div class="festival-top">
          <div class="festival-date"><span>公历 ${e(year)}</span><strong>${e(month)}/${e(day)}</strong></div>
          <div class="actions">
            ${control("选择体验", "open-permissions", "settings")}
            ${control("听节日祝福", "greeting-audio", "speaker")}
            ${control("关闭节日弹窗", "dismiss-welcome", "close", "festival-close")}
          </div>
        </div>
        <div class="festival-greeting">
          <h1 id="festival-title">${e(f.title)}</h1>
          <div>${e(f.subtitle)}</div><p>${e(f.blessing)}</p>
        </div>
        <div class="festival-info">
          <h2>节日习俗</h2><p>${e(f.customs)}</p>
          <h2>你可以说</h2>
          <div class="festival-chips">${festivalShortcuts.map(item => button(item.label, "festival-shortcut", { value: item.caseId || item.label, cls: "festival-chip" })).join("")}</div>
          <p id="festival-voice-status"></p>
        </div>
      </article>
      ${acceptance || s.companionDismissed ? "" : `<article class="festival-companion">
        <div><h2>${e(f.companion.title)}<span>${e(f.companion.date)}</span></h2><p>${e(f.companion.blessing)}</p></div>
        ${control("关闭" + f.companion.title + "提醒", "dismiss-companion", "close")}
      </article>`}
    </section>
  </div>`;
}

function resultDescription(item, category) {
  if (category === "music") {
    if (!item.isMock) return {
      kind: "歌曲", highlight: item.genre || "音乐", tags: "在线曲目",
      meta: item.credit, side: item.length, detail: item.detail,
    };
    const playlist = item.kind === "歌单";
    const playable = playlist ? item.songList.filter(song => song.playable).length : 0;
    return {
      kind: item.kind, highlight: playlist ? playable + " 首可播" : item.genre,
      tags: (playlist ? item.tags : item.scenes).join(" · "),
      meta: playlist ? "首播曲目 · " + item.selected.name : [item.artist, item.hasLyrics ? "有歌词" : "纯音乐"].filter(Boolean).join(" · "),
      side: "", detail: item.detail,
    };
  }
  const kind = category === "activity" ? "活动" : "餐厅";
  if (!item.isMock) return {
    kind, highlight: (item.tags || []).join(" · ") || kind,
    meta: item.detail, detail: item.detail,
  };
  const distance = (item.distance / 1000).toFixed(1) + " 公里";
  const parking = { available: "有停车位", unavailable: "无停车位", unknown: "停车待核实" }[item.parking];
  const time = "约 " + Math.round(item.duration / 60) + " 分钟";
  const tags = item.tags.join(" · ");
  return {
    kind, highlight: distance, tags, side: time,
    meta: [item.area, item.opensAt + "–" + item.closesAt, parking].filter(Boolean).join(" · "),
    detail: [item.signature, distance, time, parking].filter(Boolean).join(" · "),
  };
}

function searchResults(a) {
  const search = a.search;
  const items = search.candidates;
  const music = search.type === "music";
  const category = search.catalogQuery.category;
  const label = data.searchLabels[category];
  const filters = (search.filterLabels || []).join(" · ");
  const lead = items.length ? "为您推荐以下" + label : "没有匹配的" + label;
  const active = items.findIndex(item => item.target === a.tool.target);
  const current = items[active];
  const disabled = a.pending || !s.network ? "disabled" : "";
  const descriptions = items.map(item => resultDescription(item, category));
  const rows = items.map((item, index) => {
    const info = descriptions[index];
    const thumbUrl = item.image || item.cover || "";
    return `<li><button type="button" class="search-result service-item" data-action="select-search-result"
      data-value="${e(item.target)}" aria-pressed="${index === active}" ${disabled}>
      <span class="result-index">${index + 1}</span>
      <span class="item-thumb cover-${index % 4}">${thumbUrl ? `<img class="item-thumb-img" src="${e(thumbUrl)}" alt="" onerror="this.remove()">` : ""}<span class="item-thumb-kind">${e(info.kind)}</span></span>
      <span class="result-copy">
        <strong>${e(item.name)}</strong>
        <span class="item-rating"><b>${e(info.highlight)}</b>${info.tags ? " · " + e(info.tags) : ""}</span>
        <small>${e(info.meta)}</small>
      </span>
      <span class="item-right">${music ? `<span class="nav-circle">${icon("play")}</span>` : ""}${e(info.side)}</span>
    </button>${music ? "" : `<button type="button" class="quick-navigate" data-action="quick-navigate"
      data-value="${e(item.target)}" aria-label="导航到${e(item.name)}" ${disabled}>${icon("service")}导航</button>`}</li>`;
  }).join("");
  const action = music ? "播放所选音乐" : "开始导航";
  const sayChoice = items.length > 1 ? "可以说「选第二个」，再说" : "可以说";
  const hint = current ? sayChoice + (music ? "「放吧」" : "「开始导航」") : "可语音调整条件或重新搜索";
  const previewUrl = current ? (current.image || current.cover || "") : "";
  const body = current ? `<div class="modal-body">
      <ol class="search-result-list list-col" aria-label="${e(label)}候选">${rows}</ol>
      <section class="preview-card cover-${active % 4}" aria-label="当前预览">
        ${previewUrl ? `<img class="preview-bg" src="${e(previewUrl)}" alt="" onerror="this.remove()">` : ""}
        <div class="preview-content">
          <span class="preview-badge">${a.tool === current ? "已选" : "推荐"} · 第 ${active + 1} 项</span>
          <h3 class="preview-title" aria-live="polite">${e(current.name)}</h3>
          <p class="preview-sub">${e(descriptions[active].detail)}</p>
          ${button(a.pending ? "处理中" : action, "confirm", { cls:"preview-cta", attrs:disabled })}
        </div>
      </section>
    </div>` : `<div class="search-empty">
      ${icon(music ? "music" : "place")}<p>${e(search.prompt)}</p>
      ${button("重新搜索", "start-search", { value:category, cls:"quiet" })}
    </div>`;
  return `<div class="service-shade service-picker">
    <section class="voice-card service-dialog service-modal search-results" role="dialog" aria-modal="true"
      aria-labelledby="service-title" tabindex="-1">
      <header class="service-header modal-top">
        <span class="source-tag"><svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2.5" fill="currentColor"/></svg>${e(data.assistant.name)} · 出行助手</span>
        ${button("关闭结果", "reject", { cls:"icon-button", symbol:"close", title:"关闭服务弹窗", attrs:'aria-label="关闭结果"' })}
      </header>
      <h2 class="modal-lead" id="service-title">${e(lead)}${filters ? `<span> · ${e(filters)}</span>` : ""}</h2>
      ${body}
      <footer class="service-actions modal-footer">
        <span>${e(data.assistant.name)} 语音 · ${e(hint)}</span>
        <span class="search-meta">${search.isMock ? "模拟数据" : "在线目录"} · ${items.length} 项</span>
      </footer>
    </section>
  </div>`;
}

// The route card, speech summary and road scene must all refer to the same task.
function navigationInfo() {
  const alternate = s.activeRoute === data.tools.reroute.target;
  const guidance = !s.routeGeometry && !s.place ? data.navigation.guidance[alternate ? "alternate" : "original"] : null;
  const route = s.routeGeometry || s.place || guidance;
  const target = s.place?.name || data.navigation.target;
  const distance = route.distance < 1000 ? Math.round(route.distance) + "米" : Number((route.distance / 1000).toFixed(1)) + "公里";
  const minutes = Math.max(1, Math.round(route.duration / 60));
  const [hour, minute] = (data.festival.stageTime[s.stage] || data.festival.time).split(":").map(Number);
  const eta = hour * 60 + minute + minutes;
  const arrival = [Math.floor(eta / 60) % 24, eta % 60].map(n => String(n).padStart(2, "0")).join(":");
  return { target, guidance, distance, arrival, minutes, summary: distance + " · " + minutes + "分钟" };
}

function navigationPage() {
  const { target, guidance, distance, arrival, minutes, summary } = navigationInfo();
  const overview = parked() && s.routeOverview;
  const modeLabel = overview ? "返回路口" : "路线全览";
  const title = guidance ? guidance.road : target;
  const traffic = guidance?.traffic;
  return `<h1 class="visually-hidden">行车导航</h1>
    ${overview ? "" : '<canvas id="scene-canvas" aria-label="夜间行车示意"></canvas>'}
    <div class="route-map ${overview ? "map-expanded" : "mini-map"}">
      <canvas id="map" width="${overview ? 1800 : 320}" height="${overview ? 910 : 300}" aria-label="前往${e(target)}的路线示意图"></canvas>
      ${overview ? "" : '<span class="mini-map-label">' + (parked() ? "全览" : "路线") + '</span>'}
      ${parked() && !overview ? '<button class="expand-route" data-action="route-overview" aria-label="放大路线图"></button>' : ""}
    </div>
    ${speedReadout()}
    <section class="nav-card nav-readout" aria-label="当前导航">
      <div class="nav-card-main">
        <div class="nav-turn-left">
          ${guidance ? `<svg class="turn-${guidance.turn}" aria-label="${guidance.turn === 'left' ? '左前方' : '右前方'}" width="46" height="46" viewBox="0 0 48 48" fill="none">
        <path d="M18 40V27C18 22 14 19 10 17" stroke="rgba(255,255,255,0.28)" stroke-width="4.5" stroke-linecap="round"/>
        <path d="M18 40V26C18 19 22 14 31 10" stroke="#ffffff" stroke-width="5.5" stroke-linecap="round"/>
        <path d="M23 9L34 8L31 19" stroke="#ffffff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>` : icon("service")}
          <div class="nav-dist-wrap">
            <div class="nav-dist">${guidance ? e(guidance.distanceM) + '<span>米</span>' : e(distance)}</div>
            <div class="nav-road" title="${e(title)}">${e(title)}</div>
          </div>
        </div>
        <div class="nav-next">${guidance?.nextDistanceM ? `<span>随后${e(guidance.nextDistanceM)}米</span><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
        <path d="M9 19V9a3 3 0 0 1 3-3h6"/><polyline points="15 3 19 6 15 9"/>
      </svg>` : "导航中"}</div>
      </div>
      <div class="nav-card-footer"><span>${guidance ? e(summary) : "预计用时 " + minutes + "分钟"}</span><span><strong>${arrival}</strong> 到达</span></div>
    </section>
    <button class="top-right-btn" type="button" data-action="read-route" aria-label="播报路线" title="播报路线" ${audioSafe() ? "" : "disabled"}>
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
    <circle cx="12" cy="12" r="8"/>
    <path d="M9 10v4M12 8v8M15 10v4" stroke-linecap="round"/>
  </svg>
</button>
    <div class="tmc-bar-wrap" title="${traffic ? "模拟全程路况" : "暂无分段路况"}">
      <div class="tmc-track">${(traffic || []).map(([color, height]) => `<div class="tmc-${color}" style="height:${height}%"></div>`).join("")}</div>
      <div class="tmc-car-dot"><svg width="12" height="12" viewBox="0 0 24 24" fill="#2563eb"><path d="M12 2 3 22l9-4 9 4z"/></svg></div>
    </div>
    <div class="road-pill">${icon("place")}<span>${e(target)}</span></div>
    <div class="bottom-left-controls">
      <div class="control-group">
        <button class="ctrl-icon-btn exit-btn" data-action="page" data-value="home" title="收起导航" aria-label="收起导航">${icon("back")}</button>
        ${parked() ? `<button class="ctrl-icon-btn" data-action="route-overview" title="${modeLabel}" aria-label="${modeLabel}" aria-pressed="${overview}">
          ${overview ? icon("service") : '<svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="m2 5 7-3 6 3 7-3v17l-7 3-6-3-7 3zM9 2v17m6-14v17"/></svg>'}
        </button>` : ""}
      </div>
      ${parked() ? `<div class="control-group nav-search">
        ${button("找餐厅", "start-search", {value:"restaurant", symbol:"dining"})}
        ${button("找活动", "start-search", {value:"activity", symbol:"place"})}
      </div>` : ""}
    </div>
    ${s.routeGeometry ? '<div class="map-credit"><a target="_blank" rel="noopener noreferrer" href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a> · OSRM' + (parked() && s.routeGeometry.mapUrl ? ' · <a target="_blank" rel="noopener noreferrer" href="' + e(s.routeGeometry.mapUrl) + '">查看地图</a>' : '') + '</div>' : ""}`;
}

function drawMap() {
  const canvas = app.querySelector("#map");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const small = canvas.parentElement.classList.contains("mini-map");
  const w = canvas.clientWidth, h = canvas.clientHeight;
  ctx.scale(canvas.width / w, canvas.height / h);
  ctx.fillStyle = "#151b24";
  ctx.fillRect(0, 0, w, h);
  const alternate = s.activeRoute === data.tools.reroute.target;
  const points = s.routeGeometry
    ? s.routeGeometry.coordinates.map(([lon,lat]) => [lon,-lat])
    : s.place?.route || (alternate ? data.map.alternate : data.map.primary);
  // Keep the dashed alternative inside the same viewport as the active route.
  const other = !s.routeGeometry && !s.place ? (alternate ? data.map.primary : data.map.alternate) : null;
  const bounds = other ? points.concat(other) : points;
  const xs = bounds.map(p => p[0]), ys = bounds.map(p => p[1]);
  const x0 = Math.min(...xs), y0 = Math.min(...ys);
  const dx = Math.max(.00001, Math.max(...xs) - x0);
  const dy = Math.max(.00001, Math.max(...ys) - y0);
  const scale = Math.min((w - (small ? 32 : 470)) / dx, (h - (small ? 38 : 314)) / dy);
  const project = ([x,y]) => [w/2 + (x-x0-dx/2)*scale, h/2 + (small ? -4 : 24) + (y-y0-dy/2)*scale];
  function path(points, color, width, dash = []) {
    ctx.beginPath();
    ctx.setLineDash(dash);
    ctx.lineWidth = width;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.strokeStyle = color;
    points.map(project).forEach(([x,y], i) => i === 0 ? ctx.moveTo(x,y) : ctx.lineTo(x,y));
    ctx.stroke();
  }
  if (!s.routeGeometry) {
    for (const road of data.map.roads) path(road, "#303b4a", small ? 3 : 12);
    path(data.map.water, "#203a54", small ? 6 : 29);
    if (other) path(other, "#818fa2", small ? 1.5 : 5, small ? [3,3] : [9,10]);
  }
  path(points, "#08122a", small ? 6 : 15);
  path(points, "#3788ff", small ? 4 : 10);
  path(points, "#92d2ff", small ? 1 : 3);
  for (const [i, pt] of [points[0], points.at(-1)].entries()) {
    ctx.beginPath();
    ctx.arc(...project(pt), small ? 4 : 10, 0, Math.PI*2);
    ctx.fillStyle = i ? "#ff795e" : "#277dff";
    ctx.fill();
    ctx.lineWidth = small ? 1.5 : 3;
    ctx.strokeStyle = "white";
    ctx.stroke();
  }
}

const ALBUM_REDRAW_PRESETS = [
  { label: "宋干节水彩明信片", command: "把这张变成宋干节水彩明信片风格，加上温暖阳光和清新节日氛围" },
  { label: "清迈电影感暖光", command: "把这张做成清迈电影海报质感，加上温暖兰纳灯笼柔光" },
  { label: "泰式手绘插画风", command: "把这张改成可爱治愈的泰式手绘插画风格，色彩柔和明亮" },
  { label: "复古兰纳胶片风", command: "把这张重绘成复古清迈胶片摄影风格，柔和暖色调和细腻光影" },
];
const ALBUM_BEAUTIFY_RE = /(?:美化|重绘|修图|P图|p图|修一下|画风|风格|水彩|油画|动漫|漫画|插画|明信片|电影感|电影海报|海报风|复古|胶片风|赛博|二次元|梦幻|氛围感|换个背景|加点.{0,6}光|加.{0,6}灯笼|(?:变成|改成|换成|做成|调成).{1,12}(?:风|风格|质感|画风|感)|ai\s*(?:修|美化|重绘))/i;
const ALBUM_CONFIRM_RE = /^(?:好[的啊呀吧]?|行[啊呀]?|可以[啊呀]?|对[啊呀]?|嗯[嗯啊]?|确认(?:开始|重绘)?|开始(?:重绘)?|重绘吧|就这样|没问题|来吧|可以开始)$/;
const ALBUM_CANCEL_RE = /^(?:取消|算了|不用了?|不要了?|不重绘了?|先不要|停|放弃|关闭)$/;
const ALBUM_ADOPT_RE = /^(?:采用(?:这版|这张)?|就用这(?:张|版|个)|保存这版|换上(?:这版)?|挺好的?|不错|满意|确认采用)$/;
const ALBUM_COMPARE_RE = /(?:对比原图|看看原图|看原图|切回原图|对比一下|看效果)/;
const ALBUM_RESTORE_RE = /(?:恢复原图|还原原图|恢复原片|还原原片|不要这版|放弃这版|用回原图)/;

function clearAlbumRedraw() {
  s.albumRedraw?.controller?.abort();
  s.albumRedraw = null;
}

function activeAlbumSlot() {
  if (s.page !== "album" || !canPreview() || s.albumView !== "preview") return null;
  const slots = s.draft || [];
  if (!slots.length) return null;
  if (!slots[s.frameIndex]) s.frameIndex = 0;
  const slot = slots[s.frameIndex];
  const asset = slot && frameFor(slot);
  return slot && asset ? { slot, asset, index: s.frameIndex } : null;
}

function albumAspectRatio(slot) {
  const ratio = slot?.edit?.ratio;
  if (ratio === "16:9" || ratio === "4:3" || ratio === "1:1") return ratio;
  return "16:9";
}

async function compressImageToDataUri(src, maxSide = 960, quality = 0.85) {
  const resolved = window.albumEmbedded?.[src] || src;
  const img = new Image();
  img.crossOrigin = "anonymous";
  await new Promise((resolve, reject) => {
    img.onload = resolve;
    img.onerror = () => reject(new Error("image_load_failed"));
    img.src = resolved;
  });
  const w = img.naturalWidth || img.width || 640;
  const h = img.naturalHeight || img.height || 360;
  const scale = Math.min(1, maxSide / Math.max(w, h));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(64, Math.round(w * scale));
  canvas.height = Math.max(64, Math.round(h * scale));
  const ctx = canvas.getContext("2d");
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", quality);
}

async function requestAlbumRedrawPlan(command) {
  const text = (command || "").trim();
  if (!text) return;
  if (!parked()) {
    const msg = "行车时先专心看路哦，停车后我马上帮您用 AI 美化照片。";
    setToast(msg);
    say(msg);
    return;
  }
  if (s.page !== "album") return;
  if (s.albumView !== "preview") {
    const msg = s.albumView === "gallery"
      ? "请先点选一张照片进入编辑界面，再进行 AI 美化哦。"
      : "已保存成品不能直接修改，请先进入编辑界面选择照片后再美化哦。";
    setToast(msg);
    say(msg);
    return;
  }
  const current = activeAlbumSlot();
  if (!current) {
    setToast("请先在左侧选择一张照片。");
    return;
  }
  if (!devices.speechAvailable || !s.network) {
    const msg = !s.network ? "当前处于离线状态，连网后才能使用 MiniMax AI 风格重绘哦。"
      : "请通过本机演示或支持语音的在线链接使用 MiniMax AI 美化。";
    setToast(msg);
    say(msg);
    return;
  }
  clearAlbumRedraw();
  s.browsingPhotoId = null;
  s.photoMode = "AI 美化";
  const controller = new AbortController();
  const slotId = current.slot.id;
  const aspectRatio = albumAspectRatio(current.slot);
  s.albumRedraw = { status: "planning", slotId, command: text, controller };
  render();
  try {
    const response = await devices.voiceFetch("/device/album/plan", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ command: text, aspect_ratio: aspectRatio, photo_title: current.asset.title || "" }),
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(16000)]),
    });
    const body = await response.json().catch(() => ({}));
    if (controller.signal.aborted || s.albumRedraw?.controller !== controller) return;
    if (!response.ok) throw new Error(body.error || "album_plan_unavailable");
    if (body.action === "reject") {
      s.albumRedraw = null;
      const msg = body.confirm_reply || "不好意思，这个描述不太适合用来重绘照片哦，您可以换个温馨或节日风格试试。";
      setToast(msg);
      say(msg);
      render();
      return;
    }
    s.albumRedraw = {
      status: "confirm",
      slotId,
      command: text,
      keywords: body.keywords || [],
      prompt: body.redraw_prompt,
      aspectRatio: body.aspect_ratio || aspectRatio,
      confirmReply: body.confirm_reply,
    };
    event("album_redraw_planned", { purpose: "album", payload: { keyword_count: (body.keywords || []).length, aspect_ratio: s.albumRedraw.aspectRatio } });
    setToast(body.confirm_reply);
    say(body.confirm_reply);
    render();
  } catch (err) {
    if (controller.signal.aborted || s.albumRedraw?.controller !== controller) return;
    const msg = err.message === "speech_not_configured" ? "请先配置 MiniMax API Key 再使用 AI 美化。"
      : err.message === "speech_balance" ? "MiniMax 账户额度不足，暂时无法规划重绘。"
      : "暂时没能解析这次美化需求，可以再说一遍或点快捷风格试试。";
    s.albumRedraw = { status: "error", slotId, message: msg, command: text };
    setToast(msg);
    render();
  }
}

async function confirmAlbumRedraw() {
  const pending = s.albumRedraw;
  if (!pending || !["confirm", "error"].includes(pending.status) || !pending.prompt) return;
  if (!parked()) {
    setToast("请驻车后再开始 AI 风格重绘。");
    return;
  }
  const current = activeAlbumSlot();
  if (!current || current.slot.id !== pending.slotId) {
    clearAlbumRedraw();
    render();
    return;
  }
  const controller = new AbortController();
  const { slotId, keywords, prompt, aspectRatio, command } = pending;
  s.albumRedraw = { status: "generating", slotId, command, keywords, prompt, aspectRatio, controller };
  const waitMsg = "好的，正在用 MiniMax-H3-Image 为您高清重绘这张照片，大约需要十多秒，请稍候哦。";
  setToast(waitMsg);
  say(waitMsg);
  render();
  try {
    const rawAsset = photoAsset(slotId) || current.asset;
    const imageFile = await compressImageToDataUri(rawAsset.image, 1280, 0.90);
    if (controller.signal.aborted || s.albumRedraw?.controller !== controller) return;
    const response = await devices.voiceFetch("/device/album/redraw", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt, image_file: imageFile, aspect_ratio: aspectRatio }),
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(65000)]),
    });
    const body = await response.json().catch(() => ({}));
    if (controller.signal.aborted || s.albumRedraw?.controller !== controller) return;
    if (!response.ok || !body.image) throw new Error(body.error || "redraw_unavailable");
    let finalImage = body.image;
    try { finalImage = await compressImageToDataUri(body.image, 1280, 0.90); } catch { /* keep raw data URI */ }
    if (controller.signal.aborted || s.albumRedraw?.controller !== controller) return;
    s.albumRedraw = { status: "preview", slotId, command, keywords, prompt, aspectRatio, image: finalImage, showOriginal: false };
    event("album_redraw_generated", { purpose: "album", payload: { model: body.model || "MiniMax-H3-Image", keyword_count: (keywords || []).length } });
    const doneMsg = "AI 风格重绘好啦！您可以点「对比原图」看看，满意的话说「采用」或点击按钮就能换上哦。";
    setToast(doneMsg);
    say(doneMsg);
    render();
  } catch (err) {
    if (controller.signal.aborted || s.albumRedraw?.controller !== controller) return;
    const msg = err.message === "speech_balance" ? "MiniMax 图像生成额度不足，原图已保留。"
      : err.message === "speech_auth" ? "MiniMax 密钥未开通图像生成权限或无效，原图已保留。"
      : err.message === "speech_timeout" ? "云端重绘超时，可以点击重试。"
      : "AI 风格重绘暂不可用，原图已保留，可以重试。";
    s.albumRedraw = { status: "error", slotId, command, keywords, prompt, aspectRatio, message: msg };
    setToast(msg);
    say(msg);
    render();
  }
}

function adoptAlbumRedraw() {
  const pending = s.albumRedraw;
  if (!pending || pending.status !== "preview" || !pending.image) return;
  const current = activeAlbumSlot();
  if (!current || current.slot.id !== pending.slotId) { clearAlbumRedraw(); render(); return; }
  current.slot.aiImage = pending.image;
  current.slot.aiKeywords = pending.keywords || [];
  s.albumSelectionTouched = true;
  s.albumOutput = "";
  s.albumError = "";
  clearAlbumRedraw();
  event("album_redraw_adopted", { purpose: "album", payload: { keyword_count: current.slot.aiKeywords.length } });
  const msg = "好的，已为您采用这版 AI 美化照片啦！原图随时可以一键恢复。";
  setToast(msg);
  say(msg);
  render();
}

function restoreAlbumOriginal() {
  const current = activeAlbumSlot();
  if (!current || !current.slot.aiImage) return;
  delete current.slot.aiImage;
  delete current.slot.aiKeywords;
  s.albumOutput = "";
  s.albumError = "";
  clearAlbumRedraw();
  event("album_redraw_restored", { purpose: "album" });
  const msg = "已为您恢复原图。";
  setToast(msg);
  say(msg);
  render();
}

function aiBeautifyPanel(slot, asset) {
  const r = s.albumRedraw && s.albumRedraw.slotId === slot?.id ? s.albumRedraw : null;
  const presets = `<div class="ai-preset-grid">${ALBUM_REDRAW_PRESETS.map(item =>
    `<button type="button" class="ai-preset-btn" data-action="ai-redraw-preset" data-value="${e(item.command)}"${r?.status === "planning" || r?.status === "generating" ? " disabled" : ""}>${icon("sparkle")}<span>${e(item.label)}</span></button>`
  ).join("")}</div>`;

  let stateCard = "";
  if (r?.status === "planning") {
    stateCard = `<div class="ai-state-card">
      <strong>正在提炼修改关键词…</strong>
      <p>「${e(r.command)}」</p>
      <div class="actions">${button("取消", "ai-redraw-cancel", { cls: "quiet small" })}</div>
    </div>`;
  } else if (r?.status === "confirm") {
    stateCard = `<div class="ai-state-card confirm">
      <strong>请确认本次重绘关键词</strong>
      <div class="ai-keyword-list">${r.keywords.map(kw => `<span class="ai-keyword-chip">${e(kw)}</span>`).join("")}</div>
      <p>直接说「确认」或点击下方按钮即可调用 MiniMax AI 开始风格重绘。</p>
      <div class="actions">
        ${button("确认开始重绘", "ai-redraw-confirm", { cls: "primary small", symbol: "sparkle" })}
        ${button("取消", "ai-redraw-cancel", { cls: "quiet small" })}
      </div>
    </div>`;
  } else if (r?.status === "generating") {
    stateCard = `<div class="ai-state-card generating">
      <strong>MiniMax AI 风格重绘中…</strong>
      <div class="ai-keyword-list">${(r.keywords || []).map(kw => `<span class="ai-keyword-chip">${e(kw)}</span>`).join("")}</div>
      <p>通常需要 10–15 秒，完成后可先对比原图再决定是否采用。</p>
      <div class="actions">${button("取消重绘", "ai-redraw-cancel", { cls: "quiet small" })}</div>
    </div>`;
  } else if (r?.status === "preview") {
    stateCard = `<div class="ai-state-card preview">
      <strong>AI 重绘已完成</strong>
      <div class="ai-keyword-list">${(r.keywords || []).map(kw => `<span class="ai-keyword-chip">${e(kw)}</span>`).join("")}</div>
      <div class="actions">
        ${button(r.showOriginal ? "查看 AI 效果" : "对比原图", "ai-redraw-compare", { cls: "quiet small" })}
        ${button("采用这版", "ai-redraw-adopt", { cls: "primary small", symbol: "check" })}
        ${button("放弃", "ai-redraw-cancel", { cls: "quiet small" })}
      </div>
    </div>`;
  } else if (r?.status === "error") {
    stateCard = `<div class="ai-state-card error">
      <strong>未能完成 AI 重绘</strong>
      <p>${e(r.message)}</p>
      <div class="actions">
        ${r.prompt ? button("重试重绘", "ai-redraw-confirm", { cls: "primary small" }) : button("重新解析", "ai-redraw-preset", { value: r.command || "", cls: "primary small" })}
        ${button("关闭", "ai-redraw-cancel", { cls: "quiet small" })}
      </div>
    </div>`;
  } else if (slot?.aiImage) {
    stateCard = `<div class="ai-state-card adopted">
      <strong>已采用 AI 风格重绘</strong>
      ${slot.aiKeywords?.length ? `<div class="ai-keyword-list">${slot.aiKeywords.map(kw => `<span class="ai-keyword-chip">${e(kw)}</span>`).join("")}</div>` : ""}
      <div class="actions">${button("恢复原图", "ai-redraw-restore", { cls: "quiet small" })}</div>
    </div>`;
  }

  return `<div class="ai-beautify-panel">
    <div class="ai-voice-hint">
      <p>直接说出想要的风格（例如「变成宋干节水彩明信片风」），EVA 会先复述修改关键词，您确认后再调用 MiniMax 重绘。</p>
      ${button("语音说风格", "ai-redraw-voice", { cls: "quiet small", symbol: "mic" })}
    </div>
    ${stateCard}
    <h3 class="section-head">快捷风格重绘</h3>
    ${presets}
    <p class="ai-panel-note">风格重绘适合单人/氛围创意，原图始终保留可一键恢复。</p>
  </div>`;
}

async function handleAlbumVoice(text, phrase) {
  if (s.page !== "album") return false;
  const r = s.albumRedraw;
  if (r?.status === "confirm") {
    if (ALBUM_CONFIRM_RE.test(phrase)) {
      await confirmAlbumRedraw();
      return true;
    }
    if (ALBUM_CANCEL_RE.test(phrase)) {
      clearAlbumRedraw();
      const msg = "好的，已取消本次重绘，保留您的原图哦。";
      setToast(msg);
      say(msg);
      render();
      return true;
    }
    if (ALBUM_BEAUTIFY_RE.test(text)) {
      await requestAlbumRedrawPlan(text);
      return true;
    }
  }
  if (r?.status === "preview") {
    if (ALBUM_ADOPT_RE.test(phrase)) {
      adoptAlbumRedraw();
      return true;
    }
    if (ALBUM_COMPARE_RE.test(phrase)) {
      r.showOriginal = !r.showOriginal;
      render();
      return true;
    }
    if (ALBUM_RESTORE_RE.test(phrase) || ALBUM_CANCEL_RE.test(phrase)) {
      clearAlbumRedraw();
      const msg = "好的，已放弃这版，保留原图。";
      setToast(msg);
      say(msg);
      render();
      return true;
    }
  }
  if (r?.status === "generating" && ALBUM_CANCEL_RE.test(phrase)) {
    clearAlbumRedraw();
    const msg = "好的，已取消本次重绘。";
    setToast(msg);
    say(msg);
    render();
    return true;
  }
  const current = activeAlbumSlot();
  if (current?.slot.aiImage && ALBUM_RESTORE_RE.test(phrase)) {
    restoreAlbumOriginal();
    return true;
  }
  if (ALBUM_BEAUTIFY_RE.test(text)) {
    await requestAlbumRedrawPlan(text);
    return true;
  }
  return false;
}

function albumGalleryView(header, ids, slots) {
  const savedSlots = s.saved?.slots || [];
  const savedHasCollage = Boolean(s.saved?.output);
  const savedCards = [];
  if (savedHasCollage) {
    savedCards.push(`<button type="button" class="gallery-card collage-card" data-action="gallery-open-saved" data-value="collage" aria-label="查看已保存的四格成片">
      <img src="${e(s.saved.output)}" alt="宋干节家庭四格成片">
      <div class="gallery-badges"><span class="gallery-pill-group"><span class="gallery-pill saved">四格成片</span></span></div>
      <div class="gallery-caption"><strong>家庭四格成片</strong><small>${e(s.saved.date || s.localDate)}</small></div>
    </button>`);
  }
  savedSlots.forEach((slot, index) => {
    const frame = frameFor(slot);
    if (!frame) return;
    savedCards.push(`<button type="button" class="gallery-card" data-action="gallery-open-saved" data-value="${index}" aria-label="查看已保存照片 ${e(frame.title)}">
      <img src="${e(frame.image)}" style="filter:${e(photoFilter(slot.edit))}" alt="">
      <div class="gallery-badges"><span class="gallery-pill-group"><span class="gallery-pill saved">已保存</span>${slot.aiImage ? '<span class="gallery-pill ai">AI 美化</span>' : ""}</span></div>
      <div class="gallery-caption"><strong>${e(slot.caption || frame.title)}</strong><small>${e(frame.time)}</small></div>
    </button>`);
  });

  const liveCount = ids.filter(id => !data.assets[id]).length;
  const sampleCount = ids.length - liveCount;
  const stagedCards = ids.map(id => {
    const draftIndex = slots.findIndex(item => item.id === id);
    const slot = draftIndex >= 0 ? slots[draftIndex] : null;
    const frame = slot ? frameFor(slot) : photoAsset(id);
    if (!frame) return "";
    const isLive = !data.assets[id];
    return `<button type="button" class="gallery-card" data-action="gallery-edit-photo" data-value="${e(id)}" aria-label="编辑${e(frame.title)}">
      <img src="${e(frame.image)}" style="filter:${e(photoFilter(slot?.edit))}" alt="">
      <div class="gallery-badges">
        <span class="gallery-pill-group">
          <span class="gallery-pill${isLive ? " live" : ""}">${isLive ? "实拍" : "示例"}</span>
          ${slot?.aiImage ? '<span class="gallery-pill ai">AI 美化</span>' : ""}
        </span>
        ${draftIndex >= 0 ? `<span class="gallery-slot-num" aria-label="当前四格第 ${draftIndex + 1} 张">${draftIndex + 1}</span>` : ""}
      </div>
      <div class="gallery-caption">
        <strong>${e(slot?.caption || frame.title)}</strong>
        <span class="gallery-edit-cue">${e(frame.time)} · 点选编辑</span>
      </div>
    </button>`;
  }).join("");

  const savedSummary = s.saved
    ? `${savedHasCollage ? "1 组四格成片 · " : ""}${savedSlots.length} 张已保存照片`
    : "暂未保存相册成品";
  const stagedSummary = liveCount && sampleCount
    ? `共 ${ids.length} 张（实拍 ${liveCount} 张 · 示例 ${sampleCount} 张）· 点击任意照片进入编辑`
    : `共 ${ids.length} 张 · 点击任意照片进入编辑`;

  return header + `<div class="album-gallery">
    <section class="gallery-section" aria-label="用户已保存照片">
      <div class="gallery-section-head">
        <div class="gallery-section-title"><h2>已保存照片</h2><span>${e(savedSummary)}</span></div>
        <div class="gallery-section-actions">
          ${savedHasCollage ? `<a class="button quiet small" download="宋干节家庭四格.jpg" href="${e(s.saved.output)}">下载四格</a>` : ""}
          ${s.saved ? button("删除成品", "request-delete", { cls: "danger small" }) : ""}
        </div>
      </div>
      ${savedCards.length ? `<div class="gallery-grid">${savedCards.join("")}</div>` : `<div class="gallery-empty-bar">${icon("album")}<span>暂未保存成品，点击下方系统暂存照片进入编辑，完成调色或 AI 美化后即可保存。</span></div>`}
    </section>
    <section class="gallery-section" aria-label="系统暂存照片">
      <div class="gallery-section-head">
        <div class="gallery-section-title"><h2>系统暂存照片</h2><span>${e(stagedSummary)}</span></div>
      </div>
      ${stagedCards ? `<div class="gallery-grid">${stagedCards}</div>` : `<div class="gallery-empty-bar">${icon("camera")}<span>暂无系统暂存照片，拍一张后会实时存入这里。</span></div>`}
    </section>
  </div>`;
}

function albumPage() {
  const gallery = !acceptance && s.albumView === "gallery";
  const saved = canBrowseAlbum() && s.albumView === "saved" && s.saved;
  const slots = saved ? saved.slots : canUseAlbumDraft() ? s.draft || [] : [];
  const ids = saved ? slots.map(slot=>slot.id) : canUseAlbumDraft() ? candidateIds() : [];
  const output = saved ? saved.output : s.albumOutput;
  if (!slots[s.frameIndex]) s.frameIndex=0;
  const browsing = !saved && !gallery && ids.includes(s.browsingPhotoId);
  const slot = browsing ? albumSlot(s.browsingPhotoId) : slots[s.frameIndex];
  const asset = slot && frameFor(slot);
  const edit = slot?.edit || {};
  const collage = !browsing && !gallery && Boolean(output) && s.photoMode === "四格";
  const mode = collage ? "四格" : saved || browsing ? "照片" : s.photoMode === "四格" ? "调色" : s.photoMode;
  const tab = (name, action, active, cls) => `<button class="${cls} ${active?"active":""}" aria-pressed="${!!active}" data-action="${action}" data-value="${name}">${name}</button>`;
  const backLabel = !gallery && s.albumEnteredFromGallery ? "返回相册" : "家庭相册";
  const headerActions = gallery
    ? `${!acceptance && enabled("album") && s.source === "live" ? button("拍一张","album-photo",{cls:"quiet"}) : ""}`
    : `${!acceptance && enabled("album") && s.source === "live" ? button("拍一张","album-photo",{cls:"quiet"}) : ""}
      ${!acceptance ? button("相册图库","album-view",{value:"gallery",cls:""}) : ""}
      ${button(acceptance ? "本次候选" : "编辑工作台","album-view",{value:"preview",cls:saved?"":"active"})}
      ${s.saved ? button("已保存","album-view",{value:"saved",cls:saved?"active":""}) : ""}`;
  const header = `<header class="app-header">
    <button class="header-back" data-action="leave-album" aria-label="${backLabel}">${icon("back")}${backLabel}</button>
    <span class="header-center">${e(saved?.trip || data.festival.trip)} · ${e(saved?.date || s.localDate)}</span>
    <div class="actions">${headerActions}</div></header>`;
  if (gallery) return albumGalleryView(header, ids, slots);
  if (!ids.length) return header + `<section class="album-empty">${icon("album")}
    <h2>${s.stage==="return"?"本次没有可用照片":"回程驻车后可预览"}</h2>
    ${!enabled("album") ? button("前往授权","open-permissions",{cls:"primary"}) :
      candidateIds().length ? button("已回程，整理照片","album-return",{cls:"primary"}) : "<p>拍照后，照片将归入本次行程。</p>"}</section>`;
  const thumbs = ids.map(id=>{
    const i=slots.findIndex(item=>item.id===id);
    const frame=i<0?photoAsset(id):frameFor(slots[i]);
    if (!frame) return "";
    const selected=i>=0;
    return `<div class="thumb-item ${id===slot?.id?"active":""}">
      <button class="thumb-photo" data-action="${selected ? "edit-frame" : acceptance ? "toggle-candidate" : "browse-photo"}" data-value="${selected ? i : e(id)}" aria-label="${e(frame.title)}">
      <img src="${e(frame.image)}" style="filter:${e(photoFilter(slots[i]?.edit))}" alt=""><span class="thumb-tag">${acceptance ? stageNames[frame.stage] : data.assets[id] ? "示例" : "实拍"} · ${e(frame.time)}</span></button>
      ${saved?"":`<button class="candidate-tile" aria-pressed="${selected}" aria-label="${selected?"移出":"加入"}${e(frame.title)}" data-action="toggle-candidate" data-value="${e(id)}">${selected?i+1:"+"}</button>`}</div>`;
  }).join("");
  const controls = !saved && !browsing && asset && !collage;
  const toolbar = controls ? `<div class="tool-group">${Object.keys(ratios).map(r=>tab(r,"crop",(edit.ratio||"原图")===r,"ratio-btn")).join("")}</div>
    <div class="tool-group">${tab("网格","grid",s.grid,"ratio-btn")}${tab("还原","restore",false,"tool-btn")}</div>` : `<strong>${collage ? "家庭四格" : saved ? "已保存照片" : browsing ? "照片预览" : "请从左侧加入照片"}</strong>`;
  const redraw = s.albumRedraw && s.albumRedraw.slotId === slot?.id ? s.albumRedraw : null;
  const rawOriginal = slot && photoAsset(slot.id);
  const displaySrc = redraw?.status === "preview"
    ? (redraw.showOriginal ? (rawOriginal?.image || asset?.image) : redraw.image)
    : asset?.image;
  const previewBadge = redraw?.status === "preview"
    ? `<span class="ai-preview-badge">${redraw.showOriginal ? "原图对比" : "AI 重绘预览"}</span>`
    : slot?.aiImage && !saved ? `<span class="ai-preview-badge adopted">已应用 AI 美化</span>` : "";
  const generatingOverlay = redraw?.status === "generating"
    ? `<div class="ai-generating-overlay"><div class="ai-spinner" aria-hidden="true"></div><strong>MiniMax AI 风格重绘中…</strong><span>${(redraw.keywords || []).map(k => "「" + e(k) + "」").join("")}</span></div>` : "";
  const preview = collage ? `<div class="collage-output"><img src="${e(output)}" alt="宋干节家庭四格成片"></div>` : asset ? `<div class="photo-surface">
    <img id="album-photo" src="${e(displaySrc)}" data-crop-ratio="${cropRatio(edit) || ""}" style="filter:${e(photoFilter(edit))}" alt="${e(asset.title)}">
    ${previewBadge}${generatingOverlay}
    ${controls && s.grid?'<div class="crop-grid"><i class="corner c-tl"></i><i class="corner c-tr"></i><i class="corner c-bl"></i><i class="corner c-br"></i></div>':""}
    <div class="photo-watermark"><div class="wm-left"><span class="wm-loc">${e(slot.caption || asset.title)}</span><span class="wm-meta">${e(asset.time)} · ${stageNames[asset.stage]}</span></div><div class="wm-brand">${e(data.festival.title)}</div></div></div>` : "";
  const filters = asset && !saved && mode==="调色" ? `<h3 class="section-head">照片滤镜</h3><div class="filter-grid">
    ${Object.keys(looks).map(name=>`<button class="filter-card ${(edit.look||"原片")===name?"active":""}" data-action="look" data-value="${name}"><img src="${e(asset.image)}" style="filter:${photoFilter({look:name})}" alt=""><span class="filter-name">${name}</span></button>`).join("")}</div>
    <h3 class="section-head">精细调整</h3><div class="sliders-box">${Object.entries({light:"亮度",contrast:"对比度",color:"饱和度"}).map(([key,label])=>`<label class="slider-row"><span>${label}</span><span class="slider-bound">−50</span><input type="range" aria-label="${label}" data-adjust="${key}" min="-50" max="50" value="${edit[key]||0}"><span class="slider-bound">50</span><output class="slider-val">${edit[key]||0}</output></label>`).join("")}</div>` : "";
  const rightContent = filters
    || (controls && mode === "AI 美化" ? aiBeautifyPanel(slot, asset)
    : controls && mode === "配文与换图" ? frameEditor(slot)
    : `<p>${collage ? "四格已生成" : e(slot?.caption || asset?.title || "还没有选择照片")}</p>`);
  return header + `<div class="workbench" ${s.albumExporting?"inert":""}>
    <aside class="glass-panel left-panel"><h2 class="panel-title">${saved?"已保存":"高光候选"} · ${ids.length} 张</h2><div class="thumb-list">${thumbs}</div>
    <div class="panel-title">${saved?"共":"已选"} ${slots.length} / 4</div></aside>
    <section class="center-col"><div class="canvas-toolbar">${toolbar}</div><div class="canvas-frame">${preview}</div>
    <div class="film">${slots.map((item,i)=>`<button data-action="edit-frame" data-value="${i}" class="sub-btn" aria-pressed="${!collage&&item===slot}">${i+1}　${e(frameFor(item)?.title)}</button>`).join("")}</div></section>
    <aside class="glass-panel right-panel"><div class="mode-tabs">${[...(saved || browsing ? ["照片"] : ["调色","AI 美化","配文与换图"]),...(output ? ["四格"] : [])].map(m=>tab(m,"photo-mode",mode===m,"mode-tab")).join("")}</div>
      ${rightContent}
      <div class="album-primary">${s.albumError&&!saved?`<p role="alert" class="warning">${e(s.albumError)}</p>`:""}
      ${output?`<a class="button quiet" download="宋干节家庭四格.jpg" href="${e(output)}">下载四格</a>`:""}
      ${saved?button("删除成品","request-delete",{cls:"danger"}):
        (!output?button(s.albumExporting?"生成中":"生成家庭四格","generate-four",{cls:"quiet",attrs:slots.length!==4?"disabled":""}):"")+
        button(s.albumError?"重试保存":"保存相册","save-album",{cls:"primary",attrs:slots.length?"":"disabled"})}</div></aside></div>`;
}

function fitAlbumPhoto() {
  const img = app.querySelector("#album-photo");
  if (!img) return;
  function fit() {
    const ratio=Number(img.dataset.cropRatio)||img.naturalWidth/img.naturalHeight;
    const surface=img.parentElement, box=surface.parentElement;
    const w=Math.min(box.clientWidth,box.clientHeight*ratio);
    surface.style.width=w+"px";
    surface.style.height=w/ratio+"px";
  }
  if(img.naturalWidth) fit();
  else img.onload=fit;
}

function adjustPhoto(key,value) {
  if(!canPreview() || s.albumView!=="preview" || s.albumExporting) return;
  const slot=s.draft[s.frameIndex];
  if(!slot) return;
  slot.edit=key ? {...slot.edit,[key]:value} : {};
  s.albumSelectionTouched=true;
  s.albumOutput="";
  s.albumError="";
  for(const img of app.querySelectorAll("#album-photo,.thumb-item.active img")) img.style.filter=photoFilter(slot.edit);
}

function frameEditor(slot) {
  const choices = candidateIds().filter(id => !s.draft.some(item => item.id === id));
  return `<div class="frame-editor">
    <label>照片配文<textarea id="caption-edit" rows="2" maxlength="140" placeholder="输入配文">${e(slot.caption)}</textarea></label>
    <div class="actions">${button("应用配文", "apply-caption", { cls:"quiet" })}${button("删除配文", "remove-caption", { cls:"quiet" })}</div>
    ${choices.length ? `<div class="frame-replacements" aria-label="换一张">${choices.map(id => {
      const photo = photoAsset(id);
      return `<button type="button" data-action="replace-frame" data-value="${e(id)}" aria-label="${e("换成" + photo.title)}"><img src="${e(photo.image)}" alt=""></button>`;
    }).join("")}</div>` : ""}
    ${button("删掉这张", "remove-frame", { cls:"danger" })}
  </div>`;
}

function serviceLayer() {
  const clarification = s.featureClarification;
  const a = s.advice;
  if (s.modal || !audioSafe() || (!clarification && (!a || (a.outcome && a.outcome !== "failed")))) return "";
  const tool = a?.tool;
  const searchLabel = a?.search ? data.searchLabels[a.search.catalogQuery.category] + "搜索结果" : "";
  const actionLabel = { traffic:"查询路况", music:"播放所选音乐", reroute:"走这条", place:"开始导航" };
  const title = clarification ? (["offer", "options"].includes(clarification.kind) ? data.assistant.name :
    clarification.kind === "reference" ? "确认查询范围" : "餐厅条件确认") : a.outcome === "failed" ? "服务暂不可用" :
    searchLabel || ({ traffic:"路况查询", reroute:"备选路线", music:"音乐推荐", place:"地点推荐" })[tool.type] || "确认地点";
  const message = clarification?.prompt || s.voiceCaption;
  if (!parked()) {
    return `<aside class="voice-card compact-advice" aria-label="行车语音确认">
      <small>${e(title)}</small>
      ${!clarification && !a.outcome && tool.name ? '<strong>' + e(tool.name) + '</strong>' : ""}
      <p>${e(message)}</p>
    </aside>`;
  }
  const closeAction = clarification ? "feature-clarification" : "reject";
  let content;
  if (clarification) {
    const choices = clarification.options || [{ value: "accept", label: clarification.label || "按" + clarification.tag + "筛选" }];
    content = `<p class="service-copy">${e(message)}</p><div class="actions end-actions">
      ${button("取消", closeAction, { value:"cancel", cls:"quiet" })}
      ${choices.map(choice => button(choice.label, "feature-clarification", { value:choice.value, cls:"primary" })).join("")}</div>`;
  } else if (a.outcome === "failed") {
    content = `<p class="service-copy">${e(message)}</p><div class="actions end-actions">
      ${button("取消", "close-advice", { cls:"quiet" })}${button("重试", "retry", { cls:"primary" })}</div>`;
  } else if (a.search) {
    return searchResults(a);
  } else {
    const choices = tool.status === "ambiguous" ? tool.choices.map(key => button(key === "restaurant" ? "餐厅" : "活动地点", "clarify", { value:key, cls:"quiet" })).join("") : "";
    const confirm = tool.status === "ok" ? button(a.pending ? "处理中" : actionLabel[tool.type] || "确认", "confirm",
      { cls:"primary", attrs:a.pending || !s.network ? "disabled" : "" }) : "";
    content = `<p class="service-copy">${e(message)}</p>
      ${tool.type === "reroute" && a.viewDetail ? '<p class="route-detail">' + e(tool.detail) + '</p>' : ""}
      <div class="actions end-actions">${button(tool.type === "reroute" ? "继续原路线" : "取消", "reject", { cls:"quiet" })}
        ${tool.type === "reroute" && !a.pending ? button(a.viewDetail ? "收起详情" : "路线详情", "route-detail", { cls:"quiet" }) : ""}
        ${choices}${confirm}</div>`;
  }
  return `<div class="service-shade"><section class="voice-card service-dialog" role="dialog" aria-modal="true" aria-labelledby="service-title">
    <header class="service-header"><span class="task-icon">${icon((clarification?.service || tool?.type) === "music" ? "music" :
      (clarification?.service || tool?.type) === "reroute" ? "road" : "place")}</span>
      <h2 id="service-title">${e(title)}</h2>
      ${button("关闭", closeAction, { value: clarification ? "cancel" : "", cls: "icon-button", symbol:"close", attrs: 'aria-label="关闭服务弹窗"' })}</header>
    ${content}
  </section></div>`;
}

function dialogueQuestionAnswer(pending, phrase, command) {
  if (command?.action === "reject" || /^(?:都不要|都不用|不换|不用换|先不换|不用听|不听|先不听|不想听|先别放|保持安静)(?:了|吧|音乐)?$/.test(phrase)) return "decline";
  if (pending.kind === "options") {
    const opts = pending.options || [];
    const option = phrase.replace(/^(?:好[啊呀的]?|那就|那|还是|我想|我要|我先|想|就|先|要)/, "").replace(/(?:吧|啊)$/, "");
    if (/^第[一1](?:个|项)$/.test(option) && opts[0]) return opts[0].value;
    if (/^第[二2](?:个|项)$/.test(option) && opts[1]) return opts[1].value;
    const byLabel = opts.find(o => o.label && (option.includes(o.label) || o.label.includes(option)) && option.length >= 2);
    if (byLabel) return byLabel.value;
    if (opts.some(o => o.value === "music") && /^(?:听(?:点|首|一首)?(?:欢快|热闹|轻松|安静|舒缓)?(?:的)?(?:音乐|歌|歌曲)?|放|来一首|来点(?:热闹|欢快|轻松)的)$/.test(option)) return "music";
    if (opts.some(o => o.value === "activity") && /^(?:(?:去|找|看看).{0,12}(?:地方|场所|活动|好玩|逛逛))$/.test(option)) return "activity";
    if (opts.some(o => o.value === "restaurant") && /(?:吃|餐厅|饭店|热汤|热饮|吃的)/.test(option)) return "restaurant";
    if (opts.some(o => o.value === "vehicle_control") && /(?:空调|温度|调高|调低|暖一点|凉一点|音量)/.test(option)) return "vehicle_control";
    if (opts.some(o => o.value === "reroute") && /(?:绕|换条路|改道|备选路线)/.test(option)) return "reroute";
    if (opts.some(o => o.value === "traffic") && /(?:路况|堵不堵|查堵)/.test(option)) return "traffic";
    if (/^(?:都行|都可以|都想|随便)$/.test(phrase)) return opts[0]?.value || "accept";
  }
  if (/^(?:是|是的|对|对的|没错|好|好啊|好呀|好的|好吧|行|可以|可以啊|确认|就按这个)$/.test(phrase)) return "accept";
  if (pending.kind === "offer") {
    if (pending.service === "reroute" && /^(?:换|换吧|换一条|换条路|查一下|看看|查备选路线|试试绕行)$/.test(phrase)) return "accept";
  }
  if (pending.kind === "reference") {
    if (pending.reference === "current_navigation" && /^(?:当前路线|当前导航|是当前路线|就是前方)$/.test(phrase)) return "accept";
    if (pending.reference === "nearby" && /^(?:就找附近|附近就行|当前位置附近|就查附近)$/.test(phrase)) return "accept";
  }
  if (pending.kind === "feature" && /^(?:就按这个|按这个筛选)$/.test(phrase)) return "accept";
  return null;
}

async function handleVoice(original, info = {}) {
  const explicitVoice = info.explicit === true || s.explicitVoiceActive;
  if ((!enabled("help") && !explicitVoice) || s.vehicle === "unknown") return;
  const snapshot = info.context;
  if (snapshot && (snapshot.session !== s || snapshot.helpRevision !== s.purposeRevision.help)) return;
  let text = data.normalizeVoice(original.trim());
  const transcript = text;
  const nameCall = data.assistant.callPrefix.exec(text);
  if (nameCall) text = text.slice(nameCall[0].length).replace(/^[\s\p{P}]+/u, "");
  if (s.cabinTopic && !s.cabinTopic.offered) text = text.replace(/((?:那)?(?:我们|咱们))去老吃(?=[，。！？,.!?]|$)/, "$1去哪吃");
  if (s.advice?.item.dialogue && s.advice.delivered && !s.advice.outcome) {
    text = text.replace(/^(到航|导杭|倒航|道行)(?=(?:到|去)(?:这家|那家|那里))/, "导航");
  }
  let phrase = text.replace(/[\s，。！？、,.!?：:]/g, "").replace(/^(?:你好车机|你好助手|你好)/, "");
  const activeMusicChoice = s.advice?.tool.type === "music" && s.advice.tool.status === "ok" && !s.advice.outcome && !s.advice.pending;
  if (activeMusicChoice && /^(?:好[的啊吧呀行]?|嗯|可以)?(?:播放|[放方播])[爸罢吧]$/.test(phrase)) {
    const fix = new Map([["方", "放"], ["爸", "吧"], ["罢", "吧"]]);
    text = text.replace(/([方放播])([爸罢吧])([\s，。！？、,.!?：:]*)$/, (_, action, ending, punctuation) =>
      (fix.get(action) || action) + (fix.get(ending) || ending) + punctuation);
    phrase = phrase.replace(/([方放播])([爸罢吧])$/, (_, action, ending) => (fix.get(action) || action) + (fix.get(ending) || ending));
  }
  if (s.explicitVoiceActive) stopExplicitVoice();
  s.livePartial = "";
  s.liveSpeech = nameCall ? transcript : text;
  clearTimeout(captionTimer);
  captionTimer = setTimeout(() => { s.liveSpeech = ""; refreshTranscript(); }, 3800);
  refreshTranscript();
  if (info.confidence != null && info.confidence < data.timing.voiceConfidence) {
    event("intent_decision", { purpose: "help", payload: { allowed: false, reason_code: "low_asr_confidence" } });
    return;
  }
  const festivalAction = s.modal === "festival" && (!snapshot || snapshot.modal === "festival") &&
    parked() && audioSafe() && festivalVoiceAction(phrase);
  const questionWasDelivered = snapshot?.clarification === s.featureClarification && snapshot?.clarificationDelivered;
  const validQuestionInterruption = info.interrupted && questionWasDelivered && s.featureClarification?.topic;
  const canInterruptPlayback = info.interrupted || !speechOutput;
  const namedFollowup = Date.now() < s.nameAttentionUntil &&
    (!snapshot || snapshot.nameAttentionUntil === s.nameAttentionUntil);
  const validNamedInterruption = info.interrupted && (nameCall || namedFollowup);
  const festivalAdvice = s.advice?.item.entry === "festival" && s.advice.search && !s.advice.outcome &&
    snapshot?.advice === s.advice && snapshot.revision === s.advice.revision && snapshot.navTask === s.navTask;
  const validFestivalInterruption = canInterruptPlayback && (festivalAction || (festivalAdvice &&
    (CabinDialogue.directedConfirm(phrase) || spokenSearchChoice(phrase, s.advice.search.candidates))));
  const culture = cultureEntry(text);
  const validCultureInterruption = culture && canInterruptPlayback;
  const albumRedrawPending = s.page === "album" && Boolean(s.albumRedraw && ["confirm", "preview", "generating"].includes(s.albumRedraw.status));
  const validAlbumInterruption = info.interrupted && albumRedrawPending;
  if (info.overlappedPlayback && !validQuestionInterruption && !validFestivalInterruption &&
      !validNamedInterruption && !validCultureInterruption && !validAlbumInterruption) return;
  if (snapshot?.modal === "festival" && s.modal !== "festival") return;
  if ((nameCall || namedFollowup) && (!audioSafe() || document.hidden)) return;
  if (nameCall || namedFollowup) s.nameAttentionUntil = 0;
  if (nameCall && /^(?:你好|在吗|你在吗|在不在|你在不在|听得到吗|能听到吗)?$/.test(phrase)) {
    if (enabled("help")) s.nameAttentionUntil = Date.now() + data.assistant.followupMs;
    setToast(data.assistant.acknowledgement);
    say(data.assistant.acknowledgement);
    return;
  }
  if (s.page === "album" && await handleAlbumVoice(text, phrase)) return;
  if (festivalAction) {
    if (festivalAction.control === "close") dismissGreeting();
    else if (festivalAction.control === "replay") say(data.festival.welcomeMessage);
    else if (festivalAction.control === "companion") s.companionDismissed = true;
    else await activateFestivalShortcut(festivalAction.shortcut, text);
    render();
    return;
  }
  if (culture) {
    if (!audioSafe() || document.hidden) return;
    if (!enabled("help") || s.featureClarification || (s.advice && !s.advice.outcome)) {
      say(culture.reply);
      setToast(culture.reply);
    } else {
      collectCabinTurn(text, { ...info, addressed: true, overlappedPlayback: false });
    }
    return;
  }
  const activeAdvice = s.advice;
  const addressed = Boolean(nameCall) || namedFollowup || info.addressed === true || explicitVoice ||
    /^(?:你好(?:车机|助手)?|车内助手|车机|助手|请|帮我|给我|你觉得|能(?:不能)?帮我|可以帮我)|(?:明天|后天|下周)(?:请|帮我|给我)/.test(text);
  const command = data.voiceCommands.find(item => item.pattern.test(phrase));
  const directedService = addressed || /^(?:推荐|搜|找一家|找一首|导航(?:到|去)|播放|查一下|查下|查询|切换)/.test(text);
  const isTagSearch = data.catalog.restaurantRequest(text);
  const restaurantContext = command?.caseId === "restaurant" || isTagSearch ||
    activeAdvice?.search?.catalogQuery.category === "restaurant" || s.cabinTopic?.turns.some(turn => turn.cues.food);
  const cabinCues = CabinDialogue.cues(text);
  if (s.featureClarification?.topic) {
    const pending = s.featureClarification;
    const answer = dialogueQuestionAnswer(pending, phrase, command);
    if (answer) {
      if (!pending.delivered || (snapshot && !questionWasDelivered)) return;
      await resolveFeatureClarification(answer !== "decline", answer === "decline" ? "" : text, answer);
      return;
    }
    if (info.overlappedPlayback) return;
    if (cabinCues.excluded) { await resolveFeatureClarification(false); return; }
    // A new topic or distinct request supersedes the pending question.
    clearCabinDialogue();
    stopVoice();
    render();
  }
  if (addressed && !cabinCues.nonCurrent && CabinDialogue.unsupported(text)) {
    clearCabinDialogue();
    s.activeScene = "boundary";
    if (enabled("help")) collectCabinTurn(text, { ...info, addressed });
    else {
      const kind = CabinDialogue.unsupported(text);
      const message = kind === "hardware"
        ? "不好意思，车窗和座椅暂时还不能语音控制哦。空调温度和媒体音量我可以随时帮您调。"
        : "不好意思，这项暂时还超出我的服务范围。路线、餐厅、活动、音乐或者调温度音量，我都可以帮您处理哦。";
      if (parked()) setToast(message);
      say(message);
    }
    return;
  }
  if (addressed && !cabinCues.nonCurrent && !info.overlappedPlayback) {
    const directControl = CabinDialogue.vehicleControl(phrase);
    if (directControl) {
      clearCabinDialogue();
      const outcome = applyVehicleControl(directControl);
      setToast(outcome.message);
      say(outcome.message);
      render();
      return;
    }
  }
  if (["music", "activity"].includes(command?.caseId) &&
      (cabinCues.excluded || /不想听|不想去|不要推荐|别推荐|不用推荐|不想玩|不想放/.test(phrase))) return;
  if (restaurantContext && cabinCues.nonCurrent) {
    if (info.overlappedPlayback) return;
    s.featureClarification = null;
    clearCabinDialogue();
    if (!directedService && activeAdvice?.item.dialogue && !activeAdvice.outcome) closeAdvice("cancel");
    event("intent_decision", { purpose: "help", payload: { allowed: false, reason_code: "restaurant_time_not_current" } });
    if (directedService && audioSafe()) {
      const message = "目前可以查现在能去的餐厅。";
      setToast(message); say(message);
    }
    render();
    return;
  }
  if (s.featureClarification) {
    if (/^(?:是|是的|对|没错|就按这个|按这个筛选)$/.test(phrase)) {
      await resolveFeatureClarification(true);
      return;
    }
    if (command?.action === "reject") {
      await resolveFeatureClarification(false);
      return;
    }
    if (directedService) { clearCabinDialogue(); s.featureClarification = null; }
    else return;
  }
  if (restaurantContext && audioSafe() && (directedService ||
      (activeAdvice?.search?.catalogQuery.category === "restaurant" && !activeAdvice.outcome))) {
    const hint = data.catalog.featureSpeechCandidate(text);
    if (hint) { askRestaurantFeature(hint, explicitVoice); return; }
  }
  if (s.cabinTopic && !directedService && !info.overlappedPlayback && cabinCues.excluded &&
      collectCabinTurn(text, info)) { render(); return; }
  if (activeAdvice?.search && !activeAdvice.outcome) {
    const isMusic = activeAdvice.search.type === "music";
    const play = /^(?:好[的啊吧呀行]?|嗯|可以|行|那|就)?(?:放吧|播放吧|播吧|确认播放|开始播放|播放所选音乐)$/.test(phrase);
    const navigate = CabinDialogue.directedConfirm(phrase);
    if (isMusic ? play : navigate) {
      if (!audioSafe() || s.modal) return;
      await confirmService(false, snapshot);
      return;
    }
    if (play || navigate || command?.action === "confirm") return;
  } else if (CabinDialogue.directedConfirm(phrase) && !activeAdvice && !directedService) {
    return;
  }
  if (!audioSafe()) {
    if (s.priority === "navigation" && !directedService && enabled("help") && !info.overlappedPlayback) {
      collectCabinTurn(text, info);
    }
    return;
  }
  const resultChoice = activeAdvice?.search && !activeAdvice.outcome && spokenSearchChoice(phrase, activeAdvice.search.candidates);
  if (resultChoice) {
    if (resultChoice.target) selectSearchResult(resultChoice.target, snapshot);
    else {
      setToast("没有第 " + resultChoice.number + " 项。");
      if (!parked()) say("没有这个序号。");
    }
    render();
    return;
  }
  const catalog = activeAdvice?.search?.catalogQuery || activeAdvice?.tool.catalogQuery;
  const namedCategory = (s.serviceProvider === "sample" ? data.catalog.detectCategory(phrase) : null)
    || (isTagSearch ? "restaurant" : null);
  const spokenCategory = namedCategory || (data.catalog?.categories.includes(command?.caseId) ? command.caseId : null);
  const canRefine = catalog && (!s.advice.outcome || (catalog.category === "music" && s.advice.outcome === "adopted"));
  if (canRefine && (!spokenCategory || spokenCategory === catalog.category) && data.catalog.isRefinement(catalog.category, phrase)) {
    if (!snapshot || (snapshot.advice === s.advice && snapshot.revision === s.advice.revision && snapshot.navTask === s.navTask)) {
      await changeTarget(phrase.startsWith("换") ? "change" : "refine", phrase);
    }
    render();
    return;
  }
  const indirectOffer = CabinDialogue.invitation(cabinCues) &&
    !/^(?:帮我|给我|请|能(?:不能)?帮我)?(?:查|查询|推荐|搜|播放|切换|换|导航)/.test(phrase);
  if (addressed && enabled("help") && (!command || (indirectOffer && command.action === "service")) &&
      (!namedCategory || indirectOffer)) {
    collectCabinTurn(text, { ...info, addressed });
    return;
  }
  if (!directedService && (!command || command.action === "service" ||
      (command.action === "confirm" && !activeAdvice && cabinCues.agree))) {
    if (enabled("help")) collectCabinTurn(text, info);
    return;
  }
  if (directedService) clearCabinDialogue();
  const match = command || (namedCategory && { action: "service", caseId: namedCategory });
  if (!match) { refreshDevices(); return; }
  switch (match.action) {
    case "interrupt": stopVoice(); break;
    case "photo": await takeLivePhoto(true); break;
    case "save": saveAlbum(); break;
    case "album": openAlbum(acceptance ? "preview" : "gallery"); break;
    case "home": dismissGreeting(); s.page = "home"; break;
    case "festival":
      if (s.modal === "festival") say(data.festival.welcomeMessage);
      else if (acceptance && parked() && s.greeted) { s.page = "home"; s.modal = "festival"; }
      else setToast(s.greeted ? "本次节日祝福已收起。" : "当前没有可用的节日祝福。");
      break;
    case "pauseMusic":
      player.pause();
      event("music_player_stopped", { payload: { source: s.track?.provider || "sample" } });
      break;
    case "resumeMusic":
      if (s.track) await player.play().catch(() => setToast("播放器无法继续播放"));
      break;
    case "stopListening": updatePurpose("help", "paused"); break;
    case "stopCamera": updatePurpose("album", "paused"); break;
    case "reject":
      if (snapshot && (snapshot.advice !== s.advice || snapshot.revision !== s.advice?.revision ||
          (s.advice?.item.dialogue && !snapshot.delivered))) break;
      if (s.modal === "festival") dismissGreeting();
      else closeAdvice("reject");
      break;
    case "change":
      if (!snapshot || (snapshot.advice === s.advice && snapshot.revision === s.advice?.revision && snapshot.navTask === s.navTask)) await changeTarget();
      break;
    case "confirm":
      if (s.advice?.item.dialogue && !s.advice.search) {
        const type = s.advice.tool.type;
        const valid = type === "reroute" ? /^(?:就)?走这条(?:吧)?$/.test(phrase)
          : type === "traffic" && /^(?:查吧|查询路况|查一下)$/.test(phrase);
        if (!valid) break;
      }
      if (!s.advice?.search && (phrase === "就这个" || phrase === "就那个" ||
          (s.advice?.revision > 1 && (!snapshot || !/开始导航|这条新路线|放吧|播放吧/.test(phrase))))) {
        setToast("请确认当前候选，或明确说「开始导航」。");
      } else await confirmService(false, snapshot);
      break;
    case "service": {
      if (s.advice?.tool.status === "ambiguous" && s.advice.tool.choices?.includes(match.caseId)) {
        await changeTarget(match.caseId);
        break;
      }
      const example = data.cases.find(item => item.id === match.caseId);
      if (example) {
        s.modal = "";
        const pastChatter = /昨天|以前|上次|去年|刚才那条/.test(text) && !directedService;
        const ambiguousRoad = match.caseId === "reroute" && /那段|那条/.test(text) && !directedService;
        if (ambiguousRoad) { setToast("要查当前路线，还是另一段路？"); return; }
        await simulateSpeech({ ...example, text, intent: pastChatter ? "chit_chat" : directedService ? "explicit" : "implicit", origin: info.origin || "voice" });
      }
      break;
    }
  }
  render();
}

function refreshTranscript() {
  const target = document.getElementById("cockpit-transcript");
  if (!target) return;
  const listening = s.vehicle !== "unknown" && (s.liveListening || Boolean(s.livePartial));
  const pending = s.featureClarification?.prompt || (!s.advice?.outcome && s.advice && s.voiceCaption);
  // 浏览器拦截自动播报或播报结束时，仍保留欢迎字幕及可点按的助手入口。
  const greetingText = s.modal === "festival" ? data.festival.welcomeMessage : "";
  const text = (listening && (s.livePartial || "正在听…")) || speechOutput?.text || s.toast || s.liveSpeech || pending || greetingText;
  const state = listening ? "listening" : speechOutput && !speechOutput.pending ? "speaking" : text ? "active" : "idle";
  target.hidden = !text;
  target.querySelector("span").textContent = listening || (!speechOutput && !s.toast && s.liveSpeech) ? "乘员" : data.assistant.name;
  target.querySelector("b").textContent = text || "";
  target.parentElement.dataset.state = state;
}

function refreshDevices() {
  const micState = document.querySelector("#purpose-mic-state");
  const cameraState = document.querySelector("#purpose-camera-state");
  if (micState) micState.textContent = devices.status.mic;
  if (cameraState) cameraState.textContent = devices.status.camera;
  const festivalVoiceStatus = document.querySelector("#festival-voice-status");
  if (festivalVoiceStatus) {
    festivalVoiceStatus.textContent = !devices.speechAvailable ? "请用支持语音的演示链接"
      : devices.status.mic.startsWith("正在监听") ? "正在监听，可直接说"
      : devices.status.mic === "请允许浏览器访问" ? "请允许浏览器访问麦克风"
      : "点助手头像启用语音，可直接说出上面的问句";
  }
  const pipVideo = document.querySelector("#cabin-camera-preview");
  const pipLive = Boolean(enabled("album") && s.source === "live" && devices.cameraReady);
  if (pipVideo) {
    devices.mountPreview(pipVideo);
    pipVideo.hidden = !pipLive;
  }
  const pipEmpty = document.querySelector("#cabin-pip-empty");
  if (pipEmpty) {
    pipEmpty.hidden = pipLive;
    const textEl = pipEmpty.querySelector("p");
    if (textEl) {
      textEl.textContent = !enabled("album") ? "家庭相册取材已暂停"
        : s.source !== "live" ? "当前为预置素材模式"
        : devices.status.camera === "请允许浏览器访问" ? "请在浏览器允许摄像头权限"
        : devices.status.camera === "浏览器权限未开启" ? "浏览器未开启摄像头权限"
        : devices.status.camera === "未找到设备" ? "未检测到摄像头设备"
        : "正在连接车内摄像头…";
    }
  }
  const pipDot = document.querySelector("#cabin-pip-dot");
  if (pipDot) pipDot.classList.toggle("live", pipLive);
  const pipGesture = document.querySelector("#cabin-pip-gesture");
  if (pipGesture) {
    pipGesture.hidden = !pipLive;
    pipGesture.textContent = devices.gestureStatus === "识别剪刀手和点赞" ? "剪刀手 / 点赞可自动拍"
      : devices.gestureStatus || "车内画面已连接";
  }
  const pipShutter = document.querySelector("#cabin-pip-shutter");
  if (pipShutter) pipShutter.disabled = !pipLive || s.takingPhoto || s.vehicle === "unknown";
  refreshTranscript();
}

function demoTray() {
  return `<section class="demo-tray" aria-label="演示控制">
    <div class="demo-top"><div class="demo-name">${icon("tune")}<strong>演示控制</strong><span>模拟数据</span></div>
      <div class="segmented" role="group" aria-label="模拟驾驶状态">
        ${[["parked","驻车"],["driving","行车"],["return","回程驻车"]].map(([value,label]) => button(label, "vehicle", {value, cls:(value === "return" ? parked() && s.stage === "return" : s.vehicle === value && (value !== "parked" || s.stage !== "return")) ? "active" : ""})).join("")}
      </div>
      <div class="demo-tools">${button("模拟上车","reboard",{cls:"quiet"})}${button("会话日志","logs",{cls:"quiet",symbol:"log"})}${button("重置","reset",{cls:"quiet"})}</div>
    </div>
    <div class="demo-inputs">
      <label class="select-wrap"><span>车内对话</span><select id="demo-case" aria-label="选择车内对话">${data.cases.map(c => '<option value="' + e(c.id) + '"' + (c.id === s.selectedCase ? " selected" : "") + ">" + e(c.label) + "</option>").join("")}</select></label>
      ${button("模拟说出", "simulate", { cls:"primary", symbol:"mic" })}
      ${button("异常场景", "scenario-options", {cls:"quiet"})}
    </div>
    ${s.currentMoment ? `<div class="transcript"><span>${e(s.currentMoment.speaker || "示例输入")}</span><b>${e(s.currentMoment.text)}</b></div>` : ""}
    ${s.advice && !s.advice.outcome ? `<div class="signals"><span>建议后未接续</span>${button("模拟无响应", "ignore-advice", {cls:"quiet small"})}</div>` : ""}
    ${s.advice?.outcome === "pending" && s.vehicle === "driving" && s.advice.tool.provider !== "osrm" ? `<div class="signals"><span>模拟导航回执</span>${button("驶入共用路段", "road-signal", {value:"shared",cls:"quiet small"})}${button("驶入备选独有路段", "road-signal", {value:"distinct",cls:"quiet small"})}${button("路段证据缺失", "road-signal",{value:"unknown",cls:"quiet small"})}</div>` : ""}
  </section>`;
}

function modal(title, body) {
  return `<div class="scrim"><section class="sheet" role="dialog" aria-modal="true" aria-label="${e(title)}"><div class="sheet-head"><h2>${e(title)}</h2>${button("关闭","close-modal",{cls:"icon-button",symbol:"close",attrs:'aria-label="关闭"'})}</div>${body}</section></div>`;
}

const eventLabels = {
  trial_invite_shown: "节日邀请已送达", trial_invite_dismissed: "关闭节日邀请",
  purpose_intro_shown: "查看用途说明", purpose_decision: "用途选择", mode_state_changed: "用途状态变化",
  capture_window_opened: "开始相册取材", album_candidates_ready: "相册候选已生成", album_preview_shown: "已打开相册预览",
  album_candidate_action: "编辑相册", album_save_result: "相册保存结果", intent_decision: "判断介入时机",
  voice_barged_in: "乘员插话，停止播报", service_check_result: "查询服务", advice_shown: "服务建议已送达", advice_outcome: "乘员回应",
  route_execution_result: "改道执行结果", secondary_service_result: "服务执行结果",
};
const eventDetailLabels = {
  confirm: "确认", select_candidate: "选择搜索结果", request_detail: "查询详情", clarify: "补充信息", change: "改选",
  reject: "拒绝", cancel: "关闭", no_response: "无响应",
  replace: "更换照片", "remove-frame": "删除照片", "edit-caption": "编辑配文", "remove-caption": "删除配文",
  unknown_vehicle: "车况未知", purpose_stopped: "用途已停止", superseded: "建议已被替换",
  task_replaced: "任务已被替换", playback_started: "音乐已开始播放", valid_traffic_delivered: "已收到有效路况",
  matched_poi_navigation_started: "已启动目标地点导航", alternate_activated: "备选路线已激活",
  tool_unavailable: "服务暂不可用", closed_without_matching: "关闭时缺少路段证据",
  missing_road_match: "缺少路段匹配结果", shared_segment: "驶入共用路段", distinct_segment_entered: "驶入备选路线独有路段",
  ok: "查询成功", ambiguous: "目标待澄清", stale: "数据已过期", no_result: "没有查询结果", failed: "失败", succeeded: "成功",
};
function eventRow(entry) {
  const detail = entry.payload || {};
  const adviceNumber = entry.advice_id?.replace(/^advice-/, "");
  const notes = [
    adviceNumber && "建议 " + adviceNumber,
    data.serviceLabels[entry.metric_service_type || detail.service_type],
    purposeLabels[entry.purpose],
    outputs[detail.outcome],
    eventDetailLabels[detail.action],
    eventDetailLabels[detail.signal],
    detail.reason,
    stateLabels[detail.processing_state || detail.decision] || eventDetailLabels[detail.decision],
    eventDetailLabels[detail.storage_state || detail.query_state],
    stageNames[detail.stage],
  ].filter(Boolean);
  return `<p><strong>${e(eventLabels[entry.event_name] || "会话事件")}</strong><span>${e(notes.join(" · "))}</span></p>`;
}

function activeModal() {
  if (s.modal === "tools" && testTools) return modal("验收工具", demoTray());
  if (s.modal === "apps") return modal("应用中心", `<div class="app-shortcuts">
    ${button("找餐厅", "start-search", { value:"restaurant", cls:"quiet", symbol:"place" })}
    ${button("找活动", "start-search", { value:"activity", cls:"quiet", symbol:"place" })}
    ${button("家庭相册", "page", { value:"album", cls:"quiet", symbol:"album" })}
    ${button("音乐", "start-search", { value:"music", cls:"quiet", symbol:"music" })}
  </div>`);
  if (s.modal === "startup-audio") return modal("媒体音量", `<div class="volume-sheet">
    <div class="volume-stepper" aria-label="当前媒体音量">
      ${button("音量－", "volume", { value:"-5", cls:"quiet" })}<strong>${s.mediaVolume}%</strong>
      ${button("音量＋", "volume", { value:"5", cls:"quiet" })}
    </div>
    ${button(s.sound ? "关闭助手播报" : "开启助手播报", "audio", { cls:"quiet", symbol:s.sound ? "speaker" : "mute" })}
  </div>`);
  if (s.modal === "permissions") {
    return modal("用途与权限", `<p class="sheet-copy">驻车和行车时均可运行。可随时暂停或撤回。</p>
     ${cloudControls()}
     ${Object.entries(purposeLabels).map(([key,label]) => {
       const current = s.purpose[key], on = current === "on";
       return `<div class="permission-row"><span class="round-icon ${key === "album" ? "violet" : ""}">${icon(key === "album" ? "album" : "mic")}</span><div><h3>${label}</h3><p>${key === "album" ? (acceptance ? "音视频用于挑选行程高光，回程驻车后预览。" : "相机授权后，拍下的照片会直接出现在家庭相册中。") : "音频用于判断是否需要路况、导航或音乐帮助。"}</p><small id="purpose-${key === "album" ? "camera" : "mic"}-state"></small></div><div class="permission-actions">${button(on ? "暂停" : current === "paused" ? "恢复" : "开启", "purpose-change", {value:key + ":" + (on ? "paused" : "on"), cls:on ? "quiet" : "primary"})}${["on","paused"].includes(current) ? button("撤回","purpose-change",{value:key + ":revoked",cls:"quiet"}) : ""}</div></div>`;
     }).join("")}
     <p class="footnote">${acceptance ? "验收模式默认关闭两项用途。" : "默认开启两项演示用途。"}首次使用真实设备时需在浏览器允许访问。</p>
     <div class="actions">${button("重新连接语音与相机", "connect-live", {cls:"quiet"})}
     ${songkranServices.available && !acceptance ? button(s.serviceProvider === "live" ? "使用模拟数据" : "使用在线服务", "change-provider", { value:s.serviceProvider === "live" ? "sample" : "live", cls:"quiet" }) : ""}</div>
     <div class="sheet-footer">${Object.values(s.purpose).includes("on") ? button("完成","close-modal",{cls:"primary"}) : button("暂不开启","skip-permissions",{cls:"quiet"})}</div>`);
  }
  if (s.modal === "options") {
    return modal("异常场景与样本设置", `<div class="setting-list">
      <label>服务来源<select id="demo-service-provider"><option value="live" ${s.serviceProvider === "live" ? "selected" : ""} ${songkranServices.available ? "" : "disabled"}>在线第三方</option><option value="sample" ${s.serviceProvider === "sample" ? "selected" : ""}>预置服务</option></select></label>
      <label>服务网络<select id="demo-network"><option value="online" ${s.network ? "selected":""}>在线</option><option value="offline" ${s.network ? "":"selected"}>离线</option></select></label>
      <label>播报优先级<select id="demo-priority"><option value="free" ${s.priority === "free" ? "selected":""}>可播报</option><option value="navigation" ${s.priority === "navigation" ? "selected":""}>导航播报占用</option><option value="alert" ${s.priority === "alert" ? "selected":""}>驾驶告警</option></select></label>
      <label>相册来源<select id="demo-source"><option value="live" ${s.source === "live" ? "selected" : ""}>真实摄像头</option><option value="sample" ${s.source === "sample" ? "selected" : ""}>预置素材</option></select></label>
      <label>预置样本<select id="demo-profile" ${s.source === "live" || s.albumEverOpened ? "disabled":""}>${[["full","完整相册"],["sparse","素材不足"],["empty","零候选"]].map(([key,label])=>'<option value="'+key+'"'+(s.profile===key?' selected':'')+'>'+label+'</option>').join("")}</select></label>
      ${s.albumEverOpened ? '<small>切换来源会清空本次候选。已保存的相册继续可用。</small>' : ""}
    </div>
    <p class="footnote">模拟语音管理已授权用途</p>
    <div class="actions">${Object.entries(purposeLabels).filter(([key]) => ["on","paused"].includes(s.purpose[key])).map(([key,label]) =>
      button((enabled(key) ? "暂停" : "恢复") + label,"purpose-change",{value:key + ":" + (enabled(key) ? "paused" : "on"),cls:"quiet"}) +
      button("撤回" + label,"purpose-change",{value:key + ":revoked",cls:"quiet"}) +
      (enabled(key) ? button("结束" + label,"purpose-change",{value:key + ":ended",cls:"quiet"}) : "")
    ).join("")}</div>
    <div class="actions sheet-footer">
      ${button("车况未知","vehicle",{value:"unknown",cls:"quiet"})}
      ${button(s.failSave ? "已安排保存失败" : "下次保存失败","fail-save",{cls:"quiet"})}
      ${button("模拟再次上车","reboard",{cls:"quiet"})}
    </div>`);
  }
  if (s.modal === "logs") {
    const m = metric();
    const format = (num,denom) => denom ? num + " / " + denom : "—";
    const recent = [...s.events].reverse().filter(i => s.logFilter !== "services" || i.advice_id).slice(0,30);
    return modal("本次演示日志", `<div class="metrics">
      <div><span>二次服务实际采纳</span><strong>${format(m.adopted,m.delivered)}</strong><small>采纳建议 / 已送达建议</small></div>
      <div><span>自动成片保存</span><strong>${format(m.albumSaved,m.albumBase)}</strong><small>成功保存 / 进入授权窗口</small></div>
    </div><p class="footnote">模拟样本，仅用于核对埋点口径。</p>
    <div class="actions">${button("全部事件","filter-logs",{value:"all",cls:s.logFilter === "all" ? "active" : "quiet"})}${button("仅建议事件","filter-logs",{value:"services",cls:s.logFilter === "services" ? "active" : "quiet"})}</div>
    <div class="event-log">${recent.map(eventRow).join("") || '<p>本次暂无事件</p>'}</div>`);
  }
  if (s.modal === "delete") return modal("删除已保存相册？", `<p class="sheet-copy">删除后，车机相册将移除此成品。</p><div class="actions sheet-footer">${button("返回","close-modal",{cls:"quiet"})}${button("确认删除","delete-album",{cls:"danger"})}</div>`);
  return "";
}

function cabinCameraPip(choosing) {
  if (choosing || (s.modal && s.modal !== "festival") || s.vehicle === "unknown") return "";
  const liveReady = Boolean(enabled("album") && s.source === "live" && devices.cameraReady);
  const count = s.liveFrames.size;
  const open = s.cameraPipOpen && s.page !== "album";
  if (!open) {
    return `<div class="cabin-camera-pip collapsed" aria-label="车内拍照悬浮入口">
      <button type="button" class="cabin-pip-pill" data-action="toggle-camera-pip" aria-label="展开车内实时画面">
        <span id="cabin-pip-dot" class="pip-dot${liveReady ? " live" : ""}"></span>
        ${icon("camera")}<span>车内拍照${count ? ` · ${count}` : ""}</span>
      </button>
    </div>`;
  }
  const emptyAction = !enabled("album")
    ? button("开启相册", "purpose-change", { value: "album:on", cls: "primary small" })
    : s.source !== "live"
      ? ""
      : button("连接相机", "connect-live", { cls: "quiet small" });
  const albumBtn = !acceptance || canBrowseAlbum()
    ? button(count ? `相册 (${count})` : "相册", "open-album-editor", { cls: "quiet small", symbol: "album" })
    : "";
  return `<aside class="cabin-camera-pip" aria-label="车内实时拍照悬浮窗">
    <div class="cabin-pip-head">
      <div class="cabin-pip-title">
        <span id="cabin-pip-dot" class="pip-dot${liveReady ? " live" : ""}"></span>
        <strong>车内实时画面</strong>
      </div>
      <button type="button" class="cabin-pip-close" data-action="toggle-camera-pip" aria-label="收起车内画面" title="收起">${icon("minimize")}</button>
    </div>
    <div class="cabin-pip-stage">
      <video id="cabin-camera-preview" class="cabin-pip-video" muted autoplay playsinline${liveReady ? "" : " hidden"}></video>
      <div id="cabin-pip-empty" class="cabin-pip-empty"${liveReady ? " hidden" : ""}>
        ${icon("camera")}
        <p></p>
        ${emptyAction}
      </div>
      <span id="cabin-pip-gesture" class="cabin-pip-badge"${liveReady ? "" : " hidden"}></span>
      <div class="cabin-pip-flash${s.photoFlash ? " active" : ""}" aria-hidden="true"></div>
    </div>
    <div class="cabin-pip-actions">
      <button type="button" id="cabin-pip-shutter" class="button primary cabin-shutter-btn" data-action="cabin-photo"${!liveReady || s.takingPhoto ? " disabled" : ""}>
        ${icon("camera")}<span>${s.takingPhoto ? "拍照中…" : "拍一张"}</span>
      </button>
      ${albumBtn}
    </div>
  </aside>`;
}

function photoCapturedToast(choosing) {
  if (!s.photoToast) return "";
  const t = s.photoToast;
  const pipExpanded = s.cameraPipOpen && s.page !== "album" && !choosing && !(s.modal && s.modal !== "festival") && s.vehicle !== "unknown";
  return `<aside class="photo-captured-toast${pipExpanded ? " below-pip" : ""}" role="status" aria-live="polite" aria-label="拍照成功提示">
    <img class="photo-toast-thumb" src="${e(t.src)}" alt="刚刚拍下的照片">
    <div class="photo-toast-body">
      <strong><span class="photo-toast-check">${icon("check")}</span>${e(t.title)}</strong>
      <p>${e(t.subtitle)}</p>
    </div>
    <div class="photo-toast-actions">
      ${t.canView ? `<button type="button" class="button primary photo-toast-view" data-action="view-captured-photo" data-value="${e(t.id)}">查看</button>` : ""}
      <button type="button" class="photo-toast-close" data-action="dismiss-photo-toast" aria-label="关闭拍照提示">${icon("close")}</button>
    </div>
  </aside>`;
}

function render() {
  const festival = s.modal === "festival";
  const firstFestival = festival && !app.querySelector(".festival-card");
  const service = serviceLayer();
  const serviceDialog = service && parked();
  const firstService = serviceDialog && !app.querySelector(".service-dialog");
  const pageClass = s.page === "album" ? "album-view" : s.page === "service" ? "nav-view" : "home-view";
  const lock = s.modal || serviceDialog ? "inert" : "";
  const parkedHome = s.page === "home" && parked();
  const page = parkedHome ? "" : s.page === "home" ? homePage() : s.page === "service" ? navigationPage() : albumPage();
  const choosing = Boolean(serviceDialog && !s.featureClarification && s.advice?.search && !s.advice.outcome);
  const listOffset = choosing && app.querySelector(".search-result-list")?.scrollTop;
  startup.present({ visible: parkedHome, blocked: Boolean(lock), festival, choosing, temperature: s.cabinTemp,
    trackName: s.track?.name, trackCover: s.track?.image || s.track?.cover || "", paused: player.paused });
  app.innerHTML = `<main class="cockpit state-${e(s.vehicle)}${parkedHome ? " startup-shell" : s.page === "service" ? " navigation-shell" : ""}">
    ${parkedHome ? "" : topBar()}
    <div class="assistant" id="assistant" data-state="idle">
      <button class="assistant-avatar" type="button" data-action="assistant-input" aria-label="和 ${e(data.assistant.name)} 说话" title="和 ${e(data.assistant.name)} 说话"><span></span></button>
      <p id="cockpit-transcript" class="cockpit-transcript" hidden><span></span><b></b></p>
    </div>
    <div class="cockpit-stage">
      ${parkedHome ? "" : `<div class="cockpit-view ${pageClass}" ${lock}>${page}
        ${s.page === "home" || (s.page === "service" && s.track) ? playerCard() : ""}
      </div>`}
      ${service}${festival ? festivalPopup() : ""}${cabinCameraPip(choosing)}${photoCapturedToast(choosing)}${activeModal()}
    </div>
    ${parkedHome ? "" : `<div class="dock-shell" ${lock}>${cockpitDock()}</div>`}
  </main>`;
  const scene = document.querySelector("#cockpit-scene");
  if (scene) paintCockpitScene(scene, s.vehicle === "driving", data.cockpit.vehicles);
  const junction = app.querySelector("#scene-canvas");
  if (junction) paintNavigationScene(junction, navigationInfo().guidance?.turn);
  if (firstFestival) app.querySelector(".festival-stack")?.focus({ preventScroll: true });
  if (choosing) {
    if (firstService) app.querySelector(".service-modal")?.focus({ preventScroll: true });
    const list = app.querySelector(".search-result-list");
    if (list && listOffset) list.scrollTop = listOffset;
    list?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: "nearest" });
  } else if (firstService) app.querySelector(".service-header button")?.focus({ preventScroll: true });
  drawMap();
  if (s.page==="album") {
    fitAlbumPhoto();
    app.querySelector(".thumb-item.active")?.scrollIntoView({block:"nearest"});
  }
  refreshDevices();
  if (s.featureClarification?.topic && service && parked()) s.featureClarification.delivered = true;
  if (s.advice?.origin === "proactive" && service && parked() && !s.featureClarification) markDialogueDelivered(s.advice, "ui");
}

async function startSearch(category, text) {
  if (!parked() || !(category in data.searchLabels)) return;
  s.featureClarification = null;
  await simulateSpeech({ service: category, text: text || data.catalog.defaultQueries[category], intent: "explicit" });
}

function cloudControls() {
  const state = s.cloudState;
  const notices = {
    checking: "正在检查本机配置…",
    file: "请使用支持语音的演示链接或本机真实设备入口。",
    access: "当前链接的语音权限已失效，请使用有效的 EVA 语音链接。",
    missing: devices.remoteVoice ? "云端服务尚未配置 MiniMax。" :
      "双击「配置云端语音.command」填入 MiniMax 中国站密钥，再检查配置。",
    error: devices.remoteVoice ? "语音服务暂不可用，可以重新检查配置。" :
      "本机服务不可用或版本过旧，请重新启动真实设备演示。",
    ready: enabled("help") ? (s.cloudSpeech ? "当前使用 MiniMax 转写语音、判断隐式服务需求并生成中文女声回复。可随时停止。" :
      "开启后，MiniMax 将转写语音、判断餐厅需求并生成语音回复。请先征得同乘人同意。") :
      "主动帮助未开启。仅将下一句语音发送至 MiniMax 转写，不发送闲聊文字。请先征得同乘人同意。",
  };
  const action = s.cloudSpeech ? button("停止云端处理", "cloud-stop", {cls:"quiet"})
    : state === "ready" ? button(enabled("help") ?
      (acceptance ? "同意云端处理" : "启用云端语音") : "同意单次转写", "cloud-start", {cls:"primary"})
    : ["missing","error"].includes(state) ? button("检查配置", "cloud-check", {cls:"quiet"}) : "";
  return `<div class="permission-row"><span class="round-icon">${icon("mic")}</span><div><h3>MiniMax 语音与闲聊</h3><p>${e(notices[state])}</p></div>${action}</div>`;
}

async function checkSpeechConfig() {
  const session = s;
  let state = "file";
  if (devices.speechAvailable) {
    try {
      const timeoutMs = devices.remoteVoice ? 8000 : 3500;
      const response = await devices.voiceFetch("/device/health", {cache:"no-store",signal:AbortSignal.timeout(timeoutMs)});
      const health = await response.json();
      state = response.status === 403 && devices.remoteVoice ? "access"
        : !response.ok || health.speech_mode !== "asr-1.0" || health.tts_mode !== "speech-2.8-turbo" ? "error"
        : health.speech_configured ? "ready" : "missing";
    } catch { state = "error"; }
  }
  if (s !== session) return;
  s.cloudState = state;
  if (state === "ready" && s.autoStartCloudSpeech && enabled("help") && !s.cloudSpeech) {
    s.cloudSpeech = true;
    syncDevices();
    void devices.unlock();
  }
  if (s.modal === "permissions") render();
}

function startVoiceInput() {
  if (!audioSafe()) return;
  if (!s.cloudSpeech) {
    if (parked()) void runAction("open-permissions");
    else setToast("请驻车后在设置中同意云端处理");
    return;
  }
  if (!enabled("help")) {
    s.explicitVoiceActive = true;
    clearTimeout(s.explicitVoiceTimer);
    s.explicitVoiceTimer = setTimeout(() => { stopExplicitVoice(); refreshDevices(); }, 22000);
  }
  syncDevices(true);
  void devices.unlock();
  setToast("请说话");
}

function setServiceProvider(provider) {
  if (provider === s.serviceProvider || (provider !== "sample" && (provider !== "live" || !songkranServices.available))) return;
  closeAdvice("provider_changed");
  clearCabinDialogue();
  s.featureClarification = null;
  s.serviceProvider = provider;
  s.requestSequence++;
}

async function runAction(action, value, keyboard = false) {
  if (!["connect-live", "assistant-input"].includes(action)) void devices.unlock();
  switch (action) {
    case "cloud-check":
      await checkSpeechConfig();
      return;
    case "cloud-start":
      if (!parked() || s.modal !== "permissions" || s.cloudState !== "ready") return;
      clearCabinDialogue();
      if (!acceptance && enabled("help")) s.autoStartCloudSpeech = true;
      s.cloudSpeech = true;
      s.modal = "";
      startVoiceInput();
      break;
    case "cloud-stop":
      s.autoStartCloudSpeech = false;
      s.cloudSpeech = false;
      stopVoice();
      s.requestSequence++;
      s.featureClarification = null;
      clearCabinDialogue();
      stopExplicitVoice();
      s.liveSpeech = "";
      break;
    case "connect-live":
      syncDevices(true);
      void devices.unlock();
      void checkSpeechConfig();
      return;
    case "toggle-camera-pip":
      s.cameraPipOpen = !s.cameraPipOpen;
      if (s.cameraPipOpen && enabled("album") && s.source === "live" && !devices.cameraReady) syncDevices(true);
      break;
    case "cabin-photo":
      await takeLivePhoto(true, "manual");
      return;
    case "dismiss-photo-toast":
      dismissPhotoToast();
      break;
    case "open-album-editor":
      openAlbum("preview");
      break;
    case "view-captured-photo":
      dismissPhotoToast();
      openAlbum("preview");
      if (s.page === "album" && value) openPhotoInEditor(value, false);
      break;
    case "gallery-edit-photo":
      if (s.page === "album" && value) openPhotoInEditor(value, true);
      break;
    case "gallery-open-saved":
      if (s.page === "album" && s.saved) {
        clearAlbumRedraw();
        s.albumView = "saved";
        s.albumEnteredFromGallery = true;
        s.browsingPhotoId = null;
        if (value === "collage" && s.saved.output) {
          s.photoMode = "四格";
          s.frameIndex = 0;
        } else {
          s.photoMode = "调色";
          s.frameIndex = Math.max(0, Number(value) || 0);
        }
      }
      break;
    case "assistant-input": startVoiceInput(); return;
    case "startup-apps": s.modal = "apps"; break;
    case "startup-audio": s.modal = "startup-audio"; break;
    case "startup-unavailable":
      setToast(value === "打开收音机" ? "收音机为演示占位" : value + "为演示占位");
      return;
    case "page":
      if (s.modal === "apps") s.modal = "";
      if (value === "album") openAlbum(acceptance ? "preview" : "gallery");
      else {
        s.page = value;
        s.routeOverview = false;
      }
      break;
    case "route-overview":
      if (s.page === "service" && parked()) s.routeOverview = !s.routeOverview;
      break;
    case "read-route": {
      if (s.page !== "service" || !audioSafe()) return;
      const { target, guidance, summary } = navigationInfo();
      const turn = guidance ? guidance.distanceM + "米后向" + (guidance.turn === "left" ? "左" : "右") + "进入" + guidance.road + "。" : "";
      const message = "前往" + target + "。" + turn + summary.replace(" · ", "，");
      if (!say(message)) setToast(message);
      return;
    }
    case "leave-album":
      clearAlbumRedraw();
      if (!acceptance && s.albumEnteredFromGallery && s.albumView !== "gallery") {
        s.albumView = "gallery";
        s.albumEnteredFromGallery = false;
        s.frameIndex = null;
        s.browsingPhotoId = null;
      } else {
        s.page = s.albumReturnPage;
        s.albumEnteredFromGallery = false;
        s.frameIndex = null;
        s.browsingPhotoId = null;
      }
      break;
    case "open-permissions":
      if (parked()) {
        if (s.modal === "festival") stopVoice();
        s.modal = "permissions";
        void checkSpeechConfig();
        event("purpose_intro_shown", { payload: { displayed: true } });
      } else setToast("驻车后可调整用途授权。");
      break;
    case "skip-permissions":
      event("purpose_decision", { payload: { decision: "reject" } });
      s.modal = "";
      break;
    case "greeting-audio":
      if (s.modal === "festival") say(data.festival.welcomeMessage);
      return;
    case "dismiss-welcome":
      dismissGreeting();
      break;
    case "dismiss-companion":
      s.companionDismissed = true;
      break;
    case "festival-shortcut": {
      const shortcut = festivalShortcuts.find(item => (item.caseId || item.label) === value);
      await activateFestivalShortcut(shortcut);
      break;
    }
    case "temperature":
      s.cabinTemp = Math.max(16, Math.min(32, s.cabinTemp + Number(value)));
      break;
    case "volume":
      s.mediaVolume = Math.max(0, Math.min(100, s.mediaVolume + Number(value)));
      refreshVolume();
      break;
    case "purpose-change": {
      const [key, next] = value.split(":");
      event("purpose_decision", { purpose: key, payload: { decision: next } });
      updatePurpose(key, next);
      break;
    }
    case "vehicle":
      if (["tools", "options"].includes(s.modal)) s.modal = "";
      setVehicle(value);
      if (value === "unknown") { s.modal = ""; setToast("车况未知，暂停驻车交互与主动播报。"); }
      break;
    case "audio":
      s.sound = !s.sound;
      if (!s.sound) stopVoice();
      break;
    case "start-search":
      if (s.modal === "apps") { s.modal = ""; render(); }
      await startSearch(value);
      break;
    case "change-provider": setServiceProvider(value); break;
    case "quick-navigate":
      if (parked() && selectSearchResult(value, null, true)) {
        stopVoice();
        await confirmService();
      }
      return;
    case "select-search-result":
      if (!parked()) break;
      selectSearchResult(value);
      render();
      if (keyboard) app.querySelector('[data-action="select-search-result"][aria-pressed="true"]')?.focus({ preventScroll: true });
      return;
    case "simulate":
      s.modal = "";
      s.currentMoment = data.cases.find(x => x.id === s.selectedCase);
      if (s.currentMoment?.turns) {
        const session = s;
        const replay = ++s.cabinReplay;
        const { turns } = s.currentMoment;
        if (s.advice && !s.advice.outcome) closeAdvice("cancel");
        clearCabinDialogue();
        for (const turn of turns) {
          if (s !== session || session.cabinReplay !== replay || !enabled("help")) return;
          s.currentMoment = turn;
          render();
          await handleVoice(turn.text, { addressed: turn.addressed });
          if (turn !== turns.at(-1)) await new Promise(resolve => setTimeout(resolve, 600));
        }
        return;
      }
      if (s.currentMoment?.catalogExample) {
        if (s.serviceProvider === "sample") {
          if (/^(带孩子|换一个)/.test(s.currentMoment.text) && s.advice?.tool.catalogQuery?.category !== "activity") {
            setToast("请先模拟「去宋干节活动」，再补充条件。");
          } else if (s.currentMoment.id === "catalog-festival-music" && s.advice?.tool.catalogQuery?.category !== "music") {
            await simulateSpeech({ ...s.currentMoment, service: "music", intent: "explicit" });
          } else await handleVoice(s.currentMoment.text, { explicit: true });
        } else setToast("请在异常场景中切换到预置服务。");
      } else await simulateSpeech(s.currentMoment);
      render();
      if (s.advice && !s.advice.outcome) document.querySelector(".search-results, .voice-card")?.scrollIntoView({ block: "nearest" });
      return;
    case "confirm": await confirmService(); return;
    case "retry": await confirmService(true); return;
    case "reject": closeAdvice("reject"); break;
    case "ignore-advice": closeAdvice("no_response"); break;
    case "feature-clarification": await resolveFeatureClarification(value !== "cancel", "", value); return;
    case "close-advice": closeAdvice("cancel"); break;
    case "clarify": await changeTarget(value); break;
    case "change-target": await changeTarget(); break;
    case "route-detail": if (parked() && s.advice) s.advice.viewDetail = !s.advice.viewDetail; break;
    case "road-signal": trackRoad(value); break;
    case "toggle-player":
      if (player.paused) await player.play().catch(() => setToast("播放器无法开始播放"));
      else player.pause();
      break;
    case "album-view":
      clearAlbumRedraw();
      s.frameIndex = null;
      s.browsingPhotoId = null;
      if (value === "gallery" && !acceptance) { s.albumView = "gallery"; s.albumEnteredFromGallery = false; }
      if (value === "saved" && s.saved) s.albumView = "saved";
      if (value === "preview") { s.albumView = "preview"; compileAlbum(); }
      break;
    case "album-return": if(parked() && s.page==="album") { setVehicle("return"); openAlbum(); } break;
    case "crop": adjustPhoto("ratio",value); break;
    case "grid": s.grid=!s.grid; break;
    case "restore": adjustPhoto(); break;
    case "look": adjustPhoto("look",value); break;
    case "photo-mode":
      if (value === "四格") s.browsingPhotoId = null;
      s.photoMode = value;
      break;
    case "toggle-candidate": togglePhoto(value); break;
    case "generate-four": await generateFour(); return;
    case "edit-frame":
      if (canBrowseAlbum()) {
        clearAlbumRedraw();
        s.browsingPhotoId = null;
        s.frameIndex = Number(value);
        if (s.photoMode === "四格") s.photoMode = "调色";
      }
      break;
    case "browse-photo":
      if (s.page === "album" && canUseAlbumDraft() && s.albumView === "preview" && candidateIds().includes(value)) {
        clearAlbumRedraw();
        s.browsingPhotoId = value;
      }
      break;
    case "ai-redraw-voice":
      startVoiceInput();
      return;
    case "ai-redraw-preset":
      await requestAlbumRedrawPlan(value);
      return;
    case "ai-redraw-confirm":
      await confirmAlbumRedraw();
      return;
    case "ai-redraw-cancel":
      clearAlbumRedraw();
      setToast("已取消本次 AI 重绘，保留原图。");
      break;
    case "ai-redraw-compare":
      if (s.albumRedraw?.status === "preview") s.albumRedraw.showOriginal = !s.albumRedraw.showOriginal;
      break;
    case "ai-redraw-adopt":
      adoptAlbumRedraw();
      return;
    case "ai-redraw-restore":
      restoreAlbumOriginal();
      return;
    case "album-photo":
      if (!acceptance && s.page === "album") await takeLivePhoto(true);
      return;
    case "replace-frame":
      editSlot(s.frameIndex, "replace", value); break;
    case "apply-caption":
      editSlot(s.frameIndex, "edit-caption", document.querySelector("#caption-edit").value.trim()); break;
    case "remove-caption":
      editSlot(s.frameIndex, "remove-caption"); break;
    case "remove-frame":
      editSlot(s.frameIndex, "remove-frame"); s.frameIndex = null; break;
    case "save-album": saveAlbum(); break;
    case "request-delete": if (canBrowseAlbum() && s.saved) s.modal = "delete"; break;
    case "delete-album":
      if (!canBrowseAlbum()) break;
      try {
        localStorage.removeItem(storageKey);
        if(localStorage.getItem(storageKey)!==null) throw new Error("delete_failed");
        s.saved = null; s.albumView = acceptance ? "preview" : "gallery"; s.albumEnteredFromGallery = false; s.modal = "";
      } catch { setToast("车机相册未能删除"); }
      break;
    case "scenario-options": s.modal = "options"; break;
    case "fail-save": s.failSave = !s.failSave; break;
    case "reboard":
      if (!parked()) { setToast("请先切到驻车，再模拟上车。"); }
      else if (!showGreeting()) {
        s.modal = "";
        setToast(s.greeted ? (acceptance ? "今天已送达节日祝福。" : "本次演示已送达节日祝福。") : "当前不满足节日邀请条件。");
      }
      break;
    case "logs": s.modal = "logs"; break;
    case "filter-logs": s.logFilter = value; break;
    case "close-modal": s.modal = ""; captureStage(); break;
    case "reset": {
      const autoStartCloudSpeech = s.autoStartCloudSpeech;
      clearCabinDialogue();
      clearTimeout(toastTimer);
      clearTimeout(captionTimer);
      clearTimeout(s.adviceTimer);
      clearTimeout(s.explicitVoiceTimer);
      stopVoice(); player.pause();
      devices.stop();
      s = initialState(s.greeted);
      if (openAlbumOnLoad) openAlbum();
      s.autoStartCloudSpeech = autoStartCloudSpeech && s.autoStartCloudSpeech;
      syncDevices();
      if (s.autoStartCloudSpeech && devices.speechAvailable) void checkSpeechConfig();
      break;
    }
    default: return;
  }
  render();
}

app.addEventListener("click", eventObject => {
  const el = eventObject.target.closest("button[data-action]");
  if (!el || el.disabled) return;
  void runAction(el.dataset.action, el.dataset.value, eventObject.detail === 0);
});

startup.addEventListener("startup-action", eventObject => {
  if (startup.hidden || startup.inert) return;
  const { action, value } = eventObject.detail;
  if (action === "startup-play") {
    void (s.track ? runAction("toggle-player", "") : runAction("start-search", "music"));
  } else void runAction(action, value);
});

app.addEventListener("input", ({target})=>{
  if (!target.dataset.adjust) return;
  adjustPhoto(target.dataset.adjust, Number(target.value));
  target.parentElement.querySelector("output").textContent=target.value;
});
app.addEventListener("change", evt => {
  if(evt.target.dataset.adjust) { render(); return; }
  const el = evt.target;
  if (el.id === "demo-case") s.selectedCase = el.value;
  else if (el.id === "demo-service-provider") {
    setServiceProvider(el.value);
    render();
  } else if (el.id === "demo-network") {
    s.network = el.value === "online";
    s.requestSequence++;
  }
  else if (el.id === "demo-priority") {
    s.priority = el.value;
    if (!audioSafe()) { s.nameAttentionUntil = 0; stopVoice(); devices.cancelSpeech(); }
  } else if (el.id === "demo-source" && el.value !== s.source) {
    s.source = el.value;
    s.purposeRevision.album++;
    s.capture.clear();
    s.liveFrames.clear();
    s.livePhoto = null;
    s.selectedPhotos.clear();
    s.albumSelectionTouched = false;
    s.photoMode = "调色";
    s.albumOutput = "";
    s.draft = null;
    s.browsingPhotoId = null;
    s.albumEverOpened = false;
    s.albumError = "";
    closeCaptureWindow("source_changed");
    syncDevices(true);
    if (s.page === "album") compileAlbum();
    render();
  } else if (el.id === "demo-profile" && !s.albumEverOpened) {
    s.profile = el.value;
  }
});
document.addEventListener("keydown", evt => {
  if (evt.key === "Escape") {
    if (s.modal) {
      dismissGreeting();
      s.modal = "";
      captureStage();
    } else if (s.featureClarification) {
      void resolveFeatureClarification(false);
      return;
    } else if (s.advice && (!s.advice.outcome || s.advice.outcome === "failed")) closeAdvice("reject");
    else return;
    render();
  }
  if (!testTools || evt.repeat || evt.target.matches?.("input, textarea, select")) return;
  if (evt.key === "F2") {
    evt.preventDefault();
    dismissGreeting();
    s.modal = s.modal === "tools" ? "" : "tools";
    render();
  }
});
function fitCockpit() {
  const widthScale = cockpitViewport.clientWidth / cockpitFrame.offsetWidth;
  const heightScale = cockpitViewport.clientHeight / cockpitFrame.offsetHeight;
  cockpitFrame.style.setProperty("--cockpit-scale", Math.min(1, .96 * Math.min(widthScale, heightScale)));
}
new ResizeObserver(fitCockpit).observe(cockpitViewport);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    s.nameAttentionUntil = 0;
    clearCabinDialogue();
    devices.cancelSpeech();
    stopVoice();
  }
});
fitCockpit();
const initialGreeting = !openAlbumOnLoad && showGreeting();
if (openAlbumOnLoad) openAlbum();
refreshVolume();
render();
syncDevices();
if (s.autoStartCloudSpeech && devices.speechAvailable) {
  const session = s;
  void checkSpeechConfig().then(() => {
    if (s === session && initialGreeting && s.modal === "festival" && s.cloudSpeech && !speechOutput) {
      say(data.festival.welcomeMessage);
    }
  });
}
if (testTools) {
  window.__songkranTestBench = {
    state: () => ({
      sessionId: s.sessionId, page: s.page, modal: s.modal, vehicle: s.vehicle, stage: s.stage,
      priority: s.priority, network: s.network, greeted: s.greeted, purpose: { ...s.purpose },
      purposeRevision: { ...s.purposeRevision }, activeRoute: s.activeRoute, navTask: s.navTask,
      activeScene: s.activeScene, cabinTemp: s.cabinTemp, mediaVolume: s.mediaVolume,
      place: s.place?.target || null, placeName: s.place?.name || null, track: s.track?.target || null,
      trackName: s.track?.name || null, routeOverview: s.routeOverview, source: s.source,
      profile: s.profile, albumEverOpened: s.albumEverOpened, albumSavedThisTrip: s.albumSavedThisTrip,
      albumWindow: s.albumWindow ? { ...s.albumWindow } : null,
      draft: s.draft ? s.draft.map(slot => ({ ...slot })) : null,
      saved: s.saved ? { ...s.saved, slots: s.saved.slots.map(slot => ({ ...slot })) } : null,
      advice: s.advice ? {
        id: s.advice.id, revision: s.advice.revision, origin: s.advice.origin, delivered: Boolean(s.advice.delivered),
        outcome: s.advice.outcome, signal: s.advice.signal, pending: s.advice.pending,
        viewDetail: s.advice.viewDetail, expiresAt: s.advice.expiresAt,
        tool: s.advice.tool ? { type: s.advice.tool.type, status: s.advice.tool.status, target: s.advice.tool.target, name: s.advice.tool.name, reason: s.advice.tool.reason } : null,
        candidates: s.advice.search?.candidates?.map(c => ({ target: c.target, name: c.name, type: c.type, parking: c.parking, tags: c.tags })) || null,
        filterLabels: s.advice.search?.filterLabels || null,
      } : null,
      featureClarification: s.featureClarification ? {
        kind: s.featureClarification.kind || "feature", tag: s.featureClarification.tag || null,
        service: s.featureClarification.service || null, reference: s.featureClarification.reference || null,
        prompt: s.featureClarification.prompt, delivered: Boolean(s.featureClarification.delivered),
        options: s.featureClarification.options || null,
      } : null,
      cabinTopic: s.cabinTopic ? {
        id: s.cabinTopic.id, revision: s.cabinTopic.revision, offered: Boolean(s.cabinTopic.offered),
        questions: s.cabinTopic.questions, turns: s.cabinTopic.turns.map(t => ({ id: t.id, text: t.text })),
        updatedSlots: s.cabinTopic.updatedSlots || [],
        inference: s.cabinTopic.inference || null,
      } : null,
      toast: s.toast, voiceCaption: s.voiceCaption,
      cameraPipOpen: s.cameraPipOpen,
      albumView: s.albumView,
      photoToast: s.photoToast ? { ...s.photoToast } : null,
      albumRedraw: s.albumRedraw ? {
        status: s.albumRedraw.status, slotId: s.albumRedraw.slotId,
        keywords: s.albumRedraw.keywords || [], aspectRatio: s.albumRedraw.aspectRatio || null,
        hasImage: Boolean(s.albumRedraw.image), showOriginal: Boolean(s.albumRedraw.showOriginal),
        message: s.albumRedraw.message || null,
      } : null,
      metric: metric(),
      events: s.events.map(ev => ({ ...ev, payload: ev.payload ? { ...ev.payload } : undefined })),
    }),
    handleVoice: (text, info = {}) => handleVoice(text, info),
    simulateSpeech: item => simulateSpeech(item),
    considerNow: () => (s.cabinTopic ? considerCabinDialogue(s.cabinTopic) : Promise.resolve()),
    confirmService: (retry = false, snapshot) => confirmService(retry, snapshot),
    closeAdvice: action => { closeAdvice(action); render(); },
    trackRoad: match => { trackRoad(match); render(); },
    updatePurpose: (kind, next) => { updatePurpose(kind, next); render(); },
    setVehicle: mode => { setVehicle(mode); render(); },
    setPriority: p => { s.priority = p; if (!audioSafe()) { s.nameAttentionUntil = 0; stopVoice(); } render(); },
    setNetwork: on => { s.network = Boolean(on); s.requestSequence++; render(); },
    setFailSave: on => { s.failSave = Boolean(on); render(); },
    setServiceProvider: p => { setServiceProvider(p); render(); },
    setSource: (src, profile) => {
      s.source = src;
      if (profile) s.profile = profile;
      s.capture.clear(); s.liveFrames.clear(); s.draft = null; s.albumEverOpened = false;
      captureStage(); compileAlbum(); render();
    },
    injectSampleAssets: (customAssets, captureIds) => {
      for (const [id, asset] of Object.entries(customAssets)) data.assets[id] = asset;
      s.source = "sample";
      s.capture.clear();
      for (const id of captureIds) s.capture.add(id);
      s.draft = null;
      compileAlbum();
      render();
    },
    setCloudReady: on => { s.cloudSpeech = Boolean(on); },
    openAlbum: () => { openAlbum(); render(); },
    takeLivePhoto: (manual = false, kind = "highlight") => takeLivePhoto(manual, kind),
    runAction: (action, value = "") => runAction(action, value),
    showGreeting: () => { const ok = showGreeting(); render(); return ok; },
    dismissGreeting: () => { dismissGreeting(); render(); },
    expireAdvice: () => {
      if (s.advice) { s.advice.expiresAt = Date.now() - 1000; }
    },
    resolveClarification: (accepted, followup = "", choice = "") => resolveFeatureClarification(accepted, followup, choice),
    markClarificationDelivered: () => { if (s.featureClarification) s.featureClarification.delivered = true; },
    data,
    devices,
    player,
  };
}
