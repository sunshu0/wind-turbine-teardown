// The turbine's overlay: the title and the stage line top left, six telemetry cards and the secondary readouts on
// the left, the power curve, the step-up bars and the operator's controls on the right, the stage timeline bottom
// centre, and callouts with thin leaders into the machine. Fixed 1600 x 900 CSS layout; update(s) redraws every live
// part from the frame's state. One accent (signal vermilion) marks what is working right now.
import {BETZ, BETZ_CURVE, POWER_CURVE, RATIO, V} from './aero.js';

export const C = {ink: '#16181b', mute: '#8b8f95', faint: '#c9ccd0', line: '#e1e3e6', panel: 'rgba(248,248,249,.94)', accent: '#d4501a', bar: '#e6e7e9'};
export const VIEWS = ['hero', 'xray', 'hub', 'gearbox', 'generator', 'exploded'];
export const VIEW_LABEL = {hero: '全景', xray: '透视', hub: '变桨轮毂', gearbox: '齿轮箱', generator: '发电机', exploded: '爆炸拆解', reassemble: '回装'};
export const CUTS = ['solid', 'glass', 'section'];
export const CUT_LABEL = {solid: '实体', glass: '透视', section: '剖切'};
export const STAGES = ['全景', '透视', '变桨轮毂', '齿轮箱', '发电机', '爆炸拆解', '回装'];
export const STAGE_AT = [0, 4, 8, 13, 18.5, 23, 27.5];
export const DURATION = 30;
const MONO = "'JetBrains Mono', ui-monospace, monospace";
const CSS = `
#app{font-family:'Inter Variable','Inter','Microsoft YaHei','PingFang SC',system-ui,sans-serif;color:${C.ink};-webkit-font-smoothing:antialiased;font-variant-numeric:tabular-nums}
.ui{position:absolute;inset:0;pointer-events:none}
.pn{position:absolute;background:${C.panel};border:1px solid ${C.line};box-shadow:0 1px 2px rgba(20,22,26,.04)}
.cp{font-size:9.6px;font-weight:600;letter-spacing:1.4px;text-transform:uppercase;white-space:nowrap}
.un{font-size:9px;font-weight:500;letter-spacing:1px;white-space:nowrap;color:#8b8f95}
.mu{color:${C.mute}}
.tb{position:absolute;height:24px;padding:0 8px;display:flex;align-items:center;justify-content:center;font-size:10px;font-weight:600;letter-spacing:.6px;border:1px solid ${C.line};background:#fff;color:${C.ink};white-space:nowrap}
.call{position:absolute;white-space:nowrap;line-height:1.25;text-shadow:0 0 2px #fff,0 0 4px #fff,0 0 7px rgba(255,255,255,.95),0 0 12px rgba(255,255,255,.8)}
.call b{display:block;font-size:12px;font-weight:600;letter-spacing:.2px}
.call span{display:block;font-size:8.6px;font-weight:600;letter-spacing:1.2px;color:#6c7076;text-transform:uppercase;margin-top:2px}
.cur{position:absolute;left:0;top:0;z-index:50;filter:drop-shadow(0 1px 2px rgba(0,0,0,.3))}
.ring{position:absolute;width:34px;height:34px;margin:-17px 0 0 -17px;border-radius:50%;border:1.5px solid ${C.accent};opacity:0;z-index:49}
.chip{position:absolute;top:850px;height:22px;display:flex;align-items:center;gap:6px;font-size:10px;font-weight:600;letter-spacing:.6px;color:${C.mute};white-space:nowrap}
.chip i{display:block;width:6px;height:6px;border-radius:50%;background:${C.faint}}
`;
const el = (h) => {
  const d = document.createElement('div');
  d.innerHTML = h.trim();
  return d.firstElementChild;
};
const fmt = (n, d = 0) => Number(n).toLocaleString('en-US', {minimumFractionDigits: d, maximumFractionDigits: d});
const LV = {left: 35, w: 265};
const RV = {left: 1300, w: 265};

