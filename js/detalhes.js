/**
 * Detalhes - Projeto PertenSer
 * Versão: 1.3.0
 * - Preenche todos os campos: telefone, email, site, horário, responsável
 * - Oculta info-item quando o valor está vazio (evita "Não informado" em campos não usados)
 */

let currentLocation = null;

var PLACEHOLDER_IMG = "data:image/svg+xml;charset=UTF-8,%3Csvg xmlns='http://www.w3.org/2000/svg' width='400' height='300'%3E%3Crect fill='%230d2b45' width='400' height='300'/%3E%3Ctext fill='%23F4C542' font-family='Arial' font-size='24' x='50%25' y='50%25' text-anchor='middle' dominant-baseline='middle'%3ESem Imagem%3C/text%3E%3C/svg%3E";

document.addEventListener("DOMContentLoaded", async function () {
  Logger.info("Iniciando pagina de detalhes...");
  try {
    if (!window.FIREBASE_CONFIG) throw new Error("Firebase nao configurado");

    API.init(window.FIREBASE_CONFIG);

    var categories = await API.createDefaultCategories();
    if (window.MapaApp) MapaApp.setCategories(categories);

    var urlParams = Utils.getURLParams();
    var id = urlParams.id;

    if (!id) {
      Utils.showNotification("ID da localizacao nao fornecido", "error");
      document.getElementById("loadingContainer").style.display = "none";
      document.getElementById("detailsContentInner").innerHTML =
        '<div class="error-state"><i class="fas fa-exclamation-triangle"></i><h2>Localizacao nao encontrada</h2><p>O ID da localizacao nao foi fornecido.</p><button onclick="window.location.href=\'index.html\'" class="btn btn-primary"><i class="fas fa-arrow-left"></i> Voltar</button></div>';
      return;
    }

    await loadDetails(id);
    Logger.info("Detalhes carregados com sucesso");
  } catch (error) {
    Logger.error("Erro ao carregar detalhes", error);
    Utils.showNotification("Erro ao carregar detalhes", "error");
  }
});

async function loadDetails(id) {
  try {
    document.getElementById("loadingContainer").style.display = "flex";
    document.getElementById("detailsContentInner").style.display = "none";

    currentLocation = await API.getById(id);
    if (!currentLocation) throw new Error("Localizacao nao encontrada");

    populateDetails(currentLocation);

    document.getElementById("loadingContainer").style.display = "none";
    document.getElementById("detailsContentInner").style.display = "block";

    setupDetailEvents(currentLocation);
    Logger.info("Detalhes da localizacao " + id + " carregados");
  } catch (error) {
    Logger.error("Erro ao carregar detalhes " + id, error);
    document.getElementById("loadingContainer").style.display = "none";
    document.getElementById("detailsContentInner").innerHTML =
      '<div class="error-state"><i class="fas fa-exclamation-triangle"></i><h2>Localizacao nao encontrada</h2><p>Nao foi possivel encontrar a localizacao solicitada.</p><button onclick="window.location.href=\'index.html\'" class="btn btn-primary"><i class="fas fa-arrow-left"></i> Voltar</button></div>';
  }
}

async function verificarSenha(acao) {
  return new Promise(function (resolve) {
    var senhaCorreta = window.APP_CONFIG?.adminPassword || "pertencer2024";
    var senhaDigitada = prompt("🔒 Para " + acao + ", digite a senha de administrador:", "");
    if (senhaDigitada === null) {
      Utils.showNotification("Operacao cancelada pelo usuario.", "info");
      resolve(false);
      return;
    }
    if (senhaDigitada === senhaCorreta) resolve(true);
    else {
      Utils.showNotification("❌ Senha incorreta! Tente novamente.", "error", 3000);
      resolve(false);
    }
  });
}

/**
 * Define o texto do elemento e oculta o info-item pai se o valor for vazio.
 */
function setInfoField(id, value, fallback) {
  var el = document.getElementById(id);
  if (!el) return;
  var parent = el.closest(".info-item");
  var v = (value === undefined || value === null) ? "" : String(value).trim();
  if (!v) {
    if (fallback) {
      el.textContent = fallback;
      if (parent) parent.style.display = "";
    } else {
      el.textContent = "";
      if (parent) parent.style.display = "none";
    }
  } else {
    el.textContent = v;
    if (parent) parent.style.display = "";
  }
}

