/* =========================================================================
 * 校园楼内导航 · 网页版主逻辑（零构建，直接由浏览器加载）
 * 数据 / 算法来自 web/bundle.js（由 tools/build-web.js 从小程序源码打包）
 * 核心逻辑与 pages/index/index.js 保持一致，仅把 canvas 渲染换成 SVG/DOM。
 * ========================================================================= */
(function () {
  'use strict';

  var nav = window.CampusData.nav;
  var registry = window.CampusData.registry;
  var geo = window.CampusGeo; // 一教精准图坐标覆盖层（可选）

  var VW = 1320, VH = 940;
  var SPEED = 1.2; // m/s，与小程序一致

  // 有精准平面图（PDF 导出图）的楼栋。精准图上已按实测走廊重新标定节点
  // 像素坐标（CampusGeo），路线可直接贴合叠加显示；示意图作为兜底视图。
  var PHOTO_BUILDINGS = { yijiao: true };

  // 当前楼栋是否具备精准图坐标覆盖（可叠加导航）
  function hasGeo(buildingId, floor) {
    return !!(geo && geo.getNodes(floor) && buildingId === 'yijiao');
  }

  var state = {
    buildingId: null,
    D: null,
    floorIds: [],
    graph: null,
    mergedNodes: null,
    allTargets: [],
    targetByKey: {},
    myPos: null,
    startKey: '',       // '' 表示「我的位置」
    endKey: '',
    currentFloor: '',
    selectedKey: '',
    fullPath: null,
    routeSegs: null,    // { floor: [{x,y}...] }
    routeTransfers: null,
    routeFloors: [],
    routeInfo: null,
    query: '',
    filterCat: 'all',
    mapMode: 'photo'   // 'photo' 精准图 | 'diagram' 数据示意图
  };

  var esc = function (s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  };
  var $ = function (sel) { return document.querySelector(sel); };

  /* ---------------------------------------------------------------------
   * 数据准备：合并建图 + 目标索引（照抄小程序 buildGraph / buildTargets）
   * ------------------------------------------------------------------- */
  function loadBuilding(id) {
    var active = registry.getBuilding(id);
    if (!active) return;
    state.buildingId = active.id;
    state.D = active.data;
    state.floorIds = active.data.FLOOR_LIST.slice();
    state.myPos = Object.assign({}, active.data.DEFAULT_POS);
    state.startKey = '';
    state.endKey = '';
    state.selectedKey = '';
    state.currentFloor = defaultFloor();
    state.query = '';
    state.filterCat = 'all';
    state.mapMode = PHOTO_BUILDINGS[active.id] ? 'photo' : 'diagram';
    clearRoute();
    buildGraph();
    buildTargets();
    renderAll();
  }

  function defaultFloor() {
    var pref = state.D.DEFAULT_POS && state.D.DEFAULT_POS.floor;
    return state.D.FLOORS[pref] ? pref : state.floorIds[0];
  }

  function buildGraph() {
    var D = state.D;
    var mn = {}, mc = [];
    state.floorIds.forEach(function (f) {
      var fl = D.FLOORS[f];
      Object.keys(fl.nodes).forEach(function (id) { mn[f + ':' + id] = fl.nodes[id]; });
      fl.chains.forEach(function (c) { mc.push(c.map(function (id) { return f + ':' + id; })); });
    });
    state.mergedNodes = mn;
    var g = nav.buildGraph(mn, mc);
    D.VERTICAL_LINKS.forEach(function (l) {
      if (!g[l.a] || !g[l.b]) return;
      g[l.a].push({ to: l.b, w: l.cost, via: l.name, kind: l.kind });
      g[l.b].push({ to: l.a, w: l.cost, via: l.name, kind: l.kind });
    });
    state.graph = g;
  }

  function buildTargets() {
    var D = state.D, targets = [], byKey = {};
    state.floorIds.forEach(function (f) {
      D.FLOORS[f].rooms.forEach(function (r) {
        var t = { type: 'room', floor: f, obj: r, key: f + ':room:' + r.id,
          label: r.id + ' · ' + f, index: targets.length };
        targets.push(t); byKey[t.key] = t;
      });
      D.FLOORS[f].pois.forEach(function (p) {
        var t = { type: 'poi', floor: f, obj: p, key: f + ':poi:' + p.id,
          label: (p.label || p.name) + ' · ' + f, index: targets.length };
        targets.push(t); byKey[t.key] = t;
      });
    });
    state.allTargets = targets;
    state.targetByKey = byKey;
  }

  /* ---------------------------------------------------------------------
   * 坐标变换：数据坐标(米) → SVG 像素，与 tools/export-floorplans.js 同一公式
   * 底图与路线共用，天然对齐。
   * ------------------------------------------------------------------- */
  function transform(F) {
    var fr = F.frame || { x1: 0, y1: 0, x2: 64, y2: 42 };
    var S = Math.min(18, (VW - 108) / (fr.x2 - fr.x1), (VH - 170) / (fr.y2 - fr.y1));
    var OX = (VW - (fr.x2 - fr.x1) * S) / 2;
    var OY = 104;
    return {
      S: S, fr: fr,
      x: function (wx) { return OX + (wx - fr.x1) * S; },
      y: function (wy) { return OY + (wy - fr.y1) * S; }
    };
  }

  /* ---------------------------------------------------------------------
   * 房间/设施几何：门口点、起点信息（照抄小程序 doorPoint / startTargetInfo）
   * ------------------------------------------------------------------- */
  function doorPoint(r, n) {
    if (!n) return { x: r.cx, y: r.cy };
    var dx = n[0] - r.cx, dy = n[1] - r.cy;
    if (Math.abs(dx) < 0.001 && Math.abs(dy) < 0.001) return { x: r.cx, y: r.cy };
    var tx = (r.w / 2) / Math.max(Math.abs(dx), 0.001);
    var ty = (r.h / 2) / Math.max(Math.abs(dy), 0.001);
    var t = Math.min(tx, ty);
    return { x: r.cx + dx * t, y: r.cy + dy * t };
  }

  function targetPoint(t) {
    var fl = state.D.FLOORS[t.floor];
    var n = fl.nodes[t.obj.node];
    return t.type === 'room' ? doorPoint(t.obj, n) : { x: t.obj.cx, y: t.obj.cy };
  }

  function startInfo() {
    if (!state.startKey) {
      var f = state.myPos.floor;
      var node = nav.nearestNode(state.D.FLOORS[f].nodes, state.myPos);
      return {
        floor: f, nodeId: f + ':' + node,
        head: { x: state.myPos.x, y: state.myPos.y, floor: f }
      };
    }
    var t = state.targetByKey[state.startKey];
    var p = targetPoint(t);
    return { floor: t.floor, nodeId: t.floor + ':' + t.obj.node,
      head: { x: p.x, y: p.y, floor: t.floor } };
  }

  /* ---------------------------------------------------------------------
   * 寻路（照抄小程序 tryRoute）
   * ------------------------------------------------------------------- */
  function tryRoute() {
    if (!state.endKey) { clearRoute(); renderAll(); return; }
    var end = state.targetByKey[state.endKey];
    var start = startInfo();
    var endNodeId = end.floor + ':' + end.obj.node;
    var tailP = targetPoint(end);
    var tail = { x: tailP.x, y: tailP.y, floor: end.floor };

    if (start.nodeId === endNodeId &&
        Math.hypot(start.head.x - tail.x, start.head.y - tail.y) < 0.4) {
      showToast('起点与终点相同');
      return;
    }
    var res = nav.dijkstra(state.graph, start.nodeId, endNodeId);
    if (!res) { showToast('两点之间暂不可达'); return; }

    // 全路径：房间中心 → 走廊节点 → 换乘 → 走廊节点 → 终点门口
    var full = [start.head];
    res.path.forEach(function (id) {
      var p = state.mergedNodes[id];
      if (!p) return;
      var pt = { x: p[0], y: p[1], floor: id.split(':')[0], nodeId: id };
      var last = full[full.length - 1];
      if (last && last.floor === pt.floor && Math.hypot(last.x - pt.x, last.y - pt.y) < 0.01) return;
      full.push(pt);
    });
    var last = full[full.length - 1];
    if (last) {
      if (last.floor === tail.floor && Math.hypot(last.x - tail.x, last.y - tail.y) < 0.01) {
        full[full.length - 1] = Object.assign({}, last, { floor: tail.floor });
      } else {
        full.push(tail);
      }
    }

    // 按楼层切分 + 记录换乘点；同时生成精准图像素坐标段（routeSegsPx）
    var segs = {}, transfers = {}, trans = [];
    var segsPx = {}, transfersPx = {};
    var usePx = hasGeo(state.buildingId, end.floor);
    full.forEach(function (pt, i) {
      if (!segs[pt.floor]) segs[pt.floor] = [];
      segs[pt.floor].push({ x: pt.x, y: pt.y });
      // 像素点：优先取该楼层已标定的走廊节点坐标
      var pp = null;
      if (geo) {
        var gmap = geo.getNodes(pt.floor);
        if (gmap && pt.nodeId) {
          var nm = pt.nodeId.split(':')[1];
          if (gmap[nm]) pp = { x: gmap[nm][0], y: gmap[nm][1] };
        }
        if (!pp && pt.floor === state.myPos.floor && i === 0) {
          var dp = geo.defaultPos[pt.floor];
          if (dp) pp = { x: dp[0], y: dp[1] };
        }
      }
      if (!segsPx[pt.floor]) segsPx[pt.floor] = [];
      segsPx[pt.floor].push(pp || { x: pt.x, y: pt.y, _fallback: true });
      if (i > 0 && full[i - 1].floor !== pt.floor) {
        var link = findVerticalLink(full[i - 1], pt);
        trans.push({ from: full[i - 1].floor, to: pt.floor, via: link.name });
        if (!transfers[full[i - 1].floor]) transfers[full[i - 1].floor] = [];
        if (!transfers[pt.floor]) transfers[pt.floor] = [];
        transfers[full[i - 1].floor].push({ x: full[i - 1].x, y: full[i - 1].y, label: link.name });
        transfers[pt.floor].push({ x: pt.x, y: pt.y, label: link.name });
        // 像素坐标换乘点
        var ppPrev = segsPx[full[i - 1].floor] && segsPx[full[i - 1].floor].slice(-1)[0];
        var ppCur = segsPx[pt.floor] && segsPx[pt.floor].slice(-1)[0];
        if (!transfersPx[full[i - 1].floor]) transfersPx[full[i - 1].floor] = [];
        if (!transfersPx[pt.floor]) transfersPx[pt.floor] = [];
        transfersPx[full[i - 1].floor].push({ px: ppPrev && !ppPrev._fallback ? ppPrev : null, label: link.name });
        transfersPx[pt.floor].push({ px: ppCur && !ppCur._fallback ? ppCur : null, label: link.name });
      }
    });
    // 首尾两点（房间门口）在像素坐标系里落到其挂接走廊节点，避免悬空
    if (usePx) {
      Object.keys(segsPx).forEach(function (fl) {
        var arr = segsPx[fl];
        if (!arr || arr.length < 2) return;
        // 若首/尾标记为 fallback，尝试用相邻已知像素点吸附
        if (arr[0]._fallback && arr[1] && !arr[1]._fallback) { arr[0] = { x: arr[1].x, y: arr[1].y }; }
        var last = arr[arr.length - 1], prev = arr[arr.length - 2];
        if (last._fallback && prev && !prev._fallback) { arr[arr.length - 1] = { x: prev.x, y: prev.y }; }
      });
    }

    var dist = res.dist;
    if (full.length > 1) {
      dist += Math.hypot(full[0].x - full[1].x, full[0].y - full[1].y);
      dist += Math.hypot(full[full.length - 1].x - full[full.length - 2].x,
        full[full.length - 1].y - full[full.length - 2].y);
    }
    var floors = [];
    full.forEach(function (p) { if (floors.indexOf(p.floor) < 0) floors.push(p.floor); });

    state.fullPath = full;
    state.routeSegs = segs;
    state.routeSegsPx = segsPx;
    state.routeTransfers = transfers;
    state.routeTransfersPx = transfersPx;
    state.routeFloors = floors;
    state.routeInfo = {
      distText: Math.round(dist) + ' 米',
      timeText: formatDuration(dist),
      floorText: floors.join(' → '),
      fromText: state.startKey ? state.targetByKey[state.startKey].label : '我的位置',
      toText: state.targetByKey[state.endKey].label,
      crossText: trans.length ? trans.map(function (t) { return t.from + '→' + t.to + ' · ' + t.via; }).join('　') : '',
      crossCount: trans.length
    };
    // 跨楼层时自动跳到终点层，直接看到终点位置
    if (floors.length > 1) state.currentFloor = end.floor;
    else if (floors.indexOf(state.currentFloor) < 0) state.currentFloor = end.floor;
    // 精准图已重新标定节点坐标，路线可直接贴合叠加，无需切换视图
    renderAll();
  }

  function findVerticalLink(prev, pt) {
    var D = state.D;
    if (prev.nodeId && pt.nodeId) {
      var hit = D.VERTICAL_LINKS.find(function (l) {
        return (l.a === prev.nodeId && l.b === pt.nodeId) || (l.b === prev.nodeId && l.a === pt.nodeId);
      });
      if (hit) return hit;
    }
    var hit2 = D.VERTICAL_LINKS.find(function (l) {
      var fa = l.a.split(':')[0], fb = l.b.split(':')[0];
      return (fa === prev.floor && fb === pt.floor) || (fb === prev.floor && fa === pt.floor);
    });
    return hit2 || { name: '楼梯', kind: 'stairs' };
  }

  function formatDuration(dist) {
    var sec = dist / SPEED;
    if (sec < 60) return Math.max(10, Math.round(sec / 5) * 5) + ' 秒';
    var m = sec / 60;
    return (m < 10 ? Math.round(m * 10) / 10 : Math.round(m)) + ' 分钟';
  }

  function clearRoute() {
    state.fullPath = null;
    state.routeSegs = null;
    state.routeSegsPx = null;
    state.routeTransfers = null;
    state.routeTransfersPx = null;
    state.routeFloors = [];
    state.routeInfo = null;
  }

  /* ---------------------------------------------------------------------
   * 搜索（照抄小程序 buildSearch）
   * ------------------------------------------------------------------- */
  function buildSearch(raw) {
    var q = String(raw || '').toLowerCase().replace(/\s+/g, '');
    var qNoR = q.replace(/^r/, '');
    var aliases = {
      toilet: ['厕所', '洗手间', 'wc', '卫生间'],
      stairs: ['楼梯', '台阶', '扶梯'],
      entrance: ['出入口', '入口', '大门', '正门', '主入口', '门', 'gate', 'exit']
    };
    var D = state.D, results = [], seen = {};
    function push(item) { if (seen[item.key]) return; seen[item.key] = true; results.push(item); }
    state.floorIds.forEach(function (f) {
      var F = D.FLOORS[f];
      F.rooms.forEach(function (r) {
        var idLower = r.id.toLowerCase();
        var hay = (r.id + ' ' + (r.group || '') + ' ' + (r.en || '') + ' ' + (r.range || '') + ' ' + F.name + ' ' + f).toLowerCase().replace(/\s+/g, '');
        var hit = hay.indexOf(q) >= 0 ||
          (qNoR && idLower.indexOf('r' + qNoR) >= 0) ||
          (qNoR && idLower.indexOf(qNoR) >= 0);
        if (!hit) return;
        var meta = D.CAT_META[r.cat] || D.CAT_META.classroom;
        push({ key: f + ':room:' + r.id, floor: f, idShort: r.id.replace(/^R/i, ''),
          name: r.group || r.id, meta: meta.en + ' · ' + F.name, fill: meta.fill, stroke: meta.stroke });
      });
      (F.pois || []).forEach(function (p) {
        var list = aliases[p.kind] || [];
        var hay = ((p.label || p.name) + ' ' + (p.en || '') + ' ' + list.join(' ') + ' ' + F.name + ' ' + f).toLowerCase().replace(/\s+/g, '');
        if (hay.indexOf(q) < 0) return;
        var meta = D.POI_META[p.kind] || D.POI_META.toilet;
        push({ key: f + ':poi:' + p.id, floor: f, idShort: p.label || p.name,
          name: '楼层设施', meta: meta.en + ' · ' + F.name, fill: meta.fill, stroke: '#FFFFFF' });
      });
    });
    results.sort(function (a, b) {
      var ai = a.idShort.toLowerCase() === q.replace(/^r/, '') ? -1 : 0;
      var bi = b.idShort.toLowerCase() === q.replace(/^r/, '') ? -1 : 0;
      if (ai !== bi) return ai - bi;
      if (a.floor !== b.floor) return state.floorIds.indexOf(a.floor) - state.floorIds.indexOf(b.floor);
      return a.idShort.localeCompare(b.idShort);
    });
    return results.slice(0, 40);
  }

  /* ---------------------------------------------------------------------
   * 渲染
   * ------------------------------------------------------------------- */
  function renderAll() {
    renderHeader();
    renderFloorTabs();
    renderSidebar();
    renderMap();
    renderRouteCard();
  }

  function renderHeader() {
    var info = registry.getPublicBuilding(state.buildingId);
    $('#buildingSelect').value = state.buildingId;
    $('#buildingName').textContent = info.name;
    $('#buildingMeta').textContent = info.summary + ' · ' + info.intro;
    var startTxt = state.startKey ? state.targetByKey[state.startKey].label : '我的位置';
    var endTxt = state.endKey ? state.targetByKey[state.endKey].label : '未选择';
    $('#startChip').textContent = startTxt;
    $('#endChip').textContent = endTxt;
    document.title = info.short + ' · 校园楼内导航';
  }

  function renderFloorTabs() {
    var D = state.D;
    $('#floorTabs').innerHTML = state.floorIds.map(function (f) {
      var onRoute = state.routeFloors.indexOf(f) >= 0;
      var active = f === state.currentFloor;
      var cls = 'floor-tab' + (active ? ' active' : '') + (onRoute ? ' on-route' : '');
      return '<button class="' + cls + '" data-floor="' + f + '">' +
        esc(f) + '<span class="floor-name">' + esc(D.FLOORS[f].name) + '</span>' +
        (onRoute ? '<i class="route-dot"></i>' : '') + '</button>';
    }).join('');
  }

  function renderSidebar() {
    var D = state.D, f = state.currentFloor;
    // 搜索结果
    var results = state.query ? buildSearch(state.query) : null;
    if (results) {
      $('#searchResults').innerHTML = results.length
        ? results.map(function (r) {
            return '<button class="result-item" data-target="' + esc(r.key) + '">' +
              '<span class="swatch" style="background:' + esc(r.fill) + ';border-color:' + esc(r.stroke) + '"></span>' +
              '<span class="result-main"><b>' + esc(r.idShort) + '</b><small>' + esc(r.name) + '</small></span>' +
              '<span class="result-meta">' + esc(r.floor) + '</span></button>';
          }).join('')
        : '<div class="empty-hint">没有匹配的房间或设施</div>';
      $('#searchResults').style.display = 'block';
    } else {
      $('#searchResults').style.display = 'none';
    }

    // 分类过滤
    var cats = [['all', '全部']].concat(D.CAT_ORDER.map(function (k) {
      return [k, D.CAT_META[k].short];
    }));
    $('#catFilters').innerHTML = cats.map(function (c) {
      return '<button class="cat-chip' + (state.filterCat === c[0] ? ' active' : '') +
        '" data-cat="' + c[0] + '">' + esc(c[1]) + '</button>';
    }).join('');

    // 本层房间分组索引
    var groups = (D.ROOM_GROUPS[f] || []).filter(function (g) {
      return state.filterCat === 'all' || g.cat === state.filterCat;
    });
    $('#groupList').innerHTML = groups.map(function (g) {
      var meta = D.CAT_META[g.cat] || D.CAT_META.classroom;
      var rooms = g.ids.map(function (id) {
        var key = f + ':room:' + id;
        var active = (key === state.endKey) ? ' picked' : '';
        return '<button class="room-chip' + active + '" data-target="' + esc(key) + '">' +
          esc(id.replace(/^R/i, '')) + '</button>';
      }).join('');
      return '<div class="group"><div class="group-head">' +
        '<span class="swatch" style="background:' + esc(meta.fill) + ';border-color:' + esc(meta.stroke) + '"></span>' +
        '<span>' + esc(g.name) + '</span><small>' + esc(g.range) + '</small></div>' +
        '<div class="room-grid">' + rooms + '</div></div>';
    }).join('') || '<div class="empty-hint">本层该类别暂无房间</div>';

    // POI 列表
    var pois = D.FLOORS[f].pois || [];
    $('#poiList').innerHTML = pois.map(function (p) {
      var meta = D.POI_META[p.kind] || D.POI_META.toilet;
      var key = f + ':poi:' + p.id;
      var active = (key === state.endKey) ? ' picked' : '';
      return '<button class="poi-chip' + active + '" data-target="' + esc(key) + '">' +
        '<span class="poi-dot" style="background:' + esc(meta.fill) + '">' + esc(meta.short) + '</span>' +
        esc(p.label || p.name) + '</button>';
    }).join('');
  }

  // 地图分发器：有精准图的楼栋可在「精准图 / 导航示意图」间切换
  function renderMap() {
    var sw = $('#viewSwitch');
    if (PHOTO_BUILDINGS[state.buildingId]) {
      sw.style.display = 'flex';
      sw.querySelectorAll('.view-btn').forEach(function (b) {
        b.classList.toggle('active', b.getAttribute('data-mode') === state.mapMode);
      });
    } else {
      sw.style.display = 'none';
      state.mapMode = 'diagram';
    }
    if (state.mapMode === 'photo') renderPhotoMap();
    else renderDiagramMap();
  }

  // 精准平面图：2026 实测图为底，叠加按真实走廊标定的导航路线 / 起终点 / 我的位置
  function renderPhotoMap() {
    var f = state.currentFloor;
    var hasPhoto = PHOTO_BUILDINGS[state.buildingId];
    if (!hasPhoto) { state.mapMode = 'diagram'; renderDiagramMap(); return; }
    var src = 'floorplans/yijiao-' + f.toLowerCase() + '.jpg';
    var gmap = geo ? geo.getNodes(f) : null;
    var GW = geo ? geo.imgW : 1600, GH = geo ? geo.imgH : 1131;
    var ov = []; // 路线等标记层（位于热区之上）
    var hits = []; // 房间/设施可点击热区层（位于图与路线之间）

    // —— 整块房间可点击：用贴合真实房间框的彩色块覆盖原图上的房号文字 ——
    // 矩形来自 geo.roomRects（按精准图 1600×1131 逐间标定），块本身即热区：
    //   1) 高不透明浅色块盖住底图上印刷的房号/文字 → 视觉上等于“删掉原文字”
    //   2) 房号写回块中央，配色沿用示意图的类别配色
    //   3) 点击范围为整个房间矩形，而非中心小标签
    var roomMap = geo && geo.rooms ? (geo.rooms[f] || {}) : {};
    var rectMap = geo && geo.roomRects ? (geo.roomRects[f] || {}) : {};
    var D = state.D;
    Object.keys(roomMap).forEach(function (rid) {
      var rc = roomMap[rid];
      var rect = rectMap[rid];
      var key = f + ':room:' + rid;
      var sel = (key === state.selectedKey) ? ' selected' : '';
      var endp = (key === state.endKey) ? ' route-end' : '';
      var startp = (key === state.startKey) ? ' route-start' : '';
      var r = D.FLOORS[f].rooms.filter(function (x) { return x.id === rid; })[0];
      var cat = r ? r.cat : 'classroom';
      var meta = (D.CAT_META[cat] || D.CAT_META.classroom);
      var short = rid.replace(/^R/, '');
      // 矩形兜底：没有标定矩形时退回中心小标签
      var x, y, w, h;
      if (rect) { x = rect[0]; y = rect[1]; w = rect[2]; h = rect[3]; }
      else { x = rc[0] - 26; y = rc[1] - 18; w = 52; h = 36; }
      var fs = Math.max(9, Math.min(19, Math.round(Math.min(w, h) * 0.30), Math.floor((w - 10) / (Math.max(2, short.length) * 0.62))));
      hits.push('<g class="room' + sel + endp + startp + '" data-target="' + esc(key) + '" role="button" tabindex="0">' +
        '<title>' + esc(rid) + (r && r.group ? ' · ' + esc(r.group) : '') + '</title>' +
        '<rect x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + w.toFixed(1) + '" height="' + h.toFixed(1) + '" rx="4" ' +
          'fill="' + esc(meta.fill) + '" fill-opacity="0.96" stroke="' + esc(meta.stroke) + '" stroke-width="1.8"/>' +
        '<text x="' + (x + w / 2).toFixed(1) + '" y="' + (y + h / 2).toFixed(1) + '" text-anchor="middle" dominant-baseline="central" ' +
          'font-size="' + fs + '" font-weight="700" fill="' + esc(meta.ink || '#173E7C') + '" ' +
          'stroke="#FFFFFF" stroke-width="2.6" paint-order="stroke" pointer-events="none">' + esc(short) + '</text></g>');
    });

    // —— 可点击设施热区（楼梯 / 卫生间 / 出入口）——
    var poiMap = geo && geo.pois ? (geo.pois[f] || {}) : {};
    Object.keys(poiMap).forEach(function (pid) {
      var pc = poiMap[pid];
      var key = f + ':poi:' + pid;
      var sel = (key === state.selectedKey) ? ' selected' : '';
      var endp = (key === state.endKey) ? ' route-end' : '';
      hits.push('<g class="poi' + sel + endp + '" data-target="' + esc(key) + '" role="button" tabindex="0">' +
        '<title>' + esc(pid) + '</title>' +
        '<rect x="' + (pc[0] - 15).toFixed(1) + '" y="' + (pc[1] - 15).toFixed(1) + '" width="30" height="30" rx="7" ' +
          'fill="#FFB300" fill-opacity="0.55" stroke="#fff" stroke-width="1.6"/></g>');
    });

    // 路线高亮（当前楼层段，像素坐标）
    var seg = state.routeSegsPx && state.routeSegsPx[f];
    if (seg && seg.length > 1) {
      var rp = seg.map(function (p) { return p.x.toFixed(1) + ',' + p.y.toFixed(1); }).join(' ');
      ov.push('<polyline points="' + rp + '" fill="none" stroke="#FFFFFF" stroke-width="16" stroke-linecap="round" stroke-linejoin="round" opacity="0.9"/>');
      ov.push('<polyline points="' + rp + '" fill="none" stroke="#F0322B" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>');
      // 首末圆点
      var p0 = seg[0], pN = seg[seg.length - 1];
      ov.push('<circle cx="' + p0.x.toFixed(1) + '" cy="' + p0.y.toFixed(1) + '" r="8" fill="#3478F6" stroke="#FFF" stroke-width="3"/>');
      ov.push('<circle cx="' + pN.x.toFixed(1) + '" cy="' + pN.y.toFixed(1) + '" r="9" fill="#F0322B" stroke="#FFF" stroke-width="3"/>');
    }
    // 换乘标记（楼梯）
    ((state.routeTransfersPx || {})[f] || []).forEach(function (tr) {
      var pp = tr.px || null;
      if (!pp && gmap) pp = null;
      if (pp) {
        ov.push('<circle cx="' + pp.x.toFixed(1) + '" cy="' + pp.y.toFixed(1) + '" r="14" fill="#7B1FA2" stroke="#FFF" stroke-width="3"/>' +
          '<text x="' + pp.x.toFixed(1) + '" y="' + (pp.y + 5).toFixed(1) + '" text-anchor="middle" font-size="13" font-weight="700" fill="#FFF">梯</text>');
      }
    });
    // 我的位置蓝点
    if (state.myPos && state.myPos.floor === f && gmap) {
      var mp = geo.defaultPos[f];
      if (mp) {
        ov.push('<g><circle cx="' + mp[0] + '" cy="' + mp[1] + '" r="20" fill="rgba(52,120,246,0.28)"/>' +
          '<circle cx="' + mp[0] + '" cy="' + mp[1] + '" r="10" fill="#3478F6" stroke="#FFF" stroke-width="3"/>' +
          '<text x="' + (mp[0] + 16) + '" y="' + (mp[1] - 12) + '" font-size="16" font-weight="700" fill="#12457A" stroke="#FFF" stroke-width="3" paint-order="stroke">我的位置</text></g>');
      }
    }

    var hitsSvg = hits.length
      ? '<svg class="geo-hits" viewBox="0 0 ' + GW + ' ' + GH + '" preserveAspectRatio="xMidYMid meet">' + hits.join('') + '</svg>'
      : '';
    var markSvg = ov.length
      ? '<svg class="geo-overlay" viewBox="0 0 ' + GW + ' ' + GH + '" preserveAspectRatio="xMidYMid meet">' + ov.join('') + '</svg>'
      : '';
    $('#map').innerHTML =
      '<div class="photo-map"><div class="geo-stage">' +
        '<img src="' + src + '" alt="一教 ' + f + ' 精准平面图（2026年4月版）">' +
        hitsSvg + markSvg +
      '</div></div>' +
      '<div class="photo-tip">点击图上房间设为终点 · 2026精准图 1:150' +
        (seg && seg.length > 1 ? '　｜　红线为导航路线' : '') + '</div>';
  }

  // 从数据渲染整层 SVG（底图 + 路线高亮 + 我的位置），坐标与底图同一变换
  function renderDiagramMap() {
    var D = state.D, f = state.currentFloor, F = D.FLOORS[f];
    var t = transform(F);
    var out = [];
    out.push('<svg viewBox="0 0 ' + VW + ' ' + VH + '" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="' + esc(D.BUILDING.name) + ' ' + f + ' 平面图">');
    out.push('<rect width="' + VW + '" height="' + VH + '" fill="#EEF3F8"/>');
    out.push('<rect x="24" y="24" width="1272" height="892" rx="24" fill="#FFFFFF" stroke="#D6E1EF"/>');
    out.push('<text x="54" y="66" font-size="28" font-weight="700" fill="#173E7C">' + esc(D.BUILDING.short) + ' · ' + esc(f) + ' ' + esc(F.name) + '</text>');
    out.push('<text x="360" y="65" font-size="15" fill="#708399">' + esc(F.sub || '') + ' · ' + F.rooms.length + ' 间</text>');

    // 楼体轮廓
    var fr = t.fr;
    var outline = F.outline && F.outline.length
      ? F.outline
      : [[fr.x1, fr.y1], [fr.x2, fr.y1], [fr.x2, fr.y2], [fr.x1, fr.y2]];
    var pts = outline.map(function (p) { return t.x(p[0]).toFixed(1) + ',' + t.y(p[1]).toFixed(1); }).join(' ');
    out.push('<polygon points="' + pts + '" fill="#FCFDFF" stroke="#1B3554" stroke-width="3" stroke-linejoin="round"/>');

    // 不可达区域
    (F.voids || []).forEach(function (v) {
      var x = t.x(v.x1), y = t.y(v.y1), w = (v.x2 - v.x1) * t.S, h = (v.y2 - v.y1) * t.S;
      if (w <= 0 || h <= 0) return;
      out.push('<rect x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + w.toFixed(1) + '" height="' + h.toFixed(1) + '" fill="#EDF1F7" stroke="#9FB0C2" stroke-width="1" stroke-dasharray="6 5"/>');
      out.push('<text x="' + (x + w / 2).toFixed(1) + '" y="' + (y + h / 2).toFixed(1) + '" text-anchor="middle" font-size="15" fill="#8A97A5">' + esc(v.label || '') + '</text>');
    });

    // 中庭
    if (F.courtyard) {
      var c = F.courtyard;
      out.push('<rect x="' + t.x(c.x1).toFixed(1) + '" y="' + t.y(c.y1).toFixed(1) + '" width="' + ((c.x2 - c.x1) * t.S).toFixed(1) + '" height="' + ((c.y2 - c.y1) * t.S).toFixed(1) + '" fill="#E8F1DF" stroke="#C9DCC0"/>');
      out.push('<text x="' + t.x((c.x1 + c.x2) / 2).toFixed(1) + '" y="' + t.y((c.y1 + c.y2) / 2).toFixed(1) + '" text-anchor="middle" font-size="26" fill="#7FA36B">' + esc(c.label || '中 庭') + '</text>');
    }

    // 走廊
    var cw = (D.CORRIDOR_HALF_WIDTH * 2 + 0.3) * t.S;
    var cwInner = (D.CORRIDOR_HALF_WIDTH * 2 - 0.4) * t.S;
    (F.chains || []).forEach(function (chain) {
      var p = chain.map(function (id) { return t.x(F.nodes[id][0]).toFixed(1) + ',' + t.y(F.nodes[id][1]).toFixed(1); }).join(' ');
      out.push('<polyline points="' + p + '" fill="none" stroke="#D5E2F0" stroke-width="' + cw.toFixed(1) + '" stroke-linecap="round" stroke-linejoin="round"/>');
      out.push('<polyline points="' + p + '" fill="none" stroke="#F8FBFF" stroke-width="' + cwInner.toFixed(1) + '" stroke-linecap="round" stroke-linejoin="round"/>');
    });

    // 房间块
    F.rooms.forEach(function (r) {
      var m = D.CAT_META[r.cat] || D.CAT_META.classroom;
      var x = t.x(r.cx - r.w / 2), y = t.y(r.cy - r.h / 2);
      var w = r.w * t.S, h = r.h * t.S;
      var key = f + ':room:' + r.id;
      var sel = (key === state.selectedKey) ? ' selected' : '';
      var endp = (key === state.endKey) ? ' route-end' : '';
      out.push('<g class="room' + sel + endp + '" data-target="' + esc(key) + '" role="button" tabindex="0">' +
        '<title>' + esc(r.id) + ' · ' + esc(r.group || '') + '</title>' +
        '<rect x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + w.toFixed(1) + '" height="' + h.toFixed(1) + '" rx="4" fill="' + esc(m.fill) + '" stroke="' + esc(m.stroke) + '" stroke-width="1.4"/></g>');
    });

    // POI
    (F.pois || []).forEach(function (p) {
      var m = D.POI_META[p.kind] || D.POI_META.toilet;
      var x = t.x(p.cx), y = t.y(p.cy);
      var key = f + ':poi:' + p.id;
      var sel = (key === state.selectedKey) ? ' selected' : '';
      out.push('<g class="poi' + sel + '" data-target="' + esc(key) + '" role="button" tabindex="0">' +
        '<title>' + esc(p.label || p.name) + '</title>' +
        '<rect x="' + (x - 14).toFixed(1) + '" y="' + (y - 14).toFixed(1) + '" width="28" height="28" rx="7" fill="' + esc(m.fill) + '" stroke="' + (p.kind === 'stairs' ? '#7A5C00' : '#FFFFFF') + '" stroke-width="1.5"/>' +
        '<text x="' + x.toFixed(1) + '" y="' + (y + 4).toFixed(1) + '" text-anchor="middle" font-size="10" font-weight="700" fill="' + (p.kind === 'stairs' ? '#7A5C00' : '#FFFFFF') + '" pointer-events="none">' + esc(m.short) + '</text></g>');
    });

    // 房间号文字（最后画，避免被遮挡；不接收点击）
    F.rooms.forEach(function (r) {
      var m = D.CAT_META[r.cat] || D.CAT_META.classroom;
      var x = t.x(r.cx - r.w / 2), y = t.y(r.cy - r.h / 2);
      var w = r.w * t.S, h = r.h * t.S;
      var idText = r.id.replace(/^R/, '');
      var parts = idText.split('-');
      var lines = (w / Math.max(idText.length * 0.62, 1) < 11 && parts.length > 1 && parts.every(function (p) { return p.length > 0 && p.length <= 4; }))
        ? parts : [idText];
      var chars = Math.max.apply(null, lines.map(function (s) { return s.length; }));
      var fs = Math.min(15, w / Math.max(chars * 0.62, 1), h / (lines.length * 1.15));
      var lineH = fs * 1.15;
      var startY = t.y(r.cy) - (lines.length - 1) * lineH / 2 + fs * 0.35;
      lines.forEach(function (s, i) {
        out.push('<text x="' + t.x(r.cx).toFixed(1) + '" y="' + (startY + i * lineH).toFixed(1) + '" text-anchor="middle" font-size="' + fs.toFixed(1) + '" font-weight="600" fill="' + esc(m.ink) + '" pointer-events="none">' + esc(s) + '</text>');
      });
    });

    // 路线高亮（当前楼层段）
    if (state.routeSegs && state.routeSegs[f] && state.routeSegs[f].length > 1) {
      var rp = state.routeSegs[f].map(function (p) { return t.x(p.x).toFixed(1) + ',' + t.y(p.y).toFixed(1); }).join(' ');
      out.push('<polyline class="route-line-halo" points="' + rp + '" fill="none" stroke="#FFFFFF" stroke-width="12" stroke-linecap="round" stroke-linejoin="round"/>');
      out.push('<polyline class="route-line" points="' + rp + '" fill="none" stroke="#EA4335" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>');
    }
    // 换乘标记
    ((state.routeTransfers || {})[f] || []).forEach(function (tr) {
      var x = t.x(tr.x), y = t.y(tr.y);
      out.push('<g><circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="15" fill="#EA4335" stroke="#FFFFFF" stroke-width="2"/>' +
        '<text x="' + x.toFixed(1) + '" y="' + (y + 5).toFixed(1) + '" text-anchor="middle" font-size="14" fill="#FFFFFF" pointer-events="none">梯</text></g>');
    });

    // 我的位置蓝点
    if (state.myPos && state.myPos.floor === f) {
      var mx = t.x(state.myPos.x), my = t.y(state.myPos.y);
      out.push('<g><circle cx="' + mx.toFixed(1) + '" cy="' + my.toFixed(1) + '" r="18" fill="rgba(52,120,246,0.25)"/>' +
        '<circle cx="' + mx.toFixed(1) + '" cy="' + my.toFixed(1) + '" r="9" fill="#3478F6" stroke="#FFFFFF" stroke-width="2.5"/>' +
        '<text x="' + (mx + 16).toFixed(1) + '" y="' + (my - 12).toFixed(1) + '" font-size="14" font-weight="600" fill="#1B3554" pointer-events="none">我的位置</text></g>');
    }

    // 图例
    out.push('<line x1="54" y1="866" x2="1266" y2="866" stroke="#E5EBF2"/>');
    var lx = 58;
    D.CAT_ORDER.forEach(function (key) {
      var m = D.CAT_META[key];
      out.push('<rect x="' + lx + '" y="884" width="15" height="15" rx="3" fill="' + esc(m.fill) + '" stroke="' + esc(m.stroke) + '"/>' +
        '<text x="' + (lx + 22) + '" y="897" font-size="13" fill="#52677E">' + esc(m.label) + '</text>');
      lx += 154;
    });
    out.push('<text x="1260" y="897" text-anchor="end" font-size="12" fill="#8A97A5">导航示意重绘 · 非测绘成果 · 房间位置以现场为准</text>');
    out.push('</svg>');
    $('#map').innerHTML = out.join('');
  }

  function renderRouteCard() {
    var card = $('#routeCard');
    if (!state.routeInfo) { card.style.display = 'none'; return; }
    var ri = state.routeInfo;
    card.style.display = 'block';
    $('#riDist').textContent = ri.distText;
    $('#riTime').textContent = ri.timeText;
    $('#riFloor').textContent = ri.floorText;
    $('#riFrom').textContent = ri.fromText;
    $('#riTo').textContent = ri.toText;
    var cross = $('#riCross');
    if (ri.crossCount) { cross.style.display = 'block'; cross.textContent = '换乘 ' + ri.crossCount + ' 次：' + ri.crossText; }
    else cross.style.display = 'none';
  }

  /* ---------------------------------------------------------------------
   * 交互动作
   * ------------------------------------------------------------------- */
  function selectTarget(key) {
    var t = state.targetByKey[key];
    if (!t) return;
    state.selectedKey = key;
    if (t.floor !== state.currentFloor) state.currentFloor = t.floor;
    renderFloorTabs();
    renderSidebar();
    renderMap();
    showDetailCard(t);
  }

  function showDetailCard(t) {
    var D = state.D, F = D.FLOORS[t.floor], box = $('#detailCard');
    var title, name, meta, fill, stroke;
    if (t.type === 'room') {
      var m = D.CAT_META[t.obj.cat] || D.CAT_META.classroom;
      title = t.obj.id; name = t.obj.group || t.obj.id;
      meta = t.floor + ' ' + F.name + ' · ' + (m.en || '') + (t.obj.range && t.obj.range !== t.obj.id ? ' · ' + t.obj.range : '');
      fill = m.fill; stroke = m.stroke;
    } else {
      var pm = D.POI_META[t.obj.kind] || D.POI_META.toilet;
      title = t.obj.label || t.obj.name; name = pm.en || '';
      meta = t.floor + ' ' + F.name + ' · 楼层设施';
      fill = pm.fill; stroke = '#FFFFFF';
    }
    $('#detailTitle').textContent = title;
    $('#detailName').textContent = name;
    $('#detailMeta').textContent = meta;
    $('#detailSwatch').style.background = fill;
    $('#detailSwatch').style.borderColor = stroke;
    box.style.display = 'block';
  }

  function closeDetail() {
    $('#detailCard').style.display = 'none';
    state.selectedKey = '';
    renderSidebar();
    renderMap();
  }

  function setStart(key) {
    if (key === state.endKey) { showToast('起点与终点不能相同'); return; }
    state.startKey = key;
    var t = state.targetByKey[key];
    var p = targetPoint(t);
    state.myPos = { x: p.x, y: p.y, floor: t.floor };
    state.selectedKey = '';
    $('#detailCard').style.display = 'none';
    tryRoute();
  }

  function setEnd(key) {
    if (key === state.startKey) { showToast('起点与终点不能相同'); return; }
    state.endKey = key;
    state.selectedKey = '';
    $('#detailCard').style.display = 'none';
    tryRoute();
  }

  function clearAll() {
    state.startKey = '';
    state.endKey = '';
    state.selectedKey = '';
    var active = registry.getBuilding(state.buildingId);
    state.myPos = Object.assign({}, active.data.DEFAULT_POS);
    state.currentFloor = defaultFloor();
    state.query = '';
    $('#searchInput').value = '';
    $('#detailCard').style.display = 'none';
    clearRoute();
    renderAll();
  }

  var toastTimer = null;
  function showToast(msg) {
    var el = $('#toast');
    el.textContent = msg;
    el.style.display = 'block';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.style.display = 'none'; }, 1800);
  }

  /* ---------------------------------------------------------------------
   * 事件绑定
   * ------------------------------------------------------------------- */
  function bind() {
    // 楼栋下拉
    $('#buildingSelect').innerHTML = registry.BUILDINGS.map(function (b) {
      return '<option value="' + esc(b.id) + '">' + esc(b.short) + ' · ' + esc(b.code) + '</option>';
    }).join('');
    $('#buildingSelect').addEventListener('change', function (e) { loadBuilding(e.target.value); });

    // 视图切换（精准图 / 导航示意图）
    $('#viewSwitch').addEventListener('click', function (e) {
      var b = e.target.closest('[data-mode]');
      if (!b) return;
      state.mapMode = b.getAttribute('data-mode');
      $('#detailCard').style.display = 'none';
      state.selectedKey = '';
      renderMap();
    });

    // 楼层标签
    $('#floorTabs').addEventListener('click', function (e) {
      var b = e.target.closest('[data-floor]');
      if (!b) return;
      state.currentFloor = b.getAttribute('data-floor');
      state.selectedKey = '';
      $('#detailCard').style.display = 'none';
      renderFloorTabs(); renderSidebar(); renderMap();
    });

    // 搜索
    $('#searchInput').addEventListener('input', function (e) {
      state.query = e.target.value.trim();
      renderSidebar();
    });
    $('#searchClear').addEventListener('click', function () {
      state.query = ''; $('#searchInput').value = ''; renderSidebar();
    });

    // 分类过滤
    $('#catFilters').addEventListener('click', function (e) {
      var b = e.target.closest('[data-cat]');
      if (!b) return;
      state.filterCat = b.getAttribute('data-cat');
      renderSidebar();
    });

    // 侧栏里所有 data-target（搜索结果 / 房间 / POI）→ 直接设为终点
    $('#sidebar').addEventListener('click', function (e) {
      var b = e.target.closest('[data-target]');
      if (b) setEnd(b.getAttribute('data-target'));
    });

    // 地图点击房间/POI → 查看详情卡
    $('#map').addEventListener('click', function (e) {
      var g = e.target.closest('[data-target]');
      if (g) selectTarget(g.getAttribute('data-target'));
    });
    $('#map').addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      var g = e.target.closest('[data-target]');
      if (g) { e.preventDefault(); selectTarget(g.getAttribute('data-target')); }
    });

    // 详情卡按钮
    $('#btnSetStart').addEventListener('click', function () {
      if (state.selectedKey) setStart(state.selectedKey);
    });
    $('#btnSetEnd').addEventListener('click', function () {
      if (state.selectedKey) setEnd(state.selectedKey);
    });
    $('#detailClose').addEventListener('click', closeDetail);

    // 路线卡清除 / 交换
    $('#btnClear').addEventListener('click', clearAll);
    $('#btnSwap').addEventListener('click', function () {
      if (!state.startKey || !state.endKey) { showToast('请先选择起点和终点'); return; }
      var s = state.startKey, e2 = state.endKey;
      state.startKey = e2;
      var t = state.targetByKey[e2], p = targetPoint(t);
      state.myPos = { x: p.x, y: p.y, floor: t.floor };
      state.endKey = s;
      tryRoute();
    });

    // 定位到我的位置
    $('#btnLocate').addEventListener('click', function () {
      if (!state.myPos) return;
      state.currentFloor = state.myPos.floor;
      renderFloorTabs(); renderMap();
      showToast('我的位置 · ' + state.myPos.floor);
    });
  }

  // 启动
  bind();
  loadBuilding(registry.DEFAULT_BUILDING_ID);
})();
