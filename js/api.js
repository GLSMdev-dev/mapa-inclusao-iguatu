/**
 * API Firebase - Mapa da Inclusão
 * Versão: 1.3.0
 * - Correção: autenticação antes do upload + não propaga erro de upload (evita duplicata)
 * - Novo: findByTitle para bloquear nomes duplicados
 *
 * Gerencia comunicação com Firestore e Storage
 */

class FirebaseAPI {
  constructor() {
    this.db = null;
    this.storage = null;
    this.auth = null;
    this.user = null;
    this.collection = "localizacoes";
    this.categoriesCollection = "categorias";
    this.initialized = false;
    this._authPromise = null;
  }

  init(firebaseConfig) {
    try {
      Logger.info("Inicializando Firebase...");

      firebase.initializeApp(firebaseConfig);

      this.db = firebase.firestore();
      this.db.settings({
        cacheSizeBytes: firebase.firestore.CACHE_SIZE_UNLIMITED,
      });

      this.db
        .enablePersistence()
        .then(() => {
          Logger.info("Persistência offline habilitada");
        })
        .catch((err) => {
          Logger.warn("Persistência offline não disponível", err);
        });

      this.storage = firebase.storage();

      this.auth = firebase.auth();
      this.auth
        .setPersistence(firebase.auth.Auth.Persistence.LOCAL)
        .catch((err) => {
          Logger.warn("Não foi possível definir persistência de autenticação", err);
        });

      this.initialized = true;
      Logger.info("Firebase inicializado com sucesso");
      return true;
    } catch (error) {
      Logger.error("Erro ao inicializar Firebase", error);
      throw error;
    }
  }

  checkInitialized() {
    if (!this.initialized) {
      throw new Error("Firebase não inicializado");
    }
  }

  /**
   * Garante autenticação anônima, aguardando a Promise.
   * Retorna apenas após o usuário estar autenticado.
   */
  async ensureAuthenticated() {
    if (!this.auth) {
      return null;
    }

    if (this.user) {
      return this.user;
    }

    if (this._authPromise) {
      return this._authPromise;
    }

    this._authPromise = this.auth
      .signInAnonymously()
      .then((result) => {
        this.user = result.user;
        Logger.info("Autenticação anônima do Firebase ativada");
        return this.user;
      })
      .catch((error) => {
        Logger.warn("Não foi possível autenticar anonimamente no Firebase", error);
        return null;
      })
      .finally(() => {
        this._authPromise = null;
      });

    return this._authPromise;
  }

  // ===== CRUD =====

  async create(locationData) {
    this.checkInitialized();
    await this.ensureAuthenticated();
    Logger.info("Criando nova localização", locationData);

    try {
      const data = {
        ...locationData,
        imagens: locationData.imagens || [],
        data_criacao: firebase.firestore.FieldValue.serverTimestamp(),
        data_atualizacao: firebase.firestore.FieldValue.serverTimestamp(),
        status: "ativo",
        visualizacoes: 0,
      };

      const docRef = await this.db.collection(this.collection).add(data);
      const docId = docRef.id;

      Logger.info(`Localização criada com ID: ${docId}`);

      await docRef.update({ id: docId });

      return {
        ...data,
        id: docId,
      };
    } catch (error) {
      Logger.error("Erro ao criar localização", error);
      throw error;
    }
  }