function populateDetails(location) {
  document.getElementById("detailTitulo").textContent = location.titulo || "Sem titulo";

  var category = null;
  if (window.MapaApp && window.MapaApp.categories) {
    for (var i = 0; i < window.MapaApp.categories.length; i++) {
      if (window.MapaApp.categories[i].id === location.categoria) {
        category = window.MapaApp.categories[i];
        break;
      }
    }
  }

  var categoryName = category ? category.nome : location.categoria;
  var categoryColor = location.cor_pin || (category ? category.cor : "#3498db");
  var categoryIcon = category ? category.icone : "📍";

  var badge = document.getElementById("detailCategoria");
  badge.textContent = categoryIcon + " " + categoryName;
  badge.style.backgroundColor = categoryColor;

  // Descrição (sempre mostra, com fallback)
  document.getElementById("detailDescricao").textContent = location.descricao || "Sem descricao";

  // Endereço e público-alvo sempre aparecem (com fallback "Nao informado")
  setInfoField("detailEndereco", location.endereco, "Nao informado");
  setInfoField("detailPublicoAlvo", location.publico_alvo, "Nao informado");
  setInfoField("detailProfissionais", location.profissionais, "Nao informado");

  // Campos opcionais: se vazios, o bloco é ocultado (não mostra "Não informado")
  setInfoField("detailHorario", location.horario_funcionamento, null);
  setInfoField("detailResponsavel", location.responsavel, null);
  setInfoField("detailTelefone", location.contato && location.contato.telefone, null);
  setInfoField("detailEmail", location.contato && location.contato.email, null);
  setInfoField("detailSite", location.contato && location.contato.site, null);

  if (location.data_criacao) {
    var data = location.data_criacao.toDate ? location.data_criacao.toDate() : location.data_criacao;
    document.getElementById("detailDataCriacao").textContent = Utils.formatDate(data);
  } else {
    document.getElementById("detailDataCriacao").textContent = "Nao informado";
  }

  if (location.imagens && location.imagens.length > 0) {
    setupGallery(location.imagens);
  } else {
    document.getElementById("galleryContainer").innerHTML =
      '<div class="no-images"><i class="fas fa-image"></i><p>Nenhuma imagem disponivel</p></div>';
  }

  setupDetailMap(location);
}

function setupGallery(images) {
  var mainImage = document.getElementById("mainImage");
  var thumbnails = document.getElementById("galleryThumbnails");
  if (!mainImage || !thumbnails) return;

  mainImage.src = images[0];
  mainImage.onerror = function () { this.onerror = null; this.src = PLACEHOLDER_IMG; };
  mainImage.alt = "Imagem principal";

  thumbnails.innerHTML = "";

  for (var i = 0; i < images.length; i++) {
    var url = images[i];
    var img = document.createElement("img");
    img.src = url;
    img.onerror = function () { this.onerror = null; this.src = PLACEHOLDER_IMG; };
    img.alt = "Imagem " + (i + 1);
    img.className = i === 0 ? "active" : "";
    img.dataset.index = i;

    img.addEventListener("click", function () {
      var clickedImg = this;
      mainImage.src = clickedImg.src;
      var allThumbs = document.querySelectorAll("#galleryThumbnails img");
      for (var j = 0; j < allThumbs.length; j++) allThumbs[j].classList.remove("active");
      clickedImg.classList.add("active");
    });

    thumbnails.appendChild(img);
  }
}

function setupDetailMap(location) {
  var mapElement = document.getElementById("detailMap");
  if (!mapElement) return;

  var map = L.map(mapElement, {
    center: [location.latitude, location.longitude],
    zoom: 15,
    zoomControl: true,
  });

  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  }).addTo(map);

  var categoryColor = location.cor_pin || "#3498db";
  var categoryIcon = "📍";

  var icon = L.divIcon({
    className: "detail-marker",
    html: '<div style="background-color:' + categoryColor +
      ';width:40px;height:40px;border-radius:50%;display:flex;align-items:center;' +
      'justify-content:center;border:3px solid white;box-shadow:0 2px 10px rgba(0,0,0,0.3);' +
      'font-size:20px;color:white;">' + categoryIcon + "</div>",
    iconSize: [40, 40],
    iconAnchor: [20, 20],
  });

  L.marker([location.latitude, location.longitude], { icon: icon })
    .addTo(map)
    .bindPopup("<strong>" + Utils.sanitizeHTML(location.titulo) + "</strong>")
    .openPopup();
}

function setupDetailEvents(location) {
  var editBtn = document.getElementById("editBtn");
  if (editBtn) {
    editBtn.addEventListener("click", async function () {
      var senhaOk = await verificarSenha("editar esta acao");
      if (senhaOk) window.location.href = "cadastro.html?id=" + location.id;
    });
  }

  var deleteBtn = document.getElementById("deleteBtn");
  if (deleteBtn) {
    deleteBtn.addEventListener("click", async function () {
      var senhaOk = await verificarSenha("excluir esta acao");
      if (!senhaOk) return;

      if (confirm('Tem certeza que deseja excluir "' + location.titulo + '"? Esta acao nao pode ser desfeita.')) {
        try {
          deleteBtn.disabled = true;
          deleteBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Excluindo...';
          await API.delete(location.id);
          Utils.showNotification("Localizacao excluida com sucesso!", "success");
          setTimeout(function () { window.location.href = "index.html"; }, 1500);
        } catch (error) {
          Logger.error("Erro ao excluir localizacao", error);
          Utils.showNotification("Erro ao excluir localizacao", "error");
          deleteBtn.disabled = false;
          deleteBtn.innerHTML = '<i class="fas fa-trash"></i> Excluir';
        }
      }
    });
  }
}

var style = document.createElement("style");
style.textContent =
  ".error-state{text-align:center;padding:60px 20px}" +
  ".error-state i{font-size:48px;color:#e74c3c;margin-bottom:20px}" +
  ".error-state h2{color:#2c3e50;margin-bottom:10px}" +
  ".error-state p{color:#7f8c8d;margin-bottom:20px}" +
  ".no-images{text-align:center;padding:40px;background-color:#f8f9fa;border-radius:8px}" +
  ".no-images i{font-size:48px;color:#bdc3c7;margin-bottom:10px}" +
  ".no-images p{color:#95a5a6}";
document.head.appendChild(style);
