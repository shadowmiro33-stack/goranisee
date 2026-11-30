// ---------- 광고 관측 (즐겨찾기 버튼의 "광고 관측" 모드 + 공식 API 스캔) ----------
// 저장 형태 (stage="광고데이터"):
//   serp_obs        검색 결과의 광고주·순위  {engine, keyword, device, date, ads:[{section, rank, title, displayUrl, host, desc}]}
//   creative_obs    광고 라이브러리 소재      {competitor_name, channel: meta|meta_branded|google, creatives, items:[{img, imgUrl, text, started, linkHost}]}
//   display_obs     네이버 지면 광고(GFA 등)  {competitor_name?, page, items:[{img, text, size}]}
//   influencer_obs  협찬·인플루언서 게시물    {competitor_name, platform, author, title, postUrl, disclosed, disclosure, source}
//   influencer_scan 스캔 요약(추이용)         {competitor_name, date, counts}
//   keyword_meta    키워드 월검색량·1위 CPC   {keyword, volume, cpc}
//   advertiser_alias 광고주 도메인 → 경쟁사   {host, name}
const obsOf = (type) => adRows().filter((c) => c.data?.type === type);
const regDomain = (h) => { h = String(h || "").toLowerCase().replace(/^https?:\/\//, "").split("/")[0].replace(/^(m|www)\./, ""); const p = h.split("."); if (p.length <= 2) return h; return /^(co|or|ne|go|ac|pe|re)$/.test(p[p.length - 2]) && p[p.length - 1].length === 2 ? p.slice(-3).join(".") : p.slice(-2).join("."); };
function hostMap() {
  const m = {};
  ALL.filter((c) => c.stage !== AD_STAGE && c.url && c.competitor !== "_설정").forEach((c) => { try { m[regDomain(new URL(c.url).hostname)] = c.competitor; } catch {} });
  obsOf("advertiser_alias").forEach((c) => { if (c.data.host && c.data.name) m[regDomain(c.data.host)] = c.data.name; });
  return m;
}
const kwMeta = () => Object.fromEntries(obsOf("keyword_meta").map((c) => [c.data.keyword, c.data]));
function latestSerp() { // 키워드·엔진별 최신 1건 (같은 날이면 모바일 우선)
  const m = {};
  obsOf("serp_obs").forEach((c) => { const k = c.data.engine + "|" + c.data.keyword; const p = m[k]; if (!p || c.data.date > p.data.date || (c.data.date === p.data.date && (c.device || c.data.device) === "모바일")) m[k] = c; });
  return Object.values(m).sort((a, b) => (b.data.date || "").localeCompare(a.data.date || ""));
}
// 광고비 추정이 쓰는 형태(keyword_obs)로 변환: 네이버 파워링크 순위 → 경쟁사별 순위
function serpAsKeywordObs() {
  const hm = hostMap(), meta = kwMeta();
  return latestSerp().filter((c) => c.data.engine === "naver").map((c) => {
    const ranks = {}; (c.data.ads || []).filter((a) => !/브랜드검색|플레이스|쇼핑/.test(a.section)).forEach((a, i) => { const comp = hm[regDomain(a.host)]; if (comp && !ranks[comp]) ranks[comp] = Math.min(5, a.rank || i + 1); });
    const mt = meta[c.data.keyword] || {};
    return { id: c.id, captured_at: c.captured_at, data: { type: "keyword_obs", keyword: c.data.keyword, volume: +mt.volume || 0, cpc: +mt.cpc || null, ranks, date: c.data.date, fromSerp: true } };
  });
}
const PLATFORM = { naver_blog: "네이버 블로그", naver_cafe: "네이버 카페", youtube: "유튜브", instagram: "인스타그램", tiktok: "틱톡", threads: "스레드" };
const CH_LABEL = { meta: "메타(FB/IG)", meta_branded: "메타 브랜디드 콘텐츠", google: "구글", naver_display: "네이버 지면" };
const imgTag = (it) => it.img || it.imgUrl ? `<img loading="lazy" src="${esc(it.img || it.imgUrl)}" alt="" onerror="this.closest('.cr-thumb').classList.add('noimg');this.remove()">` : "";

function renderAdsObs() {
  const host = $("#tab-ads"); if (!host) return;
  let el = $("#ads-obs"); if (!el) { el = document.createElement("div"); el.id = "ads-obs"; host.appendChild(el); }
  const hm = hostMap(), meta = kwMeta(), serps = latestSerp();
  const comps = adCompetitors();

  // ① 키워드 광고주
  const adv = {}; // 광고주(도메인)별: 등장 키워드 수, 평균 순위
  serps.forEach((c) => (c.data.ads || []).forEach((a) => { const key = regDomain(a.host) || a.title; const x = (adv[key] = adv[key] || { key, host: regDomain(a.host), title: a.title, kws: new Set(), ranks: [], brand: false }); x.kws.add(c.data.keyword); x.ranks.push(a.rank || 9); if (/브랜드검색/.test(a.section)) x.brand = true; }));
  const advList = Object.values(adv).sort((a, b) => b.kws.size - a.kws.size || (a.ranks.reduce((s, r) => s + r, 0) / a.ranks.length) - (b.ranks.reduce((s, r) => s + r, 0) / b.ranks.length));
  const compCell = (h, title) => { const c = hm[regDomain(h)]; return c ? `<span class="chip paid">${esc(c)}</span>` : h ? `<button class="sm" data-alias="${esc(regDomain(h))}" data-alias-title="${esc(title || "")}">경쟁사로 등록</button>` : `<span class="none">도메인 미표기</span>`; };
  const serpHtml = serps.length ? `
    <div class="tablewrap"><table class="ads-table"><thead><tr><th>광고주</th><th>도메인</th><th>노출 키워드</th><th>평균 순위</th><th>브랜드검색</th><th>우리 경쟁사 목록</th></tr></thead><tbody>
      ${advList.slice(0, 40).map((a) => `<tr><td class="stage">${esc((a.title || "").slice(0, 28))}</td><td>${esc(a.host || "—")}</td><td><b>${a.kws.size}</b>개 <span style="color:var(--muted);font-size:11px">${[...a.kws].slice(0, 4).map(esc).join(", ")}</span></td><td>${(a.ranks.reduce((s, r) => s + r, 0) / a.ranks.length).toFixed(1)}위</td><td>${a.brand ? "운영" : "—"}</td><td>${compCell(a.host, a.title)}</td></tr>`).join("")}
    </tbody></table></div>
    ${serps.map((c) => { const d = c.data, mt = meta[d.keyword] || {}; return `<details class="serp-kw"><summary><b>${esc(d.keyword)}</b> <span class="chip">${d.engine === "naver" ? "네이버" : "구글"} · ${esc(c.device || d.device || "")}</span> 광고주 ${d.ads.length}곳 <span style="color:var(--muted);font-size:12px">${esc(d.date)}</span></summary>
      ${d.engine === "naver" ? `<div class="serp-meta"><label>월 검색량 <input type="number" data-kwm="volume" data-kw="${esc(d.keyword)}" value="${mt.volume || ""}" placeholder="예: 12000"></label><label>1위 CPC(원) <input type="number" data-kwm="cpc" data-kw="${esc(d.keyword)}" value="${mt.cpc || ""}" placeholder="예: 3500"></label><button class="sm" data-kwm-save="${esc(d.keyword)}">저장</button><span class="m">네이버 검색광고 키워드 도구 값을 넣으면 광고비 추정에 바로 반영됩니다.</span><button class="sm danger" data-del="${esc(c.id)}" style="margin-left:auto">관측 삭제</button></div>` : `<div class="serp-meta"><button class="sm danger" data-del="${esc(c.id)}" style="margin-left:auto">관측 삭제</button></div>`}
      <div class="tablewrap"><table class="ads-table"><thead><tr><th>영역</th><th>순위</th><th>광고주</th><th>제목</th><th>문구</th></tr></thead><tbody>${d.ads.map((a) => `<tr><td>${esc(a.section)}</td><td>${a.rank}</td><td class="stage">${hm[regDomain(a.host)] ? `<span class="chip paid">${esc(hm[regDomain(a.host)])}</span><br>` : ""}<span style="font-weight:400;font-size:11.5px">${esc(a.host || a.displayUrl || "—")}</span></td><td>${esc(a.title)}</td><td style="color:var(--muted);font-size:11.5px;max-width:420px">${esc((a.desc || "").slice(0, 160))}</td></tr>`).join("") || `<tr><td colspan="5" style="color:var(--muted)">이 검색 결과에서 광고 영역을 찾지 못했습니다. 광고가 실제로 보였는데 0건이면 알려주세요(화면 구조가 바뀐 경우).</td></tr>`}</tbody></table></div></details>`; }).join("")}` : `<div class="empty" style="padding:22px">아직 관측한 키워드가 없습니다. 네이버에서 <b>저신용 렌트카</b> 같은 키워드를 검색한 화면에서 즐겨찾기 수집 버튼을 누르고 <b>광고 관측 저장</b>을 누르면, 그 키워드에 광고를 거는 업체와 순위가 여기에 쌓입니다.</div>`;

  // ② 소재 갤러리 (경쟁사·채널별 최신 관측)
  const crLatest = {}; obsOf("creative_obs").filter((c) => (c.data.items || []).length).forEach((c) => { const k = c.data.competitor_name + "|" + c.data.channel; if (!crLatest[k] || c.data.date > crLatest[k].data.date) crLatest[k] = c; });
  const disp = obsOf("display_obs").filter((c) => (c.data.items || []).length).sort((a, b) => new Date(b.captured_at) - new Date(a.captured_at)).slice(0, 12);
  const card = (it, extra = "") => `<div class="cr-card"><div class="cr-thumb">${imgTag(it)}${it.isVideo ? '<span class="cr-vid">영상</span>' : ""}</div><div class="cr-txt">${esc((it.text || "").slice(0, 110))}</div><div class="cr-meta">${it.started ? esc(it.started) + " 시작" : ""}${it.linkHost ? ` · ${esc(it.linkHost)}` : ""}${it.size ? esc(it.size) : ""}${extra}</div></div>`;
  const galHtml = Object.values(crLatest).length || disp.length ? Object.values(crLatest).sort((a, b) => a.data.competitor_name.localeCompare(b.data.competitor_name)).map((c) => `<div class="cr-group"><div class="cr-head"><b>${esc(c.data.competitor_name)}</b> <span class="chip">${CH_LABEL[c.data.channel] || esc(c.data.channel)}</span> 활성 소재 <b>${NUM(c.data.creatives)}</b>개 <span style="color:var(--muted);font-size:12px">${esc(c.data.date)} · 저장 ${c.data.items.length}건</span><button class="sm danger" data-del="${esc(c.id)}" style="margin-left:auto">삭제</button></div><div class="cr-grid">${c.data.items.map((it) => card(it)).join("")}</div></div>`).join("")
    + (disp.length ? `<div class="cr-group"><div class="cr-head"><b>네이버 지면에서 본 광고</b> <span class="chip">GFA 등</span> <span style="color:var(--muted);font-size:12px">네이버 화면에서 직접 본 배너</span></div><div class="cr-grid">${disp.flatMap((c) => c.data.items.map((it) => card(it, ` · ${esc(c.data.competitor_name || "광고주 미지정")} · ${esc((c.captured_at || "").slice(0, 10))}`))).join("")}</div></div>` : "")
    : `<div class="empty" style="padding:22px">아직 저장한 소재가 없습니다. 위 "광고 소재 확인 링크"의 Meta 광고 라이브러리·Google 광고 투명성 센터를 연 화면에서 즐겨찾기 수집 버튼 → <b>광고 관측 저장</b>을 누르면 이미지와 문구가 여기에 저장됩니다.</div>`;

  // ③ 인플루언서·협찬
  const inf = obsOf("influencer_obs"); const scans = obsOf("influencer_scan");
  const infComps = [...new Set([...comps, ...inf.map((c) => c.data.competitor_name)])].filter(Boolean).sort();
  const infHtml = `<div class="inf-bar"><select id="inf-comp">${infComps.map((c) => `<option>${esc(c)}</option>`).join("")}</select><input id="inf-brand" placeholder="검색할 브랜드명 (비우면 경쟁사 이름)" style="width:220px"><button class="primary" id="inf-scan">블로그·유튜브 스캔</button><span id="inf-msg" class="m"></span></div>
    ${infComps.map((comp) => { const list = inf.filter((c) => c.data.competitor_name === comp).sort((a, b) => (b.data.posted || b.data.date || "").localeCompare(a.data.posted || a.data.date || "")); if (!list.length) return ""; const sp = list.filter((c) => c.data.disclosed); const byP = {}; list.forEach((c) => (byP[c.data.platform] = (byP[c.data.platform] || 0) + 1)); const sc = scans.filter((c) => c.data.competitor_name === comp).sort((a, b) => b.data.date.localeCompare(a.data.date))[0]?.data;
      return `<details class="inf-group" ${sp.length ? "open" : ""}><summary><b>${esc(comp)}</b> 협찬·광고 표기 <b>${sp.length}</b>건 / 수집 ${list.length}건 <span style="color:var(--muted);font-size:12px">${Object.entries(byP).map(([p, n]) => `${PLATFORM[p] || p} ${n}`).join(" · ")}${sc ? ` · 블로그 전체 언급 ${NUM(sc.counts.blog_total)}건${sc.counts.blog_sponsored ? ` (원고료 ${NUM(sc.counts.blog_sponsored["원고료"])}·협찬 ${NUM(sc.counts.blog_sponsored["협찬"])}·제공받아 ${NUM(sc.counts.blog_sponsored["제공받아"])}·체험단 ${NUM(sc.counts.blog_sponsored["체험단"])})` : ""}${sc.counts.yt_found != null ? ` · 유튜브 ${sc.counts.yt_found}건 중 유료표시 ${sc.counts.yt_paid}` : ""}` : ""}</span></summary>
        <div class="tablewrap"><table class="ads-table"><thead><tr><th>채널</th><th>작성자</th><th>제목</th><th>게시일</th><th>광고 표기</th><th></th></tr></thead><tbody>${[...sp, ...list.filter((c) => !c.data.disclosed)].slice(0, 60).map((c) => { const d = c.data; return `<tr><td>${PLATFORM[d.platform] || esc(d.platform)}</td><td class="stage">${esc(d.author || "—")}</td><td><a href="${esc(d.postUrl)}" target="_blank" rel="noopener">${esc((c.title || d.title || d.text || d.postUrl || "").slice(0, 70))}</a>${d.views ? ` <span style="color:var(--muted);font-size:11px">조회 ${NUM(d.views)}</span>` : ""}</td><td>${esc(d.posted || d.date || "")}</td><td>${d.disclosed ? `<span class="chip paid">${esc(d.disclosure || "표기 있음")}</span>` : '<span class="none">없음</span>'}</td><td><button class="sm danger" data-del="${esc(c.id)}">삭제</button></td></tr>`; }).join("")}</tbody></table></div></details>`; }).join("") || `<div class="empty" style="padding:22px">아직 수집한 협찬·인플루언서 게시물이 없습니다. 위에서 스캔하거나, 인스타그램·유튜브·블로그 게시물 화면에서 즐겨찾기 수집 버튼 → <b>광고 관측 저장</b>.</div>`}`;

  el.innerHTML = `
    <h3 class="obs-h">키워드 광고주 <span>검색 결과에서 직접 본 광고주와 순위 — 사이트에 태그가 없어도 검색광고 집행을 확인</span></h3>${serpHtml}
    <h3 class="obs-h">광고 소재 <span>Meta 광고 라이브러리 · Google 광고 투명성 센터 · 네이버 지면에서 저장한 이미지와 문구</span></h3>
    <div class="cmp-note" style="margin:0 0 8px">네이버 GFA는 공개된 소재 보관함(광고 라이브러리)이 없습니다. 그래서 ① 네이버 화면에 실제로 뜬 배너를 즐겨찾기 버튼으로 저장하거나(경쟁사 사이트를 먼저 방문하면 리타게팅 배너가 뜰 확률이 높습니다) ② 같은 소재를 함께 쓰는 경우가 많은 Meta 라이브러리 이미지를 참고합니다.</div>${galHtml}
    <h3 class="obs-h">인플루언서·협찬 콘텐츠 <span>블로그는 본문에 브랜드명과 원고료·협찬·제공받아·체험단이 함께 나온 글(추정), 유튜브는 공식 "유료 프로모션 포함" 표시</span></h3>${infHtml}`;

  el.querySelectorAll("[data-alias]").forEach((b) => (b.onclick = async () => { const name = prompt(`${b.dataset.alias} 을(를) 어떤 경쟁사 이름으로 등록할까요?`, (b.dataset.aliasTitle || "").split(/[\s|·\-]/)[0]); if (!name) return; await api("/api/captures", { method: "POST", body: JSON.stringify({ id: "alias-" + b.dataset.alias.replace(/[^a-z0-9]/gi, ""), competitor: "_설정", stage: AD_STAGE, type: "advertiser_alias", host: b.dataset.alias, name: name.trim() }) }); toast(`${name} 등록 — 광고비 추정에 반영됩니다`); load(); }));
  el.querySelectorAll("[data-kwm-save]").forEach((b) => (b.onclick = async () => { const kw = b.dataset.kwmSave; const v = (f) => parseInt(el.querySelector(`[data-kwm="${f}"][data-kw="${CSS.escape(kw)}"]`)?.value) || 0; await api("/api/captures", { method: "POST", body: JSON.stringify({ id: "kwm-" + btoa(unescape(encodeURIComponent(kw))).replace(/[^a-z0-9]/gi, "").slice(0, 28), competitor: "_설정", stage: AD_STAGE, type: "keyword_meta", keyword: kw, volume: v("volume"), cpc: v("cpc") || null }) }); toast("저장 — 광고비 추정에 반영됩니다"); load(); }));
  el.querySelectorAll("[data-del]").forEach((b) => (b.onclick = async () => { if (!confirm("이 관측을 삭제할까요?")) return; await api("/api/captures?id=" + encodeURIComponent(b.dataset.del), { method: "DELETE" }); toast("삭제됨"); load(); }));
  const scanBtn = $("#inf-scan"); if (scanBtn) scanBtn.onclick = async () => {
    const brand = $("#inf-brand").value.trim() || $("#inf-comp").value; if (!brand) return; scanBtn.disabled = true; $("#inf-msg").textContent = "스캔 중…";
    try { const r = await api("/api/influencer-scan", { method: "POST", body: JSON.stringify({ brand }) }); $("#inf-msg").textContent = `${r.saved}건 저장 · 협찬 표기 ${r.sponsored}건` + (r.missing?.length ? ` · 미설정: ${r.missing.map((m) => m.split(" ")[0]).join(", ")}` : "") + (r.errors?.length ? ` · 오류: ${r.errors[0]}` : ""); await load(); }
    catch (e) { $("#inf-msg").textContent = "실패: " + e.message; }
    finally { scanBtn.disabled = false; }
  };
}
