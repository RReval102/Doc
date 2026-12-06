import { addFiles, deleteFile, listFiles, openArchive, toggleFavorite } from './db.js';

const MAX_SIZE = 20 * 1024 ** 2;
const byId = id => document.getElementById(id);
const navigation = [...document.querySelectorAll('[data-view]')];
const upload = byId('upload');
const fileInput = byId('file-input');
const search = byId('search');
const category = byId('category');
const sort = byId('sort');
const table = byId('files');
const empty = byId('empty');
const dialog = byId('confirm');
const status = byId('status');
const date = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', year: 'numeric' });
const number = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 });
const collator = new Intl.Collator('ru', { numeric: true, sensitivity: 'base' });
const categories = {
  document: { label: 'Документ', style: 'violet', extensions: ['pdf', 'doc', 'docx', 'odt', 'md', 'txt', 'rtf', 'ppt', 'pptx'] },
  table: { label: 'Таблица', style: 'mint', extensions: ['csv', 'tsv', 'xlsx', 'xls', 'ods'] },
  image: { label: 'Изображение', style: 'amber', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'avif', 'svg'] },
  other: { label: 'Другой файл', style: 'kind-other', extensions: [] },
};
let db;
let files = [];
let view = 'all';
let pendingDelete;
let writing = false;

function fileType(name) {
  const part = name.lastIndexOf('.');
  const extension = part > 0 ? name.slice(part + 1).toLowerCase() : '';
  const key = Object.keys(categories).find(key => categories[key].extensions.includes(extension)) ?? 'other';
  return { key, extension, ...categories[key] };
}

function formatBytes(bytes) {
  if (bytes >= 1024 ** 2) return `${number.format(bytes / 1024 ** 2)} МиБ`;
  if (bytes >= 1024) return `${number.format(bytes / 1024)} КиБ`;
  return `${number.format(bytes)} Б`;
}

function message(text = '') {
  status.textContent = text;
  status.hidden = !text;
}

function element(tag, className, text) {
  const item = document.createElement(tag);
  if (className) item.className = className;
  if (text !== undefined) item.textContent = text;
  return item;
}

function button(symbol, label, action) {
  const control = element('button', 'icon-button', symbol);
  control.type = 'button';
  control.title = label;
  control.setAttribute('aria-label', label);
  control.addEventListener('click', action);
  return control;
}

function row(file) {
  const type = fileType(file.name);
  const entry = element('tr');
  const nameCell = element('td');
  const fileElement = element('div', 'file');
  const label = element('div', 'file-label');
  const kind = element('span', `kind ${type.style}`, type.extension.slice(0, 5).toUpperCase() || 'ФАЙЛ');
  kind.setAttribute('aria-hidden', 'true');
  label.append(element('span', 'file-name', file.name));
  label.append(element('small', 'file-description', file.demo ? `${type.label} · пример` : type.label));
  fileElement.append(kind, label);
  nameCell.append(fileElement);

  const actionCell = element('td');
  const actions = element('div', 'actions');
  const favorite = button(file.favorite ? '★' : '☆', `Избранное: ${file.name}`, () => {
    void save(() => toggleFavorite(db, file.id), file.favorite ? 'Убрано из избранного.' : 'Добавлено в избранное.',
      () => focusFileAction(file.id));
  });
  favorite.dataset.fileId = file.id;
  favorite.setAttribute('aria-pressed', String(file.favorite));
  const downloadButton = button('↓', `Скачать: ${file.name}`, () => download(file));
  const remove = button('×', `Удалить: ${file.name}`, () => {
    pendingDelete = file;
    dialog.returnValue = 'cancel';
    byId('confirm-file').textContent = file.name;
    dialog.showModal();
  });
  actions.append(favorite, downloadButton, remove);
  actionCell.append(actions);
  entry.append(nameCell, element('td', '', formatBytes(file.size)), element('td', '', date.format(file.added)), actionCell);
  return entry;
}

