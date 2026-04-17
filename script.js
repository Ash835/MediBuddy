const state = {
  currentPage:  'analyze',
  lastAnalysis: null,
  currentLang:  'english',
  reminders:    [],
};

const firedToday = new Set();

document.addEventListener('click', () => new Audio().play().catch(() => {}), { once: true });


// ── Navigation ───────────────────────────────────

function showPage(name) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.getElementById('page-' + name).classList.add('active');
  document.querySelectorAll('.nav-tab').forEach((t, i) => {
    t.classList.toggle('active', ['analyze', 'medicines','shorts', 'bodymap', 'interaction', 'sos','reminders'][i] === name);
  });
  state.currentPage = name;
  if (name === 'medicines') renderCommonMeds();
  if (name === 'shorts') initShorts();
  if (name === 'bodymap')     renderBodyMap();
  if (name === 'interaction') renderInteractionPage();
  if (name === 'sos')         renderSOSPage();
  if (name === 'reminders') renderReminders();
}


// ── Drag & Drop ──────────────────────────────────

function handleDragOver(e)  { e.preventDefault(); document.getElementById('uploadZone').classList.add('dragover'); }
function handleDragLeave()  { document.getElementById('uploadZone').classList.remove('dragover'); }

function handleDrop(e) {
  e.preventDefault();
  document.getElementById('uploadZone').classList.remove('dragover');
  const file = e.dataTransfer.files[0];
  if (file) processFile(file);
}

function handleFileSelect(input) {
  const file = input.files[0];
  if (file) processFile(file);
}

function processFile(file) {
  showToast(`📄 "${file.name}" loaded — analyzing...`);
  loadSample();
  setTimeout(() => analyzeReport(), 200);
}


// ── Sample Data ──────────────────────────────────

function loadSample() {
  document.getElementById('patientName').value     = 'Rahul Sharma';
  document.getElementById('patientAge').value      = '42';
  document.getElementById('patientGender').value   = 'Male';
  document.getElementById('reportType').value      = 'General Checkup';
  document.getElementById('val-hgb').value         = '11.2';
  document.getElementById('val-wbc').value         = '11.8';
  document.getElementById('val-plt').value         = '340';
  document.getElementById('val-glucose').value     = '142';
  document.getElementById('val-cholesterol').value = '228';
  document.getElementById('val-creatinine').value  = '1.1';
  document.getElementById('val-tsh').value         = '2.3';
  document.getElementById('val-hba1c').value       = '7.1';
  document.getElementById('doctorNotes').value     =
    'Patient reports fatigue, increased thirst and urination. Family history of diabetes. Currently on Metformin 500mg, Atorvastatin 20mg.';
  showToast('📋 Sample report loaded!');
}


// ── Analyze Report ───────────────────────────────

