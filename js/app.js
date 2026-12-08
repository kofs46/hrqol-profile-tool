{
const $ = id => document.getElementById(id);
const BD = '০১২৩৪৫৬৭৮৯';
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const MODEL_URL = 'model/hrqol_cluster_model.json';
const GROUP_KEY = {'Favorable': 0, 'Fairly Favorable': 1, 'Non-Favorable': 2};
const PC = ['var(--p0)', 'var(--p1)', 'var(--p2)'];
const TOP_N = 6;
const VIEWS = ['overview', 'questions', 'result', 'team'];
const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const RING = 2 * Math.PI * 7.5;          // menu badge ring
const BIG = 2 * Math.PI * 52;            // progress ring on the result page

let L = 'bn';
try { const s = localStorage.getItem('hrqol_lang'); if (s === 'en' || s === 'bn') L = s; } catch (e) {}
const S = () => STR[L];
const tr = o => (o && typeof o === 'object' && !Array.isArray(o)) ? o[L] : o;
const num = (x, d = 0) => { const s = (typeof x === 'number' ? x.toFixed(d) : String(x)).replace('-', '−'); return L === 'bn' ? s.replace(/[0-9]/g, c => BD[c]) : s; };
const PN = i => S().profiles[i];

let M = null, A = {}, tab = null, prevG = null, bmiMode = 'wh', W = {w: '', h: ''}, modelState = 'loading',
    showAll = false, resetArmed = null, current = 0, view = null, openRow = null, wasComplete = false,
    doneSecs = new Set(), lastBadgeG = null, qScroll = 0, toastTimer = null;

/* ---------- AI help (Cloudflare Workers AI through /api/ai in src/worker.js) ---------- */
// AIQ: explanations of questions, by question and language (not about the patient, so kept until the tab closes)
// AIR: explanation of the current result; it is dropped as soon as any answer or the language changes
const AIQ = {}, aiOpen = new Set();
let AIR = null;
const SPARK = '<svg class="spark" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 14.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z"/></svg>';
const noAI = q => q.col || q.type === 'vas';          // EQ-5D-5L wording must stay exactly as licensed
const aiKey = k => k + '|' + L;
async function callAI(body) {
  const r = await fetch('/api/ai', {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({...body, lang: L})});
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.text) throw new Error(d.error || String(r.status));
  return d.text;
}
function aiBody(st) {
  const s = S();
  if (!st || st.state === 'loading') return `<p class="aiload"><span class="aidots" aria-hidden="true"><i></i><i></i><i></i></span>${s.aiLoading}</p>`;
  if (st.state === 'err') return `<p class="aierr">${s.aiFail}</p><button type="button" class="link" data-retry="1">${s.aiRetry}</button>`;
  return `${st.text.split(/\n+/).map(t => `<p>${esc(t)}</p>`).join('')}<p class="ainote">${s.aiNote}</p>`;
}
function aiQ(q) {
  if (noAI(q)) return '';
  const s = S(), open = aiOpen.has(q.k);
  if (open && !AIQ[aiKey(q.k)]) queueMicrotask(() => explainQ(q.k));
  return `<div class="aiq"><button type="button" class="aibtn" data-ai="${q.k}" aria-expanded="${open}" aria-controls="ai-${q.k}" aria-label="${esc(s.aiAskFor(tr(q.s)))}">${SPARK}<span>${open ? s.aiHide : s.aiAsk}</span></button>
    <div class="aibox" id="ai-${q.k}" aria-live="polite"${open ? '' : ' hidden'}>${aiBody(AIQ[aiKey(q.k)])}</div></div>`;
}
function paintQ(k) { const b = $('ai-' + k); if (b) b.innerHTML = aiBody(AIQ[aiKey(k)]); }
function explainQ(k) {
  const q = QS().find(x => x.k === k); if (!q || noAI(q)) return;
  const key = aiKey(k);
  AIQ[key] = {state: 'loading'}; paintQ(k);
  callAI({mode: 'question', k, text: tr(q.t), options: q.o ? opts(q).map(o => o[1]) : []})
    .then(t => { AIQ[key] = {state: 'ok', text: t}; })
    .catch(() => { AIQ[key] = {state: 'err'}; })
    .finally(() => paintQ(k));
}
const resSig = () => L + JSON.stringify(M.features.map(f => A[f]));
function aiResHTML() {
  const s = S(), st = AIR && AIR.sig === resSig() ? AIR : null;
  const body = !st ? `<button type="button" class="btn aibig" id="aiRes">${SPARK}<span>${s.aiResBtn}</span></button>`
    : st.state === 'loading' ? aiBody(st)
    : st.state === 'err' ? `<p class="aierr">${s.aiFail}</p><button type="button" class="link" id="aiRes">${s.aiRetry}</button>`
    : `${aiBody(st)}<button type="button" class="link" id="aiRes">${s.aiAgain}</button>`;
  return `<h2 class="h">${SPARK}${s.aiResTitle}</h2><p class="muted small">${s.aiResLead}</p><div class="aibox res" aria-live="polite">${body}</div>`;
}
function paintRes() { const c = $('aiCard'); if (c) c.innerHTML = aiResHTML(); }
function explainResult() {
  if (!complete()) return;
  const r = calc(), g = M.order[r.gi], ph = r.phi[r.gi], SH = shares(ph), U = memb(r.d2), all = QS(), sig = resSig();
  const idx = ph.map((_, j) => j).sort((a, b) => Math.abs(ph[b]) - Math.abs(ph[a]));
  const item = j => { const q = all.find(x => x.k === M.features[j]); return {name: tr(q.s), answer: String(showVal(q, A[q.k])), share: Math.round(SH[j] * 10) / 10}; };
  AIR = {sig, state: 'loading'}; paintRes();
  callAI({mode: 'result', profile: M.groups[r.gi], shown: PN(g), match: Math.round(U[r.gi]), about: S().profileText[g],
    toward: idx.filter(j => ph[j] > 0.05).slice(0, 3).map(item), away: idx.filter(j => ph[j] < -0.05).slice(0, 2).map(item)})
    .then(t => { if (AIR?.sig === sig) AIR = {sig, state: 'ok', text: t}; })
    .catch(() => { if (AIR?.sig === sig) AIR = {sig, state: 'err'}; })
    .finally(paintRes);
}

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
const complete = () => !!M && QS().every(answered);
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
  if (q.type === 'num') return `<div class="q" id="q-${q.k}"><label class="qt" for="in-${q.k}">${tr(q.t)}</label>${aiQ(q)}
    <div class="field"><input type="number" id="in-${q.k}" data-k="${q.k}" min="${q.min}" max="${q.max}" step="${q.step}" inputmode="numeric" value="${answered(q) ? A[q.k] : ''}"><span class="unit">${tr(q.unit)}</span></div>${note}</div>`;
  if (q.type === 'bmi') {
    const body = bmiMode === 'wh'
      ? `<div class="field"><label class="sub" for="in-w">${s.weight}</label><input type="number" id="in-w" data-b="w" min="25" max="200" step="0.1" inputmode="decimal" value="${esc(W.w)}"><span class="unit">${s.kg}</span>
         <label class="sub" for="in-h">${s.height}</label><input type="number" id="in-h" data-b="h" min="100" max="220" step="0.1" inputmode="decimal" value="${esc(W.h)}"><span class="unit">${s.cm}</span>
         <output class="bmiout" id="bmiOut">${answered(q) ? 'BMI ' + num(A.BMI, 1) : ''}</output></div>
         <button class="link" type="button" id="bmiSwap">${s.bmiDirect}</button>`
      : `<div class="field"><label class="sub" for="in-BMI">BMI</label><input type="number" id="in-BMI" data-k="BMI" min="10" max="60" step="0.1" inputmode="decimal" value="${answered(q) ? A.BMI : ''}"><span class="unit">kg/m²</span></div>
         <button class="link" type="button" id="bmiSwap">${s.bmiCalc}</button>`;
    return `<div class="q" id="q-${q.k}"><p class="qt" id="t-${q.k}">${tr(q.t)}</p>${aiQ(q)}<p class="hint">${tr(q.h)}</p>${body}${note}</div>`;
  }
  if (q.type === 'vas') return `<fieldset class="q" id="q-${q.k}"><legend class="qt">${tr(q.t)}</legend>
    <ul class="hl">${tr(q.hl).map(x => `<li>${x}</li>`).join('')}</ul>
    <div class="vas"><div class="vasrow"><input type="range" id="rg-${q.k}" data-k="${q.k}" min="0" max="100" step="1" value="${answered(q) ? A[q.k] : 50}" aria-label="EQ-VAS" class="${answered(q) ? '' : 'unset'}">
      <div class="field tight"><input type="number" id="in-${q.k}" data-k="${q.k}" min="0" max="100" step="1" inputmode="numeric" value="${answered(q) ? A[q.k] : ''}" aria-label="EQ-VAS"><span class="unit">${tr(q.unit)}</span></div></div>
      <div class="scale" aria-hidden="true"><span>${num(0)}</span><span>${num(50)}</span><span>${num(100)}</span></div></div>${note}</fieldset>`;
  if (q.col) return `<fieldset class="q eq" id="q-${q.k}"><legend class="qt">${tr(q.t)}</legend>
    <div class="eqlist">${opts(q).map(o => `<label class="eqrow"><span>${o[1]}</span>${radio(q, o[0])}<i class="box" aria-hidden="true"></i></label>`).join('')}</div>${note}</fieldset>`;
  return `<fieldset class="q" id="q-${q.k}"><legend class="qt">${tr(q.t)}</legend>${aiQ(q)}
    <div class="choices">${opts(q).map(o => `<label class="choice">${radio(q, o[0])}<i class="box" aria-hidden="true"></i><span>${o[1]}</span></label>`).join('')}</div>${note}</fieldset>`;
}
function ynHTML(qs, sec) {
  const s = S();
  return `<table class="yn"><thead><tr><th scope="col" class="sr">${s.question}</th><th scope="col" id="hy-${sec}">${s.yes}</th><th scope="col" id="hn-${sec}">${s.no}</th></tr></thead><tbody>
    ${qs.map(q => `<tr id="q-${q.k}"><th scope="row"><span id="t-${q.k}">${tr(q.t)}</span>${aiQ(q)}</th>${['Yes', 'No'].map(w => {
      const v = q.o.en.find(o => o[1] === w)[0];
      return `<td><label class="tick">${radio(q, v, `aria-labelledby="t-${q.k} ${w === 'Yes' ? 'hy' : 'hn'}-${sec}"`)}<i class="box" aria-hidden="true"></i></label></td>`; }).join('')}</tr>`).join('')}
  </tbody></table>`;
}
function drawStatic() {
  const s = S();
  document.documentElement.lang = L;
  document.title = s.pageTitle;
  for (const k of ['title', 'subtitle', 'lead', 'privacy', 'navTitle', 'footer', 'credit', 'menuLabel', 'menuO', 'menuQ', 'menuR', 'menuT', 'qHead', 'rHead', 'rLead'])
    $(k).textContent = s[k];
  $('skip').textContent = s.skip;
  $('eqcredit').textContent = s.eq;
  $('toastText').textContent = s.doneToast; $('toastGo').textContent = s.doneGo; $('toastXl').textContent = s.dismiss;
  resetArmed = null; $('newBtn').textContent = s.newAssess; $('newBtn').classList.remove('armed');
  document.querySelectorAll('.lang button').forEach(b => b.setAttribute('aria-pressed', b.dataset.lang === L));
  requestAnimationFrame(placeInk);
}
function drawSections() {
  $('sections').innerHTML = VS().map((st, i) => {
    const qs = st.q.filter(inModel); let html = '', run = [];
    const flush = () => { if (run.length) { html += ynHTML(run, i); run = []; } };
    for (const q of qs) { if (isYN(q)) run.push(q); else { flush(); html += qHTML(q); } }
    flush();
    return `<section class="sec" id="sec-${i}" aria-labelledby="sh-${i}"><h2 id="sh-${i}"><span class="no">${num(i + 1)}</span>${tr(st.t)}</h2>
      ${st.note ? `<p class="secnote">${tr(st.note)}</p>` : ''}${st.q.some(noAI) ? `<p class="muted small aieq">${S().aiEqNote}</p>` : ''}${html}</section>`;
  }).join('');
  watchSections();
}
function drawNav() {
  const s = S(), all = QS(), done = all.filter(answered).length, now = new Set();
  $('count').textContent = s.answeredOf(num(all.length), num(done));
  $('progBar').style.width = (done / all.length * 100) + '%';
  $('secList').innerHTML = VS().map((st, i) => {
    const q = st.q.filter(inModel), d = q.filter(answered).length, full = d === q.length;
    if (full) now.add(i);
    const stamp = full && !doneSecs.has(i) ? ' stamp' : '';
    return `<li><a href="#sec-${i}" class="${full ? 'done' : ''}${stamp}" ${i === current ? 'aria-current="true"' : ''}>
      <span class="no">${full ? '✓' : num(i + 1)}</span><span class="nm">${tr(st.t)}</span><span class="ct">${s.nAnswered(num(d), num(q.length))}</span></a></li>`;
  }).join('');
  document.querySelectorAll('.sec').forEach((sec, i) => {
    const no = sec.querySelector('h2 .no'); if (!no) return;
    no.classList.toggle('done', now.has(i));
    if (now.has(i) && !doneSecs.has(i)) { no.classList.remove('stamp'); void no.offsetWidth; no.classList.add('stamp'); }
  });
  doneSecs = now;
  // menu badge: progress ring, or a dot in the colour of the profile when everything is answered
  const ring = $('badgeRing'), badge = $('badge');
  ring.style.strokeDasharray = RING; ring.style.strokeDashoffset = RING * (1 - done / all.length);
  // end of the sheet
  const left = all.filter(q => !answered(q));
  $('sheetEnd').innerHTML = !M ? '' : left.length
    ? `<p>${s.sheetLeft(left.length === 1 && L === 'en' ? 1 : num(left.length))}</p><ul class="leftlist">${left.map(q => `<li><button type="button" data-go="${q.k}">${tr(q.s)}</button></li>`).join('')}</ul>`
    : `<p class="ok">${s.sheetDone}</p><a class="btn primary" href="#result">${s.doneGo}</a>`;
  badge.classList.toggle('full', !!M && !left.length);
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
function ping(k) {
  const el = $('q-' + k); if (!el) return;
  el.scrollIntoView({behavior: reduce() ? 'auto' : 'smooth', block: 'center'});
  const f = el.querySelector('input'); if (f) setTimeout(() => f.focus({preventScroll: true}), 350);
  el.classList.remove('ping'); void el.offsetWidth; el.classList.add('ping');
}
// go to a question from any page
function goTo(k) { if (view === 'questions') ping(k); else show('questions', () => ping(k)); }

/* ---------- input events ---------- */
$('sections').addEventListener('change', e => {
  const t = e.target;
  if (t.type === 'radio') {
    document.querySelectorAll(`input[name="${t.name}"] + .box.pop`).forEach(x => x.classList.remove('pop'));
    const bx = t.nextElementSibling; if (bx) { void bx.offsetWidth; bx.classList.add('pop'); }
    A[t.name] = Number(t.value); refreshNote(t.name); update();
  }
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
$('sections').addEventListener('click', e => { if (e.target.id === 'bmiSwap') { bmiMode = bmiMode === 'wh' ? 'direct' : 'wh'; drawSections(); drawNav(); } });
$('sections').addEventListener('click', e => {
  const again = e.target.closest('button[data-retry]');
  if (again) { explainQ(again.closest('.aibox').id.slice(3)); return; }
  const b = e.target.closest('button[data-ai]'); if (!b) return;
  const k = b.dataset.ai, open = !aiOpen.has(k);
  if (open) aiOpen.add(k); else aiOpen.delete(k);
  $('ai-' + k).hidden = !open; b.setAttribute('aria-expanded', open); b.querySelector('span').textContent = open ? S().aiHide : S().aiAsk;
  if (open && (!AIQ[aiKey(k)] || AIQ[aiKey(k)].state === 'err')) explainQ(k);
});
$('sheetEnd').addEventListener('click', e => { const b = e.target.closest('button[data-go]'); if (b) ping(b.dataset.go); });
function refreshNote(k) { if (!k) return; const q = QS().find(x => x.k === k); if (q && $('n-' + k)) $('n-' + k).innerHTML = rangeNote(q); }

document.querySelector('.lang').addEventListener('click', e => {
  const b = e.target.closest('button[data-lang]'); if (!b || b.dataset.lang === L) return;
  L = b.dataset.lang; try { localStorage.setItem('hrqol_lang', L); } catch (err) {}
  drawStatic(); drawSections(); doneSecs = new Set([...doneSecs]); drawNav(); drawResult(); drawMini(); drawPages();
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
  A = {}; W = {w: '', h: ''}; aiOpen.clear(); AIR = null; bmiMode = 'wh'; tab = null; prevG = null; showAll = false; openRow = null; wasComplete = false; doneSecs = new Set();
  hideToast(); render(); qScroll = 0;
  show('questions', () => { window.scrollTo({top: 0}); $('sections').querySelector('input')?.focus({preventScroll: true}); });
});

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

function countUp(root) {
  root.querySelectorAll('[data-count]').forEach(el => {
    const to = Number(el.dataset.count), d = Number(el.dataset.dec || 0), suf = el.dataset.suf ?? '%';
    if (reduce()) { el.textContent = num(to, d) + suf; return; }
    const t0 = performance.now(), D = 750;
    const step = t => { const p = Math.min(1, (t - t0) / D), e = 1 - Math.pow(1 - p, 3); el.textContent = num(to * e, d) + suf; if (p < 1) requestAnimationFrame(step); };
    el.textContent = num(0, d) + suf; requestAnimationFrame(step);
  });
}
const go = el => { if (!el) return; if (reduce()) { el.classList.add('go'); return; } requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('go'))); };

function loaderHTML() {
  const s = S();
  if (modelState === 'loading') return `<div class="rempty"><p class="muted">${s.loading}</p></div>`;
  return `<div class="rempty"><h2 class="h">${s.noModelTitle}</h2><p class="muted">${s.noModel}</p>
    <div class="drop" id="drop"><p>${s.dropHere}</p><label class="btn" for="file">${s.choose}</label>
    <input type="file" id="file" accept=".json,application/json" hidden><p class="err" id="err" role="alert"></p></div></div>`;
}
function bindLoader() {
  const drop = $('drop'); if (!drop) return;
  const read = f => f && f.text().then(t => loadModel(JSON.parse(t))).catch(err => { $('err').textContent = S().readFail + err.message; });
  $('file').addEventListener('change', e => read(e.target.files[0]));
  drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', e => { e.preventDefault(); drop.classList.remove('over'); read(e.dataTransfer.files[0]); });
}
function setBadge(g) {
  const dot = $('badgeDot'), badge = $('badge');
  if (g === null) { badge.classList.remove('full'); lastBadgeG = null; return; }
  dot.style.background = PC[g];
  if (lastBadgeG !== g) { badge.classList.remove('pulse'); void badge.offsetWidth; badge.classList.add('pulse'); }
  lastBadgeG = g;
}
// anim: 'all' when the page opens, 'reasons' when another profile is selected, nothing while answering
function drawResult(anim) {
  const box = $('result'), s = S();
  box.classList.toggle('all', anim === 'all');
  if (!M) { box.innerHTML = loaderHTML(); bindLoader(); $('report').innerHTML = ''; return; }
  const all = QS(), left = all.filter(q => !answered(q));
  const test = M.test_only ? `<p class="testbanner" role="note">${s.testModel}</p>` : '';
  if (left.length) {
    const done = all.length - left.length;
    box.innerHTML = `${test}<div class="rempty">
      <div class="bigring"><svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="52" class="bg"/><circle cx="60" cy="60" r="52" class="fg" id="bigFg" style="stroke-dasharray:${BIG};stroke-dashoffset:${anim ? BIG : BIG * (1 - done / all.length)}"/></svg>
        <span class="bignum">${s.leftRing(num(done), num(all.length))}</span></div>
      <div><p class="leftnum">${s.left(left.length === 1 && L === 'en' ? 1 : num(left.length))}</p>
      <p class="muted">${s.leftNote}</p>
      <ul class="leftlist">${left.map(q => `<li><button type="button" data-go="${q.k}">${tr(q.s)}</button></li>`).join('')}</ul>
      <a class="btn" href="#questions">${s.leftGo}</a></div></div>`;
    if (anim) requestAnimationFrame(() => requestAnimationFrame(() => { const f = $('bigFg'); if (f) f.style.strokeDashoffset = BIG * (1 - done / all.length); }));
    prevG = null; setBadge(null); $('report').innerHTML = ''; return;
  }
  const r = calc(), g = M.order[r.gi], ti = tab ?? r.gi, U = memb(r.d2);
  const flash = prevG !== null && prevG !== g ? `<p class="flash" role="status">${s.changed(PN(prevG), PN(g))}</p>` : '';
  prevG = g; setBadge(g);
  const byOrder = [0, 1, 2].map(o => r.d2.findIndex((_, i) => M.order[i] === o)).filter(i => i >= 0);
  const second = r.d2.map((d, i) => [d, i]).sort((a, b) => a[0] - b[0])[1][1];
  const ph = r.phi[ti], tg = M.order[ti], SH = shares(ph), idx = ph.map((_, j) => j).sort((a, b) => Math.abs(ph[b]) - Math.abs(ph[a]));
  const shown = showAll ? idx : idx.slice(0, TOP_N);
  const mx = Math.max(...idx.map(j => Math.abs(ph[j])), 0.3);
  const Q = k => all.find(q => q.k === k);
  const pct = (v, d, a) => a ? `<span data-count="${v}" data-dec="${d}">${num(0, d)}%</span>` : `${num(v, d)}%`;
  const reason = (j, n) => { const q = Q(M.features[j]), v = ph[j], w = Math.abs(v) / mx * 50, pos = v >= 0, open = openRow === j;
    return `<li class="rs${open ? ' open' : ''}" style="--d:${Math.min(n, 12) * 45}ms">
      <button type="button" class="rrow" data-r="${j}" aria-expanded="${open}" aria-controls="rd-${j}">
        <span class="rname">${tr(q.s)}<small>${showVal(q, A[q.k])}</small></span>
        <span class="rbar" title="SHAP ${num(v, 2)}"><i style="--w:${w.toFixed(1)}%;--l:${(pos ? 50 : 50 - w).toFixed(1)}%;background:${pos ? PC[tg] : 'var(--away)'}"></i></span>
        <span class="rpct ${pos ? '' : 'neg'}" style="${pos ? `color:${PC[tg]}` : ''}">${num(SH[j], 1)}%</span></button>
      <div class="rdet" id="rd-${j}"${open ? '' : ' hidden'}>
        <dl><div><dt>${s.rowAnswer}</dt><dd>${showVal(q, A[q.k])}</dd></div><div><dt>${s.rowShap}</dt><dd>${num(v, 3)}</dd></div>
        <div><dt>${s.rowShare}</dt><dd>${num(SH[j], 1)}%</dd></div><div><dt></dt><dd class="${pos ? '' : 'muted'}" style="${pos ? `color:${PC[tg]}` : ''}">${pos ? s.rowTowards(PN(tg)) : s.rowAway}</dd></div></dl>
        <button type="button" class="link" data-go="${q.k}">${s.rowChange}</button></div></li>`; };
  const pos = idx.filter(j => ph[j] > 0.05).slice(0, 3), neg = idx.filter(j => ph[j] < -0.05).slice(0, 2);
  const nm = j => { const q = Q(M.features[j]); return `<b>${tr(q.s)}</b> (${showVal(q, A[q.k])}, ${num(SH[j], 1)}%)`; };
  const list = a => a.map(nm).join(', ');
  const isG = ti === r.gi, total = ph.reduce((a, v) => a + v, 0), base = M.shap_base_values[ti];
  const all3 = anim === 'all';

  box.innerHTML = `${test}<div class="rgrid">
    <div class="rcol">
      <div class="verdict p${g}">
        <p class="vlabel">${s.verdictLabel}</p>
        <div class="vrow"><p class="vname">${PN(g)}</p><p class="vpct"><b>${pct(U[r.gi], 0, all3)}</b> ${s.matchThis}</p></div>
        ${L === 'bn' ? `<p class="ven">${esc(M.groups[r.gi])}</p>` : ''}
        <p class="vtext">${s.profileText[g]}</p>
      </div>${flash}
      <h2 class="h">${s.cardsTitle}</h2>
      <p class="muted small">${s.cardsHint}</p>
      <div class="pcards${all3 ? '' : ' go'}" id="pcards" role="tablist" aria-label="${s.cardsTitle}">${byOrder.map((i, n) => `
        <button type="button" role="tab" class="pcard p${M.order[i]}" data-t="${i}" aria-selected="${i === ti}" style="--d:${n * 90}ms">
          <span class="pc-top"><span class="pc-name">${PN(M.order[i])}</span>${i === r.gi ? `<span class="pc-tag">${s.thisPatient}</span>` : ''}</span>
          <span class="pc-pct">${pct(U[i], 1, all3)}</span>
          <span class="pc-bar"><i style="--w:${U[i].toFixed(1)}%"></i></span>
          <span class="pc-q">${i === r.gi ? s.why(PN(M.order[i])) : s.whyNot(PN(M.order[i]))}</span>
        </button>`).join('')}</div>
      <p class="muted small">${s.matchNote(PN(M.order[second]))}</p>
      <div class="acts"><button class="btn primary" type="button" id="print">${s.print}</button><button class="btn" type="button" id="copy">${s.copy}</button></div>
      <textarea id="copyBox" readonly hidden aria-label="${s.summaryLabel}"></textarea>
      <section class="aicard" id="aiCard">${aiResHTML()}</section>
    </div>
    <div class="rcol">
      <div class="rsheet p${tg}">
        <h2 class="h">${isG ? s.why(PN(tg)) : s.whyNot(PN(tg))}</h2>
        <div class="axis" aria-hidden="true"><span><i style="background:${PC[tg]}"></i>${s.axisR(PN(tg))}</span><span><i style="background:var(--away)"></i>${s.axisL}</span></div>
        <ol class="reasons${anim ? '' : ' go'}" id="reasons">${shown.map(reason).join('')}</ol>
        <p class="muted small rhint">${s.rowOpen}</p>
        ${idx.length > TOP_N ? `<button type="button" class="link" id="more">${showAll ? s.showLess : s.showAll(num(idx.length))}</button>` : ''}
        <div class="why"><p>${pos.length ? s.pulledMost(!isG, PN(tg), list(pos)) : s.pulledNone(PN(tg))}</p>${neg.length ? `<p>${s.pulledAway(list(neg))}</p>` : ''}</div>
        <p class="muted small">${s.shareNote} ${s.whatIf}</p>
        <details><summary>${s.howTitle}</summary>
          <p class="muted small">${s.how1}</p>
          <p class="formula">φ<sub>kj</sub> = 2 (c<sub>kj</sub> − c̄<sub>j</sub>) · z<sub>j</sub></p>
          <p class="muted small">${s.how2(num(base, 2), num(total, 2), num(base + total, 2))}</p>
          <p class="muted small">${s.how3}</p><p class="muted small">${s.how4}</p></details>
      </div>
    </div></div>`;
  if (anim) { go($('reasons')); if (all3) { go($('pcards')); countUp(box); } }
  drawReport(r, g, U, all);
}
function drawMini() {
  const s = S(), m = $('mini');
  if (!M) { m.innerHTML = ''; return; }
  const left = QS().filter(q => !answered(q));
  if (left.length) { m.innerHTML = `<p class="mt">${s.miniTitle}</p><p class="muted small">${s.miniLeft(left.length === 1 && L === 'en' ? 1 : num(left.length))}</p>`; return; }
  const r = calc(), g = M.order[r.gi], U = memb(r.d2);
  m.innerHTML = `<p class="mt">${s.miniTitle}</p><a class="mchip p${g}" href="#result"><span class="mname">${PN(g)}</span><span class="mpct">${num(U[r.gi], 0)}%</span><span class="mgo">${s.miniOpen}</span></a>`;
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
  if (t.dataset.t !== undefined) { tab = Number(t.dataset.t); openRow = null; drawResult('reasons'); document.querySelector(`.pcard[data-t="${tab}"]`)?.focus(); return; }
  if (t.dataset.go) { goTo(t.dataset.go); return; }
  if (t.dataset.r !== undefined) {
    const j = Number(t.dataset.r), li = t.closest('.rs'), det = li.querySelector('.rdet'), open = openRow !== j;
    document.querySelectorAll('.rs.open').forEach(x => { x.classList.remove('open'); x.querySelector('.rdet').hidden = true; x.querySelector('.rrow').setAttribute('aria-expanded', 'false'); });
    openRow = open ? j : null;
    if (open) { li.classList.add('open'); det.hidden = false; t.setAttribute('aria-expanded', 'true'); }
    return;
  }
  if (t.id === 'more') { showAll = !showAll; drawResult('reasons'); $('more')?.focus(); return; }
  if (t.id === 'print') { window.print(); return; }
  if (t.id === 'copy') {
    const txt = summaryText(), box = $('copyBox'); box.value = txt;
    try { await navigator.clipboard.writeText(txt); t.textContent = s.copied; setTimeout(() => { t.textContent = S().copy; }, 1500); }
    catch (err) { box.hidden = false; box.select(); }
  }
});
$('result').addEventListener('click', e => { if (e.target.closest('#aiRes')) explainResult(); });
$('secList').addEventListener('click', e => {
  const a = e.target.closest('a'); if (!a) return; e.preventDefault();
  const sec = document.querySelector(a.getAttribute('href'));
  sec?.scrollIntoView({behavior: reduce() ? 'auto' : 'smooth', block: 'start'});
  sec?.querySelector('input')?.focus({preventScroll: true});
});

