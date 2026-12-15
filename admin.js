(function () {
  const supabase = window.shopSupabase;
  const status = document.querySelector("#admin-status");
  const workspace = document.querySelector("#admin-workspace");
  const productForm = document.querySelector("#product-form");
  const productList = document.querySelector("#product-list");
  const productStatus = document.querySelector("#product-status");
  const customerList = document.querySelector("#customer-list");
  const customerStatus = document.querySelector("#customer-status");
  const searchInput = document.querySelector("#product-search");
  const editingId = document.querySelector("#product-id");
  const productsCount = document.querySelector("#stat-products");
  const activeProductsCount = document.querySelector("#stat-active-products");
  const customersCount = document.querySelector("#stat-customers");

  let products = [];
  let profiles = [];

  const categoryNames = {
    accessoires: "Accessoires",
    appareils: "Appareils",
    vetements: "Vêtements"
  };

  function pageUrl(file) {
    return new URL(file, new URL(".", window.location.href)).toString();
  }

  function showStatus(message, state) {
    status.textContent = message;
    status.dataset.state = state || "info";
    status.hidden = false;
  }

  function normalize(value) {
    return String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("fr");
  }

  function formatPrice(value) {
    try {
      return BigInt(value).toLocaleString("fr-GN") + " GNF";
    } catch {
      return String(value) + " GNF";
    }
  }

  function safeImageUrl(value) {
    try {
      const url = new URL(String(value || "").trim(), document.baseURI);
      return url.protocol === "http:" || url.protocol === "https:" ? url.href : "";
    } catch {
      return "";
    }
  }

  function emptyMessage(container, message) {
    const empty = document.createElement("p");
    empty.className = "admin-empty";
    empty.textContent = message;
    container.replaceChildren(empty);
  }

  function renderProducts() {
    const query = normalize(searchInput.value.trim());
    const visible = products.filter((product) => {
      const haystack = normalize(product.name + " " + product.description + " " + (categoryNames[product.category] || ""));
      return haystack.includes(query);
    });

    if (!visible.length) {
      emptyMessage(productList, products.length ? "Aucun produit ne correspond à la recherche." : "Aucun produit dans le catalogue pour le moment.");
      return;
    }

    const cards = visible.map((product) => {
      const card = document.createElement("article");
      card.className = "admin-product";

      const imageUrl = safeImageUrl(product.image_url);
      if (imageUrl) {
        const image = document.createElement("img");
        image.className = "admin-product-image";
        image.src = imageUrl;
        image.alt = "";
        image.loading = "lazy";
        card.append(image);
      }

      const copy = document.createElement("div");
      copy.className = "admin-product-copy";

      const title = document.createElement("h3");
      title.textContent = product.name;

      const meta = document.createElement("p");
      meta.className = "admin-product-meta";
      meta.textContent = (categoryNames[product.category] || product.category) + " · " + formatPrice(product.price_gnf);

      const productStatus = document.createElement("span");
      productStatus.className = "product-status" + (product.is_active ? "" : " is-hidden");
      productStatus.textContent = product.is_active ? "Visible sur le site" : "Masqué";

      copy.append(title, meta, productStatus);

      const actions = document.createElement("div");
      actions.className = "admin-product-actions";

      const edit = document.createElement("button");
      edit.className = "admin-button admin-button-quiet";
      edit.type = "button";
      edit.textContent = "Modifier";
      edit.addEventListener("click", () => openProductForm(product));

      const toggle = document.createElement("button");
      toggle.className = "admin-button admin-button-quiet";
      toggle.type = "button";
      toggle.textContent = product.is_active ? "Masquer" : "Réactiver";
      toggle.addEventListener("click", () => toggleProduct(product));

      actions.append(edit, toggle);
      card.append(copy, actions);
      return card;
    });

    productList.replaceChildren(...cards);
  }

  function renderCustomers() {
    if (!profiles.length) {
      emptyMessage(customerList, "Aucun profil client n’est enregistré.");
      return;
    }

    const cards = profiles.map((profile) => {
      const card = document.createElement("article");
      card.className = "admin-customer";

      const title = document.createElement("h3");
      title.textContent = profile.full_name || "Nom non renseigné";

      const contact = document.createElement("p");
      contact.textContent = profile.phone || "Téléphone non renseigné";

      const address = document.createElement("p");
      const location = [profile.delivery_address, profile.city].filter(Boolean).join(", ");
      address.textContent = location || "Adresse non renseignée";

      card.append(title, contact, address);
      return card;
    });

    customerList.replaceChildren(...cards);
  }

  async function loadProducts() {
    productStatus.textContent = "Chargement des produits…";
    const { data, error } = await supabase
      .from("products")
      .select("id, name, category, description, price_gnf, image_url, is_active, created_at")
      .order("created_at", { ascending: false });

    if (error) {
      productStatus.textContent = "Impossible de charger le catalogue. Vérifiez les règles admin dans Supabase.";
      console.error("Admin product query failed.", error);
      return;
    }

    products = Array.isArray(data) ? data : [];
    productsCount.textContent = String(products.length);
    activeProductsCount.textContent = String(products.filter((product) => product.is_active).length);
    productStatus.textContent = products.length === 1 ? "1 produit" : products.length + " produits";
    renderProducts();
  }

  async function loadProfiles() {
    customerStatus.textContent = "Chargement des clients…";
    const { data, error } = await supabase
      .from("profiles")
      .select("id, full_name, phone, delivery_address, city, created_at")
      .order("created_at", { ascending: false });

    if (error) {
      customerStatus.textContent = "Impossible de charger les profils clients.";
      console.error("Admin customer query failed.", error);
      return;
    }

    profiles = Array.isArray(data) ? data : [];
    customersCount.textContent = String(profiles.length);
    customerStatus.textContent = profiles.length === 1 ? "1 profil client" : profiles.length + " profils clients";
    renderCustomers();
  }

  function openProductForm(product) {
    productForm.hidden = false;
    document.querySelector("#product-form-title").textContent = product ? "Modifier un produit" : "Nouveau produit";
    editingId.value = product ? String(product.id) : "";
    productForm.elements.name.value = product ? product.name : "";
    productForm.elements.category.value = product ? product.category : "accessoires";
    productForm.elements.price_gnf.value = product ? String(product.price_gnf) : "";
    productForm.elements.image_url.value = product ? product.image_url : "";
    productForm.elements.description.value = product ? product.description : "";
    productForm.elements.is_active.checked = product ? Boolean(product.is_active) : true;
    productForm.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  function resetProductForm() {
    productForm.reset();
    editingId.value = "";
    productForm.elements.is_active.checked = true;
    productForm.hidden = true;
    document.querySelector("#product-form-title").textContent = "Nouveau produit";
  }

  async function toggleProduct(product) {
    const { error } = await supabase
      .from("products")
      .update({ is_active: !product.is_active })
      .eq("id", product.id);

    if (error) {
      showStatus("Impossible de modifier la visibilité du produit.", "error");
      return;
    }

    showStatus(product.is_active ? "Produit masqué de la boutique." : "Produit réactivé.", "success");
    await loadProducts();
  }

  productForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!productForm.reportValidity()) return;

    const rawPrice = Number(productForm.elements.price_gnf.value);
    if (!Number.isSafeInteger(rawPrice) || rawPrice < 0) {
      showStatus("Saisissez un prix entier valide en GNF.", "error");
      return;
    }

    const imageValue = productForm.elements.image_url.value.trim();
    if (!safeImageUrl(imageValue)) {
      showStatus("La photo doit être un chemin du site ou une adresse HTTP/HTTPS.", "error");
      return;
    }

    const payload = {
      name: productForm.elements.name.value.trim(),
      category: productForm.elements.category.value,
      description: productForm.elements.description.value.trim(),
      price_gnf: rawPrice,
      image_url: imageValue,
      is_active: productForm.elements.is_active.checked
    };

    const id = editingId.value;
    const saveButton = productForm.querySelector('button[type="submit"]');
    saveButton.disabled = true;
    saveButton.textContent = "Enregistrement…";

    try {
      const result = id
        ? await supabase.from("products").update(payload).eq("id", id)
        : await supabase.from("products").insert(payload);

      if (result.error) {
        showStatus("Le produit n’a pas pu être enregistré. Vérifiez vos droits admin et la table products.", "error");
        return;
      }

      resetProductForm();
      showStatus(id ? "Produit mis à jour." : "Produit ajouté au catalogue.", "success");
      await loadProducts();
    } catch {
      showStatus("Le service est momentanément indisponible. Réessayez.", "error");
    } finally {
      saveButton.disabled = false;
      saveButton.textContent = "Enregistrer le produit";
    }
  });

  document.querySelector("#new-product").addEventListener("click", () => openProductForm(null));
  document.querySelector("#cancel-product").addEventListener("click", resetProductForm);
  searchInput.addEventListener("input", renderProducts);

  document.querySelector("#admin-sign-out").addEventListener("click", async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    const { error } = await supabase.auth.signOut();
    if (error) {
      button.disabled = false;
      showStatus("La déconnexion a échoué. Réessayez.", "error");
      return;
    }
    window.location.replace(pageUrl("login.html"));
  });

  async function initialize() {
    if (!supabase) {
      showStatus("Le service d’administration n’a pas pu être chargé.", "error");
      return;
    }

    try {
      const { data: userData, error: userError } = await supabase.auth.getUser();
      if (userError) {
        showStatus("Impossible de vérifier votre session. Rechargez la page.", "error");
        return;
      }
      if (!userData.user) {
        const loginUrl = new URL(pageUrl("login.html"));
        loginUrl.searchParams.set("next", "admin.html");
        window.location.replace(loginUrl.toString());
        return;
      }

      const { data: isSiteAdmin, error: roleError } = await supabase.rpc("is_site_admin");
      if (roleError) {
        showStatus("Les droits admin ne sont pas encore configurés dans Supabase.", "error");
        return;
      }
      if (!isSiteAdmin) {
        showStatus("Accès réservé au super administrateur.", "error");
        return;
      }

      document.querySelector("#admin-email").textContent = userData.user.email || "";
      status.hidden = true;
      workspace.hidden = false;
      await Promise.all([loadProducts(), loadProfiles()]);
    } catch {
      showStatus("Impossible de charger le panneau admin. Réessayez.", "error");
    }
  }

  initialize();
})();
