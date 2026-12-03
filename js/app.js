/**
 * Aplicação Principal - Projeto PertenSer
 * Versão: 1.9.0
 * - Sem template literals (usa concatenação) para evitar 404 de ${...}
 * - Cadastro rápido do modal inclui Site e Horário
 * - Modal de detalhes exibe telefone, email, site, horário, responsável
 * - Geocoding do endereço prevalece sobre o clique no mapa
 * - Bloqueio de duplo-clique + verificação de título duplicado
 */

const APP_STATE = {
  isAddingLocation: false,
  uploadFiles: [],
  pendingLocation: null,
};

var PLACEHOLDER_IMG =
  "data:image/svg+xml;charset=UTF-8,%3Csvg xmlns='http://www.w3.org/2000/svg' width='400' height='300'%3E%3Crect fill='%230d2b45' width='400' height='300'/%3E%3Ctext fill='%23F4C542' font-family='Arial' font-size='24' x='50%25' y='50%25' text-anchor='middle' dominant-baseline='middle'%3ESem Imagem%3C/text%3E%3C/svg%3E";

document.addEventListener("DOMContentLoaded", async () => {
  Logger.info("Iniciando aplicação...");
  try {
    if (!window.FIREBASE_CONFIG) throw new Error("Firebase não configurado");
    API.init(window.FIREBASE_CONFIG);

    var categories = await API.createDefaultCategories();
    MapaApp.setCategories(categories);
    populateCategoryFilter(categories);

    MapaApp.init(document.getElementById("map"));
    setupEvents();

    if (window.location.hash === "#cadastrar") openModal();
    await loadData();
    Logger.info("Aplicação iniciada com sucesso");
  } catch (error) {
    Logger.error("Erro ao iniciar aplicação", error);
    Utils.showNotification("Erro ao carregar o sistema. Tente recarregar a página.", "error", 5000);
  }
});

function setupEvents() {
  var navToggle = document.getElementById("navToggle");
  var navMenu = document.getElementById("navMenu");
  if (navToggle && navMenu) {
    navToggle.addEventListener("click", function () {
      navMenu.classList.toggle("active");
    });
  }

  var categoryFilter = document.getElementById("categoryFilter");
  if (categoryFilter) {
    categoryFilter.addEventListener("change", function () {
      loadData(categoryFilter.value);
    });
  }

  var searchInput = document.getElementById("searchInput");
  var searchBtn = document.getElementById("searchBtn");
  if (searchInput && searchBtn) {
    var doSearch = function () {
      loadData(null, searchInput.value.trim());
    };
    searchBtn.addEventListener("click", doSearch);
    searchInput.addEventListener("keyup", function (e) {
      if (e.key === "Enter") doSearch();
    });
    searchInput.addEventListener("input", Utils.debounce(doSearch, 500));
  }

  var openModalBtn = document.getElementById("openRegisterModal");
  if (openModalBtn) {
    openModalBtn.addEventListener("click", function () {
      startAddLocationMode();
    });
  }

  var cancelAddBtn = document.getElementById("cancelAddMode");
  if (cancelAddBtn) {
    cancelAddBtn.addEventListener("click", function () {
      exitAddLocationMode();
      Utils.showNotification("Modo de cadastro cancelado", "info");
    });
  }

  var modal = document.getElementById("registerModal");
  var closeModalBtn = document.getElementById("closeRegisterModal");
  if (modal && closeModalBtn) {
    closeModalBtn.addEventListener("click", closeModal);
    modal.addEventListener("click", function (event) {
      if (event.target === modal) closeModal();
    });
  }

  var detailsModal = document.getElementById("detailsModal");
  var closeDetailsBtn = document.getElementById("closeDetailsModal");
  if (detailsModal && closeDetailsBtn) {
    closeDetailsBtn.addEventListener("click", closeDetailsModal);
    detailsModal.addEventListener("click", function (event) {
      if (event.target === detailsModal) closeDetailsModal();
    });
  }

  var form = document.getElementById("locationFormModal");
  if (form) form.addEventListener("submit", handleSubmit);

  document.querySelectorAll(".color-swatch").forEach(function (swatch) {
    swatch.addEventListener("click", function () {
      var color = swatch.dataset.color;
      var colorInput = document.getElementById("pinColor");
      if (colorInput) colorInput.value = color;
      updatePinColorSelection(color);
    });
  });

  var photoInput = document.getElementById("photoInput");
  if (photoInput) {
    photoInput.addEventListener("change", function (event) {
      handleFiles(event.target.files);
    });
  }

  var dropZone = document.getElementById("dropZoneModal");
  if (dropZone) {
    dropZone.addEventListener("click", function () {
      if (photoInput) photoInput.click();
    });
    dropZone.addEventListener("dragover", function (event) {
      event.preventDefault();
      dropZone.classList.add("drag-active");
    });
    dropZone.addEventListener("dragleave", function () {
      dropZone.classList.remove("drag-active");
    });
    dropZone.addEventListener("drop", function (event) {
      event.preventDefault();
      dropZone.classList.remove("drag-active");
      if (event.dataTransfer.files.length) handleFiles(event.dataTransfer.files);
    });
  }

  var pickLocationHint = document.getElementById("pickLocationHint");
  if (pickLocationHint) {
    pickLocationHint.addEventListener("click", function () {
      startAddLocationMode();
    });
  }

  MapaApp.onMarkerClick = function (location) {
    openDetailsModal(location);
  };

  MapaApp.onLocationClick = function (latlng) {
    if (!APP_STATE.isAddingLocation) return;
    var lat = latlng.lat;
    var lng = latlng.lng;
    APP_STATE.pendingLocation = { lat: lat, lng: lng };
    document.getElementById("latitude").value = lat;
    document.getElementById("longitude").value = lng;
    document.getElementById("address").value = "Buscando endereço...";

    Utils.reverseGeocode(lat, lng).then(function (address) {
      if (document.getElementById("address").value === "Buscando endereço...") {
        document.getElementById("address").value = address;
      }
    });

    MapaApp.addSelectMarker(lat, lng);
    openModal({ lat: lat, lng: lng });
    exitAddLocationMode();
  };

  window.addEventListener("hashchange", function () {
    if (window.location.hash === "#cadastrar") openModal();
  });
}

