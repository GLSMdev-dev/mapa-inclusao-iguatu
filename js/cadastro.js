/**
 * Cadastro / Edição - Mapa da Inclusão
 * Versão: 1.5.0
 * - Edição permite adicionar/remover qualquer campo, incluindo imagens
 * - Separação correta: existentes mantidas | existentes removidas | novas
 * - Remoção no Storage só ocorre após o update do Firestore ter sucesso
 * - Bloqueio de duplo-clique
 * - Verificação de título duplicado antes de salvar
 */

document.addEventListener("DOMContentLoaded", async () => {
  Logger.info("Iniciando formulário de cadastro/edição...");

  try {
    if (!window.FIREBASE_CONFIG) {
      throw new Error("Firebase não configurado");
    }

    API.init(window.FIREBASE_CONFIG);

    const categories = await API.createDefaultCategories();
    MapaApp.setCategories(categories);

    populateCategorySelect(categories);

    const mapElement = document.getElementById("map");
    MapaApp.init(mapElement, {
      center: [-6.3616, -39.2925],
      zoom: 14,
    });

    // Estado de imagens da edição
    window.uploadFiles = []; // File[] novas
    window.removedImageUrls = []; // string[] URLs a excluir do Storage após save

    const urlParams = Utils.getURLParams();
    if (urlParams.id) {
      await loadLocationForEdit(urlParams.id);
    }

    setupFormEvents();

    MapaApp.centerOn(-6.3616, -39.2925);

    Logger.info("Formulário inicializado");
  } catch (error) {
    Logger.error("Erro ao inicializar formulário", error);
    Utils.showNotification("Erro ao carregar formulário", "error");
  }
});

// ===== POPULAR CATEGORIAS =====
function populateCategorySelect(categories) {
  const select = document.getElementById("categoria");
  if (!select) return;

  select.innerHTML = '<option value="">Selecione uma categoria</option>';

  categories.forEach((category) => {
    const option = document.createElement("option");
    option.value = category.id;
    option.textContent = `${category.icone} ${category.nome}`;
    select.appendChild(option);
  });
}

// ===== CARREGAR PARA EDIÇÃO =====
async function loadLocationForEdit(id) {
  try {
    Logger.info(`Carregando localização ${id} para edição...`);

    const location = await API.getById(id);

    if (!location) {
      Utils.showNotification("Localização não encontrada", "error");
      return;
    }

    const form = document.getElementById("locationForm");
    if (form) {
      document.getElementById("titulo").value = location.titulo || "";
      document.getElementById("descricao").value = location.descricao || "";
      document.getElementById("endereco").value = location.endereco || "";
      document.getElementById("categoria").value = location.categoria || "";
      document.getElementById("publicoAlvo").value = location.publico_alvo || "";
      document.getElementById("profissionais").value = location.profissionais || "";
      document.getElementById("latitude").value = location.latitude || "";
      document.getElementById("longitude").value = location.longitude || "";
      document.getElementById("telefone").value = location.contato?.telefone || "";
      document.getElementById("email").value = location.contato?.email || "";
      document.getElementById("site").value = location.contato?.site || "";
      document.getElementById("horario").value =
        location.horario_funcionamento || "";
    }

    // Reset estado de imagens
    window.uploadFiles = [];
    window.removedImageUrls = [];
    const removedListInput = document.getElementById("removedImages");
    if (removedListInput) removedListInput.value = "[]";

    // Renderizar imagens existentes
    const previewContainer = document.getElementById("imagePreview");
    if (previewContainer) {
      previewContainer.innerHTML = "";

      if (location.imagens && location.imagens.length > 0) {
        location.imagens.forEach((url, index) => {
          const div = document.createElement("div");
          div.className = "preview-item";
          div.dataset.existingUrl = url;
          div.innerHTML = `
                        <img src="${url}" alt="Imagem ${index + 1}">
                        <button type="button" class="remove-image" data-url="${url}" title="Remover imagem">
                            <i class="fas fa-times"></i>
                        </button>
                    `;
          previewContainer.appendChild(div);
        });
      }
    }

    const title = document.getElementById("formTitle");
    if (title) {
      title.innerHTML = '<i class="fas fa-edit"></i> Editar Localização';
    }

    form.dataset.editId = id;

    MapaApp.addSelectMarker(location.latitude, location.longitude);

    Logger.info(`Localização ${id} carregada para edição`);
  } catch (error) {
    Logger.error("Erro ao carregar localização para edição", error);
    Utils.showNotification("Erro ao carregar dados para edição", "error");
  }
}

