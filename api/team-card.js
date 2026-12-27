import { ImageResponse } from "@vercel/og";

export const config = {
  runtime: "edge"
};

const FPL_BASE = "https://fantasy.premierleague.com/api";
const SITE_URL = "https://fantasy-addicts-app.arshama11.workers.dev";
const FPL_HEADERS = {
  "User-Agent": "FantasyAddictsBot/5.0",
  "Accept": "application/json"
};

const CHIP_LABELS = {
  wildcard: "WILDCARD",
  freehit: "FREE HIT",
  "3xc": "TRIPLE CAPTAIN",
  bboost: "BENCH BOOST",
  manager: "ASSISTANT MGR"
};

// Club short_name -> official FPL team_code (for HD shirts from SITE_URL/assets/shirts/)
const CLUB_TC_MAP = {
  ARS: 3, AVL: 7, BOU: 91, BRE: 94, BHA: 36, BUR: 90, CHE: 8, COV: 9,
  CRY: 31, EVE: 11, FUL: 54, HUL: 88, IPS: 40, LEE: 2, LEI: 13, LIV: 14,
  LUT: 102, MCI: 43, MID: 25, MUN: 1, NEW: 4, NFO: 17, SHU: 49, SOU: 20,
  SUN: 56, TOT: 6, WBA: 35, WHU: 21, WOL: 39
};

function bytesToBase64(bytes) {
  let binary = "";
  const len = bytes.byteLength;
  const chunk = 0x8000;
  for (let i = 0; i < len; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function fromBase64Url(b64u) {
  let b64 = String(b64u || "").replace(/-/g, "+").replace(/_/g, "/");
  while (b64.length % 4 !== 0) b64 += "=";
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder("utf-8").decode(bytes);
}

function h(type, style, ...children) {
  const flat = children.flat(Infinity).filter(c => c !== null && c !== undefined && c !== false);
  const props = {};
  if (style && typeof style === "object") {
    props.style = (type === "div" && !style.display) ? { display: "flex", ...style } : style;
  } else if (type === "div") {
    props.style = { display: "flex" };
  }
  if (flat.length === 1) props.children = flat[0];
  else if (flat.length > 1) props.children = flat;
  return { type, props };
}

function imgNode(src, width, height, style = {}) {
  return {
    type: "img",
    props: {
      src,
      width,
      height,
      style: { objectFit: "contain", ...style }
    }
  };
}

function cleanTxt(s, maxLen = 24) {
  let out = String(s === undefined || s === null ? "" : s)
    .replace(/[\u{1F000}-\u{1FFFF}\u{2600}-\u{27BF}]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!out) return "-";
  return out.length > maxLen ? out.slice(0, maxLen - 1) + "..." : out;
}

function fmtNum(n) {
  const x = Number(n);
  if (!Number.isFinite(x) || x <= 0) return "-";
  return x.toLocaleString("en-US");
}

async function fetchJsonWithStatus(url, timeoutMs = 6000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { headers: FPL_HEADERS, signal: ctrl.signal });
    if (!res.ok) return { ok: false, status: res.status, data: null };
    return { ok: true, status: res.status, data: await res.json() };
  } catch (e) {
    return { ok: false, status: 0, data: null, err: String(e && e.message || e) };
  } finally {
    clearTimeout(timer);
  }
}

