// 북마클릿 본체. 어드민의 "수집 버튼" 탭이 서버 주소와 비밀번호를 채워 javascript: 링크로 만듭니다.
// 확장 프로그램 extract.js 와 같은 항목을 수집합니다. 스크린샷 대신 페이지 DOM 스냅샷을 보내고, 어드민이 GitHub 러너에서 전체 화면을 그려 넣습니다.
// 사이트가 외부 전송(CSP connect-src)을 막으면 어드민 창(ingest.html)을 열어 postMessage로 저장합니다.
(function () {
  var SERVER = "__SERVER__", PASSWORD = "__PASSWORD__";
  var STAGES = ["첫 화면(랜딩)", "카테고리/상품 목록", "상품 상세", "장바구니", "결제", "회원가입/로그인", "이벤트/기획전", "기타"];
  if (document.getElementById("__fc_panel")) { document.getElementById("__fc_panel").remove(); return; }

  var vw = innerWidth, vh = innerHeight;
  var clean = function (s) { return (s || "").replace(/\s+/g, " ").trim(); };
  var uniq = function (a) { return a.filter(function (x, i) { return a.indexOf(x) === i; }); };
  function isVisible(el) { if (!el || !(el instanceof Element)) return false; var st = getComputedStyle(el); if (st.display === "none" || st.visibility === "hidden" || +st.opacity === 0) return false; var r = el.getBoundingClientRect(); return r.width > 2 && r.height > 2; }
  function pos(el) { var r = el.getBoundingClientRect(), y = r.top + scrollY; var band = y < vh ? "첫화면" : y < vh * 2 ? "스크롤1" : y < vh * 3 ? "스크롤2" : "하단"; var cx = r.left + r.width / 2; return band + "/" + (cx < vw / 3 ? "좌" : cx > vw * 2 / 3 ? "우" : "중앙"); }
  function isFixed(el) { for (var e = el; e && e !== document.body; e = e.parentElement) { var p = getComputedStyle(e).position; if (p === "fixed" || p === "sticky") return true; } return false; }
  function q(sel) { return Array.prototype.slice.call(document.querySelectorAll(sel)); }

  function extract() {
    var meta = function (n) { var m = document.querySelector('meta[name="' + n + '"], meta[property="' + n + '"]'); return m ? m.getAttribute("content") || "" : ""; };
    var headlines = q("h1, h2, h3").filter(function (h) { return isVisible(h) && !h.closest("#__fc_panel"); }).map(function (h) { return { tag: h.tagName.toLowerCase(), text: clean(h.innerText).slice(0, 120), pos: pos(h) }; }).filter(function (h) { return h.text.length > 1; }).slice(0, 25);
    var ctaKw = /구매|장바구니|담기|주문|결제|가입|시작|신청|무료|체험|다운로드|상담|문의|받기|확인|보기|알아보기|쿠폰|예약|구독|로그인|더보기|buy|add to cart|cart|checkout|sign up|get started|start|try|free|subscribe|shop|order|book|learn more/i;
    var ctas = uniq(q('button, [role="button"], input[type="submit"], a[class*="btn"], a[class*="button"], a[class*="cta"], a[class*="Btn"]').filter(function (el) { return isVisible(el) && !el.closest("#__fc_panel"); }).map(function (el) {
      var text = clean(el.innerText || el.value || el.getAttribute("aria-label")); if (!text || text.length > 40) return null;
      var r = el.getBoundingClientRect(), bg = getComputedStyle(el).backgroundColor;
      return JSON.stringify({ text: text, pos: pos(el), fixed: isFixed(el), strong: !!bg && bg !== "rgba(0, 0, 0, 0)" && bg !== "transparent", size: Math.round(r.width) + "x" + Math.round(r.height), match: ctaKw.test(text) });
    }).filter(Boolean)).map(function (s) { return JSON.parse(s); }).sort(function (a, b) { return (b.match - a.match) || (b.strong - a.strong); }).slice(0, 30);
    var benefitRe = /(\d{1,2}\s?%\s?(할인|OFF)|무료\s?배송|쿠폰|적립|포인트|1\+1|한정|오늘만|마감|선착순|특가|세일|SALE|최저가|당일|새벽\s?배송|무이자|첫\s?구매|신규\s?회원|후기|리뷰|평점|★|별점|베스트|인기|추천|보장|환불|무료\s?체험|첫\s?달\s?무료|free shipping|coupon|limited|best seller|rating|review)/i;
    var benefits = [], w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, null), n;
    while ((n = w.nextNode()) && benefits.length < 40) { var p = n.parentElement; if (!p || /^(SCRIPT|STYLE|NOSCRIPT)$/.test(p.tagName) || p.closest("#__fc_panel")) continue; var t = clean(n.nodeValue); if (t.length >= 4 && t.length <= 140 && benefitRe.test(t) && isVisible(p)) benefits.push(JSON.stringify({ text: t, pos: pos(p) })); }
    benefits = uniq(benefits).map(function (s) { return JSON.parse(s); });
    var ovs = q("body *").filter(function (el) { if (el.closest("#__fc_panel") || !isVisible(el)) return false; var st = getComputedStyle(el); if (st.position !== "fixed" && st.position !== "sticky" && el.tagName !== "DIALOG" && !/modal|popup|layer|banner|toast|floating/i.test(el.className + " " + el.id)) return false; var r = el.getBoundingClientRect(); return r.width >= 120 && r.height >= 40; });
    var overlays = ovs.filter(function (el) { return !ovs.some(function (o) { return o !== el && o.contains(el); }); }).map(function (el) { var r = el.getBoundingClientRect(); return { kind: /modal|popup|dialog|layer/i.test(el.className + " " + el.id + " " + el.tagName) ? "팝업" : r.top < 10 ? "상단바" : r.bottom > vh - 10 ? "하단바" : "플로팅", text: clean(el.innerText).slice(0, 160), size: Math.round(r.width) + "x" + Math.round(r.height) }; }).filter(function (o) { return o.text.length > 0; }).slice(0, 10);
    var secRe = /추천|인기|BEST|베스트|함께|관련|많이|지금|요즘|핫|신상|NEW|기획전|이벤트|광고|AD|sponsored|recommend|popular|trending|you may|related|also/i, priceRe = /[\d,]{4,}\s?원|₩\s?[\d,]+|\$\s?[\d,.]+/g, sections = [];
    q("h1, h2, h3, h4, [class*='title'], [class*='Title']").some(function (h) {
      var t = clean(h.innerText).slice(0, 60); if (!t || !secRe.test(t) || !isVisible(h)) return false;
      var c = h.parentElement, cards = 0;
      for (var i = 0; i < 4 && c; i++) { var im = c.querySelectorAll("img").length, li = c.querySelectorAll("a").length; if (im >= 3 && li >= 3) { cards = Math.min(im, li); break; } c = c.parentElement; }
      if (cards >= 3) sections.push({ title: t, cards: cards, pos: pos(h), samplePrices: ((c && c.innerText) || "").match(priceRe) ? ((c && c.innerText) || "").match(priceRe).slice(0, 3) : [] });
      return sections.length >= 12;
    });
    var prices = uniq((document.body.innerText || "").match(priceRe) || []).slice(0, 8);
    var forms = q("form").filter(function (f) { return isVisible(f) && !f.closest("#__fc_panel"); }).map(function (f) { var b = f.querySelector('button, input[type="submit"]'); return { fields: Array.prototype.slice.call(f.querySelectorAll("input, select, textarea")).filter(isVisible).map(function (i) { return i.placeholder || i.name || i.type; }).slice(0, 8), submit: clean(b ? (b.innerText || b.value) : ""), pos: pos(f) }; }).filter(function (f) { return f.fields.length; }).slice(0, 6);
    var nav = uniq(q("nav a, header a").filter(isVisible).map(function (a) { return clean(a.innerText); }).filter(function (t) { return t && t.length <= 20; })).slice(0, 25);
    var firstScreenText = clean(q("body *").filter(function (el) { if (el.closest("#__fc_panel") || !isVisible(el) || el.children.length) return false; var r = el.getBoundingClientRect(); return r.top + scrollY < vh * 1.2 && r.bottom > 0; }).map(function (el) { return el.innerText; }).join(" | ")).slice(0, 1200);
    var dom = null, domTruncated = false;
    try {
      var root = document.documentElement.cloneNode(true);
      Array.prototype.slice.call(root.querySelectorAll("script, noscript, iframe, #__fc_panel, link[rel='preload'], link[rel='prefetch']")).forEach(function (e) { e.remove(); });
      var head = root.querySelector("head"); if (head) { var b = document.createElement("base"); b.href = location.href; head.insertBefore(b, head.firstChild); }
      // 스크롤 위치·고정 요소는 렌더러가 처리. 현재 computed 스타일 중 display:none 인 요소 제거로 용량 절감
      dom = "<!doctype html>" + root.outerHTML;
      if (dom.length > 2500000) { dom = dom.slice(0, 2500000); domTruncated = true; }
    } catch (e) { dom = null; }
    return { dom: dom, hasDom: !!dom, domTruncated: domTruncated, scrollY: scrollY, url: location.href, title: clean(document.title), description: clean(meta("description") || meta("og:description")), viewport: vw + "x" + vh, pageHeight: document.documentElement.scrollHeight, headlines: headlines, ctas: ctas, benefits: benefits, overlays: overlays, sections: sections, prices: prices, forms: forms, nav: nav, firstScreenText: firstScreenText };
  }


  // ───────── 광고 관측 모드: 지금 보고 있는 페이지 종류를 감지해 광고 정보만 뽑습니다 ─────────
  var H = location.hostname, AD = null;
  if (/(^|\.)search\.naver\.com$/.test(H)) AD = "naver_serp";
  else if (/(^|\.)google\.[a-z.]+$/.test(H) && /^\/search/.test(location.pathname)) AD = "google_serp";
  else if (/facebook\.com$/.test(H) && /\/ads\/library/.test(location.pathname)) AD = /branded_content/.test(location.pathname) ? "meta_branded" : "meta_lib";
  else if (H === "adstransparency.google.com") AD = "google_lib";
  else if (/instagram\.com$|youtube\.com$|youtu\.be$|blog\.naver\.com$|cafe\.naver\.com$|tiktok\.com$|threads\.(net|com)$/.test(H)) AD = "influencer";
  else if (/(^|\.)naver\.com$/.test(H)) AD = "naver_display";
  var AD_LABEL = { naver_serp: "네이버 검색 광고주", google_serp: "구글 검색 광고주", meta_lib: "메타 광고 소재", meta_branded: "메타 브랜디드 콘텐츠(인플루언서)", google_lib: "구글 광고 소재", naver_display: "네이버 지면 광고(GFA 등)", influencer: "인플루언서·협찬 게시물" };
  var URL_RE = /((?:[a-z0-9-]+\.)+(?:co\.kr|or\.kr|com|kr|net|io|me|shop|store|co|biz|org|app|site|ai)(?:\/[^\s]*)?)/i;
  function b64(x) { try { return btoa(unescape(encodeURIComponent(x))).replace(/[^a-z0-9]/gi, "").slice(0, 20); } catch (e) { return String((x || "").length); } }
  function today() { return new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10); }
  function hostOf(u) { try { return new URL(u, location.href).hostname.replace(/^(m|www)\./, "").toLowerCase(); } catch (e) { return ""; } }
  function base(type) { return { competitor: "_설정", stage: "광고데이터", capturedAt: new Date().toISOString(), type: type, date: today(), url: location.href.slice(0, 500), viaBookmarklet: true }; }
  function sectionOf(el) {
    var re = /(파워링크|비즈사이트|브랜드검색|브랜드 검색|파워컨텐츠|쇼핑검색|플레이스)/;
    for (var e = el, i = 0; e && e !== document.body && i < 10; e = e.parentElement, i++) {
      var hs = e.querySelectorAll ? e.querySelectorAll("h2, h3, [class*='title'], [class*='tit']") : [];
      for (var j = 0; j < hs.length && j < 6; j++) { if (el.contains(hs[j])) continue; var m = clean(hs[j].innerText).slice(0, 30).match(re); if (m) return m[1].replace(" ", ""); }
    }
    return "";
  }
  // 이미지 → 작은 썸네일(dataURL). 사이트가 막으면 null (그때는 원본 주소만 저장)
  function thumb(src, cb) {
    var fin = false, done = function (v) { if (!fin) { fin = true; cb(v); } };
    setTimeout(function () { done(null); }, 7000);
    if (!src || /^data:/.test(src)) { done(src && src.length < 120000 ? src : null); return; }
    var draw = function (im) { try { var k = Math.min(1, 360 / (im.naturalWidth || 360)); var c = document.createElement("canvas"); c.width = Math.max(1, Math.round(im.naturalWidth * k)); c.height = Math.max(1, Math.round(im.naturalHeight * k)); c.getContext("2d").drawImage(im, 0, 0, c.width, c.height); done(c.toDataURL("image/jpeg", 0.62)); } catch (e) { done(null); } };
    try {
      fetch(src, { mode: "cors", credentials: "omit" }).then(function (r) { if (!r.ok) throw new Error("x"); return r.blob(); }).then(function (b) { var u = URL.createObjectURL(b), im = new Image(); im.onload = function () { draw(im); URL.revokeObjectURL(u); }; im.onerror = function () { done(null); }; im.src = u; })
        .catch(function () { var im = new Image(); im.crossOrigin = "anonymous"; im.onload = function () { draw(im); }; im.onerror = function () { done(null); }; im.src = src; });
    } catch (e) { done(null); }
  }
  function thumbsFor(items, cb) { var i = 0, n = Math.min(items.length, 16); (function next() { if (i >= n) { cb(); return; } var it = items[i++]; if (!it.imgUrl) { next(); return; } thumb(it.imgUrl, function (d) { if (d) it.img = d; next(); }); })(); }
  function bigImg(root) { var best = null, ba = 0; Array.prototype.slice.call(root.querySelectorAll("img, video")).forEach(function (im) { var r = im.getBoundingClientRect(), a = r.width * r.height; var src = im.tagName === "VIDEO" ? im.poster : (im.currentSrc || im.src); if (src && a > ba && r.width >= 80) { ba = a; best = src; } }); return best; }

  function serpNaver() {
    var seen = [], items = [], html = "";
    var anchors = q('a[href*="adcr.naver.com"], a[href*="ader.naver.com"], a[href*="adcr.naver.net"]');
    q("span, i, em").forEach(function (b) { if (b.children.length === 0 && /^(광고|AD)$/.test(clean(b.textContent)) && isVisible(b)) { var bx = b.closest("li, [class*='item'], [class*='bx']"); var l = bx && bx.querySelector("a[href]"); if (l) anchors.push(l); } });
    anchors.forEach(function (a) {
      if (a.closest("#__fc_panel") || !isVisible(a)) return;
      var box = a.closest("li") || a.closest("[class*='item']") || a.closest("[class*='bx']") || a.parentElement; if (!box) return;
      if (seen.some(function (x) { return x === box || x.contains(box) || box.contains(x); })) return; seen.push(box);
      var text = clean(box.innerText); if (text.length < 4) return;
      var lt = Array.prototype.slice.call(box.querySelectorAll("a")).map(function (x) { return clean(x.innerText); }).filter(function (t) { return t.length > 1 && !/^(광고|AD)$/.test(t); });
      var title = lt.filter(function (t) { return !(URL_RE.test(t) && t.length < 40); })[0] || lt[0] || text.slice(0, 60);
      var um = text.match(URL_RE), du = um ? um[1].replace(/\/$/, "") : "";
      items.push({ section: sectionOf(box) || "광고", title: title.slice(0, 80), displayUrl: du.slice(0, 80), host: du ? du.replace(/^(m|www)\./i, "").split("/")[0].toLowerCase() : "", desc: text.slice(0, 220) });
      if (html.length < 40000) html += box.outerHTML.slice(0, 6000) + "\n";
    });
    var cnt = {}; items.forEach(function (it) { cnt[it.section] = (cnt[it.section] || 0) + 1; it.rank = cnt[it.section]; });
    var kw = ""; try { kw = new URLSearchParams(location.search).get("query") || ""; } catch (e) {} if (!kw) { var inp = document.querySelector("input[name=query]"); kw = inp ? inp.value : ""; }
    var r = base("serp_obs"); r.engine = "naver"; r.keyword = clean(kw); r.device = vw < 700 ? "모바일" : "PC"; r.ads = items.slice(0, 40); r.debugHtml = html;
    r.id = "serp-" + r.date + "-n-" + b64(r.keyword) + "-" + (vw < 700 ? "m" : "p");
    return r;
  }
  function serpGoogle() {
    var items = [], seen = [];
    q("span, div").forEach(function (b) {
      if (b.children.length !== 0 || !/^(스폰서|Sponsored|광고)$/.test(clean(b.textContent)) || !isVisible(b)) return;
      var box = null; for (var e = b.parentElement, i = 0; e && i < 9; e = e.parentElement, i++) { var a = e.querySelector && e.querySelector("a[href^='http']"); if (a && !/google\./.test(hostOf(a.href))) { box = e; if (e.querySelector("[role='heading'], h3")) break; } }
      if (!box || seen.some(function (x) { return x === box || x.contains(box) || box.contains(x); })) return; seen.push(box);
      var a2 = Array.prototype.slice.call(box.querySelectorAll("a[href^='http']")).filter(function (x) { return !/google\./.test(hostOf(x.href)); })[0]; if (!a2) return;
      var hd = box.querySelector("[role='heading'], h3"); var text = clean(box.innerText);
      items.push({ section: "스폰서", rank: items.length + 1, title: clean(hd ? hd.innerText : a2.innerText).slice(0, 80), displayUrl: hostOf(a2.href), host: hostOf(a2.href), desc: text.slice(0, 220) });
    });
    var kw = ""; try { kw = new URLSearchParams(location.search).get("q") || ""; } catch (e) {}
    var r = base("serp_obs"); r.engine = "google"; r.keyword = clean(kw); r.device = vw < 700 ? "모바일" : "PC"; r.ads = items.slice(0, 20);
    r.id = "serp-" + r.date + "-g-" + b64(r.keyword) + "-" + (vw < 700 ? "m" : "p");
    return r;
  }
  function metaLib(name, branded) {
    var items = [], seen = [];
    q("span, div").forEach(function (b) {
      if (b.children.length !== 0) return; var m = clean(b.textContent).match(/^(?:라이브러리 ID|Library ID)\s*:?\s*(\d{6,})/); if (!m) return;
      var card = b; for (var i = 0; i < 14 && card.parentElement; i++) { var up = card.parentElement; var ids = (up.innerText || "").match(/(라이브러리 ID|Library ID)/g); if (ids && ids.length > 1) break; card = up; }
      if (seen.indexOf(card) >= 0) return; seen.push(card);
      var text = clean(card.innerText); var st = text.match(/(\d{4}\.\s?\d{1,2}\.\s?\d{1,2})\.?\s*에 게재 시작|Started running on ([A-Za-z]{3,9} \d{1,2}, \d{4})/);
      var ext = Array.prototype.slice.call(card.querySelectorAll("a[href]")).map(function (a) { var h = a.href; var mm = h.match(/[?&]u=([^&]+)/); if (mm) { try { h = decodeURIComponent(mm[1]); } catch (e) {} } return h; }).filter(function (h) { return !/facebook\.com|fb\.com|instagram\.com\/?$/.test(hostOf(h)) && /^http/.test(h); })[0];
      items.push({ libId: m[1], started: st ? clean(st[1] || st[2]) : "", text: text.replace(/^.*?(광고 상세 정보 보기|See ad details|See summary details)/, "").slice(0, 320), imgUrl: bigImg(card), isVideo: !!card.querySelector("video"), link: ext ? ext.slice(0, 300) : "", linkHost: ext ? hostOf(ext) : "", multi: /개의 광고에서 이 크리에이티브|ads use this creative/.test(text) });
    });
    var tm = clean(document.body.innerText.slice(0, 6000)).match(/결과\s*~?\s*([\d,]+)\s*개|~?\s*([\d,]+)\s+results?/i);
    var r = base("creative_obs"); r.competitor_name = name; r.channel = branded ? "meta_branded" : "meta"; r.creatives = tm ? parseInt((tm[1] || tm[2]).replace(/,/g, "")) : items.length; r.countSource = tm ? "페이지 표기" : "화면에 보인 카드 수"; r.items = items.slice(0, 30);
    r.id = "cr-" + r.date + "-" + r.channel + "-" + b64(name);
    return r;
  }
  function googleLib(name) {
    var items = [], seen = [];
    q("creative-preview, a[href*='/creative/']").forEach(function (el) {
      var card = el.tagName === "A" ? el : (el.closest("a[href*='/creative/']") || el); if (seen.indexOf(card) >= 0 || !isVisible(card)) return; seen.push(card);
      items.push({ libId: (String(card.href || "").match(/creative\/(CR\d+)/) || [])[1] || "", text: clean(card.innerText).slice(0, 200), imgUrl: bigImg(card), isVideo: !!card.querySelector("video, [class*='video']"), link: card.href ? String(card.href).slice(0, 300) : "" });
    });
    var tm = clean(document.body.innerText.slice(0, 8000)).match(/(?:광고|약)\s*~?\s*([\d,]+)\s*개|~?\s*([\d,]+)\s+ads/i);
    var r = base("creative_obs"); r.competitor_name = name; r.channel = "google"; r.creatives = tm ? parseInt((tm[1] || tm[2]).replace(/,/g, "")) : items.length; r.countSource = tm ? "페이지 표기" : "화면에 보인 카드 수"; r.items = items.slice(0, 30);
    r.id = "cr-" + r.date + "-google-" + b64(name);
    return r;
  }
  function naverDisplay(name) {
    var items = [], seen = [];
    var as = q('a[href*="veta.naver.com"], a[href*="ader.naver.com"], a[href*="adcr.naver.com"], a[href*="displayad.naver.com"]');
    q("span, i, em").forEach(function (b) { if (b.children.length === 0 && /^(광고|AD)$/.test(clean(b.textContent)) && isVisible(b)) { var bx = b.closest("a, li, [class*='ad'], [class*='item']"); if (bx) as.push(bx); } });
    q("iframe").forEach(function (f) { if (/veta\.naver|adsystem|doubleclick|displayad/.test(f.src || "") && isVisible(f)) as.push(f); });
    as.forEach(function (a) {
      if (a.closest && a.closest("#__fc_panel")) return; var box = a.tagName === "IFRAME" ? a : (a.closest("li, [class*='ad_'], [class*='_ad']") || a);
      if (seen.some(function (x) { return x === box || x.contains(box) || box.contains(x); }) || !isVisible(box)) return; seen.push(box);
      var r0 = box.getBoundingClientRect();
      items.push({ text: clean(box.innerText || box.title || "").slice(0, 200), imgUrl: box.tagName === "IFRAME" ? null : bigImg(box), link: String(a.href || a.src || "").slice(0, 300), size: Math.round(r0.width) + "x" + Math.round(r0.height), frame: box.tagName === "IFRAME" });
    });
    var r = base("display_obs"); r.competitor_name = name || ""; r.channel = "naver_display"; r.page = H + location.pathname.slice(0, 60); r.items = items.slice(0, 20);
    r.id = "nd-" + Date.now().toString(36);
    return r;
  }
  function influencer(name) {
    var meta = function (n) { var m = document.querySelector('meta[name="' + n + '"], meta[property="' + n + '"]'); return m ? m.getAttribute("content") || "" : ""; };
    var platform = /instagram/.test(H) ? "instagram" : /youtu/.test(H) ? "youtube" : /blog\.naver/.test(H) ? "naver_blog" : /cafe\.naver/.test(H) ? "naver_cafe" : /tiktok/.test(H) ? "tiktok" : "threads";
    var body = document.body.innerText || ""; var fr = document.querySelector("iframe#mainFrame"); try { if (fr && fr.contentDocument) body += " " + fr.contentDocument.body.innerText; } catch (e) {}
    var dm = body.match(/(유료 ?광고 ?포함|유료 프로모션 포함|Paid partnership|파트너십 광고|협찬|#광고|#협찬|소정의 원고료|원고료를? 받|제공받아|제품을 제공받|sponsored by|광고입니다|체험단)/i);
    var author = clean(meta("author") || (document.querySelector("ytd-channel-name a, #owner #channel-name a, [class*='nick'], header h2, header a[role='link']") || {}).innerText || (clean(meta("og:title")).match(/^(.+?)(?:님의| on Instagram|\(@)/) || [])[1] || "");
    var r = base("influencer_obs"); r.competitor_name = name; r.platform = platform; r.author = author.slice(0, 60); r.title = clean(meta("og:title") || document.title).slice(0, 160); r.text = clean(meta("og:description") || "").slice(0, 300);
    r.disclosed = !!dm; r.disclosure = dm ? dm[1] : ""; r.imgUrl = meta("og:image") || bigImg(document.body) || ""; r.postUrl = (location.origin + location.pathname + (/(youtube\.com\/watch|blog\.naver|cafe\.naver)/.test(location.href) ? location.search : "")).slice(0, 400); r.source = "bookmarklet";
    r.id = "inf-" + b64(r.postUrl.split("").reverse().join("")) + b64(r.postUrl).slice(0, 6);
    return r;
  }
  function adCollect(name, cb) {
    var r;
    if (AD === "naver_serp") r = serpNaver(); else if (AD === "google_serp") r = serpGoogle();
    else if (AD === "meta_lib" || AD === "meta_branded") r = metaLib(name, AD === "meta_branded"); else if (AD === "google_lib") r = googleLib(name);
    else if (AD === "naver_display") r = naverDisplay(name); else r = influencer(name);
    var list = r.items || (r.imgUrl ? [r] : []);
    thumbsFor(list, function () { cb(r); });
  }
  function adSummary(r) {
    if (r.type === "serp_obs") return "“" + r.keyword + "” 광고주 " + r.ads.length + "곳" + (r.ads.length ? " (1위 " + (r.ads[0].host || r.ads[0].title) + ")" : " — 광고 영역을 찾지 못했습니다");
    if (r.type === "creative_obs") return r.competitor_name + " 소재 " + r.creatives + "개, 이미지 " + r.items.filter(function (i) { return i.img; }).length + "/" + r.items.length + "장 저장";
    if (r.type === "display_obs") return "지면 광고 " + r.items.length + "개" + (r.items.length ? "" : " — 이 화면에서 광고를 찾지 못했습니다");
    return (r.disclosed ? "광고 표기 확인(" + r.disclosure + ")" : "광고 표기 없음") + " · " + (r.author || r.platform);
  }

  // 작은 패널 UI
  var last = {}; try { last = JSON.parse(localStorage.getItem("__fc_last") || "{}"); } catch (e) {}
  var panel = document.createElement("div"); panel.id = "__fc_panel";
  panel.setAttribute("style", "all:initial;position:fixed;top:16px;right:16px;z-index:2147483647;width:300px;background:#fff;color:#17181c;border:1px solid #d9dbe0;border-radius:12px;box-shadow:0 8px 30px rgba(0,0,0,.2);font:13px/1.5 -apple-system,'Malgun Gothic',system-ui,sans-serif;padding:14px 16px;box-sizing:border-box");
  var opts = STAGES.map(function (s) { return "<option" + (s === last.stage ? " selected" : "") + ">" + s + "</option>"; }).join("");
  var modeRow = AD ? '<label style="display:block;font-size:11px;color:#6b7280;margin:6px 0 2px">수집 종류</label><select id="__fc_mode" style="width:100%;padding:7px 9px;border:1px solid #d9dbe0;border-radius:7px;font:inherit;background:#fff"><option value="ad">광고 관측 — ' + AD_LABEL[AD] + '</option><option value="funnel">퍼널 캡처 (이 페이지 화면)</option></select>' : "";
  panel.innerHTML = '<div style="font-weight:700;font-size:14px;margin-bottom:8px">퍼널 비교 수집기</div>' + modeRow +
    '<label id="__fc_cl" style="display:block;font-size:11px;color:#6b7280;margin:6px 0 2px">경쟁사 이름</label><input id="__fc_c" style="width:100%;box-sizing:border-box;padding:7px 9px;border:1px solid #d9dbe0;border-radius:7px;font:inherit" value="' + (last.competitor || "").replace(/"/g, "&quot;") + '">' +
    '<div id="__fc_fr"><label style="display:block;font-size:11px;color:#6b7280;margin:6px 0 2px">퍼널 단계</label><select id="__fc_s" style="width:100%;padding:7px 9px;border:1px solid #d9dbe0;border-radius:7px;font:inherit;background:#fff">' + opts + "</select>" +
    '<div style="display:flex;gap:6px"><div style="flex:1"><label style="display:block;font-size:11px;color:#6b7280;margin:6px 0 2px">화면</label><select id="__fc_d" style="width:100%;padding:7px 9px;border:1px solid #d9dbe0;border-radius:7px;font:inherit;background:#fff"><option>데스크톱</option><option' + (vw < 700 ? " selected" : "") + '>모바일</option></select></div><div style="flex:1.4"><label style="display:block;font-size:11px;color:#6b7280;margin:6px 0 2px">메모</label><input id="__fc_n" style="width:100%;box-sizing:border-box;padding:7px 9px;border:1px solid #d9dbe0;border-radius:7px;font:inherit"></div></div></div>' +
    '<button id="__fc_go" style="width:100%;margin-top:10px;padding:9px;border:0;border-radius:8px;background:#2f5bea;color:#fff;font:inherit;font-weight:700;cursor:pointer">이 페이지 캡처</button>' +
    '<div id="__fc_m" style="font-size:12px;color:#6b7280;margin-top:8px;min-height:16px"></div>' +
    '<button id="__fc_x" style="position:absolute;top:8px;right:10px;border:0;background:none;font-size:16px;cursor:pointer;color:#9aa0a6">✕</button>';
  document.documentElement.appendChild(panel);
  var $ = function (id) { return document.getElementById(id); };
  $("__fc_x").onclick = function () { panel.remove(); };
  var isAd = function () { return !!AD && $("__fc_mode") && $("__fc_mode").value === "ad"; };
  var needName = function () { return AD !== "naver_serp" && AD !== "google_serp" && AD !== "naver_display"; };
  var syncMode = function () {
    var ad = isAd(); $("__fc_fr").style.display = ad ? "none" : "block";
    $("__fc_c").style.display = $("__fc_cl").style.display = ad && !needName() && AD !== "naver_display" ? "none" : "block";
    $("__fc_cl").textContent = ad ? (AD === "naver_display" ? "광고주 이름 (모르면 비워두기)" : "광고주(경쟁사) 이름") : "경쟁사 이름";
    $("__fc_go").textContent = ad ? "광고 관측 저장" : "이 페이지 캡처";
    $("__fc_m").style.color = "#6b7280"; $("__fc_m").textContent = ad ? (AD === "naver_serp" || AD === "google_serp" ? "이 검색 결과의 광고주·순위를 저장합니다." : AD === "meta_lib" || AD === "meta_branded" || AD === "google_lib" ? "화면에 보이는 소재를 저장합니다. 더 담으려면 아래로 스크롤한 뒤 누르세요." : AD === "naver_display" ? "이 화면에 뜬 광고 배너를 저장합니다." : "이 게시물을 협찬·광고 사례로 저장합니다.") : "";
  };
  if ($("__fc_mode")) $("__fc_mode").onchange = syncMode; syncMode();
  // 저장: 1차 직접 전송, 사이트 보안정책(CSP)이 막으면 2차 어드민 창(postMessage)
  function send(data, domRow, okMsg) {
    var btn = $("__fc_go");
    var done = function (msg) { $("__fc_m").style.color = "#1f8a4c"; $("__fc_m").textContent = msg; btn.disabled = false; };
    var fail = function (e) { $("__fc_m").style.color = "#b42318"; $("__fc_m").textContent = "실패: " + e.message + (e.message.indexOf("(") < 0 ? " → " + SERVER : ""); btn.disabled = false; };
    var viaWindow = function () {
      $("__fc_m").style.color = "#6b7280"; $("__fc_m").textContent = "이 사이트가 외부 전송을 막아 어드민 창을 통해 저장합니다… (팝업 허용 필요)";
      var w = window.open(SERVER + "/ingest.html", "__fc_ingest", "width=420,height=260");
      if (!w) { fail(new Error("팝업이 차단됐습니다. 이 사이트의 팝업을 허용한 뒤 다시 눌러주세요")); return; }
      var timer = setTimeout(function () { window.removeEventListener("message", onMsg); fail(new Error("어드민 창 응답 없음 (" + SERVER + ")")); }, 60000);
      function onMsg(ev) {
        if (ev.origin !== SERVER) return;
        var m = ev.data || {};
        if (m.type === "fc_ready") { w.postMessage({ type: "fc_capture", password: PASSWORD, capture: data, domRow: domRow }, SERVER); }
        else if (m.type === "fc_done") { clearTimeout(timer); window.removeEventListener("message", onMsg); if (m.ok) done(okMsg); else fail(new Error(m.error || "저장 실패")); }
      }
      window.addEventListener("message", onMsg);
    };
    var post = function (body) { return fetch(SERVER + "/api/captures", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + PASSWORD }, body: JSON.stringify(body) }); };
    try {
      post(data)
        .then(function (r) { if (r.status === 401) throw new Error("비밀번호가 틀렸습니다. 어드민에서 버튼을 다시 만드세요."); if (!r.ok) return r.text().then(function (t) { var m = t; try { m = JSON.parse(t).error || t; } catch (e) {} throw new Error("서버 오류 " + r.status + ": " + String(m).slice(0, 200)); }); return r.json(); })
        .then(function () { if (!domRow) return; return post(domRow); })
        .then(function () { if (domRow) { fetch(SERVER + "/api/capture-request", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + PASSWORD }, body: JSON.stringify({ render: data.id }) }).catch(function () {}); } done(okMsg); })
        .catch(function (e) { if (/fetch|network|load failed|csp|refused|blocked|content security/i.test(e.message)) viaWindow(); else fail(e); });
    } catch (e) { viaWindow(); }
  }
  $("__fc_go").onclick = function () {
    var competitor = clean($("__fc_c").value);
    var btn = $("__fc_go");
    if (isAd()) {
      if (needName() && !competitor) { $("__fc_m").style.color = "#b42318"; $("__fc_m").textContent = "광고주(경쟁사) 이름을 입력하세요."; return; }
      btn.disabled = true; $("__fc_m").style.color = "#6b7280"; $("__fc_m").textContent = "광고 정보 읽는 중…";
      try { localStorage.setItem("__fc_last", JSON.stringify({ competitor: competitor || last.competitor, stage: last.stage })); } catch (e) {}
      try { adCollect(competitor, function (row) { send(row, null, "저장 완료: " + adSummary(row)); }); }
      catch (e) { $("__fc_m").style.color = "#b42318"; $("__fc_m").textContent = "분석 실패: " + e.message; btn.disabled = false; }
      return;
    }
    if (!competitor) { $("__fc_m").textContent = "경쟁사 이름을 입력하세요."; return; }
    btn.disabled = true; $("__fc_m").textContent = "분석·전송 중…";
    try {
      var data = extract();
      var domRow = null; if (data.dom) { domRow = { id: null, competitor: "_설정", stage: "광고데이터", type: "dom", dom: data.dom, forUrl: location.href }; delete data.dom; }
      data.id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6); if (domRow) { domRow.id = data.id + "-dom"; domRow.forId = data.id; } data.competitor = competitor; data.stage = $("__fc_s").value; data.device = $("__fc_d").value; data.note = clean($("__fc_n").value); data.capturedAt = new Date().toISOString();
      try { localStorage.setItem("__fc_last", JSON.stringify({ competitor: competitor, stage: data.stage })); } catch (e) {}
      var okMsg = "전송 완료: CTA " + data.ctas.length + "개, 소구 문구 " + data.benefits.length + "개" + (domRow ? " · 전체 화면은 1~2분 뒤 어드민에서 생성" : "");
      send(data, domRow, okMsg);
    } catch (e) { $("__fc_m").style.color = "#b42318"; $("__fc_m").textContent = "분석 실패: " + e.message; btn.disabled = false; }
  };
})();
