/* ==========================================================
   SmartWay · движок маршрутов
   SW.geometry(venue)                     -> считает координаты помещений
   SW.graph(venue)                        -> граф: узлы, рёбра, места
   SW.findRoute(venue, fromId, toId, mode)-> маршрут с шагами
        mode: "auto" | "stairs" | "elevator"
   Маршрут идёт через несколько этажей: между этажами рёбра
   типа "stairs" или "elevator" (вертикальные).
   ========================================================== */
(function () {
  "use strict";
  var SW = (window.SW = window.SW || {});

  var SLOTS = [{ x: 40, w: 170 }, { x: 230, w: 200 }, { x: 450, w: 150 }];
  var DOOR_X = [125, 330, 525];
  var CORRIDOR = { x: 20, y: 175, w: 600, h: 50 };
  var CORRIDOR_Y = 200;
  var SCALE = 0.15;          // метров на условную единицу карты
  var WALK_SPEED = 1.3;      // м/с
  // cost: «цена» этажа при выборе кратчайшего пути (в метрах), sec: реальное время
  var VERT = {
    stairs:   { cost: 14, sec: 25 },
    elevator: { cost: 26, sec: 45 }
  };

  SW.PLAN = { slots: SLOTS, doorX: DOOR_X, corridor: CORRIDOR, corridorY: CORRIDOR_Y, viewBox: [0, 0, 640, 400] };

  function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }

  /* ---------- геометрия помещений ---------- */
  SW.geometry = function (venue) {
    if (venue._geo) return venue;
    venue.floors.forEach(function (fl) {
      fl.rooms.forEach(function (r) {
        var s = SLOTS[r.slot], top = r.row === "top";
        r.x = s.x; r.w = s.w;
        r.y = top ? 40 : 225; r.h = 135;
        r.cx = s.x + s.w / 2;
        r.doorY = top ? 175 : 225;
        r.px = r.cx;                 // точка внутри помещения
        r.py = top ? 118 : 282;
        r.labelY = top ? 66 : 322;
      });
    });
    venue._geo = true;
    return venue;
  };

  /* ---------- граф ---------- */
  SW.graph = function (venue) {
    if (venue._g) return venue._g;
    SW.geometry(venue);
    var nodes = {}, adj = {}, places = [], placeMap = {};

    function addNode(id, o) { o.id = id; nodes[id] = o; adj[id] = []; return o; }
    function link(a, b, kind, meters, cost, sec) {
      adj[a].push({ from: a, to: b, kind: kind, meters: meters, cost: cost, sec: sec });
      adj[b].push({ from: b, to: a, kind: kind, meters: meters, cost: cost, sec: sec });
    }

    venue.floors.forEach(function (fl, fi) {
      var spots = [];
      if (fi === 0) spots.push({ x: venue.entranceX, t: "ent" });
      venue.connectors.forEach(function (c) { spots.push({ x: c.x, t: "k", c: c }); });
      DOOR_X.forEach(function (x, si) { spots.push({ x: x, t: "j", slot: si }); });
      spots.sort(function (a, b) { return a.x - b.x; });

      var prev = null;
      spots.forEach(function (s) {
        var n;
        if (s.t === "ent") {
          n = addNode(fi + ":ent", { x: s.x, y: CORRIDOR_Y, floor: fi, kind: "entrance", label: "главного входа" });
        } else if (s.t === "k") {
          n = addNode(fi + ":k:" + s.c.id, {
            x: s.x, y: CORRIDOR_Y, floor: fi, kind: "connector", conn: s.c,
            label: s.c.type === "elevator" ? "лифта" : "лестницы"
          });
        } else {
          var near = fl.rooms.filter(function (r) { return r.slot === s.slot; })
            .map(function (r) { return "«" + r.name + "»"; });
          n = addNode(fi + ":j:" + s.slot, {
            x: s.x, y: CORRIDOR_Y, floor: fi, kind: "junction", slot: s.slot,
            label: near.length ? "поворота у " + near.join(" и ") : "поворота"
          });
        }
        if (prev) link(prev.id, n.id, "walk", dist(prev, n) * SCALE, dist(prev, n) * SCALE, 0);
        prev = n;
      });

      fl.rooms.forEach(function (r) {
        var n = addNode(fi + ":r:" + r.id, { x: r.px, y: r.py, floor: fi, kind: "room", room: r, label: "«" + r.name + "»" });
        var j = nodes[fi + ":j:" + r.slot];
        link(j.id, n.id, "walk", dist(j, n) * SCALE, dist(j, n) * SCALE, 0);
        var p = { id: r.id, name: r.name, sub: r.sub, cat: r.cat, floor: fi, node: n.id, room: r };
        places.push(p); placeMap[p.id] = p;
      });
    });

    // вход — тоже место (можно начать или закончить маршрут)
    var ent = { id: "entrance", name: "Главный вход", sub: "1 этаж", cat: "Сервис", floor: 0, node: "0:ent" };
    places.unshift(ent); placeMap.entrance = ent;

    // вертикальные связи между этажами
    venue.connectors.forEach(function (c) {
      for (var fi = 0; fi < venue.floors.length - 1; fi++) {
        var v = VERT[c.type];
        link(fi + ":k:" + c.id, (fi + 1) + ":k:" + c.id, c.type, 0, v.cost, v.sec);
      }
    });

    venue._g = { nodes: nodes, adj: adj, places: places, placeMap: placeMap };
    return venue._g;
  };

  /* ---------- кратчайший путь ---------- */
  function shortest(g, start, end, mode) {
    var d = {}, prevNode = {}, prevEdge = {}, open = Object.keys(g.nodes);
    open.forEach(function (id) { d[id] = Infinity; });
    d[start] = 0;
    while (open.length) {
      open.sort(function (a, b) { return d[a] - d[b]; });
      var u = open.shift();
      if (d[u] === Infinity || u === end) break;
      g.adj[u].forEach(function (e) {
        if (mode === "stairs" && e.kind === "elevator") return;
        if (mode === "elevator" && e.kind === "stairs") return;
        var nd = d[u] + e.cost;
        if (nd < d[e.to]) { d[e.to] = nd; prevNode[e.to] = u; prevEdge[e.to] = e; }
      });
    }
    if (d[end] === Infinity) return null;
    var path = [end], edges = [];
    while (path[0] !== start) {
      edges.unshift(prevEdge[path[0]]);
      path.unshift(prevNode[path[0]]);
    }
    return { path: path, edges: edges };
  }

  function sgn(v) { return v > 0.001 ? 1 : v < -0.001 ? -1 : 0; }

  // Склеиваем подряд идущие отрезки в одном направлении. Выход из комнаты
  // и вход в комнату — всегда отдельные «ноги».
  function makeLegs(g, nodeIds, breakFirst, breakLast) {
    var legs = [];
    for (var i = 0; i < nodeIds.length - 1; i++) {
      var a = g.nodes[nodeIds[i]], b = g.nodes[nodeIds[i + 1]];
      var dir = { x: sgn(b.x - a.x), y: sgn(b.y - a.y) };
      var len = dist(a, b) * SCALE;
      var last = legs[legs.length - 1];
      var mustBreak = (breakFirst && i === 1) || (breakLast && i === nodeIds.length - 2);
      if (last && !mustBreak && last.dir.x === dir.x && last.dir.y === dir.y) {
        last.meters += len; last.to = nodeIds[i + 1];
      } else {
        legs.push({ from: nodeIds[i], to: nodeIds[i + 1], dir: dir, meters: len });
      }
    }
    return legs;
  }

  function turnWord(p, c) {
    var cross = p.x * c.y - p.y * c.x; // на экране: >0 — вправо
    if (cross > 0) return "Поверните направо";
    if (cross < 0) return "Поверните налево";
    return "Идите прямо";
  }

  function floorName(v, i) { return v.floors[i].name; }

  /* ---------- маршрут ---------- */
  SW.findRoute = function (venue, fromId, toId, mode) {
    var g = SW.graph(venue);
    var from = g.placeMap[fromId], to = g.placeMap[toId];
    if (!from || !to) return null;
    var res = shortest(g, from.node, to.node, mode || "auto");
    if (!res) return null;

    var path = res.path, edges = res.edges;
    var segs = [{ floor: g.nodes[path[0]].floor, nodes: [path[0]] }];
    var trans = [];
    var meters = 0, vsec = 0, prevVertKind = null;

    edges.forEach(function (e, i) {
      var n = path[i + 1];
      if (e.kind === "walk") {
        segs[segs.length - 1].nodes.push(n);
        meters += e.meters; prevVertKind = null;
      } else {
        vsec += VERT[e.kind].sec;
        if (prevVertKind === e.kind) {
          trans[trans.length - 1].toFloor = g.nodes[n].floor;
          segs[segs.length - 1] = { floor: g.nodes[n].floor, nodes: [n] };
        } else {
          trans.push({ type: e.kind, fromFloor: g.nodes[path[i]].floor, toFloor: g.nodes[n].floor, node: path[i], conn: g.nodes[path[i]].conn });
          segs.push({ floor: g.nodes[n].floor, nodes: [n] });
        }
        prevVertKind = e.kind;
      }
    });

    // ----- шаги -----
    var multi = trans.length > 0;
    var steps = [];
    steps.push({
      kind: "start", floor: from.floor, node: from.node,
      title: "Вы здесь: " + from.name,
      note: multi || from.floor > 0 ? floorName(venue, from.floor) : "Начало маршрута"
    });

    segs.forEach(function (seg, si) {
      var firstIsRoom = si === 0 && g.nodes[seg.nodes[0]].kind === "room";
      var lastIsRoom = si === segs.length - 1 && g.nodes[seg.nodes[seg.nodes.length - 1]].kind === "room";
      var legs = makeLegs(g, seg.nodes, firstIsRoom, lastIsRoom);
      var prevDir = null;

      legs.forEach(function (leg, li) {
        var m = Math.max(1, Math.round(leg.meters));
        var toNode = g.nodes[leg.to];
        var title, kindStep = "walk";

        if (firstIsRoom && li === 0) {
          title = "Выйдите из «" + from.name + "» в коридор";
        } else {
          var lead;
          if (li === 0 && si > 0) {
            var t = trans[si - 1].type;
            lead = "Выйдите из " + (t === "elevator" ? "лифта" : "лестничной клетки") + " и идите";
          } else if (!prevDir) {
            lead = "Идите по коридору";
          } else {
            lead = turnWord(prevDir, leg.dir);
            if (lead !== "Идите прямо") lead += " и идите";
          }
          if (toNode.kind === "room") {
            var enter = lead === "Идите прямо" ? "Идите прямо и зайдите" : lead.replace(" и идите", "") + " и зайдите";
            if (!prevDir || (li === 0 && si > 0)) enter = "Зайдите";
            title = enter + " в " + toNode.label;
            kindStep = "enter";
          } else {
            title = lead + " до " + toNode.label;
          }
        }
        steps.push({ kind: kindStep, floor: seg.floor, node: leg.to, title: title, note: m + " м" });
        prevDir = leg.dir;
      });

      if (si < trans.length) {
        var t2 = trans[si], up = t2.toFloor > t2.fromFloor;
        var how = t2.type === "elevator" ? "на лифте" : "по лестнице";
        steps.push({
          kind: t2.type, floor: t2.fromFloor, toFloor: t2.toFloor, node: t2.node,
          title: (up ? "Поднимитесь " : "Спуститесь ") + how + " на " + floorName(venue, t2.toFloor).toLowerCase(),
          note: t2.type === "elevator" ? "Лифт" : "Лестница"
        });
      }
    });

    steps.push({
      kind: "end", floor: to.floor, node: to.node,
      title: "Вы пришли: " + to.name, note: to.sub || ""
    });

    var seconds = meters / WALK_SPEED + vsec;
    var floorsUsed = [];
    segs.forEach(function (s) { if (floorsUsed.indexOf(s.floor) < 0) floorsUsed.push(s.floor); });

    return {
      from: from, to: to, mode: mode || "auto",
      meters: Math.round(meters), seconds: seconds,
      segs: segs, trans: trans, steps: steps, floors: floorsUsed,
      sameNode: from.node === to.node
    };
  };
})();
