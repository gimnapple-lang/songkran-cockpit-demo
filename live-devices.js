"use strict";

function resemblesPlayback(text, playback) {
  if (playback.includes(text)) return true;
  const tolerance = text.length < 4 ? 0 : Math.floor((text.length + 1) / 4);
  if (tolerance === 0 || text.length - playback.length > tolerance) return false;

  // Compare against any part of the playback, allowing small transcription errors.
  let previous = new Uint16Array(playback.length + 1);
  let row = new Uint16Array(previous.length);
  for (let i = 0; i < text.length; i++) {
    row[0] = i + 1;
    for (let j = 0; j < playback.length; j++) {
      row[j + 1] = Math.min(previous[j + 1] + 1, row[j] + 1,
        previous[j] + (text[i] === playback[j] ? 0 : 1));
    }
    [previous, row] = [row, previous];
  }
  return previous.some(distance => distance <= tolerance);
}

class LiveDevices {
  constructor({ changed, heard, partial, speaking, context, outputAudio, interrupt, isAssistantCall, singleTurn, normalize, speechError, gesture, frameObserved, canListen, voiceGateway }) {
    this.changed = changed;
    this.heard = heard;
    this.partial = partial;
    this.speaking = speaking;
    this.outputAudio = outputAudio;
    this.isAssistantCall = isAssistantCall;
    this.singleTurn = singleTurn;
    this.interrupt = interrupt;
    this.normalize = normalize;
    this.speechError = speechError;
    this.pendingUtterances = [];
    this.contextSnapshot = context;
    this.gesture = gesture;
    this.frameObserved = frameObserved;
    this.gestureStatus = "等待连接";
    this.frames = [];
    this.utteranceSequence = 0;
    this.canListen = canListen;
    this.local = location.protocol === "http:" && location.hostname === "127.0.0.1";
    const access = new URLSearchParams(location.hash?.slice(1)).get("eva") || "";
    this.remoteVoice = location.protocol === "https:" && /^https:\/\/[a-z0-9.-]+(?::[0-9]+)?$/i.test(voiceGateway)
      && /^[a-zA-Z0-9_-]{32,128}$/.test(access) ? { origin: voiceGateway, access } : null;
    this.video = document.querySelector("#camera-source");
    this.media = { camera: {}, mic: {} };
    this.want = { camera: false, mic: false };
    this.status = { camera: "等待授权", mic: "等待授权" };
    this.slots = [];
    this.audioGeneration = 0;
    this.cameraReady = false;
    this.video.addEventListener("loadeddata", () => {
      if (!this.media.camera.stream) return;
      this.cameraReady = true;
      this.startVision();
      this.report("camera", "已连接");
    });
    window.addEventListener("pagehide", () => this.stop());
  }

  get speechAvailable() {
    return this.local || Boolean(this.remoteVoice);
  }

  voiceFetch(path, options = {}) {
    if (!this.remoteVoice) return fetch(path, options);
    const { origin, access } = this.remoteVoice;
    return fetch(origin + path, { ...options, headers: { ...options.headers, Authorization: "Bearer " + access } });
  }

  report(device, message) {
    this.status[device] = message;
    this.changed();
  }

  sync({ camera, mic }, retry = false) {
    this.want = { camera, mic };
    for (const kind of ["camera", "mic"]) {
      if (this.want[kind]) {
        if (retry || !this.media[kind].attempted) this.connect(kind);
      } else this.disconnect(kind);
    }
  }

  stop() {
    this.want = { camera: false, mic: false };
    this.disconnect("camera");
    this.disconnect("mic");
  }