function focusFileAction(id) {
  const control = [...table.querySelectorAll('[data-file-id]')].find(item => item.dataset.fileId === id);
  (control ?? search).focus();
}

function render() {
  const query = search.value.trim().toLocaleLowerCase('ru-RU');
  const visible = files.filter(file => {
    return (view === 'all' || file.favorite)
      && (category.value === 'all' || fileType(file.name).key === category.value)
      && file.name.toLocaleLowerCase('ru-RU').includes(query);
  });
  const byRecent = (first, second) => second.added - first.added || collator.compare(first.name, second.name);
  const comparators = {
    recent: byRecent,
    name: (first, second) => collator.compare(first.name, second.name) || byRecent(first, second),
    size: (first, second) => second.size - first.size || byRecent(first, second),
  };
  visible.sort(comparators[sort.value]);

  byId('total').textContent = files.length;
  byId('favorites').textContent = files.filter(file => file.favorite).length;
  byId('size').textContent = formatBytes(files.reduce((sum, file) => sum + file.size, 0));
  byId('matches').textContent = visible.length;
  byId('list-title').textContent = view === 'all' ? 'Все файлы' : 'Избранное';
  byId('table-wrap').hidden = visible.length === 0;
  empty.hidden = visible.length > 0;
  empty.textContent = files.length === 0 ? 'Архив пуст. Добавьте первый файл.' : 'Подходящих файлов нет.';
  table.replaceChildren(...visible.map(row));
}

async function save(operation, success, restoreFocus) {
  if (!db || writing) return;
  writing = true;
  upload.disabled = true;
  try {
    await operation();
    files = await listFiles(db);
    render();
    message(success);
    restoreFocus?.();
  } catch (error) {
    message(error.name === 'QuotaExceededError'
      ? 'Недостаточно места в хранилище браузера.'
      : 'Операцию не удалось завершить. Обновите страницу и проверьте архив.');
  } finally {
    writing = false;
    upload.disabled = false;
  }
}

function download(file) {
  const url = URL.createObjectURL(file.blob);
  const link = element('a');
  link.href = url;
  link.download = file.name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

upload.addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', () => {
  const selected = [...fileInput.files];
  fileInput.value = '';
  if (!selected.length) return;
  const accepted = selected.filter(file => file.size <= MAX_SIZE);
  const skipped = selected.length - accepted.length;
  if (!accepted.length) {
    message('Выбранные файлы превышают лимит 20 МиБ.');
    return;
  }
  const entries = accepted.map(file => ({
    id: crypto.randomUUID(),
    name: file.name,
    size: file.size,
    added: Date.now(),
    favorite: false,
    blob: file.slice(),
    demo: false,
  }));
  const summary = `Добавлено файлов: ${entries.length}.`;
  const feedback = skipped ? `${summary} Пропущено из-за размера: ${skipped}.` : summary;
  void save(() => addFiles(db, entries), feedback);
});
dialog.addEventListener('close', () => {
  const file = pendingDelete;
  pendingDelete = undefined;
  if (dialog.returnValue === 'delete' && file) {
    void save(() => deleteFile(db, file.id), 'Файл удалён.', () => search.focus());
  }
});
for (const control of navigation) {
  control.addEventListener('click', () => {
    view = control.dataset.view;
    for (const item of navigation) item.setAttribute('aria-pressed', String(item === control));
    if (db) render();
  });
}
search.addEventListener('input', () => { if (db) render(); });
category.addEventListener('change', () => { if (db) render(); });
sort.addEventListener('change', () => { if (db) render(); });

try {
  db = await openArchive();
  files = await listFiles(db);
  upload.disabled = false;
  render();
} catch {
  db = undefined;
  empty.textContent = 'Хранилище недоступно.';
  message('Откройте приложение через локальный HTTP-сервер или GitHub Pages и проверьте настройки браузера.');
}
