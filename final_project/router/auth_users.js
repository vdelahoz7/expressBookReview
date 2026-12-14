const express = require('express');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
let books = require("./booksdb.js");
const regd_users = express.Router();

// Users live in memory, so a secret generated at startup is enough by default
const JWT_SECRET = process.env.JWT_SECRET || crypto.randomBytes(32).toString('hex');

// Each user is stored as { username, salt, hash }
let users = [];

const hashPassword = (password, salt) => crypto.scryptSync(password, salt, 64);

// 3 to 30 characters, starting with a letter
const isValid = (username) =>
  typeof username === 'string' && /^[A-Za-z][A-Za-z0-9._-]{2,29}$/.test(username);

const userExists = (username) => users.some((user) => user.username === username);

const addUser = (username, password) => {
  const salt = crypto.randomBytes(16);
  users.push({ username, salt, hash: hashPassword(password, salt) });
};

const authenticatedUser = (username, password) => {
  const user = users.find((user) => user.username === username);
  return Boolean(user) && crypto.timingSafeEqual(user.hash, hashPassword(password, user.salt));
};

// Only registered users can log in
regd_users.post("/login", (req, res) => {
  const { username, password } = req.body || {};

  if (typeof username !== 'string' || typeof password !== 'string' || !username || !password) {
    return res.status(400).json({ message: "Username and password are required" });
  }
  if (!authenticatedUser(username, password)) {
    return res.status(401).json({ message: "Invalid username or password" });
  }

  const accessToken = jwt.sign({ username }, JWT_SECRET, { expiresIn: '1h' });
  req.session.authorization = { accessToken };
  return res.status(200).json({ message: "Login successful!" });
});

const findBook = (req, res, next) => {
  const { isbn } = req.params;
  if (!Object.hasOwn(books, isbn)) {
    return res.status(404).json({ message: `No book found with ISBN ${isbn}` });
  }
  req.book = books[isbn];
  next();
};

// Add or modify the logged-in user's own review
regd_users.put("/auth/review/:isbn", findBook, (req, res) => {
  const review = (req.body && req.body.review) || req.query.review;
  if (typeof review !== 'string' || !review.trim()) {
    return res.status(400).json({ message: "Review text is required" });
  }

  // Reviews are keyed by username, so a user can only ever touch their own
  const { reviews } = req.book;
  const exists = Object.hasOwn(reviews, req.user);
  reviews[req.user] = review.trim();
  return res.status(exists ? 200 : 201).json({
    message: `Review ${exists ? "updated" : "added"} successfully`,
    isbn: req.params.isbn,
    reviews
  });
});

// Delete the logged-in user's own review
regd_users.delete("/auth/review/:isbn", findBook, (req, res) => {
  const { reviews } = req.book;
  if (!Object.hasOwn(reviews, req.user)) {
    return res.status(404).json({ message: `You have no review for ISBN ${req.params.isbn}` });
  }

  delete reviews[req.user];
  return res.status(200).json({
    message: "Review deleted successfully",
    isbn: req.params.isbn,
    reviews
  });
});

module.exports.authenticated = regd_users;
module.exports.isValid = isValid;
module.exports.userExists = userExists;
module.exports.addUser = addUser;
module.exports.users = users;
module.exports.JWT_SECRET = JWT_SECRET;
