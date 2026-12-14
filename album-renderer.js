"use strict";

const looks = { 原片:"", 晴日:"brightness(1.09) saturate(1.2)", 暖阳:"sepia(.32) saturate(1.3)", 清透:"contrast(1.12) brightness(1.05)", 胶片:"sepia(.24) contrast(1.18) saturate(.75)", 黑白:"grayscale(1)" };
const ratios = {"原图":0,"16:9":16/9,"4:3":4/3,"1:1":1};
function cropRatio(edit) { return ratios[edit?.ratio] || 0; }
function photoFilter(edit = {}) {
  return `${looks[edit.look] || ""} brightness(${100+(edit.light||0)}%) contrast(${100+(edit.contrast||0)}%) saturate(${100+(edit.color||0)}%)`;
}

async function renderSongkranCollage(slots, assets, { title, date }) {
  // file:// images taint the export canvas. Only load the bundled bytes for offline samples.
  if (location.protocol === "file:" && !window.albumEmbedded && assets.some(a=>a.image.startsWith("assets/"))) {
    await new Promise((resolve,reject)=>{
      const script=document.createElement("script");
      script.src="./assets/album-embedded.js";
      script.onload=resolve;
      script.onerror=reject;
      document.head.append(script);
    });
  }
  const images = await Promise.all(assets.map(asset => {
    const image = new Image();
    image.src = window.albumEmbedded?.[asset.image] || asset.image;
    return image.decode().then(() => image);
  }));
  const canvas = document.createElement("canvas");
  canvas.width = 780;
  canvas.height = 1980;
  const ctx = canvas.getContext("2d");
  const gradient = ctx.createLinearGradient(0, 0, 780, 1980);
  gradient.addColorStop(0, "#fff7e4");
  gradient.addColorStop(1, "#f3e3b9");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.lineWidth = 2;
  ctx.strokeStyle = "#bb9248";
  ctx.strokeRect(12, 12, 756, 1956);
  ctx.strokeStyle = "#446d8e";
  for (let x = 23; x < 758; x += 20) {
    for (const y of [28, 1952]) {
      ctx.beginPath();
      ctx.moveTo(x, y - 5);
      ctx.lineTo(x + 5, y);
      ctx.lineTo(x, y + 5);
      ctx.lineTo(x - 5, y);
      ctx.closePath();
      ctx.stroke();
    }
  }
  ctx.fillStyle = "#173c5c";
  ctx.textAlign = "center";
  ctx.font = "700 47px serif";
  ctx.fillText(title, 390, 93);
  ctx.font = "22px sans-serif";
  ctx.fillText(date, 390, 128);
  const width = 700, height = 394;
  for (const [i, image] of images.entries()) {
    const x = 40, y = 151 + i * 449;
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, 30);
    ctx.strokeStyle = "#bb9248";
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.save();
    ctx.clip();
    const edit = slots[i].edit;
    const ratio = cropRatio(edit) || image.width / image.height;
    const sw = Math.min(image.width, image.height * ratio), sh = sw / ratio;
    const scale = Math.min(width / sw, height / sh);
    ctx.fillStyle = "#15181e";
    ctx.fillRect(x, y, width, height);
    ctx.filter = photoFilter(edit);
    ctx.drawImage(image, (image.width-sw)/2, (image.height-sh)/2, sw, sh,
      x+(width-sw*scale)/2, y+(height-sh*scale)/2, sw*scale, sh*scale);
    ctx.restore();
    ctx.textAlign = "left";
    ctx.fillStyle = "#173c5c";
    ctx.font = "600 21px sans-serif";
    ctx.fillText(assets[i].time + "  " + assets[i].title, x + 3, y + 427, 250);
    if (slots[i].caption) {
      ctx.textAlign = "right";
      ctx.font = "21px sans-serif";
      const caption = Array.from(slots[i].caption);
      const shortened = caption.length > 20 ? caption.slice(0, 19).join("") + "…" : caption.join("");
      ctx.fillText(shortened, x + width - 3, y + 427, 422);
    }
  }
  return canvas.toDataURL("image/jpeg", .88);
}
