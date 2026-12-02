// user.x.js v1.2.5
// 单人影片目录 + PikPak 点播：目录来自你自己的服务，点播走 PikPak。
// 服务地址不在文件里写死，装好后在模块设置里的“服务地址”自己填一次
// （你的 Worker 地址）；填好打开一次列表，地址就记住了，详情页直接用。
// 凭证（PikPak 授权）只存在你自己 Cloudflare 账号的 Secret 里，不进这个模块。
// v1.2.5（2026-12-02）：loadResource 非 ready 不再 throw，返回一条占位流卡
//    （抄 Catpaw：全部线路失败时不抛错，返回带原因+下一步的卡片；url 留空 ""，
//    是 Catpaw 已解密文件里的原样做法）。没下过的片打开详情页时转存其实已经
//    开始了，以前界面上只显示 Rex 自带的“未加载到相关资源”，现在显示
//    “正在转存 · 约 2–5 分钟后可播”。文案按实话写：转存是打开详情页时 Rex
//    调 loadResource 触发的，不写“点播放开始转存”。与 Watch v1.3.2 /
//    spade v1.2.9 的 loadResource 逻辑一致。
// v1.2.4（2026-12-02）：loadResource 只认自家编号（x:）：Rex 开详情页会问遍
//    所有已装流模块，别家链接进来直接拒，不问 Worker、不触发下载。抄
//    comet-lite v1.1.2。2026-12-02 串台：X 拿 Watch 的 w: 链接去问 X Worker
//    并下了 I'm Filming Myself For You。
// v1.2.3（2026-12-01）：详情页加模特卡 + 她的其他作品，点卡进她的全部作品页
//    （20 部一页，末尾“下一页”）；服务端同步升到 v1.2.2（/catalog?model=）。
// v1.2.2（2026-12-02）：
//  - 失败占位卡：/stream 没给流时，简介最前面写清状态 + 下一步，不再只剩
//    “未加载到相关资源”；播放资源失败时直接抛同一张卡。服务端同步升到 v1.2.1
//    （统一错误码：DOWNLOADING/NO_MAGNET/PIKPAK_AUTH/PIKPAK_ERROR，带 nextStep）。
//  - 魔法词诊断：搜索框输“检测”（或“诊断”“访问检测”）就返回一张健康卡——
//    Worker 版本、PikPak 登录状态、库索引数量和更新时间、封面索引数，点卡片进
//    详情看同一份。服务端 v1.2.1（/health 加诊断字段；流名带媒体标签）。
// v1.2.1（2026-12-01）：
//  - 4 个分区拆成 4 个独立的列表模块（最新 / 最多观看 / 评分最高 / 最多收藏）：
//    v1.2.0 只留了一个“最新影片”模块，另外 3 个分区藏在 enumeration 参数里，
//    Rex 不把 enumeration 参数当成单独的行显示，所以只看得到一个栏。改法和
//    spade 那个一样：4 个模块各有自己的 functionName，底层共用一个 loadSection。
//    服务端 /catalog 的 4 个 section 不变（latest / viewed / top / popular）。
// v1.2.0（2026-12-01）：
//  - 目录改走公开 JSON API 的 KV 索引：2057 部 MOVIE 里单人过滤后 2001 部，
//    分区就是 4 种排序——最新 / 最多观看 / 评分最高 / 最多收藏，每页 20 部；
//    搜索在服务内对标题+模特名做词匹配（模特名搜得到，不用单独的模特页）。
//    单人过滤在服务端硬做，只收恰好 1 位模特且无多人/女女信号的影片。
//  - 详情页直接给 videoUrl 才是播放键：打开详情页时查 /stream，好了就把直链
//    挂成 videoUrl，点就播；还没好就把状态写进简介，重新打开本页时再查。
//    注意：打开详情页会触发新片的转存（和第一次点播放是一回事），库里已有的
//    片打开就是 ready，一点就播。
//  - 播放地址每次都挂新鲜时间戳：PikPak 直链是签名的、约 2 天过期，播放器会把
//    解析后的直链缓存下来第二天接着用，过期就显示失效。地址每次都不一样，
//    播放器每次都重新走 /playback 拿新鲜直链，不会用旧的。
//  - 存储 API 是 Widget.storage.get/set，不是 getItem/setItem（后者不存在）。

