/**
 * Admin - Projeto PertenSer
 * Versão: 1.0.0
 * Página de gerenciamento de todas as ações cadastradas.
 * Permite visualizar, editar e excluir (individual ou em grupo).
 */

const ADMIN_STATE = {
  locations: [],
  categories: [],
  selected: new Set(),
  isDeleting: false,
};

const PLACEHOLDER_IMG_ADMIN =
  "data:image/svg+xml;charset=UTF-8,%3Csvg xmlns='http://www.w3.org/2000/svg' width='400' height='300'%3E%3Crect fill='%230d2b45' width='400' height='300'/%3E%3Ctext fill='%23F4C542' font-family='Arial' font-size='24' x='50%25' y='50%25' text-anchor='middle' dominant-baseline='middle'%3ESem Imagem%3C/text%3E%3C/svg%3E";

// ===== INICIALIZAÇÃO =====
document.addEventListener("DOMContentLoaded", async () => {
  Logger.info("Iniciando página de administração...");

  try {
    if (!window.FIREBASE_CONFIG) {
      throw new Error("Firebase não configurado");
    }

    API.init(window.FIREBASE_CONFIG);

    ADMIN_STATE.categories = await API.createDefaultCategories();

    setupAdminEvents();
    await loadAdminData();

    // Limpeza automática de duplicatas (mantém o mais recente de cada título)
    await deduplicateLocations();

    Logger.info("Página de administração pronta");
  } catch (error) {
    Logger.error("Erro ao iniciar administração", error);
    Utils.showNotification("Erro ao carregar a página. Recarregue.", "error");
    const loading = document.getElementById("adminLoading");
    if (loading) loading.style.display = "none";
  }
});

// ===== EVENTOS =====
function setupAdminEvents() {
  const searchInput = document.getElementById("adminSearch");
  if (searchInput) {
    searchInput.addEventListener(
      "input",
      Utils.debounce(() => renderAdminList(), 300),
    );
  }

  const selectAllBtn = document.getElementById("selectAllBtn");
  if (selectAllBtn) {
    selectAllBtn.addEventListener("click", () => {
      const visible = getFilteredLocations();
      const allSelected =
        visible.length > 0 && visible.every((l) => ADMIN_STATE.selected.has(l.id));

      if (allSelected) {
        visible.forEach((l) => ADMIN_STATE.selected.delete(l.id));
      } else {
        visible.forEach((l) => ADMIN_STATE.selected.add(l.id));
      }
      renderAdminList();
    });
  }

  const deleteSelectedBtn = document.getElementById("deleteSelectedBtn");
  if (deleteSelectedBtn) {
    deleteSelectedBtn.addEventListener("click", async () => {
      const ids = Array.from(ADMIN_STATE.selected);
      if (ids.length === 0) {
        Utils.showNotification("Nenhuma ação selecionada", "warning");
        return;
      }
      await deleteMultiple(ids);
    });
  }

  // Botão sanduíche (mesma lógica dos outros arquivos)
  const navToggle = document.getElementById("navToggle");
  const navMenu = document.getElementById("navMenu");
  if (navToggle && navMenu) {
    navToggle.addEventListener("click", () => {
      navMenu.classList.toggle("active");
      const icon = navToggle.querySelector("i");
      if (icon) {
        icon.className = navMenu.classList.contains("active")
          ? "fas fa-times"
          : "fas fa-bars";
      }
    });
  }
}

