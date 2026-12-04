/* ==========================================================
   SmartWay · страница посетителя (route.html)
   Адрес запоминает выбор: route.html?v=expo&from=entrance&to=robots&mode=stairs
   Такую ссылку можно превратить в QR-код и повесить у входа.
   ========================================================== */
(function () {
  "use strict";
  var SW = window.SW, h = SW.h;

  var venue = SW.venueById(SW.param("v")) || SW.venues[0];
  var g = SW.graph(venue);
  var state = {
    from: g.placeMap[SW.param("from")] ? SW.param("from") : "entrance",
    to: g.placeMap[SW.param("to")] ? SW.param("to") : null,
    mode: SW.param("mode") === "stairs" || SW.param("mode") === "elevator" ? SW.param("mode") : null,
    pick: "to",
    query: ""
  };

  var $ = function (id) { return document.getElementById(id); };
  var map;

  document.title = venue.name + " · навигация · SmartWay";
  $("venueType").textContent = venue.type;
  $("venueTitle").textContent = venue.name;
  $("venueMeta").textContent = venue.about;
  $("venueSwitch").innerHTML = "";
  SW.venues.forEach(function (v) {
    $("venueSwitch").appendChild(h("a", {
      class: "chip" + (v.id === venue.id ? " is-on" : ""),
      href: "route.html?v=" + v.id
    }, [v.name]));
  });

  /* ---------- «Откуда» ---------- */
  var fromSel = $("fromSel");
  venue.floors.forEach(function (fl, fi) {
    var og = h("optgroup", { label: fl.name });
    g.places.filter(function (p) { return p.floor === fi; }).forEach(function (p) {
      og.appendChild(h("option", { value: p.id, text: p.id === "entrance" ? p.name : p.name + " · " + p.sub }));
    });
    fromSel.appendChild(og);
  });
  fromSel.value = state.from;
  fromSel.addEventListener("change", function () { state.from = fromSel.value; update(); });

  $("swapBtn").addEventListener("click", function () {
    if (!state.to) return;
    var t = state.from; state.from = state.to; state.to = t;
    fromSel.value = state.from;
    state.mode = null;
    update(); renderList();
  });

  /* ---------- «Куда» ---------- */
  $("search").addEventListener("input", function (e) { state.query = e.target.value.trim().toLowerCase(); renderList(); });

  Array.prototype.forEach.call(document.querySelectorAll("[data-pick]"), function (b) {
    b.addEventListener("click", function () {
      state.pick = b.getAttribute("data-pick");
      Array.prototype.forEach.call(document.querySelectorAll("[data-pick]"), function (x) {
        x.classList.toggle("is-on", x === b);
        x.setAttribute("aria-pressed", x === b ? "true" : "false");
      });
    });
  });

  function choose(placeId) {
    if (state.pick === "from") { state.from = placeId; fromSel.value = placeId; }
    else { state.to = placeId; }
    state.mode = null;
    update(); renderList();
  }

  function renderList() {
    var box = $("placeList");
    box.innerHTML = "";
    var any = false;
    venue.floors.forEach(function (fl, fi) {
      var items = g.places.filter(function (p) {
        if (p.floor !== fi) return false;
        if (!state.query) return true;
        return (p.name + " " + p.sub + " " + p.cat).toLowerCase().indexOf(state.query) >= 0;
      });
      if (!items.length) return;
      any = true;
      box.appendChild(h("div", { class: "place-floor", text: fl.name }));
      items.forEach(function (p) {
        var on = p.id === state.to;
        box.appendChild(h("button", {
          type: "button", class: "place" + (on ? " is-on" : ""), "aria-pressed": on ? "true" : "false",
          onclick: function () { state.pick = "to"; syncPick(); choose(p.id); }
        }, [
          h("span", { class: "place__name", text: p.name }),
          h("span", { class: "place__sub", text: p.sub || "" })
        ]));
      });
    });
    if (!any) box.appendChild(h("p", { class: "muted pad", text: "Ничего не нашли. Попробуйте другое слово." }));
  }

  function syncPick() {
    Array.prototype.forEach.call(document.querySelectorAll("[data-pick]"), function (x) {
      var on = x.getAttribute("data-pick") === state.pick;
      x.classList.toggle("is-on", on);
      x.setAttribute("aria-pressed", on ? "true" : "false");
    });
  }

  /* ---------- карта ---------- */
  map = SW.createMap($("map"), venue, {
    onPick: function (roomId) { choose(roomId); },
    onFloor: function () {}
  });

  /* ---------- пересчёт маршрута ---------- */
  function fmt(r) { return r.meters + " м · " + SW.minutes(r.seconds) + " мин"; }

  function update() {
    var res = $("result"), opts = $("options");
    opts.innerHTML = ""; opts.hidden = true;
    res.hidden = true;
    $("hint").hidden = true;
    $("shareBtn").disabled = !state.to;
    syncUrl();

    if (!state.to) {
      map.clearRoute();
      $("hint").hidden = false;
      $("hint").textContent = "Выберите место в списке или нажмите на помещение на карте.";
      return;
    }
    var from = g.placeMap[state.from], to = g.placeMap[state.to];
    if (from.node === to.node) {
      map.clearRoute();
      $("hint").hidden = false;
      $("hint").textContent = "Вы уже здесь. Выберите другое место.";
      return;
    }

    var route, sameFloor = from.floor === to.floor;
    if (sameFloor) {
      route = SW.findRoute(venue, state.from, state.to, "auto");
    } else {
      var rs = {
        elevator: SW.findRoute(venue, state.from, state.to, "elevator"),
        stairs: SW.findRoute(venue, state.from, state.to, "stairs")
      };
      var fastest = rs.elevator.seconds <= rs.stairs.seconds ? "elevator" : "stairs";
      var mode = state.mode || fastest;
      route = rs[mode];
      renderOptions(rs, mode, fastest);
    }

    renderResult(route);
    map.showRoute(route);
  }

  function renderOptions(rs, mode, fastest) {
    var box = $("options");
    box.hidden = false;
    box.appendChild(h("div", { class: "opts__title", text: "Как подняться на другой этаж" }));
    var row = h("div", { class: "opts__row", role: "radiogroup", "aria-label": "Лифт или лестница" });
    [["elevator", "На лифте", "elevator"], ["stairs", "По лестнице", "stairs"]].forEach(function (o) {
      var r = rs[o[0]];
      var tags = [];
      if (o[0] === fastest && Math.abs(rs.elevator.seconds - rs.stairs.seconds) >= 10) tags.push(h("span", { class: "tag tag--mint", text: "быстрее" }));
      if (o[0] === "elevator") tags.push(h("span", { class: "tag", text: "без ступеней" }));
      row.appendChild(h("button", {
        type: "button", class: "opt" + (o[0] === mode ? " is-on" : ""), role: "radio",
        "aria-checked": o[0] === mode ? "true" : "false",
        onclick: function () { state.mode = o[0]; update(); }
      }, [
        SW.icon(o[2], "opt__ico"),
        h("span", { class: "opt__body" }, [
          h("span", { class: "opt__name", text: o[1] }),
          h("span", { class: "opt__meta", text: fmt(r) })
        ]),
        h("span", { class: "opt__tags" }, tags)
      ]));
    });
    box.appendChild(row);
  }

  var STEP_ICON = { start: "dot", walk: "walk", enter: "walk", stairs: "stairs", elevator: "elevator", end: "flag" };

  function renderResult(route) {
    var res = $("result");
    res.hidden = false;

    var chips = $("chips");
    chips.innerHTML = "";
    chips.appendChild(h("span", { class: "stat" }, [h("b", { text: String(route.meters) }), " м"]));
    chips.appendChild(h("span", { class: "stat" }, [h("b", { text: String(SW.minutes(route.seconds)) }), " мин"]));
    if (route.trans.length) {
      var t = route.trans[0], last = route.trans[route.trans.length - 1];
      chips.appendChild(h("span", { class: "stat" }, [
        SW.icon(t.type, "stat__ico"),
        h("b", { text: venue.floors[route.from.floor].name + " → " + venue.floors[last.toFloor].name })
      ]));
    }

    var ol = $("steps");
    ol.innerHTML = "";
    var floorNow = -1;
    route.steps.forEach(function (st, i) {
      if (st.floor !== floorNow) {
        floorNow = st.floor;
        if (route.trans.length) ol.appendChild(h("li", { class: "step-floor", text: venue.floors[floorNow].name }));
      }
      var li = h("li", { class: "step step--" + st.kind }, [
        h("button", {
          type: "button", class: "step__btn",
          onclick: function () {
            Array.prototype.forEach.call(ol.querySelectorAll(".step"), function (x) { x.classList.remove("is-focus"); });
            li.classList.add("is-focus");
            map.focusStep(st);
          }
        }, [
          h("span", { class: "step__mark" }, [SW.icon(STEP_ICON[st.kind] || "dot")]),
          h("span", { class: "step__text" }, [
            h("span", { class: "step__title", text: st.title }),
            st.note ? h("span", { class: "step__note", text: st.note }) : null
          ])
        ])
      ]);
      ol.appendChild(li);
    });
  }

  /* ---------- ссылка ---------- */
  function currentUrl() {
    var q = "?v=" + venue.id + "&from=" + state.from + (state.to ? "&to=" + state.to : "") + (state.mode ? "&mode=" + state.mode : "");
    return location.href.split("?")[0].split("#")[0] + q;
  }
  function syncUrl() {
    try { history.replaceState(null, "", currentUrl()); } catch (e) { /* file:// может запретить */ }
  }
  $("shareBtn").addEventListener("click", function () {
    var btn = $("shareBtn");
    SW.copy(currentUrl()).then(function (ok) {
      var old = btn.dataset.label || btn.lastChild.textContent;
      btn.dataset.label = old;
      btn.lastChild.textContent = ok ? " Ссылка скопирована" : " Не удалось скопировать";
      setTimeout(function () { btn.lastChild.textContent = old; }, 1800);
    });
  });

  renderList();
  update();
})();
