import type { Source } from "./renderer";
import { formats, type Settings } from "./model";

export type FrameStyle = "plain" | "stamp" | "instant" | "film" | "gallery" | "torn" | "window";
export type FrameShape = "rect" | "circle" | "rounded" | "heart";
type Toolkit = {
  picture: (index: number, x: number, y: number, width: number, height: number, rotation?: number, border?: number, style?: FrameStyle, shape?: FrameShape) => void;
  cutout: (index: number, x: number, y: number, width: number, height: number) => boolean;
  paperTexture: (ctx: CanvasRenderingContext2D, width: number, height: number, color: string) => void;
  headphones: (ctx: CanvasRenderingContext2D, x: number, y: number, size: number) => void;
};

export function roundPath(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number) {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.lineTo(x + width - r, y); ctx.quadraticCurveTo(x + width, y, x + width, y + r);
  ctx.lineTo(x + width, y + height - r); ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  ctx.lineTo(x + r, y + height); ctx.quadraticCurveTo(x, y + height, x, y + height - r); ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
}
export function heartPath(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number) {
  ctx.beginPath(); ctx.moveTo(x + width / 2, y + height * 0.22);
  ctx.bezierCurveTo(x + width * 0.1, y - height * 0.1, x - width * 0.15, y + height * 0.35, x + width * 0.5, y + height);
  ctx.bezierCurveTo(x + width * 1.15, y + height * 0.35, x + width * 0.9, y - height * 0.1, x + width * 0.5, y + height * 0.22); ctx.closePath();
}
function sparkle(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, color = "#fff8d7") {
  ctx.save(); ctx.translate(x, y); ctx.fillStyle = color; ctx.shadowColor = color; ctx.shadowBlur = size * 0.35;
  ctx.beginPath(); ctx.moveTo(0, -size); ctx.quadraticCurveTo(size * 0.12, -size * 0.12, size, 0); ctx.quadraticCurveTo(size * 0.12, size * 0.12, 0, size); ctx.quadraticCurveTo(-size * 0.12, size * 0.12, -size, 0); ctx.quadraticCurveTo(-size * 0.12, -size * 0.12, 0, -size); ctx.fill(); ctx.restore();
}
function maple(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, rotation: number) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(rotation);
  const fill = ctx.createLinearGradient(-size, -size, size, size); fill.addColorStop(0, "#ffcf67"); fill.addColorStop(0.55, "#db792b"); fill.addColorStop(1, "#8f3f24"); ctx.fillStyle = fill;
  const points = [[0,-1],[.18,-.53],[.48,-.73],[.4,-.3],[.95,-.43],[.68,0],[.78,.23],[.29,.32],[.12,.64],[0,.43],[-.12,.64],[-.29,.32],[-.78,.23],[-.68,0],[-.95,-.43],[-.4,-.3],[-.48,-.73],[-.18,-.53]];
  ctx.shadowColor = "#291b1855"; ctx.shadowBlur = 12; ctx.beginPath(); points.forEach(([px, py], i) => i ? ctx.lineTo(px * size, py * size) : ctx.moveTo(px * size, py * size)); ctx.closePath(); ctx.fill();
  ctx.shadowColor = "transparent"; ctx.strokeStyle = "#713f2677"; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(0, size * 0.82); ctx.lineTo(0, -size * 0.84); for (const side of [-1, 1]) { ctx.moveTo(0, size * 0.18); ctx.lineTo(side * size * 0.68, -size * 0.23); ctx.moveTo(0, -size * 0.25); ctx.lineTo(side * size * 0.37, -size * 0.58); } ctx.stroke(); ctx.restore();
}
function filmStrip(ctx: CanvasRenderingContext2D, kit: Toolkit, x: number, y: number, width: number, height: number, indices: number[], rotation = 0, dark = false) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(rotation);
  ctx.fillStyle = dark ? "#141519" : "#fffdf1"; ctx.shadowColor = "#0007"; ctx.shadowBlur = 15; ctx.shadowOffsetY = 8; ctx.fillRect(0, 0, width, height); ctx.shadowColor = "transparent";
  ctx.fillStyle = dark ? "#f6ead5" : "#303a2d";
  for (let py = 12; py < height - 14; py += 32) { ctx.fillRect(8, py, width * 0.07, 17); ctx.fillRect(width * 0.93 - 8, py, width * 0.07, 17); }
  const gap = 10, frameHeight = (height - 24 - gap * (indices.length - 1)) / indices.length;
  indices.forEach((index, row) => kit.picture(index, width * 0.13, 12 + row * (frameHeight + gap), width * 0.74, frameHeight, 0, 0)); ctx.restore();
}