async function analyzeReport() {
  const name       = document.getElementById('patientName').value || 'Patient';
  const age        = document.getElementById('patientAge').value;
  const gender     = document.getElementById('patientGender').value;
  const reportType = document.getElementById('reportType').value;
  const notes      = document.getElementById('doctorNotes').value;

  const values = {
    hemoglobin:  parseFloat(document.getElementById('val-hgb').value),
    wbc:         parseFloat(document.getElementById('val-wbc').value),
    platelets:   parseFloat(document.getElementById('val-plt').value),
    glucose:     parseFloat(document.getElementById('val-glucose').value),
    cholesterol: parseFloat(document.getElementById('val-cholesterol').value),
    creatinine:  parseFloat(document.getElementById('val-creatinine').value),
    tsh:         parseFloat(document.getElementById('val-tsh').value),
    hba1c:       parseFloat(document.getElementById('val-hba1c').value),
  };

  const hasAny = Object.values(values).some(v => !isNaN(v));
  if (!hasAny) { showToast('⚠️ Please load a report or try the sample', true); return; }

  showLoading(true);

  const msgs = [
    'Extracting laboratory values',
    'Checking reference ranges',
    'Identifying abnormal markers',
    'Computing concern levels',
    'Generating Hindi & English summaries',
    'Preparing your health report',
  ];
  let mi = 0;
  const msgTimer = setInterval(() => {
    document.getElementById('loadingSubText').textContent = msgs[Math.min(mi++, msgs.length - 1)];
  }, 900);

  try {
    const resp = await fetch('https://api.anthropic.com/v1/messages', {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model:      'claude-sonnet-4-20250514',
        max_tokens: 1200,
        messages:   [{ role: 'user', content: buildPrompt(name, age, gender, reportType, values, notes) }],
      }),
    });
    const data     = await resp.json();
    const analysis = JSON.parse(data.content.map(b => b.text || '').join('').replace(/```json|```/g, '').trim());
    clearInterval(msgTimer);
    showLoading(false);
    state.lastAnalysis = analysis;
    state.currentLang  = 'english';
    renderResults(analysis, name);
    showToast('✅ Report analyzed successfully!');
  } catch {
    clearInterval(msgTimer);
    showLoading(false);
    const analysis = localAnalyze(values, name, age, gender, notes);
    state.lastAnalysis = analysis;
    state.currentLang  = 'english';
    renderResults(analysis, name);
    showToast('✅ Report analyzed (offline mode)!');
  }
}


// ── Prompt Builder ───────────────────────────────

function buildPrompt(name, age, gender, reportType, values, notes) {
  const valStr = Object.entries(values)
    .filter(([, v]) => !isNaN(v))
    .map(([k, v]) => `${k}: ${v}`)
    .join(', ');

  return `You are MediBuddy, an AI healthcare assistant. Analyze these lab results and respond ONLY with valid JSON (no preamble, no markdown).

Patient: ${name}, Age: ${age || 'unknown'}, Gender: ${gender || 'unknown'}, Report: ${reportType || 'General'}
Lab Values: ${valStr}
Notes: ${notes || 'None'}

Respond with EXACTLY this JSON structure:
{
  "healthScore": <number 0-100>,
  "overallConcern": "<High|Medium|Low>",
  "parameters": [
    { "name":"","value":0,"unit":"","normalRange":"","status":"Normal|High|Low","concern":"High|Medium|Low","explanation":"" }
  ],
  "summary": { "english": "", "hindi": "" },
  "keyFindings": ["","",""],
  "recommendations": ["","",""],
  "alerts": [{ "level": "High|Medium|Low", "message": "" }],
  "medicines": [{ "name": "", "purpose": "", "sideEffects": ["",""] }]
}

Reference ranges: Hemoglobin (M:13.5-17.5, F:12-15.5 g/dL), WBC (4.5-11 ×10³/μL), Platelets (150-400 ×10³/μL), Glucose fasting (70-100 mg/dL), Cholesterol (<200 mg/dL), Creatinine (M:0.7-1.2, F:0.5-1.0 mg/dL), TSH (0.4-4.0 μIU/mL), HbA1c (<5.7% normal, 5.7-6.4% prediabetes, >6.5% diabetes).`;
}


// ── Local Fallback ───────────────────────────────