function populateCategoryFilter(categories) {
  var categoryFilter = document.getElementById("categoryFilter");
  if (categoryFilter) {
    categoryFilter.innerHTML = '<option value="all">Todas as categorias</option>';
    categories.forEach(function (category) {
      var option = document.createElement("option");
      option.value = category.id;
      option.textContent = category.icone + " " + category.nome;
      categoryFilter.appendChild(option);
    });
  }

  var categorySelect = document.getElementById("actionCategory");
  if (categorySelect) {
    categorySelect.innerHTML = '<option value="">Selecione a categoria</option>';
    categories.forEach(function (category) {
      var option = document.createElement("option");
      option.value = category.id;
      option.textContent = category.icone + " " + category.nome;
      categorySelect.appendChild(option);
    });
  }
}

function startAddLocationMode() {
  APP_STATE.isAddingLocation = true;
  var hint = document.getElementById("pickLocationHint");
  var cancelBtn = document.getElementById("cancelAddMode");
  if (hint) hint.classList.add("active");
  if (cancelBtn) cancelBtn.classList.remove("hidden");
  Utils.showNotification("Clique no mapa para marcar o local da ação", "info");
}

function exitAddLocationMode() {
  APP_STATE.isAddingLocation = false;
  var hint = document.getElementById("pickLocationHint");
  var cancelBtn = document.getElementById("cancelAddMode");
  if (hint) hint.classList.remove("active");
  if (cancelBtn) cancelBtn.classList.add("hidden");
}

function openModal(defaults) {
  defaults = defaults || {};
  var modal = document.getElementById("registerModal");
  var form = document.getElementById("locationFormModal");
  if (!modal || !form) return;

  var lat = defaults.lat !== undefined ? defaults.lat : (APP_STATE.pendingLocation && APP_STATE.pendingLocation.lat);
  var lng = defaults.lng !== undefined ? defaults.lng : (APP_STATE.pendingLocation && APP_STATE.pendingLocation.lng);

  if (lat !== undefined && lng !== undefined) {
    APP_STATE.pendingLocation = { lat: lat, lng: lng };
  }

  resetModalForm({ lat: lat, lng: lng, address: defaults.address, pinColor: defaults.pinColor });
  modal.classList.add("open");
  document.body.classList.add("modal-open");
  window.location.hash = "cadastrar";
}

