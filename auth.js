(function () {
  const supabase = window.shopSupabase;
  const statusBox = document.getElementById("auth-status");
  const page = document.body.dataset.authPage;

  function pageUrl(file) {
    return new URL(file, new URL(".", window.location.href)).toString();
  }

  function postLoginUrl() {
    const requestedPage = new URLSearchParams(window.location.search).get("next");
    return ["admin.html", "panier.html"].includes(requestedPage) ? pageUrl(requestedPage) : pageUrl("compte.html");
  }

  function showStatus(message, state) {
    if (!statusBox) return;
    const text = statusBox.querySelector(".auth-status-text");
    if (text) text.textContent = message;
    statusBox.dataset.state = state || "info";
    statusBox.hidden = false;
  }

  function setBusy(form, busy, busyLabel) {
    const button = form.querySelector('button[type="submit"]');
    if (!button) return;
    if (!button.dataset.defaultLabel) {
      button.dataset.defaultLabel = button.textContent.trim();
    }
    button.disabled = busy;
    button.textContent = busy ? busyLabel : button.dataset.defaultLabel;
  }

  function enableForm(form) {
    const button = form && form.querySelector('button[type="submit"]');
    if (button) button.disabled = false;
  }

  function setFormMessage(message, state) {
    showStatus(message, state);
  }

  if (!supabase) {
    showStatus(
      "Le service de connexion n’a pas pu être chargé. Vérifiez votre connexion Internet puis réessayez.",
      "error"
    );
    return;
  }

  if (page === "login") {
    const form = document.getElementById("login-form");
    enableForm(form);

    supabase.auth.getSession().then(({ data, error }) => {
      if (!error && data.session) {
        window.location.replace(postLoginUrl());
      }
    });

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (!form.reportValidity()) return;

      const email = form.elements.email.value.trim();
      const password = form.elements.password.value;
      setBusy(form, true, "Connexion…");

      try {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) {
          setFormMessage("Adresse e-mail ou mot de passe incorrect.", "error");
          return;
        }
        window.location.assign(postLoginUrl());
      } catch {
        setFormMessage("La connexion a échoué. Vérifiez votre réseau et réessayez.", "error");
      } finally {
        setBusy(form, false);
      }
    });
  }

  if (page === "signup") {
    const form = document.getElementById("signup-form");
    enableForm(form);

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (!form.reportValidity()) return;

      const email = form.elements.email.value.trim();
      const password = form.elements.password.value;
      const confirmation = form.elements["confirm-password"].value;

      if (password !== confirmation) {
        setFormMessage("Les deux mots de passe ne correspondent pas.", "error");
        form.elements["confirm-password"].focus();
        return;
      }

      setBusy(form, true, "Création du compte…");
      try {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: pageUrl("compte.html"),
            data: { full_name: form.elements["full_name"].value.trim() }
          }
        });

        if (error) {
          setFormMessage("La création du compte a échoué. Vérifiez les informations puis réessayez.", "error");
          return;
        }

        if (data.session) {
          window.location.assign(pageUrl("compte.html"));
        } else {
          form.reset();
          setFormMessage(
            "Compte créé. Ouvrez le lien reçu par e-mail : votre adresse sera confirmée et votre espace client s’actualisera automatiquement.",
            "success"
          );
        }
      } catch {
        setFormMessage("Le service est momentanément inaccessible. Réessayez dans quelques instants.", "error");
      } finally {
        setBusy(form, false);
      }
    });
  }

  if (page === "forgot") {
    const form = document.getElementById("forgot-form");
    enableForm(form);

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (!form.reportValidity()) return;

      const email = form.elements.email.value.trim();
      setBusy(form, true, "Envoi…");

      try {
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: pageUrl("modifier-mot-de-passe.html")
        });

        if (error) {
          setFormMessage("Impossible d’envoyer le lien pour le moment. Réessayez plus tard.", "error");
          return;
        }

        form.reset();
        setFormMessage(
          "Si un compte correspond à cette adresse, un e-mail de réinitialisation va arriver.",
          "success"
        );
      } catch {
        setFormMessage("Le service est momentanément inaccessible. Réessayez dans quelques instants.", "error");
      } finally {
        setBusy(form, false);
      }
    });
  }

  if (page === "reset-password") {
    const form = document.getElementById("reset-password-form");
    form.hidden = true;

    function allowPasswordReset() {
      form.hidden = false;
      enableForm(form);
      showStatus("Lien valide. Choisissez un nouveau mot de passe.", "success");
    }

    const callbackHash = new URLSearchParams(window.location.hash.slice(1));
    const callbackQuery = new URLSearchParams(window.location.search);
    const isAuthCallback =
      callbackHash.get("type") === "recovery" ||
      callbackQuery.has("code");

    supabase.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY" && session) {
        allowPasswordReset();
      }
    });

    supabase.auth.getSession().then(({ data, error }) => {
      if (error) {
        showStatus("Ce lien n’est pas valide ou a expiré. Demandez-en un nouveau.", "error");
      } else if (isAuthCallback && data.session) {
        allowPasswordReset();
      } else {
        showStatus(
          "Ouvrez le lien de réinitialisation reçu par e-mail, ou demandez-en un nouveau.",
          "info"
        );
      }
    });

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (!form.reportValidity()) return;

      const password = form.elements.password.value;
      const confirmation = form.elements["confirm-password"].value;
      if (password !== confirmation) {
        setFormMessage("Les deux mots de passe ne correspondent pas.", "error");
        form.elements["confirm-password"].focus();
        return;
      }

      setBusy(form, true, "Mise à jour…");
      try {
        const { error } = await supabase.auth.updateUser({ password });
        if (error) {
          setFormMessage("Le mot de passe n’a pas pu être modifié. Demandez un nouveau lien.", "error");
          return;
        }
        window.history.replaceState(null, document.title, window.location.pathname);
        setFormMessage("Mot de passe modifié. Redirection vers votre compte…", "success");
        window.setTimeout(() => window.location.assign(pageUrl("compte.html")), 1200);
      } catch {
        setFormMessage("Le service est momentanément inaccessible. Réessayez dans quelques instants.", "error");
      } finally {
        setBusy(form, false);
      }
    });
  }

  if (page === "account") {
    const panel = document.getElementById("account-panel");
    const emailNode = document.getElementById("account-email");
    const nameNode = document.getElementById("account-name");
    const profileForm = document.getElementById("profile-form");
    const signOut = document.getElementById("sign-out");
    const ordersList = document.getElementById("account-order-list");
    const ordersStatus = document.getElementById("orders-status");
    const orderCountNode = document.getElementById("account-order-count");
    const activeCountNode = document.getElementById("account-active-count");
    const orderStatuses = {
      new: "Nouvelle",
      confirmed: "Confirmée",
      preparing: "En préparation",
      shipped: "Expédiée",
      delivered: "Livrée",
      cancelled: "Annulée"
    };
    const paymentMethods = {
      cash_on_delivery: "Paiement à la livraison",
      orange_money: "Orange Money après confirmation"
    };

    function formatOrderPrice(value) {
      try {
        return BigInt(String(value || "0")).toLocaleString("fr-GN") + " GNF";
      } catch {
        return "Prix à confirmer";
      }
    }

    function formatOrderDate(value) {
      const date = new Date(value);
      return Number.isNaN(date.getTime())
        ? "Date indisponible"
        : date.toLocaleString("fr-GN", { dateStyle: "medium", timeStyle: "short" });
    }

    function renderOrders(orders) {
      if (!ordersList) return;
      const pending = orders.filter((order) => !["delivered", "cancelled"].includes(order.status)).length;
      if (orderCountNode) orderCountNode.textContent = String(orders.length);
      if (activeCountNode) activeCountNode.textContent = String(pending);
      ordersList.replaceChildren();

      if (!orders.length) {
        const empty = document.createElement("div");
        empty.className = "account-orders-empty";
        const title = document.createElement("strong");
        title.textContent = "Aucune commande pour le moment";
        const message = document.createElement("p");
        message.textContent = "Vos prochaines commandes et leur avancement apparaîtront ici.";
        const link = document.createElement("a");
        link.href = pageUrl("index.html") + "#catalogue";
        link.textContent = "Découvrir la boutique";
        empty.append(title, message, link);
        ordersList.append(empty);
        return;
      }

      orders.forEach((order) => {
        const card = document.createElement("article");
        card.className = "account-order-card";
        const heading = document.createElement("div");
        heading.className = "account-order-heading";
        const identity = document.createElement("div");
        const title = document.createElement("h3");
        const shortId = String(order.id || "").slice(0, 8).toUpperCase();
        title.textContent = "Commande " + shortId;
        const date = document.createElement("p");
        date.className = "account-order-date";
        date.textContent = formatOrderDate(order.created_at);
        identity.append(title, date);

        const status = document.createElement("span");
        status.className = "account-order-status";
        status.dataset.status = order.status || "new";
        status.textContent = orderStatuses[order.status] || "En cours";
        heading.append(identity, status);
        card.append(heading);

        const items = document.createElement("ul");
        items.className = "account-order-items";
        (Array.isArray(order.items) ? order.items : []).forEach((item) => {
          const row = document.createElement("li");
          const label = document.createElement("span");
          label.textContent = String(item.quantity || 1) + " × " + String(item.name || "Article");
          const lineTotal = document.createElement("span");
          try {
            lineTotal.textContent = formatOrderPrice(BigInt(String(item.price_gnf || "0")) * BigInt(String(item.quantity || 1)));
          } catch {
            lineTotal.textContent = "Prix à confirmer";
          }
          row.append(label, lineTotal);
          items.append(row);
        });
        card.append(items);

        const meta = document.createElement("div");
        meta.className = "account-order-meta";
        const payment = document.createElement("span");
        payment.textContent = "Paiement : " + (paymentMethods[order.payment_method] || "À confirmer");
        const delivery = document.createElement("span");
        delivery.textContent = [order.delivery_address, order.city].filter(Boolean).join(", ");
        meta.append(payment, delivery);
        card.append(meta);

        const total = document.createElement("p");
        total.className = "account-order-total";
        total.textContent = "Total : " + formatOrderPrice(order.total_gnf);
        card.append(total);
        ordersList.append(card);
      });
    }

    async function loadOrders() {
      if (!ordersList || !ordersStatus) return;
      ordersStatus.textContent = "Chargement de vos commandes…";
      try {
        const { data, error } = await supabase
          .from("orders")
          .select("id, items, total_gnf, payment_method, status, delivery_address, city, created_at")
          .order("created_at", { ascending: false })
          .limit(30);
        if (error) {
          ordersStatus.textContent = "Vos commandes ne peuvent pas être chargées pour le moment.";
          if (orderCountNode) orderCountNode.textContent = "—";
          if (activeCountNode) activeCountNode.textContent = "—";
          return;
        }
        const orders = Array.isArray(data) ? data : [];
        ordersStatus.textContent = orders.length === 1 ? "1 commande dans votre espace." : orders.length + " commandes dans votre espace.";
        renderOrders(orders);
      } catch {
        ordersStatus.textContent = "Le service est momentanément indisponible. Réessayez dans quelques instants.";
      }
    }

    const callbackQuery = new URLSearchParams(window.location.search);
    const callbackHash = new URLSearchParams(window.location.hash.slice(1));
    const hasConfirmationCallback =
      callbackQuery.has("code") ||
      callbackQuery.has("error") ||
      callbackHash.has("access_token") ||
      callbackHash.has("error") ||
      callbackHash.get("type") === "signup" ||
      callbackHash.get("type") === "email";
    let accountLoadStarted = false;
    let loginRedirectStarted = false;

    function redirectToLogin() {
      if (loginRedirectStarted) return;
      loginRedirectStarted = true;
      window.location.replace(pageUrl("login.html"));
    }

    function clearAuthCallbackFromUrl() {
      const cleanUrl = new URL(window.location.href);
      ["code", "error", "error_code", "error_description", "access_token", "refresh_token", "token_type", "expires_in", "expires_at", "type"].forEach((key) => {
        cleanUrl.searchParams.delete(key);
      });
      cleanUrl.hash = "";
      window.history.replaceState(null, document.title, cleanUrl.pathname + cleanUrl.search);
    }

    async function loadAccount(user) {
      const { data: isAccountActive, error: activeCheckError } = await supabase.rpc("is_account_active");
      if (activeCheckError || isAccountActive !== true) {
        panel.hidden = true;
        showStatus(
          activeCheckError
            ? "Impossible de vérifier l’état du compte. Rechargez la page ou contactez la boutique."
            : "Ce compte est désactivé. Contactez la boutique si vous pensez qu’il s’agit d’une erreur.",
          "error"
        );
        return;
      }

      emailNode.textContent = user.email || "";
      if (nameNode) {
        const metadataName = user.user_metadata && user.user_metadata.full_name;
        nameNode.textContent = metadataName || (user.email ? user.email.split("@")[0] : "et bienvenue");
      }
      panel.hidden = false;

      if (hasConfirmationCallback) {
        showStatus("Adresse e-mail confirmée. Votre espace client est en cours d’actualisation…", "success");
      }

      const { data: profile, error: profileError } = await supabase
        .from("profiles")
        .select("full_name, phone, delivery_address, city")
        .eq("id", user.id)
        .maybeSingle();

      if (profileError) {
        showStatus(hasConfirmationCallback ? "Votre adresse est confirmée, mais le profil ne peut pas être chargé pour le moment." : "Le profil ne peut pas être chargé pour le moment.", "error");
      } else if (profileForm && profile) {
        profileForm.elements["full_name"].value = profile.full_name || "";
        profileForm.elements.phone.value = profile.phone || "";
        profileForm.elements["delivery_address"].value = profile.delivery_address || "";
        profileForm.elements.city.value = profile.city || "";
        if (nameNode && profile.full_name) nameNode.textContent = profile.full_name;
      }

      await loadOrders();
      const adminLink = document.getElementById("admin-link");
      if (adminLink) {
        const { data: isSiteAdmin, error: adminError } = await supabase.rpc("is_site_admin");
        if (!adminError && isSiteAdmin) adminLink.hidden = false;
      }

      if (!profileError && statusBox) {
        if (hasConfirmationCallback) {
          showStatus("Adresse e-mail confirmée. Votre espace client est à jour.", "success");
        } else {
          statusBox.hidden = true;
        }
      }
    }

    function acceptAuthenticatedUser(user) {
      if (!user || accountLoadStarted) return;
      accountLoadStarted = true;
      if (hasConfirmationCallback) clearAuthCallbackFromUrl();
      window.setTimeout(() => {
        loadAccount(user).catch(() => {
          showStatus("Impossible de charger votre espace client. Rechargez la page.", "error");
        });
      }, 0);
    }

    // Supabase détecte le lien de confirmation au chargement et émet SIGNED_IN.
    // S'abonner permet d'actualiser l'espace même si l'échange du lien est encore en cours.
    supabase.auth.onAuthStateChange((_event, session) => {
      if (session && session.user) acceptAuthenticatedUser(session.user);
    });

    supabase.auth.getSession().then(({ data, error }) => {
      if (data && data.session && data.session.user) {
        acceptAuthenticatedUser(data.session.user);
        return;
      }
      if (hasConfirmationCallback) {
        const callbackError = callbackHash.get("error") || callbackQuery.get("error");
        showStatus(
          callbackError
            ? "Le lien de confirmation est invalide ou expiré. Demandez un nouveau lien puis réessayez."
            : "Confirmation en cours. Votre espace client va s’actualiser automatiquement…",
          callbackError ? "error" : "info"
        );
        if (!callbackError) {
          window.setTimeout(() => {
            if (!accountLoadStarted) {
              showStatus("La confirmation n’a pas pu être finalisée. Ouvrez le lien depuis le même navigateur ou reconnectez-vous.", "error");
            }
          }, 10000);
        }
        return;
      }
      if (error) {
        showStatus("Impossible de vérifier votre session. Reconnectez-vous puis réessayez.", "error");
      }
      redirectToLogin();
    }).catch(() => {
      if (hasConfirmationCallback) {
        showStatus("La confirmation n’a pas pu être vérifiée. Ouvrez le lien depuis le même navigateur ou reconnectez-vous.", "error");
      } else {
        redirectToLogin();
      }
    });

    if (profileForm) {
      profileForm.addEventListener("submit", async (event) => {
        event.preventDefault();
        if (!profileForm.reportValidity()) return;

        setBusy(profileForm, true, "Enregistrement…");
        try {
          const { data: userData, error: userError } = await supabase.auth.getUser();
          if (userError || !userData.user) {
            showStatus("Votre session a expiré. Reconnectez-vous puis réessayez.", "error");
            return;
          }

          const { error } = await supabase
            .from("profiles")
            .update({
              full_name: profileForm.elements["full_name"].value.trim(),
              phone: profileForm.elements.phone.value.trim(),
              delivery_address: profileForm.elements["delivery_address"].value.trim(),
              city: profileForm.elements.city.value.trim()
            })
            .eq("id", userData.user.id);

          if (error) {
            showStatus("Les informations n’ont pas pu être enregistrées. Vérifiez la configuration du profil.", "error");
            return;
          }

          if (nameNode) nameNode.textContent = profileForm.elements["full_name"].value.trim();
          showStatus("Vos informations ont été enregistrées.", "success");
        } catch {
          showStatus("Le service est momentanément indisponible. Réessayez.", "error");
        } finally {
          setBusy(profileForm, false);
        }
      });
    }

    signOut.addEventListener("click", async () => {
      signOut.disabled = true;
      signOut.textContent = "Déconnexion…";
      try {
        const { error } = await supabase.auth.signOut();
        if (error) {
          showStatus("La déconnexion a échoué. Réessayez.", "error");
          signOut.disabled = false;
          signOut.textContent = "Se déconnecter";
          return;
        }
        window.location.replace(pageUrl("login.html"));
      } catch {
        showStatus("Le service est momentanément inaccessible.", "error");
        signOut.disabled = false;
        signOut.textContent = "Se déconnecter";
      }
    });
  }
})();
