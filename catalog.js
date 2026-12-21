(function () {
  const grid = document.querySelector("#product-grid");
  const status = document.querySelector("#catalog-status");
  const searchInput = document.querySelector("#product-search");
  const filterButtons = Array.from(document.querySelectorAll("[data-catalog-filter]"));
  const categoryLinks = Array.from(document.querySelectorAll("[data-catalog-category]"));

  if (!grid || !status) return;

  const categoryNames = {
    accessoires: "Accessoires",
    appareils: "Appareils",
    vetements: "Vêtements"
  };

  let products = [];
  let activeCategory = categoryNames[grid.dataset.category] ? grid.dataset.category : "all";
  let query = "";

  const normalize = (value) =>
    String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("fr");

  const setCategory = (category) => {
    activeCategory = categoryNames[category] ? category : "all";
    filterButtons.forEach((button) => {
      const selected = button.dataset.catalogFilter === activeCategory;
      button.classList.toggle("is-active", selected);
      button.setAttribute("aria-pressed", String(selected));
    });
    render();
  };

  const safeImageUrl = (value) => {
    try {
      const url = new URL(String(value || "").trim(), document.baseURI);
      return url.protocol === "http:" || url.protocol === "https:" ? url.href : "";
    } catch {
      return "";
    }
  };

  const formatPrice = (value) => {
    try {
      return BigInt(value).toLocaleString("fr-GN") + " GNF";
    } catch {
      return String(value) + " GNF";
    }
  };

  const makeProductCard = (product) => {
    const card = document.createElement("article");
    card.className = "product-card";

    const imageWrap = document.createElement("div");
    imageWrap.className = "product-card-image";

    const image = document.createElement("img");
    const imageUrl = safeImageUrl(product.image_url);
    if (imageUrl) {
      image.src = imageUrl;
      image.alt = product.name || "Article Kam’s Shop";
      image.loading = "lazy";
      image.decoding = "async";
      imageWrap.append(image);
      card.append(imageWrap);
    }

    const copy = document.createElement("div");
    copy.className = "product-card-copy";

    const category = document.createElement("p");
    category.className = "product-card-category";
    category.textContent = categoryNames[product.category] || "Kam’s Shop";

    const title = document.createElement("h3");
    title.textContent = product.name || "Article";

    copy.append(category, title);

    if (product.description) {
      const description = document.createElement("p");
      description.className = "product-card-description";
      description.textContent = product.description;
      copy.append(description);
    }

    const price = document.createElement("p");
    price.className = "product-card-price";
    price.textContent = formatPrice(product.price_gnf);
    copy.append(price);

    const actions = document.createElement("div");
    actions.className = "product-card-actions";

    const addButton = document.createElement("button");
    addButton.className = "button button-primary product-cart-add";
    addButton.type = "button";
    addButton.textContent = "Ajouter au panier";
    addButton.addEventListener("click", () => {
      window.dispatchEvent(new CustomEvent("kams-shop:add-to-cart", {
        detail: {
          id: String(product.id),
          name: product.name || "Article",
          price_gnf: String(product.price_gnf),
          image_url: product.image_url || ""
        }
      }));
    });

    actions.append(addButton);
    copy.append(actions);
    card.append(copy);
    return card;
  };

  function render() {
    if (!products.length) {
      grid.replaceChildren();
      status.textContent = "Les articles seront bientôt disponibles.";
      return;
    }

    const normalizedQuery = normalize(query);
    const visible = products.filter((product) => {
      const matchesCategory = activeCategory === "all" || product.category === activeCategory;
      const searchable = normalize(
        product.name + " " + product.description + " " + (categoryNames[product.category] || "")
      );
      return matchesCategory && (normalizedQuery === "" || searchable.includes(normalizedQuery));
    });

    grid.replaceChildren(...visible.map(makeProductCard));

    if (!visible.length) {
      status.textContent = normalizedQuery
        ? "Aucun article ne correspond à cette recherche."
        : activeCategory !== "all"
          ? "Aucun article n’est encore disponible dans cette catégorie."
          : "Aucun article n’est encore disponible.";
    } else {
      status.textContent = visible.length === 1
        ? "1 article disponible."
        : visible.length + " articles disponibles.";
    }
  }

  filterButtons.forEach((button) => {
    button.addEventListener("click", () => setCategory(button.dataset.catalogFilter));
  });

  categoryLinks.forEach((link) => {
    link.addEventListener("click", () => setCategory(link.dataset.catalogCategory));
  });

  if (searchInput) {
    searchInput.addEventListener("input", () => {
      query = searchInput.value.trim();
      render();
    });
  }

  async function loadProducts() {
    const client = window.shopSupabase;
    if (!client || typeof client.from !== "function") {
      status.textContent = "Le catalogue est momentanément indisponible.";
      return;
    }

    try {
      const { data, error } = await client
        .from("products")
        .select("id, name, category, description, price_gnf, image_url, created_at")
        .eq("is_active", true)
        .order("created_at", { ascending: false });

      if (error) {
        console.error("Impossible de charger le catalogue.", error);
        status.textContent = "Le catalogue est momentanément indisponible.";
        return;
      }

      products = Array.isArray(data) ? data : [];
      window.shopCatalogProducts = products;
      window.dispatchEvent(new CustomEvent("kams-shop:catalog-loaded", { detail: products }));
      render();
    } catch (error) {
      console.error("Impossible de charger le catalogue.", error);
      status.textContent = "Le catalogue est momentanément indisponible.";
    }
  }

  loadProducts();
})();
