// Проверка входа и роли пользователя.

// Роли в базе -> раздел сайта
const HOME = {
  'Соискатель': '/jobseeker',
  'Работодатель': '/employer',
  'Специалист службы занятости': '/specialist',
  'Аналитик': '/analyst',
  'Администратор': '/admin',
};

function homeFor(role) {
  return HOME[role] || '/';
}

// Пускает только пользователя с нужной ролью
function requireRole(role) {
  return (req, res, next) => {
    const user = req.session.user;
    if (!user) return res.redirect('/');
    if (user.role !== role) {
      return res.status(403).render('error', {
        title: 'Доступ запрещён',
        message: 'У вас нет доступа к этому разделу.',
      });
    }
    next();
  };
}

// Обёртка, чтобы ошибки async-обработчиков попадали в общий обработчик ошибок
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

module.exports = { HOME, homeFor, requireRole, wrap };
