/* ==========================================================
   SmartWay · карта этажей
   var map = SW.createMap(container, venue, { onPick(placeId), onFloor(i) })
   map.setFloor(i)        переключить этаж
   map.showRoute(route)   нарисовать маршрут на всех этажах
   map.clearRoute()
   map.focusStep(step)    подсветить шаг и перейти на его этаж
   ========================================================== */
(function () {
  "use strict";
  var SW = (window.SW = window.SW || {});
  var NS = "http://www.w3.org/2000/svg";

  function el(name, attrs, parent) {
    var n = document.createElementNS(NS, name);
    Object.keys(attrs || {}).forEach(function (k) { n.setAttribute(k, attrs[k]); });
    if (parent) parent.appendChild(n);
    return n;
  }
  function txt(parent, attrs, s) {
    var t = el("text", attrs, parent);
    t.textContent = s;
    return t;
  }

  // значок лифта или лестницы внутри svg (центр в 0,0)
  function connIcon(g, type) {
    if (type === "elevator") {
      el("path", { d: "M-6 -2 L0 -8 L6 -2 Z", "class": "conn-glyph" }, g);
      el("path", { d: "M-6 3 L0 9 L6 3 Z", "class": "conn-glyph" }, g);
    } else {
      el("path", { d: "M-9 9 H-4 V4 H1 V-1 H6 V-6 H10", "class": "conn-glyph conn-glyph--line" }, g);
    }
  }

  SW.createMap = function (container, venue, options) {
    options = options || {};
    SW.geometry(venue);
    var g = SW.graph(venue);
    var P = SW.PLAN;
    var current = 0;

    var wrap = SW.h("div", { class: "map" });
    var tabs = SW.h("div", { class: "floor-tabs", role: "tablist", "aria-label": "Этажи" });
    var stage = SW.h("div", { class: "map__stage" });
    wrap.appendChild(tabs);
    wrap.appendChild(stage);

    var svg = el("svg", {
      "class": "sw-map", viewBox: P.viewBox.join(" "), role: "img",
      "aria-label": "План этажа с маршрутом"
    });
    stage.appendChild(svg);

    var floorG = [], roomEl = {}, routeG = [], lineG = [], tabEl = [];

    venue.floors.forEach(function (fl, fi) {
      var fg = el("g", { "class": "floor", "data-floor": fi }, svg);
      floorG.push(fg);

      // коридор
      var c = P.corridor;
      el("rect", { "class": "corridor", x: c.x, y: c.y, width: c.w, height: c.h }, fg);
      el("line", { "class": "corridor-line", x1: c.x + 8, y1: P.corridorY, x2: c.x + c.w - 8, y2: P.corridorY }, fg);

      // помещения
      fl.rooms.forEach(function (r) {
        var rg = el("g", { "class": "room-g", "data-room": r.id }, fg);
        roomEl[r.id] = el("rect", { "class": "room", x: r.x, y: r.y, width: r.w, height: r.h, rx: 8 }, rg);
        el("rect", { "class": "door", x: r.cx - 16, y: r.doorY - 2.5, width: 32, height: 5, rx: 2 }, rg);
        txt(rg, { "class": "room-label", x: r.cx, y: r.labelY, "text-anchor": "middle" }, r.name);
        txt(rg, { "class": "room-sub", x: r.cx, y: r.labelY + 17, "text-anchor": "middle" }, r.sub);
        if (options.onPick) {
          rg.setAttribute("tabindex", "0");
          rg.setAttribute("role", "button");
          rg.setAttribute("aria-label", r.name + ", " + fl.name);
          rg.addEventListener("click", function () { options.onPick(r.id); });
          rg.addEventListener("keydown", function (e) {
            if (e.key === "Enter" || e.key === " ") { e.preventDefault(); options.onPick(r.id); }
          });
        }
      });

      // вход (только 1 этаж)
      if (fi === 0) {
        el("rect", { "class": "entrance", x: 12, y: 185, width: 7, height: 30, rx: 2 }, fg);
        txt(fg, { "class": "entrance-label", x: 12, y: 170 }, "ВХОД");
      }

      // линии маршрута лежат под значками лифта и лестницы
      lineG.push(el("g", { "class": "route-lines" }, fg));

      // лифты и лестницы
      venue.connectors.forEach(function (cn) {
        var cg = el("g", { "class": "conn conn--" + cn.type, "data-conn": cn.id, transform: "translate(" + cn.x + " " + P.corridorY + ")" }, fg);
        el("circle", { "class": "conn-ring", r: 22 }, cg);
        el("rect", { "class": "conn-box", x: -16, y: -16, width: 32, height: 32, rx: 9 }, cg);
        connIcon(cg, cn.type);
        var tt = el("title", {}, cg);
        tt.textContent = cn.name;
      });

      // метки, пины и бейджи поверх всего
      routeG.push(el("g", { "class": "route-layer" }, fg));
    });

    /* ---------- вкладки этажей ---------- */
    venue.floors.forEach(function (fl, fi) {
      var b = SW.h("button", {
        type: "button", class: "floor-tab", role: "tab", "data-floor": fi,
        onclick: function () { setFloor(fi); }
      }, [SW.h("span", { text: fl.name }), SW.h("i", { class: "floor-tab__dot", "aria-hidden": "true" })]);
      tabEl.push(b);
      tabs.appendChild(b);
    });

    function setFloor(i) {
      current = i;
      floorG.forEach(function (fg, k) { fg.classList.toggle("is-current", k === i); });
      tabEl.forEach(function (b, k) {
        b.classList.toggle("is-active", k === i);
        b.setAttribute("aria-selected", k === i ? "true" : "false");
      });
      if (options.onFloor) options.onFloor(i);
    }

    /* ---------- маршрут ---------- */
    function badge(layer, cx, label, tone) {
      var w = Math.max(70, label.length * 6.6 + 22);
      var x = Math.min(Math.max(cx - w / 2, 6), 640 - w - 6);
      var gb = el("g", { "class": "badge badge--" + tone }, layer);
      el("rect", { x: x, y: 136, width: w, height: 24, rx: 12 }, gb);
      txt(gb, { x: x + w / 2, y: 152, "text-anchor": "middle" }, label);
      // «хвостик» к значку
      el("path", { "class": "badge-tail", d: "M" + (cx - 5) + " 160 L" + cx + " 168 L" + (cx + 5) + " 160 Z" }, gb);
    }

    function clearRoute() {
      routeG.forEach(function (rg) { rg.innerHTML = ""; });
      lineG.forEach(function (lg) { lg.innerHTML = ""; });
      Object.keys(roomEl).forEach(function (k) { roomEl[k].classList.remove("is-target", "is-start"); });
      floorG.forEach(function (fg) {
        Array.prototype.forEach.call(fg.querySelectorAll(".conn"), function (c) { c.classList.remove("is-used"); });
      });
      tabEl.forEach(function (b) { b.classList.remove("has-route"); });
    }

    function showRoute(route) {
      clearRoute();
      if (!route) return;

      route.segs.forEach(function (seg) {
        var layer = lineG[seg.floor];
        var pts = seg.nodes.map(function (id) { return g.nodes[id]; });
        if (pts.length > 1) {
          var d = pts.map(function (p, i) { return (i ? "L" : "M") + p.x + " " + p.y; }).join(" ");
          el("path", { "class": "route-casing", d: d }, layer);
          var line = el("path", { "class": "route", d: d }, layer);
          var len = line.getTotalLength ? line.getTotalLength() : 0;
          if (len) {
            line.style.strokeDasharray = len;
            line.style.strokeDashoffset = len;
            requestAnimationFrame(function () { line.classList.add("is-drawing"); });
          }
        }
        tabEl[seg.floor].classList.add("has-route");
      });

      // отметки лифтов и лестниц на маршруте
      route.trans.forEach(function (t) {
        var up = t.toFloor > t.fromFloor;
        var word = t.type === "elevator" ? "Лифт" : "Лестница";
        var arrow = up ? "↑" : "↓";
        var nodeFrom = g.nodes[t.node];
        // выход на этаже отправления
        badge(routeG[t.fromFloor], nodeFrom.x, word + " " + arrow + " " + venue.floors[t.toFloor].name, "go");
        markConn(t.fromFloor, t.conn.id);
        // прибытие на этаже назначения (и промежуточных)
        var lo = Math.min(t.fromFloor, t.toFloor), hi = Math.max(t.fromFloor, t.toFloor);
        for (var f = lo; f <= hi; f++) {
          if (f === t.fromFloor) continue;
          markConn(f, t.conn.id);
          if (f === t.toFloor) badge(routeG[f], nodeFrom.x, word + ": выход", "arrive");
        }
      });

      // пины старта и финиша
      var s = g.nodes[route.segs[0].nodes[0]];
      var lastSeg = route.segs[route.segs.length - 1];
      var e = g.nodes[lastSeg.nodes[lastSeg.nodes.length - 1]];
      var sl = routeG[route.segs[0].floor], el2 = routeG[lastSeg.floor];
      el("circle", { "class": "pin-start", cx: s.x, cy: s.y, r: 9 }, sl);
      el("circle", { "class": "pin-start-core", cx: s.x, cy: s.y, r: 3.5 }, sl);
      el("circle", { "class": "pin-pulse", cx: e.x, cy: e.y, r: 11 }, el2);
      el("circle", { "class": "pin-end", cx: e.x, cy: e.y, r: 10 }, el2);
      el("circle", { "class": "pin-end-core", cx: e.x, cy: e.y, r: 3.5 }, el2);

      if (route.to.room && roomEl[route.to.room.id]) roomEl[route.to.room.id].classList.add("is-target");
      if (route.from.room && roomEl[route.from.room.id]) roomEl[route.from.room.id].classList.add("is-start");

      setFloor(route.segs[0].floor);
    }

    function markConn(floor, connId) {
      var c = floorG[floor].querySelector('.conn[data-conn="' + connId + '"]');
      if (c) c.classList.add("is-used");
    }

    var focusRing = null;
    function focusStep(step) {
      if (focusRing) { focusRing.remove(); focusRing = null; }
      if (!step) return;
      setFloor(step.floor);
      var n = g.nodes[step.node];
      focusRing = el("circle", { "class": "focus-ring", cx: n.x, cy: n.y, r: 14 }, routeG[step.floor]);
    }

    // клик по пустому месту карты не нужен; выбор — по помещениям
    container.innerHTML = "";
    container.appendChild(wrap);
    setFloor(0);

    return {
      setFloor: setFloor,
      getFloor: function () { return current; },
      showRoute: showRoute,
      clearRoute: function () { clearRoute(); if (focusRing) { focusRing.remove(); focusRing = null; } },
      focusStep: focusStep
    };
  };
})();