async function fetchImageDataUri(url, timeoutMs = 2600) {
  if (!url) return null;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0" },
      signal: ctrl.signal
    });
    if (!res.ok) return null;
    const ctype = (res.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    if (!["image/png", "image/jpeg", "image/jpg", "image/gif", "image/svg+xml"].includes(ctype)) {
      return null;
    }
    const ab = await res.arrayBuffer();
    if (!ab || ab.byteLength < 100 || ab.byteLength > 1500000) return null;
    return `data:${ctype};base64,${bytesToBase64(new Uint8Array(ab))}`;
  } catch (e) {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function makeFallbackJerseySvg(isGk) {
  const fill = isGk ? "#f59e0b" : "#1e3a5f";
  const stroke = isGk ? "#fde68a" : "#38bdf8";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64"><path d="M18 10l6-4h16l6 4 14 10-6 10-8-4v30H18V26l-8 4-6-10z" fill="${fill}" stroke="${stroke}" stroke-width="2.5"/></svg>`;
  return `data:image/svg+xml;base64,${btoa(svg)}`;
}

function renderPlayerCard(p, shirtUri, isBench = false) {
  const ptsBg = isBench
    ? "#1e293b"
    : (p.shownPts >= 9 ? "#22c55e" : p.shownPts >= 5 ? "#00e5ff" : p.shownPts > 0 ? "#0ea5e9" : "#334155");
  const ptsColor = (!isBench && p.shownPts >= 5) ? "#041017" : "#f8fafc";
  const borderCol = p.isCap
    ? "#facc15"
    : (p.shownPts >= 9 && !isBench ? "rgba(34,197,94,0.85)" : "rgba(255,255,255,0.18)");

  const statBadges = [];
  if (p.g > 0) statBadges.push(h("div", {
    fontSize: 11, fontWeight: 700, color: "#041017", backgroundColor: "#4ade80",
    padding: "1px 5px", borderRadius: 4
  }, `G${p.g > 1 ? p.g : ""}`));
  if (p.a > 0) statBadges.push(h("div", {
    fontSize: 11, fontWeight: 700, color: "#041017", backgroundColor: "#38bdf8",
    padding: "1px 5px", borderRadius: 4
  }, `A${p.a > 1 ? p.a : ""}`));
  if (p.b > 0) statBadges.push(h("div", {
    fontSize: 11, fontWeight: 700, color: "#120d02", backgroundColor: "#facc15",
    padding: "1px 5px", borderRadius: 4
  }, `+${p.b}B`));
  if (p.rc > 0) statBadges.push(h("div", {
    fontSize: 11, fontWeight: 700, color: "#fff", backgroundColor: "#ef4444",
    padding: "1px 5px", borderRadius: 4
  }, "RC"));

  const capLabel = p.isCap ? (p.mult >= 3 ? "3C" : "C") : (p.isVc ? "V" : "");

  return h("div", {
    position: "relative",
    flexDirection: "column",
    alignItems: "center",
    width: isBench ? 185 : 168,
    backgroundColor: isBench ? "rgba(10, 18, 29, 0.94)" : "rgba(6, 15, 24, 0.90)",
    border: `2px solid ${borderCol}`,
    borderRadius: 14,
    padding: "10px 8px 8px"
  },
    capLabel ? h("div", {
      position: "absolute",
      top: -10,
      right: -8,
      width: 28,
      height: 28,
      borderRadius: 999,
      backgroundColor: p.isCap ? "#facc15" : "#cbd5e1",
      color: "#090d16",
      fontSize: 13,
      fontWeight: 700,
      alignItems: "center",
      justifyContent: "center",
      border: "2px solid #060b11"
    }, capLabel) : null,

    statBadges.length > 0 ? h("div", {
      position: "absolute",
      top: 6,
      left: 6,
      flexDirection: "column",
      gap: 3
    }, ...statBadges.slice(0, 2)) : null,

    imgNode(shirtUri || makeFallbackJerseySvg(p.pos === 1), isBench ? 50 : 62, isBench ? 58 : 72, { marginBottom: 4 }),

    h("div", {
      fontSize: isBench ? 14 : 15,
      fontWeight: 700,
      color: "#ffffff",
      textAlign: "center"
    }, cleanTxt(p.name, 13)),

    h("div", {
      fontSize: 11,
      fontWeight: 700,
      color: "#94a3b8",
      marginTop: 1,
      marginBottom: 6
    }, `${p.club || "PL"}${p.mins === 0 ? " - YET" : ` - ${p.mins}'`}`),

    h("div", {
      width: "100%",
      justifyContent: "center",
      alignItems: "center",
      backgroundColor: ptsBg,
      color: ptsColor,
      borderRadius: 8,
      padding: "4px 0",
      fontSize: isBench ? 16 : 18,
      fontWeight: 700
    }, `${p.shownPts}`)
  );
}

function parseCompactFlags(flagStr) {
  const parts = String(flagStr || "").split(",").filter(Boolean);
  let isCap = false, isVc = false, isBench = false, mult = 1, g = 0, a = 0, b = 0, rc = 0;
  for (const tok of parts) {
    if (tok === "3C") { isCap = true; mult = 3; }
    else if (tok === "C") { isCap = true; mult = 2; }
    else if (tok === "V") { isVc = true; }
    else if (tok === "B") { isBench = true; mult = 0; }
    else if (tok === "RC") { rc = 1; }
    else if (tok.startsWith("G")) { g = Number(tok.slice(1)) || 1; }
    else if (tok.startsWith("A")) { a = Number(tok.slice(1)) || 1; }
    else if (tok.startsWith("B") && tok.length > 1) { b = Number(tok.slice(1)) || 1; }
  }
  return { isCap, isVc, isBench, mult, g, a, b, rc };
}

function buildDemoModel() {
  return {
    teamName: "Arsham FC",
    mgrName: "Arsham Abedini",
    fid: "9173",
    gw: 18,
    isFinal: false,
    netGw: 74,
    hits: 0,
    overallPts: 1142,
    overallRank: 48210,
    chipCode: "3xc",
    benchSum: 12,
    heroCode: 223094,
    cards: [
      { name: "Raya", pos: 1, club: "ARS", tc: 3, shownPts: 6, mins: 90, g: 0, a: 0, b: 0, rc: 0, mult: 1, isCap: false, isVc: false, isBench: false },
      { name: "Gabriel", pos: 2, club: "ARS", tc: 3, shownPts: 6, mins: 90, g: 0, a: 0, b: 0, rc: 0, mult: 1, isCap: false, isVc: false, isBench: false },
      { name: "Gvardiol", pos: 2, club: "MCI", tc: 43, shownPts: 2, mins: 90, g: 0, a: 0, b: 0, rc: 0, mult: 1, isCap: false, isVc: false, isBench: false },
      { name: "Hall", pos: 2, club: "NEW", tc: 4, shownPts: 8, mins: 90, g: 0, a: 1, b: 2, rc: 0, mult: 1, isCap: false, isVc: false, isBench: false },
      { name: "B.Fernandes", pos: 3, club: "MUN", tc: 1, shownPts: 10, mins: 90, g: 1, a: 0, b: 3, rc: 0, mult: 1, isCap: false, isVc: false, isBench: false },
      { name: "Palmer", pos: 3, club: "CHE", tc: 8, shownPts: 7, mins: 90, g: 1, a: 0, b: 0, rc: 0, mult: 1, isCap: false, isVc: false, isBench: false },
      { name: "M.Salah", pos: 3, club: "LIV", tc: 14, shownPts: 12, mins: 90, g: 1, a: 1, b: 2, rc: 0, mult: 1, isCap: false, isVc: true, isBench: false },
      { name: "Barnes", pos: 3, club: "NEW", tc: 4, shownPts: 5, mins: 78, g: 0, a: 1, b: 0, rc: 0, mult: 1, isCap: false, isVc: false, isBench: false },
      { name: "Rogers", pos: 3, club: "AVL", tc: 7, shownPts: 0, mins: 0, g: 0, a: 0, b: 0, rc: 0, mult: 1, isCap: false, isVc: false, isBench: false },
      { name: "Haaland", pos: 4, club: "MCI", tc: 43, shownPts: 24, mins: 90, g: 2, a: 0, b: 3, rc: 0, mult: 3, isCap: true, isVc: false, isBench: false },
      { name: "Isak", pos: 4, club: "NEW", tc: 4, shownPts: 9, mins: 85, g: 1, a: 0, b: 1, rc: 0, mult: 1, isCap: false, isVc: false, isBench: false },
      { name: "Verbruggen", pos: 1, club: "BHA", tc: 36, shownPts: 2, mins: 90, g: 0, a: 0, b: 0, rc: 0, mult: 0, isCap: false, isVc: false, isBench: true },
      { name: "Aina", pos: 2, club: "NFO", tc: 17, shownPts: 6, mins: 90, g: 0, a: 0, b: 0, rc: 0, mult: 0, isCap: false, isVc: false, isBench: true },
      { name: "Van Hecke", pos: 2, club: "BHA", tc: 36, shownPts: 2, mins: 90, g: 0, a: 0, b: 0, rc: 0, mult: 0, isCap: false, isVc: false, isBench: true },
      { name: "Joao Pedro", pos: 4, club: "BHA", tc: 36, shownPts: 2, mins: 65, g: 0, a: 0, b: 0, rc: 0, mult: 0, isCap: false, isVc: false, isBench: true }
    ]
  };
}

function buildModelFromPayload(rawObj) {
  const cards = (Array.isArray(rawObj.p) ? rawObj.p : []).map((row) => {
    const club = String(row[2] || "").toUpperCase();
    const fl = parseCompactFlags(row[5] || "");
    return {
      name: String(row[0] || "Player"),
      pos: Number(row[1] || 3),
      club,
      tc: CLUB_TC_MAP[club] || 0,
      shownPts: Number(row[3] || 0),
      mins: Number(row[4] || 0),
      g: fl.g,
      a: fl.a,
      b: fl.b,
      rc: fl.rc,
      mult: fl.mult,
      isCap: fl.isCap,
      isVc: fl.isVc,
      isBench: fl.isBench
    };
  });
  return {
    teamName: cleanTxt(rawObj.t || `Team #${rawObj.id || ""}`, 24),
    mgrName: cleanTxt(rawObj.m || "", 26),
    fid: String(rawObj.id || ""),
    gw: Number(rawObj.gw || 1),
    isFinal: String(rawObj.st || "").toUpperCase() === "F",
    netGw: Number(rawObj.sc || 0),
    hits: Number(rawObj.h || 0),
    overallPts: Number(rawObj.op || 0),
    overallRank: Number(rawObj.or || 0),
    chipCode: String(rawObj.c || "").toLowerCase(),
    benchSum: Number(rawObj.bs || 0),
    heroCode: Number(rawObj.hc || 0),
    cards
  };
}

export default async function handler(request) {
  try {
    const { searchParams } = new URL(request.url);
    const dParam = searchParams.get("d");
    const isDemo = searchParams.get("demo") === "1";
    const fid = String(searchParams.get("id") || "").replace(/\D+/g, "");

    let model = null;

    if (dParam) {
      // MODE 1 (PRIMARY — USED BY TELEBOTHOST): Pure data payload -> ZERO FPL API calls, ZERO 403 blocks!
      const decoded = fromBase64Url(dParam);
      const parsed = JSON.parse(decoded);
      model = buildModelFromPayload(parsed);
    } else if (isDemo) {
      // MODE 2: Instant Demo Card test (no FPL API needed!)
      model = buildDemoModel();
    } else if (fid) {
      // MODE 3: Direct browser test by ?id=ENTRY_ID (may be blocked if FPL blocks Vercel IP)
      const [entryRes, feedRes] = await Promise.all([
        fetchJsonWithStatus(`${FPL_BASE}/entry/${fid}/`, 6000),
        fetchJsonWithStatus(`${SITE_URL}/data/_fpl_elements.json`, 5000)
      ]);
      if (!entryRes.ok || !entryRes.data) {
        return new Response(
          JSON.stringify({
            error: "FPL API blocked or rejected Vercel IP",
            fpl_http_status: entryRes.status,
            hint: "Use ?demo=1 to verify card rendering, or call from TeleBotHost which sends ?d= payload directly (bypasses FPL IP block!)."
          }),
          { status: 502, headers: { "Content-Type": "application/json" } }
        );
      }
      const entry = entryRes.data;
      const gw = Number(searchParams.get("gw") || entry.current_event || 1);
      const [picksRes, liveRes] = await Promise.all([
        fetchJsonWithStatus(`${FPL_BASE}/entry/${fid}/event/${gw}/picks/`, 6000),
        fetchJsonWithStatus(`${FPL_BASE}/event/${gw}/live/`, 6000)
      ]);
      if (!picksRes.ok || !picksRes.data || !Array.isArray(picksRes.data.picks)) {
        return new Response(JSON.stringify({ error: "Picks unavailable", picks_status: picksRes.status }), {
          status: 404,
          headers: { "Content-Type": "application/json" }
        });
      }
      const elMap = (feedRes.ok && feedRes.data && feedRes.data.el) ? feedRes.data.el : {};
      const liveMap = {};
      if (liveRes.ok && liveRes.data && Array.isArray(liveRes.data.elements)) {
        for (const el of liveRes.data.elements) liveMap[el.id] = el.stats || {};
      }
      let liveSum = 0, benchSum = 0;
      const cards = picksRes.data.picks.slice().sort((a, b) => a.position - b.position).map((pk) => {
        const meta = elMap[String(pk.element)] || null;
        const st = liveMap[pk.element] || {};
        const club = meta ? String(meta[2] || "").toUpperCase() : "";
        const pts = Number(st.total_points || (meta ? meta[3] : 0) || 0);
        const mins = Number(st.minutes || (meta ? meta[4] : 0) || 0);
        const mult = Number(pk.multiplier || 0);
        const isBench = Number(pk.position) > 11;
        if (mult > 0) liveSum += pts * mult;
        if (isBench) benchSum += pts;
        return {
          name: meta ? meta[0] : `#${pk.element}`,
          pos: meta ? Number(meta[1]) : (pk.position === 1 || pk.position === 12 ? 1 : 3),
          club,
          tc: CLUB_TC_MAP[club] || 0,
          shownPts: isBench ? pts : (mult > 0 ? pts * mult : pts),
          mins,
          g: Number(st.goals_scored || 0),
          a: Number(st.assists || 0),
          b: Number(st.bonus || 0),
          rc: Number(st.red_cards || 0),
          mult,
          isCap: Boolean(pk.is_captain),
          isVc: Boolean(pk.is_vice_captain),
          isBench
        };
      });
      const eh = picksRes.data.entry_history || {};
      const hits = Number(eh.event_transfers_cost || 0);
      const offRaw = Number(eh.points || 0);
      const usedRaw = liveSum > 0 ? Math.max(offRaw, liveSum) : offRaw;
      model = {
        teamName: cleanTxt(entry.name || `Team #${fid}`, 24),
        mgrName: cleanTxt(`${entry.player_first_name || ""} ${entry.player_last_name || ""}`.trim(), 26),
        fid,
        gw,
        isFinal: String((feedRes.data && feedRes.data.status) || "").toUpperCase() === "FINAL",
        netGw: usedRaw - hits,
        hits,
        overallPts: Number(eh.total_points || entry.summary_overall_points || 0) + Math.max(0, usedRaw - offRaw),
        overallRank: Number(eh.overall_rank || entry.summary_overall_rank || 0),
        chipCode: String(picksRes.data.active_chip || "").toLowerCase(),
        benchSum,
        heroCode: 0,
        cards
      };
    } else {
      return new Response(
        JSON.stringify({
          ok: true,
          service: "Fantasy Addicts FPL Card Generator v2",
          test_demo: "/api/team-card?demo=1",
          bot_mode: "/api/team-card?d=BASE64URL_PAYLOAD"
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    const startersByPos = { 1: [], 2: [], 3: [], 4: [] };
    const benchList = [];
    let captainObj = null;
    let topScorerObj = null;

    for (const c of model.cards) {
      if (c.isBench) {
        benchList.push(c);
      } else {
        (startersByPos[c.pos] || startersByPos[3]).push(c);
        if (c.isCap) captainObj = c;
        if (!topScorerObj || c.shownPts > topScorerObj.shownPts) topScorerObj = c;
      }
    }

    const heroPlayer = (topScorerObj && topScorerObj.shownPts >= 7)
      ? topScorerObj
      : (captainObj || topScorerObj || model.cards[0] || null);
    const heroLabel = (heroPlayer && topScorerObj && heroPlayer === topScorerObj && !heroPlayer.isCap && topScorerObj.shownPts >= 7)
      ? "STAR OF GW"
      : "CAPTAIN";

    // Fetch all unique HD club shirt PNGs from YOUR Cloudflare site (fast & never blocked!)
    const shirtKeySet = new Set();
    for (const c of model.cards) {
      if (c.tc > 0) shirtKeySet.add(`${c.tc}_${c.pos === 1 ? 1 : 0}`);
    }
    const shirtMap = {};
    const tasks = Array.from(shirtKeySet).map(async (k) => {
      const [tc, isGk] = k.split("_");
      shirtMap[k] = await fetchImageDataUri(`${SITE_URL}/assets/shirts/shirt_${tc}${isGk === "1" ? "_1" : ""}.png`, 2400);
    });

    // Optional real cutout face photo for hero player (if heroCode passed)
    let heroPhotoUri = null;
    if (model.heroCode > 0) {
      tasks.push((async () => {
        heroPhotoUri = await fetchImageDataUri(
          `https://resources.premierleague.com/premierleague/photos/players/250x250/p${model.heroCode}.png`,
          2200
        );
      })());
    }
    await Promise.all(tasks);

    const getShirt = (c) => shirtMap[`${c.tc}_${c.pos === 1 ? 1 : 0}`] || null;
    const formationRows = [1, 2, 3, 4].filter(p => startersByPos[p].length > 0);
    const chipName = CHIP_LABELS[model.chipCode] || "";
    const isBB = model.chipCode === "bboost";

    const cardTree = h("div", {
      width: 1080,
      height: 1340,
      flexDirection: "column",
      backgroundColor: "#060e1a",
      backgroundImage: "linear-gradient(160deg, #060e1a 0%, #0a1829 45%, #06121c 100%)",
      color: "#f8fafc",
      padding: "26px 30px 22px"
    },
      // HEADER
      h("div", {
        width: "100%",
        height: 220,
        justifyContent: "space-between",
        alignItems: "center",
        backgroundColor: "#0c1c30",
        backgroundImage: "linear-gradient(135deg, rgba(16, 33, 54, 0.96), rgba(8, 17, 30, 0.98))",
        border: "2px solid rgba(0, 229, 255, 0.38)",
        borderRadius: 22,
        padding: "18px 24px",
        marginBottom: 18,
        position: "relative",
        overflow: "hidden"
      },
        h("div", {
          flexDirection: "column",
          justifyContent: "space-between",
          height: "100%",
          width: 735
        },
          h("div", { flexDirection: "column" },
            h("div", { alignItems: "center", gap: 10, marginBottom: 6 },
              h("div", {
                fontSize: 13, fontWeight: 700, letterSpacing: 1,
                color: model.isFinal ? "#041017" : "#25e4a7",
                backgroundColor: model.isFinal ? "#facc15" : "rgba(37, 228, 167, 0.16)",
                border: model.isFinal ? "1px solid #facc15" : "1px solid rgba(37, 228, 167, 0.45)",
                borderRadius: 999, padding: "4px 12px"
              }, `GW ${model.gw} - ${model.isFinal ? "FINAL" : "LIVE"}`),

              chipName ? h("div", {
                fontSize: 13, fontWeight: 700, color: "#120d02",
                backgroundColor: "#f59e0b", borderRadius: 999, padding: "4px 12px"
              }, chipName) : null,

              model.fid ? h("div", { fontSize: 13, fontWeight: 700, color: "#64748b" }, `ID ${model.fid}`) : null
            ),

            h("div", { fontSize: 34, fontWeight: 700, color: "#ffffff", lineHeight: 1.08 }, model.teamName),
            h("div", { fontSize: 16, fontWeight: 500, color: "#94a3b8", marginTop: 3 }, model.mgrName || "Fantasy Addicts Manager")
          ),

          h("div", { gap: 12, marginTop: 10 },
            h("div", {
              flexDirection: "column", justifyContent: "center",
              backgroundColor: "rgba(0, 229, 255, 0.12)",
              border: "1.5px solid rgba(0, 229, 255, 0.45)",
              borderRadius: 14, padding: "8px 18px", minWidth: 165
            },
              h("div", { fontSize: 11, fontWeight: 700, color: "#7dd3fc", letterSpacing: 0.8 }, model.hits > 0 ? `GW SCORE (-${model.hits})` : "GW SCORE"),
              h("div", { fontSize: 30, fontWeight: 700, color: "#00e5ff", lineHeight: 1.1 }, `${model.netGw}`)
            ),

            h("div", {
              flexDirection: "column", justifyContent: "center",
              backgroundColor: "rgba(255, 255, 255, 0.05)",
              border: "1.5px solid rgba(255, 255, 255, 0.12)",
              borderRadius: 14, padding: "8px 18px", minWidth: 175
            },
              h("div", { fontSize: 11, fontWeight: 700, color: "#94a3b8", letterSpacing: 0.8 }, "OVERALL PTS"),
              h("div", { fontSize: 28, fontWeight: 700, color: "#ffffff", lineHeight: 1.1 }, fmtNum(model.overallPts))
            ),

            h("div", {
              flexDirection: "column", justifyContent: "center",
              backgroundColor: "rgba(250, 204, 21, 0.09)",
              border: "1.5px solid rgba(250, 204, 21, 0.35)",
              borderRadius: 14, padding: "8px 18px", minWidth: 215
            },
              h("div", { fontSize: 11, fontWeight: 700, color: "#fde047", letterSpacing: 0.8 }, "OVERALL RANK"),
              h("div", { fontSize: 28, fontWeight: 700, color: "#facc15", lineHeight: 1.1 }, `#${fmtNum(model.overallRank)}`)
            )
          )
        ),

        heroPlayer ? h("div", {
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "flex-end",
          width: 220,
          height: 192,
          backgroundColor: "#0a1c2e",
          backgroundImage: "linear-gradient(180deg, rgba(0, 229, 255, 0.14) 0%, rgba(6, 15, 24, 0.92) 100%)",
          border: "1.5px solid rgba(250, 204, 21, 0.55)",
          borderRadius: 18,
          padding: "8px 10px 8px",
          position: "relative",
          overflow: "hidden"
        },
          h("div", {
            position: "absolute", top: 7, left: 8,
            fontSize: 10, fontWeight: 700, color: "#120d02",
            backgroundColor: "#facc15", borderRadius: 6, padding: "2px 7px"
          }, heroLabel),

          h("div", {
            position: "absolute", top: 7, right: 8,
            fontSize: 13, fontWeight: 700, color: "#25e4a7",
            backgroundColor: "rgba(6, 14, 22, 0.88)", borderRadius: 6, padding: "2px 7px"
          }, `${heroPlayer.shownPts} pts`),

          imgNode(
            heroPhotoUri || getShirt(heroPlayer) || makeFallbackJerseySvg(heroPlayer.pos === 1),
            heroPhotoUri ? 132 : 94,
            heroPhotoUri ? 132 : 108,
            { marginTop: 18 }
          ),

          h("div", {
            width: "100%",
            justifyContent: "center",
            backgroundColor: "rgba(4, 10, 18, 0.92)",
            borderRadius: 8,
            padding: "4px 6px",
            fontSize: 14,
            fontWeight: 700,
            color: "#ffffff",
            marginTop: 2
          }, `${cleanTxt(heroPlayer.name, 13)} (${heroPlayer.club || "PL"})`)
        ) : null
      ),

      // EMERALD PITCH
      h("div", {
        width: "100%",
        flex: 1,
        flexDirection: "column",
        justifyContent: "space-around",
        alignItems: "center",
        backgroundColor: "#0b4a34",
        backgroundImage: "linear-gradient(180deg, #0b4a34 0%, #0e5c41 25%, #0b4a34 50%, #0e5c41 75%, #0a422f 100%)",
        border: "2px solid rgba(52, 211, 153, 0.42)",
        borderRadius: 22,
        padding: "16px 14px",
        position: "relative",
        overflow: "hidden"
      },
        h("div", {
          position: "absolute", top: "50%", left: 0, right: 0, height: 2,
          backgroundColor: "rgba(255, 255, 255, 0.16)"
        }),
        h("div", {
          position: "absolute", top: "50%", left: "50%",
          width: 170, height: 170, marginLeft: -85, marginTop: -85,
          borderRadius: 999, border: "2px solid rgba(255, 255, 255, 0.16)"
        }),
        h("div", {
          position: "absolute", top: 0, left: "50%",
          width: 340, height: 95, marginLeft: -170,
          borderLeft: "2px solid rgba(255, 255, 255, 0.16)",
          borderRight: "2px solid rgba(255, 255, 255, 0.16)",
          borderBottom: "2px solid rgba(255, 255, 255, 0.16)"
        }),
        h("div", {
          position: "absolute", bottom: 0, left: "50%",
          width: 340, height: 95, marginLeft: -170,
          borderLeft: "2px solid rgba(255, 255, 255, 0.16)",
          borderRight: "2px solid rgba(255, 255, 255, 0.16)",
          borderTop: "2px solid rgba(255, 255, 255, 0.16)"
        }),

        ...formationRows.map(posId =>
          h("div", {
            width: "100%",
            justifyContent: "center",
            alignItems: "center",
            gap: startersByPos[posId].length >= 5 ? 16 : 26
          },
            ...startersByPos[posId].map(pl => renderPlayerCard(pl, getShirt(pl), false))
          )
        )
      ),

      // BENCH
      h("div", {
        width: "100%",
        flexDirection: "column",
        backgroundColor: isBB ? "rgba(245, 158, 11, 0.12)" : "rgba(10, 19, 31, 0.96)",
        border: isBB ? "2px solid rgba(250, 204, 21, 0.55)" : "2px solid rgba(255, 255, 255, 0.10)",
        borderRadius: 18,
        padding: "12px 18px 14px",
        marginTop: 14
      },
        h("div", {
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: 10
        },
          h("div", { fontSize: 13, fontWeight: 700, letterSpacing: 1.2, color: isBB ? "#facc15" : "#94a3b8" },
            isBB ? `BENCH BOOST ACTIVE (+${model.benchSum} PTS)` : `SUBSTITUTES (${model.benchSum} PTS)`
          ),
          h("div", { fontSize: 13, fontWeight: 700, color: "#00e5ff", letterSpacing: 0.8 }, "FANTASY ADDICTS - @FantasyAddicts")
        ),
        h("div", {
          width: "100%",
          justifyContent: "space-around",
          alignItems: "center",
          gap: 16
        },
          ...benchList.map(pl => renderPlayerCard(pl, getShirt(pl), true))
        )
      )
    );

    const imgRes = new ImageResponse(cardTree, { width: 1080, height: 1340 });
    const pngBytes = await imgRes.arrayBuffer();

    return new Response(pngBytes, {
      status: 200,
      headers: {
        "Content-Type": "image/png",
        "Cache-Control": "public, max-age=60, s-maxage=60"
      }
    });
  } catch (err) {
    return new Response(
      JSON.stringify({
        error: err && err.message ? err.message : String(err),
        stack: err && err.stack ? String(err.stack).split("\n").slice(0, 5) : []
      }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }
}
