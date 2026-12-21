/* Relation library and outbound queue. All personal data lives in the signed-in
 * workspace, never in this public bundle. Existing deals and social-client
 * task boards are referenced, not copied or modified. */
(function(root) {
  "use strict";
  const tidy = v => String(v == null ? "" : v).trim();
  const norm = v => tidy(v).toLowerCase().replace(/\s+/g, " ");
  const key = r => norm(r.company) + "|" + (norm(r.email) || norm(r.contact));
  const today = () => new Intl.DateTimeFormat("en-CA",{timeZone:"Africa/Johannesburg",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
  const makeId = () => root.crypto && root.crypto.randomUUID ? root.crypto.randomUUID() : "rel-" + Date.now().toString(36) + Math.random().toString(36).slice(2);
  const validDate = v => !v || /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(Date.parse(v));
  const safeUrl = v => {try {const u = new URL(tidy(v)); return u.protocol === "https:" ? u.href : "";}catch(_){return "";}};
  const WARM_STAGES = ["Past paid client","Current client","Agency – past paid work","Warm contact – no paid work","Hold / do not contact"];
  const OUT_STAGES = ["Researching","Qualified","Ready for review","Contacted","Responded","Closed / not proceeding"];
  const stages = kind => kind === "outbound" ? OUT_STAGES : WARM_STAGES;
  const draft = (kind, values={}) => ({id:makeId(),kind,company:"",contact:"",email:"",status:stages(kind)[0],lastTouch:"",nextTouch:"",nextAction:"",notes:"",sourceUrl:"",hubspotUrl:"",dealIds:[],clientIds:[],touches:[],archived:false,...values});
  function cleanRecord(raw) {
    if (!raw || typeof raw !== "object" || !["warm","outbound"].includes(raw.kind)) throw Error("Each relationship needs a warm or outbound category.");
    const r = draft(raw.kind,{id:tidy(raw.id)||makeId()});
    for (const field of ["company","contact","email","status","lastTouch","nextTouch","nextAction","notes"]) r[field] = tidy(raw[field]);
    if (!r.company) throw Error("Company is required.");
    if (!stages(r.kind).includes(r.status)) throw Error("Choose a valid relationship status.");
    if (!validDate(r.lastTouch) || !validDate(r.nextTouch)) throw Error("Use YYYY-MM-DD dates.");
    for (const field of ["sourceUrl","hubspotUrl"]) {
      r[field] = safeUrl(raw[field]); 
      if (tidy(raw[field])&&!r[field]) throw Error("Links must be valid HTTPS URLs.");
    }
    for (const field of ["dealIds","clientIds"]) r[field] = [...new Set((Array.isArray(raw[field])?raw[field]:[]).map(tidy).filter(Boolean))];
    r.archived = raw.archived === true;
    r.touches = (Array.isArray(raw.touches)?raw.touches:[]).map(t => {
      const item = {id:tidy(t.id)||makeId(),date:tidy(t.date),type:tidy(t.type)||"Note",summary:tidy(t.summary),sourceUrl:safeUrl(t.sourceUrl)};
      if (!item.date || !validDate(item.date) || !item.summary) throw Error("Each touch needs a date and summary.");
      if (tidy(t.sourceUrl)&&!item.sourceUrl) throw Error("Touch links must use HTTPS.");
      return item;
    });
    if (new Set(r.touches.map(t=>t.id)).size!==r.touches.length) throw Error("Duplicate touch ID.");
    r.lastTouch = [r.lastTouch,...r.touches.filter(t=>t.type!=="Note").map(t=>t.date)].filter(Boolean).sort().pop()||"";
    return r;
  }
  function applyImport(existing, raw) {
    const source = Array.isArray(raw) ? raw : raw && raw.relationships;
    if (!Array.isArray(source) || source.length>200) throw Error("Import a JSON array (maximum 200 relationships).");
    const rows = existing.slice(), added=[], skipped=[];
    for (const value of source) {
      const record = cleanRecord(value);
      for (const x of record.dealIds) if (!x) throw Error("Invalid deal link.");
      const match = rows.find(x=>x.id===record.id || key(x)===key(record));
      if (match) {skipped.push(record.company);continue;}
      rows.push(record);added.push(record.company);
    }
    return {rows,added,skipped};
  }
  function isPaid(d) {
    return !!d && !/^system test\b/i.test(tidy(d.brand)) && d.commercial && d.commercial.paymentStatus === "paid";
  }
  function filterRows(rows,kind,query,showArchived) {
    const q=norm(query);
    return rows.filter(r=>r.kind===kind && !!r.archived===!!showArchived && (!q || norm([r.company,r.contact,r.email,r.status,r.notes].join(" ")).includes(q)))
      .sort((a,b)=>(a.nextTouch||"9999").localeCompare(b.nextTouch||"9999") || a.company.localeCompare(b.company));
  }
  function Component({data,setData,kind,query,onOpenDeal}) {
    const React=root.React,h=React.createElement;
    const {useState}=React;
    const records=data.deals.relationships||[], deals=data.deals.deals||[], clients=data.deals.clients||[];
    const [edit,setEdit]=useState(null),[archived,setArchived]=useState(false),[statusFilter,setStatusFilter]=useState("all"),[error,setError]=useState(""),[importOpen,setImportOpen]=useState(false),[importText,setImportText]=useState(""),[notice,setNotice]=useState(""),[touch,setTouch]=useState({date:today(),type:"Email",summary:"",sourceUrl:""});
    const statuses=stages(kind), warm=kind==="warm";
    const rows=filterRows(records,kind,query,archived).filter(r=>statusFilter==="all"||r.status===statusFilter);
    const saveRows=fn=>setData(d=>({...d,deals:{...d.deals,relationships:fn(d.deals.relationships||[])}}));
    const open=(r)=>{setEdit({...r,dealIds:[...(r.dealIds||[])],clientIds:[...(r.clientIds||[])],touches:[...(r.touches||[])]});setError("");setTouch({date:today(),type:"Email",summary:"",sourceUrl:""});};
    const set=(field,value)=>setEdit(e=>({...e,[field]:value}));
    const save=()=>{try{const r=cleanRecord(edit);if(records.some(x=>x.id!==r.id&&key(x)===key(r)))throw Error("This contact already exists. Open the existing record.");saveRows(current=>current.some(x=>x.id===r.id)?current.map(x=>x.id===r.id?r:x):[...current,r]);setEdit(null);setNotice("Relationship saved.");}catch(e){setError(e.message);}};
    const addTouch=()=>{try{const t={...touch,id:makeId()};const r=cleanRecord({...edit,touches:[...(edit.touches||[]),t]});setEdit({...edit,touches:r.touches,lastTouch:r.lastTouch});setTouch({date:today(),type:"Email",summary:"",sourceUrl:""});setError("");}catch(e){setError(e.message);}};
    const importNow=()=>{try{const parsed=JSON.parse(importText);const result=applyImport(records,parsed);saveRows(current=>applyImport(current,parsed).rows);setNotice(result.added.length+" added; "+result.skipped.length+" existing records preserved.");setImportOpen(false);setImportText("");setError("");}catch(e){setError(e.message);}};
    const button=(label,fn,primary=false,props={})=>h("button",{type:"button",className:primary?"brand-button":"brand-quiet",onClick:fn,...props},label);
    const field=(label,name,type="text",value=edit&&edit[name],change=v=>set(name,v))=>h("label",{className:"brand-field",key:name},h("span",null,label),type==="textarea"?h("textarea",{rows:3,value:value||"",onChange:e=>change(e.target.value)}):h("input",{type,value:value||"",onChange:e=>change(e.target.value)}));
    const select=(label,value,options,onChange)=>h("label",{className:"brand-field"},h("span",null,label),h("select",{value,onChange:e=>onChange(e.target.value)},options.map(x=>h("option",{key:x,value:x},x))));
    const link=(url,label)=>safeUrl(url)?h("a",{href:safeUrl(url),target:"_blank",rel:"noreferrer"},label+" ↗"):null;
    const linked=new Set(records.flatMap(r=>r.dealIds||[])), linkedClients=new Set(records.flatMap(r=>r.clientIds||[]));
    const suggestions=deals.filter(d=>isPaid(d)&&!linked.has(d.id));
    const clientSuggestions=clients.filter(c=>!linkedClients.has(c.id));
    return h("div",{className:"brand-opportunities",style:{marginTop:24}},
      h("div",{className:"brand-row"},h("div",null,h("h2",null,warm?"Relationship library":"Outbound prospects"),h("p",{className:"brand-muted"},warm?"Past and current clients, agencies and existing contacts. Keep their history and next touch in one place.":"New prospective clients and agencies. Nothing is sent automatically.")),
        h("div",{className:"brand-row"},button(warm?"+ Relationship":"+ Prospect",()=>open(draft(kind)),true),button("Import",()=>{setImportOpen(true);setError("");}))),
      notice&&h("p",{role:"status",className:"brand-hint"},notice),
      h("div",{className:"brand-row",style:{margin:"14px 0"}},h("div",{className:"brand-row"},h("select",{className:"brand-currency","aria-label":"Filter status",value:statusFilter,onChange:e=>setStatusFilter(e.target.value)},h("option",{value:"all"},"All statuses"),statuses.map(s=>h("option",{key:s,value:s},s))),
        button(archived?"Show active":"Show archived",()=>setArchived(x=>!x))),h("span",{className:"brand-muted"},rows.length+" records")),
      h("div",{className:"brand-table-wrap"},h("table",{className:"brand-table brand-database"},h("thead",null,h("tr",null,["Company / contact","Status","Previous work","Last touch","Next touch",""].map((s,i)=>h("th",{key:i},s)))),h("tbody",null,rows.map(r=>{
        const count=(r.dealIds||[]).filter(id=>deals.some(d=>d.id===id)).length+(r.clientIds||[]).filter(id=>clients.some(c=>c.id===id)).length;
        return h("tr",{key:r.id},h("td",null,button(r.company,()=>open(r)),h("small",{className:"brand-muted",style:{display:"block"}},r.contact||r.email||"")),h("td",null,r.status),h("td",null,count||"—"),h("td",null,r.lastTouch||"—"),h("td",null,r.nextTouch||"—",r.nextAction&&h("small",{className:"brand-muted",style:{display:"block"}},r.nextAction)),h("td",null,button("Open ↗",()=>open(r),false,{"aria-label":"Open "+r.company})));
      }))),!rows.length&&h("div",{className:"brand-empty-small"},warm?"No relationships in this view. Add an existing contact or import verified history.":"No outbound prospects in this view.")),
      warm&&!archived&&(suggestions.length>0||clientSuggestions.length>0)&&h("details",{style:{marginTop:20}},h("summary",null,"Unlinked previous work and social clients ("+(suggestions.length+clientSuggestions.length)+")"),
        h("p",{className:"brand-hint"},"Open a record to associate it with the correct client or agency; existing deal data remains unchanged."),
        ...suggestions.map(d=>h("div",{key:d.id,className:"brand-row",style:{padding:"8px 0"}},h("span",null,d.brand," · ",d.commercial.campaign||d.piece||"Campaign"),button("Add relationship",()=>open(draft("warm",{company:d.brand,status:"Past paid client",dealIds:[d.id],sourceUrl:safeUrl(d.sourceUrl)}))))),
        ...clientSuggestions.map(c=>h("div",{key:c.id,className:"brand-row",style:{padding:"8px 0"}},h("span",null,c.name),button("Add relationship",()=>open(draft("warm",{company:c.name,status:"Current client",clientIds:[c.id]})))))),
      edit&&h("div",{className:"brand-overlay"},h("div",{role:"dialog","aria-modal":true,"aria-label":"Edit relationship",className:"brand-review-dialog",style:{width:"min(94vw,720px)",maxHeight:"90vh",overflowY:"auto"}},
        h("div",{className:"brand-row"},h("h2",null,edit.company||"New "+(warm?"relationship":"prospect")),button("Close",()=>setEdit(null))),
        error&&h("p",{role:"alert",className:"brand-error"},error),
        h("div",{className:"brand-grid",style:{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(205px,1fr))",gap:12}},field("Company","company"),field("Contact","contact"),field("Email","email","email"),select("Type",edit.kind,["warm","outbound"],v=>setEdit(x=>({...x,kind:v,status:stages(v)[0]}))),select("Status",edit.status,stages(edit.kind),v=>set("status",v)),field("Last touch","lastTouch","date"),field("Next touch","nextTouch","date"),field("Next action","nextAction"),field("Gmail / source link","sourceUrl","url"),field("HubSpot link","hubspotUrl","url")),
        h("div",{className:"brand-row",style:{justifyContent:"flex-start",margin:"8px 0"}},link(edit.sourceUrl,"Source"),link(edit.hubspotUrl,"HubSpot")),
        field("Relationship notes","notes","textarea"),
        h("h3",{style:{marginTop:16}},"Previous work"),
        h("div",null,...deals.filter(d=>!/^system test\b/i.test(tidy(d.brand))&&((edit.dealIds||[]).includes(d.id)||isPaid(d))).map(d=>h("div",{key:d.id,className:"brand-row"},h("label",null,h("input",{type:"checkbox",checked:(edit.dealIds||[]).includes(d.id),onChange:e=>set("dealIds",e.target.checked?[...(edit.dealIds||[]),d.id]:(edit.dealIds||[]).filter(x=>x!==d.id))})," ",d.brand," · ",d.commercial?.campaign||d.piece||"Campaign"),(edit.dealIds||[]).includes(d.id)&&button("View deal",()=>onOpenDeal(d))))),
        ...clients.map(c=>h("label",{key:c.id,style:{display:"block"}},h("input",{type:"checkbox",checked:(edit.clientIds||[]).includes(c.id),onChange:e=>set("clientIds",e.target.checked?[...(edit.clientIds||[]),c.id]:(edit.clientIds||[]).filter(x=>x!==c.id))})," ",c.name," (social client)")),
        h("h3",{style:{marginTop:16}},"Touch history"),
        ...[...(edit.touches||[])].sort((a,b)=>b.date.localeCompare(a.date)).map(t=>h("div",{key:t.id,className:"brand-candidate"},h("strong",null,t.date+" · "+t.type),h("p",null,t.summary),link(t.sourceUrl,"Source"))),
        h("div",{style:{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(160px,1fr))",gap:8}},field("Date","touchDate","date",touch.date,v=>setTouch(t=>({...t,date:v}))),select("Channel",touch.type,["Email","Instagram","WhatsApp","Call","Meeting","Note"],v=>setTouch(t=>({...t,type:v}))),field("What happened","touchSummary","textarea",touch.summary,v=>setTouch(t=>({...t,summary:v}))),field("Source link","touchUrl","url",touch.sourceUrl,v=>setTouch(t=>({...t,sourceUrl:v})))),
        button("+ Add touch",addTouch),h("div",{className:"brand-row",style:{marginTop:16}},button(edit.archived?"Restore":"Archive",()=>set("archived",!edit.archived)),button("Save relationship",save,true)))),
      importOpen&&h("div",{className:"brand-overlay"},h("div",{role:"dialog","aria-modal":true,"aria-label":"Import relationship history",className:"brand-review-dialog"},h("h2",null,"Import verified relationship history"),h("p",{className:"brand-hint"},"Paste the prepared JSON. Existing contacts are preserved and duplicates skipped. Import does not send messages."),error&&h("p",{role:"alert",className:"brand-error"},error),h("label",{className:"brand-field"},h("span",null,"JSON records"),h("textarea",{rows:10,value:importText,onChange:e=>setImportText(e.target.value)})),h("div",{className:"brand-row"},button("Cancel",()=>setImportOpen(false)),button("Import records",importNow,true)))));
  }
  root.AllyRelationshipCRM={Component,cleanRecord,applyImport,filterRows,isPaid,draft};
})(typeof window === "undefined" ? globalThis : window);
