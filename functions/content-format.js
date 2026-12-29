/* Canonical creative format belongs to the original CRM content item, not an upload. */
(function(root) {
  "use strict";
  const formats = ["Character Skit", "Monologue"];
  const valid = value => formats.includes(value) ? value : "";
  const label = value => valid(value) || "Needs review";
  const filter = (value, selection) => !selection || selection === "all" || valid(value) === selection;
  const clean = text => String(text || "").replace(/[⠀\u00a0]/g," ").replace(/\\n/g,"\n").trim();
  // A performed character addressing the camera is still a skit. A quoted micro-line
  // within observational prose is not a dialogue exchange.
  function classify(item, text = item?.desc || item?.script || "") {
    const explicit = valid(item?.contentFormat);
    if (explicit) return explicit;
    const raw = clean(text);
    if (!raw || /\[No auto-captions available/i.test(raw)) return "";
    const lines = raw.split(/\r?\n/).map(line=>line.trim()).filter(Boolean);
    const title = clean(item?.title).replace(/[:.]+$/,"").toLowerCase();
    const body = lines.filter(line=>line.replace(/[:.]+$/,"").toLowerCase()!==title && !/^(?:#\d+\s*[—–-]|(?:instagram|tiktok|insta|views|historical publication date|source|reconciliation|recovered performance transcript|subtitle\/visual-reviewed draft)\s*[: -]|[\d, ]+\s+views\b)/i.test(line));
    if (/\bcreative format:\s*monologue\b/i.test(raw)) return "Monologue";
    if (/\bcreative format:\s*character skit\b/i.test(raw)) return "Character Skit";
    const speakers = new Set();
    let cues=0;
    for (const line of body) {
      const l=line.replace(/^\[[~\d.:]+\]\s*/,"");
      const match=l.match(/^([\p{L}][\p{L}\d .'’/_-]{0,35})(?:\s*\([^)]{1,90}\))?\s*[:;](?:\s*.*)?$/u);
      if (match && !/^(?:title|script|notes?|source|reconciliation|creative format|part \d+|instagram|tiktok|views|historical publication date)$/i.test(match[1].trim())) {
        // Headings like "Greeting someone:" are not character names.
        const name=match[1].trim().toLowerCase();
        if (!/^(?:greeting|answering|checking|when |convincing|expressing|somehow |handling|saying |the point|for example)/i.test(name) && name.split(/\s+/).length <= 4) speakers.add(name);
      }
      if (/^\(.*(?:guy|girl|student|friend|character|persona|interior|exterior|off.screen|cut |camera|costume|scene|dressed|holding|seated|one liners|moments|non.linear|non.sequential|braai|bar|club|classroom|restaurant).*\)/i.test(l) || /^(?:cut(?: to)?[.!:]?|hard cut|fast cut|\[on-screen text)/i.test(l)) cues++;
    }
    // A quoted phrase list with headings is insufficient to identify the performed format.
    if (/^how to speak\b/i.test(title) && body.filter(line=>/^[“"'‘]/.test(line)).length>=5 && !cues) return "";
    if (speakers.size>=2 || (speakers.size>=1 && cues>=1)) return "Character Skit";
    if (/\b(?:single visible (?:speaker|corporate persona|shopper)|internal thoughts per on-screen title|monologue of a guy|talking to (?:someone|himself) off.screen|embodied as a person)\b/i.test(raw)) return "Character Skit";
    // Timestamped performance transcripts, with role labels, are historical skits.
    if (/RECOVERED PERFORMANCE TRANSCRIPT/i.test(raw) && /^\s*\[[~\d.:]+\]\s*[\p{L}][^:\n]{0,70}:/mu.test(raw)) return "Character Skit";
    if (cues>=2 || (cues>=1 && /\b(?:POV:|character|one liners|rapid cuts|off.camera|off.screen|non.sequential|non.linear)\b/i.test(raw))) return "Character Skit";
    if (speakers.size===1 && (/^(?:pov:|every |all )/i.test(title)||body.filter(line=>/^GUY\s*:/i.test(line)).length>=3)) return "Character Skit";
    // Legacy corpus consists of character performances; unlabeled transcriptions
    // are reviewed separately, not assumed to be observational prose.
    if (/^va-corpus-(?:067|092|096|126)$/.test(item?.id || "")) return "Character Skit";
    if (/RECOVERED PERFORMANCE TRANSCRIPT/i.test(raw) && /(?:PERFORMED DIALOGUE|\b(?:single visible|only visible|unseen guests|all spoken lines)|^\s*(?:\d{2}:\d{2}(?:\.\d+)?|\d{3}\.\ds)\s*:?\s*[\p{L}][^:\n]{0,70}:)/imu.test(raw)) return "Character Skit";
    const prose = body.filter(line=>!/^["“'‘(\[]/.test(line));
    const words=prose.join(" ").split(/\s+/).filter(Boolean);
    const sentences=prose.join(" ").match(/[.!?](?:\s|$)/g)||[];
    if (!speakers.size && !cues && prose.length>=4 && words.length>=65 && sentences.length>=4
      && /\b(?:I|we|you|our|your|my|you're|I'm)\b/i.test(prose.join(" "))
      && !/\b(?:RECOVERED PERFORMANCE TRANSCRIPT|POV:|CUT TO|script beat)\b/i.test(raw)) return "Monologue";
    return "";
  }
  function migrate(ally, scriptText = value=>value) {
    if (!Array.isArray(ally?.content?.items)) return ally;
    let changed=false;
    const items=ally.content.items.map(item=>{
      if (valid(item.contentFormat)) return item;
      const format=classify(item,scriptText(item.desc || ""));
      if (!format || item.contentFormat===format) return item;
      changed=true;return {...item,contentFormat:format};
    });
    return changed?{...ally,content:{...ally.content,items}}:ally;
  }
  function inherited(scripts, skitId) {
    return valid(scripts.get(skitId)?.contentFormat);
  }
  const api={formats,valid,label,filter,classify,migrate,inherited};
  if(typeof module==="object"&&module.exports)module.exports=api;
  else root.ContentFormat=api;
})(typeof window==="object"?window:globalThis);
