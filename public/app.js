const state = {
    user: undefined, page: 'home', pageData: {},
    filter: null, activeCat: null, sort: 'recent',
    categories: [], totalPosts: 0, currentPage: 1,
};
const PER_PAGE = 10;

async function apiFetch(method, url, body, isForm = false) {
    const opts = { method, credentials: 'include', headers: {} };
    if (body) {
        if (isForm) opts.body = body;
        else { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
    }
    const res = await fetch(url, opts);
    const data = await res.json();
    if (!res.ok && !data.message) throw new Error('Erreur réseau');
    return data;
}
const api = {
    getMe: () => apiFetch('GET', '/api/me'),
    login: (u, p) => apiFetch('POST', '/api/login', { username: u, password: p }),
    register: (u, e, p, c) => apiFetch('POST', '/api/register', { username: u, email: e, password: p, confirmPassword: c }),
    logout: () => apiFetch('POST', '/api/logout'),
    getCategories: () => apiFetch('GET', '/api/categories'),
    getPosts: (params = {}) => {
        const qs = new URLSearchParams();
        Object.entries(params).forEach(([k, v]) => v !== undefined && v !== null && qs.set(k, v));
        return apiFetch('GET', '/api/posts?' + qs);
    },
    getPost: (id) => apiFetch('GET', '/api/posts/' + id),
    createPost: (fd) => apiFetch('POST', '/api/posts', fd, true),
    updatePost: (id, title, body) => apiFetch('PUT', '/api/posts/' + id, { title, body }),
    deletePost: (id) => apiFetch('DELETE', '/api/posts/' + id),
    createComment: (pid, content) => apiFetch('POST', '/api/comments', { post_id: pid, content }),
    updateComment: (id, content) => apiFetch('PUT', '/api/comments/' + id, { content }),
    deleteComment: (id) => apiFetch('DELETE', '/api/comments/' + id),
    vote: (tid, ttype, type) => apiFetch('POST', '/api/like', { target_id: tid, target_type: ttype, type }),
    getProfile: (uid) => apiFetch('GET', '/api/users/' + uid + '/profile'),
    getRecentByCategory: () => apiFetch('GET', '/api/recent-by-category'),
};

function timeAgo(s) {
    if (!s) return '';
    const diff = Math.floor((Date.now() - new Date(s + 'Z')) / 1000);
    if (diff < 60) return 'à l\'instant';
    if (diff < 3600) return Math.floor(diff / 60) + ' min';
    if (diff < 86400) return Math.floor(diff / 3600) + 'h';
    if (diff < 604800) return Math.floor(diff / 86400) + 'j';
    return new Date(s).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
}

function el(tag, attrs = {}, ...children) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
        if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2).toLowerCase(), v);
        else if (k === 'className') e.className = v;
        else if (k === 'style' && typeof v === 'object') Object.assign(e.style, v);
        else e.setAttribute(k, v);
    }
    for (const child of children) {
        if (child == null || child === false) continue;
        e.append(typeof child === 'string' || typeof child === 'number' ? document.createTextNode(String(child)) : child);
    }
    return e;
}

function navigate(page, data = {}) {
    state.page = page; state.pageData = data;
    window.scrollTo(0, 0); render();
}

function renderTopbar() {
    let searchTimeout;
    const searchInput = el('input', { type: 'text', placeholder: 'Rechercher...' });
    searchInput.addEventListener('input', () => {
        clearTimeout(searchTimeout);
        searchTimeout = setTimeout(() => {
            state.pageData.search = searchInput.value.trim();
            state.currentPage = 1;
            if (state.page !== 'home') navigate('home');
            else render();
        }, 350);
    });

    const authEl = el('div', { className: 'auth' });
    if (state.user) {
        authEl.append(
            el('div', { className: 'username-chip', onClick: () => navigate('profile', { userId: state.user.id }) }, '👤 ' + state.user.name),
            el('button', { className: 'btn btn-ghost', style: { padding: '5px 12px', fontSize: '13px' }, onClick: handleLogout }, 'Déconnexion')
        );
    } else {
        authEl.append(
            el('button', { className: 'btn btn-outline', onClick: () => navigate('login', { tab: 'login' }) }, 'Connexion'),
            el('button', { className: 'btn btn-primary', onClick: () => navigate('login', { tab: 'register' }) }, 'Inscription')
        );
    }

    return el('header', { className: 'topbar' },
        el('div', { className: 'logo', onClick: () => { state.filter = null; state.activeCat = null; state.currentPage = 1; state.pageData = {}; navigate('home'); } }, '3Chan'),
        el('div', { className: 'search' }, el('span', { className: 'search-icon' }, ''), searchInput),
        authEl
    );
}

