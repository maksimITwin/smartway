/* SmartWay · главная: список объектов, демо-карта, Яндекс Карты */
(function () {
  "use strict";
  var SW = window.SW, h = SW.h;
  var $ = function (id) { return document.getElementById(id); };

  /* объекты */
  var list = $("venueList");
  SW.venues.forEach(function (v) {
    list.appendChild(h("a", { class: "card venue", href: "route.html?v=" + v.id }, [
      h("span", { class: "eyebrow", text: v.type }),
      h("h3", { text: v.name }),
      h("p", { text: v.about }),
      h("span", { class: "venue__go", text: "Открыть навигацию →" })
    ]));
  });

  /* демо-карта в первом экране: маршрут через этажи */
  var expo = SW.venues[0];
  var hero = SW.createMap($("heroMap"), expo, {});
  hero.showRoute(SW.findRoute(expo, "entrance", "robots", "stairs"));

  /* Яндекс Карты */
  var geo = SW.geo.init({
    mapEl: $("ymap"),
    fallbackEl: $("geoFallback"),
    fallbackTitle: $("fbTitle"),
    fallbackText: $("fbText"),
    fallbackLink: $("fbLink"),
    infoEl: $("routeInfo"),
    routeBtn: $("routeBtn"),
    modeBtns: document.querySelectorAll("#modes [data-mode]")
  });

  var tabs = $("geoVenues");
  function pick(v, btn) {
    Array.prototype.forEach.call(tabs.children, function (c) { c.classList.toggle("is-on", c === btn); });
    $("geoName").textContent = v.name;
    $("geoAddr").textContent = v.address;
    $("insideLink").href = "route.html?v=" + v.id;
    geo.showVenue(v);
  }
  SW.venues.forEach(function (v, i) {
    var b = h("button", { type: "button", class: "chip", text: v.name, onclick: function () { pick(v, b); } });
    tabs.appendChild(b);
    if (i === 0) pick(v, b);
  });
})();
