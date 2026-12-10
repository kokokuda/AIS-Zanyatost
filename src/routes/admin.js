const express = require('express');
const admin = require('../repositories/adminRepository');
const { requireRole, wrap } = require('../middleware/auth');
const router = express.Router();
router.use(requireRole('Администратор'));

router.get('/', wrap(async (req, res) => {
  const filters = {
    search: String(req.query.search || '').trim(),
    role: String(req.query.role || '').trim(),
  };
  const allowed = ['Соискатель', 'Работодатель', 'Специалист службы занятости', 'Аналитик', 'Администратор'];
  if (!allowed.includes(filters.role)) filters.role = '';
  const [stats, users] = await Promise.all([admin.dashboard(), admin.listUsers(filters)]);
  res.render('admin/dashboard', { title: 'Администрирование системы', stats, users, filters, success: req.query.success || null, error: req.query.error || null });
}));

router.post('/users/:id/active', wrap(async (req, res) => {
  const id = Number(req.params.id);
  const active = req.body.active === '1';
  if (!Number.isInteger(id) || id <= 0) return res.status(400).send('Некорректный идентификатор пользователя.');
  const updated = await admin.setActive(id, active, req.session.user.id);
  if (!updated) return res.redirect('/admin?error=not-updated');
  res.redirect('/admin?success=' + (active ? 'activated' : 'deactivated'));
}));
module.exports = router;