/* ---------- contributors ---------- */
const initials = n => { const w = n.split(/\s+/).filter(x => !/^md\.?$/i.test(x)); return (w[0][0] + w[w.length - 1][0]).toUpperCase(); };
const person = (p, i, lead) => `<article class="person${lead ? ' lead' : ''}" style="--d:${i * 110}ms">
      <div class="ptop"><span class="avatar" aria-hidden="true">${initials(p.name)}</span><div><h3 lang="en">${p.name}</h3><p class="role">${p.role}</p></div></div>
      <p class="org">${p.org}</p>
      <ul class="did">${p.did.map((d, k) => `<li style="--k:${i * 110 + 200 + k * 70}ms"><i class="box on" aria-hidden="true"></i>${d}</li>`).join('')}</ul></article>`;
function finish(el, anim) { if (anim) { el.classList.remove('go'); countUp(el); go(el); } else el.classList.add('go'); }
const ICON = {
  lab: '<path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.8 3h10.4a2 2 0 0 0 1.8-3l-5-9V3"/><path d="M7.5 15h9"/>',
  hosp: '<path d="M4 21V6l8-3 8 3v15"/><path d="M10 21v-5h4v5M12 7v5M9.5 9.5h5"/>',
  people: '<circle cx="9" cy="8.5" r="3.2"/><path d="M3.5 19.5c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5"/><circle cx="17" cy="9.5" r="2.4"/><path d="M15.5 14.6c2.6-.4 4.6 1.2 5 4.4"/>',
  hand: '<path d="M7 11V6a1.5 1.5 0 0 1 3 0v4M10 10V4.5a1.5 1.5 0 0 1 3 0V10M13 10V5.5a1.5 1.5 0 0 1 3 0V12"/><path d="M16 9.5a1.5 1.5 0 0 1 3 0V14a7 7 0 0 1-7 7h-.5a7 7 0 0 1-5.6-2.8L3.5 15a1.6 1.6 0 0 1 2.4-2.1L7 14"/>',
  doc: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h4"/>',
  uni: '<path d="M2.5 9 12 4.5 21.5 9 12 13.5z"/><path d="M6.5 11v4.5c1.4 1.6 3.3 2.5 5.5 2.5s4.1-.9 5.5-2.5V11"/>'};