// ===== EVENTOS DO FORMULÁRIO =====
function setupFormEvents() {
  MapaApp.onLocationClick = (latlng) => {
    const { lat, lng } = latlng;
    document.getElementById("latitude").value = lat;
    document.getElementById("longitude").value = lng;
    MapaApp.addSelectMarker(lat, lng);
  };

  const getLocationBtn = document.getElementById("getCurrentLocation");
  if (getLocationBtn) {
    getLocationBtn.addEventListener("click", async () => {
      try {
        const position = await MapaApp.getUserLocation();
        document.getElementById("latitude").value = position.lat;
        document.getElementById("longitude").value = position.lng;
        MapaApp.addSelectMarker(position.lat, position.lng);

        const address = await Utils.reverseGeocode(position.lat, position.lng);
        if (address && address !== "Endereço não encontrado") {
          document.getElementById("endereco").value = address;
        }

        Utils.showNotification("Localização obtida com sucesso!", "success");
      } catch (error) {
        Logger.error("Erro ao obter localização", error);
        Utils.showNotification(
          "Não foi possível obter sua localização",
          "warning",
        );
      }
    });
  }

  setupImageUpload();

  // Remoção de imagem (existente OU nova) — delegação de eventos
  document.addEventListener("click", (e) => {
    if (!e.target.closest(".remove-image")) return;

    const btn = e.target.closest(".remove-image");
    const previewItem = btn.closest(".preview-item");
    if (!previewItem) return;

    const existingUrl = btn.dataset.url;
    const newFileName = btn.dataset.file;

    if (existingUrl) {
      // Imagem existente: marca para exclusão após salvar
      if (!window.removedImageUrls) window.removedImageUrls = [];
      if (!window.removedImageUrls.includes(existingUrl)) {
        window.removedImageUrls.push(existingUrl);
      }
      previewItem.remove();
      Logger.info(`Imagem existente marcada para remoção: ${existingUrl}`);
    } else if (newFileName) {
      // Imagem nova: remove do buffer de upload
      if (window.uploadFiles) {
        window.uploadFiles = window.uploadFiles.filter(
          (f) => f.name !== newFileName,
        );
      }
      previewItem.remove();
      Logger.info(`Imagem nova removida do buffer: ${newFileName}`);
    }
  });

  const form = document.getElementById("locationForm");
  if (form) {
    form.addEventListener("submit", handleSubmit);
  }

  const cancelBtn = document.getElementById("cancelBtn");
  if (cancelBtn) {
    cancelBtn.addEventListener("click", () => {
      if (
        confirm(
          "Tem certeza que deseja cancelar? As alterações não serão salvas.",
        )
      ) {
        window.location.href = "index.html";
      }
    });
  }
}

// ===== UPLOAD DE IMAGENS =====
function setupImageUpload() {
  const dropZone = document.getElementById("dropZone");
  const fileInput = document.getElementById("imageInput");
  const previewContainer = document.getElementById("imagePreview");

  if (!dropZone || !fileInput || !previewContainer) return;

  dropZone.addEventListener("click", () => {
    fileInput.click();
  });

  dropZone.addEventListener("dragover", (e) => {
    e.preventDefault();
    dropZone.style.borderColor = "#3498db";
    dropZone.style.backgroundColor = "#ebf5fb";
  });

  dropZone.addEventListener("dragleave", () => {
    dropZone.style.borderColor = "#bdc3c7";
    dropZone.style.backgroundColor = "#f8f9fa";
  });

  dropZone.addEventListener("drop", (e) => {
    e.preventDefault();
    dropZone.style.borderColor = "#bdc3c7";
    dropZone.style.backgroundColor = "#f8f9fa";

    const files = e.dataTransfer.files;
    if (files.length > 0) {
      handleFiles(files);
    }
  });

  fileInput.addEventListener("change", () => {
    if (fileInput.files.length > 0) {
      handleFiles(fileInput.files);
    }
  });
}

function handleFiles(files) {
  const previewContainer = document.getElementById("imagePreview");
  if (!previewContainer) return;

  if (!window.uploadFiles) window.uploadFiles = [];

  const currentCount = previewContainer.querySelectorAll(".preview-item").length;
  const maxFiles = 5;
  const remaining = maxFiles - currentCount;

  if (remaining <= 0) {
    Utils.showNotification("Máximo de 5 imagens permitidas", "warning");
    return;
  }

  let addedCount = 0;
  const validFiles = [];

  for (const file of files) {
    if (addedCount >= remaining) break;

    if (!Utils.validateImageType(file)) {
      Utils.showNotification(`${file.name}: Tipo não suportado`, "warning");
      continue;
    }

    if (!Utils.validateFileSize(file, 5)) {
      Utils.showNotification(
        `${file.name}: Arquivo muito grande (max 5MB)`,
        "warning",
      );
      continue;
    }

    // Evita duplicar o mesmo arquivo no buffer
    if (window.uploadFiles.some((f) => f.name === file.name && f.size === file.size)) {
      Utils.showNotification(`${file.name}: já adicionado`, "warning");
      continue;
    }

    validFiles.push(file);
    addedCount++;
  }

  if (validFiles.length === 0) {
    Utils.showNotification("Nenhum arquivo válido selecionado", "warning");
    return;
  }

  validFiles.forEach((file) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const div = document.createElement("div");
      div.className = "preview-item";
      div.dataset.newFile = file.name;
      div.innerHTML = `
                <img src="${e.target.result}" alt="${file.name}">
                <button type="button" class="remove-image" data-file="${file.name}" title="Remover imagem">
                    <i class="fas fa-times"></i>
                </button>
            `;
      previewContainer.appendChild(div);
    };
    reader.readAsDataURL(file);
  });

  window.uploadFiles.push(...validFiles);
  Logger.info(
    `${validFiles.length} imagem(ns) nova(s) adicionada(s). Buffer: ${window.uploadFiles.length}`,
  );

  Utils.showNotification(
    `${validFiles.length} imagem(ns) adicionada(s)`,
    "success",
  );
}

