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
  if (searchInput) {
    searchInput.addEventListener("input", Utils.debounce(function () {
      renderAdminList();
    }, 300));
  }

  var selectAllBtn = document.getElementById("selectAllBtn");
  if (selectAllBtn) {
    selectAllBtn.addEventListener("click", function () {
      var visible = getFilteredLocations();
      var allSelected = visible.length > 0 && visible.every(function (l) {
        return ADMIN_STATE.selected.has(l.id);
      });
      if (allSelected) {
        visible.forEach(function (l) { ADMIN_STATE.selected.delete(l.id); });
      } else {
        visible.forEach(function (l) { ADMIN_STATE.selected.add(l.id); });
      }
      renderAdminList();
    });
  }

  var deleteSelectedBtn = document.getElementById("deleteSelectedBtn");
  if (deleteSelectedBtn) {
    deleteSelectedBtn.addEventListener("click", async function () {
      var ids = Array.from(ADMIN_STATE.selected);
      if (ids.length === 0) {
        Utils.showNotification("Nenhuma ação selecionada", "warning");
        return;
      }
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
  return String(titulo)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function getTimestamp(dataCriacao) {
  if (!dataCriacao) return 0;
  try {
    if (dataCriacao.toDate) return dataCriacao.toDate().getTime();
    if (typeof dataCriacao === "object" && "seconds" in dataCriacao) {
      return dataCriacao.seconds * 1000;
    }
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

  if (filtered.length === 0) {
    if (list) list.style.display = "none";
    if (empty) empty.style.display = "block";
    return;
  }

  if (empty) empty.style.display = "none";
  if (list) list.style.display = "block";
  if (!list) return;

  list.innerHTML = "";
  var grid = document.createElement("div");
  grid.className = "admin-cards-grid";

  filtered.forEach(function (loc) {
    var isChecked = ADMIN_STATE.selected.has(loc.id);
    var categoryColor = getCategoryColor(loc);
    var imageUrl = loc.imagens && loc.imagens.length > 0 ? loc.imagens[0] : PLACEHOLDER_IMG_ADMIN;

    var card = document.createElement("div");
    card.className = "admin-card-item" + (isChecked ? " selected" : "");
    card.dataset.id = loc.id;

    var checkWrap = document.createElement("div");
    checkWrap.className = "admin-card-check";
    var cb = document.createElement("input");
    cb.type = "checkbox";
    cb.className = "admin-checkbox";
    cb.dataset.id = loc.id;
    cb.checked = isChecked;
    cb.addEventListener("change", function () {
      if (cb.checked) ADMIN_STATE.selected.add(loc.id);
      else ADMIN_STATE.selected.delete(loc.id);
      renderAdminList();
    });
    checkWrap.appendChild(cb);
    card.appendChild(checkWrap);

    var imageWrap = document.createElement("div");
    imageWrap.className = "admin-card-image";
    var img = document.createElement("img");
    img.src = imageUrl;
    img.alt = loc.titulo || "";
    img.loading = "lazy";
    img.onerror = function () { this.onerror = null; this.src = PLACEHOLDER_IMG_ADMIN; };
    imageWrap.appendChild(img);
    card.appendChild(imageWrap);

    var body = document.createElement("div");
    body.className = "admin-card-body";

    var h4 = document.createElement("h4");
    h4.textContent = loc.titulo || "Sem título";
    body.appendChild(h4);

    var badge = document.createElement("span");
    badge.className = "category-badge";
    badge.style.backgroundColor = categoryColor;
    badge.textContent = getCategoryIcon(loc.categoria) + " " + getCategoryName(loc.categoria);
    body.appendChild(badge);

    var desc = document.createElement("p");
    desc.className = "admin-card-desc";
    desc.textContent = Utils.truncateText(loc.descricao || "Sem descrição", 100);
    body.appendChild(desc);

    var metaAddress = document.createElement("p");
    metaAddress.className = "admin-card-meta";
    var iconPin = document.createElement("i");
    iconPin.className = "fas fa-map-pin";
    metaAddress.appendChild(iconPin);
    metaAddress.appendChild(document.createTextNode(" " + (loc.endereco || "Endereço não informado")));
    body.appendChild(metaAddress);

    var metaDate = document.createElement("p");
    metaDate.className = "admin-card-meta";
    var iconCal = document.createElement("i");
    iconCal.className = "fas fa-calendar";
    metaDate.appendChild(iconCal);
    metaDate.appendChild(document.createTextNode(" " + formatDateSafe(loc)));
    body.appendChild(metaDate);

    var actions = document.createElement("div");
    actions.className = "admin-card-actions";

    var viewBtn = document.createElement("a");
    viewBtn.className = "btn btn-sm btn-secondary";
    viewBtn.href = "detalhes.html?id=" + loc.id;
    var iconEye = document.createElement("i");
    iconEye.className = "fas fa-eye";
    viewBtn.appendChild(iconEye);
    viewBtn.appendChild(document.createTextNode(" Ver"));
    actions.appendChild(viewBtn);

    var editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.className = "btn btn-sm btn-primary btn-edit";
    editBtn.dataset.id = loc.id;
    var iconEdit = document.createElement("i");
    iconEdit.className = "fas fa-edit";
    editBtn.appendChild(iconEdit);
    editBtn.appendChild(document.createTextNode(" Editar"));
    editBtn.addEventListener("click", function () { handleEdit(loc.id); });
    actions.appendChild(editBtn);

    var delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "btn btn-sm btn-danger btn-delete";
    delBtn.dataset.id = loc.id;
    var iconDel = document.createElement("i");
    iconDel.className = "fas fa-trash";
    delBtn.appendChild(iconDel);
    delBtn.appendChild(document.createTextNode(" Excluir"));
    delBtn.addEventListener("click", function () { handleDelete(loc.id); });
    actions.appendChild(delBtn);

    body.appendChild(actions);
    card.appendChild(body);
    grid.appendChild(card);
  });

  list.appendChild(grid);
}

async function verificarSenha(acao) {
  return new Promise(function (resolve) {
    var senhaCorreta = (window.APP_CONFIG && window.APP_CONFIG.adminPassword) || "pertencer2024";
    var senhaDigitada = prompt("🔒 Para " + acao + ", digite a senha de administrador:", "");
    if (senhaDigitada === null) {
      Utils.showNotification("Operação cancelada", "info");
      resolve(false);
      return;
    }
    if (senhaDigitada === senhaCorreta) {
      resolve(true);
    } else {
      Utils.showNotification("❌ Senha incorreta!", "error", 3000);
      resolve(false);
    }
  });
}

async function handleEdit(id) {
  var ok = await verificarSenha("editar esta ação");
  if (!ok) return;
  window.location.href = "cadastro.html?id=" + id;
}

async function handleDelete(id) {
  var ok = await verificarSenha("excluir esta ação");
  if (!ok) return;

  var loc = null;
  for (var i = 0; i < ADMIN_STATE.locations.length; i++) {
    if (ADMIN_STATE.locations[i].id === id) {
      loc = ADMIN_STATE.locations[i];
      break;
    }
  }
  var nome = loc ? loc.titulo : "esta ação";

  if (!confirm("Tem certeza que deseja excluir \"" + nome + "\"? Esta ação não pode ser desfeita.")) {
    return;
  }

  try {
    await API.delete(id);
    ADMIN_STATE.locations = ADMIN_STATE.locations.filter(function (l) {
      return l.id !== id;
    });
    ADMIN_STATE.selected.delete(id);
    Utils.showNotification("Ação excluída com sucesso", "success");
    renderAdminList();
  } catch (error) {
    Logger.error("Erro ao excluir ação", error);
    Utils.showNotification("Erro ao excluir ação", "error");
  }
}

async function deleteMultiple(ids) {
  if (ADMIN_STATE.isDeleting) return;

  var ok = await verificarSenha("excluir " + ids.length + " ação(ões)");
  if (!ok) return;

  if (!confirm("Tem certeza que deseja excluir " + ids.length + " ação(ões)? Esta ação não pode ser desfeita.")) {
    return;
  }

  ADMIN_STATE.isDeleting = true;
  var btn = document.getElementById("deleteSelectedBtn");
  var originalHTML = btn.innerHTML;
  btn.disabled = true;
  btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Excluindo...';

  var sucessos = 0;
  var falhas = 0;

  for (var i = 0; i < ids.length; i++) {
    try {
      await API.delete(ids[i]);
      ADMIN_STATE.locations = ADMIN_STATE.locations.filter(function (l) {
        return l.id !== ids[i];
      });
      ADMIN_STATE.selected.delete(ids[i]);
      sucessos++;
    } catch (error) {
      Logger.error("Erro ao excluir " + ids[i], error);
      falhas++;
    }
  }

  ADMIN_STATE.isDeleting = false;
  btn.innerHTML = originalHTML;
  btn.disabled = ADMIN_STATE.selected.size === 0;

  if (falhas === 0) {
    Utils.showNotification(sucessos + " ação(ões) excluída(s) com sucesso", "success");
  } else {
    Utils.showNotification(sucessos + " excluída(s), " + falhas + " com erro. Veja o console.", "warning", 5000);
  }

  renderAdminList();
}

async function deduplicateLocations() {
  try {
    var all = await API.getAll();
    var groups = {};

    all.forEach(function (loc) {
      var key = normalizeTitle(loc.titulo);
      if (!key) return;
      if (!groups[key]) groups[key] = [];
      groups[key].push(loc);
    });

    var toDelete = [];
    Object.keys(groups).forEach(function (key) {
      var group = groups[key];
      if (group.length <= 1) return;
      group.sort(function (a, b) {
        return getTimestamp(b.data_criacao) - getTimestamp(a.data_criacao);
      });
      for (var i = 1; i < group.length; i++) {
        toDelete.push(group[i]);
      }
    });

    if (toDelete.length === 0) {
      Logger.info("Nenhuma duplicata encontrada");
      return;
    }

    Logger.warn(toDelete.length + " duplicata(s) encontrada(s) — excluindo automaticamente...");

    var excluidas = 0;
    for (var i = 0; i < toDelete.length; i++) {
      try {
        await API.delete(toDelete[i].id);
        ADMIN_STATE.locations = ADMIN_STATE.locations.filter(function (l) {
          return l.id !== toDelete[i].id;
        });
        excluidas++;
      } catch (error) {
        Logger.error("Erro ao remover duplicata " + toDelete[i].id, error);
      }
    }

    if (excluidas > 0) {
      Utils.showNotification(excluidas + " duplicata(s) removida(s) automaticamente", "info", 4000);
      await loadAdminData();
    }
  } catch (error) {
    Logger.error("Erro na limpeza de duplicatas", error);
  }
}