function closeModal() {
  var modal = document.getElementById("registerModal");
  if (!modal) return;
  modal.classList.remove("open");
  document.body.classList.remove("modal-open");
  APP_STATE.pendingLocation = null;
  exitAddLocationMode();
  if (window.location.hash === "#cadastrar") {
    history.replaceState(null, "", window.location.pathname);
  }
}

function openDetailsModal(location) {
  var modal = document.getElementById("detailsModal");
  if (!modal) return;

  var title = document.getElementById("detailsModalTitle");
  var content = document.getElementById("detailsModalContent");
  var images = document.getElementById("detailsModalImages");

  if (title) title.textContent = location.titulo || "Ação inclusiva";

  if (content) {
    var category = null;
    for (var i = 0; i < MapaApp.categories.length; i++) {
      if (MapaApp.categories[i].id === location.categoria) {
        category = MapaApp.categories[i];
        break;
      }
    }
    var categoryName = category ? category.nome : location.categoria;
    var categoryColor = location.cor_pin || (category ? category.cor : "#3498db");
    var categoryIcon = category ? category.icone : "📍";

    var contato = location.contato || {};
    var tel = contato.telefone || "";
    var email = contato.email || "";
    var site = contato.site || "";
    var horario = location.horario_funcionamento || "";
    var responsavel = location.responsavel || "";

    content.innerHTML = "";

    var badge = document.createElement("div");
    badge.className = "details-modal-badge";
    badge.style.backgroundColor = categoryColor;
    badge.textContent = categoryIcon + " " + categoryName;
    content.appendChild(badge);

    var descP = document.createElement("p");
    descP.textContent = location.descricao || "Sem descrição";
    content.appendChild(descP);

    var meta = document.createElement("div");
    meta.className = "details-modal-meta";

    var linhas = [
      { label: "Endereço", value: location.endereco || "Não informado" },
      { label: "Público-alvo", value: location.publico_alvo || "Não informado" },
      { label: "Profissionais", value: location.profissionais || "Não informado" },
    ];
    if (tel) linhas.push({ label: "Telefone", value: tel });
    if (email) linhas.push({ label: "Email", value: email });
    if (site) linhas.push({ label: "Site", value: site, link: true });
    if (horario) linhas.push({ label: "Horário", value: horario });
    if (responsavel) linhas.push({ label: "Responsável", value: responsavel });

    linhas.forEach(function (l) {
      var span = document.createElement("span");
      var strong = document.createElement("strong");
      strong.textContent = l.label + ": ";
      span.appendChild(strong);
      if (l.link) {
        var a = document.createElement("a");
        a.href = l.value;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        a.textContent = l.value;
        span.appendChild(a);
      } else {
        span.appendChild(document.createTextNode(l.value));
      }
      meta.appendChild(span);
    });
    content.appendChild(meta);

    if (location.imagens && location.imagens.length > 0) {
      var img = document.createElement("img");
      img.className = "details-modal-image";
      img.src = location.imagens[0];
      img.alt = location.titulo || "Imagem";
      img.onerror = function () { this.onerror = null; this.src = PLACEHOLDER_IMG; };
      content.appendChild(img);
    }
  }

  if (images) {
    images.innerHTML = "";
    if (location.imagens && location.imagens.length > 1) {
      location.imagens.slice(1).forEach(function (imageUrl) {
        var thumb = document.createElement("img");
        thumb.className = "details-modal-thumb";
        thumb.src = imageUrl;
        thumb.alt = "Foto da ação";
        thumb.onerror = function () { this.onerror = null; this.src = PLACEHOLDER_IMG; };
        images.appendChild(thumb);
      });
    }
  }

  modal.classList.add("open");
  document.body.classList.add("modal-open");
}

