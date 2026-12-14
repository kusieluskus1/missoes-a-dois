// Backend real: Firebase Auth (e-mail/senha) + Cloud Firestore.
const V = '10.12.2';
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export async function createFirebaseBackend(config) {
  const { initializeApp } = await import(`https://www.gstatic.com/firebasejs/${V}/firebase-app.js`);
  const A = await import(`https://www.gstatic.com/firebasejs/${V}/firebase-auth.js`);
  const F = await import(`https://www.gstatic.com/firebasejs/${V}/firebase-firestore.js`);

  const app = initializeApp(config);
  const auth = A.getAuth(app);
  let db;
  try {
    db = F.initializeFirestore(app, {
      localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() })
    });
  } catch {
    db = F.getFirestore(app);
  }

  let uid = null;
  let coupleId = null;
  let busy = false; // evita corrida entre cadastro e onAuthStateChanged
  let redirectError = '';
  let verifier = null;
  let confirmation = null;
  auth.languageCode = 'pt-BR';

  const cref = (...p) => F.collection(db, 'couples', coupleId, ...p);
  const dref = (...p) => F.doc(db, 'couples', coupleId, ...p);

  async function loadProfile(u) {
    const ref = F.doc(db, 'users', u.uid);
    const snap = await F.getDoc(ref);
    let p = snap.exists() ? snap.data() : null;
    if (!p) {
      p = { name: u.displayName || (u.email ? u.email.split('@')[0] : ''), coupleId: null };
      await F.setDoc(ref, p);
    }
    uid = u.uid;
    coupleId = p.coupleId || null;
    return { uid: u.uid, name: p.name, coupleId, avatar: p.avatar || null, places: p.places || {} };
  }

  function friendly(e) {
    const c = e?.code || '';
    if (c.includes('invalid-credential') || c.includes('wrong-password') || c.includes('user-not-found')) return 'E-mail ou senha incorretos.';
    if (c.includes('email-already-in-use')) return 'Esse e-mail já tem conta. Use "Entrar".';
    if (c.includes('weak-password')) return 'A senha precisa ter pelo menos 6 caracteres.';
    if (c.includes('invalid-email')) return 'E-mail inválido.';
    if (c.includes('network')) return 'Sem conexão com a internet.';
    if (c.includes('permission-denied')) return 'Sem permissão. Confira as regras do Firestore (LEIA-ME, passo 1).';
    if (c.includes('popup-closed-by-user') || c.includes('cancelled-popup-request')) return 'Login cancelado.';
    if (c.includes('unauthorized-domain')) return `Este site não está autorizado no Firebase. Adicione "${location.hostname}" em Authentication → Configurações → Domínios autorizados.`;
    if (c.includes('operation-not-allowed')) return 'Este método de login não está ativado no Firebase (Authentication → Método de login).';
    if (c.includes('billing-not-enabled')) return 'O login por SMS exige o plano Blaze do Firebase. Use e-mail ou Google, ou ative o Blaze.';
    if (c.includes('invalid-phone-number')) return 'Número inválido. Use DDD + número, ex: (11) 91234-5678.';
    if (c.includes('too-many-requests') || c.includes('quota-exceeded')) return 'Muitas tentativas. Espere alguns minutos e tente de novo.';
    if (c.includes('invalid-verification-code')) return 'Código incorreto. Confira o SMS.';
    if (c.includes('code-expired')) return 'O código expirou. Peça um novo.';
    if (c.includes('captcha-check-failed')) return 'Falha na verificação anti-robô. Recarregue a página e tente de novo.';
    if (c.includes('account-exists-with-different-credential')) return 'Esse e-mail já tem conta com outro método. Entre pelo método que usou da primeira vez.';
    return e?.message || 'Algo deu errado.';
  }
  const wrap = fn => async (...a) => { try { return await fn(...a); } catch (e) { throw new Error(friendly(e)); } };

  return {
    mode: 'firebase',

    onAuth(cb) {
      // Conclui um login com Google que tenha usado redirecionamento (quando o popup é bloqueado).
      A.getRedirectResult(auth).catch(e => { redirectError = friendly(e); });
      A.onAuthStateChanged(auth, async u => {
        if (busy) return;
        if (!u) { uid = null; coupleId = null; return cb(null); }
        try { cb(await loadProfile(u)); } catch (e) { console.error(e); cb(null); }
      });
    },

    signUp: wrap(async (name, email, pw) => {
      busy = true;
      try {
        const c = await A.createUserWithEmailAndPassword(auth, email, pw);
        await A.updateProfile(c.user, { displayName: name });
        await F.setDoc(F.doc(db, 'users', c.user.uid), { name, coupleId: null });
        return await loadProfile(c.user);
      } finally { busy = false; }
    }),

    signIn: wrap(async (email, pw) => {
      busy = true;
      try {
        const c = await A.signInWithEmailAndPassword(auth, email, pw);
        return await loadProfile(c.user);
      } finally { busy = false; }
    }),

    resetPassword: wrap(async email => A.sendPasswordResetEmail(auth, email)),

    takeRedirectError() { const e = redirectError; redirectError = ''; return e; },

    signInGoogle: wrap(async () => {
      const provider = new A.GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      busy = true;
      try {
        const c = await A.signInWithPopup(auth, provider);
        return await loadProfile(c.user);
      } catch (e) {
        const code = e?.code || '';
        if (code.includes('popup-blocked') || code.includes('operation-not-supported-in-this-environment')) {
          busy = false;
          await A.signInWithRedirect(auth, provider); // a página sai e volta já logada
          return null;
        }
        throw e;
      } finally { busy = false; }
    }),

    sendPhoneCode: wrap(async (phone, containerId) => {
      if (!verifier) {
        const box = document.getElementById(containerId);
        box.innerHTML = '<div></div>';
        verifier = new A.RecaptchaVerifier(auth, box.firstChild, { size: 'invisible' });
      }
      try {
        confirmation = await A.signInWithPhoneNumber(auth, phone, verifier);
      } catch (e) {
        try { verifier.clear(); } catch {}
        verifier = null;
        throw e;
      }
    }),

    confirmPhoneCode: wrap(async code => {
      if (!confirmation) throw new Error('Peça o código de novo.');
      busy = true;
      try {
        const c = await confirmation.confirm(code);
        return await loadProfile(c.user);
      } finally { busy = false; }
    }),

    async setMyName(name) {
      await F.setDoc(F.doc(db, 'users', uid), { name }, { merge: true });
    },

    signOut: () => A.signOut(auth),

    createCouple: wrap(async name => {
      let code;
      for (let i = 0; i < 10; i++) {
        code = Array.from({ length: 6 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('');
        const s = await F.getDoc(F.doc(db, 'couples', code));
        if (!s.exists()) break;
      }
      await F.setDoc(F.doc(db, 'couples', code), {
        members: [uid], names: { [uid]: name }, createdAt: Date.now()
      });
      await F.setDoc(F.doc(db, 'users', uid), { coupleId: code }, { merge: true });
      coupleId = code;
      return code;
    }),

    joinCouple: wrap(async (code, name) => {
      code = code.trim().toUpperCase();
      const ref = F.doc(db, 'couples', code);
      const s = await F.getDoc(ref);
      if (!s.exists()) throw new Error('Código não encontrado. Confira as letras.');
      const d = s.data();
      if (!d.members.includes(uid)) {
        if (d.members.length >= 2) throw new Error('Esse casal já tem duas pessoas.');
        await F.updateDoc(ref, { members: F.arrayUnion(uid), [`names.${uid}`]: name });
      }
      await F.setDoc(F.doc(db, 'users', uid), { coupleId: code }, { merge: true });
      coupleId = code;
      return code;
    }),

    // Sai do casal atual: remove você da lista de membros. A outra pessoa continua com o código e pode convidar alguém novo.
    leaveCouple: wrap(async () => {
      if (!coupleId) return;
      const id = coupleId;
      await F.updateDoc(F.doc(db, 'couples', id), {
        members: F.arrayRemove(uid),
        [`names.${uid}`]: F.deleteField(),
        [`avatars.${uid}`]: F.deleteField()
      });
      await F.setDoc(F.doc(db, 'users', uid), { coupleId: null }, { merge: true });
      coupleId = null;
    }),

    // Salva o personagem no seu perfil (para levar a outros casais) e no casal atual (para o outro ver).
    setAvatar: wrap(async av => {
      await F.setDoc(F.doc(db, 'users', uid), { avatar: av }, { merge: true });
      if (coupleId) await F.updateDoc(F.doc(db, 'couples', coupleId), { [`avatars.${uid}`]: av });
    }),

    // Endereços salvos (Casa, Trabalho): ficam no seu perfil, só você vê.
    setPlaces: wrap(async places => {
      await F.setDoc(F.doc(db, 'users', uid), { places }, { merge: true });
    }),

    subCouple(cb) {
      return F.onSnapshot(F.doc(db, 'couples', coupleId), s => s.exists() && cb(s.data()), e => console.error(e));
    },

    subLocations(cb) {
      return F.onSnapshot(cref('locations'), qs => {
        const o = {}; qs.forEach(d => { o[d.id] = d.data(); }); cb(o);
      }, e => console.error(e));
    },

    setLocation(loc) {
      return F.setDoc(dref('locations', uid), { ...loc, updatedAt: Date.now() });
    },

    subMessages(cb) {
      const q = F.query(cref('messages'), F.orderBy('ts', 'desc'), F.limit(250));
      return F.onSnapshot(q, qs => {
        const arr = []; qs.forEach(d => arr.push({ id: d.id, ...d.data() })); cb(arr.reverse());
      }, e => console.error(e));
    },

    sendMessage(m) {
      return F.addDoc(cref('messages'), { ...m, from: uid, ts: Date.now() });
    },

    subMissions(cb) {
      const q = F.query(cref('missions'), F.orderBy('createdAt', 'desc'), F.limit(400));
      return F.onSnapshot(q, qs => {
        const arr = []; qs.forEach(d => arr.push({ id: d.id, ...d.data() })); cb(arr);
      }, e => console.error(e));
    },

    async createMission(m) {
      const r = await F.addDoc(cref('missions'), m);
      return r.id;
    },

    updateMission(id, patch) {
      return F.updateDoc(dref('missions', id), patch);
    },

    async updateName(name) {
      await F.setDoc(F.doc(db, 'users', uid), { name }, { merge: true });
      await F.updateDoc(F.doc(db, 'couples', coupleId), { [`names.${uid}`]: name });
    }
  };
}
