{
const $ = id => document.getElementById(id);
const BD = '০১২৩৪৫৬৭৮৯';
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const MODEL_URL = 'model/hrqol_cluster_model.json';
const GROUP_KEY = {'Favorable': 0, 'Fairly Favorable': 1, 'Non-Favorable': 2};
const PC = ['var(--p0)', 'var(--p1)', 'var(--p2)'];
const TOP_N = 6;

let L = 'bn';
try { const s = localStorage.getItem('hrqol_lang'); if (s === 'en' || s === 'bn') L = s; } catch (e) {}
const S = () => STR[L];
const tr = o => (o && typeof o === 'object' && !Array.isArray(o)) ? o[L] : o;
const num = (x, d = 0) => { const s = (typeof x === 'number' ? x.toFixed(d) : String(x)).replace('-', '−'); return L === 'bn' ? s.replace(/[0-9]/g, c => BD[c]) : s; };
const PN = i => S().profiles[i];

let M = null, A = {}, tab = null, prevG = null, bmiMode = 'wh', W = {w: '', h: ''}, modelState = 'loading',
    showAll = false, resetArmed = null, current = 0;

/* ---------- model: model/hrqol_cluster_model.json from the Kaggle run (Website_Model folder) ---------- */
function checkModel(m) {
  for (const k of ['features', 'scaler_mean', 'scaler_scale', 'centroids_scaled', 'shap_base_values', 'groups'])
    if (!m || !(k in m)) throw new Error(`"${k}" missing`);
  const n = m.features.length;
  if (m.scaler_mean.length !== n || m.scaler_scale.length !== n || m.centroids_scaled.some(c => c.length !== n)) throw new Error('sizes do not match');
  const known = STEPS.flatMap(s => s.q.map(q => q.k)), miss = m.features.filter(f => !known.includes(f));
  if (miss.length) throw new Error('features not in this questionnaire: ' + miss.join(', '));
  return m;
}
function loadModel(m) {
  M = checkModel(m);
  M.order = M.groups.map(g => GROUP_KEY[g] ?? 0);
  modelState = 'ok';
  render();
}

/* ---------- questions ---------- */
const inModel = q => !M || M.features.includes(q.k);
const VS = () => STEPS.filter(s => s.q.some(inModel));
const QS = () => VS().flatMap(s => s.q).filter(inModel);
const answered = q => typeof A[q.k] === 'number' && !isNaN(A[q.k]);
const opts = q => tr(q.o);
const isYN = q => q.o && q.o.en.length === 2 && q.o.en.some(o => o[1] === 'Yes') && q.o.en.some(o => o[1] === 'No');
const showVal = (q, v) => { if (q.o) { const o = opts(q).find(x => x[0] === v) || [0, '']; return o[2] || o[1]; } return q.type === 'bmi' ? num(v, 1) : num(v); };
function rangeNote(q) {
  if (!M || !answered(q)) return '';
  const j = M.features.indexOf(q.k), lo = M.feature_min?.[j], hi = M.feature_max?.[j];
  if (lo === undefined || hi === undefined || (A[q.k] >= lo && A[q.k] <= hi)) return '';
  const d = q.type === 'bmi' ? 1 : 0;
  return `<p class="note">${S().outOfRange(num(lo, d), num(hi, d))}</p>`;
}
const radio = (q, v, extra = '') => `<input type="radio" name="${q.k}" value="${v}"${A[q.k] === v ? ' checked' : ''} ${extra}>`;

function qHTML(q) {
  const s = S(), note = `<div class="nslot" id="n-${q.k}">${rangeNote(q)}</div>`;
  if (q.type === 'num') return `<div class="q" id="q-${q.k}"><label class="qt" for="in-${q.k}">${tr(q.t)}</label>
    <div class="field"><input type="number" id="in-${q.k}" data-k="${q.k}" min="${q.min}" max="${q.max}" step="${q.step}" inputmode="numeric" value="${answered(q) ? A[q.k] : ''}"><span class="unit">${tr(q.unit)}</span></div>${note}</div>`;
  if (q.type === 'bmi') {
    const body = bmiMode === 'wh'
      ? `<div class="field"><label class="sub" for="in-w">${s.weight}</label><input type="number" id="in-w" data-b="w" min="25" max="200" step="0.1" inputmode="decimal" value="${esc(W.w)}"><span class="unit">${s.kg}</span>
         <label class="sub" for="in-h">${s.height}</label><input type="number" id="in-h" data-b="h" min="100" max="220" step="0.1" inputmode="decimal" value="${esc(W.h)}"><span class="unit">${s.cm}</span>
         <output class="bmiout" id="bmiOut">${answered(q) ? 'BMI ' + num(A.BMI, 1) : ''}</output></div>
         <button class="link" type="button" id="bmiSwap">${s.bmiDirect}</button>`
      : `<div class="field"><label class="sub" for="in-BMI">BMI</label><input type="number" id="in-BMI" data-k="BMI" min="10" max="60" step="0.1" inputmode="decimal" value="${answered(q) ? A.BMI : ''}"><span class="unit">kg/m²</span></div>
         <button class="link" type="button" id="bmiSwap">${s.bmiCalc}</button>`;
    return `<div class="q" id="q-${q.k}"><p class="qt" id="t-${q.k}">${tr(q.t)}</p><p class="hint">${tr(q.h)}</p>${body}${note}</div>`;
  }
  if (q.type === 'vas') return `<fieldset class="q" id="q-${q.k}"><legend class="qt">${tr(q.t)}</legend>
    <ul class="hl">${tr(q.hl).map(x => `<li>${x}</li>`).join('')}</ul>
    <div class="vas"><div class="vasrow"><input type="range" id="rg-${q.k}" data-k="${q.k}" min="0" max="100" step="1" value="${answered(q) ? A[q.k] : 50}" aria-label="EQ-VAS" class="${answered(q) ? '' : 'unset'}">
      <div class="field tight"><input type="number" id="in-${q.k}" data-k="${q.k}" min="0" max="100" step="1" inputmode="numeric" value="${answered(q) ? A[q.k] : ''}" aria-label="EQ-VAS"><span class="unit">${tr(q.unit)}</span></div></div>
      <div class="scale" aria-hidden="true"><span>${num(0)}</span><span>${num(50)}</span><span>${num(100)}</span></div></div>${note}</fieldset>`;
  if (q.col) return `<fieldset class="q eq" id="q-${q.k}"><legend class="qt">${tr(q.t)}</legend>
    <div class="eqlist">${opts(q).map(o => `<label class="eqrow"><span>${o[1]}</span>${radio(q, o[0])}<i class="box" aria-hidden="true"></i></label>`).join('')}</div>${note}</fieldset>`;
  return `<fieldset class="q" id="q-${q.k}"><legend class="qt">${tr(q.t)}</legend>
    <div class="choices">${opts(q).map(o => `<label class="choice">${radio(q, o[0])}<i class="box" aria-hidden="true"></i><span>${o[1]}</span></label>`).join('')}</div>${note}</fieldset>`;
}
function ynHTML(qs, sec) {
  const s = S();
  return `<table class="yn"><thead><tr><th scope="col" class="sr">${s.question}</th><th scope="col" id="hy-${sec}">${s.yes}</th><th scope="col" id="hn-${sec}">${s.no}</th></tr></thead><tbody>
    ${qs.map(q => `<tr id="q-${q.k}"><th scope="row" id="t-${q.k}">${tr(q.t)}</th>${['Yes', 'No'].map(w => {
      const v = q.o.en.find(o => o[1] === w)[0];
      return `<td><label class="tick">${radio(q, v, `aria-labelledby="t-${q.k} ${w === 'Yes' ? 'hy' : 'hn'}-${sec}"`)}<i class="box" aria-hidden="true"></i></label></td>`; }).join('')}</tr>`).join('')}
  </tbody></table>`;
}
function drawStatic() {
  const s = S();
  document.documentElement.lang = L;
  document.title = s.pageTitle;
  for (const k of ['title', 'subtitle', 'lead', 'privacy', 'navTitle', 'footer', 'credit']) $(k).textContent = s[k];
  $('skip').textContent = s.skip;
  $('eqcredit').textContent = s.eq;
  $('mgo').textContent = s.mobileGo;
  resetArmed = null; $('newBtn').textContent = s.newAssess; $('newBtn').classList.remove('armed');
  document.querySelectorAll('.lang button').forEach(b => b.setAttribute('aria-pressed', b.dataset.lang === L));
}
function drawSections() {
  $('sections').innerHTML = VS().map((st, i) => {
    const qs = st.q.filter(inModel); let html = '', run = [];
    const flush = () => { if (run.length) { html += ynHTML(run, i); run = []; } };
    for (const q of qs) { if (isYN(q)) run.push(q); else { flush(); html += qHTML(q); } }
    flush();
    return `<section class="sec" id="sec-${i}" aria-labelledby="sh-${i}"><h2 id="sh-${i}"><span class="no">${num(i + 1)}</span>${tr(st.t)}</h2>
      ${st.note ? `<p class="secnote">${tr(st.note)}</p>` : ''}${html}</section>`;
  }).join('');
  watchSections();
}
function drawNav() {
  const s = S(), all = QS(), done = all.filter(answered).length;
  $('count').textContent = s.answeredOf(num(all.length), num(done));
  $('progBar').style.width = (done / all.length * 100) + '%';
  $('secList').innerHTML = VS().map((st, i) => {
    const q = st.q.filter(inModel), d = q.filter(answered).length, full = d === q.length;
    return `<li><a href="#sec-${i}" class="${full ? 'done' : ''}" ${i === current ? 'aria-current="true"' : ''}>
      <span class="no">${full ? '✓' : num(i + 1)}</span><span class="nm">${tr(st.t)}</span><span class="ct">${s.nAnswered(num(d), num(q.length))}</span></a></li>`;
  }).join('');
}
let io = null;
function watchSections() {
  if (io) io.disconnect();
  if (!('IntersectionObserver' in window)) return;
  io = new IntersectionObserver(es => {
    for (const e of es) if (e.isIntersecting) {
      current = Number(e.target.id.split('-')[1]);
      document.querySelectorAll('#secList a').forEach((a, i) => a.toggleAttribute('aria-current', i === current));
    }
  }, {rootMargin: '-30% 0px -60% 0px'});
  document.querySelectorAll('.sec').forEach(s => io.observe(s));
}
function goTo(k) {
  const el = $('q-' + k); if (!el) return;
  el.scrollIntoView({behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center'});
  const f = el.querySelector('input'); if (f) setTimeout(() => f.focus({preventScroll: true}), 350);
  el.classList.remove('ping'); void el.offsetWidth; el.classList.add('ping');
}

/* ---------- input events ---------- */
$('sections').addEventListener('change', e => {
  const t = e.target;
  if (t.type === 'radio') { A[t.name] = Number(t.value); refreshNote(t.name); update(); }
});
$('sections').addEventListener('input', e => {
  const t = e.target;
  if (t.dataset.k) {
    const v = parseFloat(t.value); if (isNaN(v)) delete A[t.dataset.k]; else A[t.dataset.k] = v;
    if (t.dataset.k === 'VAS_Score') {
      const o = t.type === 'range' ? $('in-VAS_Score') : $('rg-VAS_Score');
      if (o && !isNaN(v)) o.value = v;
      $('rg-VAS_Score')?.classList.toggle('unset', isNaN(v));
    }
  }
  if (t.dataset.b) {
    W[t.dataset.b] = t.value; const w = parseFloat(W.w), h = parseFloat(W.h) / 100;
    if (w > 0 && h > 0.5) { A.BMI = Math.round(w / (h * h) * 10) / 10; $('bmiOut').textContent = 'BMI ' + num(A.BMI, 1); }
    else { delete A.BMI; $('bmiOut').textContent = ''; }
  }
  refreshNote(t.dataset.k || (t.dataset.b ? 'BMI' : null));
  update();
});
$('sections').addEventListener('click', e => { if (e.target.id === 'bmiSwap') { bmiMode = bmiMode === 'wh' ? 'direct' : 'wh'; drawSections(); } });
function refreshNote(k) { if (!k) return; const q = QS().find(x => x.k === k); if (q && $('n-' + k)) $('n-' + k).innerHTML = rangeNote(q); }

document.querySelector('.lang').addEventListener('click', e => {
  const b = e.target.closest('button[data-lang]'); if (!b || b.dataset.lang === L) return;
  L = b.dataset.lang; try { localStorage.setItem('hrqol_lang', L); } catch (err) {}
  drawStatic(); drawSections(); drawNav(); drawResult();
});
$('newBtn').addEventListener('click', () => {
  const b = $('newBtn');
  if (!Object.keys(A).length && !W.w && !W.h) return;
  if (!resetArmed) {
    b.textContent = S().newConfirm; b.classList.add('armed');
    resetArmed = setTimeout(() => { resetArmed = null; b.textContent = S().newAssess; b.classList.remove('armed'); }, 4000);
    return;
  }
  clearTimeout(resetArmed);
  A = {}; W = {w: '', h: ''}; bmiMode = 'wh'; tab = null; prevG = null; showAll = false;
  render(); window.scrollTo({top: 0});
  $('sections').querySelector('input')?.focus({preventScroll: true});
});
$('mgo').addEventListener('click', () => $('rail').scrollIntoView({behavior: 'smooth', block: 'start'}));

/* ---------- result ---------- */
function calc() {
  const z = M.features.map((f, j) => (A[f] - M.scaler_mean[j]) / M.scaler_scale[j]);
  const C = M.centroids_scaled, cbar = z.map((_, j) => C.reduce((a, c) => a + c[j], 0) / C.length);
  const d2 = C.map(c => c.reduce((a, cj, j) => a + (z[j] - cj) ** 2, 0));
  const gi = d2.indexOf(Math.min(...d2));
  const phi = C.map(c => z.map((zj, j) => 2 * (c[j] - cbar[j]) * zj));   // exact SHAP for the nearest-center rule
  return {d2, gi, phi};
}
// closeness to each profile: u_k = (1/d_k^2) / sum_j (1/d_j^2), shown as a percentage (not a probability)
const memb = d2 => { const inv = d2.map(d => 1 / Math.max(d, 1e-9)), s = inv.reduce((a, b) => a + b, 0); return inv.map(v => v / s * 100); };
// share of each answer in the explanation: |phi_j| / sum |phi| x 100
const shares = ph => { const t = ph.reduce((a, v) => a + Math.abs(v), 0) || 1; return ph.map(v => Math.abs(v) / t * 100); };

function loaderHTML() {
  const s = S();
  if (modelState === 'loading') return `<h2 class="rtitle" id="resultTitle">${s.resultTitle}</h2><p class="muted">${s.loading}</p>`;
  return `<h2 class="rtitle" id="resultTitle">${s.noModelTitle}</h2><p class="muted">${s.noModel}</p>
    <div class="drop" id="drop"><p>${s.dropHere}</p><label class="btn" for="file">${s.choose}</label>
    <input type="file" id="file" accept=".json,application/json" hidden><p class="err" id="err" role="alert"></p></div>`;
}
function bindLoader() {
  const drop = $('drop'); if (!drop) return;
  const read = f => f && f.text().then(t => loadModel(JSON.parse(t))).catch(err => { $('err').textContent = S().readFail + err.message; });
  $('file').addEventListener('change', e => read(e.target.files[0]));
  drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', e => { e.preventDefault(); drop.classList.remove('over'); read(e.dataTransfer.files[0]); });
}
function mobileBar(show, g, u) {
  const bar = $('mbar');
  if (!show) { bar.hidden = true; return; }
  bar.hidden = false; $('mdot').style.background = PC[g]; $('mtext').textContent = S().mobileText(PN(g), num(u, 0));
}
function drawResult() {
  const box = $('result'), s = S();
  if (!M) { box.innerHTML = loaderHTML(); bindLoader(); mobileBar(false); $('report').innerHTML = ''; return; }
  const all = QS(), left = all.filter(q => !answered(q));
  const test = M.test_only ? `<p class="testbanner" role="note">${s.testModel}</p>` : '';
  if (left.length) {
    box.innerHTML = `${test}<h2 class="rtitle" id="resultTitle">${s.resultTitle}</h2>
      <p class="leftnum">${s.left(left.length === 1 && L === 'en' ? 1 : num(left.length))}</p>
      <p class="muted">${s.leftNote}</p>
      <ul class="leftlist">${left.map(q => `<li><button type="button" data-go="${q.k}">${tr(q.s)}</button></li>`).join('')}</ul>`;
    prevG = null; mobileBar(false); $('report').innerHTML = ''; return;
  }
  const r = calc(), g = M.order[r.gi], ti = tab ?? r.gi, U = memb(r.d2);
  const flash = prevG !== null && prevG !== g ? `<p class="flash" role="status">${s.changed(PN(prevG), PN(g))}</p>` : '';
  prevG = g;
  const byOrder = [0, 1, 2].map(o => r.d2.findIndex((_, i) => M.order[i] === o)).filter(i => i >= 0);
  const second = r.d2.map((d, i) => [d, i]).sort((a, b) => a[0] - b[0])[1][1];
  const ph = r.phi[ti], tg = M.order[ti], SH = shares(ph), idx = ph.map((_, j) => j).sort((a, b) => Math.abs(ph[b]) - Math.abs(ph[a]));
  const shown = showAll ? idx : idx.slice(0, TOP_N);
  const mx = Math.max(...idx.map(j => Math.abs(ph[j])), 0.3);
  const Q = k => all.find(q => q.k === k);
  const reason = j => { const q = Q(M.features[j]), v = ph[j], w = Math.abs(v) / mx * 50, pos = v >= 0;
    return `<li class="rs"><div class="rname">${tr(q.s)}<small>${showVal(q, A[q.k])}</small></div>
      <div class="rbar" title="SHAP ${num(v, 2)}"><i style="width:${w.toFixed(1)}%;${pos ? 'left:50%' : `left:${(50 - w).toFixed(1)}%`};background:${pos ? PC[tg] : 'var(--away)'}"></i></div>
      <div class="rpct ${pos ? '' : 'neg'}" style="${pos ? `color:${PC[tg]}` : ''}">${num(SH[j], 1)}%</div></li>`; };
  const pos = idx.filter(j => ph[j] > 0.05).slice(0, 3), neg = idx.filter(j => ph[j] < -0.05).slice(0, 2);
  const nm = j => { const q = Q(M.features[j]); return `<b>${tr(q.s)}</b> (${showVal(q, A[q.k])}, ${num(SH[j], 1)}%)`; };
  const list = a => a.map(nm).join(', ');
  const isG = ti === r.gi, total = ph.reduce((a, v) => a + v, 0), base = M.shap_base_values[ti];

  box.innerHTML = `${test}<h2 class="rtitle" id="resultTitle">${s.resultTitle}</h2>
    <div class="verdict p${g}">
      <p class="vlabel">${s.verdictLabel}</p>
      <div class="vrow"><p class="vname">${PN(g)}</p><p class="vpct"><b>${num(U[r.gi], 0)}%</b> ${s.matchThis}</p></div>
      ${L === 'bn' ? `<p class="ven">${esc(M.groups[r.gi])}</p>` : ''}
      <p class="vtext">${s.profileText[g]}</p>
    </div>${flash}
    <h3>${s.matchTitle}</h3>
    <div class="gauge" aria-hidden="true">${byOrder.map(i => `<i class="seg p${M.order[i]}${i === r.gi ? ' on' : ''}" style="flex-grow:${Math.max(U[i], 0.5).toFixed(2)}"></i>`).join('')}</div>
    <ul class="legend">${byOrder.map(i => `<li class="${i === r.gi ? 'on' : ''}"><span class="sw p${M.order[i]}"></span><span>${PN(M.order[i])}</span><span class="lv">${num(U[i], 1)}%</span></li>`).join('')}</ul>
    <p class="muted small">${s.matchNote(PN(M.order[second]))}</p>
    <h3>${s.reasonsTitle}</h3>
    <div class="seg3" role="tablist">${byOrder.map(i => `<button type="button" role="tab" data-t="${i}" aria-selected="${i === ti}" class="p${M.order[i]}">${i === r.gi ? s.why(PN(M.order[i])) : s.whyNot(PN(M.order[i]))}</button>`).join('')}</div>
    <div class="axis" aria-hidden="true"><span><i style="background:${PC[tg]}"></i>${s.axisR(PN(tg))}</span><span><i style="background:var(--away)"></i>${s.axisL}</span></div>
    <ol class="reasons">${shown.map(reason).join('')}</ol>
    ${idx.length > TOP_N ? `<button type="button" class="link" id="more">${showAll ? s.showLess : s.showAll(num(idx.length))}</button>` : ''}
    <div class="why"><p>${pos.length ? s.pulledMost(!isG, PN(tg), list(pos)) : s.pulledNone(PN(tg))}</p>${neg.length ? `<p>${s.pulledAway(list(neg))}</p>` : ''}</div>
    <p class="muted small">${s.shareNote} ${s.whatIf}</p>
    <details><summary>${s.howTitle}</summary>
      <p class="muted small">${s.how1}</p>
      <p class="formula">φ<sub>kj</sub> = 2 (c<sub>kj</sub> − c̄<sub>j</sub>) · z<sub>j</sub></p>
      <p class="muted small">${s.how2(num(base, 2), num(total, 2), num(base + total, 2))}</p>
      <p class="muted small">${s.how3}</p><p class="muted small">${s.how4}</p></details>
    <div class="acts"><button class="btn primary" type="button" id="print">${s.print}</button><button class="btn" type="button" id="copy">${s.copy}</button></div>
    <textarea id="copyBox" readonly hidden aria-label="${s.summaryLabel}"></textarea>`;
  mobileBar(true, g, U[r.gi]);
  drawReport(r, g, U, all);
}
function summaryText() {
  const s = S(), r = calc(), g = M.order[r.gi], ph = r.phi[r.gi], SH = shares(ph), U = memb(r.d2), all = QS();
  const top = ph.map((_, j) => j).filter(j => ph[j] > 0).sort((a, b) => ph[b] - ph[a]).slice(0, 3);
  return `${s.sumProfile}: ${PN(g)} (${M.groups[r.gi]}), ${s.sumMatch} ${num(U[r.gi], 1)}%\n` +
    `${s.sumAll}: ${r.d2.map((_, i) => `${PN(M.order[i])} ${num(U[i], 1)}%`).join(', ')}\n` +
    `${s.sumMain}: ${top.map(j => { const q = all.find(x => x.k === M.features[j]); return `${tr(q.s)}: ${showVal(q, A[q.k])} (${num(SH[j], 1)}%)`; }).join('; ')}\n` +
    `${s.sumAnswers}: ${all.map(q => `${tr(q.s)}: ${showVal(q, A[q.k])}`).join('; ')}`;
}
function drawReport(r, g, U, all) {
  const s = S(), ph = r.phi[r.gi], SH = shares(ph);
  const idx = ph.map((_, j) => j).sort((a, b) => Math.abs(ph[b]) - Math.abs(ph[a])).slice(0, 8);
  const date = new Date().toLocaleString(L === 'bn' ? 'bn-BD' : 'en-GB', {dateStyle: 'long', timeStyle: 'short'});
  $('report').innerHTML = `<header><h1>${s.reportTitle}</h1><p>${s.reportDate}: ${date}</p></header>${M.test_only ? `<p class="rp-test">${s.testModel}</p>` : ''}
    <div class="rp-verdict p${g}"><p class="vname">${PN(g)}${L === 'bn' ? ` (${esc(M.groups[r.gi])})` : ''}</p><p><b>${num(U[r.gi], 1)}%</b> ${s.matchThis}</p><p>${s.profileText[g]}</p></div>
    <p>${s.sumAll}: ${r.d2.map((_, i) => `${PN(M.order[i])} ${num(U[i], 1)}%`).join(', ')}</p>
    <h2>${s.reportReasons}</h2>
    <table><thead><tr><th>${s.colItem}</th><th>${s.colAnswer}</th><th>${s.colEffect}</th><th>${s.colShare}</th></tr></thead><tbody>
      ${idx.map(j => { const q = all.find(x => x.k === M.features[j]); return `<tr><td>${tr(q.s)}</td><td>${showVal(q, A[q.k])}</td><td>${ph[j] >= 0 ? s.towards : s.away}</td><td>${num(SH[j], 1)}%</td></tr>`; }).join('')}
    </tbody></table>
    <h2>${s.reportAnswers}</h2>
    <table class="four"><tbody>${(() => { const h = Math.ceil(all.length / 2), cell = q => q ? `<td>${tr(q.s)}</td><td>${showVal(q, A[q.k])}</td>` : '<td></td><td></td>';
      return all.slice(0, h).map((q, i) => `<tr>${cell(q)}${cell(all[h + i])}</tr>`).join(''); })()}</tbody></table>
    <footer><p>${s.footer}</p><p>${s.credit}</p><p>${s.eq}</p></footer>`;
}
$('result').addEventListener('click', async e => {
  const t = e.target.closest('button'); if (!t) return;
  const s = S();
  if (t.dataset.t !== undefined) { tab = Number(t.dataset.t); drawResult(); document.querySelector(`.seg3 [data-t="${tab}"]`)?.focus(); return; }
  if (t.dataset.go) { goTo(t.dataset.go); return; }
  if (t.id === 'more') { showAll = !showAll; drawResult(); $('more')?.focus(); return; }
  if (t.id === 'print') { window.print(); return; }
  if (t.id === 'copy') {
    const txt = summaryText(), box = $('copyBox'); box.value = txt;
    try { await navigator.clipboard.writeText(txt); t.textContent = s.copied; setTimeout(() => { t.textContent = S().copy; }, 1500); }
    catch (err) { box.hidden = false; box.select(); }
  }
});
$('secList').addEventListener('click', e => {
  const a = e.target.closest('a'); if (!a) return; e.preventDefault();
  const sec = document.querySelector(a.getAttribute('href'));
  sec?.scrollIntoView({behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start'});
  sec?.querySelector('input')?.focus({preventScroll: true});
});
// on phones, hide the bottom result bar while the full result is on screen
if ('IntersectionObserver' in window) new IntersectionObserver(es => es.forEach(e => $('mbar').classList.toggle('away', e.isIntersecting)), {threshold: 0.05}).observe($('rail'));
function update() { drawNav(); drawResult(); }
function render() { tab = null; drawStatic(); drawSections(); drawNav(); drawResult(); }

render();
fetch(MODEL_URL, {cache: 'no-cache'})
  .then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
  .then(loadModel)
  .catch(() => {
    /* fallback: copy of the model in model/hrqol_cluster_model.js (works when opened as a local file) */
    if (window.HRQOL_MODEL) { try { loadModel(window.HRQOL_MODEL); return; } catch (e) {} }
    modelState = 'missing'; drawResult();
  });
}
