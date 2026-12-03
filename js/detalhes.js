/**
 * Detalhes - Projeto PertenSer
 * Versão: 1.2.0
 * - Preenche telefone, email, site, horário e responsável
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
      Utils.showNotification("Operacao cancelada pelo
