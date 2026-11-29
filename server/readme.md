# Station Quality Control: API server

Express 5 API with MySQL (through the Sequelize ORM) and optional Redis.

```bash
npm install
npm run db:setup     # new database only; see DATABASE.md
npm run dev          # http://localhost:5000
npm test             # see TESTING.md
```

- [DATABASE.md](DATABASE.md): models, migrations, existing databases, writing queries
- [TESTING.md](TESTING.md): running and writing tests
- [.env.example](.env.example): settings

| Folder | Holds |
|---|---|
| `routes/` | URL to handler wiring |
| `controllers/` | request validation and responses |
| `services/` | logic and database reads without Express |
| `models/`, `migrations/`, `database/`, `seeders/` | database layer |
| `middlewares/` | authentication, uploads, parameter checks |
| `config/` | settings, database and Redis connections |
| `scripts/` | scheduler and command line tools |
| `tests/` | test suite |
