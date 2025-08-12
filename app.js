/* Controle de Compras Parceladas - localStorage */
(() => {
  const fmtBRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

  // Elements
  const form = document.getElementById('purchaseForm');
  const nameEl = document.getElementById('itemName');
  const priceEl = document.getElementById('price');
  const totalEl = document.getElementById('totalInstallments');
  const paidEl = document.getElementById('paidInstallments');
  const receiptFileEl = document.getElementById('receiptFile');
  const receiptUrlEl = document.getElementById('receiptUrl');

  const tableBody = document.querySelector('#itemsTable tbody');
  const emptyState = document.getElementById('emptyState');

  const totalMonthlyEl = document.getElementById('totalMonthly');
  const totalPaidCountEl = document.getElementById('totalPaidCount');
  const totalRemainingCountEl = document.getElementById('totalRemainingCount');
  const grandPaidEl = document.getElementById('grandPaid');
  const grandBalanceEl = document.getElementById('grandBalance');

  const searchInput = document.getElementById('searchInput');
  const statusFilter = document.getElementById('statusFilter');
  const exportBtn = document.getElementById('exportBtn');
  const importInput = document.getElementById('importInput');
  const clearAllBtn = document.getElementById('clearAllBtn');

  const previewDialog = document.getElementById('previewDialog');
  const previewImage = document.getElementById('previewImage');
  const closePreview = document.getElementById('closePreview');
  const openInNewTab = document.getElementById('openInNewTab');

  // Storage helpers
  const STORAGE_KEY = 'parcel-purchases:v1';
  const readStore = () => JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
  const writeStore = (data) => localStorage.setItem(STORAGE_KEY, JSON.stringify(data));

  // Utils
  const uid = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

  const sanitizeNumber = (v) => {
    if (typeof v === 'string') v = v.replace(',', '.');
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  };

  const buildReceipt = async () => {
    // prioridade: arquivo > url
    const file = receiptFileEl.files?.[0];
    if (file) {
      const dataUrl = await fileToDataURL(file);
      return { type: file.type || 'file', href: dataUrl, isDataUrl: true, name: file.name };
    }
    const url = receiptUrlEl.value.trim();
    if (url) return { type: 'url', href: url, isDataUrl: false, name: 'Comprovante' };
    return null;
  };

  const fileToDataURL = (file) =>
    new Promise((res, rej) => {
      const fr = new FileReader();
      fr.onload = () => res(fr.result);
      fr.onerror = rej;
      fr.readAsDataURL(file);
    });

  // Render
  function render() {
    const data = readStore();

    // filtros
    const term = searchInput.value.trim().toLowerCase();
    const status = statusFilter.value;

    const filtered = data.filter((it) => {
      const matchesTerm = !term || it.name.toLowerCase().includes(term);
      const isPaid = it.paidInstallments >= it.totalInstallments;
      const matchesStatus =
        status === 'all' ? true : status === 'paid' ? isPaid : !isPaid;
      return matchesTerm && matchesStatus;
    });

    tableBody.innerHTML = '';

    let totalMonthly = 0;
    let totalPaidCount = 0;
    let totalRemainingCount = 0;
    let grandPaid = 0;
    let grandBalance = 0;

    filtered.forEach((it) => {
      const monthly = it.totalInstallments > 0 ? it.price / it.totalInstallments : 0;
      const remaining = Math.max(it.totalInstallments - it.paidInstallments, 0);
      const paidValue = monthly * it.paidInstallments;
      const balance = Math.max(it.price - paidValue, 0);

      totalMonthly += monthly;
      totalPaidCount += it.paidInstallments;
      totalRemainingCount += remaining;
      grandPaid += paidValue;
      grandBalance += balance;

      const tr = document.createElement('tr');

      const statusBadge = document.createElement('span');
      const isPaid = remaining === 0;
      statusBadge.className = `status ${isPaid ? 'ok' : 'open'}`;
      statusBadge.textContent = isPaid ? 'Quitado' : 'Em aberto';

      tr.innerHTML = `
        <td>
          <div style="display:flex; flex-direction:column; gap:4px">
            <strong>${escapeHTML(it.name)}</strong>
            <span style="font-size:12px; color:#9aa6bf">Criado em ${new Date(it.createdAt).toLocaleDateString('pt-BR')}</span>
            ${statusBadge.outerHTML}
          </div>
        </td>
        <td>${fmtBRL.format(it.price)}</td>
        <td>${fmtBRL.format(monthly)}</td>
        <td>${it.paidInstallments} / ${it.totalInstallments}</td>
        <td>${remaining}</td>
        <td>${fmtBRL.format(paidValue)}</td>
        <td>${fmtBRL.format(balance)}</td>
        <td>${renderReceiptCell(it.receipt)}</td>
        <td class="row-actions"></td>
      `;

      // actions
      const actionsTd = tr.querySelector('.row-actions');
      const btnMinus = button('−1', () => adjustPaid(it.id, -1));
      const btnPlus = button('+1', () => adjustPaid(it.id, +1));
      const btnSetAll = button('Quitar', () => setPaidToTotal(it.id));
      const btnEdit = button('Editar', () => editItem(it.id));
      const btnDel = button('Excluir', () => removeItem(it.id), 'danger');

      actionsTd.append(btnMinus, btnPlus, btnSetAll, btnEdit, btnDel);

      tableBody.appendChild(tr);
    });

    // totals
    totalMonthlyEl.textContent = filtered.length ? fmtBRL.format(totalMonthly) : '—';
    totalPaidCountEl.textContent = filtered.length ? totalPaidCount : '—';
    totalRemainingCountEl.textContent = filtered.length ? totalRemainingCount : '—';
    grandPaidEl.textContent = filtered.length ? fmtBRL.format(grandPaid) : '—';
    grandBalanceEl.textContent = filtered.length ? fmtBRL.format(grandBalance) : '—';

    emptyState.style.display = filtered.length ? 'none' : 'block';

    // wire up preview buttons (if any)
    tableBody.querySelectorAll('[data-preview]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const href = btn.getAttribute('data-href');
        const isImg = btn.getAttribute('data-type')?.startsWith('image/');
        if (isImg) {
          previewImage.src = href;
          openInNewTab.href = href;
          previewDialog.showModal();
        } else {
          // Para PDF ou links, abre nova aba direto
          window.open(href, '_blank', 'noreferrer');
        }
      });
    });
  }

  function renderReceiptCell(receipt) {
    if (!receipt) return '<span style="color:#9aa6bf">—</span>';
    const isImg = receipt.type && receipt.type.startsWith('image/');
    const label = isImg ? 'Ver imagem' : 'Abrir';
    return `<button class="btn" data-preview data-href="${encodeURI(receipt.href)}" data-type="${receipt.type || ''}">${label}</button>`;
  }

  function button(label, onClick, flavor){
    const b = document.createElement('button');
    b.className = 'btn' + (flavor ? ` ${flavor}` : '');
    b.textContent = label;
    b.addEventListener('click', onClick);
    return b;
  }

  function escapeHTML(s){
    return s.replace(/[&<>"']/g, (m) => ({
      '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'
    }[m]));
  }

  // CRUD
  async function addItem(evt){
    evt.preventDefault();

    const name = nameEl.value.trim();
    const price = sanitizeNumber(priceEl.value);
    const totalInstallments = Math.max(1, Math.floor(sanitizeNumber(totalEl.value)));
    let paidInstallments = Math.floor(sanitizeNumber(paidEl.value));

    if (!name) return alert('Informe o nome do item.');
    if (!(price > 0)) return alert('Informe um preço válido maior que zero.');
    if (paidInstallments < 0) paidInstallments = 0;
    if (paidInstallments > totalInstallments) {
      if(!confirm('Parcelas pagas excedem o total. Ajustar para o máximo permitido?')) return;
      paidInstallments = totalInstallments;
    }

    const receipt = await buildReceipt();

    const item = {
      id: uid(),
      name,
      price,
      totalInstallments,
      paidInstallments,
      receipt,       // { type, href, isDataUrl, name } | null
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };

    const data = readStore();
    data.unshift(item);
    writeStore(data);

    form.reset();
    render();
  }

  function adjustPaid(id, delta){
    const data = readStore();
    const idx = data.findIndex(x => x.id === id);
    if (idx < 0) return;
    const it = data[idx];
    const next = Math.min(Math.max(0, it.paidInstallments + delta), it.totalInstallments);
    it.paidInstallments = next;
    it.updatedAt = Date.now();
    writeStore(data);
    render();
  }

  function setPaidToTotal(id){
    const data = readStore();
    const idx = data.findIndex(x => x.id === id);
    if (idx < 0) return;
    data[idx].paidInstallments = data[idx].totalInstallments;
    data[idx].updatedAt = Date.now();
    writeStore(data);
    render();
  }

  function removeItem(id){
    if(!confirm('Tem certeza que deseja excluir esta compra?')) return;
    const data = readStore().filter(x => x.id !== id);
    writeStore(data);
    render();
  }

  async function editItem(id){
    const data = readStore();
    const idx = data.findIndex(x => x.id === id);
    if (idx < 0) return;

    const current = data[idx];

    const name = prompt('Nome do item:', current.name);
    if (name === null) return;

    const priceStr = prompt('Preço (R$):', String(current.price).replace('.', ','));
    if (priceStr === null) return;
    const price = sanitizeNumber(priceStr);
    if (!(price > 0)) return alert('Preço inválido.');

    const totalStr = prompt('Parcelas totais:', String(current.totalInstallments));
    if (totalStr === null) return;
    const totalInstallments = Math.max(1, Math.floor(sanitizeNumber(totalStr)));

    const paidStr = prompt('Parcelas pagas:', String(current.paidInstallments));
    if (paidStr === null) return;
    let paidInstallments = Math.max(0, Math.floor(sanitizeNumber(paidStr)));
    if (paidInstallments > totalInstallments) paidInstallments = totalInstallments;

    // Pergunta se deseja alterar comprovante
    let receipt = current.receipt;
    if (confirm('Deseja atualizar o comprovante?')) {
      // Limpa inputs e abre seletor de arquivo de forma amigável
      receiptFileEl.value = '';
      receiptUrlEl.value = '';
      alert('Selecione um novo arquivo OU informe a URL e clique em OK no próximo alerta.');
      // Força o usuário a escolher antes de continuar
      receiptFileEl.click();
      setTimeout(async () => {
        if (!receiptFileEl.files?.length) {
          const newUrl = prompt('URL do comprovante (deixe vazio para manter):', '');
          if (newUrl !== null && newUrl.trim()) {
            receipt = { type:'url', href:newUrl.trim(), isDataUrl:false, name:'Comprovante' };
          }
        } else {
          const file = receiptFileEl.files[0];
          receipt = { type: file.type || 'file', href: await fileToDataURL(file), isDataUrl:true, name: file.name };
        }
        data[idx] = { ...current, name, price, totalInstallments, paidInstallments, receipt, updatedAt: Date.now() };
        writeStore(data);
        render();
      }, 0);
      return; // Sai agora; o restante ocorre no setTimeout
    }

    data[idx] = { ...current, name, price, totalInstallments, paidInstallments, receipt, updatedAt: Date.now() };
    writeStore(data);
    render();
  }

  // Export / Import / Clear
  function exportJSON(){
    const blob = new Blob([JSON.stringify(readStore(), null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `compras-${new Date().toISOString().slice(0,10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 0);
  }

  function importJSON(file){
    const fr = new FileReader();
    fr.onload = () => {
      try{
        const incoming = JSON.parse(fr.result);
        if (!Array.isArray(incoming)) throw new Error('Formato inválido');
        // valida campos essenciais por amostragem simples
        const cleaned = incoming.map(coerceItem);
        writeStore(cleaned);
        render();
        alert('Importado com sucesso!');
      }catch(e){
        alert('Arquivo inválido: ' + e.message);
      }
    };
    fr.readAsText(file);
  }

  function coerceItem(raw){
    const id = raw.id || uid();
    const name = String(raw.name || '').slice(0, 200);
    const price = sanitizeNumber(raw.price);
    const totalInstallments = Math.max(1, Math.floor(sanitizeNumber(raw.totalInstallments)));
    const paidInstallments = Math.min(totalInstallments, Math.max(0, Math.floor(sanitizeNumber(raw.paidInstallments))));
    const receipt = raw.receipt && typeof raw.receipt === 'object'
      ? { type: raw.receipt.type || 'url', href: String(raw.receipt.href || ''), isDataUrl: !!raw.receipt.isDataUrl, name: raw.receipt.name || 'Comprovante' }
      : null;
    const createdAt = Number(raw.createdAt) || Date.now();
    const updatedAt = Number(raw.updatedAt) || createdAt;
    return { id, name, price, totalInstallments, paidInstallments, receipt, createdAt, updatedAt };
  }

  function clearAll(){
    if(!confirm('Isso vai apagar TODOS os registros. Continuar?')) return;
    localStorage.removeItem(STORAGE_KEY);
    render();
  }

  // Events
  form.addEventListener('submit', (e) => addItem(e));
  [searchInput, statusFilter].forEach(el => el.addEventListener('input', render));
  exportBtn.addEventListener('click', exportJSON);
  importInput.addEventListener('change', (e) => {
    const f = e.target.files?.[0];
    if (f) importJSON(f);
    importInput.value = '';
  });
  clearAllBtn.addEventListener('click', clearAll);

  closePreview.addEventListener('click', () => previewDialog.close());

  // First paint
  render();
})();
