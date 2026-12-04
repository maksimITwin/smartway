/* ==========================================================
   SmartWay · Яндекс Карты (JavaScript API 2.1)
   SW.geo.init({ mapEl, fallbackEl, ... })
   Ключ берётся из assets/js/config.js (YANDEX_API_KEY).
   Нет ключа или нет интернета: показываем запасной блок
   со ссылкой на Яндекс Карты, остальной сайт работает как обычно.
   ========================================================== */
(function () {
  "use strict";
  var SW = (window.SW = window.SW || {});

  var loading = null;
  function load(key) {
    if (loading) return loading;
    loading = new Promise(function (resolve, reject) {
      var s = document.createElement("script");
      s.src = "https://api-maps.yandex.ru/2.1/?apikey=" + encodeURIComponent(key) + "&lang=ru_RU";
      s.onload = function () {
        if (!window.ymaps) return reject(new Error("ymaps не определён"));
        window.ymaps.ready(resolve);
      };
      s.onerror = function () { reject(new Error("не удалось загрузить api-maps.yandex.ru")); };
      document.head.appendChild(s);
    });
    return loading;
  }

  function webLink(venue) {
    // Работает без ключа: открывает Яндекс Карты с точкой назначения.
    return "https://yandex.ru/maps/?pt=" + venue.coords[1] + "," + venue.coords[0] + "&z=16&l=map";
  }
  function webRouteLink(venue, mode) {
    var rtt = mode === "pedestrian" ? "pd" : mode === "masstransit" ? "mt" : "auto";
    return "https://yandex.ru/maps/?rtext=~" + venue.coords[0] + "," + venue.coords[1] + "&rtt=" + rtt;
  }

  SW.geo = {
    init: function (o) {
      var key = (window.SW_CONFIG && window.SW_CONFIG.YANDEX_API_KEY) || "";
      var api = null, map = null, mark = null, routeObj = null;
      var venue = null, mode = "auto";

      function fallback(title, text) {
        o.fallbackEl.hidden = false;
        o.fallbackTitle.textContent = title;
        o.fallbackText.textContent = text;
        o.fallbackLink.href = venue ? webRouteLink(venue, mode) : "https://yandex.ru/maps/";
      }
      function info(msg, isErr) {
        o.infoEl.hidden = !msg;
        o.infoEl.textContent = msg || "";
        o.infoEl.classList.toggle("route-info--err", !!isErr);
      }

      function ensureMap() {
        if (!key) {
          fallback("Нужен ключ Яндекс Карт",
            "Вставьте ключ в файл assets/js/config.js, и здесь появится живая карта. Пока можно открыть объект в Яндекс Картах по кнопке ниже.");
          return Promise.reject(new Error("no-key"));
        }
        if (map) return Promise.resolve();
        return load(key).then(function (ymaps) {
          api = ymaps;
          map = new ymaps.Map(o.mapEl, {
            center: venue.coords, zoom: 15,
            controls: ["zoomControl", "geolocationControl", "typeSelector"]
          });
          o.fallbackEl.hidden = true;
        }).catch(function (e) {
          loading = null;
          fallback("Не получилось загрузить Яндекс Карты",
            "Проверьте интернет и ключ. Для локальной страницы удобно запускать сайт через Live Server и добавить адрес http://127.0.0.1:5500 в ограничения ключа.");
          throw e;
        });
      }

      function showVenue(v) {
        venue = v;
        info("");
        o.fallbackLink.href = webRouteLink(v, mode);
        if (routeObj && map) { map.geoObjects.remove(routeObj); routeObj = null; }
        ensureMap().then(function () {
          map.setCenter(v.coords, 15, { duration: 300 });
          if (mark) map.geoObjects.remove(mark);
          mark = new api.Placemark(v.coords, {
            balloonContentHeader: v.name, balloonContentBody: v.address, hintContent: v.name
          }, { preset: "islands#darkBlueDotIcon" });
          map.geoObjects.add(mark);
        }).catch(function () { /* фолбэк уже показан */ });
      }

      function buildRoute() {
        info("");
        ensureMap().then(function () {
          info("Определяем, где вы находитесь…");
          return api.geolocation.get({ provider: "browser", mapStateAutoApply: false });
        }).then(function (res) {
          var me = res.geoObjects.get(0).geometry.getCoordinates();
          if (routeObj) map.geoObjects.remove(routeObj);
          routeObj = new api.multiRouter.MultiRoute({
            referencePoints: [me, venue.coords],
            params: { routingMode: mode }
          }, { boundsAutoApply: true, wayPointVisible: true });
          map.geoObjects.add(routeObj);
          routeObj.model.events.add("requestsuccess", function () {
            var r = routeObj.getActiveRoute();
            if (r) info("Маршрут: " + r.properties.get("distance").text + ", в пути " + r.properties.get("duration").text);
          });
          routeObj.model.events.add("requestfail", function () {
            info("Яндекс не смог построить такой маршрут. Попробуйте другой способ.", true);
          });
        }).catch(function (e) {
          if (e && e.message === "no-key") return;
          info("Не удалось определить ваше местоположение. Разрешите доступ к геопозиции в браузере или откройте маршрут в Яндекс Картах.", true);
        });
      }

      o.routeBtn.addEventListener("click", buildRoute);
      Array.prototype.forEach.call(o.modeBtns, function (b) {
        b.addEventListener("click", function () {
          mode = b.getAttribute("data-mode");
          Array.prototype.forEach.call(o.modeBtns, function (x) { x.classList.toggle("is-on", x === b); });
          o.fallbackLink.href = venue ? webRouteLink(venue, mode) : "";
          if (routeObj) buildRoute();
        });
      });

      return { showVenue: showVenue, webLink: webLink };
    }
  };
})();