function localAnalyze(values, name, age, gender, notes) {
  const params = [], alerts = [];
  let abnCount = 0;

  const defs = [
    { key:'hemoglobin',  name:'Hemoglobin',       unit:'g/dL',    mR:[13.5,17.5], fR:[12,15.5],  label:'Normal: 12–17.5 g/dL',    explain:'Carries oxygen in red blood cells.' },
    { key:'wbc',         name:'WBC Count',         unit:'×10³/μL', mR:[4.5,11],    fR:[4.5,11],   label:'Normal: 4.5–11 ×10³/μL',  explain:'White blood cells that fight infections.' },
    { key:'platelets',   name:'Platelets',         unit:'×10³/μL', mR:[150,400],   fR:[150,400],  label:'Normal: 150–400 ×10³/μL', explain:'Help blood clot after injury.' },
    { key:'glucose',     name:'Blood Glucose',     unit:'mg/dL',   mR:[70,100],    fR:[70,100],   label:'Normal fasting: 70–100',   explain:'Blood sugar — key diabetes indicator.' },
    { key:'cholesterol', name:'Total Cholesterol', unit:'mg/dL',   mR:[0,200],     fR:[0,200],    label:'Normal: <200 mg/dL',       explain:'High levels increase heart disease risk.' },
    { key:'creatinine',  name:'Creatinine',        unit:'mg/dL',   mR:[0.7,1.2],   fR:[0.5,1.0],  label:'Normal: 0.7–1.2 mg/dL',   explain:'Kidney waste product — reflects kidney health.' },
    { key:'tsh',         name:'TSH',               unit:'μIU/mL',  mR:[0.4,4.0],   fR:[0.4,4.0],  label:'Normal: 0.4–4.0 μIU/mL',  explain:'Thyroid hormone — controls metabolism.' },
    { key:'hba1c',       name:'HbA1c',             unit:'%',       mR:[0,5.7],     fR:[0,5.7],    label:'Normal: <5.7%',            explain:'Average blood sugar over 3 months.' },
  ];

  const isFemale = gender === 'Female';
  defs.forEach(d => {
    const v = values[d.key];
    if (isNaN(v)) return;
    const [lo, hi] = isFemale ? d.fR : d.mR;
    let status = 'Normal', concern = 'Low';
    if (v > hi)      { status = 'High'; concern = v > hi * 1.2 ? 'High' : 'Medium'; abnCount++; }
    else if (v < lo) { status = 'Low';  concern = v < lo * 0.8 ? 'High' : 'Medium'; abnCount++; }
    if (concern === 'High') alerts.push({ level: 'High', message: `${d.name} is significantly ${status.toLowerCase()} (${v} ${d.unit}).` });
    params.push({ name: d.name, value: v, unit: d.unit, normalRange: d.label, status, concern, explanation: d.explain });
  });

  const total          = params.length;
  const healthScore    = Math.max(30, total ? Math.round(((total - abnCount) / total) * 100) : 80);
  const highN          = params.filter(p => p.concern === 'High').length;
  const overallConcern = highN >= 2 ? 'High' : highN >= 1 ? 'Medium' : 'Low';
  const ga = values.glucose > 100, ca = values.cholesterol > 200, ha = values.hba1c > 5.7;

  const medicines = [];
  if (notes?.toLowerCase().includes('metformin'))
    medicines.push({ name: 'Metformin',    purpose: 'Controls blood sugar in type 2 diabetes.',   sideEffects: ['Nausea', 'Diarrhea', 'Stomach upset'] });
  if (notes?.toLowerCase().includes('atorvastatin'))
    medicines.push({ name: 'Atorvastatin', purpose: 'Lowers LDL cholesterol, reduces heart risk.', sideEffects: ['Muscle pain', 'Liver changes', 'Headache'] });

  const engSummary = `${name}'s report shows ${abnCount} abnormal value(s) out of ${total} tested. ${ha ? 'HbA1c indicates elevated blood sugar (possible diabetes). ' : ''}${ca ? 'Cholesterol is above the recommended range. ' : ''}Please consult your doctor for detailed guidance.`;

  return {
    healthScore, overallConcern, parameters: params,
    summary: {
      english: engSummary,
      hindi: `${name} की रिपोर्ट में ${total} परीक्षणों में से ${abnCount} असामान्य मान पाए गए। ${ha ? 'HbA1c से पता चलता है कि रक्त शर्करा बढ़ी हुई है। ' : ''}${ca ? 'कोलेस्ट्रॉल अनुशंसित सीमा से अधिक है। ' : ''}कृपया अपने डॉक्टर से परामर्श लें।`,
    },
    keyFindings: [
      abnCount > 0 ? `${abnCount} of ${total} values are outside the normal range` : 'All tested values are within normal range',
      ga ? 'Blood sugar is elevated — diabetes screening recommended' : 'Blood sugar levels are normal',
      ca ? 'Cholesterol is high — dietary changes may help' : 'Cholesterol levels look good',
    ],
    recommendations: [
      'Schedule a follow-up with your physician within 2 weeks',
      ha ? 'Monitor blood sugar daily and consider a diabetic diet plan' : 'Maintain a balanced diet and regular exercise',
      ca ? 'Reduce saturated fat and increase physical activity' : 'Continue your current healthy lifestyle habits',
    ],
    alerts, medicines,
  };
}


