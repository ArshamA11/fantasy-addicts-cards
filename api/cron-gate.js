export const config = {
  runtime: "edge"
};

const GH_OWNER = "ArshamA11";
const GH_REPO = "fantasy-addicts-app";
const GH_BRANCH = "main";
const GH_WORKFLOW = "live_update.yml";
const FPL_HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) FantasyAddictsGate/1.0",
  "Accept": "application/json"
};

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
  // Iran Standard Time is permanently UTC+03:30 (no DST since 2022)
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
  return {
    ymd: `${y}-${m}-${d}`,
    hh,
    mm,
    minsOfDay: hh * 60 + mm
  };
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
    return { ok: false, status: 0, data: null, error: String(e && e.message || e) };
  } finally {
    clearTimeout(timer);
  }
}

async function fetchLiveStatusFromGithub(ghToken) {
  const url = `https://api.github.com/repos/${GH_OWNER}/${GH_REPO}/contents/public/data/_live_status.json?ref=${GH_BRANCH}`;
  const res = await fetchJsonSafe(url, {
    "Accept": "application/vnd.github.raw+json",
    "Authorization": `Bearer ${ghToken}`,
    "User-Agent": "FantasyAddictsGate/1.0"
  }, 7000);
  if (res.ok && res.data && typeof res.data === "object") return res.data;
  // Fallback to public Cloudflare worker mirror if GitHub contents read hiccups
  const fb = await fetchJsonSafe(`https://fantasy-addicts-app.arshama11.workers.dev/data/_live_status.json?t=${Date.now()}`, {}, 5000);
  return (fb.ok && fb.data && typeof fb.data === "object") ? fb.data : {};
}

