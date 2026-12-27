import { ImageResponse } from "@vercel/og";

const FPL_BASE = "https://fantasy.premierleague.com/api";
const SITE_URL = "https://fantasy-addicts-app.arshama11.workers.dev";
const FPL_HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
  "Accept": "application/json"
};

const CHIP_LABELS = {
  wildcard: "WILDCARD",
  freehit: "FREE HIT",
  "3xc": "TRIPLE CAPTAIN",
  bboost: "BENCH BOOST",
  manager: "ASSISTANT MGR"
};

// Satori-safe VNode builder (every div automatically gets display: "flex")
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
  return out.length > maxLen ? out.slice(0, maxLen - 1) + "…" : out;
}

function fmtNum(n) {
  const x = Number(n);
  if (!Number.isFinite(x) || x <= 0) return "-";
  return x.toLocaleString("en-US");
}

async function fetchJson(url, timeoutMs = 7000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { headers: FPL_HEADERS, signal: ctrl.signal });
    if (!res.ok) return null;
    return await res.json();
  } catch (e) {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchImageDataUri(url, timeoutMs = 2800) {
  if (!url) return null;
  if (!globalThis.__faImgCache) globalThis.__faImgCache = new Map();
  const cache = globalThis.__faImgCache;
  if (cache.has(url)) return cache.get(url);

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": FPL_HEADERS["User-Agent"] },
      signal: ctrl.signal
    });
    if (!res.ok) {
      cache.set(url, null);
      return null;
    }
    const ctype = (res.headers.get("content-type") || "image/png").split(";")[0].trim();
    if (!ctype.startsWith("image/")) {
      cache.set(url, null);
      return null;
    }
    const ab = await res.arrayBuffer();
    if (!ab || ab.byteLength < 100 || ab.byteLength > 1500000) {
      cache.set(url, null);
      return null;
    }
    const b64 = Buffer.from(ab).toString("base64");
    const uri = `data:${ctype};base64,${b64}`;
    if (cache.size > 350) {
      const firstKey = cache.keys().next().value;
      cache.delete(firstKey);
    }
    cache.set(url, uri);
    return uri;
  } catch (e) {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function loadFonts() {
  if (globalThis.__faFonts) return globalThis.__faFonts;
  const specs = [
    { name: "Inter", weight: 500, url: "https://cdn.jsdelivr.net/fontsource/fonts/inter@latest/latin-500-normal.woff" },
    { name: "Inter", weight: 700, url: "https://cdn.jsdelivr.net/fontsource/fonts/inter@latest/latin-700-normal.woff" },
    { name: "Inter", weight: 800, url: "https://cdn.jsdelivr.net/fontsource/fonts/inter@latest/latin-800-normal.woff" }
  ];
  const loaded = [];
  await Promise.all(specs.map(async (sp) => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 3500);
    try {
      const r = await fetch(sp.url, { signal: ctrl.signal });
      if (r.ok) {
        const data = await r.arrayBuffer();
        if (data && data.byteLength > 1000) {
          loaded.push({ name: sp.name, data, weight: sp.weight, style: "normal" });
        }
      }
    } catch (e) {} finally {
      clearTimeout(timer);
    }
  }));
  if (loaded.length > 0) globalThis.__faFonts = loaded;
  return loaded;
}

async function getBootstrapCached() {
  const now = Date.now();
  if (globalThis.__faBootCache && (now - globalThis.__faBootCache.ts < 10 * 60 * 1000)) {
    return globalThis.__faBootCache.data;
  }
  const boot = await fetchJson(`${FPL_BASE}/bootstrap-static/`, 8000);
  if (boot && Array.isArray(boot.elements) && Array.isArray(boot.teams)) {
    const teamById = {};
    for (const t of boot.teams) {
      teamById[t.id] = { short: t.short_name || "", code: t.code || 0, name: t.name || "" };
    }
    const elById = {};
    for (const el of boot.elements) {
      const ti = teamById[el.team] || { short: "", code: 0 };
      elById[el.id] = {
        n: el.web_name || `#${el.id}`,
        p: Number(el.element_type || 3),
        t: ti.short,
        tc: Number(el.team_code || ti.code || 0),
        code: Number(el.code || 0)
      };
    }
    const eventsById = {};
    let currentGw = 1;
    for (const ev of (boot.events || [])) {
      eventsById[ev.id] = { finished: Boolean(ev.finished), data_checked: Boolean(ev.data_checked) };
      if (ev.is_current) currentGw = Number(ev.id);
    }
    const packed = { elById, teamById, eventsById, currentGw };
    globalThis.__faBootCache = { ts: now, data: packed };
    return packed;
  }
  return globalThis.__faBootCache ? globalThis.__faBootCache.data : null;
}