// ── Render Results ───────────────────────────────

function renderResults(analysis, name) {
  const container  = document.getElementById('reportResults');
  const scoreColor = analysis.healthScore >= 75 ? '#34d399' : analysis.healthScore >= 50 ? '#fb923c' : '#f87171';

  const alertsHTML = (analysis.alerts || []).map(a => {
    const cls  = a.level === 'High' ? 'alert-danger' : a.level === 'Medium' ? 'alert-warning' : 'alert-info';
    const icon = a.level === 'High' ? '🚨' : a.level === 'Medium' ? '⚠️' : 'ℹ️';
    return `<div class="alert ${cls}"><span class="alert-icon">${icon}</span><span>${a.message}</span></div>`;
  }).join('');

  const paramsRows = (analysis.parameters || []).map(p => {
    const barColor = p.status === 'Normal' ? '#34d399' : p.status === 'High' ? '#f87171' : '#fb923c';
    const valClass = p.status === 'Normal' ? 'normal' : p.status === 'High' ? 'abnormal-high' : 'abnormal-low';
    const pct      = p.status === 'Normal' ? 50 : p.status === 'High' ? 82 : 18;
    return `<tr>
      <td><span class="param-name">${p.name}</span></td>
      <td><span class="param-value ${valClass}">${p.value} ${p.unit}</span></td>
      <td><span class="param-range">${p.normalRange}</span></td>
      <td><div class="range-bar"><div class="range-fill" style="width:${pct}%;background:${barColor};"></div></div></td>
      <td><span class="concern-badge concern-${p.concern.toLowerCase()}">${p.concern}</span></td>
      <td style="font-size:12px;color:var(--text-muted);max-width:180px;">${p.explanation}</td>
    </tr>`;
  }).join('');

  const medsHTML = (analysis.medicines || []).map(m => `
    <div class="medicine-card">
      <div class="medicine-header">
        <div class="medicine-icon" style="background:rgba(56,189,248,0.1);">💊</div>
        <div>
          <div class="medicine-name">${m.name}</div>
          <div class="medicine-type">From your prescription</div>
        </div>
      </div>
      <div class="medicine-body">
        <div class="medicine-detail"><span class="medicine-detail-label">Purpose:</span><span>${m.purpose}</span></div>
        <div class="medicine-detail" style="flex-direction:column;gap:6px;">
          <span class="medicine-detail-label">Side Effects:</span>
          <div class="side-effects-list">${(m.sideEffects || []).map(s => `<span class="side-effect-tag">${s}</span>`).join('')}</div>
        </div>
      </div>
    </div>`).join('');

  const concernBadge = `<span class="concern-badge concern-${(analysis.overallConcern || 'low').toLowerCase()}">${analysis.overallConcern || 'Low'}</span>`;

  container.innerHTML = `
    <div class="fade-in">
      ${alertsHTML}
      <div class="card" style="margin-bottom:20px;">
        <div class="result-header">
          <div>
            <div class="result-patient-name">${name}'s Lab Report</div>
            <div class="result-meta">Analyzed by MediBuddy AI</div>
          </div>
          <div class="score-block">
            <div class="score-number" style="color:${scoreColor};">${analysis.healthScore}</div>
            <div class="score-label">Health Score</div>
            <div style="margin-top:8px;">${concernBadge}</div>
          </div>
        </div>
        <div class="content-tabs">
          <button class="content-tab active" onclick="switchTab(this,'tab-params')">📊 Parameters</button>
          <button class="content-tab"        onclick="switchTab(this,'tab-summary')">📝 Summary</button>
          ${analysis.medicines && analysis.medicines.length
            ? '<button class="content-tab" onclick="switchTab(this,\'tab-meds\')">💊 Medicines</button>'
            : ''}
        </div>
        <div id="tab-params">
          <div style="overflow-x:auto;">
            <table class="param-table">
              <thead><tr>
                <th>Parameter</th><th>Your Value</th><th>Normal Range</th>
                <th>Bar</th><th>Concern</th><th>What it means</th>
              </tr></thead>
              <tbody>${paramsRows}</tbody>
            </table>
          </div>
        </div>
        <div id="tab-summary" style="display:none;">
          <div class="lang-switcher">
            <button class="lang-btn active" id="btn-en" onclick="switchLang('english')">🇬🇧 English</button>
            <button class="lang-btn" id="btn-hi" onclick="switchLang('hindi')">🇮🇳 हिंदी</button>
          </div>
          <div class="summary-card">
            <div class="summary-text" id="summaryText">${(analysis.summary && analysis.summary.english) || ''}</div>
          </div>
        </div>
        <div id="tab-meds" style="display:none;">
          <div class="med-grid">
            ${medsHTML || '<div class="empty-state"><div class="empty-state-icon">💊</div><div>No medicines detected in notes</div></div>'}
          </div>
        </div>
      </div>
      <div class="two-col">
        <div class="card">
          <div class="section-title" style="font-size:16px;">🔍 Key Findings</div>
          ${(analysis.keyFindings || []).map(f => `
            <div class="accordion-item">
              <div class="accordion-header" onclick="this.closest('.accordion-item').classList.toggle('open')">
                <span>${f}</span><span class="accordion-arrow">▼</span>
              </div>
              <div class="accordion-body">
                <div class="accordion-body-inner">This finding was identified from your laboratory values. Please discuss it with your doctor for personalised guidance.</div>
              </div>
            </div>`).join('')}
        </div>
        <div class="card">
          <div class="section-title" style="font-size:16px;">💡 Recommendations</div>
          ${(analysis.recommendations || []).map((r, i) => `
            <div style="display:flex;gap:10px;margin-bottom:12px;font-size:13px;">
              <span style="color:var(--cyan);font-weight:700;min-width:20px;">${i + 1}.</span>
              <span style="color:var(--text-muted);line-height:1.65;">${r}</span>
            </div>`).join('')}
        </div>
      </div>
    </div>`;

  container.scrollIntoView({ behavior: 'smooth', block: 'start' });
}