  /**
   * Salva uma localização e, se houver arquivos, envia imagens para o Storage.
   * Se o documento já foi criado/atualizado, falhas no upload NÃO propagam como
   * erro (evita duplicação por reenvio).
   */
  async saveLocation(
    locationData,
    existingId = null,
    files = [],
    existingImages = [],
  ) {
    this.checkInitialized();

    await this.ensureAuthenticated();

    const normalizedData = {
      ...locationData,
      imagens: (existingImages || []).filter(Boolean),
    };

    let result;

    try {
      if (existingId) {
        result = await this.update(existingId, normalizedData);
      } else {
        result = await this.create(normalizedData);
      }
    } catch (error) {
      Logger.error("Erro ao criar/atualizar localização (nada foi salvo)", error);
      throw error;
    }

    if (files && files.length > 0) {
      const uploadId = existingId || result.id;
      let uploadedUrls = [];

      try {
        await this.ensureAuthenticated();
        uploadedUrls = await this.uploadMultipleImages(files, uploadId);
        Logger.info(`${uploadedUrls.length} imagem(ns) enviada(s) com sucesso`);
      } catch (error) {
        Logger.warn(
          "Falha no upload de imagens, mas o registro já foi salvo",
          error,
        );
        if (typeof Utils !== "undefined" && Utils.showNotification) {
          Utils.showNotification(
            "Ação salva, mas algumas imagens não puderam ser enviadas.",
            "warning",
            5000,
          );
        }
      }

      if (uploadedUrls.length > 0) {
        const finalImages = [...(normalizedData.imagens || []), ...uploadedUrls];
        try {
          result = await this.update(result.id, {
            ...normalizedData,
            imagens: finalImages,
          });
        } catch (error) {
          Logger.warn("Falha ao anexar imagens ao registro já salvo", error);
        }
      }
    }

    Logger.info("Localização salva com sucesso", result);
    return result;
  }

  async getAll(filters = {}) {
    this.checkInitialized();
    Logger.info("Buscando localizações", filters);

    try {
      let query = this.db.collection(this.collection);

      if (filters.categoria && filters.categoria !== "all") {
        query = query.where("categoria", "==", filters.categoria);
      }

      if (filters.status) {
        query = query.where("status", "==", filters.status);
      }

      query = query.orderBy("data_criacao", "desc");

      const snapshot = await query.get();
      const locations = [];

      snapshot.forEach((doc) => {
        const data = doc.data();
        locations.push({
          id: doc.id,
          ...data,
        });
      });

      Logger.info(`${locations.length} localizações encontradas`);
      return locations;
    } catch (error) {
      Logger.error("Erro ao buscar localizações", error);
      throw error;
    }
  }

  async getById(id) {
    this.checkInitialized();
    Logger.info(`Buscando localização ${id}`);

    try {
      const docRef = this.db.collection(this.collection).doc(id);
      const doc = await docRef.get();

      if (!doc.exists) {
        Logger.warn(`Localização ${id} não encontrada`);
        return null;
      }

      const data = doc.data();

      await docRef.update({
        visualizacoes: firebase.firestore.FieldValue.increment(1),
      });

      return {
        id: doc.id,
        ...data,
      };
    } catch (error) {
      Logger.error(`Erro ao buscar localização ${id}`, error);
      throw error;
    }
  }

  async update(id, data) {
    this.checkInitialized();
    await this.ensureAuthenticated();
    Logger.info(`Atualizando localização ${id}`, data);

    try {
      const docRef = this.db.collection(this.collection).doc(id);

      delete data.id;
      delete data.data_criacao;
      delete data.visualizacoes;

      data.data_atualizacao = firebase.firestore.FieldValue.serverTimestamp();

      await docRef.update(data);

      Logger.info(`Localização ${id} atualizada`);

      const updatedDoc = await docRef.get();
      return {
        id: updatedDoc.id,
        ...updatedDoc.data(),
      };
    } catch (error) {
      Logger.error(`Erro ao atualizar localização ${id}`, error);
      throw error;
    }
  }

  async delete(id) {
    this.checkInitialized();
    Logger.info(`Deletando localização ${id}`);

    try {
      const location = await this.getById(id);

      if (location && location.imagens && location.imagens.length > 0) {
        for (const imageUrl of location.imagens) {
          try {
            const ref = this.storage.refFromURL(imageUrl);
            await ref.delete();
            Logger.info(`Imagem deletada: ${imageUrl}`);
          } catch (e) {
            Logger.warn(`Erro ao deletar imagem ${imageUrl}`, e);
          }
        }
      }

      await this.db.collection(this.collection).doc(id).delete();

      Logger.info(`Localização ${id} deletada`);
      return true;
    } catch (error) {
      Logger.error(`Erro ao deletar localização ${id}`, error);
      throw error;
    }
  }

