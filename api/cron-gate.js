export const config = {
  runtime: "edge"
};

const GH_OWNER = "ArshamA11";
const GH_REPO = "fantasy-addicts-app";
const GH_BRANCH = "main";
const GH_WORKFLOW = "live_update.yml";

const FPL_HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  "Accept": "application/json, text/plain, */*",
  "Accept-Language": "en-US,en;q=0.9",
  "Referer": "https://fantasy.premierleague.com/",
  "Origin": "https://fantasy.premierleague.com"
};

const ESPN_HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) FantasyAddictsGate/3.0",
  "Accept": "application/json"
};

const TEAM_ALIASES = {
  manutd: "manchesterunited",
  manchesterutd: "manchesterunited",
  mancity: "manchestercity",
  spurs: "tottenhamhotspur",
  tottenham: "tottenhamhotspur",
  wolves: "wolverhamptonwanderers",
  wolverhampton: "wolverhamptonwanderers",
  nottmforest: "nottinghamforest",
  nottm: "nottinghamforest",
  newcastle: "newcastleunited",
  westham: "westhamunited",
  brighton: "brightonandhovealbion",
  brightonhovealbion: "brightonandhovealbion",
  brightonandhove: "brightonandhovealbion",
  leeds: "leedsunited",
  ipswich: "ipswichtown",
  leicester: "leicestercity",
  sheffieldutd: "sheffieldunited",
  sheffutd: "sheffieldunited",
  luton: "lutontown",
  hull: "hullcity",
  coventry: "coventrycity",
  westbrom: "westbromwichalbion",
  boro: "middlesbrough",
  bournemouth: "bournemouth",
  sunderland: "sunderland",
  burnley: "burnley",
  crystalpalace: "crystalpalace",
  astonvilla: "astonvilla"
};

function normTeam(name) {
  let s = String(name || "").toLowerCase().trim().replace(/&/g, "and");
  s = s.replace(/[^a-z0-9]+/g, "");
  s = s.replace(/^(afc|fc)/, "").replace(/(afc|fc)$/, "");
  return TEAM_ALIASES[s] || s;
}

function makeMatchKey(hName, aName) {
  return `${normTeam(hName)}|${normTeam(aName)}`;
}

function jsonRes(obj, status = 200) {
  return new Response(JSON.stringify(obj, null, 2), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store, no-cache, must-revalidate"
    }
  });
}

function getTehranParts(nowMs) {
  const ir = new Date(nowMs + 210 * 60 * 1000);
  const y = ir.getUTCFullYear();
  const m = String(ir.getUTCMonth() + 1).padStart(2, "0");
  const d = String(ir.getUTCDate()).padStart(2, "0");
  const hh = ir.getUTCHours();
  const mm = ir.getUTCMinutes();
  return {
    ymd: `${y}-${m}-${d}`,
    hh,
    mm,
    minsOfDay: hh * 60 + mm,
    label: `${y}/${m}/${d} ${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")} IRST`
  };
}

function getUtcParts(nowMs) {
  const u = new Date(nowMs);
  const y = u.getUTCFullYear();
  const m = String(u.getUTCMonth() + 1).padStart(2, "0");
  const d = String(u.getUTCDate()).padStart(2, "0");
  const hh = u.getUTCHours();
  const mm = u.getUTCMinutes();
  return { ymd: `${y}-${m}-${d}`, hh, mm, minsOfDay: hh * 60 + mm };
}

function parseMs(iso) {
  if (!iso) return 0;
  const t = Date.parse(String(iso));
  return Number.isFinite(t) ? t : 0;
}

function isFixtureDoneEff(fx, nowMs) {
  if (fx.finished || fx.finished_provisional) return true;
  if (!fx.started) return false;
  const koMs = parseMs(fx.kickoff_time);
  const mins = Number(fx.minutes || 0);
  if (koMs > 0 && (nowMs - koMs) / 60000 >= 130) return true;
  if (mins >= 90 && koMs > 0 && (nowMs - koMs) / 60000 >= 115) return true;
  return false;
}

async function fetchJsonSafe(url, headers = {}, timeoutMs = 8000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(url, { headers, signal: ctrl.signal, cache: "no-store" });
    if (!r.ok) return { ok: false, status: r.status, data: null };
    const data = await r.json();
    return { ok: true, status: r.status, data };
  } catch (e) {
    return { ok: false, status: 0, data: null, error: String((e && e.message) || e) };
  } finally {
    clearTimeout(timer);
  }
}

async function fetchLiveStatusFromGithub(ghToken) {
  const url = `https://api.github.com/repos/${GH_OWNER}/${GH_REPO}/contents/public/data/_live_status.json?ref=${GH_BRANCH}`;
  const res = await fetchJsonSafe(url, {
    "Accept": "application/vnd.github.raw+json",
    "Authorization": `Bearer ${ghToken}`,
    "Cache-Control": "no-cache",
    "User-Agent": "FantasyAddictsGate/3.2"
  }, 7000);
  if (res.ok && res.data && typeof res.data === "object") {
    return { state: res.data, source: "github", status: res.status };
  }
  const fb = await fetchJsonSafe(`https://fantasy-addicts-app.arshama11.workers.dev/data/_live_status.json?t=${Date.now()}`, {}, 5000);
  return {
    state: (fb.ok && fb.data && typeof fb.data === "object") ? fb.data : {},
    source: fb.ok ? "cloudflare_fallback" : "empty",
    status: res.status
  };
}

