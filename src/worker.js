// Cloudflare Worker: serves the static site and one AI endpoint, POST /api/ai.
// The AI runs on Cloudflare Workers AI (free allowance: 10,000 neurons per day; on the
// Workers Free plan it simply stops for the day when the allowance is used, it never bills).
//
// Two modes:
//   {mode: "question", lang, k, text, options}   explain a question in simple words
//   {mode: "result", lang, profile, match, about, toward: [...], away: [...]}   explain the result
// Only the question text, or the profile and its main reasons, are sent. No name, no full answer sheet.

const MODELS = [
  '@cf/google/gemma-4-26b-a4b-it',
  '@cf/meta/llama-4-scout-17b-16e-instruct',
  '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
];

// questions that may be explained. The EQ-5D-5L items are left out on purpose: the official
// wording must not be changed, explained in other words, or translated (EuroQol licence).
const QUESTION_KEYS = new Set([
  'Age', 'BMI', 'Tobacco_Gul', 'Tobacco_Family', 'Nut_Zarda', 'Exercise', 'Diet', 'Stage',
  'Duration_Treatment', 'Treatment', 'Background_Cancer', 'High_Blood_Pressure', 'Diabetes',
  'Heart_Disease', 'Lung_Disease', 'Kidney_Disease', 'Other_Disease',
]);
// short, checked background for each question, so the model does not guess what a local word means
const NOTES = {
  Age: 'The age of the patient in years.',
  BMI: 'BMI (body mass index) is worked out from body weight in kg and height in cm; the tool calculates it. Only weight and height are needed.',
  Tobacco_Gul: 'Gul is powdered tobacco that is rubbed on the teeth and gums. Sadapata (shada pata) is dried tobacco leaf that is chewed, often with paan. Both are smokeless tobacco. The question asks whether the patient herself uses them.',
  Tobacco_Family: 'Asks whether anyone in her household uses any tobacco: bidi, cigarette, gul, zarda or sadapata. Smoke from others at home can also affect health.',
  Nut_Zarda: 'Supari is betel nut (areca nut), usually chewed with paan (betel leaf). Zarda is flavoured chewing tobacco, also usually taken with paan. The question asks whether the patient chews either of them.',
  Exercise: 'Total hours per week of physical exercise or walking, including brisk walking for daily work.',
  Diet: 'The usual type of food: balanced meals; many sugary drinks; unhealthy or fast food; or other, such as a vegetarian diet.',
  Stage: 'The stage of the breast cancer (I to IV) written by the doctor in the patient file or report. Stage I is early, stage IV has spread further. If she does not know, the doctor or the file can tell.',
  Duration_Treatment: 'How long it has been since her cancer treatment started.',
  Treatment: 'The treatment she is getting now: chemotherapy (medicine through drip or tablets), radiotherapy (treatment with radiation rays), surgery (operation), or follow-up (treatment finished, coming for regular check-ups).',
  Background_Cancer: 'Whether any blood relative (mother, father, sister, brother, grandparent, aunt, uncle, cousin) has ever had any type of cancer. Relatives by marriage do not count.',
  High_Blood_Pressure: 'Whether a doctor has said she has high blood pressure (hypertension, in Bangla often called "high pressure").',
  Diabetes: 'Whether a doctor has said she has diabetes (high blood sugar, in Bangla often called "sugar" or "dayabetis").',
  Heart_Disease: 'Whether a doctor has said she has a heart disease.',
  Lung_Disease: 'Whether a doctor has said she has a long-term lung disease, such as asthma (hapani) or COPD.',
  Kidney_Disease: 'Whether a doctor has said she has a kidney disease.',
  Other_Disease: 'Whether she has any other long-term (chronic) disease that was not asked about above.',
};
const PROFILES = new Set(['Favorable', 'Fairly Favorable', 'Non-Favorable']);

const str = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const json = (body, status = 200) => Response.json(body, {status, headers: {'Cache-Control': 'no-store'}});

function rules(lang) {
  const language = lang === 'bn' ? 'simple Bangla (Bengali script), as spoken in Bangladesh' : 'simple English';
  return `You help breast cancer patients and their families in Bangladesh use a research questionnaire tool.
Write in ${language}. Use short sentences and everyday words, like a kind nurse talking to a patient with little schooling.
Strict rules:
- Use only the information given to you. Do not add new medical facts or numbers. Never guess what a word means.
- Do not diagnose, do not predict how long someone will live, and do not suggest any treatment or medicine.
- Do not tell the person which answer to choose.
- Plain text only: no markdown, no headings, no lists, no emojis.`;
}

