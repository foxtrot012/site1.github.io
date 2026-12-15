(function () {
  const supabase = window.shopSupabase;
  const statusBox = document.getElementById("auth-status");
  const page = document.body.dataset.authPage;

  function pageUrl(file) {
    return new URL(file, new URL(".", window.location.href)).toString();
  }

  function postLoginUrl() {
    const requestedPage = new URLSearchParams(window.location.search).get("next");
    return requestedPage === "admin.html" ? pageUrl("admin.html") : pageUrl("compte.html");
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
            "Compte créé. Consultez votre boîte e-mail et confirmez votre adresse avant de vous connecter.",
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
    const profileForm = document.getElementById("profile-form");
    const signOut = document.getElementById("sign-out");

    supabase.auth.getUser().then(async ({ data, error }) => {
      if (error || !data.user) {
        window.location.replace(pageUrl("login.html"));
        return;
      }

      emailNode.textContent = data.user.email || "";
      panel.hidden = false;

      const { data: profile, error: profileError } = await supabase
        .from("profiles")
        .select("full_name, phone, delivery_address, city")
        .eq("id", data.user.id)
        .maybeSingle();

      if (profileError) {
        showStatus("Le profil n’a pas pu être chargé. Vérifiez sa configuration dans Supabase.", "error");
        return;
      }

      if (profileForm && profile) {
        profileForm.elements["full_name"].value = profile.full_name || "";
        profileForm.elements.phone.value = profile.phone || "";
        profileForm.elements["delivery_address"].value = profile.delivery_address || "";
        profileForm.elements.city.value = profile.city || "";
      }

      const adminLink = document.getElementById("admin-link");
      if (adminLink) {
        const { data: isSiteAdmin, error: adminError } = await supabase.rpc("is_site_admin");
        if (!adminError && isSiteAdmin) adminLink.hidden = false;
      }

      if (statusBox) statusBox.hidden = true;
    }).catch(() => {
      showStatus("Impossible de charger votre profil. Rechargez la page.", "error");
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