async function fetchEspnPlScoreboard(nowMs) {
  const d1 = new Date(nowMs - 24 * 3600 * 1000).toISOString().slice(0, 10).replace(/-/g, "");
  const d2 = new Date(nowMs + 24 * 3600 * 1000).toISOString().slice(0, 10).replace(/-/g, "");
  const url = `https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/scoreboard?dates=${d1}-${d2}`;
  const res = await fetchJsonSafe(url, ESPN_HEADERS, 8000);
  if (!res.ok || !res.data || !Array.isArray(res.data.events)) {
    return { ok: false, status: res.status, events: [] };
  }
  const parsed = [];
  for (const ev of res.data.events) {
    const comp = (Array.isArray(ev.competitions) && ev.competitions[0]) || {};
    const comps = Array.isArray(comp.competitors) ? comp.competitors : [];
    const home = comps.find(c => c.homeAway === "home") || comps[0] || {};
    const away = comps.find(c => c.homeAway === "away") || comps[1] || {};
    const hTeam = home.team || {};
    const aTeam = away.team || {};
    const hName = String(hTeam.displayName || hTeam.shortDisplayName || hTeam.name || "");
    const aName = String(aTeam.displayName || aTeam.shortDisplayName || aTeam.name || "");
    const stType = (ev.status && ev.status.type) || {};
    const stName = String(stType.name || "");
    const stState = String(stType.state || "").toLowerCase();
    const koMs = parseMs(ev.date);
    const isLive = stState === "in" || stName === "STATUS_IN_PROGRESS" || stName === "STATUS_HALFTIME" || stName === "STATUS_FIRST_HALF" || stName === "STATUS_SECOND_HALF";
    const isFinal = stState === "post" || stName === "STATUS_FINAL" || stName === "STATUS_FULL_TIME" || Boolean(stType.completed);
    parsed.push({
      id: String(ev.id || ""),
      hName,
      aName,
      matchKey: makeMatchKey(hName, aName),
      koIso: String(ev.date || ""),
      koMs,
      koIrYmd: koMs > 0 ? getTehranParts(koMs).ymd : "",
      minsToKo: koMs > 0 ? (koMs - nowMs) / 60000 : 99999,
      hs: Number(home.score || 0),
      as: Number(away.score || 0),
      isLive,
      isFinal,
      stName,
      shortName: String(ev.shortName || `${hName} vs ${aName}`)
    });
  }
  return { ok: true, status: res.status, events: parsed };
}

async function checkEspnRostersReady(espnEventId) {
  if (!espnEventId) return false;
  const url = `https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/summary?event=${encodeURIComponent(String(espnEventId))}`;
  const res = await fetchJsonSafe(url, ESPN_HEADERS, 6000);
  if (!res.ok || !res.data || !Array.isArray(res.data.rosters) || res.data.rosters.length < 2) {
    return false;
  }
  let sidesReady = 0;
  for (const ros of res.data.rosters.slice(0, 2)) {
    const entries = Array.isArray(ros.roster) ? ros.roster : [];
    const starters = entries.filter(p => p && p.starter === true);
    if (starters.length >= 11) sidesReady++;
  }
  return sidesReady >= 2;
}

function isMatchLineupAlreadySent(chState, fid, matchKey, koMs, nowMs) {
  const sentSet = new Set((chState.lineups_sent || []).map(String));
  if (fid && sentSet.has(String(fid))) return true;
  if (matchKey && sentSet.has(`mk:${matchKey}`)) return true;
  const luMsgs = (chState.lineup_msgs && typeof chState.lineup_msgs === "object") ? chState.lineup_msgs : {};
  for (const [k, rec] of Object.entries(luMsgs)) {
    if (!rec || typeof rec !== "object") continue;
    if (fid && String(k) === String(fid)) return true;
    const recMk = String(rec.match_key || "");
    if (matchKey && recMk && recMk === matchKey) {
      const recKoMs = parseMs(rec.ko_utc);
      const recTsMs = Number(rec.ts || 0) * 1000;
      if (recKoMs > 0 && koMs > 0 && Math.abs(recKoMs - koMs) <= 24 * 3600 * 1000) return true;
      if (recTsMs > 0 && Math.abs(nowMs - recTsMs) <= 18 * 3600 * 1000) return true;
    }
  }
  return false;
}

