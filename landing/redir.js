  /* Enlaces de Supabase (recuperar contraseña, OAuth) que llegan a la raíz: a la app. */
  (function () {
    var h = location.hash || "", q = location.search || "";
    if (/access_token|type=recovery|error_description/.test(h) || /[?&](code|error_description)=/.test(q)) {
      location.replace("/app" + q + h);
    }
  })();