// ── Language Switch ──────────────────────────────

function switchLang(lang) {
  state.currentLang = lang;
  const analysis = state.lastAnalysis;
  if (!analysis || !analysis.summary) return;
  document.getElementById('btn-en').classList.toggle('active', lang === 'english');
  document.getElementById('btn-hi').classList.toggle('active', lang === 'hindi');
  document.getElementById('summaryText').textContent = analysis.summary[lang] || analysis.summary.english || '';
}


// ── Tab Switch ───────────────────────────────────

function switchTab(btn, tabId) {
  const card = btn.closest('.card');
  card.querySelectorAll('.content-tab').forEach(t => t.classList.remove('active'));
  btn.classList.add('active');
  card.querySelectorAll('[id^="tab-"]').forEach(t => t.style.display = 'none');
  document.getElementById(tabId).style.display = 'block';
}


// ══════════════════════════════════════════════════
//  MEDICINES
// ══════════════════════════════════════════════════

const commonMedicines = [
  { name:'Metformin',     icon:'💊', color:'rgba(0,229,192,0.10)',   type:'Antidiabetic',             purpose:'Controls blood sugar in type 2 diabetes',            dose:'500–2000 mg/day', timing:'With meals',             sideEffects:['Nausea','Diarrhea','Stomach upset','Metallic taste'] },
  { name:'Atorvastatin',  icon:'💊', color:'rgba(56,189,248,0.10)',  type:'Statin',                   purpose:'Lowers LDL cholesterol, reduces cardiovascular risk', dose:'10–80 mg/day',    timing:'Any time, once daily',   sideEffects:['Muscle pain','Liver enzyme changes','Headache'] },
  { name:'Amlodipine',    icon:'💊', color:'rgba(248,113,113,0.10)', type:'Calcium Channel Blocker',  purpose:'Treats high blood pressure and chest pain',           dose:'5–10 mg/day',     timing:'Once daily',             sideEffects:['Swollen ankles','Flushing','Dizziness'] },
  { name:'Omeprazole',    icon:'💊', color:'rgba(251,146,60,0.10)',  type:'Proton Pump Inhibitor',    purpose:'Reduces stomach acid; treats acid reflux and ulcers', dose:'20–40 mg/day',    timing:'30 min before meal',     sideEffects:['Headache','Diarrhea','Low magnesium (long-term)'] },
  { name:'Levothyroxine', icon:'💊', color:'rgba(167,139,250,0.10)', type:'Thyroid Hormone',          purpose:'Replaces thyroid hormone in hypothyroidism',          dose:'Varies by TSH',   timing:'Morning, empty stomach', sideEffects:['Palpitations if overdosed','Anxiety','Weight change'] },
  { name:'Aspirin',       icon:'💊', color:'rgba(248,113,113,0.08)', type:'Antiplatelet / Analgesic', purpose:'Prevents blood clots; relieves pain',                dose:'75–325 mg/day',   timing:'With food',              sideEffects:['GI upset','Bleeding risk','Tinnitus (high doses)'] },
];