// ===== SUBMIT =====
async function handleSubmit(e) {
  e.preventDefault();
  Logger.info("Submetendo formulário...");

  if (handleSubmit._inFlight) {
    Logger.warn("Envio já em andamento, ignorando clique duplicado");
    return;
  }

  try {
    const form = e.target;
    const requiredFields = form.querySelectorAll("[required]");
    let isValid = true;

    requiredFields.forEach((field) => {
      if (!field.value.trim()) {
        isValid = false;
        field.style.borderColor = "#e74c3c";
      } else {
        field.style.borderColor = "#bdc3c7";
      }
    });

    if (!isValid) {
      Utils.showNotification(
        "Preencha todos os campos obrigatórios",
        "warning",
      );
      return;
    }

    const lat = parseFloat(document.getElementById("latitude").value);
    const lng = parseFloat(document.getElementById("longitude").value);

    if (isNaN(lat) || isNaN(lng)) {
      Utils.showNotification("Selecione uma localização no mapa", "warning");
      return;
    }

    const locationData = {
      titulo: document.getElementById("titulo").value.trim(),
      descricao: document.getElementById("descricao").value.trim(),
      endereco: document.getElementById("endereco").value.trim(),
      categoria: document.getElementById("categoria").value,
      latitude: lat,
      longitude: lng,
      contato: {
        telefone: document.getElementById("telefone").value.trim(),
        email: document.getElementById("email").value.trim(),
        site: document.getElementById("site").value.trim(),
      },
      horario_funcionamento: document.getElementById("horario").value.trim(),
      publico_alvo: document.getElementById("publicoAlvo").value.trim(),
      profissionais: document.getElementById("profissionais").value.trim(),
    };

    const isEdit = form.dataset.editId;
    const locationId = isEdit || null;

    // Bloqueia título duplicado (exceto o próprio registro em edição)
    if (locationData.titulo) {
      const existente = await API.findByTitle(locationData.titulo);
      if (existente && existente.id !== locationId) {
        Utils.showNotification(
          `Já existe uma ação chamada "${existente.titulo}". Escolha outro nome.`,
          "error",
          5000,
        );
        return;
      }
    }

    const submitBtn = document.getElementById("submitBtn");
    const originalText = submitBtn.innerHTML;
    handleSubmit._inFlight = true;
    submitBtn.disabled = true;
    submitBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Salvando...';

    // ===== Montar listas finais de imagens =====
    const previewContainer = document.getElementById("imagePreview");
    const existingImages = []; // URLs http(s) mantidas
    if (previewContainer) {
      previewContainer.querySelectorAll(".preview-item").forEach((item) => {
        const url = item.dataset.existingUrl;
        if (url && /^https?:\/\//i.test(url)) {
          existingImages.push(url);
        }
      });
    }
    const filesToUpload = window.uploadFiles || [];

    Logger.info("Imagens no save:", {
      existentesMantidas: existingImages.length,
      novasParaUpload: filesToUpload.length,
      existentesParaRemover: (window.removedImageUrls || []).length,
    });

    // 1) Salvar/atualizar Firestore + subir novas imagens
    const result = await API.saveLocation(
      locationData,
      locationId,
      filesToUpload,
      existingImages,
    );

    // 2) Só depois de persistir com sucesso, remover do Storage as imagens descartadas
    if (isEdit && window.removedImageUrls && window.removedImageUrls.length > 0) {
      for (const url of window.removedImageUrls) {
        try {
          await API.deleteImage(url);
          Logger.info(`Imagem removida do Storage: ${url}`);
        } catch (err) {
          Logger.warn(`Erro ao remover imagem do Storage: ${url}`, err);
        }
      }
      window.removedImageUrls = [];
    }

    if (isEdit) {
      Utils.showNotification("Localização atualizada com sucesso!", "success");
    } else {
      Utils.showNotification("Localização criada com sucesso!", "success");
    }

    Logger.info("Localização salva com sucesso", result);

    // Limpeza
    window.uploadFiles = [];
    if (previewContainer) previewContainer.innerHTML = "";

    setTimeout(() => {
      window.location.href = `detalhes.html?id=${result.id}`;
    }, 1500);
  } catch (error) {
    Logger.error("Erro ao salvar localização", error);
    Utils.showNotification("Erro ao salvar. Tente novamente.", "error");

    const submitBtn = document.getElementById("submitBtn");
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.innerHTML = '<i class="fas fa-save"></i> Salvar';
    }
  } finally {
    handleSubmit._inFlight = false;
  }
}

// ===== AUXILIARES =====
function showNotification(message, type = "info") {
  if (window.Utils && Utils.showNotification) {
    Utils.showNotification(message, type);
  } else {
    alert(message);
  }
}
