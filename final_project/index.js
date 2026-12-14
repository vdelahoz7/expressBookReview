const express = require('express');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const session = require('express-session');
const { JWT_SECRET, authenticated: customer_routes } = require('./router/auth_users.js');
const genl_routes = require('./router/general.js').general;

const PORT = process.env.PORT || 5000;
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

const app = express();

app.use(express.json());

app.use("/customer", session({ secret: SESSION_SECRET, resave: false, saveUninitialized: false }));

// Only requests whose session holds a valid JWT may reach /customer/auth/*
app.use("/customer/auth/*", function auth(req, res, next) {
  const authorization = req.session.authorization;
  if (!authorization) {
    return res.status(401).json({ message: "User not logged in" });
  }

  jwt.verify(authorization.accessToken, JWT_SECRET, (err, payload) => {
    if (err) {
      return res.status(403).json({ message: "Invalid or expired token" });
    }
    req.user = payload.username;
    next();
  });
});

app.use("/customer", customer_routes);
app.use("/", genl_routes);

app.use((req, res) => res.status(404).json({ message: "Route not found" }));

// Malformed JSON, malformed URLs and unexpected errors also answer with JSON
app.use((err, req, res, next) => {
  const status = err.status || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ message: status < 500 ? "Malformed request" : "Internal server error" });
});

app.listen(PORT, () => console.log(`Server is running on port ${PORT}`));
