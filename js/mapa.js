/**
 * Mapa - Mapa da Inclusão
 * Versão: 1.2.0
 * - Sem template literals (usa concatenação) para evitar 404 de ${...}
 * - Tooltip com imagem controlada por CSS
 */

class MapaAppClass {
  constructor() {
    this.map = null;
    this.markersLayer = null;
    this.categories = [];
    this.onMarkerClick = null;
    this.onLocationClick = null;
    this.selectedMarker = null;
    this.defaultCenter = [-6.3616, -39.2925];
    this.defaultZoom = 14;
  }

  setCategories(categories) {
    this.categories = categories || [];
  }

  getCategoryColor(categoryId) {
    for (var i = 0; i < this.categories.length; i++) {
      if (this.categories[i].id === categoryId) return this.categories[i].cor;
    }
    return "#3498db";
  }

  getCategoryIcon(categoryId) {
    for (var i = 0; i < this.categories.length; i++) {
      if (this.categories[i].id === categoryId) return this.categories[i].icone;
    }
    return "📍";
  }

  init(mapElement, options) {
    options = options || {};
    if (!mapElement) throw new Error("Elemento do mapa não encontrado");
    var center = options.center || this.defaultCenter;
    var zoom = options.zoom || this.defaultZoom;
    if (!window.L) throw new Error("Leaflet não está carregado");
    if (this.map) this.map.remove();

    this.map = L.map(mapElement, {
      center: center,
      zoom: zoom,
      zoomControl: true,
    });

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(this.map);

    this.markersLayer = L.layerGroup().addTo(this.map);

    var self = this;
    this.map.on("click", function (event) {
      if (self.onLocationClick) {
        self.onLocationClick({ lat: event.latlng.lat, lng: event.latlng.lng });
      }
    });

    return this.map;
  }

  centerOn(lat, lng, zoom) {
    if (this.map) this.map.setView([lat, lng], zoom || this.defaultZoom);
  }

  clearMarkers() {
    if (this.markersLayer) this.markersLayer.clearLayers();
    this.selectedMarker = null;
  }

  addMarkers(locations, options) {
    options = options || {};
    this.clearMarkers();

    if (!locations || !locations.length) {
      if (options.fitBounds !== false) {
        this.centerOn(this.defaultCenter[0], this.defaultCenter[1], this.defaultZoom);
      }
      return [];
    }

    var self = this;
    var markers = [];

    locations.forEach(function (location) {
      var lat = Number(location.latitude);
      var lng = Number(location.longitude);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;

      var color = location.cor_pin || self.getCategoryColor(location.categoria);
      var icon = self.getCategoryIcon(location.categoria);

      var markerIcon = L.divIcon({
        className: "map-marker",
        html:
          '<div style="background-color: ' + color + ";width: 32px;height: 32px;border-radius: 50%;" +
          "display: flex;align-items: center;justify-content: center;border: 3px solid white;" +
          'box-shadow: 0 2px 8px rgba(0,0,0,0.3);font-size: 16px;color: white;">' + icon + "</div>",
        iconSize: [32, 32],
        iconAnchor: [16, 16],
      });

      var marker = L.marker([lat, lng], { icon: markerIcon }).addTo(self.markersLayer);

      var firstImage = location.imagens && location.imagens.length ? location.imagens[0] : "";
      var titulo = Utils.sanitizeHTML(location.titulo || "Localização");
      var descricao = Utils.sanitizeHTML(Utils.truncateText(location.descricao || "", 70));

      var tooltipHtml =
        '<div class="tooltip-custom">' +
          '<strong class="tooltip-title">' + titulo + "</strong>" +
          '<p class="tooltip-desc">' + descricao + "</p>" +
          (firstImage ? '<img src="' + firstImage + '" alt="Foto" class="tooltip-img">' : "") +
        "</div>";

      marker.bindTooltip(tooltipHtml, {
        sticky: true,
        direction: "top",
        className: "tooltip-pertense",
        opacity: 1,
        maxWidth: 780,
      });

      marker.bindPopup("<strong>" + titulo + "</strong>");

      marker.on("click", function () {
        if (self.onMarkerClick) self.onMarkerClick(location);
      });

      markers.push(marker);
    });

    if (options.fitBounds !== false && markers.length > 0) {
      var group = L.featureGroup(markers);
      this.map.fitBounds(group.getBounds().pad(0.2));
    }

    return markers;
  }

  addSelectMarker(lat, lng) {
    if (!this.map) return;
    if (this.selectedMarker) this.selectedMarker.remove();

    var markerIcon = L.divIcon({
      className: "select-marker",
      html:
        '<div style="background-color: #e74c3c;width: 34px;height: 34px;border-radius: 50%;' +
        "display: flex;align-items: center;justify-content: center;border: 3px solid white;" +
        'box-shadow: 0 2px 8px rgba(0,0,0,0.3);font-size: 16px;color: white;">📍</div>',
      iconSize: [34, 34],
      iconAnchor: [17, 17],
    });

    this.selectedMarker = L.marker([lat, lng], { icon: markerIcon }).addTo(this.markersLayer);
    this.selectedMarker.bindTooltip("Local selecionado para nova ação", {
      sticky: true,
      direction: "top",
    });
    this.centerOn(lat, lng, 16);
  }

  async getUserLocation() {
    return new Promise(function (resolve, reject) {
      if (!navigator.geolocation) {
        reject(new Error("Geolocalização não suportada"));
        return;
      }
      navigator.geolocation.getCurrentPosition(
        function (position) {
          resolve({ lat: position.coords.latitude, lng: position.coords.longitude });
        },
        function (error) {
          reject(error);
        }
      );
    });
  }
}

window.MapaApp = new MapaAppClass();
