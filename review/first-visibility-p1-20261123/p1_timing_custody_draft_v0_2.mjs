// P1 additive pre-outcome diagnostic proposal. No scientific admission, no model error. Original v0.1 remains binding; do not replace raw checks or interpret envelope as physiological threshold. Receipt structure is not proof of authenticity.
function timingDiagnostic(raw, overlay) {
  const fail = [], notes = [];
  const refuse = () => ({structuralReady:false, errors:fail, notes, operationalEnvelope:null, scientificAdmission:false, modelErrorSeconds:null});
  const stamp = s => {
    if(typeof s!=="string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(s)) return NaN;
    const t=Date.parse(s);
    return Number.isFinite(t)&&new Date(t).toISOString()===s.replace(/(\d\d)Z$/, "$1.000Z") ? t : NaN;
  };
  // Accept only canonical millisecond or integer-second UTC. Date normalization must not silently change invalid dates.
  const utc = s => {
    if(typeof s!=="string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(s)) return NaN;
    const t=Date.parse(s), canonical=s.includes(".")?s:s.slice(0,-1)+".000Z";
    return Number.isFinite(t)&&new Date(t).toISOString()===canonical?t:NaN;
  };
  const hash = x => typeof x==="string"&&/^[0-9a-f]{64}$/.test(x);
  const receipt = x => x && typeof x.uri==="string" && x.uri.length>0 && hash(x.sha256);
  if(!raw||!overlay){fail.push("MISSING_RECORD");return refuse();}
  if(overlay.version!=="P1_TIMING_CUSTODY_DRAFT_V0_2"||!hash(raw.raw_sha256)||overlay.raw_sha256!==raw.raw_sha256||!raw.event_id||overlay.event_id!==raw.event_id) fail.push("RAW_BINDING");
  if(overlay.raw_utc_basis!=="OBSERVER_REPORT") fail.push("UNKNOWN_RAW_TIME_BASIS");
  const e=raw.clock_error_sec;
  if(typeof e!=="number"||!Number.isFinite(e)||e<0||e>5||!receipt(overlay.clock_receipt)||overlay.clock_receipt?.bound_seconds!==e||overlay.clock_receipt?.scope!=="ALL_TIMING_FIELDS_COMMON_VERIFIED_UTC") fail.push("CLOCK_CUSTODY");
  if(!Array.isArray(raw.checks)||!Array.isArray(overlay.checks)||overlay.checks.length!==raw.checks.length||raw.checks.length===0){fail.push("CHECK_COUNT");return refuse();}
  let prev=-Infinity, prevReceived=-Infinity;
  const rows=[];
  for(let i=0;i<raw.checks.length;i++){
    const r=raw.checks[i], o=overlay.checks[i];
    if(!r||!o){fail.push("CHECK_MISSING_"+i);continue;}
    const report=utc(r.utc), start=utc(o.look_started_utc), received=utc(o.report_received_utc), decision=o.decision_utc===null?null:utc(o.decision_utc);
    if(o.raw_index!==i||o.observer_report_utc!==r.utc||!["NO","YES","CONFIRM"].includes(r.state)||r.visual_aid!=="NONE")fail.push("CHECK_BINDING_"+i);
    if(!Number.isFinite(report)||!Number.isFinite(start)||!Number.isFinite(received)||report<=prev||start<prev||received<prevReceived||start>report||report>received||decision!==null&&(!Number.isFinite(decision)||decision<start||decision>report))fail.push("TIME_ORDER_"+i);
    if(!["DIRECT","AVERTED","MIXED","UNKNOWN"].includes(o.look_mode))fail.push("LOOK_MODE_"+i);
    if(o.look_mode==="UNKNOWN")notes.push("LOOK_MODE_UNKNOWN_"+i);
    if(decision===null)notes.push("DECISION_NOT_RECORDED_"+i);
    rows.push({state:r.state,report,start,received,decision});
    prev=report;prevReceived=received;
  }
  if(!Array.isArray(overlay.missed_checks)){fail.push("MISSING_MISSED_CHECK_CENSUS");}
  else {
    const used=new Set();
    for(const m of overlay.missed_checks){
      const t=utc(m?.scheduled_utc);
      if(!Number.isFinite(t)||used.has(t)||typeof m?.reason!=="string"||!m.reason.trim())fail.push("INVALID_MISSED_CHECK");
      used.add(t);
    }
  }
  if(!receipt(overlay.directional_atmosphere_receipt))notes.push("DIRECTIONAL_ATMOSPHERE_UNVERIFIED");
  else notes.push("DIRECTIONAL_ATMOSPHERE_RECEIPT_PRESENT_NOT_AUTHENTICATED");
  if(fail.length)return refuse();
  const y=rows.findIndex(r=>r.state==="YES");
  if(y<0){fail.push("RIGHT_CENSORED");return refuse();}
  if(y===0||rows[y-1].state!=="NO"){fail.push("NO_ADJACENT_NEGATIVE");return refuse();}
  if(y+1>=rows.length||rows[y+1].state!=="CONFIRM"||rows[y+1].report-rows[y].report>60000){fail.push("NO_TIMELY_CONFIRM");return refuse();}
  const n=rows[y-1], p=rows[y], rawWidth=(p.report-n.report)/1000;
  if(rawWidth<=0||rawWidth>60){fail.push("RAW_WIDTH_OUTSIDE_ORIGINAL_LIMIT");return refuse();}
  const low=(n.decision??n.start)-1000*e, high=(p.decision??p.report)+1000*e;
  if(overlay.missed_checks.some(m=>utc(m.scheduled_utc)>=n.start&&utc(m.scheduled_utc)<=p.report))notes.push("MISSED_CHECK_WITHIN_BRACKET");
  return {structuralReady:true,errors:[],notes,rawReportWidthSeconds:rawWidth,operationalEnvelope:{earliestUtc:new Date(low).toISOString(),latestUtc:new Date(high).toISOString(),widthSeconds:(high-low)/1000},scientificAdmission:false,modelErrorSeconds:null};
}
export { timingDiagnostic };