function renderLeftSidebar() {
    const sb = el('nav', { className: 'left-sidebar' });

    const mainSection = el('div', { className: 'sidebar-section' });
    const navItems = [
        { icon: '🏠', label: 'Accueil', active: !state.filter && !state.activeCat && state.page === 'home', onClick: () => { state.filter = null; state.activeCat = null; state.currentPage = 1; navigate('home'); } },
    ];
    if (state.user) {
        navItems.push(
            { icon: '📝', label: 'Mes posts', active: state.filter === 'mine', onClick: () => { state.filter = 'mine'; state.activeCat = null; state.currentPage = 1; navigate('home'); } },
            { icon: '❤️', label: 'Posts likés', active: state.filter === 'liked', onClick: () => { state.filter = 'liked'; state.activeCat = null; state.currentPage = 1; navigate('home'); } },
            { icon: '👤', label: 'Mon profil', active: state.page === 'profile', onClick: () => navigate('profile', { userId: state.user.id }) },
            { icon: '✏️', label: 'Créer un post', active: false, onClick: () => navigate('new-post') },
        );
    }
    navItems.forEach(({ icon, label, active, onClick }) => {
        mainSection.append(el('div', { className: 'nav-item' + (active ? ' active' : ''), onClick },
            el('span', { className: 'nav-icon' }, icon), label
        ));
    });
    sb.append(mainSection);

    if (state.categories.length) {
        const catSection = el('div', { className: 'sidebar-section' });
        catSection.append(el('div', { className: 'sidebar-label' }, 'Catégories'));
        state.categories.forEach(c => {
            catSection.append(el('div', {
                className: 'nav-item' + (state.activeCat === c.id ? ' active' : ''),
                onClick: () => { state.activeCat = state.activeCat === c.id ? null : c.id; state.filter = null; state.currentPage = 1; navigate('home'); }
            }, el('span', { className: 'nav-icon' }, '#'), c.name));
        });
        sb.append(catSection);
    }

    return sb;
}

function renderFeedControls() {
    const bar = el('div', { className: 'feed-controls' });
    if (state.user) {
        bar.append(el('button', { className: 'btn btn-primary', style: { marginRight: '8px' }, onClick: () => navigate('new-post') }, '✏️ Créer'));
        bar.append(el('div', { className: 'feed-divider' }));
    }
    [['recent', '🕐 Récents'], ['top', '🔥 Populaires'], ['comments', '💬 Actifs']].forEach(([val, label]) => {
        const btn = el('button', { className: 'sort-btn' + (state.sort === val ? ' active' : '') }, label);
        btn.addEventListener('click', () => { state.sort = val; state.currentPage = 1; render(); });
        bar.append(btn);
    });
    return bar;
}

async function renderHomePage() {
    const wrapper = el('div', {});
    wrapper.append(renderFeedControls());
    const postsEl = el('div', {});
    postsEl.append(el('div', { className: 'spinner' }, 'Chargement...'));
    wrapper.append(postsEl);

    try {
        const params = { sort: state.sort, page: state.currentPage };
        if (state.filter === 'mine') params.mine = 'true';
        if (state.filter === 'liked') params.liked = 'true';
        if (state.activeCat) params.category = state.activeCat;
        if (state.pageData.search) params.search = state.pageData.search;

        const data = await api.getPosts(params);
        const posts = data.posts || [];
        state.totalPosts = data.total || posts.length;

        postsEl.innerHTML = '';
        if (posts.length === 0) {
            const empty = el('div', { className: 'empty-state' },
                el('div', { className: 'empty-icon' }, state.pageData.search ? '' : '📭'),
                el('p', {}, state.pageData.search ? 'Aucun résultat pour "' + state.pageData.search + '"' : 'Aucun post trouvé')
            );
            if (state.user && !state.pageData.search) empty.append(el('button', { className: 'btn btn-primary', style: { marginTop: '16px' }, onClick: () => navigate('new-post') }, 'Créer le premier post'));
            postsEl.append(empty);
        } else {
            posts.forEach(p => postsEl.append(renderPostCard(p)));
            const totalPages = Math.ceil(state.totalPosts / PER_PAGE);
            if (totalPages > 1) postsEl.append(renderPagination(state.currentPage, totalPages));
        }
    } catch (e) {
        postsEl.innerHTML = '<p style="color:#f87171;padding:16px">Erreur lors du chargement</p>';
    }
    return wrapper;
}

function renderPagination(current, total) {
    const nav = el('div', { className: 'pagination' });
    const btn = (label, page, disabled) => {
        const b = el('button', { className: 'btn btn-ghost', style: { padding: '5px 12px', fontSize: '13px', opacity: disabled ? '0.4' : '1' } }, label);
        if (!disabled) b.addEventListener('click', () => { state.currentPage = page; render(); });
        else b.setAttribute('disabled', '');
        return b;
    };
    nav.append(btn('← Préc.', current - 1, current === 1));
    for (let i = Math.max(1, current - 2); i <= Math.min(total, current + 2); i++) {
        const b = el('button', { className: 'btn' + (i === current ? ' btn-primary' : ' btn-ghost'), style: { padding: '5px 10px', fontSize: '13px' } }, String(i));
        if (i !== current) b.addEventListener('click', () => { state.currentPage = i; render(); });
        nav.append(b);
    }
    nav.append(btn('Suiv. →', current + 1, current === total));
    return nav;
}

