(() => {
  "use strict";
  const KEY = "aethercrypt_crowfeed_v2";
  const $ = (s, root = document) => root.querySelector(s);
  const esc = (v = "") => String(v).replace(/[&<>"']/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[c]));
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`);
  const defaultState = () => ({ activeId: null, accounts: [], posts: [], messages: [], conversations: [], notifications: [], folderVisibility: {}, theme: { bg:"#09070c", panel:"#120d15", accent:"#bd668d", text:"#f0e8ee", font:"DM Sans", radius:17, fontSize:14 }, folders:["Unsorted"] });
  let state = load();
  let currentView = "home";
  let toastTimer;
  let selectedChat = null;
  let pendingMedia = null;
  let homeFilter = "all";
  let profileTab = "posts";

  function load() {
    try {
      const current = localStorage.getItem(KEY) || localStorage.getItem("aethercrypt_crowfeed_v1") || "{}";
      const data = JSON.parse(current);
      return { ...defaultState(), ...data, messages:data.messages || [], conversations:data.conversations || [], notifications:data.notifications || [], folderVisibility:data.folderVisibility || {}, folders:data.folders || ["Unsorted"], accounts:(data.accounts||[]).map(a=>({...a, folder:a.folder||"Unsorted", subfolder:a.subfolder||"", followersCount:a.followersCount ?? (a.followers||[]).length, followingCount:a.followingCount ?? (a.following||[]).length})), posts:(data.posts||[]).map(p=>({...p, commentsVisible:p.commentsVisible !== false, manualLikes:p.manualLikes ?? null})) , theme:{...defaultState().theme, ...(data.theme || {})} };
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
    root.style.setProperty("--user-font-size", `${Math.max(11, Math.min(20, Number(t.fontSize) || 14))}px`);
  }
  function notify(message) {
    const el = $("#toast"); el.textContent = message; el.classList.add("show");
    clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove("show"), 2600);
  }
  function avatarMarkup(account, cls = "avatar") {
    const style = account.avatar ? `style="background-image:url('${esc(account.avatar)}');"` : "";
    return `<button type="button" class="${cls} avatar-open" data-action="view-avatar" data-src="${esc(account.avatar || "")}" data-name="${esc(account.name || "Cuenta")}" ${style}>${account.avatar ? "" : esc((account.name || "?").slice(0,1).toUpperCase())}</button>`;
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
    // Inicio muestra TODAS las publicaciones públicas de todas las identidades.
    // Las privadas solo aparecen para su autora. Los filtros son opcionales.
    let posts = state.posts.filter(p => p.visibility !== "private" || p.authorId === state.activeId);
    if (homeFilter === "following") posts = posts.filter(p => p.authorId === state.activeId || (active()?.following || []).includes(p.authorId));
    if (homeFilter === "media") posts = posts.filter(p => !!p.media);
    return posts;
  }
  function addNotification(toId, fromId, type, postId) {
    if (!toId || !fromId || toId === fromId) return;
    state.notifications ||= [];
    state.notifications.unshift({id:uid(),toId,fromId,type,postId,createdAt:Date.now(),read:false});
    state.notifications = state.notifications.slice(0,250);
  }
  function formatPostText(text) {
    return esc(text).replace(/(^|\s)#([a-zA-Z0-9_]+)/g, '$1<span class="hashtag">#$2</span>')
      .replace(/(^|\s)@([a-zA-Z0-9_]+)/g, '$1<span class="mention">@$2</span>');
  }
  function commentMarkup(post, c) {
    const author = state.accounts.find(a => a.id === c.authorId) || {name:c.authorName||"Cuenta",handle:"unknown",avatar:""};
    return `<div class="comment">${avatarMarkup(author,"avatar comment-avatar")}<div class="comment-body"><div class="post-meta"><strong>${esc(c.authorName || author.name)}</strong><span>@${esc(author.handle)}</span></div><div class="comment-text">${formatPostText(c.text)}</div><button class="text-action" data-action="reply-comment" data-post="${esc(post.id)}" data-comment="${esc(c.id)}">Responder</button>${c.authorId===state.activeId?`<details class="comment-menu"><summary>···</summary><div class="post-menu-pop"><button data-action="edit-comment" data-post="${esc(post.id)}" data-comment="${esc(c.id)}">Editar</button><button data-action="delete-comment" data-post="${esc(post.id)}" data-comment="${esc(c.id)}">Eliminar</button></div></details>`:""}${(c.replies || []).map(r => {const ra=state.accounts.find(a=>a.id===r.authorId)||{name:r.authorName||"Cuenta",handle:"unknown",avatar:""};return `<div class="comment-reply">${avatarMarkup(ra,"avatar reply-avatar")}<div><b>${esc(r.authorName||ra.name)}</b> <span>@${esc(ra.handle)}</span><div>${formatPostText(r.text)}</div></div></div>`;}).join("")}</div></div>`;
  }
  function postCard(post) {
    const author = state.accounts.find(a => a.id === post.authorId) || {id:"",name:"Identidad desconocida",handle:"cuenta_no_disponible",avatar:""};
    const liked = (post.likes || []).includes(state.activeId), isOwn = post.authorId === state.activeId, bookmarked=(active()?.savedPosts||[]).includes(post.id);
    const media = post.media ? (post.media.type.startsWith("video/") ? `<video class="post-media" controls src="${post.media.data}"></video>` : `<img class="post-media" src="${post.media.data}" alt="Archivo adjunto">`) : "";
    const likesCount = post.manualLikes === null || post.manualLikes === undefined ? (post.likes?.length || 0) : Number(post.manualLikes);
    return `<article class="post ${post.pinned ? "pinned-post" : ""}" data-post="${esc(post.id)}">
      ${avatarMarkup(author)}<div class="post-main">
        ${post.pinned ? '<div class="pinned-label">⌁ PUBLICACIÓN FIJADA</div>' : ""}${post.repostedBy?.length ? `<div class="repost-note">⟳ Compartida por ${post.repostedBy.map(id=>esc(state.accounts.find(a=>a.id===id)?.name||"una identidad")).join(", ")}</div>` : ""}
        <div class="post-meta"><strong>${esc(author.name)}</strong><span>@${esc(author.handle)}</span><span>· ${new Date(post.createdAt).toLocaleString("es-ES", { dateStyle:"medium", timeStyle:"short" })}</span></div>
        <div class="post-text">${formatPostText(post.text)}</div>${media}
        ${post.poll?`<div class="poll-box"><b>${esc(post.poll.question)}</b>${post.poll.options.map((opt,i)=>{const votes=post.poll.votes||{},total=Object.values(votes).reduce((n,arr)=>n+(arr||[]).length,0),mine=Object.keys(votes).find(k=>(votes[k]||[]).includes(state.activeId));return `<button class="poll-option ${mine===String(i)?"voted":""}" data-action="vote-poll" data-option="${i}" ${mine!==undefined?"disabled":""}><span>${esc(opt)}</span><i style="width:${total?((votes[i]||[]).length/total*100):0}%"></i><small>${total?Math.round((votes[i]||[]).length/total*100):0}% · ${(votes[i]||[]).length}</small></button>`;}).join("")}<small class="poll-total">${Object.values(post.poll.votes||{}).reduce((n,arr)=>n+(arr||[]).length,0)} votos</small></div>`:""}
        ${(post.tags || []).length ? `<div class="tag-row">${post.tags.map(t=>`<span>#${esc(t)}</span>`).join("")}</div>` : ""}
        <span class="post-visibility">${post.visibility === "private" ? "◉ Solo esta cuenta" : "✧ Público en este simulador"}</span>
        <div class="post-actions"><button data-action="like" class="${liked ? "liked" : ""}">♡ ${likesCount}</button><button data-action="repost">⟳ ${post.manualReposts??(post.reposts?.length||0)} Repost</button><button data-action="bookmark" class="${bookmarked?"liked":""}">${bookmarked?"◆ Guardado":"◇ Guardar"}</button><button data-action="toggle-comments">${post.commentsVisible === false ? "Mostrar comentarios" : `◌ ${post.comments?.length || 0} Comentarios`}</button>${isOwn ? `<details class="post-menu"><summary aria-label="Más opciones">···</summary><div class="post-menu-pop"><button data-action="pin">${post.pinned ? "Desfijar" : "Fijar"}</button><button data-action="edit-post">Editar publicación</button><button data-action="delete">Eliminar publicación</button></div></details>` : ""}</div>
        ${post.commentsVisible === false ? '<div class="comments-hidden">Los comentarios están ocultos. <button data-action="toggle-comments">Mostrar</button></div>' : `<div class="comments">${(post.comments || []).map(c => commentMarkup(post,c)).join("")}<form class="comment-form" data-comment-form="${esc(post.id)}"><input name="comment" maxlength="400" placeholder="Escribe una respuesta…" required><button class="small-button">Responder</button></form></div>`}
      </div></article>`;
  }
  function renderHome() {
    const posts = visiblePosts().sort((a,b) => b.createdAt - a.createdAt);
    $("#view-root").innerHTML = `${header("Inicio", "Todas las voces públicas de tu universo, sin limitarse a la cuenta activa.")}<div class="feed-toolbar"><label>Mostrar <select id="home-filter"><option value="all" ${homeFilter==="all"?"selected":""}>Todas las publicaciones</option><option value="following" ${homeFilter==="following"?"selected":""}>Solo seguidos</option><option value="media" ${homeFilter==="media"?"selected":""}>Con imágenes o vídeos</option></select></label><span class="small-muted">${visiblePosts().length} publicaciones</span></div>${active() ? `
      <form class="composer" id="quick-post">
        ${avatarMarkup(active())}
        <div class="composer-body"><textarea name="text" maxlength="1500" placeholder="¿Qué está pensando tu personaje? Usa #etiquetas y emojis ✦">${esc(active().draft||"")}</textarea><div id="media-preview" class="media-preview"></div>
          <div class="composer-bottom"><div class="composer-tools"><label class="tool-label" title="Adjuntar imagen o vídeo">▧<input id="post-media" type="file" accept="image/*,video/mp4,video/webm" hidden></label><button type="button" class="tool-button" data-action="emoji">☺ Emoji</button><button type="button" class="tool-button" data-action="new-poll">▤ Encuesta</button><select name="visibility" aria-label="Visibilidad"><option value="public">Público</option><option value="private">Privado · solo esta cuenta</option></select></div><div class="composer-submit-actions"><button type="button" class="tool-button" data-action="save-draft">Guardar borrador</button><button class="small-button">Publicar</button></div></div><div class="emoji-tray" id="emoji-tray" hidden><button type="button" data-emoji="✨">✨</button><button type="button" data-emoji="🖤">🖤</button><button type="button" data-emoji="🌙">🌙</button><button type="button" data-emoji="🕯️">🕯️</button><button type="button" data-emoji="🦇">🦇</button><button type="button" data-emoji="🥀">🥀</button><button type="button" data-emoji="💀">💀</button><button type="button" data-emoji="⭐">⭐</button><button type="button" data-emoji="🔮">🔮</button></div>
        </div>
      </form>` : `<div class="empty-state"><div class="big-symbol">✧</div><h2>Tu historia empieza aquí</h2><p>Crea tu primera identidad para comenzar.</p><button class="small-button" data-action="new-account">Crear cuenta</button></div>`}
      <div id="feed">${posts.length ? posts.map(postCard).join("") : `<div class="empty-state"><div class="big-symbol">☾</div><h2>El feed está en silencio</h2><p>Cuando publiques algo, aparecerá aquí.</p></div>`}</div>`;
  }
  function renderProfile() {
    if (!requireAccount()) return;
    const a=active(), ownPosts=state.posts.filter(p=>p.authorId===a.id).sort((x,y)=>y.createdAt-x.createdAt);
    const reposts=state.posts.filter(p=>(p.reposts||[]).includes(a.id)).sort((x,y)=>y.createdAt-x.createdAt);
    const banner=a.banner?`style="background-image:url('${esc(a.banner)}')"`:`style="background-color:${esc(a.color||"#42243b")}"`;
    const followers=a.followersCount ?? (a.followers||[]).length, following=a.followingCount ?? (a.following||[]).length;
    const tab=profileTab;
    const shown=tab==="reposts"?reposts:ownPosts;
    $("#view-root").innerHTML=`${header("Mi perfil","La identidad que estás utilizando ahora.")}<div class="profile-banner" ${banner}></div><section class="profile-info"><div class="profile-top">${avatarMarkup(a,"avatar profile-avatar")}<button class="secondary-button" data-action="edit-profile">Editar perfil</button></div><h2>${esc(a.name)}</h2><div class="handle">@${esc(a.handle)}</div><p class="bio">${esc(a.bio||"Este personaje todavía no ha escrito su biografía.")}</p><div class="profile-stats"><span><b>${ownPosts.length}</b> publicaciones</span><span><b>${following}</b> siguiendo</span><span><b>${followers}</b> seguidores</span></div></section><div class="profile-tabs"><button data-action="profile-tab" data-tab="posts" class="${tab==="posts"?"active":""}">Publicaciones</button><button data-action="profile-tab" data-tab="reposts" class="${tab==="reposts"?"active":""}">Reposts (${reposts.length})</button></div>${shown.length?shown.map(postCard).join(""):`<div class="empty-state"><h2>${tab==="reposts"?"Aún no hay reposts":"Una página en blanco"}</h2><p>${tab==="reposts"?"Las publicaciones que compartas aparecerán aquí.":"Las publicaciones de esta identidad aparecerán aquí."}</p></div>`}`;
  }
  function renderExplore() {
    const accounts=state.accounts.filter(a=>a.id!==state.activeId);
    const allPosts=state.posts.filter(p=>p.visibility==="public");
    $("#view-root").innerHTML=`${header("Explorar","Busca identidades, publicaciones, hashtags y menciones.")}<div class="explore-wrap"><input id="global-search" class="search-box" placeholder="Buscar cuentas, publicaciones, #hashtags o @usuarios…"><div class="search-controls"><label>Ordenar publicaciones <select id="search-sort"><option value="new">Más recientes</option><option value="old">Más antiguas</option><option value="likes">Más populares</option></select></label></div><div id="global-results"><h3 class="section-mini-title">Identidades</h3>${accountCards(accounts)}<h3 class="section-mini-title">Publicaciones recientes</h3>${allPosts.sort((a,b)=>b.createdAt-a.createdAt).slice(0,8).map(postCard).join("")}</div><p class="small-muted">Explorar solo busca dentro de las identidades y publicaciones guardadas en este navegador.</p></div>`;
  }
  function accountCards(accounts) {
    return accounts.map(a=>{const following=active()?.following?.includes(a.id);return `<div class="post account-result">${avatarMarkup(a)}<div class="post-main"><div class="post-meta"><strong>${esc(a.name)}</strong><span>@${esc(a.handle)}</span></div><p class="small-muted">${esc(a.bio||"Sin biografía")}</p></div><div class="account-card-actions"><button class="secondary-button" data-action="follow" data-id="${esc(a.id)}">${following?"Siguiendo":"Seguir"}</button><button class="text-action" data-action="mute" data-id="${esc(a.id)}">${active()?.muted?.includes(a.id)?"Mostrar":"Silenciar"}</button></div></div>`;}).join("")||`<div class="empty-state"><h2>Aún no hay otras identidades</h2><p>Crea varias cuentas para poblar tu universo.</p></div>`;
  }
  function renderSettings() {
    const t=state.theme;
    $("#view-root").innerHTML=`${header("Personalización","Ajusta la apariencia y gestiona tus datos locales.")}<div class="settings-wrap"><section class="settings-section"><h3>Apariencia del sistema</h3><p>Estos ajustes afectan a toda la aplicación. La personalización de cada personaje está en Mi perfil → Editar perfil.</p><form id="theme-form"><div class="form-row"><div class="field"><label>Fondo</label><input name="bg" type="color" value="${esc(t.bg)}"></div><div class="field"><label>Paneles</label><input name="panel" type="color" value="${esc(t.panel)}"></div></div><div class="form-row"><div class="field"><label>Color de acento</label><input name="accent" type="color" value="${esc(t.accent)}"></div><div class="field"><label>Color del texto</label><input name="text" type="color" value="${esc(t.text)}"></div></div><div class="form-row"><div class="field"><label>Tipografía</label><select name="font">${["DM Sans","Georgia","Arial","Trebuchet MS","Courier New","Verdana","Times New Roman"].map(f=>`<option ${t.font===f?"selected":""}>${f}</option>`).join("")}</select></div><div class="field"><label>Redondez de tarjetas</label><input name="radius" type="range" min="8" max="28" value="${esc(t.radius||17)}"></div></div><div class="field"><label>Tamaño de letra: ${Number(t.fontSize||14)} px</label><input name="fontSize" type="range" min="11" max="20" value="${Number(t.fontSize||14)}"></div><button class="small-button">Aplicar apariencia</button> <button type="button" class="secondary-button" data-action="reset-theme">Restaurar</button></form></section><section class="settings-section"><h3>Datos y privacidad</h3><p>Tus datos se guardan únicamente en este navegador. Exporta una copia antes de borrar o cambiar de dispositivo.</p><button class="secondary-button" data-action="export">Exportar copia</button> <label class="secondary-button" style="display:inline-block;cursor:pointer">Importar copia<input id="import-file" type="file" accept="application/json" hidden></label><button class="danger-button" data-action="clear-all">Borrar todos los datos</button></section></div>`;
  }
  function renderIdentityManager() {
    const folders=[...new Set([...(state.folders||[]).filter(f=>f!=="Unsorted"),...state.accounts.map(a=>a.folder||"Unsorted")])].filter(f=>f!=="Unsorted"||state.accounts.some(a=>(a.folder||"Unsorted")==="Unsorted"));
    const folderHtml=folders.map((f,fi)=>{
      const folderAccounts=state.accounts.filter(a=>(a.folder||"Unsorted")===f);
      const subs=[...new Set([...(state.subfolders?.[f]||[]),...folderAccounts.map(a=>a.subfolder||"").filter(Boolean)])];
      const expanded=state.folderVisibility?.[f]!==false;
      const rows=(sub)=>folderAccounts.filter(a=>(a.subfolder||"")===sub).map(a=>`<div class="account-option identity-option" data-account-row="${esc(a.id)}">${avatarMarkup(a)}<span class="identity-label"><b>${esc(a.name)}</b><small>@${esc(a.handle)}</small></span><select data-folder-account="${esc(a.id)}" aria-label="Mover de carpeta">${folders.map(x=>`<option ${x===f?"selected":""}>${esc(x)}</option>`).join("")}</select><select data-subfolder-account="${esc(a.id)}" aria-label="Mover a subcarpeta"><option value="">Sin subcarpeta</option>${subs.map(x=>`<option ${x===sub?"selected":""}>${esc(x)}</option>`).join("")}</select><button class="secondary-button" data-action="switch" data-id="${esc(a.id)}">Usar</button></div>`).join("");
      return `<section class="identity-folder"><div class="folder-heading"><h3>▰ ${esc(f)} <small>(${folderAccounts.length})</small></h3><button class="text-action" data-action="toggle-folder" data-folder="${esc(f)}">${expanded?"Ocultar personajes":"Mostrar personajes"}</button></div><div class="folder-content" ${expanded?"":"hidden"}>${rows("")}${subs.map(sub=>`<section class="identity-subfolder"><div class="folder-heading"><h4>▱ ${esc(sub)} <small>(${folderAccounts.filter(a=>a.subfolder===sub).length})</small></h4><button class="text-action" data-action="toggle-subfolder" data-folder="${esc(f)}" data-subfolder="${esc(sub)}">${state.folderVisibility?.[f+"::"+sub]===false?"Mostrar":"Ocultar"}</button></div><div ${state.folderVisibility?.[f+"::"+sub]===false?"hidden":""}>${rows(sub)}</div></section>`).join("")||(!folderAccounts.length?'<p class="small-muted">Carpeta vacía.</p>':"")}</div></section>`;
    }).join("");
    openModal("Tus identidades",`<div class="identity-tools"><input id="identity-search" class="search-box" autocomplete="off" placeholder="Buscar por nombre, @usuario, biografía o carpeta…"><button class="small-button identity-create-top" data-action="new-account">＋ Crear nueva identidad</button><form id="folder-form" class="folder-form"><input name="folder" maxlength="30" placeholder="Nombre de nueva carpeta" required><button class="small-button">＋ Carpeta</button></form><form id="subfolder-form" class="folder-form"><select name="parentFolder" required>${folders.map(f=>`<option>${esc(f)}</option>`).join("")}</select><input name="subfolder" maxlength="30" placeholder="Nombre de subcarpeta" required><button class="secondary-button">＋ Subcarpeta</button></form></div><div id="identity-list">${folderHtml}</div>`);
  }
  function openEditProfile() {
    const a=active(); if(!a)return;
    openModal("Editar perfil",`<form id="profile-form"><div class="field"><label>Nombre visible</label><input name="name" maxlength="40" required value="${esc(a.name)}"></div><div class="field"><label>Nombre de usuario (sin @)</label><input name="handle" maxlength="24" pattern="[A-Za-z0-9_]+" required value="${esc(a.handle)}"></div><div class="field"><label>Biografía</label><textarea name="bio">${esc(a.bio||"")}</textarea></div><div class="form-row"><div class="field"><label>Avatar desde tu dispositivo</label><input name="avatarFile" type="file" accept="image/*"></div><div class="field"><label>Banner desde tu dispositivo</label><input name="bannerFile" type="file" accept="image/*"></div></div><div class="field"><label>O URL de avatar</label><input name="avatarUrl" type="url" placeholder="https://…" value="${esc(a.avatar?.startsWith("data:")?"":a.avatar||"")}"></div><div class="field"><label>O URL de banner</label><input name="bannerUrl" type="url" placeholder="https://…" value="${esc(a.banner?.startsWith("data:")?"":a.banner||"")}"></div><div class="field"><label>Color del perfil</label><input name="color" type="color" value="${esc(a.color||"#42243b")}"></div><div class="form-row"><div class="field"><label>Número de seguidores (manual)</label><input name="followersCount" type="number" min="0" max="999999999" value="${Number(a.followersCount??a.followers?.length??0)}"></div><div class="field"><label>Número de seguidos (manual)</label><input name="followingCount" type="number" min="0" max="999999999" value="${Number(a.followingCount??a.following?.length??0)}"></div></div><button class="small-button">Guardar perfil</button></form>`);
  }
  function renderNotifications() {
    if(!requireAccount()) return;
    const items=(state.notifications||[]).filter(n=>n.toId===state.activeId);
    items.forEach(n=>n.read=true); save();
    const rows=items.map(n=>{const from=state.accounts.find(a=>a.id===n.fromId);const post=state.posts.find(p=>p.id===n.postId);const words={like:"le ha dado Me gusta a tu publicación",comment:"ha comentado en tu publicación",follow:"ha comenzado a seguirte",repost:"ha compartido tu publicación"};return `<div class="notification-row">${avatarMarkup(from||{name:"?"})}<div><b>${esc(from?.name||"Identidad eliminada")}</b> ${words[n.type]||"ha interactuado contigo"}<small>${new Date(n.createdAt).toLocaleString("es-ES")}${post?` · “${esc((post.text||"Publicación multimedia").slice(0,70))}”`:""}</small></div></div>`;}).join("");
    $("#view-root").innerHTML=`${header("Notificaciones","La actividad de tus identidades.")}<div class="notification-tools"><button class="text-action" data-action="clear-notifications">Limpiar notificaciones</button></div>${rows||'<div class="empty-state"><h2>Todo en calma</h2><p>Cuando alguien interactúe con tus publicaciones, aparecerá aquí.</p></div>'}`;
  }
  function renderSaved() {
    if(!requireAccount())return;
    const ids=active().savedPosts||[], posts=ids.map(id=>state.posts.find(p=>p.id===id)).filter(Boolean).sort((a,b)=>b.createdAt-a.createdAt);
    $("#view-root").innerHTML=`${header("Guardados","Publicaciones que has querido conservar.")}${posts.length?posts.map(postCard).join(""):`<div class="empty-state"><h2>Tu archivo está vacío</h2><p>Guarda publicaciones con el icono ◇ para encontrarlas aquí.</p></div>`}`;
  }
  function renderMessages() {
    if (!requireAccount()) return;
    const me=state.activeId, conversations=[];
    (state.conversations||[]).filter(c=>(c.participants||[]).includes(me)).forEach(c=>conversations.push(c));
    const seen=new Set(conversations.map(c=>c.id));
    state.messages.filter(m=>m.fromId===me||m.toId===me).forEach(m=>{
      const other=m.fromId===me?m.toId:m.fromId; if(!other)return;
      const id=m.conversationId||`dm:${[me,other].sort().join(":")}`;
      if(!seen.has(id)){conversations.push({id,type:"direct",participants:[me,other],title:"",pinned:false});seen.add(id);}
    });
    conversations.forEach(c=>{ if(!(state.conversations||[]).some(saved=>saved.id===c.id)) state.conversations.push(c); });
    conversations.sort((a,b)=>Number(!!b.pinned)-Number(!!a.pinned)||(b.updatedAt||b.createdAt||0)-(a.updatedAt||a.createdAt||0));
    const chosen=conversations.find(c=>c.id===selectedChat)||null;
    if(chosen) selectedChat=chosen.id;
    const members=chosen?(chosen.participants||[]).filter(id=>id!==me).map(id=>state.accounts.find(a=>a.id===id)).filter(Boolean):[];
    const isGroup=chosen?.type==="group" || members.length>1;
    const title=chosen?.title||(isGroup?members.map(a=>a.name).join(", "):members[0]?.name||"Conversación");
    const convo=chosen?state.messages.filter(m=>m.conversationId===chosen.id || (!m.conversationId&&members.length===1&&((m.fromId===me&&m.toId===members[0].id)||(m.fromId===members[0].id&&m.toId===me)))).sort((a,b)=>a.createdAt-b.createdAt):[];
    convo.forEach(m=>{if(m.fromId!==me)m.read=true;});
    const unreadFor=c=>state.messages.filter(m=>(m.conversationId===c.id||(!m.conversationId&&c.type!=="group"&&((m.fromId===me&&m.toId===c.participants.find(x=>x!==me))||(m.toId===me&&m.fromId===c.participants.find(x=>x!==me)))))&&m.toId===me&&!m.read).length;
    save();
    const otherAvatar=members[0]||{name:isGroup?"Grupo":"?",avatar:""};
    const chatRows=conversations.map(c=>{const people=(c.participants||[]).filter(id=>id!==me).map(id=>state.accounts.find(a=>a.id===id)).filter(Boolean);const label=c.title||people.map(a=>a.name).join(", ")||"Conversación";const avatar=c.type==="group"?`<span class="chat-contact-icon">♧</span>`:avatarMarkup(people[0]||{name:"?",avatar:""},"avatar chat-list-avatar");return `<div class="chat-contact-row"><button class="chat-contact ${chosen?.id===c.id?"selected":""}" data-action="open-chat" data-id="${esc(c.id)}">${avatar}<span class="chat-contact-copy"><b>${esc(label)}</b><small>${c.type==="group"?`${people.length+1} participantes`:people[0]?`@${esc(people[0].handle)}`:"Mensaje directo"}</small></span>${c.pinned?'<span class="chat-pin">⌁</span>':""}${unreadFor(c)?`<i class="unread-dot">${unreadFor(c)}</i>`:""}</button></div>`;}).join("");
    const menu=chosen?`<details class="chat-menu"><summary aria-label="Opciones de conversación">···</summary><div class="post-menu-pop"><button data-action="edit-conversation" data-id="${esc(chosen.id)}">Editar ${isGroup?"grupo":"conversación"}</button><button data-action="pin-conversation" data-id="${esc(chosen.id)}">${chosen.pinned?"Desfijar":"Fijar arriba"}</button><button class="danger-text" data-action="delete-conversation" data-id="${esc(chosen.id)}">Eliminar conversación</button></div></details>`:"";
    const heading=chosen?`<div class="chat-heading">${isGroup?'<span class="chat-contact-icon chat-heading-icon">♧</span>':avatarMarkup(otherAvatar,"avatar chat-heading-avatar")}<div class="chat-heading-copy"><b>${esc(title)}</b><small>${isGroup?`${members.length+1} participantes`:"Conversación privada"}</small></div>${menu}</div>`:"";
    const messageMarkup=convo.map(m=>{const sender=state.accounts.find(a=>a.id===m.fromId);return `<div class="chat-bubble ${m.fromId===me?"mine":""}">${m.fromId!==me?`<b>${esc(sender?.name||"Identidad")}</b><br>`:""}${esc(m.text)}<small>${new Date(m.createdAt).toLocaleTimeString("es-ES",{hour:"2-digit",minute:"2-digit"})}</small></div>`;}).join("");
    $("#view-root").innerHTML=`${header("Mensajes","Tus conversaciones privadas y grupales.")}<div class="messages-layout"><aside class="chat-list"><div class="chat-list-head"><h3>Conversaciones</h3><button class="small-button" data-action="new-conversation">＋ Iniciar conversación</button></div><div class="chat-list-items">${chatRows||`<p class="small-muted">Todavía no tienes conversaciones.</p>`}</div></aside><section class="chat-panel">${chosen?`${heading}<div class="chat-messages" id="chat-messages">${messageMarkup||`<div class="empty-state"><h2>Una conversación nueva</h2><p>Envía el primer mensaje.</p></div>`}</div><form id="message-form" class="message-form" data-conversation="${esc(chosen.id)}"><input name="message" maxlength="1000" placeholder="Escribe un mensaje…" required><button class="small-button">Enviar</button></form>`:`<div class="empty-state"><h2>Tu bandeja</h2><p>Selecciona una conversación o inicia una nueva desde el botón superior.</p></div>`}</section></div>`;
    const box=$("#chat-messages"); if(box) box.scrollTop=box.scrollHeight;
  }
  function openNewConversation() {
    const options=state.accounts.filter(a=>a.id!==state.activeId);
    if(!options.length){notify("Crea otra identidad antes de iniciar una conversación.");return;}
    openModal("Nueva conversación",`<form id="new-conversation-form"><div class="field"><label>Nombre del grupo (opcional)</label><input name="title" maxlength="50" placeholder="Ej. La biblioteca nocturna"></div><p class="small-muted">Selecciona una identidad para un mensaje privado o varias para crear un grupo.</p><div class="conversation-picks">${options.map(a=>`<label class="conversation-pick">${avatarMarkup(a,"avatar mini-avatar")}<span>${esc(a.name)} <small>@${esc(a.handle)}</small></span><input type="checkbox" name="participants" value="${esc(a.id)}"></label>`).join("")}</div><button class="small-button">Crear conversación</button></form>`);
  }
  function render() {
    applyTheme(); updateAccountBar();
    if (currentView === "home") renderHome();
    if (currentView === "profile") renderProfile();
    if (currentView === "saved") renderSaved();
    if (currentView === "notifications") renderNotifications();
    if (currentView === "explore") renderExplore();
    if (currentView === "settings") renderSettings();
    if (currentView === "messages") renderMessages();
    document.querySelectorAll(".nav-item").forEach(b => b.classList.toggle("active", b.dataset.view === currentView));
    const nb = $('[data-view="notifications"]'); if(nb){const unread=(state.notifications||[]).filter(n=>n.toId===state.activeId&&!n.read).length;nb.innerHTML=`<span>♧</span> Notificaciones ${unread?`<i class="unread-dot">${unread}</i>`:""}`;}
    const mb = $('[data-view="messages"]'); if (mb) mb.innerHTML = `<span>✉</span> Mensajes ${state.messages.filter(m=>m.toId===state.activeId&&!m.read).length ? `<i class="unread-dot">${state.messages.filter(m=>m.toId===state.activeId&&!m.read).length}</i>` : ""}`;
  }
  function setView(view) { currentView = view; render(); window.scrollTo(0,0); }
  function openModal(title, body) {
    $("#modal-root").innerHTML = `<div class="modal-backdrop" data-close="true"><div class="modal" role="dialog" aria-modal="true"><div class="modal-head"><h2>${title}</h2><button class="icon-button" data-action="close-modal" aria-label="Cerrar">×</button></div>${body}</div></div>`;
  }
  function closeModal() { $("#modal-root").innerHTML = ""; }
  function openAccountModal(force = false) {
    renderIdentityManager();
    if (force) $("#modal-root .modal").dataset.force = "true";
    return;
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
        <div class="field"><label>Biografía (opcional, sin límite de caracteres)</label><textarea name="bio" placeholder="Una pequeña descripción…"></textarea></div>
        <div class="form-row"><div class="field"><label>Foto de perfil</label><input name="avatarFile" type="file" accept="image/*"></div><div class="field"><label>Banner</label><input name="bannerFile" type="file" accept="image/*"></div></div>
        <div class="form-row"><div class="field"><label>Seguidores (contador inicial)</label><input name="followersCount" type="number" min="0" max="999999999" value="0"></div><div class="field"><label>Seguidos (contador inicial)</label><input name="followingCount" type="number" min="0" max="999999999" value="0"></div></div>
        <section class="identity-placement"><h3>Organización</h3><div class="field"><label>Carpeta</label><select name="folder">${[...new Set(["Unsorted",...(state.folders||[]).filter(f=>f!=="Unsorted")])].map(f=>`<option value="${esc(f)}">${esc(f)}</option>`).join("")}</select></div><div class="field"><label>Subcarpeta (opcional)</label><select name="subfolder"><option value="">Sin subcarpeta</option>${Object.entries(state.subfolders||{}).flatMap(([folder,subs])=>subs.map(sub=>`<option value="${esc(folder+'::'+sub)}">${esc(folder)} / ${esc(sub)}</option>`)).join("")}</select><small class="small-muted">Elige primero la carpeta y, si quieres, una de sus subcarpetas.</small></div></section>
        <button class="small-button">Crear identidad</button>
      </form>`);
  }
  function uniqueHandle(handle, exceptId = null) {
    return !state.accounts.some(a => a.handle.toLowerCase() === handle.toLowerCase() && a.id !== exceptId);
  }
  async function createAccount(form) {
    const fd = new FormData(form), name = String(fd.get("name") || "").trim(), handle = String(fd.get("handle") || "").trim().replace(/^@/,"");
    if (!name || !/^[A-Za-z0-9_]+$/.test(handle)) return notify("Revisa el nombre y el usuario.");
    if (!uniqueHandle(handle)) return notify("Ese nombre de usuario ya está ocupado en este navegador.");
    try {
      const avatar=fd.get("avatarFile")?.size ? await readLocalFile(fd.get("avatarFile"),600,.75) : null;
      const banner=fd.get("bannerFile")?.size ? await readLocalFile(fd.get("bannerFile"),1400,.78) : null;
      const placement=String(fd.get("subfolder")||""), selectedFolder=String(fd.get("folder")||"Unsorted");
      const a = { id:uid(), name, handle, bio:String(fd.get("bio") || ""), avatar:avatar?.data||"", banner:banner?.data||"", color:"#42243b", followers:[], following:[], followersCount:Math.max(0,Number(fd.get("followersCount")||0)), followingCount:Math.max(0,Number(fd.get("followingCount")||0)), folder:placement.includes("::")?placement.split("::")[0]:selectedFolder, subfolder:placement.includes("::")?placement.split("::").slice(1).join("::"):"", createdAt:Date.now() };
      state.accounts.push(a); state.activeId = a.id; save(); closeModal(); setView("home"); notify("Nueva identidad creada.");
    } catch(err) { notify(err.message||"No se pudieron cargar las imágenes."); }
  }
  function createPost(form) {
    const fd = new FormData(form), text = String(fd.get("text") || "").trim();
    if (!text && !pendingMedia) return notify("Escribe algo o adjunta un archivo.");
    const tags = [...text.matchAll(/#([a-zA-Z0-9_]+)/g)].map(m=>m[1]);
    state.posts.push({ id:uid(), authorId:state.activeId, text, media:pendingMedia, tags, visibility:fd.get("visibility") === "private" ? "private" : "public", createdAt:Date.now(), likes:[], comments:[], pinned:false });
    pendingMedia=null; if(active()) active().draft=""; save(); render(); notify("Publicación creada.");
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
      Object.assign(a,{name,handle,bio:String(fd.get("bio")||"").trim(),avatar:avatar?.data||String(fd.get("avatarUrl")||"").trim()||a.avatar,banner:banner?.data||String(fd.get("bannerUrl")||"").trim()||a.banner,color:String(fd.get("color")),followersCount:Math.max(0,Number(fd.get("followersCount")||0)),followingCount:Math.max(0,Number(fd.get("followingCount")||0))});
      save(); closeModal(); renderProfile(); notify("Perfil actualizado.");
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
    if (action === "accounts") renderIdentityManager();
    if (action === "edit-profile") openEditProfile();
    if (action === "profile-tab") { profileTab=actionButton.dataset.tab||"posts"; renderProfile(); }
    if (action === "new-conversation") openNewConversation();
    if (action === "toggle-folder") { const f=actionButton.dataset.folder; state.folderVisibility[f]=state.folderVisibility[f]===false?true:false; save(); renderIdentityManager(); }
    if (action === "toggle-subfolder") { const k=actionButton.dataset.folder+"::"+actionButton.dataset.subfolder; state.folderVisibility[k]=state.folderVisibility[k]===false?true:false; save(); renderIdentityManager(); }
    if (action === "view-avatar") { const src=actionButton.dataset.src; if(src) openModal(actionButton.dataset.name||"Avatar",`<img class="avatar-lightbox" src="${src}" alt="Avatar ampliado">`); }
    if (action === "repost") { if(!requireAccount())return; const post=state.posts.find(p=>p.id===actionButton.closest("[data-post]")?.dataset.post); if(post){post.reposts||=[];const had=post.reposts.includes(state.activeId);post.reposts=had?post.reposts.filter(id=>id!==state.activeId):[...post.reposts,state.activeId];if(post.manualReposts!==null&&post.manualReposts!==undefined)post.manualReposts=Math.max(0,Number(post.manualReposts)+(had?-1:1));if(!had)addNotification(post.authorId,state.activeId,"repost",post.id);save();render();notify(had?"Repost eliminado.":"Publicación compartida.");} }
    if (action === "bookmark") { if(!requireAccount())return; const postId=actionButton.closest("[data-post]")?.dataset.post, me=active(); me.savedPosts||=[]; me.savedPosts=me.savedPosts.includes(postId)?me.savedPosts.filter(x=>x!==postId):[...me.savedPosts,postId]; save(); render(); }
    if (action === "save-draft") { if(!requireAccount())return; active().draft=$("#quick-post textarea")?.value||""; save(); notify("Borrador guardado en esta identidad."); }
    if (action === "mute") { if(!requireAccount())return; const id=actionButton.dataset.id, me=active(); me.muted||=[]; me.muted=me.muted.includes(id)?me.muted.filter(x=>x!==id):[...me.muted,id]; save(); renderExplore(); }
    if (action === "follow") { if(!requireAccount()) return; const target=actionButton.dataset.id, me=active(); me.following||=[]; me.following=me.following.includes(target)?me.following.filter(x=>x!==target):[...me.following,target]; me.followingCount=me.following.length; const other=state.accounts.find(a=>a.id===target); if(other){other.followers||=[];other.followers=me.following.includes(target)?[...new Set([...other.followers,me.id])]:other.followers.filter(x=>x!==me.id);other.followersCount=other.followers.length;} if(me.following.includes(target)) addNotification(target,me.id,"follow"); save(); renderExplore(); }
    if (action === "toggle-comments") { const post=state.posts.find(p=>p.id===actionButton.closest("[data-post]")?.dataset.post); if(post){post.commentsVisible=post.commentsVisible===false;save();render();} }
    if (action === "edit-post") { const post=state.posts.find(p=>p.id===actionButton.closest("[data-post]")?.dataset.post); if(post){openModal("Editar publicación",`<form id="edit-post-form" data-post-id="${esc(post.id)}"><div class="field"><label>Texto</label><textarea name="text" maxlength="1500">${esc(post.text||"")}</textarea></div><div class="form-row"><div class="field"><label>Fecha y hora</label><input name="datetime" type="datetime-local" value="${new Date(post.createdAt).toISOString().slice(0,16)}" required></div><div class="field"><label>Número de likes</label><input name="likes" type="number" min="0" max="999999999" value="${post.manualLikes??post.likes?.length??0}"></div><div class="field"><label>Número de reposts</label><input name="reposts" type="number" min="0" max="999999999" value="${post.manualReposts??post.reposts?.length??0}"></div></div><button class="small-button">Guardar cambios</button></form>`);} }
    if (action === "switch") {
      const account = state.accounts.find(a => a.id === actionButton.dataset.id);
      if (account) { state.activeId = account.id; save(); closeModal(); setView("home"); notify(`Ahora eres ${account.name}.`); }
    }
    if (action === "open-chat") { selectedChat=actionButton.dataset.id; setView("messages"); }
    if (action === "pin-conversation") { const c=state.conversations.find(x=>x.id===actionButton.dataset.id); if(c){c.pinned=!c.pinned;save();renderMessages();notify(c.pinned?"Conversación fijada arriba.":"Conversación desfijada.");} }
    if (action === "delete-conversation") { const id=actionButton.dataset.id; if(confirm("¿Eliminar esta conversación y sus mensajes?")){const old=state.conversations.find(c=>c.id===id);const ids=old?.participants||[];state.conversations=(state.conversations||[]).filter(c=>c.id!==id);state.messages=state.messages.filter(m=>m.conversationId!==id && !(ids.length===2&&!m.conversationId&&((m.fromId===ids[0]&&m.toId===ids[1])||(m.fromId===ids[1]&&m.toId===ids[0]))));if(selectedChat===id)selectedChat=null;save();renderMessages();notify("Conversación eliminada.");} }
    if (action === "edit-conversation") { const c=state.conversations.find(x=>x.id===actionButton.dataset.id); if(c){const others=state.accounts.filter(a=>a.id!==state.activeId);openModal(c.type==="group"?"Editar grupo":"Editar conversación",`<form id="edit-conversation-form" data-id="${esc(c.id)}"><div class="field"><label>Nombre ${c.type==="group"?"del grupo":"personalizado (opcional)"}</label><input name="title" maxlength="50" value="${esc(c.title||"")}" placeholder="Nombre de la conversación"></div>${c.type==="group"?`<p class="small-muted">Participantes</p><div class="conversation-picks">${others.map(a=>`<label class="conversation-pick">${avatarMarkup(a,"avatar mini-avatar")}<span>${esc(a.name)} <small>@${esc(a.handle)}</small></span><input type="checkbox" name="participants" value="${esc(a.id)}" ${(c.participants||[]).includes(a.id)?"checked":""}></label>`).join("")}</div>`:""}<button class="small-button">Guardar cambios</button></form>`);} }
    if (action === "new-poll") { if(!requireAccount())return; openModal("Crear encuesta",`<form id="poll-form"><div class="field"><label>Pregunta</label><input name="question" maxlength="180" required placeholder="¿Qué debería pasar después?"></div><div class="field"><label>Opción 1</label><input name="option1" maxlength="80" required></div><div class="field"><label>Opción 2</label><input name="option2" maxlength="80" required></div><div class="field"><label>Opción 3 (opcional)</label><input name="option3" maxlength="80"></div><div class="field"><label>Opción 4 (opcional)</label><input name="option4" maxlength="80"></div><button class="small-button">Publicar encuesta</button></form>`); }
    if (action === "vote-poll") { if(!requireAccount())return; const post=state.posts.find(p=>p.id===actionButton.closest("[data-post]")?.dataset.post); if(post?.poll){post.poll.votes||={};if(Object.values(post.poll.votes).some(arr=>(arr||[]).includes(state.activeId)))return notify("Ya has votado en esta encuesta.");const k=actionButton.dataset.option;post.poll.votes[k]=[...(post.poll.votes[k]||[]),state.activeId];save();render();notify("Voto registrado.");} }
    if (action === "clear-notifications") { state.notifications=(state.notifications||[]).filter(n=>n.toId!==state.activeId);save();renderNotifications();notify("Notificaciones limpiadas."); }
    if (action === "emoji") { const tray=$("#emoji-tray"); if(tray) tray.hidden=!tray.hidden; }
    if (action === "focus-comments") actionButton.closest(".post")?.querySelector(".comment-form input")?.focus();
    if (action === "reply-comment") {
      const post=state.posts.find(p=>p.id===actionButton.dataset.post), comment=post?.comments?.find(c=>c.id===actionButton.dataset.comment);
      if(post&&comment&&requireAccount()){const text=prompt(`Responder a ${comment.authorName}:`);if(text?.trim()){comment.replies||=[];comment.replies.push({id:uid(),authorId:state.activeId,authorName:active().name,text:text.trim()});save();render();}}
    }
    if (action === "edit-comment" || action === "delete-comment") { const post=state.posts.find(p=>p.id===actionButton.dataset.post), c=post?.comments?.find(x=>x.id===actionButton.dataset.comment); if(c&&c.authorId===state.activeId){ if(action==="edit-comment"){const text=prompt("Editar comentario:",c.text);if(text!==null){c.text=text.trim();save();render();}}else if(confirm("¿Eliminar este comentario?")){post.comments=post.comments.filter(x=>x.id!==c.id);save();render();}} }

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
      post.likes ||= []; const wasLiked=post.likes.includes(state.activeId); post.likes = wasLiked ? post.likes.filter(id => id !== state.activeId) : [...post.likes, state.activeId]; if(post.manualLikes!==null&&post.manualLikes!==undefined) post.manualLikes=Math.max(0,Number(post.manualLikes)+(wasLiked?-1:1)); if(!wasLiked)addNotification(post.authorId,state.activeId,"like",post.id);
      save(); render();
    }
    if (action === "comment") {
      if (!requireAccount()) return;
      const post = state.posts.find(p => p.id === actionButton.closest("[data-post]")?.dataset.post); if (!post) return;
      const text = prompt("Escribe tu respuesta:"); if (!text?.trim()) return;
      post.comments ||= []; post.comments.push({ id:uid(), authorId:state.activeId, authorName:active().name, text:text.trim() }); addNotification(post.authorId,state.activeId,"comment",post.id);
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
    if (e.target.matches("[data-comment-form]")) { e.preventDefault(); if(!requireAccount()) return; const post=state.posts.find(p=>p.id===e.target.dataset.commentForm), text=e.target.elements.comment.value.trim(); if(post&&text){post.comments||=[];post.comments.push({id:uid(),authorId:state.activeId,authorName:active().name,text,replies:[]});addNotification(post.authorId,state.activeId,"comment",post.id);save();render();} }
    if (e.target.id === "message-form") { e.preventDefault(); const text=String(new FormData(e.target).get("message")||"").trim(), conv=state.conversations.find(c=>c.id===e.target.dataset.conversation)||null; if(text&&selectedChat){const participants=conv?.participants||[state.activeId,selectedChat.replace(/^dm:/,"").split(":").find(id=>id!==state.activeId)];const recipient=participants?.find(id=>id!==state.activeId)||null;state.messages.push({id:uid(),conversationId:selectedChat,fromId:state.activeId,toId:recipient,text,createdAt:Date.now(),read:false});save();renderMessages();} }
    if (e.target.id === "new-conversation-form") { e.preventDefault(); const fd=new FormData(e.target), people=fd.getAll("participants"), title=String(fd.get("title")||"").trim(); if(!people.length)return notify("Selecciona al menos una identidad."); const participants=[state.activeId,...people], group=people.length>1; const id=uid(); state.conversations.push({id,type:group?"group":"direct",title,participants,createdAt:Date.now(),updatedAt:Date.now(),pinned:false}); selectedChat=id; save(); closeModal(); setView("messages"); notify(group?"Grupo creado.":"Conversación creada."); }
    if (e.target.id === "edit-conversation-form") { e.preventDefault(); const c=state.conversations.find(x=>x.id===e.target.dataset.id); if(c){const fd=new FormData(e.target), title=String(fd.get("title")||"").trim();c.title=title;if(c.type==="group"){const participants=[state.activeId,...fd.getAll("participants")];c.participants=[...new Set(participants)];if(c.participants.length<3){c.type="direct";c.title="";}}c.updatedAt=Date.now();save();closeModal();renderMessages();notify("Conversación actualizada.");} }
    if (e.target.id === "poll-form") { e.preventDefault(); const fd=new FormData(e.target), options=["option1","option2","option3","option4"].map(k=>String(fd.get(k)||"").trim()).filter(Boolean); if(options.length<2)return notify("Añade al menos dos opciones.");state.posts.push({id:uid(),authorId:state.activeId,text:"",visibility:"public",createdAt:Date.now(),likes:[],comments:[],poll:{question:String(fd.get("question")||"").trim(),options,votes:{}},pinned:false});save();closeModal();setView("home");notify("Encuesta publicada."); }
    if (e.target.id === "profile-form") { e.preventDefault(); saveProfile(e.target); }
    if (e.target.id === "folder-form") { e.preventDefault(); const name=String(new FormData(e.target).get("folder")||"").trim(); if(name){state.folders=[...new Set([...(state.folders||[]),name])];save();renderIdentityManager();} }
    if (e.target.id === "subfolder-form") { e.preventDefault(); const fd=new FormData(e.target), parent=String(fd.get("parentFolder")), sub=String(fd.get("subfolder")||"").trim(); if(sub){state.folders=[...new Set([...(state.folders||[]),parent])];state.subfolders ||= {};state.subfolders[parent]=[...new Set([...(state.subfolders[parent]||[]),sub])];save();renderIdentityManager();notify("Subcarpeta creada. Mueve identidades con los selectores.");} }
    if (e.target.id === "edit-post-form") { e.preventDefault(); const fd=new FormData(e.target), post=state.posts.find(p=>p.id===e.target.dataset.postId); if(post){post.text=String(fd.get("text")||"").trim();post.createdAt=new Date(fd.get("datetime")).getTime();post.manualLikes=Math.max(0,Number(fd.get("likes")||0));post.manualReposts=Math.max(0,Number(fd.get("reposts")||0));save();closeModal();render();notify("Publicación actualizada.");} }
    if (e.target.id === "theme-form") {
      e.preventDefault(); const fd = new FormData(e.target);
      state.theme = { bg:fd.get("bg"), panel:fd.get("panel"), accent:fd.get("accent"), text:fd.get("text"), font:fd.get("font"), radius:fd.get("radius"), fontSize:fd.get("fontSize") };
      save(); renderSettings(); notify("Tema aplicado.");
    }
  });
  document.addEventListener("change", e => {
    if(e.target.form?.id==="create-account-form" && e.target.name==="folder") { const form=e.target.form, sub=form.elements.subfolder, folder=e.target.value, current=sub.value; const opts=[...(state.subfolders?.[folder]||[])];sub.innerHTML='<option value="">Sin subcarpeta</option>'+opts.map(x=>`<option value="${esc(folder+'::'+x)}">${esc(x)}</option>`).join("");if(opts.includes(current.split("::").slice(1).join("::")))sub.value=current; }
  });
  document.addEventListener("input", e => {
    if(e.target.id==="global-search"){
      const q=e.target.value.trim().toLowerCase(), results=$("#global-results"); if(!results)return;
      if(!q){renderExplore();return;}
      const accounts=state.accounts.filter(a=>a.id!==state.activeId&&(`${a.name} @${a.handle} ${a.bio||""}`).toLowerCase().includes(q));
      const posts=state.posts.filter(p=>p.visibility==="public"&&(`${p.text||""} ${(p.tags||[]).join(" ")} ${state.accounts.find(a=>a.id===p.authorId)?.handle||""}`).toLowerCase().includes(q)); const sort=$("#search-sort")?.value||"new"; posts.sort((a,b)=>sort==="old"?a.createdAt-b.createdAt:sort==="likes"?(Number(b.manualLikes??b.likes?.length??0)-Number(a.manualLikes??a.likes?.length??0)):b.createdAt-a.createdAt);
      results.innerHTML=`<h3 class="section-mini-title">Identidades (${accounts.length})</h3>${accountCards(accounts)}<h3 class="section-mini-title">Publicaciones (${posts.length})</h3>${posts.map(postCard).join("")||'<p class="small-muted">No se encontraron publicaciones.</p>'}`;
    }
    if(e.target.id==="identity-search"){
      const q=e.target.value.trim().toLocaleLowerCase("es"), rows=[...document.querySelectorAll(".identity-option")];
      rows.forEach(row=>{const id=row.dataset.accountRow, a=state.accounts.find(x=>x.id===id);const hay=[a?.name,a?.handle,a?.bio,a?.folder,a?.subfolder].join(" ").toLocaleLowerCase("es");row.hidden=!!q&&!hay.includes(q);});
      document.querySelectorAll(".identity-folder").forEach(folder=>{if(folder.querySelector(".identity-option"))folder.hidden=!!q&&![...folder.querySelectorAll(".identity-option")].some(row=>!row.hidden);});
      document.querySelectorAll(".identity-subfolder").forEach(sub=>{sub.hidden=!!q&&![...sub.querySelectorAll(".identity-option")].some(row=>!row.hidden);});
    }
  });
  document.addEventListener("change", async e => {
    if (e.target.id === "import-file" && e.target.files[0]) importData(e.target.files[0]);
    if (e.target.id==="home-filter") { homeFilter=e.target.value; renderHome(); }
    if (e.target.id==="search-sort" && $("#global-search")?.value.trim()) { $("#global-search").dispatchEvent(new Event("input",{bubbles:true})); }
    if (e.target.matches("[data-folder-account]")) { const a=state.accounts.find(x=>x.id===e.target.dataset.folderAccount); if(a){a.folder=e.target.value;a.subfolder="";state.folders=[...new Set([...(state.folders||[]),e.target.value])];save();renderIdentityManager();} }
    if (e.target.matches("[data-subfolder-account]")) { const a=state.accounts.find(x=>x.id===e.target.dataset.subfolderAccount); if(a){a.subfolder=e.target.value;state.subfolders ||= {};state.subfolders[a.folder||"Unsorted"]=[...new Set([...(state.subfolders[a.folder||"Unsorted"]||[]),e.target.value].filter(Boolean))];save();renderIdentityManager();} }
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