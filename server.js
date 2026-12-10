// Точка входа: настройка Express, сессий, шаблонов и маршрутов.
require('dotenv').config({ quiet: true });
const path = require('path');
const express = require('express');
const session = require('express-session');
const db = require('./src/db');
const helpers = require('./src/helpers');

const app = express();

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

app.use(express.urlencoded({ extended: false }));
app.use(express.static(path.join(__dirname, 'public')));
app.use(session({
  secret: process.env.SESSION_SECRET || 'dev-only-secret',
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax' },
}));

// Функции форматирования доступны во всех шаблонах
Object.assign(app.locals, helpers);
app.use((req, res, next) => {
  res.locals.user = req.session.user || null;
  next();
});

const stubs = require('./src/routes/stubs');
app.use('/', require('./src/routes/auth'));
app.use('/jobseeker', require('./src/routes/jobseeker'));
app.use('/employer', require('./src/routes/employer'));
app.use('/specialist', require('./src/routes/specialist'));
app.use('/analyst', require('./src/routes/analyst'));
app.use('/admin', require('./src/routes/admin'));

app.use((req, res) => {
  res.status(404).render('error', { title: 'Страница не найдена', message: 'Такой страницы нет.' });
});

// Общий обработчик ошибок (в том числе ошибок базы данных)
app.use((err, req, res, next) => {
  console.error('Ошибка:', err);
  res.status(500).render('error', {
    title: 'Ошибка',
    message: 'Не удалось выполнить запрос. Подробности смотрите в консоли сервера.',
  });
});

module.exports = app;

if (require.main === module) {
  const port = Number(process.env.PORT) || 3000;
  if (!process.env.DB_PASSWORD) {
    console.warn('Не найден файл .env или в нём не указан DB_PASSWORD. Скопируйте .env.example в .env и заполните его.');
  }
  app.listen(port, () => console.log(`Сайт запущен: http://localhost:${port}`));
  db.getPool()
    .then(async () => {
      console.log('Подключение к базе данных: OK');
      // Добавляем поле статуса соискателя и журнал изменений, если их ещё нет.
      const hasStatusColumn = await db.query(`SELECT COL_LENGTH(N'dbo.Соискатель', N'Статус_занятости') AS ColumnId`);
      if (hasStatusColumn[0].ColumnId === null) {
        await db.query(`ALTER TABLE dbo.Соискатель ADD Статус_занятости NVARCHAR(100) NULL`);
      }
      await db.query(`UPDATE dbo.Соискатель SET Статус_занятости = N'В поиске работы' WHERE Статус_занятости IS NULL`);
      const hasDefault = await db.query(`SELECT COUNT(*) AS Total FROM sys.default_constraints WHERE name = N'DF_Соискатель_СтатусЗанятости'`);
      if (!hasDefault[0].Total) {
        await db.query(`ALTER TABLE dbo.Соискатель ADD CONSTRAINT DF_Соискатель_СтатусЗанятости DEFAULT (N'В поиске работы') FOR Статус_занятости`);
      }
      await db.query(`
        IF OBJECT_ID(N'dbo.ИсторияСтатусовСоискателя', N'U') IS NULL
        BEGIN
          CREATE TABLE dbo.ИсторияСтатусовСоискателя (
            Код_истории INT IDENTITY(1,1) PRIMARY KEY,
            Код_соискателя INT NOT NULL,
            Статус NVARCHAR(100) NOT NULL,
            Код_специалиста INT NOT NULL,
            Причина NVARCHAR(500) NULL,
            Дата_изменения DATETIME2 NOT NULL CONSTRAINT DF_ИсторияСтатусов_Дата DEFAULT (SYSDATETIME()),
            CONSTRAINT FK_ИсторияСтатусов_Соискатель FOREIGN KEY (Код_соискателя) REFERENCES dbo.Соискатель(Код_пользователя),
            CONSTRAINT FK_ИсторияСтатусов_Специалист FOREIGN KEY (Код_специалиста) REFERENCES dbo.Пользователь(Код_пользователя)
          );
        END;
      `);
      // Поля назначения специалиста и контрольных сроков заявления.
      for (const [column, definition] of [
        ['Код_специалиста', 'INT NULL'],
      ]) {
        const check = await db.query(`SELECT COL_LENGTH(N'dbo.Заявление', N'${column}') AS ColumnId`);
        if (check[0].ColumnId === null) {
          await db.query(`ALTER TABLE dbo.Заявление ADD [${column}] ${definition}`);
        }
      }
      // Таблица предложенных специалистом вакансий. Создаётся только при отсутствии.
      await db.query(`
        IF OBJECT_ID(N'dbo.Вариант_работы', N'U') IS NULL
        BEGIN
          CREATE TABLE dbo.Вариант_работы (
            Код_варианта INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
            Код_заявления INT NOT NULL,
            Код_вакансии INT NOT NULL,
            Код_специалиста INT NOT NULL,
            Дата_предложения DATETIME2 NOT NULL CONSTRAINT DF_ВариантРаботы_Дата DEFAULT (SYSDATETIME()),
            Исход NVARCHAR(100) NULL,
            Дата_сообщения_исхода DATETIME2 NULL,
            Причина_отказа NVARCHAR(600) NULL,
            CONSTRAINT FK_ВариантРаботы_Заявление FOREIGN KEY (Код_заявления) REFERENCES dbo.Заявление(Код_заявления),
            CONSTRAINT FK_ВариантРаботы_Вакансия FOREIGN KEY (Код_вакансии) REFERENCES dbo.Вакансия(Код_вакансии),
            CONSTRAINT FK_ВариантРаботы_Специалист FOREIGN KEY (Код_специалиста) REFERENCES dbo.Пользователь(Код_пользователя)
          );
        END;
      `);
      // Паспортные данные хранятся в заявлении и доступны только в кабинете соискателя и специалиста.
      for (const [column, definition] of [
        ['Паспорт_серия', 'NVARCHAR(4) NULL'],
        ['Паспорт_номер', 'NVARCHAR(6) NULL'],
        ['Паспорт_кем_выдан', 'NVARCHAR(500) NULL'],
        ['Паспорт_дата_выдачи', 'DATE NULL'],
        ['Паспорт_код_подразделения', 'NVARCHAR(7) NULL'],
      ]) {
        const check = await db.query(`SELECT COL_LENGTH(N'dbo.Заявление', N'${column}') AS ColumnId`);
        if (check[0].ColumnId === null) {
          await db.query(`ALTER TABLE dbo.Заявление ADD [${column}] ${definition}`);
        }
      }
      console.log('Поля статусов, назначения, предложений вакансий и паспортных данных: OK');
    })
    .catch((e) => console.error('Подключение/подготовка базы данных: ОШИБКА —', e.message,
      '\nПроверьте .env и права пользователя SQL Server на изменение схемы базы данных.'));
}