const ico = k => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICON[k]}</svg>`;
const pcard = (p, i, cls) => `<article class="pc2 ${cls}" style="--d:${i * 120}ms">
    <div class="pc2-top"><span class="av2" aria-hidden="true"><span>${initials(p.name)}</span></span>
      <div><span class="chip">${p.role}</span><h3 lang="en">${p.name}</h3></div></div>
    <p class="org">${p.org}</p>
    <ul class="did">${p.did.map((d, k) => `<li style="--k:${i * 120 + 260 + k * 70}ms"><i class="box on" aria-hidden="true"></i>${d}</li>`).join('')}</ul></article>`;
function drawTeam(anim) {
  const s = S(), el = $('team'), P = s.people, TI = ['hosp', 'people', 'hand', 'doc', 'uni'];
  el.innerHTML = `<section class="thero card">
      <div><p class="kick">${s.teamTag}</p><h1 class="vhead" id="tHead">${s.tHead}</h1><p class="hlead">${s.tLead}</p></div>
      <div class="tproj"><p class="plabel">${s.projLabel}</p><p class="ptitle" lang="en">${s.projTitle}</p><p class="pmeta">${s.projMeta}</p></div>
    </section>
    <h2 class="h sec2">${s.supTitle}</h2>
    <div class="tgrid sup">${pcard(P[1], 0, 'r-sup')}${pcard(P[2], 1, 'r-co')}</div>
    <h2 class="h sec2">${s.resTitle}</h2>
    <div class="tgrid">${pcard(P[0], 2, 'r-me wide')}</div>
    <h2 class="h sec2">${s.thanksTitle}</h2>
    <div class="thx">${s.thanks.map((t, k) => `<div class="thx-i card" style="--d:${400 + k * 70}ms"><span class="ti">${ico(TI[k])}</span><div><b>${t[0]}</b><span>${t[1]}</span></div></div>`).join('')}</div>`;
  finish(el, anim);
}
const VAS = [74.84, 66.92, 60.93], LSS = [9.09, 17.11, 21.85];
function gauge(v, i) {
  return `<svg class="gauge" viewBox="0 0 120 70" aria-hidden="true"><path d="M10 62 A50 50 0 0 1 110 62" class="gbg" pathLength="100"/>
    <path d="M10 62 A50 50 0 0 1 110 62" class="gfg" pathLength="100" style="--v:${v};stroke:${PC[i]}"/></svg>`;
}
function drawOverview(anim) {
  const s = S(), el = $('overview');
  const NUMS = [[400, 0, ''], [23, 0, ''], [13, 0, ''], [0.937, 3, ''], [97.9, 1, '%']];
  el.innerHTML = `<section class="hero card">
      <div class="hero-t"><p class="kick">${s.oKicker}</p><h1 class="vhead" id="oHead">${s.oHead}</h1><p class="hlead">${s.oLead}</p>
        <div class="acts"><a class="btn primary" href="#questions">${s.oStart}</a><a class="btn" href="#result">${s.oSee}</a></div></div>
      <div class="hero-art" aria-hidden="true">${[0, 1, 2].map(i => `<span class="hbar b${i}" style="--d:${i * 120}ms"><i>${PN(i)}</i></span>`).join('')}</div>
    </section>
    <div class="ogrid">
      <section class="card how"><div class="chead"><h2 class="h">${s.howTitle}</h2><span class="muted small">${s.howHint}</span></div>
        <ol class="steps">${s.steps.map((st, k) => `<li><button type="button" class="step${k === 0 ? ' on' : ''}" data-step="${k}" aria-expanded="${k === 0}">
          <span class="sno">${num(k + 1)}</span><span class="st">${st.t}</span></button><p class="sd"${k === 0 ? '' : ' hidden'}>${st.d}</p></li>`).join('')}</ol>
        <div class="flow" aria-hidden="true"><span class="fdot"></span></div></section>
      <section class="card nums"><h2 class="h">${s.numsTitle}</h2>
        <div class="ngrid">${NUMS.map((n, k) => `<div class="nbox" style="--d:${k * 80}ms"><b><span data-count="${n[0]}" data-dec="${n[1]}" data-suf="${n[2]}">${num(n[0], n[1])}${n[2]}</span></b><span class="nl">${s.nums[k][0]}</span><span class="ns">${s.nums[k][1]}</span></div>`).join('')}</div></section>
    </div>
    <section class="profs"><div class="chead"><h2 class="h">${s.profTitle}</h2></div><p class="muted small">${s.profHint}</p>
      <div class="pgrid">${[0, 1, 2].map(i => `<article class="card prof p${i}" style="--d:${i * 110}ms" tabindex="0">
        <div class="ptop2"><span class="pdot"></span><h3>${PN(i)}</h3></div>
        <div class="gwrap">${gauge(VAS[i], i)}<span class="gval"><b><span data-count="${VAS[i]}" data-dec="2" data-suf="">${num(VAS[i], 2)}</span></b><small>EQ-VAS</small></span></div>
        <p class="lss">${s.lssLabel}: <b>${num(LSS[i], 2)}</b> <small class="muted">${s.lssNote}</small></p>
        <p class="pmark">${s.profMark[i]}</p><p class="ptext muted small">${s.profileText[i]}</p></article>`).join('')}</div></section>`;
  el.querySelectorAll('.step').forEach(b => b.addEventListener('click', () => {
    el.querySelectorAll('.step').forEach(x => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-expanded', on); x.nextElementSibling.hidden = !on; });
    el.querySelector('.flow').style.setProperty('--k', b.dataset.step);
  }));
  finish(el, anim);
}
function drawPages() { drawOverview(); drawTeam(); }

/* ---------- pages (menu) ---------- */
function placeInk() {
  const a = document.querySelector('.menu .tab[aria-current="page"]'), ink = $('ink');
  if (!a) { ink.style.opacity = 0; return; }
  ink.style.opacity = 1;
  if (matchMedia('(min-width: 821px)').matches) { ink.style.width = ''; ink.style.height = a.offsetHeight + 'px'; ink.style.transform = `translateY(${a.offsetTop}px)`; }
  else { ink.style.height = ''; ink.style.width = a.offsetWidth + 'px'; ink.style.transform = `translateX(${a.offsetLeft}px)`; }
}
function setMenu() {
  document.querySelectorAll('.menu .tab').forEach(a => { if (a.dataset.view === view) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  placeInk();
}
function show(v, after) {
  if (!VIEWS.includes(v)) v = 'overview';
  const first = view === null;
  if (v === view) { after && after(); return; }
  const from = VIEWS.indexOf(view), to = VIEWS.indexOf(v);
  if (view === 'questions') qScroll = window.scrollY;
  const swap = () => {
    document.querySelectorAll('.view').forEach(sec => { sec.hidden = sec.dataset.view !== v; });
    view = v; setMenu(); hideToast();
    if (v === 'result') drawResult('all');
    if (v === 'overview') drawOverview(true);
    if (v === 'team') drawTeam(true);
    if (location.hash.slice(1) !== v) history.replaceState(null, '', '#' + v);
    if (after) after(); else window.scrollTo({top: v === 'questions' ? qScroll : 0});
  };
  document.documentElement.dataset.dir = to >= from ? 'fwd' : 'back';
  if (!first && !reduce() && document.startViewTransition) document.startViewTransition(swap);
  else {
    swap();
    if (!first && !reduce()) { const sec = $('view-' + v); sec.classList.remove('enter'); void sec.offsetWidth; sec.classList.add('enter'); }
  }
}
window.addEventListener('hashchange', () => {
  let h = location.hash.slice(1); if (h === 'supervisor') h = 'team';
  if (VIEWS.includes(h)) show(h);
  else if (h.startsWith('q-') || h.startsWith('sec-')) { /* in-page anchors of the form */ }
});
window.addEventListener('resize', () => requestAnimationFrame(placeInk));
document.fonts?.ready?.then(placeInk);

/* ---------- "all answered" toast ---------- */
function showToast() {
  const t = $('toast'); clearTimeout(toastTimer);
  t.hidden = false; t.classList.remove('in'); void t.offsetWidth; t.classList.add('in');
  toastTimer = setTimeout(hideToast, 9000);
}
function hideToast() { const t = $('toast'); clearTimeout(toastTimer); if (t.hidden) return; t.classList.remove('in'); setTimeout(() => { if (!t.classList.contains('in')) t.hidden = true; }, reduce() ? 0 : 260); }
$('toastGo').addEventListener('click', () => show('result'));
$('toastX').addEventListener('click', hideToast);

function update() {
  drawNav(); drawResult(); drawMini();
  const c = complete();
  if (c && !wasComplete && view === 'questions') { $('toast').querySelector('.tdot').style.background = PC[M.order[calc().gi]]; showToast(); }
  if (!c) hideToast();
  wasComplete = c;
}
function render() { tab = null; drawStatic(); drawSections(); drawNav(); drawResult(); drawMini(); drawPages(); wasComplete = complete(); }

render();
show(VIEWS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'overview');
fetch(MODEL_URL, {cache: 'no-cache'})
  .then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
  .then(loadModel)
  .catch(() => {
    /* fallback: copy of the model in model/hrqol_cluster_model.js (works when opened as a local file) */
    if (window.HRQOL_MODEL) { try { loadModel(window.HRQOL_MODEL); return; } catch (e) {} }
    modelState = 'missing'; drawResult(view === 'result' ? 'all' : undefined);
  });
}
