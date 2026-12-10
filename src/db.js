
// Подключаем dotenv для чтения настроек подключения из файла .env
require('dotenv').config({ quiet: true });

// Подключаем библиотеку mssql для работы с Microsoft SQL Server
const sql = require('mssql');

// Настройки подключения к базе данных
const config = {
  // Адрес сервера БД. Если в .env он не указан, используется локальный сервер
  server: process.env.DB_SERVER || 'localhost',

  // Порт SQL Server. По умолчанию используется порт 1433
  port: Number(process.env.DB_PORT) || 1433,

  // Название базы данных
  database: process.env.DB_NAME,

  // Логин и пароль для подключения к SQL Server
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,

  // Дополнительные параметры подключения
  options: {
    encrypt: false, // Не используем шифрование соединения (локальная БД)
    trustServerCertificate: true, // Доверяем сертификату сервера
  },

  // Настройки пула соединений
  pool: {
    max: 10, // Максимальное количество одновременных соединений
    min: 0,  // Минимальное количество соединений
    idleTimeoutMillis: 30000 // Закрытие неиспользуемого соединения через 30 секунд
  },
};

// Переменная для хранения созданного пула соединений
// Изначально подключения нет
let poolPromise = null;

// Функция получения пула соединений с базой данных
function getPool() {

  // Проверяем, был ли уже создан пул соединений
  if (!poolPromise) {

    // Если пула ещё нет, создаём его и подключаемся к SQL Server
    poolPromise = new sql.ConnectionPool(config).connect().catch((err) => {

      // Если подключение завершилось ошибкой,
      // сбрасываем переменную, чтобы можно было повторить подключение
      poolPromise = null;

      // Передаём ошибку дальше для обработки
      throw err;
    });
  }

  // Возвращаем существующий пул или ожидаем завершения его создания
  return poolPromise;
}

// Универсальная функция выполнения SQL-запросов
// text — текст SQL-запроса
// params — параметры запроса (необязательные)
async function query(text, params = {}) {

  // Получаем пул соединений с базой данных
  const pool = await getPool();

  // Создаём новый объект запроса через существующий пул
  const request = pool.request();

  // Перебираем все переданные параметры запроса
  for (const [name, p] of Object.entries(params)) {

    // Передаём имя, тип и значение параметра отдельно от SQL-кода
    // Это помогает защититься от SQL-инъекций
    request.input(name, p.type, p.value);
  }

  // Отправляем SQL-запрос в базу данных и ожидаем результат
  const result = await request.query(text);

  // Возвращаем полученные строки в виде массива объектов
  return result.recordset;
}

// Делаем функции и объект sql доступными для других файлов проекта
module.exports = { sql, getPool, query };
