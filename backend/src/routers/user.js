const express = require('express');
const router = new express.Router();
const User = require('../models/user');
const auth = require('../middleware/auth');

// LOGIN
router.post('/users/login', (req, res) => {
  try {
    const { email, password } = req.body;
    const user = User.findByCredentials(email, password);
    const token = User.generateAuthToken(user);
    res.send({ user, token });
  } catch (error) {
    res.status(400).send({ error: 'Unable to login' });
  }
});

// LOGOUT
router.post('/users/logout', auth, (req, res) => {
  User.removeToken(req.token);
  res.sendStatus(200);
});

// FETCH ALL
router.get('/users', auth, (_, res) => {
  res.send(User.findAll());
});

// FETCH CURRENT USER
router.get('/users/me', auth, (req, res) => {
  res.send(req.user);
});

// FETCH
router.get('/users/:id', auth, (req, res) => {
  const user = User.findById(req.params.id);
  if (!user) {
    return res.sendStatus(404);
  }
  res.send(user);
});

// PATCH
router.patch('/users/:id', auth, (req, res) => {
  const updates = Object.keys(req.body);
  const allowedUpdates = ['name', 'email', 'password'];

  if (!updates.every((attr) => allowedUpdates.includes(attr))) {
    return res.status(400).send({ error: 'Invalid updates' });
  }

  try {
    const user = User.update(req.params.id, req.body);
    if (!user) {
      return res.sendStatus(404);
    }
    res.send(user);
  } catch (error) {
    res.status(400).send({ error: error.message });
  }
});

module.exports = router;
