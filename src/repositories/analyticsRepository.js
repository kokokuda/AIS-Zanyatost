
// Подключаем функцию выполнения SQL-запросов и типы данных SQL Server
const { query, sql } = require('../db');

// Получение общей статистики для аналитической панели
// filters — фильтры по датам и региону
async function dashboard(filters = {}) {

  // Преобразуем начальную дату в начало дня
  // Если дата не указана, используем null (фильтр не применяется)
  const from = filters.from ? new Date(`${filters.from}T00:00:00`) : null;

  // Преобразуем конечную дату в конец дня
  const to = filters.to ? new Date(`${filters.to}T23:59:59.997`) : null;

  // Получаем выбранный регион или null, если регион не указан
  const region = filters.region || null;

  // Подготавливаем параметры для SQL-запроса с указанием типов данных
  const params = {
    from: { type: sql.DateTime2, value: from },
    to: { type: sql.DateTime2, value: to },
    region: { type: sql.NVarChar(100), value: region },
  };

  // Получаем основные показатели работы системы:
  // количество открытых вакансий, соискателей, трудоустроенных граждан и откликов
  const summary = await query(
    `SELECT
       (SELECT COUNT(*) FROM dbo.Вакансия v WHERE v.Статус = N'открыта' AND (@region IS NULL OR v.Регион = @region)) AS АктивныеВакансии,
       (SELECT COUNT(*) FROM dbo.Соискатель s WHERE (@region IS NULL OR s.Регион = @region)) AS Соискатели,
       (SELECT COUNT(*) FROM dbo.Заявление a JOIN dbo.Соискатель s ON s.Код_пользователя = a.Код_соискателя WHERE a.Статус = N'трудоустроен' AND (@region IS NULL OR s.Регион = @region) AND (@from IS NULL OR a.Дата_подачи >= @from) AND (@to IS NULL OR a.Дата_подачи <= @to)) AS Трудоустроено,
       (SELECT COUNT(*) FROM dbo.Отклик o JOIN dbo.Вакансия v ON v.Код_вакансии = o.Код_вакансии WHERE (@region IS NULL OR v.Регион = @region) AND (@from IS NULL OR o.Дата_отклика >= @from) AND (@to IS NULL OR o.Дата_отклика <= @to)) AS Отклики`, params);

  // Получаем список уникальных регионов, в которых размещены вакансии
  const regions = await query(
    `SELECT DISTINCT Регион FROM dbo.Вакансия WHERE Регион IS NOT NULL AND LTRIM(RTRIM(Регион)) <> N'' ORDER BY Регион`);

  // Возвращаем статистику и список регионов
  // summary[0] — первая строка с показателями
  // regions.map() — массив названий регионов
  return { summary: summary[0] || {}, regions: regions.map(x => x.Регион) };
}


// Формирование аналитических отчётов разных типов
// filters — выбранный тип отчёта, даты и регион
async function report(filters = {}) {

  // Определяем тип отчёта, который запросил пользователь
  const type = filters.type;

  // Преобразуем начальную дату в начало дня
  const from = filters.from ? new Date(`${filters.from}T00:00:00`) : null;

  // Преобразуем конечную дату в конец дня
  const to = filters.to ? new Date(`${filters.to}T23:59:59.997`) : null;

  // Получаем выбранный регион или null, если фильтр не задан
  const region = filters.region || null;

  // Подготавливаем параметры для всех запросов отчётов
  const params = {
    from: { type: sql.DateTime2, value: from },
    to: { type: sql.DateTime2, value: to },
    region: { type: sql.NVarChar(100), value: region },
  };

  // Если выбран отчёт по вакансиям:
  // получаем количество вакансий и среднюю зарплату по регионам
  if (type === 'vacancies') return query(
    `SELECT v.Регион, COUNT(*) AS КоличествоВакансий, AVG(v.Зарплата) AS СредняяЗарплата
       FROM dbo.Вакансия v
      WHERE (@region IS NULL OR v.Регион = @region)
        AND (@from IS NULL OR v.Дата_публикации >= @from)
        AND (@to IS NULL OR v.Дата_публикации <= @to)
      GROUP BY v.Регион ORDER BY КоличествоВакансий DESC`, params);

  // Если выбран отчёт по соискателям:
  // подсчитываем общее количество соискателей и количество безработных по регионам
  if (type === 'jobseekers') return query(
    `SELECT s.Регион, COUNT(*) AS КоличествоСоискателей,
            SUM(CASE WHEN a.Статус = N'безработный' THEN 1 ELSE 0 END) AS Безработные
       FROM dbo.Соискатель s
       LEFT JOIN dbo.Заявление a ON a.Код_соискателя = s.Код_пользователя
      WHERE (@region IS NULL OR s.Регион = @region)
      GROUP BY s.Регион ORDER BY КоличествоСоискателей DESC`, params);

  // Если выбран отчёт по зарплатам:
  // рассчитываем количество предложений, среднюю, минимальную и максимальную зарплату
  if (type === 'salary') return query(
    `SELECT v.Регион, COUNT(v.Зарплата) AS КоличествоПредложений,
            AVG(v.Зарплата) AS СредняяЗарплата, MIN(v.Зарплата) AS МинимальнаяЗарплата,
            MAX(v.Зарплата) AS МаксимальнаяЗарплата
       FROM dbo.Вакансия v
      WHERE v.Зарплата IS NOT NULL AND (@region IS NULL OR v.Регион = @region)
        AND (@from IS NULL OR v.Дата_публикации >= @from)
        AND (@to IS NULL OR v.Дата_публикации <= @to)
      GROUP BY v.Регион ORDER BY СредняяЗарплата DESC`, params);

  // Если выбран другой тип отчёта, формируем статистику заявлений
  // Группируем заявления по статусам и подсчитываем их количество
  return query(
    `SELECT a.Статус, COUNT(*) AS КоличествоЗаявлений
       FROM dbo.Заявление a
       JOIN dbo.Соискатель s ON s.Код_пользователя = a.Код_соискателя
      WHERE (@region IS NULL OR s.Регион = @region)
        AND (@from IS NULL OR a.Дата_подачи >= @from)
        AND (@to IS NULL OR a.Дата_подачи <= @to)
      GROUP BY a.Статус ORDER BY КоличествоЗаявлений DESC`, params);
}

// Экспортируем функции для использования в других модулях приложения
module.exports = { dashboard, report };