// the six cards: label, unit, the key in the telemetry, the bar's full scale
const CARDS = [
  {k: 'wind', zh: '风速', en: 'WIND SPEED', unit: 'm/s', max: 25, d: 1, ticks: [3.5, 13.5, 25]},
  {k: 'power', zh: '发电功率', en: 'POWER', unit: 'MW', max: 3.0, d: 2},
  {k: 'rotor', zh: '主轴转速', en: 'ROTOR', unit: 'RPM', max: 16.1, d: 1},
  {k: 'hs', zh: '高速轴转速', en: 'HIGH-SPEED SHAFT', unit: 'RPM', max: 1687.5, d: 0},
  {k: 'pitch', zh: '变桨角', en: 'PITCH', unit: '°', max: 24, d: 1},
  {k: 'torque', zh: '主轴扭矩', en: 'SHAFT TORQUE', unit: 'kN·m', max: 1900, d: 0},
];
const CARD_TOP = 124;
const CARD_H = 62;
const CARD_GAP = 6;

export function createConsole(app) {
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);
  const ui = el(`<div class="ui"></div>`);
  app.appendChild(ui);
  const add = (h) => {
    const n = el(h);
    ui.appendChild(n);
    return n;
  };
  const abs = (x, y, extra = '') => `position:absolute;left:${x}px;top:${y}px;${extra}`;

  // ------------------------------------------------------------ title and stage line
  add(`<div style="${abs(LV.left, 30, `width:43px;height:3px;background:${C.accent}`)}"></div>`);
  add(`<div style="${abs(LV.left, 44, 'font-size:24px;font-weight:700;letter-spacing:-.2px;white-space:nowrap')}">V90-3.0 MW 风力发电机组</div>`);
  add(`<div class="cp mu" style="${abs(LV.left + 1, 79, 'font-weight:500;letter-spacing:1.3px;font-size:9.2px')}">VESTAS V90 &nbsp;•&nbsp; Ø90 M &nbsp;•&nbsp; 3 叶片 &nbsp;•&nbsp; 104.8 : 1 三级增速</div>`);
  const stageNo = add(`<div class="cp" style="${abs(LV.left + 1, 97, `font-weight:700;color:${C.accent}`)}"></div>`);
  const stageName = add(`<div style="${abs(LV.left + 52, 95, 'font-size:12.5px;font-weight:600;white-space:nowrap')}"></div>`);

  // ------------------------------------------------------------ telemetry cards
  const cards = CARDS.map((c, i) => {
    const y = CARD_TOP + i * (CARD_H + CARD_GAP);
    add(`<div class="pn" style="left:${LV.left}px;top:${y}px;width:${LV.w}px;height:${CARD_H}px"></div>`);
    add(`<div class="cp mu" style="${abs(LV.left + 11, y + 9, 'font-weight:500')}">${c.zh} <span style="letter-spacing:1.2px;font-size:8.4px">${c.en}</span></div>`);
    const val = add(`<div style="${abs(LV.left + 10, y + 22, `font-family:${MONO};font-size:25px;font-weight:600;letter-spacing:-.8px;line-height:1`)}"></div>`);
    const unit = add(`<div class="un" style="${abs(LV.left + 150, y + 34)}">${c.unit}</div>`);
    add(`<div style="${abs(LV.left + 11, y + CARD_H - 8, `width:${LV.w - 22}px;height:3px;background:${C.bar}`)}"></div>`);
    const fill = add(`<div style="${abs(LV.left + 11, y + CARD_H - 8, `width:0;height:3px;background:${C.ink}`)}"></div>`);
    const ticks = (c.ticks || []).map((t) => add(`<div style="${abs(LV.left + 11 + ((LV.w - 22) * t) / c.max, y + CARD_H - 11, `width:1px;height:6px;background:${C.mute}`)}"></div>`));
    return {...c, val, unit, fill, ticks};
  });

  // ------------------------------------------------------------ secondary readouts
  const SEC_TOP = CARD_TOP + 6 * (CARD_H + CARD_GAP) + 8;
  add(`<div class="pn" style="left:${LV.left}px;top:${SEC_TOP}px;width:${LV.w}px;height:154px"></div>`);
  add(`<div class="cp" style="${abs(LV.left + 11, SEC_TOP + 10, 'font-weight:700')}">机组状态 <span class="mu" style="font-weight:500">STATE</span></div>`);
  const SEC = [
    ['风能利用系数', 'Cp'], ['叶尖速比', 'λ'], ['偏航角', 'YAW'], ['制动', 'BRAKE'], ['发电机效率', 'η'], ['输出电流', 'I'],
  ];
  const sec = SEC.map(([zh, en], i) => {
    const x = LV.left + 11 + (i % 2) * 124;
    const y = SEC_TOP + 34 + Math.floor(i / 2) * 38;
    add(`<div class="cp mu" style="${abs(x, y, 'font-weight:500;font-size:8.8px;letter-spacing:.8px')}">${zh} ${en}</div>`);
    return add(`<div style="${abs(x, y + 13, `font-family:${MONO};font-size:14px;font-weight:600;white-space:nowrap`)}"></div>`);
  });
  const clock = add(`<div class="cp mu" style="${abs(LV.left + 1, SEC_TOP + 166, `font-family:${MONO};font-weight:500;letter-spacing:1px;font-size:9.4px`)}"></div>`);

  // ------------------------------------------------------------ power curve
  const PC = {x: RV.left, y: 30, w: RV.w, h: 262};
  add(`<div class="pn" style="left:${PC.x}px;top:${PC.y}px;width:${PC.w}px;height:${PC.h}px"></div>`);
  add(`<div class="cp" style="${abs(PC.x + 11, PC.y + 10, 'font-weight:700')}">功率曲线 <span class="mu" style="font-weight:500">P (v)</span></div>`);
  const pcLive = add(`<div class="cp" style="${abs(PC.x + 11, PC.y + 10, `right:${1600 - PC.x - PC.w + 11}px;text-align:right;font-weight:700;color:${C.accent}`)}"></div>`);
  const pc = add(`<svg style="${abs(PC.x + 6, PC.y + 28)}" width="${PC.w - 12}" height="${PC.h - 36}"></svg>`);

  // ------------------------------------------------------------ step-up bars
  const SB = {x: RV.left, y: 302, w: RV.w, h: 176};
  add(`<div class="pn" style="left:${SB.x}px;top:${SB.y}px;width:${SB.w}px;height:${SB.h}px"></div>`);
  add(`<div class="cp" style="${abs(SB.x + 11, SB.y + 10, 'font-weight:700')}">传动链增速 <span class="mu" style="font-weight:500">STEP-UP</span></div>`);
  add(`<div class="cp mu" style="${abs(SB.x + 11, SB.y + 10, `right:${1600 - SB.x - SB.w + 11}px;text-align:right;font-weight:500`)}">${RATIO.total.toFixed(1)} : 1</div>`);
  const sb = add(`<svg style="${abs(SB.x + 6, SB.y + 28)}" width="${SB.w - 12}" height="${SB.h - 36}"></svg>`);

  // ------------------------------------------------------------ controls
  const CT = {x: RV.left, y: 488, w: RV.w, h: 392};
  add(`<div class="pn" style="left:${CT.x}px;top:${CT.y}px;width:${CT.w}px;height:${CT.h}px"></div>`);
  const btn = {};
  const x0 = CT.x + 11;
  const bw = (CT.w - 22 - 8) / 3;
  add(`<div class="cp mu" style="${abs(x0, CT.y + 10, 'font-weight:500')}">剖切模式 CUTAWAY</div>`);
  CUTS.forEach((k, i) => {
    btn[k] = add(`<div class="tb" style="left:${x0 + i * (bw + 4)}px;top:${CT.y + 25}px;width:${bw}px">${CUT_LABEL[k]}</div>`);
  });
  const SL = {x: x0 + 2, w: CT.w - 24 - 62};
  const slider = (label, y, k) => {
    add(`<div class="cp mu" style="${abs(x0, y, 'font-weight:500')}">${label}</div>`);
    const val = add(`<div class="cp" style="${abs(x0, y, `right:${1600 - CT.x - CT.w + 11}px;text-align:right;font-family:${MONO};font-weight:700;font-size:10.5px;letter-spacing:0`)}"></div>`);
    add(`<div style="${abs(SL.x, y + 22, `width:${SL.w}px;height:2px;background:${C.line}`)}"></div>`);
    const knob = add(`<div style="${abs(SL.x, y + 17, `width:9px;height:11px;margin-left:-4.5px;background:${C.accent}`)}"></div>`);
    return {val, knob, y: y + 22, k};
  };
  const sWind = slider('风速 WIND', CT.y + 62, 'wind');
  const sExplode = slider('爆炸拆解 EXPLODE', CT.y + 108, 'explode');
  const sPlay = slider('慢放 PLAYBACK', CT.y + 154, 'play');
  add(`<div class="cp mu" style="${abs(x0, CT.y + 200, 'font-weight:500')}">机位 VIEW</div>`);
  VIEWS.forEach((k, i) => {
    const r = Math.floor(i / 3);
    const c = i % 3;
    btn[k] = add(`<div class="tb" style="left:${x0 + c * (bw + 4)}px;top:${CT.y + 215 + r * 29}px;width:${bw}px">${VIEW_LABEL[k]}</div>`);
  });
  btn.pause = add(`<div class="tb" style="left:${x0}px;top:${CT.y + 284}px;width:${bw}px"></div>`);
  btn.tour = add(`<div class="tb" style="left:${x0 + bw + 4}px;top:${CT.y + 284}px;width:${bw * 2 + 4}px"></div>`);
  add(`<div class="cp mu" style="${abs(x0, CT.y + 322, 'font-weight:500;font-size:8.6px;letter-spacing:.8px;line-height:1.5')}">拖拽旋转 · 滚轮缩放<br>H 隐藏面板 · 空格暂停</div>`);
  const chip = add(`<div class="cp" style="${abs(x0, CT.y + 362, `font-weight:700;color:${C.accent}`)}"></div>`);

  // ------------------------------------------------------------ stage timeline
  const TL = {x: 330, w: 940};
  add(`<div style="${abs(TL.x, 879, `width:${TL.w}px;height:2px;background:${C.line}`)}"></div>`);
  const tlFill = add(`<div style="${abs(TL.x, 879, `width:0;height:2px;background:${C.accent}`)}"></div>`);
  const chips = STAGES.map((n, i) => {
    const x = TL.x + (TL.w * STAGE_AT[i]) / DURATION;
    const c = add(`<div class="chip" style="left:${x}px"><i></i>${String(i + 1).padStart(2, '0')} ${n}</div>`);
    return c;
  });

  // ------------------------------------------------------------ callouts, the pointer
  const callSvg = add(`<svg data-callouts style="position:absolute;inset:0;overflow:visible" width="1600" height="900"></svg>`);
  const callG = add(`<div data-callouts style="position:absolute;inset:0"></div>`);
  const ring = add(`<div class="ring"></div>`);
  const cur = add(`<div class="cur"><svg width="22" height="22" viewBox="0 0 34 34"><path d="M4 3 L30 13.5 L17.5 17.5 L13.5 30 Z" fill="#111" stroke="#fff" stroke-width="2.2" stroke-linejoin="round"/></svg></div>`);
  const centre = (n) => {
    const r = n.getBoundingClientRect();
    return [r.left + r.width / 2, r.top + r.height / 2];
  };
  const knobX = (v) => SL.x + v * SL.w;

  const pointer = (c) => {
    cur.style.display = c.x < 0 ? 'none' : 'block';
    cur.style.transform = `translate(${(c.x - 3).toFixed(2)}px, ${(c.y - 2).toFixed(2)}px) scale(${c.press ? 0.88 : 1})`;
    ring.style.left = `${c.ringX}px`;
    ring.style.top = `${c.ringY}px`;
    ring.style.opacity = String(c.ring * 0.85);
    ring.style.transform = `scale(${(0.35 + 0.9 * (1 - c.ring)).toFixed(3)})`;
  };

  // label positions: the anchor's side decides the gutter, the anchors' heights order the labels. GX is the label
  // line just outside the 3-D subject; PL/PR are the panels' inner edges, which no label may cross.
  const GX = {l: 418, r: 1182};
  const PL = 312;
  const PR = 1288;
  // the widest label wins the gutter, so measure the text once (with the real font, if it has arrived) and reuse it
  const measure = add(`<div style="position:absolute;left:-9999px;top:0;width:0;height:0;overflow:visible;visibility:hidden"></div>`);
  const widths = new Map();
  const labelWidth = (c) => {
    const key = `${c.name}\u0001${c.sub}`;
    let w = widths.get(key);
    if (w === undefined || document.fonts?.status !== 'loaded') {
      measure.innerHTML = `<div class="call" style="position:static;display:inline-block"><b>${c.name}</b><span>${c.sub}</span></div>`;
      w = measure.firstElementChild.getBoundingClientRect().width;
      measure.innerHTML = '';
      if (document.fonts?.status === 'loaded') widths.set(key, w);
    }
    return w;
  };
  const layout = (list) => {
    const out = [];
    for (const side of [-1, 1]) {
      const items = list.filter((c) => c.at && c.o > 0.02 && (c.at[0] < 800 ? side < 0 : side > 0)).sort((a, b) => a.at[1] - b.at[1]);
      let y = 84;
      for (const c of items) {
        const ly = Math.max(y, Math.min(c.at[1], 822));
        const w = labelWidth(c);
        // the label's outer edge: the gutter line, pulled in only if the text would otherwise reach a panel
        const edge = side < 0 ? Math.max(GX.l, PL + 6 + w) : Math.min(GX.r, PR - 6 - w);
        out.push({...c, side, ly, edge});
        y = ly + 54;
      }
    }
    return out;
  };

  let lastCall = '';
  let lastPc = '';
  let lastSb = '';
  return {
    spots: Object.fromEntries(Object.entries(btn).map(([k, n]) => [k, centre(n)])),
    windKnob: (v) => [knobX(v), sWind.y],
    explodeKnob: (v) => [knobX(v), sExplode.y],
    playKnob: (v) => [knobX(v), sPlay.y],
    btn,
    root: ui,
    update(s) {
      const t = s.tel;
      // title
      stageNo.textContent = `${String(s.stage + 1).padStart(2, '0')} / 07`;
      stageName.textContent = `${STAGES[s.stage]} · ${s.stageSub}`;
      // cards
      const val = {wind: t.v, power: t.peMW, rotor: t.rpm, hs: t.hs, pitch: t.pitch, torque: t.torqueKNm};
      for (const c of cards) {
        const x = val[c.k];
        const on = s.focusKey === c.k;
        c.val.textContent = fmt(x, c.d);
        c.val.style.color = on ? C.accent : C.ink;
        c.fill.style.width = `${(Math.min(1, Math.max(0, x / c.max)) * (LV.w - 22)).toFixed(1)}px`;
        c.fill.style.background = on ? C.accent : C.ink;
      }
      // secondary
      sec[0].textContent = t.cp.toFixed(3);
      sec[1].textContent = t.lam.toFixed(2);
      sec[2].textContent = `${t.yaw >= 0 ? '+' : '−'}${Math.abs(t.yaw).toFixed(1)}°`;
      sec[3].textContent = t.brake === 'applied' ? '抱闸' : '释放';
      sec[4].textContent = `${(t.etaGen * 100).toFixed(1)} %`;
      sec[5].textContent = `${fmt(t.current, 0)} A`;
      clock.textContent = `T ${s.t.toFixed(2).padStart(5, '0')} S  ·  FRAME ${String(Math.round(s.t * 60)).padStart(4, '0')}`;

      // power curve: P(v) with the rated line, the Betz limit and the live point
      const pcKey = `${t.v.toFixed(2)}|${t.peMW.toFixed(2)}`;
      if (pcKey !== lastPc) {
        lastPc = pcKey;
        const W = PC.w - 12;
        const H = PC.h - 36;
        const X = (v) => 30 + (v / 25) * (W - 38);
        const Y = (p) => H - 26 - (Math.min(p, 3.4) / 3.4) * (H - 46);
        let h = `<text x="2" y="${Y(3) + 3}" font-size="7" fill="${C.mute}">MW</text>`;
        for (const p of [0, 1, 2, 3]) h += `<text x="24" y="${Y(p) + 2.5}" font-size="7" text-anchor="end" fill="${C.mute}">${p}</text><line x1="${X(0)}" x2="${X(25)}" y1="${Y(p)}" y2="${Y(p)}" stroke="${p ? C.line : C.ink}" stroke-width="${p ? 0.6 : 0.8}"/>`;
        for (const v of [0, 5, 10, 15, 20, 25]) h += `<text x="${X(v)}" y="${H - 14}" font-size="7" text-anchor="middle" fill="${C.mute}">${v}</text>`;
        h += `<text x="${X(25)}" y="${H - 4}" font-size="6.4" text-anchor="end" fill="${C.mute}" letter-spacing=".8">风速 m/s</text>`;
        let bz = '';
        for (const [v, p] of BETZ_CURVE) if (p <= 3.4) bz += `${bz ? 'L' : 'M'}${X(v).toFixed(1)} ${Y(p).toFixed(1)}`;
        h += `<path d="${bz}" fill="none" stroke="${C.mute}" stroke-width="1" stroke-dasharray="3 2.5"/><text x="${X(6.2)}" y="${Y(3.05)}" font-size="6.4" fill="${C.mute}" letter-spacing=".6">贝茨极限 ${(BETZ * 100).toFixed(1)}%</text>`;
        h += `<line x1="${X(0)}" x2="${X(25)}" y1="${Y(3)}" y2="${Y(3)}" stroke="${C.ink}" stroke-width="0.8" stroke-dasharray="5 3"/><text x="${X(25)}" y="${Y(3) - 4}" font-size="6.4" text-anchor="end" fill="${C.ink}" letter-spacing=".6">额定 3.0 MW</text>`;
        let d = '';
        for (const [v, p] of POWER_CURVE) d += `${d ? 'L' : 'M'}${X(v).toFixed(1)} ${Y(p).toFixed(1)}`;
        h += `<path d="${d} L${X(25)} ${Y(0)} L${X(0)} ${Y(0)} Z" fill="rgba(22,24,27,.06)"/><path d="${d}" fill="none" stroke="${C.ink}" stroke-width="1.6"/>`;
        h += `<line x1="${X(t.v)}" x2="${X(t.v)}" y1="${Y(t.peMW)}" y2="${Y(0)}" stroke="${C.accent}" stroke-width="0.8" opacity=".5"/><circle cx="${X(t.v)}" cy="${Y(t.peMW)}" r="3.6" fill="${C.accent}" stroke="#fff" stroke-width="1.2"/>`;
        pc.innerHTML = h;
        pcLive.textContent = `${t.v.toFixed(1)} m/s · ${t.peMW.toFixed(2)} MW`;
      }
      // step-up bars: rotor → sun → intermediate → high-speed shaft, bar length ∝ √rpm
      const sbKey = `${t.rpm.toFixed(2)}|${s.focusKey}`;
      if (sbKey !== lastSb) {
        lastSb = sbKey;
        const W = SB.w - 12;
        const rows = [['低速轴', t.rpm, RATIO.s1], ['太阳轮', t.sun, RATIO.s2], ['中间轴', t.inter, RATIO.s3], ['高速轴', t.hs, 0]];
        const full = Math.sqrt(1687.5);
        let h = '';
        rows.forEach(([n, rpm, r], i) => {
          const y = 6 + i * 34;
          const w = (Math.sqrt(Math.max(0, rpm)) / full) * (W - 92);
          const on = (s.focusKey === 'hs' && i === 3) || (s.focusKey === 'rotor' && i === 0);
          h += `<text x="2" y="${y + 9}" font-size="9.4" font-weight="600" fill="${C.ink}">${n}</text>`;
          h += `<rect x="52" y="${y}" width="${Math.max(1.5, w).toFixed(1)}" height="11" fill="${on ? C.accent : C.ink}"/>`;
          h += `<text x="${W - 2}" y="${y + 9.5}" font-size="9.6" font-weight="600" text-anchor="end" fill="${on ? C.accent : C.ink}" font-family="${MONO}">${fmt(rpm, 1)}</text>`;
          h += `<text x="52" y="${y + 20}" font-size="6.6" fill="${C.mute}" letter-spacing=".8">RPM</text>`;
          if (r) h += `<text x="${W - 2}" y="${y + 21}" font-size="7.4" text-anchor="end" fill="${C.mute}" font-family="${MONO}">× ${r.toFixed(2)}</text>`;
        });
        sb.innerHTML = h;
      }
      // controls
      const setBtn = (n, on) => {
        n.style.background = on ? C.ink : '#fff';
        n.style.color = on ? '#fff' : C.ink;
        n.style.borderColor = on ? C.ink : C.line;
      };
      for (const k of CUTS) setBtn(btn[k], s.cut === k);
      for (const k of VIEWS) setBtn(btn[k], s.view === k);
      btn.pause.textContent = s.paused ? '▶ 继续' : '❚❚ 暂停';
      btn.pause.style.background = s.paused ? C.accent : '#fff';
      btn.pause.style.color = s.paused ? '#fff' : C.ink;
      btn.pause.style.borderColor = s.paused ? C.accent : C.line;
      btn.tour.textContent = s.tour ? '● 自动导览中' : '▶ 恢复导览';
      setBtn(btn.tour, s.tour);
      sWind.knob.style.left = `${knobX(t.v / 25).toFixed(1)}px`;
      sWind.val.textContent = `${t.v.toFixed(1)} m/s`;
      sExplode.knob.style.left = `${knobX(s.explode).toFixed(1)}px`;
      sExplode.val.textContent = `${Math.round(s.explode * 100)} %`;
      sPlay.knob.style.left = `${knobX(s.playK).toFixed(1)}px`;
      sPlay.val.textContent = s.playText;
      chip.textContent = s.film ? '自动导览 · 30 秒拆解演示' : s.tour ? '自动导览 · 点击任意处接管' : '手动控制 · 25 秒无操作后恢复导览';
      // timeline
      tlFill.style.width = `${(Math.min(1, s.t / DURATION) * TL.w).toFixed(1)}px`;
      chips.forEach((c, i) => {
        const on = i === s.stage;
        c.style.color = on ? C.ink : C.mute;
        c.firstElementChild.style.background = on ? C.accent : i < s.stage ? C.ink : C.faint;
      });
      // callouts: a label in the gutter, a thin leader to its point in the machine
      let lh = '';
      let ch = '';
      for (const c of layout(s.callouts || [])) {
        const [ax, ay] = c.at;
        const ex = c.side < 0 ? c.edge + 8 : c.edge - 8;
        const kx = c.side < 0 ? c.edge + 34 : c.edge - 34;
        const col = c.focus ? C.accent : C.mute;
        lh += `<polyline points="${ax.toFixed(1)},${ay.toFixed(1)} ${kx},${(c.ly + 5).toFixed(1)} ${ex},${(c.ly + 5).toFixed(1)}" fill="none" stroke="${col}" stroke-width="${c.focus ? 1.1 : 0.8}" opacity="${c.o.toFixed(2)}"/><circle cx="${ax.toFixed(1)}" cy="${ay.toFixed(1)}" r="2.4" fill="${c.focus ? C.accent : C.ink}" stroke="#fff" stroke-width="0.8" opacity="${c.o.toFixed(2)}"/>`;
        const pos = c.side < 0 ? `right:${(1600 - c.edge).toFixed(1)}px;top:${(c.ly - 8).toFixed(1)}px;text-align:right` : `left:${c.edge.toFixed(1)}px;top:${(c.ly - 8).toFixed(1)}px`;
        ch += `<div class="call" style="position:absolute;${pos};opacity:${c.o.toFixed(2)}"><b style="color:${c.focus ? C.accent : C.ink}">${c.name}</b><span>${c.sub}</span></div>`;
      }
      const key = ch + lh;
      if (key !== lastCall) {
        callSvg.innerHTML = lh;
        callG.innerHTML = ch;
        lastCall = key;
      }
      pointer(s.cursor);
    },
    pointer,
  };
}
export {V};
