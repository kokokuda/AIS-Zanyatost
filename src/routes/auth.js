// Вход, имитация ЕСИА и выход.
const express = require('express');
const users = require('../repositories/userRepository');
const { homeFor, wrap } = require('../middleware/auth');
const { verifyPassword, hashPassword } = require('../password');

const router = express.Router();

// Вкладки страницы входа -> роль в базе
const ROLES = {
  seeker: 'Соискатель',
  employer: 'Работодатель',
  specialist: 'Специалист службы занятости',
  analyst: 'Аналитик',
  admin: 'Администратор',
};

// Создаёт сессию (старую заменяем новой) и отправляет в раздел по роли
function startSession(req, res, user) {
  req.session.regenerate((err) => {
    if (err) throw err;
    req.session.user = { id: user.Код_пользователя, name: user.ФИО, role: user.Роль };
    req.session.save(() => res.redirect(homeFor(user.Роль)));
  });
}

router.get('/', (req, res) => {
  if (req.session.user) return res.redirect(homeFor(req.session.user.role));
  res.render('login', { title: 'Вход', error: null, role: 'seeker' });
});

// Форма регистрации доступна только для соискателя и работодателя.
router.get('/register', (req, res) => {
  const role = req.query.role === 'employer' ? 'employer' : 'seeker';
  if (req.session.user) return res.redirect(homeFor(req.session.user.role));
  res.render('register', { title: 'Регистрация', role, error: null, values: {} });
});

router.post('/register', wrap(async (req, res) => {
  const roleKey = req.body.role === 'employer' ? 'employer' : 'seeker';
  const role = ROLES[roleKey];
  const values = {
    fio: String(req.body.fio || '').trim(),
    phone: String(req.body.phone || '').trim(),
    email: String(req.body.email || '').trim().toLowerCase(),
    birthDate: String(req.body.birthDate || '').trim(),
    region: String(req.body.region || '').trim(),
    organization: String(req.body.organization || '').trim(),
    inn: String(req.body.inn || '').replace(/\s/g, ''),
  };
  const password = String(req.body.password || '');
  const passwordConfirm = String(req.body.passwordConfirm || '');
  let error = null;
  if (values.fio.length < 3 || values.fio.length > 200) error = 'Укажите ФИО длиной от 3 до 200 символов.';
  else if (!/^\+?[0-9 ()-]{7,30}$/.test(values.phone)) error = 'Укажите корректный номер телефона.';
  else if (values.email.length > 100 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email)) error = 'Укажите корректный email.';
  else if (password.length < 8 || password.length > 128 || !/[A-Za-zА-Яа-я]/.test(password) || !/[0-9]/.test(password)) error = 'Пароль должен содержать не менее 8 символов, включая буквы и цифры.';
  else if (password !== passwordConfirm) error = 'Пароли не совпадают.';
  else if (roleKey === 'seeker' && (!/^\d{4}-\d{2}-\d{2}$/.test(values.birthDate) || Number.isNaN(Date.parse(values.birthDate)) || new Date(values.birthDate) >= new Date(new Date().toDateString()))) error = 'Укажите корректную дату рождения в прошлом.';
  else if (roleKey === 'seeker' && (!values.region || values.region.length > 100)) error = 'Укажите регион проживания.';
  else if (roleKey === 'employer' && (values.organization.length < 2 || values.organization.length > 200)) error = 'Укажите название организации.';
  else if (roleKey === 'employer' && !/^(\d{10}|\d{12})$/.test(values.inn)) error = 'ИНН должен содержать 10 цифр для организации или 12 цифр для ИП.';

  if (error) return res.status(400).render('register', { title: 'Регистрация', role: roleKey, error, values });

  const result = await users.register({
    ...values,
    role,
    passwordHash: await hashPassword(password),
  });
  if (!result.created) {
    const messages = {
      EMAIL: 'Пользователь с таким email уже зарегистрирован.',
      PHONE: 'Пользователь с таким номером телефона уже зарегистрирован.',
      DUPLICATE: 'Пользователь с такими данными уже существует.',
    };
    return res.status(409).render('register', { title: 'Регистрация', role: roleKey, error: messages[result.reason] || messages.DUPLICATE, values });
  }

  startSession(req, res, { Код_пользователя: result.id, ФИО: result.fio, Роль: result.role });
}));

// Вход по электронной почте и паролю с проверкой хеша пароля.
router.post('/login', wrap(async (req, res) => {
  const role = ROLES[req.body.role] ? req.body.role : 'seeker';
  const email = String(req.body.email || '').trim();
  const password = String(req.body.password || '');

  const user = email
    ? await users.findByEmailAndRole(email, ROLES[role])
    : null;

  if (!user || !(await verifyPassword(password, user.ПарольХеш))) {
    return res.status(401).render('login', {
      title: 'Вход',
      role,
      error: 'Неверная электронная почта или пароль.',
    });
  }

  startSession(req, res, user);
}));

// Имитация ЕСИА: список учётных записей выбранной роли
router.get('/esia', wrap(async (req, res) => {
  const role = ROLES[req.query.role] ? req.query.role : 'seeker';
  const accounts = await users.listByRole(ROLES[role]);
  res.render('esia', { title: 'Вход через Госуслуги', role, accounts });
}));

router.post('/esia/login', wrap(async (req, res) => {
  const user = await users.findById(Number(req.body.userId));
  if (!user) return res.redirect('/');
  startSession(req, res, user);
}));

router.get('/logout', (req, res) => {
  req.session.destroy(() => res.redirect('/'));
});

module.exports = router;