function findLineupRecForMatch(chState, fid, matchKey, koMs, nowMs) {
  const luMsgs = (chState.lineup_msgs && typeof chState.lineup_msgs === "object") ? chState.lineup_msgs : {};
  if (fid && luMsgs[String(fid)]) return luMsgs[String(fid)];
  for (const rec of Object.values(luMsgs)) {
    if (!rec || typeof rec !== "object") continue;
    if (matchKey && String(rec.match_key || "") === matchKey) {
      const recKoMs = parseMs(rec.ko_utc);
      const recTsMs = Number(rec.ts || 0) * 1000;
      if ((recKoMs > 0 && koMs > 0 && Math.abs(recKoMs - koMs) <= 24 * 3600 * 1000) || (recTsMs > 0 && Math.abs(nowMs - recTsMs) <= 18 * 3600 * 1000)) {
        return rec;
      }
    }
  }
  return null;
}

async function getLatestWorkflowRun(ghToken) {
  const url = `https://api.github.com/repos/${GH_OWNER}/${GH_REPO}/actions/workflows/${GH_WORKFLOW}/runs?per_page=1`;
  const res = await fetchJsonSafe(url, {
    "Accept": "application/vnd.github+json",
    "Authorization": `Bearer ${ghToken}`,
    "User-Agent": "FantasyAddictsGate/3.0"
  }, 7000);
  if (!res.ok || !res.data || !Array.isArray(res.data.workflow_runs) || !res.data.workflow_runs.length) {
    return null;
  }
  const r = res.data.workflow_runs[0];
  return {
    id: r.id,
    status: String(r.status || ""),
    conclusion: String(r.conclusion || ""),
    createdMs: parseMs(r.created_at),
    updatedMs: parseMs(r.updated_at)
  };
}

async function cancelWorkflowRun(ghToken, runId) {
  const url = `https://api.github.com/repos/${GH_OWNER}/${GH_REPO}/actions/runs/${runId}/cancel`;
  try {
    const r = await fetch(url, {
      method: "POST",
      headers: {
        "Accept": "application/vnd.github+json",
        "Authorization": `Bearer ${ghToken}`,
        "User-Agent": "FantasyAddictsGate/3.1"
      }
    });
    return { ok: r.status === 202 || r.ok, status: r.status };
  } catch (e) {
    return { ok: false, status: 0, error: String((e && e.message) || e) };
  }
}

async function dispatchWorkflowOnce(ghToken) {
  const url = `https://api.github.com/repos/${GH_OWNER}/${GH_REPO}/actions/workflows/${GH_WORKFLOW}/dispatches`;
  const r = await fetch(url, {
    method: "POST",
    headers: {
      "Accept": "application/vnd.github+json",
      "Authorization": `Bearer ${ghToken}`,
      "User-Agent": "FantasyAddictsGate/3.0",
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      ref: GH_BRANCH,
      inputs: {
        gw: "0",
        force_refresh: false,
        finalize: false,
        watch_minutes: "0",
        smart_mode: true
      }
    })
  });
  return {
    ok: r.status === 204 || r.ok,
    status: r.status,
    text: r.status === 204 ? "dispatched" : (await r.text()).slice(0, 220)
  };
}

