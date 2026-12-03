/**
 * Admin - Projeto PertenSer
 * Versão: 1.1.0
 * - Sem template literals (usa DOM API) para evitar 404 de ${...}
 * - Listagem, busca, seleção múltipla e exclusão em grupo
 * - Limpeza automática de duplicatas
 */

const ADMIN_STATE = {
  locations: [],
  categories: [],
  selected: new Set(),
  isDeleting: false,
};

var PLACEHOLDER_IMG_ADMIN =
  "data:image/svg+xml;charset=UTF-8,%3Csvg xmlns='http://www.w3.org/2000/svg' width='400' height='300'%3E%3Crect fill='%230d2b45' width='400' height='300'/%3E%3Ctext fill='%23F4C542' font-family='Arial' font-size='24' x='50%25' y='50%25' text-anchor='middle' dominant-baseline='middle'%3ESem Imagem%3C/text%3E%3C/svg%3E";

document.addEventListener("DOMContentLoaded", async function () {
  Logger.info("Iniciando página de administração...");
  try {
    if (!window.FIREBASE_CONFIG) throw new Error("Firebase não configurado");
    API.init(window.FIREBASE_CONFIG);
    ADMIN_STATE.categories = await API.createDefaultCategories();
    setupAdminEvents();
    await loadAdminData();
    await deduplicateLocations();
    Logger.info("Página de administração pronta");
  } catch (error) {
    Logger.error("Erro ao iniciar administração", error);
    Utils.showNotification("Erro ao carregar a página. Recarregue.", "error");
    var loading = document.getElementById("adminLoading");
    if (loading) loading.style.display = "none";
  }
});

function setupAdminEvents() {
  var searchInput = document.getElementById("adminSearch");
  if (searchInput) searchInput.addEventListener("input", Utils.debounce(function () { renderAdminList(); }, 300));

  var selectAllBtn = document.getElementById("selectAllBtn");
  if (selectAllBtn) {
    selectAllBtn.addEventListener("click", function () {
      var visible = getFilteredLocations();
      var allSelected = visible.length > 0 && visible.every(function (l) { return ADMIN_STATE.selected.has(l.id); });
      if (allSelected) visible.forEach(function (l) { ADMIN_STATE.selected.delete(l.id); });
      else visible.forEach(function (l) { ADMIN_STATE.selected.add(l.id); });
      renderAdminList();
    });
  }

  var deleteSelectedBtn = document.getElementById("deleteSelectedBtn");
  if (deleteSelectedBtn) {
    deleteSelectedBtn.addEventListener("click", async function () {
      var ids = Array.from(ADMIN_STATE.selected);
      if (ids.length === 0) { Utils.showNotification("Nenhuma ação selecionada", "warning"); return; }
      await deleteMultiple(ids);
    });
  }

  var navToggle = document.getElementById("navToggle");
  var navMenu = document.getElementById("navMenu");
  if (navToggle && navMenu) {
    navToggle.addEventListener("click", function () {
      navMenu.classList.toggle("active");
      var icon = navToggle.querySelector("i");
      if (icon) icon.className = navMenu.classList.contains("active") ? "fas fa-times" : "fas fa-bars";
    });
  }
}

async function loadAdminData() {
  var loading = document.getElementById("adminLoading");
  var list = document.getElementById("adminList");
  var empty = document.getElementById("adminEmpty");
  if (loading) loading.style.display = "flex";
  if (list) list.style.display = "none";
  if (empty) empty.style.display = "none";

  try {
    ADMIN_STATE.locations = await API.getAll();
    ADMIN_STATE.selected.clear();
    if (loading) loading.style.display = "none";
    renderAdminList();
  } catch (error) {
    Logger.error("Erro ao carregar ações", error);
    if (loading) loading.style.display = "none";
    Utils.showNotification("Erro ao carregar ações", "error");
  }
}

function getFilteredLocations() {
  var input = document.getElementById("adminSearch");
  var term = (input ? input.value : "").trim().toLowerCase();
  if (!term) return ADMIN_STATE.locations;
  return ADMIN_STATE.locations.filter(function (l) {
    var titulo = (l.titulo || "").toLowerCase();
    var endereco = (l.endereco || "").toLowerCase();
    var cat = getCategoryName(l.categoria).toLowerCase();
    return titulo.indexOf(term) !== -1 || endereco.indexOf(term) !== -1 || cat.indexOf(term) !== -1;
  });
}

function getCategoryName(catId) {
  for (var i = 0; i < ADMIN_STATE.categories.length; i++) {
    if (ADMIN_STATE.categories[i].id === catId) return ADMIN_STATE.categories[i].nome;
  }
  return catId || "Sem categoria";
}

function getCategoryIcon(catId) {
  for (var i = 0; i < ADMIN_STATE.categories.length; i++) {
    if (ADMIN_STATE.categories[i].id === catId) return ADMIN_STATE.categories[i].icone;
  }
  return "📍";
}

function getCategoryColor(location) {
  if (location.cor_pin) return location.cor_pin;
  for (var i = 0; i < ADMIN_STATE.categories.length; i++) {
    if (ADMIN_STATE.categories[i].id === location.categoria) return ADMIN_STATE.categories[i].cor;
  }
  return "#3498db";
}

function formatDateSafe(loc) {
  try {
    if (!loc.data_criacao) return "—";
    var d = loc.data_criacao.toDate ? loc.data_criacao.toDate() : loc.data_criacao;
    return Utils.formatDate(d, "DD/MM/YYYY HH:mm");
  } catch (e) {
    return "—";
  }
}

function normalizeTitle(titulo) {
  if (!titulo) return "";
  return String(titulo).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();
}

function getTimestamp(dataCriacao) {
  if (!dataCriacao) return 0;
  try {
    if (dataCriacao.toDate) return dataCriacao.toDate().getTime();
    if (typeof dataCriacao === "object" && "seconds" in dataCriacao) return dataCriacao.seconds * 1000;
    return new Date(dataCriacao).getTime() || 0;
  } catch (e) {
    return 0;
  }
}

function renderAdminList() {
  var list = document.getElementById("adminList");
  var empty = document.getElementById("adminEmpty");
  var deleteSelectedBtn = document.getElementById("deleteSelectedBtn");
  var selectedCount = document.getElementById("selectedCount");

  var filtered = getFilteredLocations();

  if (selectedCount) selectedCount.textContent = ADMIN_STATE.selected.size;
  if (deleteSelectedBtn) deleteSelectedBtn.disabled = ADMIN_STATE.selected.size === 0;

  if (filtered.length === 0