var WidgetMetadata = {
  id: "user.x",
  title: "X",
  version: "1.2.5",
  requiredVersion: "0.0.7",
  description: "单人影片目录 + PikPak 点播",
  globalParams: [
    { name: "serviceBase", title: "服务地址（Worker 地址）", type: "input", value: "" },
  ],
  modules: [
    {
      id: "latest", title: "最新影片", functionName: "loadLatest", cacheDuration: 21600,
      params: [
        { name: "page", title: "页码", type: "page" },
      ],
    },
    {
      id: "most_viewed", title: "最多观看", functionName: "loadMostViewed", cacheDuration: 86400,
      params: [
        { name: "page", title: "页码", type: "page" },
      ],
    },
    {
      id: "top_rated", title: "评分最高", functionName: "loadTopRated", cacheDuration: 86400,
      params: [
        { name: "page", title: "页码", type: "page" },
      ],
    },
    {
      id: "most_favorite", title: "最多收藏", functionName: "loadMostFavorite", cacheDuration: 86400,
      params: [
        { name: "page", title: "页码", type: "page" },
      ],
    },
    { id: "loadResource", title: "播放资源", functionName: "loadResource", type: "stream", cacheDuration: 60 },
  ],
  search: {
    id: "search", title: "搜索", functionName: "search",
    params: [
      { name: "keyword", title: "关键词", type: "input", value: "" },
      { name: "page", title: "页码", type: "page" },
    ],
  },
};