// ===== CARREGAMENTO =====
async function loadAdminData() {
  const loading = document.getElementById("adminLoading");
  const list = document.getElementById("adminList");
  const empty = document.getElementById("adminEmpty");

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

// ===== AUXILIARES =====
function getFilteredLocations() {
  const term = (document.getElementById("adminSearch")?.value || "")
    .trim()
    .toLowerCase();
  if (!term) return ADMIN_STATE.locations;
  return ADMIN_STATE.locations.filter((l) => {
    const titulo = (l.titulo || "").toLowerCase();
    const endereco = (l.endereco || "").toLowerCase();
    const cat = getCategoryName(l.categoria).toLowerCase();
    return titulo.includes(term) || endereco.includes(term) || cat.includes(term);
  });
}

function getCategoryName(catId) {
  const cat = ADMIN_STATE.categories.find((c) => c.id === catId);
  return cat ? cat.nome : catId || "Sem categoria";
}

function getCategoryIcon(catId) {
  const cat = ADMIN_STATE.categories.find((c) => c.id === catId);
  return cat ? cat.icone : "📍";
}

function getCategoryColor(location) {
  if (location.cor_pin) return location.cor_pin;
  const cat = ADMIN_STATE.categories.find((c) => c.id === location.categoria);
  return cat ? cat.cor : "#3498db";
}

function formatDateSafe(loc) {
  try {
    if (!loc.data_criacao) return "—";
    const d = loc.data_criacao.toDate ? loc.data_criacao.toDate() : loc.data_criacao;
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

// ===== RENDERIZAÇÃO =====
function renderAdminList() {
  const list = document.getElementById("adminList");
  const empty = document.getElementById("adminEmpty");
  const deleteSelectedBtn = document.getElementById("deleteSelectedBtn");
  const selectedCount = document.getElementById("selectedCount");

  const filtered = getFilteredLocations();

  if (selectedCount) selectedCount.textContent = ADMIN_STATE.selected.size;
  if (deleteSelectedBtn) deleteSelectedBtn.disabled = ADMIN_STATE.selected.size === 0;

  if (filtered.length === 0) {
    if (list) list.style.display = "none";
    if (empty) empty.style.display = "block";
    return;
  }

  if (empty) empty.style.display = "none";
  if (list) list.style.display = "block";

  let html = '<div class="admin-cards-grid">';
  for (const loc of filtered) {
    const imageUrl =
      loc.imagens && loc.imagens.length > 0 ? loc.imagens[0] : PLACEHOLDER_IMG_ADMIN;
    const isChecked = ADMIN_STATE.selected.has(loc.id);
    const categoryColor = getCategoryColor(loc);

    html += `
      <div class="admin-card-item ${isChecked ? "selected" : ""}" data-id="${loc.id}">
        <div class="admin-card-check">
          <input type="checkbox" class="admin-checkbox" data-id="${loc.id}" ${isChecked ? "checked" : ""} />
        </div>
        <div class="admin-card-image">
          <img src="${imageUrl}" alt="${Utils.sanitizeHTML(loc.titulo || "")}" loading="lazy"
               onerror="this.onerror=null;this.src='${PLACEHOLDER_IMG_ADMIN}'">
        </div>
        <div class="admin-card-body">
          <h4>${Utils.sanitizeHTML(loc.titulo || "Sem título")}</h4>
          <span class="category-badge" style="background-color:${categoryColor}">
            ${getCategoryIcon(loc.categoria)} ${Utils.sanitizeHTML(getCategoryName(loc.categoria))}
          </span>
          <p class="admin-card-desc">${Utils.sanitizeHTML(Utils.truncateText(loc.descricao || "Sem descrição", 100))}</p>
          <p class="admin-card-meta"><i class="fas fa-map-pin"></i> ${Utils.sanitizeHTML(loc.endereco || "Endereço não informado")}</p>
          <p class="admin-card-meta"><i class="fas fa-calendar"></i> ${formatDateSafe(loc)}</p>
          <div class="admin-card-actions">
            <a href="detalhes.html?id=${loc.id}" class="btn btn-sm btn-secondary">
              <i class="fas fa-eye"></i> Ver
            </a>
            <button type="button" class="btn btn-sm btn-primary btn-edit" data-id="${loc.id}">
              <i class="fas fa-edit"></i> Editar
            </button>
            <button type="button" class="btn btn-sm btn-danger btn-delete" data-id="${loc.id}">
              <i class="fas fa-trash"></i> Excluir
            </button>
          </div>
        </div>
      </div>
    `;
  }
  html += "</div>";

  if (list) {
    list.innerHTML = html;

    list.querySelectorAll(".admin-checkbox").forEach((cb) => {
      cb.addEventListener("change", () => {
        const id = cb.dataset.id;
        if (cb.checked) ADMIN_STATE.selected.add(id);
        else ADMIN_STATE.selected.delete(id);
        renderAdminList();
      });
    });

    list.querySelectorAll(".btn-edit").forEach((btn) => {
      btn.addEventListener("click", () => handleEdit(btn.dataset.id));
    });

    list.querySelectorAll(".btn-delete").forEach((btn) => {
      btn.addEventListener("click", () => handleDelete(btn.dataset.id));
    });
  }
}

// ===== SENHA =====
async function verificarSenha(acao) {
  return new Promise((resolve) => {
    const senhaCorreta = window.APP_CONFIG?.adminPassword || "pertencer2024";
    const senhaDigitada = prompt(
      `🔒 Para ${acao}, digite a senha de administrador:`,
      "",
    );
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

// ===== EDITAR =====
async function handleEdit(id) {
  const ok = await verificarSenha("editar esta ação");
  if (!ok) return;
  window.location.href = `cadastro.html?id=${id}`;
}

// ===== EXCLUIR UMA =====
async function handleDelete(id) {
  const ok = await verificarSenha("excluir esta ação");
  if (!ok) return;

  const loc = ADMIN_STATE.locations.find((l) => l.id === id);
  const nome = loc ? loc.titulo : "esta ação";

  if (
    !confirm(
      `Tem certeza que deseja excluir "${nome}"? Esta ação não pode ser desfeita.`,
    )
  ) {
    return;
  }

  try {
    await API.delete(id);
    ADMIN_STATE.locations = ADMIN_STATE.locations.filter((l) => l.id !== id);
    ADMIN_STATE.selected.delete(id);
    Utils.showNotification("Ação excluída com sucesso", "success");
    renderAdminList();
  } catch (error) {
    Logger.error("Erro ao excluir ação", error);
    Utils.showNotification("Erro ao excluir ação", "error");
  }
}

// ===== EXCLUIR VÁRIAS =====
async function deleteMultiple(ids) {
  if (ADMIN_STATE.isDeleting) return;

  const ok = await verificarSenha(`excluir ${ids.length} ação(ões)`);
  if (!ok) return;

  if (
    !confirm(
      `Tem certeza que deseja excluir ${ids.length} ação(ões)? Esta ação não pode ser desfeita.`,
    )
  ) {
    return;
  }

  ADMIN_STATE.isDeleting = true;
  const btn = document.getElementById("deleteSelectedBtn");
  const originalHTML = btn.innerHTML;
  btn.disabled = true;
  btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Excluindo...';

  let sucessos = 0;
  let falhas = 0;

  for (const id of ids) {
    try {
      await API.delete(id);
      ADMIN_STATE.locations = ADMIN_STATE.locations.filter((l) => l.id !== id);
      ADMIN_STATE.selected.delete(id);
      sucessos++;
    } catch (error) {
      Logger.error(`Erro ao excluir ${id}`, error);
      falhas++;
    }
  }

  ADMIN_STATE.isDeleting = false;
  btn.innerHTML = originalHTML;
  btn.disabled = ADMIN_STATE.selected.size === 0;

  if (falhas === 0) {
    Utils.showNotification(
      `${sucessos} ação(ões) excluída(s) com sucesso`,
      "success",
    );
  } else {
    Utils.showNotification(
      `${sucessos} excluída(s), ${falhas} com erro. Veja o console.`,
      "warning",
      5000,
    );
  }

  renderAdminList();
}

// ===== LIMPEZA AUTOMÁTICA DE DUPLICATAS =====
/**
 * Mantém apenas o registro mais recente de cada título (normalizado)
 * e exclui os demais. Executado ao carregar a página de administração.
 */
async function deduplicateLocations() {
  try {
    const all = await API.getAll();
    const groups = new Map();

    for (const loc of all) {
      const key = normalizeTitle(loc.titulo);
      if (!key) continue;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(loc);
    }

    const toDelete = [];
    for (const [, group] of groups) {
      if (group.length <= 1) continue;

      group.sort((a, b) => {
        const da = getTimestamp(a.data_criacao);
        const db = getTimestamp(b.data_criacao);
        return db - da;
      });

      for (let i = 1; i < group.length; i++) {
        toDelete.push(group[i]);
      }
    }

    if (toDelete.length === 0) {
      Logger.info("Nenhuma duplicata encontrada");
      return;
    }

    Logger.warn(
      `${toDelete.length} duplicata(s) encontrada(s) — excluindo automaticamente...`,
    );

    let excluidas = 0;
    for (const loc of toDelete) {
      try {
        await API.delete(loc.id);
        ADMIN_STATE.locations = ADMIN_STATE.locations.filter((l) => l.id !== loc.id);
        excluidas++;
        Logger.info(`Duplicata removida: "${loc.titulo}" (id ${loc.id})`);
      } catch (error) {
        Logger.error(`Erro ao remover duplicata ${loc.id}`, error);
      }
    }

    if (excluidas > 0) {
      Utils.showNotification(
        `${excluidas} duplicata(s) removida(s) automaticamente`,
        "info",
        4000,
      );
      await loadAdminData();
    }
  } catch (error) {
    Logger.error("Erro na limpeza de duplicatas", error);
  }
}
