// ── LOGIN — runs immediately, before anything else ────────────────────────────
const _LC=['0522a55e2d5f0993a3d66d28864b2862a7218a75ea7968b075333434404485c3',
           '7dc632db219fbc5dc7421a7d5cbeba14d87be9302c6d4c119b51fb2099596182'];
(function(){
  try{
    const s=localStorage.getItem('_lauth');
    const e=_LC[0].slice(0,16)+_LC[1].slice(0,16);
    if(!s||s!==e) document.getElementById('login-screen').classList.add('visible');
  } catch(_){ document.getElementById('login-screen').classList.add('visible'); }
})();
async function _lh(s){
  const b=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s));
  return Array.from(new Uint8Array(b)).map(x=>x.toString(16).padStart(2,'0')).join('');
}
async function doLogin(){
  const u=(document.getElementById('login-user').value||'').trim();
  const p=document.getElementById('login-pass').value||'';
  const err=document.getElementById('login-error');
  if(!u||!p){err.textContent='Completa todos los campos.';return;}
  const[hu,hp]=await Promise.all([_lh(u),_lh(p)]);
  if(hu===_LC[0]&&hp===_LC[1]){
    localStorage.setItem('_lauth',hu.slice(0,16)+hp.slice(0,16));
    document.getElementById('login-screen').classList.remove('visible');
  } else {
    err.textContent='Usuario o contraseña incorrectos.';
    document.getElementById('login-pass').value='';
    document.getElementById('login-pass').focus();
  }
}
function doLogout(){
  localStorage.removeItem('_lauth');
  document.getElementById('login-screen').classList.add('visible');
  document.getElementById('login-user').value='';
  document.getElementById('login-pass').value='';
  document.getElementById('login-error').textContent='';
}
document.getElementById('login-pass').addEventListener('keydown',e=>{if(e.key==='Enter')doLogin();});
document.getElementById('login-user').addEventListener('keydown',e=>{if(e.key==='Enter')document.getElementById('login-pass').focus();});
// ── END LOGIN ─────────────────────────────────────────────────────────────────
// ══ STATE (SAVED) ══
// Data structure per sub-course:
//   students: [{ id, name, group }]           ← shared across all evals
//   evals: [{ id, name, criteria:[], groupScores:{grp:{idx:val, __final}} }]
//   activeEvalIdx: number
// ══════════════════════════════════════════════════════════════════════════════

// ── TOASTS NO BLOQUEANTES Y MODAL DE CONFIRMACIÓN UNIFICADO ───────────────────
function showToast(message, type = 'info', duration = 3800) {
  try {
    let container = document.getElementById('app-toast-container');
    if (!container) {
      container = document.createElement('div');
      container.id = 'app-toast-container';
      document.body.appendChild(container);
    }
    const icons = {
      success: 'fa-solid fa-circle-check',
      error: 'fa-solid fa-circle-xmark',
      warning: 'fa-solid fa-triangle-exclamation',
      info: 'fa-solid fa-circle-info'
    };
    const toast = document.createElement('div');
    toast.className = 'app-toast toast-' + (icons[type] ? type : 'info');
    const icon = document.createElement('i');
    icon.className = 'app-toast-icon ' + (icons[type] || icons.info);
    const body = document.createElement('div');
    body.className = 'app-toast-body';
    body.textContent = String(message || '');
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'app-toast-close';
    closeBtn.title = 'Cerrar';
    closeBtn.innerHTML = '<i class="fa-solid fa-xmark"></i>';
    const dismiss = () => {
      toast.classList.remove('visible');
      setTimeout(() => { if (toast.parentNode) toast.remove(); }, 220);
    };
    closeBtn.onclick = dismiss;
    toast.appendChild(icon);
    toast.appendChild(body);
    toast.appendChild(closeBtn);
    container.appendChild(toast);
    requestAnimationFrame(() => toast.classList.add('visible'));
    if (duration > 0) setTimeout(dismiss, duration);
  } catch (_) {}
}

let _confirmModalResolver = null;
function showConfirmModal(message, opts = {}) {
  return new Promise(resolve => {
    const ov = document.getElementById('app-confirm-modal-overlay');
    if (!ov) {
      resolve(false);
      return;
    }
    if (_confirmModalResolver) {
      const prev = _confirmModalResolver;
      _confirmModalResolver = null;
      prev(false);
    }
    _confirmModalResolver = resolve;
    const titleEl = document.getElementById('app-confirm-title-text');
    const msgEl = document.getElementById('app-confirm-message');
    const cancelBtn = document.getElementById('app-confirm-cancel');
    const okBtn = document.getElementById('app-confirm-ok');
    if (titleEl) titleEl.textContent = opts.title || 'Confirmar acción';
    if (msgEl) msgEl.textContent = String(message || '');
    if (cancelBtn) cancelBtn.textContent = opts.cancelText || 'Cancelar';
    if (okBtn) {
      okBtn.textContent = opts.confirmText || 'Confirmar';
      okBtn.style.background = opts.danger ? '#dc2626' : '';
    }
    const finish = val => {
      ov.classList.remove('show');
      document.removeEventListener('keydown', onKey);
      ov.removeEventListener('click', onBackdrop);
      if (cancelBtn) cancelBtn.onclick = null;
      if (okBtn) okBtn.onclick = null;
      if (_confirmModalResolver === resolve) _confirmModalResolver = null;
      resolve(val);
    };
    const onKey = e => {
      if (e.key === 'Escape') { e.preventDefault(); finish(false); }
      else if (e.key === 'Enter' && document.activeElement !== cancelBtn) { e.preventDefault(); finish(true); }
    };
    const onBackdrop = e => { if (e.target === ov) finish(false); };
    if (cancelBtn) cancelBtn.onclick = () => finish(false);
    if (okBtn) okBtn.onclick = () => finish(true);
    ov.addEventListener('click', onBackdrop);
    document.addEventListener('keydown', onKey);
    ov.classList.add('show');
    if (okBtn) setTimeout(() => okBtn.focus(), 20);
  });
}

let state = (window.__SAVED_STATE__ || {"courses":[],"data":{},"activeCourse":null,"activeGroup":"all","criteriaGroup":"1","editMode":false,"avatarDataUrl":null,"syncGroups":false, "calcConfig":[{"name":"T1","pct":20},{"name":"T2","pct":35},{"name":"T3","pct":45}]});
state.calcMode = false;
state.studentSearch = '';
if (!state.gsheetWebhookUrl) {
  state.gsheetWebhookUrl = localStorage.getItem('gsheet_webhook_url') || 'https://script.google.com/macros/s/AKfycbwCQgPnD58AAyq4fAA0bpMM_SNeTmVLXB5Ak08eZkjvSTTM4FfTgF5_wp0aUVh618UdvQ/exec';
}
if (!state.gsheetSheetUrl) {
  state.gsheetSheetUrl = localStorage.getItem('gsheet_sheet_url') || '';
}
if (state.gsheetAutoSync === undefined) {
  state.gsheetAutoSync = true;
}

let hasUnsavedChanges = false;
let autosaveTimer = null;

function sanitizeStudentGroups(targetState) {
  const st = targetState || state;
  if (!st || !st.data) return;
  Object.values(st.data).forEach(d => {
    if (d && Array.isArray(d.students)) {
      d.students.forEach(s => {
        const g = String(s.group || '').trim();
        if (g === 'Sin grupo' || g === '—' || g === '-' || g.toLowerCase() === 'sin grupo') {
          s.group = '';
        }
        if (s.evalGroups) {
          Object.keys(s.evalGroups).forEach(k => {
            const eg = String(s.evalGroups[k] || '').trim();
            if (eg === 'Sin grupo' || eg === '—' || eg === '-' || eg.toLowerCase() === 'sin grupo') {
              s.evalGroups[k] = '';
            }
          });
        }
      });
    }
  });
}
sanitizeStudentGroups();

function countAllStudents(targetState) {
  const st = targetState || state;
  let count = 0;
  if (!st || !st.courses || !st.data) return 0;
  (st.courses || []).forEach(g => {
    (g.sub || []).forEach(s => {
      const d = st.data[s.id];
      if (d && d.students) {
        count += d.students.filter(item => !item._sep).length;
      }
    });
  });
  return count;
}

function countAllScores(targetState) {
  const st = targetState || state;
  let count = 0;
  if (!st || !st.courses || !st.data) return 0;
  (st.courses || []).forEach(g => {
    (g.sub || []).forEach(s => {
      const d = st.data[s.id];
      if (d) {
        (d.students || []).forEach(stItem => {
          if (stItem.evalNotes) {
            Object.values(stItem.evalNotes).forEach(v => {
              if (v !== null && v !== undefined && v !== '' && v !== '—') count++;
            });
          }
        });
        (d.evals || []).forEach(ev => {
          if (ev.groupScores) {
            Object.values(ev.groupScores).forEach(grp => {
              if (grp && typeof grp === 'object') {
                if (grp.__final !== undefined && grp.__final !== null && grp.__final !== '—') count++;
                Object.keys(grp).forEach(k => {
                  if (k !== '__final' && grp[k] !== null && grp[k] !== undefined && grp[k] !== '' && grp[k] !== '—') count++;
                });
              }
            });
          }
        });
      }
    });
  });
  return count;
}

function sanitizeStateForStorage(srcState) {
  try {
    const copy = JSON.parse(JSON.stringify(srcState));
    delete copy.faviconDataUrl;
    if (copy.faviconUrl && copy.faviconUrl.startsWith('data:') && copy.faviconUrl.length > 50000) {
      delete copy.faviconUrl;
    }
    if (copy.avatarDataUrl && copy.avatarDataUrl.length > 150000) {
      delete copy.avatarDataUrl;
    }
    if (copy.customBg && copy.customBg.value && copy.customBg.value.length > 150000) {
      delete copy.customBg;
    }
    return copy;
  } catch (e) {
    return srcState;
  }
}

function saveLocalSnapshot() {
  try {
    const totalStudents = countAllStudents(state);
    const totalCourses = (state.courses || []).length;
    const totalScores = countAllScores(state);
    const now = Date.now();
    if (!state.lastModified) state.lastModified = now;

    const cleanState = sanitizeStateForStorage(state);
    const snapshot = {
      timestamp: now,
      lastModified: state.lastModified || now,
      studentsCount: totalStudents,
      coursesCount: totalCourses,
      scoresCount: totalScores,
      state: cleanState
    };

    try {
      localStorage.setItem('egeorge_notas_autosave', JSON.stringify(snapshot));
    } catch (quotaErr) {
      console.warn('Quota de localStorage excedida en autosave, limpiando slots antiguos...', quotaErr);
      localStorage.removeItem('egeorge_notas_backup_slots');
      try {
        localStorage.setItem('egeorge_notas_autosave', JSON.stringify(snapshot));
      } catch (_) {}
    }

    // Historial rotativo de hasta 5 respaldos de seguridad locales
    if (totalStudents > 0 || totalScores > 0) {
      let history = [];
      try {
        history = JSON.parse(localStorage.getItem('egeorge_notas_backup_slots') || '[]');
        if (!Array.isArray(history)) history = [];
      } catch (e) { history = []; }

      const last = history[0];
      if (!last || last.studentsCount !== totalStudents || last.scoresCount !== totalScores || (now - last.timestamp) > 60000) {
        history.unshift({
          timestamp: now,
          lastModified: state.lastModified || now,
          studentsCount: totalStudents,
          coursesCount: totalCourses,
          scoresCount: totalScores,
          state: cleanState
        });
        if (history.length > 5) history = history.slice(0, 5);
        try {
          localStorage.setItem('egeorge_notas_backup_slots', JSON.stringify(history));
        } catch (slotQuotaErr) {
          history = history.slice(0, 2);
          try {
            localStorage.setItem('egeorge_notas_backup_slots', JSON.stringify(history));
          } catch (_) {}
        }
      }
    }
  } catch (e) {
    console.warn('No se pudo guardar respaldo en localStorage:', e);
  }
}

function updateUnsavedIndicator(isDirty) {
  const ghBtn = document.getElementById('btn-github');
  if (!ghBtn) return;
  ghBtn.classList.toggle('has-unsaved', !!isDirty);
  ghBtn.title = isDirty
    ? 'Cambios sin sincronizar con GitHub'
    : 'Guardar / Sincronizar con GitHub';
}

function markUnsavedChanges() {
  hasUnsavedChanges = true;
  state.lastModified = Date.now();
  updateUnsavedIndicator(true);
  clearTimeout(autosaveTimer);
  autosaveTimer = setTimeout(() => {
    saveLocalSnapshot();
  }, 800);
}

// Guardado periódico continuo cada 10 segundos si hay cambios sin consolidar
setInterval(() => {
  if (hasUnsavedChanges) {
    saveLocalSnapshot();
  }
}, 10000);

// Guardado sincrónico inmediato al cerrar pestaña, cambiar de app o suspender PC
window.addEventListener('pagehide', () => {
  if (hasUnsavedChanges) saveLocalSnapshot();
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden' && hasUnsavedChanges) {
    saveLocalSnapshot();
  }
});

function openRestoreModal(msg) {
  const modal = document.getElementById('restore-modal-overlay');
  const msgEl = document.getElementById('restore-modal-msg');
  if (msgEl) msgEl.innerHTML = msg;
  if (modal) modal.classList.add('show');
}

function closeRestoreModal() {
  const modal = document.getElementById('restore-modal-overlay');
  if (modal) modal.classList.remove('show');
}

function savePreRestoreBackup(reason = 'Restauración') {
  try {
    const backupObj = {
      timestamp: Date.now(),
      reason: reason,
      studentsCount: countAllStudents(state),
      scoresCount: countAllScores(state),
      state: JSON.parse(JSON.stringify(state))
    };
    localStorage.setItem('egeorge_notas_undo_restore', JSON.stringify(backupObj));
  } catch (e) {
    console.warn('No se pudo crear copia previa de deshacer:', e);
  }
}

function showUndoToast(msg) {
  let toast = document.getElementById('restore-undo-toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'restore-undo-toast';
    toast.style.cssText = 'position:fixed;bottom:24px;left:50%;transform:translateX(-50%);background:#1e293b;color:#fff;padding:12px 20px;border-radius:10px;font-size:13.5px;display:flex;align-items:center;gap:14px;box-shadow:0 10px 25px rgba(0,0,0,0.35);z-index:999999;transition:opacity .3s ease;';
    document.body.appendChild(toast);
  }
  toast.innerHTML = `
    <span>${msg}</span>
    <button onclick="undoRestoreLocalAutosave()" style="background:#f59e0b;color:#000;border:none;border-radius:6px;padding:5px 12px;font-weight:700;font-size:12px;cursor:pointer;transition:transform .15s;">
      ↩ Deshacer
    </button>
    <button onclick="this.parentElement.remove()" style="background:none;border:none;color:#94a3b8;font-size:16px;cursor:pointer;margin-left:4px;">
      ×
    </button>
  `;
  setTimeout(() => {
    if (toast && toast.parentElement) toast.remove();
  }, 15000);
}

function undoRestoreLocalAutosave() {
  try {
    const raw = localStorage.getItem('egeorge_notas_undo_restore');
    if (!raw) {
      showToast('No hay ninguna acción previa para deshacer.', 'info');
      return;
    }
    const undoData = JSON.parse(raw);
    if (!undoData || !undoData.state) return;

    state = undoData.state;
    hasUnsavedChanges = true;
    saveLocalSnapshot();
    renderSidebar();
    if (state.courses.length && state.courses[0].sub.length) {
      selectCourse(0, 0);
    }
    renderCourseView();
    const toast = document.getElementById('restore-undo-toast');
    if (toast) toast.remove();
    localStorage.removeItem('egeorge_notas_undo_restore');
    showToast(`Restauración deshecha exitosamente.\nSe recuperaron tus ${countAllStudents(state)} alumnos y ${countAllScores(state)} notas previas.`, 'success', 4800);
  } catch (e) {
    console.error('Error al deshacer restauración:', e);
    showToast('Error al deshacer: ' + e.message, 'error', 5000);
  }
}

function openAutosaveComparisonModal() {
  const raw = localStorage.getItem('egeorge_notas_autosave');
  if (!raw) return;
  let backup = null;
  try { backup = JSON.parse(raw); } catch (e) { return; }
  if (!backup || !backup.state) return;

  const currentStudents = countAllStudents(state);
  const backupStudents = backup.studentsCount !== undefined ? backup.studentsCount : countAllStudents(backup.state);
  const currentScores = countAllScores(state);
  const backupScores = backup.scoresCount !== undefined ? backup.scoresCount : countAllScores(backup.state);
  const currentTime = state.lastModified || state.lastSaved || 0;
  const backupTime = backup.state?.lastModified || backup.lastModified || backup.timestamp || 0;

  const curD = currentTime ? new Date(currentTime) : null;
  const curTimeStr = curD ? (curD.toLocaleDateString() + ' ' + curD.toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'})) : 'Sesión actual';

  const bkpD = new Date(backupTime);
  const bkpTimeStr = bkpD.toLocaleDateString() + ' ' + bkpD.toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'});

  const diffMsg = (backupScores > currentScores)
    ? `<div style="background:#f0fdf4;border:1px solid #bbf7d0;color:#166534;padding:8px 12px;border-radius:6px;margin-bottom:12px;font-size:12px;font-weight:600">✓ La copia local contiene <b>${backupScores - currentScores} calificaciones más</b> que la versión actual en pantalla.</div>`
    : (backupScores < currentScores)
    ? `<div style="background:#fffbeb;border:1px solid #fef08a;color:#854d0e;padding:8px 12px;border-radius:6px;margin-bottom:12px;font-size:12px;font-weight:600">⚠️ Atención: La versión actual en pantalla tiene <b>${currentScores - backupScores} calificaciones más</b> que esta copia local.</div>`
    : '';

  const msg = `
    ${diffMsg}
    <table style="width:100%;border-collapse:collapse;margin-bottom:16px;text-align:left;font-size:12.5px;">
      <thead>
        <tr style="background:#f8fafc;border-bottom:2px solid #e2e8f0;">
          <th style="padding:7px 8px;color:#64748b">Detalle</th>
          <th style="padding:7px 8px;color:#2563eb;text-align:center">Versión en pantalla</th>
          <th style="padding:7px 8px;color:#16a34a;text-align:center">Copia local</th>
        </tr>
      </thead>
      <tbody>
        <tr style="border-bottom:1px solid #f1f5f9;">
          <td style="padding:7px 8px;font-weight:600">Fecha / Hora</td>
          <td style="padding:7px 8px;text-align:center;color:#475569;font-size:11.5px">${curTimeStr}</td>
          <td style="padding:7px 8px;text-align:center;font-weight:700;color:#16a34a;font-size:11.5px">${bkpTimeStr}</td>
        </tr>
        <tr style="border-bottom:1px solid #f1f5f9;">
          <td style="padding:7px 8px;font-weight:600">Alumnos</td>
          <td style="padding:7px 8px;text-align:center;color:#475569">${currentStudents}</td>
          <td style="padding:7px 8px;text-align:center;font-weight:700;color:#1e293b">${backupStudents}</td>
        </tr>
        <tr style="border-bottom:1px solid #f1f5f9;">
          <td style="padding:7px 8px;font-weight:600">Calificaciones</td>
          <td style="padding:7px 8px;text-align:center;color:#475569">${currentScores} notas</td>
          <td style="padding:7px 8px;text-align:center;font-weight:700;color:#16a34a">${backupScores} notas</td>
        </tr>
      </tbody>
    </table>
    <div style="font-size:12px;color:#64748b;line-height:1.4;text-align:left;">
      💡 Si decides restaurar, tu estado actual se respaldará automáticamente para que puedas pulsar <b>Deshacer</b> si lo necesitas.
    </div>
  `;
  openRestoreModal(msg);
}

function restoreLocalAutosave() {
  try {
    const raw = localStorage.getItem('egeorge_notas_autosave');
    if (!raw) return;
    const backup = JSON.parse(raw);
    if (backup && backup.state) {
      savePreRestoreBackup('Copia previa a restaurar autosave');
      state = backup.state;
      hasUnsavedChanges = true;
      closeRestoreModal();
      const banner = document.getElementById('recovery-banner');
      if (banner) banner.style.display = 'none';
      renderSidebar();
      if (state.courses.length && state.courses[0].sub.length) {
        selectCourse(0, 0);
      }
      renderCourseView();
      showUndoToast(`✓ Copia local restaurada exitosamente (${countAllStudents(state)} alumnos, ${countAllScores(state)} notas).`);
    }
  } catch (e) {
    console.error('Error al restaurar respaldo local:', e);
    showToast('Error al restaurar respaldo local: ' + e.message, 'error', 5000);
  }
}

function discardLocalAutosave() {
  // Sincroniza la copia local con el estado actual que el usuario decidió conservar
  saveLocalSnapshot();
  closeRestoreModal();
  const banner = document.getElementById('recovery-banner');
  if (banner) banner.style.display = 'none';
}

function renderBackupSlotsUI() {
  const container = document.getElementById('db-backup-slots-list');
  if (!container) return;
  container.innerHTML = '';

  let slots = [];
  try {
    slots = JSON.parse(localStorage.getItem('egeorge_notas_backup_slots') || '[]');
    if (!Array.isArray(slots)) slots = [];
  } catch (_) { slots = []; }

  const rawAutosave = localStorage.getItem('egeorge_notas_autosave');
  let mainAutosave = null;
  try { if (rawAutosave) mainAutosave = JSON.parse(rawAutosave); } catch (_) {}

  const allItems = [];
  if (mainAutosave && mainAutosave.state) {
    allItems.push({ label: 'Copia automática actual', data: mainAutosave, isMain: true });
  }
  slots.forEach((s, idx) => {
    if (!mainAutosave || Math.abs((s.timestamp || 0) - (mainAutosave.timestamp || 0)) > 2000) {
      allItems.push({ label: `Punto histórico #${idx + 1}`, data: s, isMain: false, slotIdx: idx });
    }
  });

  if (allItems.length === 0) {
    container.innerHTML = '<div style="font-size:12px;color:#888;padding:8px 0;text-align:center">No hay respaldos locales guardados aún en este navegador.</div>';
    return;
  }

  allItems.forEach(item => {
    const s = item.data;
    const time = s.timestamp || s.lastModified || Date.now();
    const d = new Date(time);
    const dateStr = d.toLocaleDateString() + ' ' + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const students = s.studentsCount !== undefined ? s.studentsCount : countAllStudents(s.state);
    const scores = s.scoresCount !== undefined ? s.scoresCount : countAllScores(s.state);
    const courses = s.coursesCount !== undefined ? s.coursesCount : (s.state?.courses || []).length;

    const div = document.createElement('div');
    div.className = 'backup-slot-item';
    div.innerHTML = `
      <div class="backup-slot-info">
        <div class="backup-slot-title">
          ${item.label} · <span class="backup-slot-date">${dateStr}</span>
        </div>
        <div class="backup-slot-meta">
          ${courses} cursos · ${students} alumnos · <b>${scores} notas</b>
        </div>
      </div>
      <button type="button" class="backup-slot-btn">
        Restaurar
      </button>
    `;
    const btn = div.querySelector('button');
    btn.onclick = () => {
      confirmRestoreSpecificSlot(s, dateStr, students, scores);
    };
    container.appendChild(div);
  });
}

async function confirmRestoreSpecificSlot(slotData, dateStr, students, scores) {
  if (!slotData || !slotData.state) return;
  const curStudents = countAllStudents(state);
  const curScores = countAllScores(state);

  const confirmMsg = `¿Restaurar este punto de respaldo?\n\nFecha: ${dateStr}\nAlumnos: ${students}\nNotas: ${scores}\n\n(Tu estado actual de ${curStudents} alumnos y ${curScores} notas se respaldará automáticamente para que puedas Deshacer si lo deseas).`;
  if (!(await showConfirmModal(confirmMsg, { title: 'Restaurar respaldo local', confirmText: 'Restaurar' }))) return;

  savePreRestoreBackup(`Restauración manual (${dateStr})`);
  state = JSON.parse(JSON.stringify(slotData.state));
  hasUnsavedChanges = true;
  saveLocalSnapshot();
  closeDBModal();
  renderSidebar();
  if (state.courses.length && state.courses[0].sub.length) {
    selectCourse(0, 0);
  }
  renderCourseView();
  showUndoToast(`✓ Respaldo del ${dateStr} restaurado (${students} alumnos, ${scores} notas).`);
}

function checkLocalAutosave() {
  try {
    const raw = localStorage.getItem('egeorge_notas_autosave');
    if (!raw) return;
    const backup = JSON.parse(raw);
    if (!backup || !backup.timestamp || !backup.state) {
      localStorage.removeItem('egeorge_notas_autosave');
      return;
    }

    const currentStudents = countAllStudents(state);
    const backupStudents = backup.studentsCount !== undefined ? backup.studentsCount : countAllStudents(backup.state);
    const currentScores = countAllScores(state);
    const backupScores = backup.scoresCount !== undefined ? backup.scoresCount : countAllScores(backup.state);
    const currentTime = state.lastModified || state.lastSaved || 0;
    const backupTime = backup.state?.lastModified || backup.lastModified || backup.timestamp || 0;

    // 1. Si el contenido es exactamente idéntico:
    const currentDataStr = JSON.stringify({ c: state.courses || [], d: state.data || {} });
    const backupDataStr = JSON.stringify({ c: backup.state.courses || [], d: backup.state.data || {} });
    if (currentDataStr === backupDataStr) {
      return;
    }

    // 2. Si la versión actual tiene 0 alumnos pero la copia local tiene alumnos registrados:
    // (Caso crítico de apagón o archivo vacío abierto por error)
    if (currentStudents === 0 && backupStudents > 0) {
      const d = new Date(backupTime);
      const timeStr = d.toLocaleDateString() + ' a las ' + d.toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'});
      const modalMsg = `
        El archivo actual no contiene alumnos, pero se detectó un <b>respaldo local seguro</b> en este navegador:<br><br>
        <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:12px;margin:12px 0;text-align:left;font-size:12.5px;color:#334155;line-height:1.6">
          📅 <b>Fecha del respaldo:</b> ${timeStr}<br>
          👥 <b>Alumnos registrados:</b> ${backupStudents}<br>
          📝 <b>Calificaciones guardadas:</b> ${backupScores}<br>
          📚 <b>Cursos:</b> ${backup.coursesCount || (backup.state.courses||[]).length}
        </div>
        ¿Deseas restaurar tus notas para no perder tu información?
      `;
      openRestoreModal(modalMsg);
      return;
    }

    // 3. REGLA DE ORO DE PROTECCIÓN:
    // Si la versión actual en pantalla tiene IGUAL O MÁS NOTAS y es IGUAL O MÁS RECIENTE:
    // La versión en pantalla es superior. NUNCA ofrecer sobreescribirla con datos viejos.
    if (currentStudents >= backupStudents && currentScores >= backupScores && (currentTime >= backupTime || currentScores > backupScores)) {
      console.log('[Autosave] El archivo en pantalla es más reciente o contiene más notas que la copia previa. Sincronizando respaldo local.');
      saveLocalSnapshot();
      return;
    }

    // 4. Si el respaldo local tiene MÁS NOTAS o es GENUINAMENTE MÁS RECIENTE con datos válidos:
    const d = new Date(backupTime);
    const timeStr = d.toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'});
    const banner = document.getElementById('recovery-banner');
    const text = document.getElementById('recovery-banner-text');
    if (banner && text) {
      text.textContent = `Backup detectado (${timeStr} · ${backupStudents} alumnos · ${backupScores} notas), ¿restaurar?`;
      banner.style.display = 'flex';
    }
  } catch (e) {
    console.error('Error al verificar respaldo local:', e);
  }
}

window.addEventListener('beforeunload', (e) => {
  if (hasUnsavedChanges) {
    e.preventDefault();
    e.returnValue = 'Tienes calificaciones o cambios sin guardar en el archivo de notas. ¿Seguro que deseas salir?';
    return e.returnValue;
  }
});

function makeEval(name, pct = null) {
  if (pct === null) {
    const matched = (state.calcConfig || []).find(c => c.name.trim().toLowerCase() === name.trim().toLowerCase());
    pct = matched ? (Number(matched.pct) || 0) : 0;
  }
  return { id: 'ev_'+Date.now()+Math.random(), name, pct, criteria:[], groupScores:{} };
}

function ensureData(subId) {
  if (!state.data[subId]) {
    state.data[subId] = {
      students: [],
      evals: [makeEval('T1', 20)],
      activeEvalIdx: 0,
      syncGroups: false,
      delegateId: null,
    };
  }
  const d = state.data[subId];
  // migrate old format
  if (!d.evals) {
    d.evals = [{ id:'ev_legacy', name:'T1', pct:20, criteria: d.criteria||[], groupScores: d.groupScores||{} }];
    d.activeEvalIdx = 0;
    delete d.criteria; delete d.groupScores;
  }
  if (d.syncGroups === undefined) d.syncGroups = false;
  if (d.delegateId === undefined) d.delegateId = null;
  if (!d.groupNotes || typeof d.groupNotes !== 'object') d.groupNotes = {};
  if (!state.security) state.security = {};

  // migrate evals: add pct if missing, and migrate legacy per-eval groupNotes to course-level d.groupNotes
  d.evals.forEach((ev, idx) => {
    if (ev.groupNotes && typeof ev.groupNotes === 'object') {
      Object.keys(ev.groupNotes).forEach(grp => {
        const arr = ev.groupNotes[grp];
        if (!Array.isArray(arr) || !arr.length) return;
        if (!Array.isArray(d.groupNotes[grp])) d.groupNotes[grp] = [];
        const existingIds = new Set(d.groupNotes[grp].map(n => n.id));
        arr.forEach(note => {
          if (note && !existingIds.has(note.id)) {
            d.groupNotes[grp].push(note);
            existingIds.add(note.id);
          }
        });
      });
      delete ev.groupNotes;
    }
    if (ev.pct === undefined || ev.pct === null) {
      const matched = (state.calcConfig || []).find(c => c.name.trim().toLowerCase() === ev.name.trim().toLowerCase());
      if (matched && typeof matched.pct === 'number') {
        ev.pct = matched.pct;
      } else {
        const defaults = [20, 35, 45];
        ev.pct = defaults[idx] !== undefined ? defaults[idx] : 0;
      }
    }
  });

  // migrate students: add comment/warned if missing
  d.students.forEach(s => {
    if (s.comment === undefined) s.comment = '';
    if (s.warned === undefined) s.warned = false;
    // evalGroups: per-eval group assignment {evalId: groupNum}
    if (!s.evalGroups) s.evalGroups = {};
    if (!s.evalNotes) s.evalNotes = {};
  });
  return d;
}

function currentEval() {
  if (!state.activeCourse) return null;
  const d = ensureData(state.activeCourse.subId);
  return d.evals[d.activeEvalIdx];
}

// ── MODAL ──────────────────────────────────────────────────────────────────────
let modalCallback = null;
let modalDeleteCallback = null;

function openModal(title, val, cb, onDelete = null) {
  document.getElementById('modal-title').textContent = title;
  document.getElementById('modal-input').value = val||'';
  modalCallback = cb;
  modalDeleteCallback = onDelete;
  const delBtn = document.getElementById('modal-btn-delete');
  if (delBtn) {
    delBtn.style.display = onDelete ? 'inline-flex' : 'none';
  }
  document.getElementById('modal-overlay').classList.add('show');
  setTimeout(()=>document.getElementById('modal-input').focus(), 50);
}

function handleModalDelete() {
  if (modalDeleteCallback) {
    const cb = modalDeleteCallback;
    closeModal();
    cb();
  }
}

function closeModal() {
  document.getElementById('modal-overlay').classList.remove('show');
  modalCallback = null;
  modalDeleteCallback = null;
  const delBtn = document.getElementById('modal-btn-delete');
  if (delBtn) delBtn.style.display = 'none';
}
function confirmModal() { const v=document.getElementById('modal-input').value.trim(); if(v&&modalCallback)modalCallback(v); closeModal(); }
document.getElementById('modal-input').addEventListener('keydown',e=>{ if(e.key==='Enter')confirmModal(); if(e.key==='Escape')closeModal(); });
document.getElementById('modal-overlay').addEventListener('click',e=>{ if(e.target===document.getElementById('modal-overlay'))closeModal(); });

// ── SIDEBAR ────────────────────────────────────────────────────────────────────
const sidebar=document.getElementById('sidebar');
const toggleBtn=document.getElementById('toggle-sidebar');
let sidebarOpen = sidebar ? sidebar.classList.contains('open') : false;
if (window.innerWidth <= 700 && sidebar) {
  sidebarOpen = false;
  sidebar.classList.remove('open');
  document.getElementById('floating-btns')?.classList.remove('sidebar-open');
  if (toggleBtn) toggleBtn.textContent = '‹';
}
toggleBtn.addEventListener('click',()=>{
  sidebarOpen=!sidebarOpen;
  sidebar.classList.toggle('open',sidebarOpen);
  document.getElementById('floating-btns').classList.toggle('sidebar-open',sidebarOpen);
  toggleBtn.textContent=sidebarOpen?'›':'‹';
});

function renderSidebar() {
  const list=document.getElementById('course-list'); list.innerHTML='';
  state.courses.forEach((group,gi)=>{
    const gDiv=document.createElement('div'); gDiv.className='course-group';
    const hdr=document.createElement('div'); hdr.className='course-group-header';
    hdr.innerHTML=`<span class="course-group-name">${group.name}</span>
      <div class="course-group-actions">
        <button class="group-add-btn" title="Agregar sub-curso" onclick="addSubCourse(${gi})">＋</button>
        <button class="group-edit-btn" title="Editar" onclick="editGroupName(${gi})">✎</button>
        <button class="group-del-btn" title="Eliminar" onclick="deleteGroup(${gi})">✕</button>
        <span class="course-group-arrow ${group.expanded?'':'collapsed'}">▾</span>
      </div>`;
    hdr.querySelector('.course-group-name').addEventListener('click',()=>{group.expanded=!group.expanded;renderSidebar();});
    hdr.querySelector('.course-group-arrow').addEventListener('click',()=>{group.expanded=!group.expanded;renderSidebar();});
    const ul=document.createElement('ul'); ul.className='subcourses'; ul.style.display=group.expanded?'block':'none';
    group.sub.forEach((sub,si)=>{
      const li=document.createElement('li');
      li.className='subcourse-item'+(state.activeCourse?.subId===sub.id?' active':'');
      li.innerHTML=`<span class="sc-icon"></span><span class="sc-name">${sub.name}</span>
        <span class="sc-actions">
          <button type="button" title="Editar" onclick="event.stopPropagation(); editSubName(${gi},${si}, event)">✎</button>
          <button type="button" title="Eliminar" onclick="event.stopPropagation(); deleteSubCourse(${gi},${si}, event)">✕</button>
        </span>`;
      li.addEventListener('click', (e) => {
        if (e.target.closest('.sc-actions')) return;
        selectCourse(gi, si);
      });
      ul.appendChild(li);
    });
    gDiv.appendChild(hdr); gDiv.appendChild(ul); list.appendChild(gDiv);
  });
}
function editGroupName(gi){openModal('Editar nombre del grupo',state.courses[gi].name,v=>{state.courses[gi].name=v;markUnsavedChanges();renderSidebar();});}
function pruneOrphanCourseData(){
  if(!state || !state.data) return 0;
  const activeIds = new Set();
  (state.courses || []).forEach(g => (g.sub || []).forEach(s => activeIds.add(s.id)));
  let removed = 0;
  Object.keys(state.data).forEach(id => {
    if(!activeIds.has(id)){
      delete state.data[id];
      removed++;
    }
  });
  return removed;
}
async function deleteGroup(gi){
  if(!(await showConfirmModal(`¿Eliminar "${state.courses[gi].name}" y todos sus cursos?`, { title: 'Eliminar grupo de cursos', confirmText: 'Eliminar', danger: true })))return;
  const removedGroup = state.courses[gi];
  if(removedGroup && Array.isArray(removedGroup.sub) && state.data){
    removedGroup.sub.forEach(s => { delete state.data[s.id]; });
  }
  state.courses.splice(gi,1);
  if(state.activeCourse&&!state.courses.some(g=>g.sub.some(s=>s.id===state.activeCourse.subId))){state.activeCourse=null;showNoCourse();}
  markUnsavedChanges();
  renderSidebar();
}
function addSubCourse(gi){
  openModal('Nuevo sub-curso','',v=>{
    const newId = 'sc_' + Date.now();
    const existingSub = (state.courses[gi].sub || [])[0];
    state.courses[gi].sub.push({id:newId, name:v});
    state.courses[gi].expanded = true;
    if (existingSub && state.data && state.data[existingSub.id]) {
      const srcData = ensureData(existingSub.id);
      const dstData = ensureData(newId);
      dstData.evals = (srcData.evals || []).map(ev => ({
        id: 'ev_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        name: ev.name,
        pct: ev.pct,
        criteria: (ev.criteria || []).map(c => ({
          id: 'cr_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
          name: c.name
        })),
        groupScores: {}
      }));
    }
    markUnsavedChanges();
    renderSidebar();
  });
}
function editSubName(gi,si,e){ if(e&&e.stopPropagation)e.stopPropagation();
  openModal('Editar nombre del curso',state.courses[gi].sub[si].name,v=>{
    state.courses[gi].sub[si].name=v;
    if(state.activeCourse?.subId===state.courses[gi].sub[si].id)document.getElementById('current-course-title').textContent=v;
    markUnsavedChanges();
    renderSidebar();
  });
}
async function deleteSubCourse(gi,si,e){ if(e&&e.stopPropagation)e.stopPropagation();
  const sub=state.courses[gi].sub[si];
  if(!(await showConfirmModal(`¿Eliminar "${sub.name}"?`, { title: 'Eliminar curso', confirmText: 'Eliminar', danger: true })))return;
  state.courses[gi].sub.splice(si,1);
  if(state.data && sub && sub.id) delete state.data[sub.id];
  if(state.activeCourse?.subId===sub.id){state.activeCourse=null;showNoCourse();}
  markUnsavedChanges();
  renderSidebar();
}
document.getElementById('btn-add-course').addEventListener('click',()=>{
  openModal('Nuevo grupo de cursos','',v=>{state.courses.push({id:'g_'+Date.now(),name:v,expanded:true,sub:[]});markUnsavedChanges();renderSidebar();});
});

// ── SELECT COURSE ─────────────────────────────────────────────────────────────
function selectCourse(gi,si){
  const g=state.courses[gi],s=g.sub[si];
  state.activeCourse={parentId:g.id,subId:s.id,parentName:g.name,subName:s.name};
  state.activeGroup='all'; state.editMode=false;
  if (typeof exitTimerGroupCastIfActive === 'function') exitTimerGroupCastIfActive();
  const d=ensureData(s.id);
  state.criteriaGroup=getGroups(s.id)[0]||'1';
  renderSidebar(); renderCourseView();
  if(document.getElementById('calc-modal-overlay')?.classList.contains('show')){
    openCalcModal();
  }
  if (window.innerWidth <= 700 && sidebar) {
    sidebarOpen = false;
    sidebar.classList.remove('open');
    document.getElementById('floating-btns')?.classList.remove('sidebar-open');
    if (toggleBtn) toggleBtn.textContent = '‹';
  }
}
function showNoCourse(){
  document.getElementById('no-course-msg').style.display='';
  document.getElementById('course-view').style.display='none';
  if (typeof exitTimerGroupCastIfActive === 'function') exitTimerGroupCastIfActive();
  else if (typeof updateTimerGroupCastButtons === 'function') updateTimerGroupCastButtons();
}

// ── COURSE VIEW ───────────────────────────────────────────────────────────────
function renderCourseView(){
  if(!state.activeCourse){showNoCourse();return;}
  document.getElementById('no-course-msg').style.display='none';
  document.getElementById('course-view').style.display='';
  const {parentName,subName}=state.activeCourse;
  document.getElementById('parent-course-label').textContent=parentName;
  document.getElementById('current-course-title').textContent=subName;
  renderEvalTabs();
  renderGroupTabs();
  renderStudentTable();
  renderCriteriaTable();
  renderGroupSelects();
}

// ── EVALUATION TABS ───────────────────────────────────────────────────────────
function renderEvalTabs(){
  const d=ensureData(state.activeCourse.subId);
  const row=document.getElementById('eval-tabs-row');
  // Remove old tabs (all except the + button)
  [...row.querySelectorAll('.eval-tab')].forEach(el=>el.remove());
  const addBtn=document.getElementById('btn-add-eval');

  d.evals.forEach((ev,idx)=>{
    const tab=document.createElement('div');
    tab.className='eval-tab'+(d.activeEvalIdx===idx?' active':'');
    tab.title = 'Doble clic para editar o eliminar evaluación';

    const nameSpan=document.createElement('span');
    nameSpan.textContent=ev.name;
    nameSpan.style.cursor='pointer';

    tab.addEventListener('click', () => {
      switchEval(idx);
    });

    tab.addEventListener('dblclick', (e) => {
      e.stopPropagation();
      openEvalModal(idx);
    });

    tab.appendChild(nameSpan);
    row.insertBefore(tab, addBtn);
  });

  // Update column N label to show current eval name
  document.getElementById('col-n-label').textContent=d.evals[d.activeEvalIdx].name;
}

function switchEval(idx){
  if (typeof exitTimerGroupCastIfActive === 'function') exitTimerGroupCastIfActive();
  const d=ensureData(state.activeCourse.subId);
  d.activeEvalIdx=idx;
  state.criteriaGroup=getGroups(state.activeCourse.subId)[0]||'1';
  renderEvalTabs();
  renderStudentTable();
  renderCriteriaTable();
  renderGroupSelects();
  if (typeof updateTimerGroupCastButtons === 'function') updateTimerGroupCastButtons();
}

function getSiblingSubIds(subId) {
  if (!subId || !state || !Array.isArray(state.courses)) return [];
  const parentGroup = state.courses.find(g => Array.isArray(g.sub) && g.sub.some(s => s.id === subId));
  if (!parentGroup) return [];
  return parentGroup.sub.filter(s => s.id !== subId).map(s => s.id);
}

function findOrCreateSiblingEval(sibData, evalName, pct) {
  if (!sibData) return null;
  if (!Array.isArray(sibData.evals)) sibData.evals = [];
  const norm = String(evalName || '').trim().toLowerCase();
  let sibEv = sibData.evals.find(e => String(e.name || '').trim().toLowerCase() === norm);
  if (!sibEv) {
    sibEv = makeEval(evalName, pct);
    const activeEv = sibData.evals[sibData.activeEvalIdx];
    (sibData.students || []).forEach(s => {
      if (!s.evalGroups) s.evalGroups = {};
      s.evalGroups[sibEv.id] = (activeEv && s.evalGroups[activeEv.id] !== undefined)
        ? s.evalGroups[activeEv.id]
        : (s.group || '');
    });
    sibData.evals.push(sibEv);
  }
  return sibEv;
}

function addEval(){
  const d=ensureData(state.activeCourse.subId);
  const existing=d.evals.map(e=>e.name);
  let num=d.evals.length+1;
  let name='T'+num;
  while(existing.includes(name)){num++;name='T'+num;}

  let pct = null;
  const matched = (state.calcConfig || []).find(c => c.name.trim().toLowerCase() === name.trim().toLowerCase());
  if(matched && typeof matched.pct === 'number'){
    pct = matched.pct;
  } else {
    const currentTotal = d.evals.reduce((sum, e) => sum + (Number(e.pct) || 0), 0);
    pct = Math.max(0, 100 - currentTotal);
  }
  const newEval=makeEval(name, pct);
  
  // Heredar el grupo que el alumno tiene en la evaluación ACTUAL visible
  // en lugar de su grupo base, para que T2 sea idéntica a T1 al nacer.
  d.students.forEach(s=>{
    if(!s.evalGroups) s.evalGroups={};
    s.evalGroups[newEval.id] = getStudentGroup(s); 
  });
  
  d.evals.push(newEval);
  getSiblingSubIds(state.activeCourse.subId).forEach(sibId => {
    findOrCreateSiblingEval(ensureData(sibId), newEval.name, newEval.pct);
  });
  d.activeEvalIdx=d.evals.length-1;
  state.criteriaGroup=getGroups(state.activeCourse.subId)[0]||'1';
  markUnsavedChanges();
  renderEvalTabs();
  renderStudentTable();
  renderCriteriaTable();
  renderGroupSelects();
  if(document.getElementById('calc-modal-overlay')?.classList.contains('show')){
    renderCalcTable();
  }
}

function openEvalModal(idx){
  const d=ensureData(state.activeCourse.subId);
  const ev=d.evals[idx];
  if(!ev) return;
  const canDelete = d.evals.length > 1;

  openModal('Editar evaluación', ev.name, v=>{
    const oldName = ev.name;
    ev.name = v;
    const oldNorm = String(oldName || '').trim().toLowerCase();
    getSiblingSubIds(state.activeCourse.subId).forEach(sibId => {
      const sibData = ensureData(sibId);
      const sibEv = (sibData.evals || []).find(e => String(e.name || '').trim().toLowerCase() === oldNorm);
      if (sibEv) sibEv.name = v;
    });
    markUnsavedChanges();
    renderEvalTabs();
    if(document.getElementById('calc-modal-overlay')?.classList.contains('show')){
      renderCalcTable();
    }
  }, canDelete ? () => deleteEval(idx) : null);
}

function renameEval(idx){
  openEvalModal(idx);
}

function getParentCourseGroupSubs(subId) {
  if (!subId || !state || !Array.isArray(state.courses)) return [];
  const parentGroup = state.courses.find(g => Array.isArray(g.sub) && g.sub.some(s => s.id === subId));
  if (!parentGroup) {
    return state.activeCourse ? [{ id: state.activeCourse.subId, name: state.activeCourse.subName || subId }] : [];
  }
  return parentGroup.sub.map(s => ({ id: s.id, name: s.name }));
}

function evalHasRecordedGrades(d, ev) {
  if (!d || !ev) return { hasGrades: false, count: 0 };
  let count = 0;
  Object.values(ev.groupScores || {}).forEach(grpScores => {
    if (!grpScores || typeof grpScores !== 'object') return;
    const hasAny = Object.entries(grpScores).some(([k, v]) => {
      if (k === '__final') return v !== null && v !== undefined && v !== '';
      return v !== null && v !== undefined && v !== '';
    });
    if (hasAny) count++;
  });
  (d.students || []).forEach(s => {
    if (s.evalNotes && s.evalNotes[ev.id] !== undefined && s.evalNotes[ev.id] !== null && s.evalNotes[ev.id] !== '') {
      count++;
    }
  });
  return { hasGrades: count > 0, count };
}

let pendingDeleteEval = null;

function deleteEval(idx) {
  if (!state.activeCourse) return;
  const d = ensureData(state.activeCourse.subId);
  if (d.evals.length <= 1) {
    showToast('Debe haber al menos una evaluación.', 'warning');
    return;
  }
  const ev = d.evals[idx];
  if (!ev) return;

  const evalName = ev.name;
  const norm = String(evalName || '').trim().toLowerCase();
  const allSubs = getParentCourseGroupSubs(state.activeCourse.subId);
  const subsWithGrades = [];
  const affectedSubNames = [];

  allSubs.forEach(sub => {
    const subData = ensureData(sub.id);
    const sibEv = (subData.evals || []).find(e => String(e.name || '').trim().toLowerCase() === norm);
    if (sibEv) {
      affectedSubNames.push(sub.name);
      const check = evalHasRecordedGrades(subData, sibEv);
      if (check.hasGrades) {
        subsWithGrades.push({ id: sub.id, name: sub.name, count: check.count });
      }
    }
  });

  const requiresTypedConfirm = subsWithGrades.length > 0;
  pendingDeleteEval = { idx, evalName, requiresTypedConfirm };

  const bodyEl = document.getElementById('delete-eval-modal-body');
  const wrapEl = document.getElementById('delete-eval-confirm-wrap');
  const inpEl = document.getElementById('delete-eval-confirm-input');
  const btnEl = document.getElementById('delete-eval-confirm-btn');

  if (bodyEl) {
    let html = `<p style="margin-bottom:8px;">¿Eliminar la evaluación <strong>${escapeGroupNoteHtml(evalName)}</strong>?</p>`;
    if (affectedSubNames.length > 1) {
      html += `<p style="font-size:12.5px;opacity:0.85;margin-bottom:10px;">Al estar sincronizada, se eliminará en todos los sub-cursos del mismo curso: <strong>${affectedSubNames.map(escapeGroupNoteHtml).join(', ')}</strong>.</p>`;
    }
    if (subsWithGrades.length > 0) {
      html += `<div style="background:rgba(239,68,68,0.12);border:1px solid rgba(239,68,68,0.38);border-radius:10px;padding:10px 12px;font-size:12.5px;line-height:1.5;">
        <div style="font-weight:700;color:#ef4444;margin-bottom:4px;">Atención: se encontraron notas registradas</div>
        <div style="opacity:0.9;">Esta acción eliminará de forma permanente las notas ingresadas en:</div>
        <ul style="margin:6px 0 0 18px;padding:0;">
          ${subsWithGrades.map(s => `<li><strong>${escapeGroupNoteHtml(s.name)}</strong></li>`).join('')}
        </ul>
      </div>`;
    }
    bodyEl.innerHTML = html;
  }

  if (wrapEl) wrapEl.style.display = requiresTypedConfirm ? 'block' : 'none';
  if (inpEl) inpEl.value = '';
  if (btnEl) {
    btnEl.disabled = requiresTypedConfirm;
    btnEl.style.opacity = requiresTypedConfirm ? '0.45' : '1';
    btnEl.style.cursor = requiresTypedConfirm ? 'not-allowed' : 'pointer';
  }

  const ov = document.getElementById('delete-eval-modal-overlay');
  if (ov) ov.classList.add('show');
  if (requiresTypedConfirm && inpEl) {
    setTimeout(() => inpEl.focus(), 50);
  }
}

function onDeleteEvalConfirmInput() {
  if (!pendingDeleteEval) return;
  const inpEl = document.getElementById('delete-eval-confirm-input');
  const btnEl = document.getElementById('delete-eval-confirm-btn');
  if (!btnEl) return;
  const valid = !pendingDeleteEval.requiresTypedConfirm || ((inpEl ? inpEl.value : '').trim().toLowerCase() === 'confirmo');
  btnEl.disabled = !valid;
  btnEl.style.opacity = valid ? '1' : '0.45';
  btnEl.style.cursor = valid ? 'pointer' : 'not-allowed';
}

function closeDeleteEvalModal() {
  pendingDeleteEval = null;
  const ov = document.getElementById('delete-eval-modal-overlay');
  if (ov) ov.classList.remove('show');
}

function confirmDeleteEval() {
  if (!pendingDeleteEval || !state.activeCourse) {
    closeDeleteEvalModal();
    return;
  }
  if (pendingDeleteEval.requiresTypedConfirm) {
    const inpEl = document.getElementById('delete-eval-confirm-input');
    if (((inpEl ? inpEl.value : '').trim().toLowerCase()) !== 'confirmo') {
      if (inpEl) inpEl.focus();
      return;
    }
  }

  const norm = String(pendingDeleteEval.evalName || '').trim().toLowerCase();
  const activeSubId = state.activeCourse.subId;
  const allSubs = getParentCourseGroupSubs(activeSubId);

  allSubs.forEach(sub => {
    const subData = ensureData(sub.id);
    if (!Array.isArray(subData.evals)) return;
    const evIdx = (sub.id === activeSubId)
      ? pendingDeleteEval.idx
      : subData.evals.findIndex(e => String(e.name || '').trim().toLowerCase() === norm);
    if (evIdx === -1 || !subData.evals[evIdx]) return;

    const removedEv = subData.evals[evIdx];
    subData.evals.splice(evIdx, 1);
    if (subData.evals.length === 0) {
      subData.evals.push(makeEval('T1', 100));
    }
    if (subData.activeEvalIdx >= subData.evals.length) {
      subData.activeEvalIdx = Math.max(0, subData.evals.length - 1);
    }
    (subData.students || []).forEach(s => {
      if (s.evalNotes) delete s.evalNotes[removedEv.id];
      if (s.evalGroups) delete s.evalGroups[removedEv.id];
    });
  });

  markUnsavedChanges();
  closeDeleteEvalModal();
  closeModal();
  renderEvalTabs();
  renderStudentTable();
  renderCriteriaTable();
  renderGroupSelects();
  if (document.getElementById('calc-modal-overlay')?.classList.contains('show')) {
    renderCalcTable();
  }
}

(function initDeleteEvalModalEvents() {
  const ov = document.getElementById('delete-eval-modal-overlay');
  if (ov) ov.addEventListener('click', e => { if (e.target === ov) closeDeleteEvalModal(); });
})();

// ── GROUPS ────────────────────────────────────────────────────────────────────
function getGroups(subId){
  const d=ensureData(subId);
  // If this is the active course, use getStudentGroup (respects per-eval overrides)
  // Otherwise use base group
  const isActive=state.activeCourse?.subId===subId;
  const nums=[...new Set(d.students.filter(s=>!s._sep).map(s=>{
    if(isActive) return String(getStudentGroup(s));
    return String(s.group);
  }).filter(Boolean))];
  return nums.sort((a,b)=>Number(a)-Number(b));
}
function renderGroupTabs(){
  const groups=getGroups(state.activeCourse.subId);
  const tabs=document.getElementById('group-tabs'); tabs.innerHTML='';
  
  const mk=(label,val)=>{
    const btn=document.createElement('button'); 
    btn.className='gtab'+(state.activeGroup===val?' active':'');
    btn.textContent=label; 
    
    btn.onclick=()=>{
      if (typeof exitTimerGroupCastIfActive === 'function') exitTimerGroupCastIfActive();
      state.activeGroup=val;
      // Sincronización automática: Si no es "Todos", forzamos el criterio a coincidir
      if(val !== 'all') {
        state.criteriaGroup = val;
      }
      
      renderGroupTabs();
      renderStudentTable();
      renderGroupSelects(); // Refresca el selector (para bloquearlo o desbloquearlo)
      renderCriteriaTable(); // Refresca las notas del criterio
      if (typeof updateTimerGroupCastButtons === 'function') updateTimerGroupCastButtons();
    };
    
    tabs.appendChild(btn);
  };
  
  mk('Todos','all'); 
  groups.forEach(g=>mk(g,g));
  if (typeof updateTimerGroupCastButtons === 'function') updateTimerGroupCastButtons();
}

// ── STUDENT TABLE + DRAG ──────────────────────────────────────────────────────
let dragSrcId=null;

function getStudentGroup(student) {
  // Returns the effective group for the student in the current eval
  const d = ensureData(state.activeCourse.subId);
  const ev = d.evals[d.activeEvalIdx];
  let grp = student.group;
  if (!d.syncGroups && student.evalGroups && student.evalGroups[ev.id] !== undefined) {
    grp = student.evalGroups[ev.id];
  }
  const str = String(grp !== undefined && grp !== null ? grp : '').trim();
  if (!str || str === 'Sin grupo' || str === '—' || str === '-' || str.toLowerCase() === 'sin grupo') {
    return '';
  }
  return grp;
}

function getStudentNote(student, ev = currentEval(), d = (state.activeCourse ? ensureData(state.activeCourse.subId) : null)){
  if(!student || !ev) return null;
  // 1. Nota individual manual (prioridad)
  if(student.evalNotes && student.evalNotes[ev.id] !== undefined){
    return student.evalNotes[ev.id];
  }
  // 2. Nota grupal de rúbrica
  let grp = student.group;
  if(d && !d.syncGroups && student.evalGroups && student.evalGroups[ev.id] !== undefined){
    grp = student.evalGroups[ev.id];
  }
  const str = String(grp !== undefined && grp !== null ? grp : '').trim();
  if (!str || str === 'Sin grupo' || str === '—' || str === '-' || str.toLowerCase() === 'sin grupo') {
    return null;
  }
  return ev.groupScores?.[String(grp)]?.__final ?? null;
}

function isStudentNoteCustom(student, ev = currentEval()){
  return Boolean(student && ev && student.evalNotes && student.evalNotes[ev.id] !== undefined);
}

function getStudentWeightedAverage(student, d = (state.activeCourse ? ensureData(state.activeCourse.subId) : null)){
  if(!student || !d || !d.evals || !d.evals.length) return null;
  let totalWeighted = 0;
  let totalPct = 0;

  d.evals.forEach(ev => {
    const note = getStudentNote(student, ev, d);
    const pct = Number(ev.pct) || 0;
    if(note !== null && pct > 0){
      totalWeighted += note * (pct / 100);
      totalPct += pct;
    }
  });

  if(totalPct === 0) return null;
  const avg = totalWeighted / (totalPct / 100);
  return (Math.round(avg * 10) / 10).toFixed(1);
}


// ── FILTROS RÁPIDOS DE ALUMNOS ───────────────────────────────────────────────
function setStudentFilter(type) {
  state.studentFilter = type || 'all';
  document.querySelectorAll('.student-filter-btn').forEach(btn => {
    btn.classList.toggle('active', btn.id === ('btn-filter-' + state.studentFilter));
  });
  renderStudentTable();
}

function renderStudentTable(){
  const subId=state.activeCourse.subId;
  const d=ensureData(subId);
  const ev=d.evals[d.activeEvalIdx];
  const tbody=document.getElementById('student-tbody'); tbody.innerHTML='';
  document.getElementById('student-table').classList.toggle('edit-mode',state.editMode);

  // Update sync toggle UI
  const chk=document.getElementById('sync-group-chk');
  chk.checked=d.syncGroups;
  document.getElementById('sync-group-status').textContent=d.syncGroups?'ON':'OFF';
  document.getElementById('sync-group-status').style.color=d.syncGroups?'#5a9a5a':'#aaa';

  let visible=state.activeGroup==='all'?d.students:d.students.filter(s=>{
    const g=getStudentGroup(s);
    return String(g)===state.activeGroup;
  });

  if (state.studentSearch && state.studentSearch.trim()) {
    const q = state.studentSearch.trim().toLowerCase();
    visible = visible.filter(s => {
      if (s._sep) return false;
      return s.name && s.name.toLowerCase().includes(q);
    });
  }

  // Filtro de pendientes
  if (state.studentFilter === 'pending') {
    visible = visible.filter(s => {
      if (s._sep) return false;
      const note = getStudentNote(s, ev, d);
      return note === null || note === undefined;
    });
  }

  if(!visible.length){
    let msg = `Sin alumnos${state.activeGroup!=='all'?' en este grupo':''}`;
    if (state.studentFilter === 'pending') {
      msg = '✓ ¡Todo calificado! No hay alumnos pendientes de nota.';
    } else if (state.studentSearch) {
      msg = 'No se encontraron alumnos con ese nombre';
    }
    tbody.innerHTML=`<tr><td colspan="6" style="text-align:center;padding:24px 16px;color:inherit;opacity:0.65;font-size:13px">${msg}</td></tr>`;
    return;
  }

  visible.forEach(student=>{
    if(student._sep){
      const tr=document.createElement('tr');tr.className='sep-row';tr.dataset.id=student.id;tr.draggable=true;
      for(let i=0;i<4;i++){const td=document.createElement('td');tr.appendChild(td);}
      const tdDel=document.createElement('td');tdDel.style.pointerEvents='all';tdDel.style.textAlign='center';
      const db=document.createElement('button');db.className='sep-del-btn';db.textContent='×';db.title='Eliminar separador';
      db.onclick=()=>{d.students=d.students.filter(s=>s.id!==student.id);markUnsavedChanges();renderStudentTable();};
      tdDel.appendChild(db);tr.appendChild(tdDel);
      tr.addEventListener('dragstart',e=>{if(!state.editMode)return;dragSrcId=student.id;tr.classList.add('dragging');e.dataTransfer.effectAllowed='move';});
      tr.addEventListener('dragend',()=>tr.classList.remove('dragging'));
      tr.addEventListener('dragover',e=>{if(!state.editMode||!dragSrcId||dragSrcId===student.id)return;e.preventDefault();document.querySelectorAll('#student-tbody tr').forEach(r=>r.classList.remove('drag-over'));tr.classList.add('drag-over');});
      tr.addEventListener('dragleave',()=>tr.classList.remove('drag-over'));
      tr.addEventListener('drop',e=>{e.preventDefault();if(!state.editMode||!dragSrcId||dragSrcId===student.id)return;tr.classList.remove('drag-over');const fi=d.students.findIndex(s=>s.id===dragSrcId),ti=d.students.findIndex(s=>s.id===student.id);if(fi<0||ti<0)return;const[mv]=d.students.splice(fi,1);d.students.splice(ti,0,mv);dragSrcId=null;markUnsavedChanges();renderStudentTable();});
      tbody.appendChild(tr);return;
    }
    const note=getStudentNote(student, ev, d);
    const isCustom=isStudentNoteCustom(student, ev);
    const cls=note===null?'gray':note>=13?'green':'red';
    const disp=note!==null?note:'—';
    const grp=getStudentGroup(student);
    const isDelegate=d.delegateId===student.id;
    const tr=document.createElement('tr'); tr.dataset.id=student.id;
    const isAbsent = Boolean(student.absent || student.warned);
    if(isAbsent) tr.classList.add('row-absent');

    // drag handle
    const tdDrag=document.createElement('td'); tdDrag.className='td-drag'; tdDrag.textContent='⠿';

    // group
    const tdG=document.createElement('td'); tdG.className='td-group';
    const gSpan=document.createElement('span'); gSpan.textContent=grp||'—'; gSpan.title='Doble clic para editar'; gSpan.style.cursor='pointer';
    gSpan.addEventListener('dblclick',()=>startEditGroup(student,gSpan));
    tdG.appendChild(gSpan);

    // name (bold if delegate) + inline indicators
    const tdN=document.createElement('td'); tdN.className='td-name';
    tdN.style.fontWeight=isDelegate?'700':'400';
    tdN.title='Doble clic para editar'; tdN.style.cursor='pointer';

    const nameSpan=document.createElement('span'); nameSpan.textContent=student.name;
    tdN.appendChild(nameSpan);
    if(isDelegate){
      const crown=document.createElement('span');
      crown.style.cssText='font-size:10px;color:#222;margin-left:5px;'; crown.title='Delegado'; crown.textContent='●';
      tdN.appendChild(crown);
    }
// Inasistencia indicada exclusivamente por la barra lateral de color (row-absent)
    if(student.comment&&student.comment.trim()){
      const dot=document.createElement('span');
      dot.style.cssText='font-size:10px;color:#5588cc;margin-left:4px;'; dot.title='Tiene comentario'; dot.textContent='●';
      tdN.appendChild(dot);
    }
    tdN.addEventListener('dblclick',()=>startEditName(student,tdN));

    // actions cell (⚠ ℹ ×) — left of the note badge
    const tdAct=document.createElement('td'); tdAct.className='td-actions';

    const absentBtn=document.createElement('button');
    absentBtn.className='student-action-btn btn-absent ' + (isAbsent ? 'active' : '');
    absentBtn.title=isAbsent ? 'Marcar como presente' : 'Marcar como inasistente (ausente)';
    absentBtn.innerHTML=isAbsent 
      ? '<i class="fa-solid fa-user-xmark" style="color:#ef4444;font-size:12px;"></i>' 
      : '<i class="fa-solid fa-user-xmark" style="opacity:0.4;font-size:12px;"></i>';
    absentBtn.onclick=()=>{
      if (typeof pushGradingUndo === 'function' && state.activeCourse) {
        pushGradingUndo({
          type: 'attendance',
          subId: state.activeCourse.subId,
          studentId: student.id,
          prevAbsent: isAbsent,
          label: `Asistencia de ${student.name.split(',')[0]}`
        });
      }
      student.absent = !isAbsent;
      delete student.warned;
      markUnsavedChanges(); 
      renderStudentTable();
      if (presentationTimer.casting && presentationTimer.castGroupMode) {
        broadcastTimerState({ debounce: true });
      }
    };

    const infoBtn=document.createElement('button');
    infoBtn.className='student-action-btn btn-info';
    infoBtn.title='Ver/editar comentario';
    infoBtn.textContent='ℹ';
    infoBtn.onclick=()=>openCommentModal(student);

    const delBtn=document.createElement('button');
    delBtn.className='student-action-btn btn-del-student';
    delBtn.title='Eliminar alumno';
    delBtn.textContent='×';
    delBtn.onclick=()=>openDeleteModal(student);

    if(state.calcMode){
      const calcBtn=document.createElement('button');
      calcBtn.className='student-action-btn btn-calc-student';
      calcBtn.title='Abrir Calculadora para ' + student.name;
      calcBtn.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="13" height="13"><rect x="4" y="2" width="16" height="20" rx="2" ry="2"></rect><line x1="8" y1="6" x2="16" y2="6"></line><line x1="16" y1="14" x2="16" y2="14.01"></line><line x1="12" y1="14" x2="12" y2="14.01"></line><line x1="8" y1="14" x2="8" y2="14.01"></line><line x1="16" y1="10" x2="16" y2="10.01"></line><line x1="12" y1="10" x2="12" y2="10.01"></line><line x1="8" y1="10" x2="8" y2="10.01"></line><line x1="16" y1="18" x2="16" y2="18.01"></line><line x1="12" y1="18" x2="12" y2="18.01"></line><line x1="8" y1="18" x2="8" y2="18.01"></line></svg>';
      calcBtn.onclick=(e)=>{
        e.stopPropagation();
        openCalcModal(student.id);
      };
      tdAct.appendChild(calcBtn);
    }

    tdAct.appendChild(absentBtn); tdAct.appendChild(infoBtn); tdAct.appendChild(delBtn);

    // note badge
    const tdNote=document.createElement('td'); tdNote.className='td-note';
    tdNote.style.cursor='pointer';
    tdNote.title=isCustom
      ? 'Nota individual personalizada (Doble clic para editar o restablecer)'
      : 'Nota grupal (Doble clic para asignar nota individual)';
    tdNote.innerHTML=`<span class="note-badge ${cls} ${isCustom?'custom-note':''}">${disp}${isCustom?'<span class="custom-badge-icon">✎</span>':''}</span>`;
    tdNote.addEventListener('dblclick',()=>openStudentNoteModal(student));

    tr.appendChild(tdDrag); tr.appendChild(tdG); tr.appendChild(tdN); tr.appendChild(tdAct); tr.appendChild(tdNote);

    tr.draggable=state.editMode;
    tr.addEventListener('dragstart',e=>{if(!state.editMode)return;dragSrcId=student.id;tr.classList.add('dragging');e.dataTransfer.effectAllowed='move';});
    tr.addEventListener('dragend',()=>tr.classList.remove('dragging'));
    tr.addEventListener('dragover',e=>{if(!state.editMode||!dragSrcId||dragSrcId===student.id)return;e.preventDefault();document.querySelectorAll('#student-tbody tr').forEach(r=>r.classList.remove('drag-over'));tr.classList.add('drag-over');});
    tr.addEventListener('dragleave',()=>tr.classList.remove('drag-over'));
    tr.addEventListener('drop',e=>{
      e.preventDefault(); if(!state.editMode||!dragSrcId||dragSrcId===student.id)return;
      tr.classList.remove('drag-over');
      const all=d.students;
      const fi=all.findIndex(s=>s.id===dragSrcId), ti=all.findIndex(s=>s.id===student.id);
      if(fi<0||ti<0)return;
      const [mv]=all.splice(fi,1); all.splice(ti,0,mv);
      dragSrcId=null; markUnsavedChanges(); renderStudentTable();
    });
    tbody.appendChild(tr);
  });

  // Update delegate select
  renderDelegateSelect();
}

function onStudentSearch(val){
  state.studentSearch = val;
  const clearBtn = document.getElementById('student-search-clear');
  if(clearBtn) clearBtn.style.display = val ? 'block' : 'none';
  renderStudentTable();
}

function clearStudentSearch(){
  state.studentSearch = '';
  const inp = document.getElementById('student-search-input');
  if(inp){ inp.value = ''; inp.focus(); }
  const clearBtn = document.getElementById('student-search-clear');
  if(clearBtn) clearBtn.style.display = 'none';
  renderStudentTable();
}

let currentNoteStudent = null;
function openStudentNoteModal(student){
  const ev = currentEval();
  if(!ev || !student) return;
  currentNoteStudent = student;
  const d = ensureData(state.activeCourse.subId);
  const grp = getStudentGroup(student);
  const groupNote = ev.groupScores?.[String(grp)]?.__final ?? null;
  const isCustom = isStudentNoteCustom(student, ev);
  const currentNote = getStudentNote(student, ev, d);

  document.getElementById('student-note-modal-subtitle').textContent =
    `${student.name} · Evaluación: ${ev.name}`;
  document.getElementById('student-note-modal-groupinfo').innerHTML =
    `Grupo: <b>${grp || 'Sin grupo'}</b> · Nota grupal de rúbrica: <b>${groupNote !== null ? groupNote : '—'}</b>`;

  const inp = document.getElementById('student-note-input');
  inp.value = isCustom ? currentNote : (groupNote !== null ? groupNote : '');
  document.getElementById('student-note-error').textContent = '';

  const resetBtn = document.getElementById('student-note-reset-btn');
  resetBtn.style.display = isCustom ? 'inline-block' : 'none';

  document.getElementById('student-note-modal-overlay').classList.add('show');
  setTimeout(() => inp.focus(), 50);
}

function adjustStudentNote(delta){
  const inp = document.getElementById('student-note-input');
  if (!inp) return;
  let val = parseFloat(inp.value);
  if (isNaN(val)) val = 0;
  val = Math.min(20, Math.max(0, Math.round((val + delta) * 10) / 10));
  inp.value = val;
  const err = document.getElementById('student-note-error');
  if (err) err.textContent = '';
}

function closeStudentNoteModal(){
  document.getElementById('student-note-modal-overlay').classList.remove('show');
  currentNoteStudent = null;
}

function saveStudentNote(){
  if(!currentNoteStudent) return;
  const ev = currentEval();
  if(!ev) return;
  const inp = document.getElementById('student-note-input');
  const err = document.getElementById('student-note-error');
  const val = parseFloat(inp.value);
  if(isNaN(val) || val < 0 || val > 20){
    err.textContent = 'Ingresa una calificación válida entre 0 y 20.';
    inp.focus();
    return;
  }
  if(!currentNoteStudent.evalNotes) currentNoteStudent.evalNotes = {};
  const finalVal = Math.round(val * 10) / 10;
  const hadPrev = Object.prototype.hasOwnProperty.call(currentNoteStudent.evalNotes, ev.id);
  const prevVal = hadPrev ? currentNoteStudent.evalNotes[ev.id] : undefined;
  if (typeof pushGradingUndo === 'function' && state.activeCourse && (!hadPrev || prevVal !== finalVal)) {
    pushGradingUndo({
      type: 'studentNote',
      subId: state.activeCourse.subId,
      evalId: ev.id,
      studentId: currentNoteStudent.id,
      hadPrev,
      prevVal,
      label: `Nota de ${currentNoteStudent.name.split(',')[0]}`
    });
  }
  currentNoteStudent.evalNotes[ev.id] = finalVal;
  markUnsavedChanges();
  closeStudentNoteModal();
  renderStudentTable();
  if(finalVal === 20){
    const cfg = getActiveConfetti();
    if(cfg && cfg.enabled){
      triggerPerfectScoreAnimation(cfg);
    }
  }
}

function resetStudentNote(){
  if(!currentNoteStudent) return;
  const ev = currentEval();
  if(!ev) return;
  if(currentNoteStudent.evalNotes){
    const hadPrev = Object.prototype.hasOwnProperty.call(currentNoteStudent.evalNotes, ev.id);
    if (hadPrev && typeof pushGradingUndo === 'function' && state.activeCourse) {
      pushGradingUndo({
        type: 'studentNote',
        subId: state.activeCourse.subId,
        evalId: ev.id,
        studentId: currentNoteStudent.id,
        hadPrev: true,
        prevVal: currentNoteStudent.evalNotes[ev.id],
        label: `Nota de ${currentNoteStudent.name.split(',')[0]}`
      });
    }
    delete currentNoteStudent.evalNotes[ev.id];
    markUnsavedChanges();
  }
  closeStudentNoteModal();
  renderStudentTable();
}

function startEditName(student,td){
  if(td.querySelector('input'))return;
  const orig=student.name; td.innerHTML='';
  const inp=document.createElement('input'); inp.value=orig;
  inp.style.cssText='width:100%;border:1.5px solid #888;border-radius:5px;padding:3px 7px;font-size:14px;outline:none;';
  td.appendChild(inp); inp.focus(); inp.select();
  const commit=()=>{
    const newName = inp.value.trim()||orig;
    if(student.name !== newName){
      student.name = newName;
      markUnsavedChanges();
    }
    renderStudentTable();
  };
  inp.addEventListener('blur',commit);
  inp.addEventListener('keydown',e=>{if(e.key==='Enter')inp.blur();if(e.key==='Escape'){student.name=orig;renderStudentTable();}});
}
// ── SYNC GROUPS ───────────────────────────────────────────────────────────────
let pendingSyncValue=null;
function onSyncGroupChange(){
  const chk=document.getElementById('sync-group-chk');
  const d=ensureData(state.activeCourse.subId);
  const toEnable=chk.checked;
  // Revert checkbox — wait for confirmation
  chk.checked=d.syncGroups;
  pendingSyncValue=toEnable;
  const title=toEnable?'Activar sincronización de grupos':'Desactivar sincronización de grupos';
  const text=toEnable
    ? 'Al activar, todos los alumnos tendrán el mismo grupo en todas las evaluaciones (basado en su grupo base). Los grupos individuales por evaluación se perderán.'
    : 'Al desactivar, podrás asignar grupos diferentes por evaluación. Los grupos base se mantienen en T1.';
  document.getElementById('sync-modal-title').textContent=title;
  document.getElementById('sync-modal-text').textContent=text;
  document.getElementById('sync-confirm-input').value='';
  
  setTimeout(()=>document.getElementById('sync-confirm-input').focus(),50);
}
function cancelSyncChange(){
  document.getElementById('sync-modal-overlay').classList.remove('show');
  pendingSyncValue=null;
  // Restore checkbox to actual state
  const d=ensureData(state.activeCourse.subId);
  document.getElementById('sync-group-chk').checked=d.syncGroups;
}
function applySyncChange(){
  const val=document.getElementById('sync-confirm-input').value.trim().toLowerCase();
  if(val!=='confirmar'){
    document.getElementById('sync-confirm-input').style.borderColor='#c00';
    document.getElementById('sync-confirm-input').focus(); return;
  }
  document.getElementById('sync-modal-overlay').classList.remove('show');
  
  const d = ensureData(state.activeCourse.subId);
  const isActivating = pendingSyncValue;

  if (isActivating && !d.syncGroups) {
    // ACTIVAR: Tomamos los grupos de la vista actual y los convertimos en el grupo base universal
    d.students.forEach(s => {
      s.group = getStudentGroup(s); 
      s.evalGroups = {}; // Limpiamos las excepciones independientes
    });
  } else if (!isActivating && d.syncGroups) {
    // DESACTIVAR: Copiamos el grupo universal actual a cada una de las evaluaciones (T1, T2...)
    // para que no empiecen desde cero (-), sino que hereden el último grupo asignado.
    d.students.forEach(s => {
      if(!s.evalGroups) s.evalGroups = {};
      d.evals.forEach(ev => {
        s.evalGroups[ev.id] = s.group; 
      });
    });
  }

  d.syncGroups = isActivating;
  pendingSyncValue = null;
  markUnsavedChanges();
  
  renderGroupTabs();
  renderStudentTable();
  renderGroupSelects();
  renderCriteriaTable();
}
document.getElementById('sync-confirm-input').addEventListener('input',e=>{e.target.style.borderColor='#ddd';});
document.getElementById('sync-modal-overlay').addEventListener('click',e=>{if(e.target===document.getElementById('sync-modal-overlay'))cancelSyncChange();});

// ── COMMENT MODAL ─────────────────────────────────────────────────────────────
let commentStudentId=null;
function openCommentModal(student){
  commentStudentId=student.id;
  document.getElementById('comment-modal-title').innerHTML='<i class="fa-regular fa-comment-dots"></i> Comentario';
  document.getElementById('comment-modal-student').textContent=student.name;
  document.getElementById('comment-textarea').value=student.comment||'';
  document.getElementById('comment-modal-overlay').classList.add('show');
  setTimeout(()=>document.getElementById('comment-textarea').focus(),50);
}
function closeCommentModal(){
  document.getElementById('comment-modal-overlay').classList.remove('show');
  commentStudentId=null;
}
function saveComment(){
  if(!commentStudentId)return;
  const d=ensureData(state.activeCourse.subId);
  const student=d.students.find(s=>s.id===commentStudentId);
  if(student){
    student.comment=document.getElementById('comment-textarea').value;
    markUnsavedChanges();
  }
  closeCommentModal();
  renderStudentTable();
}
document.getElementById('comment-modal-overlay').addEventListener('click',e=>{if(e.target===document.getElementById('comment-modal-overlay'))closeCommentModal();});

// ── GROUP NOTES (APUNTES DE GRUPO — COMPARTIDOS EN TODAS LAS EVALUACIONES) ───
function getActiveGroupNotesContext() {
  if (!state.activeCourse) return null;
  const d = ensureData(state.activeCourse.subId);
  if (!d.groupNotes || typeof d.groupNotes !== 'object') d.groupNotes = {};
  const grp = String(state.criteriaGroup || document.getElementById('criteria-group-select')?.value || '1');
  if (!Array.isArray(d.groupNotes[grp])) d.groupNotes[grp] = [];
  return { d, grp, notes: d.groupNotes[grp] };
}

function updateGroupNotesBadge() {
  const badge = document.getElementById('group-notes-badge');
  const btn = document.getElementById('btn-group-notes');
  if (!badge || !btn) return;
  const ctx = getActiveGroupNotesContext();
  const count = ctx ? ctx.notes.length : 0;
  if (count > 0) {
    badge.textContent = count > 99 ? '99+' : String(count);
    badge.style.display = 'inline-flex';
    btn.title = `Apuntes del Grupo ${ctx.grp} (${count})`;
  } else {
    badge.style.display = 'none';
    btn.title = ctx ? `Apuntes del Grupo ${ctx.grp}` : 'Apuntes del grupo';
  }
}

function formatGroupNoteDate(ts) {
  try {
    const dt = new Date(ts);
    return dt.toLocaleString('es-PE', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
  } catch (_) {
    return '';
  }
}

function escapeGroupNoteHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeGroupNoteHtml(rawHtml) {
  const tpl = document.createElement('template');
  tpl.innerHTML = String(rawHtml || '');
  const allowedTags = new Set(['B', 'STRONG', 'I', 'EM', 'U', 'MARK', 'BR', 'UL', 'OL', 'LI', 'P', 'DIV', 'SPAN']);

  function cleanNode(node) {
    if (node.nodeType === Node.TEXT_NODE) {
      return document.createTextNode(node.textContent || '');
    }
    if (node.nodeType !== Node.ELEMENT_NODE) {
      return document.createDocumentFragment();
    }
    const tag = node.tagName.toUpperCase();
    if (!allowedTags.has(tag)) {
      const frag = document.createDocumentFragment();
      Array.from(node.childNodes).forEach(ch => frag.appendChild(cleanNode(ch)));
      return frag;
    }
    // Preserve highlight background spans as <mark>
    let outTag = tag.toLowerCase();
    if (tag === 'SPAN') {
      const bg = (node.style && node.style.backgroundColor) ? node.style.backgroundColor.trim() : '';
      if (bg && bg !== 'transparent' && bg !== 'rgba(0, 0, 0, 0)') {
        outTag = 'mark';
      } else {
        const frag = document.createDocumentFragment();
        Array.from(node.childNodes).forEach(ch => frag.appendChild(cleanNode(ch)));
        return frag;
      }
    }
    const el = document.createElement(outTag);
    Array.from(node.childNodes).forEach(ch => el.appendChild(cleanNode(ch)));
    return el;
  }

  const out = document.createElement('div');
  Array.from(tpl.content.childNodes).forEach(ch => out.appendChild(cleanNode(ch)));
  return out.innerHTML.trim();
}

function getGroupNoteDraftKey(ctx, suffix = '') {
  if (!state.activeCourse || !ctx) return null;
  return `egeorge_gn_draft${suffix}_${state.activeCourse.subId}_${ctx.grp}`;
}

function saveGroupNoteDraft() {
  const ctx = getActiveGroupNotesContext();
  const key = getGroupNoteDraftKey(ctx);
  if (!key) return;
  const titleInp = document.getElementById('group-note-title-input');
  const inp = document.getElementById('group-note-input');
  const title = (titleInp ? titleInp.value : '').trim();
  const plain = (inp ? inp.innerText : '').trim();
  try {
    if (!title && !plain) {
      localStorage.removeItem(key);
      return;
    }
    localStorage.setItem(key, JSON.stringify({
      title: titleInp ? titleInp.value : '',
      html: inp ? sanitizeGroupNoteHtml(inp.innerHTML) : '',
      updatedAt: Date.now()
    }));
  } catch (_) {}
}

function clearGroupNoteDraft() {
  const ctx = getActiveGroupNotesContext();
  const key = getGroupNoteDraftKey(ctx);
  if (!key) return;
  try { localStorage.removeItem(key); } catch (_) {}
}

function loadGroupNoteDraft(ctx) {
  const key = getGroupNoteDraftKey(ctx);
  if (!key) return null;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && ((parsed.title || '').trim() || (parsed.html || '').trim())) {
      return { title: parsed.title || '', html: parsed.html || '' };
    }
  } catch (_) {}
  return null;
}

function saveGroupNoteEditDraft(noteId, title, html) {
  const ctx = getActiveGroupNotesContext();
  const key = getGroupNoteDraftKey(ctx, '_edit');
  if (!key) return;
  try {
    localStorage.setItem(key, JSON.stringify({
      noteId,
      title: title || '',
      html: sanitizeGroupNoteHtml(html || ''),
      updatedAt: Date.now()
    }));
  } catch (_) {}
}

function clearGroupNoteEditDraft() {
  const ctx = getActiveGroupNotesContext();
  const key = getGroupNoteDraftKey(ctx, '_edit');
  if (!key) return;
  try { localStorage.removeItem(key); } catch (_) {}
}

function loadGroupNoteEditDraft(ctx) {
  const key = getGroupNoteDraftKey(ctx, '_edit');
  if (!key) return null;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.noteId) {
      return { noteId: parsed.noteId, title: parsed.title || '', html: parsed.html || '' };
    }
  } catch (_) {}
  return null;
}

function execGroupNoteCmd(cmd, value, targetIdOrEl) {
  const editor = typeof targetIdOrEl === 'string' ? document.getElementById(targetIdOrEl) : targetIdOrEl;
  if (!editor) return;
  editor.focus();
  if (cmd === 'highlight') {
    const sel = window.getSelection();
    if (sel && sel.rangeCount && !sel.isCollapsed) {
      const parentMark = sel.anchorNode && (sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentElement)?.closest('mark');
      if (parentMark && editor.contains(parentMark)) {
        const textNode = document.createTextNode(parentMark.textContent || '');
        parentMark.replaceWith(textNode);
      } else {
        document.execCommand('hiliteColor', false, 'rgba(250, 204, 21, 0.45)');
      }
    }
  } else {
    document.execCommand(cmd, false, value);
  }
  if (editor.id === 'group-note-input') {
    saveGroupNoteDraft();
  } else {
    editor.dispatchEvent(new Event('input', { bubbles: true }));
  }
}

function toggleGroupNoteComposer(show, clearDraft = false) {
  const composer = document.getElementById('group-note-composer');
  const triggerBtn = document.getElementById('btn-toggle-group-note-composer');
  const titleInp = document.getElementById('group-note-title-input');
  const inp = document.getElementById('group-note-input');
  if (!composer) return;
  composer.style.display = show ? 'flex' : 'none';
  if (triggerBtn) triggerBtn.style.visibility = show ? 'hidden' : 'visible';
  if (show) {
    setTimeout(() => { if (inp) inp.focus(); }, 40);
  } else if (clearDraft) {
    if (titleInp) titleInp.value = '';
    if (inp) inp.innerHTML = '';
    clearGroupNoteDraft();
  }
}

function openGroupNotesModal() {
  const ctx = getActiveGroupNotesContext();
  if (!ctx) {
    showToast('Selecciona un curso primero.', 'warning');
    return;
  }
  const titleEl = document.getElementById('group-notes-modal-title');
  if (titleEl) titleEl.innerHTML = `<i class="fa-regular fa-note-sticky"></i> Apuntes — Grupo ${escapeGroupNoteHtml(ctx.grp)}`;
  renderGroupNotesList();
  const draft = loadGroupNoteDraft(ctx);
  if (draft) {
    toggleGroupNoteComposer(true);
    const titleInp = document.getElementById('group-note-title-input');
    const inp = document.getElementById('group-note-input');
    if (titleInp) titleInp.value = draft.title || '';
    if (inp) inp.innerHTML = sanitizeGroupNoteHtml(draft.html || '');
  } else {
    toggleGroupNoteComposer(false, false);
  }
  const editDraft = loadGroupNoteEditDraft(ctx);
  if (editDraft && ctx.notes.some(n => n.id === editDraft.noteId)) {
    const itemEl = document.querySelector(`#group-notes-list .group-note-item[data-note-id="${editDraft.noteId}"]`);
    if (itemEl) startEditGroupNote(editDraft.noteId, itemEl, editDraft);
  }
  document.getElementById('group-notes-modal-overlay').classList.add('show');
}

function closeGroupNotesModal() {
  const composer = document.getElementById('group-note-composer');
  if (composer && composer.style.display !== 'none') {
    saveGroupNoteDraft();
  }
  const ov = document.getElementById('group-notes-modal-overlay');
  if (ov) ov.classList.remove('show');
}

function renderGroupNotesList() {
  const listEl = document.getElementById('group-notes-list');
  if (!listEl) return;
  const ctx = getActiveGroupNotesContext();
  if (!ctx || !ctx.notes.length) {
    listEl.innerHTML = '<div class="group-notes-empty">Aún no hay apuntes registrados para este grupo.</div>';
    updateGroupNotesBadge();
    return;
  }
  listEl.innerHTML = '';
  ctx.notes.forEach((note) => {
    const item = document.createElement('div');
    item.className = 'group-note-item';
    item.dataset.noteId = note.id;

    const meta = document.createElement('div');
    meta.className = 'group-note-meta';
    const titleSpan = document.createElement('span');
    titleSpan.className = 'group-note-meta-title';
    titleSpan.textContent = (note.title || '').trim();
    const actions = document.createElement('div');
    actions.className = 'group-note-actions';

    const btnEdit = document.createElement('button');
    btnEdit.type = 'button';
    btnEdit.className = 'group-note-action-btn';
    btnEdit.title = 'Editar apunte';
    btnEdit.innerHTML = '<i class="fa-regular fa-pen-to-square"></i>';
    btnEdit.onclick = () => startEditGroupNote(note.id, item);

    const btnDel = document.createElement('button');
    btnDel.type = 'button';
    btnDel.className = 'group-note-action-btn del';
    btnDel.title = 'Eliminar apunte';
    btnDel.innerHTML = '<i class="fa-solid fa-xmark"></i>';
    btnDel.onclick = () => deleteGroupNote(note.id);

    actions.appendChild(btnEdit);
    actions.appendChild(btnDel);
    meta.appendChild(titleSpan);
    meta.appendChild(actions);

    const textDiv = document.createElement('div');
    textDiv.className = 'group-note-text';
    if (note.html) {
      textDiv.innerHTML = sanitizeGroupNoteHtml(note.html);
    } else {
      textDiv.textContent = note.text || '';
    }

    item.appendChild(meta);
    item.appendChild(textDiv);
    listEl.appendChild(item);
  });
  updateGroupNotesBadge();
}

function addGroupNote() {
  const ctx = getActiveGroupNotesContext();
  if (!ctx) return;
  const titleInp = document.getElementById('group-note-title-input');
  const inp = document.getElementById('group-note-input');
  const title = (titleInp ? titleInp.value : '').trim();
  const plain = (inp ? inp.innerText : '').trim();
  const cleanHtml = inp ? sanitizeGroupNoteHtml(inp.innerHTML) : '';
  if (!plain && !title) {
    if (inp) inp.focus();
    return;
  }
  ctx.notes.unshift({
    id: 'gn_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
    title,
    text: plain,
    html: cleanHtml,
    createdAt: Date.now()
  });
  if (titleInp) titleInp.value = '';
  if (inp) inp.innerHTML = '';
  clearGroupNoteDraft();
  markUnsavedChanges();
  renderGroupNotesList();
  toggleGroupNoteComposer(false, true);
  const listEl = document.getElementById('group-notes-list');
  if (listEl) listEl.scrollTop = 0;
}

function startEditGroupNote(noteId, itemEl, restoredDraft = null) {
  const ctx = getActiveGroupNotesContext();
  if (!ctx) return;
  const note = ctx.notes.find(n => n.id === noteId);
  if (!note) return;
  const textDiv = itemEl.querySelector('.group-note-text');
  if (!textDiv || itemEl.querySelector('.gn-editor-wrap')) return;

  const titleEdit = document.createElement('input');
  titleEdit.type = 'text';
  titleEdit.maxLength = 80;
  titleEdit.className = 'group-note-title-input';
  titleEdit.placeholder = 'Título del apunte (opcional)...';
  titleEdit.value = restoredDraft ? (restoredDraft.title || '') : (note.title || '');
  titleEdit.style.marginBottom = '6px';

  const wrap = document.createElement('div');
  wrap.className = 'gn-editor-wrap';

  const toolbar = document.createElement('div');
  toolbar.className = 'gn-toolbar';

  const ed = document.createElement('div');
  ed.className = 'gn-editor';
  ed.contentEditable = 'true';
  ed.style.minHeight = '60px';
  if (restoredDraft) {
    ed.innerHTML = sanitizeGroupNoteHtml(restoredDraft.html || '');
  } else {
    ed.innerHTML = note.html ? sanitizeGroupNoteHtml(note.html) : escapeGroupNoteHtml(note.text || '').replace(/\n/g, '<br>');
  }

  const tools = [
    { cmd: 'bold', icon: 'fa-solid fa-bold', title: 'Negrita (Ctrl+B)' },
    { cmd: 'italic', icon: 'fa-solid fa-italic', title: 'Cursiva (Ctrl+I)' },
    { cmd: 'underline', icon: 'fa-solid fa-underline', title: 'Subrayado (Ctrl+U)' },
    { sep: true },
    { cmd: 'insertUnorderedList', icon: 'fa-solid fa-list-ul', title: 'Lista con viñetas' },
    { cmd: 'highlight', icon: 'fa-solid fa-highlighter', title: 'Resaltar texto' },
    { sep: true },
    { cmd: 'removeFormat', icon: 'fa-solid fa-eraser', title: 'Quitar formato' }
  ];
  tools.forEach(t => {
    if (t.sep) {
      const sep = document.createElement('span');
      sep.className = 'gn-tool-sep';
      toolbar.appendChild(sep);
      return;
    }
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'gn-tool-btn';
    b.title = t.title;
    b.innerHTML = `<i class="${t.icon}"></i>`;
    b.onmousedown = e => e.preventDefault();
    b.onclick = () => execGroupNoteCmd(t.cmd, null, ed);
    toolbar.appendChild(b);
  });

  wrap.appendChild(toolbar);
  wrap.appendChild(ed);

  const editContainer = document.createElement('div');
  editContainer.style.cssText = 'display:flex;flex-direction:column;gap:6px;';
  editContainer.appendChild(titleEdit);
  editContainer.appendChild(wrap);

  const persistEditDraft = () => saveGroupNoteEditDraft(noteId, titleEdit.value, ed.innerHTML);
  titleEdit.addEventListener('input', persistEditDraft);
  ed.addEventListener('input', persistEditDraft);

  const row = document.createElement('div');
  row.style.cssText = 'display:flex;justify-content:flex-end;gap:6px;margin-top:6px;';
  const btnCancel = document.createElement('button');
  btnCancel.type = 'button';
  btnCancel.className = 'btn-cancel';
  btnCancel.style.cssText = 'padding:4px 10px;font-size:11.5px;';
  btnCancel.textContent = 'Cancelar';
  btnCancel.onclick = () => {
    clearGroupNoteEditDraft();
    renderGroupNotesList();
  };

  const btnSave = document.createElement('button');
  btnSave.type = 'button';
  btnSave.className = 'btn-confirm';
  btnSave.style.cssText = 'padding:4px 12px;font-size:11.5px;';
  btnSave.textContent = 'Guardar';
  btnSave.onclick = () => {
    clearGroupNoteEditDraft();
    const updatedTitle = titleEdit.value.trim();
    const updatedPlain = ed.innerText.trim();
    if (!updatedPlain && !updatedTitle) {
      deleteGroupNote(noteId);
      return;
    }
    note.title = updatedTitle;
    note.text = updatedPlain;
    note.html = sanitizeGroupNoteHtml(ed.innerHTML);
    note.updatedAt = Date.now();
    markUnsavedChanges();
    renderGroupNotesList();
  };

  ed.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      btnSave.click();
    }
  });

  row.appendChild(btnCancel);
  row.appendChild(btnSave);
  textDiv.replaceWith(editContainer);
  itemEl.appendChild(row);
  ed.focus();
}

function deleteGroupNote(noteId) {
  const ctx = getActiveGroupNotesContext();
  if (!ctx) return;
  const idx = ctx.notes.findIndex(n => n.id === noteId);
  if (idx !== -1) {
    ctx.notes.splice(idx, 1);
    markUnsavedChanges();
    renderGroupNotesList();
  }
}

(function initGroupNotesEvents() {
  const ov = document.getElementById('group-notes-modal-overlay');
  let _gnMouseDownOnOverlay = false;
  if (ov) {
    ov.addEventListener('mousedown', e => {
      _gnMouseDownOnOverlay = (e.target === ov);
    });
    ov.addEventListener('click', e => {
      if (e.target === ov && _gnMouseDownOnOverlay) closeGroupNotesModal();
      _gnMouseDownOnOverlay = false;
    });
  }
  const titleInp = document.getElementById('group-note-title-input');
  if (titleInp) {
    titleInp.addEventListener('input', saveGroupNoteDraft);
  }
  const inp = document.getElementById('group-note-input');
  if (inp) {
    inp.addEventListener('input', saveGroupNoteDraft);
    inp.addEventListener('keydown', e => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        addGroupNote();
      }
    });
  }
})();

// ── CONTÓMETRO / CRONÓMETRO DE PRESENTACIONES ─────────────────────────────────
const presentationTimer = {
  mode: 'countdown', // 'countdown' | 'stopwatch'
  presetSeconds: 300, // 5 min default
  seconds: 300,
  remainingMs: 300000,
  lastTickAt: 0,
  running: false,
  soundEnabled: true,
  soundType: 'alarm',
  volume: 1.0,
  casting: false,
  castStatus: 'idle',
  castStatusLabel: '',
  castSeq: 0,
  castHostId: 'h_' + Math.random().toString(36).slice(2, 10),
  castMqttDebounceTimer: null,
  castGroupMode: false,
  castGroupId: null,
  castAlarmId: 0,
  castCelebrationId: 0,
  castCelebrationAt: 0,
  castCelebrationConfig: null,
  castCode: '',
  castNote: '',
  castNoteId: 0,
  castNoteShake: true,
  intervalId: null
};

const TIMER_AUDIO_PREFS_KEY = 'egeorge_timer_audio_prefs';
const TIMER_CAST_CODE_KEY = 'egeorge_timer_cast_code';
const TIMER_NTFY_SIG_PREFIX = 'egeorge_notas_sig_';
const TIMER_MQTT_PREFIX = 'egeorge/notas/timer/';
const TIMER_MQTT_BROKERS = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://mqtt.eclipseprojects.io:443/mqtt'
];
const TIMER_MQTT_FALLBACK_BROKER = 'wss://broker.hivemq.com:8884/mqtt';
const TIMER_RTC_CONFIG = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' }
  ]
};

let timerCastPool = null;
let timerNtfyEs = null;
let timerNtfyReady = false;
const timerPeers = new Map();
const timerSeenSignals = new Set();
let timerP2pPingInterval = null;
let timerConnectTimeout = null;
let _activeCelebrations = 0;

function publishTimerSignal(code, obj) {
  if (!code || !obj) return;
  const body = JSON.stringify(obj);
  if (timerCastPool && timerCastPool.getReadyCount() > 0) {
    timerCastPool.publish(TIMER_MQTT_PREFIX + code + '/signal', body, false);
  }
  fetch('https://ntfy.sh/' + TIMER_NTFY_SIG_PREFIX + code, {
    method: 'POST',
    body
  }).catch(() => {});
}

function createTimerMqttPool({ clientPrefix, topics, onMessage, onStatusChange }) {
  const enc = new TextEncoder();
  const dec = new TextDecoder();
  const sockets = new Map();
  let nextPktId = 1;
  let closed = false;
  let fallbackTimer = null;
  let fallbackStarted = false;

  function encodeRemLen(len) {
    const out = [];
    let x = len;
    do {
      let b = x % 128;
      x = Math.floor(x / 128);
      if (x > 0) b |= 128;
      out.push(b);
    } while (x > 0);
    return out;
  }

  function encodeStr(str) {
    const utf8 = enc.encode(String(str || ''));
    const out = new Uint8Array(2 + utf8.length);
    out[0] = (utf8.length >> 8) & 0xff;
    out[1] = utf8.length & 0xff;
    out.set(utf8, 2);
    return out;
  }

  function buildConnectPacket(clientId) {
    const cid = encodeStr(clientId);
    const vh = [0x00, 0x04, 0x4d, 0x51, 0x54, 0x54, 0x04, 0x02, 0x00, 0x2d];
    const remLen = encodeRemLen(vh.length + cid.length);
    const pkt = new Uint8Array(1 + remLen.length + vh.length + cid.length);
    let o = 0;
    pkt[o++] = 0x10;
    pkt.set(remLen, o); o += remLen.length;
    pkt.set(vh, o); o += vh.length;
    pkt.set(cid, o);
    return pkt;
  }

  function buildSubscribePacket(topicList) {
    const pktId = nextPktId++ & 0xffff || 1;
    const parts = [];
    let total = 2;
    topicList.forEach(t => {
      const s = encodeStr(t);
      parts.push(s);
      total += s.length + 1;
    });
    const remLen = encodeRemLen(total);
    const pkt = new Uint8Array(1 + remLen.length + total);
    let o = 0;
    pkt[o++] = 0x82;
    pkt.set(remLen, o); o += remLen.length;
    pkt[o++] = (pktId >> 8) & 0xff;
    pkt[o++] = pktId & 0xff;
    parts.forEach(s => {
      pkt.set(s, o); o += s.length;
      pkt[o++] = 0x00;
    });
    return pkt;
  }

  function buildPublishPacket(topic, payloadStr, retain) {
    const t = encodeStr(topic);
    const body = enc.encode(String(payloadStr || ''));
    const remLen = encodeRemLen(t.length + body.length);
    const pkt = new Uint8Array(1 + remLen.length + t.length + body.length);
    let o = 0;
    pkt[o++] = retain ? 0x31 : 0x30;
    pkt.set(remLen, o); o += remLen.length;
    pkt.set(t, o); o += t.length;
    pkt.set(body, o);
    return pkt;
  }

  function getReadyCount() {
    let n = 0;
    sockets.forEach(st => {
      if (st.ready && st.ws && st.ws.readyState === WebSocket.OPEN) n++;
    });
    return n;
  }

  function connectBroker(url, idx) {
    if (closed || sockets.has(url)) return;
    const stateObj = {
      url,
      ws: null,
      ready: false,
      rxBuf: new Uint8Array(0),
      pingTimer: null,
      retryTimer: null,
      backoff: 1500
    };
    sockets.set(url, stateObj);

    const openSocket = () => {
      if (closed) return;
      stateObj.ready = false;
      stateObj.rxBuf = new Uint8Array(0);
      let ws;
      try {
        ws = new WebSocket(url, 'mqtt');
        ws.binaryType = 'arraybuffer';
      } catch (_) {
        scheduleReconnect();
        return;
      }
      stateObj.ws = ws;

      const handlePacket = (hdr, body) => {
        const type = (hdr >> 4) & 0x0f;
        if (type === 2) {
          if (body.length >= 2 && body[1] === 0) {
            stateObj.ready = true;
            stateObj.backoff = 1500;
            if (topics && topics.length) {
              try { ws.send(buildSubscribePacket(topics)); } catch (_) {}
            }
            if (stateObj.pingTimer) clearInterval(stateObj.pingTimer);
            stateObj.pingTimer = setInterval(() => {
              if (!closed && ws.readyState === WebSocket.OPEN) {
                try { ws.send(new Uint8Array([0xc0, 0x00])); } catch (_) {}
              }
            }, 25000);
            if (onStatusChange) onStatusChange(getReadyCount(), url);
          } else {
            try { ws.close(); } catch (_) {}
          }
        } else if (type === 3) {
          if (body.length < 2) return;
          const tLen = (body[0] << 8) | body[1];
          if (2 + tLen > body.length) return;
          const topic = dec.decode(body.subarray(2, 2 + tLen));
          let pos = 2 + tLen;
          const qos = (hdr >> 1) & 0x03;
          if (qos > 0) {
            if (pos + 2 > body.length) return;
            const pid1 = body[pos];
            const pid2 = body[pos + 1];
            pos += 2;
            if (qos === 1 && ws.readyState === WebSocket.OPEN) {
              try { ws.send(new Uint8Array([0x40, 0x02, pid1, pid2])); } catch (_) {}
            }
          }
          const payload = dec.decode(body.subarray(pos));
          const isRetained = (hdr & 0x01) === 1;
          if (onMessage) onMessage(topic, payload, isRetained);
        }
      };

      const scheduleReconnect = () => {
        if (stateObj.pingTimer) {
          clearInterval(stateObj.pingTimer);
          stateObj.pingTimer = null;
        }
        const wasReady = stateObj.ready;
        stateObj.ready = false;
        if (wasReady && onStatusChange) onStatusChange(getReadyCount(), url);
        if (closed || stateObj.retryTimer) return;
        const delay = stateObj.backoff;
        stateObj.backoff = Math.min(10000, Math.round(stateObj.backoff * 1.6));
        stateObj.retryTimer = setTimeout(() => {
          stateObj.retryTimer = null;
          openSocket();
        }, delay);
      };

      ws.onopen = () => {
        if (closed) { try { ws.close(); } catch (_) {} return; }
        const cid = `${clientPrefix}_${idx}_${Math.random().toString(36).slice(2, 8)}`.slice(0, 23);
        try { ws.send(buildConnectPacket(cid)); } catch (_) {}
      };

      ws.onmessage = ev => {
        if (closed || !(ev.data instanceof ArrayBuffer)) return;
        const chunk = new Uint8Array(ev.data);
        const merged = new Uint8Array(stateObj.rxBuf.length + chunk.length);
        merged.set(stateObj.rxBuf, 0);
        merged.set(chunk, stateObj.rxBuf.length);
        stateObj.rxBuf = merged;

        while (stateObj.rxBuf.length >= 2) {
          let mul = 1;
          let remLen = 0;
          let pos = 1;
          let incomplete = false;
          while (true) {
            if (pos >= stateObj.rxBuf.length) {
              incomplete = true;
              break;
            }
            const b = stateObj.rxBuf[pos++];
            remLen += (b & 127) * mul;
            if ((b & 128) === 0) break;
            mul *= 128;
            if (pos > 5) {
              stateObj.rxBuf = new Uint8Array(0);
              incomplete = true;
              break;
            }
          }
          if (incomplete || stateObj.rxBuf.length < pos + remLen) break;
          const hdr = stateObj.rxBuf[0];
          const body = stateObj.rxBuf.subarray(pos, pos + remLen);
          stateObj.rxBuf = stateObj.rxBuf.subarray(pos + remLen);
          handlePacket(hdr, body);
        }
      };

      ws.onerror = () => {};
      ws.onclose = () => scheduleReconnect();
    };

    openSocket();
  }

  TIMER_MQTT_BROKERS.forEach((url, idx) => connectBroker(url, idx));
  fallbackTimer = setTimeout(() => {
    fallbackTimer = null;
    if (!closed && !fallbackStarted && getReadyCount() === 0 && TIMER_MQTT_FALLBACK_BROKER) {
      fallbackStarted = true;
      connectBroker(TIMER_MQTT_FALLBACK_BROKER, 9);
    }
  }, 4500);

  return {
    publish(topic, payloadStr, retain = false) {
      if (closed) return 0;
      const pkt = buildPublishPacket(topic, payloadStr, retain);
      let sent = 0;
      sockets.forEach(st => {
        if (st.ready && st.ws && st.ws.readyState === WebSocket.OPEN) {
          try {
            st.ws.send(pkt);
            sent++;
          } catch (_) {}
        }
      });
      return sent;
    },
    getReadyCount,
    close() {
      closed = true;
      if (fallbackTimer) {
        clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
      sockets.forEach(st => {
        if (st.pingTimer) clearInterval(st.pingTimer);
        if (st.retryTimer) clearTimeout(st.retryTimer);
        if (st.ws && st.ws.readyState === WebSocket.OPEN) {
          try { st.ws.send(new Uint8Array([0xe0, 0x00])); } catch (_) {}
        }
        if (st.ws) {
          try { st.ws.close(); } catch (_) {}
        }
      });
      sockets.clear();
    }
  };
}

function waitForIceGathering(pc, timeoutMs = 1500) {
  return new Promise(resolve => {
    if (!pc || pc.iceGatheringState === 'complete') {
      resolve();
      return;
    }
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      pc.removeEventListener('icegatheringstatechange', onState);
      resolve();
    };
    const onState = () => {
      if (pc.iceGatheringState === 'complete') finish();
    };
    const timer = setTimeout(finish, timeoutMs);
    pc.addEventListener('icegatheringstatechange', onState);
  });
}

function getOrCreateTimerCastCode() {
  if (presentationTimer.castCode) return presentationTimer.castCode;
  let code = '';
  try { code = localStorage.getItem(TIMER_CAST_CODE_KEY) || ''; } catch (_) {}
  if (!/^[A-Z0-9]{4,12}$/.test(code)) {
    code = String(Math.floor(1000 + Math.random() * 9000));
    try { localStorage.setItem(TIMER_CAST_CODE_KEY, code); } catch (_) {}
  }
  presentationTimer.castCode = code;
  return code;
}

function getTimerViewerUrl(forLocalPreview = false) {
  const code = getOrCreateTimerCastCode();
  const isHttp = location.protocol === 'http:' || location.protocol === 'https:';
  if (isHttp) {
    return new URL('timer.html?sala=' + code, location.href).href;
  }
  return forLocalPreview
    ? ('timer.html?sala=' + code)
    : ('https://egeostyle.github.io/notas/timer.html?sala=' + code);
}

function updateCastStatusUI(status, customLabel = '') {
  presentationTimer.castStatus = status;
  presentationTimer.castStatusLabel = customLabel;
  const btn = document.getElementById('pt-cast-btn');
  const dot = document.getElementById('pt-cast-status-dot');
  const badge = document.getElementById('pt-cast-status-badge');
  if (btn) {
    btn.classList.toggle('cast-active', presentationTimer.casting && status !== 'error');
    btn.classList.toggle('cast-error', presentationTimer.casting && status === 'error');
  }
  if (dot) {
    dot.classList.toggle('sending', status === 'sending');
    dot.classList.toggle('error', status === 'error');
  }
  if (badge) {
    badge.classList.toggle('sending', status === 'sending');
    badge.classList.toggle('error', status === 'error');
    badge.textContent = customLabel || (
      status === 'error'
        ? 'Sin conexión'
        : status === 'sending'
          ? 'Conectando...'
          : status === 'p2p'
            ? 'P2P directo'
            : status === 'idle'
              ? 'Desconectado'
              : 'En vivo'
    );
  }
}

function getOpenP2PCount() {
  let count = 0;
  timerPeers.forEach(peer => {
    if (peer.dc && peer.dc.readyState === 'open') count++;
  });
  return count;
}

function refreshCastStatusUI() {
  if (!presentationTimer.casting) {
    updateCastStatusUI('idle', 'Desconectado');
    return;
  }
  const openP2P = getOpenP2PCount();
  if (openP2P > 0) {
    if (timerConnectTimeout) {
      clearTimeout(timerConnectTimeout);
      timerConnectTimeout = null;
    }
    updateCastStatusUI('p2p', openP2P > 1 ? `P2P directo (${openP2P})` : 'P2P directo');
    return;
  }
  const mqttReady = timerCastPool ? timerCastPool.getReadyCount() : 0;
  if (mqttReady > 0 || timerNtfyReady) {
    if (timerConnectTimeout) {
      clearTimeout(timerConnectTimeout);
      timerConnectTimeout = null;
    }
    updateCastStatusUI('ok', 'En vivo');
    return;
  }
  if (presentationTimer.castStatus === 'error') {
    updateCastStatusUI('error', 'Sin conexión');
  } else {
    updateCastStatusUI('sending', 'Conectando...');
  }
}

function buildProjectedGroupSnapshot() {
  if (!presentationTimer.castGroupMode || !presentationTimer.castGroupId || !state.activeCourse) return null;
  const d = ensureData(state.activeCourse.subId);
  const ev = d && d.evals ? d.evals[d.activeEvalIdx] : null;
  if (!d || !ev) return null;
  const grp = String(presentationTimer.castGroupId);
  const members = (d.students || [])
    .filter(s => s && !s._sep && String(getStudentGroup(s)) === grp)
    .map(s => ({
      name: (s.name || '').trim(),
      absent: Boolean(s.absent || s.warned),
      delegate: d.delegateId === s.id
    }));
  const scores = (ev.groupScores && ev.groupScores[grp]) ? ev.groupScores[grp] : {};
  const criteria = (ev.criteria || []).map((c, idx) => ({
    name: (c.name || '').replace(/[\u200B-\u200D\uFEFF]/g, '').trim(),
    score: (scores[idx] !== undefined && scores[idx] !== null && scores[idx] !== '') ? Number(scores[idx]) : null
  }));
  const finalNote = (scores.__final !== undefined && scores.__final !== null) ? Number(scores.__final) : null;
  const courseName = [state.activeCourse.parentName, state.activeCourse.subName].filter(Boolean).join(' · ');
  return {
    courseName,
    evalName: ev.name || '',
    group: grp,
    members,
    criteria,
    finalNote
  };
}

function updateTimerGroupCastButtons() {
  const btns = [
    document.getElementById('pt-cast-group-btn'),
    document.getElementById('pt-mini-group-btn')
  ].filter(Boolean);
  if (!btns.length) return;

  const isGroupMode = !!(presentationTimer.castGroupMode && presentationTimer.castGroupId);
  const hasCourse = !!state.activeCourse;
  const grp = state.activeGroup;
  const hasSpecificGroup = hasCourse && grp && grp !== 'all';

  btns.forEach(btn => {
    if (isGroupMode) {
      btn.disabled = false;
      btn.classList.add('active');
      btn.innerHTML = `<i class="fa-solid fa-clock"></i><span>Volver al reloj (Grupo ${escapeGroupNoteHtml(String(presentationTimer.castGroupId))})</span>`;
      btn.title = 'Salir de vista de grupo y volver al reloj';
    } else if (!hasCourse) {
      btn.disabled = true;
      btn.classList.remove('active');
      btn.innerHTML = '<i class="fa-solid fa-users-viewfinder"></i><span>Selecciona un curso</span>';
      btn.title = 'Selecciona un curso primero';
    } else if (!hasSpecificGroup) {
      btn.disabled = true;
      btn.classList.remove('active');
      btn.innerHTML = '<i class="fa-solid fa-users-viewfinder"></i><span>Elige un grupo para mostrar</span>';
      btn.title = 'Cambia a una pestaña de grupo para proyectarlo';
    } else {
      btn.disabled = false;
      btn.classList.remove('active');
      btn.innerHTML = `<i class="fa-solid fa-users-viewfinder"></i><span>Mostrar Grupo ${escapeGroupNoteHtml(String(grp))}</span>`;
      btn.title = `Congela el tiempo y proyecta integrantes y criterios del Grupo ${grp}`;
    }
  });
}

function exitTimerGroupCastIfActive() {
  const wasActive = !!presentationTimer.castGroupMode;
  presentationTimer.castGroupMode = false;
  presentationTimer.castGroupId = null;
  updateTimerGroupCastButtons();
  if (wasActive && presentationTimer.casting) {
    broadcastTimerState();
  }
}

function toggleTimerGroupCast() {
  if (presentationTimer.castGroupMode) {
    exitTimerGroupCastIfActive();
    return;
  }
  if (!state.activeCourse || !state.activeGroup || state.activeGroup === 'all') {
    showToast('Selecciona la pestaña de un grupo primero.', 'warning');
    updateTimerGroupCastButtons();
    return;
  }
  if (presentationTimer.running) {
    syncPresentationTimerMs();
    clearInterval(presentationTimer.intervalId);
    presentationTimer.intervalId = null;
    presentationTimer.running = false;
    updateTimerUI();
  }
  presentationTimer.castGroupMode = true;
  presentationTimer.castGroupId = String(state.activeGroup);
  updateTimerGroupCastButtons();
  if (!presentationTimer.casting) {
    toggleTimerBroadcast(true);
  } else {
    broadcastTimerState();
  }
}

function showTimerExtraMinutePrompt() {
  const el = document.getElementById('pt-extra-min-toast');
  if (el) el.classList.add('show');
}

function dismissTimerExtraMinutePrompt() {
  const el = document.getElementById('pt-extra-min-toast');
  if (el) el.classList.remove('show');
}

function acceptTimerExtraMinute() {
  dismissTimerExtraMinutePrompt();
  if (presentationTimer.intervalId) {
    clearInterval(presentationTimer.intervalId);
    presentationTimer.intervalId = null;
  }
  presentationTimer.mode = 'countdown';
  document.getElementById('pt-mode-countdown')?.classList.add('active');
  document.getElementById('pt-mode-stopwatch')?.classList.remove('active');
  const opts = document.getElementById('pt-countdown-options');
  const plusBtn = document.getElementById('pt-plus-btn');
  if (opts) opts.style.display = 'flex';
  if (plusBtn) plusBtn.style.display = 'inline-flex';
  presentationTimer.remainingMs = 60000;
  presentationTimer.seconds = 60;
  presentationTimer.running = true;
  presentationTimer.lastTickAt = Date.now();
  updateTimerUI();
  broadcastTimerState();
  presentationTimer.intervalId = setInterval(() => {
    if (syncPresentationTimerMs()) {
      updateTimerUI();
    }
  }, 100);
}

function buildTimerCastPayload() {
  if (presentationTimer.running) syncPresentationTimerMs();
  const exactMs = Math.max(0, Math.round(
    typeof presentationTimer.remainingMs === 'number'
      ? presentationTimer.remainingMs
      : (presentationTimer.seconds * 1000)
  ));
  presentationTimer.castSeq += 1;
  const hasFreshCelebration = !!(
    presentationTimer.castCelebrationId &&
    presentationTimer.castCelebrationConfig &&
    (Date.now() - (presentationTimer.castCelebrationAt || 0)) < 5000
  );
  return JSON.stringify({
    type: 'state',
    hostId: presentationTimer.castHostId,
    seq: presentationTimer.castSeq,
    mode: presentationTimer.mode,
    seconds: presentationTimer.seconds,
    remainingMs: exactMs,
    presetSeconds: presentationTimer.presetSeconds,
    running: presentationTimer.running,
    sentAt: Date.now(),
    soundEnabled: !!presentationTimer.soundEnabled,
    soundType: presentationTimer.soundType || 'alarm',
    volume: presentationTimer.volume || 1.0,
    alarmId: presentationTimer.castAlarmId || 0,
    note: presentationTimer.castNote || '',
    noteId: presentationTimer.castNoteId || 0,
    noteShake: !!presentationTimer.castNoteShake,
    groupView: buildProjectedGroupSnapshot(),
    celebrationId: hasFreshCelebration ? presentationTimer.castCelebrationId : 0,
    celebrationConfig: hasFreshCelebration ? presentationTimer.castCelebrationConfig : null
  });
}

function syncPresentationTimerMs() {
  if (!presentationTimer.running || !presentationTimer.lastTickAt) return false;
  const now = Date.now();
  const delta = Math.max(0, now - presentationTimer.lastTickAt);
  presentationTimer.lastTickAt = now;
  const prevSec = presentationTimer.seconds;
  if (presentationTimer.mode === 'countdown') {
    presentationTimer.remainingMs = Math.max(0, presentationTimer.remainingMs - delta);
    presentationTimer.seconds = Math.ceil(presentationTimer.remainingMs / 1000);
    if (presentationTimer.remainingMs <= 0) {
      clearInterval(presentationTimer.intervalId);
      presentationTimer.intervalId = null;
      presentationTimer.running = false;
      presentationTimer.seconds = 0;
      presentationTimer.remainingMs = 0;
      presentationTimer.castAlarmId = Date.now();
      playTimerChime();
      broadcastTimerState();
      showTimerExtraMinutePrompt();
    }
  } else {
    presentationTimer.remainingMs += delta;
    presentationTimer.seconds = Math.floor(presentationTimer.remainingMs / 1000);
  }
  return presentationTimer.seconds !== prevSec || !presentationTimer.running;
}

function broadcastTimerState(opts = {}) {
  if (!presentationTimer.casting || !presentationTimer.castCode) return;
  const payload = buildTimerCastPayload();
  let openP2P = 0;
  let hasConnectingPeer = false;

  timerPeers.forEach(peer => {
    if (peer.dc && peer.dc.readyState === 'open') {
      try {
        peer.dc.send(payload);
        openP2P++;
      } catch (_) {
        hasConnectingPeer = true;
      }
    } else {
      hasConnectingPeer = true;
    }
  });

  // Fallback a señalización/MQTT solo si no hay canal P2P abierto (o si alguno está en negociación)
  if (openP2P > 0 && !hasConnectingPeer) {
    if (presentationTimer.castMqttDebounceTimer) {
      clearTimeout(presentationTimer.castMqttDebounceTimer);
      presentationTimer.castMqttDebounceTimer = null;
    }
    return;
  }

  const code = presentationTimer.castCode;
  const stateTopic = TIMER_MQTT_PREFIX + code + '/state';
  const sendFallbackState = rawPayload => {
    if (!presentationTimer.casting) return;
    const allOpen = getOpenP2PCount() > 0 && timerPeers.size === getOpenP2PCount();
    if (allOpen) return;
    const mqttReady = timerCastPool ? timerCastPool.getReadyCount() : 0;
    if (mqttReady > 0) {
      timerCastPool.publish(stateTopic, rawPayload, true);
    } else if (timerNtfyReady) {
      fetch('https://ntfy.sh/' + TIMER_NTFY_SIG_PREFIX + code, {
        method: 'POST',
        body: rawPayload
      }).catch(() => {});
    }
  };

  if (presentationTimer.castMqttDebounceTimer) {
    clearTimeout(presentationTimer.castMqttDebounceTimer);
    presentationTimer.castMqttDebounceTimer = null;
  }

  if (opts && opts.debounce) {
    presentationTimer.castMqttDebounceTimer = setTimeout(() => {
      presentationTimer.castMqttDebounceTimer = null;
      sendFallbackState(buildTimerCastPayload());
    }, 180);
  } else {
    sendFallbackState(payload);
  }
}

async function handleTimerHostSignal(msg) {
  if (!presentationTimer.casting || !msg || !msg.type) return;
  if (msg.mid) {
    if (timerSeenSignals.has(msg.mid)) return;
    timerSeenSignals.add(msg.mid);
    if (timerSeenSignals.size > 200) {
      const firstKey = timerSeenSignals.values().next().value;
      timerSeenSignals.delete(firstKey);
    }
  }

  const code = presentationTimer.castCode;
  const stateTopic = TIMER_MQTT_PREFIX + code + '/state';

  if (msg.type === 'hello' && msg.viewerId) {
    const initialStateStr = buildTimerCastPayload();
    if (timerCastPool && timerCastPool.getReadyCount() > 0) {
      timerCastPool.publish(stateTopic, initialStateStr, true);
    } else {
      fetch('https://ntfy.sh/' + TIMER_NTFY_SIG_PREFIX + code, {
        method: 'POST',
        body: initialStateStr
      }).catch(() => {});
    }
    if (typeof RTCPeerConnection === 'undefined') return;

    const prev = timerPeers.get(msg.viewerId);
    if (prev) {
      if (prev.disconnectTimer) clearTimeout(prev.disconnectTimer);
      if (prev.pc) { try { prev.pc.close(); } catch (_) {} }
    }

    let pc;
    try {
      pc = new RTCPeerConnection(TIMER_RTC_CONFIG);
    } catch (_) {
      return;
    }
    const dc = pc.createDataChannel('timer', { ordered: true });
    const peerObj = { pc, dc, state: 'connecting', disconnectTimer: null };
    timerPeers.set(msg.viewerId, peerObj);

    const cleanupPeer = () => {
      if (peerObj.disconnectTimer) {
        clearTimeout(peerObj.disconnectTimer);
        peerObj.disconnectTimer = null;
      }
      if (timerPeers.get(msg.viewerId) === peerObj) {
        timerPeers.delete(msg.viewerId);
      }
      try { pc.close(); } catch (_) {}
      refreshCastStatusUI();
    };

    dc.onopen = () => {
      if (peerObj.disconnectTimer) {
        clearTimeout(peerObj.disconnectTimer);
        peerObj.disconnectTimer = null;
      }
      peerObj.state = 'open';
      try { dc.send(buildTimerCastPayload()); } catch (_) {}
      refreshCastStatusUI();
    };
    dc.onclose = cleanupPeer;
    dc.onerror = cleanupPeer;
    pc.oniceconnectionstatechange = () => {
      const s = pc.iceConnectionState;
      if (s === 'connected' || s === 'completed') {
        if (peerObj.disconnectTimer) {
          clearTimeout(peerObj.disconnectTimer);
          peerObj.disconnectTimer = null;
        }
      } else if (s === 'failed' || s === 'closed') {
        cleanupPeer();
      } else if (s === 'disconnected' && !peerObj.disconnectTimer) {
        peerObj.disconnectTimer = setTimeout(() => {
          peerObj.disconnectTimer = null;
          if (pc.iceConnectionState === 'disconnected') cleanupPeer();
        }, 6000);
      }
    };

    try {
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      await waitForIceGathering(pc, 1500);
      if (!presentationTimer.casting || timerPeers.get(msg.viewerId) !== peerObj || !pc.localDescription) return;
      publishTimerSignal(code, {
        type: 'offer',
        viewerId: msg.viewerId,
        hostId: presentationTimer.castHostId,
        sdp: pc.localDescription.sdp,
        mid: 'o_' + Math.random().toString(36).slice(2, 10)
      });
    } catch (_) {
      cleanupPeer();
    }
  } else if (msg.type === 'answer' && msg.viewerId && msg.hostId === presentationTimer.castHostId && msg.sdp) {
    const peerObj = timerPeers.get(msg.viewerId);
    if (!peerObj || !peerObj.pc) return;
    if (peerObj.pc.signalingState === 'have-local-offer') {
      try {
        await peerObj.pc.setRemoteDescription({ type: 'answer', sdp: msg.sdp });
      } catch (_) {}
    }
  }
}

function stopTimerCastSession() {
  if (presentationTimer.castMqttDebounceTimer) {
    clearTimeout(presentationTimer.castMqttDebounceTimer);
    presentationTimer.castMqttDebounceTimer = null;
  }
  if (timerP2pPingInterval) {
    clearInterval(timerP2pPingInterval);
    timerP2pPingInterval = null;
  }
  if (timerConnectTimeout) {
    clearTimeout(timerConnectTimeout);
    timerConnectTimeout = null;
  }
  if (timerNtfyEs) {
    try { timerNtfyEs.close(); } catch (_) {}
    timerNtfyEs = null;
  }
  timerNtfyReady = false;
  timerPeers.forEach(peer => {
    if (peer.disconnectTimer) clearTimeout(peer.disconnectTimer);
    if (peer.pc) {
      try { peer.pc.close(); } catch (_) {}
    }
  });
  timerPeers.clear();
  timerSeenSignals.clear();
  if (timerCastPool) {
    timerCastPool.close();
    timerCastPool = null;
  }
}

function startTimerCastSession() {
  stopTimerCastSession();
  const code = getOrCreateTimerCastCode();
  const signalTopic = TIMER_MQTT_PREFIX + code + '/signal';
  const stateTopic = TIMER_MQTT_PREFIX + code + '/state';
  let announcedHost = false;

  const announceHost = () => {
    if (announcedHost || !presentationTimer.casting) return;
    announcedHost = true;
    const initStr = buildTimerCastPayload();
    if (timerCastPool && timerCastPool.getReadyCount() > 0) {
      timerCastPool.publish(stateTopic, initStr, true);
    }
    publishTimerSignal(code, {
      type: 'host-ready',
      hostId: presentationTimer.castHostId,
      mid: 'hr_' + Math.random().toString(36).slice(2, 10)
    });
  };

  updateCastStatusUI('sending', 'Conectando...');
  timerConnectTimeout = setTimeout(() => {
    timerConnectTimeout = null;
    if (
      presentationTimer.casting &&
      getOpenP2PCount() === 0 &&
      !timerNtfyReady &&
      (!timerCastPool || timerCastPool.getReadyCount() === 0)
    ) {
      updateCastStatusUI('error', 'Sin conexión');
    }
  }, 8500);

  timerCastPool = createTimerMqttPool({
    clientPrefix: 'eg_h',
    topics: [signalTopic],
    onMessage: (topic, payload) => {
      if (topic !== signalTopic) return;
      try {
        handleTimerHostSignal(JSON.parse(payload));
      } catch (_) {}
    },
    onStatusChange: readyCount => {
      if (readyCount > 0) announceHost();
      refreshCastStatusUI();
    }
  });

  try {
    timerNtfyEs = new EventSource('https://ntfy.sh/' + TIMER_NTFY_SIG_PREFIX + code + '/sse');
    timerNtfyEs.onopen = () => {
      if (!presentationTimer.casting) return;
      timerNtfyReady = true;
      announceHost();
      refreshCastStatusUI();
    };
    timerNtfyEs.onmessage = ev => {
      if (!ev || !ev.data || !presentationTimer.casting) return;
      try {
        const outer = JSON.parse(ev.data);
        if (outer && outer.event && outer.event !== 'message') return;
        const inner = (outer && typeof outer.message === 'string') ? JSON.parse(outer.message) : outer;
        handleTimerHostSignal(inner);
      } catch (_) {}
    };
    timerNtfyEs.onerror = () => {
      timerNtfyReady = false;
      refreshCastStatusUI();
    };
  } catch (_) {}

  timerP2pPingInterval = setInterval(() => {
    timerPeers.forEach(peer => {
      if (peer.dc && peer.dc.readyState === 'open') {
        try { peer.dc.send('{"type":"ping"}'); } catch (_) {}
      }
    });
  }, 15000);
}

function toggleTimerBroadcast(forceState) {
  const next = typeof forceState === 'boolean' ? forceState : !presentationTimer.casting;
  presentationTimer.casting = next;
  if (next) getOrCreateTimerCastCode();
  const card = document.getElementById('pt-cast-card');
  const codeEl = document.getElementById('pt-cast-code');
  if (card) card.classList.toggle('show', next);
  if (codeEl) codeEl.textContent = presentationTimer.castCode || '----';
  if (next) {
    startTimerCastSession();
  } else {
    presentationTimer.castGroupMode = false;
    presentationTimer.castGroupId = null;
    stopTimerCastSession();
    updateCastStatusUI('idle', 'Desconectado');
  }
  updateTimerGroupCastButtons();
}

function syncTimerMsgInputs(val) {
  const mainInp = document.getElementById('pt-cast-msg-input');
  const miniInp = document.getElementById('pt-mini-msg-input');
  if (mainInp && mainInp.value !== val) mainInp.value = val;
  if (miniInp && miniInp.value !== val) miniInp.value = val;
}

function setTimerNoteShake(enabled) {
  presentationTimer.castNoteShake = !!enabled;
  const title = presentationTimer.castNoteShake
    ? 'Vibrar texto al mostrar (Activado)'
    : 'Vibrar texto al mostrar (Desactivado)';
  ['pt-mini-shake-btn', 'pt-cast-shake-btn'].forEach(id => {
    const btn = document.getElementById(id);
    if (btn) {
      btn.classList.toggle('active', presentationTimer.castNoteShake);
      btn.title = title;
    }
  });
}

function toggleTimerNoteShake() {
  setTimerNoteShake(!presentationTimer.castNoteShake);
}

function sendTimerCastNote(source) {
  const mainInp = document.getElementById('pt-cast-msg-input');
  const miniInp = document.getElementById('pt-mini-msg-input');
  const rawVal = source === 'mini'
    ? (miniInp ? miniInp.value : '')
    : (mainInp ? mainInp.value : '');
  const text = rawVal.trim();
  syncTimerMsgInputs(rawVal);
  presentationTimer.castNote = text;
  presentationTimer.castNoteId = Date.now();
  if (!presentationTimer.casting) {
    toggleTimerBroadcast(true);
  } else {
    broadcastTimerState();
  }
}

function clearTimerCastNote() {
  syncTimerMsgInputs('');
  presentationTimer.castNote = '';
  presentationTimer.castNoteId = Date.now();
  broadcastTimerState();
}

function regenerateTimerCastCode() {
  const code = String(Math.floor(1000 + Math.random() * 9000));
  presentationTimer.castCode = code;
  try { localStorage.setItem(TIMER_CAST_CODE_KEY, code); } catch (_) {}
  const codeEl = document.getElementById('pt-cast-code');
  if (codeEl) codeEl.textContent = code;
  if (presentationTimer.casting) startTimerCastSession();
}

async function copyTimerCastLink() {
  const url = getTimerViewerUrl(false);
  try {
    if (navigator.clipboard) {
      await navigator.clipboard.writeText(url);
    } else {
      const ta = document.createElement('textarea');
      ta.value = url;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    const btn = document.getElementById('pt-cast-copy-btn');
    if (btn) {
      if (window._castCopyTimer) clearTimeout(window._castCopyTimer);
      btn.innerHTML = '<i class="fa-solid fa-check" style="color:#10b981"></i>';
      window._castCopyTimer = setTimeout(() => {
        btn.innerHTML = '<i class="fa-regular fa-copy"></i>';
        window._castCopyTimer = null;
      }, 1500);
    }
  } catch (_) {}
}

function openTimerViewerTab() {
  getOrCreateTimerCastCode();
  window.open(getTimerViewerUrl(true), '_blank');
}

function syncTimerSoundBtnUI() {
  const btn = document.getElementById('pt-sound-btn');
  if (btn) {
    btn.innerHTML = presentationTimer.soundEnabled
      ? '<i class="fa-solid fa-volume-high"></i>'
      : '<i class="fa-solid fa-volume-xmark" style="opacity:0.55"></i>';
    btn.title = presentationTimer.soundEnabled
      ? 'Sonido al finalizar (Activado)'
      : 'Sonido al finalizar (Silenciado)';
  }
}

function saveTimerAudioPrefs() {
  try {
    localStorage.setItem(TIMER_AUDIO_PREFS_KEY, JSON.stringify({
      soundEnabled: presentationTimer.soundEnabled,
      soundType: presentationTimer.soundType,
      volume: presentationTimer.volume
    }));
  } catch (_) {}
}

function toggleTimerAudioDrawer() {
  const toggle = document.getElementById('pt-audio-toggle');
  const drawer = document.getElementById('pt-audio-drawer');
  if (!toggle || !drawer) return;
  const next = !drawer.classList.contains('open');
  drawer.classList.toggle('open', next);
  toggle.classList.toggle('open', next);
}

function updateTimerAudioSummary() {
  const summaryEl = document.getElementById('pt-audio-summary');
  if (!summaryEl) return;
  const labels = {
    alarm: 'Alarma fuerte',
    bell: 'Timbre / Campana',
    buzzer: 'Chicharra',
    chime: 'Suave'
  };
  const label = labels[presentationTimer.soundType] || 'Alarma fuerte';
  const pct = Math.round(presentationTimer.volume * 100);
  summaryEl.textContent = `${label} · ${pct}%`;
}

function loadTimerAudioPrefs() {
  try {
    const raw = localStorage.getItem(TIMER_AUDIO_PREFS_KEY);
    if (raw) {
      const prefs = JSON.parse(raw);
      if (typeof prefs.soundEnabled === 'boolean') presentationTimer.soundEnabled = prefs.soundEnabled;
      if (['alarm', 'bell', 'buzzer', 'chime'].includes(prefs.soundType)) presentationTimer.soundType = prefs.soundType;
      if (typeof prefs.volume === 'number' && !isNaN(prefs.volume)) {
        presentationTimer.volume = Math.min(1, Math.max(0.1, prefs.volume));
      }
    }
  } catch (_) {}

  const sel = document.getElementById('pt-sound-select');
  if (sel) sel.value = presentationTimer.soundType;
  const pct = Math.round(presentationTimer.volume * 100);
  const slider = document.getElementById('pt-volume-slider');
  if (slider) slider.value = pct;
  const lbl = document.getElementById('pt-vol-label');
  if (lbl) lbl.textContent = pct + '%';
  syncTimerSoundBtnUI();
  updateTimerAudioSummary();
}

function setTimerSoundType(type) {
  if (!['alarm', 'bell', 'buzzer', 'chime'].includes(type)) return;
  presentationTimer.soundType = type;
  saveTimerAudioPrefs();
  updateTimerAudioSummary();
}

function setTimerVolume(pct) {
  const num = Math.min(100, Math.max(10, parseInt(pct, 10) || 100));
  presentationTimer.volume = num / 100;
  const lbl = document.getElementById('pt-vol-label');
  if (lbl) lbl.textContent = num + '%';
  saveTimerAudioPrefs();
  updateTimerAudioSummary();
}

function formatTimerClock(totalSec) {
  const safe = Math.max(0, Math.floor(totalSec));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const pad = n => String(n).padStart(2, '0');
  return hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

function playTimerChime(isPreview = false) {
  if (!isPreview && !presentationTimer.soundEnabled) return;
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(-14, ctx.currentTime);
    compressor.knee.setValueAtTime(12, ctx.currentTime);
    compressor.ratio.setValueAtTime(6, ctx.currentTime);
    compressor.attack.setValueAtTime(0.003, ctx.currentTime);
    compressor.release.setValueAtTime(0.15, ctx.currentTime);

    const masterGain = ctx.createGain();
    const vol = Math.min(1, Math.max(0.1, presentationTimer.volume || 1.0));
    masterGain.gain.setValueAtTime(vol, ctx.currentTime);
    masterGain.connect(compressor);
    compressor.connect(ctx.destination);

    const now = ctx.currentTime;
    const type = presentationTimer.soundType || 'alarm';

    if (type === 'alarm') {
      // 3 rapid double-bursts, classroom-loud square wave softened by lowpass
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(2800, now);
      filter.connect(masterGain);

      [0, 0.58, 1.16].forEach(groupDelay => {
        [0, 0.20].forEach((burstOffset, i) => {
          const t = now + groupDelay + burstOffset;
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'square';
          osc.frequency.setValueAtTime(i === 0 ? 1046 : 1396, t);
          gain.gain.setValueAtTime(0.001, t);
          gain.gain.exponentialRampToValueAtTime(0.95, t + 0.015);
          gain.gain.setValueAtTime(0.95, t + 0.13);
          gain.gain.exponentialRampToValueAtTime(0.001, t + 0.175);
          osc.connect(gain);
          gain.connect(filter);
          osc.start(t);
          osc.stop(t + 0.185);
        });
      });
    } else if (type === 'bell') {
      // 2 strong resonant bell strikes with bright overtones
      [0, 0.72].forEach(strikeDelay => {
        const t = now + strikeDelay;
        [
          { freq: 1046.5, wave: 'triangle', peak: 0.85, dur: 0.85 },
          { freq: 2093.0, wave: 'sine',     peak: 0.45, dur: 0.65 },
          { freq: 3136.0, wave: 'sine',     peak: 0.25, dur: 0.45 }
        ].forEach(part => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = part.wave;
          osc.frequency.setValueAtTime(part.freq, t);
          gain.gain.setValueAtTime(0.001, t);
          gain.gain.exponentialRampToValueAtTime(part.peak, t + 0.01);
          gain.gain.exponentialRampToValueAtTime(0.001, t + part.dur);
          osc.connect(gain);
          gain.connect(masterGain);
          osc.start(t);
          osc.stop(t + part.dur + 0.02);
        });
      });
    } else if (type === 'buzzer') {
      // 2 bold presentation-buzzer blasts
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1800, now);
      filter.connect(masterGain);

      [0, 0.62].forEach(blastDelay => {
        const t = now + blastDelay;
        [440, 554.37].forEach(freq => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(freq, t);
          gain.gain.setValueAtTime(0.001, t);
          gain.gain.exponentialRampToValueAtTime(0.85, t + 0.02);
          gain.gain.setValueAtTime(0.85, t + 0.40);
          gain.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
          osc.connect(gain);
          gain.connect(filter);
          osc.start(t);
          osc.stop(t + 0.46);
        });
      });
    } else {
      // 'chime': 3 ascending clear notes
      [0, 0.24, 0.48].forEach((delay, idx) => {
        const t = now + delay;
        const baseFreq = idx === 2 ? 1046.5 : 880;
        ['triangle', 'sine'].forEach((wave, wIdx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = wave;
          osc.frequency.setValueAtTime(wIdx === 1 ? baseFreq * 2 : baseFreq, t);
          gain.gain.setValueAtTime(0.001, t);
          gain.gain.exponentialRampToValueAtTime(wIdx === 0 ? 0.65 : 0.25, t + 0.015);
          gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
          osc.connect(gain);
          gain.connect(masterGain);
          osc.start(t);
          osc.stop(t + 0.3);
        });
      });
    }

    setTimeout(() => ctx.close().catch(() => {}), 2600);
  } catch (_) {}
}

function updateTimerUI() {
  const display = document.getElementById('pt-display');
  const mini = document.getElementById('pt-mini-display');
  const startBtn = document.getElementById('pt-start-btn');
  const toolbarBtn = document.getElementById('btn-timer');
  const formatted = formatTimerClock(presentationTimer.seconds);

  if (display) display.textContent = formatted;
  if (mini) mini.textContent = formatted;

  const isFinished = presentationTimer.mode === 'countdown' && presentationTimer.seconds === 0;
  const isWarning = presentationTimer.mode === 'countdown' && presentationTimer.seconds > 0 && presentationTimer.seconds <= 60;

  if (display) {
    display.classList.toggle('warning', isWarning);
    display.classList.toggle('finished', isFinished);
  }
  const miniDot = document.getElementById('pt-mini-dot');
  if (miniDot) {
    miniDot.classList.toggle('running', presentationTimer.running && !isWarning && !isFinished);
    miniDot.classList.toggle('warning', isWarning);
    miniDot.classList.toggle('finished', isFinished);
  }
  if (startBtn) {
    startBtn.classList.toggle('running', presentationTimer.running);
    startBtn.innerHTML = presentationTimer.running
      ? '<i class="fa-solid fa-pause"></i> <span>Pausar</span>'
      : '<i class="fa-solid fa-play"></i> <span>Iniciar</span>';
  }
  const miniPlayBtn = document.getElementById('pt-mini-play-btn');
  if (miniPlayBtn) {
    miniPlayBtn.classList.toggle('running', presentationTimer.running);
    miniPlayBtn.innerHTML = presentationTimer.running
      ? '<i class="fa-solid fa-pause"></i>'
      : '<i class="fa-solid fa-play"></i>';
    miniPlayBtn.title = presentationTimer.running ? 'Pausar' : 'Iniciar';
  }
  if (toolbarBtn) {
    toolbarBtn.classList.toggle('timer-running', presentationTimer.running && !isWarning && !isFinished);
    toolbarBtn.classList.toggle('timer-warning', presentationTimer.running && isWarning);
    toolbarBtn.classList.toggle('timer-finished', isFinished);
    toolbarBtn.title = presentationTimer.running
      ? `Contómetro activo (${formatted})`
      : 'Contómetro para presentaciones';
  }
}

function togglePresentationTimer(forceState) {
  const panel = document.getElementById('presentation-timer-panel');
  if (!panel) return;
  const willShow = typeof forceState === 'boolean' ? forceState : !panel.classList.contains('show');
  panel.classList.toggle('show', willShow);
  if (willShow) {
    updateTimerUI();
    updateTimerGroupCastButtons();
  }
}

function setTimerMode(mode) {
  dismissTimerExtraMinutePrompt();
  if (presentationTimer.running) startPauseTimer();
  presentationTimer.mode = mode;
  document.getElementById('pt-mode-countdown')?.classList.toggle('active', mode === 'countdown');
  document.getElementById('pt-mode-stopwatch')?.classList.toggle('active', mode === 'stopwatch');
  const opts = document.getElementById('pt-countdown-options');
  const plusBtn = document.getElementById('pt-plus-btn');
  if (opts) opts.style.display = mode === 'countdown' ? 'flex' : 'none';
  if (plusBtn) plusBtn.style.display = mode === 'countdown' ? 'inline-flex' : 'none';
  presentationTimer.seconds = mode === 'countdown' ? presentationTimer.presetSeconds : 0;
  presentationTimer.remainingMs = presentationTimer.seconds * 1000;
  updateTimerUI();
  broadcastTimerState();
}

function setTimerPreset(minutes) {
  dismissTimerExtraMinutePrompt();
  if (presentationTimer.running) startPauseTimer();
  presentationTimer.mode = 'countdown';
  presentationTimer.presetSeconds = minutes * 60;
  presentationTimer.seconds = presentationTimer.presetSeconds;
  presentationTimer.remainingMs = presentationTimer.seconds * 1000;
  const minInp = document.getElementById('pt-custom-min');
  const secInp = document.getElementById('pt-custom-sec');
  if (minInp) minInp.value = minutes;
  if (secInp) secInp.value = 0;
  document.querySelectorAll('.pt-preset-btn').forEach(b => {
    b.classList.toggle('active', Number(b.dataset.min) === minutes);
  });
  updateTimerUI();
  broadcastTimerState();
}

function applyCustomTimerInput() {
  dismissTimerExtraMinutePrompt();
  if (presentationTimer.running) startPauseTimer();
  const minInp = document.getElementById('pt-custom-min');
  const secInp = document.getElementById('pt-custom-sec');
  const mins = Math.max(0, Math.min(180, parseInt(minInp?.value || '0', 10) || 0));
  const secs = Math.max(0, Math.min(59, parseInt(secInp?.value || '0', 10) || 0));
  if (minInp) minInp.value = mins;
  if (secInp) secInp.value = secs;
  presentationTimer.presetSeconds = mins * 60 + secs;
  presentationTimer.seconds = presentationTimer.presetSeconds;
  presentationTimer.remainingMs = presentationTimer.seconds * 1000;
  document.querySelectorAll('.pt-preset-btn').forEach(b => {
    b.classList.toggle('active', secs === 0 && Number(b.dataset.min) === mins);
  });
  updateTimerUI();
  broadcastTimerState();
}

function startPauseTimer() {
  dismissTimerExtraMinutePrompt();
  if (presentationTimer.running) {
    syncPresentationTimerMs();
    clearInterval(presentationTimer.intervalId);
    presentationTimer.intervalId = null;
    presentationTimer.running = false;
    updateTimerUI();
    broadcastTimerState();
    return;
  }
  if (presentationTimer.mode === 'countdown' && presentationTimer.remainingMs <= 0) {
    presentationTimer.seconds = presentationTimer.presetSeconds || 300;
    presentationTimer.remainingMs = presentationTimer.seconds * 1000;
  } else if (typeof presentationTimer.remainingMs !== 'number' || isNaN(presentationTimer.remainingMs)) {
    presentationTimer.remainingMs = presentationTimer.seconds * 1000;
  }
  presentationTimer.running = true;
  presentationTimer.lastTickAt = Date.now();
  updateTimerUI();
  broadcastTimerState();
  presentationTimer.intervalId = setInterval(() => {
    if (syncPresentationTimerMs()) {
      updateTimerUI();
    }
  }, 100);
}

function resetTimer() {
  dismissTimerExtraMinutePrompt();
  if (presentationTimer.intervalId) {
    clearInterval(presentationTimer.intervalId);
    presentationTimer.intervalId = null;
  }
  presentationTimer.running = false;
  presentationTimer.seconds = presentationTimer.mode === 'countdown' ? presentationTimer.presetSeconds : 0;
  presentationTimer.remainingMs = presentationTimer.seconds * 1000;
  updateTimerUI();
  broadcastTimerState();
}

function addTimerMinute() {
  dismissTimerExtraMinutePrompt();
  if (presentationTimer.mode !== 'countdown') return;
  if (presentationTimer.running) syncPresentationTimerMs();
  presentationTimer.remainingMs = Math.max(0, (presentationTimer.remainingMs || 0) + 60000);
  presentationTimer.seconds = Math.ceil(presentationTimer.remainingMs / 1000);
  updateTimerUI();
  broadcastTimerState({ debounce: true });
}

function adjustTimerSeconds(delta) {
  if (presentationTimer.running) syncPresentationTimerMs();
  presentationTimer.remainingMs = Math.max(0, (presentationTimer.remainingMs || 0) + delta * 1000);
  presentationTimer.seconds = presentationTimer.mode === 'countdown'
    ? Math.ceil(presentationTimer.remainingMs / 1000)
    : Math.floor(presentationTimer.remainingMs / 1000);
  if (presentationTimer.mode === 'countdown' && presentationTimer.remainingMs === 0 && presentationTimer.running) {
    clearInterval(presentationTimer.intervalId);
    presentationTimer.intervalId = null;
    presentationTimer.running = false;
    playTimerChime();
  }
  updateTimerUI();
  broadcastTimerState({ debounce: true });
}

function toggleTimerSound() {
  presentationTimer.soundEnabled = !presentationTimer.soundEnabled;
  syncTimerSoundBtnUI();
  saveTimerAudioPrefs();
}

loadTimerAudioPrefs();

function toggleTimerMinimize() {
  const panel = document.getElementById('presentation-timer-panel');
  const btn = document.getElementById('pt-min-btn');
  if (!panel) return;
  const isMin = panel.classList.toggle('minimized');
  if (btn) {
    btn.innerHTML = isMin ? '<i class="fa-solid fa-expand"></i>' : '<i class="fa-solid fa-minus"></i>';
  }
}

// Drag & Drop para mover el contómetro libremente
(function initTimerDrag() {
  const panel = document.getElementById('presentation-timer-panel');
  const handle = document.getElementById('pt-drag-handle');
  if (!panel || !handle) return;
  let dragging = false, offsetX = 0, offsetY = 0;

  const onStart = (clientX, clientY) => {
    const rect = panel.getBoundingClientRect();
    dragging = true;
    offsetX = clientX - rect.left;
    offsetY = clientY - rect.top;
    panel.style.left = rect.left + 'px';
    panel.style.top = rect.top + 'px';
    panel.style.right = 'auto';
  };
  const onMove = (clientX, clientY) => {
    if (!dragging) return;
    const maxX = window.innerWidth - panel.offsetWidth - 8;
    const maxY = window.innerHeight - panel.offsetHeight - 8;
    const x = Math.max(8, Math.min(maxX, clientX - offsetX));
    const y = Math.max(8, Math.min(maxY, clientY - offsetY));
    panel.style.left = x + 'px';
    panel.style.top = y + 'px';
  };
  const onEnd = () => { dragging = false; };

  handle.addEventListener('mousedown', e => {
    if (e.target.closest('button')) return;
    onStart(e.clientX, e.clientY);
  });
  window.addEventListener('mousemove', e => onMove(e.clientX, e.clientY));
  window.addEventListener('mouseup', onEnd);

  handle.addEventListener('touchstart', e => {
    if (e.target.closest('button')) return;
    const t = e.touches[0];
    if (t) onStart(t.clientX, t.clientY);
  }, { passive: true });
  window.addEventListener('touchmove', e => {
    if (!dragging) return;
    const t = e.touches[0];
    if (t) onMove(t.clientX, t.clientY);
  }, { passive: true });
  window.addEventListener('touchend', onEnd);
})();

// ── DELEGATE ──────────────────────────────────────────────────────────────────
function renderDelegateSelect(){
  const d=ensureData(state.activeCourse.subId);
  const sel=document.getElementById('delegate-select');
  const prev=sel.value;
  sel.innerHTML='<option value="">— Sin delegado —</option>';
  d.students.forEach(s=>{
    const o=document.createElement('option'); o.value=s.id; o.textContent=s.name;
    sel.appendChild(o);
  });
  sel.value=d.delegateId||'';
}
let pendingDelegateId=null;
function confirmSetDelegate(){
  const sel=document.getElementById('delegate-select');
  const d=ensureData(state.activeCourse.subId);
  const newId=sel.value||null;
  if(newId===d.delegateId)return;
  pendingDelegateId=newId;
  const name=newId?d.students.find(s=>s.id===newId)?.name:'ninguno';
  document.getElementById('delegate-modal-text').innerHTML=
    newId?`¿Asignar a <strong>${name}</strong> como delegado del grupo?`:'¿Remover al delegado actual?';
  document.getElementById('delegate-modal-overlay').classList.add('show');
}
function applyDelegate(){
  const d=ensureData(state.activeCourse.subId);
  d.delegateId=pendingDelegateId;
  markUnsavedChanges();
  document.getElementById('delegate-modal-overlay').classList.remove('show');
  pendingDelegateId=null;
  renderStudentTable();
}
document.getElementById('delegate-modal-overlay').addEventListener('click',e=>{if(e.target===document.getElementById('delegate-modal-overlay')){document.getElementById('delegate-modal-overlay').classList.remove('show');pendingDelegateId=null;}});

function renderGroupSelects(){
  const subId=state.activeCourse.subId;
  const groups=getGroups(subId);
  const sel=document.getElementById('new-student-group');
  sel.innerHTML='';
  const maxG=groups.length>0?Math.max(...groups.map(Number)):0;
  
  // Opción por defecto "-"
  const optNone = document.createElement('option');
  optNone.value = ''; optNone.textContent = '-';
  sel.appendChild(optNone);
  
  // Agregar los números de grupos existentes
  for(let i=1;i<=maxG+1;i++){
    const o=document.createElement('option');
    o.value=i;
    o.textContent=i;
    sel.appendChild(o);
  }
  
  // FORZAR a que la opción seleccionada sea siempre "-"
  sel.value = '';

  const csel=document.getElementById('criteria-group-select');
  const cprev=csel.value||state.criteriaGroup; csel.innerHTML='';
  
  if(!groups.length){
    const o=document.createElement('option');
    o.value='1';
    o.textContent='—';
    csel.appendChild(o);
  } else {
    groups.forEach(g=>{
      const o=document.createElement('option');
      o.value=g;
      o.textContent=g;
      csel.appendChild(o);
    });
  }

  // LÓGICA DE BLOQUEO SEGÚN PESTAÑA
  if (state.activeGroup !== 'all') {
    state.criteriaGroup = state.activeGroup;
    csel.disabled = true;
    csel.style.opacity = '0.6';
    csel.style.cursor = 'not-allowed';
  } else {
    csel.disabled = false;
    csel.style.opacity = '1';
    csel.style.cursor = 'pointer';
  }

  csel.value=state.criteriaGroup; 
  if(!csel.value&&groups.length)csel.value=groups[0];
  state.criteriaGroup=csel.value;
}    
function onCriteriaGroupChange(){
  state.criteriaGroup = document.getElementById('criteria-group-select').value;
  renderCriteriaTable(); // Refresca las notas del grupo seleccionado de inmediato
}

// ── EDIT MODE ─────────────────────────────────────────────────────────────────
function toggleEditMode(){
  state.editMode=!state.editMode;
  const btn=document.getElementById('btn-edit-mode');
  btn.classList.toggle('active',state.editMode);
  document.getElementById('edit-mode-banner').classList.toggle('visible',state.editMode);
  renderStudentTable();
}

function startEditGroup(student,span){
  const td=span.parentElement; if(td.querySelector('input'))return;
  const d=ensureData(state.activeCourse.subId);
  const ev=d.evals[d.activeEvalIdx];
  const orig=getStudentGroup(student);
  const maxG=Math.max(...d.students.map(s=>Number(getStudentGroup(s))||0),0);
  td.innerHTML='';
  const inp=document.createElement('input'); inp.type='number'; inp.min=1; inp.max=maxG+1; inp.value=orig||'';
  inp.style.cssText='width:40px;border:1.5px solid #888;border-radius:5px;padding:2px 4px;font-size:13px;font-weight:700;text-align:center;outline:none;';
  td.appendChild(inp); inp.focus(); inp.select();
  const commit=()=>{
    const val = inp.value;
    let newGrp;
    // Permitir borrar el input para dejarlo "Sin grupo"
    if(val === ''){
        newGrp = "";
    } else {
        const v=parseInt(val);
        newGrp = (!isNaN(v)&&v>0) ? v : orig;
    }
    
    if(d.syncGroups){
      student.group=newGrp;
      student.evalGroups={};
    } else {
      student.evalGroups[ev.id]=newGrp;
    }
    markUnsavedChanges();
    renderGroupTabs();renderStudentTable();renderGroupSelects();renderCriteriaTable();
  };
  inp.addEventListener('blur',commit);
  inp.addEventListener('keydown',e=>{if(e.key==='Enter')inp.blur();if(e.key==='Escape')renderStudentTable();});
}

// ── STUDENTS CRUD ─────────────────────────────────────────────────────────────
function addStudent(){
  const name=document.getElementById('new-student-name').value.trim();
  const groupVal=document.getElementById('new-student-group').value;
  if(!name){document.getElementById('new-student-name').focus();return;}
  ensureData(state.activeCourse.subId).students.push({
    id:'st_'+Date.now(), name, group: groupVal ? Number(groupVal) : "", // Asigna string vacío si es '-'
    comment:'', warned:false, evalGroups:{}
  });
  document.getElementById('new-student-name').value='';
  markUnsavedChanges();
  renderGroupTabs();renderStudentTable();renderGroupSelects();renderCriteriaTable();
}

function addSeparator(){
  if(!state.activeCourse)return;
  ensureData(state.activeCourse.subId).students.push({id:'sep_'+Date.now(),_sep:true});
  markUnsavedChanges();
  renderStudentTable();
}

let pendingDeleteId=null;
function openDeleteModal(student){
  pendingDeleteId=student.id;
  document.getElementById('delete-modal-text').innerHTML=
    `¿Eliminar a <strong>${student.name}</strong>? Se eliminará de todas las evaluaciones del curso y no se puede deshacer.`;
  document.getElementById('delete-modal-overlay').classList.add('show');
}
function closeDeleteModal(){
  document.getElementById('delete-modal-overlay').classList.remove('show');
  pendingDeleteId=null;
}
function confirmDeleteStudent(){
  if(!pendingDeleteId)return;
  const d=ensureData(state.activeCourse.subId);
  d.students=d.students.filter(s=>s.id!==pendingDeleteId);
  if(d.delegateId===pendingDeleteId)d.delegateId=null;
  markUnsavedChanges();
  closeDeleteModal();
  renderGroupTabs();renderStudentTable();renderGroupSelects();renderCriteriaTable();
}
document.getElementById('delete-modal-overlay').addEventListener('click',e=>{if(e.target===document.getElementById('delete-modal-overlay'))closeDeleteModal();});

// ── CRITERIA ──────────────────────────────────────────────────────────────────

// ── COPIAR CRITERIOS / ENVIAR NOTAS AL PLUGIN CIBERTEC ────────────────────────

async function sendGradesToPlugin() {
  const courses = Array.isArray(state.courses) ? state.courses : [];
  if (!courses.length) {
    showToast('No hay cursos registrados para enviar.', 'warning');
    return;
  }

  const sections = {};
  let sectionCount = 0;
  let totalStudents = 0;

  courses.forEach(group => {
    (group.sub || []).forEach(sub => {
      const code = String(sub.name || '').trim();
      if (!code) return;
      const d = ensureData(sub.id);
      const realStudents = (d.students || []).filter(s => s && !s._sep && (s.name || '').trim());
      const evals = (d.evals || []).map(ev => ({
        name: ev.name || 'Eval',
        students: realStudents.map(st => {
          const raw = getStudentNote(st, ev, d);
          const hasNum = raw !== null && raw !== undefined && raw !== '' && !isNaN(Number(raw));
          const score = hasNum ? Math.min(20, Math.max(0, Math.round(Number(raw)))) : 0;
          return { name: st.name.trim(), score, wasEmpty: !hasNum };
        })
      }));
      sections[code.toUpperCase()] = {
        courseName: group.name || '',
        subCourse: code,
        evals
      };
      sectionCount++;
      totalStudents += realStudents.length;
    });
  });

  if (!sectionCount) {
    showToast('No hay aulas configuradas para enviar.', 'warning');
    return;
  }

  const marksInfo = await new Promise(resolve => {
    let done = false;
    const t = setTimeout(() => {
      if (done) return;
      done = true;
      window.removeEventListener('message', onMarks);
      resolve({ responded: false, count: 0 });
    }, 450);
    function onMarks(event) {
      if (event.source !== window || !event.data || event.data.type !== 'EGEORGE_NOTAS_MARKS_COUNT') return;
      if (done) return;
      done = true;
      clearTimeout(t);
      window.removeEventListener('message', onMarks);
      resolve({ responded: true, count: Number(event.data.count || 0) });
    }
    window.addEventListener('message', onMarks);
    window.postMessage({ type: 'EGEORGE_NOTAS_GET_MARKS_COUNT' }, '*');
  });

  if (!marksInfo.responded && document.documentElement.dataset.egeorgePlugin !== 'ready') {
    showToast('No se detectó la extensión de Cibertec.\nActívala en brave://extensions (carpeta extension-cibertec) y recarga esta página.', 'warning', 6000);
    return;
  }

  let resetMarks = false;
  if (marksInfo.count > 0) {
    resetMarks = await showConfirmModal(
      `El plugin tiene ${marksInfo.count} evaluación(es) marcada(s) en verde como ya subidas.\n\n¿Deseas borrar esas marcas verdes al volver a subir las notas?`,
      {
        title: 'Evaluaciones marcadas como subidas',
        confirmText: 'Sí, borrar marcas',
        cancelText: 'No, conservar'
      }
    );
  }

  const activeEv = currentEval();
  const payload = {
    version: 2,
    activeSubCourse: state.activeCourse?.subName || '',
    activeEvalName: activeEv?.name || '',
    sentAt: Date.now(),
    sections
  };

  let settled = false;
  const timer = setTimeout(() => {
    if (settled) return;
    settled = true;
    window.removeEventListener('message', onAck);
    showToast('No se detectó la extensión de Cibertec.\nActívala en brave://extensions (carpeta extension-cibertec) y recarga esta página.', 'warning', 6000);
  }, 900);

  function onAck(event) {
    if (event.source !== window || !event.data || event.data.type !== 'EGEORGE_NOTAS_PLUGIN_ACK') return;
    if (settled) return;
    settled = true;
    clearTimeout(timer);
    window.removeEventListener('message', onAck);
    if (!event.data.ok) {
      showToast('Error del plugin: ' + (event.data.error || 'No se pudo guardar el lote.'), 'error', 5000);
      return;
    }
    const extra = event.data.marksReset ? ' (marcas reiniciadas)' : '';
    showToast(`${sectionCount} aulas (${totalStudents} alumnos) sincronizadas con el plugin de Cibertec${extra}.`, 'success', 4800);
  }

  window.addEventListener('message', onAck);
  window.postMessage({ type: 'EGEORGE_NOTAS_SEND_TO_PLUGIN', payload, resetMarks }, '*');
}

async function copyAttendeesToClipboard() {
  if (!state.activeCourse) {
    showToast('Selecciona un curso primero.', 'warning');
    return;
  }
  const subId = state.activeCourse.subId;
  const d = ensureData(subId);
  if (!d || !d.students || !d.students.length) {
    showToast('No hay alumnos registrados en este curso.', 'warning');
    return;
  }

  const realStudents = d.students.filter(st => !st._sep);
  if (!realStudents.length) {
    showToast('No hay alumnos registrados en este curso.', 'warning');
    return;
  }

  const attendees = realStudents.filter(st => !st.absent && !st.warned);
  const absentCount = realStudents.length - attendees.length;

  if (attendees.length === 0) {
    showToast('Todos los alumnos (' + realStudents.length + ') están marcados como inasistentes (ausentes).', 'warning');
    return;
  }

  const plainLines = attendees.map(st => st.name.trim());
  const plainText = plainLines.join('\n');
  const htmlText = attendees.map(st => (typeof escapeHtml === 'function' ? escapeHtml(st.name.trim()) : st.name.trim())).join('<br>\n');

  let copied = false;
  // Nivel 1: Clipboard API rica con HTML y texto plano
  if (navigator.clipboard && window.ClipboardItem) {
    try {
      const plainBlob = new Blob([plainText], { type: 'text/plain' });
      const htmlBlob = new Blob([htmlText], { type: 'text/html' });
      await navigator.clipboard.write([
        new ClipboardItem({
          'text/plain': plainBlob,
          'text/html': htmlBlob
        })
      ]);
      copied = true;
    } catch(e) {
      console.warn('ClipboardItem fallo, probando writeText:', e);
    }
  }

  // Nivel 2: writeText simple
  if (!copied && navigator.clipboard && navigator.clipboard.writeText) {
    try {
      await navigator.clipboard.writeText(plainText);
      copied = true;
    } catch(e) {
      console.warn('writeText fallo, probando execCommand:', e);
    }
  }

  // Nivel 3: textarea clásica con execCommand('copy')
  if (!copied) {
    try {
      const ta = document.createElement('textarea');
      ta.value = plainText;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      copied = document.execCommand('copy');
      document.body.removeChild(ta);
    } catch (fallbackErr) {
      console.error('Fallback execCommand fallo:', fallbackErr);
    }
  }

  if (copied) {
    const btn = document.getElementById('btn-copy-attendees');
    if (btn) {
      const origHtml = btn.innerHTML;
      btn.innerHTML = '<i class="fa-solid fa-check" style="color:#10b981;font-size:16px;"></i>';
      btn.title = '¡Copiados ' + attendees.length + ' asistentes! (' + absentCount + ' ausente' + (absentCount === 1 ? '' : 's') + ' excluido' + (absentCount === 1 ? '' : 's') + ')';
      setTimeout(() => {
        btn.innerHTML = origHtml;
        btn.title = 'Copiar lista de asistentes (excluye ausentes)';
      }, 2200);
    }
  } else {
    showToast('No se pudo copiar la lista de asistentes.', 'error');
  }
}

async function copyCriteriaToClipboard() {
  if (!state.activeCourse) {
    showToast('Selecciona un curso primero.', 'warning');
    return;
  }
  const subId = state.activeCourse.subId;
  const d = ensureData(subId);
  if (!d.evals || !d.evals[d.activeEvalIdx]) {
    showToast('No hay evaluaciones activas.', 'warning');
    return;
  }
  const ev = d.evals[d.activeEvalIdx];
  const grp = state.criteriaGroup || '1';
  const scores = (ev.groupScores && ev.groupScores[grp]) ? ev.groupScores[grp] : {};

  if (!ev.criteria || !ev.criteria.length) {
    showToast('No hay criterios en esta evaluación.', 'warning');
    return;
  }

  const finalBadge = document.getElementById('final-note-badge');
  const finalNote = finalBadge ? finalBadge.textContent.trim() : (scores.__final ?? '—');

  const plainLines = [];
  const htmlLines = [];

  ev.criteria.forEach((crit, idx) => {
    const val = scores[idx] !== undefined && scores[idx] !== null && scores[idx] !== '' ? scores[idx] : 0;
    const cleanName = crit.name.replace(/[\u200B-\u200D\uFEFF]/g, '').trim();
    plainLines.push(`${cleanName}: ${val}`);
    htmlLines.push(`${cleanName}: ${val}`);
  });

  plainLines.push(`Nota final: ${finalNote}`);
  htmlLines.push(`<b>Nota final: ${finalNote}</b>`);

  const plainText = plainLines.join('\n');
  const htmlText = htmlLines.join('<br>\n');

  try {
    if (navigator.clipboard && window.ClipboardItem) {
      const plainBlob = new Blob([plainText], { type: 'text/plain' });
      const htmlBlob = new Blob([htmlText], { type: 'text/html' });
      await navigator.clipboard.write([
        new ClipboardItem({
          'text/plain': plainBlob,
          'text/html': htmlBlob
        })
      ]);
    } else if (navigator.clipboard) {
      await navigator.clipboard.writeText(plainText);
    } else {
      const ta = document.createElement('textarea');
      ta.value = plainText;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }

    const btn = document.getElementById('btn-copy-criteria');
    if (btn) {
      if (window._copyCriteriaTimer) clearTimeout(window._copyCriteriaTimer);
      btn.innerHTML = '<i class="fa-solid fa-check" style="color:#10b981"></i>';
      btn.title = '¡Copiado!';
      window._copyCriteriaTimer = setTimeout(() => {
        btn.innerHTML = '<i class="fa-regular fa-copy"></i>';
        btn.title = 'Copiar criterios y nota final';
        window._copyCriteriaTimer = null;
      }, 1800);
    }
  } catch (err) {
    console.error('Error al copiar criterios:', err);
    showToast('No se pudo copiar: ' + err.message, 'error', 5000);
  }
}

function renderCriteriaTable(){
  // Actualizamos el grupo activo del selector antes de renderizar
  const selGroup = document.getElementById('criteria-group-select').value;
  if(selGroup) state.criteriaGroup = selGroup;

  const isAllTab = state.activeGroup === 'all';
  const criteriaCard = document.getElementById('criteria-card');
  if (criteriaCard) criteriaCard.classList.toggle('criteria-locked-all', isAllTab);

  const subId=state.activeCourse.subId;
  const d=ensureData(subId);
  const ev=d.evals[d.activeEvalIdx];
  const grp=state.criteriaGroup;
  
  if(!ev.groupScores[grp]) ev.groupScores[grp]={};
  const tbody=document.getElementById('criteria-tbody'); tbody.innerHTML='';

  if(!ev.criteria.length){
    tbody.innerHTML='<tr><td colspan="2" style="text-align:center;padding:20px;color:#aaa;font-size:13px">Sin criterios</td></tr>';
    document.getElementById('final-note-badge').textContent='—';
    document.getElementById('final-note-badge').className='note-badge gray'; 
    updateGroupNotesBadge();
    return;
  }

  ev.criteria.forEach((crit,idx)=>{
    // En "Todos" no se muestran/ingresan puntajes; se desbloquean al entrar a un grupo
    const val = isAllTab ? '' : (ev.groupScores[grp][idx] ?? '');
    const tr=document.createElement('tr');
    const scoreDisabledAttr = isAllTab
      ? 'disabled title="Selecciona la pestaña de un grupo para ingresar notas"'
      : '';
    const scoreClass = isAllTab ? 'criteria-score-input locked-all-tab' : 'criteria-score-input';
    tr.innerHTML=`<td class="td-criteria-name"><div class="criteria-name-row"><span class="criteria-name-text" title="Doble clic para renombrar">${escapeGroupNoteHtml(crit.name)}</span><button type="button" class="btn-del-criteria" onclick="deleteCriteria(${idx})" title="Eliminar criterio">×</button></div></td>
      <td class="td-criteria-score"><input class="${scoreClass}" type="number" min="0" value="${val}" data-idx="${idx}" placeholder="—" ${scoreDisabledAttr}/></td>`;
    const nameSpan = tr.querySelector('.criteria-name-text');
    if (nameSpan) {
      nameSpan.addEventListener('dblclick', () => startEditCriteriaName(idx, nameSpan));
    }
    tbody.appendChild(tr);
  });

  if (isAllTab) {
    const finalBadge = document.getElementById('final-note-badge');
    if (finalBadge) {
      finalBadge.textContent = '—';
      finalBadge.className = 'note-badge gray';
    }
    updateGroupNotesBadge();
    return;
  }

  tbody.querySelectorAll('.criteria-score-input').forEach(inp=>{
    inp.addEventListener('focus',()=>{
      const idx=Number(inp.dataset.idx);
      const cur=ev.groupScores[grp]?.[idx];
      inp._undoPrevVal=(cur===undefined)?null:cur;
      inp._undoPushed=false;
    });
    inp.addEventListener('input',()=>{
      if (state.activeGroup === 'all') return;
      const idx=Number(inp.dataset.idx);
      const v=inp.value===''?null:Math.max(0,Number(inp.value));
      if(!inp._undoPushed){
        const prev=(inp._undoPrevVal!==undefined)?inp._undoPrevVal:(ev.groupScores[grp]?.[idx]??null);
        if(prev!==v && typeof pushGradingUndo==='function'){
          const critName=ev.criteria[idx]?.name||`Criterio ${idx+1}`;
          pushGradingUndo({
            type:'criteriaScore',
            subId,
            evalId:ev.id,
            grp:String(grp),
            critIdx:idx,
            prevVal:prev,
            label:`${critName} (G${grp})`
          });
          inp._undoPushed=true;
        }
      }
      // Guarda el puntaje en el grupo activo correcto
      ev.groupScores[grp][idx]=v;
      markUnsavedChanges();
      updateFinalNote(ev,grp);
      applyGroupNote(d,ev,grp);
      if (presentationTimer.casting && presentationTimer.castGroupMode && String(presentationTimer.castGroupId) === String(grp)) {
        broadcastTimerState({ debounce: true });
      }
    });
    inp.addEventListener('blur',()=>{
      inp._undoPushed=false;
    });
  });
  updateFinalNote(ev,grp);
  updateGroupNotesBadge();
}

// ── HISTORIAL DESHACER (CTRL+Z / CMD+Z) PARA NOTAS Y ASISTENCIA ──────────────
const gradingUndoStack = [];
const GRADING_UNDO_MAX = 30;
let _gradingUndoToastTimer = null;

function pushGradingUndo(entry) {
  gradingUndoStack.push(entry);
  if (gradingUndoStack.length > GRADING_UNDO_MAX) {
    gradingUndoStack.shift();
  }
}

function showGradingUndoToast(message) {
  let toast = document.getElementById('grading-undo-toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'grading-undo-toast';
    document.body.appendChild(toast);
  }
  toast.innerHTML = `<i class="fa-solid fa-rotate-left" style="color:#fbbf24;"></i> <span>${escapeGroupNoteHtml(message)}</span>`;
  toast.classList.add('show');
  if (_gradingUndoToastTimer) clearTimeout(_gradingUndoToastTimer);
  _gradingUndoToastTimer = setTimeout(() => {
    toast.classList.remove('show');
    _gradingUndoToastTimer = null;
  }, 2400);
}

function performGradingUndo() {
  if (!gradingUndoStack.length) return false;
  const entry = gradingUndoStack.pop();
  const d = state.data && state.data[entry.subId];
  if (!d) return false;

  if (entry.type === 'criteriaScore') {
    const ev = (d.evals || []).find(e => e.id === entry.evalId);
    if (!ev) return false;
    if (!ev.groupScores) ev.groupScores = {};
    if (!ev.groupScores[entry.grp]) ev.groupScores[entry.grp] = {};
    ev.groupScores[entry.grp][entry.critIdx] = entry.prevVal;
    // Recalcular __final del grupo afectado
    let sum = 0, any = false;
    (ev.criteria || []).forEach((_, i) => {
      const val = ev.groupScores[entry.grp][i];
      if (val !== null && val !== undefined && val !== '') { sum += Number(val); any = true; }
    });
    ev.groupScores[entry.grp].__final = any ? sum : null;
    markUnsavedChanges();
    if (state.activeCourse && state.activeCourse.subId === entry.subId) {
      renderCriteriaTable();
      renderStudentTable();
      if (presentationTimer.casting && presentationTimer.castGroupMode) {
        broadcastTimerState({ debounce: true });
      }
    }
    showGradingUndoToast(`Deshecho: ${entry.label}`);
    return true;
  }

  if (entry.type === 'studentNote') {
    const student = (d.students || []).find(s => s.id === entry.studentId);
    if (!student) return false;
    if (!student.evalNotes) student.evalNotes = {};
    if (entry.hadPrev) {
      student.evalNotes[entry.evalId] = entry.prevVal;
    } else {
      delete student.evalNotes[entry.evalId];
    }
    markUnsavedChanges();
    if (state.activeCourse && state.activeCourse.subId === entry.subId) {
      renderStudentTable();
    }
    showGradingUndoToast(`Deshecho: ${entry.label}`);
    return true;
  }

  if (entry.type === 'attendance') {
    const student = (d.students || []).find(s => s.id === entry.studentId);
    if (!student) return false;
    student.absent = !!entry.prevAbsent;
    markUnsavedChanges();
    if (state.activeCourse && state.activeCourse.subId === entry.subId) {
      renderStudentTable();
    }
    showGradingUndoToast(`Deshecho: ${entry.label}`);
    return true;
  }

  return false;
}

document.addEventListener('keydown', (e) => {
  if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey) return;
  if ((e.key || '').toLowerCase() !== 'z') return;
  const active = document.activeElement;
  if (active) {
    const isScoreInput = active.classList && active.classList.contains('criteria-score-input');
    const isEditable = active.isContentEditable || active.tagName === 'TEXTAREA' || (active.tagName === 'INPUT' && !isScoreInput);
    if (isEditable) return; // Respetar deshacer nativo en campos de texto / apuntes
  }
  if (gradingUndoStack.length > 0) {
    e.preventDefault();
    performGradingUndo();
  }
});

function applyGroupNote(d,ev,grp){
  // notes are derived at render time from groupScores via getStudentNote
  renderStudentTable();
}

function startEditCriteriaName(idx, spanEl){
  const parent = spanEl && spanEl.parentElement;
  if(!parent || parent.querySelector('input')) return;
  if(!state.activeCourse) return;
  const d = ensureData(state.activeCourse.subId);
  const ev = d.evals[d.activeEvalIdx];
  const crit = ev && ev.criteria ? ev.criteria[idx] : null;
  if(!crit) return;

  const orig = crit.name || '';
  const inp = document.createElement('input');
  inp.type = 'text';
  inp.value = orig;
  inp.style.cssText = 'width:100%;border:1.5px solid var(--accent, #2563eb);border-radius:6px;padding:3px 7px;font-size:13.5px;outline:none;background:#fff;color:#111;';
  spanEl.replaceWith(inp);
  inp.focus();
  inp.select();

  let done = false;
  const commit = () => {
    if(done) return;
    done = true;
    const nextName = inp.value.trim() || orig;
    if(nextName !== orig){
      crit.name = nextName;
      const origNorm = String(orig || '').trim().toLowerCase();
      getSiblingSubIds(state.activeCourse.subId).forEach(sibId => {
        const sibData = ensureData(sibId);
        const sibEv = findOrCreateSiblingEval(sibData, ev.name, ev.pct);
        if (!sibEv || !Array.isArray(sibEv.criteria)) return;
        let sibCrit = sibEv.criteria.find(c => String(c.name || '').trim().toLowerCase() === origNorm);
        if (!sibCrit && sibEv.criteria[idx] && String(sibEv.criteria[idx].name || '').trim().toLowerCase() === origNorm) {
          sibCrit = sibEv.criteria[idx];
        }
        if (sibCrit) sibCrit.name = nextName;
      });
      markUnsavedChanges();
    }
    renderCriteriaTable();
    if (presentationTimer.casting && presentationTimer.castGroupMode) {
      broadcastTimerState({ debounce: true });
    }
  };

  inp.addEventListener('keydown', e => {
    if(e.key === 'Enter'){
      e.preventDefault();
      commit();
    } else if(e.key === 'Escape'){
      done = true;
      renderCriteriaTable();
    }
  });
  inp.addEventListener('blur', commit);
}

function addCriteria(){
  const name=document.getElementById('new-criteria-name').value.trim();
  if(!name){document.getElementById('new-criteria-name').focus();return;}
  const d=ensureData(state.activeCourse.subId);
  const ev=d.evals[d.activeEvalIdx];
  ev.criteria.push({id:'cr_'+Date.now(),name});
  const normCrit = name.toLowerCase();
  getSiblingSubIds(state.activeCourse.subId).forEach(sibId => {
    const sibData = ensureData(sibId);
    const sibEv = findOrCreateSiblingEval(sibData, ev.name, ev.pct);
    if (!sibEv) return;
    if (!Array.isArray(sibEv.criteria)) sibEv.criteria = [];
    if (!sibEv.criteria.some(c => String(c.name || '').trim().toLowerCase() === normCrit)) {
      sibEv.criteria.push({id:'cr_'+Date.now()+'_'+Math.random().toString(36).slice(2,5), name});
    }
  });
  document.getElementById('new-criteria-name').value='';
  markUnsavedChanges();
  renderCriteriaTable();
  if (presentationTimer.casting && presentationTimer.castGroupMode) {
    broadcastTimerState({ debounce: true });
  }
}
let pendingDeleteCriteriaIdx = null;
function deleteCriteria(idx){
  const d = ensureData(state.activeCourse.subId);
  const ev = d.evals[d.activeEvalIdx];
  const crit = ev && ev.criteria ? ev.criteria[idx] : null;
  if (!crit) return;
  pendingDeleteCriteriaIdx = idx;
  const textEl = document.getElementById('delete-criteria-modal-text');
  if (textEl) {
    textEl.innerHTML = `¿Eliminar el criterio <strong>${escapeGroupNoteHtml(crit.name)}</strong>? Se perderán los puntajes registrados para este criterio en todos los grupos de <strong>${escapeGroupNoteHtml(ev.name)}</strong> y no se puede deshacer.`;
  }
  const ov = document.getElementById('delete-criteria-modal-overlay');
  if (ov) ov.classList.add('show');
}
function closeDeleteCriteriaModal(){
  pendingDeleteCriteriaIdx = null;
  const ov = document.getElementById('delete-criteria-modal-overlay');
  if (ov) ov.classList.remove('show');
}
function confirmDeleteCriteria(){
  if (pendingDeleteCriteriaIdx === null || !state.activeCourse) {
    closeDeleteCriteriaModal();
    return;
  }
  const idx = pendingDeleteCriteriaIdx;
  const d = ensureData(state.activeCourse.subId);
  const ev = d.evals[d.activeEvalIdx];
  if (ev && ev.criteria && ev.criteria[idx] !== undefined) {
    const removedName = ev.criteria[idx].name;
    ev.criteria.splice(idx, 1);
    Object.keys(ev.groupScores).forEach(grp => {
      const s = ev.groupScores[grp];
      const ns = {};
      Object.keys(s).forEach(k => {
        const ki = Number(k);
        if (isNaN(ki)) { ns[k] = s[k]; return; }
        if (ki < idx) ns[ki] = s[k];
        else if (ki > idx) ns[ki - 1] = s[k];
      });
      ev.groupScores[grp] = ns;
    });
    const removedNorm = String(removedName || '').trim().toLowerCase();
    getSiblingSubIds(state.activeCourse.subId).forEach(sibId => {
      const sibData = ensureData(sibId);
      const sibEv = (sibData.evals || []).find(e => String(e.name || '').trim().toLowerCase() === String(ev.name || '').trim().toLowerCase());
      if (!sibEv || !Array.isArray(sibEv.criteria)) return;
      const sibIdx = sibEv.criteria.findIndex(c => String(c.name || '').trim().toLowerCase() === removedNorm);
      if (sibIdx !== -1) {
        sibEv.criteria.splice(sibIdx, 1);
        Object.keys(sibEv.groupScores || {}).forEach(grp => {
          const s = sibEv.groupScores[grp];
          const ns = {};
          Object.keys(s).forEach(k => {
            const ki = Number(k);
            if (isNaN(ki)) { ns[k] = s[k]; return; }
            if (ki < sibIdx) ns[ki] = s[k];
            else if (ki > sibIdx) ns[ki - 1] = s[k];
          });
          sibEv.groupScores[grp] = ns;
        });
      }
    });
    markUnsavedChanges();
    renderCriteriaTable();
    renderStudentTable();
    if (presentationTimer.casting && presentationTimer.castGroupMode) {
      broadcastTimerState({ debounce: true });
    }
  }
  closeDeleteCriteriaModal();
}
(function initDeleteCriteriaAndWheelGuards(){
  const ov = document.getElementById('delete-criteria-modal-overlay');
  if (ov) ov.addEventListener('click', e => { if (e.target === ov) closeDeleteCriteriaModal(); });
  // Evitar que el scroll del mouse modifique valores en inputs numéricos (solo teclado y flechas ↑/↓)
  document.addEventListener('wheel', e => {
    const t = e.target;
    if (t && t.tagName === 'INPUT' && t.type === 'number' && document.activeElement === t) {
      e.preventDefault();
    }
  }, { passive: false });
})();

// ── CONFIGURACIÓN DE CELEBRACIÓN DE 20 Y PRESETS ──────────────────────────────
function initConfettiState() {
  if (!state.confettiPresets) {
    state.confettiPresets = [{
      id: 'preset_1', name: 'Preset 1', enabled: true, duration: 5, audioPath: '',
      resources: ['','',''], resourceSize: 1.0, numberSize: 1.0, bgColor: '#000000', bgOpacity: 50
    }];
    state.activeConfettiPresetId = 'preset_1';

    if (state.confettiConfig) {
      state.confettiPresets[0].enabled = state.confettiConfig.enabled ?? true;
      state.confettiPresets[0].duration = state.confettiConfig.duration ?? 5;
      state.confettiPresets[0].audioPath = state.confettiConfig.audioPath ?? '';
      if(state.confettiConfig.imagePath) state.confettiPresets[0].resources[0] = state.confettiConfig.imagePath;
      delete state.confettiConfig;
    }
  }
}

function getActiveConfetti() {
  initConfettiState();
  return state.confettiPresets.find(p => p.id === state.activeConfettiPresetId) || state.confettiPresets[0];
}

function openConfettiModal() {
  initConfettiState();
  updateConfettiDropdown();
  loadConfettiFields();
  document.getElementById('confetti-modal-overlay').classList.add('show');
}

function closeConfettiModal() {
  document.getElementById('confetti-modal-overlay').classList.remove('show');
}

function updateConfettiDropdown() {
  const sel = document.getElementById('confetti-preset-select');
  if(!sel) return;
  sel.innerHTML = '';
  state.confettiPresets.forEach(p => {
    const opt = document.createElement('option');
    opt.value = p.id; opt.textContent = p.name;
    sel.appendChild(opt);
  });
  sel.value = state.activeConfettiPresetId;
}

function loadConfettiFields() {
  const cfg = getActiveConfetti();
  document.getElementById('confetti-enabled-chk').checked = cfg.enabled;
  document.getElementById('confetti-duration-inp').value = cfg.duration;
  document.getElementById('confetti-audio-inp').value = cfg.audioPath;
  document.getElementById('confetti-res-1').value = cfg.resources[0] || '';
  document.getElementById('confetti-res-2').value = cfg.resources[1] || '';
  document.getElementById('confetti-res-3').value = cfg.resources[2] || '';
  document.getElementById('confetti-size-res').value = cfg.resourceSize || 1.0;
  document.getElementById('confetti-size-num').value = cfg.numberSize || 1.0;
  document.getElementById('confetti-bg-color').value = cfg.bgColor || '#000000';
  document.getElementById('confetti-bg-opacity').value = cfg.bgOpacity ?? 50;
}

function changeConfettiPreset() {
  saveCurrentFieldsToActive();
  state.activeConfettiPresetId = document.getElementById('confetti-preset-select').value;
  loadConfettiFields();
}

function saveCurrentFieldsToActive() {
  const cfg = getActiveConfetti();
  cfg.enabled = document.getElementById('confetti-enabled-chk').checked;
  cfg.duration = Math.max(1, parseInt(document.getElementById('confetti-duration-inp').value) || 5);
  cfg.audioPath = document.getElementById('confetti-audio-inp').value.trim();
  cfg.resources = [
    document.getElementById('confetti-res-1').value.trim(),
    document.getElementById('confetti-res-2').value.trim(),
    document.getElementById('confetti-res-3').value.trim()
  ];
  cfg.resourceSize = Math.max(0.1, parseFloat(document.getElementById('confetti-size-res').value) || 1.0);
  cfg.numberSize = Math.max(0.1, parseFloat(document.getElementById('confetti-size-num').value) || 1.0);
  cfg.bgColor = document.getElementById('confetti-bg-color').value;
  cfg.bgOpacity = Math.max(0, Math.min(100, parseInt(document.getElementById('confetti-bg-opacity').value) || 0));
}

function saveConfettiConfig() {
  saveCurrentFieldsToActive();
  const cfg = getActiveConfetti();
  document.getElementById('btn-confetti-card')?.classList.toggle('disabled', !cfg.enabled);
  closeConfettiModal();
}

function addConfettiPreset() {
  saveCurrentFieldsToActive();
  const num = state.confettiPresets.length + 1;
  const newId = 'preset_' + Date.now();
  state.confettiPresets.push({
    id: newId, name: 'Preset ' + num, enabled: true, duration: 5, audioPath: '',
    resources: ['','',''], resourceSize: 1.0, numberSize: 1.0, bgColor: '#000000', bgOpacity: 50
  });
  state.activeConfettiPresetId = newId;
  updateConfettiDropdown(); loadConfettiFields();
}

function renameConfettiPreset() {
  const cfg = getActiveConfetti();
  openModal('Renombrar Preset', cfg.name, v => {
    cfg.name = v; updateConfettiDropdown();
  });
}

async function deleteConfettiPreset() {
  if(state.confettiPresets.length <= 1) return showToast('No puedes eliminar el último preset.', 'warning');
  if(!(await showConfirmModal('¿Eliminar preset actual?', { title: 'Eliminar preset', confirmText: 'Eliminar', danger: true }))) return;
  state.confettiPresets = state.confettiPresets.filter(p => p.id !== state.activeConfettiPresetId);
  state.activeConfettiPresetId = state.confettiPresets[0].id;
  updateConfettiDropdown(); loadConfettiFields();
}

function exportConfettiPresets() {
  saveCurrentFieldsToActive();
  const blob = new Blob([JSON.stringify(state.confettiPresets, null, 2)], {type: 'application/json'});
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
  a.download = `Presets_Celebracion_${dateStamp()}.json`;
  a.click();
}

function importConfettiPresets(e) {
  const file = e.target.files[0]; if(!file) return;
  const reader = new FileReader();
  reader.onload = async ev => {
    try {
      const data = JSON.parse(ev.target.result);
      if(!Array.isArray(data)) throw new Error('Archivo inválido');
      if(await showConfirmModal('¿Reemplazar todos los presets actuales?', { title: 'Importar presets', confirmText: 'Reemplazar' })) {
        state.confettiPresets = data;
        state.activeConfettiPresetId = data[0].id;
        updateConfettiDropdown(); loadConfettiFields();
      }
    } catch(err) { showToast('Error: ' + err.message, 'error', 5000); }
  };
  reader.readAsText(file); e.target.value = '';
}

function updateFinalNote(ev, grp){
  const scores=Object.entries(ev.groupScores[grp]||{})
    .filter(([k,v])=>!isNaN(Number(k))&&v!==null&&v!==undefined).map(([,v])=>v);
  const badge=document.getElementById('final-note-badge');
  if(!scores.length){badge.textContent='—';badge.className='note-badge gray';ev.groupScores[grp].__final=undefined;return;}
  
  const total=scores.reduce((a,b)=>a+b,0);
  const previousNote = ev.groupScores[grp].__final;
  ev.groupScores[grp].__final=total;
  
  badge.textContent=total;
  badge.className='note-badge '+(total>=13?'green':'red');

  const cfg = getActiveConfetti();
  if (total === 20 && previousNote !== 20 && cfg.enabled) {
    triggerPerfectScoreAnimation(cfg);
  }
}

function triggerPerfectScoreAnimation(config) {
  if (presentationTimer.casting && config && config.enabled) {
    const celebId = Date.now();
    presentationTimer.castCelebrationId = celebId;
    presentationTimer.castCelebrationAt = celebId;
    presentationTimer.castCelebrationConfig = {
      duration: config.duration || 5,
      audioPath: config.audioPath || '',
      resources: (config.resources || []).filter(r => r && r.trim() !== ''),
      resourceSize: config.resourceSize || 1.0,
      numberSize: config.numberSize || 1.0,
      bgColor: config.bgColor || '#000000',
      bgOpacity: config.bgOpacity ?? 50
    };
    broadcastTimerState();
  }

  const durationMs = (config.duration || 5) * 1000;
  const animationEnd = Date.now() + durationMs;

  _activeCelebrations += 1;
  document.body.classList.add('celebration-active');

  const backdrop = document.createElement('div');
  backdrop.style.cssText = `position:fixed; inset:0; z-index:99998; pointer-events:none; background:${config.bgColor || '#000'}; opacity:0; transition:opacity 0.5s;`;
  document.body.appendChild(backdrop);
  backdrop.getBoundingClientRect();
  backdrop.style.opacity = (config.bgOpacity ?? 50) / 100;
  setTimeout(() => {
    backdrop.style.opacity = '0';
    setTimeout(() => {
      backdrop.remove();
      _activeCelebrations = Math.max(0, _activeCelebrations - 1);
      if (_activeCelebrations === 0) document.body.classList.remove('celebration-active');
    }, 500);
  }, durationMs);

  if (config.audioPath) {
    const audio = new Audio(config.audioPath);
    audio.play().catch(err => console.log("Audio block:", err));
  }

  const interval = setInterval(function() {
    const timeLeft = animationEnd - Date.now();
    if (timeLeft <= 0) return clearInterval(interval);
    confetti({
      particleCount: Math.max(10, Math.round(22 * (timeLeft / durationMs))),
      spread: 360,
      startVelocity: 30,
      origin: { x: Math.random(), y: Math.random() - 0.2 }
    });
  }, 420);

  const validRes = config.resources.filter(r => r && r.trim() !== '');
  const numberInterval = setInterval(function() {
    if (Date.now() > animationEnd) return clearInterval(numberInterval);
    if (document.querySelectorAll('.falling-element').length >= 8) return;

    if(validRes.length > 0 && Math.random() > 0.4) {
      const src = validRes[Math.floor(Math.random() * validRes.length)];
      createFallingItem('media', src, config);
    } else {
      createFallingItem('text', '20', config);
    }
  }, 420);
}

function createFallingItem(type, content, config) {
  const el = document.createElement('div');
  el.className = 'falling-element';
  el.style.left = Math.random() * window.innerWidth + 'px';

  if (type === 'text') {
    el.className += ' falling-number';
    const baseSize = 24 + Math.random() * 20;
    el.style.fontSize = (baseSize * (config.numberSize || 1.0)) + 'px';
    el.textContent = content;
  } else {
    const isBuiltInWebm = /^recursos\/.+\.webm$/i.test(content);
    const resolvedSrc = isBuiltInWebm ? content.replace(/\.webm$/i, '.webp') : content;
    const isVideo = !isBuiltInWebm && /\.(webm|mp4)$/i.test(content);
    const finalSize = 45 * (config.resourceSize || 1.0);
    const media = document.createElement(isVideo ? 'video' : 'img');
    media.src = resolvedSrc;
    media.style.width = finalSize + 'px';
    media.style.height = finalSize + 'px';
    if (isVideo) {
      media.autoplay = true; media.loop = true; media.muted = true; media.playsInline = true;
    } else {
      media.decoding = 'async';
      if (isBuiltInWebm) {
        media.onerror = () => {
          const vid = document.createElement('video');
          vid.src = content;
          vid.style.width = finalSize + 'px';
          vid.style.height = finalSize + 'px';
          vid.autoplay = true; vid.loop = true; vid.muted = true; vid.playsInline = true;
          media.replaceWith(vid);
        };
      }
    }
    el.appendChild(media);
  }

  document.body.appendChild(el);
  setTimeout(() => el.remove(), 4000);
}

// ── CALCULADORA DE PROMEDIOS ──────────────────────────────────────────────────
let isCalcEditMode = false;

function getActiveCalcEvals() {
  if (state.activeCourse) {
    const d = ensureData(state.activeCourse.subId);
    return d.evals;
  }
  if (!state.calcConfig) {
    state.calcConfig = [{name: 'T1', pct: 20}, {name: 'T2', pct: 35}, {name: 'T3', pct: 45}];
  }
  return state.calcConfig;
}

function toggleCalcMode() {
  state.calcMode = !state.calcMode;
  const btn = document.getElementById('btn-calc-toggle');
  if (btn) btn.classList.toggle('active', !!state.calcMode);
  renderStudentTable();
}

function openCalcModal(preselectStudentId = null) {
  isCalcEditMode = false;
  const editBtn = document.getElementById('calc-edit-btn');
  if (editBtn) editBtn.style.color = '#aaa';
  const addBtn = document.getElementById('calc-add-btn');
  if (addBtn) addBtn.style.display = 'none';

  const sel = document.getElementById('calc-student-select');
  if(sel){
    const currentVal = preselectStudentId || sel.value;
    sel.innerHTML = '<option value="">— Simulación manual —</option>';
    if(state.activeCourse){
      const d = ensureData(state.activeCourse.subId);
      const realStudents = d.students.filter(s => !s._sep);
      realStudents.forEach(s => {
        const opt = document.createElement('option');
        opt.value = s.id;
        opt.textContent = s.name;
        sel.appendChild(opt);
      });
      if (currentVal && d.students.some(s => s.id === currentVal)) {
        sel.value = currentVal;
      }
    }
  }

  renderCalcTable();
  document.getElementById('calc-modal-overlay').classList.add('show');
}

function onCalcStudentSelect(){
  renderCalcTable();
}

function closeCalcModal() {
  if(isCalcEditMode) toggleCalcEditMode(); // Auto-guarda si cierras mientras editas
  document.getElementById('calc-modal-overlay').classList.remove('show');
}

function toggleCalcEditMode() {
  isCalcEditMode = !isCalcEditMode;
  const btn = document.getElementById('calc-edit-btn');
  const addBtn = document.getElementById('calc-add-btn');
  
  if (!isCalcEditMode) {
    // Guardar los cambios ingresados
    const tbody = document.getElementById('calc-tbody');
    const rows = tbody.querySelectorAll('tr');
    if (state.activeCourse) {
      const d = ensureData(state.activeCourse.subId);
      rows.forEach((tr, idx) => {
        const nameInp = tr.querySelector('.calc-input-name');
        const pctInp = tr.querySelector('.calc-input-pct');
        if (d.evals[idx] && nameInp && pctInp) {
          d.evals[idx].name = nameInp.value.trim() || 'Eval';
          d.evals[idx].pct = Number(pctInp.value) || 0;
        }
      });
      markUnsavedChanges();
      renderEvalTabs();
      renderStudentTable();
      renderCriteriaTable();
    } else {
      const newConfig = [];
      rows.forEach(tr => {
        const nameInp = tr.querySelector('.calc-input-name');
        const pctInp = tr.querySelector('.calc-input-pct');
        if(nameInp && pctInp) {
          newConfig.push({
            name: nameInp.value.trim() || 'Eval',
            pct: Number(pctInp.value) || 0
          });
        }
      });
      state.calcConfig = newConfig;
      markUnsavedChanges();
    }
    if (btn) btn.style.color = '#aaa';
    if (addBtn) addBtn.style.display = 'none';
  } else {
    if (btn) btn.style.color = '#f0a500';
    if (addBtn) addBtn.style.display = 'block';
  }
  renderCalcTable();
}

function renderCalcTable() {
  const tbody = document.getElementById('calc-tbody');
  if (!tbody) return;
  tbody.innerHTML = '';
  
  // Ocultar/Mostrar la columna de borrar
  const delColHeads = document.querySelectorAll('.calc-del-col');
  delColHeads.forEach(th => th.style.display = isCalcEditMode ? 'table-cell' : 'none');

  const evals = getActiveCalcEvals();
  const d = state.activeCourse ? ensureData(state.activeCourse.subId) : null;
  const sel = document.getElementById('calc-student-select');
  const studentId = sel ? sel.value : '';
  const student = (d && studentId) ? d.students.find(s => s.id === studentId) : null;

  evals.forEach((ev, idx) => {
    const tr = document.createElement('tr');
    
    if (isCalcEditMode) {
      tr.innerHTML = `
        <td><input class="calc-input-name" type="text" value="${ev.name}" /></td>
        <td><input class="calc-input-pct calc-input" type="number" value="${ev.pct !== undefined ? ev.pct : ''}" min="0" max="100" />%</td>
        <td><span style="color:#bbb;font-size:11px">—</span></td>
        <td class="calc-del-col" style="border:none;padding-left:4px">
          <button onclick="removeCalcRow(${idx})" style="background:none;border:none;color:#e05050;cursor:pointer;font-size:18px;line-height:1" title="Eliminar evaluación">×</button>
        </td>
      `;
    } else {
      let scoreVal = '';
      if (student && d) {
        const note = getStudentNote(student, ev, d);
        if (note !== null && note !== undefined) {
          scoreVal = note;
        }
      }
      tr.innerHTML = `
        <td>${ev.name}</td>
        <td>${ev.pct !== undefined ? ev.pct : 0}%</td>
        <td><input class="calc-score-inp calc-input" type="number" min="0" max="20" placeholder="—" value="${scoreVal}" oninput="calculateCalcTotal()"/></td>
      `;
    }
    tbody.appendChild(tr);
  });
  
  calculateCalcTotal();
}

function calculateCalcTotal() {
  const badge = document.getElementById('calc-final-score');
  if (!badge) return;
  
  if (isCalcEditMode) {
     badge.textContent = '—';
     badge.className = 'calc-note-badge';
     return;
  }
  
  const evals = getActiveCalcEvals();
  const inputs = document.querySelectorAll('.calc-score-inp');
  let totalWeighted = 0;
  let totalPctApplied = 0;

  inputs.forEach((inp, idx) => {
    const val = parseFloat(inp.value);
    if (!isNaN(val) && val >= 0) {
      const ev = evals[idx];
      const pct = ev ? (Number(ev.pct) || 0) : 0;
      if (pct > 0) {
        totalWeighted += val * (pct / 100);
        totalPctApplied += pct;
      }
    }
  });

  if (totalPctApplied === 0) {
    badge.textContent = '—';
    badge.className = 'calc-note-badge';
  } else {
    // Normalizar sobre el total de porcentaje aplicado
    const finalScoreNum = totalWeighted / (totalPctApplied / 100);
    const finalScore = (Math.round(finalScoreNum * 10) / 10).toFixed(1);
    badge.textContent = finalScore;
    badge.className = 'calc-note-badge ' + (finalScoreNum >= 13 ? 'green' : 'red');
  }
}

function addCalcRow() {
  if (state.activeCourse) {
    const d = ensureData(state.activeCourse.subId);
    const newName = 'T' + (d.evals.length + 1);
    const currentTotal = d.evals.reduce((sum, e) => sum + (Number(e.pct) || 0), 0);
    const newPct = Math.max(0, 100 - currentTotal);
    const newEval = makeEval(newName, newPct);
    d.students.forEach(s => {
      if(!s.evalGroups) s.evalGroups = {};
      s.evalGroups[newEval.id] = getStudentGroup(s);
    });
    d.evals.push(newEval);
    markUnsavedChanges();
    renderEvalTabs();
    renderStudentTable();
    renderCriteriaTable();
    renderGroupSelects();
    renderCalcTable();
  } else {
    state.calcConfig.push({ name: 'T' + (state.calcConfig.length + 1), pct: 0 });
    markUnsavedChanges();
    renderCalcTable();
  }
}

async function removeCalcRow(idx) {
  if (state.activeCourse) {
    const d = ensureData(state.activeCourse.subId);
    if (d.evals.length <= 1) {
      showToast('Debe haber al menos una evaluación.', 'warning');
      return;
    }
    if (!(await showConfirmModal(`¿Eliminar la evaluación "${d.evals[idx].name}"? Se perderán sus criterios y notas.`, { title: 'Eliminar evaluación', confirmText: 'Eliminar', danger: true }))) return;
    d.evals.splice(idx, 1);
    if (d.activeEvalIdx >= d.evals.length) d.activeEvalIdx = d.evals.length - 1;
    markUnsavedChanges();
    renderEvalTabs();
    renderStudentTable();
    renderCriteriaTable();
    renderGroupSelects();
    renderCalcTable();
  } else {
    state.calcConfig.splice(idx, 1);
    markUnsavedChanges();
    renderCalcTable();
  }
}

// ── IMPORT FROM EXCEL ─────────────────────────────────────────────────────────
function openImportModal(){
  if(!state.activeCourse)return;
  const groups=getGroups(state.activeCourse.subId);
  const maxG=groups.length>0?Math.max(...groups.map(Number)):0;
  const sel=document.getElementById('import-group-select');sel.innerHTML='';
  
  // Agrega la opción por defecto "-"
  const optNone = document.createElement('option'); 
  optNone.value = ''; optNone.textContent = 'Sin grupo (-)'; 
  sel.appendChild(optNone);
  
  for(let i=1;i<=maxG+1;i++){const o=document.createElement('option');o.value=i;o.textContent='Grupo '+i;sel.appendChild(o);}
  
  document.getElementById('import-textarea').value='';
  document.getElementById('import-preview').textContent='';
  
  // CORRECCIÓN: Añadimos .add('show') para que el modal aparezca en pantalla
  document.getElementById('import-modal-overlay').classList.add('show');
  setTimeout(()=>document.getElementById('import-textarea').focus(),50);
}
function closeImportModal(){document.getElementById('import-modal-overlay').classList.remove('show');}
document.getElementById('import-textarea').addEventListener('input',()=>{
  const names=parseImportText(document.getElementById('import-textarea').value);
  const p=document.getElementById('import-preview');
  if(!names.length){p.textContent='';return;}
  p.textContent=`✓ Se importarán ${names.length} alumno${names.length!==1?'s':''}`;p.style.color='#2a7a2a';
});
function parseImportText(raw){return raw.split(/[\n\r\t]+/).map(s=>s.trim()).filter(s=>s.length>0);}
function confirmImport(){
  const names=parseImportText(document.getElementById('import-textarea').value);
  const p=document.getElementById('import-preview');
  if(!names.length){p.textContent='No se detectaron nombres.';p.style.color='#c00';return;}
  
  const groupVal=document.getElementById('import-group-select').value;
  const group = groupVal ? Number(groupVal) : ""; // Asigna string vacío si es '-'
  
  const d=ensureData(state.activeCourse.subId);
  names.forEach(name=>d.students.push({id:'st_'+Date.now()+Math.random(),name,group}));
  markUnsavedChanges();
  closeImportModal();
  renderGroupTabs();renderStudentTable();renderGroupSelects();renderCriteriaTable();
}
document.getElementById('import-modal-overlay').addEventListener('click',e=>{if(e.target===document.getElementById('import-modal-overlay'))closeImportModal();});

// ── DATE HELPERS ──────────────────────────────────────────────────────────────
function dateStamp(){
  const now=new Date();
  const day=now.getDate();
  const months=['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];
  return `${day}-${months[now.getMonth()]}`;
}

// ── PDF STYLES (shared) ───────────────────────────────────────────────────────
const PDF_CSS=`body{font-family:Arial,sans-serif;padding:28px 32px;color:#222;font-size:12px;}
h1{font-size:17px;margin-bottom:3px;color:#111;}
h2{font-size:12px;color:#666;font-weight:normal;margin-bottom:16px;border-bottom:1px solid #ddd;padding-bottom:6px;}
h3{font-size:13px;margin:20px 0 6px;color:#333;}
table{width:100%;border-collapse:collapse;margin-bottom:4px;}
th{background:#222;color:#fff;padding:6px 10px;text-align:left;font-size:11px;}
th:first-child{text-align:center;width:50px;}
th:nth-child(n+3), td:nth-child(n+3){text-align:center;width:60px;} /* Centra los criterios y nota final */
td{padding:5px 10px;border-bottom:1px solid #eee;font-size:12px;}
td:first-child{text-align:center;}
tr:nth-child(even){background:#f8f8f8;}
.green{color:#1a7a1a;font-weight:700;} .red{color:#c00;font-weight:700;} .gray{color:#777;}
@media print{@page{margin:15mm;size:A4;}h3{page-break-before:auto;}}`;

function buildStudentRows(students, evObj, dObj){
  // CORRECCIÓN DEL BUG: Primero filtramos la lista, luego comprobamos si está vacía
  const realStudents=students.filter(s=>!s._sep);
  if(!realStudents.length) return '<tr><td colspan="3" style="color:#aaa;text-align:center;padding:10px">Sin alumnos</td></tr>';
  
  return realStudents.map(s=>{
    let grp = s.group;
    if (dObj && !dObj.syncGroups && s.evalGroups && s.evalGroups[evObj.id] !== undefined) {
       grp = s.evalGroups[evObj.id];
    }
    grp = String(grp);
    const note=getStudentNote(s, evObj, dObj);
    const nota=note!==null?note:'—';
    const cls=note===null?'gray':note>=13?'green':'red';
    return `<tr><td>${grp||'—'}</td><td>${s.name}</td><td class="${cls}">${nota}</td></tr>`;
  }).join('');
}

// ── INDIVIDUAL PDF ────────────────────────────────────────────────────────────
function downloadPDF(){
  if(!state.activeCourse){showToast('Selecciona un curso primero.', 'warning');return;}
  const {subName,parentName}=state.activeCourse;
  const d=ensureData(state.activeCourse.subId);
  const ev=d.evals[d.activeEvalIdx];
  const stamp=dateStamp();

  const realStudents = d.students.filter(s => !s._sep);
  const colsCount = 3 + ev.criteria.length; // Grupo + Nombre + Criterios + Nota Final

  // 1. Crear las cabeceras dinámicas para cada criterio
  let thCriteria = '';
  ev.criteria.forEach(crit => {
    thCriteria += `<th>${crit.name}</th>`;
  });

  // 2. Crear las filas de alumnos con sus notas de criterio individuales
  let tbody = '';
  if(!realStudents.length) {
    tbody = `<tr><td colspan="${colsCount}" style="color:#aaa;text-align:center;padding:10px">Sin alumnos</td></tr>`;
  } else {
    tbody = realStudents.map(s => {
      let grp = s.group;
      if (!d.syncGroups && s.evalGroups && s.evalGroups[ev.id] !== undefined) {
         grp = s.evalGroups[ev.id];
      }
      grp = String(grp);

      // Extraer la nota individual de cada criterio
      let tdCriteria = '';
      ev.criteria.forEach((crit, idx) => {
        const val = ev.groupScores[grp]?.[idx];
        const disp = (val !== null && val !== undefined) ? val : '—';
        tdCriteria += `<td>${disp}</td>`;
      });

      // Extraer la Nota Final (soporta nota individual o grupal)
      const note = getStudentNote(s, ev, d);
      const nota = note !== null ? note : '—';
      const cls = note === null ? 'gray' : note >= 13 ? 'green' : 'red';
      
      return `<tr><td>${grp||'—'}</td><td>${s.name}</td>${tdCriteria}<td class="${cls}">${nota}</td></tr>`;
    }).join('');
  }

  // 3. Ensamblar el HTML final
  const html=`<!DOCTYPE html><html><head><meta charset="UTF-8"><title>${subName} ${ev.name}</title>
  <style>${PDF_CSS}</style></head><body>
  <h1>${parentName} — ${subName} — ${ev.name}</h1>
  <h2>${realStudents.length} alumno${realStudents.length!==1?'s':''} · ${stamp}</h2>
  <table>
    <thead>
      <tr>
        <th>Grupo</th>
        <th>Nombre</th>
        ${thCriteria}
        <th>Nota Final</th>
      </tr>
    </thead>
    <tbody>${tbody}</tbody>
  </table>
  <script>window.onload=()=>{window.print();}<\/script>
  
  </body></html>`;

  const fname=`${subName}_${ev.name}_${stamp}`.replace(/[^a-zA-Z0-9áéíóúÁÉÍÓÚñÑ _–-]/g,'_');
  triggerDownload(html, fname+'.html');
}

// ── CONSOLIDADO MODAL ─────────────────────────────────────────────────────────
function openConsolidadoModal(){
  const evalNames=new Set();
  state.courses.forEach(g=>g.sub.forEach(s=>{
    const d=state.data[s.id];
    if(d&&d.evals) d.evals.forEach(e=>evalNames.add(e.name));
  }));

  const sel=document.getElementById('consolidado-eval-select');
  sel.innerHTML='';

  const optTotal=document.createElement('option');
  optTotal.value='__TOTAL__'; optTotal.textContent='Notas totales (todas las evaluaciones)';
  sel.appendChild(optTotal);

  if(evalNames.size){
    [...evalNames].sort().forEach(name=>{
      const o=document.createElement('option');o.value=name;o.textContent=name;sel.appendChild(o);
    });
  }
  updateConsolidadoPreview();
  sel.onchange=updateConsolidadoPreview;
  document.getElementById('consolidado-modal-overlay').classList.add('show');
}
function closeConsolidadoModal(){document.getElementById('consolidado-modal-overlay').classList.remove('show');}
document.getElementById('consolidado-modal-overlay').addEventListener('click',e=>{
  if(e.target===document.getElementById('consolidado-modal-overlay'))closeConsolidadoModal();
});

function updateConsolidadoPreview(){
  const evName=document.getElementById('consolidado-eval-select').value;
  const preview=document.getElementById('consolidado-preview');
  if(!evName){preview.textContent='';return;}
  if(evName==='__TOTAL__'){
    let cc=0,sc=0;
    state.courses.forEach(g=>g.sub.forEach(s=>{const d=state.data[s.id];if(!d)return;cc++;sc+=d.students.length;}));
    preview.textContent=`✓ Todos los cursos: ${cc} cursos · ${sc} alumnos con todas sus evaluaciones`;
    preview.style.color='#2a7a2a'; return;
  }
  let courseCount=0, studentCount=0;
  state.courses.forEach(g=>g.sub.forEach(s=>{
    const d=state.data[s.id]; if(!d||!d.evals)return;
    if(d.evals.find(e=>e.name===evName)){courseCount++;studentCount+=d.students.length;}
  }));
  preview.textContent=`✓ ${courseCount} curso${courseCount!==1?'s':''} · ${studentCount} alumno${studentCount!==1?'s':''}`;
  preview.style.color='#2a7a2a';
}

function downloadConsolidado(){
  const evName=document.getElementById('consolidado-eval-select').value;
  if(!evName){showToast('Selecciona una evaluación.', 'warning');return;}
  const stamp=dateStamp();
  if(evName==='__TOTAL__'){downloadNotasTotales(stamp);return;}

  let sections='';
  state.courses.forEach(g=>{
    g.sub.forEach(s=>{
      const d=state.data[s.id]; if(!d||!d.evals)return;
      const ev=d.evals.find(e=>e.name===evName); if(!ev)return;
      sections+=`<h3>${g.name} — ${s.name}</h3>
      <table><thead><tr><th>Grupo</th><th>Nombre</th><th>Nota (${evName})</th></tr></thead>
      <tbody>${buildStudentRows(d.students, ev, d)}</tbody></table>`;
    });
  });
  if(!sections){showToast(`No hay cursos con evaluación "${evName}".`, 'warning');return;}

  const html=`<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Consolidado ${evName}</title>
  <style>${PDF_CSS}</style></head><body>
  <h1>Consolidado — ${evName}</h1><h2>Generado el ${stamp}</h2>
  ${sections}<script>window.onload=()=>{window.print();}<\/script></body></html>`;

  const fname=`Consolidado_${evName}_${stamp}`.replace(/[^a-zA-Z0-9áéíóúÁÉÍÓÚñÑ _–-]/g,'_');
  triggerDownload(html,fname+'.html');
  closeConsolidadoModal();
}

function downloadNotasTotales(stamp){
  const allEvalNames=[...new Set(
    state.courses.flatMap(g=>g.sub.flatMap(s=>(state.data[s.id]?.evals||[]).map(e=>e.name)))
  )].sort();

  let sections='';
  state.courses.forEach(g=>{
    g.sub.forEach(s=>{
      const d=state.data[s.id]; if(!d||!d.students.length)return;
      
      const thEvals=allEvalNames.map(n=>`<th>${n}</th>`).join('') + '<th>Prom. Final</th>';
      
      const rows=d.students.filter(st=>!st._sep).map(st=>{
        const tdEvals=allEvalNames.map(evName=>{
          const ev=d.evals?.find(e=>e.name===evName);
          if(!ev)return'<td class="gray">—</td>';
          
          const note=getStudentNote(st, ev, d);
          const cls=note===null?'gray':note>=13?'green':'red';
          return`<td class="${cls}">${note!==null?note:'—'}</td>`;
        }).join('');
        
        const prom=getStudentWeightedAverage(st, d);
        const promDisp=prom!==null?prom:'—';
        const promCls=prom===null?'gray':parseFloat(prom)>=13?'green':'red';
        const tdProm=`<td class="${promCls}">${promDisp}</td>`;
        
        return`<tr><td style="text-align: left;">${st.name}</td>${tdEvals}${tdProm}</tr>`;
      }).join('');
      
      sections+=`<h3>${g.name} — ${s.name}</h3>
      <table><thead><tr><th style="text-align: left;">Nombre</th>${thEvals}</tr></thead>
      <tbody>${rows}</tbody></table>`;
    });
  });
  
  if(!sections){showToast('No hay cursos con alumnos.', 'warning');return;}

  const html=`<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Notas Totales</title>
  <style>${PDF_CSS}
  /* Anulamos el centrado global de la 3era columna en adelante y alineamos todo a la derecha */
  table th:nth-child(n+2), table td:nth-child(n+2) {
    text-align: right !important;
    padding-right: 16px !important;
  }
  th:first-child {
    width: 60% !important;
}
  </style></head><body>
  <h1>Notas Totales — Todas las Evaluaciones</h1><h2>Generado el ${stamp}</h2>
  ${sections}<script>window.onload=()=>{window.print();}<\/script></body></html>`;

  const fname=`Consolidado_NotasTotales_${stamp}`.replace(/[^a-zA-Z0-9áéíóúÁÉÍÓÚñÑ _–-]/g,'_');
  triggerDownload(html,fname+'.html');
  closeConsolidadoModal();
}

function triggerDownload(html, filename){
  const blob=new Blob([html],{type:'text/html;charset=utf-8'});
  const url=URL.createObjectURL(blob);
  const a=document.createElement('a');a.href=url;a.download=filename;a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}

// ── AVATAR ────────────────────────────────────────────────────────────────────
function openAvatarModal(){
  const overlay=document.getElementById('avatar-modal-overlay');
  if(!overlay)return;
  // Reset state
  overlay._pendingDataUrl=null;
  const fi=document.getElementById('avatar-file-input');
  if(fi)fi.value='';
  // Pre-fill URL
  const urlInp=document.getElementById('avatar-url-input');
  if(urlInp)urlInp.value=state.avatarUrl||'';
  // Preview
  const src=state.avatarUrl||state.avatarDataUrl||null;
  const prev=document.getElementById('avatar-preview-box');
  const prevImg=document.getElementById('avatar-preview-img');
  if(src&&prev&&prevImg){prevImg.src=src;prev.style.display='block';}
  else if(prev){prev.style.display='none';}
  const rmBtn=document.getElementById('avatar-remove-btn');
  if(rmBtn)rmBtn.style.display=src?'inline-block':'none';
  overlay.classList.add('show');
}
function closeAvatarModal(){
  const overlay=document.getElementById('avatar-modal-overlay');
  if(overlay){overlay.classList.remove('show');overlay._pendingDataUrl=null;}
  const dz=document.getElementById('avatar-drop-zone');
  if(dz)dz.classList.remove('drag-over');
}
function applyAvatarFromModal(){
  const overlay=document.getElementById('avatar-modal-overlay');
  const url=(document.getElementById('avatar-url-input').value||'').trim();
  if(url){
    state.avatarUrl=url;
    state.avatarDataUrl=null;
  } else if(overlay&&overlay._pendingDataUrl){
    state.avatarDataUrl=overlay._pendingDataUrl;
    state.avatarUrl=null;
  }
  applyAvatar();
  const initFavicon = state.faviconDataUrl || state.faviconUrl || localStorage.getItem('egeorge_favicon_data') || localStorage.getItem('egeorge_favicon');
  if (initFavicon) applyFavicon(initFavicon, false);
  closeAvatarModal();
}
function removeAvatar(){
  state.avatarUrl=null;
  state.avatarDataUrl=null;
  applyAvatar();
}
function applyAvatar(){
  const circle=document.getElementById('avatar-circle');
  const src=state.avatarUrl||state.avatarDataUrl||null;
  
  if(circle) {
    const placeholder=document.getElementById('avatar-placeholder');
    const existing=circle.querySelector('img');
    if(existing)existing.remove();
    if(src){
      if(placeholder)placeholder.style.display='none';
      const img=document.createElement('img');
      img.src=src;
      img.onerror=()=>{img.remove();if(placeholder)placeholder.style.display='';};
      circle.insertBefore(img,circle.firstChild);
    } else {
      if(placeholder)placeholder.style.display='';
    }
  }

  // Actualizar también el login-icon de la pantalla de bienvenida
  const loginIcon = document.querySelector('.login-icon');
  if (loginIcon) {
    const existingLoginImg = loginIcon.querySelector('img');
    if (existingLoginImg) existingLoginImg.remove();
    const loginSvg = loginIcon.querySelector('svg');
    if (src) {
      if (loginSvg) loginSvg.style.display = 'none';
      const img = document.createElement('img');
      img.src = src;
      img.style.width = '100%';
      img.style.height = '100%';
      img.style.objectFit = 'cover';
      img.style.borderRadius = '50%';
      img.onerror = () => { img.remove(); if (loginSvg) loginSvg.style.display = ''; };
      loginIcon.appendChild(img);
    } else {
      if (loginSvg) loginSvg.style.display = '';
    }
  }
}
// Bind avatar modal events after DOM ready
document.addEventListener('DOMContentLoaded',function(){
  const overlay=document.getElementById('avatar-modal-overlay');
  const dz=document.getElementById('avatar-drop-zone');
  const fi=document.getElementById('avatar-file-input');
  const urlInp=document.getElementById('avatar-url-input');
  if(overlay) overlay.addEventListener('click',e=>{if(e.target===overlay)closeAvatarModal();});
  if(fi) fi.addEventListener('change',e=>{
    const file=e.target.files[0];if(!file)return;
    const reader=new FileReader();
    reader.onload=ev=>{
      const prevImg=document.getElementById('avatar-preview-img');
      const prevBox=document.getElementById('avatar-preview-box');
      if(prevImg)prevImg.src=ev.target.result;
      if(prevBox)prevBox.style.display='block';
      overlay._pendingDataUrl=ev.target.result;
      if(urlInp)urlInp.value='';
    };
    reader.readAsDataURL(file);
  });
  if(urlInp) urlInp.addEventListener('input',()=>{
    const url=urlInp.value.trim();
    if(url){
      const prevImg=document.getElementById('avatar-preview-img');
      const prevBox=document.getElementById('avatar-preview-box');
      if(prevImg)prevImg.src=url;
      if(prevBox)prevBox.style.display='block';
      if(overlay)overlay._pendingDataUrl=null;
    }
  });
  if(dz){
    // Click on drop zone text triggers file input
    dz.addEventListener('click',e=>{ if(e.target!==fi && fi) fi.click(); });
    dz.addEventListener('dragover',e=>{e.preventDefault();dz.classList.add('drag-over');});
    dz.addEventListener('dragleave',()=>dz.classList.remove('drag-over'));
    dz.addEventListener('drop',e=>{
      e.preventDefault();dz.classList.remove('drag-over');
      const file=e.dataTransfer.files[0];
      if(file&&file.type.startsWith('image/')){
        const reader=new FileReader();
        reader.onload=ev=>{
          const prevImg=document.getElementById('avatar-preview-img');
          const prevBox=document.getElementById('avatar-preview-box');
          if(prevImg)prevImg.src=ev.target.result;
          if(prevBox)prevBox.style.display='block';
          if(overlay)overlay._pendingDataUrl=ev.target.result;
          if(urlInp)urlInp.value='';
        };
        reader.readAsDataURL(file);
      }
    });
  }
});

// ── INIT ──────────────────────────────────────────────────────────────────────
renderSidebar();
showNoCourse();
applyAvatar();

// Auto-seleccionar el primer curso con subcursos si existe alguno guardado en el estado
if(!state.activeCourse && state.courses && state.courses.length){
  for (let gi = 0; gi < state.courses.length; gi++) {
    if (state.courses[gi].sub && state.courses[gi].sub.length) {
      selectCourse(gi, 0);
      break;
    }
  }
}
applyAutomaticContrast();
checkLocalAutosave();

// ── MOTOR DE DETECCIÓN AUTOMÁTICA DE CONTRASTE DE FONDO ───────────────────────
var DARK_THEME_KEYS = ['liquid-glass', 'dark-obsidian', 'midnight-aurora', 'titanium-space'];

function calculateColorLuminance(colorStr) {
  if (!colorStr) return 128;
  colorStr = colorStr.trim();
  
  if (colorStr.startsWith('#')) {
    var hex = colorStr.slice(1);
    if (hex.length === 3) hex = hex.split('').map(function(c) { return c + c; }).join('');
    if (hex.length >= 6) {
      var r = parseInt(hex.substring(0, 2), 16) || 0;
      var g = parseInt(hex.substring(2, 4), 16) || 0;
      var b = parseInt(hex.substring(4, 6), 16) || 0;
      return 0.299 * r + 0.587 * g + 0.114 * b;
    }
  }
  
  var rgbMatch = colorStr.match(/rgba?\s*\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  if (rgbMatch) {
    var r = parseInt(rgbMatch[1], 10) || 0;
    var g = parseInt(rgbMatch[2], 10) || 0;
    var b = parseInt(rgbMatch[3], 10) || 0;
    return 0.299 * r + 0.587 * g + 0.114 * b;
  }
  
  return 128;
}

function calculateGradientLuminance(gradStr) {
  if (!gradStr) return 128;
  var hexMatches = gradStr.match(/#[0-9a-fA-F]{3,8}/g) || [];
  var rgbMatches = gradStr.match(/rgba?\s*\([^)]+\)/gi) || [];
  var allColors = [].concat(hexMatches, rgbMatches);
  
  if (!allColors.length) return 128;
  var totalLum = allColors.reduce(function(sum, col) { return sum + calculateColorLuminance(col); }, 0);
  return totalLum / allColors.length;
}

function detectBackgroundLuminance(bgConfig, currentThemeKey) {
  var darkKeys = (typeof DARK_THEME_KEYS !== 'undefined') ? DARK_THEME_KEYS : ['liquid-glass', 'dark-obsidian', 'midnight-aurora', 'titanium-space'];
  if (!bgConfig || !bgConfig.value) {
    return darkKeys.indexOf(currentThemeKey) !== -1 ? 20 : 230;
  }
  
  if (bgConfig.type === 'color') {
    return calculateColorLuminance(bgConfig.value);
  }
  
  if (bgConfig.type === 'gradient') {
    return calculateGradientLuminance(bgConfig.value);
  }
  
  if (bgConfig.type === 'image') {
    return 80;
  }
  
  return 128;
}

function applyAutomaticContrast(customBg, currentThemeKey) {
  var curKey = currentThemeKey || (typeof getActiveThemeKey === 'function' ? getActiveThemeKey() : 'original');
  var bg = customBg !== undefined ? customBg : (typeof state !== 'undefined' && state ? state.customBg : null);
  var lum = detectBackgroundLuminance(bg, curKey);
  var isLightBg = lum > 135;
  var darkKeys = (typeof DARK_THEME_KEYS !== 'undefined') ? DARK_THEME_KEYS : ['liquid-glass', 'dark-obsidian', 'midnight-aurora', 'titanium-space'];
  var isDarkTheme = darkKeys.indexOf(curKey) !== -1;

  if (document.body) {
    document.body.classList.toggle('bg-light-mode', isLightBg);
    document.body.classList.toggle('bg-dark-mode', !isLightBg);
    document.body.classList.toggle('theme-is-dark', isDarkTheme);
    document.body.classList.toggle('theme-is-light', !isDarkTheme);
  }

  var styleEl = document.getElementById('auto-contrast-dynamic-style');
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = 'auto-contrast-dynamic-style';
    if (document.head) document.head.appendChild(styleEl);
  }

  styleEl.textContent = `
    /* Contraste automático para títulos exteriores y navegación */
    /* Contraste de subcursos en menú lateral según fondo */
    body.bg-light-mode #sidebar .subcourse-item:not(.active) { color: #0f172a !important; }
    body.bg-light-mode #sidebar .subcourse-item:not(.active) .sc-name { color: #0f172a !important; }
    body.bg-light-mode #sidebar .subcourse-item:not(.active) .sc-icon { border-color: #64748b !important; }
    body.bg-light-mode #sidebar .course-group-name { color: #0f172a !important; }

    body.bg-dark-mode #sidebar .subcourse-item:not(.active) { color: rgba(255, 255, 255, 0.9) !important; }
    body.bg-dark-mode #sidebar .subcourse-item:not(.active) .sc-name { color: rgba(255, 255, 255, 0.9) !important; }
    body.bg-dark-mode #sidebar .subcourse-item:not(.active) .sc-icon { border-color: rgba(255, 255, 255, 0.5) !important; }
    body.bg-dark-mode #sidebar .course-group-name { color: #ffffff !important; }

    body.bg-light-mode .page-title-small { color: #0f172a !important; text-shadow: none !important; }
    body.bg-light-mode .page-title { color: #475569 !important; }
    body.bg-light-mode #eval-tabs-row .eval-tab:not(.active) { color: #334155 !important; background: rgba(255, 255, 255, 0.65) !important; border-color: rgba(0, 0, 0, 0.12) !important; }
    body.bg-light-mode #group-tabs .gtab:not(.active) { color: #475569 !important; }
    body.bg-light-mode .toolbar-btn { color: #0f172a !important; background: rgba(255, 255, 255, 0.65) !important; border-color: rgba(0, 0, 0, 0.14) !important; }
    body.bg-light-mode .student-filter-chips { background: rgba(0, 0, 0, 0.08) !important; border-color: rgba(0, 0, 0, 0.14) !important; }
    body.bg-light-mode .student-filter-btn:not(.active) { color: #334155 !important; }

    /* Barra de búsqueda contrastante en fondo claro */
    body.bg-light-mode .student-search-box input {
      background: #ffffff !important;
      border-color: rgba(0, 0, 0, 0.22) !important;
      color: #0f172a !important;
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.08), inset 0 1px 1.5px rgba(0, 0, 0, 0.04) !important;
    }
    body.bg-light-mode .student-search-box input::placeholder {
      color: #64748b !important;
      opacity: 0.8 !important;
    }
    body.bg-light-mode .student-search-box input:focus {
      border-color: #007aff !important;
      box-shadow: 0 0 0 3px rgba(0, 122, 255, 0.2) !important;
    }

    body.bg-dark-mode .page-title-small { color: #ffffff !important; text-shadow: 0 2px 10px rgba(0,0,0,0.5) !important; }
    body.bg-dark-mode .page-title { color: rgba(255, 255, 255, 0.78) !important; }
    body.bg-dark-mode #eval-tabs-row .eval-tab:not(.active) { color: rgba(255, 255, 255, 0.85) !important; background: rgba(255, 255, 255, 0.1) !important; border-color: rgba(255, 255, 255, 0.18) !important; }
    body.bg-dark-mode #group-tabs .gtab:not(.active) { color: rgba(255, 255, 255, 0.8) !important; }
    body.bg-dark-mode .toolbar-btn { color: #ffffff !important; background: rgba(255, 255, 255, 0.1) !important; border-color: rgba(255, 255, 255, 0.2) !important; }
    body.bg-dark-mode .student-filter-chips { background: rgba(255, 255, 255, 0.12) !important; border-color: rgba(255, 255, 255, 0.2) !important; }
    body.bg-dark-mode .student-filter-btn:not(.active) { color: rgba(255, 255, 255, 0.85) !important; }

    /* Barra de búsqueda contrastante en fondo oscuro */
    body.bg-dark-mode .student-search-box input {
      background: rgba(255, 255, 255, 0.14) !important;
      border-color: rgba(255, 255, 255, 0.28) !important;
      color: #ffffff !important;
      box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.3) !important;
    }
    body.bg-dark-mode .student-search-box input::placeholder {
      color: rgba(255, 255, 255, 0.65) !important;
    }
    body.bg-dark-mode .student-search-box input:focus {
      background: rgba(255, 255, 255, 0.22) !important;
      border-color: #38bdf8 !important;
      box-shadow: 0 0 0 3px rgba(56, 189, 248, 0.25) !important;
    }

    /* Adaptación cuando un estilo oscuro se usa sobre fondo claro */
    body.theme-is-dark.bg-light-mode .card {
      background: rgba(255, 255, 255, 0.78) !important;
      border-color: rgba(0, 0, 0, 0.14) !important;
      box-shadow: 0 16px 40px rgba(0, 0, 0, 0.08) !important;
    }
    body.theme-is-dark.bg-light-mode .card-header {
      background: rgba(0, 0, 0, 0.04) !important;
      border-bottom: 1px solid rgba(0, 0, 0, 0.08) !important;
    }
    body.theme-is-dark.bg-light-mode .card-header-title,
    body.theme-is-dark.bg-light-mode .card-header-badge,
    body.theme-is-dark.bg-light-mode #col-n-label,
    body.theme-is-dark.bg-light-mode .td-name,
    body.theme-is-dark.bg-light-mode .td-criteria-name,
    body.theme-is-dark.bg-light-mode #criteria-group-select {
      color: #0f172a !important;
    }
    body.theme-is-dark.bg-light-mode .td-group span {
      background: rgba(0, 0, 0, 0.05) !important;
      color: #0f172a !important;
      border-color: rgba(0, 0, 0, 0.1) !important;
    }
    body.theme-is-dark.bg-light-mode .criteria-score-input,
    body.theme-is-dark.bg-light-mode .card-footer input,
    body.theme-is-dark.bg-light-mode .criteria-footer input {
      color: #0f172a !important;
      background: rgba(255, 255, 255, 0.88) !important;
      border-color: rgba(0, 0, 0, 0.16) !important;
    }
    body.theme-is-dark.bg-light-mode .student-action-btn {
      color: #334155 !important;
      background: rgba(0, 0, 0, 0.05) !important;
    }
    body.theme-is-dark.bg-light-mode #sync-group-bar {
      background: rgba(0, 0, 0, 0.03) !important;
      color: #475569 !important;
    }

    /* Adaptación cuando un estilo claro se usa sobre fondo oscuro */
    body.theme-is-light.bg-dark-mode .card {
      background: rgba(15, 23, 42, 0.78) !important;
      border-color: rgba(255, 255, 255, 0.18) !important;
      box-shadow: 0 20px 45px rgba(0, 0, 0, 0.45) !important;
    }
    body.theme-is-light.bg-dark-mode .card-header {
      background: rgba(255, 255, 255, 0.05) !important;
      border-bottom: 1px solid rgba(255, 255, 255, 0.1) !important;
    }
    body.theme-is-light.bg-dark-mode .card-header-title,
    body.theme-is-light.bg-dark-mode .card-header-badge,
    body.theme-is-light.bg-dark-mode #col-n-label,
    body.theme-is-light.bg-dark-mode .td-name,
    body.theme-is-light.bg-dark-mode .td-criteria-name,
    body.theme-is-light.bg-dark-mode #criteria-group-select {
      color: #ffffff !important;
    }
    body.theme-is-light.bg-dark-mode .td-group span {
      background: rgba(255, 255, 255, 0.08) !important;
      color: #ffffff !important;
      border-color: rgba(255, 255, 255, 0.15) !important;
    }
    body.theme-is-light.bg-dark-mode .criteria-score-input,
    body.theme-is-light.bg-dark-mode .card-footer input,
    body.theme-is-light.bg-dark-mode .criteria-footer input {
      color: #ffffff !important;
      background: rgba(255, 255, 255, 0.1) !important;
      border-color: rgba(255, 255, 255, 0.22) !important;
    }
    body.theme-is-light.bg-dark-mode .student-action-btn {
      color: #e2e8f0 !important;
      background: rgba(255, 255, 255, 0.08) !important;
    }
    body.theme-is-light.bg-dark-mode #sync-group-bar {
      background: rgba(255, 255, 255, 0.04) !important;
      color: #cbd5e1 !important;
    }

    /* Contraste garantizado para el botón de guardado/sincronización */
    #btn-github {
      background: #0f172a !important;
      color: #ffffff !important;
    }
    #btn-github svg {
      stroke: #ffffff !important;
      fill: none !important;
    }
    #btn-github.success {
      background: #16a34a !important;
      color: #ffffff !important;
    }
    #btn-github.error {
      background: #dc2626 !important;
      color: #ffffff !important;
    }

    /* Reglas móviles para todos los estilos y fondos dinámicos */
    @media (max-width: 700px) {
      #header-row {
        gap: 10px !important;
        margin-bottom: 12px !important;
      }
      #title-block {
        width: 100% !important;
        min-width: 0 !important;
        flex-shrink: 1 !important;
        gap: 12px !important;
        margin-bottom: 2px !important;
      }
      #title-text {
        min-width: 0 !important;
        flex: 1 !important;
        overflow: hidden !important;
      }
      .page-title-small {
        white-space: normal !important;
        word-break: break-word !important;
        overflow-wrap: break-word !important;
        font-size: clamp(19px, 5.5vw, 24px) !important;
        line-height: 1.2 !important;
      }
      .page-title {
        white-space: normal !important;
        word-break: break-word !important;
        font-size: 12px !important;
      }
      .modal-overlay {
        align-items: flex-start !important;
        padding: 16px 10px calc(80px + env(safe-area-inset-bottom)) 10px !important;
        overflow-y: auto !important;
        -webkit-overflow-scrolling: touch !important;
      }
      .modal {
        width: 95vw !important;
        max-width: 95vw !important;
        max-height: calc(100dvh - 36px) !important;
        overflow-y: auto !important;
        margin: auto 0 !important;
        padding: 20px 16px !important;
        box-sizing: border-box !important;
      }
      #metrics-modal-overlay .modal {
        max-height: calc(100dvh - 36px) !important;
        margin: auto 0 !important;
        padding: 16px 14px !important;
        overflow-y: auto !important;
      }
      #metrics-modal-overlay .metrics-grid {
        gap: 8px !important;
        margin-bottom: 12px !important;
      }
      #metrics-modal-overlay .metric-card {
        padding: 8px 10px !important;
      }
      #metrics-modal-overlay .metric-card-val {
        font-size: 18px !important;
      }
      #floating-btns #btn-github { 
        background: #0f172a !important; 
        color: #ffffff !important;
      }
      #floating-btns #btn-github svg {
        stroke: #ffffff !important;
        fill: none !important;
      }
      #floating-btns #btn-github.success {
        background: #16a34a !important;
        color: #ffffff !important;
      }
      #floating-btns #btn-github.error {
        background: #dc2626 !important;
        color: #ffffff !important;
      }
    }
  `;

  // Comprobar contraste dinámico del botón según su propio fondo computado
  const ghBtn = document.getElementById('btn-github');
  if (ghBtn) {
    const btnBg = window.getComputedStyle(ghBtn).backgroundColor;
    const rgbMatch = btnBg ? btnBg.match(/\d+/g) : null;
    if (rgbMatch && rgbMatch.length >= 3) {
      const r = parseInt(rgbMatch[0]), g = parseInt(rgbMatch[1]), b = parseInt(rgbMatch[2]);
      const btnLum = 0.299 * r + 0.587 * g + 0.114 * b;
      const isLightBtn = btnLum > 135;
      ghBtn.style.color = isLightBtn ? '#0f172a' : '#ffffff';
      const svg = ghBtn.querySelector('svg');
      if (svg) svg.style.stroke = isLightBtn ? '#0f172a' : '#ffffff';
    }
  }
}


// ── UNIFIED HTML SERIALIZATION (CLEAN INJECTION BUGFIX) ────────────────────────
function cleanTransientCloneNodes(cloneRoot) {
  if (!cloneRoot || !cloneRoot.querySelector) return;
  ['#github-modal-overlay', '#restore-modal-overlay', '#metrics-modal-overlay',
   '#gsheet-modal-overlay', '#group-notes-modal-overlay', '#delete-criteria-modal-overlay',
   '#delete-eval-modal-overlay', '#config-modal-overlay', '#db-modal-overlay',
   '#presentation-timer-panel', '#app-confirm-modal-overlay'
  ].forEach(sel => {
    const el = cloneRoot.querySelector(sel);
    if (el) el.classList.remove('show');
  });
  const toastCont = cloneRoot.querySelector('#app-toast-container');
  if (toastCont) toastCont.innerHTML = '';
  const ghBtn = cloneRoot.querySelector('#btn-github');
  if (ghBtn) ghBtn.classList.remove('syncing', 'success', 'error', 'has-unsaved');
  const favPreview = cloneRoot.querySelector('#custom-favicon-preview-img');
  if (favPreview && (favPreview.getAttribute('src') || '').startsWith('data:')) {
    favPreview.setAttribute('src', '');
  }
  const undoToast = cloneRoot.querySelector('#grading-undo-toast');
  if (undoToast) undoToast.remove();
  const restoreToast = cloneRoot.querySelector('#restore-undo-toast');
  if (restoreToast) restoreToast.remove();
  const previewFonts = cloneRoot.querySelector('#gf-preview-bundle');
  if (previewFonts) previewFonts.remove();
}

function serializeCurrentHTML(targetDoc = document){
  // Asegurar persistencia de estilo y fondo en el estado guardado y limpiar residuos
  if (typeof pruneOrphanCourseData === 'function') pruneOrphanCourseData();
  if (state.faviconDataUrl && state.faviconUrl) delete state.faviconDataUrl;
  if (!state.activeFont) {
    const curFont = getActiveFont();
    if (curFont && curFont !== 'Inter' && curFont !== 'default') state.activeFont = curFont;
  }
  if (!state.activeTheme) {
    state.activeTheme = getActiveThemeKey();
  }
  if (!state.customBg) {
    const localBg = localStorage.getItem('egeorge_custom_bg');
    if (localBg) {
      try { state.customBg = JSON.parse(localBg); } catch(_) {}
    }
  }
  let docRoot = targetDoc.documentElement ? targetDoc.documentElement.cloneNode(true) : targetDoc;
  cleanTransientCloneNodes(docRoot);
  let src = docRoot.outerHTML || document.documentElement.outerHTML;
  
  // Limpiar cualquier inyección previa de __SAVED_STATE__ dentro de <head>
  const headEndIdx = src.indexOf('</head>');
  if(headEndIdx !== -1){
    const headPart = src.substring(0, headEndIdx);
    const restPart = src.substring(headEndIdx);
    const cleanHead = headPart.replace(/<script>\s*window\.__SAVED_STATE__\s*=[\s\S]*?<\/script>\s*/gi, '');
    const stateJSON = JSON.stringify(state);
    const injection = `<script>window.__SAVED_STATE__=${stateJSON};<\/script>\n`;
    src = cleanHead + injection + restPart;
  }
  
  // Asegurar que la declaración de state apunte a __SAVED_STATE__
  src = src.replace(
    /let state = \([\s\S]*?\);\n|let state = \{[\s\S]*?\};\n/,
    'let state = (window.__SAVED_STATE__ || {});\n'
  );
  
  if (!src.trim().startsWith('<!DOCTYPE') && !src.trim().startsWith('<!doctype')) {
    src = '<!DOCTYPE html>\n' + src;
  }
  
  return src;
}

// ── DATABASE ───────────────────────────────────────────────────────────────────
function openDBModal(initialTab = 'local'){
  const m=document.getElementById('db-modal-overlay');
  if(m) {
    switchBackupTab(initialTab);
    m.classList.add('show');
    if (typeof renderBackupSlotsUI === 'function') renderBackupSlotsUI();
  }
}
function closeDBModal(){
  const m=document.getElementById('db-modal-overlay');
  if(m) m.classList.remove('show');
}
function switchBackupTab(tab) {
  const isCloud = tab === 'cloud';
  const localPanel = document.getElementById('backup-tab-local');
  const cloudPanel = document.getElementById('backup-tab-cloud');
  const btnLocal = document.getElementById('backup-tab-btn-local');
  const btnCloud = document.getElementById('backup-tab-btn-cloud');
  if (localPanel) localPanel.style.display = isCloud ? 'none' : 'block';
  if (cloudPanel) cloudPanel.style.display = isCloud ? 'block' : 'none';
  if (btnLocal) btnLocal.classList.toggle('active', !isCloud);
  if (btnCloud) btnCloud.classList.toggle('active', isCloud);
  if (isCloud) {
    const savedWebhook = state.gsheetWebhookUrl || localStorage.getItem('gsheet_webhook_url') || '';
    const webhookInp = document.getElementById('gsheet-webhook-url');
    if (webhookInp && savedWebhook) webhookInp.value = savedWebhook;
    const savedSheet = state.gsheetSheetUrl || localStorage.getItem('gsheet_sheet_url') || '';
    const sheetInp = document.getElementById('gsheet-sheet-url');
    if (sheetInp && savedSheet) sheetInp.value = savedSheet;
    const autoToggle = document.getElementById('gsheet-autosync-toggle');
    if (autoToggle) autoToggle.checked = state.gsheetAutoSync !== false;
    updateGSheetAutoSyncUI();
  }
}

function dateTimeStamp(){
  const n=new Date();
  const pad=v=>String(v).padStart(2,'0');
  const months=['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic'];
  return `${pad(n.getDate())}-${months[n.getMonth()]}-${n.getFullYear()}_${pad(n.getHours())}-${pad(n.getMinutes())}`;
}

function exportDB(){
  const payload={ version:1, exportedAt:new Date().toISOString(), state };
  const json=JSON.stringify(payload, null, 2);
  const fname=`Evaluaciones_${dateTimeStamp()}.json`;
  const blob=new Blob([json],{type:'application/json;charset=utf-8'});
  const url=URL.createObjectURL(blob);
  const a=document.createElement('a'); a.href=url; a.download=fname;
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  setTimeout(()=>URL.revokeObjectURL(url),1000);
  closeDBModal();
}

function importDB(e){
  const file=e.target.files[0]; if(!file)return;
  const reader=new FileReader();
  reader.onload=async ev=>{
    try{
      const payload=JSON.parse(ev.target.result);
      const imported=payload.state||payload;
      if(!imported.courses||!imported.data) throw new Error('Formato inválido');
      if(!(await showConfirmModal(`¿Cargar "${file.name}"?\nEsto reemplazará todos los datos actuales.`, { title: 'Importar base de datos', confirmText: 'Cargar datos' }))) return;
      state.courses=imported.courses;
      state.data=imported.data;
      state.avatarDataUrl=imported.avatarDataUrl||null;
      state.activeCourse=null; state.activeGroup='all';
      state.criteriaGroup='1'; state.editMode=false; state.syncGroups=false;
      markUnsavedChanges();
      applyAvatar(); renderSidebar(); showNoCourse(); closeDBModal();
      showToast('Base de datos cargada correctamente.', 'success');
    } catch(err){ showToast('Error al importar: '+err.message, 'error', 5000); }
  };
  reader.readAsText(file);
  e.target.value='';
}

// ── GITHUB SYNC ───────────────────────────────────────────────────────────────
const GH_DEFAULTS = { repo:'egeostyle/notas', filepath:'index.html' };

// Funciones criptográficas para cifrar/descifrar el Token
async function getCipherKey(password) {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey("raw", enc.encode(password), {name: "PBKDF2"}, false, ["deriveKey"]);
  const salt = enc.encode("egeostyle-salt-2024");
  return await crypto.subtle.deriveKey(
    {name: "PBKDF2", salt: salt, iterations: 100000, hash: "SHA-256"},
    keyMaterial, {name: "AES-GCM", length: 256}, false, ["encrypt", "decrypt"]
  );
}

async function encryptToken(token, password) {
  const key = await getCipherKey(password);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt({name: "AES-GCM", iv: iv}, key, new TextEncoder().encode(token));
  const ivHex = Array.from(iv).map(b => b.toString(16).padStart(2, '0')).join('');
  const ctHex = Array.from(new Uint8Array(ciphertext)).map(b => b.toString(16).padStart(2, '0')).join('');
  return ivHex + ":" + ctHex;
}

async function decryptToken(encryptedString, password) {
  try {
    const [ivHex, ctHex] = encryptedString.split(':');
    const iv = new Uint8Array(ivHex.match(/.{1,2}/g).map(byte => parseInt(byte, 16)));
    const ct = new Uint8Array(ctHex.match(/.{1,2}/g).map(byte => parseInt(byte, 16)));
    const key = await getCipherKey(password);
    const decrypted = await crypto.subtle.decrypt({name: "AES-GCM", iv: iv}, key, ct);
    return new TextDecoder().decode(decrypted);
  } catch (e) { return null; }
}

function openGithubModal(){
  const saved = JSON.parse(localStorage.getItem('gh_config')||'{}');
  document.getElementById('gh-repo').value = saved.repo || GH_DEFAULTS.repo;
  document.getElementById('gh-filepath').value = saved.filepath || GH_DEFAULTS.filepath;
  document.getElementById('gh-password').value = '';
  
  if (state.encryptedGhToken) {
    document.getElementById('gh-token-container').style.display = 'none';
    document.getElementById('gh-token').value = 'ENCRYPTED'; 
  } else {
    document.getElementById('gh-token-container').style.display = 'block';
    document.getElementById('gh-token').value = '';
  }

  ghSetStatus('','');
  document.getElementById('github-modal-overlay').classList.add('show');
}

function closeGithubModal(){ document.getElementById('github-modal-overlay').classList.remove('show'); }

function ghForgetToken(){
  delete state.encryptedGhToken;
  localStorage.removeItem('gh_config');
  document.getElementById('gh-token-container').style.display = 'block';
  document.getElementById('gh-token').value = '';
  ghSetStatus('Token eliminado. Ingresa uno nuevo para guardar.', 'info');
}

function ghSetStatus(msg, type){
  const el=document.getElementById('gh-status');
  if(!msg){ el.style.display='none'; return; }
  el.style.display='block';
  el.style.background = type==='ok'?'#e6f4ea': type==='error'?'#fde8e8': '#f0f4ff';
  el.style.color      = type==='ok'?'#1a7a1a': type==='error'?'#c00'   : '#445';
  el.textContent=msg;
}

async function ghGetFileSHA(headers, user, repo, path){
  const r = await fetch(`https://api.github.com/repos/${user}/${repo}/contents/${path}`,{headers});
  if(r.status===404) return null;
  if(!r.ok) throw new Error(`Error al obtener SHA: ${r.status}`);
  const d = await r.json();
  return d.sha || null;
}

async function ghPutFile(headers, user, repo, path, base64Content, message, sha){
  for(const branch of ['main','master']){
    const body = { message, content: base64Content, branch };
    if(sha) body.sha = sha;
    const r = await fetch(`https://api.github.com/repos/${user}/${repo}/contents/${path}`,{
      method:'PUT', headers:{...headers,'Content-Type':'application/json'},
      body: JSON.stringify(body)
    });
    if(r.ok) return r;
    if(r.status===422 && branch==='main') continue;
    const e=await r.json();
    throw new Error(e.message||`HTTP ${r.status}`);
  }
}

// Codificador Base64 Seguro

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeUTF8ToBase64(str) {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i += 10000) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 10000));
  }
  return btoa(binary);
}

async function ghSync(){
  try {
    const repoFull = document.getElementById('gh-repo').value.trim();
    const filepath = document.getElementById('gh-filepath').value.trim();
    let token = document.getElementById('gh-token').value.trim();
    const password = document.getElementById('gh-password').value;

    if(!repoFull||!repoFull.includes('/')||!filepath){
      ghSetStatus('Completa el repositorio y archivo.','error'); return;
    }
    if(!password){
      ghSetStatus('Debes ingresar la contraseña de sincronización.','error'); return;
    }

    // 1. Limpieza inicial: Eliminamos cualquier carácter que no sea texto estándar ASCII
    token = token.replace(/[^\x20-\x7E]/g, '');

    if (state.encryptedGhToken && token === 'ENCRYPTED') {
      token = await decryptToken(state.encryptedGhToken, password);
      if(!token) { ghSetStatus('Contraseña incorrecta. No se pudo descifrar el token.', 'error'); return; }
      
      // 2. Limpieza post-descifrado por si se guardó sucio anteriormente
      token = token.replace(/[^\x20-\x7E]/g, '');
    } else {
      if(!token || token === 'ENCRYPTED') { ghSetStatus('Ingresa un token de GitHub válido.', 'error'); return; }
      state.encryptedGhToken = await encryptToken(token, password);
    }

    localStorage.setItem('gh_config', JSON.stringify({repo:repoFull, filepath}));

    const btn=document.getElementById('gh-sync-btn');
    btn.disabled=true;
    document.getElementById('btn-github').classList.add('syncing');
    ghSetStatus('Preparando archivo...','info');

    const headers = {
      'Authorization': `Bearer ${token}`,
      'Accept': 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28'
    };

    const stamp = dateTimeStamp();

    // CLONAMOS EL DOM PARA LIMPIARLO ANTES DE GUARDAR
    const docClone = document.documentElement.cloneNode(true);
    if (typeof cleanTransientCloneNodes === 'function') cleanTransientCloneNodes(docClone);
    
    const cloneModal = docClone.querySelector('#github-modal-overlay');
    if (cloneModal) cloneModal.classList.remove('show');
    const cloneRestoreModal = docClone.querySelector('#restore-modal-overlay');
    if (cloneRestoreModal) cloneRestoreModal.classList.remove('show');
    const cloneRestoreMsg = docClone.querySelector('#restore-modal-msg');
    if (cloneRestoreMsg) cloneRestoreMsg.innerHTML = '';
    const cloneStatus = docClone.querySelector('#gh-status');
    if (cloneStatus) { cloneStatus.style.display = 'none'; cloneStatus.textContent = ''; }
    const cloneBtn = docClone.querySelector('#gh-sync-btn');
    if (cloneBtn) cloneBtn.removeAttribute('disabled');
    const cloneGhBtn = docClone.querySelector('#btn-github');
    if (cloneGhBtn) cloneGhBtn.classList.remove('syncing', 'success', 'error');

    const cloneRecBanner = docClone.querySelector('#recovery-banner');
    if (cloneRecBanner) cloneRecBanner.style.display = 'none';
    const cloneMetricsModal = docClone.querySelector('#metrics-modal-overlay');
    if (cloneMetricsModal) cloneMetricsModal.classList.remove('show');
    const cloneCloudModal = docClone.querySelector('#backup-tab-cloud') || docClone.querySelector('#db-modal-overlay');
    if (cloneCloudModal) {
      const cloneGsStatus = cloneCloudModal.querySelector('#gsheet-status');
      if (cloneGsStatus) { cloneGsStatus.style.display = 'none'; cloneGsStatus.innerHTML = ''; }
      const cloneGsSyncBtn = cloneCloudModal.querySelector('#btn-gsheet-sync');
      if (cloneGsSyncBtn) { cloneGsSyncBtn.disabled = false; cloneGsSyncBtn.textContent = 'Sincronizar Todos los Cursos'; }
      const cloneGsTestBtn = cloneCloudModal.querySelector('#btn-gsheet-test');
      if (cloneGsTestBtn) { cloneGsTestBtn.disabled = false; cloneGsTestBtn.innerHTML = '<i class="fa-solid fa-magnifying-glass"></i> Probar'; }
      const cloneWebhookInp = cloneCloudModal.querySelector('#gsheet-webhook-url');
      if (cloneWebhookInp && state.gsheetWebhookUrl) {
        cloneWebhookInp.setAttribute('value', state.gsheetWebhookUrl);
      }
      const cloneSheetInp = cloneCloudModal.querySelector('#gsheet-sheet-url');
      if (cloneSheetInp && state.gsheetSheetUrl) {
        cloneSheetInp.setAttribute('value', state.gsheetSheetUrl);
      }
    }

    // SUBIDA OPTIMIZADA DE FOTO DE PERFIL A imgs/profile.jpg (Elimina base64 del HTML)
    const avatarData = state.avatarDataUrl || (state.avatarUrl && state.avatarUrl.startsWith('data:') ? state.avatarUrl : null);
    if (avatarData && avatarData.startsWith('data:')) {
      try {
        ghSetStatus('Subiendo foto de perfil a imgs/profile.jpg...', 'info');
        const [u, r] = repoFull.split('/');
        const profileSHA = await ghGetFileSHA(headers, u, r, 'imgs/profile.jpg');
        const base64Data = avatarData.split(',')[1];
        await ghPutFile(headers, u, r, 'imgs/profile.jpg', base64Data, `🖼️ Actualizar foto de perfil · ${stamp}`, profileSHA);
        state.avatarUrl = 'imgs/profile.jpg';
        state.avatarDataUrl = null;
        
        const circleImg = docClone.querySelector('#avatar-circle img');
        if (circleImg) circleImg.setAttribute('src', 'imgs/profile.jpg');
        const loginIcon = docClone.querySelector('.login-icon');
        if (loginIcon) {
          let lImg = loginIcon.querySelector('img');
          if (!lImg) {
            lImg = docClone.ownerDocument ? docClone.ownerDocument.createElement('img') : document.createElement('img');
            lImg.style.width = '100%'; lImg.style.height = '100%'; lImg.style.objectFit = 'cover'; lImg.style.borderRadius = '50%';
            loginIcon.appendChild(lImg);
          }
          lImg.setAttribute('src', 'imgs/profile.jpg');
          const lSvg = loginIcon.querySelector('svg');
          if (lSvg) lSvg.style.display = 'none';
        }
      } catch (imgErr) {
        console.warn('No se pudo subir imgs/profile.jpg a GitHub:', imgErr);
      }
    }

    // SUBIDA OPTIMIZADA DE FAVICON A imgs/favicon.* (Elimina base64 del HTML)
    const favData = state.faviconDataUrl || (state.faviconUrl && state.faviconUrl.startsWith('data:') ? state.faviconUrl : null);
    if (favData && favData.startsWith('data:')) {
      try {
        ghSetStatus('Subiendo favicon a imgs/...', 'info');
        const [u, r] = repoFull.split('/');
        let favExt = 'ico';
        if (favData.startsWith('data:image/png')) favExt = 'png';
        else if (favData.startsWith('data:image/jpeg') || favData.startsWith('data:image/jpg')) favExt = 'jpg';
        const favFilename = 'imgs/favicon.' + favExt;
        const favSHA = await ghGetFileSHA(headers, u, r, favFilename);
        const base64Fav = favData.split(',')[1];
        await ghPutFile(headers, u, r, favFilename, base64Fav, '🌐 Actualizar favicon · ' + stamp, favSHA);
        state.faviconUrl = favFilename;
        state.faviconDataUrl = null;
        localStorage.setItem('egeorge_favicon', favFilename);
        localStorage.removeItem('egeorge_favicon_data');

        const cloneFav = docClone.querySelector('#app-favicon');
        if (cloneFav) {
          cloneFav.setAttribute('href', favFilename);
        }
        const cloneFavPreview = docClone.querySelector('#custom-favicon-preview-img');
        if (cloneFavPreview) {
          cloneFavPreview.setAttribute('src', favFilename);
        }
      } catch (favErr) {
        console.warn('No se pudo subir favicon a GitHub:', favErr);
      }
    } else if (state.faviconUrl) {
      const cloneFav = docClone.querySelector('#app-favicon');
      if (cloneFav) {
        cloneFav.setAttribute('href', state.faviconUrl);
      }
    }

    // SUBIDA OPTIMIZADA DE FONDO PERSONALIZADO A imgs/bg.jpg (Elimina base64 del HTML)
    if (state.customBg && state.customBg.type === 'image' && state.customBg.value && state.customBg.value.startsWith('data:')) {
      try {
        ghSetStatus('Subiendo imagen de fondo a imgs/bg.jpg...', 'info');
        const [u, r] = repoFull.split('/');
        const bgSHA = await ghGetFileSHA(headers, u, r, 'imgs/bg.jpg');
        const base64Bg = state.customBg.value.split(',')[1];
        await ghPutFile(headers, u, r, 'imgs/bg.jpg', base64Bg, `🖼️ Actualizar imagen de fondo · ${stamp}`, bgSHA);
        state.customBg.value = 'imgs/bg.jpg';
        localStorage.setItem('egeorge_custom_bg', JSON.stringify(state.customBg));
      } catch (bgErr) {
        console.warn('No se pudo subir imgs/bg.jpg a GitHub:', bgErr);
      }
    }

    // Asegurar que el tema activo y fondo queden inyectados en docClone
    // Asegurar que la fuente activa quede inyectada en docClone
    if (state.activeFont) {
      const fontSlug = state.activeFont.replace(/\s+/g, '+');
      const fontLinkId = 'gf-link-' + state.activeFont.toLowerCase().replace(/[^a-z0-9]/g, '-');
      let linkEl = docClone.querySelector('#' + fontLinkId);
      if (!linkEl) {
        linkEl = docClone.ownerDocument ? docClone.ownerDocument.createElement('link') : document.createElement('link');
        linkEl.id = fontLinkId;
        linkEl.rel = 'stylesheet';
        linkEl.href = 'https://fonts.googleapis.com/css2?family=' + fontSlug + ':wght@400;500;600;700;800;900&display=swap';
        const docHead = docClone.querySelector('head');
        if (docHead) docHead.appendChild(linkEl);
      }
      let fontStyle = docClone.querySelector('#custom-font-style');
      if (!fontStyle) {
        fontStyle = docClone.ownerDocument ? docClone.ownerDocument.createElement('style') : document.createElement('style');
        fontStyle.id = 'custom-font-style';
        const docHead = docClone.querySelector('head');
        if (docHead) docHead.appendChild(fontStyle);
      }
      fontStyle.textContent = `
        body, button, input, select, textarea, .modal, .card, #sidebar, #floating-btns, .td-name, .td-criteria-name, .page-title, .page-title-small {
          font-family: '${state.activeFont}', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif !important;
        }
      `;
    }

    if (state.activeTheme && THEME_STYLES[state.activeTheme]) {
      let dynStyle = docClone.querySelector('#dynamic-theme-style');
      if (!dynStyle) {
        dynStyle = docClone.ownerDocument ? docClone.ownerDocument.createElement('style') : document.createElement('style');
        dynStyle.id = 'dynamic-theme-style';
        const docHead = docClone.querySelector('head');
        if (docHead) docHead.appendChild(dynStyle);
      }
      if (dynStyle) dynStyle.textContent = THEME_STYLES[state.activeTheme];
    }
    
    if (state.customAccent) {
      let accStyle = docClone.querySelector('#custom-accent-style');
      if (!accStyle) {
        accStyle = docClone.ownerDocument ? docClone.ownerDocument.createElement('style') : document.createElement('style');
        accStyle.id = 'custom-accent-style';
        const docHead = docClone.querySelector('head');
        if (docHead) docHead.appendChild(accStyle);
      }
      const curAcc = document.getElementById('custom-accent-style');
      if (accStyle && curAcc) accStyle.textContent = curAcc.textContent;
    }

    if (state.customBg && state.customBg.value) {
      let bgStyle = docClone.querySelector('#custom-bg-style');
      if (!bgStyle) {
        bgStyle = docClone.ownerDocument ? docClone.ownerDocument.createElement('style') : document.createElement('style');
        bgStyle.id = 'custom-bg-style';
        const docHead = docClone.querySelector('head');
        if (docHead) docHead.appendChild(bgStyle);
      }
      if (bgStyle) {
        if (state.customBg.type === 'image') {
          bgStyle.textContent = 'body { background: url("' + state.customBg.value + '") center center / cover no-repeat fixed !important; }';
        } else {
          bgStyle.textContent = 'body { background: ' + state.customBg.value + ' !important; background-attachment: fixed !important; }';
        }
      }
    }

    state.lastSaved = Date.now();
    let htmlContent = serializeCurrentHTML(docClone);

    const jsonContent = JSON.stringify({ version:1, exportedAt:new Date().toISOString(), state }, null, 2);
    const historialPath = `historial/Evaluaciones_${stamp}.json`;

    ghSetStatus('Conectando con GitHub...','info');
    const [user, repo] = repoFull.split('/');
    // Fondos generados por CSS puro apilado (0 KB)

    const mainSHA = await ghGetFileSHA(headers, user, repo, filepath);

    ghSetStatus('Subiendo archivo principal...','info');
    await ghPutFile(headers, user, repo, filepath, safeUTF8ToBase64(htmlContent), `📋 Sync dashboard ${stamp}`, mainSHA);

    ghSetStatus('Guardando respaldo en historial/...','info');
    await ghPutFile(headers, user, repo, historialPath, safeUTF8ToBase64(jsonContent), `📦 Historial ${stamp}`, null);

    ghSetStatus('✓ Sincronizado','ok');
    hasUnsavedChanges = false;
    if (typeof updateUnsavedIndicator === 'function') updateUnsavedIndicator(false);
    state.lastModified = Date.now();
    saveLocalSnapshot();
    const banner = document.getElementById('recovery-banner');
    if (banner) banner.style.display = 'none';

    document.getElementById('btn-github').classList.remove('syncing');
    document.getElementById('btn-github').classList.add('success');
    setTimeout(()=>document.getElementById('btn-github').classList.remove('success'),3000);
    btn.disabled=false;
  } catch(err) {
    console.error(err);
    ghSetStatus(`Error: ${err.message}`,'error');
    document.getElementById('btn-github').classList.remove('syncing');
    document.getElementById('btn-github').classList.add('error');
    setTimeout(()=>document.getElementById('btn-github').classList.remove('error'),3000);
    document.getElementById('gh-sync-btn').disabled=false;
  }
}

// ── METRICS & STATISTICS ──────────────────────────────────────────────────────
function openMetricsModal() {
  if (!state.activeCourse) {
    showToast('Selecciona un curso primero.', 'warning');
    return;
  }
  renderMetricsData();
  document.getElementById('metrics-modal-overlay')?.classList.add('show');
}

function closeMetricsModal() {
  document.getElementById('metrics-modal-overlay')?.classList.remove('show');
}

function renderMetricsData() {
  if (!state.activeCourse) return;
  const d = ensureData(state.activeCourse.subId);
  const ev = currentEval();
  const subtitle = document.getElementById('metrics-eval-subtitle');
  if (subtitle) {
    subtitle.textContent = `${state.activeCourse.parentName} - ${state.activeCourse.subName} · Evaluación: ${ev ? ev.name : '—'}`;
  }

  const realStudents = d.students.filter(s => !s._sep);
  const total = realStudents.length;

  let sum = 0;
  let countWithGrade = 0;
  let passed = 0;
  let failed = 0;
  let c16_20 = 0;
  let c13_15 = 0;
  let c11_12 = 0;
  let c0_10 = 0;

  realStudents.forEach(s => {
    const note = ev ? getStudentNote(s, ev, d) : null;
    if (note !== null && !isNaN(note)) {
      countWithGrade++;
      sum += note;
      if (note >= 13) passed++;
      else failed++;

      if (note >= 16) c16_20++;
      else if (note >= 13) c13_15++;
      else if (note >= 11) c11_12++;
      else c0_10++;
    }
  });

  const avg = countWithGrade > 0 ? (sum / countWithGrade) : 0;
  const pctPassed = countWithGrade > 0 ? Math.round((passed / countWithGrade) * 100) : 0;
  const pctFailed = countWithGrade > 0 ? Math.round((failed / countWithGrade) * 100) : 0;

  const totalEl = document.getElementById('metric-total-students');
  if (totalEl) totalEl.textContent = `${countWithGrade} / ${total}`;
  const avgEl = document.getElementById('metric-class-avg');
  if (avgEl) avgEl.textContent = countWithGrade > 0 ? (Math.round(avg * 10) / 10).toFixed(1) : '—';
  const passEl = document.getElementById('metric-passed');
  if (passEl) passEl.textContent = `${passed} (${pctPassed}%)`;
  const failEl = document.getElementById('metric-failed');
  if (failEl) failEl.textContent = `${failed} (${pctFailed}%)`;

  const p16 = countWithGrade > 0 ? Math.round((c16_20 / countWithGrade) * 100) : 0;
  const p13 = countWithGrade > 0 ? Math.round((c13_15 / countWithGrade) * 100) : 0;
  const p11 = countWithGrade > 0 ? Math.round((c11_12 / countWithGrade) * 100) : 0;
  const p0 = countWithGrade > 0 ? Math.round((c0_10 / countWithGrade) * 100) : 0;

  const b16 = document.getElementById('bar-16-20'); if (b16) b16.style.width = p16 + '%';
  const cnt16 = document.getElementById('count-16-20'); if (cnt16) cnt16.textContent = `${c16_20} (${p16}%)`;

  const b13 = document.getElementById('bar-13-15'); if (b13) b13.style.width = p13 + '%';
  const cnt13 = document.getElementById('count-13-15'); if (cnt13) cnt13.textContent = `${c13_15} (${p13}%)`;

  const b11 = document.getElementById('bar-11-12'); if (b11) b11.style.width = p11 + '%';
  const cnt11 = document.getElementById('count-11-12'); if (cnt11) cnt11.textContent = `${c11_12} (${p11}%)`;

  const b0 = document.getElementById('bar-0-10'); if (b0) b0.style.width = p0 + '%';
  const cnt0 = document.getElementById('count-0-10'); if (cnt0) cnt0.textContent = `${c0_10} (${p0}%)`;

  const grpSummary = document.getElementById('metrics-group-summary');
  if (grpSummary) {
    const groups = getGroups(state.activeCourse.subId);
    let html = '<div style="font-weight:700;margin-bottom:6px;color:inherit;opacity:0.9;">Promedio por Grupos:</div><div style="display:flex;flex-wrap:wrap;gap:6px;">';
    groups.forEach(g => {
      const gStudents = realStudents.filter(s => String(getStudentGroup(s)) === String(g));
      const gNotes = gStudents.map(s => ev ? getStudentNote(s, ev, d) : null).filter(n => n !== null);
      const gAvg = gNotes.length ? (gNotes.reduce((a, b) => a + b, 0) / gNotes.length).toFixed(1) : '—';
      const col = gAvg !== '—' ? (Number(gAvg) >= 13 ? '#16a34a' : '#dc2626') : '#888';
      html += `<div style="background:rgba(128,128,128,0.12);border:1px solid rgba(128,128,128,0.2);padding:4px 8px;border-radius:6px;font-size:11px;color:inherit;">G${g}: <b style="color:${col}">${gAvg}</b> <span style="opacity:0.65">(${gStudents.length} alum.)</span></div>`;
    });
    html += '</div>';
    grpSummary.innerHTML = html;
  }
}

// ── GOOGLE SHEETS SYNC ────────────────────────────────────────────────────────
let gsheetAutoSyncTimer = null;
let lastGSheetSyncTime = null;

function openGSheetModal() {
  const statusDiv = document.getElementById('gsheet-status');
  if (statusDiv) { statusDiv.style.display = 'none'; statusDiv.innerHTML = ''; }
  openDBModal('cloud');
}

function closeGSheetModal() {
  closeDBModal();
}

function toggleGSheetCodeHelp() {
  const el = document.getElementById('gsheet-code-help');
  if (el) el.style.display = el.style.display === 'none' ? 'block' : 'none';
}

function copyGSheetScriptCode() {
  const codeArea = document.getElementById('gsheet-script-textarea');
  if (!codeArea) return;
  const btn = document.getElementById('btn-copy-gsheet-code');
  const doFeedback = () => {
    if (btn) {
      const orig = btn.textContent;
      btn.textContent = '✓ ¡Copiado!';
      setTimeout(() => { btn.textContent = orig; }, 2000);
    }
  };
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(codeArea.value).then(doFeedback).catch(() => {
      codeArea.select();
      document.execCommand('copy');
      doFeedback();
    });
  } else {
    codeArea.select();
    document.execCommand('copy');
    doFeedback();
  }
}

function onGSheetWebhookChange(val) {
  const clean = (val || '').trim();
  state.gsheetWebhookUrl = clean;
  localStorage.setItem('gsheet_webhook_url', clean);
  markUnsavedChanges();
}

function onGSheetUrlChange(val) {
  const clean = (val || '').trim();
  state.gsheetSheetUrl = clean;
  localStorage.setItem('gsheet_sheet_url', clean);
  markUnsavedChanges();
}

function openGSheetSpreadsheet() {
  const urlInp = document.getElementById('gsheet-sheet-url');
  let url = (urlInp?.value || state.gsheetSheetUrl || localStorage.getItem('gsheet_sheet_url') || '').trim();
  if (!url) {
    const statusDiv = document.getElementById('gsheet-status');
    if (statusDiv) {
      statusDiv.style.display = 'block';
      statusDiv.style.background = '#fffbeb';
      statusDiv.style.color = '#92400e';
      statusDiv.innerHTML = '⚠️ Pega primero el enlace de tu Hoja de Google Sheets en el campo superior.';
    }
    urlInp?.focus();
    return;
  }
  if (!url.startsWith('http://') && !url.startsWith('https://')) {
    url = 'https://' + url;
  }
  window.open(url, '_blank');
}

function toggleGSheetAutoSync(enabled) {
  state.gsheetAutoSync = Boolean(enabled);
  markUnsavedChanges();
  updateGSheetAutoSyncUI();
}

function updateGSheetAutoSyncUI() {
  const label = document.getElementById('gsheet-autosync-status');
  if (!label) return;
  const isEnabled = state.gsheetAutoSync !== false;
  if (!isEnabled) {
    label.textContent = '⏸ En pausa';
    label.style.color = '#94a3b8';
  } else if (lastGSheetSyncTime) {
    label.textContent = `✓ Auto-guardado: ${new Date(lastGSheetSyncTime).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}`;
    label.style.color = '#16a34a';
  } else {
    label.textContent = '⏱ Activo (cada 3 min)';
    label.style.color = '#2563eb';
  }
}

function setupGSheetAutoSync() {
  if (gsheetAutoSyncTimer) clearInterval(gsheetAutoSyncTimer);

  // Intervalo de 3 minutos
  gsheetAutoSyncTimer = setInterval(async () => {
    const url = (state.gsheetWebhookUrl || localStorage.getItem('gsheet_webhook_url') || '').trim();
    const autoSyncEnabled = state.gsheetAutoSync !== false;

    if (!url || !url.startsWith('https://script.google.com/') || !autoSyncEnabled) {
      return;
    }

    // Auto-sincronizar cada 3 min ÚNICAMENTE si el usuario realizó cambios en la sesión actual
    // Y validar que existan alumnos en el estado local para evitar sobreescritura destructiva
    if (hasUnsavedChanges) {
      const studentCount = countAllStudents(state);
      if (studentCount > 0) {
        console.log('[Auto-sync Google Sheets] Guardando automáticamente cambios pendientes (3 min)...');
        await syncWithGoogleSheets(true);
      } else {
        console.warn('[Auto-sync Google Sheets] Omitido: El estado local no contiene alumnos.');
      }
    }
  }, 3 * 60 * 1000);
}

async function testGSheetConnection() {
  const urlInp = document.getElementById('gsheet-webhook-url');
  const url = (urlInp?.value || state.gsheetWebhookUrl || localStorage.getItem('gsheet_webhook_url') || '').trim();
  const statusDiv = document.getElementById('gsheet-status');
  const testBtn = document.getElementById('btn-gsheet-test');

  if (!url || !url.startsWith('https://script.google.com/macros/s/')) {
    if (statusDiv) {
      statusDiv.style.display = 'block';
      statusDiv.style.background = '#fef2f2';
      statusDiv.style.color = '#991b1b';
      statusDiv.innerHTML = '⚠️ Ingresa una URL válida de Google Apps Script Webhook (debe terminar en <code>/exec</code>).';
    }
    return;
  }

  onGSheetWebhookChange(url);

  if (testBtn) { testBtn.disabled = true; testBtn.textContent = 'Probando...'; }
  if (statusDiv) {
    statusDiv.style.display = 'block';
    statusDiv.style.background = '#eff6ff';
    statusDiv.style.color = '#1e40af';
    statusDiv.textContent = 'Probando comunicación con tu script en Google...';
  }

  try {
    const res = await fetch(url, { method: 'GET', redirect: 'follow' });
    const text = await res.text();
    let data = null;
    try { data = JSON.parse(text); } catch (e) {}

    if (data && data.status === 'ok') {
      const isV2 = data.version === 2 || ('courses' in data) || (Array.isArray(data.features) && data.features.includes('backup'));
      if (isV2) {
        statusDiv.style.background = '#f0fdf4';
        statusDiv.style.color = '#166534';
        statusDiv.innerHTML = `✅ <b>¡Conexión exitosa y actualizada (V2)!</b><br>Hoja vinculada: <b>${data.spreadsheetName || 'Detectada'}</b>.<br><span style="font-size:11.5px;color:#166534">✓ Restauración bidireccional y copias automáticas activadas.</span>`;
      } else {
        statusDiv.style.background = '#fffbeb';
        statusDiv.style.color = '#92400e';
        statusDiv.innerHTML = `⚠️ <b>Conectado a: ${data.spreadsheetName || 'Hoja'} (Versión 1 Antigua)</b><br>El Webhook responde, pero Google Drive aún ejecuta la versión antigua del script.<br><span style="font-size:11.5px;color:#b45309">Para activar la <b>restauración de cursos</b> y el <b>respaldo de rúbricas</b>:<br>En Google Apps Script ve a: <b>Implementar &gt; Administrar implementaciones &gt; Editar (lápiz) &gt; Versión: Nueva versión &gt; Implementar</b>.</span>`;
      }
      state.gsheetWebhookUrl = url;
      localStorage.setItem('gsheet_webhook_url', url);
    } else if (text && text.includes('doGet')) {
      statusDiv.style.background = '#f0fdf4';
      statusDiv.style.color = '#166534';
      statusDiv.innerHTML = `✅ <b>¡Webhook activo y conectado!</b><br>Tu URL está lista para recibir calificaciones.<br><span style="font-size:11.5px;color:#1e40af">Nota: Para actualizar el script a la versión completa con diagnóstico, ve a Apps Script: <i>Implementar &gt; Administrar implementaciones &gt; Editar (icono lápiz) &gt; Versión: Nueva versión &gt; Implementar</i>.</span>`;
      state.gsheetWebhookUrl = url;
      localStorage.setItem('gsheet_webhook_url', url);
    } else if (data && data.status === 'error') {
      statusDiv.style.background = '#fffbeb';
      statusDiv.style.color = '#92400e';
      statusDiv.innerHTML = `⚠️ <b>Aviso de Google Script:</b> ${data.message || 'Error desconocido'}.`;
    } else {
      statusDiv.style.background = '#fef2f2';
      statusDiv.style.color = '#991b1b';
      statusDiv.innerHTML = `⚠️ <b>No se pudo verificar la respuesta.</b><br>Asegúrate de haber configurado el acceso como <b>"Cualquier persona"</b> y haber otorgado permisos con <code>test</code>.`;
    }
  } catch (err) {
    statusDiv.style.background = '#fef2f2';
    statusDiv.style.color = '#991b1b';
    statusDiv.innerHTML = `⚠️ <b>Error de conexión:</b> ${err.message}.`;
  } finally {
    if (testBtn) { testBtn.disabled = false; testBtn.innerHTML = '<i class="fa-solid fa-magnifying-glass"></i> Probar'; }
  }
}

async function syncWithGoogleSheets(isSilent = false) {
  const urlInp = document.getElementById('gsheet-webhook-url');
  const url = (urlInp?.value || state.gsheetWebhookUrl || localStorage.getItem('gsheet_webhook_url') || '').trim();
  const statusDiv = document.getElementById('gsheet-status');
  const syncBtn = document.getElementById('btn-gsheet-sync');

  if (!url || !url.startsWith('https://script.google.com/')) {
    if (!isSilent && statusDiv) {
      statusDiv.style.display = 'block';
      statusDiv.style.background = '#fef2f2';
      statusDiv.style.color = '#991b1b';
      statusDiv.innerHTML = 'Ingresa una URL válida de Google Apps Script Webhook (debe terminar en <code>/exec</code>).';
    }
    return;
  }

  // FRENO DE EMERGENCIA / CIRCUIT BREAKER ANTI-BORRADO:
  const totalAllStudents = countAllStudents(state);
  if (totalAllStudents === 0) {
    if (isSilent) {
      console.warn('[Sync Sheets] Abortado: No hay alumnos registrados en el sistema.');
      return;
    } else {
      if (statusDiv) {
        statusDiv.style.display = 'block';
        statusDiv.style.background = '#fef2f2';
        statusDiv.style.color = '#991b1b';
        statusDiv.innerHTML = '⚠️ <b>Operación cancelada:</b> No hay alumnos registrados. Se bloqueó la sincronización para evitar borrar tus datos en Google Sheets.';
      }
      showToast('Operación cancelada:\nNo se puede sincronizar con Google Sheets porque tu estado actual no tiene alumnos.\nEsto evita borrar accidentalmente tus calificaciones en Google Drive.', 'warning', 6000);
      return;
    }
  }

  // Guardar permanentemente en state y localStorage
  state.gsheetWebhookUrl = url;
  localStorage.setItem('gsheet_webhook_url', url);

  const sheetUrlInp = document.getElementById('gsheet-sheet-url');
  if (sheetUrlInp && sheetUrlInp.value) {
    state.gsheetSheetUrl = sheetUrlInp.value.trim();
    localStorage.setItem('gsheet_sheet_url', state.gsheetSheetUrl);
  }

  if (!isSilent && syncBtn) { syncBtn.disabled = true; syncBtn.textContent = 'Sincronizando...'; }
  if (!isSilent && statusDiv) {
    statusDiv.style.display = 'block';
    statusDiv.style.background = '#eff6ff';
    statusDiv.style.color = '#1e40af';
    statusDiv.textContent = 'Sincronizando todos los cursos con Google Sheets...';
  }

  try {
    const coursesToSync = [];

    (state.courses || []).forEach(g => {
      if (g.sub && g.sub.length > 0) {
        g.sub.forEach(s => {
          const d = ensureData(s.id);
          const realStudents = (d.students || []).filter(st => !st._sep);
          const courseFullName = `${g.name} - ${s.name}`;
          const ev = d.evals && d.evals.length > 0 ? d.evals[d.activeEvalIdx || 0] : null;
          const evalsList = (d.evals || []).map(e => e.name);

          coursesToSync.push({
            courseName: courseFullName,
            evalName: ev ? ev.name : 'T1',
            exportedAt: new Date().toISOString(),
            evals: evalsList,
            criteria: (ev && ev.criteria) ? ev.criteria : [],
            groupScores: (ev && ev.groupScores) ? ev.groupScores : {},
            allEvalsData: (d.evals || []).map(evalItem => ({
              id: evalItem.id,
              name: evalItem.name,
              pct: evalItem.pct || 0,
              criteria: evalItem.criteria || [],
              groupScores: evalItem.groupScores || {}
            })),
            students: realStudents.map(st => {
              const evalNotes = {};
              (d.evals || []).forEach(e => {
                const n = getStudentNote(st, e, d);
                evalNotes[e.name] = n !== null ? n : '—';
              });
              const effGrp = (ev && !d.syncGroups && st.evalGroups && st.evalGroups[ev.id] !== undefined ? st.evalGroups[ev.id] : st.group);
              const cleanGrp = (effGrp === 'Sin grupo' || effGrp === '—' || effGrp === '-' || !effGrp) ? '' : String(effGrp);
              return {
                id: st.id,
                name: st.name,
                group: cleanGrp,
                note: getStudentNote(st, ev, d) !== null ? getStudentNote(st, ev, d) : '—',
                evalNotes: evalNotes,
                evalGroups: st.evalGroups || {}
              };
            })
          });
        });
      }
    });

    if (coursesToSync.length === 0) {
      throw new Error('No se encontraron cursos configurados para sincronizar.');
    }

    // 1. Enviar Respaldo Maestro JSON (Full State) a Google Drive y a la hoja interna _FULL_STATE_BACKUP_
    if (!isSilent && statusDiv) {
      statusDiv.textContent = 'Guardando copia maestra completa (JSON) en Google Drive...';
    }
    const cleanMasterState = {
      courses: state.courses,
      data: state.data,
      calcConfig: state.calcConfig,
      savedAt: new Date().toISOString(),
      version: 2
    };
    await fetch(url, {
      method: 'POST',
      mode: 'no-cors',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: 'saveFullState',
        stateJson: JSON.stringify(cleanMasterState),
        timestamp: Date.now()
      })
    });

    let totalStudents = 0;
    for (let i = 0; i < coursesToSync.length; i++) {
      const item = coursesToSync[i];
      totalStudents += (item.students || []).length;
      if (!isSilent && statusDiv) {
        statusDiv.textContent = `Sincronizando curso ${i + 1} de ${coursesToSync.length}: "${item.courseName}"...`;
      }
      await fetch(url, {
        method: 'POST',
        mode: 'no-cors',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(item)
      });
    }

    lastGSheetSyncTime = Date.now();
    state.lastSaved = Date.now();
    state.lastModified = Date.now();
    hasUnsavedChanges = false;
    saveLocalSnapshot();
    updateGSheetAutoSyncUI();

    const gsheetToolbarBtn = document.querySelector('.btn-gsheet');
    if (gsheetToolbarBtn) {
      gsheetToolbarBtn.title = `Google Sheets (Sincronizado: ${new Date().toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'})})`;
    }

    if (statusDiv) {
      statusDiv.style.display = 'block';
      statusDiv.style.background = '#f0fdf4';
      statusDiv.style.color = '#166534';
      statusDiv.innerHTML = `✓ <b>¡Sincronización completa exitosa!</b> (${new Date().toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'})})<br><span style="font-size:11px;color:#166534">Versión histórica guardada en Drive (carpeta <code>Backups Notas</code>, rotación máx. 50) y ${coursesToSync.length} pestañas actualizadas (${totalStudents} alumnos).</span>`;
    }
  } catch (err) {
    console.error('Error sincronizando con Google Sheets:', err);
    if (!isSilent && statusDiv) {
      statusDiv.style.display = 'block';
      statusDiv.style.background = '#fef2f2';
      statusDiv.style.color = '#991b1b';
      statusDiv.innerHTML = 'Error al sincronizar con Google Sheets: ' + err.message;
    }
  } finally {
    if (!isSilent && syncBtn) { syncBtn.disabled = false; syncBtn.textContent = 'Sincronizar Todos los Cursos'; }
  }
}

async function restoreFromGoogleSheets() {
  const urlInp = document.getElementById('gsheet-webhook-url');
  const url = (urlInp?.value || state.gsheetWebhookUrl || localStorage.getItem('gsheet_webhook_url') || '').trim();
  const statusDiv = document.getElementById('gsheet-status');
  const restoreBtn = document.getElementById('btn-gsheet-restore');

  if (!url || !url.startsWith('https://script.google.com/')) {
    showToast('Ingresa una URL válida de Google Apps Script Webhook primero.', 'warning');
    return;
  }

  if (restoreBtn) { restoreBtn.disabled = true; restoreBtn.textContent = 'Consultando...'; }
  if (statusDiv) {
    statusDiv.style.display = 'block';
    statusDiv.style.background = '#eff6ff';
    statusDiv.style.color = '#1e40af';
    statusDiv.textContent = 'Descargando información de tus cursos desde Google Drive...';
  }

  try {
    const fetchUrl = url + (url.includes('?') ? '&' : '?') + 'action=exportAll';
    const res = await fetch(fetchUrl, { method: 'GET', redirect: 'follow' });
    const text = await res.text();
    let data = null;
    try { data = JSON.parse(text); } catch (e) {
      throw new Error('Respuesta inválida del script de Google. Verifica que la implementación sea pública ("Cualquier persona").');
    }

    if (!data || data.status !== 'ok') {
      throw new Error((data && data.message) ? data.message : 'Error al conectar con Google Sheets.');
    }

    // A) PRIORIDAD MÁXIMA: Si existe la Copia Maestra Completa (JSON)
    if (data.hasFullBackup && data.fullState && Array.isArray(data.fullState.courses)) {
      const fs = data.fullState;
      let totalStudentsFound = 0;
      if (fs.data) {
        Object.values(fs.data).forEach(d => {
          if (d && Array.isArray(d.students)) totalStudentsFound += d.students.filter(s => !s._sep).length;
        });
      }

      const driveInfo = (data.driveBackupCount !== undefined && data.driveBackupCount > 0)
        ? `\nHistorial en Drive: ${data.driveBackupCount} versión(es) guardadas (máx. 50)`
        : '';
      const confirmMsg = `Se encontró una Copia Maestra Completa (JSON) en Google Drive ("${data.spreadsheetName || 'Tu Hoja'}").\n\nCursos: ${fs.courses.length}\nAlumnos: ${totalStudentsFound}\nFecha de respaldo: ${fs.savedAt ? new Date(fs.savedAt).toLocaleString() : 'Reciente'}${driveInfo}\n\n¿Deseas restaurar esta copia completa con el orden original exacto y todas las rúbricas?\n(Se creará una copia de seguridad local previa).`;
      if (!(await showConfirmModal(confirmMsg, { title: 'Restaurar copia maestra (Drive)', confirmText: 'Restaurar' }))) {
        if (statusDiv) statusDiv.style.display = 'none';
        return;
      }

      savePreRestoreBackup('Copia previa a Restauración Maestra');
      state.courses = JSON.parse(JSON.stringify(fs.courses || []));
      state.data = JSON.parse(JSON.stringify(fs.data || {}));
      if (fs.calcConfig && Array.isArray(fs.calcConfig)) {
        state.calcConfig = JSON.parse(JSON.stringify(fs.calcConfig));
      }

      sanitizeStudentGroups();
      hasUnsavedChanges = true;
      saveLocalSnapshot();
      renderSidebar();
      if (state.courses.length && state.courses[0].sub && state.courses[0].sub.length) {
        selectCourse(0, 0);
      }
      renderCourseView();

      if (statusDiv) {
        statusDiv.style.display = 'block';
        statusDiv.style.background = '#f0fdf4';
        statusDiv.style.color = '#166534';
        statusDiv.innerHTML = `✅ <b>¡Restauración Maestra Exitosa!</b> Se recuperaron ${state.courses.length} cursos y ${totalStudentsFound} alumnos en su orden original exacto desde Google Drive.`;
      }
      showUndoToast(`✓ Restauración Maestra exitosa (${state.courses.length} cursos, ${totalStudentsFound} alumnos).`);
      return;
    }

    // B) FALLBACK: Si es una hoja antigua sin copia maestra JSON
    if (!('courses' in data)) {
      throw new Error('Tu script en Google Drive aún está ejecutando la Versión 1 (antigua).\n\nPara activar la función de Restaurar:\n1. Ve a tu Google Sheet > Extensiones > Apps Script\n2. Haz clic en "Implementar" > "Administrar implementaciones"\n3. Haz clic en el icono del lápiz (Editar)\n4. En el campo "Versión", selecciona "Nueva versión"\n5. Haz clic en "Implementar"\n\n(Si en su lugar creaste una "Nueva implementación", copia la nueva URL generada y pégala en la casilla del Webhook).');
    }

    if (!Array.isArray(data.courses) || data.courses.length === 0) {
      throw new Error(`Conexión exitosa con "${data.spreadsheetName || 'tu Hoja'}", pero no se encontraron pestañas de cursos con alumnos o calificaciones para restaurar.`);
    }

    let totalStudentsFound = 0;
    data.courses.forEach(c => totalStudentsFound += (c.students || []).length);

    const confirmMsg = `Se encontraron ${data.courses.length} cursos y ${totalStudentsFound} alumnos en Google Sheets ("${data.spreadsheetName || 'Tu Hoja'}").\n\n¿Deseas restaurar estos datos en tu dashboard local?\n(Se creará una copia de seguridad local previa).`;
    if (!(await showConfirmModal(confirmMsg, { title: 'Restaurar desde Google Sheets', confirmText: 'Restaurar' }))) {
      if (statusDiv) statusDiv.style.display = 'none';
      return;
    }

    // 1. Respaldar estado previo en una ranura de seguridad independiente (con opción de Deshacer)
    savePreRestoreBackup('Copia previa a Restauración');

    // 2. Reconstruir estado local
    data.courses.forEach(c => {
      let gName = c.courseName;
      let sName = "General";
      if (c.courseName.includes(" - ")) {
        const parts = c.courseName.split(" - ");
        gName = parts[0].trim();
        sName = parts.slice(1).join(" - ").trim();
      }

      let group = (state.courses || []).find(g => g.name.trim().toLowerCase() === gName.toLowerCase());
      if (!group) {
        group = { id: 'g_' + Date.now() + Math.floor(Math.random()*1000), name: gName, expanded: true, sub: [] };
        state.courses.push(group);
      }

      let sub = (group.sub || []).find(s => s.name.trim().toLowerCase() === sName.toLowerCase());
      if (!sub) {
        sub = { id: 'sc_' + Date.now() + Math.floor(Math.random()*1000), name: sName };
        group.sub.push(sub);
      }

      const subId = sub.id;
      const d = ensureData(subId);

      // Si viene con metadata completa (criterios, notas por criterio):
      if (c.allEvalsData && Array.isArray(c.allEvalsData) && c.allEvalsData.length > 0) {
        d.evals = c.allEvalsData.map(evData => ({
          id: evData.id || ('ev_' + Date.now() + Math.random()),
          name: evData.name || 'T1',
          pct: evData.pct || 0,
          criteria: evData.criteria || [],
          groupScores: evData.groupScores || {}
        }));
      } else if (c.evals && Array.isArray(c.evals) && c.evals.length > 0) {
        c.evals.forEach(evName => {
          let existingEv = (d.evals || []).find(e => e.name.trim().toLowerCase() === evName.trim().toLowerCase());
          if (!existingEv) {
            existingEv = makeEval(evName);
            d.evals.push(existingEv);
          }
        });
      }

      (c.students || []).forEach(stData => {
        let rawGrp = String(stData.group || '').trim();
        if (rawGrp.toLowerCase() === 'sin grupo' || rawGrp === '—' || rawGrp === '-') rawGrp = '';
        let existingSt = d.students.find(st => st.name.trim().toLowerCase() === stData.name.trim().toLowerCase());
        if (!existingSt) {
          existingSt = {
            id: stData.id || ('st_' + Date.now() + Math.random()),
            name: stData.name,
            group: rawGrp,
            comment: '',
            warned: false,
            evalGroups: stData.evalGroups || {}
          };
          d.students.push(existingSt);
        } else {
          if (rawGrp) existingSt.group = rawGrp;
          if (stData.evalGroups) existingSt.evalGroups = Object.assign(existingSt.evalGroups || {}, stData.evalGroups);
        }

        // Si es formato de columnas de hoja (legacy), asignar la nota al grupo en cada evaluación
        if (stData.evalNotes) {
          const grp = String(existingSt.group || '1');
          Object.keys(stData.evalNotes).forEach(evName => {
            const ev = d.evals.find(e => e.name.trim().toLowerCase() === evName.trim().toLowerCase());
            if (ev) {
              const val = Number(stData.evalNotes[evName]);
              if (!isNaN(val)) {
                if (!ev.groupScores[grp]) ev.groupScores[grp] = {};
                ev.groupScores[grp].__final = val;
                if (!ev.criteria || ev.criteria.length === 0) {
                  ev.criteria = [{ id: 'cr_' + Date.now(), name: 'Nota Recuperada' }];
                  ev.groupScores[grp][0] = val;
                }
              }
            }
          });
        }
      });
    });

    sanitizeStudentGroups();
    hasUnsavedChanges = true;
    saveLocalSnapshot();
    renderSidebar();
    if (state.courses.length && state.courses[0].sub.length) {
      selectCourse(0, 0);
    }
    renderCourseView();

    if (statusDiv) {
      statusDiv.style.display = 'block';
      statusDiv.style.background = '#f0fdf4';
      statusDiv.style.color = '#166534';
      statusDiv.innerHTML = `✅ <b>¡Restauración exitosa!</b> Se recuperaron ${data.courses.length} cursos y ${totalStudentsFound} alumnos desde Google Sheets.`;
    }
    showUndoToast(`✓ Se restauraron con éxito ${data.courses.length} cursos y ${totalStudentsFound} alumnos desde Google Sheets.`);
  } catch (err) {
    console.error('Error restaurando desde Google Sheets:', err);
    if (statusDiv) {
      statusDiv.style.display = 'block';
      statusDiv.style.background = '#fef2f2';
      statusDiv.style.color = '#991b1b';
      statusDiv.innerHTML = `⚠️ <b>Error al restaurar:</b> ${err.message}<br><span style="font-size:11.5px;color:#64748b">Asegúrate de haber implementado la nueva versión del script en Google Apps Script.</span>`;
    }
    showToast('Error al restaurar desde Google Sheets: ' + err.message, 'error', 5000);
  } finally {
    if (restoreBtn) { restoreBtn.disabled = false; restoreBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="currentColor" width="16" height="16" style="vertical-align:middle;margin-right:4px"><path d="M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z"/></svg> Restaurar desde Google Sheets'; }
  }
}

// Defer modal event listeners until DOM is fully parsed

// ── GESTOR DE TEMAS Y ESTILOS VISUALES (6 OPCIONES) ──────────────────────────
// THEME_STYLES cargado desde themes.js
const THEMES_INFO = [
  {
    key: 'original',
    name: 'Original Clásico',
    badge: 'Base',
    iconHtml: '<i class="fa-solid fa-landmark"></i>',
    gradient: 'linear-gradient(135deg, #6b7a8d 0%, #8494a7 50%, #9daab8 100%)',
    textColor: '#ffffff',
    desc: 'Diseño sobrio institucional en escala de grises y pizarra original.',
    file: 'index.html'
  },
  {
    key: 'liquid-glass-light',
    name: 'macOS Liquid Glass (Claro)',
    badge: 'Glass Claro',
    iconHtml: '<i class="fa-solid fa-wand-magic-sparkles"></i>',
    gradient: 'linear-gradient(135deg, #cceeee 0%, #edf6f7 50%, #fad5cb 100%)',
    textColor: '#0f172a',
    desc: 'Cristal lechoso esmerilado con fondo de estudio luminoso en tonos cian y rubor suave.',
    file: 'estilos/liquid-glass-light.html'
  },
  {
    key: 'liquid-glass',
    name: 'macOS Liquid Glass (Oscuro)',
    badge: 'Glass Oscuro',
    iconHtml: '<i class="fa-solid fa-droplet"></i>',
    gradient: 'linear-gradient(135deg, #0d5cb6 0%, #060913 50%, #e14d64 100%)',
    textColor: '#ffffff',
    desc: 'Cristal oscuro con resplandor de aurora azul eléctrica y magenta/coral.',
    file: 'estilos/liquid-glass.html'
  },
  {
    key: 'dark-obsidian',
    name: 'Dark Obsidian Tech',
    badge: 'Dark',
    iconHtml: '<i class="fa-solid fa-bolt"></i>',
    gradient: 'linear-gradient(135deg, #08090d, #1e2433)',
    textColor: '#818cf8',
    desc: 'Modo oscuro de alto rendimiento estilo Linear / Raycast con azul eléctrico.',
    file: 'estilos/dark-obsidian.html'
  },
  {
    key: 'neo-brutalism',
    name: 'Neo-Brutalismo Pop',
    badge: 'Pop Bento',
    iconHtml: '<i class="fa-solid fa-cubes"></i>',
    gradient: 'linear-gradient(135deg, #fef08a, #86efac)',
    textColor: '#18181b',
    desc: 'Bordes negros marcados de 2.5px, sombras duras offset y rebote táctil.',
    file: 'estilos/neo-brutalism.html'
  },
  {
    key: 'clay-soft',
    name: 'Claymorphism Soft UI',
    badge: 'Soft UI',
    iconHtml: '<i class="fa-solid fa-cloud"></i>',
    gradient: 'linear-gradient(135deg, #e8edf5, #cbd5e1)',
    textColor: '#2d3748',
    desc: 'Relieve táctil acolchado, curvas squircle de 22px y sombras suaves extruidas.',
    file: 'estilos/clay-soft.html'
  },
  {
    key: 'midnight-aurora',
    name: 'Midnight Aurora HUD',
    badge: 'Sci-Fi',
    iconHtml: '<i class="fa-solid fa-moon"></i>',
    gradient: 'linear-gradient(135deg, #030712 40%, #064e3b 80%, #0891b2 100%)',
    textColor: '#38bdf8',
    desc: 'Fondo cósmico con resplandor neón de auroras boreales y telemetría.',
    file: 'estilos/midnight-aurora.html'
  },
  {
    key: 'titanium-space',
    name: 'Titanium Space Black (Studio Pro)',
    badge: 'Studio Pro',
    iconHtml: '<i class="fa-solid fa-layer-group"></i>',
    gradient: 'linear-gradient(135deg, #090b10 0%, #171d2b 50%, #1e293b 100%)',
    textColor: '#60a5fa',
    desc: 'Minimalismo técnico oscuro inspirado en titanio espacial con acentos zafiro de precisión.',
    file: 'estilos/titanium-space.html'
  },
  {
    key: 'nordic-frost',
    name: 'Nordic Frost (Polar Ice Minimal)',
    badge: 'Polar Ice',
    iconHtml: '<i class="fa-solid fa-snowflake"></i>',
    gradient: 'linear-gradient(135deg, #e0f2fe 0%, #f0f9ff 50%, #bae6fd 100%)',
    textColor: '#0284c7',
    desc: 'Estilo nórdico claro ultra-limpio con suaves reflejos de hielo polar y azul ártico.',
    file: 'estilos/nordic-frost.html'
  }
];

const RECOMMENDED_FONTS = [
  { name: 'Inter', desc: 'UI Moderna / Estándar' },
  { name: 'Open Sans', desc: 'Legible y balanceada' },
  { name: 'Montserrat', desc: 'Geométrica con estilo' },
  { name: 'Poppins', desc: 'Amigable y limpia' },
  { name: 'Roboto', desc: 'Clásica de Google' },
  { name: 'Plus Jakarta Sans', desc: 'Tech contemporánea' },
  { name: 'Outfit', desc: 'Vanguardista minimal' },
  { name: 'Lato', desc: 'Elegante y cálida' }
];

function getActiveFont() {
  return state.activeFont || localStorage.getItem('egeorge_active_font') || 'Inter';
}

function applySystemFont(fontName, markDirty = true) {
  if (!fontName || fontName === 'Inter' || fontName === 'default') {
    state.activeFont = null;
    localStorage.removeItem('egeorge_active_font');
    const styleEl = document.getElementById('custom-font-style');
    if (styleEl) styleEl.textContent = '';
    renderFontUI();
    renderFaviconUI();
    updateCustomGradientPreview();
    if (markDirty && typeof markUnsavedChanges === "function") markUnsavedChanges();
    return;
  }

  state.activeFont = fontName;
  localStorage.setItem('egeorge_active_font', fontName);

  // Cargar Google Font si no está previamente vinculada
  const fontSlug = fontName.replace(/\s+/g, '+');
  const fontLinkId = 'gf-link-' + fontName.toLowerCase().replace(/[^a-z0-9]/g, '-');
  if (!document.getElementById(fontLinkId)) {
    const link = document.createElement('link');
    link.id = fontLinkId;
    link.rel = 'stylesheet';
    link.href = 'https://fonts.googleapis.com/css2?family=' + fontSlug + ':wght@400;500;600;700;800;900&display=swap';
    document.head.appendChild(link);
  }

  // Inyectar regla CSS global para sobreescribir la fuente
  let styleEl = document.getElementById('custom-font-style');
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = 'custom-font-style';
    document.head.appendChild(styleEl);
  }
  styleEl.textContent = `
    body, button, input, select, textarea, .modal, .card, #sidebar, #floating-btns, .td-name, .td-criteria-name, .page-title, .page-title-small {
      font-family: '${fontName}', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif !important;
    }
  `;

  renderFontUI();
  if (markDirty) markUnsavedChanges();
}

function resetSystemFont() {
  applySystemFont('Inter', true);
}

function applyCustomFontFromInput() {
  const inp = document.getElementById('custom-font-input');
  if (!inp || !inp.value.trim()) return;
  applySystemFont(inp.value.trim());
  inp.value = '';
}

function renderFontUI() {
  const container = document.getElementById('font-chips-container');
  const badge = document.getElementById('system-font-status-badge');
  const currentFont = getActiveFont();

  // Cargar bajo demanda el paquete de fuentes recomendadas solo cuando se abre el selector de estilos
  const appearanceTab = document.getElementById('config-tab-appearance');
  if (appearanceTab && appearanceTab.style.display !== 'none' && !document.getElementById('gf-preview-bundle')) {
    const link = document.createElement('link');
    link.id = 'gf-preview-bundle';
    link.rel = 'stylesheet';
    link.href = 'https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700&family=Montserrat:wght@400;600;700&family=Open+Sans:wght@400;600;700&family=Poppins:wght@400;600;700&family=Roboto:wght@400;500;700&family=Plus+Jakarta+Sans:wght@400;600;700&family=Outfit:wght@400;600;700&family=Lato:wght@400;700&display=swap';
    document.head.appendChild(link);
  }

  if (badge) {
    if (currentFont && currentFont !== 'Inter' && currentFont !== 'default') {
      badge.style.background = 'rgba(37, 99, 235, 0.18)';
      badge.style.color = '#2563eb';
      badge.innerHTML = '✓ Fuente: <strong>' + currentFont + '</strong>';
    } else {
      badge.style.background = 'rgba(128, 128, 128, 0.18)';
      badge.style.color = 'inherit';
      badge.textContent = 'Fuente: Sistema / Inter';
    }
  }

  if (!container) return;

  container.className = 'app-font-grid';
  container.innerHTML = RECOMMENDED_FONTS.map(f => {
    const isCur = (currentFont === f.name) || (currentFont === 'default' && f.name === 'Inter') || (!state.activeFont && !localStorage.getItem('egeorge_active_font') && f.name === 'Inter');
    return `
      <button type="button" class="app-font-chip ${isCur ? 'active' : ''}" onclick="applySystemFont('${f.name}')">
        <div class="app-font-chip-head">
          <strong class="app-font-chip-name" style="font-family: '${f.name}', sans-serif;">
            ${f.name}
          </strong>
          ${isCur ? '<i class="fa-solid fa-check" style="font-size: 11px; color: var(--accent, #2563eb);"></i>' : ''}
        </div>
        <span class="app-font-chip-desc">${f.desc}</span>
      </button>
    `;
  }).join('');
}

function getActiveThemeKey() {
  return state.activeTheme || localStorage.getItem('egeorge_active_theme') || 'original';
}

function openConfigModal(initialTab = 'actions') {
  const modal = document.getElementById('config-modal-overlay');
  if (!modal) return;
  switchConfigTab(initialTab);
  modal.classList.add('show');
}

function closeConfigModal() {
  const modal = document.getElementById('config-modal-overlay');
  if (modal) modal.classList.remove('show');
}

function switchConfigTab(tab) {
  const actionsTab = document.getElementById('config-tab-actions');
  const appearanceTab = document.getElementById('config-tab-appearance');
  const btnActions = document.getElementById('config-tab-btn-actions');
  const btnAppearance = document.getElementById('config-tab-btn-appearance');

  if (tab === 'appearance') {
    if (actionsTab) actionsTab.style.display = 'none';
    if (appearanceTab) appearanceTab.style.display = 'block';
    if (btnActions) { btnActions.style.background = 'transparent'; btnActions.style.color = 'inherit'; }
    if (btnAppearance) { btnAppearance.style.background = '#2563eb'; btnAppearance.style.color = '#fff'; }
    renderThemeCards();
    renderCustomBgUI();
    renderFontUI();
    renderFaviconUI();
  } else {
    if (actionsTab) actionsTab.style.display = 'block';
    if (appearanceTab) appearanceTab.style.display = 'none';
    if (btnActions) { btnActions.style.background = '#2563eb'; btnActions.style.color = '#fff'; }
    if (btnAppearance) { btnAppearance.style.background = 'transparent'; btnAppearance.style.color = 'inherit'; }
  }
}

// Compatibilidad
function openThemeModal() {
  openConfigModal('appearance');
}
function closeThemeModal() {
  closeConfigModal();
}

function applyTheme(themeKey, markDirty = true) {
  let styleEl = document.getElementById('dynamic-theme-style');
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = 'dynamic-theme-style';
    document.head.appendChild(styleEl);
  }
  
  if (themeKey === 'original' || !THEME_STYLES[themeKey]) {
    styleEl.textContent = '';
    localStorage.removeItem('egeorge_active_theme');
    state.activeTheme = 'original';
  } else {
    styleEl.textContent = THEME_STYLES[themeKey];
    localStorage.setItem('egeorge_active_theme', themeKey);
    state.activeTheme = themeKey;
  }
  
  applyAutomaticContrast();
  if (markDirty) markUnsavedChanges();
  renderThemeCards();
  renderCustomBgUI();
}

function renderThemeCards() {
  const container = document.getElementById('theme-cards-container');
  if (!container) return;
  const currentKey = getActiveThemeKey();
  
  const currentInfo = THEMES_INFO.find(t => t.key === currentKey) || THEMES_INFO[0];
  const nameLabel = document.getElementById('theme-active-name');
  if (nameLabel) nameLabel.textContent = currentInfo.name;

  container.className = 'theme-cards-grid';
  container.innerHTML = THEMES_INFO.map(t => {
    const isCurrent = t.key === currentKey;
    const badgeHtml = isCurrent ? '<span class="theme-card-active-pill">EN USO</span>' : '';

    return `<div class="theme-card-box ${isCurrent ? 'active-theme' : ''}">` +
      `<div class="theme-card-banner" style="background: ${t.gradient}; color: ${t.textColor};">` +
        `<span class="theme-card-icon">${t.iconHtml || t.icon}</span>` +
        `<span class="theme-card-type-pill">${t.badge}</span>` +
      '</div>' +
      '<div class="theme-card-body">' +
        '<div class="theme-card-title-row">' +
          `<strong class="theme-card-title">${t.name}</strong>` +
          badgeHtml +
        '</div>' +
        `<p class="theme-card-desc">${t.desc}</p>` +
        '<div style="margin-top: auto;">' +
          `<button type="button" onclick="applyTheme('${t.key}')" class="theme-card-btn ${isCurrent ? 'current' : ''}">` +
            (isCurrent ? '✓ En uso' : 'Aplicar Estilo') +
          '</button>' +
        '</div>' +
      '</div>' +
    '</div>';
  }).join('');
}

// ── PERSONALIZADOR DE FONDO ──────────────────────────────────────────────────

// ── GESTOR DE FAVICON PERSONALIZADO ──────────────────────────────────────────
function applyFavicon(favUrl, markDirty = true) {
  let link = document.getElementById('app-favicon');
  if (!link) {
    link = document.createElement('link');
    link.id = 'app-favicon';
    link.rel = 'icon';
    document.head.appendChild(link);
  }

  if (!favUrl) {
    link.href = 'imgs/favicon.ico';
    state.faviconUrl = null;
    delete state.faviconDataUrl;
    localStorage.removeItem('egeorge_favicon');
    localStorage.removeItem('egeorge_favicon_data');
  } else {
    state.faviconUrl = favUrl;
    delete state.faviconDataUrl;
    link.href = favUrl;
    if (favUrl.startsWith('data:')) {
      localStorage.setItem('egeorge_favicon_data', favUrl);
    } else {
      localStorage.setItem('egeorge_favicon', favUrl);
      localStorage.removeItem('egeorge_favicon_data');
    }
  }

  if (markDirty) markUnsavedChanges();
  renderFaviconUI();
}

function resetFavicon() {
  applyFavicon(null, true);
}

function applyFaviconFromUrl() {
  const inp = document.getElementById('custom-favicon-url-input');
  if (!inp || !inp.value.trim()) return;
  applyFavicon(inp.value.trim(), true);
  inp.value = '';
}

function applyFaviconFromFile(inputEl) {
  const file = inputEl?.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = ev => {
    const rawDataUrl = ev.target.result;
    // Redimensionar automáticamente a 64x64 PNG ligero para no inflar el HTML ni localStorage
    const img = new Image();
    img.onload = () => {
      try {
        const size = 64;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, size, size);
        const scale = Math.min(size / img.width, size / img.height);
        const w = Math.round(img.width * scale);
        const h = Math.round(img.height * scale);
        ctx.drawImage(img, Math.floor((size - w) / 2), Math.floor((size - h) / 2), w, h);
        applyFavicon(canvas.toDataURL('image/png'), true);
      } catch (_) {
        applyFavicon(rawDataUrl, true);
      }
    };
    img.onerror = () => applyFavicon(rawDataUrl, true);
    img.src = rawDataUrl;
  };
  reader.readAsDataURL(file);
}

function renderFaviconUI() {
  const previewImg = document.getElementById('custom-favicon-preview-img');
  const previewEmpty = document.getElementById('custom-favicon-preview-empty');
  const badge = document.getElementById('custom-favicon-status-badge');
  const currentFav = state.faviconUrl || localStorage.getItem('egeorge_favicon_data') || localStorage.getItem('egeorge_favicon');

  if (previewImg && previewEmpty) {
    previewImg.onerror = () => {
      previewImg.style.display = 'none';
      previewEmpty.style.display = 'flex';
    };
    if (currentFav) {
      previewImg.src = currentFav;
      previewImg.style.display = 'block';
      previewEmpty.style.display = 'none';
    } else {
      previewImg.removeAttribute('src');
      previewImg.style.display = 'none';
      previewEmpty.style.display = 'flex';
    }
  }

  if (badge) {
    if (currentFav) {
      badge.style.background = 'rgba(16, 185, 129, 0.2)';
      badge.style.color = '#10b981';
      badge.textContent = '✓ Favicon activo';
    } else {
      badge.style.background = 'rgba(128, 128, 128, 0.18)';
      badge.style.color = 'inherit';
      badge.textContent = 'Favicon por defecto';
    }
  }
}

// ── CONFIGURADOR MANUAL DE DEGRADADOS ────────────────────────────────────────
let customGradType = 'linear';

function setCustomGradientType(type) {
  customGradType = type;
  const btnLinear = document.getElementById('grad-type-btn-linear');
  const btnRadial = document.getElementById('grad-type-btn-radial');
  const angleRow = document.getElementById('custom-grad-angle-row');

  if (type === 'linear') {
    if (btnLinear) { btnLinear.style.background = '#2563eb'; btnLinear.style.color = '#fff'; btnLinear.style.borderColor = '#2563eb'; }
    if (btnRadial) { btnRadial.style.background = 'transparent'; btnRadial.style.color = 'inherit'; btnRadial.style.borderColor = 'rgba(128,128,128,0.3)'; }
    if (angleRow) angleRow.style.display = 'block';
  } else {
    if (btnRadial) { btnRadial.style.background = '#2563eb'; btnRadial.style.color = '#fff'; btnRadial.style.borderColor = '#2563eb'; }
    if (btnLinear) { btnLinear.style.background = 'transparent'; btnLinear.style.color = 'inherit'; btnLinear.style.borderColor = 'rgba(128,128,128,0.3)'; }
    if (angleRow) angleRow.style.display = 'none';
  }
  updateCustomGradientPreview();
}

function toggleCustomGradC3() {
  const chk = document.getElementById('custom-grad-use-c3');
  const inp = document.getElementById('custom-grad-c3');
  if (inp) {
    inp.style.display = chk && chk.checked ? 'inline-block' : 'none';
  }
  updateCustomGradientPreview();
}

function swapCustomGradientColors() {
  const c1 = document.getElementById('custom-grad-c1');
  const c2 = document.getElementById('custom-grad-c2');
  if (c1 && c2) {
    const tmp = c1.value;
    c1.value = c2.value;
    c2.value = tmp;
    updateCustomGradientPreview();
  }
}

function setCustomGradientAngle(deg) {
  const slider = document.getElementById('custom-grad-angle');
  if (slider) slider.value = deg;
  onCustomGradAngleChange(deg);
}

function onCustomGradAngleChange(val) {
  const label = document.getElementById('custom-grad-angle-val');
  if (label) label.textContent = val + '°';
  updateCustomGradientPreview();
}

function getComputedCustomGradientCSS() {
  const c1 = document.getElementById('custom-grad-c1')?.value || '#1e1b4b';
  const c2 = document.getElementById('custom-grad-c2')?.value || '#090c15';
  const useC3 = document.getElementById('custom-grad-use-c3')?.checked;
  const c3 = document.getElementById('custom-grad-c3')?.value || '#3b82f6';
  const angle = document.getElementById('custom-grad-angle')?.value || '135';

  if (customGradType === 'radial') {
    return useC3 
      ? 'radial-gradient(circle at center, ' + c1 + ' 0%, ' + c3 + ' 50%, ' + c2 + ' 100%)'
      : 'radial-gradient(circle at center, ' + c1 + ' 0%, ' + c2 + ' 100%)';
  } else {
    return useC3
      ? 'linear-gradient(' + angle + 'deg, ' + c1 + ' 0%, ' + c3 + ' 50%, ' + c2 + ' 100%)'
      : 'linear-gradient(' + angle + 'deg, ' + c1 + ' 0%, ' + c2 + ' 100%)';
  }
}

function updateCustomGradientPreview() {
  const previewBox = document.getElementById('custom-grad-preview-box');
  const cssLabel = document.getElementById('custom-grad-css-text');
  const gradCss = getComputedCustomGradientCSS();

  if (previewBox) previewBox.style.background = gradCss;
  if (cssLabel) cssLabel.textContent = gradCss;
  return gradCss;
}

function applyCustomGradientFromConfig() {
  const gradCss = updateCustomGradientPreview();
  applyCustomBgGradient(gradCss);
}

function applyCustomBackground(bgConfig, markDirty = true) {
  let styleEl = document.getElementById('custom-bg-style');
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = 'custom-bg-style';
    document.head.appendChild(styleEl);
  }

  if (!bgConfig || !bgConfig.value) {
    styleEl.textContent = '';
    state.customBg = null;
    localStorage.removeItem('egeorge_custom_bg');
  } else {
    state.customBg = bgConfig;
    localStorage.setItem('egeorge_custom_bg', JSON.stringify(bgConfig));
    
    let bgRule = '';
    if (bgConfig.type === 'image') {
      bgRule = 'body { background: url("' + bgConfig.value + '") center center / cover no-repeat fixed !important; }';
    } else {
      bgRule = 'body { background: ' + bgConfig.value + ' !important; background-attachment: fixed !important; }';
    }
    styleEl.textContent = bgRule;
  }

  applyAutomaticContrast(bgConfig);
  if (markDirty) markUnsavedChanges();
  renderCustomBgUI();
}


// ── MOTOR DE COLOR DE ACENTO PERSONALIZADO ────────────────────────────────────
function hexToRgb(hex) {
  if (!hex) return null;
  hex = hex.replace('#', '').trim();
  if (hex.length === 3) hex = hex.split('').map(function(c) { return c + c; }).join('');
  if (hex.length >= 6) {
    return {
      r: parseInt(hex.substring(0, 2), 16) || 0,
      g: parseInt(hex.substring(2, 4), 16) || 0,
      b: parseInt(hex.substring(4, 6), 16) || 0
    };
  }
  return null;
}

function applyCustomAccent(colorHex, markDirty = true) {
  let styleEl = document.getElementById('custom-accent-style');
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = 'custom-accent-style';
    document.head.appendChild(styleEl);
  }

  if (!colorHex) {
    styleEl.textContent = '';
    state.customAccent = null;
    localStorage.removeItem('egeorge_custom_accent');
  } else {
    state.customAccent = colorHex;
    localStorage.setItem('egeorge_custom_accent', colorHex);

    const rgb = hexToRgb(colorHex) || { r: 0, g: 122, b: 255 };
    const glowRgba = 'rgba(' + rgb.r + ', ' + rgb.g + ', ' + rgb.b + ', 0.38)';
    const softRgba = 'rgba(' + rgb.r + ', ' + rgb.g + ', ' + rgb.b + ', 0.18)';
    const borderRgba = 'rgba(' + rgb.r + ', ' + rgb.g + ', ' + rgb.b + ', 0.48)';

    styleEl.textContent = `
      :root {
        --accent: ${colorHex} !important;
        --accent-glow: ${glowRgba} !important;
      }
      .eval-tab.active {
        background: ${colorHex} !important;
        border-color: ${colorHex} !important;
        color: #ffffff !important;
        box-shadow: 0 4px 16px ${glowRgba} !important;
      }
      .gtab.active {
        background: ${colorHex} !important;
        color: #ffffff !important;
        box-shadow: 0 4px 14px ${glowRgba} !important;
      }
      .btn-add, .btn-confirm, #gh-sync-btn {
        background: ${colorHex} !important;
        box-shadow: 0 4px 14px ${glowRgba} !important;
      }
      .student-filter-btn.active {
        background: ${colorHex} !important;
        color: #ffffff !important;
        box-shadow: 0 2px 7px ${glowRgba} !important;
      }
      .subcourse-item.active {
        background: ${softRgba} !important;
        border: 1.5px solid ${borderRgba} !important;
        backdrop-filter: blur(12px) !important;
        -webkit-backdrop-filter: blur(12px) !important;
        box-shadow: 0 4px 16px ${glowRgba}, inset 0 1px 1.5px rgba(255,255,255,0.7) !important;
        color: ${colorHex} !important;
        font-weight: 800 !important;
      }
      .subcourse-item.active .sc-icon {
        background: ${colorHex} !important;
        border-color: ${colorHex} !important;
        box-shadow: 0 0 6px ${glowRgba} !important;
      }
      .subcourse-item.active .sc-name {
        color: ${colorHex} !important;
        font-weight: 800 !important;
      }
      .subcourse-item.active .sc-actions button {
        background: ${softRgba} !important;
        color: ${colorHex} !important;
        border-color: ${borderRgba} !important;
      }
      .student-search-box input:focus {
        border-color: ${colorHex} !important;
        box-shadow: 0 0 0 3px ${softRgba} !important;
      }
    `;
  }

  renderCustomAccentUI();
  if (markDirty) markUnsavedChanges();
}

function resetCustomAccent() {
  applyCustomAccent(null, true);
}

function renderCustomAccentUI() {
  const badge = document.getElementById('custom-accent-status-badge');
  const picker = document.getElementById('custom-accent-picker');
  const accent = (typeof state !== 'undefined' && state) ? state.customAccent : null;

  if (picker && accent) picker.value = accent;

  if (!badge) return;
  if (accent) {
    badge.style.background = 'rgba(37, 99, 235, 0.2)';
    badge.style.color = '#2563eb';
    badge.innerHTML = '✓ Acento Personalizado <span style="display:inline-block;width:9px;height:9px;border-radius:50%;background:' + accent + ';vertical-align:middle;margin-left:4px;border:1px solid rgba(0,0,0,0.15);"></span>';
  } else {
    badge.style.background = 'rgba(128, 128, 128, 0.18)';
    badge.style.color = 'inherit';
    badge.textContent = 'Acento nativo del tema';
  }
}


function resetCustomBackground() {
  applyCustomBackground(null, true);
}




function applyCustomBgColor(colorVal) {
  if (!colorVal) return;
  applyCustomBackground({ type: 'color', value: colorVal });
}

function applyCustomBgGradient(gradVal) {
  if (!gradVal) return;
  applyCustomBackground({ type: 'gradient', value: gradVal });
}

function applyCustomBgFromUrl() {
  const inp = document.getElementById('custom-bg-url-input');
  if (!inp || !inp.value.trim()) return;
  applyCustomBackground({ type: 'image', value: inp.value.trim() });
}

function applyCustomBgFromFile(inputEl) {
  const file = inputEl?.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = ev => {
    applyCustomBackground({ type: 'image', value: ev.target.result });
  };
  reader.readAsDataURL(file);
}

function renderCustomBgUI() {
  const badge = document.getElementById('custom-bg-status-badge');
  const bg = state.customBg;
  if (!badge) return;

  if (bg && bg.value) {
    let typeName = bg.type === 'image' ? 'Imagen' : bg.type === 'gradient' ? 'Degradado' : 'Color';
    badge.style.background = 'rgba(16, 185, 129, 0.2)';
    badge.style.color = '#10b981';
    badge.innerHTML = '✓ Fondo Personalizado (' + typeName + ')';
  } else {
    badge.style.background = 'rgba(128, 128, 128, 0.18)';
    badge.style.color = 'inherit';
    badge.textContent = 'Fondo por defecto del tema';
  }

  const currentThemeLabel = document.getElementById('config-current-theme-label');
  if (currentThemeLabel) {
    const curKey = getActiveThemeKey();
    const curInfo = THEMES_INFO.find(t => t.key === curKey) || THEMES_INFO[0];
    currentThemeLabel.innerHTML = 'Tema: <strong>' + curInfo.name + '</strong>' + 
      (bg && bg.value ? ' <span style="color:#10b981;">(Fondo manual activo)</span>' : '');
  }
}

document.addEventListener('DOMContentLoaded', function(){


  applyAvatar();
  // CIERRE MODAL
  const confettiOverlay = document.getElementById('confetti-modal-overlay');
  if(confettiOverlay) confettiOverlay.addEventListener('click',e=>{ if(e.target===confettiOverlay) closeConfettiModal(); });
  // CALCULADORA DE PROMEDIOS
  const calcOverlay = document.getElementById('calc-modal-overlay');
  if(calcOverlay) calcOverlay.addEventListener('click',e=>{ if(e.target===calcOverlay) closeCalcModal(); });

  // MODAL MÉTRICAS
  const metricsOverlay = document.getElementById('metrics-modal-overlay');
  if(metricsOverlay) metricsOverlay.addEventListener('click',e=>{ if(e.target===metricsOverlay) closeMetricsModal(); });

  setupGSheetAutoSync();

  // MODAL CONFIGURACIÓN
  const configOverlay = document.getElementById('config-modal-overlay');
  if (configOverlay) configOverlay.addEventListener('click', e => { if (e.target === configOverlay) closeConfigModal(); });

  // Cierre universal con Escape para modales secundarios activos
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    const confirmOv = document.getElementById('app-confirm-modal-overlay');
    if (confirmOv && confirmOv.classList.contains('show')) return;
    const modalClosers = [
      ['delete-eval-modal-overlay', closeDeleteEvalModal],
      ['delete-criteria-modal-overlay', closeDeleteCriteriaModal],
      ['delete-modal-overlay', closeDeleteModal],
      ['delegate-modal-overlay', () => document.getElementById('delegate-modal-overlay')?.classList.remove('show')],
      ['sync-modal-overlay', cancelSyncChange],
      ['import-modal-overlay', closeImportModal],
      ['consolidado-modal-overlay', closeConsolidadoModal],
      ['calc-modal-overlay', closeCalcModal],
      ['metrics-modal-overlay', closeMetricsModal],
      ['db-modal-overlay', closeDBModal],
      ['github-modal-overlay', closeGithubModal],
      ['confetti-modal-overlay', closeConfettiModal],
      ['config-modal-overlay', closeConfigModal]
    ];
    for (const [id, fn] of modalClosers) {
      const el = document.getElementById(id);
      if (el && el.classList.contains('show')) {
        if (typeof fn === 'function') fn();
        break;
      }
    }
  });

  // Cargar tema guardado si existe (sin ensuciar el estado inicial)
  const initTheme = getActiveThemeKey();
  if (initTheme !== 'original' && THEME_STYLES[initTheme]) {
    applyTheme(initTheme, false);
  }

  // Cargar fondo personalizado guardado si existe
  // Cargar tipografía guardada si existe
  const initFont = state.activeFont || localStorage.getItem('egeorge_active_font');
  if (initFont && initFont !== 'Inter' && initFont !== 'default') {
    applySystemFont(initFont, false);
  }

  const initBg = state.customBg || JSON.parse(localStorage.getItem('egeorge_custom_bg') || 'null');
  if (initBg && initBg.value) {
    applyCustomBackground(initBg, false);
  }

  const forceConfigOverlay = document.getElementById('config-modal-overlay');
  if (forceConfigOverlay) forceConfigOverlay.classList.remove('show');

  // BUSCADOR DE ALUMNOS (ESC para limpiar)
  const sSearch = document.getElementById('student-search-input');
  if (sSearch) {
    sSearch.addEventListener('keydown', e => {
      if (e.key === 'Escape') clearStudentSearch();
    });
  }

  // AUTO-REPARACIÓN DE DOM CONGELADO (Por si se guardó sucio la vez anterior)
  const forceGhOverlay = document.getElementById('github-modal-overlay');
  if (forceGhOverlay) forceGhOverlay.classList.remove('show');
  const forceThemeOverlay = document.getElementById('theme-modal-overlay');
  if (forceThemeOverlay) forceThemeOverlay.classList.remove('show');

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      const tModal = document.getElementById('theme-modal-overlay');
      if (tModal && tModal.classList.contains('show')) closeThemeModal();
    }
  });
  const forceGhStatus = document.getElementById('gh-status');
  if (forceGhStatus) { forceGhStatus.style.display = 'none'; forceGhStatus.textContent = ''; }
  const forceGhBtn = document.getElementById('gh-sync-btn');
  if (forceGhBtn) forceGhBtn.removeAttribute('disabled');
  const forceFloatBtn = document.getElementById('btn-github');
  if (forceFloatBtn) forceFloatBtn.classList.remove('syncing', 'success', 'error');

  const noteOverlay=document.getElementById('student-note-modal-overlay');
  if(noteOverlay){
    noteOverlay.addEventListener('click',e=>{ if(e.target===noteOverlay) closeStudentNoteModal(); });
    const noteInp = document.getElementById('student-note-input');
    if(noteInp) noteInp.addEventListener('keydown',e=>{
      if(e.key==='Enter') saveStudentNote();
      if(e.key==='Escape') closeStudentNoteModal();
    });
  }
  const dbOverlay=document.getElementById('db-modal-overlay');
  if(dbOverlay) dbOverlay.addEventListener('click',e=>{ if(e.target===dbOverlay) closeDBModal(); });

  const ghOverlay=document.getElementById('github-modal-overlay');
  if(ghOverlay) ghOverlay.addEventListener('click',e=>{ if(e.target===ghOverlay) closeGithubModal(); });

  const saved = JSON.parse(localStorage.getItem('gh_config')||'{}');
  if(saved.repo) document.getElementById('gh-repo').value=saved.repo;
});