// The offshore machine's overlay: the title and the stage line top left, six telemetry cards and the three-step
// electrical chain down the left, the power curve, the operator's eight views and his controls on the right, the
// tour's eight stages along the bottom, and callouts with thin leaders into the machine. Fixed 1600 x 900 CSS layout;
// update(s) redraws every live part from the frame's state. One accent (signal vermilion) marks what is working now.
import {BETZ, BETZ_CURVE, POWER_CURVE, RATIO, V} from './aero.js';
import {CUTS, CUT_LABEL, ELEC_STAGES, L, PALETTE, VIEWS, VIEW_LABEL} from './layout.js';

export {CUTS, CUT_LABEL, VIEWS, VIEW_LABEL};

export const C = {ink: '#16181b', mute: '#8b8f95', faint: '#c9ccd0', line: '#e1e3e6', panel: 'rgba(248,248,249,.94)', accent: PALETTE.accent, bar: '#e6e7e9'};
export const STAGES = VIEWS.map((k) => VIEW_LABEL[k]);
export const DURATION = 40;
export const STAGE_AT = VIEWS.map((_, i) => (DURATION * i) / VIEWS.length);
const MONO = "'JetBrains Mono', ui-monospace, monospace";
const CSS = `
#app{font-family:'Inter Variable','Inter','Microsoft YaHei','PingFang SC',system-ui,sans-serif;color:${C.ink};-webkit-font-smoothing:antialiased;font-variant-numeric:tabular-nums}
.ui{position:absolute;inset:0;pointer-events:none}
.pn{position:absolute;background:${C.panel};border:1px solid ${C.line};box-shadow:0 1px 2px rgba(20,22,26,.04)}
.cp{font-size:9.6px;font-weight:600;letter-spacing:1.4px;text-transform:uppercase;white-space:nowrap}
.un{font-size:9px;font-weight:500;letter-spacing:1px;white-space:nowrap;color:#8b8f95}
.mu{color:${C.mute}}
.tb{position:absolute;height:24px;padding:0 8px;display:flex;align-items:center;justify-content:center;font-size:10px;font-weight:600;letter-spacing:.6px;border:1px solid ${C.line};background:#fff;color:${C.ink};white-space:nowrap;box-sizing:border-box}
.call{position:absolute;white-space:nowrap;line-height:1.25;text-shadow:0 0 2px #fff,0 0 4px #fff,0 0 7px rgba(255,255,255,.95),0 0 12px rgba(255,255,255,.8)}
.call b{display:block;font-size:12px;font-weight:600;letter-spacing:.2px}
.call span{display:block;font-size:8.4px;font-weight:600;letter-spacing:1px;color:#6c7076;text-transform:uppercase;margin-top:2px}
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
const num = (x) => (Number.isFinite(x) ? x : 0);
const LV = {left: 35, w: 265};
const RV = {left: 1300, w: 265};

// the model's own numbers, so the header can never drift from the drawing
const ROTOR_D = Math.round(L.bladeTip * 2);
const DEPTH = Math.round(Math.abs(L.seabedY));
const PENETRATION = Math.round(Math.abs(L.seabedY - L.mpToeY));
const GR = Number.isFinite(RATIO?.total) ? RATIO.total : 36;
const V_RATED = Number.isFinite(V?.vRated) ? V.vRated : 11.5;
const P_RATED = Number.isFinite(V?.pRated) ? V.pRated / 1e6 : 10;
const BETZ_PC = BETZ * 100;

// the six cards: label, unit, the key in the telemetry, the bar's full scale
const CARDS = [
  {k: 'wind', zh: '风速', en: 'WIND SPEED', unit: 'm/s', max: 25, d: 1, ticks: [3.0, 11.5, 25]},
  {k: 'power', zh: '并网发电功率', en: 'POWER', unit: 'MW', max: P_RATED, d: 2},
  {k: 'rotor', zh: '叶轮转速', en: 'ROTOR', unit: 'RPM', max: 10.5, d: 2},
  {k: 'array', zh: '66 kV 外送电流', en: 'ARRAY CURRENT', unit: 'A', max: 100, d: 1},
  {k: 'wave', zh: '有效波高', en: 'WAVE Hs', unit: 'm', max: 6, d: 2},
  {k: 'moment', zh: '泥面倾覆力矩', en: 'MUDLINE MOMENT', unit: 'MN·m', max: 280, d: 0},
];
const CARD_TOP = 120;
const CARD_H = 76;
const CARD_GAP = 7;

// the three links of the chain, read from the shared electrical contract (colour and voltage included)
const linkOf = (id) => ELEC_STAGES.find((e) => e.id === id) || {};
const LINKS = [
  {s: linkOf('gen_to_conv'), zh: '永磁发电机 · PMSG', key: 'iGen', fallback: {volt: '690 V', color: '#ff5a1f'}},
  {s: linkOf('drip_loop'), zh: '扭缆环 / 塔筒垂缆', key: 'iTower', fallback: {volt: '3.3 kV', color: '#f59e0b'}},
  {s: linkOf('jtube_subsea'), zh: '升压变 / J 型管 / 海缆', key: 'iArray', fallback: {volt: '66 kV', color: '#00d4ff'}},
];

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
  // the centre of a control, computed from the layout rather than measured, so a scaled #app cannot shift a click
  const spots = {};
  const button = (k, x, y, w, h, label) => {
    const n = add(`<div class="tb" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px">${label}</div>`);
    spots[k] = [x + w / 2, y + h / 2];
    return n;
  };

  // ------------------------------------------------------------ title and stage line
  add(`<div style="${abs(LV.left, 30, `width:46px;height:3px;background:${C.accent}`)}"></div>`);
  add(`<div style="${abs(LV.left, 42, 'font-size:23px;font-weight:700;letter-spacing:-.2px;white-space:nowrap')}">10.0 MW 海上单桩风力发电机组</div>`);
  add(`<div class="cp mu" style="${abs(LV.left + 1, 76, 'font-weight:500;letter-spacing:1.15px;font-size:9px')}">Ø${ROTOR_D} M &nbsp;•&nbsp; ${DEPTH} M 水深 &nbsp;•&nbsp; ${PENETRATION} M 单桩入泥 &nbsp;•&nbsp; 66 KV 海底阵列外送</div>`);
  const stageNo = add(`<div class="cp" style="${abs(LV.left + 1, 95, `font-weight:700;color:${C.accent}`)}"></div>`);
  const stageName = add(`<div style="${abs(LV.left + 54, 93, 'font-size:12.5px;font-weight:600;white-space:nowrap')}"></div>`);

  // ------------------------------------------------------------ telemetry cards
  const cards = CARDS.map((c, i) => {
    const y = CARD_TOP + i * (CARD_H + CARD_GAP);
    add(`<div class="pn" data-p="card" data-k="${c.k}" style="left:${LV.left}px;top:${y}px;width:${LV.w}px;height:${CARD_H}px"></div>`);
    add(`<div class="cp mu" data-l="${c.k}" style="${abs(LV.left + 11, y + 9, 'font-weight:500')}">${c.zh} <span style="letter-spacing:1.1px;font-size:8.2px">${c.en}</span></div>`);
    const val = add(`<div data-v="${c.k}" style="${abs(LV.left + 10, y + 24, `font-family:${MONO};font-size:27px;font-weight:600;letter-spacing:-.9px;line-height:1`)}"></div>`);
    const unit = add(`<div class="un" data-un="${c.k}" style="position:absolute;right:${1600 - LV.left - LV.w + 12}px;top:${y + 36}px;text-align:right">${c.unit}</div>`);
    const barW = LV.w - 22;
    add(`<div style="${abs(LV.left + 11, y + CARD_H - 8, `width:${barW}px;height:3px;background:${C.bar}`)}"></div>`);
    const fill = add(`<div style="${abs(LV.left + 11, y + CARD_H - 8, `width:0;height:3px;background:${C.ink}`)}"></div>`);
    // the wind card carries the cut-in / rated / cut-out marks; the label is nudged in at both ends so it stays inside
    const ticks = (c.ticks || []).map((t) => {
      const x = LV.left + 11 + (barW * t) / c.max;
      const shift = t / c.max > 0.92 ? '-100%' : t / c.max < 0.08 ? '0' : '-50%';
      add(`<div style="${abs(x, y + CARD_H - 12, `width:1px;height:6px;background:${C.mute}`)}"></div>`);
      add(`<div style="position:absolute;left:${x}px;top:${y + 55}px;transform:translateX(${shift});font-family:${MONO};font-size:6.6px;font-weight:600;color:${C.mute};letter-spacing:.2px">${t.toFixed(1)}</div>`);
      return t;
    });
    return {...c, val, unit, fill, ticks};
  });

  // ------------------------------------------------------------ the electrical chain
  const EP = {x: LV.left, y: CARD_TOP + 6 * (CARD_H + CARD_GAP) + 8, w: LV.w, h: 196};
  add(`<div class="pn" data-p="ep" style="left:${EP.x}px;top:${EP.y}px;width:${EP.w}px;height:${EP.h}px"></div>`);
  add(`<div class="cp" style="${abs(EP.x + 11, EP.y + 10, 'font-weight:700')}">三级电气传输链路 <span class="mu" style="font-weight:500">CHAIN</span></div>`);
  const eRows = LINKS.map((l, i) => {
    const y = EP.y + 28 + i * 44;
    const volt = String(l.s.voltage || l.fallback.volt).replace(/\s*AC$/i, '');
    const color = l.s.color || l.fallback.color;
    add(`<div style="position:absolute;left:${EP.x + 11}px;top:${y}px;width:8px;height:8px;border-radius:50%;background:${color}"></div>`);
    add(`<div style="position:absolute;left:${EP.x + 26}px;top:${y - 3}px;font-family:${MONO};font-size:11.5px;font-weight:700;letter-spacing:0">${volt}</div>`);
    add(`<div style="position:absolute;left:${EP.x + 26}px;top:${y + 12}px;font-size:9px;font-weight:500;color:${C.mute};white-space:nowrap">${l.zh}</div>`);
    const cur = add(`<div style="position:absolute;left:${EP.x + 11}px;top:${y - 4}px;right:${1600 - EP.x - EP.w + 12}px;text-align:right;font-family:${MONO};font-size:13px;font-weight:600;letter-spacing:-.2px"></div>`);
    return {cur};
  });
  add(`<div style="${abs(EP.x + 11, EP.y + 160, `width:${EP.w - 22}px;height:1px;background:${C.line}`)}"></div>`);
  const eFoot = [
    {zh: '综合效率', en: 'η', key: 'eta'},
    {zh: '变桨角', en: 'β', key: 'pitch'},
  ].map((f, i) => {
    const x = EP.x + 11 + i * 122;
    add(`<div class="cp mu" style="${abs(x, EP.y + 168, 'font-weight:500;font-size:8.8px;letter-spacing:.7px')}">${f.zh} <span style="letter-spacing:.6px">${f.en}</span></div>`);
    return add(`<div style="${abs(x, EP.y + 180, `font-family:${MONO};font-size:13px;font-weight:600;white-space:nowrap`)}"></div>`);
  });
  // Three short lines under the chain panel. They share the page with the timeline chips, which start at x = 330, so
  // every line has to stay inside the 265 px left column: a line that grew with its numbers (a gale's Hs and thrust)
  // would otherwise run under the first chip. Hence the tight leading and the split across three rows.
  const footLine = (y) => add(`<div class="cp mu" style="${abs(LV.left + 1, y, 'font-weight:500;font-size:8.2px;letter-spacing:.3px;font-family:' + MONO)}"></div>`);
  const eLine = footLine(EP.y + EP.h + 5);
  const eLine2 = footLine(EP.y + EP.h + 16);
  const clock = footLine(EP.y + EP.h + 27);

  // ------------------------------------------------------------ power curve
  const PC = {x: RV.left, y: 30, w: RV.w, h: 272};
  add(`<div class="pn" data-p="pc" style="left:${PC.x}px;top:${PC.y}px;width:${PC.w}px;height:${PC.h}px"></div>`);
  add(`<div class="cp" style="${abs(PC.x + 11, PC.y + 10, 'font-weight:700')}">功率曲线 <span class="mu" style="font-weight:500">P (v)</span></div>`);
  const pcLive = add(`<div class="cp" style="${abs(PC.x + 11, PC.y + 10, `right:${1600 - PC.x - PC.w + 11}px;text-align:right;font-weight:700;color:${C.accent}`)}"></div>`);
  const pc = add(`<svg style="${abs(PC.x + 6, PC.y + 28)}" width="${PC.w - 12}" height="${PC.h - 36}"></svg>`);

  // ------------------------------------------------------------ controls
  const CT = {x: RV.left, y: 312, w: RV.w, h: 452};
  add(`<div class="pn" data-p="ct" style="left:${CT.x}px;top:${CT.y}px;width:${CT.w}px;height:${CT.h}px"></div>`);
  const x0 = CT.x + 11;
  const vw = (CT.w - 22 - 6) / 2; // two view columns
  const cw = (CT.w - 22 - 8) / 3; // three cut modes
  const btn = {};

  add(`<div class="cp mu" style="${abs(x0, CT.y + 10, 'font-weight:500')}">机位 VIEW</div>`);
  VIEWS.forEach((k, i) => {
    btn[k] = button(k, x0 + (i % 2) * (vw + 6), CT.y + 25 + Math.floor(i / 2) * 29, vw, 24, VIEW_LABEL[k]);
  });

  add(`<div class="cp mu" style="${abs(x0, CT.y + 146, 'font-weight:500')}">剖切模式 CUTAWAY</div>`);
  CUTS.forEach((k, i) => {
    btn[k] = button(k, x0 + i * (cw + 4), CT.y + 160, cw, 24, CUT_LABEL[k]);
  });

  add(`<div class="cp mu" style="${abs(x0, CT.y + 192, 'font-weight:500')}">海上图层 LAYERS</div>`);
  btn.ocean = button('ocean', x0, CT.y + 206, vw, 24, '海面水体');
  btn.current = button('current', x0 + vw + 6, CT.y + 206, vw, 24, '电流走向');

  const SL = {x: x0 + 2, w: CT.w - 24 - 62};
  const slider = (label, y) => {
    add(`<div class="cp mu" style="${abs(x0, y, 'font-weight:500')}">${label}</div>`);
    const val = add(`<div class="cp" style="${abs(x0, y, `right:${1600 - CT.x - CT.w + 11}px;text-align:right;font-family:${MONO};font-weight:700;font-size:10.5px;letter-spacing:0`)}"></div>`);
    add(`<div style="${abs(SL.x, y + 22, `width:${SL.w}px;height:2px;background:${C.line}`)}"></div>`);
    const knob = add(`<div style="${abs(SL.x, y + 17, `width:9px;height:11px;margin-left:-4.5px;background:${C.accent}`)}"></div>`);
    return {val, knob, y: y + 22};
  };
  const sWind = slider('风速 WIND', CT.y + 238);
  const sExplode = slider('爆炸拆解 EXPLODE', CT.y + 282);
  const sPlay = slider('播放倍速 PLAYBACK', CT.y + 326);

  btn.pause = button('pause', x0, CT.y + 366, vw, 24, '❚❚ 暂停');
  btn.tour = button('tour', x0 + vw + 6, CT.y + 366, vw, 24, '▶ 自动导览');
  add(`<div class="cp mu" style="${abs(x0, CT.y + 400, 'font-weight:500;font-size:8.4px;letter-spacing:.7px;line-height:1.5')}">拖拽旋转 · 滚轮缩放 · 1-8 切换机位<br>H 隐藏面板 · 空格暂停 · 方向键调风速</div>`);
  const chip = add(`<div class="cp" style="${abs(x0, CT.y + 432, `font-weight:700;color:${C.accent}`)}"></div>`);

  // ------------------------------------------------------------ stage timeline
  const TL = {x: 330, w: 940};
  add(`<div style="${abs(TL.x, 879, `width:${TL.w}px;height:2px;background:${C.line}`)}"></div>`);
  const tlFill = add(`<div style="${abs(TL.x, 879, `width:0;height:2px;background:${C.accent}`)}"></div>`);
  const chips = STAGES.map((n, i) => {
    const x = TL.x + (TL.w * STAGE_AT[i]) / DURATION;
    return add(`<div class="chip" style="left:${x}px"><i></i>${String(i + 1).padStart(2, '0')} ${n}</div>`);
  });

  // ------------------------------------------------------------ callouts, the pointer
  const callSvg = add(`<svg data-callouts style="position:absolute;inset:0;overflow:visible" width="1600" height="900"></svg>`);
  const callG = add(`<div data-callouts style="position:absolute;inset:0"></div>`);
  const ring = add(`<div class="ring"></div>`);
  const cur = add(`<div class="cur"><svg width="22" height="22" viewBox="0 0 34 34"><path d="M4 3 L30 13.5 L17.5 17.5 L13.5 30 Z" fill="#111" stroke="#fff" stroke-width="2.2" stroke-linejoin="round"/></svg></div>`);
  const knobX = (v) => SL.x + v * SL.w;

  const pointer = (c) => {
    if (!c) return;
    cur.style.display = c.x < 0 ? 'none' : 'block';
    cur.style.transform = `translate(${(c.x - 3).toFixed(2)}px, ${(c.y - 2).toFixed(2)}px) scale(${c.press ? 0.88 : 1})`;
    ring.style.left = `${c.ringX}px`;
    ring.style.top = `${c.ringY}px`;
    ring.style.opacity = String(c.ring * 0.85);
    ring.style.transform = `scale(${(0.35 + 0.9 * (1 - c.ring)).toFixed(3)})`;
  };

  // label positions: the anchor's side decides the gutter, the anchors' heights order the labels. PL/PR are the
  // panels' inner edges, which no label may cross; GX is the label line just outside the 3-D subject.
  const GX = {l: 412, r: 1188};
  const PL = 306;
  const PR = 1294;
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
        out.push({...c, side, ly, edge, w});
        y = ly + 54;
      }
    }
    return out;
  };

  let lastCall = '';
  let lastPc = '';
  return {
    spots,
    windKnob: (v) => [knobX(v), sWind.y],
    explodeKnob: (v) => [knobX(v), sExplode.y],
    playKnob: (v) => [knobX(v), sPlay.y],
    btn,
    root: ui,
    update(s) {
      const t = s.tel || {};
      // title
      stageNo.textContent = `${String(s.stage + 1).padStart(2, '0')} / 08`;
      stageName.textContent = `${STAGES[s.stage] || ''}${s.stageSub ? ' · ' + s.stageSub : ''}`;
      // cards
      const val = {wind: num(t.v), power: num(t.peMW), rotor: num(t.rpm), array: num(t.iArray), wave: num(t.waveHs), moment: num(t.mudlineMomentMNm)};
      for (const c of cards) {
        const x = val[c.k];
        const on = s.focusKey === c.k;
        c.val.textContent = fmt(x, c.d);
        c.val.style.color = on ? C.accent : C.ink;
        c.fill.style.width = `${(Math.min(1, Math.max(0, x / c.max)) * (LV.w - 22)).toFixed(1)}px`;
        c.fill.style.background = on ? C.accent : C.ink;
      }
      // the three links of the chain
      const cur3 = [num(t.iGen), num(t.iTower), num(t.iArray)];
      eRows.forEach((r, i) => (r.cur.textContent = `${fmt(cur3[i], 0)} A`));
      eFoot[0].textContent = `${(num(t.etaTotal) * 100).toFixed(1)} %`;
      eFoot[1].textContent = `${num(t.pitch).toFixed(1)}°`;
      eLine.textContent = `外送 ${num(t.pExportMW).toFixed(2)} MW · 损耗 ${fmt(num(t.lossesKW), 0)} kW`;
      eLine2.textContent = `Cp ${num(t.cp).toFixed(3)} · λ ${num(t.lam).toFixed(2)} · ${GR.toFixed(1)} : 1`;
      clock.textContent = `Hs ${num(t.waveHs).toFixed(2)} M · Tp ${num(t.waveTp).toFixed(1)} S · 偏航 ${t.yaw >= 0 ? '+' : '−'}${Math.abs(num(t.yaw)).toFixed(1)}°`;

      // power curve: P(v) with the Betz limit, the rated line and the live point
      const top = Math.ceil(P_RATED * 1.04 * 10) / 10;
      const pcKey = `${num(t.v).toFixed(2)}|${num(t.peMW).toFixed(2)}`;
      if (pcKey !== lastPc) {
        lastPc = pcKey;
        const W = PC.w - 12;
        const H = PC.h - 36;
        const X = (v) => 30 + (v / 25) * (W - 38);
        const Y = (p) => H - 26 - (Math.min(p, top) / top) * (H - 46);
        let h = `<text x="2" y="${Y(top * 0.9) + 3}" font-size="7" fill="${C.mute}">MW</text>`;
        for (let p = 0; p <= P_RATED + 0.01; p += 2)
          h += `<text x="24" y="${Y(p) + 2.5}" font-size="7" text-anchor="end" fill="${C.mute}">${p}</text><line x1="${X(0)}" x2="${X(25)}" y1="${Y(p)}" y2="${Y(p)}" stroke="${p ? C.line : C.ink}" stroke-width="${p ? 0.6 : 0.8}"/>`;
        for (const v of [0, 5, 10, 15, 20, 25]) h += `<text x="${X(v)}" y="${H - 14}" font-size="7" text-anchor="middle" fill="${C.mute}">${v}</text>`;
        h += `<text x="${X(25)}" y="${H - 4}" font-size="6.4" text-anchor="end" fill="${C.mute}" letter-spacing=".8">风速 m/s</text>`;
        // the Betz limit leaves the top of the chart around 11 m/s: draw it only while it is on the page
        let bz = '';
        for (const [v, p] of BETZ_CURVE) if (p <= top) bz += `${bz ? 'L' : 'M'}${X(v).toFixed(1)} ${Y(p).toFixed(1)}`;
        h += `<path d="${bz}" fill="none" stroke="${C.mute}" stroke-width="1" stroke-dasharray="3 2.5"/><text x="${X(3.2)}" y="${Y(top) + 12}" font-size="6.4" fill="${C.mute}" letter-spacing=".4">贝茨极限 ${BETZ_PC.toFixed(1)}%</text>`;
        h += `<line x1="${X(0)}" x2="${X(25)}" y1="${Y(P_RATED)}" y2="${Y(P_RATED)}" stroke="${C.ink}" stroke-width="0.8" stroke-dasharray="5 3"/><text x="${X(25)}" y="${Y(P_RATED) - 4}" font-size="6.4" text-anchor="end" fill="${C.ink}" letter-spacing=".5">额定 ${P_RATED.toFixed(1)} MW</text>`;
        // the rated wind: the pitch starts here and the machine holds 10 MW above it
        h += `<line x1="${X(V_RATED)}" x2="${X(V_RATED)}" y1="${Y(0)}" y2="${Y(P_RATED)}" stroke="${C.accent}" stroke-width="0.6" stroke-dasharray="2 3" opacity=".45"/><text x="${X(V_RATED) + 3}" y="${Y(P_RATED * 0.55)}" font-size="6.2" fill="${C.accent}" opacity=".8">额定 ${V_RATED.toFixed(1)}</text>`;
        let d = '';
        for (const [v, p] of POWER_CURVE) d += `${d ? 'L' : 'M'}${X(v).toFixed(1)} ${Y(p).toFixed(1)}`;
        h += `<path d="${d} L${X(25)} ${Y(0)} L${X(0)} ${Y(0)} Z" fill="rgba(22,24,27,.06)"/><path d="${d}" fill="none" stroke="${C.ink}" stroke-width="1.6"/>`;
        h += `<line x1="${X(num(t.v))}" x2="${X(num(t.v))}" y1="${Y(num(t.peMW))}" y2="${Y(0)}" stroke="${C.accent}" stroke-width="0.8" opacity=".5"/><circle cx="${X(num(t.v))}" cy="${Y(num(t.peMW))}" r="3.6" fill="${C.accent}" stroke="#fff" stroke-width="1.2"/>`;
        pc.innerHTML = h;
        pcLive.textContent = `${num(t.v).toFixed(1)} m/s · ${num(t.peMW).toFixed(2)} MW`;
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
      btn.tour.textContent = s.tour ? '● 自动导览中' : '▶ 自动导览';
      setBtn(btn.tour, s.tour);
      btn.ocean.textContent = `海面水体 ${s.ocean ? 'ON' : 'OFF'}`;
      btn.current.textContent = `电流走向 ${s.current ? 'ON' : 'OFF'}`;
      setBtn(btn.ocean, s.ocean);
      setBtn(btn.current, s.current);
      sWind.knob.style.left = `${knobX(Math.min(1, Math.max(0, num(t.v) / 25))).toFixed(1)}px`;
      sWind.val.textContent = `${num(t.v).toFixed(1)} m/s`;
      sExplode.knob.style.left = `${knobX(Math.min(1, Math.max(0, s.explode))).toFixed(1)}px`;
      sExplode.val.textContent = `${Math.round(Math.min(1, Math.max(0, s.explode)) * 100)} %`;
      sPlay.knob.style.left = `${knobX(Math.min(1, Math.max(0, s.playK))).toFixed(1)}px`;
      sPlay.val.textContent = s.playText || '';
      chip.textContent = s.film ? '自动导览 · 40 秒八机位演示' : s.tour ? '自动导览 · 点击任意处接管' : '手动控制 · 25 秒无操作后恢复导览';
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