  async search(searchText, filters = {}) {
    this.checkInitialized();
    Logger.info(`Buscando por: ${searchText}`, filters);

    try {
      const locations = await this.getAll(filters);

      const searchLower = searchText.toLowerCase();
      const results = locations.filter((loc) => {
        const title = (loc.titulo || "").toLowerCase();
        const description = (loc.descricao || "").toLowerCase();
        const address = (loc.endereco || "").toLowerCase();

        return (
          title.includes(searchLower) ||
          description.includes(searchLower) ||
          address.includes(searchLower)
        );
      });

      Logger.info(
        `${results.length} resultados encontrados para "${searchText}"`,
      );
      return results;
    } catch (error) {
      Logger.error("Erro ao buscar localizações", error);
      throw error;
    }
  }

  /**
   * Busca uma localização por título normalizado (sem acentos, case-insensitive).
   * Retorna o registro existente ou null.
   */
  async findByTitle(titulo) {
    this.checkInitialized();
    const key = this._normalizeTitle(titulo);
    if (!key) return null;

    try {
      const snapshot = await this.db.collection(this.collection).get();
      let found = null;
      snapshot.forEach((doc) => {
        const data = doc.data();
        if (this._normalizeTitle(data.titulo) === key) {
          found = { id: doc.id, ...data };
        }
      });
      return found;
    } catch (error) {
      Logger.error("Erro ao buscar por título", error);
      return null;
    }
  }