function closeDetailsModal() {
  var modal = document.getElementById("detailsModal");
  if (!modal) return;
  modal.classList.remove("open");
  document.body.classList.remove("modal-open");
}

function updatePinColorSelection(colorValue) {
  document.querySelectorAll(".color-swatch").forEach(function (swatch) {
    swatch.classList.toggle("active", swatch.dataset.color === colorValue);
  });
}

function resetModalForm(defaults) {
  defaults = defaults || {};
  var form = document.getElementById("locationFormModal");
  if (!form) return;
  form.reset();

  var lat = defaults.lat !== undefined ? defaults.lat : "";
  var lng = defaults.lng !== undefined ? defaults.lng : "";
  document.getElementById("latitude").value = lat;
  document.getElementById("longitude").value = lng;
  document.getElementById("address").value = defaults.address || "";
  var colorInput = document.getElementById("pinColor");
  var colorValue = defaults.pinColor || "#e74c3c";
  if (colorInput) colorInput.value = colorValue;
  updatePinColorSelection(colorValue);
  document.getElementById("imagePreviewModal").innerHTML = "";
  APP_STATE.uploadFiles = [];
}

function handleFiles(files) {
  var previewContainer = document.getElementById("imagePreviewModal");
  if (!previewContainer) return;

  var validFiles = Array.from(files).filter(function (file) {
    if (!Utils.validateImageType(file)) {
      Utils.showNotification(file.name + ": tipo não suportado", "warning");
      return false;
    }
    if (!Utils.validateFileSize(file, 5)) {
      Utils.showNotification(file.name + ": tamanho máximo de 5MB", "warning");
      return false;
    }
    return true;
  });

  if (!validFiles.length) {
    Utils.showNotification("Nenhuma imagem válida foi selecionada", "warning");
    return;
  }

  validFiles.forEach(function (file) {
    var reader = new FileReader();
    reader.onload = function (event) {
      var div = document.createElement("div");
      div.className = "preview-item";

      var img = document.createElement("img");
      img.src = event.target.result;
      img.alt = file.name;
      div.appendChild(img);

      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "remove-image";
      btn.dataset.file = file.name;
      var icon = document.createElement("i");
      icon.className = "fas fa-times";
      btn.appendChild(icon);
      div.appendChild(btn);

      previewContainer.appendChild(div);
    };
    reader.readAsDataURL(file);
  });

  APP_STATE.uploadFiles.push.apply(APP_STATE.uploadFiles, validFiles);
  Utils.showNotification(validFiles.length + " imagem(ns) adicionada(s)", "success");
}

