(function (global) {
  'use strict';
  var __mods = {};

  // 把相对 require('./x.js') 按当前模块目录解析成规范 id
  function normalize(base, rel) {
    if (rel.charAt(0) !== '.') return rel;
    var parts = base.split('/');
    parts.pop();
    rel.split('/').forEach(function (seg) {
      if (seg === '' || seg === '.') return;
      if (seg === '..') parts.pop();
      else parts.push(seg);
    });
    return parts.join('/');
  }

  function req(id, from) {
    var key = normalize(from || '', id);
    if (Object.prototype.hasOwnProperty.call(__mods, key)) return __mods[key];
    throw new Error('[bundle] 找不到模块: ' + id + (from ? ' (来自 ' + from + ')' : ''));
  }

  // 先放占位 exports，再执行 factory，兼容模块间互相引用
  function define(id, factory) {
    var module = { exports: {} };
    __mods[id] = module.exports;
    factory(module, module.exports, function (r) { return req(r, id); });
    __mods[id] = module.exports;
  }

  define("utils/nav.js", function (module, exports, require) {
/**
 * 导航算法工具：建图、Dijkstra 最短路、几何吸附
 * 纯 JavaScript，无第三方依赖，可直接在微信小程序 / Node 中运行
 */

// 由节点 + 走廊链构建邻接表 { nodeId: [{to, w}] }
function buildGraph(nodes, chains) {
  var adj = {};
  Object.keys(nodes).forEach(function (id) { adj[id] = []; });
  chains.forEach(function (chain) {
    for (var i = 0; i < chain.length - 1; i++) {
      var a = chain[i], b = chain[i + 1];
      var pa = nodes[a], pb = nodes[b];
      if (!pa || !pb) {
        console.warn('[nav] 走廊链引用了不存在的节点：', a, b);
        continue;
      }
      var w = Math.hypot(pa[0] - pb[0], pa[1] - pb[1]);
      adj[a].push({ to: b, w: w });
      adj[b].push({ to: a, w: w });
    }
  });
  return adj;
}

// Dijkstra：返回 { path: [nodeId...], dist }，不可达返回 null
function dijkstra(adj, start, end) {
  if (!adj[start] || !adj[end]) return null;
  if (start === end) return { path: [start], dist: 0 };

  var dist = {}, prev = {}, visited = {};
  Object.keys(adj).forEach(function (id) { dist[id] = Infinity; });
  dist[start] = 0;
  var queue = [{ id: start, d: 0 }];

  while (queue.length) {
    // 图规模很小（< 200 节点），线性取最小值足够快且实现稳定
    var best = 0;
    for (var i = 1; i < queue.length; i++) {
      if (queue[i].d < queue[best].d) best = i;
    }
    var cur = queue.splice(best, 1)[0];
    if (visited[cur.id]) continue;
    visited[cur.id] = true;
    if (cur.id === end) break;

    adj[cur.id].forEach(function (e) {
      var nd = cur.d + e.w;
      if (nd < dist[e.to]) {
        dist[e.to] = nd;
        prev[e.to] = cur.id;
        queue.push({ id: e.to, d: nd });
      }
    });
  }

  if (!isFinite(dist[end])) return null;
  var path = [end];
  while (path[0] !== start) {
    if (!prev[path[0]]) return null;
    path.unshift(prev[path[0]]);
  }
  return { path: path, dist: dist[end] };
}

// 距 pos 最近的图节点
function nearestNode(nodes, pos) {
  var best = null, bd = Infinity;
  Object.keys(nodes).forEach(function (id) {
    var p = nodes[id];
    var d = Math.hypot(p[0] - pos.x, p[1] - pos.y);
    if (d < bd) { bd = d; best = id; }
  });
  return best;
}

/**
 * 把任意点吸附到最近的走廊线段上
 * 返回 { x, y, dist, chainIndex, segIndex }（dist 为到走廊的距离）
 */
function snapToChains(nodes, chains, pos) {
  var best = null;
  chains.forEach(function (chain, ci) {
    for (var i = 0; i < chain.length - 1; i++) {
      var a = nodes[chain[i]], b = nodes[chain[i + 1]];
      if (!a || !b) continue;
      var abx = b[0] - a[0], aby = b[1] - a[1];
      var len2 = abx * abx + aby * aby;
      var t = len2 === 0 ? 0 : ((pos.x - a[0]) * abx + (pos.y - a[1]) * aby) / len2;
      t = Math.max(0, Math.min(1, t));
      var px = a[0] + abx * t, py = a[1] + aby * t;
      var d = Math.hypot(pos.x - px, pos.y - py);
      if (!best || d < best.dist) {
        best = { x: px, y: py, dist: d, chainIndex: ci, segIndex: i, t: t };
      }
    }
  });
  return best;
}

// 两点方位角（0=北，顺时针，度）
function bearing(from, to) {
  var dx = to.x - from.x, dy = to.y - from.y;
  var deg = Math.atan2(dx, -dy) * 180 / Math.PI;
  return (deg + 360) % 360;
}

// 两角之间的最短有向差值（-180, 180]，天然处理 359°→1° 跳变
function angleDiff(a, b) {
  return ((b - a + 540) % 360) - 180;
}

// 角度平滑插值（处理 359°→1° 跳变）
function lerpAngle(a, b, t) {
  return (a + angleDiff(a, b) * t + 360) % 360;
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

module.exports = {
  buildGraph: buildGraph,
  dijkstra: dijkstra,
  nearestNode: nearestNode,
  snapToChains: snapToChains,
  bearing: bearing,
  angleDiff: angleDiff,
  lerpAngle: lerpAngle,
  clamp: clamp
};

  });

  define("data/buildings/yijiao.js", function (module, exports, require) {
/**
 * 上海外国语大学 第一教学楼 1F-4F 楼层数据
 * 房名、英文名、房间索引分组依据《教学楼平面图.pdf》整理
 * ---------------------------------------------------------------
 * 方位说明：来源图无指北针/方位标识，无法判断真实地理朝向。
 * 所有设施/门名称均用「图左上/图右上/图右侧/图左侧/图右下/图左下/图上侧/图下侧」
 * 等图面相对位置描述，不表示真实东西南北。
 * 坐标系：单位≈米，x 向右（图右），y 向下（图下），上排走廊在图上方。
 * 同一坐标框架覆盖全部楼层；楼梯在垂直方向把各层连成一张图。
 * 改房间/走廊坐标只改本文件即可生效。
 * ---------------------------------------------------------------
 */

const BUILDING = {
  name: '上海外国语大学 第一教学楼',
  short: '上外一教',
  en: 'SISU Teaching Building I',
  note: '依据楼内楼层索引牌与《教学楼平面图.pdf》重绘 · 导航示意，非测绘平面图'
};

// 房间类别 → 颜色、中文名、英文名（与 PDF 图例一致）
const CAT_META = {
  classroom: {
    label: '教室', en: 'Classroom', short: '教室',
    fill: '#C7D6EA', stroke: '#8FA9CC', ink: '#2C4A6B'
  },
  lab: {
    label: '实验 / 实践', en: 'Lab / Studio', short: '实验',
    fill: '#C4E3DA', stroke: '#6FA898', ink: '#24584C'
  },
  office: {
    label: '办公室', en: 'Office', short: '办公',
    fill: '#CDE9C6', stroke: '#7FBF7B', ink: '#2F5A2B'
  },
  meeting: {
    label: '会议 / 研讨', en: 'Meeting', short: '会议',
    fill: '#F7DCB4', stroke: '#D9A93E', ink: '#6B4A0B'
  },
  archive: {
    label: '资料 / 档案', en: 'Archive', short: '资料',
    fill: '#E3D3E8', stroke: '#A97FB8', ink: '#4F2D5C'
  },
  service: {
    label: '交通 / 服务', en: 'Circulation', short: '服务',
    fill: '#E4E5E7', stroke: '#B5B9BF', ink: '#3D444C'
  }
};
const CAT_ORDER = ['classroom', 'lab', 'office', 'meeting', 'archive', 'service'];

// 设施 → 图例与画布图标
const POI_META = {
  toilet: { label: '卫生间', en: 'Restroom', short: 'WC', fill: '#8A97A5' },
  stairs: { label: '楼梯', en: 'Stairs', short: 'ST', fill: '#F2C94C' },
  entrance: { label: '出入口', en: 'Entrance', short: 'IN', fill: '#EA4335' },
  boiler: { label: '开水间', en: 'Boiler Room', short: '开水', fill: '#7A9E9F' },
  tea: { label: '茶水间', en: 'Break Room', short: '茶', fill: '#B58A5E' },
  cafe: { label: '咖啡吧', en: 'Cafe', short: '咖', fill: '#A9744F' },
  garden: { label: '中庭花园', en: 'Garden', short: '园', fill: '#5FA88A' }
};

// 楼层标题与图纸范围（frame 用于自动缩放，outline 用于 3F 的 L 形楼体）
const FLOOR_META = {
  '1F': {
    name: '一层', en: '1st Floor',
    sub: '国教教学区 · 大楼管理与网络机房',
    frame: { x1: 0, y1: 0, x2: 64.4, y2: 42.4 },
    outline: null,
    corridorLabels: [{ x: 30, y: 8 }, { x: 58, y: 23, rotate: 90 }, { x: 31, y: 36 }]
  },
  '2F': {
    name: '二层', en: '2nd Floor',
    sub: '新传（SIC）教学与办公区',
    frame: { x1: 0, y1: 0, x2: 64.4, y2: 42.4 },
    outline: null,
    corridorLabels: [{ x: 30, y: 8 }, { x: 58, y: 23, rotate: 90 }, { x: 31, y: 36 }]
  },
  '3F': {
    name: '三层', en: '3rd Floor',
    sub: '国教（图右下）行政与教师办公区',
    frame: { x1: 2, y1: 0, x2: 64.4, y2: 42.4 },
    outline: [
      [2, 0.5], [64.2, 0.5], [64.2, 42.2], [23, 42.2], [23, 15.5], [2, 15.5]
    ],
    corridorLabels: [{ x: 34, y: 8 }]
  },
  '4F': {
    name: '四层', en: '4th Floor',
    sub: '教室（仅图右上角局部）',
    frame: { x1: 33.5, y1: 0, x2: 64.4, y2: 35.5 },
    outline: [
      [34, 0.5], [63.6, 0.5], [63.6, 34.8], [34, 34.8]
    ],
    corridorLabels: [{ x: 49, y: 22, rotate: 90 }]
  }
};

// 1F/2F 共用的环形走廊骨架
function ringNodes() {
  return {
    NW: [6, 8], N1: [12, 8], N2: [18, 8], N3: [24, 8], N4: [30, 8],
    N5: [36, 8], N6: [42, 8], N7: [48, 8], N8: [54, 8], NE: [58, 8],
    E1: [58, 14], E2: [58, 20], E3: [58, 26], E4: [58, 32], SE: [58, 36],
    S1: [54, 36], S2: [48, 36], S3: [44, 36], S4: [40, 36], S5: [36, 36],
    S6: [32, 36], S7: [28, 36], S8: [24, 36], S9: [20, 36], S10: [16, 36], S11: [12, 36],
    SW: [6, 36],
    W1: [6, 32], W2: [6, 28], W3: [6, 24], W4: [6, 20], W5: [6, 16], W6: [6, 12]
  };
}
const RING_CHAINS = [
  ['NW', 'N1', 'N2', 'N3', 'N4', 'N5', 'N6', 'N7', 'N8', 'NE'],
  ['NE', 'E1', 'E2', 'E3', 'E4', 'SE'],
  ['SE', 'S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7', 'S8', 'S9', 'S10', 'S11', 'SW'],
  ['SW', 'W1', 'W2', 'W3', 'W4', 'W5', 'W6', 'NW']
];

// 图下侧小房间排的 x 坐标（17 间）
const SOUTH_X = [8.6, 12.2, 15.15, 18.1, 21.05, 24, 26.95, 29.9, 32.85, 35.8, 38.75, 41.7, 44.65, 47.6, 50.55, 53.5, 56.4];
const SOUTH_NODES = ['SW', 'S11', 'S10', 'S9', 'S9', 'S8', 'S7', 'S6', 'S6', 'S5', 'S4', 'S4', 'S3', 'S2', 'S1', 'S1', 'S1'];

// start: 在 SOUTH_X/SOUTH_NODES 中的起始下标。
// 1F 的位置 0 已被拐角教室 R120-121 占用，办公室须从下标 1 起排，
// 否则 R119 会与 R120-121 中心完全重合（图面上二者是相邻两间）。
function southRow(ids, cat, start) {
  const off = start || 0;
  return ids.map((id, i) => ({
    id, name: id, node: SOUTH_NODES[off + i],
    cx: SOUTH_X[off + i], cy: 39.8, w: i === 0 && off === 0 ? 3.7 : 2.78, h: 4.4, cat
  }));
}

/* ---------------- 1F ---------------- */
const F1 = {
  id: '1F',
  nodes: ringNodes(),
  chains: RING_CHAINS,
  courtyard: { x1: 14, y1: 15.5, x2: 48, y2: 28.5, label: '中 庭' },
  voids: [],
  rooms: [
    // 图上排教室
    ...[['R127-128', 12], ['R131-132', 18], ['R135-136', 24], ['R140-141', 30], ['R144-145', 36], ['R146-147', 42], ['R148-149', 48]]
      .map(([id, cx], i) => ({ id, name: id, node: 'N' + (i + 1), cx, cy: 3.2, w: 5.6, h: 5.2, cat: 'classroom' })),
    // 图左侧
    { id: 'R126', name: '大楼管理办公室', node: 'W6', cx: 2.4, cy: 12.6, w: 4, h: 4.6, cat: 'office' },
    ...['R125', 'R124', 'R123', 'R122'].map((id, i) => ({ id, name: id, node: 'W' + (5 - i), cx: 2.4, cy: 16.6 + i * 4, w: 4, h: 3.6, cat: 'lab' })),
    // 图右侧
    { id: 'R150', name: '新传资料室', node: 'E1', cx: 61.6, cy: 13, w: 4.8, h: 7, cat: 'archive' },
    { id: 'R151-152', name: '教室', node: 'E3', cx: 61.6, cy: 21, w: 4.8, h: 8, cat: 'classroom' },
    { id: 'R101-102', name: '教室', node: 'E4', cx: 61.6, cy: 31, w: 4.8, h: 7, cat: 'classroom' },
    // 内排（北廊与庭院之间）
    ...[['R129-130', 17.5], ['R133-134', 24], ['R138-139', 30], ['R142-143', 36]]
      .map(([id, cx], i) => ({ id, name: id, node: 'N' + (i + 2), cx, cy: 12.6, w: 5.6, h: 4.2, cat: 'classroom' })),
    // 图上排中部（学生网络工作室）
    { id: 'R137', name: '学生网络工作室', node: 'N6', cx: 43, cy: 12.6, w: 9, h: 5, cat: 'office' },
    // 图右侧中部大教室
    { id: 'R154-155', name: '教室', node: 'E2', cx: 52, cy: 22, w: 10, h: 6, cat: 'classroom' },
    // 图下侧一排
    { id: 'R120-121', name: '教室', node: 'SW', cx: 8.6, cy: 39.8, w: 3.8, h: 4.4, cat: 'classroom' },
    ...southRow(['R119', 'R118', 'R117', 'R116', 'R115', 'R114', 'R113', 'R112', 'R111', 'R110', 'R109', 'R108', 'R107', 'R106'], 'office', 1),
    { id: 'R104-105', name: '国教会议室', node: 'S1', cx: 53.5, cy: 39.8, w: 3.4, h: 4.4, cat: 'meeting' },
    { id: 'R103', name: '国教教师办公室', node: 'S1', cx: 56.4, cy: 39.8, w: 2.9, h: 4.4, cat: 'office' }
  ],
  pois: [
    { id: 'stair-nw', name: '楼梯（图左上）', kind: 'stairs', node: 'NW', cx: 6, cy: 10 },
    { id: 'stair-ne', name: '楼梯（图右上）', kind: 'stairs', node: 'N8', cx: 56, cy: 10 },
    { id: 'stair-sw', name: '楼梯（图左下）', kind: 'stairs', node: 'SW', cx: 6, cy: 34 },
    { id: 'stair-se', name: '楼梯（图右下）', kind: 'stairs', node: 'S2', cx: 50, cy: 34 },
    { id: 'toilet-ne', name: '卫生间（图右上）', kind: 'toilet', node: 'NE', cx: 58, cy: 16 },
    { id: 'toilet-se', name: '卫生间（图右下）', kind: 'toilet', node: 'S1', cx: 52, cy: 34 },
    { id: 'entrance', name: '出入口示意（图左下）', kind: 'entrance', node: 'SW', cx: 4, cy: 38, en: 'Entrance (bottom-left on plan, indicative)' },
    { id: 'entrance-n', name: '出入口示意（图上侧）', kind: 'entrance', node: 'N2', cx: 21, cy: 0.8, en: 'Entrance (top on plan, indicative)' },
    { id: 'entrance-e', name: '出入口示意（图右侧）', kind: 'entrance', node: 'E3', cx: 63, cy: 24, en: 'Entrance (right on plan, indicative)' },
    { id: 'entrance-w', name: '出入口示意（图左侧）', kind: 'entrance', node: 'W4', cx: 1, cy: 18, en: 'Entrance (left on plan, indicative)' },
    { id: 'entrance-s', name: '出入口示意（图下侧）', kind: 'entrance', node: 'S6', cx: 34, cy: 42, en: 'Entrance (bottom on plan, indicative)' }
  ]
};

/* ---------------- 2F ---------------- */
const F2 = {
  id: '2F',
  nodes: ringNodes(),
  chains: RING_CHAINS,
  courtyard: { x1: 14, y1: 15.5, x2: 48, y2: 28.5, label: '中 庭' },
  voids: [],
  rooms: [
    // 图上排教室（8 间）
    ...[['R229-230', 9.5, 'NW'], ['R233-234', 16, 'N1'], ['R241-242', 22.5, 'N2'], ['R245-246', 29, 'N3'],
    ['R249-250', 35.5, 'N4'], ['R251-252', 42, 'N6'], ['R253-254', 48.5, 'N7'], ['R255', 55, 'N8']]
      .map(([id, cx, node]) => ({ id, name: id, node, cx, cy: 3.2, w: 6.2, h: 5.2, cat: 'classroom' })),
    // 图左侧实验教学
    ...['R228', 'R227', 'R226', 'R225', 'R224'].map((id, i) => ({ id, name: id, node: 'W' + (6 - i), cx: 2.4, cy: 12.6 + i * 4, w: 4, h: 3.6, cat: 'lab' })),
    // 图右侧教师办公 / 辅导员 / 院长书记
    ...[['R256-257', 11.5, 'E1'], ['R258', 16, 'E1'], ['R259', 20.5, 'E2'], ['R260', 25, 'E3'], ['R201-202', 29.5, 'E4'], ['R203', 34, 'SE']]
      .map(([id, cy, node]) => ({ id, name: id, node, cx: 61.6, cy, w: 4.8, h: 4.2, cat: 'office' })),
    // 内排教室
    ...[['R231-232', 17], ['R235-236', 23], ['R237-238', 29], ['R239-240', 35], ['R243-244', 41], ['R247-248', 46.5]]
      .map(([id, cx], i) => ({ id, name: id, node: 'N' + (i + 2), cx, cy: 12.6, w: 5.6, h: 4.2, cat: 'classroom' })),
    // 庭院中央
    { id: 'R262-263', name: '教室', node: 'S6', cx: 31, cy: 22, w: 12, h: 7, cat: 'classroom' },
    // 图下侧一排（新传教师办公室 + 学院办公室）
    ...southRow(['R223', 'R222', 'R221', 'R220', 'R219', 'R218', 'R217', 'R216', 'R215', 'R214-213', 'R211', 'R210', 'R209', 'R208', 'R207', 'R206', 'R205-204'], 'office')
  ],
  pois: [
    { id: 'stair-nw', name: '楼梯（图左上）', kind: 'stairs', node: 'NW', cx: 6, cy: 10 },
    { id: 'stair-ne', name: '楼梯（图右上）', kind: 'stairs', node: 'N8', cx: 56, cy: 10 },
    { id: 'stair-sw', name: '楼梯（图左下）', kind: 'stairs', node: 'SW', cx: 6, cy: 34 },
    { id: 'stair-se', name: '楼梯（图右下）', kind: 'stairs', node: 'S2', cx: 50, cy: 34 },
    { id: 'toilet-ne', name: '卫生间（图右上）', kind: 'toilet', node: 'NE', cx: 58, cy: 16 },
    { id: 'toilet-se', name: '卫生间（图右下）', kind: 'toilet', node: 'S1', cx: 52, cy: 34 },
    { id: 'entrance-e', name: '出入口示意（图右侧）', kind: 'entrance', node: 'E4', cx: 63, cy: 30, en: 'Entrance (right on plan, indicative)' },
    { id: 'entrance-se', name: '出入口示意（图右下）', kind: 'entrance', node: 'SE', cx: 61, cy: 36, en: 'Entrance (bottom-right on plan, indicative)' }
  ]
};

/* ---------------- 3F（图左侧无此层，L 形：图上排走廊 + 图右翼 + 图右下排） ---------------- */
const F3 = {
  id: '3F',
  nodes: {
    NW: [6, 8], N1: [12, 8], N2: [18, 8], N3: [24, 8], N4: [30, 8],
    N5: [36, 8], N6: [42, 8], N7: [48, 8], N8: [54, 8], NE: [58, 8],
    E1: [58, 14], E2: [58, 20], E3: [58, 26], E4: [58, 32], SE: [58, 36],
    S1: [54, 36], S2: [50, 36], S3: [46, 36], S4: [42, 36], S5: [38, 36], S6: [34, 36], S7: [30, 36], S8: [26, 36]
  },
  chains: [
    ['NW', 'N1', 'N2', 'N3', 'N4', 'N5', 'N6', 'N7', 'N8', 'NE'],
    ['NE', 'E1', 'E2', 'E3', 'E4', 'SE'],
    ['SE', 'S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7', 'S8']
  ],
  courtyard: null,
  voids: [
    { x1: 2.4, y1: 15.9, x2: 23, y2: 41.8, label: '本层无此区域', sub: '图左侧 / 图左下角' },
    { x1: 26.5, y1: 24, x2: 54, y2: 33, label: '中庭上空', sub: '不可达' }
  ],
  rooms: [
    // 图上排
    ...[['R313-314', 13, 'N1'], ['R315-316', 19, 'N2'], ['R317-318', 25, 'N3'], ['R319-320', 31, 'N4'], ['R321-322', 37, 'N5'], ['R323-324', 43, 'N6'], ['R325-326', 49, 'N7']]
      .map(([id, cx, node]) => ({ id, name: id, node, cx, cy: 3.2, w: 5.6, h: 5.2, cat: 'classroom' })),
    { id: 'R327', name: '国教研讨室', node: 'N8', cx: 55, cy: 3.2, w: 5.6, h: 5.2, cat: 'meeting' },
    // 内排（图左上内圈）
    { id: 'R312A', name: '国教学工办', node: 'N1', cx: 13, cy: 12.6, w: 6.2, h: 4.2, cat: 'office' },
    { id: 'R312B', name: '国教信息化教学实践工作室', node: 'N2', cx: 20, cy: 12.6, w: 6.2, h: 4.2, cat: 'lab' },
    { id: 'R334-335', name: '教室', node: 'E2', cx: 42, cy: 20, w: 10, h: 6.5, cat: 'classroom' },
    // 图右侧
    { id: 'R328-329', name: '教室', node: 'E1', cx: 61.6, cy: 11.5, w: 4.8, h: 4.6, cat: 'classroom' },
    { id: 'R330-331', name: '教室', node: 'E2', cx: 61.6, cy: 16.5, w: 4.8, h: 4.6, cat: 'classroom' },
    { id: 'R332', name: '国教学工办', node: 'E3', cx: 61.6, cy: 21.5, w: 4.8, h: 4.6, cat: 'office' },
    { id: 'R301-302', name: '教室', node: 'E3', cx: 61.6, cy: 27, w: 4.8, h: 4.6, cat: 'classroom' },
    { id: 'R303', name: '国教党员之家', node: 'E4', cx: 61.6, cy: 32.5, w: 4.8, h: 4.6, cat: 'meeting' },
    // 图下侧一排（国教办公室）
    ...[['R311', 29.9, 'S7'], ['R310', 33.6, 'S6'], ['R309', 37.3, 'S5'], ['R308', 41, 'S4'], ['R307', 44.7, 'S3'], ['R306', 48.4, 'S2'], ['R305B', 52.1, 'S1'], ['R305A', 55.8, 'S1']]
      .map(([id, cx, node]) => ({ id, name: id, node, cx, cy: 39.8, w: 3.15, h: 4.4, cat: 'office' }))
  ],
  pois: [
    { id: 'stair-nw', name: '楼梯（图左上）', kind: 'stairs', node: 'NW', cx: 6, cy: 10 },
    { id: 'stair-ne', name: '楼梯（图右上）', kind: 'stairs', node: 'N8', cx: 56, cy: 10 },
    { id: 'stair-se', name: '楼梯（图右下）', kind: 'stairs', node: 'E4', cx: 55, cy: 30 },
    { id: 'toilet-nw', name: '卫生间（图左上）', kind: 'toilet', node: 'N1', cx: 10, cy: 11.6 },
    { id: 'toilet-ne', name: '卫生间（图右上）', kind: 'toilet', node: 'N8', cx: 58, cy: 14 }
  ]
};

/* ---------------- 4F（仅图右上角） ---------------- */
const F4 = {
  id: '4F',
  nodes: {
    C1: [49, 6], C2: [49, 16], C3: [49, 30],
    STN: [58, 6], STS: [58, 30]
  },
  chains: [
    ['STN', 'C1', 'C2', 'C3', 'STS']
  ],
  courtyard: null,
  voids: [
    { x1: 2, y1: 2, x2: 33, y2: 41, label: '下层屋面', sub: '不可达' }
  ],
  rooms: [
    { id: 'R402-403', name: '教室', node: 'C2', cx: 40, cy: 12.5, w: 10, h: 15, cat: 'classroom' },
    { id: 'R401', name: '教室', node: 'C1', cx: 57, cy: 10, w: 9, h: 7, cat: 'classroom' },
    { id: 'R404', name: '教室', node: 'C2', cx: 57, cy: 18, w: 9, h: 6, cat: 'classroom' },
    { id: 'R405', name: '教室', node: 'C3', cx: 57, cy: 26, w: 9, h: 7, cat: 'classroom' }
  ],
  pois: [
    { id: 'stair-ne', name: '楼梯（图右上）', kind: 'stairs', node: 'STN', cx: 59, cy: 3.5 },
    { id: 'stair-se', name: '楼梯（图右下）', kind: 'stairs', node: 'STS', cx: 59, cy: 31.5 }
  ]
};

/* ---------------- 本层房间索引分组（与 PDF 索引一致） ---------------- */
const ROOM_GROUPS = {
  '1F': [
    { key: 'R101-102', range: 'R101-102', name: '教室', en: 'Classroom', cat: 'classroom', ids: ['R101-102'] },
    { key: 'R103', range: 'R103 · R106-R119', name: '国教教师办公室', en: 'Faculty Office (bottom-right on plan)', cat: 'office', ids: ['R103', 'R119', 'R118', 'R117', 'R116', 'R115', 'R114', 'R113', 'R112', 'R111', 'R110', 'R109', 'R108', 'R107', 'R106'] },
    { key: 'R104-105', range: 'R104-105', name: '国教会议室', en: 'Conference Room (bottom-right on plan)', cat: 'meeting', ids: ['R104-105'] },
    { key: 'R120-121', range: 'R120-121', name: '教室', en: 'Classroom', cat: 'classroom', ids: ['R120-121'] },
    { key: 'R122-125', range: 'R122-R125', name: '国教教学实践工作室', en: 'Learning Studio (bottom-right on plan)', cat: 'lab', ids: ['R125', 'R124', 'R123', 'R122'] },
    { key: 'R126', range: 'R126', name: '大楼管理办公室', en: 'Building Manager Office', cat: 'office', ids: ['R126'] },
    { key: 'R127-136', range: 'R127-R136', name: '教室', en: 'Classroom', cat: 'classroom', ids: ['R127-128', 'R129-130', 'R131-132', 'R133-134', 'R135-136'] },
    { key: 'R137', range: 'R137', name: '学生网络工作室', en: 'Student Network Studio', cat: 'office', ids: ['R137'] },
    { key: 'R138-149', range: 'R138-R149', name: '教室', en: 'Classroom', cat: 'classroom', ids: ['R138-139', 'R140-141', 'R142-143', 'R144-145', 'R146-147', 'R148-149'] },
    { key: 'R150', range: 'R150', name: '新传资料室', en: 'SIC Archive Room', cat: 'archive', ids: ['R150'] },
    { key: 'R151-152', range: 'R151-152', name: '教室', en: 'Classroom', cat: 'classroom', ids: ['R151-152'] },
    { key: 'R154-155', range: 'R154-155', name: '教室', en: 'Classroom', cat: 'classroom', ids: ['R154-155'] }
  ],
  '2F': [
    { key: 'R201-202', range: 'R201-202', name: '新传辅导员办公室', en: 'SIC Student Advisors', cat: 'office', ids: ['R201-202'] },
    { key: 'R203', range: 'R203', name: '新传院长 / 书记办公室', en: 'SIC Dean / Party Secretary', cat: 'office', ids: ['R203'] },
    { key: 'R204-205', range: 'R204-205', name: '新传学院办公室', en: 'SIC School Office', cat: 'office', ids: ['R205-204'] },
    { key: 'R206-223', range: 'R206-R223', name: '新传教师办公室', en: 'SIC Faculty Office', cat: 'office', ids: ['R223', 'R222', 'R221', 'R220', 'R219', 'R218', 'R217', 'R216', 'R215', 'R214-213', 'R211', 'R210', 'R209', 'R208', 'R207', 'R206'] },
    { key: 'R224-228', range: 'R224-R228', name: '新传实验教学中心', en: 'SIC Media Labs', cat: 'lab', ids: ['R228', 'R227', 'R226', 'R225', 'R224'] },
    { key: 'R229-252', range: 'R229-R252', name: '教室', en: 'Classroom', cat: 'classroom', ids: ['R229-230', 'R231-232', 'R233-234', 'R235-236', 'R237-238', 'R239-240', 'R241-242', 'R243-244', 'R245-246', 'R247-248', 'R249-250', 'R251-252'] },
    { key: 'R253-255', range: 'R253-R255', name: '教室', en: 'Classroom', cat: 'classroom', ids: ['R253-254', 'R255'] },
    { key: 'R256-260', range: 'R256-R260', name: '新传教师办公室', en: 'SIC Faculty Office', cat: 'office', ids: ['R256-257', 'R258', 'R259', 'R260'] },
    { key: 'R262-263', range: 'R262-263', name: '教室', en: 'Classroom', cat: 'classroom', ids: ['R262-263'] }
  ],
  '3F': [
    { key: 'R301-302', range: 'R301-302', name: '教室', en: 'Classroom', cat: 'classroom', ids: ['R301-302'] },
    { key: 'R303', range: 'R303', name: '国教党员之家', en: 'CPC Activities Room (bottom-right on plan)', cat: 'meeting', ids: ['R303'] },
    { key: 'R305A', range: 'R305A', name: '国教教师办公室', en: 'Faculty Office (bottom-right on plan)', cat: 'office', ids: ['R305A'] },
    { key: 'R305B-308', range: 'R305B · R307-R308', name: '国教行政办公室', en: 'Administration Office (bottom-right on plan)', cat: 'office', ids: ['R305B', 'R307', 'R308'] },
    { key: 'R306-332', range: 'R306 · R312A · R332', name: '国教学生工作办公室', en: 'Office of Student Affairs (bottom-right on plan)', cat: 'office', ids: ['R306', 'R312A', 'R332'] },
    { key: 'R309-311', range: 'R309-R311', name: '国教教师办公室', en: 'Faculty Office (bottom-right on plan)', cat: 'office', ids: ['R309', 'R310', 'R311'] },
    { key: 'R312B', range: 'R312B', name: '国教信息化教学实践工作室', en: 'IT-assisted Learning Studio', cat: 'lab', ids: ['R312B'] },
    { key: 'R313-326', range: 'R313-R326', name: '教室', en: 'Classroom', cat: 'classroom', ids: ['R313-314', 'R315-316', 'R317-318', 'R319-320', 'R321-322', 'R323-324', 'R325-326'] },
    { key: 'R327', range: 'R327', name: '国创创新创业教研室', en: 'Innovation & Entrepreneurship Seminar Room', cat: 'meeting', ids: ['R327'] },
    { key: 'R328-331', range: 'R328-R331', name: '教室', en: 'Classroom', cat: 'classroom', ids: ['R328-329', 'R330-331'] },
    { key: 'R334-335', range: 'R334-335', name: '教室', en: 'Classroom', cat: 'classroom', ids: ['R334-335'] }
  ],
  '4F': [
    { key: 'R401', range: 'R401', name: '教室', en: 'Classroom', cat: 'classroom', ids: ['R401'] },
    { key: 'R402-403', range: 'R402-403', name: '教室', en: 'Classroom', cat: 'classroom', ids: ['R402-403'] },
    { key: 'R404', range: 'R404', name: '教室', en: 'Classroom', cat: 'classroom', ids: ['R404'] },
    { key: 'R405', range: 'R405', name: '教室', en: 'Classroom', cat: 'classroom', ids: ['R405'] }
  ]
};

const FLOORS = { '1F': F1, '2F': F2, '3F': F3, '4F': F4 };
const FLOOR_LIST = ['1F', '2F', '3F', '4F'];

/**
 * 跨楼层垂直连接（楼梯）
 * a/b 为「楼层:节点」，cost 为换算步行成本（米）
 */
const VERTICAL_LINKS = [
  { a: '1F:NW', b: '2F:NW', cost: 8, name: '楼梯（图左上）', kind: 'stairs' },
  { a: '2F:NW', b: '3F:NW', cost: 8, name: '楼梯（图左上）', kind: 'stairs' },
  { a: '1F:N8', b: '2F:N8', cost: 8, name: '楼梯（图右上）', kind: 'stairs' },
  { a: '2F:N8', b: '3F:N8', cost: 8, name: '楼梯（图右上）', kind: 'stairs' },
  { a: '3F:N8', b: '4F:STN', cost: 8, name: '楼梯（图右上）', kind: 'stairs' },
  { a: '1F:SW', b: '2F:SW', cost: 8, name: '楼梯（图左下）', kind: 'stairs' },
  { a: '1F:S2', b: '2F:S2', cost: 8, name: '楼梯（图右下）', kind: 'stairs' },
  { a: '2F:S2', b: '3F:E4', cost: 8, name: '楼梯（图右下）', kind: 'stairs' },
  { a: '3F:E4', b: '4F:STS', cost: 8, name: '楼梯（图右下）', kind: 'stairs' }
];

// 走廊半宽（绘制用，米）
const CORRIDOR_HALF_WIDTH = 2.1;

/**
 * GPS 校准（真机定位用）：填两个已知点的经纬度与图纸坐标
 * 注意 GPS 无法判断楼层，定位楼层以当前选中楼层为准
 */
const CALIBRATION = null;
// 示例：
// const CALIBRATION = {
//   p1: { lng: 121.19760, lat: 31.05760, x: 6, y: 36 },
//   p2: { lng: 121.19820, lat: 31.05720, x: 58, y: 8 }
// };

// 初始“我的位置”：1F 图上侧门（R131-132 与 R135-136 之间，导览牌所在位置）
const DEFAULT_POS = { x: 21, y: 8, floor: '1F', label: '图上侧门' };

/* ---------------- 把分组信息回填到房间与楼层 ---------------- */
function applyMetadata() {
  const groupLookup = {};
  FLOOR_LIST.forEach(f => {
    const meta = FLOOR_META[f];
    const floor = FLOORS[f];
    floor.name = meta.name;
    floor.en = meta.en;
    floor.sub = meta.sub;
    floor.frame = meta.frame;
    floor.outline = meta.outline;
    floor.corridorLabels = meta.corridorLabels;

    groupLookup[f] = {};
    ROOM_GROUPS[f].forEach(g => {
      g.ids.forEach(id => {
        if (groupLookup[f][id]) console.warn(`[floors] ${f} 房间 ${id} 重复分组`);
        groupLookup[f][id] = g;
      });
    });

    floor.rooms.forEach(r => {
      const g = groupLookup[f][r.id];
      if (!g) {
        console.warn(`[floors] ${f} 房间 ${r.id} 未出现在索引分组中`);
        r.group = CAT_META[r.cat].label;
        r.en = CAT_META[r.cat].en;
        r.range = r.id;
        return;
      }
      r.cat = g.cat;
      r.group = g.name;
      r.en = g.en;
      r.range = g.range;
    });

    floor.pois.forEach(p => {
      const m = POI_META[p.kind] || POI_META.toilet;
      p.label = p.name || m.label;
      p.en = p.en || m.en;
    });
  });
}
applyMetadata();

module.exports = {
  BUILDING,
  CAT_META,
  CAT_ORDER,
  POI_META,
  FLOOR_META,
  FLOORS,
  FLOOR_LIST,
  ROOM_GROUPS,
  VERTICAL_LINKS,
  CORRIDOR_HALF_WIDTH,
  CALIBRATION,
  DEFAULT_POS
};

  });

  define("data/buildings/erjiao.js", function (module, exports, require) {
/**
 * 上海外国语大学 第二教学楼 1F-4F 楼层数据
 * ---------------------------------------------------------------
 * 来源：用户提供的二教导视平面图照片（2026-11，总图 + 每层分区特写）。
 * 方位说明：来源图无指北针/方位标识，无法判断真实地理朝向；所有设施与门
 * 名称均用「图左上/图右上/图右侧/图左侧/图右下/图左下」等图面相对位置描述，
 * 不表示真实东西南北。
 * 布局：灰色教室区在左半侧（主翼 Z 形走廊 + 图右下双排条带），
 *       黄色阶梯教室翼在右半侧（阶梯形三段走廊，1F:150-158 / 2F:252-255 / 3F:356-357；4F 无）。
 *       两翼以图面纵向开阔区（x≈103）分隔，开阔区任意通行，
 *       并通过 3 条水平通道接入大厅翼三段走廊的左端。
 * 大厅翼形状按 2026-11-18 用户提供的各层特写严格绘制：
 *       上段走廊（y=15）→ 图右端竖向段 → 中段走廊（y=26）→ 图左端竖向段 → 下段走廊（y=37），
 *       三层结构一致、房间与设施上下对应。所有通道横平竖直。坐标 x 向右、y 向下。
 * 说明：二教未提供房间索引牌，房间功能按图面色带推定为教室/阶梯教室；
 * 3F 内排最右间图面模糊，按编号规律录入为 R351-353（见该房间 note）。
 */

const BUILDING = {
  name: '上海外国语大学 第二教学楼',
  short: '上外二教',
  en: 'SISU Teaching Building II',
  note: '依据楼层导视平面图重绘；房间功能按图面推定（无索引牌）· 非测绘平面图'
};

const CAT_META = {
  classroom: { label: '教室', en: 'Classroom', short: '教室', fill: '#C7D6EA', stroke: '#8FA9CC', ink: '#2C4A6B' },
  lab: { label: '实验 / 实践', en: 'Lab / Studio', short: '实验', fill: '#C4E3DA', stroke: '#6FA898', ink: '#24584C' },
  office: { label: '办公室', en: 'Office', short: '办公', fill: '#CDE9C6', stroke: '#7FBF7B', ink: '#2F5A2B' },
  meeting: { label: '会议 / 研讨', en: 'Meeting', short: '会议', fill: '#F7DCB4', stroke: '#D9A93E', ink: '#6B4A0B' },
  archive: { label: '资料 / 档案', en: 'Archive', short: '资料', fill: '#E3D3E8', stroke: '#A97FB8', ink: '#4F2D5C' },
  service: { label: '交通 / 服务', en: 'Circulation', short: '服务', fill: '#E4E5E7', stroke: '#B5B9BF', ink: '#3D444C' }
};
const CAT_ORDER = ['classroom', 'lab', 'office', 'meeting', 'archive', 'service'];
const POI_META = {
  toilet: { label: '卫生间', en: 'Restroom', short: 'WC', fill: '#8A97A5' },
  stairs: { label: '楼梯', en: 'Stairs', short: 'ST', fill: '#F2C94C' },
  entrance: { label: '出入口', en: 'Entrance', short: 'IN', fill: '#EA4335' },
  boiler: { label: '开水间', en: 'Boiler Room', short: '开水', fill: '#7A9E9F' },
  tea: { label: '茶水间', en: 'Break Room', short: '茶', fill: '#B58A5E' },
  cafe: { label: '咖啡吧', en: 'Cafe', short: '咖', fill: '#A9744F' },
  garden: { label: '中庭花园', en: 'Garden', short: '园', fill: '#5FA88A' }
};

/* ================= 路网（各层同构；4F 无图右下条带与大厅翼） ================= */

const NODES_MAIN = {
  NWJ: [8, 10], N1: [16, 10], N2: [24, 10], N3: [32, 10], N4: [40, 10], NEJ: [48, 10],
  W1: [8, 16], W2: [8, 22], W3: [8, 28], SJ: [8, 34],
  C1: [26, 34], C2: [50, 34]
};
const NODES_STRIP = { EJ: [52, 37], E1: [60, 37], E2: [68, 37], E3: [76, 37], E4: [84, 37], EEJ: [92, 37] };
// 大厅翼（阶梯形，三层同构，上下对应）：上段 T / 中段 M / 下段 B
const NODES_WING = {
  T1: [107, 15], T2: [116, 15], T3: [126, 15], T4: [136, 15],
  M1: [114, 26], M2: [122, 26], M3: [130, 26], M4: [136, 26],
  B1: [107, 37], B2: [114, 37], B3: [124, 37], B4: [136, 37]
};
// 开阔区（南北向自由通行带）
const NODES_PLAZA = { P1: [103, 15], P2: [103, 26], P3: [103, 37] };
const NODES_S2 = { S2: [8, 42] };          // 3F/4F 西竖排向南延伸

const CHAINS_MAIN = [
  ['NWJ', 'N1', 'N2', 'N3', 'N4', 'NEJ'],
  ['NWJ', 'W1', 'W2', 'W3', 'SJ'],
  ['SJ', 'C1', 'C2', 'EJ'],
  ['EJ', 'E1', 'E2', 'E3', 'E4', 'EEJ']
];
// 大厅翼阶梯形路网：上段 → 东端竖段 → 中段 → 西端竖段 → 下段
const CHAINS_WING = [
  ['T1', 'T2', 'T3', 'T4'],
  ['T4', 'M4'],
  ['M1', 'M2', 'M3', 'M4'],
  ['M1', 'B2'],
  ['B1', 'B2', 'B3', 'B4']
];
// 开阔区：南北贯穿 + 3 条水平通道接入大厅翼各段西端（条带走廊东延进入开阔区）
const CHAINS_PLAZA = [
  ['P1', 'P2', 'P3'],
  ['EEJ', 'P3', 'B1'],
  ['P2', 'M1'],
  ['P1', 'T1']
];
const CHAIN_S2 = [['SJ', 'S2']];

const CORRIDOR_LABELS = [
  { x: 28, y: 10 }, { x: 8, y: 22, rotate: 90 },
  { x: 72, y: 37 }, { x: 121, y: 26 }
];

/* ================= 房间 / 设施工具 ================= */

// R(id, 连接节点, cx, cy, w, h, 可选 note)
function R(id, node, cx, cy, w, h, note) {
  const r = { id, name: id, node, cx, cy, w, h, cat: 'classroom', group: '教室', en: 'Classroom' };
  if (note) r.note = note;
  return r;
}
// 阶梯教室（大厅翼的深色大空间；w/h 按各房间实际尺寸）
function H(id, node, cx, cy, w, h) {
  return { id, name: id, node, cx, cy, w: w || 9, h: h || 9, cat: 'meeting', group: '阶梯教室', en: 'Lecture Hall' };
}
function P(id, name, kind, node, cx, cy, label, en) {
  return { id, name, kind, node, cx, cy, label, en };
}

// 主翼设施（各层一致）
function poisMain() {
  return [
    P('toilet-nw', '洗手间（图左上）', 'toilet', 'NWJ', 4, 7.5, '洗手间', 'Restroom (top-left on plan)'),
    P('stairs-ne', '楼梯（图上排·右）', 'stairs', 'NEJ', 48, 14, '楼梯', 'Stairs (top-right on plan)'),
    P('stairs-ni', '楼梯（图上排内·左）', 'stairs', 'N1', 12, 14, '楼梯', 'Stairs (inner top on plan)'),
    P('stairs-s', '楼梯（图下侧）', 'stairs', 'W3', 12, 25, '楼梯', 'Stairs (bottom on plan)')
  ];
}
// 图右下条带设施（1F-3F）
function poisStrip() {
  return [
    P('toilet-es', '洗手间（图右下条带左）', 'toilet', 'EJ', 54, 41, '洗手间', 'Restroom (bottom-right strip, left)'),
    P('stairs-es-w', '楼梯（图右下条带左）', 'stairs', 'EJ', 54, 33.5, '楼梯', 'Stairs (bottom-right strip, left)'),
    P('stairs-es-e', '楼梯（图右下条带右）', 'stairs', 'EEJ', 92, 32.5, '楼梯', 'Stairs (bottom-right strip, right)')
  ];
}
// 大厅翼设施（1F-3F，三层同位置、上下对应）
function poisHall() {
  return [
    P('stairs-hw', '楼梯（大厅翼·上段左）', 'stairs', 'T2', 111.5, 18.5, '楼梯', 'Stairs (wing top section)'),
    P('stairs-hm', '楼梯（大厅翼·中段左）', 'stairs', 'M1', 114, 29.5, '楼梯', 'Stairs (wing middle section)'),
    P('toilet-hm', '洗手间（男·大厅翼）', 'toilet', 'B2', 116, 33.5, '男洗手间', 'Restroom (M)'),
    P('toilet-hw', '洗手间（女·大厅翼）', 'toilet', 'B2', 119.5, 33.5, '女洗手间', 'Restroom (W)'),
    P('boiler-h', '开水间（大厅翼）', 'boiler', 'B4', 135, 40.5, '开水间', 'Boiler Room')
  ];
}
// 一层出入口（红色箭头；按图面相对位置命名，ID 保持不变，方便搜索与扫码；
// 注意：图右下条带左口相对整栋楼是图左下门，大厅翼下段相对整栋楼是图右下门）
const POIS_ENTRANCE_1F = [
  P('entrance-ne', '出入口示意（图上侧）', 'entrance', 'NEJ', 50, 8, '出入口示意（图上侧）', 'Entrance (top on plan, indicative)'),
  P('entrance-w', '出入口示意（图左侧）', 'entrance', 'W2', 5.5, 22, '出入口示意（图左侧）', 'Entrance (left on plan, indicative)'),
  P('entrance-s', '出入口示意（图下侧）', 'entrance', 'SJ', 12, 36.5, '出入口示意（图下侧）', 'Entrance (bottom on plan, indicative)'),
  P('entrance-es', '出入口示意（图左下，右下条带）', 'entrance', 'EJ', 50, 41, '出入口示意（图左下）', 'Entrance (bottom-left on plan, indicative)'),
  P('entrance-ht', '出入口示意（图右上，大厅翼上段）', 'entrance', 'T4', 138.5, 15, '出入口示意（图右上）', 'Entrance (top-right on plan, indicative)'),
  P('entrance-hm', '出入口示意（图右侧，大厅翼中段）', 'entrance', 'M4', 138.5, 26, '出入口示意（图右侧）', 'Entrance (right on plan, indicative)'),
  P('entrance-hb', '出入口示意（图右下，大厅翼下段）', 'entrance', 'B1', 105, 40.5, '出入口示意（图右下）', 'Entrance (bottom-right on plan, indicative)')
];

/* ================= 各层房间 ================= */

// 北带（外排 cy4.5 / 内排 cy15.5，w7 h5）
function northBand(outerIds, innerIds) {
  const nodes = ['N1', 'N2', 'N3', 'N4', 'NEJ'];
  const xs = { N1: 16, N2: 24, N3: 32, N4: 40, NEJ: 48 };
  const rooms = [];
  outerIds.forEach((id, i) => rooms.push(R(id, nodes[i], xs[nodes[i]], 4.5, 7, 5)));
  innerIds.forEach((id, i) => rooms.push(R(id, nodes[i], xs[nodes[i]], 15.5, 7, 5)));
  return rooms;
}
// 西竖排（x3.5，w6 h3；按 [id, node, cy] 逐项）
function westCol(items) {
  return items.map(([id, node, cy]) => R(id, node, 3.5, cy, 6, 3));
}
// 竖排走廊图右侧房间（cx13，w5.5 h3.4）
function eastOfWest(items) {
  return items.map(([id, node, cy]) => R(id, node, 13, cy, 5.5, 3.4));
}
// 竖排中部的图右侧小条带（cx16，w5.5 h3.4）
function midEast(items) {
  return items.map(([id, node, cy]) => R(id, node, 16, cy, 5.5, 3.4));
}
// 图右下条带：上排 cy31（w7 h5）/ 下排 cy43（w6.5 h5）
const STRIP_X = { EJ: 52, E1: 60, E2: 68, E3: 76, E4: 84, EEJ: 92 };
function strip(upperIds, lowerIds) {
  const upNodes = ['E1', 'E2', 'E3', 'E4', 'EEJ'];
  const lowNodes = ['EJ', 'E1', 'E2', 'E3', 'E4', 'EEJ'];
  const rooms = [];
  upperIds.forEach((id, i) => rooms.push(R(id, upNodes[i], STRIP_X[upNodes[i]], 31, 7, 5)));
  lowerIds.forEach((id, i) => {
    if (i < lowNodes.length) rooms.push(R(id, lowNodes[i], STRIP_X[lowNodes[i]], 43, 6.5, 5));
    else rooms.push(R(id, 'EEJ', 99, 43, 6.5, 5));   // 最东端 101/201/301
  });
  return rooms;
}

const ROOMS = {
  '1F': [
    ...northBand(['R132-134', 'R136-138', 'R140-142', 'R144-146', 'R148-149'],
                 ['R133-135', 'R137-139', 'R141-143', 'R145-147']),
    ...westCol([['R131', 'W1', 15], ['R130', 'W1', 18.5], ['R129', 'W2', 22],
                ['R128', 'W3', 26.5], ['R127', 'W3', 30], ['R126', 'SJ', 33.5]]),
    ...eastOfWest([['R125', 'W3', 26.5], ['R124', 'W3', 30]]),
    R('R122-121', 'SJ', 16, 40, 12, 6),
    ...strip(['R116', 'R114', 'R112-110', 'R108-106-104', 'R102'],
             ['R119', 'R118-117', 'R115-113', 'R111-109', 'R107-105', 'R103', 'R101']),
    H('R150-151-152', 'T1', 111.5, 9.5, 9, 9), H('R153-154', 'T3', 127, 9.5, 12, 9),
    H('R155-156', 'M3', 127, 20.5, 12, 9), H('R157-158', 'B3', 127, 31.5, 12, 9)
  ],
  '2F': [
    ...northBand(['R234-236', 'R238-240', 'R242-244', 'R246-248', 'R250'],
                 ['R235-237', 'R239-241', 'R243-245', 'R247-249', 'R251']),
    ...westCol([['R233', 'W1', 15], ['R232', 'W1', 18.5], ['R231', 'W2', 22],
                ['R228', 'W3', 26.5], ['R227', 'W3', 30], ['R226', 'SJ', 33.5]]),
    ...midEast([['R230', 'W2', 17], ['R229', 'W2', 22]]),
    ...eastOfWest([['R225', 'W3', 26.5], ['R224', 'W3', 30]]),
    R('R223-220', 'SJ', 16, 40, 12, 6),
    ...strip(['R216-214', 'R212-210', 'R208-206', 'R204', 'R202'],
             ['R219', 'R218-217', 'R215-213', 'R211-209', 'R207-205', 'R203', 'R201']),
    H('R252-253', 'T3', 127, 9.5, 12, 9), H('R254-255', 'B3', 127, 31.5, 12, 9)
  ],
  '3F': [
    ...northBand(['R338-340', 'R342-344', 'R346-348', 'R350-352', 'R354-355'],
                 ['R339-341', 'R343-345', 'R347-349', 'R351-353']),
    ...westCol([['R337', 'W1', 13], ['R336', 'W1', 16], ['R335', 'W2', 19], ['R334', 'W2', 22],
                ['R333', 'W3', 25], ['R332', 'W3', 28], ['R331', 'SJ', 31],
                ['R328', 'SJ', 34.5], ['R327', 'S2', 38], ['R326', 'S2', 41.5]]),
    ...midEast([['R330', 'W2', 17], ['R329', 'W2', 22]]),
    ...eastOfWest([['R325', 'W3', 26.5], ['R324', 'W3', 30]]),
    R('R323-320', 'S2', 16, 46, 12, 6),
    ...strip(['R316-314', 'R312-310', 'R308-306', 'R304', 'R302'],
             ['R319', 'R318-317', 'R315-313', 'R311-309', 'R307-305', 'R303', 'R301']),
    H('R356', 'T3', 127, 9.5, 12, 9), H('R357', 'B3', 127, 31.5, 12, 9)
  ],
  '4F': [
    ...northBand(['R420-422', 'R424-426', 'R428-430', 'R432-434', 'R435-436'],
                 ['R419-421', 'R423-425', 'R427-429', 'R431-433']),
    ...westCol([['R418', 'W1', 13], ['R417', 'W1', 16], ['R416', 'W2', 19], ['R415', 'W2', 22],
                ['R414', 'W3', 25], ['R413', 'W3', 28], ['R410', 'SJ', 31], ['R409', 'SJ', 34.5],
                ['R408', 'S2', 38], ['R407', 'S2', 41.5]]),
    ...midEast([['R412', 'W2', 17], ['R411', 'W2', 22]]),
    ...eastOfWest([['R406', 'W3', 30], ['R405', 'W3', 33]]),
    R('R402-401', 'S2', 20, 46, 8, 6),
    R('R404-403', 'S2', 11, 46, 8, 6)
  ]
};

// 3F 内排最右间：图面模糊，按编号规律录入，待实地核对
ROOMS['3F'].forEach(r => {
  if (r.id === 'R351-353') r.note = '图面编号模糊，按编号规律录入为351-353，待实地核对';
});

/* ================= 组装各层 ================= */

const FLOOR_SUB = {
  '1F': '公共教室 · 阶梯教室 · 两翼连廊',
  '2F': '公共教室 · 阶梯教室',
  '3F': '公共教室 · 阶梯教室',
  '4F': '公共教室'
};
const FLOOR_EN = { '1F': '1st Floor', '2F': '2nd Floor', '3F': '3rd Floor', '4F': '4th Floor' };
const FLOOR_NAME = { '1F': '一层', '2F': '二层', '3F': '三层', '4F': '四层' };
const FLOOR_LIST = ['1F', '2F', '3F', '4F'];

const FLOORS = {};
const FLOOR_META = {};
FLOOR_LIST.forEach(f => {
  const is4F = f === '4F';
  const needS2 = f === '3F' || is4F;
  const nodes = Object.assign({}, NODES_MAIN, needS2 ? NODES_S2 : {});
  // 4F 无图右下条带：主翼链截断到 C2，不包含 EJ 及以东节点
  const chains = is4F
    ? [CHAINS_MAIN[0].slice(), CHAINS_MAIN[1].slice(), ['SJ', 'C1', 'C2']]
    : CHAINS_MAIN.map(c => c.slice());
  if (needS2) chains.push(...CHAIN_S2.map(c => c.slice()));
  const pois = poisMain();
  if (!is4F) {
    Object.assign(nodes, NODES_STRIP, NODES_WING, NODES_PLAZA);
    chains.push(...CHAINS_WING.map(c => c.slice()));
    // 开阔区：南北自由通行 + 接入大厅翼三段走廊
    chains.push(...CHAINS_PLAZA.map(c => c.slice()));
    pois.push(...poisStrip(), ...poisHall());
  }
  if (f === '1F') {
    pois.push(...POIS_ENTRANCE_1F);
  }
  FLOORS[f] = {
    id: f, name: FLOOR_NAME[f], en: FLOOR_EN[f], sub: FLOOR_SUB[f],
    frame: { x1: 0, y1: 0, x2: 144, y2: 50 },
    outline: null, corridorLabels: CORRIDOR_LABELS,
    courtyard: null, voids: [],
    nodes, chains, rooms: ROOMS[f], pois
  };
  FLOOR_META[f] = {
    name: FLOOR_NAME[f], en: FLOOR_EN[f], sub: FLOOR_SUB[f],
    frame: FLOORS[f].frame, outline: null, corridorLabels: CORRIDOR_LABELS
  };
});

/* ================= 索引分组（按 教室/阶梯教室 聚合） ================= */

const ROOM_GROUPS = {};
FLOOR_LIST.forEach(f => {
  const map = new Map();
  FLOORS[f].rooms.forEach(r => {
    if (!map.has(r.group)) map.set(r.group, { key: '', range: '', name: r.group, en: r.en, cat: r.cat, ids: [] });
    map.get(r.group).ids.push(r.id);
  });
  const groups = [...map.values()];
  groups.forEach(g => {
    g.range = g.ids.join('/');
    g.key = 'G_' + g.cat + '_' + f;
    // 回填每间房的 range（页面房间卡片与搜索会用到）
    g.ids.forEach(id => {
      const r = FLOORS[f].rooms.find(x => x.id === id);
      if (r) r.range = g.range;
    });
  });
  ROOM_GROUPS[f] = groups;
});

/* ================= 跨层楼梯连接 ================= */

const VERTICAL_LINKS = [];
// 主翼 3 处楼梯贯通 1F-4F
[['NEJ', '楼梯（图上排·右）'], ['N1', '楼梯（图上排内·左）'], ['W3', '楼梯（图下侧）']].forEach(([node, name]) => {
  for (let i = 0; i < 3; i++) {
    VERTICAL_LINKS.push({ a: `${FLOOR_LIST[i]}:${node}`, b: `${FLOOR_LIST[i + 1]}:${node}`, cost: 8, name, kind: 'stairs' });
  }
});
// 图右下条带与大厅翼楼梯仅 1F-3F（大厅翼两处楼梯三层上下对应）
[['EJ', '楼梯（图右下条带左）'], ['EEJ', '楼梯（图右下条带右）'], ['T2', '楼梯（大厅翼·上段左）'], ['M1', '楼梯（大厅翼·中段左）']].forEach(([node, name]) => {
  for (let i = 0; i < 2; i++) {
    VERTICAL_LINKS.push({ a: `${FLOOR_LIST[i]}:${node}`, b: `${FLOOR_LIST[i + 1]}:${node}`, cost: 8, name, kind: 'stairs' });
  }
});

const CORRIDOR_HALF_WIDTH = 1.8;
const CALIBRATION = null;
// 导视牌红星位于一层图左侧竖排走廊
const DEFAULT_POS = { x: 8, y: 22, floor: '1F', label: '图左侧走廊（导视牌位置）' };

module.exports = {
  BUILDING, CAT_META, CAT_ORDER, POI_META, FLOOR_META, FLOORS, FLOOR_LIST,
  ROOM_GROUPS, VERTICAL_LINKS, CORRIDOR_HALF_WIDTH, CALIBRATION, DEFAULT_POS
};

  });

  define("data/buildings/wujiao.js", function (module, exports, require) {
/**
 * 上海外国语大学 第五教学楼 1F-4F 楼层数据
 * ---------------------------------------------------------------
 * 由 tools/gen-building5.js 依据《第五教学楼导视总索引》平面高清照片生成（2026-11-10）。
 * 方位说明：来源图无指北针/方位标识，无法判断真实地理朝向；所有设施与门
 * 名称均用「图左上/图右上/图右侧/图左侧/图右下/图左下」等图面相对位置描述，
 * 不表示真实东西南北。
 * 拓扑：图上侧双排+外沿走廊 / 图下侧排间走廊 / 图右翼双列 / 图左侧走廊 / 中央中庭。
 * 房间号与名称逐条核对总索引；索引未列出但平面图存在的房间已补录并注明 note。
 * 363/364/367（资料室）与 365-366（公共教室）按 4F 平面图归入 4F；
 * 导视牌 3F 索引行重印了 363/364/367，以平面图为准。
 * 改房间信息请改本生成器内的 FLOOR_* 定义，然后运行：node tools/gen-building5.js
 */

const BUILDING = {
  name: "上海外国语大学 第五教学楼",
  short: "上外五教",
  en: "SISU Teaching Building V",
  note: "依据楼内导视总索引与平面高清照片重绘（tools/gen-building5.js 生成）· 非测绘平面图"
};

const CAT_META = {
  classroom: {
    label: "教室",
    en: "Classroom",
    short: "教室",
    fill: "#C7D6EA",
    stroke: "#8FA9CC",
    ink: "#2C4A6B"
  },
  lab: {
    label: "实验 / 实践",
    en: "Lab / Studio",
    short: "实验",
    fill: "#C4E3DA",
    stroke: "#6FA898",
    ink: "#24584C"
  },
  office: {
    label: "办公室",
    en: "Office",
    short: "办公",
    fill: "#CDE9C6",
    stroke: "#7FBF7B",
    ink: "#2F5A2B"
  },
  meeting: {
    label: "会议 / 研讨",
    en: "Meeting",
    short: "会议",
    fill: "#F7DCB4",
    stroke: "#D9A93E",
    ink: "#6B4A0B"
  },
  archive: {
    label: "资料 / 档案",
    en: "Archive",
    short: "资料",
    fill: "#E3D3E8",
    stroke: "#A97FB8",
    ink: "#4F2D5C"
  },
  service: {
    label: "交通 / 服务",
    en: "Circulation",
    short: "服务",
    fill: "#E4E5E7",
    stroke: "#B5B9BF",
    ink: "#3D444C"
  }
};
const CAT_ORDER = [
  "classroom",
  "lab",
  "office",
  "meeting",
  "archive",
  "service"
];
const POI_META = {
  toilet: {
    label: "卫生间",
    en: "Restroom",
    short: "WC",
    fill: "#8A97A5"
  },
  stairs: {
    label: "楼梯",
    en: "Stairs",
    short: "ST",
    fill: "#F2C94C"
  },
  entrance: {
    label: "出入口",
    en: "Entrance",
    short: "IN",
    fill: "#EA4335"
  },
  boiler: {
    label: "开水间",
    en: "Boiler Room",
    short: "开水",
    fill: "#7A9E9F"
  },
  tea: { label: "茶水间", en: "Break Room", short: "茶", fill: "#B58A5E" },
  cafe: { label: "咖啡吧", en: "Cafe", short: "咖", fill: "#A9744F" },
  garden: { label: "中庭花园", en: "Garden", short: "园", fill: "#5FA88A" }
};

const FLOOR_META = {
  "1F": {
    name: "一层",
    en: "1st Floor",
    sub: "公共教室 · 语料库研究院 · 学生活动空间",
    frame: {
      x1: 0,
      y1: 0,
      x2: 66,
      y2: 40.5
    },
    outline: null,
    corridorLabels: [
      {
        x: 28,
        y: 7.2
      },
      {
        x: 57.8,
        y: 22,
        rotate: 90
      },
      {
        x: 28,
        y: 33.9
      },
      {
        x: 10.8,
        y: 20,
        rotate: 90
      }
    ]
  },
  "2F": {
    name: "二层",
    en: "2nd Floor",
    sub: "公共教室 · 语言实验室 · 社团空间",
    frame: {
      x1: 0,
      y1: 0,
      x2: 66,
      y2: 40.5
    },
    outline: null,
    corridorLabels: [
      {
        x: 28,
        y: 7.2
      },
      {
        x: 57.8,
        y: 22,
        rotate: 90
      },
      {
        x: 28,
        y: 33.9
      },
      {
        x: 10.8,
        y: 20,
        rotate: 90
      }
    ]
  },
  "3F": {
    name: "三层",
    en: "3rd Floor",
    sub: "公共教室 · 英华人文艺术中心 · 学院办公",
    frame: {
      x1: 0,
      y1: 0,
      x2: 66,
      y2: 40.5
    },
    outline: null,
    corridorLabels: [
      {
        x: 28,
        y: 7.2
      },
      {
        x: 57.8,
        y: 22,
        rotate: 90
      },
      {
        x: 28,
        y: 33.9
      },
      {
        x: 10.8,
        y: 20,
        rotate: 90
      }
    ]
  },
  "4F": {
    name: "四层",
    en: "4th Floor",
    sub: "学院行政 · 教研室 · 教师发展空间",
    frame: {
      x1: 0,
      y1: 0,
      x2: 66,
      y2: 40.5
    },
    outline: null,
    corridorLabels: [
      {
        x: 28,
        y: 2
      },
      {
        x: 57.8,
        y: 22,
        rotate: 90
      },
      {
        x: 28,
        y: 28.2
      },
      {
        x: 10.8,
        y: 16,
        rotate: 90
      }
    ]
  }
};
const FLOORS = {
  "1F": {
    name: "一层",
    sub: "公共教室 · 语料库研究院 · 学生活动空间",
    frame: {
      x1: 0,
      y1: 0,
      x2: 66,
      y2: 40.5
    },
    outline: null,
    corridorLabels: [
      {
        x: 28,
        y: 7.2
      },
      {
        x: 57.8,
        y: 22,
        rotate: 90
      },
      {
        x: 28,
        y: 33.9
      },
      {
        x: 10.8,
        y: 20,
        rotate: 90
      }
    ],
    courtyard: {
      x1: 13.2,
      y1: 15,
      x2: 52,
      y2: 28.5,
      label: "中 庭"
    },
    nodes: {
      NWJ: [
        10.8,
        8.3
      ],
      NCE0: [
        16,
        5.8
      ],
      NCE1: [
        24,
        5.8
      ],
      NCE2: [
        32,
        5.8
      ],
      NCE3: [
        40,
        5.8
      ],
      NCE4: [
        47,
        5.8
      ],
      NEJ: [
        57.8,
        5.8
      ],
      NC0: [
        16,
        8.3
      ],
      NC1: [
        24,
        8.3
      ],
      NC2: [
        32,
        8.3
      ],
      NC3: [
        40,
        8.3
      ],
      NC4: [
        48,
        8.3
      ],
      NC5: [
        52.5,
        8.3
      ],
      E0: [
        57.8,
        11
      ],
      E1: [
        57.8,
        16
      ],
      E2: [
        57.8,
        22
      ],
      E3: [
        57.8,
        28
      ],
      E4: [
        57.8,
        31.5
      ],
      SEJ: [
        57.8,
        33.9
      ],
      SC0: [
        16,
        33.9
      ],
      SC1: [
        24,
        33.9
      ],
      SC2: [
        32,
        33.9
      ],
      SC3: [
        40,
        33.9
      ],
      SC4: [
        48,
        33.9
      ],
      SWJ: [
        10.8,
        33.9
      ],
      W1: [
        10.8,
        28.5
      ],
      W2: [
        10.8,
        23
      ],
      W3: [
        10.8,
        17.5
      ],
      W4: [
        10.8,
        12
      ]
    },
    chains: [
      [
        "NWJ",
        "NCE0",
        "NCE1",
        "NCE2",
        "NCE3",
        "NCE4",
        "NEJ"
      ],
      [
        "NWJ",
        "NC0",
        "NC1",
        "NC2",
        "NC3",
        "NC4",
        "NC5"
      ],
      [
        "NC5",
        "E0"
      ],
      [
        "NEJ",
        "E0",
        "E1",
        "E2",
        "E3",
        "E4",
        "SEJ"
      ],
      [
        "SEJ",
        "SC4",
        "SC3",
        "SC2",
        "SC1",
        "SC0",
        "SWJ"
      ],
      [
        "SWJ",
        "W1",
        "W2",
        "W3",
        "W4",
        "NWJ"
      ]
    ],
    rooms: [
      {
        id: "R130",
        name: "R130",
        node: "W4",
        cx: 5.1,
        cy: 8.6,
        w: 6.6,
        h: 3.6,
        cat: "meeting",
        group: "校红十字学生分会",
        en: "Student Branch of the Red Cross",
        range: "R130"
      },
      {
        id: "R128-129",
        name: "R128-129",
        node: "W3",
        cx: 5.7,
        cy: 13.7,
        w: 7.8,
        h: 5.8,
        cat: "classroom",
        group: "公共教室",
        en: "Public Classroom",
        range: "R128-129/R126-127/R124-125/R121-122"
      },
      {
        id: "R126-127",
        name: "R126-127",
        node: "W3",
        cx: 5.7,
        cy: 19.2,
        w: 7.8,
        h: 4.4,
        cat: "classroom",
        group: "公共教室",
        en: "Public Classroom",
        range: "R128-129/R126-127/R124-125/R121-122"
      },
      {
        id: "R124-125",
        name: "R124-125",
        node: "W2",
        cx: 5.7,
        cy: 24,
        w: 7.8,
        h: 4.4,
        cat: "classroom",
        group: "公共教室",
        en: "Public Classroom",
        range: "R128-129/R126-127/R124-125/R121-122"
      },
      {
        id: "R123",
        name: "R123",
        node: "W1",
        cx: 5.4,
        cy: 28.1,
        w: 7.2,
        h: 3,
        cat: "service",
        group: "大楼管理办公室",
        en: "Caretaker's Office",
        range: "R123"
      },
      {
        id: "R121-122",
        name: "R121-122",
        node: "SWJ",
        cx: 5.7,
        cy: 33.8,
        w: 7.8,
        h: 7.6,
        cat: "classroom",
        group: "公共教室",
        en: "Public Classroom",
        range: "R128-129/R126-127/R124-125/R121-122"
      },
      {
        id: "R131-132",
        name: "R131-132",
        node: "NCE0",
        cx: 14.7,
        cy: 2.8,
        w: 5.4,
        h: 3.6,
        cat: "meeting",
        group: "红十字青少年志愿者培训基地",
        en: "Red Cross Youth Volunteers Training Base",
        range: "R131-132"
      },
      {
        id: "R135-136",
        name: "R135-136",
        node: "NCE0",
        cx: 20.2,
        cy: 2.8,
        w: 4.8,
        h: 3.6,
        cat: "meeting",
        group: "报告厅（语料库研究院）",
        en: "ICSA Lecture Hall",
        range: "R135-136"
      },
      {
        id: "R139-140",
        name: "R139-140",
        node: "NCE1",
        cx: 25.4,
        cy: 2.8,
        w: 4.8,
        h: 3.6,
        cat: "meeting",
        group: "学生工作室",
        en: "Student Office",
        range: "R139-140"
      },
      {
        id: "R143-144",
        name: "R143-144",
        node: "NCE2",
        cx: 30.6,
        cy: 2.8,
        w: 4.8,
        h: 3.6,
        cat: "lab",
        group: "数字人文实验室",
        en: "Lab for Digital Humanities",
        range: "R143-144"
      },
      {
        id: "R147-148",
        name: "R147-148",
        node: "NCE2",
        cx: 35.8,
        cy: 2.8,
        w: 4.8,
        h: 3.6,
        cat: "lab",
        group: "语言智能实验室",
        en: "Lab for Language Intelligence",
        range: "R147-148"
      },
      {
        id: "R151",
        name: "R151",
        node: "NCE3",
        cx: 40.8,
        cy: 2.8,
        w: 4.4,
        h: 3.6,
        cat: "office",
        group: "语料库研究院办公室",
        en: "ICSA Office",
        range: "R151/R133-134/R137-138/R141-142/R145-146/R149-150/R155"
      },
      {
        id: "R133-134",
        name: "R133-134",
        node: "NC0",
        cx: 15.9,
        cy: 11.7,
        w: 4.8,
        h: 4.2,
        cat: "office",
        group: "语料库研究院办公室",
        en: "ICSA Office",
        range: "R151/R133-134/R137-138/R141-142/R145-146/R149-150/R155"
      },
      {
        id: "R137-138",
        name: "R137-138",
        node: "NC1",
        cx: 21.1,
        cy: 11.7,
        w: 4.8,
        h: 4.2,
        cat: "office",
        group: "语料库研究院办公室",
        en: "ICSA Office",
        range: "R151/R133-134/R137-138/R141-142/R145-146/R149-150/R155"
      },
      {
        id: "R141-142",
        name: "R141-142",
        node: "NC1",
        cx: 26.3,
        cy: 11.7,
        w: 4.8,
        h: 4.2,
        cat: "office",
        group: "语料库研究院办公室",
        en: "ICSA Office",
        range: "R151/R133-134/R137-138/R141-142/R145-146/R149-150/R155"
      },
      {
        id: "R145-146",
        name: "R145-146",
        node: "NC2",
        cx: 31.5,
        cy: 11.7,
        w: 4.8,
        h: 4.2,
        cat: "office",
        group: "语料库研究院办公室",
        en: "ICSA Office",
        range: "R151/R133-134/R137-138/R141-142/R145-146/R149-150/R155"
      },
      {
        id: "R149-150",
        name: "R149-150",
        node: "NC3",
        cx: 36.7,
        cy: 11.7,
        w: 4.8,
        h: 4.2,
        cat: "office",
        group: "语料库研究院办公室",
        en: "ICSA Office",
        range: "R151/R133-134/R137-138/R141-142/R145-146/R149-150/R155"
      },
      {
        id: "R152",
        name: "R152",
        node: "NC5",
        cx: 48.9,
        cy: 11.6,
        w: 4.8,
        h: 3.8,
        cat: "archive",
        group: "资料室",
        en: "Library",
        range: "R152"
      },
      {
        id: "R153",
        name: "R153",
        node: "NEJ",
        cx: 54.9,
        cy: 2.8,
        w: 4.2,
        h: 3.6,
        cat: "lab",
        group: "语料库实验室",
        en: "ICSA Lab for Corpus Compilation",
        range: "R153/R154"
      },
      {
        id: "R154",
        name: "R154",
        node: "NEJ",
        cx: 59.5,
        cy: 2.8,
        w: 4.2,
        h: 3.6,
        cat: "lab",
        group: "语料库实验室",
        en: "ICSA Lab for Corpus Compilation",
        range: "R153/R154"
      },
      {
        id: "R155B",
        name: "R155B",
        node: "E0",
        cx: 54.9,
        cy: 8.9,
        w: 4.2,
        h: 3.4,
        cat: "meeting",
        group: "会议室（语料库研究院）",
        en: "Conference Room (ICSA)",
        range: "R155B"
      },
      {
        id: "R155",
        name: "R155",
        node: "NEJ",
        cx: 59.5,
        cy: 8.9,
        w: 4.2,
        h: 3.4,
        cat: "office",
        group: "语料库研究院办公室",
        en: "ICSA Office",
        range: "R151/R133-134/R137-138/R141-142/R145-146/R149-150/R155"
      },
      {
        id: "R156",
        name: "R156",
        node: "E0",
        cx: 54.5,
        cy: 15.7,
        w: 3.8,
        h: 3.8,
        cat: "office",
        group: "教授办公室",
        en: "Professors' Office",
        range: "R156/R157/R158/R159/R160/R161/R162/R163/R164/R165"
      },
      {
        id: "R157",
        name: "R157",
        node: "E0",
        cx: 61.1,
        cy: 15.7,
        w: 3.8,
        h: 3.8,
        cat: "office",
        group: "教授办公室",
        en: "Professors' Office",
        range: "R156/R157/R158/R159/R160/R161/R162/R163/R164/R165"
      },
      {
        id: "R158",
        name: "R158",
        node: "E1",
        cx: 54.5,
        cy: 19.9,
        w: 3.8,
        h: 3.8,
        cat: "office",
        group: "教授办公室",
        en: "Professors' Office",
        range: "R156/R157/R158/R159/R160/R161/R162/R163/R164/R165"
      },
      {
        id: "R159",
        name: "R159",
        node: "E1",
        cx: 61.1,
        cy: 19.9,
        w: 3.8,
        h: 3.8,
        cat: "office",
        group: "教授办公室",
        en: "Professors' Office",
        range: "R156/R157/R158/R159/R160/R161/R162/R163/R164/R165"
      },
      {
        id: "R160",
        name: "R160",
        node: "E2",
        cx: 54.5,
        cy: 24.1,
        w: 3.8,
        h: 3.8,
        cat: "office",
        group: "教授办公室",
        en: "Professors' Office",
        range: "R156/R157/R158/R159/R160/R161/R162/R163/R164/R165"
      },
      {
        id: "R161",
        name: "R161",
        node: "E2",
        cx: 61.1,
        cy: 24.1,
        w: 3.8,
        h: 3.8,
        cat: "office",
        group: "教授办公室",
        en: "Professors' Office",
        range: "R156/R157/R158/R159/R160/R161/R162/R163/R164/R165"
      },
      {
        id: "R162",
        name: "R162",
        node: "E3",
        cx: 54.5,
        cy: 28.3,
        w: 3.8,
        h: 3.8,
        cat: "office",
        group: "教授办公室",
        en: "Professors' Office",
        range: "R156/R157/R158/R159/R160/R161/R162/R163/R164/R165"
      },
      {
        id: "R163",
        name: "R163",
        node: "E3",
        cx: 61.1,
        cy: 28.3,
        w: 3.8,
        h: 3.8,
        cat: "office",
        group: "教授办公室",
        en: "Professors' Office",
        range: "R156/R157/R158/R159/R160/R161/R162/R163/R164/R165"
      },
      {
        id: "R164",
        name: "R164",
        node: "E4",
        cx: 54.5,
        cy: 32.5,
        w: 3.8,
        h: 3.8,
        cat: "office",
        group: "教授办公室",
        en: "Professors' Office",
        range: "R156/R157/R158/R159/R160/R161/R162/R163/R164/R165"
      },
      {
        id: "R165",
        name: "R165",
        node: "E4",
        cx: 61.1,
        cy: 32.5,
        w: 3.8,
        h: 3.8,
        cat: "office",
        group: "教授办公室",
        en: "Professors' Office",
        range: "R156/R157/R158/R159/R160/R161/R162/R163/R164/R165"
      },
      {
        id: "R119-120",
        name: "R119-120",
        node: "SC0",
        cx: 16.5,
        cy: 30.6,
        w: 5,
        h: 4,
        cat: "meeting",
        group: "报告厅",
        en: "Lecture Hall",
        range: "R119-120"
      },
      {
        id: "R115-116",
        name: "R115-116",
        node: "SC1",
        cx: 22.1,
        cy: 30.6,
        w: 5.4,
        h: 4,
        cat: "meeting",
        group: "学生活动室",
        en: "Student Activities Room",
        range: "R115-116/R111-112/R107-108/R117-118/R113-114/R109-110"
      },
      {
        id: "R111-112",
        name: "R111-112",
        node: "SC1",
        cx: 27.9,
        cy: 30.6,
        w: 5.4,
        h: 4,
        cat: "meeting",
        group: "学生活动室",
        en: "Student Activities Room",
        range: "R115-116/R111-112/R107-108/R117-118/R113-114/R109-110"
      },
      {
        id: "R107-108",
        name: "R107-108",
        node: "SC2",
        cx: 33.7,
        cy: 30.6,
        w: 5.4,
        h: 4,
        cat: "meeting",
        group: "学生活动室",
        en: "Student Activities Room",
        range: "R115-116/R111-112/R107-108/R117-118/R113-114/R109-110"
      },
      {
        id: "R103-104",
        name: "R103-104",
        node: "SC3",
        cx: 39.5,
        cy: 30.6,
        w: 5.4,
        h: 4,
        cat: "meeting",
        group: "会议室",
        en: "Conference Room",
        range: "R103-104"
      },
      {
        id: "R117-118",
        name: "R117-118",
        node: "SC0",
        cx: 16.7,
        cy: 37.2,
        w: 5.4,
        h: 4,
        cat: "meeting",
        group: "学生活动室",
        en: "Student Activities Room",
        range: "R115-116/R111-112/R107-108/R117-118/R113-114/R109-110"
      },
      {
        id: "R113-114",
        name: "R113-114",
        node: "SC1",
        cx: 22.5,
        cy: 37.2,
        w: 5.4,
        h: 4,
        cat: "meeting",
        group: "学生活动室",
        en: "Student Activities Room",
        range: "R115-116/R111-112/R107-108/R117-118/R113-114/R109-110"
      },
      {
        id: "R109-110",
        name: "R109-110",
        node: "SC2",
        cx: 28.3,
        cy: 37.2,
        w: 5.4,
        h: 4,
        cat: "meeting",
        group: "学生活动室",
        en: "Student Activities Room",
        range: "R115-116/R111-112/R107-108/R117-118/R113-114/R109-110"
      },
      {
        id: "R105-106",
        name: "R105-106",
        node: "SC2",
        cx: 34.1,
        cy: 37.2,
        w: 5.4,
        h: 4,
        cat: "office",
        group: "副教授办公室",
        en: "Associate Professors' Office",
        range: "R105-106/R102"
      },
      {
        id: "R101",
        name: "R101",
        node: "SC3",
        cx: 38.5,
        cy: 37.2,
        w: 2.6,
        h: 4,
        cat: "office",
        group: "行政办公室（语料库研究院）",
        en: "General Office (ICSA)",
        range: "R101"
      },
      {
        id: "R102",
        name: "R102",
        node: "SC3",
        cx: 41.4,
        cy: 37.2,
        w: 2.6,
        h: 4,
        cat: "office",
        group: "副教授办公室",
        en: "Associate Professors' Office",
        range: "R105-106/R102"
      }
    ],
    pois: [
      {
        id: "toilet-nw",
        name: "卫生间（图左上）",
        kind: "toilet",
        node: "NWJ",
        cx: 4.4,
        cy: 5.6,
        label: "卫生间",
        en: "Restroom"
      },
      {
        id: "boiler-nw",
        name: "开水间（图左上）",
        kind: "boiler",
        node: "NWJ",
        cx: 7.2,
        cy: 5.6,
        label: "开水间",
        en: "Boiler Room"
      },
      {
        id: "stairs-wn",
        name: "楼梯（图左侧·上）",
        kind: "stairs",
        node: "W4",
        cx: 9.9,
        cy: 10.7,
        label: "楼梯",
        en: "Stairs (left, top on plan)"
      },
      {
        id: "stairs-nwi",
        name: "楼梯（图上排内左）",
        kind: "stairs",
        node: "NC0",
        cx: 13,
        cy: 9,
        label: "楼梯",
        en: "Stairs (inner top, left on plan)"
      },
      {
        id: "toilet-n",
        name: "卫生间（北）",
        kind: "toilet",
        node: "NCE3",
        cx: 43.5,
        cy: 6.9,
        label: "卫生间",
        en: "Restroom"
      },
      {
        id: "stairs-n",
        name: "楼梯（图上侧）",
        kind: "stairs",
        node: "NCE3",
        cx: 40.6,
        cy: 6.9,
        label: "楼梯",
        en: "Stairs (top on plan)"
      },
      {
        id: "boiler-n",
        name: "开水间（北）",
        kind: "boiler",
        node: "NC3",
        cx: 42,
        cy: 8.7,
        label: "开水间",
        en: "Boiler Room"
      },
      {
        id: "toilet-ne",
        name: "卫生间（图右上）",
        kind: "toilet",
        node: "NEJ",
        cx: 56,
        cy: 5.4,
        label: "卫生间",
        en: "Restroom"
      },
      {
        id: "stairs-ne",
        name: "楼梯（图右上）",
        kind: "stairs",
        node: "NEJ",
        cx: 62.6,
        cy: 5.4,
        label: "楼梯",
        en: "Stairs (top-right on plan)"
      },
      {
        id: "toilet-e",
        name: "卫生间（东翼）",
        kind: "toilet",
        node: "E0",
        cx: 55.2,
        cy: 13.6,
        label: "卫生间",
        en: "Restroom"
      },
      {
        id: "stairs-et",
        name: "楼梯（图右翼上）",
        kind: "stairs",
        node: "E1",
        cx: 60.2,
        cy: 12.9,
        label: "楼梯",
        en: "Stairs (right wing, top on plan)"
      },
      {
        id: "stairs-se",
        name: "楼梯（图右下）",
        kind: "stairs",
        node: "SEJ",
        cx: 64,
        cy: 33.4,
        label: "楼梯",
        en: "Stairs (bottom-right on plan)"
      },
      {
        id: "toilet-se",
        name: "卫生间（图右下）",
        kind: "toilet",
        node: "SC3",
        cx: 47.8,
        cy: 36.4,
        label: "卫生间",
        en: "Restroom"
      },
      {
        id: "boiler-se",
        name: "开水间（图右下）",
        kind: "boiler",
        node: "SC3",
        cx: 45.5,
        cy: 36.4,
        label: "开水间",
        en: "Boiler Room"
      },
      {
        id: "stairs-s",
        name: "楼梯（图下侧）",
        kind: "stairs",
        node: "SC0",
        cx: 12.8,
        cy: 32,
        label: "楼梯",
        en: "Stairs (bottom on plan)"
      },
      {
        id: "stairs-ws",
        name: "楼梯（图左侧·下）",
        kind: "stairs",
        node: "W1",
        cx: 10,
        cy: 26.4,
        label: "楼梯",
        en: "Stairs (left, bottom on plan)"
      },
      {
        id: "toilet-sw",
        name: "卫生间（图左下）",
        kind: "toilet",
        node: "SWJ",
        cx: 3.6,
        cy: 38.6,
        label: "卫生间",
        en: "Restroom"
      },
      {
        id: "boiler-sw",
        name: "开水间（图左下）",
        kind: "boiler",
        node: "SWJ",
        cx: 6.4,
        cy: 38.6,
        label: "开水间",
        en: "Boiler Room"
      },
      {
        id: "entrance-w",
        name: "出入口示意（图左侧）",
        kind: "entrance",
        node: "W2",
        cx: 0.8,
        cy: 24,
        label: "出入口示意（图左侧）",
        en: "Entrance (left on plan, indicative)"
      },
      {
        id: "entrance-nw",
        name: "出入口示意（图左上）",
        kind: "entrance",
        node: "NWJ",
        cx: 11.6,
        cy: 11.4,
        label: "出入口示意（图左上）",
        en: "Entrance (top-left on plan, indicative)"
      },
      {
        id: "entrance-n",
        name: "出入口示意（图上侧）",
        kind: "entrance",
        node: "NCE4",
        cx: 50.5,
        cy: 5.2,
        label: "出入口示意（图上侧）",
        en: "Entrance (top on plan, indicative)"
      },
      {
        id: "entrance-s",
        name: "出入口示意（图下侧，主入口）",
        kind: "entrance",
        node: "SC1",
        cx: 24,
        cy: 40.6,
        label: "出入口示意（图下侧）",
        en: "Entrance (bottom on plan, indicative)"
      },
      {
        id: "entrance-e",
        name: "出入口示意（图右侧）",
        kind: "entrance",
        node: "E3",
        cx: 64.8,
        cy: 29.8,
        label: "出入口示意（图右侧）",
        en: "Entrance (right on plan, indicative)"
      }
    ],
    id: "1F",
    en: "1st Floor",
    voids: []
  },
  "2F": {
    name: "二层",
    sub: "公共教室 · 语言实验室 · 社团空间",
    frame: {
      x1: 0,
      y1: 0,
      x2: 66,
      y2: 40.5
    },
    outline: null,
    corridorLabels: [
      {
        x: 28,
        y: 7.2
      },
      {
        x: 57.8,
        y: 22,
        rotate: 90
      },
      {
        x: 28,
        y: 33.9
      },
      {
        x: 10.8,
        y: 20,
        rotate: 90
      }
    ],
    courtyard: {
      x1: 13.2,
      y1: 15,
      x2: 52,
      y2: 28.5,
      label: "中 庭"
    },
    nodes: {
      NWJ: [
        10.8,
        8.3
      ],
      NCE0: [
        16,
        5.8
      ],
      NCE1: [
        24,
        5.8
      ],
      NCE2: [
        32,
        5.8
      ],
      NCE3: [
        40,
        5.8
      ],
      NCE4: [
        47,
        5.8
      ],
      NEJ: [
        57.8,
        5.8
      ],
      NC0: [
        16,
        8.3
      ],
      NC1: [
        24,
        8.3
      ],
      NC2: [
        32,
        8.3
      ],
      NC3: [
        40,
        8.3
      ],
      NC4: [
        48,
        8.3
      ],
      NC5: [
        52.5,
        8.3
      ],
      E0: [
        57.8,
        11
      ],
      E1: [
        57.8,
        16
      ],
      E2: [
        57.8,
        22
      ],
      E3: [
        57.8,
        28
      ],
      E4: [
        57.8,
        31.5
      ],
      SEJ: [
        57.8,
        33.9
      ],
      SC0: [
        16,
        33.9
      ],
      SC1: [
        24,
        33.9
      ],
      SC2: [
        32,
        33.9
      ],
      SC3: [
        40,
        33.9
      ],
      SC4: [
        48,
        33.9
      ],
      SWJ: [
        10.8,
        33.9
      ],
      W1: [
        10.8,
        28.5
      ],
      W2: [
        10.8,
        23
      ],
      W3: [
        10.8,
        17.5
      ],
      W4: [
        10.8,
        12
      ]
    },
    chains: [
      [
        "NWJ",
        "NCE0",
        "NCE1",
        "NCE2",
        "NCE3",
        "NCE4",
        "NEJ"
      ],
      [
        "NWJ",
        "NC0",
        "NC1",
        "NC2",
        "NC3",
        "NC4",
        "NC5"
      ],
      [
        "NC5",
        "E0"
      ],
      [
        "NEJ",
        "E0",
        "E1",
        "E2",
        "E3",
        "E4",
        "SEJ"
      ],
      [
        "SEJ",
        "SC4",
        "SC3",
        "SC2",
        "SC1",
        "SC0",
        "SWJ"
      ],
      [
        "SWJ",
        "W1",
        "W2",
        "W3",
        "W4",
        "NWJ"
      ]
    ],
    rooms: [
      {
        id: "R221",
        name: "R221",
        node: "NWJ",
        cx: 5.1,
        cy: 8.3,
        w: 6.6,
        h: 5.4,
        cat: "lab",
        group: "同声传译实验室",
        en: "Lab for Simultaneous Interpretation",
        range: "R221"
      },
      {
        id: "R222-223",
        name: "R222-223",
        node: "NCE0",
        cx: 14.7,
        cy: 2.8,
        w: 5,
        h: 3.6,
        cat: "classroom",
        group: "教室",
        en: "Classroom",
        range: "R222-223/R226-227/R230-231/R234-235/R238-239/R224-225/R228-229/R232-233/R236-237/R240-241/R203-204/R207-208/R211-212/R215-216/R219-220/R201-202/R205-206/R209-210/R213-214/R217-218"
      },
      {
        id: "R226-227",
        name: "R226-227",
        node: "NCE0",
        cx: 20.6,
        cy: 2.8,
        w: 5,
        h: 3.6,
        cat: "classroom",
        group: "教室",
        en: "Classroom",
        range: "R222-223/R226-227/R230-231/R234-235/R238-239/R224-225/R228-229/R232-233/R236-237/R240-241/R203-204/R207-208/R211-212/R215-216/R219-220/R201-202/R205-206/R209-210/R213-214/R217-218"
      },
      {
        id: "R230-231",
        name: "R230-231",
        node: "NCE1",
        cx: 26.5,
        cy: 2.8,
        w: 5,
        h: 3.6,
        cat: "classroom",
        group: "教室",
        en: "Classroom",
        range: "R222-223/R226-227/R230-231/R234-235/R238-239/R224-225/R228-229/R232-233/R236-237/R240-241/R203-204/R207-208/R211-212/R215-216/R219-220/R201-202/R205-206/R209-210/R213-214/R217-218"
      },
      {
        id: "R234-235",
        name: "R234-235",
        node: "NCE2",
        cx: 32.400000000000006,
        cy: 2.8,
        w: 5,
        h: 3.6,
        cat: "classroom",
        group: "教室",
        en: "Classroom",
        range: "R222-223/R226-227/R230-231/R234-235/R238-239/R224-225/R228-229/R232-233/R236-237/R240-241/R203-204/R207-208/R211-212/R215-216/R219-220/R201-202/R205-206/R209-210/R213-214/R217-218"
      },
      {
        id: "R238-239",
        name: "R238-239",
        node: "NCE3",
        cx: 38.3,
        cy: 2.8,
        w: 5,
        h: 3.6,
        cat: "classroom",
        group: "教室",
        en: "Classroom",
        range: "R222-223/R226-227/R230-231/R234-235/R238-239/R224-225/R228-229/R232-233/R236-237/R240-241/R203-204/R207-208/R211-212/R215-216/R219-220/R201-202/R205-206/R209-210/R213-214/R217-218"
      },
      {
        id: "R224-225",
        name: "R224-225",
        node: "NC0",
        cx: 16.4,
        cy: 11.7,
        w: 4.6,
        h: 4.2,
        cat: "classroom",
        group: "教室",
        en: "Classroom",
        range: "R222-223/R226-227/R230-231/R234-235/R238-239/R224-225/R228-229/R232-233/R236-237/R240-241/R203-204/R207-208/R211-212/R215-216/R219-220/R201-202/R205-206/R209-210/R213-214/R217-218"
      },
      {
        id: "R228-229",
        name: "R228-229",
        node: "NC1",
        cx: 21.4,
        cy: 11.7,
        w: 4.6,
        h: 4.2,
        cat: "classroom",
        group: "教室",
        en: "Classroom",
        range: "R222-223/R226-227/R230-231/R234-235/R238-239/R224-225/R228-229/R232-233/R236-237/R240-241/R203-204/R207-208/R211-212/R215-216/R219-220/R201-202/R205-206/R209-210/R213-214/R217-218"
      },
      {
        id: "R232-233",
        name: "R232-233",
        node: "NC1",
        cx: 26.4,
        cy: 11.7,
        w: 4.6,
        h: 4.2,
        cat: "classroom",
        group: "教室",
        en: "Classroom",
        range: "R222-223/R226-227/R230-231/R234-235/R238-239/R224-225/R228-229/R232-233/R236-237/R240-241/R203-204/R207-208/R211-212/R215-216/R219-220/R201-202/R205-206/R209-210/R213-214/R217-218"
      },
      {
        id: "R236-237",
        name: "R236-237",
        node: "NC2",
        cx: 31.4,
        cy: 11.7,
        w: 4.6,
        h: 4.2,
        cat: "classroom",
        group: "教室",
        en: "Classroom",
        range: "R222-223/R226-227/R230-231/R234-235/R238-239/R224-225/R228-229/R232-233/R236-237/R240-241/R203-204/R207-208/R211-212/R215-216/R219-220/R201-202/R205-206/R209-210/R213-214/R217-218"
      },
      {
        id: "R240-241",
        name: "R240-241",
        node: "NC3",
        cx: 36.4,
        cy: 11.7,
        w: 4.6,
        h: 4.2,
        cat: "classroom",
        group: "教室",
        en: "Classroom",
        range: "R222-223/R226-227/R230-231/R234-235/R238-239/R224-225/R228-229/R232-233/R236-237/R240-241/R203-204/R207-208/R211-212/R215-216/R219-220/R201-202/R205-206/R209-210/R213-214/R217-218"
      },
      {
        id: "R242",
        name: "R242",
        node: "NC3",
        cx: 40.2,
        cy: 11.7,
        w: 2.6,
        h: 4.2,
        cat: "office",
        group: "教师办公室",
        en: "Teachers' Office",
        range: "R242"
      },
      {
        id: "R243",
        name: "R243",
        node: "NC3",
        cx: 43.1,
        cy: 11.7,
        w: 2.6,
        h: 4.2,
        cat: "meeting",
        group: "音乐剧社",
        en: "\"All that Musical\" (Musical Association)",
        range: "R243"
      },
      {
        id: "R244",
        name: "R244",
        node: "NC4",
        cx: 46,
        cy: 11.7,
        w: 2.6,
        h: 4.2,
        cat: "meeting",
        group: "畅书吧",
        en: "Book Cafe",
        range: "R244"
      },
      {
        id: "R245",
        name: "R245",
        node: "NC4",
        cx: 49.4,
        cy: 11.7,
        w: 4.2,
        h: 4.2,
        cat: "lab",
        group: "语言实验室",
        en: "Phonetics Laboratory",
        range: "R245/R246"
      },
      {
        id: "R246",
        name: "R246",
        node: "NCE4",
        cx: 46.8,
        cy: 2.8,
        w: 4.4,
        h: 3.6,
        cat: "lab",
        group: "语言实验室",
        en: "Phonetics Laboratory",
        note: "索引未单列，按平面图补录",
        range: "R245/R246"
      },
      {
        id: "R247",
        name: "R247",
        node: "NCE4",
        cx: 51.6,
        cy: 2.8,
        w: 4.4,
        h: 3.6,
        cat: "lab",
        group: "语言认知实验室",
        en: "Language Cognitive Laboratory",
        range: "R247"
      },
      {
        id: "R248",
        name: "R248",
        node: "NEJ",
        cx: 56.4,
        cy: 2.8,
        w: 4.4,
        h: 3.6,
        cat: "lab",
        group: "心理语言学实验室",
        en: "Psycholinguistics Laboratory",
        range: "R248"
      },
      {
        id: "R249-250",
        name: "R249-250",
        node: "NC5",
        cx: 54,
        cy: 8.9,
        w: 4.8,
        h: 3.4,
        cat: "lab",
        group: "神经语言学实验室",
        en: "Neurolinguistic Laboratory",
        range: "R249-250"
      },
      {
        id: "R251",
        name: "R251",
        node: "E0",
        cx: 61.2,
        cy: 8.9,
        w: 4.4,
        h: 3.4,
        cat: "meeting",
        group: "研讨室/资料室",
        en: "Seminar Room / Archive Room",
        range: "R251/R263"
      },
      {
        id: "R252",
        name: "R252",
        node: "E0",
        cx: 54.5,
        cy: 15.7,
        w: 3.8,
        h: 3.8,
        cat: "office",
        group: "教授办公室",
        en: "Professors' Office",
        range: "R252/R253/R254/R255/R256/R257/R258/R259/R260/R261"
      },
      {
        id: "R253",
        name: "R253",
        node: "E0",
        cx: 61.1,
        cy: 15.7,
        w: 3.8,
        h: 3.8,
        cat: "office",
        group: "教授办公室",
        en: "Professors' Office",
        range: "R252/R253/R254/R255/R256/R257/R258/R259/R260/R261"
      },
      {
        id: "R254",
        name: "R254",
        node: "E1",
        cx: 54.5,
        cy: 19.9,
        w: 3.8,
        h: 3.8,
        cat: "office",
        group: "教授办公室",
        en: "Professors' Office",
        range: "R252/R253/R254/R255/R256/R257/R258/R259/R260/R261"
      },
      {
        id: "R255",
        name: "R255",
        node: "E1",
        cx: 61.1,
        cy: 19.9,
        w: 3.8,
        h: 3.8,
        cat: "office",
        group: "教授办公室",
        en: "Professors' Office",
        range: "R252/R253/R254/R255/R256/R257/R258/R259/R260/R261"
      },
      {
        id: "R256",
        name: "R256",
        node: "E2",
        cx: 54.5,
        cy: 24.1,
        w: 3.8,
        h: 3.8,
        cat: "office",
        group: "教授办公室",
        en: "Professors' Office",
        range: "R252/R253/R254/R255/R256/R257/R258/R259/R260/R261"
      },
      {
        id: "R257",
        name: "R257",
        node: "E2",
        cx: 61.1,
        cy: 24.1,
        w: 3.8,
        h: 3.8,
        cat: "office",
        group: "教授办公室",
        en: "Professors' Office",
        range: "R252/R253/R254/R255/R256/R257/R258/R259/R260/R261"
      },
      {
        id: "R258",
        name: "R258",
        node: "E3",
        cx: 54.5,
        cy: 28.3,
        w: 3.8,
        h: 3.8,
        cat: "office",
        group: "教授办公室",
        en: "Professors' Office",
        range: "R252/R253/R254/R255/R256/R257/R258/R259/R260/R261"
      },
      {
        id: "R259",
        name: "R259",
        node: "E3",
        cx: 61.1,
        cy: 28.3,
        w: 3.8,
        h: 3.8,
        cat: "office",
        group: "教授办公室",
        en: "Professors' Office",
        range: "R252/R253/R254/R255/R256/R257/R258/R259/R260/R261"
      },
      {
        id: "R260",
        name: "R260",
        node: "E4",
        cx: 54.5,
        cy: 32.5,
        w: 3.8,
        h: 3.8,
        cat: "office",
        group: "教授办公室",
        en: "Professors' Office",
        range: "R252/R253/R254/R255/R256/R257/R258/R259/R260/R261"
      },
      {
        id: "R261",
        name: "R261",
        node: "E4",
        cx: 61.1,
        cy: 32.5,
        w: 3.8,
        h: 3.8,
        cat: "office",
        group: "教授办公室",
        en: "Professors' Office",
        range: "R252/R253/R254/R255/R256/R257/R258/R259/R260/R261"
      },
      {
        id: "R203-204",
        name: "R203-204",
        node: "SC3",
        cx: 39.5,
        cy: 30.6,
        w: 5.2,
        h: 4,
        cat: "classroom",
        group: "教室",
        en: "Classroom",
        range: "R222-223/R226-227/R230-231/R234-235/R238-239/R224-225/R228-229/R232-233/R236-237/R240-241/R203-204/R207-208/R211-212/R215-216/R219-220/R201-202/R205-206/R209-210/R213-214/R217-218"
      },
      {
        id: "R207-208",
        name: "R207-208",
        node: "SC2",
        cx: 33.7,
        cy: 30.6,
        w: 5.2,
        h: 4,
        cat: "classroom",
        group: "教室",
        en: "Classroom",
        range: "R222-223/R226-227/R230-231/R234-235/R238-239/R224-225/R228-229/R232-233/R236-237/R240-241/R203-204/R207-208/R211-212/R215-216/R219-220/R201-202/R205-206/R209-210/R213-214/R217-218"
      },
      {
        id: "R211-212",
        name: "R211-212",
        node: "SC1",
        cx: 27.9,
        cy: 30.6,
        w: 5.2,
        h: 4,
        cat: "classroom",
        group: "教室",
        en: "Classroom",
        range: "R222-223/R226-227/R230-231/R234-235/R238-239/R224-225/R228-229/R232-233/R236-237/R240-241/R203-204/R207-208/R211-212/R215-216/R219-220/R201-202/R205-206/R209-210/R213-214/R217-218"
      },
      {
        id: "R215-216",
        name: "R215-216",
        node: "SC0",
        cx: 22.1,
        cy: 30.6,
        w: 5.2,
        h: 4,
        cat: "classroom",
        group: "教室",
        en: "Classroom",
        range: "R222-223/R226-227/R230-231/R234-235/R238-239/R224-225/R228-229/R232-233/R236-237/R240-241/R203-204/R207-208/R211-212/R215-216/R219-220/R201-202/R205-206/R209-210/R213-214/R217-218"
      },
      {
        id: "R219-220",
        name: "R219-220",
        node: "SC0",
        cx: 16.3,
        cy: 30.6,
        w: 5.2,
        h: 4,
        cat: "classroom",
        group: "教室",
        en: "Classroom",
        range: "R222-223/R226-227/R230-231/R234-235/R238-239/R224-225/R228-229/R232-233/R236-237/R240-241/R203-204/R207-208/R211-212/R215-216/R219-220/R201-202/R205-206/R209-210/R213-214/R217-218"
      },
      {
        id: "R201-202",
        name: "R201-202",
        node: "SC3",
        cx: 41.4,
        cy: 37.2,
        w: 5.2,
        h: 4,
        cat: "classroom",
        group: "教室",
        en: "Classroom",
        range: "R222-223/R226-227/R230-231/R234-235/R238-239/R224-225/R228-229/R232-233/R236-237/R240-241/R203-204/R207-208/R211-212/R215-216/R219-220/R201-202/R205-206/R209-210/R213-214/R217-218"
      },
      {
        id: "R205-206",
        name: "R205-206",
        node: "SC2",
        cx: 35.6,
        cy: 37.2,
        w: 5.2,
        h: 4,
        cat: "classroom",
        group: "教室",
        en: "Classroom",
        range: "R222-223/R226-227/R230-231/R234-235/R238-239/R224-225/R228-229/R232-233/R236-237/R240-241/R203-204/R207-208/R211-212/R215-216/R219-220/R201-202/R205-206/R209-210/R213-214/R217-218"
      },
      {
        id: "R209-210",
        name: "R209-210",
        node: "SC2",
        cx: 29.799999999999997,
        cy: 37.2,
        w: 5.2,
        h: 4,
        cat: "classroom",
        group: "教室",
        en: "Classroom",
        range: "R222-223/R226-227/R230-231/R234-235/R238-239/R224-225/R228-229/R232-233/R236-237/R240-241/R203-204/R207-208/R211-212/R215-216/R219-220/R201-202/R205-206/R209-210/R213-214/R217-218"
      },
      {
        id: "R213-214",
        name: "R213-214",
        node: "SC1",
        cx: 24,
        cy: 37.2,
        w: 5.2,
        h: 4,
        cat: "classroom",
        group: "教室",
        en: "Classroom",
        range: "R222-223/R226-227/R230-231/R234-235/R238-239/R224-225/R228-229/R232-233/R236-237/R240-241/R203-204/R207-208/R211-212/R215-216/R219-220/R201-202/R205-206/R209-210/R213-214/R217-218"
      },
      {
        id: "R217-218",
        name: "R217-218",
        node: "SC0",
        cx: 18.2,
        cy: 37.2,
        w: 5.2,
        h: 4,
        cat: "classroom",
        group: "教室",
        en: "Classroom",
        range: "R222-223/R226-227/R230-231/R234-235/R238-239/R224-225/R228-229/R232-233/R236-237/R240-241/R203-204/R207-208/R211-212/R215-216/R219-220/R201-202/R205-206/R209-210/R213-214/R217-218"
      },
      {
        id: "R263",
        name: "R263",
        node: "SWJ",
        cx: 5.4,
        cy: 36.8,
        w: 6.4,
        h: 3.4,
        cat: "meeting",
        group: "研讨室/资料室",
        en: "Seminar Room / Archive Room",
        range: "R251/R263"
      }
    ],
    pois: [
      {
        id: "stairs-wn",
        name: "楼梯（图左侧·上）",
        kind: "stairs",
        node: "W4",
        cx: 9.9,
        cy: 10.7,
        label: "楼梯",
        en: "Stairs (left, top on plan)"
      },
      {
        id: "stairs-nwi",
        name: "楼梯（图上排内左）",
        kind: "stairs",
        node: "NC0",
        cx: 13,
        cy: 9,
        label: "楼梯",
        en: "Stairs (inner top, left on plan)"
      },
      {
        id: "toilet-n",
        name: "卫生间（北）",
        kind: "toilet",
        node: "NCE3",
        cx: 43.5,
        cy: 6.9,
        label: "卫生间",
        en: "Restroom"
      },
      {
        id: "stairs-n",
        name: "楼梯（图上侧）",
        kind: "stairs",
        node: "NCE3",
        cx: 40.6,
        cy: 6.9,
        label: "楼梯",
        en: "Stairs (top on plan)"
      },
      {
        id: "boiler-n",
        name: "开水间（北）",
        kind: "boiler",
        node: "NC3",
        cx: 42,
        cy: 8.7,
        label: "开水间",
        en: "Boiler Room"
      },
      {
        id: "toilet-ne",
        name: "卫生间（图右上）",
        kind: "toilet",
        node: "NEJ",
        cx: 56,
        cy: 5.4,
        label: "卫生间",
        en: "Restroom"
      },
      {
        id: "stairs-ne",
        name: "楼梯（图右上）",
        kind: "stairs",
        node: "NEJ",
        cx: 62.6,
        cy: 5.4,
        label: "楼梯",
        en: "Stairs (top-right on plan)"
      },
      {
        id: "toilet-e",
        name: "卫生间（东翼）",
        kind: "toilet",
        node: "E0",
        cx: 55.2,
        cy: 13.6,
        label: "卫生间",
        en: "Restroom"
      },
      {
        id: "stairs-et",
        name: "楼梯（图右翼上）",
        kind: "stairs",
        node: "E1",
        cx: 60.2,
        cy: 12.9,
        label: "楼梯",
        en: "Stairs (right wing, top on plan)"
      },
      {
        id: "stairs-se",
        name: "楼梯（图右下）",
        kind: "stairs",
        node: "SEJ",
        cx: 64,
        cy: 33.4,
        label: "楼梯",
        en: "Stairs (bottom-right on plan)"
      },
      {
        id: "toilet-se",
        name: "卫生间（图右下）",
        kind: "toilet",
        node: "SC3",
        cx: 47.8,
        cy: 36.4,
        label: "卫生间",
        en: "Restroom"
      },
      {
        id: "boiler-se",
        name: "开水间（图右下）",
        kind: "boiler",
        node: "SC3",
        cx: 45.5,
        cy: 36.4,
        label: "开水间",
        en: "Boiler Room"
      },
      {
        id: "stairs-s",
        name: "楼梯（图下侧）",
        kind: "stairs",
        node: "SC0",
        cx: 12.8,
        cy: 32,
        label: "楼梯",
        en: "Stairs (bottom on plan)"
      },
      {
        id: "stairs-ws",
        name: "楼梯（图左侧·下）",
        kind: "stairs",
        node: "W1",
        cx: 10,
        cy: 26.4,
        label: "楼梯",
        en: "Stairs (left, bottom on plan)"
      }
    ],
    id: "2F",
    en: "2nd Floor",
    voids: []
  },
  "3F": {
    name: "三层",
    sub: "公共教室 · 英华人文艺术中心 · 学院办公",
    frame: {
      x1: 0,
      y1: 0,
      x2: 66,
      y2: 40.5
    },
    outline: null,
    corridorLabels: [
      {
        x: 28,
        y: 7.2
      },
      {
        x: 57.8,
        y: 22,
        rotate: 90
      },
      {
        x: 28,
        y: 33.9
      },
      {
        x: 10.8,
        y: 20,
        rotate: 90
      }
    ],
    courtyard: {
      x1: 13.2,
      y1: 15,
      x2: 52,
      y2: 28.5,
      label: "中 庭"
    },
    nodes: {
      NWJ: [
        10.8,
        8.3
      ],
      NCE0: [
        16,
        5.8
      ],
      NCE1: [
        24,
        5.8
      ],
      NCE2: [
        32,
        5.8
      ],
      NCE3: [
        40,
        5.8
      ],
      NCE4: [
        47,
        5.8
      ],
      NEJ: [
        57.8,
        5.8
      ],
      NC0: [
        16,
        8.3
      ],
      NC1: [
        24,
        8.3
      ],
      NC2: [
        32,
        8.3
      ],
      NC3: [
        40,
        8.3
      ],
      NC4: [
        48,
        8.3
      ],
      NC5: [
        52.5,
        8.3
      ],
      E0: [
        57.8,
        11
      ],
      E1: [
        57.8,
        16
      ],
      E2: [
        57.8,
        22
      ],
      E3: [
        57.8,
        28
      ],
      E4: [
        57.8,
        31.5
      ],
      SEJ: [
        57.8,
        33.9
      ],
      SC0: [
        16,
        33.9
      ],
      SC1: [
        24,
        33.9
      ],
      SC2: [
        32,
        33.9
      ],
      SC3: [
        40,
        33.9
      ],
      SC4: [
        48,
        33.9
      ],
      SWJ: [
        10.8,
        33.9
      ],
      W1: [
        10.8,
        28.5
      ],
      W2: [
        10.8,
        23
      ],
      W3: [
        10.8,
        17.5
      ],
      W4: [
        10.8,
        12
      ]
    },
    chains: [
      [
        "NWJ",
        "NCE0",
        "NCE1",
        "NCE2",
        "NCE3",
        "NCE4",
        "NEJ"
      ],
      [
        "NWJ",
        "NC0",
        "NC1",
        "NC2",
        "NC3",
        "NC4",
        "NC5"
      ],
      [
        "NC5",
        "E0"
      ],
      [
        "NEJ",
        "E0",
        "E1",
        "E2",
        "E3",
        "E4",
        "SEJ"
      ],
      [
        "SEJ",
        "SC4",
        "SC3",
        "SC2",
        "SC1",
        "SC0",
        "SWJ"
      ],
      [
        "SWJ",
        "W1",
        "W2",
        "W3",
        "W4",
        "NWJ"
      ]
    ],
    rooms: [
      {
        id: "R272",
        name: "R272",
        node: "NWJ",
        cx: 4.2,
        cy: 7.4,
        w: 4.8,
        h: 3.6,
        cat: "classroom",
        group: "公共教室",
        en: "Public Classroom",
        range: "R272/R270-271/R268-269/R266-267/R264-265/R323-324/R327-328/R331-332/R335-336/R339-340/R341-342/R325-326/R329-330/R333-334/R337-338/R303-304/R307-308/R311-312/R315-316/R319-320/R321-322"
      },
      {
        id: "R270-271",
        name: "R270-271",
        node: "W4",
        cx: 5.2,
        cy: 12.8,
        w: 7,
        h: 5.8,
        cat: "classroom",
        group: "公共教室",
        en: "Public Classroom",
        range: "R272/R270-271/R268-269/R266-267/R264-265/R323-324/R327-328/R331-332/R335-336/R339-340/R341-342/R325-326/R329-330/R333-334/R337-338/R303-304/R307-308/R311-312/R315-316/R319-320/R321-322"
      },
      {
        id: "R268-269",
        name: "R268-269",
        node: "W3",
        cx: 5.2,
        cy: 18.8,
        w: 7,
        h: 5,
        cat: "classroom",
        group: "公共教室",
        en: "Public Classroom",
        range: "R272/R270-271/R268-269/R266-267/R264-265/R323-324/R327-328/R331-332/R335-336/R339-340/R341-342/R325-326/R329-330/R333-334/R337-338/R303-304/R307-308/R311-312/R315-316/R319-320/R321-322"
      },
      {
        id: "R266-267",
        name: "R266-267",
        node: "W2",
        cx: 5.2,
        cy: 24.4,
        w: 7,
        h: 5,
        cat: "classroom",
        group: "公共教室",
        en: "Public Classroom",
        range: "R272/R270-271/R268-269/R266-267/R264-265/R323-324/R327-328/R331-332/R335-336/R339-340/R341-342/R325-326/R329-330/R333-334/R337-338/R303-304/R307-308/R311-312/R315-316/R319-320/R321-322"
      },
      {
        id: "R264-265",
        name: "R264-265",
        node: "W1",
        cx: 5.3,
        cy: 30.4,
        w: 7.2,
        h: 5.8,
        cat: "classroom",
        group: "公共教室",
        en: "Public Classroom",
        range: "R272/R270-271/R268-269/R266-267/R264-265/R323-324/R327-328/R331-332/R335-336/R339-340/R341-342/R325-326/R329-330/R333-334/R337-338/R303-304/R307-308/R311-312/R315-316/R319-320/R321-322"
      },
      {
        id: "R263",
        name: "R263",
        node: "SWJ",
        cx: 4.8,
        cy: 36.6,
        w: 6.4,
        h: 3.4,
        cat: "archive",
        group: "资料室",
        en: "Archive Room",
        range: "R263/R348/R349"
      },
      {
        id: "R323-324",
        name: "R323-324",
        node: "NCE0",
        cx: 14.7,
        cy: 2.8,
        w: 5,
        h: 3.6,
        cat: "classroom",
        group: "公共教室",
        en: "Public Classroom",
        range: "R272/R270-271/R268-269/R266-267/R264-265/R323-324/R327-328/R331-332/R335-336/R339-340/R341-342/R325-326/R329-330/R333-334/R337-338/R303-304/R307-308/R311-312/R315-316/R319-320/R321-322"
      },
      {
        id: "R327-328",
        name: "R327-328",
        node: "NCE0",
        cx: 20.6,
        cy: 2.8,
        w: 5,
        h: 3.6,
        cat: "classroom",
        group: "公共教室",
        en: "Public Classroom",
        range: "R272/R270-271/R268-269/R266-267/R264-265/R323-324/R327-328/R331-332/R335-336/R339-340/R341-342/R325-326/R329-330/R333-334/R337-338/R303-304/R307-308/R311-312/R315-316/R319-320/R321-322"
      },
      {
        id: "R331-332",
        name: "R331-332",
        node: "NCE1",
        cx: 26.5,
        cy: 2.8,
        w: 5,
        h: 3.6,
        cat: "classroom",
        group: "公共教室",
        en: "Public Classroom",
        range: "R272/R270-271/R268-269/R266-267/R264-265/R323-324/R327-328/R331-332/R335-336/R339-340/R341-342/R325-326/R329-330/R333-334/R337-338/R303-304/R307-308/R311-312/R315-316/R319-320/R321-322"
      },
      {
        id: "R335-336",
        name: "R335-336",
        node: "NCE2",
        cx: 32.400000000000006,
        cy: 2.8,
        w: 5,
        h: 3.6,
        cat: "classroom",
        group: "公共教室",
        en: "Public Classroom",
        range: "R272/R270-271/R268-269/R266-267/R264-265/R323-324/R327-328/R331-332/R335-336/R339-340/R341-342/R325-326/R329-330/R333-334/R337-338/R303-304/R307-308/R311-312/R315-316/R319-320/R321-322"
      },
      {
        id: "R339-340",
        name: "R339-340",
        node: "NCE3",
        cx: 38.3,
        cy: 2.8,
        w: 5,
        h: 3.6,
        cat: "classroom",
        group: "公共教室",
        en: "Public Classroom",
        range: "R272/R270-271/R268-269/R266-267/R264-265/R323-324/R327-328/R331-332/R335-336/R339-340/R341-342/R325-326/R329-330/R333-334/R337-338/R303-304/R307-308/R311-312/R315-316/R319-320/R321-322"
      },
      {
        id: "R341-342",
        name: "R341-342",
        node: "NCE3",
        cx: 43.9,
        cy: 2.8,
        w: 4.4,
        h: 3.6,
        cat: "classroom",
        group: "公共教室",
        en: "Public Classroom",
        range: "R272/R270-271/R268-269/R266-267/R264-265/R323-324/R327-328/R331-332/R335-336/R339-340/R341-342/R325-326/R329-330/R333-334/R337-338/R303-304/R307-308/R311-312/R315-316/R319-320/R321-322"
      },
      {
        id: "R343",
        name: "R343",
        node: "NCE4",
        cx: 48.2,
        cy: 2.8,
        w: 3.8,
        h: 3.6,
        cat: "meeting",
        group: "英华人文艺术中心",
        en: "Center for Liberal Arts",
        range: "R343"
      },
      {
        id: "R325-326",
        name: "R325-326",
        node: "NC0",
        cx: 16.7,
        cy: 11.7,
        w: 5,
        h: 4.2,
        cat: "classroom",
        group: "公共教室",
        en: "Public Classroom",
        range: "R272/R270-271/R268-269/R266-267/R264-265/R323-324/R327-328/R331-332/R335-336/R339-340/R341-342/R325-326/R329-330/R333-334/R337-338/R303-304/R307-308/R311-312/R315-316/R319-320/R321-322"
      },
      {
        id: "R329-330",
        name: "R329-330",
        node: "NC1",
        cx: 22.6,
        cy: 11.7,
        w: 5,
        h: 4.2,
        cat: "classroom",
        group: "公共教室",
        en: "Public Classroom",
        range: "R272/R270-271/R268-269/R266-267/R264-265/R323-324/R327-328/R331-332/R335-336/R339-340/R341-342/R325-326/R329-330/R333-334/R337-338/R303-304/R307-308/R311-312/R315-316/R319-320/R321-322"
      },
      {
        id: "R333-334",
        name: "R333-334",
        node: "NC2",
        cx: 28.5,
        cy: 11.7,
        w: 5,
        h: 4.2,
        cat: "classroom",
        group: "公共教室",
        en: "Public Classroom",
        range: "R272/R270-271/R268-269/R266-267/R264-265/R323-324/R327-328/R331-332/R335-336/R339-340/R341-342/R325-326/R329-330/R333-334/R337-338/R303-304/R307-308/R311-312/R315-316/R319-320/R321-322"
      },
      {
        id: "R337-338",
        name: "R337-338",
        node: "NC3",
        cx: 34.400000000000006,
        cy: 11.7,
        w: 5,
        h: 4.2,
        cat: "classroom",
        group: "公共教室",
        en: "Public Classroom",
        range: "R272/R270-271/R268-269/R266-267/R264-265/R323-324/R327-328/R331-332/R335-336/R339-340/R341-342/R325-326/R329-330/R333-334/R337-338/R303-304/R307-308/R311-312/R315-316/R319-320/R321-322"
      },
      {
        id: "R345",
        name: "R345",
        node: "NEJ",
        cx: 54.6,
        cy: 2.8,
        w: 4,
        h: 3.6,
        cat: "meeting",
        group: "学生会办公室",
        en: "Student Union",
        range: "R345"
      },
      {
        id: "R346",
        name: "R346",
        node: "NEJ",
        cx: 59,
        cy: 2.8,
        w: 4,
        h: 3.6,
        cat: "office",
        group: "院团委办公室",
        en: "The Communist Youth League Committee",
        range: "R346"
      },
      {
        id: "R347",
        name: "R347",
        node: "NEJ",
        cx: 63.2,
        cy: 2.8,
        w: 3.8,
        h: 3.6,
        cat: "archive",
        group: "院团委学生会资料室",
        en: "Archive Room (Student Union / The CYL Committee)",
        range: "R347"
      },
      {
        id: "R348",
        name: "R348",
        node: "E0",
        cx: 54.6,
        cy: 8.9,
        w: 4,
        h: 3.4,
        cat: "archive",
        group: "资料室",
        en: "Archive Room",
        range: "R263/R348/R349"
      },
      {
        id: "R349",
        name: "R349",
        node: "E0",
        cx: 59,
        cy: 8.9,
        w: 4,
        h: 3.4,
        cat: "archive",
        group: "资料室",
        en: "Archive Room",
        range: "R263/R348/R349"
      },
      {
        id: "R350",
        name: "R350",
        node: "E0",
        cx: 63.1,
        cy: 8.9,
        w: 3.8,
        h: 3.4,
        cat: "archive",
        group: "资料室-跨文化研究",
        en: "Reference Room (Cross-culture Studies)",
        range: "R350"
      },
      {
        id: "R344",
        name: "R344",
        node: "E0",
        cx: 50.4,
        cy: 8.9,
        w: 3.6,
        h: 3.4,
        cat: "office",
        group: "教师办公室",
        en: "Teachers' Office",
        range: "R344"
      },
      {
        id: "R352",
        name: "R352",
        node: "E0",
        cx: 54.5,
        cy: 15.7,
        w: 3.8,
        h: 3.8,
        cat: "office",
        group: "教授办公室",
        en: "Professors' Office",
        range: "R352/R351/R354/R353/R356/R355/R358/R357/R360/R359"
      },
      {
        id: "R351",
        name: "R351",
        node: "E0",
        cx: 61.1,
        cy: 15.7,
        w: 3.8,
        h: 3.8,
        cat: "office",
        group: "教授办公室",
        en: "Professors' Office",
        range: "R352/R351/R354/R353/R356/R355/R358/R357/R360/R359"
      },
      {
        id: "R354",
        name: "R354",
        node: "E1",
        cx: 54.5,
        cy: 19.9,
        w: 3.8,
        h: 3.8,
        cat: "office",
        group: "教授办公室",
        en: "Professors' Office",
        range: "R352/R351/R354/R353/R356/R355/R358/R357/R360/R359"
      },
      {
        id: "R353",
        name: "R353",
        node: "E1",
        cx: 61.1,
        cy: 19.9,
        w: 3.8,
        h: 3.8,
        cat: "office",
        group: "教授办公室",
        en: "Professors' Office",
        range: "R352/R351/R354/R353/R356/R355/R358/R357/R360/R359"
      },
      {
        id: "R356",
        name: "R356",
        node: "E2",
        cx: 54.5,
        cy: 24.1,
        w: 3.8,
        h: 3.8,
        cat: "office",
        group: "教授办公室",
        en: "Professors' Office",
        range: "R352/R351/R354/R353/R356/R355/R358/R357/R360/R359"
      },
      {
        id: "R355",
        name: "R355",
        node: "E2",
        cx: 61.1,
        cy: 24.1,
        w: 3.8,
        h: 3.8,
        cat: "office",
        group: "教授办公室",
        en: "Professors' Office",
        range: "R352/R351/R354/R353/R356/R355/R358/R357/R360/R359"
      },
      {
        id: "R358",
        name: "R358",
        node: "E3",
        cx: 54.5,
        cy: 28.3,
        w: 3.8,
        h: 3.8,
        cat: "office",
        group: "教授办公室",
        en: "Professors' Office",
        range: "R352/R351/R354/R353/R356/R355/R358/R357/R360/R359"
      },
      {
        id: "R357",
        name: "R357",
        node: "E3",
        cx: 61.1,
        cy: 28.3,
        w: 3.8,
        h: 3.8,
        cat: "office",
        group: "教授办公室",
        en: "Professors' Office",
        range: "R352/R351/R354/R353/R356/R355/R358/R357/R360/R359"
      },
      {
        id: "R360",
        name: "R360",
        node: "E4",
        cx: 54.5,
        cy: 32.5,
        w: 3.8,
        h: 3.8,
        cat: "office",
        group: "教授办公室",
        en: "Professors' Office",
        range: "R352/R351/R354/R353/R356/R355/R358/R357/R360/R359"
      },
      {
        id: "R359",
        name: "R359",
        node: "E4",
        cx: 61.1,
        cy: 32.5,
        w: 3.8,
        h: 3.8,
        cat: "office",
        group: "教授办公室",
        en: "Professors' Office",
        range: "R352/R351/R354/R353/R356/R355/R358/R357/R360/R359"
      },
      {
        id: "R303-304",
        name: "R303-304",
        node: "SC3",
        cx: 39.5,
        cy: 30.6,
        w: 5.2,
        h: 4,
        cat: "classroom",
        group: "公共教室",
        en: "Public Classroom",
        range: "R272/R270-271/R268-269/R266-267/R264-265/R323-324/R327-328/R331-332/R335-336/R339-340/R341-342/R325-326/R329-330/R333-334/R337-338/R303-304/R307-308/R311-312/R315-316/R319-320/R321-322"
      },
      {
        id: "R307-308",
        name: "R307-308",
        node: "SC2",
        cx: 33.7,
        cy: 30.6,
        w: 5.2,
        h: 4,
        cat: "classroom",
        group: "公共教室",
        en: "Public Classroom",
        range: "R272/R270-271/R268-269/R266-267/R264-265/R323-324/R327-328/R331-332/R335-336/R339-340/R341-342/R325-326/R329-330/R333-334/R337-338/R303-304/R307-308/R311-312/R315-316/R319-320/R321-322"
      },
      {
        id: "R311-312",
        name: "R311-312",
        node: "SC1",
        cx: 27.9,
        cy: 30.6,
        w: 5.2,
        h: 4,
        cat: "classroom",
        group: "公共教室",
        en: "Public Classroom",
        range: "R272/R270-271/R268-269/R266-267/R264-265/R323-324/R327-328/R331-332/R335-336/R339-340/R341-342/R325-326/R329-330/R333-334/R337-338/R303-304/R307-308/R311-312/R315-316/R319-320/R321-322"
      },
      {
        id: "R315-316",
        name: "R315-316",
        node: "SC0",
        cx: 22.1,
        cy: 30.6,
        w: 5.2,
        h: 4,
        cat: "classroom",
        group: "公共教室",
        en: "Public Classroom",
        range: "R272/R270-271/R268-269/R266-267/R264-265/R323-324/R327-328/R331-332/R335-336/R339-340/R341-342/R325-326/R329-330/R333-334/R337-338/R303-304/R307-308/R311-312/R315-316/R319-320/R321-322"
      },
      {
        id: "R319-320",
        name: "R319-320",
        node: "SC0",
        cx: 16.3,
        cy: 30.6,
        w: 5.2,
        h: 4,
        cat: "classroom",
        group: "公共教室",
        en: "Public Classroom",
        range: "R272/R270-271/R268-269/R266-267/R264-265/R323-324/R327-328/R331-332/R335-336/R339-340/R341-342/R325-326/R329-330/R333-334/R337-338/R303-304/R307-308/R311-312/R315-316/R319-320/R321-322"
      },
      {
        id: "R301-302",
        name: "R301-302",
        node: "SC3",
        cx: 41.4,
        cy: 37.2,
        w: 5.2,
        h: 4,
        cat: "classroom",
        group: "教室",
        en: "Classroom",
        range: "R301-302/R305-306/R309-310/R313-314/R317-318"
      },
      {
        id: "R305-306",
        name: "R305-306",
        node: "SC2",
        cx: 35.6,
        cy: 37.2,
        w: 5.2,
        h: 4,
        cat: "classroom",
        group: "教室",
        en: "Classroom",
        range: "R301-302/R305-306/R309-310/R313-314/R317-318"
      },
      {
        id: "R309-310",
        name: "R309-310",
        node: "SC2",
        cx: 29.799999999999997,
        cy: 37.2,
        w: 5.2,
        h: 4,
        cat: "classroom",
        group: "教室",
        en: "Classroom",
        range: "R301-302/R305-306/R309-310/R313-314/R317-318"
      },
      {
        id: "R313-314",
        name: "R313-314",
        node: "SC1",
        cx: 24,
        cy: 37.2,
        w: 5.2,
        h: 4,
        cat: "classroom",
        group: "教室",
        en: "Classroom",
        range: "R301-302/R305-306/R309-310/R313-314/R317-318"
      },
      {
        id: "R317-318",
        name: "R317-318",
        node: "SC0",
        cx: 18.2,
        cy: 37.2,
        w: 5.2,
        h: 4,
        cat: "classroom",
        group: "教室",
        en: "Classroom",
        range: "R301-302/R305-306/R309-310/R313-314/R317-318"
      },
      {
        id: "R321-322",
        name: "R321-322",
        node: "SC0",
        cx: 12.4,
        cy: 37.2,
        w: 5.2,
        h: 4,
        cat: "classroom",
        group: "公共教室",
        en: "Public Classroom",
        range: "R272/R270-271/R268-269/R266-267/R264-265/R323-324/R327-328/R331-332/R335-336/R339-340/R341-342/R325-326/R329-330/R333-334/R337-338/R303-304/R307-308/R311-312/R315-316/R319-320/R321-322"
      },
      {
        id: "R362",
        name: "R362",
        node: "SEJ",
        cx: 54.6,
        cy: 37.4,
        w: 4.2,
        h: 3.6,
        cat: "meeting",
        group: "会议室",
        en: "Conference Room",
        range: "R362/R361"
      },
      {
        id: "R361",
        name: "R361",
        node: "SEJ",
        cx: 61.4,
        cy: 37.4,
        w: 4.4,
        h: 3.6,
        cat: "meeting",
        group: "会议室",
        en: "Conference Room",
        range: "R362/R361"
      }
    ],
    pois: [
      {
        id: "toilet-nw",
        name: "卫生间（图左上）",
        kind: "toilet",
        node: "NWJ",
        cx: 4.4,
        cy: 4.6,
        label: "卫生间",
        en: "Restroom"
      },
      {
        id: "boiler-nw",
        name: "开水间（图左上）",
        kind: "boiler",
        node: "NWJ",
        cx: 7.2,
        cy: 4.6,
        label: "开水间",
        en: "Boiler Room"
      },
      {
        id: "stairs-wn",
        name: "楼梯（图左侧·上）",
        kind: "stairs",
        node: "W4",
        cx: 9.9,
        cy: 10.7,
        label: "楼梯",
        en: "Stairs (left, top on plan)"
      },
      {
        id: "stairs-nwi",
        name: "楼梯（图上排内左）",
        kind: "stairs",
        node: "NC0",
        cx: 13,
        cy: 9,
        label: "楼梯",
        en: "Stairs (inner top, left on plan)"
      },
      {
        id: "toilet-n",
        name: "卫生间（北）",
        kind: "toilet",
        node: "NCE3",
        cx: 43.5,
        cy: 6.9,
        label: "卫生间",
        en: "Restroom"
      },
      {
        id: "stairs-n",
        name: "楼梯（图上侧）",
        kind: "stairs",
        node: "NCE3",
        cx: 40.6,
        cy: 6.9,
        label: "楼梯",
        en: "Stairs (top on plan)"
      },
      {
        id: "boiler-n",
        name: "开水间（北）",
        kind: "boiler",
        node: "NC3",
        cx: 42,
        cy: 8.7,
        label: "开水间",
        en: "Boiler Room"
      },
      {
        id: "toilet-ne",
        name: "卫生间（图右上）",
        kind: "toilet",
        node: "NEJ",
        cx: 56,
        cy: 5.4,
        label: "卫生间",
        en: "Restroom"
      },
      {
        id: "stairs-ne",
        name: "楼梯（图右上）",
        kind: "stairs",
        node: "NEJ",
        cx: 62.6,
        cy: 5.4,
        label: "楼梯",
        en: "Stairs (top-right on plan)"
      },
      {
        id: "toilet-e",
        name: "卫生间（东翼）",
        kind: "toilet",
        node: "E0",
        cx: 55.2,
        cy: 13.6,
        label: "卫生间",
        en: "Restroom"
      },
      {
        id: "stairs-et",
        name: "楼梯（图右翼上）",
        kind: "stairs",
        node: "E1",
        cx: 60.2,
        cy: 12.9,
        label: "楼梯",
        en: "Stairs (right wing, top on plan)"
      },
      {
        id: "stairs-se",
        name: "楼梯（图右下）",
        kind: "stairs",
        node: "SEJ",
        cx: 64,
        cy: 33.4,
        label: "楼梯",
        en: "Stairs (bottom-right on plan)"
      },
      {
        id: "toilet-se",
        name: "卫生间（图右下）",
        kind: "toilet",
        node: "SC3",
        cx: 47.8,
        cy: 36.4,
        label: "卫生间",
        en: "Restroom"
      },
      {
        id: "boiler-se",
        name: "开水间（图右下）",
        kind: "boiler",
        node: "SC3",
        cx: 45.5,
        cy: 36.4,
        label: "开水间",
        en: "Boiler Room"
      },
      {
        id: "stairs-s",
        name: "楼梯（图下侧）",
        kind: "stairs",
        node: "SC0",
        cx: 12.8,
        cy: 32,
        label: "楼梯",
        en: "Stairs (bottom on plan)"
      },
      {
        id: "stairs-ws",
        name: "楼梯（图左侧·下）",
        kind: "stairs",
        node: "W1",
        cx: 10,
        cy: 26.4,
        label: "楼梯",
        en: "Stairs (left, bottom on plan)"
      },
      {
        id: "toilet-sw",
        name: "卫生间（图左下）",
        kind: "toilet",
        node: "SWJ",
        cx: 3.6,
        cy: 39.2,
        label: "卫生间",
        en: "Restroom"
      },
      {
        id: "boiler-sw",
        name: "开水间（图左下）",
        kind: "boiler",
        node: "SWJ",
        cx: 6.4,
        cy: 39.2,
        label: "开水间",
        en: "Boiler Room"
      }
    ],
    id: "3F",
    en: "3rd Floor",
    voids: []
  },
  "4F": {
    name: "四层",
    sub: "学院行政 · 教研室 · 教师发展空间",
    frame: {
      x1: 0,
      y1: 0,
      x2: 66,
      y2: 40.5
    },
    outline: null,
    corridorLabels: [
      {
        x: 28,
        y: 2
      },
      {
        x: 57.8,
        y: 22,
        rotate: 90
      },
      {
        x: 28,
        y: 28.2
      },
      {
        x: 10.8,
        y: 16,
        rotate: 90
      }
    ],
    courtyard: {
      x1: 13.2,
      y1: 10.6,
      x2: 52,
      y2: 27.4,
      label: "中 庭"
    },
    nodes: {
      NWJ: [
        10.8,
        2
      ],
      NCE0: [
        16,
        2
      ],
      NCE1: [
        24,
        2
      ],
      NCE2: [
        32,
        2
      ],
      NCE3: [
        40,
        2
      ],
      NCE4: [
        48,
        2
      ],
      NEJ: [
        57.8,
        2
      ],
      NC0: [
        16,
        8.8
      ],
      NC1: [
        24,
        8.8
      ],
      NC2: [
        32,
        8.8
      ],
      NC3: [
        40,
        8.8
      ],
      NC4: [
        48,
        8.8
      ],
      E0: [
        57.8,
        8.8
      ],
      E1: [
        57.8,
        14.8
      ],
      E2: [
        57.8,
        22
      ],
      E3: [
        57.8,
        29
      ],
      SEJ: [
        57.8,
        33.9
      ],
      SC0: [
        16,
        28.2
      ],
      SC1: [
        24,
        28.2
      ],
      SC2: [
        32,
        28.2
      ],
      SC3: [
        40,
        28.2
      ],
      SC4: [
        48,
        28.2
      ],
      W1: [
        10.8,
        28.2
      ],
      W2: [
        10.8,
        22
      ],
      W3: [
        10.8,
        16
      ],
      W4: [
        10.8,
        8.8
      ]
    },
    chains: [
      [
        "NWJ",
        "NCE0",
        "NCE1",
        "NCE2",
        "NCE3",
        "NCE4",
        "NEJ"
      ],
      [
        "NWJ",
        "W4",
        "W3",
        "W2",
        "W1"
      ],
      [
        "W4",
        "NC0",
        "NC1",
        "NC2",
        "NC3",
        "NC4",
        "E0"
      ],
      [
        "NEJ",
        "E0",
        "E1",
        "E2",
        "E3",
        "SEJ"
      ],
      [
        "SEJ",
        "SC4",
        "SC3",
        "SC2",
        "SC1",
        "SC0",
        "W1"
      ]
    ],
    rooms: [
      {
        id: "R367",
        name: "R367",
        node: "NWJ",
        cx: 4.2,
        cy: 4.2,
        w: 4.8,
        h: 3.6,
        cat: "archive",
        group: "资料室",
        en: "Archive Room",
        note: "总索引3F行重印363/364/367，按4F平面图归入4F",
        range: "R367/R364/R363/R413-414/R415-416/R426"
      },
      {
        id: "R365-366",
        name: "R365-366",
        node: "W4",
        cx: 5.3,
        cy: 11.6,
        w: 7.2,
        h: 7.4,
        cat: "classroom",
        group: "公共教室",
        en: "Public Classroom",
        range: "R365-366"
      },
      {
        id: "R364",
        name: "R364",
        node: "W3",
        cx: 4.3,
        cy: 17.8,
        w: 5.4,
        h: 3.6,
        cat: "archive",
        group: "资料室",
        en: "Archive Room",
        range: "R367/R364/R363/R413-414/R415-416/R426"
      },
      {
        id: "R363",
        name: "R363",
        node: "W2",
        cx: 4.3,
        cy: 22.2,
        w: 5.4,
        h: 3.6,
        cat: "archive",
        group: "资料室",
        en: "Archive Room",
        range: "R367/R364/R363/R413-414/R415-416/R426"
      },
      {
        id: "R413-414",
        name: "R413-414",
        node: "NCE0",
        cx: 14.7,
        cy: 5.4,
        w: 5,
        h: 4.4,
        cat: "archive",
        group: "资料室",
        en: "Reference Room",
        range: "R367/R364/R363/R413-414/R415-416/R426"
      },
      {
        id: "R415-416",
        name: "R415-416",
        node: "NCE1",
        cx: 20.2,
        cy: 5.4,
        w: 5,
        h: 4.4,
        cat: "archive",
        group: "资料室",
        en: "Reference Room",
        note: "索引未单列，按平面图补录",
        range: "R367/R364/R363/R413-414/R415-416/R426"
      },
      {
        id: "R417-418",
        name: "R417-418",
        node: "NCE1",
        cx: 25.7,
        cy: 5.4,
        w: 5,
        h: 4.4,
        cat: "meeting",
        group: "党员之家",
        en: "Party Members' Club",
        range: "R417-418"
      },
      {
        id: "R419-420",
        name: "R419-420",
        node: "NCE2",
        cx: 31.2,
        cy: 5.4,
        w: 5,
        h: 4.4,
        cat: "meeting",
        group: "演讲社",
        en: "\"ENlightenment\"",
        range: "R419-420"
      },
      {
        id: "R421-422",
        name: "R421-422",
        node: "NCE2",
        cx: 36.7,
        cy: 5.4,
        w: 5,
        h: 4.4,
        cat: "office",
        group: "学院教研室",
        en: "Curriculum Section",
        range: "R421-422/R425/R431/R438"
      },
      {
        id: "R426",
        name: "R426",
        node: "NEJ",
        cx: 54.6,
        cy: 5.2,
        w: 4,
        h: 3.6,
        cat: "archive",
        group: "资料室",
        en: "Reference Room",
        range: "R367/R364/R363/R413-414/R415-416/R426"
      },
      {
        id: "R427",
        name: "R427",
        node: "NEJ",
        cx: 59,
        cy: 5.2,
        w: 4,
        h: 3.6,
        cat: "office",
        group: "教秘办公室",
        en: "Teaching Secretary's Office",
        range: "R427/R428"
      },
      {
        id: "R428",
        name: "R428",
        node: "NEJ",
        cx: 63.2,
        cy: 5.2,
        w: 3.8,
        h: 3.6,
        cat: "office",
        group: "教秘办公室",
        en: "Teaching Secretary's Office",
        range: "R427/R428"
      },
      {
        id: "R423",
        name: "R423",
        node: "E0",
        cx: 54.6,
        cy: 8.9,
        w: 4,
        h: 3.2,
        cat: "meeting",
        group: "教工活动室",
        en: "Faculty Club",
        range: "R423/R424"
      },
      {
        id: "R424",
        name: "R424",
        node: "E0",
        cx: 59,
        cy: 8.9,
        w: 4,
        h: 3.2,
        cat: "meeting",
        group: "教工活动室",
        en: "Faculty Club",
        range: "R423/R424"
      },
      {
        id: "R425",
        name: "R425",
        node: "E1",
        cx: 54.6,
        cy: 12.2,
        w: 4,
        h: 3.2,
        cat: "office",
        group: "学院教研室",
        en: "Curriculum Section",
        range: "R421-422/R425/R431/R438"
      },
      {
        id: "R429",
        name: "R429",
        node: "E1",
        cx: 59,
        cy: 12.2,
        w: 4,
        h: 3.2,
        cat: "service",
        group: "试卷装订室",
        en: "Binding Room",
        range: "R429"
      },
      {
        id: "R430",
        name: "R430",
        node: "E1",
        cx: 63.1,
        cy: 12.2,
        w: 3.8,
        h: 3.2,
        cat: "office",
        group: "办公室",
        en: "Office",
        note: "索引未列出，按平面图补录",
        range: "R430"
      },
      {
        id: "R431",
        name: "R431",
        node: "E1",
        cx: 61.1,
        cy: 15.4,
        w: 3.8,
        h: 2.6,
        cat: "office",
        group: "学院教研室",
        en: "Curriculum Section",
        range: "R421-422/R425/R431/R438"
      },
      {
        id: "R432",
        name: "R432",
        node: "E1",
        cx: 54.5,
        cy: 18.4,
        w: 3.8,
        h: 3.6,
        cat: "office",
        group: "副院长办公室",
        en: "Deputy Dean's Office",
        range: "R432"
      },
      {
        id: "R433",
        name: "R433",
        node: "E1",
        cx: 61.1,
        cy: 18.6,
        w: 3.8,
        h: 3.6,
        cat: "meeting",
        group: "妇女小家",
        en: "Female Faculty Club",
        range: "R433"
      },
      {
        id: "R434",
        name: "R434",
        node: "E2",
        cx: 54.5,
        cy: 22.4,
        w: 3.8,
        h: 3.6,
        cat: "meeting",
        group: "学生谈心室",
        en: "Conversation Room",
        range: "R434/R435"
      },
      {
        id: "R435",
        name: "R435",
        node: "E2",
        cx: 61.1,
        cy: 22.4,
        w: 3.8,
        h: 3.6,
        cat: "meeting",
        group: "学生谈心室",
        en: "Conversation Room",
        range: "R434/R435"
      },
      {
        id: "R436",
        name: "R436",
        node: "E3",
        cx: 54.5,
        cy: 26.4,
        w: 3.8,
        h: 3.6,
        cat: "office",
        group: "副书记办公室",
        en: "Deputy Party Secretary's Office",
        range: "R436"
      },
      {
        id: "R437",
        name: "R437",
        node: "E3",
        cx: 61.1,
        cy: 26.4,
        w: 3.8,
        h: 3.6,
        cat: "office",
        group: "副院长（系主任）办公室",
        en: "Faculty / Departmental Heads' Office",
        range: "R437"
      },
      {
        id: "R438",
        name: "R438",
        node: "E3",
        cx: 54.5,
        cy: 30.1,
        w: 3.8,
        h: 3.4,
        cat: "office",
        group: "学院教研室",
        en: "Curriculum Section",
        range: "R421-422/R425/R431/R438"
      },
      {
        id: "R439",
        name: "R439",
        node: "E3",
        cx: 61.1,
        cy: 30.1,
        w: 3.8,
        h: 3.4,
        cat: "office",
        group: "书记办公室",
        en: "Party Secretary's Office",
        range: "R439"
      },
      {
        id: "R440",
        name: "R440",
        node: "SEJ",
        cx: 54.5,
        cy: 33.5,
        w: 3.8,
        h: 3.4,
        cat: "office",
        group: "院长办公室",
        en: "Dean's Office",
        range: "R440"
      },
      {
        id: "R441",
        name: "R441",
        node: "SEJ",
        cx: 61.1,
        cy: 33.5,
        w: 3.8,
        h: 3.4,
        cat: "office",
        group: "辅导员办公室",
        en: "Student Counselors' Office",
        range: "R441/R402"
      },
      {
        id: "R412",
        name: "R412",
        node: "SC0",
        cx: 16.2,
        cy: 31.4,
        w: 4.4,
        h: 4,
        cat: "office",
        group: "学院行政办公室",
        en: "General Office of the School",
        note: "索引作411（学院行政办公室），平面图标注412，按平面图",
        range: "R412"
      },
      {
        id: "R410",
        name: "R410",
        node: "SC0",
        cx: 21,
        cy: 31.4,
        w: 4.4,
        h: 4,
        cat: "meeting",
        group: "教工之家",
        en: "Faculty Room",
        range: "R410"
      },
      {
        id: "R408",
        name: "R408",
        node: "SC1",
        cx: 25.8,
        cy: 31.4,
        w: 4.4,
        h: 4,
        cat: "office",
        group: "教研室",
        en: "Curriculum Section",
        range: "R408/R406/R404"
      },
      {
        id: "R406",
        name: "R406",
        node: "SC1",
        cx: 30.6,
        cy: 31.4,
        w: 4.4,
        h: 4,
        cat: "office",
        group: "教研室",
        en: "Curriculum Section",
        range: "R408/R406/R404"
      },
      {
        id: "R404",
        name: "R404",
        node: "SC2",
        cx: 35.4,
        cy: 31.4,
        w: 4.4,
        h: 4,
        cat: "office",
        group: "教研室",
        en: "Curriculum Section",
        range: "R408/R406/R404"
      },
      {
        id: "R402",
        name: "R402",
        node: "SC3",
        cx: 40.2,
        cy: 31.4,
        w: 4.4,
        h: 4,
        cat: "office",
        group: "辅导员办公室",
        en: "Student Counselors' Office",
        range: "R441/R402"
      },
      {
        id: "R442-443",
        name: "R442-443",
        node: "SEJ",
        cx: 57.7,
        cy: 37.6,
        w: 9.8,
        h: 3.8,
        cat: "meeting",
        group: "活动室",
        en: "Activity Room",
        note: "索引未列出，按平面图补录",
        range: "R442-443"
      }
    ],
    pois: [
      {
        id: "toilet-nw",
        name: "卫生间（图左上）",
        kind: "toilet",
        node: "NWJ",
        cx: 3.6,
        cy: 1.2,
        label: "卫生间",
        en: "Restroom"
      },
      {
        id: "boiler-nw",
        name: "开水间（图左上）",
        kind: "boiler",
        node: "NWJ",
        cx: 6.2,
        cy: 1.2,
        label: "开水间",
        en: "Boiler Room"
      },
      {
        id: "stairs-wn",
        name: "楼梯（图左侧·上）",
        kind: "stairs",
        node: "W4",
        cx: 9.9,
        cy: 6.8,
        label: "楼梯",
        en: "Stairs (left, top on plan)"
      },
      {
        id: "stairs-nwi",
        name: "楼梯（图上排内左）",
        kind: "stairs",
        node: "NC0",
        cx: 13,
        cy: 8.6,
        label: "楼梯",
        en: "Stairs (inner top, left on plan)"
      },
      {
        id: "toilet-n",
        name: "卫生间（北）",
        kind: "toilet",
        node: "NCE3",
        cx: 43.5,
        cy: 1.2,
        label: "卫生间",
        en: "Restroom"
      },
      {
        id: "stairs-n",
        name: "楼梯（图上侧）",
        kind: "stairs",
        node: "NCE3",
        cx: 40.6,
        cy: 1.2,
        label: "楼梯",
        en: "Stairs (top on plan)"
      },
      {
        id: "boiler-n",
        name: "开水间（北）",
        kind: "boiler",
        node: "NC3",
        cx: 42,
        cy: 8,
        label: "开水间",
        en: "Boiler Room"
      },
      {
        id: "toilet-ne",
        name: "卫生间（图右上）",
        kind: "toilet",
        node: "NEJ",
        cx: 56.8,
        cy: 1.2,
        label: "卫生间",
        en: "Restroom"
      },
      {
        id: "stairs-ne",
        name: "楼梯（图右上）",
        kind: "stairs",
        node: "E1",
        cx: 64,
        cy: 15.4,
        label: "楼梯",
        en: "Stairs (top-right on plan)"
      },
      {
        id: "toilet-e",
        name: "卫生间（东翼）",
        kind: "toilet",
        node: "E1",
        cx: 55.2,
        cy: 15.6,
        label: "卫生间",
        en: "Restroom"
      },
      {
        id: "stairs-et",
        name: "楼梯（图右翼上）",
        kind: "stairs",
        node: "E2",
        cx: 58.6,
        cy: 18.9,
        label: "楼梯",
        en: "Stairs (right wing, top on plan)"
      },
      {
        id: "stairs-se",
        name: "楼梯（图右下）",
        kind: "stairs",
        node: "SEJ",
        cx: 64,
        cy: 34,
        label: "楼梯",
        en: "Stairs (bottom-right on plan)"
      },
      {
        id: "toilet-se",
        name: "卫生间（图右下）",
        kind: "toilet",
        node: "SC3",
        cx: 45.6,
        cy: 31.2,
        label: "卫生间",
        en: "Restroom"
      },
      {
        id: "boiler-se",
        name: "开水间（图右下）",
        kind: "boiler",
        node: "SC3",
        cx: 43.7,
        cy: 31.2,
        label: "开水间",
        en: "Boiler Room"
      },
      {
        id: "stairs-s",
        name: "楼梯（图下侧）",
        kind: "stairs",
        node: "SC0",
        cx: 12.6,
        cy: 30.6,
        label: "楼梯",
        en: "Stairs (bottom on plan)"
      },
      {
        id: "toilet-sw",
        name: "卫生间（图左下）",
        kind: "toilet",
        node: "W2",
        cx: 3.4,
        cy: 25.2,
        label: "卫生间",
        en: "Restroom"
      },
      {
        id: "stairs-ws",
        name: "楼梯（图左侧·下）",
        kind: "stairs",
        node: "W3",
        cx: 8.2,
        cy: 15.8,
        label: "楼梯",
        en: "Stairs (left, bottom on plan)"
      }
    ],
    id: "4F",
    en: "4th Floor",
    voids: []
  }
};
const FLOOR_LIST = [
  "1F",
  "2F",
  "3F",
  "4F"
];
const ROOM_GROUPS = {
  "1F": [
    {
      key: "GR130",
      range: "R130",
      name: "校红十字学生分会",
      en: "Student Branch of the Red Cross",
      cat: "meeting",
      ids: [
        "R130"
      ]
    },
    {
      key: "GR128_129_R126_127_R124_125_R121_122",
      range: "R128-129/R126-127/R124-125/R121-122",
      name: "公共教室",
      en: "Public Classroom",
      cat: "classroom",
      ids: [
        "R128-129",
        "R126-127",
        "R124-125",
        "R121-122"
      ]
    },
    {
      key: "GR123",
      range: "R123",
      name: "大楼管理办公室",
      en: "Caretaker's Office",
      cat: "service",
      ids: [
        "R123"
      ]
    },
    {
      key: "GR131_132",
      range: "R131-132",
      name: "红十字青少年志愿者培训基地",
      en: "Red Cross Youth Volunteers Training Base",
      cat: "meeting",
      ids: [
        "R131-132"
      ]
    },
    {
      key: "GR135_136",
      range: "R135-136",
      name: "报告厅（语料库研究院）",
      en: "ICSA Lecture Hall",
      cat: "meeting",
      ids: [
        "R135-136"
      ]
    },
    {
      key: "GR139_140",
      range: "R139-140",
      name: "学生工作室",
      en: "Student Office",
      cat: "meeting",
      ids: [
        "R139-140"
      ]
    },
    {
      key: "GR143_144",
      range: "R143-144",
      name: "数字人文实验室",
      en: "Lab for Digital Humanities",
      cat: "lab",
      ids: [
        "R143-144"
      ]
    },
    {
      key: "GR147_148",
      range: "R147-148",
      name: "语言智能实验室",
      en: "Lab for Language Intelligence",
      cat: "lab",
      ids: [
        "R147-148"
      ]
    },
    {
      key: "GR151_R133_134_R137_138_R141_142_R145_146_R149_150_R155",
      range: "R151/R133-134/R137-138/R141-142/R145-146/R149-150/R155",
      name: "语料库研究院办公室",
      en: "ICSA Office",
      cat: "office",
      ids: [
        "R151",
        "R133-134",
        "R137-138",
        "R141-142",
        "R145-146",
        "R149-150",
        "R155"
      ]
    },
    {
      key: "GR152",
      range: "R152",
      name: "资料室",
      en: "Library",
      cat: "archive",
      ids: [
        "R152"
      ]
    },
    {
      key: "GR153_R154",
      range: "R153/R154",
      name: "语料库实验室",
      en: "ICSA Lab for Corpus Compilation",
      cat: "lab",
      ids: [
        "R153",
        "R154"
      ]
    },
    {
      key: "GR155B",
      range: "R155B",
      name: "会议室（语料库研究院）",
      en: "Conference Room (ICSA)",
      cat: "meeting",
      ids: [
        "R155B"
      ]
    },
    {
      key: "GR156_R157_R158_R159_R160_R161_R162_R163_R164_R165",
      range: "R156/R157/R158/R159/R160/R161/R162/R163/R164/R165",
      name: "教授办公室",
      en: "Professors' Office",
      cat: "office",
      ids: [
        "R156",
        "R157",
        "R158",
        "R159",
        "R160",
        "R161",
        "R162",
        "R163",
        "R164",
        "R165"
      ]
    },
    {
      key: "GR119_120",
      range: "R119-120",
      name: "报告厅",
      en: "Lecture Hall",
      cat: "meeting",
      ids: [
        "R119-120"
      ]
    },
    {
      key: "GR115_116_R111_112_R107_108_R117_118_R113_114_R109_110",
      range: "R115-116/R111-112/R107-108/R117-118/R113-114/R109-110",
      name: "学生活动室",
      en: "Student Activities Room",
      cat: "meeting",
      ids: [
        "R115-116",
        "R111-112",
        "R107-108",
        "R117-118",
        "R113-114",
        "R109-110"
      ]
    },
    {
      key: "GR103_104",
      range: "R103-104",
      name: "会议室",
      en: "Conference Room",
      cat: "meeting",
      ids: [
        "R103-104"
      ]
    },
    {
      key: "GR105_106_R102",
      range: "R105-106/R102",
      name: "副教授办公室",
      en: "Associate Professors' Office",
      cat: "office",
      ids: [
        "R105-106",
        "R102"
      ]
    },
    {
      key: "GR101",
      range: "R101",
      name: "行政办公室（语料库研究院）",
      en: "General Office (ICSA)",
      cat: "office",
      ids: [
        "R101"
      ]
    }
  ],
  "2F": [
    {
      key: "GR221",
      range: "R221",
      name: "同声传译实验室",
      en: "Lab for Simultaneous Interpretation",
      cat: "lab",
      ids: [
        "R221"
      ]
    },
    {
      key: "GR222_223_R226_227_R230_231_R234_235_R238_239_R224_225_R228_229_R232_233_R236_237_R240_241_R203_204_R207_208_R211_212_R215_216_R219_220_R201_202_R205_206_R209_210_R213_214_R217_218",
      range: "R222-223/R226-227/R230-231/R234-235/R238-239/R224-225/R228-229/R232-233/R236-237/R240-241/R203-204/R207-208/R211-212/R215-216/R219-220/R201-202/R205-206/R209-210/R213-214/R217-218",
      name: "教室",
      en: "Classroom",
      cat: "classroom",
      ids: [
        "R222-223",
        "R226-227",
        "R230-231",
        "R234-235",
        "R238-239",
        "R224-225",
        "R228-229",
        "R232-233",
        "R236-237",
        "R240-241",
        "R203-204",
        "R207-208",
        "R211-212",
        "R215-216",
        "R219-220",
        "R201-202",
        "R205-206",
        "R209-210",
        "R213-214",
        "R217-218"
      ]
    },
    {
      key: "GR242",
      range: "R242",
      name: "教师办公室",
      en: "Teachers' Office",
      cat: "office",
      ids: [
        "R242"
      ]
    },
    {
      key: "GR243",
      range: "R243",
      name: "音乐剧社",
      en: "\"All that Musical\" (Musical Association)",
      cat: "meeting",
      ids: [
        "R243"
      ]
    },
    {
      key: "GR244",
      range: "R244",
      name: "畅书吧",
      en: "Book Cafe",
      cat: "meeting",
      ids: [
        "R244"
      ]
    },
    {
      key: "GR245_R246",
      range: "R245/R246",
      name: "语言实验室",
      en: "Phonetics Laboratory",
      cat: "lab",
      ids: [
        "R245",
        "R246"
      ]
    },
    {
      key: "GR247",
      range: "R247",
      name: "语言认知实验室",
      en: "Language Cognitive Laboratory",
      cat: "lab",
      ids: [
        "R247"
      ]
    },
    {
      key: "GR248",
      range: "R248",
      name: "心理语言学实验室",
      en: "Psycholinguistics Laboratory",
      cat: "lab",
      ids: [
        "R248"
      ]
    },
    {
      key: "GR249_250",
      range: "R249-250",
      name: "神经语言学实验室",
      en: "Neurolinguistic Laboratory",
      cat: "lab",
      ids: [
        "R249-250"
      ]
    },
    {
      key: "GR251_R263",
      range: "R251/R263",
      name: "研讨室/资料室",
      en: "Seminar Room / Archive Room",
      cat: "meeting",
      ids: [
        "R251",
        "R263"
      ]
    },
    {
      key: "GR252_R253_R254_R255_R256_R257_R258_R259_R260_R261",
      range: "R252/R253/R254/R255/R256/R257/R258/R259/R260/R261",
      name: "教授办公室",
      en: "Professors' Office",
      cat: "office",
      ids: [
        "R252",
        "R253",
        "R254",
        "R255",
        "R256",
        "R257",
        "R258",
        "R259",
        "R260",
        "R261"
      ]
    }
  ],
  "3F": [
    {
      key: "GR272_R270_271_R268_269_R266_267_R264_265_R323_324_R327_328_R331_332_R335_336_R339_340_R341_342_R325_326_R329_330_R333_334_R337_338_R303_304_R307_308_R311_312_R315_316_R319_320_R321_322",
      range: "R272/R270-271/R268-269/R266-267/R264-265/R323-324/R327-328/R331-332/R335-336/R339-340/R341-342/R325-326/R329-330/R333-334/R337-338/R303-304/R307-308/R311-312/R315-316/R319-320/R321-322",
      name: "公共教室",
      en: "Public Classroom",
      cat: "classroom",
      ids: [
        "R272",
        "R270-271",
        "R268-269",
        "R266-267",
        "R264-265",
        "R323-324",
        "R327-328",
        "R331-332",
        "R335-336",
        "R339-340",
        "R341-342",
        "R325-326",
        "R329-330",
        "R333-334",
        "R337-338",
        "R303-304",
        "R307-308",
        "R311-312",
        "R315-316",
        "R319-320",
        "R321-322"
      ]
    },
    {
      key: "GR263_R348_R349",
      range: "R263/R348/R349",
      name: "资料室",
      en: "Archive Room",
      cat: "archive",
      ids: [
        "R263",
        "R348",
        "R349"
      ]
    },
    {
      key: "GR343",
      range: "R343",
      name: "英华人文艺术中心",
      en: "Center for Liberal Arts",
      cat: "meeting",
      ids: [
        "R343"
      ]
    },
    {
      key: "GR345",
      range: "R345",
      name: "学生会办公室",
      en: "Student Union",
      cat: "meeting",
      ids: [
        "R345"
      ]
    },
    {
      key: "GR346",
      range: "R346",
      name: "院团委办公室",
      en: "The Communist Youth League Committee",
      cat: "office",
      ids: [
        "R346"
      ]
    },
    {
      key: "GR347",
      range: "R347",
      name: "院团委学生会资料室",
      en: "Archive Room (Student Union / The CYL Committee)",
      cat: "archive",
      ids: [
        "R347"
      ]
    },
    {
      key: "GR350",
      range: "R350",
      name: "资料室-跨文化研究",
      en: "Reference Room (Cross-culture Studies)",
      cat: "archive",
      ids: [
        "R350"
      ]
    },
    {
      key: "GR344",
      range: "R344",
      name: "教师办公室",
      en: "Teachers' Office",
      cat: "office",
      ids: [
        "R344"
      ]
    },
    {
      key: "GR352_R351_R354_R353_R356_R355_R358_R357_R360_R359",
      range: "R352/R351/R354/R353/R356/R355/R358/R357/R360/R359",
      name: "教授办公室",
      en: "Professors' Office",
      cat: "office",
      ids: [
        "R352",
        "R351",
        "R354",
        "R353",
        "R356",
        "R355",
        "R358",
        "R357",
        "R360",
        "R359"
      ]
    },
    {
      key: "GR301_302_R305_306_R309_310_R313_314_R317_318",
      range: "R301-302/R305-306/R309-310/R313-314/R317-318",
      name: "教室",
      en: "Classroom",
      cat: "classroom",
      ids: [
        "R301-302",
        "R305-306",
        "R309-310",
        "R313-314",
        "R317-318"
      ]
    },
    {
      key: "GR362_R361",
      range: "R362/R361",
      name: "会议室",
      en: "Conference Room",
      cat: "meeting",
      ids: [
        "R362",
        "R361"
      ]
    }
  ],
  "4F": [
    {
      key: "GR367_R364_R363_R413_414_R415_416_R426",
      range: "R367/R364/R363/R413-414/R415-416/R426",
      name: "资料室",
      en: "Archive Room",
      cat: "archive",
      ids: [
        "R367",
        "R364",
        "R363",
        "R413-414",
        "R415-416",
        "R426"
      ]
    },
    {
      key: "GR365_366",
      range: "R365-366",
      name: "公共教室",
      en: "Public Classroom",
      cat: "classroom",
      ids: [
        "R365-366"
      ]
    },
    {
      key: "GR417_418",
      range: "R417-418",
      name: "党员之家",
      en: "Party Members' Club",
      cat: "meeting",
      ids: [
        "R417-418"
      ]
    },
    {
      key: "GR419_420",
      range: "R419-420",
      name: "演讲社",
      en: "\"ENlightenment\"",
      cat: "meeting",
      ids: [
        "R419-420"
      ]
    },
    {
      key: "GR421_422_R425_R431_R438",
      range: "R421-422/R425/R431/R438",
      name: "学院教研室",
      en: "Curriculum Section",
      cat: "office",
      ids: [
        "R421-422",
        "R425",
        "R431",
        "R438"
      ]
    },
    {
      key: "GR427_R428",
      range: "R427/R428",
      name: "教秘办公室",
      en: "Teaching Secretary's Office",
      cat: "office",
      ids: [
        "R427",
        "R428"
      ]
    },
    {
      key: "GR423_R424",
      range: "R423/R424",
      name: "教工活动室",
      en: "Faculty Club",
      cat: "meeting",
      ids: [
        "R423",
        "R424"
      ]
    },
    {
      key: "GR429",
      range: "R429",
      name: "试卷装订室",
      en: "Binding Room",
      cat: "service",
      ids: [
        "R429"
      ]
    },
    {
      key: "GR430",
      range: "R430",
      name: "办公室",
      en: "Office",
      cat: "office",
      ids: [
        "R430"
      ]
    },
    {
      key: "GR432",
      range: "R432",
      name: "副院长办公室",
      en: "Deputy Dean's Office",
      cat: "office",
      ids: [
        "R432"
      ]
    },
    {
      key: "GR433",
      range: "R433",
      name: "妇女小家",
      en: "Female Faculty Club",
      cat: "meeting",
      ids: [
        "R433"
      ]
    },
    {
      key: "GR434_R435",
      range: "R434/R435",
      name: "学生谈心室",
      en: "Conversation Room",
      cat: "meeting",
      ids: [
        "R434",
        "R435"
      ]
    },
    {
      key: "GR436",
      range: "R436",
      name: "副书记办公室",
      en: "Deputy Party Secretary's Office",
      cat: "office",
      ids: [
        "R436"
      ]
    },
    {
      key: "GR437",
      range: "R437",
      name: "副院长（系主任）办公室",
      en: "Faculty / Departmental Heads' Office",
      cat: "office",
      ids: [
        "R437"
      ]
    },
    {
      key: "GR439",
      range: "R439",
      name: "书记办公室",
      en: "Party Secretary's Office",
      cat: "office",
      ids: [
        "R439"
      ]
    },
    {
      key: "GR440",
      range: "R440",
      name: "院长办公室",
      en: "Dean's Office",
      cat: "office",
      ids: [
        "R440"
      ]
    },
    {
      key: "GR441_R402",
      range: "R441/R402",
      name: "辅导员办公室",
      en: "Student Counselors' Office",
      cat: "office",
      ids: [
        "R441",
        "R402"
      ]
    },
    {
      key: "GR412",
      range: "R412",
      name: "学院行政办公室",
      en: "General Office of the School",
      cat: "office",
      ids: [
        "R412"
      ]
    },
    {
      key: "GR410",
      range: "R410",
      name: "教工之家",
      en: "Faculty Room",
      cat: "meeting",
      ids: [
        "R410"
      ]
    },
    {
      key: "GR408_R406_R404",
      range: "R408/R406/R404",
      name: "教研室",
      en: "Curriculum Section",
      cat: "office",
      ids: [
        "R408",
        "R406",
        "R404"
      ]
    },
    {
      key: "GR442_443",
      range: "R442-443",
      name: "活动室",
      en: "Activity Room",
      cat: "meeting",
      ids: [
        "R442-443"
      ]
    }
  ]
};
const VERTICAL_LINKS = [
  {
    a: "1F:W4",
    b: "2F:W4",
    cost: 28,
    name: "西梯·北",
    kind: "stairs"
  },
  {
    a: "1F:W1",
    b: "2F:W1",
    cost: 28,
    name: "西梯·南",
    kind: "stairs"
  },
  {
    a: "1F:NC0",
    b: "2F:NC0",
    cost: 28,
    name: "北内梯",
    kind: "stairs"
  },
  {
    a: "1F:NCE3",
    b: "2F:NCE3",
    cost: 28,
    name: "北梯",
    kind: "stairs"
  },
  {
    a: "1F:NEJ",
    b: "2F:NEJ",
    cost: 28,
    name: "图右上梯",
    kind: "stairs"
  },
  {
    a: "1F:E1",
    b: "2F:E1",
    cost: 28,
    name: "东梯·北",
    kind: "stairs"
  },
  {
    a: "1F:SEJ",
    b: "2F:SEJ",
    cost: 28,
    name: "图右下梯",
    kind: "stairs"
  },
  {
    a: "1F:SC0",
    b: "2F:SC0",
    cost: 28,
    name: "南梯",
    kind: "stairs"
  },
  {
    a: "2F:W4",
    b: "3F:W4",
    cost: 28,
    name: "西梯·北",
    kind: "stairs"
  },
  {
    a: "2F:W1",
    b: "3F:W1",
    cost: 28,
    name: "西梯·南",
    kind: "stairs"
  },
  {
    a: "2F:NC0",
    b: "3F:NC0",
    cost: 28,
    name: "北内梯",
    kind: "stairs"
  },
  {
    a: "2F:NCE3",
    b: "3F:NCE3",
    cost: 28,
    name: "北梯",
    kind: "stairs"
  },
  {
    a: "2F:NEJ",
    b: "3F:NEJ",
    cost: 28,
    name: "图右上梯",
    kind: "stairs"
  },
  {
    a: "2F:E1",
    b: "3F:E1",
    cost: 28,
    name: "东梯·北",
    kind: "stairs"
  },
  {
    a: "2F:SEJ",
    b: "3F:SEJ",
    cost: 28,
    name: "图右下梯",
    kind: "stairs"
  },
  {
    a: "2F:SC0",
    b: "3F:SC0",
    cost: 28,
    name: "南梯",
    kind: "stairs"
  },
  {
    a: "3F:W4",
    b: "4F:W4",
    cost: 28,
    name: "西梯·北",
    kind: "stairs"
  },
  {
    a: "3F:W1",
    b: "4F:W3",
    cost: 28,
    name: "西梯·南",
    kind: "stairs"
  },
  {
    a: "3F:NC0",
    b: "4F:NC0",
    cost: 28,
    name: "北内梯",
    kind: "stairs"
  },
  {
    a: "3F:NCE3",
    b: "4F:NCE3",
    cost: 28,
    name: "北梯",
    kind: "stairs"
  },
  {
    a: "3F:NEJ",
    b: "4F:E1",
    cost: 28,
    name: "图右上梯",
    kind: "stairs"
  },
  {
    a: "3F:E1",
    b: "4F:E2",
    cost: 28,
    name: "东梯·北",
    kind: "stairs"
  },
  {
    a: "3F:SEJ",
    b: "4F:SEJ",
    cost: 28,
    name: "图右下梯",
    kind: "stairs"
  },
  {
    a: "3F:SC0",
    b: "4F:SC0",
    cost: 28,
    name: "南梯",
    kind: "stairs"
  }
];

const CORRIDOR_HALF_WIDTH = 1.8;
const CALIBRATION = null;
const DEFAULT_POS = {
  x: 24,
  y: 40.6,
  floor: "1F",
  label: "图下侧门（主入口）"
};

module.exports = {
  BUILDING, CAT_META, CAT_ORDER, POI_META, FLOOR_META, FLOORS, FLOOR_LIST,
  ROOM_GROUPS, VERTICAL_LINKS, CORRIDOR_HALF_WIDTH, CALIBRATION, DEFAULT_POS
};

  });

  define("data/buildings/liujiao.js", function (module, exports, require) {
/**
 * 上海外国语大学 第六教学楼 1F-2F 楼层数据
 * ---------------------------------------------------------------
 * 依据楼内导视总索引牌与 1F/2F 平面图照片录入（2026-12-06）。
 * 房间号、中文名、英文名逐条核对总索引牌；房间在图中的相对位置
 * 依据平面照片重绘。平面几何为导航示意，不是测绘成果。
 *
 * 布局：方形回字楼，中央中庭；走廊环中庭一圈。
 * 重要：四张照片中没有任何指北针 / N/E/S/W / 东西南北汉字 / 室外参照物，
 * 无法判断真实地理朝向。因此以下一律使用“图面相对位置”（照片校正后的
 * 上/下/左/右），不代表真实的东西南北。
 * 1F 图上排自左向右：111/112、113/114、115/116、117/118（教工之家）；
 *    图右侧 119/120（公共教室）；
 *    图下排自左向右：109/110、107/108、105/106、103/104、101/102。
 * 2F 图上排自左向右：210、211/212、213/214、215/216；
 *    图右侧自上而下：217、218、219、202；
 *    图下排自左向右：209、208、207、206、205、204、203。
 * 1F 导视牌红星（您的位置）位于图左侧走廊，作为默认“我的位置”。
 * 原图未标出任何门/出入口图标；原“西门/南门”为臆造，已移除。
 */

const BUILDING = {
  name: "上海外国语大学 第六教学楼",
  short: "上外六教",
  en: "SISU Teaching Building VI",
  note: "依据楼内导视总索引牌与 1F/2F 平面照片重绘 · 导航示意，非测绘平面图"
};

const CAT_META = {
  classroom: {
    label: "教室", en: "Classroom", short: "教室",
    fill: "#C7D6EA", stroke: "#8FA9CC", ink: "#2C4A6B"
  },
  lab: {
    label: "实验 / 实践", en: "Lab / Studio", short: "实验",
    fill: "#C4E3DA", stroke: "#6FA898", ink: "#24584C"
  },
  office: {
    label: "办公室", en: "Office", short: "办公",
    fill: "#CDE9C6", stroke: "#7FBF7B", ink: "#2F5A2B"
  },
  meeting: {
    label: "会议 / 研讨", en: "Meeting", short: "会议",
    fill: "#F7DCB4", stroke: "#D9A93E", ink: "#6B4A0B"
  },
  archive: {
    label: "资料 / 档案", en: "Archive", short: "资料",
    fill: "#E3D3E8", stroke: "#A97FB8", ink: "#4F2D5C"
  },
  service: {
    label: "交通 / 服务", en: "Circulation", short: "服务",
    fill: "#E4E5E7", stroke: "#B5B9BF", ink: "#3D444C"
  }
};
const CAT_ORDER = ["classroom", "lab", "office", "meeting", "archive", "service"];

const POI_META = {
  toilet: { label: "卫生间", en: "Restroom", short: "WC", fill: "#8A97A5" },
  stairs: { label: "楼梯", en: "Stairs", short: "ST", fill: "#F2C94C" },
  entrance: { label: "出入口", en: "Entrance", short: "IN", fill: "#EA4335" },
  boiler: { label: "开水间", en: "Boiler Room", short: "开水", fill: "#7A9E9F" },
  tea: { label: "茶水间", en: "Break Room", short: "茶", fill: "#B58A5E" },
  cafe: { label: "咖啡吧", en: "Cafe", short: "咖", fill: "#A9744F" },
  garden: { label: "中庭花园", en: "Garden", short: "园", fill: "#5FA88A" }
};

/* ---------------- 回字形走廊骨架（1F / 2F 共用） ---------------- */
function ringNodes() {
  return {
    NW: [13, 8], N1: [21, 8], N2: [29, 8], N3: [37, 8],
    N4: [45, 8], N5: [53, 8], NE: [63, 8],
    E1: [64, 15], E2: [64, 22], E3: [64, 29], SE: [64, 36],
    S1: [55, 36], S2: [47, 36], S3: [39, 36],
    S4: [31, 36], S5: [23, 36], SW: [15, 36],
    W1: [15, 29], W2: [15, 22], W3: [15, 15]
  };
}
const RING_CHAINS = [
  ["NW", "N1", "N2", "N3", "N4", "N5", "NE"],
  ["NE", "E1", "E2", "E3", "SE"],
  ["SE", "S1", "S2", "S3", "S4", "S5", "SW"],
  ["SW", "W1", "W2", "W3", "NW"]
];

const FLOOR_META = {
  "1F": {
    name: "一层", en: "1st Floor",
    sub: "公共教室 · 研究生实训室 · 教工之家",
    frame: { x1: 0, y1: 0, x2: 74, y2: 46 },
    outline: null,
    corridorLabels: [
      { x: 39, y: 8 }, { x: 64, y: 22, rotate: 90 },
      { x: 39, y: 36 }, { x: 15, y: 22, rotate: 90 }
    ]
  },
  "2F": {
    name: "二层", en: "2nd Floor",
    sub: "俄语中心 · 学院办公 · 各语种教研室",
    frame: { x1: 0, y1: 0, x2: 74, y2: 46 },
    outline: null,
    corridorLabels: [
      { x: 39, y: 8 }, { x: 64, y: 22, rotate: 90 },
      { x: 39, y: 36 }, { x: 15, y: 22, rotate: 90 }
    ]
  }
};

/* ---------------- 1F ---------------- */
const F1 = {
  id: "1F",
  nodes: ringNodes(),
  chains: RING_CHAINS.map(c => c.slice()),
  courtyard: { x1: 19, y1: 14, x2: 57, y2: 31, label: "中 庭" },
  voids: [],
  rooms: [
    // 图上排（自左向右）
    { id: "R111/112", name: "教室", node: "NW", cx: 13, cy: 3.2, w: 9, h: 4.5, cat: "classroom" },
    { id: "R113/114", name: "教室", node: "N1", cx: 25, cy: 3.2, w: 9, h: 4.5, cat: "classroom" },
    { id: "R115/116", name: "教室", node: "N3", cx: 37, cy: 3.2, w: 9, h: 4.5, cat: "classroom" },
    { id: "R117/118", name: "教工之家", node: "N4", cx: 49, cy: 3.2, w: 9, h: 4.5, cat: "meeting" },
    // 图右侧（中庭右侧大房间）
    { id: "R119/120", name: "公共教室", node: "E2", cx: 69.5, cy: 22, w: 8, h: 9, cat: "classroom" },
    // 图下排（自左向右）
    { id: "R109/110", name: "教室", node: "SW", cx: 17, cy: 42, w: 9, h: 5, cat: "classroom" },
    { id: "R107/108", name: "教室", node: "S5", cx: 28, cy: 42, w: 9, h: 5, cat: "classroom" },
    { id: "R105/106", name: "教室", node: "S3", cx: 39, cy: 42, w: 9, h: 5, cat: "classroom" },
    { id: "R103/104", name: "教室", node: "S1", cx: 50, cy: 42, w: 9, h: 5, cat: "classroom" },
    // 图右下角
    { id: "R101/102", name: "研究生实训室", node: "SE", cx: 61, cy: 42, w: 8, h: 5, cat: "lab" }
  ],
  pois: [
    { id: "stairs-nw", name: "楼梯（图左上）", kind: "stairs", node: "NW", cx: 10, cy: 11.5 },
    { id: "toilet-nw", name: "卫生间（图左上）", kind: "toilet", node: "NW", cx: 7.5, cy: 10.5 },
    { id: "boiler-nw", name: "开水间（图上侧）", kind: "boiler", node: "N1", cx: 20, cy: 10.5 },
    { id: "stairs-ne", name: "楼梯（图右上）", kind: "stairs", node: "NE", cx: 64, cy: 11 },
    { id: "toilet-ne", name: "卫生间（图右上）", kind: "toilet", node: "NE", cx: 59, cy: 10.5 },
    { id: "stairs-e", name: "楼梯（图右侧）", kind: "stairs", node: "E1", cx: 64, cy: 14 },
    { id: "stairs-w", name: "楼梯（图左侧）", kind: "stairs", node: "W2", cx: 18, cy: 22 },
    { id: "toilet-w", name: "卫生间（图左侧）", kind: "toilet", node: "W3", cx: 11, cy: 17 },
    { id: "stairs-sw", name: "楼梯（图左下）", kind: "stairs", node: "SW", cx: 12, cy: 33.5 },
    { id: "toilet-sw", name: "卫生间（图下侧）", kind: "toilet", node: "S5", cx: 20, cy: 33.5 },
    { id: "entrance-w", name: "出入口示意（图左侧）", kind: "entrance", node: "W2", cx: 11, cy: 22, en: "Entrance (left on plan, indicative)" },
    { id: "entrance-s", name: "出入口示意（图下侧）", kind: "entrance", node: "S3", cx: 39, cy: 38.5, en: "Entrance (bottom on plan, indicative)" }
  ]
};

/* ---------------- 2F ---------------- */
const F2 = {
  id: "2F",
  nodes: ringNodes(),
  chains: RING_CHAINS.map(c => c.slice()),
  courtyard: { x1: 19, y1: 14, x2: 57, y2: 31, label: "中 庭" },
  voids: [],
  rooms: [
    // 图上排（自左向右）
    { id: "R210", name: "会议室/党群服务中心", node: "NW", cx: 13, cy: 3.2, w: 7, h: 4.5, cat: "meeting" },
    { id: "R211/212", name: "中东欧系教研室", node: "N1", cx: 24, cy: 3.2, w: 8, h: 4.5, cat: "office" },
    { id: "R213/214", name: "俄语低年级教研室", node: "N3", cx: 36, cy: 3.2, w: 8, h: 4.5, cat: "office" },
    { id: "R215/216", name: "俄语高年级教研室", node: "N4", cx: 48, cy: 3.2, w: 8, h: 4.5, cat: "office" },
    // 图右侧竖排（自上而下）
    { id: "R217", name: "通识教育教研室", node: "E1", cx: 69.5, cy: 14, w: 8, h: 4.5, cat: "office" },
    { id: "R218", name: "中亚语系教研室", node: "E2", cx: 69.5, cy: 22, w: 8, h: 4.5, cat: "office" },
    { id: "R219", name: "副院长办公室", node: "E3", cx: 69.5, cy: 30, w: 8, h: 4.5, cat: "office" },
    // 图下排（自左向右）
    { id: "R209", name: "中东欧系教研室", node: "SW", cx: 16, cy: 42, w: 6, h: 5, cat: "office" },
    { id: "R208", name: "俄罗斯研究中心", node: "S5", cx: 23, cy: 42, w: 6, h: 5, cat: "office" },
    { id: "R207", name: "教学秘书办公室", node: "S4", cx: 30, cy: 42, w: 6, h: 5, cat: "office" },
    { id: "R206", name: "院长办公室", node: "S3", cx: 37, cy: 42, w: 6, h: 5, cat: "office" },
    { id: "R205", name: "学生工作办公室", node: "S2", cx: 44, cy: 42, w: 6, h: 5, cat: "office" },
    { id: "R204", name: "党总支书记办公室", node: "S1", cx: 51, cy: 42, w: 6, h: 5, cat: "office" },
    { id: "R203", name: "副院长办公室", node: "SE", cx: 58, cy: 42, w: 6, h: 5, cat: "office" },
    // 图右下角
    { id: "R202", name: "俄语中心", node: "SE", cx: 68, cy: 40, w: 9, h: 6, cat: "office" }
  ],
  pois: [
    { id: "stairs-nw", name: "楼梯（图左上）", kind: "stairs", node: "NW", cx: 10, cy: 11.5 },
    { id: "toilet-nw", name: "卫生间（图左上）", kind: "toilet", node: "NW", cx: 7.5, cy: 10.5 },
    { id: "boiler-nw", name: "开水间（图上侧）", kind: "boiler", node: "N1", cx: 20, cy: 10.5 },
    { id: "stairs-ne", name: "楼梯（图右上）", kind: "stairs", node: "NE", cx: 64, cy: 11 },
    { id: "toilet-ne", name: "卫生间（图右上）", kind: "toilet", node: "NE", cx: 59, cy: 10.5 },
    { id: "stairs-e", name: "楼梯（图右侧）", kind: "stairs", node: "E1", cx: 64, cy: 14 },
    { id: "stairs-w", name: "楼梯（图左侧）", kind: "stairs", node: "W2", cx: 18, cy: 22 },
    { id: "toilet-w", name: "卫生间（图左侧）", kind: "toilet", node: "W3", cx: 11, cy: 17 },
    { id: "stairs-sw", name: "楼梯（图左下）", kind: "stairs", node: "SW", cx: 12, cy: 33.5 },
    { id: "toilet-sw", name: "卫生间（图下侧）", kind: "toilet", node: "S5", cx: 20, cy: 33.5 },
    { id: "entrance-w", name: "出入口示意（图左侧）", kind: "entrance", node: "W2", cx: 11, cy: 22, en: "Entrance (left on plan, indicative)" }
  ]
};

/* ---------------- 房间索引分组（逐条对应导视总索引牌） ---------------- */
const ROOM_GROUPS = {
  "1F": [
    { key: "G-lab-101", range: "101/102", name: "研究生实训室", en: "SFS Workshop", cat: "lab", ids: ["R101/102"] },
    { key: "G-class-103", range: "103/104–115/116", name: "教室", en: "Classroom", cat: "classroom",
      ids: ["R103/104", "R105/106", "R107/108", "R109/110", "R111/112", "R113/114", "R115/116"] },
    { key: "G-meet-117", range: "117/118", name: "教工之家", en: "Faculty Club", cat: "meeting", ids: ["R117/118"] },
    { key: "G-class-119", range: "119/120", name: "公共教室", en: "Classroom", cat: "classroom", ids: ["R119/120"] }
  ],
  "2F": [
    { key: "G-office-202", range: "202", name: "俄语中心", en: "Russian Center", cat: "office", ids: ["R202"] },
    { key: "G-office-203", range: "203 / 219", name: "副院长办公室", en: "Vice Dean's Office", cat: "office", ids: ["R203", "R219"] },
    { key: "G-office-204", range: "204", name: "党总支书记办公室", en: "Office of the CPC Branch Secretary", cat: "office", ids: ["R204"] },
    { key: "G-office-205", range: "205", name: "学生工作办公室", en: "Office of Student Affairs", cat: "office", ids: ["R205"] },
    { key: "G-office-206", range: "206", name: "院长办公室", en: "Dean's Office", cat: "office", ids: ["R206"] },
    { key: "G-office-207", range: "207", name: "教学秘书办公室", en: "Office of Teaching Affairs", cat: "office", ids: ["R207"] },
    { key: "G-office-208", range: "208", name: "俄罗斯研究中心", en: "Center for Russian Studies", cat: "office", ids: ["R208"] },
    { key: "G-office-209", range: "209 / 211/212", name: "中东欧系教研室", en: "Department of Central and Eastern European Languages", cat: "office", ids: ["R209", "R211/212"] },
    { key: "G-meet-210", range: "210", name: "会议室/党群服务中心", en: "Conference Room / CPC Community Hub", cat: "meeting", ids: ["R210"] },
    { key: "G-office-213", range: "213/214", name: "俄语低年级教研室", en: "Russian Language Teaching Section for Junior Students", cat: "office", ids: ["R213/214"] },
    { key: "G-office-215", range: "215/216", name: "俄语高年级教研室", en: "Russian Language Teaching Section for Senior Students", cat: "office", ids: ["R215/216"] },
    { key: "G-office-217", range: "217", name: "通识教育教研室", en: "General Education Teaching Section", cat: "office", ids: ["R217"] },
    { key: "G-office-218", range: "218", name: "中亚语系教研室", en: "Department of Central Asian Studies", cat: "office", ids: ["R218"] }
  ]
};

/* ---------------- 跨楼层楼梯连接 ---------------- */
const VERTICAL_LINKS = [
  { a: "1F:NW", b: "2F:NW", cost: 8, name: "楼梯（图左上）", kind: "stairs" },
  { a: "1F:NE", b: "2F:NE", cost: 8, name: "楼梯（图右上）", kind: "stairs" },
  { a: "1F:W2", b: "2F:W2", cost: 8, name: "楼梯（图左侧）", kind: "stairs" },
  { a: "1F:SW", b: "2F:SW", cost: 8, name: "楼梯（图左下）", kind: "stairs" },
  { a: "1F:E2", b: "2F:E2", cost: 8, name: "楼梯（图右侧）", kind: "stairs" }
];

const FLOORS = { "1F": F1, "2F": F2 };
const FLOOR_LIST = ["1F", "2F"];

const CORRIDOR_HALF_WIDTH = 1.8;
const CALIBRATION = null;
// 1F 导视牌照片中的红色水滴（您的位置）位于图左侧走廊
const DEFAULT_POS = { x: 15, y: 25, floor: "1F", label: "图左侧走廊（导视牌位置）" };

/* ---------------- 把分组信息回填到房间与设施 ---------------- */
const FLOOR_NAME = { "1F": "一层", "2F": "二层" };
const FLOOR_EN = { "1F": "1st Floor", "2F": "2nd Floor" };

FLOOR_LIST.forEach(f => {
  const meta = FLOOR_META[f];
  const floor = FLOORS[f];
  floor.name = meta.name;
  floor.en = meta.en;
  floor.sub = meta.sub;
  floor.frame = meta.frame;
  floor.outline = meta.outline;
  floor.corridorLabels = meta.corridorLabels;

  const lookup = {};
  ROOM_GROUPS[f].forEach(g => {
    g.ids.forEach(id => {
      if (lookup[id]) console.warn(`[liujiao] ${f} 房间 ${id} 重复分组`);
      lookup[id] = g;
    });
  });
  floor.rooms.forEach(r => {
    r.name = r.name || CAT_META[r.cat].label;
    const g = lookup[r.id];
    if (!g) {
      console.warn(`[liujiao] ${f} 房间 ${r.id} 未出现在索引分组中`);
      r.group = r.name;
      r.en = CAT_META[r.cat].en;
      r.range = r.id;
      return;
    }
    r.cat = g.cat;
    r.group = g.name;
    r.en = g.en;
    r.range = g.range;
  });
  floor.pois.forEach(p => {
    const m = POI_META[p.kind] || POI_META.toilet;
    p.label = p.name || m.label;
    p.en = p.en || m.en;
  });
});

module.exports = {
  BUILDING, CAT_META, CAT_ORDER, POI_META, FLOOR_META, FLOORS, FLOOR_LIST,
  ROOM_GROUPS, VERTICAL_LINKS, CORRIDOR_HALF_WIDTH, CALIBRATION, DEFAULT_POS
};

  });

  define("data/buildings/qijiao.js", function (module, exports, require) {
/**
 * 上海外国语大学 第七教学楼 1F-2F 楼层数据
 * ---------------------------------------------------------------
 * 依据楼内 1F/2F 导视总索引牌与两张平面图照片录入（2026-12-06）。
 * 房间号、中文名、英文名逐条核对总索引牌；房间在图中的相对位置
 * 依据平面照片重绘。平面几何为导航示意，不是测绘成果。
 *
 * 重要：两张照片中没有任何指北针 / N/E/S/W / 东西南北汉字 / 室外参照物，
 * 无法判断真实地理朝向。因此以下一律使用“图面相对位置”（照片校正后的
 * 上/下/左/右），不代表真实的东西南北。
 *
 * 布局：回字形楼，中央中庭；走廊环中庭一圈。
 * 1F 图上排自左向右：109、110、111/112、113、114、115/116；
 *    图右侧自上而下：117、118、119、120、101；
 *    图下排自左向右：107、106、105、104、103、102；
 *    图左上独立块 121/122（公共教室），图左侧独立块 108（泰语角）。
 * 2F 图上排自左向右：214/215、216/217、218/219、220/221、222、223；
 *    图右侧自上而下：224、225、226/227、228、229、230；
 *    图下排自左向右：209、208、207、204、203、202、201；
 *    图左侧自上而下：213、212、210/211；中庭下沿内凹小间 206、205。
 * 1F 图上有 3 个红色三角（出入口）和 1 个红色水滴（您的位置，靠近 107）；
 * 2F 图上没有出入口标记，不臆造门。
 */

const BUILDING = {
  name: "上海外国语大学 第七教学楼",
  short: "上外七教",
  en: "SISU Teaching Building VII",
  note: "依据楼内导视总索引牌与 1F/2F 平面照片重绘 · 导航示意，非测绘平面图"
};

const CAT_META = {
  classroom: {
    label: "教室", en: "Classroom", short: "教室",
    fill: "#C7D6EA", stroke: "#8FA9CC", ink: "#2C4A6B"
  },
  lab: {
    label: "实验 / 实践", en: "Lab / Studio", short: "实验",
    fill: "#C4E3DA", stroke: "#6FA898", ink: "#24584C"
  },
  office: {
    label: "办公室", en: "Office", short: "办公",
    fill: "#CDE9C6", stroke: "#7FBF7B", ink: "#2F5A2B"
  },
  meeting: {
    label: "会议 / 研讨", en: "Meeting", short: "会议",
    fill: "#F7DCB4", stroke: "#D9A93E", ink: "#6B4A0B"
  },
  archive: {
    label: "资料 / 档案", en: "Archive", short: "资料",
    fill: "#E3D3E8", stroke: "#A97FB8", ink: "#4F2D5C"
  },
  service: {
    label: "交通 / 服务", en: "Circulation", short: "服务",
    fill: "#E4E5E7", stroke: "#B5B9BF", ink: "#3D444C"
  }
};
const CAT_ORDER = ["classroom", "lab", "office", "meeting", "archive", "service"];

const POI_META = {
  toilet: { label: "卫生间", en: "Restroom", short: "WC", fill: "#8A97A5" },
  stairs: { label: "楼梯", en: "Stairs", short: "ST", fill: "#F2C94C" },
  entrance: { label: "出入口", en: "Entrance", short: "IN", fill: "#EA4335" },
  boiler: { label: "开水间", en: "Boiler Room", short: "开水", fill: "#7A9E9F" },
  tea: { label: "茶水间", en: "Break Room", short: "茶", fill: "#B58A5E" },
  cafe: { label: "咖啡吧", en: "Cafe", short: "咖", fill: "#A9744F" },
  garden: { label: "中庭花园", en: "Garden", short: "园", fill: "#5FA88A" }
};

/* ---------------- 回字形走廊骨架（1F / 2F 共用主环） ---------------- */
function ringNodes() {
  return {
    NW: [14, 9], N1: [23, 9], N2: [32, 9], N3: [41, 9], N4: [50, 9], N5: [59, 9], NE: [68, 9],
    E1: [69, 14], E2: [69, 19], E3: [69, 24], E4: [69, 29], E5: [69, 34], SE: [68, 39],
    S1: [58, 39], S2: [49, 39], S3: [40, 39], S4: [31, 39], S5: [22, 39], SW: [14, 39],
    W1: [14, 32], W2: [14, 25], W3: [14, 16]
  };
}
const RING_CHAINS = [
  ["NW", "N1", "N2", "N3", "N4", "N5", "NE"],
  ["NE", "E1", "E2", "E3", "E4", "E5", "SE"],
  ["SE", "S1", "S2", "S3", "S4", "S5", "SW"],
  ["SW", "W1", "W2", "W3", "NW"]
];

const FLOOR_META = {
  "1F": {
    name: "一层", en: "1st Floor",
    sub: "文献中心 · 公共教室 · 各语种教研室",
    frame: { x1: 0, y1: 0, x2: 80, y2: 48 },
    outline: null,
    corridorLabels: [
      { x: 41, y: 9 }, { x: 69, y: 24, rotate: 90 },
      { x: 41, y: 39 }, { x: 14, y: 24, rotate: 90 }
    ]
  },
  "2F": {
    name: "二层", en: "2nd Floor",
    sub: "学院办公 · 阿拉伯语系 · 朝鲜语系 · 公共教室",
    frame: { x1: 0, y1: 0, x2: 80, y2: 48 },
    outline: null,
    corridorLabels: [
      { x: 41, y: 9 }, { x: 69, y: 24, rotate: 90 },
      { x: 41, y: 39 }, { x: 14, y: 24, rotate: 90 }
    ]
  }
};

/* ---------------- 1F ---------------- */
const F1_NODES = Object.assign(ringNodes(), { ANN: [5, 9], ANN2: [6, 32] });
const F1 = {
  id: "1F",
  nodes: F1_NODES,
  chains: RING_CHAINS.map(c => c.slice()).concat([["ANN", "NW"], ["ANN2", "W1"]]),
  courtyard: { x1: 20, y1: 15, x2: 62, y2: 34, label: "中 庭" },
  voids: [],
  rooms: [
    // 图左上独立块（公共教室）
    { id: "R121/122", name: "公共教室", node: "ANN", cx: 5.5, cy: 3.5, w: 10, h: 5.5, cat: "classroom" },
    // 图上排（自左向右）
    { id: "R109", name: "教室", node: "NW", cx: 14, cy: 3.2, w: 7, h: 5, cat: "classroom" },
    { id: "R110", name: "教室", node: "N1", cx: 23, cy: 3.2, w: 7, h: 5, cat: "classroom" },
    { id: "R111/112", name: "教室", node: "N2", cx: 32, cy: 3.2, w: 8, h: 5, cat: "classroom" },
    { id: "R113", name: "教室", node: "N3", cx: 41, cy: 3.2, w: 7, h: 5, cat: "classroom" },
    { id: "R114", name: "教室", node: "N4", cx: 50, cy: 3.2, w: 7, h: 5, cat: "classroom" },
    { id: "R115/116", name: "教室", node: "N5", cx: 59, cy: 3.2, w: 8, h: 5, cat: "classroom" },
    // 图右侧（自上而下）
    { id: "R117", name: "希伯来语教研室", node: "E1", cx: 74.5, cy: 14, w: 8, h: 4.5, cat: "office" },
    { id: "R118", name: "越南语教研室", node: "E2", cx: 74.5, cy: 19, w: 8, h: 4.5, cat: "office" },
    { id: "R119", name: "教师办公室", node: "E3", cx: 74.5, cy: 24, w: 8, h: 4.5, cat: "office" },
    { id: "R120", name: "斯瓦希里语教研室", node: "E4", cx: 74.5, cy: 29, w: 8, h: 4.5, cat: "office" },
    { id: "R101", name: "文献中心", node: "SE", cx: 75, cy: 41, w: 12, h: 7, cat: "archive" },
    // 图下排（自左向右）
    { id: "R107", name: "会议室", node: "SW", cx: 14, cy: 44, w: 8, h: 5, cat: "meeting" },
    { id: "R106", name: "土耳其语教研室", node: "S5", cx: 22, cy: 44, w: 7, h: 5, cat: "office" },
    { id: "R105", name: "印地语教研室", node: "S4", cx: 31, cy: 44, w: 7, h: 5, cat: "office" },
    { id: "R104", name: "泰语教研室", node: "S3", cx: 40, cy: 44, w: 7, h: 5, cat: "office" },
    { id: "R103", name: "印尼语教研室", node: "S2", cx: 49, cy: 44, w: 7, h: 5, cat: "office" },
    { id: "R102", name: "大楼管理员办公室", node: "S1", cx: 58, cy: 44, w: 8, h: 5, cat: "office" },
    // 图左侧独立块
    { id: "R108", name: "泰语角", node: "ANN2", cx: 4, cy: 32, w: 7, h: 5, cat: "service" }
  ],
  pois: [
    { id: "stairs-nw", name: "楼梯（图左上）", kind: "stairs", node: "ANN", cx: 8, cy: 10.5 },
    { id: "toilet-ne", name: "卫生间（图右上）", kind: "toilet", node: "N5", cx: 62, cy: 11.5 },
    { id: "toilet-ne2", name: "卫生间（图右上内侧）", kind: "toilet", node: "NE", cx: 66, cy: 11.5 },
    { id: "stairs-ne", name: "楼梯（图右上）", kind: "stairs", node: "NE", cx: 69, cy: 12 },
    { id: "boiler-ne", name: "开水间（图右上）", kind: "boiler", node: "E1", cx: 73, cy: 12 },
    { id: "boiler-s", name: "开水间（图下侧）", kind: "boiler", node: "S4", cx: 31, cy: 35 },
    { id: "toilet-se", name: "卫生间（图右下）", kind: "toilet", node: "S1", cx: 62, cy: 35 },
    { id: "toilet-se2", name: "卫生间（图右下内侧）", kind: "toilet", node: "E5", cx: 66, cy: 35 },
    { id: "stairs-se", name: "楼梯（图右下）", kind: "stairs", node: "E5", cx: 72, cy: 35 },
    { id: "stairs-sw", name: "楼梯（图左下）", kind: "stairs", node: "SW", cx: 11, cy: 44 },
    { id: "entrance-nw", name: "出入口示意（图左上连廊）", kind: "entrance", node: "ANN", cx: 7, cy: 14.5, en: "Entrance (upper-left on plan, indicative)" },
    { id: "entrance-w", name: "出入口示意（图左侧）", kind: "entrance", node: "ANN2", cx: 3, cy: 37, en: "Entrance (left on plan, indicative)" },
    { id: "entrance-e", name: "出入口示意（图右侧）", kind: "entrance", node: "SE", cx: 71, cy: 37, en: "Entrance (right on plan, indicative)" }
  ]
};

/* ---------------- 2F ---------------- */
const F2 = {
  id: "2F",
  nodes: ringNodes(),
  chains: RING_CHAINS.map(c => c.slice()),
  courtyard: { x1: 20, y1: 15, x2: 62, y2: 34, label: "中 庭" },
  voids: [],
  rooms: [
    // 图上排（自左向右）
    { id: "R214/215", name: "教室", node: "NW", cx: 14, cy: 3.2, w: 9, h: 5, cat: "classroom" },
    { id: "R216/217", name: "教室", node: "N1", cx: 23, cy: 3.2, w: 9, h: 5, cat: "classroom" },
    { id: "R218/219", name: "教室", node: "N2", cx: 32, cy: 3.2, w: 9, h: 5, cat: "classroom" },
    { id: "R220/221", name: "教室", node: "N3", cx: 41, cy: 3.2, w: 9, h: 5, cat: "classroom" },
    { id: "R222", name: "教室", node: "N4", cx: 50, cy: 3.2, w: 7, h: 5, cat: "classroom" },
    { id: "R223", name: "柬埔寨语教研室", node: "N5", cx: 59, cy: 3.2, w: 8, h: 5, cat: "office" },
    // 图右侧（自上而下）
    { id: "R224", name: "教室", node: "E1", cx: 74.5, cy: 14, w: 8, h: 4.5, cat: "classroom" },
    { id: "R225", name: "教室", node: "E2", cx: 74.5, cy: 19, w: 8, h: 4.5, cat: "classroom" },
    { id: "R226/227", name: "波斯语教研室", node: "E3", cx: 74.5, cy: 24, w: 9, h: 4.5, cat: "office" },
    { id: "R228", name: "教室", node: "E4", cx: 74.5, cy: 29, w: 8, h: 4.5, cat: "classroom" },
    { id: "R229", name: "教室", node: "E5", cx: 74.5, cy: 34, w: 8, h: 4.5, cat: "classroom" },
    { id: "R230", name: "教工之家 / 妇女小家", node: "SE", cx: 75, cy: 43, w: 12, h: 5, cat: "meeting" },
    // 图下排（自左向右）
    { id: "R209", name: "党务办公室", node: "SW", cx: 14, cy: 44, w: 7, h: 5, cat: "office" },
    { id: "R208", name: "辅导员办公室", node: "S5", cx: 22, cy: 44, w: 7, h: 5, cat: "office" },
    { id: "R207", name: "行政办公室", node: "S4", cx: 31, cy: 44, w: 7, h: 5, cat: "office" },
    { id: "R204", name: "副院长办公室", node: "S3", cx: 40, cy: 44, w: 8, h: 5, cat: "office" },
    { id: "R203", name: "院长办公室", node: "S2", cx: 49, cy: 44, w: 7, h: 5, cat: "office" },
    { id: "R202", name: "行政办公室", node: "S1", cx: 58, cy: 44, w: 7, h: 5, cat: "office" },
    { id: "R201", name: "教师办公室", node: "SE", cx: 65.5, cy: 44, w: 6, h: 5, cat: "office" },
    // 图左侧（自上而下）
    { id: "R213", name: "朝鲜语系", node: "W3", cx: 7, cy: 16, w: 7, h: 5, cat: "office" },
    { id: "R212", name: "阿拉伯语系", node: "W2", cx: 7, cy: 25, w: 7, h: 5, cat: "office" },
    { id: "R210/211", name: "教室", node: "W1", cx: 7, cy: 33, w: 8, h: 6, cat: "classroom" },
    // 中庭下沿内凹小间
    { id: "R206", name: "行政办公室", node: "S4", cx: 33, cy: 36.5, w: 6, h: 3, cat: "office" },
    { id: "R205", name: "谈话室", node: "S3", cx: 41, cy: 36.5, w: 6, h: 3, cat: "meeting" }
  ],
  pois: [
    { id: "stairs-nw", name: "楼梯（图左上）", kind: "stairs", node: "NW", cx: 10, cy: 12 },
    { id: "toilet-ne", name: "卫生间（图右上）", kind: "toilet", node: "N5", cx: 62, cy: 11.5 },
    { id: "toilet-ne2", name: "卫生间（图右上内侧）", kind: "toilet", node: "NE", cx: 66, cy: 11.5 },
    { id: "stairs-ne", name: "楼梯（图右上）", kind: "stairs", node: "NE", cx: 69, cy: 12 },
    { id: "boiler-ne", name: "开水间（图右上）", kind: "boiler", node: "E1", cx: 73, cy: 12 },
    { id: "toilet-se", name: "卫生间（图右下）", kind: "toilet", node: "S1", cx: 62, cy: 35 },
    { id: "toilet-se2", name: "卫生间（图右下内侧）", kind: "toilet", node: "E5", cx: 66, cy: 35 },
    { id: "stairs-se", name: "楼梯（图右下）", kind: "stairs", node: "E5", cx: 72, cy: 35 },
    { id: "stairs-sw", name: "楼梯（图左下）", kind: "stairs", node: "SW", cx: 11, cy: 44 }
  ]
};

/* ---------------- 房间索引分组（逐条对应导视总索引牌） ---------------- */
const ROOM_GROUPS = {
  "1F": [
    { key: "G-archive-101", range: "101", name: "文献中心", en: "SAAS Archives Centre", cat: "archive", ids: ["R101"] },
    { key: "G-office-102", range: "102", name: "大楼管理员办公室", en: "SAAS Property Management Services", cat: "office", ids: ["R102"] },
    { key: "G-office-103", range: "103", name: "印尼语教研室", en: "Department of Indonesian Studies", cat: "office", ids: ["R103"] },
    { key: "G-office-104", range: "104", name: "泰语教研室", en: "Department of Thai Studies", cat: "office", ids: ["R104"] },
    { key: "G-office-105", range: "105", name: "印地语教研室", en: "Department of Hindi Studies", cat: "office", ids: ["R105"] },
    { key: "G-office-106", range: "106", name: "土耳其语教研室", en: "Department of Turkish Studies", cat: "office", ids: ["R106"] },
    { key: "G-meet-107", range: "107", name: "会议室", en: "SAAS Meeting Room", cat: "meeting", ids: ["R107"] },
    { key: "G-service-108", range: "108", name: "泰语角", en: "Thai Corner", cat: "service", ids: ["R108"] },
    { key: "G-class-109", range: "109–116", name: "教室", en: "Classroom", cat: "classroom",
      ids: ["R109", "R110", "R111/112", "R113", "R114", "R115/116"] },
    { key: "G-office-117", range: "117", name: "希伯来语教研室", en: "Department of Hebrew Studies", cat: "office", ids: ["R117"] },
    { key: "G-office-118", range: "118", name: "越南语教研室", en: "Department of Vietnamese Studies", cat: "office", ids: ["R118"] },
    { key: "G-office-119", range: "119", name: "教师办公室", en: "Faculty Office", cat: "office", ids: ["R119"] },
    { key: "G-office-120", range: "120", name: "斯瓦希里语教研室", en: "Department of Swahili Studies", cat: "office", ids: ["R120"] },
    { key: "G-class-121", range: "121/122", name: "公共教室", en: "Classroom", cat: "classroom", ids: ["R121/122"] }
  ],
  "2F": [
    { key: "G-office-201", range: "201", name: "教师办公室", en: "Faculty Office", cat: "office", ids: ["R201"] },
    { key: "G-office-202", range: "202 / 206–207", name: "行政办公室", en: "SAAS Administrative Office", cat: "office", ids: ["R202", "R206", "R207"] },
    { key: "G-office-203", range: "203", name: "院长办公室", en: "Office of Dean", cat: "office", ids: ["R203"] },
    { key: "G-office-204", range: "204", name: "副院长办公室", en: "Office of Deputy Dean", cat: "office", ids: ["R204"] },
    { key: "G-meet-205", range: "205", name: "谈话室", en: "Conversation Room", cat: "meeting", ids: ["R205"] },
    { key: "G-office-208", range: "208", name: "辅导员办公室", en: "Office of Student Affairs", cat: "office", ids: ["R208"] },
    { key: "G-office-209", range: "209", name: "党务办公室", en: "CPC SAAS Committee", cat: "office", ids: ["R209"] },
    { key: "G-class-210", range: "210/211", name: "教室", en: "Classroom", cat: "classroom", ids: ["R210/211"] },
    { key: "G-office-212", range: "212", name: "阿拉伯语系", en: "Department of Arabic Studies", cat: "office", ids: ["R212"] },
    { key: "G-office-213", range: "213", name: "朝鲜语系", en: "Department of Korean Studies", cat: "office", ids: ["R213"] },
    { key: "G-class-214", range: "214–222", name: "教室", en: "Classroom", cat: "classroom",
      ids: ["R214/215", "R216/217", "R218/219", "R220/221", "R222"] },
    { key: "G-office-223", range: "223", name: "柬埔寨语教研室", en: "Department of Cambodian Studies", cat: "office", ids: ["R223"] },
    { key: "G-class-224", range: "224–225", name: "教室", en: "Classroom", cat: "classroom", ids: ["R224", "R225"] },
    { key: "G-office-226", range: "226/227", name: "波斯语教研室", en: "Department of Persian Studies", cat: "office", ids: ["R226/227"] },
    { key: "G-class-228", range: "228–229", name: "教室", en: "Classroom", cat: "classroom", ids: ["R228", "R229"] },
    { key: "G-meet-230", range: "230", name: "教工之家 / 妇女小家", en: "Faculty Club / Home for Returnee Faculty", cat: "meeting", ids: ["R230"] }
  ]
};

/* ---------------- 跨楼层楼梯连接 ---------------- */
const VERTICAL_LINKS = [
  { a: "1F:NW", b: "2F:NW", cost: 8, name: "楼梯（图左上）", kind: "stairs" },
  { a: "1F:NE", b: "2F:NE", cost: 8, name: "楼梯（图右上）", kind: "stairs" },
  { a: "1F:SE", b: "2F:SE", cost: 8, name: "楼梯（图右下）", kind: "stairs" },
  { a: "1F:SW", b: "2F:SW", cost: 8, name: "楼梯（图左下）", kind: "stairs" }
];

const FLOORS = { "1F": F1, "2F": F2 };
const FLOOR_LIST = ["1F", "2F"];

const CORRIDOR_HALF_WIDTH = 1.8;
const CALIBRATION = null;
// 1F 导视牌照片红色水滴（您的位置）位于图左下走廊、靠近 107
const DEFAULT_POS = { x: 12, y: 40, floor: "1F", label: "图左下走廊（导视牌位置）" };

/* ---------------- 把分组信息回填到房间与设施 ---------------- */
const FLOOR_NAME = { "1F": "一层", "2F": "二层" };
const FLOOR_EN = { "1F": "1st Floor", "2F": "2nd Floor" };

FLOOR_LIST.forEach(f => {
  const meta = FLOOR_META[f];
  const floor = FLOORS[f];
  floor.name = meta.name;
  floor.en = meta.en;
  floor.sub = meta.sub;
  floor.frame = meta.frame;
  floor.outline = meta.outline;
  floor.corridorLabels = meta.corridorLabels;

  const lookup = {};
  ROOM_GROUPS[f].forEach(g => {
    g.ids.forEach(id => {
      if (lookup[id]) console.warn(`[qijiao] ${f} 房间 ${id} 重复分组`);
      lookup[id] = g;
    });
  });
  floor.rooms.forEach(r => {
    r.name = r.name || CAT_META[r.cat].label;
    const g = lookup[r.id];
    if (!g) {
      console.warn(`[qijiao] ${f} 房间 ${r.id} 未出现在索引分组中`);
      r.group = r.name;
      r.en = CAT_META[r.cat].en;
      r.range = r.id;
      return;
    }
    r.cat = g.cat;
    r.group = g.name;
    r.en = g.en;
    r.range = g.range;
  });
  floor.pois.forEach(p => {
    const m = POI_META[p.kind] || POI_META.toilet;
    p.label = p.name || m.label;
    p.en = p.en || m.en;
  });
});

module.exports = {
  BUILDING, CAT_META, CAT_ORDER, POI_META, FLOOR_META, FLOORS, FLOOR_LIST,
  ROOM_GROUPS, VERTICAL_LINKS, CORRIDOR_HALF_WIDTH, CALIBRATION, DEFAULT_POS
};

  });

  define("data/buildings/bajiao.js", function (module, exports, require) {
/**
 * 上海外国语大学 第八教学楼 1F-3F 楼层数据
 * ---------------------------------------------------------------
 * 依据楼内导视总索引牌与 1F/2F/3F 平面图照片录入（2026-12-06）。
 * 房间号、中文名、英文名逐条核对总索引牌；房间在图中的相对位置
 * 依据平面照片重绘。平面几何为导航示意，不是测绘成果。
 *
 * 方位说明：图例照片中有指北针（N 指向图面左上），但这只能说明
 * 导视牌自身的摆放朝向；三层平面图均为斜拍轴测示意图，图上没有
 * 楼层专属的出入口三角标记。因此不据指北针臆造东西南北门名，
 * 出入口统一按“图面位置示意”标注，现场核对后再改。
 *
 * 布局：1F/2F 为左右两翼双排房间 + 中部连接门厅；中央蓝色大间为
 * 公共教室（117/119、238/239），2F 门厅有八边形中庭花园。
 * 3F 只有一条双排走廊（301–323），无中庭。
 * 1F 门厅红色水滴为“您所在的位置”，作为默认位置依据。
 */

const BUILDING = {
  name: "上海外国语大学 第八教学楼",
  short: "上外八教",
  en: "SISU Teaching Building VIII",
  note: "依据楼内导视总索引牌与 1F/2F/3F 平面照片重绘 · 导航示意，非测绘平面图"
};

const CAT_META = {
  classroom: {
    label: "教室", en: "Classroom", short: "教室",
    fill: "#C7D6EA", stroke: "#8FA9CC", ink: "#2C4A6B"
  },
  lab: {
    label: "实验 / 实践", en: "Lab / Studio", short: "实验",
    fill: "#C4E3DA", stroke: "#6FA898", ink: "#24584C"
  },
  office: {
    label: "办公室", en: "Office", short: "办公",
    fill: "#CDE9C6", stroke: "#7FBF7B", ink: "#2F5A2B"
  },
  meeting: {
    label: "会议 / 研讨", en: "Meeting", short: "会议",
    fill: "#F7DCB4", stroke: "#D9A93E", ink: "#6B4A0B"
  },
  archive: {
    label: "资料 / 档案", en: "Archive", short: "资料",
    fill: "#E3D3E8", stroke: "#A97FB8", ink: "#4F2D5C"
  },
  service: {
    label: "交通 / 服务", en: "Circulation", short: "服务",
    fill: "#E4E5E7", stroke: "#B5B9BF", ink: "#3D444C"
  }
};
const CAT_ORDER = ["classroom", "lab", "office", "meeting", "archive", "service"];

const POI_META = {
  toilet: { label: "卫生间", en: "Restroom", short: "WC", fill: "#8A97A5" },
  stairs: { label: "楼梯", en: "Stairs", short: "ST", fill: "#F2C94C" },
  entrance: { label: "出入口", en: "Entrance", short: "IN", fill: "#EA4335" },
  boiler: { label: "开水间", en: "Boiler Room", short: "开水", fill: "#7A9E9F" },
  tea: { label: "茶水间", en: "Break Room", short: "茶", fill: "#B58A5E" },
  cafe: { label: "咖啡吧", en: "Cafe", short: "咖", fill: "#A9744F" },
  garden: { label: "中庭花园", en: "Garden", short: "园", fill: "#5FA88A" }
};

/* ---------------- 走廊骨架：左右两翼 + 中部连接 ---------------- */
function wingNodes() {
  const n = {
    LA1: [6, 12], LA2: [14, 12], LA3: [22, 12], LA4: [30, 12],
    LA5: [38, 12], LA6: [46, 12], LA7: [52, 12],
    C0: [56, 12], C1: [56, 20], C2: [56, 28], LOB: [56, 36],
    RB1: [60, 12], RB2: [67, 12], RB3: [74, 12], RB4: [81, 12],
    RB5: [88, 12], RB6: [95, 12], RB7: [102, 12], RB8: [109, 12]
  };
  return n;
}
const WING_CHAINS = [
  ["LA1", "LA2", "LA3", "LA4", "LA5", "LA6", "LA7", "C0"],
  ["C0", "RB1", "RB2", "RB3", "RB4", "RB5", "RB6", "RB7", "RB8"],
  ["C0", "C1", "C2", "LOB"]
];

const FLOOR_META = {
  "1F": {
    name: "一层", en: "1st Floor",
    sub: "专家办公 · 教研室 · 公共教室 · 会议与党群服务",
    frame: { x1: 0, y1: 0, x2: 114, y2: 44 },
    outline: null,
    corridorLabels: [
      { x: 29, y: 12 }, { x: 84, y: 12, rotate: 0 }, { x: 56, y: 28, rotate: 90 }
    ]
  },
  "2F": {
    name: "二层", en: "2nd Floor",
    sub: "学院办公 · 日语文献中心 · 研讨室 · 公共教室",
    frame: { x1: 0, y1: 0, x2: 114, y2: 44 },
    outline: null,
    corridorLabels: [
      { x: 29, y: 12 }, { x: 84, y: 12, rotate: 0 }, { x: 56, y: 28, rotate: 90 }
    ]
  },
  "3F": {
    name: "三层", en: "3rd Floor",
    sub: "团委学生会 · 研讨室 · 教师休息室 · 教室",
    frame: { x1: 0, y1: 0, x2: 98, y2: 32 },
    outline: null,
    corridorLabels: [{ x: 48, y: 12 }]
  }
};

/* ---------------- 1F ---------------- */
const F1 = {
  id: "1F",
  nodes: wingNodes(),
  chains: WING_CHAINS.map(c => c.slice()),
  courtyard: null,
  voids: [],
  rooms: [
    // 左翼上排（图右上 → 图左下）
    { id: "R120/122", name: "教室", node: "LA6", cx: 46, cy: 5, w: 8, h: 5, cat: "classroom" },
    { id: "R124", name: "教室", node: "LA5", cx: 38, cy: 5, w: 8, h: 5, cat: "classroom" },
    { id: "R128/130", name: "教室", node: "LA4", cx: 30, cy: 5, w: 8, h: 5, cat: "classroom" },
    { id: "R132/134", name: "教室", node: "LA3", cx: 22, cy: 5, w: 8, h: 5, cat: "classroom" },
    { id: "R136/138", name: "教室", node: "LA2", cx: 14, cy: 5, w: 8, h: 5, cat: "classroom" },
    { id: "R139/140", name: "教室", node: "LA1", cx: 6, cy: 5, w: 8, h: 5, cat: "classroom" },
    // 左翼下排
    { id: "R121", name: "教室", node: "LA6", cx: 46, cy: 20, w: 8, h: 5, cat: "classroom" },
    { id: "R123/125", name: "教室", node: "LA5", cx: 38, cy: 20, w: 8, h: 5, cat: "classroom" },
    { id: "R127/129", name: "教室", node: "LA4", cx: 30, cy: 20, w: 8, h: 5, cat: "classroom" },
    { id: "R131/133", name: "教室", node: "LA3", cx: 22, cy: 20, w: 8, h: 5, cat: "classroom" },
    { id: "R135/137", name: "教室", node: "LA2", cx: 14, cy: 20, w: 8, h: 5, cat: "classroom" },
    // 右翼上排
    { id: "R110", name: "会议室", node: "RB2", cx: 67, cy: 5, w: 7, h: 5, cat: "meeting" },
    { id: "R104/106", name: "会议室 / 党群服务中心", node: "RB4", cx: 81, cy: 5, w: 12, h: 5, cat: "meeting" },
    // 右翼下排
    { id: "R115", name: "教研室", node: "RB1", cx: 60, cy: 20, w: 7, h: 5, cat: "office" },
    { id: "R113/114", name: "教研室", node: "RB2", cx: 67, cy: 20, w: 7, h: 5, cat: "office" },
    { id: "R109/111", name: "教研室", node: "RB3", cx: 74, cy: 20, w: 7, h: 5, cat: "office" },
    { id: "R105/107", name: "教研室", node: "RB5", cx: 88, cy: 20, w: 7, h: 5, cat: "office" },
    { id: "R102/103", name: "教研室", node: "RB6", cx: 95, cy: 20, w: 7, h: 5, cat: "office" },
    { id: "R101", name: "专家办公室", node: "RB8", cx: 109, cy: 20, w: 7, h: 5, cat: "office" },
    // 中部蓝色大间与小间
    { id: "R117/119", name: "公共教室", node: "RB4", cx: 76, cy: 13, w: 20, h: 8, cat: "classroom" },
    { id: "R116", name: "大楼管理员办公室", node: "C2", cx: 61, cy: 28, w: 8, h: 5, cat: "office" }
  ],
  pois: [
    { id: "stairs-l", name: "楼梯（图左翼中段）", kind: "stairs", node: "LA3", cx: 22, cy: 12 },
    { id: "stairs-c", name: "楼梯（图中部）", kind: "stairs", node: "C1", cx: 56, cy: 20 },
    { id: "stairs-c-top", name: "楼梯（图中部上侧）", kind: "stairs", node: "C0", cx: 56, cy: 12 },
    { id: "toilet-c", name: "卫生间（图中部上侧）", kind: "toilet", node: "C0", cx: 51, cy: 10 },
    { id: "toilet-c2", name: "卫生间（图中部内侧）", kind: "toilet", node: "C1", cx: 61, cy: 20 },
    { id: "tea-c", name: "茶水间（图中部）", kind: "tea", node: "C2", cx: 51, cy: 27 },
    { id: "stairs-r", name: "楼梯（图右翼尽端）", kind: "stairs", node: "RB8", cx: 109, cy: 12 },
    { id: "toilet-r", name: "卫生间（图右翼）", kind: "toilet", node: "RB7", cx: 102, cy: 10 },
    { id: "entrance-hall", name: "出入口示意（图下侧门厅）", kind: "entrance", node: "LOB", cx: 56, cy: 41,
      en: "Entrance (bottom on plan, indicative)" }
  ]
};

/* ---------------- 2F ---------------- */
const F2 = {
  id: "2F",
  nodes: wingNodes(),
  chains: WING_CHAINS.map(c => c.slice()),
  courtyard: { x1: 51, y1: 24, x2: 61, y2: 34, label: "中庭花园" },
  voids: [],
  rooms: [
    // 左翼上排
    { id: "R218", name: "研讨室", node: "LA6", cx: 46, cy: 5, w: 8, h: 5, cat: "meeting" },
    { id: "R220", name: "研讨室", node: "LA5", cx: 38, cy: 5, w: 8, h: 5, cat: "meeting" },
    { id: "R222/224", name: "教室", node: "LA4", cx: 30, cy: 5, w: 8, h: 5, cat: "classroom" },
    { id: "R226/228", name: "教室", node: "LA3", cx: 22, cy: 5, w: 8, h: 5, cat: "classroom" },
    { id: "R230/232", name: "教室", node: "LA2", cx: 14, cy: 5, w: 8, h: 5, cat: "classroom" },
    { id: "R234/236", name: "教室", node: "LA1", cx: 6, cy: 5, w: 8, h: 5, cat: "classroom" },
    // 左翼下排
    { id: "R217", name: "和室", node: "LA6", cx: 46, cy: 20, w: 8, h: 5, cat: "meeting" },
    { id: "R221/223", name: "教室", node: "LA5", cx: 38, cy: 20, w: 8, h: 5, cat: "classroom" },
    { id: "R225/227", name: "教室", node: "LA4", cx: 30, cy: 20, w: 8, h: 5, cat: "classroom" },
    { id: "R229", name: "教室", node: "LA3", cx: 22, cy: 20, w: 8, h: 5, cat: "classroom" },
    { id: "R231/233", name: "教室", node: "LA2", cx: 14, cy: 20, w: 8, h: 5, cat: "classroom" },
    { id: "R235/237", name: "教室", node: "LA1", cx: 6, cy: 20, w: 8, h: 5, cat: "classroom" },
    // 右翼上排
    { id: "R210", name: "文印室", node: "RB1", cx: 59, cy: 5, w: 6, h: 5, cat: "service" },
    { id: "R206", name: "日语文献中心", node: "RB2", cx: 69, cy: 5, w: 10, h: 5, cat: "archive" },
    // 右翼下排
    { id: "R216", name: "多功能室", node: "RB1", cx: 60, cy: 20, w: 6, h: 5, cat: "meeting" },
    { id: "R215", name: "党委办公室", node: "RB2", cx: 67, cy: 20, w: 6, h: 5, cat: "office" },
    { id: "R213/214", name: "学生工作办公室", node: "RB3", cx: 74, cy: 20, w: 6, h: 5, cat: "office" },
    { id: "R211/212", name: "学院办公室", node: "RB4", cx: 81, cy: 20, w: 6, h: 5, cat: "office" },
    { id: "R209", name: "院长室", node: "RB5", cx: 88, cy: 20, w: 6, h: 5, cat: "office" },
    { id: "R207", name: "副院长室", node: "RB6", cx: 95, cy: 20, w: 6, h: 5, cat: "office" },
    { id: "R203/205", name: "教研室", node: "RB7", cx: 102, cy: 20, w: 6, h: 5, cat: "office" },
    { id: "R201", name: "教研室", node: "RB8", cx: 109, cy: 20, w: 6, h: 5, cat: "office" },
    // 中部蓝色大间
    { id: "R238/239", name: "公共教室", node: "RB4", cx: 76, cy: 13, w: 20, h: 8, cat: "classroom" }
  ],
  pois: [
    { id: "stairs-l", name: "楼梯（图左翼中段）", kind: "stairs", node: "LA3", cx: 22, cy: 12 },
    { id: "toilet-l", name: "卫生间（图左翼）", kind: "toilet", node: "LA2", cx: 14, cy: 10 },
    { id: "stairs-c", name: "楼梯（图中部）", kind: "stairs", node: "C1", cx: 56, cy: 20 },
    { id: "toilet-c", name: "卫生间（图中部上侧）", kind: "toilet", node: "C0", cx: 51, cy: 10 },
    { id: "tea-c", name: "茶水间（图中部）", kind: "tea", node: "C2", cx: 63, cy: 27 },
    { id: "garden", name: "中庭花园", kind: "garden", node: "C2", cx: 56, cy: 29 },
    { id: "stairs-r", name: "楼梯（图右翼尽端）", kind: "stairs", node: "RB8", cx: 109, cy: 12 },
    { id: "toilet-r", name: "卫生间（图右翼）", kind: "toilet", node: "RB7", cx: 102, cy: 10 }
  ]
};

/* ---------------- 3F（单条双排走廊） ---------------- */
const F3_NODES = {
  T1: [6, 12], T2: [18, 12], T3: [30, 12], T4: [42, 12],
  T5: [54, 12], T6: [66, 12], T7: [78, 12], T8: [90, 12]
};
const T_CHAIN = ["T1", "T2", "T3", "T4", "T5", "T6", "T7", "T8"];
const F3 = {
  id: "3F",
  nodes: F3_NODES,
  chains: [T_CHAIN.slice()],
  courtyard: null,
  voids: [],
  rooms: [
    { id: "R318/320", name: "教室", node: "T1", cx: 6, cy: 5, w: 12, h: 5, cat: "classroom" },
    { id: "R314/316", name: "教室", node: "T2", cx: 18, cy: 5, w: 12, h: 5, cat: "classroom" },
    { id: "R310/312", name: "教室", node: "T3", cx: 30, cy: 5, w: 12, h: 5, cat: "classroom" },
    { id: "R306/308", name: "教室", node: "T4", cx: 42, cy: 5, w: 12, h: 5, cat: "classroom" },
    { id: "R302/304", name: "教室", node: "T5", cx: 54, cy: 5, w: 12, h: 5, cat: "classroom" },
    { id: "R322/323", name: "教室", node: "T1", cx: 6, cy: 20, w: 12, h: 5, cat: "classroom" },
    { id: "R319/321", name: "教室", node: "T2", cx: 18, cy: 20, w: 12, h: 5, cat: "classroom" },
    { id: "R317", name: "教师休息室", node: "T3", cx: 30, cy: 20, w: 10, h: 5, cat: "service" },
    { id: "R313/315", name: "教室", node: "T4", cx: 42, cy: 20, w: 12, h: 5, cat: "classroom" },
    { id: "R309/311", name: "教室", node: "T5", cx: 54, cy: 20, w: 12, h: 5, cat: "classroom" },
    { id: "R305/307", name: "教室", node: "T6", cx: 66, cy: 20, w: 12, h: 5, cat: "classroom" },
    { id: "R303", name: "研讨室", node: "T7", cx: 78, cy: 20, w: 10, h: 5, cat: "meeting" },
    { id: "R301", name: "团委、学生会办公室", node: "T8", cx: 90, cy: 20, w: 12, h: 5, cat: "office" }
  ],
  pois: [
    { id: "stairs-l", name: "楼梯（图左侧）", kind: "stairs", node: "T2", cx: 18, cy: 12 },
    // 复照原图：3F 右侧楼梯紧邻 302/304（图右上灰色区），并非最右端；
    // 卫生间在其右侧，茶水间（茶杯图标）才在最右端。
    { id: "stairs-r", name: "楼梯（图右侧302/304旁）", kind: "stairs", node: "T6", cx: 66, cy: 12 },
    { id: "toilet-r", name: "卫生间（图右侧）", kind: "toilet", node: "T7", cx: 78, cy: 10 },
    { id: "tea-r", name: "茶水间（图右端）", kind: "tea", node: "T8", cx: 90, cy: 10 }
  ]
};

/* ---------------- 房间索引分组（逐条对应导视总索引牌） ---------------- */
const ROOM_GROUPS = {
  "1F": [
    { key: "G-class-120", range: "120–140", name: "教室", en: "Classroom", cat: "classroom",
      ids: ["R120/122", "R124", "R128/130", "R132/134", "R136/138", "R139/140",
            "R121", "R123/125", "R127/129", "R131/133", "R135/137"] },
    { key: "G-office-101", range: "101", name: "专家办公室", en: "Office of Overseas Experts", cat: "office", ids: ["R101"] },
    { key: "G-office-102", range: "102/103、105/107、109/111、113–115", name: "教研室", en: "Teaching Research Section", cat: "office",
      ids: ["R102/103", "R105/107", "R109/111", "R113/114", "R115"] },
    { key: "G-meet-104", range: "104/106", name: "会议室 / 党群服务中心", en: "Meeting Room / CPC Community Hub", cat: "meeting", ids: ["R104/106"] },
    { key: "G-meet-110", range: "110", name: "会议室", en: "Conference Room", cat: "meeting", ids: ["R110"] },
    { key: "G-office-116", range: "116", name: "大楼管理员办公室", en: "S.J. Property Services", cat: "office", ids: ["R116"] },
    { key: "G-class-117", range: "117/119", name: "公共教室", en: "Classroom", cat: "classroom", ids: ["R117/119"] }
  ],
  "2F": [
    { key: "G-office-201", range: "201、203/205", name: "教研室", en: "Teaching Research Section", cat: "office", ids: ["R201", "R203/205"] },
    { key: "G-archive-206", range: "206 / 202A", name: "日语文献中心", en: "Japanese Documentation Center", cat: "archive", ids: ["R206"] },
    { key: "G-office-207", range: "207", name: "副院长室", en: "Deputy Dean's Room", cat: "office", ids: ["R207"] },
    { key: "G-office-209", range: "209", name: "院长室", en: "Dean's Office", cat: "office", ids: ["R209"] },
    { key: "G-service-210", range: "210", name: "文印室", en: "Printing Room", cat: "service", ids: ["R210"] },
    { key: "G-office-211", range: "211/212", name: "学院办公室", en: "Administration Office", cat: "office", ids: ["R211/212"] },
    { key: "G-office-213", range: "213/214", name: "学生工作办公室", en: "Students' Affairs Office", cat: "office", ids: ["R213/214"] },
    { key: "G-office-215", range: "215", name: "党委办公室", en: "CPC Committee Office", cat: "office", ids: ["R215"] },
    { key: "G-meet-216", range: "216", name: "多功能室", en: "Multi-functional Room", cat: "meeting", ids: ["R216"] },
    { key: "G-meet-217", range: "217", name: "和室", en: "Japanese-style Room", cat: "meeting", ids: ["R217"] },
    { key: "G-meet-218", range: "218", name: "研讨室", en: "Seminar Room", cat: "meeting", ids: ["R218"] },
    { key: "G-meet-220", range: "220", name: "研讨室", en: "Seminar Room", cat: "meeting", ids: ["R220"] },
    { key: "G-class-221", range: "221–228、230–237", name: "教室", en: "Classroom", cat: "classroom",
      ids: ["R222/224", "R226/228", "R230/232", "R234/236", "R221/223", "R225/227", "R231/233", "R235/237"] },
    { key: "G-archive-229", range: "229", name: "学生资料室", en: "Student's Reference Room", cat: "archive", ids: ["R229"] },
    { key: "G-class-238", range: "238/239", name: "公共教室", en: "Classroom", cat: "classroom", ids: ["R238/239"] }
  ],
  "3F": [
    { key: "G-office-301", range: "301", name: "团委、学生会办公室", en: "Youth League Committee / Student Union", cat: "office", ids: ["R301"] },
    { key: "G-class-302", range: "302–311、314–316、318–323", name: "教室", en: "Classroom", cat: "classroom",
      ids: ["R302/304", "R306/308", "R310/312", "R314/316", "R318/320", "R305/307", "R309/311", "R313/315", "R319/321", "R322/323"] },
    { key: "G-meet-303", range: "303", name: "研讨室", en: "Seminar Room", cat: "meeting", ids: ["R303"] },
    { key: "G-service-317", range: "317", name: "教师休息室", en: "Faculty and Staff Lounge", cat: "service", ids: ["R317"] }
  ]
};

/* ---------------- 跨楼层楼梯连接 ---------------- */
const VERTICAL_LINKS = [
  { a: "1F:LA3", b: "2F:LA3", cost: 8, name: "楼梯（图左翼中段）", kind: "stairs" },
  { a: "1F:C1", b: "2F:C1", cost: 8, name: "楼梯（图中部）", kind: "stairs" },
  { a: "1F:RB8", b: "2F:RB8", cost: 8, name: "楼梯（图右翼尽端）", kind: "stairs" },
  { a: "2F:RB8", b: "3F:T6", cost: 8, name: "楼梯（图右侧302/304旁）", kind: "stairs" }
];

const FLOORS = { "1F": F1, "2F": F2, "3F": F3 };
const FLOOR_LIST = ["1F", "2F", "3F"];

const CORRIDOR_HALF_WIDTH = 1.8;
const CALIBRATION = null;
// 1F 照片红色水滴（您所在的位置）位于图中央门厅
const DEFAULT_POS = { x: 56, y: 36, floor: "1F", label: "图中央门厅（导视牌位置）" };

/* ---------------- 把分组信息回填到房间与设施 ---------------- */
FLOOR_LIST.forEach(f => {
  const meta = FLOOR_META[f];
  const floor = FLOORS[f];
  floor.name = meta.name;
  floor.en = meta.en;
  floor.sub = meta.sub;
  floor.frame = meta.frame;
  floor.outline = meta.outline;
  floor.corridorLabels = meta.corridorLabels;

  const lookup = {};
  ROOM_GROUPS[f].forEach(g => {
    g.ids.forEach(id => {
      if (lookup[id]) console.warn(`[bajiao] ${f} 房间 ${id} 重复分组`);
      lookup[id] = g;
    });
  });
  floor.rooms.forEach(r => {
    r.name = r.name || CAT_META[r.cat].label;
    const g = lookup[r.id];
    if (!g) {
      console.warn(`[bajiao] ${f} 房间 ${r.id} 未出现在索引分组中`);
      r.group = r.name;
      r.en = CAT_META[r.cat].en;
      r.range = r.id;
      return;
    }
    r.cat = g.cat;
    r.group = g.name;
    r.en = g.en;
    r.range = g.range;
  });
  floor.pois.forEach(p => {
    const m = POI_META[p.kind] || POI_META.toilet;
    p.label = p.name || m.label;
    p.en = p.en || m.en;
  });
});

module.exports = {
  BUILDING, CAT_META, CAT_ORDER, POI_META, FLOOR_META, FLOORS, FLOOR_LIST,
  ROOM_GROUPS, VERTICAL_LINKS, CORRIDOR_HALF_WIDTH, CALIBRATION, DEFAULT_POS
};

  });

  define("data/buildings/index.js", function (module, exports, require) {
/**
 * 校园教学楼注册表
 * ---------------------------------------------------------------
 * 新增一栋楼：
 * 1. 在 data/buildings/ 下新增楼层数据模块，导出与 yijiao.js 相同的数据结构；
 * 2. 在下方 DEFINITIONS 中登记 id、编号、名称、简介和模块；
 * 3. 页面会自动出现该楼栋，无需改页面逻辑。
 *
 * 页面只通过 getBuilding(id) 取当前楼栋，各楼数据中的节点 key
 * 永远带楼层前缀，因此不同楼栋的路网不会互相混用。
 */

const yijiao = require('./yijiao.js');
const wujiao = require('./wujiao.js');
const erjiao = require('./erjiao.js');
const liujiao = require('./liujiao.js');
const qijiao = require('./qijiao.js');
const bajiao = require('./bajiao.js');

const DEFINITIONS = [
  {
    id: 'yijiao',
    code: '01',
    accent: '#2F6FD0',
    tag: '公共教学',
    intro: '国教教学、新传教学与行政办公',
    data: yijiao
  },
  {
    id: 'erjiao',
    code: '02',
    accent: '#B4713A',
    tag: '公共教学',
    intro: '公共教室与阶梯教室，双翼布局',
    data: erjiao
  },
  {
    id: 'wujiao',
    code: '03',
    accent: '#1F7A6B',
    tag: '综合教学',
    intro: '语言实验、公共教室与学院办公',
    data: wujiao
  },
  {
    id: 'liujiao',
    code: '04',
    accent: '#6A5A9C',
    tag: '院系办公',
    intro: '俄语中心、研究生实训与各语种教研室',
    data: liujiao,
    photos: [
      { url: '/assets/photos/liujiao/1f-floorplan.jpg', title: '六教 1F 平面图' },
      { url: '/assets/photos/liujiao/2f-floorplan.jpg', title: '六教 2F 平面图' },
      { url: '/assets/photos/liujiao/1f-directory.jpg', title: '六教 1F 导视索引' },
      { url: '/assets/photos/liujiao/2f-directory.jpg', title: '六教 2F 导视索引' }
    ]
  },
  {
    id: 'qijiao',
    code: '05',
    accent: '#B05A6A',
    tag: '综合教学',
    intro: '文献中心、公共教室与各语种教研室',
    data: qijiao,
    photos: [
      { url: '/assets/photos/qijiao/1f-floorplan.jpg', title: '七教 1F 平面图' },
      { url: '/assets/photos/qijiao/2f-floorplan.jpg', title: '七教 2F 平面图' },
      { url: '/assets/photos/qijiao/1f-directory.jpg', title: '七教 1F/2F 导视索引' }
    ]
  },
  {
    id: 'bajiao',
    code: '06',
    accent: '#3F7C8C',
    tag: '综合教学',
    intro: '教研室、学院办公、公共教室与教师休息室',
    data: bajiao,
    photos: [
      { url: '/assets/photos/bajiao/1f-floorplan.jpg', title: '八教 1F 平面图' },
      { url: '/assets/photos/bajiao/2f-floorplan.jpg', title: '八教 2F 平面图' },
      { url: '/assets/photos/bajiao/3f-floorplan.jpg', title: '八教 3F 平面图' },
      { url: '/assets/photos/bajiao/directory.jpg', title: '八教 1F–3F 导视索引' },
      { url: '/assets/photos/bajiao/legend.jpg', title: '八教 图例与指北针' }
    ]
  }
];

const DEFAULT_BUILDING_ID = 'yijiao';

function publicInfo(def) {
  const data = def.data;
  const floors = data.FLOOR_LIST || [];
  const first = floors[0] || '';
  const last = floors[floors.length - 1] || '';
  const roomCount = floors.reduce((sum, f) => {
    const floor = data.FLOORS[f];
    return sum + (floor && floor.rooms ? floor.rooms.length : 0);
  }, 0);
  const floorText = first === last ? first : `${first}–${last}`;
  return {
    id: def.id,
    code: def.code,
    accent: def.accent || '#2F6FD0',
    tag: def.tag || '教学楼',
    intro: def.intro || '',
    name: data.BUILDING.name,
    short: data.BUILDING.short,
    en: data.BUILDING.en,
    note: data.BUILDING.note,
    floorCount: floors.length,
    floorText,
    roomCount,
    summary: `${floors.length} 层 · ${roomCount} 间`,
    photos: def.photos || [],
    keywords: [
      def.id, def.code, data.BUILDING.name, data.BUILDING.short,
      data.BUILDING.en, def.tag, def.intro
    ].join(' ').toLowerCase()
  };
}

const BUILDINGS = DEFINITIONS.map(publicInfo);
const PUBLIC_BY_ID = {};
const INTERNAL_BY_ID = {};

BUILDINGS.forEach((item, index) => {
  PUBLIC_BY_ID[item.id] = item;
  INTERNAL_BY_ID[item.id] = Object.assign({}, item, {
    data: DEFINITIONS[index].data
  });
});

function getBuilding(id) {
  return INTERNAL_BY_ID[id] || INTERNAL_BY_ID[DEFAULT_BUILDING_ID] || null;
}

function getPublicBuilding(id) {
  return PUBLIC_BY_ID[id] || PUBLIC_BY_ID[DEFAULT_BUILDING_ID] || null;
}

module.exports = {
  DEFAULT_BUILDING_ID,
  BUILDINGS,
  getBuilding,
  getPublicBuilding
};

  });

  // 对外暴露两个入口：纯算法 nav 与楼栋注册表 registry
  global.CampusData = {
    nav: req('utils/nav.js'),
    registry: req('data/buildings/index.js')
  };
})(typeof window !== 'undefined' ? window : globalThis);