function base(params) {
  var b = String((params && params.serviceBase) || "").trim().replace(/\/+$/, "");
  if (!b) throw new Error("先在模块设置里填服务地址（你的 Worker 地址）");
  if (!/^https?:\/\//.test(b)) throw new Error("服务地址要以 http:// 或 https:// 开头");
  return b;
}
// 播放地址每次都挂个新鲜时间戳：PikPak 直链是签名的、约 2 天过期，播放器
// 会把解析后的直链缓存下来第二天接着用，过期就显示失效。地址每次都不一样，
// 播放器就认成新地址、重新走 /playback 拿新鲜直链，不会用旧的。
function freshPlayUrl(u) {
  u = String(u || "");
  if (!u) return u;
  var sep = u.indexOf("?") >= 0 ? "&" : "?";
  return u + sep + "t=" + Date.now();
}
function toItem(c) {
  var sub = (c.modelName || c.model || "") + (c.date ? " · " + c.date : "");
  return {
    id: c.id, type: "url", link: c.url || c.id,
    title: c.title || "",
    subtitle: sub, description: sub,
    posterPath: c.poster || "",
    releaseDate: c.date || "",
  };
}
async function getJson(url) {
  var r = await Widget.http.get(url);
  var d = r && r.data;
  if (typeof d === "string") {
    try { d = JSON.parse(d); } catch (e) { throw new Error("服务返回的不是 JSON"); }
  }
  if (!d || typeof d !== "object") throw new Error("服务返回为空");
  if (d.ok === false) throw new Error(d.error || "服务报错");
  return d;
}

// 4 个分区共用一个加载器，只换 section；各模块的 functionName 不同，
// Rex 才会把它们当成 4 个单独的行显示。
async function loadSection(params, section) {
  var b = base(params);
  try { Widget.storage.set("serviceBase", b); } catch (e) {}
  var page = parseInt(params.page || "1", 10);
  if (isNaN(page) || page < 1) page = 1;
  var url = b + "/catalog?section=" + encodeURIComponent(section) + "&page=" + page;
  var d = await getJson(url);
  if (!Array.isArray(d.items)) throw new Error("服务没给目录");
  if (!d.items.length) throw new Error("这一分区下暂无通过单人过滤的影片");
  return d.items.map(toItem);
}

async function loadLatest(params) {
  return loadSection(params, "latest");
}

async function loadMostViewed(params) {
  return loadSection(params, "viewed");
}

async function loadTopRated(params) {
  return loadSection(params, "top");
}

async function loadMostFavorite(params) {
  return loadSection(params, "popular");
}

// 失败占位卡（v1.2.2，抄 Catpaw 的做法）：/stream 没给流的时候，
// 不留空白“未加载到相关资源”，而是在简介最前面写清状态 + 下一步。
// 旧服务没给 code/message/nextStep 时用本地文案兜底。
function statusCard(s) {
  var message = s.message;
  var nextStep = s.nextStep;
  if (!message) {
    if (s.status === "downloading") message = "正在转存 PikPak。";
    else if (s.status === "filtered") message = "这部不是单人内容，已按要求过滤。";
    else if (s.status === "not_found") message = "没找到这部的磁力。";
    else if (s.status === "error") message = "服务出错了。";
  }
  if (!nextStep) {
    if (s.status === "downloading") nextStep = "约 2–5 分钟后重新打开本页就播。";
    else if (s.status === "filtered") nextStep = "这是按你的要求过滤掉的非单人内容。";
    else if (s.status === "not_found") nextStep = "可以换个标题再搜，或等种子出现。";
    else if (s.status === "error") nextStep = "稍后再点一次。";
  }
  return "状态：" + (message || "未知状态。") + "\n下一步：" + (nextStep || "稍后再点一次。");
}

// 占位流卡（v1.2.5，抄 Catpaw）：loadResource 非 ready 时不抛错，返回一条带
// 原因+下一步的卡片，Rex 的资源区就显示它，而不是自带的“未加载到相关资源”。
// url 留空 ""——Catpaw 已解密文件里的原样做法（{name, description, url:""}），
// 这张卡点不了播，只当状态卡看。没下过的片打开详情页时转存已经开始了，
// 卡片按实际行为写，不写“点播放开始转存”。与 Watch v1.3.2 / spade v1.2.9 一致。
function placeholderCard(s) {
  var st = String((s && s.status) || "");
  var code = String((s && s.code) || "");
  if (st === "downloading") {
    return { name: "正在转存 · 约 2–5 分钟后可播", url: "",
      description: "状态：正在转存云端，打开本页时已开始。\n下一步：约 2–5 分钟后重新打开本页就播。" };
  }
  if (st === "not_started") {
    return { name: "还没开始转存", url: "",
      description: "状态：还没开始转存。\n下一步：打开本页时已开始转存，约 2–5 分钟后重新打开本页就播。" };
  }
  if (st === "not_found" && code === "NO_VIDEO") {
    return { name: "这是写真，没有视频", url: "", description: statusCard(s) };
  }
  if (st === "not_found") {
    return { name: "没找到磁力", url: "", description: statusCard(s) };
  }
  if (st === "error") {
    return { name: "服务出错了", url: "", description: statusCard(s) };
  }
  return { name: "暂时没有可播的流", url: "", description: statusCard(s) };
}

// 诊断卡（v1.2.2）：把 /health 的 JSON 翻译成一眼能看懂的卡片。
function diagCard(h) {
  var pik = h.pikpak === "ok" ? "正常"
    : h.pikpak === "auth_failed" ? "已失效（打开 /oauth/start 重新授权）" : "异常";
  var libCount = (h.lib && typeof h.lib.count === "number") ? h.lib.count + " 部" : "未知";
  var upd = "";
  if (h.lib && h.lib.updatedAt) {
    var d = new Date(h.lib.updatedAt);
    upd = "（更新于 " + d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0")
      + " " + String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0") + "）";
  }
  var posters = (typeof h.posters === "number") ? h.posters + " 张" : "未知";
  var lines = "版本：" + (h.version || "?")
    + "\nPikPak 登录：" + pik
    + "\n库索引：" + libCount + upd
    + "\n封面索引：" + posters;
  return {
    id: "diag:health", type: "url", link: "diag:health",
    title: "服务状态" + (h.pikpak === "ok" ? " · 正常" : " · 有问题"),
    subtitle: "PikPak 登录" + (h.pikpak === "ok" ? "正常" : "已失效") + " · 库 " + libCount,
    description: lines, posterPath: "", releaseDate: "",
  };
}

async function search(params) {
  var b = base(params);
  try { Widget.storage.set("serviceBase", b); } catch (e) {}
  var kw = String(params.keyword || "").trim();
  if (!kw) return [];
  // 魔法词：搜“检测”不搜片，直接出健康卡。
  if (kw === "检测" || kw === "诊断" || kw === "访问检测") {
    var h = await getJson(b + "/health");
    return [diagCard(h)];
  }
  var page = parseInt(params.page || "1", 10);
  if (isNaN(page) || page < 1) page = 1;
  var url = b + "/search?q=" + encodeURIComponent(kw) + "&page=" + page;
  var d = await getJson(url);
  if (!Array.isArray(d.items)) throw new Error("服务没给搜索结果");
  if (!d.items.length) throw new Error("没搜到“" + kw + "”（试试只搜模特名或片名的一部分）");
  return d.items.map(toItem);
}

async function loadDetail(link) {
  // loadDetail 只收到 link 字符串；服务地址从模块设置里读不到，这里先从缓存里取
  // （打开一次列表时存的）；取不到就提示先打开列表。
  var b = Widget.storage.get("serviceBase") || "";
  if (!b) throw new Error("先打开一次最新影片列表（服务地址存在模块设置里），再点详情");
  b = b.replace(/\/+$/, "");
  // 诊断卡点进来：直接显示健康卡，不走 /scene。
  if (link === "diag:health") {
    var h = await getJson(b + "/health");
    return diagCard(h);
  }
  // 模特作品页：link 形如 model:<slug> 或 model:<slug>:<页码>，点详情页的模特卡进来。
  if (link.indexOf("model:") === 0) {
    return await loadModelPage(b, link);
  }
  var d = await getJson(b + "/scene?u=" + encodeURIComponent(link));
  var item = {
    id: d.id || link, type: "url", link: d.url || link,
    title: d.title || "",
    subtitle: (d.modelName || d.model || "") + (d.date ? " · " + d.date : ""),
    description: d.description || "",
    posterPath: d.poster || "",
    releaseDate: d.date || "",
  };
  // 详情页就是播放入口：查一下这部在 PikPak 里好了没。好了就把直链挂成 videoUrl，
  // 播放器会直接给播放键；还没好就把状态写进简介，重新打开本页时会再查。
  // 注意：打开详情页会触发新片的转存（和第一次点播放是一回事）。
  try {
    var s = await getJson(b + "/stream?u=" + encodeURIComponent(link));
    if (s.status === "ready" && Array.isArray(s.streams) && s.streams.length) {
      var u = String(s.streams[0].url || "");
      if (u.charAt(0) === "/") u = b + u;
      item.videoUrl = freshPlayUrl(u);
      if (s.streams[0].name) item.subtitle = (item.subtitle ? item.subtitle + " · " : "") + s.streams[0].name;
    } else if (s.status) {
      item.description = statusCard(s) + (item.description ? "\n" + item.description : "");
    }
  } catch (e) {
    // 流状态查不到也写进简介，不留空白；播放键等下次打开时再试。
    item.description = "状态：暂时查不到这部的流状态。\n下一步：" + (e && e.message ? String(e.message) : "重新打开本页再试一次。")
      + (item.description ? "\n" + item.description : "");
  }
  // 模特入口（v1.2.3）：详情页下面挂模特卡 + 她别的作品。点模特卡进她的全部作品。
  // 查不到也不影响详情页本身（try 包住）。
  try {
    var mSlug = String(d.model || "").trim().toLowerCase();
    if (mSlug) {
      var mCat = await getJson(b + "/catalog?model=" + encodeURIComponent(mSlug) + "&page=1");
      if (mCat && Array.isArray(mCat.items) && mCat.items.length) {
        var mTotal = mCat.total || mCat.items.length;
        var mName = (mCat.items[0] && (mCat.items[0].modelName || mCat.items[0].model)) || d.modelName || mSlug;
        var person = {
          id: "model:" + mSlug, type: "person", mediaType: "person",
          link: "model:" + mSlug, title: mName, name: mName,
          subtitle: "全部作品 · " + mTotal + " 部",
          avatar: d.poster || "", avatarUrl: d.poster || "", posterPath: d.poster || "",
        };
        var rel = [person];
        for (var ri = 0; ri < mCat.items.length && rel.length < 10; ri++) {
          var rc = mCat.items[ri];
          if (String(rc.url || rc.id || "") === String(d.url || link)) continue;
          rel.push(toItem(rc));
        }
        item.relatedItems = rel;
      }
    }
  } catch (e) { /* 模特栏失败不影响详情页 */ }
  return item;
}

// 模特作品页（v1.2.3，详情页的模特卡点进来）：返回一个作品列表页，20 部一页，
// 多了在末尾挂一个“下一页”接着翻。link 形如 model:<slug> 或 model:<slug>:<页码>。
async function loadModelPage(b, link) {
  var parts = String(link).split(":");
  var slug = (parts[1] || "").trim().toLowerCase().replace(/[^a-z0-9-]/g, "");
  var page = parseInt(parts[2] || "1", 10);
  if (!slug) throw new Error("模特不存在");
  if (isNaN(page) || page < 1) page = 1;
  var d = await getJson(b + "/catalog?model=" + encodeURIComponent(slug) + "&page=" + page);
  if (!Array.isArray(d.items) || !d.items.length) throw new Error("这个模特还没有作品");
  var mName = (d.items[0] && (d.items[0].modelName || d.items[0].model)) || slug;
  var total = d.total || d.items.length;
  var pages = Math.max(1, Math.ceil(total / 20));
  var kids = d.items.map(toItem);
  if (page < pages) {
    kids.push({
      id: "model:" + slug + ":" + (page + 1), type: "url",
      link: "model:" + slug + ":" + (page + 1),
      title: "下一页 ›", subtitle: "第 " + (page + 1) + " 页 / 共 " + pages + " 页",
      posterPath: "", releaseDate: "",
    });
  }
  return {
    id: "model:" + slug, type: "url", mediaType: "albumList", link: link,
    title: mName,
    subtitle: "共 " + total + " 部" + (pages > 1 ? " · 第 " + page + " / " + pages + " 页" : ""),
    posterPath: (d.items[0] && d.items[0].poster) || "",
    releaseDate: "",
    childItems: kids,
  };
}

async function loadResource(params) {
  var b = base(params);
  var link = String(params.link || params.id || "");
  if (!link) throw new Error("没有影片地址");
  // 只认自家编号：Rex 开详情页会问遍所有已装流模块，别家链接进来直接拒，
  // 不问 Worker、不触发任何下载。2026-12-02 串台：X 拿 Watch 的 w: 链接
  // 去问 X Worker 并下了 I'm Filming Myself For You；修法抄 comet-lite v1.1.2。
  if (link.indexOf("x:") !== 0) throw new Error("这部不是 X 的影片，X 找不到流");
  // 把服务地址记下来给 loadDetail 用（它收不到 params）
  try { Widget.storage.set("serviceBase", b); } catch (e) {}
  var url = b + "/stream?u=" + encodeURIComponent(link);
  var d = await getJson(url);
  if (d.status === "ready" && Array.isArray(d.streams) && d.streams.length) {
    return d.streams.map(function (s) {
      var u = String(s.url || "");
      if (u.charAt(0) === "/") u = b + u;
      return {
        name: s.name || "PikPak",
        url: freshPlayUrl(u),
        description: s.description || "",
        behaviorHints: s.behaviorHints || {},
      };
    });
  }
  // 非 ready 不抛错（v1.2.5）：返回占位流卡，Rex 资源区显示状态+下一步，
  // 而不是自带的“未加载到相关资源”。url 留空是 Catpaw 的原样做法。
  return [placeholderCard(d)];
}
