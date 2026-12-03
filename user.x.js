// user.x.js v1.2.6
// 单人影片目录 + PikPak 点播：目录来自你自己的服务，点播走 PikPak。
// 服务地址不在文件里写死，装好后在模块设置里的“服务地址”自己填一次
// （你的 Worker 地址）；填好打开一次列表，地址就记住了，详情页直接用。
// 凭证（PikPak 授权）只存在你自己 Cloudflare 账号的 Secret 里，不进这个模块。
// v1.2.6（2026-12-03）：按 Watch v1.4.3 标准同步（用户指令“以 Watch
//    v1.4.3 为标准，到 metart 和 x 的旁聊各自更新模块，做到功能同步”）：
//  - 四个分区都加年份筛选 period（最新/2026…2016，抄 Watch v1.3.5 的
//    写法；服务端 v1.2.3 同步支持 /catalog?period=YYYY）。
//  - 详情只看，点播放才下载（抄 Watch v1.3.0）：loadDetail 再也不调无
//    peek 的 /stream，只调 /scene + /stream?peek=1（只读，只查库）；
//    ready 才挂 videoUrl，没 ready 在简介末尾加一行 peek 到的实时状态。
//    下载只在 loadResource（调写路径 /stream）。
//  - 删占位流卡（抄 Watch v1.3.3 的回滚：真机证实 Rex 不渲染 url:"" 的
//    流卡，占位卡等于没加）：placeholderCard 函数整个删掉，loadResource
//    非 ready 恢复 throw；cacheDuration 60 秒改成 10 秒。
//  - 详情页干净（抄 Watch v1.4.3）：genreItems 只有 tags；模特放
//    peoples（纯名字）；relatedItems 只放她别的作品（最多 9 部）。
//    删掉 relatedItems 里“全部作品 · N 部”的模特卡——Watch 同款卡在真机
//    上已证实是坏的（点开变视频详情页，不是作品列表），Watch v1.4.3
//    已经把它删了；模特作品页（loadModelPage）本身留着，peoples 的
//    model: 链接还能进。
//  - 副标题确认：列表和详情都已经是完整日期“模特 · YYYY-MM-DD”，不用改。
//  - 跨模块守卫确认：loadResource 只认 x: 前缀（v1.2.4 已有），还在。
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
  version: "1.2.6",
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
        { name: "period", title: "年份", type: "enumeration", value: "latest", enumOptions: [
          { title: "最新", value: "latest" },
          { title: "2026", value: "2026" },
          { title: "2025", value: "2025" },
          { title: "2024", value: "2024" },
          { title: "2023", value: "2023" },
          { title: "2022", value: "2022" },
          { title: "2021", value: "2021" },
          { title: "2020", value: "2020" },
          { title: "2019", value: "2019" },
          { title: "2018", value: "2018" },
          { title: "2017", value: "2017" },
          { title: "2016", value: "2016" },
        ] },
      ],
    },
    {
      id: "most_viewed", title: "最多观看", functionName: "loadMostViewed", cacheDuration: 86400,
      params: [
        { name: "page", title: "页码", type: "page" },
        { name: "period", title: "年份", type: "enumeration", value: "latest", enumOptions: [
          { title: "最新", value: "latest" },
          { title: "2026", value: "2026" },
          { title: "2025", value: "2025" },
          { title: "2024", value: "2024" },
          { title: "2023", value: "2023" },
          { title: "2022", value: "2022" },
          { title: "2021", value: "2021" },
          { title: "2020", value: "2020" },
          { title: "2019", value: "2019" },
          { title: "2018", value: "2018" },
          { title: "2017", value: "2017" },
          { title: "2016", value: "2016" },
        ] },
      ],
    },
    {
      id: "top_rated", title: "评分最高", functionName: "loadTopRated", cacheDuration: 86400,
      params: [
        { name: "page", title: "页码", type: "page" },
        { name: "period", title: "年份", type: "enumeration", value: "latest", enumOptions: [
          { title: "最新", value: "latest" },
          { title: "2026", value: "2026" },
          { title: "2025", value: "2025" },
          { title: "2024", value: "2024" },
          { title: "2023", value: "2023" },
          { title: "2022", value: "2022" },
          { title: "2021", value: "2021" },
          { title: "2020", value: "2020" },
          { title: "2019", value: "2019" },
          { title: "2018", value: "2018" },
          { title: "2017", value: "2017" },
          { title: "2016", value: "2016" },
        ] },
      ],
    },
    {
      id: "most_favorite", title: "最多收藏", functionName: "loadMostFavorite", cacheDuration: 86400,
      params: [
        { name: "page", title: "页码", type: "page" },
        { name: "period", title: "年份", type: "enumeration", value: "latest", enumOptions: [
          { title: "最新", value: "latest" },
          { title: "2026", value: "2026" },
          { title: "2025", value: "2025" },
          { title: "2024", value: "2024" },
          { title: "2023", value: "2023" },
          { title: "2022", value: "2022" },
          { title: "2021", value: "2021" },
          { title: "2020", value: "2020" },
          { title: "2019", value: "2019" },
          { title: "2018", value: "2018" },
          { title: "2017", value: "2017" },
          { title: "2016", value: "2016" },
        ] },
      ],
    },
    { id: "loadResource", title: "播放资源", functionName: "loadResource", type: "stream", cacheDuration: 10 },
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
// v1.2.6：四个分区都加了年份筛选（period，latest 或 YYYY），抄 Watch v1.3.5。
async function loadSection(params, section) {
  var b = base(params);
  try { Widget.storage.set("serviceBase", b); } catch (e) {}
  var page = parseInt(params.page || "1", 10);
  if (isNaN(page) || page < 1) page = 1;
  var period = String(params.period || "latest");
  var url = b + "/catalog?section=" + encodeURIComponent(section) + "&period=" + encodeURIComponent(period) + "&page=" + page;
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

// 详情页简介里的转存提示（v1.2.6，抄 Watch v1.3.2 的做法、按 X 的实话改写）：
// 按 peek 到的实时状态写实话。详情只看不下，打开本页不再触发转存，所以
// downloading 是之前点播放时开始的，not_started 是还没点过播放。
function detailHint(s) {
  var st = String((s && s.status) || "");
  if (st === "downloading") {
    return "状态：正在转存云端。\n下一步：约 2–5 分钟后重新打开本页就播。";
  }
  if (st === "not_started") {
    return "状态：还没开始转存。\n下一步：点播放开始转存，约 2–5 分钟后可播。";
  }
  return statusCard(s);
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
  // tags 做成 genreItems（原样全上，不过滤；服务端 v1.2.3 起 /scene 回 tags）。
  // v1.2.6：按 Watch v1.4.3 的干净状态，这里只有 tags，没有模特名标签。
  if (Array.isArray(d.tags) && d.tags.length) {
    item.genreItems = d.tags.map(function (t) {
      return { id: String(t), title: String(t) };
    });
  }
  // 模特放 peoples，不放 relatedItems——放 relatedItems 会被 Rex 渲染成
  // “暂无评分”的人物卡，作品数被盖住。avatar 用封面。抄 Watch v1.3.0。
  var mSlug0 = String(d.model || "").trim().toLowerCase();
  if (mSlug0) {
    item.peoples = [{
      id: "model:" + mSlug0, link: "model:" + mSlug0,
      title: d.modelName || d.model || mSlug0,
      avatar: d.poster || "", role: "模特",
    }];
  }
  // v1.2.6 详情只看不下（抄 Watch v1.3.0）：只调只读 peek 看这部在云端好了没，
  // 绝不调无 peek 的 /stream（那会触发新片转存）。ready 才挂 videoUrl；没 ready
  // 就不挂，在简介末尾加一行 peek 到的实时状态。下载只在点播放时走 loadResource。
  // peek 查不到也不影响详情页本身（try 包住，什么都不写）。
  try {
    var s = await getJson(b + "/stream?u=" + encodeURIComponent(link) + "&peek=1");
    if (s.status === "ready" && Array.isArray(s.streams) && s.streams.length) {
      var u = String(s.streams[0].url || "");
      if (u.charAt(0) === "/") u = b + u;
      item.videoUrl = freshPlayUrl(u);
      if (s.streams[0].name) item.subtitle = (item.subtitle ? item.subtitle + " · " : "") + s.streams[0].name;
    } else if (s.status) {
      item.description = (item.description ? item.description + "\n" : "")
        + detailHint(s);
    }
  } catch (e) { /* peek 查不到不影响详情页，播放时再由 loadResource 查 */ }
  // 相似作品：只放她别的作品（最多 9 部）。v1.2.3 的“全部作品 · N 部”模特卡已删
  // （v1.2.6）：Watch 同款卡在真机上已证实是坏的——Rex 不接受从 relatedItems
  // 点进来的 albumList，会把它硬渲染成一部视频的详情页，所以相关行里放列表
  // 入口走不通；Watch v1.4.3 已经把它删了。模特作品页（loadModelPage）本身
  // 留着，peoples 的 model: 链接还能进。
  try {
    var mSlug = String(d.model || "").trim().toLowerCase();
    if (mSlug) {
      var mCat = await getJson(b + "/catalog?model=" + encodeURIComponent(mSlug) + "&page=1");
      if (mCat && Array.isArray(mCat.items) && mCat.items.length) {
        var rel = [];
        for (var ri = 0; ri < mCat.items.length && rel.length < 9; ri++) {
          var rc = mCat.items[ri];
          if (String(rc.url || rc.id || "") === String(d.url || link)) continue;
          rel.push(toItem(rc));
        }
        if (rel.length) item.relatedItems = rel;
      }
    }
  } catch (e) { /* 相似作品失败不影响详情页 */ }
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
  // 非 ready 恢复 v1.2.4 之前的 throw（v1.2.6，抄 Watch v1.3.3 的回滚：真机证实
  // Rex 不渲染 url:"" 的流卡，占位卡等于没加）。文案是 statusCard 的状态+下一步。
  if (d.status) throw new Error(statusCard(d));
  throw new Error("服务没给出流。");
}