function renderPostCard(post) {
    const score = (post.likes || 0) - (post.dislikes || 0);
    const voteUp = el('button', { className: 'vote-arrow' + (post.myVote === 'like' ? ' voted-up' : '') }, '▲');
    const scoreEl = el('div', { className: 'score' + (post.myVote === 'like' ? ' up' : post.myVote === 'dislike' ? ' down' : '') }, String(score));
    const voteDown = el('button', { className: 'vote-arrow down' + (post.myVote === 'dislike' ? ' voted-down' : '') }, '▼');

    const doVote = async (type) => {
        if (!state.user) { navigate('login', { tab: 'login' }); return; }
        const res = await api.vote(post.id, 'post', type);
        if (res.success) {
            post.likes = res.likes; post.dislikes = res.dislikes;
            post.myVote = res.action === 'removed' ? null : type;
            const s = post.likes - post.dislikes;
            scoreEl.textContent = String(s);
            scoreEl.className = 'score' + (post.myVote === 'like' ? ' up' : post.myVote === 'dislike' ? ' down' : '');
            voteUp.className = 'vote-arrow' + (post.myVote === 'like' ? ' voted-up' : '');
            voteDown.className = 'vote-arrow down' + (post.myVote === 'dislike' ? ' voted-down' : '');
        }
    };
    voteUp.addEventListener('click', (e) => { e.stopPropagation(); doVote('like'); });
    voteDown.addEventListener('click', (e) => { e.stopPropagation(); doVote('dislike'); });

    const authorEl = el('span', { className: 'author', onClick: (e) => { e.stopPropagation(); navigate('profile', { userId: post.user_id }); } }, post.author);
    const meta = el('div', { className: 'post-meta' }, 'par ', authorEl, ' · ', timeAgo(post.created_at));

    const titleEl = el('div', { className: 'post-title' }, post.title);
    const bodyEl = el('div', { className: 'post-snippet' }, post.body);
    const tagsEl = post.categories && post.categories.length ? el('div', { className: 'tags' }, ...post.categories.map(c => el('span', { className: 'tag' }, c))) : null;

    const commentsBtn = el('button', { className: 'action-chip', onClick: (e) => { e.stopPropagation(); navigate('post', { id: post.id }); } }, '💬 ', String(post.comment_count || 0), ' commentaires');

    const postBody = el('div', { className: 'post-body', onClick: () => navigate('post', { id: post.id }) },
        meta, titleEl
    );
    if (post.image_url) postBody.append(el('img', { className: 'post-thumb', src: post.image_url, alt: '', onClick: (e) => e.stopPropagation() }));
    postBody.append(bodyEl);
    if (tagsEl) postBody.append(tagsEl);
    const scoreChip = el('div', { className: 'post-score-chip' },
        el('button', { className: 'vote-arrow' + (post.myVote === 'like' ? ' voted-up' : ''), onClick: (e) => { e.stopPropagation(); doVote('like'); } }, '▲'),
        scoreEl,
        el('button', { className: 'vote-arrow down' + (post.myVote === 'dislike' ? ' voted-down' : ''), onClick: (e) => { e.stopPropagation(); doVote('dislike'); } }, '▼')
    );
    postBody.append(el('div', { className: 'post-actions' }, scoreChip, commentsBtn));

    return el('article', { className: 'post-card' },
        el('div', { className: 'vote-col' }, voteUp, scoreEl, voteDown),
        postBody
    );
}

