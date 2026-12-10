
// Репозиторий поиска вакансий для соискателей.
const { query, sql } = require('../db');

// Получение открытых вакансий с фильтрами и отметкой об отправленном отклике.
async function search(filters = {}, jobseekerId) {
  return query(
    `SELECT
        v.Код_вакансии,
        v.Код_работодателя,
        v.Должность,
        v.Требования,
        v.Условия,
        v.Зарплата,
        v.Регион,
        v.Дата_публикации,
        CAST(CASE WHEN EXISTS (
          SELECT 1
          FROM dbo.Отклик o
          INNER JOIN dbo.Резюме r ON r.Код_резюме = o.Код_резюме
          WHERE o.Код_вакансии = v.Код_вакансии
            AND r.Код_соискателя = @jobseekerId
        ) THEN 1 ELSE 0 END AS bit) AS Уже_откликнулась
     FROM dbo.Вакансия v
     WHERE v.Статус = N'открыта'
       AND (@position IS NULL OR v.Должность LIKE N'%' + @position + N'%')
       AND (@region IS NULL OR v.Регион LIKE N'%' + @region + N'%')
       AND (@salary IS NULL OR v.Зарплата >= @salary)
     ORDER BY v.Дата_публикации DESC`,
    {
      // Передача ID соискателя для определения наличия его отклика.
      jobseekerId: { type: sql.Int, value: jobseekerId },

      // Параметры фильтрации по должности, региону и минимальной зарплате.
      // Если фильтр не заполнен, передаётся null.
      position: { type: sql.NVarChar(150), value: filters.position || null },
      region: { type: sql.NVarChar(100), value: filters.region || null },
      salary: { type: sql.Decimal(18, 2), value: filters.salary ?? null },
    }
  );
}

// Экспорт функции для использования в маршрутах приложения.
module.exports = { search };
