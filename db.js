const DATABASE = 'uchebny-archive';
const STORE = 'documents';
const DEMO_FILES = [
  ['demo-brief', 'Техническое задание.md', 5, true, '# Техническое задание\nКаталог учебных документов: загрузка, поиск и скачивание.\n'],
  ['demo-checklist', 'Чек-лист тестирования.txt', 4, false, 'Добавить файл.\nПроверить поиск.\nПерезагрузить страницу.\nСкачать файл.\n'],
  ['demo-register', 'Реестр материалов.csv', 3, false, 'Раздел,Материал\nПроектирование,Техническое задание\nТестирование,Чек-лист\n'],
  ['demo-notes', 'Заметки по архитектуре.md', 2, true, '# Архитектура\nИнтерфейс обращается к IndexedDB через модуль хранения.\n'],
  ['demo-script', 'Сценарий защиты.txt', 1, false, 'Показать архив.\nВыбрать файл.\nДобавить его в избранное.\n'],
];

export function openArchive() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => {
      const store = request.result.createObjectStore(STORE, { keyPath: 'id' });
      for (const [id, name, day, favorite, text] of DEMO_FILES) {
        const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
        store.add({ id, name, size: blob.size, added: Date.UTC(2026, 11, day, 12), favorite, blob, demo: true });
      }
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
}

function transaction(db, mode, operation) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    let request;
    tx.oncomplete = () => resolve(request?.result);
    tx.onabort = () => reject(tx.error ?? new Error('Транзакция прервана'));
    try {
      request = operation(tx.objectStore(STORE));
    } catch (error) {
      tx.abort();
      reject(error);
    }
  });
}

export function listFiles(db) {
  return transaction(db, 'readonly', store => store.getAll());
}

export function addFiles(db, files) {
  return transaction(db, 'readwrite', store => {
    for (const file of files) store.add(file);
  });
}

export function toggleFavorite(db, id) {
  return transaction(db, 'readwrite', store => {
    const request = store.get(id);
    request.onsuccess = () => {
      const file = request.result;
      if (file) store.put({ ...file, favorite: !file.favorite });
    };
  });
}

export function deleteFile(db, id) {
  return transaction(db, 'readwrite', store => store.delete(id));
}
