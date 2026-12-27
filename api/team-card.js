import { ImageResponse } from "@vercel/og";

export const config = {
  runtime: "edge"
};

const SITE_URL = "https://fantasy-addicts-app.arshama11.workers.dev";
const CHIP_LABELS = {
  wildcard: "WILDCARD",
  freehit: "FREE HIT",
  "3xc": "TRIPLE CAPTAIN",
  bboost: "BENCH BOOST",
  manager: "ASSISTANT MGR"
};

const CLUB_TC_MAP = {
  ARS: 3, AVL: 7, BOU: 91, BRE: 94, BHA: 36, BUR: 90, CHE: 8, COV: 9,
  CRY: 31, EVE: 11, FUL: 54, HUL: 88, IPS: 40, LEE: 2, LEI: 13, LIV: 14,
  LUT: 102, MCI: 43, MID: 25, MUN: 1, NEW: 4, NFO: 17, SHU: 49, SOU: 20,
  SUN: 56, TOT: 6, WBA: 35, WHU: 21, WOL: 39
};

const PHOTO_CANDIDATES = [
  "https://resources.premierleague.com/premierleague25/photos/players/110x140/{c}.png",
  "https://resources.premierleague.com/premierleague/photos/players/110x140/p{c}.png",
  "https://resources.premierleague.com/premierleague/photos/players/250x250/p{c}.png"
];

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

function normName(s) {
  return String(s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ß/g, "ss")
    .replace(/ø/gi, "o")
    .trim()
    .toLowerCase();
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

function cleanTxt(s, maxLen = 22) {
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

function detectMime(u8) {
  if (!u8 || u8.byteLength < 12) return null;
  if (u8[0] === 0x89 && u8[1] === 0x50 && u8[2] === 0x4e && u8[3] === 0x47) return "image/png";
  if (u8[0] === 0xff && u8[1] === 0xd8 && u8[2] === 0xff) return "image/jpeg";
  if (u8[0] === 0x47 && u8[1] === 0x49 && u8[2] === 0x46 && u8[3] === 0x38) return "image/gif";
  return null;
}

async function fetchImageDataUri(url, timeoutMs = 1700) {
  if (!url) return null;
  if (!globalThis.__faImgCache) globalThis.__faImgCache = new Map();
  const cache = globalThis.__faImgCache;
  if (cache.has(url)) return cache.get(url);

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
        "Accept": "image/png,image/jpeg,*/*"
      },
      signal: ctrl.signal
    });
    if (!res.ok) {
      if (res.status === 404 || res.status === 403) cache.set(url, null);
      return null;
    }
    const ab = await res.arrayBuffer();
    if (!ab || ab.byteLength < 100 || ab.byteLength > 750000) return null;
    const u8 = new Uint8Array(ab);
    const mime = detectMime(u8);
    if (!mime) {
      cache.set(url, null);
      return null;
    }
    const uri = `data:${mime};base64,${bytesToBase64(u8)}`;
    if (cache.size > 160) {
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

async function detectLivePhotoTemplates(maps, bypassCache = false) {
  const now = Date.now();
  if (!bypassCache && globalThis.__faTplCache && (now - globalThis.__faTplCache.ts < 15 * 60 * 1000)) {
    return globalThis.__faTplCache.tpls;
  }
  if (maps && Array.isArray(maps.photoTpls) && maps.photoTpls.length > 0 && !bypassCache) {
    const rest = PHOTO_CANDIDATES.filter(t => !maps.photoTpls.includes(t));
    const list = [...maps.photoTpls, ...rest];
    globalThis.__faTplCache = { ts: now, tpls: list };
    return list;
  }
  const probeCode = (maps && (maps.byName["wirtz"] || maps.byName["de cuyper"] || maps.byName["jacquet"] || maps.byName["haaland"])) || 223094;
  const results = await Promise.all(
    PHOTO_CANDIDATES.map(async (tpl) => {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 1400);
      try {
        const r = await fetch(tpl.replace("{c}", String(probeCode)), {
          method: "HEAD",
          headers: { "User-Agent": "Mozilla/5.0" },
          signal: ctrl.signal
        });
        return { tpl, status: r.status, ok: r.ok };
      } catch (e) {
        return { tpl, status: 0, ok: false };
      } finally {
        clearTimeout(timer);
      }
    })
  );
  const working = results.filter(x => x.ok).map(x => x.tpl);
  const finalList = working.length
    ? [...working, "https://resources.premierleague.com/premierleague/photos/players/110x140/p{c}.png"]
    : [
        "https://resources.premierleague.com/premierleague25/photos/players/110x140/{c}.png",
        "https://resources.premierleague.com/premierleague/photos/players/110x140/p{c}.png"
      ];
  globalThis.__faTplCache = { ts: now, tpls: finalList, probeCode, results };
  return finalList;
}