function buildQuestion(b, lang) {
  const k = str(b.k, 40), text = str(b.text, 300);
  const options = Array.isArray(b.options) ? b.options.slice(0, 6).map(o => str(o, 60)).filter(Boolean) : [];
  if (!QUESTION_KEYS.has(k) || !text) return null;
  const note = NOTES[k] || '';
  return {
    system: rules(lang),
    user: `A patient did not understand this question in the form.
Question: "${text}"
${options.length ? `Answer choices: ${options.join(' | ')}` : 'The answer is a number.'}
Correct background (use it, and do not explain any word in a different way): ${note}
In 2 to 4 short sentences, explain what the question is asking and why a doctor might ask it, so the patient can answer it herself. If the question uses a word that may be new (for example a medical word or a local word), explain that word. Do not give the answer.`,
    max_tokens: 220,
  };
}

function buildResult(b, lang) {
  const profile = str(b.profile, 40), shown = str(b.shown, 60), about = str(b.about, 300);
  const match = Number(b.match);
  const items = a => (Array.isArray(a) ? a.slice(0, 4) : [])
    .map(r => ({name: str(r?.name, 60), answer: str(r?.answer, 60), share: Number(r?.share)}))
    .filter(r => r.name && Number.isFinite(r.share))
    .map(r => `${r.name}: ${r.answer} (${r.share.toFixed(1)}% of the explanation)`);
  const toward = items(b.toward), away = items(b.away);
  if (!PROFILES.has(profile) || !Number.isFinite(match) || !toward.length) return null;
  return {
    system: rules(lang),
    user: `A research tool placed a breast cancer patient in one of three health-related quality of life (HRQoL) profiles:
Favorable (best quality of life), Fairly Favorable (in between), Non-Favorable (most problems in daily life).
Result: ${profile}${shown && shown !== profile ? ` (shown on screen as "${shown}")` : ''}, ${Math.round(match)}% match with this profile.
What this profile means: ${about}
Answers that pulled her towards this profile most: ${toward.join('; ')}.
${away.length ? `Answers that pulled her away from it: ${away.join('; ')}.` : ''}
In 4 to 6 short sentences, explain this result to the patient in a calm and kind way: what the profile means for daily life, and which of her answers mattered most. Describe the answers only as matching or being similar to patients in this profile (in Bangla, for example: "আপনার এই উত্তরগুলো এই প্রোফাইলের রোগীদের সাথে বেশি মেলে"). Never say that an answer caused, increased or reduced her problems. Say that this is a research tool, not a diagnosis, and that she can talk with her doctor about it.`,
    max_tokens: 380,
  };
}

// the models answer in slightly different shapes
function textOf(out) {
  if (!out) return '';
  if (typeof out === 'string') return out;
  if (typeof out.response === 'string') return out.response;
  const c = out.choices?.[0]?.message?.content ?? out.result?.response;
  if (typeof c === 'string') return c;
  if (Array.isArray(c)) return c.map(p => p?.text ?? '').join('');
  return '';
}
const clean = t => t.replace(/<think>[\s\S]*?<\/think>/g, '').replace(/[*#`_]+/g, '').replace(/\n{3,}/g, '\n\n').trim();

async function ask(env, p) {
  let last = null;
  for (const model of MODELS) {
    try {
      const out = await env.AI.run(model, {
        messages: [{role: 'system', content: p.system}, {role: 'user', content: p.user}],
        max_tokens: p.max_tokens, temperature: 0.3,
      });
      const t = clean(textOf(out));
      if (t) return t;
    } catch (e) { last = e; }
  }
  throw last || new Error('empty answer');
}

async function handleAI(request, env) {
  if (request.method !== 'POST') return json({error: 'method'}, 405);
  if (!env.AI) return json({error: 'ai_not_configured'}, 503);
  const origin = request.headers.get('Origin');
  if (origin && new URL(origin).host !== new URL(request.url).host) return json({error: 'origin'}, 403);
  if (Number(request.headers.get('Content-Length') || 0) > 4000) return json({error: 'too_large'}, 413);
  let b;
  try { b = await request.json(); } catch { return json({error: 'bad_json'}, 400); }
  const lang = b?.lang === 'en' ? 'en' : 'bn';
  const p = b?.mode === 'question' ? buildQuestion(b, lang) : b?.mode === 'result' ? buildResult(b, lang) : null;
  if (!p) return json({error: 'bad_request'}, 400);
  try {
    return json({text: await ask(env, p)});
  } catch (e) {
    // most often: the free daily allowance is used up (it resets at 00:00 UTC, 6 am in Bangladesh)
    return json({error: 'ai_unavailable'}, 503);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/ai') return handleAI(request, env);
    return env.ASSETS.fetch(request);
  },
};