function makeFallbackJerseySvg(isGk) {
  const fill = isGk ? "#f59e0b" : "#1e3a5f";
  const stroke = isGk ? "#fde68a" : "#38bdf8";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64"><path d="M18 10l6-4h16l6 4 14 10-6 10-8-4v30H18V26l-8 4-6-10z" fill="${fill}" stroke="${stroke}" stroke-width="2.5"/></svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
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
    fontSize: 11, fontWeight: 800, color: "#041017", backgroundColor: "#4ade80",
    padding: "1px 5px", borderRadius: 4
  }, `G${p.g > 1 ? p.g : ""}`));
  if (p.a > 0) statBadges.push(h("div", {
    fontSize: 11, fontWeight: 800, color: "#041017", backgroundColor: "#38bdf8",
    padding: "1px 5px", borderRadius: 4
  }, `A${p.a > 1 ? p.a : ""}`));
  if (p.b > 0) statBadges.push(h("div", {
    fontSize: 11, fontWeight: 800, color: "#120d02", backgroundColor: "#facc15",
    padding: "1px 5px", borderRadius: 4
  }, `+${p.b}B`));
  if (p.rc > 0) statBadges.push(h("div", {
    fontSize: 11, fontWeight: 800, color: "#fff", backgroundColor: "#ef4444",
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
    padding: "10px 8px 8px",
    boxShadow: "0 8px 20px rgba(0, 0, 0, 0.45)"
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
      fontWeight: 800,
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
      fontWeight: 800,
      color: "#ffffff",
      textAlign: "center",
      maxWidth: "100%",
      overflow: "hidden",
      whiteSpace: "nowrap"
    }, cleanTxt(p.name, 13)),

    h("div", {
      fontSize: 11,
      fontWeight: 700,
      color: "#94a3b8",
      marginTop: 1,
      marginBottom: 6
    }, `${p.club || "PL"}${p.mins === 0 ? " • YET" : ` • ${p.mins}'`}`),

    h("div", {
      width: "100%",
      justifyContent: "center",
      alignItems: "center",
      backgroundColor: ptsBg,
      color: ptsColor,
      borderRadius: 8,
      padding: "4px 0",
      fontSize: isBench ? 16 : 18,
      fontWeight: 800
    }, `${p.shownPts}`)
  );
}

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const fid = String(searchParams.get("id") || "").replace(/\D+/g, "");
    if (!fid) {
      return new Response(
        JSON.stringify({ ok: true, service: "Fantasy Addicts FPL Card Generator", usage: "/api/team-card?id=ENTRY_ID" }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    const [boot, entry, fonts] = await Promise.all([
      getBootstrapCached(),
      fetchJson(`${FPL_BASE}/entry/${fid}/`, 7000),
      loadFonts()
    ]);

    if (!entry) {
      return new Response("Entry not found on FPL API", { status: 404 });
    }

    const gwParam = Number(searchParams.get("gw") || 0);
    const gw = gwParam > 0 ? gwParam : Number(entry.current_event || (boot && boot.currentGw) || 1);

    const [picksObj, liveObj] = await Promise.all([
      fetchJson(`${FPL_BASE}/entry/${fid}/event/${gw}/picks/`, 7000),
      fetchJson(`${FPL_BASE}/event/${gw}/live/`, 7000)
    ]);

    if (!picksObj || !Array.isArray(picksObj.picks) || picksObj.picks.length === 0) {
      return new Response("Squad picks unavailable for this GW", { status: 404 });
    }

    const liveMap = {};
    if (liveObj && Array.isArray(liveObj.elements)) {
      for (const el of liveObj.elements) {
        const st = el.stats || {};
        liveMap[el.id] = {
          pts: Number(st.total_points || 0),
          mins: Number(st.minutes || 0),
          g: Number(st.goals_scored || 0),
          a: Number(st.assists || 0),
          b: Number(st.bonus || 0),
          rc: Number(st.red_cards || 0)
        };
      }
    }

    const elById = (boot && boot.elById) || {};
    const sortedPicks = picksObj.picks.slice().sort((a, b) => Number(a.position) - Number(b.position));
    const startersByPos = { 1: [], 2: [], 3: [], 4: [] };
    const benchList = [];

    let liveSum = 0;
    let benchSum = 0;
    let captainObj = null;
    let topScorerObj = null;

    const allCards = [];
    for (const pk of sortedPicks) {
      const eid = Number(pk.element);
      const meta = elById[eid] || { n: `#${eid}`, p: pk.position === 1 || pk.position === 12 ? 1 : 3, t: "", tc: 0, code: 0 };
      const ls = liveMap[eid] || { pts: 0, mins: 0, g: 0, a: 0, b: 0, rc: 0 };
      const mult = Number(pk.multiplier || 0);
      const isBench = Number(pk.position) > 11;
      const shownPts = isBench ? ls.pts : (mult > 0 ? ls.pts * mult : ls.pts);

      if (mult > 0) liveSum += ls.pts * mult;
      if (isBench) benchSum += ls.pts;

      const card = {
        id: eid,
        name: meta.n,
        pos: meta.p,
        club: meta.t,
        tc: meta.tc,
        code: meta.code,
        basePts: ls.pts,
        shownPts,
        mins: ls.mins,
        g: ls.g,
        a: ls.a,
        b: ls.b,
        rc: ls.rc,
        mult,
        isCap: Boolean(pk.is_captain),
        isVc: Boolean(pk.is_vice_captain),
        isBench
      };
      allCards.push(card);

      if (isBench) {
        benchList.push(card);
      } else {
        (startersByPos[card.pos] || startersByPos[3]).push(card);
        if (card.isCap) captainObj = card;
        if (!topScorerObj || card.shownPts > topScorerObj.shownPts) topScorerObj = card;
      }
    }

    const heroPlayer = (topScorerObj && topScorerObj.shownPts >= 7) ? topScorerObj : (captainObj || topScorerObj || allCards[0]);
    const heroLabel = (heroPlayer && topScorerObj && heroPlayer.id === topScorerObj.id && !heroPlayer.isCap && topScorerObj.shownPts >= 7)
      ? "STAR OF GW"
      : "CAPTAIN";

    const shirtKeySet = new Set();
    for (const c of allCards) {
      if (c.tc > 0) shirtKeySet.add(`${c.tc}_${c.pos === 1 ? 1 : 0}`);
    }

    const shirtMap = {};
    const fetchTasks = Array.from(shirtKeySet).map(async (k) => {
      const [tc, isGk] = k.split("_");
      const url = `${SITE_URL}/assets/shirts/shirt_${tc}${isGk === "1" ? "_1" : ""}.png`;
      shirtMap[k] = await fetchImageDataUri(url, 2500);
    });

    let heroPhotoUri = null;
    if (heroPlayer && heroPlayer.code > 0) {
      fetchTasks.push((async () => {
        heroPhotoUri = await fetchImageDataUri(
          `https://resources.premierleague.com/premierleague/photos/players/250x250/p${heroPlayer.code}.png`,
          2800
        );
        if (!heroPhotoUri) {
          heroPhotoUri = await fetchImageDataUri(
            `https://resources.premierleague.com/premierleague/photos/players/110x140/p${heroPlayer.code}.png`,
            2200
          );
        }
      })());
    }
    await Promise.all(fetchTasks);

    const eh = picksObj.entry_history || {};
    const hits = Number(eh.event_transfers_cost || 0);
    const officialRaw = Number(eh.points || 0);
    const usedRaw = liveSum > 0 ? Math.max(officialRaw, liveSum) : officialRaw;
    const netGw = usedRaw - hits;
    let overallPts = Number(eh.total_points || entry.summary_overall_points || 0);
    if (usedRaw > officialRaw) overallPts += (usedRaw - officialRaw);
    const overallRank = eh.overall_rank || entry.summary_overall_rank || 0;

    const evMeta = boot && boot.eventsById ? boot.eventsById[gw] : null;
    const isFinal = Boolean(evMeta && evMeta.finished && evMeta.data_checked);
    const chipCode = String(picksObj.active_chip || "").toLowerCase();
    const chipName = CHIP_LABELS[chipCode] || "";
    const isBB = chipCode === "bboost";

    const teamName = cleanTxt(entry.name || `Team #${fid}`, 24);
    const mgrName = cleanTxt(`${entry.player_first_name || ""} ${entry.player_last_name || ""}`.trim() || `ID ${fid}`, 26);

    const getShirt = (c) => shirtMap[`${c.tc}_${c.pos === 1 ? 1 : 0}`] || null;
    const formationRows = [1, 2, 3, 4].filter(p => startersByPos[p].length > 0);

    const cardTree = h("div", {
      width: 1080,
      height: 1340,
      flexDirection: "column",
      background: "linear-gradient(160deg, #060e1a 0%, #0a1829 45%, #06121c 100%)",
      color: "#f8fafc",
      fontFamily: fonts.length ? "Inter" : "sans-serif",
      padding: "26px 30px 22px"
    },
      h("div", {
        width: "100%",
        height: 220,
        justifyContent: "space-between",
        alignItems: "center",
        background: "linear-gradient(135deg, rgba(16, 33, 54, 0.96), rgba(8, 17, 30, 0.98))",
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
                fontSize: 13, fontWeight: 800, letterSpacing: 1,
                color: isFinal ? "#041017" : "#25e4a7",
                backgroundColor: isFinal ? "#facc15" : "rgba(37, 228, 167, 0.16)",
                border: isFinal ? "1px solid #facc15" : "1px solid rgba(37, 228, 167, 0.45)",
                borderRadius: 999, padding: "4px 12px"
              }, `GW ${gw} • ${isFinal ? "FINAL" : "LIVE"}`),

              chipName ? h("div", {
                fontSize: 13, fontWeight: 800, color: "#120d02",
                backgroundColor: "#f59e0b", borderRadius: 999, padding: "4px 12px"
              }, chipName) : null,

              h("div", { fontSize: 13, fontWeight: 700, color: "#64748b" }, `ID ${fid}`)
            ),

            h("div", { fontSize: 34, fontWeight: 800, color: "#ffffff", lineHeight: 1.08 }, teamName),
            h("div", { fontSize: 16, fontWeight: 500, color: "#94a3b8", marginTop: 3 }, mgrName)
          ),

          h("div", { gap: 12, marginTop: 10 },
            h("div", {
              flexDirection: "column", justifyContent: "center",
              backgroundColor: "rgba(0, 229, 255, 0.12)",
              border: "1.5px solid rgba(0, 229, 255, 0.45)",
              borderRadius: 14, padding: "8px 18px", minWidth: 165
            },
              h("div", { fontSize: 11, fontWeight: 800, color: "#7dd3fc", letterSpacing: 0.8 }, hits > 0 ? `GW SCORE (-${hits})` : "GW SCORE"),
              h("div", { fontSize: 30, fontWeight: 800, color: "#00e5ff", lineHeight: 1.1 }, `${netGw}`)
            ),

            h("div", {
              flexDirection: "column", justifyContent: "center",
              backgroundColor: "rgba(255, 255, 255, 0.05)",
              border: "1.5px solid rgba(255, 255, 255, 0.12)",
              borderRadius: 14, padding: "8px 18px", minWidth: 175
            },
              h("div", { fontSize: 11, fontWeight: 800, color: "#94a3b8", letterSpacing: 0.8 }, "OVERALL PTS"),
              h("div", { fontSize: 28, fontWeight: 800, color: "#ffffff", lineHeight: 1.1 }, fmtNum(overallPts))
            ),

            h("div", {
              flexDirection: "column", justifyContent: "center",
              backgroundColor: "rgba(250, 204, 21, 0.09)",
              border: "1.5px solid rgba(250, 204, 21, 0.35)",
              borderRadius: 14, padding: "8px 18px", minWidth: 215
            },
              h("div", { fontSize: 11, fontWeight: 800, color: "#fde047", letterSpacing: 0.8 }, "OVERALL RANK"),
              h("div", { fontSize: 28, fontWeight: 800, color: "#facc15", lineHeight: 1.1 }, `#${fmtNum(overallRank)}`)
            )
          )
        ),

        heroPlayer ? h("div", {
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "flex-end",
          width: 220,
          height: 192,
          background: "linear-gradient(180deg, rgba(0, 229, 255, 0.14) 0%, rgba(6, 15, 24, 0.92) 100%)",
          border: "1.5px solid rgba(250, 204, 21, 0.55)",
          borderRadius: 18,
          padding: "8px 10px 8px",
          position: "relative",
          overflow: "hidden"
        },
          h("div", {
            position: "absolute", top: 7, left: 8,
            fontSize: 10, fontWeight: 800, color: "#120d02",
            backgroundColor: "#facc15", borderRadius: 6, padding: "2px 7px"
          }, heroLabel),

          h("div", {
            position: "absolute", top: 7, right: 8,
            fontSize: 13, fontWeight: 800, color: "#25e4a7",
            backgroundColor: "rgba(6, 14, 22, 0.88)", borderRadius: 6, padding: "2px 7px"
          }, `${heroPlayer.shownPts} pts`),

          imgNode(
            heroPhotoUri || getShirt(heroPlayer) || makeFallbackJerseySvg(heroPlayer.pos === 1),
            heroPhotoUri ? 132 : 90,
            heroPhotoUri ? 132 : 104,
            { marginTop: 18 }
          ),

          h("div", {
            width: "100%",
            justifyContent: "center",
            backgroundColor: "rgba(4, 10, 18, 0.92)",
            borderRadius: 8,
            padding: "4px 6px",
            fontSize: 14,
            fontWeight: 800,
            color: "#ffffff",
            marginTop: 2
          }, `${cleanTxt(heroPlayer.name, 13)} (${heroPlayer.club || "PL"})`)
        ) : null
      ),

      h("div", {
        width: "100%",
        flex: 1,
        flexDirection: "column",
        justifyContent: "space-evenly",
        alignItems: "center",
        background: "linear-gradient(180deg, #0b4a34 0%, #0e5c41 25%, #0b4a34 50%, #0e5c41 75%, #0a422f 100%)",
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
          h("div", { fontSize: 13, fontWeight: 800, letterSpacing: 1.2, color: isBB ? "#facc15" : "#94a3b8" },
            isBB ? `BENCH BOOST ACTIVE (+${benchSum} PTS)` : `SUBSTITUTES (${benchSum} PTS)`
          ),
          h("div", { fontSize: 13, fontWeight: 800, color: "#00e5ff", letterSpacing: 0.8 }, "FANTASY ADDICTS • @FantasyAddicts")
        ),
        h("div", {
          width: "100%",
          justifyContent: "space-evenly",
          alignItems: "center",
          gap: 16
        },
          ...benchList.map(pl => renderPlayerCard(pl, getShirt(pl), true))
        )
      )
    );

    const imgRes = new ImageResponse(cardTree, {
      width: 1080,
      height: 1340,
      fonts: fonts.length ? fonts : undefined
    });

    imgRes.headers.set("Cache-Control", "public, max-age=30, s-maxage=30");
    return imgRes;
  } catch (err) {
    return new Response(`Card Error: ${err && err.message ? err.message : String(err)}`, { status: 500 });
  }
}
