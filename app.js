(() => {
  "use strict";
  const KEY = "aethercrypt_crowfeed_v2";
  const $ = (s, root = document) => root.querySelector(s);
  const esc = (v = "") => String(v).replace(/[&<>"']/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[c]));
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`);
  const defaultState = () => ({ activeId: null, accounts: [], posts: [], messages: [], conversations: [], notifications: [], folderVisibility: {}, subfolders: {}, theme: { bg:"#09070c", panel:"#120d15", accent:"#bd668d", text:"#f0e8ee", font:"DM Sans", radius:17, fontSize:14 }, folders:["Unsorted"] });
  let state = load();
  let currentView = "home";
  let toastTimer;
  let selectedChat = null;
  let pendingMedia = null;
  let homeFilter = "all";
  let profileTab = "posts";
  let revealedSpoilers = new Set();
  // Media lives in IndexedDB; state keeps small idb:// references instead of large data URLs.
  const MEDIA_DB = "aethercrypt_crowfeed_media";
  const MEDIA_STORE = "assets";
  const mediaUrls = new Map();
  let mediaDbPromise;
  let mediaSaveQueue = Promise.resolve();
  function openMediaDB() {
    if (!("indexedDB" in window)) return Promise.reject(new Error("IndexedDB no está disponible en este navegador."));
    if (!mediaDbPromise) mediaDbPromise = new Promise((resolve,reject)=>{
      const req=indexedDB.open(MEDIA_DB,1);
      req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains(MEDIA_STORE))req.result.createObjectStore(MEDIA_STORE);};
      req.onsuccess=()=>resolve(req.result); req.onerror=()=>reject(req.error);
    });
    return mediaDbPromise;
  }
  async function putMedia(dataUrl) {
    const db=await openMediaDB(), id=uid(), blob=await (await fetch(dataUrl)).blob();
    await new Promise((resolve,reject)=>{const tx=db.transaction(MEDIA_STORE,"readwrite");tx.objectStore(MEDIA_STORE).put(blob,id);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);});
    const url=URL.createObjectURL(blob); mediaUrls.set(id,url); return `idb://${id}`;
  }
  async function getMediaUrl(ref) {
    if(!String(ref||"").startsWith("idb://")) return ref||"";
    const id=String(ref).slice(6); if(mediaUrls.has(id))return mediaUrls.get(id);
    const db=await openMediaDB();
    const blob=await new Promise((resolve,reject)=>{const req=db.transaction(MEDIA_STORE,"readonly").objectStore(MEDIA_STORE).get(id);req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
    if(!blob)return ""; const url=URL.createObjectURL(blob);mediaUrls.set(id,url);return url;
  }
  function mediaSrc(ref) { return String(ref||"").startsWith("idb://") ? (mediaUrls.get(String(ref).slice(6))||"") : (ref||""); }
  async function migrateMediaState(target=state) {
    const convert=async value=>{if(typeof value==="string"&&value.startsWith("data:"))return await putMedia(value);return value;};
    for(const a of target.accounts||[]){a.avatar=await convert(a.avatar);a.banner=await convert(a.banner);}
    const comments=async list=>{for(const c of list||[]){if(c.media?.data)c.media.data=await convert(c.media.data);if(c.replies)await comments(c.replies);}};
    for(const post of target.posts||[]){if(post.media?.data)post.media.data=await convert(post.media.data);await comments(post.comments);}
    for(const m of target.messages||[])if(m.media?.data)m.media.data=await convert(m.media.data);
    // Hydrate all existing references so the first render can display them immediately.
    const refs=[];for(const a of target.accounts||[])refs.push(a.avatar,a.banner);for(const post of target.posts||[]){refs.push(post.media?.data);const walk=cs=>(cs||[]).forEach(c=>{refs.push(c.media?.data);walk(c.replies);});walk(post.comments);}for(const m of target.messages||[])refs.push(m.media?.data);
    for(const ref of refs)if(String(ref||"").startsWith("idb://"))try{await getMediaUrl(ref);}catch(err){console.warn("No se pudo recuperar un archivo multimedia",err);}
  }
  function saveStateNow() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); }
    catch { notify("No se pudo guardar el índice. Exporta una copia y revisa el almacenamiento del navegador."); }
    applyTheme(); updateAccountBar();
  }

  function load() {
    try {
      const current = localStorage.getItem(KEY) || localStorage.getItem("aethercrypt_crowfeed_v1") || "{}";
      const data = JSON.parse(current);
      return { ...defaultState(), ...data, messages:data.messages || [], conversations:data.conversations || [], notifications:data.notifications || [], folderVisibility:data.folderVisibility || {}, subfolders:data.subfolders || {}, folders:data.folders || ["Unsorted"], accounts:(data.accounts||[]).map(a=>({...a, folder:a.folder||"Unsorted", subfolder:a.subfolder||"", isPrivate:!!a.isPrivate, badge:a.badge||null, followersCount:a.followersCount ?? (a.followers||[]).length, followingCount:a.followingCount ?? (a.following||[]).length})), posts:(data.posts||[]).map(p=>({...p, commentsVisible:p.commentsVisible !== false, manualLikes:p.manualLikes ?? null})) , theme:{...defaultState().theme, ...(data.theme || {})} };
    } catch { return defaultState(); }
  }
  function save() {
    // Queue media migration so rapid edits cannot overwrite one another.
    mediaSaveQueue = mediaSaveQueue.then(async()=>{try{await migrateMediaState(state);}catch(err){console.error(err);notify("No se pudo migrar un archivo multimedia a IndexedDB.");}saveStateNow();});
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
    const avatarUrl=mediaSrc(account.avatar); const style = avatarUrl ? `style="background-image:url('${esc(avatarUrl)}');"` : "";
    return `<button type="button" class="${cls} avatar-open" data-action="view-avatar" data-src="${esc(avatarUrl || "")}" data-name="${esc(account.name || "Cuenta")}" ${style}>${account.avatar ? "" : esc((account.name || "?").slice(0,1).toUpperCase())}</button>`;
  }
  function updateAccountBar() {
    const a = active();
    $("#active-name").textContent = a?.name || "Sin cuenta";
    $("#active-handle").textContent = a ? `@${a.handle}` : "@—";
    const av = $("#active-avatar");
    if (a?.avatar) { av.style.backgroundImage = `url("${mediaSrc(a.avatar)}")`; av.textContent = ""; }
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
  function isPostPublished(post) { return Number(post.createdAt||0) <= Date.now(); }
  function visiblePosts() {
    // Inicio muestra publicaciones ya publicadas de todas las identidades visibles.
    let posts = state.posts.filter(p => isPostPublished(p) && (p.visibility !== "private" || p.authorId === state.activeId) && canSeeAccount(state.accounts.find(a=>a.id===p.authorId)));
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
    return esc(text).replace(/(^|\s)#([a-zA-Z0-9_]+)/g, '$1<button type="button" class="hashtag link-token" data-action="hashtag" data-tag="$2">#$2</button>')
      .replace(/(^|\s)@([a-zA-Z0-9_]+)/g, '$1<button type="button" class="mention link-token" data-action="mention" data-handle="$2">@$2</button>');
  }
  function identitySwitcher(name="replyAs") { return `<select class="reply-as" name="${name}" aria-label="Responder como">${state.accounts.map(a=>`<option value="${esc(a.id)}" ${a.id===state.activeId?"selected":""}>Responder como ${esc(a.name)}</option>`).join("")}</select>`; }
  function canSeeAccount(account) { return !account?.isPrivate || account.id===state.activeId || !!active()?.following?.includes(account.id); }
  function openPublicProfile(id) {
    const a=state.accounts.find(x=>x.id===id); if(!a)return;
    if(!canSeeAccount(a)) return notify("Esta identidad es privada. Síguela para ver sus publicaciones.");
    const posts=state.posts.filter(p=>p.authorId===id && (p.visibility!=="private" || id===state.activeId)).sort((x,y)=>y.createdAt-x.createdAt);
    openModal(a.name, `<div class="public-profile">${a.banner?`<img class="public-profile-banner" src="${esc(mediaSrc(a.banner))}">`:""}<div class="public-profile-head">${avatarMarkup(a,"avatar profile-avatar")}<div><h3>${esc(a.name)}</h3><span>@${esc(a.handle)}</span></div></div><p>${esc(a.bio||"Sin biografía")}</p><p class="small-muted">${Number(a.followersCount||0)} seguidores · ${Number(a.followingCount||0)} siguiendo ${a.isPrivate?"· Cuenta privada":"· Cuenta pública"}</p><div class="public-profile-posts">${posts.map(postCard).join("")||"<p class=small-muted>Sin publicaciones visibles.</p>"}</div></div>`);
  }
  function renderRightbar() {
    const counts={}; state.posts.filter(p=>isPostPublished(p)&&(p.visibility!=="private" || p.authorId===state.activeId)).forEach(p=>{const text=p.text||""; for(const m of text.matchAll(/#([a-zA-Z0-9_]+)/g)){const tag=m[1].toLowerCase();counts[tag]=(counts[tag]||0)+1;}});
    const trends=Object.entries(counts).sort((a,b)=>b[1]-a[1]).slice(0,6);
    const suggestions=state.accounts.filter(a=>a.id!==state.activeId && !(active()?.following||[]).includes(a.id)).slice(0,5);
    const box=document.querySelector(".rightbar"); if(!box)return;
    let dynamic=box.querySelector("#dynamic-rightbar"); if(!dynamic){dynamic=document.createElement("div");dynamic.id="dynamic-rightbar";box.insertBefore(dynamic,box.querySelector("footer"));}
    dynamic.innerHTML=`<section class="right-card"><h3>✦ Trending in The Aethercrypt</h3>${trends.map(([tag,n])=>`<button class="trend-item" data-action="hashtag" data-tag="${esc(tag)}"><b>#${esc(tag)}</b><small>${n} ${n===1?"mención":"menciones"}</small></button>`).join("")||'<p class="small-muted">Las etiquetas populares aparecerán aquí.</p>'}</section><section class="right-card who-follow-card"><h3>☾ Quién seguir</h3><div class="suggestions-scroll">${suggestions.map(a=>`<div class="suggestion-row"><button class="suggestion-profile" data-action="open-profile" data-id="${esc(a.id)}"><img class="suggestion-avatar" src="${esc(mediaSrc(a.avatar)||"")}" alt="" loading="lazy" onerror="this.hidden=true"><span class="suggestion-fallback">${esc((a.name||"?").slice(0,1).toUpperCase())}</span></button><button class="suggestion-copy" data-action="open-profile" data-id="${esc(a.id)}"><b>${esc(a.name)}</b><small>@${esc(a.handle)}</small></button><button data-action="follow" data-id="${esc(a.id)}">＋</button></div>`).join("")||'<p class="small-muted">Ya conoces a todo el mundo.</p>'}</div></section>`;
  }
  function commentMarkup(post, c) {
    const author = state.accounts.find(a => a.id === c.authorId) || {name:c.authorName||"Cuenta",handle:"unknown",avatar:""};
    return `<div class="comment">${avatarMarkup(author,"avatar comment-avatar")}<div class="comment-body"><div class="post-meta"><button class="identity-link" data-action="open-profile" data-id="${esc(author.id||c.authorId)}"><strong>${esc(c.authorName || author.name)}</strong></button><button class="identity-link" data-action="open-profile" data-id="${esc(author.id||c.authorId)}"><span>@${esc(author.handle)}</span></button></div><div class="comment-text">${formatPostText(c.text)}</div><button class="text-action" data-action="reply-comment" data-post="${esc(post.id)}" data-comment="${esc(c.id)}">Responder</button>${state.accounts.some(a=>a.id===c.authorId)?`<details class="comment-menu"><summary>···</summary><div class="post-menu-pop"><button data-action="edit-comment" data-post="${esc(post.id)}" data-comment="${esc(c.id)}">Editar</button><button data-action="delete-comment" data-post="${esc(post.id)}" data-comment="${esc(c.id)}">Eliminar</button></div></details>`:""}${(c.replies || []).map(r => {const ra=state.accounts.find(a=>a.id===r.authorId)||{name:r.authorName||"Cuenta",handle:"unknown",avatar:""};return `<div class="comment-reply">${avatarMarkup(ra,"avatar reply-avatar")}<div><b>${esc(r.authorName||ra.name)}</b> <span>@${esc(ra.handle)}</span><div>${formatPostText(r.text)}</div></div></div>`;}).join("")}</div></div>`;
  }
  function postCard(post) {
    const author = state.accounts.find(a => a.id === post.authorId) || {id:"",name:"Identidad desconocida",handle:"cuenta_no_disponible",avatar:""};
    const liked = (post.likes || []).includes(state.activeId), isOwn = state.accounts.some(a=>a.id===post.authorId), bookmarked=(active()?.savedPosts||[]).includes(post.id);
    const media = post.media ? (post.media.type.startsWith("video/") ? `<video class="post-media" controls src="${esc(mediaSrc(post.media.data))}"></video>` : `<img class="post-media" src="${esc(mediaSrc(post.media.data))}" alt="Archivo adjunto">`) : "";
    const likesCount = post.manualLikes === null || post.manualLikes === undefined ? (post.likes?.length || 0) : Number(post.manualLikes);
    return `<article class="post ${post.pinned ? "pinned-post" : ""}" data-post="${esc(post.id)}">
      ${avatarMarkup(author)}<div class="post-main">
        ${post.pinned ? '<div class="pinned-label">⌁ PUBLICACIÓN FIJADA</div>' : ""}${post.repostedBy?.length ? `<div class="repost-note">⟳ Compartida por ${post.repostedBy.map(id=>esc(state.accounts.find(a=>a.id===id)?.name||"una identidad")).join(", ")}</div>` : ""}
        <div class="post-meta"><button class="identity-link" data-action="open-profile" data-id="${esc(author.id)}"><strong>${esc(author.name)}</strong></button><button class="identity-link" data-action="open-profile" data-id="${esc(author.id)}"><span>@${esc(author.handle)}</span></button>${author.badge?`<span class="role-badge" style="--badge-color:${esc(author.badge.color||"#bd668d")}">${esc(author.badge.text)}</span>`:""}<span>· ${new Date(post.createdAt).toLocaleString("es-ES", { dateStyle:"medium", timeStyle:"short" })}</span>${post.era?`<span class="era-pill">⏳ ${esc(post.era)}</span>`:""}</div>
        ${post.cw?`<div class="spoiler-shield ${revealedSpoilers.has(post.id)?"revealed":""}">${revealedSpoilers.has(post.id)?`<div class="post-text">${formatPostText(post.text)}</div>${media}`:`<button data-action="reveal-spoiler" data-id="${esc(post.id)}">⚠ ${esc(post.cwLabel||"CW / Spoiler")} · Mostrar contenido</button>`}</div>`:`<div class="post-text">${formatPostText(post.text)}</div>${media}`}
        ${post.quotePostId?(()=>{const q=state.posts.find(x=>x.id===post.quotePostId);const qa=q&&state.accounts.find(x=>x.id===q.authorId);return q?`<div class="quoted-post"><small>⤷ Publicación citada</small><button class="identity-link quoted-author" data-action="open-profile" data-id="${esc(qa?.id||"")}"><b>${esc(qa?.name||"Identidad")}</b> <span>@${esc(qa?.handle||"cuenta")}</span></button><button class="quoted-content" data-action="open-quoted-post" data-id="${esc(q.id)}"><p>${esc((q.text||"Publicación multimedia").slice(0,240))}</p>${q.media?.type?.startsWith("image/")?`<img src="${esc(mediaSrc(q.media.data))}">`:""}</button></div>`:`<div class="quoted-post quoted-deleted"><small>⤷ Publicación citada</small><p>Esta publicación ha sido eliminada.</p></div>`})():""}
        ${post.poll?`<div class="poll-box"><div class="poll-heading"><b>${esc(post.poll.question)}</b>${identitySwitcher("pollReplyAs")}</div>${post.poll.options.map((opt,i)=>{const votes=post.poll.votes||{},total=Object.values(votes).reduce((n,arr)=>n+(arr||[]).length,0),mine=Object.keys(votes).find(k=>(votes[k]||[]).includes(state.activeId));return `<button class="poll-option ${mine===String(i)?"voted":""}" data-action="vote-poll" data-option="${i}"><span>${esc(opt)}</span><i style="width:${total?((votes[i]||[]).length/total*100):0}%"></i><small>${total?Math.round((votes[i]||[]).length/total*100):0}% · ${(votes[i]||[]).length}</small></button>`;}).join("")}<small class="poll-total">${Object.values(post.poll.votes||{}).reduce((n,arr)=>n+(arr||[]).length,0)} votos</small></div>`:""}
        ${(post.tags || []).length ? `<div class="tag-row">${post.tags.map(t=>`<span>#${esc(t)}</span>`).join("")}</div>` : ""}
        <span class="post-visibility">${post.visibility === "private" ? "◉ Solo esta cuenta" : "✧ Público en este simulador"}</span>
        <div class="post-actions"><button data-action="like" class="${liked ? "liked" : ""}">♡ ${likesCount}</button><button data-action="repost">⟳ ${post.manualReposts??(post.reposts?.length||0)} Repost</button><button data-action="quote-post" ${post.visibility==="private"||author.isPrivate?"disabled title=\"No se pueden citar publicaciones privadas\"":""}>❞ Citar</button><button data-action="bookmark" class="${bookmarked?"liked":""}">${bookmarked?"◆ Guardado":"◇ Guardar"}</button><button data-action="toggle-comments">${post.commentsVisible === false ? "Mostrar comentarios" : `◌ ${post.comments?.length || 0} Comentarios`}</button><details class="post-menu"><summary aria-label="Más opciones">···</summary><div class="post-menu-pop">${isOwn?`<button data-action="pin">${post.pinned ? "Desfijar" : "Fijar"}</button><button data-action="edit-post">Editar publicación</button><button data-action="delete">Eliminar publicación</button>`:""}<button data-action="capture-post" data-id="${esc(post.id)}">Capturar publicación PNG</button></div></details></div>
        ${post.commentsVisible === false ? '<div class="comments-hidden">Los comentarios están ocultos. <button data-action="toggle-comments">Mostrar</button></div>' : `<div class="comments">${(post.comments || []).map(c => commentMarkup(post,c)).join("")}<form class="comment-form" data-comment-form="${esc(post.id)}">${identitySwitcher("replyAs")}<input name="comment" maxlength="400" placeholder="Escribe una respuesta…" required><button class="small-button">Responder</button></form></div>`}
      </div></article>`;
  }
  function renderHome() {
    const posts = visiblePosts().sort((a,b) => b.createdAt - a.createdAt);
    $("#view-root").innerHTML = `${header("Inicio", "Todas las voces públicas de tu universo, sin limitarse a la cuenta activa.")}<div class="feed-toolbar"><label>Mostrar <select id="home-filter"><option value="all" ${homeFilter==="all"?"selected":""}>Todas las publicaciones</option><option value="following" ${homeFilter==="following"?"selected":""}>Solo seguidos</option><option value="media" ${homeFilter==="media"?"selected":""}>Con imágenes o vídeos</option></select></label><span class="small-muted">${visiblePosts().length} publicaciones</span></div>${active() ? `
      <form class="composer" id="quick-post">
        ${avatarMarkup(active())}
        <div class="composer-body">${identitySwitcher()}<textarea name="text" maxlength="1500" placeholder="¿Qué está pensando tu personaje? Usa #etiquetas y emojis ✦">${esc(active().draft||"")}</textarea><div id="media-preview" class="media-preview"></div>
          <div class="composer-bottom"><div class="composer-tools"><label class="tool-label" title="Adjuntar imagen o vídeo">▧<input id="post-media" type="file" accept="image/*,video/mp4,video/webm" hidden></label><button type="button" class="tool-button" data-action="emoji">☺ Emoji</button><button type="button" class="tool-button" data-action="new-poll">▤ Encuesta</button><label class="cw-toggle"><input type="checkbox" name="cw"> CW / Spoiler</label><input class="cw-label-input" name="cwLabel" placeholder="Motivo del aviso (opcional)" hidden><label class="scheduled-field">Fecha <input type="datetime-local" name="postDate"></label><input class="era-input" name="era" maxlength="40" placeholder="Era / año ficticio (opcional)"><select name="visibility" aria-label="Visibilidad"><option value="public">Público</option><option value="private">Privado · solo esta cuenta</option></select></div><div class="composer-submit-actions"><button type="button" class="tool-button" data-action="save-draft">Guardar borrador</button><button class="small-button">Publicar</button></div></div><div class="emoji-tray" id="emoji-tray" hidden><button type="button" data-emoji="✨">✨</button><button type="button" data-emoji="🖤">🖤</button><button type="button" data-emoji="🌙">🌙</button><button type="button" data-emoji="🕯️">🕯️</button><button type="button" data-emoji="🦇">🦇</button><button type="button" data-emoji="🥀">🥀</button><button type="button" data-emoji="💀">💀</button><button type="button" data-emoji="⭐">⭐</button><button type="button" data-emoji="🔮">🔮</button></div>
        </div>
      </form>` : `<div class="empty-state"><div class="big-symbol">✧</div><h2>Tu historia empieza aquí</h2><p>Crea tu primera identidad para comenzar.</p><button class="small-button" data-action="new-account">Crear cuenta</button></div>`}
      <div id="feed">${posts.length ? posts.map(postCard).join("") : `<div class="empty-state"><div class="big-symbol">☾</div><h2>El feed está en silencio</h2><p>Cuando publiques algo, aparecerá aquí.</p></div>`}</div>`;
  }
  function renderProfile() {
    if (!requireAccount()) return;
    const a=active(), ownPosts=state.posts.filter(p=>p.authorId===a.id).sort((x,y)=>y.createdAt-x.createdAt);
    const reposts=state.posts.filter(p=>(p.reposts||[]).includes(a.id)).sort((x,y)=>y.createdAt-x.createdAt);
    const banner=a.banner?`style="background-image:url('${esc(mediaSrc(a.banner))}')"`:`style="background-color:${esc(a.color||"#42243b")}"`;
    const followers=a.followersCount ?? (a.followers||[]).length, following=a.followingCount ?? (a.following||[]).length;
    const tab=profileTab;
    const shown=tab==="reposts"?reposts:ownPosts;
    $("#view-root").innerHTML=`${header("Mi perfil","La identidad que estás utilizando ahora.")}<div class="profile-banner" ${banner}></div><section class="profile-info"><div class="profile-top">${avatarMarkup(a,"avatar profile-avatar")}<button class="secondary-button" data-action="edit-profile">Editar perfil</button></div><h2>${esc(a.name)} ${a.badge?`<span class="role-badge" style="--badge-color:${esc(a.badge.color||"#bd668d")}">${esc(a.badge.text)}</span>`:""}</h2><div class="handle">@${esc(a.handle)} · ${a.isPrivate?"Cuenta privada":"Cuenta pública"}</div><p class="bio">${esc(a.bio||"Este personaje todavía no ha escrito su biografía.")}</p><div class="profile-stats"><span><b>${ownPosts.length}</b> publicaciones</span><span><b>${following}</b> siguiendo</span><span><b>${followers}</b> seguidores</span></div></section><div class="profile-tabs"><button data-action="profile-tab" data-tab="posts" class="${tab==="posts"?"active":""}">Publicaciones</button><button data-action="profile-tab" data-tab="reposts" class="${tab==="reposts"?"active":""}">Reposts (${reposts.length})</button></div>${shown.length?shown.map(postCard).join(""):`<div class="empty-state"><h2>${tab==="reposts"?"Aún no hay reposts":"Una página en blanco"}</h2><p>${tab==="reposts"?"Las publicaciones que compartas aparecerán aquí.":"Las publicaciones de esta identidad aparecerán aquí."}</p></div>`}`;
  }
  function renderExplore() {
    const accounts=state.accounts.filter(a=>a.id!==state.activeId);
    const allPosts=state.posts.filter(p=>isPostPublished(p)&&p.visibility==="public" && canSeeAccount(state.accounts.find(a=>a.id===p.authorId)));
    $("#view-root").innerHTML=`${header("Explorar","Busca identidades, publicaciones, hashtags y menciones.")}<div class="explore-wrap"><input id="global-search" class="search-box" placeholder="Buscar cuentas, publicaciones, #hashtags o @usuarios…"><div class="search-controls"><label>Vista <select id="explore-mode"><option value="search">Búsqueda</option><option value="timeline">Timeline por era/año</option></select></label><label>Ordenar publicaciones <select id="search-sort"><option value="new">Más recientes</option><option value="old">Más antiguas</option><option value="likes">Más populares</option></select></label></div><div id="global-results"><h3 class="section-mini-title">Identidades</h3>${accountCards(accounts)}<h3 class="section-mini-title">Publicaciones recientes</h3>${allPosts.sort((a,b)=>b.createdAt-a.createdAt).slice(0,8).map(postCard).join("")}</div><p class="small-muted">Explorar solo busca dentro de las identidades y publicaciones guardadas en este navegador.</p></div>`;
  }
  function accountCards(accounts) {
    return accounts.map(a=>{const following=active()?.following?.includes(a.id);return `<div class="post account-result">${avatarMarkup(a)}<div class="post-main"><div class="post-meta"><strong>${esc(a.name)}</strong><span>@${esc(a.handle)}</span></div><p class="small-muted">${a.isPrivate?"🔒 Cuenta privada · ":""}${esc(a.bio||"Sin biografía")}</p></div><div class="account-card-actions"><button class="secondary-button" data-action="follow" data-id="${esc(a.id)}">${following?"Siguiendo":"Seguir"}</button><button class="text-action" data-action="mute" data-id="${esc(a.id)}">${active()?.muted?.includes(a.id)?"Mostrar":"Silenciar"}</button></div></div>`;}).join("")||`<div class="empty-state"><h2>Aún no hay otras identidades</h2><p>Crea varias cuentas para poblar tu universo.</p></div>`;
  }
  function renderSettings() {
    const t=state.theme;
    $("#view-root").innerHTML=`${header("Personalización","Ajusta la apariencia y gestiona tus datos locales.")}<div class="settings-wrap"><section class="settings-section"><h3>Apariencia del sistema</h3><p>Estos ajustes afectan a toda la aplicación. La personalización de cada personaje está en Mi perfil → Editar perfil.</p><form id="theme-form"><div class="form-row"><div class="field"><label>Fondo</label><input name="bg" type="color" value="${esc(t.bg)}"></div><div class="field"><label>Paneles</label><input name="panel" type="color" value="${esc(t.panel)}"></div></div><div class="form-row"><div class="field"><label>Color de acento</label><input name="accent" type="color" value="${esc(t.accent)}"></div><div class="field"><label>Color del texto</label><input name="text" type="color" value="${esc(t.text)}"></div></div><div class="form-row"><div class="field"><label>Tipografía</label><select name="font">${["DM Sans","Georgia","Arial","Trebuchet MS","Courier New","Verdana","Times New Roman"].map(f=>`<option ${t.font===f?"selected":""}>${f}</option>`).join("")}</select></div><div class="field"><label>Redondez de tarjetas</label><input name="radius" type="range" min="8" max="28" value="${esc(t.radius||17)}"></div></div><div class="field"><label>Tamaño de letra: ${Number(t.fontSize||14)} px</label><input name="fontSize" type="range" min="11" max="20" value="${Number(t.fontSize||14)}"></div><button class="small-button">Aplicar apariencia</button> <button type="button" class="secondary-button" data-action="reset-theme">Restaurar</button></form></section><section class="settings-section"><h3>Datos y privacidad</h3><p>Tus datos se guardan únicamente en este navegador. Exporta una copia antes de borrar o cambiar de dispositivo.</p><button class="secondary-button" data-action="export">Exportar copia</button> <label class="secondary-button" style="display:inline-block;cursor:pointer">Importar copia<input id="import-file" type="file" accept="application/json" hidden></label><button class="danger-button" data-action="clear-all">Borrar todos los datos</button></section></div>`;
  }
  function getSubfolderPaths(folder, parent="", depth=0) {
    if(depth>12)return [];
    const key=folder+(parent?"::"+parent:"");
    return (state.subfolders?.[key]||[]).flatMap(name=>{const path=parent?parent+"::"+name:name;return [{path,label:"　".repeat(depth)+name},...getSubfolderPaths(folder,path,depth+1)];});
  }
  function renderIdentityManager() {
    const folders=[...new Set([...(state.folders||[]).filter(f=>f!=="Unsorted"),...state.accounts.map(a=>a.folder||"Unsorted")])].filter(f=>f!=="Unsorted"||state.accounts.some(a=>(a.folder||"Unsorted")==="Unsorted"));
    const folderHtml=folders.map(f=>{
      const folderAccounts=state.accounts.filter(a=>(a.folder||"Unsorted")===f);
      const expanded=state.folderVisibility?.[f]!==false;
      const allPaths=getSubfolderPaths(f);
      const placementOptions=`<option value="">Sin subcarpeta</option>${allPaths.map(x=>`<option value="${esc(x.path)}">${esc(x.label)}</option>`).join("")}`;
      const row=(a)=>`<div class="account-option identity-option" data-account-row="${esc(a.id)}">${avatarMarkup(a)}<span class="identity-label"><b>${esc(a.name)}</b><small>@${esc(a.handle)} ${a.isPrivate?"· Privada":""}</small></span><select data-folder-account="${esc(a.id)}" aria-label="Mover de carpeta">${folders.map(x=>`<option value="${esc(x)}" ${x===(a.folder||"Unsorted")?"selected":""}>${esc(x)}</option>`).join("")}</select><select data-subfolder-account="${esc(a.id)}" aria-label="Mover a subcarpeta">${placementOptions.replace(`value="${esc(a.subfolder||"")}"`,`value="${esc(a.subfolder||"")}" selected`)}</select><button class="secondary-button" data-action="switch" data-id="${esc(a.id)}">Usar</button></div>`;
      const renderBranch=(parentPath="",depth=0)=>{
        if(depth>12)return "";
        const key=f+(parentPath?"::"+parentPath:"");
        const children=state.subfolders?.[key]||[];
        return children.map(name=>{
          const path=parentPath?parentPath+"::"+name:name, k=f+"::"+path, isOpen=state.folderVisibility?.[k]!==false;
          const accounts=folderAccounts.filter(a=>a.subfolder===path);
          const descendants=renderBranch(path,depth+1);
          return `<section class="identity-subfolder" style="--tree-depth:${depth}"><div class="folder-heading"><h4>▱ ${esc(name)} <small>(${accounts.length})</small></h4><div class="folder-actions"><button class="text-action" data-action="toggle-subfolder" data-key="${esc(k)}">${isOpen?"Ocultar":"Mostrar"}</button><button class="text-action danger-text" data-action="delete-subfolder" data-folder="${esc(f)}" data-path="${esc(path)}" title="Eliminar subcarpeta">×</button></div></div><div ${isOpen?"":"hidden"}>${accounts.map(row).join("")}${descendants}</div></section>`;
        }).join("");
      };
      const rootAccounts=folderAccounts.filter(a=>!a.subfolder);
      return `<section class="identity-folder"><div class="folder-heading"><h3>▰ ${esc(f)} <small>(${folderAccounts.length})</small></h3><div class="folder-actions"><button class="text-action" data-action="toggle-folder" data-folder="${esc(f)}">${expanded?"Ocultar personajes":"Mostrar personajes"}</button>${f!=="Unsorted"?`<button class="text-action danger-text" data-action="delete-folder" data-folder="${esc(f)}" title="Eliminar carpeta">×</button>`:""}</div></div><div class="folder-content" ${expanded?"":"hidden"}>${rootAccounts.map(row).join("")}${renderBranch()||(!folderAccounts.length?'<p class="small-muted">Carpeta vacía.</p>':"")}</div></section>`;
    }).join("");
    const parentOptions=folders.flatMap(f=>[{value:f,label:f},...getSubfolderPaths(f).map(x=>({value:f+"::"+x.path,label:f+" / "+x.label}))]);
    openModal("Tus identidades",`<div class="identity-tools"><input id="identity-search" class="search-box" autocomplete="off" placeholder="Buscar por nombre, @usuario, biografía o carpeta…"><button class="small-button identity-create-top" data-action="new-account">＋ Crear nueva identidad</button><form id="folder-form" class="folder-form"><input name="folder" maxlength="30" placeholder="Nombre de nueva carpeta" required><button class="small-button">＋ Carpeta</button></form><form id="subfolder-form" class="folder-form"><select name="parentFolder" required>${parentOptions.map(x=>`<option value="${esc(x.value)}">${esc(x.label)}</option>`).join("")}</select><input name="subfolder" maxlength="30" placeholder="Nombre de subcarpeta" required><button class="secondary-button">＋ Subcarpeta</button></form><small class="small-muted">Puedes crear subcarpetas dentro de otras subcarpetas.</small></div><div id="identity-list">${folderHtml}</div>`);
  }
  function openEditProfile() {
    const a=active(); if(!a)return;
    openModal("Editar perfil",`<form id="profile-form"><div class="field"><label>Nombre visible</label><input name="name" maxlength="40" required value="${esc(a.name)}"></div><div class="field"><label>Nombre de usuario (sin @)</label><input name="handle" maxlength="24" pattern="[A-Za-z0-9_]+" required value="${esc(a.handle)}"></div><div class="field"><label>Biografía</label><textarea name="bio">${esc(a.bio||"")}</textarea></div><div class="form-row"><div class="field"><label>Avatar desde tu dispositivo</label><input name="avatarFile" type="file" accept="image/*"></div><div class="field"><label>Banner desde tu dispositivo</label><input name="bannerFile" type="file" accept="image/*"></div></div><div class="field"><label>O URL de avatar</label><input name="avatarUrl" type="url" placeholder="https://…" value="${esc(a.avatar?.startsWith("data:")?"":a.avatar||"")}"></div><div class="field"><label>O URL de banner</label><input name="bannerUrl" type="url" placeholder="https://…" value="${esc(a.banner?.startsWith("data:")?"":a.banner||"")}"></div><div class="field"><label>Color del perfil</label><input name="color" type="color" value="${esc(a.color||"#42243b")}"></div><div class="field"><label>Insignia personalizada</label><input name="badgeText" maxlength="32" value="${esc(a.badge?.text||"")}" placeholder="✦ Royal Court"><input name="badgeColor" type="color" value="${esc(a.badge?.color||"#bd668d")}"></div><label class="privacy-toggle"><input type="checkbox" name="isPrivate" ${a.isPrivate?"checked":""}> Cuenta privada</label><div class="form-row"><div class="field"><label>Carpeta</label><select name="folder">${(state.folders||["Unsorted"]).map(f=>`<option value="${esc(f)}" ${a.folder===f?"selected":""}>${esc(f)}</option>`).join("")}</select></div><div class="field"><label>Subcarpeta</label><select name="subfolder"><option value="">Sin subcarpeta</option>${getSubfolderPaths(a.folder||"Unsorted").map(x=>`<option value="${esc(x.path)}" ${a.subfolder===x.path?"selected":""}>${esc(x.label)}</option>`).join("")}</select></div></div><div class="form-row"><div class="field"><label>Número de seguidores (manual)</label><input name="followersCount" type="number" min="0" max="999999999" value="${Number(a.followersCount??a.followers?.length??0)}"></div><div class="field"><label>Número de seguidos (manual)</label><input name="followingCount" type="number" min="0" max="999999999" value="${Number(a.followingCount??a.following?.length??0)}"></div></div><button class="small-button">Guardar perfil</button><button type="button" class="danger-button" data-action="delete-account">Eliminar identidad</button></form>`);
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
    const unreadFor=c=>state.messages.filter(m=>(m.conversationId===c.id||(!m.conversationId&&c.type!=="group"&&((m.fromId===me&&m.toId===c.participants.find(x=>x!==me))||(m.toId===me&&m.fromId===c.participants.find(x=>x!==me)))))&&m.toId===me&&m.fromId!==me&&!m.read).length;
    save();
    const otherAvatar=members[0]||{name:isGroup?"Grupo":"?",avatar:""};
    const chatRows=conversations.map(c=>{const people=(c.participants||[]).filter(id=>id!==me).map(id=>state.accounts.find(a=>a.id===id)).filter(Boolean);const label=c.title||people.map(a=>a.name).join(", ")||"Conversación";const avatar=c.type==="group"?`<span class="chat-contact-icon">♧</span>`:avatarMarkup(people[0]||{name:"?",avatar:""},"avatar chat-list-avatar");return `<div class="chat-contact-row"><button class="chat-contact ${chosen?.id===c.id?"selected":""}" data-action="open-chat" data-id="${esc(c.id)}">${avatar}<span class="chat-contact-copy"><b>${esc(label)}</b><small>${c.type==="group"?`${people.length+1} participantes`:people[0]?`@${esc(people[0].handle)}`:"Mensaje directo"}</small></span>${c.pinned?'<span class="chat-pin">⌁</span>':""}${unreadFor(c)?`<i class="unread-dot">${unreadFor(c)}</i>`:""}</button></div>`;}).join("");
    const menu=chosen?`<details class="chat-menu"><summary aria-label="Opciones de conversación">···</summary><div class="post-menu-pop"><button data-action="edit-conversation" data-id="${esc(chosen.id)}">Editar ${isGroup?"grupo":"conversación"}</button><button data-action="pin-conversation" data-id="${esc(chosen.id)}">${chosen.pinned?"Desfijar":"Fijar arriba"}</button><button class="danger-text" data-action="delete-conversation" data-id="${esc(chosen.id)}">Eliminar conversación</button></div></details>`:"";
    const heading=chosen?`<div class="chat-heading">${isGroup?'<span class="chat-contact-icon chat-heading-icon">♧</span>':avatarMarkup(otherAvatar,"avatar chat-heading-avatar")}<div class="chat-heading-copy"><b>${esc(title)}</b><small>${isGroup?`${members.length+1} participantes`:"Conversación privada"}</small></div>${menu}</div>`:"";
    const messageMarkup=convo.map(m=>{const sender=state.accounts.find(a=>a.id===m.fromId);return `<div class="chat-bubble ${m.fromId===me?"mine":""}">${m.fromId!==me?`<b>${esc(sender?.name||"Identidad")}</b><br>`:""}${m.text?`<div>${esc(m.text)}</div>`:""}${m.media?`<img class="chat-image" src="${esc(mediaSrc(m.media.data))}" alt="Imagen enviada">`:""}<small>${new Date(m.createdAt).toLocaleTimeString("es-ES",{hour:"2-digit",minute:"2-digit"})}</small>${state.accounts.some(a=>a.id===m.fromId)?`<details class="message-menu"><summary>···</summary><div class="post-menu-pop"><button data-action="edit-message" data-id="${esc(m.id)}">Editar</button><button data-action="delete-message" data-id="${esc(m.id)}">Eliminar</button></div></details>`:""}</div>`;}).join("");
    $("#view-root").innerHTML=`${header("Mensajes","Tus conversaciones privadas y grupales.")}<div class="messages-layout"><aside class="chat-list"><div class="chat-list-head"><h3>Conversaciones</h3><button class="small-button" data-action="new-conversation">＋ Iniciar conversación</button></div><div class="chat-list-items">${chatRows||`<p class="small-muted">Todavía no tienes conversaciones.</p>`}</div></aside><section class="chat-panel">${chosen?`${heading}<div class="chat-messages" id="chat-messages">${messageMarkup||`<div class="empty-state"><h2>Una conversación nueva</h2><p>Envía el primer mensaje.</p></div>`}</div><form id="message-form" class="message-form" data-conversation="${esc(chosen.id)}">${identitySwitcher("replyAs")}<label class="chat-attach" title="Adjuntar imagen">▧<input name="messageImage" type="file" accept="image/*" hidden></label><input name="message" maxlength="1000" placeholder="Escribe un mensaje o adjunta una imagen…"><button class="small-button">Enviar</button></form>`:`<div class="empty-state"><h2>Tu bandeja</h2><p>Selecciona una conversación o inicia una nueva desde el botón superior.</p></div>`}</section></div>`;
    const box=$("#chat-messages"); if(box) box.scrollTop=box.scrollHeight;
  }
  function openNewConversation() {
    const options=state.accounts.filter(a=>a.id!==state.activeId);
    if(!options.length){notify("Crea otra identidad antes de iniciar una conversación.");return;}
    openModal("Nueva conversación",`<form id="new-conversation-form"><div class="field"><label>Nombre del grupo (opcional)</label><input name="title" maxlength="50" placeholder="Ej. La biblioteca nocturna"></div><p class="small-muted">Selecciona una identidad para un mensaje privado o varias para crear un grupo.</p><div class="conversation-picks">${options.map(a=>`<label class="conversation-pick">${avatarMarkup(a,"avatar mini-avatar")}<span>${esc(a.name)} <small>@${esc(a.handle)}</small></span><input type="checkbox" name="participants" value="${esc(a.id)}"></label>`).join("")}</div><button class="small-button">Crear conversación</button></form>`);
  }
  function render() {
    applyTheme(); updateAccountBar(); renderRightbar();
    if (currentView === "home") renderHome();
    if (currentView === "profile") renderProfile();
    if (currentView === "saved") renderSaved();
    if (currentView === "notifications") renderNotifications();
    if (currentView === "explore") renderExplore();
    if (currentView === "settings") renderSettings();
    if (currentView === "messages") renderMessages();
    document.querySelectorAll(".nav-item").forEach(b => b.classList.toggle("active", b.dataset.view === currentView));
    const nb = $('[data-view="notifications"]'); if(nb){const unread=(state.notifications||[]).filter(n=>n.toId===state.activeId&&!n.read).length;nb.innerHTML=`<span>♧</span> Notificaciones ${unread?`<i class="unread-dot">${unread}</i>`:""}`;}
    const mb = $('[data-view="messages"]'); if (mb) mb.innerHTML = `<span>✉</span> Mensajes ${state.messages.filter(m=>m.toId===state.activeId&&m.fromId!==state.activeId&&!m.read).length ? `<i class="unread-dot">${state.messages.filter(m=>m.toId===state.activeId&&m.fromId!==state.activeId&&!m.read).length}</i>` : ""}`;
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
        <div class="field"><label>Biografía (opcional, sin límite de caracteres)</label><textarea name="bio" placeholder="Una pequeña descripción…"></textarea></div><label class="privacy-toggle"><input type="checkbox" name="isPrivate"> Cuenta privada · solo seguidores aprobados/identidades seguidas podrán verla</label><div class="field"><label>Insignia personalizada (opcional)</label><input name="badgeText" maxlength="32" placeholder="✦ Royal Court / ☾ Verified"><input name="badgeColor" type="color" value="#bd668d" aria-label="Color de insignia"></div>
        <div class="form-row"><div class="field"><label>Foto de perfil</label><input name="avatarFile" type="file" accept="image/*"></div><div class="field"><label>Banner</label><input name="bannerFile" type="file" accept="image/*"></div></div>
        <div class="form-row"><div class="field"><label>Seguidores (contador inicial)</label><input name="followersCount" type="number" min="0" max="999999999" value="0"></div><div class="field"><label>Seguidos (contador inicial)</label><input name="followingCount" type="number" min="0" max="999999999" value="0"></div></div>
        <section class="identity-placement"><h3>Organización</h3><div class="field"><label>Carpeta</label><select name="folder">${[...new Set(["Unsorted",...(state.folders||[]).filter(f=>f!=="Unsorted")])].map(f=>`<option value="${esc(f)}">${esc(f)}</option>`).join("")}</select></div><div class="field"><label>Subcarpeta (opcional)</label><select name="subfolder"><option value="">Sin subcarpeta</option>${getSubfolderPaths("Unsorted").map(x=>`<option value="${esc(x.path)}">${esc(x.label)}</option>`).join("")}</select><small class="small-muted">Elige primero la carpeta y, si quieres, una de sus subcarpetas.</small></div></section>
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
      const a = { id:uid(), name, handle, bio:String(fd.get("bio") || ""), isPrivate:fd.get("isPrivate")==="on", badge:fd.get("badgeText")?.trim()?{text:String(fd.get("badgeText")).trim(),color:String(fd.get("badgeColor")||"#bd668d")}:null, avatar:avatar?.data||"", banner:banner?.data||"", color:"#42243b", followers:[], following:[], followersCount:Math.max(0,Number(fd.get("followersCount")||0)), followingCount:Math.max(0,Number(fd.get("followingCount")||0)), folder:selectedFolder, subfolder:placement, createdAt:Date.now() };
      state.accounts.push(a); state.activeId = a.id; save(); closeModal(); setView("home"); notify("Nueva identidad creada.");
    } catch(err) { notify(err.message||"No se pudieron cargar las imágenes."); }
  }
  function createPost(form) {
    const fd = new FormData(form), text = String(fd.get("text") || "").trim();
    if (!text && !pendingMedia) return notify("Escribe algo o adjunta un archivo.");
    const tags = [...text.matchAll(/#([a-zA-Z0-9_]+)/g)].map(m=>m[1]);
    const authorId=String(fd.get("replyAs")||state.activeId), createdAt=fd.get("postDate")?new Date(fd.get("postDate")).getTime():Date.now();
    state.posts.push({ id:uid(), authorId, text, media:pendingMedia, tags, visibility:fd.get("visibility") === "private" ? "private" : "public", cw:fd.get("cw")==="on", cwLabel:String(fd.get("cwLabel")||"").trim(), era:String(fd.get("era")||"").trim(), createdAt:Number.isFinite(createdAt)?createdAt:Date.now(), _scheduledHidden:createdAt>Date.now(), likes:[], comments:[], pinned:false });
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
      Object.assign(a,{name,handle,bio:String(fd.get("bio")||"").trim(),avatar:avatar?.data||String(fd.get("avatarUrl")||"").trim()||a.avatar,banner:banner?.data||String(fd.get("bannerUrl")||"").trim()||a.banner,color:String(fd.get("color")),isPrivate:fd.get("isPrivate")==="on",badge:String(fd.get("badgeText")||"").trim()?{text:String(fd.get("badgeText")).trim(),color:String(fd.get("badgeColor")||"#bd668d")}:null,followersCount:Math.max(0,Number(fd.get("followersCount")||0)),followingCount:Math.max(0,Number(fd.get("followingCount")||0)),folder:String(fd.get("folder")||a.folder||"Unsorted"),subfolder:String(fd.get("subfolder")||"")});
      save(); closeModal(); renderProfile(); notify("Perfil actualizado.");
    } catch(err) { notify(err.message || "No se pudo cargar el archivo."); }
  }

  async function capturePost(postId, includeReplies = false, filename = "") {
    const post=state.posts.find(p=>p.id===postId); if(!post)return;
    try {
      const author=state.accounts.find(a=>a.id===post.authorId)||{name:"Identidad",handle:"unknown"};
      const canvas=document.createElement("canvas"); canvas.width=1200; canvas.height=24000;
      const ctx=canvas.getContext("2d"); if(!ctx) throw new Error("No se pudo preparar la tarjeta PNG.");
      const theme=state.theme||{},bg=theme.bg||"#100b15",panel=theme.panel||"#35172b",accent=theme.accent||"#bd668d",fg=theme.text||"#f3e8ef";
      const gradient=ctx.createLinearGradient(0,0,1200,24000);gradient.addColorStop(0,bg);gradient.addColorStop(1,panel);ctx.fillStyle=gradient;ctx.fillRect(0,0,1200,24000);
      ctx.strokeStyle=accent;ctx.lineWidth=2;ctx.strokeRect(28,28,1144,23944);
      const loadImage=src=>new Promise(resolve=>{if(!src)return resolve(null);const img=new Image();img.crossOrigin="anonymous";img.onload=()=>resolve(img);img.onerror=()=>resolve(null);img.src=src;});
      const drawAvatar=async(src,x,y,size)=>{const img=await loadImage(src);ctx.save();ctx.beginPath();ctx.arc(x+size/2,y+size/2,size/2,0,Math.PI*2);ctx.clip();if(img)ctx.drawImage(img,x,y,size,size);else{ctx.fillStyle=accent;ctx.fillRect(x,y,size,size);ctx.fillStyle=fg;ctx.font=`bold ${Math.max(12,size*.45)}px Arial`;ctx.textAlign="center";ctx.fillText("✦",x+size/2,y+size*.66);ctx.textAlign="left";}ctx.restore();};
      const wrapText=(text,x,y,maxWidth,fontSize=25,color=fg,lineHeight=36)=>{
        ctx.font=`${fontSize}px Arial`;ctx.fillStyle=color;
        const paragraphs=String(text??"").split(/\r?\n/);
        for(const para of paragraphs){
          if(!para.trim()){y+=lineHeight*.65;continue;}
          let line="";
          for(const word of para.split(/\s+/)){
            const test=line?line+" "+word:word;
            if(ctx.measureText(test).width>maxWidth&&line){ctx.fillText(line,x,y);y+=lineHeight;line=word;}else line=test;
          }
          if(line){ctx.fillText(line,x,y);y+=lineHeight;}
          y+=lineHeight*.28;
        }
        return y;
      };
      let y=82;
      ctx.fillStyle=fg;ctx.font="bold 36px Georgia";ctx.fillText("THE AETHERCRYPT CROWFEED",64,y);y+=40;
      await drawAvatar(mediaSrc(author.avatar),64,y,62);
      ctx.fillStyle=accent;ctx.font="bold 25px Arial";ctx.fillText(`${author.name||"Identidad"}  @${author.handle||"unknown"}`,144,y+26);
      if(author.badge){ctx.font="18px Arial";ctx.fillText(author.badge.text||"",144,y+53);}
      y+=92;
      if(post.era){ctx.fillStyle=accent;ctx.font="18px Arial";ctx.fillText(`⏳ ${post.era}`,64,y);y+=30;}
      if(post.cw&&!revealedSpoilers.has(post.id)){
        y=wrapText(`[${post.cwLabel||"CW / SPOILER"} — contenido oculto]`,64,y,1060,25,accent,36);
      }else{
        y=wrapText(post.text||"Publicación multimedia",64,y,1060,25,fg,37);
      }
      if(post.quotePostId){
        const q=state.posts.find(p=>p.id===post.quotePostId),qa=q&&state.accounts.find(a=>a.id===q.authorId);
        y+=12;ctx.strokeStyle=accent;ctx.lineWidth=2;ctx.strokeRect(64,y,1068,2);y+=30;
        if(q){ctx.fillStyle=accent;ctx.font="bold 18px Arial";ctx.fillText(`❞ ${qa?.name||"Identidad"} @${qa?.handle||""}`,82,y);y+=30;y=wrapText(q.cw&&!revealedSpoilers.has(q.id)?"[CW / SPOILER — contenido oculto]":q.text||"Publicación multimedia",82,y,1020,19,fg,28);}
        else {y=wrapText("Esta publicación citada ha sido eliminada.",82,y,1020,19,accent,28);}
      }
      if(post.poll){
        y+=8;ctx.fillStyle=accent;ctx.font="bold 22px Arial";ctx.fillText(`ENCUESTA · ${post.poll.question||""}`,64,y);y+=36;
        const votes=post.poll.votes||{},total=Object.values(votes).reduce((n,a)=>n+(a||[]).length,0);
        for(let i=0;i<(post.poll.options||[]).length;i++){const n=(votes[i]||[]).length,pct=total?Math.round(n/total*100):0;y=wrapText(`${post.poll.options[i]} — ${pct}% (${n} votos)`,82,y,1020,19,fg,28);}
      }
      if(post.media?.type?.startsWith("image/")&&(!post.cw||revealedSpoilers.has(post.id))){
        const media=await loadImage(mediaSrc(post.media.data));if(media){y+=12;const scale=Math.min(1000/media.width,560/media.height,1),w=media.width*scale,h=media.height*scale;ctx.drawImage(media,64,y,w,h);y+=h+24;}
      }
      ctx.strokeStyle=accent;ctx.globalAlpha=.5;ctx.beginPath();ctx.moveTo(64,y);ctx.lineTo(1136,y);ctx.stroke();ctx.globalAlpha=1;y+=30;
      if(includeReplies){
        ctx.fillStyle=accent;ctx.font="bold 22px Arial";ctx.fillText(`RESPUESTAS · ${(post.comments||[]).length}`,64,y);y+=38;
        const drawComment=async(c,depth=0)=>{
          const x=72+Math.min(depth,7)*42,ca=state.accounts.find(a=>a.id===c.authorId)||{name:c.authorName||"Identidad"};
          await drawAvatar(mediaSrc(ca.avatar),x,y-22,34);
          ctx.fillStyle=accent;ctx.font="bold 17px Arial";ctx.fillText(`${ca.name||c.authorName||"Identidad"}${ca.handle?` @${ca.handle}`:""}`,x+46,y);
          y+=25;y=wrapText(c.text||"",x+46,y,1010-(x-72),16,fg,23);y+=8;
          if(c.media?.type?.startsWith("image/")){const im=await loadImage(mediaSrc(c.media.data));if(im){const scale=Math.min(520/im.width,300/im.height,1);ctx.drawImage(im,x+46,y,im.width*scale,im.height*scale);y+=im.height*scale+12;}}
          for(const r of c.replies||[])await drawComment(r,depth+1);
        };
        for(const c of post.comments||[])await drawComment(c,0);
      }
      y+=8;ctx.fillStyle=accent;ctx.font="18px Arial";ctx.fillText(new Date(post.createdAt).toLocaleString("es-ES"),64,y);y+=30;
      ctx.fillText(`♡ ${post.manualLikes??post.likes?.length??0}     ⟳ ${post.manualReposts??post.reposts?.length??0}`,64,y);y+=30;
      ctx.font="bold 14px Arial";ctx.fillText("LOCAL ARCHIVE · THE AETHERCRYPT",64,y);y+=58;
      const finalCanvas=document.createElement("canvas");finalCanvas.width=1200;finalCanvas.height=Math.min(24000,Math.max(500,Math.ceil(y+24)));const finalCtx=finalCanvas.getContext("2d");if(!finalCtx)throw new Error("No se pudo preparar el PNG.");finalCtx.drawImage(canvas,0,0,1200,finalCanvas.height,0,0,1200,finalCanvas.height);
      const a=document.createElement("a"),safe=(filename||`crowfeed-post-${post.id}`).replace(/[\\/:*?"<>|]/g,"-").trim()||`crowfeed-post-${post.id}`;
      a.download=safe.toLowerCase().endsWith(".png")?safe:safe+".png";a.href=finalCanvas.toDataURL("image/png");a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);notify("Tarjeta PNG preparada.");
    } catch(err){console.error(err);notify(err?.message||"No se pudo exportar la publicación. Comprueba el espacio disponible.");}
  }
  function openCaptureDialog(postId){openModal("Exportar publicación",`<form id="capture-post-form" data-id="${esc(postId)}"><p class="muted">Personaliza tu tarjeta antes de guardarla.</p><label class="check-row"><input type="checkbox" name="replies" checked> Incluir comentarios y respuestas</label><div class="field"><label>Nombre del archivo</label><input name="filename" value="crowfeed-post-${esc(postId)}" maxlength="100" required></div><button class="primary-button">Exportar PNG</button></form>`);}
  async function exportData() {
    try {
      const backup=JSON.parse(JSON.stringify(state));
      const inline=async ref=>{if(!String(ref||"").startsWith("idb://"))return ref||"";const url=await getMediaUrl(ref);const blob=await (await fetch(url)).blob();return await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=reject;r.readAsDataURL(blob);});};
      for(const a of backup.accounts||[]){a.avatar=await inline(a.avatar);a.banner=await inline(a.banner);}
      const walk=async list=>{for(const c of list||[]){if(c.media?.data)c.media.data=await inline(c.media.data);await walk(c.replies);}};
      for(const post of backup.posts||[]){if(post.media?.data)post.media.data=await inline(post.media.data);await walk(post.comments);}
      for(const m of backup.messages||[])if(m.media?.data)m.media.data=await inline(m.media.data);
      const blob=new Blob([JSON.stringify(backup,null,2)],{type:"application/json"}),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="crowfeed-backup.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1500);notify("Copia exportada con sus imágenes y vídeos.");
    } catch(err){console.error(err);notify("No se pudo preparar la copia. Comprueba el almacenamiento multimedia.");}
  }
  function normalizeImportedState(data) {
    const base=defaultState();
    return {...base,...data,
      accounts:(Array.isArray(data.accounts)?data.accounts:[]).map(a=>({...a,folder:a.folder||"Unsorted",subfolder:a.subfolder||"",isPrivate:!!a.isPrivate,followers:Array.isArray(a.followers)?a.followers:[],following:Array.isArray(a.following)?a.following:[],followersCount:a.followersCount??(a.followers||[]).length,followingCount:a.followingCount??(a.following||[]).length})),
      posts:(Array.isArray(data.posts)?data.posts:[]).map(p=>({...p,likes:Array.isArray(p.likes)?p.likes:[],comments:Array.isArray(p.comments)?p.comments:[],tags:Array.isArray(p.tags)?p.tags:[],commentsVisible:p.commentsVisible!==false,manualLikes:p.manualLikes??null})),
      messages:Array.isArray(data.messages)?data.messages:[],conversations:Array.isArray(data.conversations)?data.conversations:[],notifications:Array.isArray(data.notifications)?data.notifications:[],folders:Array.isArray(data.folders)?data.folders:["Unsorted"],folderVisibility:data.folderVisibility||{},subfolders:data.subfolders||{},theme:{...base.theme,...(data.theme||{})}
    };
  }
  function importData(file) {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(reader.result);
        if (!Array.isArray(data.accounts) || !Array.isArray(data.posts)) throw new Error();
        state = normalizeImportedState(data);
        if(!state.activeId||!state.accounts.some(a=>a.id===state.activeId)) state.activeId=state.accounts[0]?.id||null;
        selectedChat=null; revealedSpoilers.clear();
        migrateMediaState(state).then(()=>{saveStateNow();applyTheme();renderRightbar();setView("home");notify("Copia importada y archivos multimedia migrados a IndexedDB.");}).catch(err=>{console.error(err);saveStateNow();renderRightbar();setView("home");notify("Copia importada; algunos archivos no pudieron migrarse.");});
        requestAnimationFrame(()=>{document.querySelectorAll(".sidebar,.rightbar,.suggestions-scroll").forEach(el=>{el.scrollTop=0;});});
      } catch { notify("El archivo no parece una copia válida de Crowfeed."); }
    };
    reader.readAsText(file);
  }

  document.addEventListener("keydown", e => { if(e.key==="Escape"){document.querySelectorAll("details[open]").forEach(d=>d.removeAttribute("open"));if($("#modal-root .modal"))closeModal();} });
  document.addEventListener("click", e => { if(!e.target.closest("details.post-menu,details.chat-menu"))document.querySelectorAll("details[open]").forEach(d=>d.removeAttribute("open")); });
  document.addEventListener("click", e => {
    const viewButton = e.target.closest("[data-view]");
    if (viewButton) { e.preventDefault(); setView(viewButton.dataset.view); return; }
    if (e.target.matches("[data-close='true']")) { if (!$("#modal-root .modal")?.dataset.force) closeModal(); return; }
    const actionButton = e.target.closest("[data-action]");
    if (!actionButton) return;
    const action = actionButton.dataset.action;
    if (action === "close-modal") closeModal();
    if (action === "open-profile") openPublicProfile(actionButton.dataset.id);
    if (action === "capture-post") { const id=actionButton.dataset.id||actionButton.closest("[data-post]")?.dataset.post; openCaptureDialog(id); }
    if (action === "mention") { const handle=actionButton.dataset.handle?.toLowerCase(); const a=state.accounts.find(x=>x.handle.toLowerCase()===handle); if(a)openPublicProfile(a.id);else notify("No se encontró esa identidad."); }
    if (action === "hashtag") { const tag=actionButton.dataset.tag?.toLowerCase(); setView("explore"); const input=$("#global-search"); if(input){input.value="#"+tag;input.dispatchEvent(new Event("input",{bubbles:true}));} }
    if (action === "reveal-spoiler") { revealedSpoilers.add(actionButton.dataset.id); render(); }
    if (action === "quote-post") { const post=state.posts.find(p=>p.id===actionButton.closest("[data-post]")?.dataset.post); if(post){openModal("Citar publicación",`<form id="quote-post-form" data-post-id="${esc(post.id)}"><div class="field"><label>Tu comentario</label><textarea name="text" placeholder="Añade tu perspectiva…"></textarea></div>${identitySwitcher()}<button class="small-button">Publicar cita</button></form>`);} }
    if (action === "edit-message" || action === "delete-message") { const m=state.messages.find(x=>x.id===actionButton.dataset.id); if(m&&state.accounts.some(a=>a.id===m.fromId)){if(action==="edit-message"){const text=prompt("Editar mensaje:",m.text||"");if(text!==null){m.text=text.trim();save();renderMessages();}}else if(confirm("¿Eliminar este mensaje?")){state.messages=state.messages.filter(x=>x.id!==m.id);save();renderMessages();}} }
    if (action === "delete-folder") { const f=actionButton.dataset.folder; if(confirm(`¿Eliminar la carpeta ${f} y sus identidades?`)){state.accounts=state.accounts.map(a=>a.folder===f?{...a,folder:"Unsorted",subfolder:""}:a);state.folders=(state.folders||[]).filter(x=>x!==f);if(state.subfolders){Object.keys(state.subfolders).filter(k=>k===f||k.startsWith(f+"::")).forEach(k=>delete state.subfolders[k]);}save();renderIdentityManager();} }
    if (action === "delete-subfolder") { const folder=actionButton.dataset.folder, path=actionButton.dataset.path, parts=path.split("::"), name=parts.pop(), parent=parts.join("::"), key=folder+(parent?"::"+parent:""); if(confirm("¿Eliminar esta subcarpeta y mover sus identidades a la carpeta padre?")){state.accounts.forEach(a=>{if(a.folder===folder&&(a.subfolder===path||a.subfolder.startsWith(path+"::")))a.subfolder=parent;});state.subfolders[key]=(state.subfolders[key]||[]).filter(x=>x!==name);Object.keys(state.subfolders).filter(k=>k===folder+"::"+path||k.startsWith(folder+"::"+path+"::")).forEach(k=>delete state.subfolders[k]);save();renderIdentityManager();} }

    if (action === "new-account") openCreateAccount();
    if (action === "accounts") renderIdentityManager();
    if (action === "edit-profile") openEditProfile();
    if (action === "profile-tab") { profileTab=actionButton.dataset.tab||"posts"; renderProfile(); }
    if (action === "new-conversation") openNewConversation();
    if (action === "toggle-folder") { const f=actionButton.dataset.folder; state.folderVisibility[f]=state.folderVisibility[f]===false?true:false; save(); renderIdentityManager(); }
    if (action === "toggle-subfolder") { const k=actionButton.dataset.key||actionButton.dataset.folder+"::"+actionButton.dataset.subfolder; state.folderVisibility[k]=state.folderVisibility[k]===false?true:false; save(); renderIdentityManager(); }
    if (action === "view-avatar") { const src=actionButton.dataset.src; if(src) openModal(actionButton.dataset.name||"Avatar",`<img class="avatar-lightbox" src="${src}" alt="Avatar ampliado">`); }
    if (action === "open-quoted-post") { const id=actionButton.dataset.id, q=state.posts.find(p=>p.id===id); if(q){closeModal();openModal("Publicación original",postCard(q));}else notify("Esta publicación ha sido eliminada."); }
    if (action === "repost") { if(!requireAccount())return; const post=state.posts.find(p=>p.id===actionButton.closest("[data-post]")?.dataset.post); if(post){post.reposts||=[];const had=post.reposts.includes(state.activeId);post.reposts=had?post.reposts.filter(id=>id!==state.activeId):[...post.reposts,state.activeId];if(post.manualReposts!==null&&post.manualReposts!==undefined)post.manualReposts=Math.max(0,Number(post.manualReposts)+(had?-1:1));if(!had)addNotification(post.authorId,state.activeId,"repost",post.id);save();render();notify(had?"Repost eliminado.":"Publicación compartida.");} }
    if (action === "bookmark") { if(!requireAccount())return; const postId=actionButton.closest("[data-post]")?.dataset.post, me=active(); me.savedPosts||=[]; me.savedPosts=me.savedPosts.includes(postId)?me.savedPosts.filter(x=>x!==postId):[...me.savedPosts,postId]; save(); render(); }
    if (action === "save-draft") { if(!requireAccount())return; active().draft=$("#quick-post textarea")?.value||""; save(); notify("Borrador guardado en esta identidad."); }
    if (action === "mute") { if(!requireAccount())return; const id=actionButton.dataset.id, me=active(); me.muted||=[]; me.muted=me.muted.includes(id)?me.muted.filter(x=>x!==id):[...me.muted,id]; save(); renderExplore(); }
    if (action === "follow") { if(!requireAccount()) return; const target=actionButton.dataset.id, me=active(); me.following||=[]; me.following=me.following.includes(target)?me.following.filter(x=>x!==target):[...me.following,target]; me.followingCount=me.following.length; const other=state.accounts.find(a=>a.id===target); if(other){other.followers||=[];other.followers=me.following.includes(target)?[...new Set([...other.followers,me.id])]:other.followers.filter(x=>x!==me.id);other.followersCount=other.followers.length;} if(me.following.includes(target)) addNotification(target,me.id,"follow"); save(); render(); }
    if (action === "toggle-comments") { const post=state.posts.find(p=>p.id===actionButton.closest("[data-post]")?.dataset.post); if(post){post.commentsVisible=post.commentsVisible===false;save();render();} }
    if (action === "edit-post") { const post=state.posts.find(p=>p.id===actionButton.closest("[data-post]")?.dataset.post); if(post&&state.accounts.some(a=>a.id===post.authorId)){openModal("Editar publicación",`<form id="edit-post-form" data-post-id="${esc(post.id)}"><div class="field"><label>Texto</label><textarea name="text" maxlength="1500">${esc(post.text||"")}</textarea></div><div class="field"><label>Era / año ficticio</label><input name="era" maxlength="40" value="${esc(post.era||"")}"></div><div class="form-row"><div class="field"><label>Fecha y hora</label><input name="datetime" type="datetime-local" value="${(()=>{const d=new Date(post.createdAt);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}T${String(d.getHours()).padStart(2,"0")}:${String(d.getMinutes()).padStart(2,"0")}`})()}" required></div><div class="field"><label>Número de likes</label><input name="likes" type="number" min="0" max="999999999" value="${post.manualLikes??post.likes?.length??0}"></div><div class="field"><label>Número de reposts</label><input name="reposts" type="number" min="0" max="999999999" value="${post.manualReposts??post.reposts?.length??0}"></div></div><button class="small-button">Guardar cambios</button></form>`);} }
    if (action === "switch") {
      const account = state.accounts.find(a => a.id === actionButton.dataset.id);
      if (account) { state.activeId = account.id; save(); closeModal(); setView("home"); notify(`Ahora eres ${account.name}.`); }
    }
    if (action === "open-chat") { selectedChat=actionButton.dataset.id; setView("messages"); }
    if (action === "pin-conversation") { const c=state.conversations.find(x=>x.id===actionButton.dataset.id); if(c){c.pinned=!c.pinned;save();renderMessages();notify(c.pinned?"Conversación fijada arriba.":"Conversación desfijada.");} }
    if (action === "delete-conversation") { const id=actionButton.dataset.id; if(confirm("¿Eliminar esta conversación y sus mensajes?")){const old=state.conversations.find(c=>c.id===id);const ids=old?.participants||[];state.conversations=(state.conversations||[]).filter(c=>c.id!==id);state.messages=state.messages.filter(m=>m.conversationId!==id && !(ids.length===2&&!m.conversationId&&((m.fromId===ids[0]&&m.toId===ids[1])||(m.fromId===ids[1]&&m.toId===ids[0]))));if(selectedChat===id)selectedChat=null;save();renderMessages();notify("Conversación eliminada.");} }
    if (action === "edit-conversation") { const c=state.conversations.find(x=>x.id===actionButton.dataset.id); if(c){const others=state.accounts.filter(a=>a.id!==state.activeId);openModal(c.type==="group"?"Editar grupo":"Editar conversación",`<form id="edit-conversation-form" data-id="${esc(c.id)}"><div class="field"><label>Nombre ${c.type==="group"?"del grupo":"personalizado (opcional)"}</label><input name="title" maxlength="50" value="${esc(c.title||"")}" placeholder="Nombre de la conversación"></div>${c.type==="group"?`<p class="small-muted">Participantes</p><div class="conversation-picks">${others.map(a=>`<label class="conversation-pick">${avatarMarkup(a,"avatar mini-avatar")}<span>${esc(a.name)} <small>@${esc(a.handle)}</small></span><input type="checkbox" name="participants" value="${esc(a.id)}" ${(c.participants||[]).includes(a.id)?"checked":""}></label>`).join("")}</div>`:""}<button class="small-button">Guardar cambios</button></form>`);} }
    if (action === "new-poll") { if(!requireAccount())return; openModal("Crear encuesta",`<form id="poll-form"><div class="field"><label>Pregunta</label><input name="question" maxlength="180" required placeholder="¿Qué debería pasar después?"></div><div class="field"><label>Opción 1</label><input name="option1" maxlength="80" required></div><div class="field"><label>Opción 2</label><input name="option2" maxlength="80" required></div><div class="field"><label>Opción 3 (opcional)</label><input name="option3" maxlength="80"></div><div class="field"><label>Opción 4 (opcional)</label><input name="option4" maxlength="80"></div><button class="small-button">Publicar encuesta</button></form>`); }
    if (action === "vote-poll") { if(!requireAccount())return; const post=state.posts.find(p=>p.id===actionButton.closest("[data-post]")?.dataset.post), voterId=actionButton.closest("[data-post]")?.querySelector('[name="pollReplyAs"]')?.value||state.activeId; if(post?.poll){post.poll.votes||={};if(!state.accounts.some(a=>a.id===voterId))return notify("Selecciona una identidad válida.");if(Object.values(post.poll.votes).some(arr=>(arr||[]).includes(voterId)))return notify("Esta identidad ya ha votado en esta encuesta.");const k=actionButton.dataset.option;post.poll.votes[k]=[...(post.poll.votes[k]||[]),voterId];save();render();notify(`Voto registrado como ${state.accounts.find(a=>a.id===voterId)?.name||"identidad"}.`);} }
    if (action === "clear-notifications") { state.notifications=(state.notifications||[]).filter(n=>n.toId!==state.activeId);save();renderNotifications();notify("Notificaciones limpiadas."); }
    if (action === "emoji") { const tray=$("#emoji-tray"); if(tray) tray.hidden=!tray.hidden; }
    if (action === "focus-comments") actionButton.closest(".post")?.querySelector(".comment-form input")?.focus();
    if (action === "reply-comment") {
      const post=state.posts.find(p=>p.id===actionButton.dataset.post), comment=post?.comments?.find(c=>c.id===actionButton.dataset.comment);
      if(post&&comment&&requireAccount()){openModal(`Responder a ${comment.authorName||"comentario"}`,`<form id="nested-reply-form" data-post="${esc(post.id)}" data-comment="${esc(comment.id)}">${identitySwitcher("replyAs")}<div class="field"><label>Tu respuesta</label><textarea name="text" required placeholder="Escribe una respuesta…"></textarea></div><button class="small-button">Responder</button></form>`);}
    }
    if (action === "edit-comment" || action === "delete-comment") { const post=state.posts.find(p=>p.id===actionButton.dataset.post), c=post?.comments?.find(x=>x.id===actionButton.dataset.comment); if(c&&state.accounts.some(a=>a.id===c.authorId)){ if(action==="edit-comment"){const text=prompt("Editar comentario:",c.text);if(text!==null){c.text=text.trim();save();render();}}else if(confirm("¿Eliminar este comentario?")){post.comments=post.comments.filter(x=>x.id!==c.id);save();render();}} }

    if (action === "pin") { const post=state.posts.find(p=>p.id===actionButton.closest("[data-post]")?.dataset.post); if(post&&state.accounts.some(a=>a.id===post.authorId)){state.posts.filter(p=>p.authorId===post.authorId).forEach(p=>p.pinned=false);post.pinned=!post.pinned;save();render();notify(post.pinned?"Publicación fijada.":"Publicación desfijada.");} }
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
      if (post && state.accounts.some(a=>a.id===post.authorId) && confirm("¿Eliminar esta publicación?")) { state.posts = state.posts.filter(p => p.id !== post.id); save(); render(); }
    }
  });
  document.addEventListener("submit", async e => {
    if (e.target.id === "nested-reply-form") { e.preventDefault(); const fd=new FormData(e.target),post=state.posts.find(p=>p.id===e.target.dataset.post),comment=post?.comments?.find(c=>c.id===e.target.dataset.comment),authorId=String(fd.get("replyAs")||state.activeId),author=state.accounts.find(a=>a.id===authorId);if(comment&&author){comment.replies||=[];comment.replies.push({id:uid(),authorId,authorName:author.name,text:String(fd.get("text")||"").trim()});save();closeModal();render();} }
    if (e.target.id === "capture-post-form") { e.preventDefault(); const fd=new FormData(e.target); const id=e.target.dataset.id; closeModal(); await capturePost(id,fd.has("replies"),String(fd.get("filename")||"")); }
    if (e.target.id === "create-account-form") { e.preventDefault(); createAccount(e.target); }
    if (e.target.id === "quick-post") { e.preventDefault(); createPost(e.target); }
    if (e.target.matches("[data-comment-form]")) { e.preventDefault(); if(!requireAccount()) return; const post=state.posts.find(p=>p.id===e.target.dataset.commentForm), text=e.target.elements.comment.value.trim(), authorId=String(new FormData(e.target).get("replyAs")||state.activeId), author=state.accounts.find(a=>a.id===authorId)||active(); if(post&&text){post.comments||=[];post.comments.push({id:uid(),authorId,authorName:author.name,text,replies:[]});addNotification(post.authorId,authorId,"comment",post.id);save();render();} }
    if (e.target.id === "message-form") { e.preventDefault(); const fd=new FormData(e.target), text=String(fd.get("message")||"").trim(), senderId=String(fd.get("replyAs")||state.activeId), file=fd.get("messageImage"), conv=state.conversations.find(c=>c.id===e.target.dataset.conversation)||null; if((text||file?.size)&&selectedChat){let media=null;try{if(file?.size)media=await readLocalFile(file,1200,.78);}catch(err){return notify(err.message);}const participants=conv?.participants||[state.activeId,selectedChat.replace(/^dm:/,"").split(":").find(id=>id!==state.activeId)];if(conv&&!participants.includes(senderId))conv.participants.push(senderId);if(conv&&conv.participants.length>2)conv.type="group";const recipient=(participants||[]).find(id=>id!==senderId)||null;state.messages.push({id:uid(),conversationId:selectedChat,fromId:senderId,toId:recipient,text,media,createdAt:Date.now(),read:recipient===state.activeId});if(conv)conv.updatedAt=Date.now();save();renderMessages();} }
    if (e.target.id === "new-conversation-form") { e.preventDefault(); const fd=new FormData(e.target), people=fd.getAll("participants"), title=String(fd.get("title")||"").trim(); if(!people.length)return notify("Selecciona al menos una identidad."); const participants=[state.activeId,...people], group=people.length>1; const id=uid(); state.conversations.push({id,type:group?"group":"direct",title,participants,createdAt:Date.now(),updatedAt:Date.now(),pinned:false}); selectedChat=id; save(); closeModal(); setView("messages"); notify(group?"Grupo creado.":"Conversación creada."); }
    if (e.target.id === "edit-conversation-form") { e.preventDefault(); const c=state.conversations.find(x=>x.id===e.target.dataset.id); if(c){const fd=new FormData(e.target), title=String(fd.get("title")||"").trim();c.title=title;if(c.type==="group"){const participants=[state.activeId,...fd.getAll("participants")];c.participants=[...new Set(participants)];if(c.participants.length<3){c.type="direct";c.title="";}}c.updatedAt=Date.now();save();closeModal();renderMessages();notify("Conversación actualizada.");} }
    if (e.target.id === "quote-post-form") { e.preventDefault(); const fd=new FormData(e.target), authorId=String(fd.get("replyAs")||state.activeId), source=state.posts.find(p=>p.id===e.target.dataset.postId), author=state.accounts.find(a=>a.id===authorId)||active(); if(source){const sourceAuthor=state.accounts.find(a=>a.id===source.authorId);state.posts.push({id:uid(),authorId,text:String(fd.get("text")||"").trim(),quotePostId:source.id,tags:[...new Set((String(fd.get("text")||"").match(/#[\p{L}\p{N}_]+/gu)||[]).map(t=>t.slice(1).toLowerCase()))],visibility:(source.visibility==="private"||sourceAuthor?.isPrivate)?"private":"public",createdAt:Date.now(),likes:[],comments:[],pinned:false});save();closeModal();setView("home");notify(`Cita publicada como ${author.name}.`);} }
    if (e.target.id === "poll-form") { e.preventDefault(); const fd=new FormData(e.target), options=["option1","option2","option3","option4"].map(k=>String(fd.get(k)||"").trim()).filter(Boolean); if(options.length<2)return notify("Añade al menos dos opciones.");state.posts.push({id:uid(),authorId:state.activeId,text:"",visibility:"public",createdAt:Date.now(),likes:[],comments:[],poll:{question:String(fd.get("question")||"").trim(),options,votes:{}},tags:[...new Set((String(fd.get("question")||"").match(/#[\p{L}\p{N}_]+/gu)||[]).map(t=>t.slice(1).toLowerCase()))],pinned:false});save();closeModal();setView("home");notify("Encuesta publicada."); }
    if (e.target.id === "profile-form") { e.preventDefault(); saveProfile(e.target); }
    if (e.target.id === "folder-form") { e.preventDefault(); const name=String(new FormData(e.target).get("folder")||"").trim(); if(name){state.folders=[...new Set([...(state.folders||[]),name])];save();renderIdentityManager();} }
    if (e.target.id === "subfolder-form") { e.preventDefault(); const fd=new FormData(e.target), parent=String(fd.get("parentFolder")), sub=String(fd.get("subfolder")||"").trim(), [folder,...parts]=parent.split("::"), key=parent; if(sub){if(folder!=="Unsorted")state.folders=[...new Set([...(state.folders||[]),folder])];state.subfolders ||= {};state.subfolders[key]=[...new Set([...(state.subfolders[key]||[]),sub])];save();renderIdentityManager();notify("Subcarpeta creada.");} }
    if (e.target.id === "edit-post-form") { e.preventDefault(); const fd=new FormData(e.target), post=state.posts.find(p=>p.id===e.target.dataset.postId); if(post){post.text=String(fd.get("text")||"").trim();post.era=String(fd.get("era")||"").trim();post.createdAt=new Date(fd.get("datetime")).getTime();post.manualLikes=Math.max(0,Number(fd.get("likes")||0));post.manualReposts=Math.max(0,Number(fd.get("reposts")||0));save();closeModal();render();notify("Publicación actualizada.");} }
    if (e.target.id === "theme-form") {
      e.preventDefault(); const fd = new FormData(e.target);
      state.theme = { bg:fd.get("bg"), panel:fd.get("panel"), accent:fd.get("accent"), text:fd.get("text"), font:fd.get("font"), radius:fd.get("radius"), fontSize:fd.get("fontSize") };
      save(); renderSettings(); notify("Tema aplicado.");
    }
  });
  document.addEventListener("change", e => {
    if((e.target.form?.id==="create-account-form"||e.target.form?.id==="profile-form") && e.target.name==="folder") { const form=e.target.form, sub=form.elements.subfolder, folder=e.target.value, current=sub.value; sub.innerHTML='<option value="">Sin subcarpeta</option>'+getSubfolderPaths(folder).map(x=>`<option value="${esc(x.path)}">${esc(x.label)}</option>`).join(""); if([...sub.options].some(o=>o.value===current))sub.value=current; }
    if(e.target.name==="replyAs") { const form=e.target.closest("#quick-post"); if(form){const id=e.target.value,account=state.accounts.find(a=>a.id===id),slot=form.querySelector(".avatar");if(slot&&account)slot.outerHTML=avatarMarkup(account);} }
    if(e.target.name==="cw") { const input=e.target.closest("form")?.querySelector(".cw-label-input");if(input){input.hidden=!e.target.checked;if(!e.target.checked)input.value="";} }
  });
  document.addEventListener("input", e => {
    if(e.target.id==="global-search"){
      const q=e.target.value.trim().toLowerCase(), results=$("#global-results"); if(!results)return;
      if(!q){renderExplore();return;}
      const accounts=state.accounts.filter(a=>a.id!==state.activeId&&(`${a.name} @${a.handle} ${a.bio||""}`).toLowerCase().includes(q));
      const posts=state.posts.filter(p=>isPostPublished(p)&&p.visibility==="public"&&canSeeAccount(state.accounts.find(a=>a.id===p.authorId))&&(`${p.text||""} ${(p.tags||[]).join(" ")} ${state.accounts.find(a=>a.id===p.authorId)?.handle||""}`).toLowerCase().includes(q)); const sort=$("#search-sort")?.value||"new"; posts.sort((a,b)=>sort==="old"?a.createdAt-b.createdAt:sort==="likes"?(Number(b.manualLikes??b.likes?.length??0)-Number(a.manualLikes??a.likes?.length??0)):b.createdAt-a.createdAt);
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
    if(e.target.matches('[name="pollReplyAs"]')){const post=e.target.closest("[data-post]");if(post){const voter=e.target.value,record=state.posts.find(p=>p.id===post.dataset.post);post.querySelectorAll('[data-action="vote-poll"]').forEach(btn=>{const option=btn.dataset.option,hasVoted=Object.values(record?.poll?.votes||{}).some(arr=>(arr||[]).includes(voter));btn.disabled=hasVoted;btn.classList.toggle("voted",(record?.poll?.votes?.[option]||[]).includes(voter));});}}
    if (e.target.id === "import-file" && e.target.files[0]) importData(e.target.files[0]);
    if (e.target.id==="home-filter") { homeFilter=e.target.value; renderHome(); }
    if (e.target.id==="explore-mode") { if(e.target.value==="search") renderExplore(); else {const root=$("#global-results");if(root){const posts=state.posts.filter(p=>p.visibility==="public"&&canSeeAccount(state.accounts.find(a=>a.id===p.authorId))).sort((a,b)=>a.createdAt-b.createdAt), groups={};posts.forEach(p=>{const key=p.era||String(new Date(p.createdAt).getFullYear());(groups[key]||=[]).push(p);});root.innerHTML=Object.entries(groups).map(([era,items])=>`<section class="timeline-era"><h3>${esc(era)}</h3>${items.map(postCard).join("")}</section>`).join("")||'<p class="small-muted">No hay eventos en la timeline.</p>';}} }
    if (e.target.id==="search-sort" && $("#global-search")?.value.trim()) { $("#global-search").dispatchEvent(new Event("input",{bubbles:true})); }
    if (e.target.matches("[data-folder-account]")) { const a=state.accounts.find(x=>x.id===e.target.dataset.folderAccount); if(a){a.folder=e.target.value;a.subfolder="";state.folders=[...new Set([...(state.folders||[]),e.target.value])];save();renderIdentityManager();} }
    if (e.target.matches("[data-subfolder-account]")) { const a=state.accounts.find(x=>x.id===e.target.dataset.subfolderAccount); if(a){a.subfolder=e.target.value;save();renderIdentityManager();} }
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
  migrateMediaState(state).then(()=>{saveStateNow();render();if(!state.accounts.length)openCreateAccount();}).catch(err=>{console.error("IndexedDB no disponible; se mantienen los medios locales",err);render();if(!state.accounts.length)openCreateAccount();});
  // Publica las entradas programadas cuando llega su fecha mientras la app está abierta.
  let hadFuturePosts = state.posts.some(p=>Number(p.createdAt)>Date.now());
  setInterval(()=>{const hasFuturePosts=state.posts.some(p=>Number(p.createdAt)>Date.now());if(hadFuturePosts&&!hasFuturePosts){save();render();}hadFuturePosts=hasFuturePosts;},15000);
})();