async function getElementPhotoMaps(bypassCache = false) {
  const now = Date.now();
  if (!bypassCache && globalThis.__faElCodeCache && globalThis.__faElCodeCache.count > 0 && (now - globalThis.__faElCodeCache.ts < 5 * 60 * 1000)) {
    return globalThis.__faElCodeCache.data;
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 2500);
  try {
    const bucket = Math.floor(now / 60000);
    const res = await fetch(`${SITE_URL}/data/_fpl_elements.json?v=${bypassCache ? now : bucket}`, {
      headers: { "User-Agent": "FantasyAddictsCard/8.0" },
      signal: ctrl.signal
    });
    if (!res.ok) return globalThis.__faElCodeCache ? globalThis.__faElCodeCache.data : null;
    const data = await res.json();
    const byNameClub = {};
    const byName = {};
    const altByNameClub = {};
    const altByName = {};
    const altByCode = {};
    const elObj = (data && data.el) || {};
    const rawAlts = (data && data.alt_photos && typeof data.alt_photos === "object") ? data.alt_photos : {};
    let totalRows = 0;
    let codeCount = 0;
    let altCount = 0;
    for (const k of Object.keys(elObj)) {
      totalRows++;
      const row = elObj[k];
      if (!Array.isArray(row) || row.length < 6) continue;
      const code = Number(row[5] || 0);
      const nm = String(row[0] || "").trim().toLowerCase();
      const nmA = normName(row[0]);
      const nmShort = nm.slice(0, 14);
      const nmAShort = nmA.slice(0, 14);
      const cl = String(row[2] || "").trim().toUpperCase();
      if (code > 0) {
        codeCount++;
        if (nm) {
          if (cl) {
            byNameClub[`${nm}|${cl}`] = code;
            byNameClub[`${nmShort}|${cl}`] = code;
            byNameClub[`${nmA}|${cl}`] = code;
            byNameClub[`${nmAShort}|${cl}`] = code;
          }
          if (!byName[nm]) byName[nm] = code;
          if (!byName[nmShort]) byName[nmShort] = code;
          if (!byName[nmA]) byName[nmA] = code;
          if (!byName[nmAShort]) byName[nmAShort] = code;
        }
      }
      const altU = String(rawAlts[String(k)] || "").trim();
      if (altU.startsWith("http")) {
        altCount++;
        if (code > 0) altByCode[code] = altU;
        if (nm) {
          if (cl) {
            altByNameClub[`${nm}|${cl}`] = altU;
            altByNameClub[`${nmShort}|${cl}`] = altU;
            altByNameClub[`${nmA}|${cl}`] = altU;
            altByNameClub[`${nmAShort}|${cl}`] = altU;
          }
          if (!altByName[nm]) altByName[nm] = altU;
          if (!altByName[nmShort]) altByName[nmShort] = altU;
          if (!altByName[nmA]) altByName[nmA] = altU;
          if (!altByName[nmAShort]) altByName[nmAShort] = altU;
        }
      }
    }
    const packed = {
      byNameClub,
      byName,
      altByNameClub,
      altByName,
      altByCode,
      totalRows,
      codeCount,
      altCount,
      gw: data && data.gw,
      photoTpls: Array.isArray(data && data.photo_tpls) ? data.photo_tpls : []
    };
    if (codeCount > 0) {
      globalThis.__faElCodeCache = { ts: now, count: codeCount, data: packed };
    }
    return packed;
  } catch (e) {
    return globalThis.__faElCodeCache ? globalThis.__faElCodeCache.data : null;
  } finally {
    clearTimeout(timer);
  }
}

function lookupPlayerPhotoCode(player, maps) {
  if (!player) return 0;
  if (player.code > 0) return Number(player.code);
  if (!maps) return 0;
  const nm = String(player.name || "").trim().toLowerCase();
  const nmA = normName(player.name);
  const cl = String(player.club || "").trim().toUpperCase();
  return Number(
    maps.byNameClub[`${nm}|${cl}`] ||
    maps.byNameClub[`${nmA}|${cl}`] ||
    maps.byName[nm] ||
    maps.byName[nmA] ||
    0
  );
}

function lookupPlayerAltUrl(player, maps) {
  if (!player || !maps) return "";
  const nm = String(player.name || "").trim().toLowerCase();
  const nmA = normName(player.name);
  const cl = String(player.club || "").trim().toUpperCase();
  return String(
    maps.altByNameClub[`${nm}|${cl}`] ||
    maps.altByNameClub[`${nmA}|${cl}`] ||
    (player.photoCode > 0 ? maps.altByCode[player.photoCode] : "") ||
    maps.altByName[nm] ||
    maps.altByName[nmA] ||
    ""
  );
}