async function renderPostPage(postId) {
    const wrapper = el('div', {});
    wrapper.append(el('div', { className: 'spinner' }, 'Chargement...'));

    let data;
    try { data = await api.getPost(postId); }
    catch (e) { wrapper.innerHTML = '<p style="color:#f87171;padding:16px">Erreur</p>'; return wrapper; }

    if (!data.success) {
        wrapper.innerHTML = '';
        wrapper.append(el('div', { style: { padding: '32px', textAlign: 'center', color: 'var(--text-muted)' } },
            'Post introuvable. ', el('button', { className: 'btn btn-ghost', onClick: () => navigate('home') }, 'Retour')
        ));
        return wrapper;
    }

    const post = data.post;
    const comments = data.comments || [];
    let pv = { likes: post.likes || 0, dislikes: post.dislikes || 0, myVote: post.myVote };
    wrapper.innerHTML = '';

    const isOwner = state.user && state.user.id === post.user_id;

    const postCard = el('div', { className: 'post-detail-card' });

    const headerEl = el('div', { className: 'pd-header' });
    const catColors = ['#ff4500','#0079d3','#46d160','#ff585b','#ffd635','#db0064','#7193ff','#ff66ac'];
    if (post.categories && post.categories.length) {
        const cat = post.categories[0];
        const av = el('div', { className: 'pd-cat-avatar' }, cat[0].toUpperCase());
        av.style.background = catColors[cat.charCodeAt(0) % catColors.length];
        const catInfo = el('div', {},
            el('div', { className: 'pd-cat-name', onClick: () => { state.activeCat = null; navigate('home'); } }, '# ' + cat),
            el('div', { className: 'pd-meta' }, el('span', { className: 'pd-author', onClick: () => navigate('profile', { userId: post.user_id }) }, post.author), ' · ' + timeAgo(post.created_at))
        );
        headerEl.append(av, catInfo);
    } else {
        headerEl.append(
            el('div', { className: 'pd-meta' }, el('span', { className: 'pd-author', onClick: () => navigate('profile', { userId: post.user_id }) }, post.author), ' · ' + timeAgo(post.created_at))
        );
    }
    const backBtn = el('button', { className: 'btn btn-ghost pd-back', onClick: () => navigate('home') }, '←');
    headerEl.prepend(backBtn);

    const titleEl = el('h1', { className: 'pd-title' }, post.title);

    const tagsEl = post.categories && post.categories.length
        ? el('div', { className: 'tags', style: { marginBottom: '10px' } }, ...post.categories.map(c => el('span', { className: 'tag' }, c)))
        : null;

    const bodyEl = el('div', { className: 'pd-body' }, post.body);
    const imgEl = post.image_url ? el('img', { className: 'pd-image', src: post.image_url, alt: '' }) : null;

    const scoreEl = el('span', { className: 'pd-score' + (pv.myVote === 'like' ? ' up' : pv.myVote === 'dislike' ? ' down' : '') }, String(pv.likes - pv.dislikes));
    const voteUp = el('button', { className: 'pd-vote-btn' + (pv.myVote === 'like' ? ' active-up' : '') }, '▲');
    const voteDown = el('button', { className: 'pd-vote-btn' + (pv.myVote === 'dislike' ? ' active-down' : '') }, '▼');

    const updateVote = (res, type) => {
        pv.likes = res.likes; pv.dislikes = res.dislikes;
        pv.myVote = res.action === 'removed' ? null : type;
        scoreEl.textContent = String(pv.likes - pv.dislikes);
        scoreEl.className = 'pd-score' + (pv.myVote === 'like' ? ' up' : pv.myVote === 'dislike' ? ' down' : '');
        voteUp.className = 'pd-vote-btn' + (pv.myVote === 'like' ? ' active-up' : '');
        voteDown.className = 'pd-vote-btn' + (pv.myVote === 'dislike' ? ' active-down' : '');
    };
    voteUp.addEventListener('click', async () => { if (!state.user) { navigate('login', { tab: 'login' }); return; } const res = await api.vote(postId, 'post', 'like'); if (res.success) updateVote(res, 'like'); });
    voteDown.addEventListener('click', async () => { if (!state.user) { navigate('login', { tab: 'login' }); return; } const res = await api.vote(postId, 'post', 'dislike'); if (res.success) updateVote(res, 'dislike'); });

    const commCountChip = el('button', { className: 'pd-action-chip' }, '💬 ' + comments.length + ' commentaires');

    const actionsBar = el('div', { className: 'pd-actions' },
        el('div', { className: 'pd-vote-row' }, voteUp, scoreEl, voteDown),
        commCountChip
    );

    if (isOwner) {
        actionsBar.append(
            el('button', { className: 'pd-action-chip', onClick: () => renderPostEdit() }, '✏️ Modifier'),
            el('button', { className: 'pd-action-chip danger', onClick: async () => { if (!confirm('Supprimer ?')) return; const res = await api.deletePost(postId); if (res.success) navigate('home'); } }, '🗑️ Supprimer')
        );
    }

    const postBodyEl = el('div', { className: 'pd-content' });
    function renderPostView() {
        postBodyEl.innerHTML = '';
        postBodyEl.append(titleEl);
        if (tagsEl) postBodyEl.append(tagsEl);
        if (imgEl) postBodyEl.append(imgEl);
        postBodyEl.append(bodyEl, actionsBar);
    }

    function renderPostEdit() {
        postBodyEl.innerHTML = '';
        const titleInput = el('input', { className: 'edit-input', value: post.title });
        const bodyInput = el('textarea', { className: 'edit-textarea', rows: '8' });
        bodyInput.value = post.body;
        const errEl = el('div', { className: 'form-err' });
        postBodyEl.append(titleInput, bodyInput, errEl,
            el('div', { style: { display: 'flex', gap: '8px', marginTop: '8px' } },
                el('button', { className: 'btn btn-primary', style: { fontSize: '13px' }, onClick: async () => {
                    const res = await api.updatePost(postId, titleInput.value.trim(), bodyInput.value.trim());
                    if (res.success) { post.title = titleInput.value.trim(); post.body = bodyInput.value.trim(); titleEl.textContent = post.title; bodyEl.textContent = post.body; renderPostView(); }
                    else errEl.textContent = res.message;
                } }, 'Enregistrer'),
                el('button', { className: 'btn btn-ghost', style: { fontSize: '13px' }, onClick: renderPostView }, 'Annuler')
            )
        );
    }

    renderPostView();
    postCard.append(headerEl, postBodyEl);
    wrapper.append(postCard);

    const commSec = el('div', { className: 'comments-section' });
    const commHeader = el('div', { className: 'comments-header' }, '💬 ' + comments.length + ' commentaire' + (comments.length !== 1 ? 's' : ''));
    commSec.append(commHeader);

    if (state.user) {
        const formWrap = el('div', { className: 'comm-form-wrap' });
        const ta = el('textarea', { className: 'comm-textarea', placeholder: 'Rejoindre la conversation...' });
        ta.rows = 1;
        ta.addEventListener('focus', () => { ta.rows = 4; formActions.style.display = 'flex'; });
        const errEl = el('div', { className: 'form-err', style: { padding: '0 12px' } });
        const cancelBtn = el('button', { className: 'btn btn-ghost', style: { fontSize: '13px' }, onClick: () => { ta.value = ''; ta.rows = 1; formActions.style.display = 'none'; errEl.textContent = ''; ta.blur(); } }, 'Annuler');
        const submitBtn = el('button', { className: 'btn btn-primary', style: { fontSize: '13px' }, onClick: async () => {
            if (!ta.value.trim()) { errEl.textContent = 'Commentaire vide'; return; }
            submitBtn.disabled = true;
            const res = await api.createComment(postId, ta.value.trim());
            submitBtn.disabled = false;
            if (res.success) { ta.value = ''; ta.rows = 1; formActions.style.display = 'none'; reloadComments(); }
            else errEl.textContent = res.message;
        } }, 'Commenter');
        const formActions = el('div', { className: 'comm-form-actions', style: { display: 'none' } }, cancelBtn, submitBtn);
        formWrap.append(ta, errEl, formActions);
        commSec.append(formWrap);
    } else {
        commSec.append(el('div', { className: 'comment-login-prompt' },
            el('button', { className: 'btn btn-outline', style: { fontSize: '13px', padding: '5px 14px' }, onClick: () => navigate('login', { tab: 'login' }) }, 'Connectez-vous'), ' pour commenter'
        ));
    }

    const commListEl = el('div', {});
    commSec.append(commListEl);
    wrapper.append(commSec);

    function renderComments(list) {
        commListEl.innerHTML = '';
        commHeader.textContent = '💬 ' + list.length + ' commentaire' + (list.length !== 1 ? 's' : '');
        commCountChip.textContent = '💬 ' + list.length + ' commentaires';
        if (!list.length) { commListEl.append(el('div', { style: { padding: '24px 16px', color: 'var(--text-muted)', fontSize: '14px' } }, 'Aucun commentaire. Soyez le premier !')); return; }
        list.forEach(c => commListEl.append(renderCommentItem(c, reloadComments)));
    }

    async function reloadComments() {
        const d = await api.getPost(postId);
        if (d.success) renderComments(d.comments || []);
    }
    renderComments(comments);
    return wrapper;
}

