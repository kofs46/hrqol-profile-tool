# HRQoL Profile Check (Bangla + English)

A web tool for the FYDP project "An Explainable Unsupervised Machine Learning Architecture for
Health-Related Quality of Life Profiling in Breast Cancer Care" (Daffodil International University).

The user answers 23 questions. The tool places the patient in the closest profile (Favorable,
Fairly Favorable or Non-Favorable), shows the percentage match with each profile and shows the
reasons with their percentage share (exact SHAP values). It does not show the study results.

There is no database. The model is a small JSON file that the page reads, and all profile
calculations run in the browser. The answers are not saved anywhere.

## AI help (optional)

- **Explain** button next to each question: the AI explains the question in simple Bangla or English.
  It is not shown for the EQ-5D-5L items, because their licensed wording must not be changed.
- **The result in simple words** on the result page: the AI explains the profile and the main reasons.
- Runs on **Cloudflare Workers AI** (free: 10,000 neurons per day; on the Workers Free plan it stops for
  the day when the allowance is used and never bills). Code: `src/worker.js`, endpoint `POST /api/ai`.
- Only the question text, or the profile with its top reasons, is sent. No name and no full answer sheet.
- If the AI is not available (for example, the daily allowance is used up), the page says so and the
  rest of the tool works as before.
- Deploy with `npx wrangler deploy` (Workers AI needs no key; the `ai` binding is in `wrangler.jsonc`).

## Folder

    index.html          page structure
    css/style.css       design (light and dark mode, print layout for the report)
    js/i18n.js          all text and questions in Bangla and English
    js/app.js           model loading, calculation and explanation
    src/worker.js       Cloudflare Worker: serves the site and the AI endpoint (/api/ai)
    fonts/              Hind Siliguri and Anek Bangla, served with the site (SIL Open Font License)
    model/              hrqol_cluster_model.json (final 23-feature model, Ward-initialised K-Means)
                        hrqol_cluster_model.js (copy of the same model, used when the page is opened as a local file)
    vercel.json         Vercel settings
    _headers            Cloudflare settings (same headers as vercel.json)
    wrangler.jsonc      Cloudflare Workers settings
    .assetsignore       files Cloudflare does not publish

## How the tool is used

The menu at the top has three pages (on phones it moves to a tab bar at the bottom of the screen):

- **Questions**: the patient questionnaire.
- **Result analysis**: the profile of the patient, the match with each profile and the reasons (SHAP).
- **Contributors**: the project, the project team and acknowledgements.

Each page has its own link (`#questions`, `#result`, `#contributors`), so the browser back button works.
Motion is used for feedback (ticks, section stamps, bars and numbers that grow when the result opens, page
changes); it is switched off when the device asks for reduced motion.

- All questions are on one page, in five sections. The list on the left shows which sections are complete.
- Yes/No questions are in a small table, and the EQ-5D-5L statements have a tick box on the right, as on the
  paper form. Arrow keys move between the options of a question, so the form can be filled with the keyboard.
- The list on the left also shows the result so far. When the last question is answered, a message offers to
  open the result analysis.
- Before all questions are answered, the Result analysis page lists the questions that are left; select a name
  to jump to that question.
- When all questions are answered, it shows the profile, the match with each profile and the main reasons
  (exact SHAP values). Select another profile to see why the patient is not in it, and select a reason to see
  the answer, its SHAP value and a link back to that question.
- "Print report" prints a one-page summary for the patient file (or saves it as PDF from the print dialog).
- "New patient" clears all answers. It asks for a second click so that answers are not lost by mistake.
- Nothing is saved: the answers disappear when the tab is closed. Only the language choice is remembered.

## 1. Model

The final model is already included: `model/hrqol_cluster_model.json` (23 features, three profiles).
It was checked before release: the questionnaire codes match the model, and the SHAP values of the
example patient in the report (Table 4.19) are reproduced exactly by the page.

To replace it later, copy the new `hrqol_cluster_model.json` into `model/` with the same file name, and
either delete `hrqol_cluster_model.js` or replace it with a copy of the new model.

## 2. Test on your computer (optional)

Double-click `index.html`. The page opens in the browser and works without internet or a server.

## 3. Deploy to Vercel

Option A, with GitHub (recommended):
1. Create a new GitHub repository and upload everything inside this folder (index.html must be at the top level
   of the repository, not inside another folder).
2. Go to vercel.com, sign in with GitHub, click "Add New... > Project" and import the repository.
3. Framework Preset: Other. Build Command: leave empty. Output Directory: leave empty (root).
4. Click Deploy. Vercel gives a link such as https://hrqol-profile-tool.vercel.app

Option B, with the Vercel CLI:

    npm i -g vercel
    cd hrqol-profile-tool
    vercel          # first time: answer the questions, keep the defaults
    vercel --prod   # publish

Every later push to GitHub updates the site by itself.

## 4. Deploy to Cloudflare (also free)

The site is live on Cloudflare Workers: https://hrqol-profile-tool.kofs.workers.dev
It was set up from the Cloudflare dashboard (Workers & Pages > Create application > import this repository,
deploy command `npx wrangler deploy`). `wrangler.jsonc` tells Cloudflare to serve this folder as a static site.

The site can be on Vercel and Cloudflare at the same time. A push to GitHub updates both.

## Notes

- The EQ-5D-5L step uses the official wording of the Bangladesh (Bangla) v2.0 and UK (English) v1.3
  self-complete versions, used with the permission of the EuroQol Research Foundation. The paper
  layout was adapted for the screen (one tap per answer, slider and number box for the VAS). Check
  that your EuroQol permission covers this electronic use before making the site public.
- The percentage match shows closeness to the profile centers. It is not a probability.
- This is a research tool. It is not a diagnosis.
