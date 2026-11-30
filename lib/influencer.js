// 인플루언서·협찬 콘텐츠 스캔 — 공식 API만 사용 (검색 결과 페이지를 긁지 않음)
//  • 네이버 검색 오픈API (블로그·카페): NAVER_CLIENT_ID / NAVER_CLIENT_SECRET  → developers.naver.com 에서 무료 발급 ("검색" API)
//  • YouTube Data API v3: YT_API_KEY → console.cloud.google.com 에서 무료 발급 (하루 10,000 유닛, 스캔 1회 ≈ 101 유닛)
// 블로그는 "브랜드명 + 원고료/협찬/제공받아/체험단" 이 본문에 함께 나오는 글을 협찬 추정으로 표시합니다(본문 검색 기반 추정).
// 유튜브는 영상의 공식 "유료 프로모션 포함" 표시(paidProductPlacementDetails)를 씁니다. 인스타그램은 공개 API가 없어 즐겨찾기 버튼으로 수집합니다.
import { getEnv, ingestRows } from "./core.js";

const SPONSOR_WORDS = ["원고료", "협찬", "제공받아", "체험단"];
const strip = (s) => String(s || "").replace(/<[^>]+>/g, "").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#39;|&apos;/g, "'").trim();
const hash = (s) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0; return h.toString(36); };
const kstDate = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const has = (text, brand) => strip(text).toLowerCase().replace(/\s+/g, "").includes(brand.toLowerCase().replace(/\s+/g, ""));

async function naver(kind, query, { display = 30, sort = "date" } = {}) {
  const r = await fetch(`https://openapi.naver.com/v1/search/${kind}.json?query=${encodeURIComponent(query)}&display=${display}&start=1&sort=${sort}`, { headers: { "X-Naver-Client-Id": getEnv("NAVER_CLIENT_ID"), "X-Naver-Client-Secret": getEnv("NAVER_CLIENT_SECRET") } });
  if (!r.ok) throw new Error(`네이버 검색 API ${r.status}: ${(await r.text()).slice(0, 160)}`);
  return r.json();
}

export async function influencerScan(brand) {
  brand = String(brand || "").trim().slice(0, 40);
  if (!brand) return { status: 400, body: { error: "brand(경쟁사 이름)가 필요합니다." } };
  const date = kstDate(), rows = new Map(), counts = {}, errors = [], missing = [];
  const baseRow = (id, o) => ({ id, competitor: "_설정", stage: "광고데이터", capturedAt: new Date().toISOString(), type: "influencer_obs", competitor_name: brand, date, ...o });

  if (getEnv("NAVER_CLIENT_ID") && getEnv("NAVER_CLIENT_SECRET")) {
    try {
      const all = await naver("blog", brand, { display: 30 });
      counts.blog_total = all.total || 0;
      const put = (it, word) => {
        if (!has(it.title + " " + it.description, brand)) return;
        const id = "inf-nb-" + hash(it.link); const prev = rows.get(id);
        rows.set(id, baseRow(id, { platform: "naver_blog", author: strip(it.bloggername).slice(0, 60), title: strip(it.title).slice(0, 160), text: strip(it.description).slice(0, 300), postUrl: it.link, posted: /^\d{8}$/.test(it.postdate || "") ? `${it.postdate.slice(0, 4)}-${it.postdate.slice(4, 6)}-${it.postdate.slice(6)}` : null, disclosed: !!(word || prev?.disclosed), disclosure: word || prev?.disclosure || "", source: "naver_api" }));
      };
      (all.items || []).forEach((it) => put(it, null));
      counts.blog_sponsored = {};
      for (const w of SPONSOR_WORDS) { const r = await naver("blog", `${brand} ${w}`, { display: 20 }); counts.blog_sponsored[w] = r.total || 0; (r.items || []).forEach((it) => put(it, w)); }
      const cafe = await naver("cafearticle", brand, { display: 1 }); counts.cafe_total = cafe.total || 0;
    } catch (e) { errors.push(String(e.message || e)); }
  } else missing.push("NAVER_CLIENT_ID / NAVER_CLIENT_SECRET (네이버 개발자센터 → 애플리케이션 등록 → '검색' API, 무료)");

  if (getEnv("YT_API_KEY")) {
    try {
      const key = getEnv("YT_API_KEY");
      const s = await fetch(`https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&order=date&maxResults=25&regionCode=KR&relevanceLanguage=ko&q=${encodeURIComponent(brand)}&key=${key}`).then(async (r) => { if (!r.ok) throw new Error(`YouTube API ${r.status}: ${(await r.text()).slice(0, 160)}`); return r.json(); });
      const ids = (s.items || []).map((i) => i.id && i.id.videoId).filter(Boolean);
      counts.yt_found = 0; counts.yt_paid = 0;
      if (ids.length) {
        const v = await fetch(`https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics,paidProductPlacementDetails&id=${ids.join(",")}&key=${key}`).then(async (r) => { if (!r.ok) throw new Error(`YouTube API ${r.status}: ${(await r.text()).slice(0, 160)}`); return r.json(); });
        for (const it of v.items || []) {
          const sn = it.snippet || {}; if (!has(sn.title + " " + sn.description + " " + (sn.tags || []).join(" "), brand)) continue;
          const paid = !!(it.paidProductPlacementDetails && it.paidProductPlacementDetails.hasPaidProductPlacement);
          const textMark = (String(sn.description || "").match(/(유료 ?광고 ?포함|협찬|광고를? 포함|제작비 지원|sponsored)/i) || [])[1] || "";
          counts.yt_found++; if (paid || textMark) counts.yt_paid++;
          const id = "inf-yt-" + it.id;
          rows.set(id, baseRow(id, { platform: "youtube", author: String(sn.channelTitle || "").slice(0, 60), title: String(sn.title || "").slice(0, 160), text: String(sn.description || "").replace(/\s+/g, " ").slice(0, 300), postUrl: "https://www.youtube.com/watch?v=" + it.id, imgUrl: sn.thumbnails && (sn.thumbnails.medium || sn.thumbnails.default || {}).url || null, posted: (sn.publishedAt || "").slice(0, 10) || null, views: +(it.statistics && it.statistics.viewCount) || 0, disclosed: paid || !!textMark, disclosure: paid ? "유료 프로모션 포함(공식 표시)" : textMark, source: "youtube_api" }));
        }
      }
    } catch (e) { errors.push(String(e.message || e)); }
  } else missing.push("YT_API_KEY (Google Cloud 콘솔 → YouTube Data API v3 사용 설정 → API 키, 무료)");

  if (!rows.size && missing.length === 2) return { status: 400, body: { error: "스캔에 쓸 API 키가 아직 없습니다. Cloudflare → goranisee → Settings → Variables and Secrets 에 NAVER_CLIENT_ID·NAVER_CLIENT_SECRET(네이버 개발자센터 → 애플리케이션 등록 → 검색 API, 무료) 또는 YT_API_KEY(Google Cloud → YouTube Data API v3 → API 키, 무료)를 추가하세요.", missing } };
  const list = [...rows.values()];
  list.push({ id: `infscan-${date}-${hash(brand)}`, competitor: "_설정", stage: "광고데이터", capturedAt: new Date().toISOString(), type: "influencer_scan", competitor_name: brand, date, counts });
  await ingestRows(list);
  return { status: 200, body: { ok: true, brand, saved: list.length - 1, sponsored: list.filter((r) => r.disclosed).length, counts, missing, errors } };
}