function renderCommentItem(c, reload) {
    const isMine = state.user && state.user.id === c.user_id;
    const item = el('div', { className: 'comment-item' });
    const avatarEl = el('div', { className: 'comment-avatar' }, c.author[0].toUpperCase());
    const catColors = ['#ff4500','#0079d3','#46d160','#ff585b','#ffd635','#db0064','#7193ff','#ff66ac'];
    avatarEl.style.background = catColors[c.author.charCodeAt(0) % catColors.length];

    const meta = el('div', { className: 'comment-meta' });
    const authorEl = el('span', { className: 'comment-author', onClick: () => navigate('profile', { userId: c.user_id }) }, c.author);
    meta.append(authorEl, ' · ', timeAgo(c.created_at));
    if (c.updated_at && c.updated_at !== c.created_at) meta.append(el('span', { style: { fontSize: '11px', color: 'var(--text-faint)', marginLeft: '4px' } }, '(modifié)'));

    const bodyEl = el('div', { className: 'comment-body' }, c.content);
    const voteUp = el('button', { className: 'vote-inline' + (c.myVote === 'like' ? ' active-like' : '') }, '▲ ' + (c.likes || 0));
    const voteDown = el('button', { className: 'vote-inline' + (c.myVote === 'dislike' ? ' active-dislike' : '') }, '▼ ' + (c.dislikes || 0));

    const doVote = async (type) => {
        if (!state.user) { navigate('login', { tab: 'login' }); return; }
        const res = await api.vote(c.id, 'comment', type);
        if (res.success) {
            c.myVote = res.action === 'removed' ? null : type;
            c.likes = res.likes; c.dislikes = res.dislikes;
            voteUp.className = 'vote-inline' + (c.myVote === 'like' ? ' active-like' : '');
            voteDown.className = 'vote-inline' + (c.myVote === 'dislike' ? ' active-dislike' : '');
            voteUp.textContent = '▲ ' + c.likes;
            voteDown.textContent = '▼ ' + c.dislikes;
        }
    };
    voteUp.addEventListener('click', () => doVote('like'));
    voteDown.addEventListener('click', () => doVote('dislike'));

    const acts = el('div', { className: 'ci-actions' },
        el('div', { className: 'ci-vote-row' },
            el('button', { className: 'ci-vote' + (c.myVote === 'like' ? ' active-up' : ''), onClick: () => doVote('like') }, '▲'),
            el('span', { className: 'ci-score' + (c.myVote === 'like' ? ' up' : c.myVote === 'dislike' ? ' down' : '') }, String((c.likes||0)-(c.dislikes||0))),
            el('button', { className: 'ci-vote' + (c.myVote === 'dislike' ? ' active-down' : ''), onClick: () => doVote('dislike') }, '▼')
        ),
        el('button', { className: 'ci-chip' }, '💬 Répondre')
    );

    if (isMine) {
        const editBtn = el('button', { className: 'ci-chip' }, '✏️ Modifier');
        const delBtn = el('button', { className: 'ci-chip danger' }, '🗑️ Supprimer');
        delBtn.addEventListener('click', async () => { if (!confirm('Supprimer ?')) return; const res = await api.deleteComment(c.id); if (res.success) reload(); });
        let editing = false;
        editBtn.addEventListener('click', () => {
            if (editing) return; editing = true;
            bodyEl.style.display = 'none'; editBtn.style.display = 'none';
            const ta = el('textarea', { className: 'comm-textarea', style: { minHeight: '60px', marginTop: '8px' } });
            ta.value = c.content;
            const errEl = el('div', { className: 'form-err' });
            const okBtn = el('button', { className: 'btn btn-primary', style: { fontSize: '12px', padding: '4px 12px' }, onClick: async () => {
                const res = await api.updateComment(c.id, ta.value.trim());
                if (res.success) { c.content = ta.value.trim(); reload(); }
                else errEl.textContent = res.message;
            } }, 'Enregistrer');
            const cancelBtn = el('button', { className: 'btn btn-ghost', style: { fontSize: '12px', padding: '4px 12px' }, onClick: () => {
                editing = false; editForm.remove(); bodyEl.style.display = ''; editBtn.style.display = '';
            } }, 'Annuler');
            const editForm = el('div', {}, ta, errEl, el('div', { style: { display: 'flex', gap: '8px', marginTop: '6px' } }, okBtn, cancelBtn));
            item.insertBefore(editForm, acts);
        });
        acts.append(editBtn, delBtn);
    }

    const avatarCol = el('div', { className: 'ci-avatar-col' }, avatarEl, el('div', { className: 'ci-thread-line' }));
    const right = el('div', { className: 'ci-right' }, meta, bodyEl, acts);
    item.className = 'ci-wrap';
    item.append(avatarCol, right);
    return item;
}