export default async function handler(req) {
  const t0 = Date.now();
  const u = new URL(req.url);
  const dry = u.searchParams.get("dry") === "1";

  const authHeader = String(req.headers.get("authorization") || "").trim();
  const headerToken = authHeader.toLowerCase().startsWith("bearer ") ? authHeader.slice(7).trim() : "";
  const ghToken = headerToken || String(process.env.GITHUB_PAT || "").trim();

  if (!ghToken) {
    return jsonRes({ ok: false, error: "Missing Authorization: Bearer <GITHUB_PAT> header (or GITHUB_PAT env var)." }, 401);
  }

  const nowMs = Date.now();
  const ir = getTehranParts(nowMs);
  const utc = getUtcParts(nowMs);

  const [bootRes, stateInfo] = await Promise.all([
    fetchJsonSafe("https://fantasy.premierleague.com/api/bootstrap-static/", FPL_HEADERS, 8000),
    fetchLiveStatusFromGithub(ghToken)
  ]);

  const state = stateInfo.state || {};
  const chState = (state.channel_state && typeof state.channel_state === "object") ? state.channel_state : {};
  const lastRunMs = parseMs(state.last_run_utc);
  const elapsedMin = lastRunMs > 0 ? (nowMs - lastRunMs) / 60000 : 9999;

  let fplOk = Boolean(bootRes.ok && bootRes.data && Array.isArray(bootRes.data.events));
  let fplFxStatus = 0;
  let gw = Number(state.last_gw || 0);
  let liveCount = 0;
  let waitingBonusCount = Number(state.waiting_bonus_count || 0);
  let nextKoMins = null;
  let dataSource = "fpl";
  let espnStatus = 0;
  let fixturesCount = 0;
  let unsentLineupsDiag = [];
  let espnLineupsReady = false;

  const reasons = [];
  let minCooldownSec = 90;
  let liveUrgent = false;

  if (fplOk) {
    const boot = bootRes.data;
    const events = Array.isArray(boot.events) ? boot.events : [];
    const elements = Array.isArray(boot.elements) ? boot.elements : [];
    const teamsById = {};
    for (const tm of (boot.teams || [])) {
      teamsById[Number(tm.id)] = String(tm.name || tm.short_name || "");
    }
    const curr = events.find(e => e.is_current) || null;
    const nextEv = events.find(e => e.is_next) || null;
    gw = curr ? Number(curr.id || 0) : gw;
    const nextGw = nextEv ? Number(nextEv.id || 0) : (gw > 0 && gw < 38 ? gw + 1 : 0);

    const gwFinishedOfficial = Boolean(curr && curr.finished && curr.data_checked);
    const nextDlMs = parseMs(nextEv && nextEv.deadline_time);
    const needNextFx = nextGw > 0 && nextGw !== gw && (gwFinishedOfficial || (nextDlMs > 0 && (nextDlMs - nowMs) <= 48 * 3600 * 1000));

    const fxPromises = gw > 0
      ? [fetchJsonSafe(`https://fantasy.premierleague.com/api/fixtures/?event=${gw}`, FPL_HEADERS, 8000)]
      : [];
    if (needNextFx) {
      fxPromises.push(fetchJsonSafe(`https://fantasy.premierleague.com/api/fixtures/?event=${nextGw}`, FPL_HEADERS, 8000));
    }
    const fxResults = await Promise.all(fxPromises);
    fplFxStatus = fxResults[0] ? fxResults[0].status : 0;

    if (!fxResults[0] || !fxResults[0].ok || !Array.isArray(fxResults[0].data)) {
      fplOk = false;
    } else {
      const fixtures = fxResults[0].data;
      const nextFixtures = (fxResults[1] && fxResults[1].ok && Array.isArray(fxResults[1].data)) ? fxResults[1].data : [];
      fixturesCount = fixtures.length;

      const allFx = [];
      const seenFids = new Set();
      for (const f of [...fixtures, ...nextFixtures]) {
        const fid = String(f.id || "");
        if (fid && !seenFids.has(fid)) {
          seenFids.add(fid);
          allFx.push(f);
        }
      }

      let provDoneCount = 0;
      let officialDoneCount = 0;
      waitingBonusCount = 0;
      for (const fx of fixtures) {
        const st = Boolean(fx.started);
        const fp = Boolean(fx.finished_provisional) || isFixtureDoneEff(fx, nowMs);
        const fn = Boolean(fx.finished);
        if (st && !fp && !fn) liveCount++;
        if (fp || fn) provDoneCount++;
        if (fn) officialDoneCount++;
        if (fp && !fn) waitingBonusCount++;
        const koMs = parseMs(fx.kickoff_time);
        if (!st && !fp && !fn && koMs > nowMs) {
          const m = Math.round((koMs - nowMs) / 60000);
          if (nextKoMins === null || m < nextKoMins) nextKoMins = m;
        }
      }

      const sameGw = Number(state.last_gw || 0) === gw;
      const prevLive = sameGw ? Number(state.last_live_count || 0) : 0;
      const prevProv = sameGw ? Number(state.last_provisional_count || 0) : 0;
      const prevOff = sameGw ? Number(state.last_finished_count || 0) : 0;
      const prevFxSnap = (sameGw && state.snapshot && state.snapshot.fx) ? state.snapshot.fx : {};

      // A. OFFICIAL PRICE CHANGES
      const prevPrices = (chState.price_map && typeof chState.price_map === "object") ? chState.price_map : {};
      if (Object.keys(prevPrices).length > 0) {
        let priceChangedCount = 0;
        for (const el of elements) {
          const curC = Number(el.now_cost || 0);
          const oldC = Number(prevPrices[String(el.id)] || 0);
          if (oldC > 0 && curC > 0 && curC !== oldC) priceChangedCount++;
        }
        if (priceChangedCount > 0) {
          reasons.push(`official_price_changes(${priceChangedCount})`);
          minCooldownSec = 180;
        }
      } else if (elements.length > 0) {
        reasons.push("seed_price_map");
        minCooldownSec = 300;
      }

      // B. PRICE CHANGE PREDICTIONS (Exact 00:00 IRST = 20:30 UTC -> dispatch 2m early at 20:28 UTC)
      if (chState.price_pred_date !== utc.ymd && utc.minsOfDay >= (20 * 60 + 28) && utc.minsOfDay <= (22 * 60 + 30)) {
        reasons.push(`price_predictions_${utc.ymd}`);
        minCooldownSec = 75;
      }

      // C. DAILY MATCHDAY FIXTURES (Exact 10:00 IRST -> dispatch 2m early at 09:58 IRST, ONLY if today has PL matches!)
      if (chState.daily_fixtures_date !== ir.ymd && ir.minsOfDay >= (9 * 60 + 58) && ir.minsOfDay <= (23 * 60 + 30)) {
        const todaysMatches = allFx.filter(fx => {
          const koMs = parseMs(fx.kickoff_time);
          return koMs > 0 && getTehranParts(koMs).ymd === ir.ymd;
        });
        const hasUpcomingToday = todaysMatches.some(fx => parseMs(fx.kickoff_time) > nowMs);
        if (todaysMatches.length > 0 && (hasUpcomingToday || ir.minsOfDay <= (11 * 60 + 30))) {
          reasons.push(`daily_fixtures_${ir.ymd}(${todaysMatches.length}m)`);
          minCooldownSec = 75;
        }
      }

      // D. 48h WINDOW OPEN, 2h DEADLINE REMINDER, EXACT DEADLINE CLOSE & DEADLINE+10m GOLDEN CUP CHIPS!
      const openedSet = new Set((chState.window_opened_gws || []).map(Number));
      const remSet = new Set((chState.deadline_reminder_gws || []).map(Number));
      const closedSet = new Set((chState.window_closed_gws || []).map(Number));
      const gcSentSet = new Set((chState.gc_chips_sent_gws || []).map(Number));
      const deadlineAppliedGw = Number(state.deadline_applied_gw || 0);
      const preLeadMs = 2 * 60 * 1000;
      for (const ev of events) {
        const egw = Number(ev.id || 0);
        const dlMs = parseMs(ev.deadline_time);
        if (egw < 1 || dlMs <= 0) continue;
        const openMs = dlMs - 48 * 3600 * 1000;
        const remMs = dlMs - 2 * 3600 * 1000;
        const applyMs = dlMs + 60 * 1000;
        const gcPostMs = dlMs + 10 * 60 * 1000;
        if (nowMs >= (openMs - preLeadMs) && nowMs < dlMs && !openedSet.has(egw)) {
          reasons.push(`window_open_gw${egw}`);
          minCooldownSec = 75;
        }
        if (nowMs >= (remMs - preLeadMs) && nowMs < (dlMs - 30 * 60 * 1000) && !remSet.has(egw)) {
          reasons.push(`deadline_reminder_2h_gw${egw}`);
          minCooldownSec = 75;
        }
        if (nowMs >= (dlMs - preLeadMs) && (nowMs - dlMs) <= 6 * 3600 * 1000 && !closedSet.has(egw)) {
          reasons.push(`window_close_gw${egw}`);
          minCooldownSec = 75;
        }
        if (nowMs >= applyMs && (nowMs - dlMs) <= 6 * 3600 * 1000 && deadlineAppliedGw < egw) {
          reasons.push(`deadline_apply_bot_submissions_gw${egw}`);
          minCooldownSec = 75;
        }
        if (nowMs >= (gcPostMs - preLeadMs) && (nowMs - gcPostMs) <= 6 * 3600 * 1000 && !gcSentSet.has(egw)) {
          reasons.push(`goldencup_chips_gw${egw}`);
          // Fast exact hit around +10m; if waiting for late bot sync after +25m, poll every 30m (bot_sync posts immediately on arrival!)
          if (nowMs <= (dlMs + 14 * 60 * 1000)) {
            minCooldownSec = Math.min(minCooldownSec, 75);
          } else if (nowMs <= (dlMs + 25 * 60 * 1000)) {
            minCooldownSec = Math.max(minCooldownSec, 300);
          } else {
            minCooldownSec = Math.max(minCooldownSec, 1800);
          }
        }
      }

      // E. GW OPEN, GW CLOSE & AUTOMATIC END-OF-GW FINALIZE (with previous-GW catch-up!)
      const currDlMs = parseMs(curr && curr.deadline_time);
      const finalizedGw = Number(state.gw_finalized_gw || 0);
      const lastFinAttemptMs = parseMs(state.last_finalize_attempt_utc);
      const finRetryOk = lastFinAttemptMs <= 0 || (nowMs - lastFinAttemptMs) >= 10 * 60 * 1000;
      const prevEv = gw > 1 ? (events.find(e => Number(e.id || 0) === (gw - 1)) || null) : null;
      const prevFinishedOfficial = Boolean(prevEv && prevEv.finished && prevEv.data_checked);

      if (!gwFinishedOfficial && prevFinishedOfficial && finalizedGw < (gw - 1) && finRetryOk) {
        reasons.push(`gw${gw - 1}_catchup_auto_finalize`);
        minCooldownSec = 90;
      }
      if (!gwFinishedOfficial && Number(state.deadline_synced_gw || 0) !== gw && (currDlMs <= 0 || nowMs >= currDlMs)) {
        reasons.push(`gw${gw}_opened`);
      }
      if (gwFinishedOfficial && Number(state.gw_closed_synced_gw || 0) !== gw) {
        reasons.push(`gw${gw}_closed_official`);
      } else if (gwFinishedOfficial && finalizedGw < gw && finRetryOk) {
        reasons.push(`gw${gw}_auto_finalize`);
        minCooldownSec = 90;
      }

      // F. OFFICIAL LINEUPS (Per-match tracking! 78m pre-KO to 25m post-KO; retry every 3.5m until sent)
      let needLineup = false;
      let needLineupEdit = false;
      for (const fx of allFx) {
        const fid = String(fx.id || "");
        if (!fid || fx.finished || fx.finished_provisional) continue;
        const koMs = parseMs(fx.kickoff_time);
        if (koMs <= 0) continue;
        const minsToKo = (koMs - nowMs) / 60000;
        const hNm = teamsById[Number(fx.team_h)] || "";
        const aNm = teamsById[Number(fx.team_a)] || "";
        const mk = makeMatchKey(hNm, aNm);
        const alreadySent = isMatchLineupAlreadySent(chState, fid, mk, koMs, nowMs);
        if (!alreadySent && minsToKo <= 78 && minsToKo >= -25) {
          needLineup = true;
          unsentLineupsDiag.push(`${hNm} vs ${aNm} (${Math.round(minsToKo)}m)`);
        } else if (!fx.started && alreadySent && minsToKo <= 35 && minsToKo >= 8) {
          const rec = findLineupRecForMatch(chState, fid, mk, koMs, nowMs);
          if (rec && Number(rec.edits_done || 0) < 2 && (rec.has_formation === false || minsToKo <= 25)) {
            needLineupEdit = true;
          }
        }
      }
      if (needLineup) {
        reasons.push(`official_lineups_check(${unsentLineupsDiag.length})`);
        minCooldownSec = Math.max(minCooldownSec, 200);
      } else if (needLineupEdit) {
        reasons.push("lineup_formation_check");
        minCooldownSec = Math.max(minCooldownSec, 540);
      }

      // G. LIVE MATCH INSTANT EVENTS & 6-MIN HEARTBEAT
      let instantLiveEvent = false;
      for (const fx of fixtures) {
        const fid = String(fx.id || "");
        const pf = prevFxSnap[fid];
        const hs = fx.team_h_score == null ? 0 : Number(fx.team_h_score);
        const as_ = fx.team_a_score == null ? 0 : Number(fx.team_a_score);
        const st = Boolean(fx.started);
        const fp = Boolean(fx.finished_provisional) || isFixtureDoneEff(fx, nowMs);
        const fn = Boolean(fx.finished);
        if (pf) {
          if (st && !pf.st) { reasons.push(`kickoff_fx${fid}`); instantLiveEvent = true; }
          if (st && (hs !== Number(pf.hs || 0) || as_ !== Number(pf.as || 0))) { reasons.push(`goal_fx${fid}_${hs}-${as_}`); instantLiveEvent = true; }
          if (fp && !pf.fp) { reasons.push(`fulltime_fx${fid}`); instantLiveEvent = true; }
          if (fn && !pf.fn) { reasons.push(`official_bonus_fx${fid}`); instantLiveEvent = true; }
        } else if (st && !fn) {
          reasons.push(`live_unsynced_fx${fid}`);
          instantLiveEvent = true;
        }
      }

      if (liveCount === 0 && (prevLive > 0 || provDoneCount > prevProv)) {
        reasons.push("post_block_final_wrap");
        instantLiveEvent = true;
      }
      if (officialDoneCount > prevOff) {
        reasons.push("official_bonus_landed");
        instantLiveEvent = true;
      }
      // In-match Goal/DefCon/Kickoff/Half-Time Telegram channel alerts are disabled; live website updates stay active above.
      if (liveCount > 0 && !instantLiveEvent && elapsedMin >= 4.5) {
        reasons.push(`live_heartbeat_5m(${liveCount}live)`);
        liveUrgent = true;
      }
      if (instantLiveEvent) {
        liveUrgent = true;
        minCooldownSec = 60;
      }
    }
  }

  // ============================================================================
  // FALLBACK ENGINE: FPL blocked (403) or post-deadline updating (503) -> ESPN!
  // Uses EXACT per-match `match_key` matching (NEVER broken 4-hour counter!)
  // AND checks ESPN /summary directly on Vercel Edge for zero-delay lineups!
  // ============================================================================
  if (!fplOk) {
    dataSource = "espn_fallback";
    const espn = await fetchEspnPlScoreboard(nowMs);
    espnStatus = espn.status;
    const evs = espn.events || [];
    fixturesCount = evs.length;

    const liveEvs = evs.filter(e => e.isLive);
    liveCount = liveEvs.length;
    const imminentEvs = evs.filter(e => !e.isFinal && e.minsToKo <= 85 && e.minsToKo >= -25);
    const recentFinalEvs = evs.filter(e => e.isFinal && e.koMs > 0 && (nowMs - e.koMs) <= 230 * 60 * 1000);
    const todaysEvs = evs.filter(e => e.koIrYmd === ir.ymd);

    for (const e of evs) {
      if (!e.isLive && !e.isFinal && e.minsToKo > 0) {
        const m = Math.round(e.minsToKo);
        if (nextKoMins === null || m < nextKoMins) nextKoMins = m;
      }
    }

    // 1. Live matches on ESPN -> instant goal/kickoff check OR 6-min heartbeat!
    let instantEspn = false;
    if (liveEvs.length > 0) {
      const espnLiveGoals = liveEvs.reduce((acc, e) => acc + e.hs + e.as, 0);
      const prevFxObj = (state.snapshot && state.snapshot.fx) ? state.snapshot.fx : {};
      const stateLiveFxs = Object.values(prevFxObj).filter(f => f && f.st && !f.fp && !f.fn);
      const stateLiveGoals = stateLiveFxs.reduce((acc, f) => acc + Number(f.hs || 0) + Number(f.as || 0), 0);

      if (liveEvs.length !== Number(state.last_live_count || 0)) {
        reasons.push(`espn_live_count_change(${state.last_live_count || 0}->${liveEvs.length})`);
        instantEspn = true;
      } else if (espnLiveGoals !== stateLiveGoals) {
        reasons.push(`espn_goal_detected(goals:${stateLiveGoals}->${espnLiveGoals})`);
        instantEspn = true;
      } else if (elapsedMin >= 4.5) {
        reasons.push(`espn_live_heartbeat_5m(${liveEvs.length}live)`);
        liveUrgent = true;
      }
      if (instantEspn) {
        liveUrgent = true;
        minCooldownSec = 60;
      }
    } else if (Number(state.last_live_count || 0) > 0) {
      reasons.push("espn_match_finished_wrap");
      minCooldownSec = 75;
    }

    // 2. Per-match Official Lineups check (EXACT match_key tracking + live ESPN /summary probe!)
    if (imminentEvs.length > 0) {
      const unsentEvs = [];
      let needEdit = false;
      for (const ev of imminentEvs) {
        const sent = isMatchLineupAlreadySent(chState, `espn_${ev.id}`, ev.matchKey, ev.koMs, nowMs);
        if (!sent) {
          unsentEvs.push(ev);
          unsentLineupsDiag.push(`${ev.shortName} (${Math.round(ev.minsToKo)}m)`);
        } else if (!ev.isLive && ev.minsToKo <= 35 && ev.minsToKo >= 8) {
          const rec = findLineupRecForMatch(chState, `espn_${ev.id}`, ev.matchKey, ev.koMs, nowMs);
          if (rec && Number(rec.edits_done || 0) < 2 && (rec.has_formation === false || ev.minsToKo <= 25)) {
            needEdit = true;
          }
        }
      }

      if (unsentEvs.length > 0) {
        // Probe ESPN /summary for up to 4 unsent imminent matches in parallel (free on Vercel Edge!)
        const probeRes = await Promise.all(unsentEvs.slice(0, 4).map(e => checkEspnRostersReady(e.id)));
        espnLineupsReady = probeRes.some(Boolean);
        const insideOfficial76 = unsentEvs.some(e => e.minsToKo <= 76 && e.minsToKo >= -25);
        if (espnLineupsReady) {
          // Confirmed published! Dispatch IMMEDIATELY (60s cooldown)!
          reasons.push(`espn_lineups_READY(${unsentEvs.length})`);
          minCooldownSec = 60;
        } else if (insideOfficial76 && !instantEspn) {
          // Official PL 75m release window -> poll GitHub every 3.5m so Fixed PulseLive (Tier 1) catches them on time!
          reasons.push(`espn_lineups_poll_pl(${unsentEvs.length})`);
          minCooldownSec = Math.max(minCooldownSec, 200);
        }
      } else if (needEdit && !instantEspn) {
        reasons.push("espn_lineup_formation_check");
        minCooldownSec = Math.max(minCooldownSec, 540);
      }
    }

    // 3. Post-match bonus check
    if (recentFinalEvs.length > 0 && waitingBonusCount > 0 && elapsedMin >= 15.0) {
      reasons.push(`espn_postmatch_bonus(${waitingBonusCount}wait)`);
      minCooldownSec = Math.max(minCooldownSec, 600);
    }

    // 4. Daily Matchday Schedule at EXACT 10:00 AM Tehran (2m pre-dispatch at 09:58 IRST!)
    if (chState.daily_fixtures_date !== ir.ymd && ir.minsOfDay >= (9 * 60 + 58) && ir.minsOfDay <= (23 * 60 + 30)) {
      const hasUpcomingToday = todaysEvs.some(e => !e.isFinal && e.minsToKo > 0);
      if (todaysEvs.length > 0 && (hasUpcomingToday || ir.minsOfDay <= (11 * 60 + 30))) {
        reasons.push(`espn_daily_fixtures_${ir.ymd}(${todaysEvs.length}m)`);
        minCooldownSec = 75;
      }
    }

    // 5. Nightly Price Predictions at EXACT 00:00 AM Tehran (20:30 UTC -> 2m pre-dispatch at 20:28 UTC)
    if (chState.price_pred_date !== utc.ymd && utc.minsOfDay >= (20 * 60 + 28) && utc.minsOfDay <= (22 * 60 + 30)) {
      reasons.push(`espn_price_pred_${utc.ymd}`);
      minCooldownSec = 75;
    }

    // 6. Nightly Official Price Changes (03:32 - 03:55 IRST)
    if (ir.minsOfDay >= (3 * 60 + 32) && ir.minsOfDay <= (3 * 60 + 55)) {
      const lastRunIr = lastRunMs > 0 ? getTehranParts(lastRunMs) : null;
      const ranAfter0331Today = lastRunIr && lastRunIr.ymd === ir.ymd && lastRunIr.minsOfDay >= (3 * 60 + 31);
      if (!ranAfter0331Today) {
        reasons.push(`espn_official_price_check_0330_${ir.ymd}`);
        minCooldownSec = Math.max(minCooldownSec, 480);
      }
    }
  }

  // H. SCOUT LAB AUTO-HEAL (GW mismatch OR 12-hour off-matchday refresh)
  const lastScoutGw = Number(state.last_scout_gw || 0);
  const lastScoutMs = parseMs(state.last_scout_run_utc || state.last_run_utc);
  const scoutAgeHours = lastScoutMs > 0 ? (nowMs - lastScoutMs) / 3600000 : 999;
  const lastScoutErr = String(state.last_scout_error || "");
  const lastAttemptMs = parseMs(state.last_scout_attempt_utc);
  const attemptAgeMin = lastAttemptMs > 0 ? (nowMs - lastAttemptMs) / 60000 : 999;

  if (reasons.length === 0 && (!lastScoutErr || attemptAgeMin >= 15)) {
    if (fplOk && lastScoutGw > 0 && gw > 0 && lastScoutGw !== gw) {
      reasons.push(`scout_gw_mismatch(${lastScoutGw}!=${gw})`);
      minCooldownSec = 300;
    } else if (scoutAgeHours >= 12.0) {
      reasons.push(`scout_12h_refresh(${scoutAgeHours.toFixed(1)}h)`);
      minCooldownSec = 300;
    }
  }

  // Never let non-urgent checks (like lineup_formation 540s or bonus_wait 600s) delay an active live-match update!
  if (liveUrgent) {
    minCooldownSec = 60;
  }

  const diag = {
    source: dataSource,
    fpl_boot_status: bootRes.status,
    fpl_fx_status: fplFxStatus,
    espn_status: espnStatus,
    state_source: stateInfo.source,
    gw,
    fixtures_count: fixturesCount,
    live_matches: liveCount,
    waiting_bonus: waitingBonusCount,
    elapsed_min: Number(elapsedMin.toFixed(1)),
    last_run_tehran: String(state.last_run_tehran || "--"),
    min_cooldown_sec: minCooldownSec,
    next_ko_mins: nextKoMins,
    unsent_lineups: unsentLineupsDiag,
    espn_lineups_ready: espnLineupsReady,
    tehran_time: ir.label
  };

  if (reasons.length === 0) {
    return jsonRes({
      ok: true,
      action: "skip",
      reason: "idle_no_trigger",
      ...diag,
      elapsed_ms: Date.now() - t0
    }, 200);
  }

  const latestRun = await getLatestWorkflowRun(ghToken);
  let autoCancelledId = null;
  if (latestRun) {
    const isQueued = latestRun.status === "queued" || latestRun.status === "waiting";
    const isRunning = latestRun.status === "in_progress";
    const queuedAgeSec = latestRun.createdMs > 0 ? (nowMs - latestRun.createdMs) / 1000 : 0;

    if (isQueued && queuedAgeSec >= 210 && !dry) {
      // Auto-recover from GitHub Actions runner queue freeze (>3.5 min stuck in Queued!)
      const cRes = await cancelWorkflowRun(ghToken, latestRun.id);
      autoCancelledId = latestRun.id;
      if (!cRes.ok) {
        return jsonRes({
          ok: true,
          action: "skip_busy_cancel_failed",
          cancel_status: cRes.status,
          pending_reasons: reasons,
          active_run: latestRun,
          ...diag,
          elapsed_ms: Date.now() - t0
        }, 200);
      }
    } else if (isRunning || isQueued) {
      return jsonRes({
        ok: true,
        action: "skip_busy",
        pending_reasons: reasons,
        active_run: latestRun,
        queued_age_sec: Math.round(queuedAgeSec),
        ...diag,
        elapsed_ms: Date.now() - t0
      }, 200);
    } else {
      // Do NOT enforce cooldown after a cancelled/failed/timed_out run so recovery is instant!
      const badConclusion = latestRun.conclusion === "cancelled" || latestRun.conclusion === "failure" || latestRun.conclusion === "timed_out";
      const sinceRunSec = (nowMs - Math.max(latestRun.createdMs, latestRun.updatedMs)) / 1000;
      if (!badConclusion && sinceRunSec < minCooldownSec) {
        return jsonRes({
          ok: true,
          action: "skip_cooldown",
          pending_reasons: reasons,
          cooldown_remaining_sec: Math.round(minCooldownSec - sinceRunSec),
          ...diag,
          elapsed_ms: Date.now() - t0
        }, 200);
      }
    }
  }

  if (dry) {
    return jsonRes({
      ok: true,
      action: "dry_would_dispatch",
      reasons,
      ...diag,
      elapsed_ms: Date.now() - t0
    }, 200);
  }

  const disp = await dispatchWorkflowOnce(ghToken);
  return jsonRes({
    ok: disp.ok,
    action: disp.ok ? "dispatched_once" : "dispatch_failed",
    reasons,
    github_status: disp.status,
    github_info: disp.text,
    auto_cancelled_run_id: autoCancelledId,
    ...diag,
    elapsed_ms: Date.now() - t0
  }, disp.ok ? 200 : 502);
}
