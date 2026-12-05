const jwt = require('jsonwebtoken');
const User = require('../models/user');

const auth = (req, res, next) => {
  try {
    const token = (req.header('Authorization') || '').replace('Bearer ', '');
    const decoded = jwt.verify(token, process.env.TOKEN_SECRET);
    const user = User.findByToken(decoded._id, token);

    if (!user) {
      throw new Error();
    }

    req.user = user;
    req.token = token;
    next();
  } catch (error) {
    res.status(401).send({ error: 'Please authenticate.' });
  }
};

module.exports = auth;
