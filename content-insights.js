(function (root) {
  "use strict";

  const dayMs = 86400000;
  // Ordered, conservative categories. A title is stronger evidence than incidental dialogue.
  const topicRules = [
    ["Joburg vs Cape Town", /(?:joburg|johannesburg|jhb|joburgers?).*(?:cape town|capetonians?|cpt)|(?:cape town|capetonians?|cpt).*(?:joburg|johannesburg|jhb|joburgers?)/i],
    ["Safety & policing", /\b(?:saps|police|cops?|crime|criminals?|safe|safety|dangerous|robbery|hijack\w*|home affairs)\b/i],
    ["School & campus", /\b(?:school|matric|assembly|teachers?|classroom|universit\w*|students?|varsity|campus|first years?)\b/i],
    ["Social life", /\b(?:girls taking group photos|group photos|cancel plans|night out|parties|jolling)\b/i],
    ["Dating & relationships", /\b(?:dating|relationship|boyfriends?|girlfriends?|break.?up|f[\w*]* boys|first date|tinder|flirting|hook.?up)\b/i],
    ["Gym & sport", /\b(?:gym\w*|rugby|cricket|pre.?workout|lifting|personal trainers?|running|hiking)\b/i],
    ["Family & friends", /\b(?:moms?|mums?|mothers?|dads?|parents?|famil\w*|friends?|siblings?|wedding)\b/i],
    ["Shopping, food & services", /\b(?:woolies|shopping|restaurants?|banking|internet|delivery|pizza|cashiers?|takealot|dis.?chem|customer service|rentals?)\b/i],
    ["Travel & holidays", /\b(?:flights?|airports?|beaches?|tourists?|holidays?|dezemba|december|vacation)\b/i],
    ["South African culture", /\b(?:south african|afrikaans|slang|boets?|braai|shame|just now|jolling)\b/i],
    ["Cape Town", /\b(?:cape town|capetonians?|stellenbosch|cpt)\b/i],
    ["Joburg", /\b(?:joburg\w*|johannesburg|sandton|jhb)\b/i],
  ];

  const topicFor = (title, script = "") => {
    const titleMatch = topicRules.find(([, pattern]) => pattern.test(title || ""));
    if (titleMatch) return titleMatch[0];
    // Only use the script when its opening setup gives a clear category.
    const setup = (script || "").slice(0, 320);
    return topicRules.find(([, pattern]) => pattern.test(setup))?.[0] || "Other / review";
  };
  const metric = value => typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
  const rate = (action, views) => metric(action) !== null && metric(views) > 0 ? action * 1000 / views : null;
  const asDay = value => {
    if (typeof value === "number") return value;
    if (!value) return NaN;
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return Date.parse(value);
    const timestamp = Date.parse(value);
    return Number.isFinite(timestamp) ? Math.floor((timestamp + 2 * 3600000) / dayMs) * dayMs : NaN;
  };
  const age = (published, captured) => {
    const days = (asDay(captured) - asDay(published)) / dayMs;
    return Number.isFinite(days) && days >= 0 ? days : null;
  };

  function shortcode(url) {
    try {
      const parsed = new URL(url);
      if (parsed.protocol === "https:" && ["www.instagram.com", "instagram.com"].includes(parsed.hostname)) {
        return /^\/reel\/([\w-]+)\/?$/.exec(parsed.pathname)?.[1] || "";
      }
    } catch {}
    return "";
  }

  function rowsByHeader(values, required) {
    const [header = [], ...rows] = values || [];
    if (!required.every(field => header.includes(field))) throw Error("The analytics sheet columns have changed.");
    return rows.map(row => Object.fromEntries(header.map((key, index) => [key, row[index]])));
  }

  function readMetrics(values) {
    return rowsByHeader(values, ["Post ID", "Skit ID", "Views", "Shares", "Published", "Captured", "Instagram reel URL"]).filter(row =>
      row["Post ID"] && shortcode(row["Instagram reel URL"]) === row["Post ID"]
    ).map(row => ({
      id: row["Post ID"], skitId: row["Skit ID"] || "", title: row["Skit title / identifying clue"] || "",
      match: row["Match status"] || "", url: row["Instagram reel URL"], published: row.Published,
      captured: row.Captured, age: age(row.Published, row.Captured), isRepost: /^(?:yes|repost)\b/i.test(row.Repost || ""),
      likes: metric(row.Likes), comments: metric(row.Comments), views: metric(row.Views), shares: metric(row.Shares), saved: metric(row.Saves),
      reach: metric(row["Accounts reached (Meta API)"]), follows: metric(row.Follows), interactions: metric(row.Interactions), avgWatch: metric(row["Average watch time (sec)"]), duration: metric(row["Duration (sec)"]), retention: metric(row["Retention (%)"]), engagementRate: metric(row["Engagement rate (%)"]),
    }));
  }

  function crossPlatformReelLink(url) {
    return /^https:\/\/www\.tiktok\.com\/@theallydamon\/video\/\d+$/.test(url||"") ||
      /^https:\/\/www\.youtube\.com\/shorts\/[\w-]{11}$/.test(url||"") ||
      /^https:\/\/www\.facebook\.com\/reel\/\d+\/?$/.test(url||"") ? url : undefined;
  }

  function readCrossPlatformPosts(values) {
    const required=["Platform","Platform post ID","Post URL","Published","Captured","Skit title","Skit ID","Title evidence","Repost","Content type","Views","Likes","Comments","Shares","Saves","Follows","Reach","Watch time (min)","Average watch time (sec)"];
    return rowsByHeader(values,required).filter(row=>["tiktok","youtube","facebook"].includes(row.Platform)&&row["Platform post ID"]&&crossPlatformReelLink(row["Post URL"])&&row["Content type"]!=="Non-skit").map(row=>{
      const p=row.Platform,id=String(row["Platform post ID"]),url=row["Post URL"];
      if (p==="tiktok"&&(!/^\d+$/.test(id)||url!=="https://www.tiktok.com/@theallydamon/video/"+id)) return null;
      if (p==="youtube"&&(!/^[\w-]{11}$/.test(id)||url!=="https://www.youtube.com/shorts/"+id)) return null;
      // Facebook CSV post IDs and reel permalink IDs are different identifiers. Only import reconciled skits into comedy analytics.
      if (p==="facebook"&&(!/^\d+$/.test(id)||!/^https:\/\/www\.facebook\.com\/reel\/\d+\/?$/.test(url)||!["Skit","Monologue"].includes(row["Content type"])||!row["Skit ID"])) return null;
      return {platform:p,id:p+":"+id,url,published:row.Published,captured:row.Captured,title:row["Skit title"]||"",skitId:row["Skit ID"]||"",titleEvidence:row["Title evidence"]||"Unverified",isRepost:row.Repost==="Yes",repostLabel:row.Repost==="Yes"?"Repost":"Not marked as repost",views:metric(row.Views),likes:metric(row.Likes),comments:metric(row.Comments),shares:metric(row.Shares),saved:metric(row.Saves),follows:metric(row.Follows),reach:metric(row.Reach),watchMinutes:metric(row["Watch time (min)"]),avgWatch:metric(row["Average watch time (sec)"]), duration:metric(row["Duration (sec)"]), engagementRate:metric(row["Engagement rate (%)"]), retention:metric(row["Retention (%)"]), interactions:metric(row.Interactions), age:age(row.Published,row.Captured)};
    }).filter(Boolean);
  }

  const combinedMetrics = ["views", "shares", "comments"];
  const platformNames = {instagram:"Instagram", tiktok:"TikTok", facebook:"Facebook", youtube:"YouTube"};
  function dedupeUploads(rows) {
    const unique = new Map();
    for (const row of rows) {
      if (!platformNames[row.platform] || !row.id) continue;
      const key = row.platform + ":" + row.id;
      if (!unique.has(key) || (Date.parse(row.captured)||0) >= (Date.parse(unique.get(key).captured)||0)) unique.set(key, row);
    }
    return [...unique.values()];
  }
  function summarizeUploads(rows, key) {
    const measured = rows.filter(row=>metric(row[key]) !== null);
    const paired = measured.filter(row=>metric(row.views) !== null && row.views > 0);
    const sum = items=>items.reduce((n,row)=>n+row[key],0);
    const pairedViews = paired.reduce((n,row)=>n+row.views,0);
    return {total:measured.length?sum(measured):null, measured:measured.length, uploads:rows.length,
      rate:pairedViews?sum(paired)*1000/pairedViews:null, paired:paired.length};
  }
  function groupPlatformSkits(rows) {
    const groups = new Map();
    for (const row of dedupeUploads(rows)) {
      const key = row.skitId ? "skit:"+row.skitId : "upload:"+row.platform+":"+row.id;
      if (!groups.has(key)) groups.set(key,[]);
      groups.get(key).push(row);
    }
    return [...groups].map(([id,uploads])=>{
      const lead = uploads.find(row=>row.canonicalTitle)||uploads.find(row=>row.titleVerified)||uploads[0];
      const dates = uploads.map(row=>row.published).filter(value=>Number.isFinite(asDay(value))).sort((a,b)=>asDay(a)-asDay(b));
      const combined = {id,skitId:lead.skitId,title:lead.canonicalTitle||lead.title,topic:lead.topic,
        published:dates[0],uploads,contentFormat:lead.contentFormat||"",unlinked:!lead.skitId};
      for (const key of combinedMetrics) combined[key]=summarizeUploads(uploads,key).total;
      return combined;
    });
  }

  // Capture age, not today's age. Never compare snapshots by publication date alone.
  const ageWindows = [
    ["all","All ages (overview)"],["0-2","0–2 days"],["3-7","3–7 days"],["8-14","8–14 days"],
    ["15-30","15–30 days"],["31-60","31–60 days"],["61-90","61–90 days"],["91-180","91–180 days"],["181-365","181–365 days"],["366-","366+ days"]
  ];
  function inAgeWindow(row, window) {
    if (!window || window==="all") return true;
    const n=age(row.published,row.captured||row.asOf);
    if(n===null)return false;
    const [min,max]=window.split("-");
    return n>=Number(min)&&(!max||n<=Number(max));
  }
  const cohortMetrics = {
    views:["Views",r=>metric(r.views)], reach:["Reach",r=>metric(r.reach)],
    avgWatch:["Average watch time (sec)",r=>metric(r.avgWatch)],
    retention:["Retention (% of duration)",r=>metric(r.retention)??(metric(r.avgWatch)!==null&&metric(r.duration)>0?r.avgWatch/r.duration*100:null)],
    engagementRate:["Reported engagement rate (%)",r=>metric(r.engagementRate)],
    engagementPerView:["Interactions / views (%)",r=>{
      const interaction=metric(r.interactions)??metric(r.total_interactions);
      return interaction!==null&&metric(r.views)>0?interaction/r.views*100:null;
    }],
    likes:["Likes / 1,000 views",r=>rate(r.likes,r.views)],
    comments:["Comments / 1,000 views",r=>rate(r.comments,r.views)],
    shares:["Shares / 1,000 views",r=>rate(r.shares,r.views)],
    saved:["Saves / 1,000 views",r=>rate(r.saved,r.views)],
    follows:["Followers gained / 1,000 views",r=>rate(r.follows,r.views)]
  };
  function formatCohorts(rows, platform, window) {
    const scoped=dedupeUploads(rows.filter(row=>row.platform===platform&&inAgeWindow(row,window)));
    const formats=["Character Skit","Monologue"];
    return {unknown:scoped.filter(row=>!formats.includes(row.contentFormat)).length, cohorts:formats.map(format=>{
      const uploads=scoped.filter(row=>row.contentFormat===format);
      const metrics=Object.fromEntries(Object.entries(cohortMetrics).map(([key,[,read]])=>{
        const values=uploads.map(read).filter(value=>Number.isFinite(value)).sort((a,b)=>a-b);
        const middle=Math.floor(values.length/2);
        return [key,{count:values.length,median:values.length?(values[middle]+values[(values.length-1)>>1])/2:null}];
      }));
      return {format,count:uploads.length,metrics};
    })};
  }

  function readSignals(values) {
    return rowsByHeader(values, ["Skit ID", "Post ID", "Script beat", "Audience signal", "Writing takeaway"])
      .filter(row => row["Skit ID"] && row["Writing takeaway"]);
  }

  function trialCodes(items, jobs) {
    return new Set([
      ...items.flatMap(item => [item.trialUrl, ...(item.trialHistory || []).map(post => post.trialUrl || post.url)]),
      ...jobs.flatMap(job => [job.trialUrl, job.priorPublication?.url, job.archivedTrialTest?.url]),
    ].map(shortcode).filter(Boolean));
  }

  function trialComparisons(items, jobs, posts) {
    const byOriginal = new Map(items.map(item => [item.originalMediaId, item]));
    for (const job of jobs) {
      const entry = byOriginal.get(job.originalMediaId) || {};
      byOriginal.set(job.originalMediaId, {
        ...entry, ...job, skitId: job.skitId || entry.skitId,
        trialMetrics: job.trialMetrics || entry.trialMetrics,
        originalMetrics: job.originalMetrics || entry.originalMetrics,
      });
    }
    const originalByCode = new Map(posts.map(post => [post.id, post]));
    return Array.from(byOriginal.values()).filter(item => item.status === "posted" || item.trialUrl).map(item => {
      const original = item.originalMetrics;
      const fromSheet = originalByCode.get(shortcode(item.originalUrl));
      const originalAge = age(item.originalPublishedAt, original?.asOf);
      const trialAge = age(item.postedAt, item.trialMetrics?.asOf);
      const comparable = originalAge !== null && originalAge === trialAge && Boolean(original && item.trialMetrics);
      const useSheet = fromSheet?.views != null && (!original || asDay(fromSheet.captured) > asDay(original.asOf));
      return {
        id: item.id, skitId: item.skitId || (/^Matched(?: \(cover\))?$/i.test(fromSheet?.match||"")?fromSheet.skitId:undefined), title: item.title, originalUrl: item.originalUrl,
        postedAt: item.postedAt, trialUrl: item.trialUrl, trial: item.trialMetrics, trialAge, comparable,
        original: comparable || !useSheet ? original : { ...fromSheet, asOf: fromSheet.captured },
        originalAge: comparable || !useSheet ? originalAge : fromSheet.age,
      };
    });
  }

  function groupedRates(posts, action, group) {
    const perSkit = new Map();
    for (const row of posts) {
      if (!group(row) || !row.skitId || row.isRepost || rate(row[action], row.views) === null) continue;
      const previous = perSkit.get(row.skitId);
      if (!previous || asDay(row.published) < asDay(previous.published)) perSkit.set(row.skitId, row);
    }
    const grouped = new Map();
    for (const row of perSkit.values()) {
      const label = group(row);
      if (!grouped.has(label)) grouped.set(label, []);
      grouped.get(label).push(rate(row[action], row.views));
    }
    return Array.from(grouped, ([label, scores]) => {
      scores.sort((a, b) => a - b);
      const middle = Math.floor(scores.length / 2);
      const median = scores.length % 2 ? scores[middle] : (scores[middle - 1] + scores[middle]) / 2;
      return { label, median, count: scores.length };
    });
  }

  const api = { age, asDay, rate, shortcode, topicFor, ageWindows, inAgeWindow, cohortMetrics, formatCohorts, readMetrics, crossPlatformReelLink, readCrossPlatformPosts, combinedMetrics, platformNames, dedupeUploads, summarizeUploads, groupPlatformSkits, readSignals, trialCodes, trialComparisons, groupedRates };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.ContentInsights = api;
})(typeof window === "object" ? window : globalThis);
