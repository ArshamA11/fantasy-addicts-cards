export const config = {
  runtime: "edge"
};

const GH_OWNER = "ArshamA11";
const GH_REPO = "fantasy-addicts-app";
const GH_BRANCH = "main";
const DEFAULT_BOT_KEY = "fa_autosync_91732457_k8x2m9p4";

function jsonRes(obj, status = 200) {
  return new Response(JSON.stringify(obj, null, 2), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store, no-cache, must-revalidate"
    }
  });
}

function utf8ToBase64(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = "";
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

function base64ToUtf8(b64) {
  const clean = String(b64 || "").replace(/\s+/g, "");
  const bin = atob(clean);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return new TextDecoder("utf-8").decode(bytes);
}

async function fetchGithubFile(path, ghToken) {
  const url = `https://api.github.com/repos/${GH_OWNER}/${GH_REPO}/contents/${path}?ref=${GH_BRANCH}`;
  const r = await fetch(url, {
    headers: {
      "Accept": "application/vnd.github+json",
      "Authorization": `Bearer ${ghToken}`,
      "User-Agent": "FantasyAddictsBotSync/1.0"
    },
    cache: "no-store"
  });
  if (r.status === 404) return { exists: false, sha: null, data: null };
  if (!r.ok) return { error: `GET HTTP ${r.status}` };
  const j = await r.json();
  let parsed = null;
  try {
    parsed = JSON.parse(base64ToUtf8(j.content || ""));
  } catch (_) {
    parsed = null;
  }
  return { exists: true, sha: j.sha || null, data: parsed };
}

async function putGithubFile(path, contentObj, sha, message, ghToken) {
  const url = `https://api.github.com/repos/${GH_OWNER}/${GH_REPO}/contents/${path}`;
  const body = {
    message,
    content: utf8ToBase64(JSON.stringify(contentObj, null, 2)),
    branch: GH_BRANCH
  };
  if (sha) body.sha = sha;
  const r = await fetch(url, {
    method: "PUT",
    headers: {
      "Accept": "application/vnd.github+json",
      "Authorization": `Bearer ${ghToken}`,
      "User-Agent": "FantasyAddictsBotSync/1.0",
      "Content-Type": "application/json"
    },
    body: JSON.stringify(body)
  });
  if (r.ok) return { ok: true, status: r.status };
  const txt = (await r.text()).slice(0, 220);
  return { ok: false, status: r.status, text: txt };
}

export default async function handler(req) {
  const u = new URL(req.url);

  if (req.method === "GET") {
    return jsonRes({
      ok: true,
      service: "fantasy-addicts-bot-sync-save",
      has_env_pat: Boolean(process.env.GITHUB_PAT),
      usage: "POST JSON { kind: 'gold'|'royal', gw, chips|arranges }"
    }, 200);
  }

  if (req.method !== "POST") {
    return jsonRes({ ok: false, error: "Method not allowed" }, 405);
  }

  const expectedKey = String(process.env.BOT_SYNC_KEY || DEFAULT_BOT_KEY).trim();
  const botKey = String(req.headers.get("x-bot-key") || u.searchParams.get("key") || "").trim();
  const authHeader = String(req.headers.get("authorization") || "").trim();
  const headerToken = authHeader.toLowerCase().startsWith("bearer ") ? authHeader.slice(7).trim() : "";

  if (!headerToken && botKey !== expectedKey) {
    return jsonRes({ ok: false, error: "Unauthorized (invalid X-Bot-Key or Bearer token)" }, 401);
  }

  const ghToken = headerToken || String(process.env.GITHUB_PAT || "").trim();
  if (!ghToken) {
    return jsonRes({ ok: false, error: "Missing GITHUB_PAT on Vercel or Bearer token" }, 500);
  }

  let body = null;
  try {
    body = await req.json();
  } catch (_) {
    return jsonRes({ ok: false, error: "Invalid JSON body" }, 400);
  }

  const kind = String((body && body.kind) || "").trim().toLowerCase();
  const gw = Number((body && body.gw) || 0);
  const updatedTeam = String((body && body.updated_team) || "").trim();
  if (!["gold", "royal"].includes(kind) || !Number.isInteger(gw) || gw < 1 || gw > 38) {
    return jsonRes({ ok: false, error: "Invalid kind ('gold'|'royal') or gw (1..38)" }, 400);
  }

  const relPath = `private_data/bot_submissions_gw${gw}.json`;

  for (let attempt = 1; attempt <= 3; attempt++) {
    const cur = await fetchGithubFile(relPath, ghToken);
    if (cur.error) {
      return jsonRes({ ok: false, error: cur.error }, 502);
    }

    const merged = (cur.data && typeof cur.data === "object") ? { ...cur.data } : {
      gw,
      gold_chips: {},
      royal_arranges: {}
    };
    merged.gw = gw;
    merged.updated_utc = new Date().toISOString();
    if (!merged.gold_chips || typeof merged.gold_chips !== "object") merged.gold_chips = {};
    if (!merged.royal_arranges || typeof merged.royal_arranges !== "object") merged.royal_arranges = {};

    if (kind === "gold") {
      const cleanChips = {};
      const rawChips = (body.chips && typeof body.chips === "object") ? body.chips : {};
      for (const [k, v] of Object.entries(rawChips)) {
        const tid = Number(k);
        const cid = Number(v);
        if (Number.isInteger(tid) && tid > 0 && Number.isInteger(cid) && cid >= 1 && cid <= 19) {
          cleanChips[String(tid)] = cid;
        }
      }
      merged.gold_chips = cleanChips;
      merged.gold_updated_utc = merged.updated_utc;
    } else if (kind === "royal") {
      const cleanArr = {};
      const rawArr = (body.arranges && typeof body.arranges === "object") ? body.arranges : {};
      for (const [k, v] of Object.entries(rawArr)) {
        const tid = Number(k);
        if (Number.isInteger(tid) && tid > 0 && Array.isArray(v) && v.length === 5) {
          const seq = v.map(Number).filter(n => Number.isInteger(n) && n >= 0);
          if (seq.length === 5) cleanArr[String(tid)] = seq;
        }
      }
      merged.royal_arranges = cleanArr;
      merged.royal_updated_utc = merged.updated_utc;
    }

    const msg = `Bot auto-stash GW${gw} (${kind}${updatedTeam ? " #" + updatedTeam : ""}) [skip ci]`;
    const putRes = await putGithubFile(relPath, merged, cur.sha, msg, ghToken);
    if (putRes.ok) {
      return jsonRes({
        ok: true,
        gw,
        kind,
        path: relPath,
        gold_count: Object.keys(merged.gold_chips).length,
        royal_count: Object.keys(merged.royal_arranges).length,
        attempt
      }, 200);
    }
    // 409 Conflict -> another captain submitted at the exact same millisecond -> retry with fresh SHA!
    if (putRes.status !== 409 && putRes.status !== 422) {
      return jsonRes({ ok: false, status: putRes.status, error: putRes.text }, 502);
    }
  }

  return jsonRes({ ok: false, error: "Conflict after 3 retries" }, 409);
}