function renderLoginPage(initialTab = 'login') {
    let activeTab = initialTab;
    const wrapper = el('div', { style: { maxWidth: '460px', margin: '40px auto' } });
    const container = el('div', { className: 'form-card', style: { padding: '0', overflow: 'hidden' } });
    const loginBtn = el('button', { className: 'auth-tab' + (activeTab === 'login' ? ' active' : ''), onClick: () => switchTab('login') }, 'Connexion');
    const regBtn = el('button', { className: 'auth-tab' + (activeTab === 'register' ? ' active' : ''), onClick: () => switchTab('register') }, 'Inscription');
    const formWrap = el('div', { style: { padding: '28px' } });
    container.append(el('div', { className: 'auth-tabs' }, loginBtn, regBtn), formWrap);
    wrapper.append(container);

    function switchTab(tab) {
        activeTab = tab;
        loginBtn.className = 'auth-tab' + (tab === 'login' ? ' active' : '');
        regBtn.className = 'auth-tab' + (tab === 'register' ? ' active' : '');
        renderForm();
    }

    function renderForm() {
        formWrap.innerHTML = '';
        if (activeTab === 'login') {
            const u = el('input', { type: 'text', placeholder: 'Pseudo' });
            const p = el('input', { type: 'password', placeholder: 'Mot de passe' });
            const errEl = el('div', { className: 'form-err' });
            const btn = el('button', { className: 'btn btn-primary', style: { width: '100%', marginTop: '8px' }, onClick: async () => {
                errEl.textContent = ''; btn.disabled = true; btn.textContent = 'Connexion...';
                const res = await api.login(u.value, p.value);
                btn.disabled = false; btn.textContent = 'Se connecter';
                if (res.success) { state.user = res.user; navigate('home'); }
                else errEl.textContent = res.message;
            } }, 'Se connecter');
            formWrap.append(
                el('div', { className: 'form-group' }, el('label', {}, 'Pseudo'), u),
                el('div', { className: 'form-group' }, el('label', {}, 'Mot de passe'), p),
                errEl, btn,
                el('div', { style: { textAlign: 'center', marginTop: '14px', fontSize: '13px', color: 'var(--text-muted)' } }, 'Pas de compte ? ', el('button', { className: 'link-btn', onClick: () => switchTab('register') }, "S'inscrire"))
            );
        } else {
            const u = el('input', { type: 'text', placeholder: 'Pseudo' });
            const e = el('input', { type: 'email', placeholder: 'votre@email.com' });
            const p = el('input', { type: 'password', placeholder: 'Au moins 6 caractères' });
            const c = el('input', { type: 'password', placeholder: 'Répéter le mot de passe' });
            const errEl = el('div', { className: 'form-err' });
            const btn = el('button', { className: 'btn btn-primary', style: { width: '100%', marginTop: '8px' }, onClick: async () => {
                errEl.textContent = ''; btn.disabled = true; btn.textContent = 'Inscription...';
                const res = await api.register(u.value, e.value, p.value, c.value);
                btn.disabled = false; btn.textContent = 'Créer un compte';
                if (res.success) { switchTab('login'); errEl.className = 'form-ok'; errEl.textContent = 'Compte créé ! Connectez-vous.'; }
                else errEl.textContent = res.message;
            } }, 'Créer un compte');
            formWrap.append(
                el('div', { className: 'form-group' }, el('label', {}, 'Pseudo'), u),
                el('div', { className: 'form-group' }, el('label', {}, 'Email'), e),
                el('div', { className: 'form-group' }, el('label', {}, 'Mot de passe'), p),
                el('div', { className: 'form-group' }, el('label', {}, 'Confirmer'), c),
                errEl, btn,
                el('div', { style: { textAlign: 'center', marginTop: '14px', fontSize: '13px', color: 'var(--text-muted)' } }, 'Déjà un compte ? ', el('button', { className: 'link-btn', onClick: () => switchTab('login') }, 'Se connecter'))
            );
        }
    }
    renderForm();
    return wrapper;
}

