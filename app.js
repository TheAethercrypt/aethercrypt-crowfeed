(() => {
  "use strict";
  const KEY = "aethercrypt_crowfeed_v2";
  const $ = (s, root = document) => root.querySelector(s);
  const esc = (v = "") => String(v).replace(/[&<>"']/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[c]));
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`);
  const defaultState = () => ({ activeId: null, accounts: [], posts: [], messages: [], theme: { bg:"#09070c", panel:"#120d15", accent:"#bd668d", text:"#f0e8ee", font:"DM Sans", radius:17 } });
  let state = load();
  let currentView = "home";
  let toastTimer;
  let selectedChat = null;
  let pendingMedia = null;

  function load() {
    try {
      const current = localStorage.getItem(KEY) || localStorage.getItem("aethercrypt_crowfeed_v1") || "{}";
      const data = JSON.parse(current);
      return { ...defaultState(), ...data, messages:data.messages || [], theme:{...defaultState().theme, ...(data.theme || {})} };
    } catch { return defaultState(); }
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); }
    catch { notify("No se pudo guardar. Puede que el almacenamiento del navegador esté lleno."); }
    applyTheme(); updateAccountBar();
  }
  function active() { return state.accounts.find(a => a.id === state.activeId) || null; }
  function applyTheme() {
    const t = state.theme || {};
    const root = document.documentElement;
    if (t.bg) root.style.setProperty("--bg", t.bg);
    if (t.panel) root.style.setProperty("--panel", t.panel);
    if (t.accent) root.style.setProperty("--accent", t.accent);
    if (t.text) root.style.setProperty("--text", t.text);
    root.style.setProperty("--font", `"${(t.font || "DM Sans").replace(/[";]/g, "")}", sans-serif`);
    root.style.setProperty("--radius", `${Math.max(8, Math.min(28, Number(t.radius) || 17))}px`);
  }
  function notify(message) {
    const el = $("#toast"); el.textContent = message; el.classList.add("show");
    clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove("show"), 2600);
  }
  function avatarMarkup(account, cls = "avatar") {
    const style = account.avatar ? `style="background-image:url('${esc(account.avatar)}');"` : "";
    return `<div class="${cls}" ${style}>${account.avatar ? "" : esc((account.name || "?").slice(0,1).toUpperCase())}</div>`;
  }
  function updateAccountBar() {
    const a = active();
    $("#active-name").textContent = a?.name || "Sin cuenta";
    $("#active-handle").textContent = a ? `@${a.handle}` : "@—";
    const av = $("#active-avatar");
    if (a?.avatar) { av.style.backgroundImage = `url("${a.avatar}")`; av.textContent = ""; }
    else { av.style.backgroundImage = ""; av.textContent = a?.name?.slice(0,1).toUpperCase() || "?"; }
    $("#year").textContent = new Date().getFullYear();
  }
  function requireAccount() {
    if (active()) return true;
    openAccountModal(true); return false;
  }
  function header(title, subtitle) {
    return `<header class="view-header"><h1>${title}</h1><p>${subtitle}</p></header>`;
  }
  function visiblePosts() {
    return state.posts.filter(p => p.visibility === "public" || p.authorId === state.activeId);
  }
  function formatPostText(text) {
    return esc(text).replace(/(^|\s)#([a-zA-Z0-9_]+)/g, '$1<span class="hashtag">#$2</span>')
      .replace(/(^|\s)@([a-zA-Z0-9_]+)/g, '$1<span class="mention">@$2</span>');
  }
  function commentMarkup(post, c) {
    const author = state.accounts.find(a => a.id === c.authorId);
    return `<div class="comment"><div class="comment-body"><div class="post-meta"><strong>${esc(c.authorName || author?.name || "Cuenta")}</strong><span>@${esc(author?.handle || "unknown")}</span></div><div class="comment-text">${formatPostText(c.text)}</div><button class="text-action" data-action="reply-comment" data-post="${esc(post.id)}" data-comment="${esc(c.id)}">Responder</button>${(c.replies || []).map(r => `<div class="comment-reply"><b>${esc(r.authorName)}</b> <span>@${esc(state.accounts.find(a=>a.id===r.authorId)?.handle || "unknown")}</span><div>${formatPostText(r.text)}</div></div>`).join("")}</div></div>`;
  }
  function postCard(post) {
    const author = state.accounts.find(a => a.id === post.authorId);
    if (!author) return "";
    const liked = (post.likes || []).includes(state.activeId);
    const isOwn = post.authorId === state.activeId;
    const media = post.media ? (post.media.type.startsWith("video/") ? `<video class="post-media" controls src="${post.media.data}"></video>` : `<img class="post-media" src="${post.media.data}" alt="Archivo adjunto">`) : "";
    return `<article class="post ${post.pinned ? "pinned-post" : ""}" data-post="${esc(post.id)}">
      ${avatarMarkup(author)}<div class="post-main">
        ${post.pinned ? '<div class="pinned-label">⌁ PUBLICACIÓN FIJADA</div>' : ""}
        <div class="post-meta"><strong>${esc(author.name)}</strong><span>@${esc(author.handle)}</span><span>· ${new Date(post.createdAt).toLocaleString("es-ES", { dateStyle:"medium", timeStyle:"short" })}</span></div>
        <div class="post-text">${formatPostText(post.text)}</div>${media}
        ${(post.tags || []).length ? `<div class="tag-row">${post.tags.map(t=>`<span>#${esc(t)}</span>`).join("")}</div>` : ""}
        <span class="post-visibility">${post.visibility === "private" ? "◉ Solo esta cuenta" : "✧ Público en este simulador"}</span>
        <div class="post-actions"><button data-action="like" class="${liked ? "liked" : ""}">♡ ${post.likes?.length || 0}</button><button data-action="focus-comments">◌ ${post.comments?.length || 0} Comentarios</button>${isOwn ? `<button data-action="pin">${post.pinned ? "Desfijar" : "Fijar"}</button><button data-action="delete">Eliminar</button>` : ""}</div>
        <div class="comments">${(post.comments || []).map(c => commentMarkup(post,c)).join("")}<form class="comment-form" data-comment-form="${esc(post.id)}"><input name="comment" maxlength="400" placeholder="Escribe una respuesta…" required><button class="small-button">Responder</button></form></div>
      </div></article>`;
  }
  function renderHome() {
    const posts = visiblePosts().sort((a,b) => b.createdAt - a.createdAt);
    $("#view-root").innerHTML = `${header("Inicio", "Las voces de tu pequeño universo.")}${active() ? `
      <form class="composer" id="quick-post">
        ${avatarMarkup(active())}
        <div class="composer-body"><textarea name="text" maxlength="1500" placeholder="¿Qué está pensando tu personaje? Usa #etiquetas y emojis ✦"></textarea><div id="media-preview" class="media-preview"></div>
          <div class="composer-bottom"><div class="composer-tools"><label class="tool-label" title="Adjuntar imagen o vídeo">▧<input id="post-media" type="file" accept="image/*,video/mp4,video/webm" hidden></label><button type="button" class="tool-button" data-action="emoji">☺ Emoji</button><select name="visibility" aria-label="Visibilidad"><option value="public">Público</option><option value="private">Privado · solo esta cuenta</option></select></div><button class="small-button">Publicar</button></div><div class="emoji-tray" id="emoji-tray" hidden><button type="button" data-emoji="✨">✨</button><button type="button" data-emoji="🖤">🖤</button><button type="button" data-emoji="🌙">🌙</button><button type="button" data-emoji="🕯️">🕯️</button><button type="button" data-emoji="🦇">🦇</button><button type="button" data-emoji="🥀">🥀</button><button type="button" data-emoji="💀">💀</button><button type="button" data-emoji="⭐">⭐</button><button type="button" data-emoji="🔮">🔮</button></div>
        </div>
      </form>` : `<div class="empty-state"><div class="big-symbol">✧</div><h2>Tu historia empieza aquí</h2><p>Crea tu primera identidad para comenzar.</p><button class="small-button" data-action="new-account">Crear cuenta</button></div>`}
      <div id="feed">${posts.length ? posts.map(postCard).join("") : `<div class="empty-state"><div class="big-symbol">☾</div><h2>El feed está en silencio</h2><p>Cuando publiques algo, aparecerá aquí.</p></div>`}</div>`;
  }
  function renderProfile() {
    if (!requireAccount()) return;
    const a = active(), ownPosts = state.posts.filter(p => p.authorId === a.id).sort((x,y) => y.createdAt-x.createdAt);
    const banner = a.banner ? `style="background-image:url('${esc(a.banner)}')"` : `style="background-color:${esc(a.color || "#42243b")}"`;
    $("#view-root").innerHTML = `${header("Mi perfil", "La identidad que estás utilizando ahora.")}<div class="profile-banner" ${banner}></div>
      <section class="profile-info"><div class="profile-top">${avatarMarkup(a,"avatar profile-avatar")}<button class="secondary-button" data-view="settings">Editar perfil</button></div>
      <h2>${esc(a.name)}</h2><div class="handle">@${esc(a.handle)}</div><p class="bio">${esc(a.bio || "Este personaje todavía no ha escrito su biografía.")}</p>
      <div class="profile-stats"><span><b>${ownPosts.length}</b> publicaciones</span><span><b>${a.following?.length || 0}</b> siguiendo</span><span><b>${a.followers?.length || 0}</b> seguidores</span></div></section>
      ${ownPosts.length ? ownPosts.map(postCard).join("") : `<div class="empty-state"><h2>Una página en blanco</h2><p>Las publicaciones de esta identidad aparecerán aquí.</p></div>`}`;
  }
  function renderExplore() {
    const accounts = state.accounts.filter(a => a.id !== state.activeId);
    $("#view-root").innerHTML = `${header("Explorar", "Descubre las identidades que has creado.")}<div class="explore-wrap">
      <input id="account-search" class="search-box" placeholder="Buscar personajes por nombre o @usuario…">
      <div id="account-results">${accountCards(accounts)}</div>
      <p class="small-muted">Explorar muestra las cuentas guardadas en este navegador. No busca usuarios de Internet.</p></div>`;
  }
  function accountCards(accounts) {
    return accounts.map(a => `<div class="post account-result" style="border:1px solid var(--line);border-radius:13px;margin-bottom:10px">
      ${avatarMarkup(a)}<div class="post-main"><div class="post-meta"><strong>${esc(a.name)}</strong><span>@${esc(a.handle)}</span></div><p class="small-muted">${esc(a.bio || "Sin biografía")}</p></div>
      <button class="secondary-button" data-action="switch" data-id="${esc(a.id)}">Usar</button></div>`).join("") || `<div class="empty-state"><h2>Aún no hay otras identidades</h2><p>Crea varias cuentas para poblar tu universo.</p></div>`;
  }
  function renderSettings() {
    if (!requireAccount()) return;
    const a = active(), t = state.theme;
    $("#view-root").innerHTML = `${header("Personalización", "Modifica tu identidad y la apariencia de Crowfeed.")}
    <div class="settings-wrap">
      <section class="settings-section"><h3>Identidad del personaje</h3><p>Los cambios se guardan automáticamente en este navegador al pulsar guardar.</p>
        <form id="profile-form">
          <div class="field"><label>Nombre visible</label><input name="name" maxlength="40" required value="${esc(a.name)}"></div>
          <div class="field"><label>Nombre de usuario (sin @)</label><input name="handle" maxlength="24" pattern="[A-Za-z0-9_]+" required value="${esc(a.handle)}"></div>
          <div class="field"><label>Biografía</label><textarea name="bio" maxlength="240">${esc(a.bio || "")}</textarea></div>
          <div class="form-row"><div class="field"><label>Avatar desde tu dispositivo</label><input name="avatarFile" type="file" accept="image/*"></div><div class="field"><label>Banner desde tu dispositivo</label><input name="bannerFile" type="file" accept="image/*"></div></div><div class="field"><label>O URL de avatar (opcional)</label><input name="avatarUrl" type="url" placeholder="https://…" value="${esc(a.avatar?.startsWith("data:") ? "" : a.avatar || "")}"></div><div class="field"><label>O URL de banner (opcional)</label><input name="bannerUrl" type="url" placeholder="https://…" value="${esc(a.banner?.startsWith("data:") ? "" : a.banner || "")}"></div>
          <div class="field"><label>Color del perfil</label><input name="color" type="color" value="${esc(a.color || "#42243b")}"></div>
          <button class="small-button">Guardar perfil</button>
        </form>
      </section>
      <section class="settings-section"><h3>Apariencia de Crowfeed</h3><p>Personaliza los colores generales de la interfaz.</p>
        <form id="theme-form">
          <div class="form-row"><div class="field"><label>Fondo</label><input name="bg" type="color" value="${esc(t.bg)}"></div><div class="field"><label>Paneles</label><input name="panel" type="color" value="${esc(t.panel)}"></div></div>
          <div class="form-row"><div class="field"><label>Color de acento</label><input name="accent" type="color" value="${esc(t.accent)}"></div><div class="field"><label>Color del texto</label><input name="text" type="color" value="${esc(t.text)}"></div></div><div class="form-row"><div class="field"><label>Tipografía</label><select name="font">${["DM Sans","Georgia","Arial","Trebuchet MS","Courier New","Verdana","Times New Roman"].map(f=>`<option ${t.font===f?"selected":""}>${f}</option>`).join("")}</select></div><div class="field"><label>Redondez de tarjetas</label><input name="radius" type="range" min="8" max="28" value="${esc(t.radius || 17)}"></div></div>
          <button class="small-button">Aplicar tema</button> <button type="button" class="secondary-button" data-action="reset-theme">Restaurar</button>
        </form>
      </section>
      <section class="settings-section"><h3>Gestión de identidades</h3><p>Puedes crear tantas cuentas ficticias como quieras dentro del límite de almacenamiento de tu navegador.</p>
        <button class="secondary-button" data-action="new-account">＋ Crear otra cuenta</button>
        <button class="secondary-button" data-action="accounts">Cambiar de cuenta</button>
        <button class="danger-button" data-action="delete-account">Eliminar cuenta actual</button>
      </section>
      <section class="settings-section"><h3>Datos y privacidad</h3><p>Los datos viven en el almacenamiento local de este navegador. Exporta una copia de seguridad antes de borrar los datos del navegador o cambiar de dispositivo.</p>
        <button class="secondary-button" data-action="export">Exportar copia</button>
        <label class="secondary-button" style="display:inline-block;cursor:pointer">Importar copia<input id="import-file" type="file" accept="application/json" hidden></label>
        <button class="danger-button" data-action="clear-all">Borrar todos los datos</button>
      </section>
    </div>`;
  }
  function renderMessages() {
    if (!requireAccount()) return;
    const contacts = state.accounts.filter(a => a.id !== state.activeId);
    const chosen = contacts.find(a => a.id === selectedChat) || contacts[0] || null;
    if (chosen) selectedChat = chosen.id;
    const convo = chosen ? state.messages.filter(m => (m.fromId===state.activeId&&m.toId===chosen.id)||(m.fromId===chosen.id&&m.toId===state.activeId)).sort((a,b)=>a.createdAt-b.createdAt) : [];
    state.messages.forEach(m=>{if(chosen&&m.fromId===chosen.id&&m.toId===state.activeId)m.read=true;});
    save();
    $("#view-root").innerHTML = `${header("Mensajes", "Conversaciones simuladas entre tus propias identidades.")}<div class="messages-layout"><aside class="chat-list"><h3>Identidades</h3>${contacts.map(c=>`<button class="chat-contact ${chosen?.id===c.id?"selected":""}" data-action="open-chat" data-id="${esc(c.id)}">${avatarMarkup(c,"avatar mini-avatar")}<span><b>${esc(c.name)}</b><small>@${esc(c.handle)}</small></span></button>`).join("") || `<p class="small-muted">Crea otra identidad para conversar.</p>`}</aside><section class="chat-panel">${chosen?`<div class="chat-heading">${avatarMarkup(chosen,"avatar mini-avatar")}<div><b>${esc(chosen.name)}</b><small>@${esc(chosen.handle)}</small></div></div><div class="chat-messages" id="chat-messages">${convo.map(m=>`<div class="chat-bubble ${m.fromId===state.activeId?"mine":""}">${esc(m.text)}<small>${new Date(m.createdAt).toLocaleTimeString("es-ES",{hour:"2-digit",minute:"2-digit"})}</small></div>`).join("") || `<div class="empty-state"><h2>Un mensaje sin enviar</h2><p>Escribe desde una identidad y responde desde la otra.</p></div>`}</div><form id="message-form" class="message-form"><input name="message" maxlength="1000" placeholder="Escribe un mensaje…" required><button class="small-button">Enviar</button></form>`:`<div class="empty-state"><h2>Tu bandeja está vacía</h2><p>Crea al menos dos identidades para probar los mensajes.</p><button class="small-button" data-action="new-account">Crear identidad</button></div>`}</section></div>`;
    const box=$("#chat-messages"); if(box) box.scrollTop=box.scrollHeight;
  }
  function render() {
    applyTheme(); updateAccountBar();
    if (currentView === "home") renderHome();
    if (currentView === "profile") renderProfile();
    if (currentView === "explore") renderExplore();
    if (currentView === "settings") renderSettings();
    if (currentView === "messages") renderMessages();
    document.querySelectorAll(".nav-item").forEach(b => b.classList.toggle("active", b.dataset.view === currentView));
    const mb = $('[data-view="messages"]'); if (mb) mb.innerHTML = `<span>✉</span> Mensajes ${state.messages.filter(m=>m.toId===state.activeId&&!m.read).length ? `<i class="unread-dot">${state.messages.filter(m=>m.toId===state.activeId&&!m.read).length}</i>` : ""}`;
  }
  function setView(view) { currentView = view; render(); window.scrollTo(0,0); }
  function openModal(title, body) {
    $("#modal-root").innerHTML = `<div class="modal-backdrop" data-close="true"><div class="modal" role="dialog" aria-modal="true"><div class="modal-head"><h2>${title}</h2><button class="icon-button" data-action="close-modal" aria-label="Cerrar">×</button></div>${body}</div></div>`;
  }
  function closeModal() { $("#modal-root").innerHTML = ""; }
  function openAccountModal(force = false) {
    const accounts = state.accounts;
    openModal("Tus identidades", `<p class="small-muted">Cambia de personaje o crea uno nuevo. Cada identidad conserva su propio perfil.</p>
      <div class="account-list">${accounts.map(a => `<button class="account-option" data-action="switch" data-id="${esc(a.id)}">${avatarMarkup(a)}<b>${esc(a.name)}</b><span>@${esc(a.handle)}</span></button>`).join("") || `<p class="small-muted">Todavía no has creado ninguna cuenta.</p>`}</div>
      <button class="small-button" data-action="new-account">＋ Crear nueva identidad</button>`);
    if (force) $("#modal-root .modal").dataset.force = "true";
  }
  function openCreateAccount() {
    openModal("Crear identidad", `<p class="small-muted">Crea un personaje, una cuenta de roleplay o cualquier identidad ficticia.</p>
      <form id="create-account-form">
        <div class="field"><label>Nombre visible</label><input name="name" maxlength="40" required placeholder="Nombre del personaje"></div>
        <div class="field"><label>Nombre de usuario</label><input name="handle" maxlength="24" pattern="[A-Za-z0-9_]+" required placeholder="sin espacios ni @"></div>
        <div class="field"><label>Biografía (opcional)</label><textarea name="bio" maxlength="240" placeholder="Una pequeña descripción…"></textarea></div>
        <button class="small-button">Crear cuenta</button>
      </form>`);
  }
  function uniqueHandle(handle, exceptId = null) {
    return !state.accounts.some(a => a.handle.toLowerCase() === handle.toLowerCase() && a.id !== exceptId);
  }
  function createAccount(form) {
    const fd = new FormData(form), name = String(fd.get("name") || "").trim(), handle = String(fd.get("handle") || "").trim().replace(/^@/,"");
    if (!name || !/^[A-Za-z0-9_]+$/.test(handle)) return notify("Revisa el nombre y el usuario.");
    if (!uniqueHandle(handle)) return notify("Ese nombre de usuario ya está ocupado en este navegador.");
    const a = { id:uid(), name, handle, bio:String(fd.get("bio") || "").trim(), avatar:"", banner:"", color:"#42243b", followers:[], following:[], createdAt:Date.now() };
    state.accounts.push(a); state.activeId = a.id; save(); closeModal(); setView("home"); notify("Nueva identidad creada.");
  }
  function createPost(form) {
    const fd = new FormData(form), text = String(fd.get("text") || "").trim();
    if (!text && !pendingMedia) return notify("Escribe algo o adjunta un archivo.");
    const tags = [...text.matchAll(/#([a-zA-Z0-9_]+)/g)].map(m=>m[1]);
    state.posts.push({ id:uid(), authorId:state.activeId, text, media:pendingMedia, tags, visibility:fd.get("visibility") === "private" ? "private" : "public", createdAt:Date.now(), likes:[], comments:[], pinned:false });
    pendingMedia=null; save(); render(); notify("Publicación creada.");
  }
  function readLocalFile(file, maxSize=1200, quality=.78) {
    return new Promise((resolve,reject)=>{
      if (!file) return resolve(null);
      if (file.type.startsWith("video/")) {
        if (file.size > 1500000) return reject(new Error("En esta versión, los vídeos deben pesar como máximo 1,5 MB."));
        const r=new FileReader(); r.onload=()=>resolve({data:r.result,type:file.type}); r.onerror=reject; r.readAsDataURL(file); return;
      }
      if (!file.type.startsWith("image/")) return reject(new Error("Formato no compatible."));
      const r=new FileReader(); r.onload=()=>{const img=new Image(); img.onload=()=>{const scale=Math.min(1,maxSize/Math.max(img.width,img.height)),c=document.createElement("canvas"); c.width=Math.round(img.width*scale); c.height=Math.round(img.height*scale); c.getContext("2d").drawImage(img,0,0,c.width,c.height); resolve({data:c.toDataURL("image/jpeg",quality),type:"image/jpeg"});}; img.onerror=reject; img.src=r.result;}; r.onerror=reject; r.readAsDataURL(file);
    });
  }
  async function saveProfile(form) {
    const fd=new FormData(form), a=active(), name=String(fd.get("name")).trim(), handle=String(fd.get("handle")).trim();
    if (!uniqueHandle(handle,a.id)) return notify("Ese usuario ya existe.");
    try {
      const avatar=fd.get("avatarFile")?.size ? await readLocalFile(fd.get("avatarFile"),600,.75) : null;
      const banner=fd.get("bannerFile")?.size ? await readLocalFile(fd.get("bannerFile"),1400,.78) : null;
      Object.assign(a,{name,handle,bio:String(fd.get("bio")||"").trim(),avatar:avatar?.data||String(fd.get("avatarUrl")||"").trim()||a.avatar,banner:banner?.data||String(fd.get("bannerUrl")||"").trim()||a.banner,color:String(fd.get("color"))});
      save(); renderSettings(); notify("Perfil actualizado.");
    } catch(err) { notify(err.message || "No se pudo cargar el archivo."); }
  }
  function exportData() {
    const blob = new Blob([JSON.stringify(state, null, 2)], {type:"application/json"});
    const url = URL.createObjectURL(blob), a = document.createElement("a");
    a.href = url; a.download = "crowfeed-backup.json"; a.click(); URL.revokeObjectURL(url);
  }
  function importData(file) {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(reader.result);
        if (!Array.isArray(data.accounts) || !Array.isArray(data.posts)) throw new Error();
        state = { ...defaultState(), ...data }; save(); setView("home"); notify("Copia importada.");
      } catch { notify("El archivo no parece una copia válida de Crowfeed."); }
    };
    reader.readAsText(file);
  }

  document.addEventListener("click", e => {
    const viewButton = e.target.closest("[data-view]");
    if (viewButton) { e.preventDefault(); setView(viewButton.dataset.view); return; }
    if (e.target.matches("[data-close='true']")) { if (!$("#modal-root .modal")?.dataset.force) closeModal(); return; }
    const actionButton = e.target.closest("[data-action]");
    if (!actionButton) return;
    const action = actionButton.dataset.action;
    if (action === "close-modal") closeModal();
    if (action === "new-account") openCreateAccount();
    if (action === "accounts") openAccountModal();
    if (action === "switch") {
      const account = state.accounts.find(a => a.id === actionButton.dataset.id);
      if (account) { state.activeId = account.id; save(); closeModal(); setView("home"); notify(`Ahora eres ${account.name}.`); }
    }
    if (action === "open-chat") { selectedChat=actionButton.dataset.id; setView("messages"); }
    if (action === "emoji") { const tray=$("#emoji-tray"); if(tray) tray.hidden=!tray.hidden; }
    if (action === "focus-comments") actionButton.closest(".post")?.querySelector(".comment-form input")?.focus();
    if (action === "reply-comment") {
      const post=state.posts.find(p=>p.id===actionButton.dataset.post), comment=post?.comments?.find(c=>c.id===actionButton.dataset.comment);
      if(post&&comment&&requireAccount()){const text=prompt(`Responder a ${comment.authorName}:`);if(text?.trim()){comment.replies||=[];comment.replies.push({id:uid(),authorId:state.activeId,authorName:active().name,text:text.trim()});save();render();}}
    }
    if (action === "pin") { const post=state.posts.find(p=>p.id===actionButton.closest("[data-post]")?.dataset.post); if(post){state.posts.filter(p=>p.authorId===state.activeId).forEach(p=>p.pinned=false);post.pinned=!post.pinned;save();render();notify(post.pinned?"Publicación fijada.":"Publicación desfijada.");} }
    if (action === "reset-theme") { state.theme = defaultState().theme; save(); renderSettings(); notify("Tema restaurado."); }
    if (action === "export") exportData();
    if (action === "delete-account") {
      if (!confirm("¿Eliminar esta identidad y todas sus publicaciones? Esta acción no se puede deshacer.")) return;
      const id = state.activeId; state.accounts = state.accounts.filter(a => a.id !== id); state.posts = state.posts.filter(p => p.authorId !== id); state.messages = (state.messages || []).filter(m => m.fromId !== id && m.toId !== id);
      state.accounts.forEach(a => { a.followers = (a.followers || []).filter(x => x !== id); a.following = (a.following || []).filter(x => x !== id); });
      state.activeId = state.accounts[0]?.id || null; save(); setView("home"); notify("Identidad eliminada.");
    }
    if (action === "clear-all") {
      if (!confirm("¿Borrar todas las cuentas, publicaciones y ajustes de Crowfeed de este navegador?")) return;
      state = defaultState(); save(); setView("home"); notify("Crowfeed se ha reiniciado.");
    }
    if (action === "like") {
      if (!requireAccount()) return;
      const post = state.posts.find(p => p.id === actionButton.closest("[data-post]")?.dataset.post); if (!post) return;
      post.likes ||= []; post.likes = post.likes.includes(state.activeId) ? post.likes.filter(id => id !== state.activeId) : [...post.likes, state.activeId];
      save(); render();
    }
    if (action === "comment") {
      if (!requireAccount()) return;
      const post = state.posts.find(p => p.id === actionButton.closest("[data-post]")?.dataset.post); if (!post) return;
      const text = prompt("Escribe tu respuesta:"); if (!text?.trim()) return;
      post.comments ||= []; post.comments.push({ id:uid(), authorId:state.activeId, authorName:active().name, text:text.trim() });
      save(); render();
    }
    if (action === "delete") {
      const post = state.posts.find(p => p.id === actionButton.closest("[data-post]")?.dataset.post);
      if (post && confirm("¿Eliminar esta publicación?")) { state.posts = state.posts.filter(p => p.id !== post.id); save(); render(); }
    }
  });
  document.addEventListener("submit", e => {
    if (e.target.id === "create-account-form") { e.preventDefault(); createAccount(e.target); }
    if (e.target.id === "quick-post") { e.preventDefault(); createPost(e.target); }
    if (e.target.matches("[data-comment-form]")) { e.preventDefault(); if(!requireAccount()) return; const post=state.posts.find(p=>p.id===e.target.dataset.commentForm), text=e.target.elements.comment.value.trim(); if(post&&text){post.comments||=[];post.comments.push({id:uid(),authorId:state.activeId,authorName:active().name,text,replies:[]});save();render();} }
    if (e.target.id === "message-form") { e.preventDefault(); const text=String(new FormData(e.target).get("message")||"").trim(); if(text&&selectedChat){state.messages.push({id:uid(),fromId:state.activeId,toId:selectedChat,text,createdAt:Date.now(),read:false});save();renderMessages();} }
    if (e.target.id === "profile-form") { e.preventDefault(); saveProfile(e.target); }
    if (e.target.id === "theme-form") {
      e.preventDefault(); const fd = new FormData(e.target);
      state.theme = { bg:fd.get("bg"), panel:fd.get("panel"), accent:fd.get("accent"), text:fd.get("text"), font:fd.get("font"), radius:fd.get("radius") };
      save(); renderSettings(); notify("Tema aplicado.");
    }
  });
  document.addEventListener("input", e => {
    if (e.target.id === "account-search") {
      const q = e.target.value.toLowerCase();
      $("#account-results").innerHTML = accountCards(state.accounts.filter(a => a.id !== state.activeId && (`${a.name} ${a.handle}`.toLowerCase().includes(q))));
    }
  });
  document.addEventListener("change", async e => {
    if (e.target.id === "import-file" && e.target.files[0]) importData(e.target.files[0]);
    if (e.target.id === "post-media" && e.target.files[0]) { try { pendingMedia=await readLocalFile(e.target.files[0]); const box=$("#media-preview"); box.innerHTML=pendingMedia.type.startsWith("video/")?`<video controls src="${pendingMedia.data}"></video>`:`<img src="${pendingMedia.data}" alt="Vista previa">`; notify("Archivo adjunto listo."); } catch(err) { notify(err.message); e.target.value=""; } }
  });
  document.addEventListener("click", e => { const em=e.target.closest("[data-emoji]"); if(em){const ta=$("#quick-post textarea");if(ta){ta.value+=em.dataset.emoji;ta.focus();}} });
  $("#account-menu-button").addEventListener("click", () => openAccountModal());
  $("#mobile-account-button").addEventListener("click", () => openAccountModal());
  document.querySelectorAll(".compose-open").forEach(b => b.addEventListener("click", () => {
    if (!requireAccount()) return;
    setView("home"); $("#quick-post textarea")?.focus();
  }));

  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
    window.addEventListener("load", () => navigator.serviceWorker.register("./service-worker.js").catch(() => {}));
  }
  if (!state.activeId && state.accounts.length) state.activeId = state.accounts[0].id;
  render();
  if (!state.accounts.length) openCreateAccount();
})();