export function drawEditorial(ctx: CanvasRenderingContext2D, sources: Source[], settings: Settings, kit: Toolkit) {
  const { width: w, height: h } = formats[settings.format];
  const { picture, cutout } = kit;
  if (settings.composition === "heart") {
    ctx.fillStyle = settings.background; ctx.fillRect(0, 0, w, h);
    const size = Math.min(w * 0.98, h * 0.85), ox = (w - size) / 2, oy = (h - size * 1.1) / 2;
    const slots = [[.12,.13,.12,.11],[.25,.055,.18,.18],[.44,.145,.11,.1],[.56,.055,.18,.18],[.75,.13,.12,.11],[.035,.26,.195,.25],[.24,.25,.25,.31],[.5,.25,.25,.31],[.76,.26,.195,.25],[.22,.57,.19,.22],[.42,.57,.20,.28],[.63,.57,.19,.22],[.40,.86,.22,.11]];
    slots.forEach(([x,y,width,height], i) => picture(i, ox + x * size, oy + y * size, width * size, height * size, 0, 0));
    picture(13, ox + size * .46, oy + size * .99, size * .1, size * .1, 0, 0, "plain", "heart");
  } else if (settings.composition === "citysnaps") {
    [[0,0],[.5,0],[0,.5],[.5,.5]].forEach(([x,y], i) => picture(i, x*w, y*h, w*.5, h*.5, 0, 0));
    if (!cutout(2, w*.29, h*.35, w*.43, h*.43)) picture(2, w*.32, h*.38, w*.36, w*.36, -.06, 12, "plain", "circle");
  } else if (settings.composition === "autumncamera" || settings.composition === "silvercamera") {
    const gold = settings.composition === "autumncamera";
    picture(0, 0, 0, w, h, 0, 0);
    ctx.fillStyle = gold ? "#301e1990" : "#13202a55"; ctx.fillRect(0, 0, w, h);
    picture(2, w*.69, h*.08, w*.25, h*.2, .10, 12, "stamp");
    picture(3, w*.06, h*.74, w*.27, h*.2, -.09, 12, "instant");
    ctx.save(); ctx.translate(w*.06, h*.29); ctx.rotate(gold ? .025 : -.045);
    const cw = w*.89, ch = w*.58;
    const metal = ctx.createLinearGradient(0, 0, cw, ch);
    [[0,gold?'#f9df7b':'#dfe2e1'],[.16,gold?'#c19024':'#7a8589'],[.45,gold?'#ffeaa0':'#f5f6f4'],[.7,gold?'#d9a435':'#8f999c'],[1,gold?'#a96d1c':'#cbd2d0']].forEach(([stop,color])=>metal.addColorStop(stop as number,color as string));
    ctx.fillStyle = metal; ctx.shadowColor = "#0008"; ctx.shadowBlur = 22; ctx.shadowOffsetY = 14; roundPath(ctx, 0, 0, cw, ch, 45); ctx.fill(); ctx.shadowColor = "transparent";
    ctx.strokeStyle = gold ? "#fff4b7" : "#f4f6f1"; ctx.lineWidth = 4; roundPath(ctx, 8, 8, cw-16, ch-16, 38); ctx.stroke();
    ctx.fillStyle = "#171e20"; roundPath(ctx, cw*.045, ch*.13, cw*.67, ch*.77, 16); ctx.fill();
    picture(1, cw*.065, ch*.16, cw*.63, ch*.71, 0, 0, "plain", "rounded");
    for (const [cx,cy,r] of [[.85,.38,.09],[.85,.72,.105],[.78,.58,.028],[.94,.58,.028]]) {
      const fill = ctx.createRadialGradient(cw*cx-r*cw*.25,ch*cy-r*cw*.3,0,cw*cx,ch*cy,r*cw);
      fill.addColorStop(0,"#f5f2de"); fill.addColorStop(.7,gold?'#d4bf7a':'#9ea5a3'); fill.addColorStop(1,"#5a655f"); ctx.fillStyle=fill; ctx.beginPath(); ctx.arc(cw*cx,ch*cy,r*cw,0,Math.PI*2); ctx.fill();
      ctx.strokeStyle="#3c494c88"; ctx.lineWidth=2; ctx.beginPath(); ctx.arc(cw*cx,ch*cy,r*cw*.78,0,Math.PI*2); ctx.stroke();
    }
    ctx.restore();
    if (gold) { maple(ctx,w*.13,h*.21,w*.12,-.45); maple(ctx,w*.87,h*.69,w*.14,.6); maple(ctx,w*.73,h*.12,w*.095,.3); }
    else if (!cutout(3,w*.61,h*.66,w*.34,h*.3)) picture(3,w*.66,h*.72,w*.26,h*.22,-.04,10);
    sparkle(ctx,w*.12,h*.67,w*.025); sparkle(ctx,w*.9,h*.24,w*.025);
  } else if (settings.composition === "windows") {
    picture(0,0,0,w,h,0,0); ctx.fillStyle="#be9eaf50"; ctx.fillRect(0,0,w,h);
    filmStrip(ctx,kit,w*.07,h*.07,w*.22,h*.86,[0,1,2,3],.045);
    picture(1,w*.35,h*.14,w*.59,h*.4,-.025,12,"window","rounded");
    picture(2,w*.38,h*.58,w*.56,h*.33,.035,12,"window","rounded");
    cutout(1,w*.4,h*.26,w*.4,h*.28);
    ctx.strokeStyle="#fff9ed"; ctx.lineWidth=3; ctx.setLineDash([4,9]); ctx.strokeRect(w*.33,h*.12,w*.62,h*.44); ctx.setLineDash([]);
    sparkle(ctx,w*.91,h*.56,w*.025);
  } else if (settings.composition === "desk") {
    ctx.fillStyle="#20130c66"; ctx.fillRect(0,0,w,h);
    picture(0,w*.04,h*.04,w*.57,h*.36,-.025,14,"torn"); picture(1,w*.035,h*.56,w*.56,h*.39,.025,14,"torn");
    picture(2,w*.65,h*.07,w*.30,h*.29,.03,20,"gallery"); picture(3,w*.64,h*.66,w*.30,h*.27,-.04,20,"gallery");
    kit.headphones(ctx,w*.79,h*.48,w*.22);
  } else if (settings.composition === "editorial") {
    picture(0,w*.035,h*.025,w*.93,h*.95,0,0,"plain","rounded");
    const shade=ctx.createLinearGradient(0,0,0,h*.6);shade.addColorStop(0,"#0008");shade.addColorStop(1,"transparent");ctx.fillStyle=shade;ctx.fillRect(0,0,w,h*.6);
    picture(1,w*.63,h*.29,w*.29,h*.24,.07,14,"instant"); picture(2,w*.65,h*.64,w*.28,w*.28,-.08,12,"plain","circle"); picture(3,w*.07,h*.76,w*.24,w*.24,.05,12,"plain","circle");
    sparkle(ctx,w*.86,h*.57,w*.035);sparkle(ctx,w*.56,h*.72,w*.02);
  } else if (settings.composition === "cafenotes") {
    kit.paperTexture(ctx,w,h,settings.background);
    const boxes=[[.055,.16,.49,.45],[.59,.15,.35,.24],[.59,.46,.35,.27],[.055,.71,.49,.23]];
    const labels=(settings.subtitle||"").split("\n");
    boxes.forEach(([x,y,width,height],i)=>{
      picture(i,x*w,y*h,width*w,height*h,i%2?.015:-.015,16,"plain","rounded");
      const label=labels[i]?.trim();if(!label)return;
      let size=30;ctx.font=`500 ${size}px Inter,Arial,sans-serif`;while(size>18&&ctx.measureText(label).width>width*w*.83){size--;ctx.font=`500 ${size}px Inter,Arial,sans-serif`;}
      let visible=label;while(visible&&ctx.measureText(visible).width>width*w*.83)visible=visible.slice(0,-1);if(visible!==label)visible+="…";
      const tw=Math.min(width*w*.9,ctx.measureText(visible).width+28),tx=x*w+(width*w-tw)/2,ty=(y+height)*h-28;
      ctx.fillStyle="#fffdf3";roundPath(ctx,tx,ty,tw,size+22,14);ctx.fill();ctx.fillStyle="#302b26";ctx.textAlign="center";ctx.textBaseline="top";ctx.fillText(visible,tx+tw/2,ty+10);
    });
  } else if (settings.composition === "aurora") {
    const sky=ctx.createLinearGradient(0,0,w,h);sky.addColorStop(0,"#eac4b4");sky.addColorStop(.45,"#b9d5d2");sky.addColorStop(1,"#9d9ac4");ctx.fillStyle=sky;ctx.fillRect(0,0,w,h);
    ctx.save();ctx.globalAlpha=.35;ctx.fillStyle="#fff";roundPath(ctx,w*.04,h*.09,w*.64,h*.54,35);ctx.fill();ctx.restore();
    picture(0,w*.075,h*.12,w*.54,h*.46,-.025,10,"plain","rounded");picture(1,w*.405,h*.55,w*.52,h*.36,.03,10,"plain","rounded");
    picture(2,w*.72,h*.12,w*.22,w*.22,0,8,"plain","circle");picture(3,w*.08,Math.min(h*.77,h*.94-w*.24),w*.24,w*.24,0,8,"plain","circle");
    sparkle(ctx,w*.82,h*.45,w*.03,"#fffdf3");sparkle(ctx,w*.25,h*.69,w*.02,"#fffdf3");
  } else if (settings.composition === "booth") {
    kit.paperTexture(ctx,w,h,settings.background);
    filmStrip(ctx,kit,w*.12,h*.14,w*.34,h*.76,[0,1,2,3],-.035);
    filmStrip(ctx,kit,w*.56,h*.12,w*.34,h*.76,[4,5,6,7],.035);
  }
}