async function handleSubmit(event) {
  event.preventDefault();
  Logger.info("Submetendo ação inclusiva...");
  if (handleSubmit._inFlight) {
    Logger.warn("Envio já em andamento");
    return;
  }

  var form = event.target;
  var isValid = true;
  form.querySelectorAll("[required]").forEach(function (field) {
    if (!field.value.trim()) {
      isValid = false;
      field.style.borderColor = "#e74c3c";
    } else {
      field.style.borderColor = "#bdc3c7";
    }
  });

  var enderecoInformado = document.getElementById("address").value.trim();
  var lat = parseFloat(document.getElementById("latitude").value);
  var lng = parseFloat(document.getElementById("longitude").value);

  if (!enderecoInformado && (!Number.isFinite(lat) || !Number.isFinite(lng))) {
    Utils.showNotification("Marque o local no mapa ou informe um endereço", "warning");
    return;
  }
  if (!isValid) {
    Utils.showNotification("Preencha os campos obrigatórios antes de salvar", "warning");
    return;
  }

  var submitBtn = document.getElementById("submitActionBtn");
  var originalText = submitBtn.innerHTML;
  handleSubmit._inFlight = true;
  submitBtn.disabled = true;
  submitBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Salvando...';

  try {
    if (enderecoInformado && enderecoInformado !== "Buscando endereço...") {
      try {
        var geo = await Utils.geocode(enderecoInformado);
        if (geo && Number.isFinite(geo.lat) && Number.isFinite(geo.lng)) {
          lat = geo.lat;
          lng = geo.lng;
          Logger.info("Endereço resolvido via geocoding", geo);
        } else {
          Logger.warn("Geocoding não encontrou o endereço. Usando clique no mapa.");
        }
      } catch (e) {
        Logger.warn("Erro no geocoding; usando clique no mapa", e);
      }
    }

    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      Utils.showNotification("Não foi possível determinar a localização (endereço nem clique).", "warning");
      return;
    }

    var locationData = {
      titulo: document.getElementById("actionName").value.trim(),
      descricao: document.getElementById("actionDescription").value.trim(),
      endereco: enderecoInformado,
      categoria: document.getElementById("actionCategory").value,
      publico_alvo: document.getElementById("publicTarget").value.trim(),
      profissionais: document.getElementById("professionals").value.trim(),
      cor_pin: document.getElementById("pinColor").value,
      latitude: lat,
      longitude: lng,
      contato: {
        telefone: document.getElementById("contactPhone").value.trim(),
        email: document.getElementById("contactEmail").value.trim(),
        site: document.getElementById("contactSite").value.trim(),
      },
      responsavel: document.getElementById("responsible").value.trim(),
      horario_funcionamento: document.getElementById("openingHours").value.trim(),
    };

    var existente = await API.findByTitle(locationData.titulo);
    if (existente) {
      Utils.showNotification("Já existe uma ação chamada \"" + existente.titulo + "\". Escolha outro nome.", "error", 5000);
      return;
    }

    var result = await API.saveLocation(locationData, null, APP_STATE.uploadFiles, []);

    Utils.showNotification("Ação inclusiva cadastrada com sucesso", "success");
    form.reset();
    APP_STATE.uploadFiles = [];
    APP_STATE.pendingLocation = null;
    var preview = document.getElementById("imagePreviewModal");
    if (preview) preview.innerHTML = "";

    closeModal();
    await loadData();
    MapaApp.centerOn(lat, lng, 15);
    Logger.info("Ação cadastrada", result);
  } catch (error) {
    Logger.error("Erro ao cadastrar ação", error);
    Utils.showNotification("Erro ao salvar a ação. Tente novamente.", "error");
  } finally {
    handleSubmit._inFlight = false;
    submitBtn.disabled = false;
    submitBtn.innerHTML = originalText;
  }
}

async function loadData(category, search) {
  Logger.info("Carregando dados...");
  try {
    showLoading(true);
    var filters = {};
    if (category && category !== "all") filters.categoria = category;

    var locations;
    if (search && search.trim()) {
      locations = await API.search(search.trim(), filters);
    } else {
      locations = await API.getAll(filters);
    }

    MapaApp.addMarkers(locations, { fitBounds: true });
    updateLocationsList(locations);
    await updateStats();
    Logger.info(locations.length + " localizações carregadas");
  } catch (error) {
    Logger.error("Erro ao carregar dados", error);
    Utils.showNotification("Erro ao carregar localizações", "error");
  } finally {
    showLoading(false);
  }
}