function renderNewPostPage() {
    if (!state.user) { navigate('login', { tab: 'login' }); return el('div', {}); }
    const selectedCats = new Set();
    const errEl = el('div', { className: 'form-err' });
    const titleInput = el('input', { type: 'text', placeholder: 'Titre du post' });
    const bodyInput = el('textarea', { placeholder: 'Rédigez votre post...', rows: '8' });
    const imageInput = el('input', { type: 'file', accept: '.jpg,.jpeg,.png,.gif' });
    const catGrid = el('div', { className: 'cat-grid' });
    state.categories.forEach(c => {
        const chip = el('div', { className: 'cat-chip' }, c.name);
        chip.addEventListener('click', () => { if (selectedCats.has(c.id)) { selectedCats.delete(c.id); chip.classList.remove('selected'); } else { selectedCats.add(c.id); chip.classList.add('selected'); } });
        catGrid.append(chip);
    });
    const submitBtn = el('button', { className: 'btn btn-primary', onClick: async () => {
        errEl.textContent = '';
        if (!titleInput.value.trim()) { errEl.textContent = 'Titre requis'; return; }
        if (!selectedCats.size) { errEl.textContent = 'Sélectionnez au moins une catégorie'; return; }
        submitBtn.disabled = true; submitBtn.textContent = 'Publication...';
        const fd = new FormData();
        fd.append('title', titleInput.value.trim());
        fd.append('body', bodyInput.value.trim());
        selectedCats.forEach(id => fd.append('categories', id));
        if (imageInput.files[0]) fd.append('image', imageInput.files[0]);
        const res = await api.createPost(fd);
        submitBtn.disabled = false; submitBtn.textContent = 'Publier';
        if (res.success) navigate('post', { id: res.postId });
        else errEl.textContent = res.message;
    } }, 'Publier');

    return el('div', {},
        el('button', { className: 'btn btn-ghost', style: { marginBottom: '14px', fontSize: '13px' }, onClick: () => navigate('home') }, '← Retour'),
        el('div', { className: 'form-card' },
            el('h2', {}, '✏️ Créer un post'),
            el('div', { className: 'form-group' }, el('label', {}, 'Titre *'), titleInput),
            el('div', { className: 'form-group' }, el('label', {}, 'Catégories * (au moins une)'), catGrid),
            el('div', { className: 'form-group' }, el('label', {}, 'Contenu'), bodyInput),
            el('div', { className: 'form-group' }, el('label', {}, 'Image (JPEG/PNG/GIF, max 20 Mo)'), imageInput),
            errEl,
            el('div', { style: { display: 'flex', gap: '10px', marginTop: '8px' } },
                el('button', { className: 'btn btn-ghost', onClick: () => navigate('home') }, 'Annuler'),
                submitBtn
            )
        )
    );
}

