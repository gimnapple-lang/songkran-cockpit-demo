"use strict";

// The user-supplied startup layout lives in a shadow root so its styles stay on the homepage.
(() => {
  const template = document.createElement("template");
  template.innerHTML = `<style>
    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
      user-select: none;
      -webkit-font-smoothing: antialiased;
    }

    :host {
      background-color: var(--page);
      display: flex;
      justify-content: center;
      align-items: center;
      font-family: var(--font-sans);
    }

    /* 车机外框与屏幕容器，尺寸由共用画布提供 */
    .bezel {
      width: 100%;
      height: 100%;
      background: var(--frame);
      border-radius: var(--frame-radius);
      padding: var(--frame-padding);
      box-shadow: var(--frame-shadow);
      display: flex;
      flex-direction: column;
    }

    .screen {
      position: relative;
      width: 100%;
      height: 100%;
      background: var(--screen);
      border-radius: var(--screen-radius);
      overflow: hidden;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      color: var(--text-primary);
    }

    /* 背景动态流体光环画布 */
    #wallpaper-canvas {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      z-index: 0;
      pointer-events: none;
    }

    /* 1. 顶部状态栏 */
    .status-bar {
      position: relative;
      z-index: 10;
      height: var(--status-bar-height);
      padding: 10px 26px 0;
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 14px;
      font-weight: 500;
      letter-spacing: 0.3px;
    }

    .status-left,
    .status-right {
      display: flex;
      align-items: center;
      gap: 18px;
      flex: 1;
    }

    .status-right {
      justify-content: flex-end;
    }

    .avatar-btn {
      width: 28px;
      height: 28px;
      border-radius: 50%;
      background: rgba(255, 255, 255, 0.16);
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      transition: background 0.2s;
    }

    .avatar-btn:hover {
      background: rgba(255, 255, 255, 0.28);
    }

    .status-item {
      display: flex;
      align-items: center;
      gap: 6px;
      color: rgba(255, 255, 255, 0.9);
    }

    .status-time {
      font-size: 15px;
      font-weight: 600;
      color: #ffffff;
      letter-spacing: 0.5px;
    }

    /* 2. 中部留白交互区（用于手势或展示中心视觉） */
    .center-stage {
      position: relative;
      z-index: 5;
      flex: 1;
    }

    /* 3. 底部四大功能卡片区 */
    :host([festival]) .cards-deck, :host([choosing]) .cards-deck { visibility: hidden; }
    .cards-deck {
      position: relative;
      z-index: 10;
      padding: 0 24px 12px;
      display: grid;
      grid-template-columns: 1.05fr 1.15fr 1.05fr 1fr;
      gap: 14px;
      height: 156px;
    }

    .card {
      background: var(--bg-card);
      backdrop-filter: blur(var(--card-blur));
      -webkit-backdrop-filter: blur(var(--card-blur));
      border: 1px solid var(--border-card);
      border-radius: var(--panel-radius);
      padding: 12px 16px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      transition: transform 0.2s ease, background 0.2s ease;
    }

    .card:hover {
      background: var(--bg-card-hover);
    }

    .card-title {
      font-size: 12px;
      color: var(--text-secondary);
      font-weight: 400;
    }

    /* 卡片 1：常用应用 */
    .app-grid {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 6px;
    }

    .app-icon {
      width: 52px;
      height: 52px;
      border-radius: 13px;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      transition: transform 0.18s ease;
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.28);
    }

    .app-icon:hover {
      transform: scale(1.06);
    }

    .app-icon:active {
      transform: scale(0.95);
    }

    /* 音乐图标 (黄底绿音符) */
    .icon-music {
      background: linear-gradient(145deg, #ffe234, #f5c400);
    }

    /* 商城/应用市场图标 (红底白手提袋) */
    .icon-store {
      background: linear-gradient(145deg, #f44336, #d32f2f);
    }

    /* 浏览器/资讯卡片图标 (浅灰底蓝框) */
    .icon-browser {
      background: linear-gradient(145deg, #f3f5f8, #dce2ec);
    }

    /* 微信图标 (绿底双气泡) */
    .icon-wechat {
      background: linear-gradient(145deg, #2be06b, #1aad19);
    }

    /* 卡片 2：媒体播放与收音机 */
    .media-card {
      flex-direction: row;
      align-items: center;
      gap: 12px;
      padding: 12px 14px;
    }

    .media-left {
      flex: 1;
      height: 100%;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
    }

    .media-info {
      display: flex;
      align-items: center;
      gap: 12px;
      margin-top: 2px;
    }

    .album-placeholder {
      position: relative;
      overflow: hidden;
      width: 48px;
      height: 48px;
      border-radius: 10px;
      background: rgba(255, 255, 255, 0.08);
      display: flex;
      align-items: center;
      justify-content: center;
      color: rgba(255, 255, 255, 0.7);
    }

    .album-cover-img {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
    }

    .album-cover-img[hidden] {
      display: none;
    }

    .media-controls {
      display: flex;
      align-items: center;
      gap: 20px;
    }

    .ctrl-btn {
      background: none;
      border: none;
      color: rgba(255, 255, 255, 0.85);
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 4px;
      border-radius: 50%;
      transition: all 0.15s;
    }

    .ctrl-btn:hover {
      color: #ffffff;
      background: rgba(255, 255, 255, 0.1);
    }

    .media-status {
      font-size: 12px;
      color: var(--text-secondary);
      margin-bottom: 4px;
    }

    .media-right {
      width: 84px;
      height: 100%;
      border-left: 1px solid rgba(255, 255, 255, 0.08);
      padding-left: 12px;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 8px;
      cursor: pointer;
    }

    .radio-icon {
      width: 52px;
      height: 52px;
      border-radius: 13px;
      background: linear-gradient(145deg, #ff5e5e, #e53935);
      display: flex;
      align-items: center;
      justify-content: center;
      box-shadow: 0 4px 12px rgba(229, 57, 53, 0.35);
    }

    .radio-label {
      font-size: 12px;
      color: var(--text-secondary);
      display: flex;
      align-items: center;
      gap: 3px;
    }

    /* 卡片 3：天气卡片 (晴空蓝渐变) */
    .weather-card {
      background: linear-gradient(135deg, #2b6cb0 0%, var(--accent-blue) 55%, #60a5fa 100%);
      border: 1px solid rgba(255, 255, 255, 0.22);
      flex-direction: row;
      justify-content: space-between;
      padding: 14px 18px;
      position: relative;
      overflow: hidden;
    }

    .weather-card::after {
      content: "";
      position: absolute;
      right: -20px;
      bottom: -30px;
      width: 130px;
      height: 130px;
      background: radial-gradient(circle, rgba(255, 255, 255, 0.25) 0%, transparent 70%);
      pointer-events: none;
    }

    .weather-left {
      display: flex;
      flex-direction: column;
      justify-content: space-between;
    }

    .weather-city {
      font-size: 13px;
      color: rgba(255, 255, 255, 0.9);
      font-weight: 500;
    }

    .weather-temp-row {
      display: flex;
      align-items: center;
      gap: 10px;
      margin-bottom: 2px;
    }

    .weather-temp {
      font-size: 46px;
      font-weight: 300;
      line-height: 1;
      letter-spacing: -1px;
    }

    .weather-temp sup {
      font-size: 18px;
      font-weight: 400;
      vertical-align: super;
    }

    .weather-right {
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      align-items: flex-end;
      text-align: right;
      font-size: 12px;
      color: rgba(255, 255, 255, 0.92);
    }

    .weather-badge {
      background: rgba(255, 255, 255, 0.2);
      padding: 3px 8px;
      border-radius: 6px;
      font-size: 11px;
      backdrop-filter: blur(4px);
    }

    /* 卡片 4：日历卡片 */
    .calendar-card {
      align-items: center;
      justify-content: space-between;
      text-align: center;
      padding: 14px 16px;
    }

    .cal-week {
      font-size: 13px;
      color: rgba(255, 255, 255, 0.85);
    }

    .cal-day {
      font-size: 38px;
      font-weight: 500;
      line-height: 1.1;
      color: #ffffff;
    }

    .cal-lunar {
      font-size: 12px;
      color: var(--text-secondary);
    }

    /* 4. 底部 Dock 栏 */
    .dock-bar {
      position: relative;
      z-index: 10;
      height: 54px;
      padding: 0 34px;
      background: var(--dock);
      backdrop-filter: blur(var(--dock-blur));
      border-top: 1px solid var(--divider);
      display: flex;
      align-items: center;
      justify-content: space-between;
    }

    .dock-group {
      display: flex;
      align-items: center;
      gap: 28px;
    }

    .dock-btn {
      background: none;
      border: none;
      color: var(--icon-ink);
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      width: 36px;
      height: 36px;
      border-radius: var(--control-radius);
      transition: all 0.18s ease;
    }

    .dock-btn:hover {
      color: #ffffff;
      background: rgba(255, 255, 255, 0.1);
    }

    .dock-btn.active {
      color: #ffffff;
    }

    /* 中央空调温度控制 */
    .hvac-control {
      display: flex;
      align-items: center;
      gap: 14px;
    }

    .temp-arrow {
      background: none;
      border: none;
      color: rgba(255, 255, 255, 0.55);
      cursor: pointer;
      padding: 6px;
      display: flex;
      align-items: center;
      justify-content: center;
      transition: color 0.15s, transform 0.15s;
    }

    .temp-arrow:hover {
      color: #ffffff;
      transform: scale(1.15);
    }

    .temp-display {
      font-size: 24px;
      font-weight: 500;
      color: #ffffff;
      min-width: 68px;
      text-align: center;
      font-variant-numeric: tabular-nums;
      letter-spacing: 0.5px;
    }

    .temp-display sup {
      font-size: 13px;
      font-weight: 400;
      color: rgba(255, 255, 255, 0.8);
    }

    [role="button"]:focus-visible, button:focus-visible {
      outline: 2px solid var(--accent);
      outline-offset: 3px;
    }

    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after { transition: none; animation: none; }
    }
  </style>

  <div class="bezel">
    <div class="screen">
      <!-- 流体光环动态背景 -->
      <canvas id="wallpaper-canvas"></canvas>

      <!-- 顶部状态栏 -->
      <header class="status-bar">
        <div class="status-left">
          <div class="avatar-btn" title="驾驶员账户">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
              <path d="M12 12c2.7 0 4.8-2.1 4.8-4.8S14.7 2.4 12 2.4 7.2 4.5 7.2 7.2 9.3 12 12 12zm0 2.4c-3.2 0-9.6 1.6-9.6 4.8v2.4h19.2v-2.4c0-3.2-6.4-4.8-9.6-4.8z"/>
            </svg>
          </div>
          <!-- 小艺语音助手图标 -->
          <div class="status-item" title="智慧助手">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
              <circle cx="12" cy="12" r="8" stroke-opacity="0.85"/>
              <path d="M8.5 11.5c1-1.5 2.5-1.5 3.5 0s2.5 1.5 3.5 0" stroke-linecap="round"/>
            </svg>
          </div>
          <!-- 车外温度 -->
          <div class="status-item">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
              <path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"/>
            </svg>
            <span>32°C</span>
          </div>
        </div>

        <!-- 中央时钟 -->
        <div class="status-time" id="clock">17:25</div>

        <div class="status-right">
          <!-- 蓝牙 -->
          <div class="status-item" title="蓝牙已连接">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <polyline points="6.5 6.5 17.5 17.5 12 23 12 1 17.5 6.5 6.5 17.5"/>
            </svg>
          </div>
          <!-- Wi-Fi -->
          <div class="status-item" title="Wi-Fi">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M5 12.55a11 11 0 0 1 14.08 0"/>
              <path d="M1.42 9a16 16 0 0 1 21.16 0"/>
              <path d="M8.53 16.11a6 6 0 0 1 6.95 0"/>
              <circle cx="12" cy="20" r="1" fill="currentColor"/>
            </svg>
          </div>
          <!-- 4G 信号 -->
          <div class="status-item" title="4G 移动网络">
            <span style="font-size: 10px; font-weight: 700; margin-right: -3px; transform: translateY(-3px);">4G</span>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
              <rect x="3" y="16" width="3" height="5" rx="1"/>
              <rect x="8" y="12" width="3" height="9" rx="1"/>
              <rect x="13" y="8" width="3" height="13" rx="1"/>
              <rect x="18" y="4" width="3" height="17" rx="1"/>
            </svg>
          </div>
        </div>
      </header>

      <!-- 中部主视觉空间 -->
      <main class="center-stage"></main>

      <!-- 底部信息与快捷应用卡片 -->
      <section class="cards-deck">
        <!-- 1. 常用应用 -->
        <div class="card">
          <div class="card-title">常用应用</div>
          <div class="app-grid">
            <!-- 音乐 -->
            <div class="app-icon icon-music" title="华为音乐">
              <svg width="28" height="28" viewBox="0 0 24 24" fill="#16a34a">
                <path d="M12 3v10.55c-.59-.34-1.27-.55-2-.55-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4V7h4V3h-6z"/>
              </svg>
            </div>
            <!-- 应用市场 -->
            <div class="app-icon icon-store" title="应用市场">
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M6 7h12l1 12H5L6 7z" fill="rgba(255,255,255,0.9)"/>
                <path d="M9 7V5a3 3 0 0 1 6 0v2" stroke="#ffffff" stroke-width="2.2"/>
                <path d="M9.5 11.5c1 1.5 4 1.5 5 0" stroke="#e53935" stroke-width="2"/>
              </svg>
            </div>
            <!-- 智慧搜索/浏览器 -->
            <div class="app-icon icon-browser" title="智慧服务">
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none">
                <rect x="4" y="4" width="16" height="16" rx="3" stroke="#2563eb" stroke-width="2.2"/>
                <circle cx="9" cy="9" r="1.5" fill="#2563eb"/>
                <path d="M9 12v4" stroke="#2563eb" stroke-width="2.2" stroke-linecap="round"/>
              </svg>
            </div>
            <!-- 车载微信 -->
            <div class="app-icon icon-wechat" title="微信">
              <svg width="30" height="30" viewBox="0 0 24 24" fill="#ffffff">
                <path d="M9.5 4C5.36 4 2 6.69 2 10c0 1.89 1.08 3.56 2.78 4.66L4 17l2.5-1.18c.95.25 1.96.38 3 .38.34 0 .68-.02 1.01-.06A5.48 5.48 0 0 1 10 14c0-3.31 3.13-6 7-6 .34 0 .67.02 1 .07C17.24 5.72 13.73 4 9.5 4zm-2.75 4.75a1 1 0 1 1 0-2 1 1 0 0 1 0 2zm5.5 0a1 1 0 1 1 0-2 1 1 0 0 1 0 2z"/>
                <path d="M17 9.5c-3.31 0-6 2.15-6 4.8 0 2.65 2.69 4.8 6 4.8.71 0 1.39-.1 2.02-.28L21 20l-.55-1.85C21.99 17.28 23 15.88 23 14.3c0-2.65-2.69-4.8-6-4.8zm-2 3.8a.85.85 0 1 1 0-1.7.85.85 0 0 1 0 1.7zm4 0a.85.85 0 1 1 0-1.7.85.85 0 0 1 0 1.7z"/>
              </svg>
            </div>
          </div>
        </div>

        <!-- 2. 音乐播放 + 收音机 -->
        <div class="card media-card">
          <div class="media-left">
            <div class="media-info">
              <div class="album-placeholder" id="album-cover">
                <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M12 3v10.55c-.59-.34-1.27-.55-2-.55-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4V7h4V3h-6z"/>
                </svg>
                <img class="album-cover-img" id="album-cover-img" alt="" hidden>
              </div>
              <div class="media-controls">
                <button class="ctrl-btn" id="play-btn" title="播放/暂停">
                  <svg id="play-icon" width="22" height="22" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M8 5v14l11-7z"/>
                  </svg>
                </button>
                <button class="ctrl-btn" title="下一首">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M6 18l8.5-6L6 6v12zM16 6v12h2V6h-2z"/>
                  </svg>
                </button>
              </div>
            </div>
            <div class="media-status" id="media-text">当前没有播放内容</div>
          </div>

          <div class="media-right" title="打开收音机">
            <div class="radio-icon">
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2" stroke-linecap="round">
                <circle cx="12" cy="12" r="2" fill="#ffffff"/>
                <path d="M16.24 7.76a6 6 0 0 1 0 8.49m-8.48-.01a6 6 0 0 1 0-8.49m11.31-2.82a10 10 0 0 1 0 14.14m-14.14 0a10 10 0 0 1 0-14.14"/>
              </svg>
            </div>
            <div class="radio-label">
              <span>收音机</span>
              <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor">
                <path d="M7 10l5 5 5-5z"/>
              </svg>
            </div>
          </div>
        </div>

        <!-- 3. 天气卡片 -->
        <div class="card weather-card">
          <div class="weather-left">
            <div class="weather-city">番禺区</div>
            <div class="weather-temp-row">
              <div class="weather-temp">32<sup>°C</sup></div>
              <!-- 多云太阳图标 -->
              <svg width="42" height="36" viewBox="0 0 48 40" fill="none">
                <circle cx="31" cy="15" r="8" fill="#FBBF24"/>
                <path d="M15 33h18a8 8 0 0 0 1.4-15.88A11 11 0 0 0 13.3 15.2 7.5 7.5 0 0 0 15 33Z" fill="#FFFFFF" fill-opacity="0.95"/>
              </svg>
            </div>
          </div>
          <div class="weather-right">
            <div>34°C / 24°C</div>
            <div>多云 空气优</div>
            <div class="weather-badge">高温黄色预警</div>
          </div>
        </div>

        <!-- 4. 日期卡片 -->
        <div class="card calendar-card">
          <div class="cal-week">星期二</div>
          <div class="cal-day">7</div>
          <div class="cal-lunar">乙巳蛇年八月十六</div>
        </div>
      </section>

      <!-- 底部 Dock 控制栏 -->
      <nav class="dock-bar">
        <div class="dock-group">
          <!-- 主页 (实心激活状态) -->
          <button class="dock-btn active" title="主页">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor">
              <path d="M12 3L4 9v12h5v-7h6v7h5V9l-8-6z"/>
            </svg>
          </button>
          <!-- 家庭相册 -->
          <button class="dock-btn" title="家庭相册">
            <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
              <rect x="3" y="4" width="18" height="16" rx="3"/>
              <circle cx="8.5" cy="9" r="1.5"/>
              <path d="m4 17 5-4 3 2 3-3 5 5"/>
            </svg>
          </button>
          <!-- 车辆设置 -->
          <button class="dock-btn" title="车辆设置">
            <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
              <circle cx="12" cy="12" r="3"/>
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>
            </svg>
          </button>
          <!-- 地图导航 -->
          <button class="dock-btn" title="导航">
            <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round">
              <polygon points="3 11 22 2 13 21 11 13 3 11"/>
            </svg>
          </button>
          <!-- 音乐 -->
          <button class="dock-btn" title="音乐">
            <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
              <path d="M9 18V5l12-2v13"/>
              <circle cx="6" cy="18" r="3"/>
              <circle cx="18" cy="16" r="3"/>
            </svg>
          </button>
          <!-- 座椅加热/通风 -->
          <button class="dock-btn" title="座椅控制">
            <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
              <path d="M7 5v10a3 3 0 0 0 3 3h8"/>
              <path d="M11 5v8a1 1 0 0 0 1 1h6"/>
            </svg>
          </button>
        </div>

        <!-- 中央空调温度调节 -->
        <div class="hvac-control">
          <button class="temp-arrow" id="temp-down" title="降低温度">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
              <path d="M15 19l-7-7 7-7v14z"/>
            </svg>
          </button>
          <div class="temp-display" id="temp-val">26.5<sup>°</sup></div>
          <button class="temp-arrow" id="temp-up" title="升高温度">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
              <path d="M9 5l7 7-7 7V5z"/>
            </svg>
          </button>
        </div>

        <div class="dock-group">
          <!-- 360全景影像 -->
          <button class="dock-btn" title="360全景影像">
            <svg width="24" height="24" viewBox="0 0 28 24" fill="none" stroke="currentColor" stroke-width="1.7">
              <text x="14" y="13" text-anchor="middle" fill="currentColor" stroke="none" font-size="9.5" font-weight="600">360</text>
              <path d="M4 13c0 3.2 4.5 5.5 10 5.5s10-2.3 10-5.5" stroke-linecap="round"/>
              <path d="M21 16l3-2.5-2.5-2" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
          </button>
          <!-- 车身控制 -->
          <button class="dock-btn" title="车控">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <path d="M3 14l2.5-4.5C6.2 8.3 7.4 7.5 8.8 7.5h6.4c1.4 0 2.6.8 3.3 2L21 14v3h-2a2 2 0 1 1-4 0H9a2 2 0 1 1-4 0H3v-3z"/>
            </svg>
          </button>
          <!-- 前挡风玻璃除雾 -->
          <button class="dock-btn" title="前窗除雾">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <path d="M4 15c2-4 14-4 16 0l-2.5 4h-11L4 15z"/>
              <path d="M8 11c0-1.5 1-2.5 0-4"/>
              <path d="M12 11c0-1.5 1-2.5 0-4"/>
              <path d="M16 11c0-1.5 1-2.5 0-4"/>
            </svg>
          </button>
          <!-- 空调内循环 -->
          <button class="dock-btn" title="空气内循环">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <path d="M4 14h14a3 3 0 0 0 0-6H9"/>
              <polyline points="12 5 9 8 12 11"/>
            </svg>
          </button>
          <!-- 外循环/新风 -->
          <button class="dock-btn" title="空气外循环">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <path d="M19 10H9a4 4 0 0 0 0 8h9"/>
              <polyline points="15 15 18 18 15 21"/>
            </svg>
          </button>
          <!-- 音量调节 -->
          <button class="dock-btn" title="媒体音量">
            <svg width="21" height="21" viewBox="0 0 24 24" fill="currentColor">
              <path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z"/>
            </svg>
          </button>
        </div>
      </nav>

    </div>
  </div>`;

  function createWallpaper(canvas) {
    const ctx = canvas.getContext("2d");
    const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
    let width = 0, height = 0, time = 0, frame = 0;
    let visible = false;

    function resize() {
      if (!visible || !ctx) return;
      const { clientWidth: w, clientHeight: h } = canvas.parentElement;
      if (!w || !h) return;
      const dpr = devicePixelRatio || 1;
      width = w;
      height = h;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (reducedMotion.matches || !frame) drawWallpaper();
    }

    function drawWallpaper() {
      frame = 0;
      if (!visible || !width || !height) return;
      time = reducedMotion.matches ? 0.015 : time + 0.015;

      // 深邃星空底色
      ctx.fillStyle = '#02040a';
      ctx.fillRect(0, 0, width, height);

      const cx = width * 0.5;
      const horizonY = height * 0.44;
      const ringRadius = Math.min(width, height) * 0.255;
      const ringThickness = ringRadius * 0.22;

      // 1) 上半部分：同心声波细纹
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, width, horizonY);
      ctx.clip();

      // 中心微弱蓝白背光
      const bgGlow = ctx.createRadialGradient(cx, horizonY, ringRadius * 0.3, cx, horizonY, ringRadius * 2.1);
      bgGlow.addColorStop(0, 'rgba(130, 175, 255, 0.16)');
      bgGlow.addColorStop(0.55, 'rgba(35, 75, 160, 0.08)');
      bgGlow.addColorStop(1, 'rgba(2, 4, 10, 0)');
      ctx.fillStyle = bgGlow;
      ctx.fillRect(0, 0, width, horizonY);

      // 同心细光圈
      for (let i = 1; i <= 26; i++) {
        const r = ringRadius + i * 7.5 + Math.sin(time + i * 0.3) * 0.8;
        const alpha = Math.max(0, 0.16 - i * 0.0058);
        ctx.beginPath();
        ctx.arc(cx, horizonY, r, Math.PI, 0, false);
        ctx.strokeStyle = `rgba(165, 200, 255, ${alpha})`;
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      // 主发光白蓝圆环
      ctx.save();
      ctx.shadowColor = 'rgba(185, 215, 255, 0.75)';
      ctx.shadowBlur = 32;
      ctx.beginPath();
      ctx.arc(cx, horizonY, ringRadius, Math.PI, 0, false);
      ctx.strokeStyle = '#e8f1ff';
      ctx.lineWidth = ringThickness;
      ctx.lineCap = 'butt';
      ctx.stroke();
      ctx.restore();

      // 圆环内部纯黑遮罩（确保内部干净深邃）
      ctx.beginPath();
      ctx.arc(cx, horizonY, ringRadius - ringThickness * 0.5, Math.PI, 0, false);
      ctx.fillStyle = '#020307';
      ctx.fill();

      ctx.restore();

      // 2) 地平线水平光束
      const lineGrad = ctx.createLinearGradient(0, horizonY, width, horizonY);
      lineGrad.addColorStop(0, 'rgba(40, 90, 200, 0)');
      lineGrad.addColorStop(0.25, 'rgba(90, 150, 255, 0.45)');
      lineGrad.addColorStop(0.5, 'rgba(220, 238, 255, 0.95)');
      lineGrad.addColorStop(0.75, 'rgba(90, 150, 255, 0.45)');
      lineGrad.addColorStop(1, 'rgba(40, 90, 200, 0)');

      ctx.fillStyle = lineGrad;
      ctx.fillRect(0, horizonY - 1, width, 2.5);

      // 3) 下半部分：水波纹光影倒影
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, horizonY, width, height - horizonY);
      ctx.clip();

      // 底部深海蓝光晕
      const waterGlow = ctx.createRadialGradient(cx, horizonY + 30, 10, cx, horizonY + 80, ringRadius * 1.9);
      waterGlow.addColorStop(0, 'rgba(155, 195, 255, 0.38)');
      waterGlow.addColorStop(0.45, 'rgba(55, 105, 210, 0.16)');
      waterGlow.addColorStop(1, 'rgba(2, 4, 10, 0)');
      ctx.fillStyle = waterGlow;
      ctx.fillRect(0, horizonY, width, height - horizonY);

      // 逐行绘制波纹扫描线（模拟水面反射圆环的液态波动）
      const waterHeight = height - horizonY;
      const step = 3.2;
      for (let y = 2; y < waterHeight; y += step) {
        const progress = y / waterHeight; // 0 -> 1
        const fade = Math.pow(1 - progress, 1.35);

        // 映射回上半圆对应的半径位置
        const mirrorY = y * 0.85;
        if (mirrorY > ringRadius * 1.35) break;

        ctx.beginPath();
        const waveAmp = 2.5 + progress * 14;
        const freq = 0.045 - progress * 0.015;

        for (let x = cx - ringRadius * 1.9; x <= cx + ringRadius * 1.9; x += 6) {
          const dx = x - cx;
          const dist = Math.sqrt(dx * dx + mirrorY * mirrorY);

          // 判断是否落在圆环倒影带内
          const ringDelta = Math.abs(dist - ringRadius);
          let intensity = 0;
          if (ringDelta < ringThickness * 0.85) {
            intensity = 1 - ringDelta / (ringThickness * 0.85);
          }

          // 水波上下扰动
          const ripple =
            Math.sin(x * freq + time * 1.4 + y * 0.12) * waveAmp * 0.45 +
            Math.cos(x * 0.02 - time + y * 0.08) * waveAmp * 0.35;

          const drawY = horizonY + y + ripple * (0.3 + intensity * 0.7);
          if (x === cx - ringRadius * 1.9) {
            ctx.moveTo(x, drawY);
          } else {
            ctx.lineTo(x, drawY);
          }
        }

        // 水平渐变控制亮度集中于圆环倒影位置
        const rowGrad = ctx.createLinearGradient(cx - ringRadius * 1.7, 0, cx + ringRadius * 1.7, 0);
        const coreAlpha = (0.12 + 0.52 * fade) * (mirrorY < ringRadius * 1.08 ? 1 : 0.35);
        rowGrad.addColorStop(0, 'rgba(60, 115, 220, 0)');
        rowGrad.addColorStop(0.25, `rgba(120, 170, 255, ${coreAlpha * 0.7})`);
        rowGrad.addColorStop(0.5, `rgba(210, 230, 255, ${coreAlpha})`);
        rowGrad.addColorStop(0.75, `rgba(120, 170, 255, ${coreAlpha * 0.7})`);
        rowGrad.addColorStop(1, 'rgba(60, 115, 220, 0)');

        ctx.strokeStyle = rowGrad;
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }

      ctx.restore();
      if (!reducedMotion.matches) frame = requestAnimationFrame(drawWallpaper);
    }

    const observer = new ResizeObserver(resize);
    observer.observe(canvas.parentElement);
    reducedMotion.addEventListener("change", () => {
      if (!visible) return;
      cancelAnimationFrame(frame);
      drawWallpaper();
    });
    return next => {
      if (next === visible) return;
      visible = next;
      if (visible) resize();
      else {
        cancelAnimationFrame(frame);
        frame = 0;
      }
    };
  }

  class SongkranStartup extends HTMLElement {
    constructor() {
      super();
      const root = this.attachShadow({ mode: "open" });
      root.append(template.content.cloneNode(true));
      this.showWallpaper = createWallpaper(root.querySelector("#wallpaper-canvas"));
      this.temperature = root.querySelector("#temp-val");
      this.media = root.querySelector("#media-text");
      this.playButton = root.querySelector("#play-btn");
      this.playIcon = root.querySelector("#play-icon path");

      const bindings = [
        ['[title="智慧助手"]', "assistant-input", "", "和车内助手说话"],
        ['[title="华为音乐"]', "start-search", "music"],
        ['[title="智慧服务"]', "startup-apps"],
        ['[title="家庭相册"]', "page", "album"],
        ['[title="车辆设置"]', "open-permissions"],
        ['[title="主页"]', "page", "home"],
        ['[title="导航"]', "page", "service"],
        ['.dock-btn[title="音乐"]', "start-search", "music"],
        ['[title="下一首"]', "start-search", "music"],
        ['[title="媒体音量"]', "startup-audio"],
        ["#play-btn", "startup-play"],
        ["#temp-down", "temperature", "-.5"],
        ["#temp-up", "temperature", ".5"],
      ];
      for (const [selector, action, value, label] of bindings) {
        this.bind(root.querySelector(selector), action, value, label);
      }
      for (const title of ["驾驶员账户", "应用市场", "微信", "打开收音机", "座椅控制", "360全景影像",
        "车控", "前窗除雾", "空气内循环", "空气外循环"]) {
        this.bind(root.querySelector('[title="' + title + '"]'), "startup-unavailable", title);
      }
    }

    bind(element, action, value = "", label = element.title) {
      element.setAttribute("aria-label", label);
      const activate = () => this.dispatchEvent(new CustomEvent("startup-action", { detail: { action, value } }));
      element.addEventListener("click", activate);
      if (element.tagName === "BUTTON") return;
      element.tabIndex = 0;
      element.setAttribute("role", "button");
      element.addEventListener("keydown", event => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        activate();
      });
    }

    present({ visible, blocked, festival, choosing, temperature, trackName, trackCover, paused }) {
      this.hidden = !visible;
      this.inert = blocked;
      this.toggleAttribute("festival", festival);
      this.toggleAttribute("choosing", choosing);
      this.showWallpaper(visible);
      if (!visible) return;
      this.temperature.firstChild.nodeValue = temperature.toFixed(1);
      this.media.textContent = trackName
        ? (paused ? "已暂停 · " : "正在播放 · ") + trackName
        : "当前没有播放内容";
      const coverEl = this.shadowRoot.getElementById("album-cover-img");
      if (coverEl) {
        if (trackCover) {
          if (coverEl.getAttribute("src") !== trackCover) {
            coverEl.src = trackCover;
            coverEl.onerror = () => { coverEl.hidden = true; };
          }
          coverEl.hidden = false;
        } else {
          coverEl.hidden = true;
          coverEl.removeAttribute("src");
        }
      }
      this.playIcon.setAttribute("d", trackName && !paused
        ? "M6 19h4V5H6v14zm8-14v14h4V5h-4z" : "M8 5v14l11-7z");
      this.playButton.setAttribute("aria-label", trackName
        ? (paused ? "继续播放音乐" : "暂停音乐") : "找音乐");
    }
  }

  customElements.define("songkran-startup", SongkranStartup);
})();
