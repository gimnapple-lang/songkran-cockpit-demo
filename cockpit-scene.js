"use strict";

// Draw in cockpit coordinates, before the viewport scales the frame.
function paintCockpitScene(canvas, driving, vehicles) {
  const { clientWidth: w, clientHeight: h } = canvas;
  const pixelRatio = Math.min(devicePixelRatio || 1, 2);
  if (!w || !h) return;
  canvas.width = Math.round(w * pixelRatio);
  canvas.height = Math.round(h * pixelRatio);
  const ctx = canvas.getContext("2d");
  ctx.scale(pixelRatio, pixelRatio);
  const theme = getComputedStyle(canvas);
  const skyBase = theme.getPropertyValue("--screen").trim();
  const routeAccent = theme.getPropertyValue("--accent-blue").trim();
  const horizon = h * .397;

  function fillPath(points, fill, stroke, width = 1) {
    ctx.beginPath();
    points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
    ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = width; ctx.stroke(); }
  }

  const sky = ctx.createLinearGradient(0, 0, 0, h);
  [[0, skyBase], [.19, "#080e19"], [.36, "#14223a"], [.43, "#2b4161"], [.50, "#101622"], [1, "#0d1118"]]
    .forEach(([stop, color]) => sky.addColorStop(stop, color));
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);
  const glow = ctx.createRadialGradient(w * .53, horizon, w * .02, w * .53, horizon, w * .58);
  glow.addColorStop(0, "#a6d5ff29");
  glow.addColorStop(1, "#02040900");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h * .51);

  let seed = 53;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 210; i++) {
    const x = random() * w, y = random() * horizon * .93;
    const size = random();
    ctx.fillStyle = "rgba(171,205,249," + (.15 + size * .46) * (1 - y / horizon * .57) + ")";
    ctx.beginPath();
    ctx.arc(x, y, size * (i % 21 === 0 ? 1.85 : .94) + .18, 0, Math.PI * 2);
    ctx.fill();
  }

  // Low relief and lights define the horizon through the windscreen.
  const ridge = [[0, horizon - h * .021]];
  for (let i = 0; i < 21; i++) {
    const x = i * w / 20;
    const y = horizon - h * (random() * .023 + .009) + Math.sin(i * .6) * h * .014;
    ridge.push([x, y]);
  }
  fillPath([...ridge, [w, h * .56], [0, h * .56]], "#182743");
  const ground = ctx.createLinearGradient(0, horizon, 0, h);
  ground.addColorStop(0, "#1c2029");
  ground.addColorStop(.24, "#151820");
  ground.addColorStop(1, "#0e1014");
  fillPath([[0, horizon + h * .035], [w, horizon + h * .05], [w, h], [0, h]], ground);
  for (let i = 0; i < 50; i++) {
    ctx.fillStyle = i % 5 === 0 ? "#a8c6ed92" : "#516b95a8";
    ctx.fillRect(random() * w, horizon + random() * h * .035, 1 + random() * 1.8, 1);
  }

  function roadPoint(t, lane) {
    const center = .285 + .31 * t + .16 * t * t;
    return [(center + lane * (Math.pow(t, 1.22) * 1.50 + .025)) * w, (.411 + t * .67) * h];
  }
  const path = (lane, start = 0, end = 1, steps = 38) =>
    Array.from({ length: steps + 1 }, (_, i) => roadPoint(start + (end - start) * i / steps, lane));
  const road = ctx.createLinearGradient(0, h * .40, 0, h);
  road.addColorStop(0, "#222935");
  road.addColorStop(.42, "#181c25");
  road.addColorStop(1, "#101319");
  fillPath([...path(-.50), ...path(.50).reverse()], road);
  for (const side of [-1, 1]) {
    fillPath([...path(side * .52), ...path(side * .50).reverse()], "#a5c7ff17");
    fillPath([...path(side * .496), ...path(side * .491).reverse()], "#94aedd69");
  }
  for (const lane of [-.25, 0, .25]) {
    for (let start = .02; start < 1; start += .035 + start * .065) {
      const end = Math.min(1, start + .016 + start * .04);
      const color = lane === 0 ? "#86a4cf83" : "#6787b477";
      fillPath([...path(lane - .002, start, end, 5), ...path(lane + .002, start, end, 5).reverse()], color);
    }
  }
  if (driving) {
    const routeGlow = ctx.createLinearGradient(0, h * .42, 0, h * .90);
    routeGlow.addColorStop(0, routeAccent + "18");
    routeGlow.addColorStop(1, routeAccent + "72");
    fillPath([...path(.123, .10, .86), ...path(.128, .10, .86).reverse()], routeGlow);
  }

  function car(t, lane, paint, primary = false) {
    const [x, y] = roadPoint(t, lane);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(.22);
    const unit = Math.min(w, 1.95 * h) * (.06 + t * .26) / 85;
    ctx.scale(unit, unit);
    ctx.shadowColor = "#000c";
    ctx.shadowBlur = 11;
    ctx.beginPath();
    ctx.ellipse(0, 3, 33, 11, 0, 0, Math.PI * 2);
    ctx.fillStyle = "#040915ca";
    ctx.fill();
    ctx.shadowBlur = 0;

    if (primary) {
      ctx.strokeStyle = routeAccent + "9e";
      ctx.lineWidth = .8;
      ctx.beginPath();
      ctx.ellipse(0, 4, 36, 14, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    fillPath([[-25,-4],[-20,8],[20,13],[30,2],[25,-5]], paint.side, "#0b1324", 1.1);
    fillPath([[-29,-5],[-26,-11],[-3,-16],[24,-12],[31,-6],[26,2],[-24,1]], paint.shell);
    fillPath([[-15,-10],[-7,-20],[14,-18],[23,-12],[18,-5],[-6,-5]], paint.roof);
    fillPath([[-14,-10],[-6,-18],[12,-17],[17,-13],[-5,-13]], "#273d58");
    fillPath([[-4,-12],[18,-12],[21,-8],[16,-6],[-4,-7]], "#102337");
    fillPath([[-27,-8],[-20,-10],[-21,-7],[-28,-5]], "#b4e5fd");
    fillPath([[25,-9],[30,-6],[29,-3],[24,-5]], "#dc5b68");
    ctx.fillStyle = "#0b1423";
    for (const wheel of [[-18,6],[18,10]]) {
      ctx.beginPath();
      ctx.ellipse(wheel[0], wheel[1], 4.2, 4.9, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
  const palettes = {
    amber: { shell: "#a78a72", roof: "#c4a683", side: "#726050" },
    mist: { shell: "#627e96", roof: "#87a3b9", side: "#3c5067" },
    ice: { shell: "#cdd8e2", roof: "#f0f1f1", side: "#7692ab" },
  };
  for (const { position, lane, palette, primary, wideOnly } of vehicles) {
    if (!wideOnly || w > 670) car(position, lane, palettes[palette], primary);
  }

  const vignette = ctx.createRadialGradient(w * .54, h * .54, w * .12, w * .52, h * .53, w * .68);
  vignette.addColorStop(0, "#05091600");
  vignette.addColorStop(1, "#060c19ab");
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, w, h);
}


// Stylised junction for the demo. Only a supplied turn may select a branch.
// t is projected depth (0 at the horizon, 1 at the near edge).
function paintNavigationScene(canvas, turn) {
  const W = 1336, H = 704, horizon = 225;
  const scale = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = W * scale;
  canvas.height = H * scale;
  const g = canvas.getContext("2d");
  g.scale(scale, scale);
  const gradient = (y1, y2, stops) => {
    const fill = g.createLinearGradient(0, y1, 0, y2);
    stops.forEach(([stop, color]) => fill.addColorStop(stop, color));
    return fill;
  };
  function path(points, fill, stroke, width = 1) {
    g.beginPath();
    points.forEach(([x,y], i) => i ? g.lineTo(x,y) : g.moveTo(x,y));
    if (fill) { g.fillStyle = fill; g.closePath(); g.fill(); }
    if (stroke) { g.strokeStyle = stroke; g.lineWidth = width; g.stroke(); }
  }
  function glow(x, y, radius, color) {
    const gradient = g.createRadialGradient(x, y, 0, x, y, radius);
    gradient.addColorStop(0, color);
    gradient.addColorStop(1, "transparent");
    g.fillStyle = gradient;
    g.fillRect(x-radius, y-radius, 2*radius, 2*radius);
  }
  let seed = 67;
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  g.fillStyle = gradient(0, H, [[0,"#060b15"],[.19,"#182a48"],[.32,"#506687"],[.40,"#172235"],[1,"#090f1a"]]);
  g.fillRect(0,0,W,H);
  glow(W/2,horizon,500,"#528cca42");
  for (let i = 0; i < 260; i++) {
    g.fillStyle = "rgba(185,210,255," + rand() * .5 + ")";
    g.fillRect(rand()*W,rand()*horizon,1,1);
  }
  // Layered silhouettes and lit façades just beyond the highway.
  for (let layer = 0; layer < 3; layer++) {
    const base = horizon + 10 + layer * 32;
    for (let x = -30; x < W;) {
      const w = Math.floor((13 + rand()*20)*(1+layer*.72));
      const y = Math.floor(base - 18 - rand() * (34 + layer*18 + 94*Math.pow(Math.abs(x-W/2)/(W/2),2)));
      g.fillStyle = ["#304564","#1d314d","#111f33"][layer];
      g.fillRect(x,y,w,base-y+48);
      g.fillStyle = "#02091644";
      g.fillRect(x,y,w*.3,base-y+48);
      g.fillStyle = "#94bcff37";
      g.fillRect(x,y,w,1);
      const step = 4 + layer*2;
      for (let j=x+3; j<x+w-2; j+=step) {
        for (let k=y+4; k<base; k+=step) {
          if (rand()<.64) continue;
          g.fillStyle = rand()<.12 ? "#ffe7b898" : rand()<.5 ? "#96cfff82" : "#6587b13d";
          g.fillRect(j,k,step*.49,1.4);
        }
      }
      x+=w+rand()*4;
    }
  }
  // Ground the vanishing point in haze and soften the ends of the buildings.
  g.fillStyle = gradient(horizon-35,horizon+230,[
    [0,"#253d5900"],[.14,"#47678abe"],[.28,"#253d5ad6"],[.64,"#111e31"],[1,"#0a111f00"]
  ]);
  g.fillRect(0,horizon-35,W,265);
  for (let i=0; i<360; i++) {
    const x=rand()*W, y=horizon+rand()*65;
    g.fillStyle = i%5 ? "#9bbeee83" : "#ffd696bf";
    g.fillRect(x,y,1+rand()*2,1);
  }
  // The two carriageways share the approach and separate at the gore.
  const fork = Boolean(turn);
  if (turn === "left") { g.translate(W,0); g.scale(-1,1); }
  const point = (t, lane, side=1) => {
    const spread = fork ? Math.pow(Math.max(0,1-t/.46),2.1) * 285 : 0;
    const stride = 4 + 153*t;
    return [W/2 + lane*stride + side*spread, horizon+(H-horizon)*t];
  };
  const section = (a,b,side=1,near=1,far=0) => {
    const points = [];
    for (let i=0;i<=40;i++) points.push(point(near+(far-near)*i/40,a,side));
    for (let i=40;i>=0;i--) points.push(point(near+(far-near)*i/40,b,side));
    return points;
  };
  const asphalt = gradient(horizon,H,[[0,"#455971"],[.18,"#344257"],[.55,"#252f42"],[1,"#161e2d"]]);
  const rail = gradient(horizon,H,[[0,"#8190a6"],[.34,"#465771"],[1,"#1d293b"]]);
  const offset = fork ? -.5 : 0;
  for (const side of [-1,1]) {
    const strip = (a,b,color,near,far) => path(section(offset+side*a,offset+side*b,side,near,far),color);
    const width = fork ? 2 : 2.5;
    strip(0,width+.24,asphalt);
    strip(width+.22,width+.59,rail);
    strip(width+.25,width+.30,"#192331");
    strip(width+.46,width+.51,"#99aec4");
    strip(width+.51,width+.55,"#d5e3ee");
    strip(width,width+.024,"#c4d1df");
    if (fork) {
      strip(0,.028,"#b9c8db",.46);
      for (let t=.43; t>.29; t-=.017) {
        const [x,y] = point(t,offset,side);
        const [cx] = point(t,offset,0);
        path([[cx,y+5],[x,y]],null,"#9aabbd",1.8);
      }
    }
    for (let lane = fork ? 1 : .5; lane < width; lane++) {
      for (let t=.005; t<1.12; t+=.014+t*.26) {
        strip(lane-.013,lane+.013,"#d7e1f1bd",t+.007+t*.115,t);
      }
    }
    for (const t of [.047,.085,.14,.21,.31,.455,.66,.94]) {
      const [x,y] = point(t,offset+side*(width+.47),side);
      const size = 12+t*235;
      const lx = x-side*size*.25, ly=y-size;
      path([[x,y],[x,ly+size*.1],[lx,ly]],null,"#596b84",1+3*t);
      path([[lx,ly],[lx+side*size*.10,ly+size*.035]],null,"#e1f5ff",1.5+3*t);
      glow(lx,ly,size*.42,"#a8d4ff55");
      glow(lx,ly,size*.12,"#b5e8ffb0");
    }
  }
  // Perspective route ribbon and lane chevrons.
  const ribbon = (width,color) => path(section(-width,width),color);
  ribbon(.43,"#0056ee47");
  ribbon(.37,"#4da6ff");
  ribbon(.345,gradient(horizon,H,[[0,"#3eb3fe"],[.26,"#1479f1"],[.65,"#165deb"],[1,"#113fad"]]));
  for (const t of [.12,.17,.234,.314,.412,.533,.94]) {
    const at = (delta,lane) => point(t+delta*t,lane);
    path([at(0,-.21),at(-.055,0),at(0,.21),at(.028,.21),at(-.025,0),at(.028,-.21)],"#d4f5ffdb");
  }
  g.fillStyle = gradient(horizon,horizon+64,[[0,"#456387"],[1,"#45638700"]]);
  g.fillRect(0,horizon,W,64);
  const vignette = g.createRadialGradient(W/2,H*.55,190,W/2,H*.55,810);
  vignette.addColorStop(0,"#02081500");
  vignette.addColorStop(1,"#020714bd");
  g.fillStyle = vignette;
  g.fillRect(0,0,W,H);
  g.translate(W/2, H*.79);
  g.shadowColor="#020713ad";
  g.shadowBlur=18;
  g.shadowOffsetY=12;
  g.lineJoin="round";
  path([[0,-54],[41,31],[0,15],[-41,31]],"#e6f5ff","#effbff",7);
  g.shadowColor="transparent";
  path([[0,-51],[38,28],[0,12],[-38,28]],"#289fff");
  path([[0,-51],[38,28],[0,12]],"#0858cf");
}