async function fetchPlayerCutoutUri(code, tpls, altUrl = "") {
  // [1] Verified alt photo (e.g. ESPN transparent cutout or verified PL folder) FIRST!
  if (altUrl && altUrl.startsWith("http")) {
    const uAlt = await fetchImageDataUri(altUrl, 1700);
    if (uAlt) return uAlt;
  }
  const c = Number(code || 0);
  if (c <= 0) return null;

  // [2] Cross-generation sweep (1 per generation: pl26 -> pl25 -> legacy) so no season is ever skipped!
  const list = [];
  const primary = (tpls && tpls[0]) || "https://resources.premierleague.com/premierleague25/photos/players/110x140/{c}.png";
  list.push(primary);
  const pl25 = (tpls || []).find(t => t.includes("/premierleague25/") && t !== primary) ||
               "https://resources.premierleague.com/premierleague25/photos/players/110x140/{c}.png";
  if (!list.includes(pl25)) list.push(pl25);
  const legacy = (tpls || []).find(t => t.includes("/premierleague/") && t !== primary) ||
                 "https://resources.premierleague.com/premierleague/photos/players/110x140/p{c}.png";
  if (!list.includes(legacy)) list.push(legacy);

  for (let i = 0; i < list.length; i++) {
    const uri = await fetchImageDataUri(list[i].replace("{c}", String(c)), i === 0 ? 1500 : 1100);
    if (uri) return uri;
  }
  return null;
}

function makeFallbackJerseySvg(isGk) {
  const fill = isGk ? "#f59e0b" : "#1e3a5f";
  const stroke = isGk ? "#fde68a" : "#38bdf8";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64"><path d="M18 10l6-4h16l6 4 14 10-6 10-8-4v30H18V26l-8 4-6-10z" fill="${fill}" stroke="${stroke}" stroke-width="2.5"/></svg>`;
  return `data:image/svg+xml;base64,${btoa(svg)}`;
}

