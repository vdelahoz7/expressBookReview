const express = require('express');
const axios = require('axios');
let books = require("./booksdb.js");
const { isValid, userExists, addUser } = require("./auth_users.js");
const public_users = express.Router();

/* ------------------------------------------------------------------ *
 * Base endpoints: read the in-memory database and never call Axios.
 * ------------------------------------------------------------------ */

// Register a new user
public_users.post("/register", (req, res) => {
  const { username, password } = req.body || {};

  if (typeof username !== 'string' || typeof password !== 'string' || !username || !password) {
    return res.status(400).json({ message: "Username and password are required" });
  }
  if (!isValid(username)) {
    return res.status(400).json({ message: "Username must be 3-30 characters and start with a letter" });
  }
  if (userExists(username)) {
    return res.status(409).json({ message: "User already exists" });
  }

  addUser(username, password);
  return res.status(201).json({ message: "User successfully registered. Now you can login", username });
});

// Books whose field matches the value (case-insensitive), keyed by ISBN
const filterBooks = (field, value) => {
  const wanted = value.trim().toLowerCase();
  return Object.fromEntries(
    Object.entries(books).filter(([, book]) => book[field].toLowerCase() === wanted)
  );
};

const sendMatches = (res, matches, notFoundMessage) =>
  Object.keys(matches).length > 0
    ? res.status(200).json(matches)
    : res.status(404).json({ message: notFoundMessage });

// Get the book list available in the shop
public_users.get('/', (req, res) => res.status(200).json(books));

// Get book details based on ISBN
public_users.get('/isbn/:isbn', (req, res) => {
  const { isbn } = req.params;
  if (!Object.hasOwn(books, isbn)) {
    return res.status(404).json({ message: `No book found with ISBN ${isbn}` });
  }
  return res.status(200).json(books[isbn]);
});

// Get book details based on author
public_users.get('/author/:author', (req, res) => {
  const { author } = req.params;
  return sendMatches(res, filterBooks('author', author), `No books found by author ${author}`);
});

// Get all books based on title
public_users.get('/title/:title', (req, res) => {
  const { title } = req.params;
  return sendMatches(res, filterBooks('title', title), `No books found with title ${title}`);
});

// Get book reviews
public_users.get('/review/:isbn', (req, res) => {
  const { isbn } = req.params;
  if (!Object.hasOwn(books, isbn)) {
    return res.status(404).json({ message: `No book found with ISBN ${isbn}` });
  }
  return res.status(200).json({ isbn, title: books[isbn].title, reviews: books[isbn].reviews });
});

/* ------------------------------------------------------------------ *
 * Axios client: async functions that consume the endpoints above.
 * ------------------------------------------------------------------ */

const api = axios.create({
  baseURL: process.env.API_URL || `http://127.0.0.1:${process.env.PORT || 5000}`,
  timeout: 5000
});

// GET a path and return its JSON. On failure, throw an Error with an HTTP status.
const fetchJson = async (path) => {
  try {
    const { data } = await api.get(path);
    return data;
  } catch (error) {
    const failure = new Error(
      error.response?.data?.message || "The book service is not available"
    );
    // Keep the server's status (e.g. 404); 502 means there was no response
    failure.status = error.response?.status || 502;
    throw failure;
  }
};

// Get all books
const getAllBooks = async () => fetchJson('/');

// Get a book by ISBN
const getBookByISBN = async (isbn) => fetchJson(`/isbn/${encodeURIComponent(isbn)}`);

// Get books by author
const getBooksByAuthor = async (author) => fetchJson(`/author/${encodeURIComponent(author)}`);

// Get books by title
const getBooksByTitle = async (title) => fetchJson(`/title/${encodeURIComponent(title)}`);

// Build a route handler that answers with the result of an Axios function
const respondWith = (getData) => async (req, res) => {
  try {
    const data = await getData(req.params);
    return res.status(200).json(data);
  } catch (error) {
    return res.status(error.status || 500).json({ message: error.message });
  }
};

// The /async routes call the base endpoints, never themselves, so they cannot loop
public_users.get('/async/books', respondWith(() => getAllBooks()));
public_users.get('/async/isbn/:isbn', respondWith(({ isbn }) => getBookByISBN(isbn)));
public_users.get('/async/author/:author', respondWith(({ author }) => getBooksByAuthor(author)));
public_users.get('/async/title/:title', respondWith(({ title }) => getBooksByTitle(title)));

module.exports.general = public_users;
module.exports.getAllBooks = getAllBooks;
module.exports.getBookByISBN = getBookByISBN;
module.exports.getBooksByAuthor = getBooksByAuthor;
module.exports.getBooksByTitle = getBooksByTitle;