function updateLocationsList(locations) {
  var container = document.getElementById("locationsContainer");
  var countSpan = document.getElementById("listCount");
  if (!container) return;

  if (countSpan) countSpan.textContent = locations.length + " encontrados";

  container.innerHTML = "";

  if (locations.length === 0) {
    var empty = document.createElement("div");
    empty.className = "empty-state";
    var icon = document.createElement("i");
    icon.className = "fas fa-map-marker-alt";
    empty.appendChild(icon);
    var p = document.createElement("p");
    p.textContent = "Nenhuma ação inclusiva cadastrada ainda.";
    empty.appendChild(p);
    container.appendChild(empty);
    return;
  }

  locations.forEach(function (location) {
    var category = null;
    for (var i = 0; i < MapaApp.categories.length; i++) {
      if (MapaApp.categories[i].id === location.categoria) {
        category = MapaApp.categories[i];
        break;
      }
    }
    var categoryName = category ? category.nome : location.categoria;
    var categoryColor = location.cor_pin || (category ? category.cor : "#3498db");
    var categoryIcon = category ? category.icone : "";
    var imageUrl = location.imagens && location.imagens.length > 0 ? location.imagens[0] : PLACEHOLDER_IMG;

    var card = document.createElement("div");
    card.className = "location-card";
    card.addEventListener("click", function () {
      window.location.href = "detalhes.html?id=" + location.id;
    });

    var imageWrap = document.createElement("div");
    imageWrap.className = "location-card-image";
    var img = document.createElement("img");
    img.src = imageUrl;
    img.alt = location.titulo || "";
    img.loading = "lazy";
    img.onerror = function () { this.onerror = null; this.src = PLACEHOLDER_IMG; };
    imageWrap.appendChild(img);
    card.appendChild(imageWrap);

    var content = document.createElement("div");
    content.className = "location-card-content";

    var h4 = document.createElement("h4");
    h4.textContent = location.titulo || "";
    content.appendChild(h4);

    var badge = document.createElement("span");
    badge.className = "category-badge";
    badge.style.backgroundColor = categoryColor;
    badge.textContent = (categoryIcon ? categoryIcon + " " : "") + categoryName;
    content.appendChild(badge);

    var desc = document.createElement("p");
    desc.textContent = Utils.truncateText(location.descricao || "", 80);
    content.appendChild(desc);

    var footer = document.createElement("div");
    footer.className = "card-footer";

    var address = document.createElement("span");
    address.className = "address";
    var pinIcon = document.createElement("i");
    pinIcon.className = "fas fa-map-pin";
    address.appendChild(pinIcon);
    address.appendChild(document.createTextNode(" " + (location.endereco || "")));
    footer.appendChild(address);

    var views = document.createElement("span");
    views.className = "views";
    var eyeIcon = document.createElement("i");
    eyeIcon.className = "fas fa-eye";
    views.appendChild(eyeIcon);
    views.appendChild(document.createTextNode(" " + (location.visualizacoes || 0)));
    footer.appendChild(views);

    content.appendChild(footer);
    card.appendChild(content);
    container.appendChild(card);
  });
}

async function updateStats() {
  try {
    var stats = await API.getStats();
    var el = document.getElementById("totalCount");
    if (el) el.textContent = stats.total;
  } catch (error) {
    Logger.error("Erro ao atualizar estatísticas", error);
  }
}

function showLoading(show) {
  var container = document.getElementById("locationsContainer");
  if (!container) return;
  if (show) {
    container.innerHTML = '<div class="loading-container"><div class="spinner"></div><p>Carregando ações inclusivas...</p></div>';
  }
}

window.loadData = loadData;
window.updateStats = updateStats;
window.closeDetailsModal = closeDetailsModal;
window.updatePinColorSelection = updatePinColorSelection;

document.addEventListener("DOMContentLoaded", function () {
  var navToggle = document.getElementById("navToggle");
  var navMenu = document.getElementById("navMenu");
  if (!navToggle || !navMenu) return;

  var newToggle = navToggle.cloneNode(true);
  navToggle.parentNode.replaceChild(newToggle, navToggle);
  navToggle = newToggle;

  navToggle.addEventListener("click", function (e) {
    e.stopPropagation();
    navMenu.classList.toggle("active");
    var icon = navToggle.querySelector("i");
    if (icon) icon.className = navMenu.classList.contains("active") ? "fas fa-times" : "fas fa-bars";
  });

  navMenu.querySelectorAll("a, button").forEach(function (link) {
    link.addEventListener("click", function () {
      navMenu.classList.remove("active");
      var icon = navToggle.querySelector("i");
      if (icon) icon.className = "fas fa-bars";
    });
  });

  document.addEventListener("click", function (e) {
    if (!navMenu.contains(e.target) && !navToggle.contains(e.target)) {
      if (navMenu.classList.contains("active")) {
        navMenu.classList.remove("active");
        var icon = navToggle.querySelector("i");
        if (icon) icon.className = "fas fa-bars";
      }
    }
  });

  window.addEventListener("resize", function () {
    if (window.innerWidth > 768) {
      navMenu.classList.remove("active");
      var icon = navToggle.querySelector("i");
      if (icon) icon.className = "fas fa-bars";
    }
  });
});