async function renderProfilePage(userId) {
    const wrapper = el('div', {});
    wrapper.append(el('div', { className: 'spinner' }, 'Chargement...'));

    let data;
    try { data = await api.getProfile(userId); }
    catch (e) { wrapper.innerHTML = '<p style="color:#f87171;padding:16px">Profil introuvable</p>'; return wrapper; }

    if (!data.success) { wrapper.innerHTML = '<p style="padding:32px;text-align:center;color:var(--text-muted)">Profil introuvable</p>'; return wrapper; }

    const { user: u, posts, comments } = data;
    wrapper.innerHTML = '';
    wrapper.append(el('button', { className: 'btn btn-ghost', style: { marginBottom: '14px', fontSize: '13px' }, onClick: () => navigate('home') }, '← Retour'));

    const profileHeader = el('div', { className: 'profile-header' });
    profileHeader.append(el('div', { className: 'profile-banner' }));
    const info = el('div', { className: 'profile-info' });
    info.append(el('div', { className: 'profile-avatar' }, u.name[0].toUpperCase()));
    const infoText = el('div', {});
    infoText.append(el('div', { className: 'profile-name' }, u.name));
    infoText.append(el('div', { style: { color: 'var(--text-muted)', fontSize: '13px' } }, 'Membre depuis ' + timeAgo(u.created_at)));
    infoText.append(el('div', { className: 'profile-stats' },
        el('div', { className: 'profile-stat' }, el('strong', {}, String(posts.length)), el('span', {}, 'Posts')),
        el('div', { className: 'profile-stat' }, el('strong', {}, String(comments.length)), el('span', {}, 'Commentaires'))
    ));
    info.append(infoText);
    profileHeader.append(info);
    wrapper.append(profileHeader);

    const tabsBar = el('div', { className: 'tabs-bar' });
    const postsBtn = el('button', { className: 'tab-btn active' }, '📝 Posts (' + posts.length + ')');
    const commBtn = el('button', { className: 'tab-btn' }, '💬 Commentaires (' + comments.length + ')');
    tabsBar.append(postsBtn, commBtn);
    const contentEl = el('div', {});
    wrapper.append(tabsBar, contentEl);

    function showPosts() {
        postsBtn.className = 'tab-btn active'; commBtn.className = 'tab-btn';
        contentEl.innerHTML = '';
        if (!posts.length) { contentEl.append(el('div', { className: 'empty-state' }, el('div', { className: 'empty-icon' }, '📭'), el('p', {}, 'Aucun post'))); return; }
        posts.forEach(p => contentEl.append(renderPostCard(p)));
    }
    function showComments() {
        commBtn.className = 'tab-btn active'; postsBtn.className = 'tab-btn';
        contentEl.innerHTML = '';
        if (!comments.length) { contentEl.append(el('div', { className: 'empty-state' }, el('div', { className: 'empty-icon' }, '💬'), el('p', {}, 'Aucun commentaire'))); return; }
        comments.forEach(c => {
            const item = el('div', { style: { background: 'var(--bg2)', border: '1px solid var(--border)', borderRadius: 'var(--radius)', padding: '14px 16px', marginBottom: '8px' } });
            item.append(
                el('div', { style: { fontSize: '12px', color: 'var(--text-muted)', marginBottom: '6px', cursor: 'pointer' }, onClick: () => navigate('post', { id: c.post_id }) },
                    '📌 ', el('span', { style: { color: 'var(--blue)', fontWeight: '700' } }, c.post_title || 'Post #' + c.post_id)
                ),
                el('div', { style: { fontSize: '14px', lineHeight: '1.5' } }, c.content),
                el('div', { style: { fontSize: '12px', color: 'var(--text-faint)', marginTop: '6px' } }, timeAgo(c.created_at))
            );
            contentEl.append(item);
        });
    }
    postsBtn.addEventListener('click', showPosts);
    commBtn.addEventListener('click', showComments);
    showPosts();
    return wrapper;
}

async function handleLogout() { await api.logout(); state.user = null; navigate('home'); }

async function render() {
    const app = document.getElementById('app');
    app.innerHTML = '';

    if (state.user === undefined) {
        app.append(el('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh', color: 'var(--text-muted)' } }, 'Chargement...'));
        return;
    }

    app.append(renderTopbar());

    const body = el('div', { className: 'app-body' });
    const showSidebar = ['home', 'post', 'profile', 'new-post'].includes(state.page);
    if (showSidebar) body.append(renderLeftSidebar());

    const main = el('main', { className: 'main-content', style: showSidebar ? '' : 'margin-left:0;max-width:700px;margin:0 auto' });
    body.append(main);

    const showRightSidebar = state.page === 'home';
    let rightSidebarEl = null;
    if (showRightSidebar) {
        rightSidebarEl = el('aside', { className: 'right-sidebar' });
        body.append(rightSidebarEl);
    }

    app.append(body);

    app.append(el('footer', { className: 'app-footer' }, '© 3Chan — Tous droits réservés'));

    switch (state.page) {
        case 'login': main.append(renderLoginPage(state.pageData.tab || 'login')); break;
        case 'post': main.append(await renderPostPage(state.pageData.id)); break;
        case 'new-post': main.append(renderNewPostPage()); break;
        case 'profile': main.append(await renderProfilePage(state.pageData.userId)); break;
        default: main.append(await renderHomePage());
    }

    if (rightSidebarEl) {
        renderRightSidebar().then(sb => {
            rightSidebarEl.replaceWith(sb);
        });
    }
}

async function init() {
    await render();
    try {
        const [meData, catData, postsData] = await Promise.all([api.getMe(), api.getCategories(), api.getPosts()]);
        state.user = meData.user || null;
        state.categories = catData.categories || [];
        state.totalPosts = postsData.total || 0;
    } catch (e) { state.user = null; }
    render();
}

init();
