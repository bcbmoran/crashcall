/* CrashCall — © 2026 Ben Moran. All rights reserved. No copying, modification or redistribution without written permission. */
/* How the action tabs are organised: one short section at a time, and case-specific actions filed among the ordinary ones.
   New scenarios: add each extraActions id to EXTRA below (tests/menus check); anything missing falls into "Care". */
(function () {
  'use strict';
  const S = (window.Sim = window.Sim || {});
  const SECS = {
    actions: [['air', 'Airway'], ['br', 'Breathing'], ['vent', 'Ventilator'], ['circ', 'Circulation'], ['line', 'Lines & access', 'Lines'], ['als', 'Arrest'], ['care', 'Care & position', 'Care'], ['ot', 'Theatre & obstetric', 'Theatre'], ['team', 'Team & referral', 'Team']],
    drugs: [['press', 'Vasopressors & inotropes', 'Pressors'], ['anaes', 'Sedation & analgesia', 'Sedation & pain'], ['heart', 'Heart & BP'], ['lung', 'Lungs & allergy', 'Lungs'], ['elec', 'Electrolytes & glucose', 'Electrolytes'], ['neuro', 'Seizures & brain', 'Brain'], ['bleed', 'Bleeding & clotting', 'Bleeding'], ['anti', 'Antidotes, infection & other', 'Other']],
    fluids: [['cryst', 'Crystalloids'], ['blood', 'Blood products', 'Blood'], ['other', 'Glucose, colloid & hypertonic', 'Other']],
    inv: [['bed', 'Bedside'], ['lab', 'Blood tests & samples'], ['img', 'Imaging']],
  };
  const split = (o) => { const r = {}; Object.entries(o).forEach(([k, v]) => v.trim().split(/\s+/).forEach((id) => { r[id] = k; })); return r; };
  const ACTION = split({
    air: 'airway_manoeuvre opa npa adjunct_out suction_tube bvm sga rsi_ketamine rsi_propofol fona jaw_thrust_cpap reposition_tube',
    br: 'o2_nc o2_mask o2_venturi o2_nrb hfno o2_off needle_decompression thoracostomy chest_drain vent_connect vent_disconnect isolate_equipment replace_filter',
    circ: 'plr pelvic_binder pericardiocentesis vagal sync_dc pacing',
    line: 'resite_iv art_line art_flush art_fix cvc',
    als: 'cpr defib rhythm_check pads_ap',
    care: 'ngt urinary_catheter warming active_cooling stop_trigger nv_check splint_traction splint_rigid splint_remove',
    ot: 'stop_surgery stop_insufflation stop_volatile stop_la uterine_displacement bimanual deepen_anaesthesia',
    team: 'call_help mhp theatre endoscopy cath_lab icu_referral source_control',
  });
  // case actions: a section of Airway & procedures, or d:<section> for a drug, i:<section> for a test
  const EXTRA = split({
    air: `pa_vl oxy_mask pa_optimise pa_declare pb_sad pc_mask pd_declare pd_fona ae_afoi tca_airway ch_cough ch_backblows ch_abdo ch_sweep ch_magill cb_breath pc_cough pc_back pc_chest pc_abdo pc_sweep pc_rescue pc_magill pb_airway nb_airway nb_2person nb_sga nb_ett
      ob_vl ob_mask ob_cricoid_off ob_declare ob_sad ob_wake ob_proceed ft_suction ft_npa ft_plan ft_pack nls_airway pbr_stop dr_vent5`,
    br: 'niv_cpap tca_thoracostomy ob_nasal pb_rescue nb_inflation nb_vent as_capno op_vent_seal op_three op_occlusive op_burp op_drain_wound fc_cpap br_stimulate br_suction br_cpap pls_rescue nls_inflation nls_vent o2_open_cylinder o2_low_flow o2_portable pw_handvent ev_o2 burn_escharotomy',
    circ: 'clamshell tca_haem tca_thoracotomy tca_aortic cr_prefluid position_embolus pw_pulse',
    line: 'pb_io pv_io nb_access ob_iv_above pls_io nls_uvc aspirate_cvc',
    als: 'cl_mcpr cb_aed_on cb_shock pb_pads vt_pads nb_comp nls_comp ob_declare_arrest ob_pmcs_prep ob_pmcs ob_transfer',
    care: `sit_up ad_sit ad_catheter ad_bowel tss_remove tbi_headup burn_cover hf_irrigate op_ppe av_immob supine cb_safe cb_recovery nb_clock nb_warm nls_dry ob_lateral ob_catheter as_temp ft_sit sa_cover sa_reduce sa_probe ci_warm ci_log cr_release hy_insulate hy_internal hy_handling croup_calm remove_warming dr_drain dr_dry hi_headup mc_headup`,
    ot: 'ob_lud ob_uterotonic ob_deliver ob_maintain lighten_anaesthesia check_agent refill_vaporiser start_tiva fire_o2_off fire_drapes fire_extinguish o2_tiva pw_torch pw_monitor pw_pumps ev_declare ev_pack ev_tiva ev_monitor ev_go',
    team: `pa_senior toxbase ct_surgeon ae_ent thrombectomy tbi_neuro sdh_neuro fem_ortho gynae burn_refer hf_tox op_tox av_tox ophth_ref cl_ecpr cl_complete ch_review cb_999 cb_aed pv_cardio pvt_cardio nb_parents nb_convey nb_nicu ob_senior ob_haem ob_eclampsia_call ob_plan
      ft_maxfax fc_fix sp_ir tp_obs tp_cs ba_cardiothoracic ci_spinal cr_fasciotomy cr_renal vt_expert hy_ecpr o2_estates pw_estates hi_neuro hi_transfer hi_safeguard mc_public`,
    'd:heart': 'ba_impulse', 'd:bleed': 'acs_load aspirin_load doac_reverse af_anticoag tp_antid', 'd:elec': 'iv_potassium add_kcl add_dex hf_gel hf_local', 'd:neuro': 'tbi_osmo dka_hts hi_osmo mc_osmo',
    'd:anaes': 'iv_opioid fem_block fc_block ob_sugammadex ba_analgesia_plan', 'd:lung': 'ae_icatibant',
    'd:anti': 'digifab pabrinex ciwa tss_clinda tss_ivig burn_hydroxo op_oxime av_vipera drop_timolol drop_apra drop_pilo drop_pilo_fellow drop_steroid drop_dilate as_naloxone sa_tetanus',
    'i:bed': 'icd_check rv_leads ae_nasendo eye_exam tonometry nb_hr nb_sats nb_glucose nls_hr ob_reflexes ob_ctg as_confirm tp_fetal ci_vc vt_adverse hy_temp core_temp croup_examine fire_assess dr_temp dr_neck',
    'i:lab': 'hcg ob_mg_level cr_k mc_lp', 'i:img': 'cta',
  });
  const DRUG = split({
    press: 'noradrenaline metaraminol phenylephrine ephedrine vasopressin adrenaline dobutamine milrinone isoprenaline',
    anaes: 'propofol ketamine midazolam fentanyl alfentanil morphine paracetamol rocuronium suxamethonium sugammadex neostigmine ondansetron',
    heart: 'atropine glycopyrronium adenosine amiodarone procainamide metoprolol esmolol labetalol gtn furosemide',
    lung: 'adrenaline_im salbutamol_neb ipratropium magnesium_neb adrenaline_neb salbutamol_iv aminophylline hydrocortisone prednisolone dexamethasone chlorphenamine',
    elec: 'calcium magnesium potassium bicarbonate insulin_glucose insulin_inf glucose hiet glucagon',
    neuro: 'lorazepam midazolam_buccal levetiracetam phenytoin mannitol chlorpromazine acetazolamide',
    bleed: 'txa terlipressin oxytocin ergometrine carboprost alteplase', anti: 'antibiotics lipid dantrolene',
  });
  // The same scan requests are offered in every case, so the list gives nothing away. SCANS says which requests lead to the case's own
  // scans (scn.inv.ct, in order). NEW SCENARIOS with inv.ct need a line here. Anything else gets a reply from radiology, not an invented result.
  const IMG = [['head', 'CT head'], ['cta', 'CT angiogram (head & neck)'], ['csp', 'CT cervical spine'], ['chest', 'CT chest'], ['ctpa', 'CT pulmonary angiogram'], ['aorta', 'CT aortogram'], ['abdo', 'CT abdomen/pelvis'], ['trauma', 'CT trauma (whole body)'], ['pxr', 'Pelvis X-ray'], ['limb', 'Limb X-ray (injured limb)']];
  const SCANS = {
    'em-sepsis-uro': ['abdo'], 'em-trauma-pelvis': ['pxr', 'abdo trauma'], 'em-massive-pe': ['ctpa'], 'em-variceal-bleed': ['abdo'], 'icu-neurogenic': ['csp', 'head'], 'icu-refractory-septic': ['chest'], 'icu-cardiac-tamponade': ['chest'], 'an-qrh-post-rosc': ['head'],
    'paed-status': ['head'], 'paed-trauma': ['abdo trauma'], 'paed-dka': ['head'], 'em-dissection': ['aorta'], 'em-htn-emergency': ['head'], 'em-alcohol-withdrawal': ['head'], 'em-crohns-sepsis': ['abdo'], 'em-cap-hypoxia': ['chest'], 'em-stroke': ['head'], 'em-tbi': ['head csp'], 'em-sdh-doac': ['head'],
    'em-elderly-trauma': ['trauma head chest abdo'], 'em-femur': ['limb'], 'em-angle-closure': ['head'], 'em-asystole-hypoxia': ['head'], 'em-facial-trauma': ['head csp'], 'em-open-ptx': ['chest trauma'], 'em-flail-chest': ['chest abdo trauma'], 'em-splenic': ['abdo chest trauma'],
    'em-trauma-pregnancy': ['trauma abdo'], 'em-blunt-aortic': ['aorta chest trauma'], 'em-stab-abdomen': ['abdo trauma'], 'em-cord-injury': ['csp head'], 'em-crush': ['trauma head chest abdo'], 'em-hypothermic-arrest': ['head'],
    'em-drowning': ['head csp'], 'paed-head-injury': ['head csp'], 'paed-meningococcal': ['head'],
  };
  const scan = (id, req) => (SCANS[id] || []).findIndex((x) => x.split(' ').includes(req)); // -1: not this case's scan
  const hash = (s) => { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };
  // files case actions among the ordinary ones: they keep their own order but never sit together at the top or the bottom
  function blend(base, extra) {
    if (!base.length || !extra.length) return base.concat(extra);
    const at = extra.map((a) => 1 + (hash(a.id) % base.length)).sort((a, b) => a - b), out = []; let j = 0;
    base.forEach((b, i) => { out.push(b); while (j < extra.length && at[j] === i + 1) out.push(extra[j++]); });
    return out;
  }
  // where a case action goes, given what this case allows (no drugs or tests in the community)
  function place(id, kit) { const v = EXTRA[id] || 'care', k = kit || {}; if (v[1] !== ':') return ['actions', v]; if (v[0] === 'd') return k.drugs === false ? ['actions', 'care'] : ['drugs', v.slice(2)]; return k.inv === false ? ['actions', 'care'] : ['inv', v.slice(2)]; }
  const cur = {};
  S.Menu = {
    SECS, ACTION, EXTRA, DRUG, IMG, SCANS, scan, blend, place, cur, reset() { Object.keys(cur).forEach((k) => delete cur[k]); },
    // parts: {section: {html, n}}. Everything is drawn; only the chosen section is shown. Short lists (n <= 18) are shown whole.
    wrap(tab, parts, all, whole) {
      const L = SECS[tab].filter(([k]) => parts[k] && parts[k].html); if (!L.length) return '';
      const flat = all || whole || L.length < 2; if (!L.some(([k]) => k === cur[tab])) delete cur[tab]; const on = cur[tab] || L[0][0];
      const chips = flat ? '' : `<div class="msecs" role="group" aria-label="Sections">${L.map(([k, n, sh]) => `<button type="button" data-msec="${k}" data-mtab="${tab}" aria-pressed="${k === on}" title="${n.replace('&', '&amp;')}">${(sh || n).replace('&', '&amp;')}</button>`).join('')}</div>`;
      return chips + L.map(([k]) => `<div class="msec"${flat || k === on ? '' : ' hidden'}>${parts[k].html}</div>`).join('');
    },
  };
})();