  _normalizeTitle(titulo) {
    return String(titulo || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  // ===== IMAGENS =====

  async uploadImage(file, locationId) {
    this.checkInitialized();
    Logger.info(`Fazendo upload de imagem para ${locationId}`, file.name);

    try {
      if (!Utils.validateImageType(file)) {
        throw new Error(
          "Tipo de arquivo não suportado. Use JPG, PNG, GIF ou WebP.",
        );
      }

      if (!Utils.validateFileSize(file, 5)) {
        throw new Error("Arquivo muito grande. Máximo 5MB.");
      }

      const extension = file.name.split(".").pop();
      const fileName = `${locationId}/${Date.now()}_${Math.random().toString(36).substr(2, 5)}.${extension}`;

      const ref = this.storage.ref(`imagens/${fileName}`);
      const snapshot = await ref.put(file);
      const downloadURL = await snapshot.ref.getDownloadURL();

      Logger.info(`Imagem enviada: ${downloadURL}`);
      return downloadURL;
    } catch (error) {
      Logger.error("Erro ao fazer upload de imagem", error);
      throw error;
    }
  }

  async uploadMultipleImages(files, locationId) {
    this.checkInitialized();
    await this.ensureAuthenticated();
    Logger.info(`Fazendo upload de ${files.length} imagens para ${locationId}`);

    try {
      const uploadPromises = [];
      const maxFiles = Math.min(files.length, 5);

      for (let i = 0; i < maxFiles; i++) {
        uploadPromises.push(this.uploadImage(files[i], locationId));
      }

      const urls = await Promise.all(uploadPromises);
      Logger.info(`${urls.length} imagens enviadas com sucesso`);
      return urls;
    } catch (error) {
      Logger.error("Erro ao fazer upload de imagens", error);
      throw error;
    }
  }

  async deleteImage(imageUrl) {
    this.checkInitialized();
    Logger.info(`Deletando imagem: ${imageUrl}`);

    try {
      const ref = this.storage.refFromURL(imageUrl);
      await ref.delete();
      Logger.info("Imagem deletada");
      return true;
    } catch (error) {
      Logger.error("Erro ao deletar imagem", error);
      throw error;
    }
  }

  // ===== CATEGORIAS =====

  async getCategories() {
    this.checkInitialized();
    await this.ensureAuthenticated();
    Logger.info("Buscando categorias");

    try {
      const snapshot = await this.db
        .collection(this.categoriesCollection)
        .get();
      const categories = [];

      snapshot.forEach((doc) => {
        categories.push({
          id: doc.id,
          ...doc.data(),
        });
      });

      categories.sort((a, b) => a.nome.localeCompare(b.nome));

      Logger.info(`${categories.length} categorias encontradas`);
      return categories;
    } catch (error) {
      Logger.error("Erro ao buscar categorias", error);
      throw error;
    }
  }

  async createDefaultCategories() {
    this.checkInitialized();
    Logger.info("Garantindo categorias do Projeto PertenSer...");

    const defaultCategories = [
      {
        id: "clinicas-servicos",
        nome: "Clínicas e Serviços",
        icone: "🏥",
        cor: "#2ecc71",
      },
      {
        id: "salas-atendimento-educacional-especializado",
        nome: "Salas de Atendimento Educacional Especializado",
        icone: "🎓",
        cor: "#3498db",
      },
      {
        id: "projetos-inclusivos",
        nome: "Projetos Inclusivos",
        icone: "🤝",
        cor: "#9b59b6",
      },
      {
        id: "associacoes",
        nome: "Associações",
        icone: "🏛️",
        cor: "#e67e22",
      },
      {
        id: "servicos-publicos-saude-mental",
        nome: "Serviços Públicos de Saúde Mental",
        icone: "🧠",
        cor: "#16a085",
      },
      {
        id: "turismo-servicos",
        nome: "Turismo e Serviços",
        icone: "✈️",
        cor: "#f39c12",
      },
    ];

    try {
      const existing = await this.getCategories();
      const categoriesToReturn = [...existing];

      for (const category of defaultCategories) {
        const existingCategory = categoriesToReturn.find(
          (item) => item.id === category.id,
        );

        if (!existingCategory) {
          await this.db
            .collection(this.categoriesCollection)
            .doc(category.id)
            .set(category);
          categoriesToReturn.push(category);
        } else if (
          existingCategory.nome !== category.nome ||
          existingCategory.icone !== category.icone ||
          existingCategory.cor !== category.cor
        ) {
          await this.db
            .collection(this.categoriesCollection)
            .doc(category.id)
            .set({ ...existingCategory, ...category }, { merge: true });
          Object.assign(existingCategory, { ...existingCategory, ...category });
        }
      }

      categoriesToReturn.sort((a, b) => a.nome.localeCompare(b.nome));
      Logger.info(`${categoriesToReturn.length} categorias disponíveis`);
      return categoriesToReturn;
    } catch (error) {
      Logger.error("Erro ao criar categorias padrão", error);
      throw error;
    }
  }

  // ===== ESTATÍSTICAS =====

  async getStats() {
    this.checkInitialized();
    Logger.info("Buscando estatísticas...");

    try {
      const locations = await this.getAll();
      const categories = await this.getCategories();

      const categoryCount = {};
      let totalViews = 0;
      let totalImages = 0;

      locations.forEach((loc) => {
        const cat = loc.categoria || "sem_categoria";
        categoryCount[cat] = (categoryCount[cat] || 0) + 1;
        totalViews += loc.visualizacoes || 0;
        totalImages += (loc.imagens || []).length;
      });

      const categoryStats = {};
      categories.forEach((cat) => {
        categoryStats[cat.id] = {
          nome: cat.nome,
          cor: cat.cor,
          icone: cat.icone,
          total: categoryCount[cat.id] || 0,
        };
      });

      const stats = {
        total: locations.length,
        totalViews,
        totalImages,
        categories: categoryStats,
        byCategory: categoryCount,
      };

      Logger.info("Estatísticas obtidas com sucesso", stats);
      return stats;
    } catch (error) {
      Logger.error("Erro ao buscar estatísticas", error);
      throw error;
    }
  }
}

const API = new FirebaseAPI();
window.API = API;
