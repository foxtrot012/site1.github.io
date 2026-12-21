(function () {
  const supabase = window.shopSupabase;
  const storageKey = "kams-shop-cart-v1";
  const countNode = document.querySelector("#cart-count");
  const itemsNode = document.querySelector("#cart-items");
  const emptyNode = document.querySelector("#cart-empty");
  const totalNode = document.querySelector("#cart-total");
  const statusNode = document.querySelector("#cart-status");
  const guestPrompt = document.querySelector("#cart-guest-prompt");
  const checkoutForm = document.querySelector("#checkout-form");
  const submitButton = document.querySelector("#place-order");


  let cart = loadCart();
  let catalogProducts = new Map();
  let catalogLoaded = false;
  let catalogLoadFailed = false;
  let authReady = false;
  let signedIn = false;

  function loadCart() {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || "[]");
      if (!Array.isArray(saved)) return [];
      return saved
        .filter((item) => item && /^[0-9]{1,19}$/.test(String(item.id)) && Number.isInteger(Number(item.quantity)) && Number(item.quantity) >= 1 && Number(item.quantity) <= 20)
        .map((item) => ({
          id: String(item.id),
          quantity: Number(item.quantity),
          name: String(item.name || "Article"),
          price_gnf: String(item.price_gnf || "0"),
          image_url: String(item.image_url || "")
        }));
    } catch {
      return [];
    }
  }

  function saveCart() {
    try {
      localStorage.setItem(storageKey, JSON.stringify(cart));
    } catch {
      if (statusNode) statusNode.textContent = "Le panier ne peut pas être enregistré sur cet appareil.";
    }
  }

  function formatPrice(value) {
    try {
      return BigInt(String(value || "0")).toLocaleString("fr-GN") + " GNF";
    } catch {
      return "Prix à confirmer";
    }
  }

  function currentProduct(item) {
    return catalogProducts.get(item.id) || null;
  }

  function render() {
    const count = cart.reduce((sum, item) => sum + item.quantity, 0);
    if (countNode) {
      countNode.textContent = String(count);
      countNode.setAttribute("aria-label", count + (count > 1 ? " articles dans le panier" : " article dans le panier"));
    }

    let total = 0n;
    let unavailable = false;

    if (itemsNode) {
      if (emptyNode) emptyNode.hidden = cart.length > 0;
      itemsNode.replaceChildren();

      cart.forEach((item) => {
        const product = currentProduct(item);
        const available = !catalogLoaded || catalogLoadFailed || Boolean(product);
        if (!available) unavailable = true;
        if (product) {
          item.name = product.name || item.name;
          item.price_gnf = String(product.price_gnf);
          item.image_url = product.image_url || "";
        }
        try {
          total += BigInt(item.price_gnf) * BigInt(item.quantity);
        } catch {
          unavailable = true;
        }

        const row = document.createElement("article");
        row.className = "cart-item";
        if (item.image_url) {
          const image = document.createElement("img");
          image.className = "cart-item-image";
          image.src = item.image_url;
          image.alt = "";
          image.loading = "lazy";
          row.append(image);
        }

        const copy = document.createElement("div");
        copy.className = "cart-item-copy";
        const title = document.createElement("h3");
        title.textContent = item.name;
        copy.append(title);

        const price = document.createElement("p");
        price.className = "cart-item-price";
        price.textContent = formatPrice(item.price_gnf);
        copy.append(price);

        if (!available) {
          const warning = document.createElement("p");
          warning.className = "cart-item-warning";
          warning.textContent = "Cet article n’est plus disponible.";
          copy.append(warning);
        }

        const controls = document.createElement("div");
        controls.className = "cart-item-controls";
        const decrease = document.createElement("button");
        decrease.type = "button";
        decrease.className = "cart-quantity-button";
        decrease.textContent = "−";
        decrease.setAttribute("aria-label", "Retirer un " + item.name);
        decrease.disabled = item.quantity <= 1;
        decrease.addEventListener("click", () => changeQuantity(item.id, -1));

        const quantity = document.createElement("span");
        quantity.className = "cart-quantity";
        quantity.textContent = String(item.quantity);

        const increase = document.createElement("button");
        increase.type = "button";
        increase.className = "cart-quantity-button";
        increase.textContent = "+";
        increase.setAttribute("aria-label", "Ajouter un " + item.name);
        increase.disabled = item.quantity >= 20;
        increase.addEventListener("click", () => changeQuantity(item.id, 1));

        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "cart-remove-button";
        remove.textContent = "Retirer";
        remove.addEventListener("click", () => removeItem(item.id));

        controls.append(decrease, quantity, increase, remove);
        row.append(copy, controls);
        itemsNode.append(row);
      });
    } else {
      cart.forEach((item) => {
        try {
          total += BigInt(item.price_gnf) * BigInt(item.quantity);
        } catch {
          unavailable = true;
        }
      });
    }

    if (totalNode) totalNode.textContent = formatPrice(total.toString());
    if (guestPrompt) guestPrompt.hidden = !(cart.length && authReady && !signedIn);
    if (checkoutForm) checkoutForm.hidden = !(cart.length && authReady && signedIn);
    if (submitButton) {
      submitButton.disabled = !(cart.length && authReady && signedIn && catalogLoaded && !catalogLoadFailed && !unavailable);
    }
    saveCart();
  }

  function changeQuantity(id, delta) {
    const item = cart.find((entry) => entry.id === id);
    if (!item) return;
    item.quantity = Math.max(1, Math.min(20, item.quantity + delta));
    render();
  }

  function removeItem(id) {
    cart = cart.filter((item) => item.id !== id);
    render();
  }

  async function loadSelectedProducts() {
    if (!itemsNode) return;
    if (!cart.length) {
      catalogLoaded = true;
      render();
      return;
    }
    if (!supabase) {
      catalogLoadFailed = true;
      if (statusNode) statusNode.textContent = "Le catalogue est indisponible. Rechargez la page pour vérifier les prix.";
      render();
      return;
    }

    try {
      const { data, error } = await supabase
        .from("products")
        .select("id, name, price_gnf, image_url")
        .in("id", cart.map((item) => item.id))
        .eq("is_active", true);
      if (error) throw error;
      catalogProducts = new Map((Array.isArray(data) ? data : []).map((product) => [String(product.id), product]));
      catalogLoaded = true;
      catalogLoadFailed = false;
      render();
    } catch {
      catalogLoadFailed = true;
      if (statusNode) statusNode.textContent = "Impossible de vérifier les articles. Rechargez la page puis réessayez.";
      render();
    }
  }

  window.addEventListener("kams-shop:catalog-loaded", (event) => {
    const products = Array.isArray(event.detail) ? event.detail : [];
    catalogProducts = new Map(products.map((product) => [String(product.id), product]));
    catalogLoaded = true;
    render();
  });

  if (Array.isArray(window.shopCatalogProducts)) {
    catalogProducts = new Map(window.shopCatalogProducts.map((product) => [String(product.id), product]));
    catalogLoaded = true;
  }

  window.addEventListener("kams-shop:add-to-cart", (event) => {
    const product = event.detail || {};
    if (!/^[0-9]{1,19}$/.test(String(product.id || ""))) return;
    const current = cart.find((item) => item.id === String(product.id));
    if (current) {
      current.quantity = Math.min(20, current.quantity + 1);
    } else {
      cart.push({
        id: String(product.id),
        quantity: 1,
        name: String(product.name || "Article"),
        price_gnf: String(product.price_gnf || "0"),
        image_url: String(product.image_url || "")
      });
    }
    if (statusNode) statusNode.textContent = "Article ajouté au panier.";
    render();
  });

  if (checkoutForm) checkoutForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!checkoutForm.reportValidity() || !cart.length || !supabase || submitButton.disabled) return;

    submitButton.disabled = true;
    submitButton.textContent = "Envoi de la commande…";
    if (statusNode) statusNode.textContent = "";

    try {
      const payload = {
        p_items: cart.map((item) => ({ product_id: item.id, quantity: item.quantity })),
        p_customer_name: checkoutForm.elements.customer_name.value.trim(),
        p_phone: checkoutForm.elements.phone.value.trim(),
        p_delivery_address: checkoutForm.elements.delivery_address.value.trim(),
        p_city: checkoutForm.elements.city.value.trim(),
        p_payment_method: checkoutForm.elements.payment_method.value
      };
      const { data, error } = await supabase.rpc("create_order", payload);
      if (error) {
        if (statusNode) statusNode.textContent = "La commande n’a pas pu être envoyée. Vérifiez les informations ou réessayez.";
        return;
      }

      const orderId = typeof data === "string" ? data : (data && (data.order_id || data.id));
      cart = [];
      saveCart();
      checkoutForm.reset();
      if (statusNode) {
        statusNode.textContent = orderId
          ? "Commande envoyée. Votre référence est " + String(orderId).slice(0, 8).toUpperCase() + ". La boutique vous contactera pour confirmer la livraison."
          : "Commande envoyée. La boutique vous contactera pour confirmer la livraison.";
      }
      render();
    } catch {
      if (statusNode) statusNode.textContent = "Le service est momentanément indisponible. Réessayez dans quelques instants.";
    } finally {
      submitButton.disabled = false;
      submitButton.textContent = "Envoyer la commande";
      render();
    }
  });

  function prefillProfile(userId) {
    if (!checkoutForm || !supabase || !userId) return;
    supabase.from("profiles")
      .select("full_name, phone, delivery_address, city")
      .eq("id", userId)
      .maybeSingle()
      .then(({ data }) => {
        if (!data) return;
        if (!checkoutForm.elements.customer_name.value) checkoutForm.elements.customer_name.value = data.full_name || "";
        if (!checkoutForm.elements.phone.value) checkoutForm.elements.phone.value = data.phone || "";
        if (!checkoutForm.elements.delivery_address.value) checkoutForm.elements.delivery_address.value = data.delivery_address || "";
        if (!checkoutForm.elements.city.value) checkoutForm.elements.city.value = data.city || "";
      })
      .catch(() => {});
  }

  if (supabase && supabase.auth) {
    supabase.auth.onAuthStateChange((_event, session) => {
      signedIn = Boolean(session && session.user);
      authReady = true;
      if (signedIn && checkoutForm) prefillProfile(session.user.id);
      render();
    });
    supabase.auth.getSession().then(({ data, error }) => {
      if (!error) {
        signedIn = Boolean(data.session && data.session.user);
        if (signedIn && checkoutForm) prefillProfile(data.session.user.id);
      }
      authReady = true;
      render();
    }).catch(() => {
      authReady = true;
      signedIn = false;
      render();
    });
  } else {
    authReady = true;
    signedIn = false;
  }

  if (itemsNode) loadSelectedProducts();
  render();
})();