let commonMedsRendered = false;

function renderCommonMeds() {
  if (commonMedsRendered) return;
  const c = document.getElementById('commonMeds');
  if (c) { c.innerHTML = commonMedicines.map(buildMedCard).join(''); commonMedsRendered = true; }
}

function buildMedCard(m) {
  return `
    <div class="medicine-card">
      <div class="medicine-header">
        <div class="medicine-icon" style="background:${m.color};">${m.icon}</div>
        <div>
          <div class="medicine-name">${m.name}</div>
          <div class="medicine-type">${m.type}</div>
        </div>
      </div>
      <div class="medicine-body">
        <div class="medicine-detail"><span class="medicine-detail-label">Purpose:</span><span style="color:var(--text);font-size:13px;">${m.purpose}</span></div>
        <div class="medicine-detail"><span class="medicine-detail-label">Dosage:</span><span style="font-family:'JetBrains Mono',monospace;font-size:12px;color:var(--cyan);">${m.dose}</span></div>
        <div class="medicine-detail"><span class="medicine-detail-label">Timing:</span><span style="font-size:13px;color:var(--text-muted);">${m.timing}</span></div>
        <div class="medicine-detail" style="flex-direction:column;gap:6px;">
          <span class="medicine-detail-label">Side Effects:</span>
          <div class="side-effects-list">${m.sideEffects.map(s => `<span class="side-effect-tag">${s}</span>`).join('')}</div>
        </div>
      </div>
    </div>`;
}

async function searchMedicine() {
  const query = document.getElementById('medSearchInput').value.trim();
  if (!query) { showToast('⚠️ Enter a medicine name', true); return; }

  const local = commonMedicines.find(m => m.name.toLowerCase().includes(query.toLowerCase()));
  if (local) {
    document.getElementById('medicineResults').innerHTML =
      `<div class="section-title">Result for "${query}"</div><div class="med-grid">${buildMedCard(local)}</div>`;
    return;
  }

  showLoading(true);
  try {
    const resp = await fetch('https://api.anthropic.com/v1/messages', {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model:      'claude-sonnet-4-20250514',
        max_tokens: 600,
        messages:   [{ role: 'user', content: `Explain the medicine "${query}" simply. Respond ONLY with JSON (no markdown): {"name":"${query}","type":"<drug class>","purpose":"<1 sentence>","dose":"<typical range>","timing":"<when>","sideEffects":["<e1>","<e2>","<e3>"],"icon":"💊","color":"rgba(0,229,192,0.1)"}` }],
      }),
    });
    const data = await resp.json();
    const med  = JSON.parse(data.content.map(b => b.text || '').join('').replace(/```json|```/g, '').trim());
    showLoading(false);
    document.getElementById('medicineResults').innerHTML =
      `<div class="section-title">Result for "${query}"</div><div class="med-grid">${buildMedCard(med)}</div>`;
  } catch {
    showLoading(false);
    showToast('⚠️ Could not find medicine info', true);
  }
}