function renderPlayerCard(p, imgUri, isBench = false, rowCount = 4) {
  const cardW = isBench ? 156 : (rowCount >= 5 ? 130 : 148);
  const picSize = isBench ? 56 : (rowCount >= 5 ? 58 : 66);

  const ptsBg = isBench
    ? (p.sub === -1 ? "#3b1720" : "#1e293b")
    : (p.shownPts >= 9 ? "#22c55e" : p.shownPts >= 5 ? "#00e5ff" : p.shownPts > 0 ? "#0ea5e9" : "#334155");
  const ptsColor = (!isBench && p.shownPts >= 5) ? "#041017" : "#f8fafc";

  let borderCol = "rgba(255,255,255,0.20)";
  if (p.sub === 1) borderCol = "#22c55e";
  else if (p.sub === -1) borderCol = "#ef4444";
  else if (p.isCap || p.vcPromoted) borderCol = "#facc15";
  else if (p.shownPts >= 9 && !isBench) borderCol = "rgba(34,197,94,0.85)";

  const statBadges = [];
  if (p.sub === 1) {
    statBadges.push(h("div", {
      fontSize: 10, fontWeight: 700, color: "#041017", backgroundColor: "#22c55e",
      padding: "1px 5px", borderRadius: 4
    }, "IN"));
  } else if (p.sub === -1) {
    statBadges.push(h("div", {
      fontSize: 10, fontWeight: 700, color: "#ffffff", backgroundColor: "#ef4444",
      padding: "1px 5px", borderRadius: 4
    }, "OUT"));
  }
  if (p.g > 0) statBadges.push(h("div", {
    fontSize: 10, fontWeight: 700, color: "#041017", backgroundColor: "#4ade80",
    padding: "1px 5px", borderRadius: 4
  }, `G${p.g > 1 ? p.g : ""}`));
  if (p.a > 0) statBadges.push(h("div", {
    fontSize: 10, fontWeight: 700, color: "#041017", backgroundColor: "#38bdf8",
    padding: "1px 5px", borderRadius: 4
  }, `A${p.a > 1 ? p.a : ""}`));
  if (p.b > 0) statBadges.push(h("div", {
    fontSize: 10, fontWeight: 700, color: "#120d02", backgroundColor: "#facc15",
    padding: "1px 5px", borderRadius: 4
  }, `+${p.b}B`));
  if (p.rc > 0) statBadges.push(h("div", {
    fontSize: 10, fontWeight: 700, color: "#fff", backgroundColor: "#ef4444",
    padding: "1px 5px", borderRadius: 4
  }, "RC"));

  let capLabel = "";
  let capIsGold = false;
  if (p.vcPromoted) {
    capLabel = p.mult >= 3 ? "3C" : "VC";
    capIsGold = true;
  } else if (p.isCap && p.sub !== -1 && p.mult >= 2) {
    capLabel = p.mult >= 3 ? "3C" : "C";
    capIsGold = true;
  } else if (p.isVc) {
    capLabel = "V";
  }

  return h("div", {
    position: "relative",
    flexDirection: "column",
    alignItems: "center",
    width: cardW,
    backgroundColor: isBench ? "rgba(10, 18, 29, 0.95)" : "rgba(6, 15, 24, 0.91)",
    border: `2px solid ${borderCol}`,
    borderRadius: 13,
    padding: "8px 6px 6px",
    opacity: p.sub === -1 ? 0.78 : 1
  },
    capLabel ? h("div", {
      position: "absolute",
      top: -9,
      right: -7,
      width: 26,
      height: 26,
      borderRadius: 999,
      backgroundColor: capIsGold ? "#facc15" : "#cbd5e1",
      color: "#090d16",
      fontSize: 12,
      fontWeight: 700,
      alignItems: "center",
      justifyContent: "center",
      border: "2px solid #060b11"
    }, capLabel) : null,

    statBadges.length > 0 ? h("div", {
      position: "absolute",
      top: 5,
      left: 5,
      flexDirection: "column",
      gap: 2
    }, ...statBadges.slice(0, 2)) : null,

    imgNode(imgUri || makeFallbackJerseySvg(p.pos === 1), picSize, picSize, { marginBottom: 3 }),

    h("div", {
      fontSize: rowCount >= 5 ? 13 : 15,
      fontWeight: 700,
      color: "#ffffff",
      textAlign: "center"
    }, cleanTxt(p.name, rowCount >= 5 ? 10 : 12)),

    h("div", {
      fontSize: 11,
      fontWeight: 700,
      color: "#94a3b8",
      marginTop: 1,
      marginBottom: 5
    }, `${p.club || "PL"}${p.mins === 0 ? (p.sub === -1 ? " - DNP" : " - YET") : ` - ${p.mins}'`}`),

    h("div", {
      width: "100%",
      justifyContent: "center",
      alignItems: "center",
      backgroundColor: ptsBg,
      color: ptsColor,
      borderRadius: 7,
      padding: "3px 0",
      fontSize: isBench ? 16 : 19,
      fontWeight: 700
    }, `${p.shownPts}`)
  );
}

function parseCompactFlags(flagStr) {
  const parts = String(flagStr || "").split(",").filter(Boolean);
  let isCap = false, isVc = false, vcPromoted = false, isBench = false, mult = 1, g = 0, a = 0, b = 0, rc = 0, sub = 0;
  for (const tok of parts) {
    if (tok === "3C") { isCap = true; mult = 3; }
    else if (tok === "C") { isCap = true; mult = 2; }
    else if (tok === "V3C") { isVc = true; vcPromoted = true; mult = 3; }
    else if (tok === "VC") { isVc = true; vcPromoted = true; mult = 2; }
    else if (tok === "V") { isVc = true; }
    else if (tok === "B") { isBench = true; mult = 0; }
    else if (tok === "SI") { sub = 1; }
    else if (tok === "SO") { sub = -1; }
    else if (tok === "RC") { rc = 1; }
    else if (tok.startsWith("G")) { g = Number(tok.slice(1)) || 1; }
    else if (tok.startsWith("A")) { a = Number(tok.slice(1)) || 1; }
    else if (tok.startsWith("B") && tok.length > 1) { b = Number(tok.slice(1)) || 1; }
  }
  return { isCap, isVc, vcPromoted, isBench, mult, g, a, b, rc, sub };
}

function buildDemoModel() {
  return {
    teamName: "Arsham FC",
    mgrName: "Arsham Abedini",
    fid: "9173",
    gw: 17,
    isFinal: false,
    netGw: 78,
    hits: 0,
    overallPts: 1146,
    overallRank: 45120,
    chipCode: "3xc",
    benchSum: 6,
    heroCode: 0,
    cards: [
      { name: "Verbruggen", pos: 1, club: "BHA", tc: 36, shownPts: 7, mins: 90, g: 0, a: 0, b: 0, rc: 0, mult: 1, isCap: false, isVc: false, vcPromoted: false, isBench: false, sub: 0 },
      { name: "De Cuyper", pos: 2, club: "BHA", tc: 36, shownPts: 10, mins: 90, g: 1, a: 0, b: 2, rc: 0, mult: 1, isCap: false, isVc: false, vcPromoted: false, isBench: false, sub: 1 },
      { name: "Ajer", pos: 2, club: "BRE", tc: 94, shownPts: 7, mins: 90, g: 0, a: 1, b: 1, rc: 0, mult: 1, isCap: false, isVc: false, vcPromoted: false, isBench: false, sub: 0 },
      { name: "Jacquet", pos: 2, club: "LIV", tc: 14, shownPts: 2, mins: 90, g: 0, a: 0, b: 0, rc: 0, mult: 1, isCap: false, isVc: false, vcPromoted: false, isBench: false, sub: 0 },
      { name: "Rogers", pos: 3, club: "CHE", tc: 8, shownPts: 0, mins: 0, g: 0, a: 0, b: 0, rc: 0, mult: 1, isCap: false, isVc: false, vcPromoted: false, isBench: false, sub: 0 },
      { name: "Wirtz", pos: 3, club: "LIV", tc: 14, shownPts: 1, mins: 90, g: 0, a: 0, b: 0, rc: 0, mult: 1, isCap: false, isVc: false, vcPromoted: false, isBench: false, sub: 0 },
      { name: "Ødegaard", pos: 3, club: "ARS", tc: 3, shownPts: 0, mins: 0, g: 0, a: 0, b: 0, rc: 0, mult: 1, isCap: false, isVc: false, vcPromoted: false, isBench: false, sub: 0 },
      { name: "Groß", pos: 3, club: "BHA", tc: 36, shownPts: 3, mins: 90, g: 0, a: 0, b: 0, rc: 0, mult: 1, isCap: false, isVc: false, vcPromoted: false, isBench: false, sub: 0 },
      { name: "João Pedro", pos: 4, club: "CHE", tc: 8, shownPts: 0, mins: 0, g: 0, a: 0, b: 0, rc: 0, mult: 1, isCap: false, isVc: false, vcPromoted: false, isBench: false, sub: 0 },
      { name: "Thiago", pos: 4, club: "BRE", tc: 94, shownPts: 2, mins: 90, g: 0, a: 0, b: 0, rc: 0, mult: 1, isCap: false, isVc: true, vcPromoted: false, isBench: false, sub: 0 },
      { name: "Haaland", pos: 4, club: "MCI", tc: 43, shownPts: 24, mins: 90, g: 2, a: 0, b: 3, rc: 0, mult: 2, isCap: true, isVc: false, vcPromoted: false, isBench: false, sub: 0 },
      { name: "Raya", pos: 1, club: "ARS", tc: 3, shownPts: 0, mins: 0, g: 0, a: 0, b: 0, rc: 0, mult: 0, isCap: false, isVc: false, vcPromoted: false, isBench: true, sub: 0 },
      { name: "Gabriel", pos: 2, club: "ARS", tc: 3, shownPts: 0, mins: 0, g: 0, a: 0, b: 0, rc: 0, mult: 0, isCap: false, isVc: false, vcPromoted: false, isBench: true, sub: -1 },
      { name: "B.Fernandes", pos: 3, club: "MUN", tc: 1, shownPts: 2, mins: 90, g: 0, a: 0, b: 0, rc: 0, mult: 0, isCap: false, isVc: false, vcPromoted: false, isBench: true, sub: 0 },
      { name: "Barnes", pos: 3, club: "NEW", tc: 4, shownPts: 4, mins: 78, g: 0, a: 1, b: 0, rc: 0, mult: 0, isCap: false, isVc: false, vcPromoted: false, isBench: true, sub: 0 }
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
      vcPromoted: fl.vcPromoted,
      isBench: fl.isBench,
      sub: fl.sub
    };
  });
  return {
    teamName: cleanTxt(rawObj.t || `Team #${rawObj.id || ""}`, 21),
    mgrName: cleanTxt(rawObj.m || "", 24),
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
  const t0 = Date.now();
  try {
    const { searchParams } = new URL(request.url);
    const dParam = searchParams.get("d");
    const isDemo = searchParams.get("demo") === "1";
    const isDebug = searchParams.get("debug") === "1";

    if (isDebug) {
      const maps = await getElementPhotoMaps(true);
      const tpls = await detectLivePhotoTemplates(maps, true);
      const qPlayer = normName(searchParams.get("player") || "");
      let playerCheck = null;
      if (qPlayer && maps) {
        const hitName = Object.keys(maps.byName).find(k => k.includes(qPlayer)) || "";
        const hitCode = hitName ? maps.byName[hitName] : 0;
        const hitAlt = hitName ? (maps.altByName[hitName] || (hitCode ? maps.altByCode[hitCode] : "") || "") : "";
        const plUrl = hitCode ? `https://resources.premierleague.com/premierleague25/photos/players/110x140/${hitCode}.png` : "";
        const [plSt, altSt] = await Promise.all([
          plUrl ? fetch(plUrl, { method: "HEAD", headers: { "User-Agent": "Mozilla/5.0" } }).then(r => r.status).catch(() => 0) : Promise.resolve(0),
          hitAlt ? fetch(hitAlt, { method: "HEAD", headers: { "User-Agent": "Mozilla/5.0" } }).then(r => r.status).catch(() => 0) : Promise.resolve(0)
        ]);
        playerCheck = { query: qPlayer, matched: hitName, code: hitCode, pl25_110x140_status: plSt, alt_url: hitAlt, alt_status: altSt };
      }
      return new Response(JSON.stringify({
        ok: true,
        runtime: "edge-v10",
        elapsed_ms: Date.now() - t0,
        feed_gw: maps ? maps.gw : null,
        total_players_in_feed: maps ? maps.totalRows : 0,
        players_with_photo_code: maps ? maps.codeCount : 0,
        players_with_alt_espn_photo: maps ? maps.altCount : 0,
        probe_code: globalThis.__faTplCache ? globalThis.__faTplCache.probeCode : null,
        selected_templates: tpls.slice(0, 3),
        cdn_probe_matrix: globalThis.__faTplCache ? globalThis.__faTplCache.results : [],
        player_check: playerCheck
      }, null, 2), { status: 200, headers: { "Content-Type": "application/json" } });
    }

    let model = null;
    if (dParam) {
      model = buildModelFromPayload(JSON.parse(fromBase64Url(dParam)));
    } else if (isDemo) {
      model = buildDemoModel();
    } else {
      return new Response(
        JSON.stringify({
          ok: true,
          service: "Fantasy Addicts FPL Card Generator v8 (Edge Runtime • Auto Newest PL Cutouts)",
          test_demo: "/api/team-card?demo=1",
          debug: "/api/team-card?debug=1"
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
        if (c.vcPromoted || (c.isCap && c.sub !== -1)) captainObj = c;
        if (!topScorerObj || c.shownPts > topScorerObj.shownPts) topScorerObj = c;
      }
    }

    const heroPlayer = (topScorerObj && topScorerObj.shownPts >= 7)
      ? topScorerObj
      : (captainObj || topScorerObj || model.cards[0] || null);
    const heroLabel = (heroPlayer && topScorerObj && heroPlayer === topScorerObj && !heroPlayer.isCap && !heroPlayer.vcPromoted && topScorerObj.shownPts >= 7)
      ? "STAR OF GW"
      : "CAPTAIN";

    const codeMaps = await getElementPhotoMaps();
    const liveTpls = await detectLivePhotoTemplates(codeMaps);
    for (const c of model.cards) {
      c.photoCode = lookupPlayerPhotoCode(c, codeMaps);
      c.altUrl = lookupPlayerAltUrl(c, codeMaps);
      c.faceKey = c.altUrl || (c.photoCode > 0 ? String(c.photoCode) : "");
    }
    const resolvedHeroCode = model.heroCode > 0 ? model.heroCode : (heroPlayer ? (heroPlayer.photoCode || 0) : 0);
    const resolvedHeroAlt = heroPlayer ? (heroPlayer.altUrl || "") : (resolvedHeroCode > 0 && codeMaps ? (codeMaps.altByCode[resolvedHeroCode] || "") : "");
    const resolvedHeroKey = resolvedHeroAlt || (resolvedHeroCode > 0 ? String(resolvedHeroCode) : "");

    // Phase 1: Fetch ONLY unique player cutout photos (altUrl / ESPN or cross-gen PL CDN) in parallel
    const uniqueTargets = new Map();
    for (const c of model.cards) {
      if (c.faceKey && !uniqueTargets.has(c.faceKey)) {
        uniqueTargets.set(c.faceKey, { code: c.photoCode, altUrl: c.altUrl });
      }
    }
    if (resolvedHeroKey && !uniqueTargets.has(resolvedHeroKey)) {
      uniqueTargets.set(resolvedHeroKey, { code: resolvedHeroCode, altUrl: resolvedHeroAlt });
    }

    const faceMap = {};
    await Promise.all(Array.from(uniqueTargets.entries()).map(async ([fkey, meta]) => {
      faceMap[fkey] = await fetchPlayerCutoutUri(meta.code, liveTpls, meta.altUrl);
    }));

    // Phase 2: Fallback club shirts ONLY for players whose face photo was unavailable
    const missingShirtKeys = new Set();
    for (const c of model.cards) {
      if (!(c.faceKey && faceMap[c.faceKey]) && c.tc > 0) {
        missingShirtKeys.add(`${c.tc}_${c.pos === 1 ? 1 : 0}`);
      }
    }
    const shirtMap = {};
    if (missingShirtKeys.size > 0) {
      await Promise.all(Array.from(missingShirtKeys).map(async (k) => {
        const [tc, isGk] = k.split("_");
        shirtMap[k] = await fetchImageDataUri(`${SITE_URL}/assets/shirts/shirt_${tc}${isGk === "1" ? "_1" : ""}.png`, 1300);
      }));
    }

    const heroPhotoUri = (resolvedHeroKey && faceMap[resolvedHeroKey]) ? faceMap[resolvedHeroKey] : null;
    const getPlayerPic = (c) => (c.faceKey && faceMap[c.faceKey])
      ? faceMap[c.faceKey]
      : (shirtMap[`${c.tc}_${c.pos === 1 ? 1 : 0}`] || null);

    const formationRows = [1, 2, 3, 4].filter(p => startersByPos[p].length > 0);
    const chipName = CHIP_LABELS[model.chipCode] || "";
    const isBB = model.chipCode === "bboost";

    const cardTree = h("div", {
      width: 760,
      height: 1260,
      flexDirection: "column",
      backgroundColor: "#060e1a",
      backgroundImage: "linear-gradient(160deg, #060e1a 0%, #0a1829 45%, #06121c 100%)",
      color: "#f8fafc",
      padding: "18px 18px 16px"
    },
      h("div", {
        width: "100%",
        flexDirection: "column",
        backgroundColor: "#0c1c30",
        backgroundImage: "linear-gradient(135deg, rgba(16, 33, 54, 0.96), rgba(8, 17, 30, 0.98))",
        border: "2px solid rgba(0, 229, 255, 0.40)",
        borderRadius: 20,
        padding: "14px 16px",
        marginBottom: 12
      },
        h("div", {
          width: "100%",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: 12
        },
          h("div", { flexDirection: "column", width: 496 },
            h("div", { alignItems: "center", gap: 8, marginBottom: 6 },
              h("div", {
                fontSize: 12, fontWeight: 700, letterSpacing: 0.8,
                color: model.isFinal ? "#041017" : "#25e4a7",
                backgroundColor: model.isFinal ? "#facc15" : "rgba(37, 228, 167, 0.16)",
                border: model.isFinal ? "1px solid #facc15" : "1px solid rgba(37, 228, 167, 0.45)",
                borderRadius: 999, padding: "3px 10px"
              }, `GW ${model.gw} - ${model.isFinal ? "FINAL" : "LIVE"}`),

              chipName ? h("div", {
                fontSize: 12, fontWeight: 700, color: "#120d02",
                backgroundColor: "#f59e0b", borderRadius: 999, padding: "3px 10px"
              }, chipName) : null,

              model.fid ? h("div", { fontSize: 12, fontWeight: 700, color: "#64748b" }, `ID ${model.fid}`) : null
            ),

            h("div", { fontSize: 31, fontWeight: 700, color: "#ffffff", lineHeight: 1.08 }, model.teamName),
            h("div", { fontSize: 15, fontWeight: 500, color: "#94a3b8", marginTop: 4 }, model.mgrName || "Fantasy Addicts Manager")
          ),

          heroPlayer ? h("div", {
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "flex-end",
            width: 178,
            height: 132,
            backgroundColor: "#0a1c2e",
            backgroundImage: "linear-gradient(180deg, rgba(0, 229, 255, 0.14) 0%, rgba(6, 15, 24, 0.94) 100%)",
            border: "1.5px solid rgba(250, 204, 21, 0.58)",
            borderRadius: 15,
            padding: "6px 7px 6px",
            position: "relative",
            overflow: "hidden"
          },
            h("div", {
              position: "absolute", top: 5, left: 6,
              fontSize: 9, fontWeight: 700, color: "#120d02",
              backgroundColor: "#facc15", borderRadius: 5, padding: "2px 6px"
            }, heroLabel),

            h("div", {
              position: "absolute", top: 5, right: 6,
              fontSize: 11, fontWeight: 700, color: "#25e4a7",
              backgroundColor: "rgba(6, 14, 22, 0.88)", borderRadius: 5, padding: "2px 6px"
            }, `${heroPlayer.shownPts} pts`),

            imgNode(
              heroPhotoUri || getPlayerPic(heroPlayer) || makeFallbackJerseySvg(heroPlayer.pos === 1),
              82,
              82,
              { marginTop: 14 }
            ),

            h("div", {
              width: "100%",
              justifyContent: "center",
              backgroundColor: "rgba(4, 10, 18, 0.92)",
              borderRadius: 6,
              padding: "3px 5px",
              fontSize: 12,
              fontWeight: 700,
              color: "#ffffff",
              marginTop: 2
            }, `${cleanTxt(heroPlayer.name, 11)} (${heroPlayer.club || "PL"})`)
          ) : null
        ),

        h("div", { width: "100%", justifyContent: "space-between", gap: 10 },
          h("div", {
            flex: 1, flexDirection: "column", alignItems: "center", justifyContent: "center",
            backgroundColor: "rgba(0, 229, 255, 0.12)",
            border: "1.5px solid rgba(0, 229, 255, 0.45)",
            borderRadius: 12, padding: "7px 10px"
          },
            h("div", { fontSize: 11, fontWeight: 700, color: "#7dd3fc", letterSpacing: 0.7 }, model.hits > 0 ? `GW SCORE (-${model.hits})` : "GW SCORE"),
            h("div", { fontSize: 28, fontWeight: 700, color: "#00e5ff", lineHeight: 1.1 }, `${model.netGw}`)
          ),

          h("div", {
            flex: 1, flexDirection: "column", alignItems: "center", justifyContent: "center",
            backgroundColor: "rgba(255, 255, 255, 0.05)",
            border: "1.5px solid rgba(255, 255, 255, 0.14)",
            borderRadius: 12, padding: "7px 10px"
          },
            h("div", { fontSize: 11, fontWeight: 700, color: "#94a3b8", letterSpacing: 0.7 }, "OVERALL PTS"),
            h("div", { fontSize: 26, fontWeight: 700, color: "#ffffff", lineHeight: 1.1 }, fmtNum(model.overallPts))
          ),

          h("div", {
            flex: 1, flexDirection: "column", alignItems: "center", justifyContent: "center",
            backgroundColor: "rgba(250, 204, 21, 0.10)",
            border: "1.5px solid rgba(250, 204, 21, 0.38)",
            borderRadius: 12, padding: "7px 10px"
          },
            h("div", { fontSize: 11, fontWeight: 700, color: "#fde047", letterSpacing: 0.7 }, "OVERALL RANK"),
            h("div", { fontSize: 26, fontWeight: 700, color: "#facc15", lineHeight: 1.1 }, `#${fmtNum(model.overallRank)}`)
          )
        )
      ),

      h("div", {
        width: "100%",
        flex: 1,
        flexDirection: "column",
        justifyContent: "space-around",
        alignItems: "center",
        backgroundColor: "#0b4a34",
        backgroundImage: "linear-gradient(180deg, #0b4a34 0%, #0e5c41 25%, #0b4a34 50%, #0e5c41 75%, #0a422f 100%)",
        border: "2px solid rgba(52, 211, 153, 0.45)",
        borderRadius: 20,
        padding: "14px 10px",
        position: "relative",
        overflow: "hidden"
      },
        h("div", {
          position: "absolute", top: "50%", left: 0, right: 0, height: 2,
          backgroundColor: "rgba(255, 255, 255, 0.16)"
        }),
        h("div", {
          position: "absolute", top: "50%", left: "50%",
          width: 140, height: 140, marginLeft: -70, marginTop: -70,
          borderRadius: 999, border: "2px solid rgba(255, 255, 255, 0.16)"
        }),
        h("div", {
          position: "absolute", top: 0, left: "50%",
          width: 280, height: 82, marginLeft: -140,
          borderLeft: "2px solid rgba(255, 255, 255, 0.16)",
          borderRight: "2px solid rgba(255, 255, 255, 0.16)",
          borderBottom: "2px solid rgba(255, 255, 255, 0.16)"
        }),
        h("div", {
          position: "absolute", bottom: 0, left: "50%",
          width: 280, height: 82, marginLeft: -140,
          borderLeft: "2px solid rgba(255, 255, 255, 0.16)",
          borderRight: "2px solid rgba(255, 255, 255, 0.16)",
          borderTop: "2px solid rgba(255, 255, 255, 0.16)"
        }),

        ...formationRows.map(posId => {
          const cnt = startersByPos[posId].length;
          return h("div", {
            width: "100%",
            justifyContent: "center",
            alignItems: "center",
            gap: cnt >= 5 ? 10 : (cnt === 4 ? 14 : 22)
          },
            ...startersByPos[posId].map(pl => renderPlayerCard(pl, getPlayerPic(pl), false, cnt))
          );
        })
      ),

      h("div", {
        width: "100%",
        flexDirection: "column",
        backgroundColor: isBB ? "rgba(245, 158, 11, 0.12)" : "rgba(10, 19, 31, 0.96)",
        border: isBB ? "2px solid rgba(250, 204, 21, 0.55)" : "2px solid rgba(255, 255, 255, 0.12)",
        borderRadius: 16,
        padding: "10px 12px 12px",
        marginTop: 12
      },
        h("div", {
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: 8
        },
          h("div", { fontSize: 12, fontWeight: 700, letterSpacing: 1, color: isBB ? "#facc15" : "#94a3b8" },
            isBB ? `BENCH BOOST ACTIVE (+${model.benchSum} PTS)` : `SUBSTITUTES (${model.benchSum} PTS)`
          ),
          h("div", { fontSize: 12, fontWeight: 700, color: "#00e5ff", letterSpacing: 0.7 }, "FANTASY ADDICTS - @FantasyAddicts")
        ),
        h("div", {
          width: "100%",
          justifyContent: "space-around",
          alignItems: "center",
          gap: 10
        },
          ...benchList.map(pl => renderPlayerCard(pl, getPlayerPic(pl), true, 4))
        )
      )
    );

    const imgRes = new ImageResponse(cardTree, { width: 760, height: 1260 });
    const pngBytes = await imgRes.arrayBuffer();

    return new Response(pngBytes, {
      status: 200,
      headers: {
        "Content-Type": "image/png",
        "Content-Length": String(pngBytes.byteLength),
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