  async connect(kind) {
    const device = this.media[kind];
    if (kind === "mic" && !this.speechAvailable) {
      this.report("mic", "请用支持语音的演示链接");
      return;
    }
    if (device.pending || device.stream || !this.want[kind]) return;
    device.attempted = true;
    if (!navigator.mediaDevices?.getUserMedia) {
      this.report(kind, "请在 Chrome 打开");
      return;
    }
    device.pending = true;
    this.report(kind, "请允许浏览器访问");
    try {
      const stream = await navigator.mediaDevices.getUserMedia(kind === "camera" ? {
        video: { width: { ideal: 640 }, height: { ideal: 360 }, facingMode: "user" },
      } : { audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
      if (this.media[kind] !== device || !this.want[kind]) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      device.stream = stream;
      stream.getTracks().forEach(track => track.addEventListener("ended", () => {
        if (this.media[kind] !== device) return;
        this.disconnect(kind);
        this.report(kind, "设备断开");
      }));
      if (kind === "camera") {
        this.video.srcObject = stream;
        await this.video.play();
        if (this.media.camera === device && this.video.readyState >= 2) {
          this.cameraReady = true;
          this.startVision();
          this.report(kind, "已连接");
        }
      } else {
        this.audioStream = stream;
        this.report(kind, "已授权，点击启用语音");
        if (this.context?.state === "running") await this.setupAudioWorklet();
      }
    } catch (error) {
      if (this.media[kind] === device) {
        this.disconnect(kind);
        this.media[kind].attempted = true;
        const status = error.name === "NotAllowedError" ? "浏览器权限未开启"
          : error.name === "NotFoundError" ? "未找到设备" : "设备不可用";
        this.report(kind, status);
      }
    } finally {
      device.pending = false;
    }
  }

  disconnect(kind) {
    const device = this.media[kind];
    this.media[kind] = {};
    device.stream?.getTracks().forEach(track => track.stop());
    if (kind === "camera") {
      this.cameraReady = false;
      clearInterval(this.visionTimer);
      this.visionTimer = null;
      this.resetFrames();
      this.gestureStatus = "已停止";
      this.video.srcObject = null;
    } else {
      this.audioGeneration++;
      this.audioStream = null;
      this.cancelSpeech();
      this.processor?.disconnect();
      this.source?.disconnect();
      this.source = null;
      this.processor = null;
      this.utterance = null;
      this.preroll = [];
    }
    this.status[kind] = "已停止";
  }

  mountPreview(preview) {
    if (!preview) return;
    const stream = this.media.camera.stream || null;
    if (preview.srcObject !== stream) preview.srcObject = stream;
    if (stream && preview.paused) preview.play().catch(() => {});
  }

  async unlock() {
    if (!this.want.mic) return;
    const generation = this.audioGeneration;
    try {
      if (!this.context || this.context.state === "closed") {
        this.context = new AudioContext({ sampleRate: 16000 });
      }
      if (this.context.state !== "running") await this.context.resume();
      if (generation === this.audioGeneration) await this.setupAudioWorklet();
    } catch {
      this.report("mic", "语音采样无法启动");
    }
  }

  async setupAudioWorklet() {
    if (!this.context || !this.audioStream || this.processor || this.loadingWorklet) return;
    const generation = this.audioGeneration;
    this.loadingWorklet = true;
    try {
      if (!this.workletLoaded) {
        await this.context.audioWorklet.addModule("./pcm-processor.js");
        this.workletLoaded = true;
      }
      if (generation !== this.audioGeneration || !this.audioStream) return;
      this.source = this.context.createMediaStreamSource(this.audioStream);
      this.processor = new AudioWorkletNode(this.context, "songkran-pcm", { numberOfOutputs: 0 });
      this.processor.port.onmessage = ({ data }) => this.consumeAudio(data);
      this.source.connect(this.processor);
      this.preroll = [];
      this.report("mic", "正在监听（MiniMax）");
    } finally {
      this.loadingWorklet = false;
    }
  }

  cancelSpeech() {
    const active = this.processing;
    this.processing = null;
    this.pendingUtterances = [];
    this.utterance = null;
    this.preroll = [];
    if (active) {
      clearTimeout(active.timer);
      active.socket.close();
    }
    this.partial("");
    this.speaking(false);
  }

  consumeAudio(samples) {
    if (!this.want.mic || !this.canListen()) {
      if (this.utterance || this.processing) this.cancelSpeech();
      this.preroll = [];
      return;
    }
    const output = this.outputAudio();
    const rms = Math.sqrt(samples.reduce((sum, value) => sum + value * value, 0) / samples.length);
    const quiet = rms < (output ? .020 : .013);
    if (!this.utterance) {
      this.preroll.push(samples);
      if (this.preroll.length > 3) this.preroll.shift();
      if (quiet) return;
      this.utterance = {
        id: ++this.utteranceSequence, context: this.contextSnapshot(), overlap: output,
        chunks: this.preroll, silent: 0, voiced: 1, sent: 0, ended: false, splits: [], sentSplits: 0,
      };
      this.preroll = [];
      return;
    }
    const input = this.utterance;
    input.overlap ??= output;
    input.chunks.push(samples);
    const precedingSilence = input.silent;
    input.silent = quiet ? precedingSilence + 1 : 0;
    if (!quiet && ++input.voiced === 2) {
      if (!input.overlap) this.speaking(true);
      if (!this.processing) this.startStream(input);
    }
    // MiniMax needs a complete WAV. Use natural pauses within longer turns.
    const splitAt = input.chunks.length - 1;
    const sinceSplit = splitAt - (input.splits.at(-1) || 0);
    if (!this.singleTurn() && !quiet && precedingSilence >= 2 && sinceSplit >= 10 && splitAt <= 66) {
      input.splits.push(splitAt);
    }
    if (input.silent >= 4 || input.chunks.length >= 72) {
      input.ended = true;
      this.utterance = null;
      if (input.voiced >= 2 && this.processing?.input !== input && this.pendingUtterances.length < 4) {
        this.pendingUtterances.push(input);
      }
    }
    if (this.processing?.input === input) this.flushAudio(this.processing);
  }

  // One actionable final per turn. Each audio frame is sent only once.
  flushAudio(stream) {
    if (this.processing !== stream || !stream.ready || !this.canListen()) return;
    const { input, socket } = stream;
    if (socket.readyState !== WebSocket.OPEN || stream.committed) return;
    while (input.sent < input.chunks.length) {
      if (input.sent === input.splits[input.sentSplits]) {
        socket.send("split");
        input.sentSplits++;
      }
      const samples = input.chunks[input.sent];
      const bytes = new DataView(new ArrayBuffer(samples.length * 2));
      samples.forEach((value,i) => bytes.setInt16(i*2, Math.round(Math.max(-1, Math.min(1, value))*32767), true));
      socket.send(bytes.buffer);
      input.chunks[input.sent++] = null;
    }
    if (input.ended) {
      stream.committed = true;
      socket.send("finish");
    }
  }

  startStream(input) {
    const socket = this.remoteVoice
      ? new WebSocket(this.remoteVoice.origin.replace(/^https:/, "wss:") + "/device/speech",
        ["eva", "eva." + this.remoteVoice.access])
      : new WebSocket("ws://" + location.host + "/device/speech");
    const stream = this.processing = { input, socket };
    const fail = code => {
      if (this.processing !== stream) return;
      this.cancelSpeech();
      this.speechError(code);
    };
    stream.timer = setTimeout(() => fail("speech_timeout"), 26000);
    socket.onerror = socket.onclose = () => fail("speech_disconnected");
    socket.onmessage = event => {
      if (this.processing !== stream) return;
      if (!this.canListen()) { this.cancelSpeech(); return; }
      let msg;
      try { msg = JSON.parse(event.data); }
      catch { fail("speech_protocol"); return; }
      if (msg.type === "ready") {
        stream.ready = true;
        this.flushAudio(stream);
      } else if (msg.type === "error") {
        fail(msg.code);
      } else if (msg.type === "draft" && (!this.utterance || this.utterance === input)) {
        this.speechResult(input, msg.text, {confidence:null}, true);
      } else if (msg.type === "final" && stream.committed) {
        clearTimeout(stream.timer);
        this.processing = null;
        socket.close();
        if (this.status.mic !== "正在监听（MiniMax）") this.report("mic", "正在监听（MiniMax）");
        this.partial("");
        this.speaking(false);
        this.speechResult(input, msg.text, { confidence: msg.confidence ?? null }, false);
        if (!this.canListen() || !this.want.mic) return;
        const next = this.pendingUtterances.shift() || (this.utterance?.voiced >= 2 && this.utterance);
        if (next) {
          this.speaking(!next.overlap);
          this.startStream(next);
        }
      }
    };
  }

  speechResult(input, raw, result, draft) {
    if (!this.canListen()) return false;
    const text = this.normalize(raw?.trim() || "");
    const comparisonKey = value => value.toLowerCase().replace(/[\p{P}\p{Z}\p{S}\s]/gu, "");
    const key = comparisonKey(text);
    if (!key || (draft && (key.length < 2 || (result.confidence !== null && result.confidence < .53)))) return false;
    const output = this.outputAudio();
    const reference = input.overlap ?? output;
    if (reference?.text) {
      const playback = comparisonKey(this.normalize(reference.text));
      if (resemblesPlayback(key, playback)) return false;
      if (key.length < 4) {
        const shortCommand = /^(?:停|停一下|等一下|换|换吧|走这条|放吧|播放吧|不用了|听歌|第[一二三123][个项首家条]?)$/;
        const responseExpected = input.context?.clarificationDelivered || input.context?.delivered || input.context?.albumRedrawPending;
        const shortAnswer = responseExpected && /^(?:好|好的|好啊|好呀|行|对|确认|可以|开始|采用|放弃|取消)$/.test(key);
        if (draft || (!shortCommand.test(key) && !shortAnswer && !this.isAssistantCall(text))) return false;
      }
      if (!draft && result.confidence != null && result.confidence < .53) return false;
    }
    if (draft) {
      this.partial(text);
      return true;
    }
    const interrupted = output && reference?.token === output.token && this.interrupt(output);
    this.heard(text, { ...result,
      context: input.context, origin: "in_cabin", utteranceId: input.id,
      overlappedPlayback: !!reference, interrupted: !!interrupted });
    return true;
  }

  detectFaces(pixels, width, height) {
    if (!window.pico || !window.SongkranFaceWeights) return null;
    if (!this.faceCascade) {
      const weights = Uint8Array.from(atob(window.SongkranFaceWeights), ch => ch.charCodeAt(0));
      this.faceCascade = pico.unpack_cascade(weights);
    }
    const boxes = pico.cluster_detections(pico.run_cascade({
      pixels, nrows: height, ncols: width, ldim: width,
    }, this.faceCascade, { shiftfactor: .12, minsize: 30, maxsize: Math.min(height, width), scalefactor: 1.15 }), .22);
    return boxes.filter(box => box[3] > 5);
  }

  resetFrames() {
    this.frames = [];
    this.gestureHit = null;
    this.gestureHeld = false;
    this.lastVideoTime = -1;
  }

  startVision() {
    if (this.visionTimer || !this.cameraReady) return;
    this.resetFrames();
    this.visionTimer = setInterval(() => this.sampleVision(), 350);
    if (!this.local) {
      this.gestureStatus = "请用真实设备入口";
      return;
    }
    if (!this.gestureModel) {
      this.gestureStatus = "正在加载本机手势模型";
      this.gestureModel = import("./vendor/vision/vision_bundle.mjs").then(async ({ FilesetResolver, GestureRecognizer }) => {
        const files = await FilesetResolver.forVisionTasks("./vendor/vision/wasm");
        this.recognizer = await GestureRecognizer.createFromOptions(files, {
          baseOptions: { modelAssetPath: "./vendor/vision/gesture_recognizer.task" },
          runningMode: "VIDEO", numHands: 1,
          cannedGesturesClassifierOptions: { categoryAllowlist: ["Victory", "Thumb_Up"], scoreThreshold: .65 },
        });
        if (this.want.camera) { this.gestureStatus = "识别剪刀手和点赞"; this.changed(); }
      }).catch(() => {
        this.gestureStatus = "手势模型不可用，可手动拍照";
        this.gestureModel = null;
        if (this.want.camera) this.changed();
      });
    } else if (this.recognizer) this.gestureStatus = "识别剪刀手和点赞";
  }

  sampleVision() {
    if (!this.want.camera || !this.cameraReady || this.video.readyState < 2 || this.video.currentTime === this.lastVideoTime) return;
    this.lastVideoTime = this.video.currentTime;
    const frame = this.frame();
    if (frame) {
      this.frames.push(frame);
      if (this.frames.length > 9) this.frames.shift();
      this.frameObserved();
    }
    if (!this.recognizer) return;
    try {
      const result = this.recognizer.recognizeForVideo(this.video, performance.now());
      const kind = result.gestures[0]?.[0]?.categoryName;
      if (!["Victory", "Thumb_Up"].includes(kind)) {
        this.gestureHit = null;
        this.gestureHeld = false;
      } else if (!this.gestureHeld && this.gestureHit === kind && performance.now() - (this.lastGestureAt || -10000) > 4500) {
        this.gestureHeld = true;
        this.lastGestureAt = performance.now();
        void this.gesture(kind);
      } else this.gestureHit = kind;
    } catch {
      this.gestureStatus = "手势识别中断，可手动拍照";
      this.recognizer.close();
      this.recognizer = null;
      this.gestureModel = null;
      this.changed();
    }
  }

  frame() {
    const video = this.video;
    const width = Math.min(video.videoWidth, 480);
    const height = Math.round(video.videoHeight * width / video.videoWidth);
    if (!width || !height) return null;
    this.frameCanvas ??= document.createElement("canvas");
    const canvas = this.frameCanvas;
    canvas.width = width;
    canvas.height = height;
    const paint = canvas.getContext("2d", { willReadFrequently: true });
    paint.drawImage(video, 0, 0, width, height);
    const rgba = paint.getImageData(0, 0, width, height).data;
    const gray = new Uint8Array(width * height);
    let light = 0, edges = 0;
    for (let n = 0; n < gray.length; n++) {
      const j = n * 4;
      gray[n] = Math.round(rgba[j] * .299 + rgba[j+1] * .587 + rgba[j+2] * .114);
      light += gray[n];
      if (n >= width && n % width) edges += Math.abs(gray[n] - gray[n - 1]) + Math.abs(gray[n] - gray[n - width]);
    }
    light /= gray.length;
    const boxes = this.detectFaces(gray, width, height);
    const faces = boxes?.length ?? null;
    const faceFocus = faces ? {
      x: (Math.min(...boxes.map(box => box[1] - box[2] / 2)) + Math.max(...boxes.map(box => box[1] + box[2] / 2))) / 2 / width,
      y: (Math.min(...boxes.map(box => box[0] - box[2] / 2)) + Math.max(...boxes.map(box => box[0] + box[2] / 2))) / 2 / height,
    } : null;
    const exposure = light < 48 ? "画面较暗" : light > 222 ? "画面偏亮" : "亮度正常";
    const quality = Math.min(1, Math.max(.1, .76 + Math.min(.16, edges / gray.length / 90) + (faces ? .08 : 0) - (exposure === "亮度正常" ? 0 : .23)));
    const label = (faces === null ? "人脸检测不可用" : faces ? "检测到 " + faces + " 张人脸" : "未检测到正面人脸") + " · " + exposure;
    const fingerprint = Array.from({ length: 36 }, (_, i) => {
      const x = Math.floor(width * (i % 6 + .5) / 6);
      const y = Math.floor(height * (Math.floor(i / 6) + .5) / 6);
      return gray[y * width + x] - light;
    });
    return { image: canvas.toDataURL("image/jpeg", .78), quality, label, faces, faceFocus, fingerprint, timestamp: performance.now() };
  }

  highlight(previous, minimumQuality, alreadyKept = []) {
    const recent = this.frames.slice(-5);
    if (recent.length < 5) return null;
    const previousFrame = previous || recent[0];
    const difference = (candidate, baseline) => candidate.fingerprint.reduce((n, gray, i) =>
      n + Math.abs(gray - baseline.fingerprint[i]), 0) / candidate.fingerprint.length;
    const candidates = recent.slice(1).filter(frame => frame.faces > 0 && frame.quality >= minimumQuality && difference(frame, previousFrame) >= 12 && alreadyKept.every(other => difference(frame, other) >= 9));
    if (candidates.length < 2) return null;
    return candidates.reduce((best, frame) => frame.quality > best.quality ? frame : best);
  }

  async photo() {
    const video = this.video;
    if (!this.cameraReady || !this.media.camera.stream || video.readyState < 2) return null;
    const stream = this.media.camera.stream;
    let best = null;
    for (let i = 0; i < 3; i++) {
      if (this.media.camera.stream !== stream || !this.want.camera) return null;
      const frame = this.frame();
      if (frame && (!best || frame.quality > best.quality)) best = frame;
      if (i < 2) await new Promise(resolve => setTimeout(resolve, 100));
    }
    return best;
  }
}