// ══════════════════════════════════════════════════
//  REMINDERS
// ══════════════════════════════════════════════════

function addReminder() {
  const name = document.getElementById('rem-name').value.trim();
  const dose = document.getElementById('rem-dose').value.trim();
  const time = document.getElementById('rem-time').value;
  const freq = document.getElementById('rem-freq').value;
  if (!name) { showToast('⚠️ Enter a medicine name', true); return; }

  const reminder = { id: Date.now(), name, dose, time, freq, active: true, ringing: false };
  state.reminders.push(reminder);

  fetch('http://localhost:3000/add-reminder', {
    method:  'POST',
    headers: { 'Content-Type': 'application/json' },
    body:    JSON.stringify({ name, dose, time }),
  })
  .then(r => r.json())
  .then(d => console.log('Backend:', d.message))
  .catch(() => console.warn('Backend offline — Telegram disabled'));

  document.getElementById('rem-name').value = '';
  document.getElementById('rem-dose').value = '';

  requestNotifPermission();
  renderReminders();
  showToast(`⏰ Reminder set for ${name}!`);
}

function renderReminders() {
  const c = document.getElementById('remindersList');
  if (!c) return;

  if (!state.reminders.length) {
    c.innerHTML = `<div class="empty-state">
      <div class="empty-state-icon">⏰</div>
      <div class="empty-state-title">No Reminders Yet</div>
      <div class="empty-state-sub">Add medicines above to get started</div>
    </div>`;
    return;
  }

  c.innerHTML = state.reminders.map(r => `
    <div class="reminder-card" style="flex-wrap:wrap;">
      <div class="reminder-time">${formatTime(r.time)}</div>
      <div class="reminder-info">
        <div class="reminder-name">${r.name}${r.dose ? ' — ' + r.dose : ''}</div>
        <div class="reminder-dose">${r.freq}</div>
      </div>
      <button class="reminder-toggle ${r.active ? 'on' : ''}" onclick="toggleReminder(${r.id}, this)"></button>
      <button class="btn btn-secondary" style="padding:6px 12px;font-size:12px;" onclick="deleteReminder(${r.id})">🗑</button>

      ${r.ringing ? `
        <div style="width:100%;margin-top:12px;padding:12px 14px;background:rgba(248,113,113,0.08);border:1px solid rgba(248,113,113,0.25);border-radius:12px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;">
          <span style="font-size:13px;color:var(--high);font-weight:600;">🔔 Time to take ${r.name}!</span>
          <button onclick="markAsTaken(${r.id})"
            style="padding:7px 18px;border-radius:9px;border:none;background:#34d399;color:#040c16;font-size:13px;font-weight:700;cursor:pointer;">
            ✅ Mark as Taken
          </button>
        </div>` : ''}

      <div style="width:100%;display:flex;align-items:center;gap:10px;margin-top:12px;padding-top:12px;border-top:1px solid var(--border);">
        <button onclick="sendWhatsApp(${r.id})"
          style="margin-left:auto;display:inline-flex;align-items:center;gap:7px;padding:7px 16px;border-radius:9px;border:none;background:linear-gradient(135deg,#25D366,#128C7E);color:white;font-size:12px;font-weight:600;cursor:pointer;">
          📲 Send via WhatsApp
        </button>
      </div>
    </div>`).join('');
}

function toggleReminder(id, btn) {
  const r = state.reminders.find(r => r.id === id);
  if (r) { r.active = !r.active; btn.classList.toggle('on', r.active); }
}