async function getLatestWorkflowRun(ghToken) {
  const url = `https://api.github.com/repos/${GH_OWNER}/${GH_REPO}/actions/workflows/${GH_WORKFLOW}/runs?per_page=1`;
  const res = await fetchJsonSafe(url, {
    "Accept": "application/vnd.github+json",
    "Authorization": `Bearer ${ghToken}`,
    "User-Agent": "FantasyAddictsGate/1.0"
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

async function dispatchWorkflowOnce(ghToken) {
  const url = `https://api.github.com/repos/${GH_OWNER}/${GH_REPO}/actions/workflows/${GH_WORKFLOW}/dispatches`;
  const r = await fetch(url, {
    method: "POST",
    headers: {
      "Accept": "application/vnd.github+json",
      "Authorization": `Bearer ${ghToken}`,
      "User-Agent": "FantasyAddictsGate/1.0",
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
  return { ok: r.status === 204 || r.ok, status: r.status, text: r.status === 204 ? "dispatched" : (await r.text()).slice(0, 200) };
}

export default async function handler(req) {
  const t0 = Date.now();
  const u = new URL(req.url);
  const dry = u.searchParams.get("dry") === "1";

  // Accept GitHub PAT from Authorization: Bearer <token> header (cron-job.org) OR Vercel env var GITHUB_PAT
  const authHeader = String(req.headers.get("authorization") || "").trim();
  const headerToken = authHeader.toLowerCase().startsWith("bearer ") ? authHeader.slice(7).trim() : "";
  const ghToken = headerToken || String(process.env.GITHUB_PAT || "").trim();

  if (!ghToken) {
    return jsonRes({ ok: false, error: "Missing Authorization: Bearer <GITHUB_PAT> header (or GITHUB_PAT env var)." }, 401);
  }

  const nowMs = Date.now();
  const ir = getTehranParts(nowMs);
  const utc = getUtcParts(nowMs);

  // 1. Fetch FPL bootstrap-static & current _live_status.json in parallel (~200ms)
  const [bootRes, state] = await Promise.all([
    fetchJsonSafe("https://fantasy.premierleague.com/api/bootstrap-static/", FPL_HEADERS, 8000),
    fetchLiveStatusFromGithub(ghToken)
  ]);

  if (!bootRes.ok || !bootRes.data) {
    return jsonRes({
      ok: true,
      action: "skip",
      reason: `fpl_bootstrap_unavailable (HTTP ${bootRes.status})`,
      tehran_time: ir.label,
      elapsed_ms: Date.now() - t0
    }, 200);
  }

  const boot = bootRes.data;
  const events = Array.isArray(boot.events) ? boot.events : [];
  const elements = Array.isArray(boot.elements) ? boot.elements : [];
  const curr = events.find(e => e.is_current) || null;
  const nextEv = events.find(e => e.is_next) || null;
  const gw = curr ? Number(curr.id || 0) : 0;
  const nextGw = nextEv ? Number(nextEv.id || 0) : (gw > 0 && gw < 38 ? gw + 1 : 0);

  if (gw <= 0) {
    return jsonRes({ ok: true, action: "skip", reason: "no_current_gw", tehran_time: ir.label, elapsed_ms: Date.now() - t0 });
  }

  const chState = (state && state.channel_state && typeof state.channel_state === "object") ? state.channel_state : {};
  const gwFinishedOfficial = Boolean(curr.finished && curr.data_checked);
  const nextDlMs = parseMs(nextEv && nextEv.deadline_time);
  const needNextFx = nextGw > 0 && nextGw !== gw && (gwFinishedOfficial || (nextDlMs > 0 && (nextDlMs - nowMs) <= 36 * 3600 * 1000));

  // 2. Fetch fixtures for current GW (and next GW if within 36h / current GW done)
  const fxPromises = [
    fetchJsonSafe(`https://fantasy.premierleague.com/api/fixtures/?event=${gw}`, FPL_HEADERS, 8000)
  ];
  if (needNextFx) {
    fxPromises.push(fetchJsonSafe(`https://fantasy.premierleague.com/api/fixtures/?event=${nextGw}`, FPL_HEADERS, 8000));
  }
  const fxResults = await Promise.all(fxPromises);
  const fixtures = (fxResults[0] && fxResults[0].ok && Array.isArray(fxResults[0].data)) ? fxResults[0].data : [];
  const nextFixtures = (fxResults[1] && fxResults[1].ok && Array.isArray(fxResults[1].data)) ? fxResults[1].data : [];

  const allFx = [];
  const seenFids = new Set();
  for (const f of [...fixtures, ...nextFixtures]) {
    const fid = String(f.id || "");
    if (fid && !seenFids.has(fid)) {
      seenFids.add(fid);
      allFx.push(f);
    }
  }

  // Analyze live / provisional / finished counts
  let liveCount = 0;
  let provDoneCount = 0;
  let officialDoneCount = 0;
  let waitingBonusCount = 0;
  for (const fx of fixtures) {
    const st = Boolean(fx.started);
    const fp = Boolean(fx.finished_provisional) || isFixtureDoneEff(fx, nowMs);
    const fn = Boolean(fx.finished);
    if (st && !fp && !fn) liveCount++;
    if (fp || fn) provDoneCount++;
    if (fn) officialDoneCount++;
    if (fp && !fn) waitingBonusCount++;
  }

  const sameGw = Number(state.last_gw || 0) === gw;
  const prevLive = sameGw ? Number(state.last_live_count || 0) : 0;
  const prevProv = sameGw ? Number(state.last_provisional_count || 0) : 0;
  const prevOff = sameGw ? Number(state.last_finished_count || 0) : 0;
  const prevFxSnap = (sameGw && state.snapshot && state.snapshot.fx) ? state.snapshot.fx : {};
  const lastRunMs = parseMs(state.last_run_utc);
  const elapsedMin = lastRunMs > 0 ? (nowMs - lastRunMs) / 60000 : 9999;

  // Evaluate ALL triggers — we only wake GitHub Actions when a REAL action is needed!
  const reasons = [];
  let minCooldownSec = 90;

  // A. OFFICIAL PRICE CHANGES (Instant detection at 03:30 AM IRST or whenever FPL flips any now_cost!)
  const prevPrices = (chState.price_map && typeof chState.price_map === "object") ? chState.price_map : {};
  const prevPriceKeys = Object.keys(prevPrices);
  if (prevPriceKeys.length > 0) {
    let priceChangedCount = 0;
    for (const el of elements) {
      const k = String(el.id);
      const curC = Number(el.now_cost || 0);
      const oldC = Number(prevPrices[k] || 0);
      if (oldC > 0 && curC > 0 && curC !== oldC) {
        priceChangedCount++;
      }
    }
    if (priceChangedCount > 0) {
      reasons.push(`official_price_changes(${priceChangedCount})`);
      minCooldownSec = 180;
    }
  } else if (elements.length > 0) {
    reasons.push("seed_price_map");
    minCooldownSec = 300;
  }

  // B. PRICE CHANGE PREDICTIONS (~00:00 AM Tehran -> 20:05 - 22:15 UTC)
  if (chState.price_pred_date !== utc.ymd && utc.minsOfDay >= (20 * 60 + 5) && utc.minsOfDay <= (22 * 60 + 15)) {
    reasons.push(`price_predictions_${utc.ymd}`);
    minCooldownSec = 240;
  }

  // C. DAILY MATCHDAY FIXTURES AT 10:00 AM TEHRAN (09:50 - 23:30 IRST, ONLY if today actually has an upcoming PL match!)
  if (chState.daily_fixtures_date !== ir.ymd && ir.minsOfDay >= (9 * 60 + 50) && ir.minsOfDay <= (23 * 60 + 30)) {
    const todaysMatches = allFx.filter(fx => {
      const koMs = parseMs(fx.kickoff_time);
      return koMs > 0 && getTehranParts(koMs).ymd === ir.ymd;
    });
    const hasUpcomingToday = todaysMatches.some(fx => parseMs(fx.kickoff_time) > nowMs);
    if (todaysMatches.length > 0 && (hasUpcomingToday || ir.minsOfDay <= (11 * 60 + 30))) {
      reasons.push(`daily_fixtures_${ir.ymd}(${todaysMatches.length}m)`);
      minCooldownSec = 240;
    }
  }

  // D. 48h WINDOW OPEN & DEADLINE CLOSE ALERTS
  const openedSet = new Set((chState.window_opened_gws || []).map(Number));
  const closedSet = new Set((chState.window_closed_gws || []).map(Number));
  for (const ev of events) {
    const egw = Number(ev.id || 0);
    const dlMs = parseMs(ev.deadline_time);
    if (egw < 1 || dlMs <= 0) continue;
    const openMs = dlMs - 48 * 3600 * 1000;
    if (nowMs >= openMs && nowMs < dlMs && !openedSet.has(egw)) {
      reasons.push(`window_open_gw${egw}`);
    }
    if (nowMs >= dlMs && (nowMs - dlMs) <= 6 * 3600 * 1000 && !closedSet.has(egw)) {
      reasons.push(`window_close_gw${egw}`);
    }
  }

  // E. GW OPEN (Post-Deadline) & GW CLOSE (Official Finished)
  const currDlMs = parseMs(curr.deadline_time);
  if (!gwFinishedOfficial && Number(state.deadline_synced_gw || 0) !== gw && (currDlMs <= 0 || nowMs >= currDlMs)) {
    reasons.push(`gw${gw}_opened`);
  }
  if (gwFinishedOfficial && Number(state.gw_closed_synced_gw || 0) !== gw) {
    reasons.push(`gw${gw}_closed_official`);
  }

  // F. OFFICIAL LINEUPS (76 min before KO until sent -> retry every 6m; plus 1 formation check at 28m..12m before KO)
  const sentLuSet = new Set((chState.lineups_sent || []).map(String));
  const luMsgs = (chState.lineup_msgs && typeof chState.lineup_msgs === "object") ? chState.lineup_msgs : {};
  let needLineup = false;
  let needLineupEdit = false;
  for (const fx of allFx) {
    const fid = String(fx.id || "");
    if (!fid || fx.finished || fx.finished_provisional) continue;
    const koMs = parseMs(fx.kickoff_time);
    if (koMs <= 0) continue;
    const minsToKo = (koMs - nowMs) / 60000;
    if (!sentLuSet.has(fid) && minsToKo <= 76 && minsToKo >= -15) {
      needLineup = true;
    } else if (!fx.started && luMsgs[fid] && Number(luMsgs[fid].edits_done || 0) < 1 && minsToKo <= 28 && minsToKo >= 12) {
      needLineupEdit = true;
    }
  }
  if (needLineup) {
    reasons.push("official_lineups_check");
    minCooldownSec = Math.max(minCooldownSec, 330); // retry every ~6 min until published (max 2-3 quick runs!)
  } else if (needLineupEdit) {
    reasons.push("lineup_formation_check");
    minCooldownSec = Math.max(minCooldownSec, 600);
  }

  // G. LIVE MATCH INSTANT EVENTS (Kickoff, Goal, FT, Official Bonus, Pending Goal Edit) & 8-MIN HEARTBEAT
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
  const pendingGoals = Array.isArray(chState.pending_goal_edits) ? chState.pending_goal_edits : [];
  if (pendingGoals.length > 0 && elapsedMin >= 2.0) {
    reasons.push(`pending_goal_edit(${pendingGoals.length})`);
    instantLiveEvent = true;
  }

  // Routine live match heartbeat every 8 minutes (saves ~80% vs continuous 180m VM sleeping!)
  if (liveCount > 0 && !instantLiveEvent && elapsedMin >= 7.5) {
    reasons.push(`live_heartbeat_8m(${liveCount}live)`);
  }
  if (instantLiveEvent) {
    minCooldownSec = 75;
  }

  // H. SCOUT LAB AUTO-HEAL (GW mismatch OR 12-hour off-matchday refresh)
  const lastScoutGw = Number(state.last_scout_gw || 0);
  const lastScoutMs = parseMs(state.last_scout_run_utc || state.last_run_utc);
  const scoutAgeHours = lastScoutMs > 0 ? (nowMs - lastScoutMs) / 3600000 : 999;
  const lastScoutErr = String(state.last_scout_error || "");
  const lastAttemptMs = parseMs(state.last_scout_attempt_utc);
  const attemptAgeMin = lastAttemptMs > 0 ? (nowMs - lastAttemptMs) / 60000 : 999;

  if (reasons.length === 0 && (!lastScoutErr || attemptAgeMin >= 15)) {
    if (lastScoutGw > 0 && lastScoutGw !== gw) {
      reasons.push(`scout_gw_mismatch(${lastScoutGw}!=${gw})`);
      minCooldownSec = 300;
    } else if (scoutAgeHours >= 12.0) {
      reasons.push(`scout_12h_refresh(${scoutAgeHours.toFixed(1)}h)`);
      minCooldownSec = 300;
    }
  }

  // Nothing needs GitHub Actions -> exit in ~250ms costing $0.00 & 0 GitHub minutes!
  if (reasons.length === 0) {
    return jsonRes({
      ok: true,
      action: "skip",
      reason: "idle_no_trigger",
      gw,
      live_matches: liveCount,
      waiting_bonus: waitingBonusCount,
      tehran_time: ir.label,
      elapsed_ms: Date.now() - t0
    }, 200);
  }

  // Anti-duplicate guard: check latest GitHub Actions run before dispatching
  const latestRun = await getLatestWorkflowRun(ghToken);
  if (latestRun) {
    if (latestRun.status === "in_progress" || latestRun.status === "queued" || latestRun.status === "waiting") {
      return jsonRes({
        ok: true,
        action: "skip_busy",
        pending_reasons: reasons,
        active_run: latestRun,
        tehran_time: ir.label,
        elapsed_ms: Date.now() - t0
      }, 200);
    }
    const sinceRunSec = (nowMs - Math.max(latestRun.createdMs, latestRun.updatedMs)) / 1000;
    if (sinceRunSec < minCooldownSec) {
      return jsonRes({
        ok: true,
        action: "skip_cooldown",
        pending_reasons: reasons,
        cooldown_remaining_sec: Math.round(minCooldownSec - sinceRunSec),
        tehran_time: ir.label,
        elapsed_ms: Date.now() - t0
      }, 200);
    }
  }

  if (dry) {
    return jsonRes({
      ok: true,
      action: "dry_would_dispatch",
      reasons,
      gw,
      live_matches: liveCount,
      tehran_time: ir.label,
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
    gw,
    live_matches: liveCount,
    tehran_time: ir.label,
    elapsed_ms: Date.now() - t0
  }, disp.ok ? 200 : 502);
}
