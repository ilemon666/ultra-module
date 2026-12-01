// user.x.js v1.2.1
// 单人影片目录 + PikPak 点播：目录来自你自己的服务，点播走 PikPak。
// 服务地址不在文件里写死，装好后在模块设置里的“服务地址”自己填一次
// （你的 Worker 地址）；填好打开一次列表，地址就记住了，详情页直接用。
// 凭证（PikPak 授权）只存在你自己 Cloudflare 账号的 Secret 里，不进这个模块。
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
  version: "1.2.1",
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

async function search(params) {
  var b = base(params);
  try { Widget.storage.set("serviceBase", b); } catch (e) {}
  var kw = String(params.keyword || "").trim();
  if (!kw) return [];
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
    } else if (s.status === "downloading") {
      item.description = "正在转存 PikPak，约 2–5 分钟后重新打开本页就播。" + (item.description ? "\n" + item.description : "");
    } else if (s.status === "filtered") {
      item.description = "这部不是单人内容，已按要求过滤。" + (item.description ? "\n" + item.description : "");
    } else if (s.status === "not_found") {
      item.description = "没找到这部的磁力。" + (item.description ? "\n" + item.description : "");
    }
  } catch (e) {
    // 流状态查不到也不影响看详情；播放键等下次打开时再试。
  }
  return item;
}

async function loadResource(params) {
  var b = base(params);
  var link = String(params.link || params.id || "");
  if (!link) throw new Error("没有影片地址");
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
  if (d.status === "downloading") {
    throw new Error(d.message || "正在转存 PikPak，约 2–5 分钟后再点一次就播。");
  }
  if (d.status === "filtered") {
    throw new Error(d.message || "这部不是单人内容，已按要求过滤。");
  }
  if (d.status === "not_found") {
    throw new Error(d.message || "没找到这部的磁力。");
  }
  throw new Error((d && d.message) || "服务没给出流。");
}