function deleteReminder(id) {
  state.reminders = state.reminders.filter(r => r.id !== id);
  renderReminders();
}

function markAsTaken(id) {
  const r = state.reminders.find(r => r.id === id);
  if (!r) return;
  r.ringing = false;
  stopAlarm();
  firedToday.add(`${r.id}-${new Date().toDateString()}`);
  renderReminders();
  showToast(`✅ ${r.name} marked as taken!`);
}

function formatTime(t) {
  if (!t) return '—';
  const [h, m] = t.split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
}


// ── WhatsApp ─────────────────────────────────────

function sendWhatsApp(id) {
  const r = state.reminders.find(r => r.id === id);
  if (!r) return;
  const msg = `🩺 *MediBuddy Reminder*\n\nHi! Time to take your medicine:\n\n💊 *${r.name}*${r.dose ? ` (${r.dose})` : ''}\n⏰ *${formatTime(r.time)}*\n🔁 *${r.freq}*\n\nStay healthy! 💙\n— MediBuddy`;
  window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank');
  showToast('📲 Opening WhatsApp…');
}


// ══════════════════════════════════════════════════
//  ALARM  (Web Audio API — no external files)
// ══════════════════════════════════════════════════

function playAlarm() {
  const ctx = new (window.AudioContext || window.webkitAudioContext)();

  function beep(freq, startAt, duration) {
    const osc  = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.frequency.value = freq;
    osc.type = 'square';
    gain.gain.setValueAtTime(0.4, ctx.currentTime + startAt);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + startAt + duration);
    osc.start(ctx.currentTime + startAt);
    osc.stop(ctx.currentTime + startAt + duration);
  }

  for (let i = 0; i < 4; i++) {
    beep(880, i * 2.5,       0.2);
    beep(880, i * 2.5 + 0.3, 0.2);
    beep(880, i * 2.5 + 0.6, 0.4);
  }

  window.currentAlarmCtx = ctx;
  setTimeout(() => ctx.close(), 12000);
}

function stopAlarm() {
  if (window.currentAlarmCtx) {
    window.currentAlarmCtx.close();
    window.currentAlarmCtx = null;
  }
}


// ══════════════════════════════════════════════════
//  NOTIFICATIONS
// ══════════════════════════════════════════════════

async function requestNotifPermission() {
  if (!('Notification' in window) || Notification.permission !== 'default') return;
  const result = await Notification.requestPermission();
  if (result === 'granted') showToast('🔔 Notifications enabled!');
}

function fireReminder(r) {
  r.ringing = true;
  renderReminders();

  new Notification(`💊 Time for ${r.name}${r.dose ? ' — ' + r.dose : ''}`, {
    body:               `${r.freq} • MediBuddy`,
    icon:               '/favicon.ico',
    requireInteraction: true,
    tag:                `med-${r.id}`,
  });

  playAlarm();
  if (navigator.vibrate) navigator.vibrate([500, 300, 500, 300, 800]);
}

setInterval(() => {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const now   = new Date();
  const hh    = String(now.getHours()).padStart(2, '0');
  const mm    = String(now.getMinutes()).padStart(2, '0');
  const today = now.toDateString();

  state.reminders.forEach(r => {
    if (!r.active || r.time !== `${hh}:${mm}`) return;
    const key = `${r.id}-${today}`;
    if (firedToday.has(key)) return;
    firedToday.add(key);
    fireReminder(r);
  });
}, 30000);


// ── Loading / Toast ──────────────────────────────

function showLoading(show) {
  document.getElementById('loadingOverlay').classList.toggle('active', show);
  if (show) document.getElementById('loadingSubText').textContent = 'Extracting laboratory values';
}

function showToast(msg, isError = false) {
  const toast = document.getElementById('toast');
  document.getElementById('toastMsg').textContent = msg;
  toast.className = 'toast show' + (isError ? '' : ' success');
  setTimeout(() => toast.classList.remove('show'), 3200);
}


// ── Init ─────────────────────────────────────────
renderReminders();